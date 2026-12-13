//! Les modeles IBIS-AMI du fabricant, executes HORS du serveur.
//!
//! La bibliotheque (.so, .dll) est du code natif tiers : un segfault, un abort ou une boucle
//! sans fin y emportait tout le serveur (catch_unwind ne rattrape pas un signal). Elle se
//! charge donc dans un processus a part, ce meme executable lance en `web_cao --ami-worker`
//! (un par modele charge), que le serveur pilote par stdin / stdout : une requete JSON par
//! ligne, une reponse par ligne, chaque echange dans un delai. Le travailleur qui plante, sort
//! ou depasse le delai est tue, et l'appel rend une erreur : l'oeil la tourne en
//! avertissement et se replie sur l'egaliseur de reference, comme pour une bibliotheque
//! absente.
//!
//! Le code d'appel (`ibis::ModeleAmi`) et la validation du chemin
//! (`ibis::chemin_bibliotheque_ami`, cote serveur, avant le lancement) ne changent pas : ce
//! module ne fait que les transporter. `oeil::analyser` (sans isolement) reste aux autres
//! appelants ; le serveur passe par `oeil::analyser_avec(.., &Isole::courant())`.

use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::time::{Duration, Instant};

use ibis::ErreurIbis;
use oeil::{ChargeurAmi, Fabricant, ModeleAmiT};
use serde_json::{json, Value};

/// L'option de la ligne de commande qui fait de `web_cao` un travailleur AMI.
pub const OPTION_TRAVAILLEUR: &str = "--ami-worker";

/// Le delai d'un echange (chargement, AMI_Init, un bloc d'AMI_GetWave, AMI_Close) : au-dela,
/// le modele est tenu pour bloque et son processus est tue.
pub const DELAI_AMI: Duration = Duration::from_secs(60);

// Les reponses du travailleur commencent par cette marque : ce que la bibliotheque ecrit
// elle-meme sur stdout (printf de mise au point) est saute.
const MARQUE: &str = "\u{1}AMI\u{1}";

// Les flottants passent par leurs bits : exacts, NaN et infinis compris (serde_json les
// ecrirait null, et un modele peut rendre une impulsion non finie : l'oeil le verifie).
fn bits(v: &[f64]) -> Value {
    v.iter().map(|x| x.to_bits()).collect()
}

fn flottants(v: &Value) -> Vec<f64> {
    v.as_array().map_or(Vec::new(), |l| l.iter().filter_map(Value::as_u64).map(f64::from_bits).collect())
}

fn flottant(v: &Value) -> f64 {
    v.as_u64().map_or(f64::NAN, f64::from_bits)
}

fn texte(v: &Value) -> String {
    v.as_str().unwrap_or("").to_string()
}

// ==========================================================================
// Le travailleur : `web_cao --ami-worker`
// ==========================================================================

/// La boucle du travailleur : lit les requetes sur stdin jusqu'a sa fin, et rend le code de
/// sortie. Le modele est ferme (AMI_Close) en sortant.
pub fn travailleur() -> i32 {
    let mut modele: Option<ibis::ModeleAmi> = None;
    let mut sortie = std::io::stdout();
    for ligne in std::io::stdin().lock().lines() {
        let Ok(requete) = ligne.map_err(|_| ()).and_then(|l| serde_json::from_str::<Value>(&l).map_err(|_| ())) else {
            return 2;
        };
        let reponse = repondre(&mut modele, &requete);
        if writeln!(sortie, "{MARQUE}{reponse}").and_then(|_| sortie.flush()).is_err() {
            return 2;
        }
    }
    0
}

