//! Le bilan d'impact, la cascade differentielle et le partage de la paire (cas de banc-ligne-mom.py).

use crate::*;
use crate::appariement::*;
use crate::empilage_vias::*;
use crate::moignons_cavite::*;

/// Zone optimale (<= 1.8 mm) vs vigilance (1.8 < d <= 5.0 mm) et calcul d'impact HF.
fn bilan_impact_physique_hf_et_zone_de_vigilance() {
    let stack_gnd = vec![_cu("TOP", "signal"), _di("PP", 0.200, 4.30),
                         avec(&_cu("L1", "plane"), &[("net", "GND".j())]), _di("CORE", 1.065, 4.50),
                         avec(&_cu("L2", "plane"), &[("net", "GND".j())]), _di("PP2", 0.200, 4.30),
                         _cu("BOT", "signal")];
    let mut d_opt = _doc_moignon_f(&stack_gnd, 0, 6,
                                   &_via_moignon_p(Some((0, 6)), None, &[_retour_via(10.7, 0.0)], None),
                                   10e6, 1e9);
    poser(&mut d_opt, "temps_montee", 35e-12);
    let r_opt = sim(&d_opt);
    let t_opt = tr0(&r_opt);
    assert!(t(&t_opt["retour"]["statut"]) == "optimal", "statut opt: {}", t(&t_opt["retour"]["statut"]));
    let imp_opt = &t_opt["impact_retour"];
    assert!(t(&imp_opt["statut"]) == "optimal", "impact opt: {}", t(&imp_opt["statut"]));
    assert!((n(&imp_opt["fknee_hz"]) - 10e9).abs() < 1e6, "fknee: {}", n(&imp_opt["fknee_hz"]));
    assert!(n(&imp_opt["z_knee_ohm"]) > 0.0, "z_knee <= 0");
    assert!(n(&imp_opt["ground_bounce_v"]) > 0.0, "gb <= 0");

    let mut d_vigi = _doc_moignon_f(&stack_gnd, 0, 6,
                                    &_via_moignon_p(Some((0, 6)), None, &[_retour_via(13.65, 0.0)], None),
                                    10e6, 1e9);
    poser(&mut d_vigi, "temps_montee", 35e-12);
    let r_vigi = sim(&d_vigi);
    let t_vigi = tr0(&r_vigi);
    assert!(t(&t_vigi["retour"]["statut"]) == "vigilance", "statut vigi: {}", t(&t_vigi["retour"]["statut"]));
    assert!(n(&t_vigi["retour"]["retenus"]) == 1.0, "retenus: {}", n(&t_vigi["retour"]["retenus"]));
    let imp_vigi = &t_vigi["impact_retour"];
    assert!(t(&imp_vigi["statut"]) == "vigilance", "impact vigi statut: {}", t(&imp_vigi["statut"]));
    assert!(n(&imp_vigi["l_boucle_nh"]) > n(&imp_opt["l_boucle_nh"]), "l_boucle non superieure");
    assert!(n(&imp_vigi["z_knee_ohm"]) > n(&imp_opt["z_knee_ohm"]), "z_knee non superieure");
    assert!(n(&imp_vigi["ground_bounce_v"]) > n(&imp_opt["ground_bounce_v"]), "gb non superieur");
    assert!(n(&imp_vigi["gain_z_ohm"]) > 0.0, "gain_z <= 0");
    assert!(n(&imp_vigi["gain_gb_v"]) > 0.0, "gain_gb <= 0");
    if contient(imp_vigi, "gain_cem_db") {
        assert!(n(&imp_vigi["gain_cem_db"]) > 5.0, "gain_cem <= 5: {}", n(&imp_vigi["gain_cem_db"]));
    }
}

