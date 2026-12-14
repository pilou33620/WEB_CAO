//! Banc : chaque page de l'application, servie par web_cao, s'ouvre dans Chromium sans fenêtre
//! sans erreur JavaScript non rattrapée ni violation de la CSP du serveur -- au chargement, dans
//! les secondes qui suivent, et sur les quelques clics de CLICS.
//!
//!     cargo test -p web_cao --test bancs pages -- --ignored --nocapture
//!
//! Prérequis : Chromium, cherché comme les bancs de rust/outils (outils::chromium::trouver :
//! chromium, chromium-browser ou google-chrome dans le PATH, ou la variable CHROMIUM). Sans
//! lui : le banc le dit et ne conclut rien. Les monofichiers dist/ sont reconstruits ici.
//!
//! Une erreur non rattrapée, c'est l'événement Runtime.exceptionThrown du protocole DevTools
//! (le « pageerror » de Playwright) : exception levée hors de tout try, promesse rejetée sans
//! catch. Les lignes de --dump-dom ne suffisaient pas : il faut cliquer, et lire l'erreur
//! quand elle arrive. Chromium se pilote donc par --remote-debugging-pipe (JSON terminé par
//! un octet nul, lu sur le descripteur 4, écrit sur le 3) : ni WebSocket ni Node.
//!
//! Une violation de la CSP (un onclick="…" ou un <script> en ligne refusé par script-src
//! 'self') ne lève rien : la page perd un bouton en silence. Le script VIOLATION, posé avant
//! tout chargement, la change en erreur non rattrapée, comptée comme les autres. Chromium
//! signale l'attribut gestionnaire dès qu'il est posé (analyse de la page ou innerHTML), sans clic.

use crate::commun::*;
use serde_json::{json, Value};
use std::fs::File;
use std::io::{BufRead, BufReader, Write};
use std::os::fd::{AsRawFd, OwnedFd};
use std::os::unix::process::CommandExt;
use std::process::{Child, Command, Stdio};
use std::sync::mpsc::{channel, Receiver};
use std::time::{Duration, Instant};

/// Les pages, telles que le bouton de l'accueil ou un signet les ouvre.
const PAGES: [&str; 10] = [
    "/",
    "/editeur-pcb/",
    "/editeur-schematique/",
    "/visionneuse-ipc2581/",
    "/gestion-lib/",
    "/recherche-composants/",
    "/docs/manuel/manuel.html",
    "/docs/regles/regles.html",
    "/editeur-pcb/dist/editeur-pcb.html",
    "/editeur-schematique/dist/editeur-schematique.html",
];

/// Les clics faits après le chargement : les boutons qu'un script PARTAGÉ entre deux pages
/// branche par leur id, et dont une page a déjà hérité du mauvais gestionnaire.
const CLICS: [(&str, &str); 1] = [
    // 29-draftsman.js (chargé aussi par la visionneuse) remplaçait ce bouton par le Draftsman
    // de l'éditeur, qui plantait : « S is not defined » (docs/A-FAIRE.md, 09/11/2026)
    ("/visionneuse-ipc2581/", "bPlans"),
];

/// Erreurs connues, tolérées : (page, début du message). Garder cette liste la plus courte
/// possible ; chaque entrée dit pourquoi elle est là.
const TOLEREES: [(&str, &str); 0] = [];

/// Posé dans chaque document avant ses scripts : une violation de CSP devient une exception.
const VIOLATION: &str = "document.addEventListener('securitypolicyviolation', e => { \
    throw new Error('CSP : ' + e.violatedDirective + ' refusé, ' + e.blockedURI + ' (' + (e.sourceFile || e.documentURI) + ':' + e.lineNumber + ')'); });";

/// Le temps laissé à la page après l'événement « load », puis après chaque clic.
const APRES_CHARGEMENT: Duration = Duration::from_millis(1500);
const APRES_CLIC: Duration = Duration::from_millis(800);

