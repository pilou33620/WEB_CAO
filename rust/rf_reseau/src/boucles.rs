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
//! UN SEUL NOYAU. L'integrale de Neumann, exacte le long du morceau le plus long (asinh) et sommee
//! par Gauss-Legendre adaptatif le long de l'autre : juste pour deux morceaux presque
//! paralleles comme pour deux morceaux qui se touchent par un bout. Paralleles, c'est la forme
//! exacte de `ligne_mom::mutuelle_partielle` ; loin l'un de l'autre, `bobines::_neumann` suffit.
//!
//! LES RUBANS ONT UNE LARGEUR. Tout morceau HORIZONTAL est un ruban a plat de largeur r / 0,2235 :
//! sa self est prise au rayon geometrique moyen 0,2235 (w + t), et sa distance a un autre
//! ruban -- l'image comprise -- est leur distance geometrique moyenne, pas celle des axes.
//! Avec celle des axes, une piste plus large que cinq fois sa hauteur tombait a zero. Un
//! morceau vertical (via) est un barreau de rayon r. z est la face du cuivre cote plan : en
//! haute frequence le courant y coule.
//!
//! Ce que le modele n'est pas : un plan PARFAIT (pas de fente, pas de bord), des courants
//! filaires (courant uniforme dans la largeur : +1 a +7 % sur Hammerstad-Jensen). La fente se chiffre a part, par
//! `bobines::z_fente`.

use crate::bobines::{P3, _GL_W, _GL_X, _neumann};
use crate::surfaces::MU_0;
use crate::{tl, ErreurRF, Res};
use em::simulation_em::base::*;
use std::f64::consts::PI;

/// Epaisseur de cuivre par defaut (mm), pour le rayon moyen d'un ruban.
pub const EP_CUIVRE_MM: f64 = 0.035;
pub const MAX_MORCEAUX: usize = 400;
/// Rayon geometrique moyen d'un ruban, en part de sa largeur (w + t).
pub const RGM_RUBAN: f64 = 0.2235;

/// Un morceau : P -> Q (m), son rayon equivalent (m) -- 0,2235 (w + t) pour un ruban --, le signe de son courant.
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

/// La distance geometrique moyenne de deux rubans horizontaux paralleles de largeurs wa et wb,
/// decales de `x` a plat et de `h` en hauteur : la moyenne de ln(distance) sur les deux
/// largeurs, par la double primitive de ln sqrt(u^2 + h^2).
fn dgm(wa: f64, wb: f64, x: f64, h: f64) -> f64 {
    let d = x.hypot(h);
    if wa * wb <= 0.0 || d > 5.0 * (wa + wb) {
        return d; // au loin, la largeur ne pese plus (moins de 0,1 %)
    }
    let g = |u: f64| {
        let d2 = u * u + h * h;
        if d2 <= 0.0 { 0.0 } else { (u * u - h * h) / 4.0 * d2.ln() - 0.75 * u * u + if h > 0.0 { u * h * (u / h).atan() } else { 0.0 } }
    };
    let (s, t) = ((wa + wb) / 2.0, (wa - wb) / 2.0);
    ((g(x + s) - g(x + t) - g(x - t) + g(x - s)) / (wa * wb)).exp()
}

/// Gauss-Legendre a 6 points, l'intervalle coupe en deux tant que les moities ne redonnent pas le tout.
fn integrer(f: &dyn Fn(f64) -> f64, a: f64, b: f64, tout: f64, profondeur: u32) -> f64 {
    let m = 0.5 * (a + b);
    let (g, d) = (gauss(f, a, m), gauss(f, m, b));
    if profondeur == 0 || (g + d - tout).abs() <= 1e-6 * (g + d).abs() {
        return g + d;
    }
    integrer(f, a, m, g, profondeur - 1) + integrer(f, m, b, d, profondeur - 1)
}
fn gauss(f: &dyn Fn(f64) -> f64, a: f64, b: f64) -> f64 {
    0.5 * (b - a) * (0..6).map(|k| _GL_W[k] * f(0.5 * (a + b + (b - a) * _GL_X[k]))).sum::<f64>()
}

