//! La part simulation_em et crosstalk de python/test/banc-entrees-malformees.py.
//!
//! Les points d'entree des solveurs recoivent un document du navigateur : un champ d'un
//! autre type que prevu doit sortir par l'erreur du module (422 lisible), jamais par un
//! KeyError, ZeroDivisionError ou AttributeError (500 « Erreur interne »).

use crate::*;

/// Chaque document doit lever `ErreurSimulation`, et rien d'autre.
fn refus(doc: &str) {
    T(&format!("simulation_em.simuler({doc}) est refuse proprement"), || {
        match simuler(&mut j(doc), None, false, None) {
            Err(e) => assert!(!e.interne, "simulation_em.simuler({doc}) : une exception interne au lieu de ErreurSimulation ({})", e.message),
            Ok(_) => panic!("simulation_em.simuler({doc}) : accepte"),
        }
    });
}

/// Chaque document doit lever `ErreurCrosstalk`, et rien d'autre.
fn refus_xt(doc: &str) {
    T(&format!("crosstalk.analyser({doc}) est refuse proprement"), || {
        match em::crosstalk::analyser(&j(doc), None) {
            Err(e) => assert!(!e.interne, "crosstalk.analyser({doc}) : une exception interne au lieu de ErreurCrosstalk ({})", e.message),
            Ok(_) => panic!("crosstalk.analyser({doc}) : accepte"),
        }
    });
}

/// Des nombres hors du physique, sur un document par ailleurs juste.
fn valeurs_hors_du_physique() {
    let juste = || crate::appariement::_doc_couplage(vec![crate::appariement::_pis(0.0, 0.0, 10.0, 0.0, "SIG")], vec![]);
    sim(&juste());
    let essais: [(&str, fn(&mut Json)); 6] = [
        ("port de -50 ohms", |d| poser(d, "ports", j(r#"[{"id": 1, "impedance": -50}]"#))),
        ("port en texte", |d| poser(d, "ports", j(r#"[{"id": 1, "impedance": "cinquante"}]"#))),
        ("cible en texte", |d| poser(d, "cible_diff", "abc")),
        ("cible negative", |d| poser(d, "cible_diff", -90.0)),
        ("tan delta negatif", |d| poser(dans(d, "stackup"), "layers", j(r#"[{"type": "copper", "name": "TOP", "role": "signal", "thickness": 0.035},
            {"type": "dielectric", "name": "pp", "thickness": 0.2, "epsilon_r": 4.3, "tan_delta": -0.02},
            {"type": "copper", "name": "GND", "role": "plane", "thickness": 0.035}]"#))),
        ("epsilon sous 1", |d| poser(dans(d, "stackup"), "layers", j(r#"[{"type": "copper", "name": "TOP", "role": "signal", "thickness": 0.035},
            {"type": "dielectric", "name": "pp", "thickness": 0.2, "epsilon_r": 0.5, "tan_delta": 0.02},
            {"type": "copper", "name": "GND", "role": "plane", "thickness": 0.035}]"#))),
    ];
    for (quoi, abime) in essais {
        let mut d = juste();
        abime(&mut d);
        match simuler(&mut d, None, false, None) {
            Err(e) => assert!(!e.interne && !e.message.is_empty(), "{quoi} : {}", e.message),
            Ok(_) => panic!("{quoi} : accepte"),
        }
    }
}

pub fn banc() {
    titre("Les documents malformes sont refuses proprement");
    T("les valeurs hors du physique sont refusees", valeurs_hors_du_physique);
    for doc in [r#""x""#, "[]", r#"{"format": 1}"#, r#"{"pistes": "x"}"#, r#"{"empilage": "x"}"#] {
        refus(doc);
    }
    // la cle lue est « stackup » : avec un format valide, un empilage qui n'est pas un objet est un refus
    refus(r#"{"format": "cao-sim-em-3", "stackup": "x"}"#);
    for doc in [r#""x""#, "[]", r#"{"format": 1}"#, r#"{"pistes": "x"}"#, r#"{"empilage": "x"}"#] {
        refus_xt(doc);
    }
    refus_xt(r#"{"format": "cao-crosstalk-1", "stackup": "x"}"#);
}