struct Chrome {
    enfant: Child,
    vers: File,
    depuis: Receiver<Value>,
    n: u64,
    profil: String,
}

impl Drop for Chrome {
    fn drop(&mut self) {
        let _ = self.enfant.kill();
        let _ = self.enfant.wait();
        let _ = std::fs::remove_dir_all(&self.profil);
    }
}

impl Chrome {
    fn lancer(programme: &std::path::Path) -> Chrome {
        let (lu_par_chrome, vers) = std::io::pipe().unwrap();
        let (depuis, ecrit_par_chrome) = std::io::pipe().unwrap();
        let (fd3, fd4) = (OwnedFd::from(lu_par_chrome), OwnedFd::from(ecrit_par_chrome));
        let (r3, r4) = (fd3.as_raw_fd(), fd4.as_raw_fd());
        let profil = dossier_neuf("webcao-pages-profil");
        let mut cmd = Command::new(programme);
        cmd.args(["--headless", "--no-sandbox", "--disable-gpu", "--no-first-run", "--window-size=1600,900", "--remote-debugging-pipe"])
            .arg(format!("--user-data-dir={profil}"))
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        // SAFETY: dup2 seul entre fork et exec (async-signal-safe) ; il efface FD_CLOEXEC
        unsafe {
            cmd.pre_exec(move || {
                if libc::dup2(r3, 3) < 0 || libc::dup2(r4, 4) < 0 {
                    return Err(std::io::Error::last_os_error());
                }
                Ok(())
            });
        }
        let enfant = cmd.spawn().unwrap_or_else(|e| panic!("{} : {e}", programme.display()));
        drop((fd3, fd4));
        let (envoi, depuis_rx) = channel();
        std::thread::spawn(move || {
            for message in BufReader::new(File::from(OwnedFd::from(depuis))).split(0) {
                let Some(v) = message.ok().and_then(|m| serde_json::from_slice(&m).ok()) else { break };
                if envoi.send(v).is_err() {
                    break;
                }
            }
        });
        Chrome { enfant, vers: File::from(OwnedFd::from(vers)), depuis: depuis_rx, n: 0, profil }
    }

    /// Envoie une commande et attend sa réponse ; les événements reçus entre-temps vont dans
    /// `evenements`.
    fn commande(&mut self, session: Option<&str>, methode: &str, params: Value, evenements: &mut Vec<Value>) -> Value {
        self.n += 1;
        let mut m = json!({"id": self.n, "method": methode, "params": params});
        if let Some(s) = session {
            m["sessionId"] = json!(s);
        }
        let mut octets = serde_json::to_vec(&m).unwrap();
        octets.push(0);
        self.vers.write_all(&octets).unwrap();
        loop {
            let v = self.depuis.recv_timeout(Duration::from_secs(60)).unwrap_or_else(|_| panic!("Chromium ne répond pas à {methode}"));
            if v["id"] == json!(self.n) {
                assert!(v.get("error").is_none(), "{methode} : {}", v["error"]);
                return v["result"].clone();
            }
            evenements.push(v);
        }
    }

    /// Les événements qui arrivent pendant `duree`, ou jusqu'à celui que `fin` reconnaît.
    fn attendre(&self, duree: Duration, evenements: &mut Vec<Value>, fin: impl Fn(&Value) -> bool) -> bool {
        let limite = Instant::now() + duree;
        while let Some(reste) = limite.checked_duration_since(Instant::now()) {
            let Ok(v) = self.depuis.recv_timeout(reste) else { break };
            let trouve = fin(&v);
            evenements.push(v);
            if trouve {
                return true;
            }
        }
        false
    }
}