fn repondre(modele: &mut Option<ibis::ModeleAmi>, r: &Value) -> Value {
    if let Some(chemin) = r["charger"].as_str() {
        return match ibis::ModeleAmi::new(chemin) {
            Ok(m) => {
                let getwave = m.getwave_existe;
                *modele = Some(m);
                json!({"getwave": getwave})
            }
            Err(e) => json!({"erreur": e.message, "conseil": e.conseil}),
        };
    }
    let Some(m) = modele.as_mut() else { return json!({"erreur": "Aucune bibliothèque AMI chargée."}) };
    if let Some(a) = r.get("init") {
        let (ok, rendu, p_out, msg) =
            m.init(&flottants(&a["impulsion"]), flottant(&a["dt"]), flottant(&a["bit_time"]), a["parametres"].as_str().unwrap_or(""));
        return json!({"ok": ok, "rendu": bits(&rendu), "p_out": p_out, "msg": msg});
    }
    if let Some(a) = r.get("getwave") {
        return match m.getwave(&flottants(&a["onde"]), a["echantillons_par_bit"].as_i64().unwrap_or(0)) {
            Ok((ok, onde, horloges, p_out)) => json!({"ok": ok, "onde": bits(&onde), "horloges": bits(&horloges), "p_out": p_out}),
            Err(e) => json!({"erreur": e.message}),
        };
    }
    m.fermer();
    json!({"ok": true})
}

// ==========================================================================
// Le cote serveur : le chargeur, et le modele qui parle au travailleur
// ==========================================================================

/// Les modeles AMI dans un travailleur : `exe --ami-worker`.
pub struct Isole {
    pub exe: PathBuf,
    pub delai: Duration,
}

impl Isole {
    /// Le travailleur est l'executable du serveur lui-meme.
    pub fn courant() -> Isole {
        // un chemin vide ne se lance pas : le chargement rendra l'erreur
        Isole { exe: std::env::current_exe().unwrap_or_default(), delai: DELAI_AMI }
    }
}

impl ChargeurAmi for Isole {
    fn chemin(&self, brut: &str, racines: &[&str]) -> Result<String, ErreurIbis> {
        Fabricant.chemin(brut, racines)
    }

    fn charger(&self, chemin: &str) -> Result<Box<dyn ModeleAmiT>, ErreurIbis> {
        let mut m = ModeleIsole::lancer(self, chemin)?;
        let r = m.echanger(json!({"charger": chemin})).map_err(|e| ErreurIbis::new(e, ""))?;
        if let Some(e) = r["erreur"].as_str() {
            return Err(ErreurIbis::new(e, texte(&r["conseil"])));
        }
        m.getwave_existe = r["getwave"].as_bool().unwrap_or(false);
        Ok(Box::new(m))
    }
}

/// Un modele charge dans son travailleur.
pub struct ModeleIsole {
    nom: String,
    proc: Child,
    entree: ChildStdin,
    reponses: Receiver<String>,
    delai: Duration,
    getwave_existe: bool,
    // Some des que le travailleur ne repond plus : pourquoi
    mort: Option<String>,
}