/// La mutuelle (H) de deux morceaux, chacun pondere par son courant.
pub fn mutuelle(a: &Morceau, b: &Morceau) -> Res<f64> {
    let (la, lb) = (norme(&sous(&a.q, &a.p)), norme(&sous(&b.q, &b.p)));
    if la < 1e-12 || lb < 1e-12 {
        return Ok(0.0);
    }
    // la forme exacte court le long de `b`, le plus long des deux
    let (a, b, la, lb) = if la > lb { (b, a, lb, la) } else { (a, b, la, lb) };
    let (ua, ub) = (sous(&a.q, &a.p), sous(&b.q, &b.p));
    let e = [ub[0] / lb, ub[1] / lb, ub[2] / lb];
    let cos = scal(&ua, &e) / la;
    if cos.abs() < 1e-9 {
        return Ok(0.0);
    }
    let large = |m: &Morceau| if (m.q[2] - m.p[2]).abs() < 1e-12 { m.r / RGM_RUBAN } else { 0.0 };
    let (wa, wb, rmin) = (large(a), large(b), a.r.max(b.r));
    // un point de `a` vu de `b` : son abscisse sur l'axe de `b`, et sa distance a cet axe
    let vu = |x: &P3| -> (f64, f64) {
        let v = sous(x, &b.p);
        let s = scal(&v, &e);
        let n = [v[0] - s * e[0], v[1] - s * e[1], v[2] - s * e[2]];
        (s, dgm(wa, wb, n[0].hypot(n[1]), n[2].abs()).max(rmin))
    };
    let croix = norme(&[ua[1] * e[2] - ua[2] * e[1], ua[2] * e[0] - ua[0] * e[2], ua[0] * e[1] - ua[1] * e[0]]) / la;
    if croix < 1e-9 {
        let ((s1, d), (s2, _)) = (vu(&a.p), vu(&a.q));
        return Ok(a.w * b.w * tl::mutuelle_partielle(0.0, lb, s1, s2, d)?);
    }
    let milieu = |m: &Morceau| [0.5 * (m.p[0] + m.q[0]), 0.5 * (m.p[1] + m.q[1]), 0.5 * (m.p[2] + m.q[2])];
    if norme(&sous(&milieu(a), &milieu(b))) > 2.0 * (la + lb) {
        let seg = |m: &Morceau| (vec![m.p], vec![m.q], vec![m.w]);
        return Ok(_neumann(&seg(a), &seg(b)));
    }
    let f = |t: f64| {
        let (s, d) = vu(&[a.p[0] + t * ua[0], a.p[1] + t * ua[1], a.p[2] + t * ua[2]]);
        ((lb - s) / d).asinh() + (s / d).asinh()
    };
    Ok(MU_0 / (4.0 * PI) * a.w * b.w * cos * la * integrer(&f, 0.0, 1.0, gauss(&f, 0.0, 1.0), 12))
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
        // chaque paire une fois : M(i, j) = M(j, i), l'image aussi
        for (j, b) in morceaux.iter().enumerate().skip(i) {
            let double = if j == i { 1.0 } else { 2.0 };
            if j != i {
                mut_ += double * mutuelle(a, b)?;
            }
            if plan {
                pl += double * mutuelle(a, &image(b))?;
            }
        }
    }
    Ok((propre + mut_ + pl, propre, mut_, pl))
}

