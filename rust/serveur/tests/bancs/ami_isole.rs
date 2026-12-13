//! Les modeles IBIS-AMI dans leur processus isolé (`web_cao --ami-worker`, src/ami_isole.rs) :
//! la FFE d'essai de rust/ibis rend la même chose qu'en direct ; une bibliothèque absente,
//! qui plante (segfault), qui se tue ou qui boucle rend une erreur propre, le travailleur
//! est arrêté, et le banc -- le serveur -- reste debout.
//! Les bibliothèques sont compilées à la volée ; sans compilateur C, seul le cas du fichier
//! absent tourne.

use std::path::PathBuf;
use std::time::{Duration, Instant};

use crate::commun::*;
use oeil::ChargeurAmi;
use web_cao::ami_isole::Isole;

// Un modele qui fait, dans AMI_Init, ce que demande sa chaine de parametres.
const MECHANT_C: &str = r#"
#include <stdio.h>
#include <string.h>
#include <signal.h>
#include <unistd.h>
long AMI_Init(double *imp, long n, long agr, double dt, double bt, char *in, char **out, void **mem, char **msg) {
    printf("bavard : la bibliotheque ecrit sur stdout");  /* sans saut de ligne : la reponse suit */
    fflush(stdout);
    if (strstr(in, "(plante 1)")) { volatile int *p = 0; *p = 1; }
    if (strstr(in, "(tue 1)")) kill(getpid(), SIGKILL);
    if (strstr(in, "(boucle 1)")) for (;;) {}
    *out = "(mechant (vu 1))"; *msg = "rien"; *mem = 0;
    for (long i = 0; i < n; i++) imp[i] *= 2;
    return 1;
}
"#;

fn compiler(d: &str, source: &str, nom: &str) -> Option<String> {
    let so = format!("{d}/{nom}");
    let fait = ["cc", "gcc", "clang"].iter().any(|cc| {
        std::process::Command::new(cc)
            .args(["-shared", "-fPIC", "-O0", "-o", &so, source])
            .stderr(std::process::Stdio::null())
            .status()
            .is_ok_and(|s| s.success())
    });
    fait.then_some(so)
}

fn isole(delai: Duration) -> Isole {
    Isole { exe: PathBuf::from(env!("CARGO_BIN_EXE_web_cao")), delai }
}

#[test]
fn bibliotheque_absente() {
    let d = dossier_neuf("webcao-ami-absent");
    let e = isole(Duration::from_secs(20)).charger(&format!("{d}/absent.so")).err().unwrap();
    // le message d'`ibis::ModeleAmi::new`, venu du travailleur tel quel
    assert!(e.message.starts_with("La bibliothèque AMI « absent.so » ne se charge pas : "), "{}", e.message);
    assert!(e.conseil.contains("Architecture"), "{}", e.conseil);
    let _ = std::fs::remove_dir_all(&d);
}

#[test]
fn la_ffe_d_essai_comme_en_direct() {
    let d = dossier_neuf("webcao-ami-ffe");
    let Some(so) = compiler(&d, concat!(env!("CARGO_MANIFEST_DIR"), "/../ibis/essais/ami_ffe.c"), "ami_ffe.so") else {
        println!("(pas de compilateur C : execution AMI isolée non essayée)");
        return;
    };
    let params = "(ffe_test (c0 0.7) (c1 -0.3))";
    let imp: Vec<f64> = (0..12).map(|k| (k * k) as f64).chain([f64::NAN]).collect();
    let mut direct = ibis::ModeleAmi::new(&so).unwrap();
    let mut m = isole(Duration::from_secs(20)).charger(&so).unwrap();
    assert!(m.getwave_existe());
    let (a, b) = (direct.init(&imp, 25e-12, 100e-12, params), m.init(&imp, 25e-12, 100e-12, params));
    assert!(a.0 && b.0 && a.2 == b.2 && a.3 == b.3, "{b:?}");
    // au bit près, NaN compris
    assert_eq!(a.1.iter().map(|x| x.to_bits()).collect::<Vec<_>>(), b.1.iter().map(|x| x.to_bits()).collect::<Vec<_>>());
    for bloc in [&imp[..8], &imp[8..12]] {
        assert_eq!(direct.getwave(bloc, 4).unwrap(), m.getwave(bloc, 4).unwrap());
    }
    m.fermer();
    let _ = std::fs::remove_dir_all(&d);
}

#[test]
fn plantage_mort_et_boucle_rendent_une_erreur() {
    let d = dossier_neuf("webcao-ami-mechant");
    let source = format!("{d}/mechant.c");
    ecrire(&source, MECHANT_C);
    let Some(so) = compiler(&d, &source, "mechant.so") else {
        println!("(pas de compilateur C : plantages AMI isolés non essayés)");
        return;
    };
    let imp = [1.0, 2.0, 3.0];
    // le cas sain, malgré ce que la bibliothèque écrit sur stdout
    let mut m = isole(Duration::from_secs(20)).charger(&so).unwrap();
    assert!(!m.getwave_existe());
    assert_eq!(m.init(&imp, 1e-12, 64e-12, "(mechant)"), (true, vec![2.0, 4.0, 6.0], "(mechant (vu 1))".into(), "rien".into()));
    // pas d'AMI_GetWave : l'erreur d'ibis, et le travailleur sert encore
    assert!(m.getwave(&imp, 4).unwrap_err().starts_with("ErreurIbis : Le modèle n'a pas d'AMI_GetWave."));
    assert!(m.init(&imp, 1e-12, 64e-12, "(mechant)").0);

    for (params, attendu, delai) in [
        ("(mechant (plante 1))", "a fait tomber son processus isolé", 20),
        ("(mechant (tue 1))", "a fait tomber son processus isolé", 20),
        ("(mechant (boucle 1))", "ne répond plus après 1 s : son processus est arrêté", 1),
    ] {
        let mut m = isole(Duration::from_secs(delai)).charger(&so).unwrap();
        let debut = Instant::now();
        let (ok, rendu, p_out, msg) = m.init(&imp, 1e-12, 64e-12, params);
        assert!(!ok && rendu == imp && p_out.is_empty(), "{params}");
        assert!(msg.starts_with("la bibliothèque AMI « mechant.so » ") && msg.contains(attendu), "{params} : {msg}");
        assert!(debut.elapsed() < Duration::from_secs(10), "{params}");
        if params.contains("plante") && cfg!(unix) {
            assert!(msg.contains("SIGSEGV"), "{msg}");
        }
        // le travailleur est arrêté : la suite rend la même erreur, sans attendre
        let debut = Instant::now();
        assert_eq!(m.getwave(&imp, 4).unwrap_err(), format!("ErreurIbis : {msg}"));
        assert!(!m.init(&imp, 1e-12, 64e-12, "(mechant)").0);
        assert!(debut.elapsed() < Duration::from_millis(500), "{params}");
        drop(m);
    }
    let _ = std::fs::remove_dir_all(&d);
}