impl ModeleIsole {
    fn lancer(isole: &Isole, chemin: &str) -> Result<ModeleIsole, ErreurIbis> {
        let mut proc = Command::new(&isole.exe)
            .arg(OPTION_TRAVAILLEUR)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::inherit())
            .spawn()
            .map_err(|e| ErreurIbis::new(format!("Le processus isolé des modèles AMI ne démarre pas : {e}"), ""))?;
        let (Some(entree), Some(flux)) = (proc.stdin.take(), proc.stdout.take()) else {
            let _ = proc.kill();
            let _ = proc.wait();
            return Err(ErreurIbis::new("Le processus isolé des modèles AMI n'a pas de canal.", ""));
        };
        let (envoi, reponses) = mpsc::channel();
        // Un fil lit les lignes du travailleur : la lecture bloque, l'attente a un delai.
        std::thread::spawn(move || {
            for ligne in BufReader::new(flux).split(b'\n') {
                let Ok(ligne) = ligne else { break };
                let ligne = String::from_utf8_lossy(&ligne);
                if let Some(i) = ligne.find(MARQUE) {
                    if envoi.send(ligne[i + MARQUE.len()..].to_string()).is_err() {
                        break;
                    }
                }
            }
        });
        let nom = chemin.rsplit(['/', '\\']).next().unwrap_or(chemin).to_string();
        Ok(ModeleIsole { nom, proc, entree, reponses, delai: isole.delai, getwave_existe: false, mort: None })
    }

    /// Une requete, sa reponse ; Err (le message) si le travailleur est tombe, a ferme sa
    /// sortie, rend autre chose que du JSON ou depasse le delai -- il est alors arrete, et
    /// tout appel suivant rend la meme erreur.
    fn echanger(&mut self, requete: Value) -> Result<Value, String> {
        if let Some(m) = &self.mort {
            return Err(m.clone());
        }
        let ecrit = self.entree.write_all(format!("{requete}\n").as_bytes()).and_then(|_| self.entree.flush());
        let reponse = match ecrit {
            Ok(()) => self.reponses.recv_timeout(self.delai),
            Err(_) => Err(RecvTimeoutError::Disconnected),
        };
        let echec = match reponse {
            Ok(r) => match serde_json::from_str(&r) {
                Ok(v) => return Ok(v),
                Err(_) => format!("la bibliothèque AMI « {} » : réponse illisible de son processus isolé", self.nom),
            },
            Err(RecvTimeoutError::Timeout) => {
                format!("la bibliothèque AMI « {} » ne répond plus après {} s : son processus est arrêté", self.nom, self.delai.as_secs_f64())
            }
            Err(RecvTimeoutError::Disconnected) => {
                let fin = self.fin_du_travailleur();
                format!("la bibliothèque AMI « {} » a fait tomber son processus isolé ({fin})", self.nom)
            }
        };
        self.arreter();
        self.mort = Some(echec.clone());
        Err(echec)
    }

    // Comment le travailleur s'est arrete (signal, code de sortie), s'il l'a fait dans la seconde.
    fn fin_du_travailleur(&mut self) -> String {
        let fin = Instant::now() + Duration::from_secs(1);
        while Instant::now() < fin {
            match self.proc.try_wait() {
                Ok(Some(statut)) => return statut.to_string(),
                Ok(None) => std::thread::sleep(Duration::from_millis(10)),
                Err(_) => break,
            }
        }
        "sortie fermée".into()
    }

    fn arreter(&mut self) {
        let _ = self.proc.kill();
        let _ = self.proc.wait();
    }
}

impl ModeleAmiT for ModeleIsole {
    fn getwave_existe(&self) -> bool {
        self.getwave_existe
    }

    fn init(&mut self, impulsion: &[f64], dt: f64, bit_time: f64, parametres_in: &str) -> (bool, Vec<f64>, String, String) {
        let requete = json!({"init": {"impulsion": bits(impulsion), "dt": dt.to_bits(), "bit_time": bit_time.to_bits(), "parametres": parametres_in}});
        match self.echanger(requete) {
            Ok(r) => (r["ok"].as_bool().unwrap_or(false), flottants(&r["rendu"]), texte(&r["p_out"]), texte(&r["msg"])),
            // l'oeil le dit dans son avertissement : « AMI_Init ... a échoué (« message ») »
            Err(e) => (false, impulsion.to_vec(), String::new(), e),
        }
    }

    fn getwave(&mut self, onde: &[f64], echantillons_par_bit: i64) -> Result<(bool, Vec<f64>, Vec<f64>, String), String> {
        let r = self
            .echanger(json!({"getwave": {"onde": bits(onde), "echantillons_par_bit": echantillons_par_bit}}))
            .map_err(|e| format!("ErreurIbis : {e}"))?;
        if let Some(e) = r["erreur"].as_str() {
            return Err(format!("ErreurIbis : {e}"));
        }
        Ok((r["ok"].as_bool().unwrap_or(false), flottants(&r["onde"]), flottants(&r["horloges"]), texte(&r["p_out"])))
    }

    fn fermer(&mut self) {
        let _ = self.echanger(json!({"fermer": true}));
    }
}

impl Drop for ModeleIsole {
    fn drop(&mut self) {
        // AMI_Close, comme le Drop d'`ibis::ModeleAmi`, puis le processus
        self.fermer();
        self.arreter();
    }
}
