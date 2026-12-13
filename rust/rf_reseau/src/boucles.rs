//! L'inductance d'une boucle de courant sur la carte, au-dessus de son plan de reference.
//!
//! Une boucle est une suite de MORCEAUX droits -- pistes, corps de composant, vias --, en
//! millimetres, z compte au-dessus du plan. Son inductance est la somme des selfs et
//! mutuelles PARTIELLES de tous les morceaux deux a deux :
//!
//!   L = somme_i Lp(i) + somme_{i != j} M(i, j) + [plan] somme_{i, j} M(i, image(j))
//!
//! LE PLAN EST UNE IMAGE, celle de `bobines::_image` : miroir en z, courant horizontal
//! renverse, vertical garde. C'est lui qui ferme la boucle d'une piste : une boucle « par le
//! plan » finit donc par deux morceaux verticaux qui descendent jusqu'a z = 0 (les vias), et
//! le retour se lit sous la piste sans qu'on le dessine. Sans plan, les morceaux doivent
//! former la boucle a eux seuls (retour par une piste de masse).
//!
//! DEUX NOYAUX, LES MEMES QU'AILLEURS. Deux morceaux paralleles prennent la forme exacte de
//! `ligne_mom::mutuelle_partielle` (le signe suit le sens des courants, et deux morceaux
//! bout a bout restent finis) ; deux morceaux obliques, l'integrale de Neumann de
//! `bobines::_neumann`. La self propre est `inductance_partielle_propre` au rayon geometrique
//! moyen du ruban, 0,2235 (w + t) -- le rayon pour un via.
//!
//! Ce que le modele n'est pas : un plan PARFAIT (pas de fente, pas de bord), des courants
//! filaires (pas d'effet de proximite dans le ruban). La fente se chiffre a part, par
//! `bobines::z_fente`.

use crate::bobines::{P3, _neumann};
use crate::surfaces::MU_0;
use crate::{tl, ErreurRF, Res};
use em::simulation_em::base::*;

/// Epaisseur de cuivre par defaut (mm), pour le rayon moyen d'un ruban.
pub const EP_CUIVRE_MM: f64 = 0.035;
pub const MAX_MORCEAUX: usize = 400;

/// Un morceau : P -> Q (m), son rayon equivalent (m), le signe de son courant.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Morceau {
    pub p: P3,
    pub q: P3,
    pub r: f64,
    pub w: f64,
}