/// « message (adresse:ligne) » d'un Runtime.exceptionThrown.
fn erreur(v: &Value) -> Option<String> {
    if v["method"] != "Runtime.exceptionThrown" {
        return None;
    }
    let d = &v["params"]["exceptionDetails"];
    let texte = d["exception"]["description"].as_str().or(d["text"].as_str()).unwrap_or("?");
    let premiere = texte.lines().next().unwrap_or(texte);
    Some(format!("{premiere} ({}:{})", d["url"].as_str().unwrap_or("?"), d["lineNumber"].as_i64().unwrap_or(-1) + 1))
}

/// Les erreurs non rattrapées d'une page : chargement, attente, clics.
fn essayer(chrome: &mut Chrome, base: &str, page: &str) -> Vec<String> {
    let mut ev = Vec::new();
    let cible = chrome.commande(None, "Target.createTarget", json!({"url": "about:blank"}), &mut ev)["targetId"].clone();
    let session = chrome.commande(None, "Target.attachToTarget", json!({"targetId": cible, "flatten": true}), &mut ev)["sessionId"].as_str().unwrap().to_string();
    let s = Some(session.as_str());
    let mut ev = Vec::new();
    chrome.commande(s, "Runtime.enable", json!({}), &mut ev);
    chrome.commande(s, "Page.enable", json!({}), &mut ev);
    chrome.commande(s, "Page.addScriptToEvaluateOnNewDocument", json!({"source": VIOLATION}), &mut ev);
    let nav = chrome.commande(s, "Page.navigate", json!({"url": format!("{base}{page}")}), &mut ev);
    let mut erreurs: Vec<String> = nav["errorText"].as_str().map(|e| format!("navigation : {e}")).into_iter().collect();
    let charge = |v: &Value| v["method"] == "Page.loadEventFired" && v["sessionId"] == json!(session);
    if !ev.iter().any(charge) && !chrome.attendre(Duration::from_secs(90), &mut ev, charge) {
        erreurs.push("pas d'événement « load » en 90 s".into());
    }
    chrome.attendre(APRES_CHARGEMENT, &mut ev, |_| false);
    for (_, id) in CLICS.iter().filter(|(p, _)| *p == page) {
        let r = chrome.commande(s, "Runtime.evaluate", json!({"expression": format!("(b => b ? (b.click(), true) : false)(document.getElementById({id:?}))")}), &mut ev);
        if r["result"]["value"] != json!(true) {
            erreurs.push(format!("bouton #{id} absent : CLICS à revoir"));
        }
        chrome.attendre(APRES_CLIC, &mut ev, |_| false);
    }
    chrome.commande(None, "Target.closeTarget", json!({"targetId": cible}), &mut Vec::new());
    erreurs.extend(ev.iter().filter(|v| v["sessionId"] == json!(session)).filter_map(erreur));
    erreurs.retain(|e| !TOLEREES.iter().any(|(p, debut)| *p == page && e.starts_with(debut)));
    erreurs
}

#[test]
#[ignore = "demande Chromium ; à lancer avec --ignored"]
fn pages_sans_erreur_js() {
    let Some(programme) = outils::chromium::trouver() else {
        println!("pages : Chromium absent, banc non exécuté");
        return;
    };
    let racine = std::path::PathBuf::from(racine());
    for (editeur, _, _) in outils::monofichier::EDITEURS {
        outils::monofichier::build_editeur(&racine, editeur).unwrap();
    }
    let d = dossier_neuf("webcao-pages");
    let serveur = lancer(poste_essai(&d));
    let base = format!("http://127.0.0.1:{}", serveur.port);
    let mut chrome = Chrome::lancer(&programme);
    let mut ko = 0;
    for page in PAGES {
        let erreurs = essayer(&mut chrome, &base, page);
        println!("pages {page} : {}", if erreurs.is_empty() { "ok".to_string() } else { format!("{} erreur(s)", erreurs.len()) });
        for e in &erreurs {
            println!("  KO  {e}");
        }
        ko += erreurs.len();
    }
    assert!(ko == 0, "{ko} erreur(s) JavaScript non rattrapée(s) ou violation(s) de la CSP");
}