/// POST /api/boucles : `{"boucles":[{"cle", "plan", "morceaux":[{"a":[x,y,z], "b":[x,y,z],
/// "largeur"} | {..., "rayon"}]}]}`, en millimetres, z au-dessus du plan. `rayon` est celui d'un
/// via ; sur un morceau horizontal, le rayon geometrique moyen du ruban.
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
            let r = if m["rayon"].vrai() { nb(&m["rayon"]) } else { RGM_RUBAN * (_nombre(&m["largeur"], 0.25) + EP_CUIVRE_MM) };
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
    pub const REF_PISTE_NH: f64 = 3.4661;

    /// L' (H/m) d'un microruban dans l'air, epaisseur de cuivre comprise (Hammerstad-Jensen) : Z0/c.
    fn l_hammerstad_jensen(w: f64, h: f64, t: f64) -> f64 {
        let (u, t) = (w / h, t / h);
        let u = u + t / PI * (1.0 + 4.0 * 1f64.exp() * t.recip() * (6.517 * u).sqrt().tanh().powi(2)).ln();
        let f = 6.0 + (2.0 * PI - 6.0) * (-(30.666 / u).powf(0.7528)).exp();
        MU_0 / (2.0 * PI) * (f / u + (1.0 + 4.0 / (u * u)).sqrt()).ln()
    }

    /// Une piste large ne tombe pas a zero : L' tient Hammerstad-Jensen de w/h = 0,5 a 30.
    /// La difference de deux longueurs ote les vias et les bouts.
    #[test]
    fn la_piste_large_tient_hammerstad_jensen() {
        for h in [0.1, 0.2, 0.5, 1.5] {
            for u in [0.5, 1.0, 2.0, 3.0, 5.0, 10.0, 20.0, 30.0] {
                let w = u * h;
                let boucle = |d: f64| {
                    let r = RGM_RUBAN * (w + EP_CUIVRE_MM);
                    let ms = [m([0.0, 0.0, 0.0], [0.0, 0.0, h], 0.15), m([0.0, 0.0, h], [d, 0.0, h], r), m([d, 0.0, h], [d, 0.0, 0.0], 0.15)];
                    inductance_boucle(&ms, true).unwrap().0
                };
                let d = 20.0 * w.max(5.0 * h);
                let (lp, hj) = ((boucle(2.0 * d) - boucle(d)) / (d * 1e-3), l_hammerstad_jensen(w, h, EP_CUIVRE_MM));
                assert!((-0.01..0.08).contains(&(lp / hj - 1.0)), "h {h} w {w} : {:.4} nH/mm au lieu de {:.4}", lp * 1e6, hj * 1e6);
            }
        }
    }

    /// Un aller et un retour presque paralleles : la somme de Neumann posee a plat, au pas de 10 um.
    #[test]
    fn deux_morceaux_presque_paralleles_tiennent_neumann_dense() {
        let dense = |a: &Morceau, b: &Morceau| {
            let n = 2000;
            let pt = |m: &Morceau, k: usize| [0, 1, 2].map(|i| m.p[i] + (k as f64 + 0.5) / n as f64 * (m.q[i] - m.p[i]));
            let pb: Vec<P3> = (0..n).map(|k| pt(b, k)).collect();
            let s: f64 = (0..n).map(|k| { let x = pt(a, k); pb.iter().map(|y| 1.0 / norme(&sous(&x, y))).sum::<f64>() }).sum();
            1e-7 * a.w * b.w * scal(&sous(&a.q, &a.p), &sous(&b.q, &b.p)) * s / (n * n) as f64
        };
        for d in [5.0, 10.0, 20.0] {
            let (a, b) = (m([0.0, 0.0, 0.2], [d, 0.0, 0.2], 0.02), m([d, 0.5, 0.2], [0.0, 0.4, 0.2], 0.02));
            for (x, y) in [(a, b), (a, image(&b)), (a, m([d, 0.0, 0.2], [2.0 * d, 0.02 * d, 0.2], 0.02))] {
                let (obtenu, attendu) = (mutuelle(&x, &y).unwrap(), dense(&x, &y));
                assert!((obtenu / attendu - 1.0).abs() < 0.005, "{d} mm : {} nH au lieu de {}", obtenu * 1e9, attendu * 1e9);
                assert!((mutuelle(&y, &x).unwrap() / obtenu - 1.0).abs() < 1e-4, "M(i, j) n'est pas M(j, i)");
            }
        }
        // et la boucle fermee reste positive : 20 mm d'aller-retour tombait sous zero
        let c = [[0.0, 0.0, 0.2], [20.0, 0.0, 0.2], [20.0, 0.5, 0.2], [0.0, 0.4, 0.2]];
        let ms: Vec<Morceau> = (0..4).map(|i| m(c[i], c[(i + 1) % 4], RGM_RUBAN * 0.335)).collect();
        let (l, ..) = inductance_boucle(&ms, false).unwrap();
        // la ligne bifilaire : (mu0/pi) ln(ecart/r) par metre, sur l'ecart moyen
        let bifilaire = MU_0 / PI * (0.45f64 / (RGM_RUBAN * 0.335)).ln() * 20e-3;
        assert!((l / bifilaire - 1.0).abs() < 0.06, "aller-retour de 20 mm : {} nH au lieu de {}", l * 1e9, bifilaire * 1e9);
    }
}