/// Parametres S en mode mixte pour une paire differentielle :
/// - Sdd : differentiel pur sur Zref,diff (ex: 100 ohm)
/// - Scc : mode commun pur sur Zref,comm = Zref,diff / 4 (ex: 25 ohm)
/// - Scd : conversion differentiel -> commun avec skew
/// - Exports Touchstone .s2p dedies
fn la_cascade_differentielle_produit_sdd_scc_scd() {
    let piste_p = vec![_pis(0.0, 0.0, 30.0, 0.0, "SIG_P")];
    let voisinage = vec![_pis(0.0, 0.45, 30.0, 0.45, "SIG_N")];
    let paires = || Some(j(r#"[["SIG_P", "SIG_N"]]"#));
    let mut doc = _doc_couplage_p(piste_p.clone(), voisinage, None, paires());
    poser(&mut doc, "net", "SIG_P");
    poser(&mut doc, "cible_diff", 100.0);

    let res = sim(&doc);
    assert!(!nul(&res["s_diff"]), "s_diff absent du resultat");
    let sd = &res["s_diff"];
    assert!(t(&sd["partenaire"]) == "SIG_N", "partenaire: {}", dumps(&sd["partenaire"]));
    assert!(n(&sd["z_ref_diff"]) == 100.0, "z_ref_diff: {}", n(&sd["z_ref_diff"]));
    assert!(n(&sd["z_ref_comm"]) == 25.0, "z_ref_comm: {}", n(&sd["z_ref_comm"]));
    let nf = els(&res["freqs"]).len();
    assert!(els(&sd["s_dd"]).len() == nf, "nb points s_dd");
    assert!(els(&sd["s_cc"]).len() == nf, "nb points s_cc");
    assert!(els(&sd["s_cd"]).len() == nf, "nb points s_cd");

    // Verifie la structure des matrices 2x2 aplaties (4 elements [re, im])
    assert!(els(&sd["s_dd"][0]).len() == 4, "format matrice s_dd");
    assert!(els(&sd["s_cc"][0]).len() == 4, "format matrice s_cc");

    // Touchstone .s2p
    assert!(t(&sd["touchstone_sdd"]).contains("# HZ S MA R 100"), "entete touchstone_sdd");
    assert!(t(&sd["touchstone_scc"]).contains("# HZ S MA R 25"), "entete touchstone_scc");

    // Verifie que le calcul single-ended est reste intact
    assert!(els(&res["s"]).len() == nf, "res['s'] intact");
    assert!(!t(&res["touchstone"]).is_empty(), "res['touchstone'] intact");

    // Test avec skew de longueur pour declencher la conversion Scd
    let voisinage_skew = vec![_pis(0.0, 0.45, 32.5, 0.45, "SIG_N")];
    let mut doc_skew = _doc_couplage_p(piste_p, voisinage_skew, None, paires());
    poser(&mut doc_skew, "net", "SIG_P");
    let res_skew = sim(&doc_skew);
    let sd_skew = &res_skew["s_diff"];
    assert!(n(&sd_skew["delta_l_mm"]) > 1.9, "delta_l_mm skew detecte: {}", n(&sd_skew["delta_l_mm"]));
    // Scd21 doit augmenter avec la frequence en presence de skew
    let scd = els(&sd_skew["s_cd"]);
    let scd_hf = &scd[scd.len() - 1][2]; // element 2 = Scd21 [re, im]
    assert!(Complex64::new(n(&scd_hf[0]), n(&scd_hf[1])).norm() > 1e-4, "conversion Scd21 presente");
}

/// Les deux moities d'une paire arrivent ensemble : on les separe ICI.
///
/// UNE PAIRE ENVOYEE ENTIERE N'EST PAS UNE LIGNE A DEUX MORCEAUX. La page
/// laisse designer les deux pistes d'un seul geste, et tout tombe alors dans
/// `geometry.objects`. Mise en cascade telle quelle, la fiche decrirait une
/// ligne unique qui saute d'un net a l'autre -- et ne trouverait AUCUN
/// couplage, la partenaire n'etant pas la ou le couplage se lit.
///
/// LE PARTAGE SE FAIT UNE FOIS, DANS `_partager_paire`, ET AVANT TOUT LE
/// RESTE. `_couplage` ne le refait pas : il recoit `objets` deja partage.
fn une_paire_envoyee_entiere_est_partagee_avant_la_cascade() {
    let p_plus = _pis(0.0, 0.0, 30.0, 0.0, "SIG_P");
    let p_moins = _pis(0.0, 0.45, 30.0, 0.45, "SIG_N");
    let nets = |l: &[Json]| l.iter().map(|o| t(&o["net"]).to_string()).collect::<Vec<_>>();

    // (1) UNE PAIRE DECLAREE DECIDE SEULE de qui est la principale.
    let mut doc = _doc_couplage_p(vec![p_plus.clone(), p_moins.clone()], vec![], None, Some(j(r#"[["SIG_N", "SIG_P"]]"#)));
    poser(&mut doc, "net", "");
    let retenus = _partager_paire(&mut doc, vec![p_plus.clone(), p_moins.clone()]);
    assert!(nets(&retenus) == ["SIG_N"], "{:?}", nets(&retenus));
    assert!(nets(els(&doc["voisinage"])) == ["SIG_P"], "{}", dumps(&doc["voisinage"]));
    assert!(t(&doc["net"]) == "SIG_N", "{}", dumps(&doc["net"]));

    // (2) SANS PAIRE DECLAREE, LE NET NOMME PAR LE DOCUMENT l'emporte, et la
    // paire est declaree pour que `_couplage` la retrouve.
    let mut doc = _doc_couplage(vec![p_plus.clone(), p_moins.clone()], vec![]);
    poser(&mut doc, "net", "SIG_N");
    let retenus = _partager_paire(&mut doc, vec![p_plus.clone(), p_moins.clone()]);
    assert!(nets(&retenus) == ["SIG_N"], "{:?}", nets(&retenus));
    assert!(doc["paires"] == j(r#"[["SIG_N", "SIG_P"]]"#), "{}", dumps(&doc["paires"]));

    // (3) SANS RIEN DU TOUT, L'ORDRE ALPHABETIQUE -- arbitraire, mais STABLE :
    // deux analyses du meme dessin ne doivent pas rendre deux fiches.
    for _ in 0..5 {
        let mut doc = _doc_couplage(vec![p_moins.clone(), p_plus.clone()], vec![]);
        poser(&mut doc, "net", "");
        let retenus = _partager_paire(&mut doc, vec![p_moins.clone(), p_plus.clone()]);
        assert!(nets(&retenus) == ["SIG_N"], "{:?}", nets(&retenus));
        assert!(doc["paires"] == j(r#"[["SIG_N", "SIG_P"]]"#), "{}", dumps(&doc["paires"]));
    }

    // (4) LE VOISINAGE DEJA FOURNI N'EST PAS JETE : la moitie versee passe
    // DEVANT, pour survivre a l'ecretage a MAX_VOISINAGE.
    let autre = _pis(0.0, 1.2, 30.0, 1.2, "BRUIT");
    let mut doc = _doc_couplage(vec![p_plus.clone(), p_moins.clone()], vec![autre]);
    poser(&mut doc, "net", "SIG_P");
    _partager_paire(&mut doc, vec![p_plus.clone(), p_moins.clone()]);
    assert!(nets(els(&doc["voisinage"])) == ["SIG_N", "BRUIT"],
            "{}", dumps(&doc["voisinage"]));

    // (5) UN SEUL NET : ON NE TOUCHE A RIEN. C'est le cas ordinaire, et une
    // ligne coupee en deux n'est pas une paire.
    let mut doc = _doc_couplage(vec![p_plus.clone(), _pis(30.0, 0.0, 60.0, 0.0, "SIG_P")], vec![]);
    let avant = doc["voisinage"].clone();
    let objets = els(&doc["geometry"]["objects"]).to_vec();
    let retenus = _partager_paire(&mut doc, objets);
    assert!(retenus.len() == 2, "{:?}", nets(&retenus));
    assert!(doc["voisinage"] == avant && !contient(&doc, "paires"), "{}", dumps(&doc));

    // (6) ET LE PARTAGE ARRIVE BIEN JUSQU'A LA CASCADE : une paire envoyee
    // entiere, sans voisinage, rend les memes modes mixtes qu'une paire
    // correctement separee a la main.
    let mut ensemble = _doc_couplage(vec![p_plus.clone(), p_moins.clone()], vec![]);
    poser(&mut ensemble, "net", "SIG_P");
    poser(&mut ensemble, "cible_diff", 100.0);
    let res = sim(&ensemble);
    assert!(!nul(&res["s_diff"]), "la partenaire doit etre vue");
    assert!(t(&res["s_diff"]["partenaire"]) == "SIG_N", "{}", dumps(&res["s_diff"]["partenaire"]));

    let mut separe = _doc_couplage_p(vec![p_plus], vec![p_moins], None, Some(j(r#"[["SIG_P", "SIG_N"]]"#)));
    poser(&mut separe, "net", "SIG_P");
    poser(&mut separe, "cible_diff", 100.0);
    let reference = sim(&separe);
    assert!((n(&res["ligne"]["z0_moyen"]) - n(&reference["ligne"]["z0_moyen"])).abs() < 1e-9,
            "{} {}", n(&res["ligne"]["z0_moyen"]), n(&reference["ligne"]["z0_moyen"]));
}

/// P ET N ECHANGENT LEURS COTES, LA PAIRE NE DISPARAIT PAS.
///
/// Le cas qui l'a demande : HD2_P / HD2_N sur une carte livree, croises par
/// la couche d'en face pour suivre le brochage d'un connecteur. La partenaire
/// etait a gauche sur la premiere moitie, a droite sur la seconde ; moyennee
/// avec son signe, elle tombait sur la selection et etait ecartee comme
/// « chevauchant » -- « aucun couplage trouve » sur la paire la plus serree
/// de la carte. Le miroir rend la MEME Z differentielle qu'une paire qui ne
/// se croise pas : une section et son image ont les memes impedances.
fn une_paire_qui_se_croise_reste_une_paire() {
    let nn = vec![_pis(0.0, 0.0, 10.0, 0.0, "SIG_N"), _pis(15.0, 0.0, 25.0, 0.0, "SIG_N")];
    let paires = || Some(j(r#"[["SIG_N", "SIG_P"]]"#));
    let mut croisee = _doc_couplage_p(nn.clone(), vec![_pis(0.0, 0.5, 10.0, 0.5, "SIG_P"),
                                                       _pis(15.0, -0.5, 25.0, -0.5, "SIG_P")],
                                      None, paires());
    let mut droite = _doc_couplage_p(nn, vec![_pis(0.0, 0.5, 10.0, 0.5, "SIG_P"),
                                              _pis(15.0, 0.5, 25.0, 0.5, "SIG_P")],
                                     None, paires());
    for d in [&mut croisee, &mut droite] {
        poser(d, "net", "SIG_N");
    }
    let c = couplage_de(croisee, None);
    let reference = couplage_de(droite, None);
    assert!(els(&c["paires"]).len() == 1, "la partenaire croisee est perdue : {:?}",
            els(&c["sections"]).iter().map(|s| dumps(&s["ecartes"])).collect::<Vec<_>>());
    assert!(t(&c["paires"][0]["net_voisin"]) == "SIG_P", "{}", dumps(&c["paires"][0]));
    assert!(n(&c["sections"][0]["croisements"]) == 1.0, "{}", dumps(&c["sections"][0]));
    assert!(n(&reference["sections"][0]["croisements"]) == 0.0, "{}", dumps(&reference["sections"][0]));
    proche(n(&c["paires"][0]["z_diff"]), n(&reference["paires"][0]["z_diff"]), 1e-9,
           "Z diff d'une paire croisee contre la meme sans croisement");
    // LA CARTE DE CHALEUR AUSSI : les deux moities sont peintes.
    assert!(els(&c["chaleur"]).iter().all(|x| x.vrai() && x["z_diff"].vrai()), "{}", dumps(&c["chaleur"]));
}

/// LA COUCHE COMPTE, SAUF AU DROIT D'UN VIA.
///
/// La piste monte au via par un moignon, et repart de l'autre cote en
/// repassant EXACTEMENT sous ce moignon avant de s'en aller. Vu de dessus,
/// le pied du moignon rejoint quatre bouts : le topologue qui ne regardait
/// pas la couche y voyait une derivation, et refusait la cascade -- donc les
/// parametres S en mode mixte de toute la paire. S'y ajoute un troncon de
/// six microns, que les pages produisent en coupant une piste : ses deux
/// bouts tombaient dans le meme noeud et y comptaient deux fois.
fn un_moignon_double_sur_deux_couches_n_est_pas_une_derivation() {
    let objets = vec![_piste(0.0, 0.0, 10.0, 0.0, 0), _piste(10.0, 0.0, 11.0, 1.0, 0),
                      _piste(11.0, 1.0, 10.0, 0.0, 6), _piste(10.0, 0.0, 10.0, -10.0, 6),
                      _piste(10.0, -10.0, 10.006, -10.0, 6), _piste(10.006, -10.0, 20.0, -10.0, 6)];
    let r = sim(&_doc_via(objets));
    let tp = &r["topologie"];
    assert!(t(&tp["genre"]) == "chaine", "un parcours qui repasse sous son moignon\
                                        \x20est classe « {} » : {}",
            t(&tp["genre"]), dumps(&tp["derivations"]));
    // LE MEME XY SANS VIA, SUR DEUX COUCHES, NE RELIE RIEN : deux morceaux.
    let r = sim(&_doc_via(vec![_piste(0.0, 0.0, 10.0, 0.0, 0),
                               _piste(20.0, 0.0, 30.0, 0.0, 6),
                               _piste(10.0, 0.0, 20.0, 0.0, 6)]));
    assert!(n(&r["topologie"]["morceaux"]) == 2.0, "deux couches jointes hors via : {} morceau(x)",
            n(&r["topologie"]["morceaux"]));
}

/// |a - b| le plus grand entre deux courbes S, element par element.
fn ecart_s(a: &Json, b: &Json) -> f64 {
    assert!(!els(a).is_empty() && els(a).len() == els(b).len(), "courbes de {} et {} points", els(a).len(), els(b).len());
    els(a).iter().zip(els(b)).flat_map(|(x, y)| els(x).iter().zip(els(y)))
        .map(|(u, v)| Complex64::new(n(&u[0]) - n(&v[0]), n(&u[1]) - n(&v[1])).norm()).fold(0.0, f64::max)
}

/// Reciprocite et passivite d'une courbe S a deux acces.
fn reciproque_et_passif(s: &Json, quoi: &str) {
    for m in els(s) {
        let v: Vec<Complex64> = els(m).iter().map(|x| Complex64::new(n(&x[0]), n(&x[1]))).collect();
        assert!((v[1] - v[2]).norm() < 1e-9, "{quoi} : S12 != S21");
        for k in 0..2 {
            assert!(v[k].norm_sqr() + v[k + 2].norm_sqr() <= 1.0 + 1e-9, "{quoi} : colonne {k} active");
        }
    }
}

fn paire(p: Vec<Json>, n_: Vec<Json>) -> Json {
    let mut doc = _doc_couplage_p(p, n_, None, Some(j(r#"[["D_P", "D_N"]]"#)));
    poser(&mut doc, "net", "D_P");
    doc
}

/// La paire dessinee dans l'autre sens : ordre et bouts retournes.
fn retournee(pistes: &[Json]) -> Vec<Json> {
    pistes.iter().rev().map(|o| {
        let mut r = o.clone();
        poser(&mut r, "start", &o["end"]);
        poser(&mut r, "end", &o["start"]);
        r
    }).collect()
}

/// PLUS D'ECARTS QUE DE SECTIONS : les suivants devenaient 2 Z0, en silence, et
/// S11 dependait du sens de parcours (-26,1 dB dans l'un, -9,4 dB dans l'autre).
///
/// Attendu independant : chaque troncon contre la meme paire, seule, a son
/// ecart ; et S11 d'un sens contre S22 de l'autre (theoreme de reciprocite).
fn au_dela_du_plafond_la_cascade_reste_couplee() {
    let nb = MAX_SECTIONS_LOCALES + 16;
    let y = |i: usize| 0.35 + 0.01 * i as f64;
    let p: Vec<Json> = (0..nb).map(|i| _pis(i as f64, 0.0, i as f64 + 1.0, 0.0, "D_P")).collect();
    let v: Vec<Json> = (0..nb).map(|i| _pis(i as f64, y(i), i as f64 + 1.0, y(i), "D_N")).collect();
    let r = sim(&paire(p.clone(), v.clone()));
    let ch = els(&r["couplage"]["chaleur"]);
    assert!(n(&r["couplage"]["sections_locales"]) <= MAX_SECTIONS_LOCALES as f64);
    for i in [0, nb / 2, nb - 1] {
        let seul = sim(&paire(vec![p[i].clone()], vec![v[i].clone()]));
        let (z, attendu) = (n(&ch[i]["z_diff"]), n(&seul["couplage"]["chaleur"][0]["z_diff"]));
        assert!((z / attendu - 1.0).abs() < 0.01, "troncon {i} : {z} ohm, seul {attendu}");
    }
    assert!(avertis(&r).iter().any(|a| a.contains("regroupés")), "le regroupement n'est pas dit");
    let inverse = sim(&paire(retournee(&p), retournee(&v)));
    for (a, b) in els(&r["s_diff"]["s_dd"]).iter().zip(els(&inverse["s_diff"]["s_dd"])) {
        let d = |x: &Json, z: &Json| Complex64::new(n(&x[0]) - n(&z[0]), n(&x[1]) - n(&z[1])).norm();
        assert!(d(&a[0], &b[3]) < 1e-9 && d(&a[2], &b[1]) < 1e-9, "le sens de parcours change S");
    }
    reciproque_et_passif(&r["s_diff"]["s_dd"], "Sdd");
    reciproque_et_passif(&r["s_diff"]["s_cc"], "Scc");
}

/// DIX MILLIMETRES SELECTIONNES SUR UNE PAIRE DE CINQUANTE : ce qui depasse
/// n'est pas une surlongueur. S21dd y perdait 3 dB a 5 GHz pour 0,3.
///
/// Attendu independant : la meme portion, avec une partenaire coupee a la main.
fn une_portion_de_paire_borne_sa_partenaire() {
    let p = || vec![_pis(20.0, 0.0, 30.0, 0.0, "D_P")];
    let juste = sim(&paire(p(), vec![_pis(20.0, 0.45, 30.0, 0.45, "D_N")]));
    for (quoi, v) in [
        ("des deux cotes", vec![_pis(0.0, 0.45, 50.0, 0.45, "D_N")]),
        ("d'un seul cote", vec![_pis(20.0, 0.45, 60.0, 0.45, "D_N")]),
        ("dessinee a l'envers", vec![_pis(50.0, 0.45, 0.0, 0.45, "D_N")]),
        ("en vrac", vec![_pis(25.0, 0.45, 50.0, 0.45, "D_N"), _pis(25.0, 0.45, 0.0, 0.45, "D_N")]),
    ] {
        let r = sim(&paire(p(), v));
        let sd = &r["s_diff"];
        assert!(n(&sd["delta_l_mm"]).abs() < 1e-6, "{quoi} : ecart de {} mm", n(&sd["delta_l_mm"]));
        assert!(ecart_s(&sd["s_dd"], &juste["s_diff"]["s_dd"]) < 1e-9, "{quoi} : Sdd different");
        assert!(ecart_s(&sd["s_cc"], &juste["s_diff"]["s_cc"]) < 1e-9, "{quoi} : Scc different");
        assert!(avertis(&r).iter().any(|a| a.contains("en regard")), "{quoi} : la portion n'est pas dite");
    }
}

/// LE SERPENTIN, LUI, EST UNE VRAIE DIFFERENCE : quatre millimetres de detour
/// (deux montants de 2 mm) comptent quatre millimetres, que la partenaire
/// vienne du voisinage, de la selection, ou d'une paire plus longue qu'elle.
fn une_vraie_difference_de_longueur_reste_entiere() {
    let serpentin = |x0: f64, x1: f64| vec![
        _pis(x0, 0.45, 14.0, 0.45, "D_N"), _pis(14.0, 0.45, 14.0, 2.45, "D_N"), _pis(14.0, 2.45, 16.0, 2.45, "D_N"),
        _pis(16.0, 2.45, 16.0, 0.45, "D_N"), _pis(16.0, 0.45, x1, 0.45, "D_N")];
    let p = _pis(0.0, 0.0, 30.0, 0.0, "D_P");
    let mut ensemble = vec![p.clone()];
    ensemble.extend(serpentin(0.0, 30.0));
    let verifie = |quoi: &str, doc: Json, attendu: f64| {
        let r = sim(&doc);
        let sd = &r["s_diff"];
        assert!((n(&sd["delta_l_mm"]) - attendu).abs() < 1e-6, "{quoi} : {} mm au lieu de {attendu}", n(&sd["delta_l_mm"]));
        assert!(t(&sd["brin_long_role"]) == "n", "{quoi} : brin long {}", dumps(&sd["brin_long_role"]));
    };
    verifie("voisinage", paire(vec![p.clone()], serpentin(0.0, 30.0)), 4.0);
    verifie("selection", paire(ensemble, vec![]), 4.0);
    verifie("portion", paire(vec![p.clone()], serpentin(-20.0, 60.0)), 4.0);
    // P ET N ECHANGEES, LA PAIRE EST LA MEME : le retard de Sdd21 a 5 GHz aussi.
    let phase = |r: &Json| {
        let m = &els(&r["s_diff"]["s_dd"])[els(&r["freqs"]).len() - 1][2];
        n(&m[1]).atan2(n(&m[0])).to_degrees()
    };
    let droit = sim(&paire(vec![p.clone()], serpentin(0.0, 30.0)));
    let mut echange = paire(serpentin(0.0, 30.0), vec![p.clone()]);
    poser(&mut echange, "net", "D_N");
    let echange = sim(&echange);
    assert!(t(&echange["s_diff"]["brin_long_role"]) == "p");
    let d = (phase(&droit) - phase(&echange) + 540.0).rem_euclid(360.0) - 180.0;
    assert!(d.abs() < 5.0, "echanger P et N decale Sdd21 de {d:.1} degres (4 mm en font 40)");
    // LES DEUX PISTES DESIGNEES : ce qui depasse des deux bouts est de la paire,
    // la ou la meme geometrie, tiree du voisinage, est une portion.
    let longue = _pis(-5.0, 0.45, 35.0, 0.45, "D_N");
    verifie("deux pistes selectionnees", paire(vec![p.clone(), longue.clone()], vec![]), 10.0);
    let mut dite = paire(vec![p.clone()], vec![longue.clone()]);
    poser(&mut dite, "partenaire_entiere", true);
    verifie("partenaire dite entiere", dite, 10.0);
    let r = sim(&paire(vec![p], vec![longue]));
    assert!(n(&r["s_diff"]["delta_l_mm"]).abs() < 1e-6, "portion : {} mm", n(&r["s_diff"]["delta_l_mm"]));
}

/// UN PINCEMENT D'UN MILLIMETRE NE FAIT PAS CINQUANTE MILLIMETRES DE PAIRE
/// SERREE. Attendu independant : la meme piste, coupee a la main au pincement ;
/// et la Z affichee est celle de l'ecart large, qui tient presque tout.
fn un_troncon_se_coupe_ou_l_ecart_change() {
    let v = vec![_pis(0.0, 1.05, 24.0, 1.05, "D_N"), _pis(24.0, 0.35, 25.0, 0.35, "D_N"), _pis(25.0, 1.05, 50.0, 1.05, "D_N")];
    let coupe = |bornes: &[f64]| bornes.windows(2).map(|b| _pis(b[0], 0.0, b[1], 0.0, "D_P")).collect::<Vec<_>>();
    let entier = sim(&paire(coupe(&[0.0, 50.0]), v.clone()));
    let a_la_main = sim(&paire(coupe(&[0.0, 24.0, 25.0, 50.0]), v.clone()));
    let large = sim(&paire(coupe(&[0.0, 50.0]), vec![_pis(0.0, 1.05, 50.0, 1.05, "D_N")]));
    let c = &entier["couplage"]["chaleur"][0];
    assert!(els(&entier["couplage"]["chaleur"]).len() == 1, "la carte n'est plus alignee sur les troncons");
    assert!((n(&c["z_diff"]) - n(&large["couplage"]["chaleur"][0]["z_diff"])).abs() < 0.02, "Z affichee {}", n(&c["z_diff"]));
    assert!(n(&c["z_diff_min"]) < n(&c["z_diff"]) - 20.0, "le pincement ne se voit plus : {}", dumps(c));
    assert!(ecart_s(&entier["s_diff"]["s_dd"], &a_la_main["s_diff"]["s_dd"]) < 1e-6, "Sdd : {}",
            ecart_s(&entier["s_diff"]["s_dd"], &a_la_main["s_diff"]["s_dd"]));
    // la piste dessinee de droite a gauche, au milieu d'un parcours : le
    // pincement reste ou il est
    let mut milieu = coupe(&[0.0, 10.0, 40.0, 50.0]);
    let droit = sim(&paire(milieu.clone(), v.clone()));
    poser(&mut milieu[1], "start", vec![40.0, 0.0]);
    poser(&mut milieu[1], "end", vec![10.0, 0.0]);
    let rebours = sim(&paire(milieu, v));
    assert!(ecart_s(&droit["s_diff"]["s_dd"], &a_la_main["s_diff"]["s_dd"]) < 1e-6);
    assert!(ecart_s(&droit["s_diff"]["s_dd"], &rebours["s_diff"]["s_dd"]) < 1e-9, "un troncon a rebours deplace le pincement");
}

fn un_escalier_d_ecarts_tient_sous_la_borne() {
    let v: Vec<Json> = (0..100).map(|i| {
        let (x, y) = (0.5 * i as f64, 0.35 + 0.01 * i as f64);
        _pis(x, y, x + 0.5, y, "D_N")
    }).collect();
    let r = sim(&paire(vec![_pis(0.0, 0.0, 50.0, 0.0, "D_P")], v));
    let m = els(&r["couplage"]["chaleur"][0]["morceaux"]);
    assert!(m.len() > 1 && m.len() <= MAX_MORCEAUX, "{} morceaux", m.len());
    assert!((n(&m[0]["debut"])).abs() < 1e-6 && (n(&m[m.len() - 1]["fin"]) - 50.0).abs() < 1e-6);
    reciproque_et_passif(&r["s_diff"]["s_dd"], "Sdd");
}

/// UNE HORLOGE QUI PASSE PRES D'UNE LED N'EST PAS UNE PAIRE : pas de S mixtes.
/// La carte, elle, peint toujours la Z differentielle de la voisine.
fn une_voisine_quelconque_ne_fait_pas_une_paire() {
    let doc = |net: &str, voisin: &str| {
        let mut d = _doc_couplage(vec![_pis(0.0, 0.0, 50.0, 0.0, net)], vec![_pis(0.0, 0.45, 50.0, 0.45, voisin)]);
        poser(&mut d, "net", net);
        d
    };
    let r = sim(&doc("CLK", "LED"));
    assert!(nul(&r["s_diff"]), "S mixtes sur une voisine quelconque");
    assert!(r["couplage"]["chaleur"][0]["z_diff"].vrai(), "la carte n'est plus peinte");
    assert!(t(&sim(&doc("USB_P", "USB_N"))["s_diff"]["partenaire"]) == "USB_N", "paire nommee par ses suffixes");
    // DEUX NETS SELECTIONNES ENSEMBLE SANS RIEN QUI LES APPARIE : calcules, et dits supposes.
    let mut d = _doc_couplage(vec![_pis(0.0, 0.0, 20.0, 0.0, "CLK"), _pis(0.0, 0.45, 20.0, 0.45, "LED")], vec![]);
    poser(&mut d, "net", "CLK");
    let r = sim(&d);
    assert!(!nul(&r["s_diff"]) && avertis(&r).iter().any(|a| a.contains("sans que rien ne le dise")), "{:?}", avertis(&r));
}

/// LA DISPERSION PAR MODE. Attendus independants : Getsinger 1973, dont les
/// deux modes d'une paire serree se lisent a 2 Z_impair et Z_pair / 2 ; et la
/// ligne seule (Getsinger 1973 aussi) quand les deux rubans s'eloignent.
fn les_deux_modes_dispersent_chacun_a_sa_facon() {
    let (er, h) = (4.3, 0.2e-3);
    let eps = |e0: f64, f_k: f64| er - (er - e0) / (1.0 + f_k);
    for (u, g, z_o, e_o, z_e, e_e) in [(1.75, 0.5, 37.0, 2.95, 62.0, 3.5), (1.25, 0.75, 50.0, 2.9, 77.0, 3.3)] {
        for f in [5e9, 10e9, 20e9] {
            let (f_o, f_e) = _dispersion_paire(er, u, g, f * 1e-9 * h * 1e3);
            proche(eps(e_o, f_o), tl::dispersion_getsinger(2.0 * z_o, e_o, er, h, f).0, 0.01, "eps impair");
            proche(eps(e_e, f_e), tl::dispersion_getsinger(z_e / 2.0, e_e, er, h, f).0, 0.01, "eps pair");
        }
    }
    let (f_o, f_e) = _dispersion_paire(er, 1.75, 1e3, 4.0);
    let seule = tl::dispersion_getsinger(49.0, 3.35, er, h, 20e9).0;
    proche(eps(3.35, f_o), seule, 0.01, "ecart infini, impair");
    proche(eps(3.35, f_e), seule, 0.01, "ecart infini, pair");
    let (f_o, f_e) = _dispersion_paire(er, 1.75, 0.5, 1e-6);
    assert!(f_o < 1e-6 && f_e < 1e-6, "dispersion au continu : {f_o} {f_e}");

    // ET LA CASCADE S'EN SERT : la phase de S21 commun a 20 GHz est celle de
    // l'eps disperse, pas du statique (ports adaptes a peu pres, ligne longue).
    let mut d = paire(vec![_pis(0.0, 0.0, 50.0, 0.0, "D_P")], vec![_pis(0.0, 0.45, 50.0, 0.45, "D_N")]);
    poser(&mut d, "analyse", j(r#"{"f_debut": 1e9, "f_fin": 2e10, "points": 401, "f_centre": 1e9}"#));
    let r = sim(&d);
    let c = &r["couplage"]["chaleur"][0];
    let phase = |r: &Json, quoi: &str| {
        let (mut cumul, mut avant) = (0.0, 0.0);
        for (k, m) in els(&r["s_diff"][quoi]).iter().enumerate() {
            let a = n(&m[2][1]).atan2(n(&m[2][0]));
            let mut pas = if k == 0 { 0.0 } else { a - avant };
            while pas > PI { pas -= 2.0 * PI; }
            while pas < -PI { pas += 2.0 * PI; }
            cumul += pas;
            avant = a;
        }
        -cumul.to_degrees()
    };
    let attendue = |e0: f64, z: f64, h: f64| {
        let ph = |f: f64| 360.0 * f * 0.05 * tl::dispersion_getsinger(z, e0, er, h, f).0.sqrt() / tl::C_0;
        ph(20e9) - ph(1e9)
    };
    let (z_d, z_c) = (n(&c["z_diff"]), n(&c["z_commune"]));
    let (pd, pc) = (phase(&r, "s_dd"), phase(&r, "s_cc"));
    let (ad, ac) = (attendue(n(&c["eps_eff_impair"]), z_d, h), attendue(n(&c["eps_eff_pair"]), z_c, h));
    assert!((pd / ad - 1.0).abs() < 0.01 && (pc / ac - 1.0).abs() < 0.01, "phases {pd} {ad} ; {pc} {ac}");
    let statique = 360.0 * 19e9 * 0.05 * n(&c["eps_eff_pair"]).sqrt() / tl::C_0;
    assert!(pc > statique + 5.0, "mode commun non disperse : {pc} contre {statique} en statique");

    // UNE MASSE SERREE DE PART ET D'AUTRE retient le champ : la paire disperse sous la hauteur
    // reduite de la ligne seule, pas sous celle du plan.
    let mut d = paire(vec![avec_gaps(_pis(0.0, 0.0, 50.0, 0.0, "D_P"), 0.0, 0.1)], vec![avec_gaps(_pis(0.0, 0.45, 50.0, 0.45, "D_N"), 0.1, 0.0)]);
    poser(&mut d, "analyse", j(r#"{"f_debut": 1e9, "f_fin": 2e10, "points": 401, "f_centre": 1e9}"#));
    let r = sim(&d);
    let c = &r["couplage"]["chaleur"][0];
    let (e0, z, pc) = (n(&c["eps_eff_pair"]), n(&c["z_commune"]), phase(&r, "s_cc"));
    let (reduite, pleine) = (attendue(e0, z, tl::hauteur_dispersion(h, 0.1e-3, 0.0)), attendue(e0, z, h));
    assert!((pc - reduite).abs() < 0.5 * (pc - pleine).abs(), "phase {pc} : {reduite} sous la hauteur reduite, {pleine} sous le plan");
}

/// VINGT MILLIMETRES ILLISIBLES AU MILIEU : les S rendus etaient ceux d'une
/// ligne de quarante. Ni S, ni Touchstone, et la raison a la place.
fn un_troncon_illisible_refuse_la_cascade() {
    let p = |couche: i64| vec![_pis(0.0, 0.0, 20.0, 0.0, "SIG"), _pis_c(20.0, 0.0, 40.0, 0.0, "SIG", couche), _pis(40.0, 0.0, 60.0, 0.0, "SIG")];
    let bon = sim(&_doc_couplage(p(0), vec![]));
    assert!(!els(&bon["s"]).is_empty() && !bon["cascade_refusee"].vrai(), "{}", dumps(&bon["cascade_refusee"]));
    let r = sim(&_doc_couplage(p(1), vec![]));
    assert!(n(&r["segments"][1]["z0"]) <= 0.0, "le troncon du milieu devait etre illisible");
    assert!(els(&r["s"]).is_empty() && t(&r["touchstone"]).is_empty() && nul(&r["s_diff"]), "une cascade sans son milieu");
    assert!(t(&r["cascade_refusee"]).contains("tronçon 2"), "{}", dumps(&r["cascade_refusee"]));
    assert!(!r["ligne"]["cumuls_valides"].vrai(), "le retard reste donne pour celui de la liaison");
}

/// 401 points sur 1,2 MHz a 2,4 GHz : a six chiffres, 121 frequences distinctes.
fn le_touchstone_garde_ses_frequences() {
    let mut d = _doc_couplage(vec![_pis(0.0, 0.0, 20.0, 0.0, "SIG")], vec![]);
    poser(&mut d, "analyse", j(r#"{"f_debut": 2.4e9, "f_fin": 2.4012e9, "points": 401, "f_centre": 2.4006e9}"#));
    let r = sim(&d);
    let lues: Vec<f64> = t(&r["touchstone"]).lines().filter(|l| !l.starts_with(['!', '#']))
        .map(|l| l.split(' ').next().unwrap_or("").parse().unwrap_or(f64::NAN)).collect();
    assert!(lues.len() == els(&r["freqs"]).len());
    assert!(lues.iter().zip(els(&r["freqs"])).all(|(l, f)| (l - n(f)).abs() < 0.01), "frequences arrondies");
}

/// LE PLAN PERCE SOUS LA MOITIE DE LA PISTE : `plans_absents` par troncon.
///
/// Attendu independant : deux analyses separees, l'une sur l'empilage entier,
/// l'autre sur un empilage ou cette couche n'est plus un plan ; la liaison des
/// deux est leur produit de matrices.
fn un_plan_absent_sous_un_troncon() {
    let empilage = |role: &str| vec![_cu("TOP", "signal"), _di("pp", 0.2, 4.3), _cu("L2", role), _di("ame", 0.8, 4.3), _cu("L3", "plane")];
    let doc = |p: Vec<Json>, v: Vec<Json>, role: &str| {
        let mut d = _doc_couplage_p(p, v, Some(empilage(role)), Some(j(r#"[["D_P", "D_N"]]"#)));
        poser(&mut d, "net", "D_P");
        d
    };
    let perce = |mut o: Json| {
        poser(&mut o, "plans_absents", vec!["L2"]);
        o
    };
    let bout = |x: f64, y: f64, net: &str| _pis(x, y, x + 20.0, y, net);
    let calcule = |mut d: Json| match simuler(&mut d, None, true, None) {
        Ok(r) => r,
        Err(e) => panic!("{e}"),
    };
    let mele = calcule(doc(vec![bout(0.0, 0.0, "D_P"), perce(bout(20.0, 0.0, "D_P"))],
                           vec![bout(0.0, 0.45, "D_N"), perce(bout(20.0, 0.45, "D_N"))], "plane"));
    let couvert = calcule(doc(vec![bout(0.0, 0.0, "D_P")], vec![bout(0.0, 0.45, "D_N")], "plane"));
    let nu = calcule(doc(vec![bout(0.0, 0.0, "D_P")], vec![bout(0.0, 0.45, "D_N")], "signal"));
    let z = |r: &Resultat, i: usize| (n(&r.json["segments"][i]["z0"]), n(&r.json["couplage"]["chaleur"][i]["z_diff"]));
    assert!(z(&mele, 0) == z(&couvert, 0) && z(&mele, 1) == z(&nu, 0),
            "{:?} {:?} contre {:?} {:?}", z(&mele, 0), z(&mele, 1), z(&couvert, 0), z(&nu, 0));
    assert!(z(&mele, 1).0 > 1.3 * z(&mele, 0).0, "le plan perce ne se voit pas : {:?}", z(&mele, 1));
    let produit = |a: &tl::Abcd, b: &tl::Abcd| -> tl::Abcd {
        std::array::from_fn(|i| std::array::from_fn(|k| a[i][0] * b[0][k] + a[i][1] * b[1][k]))
    };
    for (quoi, m, a, b) in [("ligne", &mele.abcd, &couvert.abcd, &nu.abcd), ("paire", &mele.abcd_dd, &couvert.abcd_dd, &nu.abcd_dd)] {
        assert!(!m.is_empty() && m.len() == a.len());
        for k in 0..m.len() {
            let p = produit(&a[k], &b[k]);
            for i in 0..4 {
                let (vu, du) = (m[k][i / 2][i % 2], p[i / 2][i % 2]);
                assert!((vu - du).norm() < 1e-6 * du.norm().max(1e-3), "{quoi}, point {k} : {vu} contre {du}");
            }
        }
    }
    // LA PARTENAIRE SUR L3, que le plan L2 blinde ou non selon le troncon.
    let v = vec![_pis_c(0.0, 0.0, 20.0, 0.0, "D_N", 4)];
    let vus = |o: Json| els(&sim(&doc(vec![o], v.clone(), "plane"))["couplage"]["superposes"]).len();
    assert!(vus(bout(0.0, 0.0, "D_P")) == 0 && vus(perce(bout(0.0, 0.0, "D_P"))) == 1, "le plan perce blinde encore");
    for mauvais in [r#""L2""#, "[3]", r#"["a","b","c","d","e","f"]"#] {
        let mut o = bout(0.0, 0.0, "D_P");
        poser(&mut o, "plans_absents", j(mauvais));
        assert!(simuler(&mut doc(vec![o], vec![], "plane"), None, false, None).is_err_and(|e| !e.interne), "{mauvais} accepte");
    }
}

/// `l_victime`, `l_voisine`, `c_victime`, `c_voisine`, contre deux attendus
/// independants : loin l'une de l'autre, chaque piste a la self et la capacite
/// de sa ligne seule (Z0 racine(eps) / c et racine(eps) / (c Z0)) ; et de pres,
/// Z_impair = racine((L - Lm) / (C + Cm)).
fn les_diagonales_du_longement() {
    let doc = |y: f64, w: f64| sim(&_doc_couplage(vec![_pis(0.0, 0.0, 20.0, 0.0, "SIG")], vec![_pis_l(0.0, y, 20.0, y, "VOI", 0, w)]));
    let r = doc(3.0, 0.5);
    let large = sim(&_doc_couplage(vec![_pis_l(0.0, 0.0, 20.0, 0.0, "SIG", 0, 0.5)], vec![]));
    let f = &r["couplage"]["paires"][0];
    for (seg, l, c) in [(&r["segments"][0], "l_victime", "c_victime"), (&large["segments"][0], "l_voisine", "c_voisine")] {
        let (z, k) = (n(&seg["z0_statique"]), n(&seg["eps_eff_statique"]).sqrt() / tl::C_0);
        proche(n(&f[l]), z * k, 0.01, l);
        proche(n(&f[c]), k / z, 0.01, c);
    }
    let f = &doc(0.35, 0.25)["couplage"]["paires"][0];
    let z = ((n(&f["l_victime"]) - n(&f["l_mutuelle"])) / (n(&f["c_victime"]) + n(&f["c_mutuelle"]))).sqrt();
    proche(z, n(&f["z_impair"]), 1e-3, "Z impair");
}

pub fn banc() {
    titre("Ce que le calcul ne couvre pas");
    T("bilan d'impact physique HF et zone de vigilance du retour", bilan_impact_physique_hf_et_zone_de_vigilance);
    T("cascade differentielle : modes Sdd, Scc, Scd et touchstone mixte", la_cascade_differentielle_produit_sdd_scc_scd);
    T("une paire envoyee entiere est partagee avant la cascade", une_paire_envoyee_entiere_est_partagee_avant_la_cascade);
    T("une paire qui se croise reste une paire", une_paire_qui_se_croise_reste_une_paire);
    T("au-dela du plafond de sections, la cascade reste couplee et reversible", au_dela_du_plafond_la_cascade_reste_couplee);
    T("une portion de paire borne sa partenaire", une_portion_de_paire_borne_sa_partenaire);
    T("une vraie difference de longueur reste entiere", une_vraie_difference_de_longueur_reste_entiere);
    T("un troncon se coupe ou l'ecart de la paire change", un_troncon_se_coupe_ou_l_ecart_change);
    T("un escalier d'ecarts tient sous la borne de morceaux", un_escalier_d_ecarts_tient_sous_la_borne);
    T("une voisine quelconque ne fait pas une paire", une_voisine_quelconque_ne_fait_pas_une_paire);
    T("les deux modes dispersent chacun a sa facon", les_deux_modes_dispersent_chacun_a_sa_facon);
    T("un troncon illisible refuse la cascade", un_troncon_illisible_refuse_la_cascade);
    T("le Touchstone garde ses frequences sur une bande etroite", le_touchstone_garde_ses_frequences);
    T("un plan absent sous un troncon change sa section, et elle seule", un_plan_absent_sous_un_troncon);
    T("les diagonales L et C du longement sont celles de chaque piste", les_diagonales_du_longement);
    T("un moignon double sur deux couches n'est pas une derivation", un_moignon_double_sur_deux_couches_n_est_pas_une_derivation);
}