fn sous(a: &P3, b: &P3) -> P3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
fn scal(a: &P3, b: &P3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
fn norme(a: &P3) -> f64 {
    scal(a, a).sqrt()
}

/// L'image dans le plan z = 0 (meme regle que `bobines::_image`).
pub fn image(m: &Morceau) -> Morceau {
    Morceau { p: [m.p[0], m.p[1], -m.p[2]], q: [m.q[0], m.q[1], -m.q[2]], r: m.r, w: -m.w }
}

/// La mutuelle (H) de deux morceaux, chacun pondere par son courant.
pub fn mutuelle(a: &Morceau, b: &Morceau) -> Res<f64> {
    let (ua, ub) = (sous(&a.q, &a.p), sous(&b.q, &b.p));
    let (la, lb) = (norme(&ua), norme(&ub));
    if la < 1e-12 || lb < 1e-12 {
        return Ok(0.0);
    }
    let e = [ua[0] / la, ua[1] / la, ua[2] / la];
    let eb = [ub[0] / lb, ub[1] / lb, ub[2] / lb];
    let croix = norme(&[e[1] * eb[2] - e[2] * eb[1], e[2] * eb[0] - e[0] * eb[2], e[0] * eb[1] - e[1] * eb[0]]);
    if croix < 1e-9 {
        // paralleles : la forme exacte, sur l'axe de `a`
        let (z3, z4) = (scal(&sous(&b.p, &a.p), &e), scal(&sous(&b.q, &a.p), &e));
        let v = sous(&b.p, &a.p);
        let d = norme(&[v[0] - z3 * e[0], v[1] - z3 * e[1], v[2] - z3 * e[2]]).max(a.r.max(b.r));
        return Ok(a.w * b.w * tl::mutuelle_partielle(0.0, la, z3, z4, d)?);
    }
    let seg = |m: &Morceau| (vec![m.p], vec![m.q], vec![m.w]);
    Ok(_neumann(&seg(a), &seg(b)))
}

/// L de la boucle (H) et ses trois parts : selfs propres, mutuelles entre morceaux, plan.
pub fn inductance_boucle(morceaux: &[Morceau], plan: bool) -> Res<(f64, f64, f64, f64)> {
    let mut propre = 0.0;
    let mut mut_ = 0.0;
    let mut pl = 0.0;
    for (i, a) in morceaux.iter().enumerate() {
        let l = norme(&sous(&a.q, &a.p));
        if l > 1e-12 {
            propre += tl::inductance_partielle_propre(0.0, l, a.r)?;
        }
        for (j, b) in morceaux.iter().enumerate() {
            if j != i {
                mut_ += mutuelle(a, b)?;
            }
            if plan {
                pl += mutuelle(a, &image(b))?;
            }
        }
    }
    Ok((propre + mut_ + pl, propre, mut_, pl))
}

/// POST /api/boucles : `{"boucles":[{"cle", "plan", "morceaux":[{"a":[x,y,z], "b":[x,y,z],
/// "largeur"} | {..., "rayon"}]}]}`, en millimetres, z au-dessus du plan.
pub fn boucles(doc: &Json) -> Res<Json> {
    let liste = els(&doc["boucles"]);
    let mut out = Vec::new();
    for b in liste {
        let mut ms = Vec::new();
        for m in els(&b["morceaux"]) {
            let pt = |v: &Json| -> Res<P3> {
                let c = els(v);
                if c.len() != 3 {
                    return Err(ErreurRF::new("Un morceau de boucle n'a pas ses trois coordonnées.", "a et b sont [x, y, z] en millimètres."));
                }
                Ok([nb(&c[0]) * 1e-3, nb(&c[1]) * 1e-3, nb(&c[2]) * 1e-3])
            };
            let r = if m["rayon"].vrai() { nb(&m["rayon"]) } else { 0.2235 * (_nombre(&m["largeur"], 0.25) + EP_CUIVRE_MM) };
            ms.push(Morceau { p: pt(&m["a"])?, q: pt(&m["b"])?, r: r.max(1e-3) * 1e-3, w: 1.0 });
        }
        if ms.len() > MAX_MORCEAUX {
            return Err(ErreurRF::new(format!("Une boucle de {} morceaux dépasse la limite de {MAX_MORCEAUX}.", ms.len()), "Simplifier le chemin."));
        }
        let (l, propre, mutu, plan) = inductance_boucle(&ms, b["plan"].vrai())?;
        out.push(obj! {"cle" => b["cle"].clone(), "L_H" => l, "propre_H" => propre, "mutuelle_H" => mutu, "plan_H" => plan});
    }
    Ok(obj! {"boucles" => out, "mu0" => MU_0})
}

#[cfg(test)]
mod essais {
    use super::*;

    fn m(p: [f64; 3], q: [f64; 3], r_mm: f64) -> Morceau {
        Morceau { p: p.map(|v| v * 1e-3), q: q.map(|v| v * 1e-3), r: r_mm * 1e-3, w: 1.0 }
    }

    /// Le carré de côté a en fil de rayon r : (2 mu0 a / pi)(ln(a/r) - 0,774), la formule des manuels.
    #[test]
    fn le_carre_retombe_sur_la_formule_des_manuels() {
        let (a, r) = (10.0, 0.1);
        let c = [[0.0, 0.0, 0.0], [a, 0.0, 0.0], [a, a, 0.0], [0.0, a, 0.0]];
        let ms: Vec<Morceau> = (0..4).map(|i| m(c[i], c[(i + 1) % 4], r)).collect();
        let (l, ..) = inductance_boucle(&ms, false).unwrap();
        let attendu = 2.0 * MU_0 * a * 1e-3 / std::f64::consts::PI * ((a / r).ln() - 0.774);
        assert!((l / attendu - 1.0).abs() < 0.02, "carré : {l} au lieu de {attendu}");
    }

    /// La piste de référence (aussi dans editeur-pcb/test/essais-controles.js) : 10 mm à 0,2 mm du plan,
    /// largeur 0,3, deux vias de rayon 0,15 aux bouts. Proche du microruban, 0,35 nH/mm.
    #[test]
    fn la_piste_de_reference_sur_son_plan() {
        let r = 0.2235 * (0.3 + EP_CUIVRE_MM);
        let ms = [m([0.0, 0.0, 0.0], [0.0, 0.0, 0.2], 0.15), m([0.0, 0.0, 0.2], [10.0, 0.0, 0.2], r), m([10.0, 0.0, 0.2], [10.0, 0.0, 0.0], 0.15)];
        let (l, ..) = inductance_boucle(&ms, true).unwrap();
        assert!((l * 1e9 - REF_PISTE_NH).abs() < 0.005, "piste : {} nH", l * 1e9);
        // le plan ramène la boucle près de la piste : sans lui elle n'est pas fermée et vaut bien plus
        let (libre, ..) = inductance_boucle(&ms, false).unwrap();
        assert!(libre > 2.0 * l);
    }
    pub const REF_PISTE_NH: f64 = 3.3667;
}
