//! Les bouts de piste orphelins, les moignons de vias, les branches en T, les quartz, la
//! protection ESD et le courant face à la largeur.

use crate::angles::{Noeud, Noeuds, _accrocher};
use crate::base::*;
use crate::commun::*;
use crate::regles::{Carte, Regle, RE_CONNECTEUR};
use regex::Regex;
use std::sync::LazyLock;

// ==========================================================================
// BOUTS DE PISTE ORPHELINS
// --------------------------------------------------------------------------
// Un bout de piste qui ne touche rien -- ni pastille, ni via, ni une autre piste du net, ni
// le versement de son net -- est un bout libre. On remonte la piste jusqu'à ce qui la
// retient : une pastille (la piste est une antenne), un embranchement (un moignon ; un
// dépassement s'il est court), ou rien (une piste isolée, reliée à rien). Ce qui retient
// peut tomber au milieu d'un segment : le T d'une autre piste posé sur son corps, une
// pastille qu'il traverse, le versement du net où il entre. Un via ne retient la piste que
// si le net repart de lui (`_vias_morts`). Sur un net de signal, le bout se
// juge aussi à la cadence de sa classe : un moignon réfléchit dès que son aller-retour 2T_d
// dépasse 10 % du front (20 % : critique).
// ==========================================================================

pub const DEPASSEMENT_MM: f64 = 0.5;

pub fn orphelins(k: &Carte) -> Regle {
    let (doc, couches, reg, unite, surf) = (k.doc, k.couches, k.reg, k.unite, k.surf);
    let eps = EPS_MM;
    let mut noeuds: Noeuds<usize> = IndexMap::new();
    // (tronçon, nœud de départ, nœud d'arrivée)
    let mut segs: Vec<(&Troncon, usize, usize)> = Vec::new();
    for t in k.troncons {
        if t.n.is_empty() || sans_net(&t.n) {
            continue;
        }
        let n = t.n.as_str().j();
        let a = _accrocher(&mut noeuds, &t.c, &n, (t.x1, &Json::Nul), (t.y1, &Json::Nul), eps);
        let b = _accrocher(&mut noeuds, &t.c, &n, (t.x2, &Json::Nul), (t.y2, &Json::Nul), eps);
        if a != b {
            noeuds[a].attaches.push(segs.len());
            noeuds[b].attaches.push(segs.len());
            segs.push((t, a, b));
        }
    }
    if segs.is_empty() {
        return Ok((Vec::new(), obj! {}));
    }
    // Une pastille couvre ici jusqu'à sa demi-longueur R : une piste qui s'arrête au bout
    // d'une pastille rectangulaire, hors de son cercle inscrit, y est quand même reliée.
    let morts = _vias_morts(k, &_percages(k)?, &segs)?;
    let mut couvert: HashMap<(i64, i64), Vec<(f64, f64, f64, &Json)>> = HashMap::new();
    for t in doc.liste("pastilles") {
        let t = dict(t)?;
        let (x, y) = (flr(t, "x")? * unite, flr(t, "y")? * unite);
        if morts.iter().any(|v| hyp(v.0 - x, v.1 - y) <= MEME_LIEU_MM) {
            continue;
        }
        let r = maxf(&[fl_ou(ou(&t["R"], &t["r"]), 0.0)? * unite, eps]);
        for c in _cases(CASE_MM, x, y, x, y, r)? {
            couvert.entry(c).or_default().push((x, y, r, &t["c"]));
        }
    }
    let mut grille: HashMap<(String, &str, i64, i64), Vec<usize>> = HashMap::new();
    for (q, (s, _, _)) in segs.iter().enumerate() {
        for c in _cases(CASE_MM, s.x1, s.y1, s.x2, s.y2, s.w / 2.0)? {
            grille.entry((cle(&s.c), &s.n, c.0, c.1)).or_default().push(q);
        }
    }
    let rang = _rangs(couches);
    let net_de = |nd: &Noeud<usize>| -> String { nd.n.as_str().unwrap_or("").to_string() };
    let sur_pastille = |c: &Json, x: f64, y: f64, case: &(i64, i64)| {
        couvert.get(case).is_some_and(|l| l.iter().any(|(tx, ty, r, tc)| hyp(x - tx, y - ty) <= *r && (nul(tc) || cle(tc) == cle(c))))
    };

    let attache = |nd: &Noeud<usize>| -> Option<&'static str> {
        let (x, y, c, n) = (nd.x, nd.y, &nd.c, net_de(nd));
        let case = ((x / CASE_MM).floor() as i64, (y / CASE_MM).floor() as i64);
        if sur_pastille(c, x, y, &case) {
            return Some("pastille");
        }
        if let Some(surf) = surf {
            if surf.ids.get(&n).is_some_and(|id| surf.lire(c, x, y) == *id) {
                return Some("pastille");
            }
        }
        // Un bout posé DANS le cuivre d'une autre piste du net y est relié, même à quelques
        // microns de son extrémité (un export qui arrondit les bouts d'arcs) ; un bout qui
        // la frôle sans y entrer ne l'est pas.
        for &q in grille.get(&(cle(c), n.as_str(), case.0, case.1)).into_iter().flatten() {
            if nd.attaches.contains(&q) {
                continue;
            }
            let s = segs[q].0;
            let (dx, dy) = (s.x2 - s.x1, s.y2 - s.y1);
            let f = maxf(&[0.0, minf(&[1.0, ((x - s.x1) * dx + (y - s.y1) * dy) / (dx * dx + dy * dy)])]);
            if hyp(x - s.x1 - f * dx, y - s.y1 - f * dy) <= maxf(&[s.w / 2.0, eps]) {
                return Some("noeud");
            }
        }
        match nd.attaches.len() {
            1 => Some("libre"),
            n if n >= 3 => Some("noeud"),
            _ => None,
        }
    };

    // Sur le segment q parcouru depuis `depart`, (distance, quoi) du premier point qui
    // retient le cuivre avant l'autre bout, ou None.
    let arret = |q: usize, depart: usize| -> R<Option<(f64, &'static str)>> {
        let (s, a, _) = segs[q];
        let (x1, y1, x2, y2) = if depart == a { (s.x1, s.y1, s.x2, s.y2) } else { (s.x2, s.y2, s.x1, s.y1) };
        let l = hyp(x2 - x1, y2 - y1);
        let (ux, uy) = ((x2 - x1) / l, (y2 - y1) / l);
        let mut prises: Vec<(f64, &'static str)> = Vec::new();
        for case in _cases(CASE_MM, x1, y1, x2, y2, s.w / 2.0)? {
            for &q2 in grille.get(&(cle(&s.c), s.n.as_str(), case.0, case.1)).into_iter().flatten() {
                if q2 == q || noeuds[depart].attaches.contains(&q2) {
                    continue;
                }
                let s2 = segs[q2].0;
                for (ex, ey) in [(s2.x1, s2.y1), (s2.x2, s2.y2)] {
                    let d = (ex - x1) * ux + (ey - y1) * uy;
                    if eps < d && d < l - eps && ((ex - x1) * uy - (ey - y1) * ux).abs() <= maxf(&[s.w / 2.0, eps]) {
                        prises.push((d, "noeud"));
                    }
                }
            }
            for &(tx, ty, r, tc) in couvert.get(&case).into_iter().flatten() {
                let d = ((tx - x1) * uy - (ty - y1) * ux).abs();
                if (nul(tc) || cle(tc) == cle(&s.c)) && d <= r {
                    let p = (tx - x1) * ux + (ty - y1) * uy - (r * r - d * d).sqrt();
                    if eps < p && p < l - eps {
                        prises.push((p, "pastille"));
                    }
                }
            }
        }
        if let Some(surf) = surf {
            if let (Some(id), Some(img)) = (surf.ids.get(&s.n), surf.image(&s.c)) {
                // np.arange(pas, L - eps, pas)
                let n = (((l - eps) - surf.pas) / surf.pas).ceil().max(0.0) as usize;
                if let Some(d) = (0..n).map(|q| surf.pas + q as f64 * surf.pas).find(|d| surf.lire_img(img, x1 + ux * d, y1 + uy * d) == *id) {
                    prises.push((d, "pastille"));
                }
            }
        }
        // min() de couples : la distance, puis « noeud » avant « pastille »
        Ok(prises.into_iter().reduce(|m, p| if p.0 < m.0 || (p.0 == m.0 && p.1 < m.1) { p } else { m }))
    };

    let (mut out, mut bouts) = (Vec::new(), 0i64);
    let mut vus: HashSet<usize> = HashSet::new();
    for (i_nd, nd) in noeuds.values().enumerate() {
        if nd.attaches.len() != 1 || attache(nd) != Some("libre") {
            continue;
        }
        bouts += 1;
        let (c, n) = (&nd.c, net_de(nd));
        let (mut long_, mut cur, mut q, mut fin) = (0.0, i_nd, nd.attaches[0], None);
        for _ in 0..segs.len() {
            let (s, a, b) = segs[q];
            if let Some(prise) = arret(q, cur)? {
                long_ += prise.0;
                fin = Some(prise.1);
                break;
            }
            long_ += s.longueur();
            cur = if a == cur { b } else { a };
            fin = attache(&noeuds[cur]);
            if fin.is_some() {
                break;
            }
            let att = &noeuds[cur].attaches;
            q = if att[0] == q { att[1] } else { att[0] };
        }
        if fin == Some("libre") {
            if vus.contains(&cur) {
                continue;
            }
            vus.insert(i_nd);
        }
        let w = segs[nd.attaches[0]].0.w;
        // Plus court que le bout arrondi de la piste elle-même : un arrondi d'export, pas du
        // cuivre qui dépasse.
        if (fin == Some("pastille") && long_ < w) || (fin == Some("noeud") && long_ < w / 2.0) {
            bouts -= 1;
            continue;
        }
        if fin != Some("libre") && doc.classe(&n) == ANTENNE {
            continue; // une antenne est ouverte au bout
        }
        let (base, msg) = if fin == Some("libre") {
            ("critique", format!("Piste isolée de {long_:.2} mm : reliée à rien à ses deux bouts"))
        } else if fin == Some("pastille") {
            ("vigilance", if morts.iter().any(|v| hyp(v.0 - nd.x, v.1 - nd.y) <= v.2) {
                format!("Via qui ne mène nulle part : {long_:.2} mm de piste partent d'une pastille et finissent sur un via d'où rien ne repart (antenne)")
            } else {
                format!("Bout libre : {long_:.2} mm de piste partent d'une pastille et ne mènent nulle part (antenne)")
            })
        } else if long_ <= maxf(&[DEPASSEMENT_MM, 2.0 * w]) {
            ("vigilance", format!("Dépassement de {long_:.2} mm après un coin : du cuivre qui ne mène nulle part"))
        } else {
            ("vigilance", format!("Moignon de {long_:.2} mm en bout de branche, ouvert à son extrémité"))
        };
        let mut freqs = Vec::new();
        if doc.signal(&n) {
            let er = match rang.get(&cle(c)) {
                Some(&i) => _er_entre(couches, i.saturating_sub(1), i + 1)?,
                None => 4.3,
            };
            let td = long_ * 1e-3 * er.sqrt() / C0;
            freqs = _par_frequence(reg, &doc.classe(&n), Some(&n), |_f_eval, tr| Ok((2.0 * td / tr, _dixieme(2.0 * td / tr), Json::Nul)))?;
        }
        let sev = _pire(std::iter::once(base).chain(verdicts(&freqs)));
        out.push(obj! {"regle" => "orphelin", "severite" => sev, "frequences" => freqs, "x" => nd.x / unite, "y" => nd.y / unite, "c" => c,
                       "n" => n, "msg" => msg});
    }
    Ok((out, obj! {"bouts" => bouts}))
}

// ==========================================================================
// CE QUE LES RÈGLES DE TOPOLOGIE PARTAGENT : les perçages, et le graphe d'un net
// --------------------------------------------------------------------------
// Des nœuds (couche, x, y) au pas de 20 µm, une arête par segment de piste. Un bout de piste
// posé AU MILIEU d'un autre segment du même net (un T) coupe ce segment : sans cela, la
// moitié des embranchements d'un vrai routage ne seraient pas des nœuds. Un perçage, une
// pastille et le versement du net sont des nœuds de plus, reliés à longueur nulle aux bouts
// de piste qu'ils touchent, couche par couche : le net se suit à travers la carte.
// ==========================================================================

pub const GRAIN_MM: f64 = 0.02;
/// Deux objets au même endroit : une broche et son trou, un via et sa pastille.
pub const MEME_LIEU_MM: f64 = 0.1;

/// Un perçage métallisé. `nu` : un via, pas le trou d'une broche de composant.
struct Perce {
    n: String,
    x: f64,
    y: f64,
    r: f64,
    nu: bool,
    portee: Option<(usize, usize)>,
}

impl Perce {
    fn atteint(&self, i: Option<usize>) -> bool {
        match (self.portee, i) {
            (Some((lo, hi)), Some(i)) => lo <= i && i <= hi,
            _ => true,
        }
    }
}

/// Les broches des composants : case -> (x, y, net, repère, valeur).
pub(crate) fn _broches<'a>(k: &Carte<'a>) -> R<HashMap<(i64, i64), Vec<(f64, f64, &'a Json)>>> {
    let mut out: HashMap<(i64, i64), Vec<(f64, f64, &Json)>> = HashMap::new();
    for cp in k.doc.liste("composants") {
        for b in els(&dict(cp)?["broches"]) {
            let (x, y) = (flr(b, "x")? * k.unite, flr(b, "y")? * k.unite);
            out.entry(((x / CASE_MM).floor() as i64, (y / CASE_MM).floor() as i64)).or_default().push((x, y, cp));
        }
    }
    Ok(out)
}

/// Le composant dont une broche est posée en (x, y).
pub(crate) fn _broche_en<'a>(broches: &HashMap<(i64, i64), Vec<(f64, f64, &'a Json)>>, x: f64, y: f64) -> Option<&'a Json> {
    let c = |v: f64, d: f64| ((v + d) / CASE_MM).floor() as i64;
    (c(x, -MEME_LIEU_MM)..=c(x, MEME_LIEU_MM)).flat_map(|i| (c(y, -MEME_LIEU_MM)..=c(y, MEME_LIEU_MM)).map(move |j| (i, j)))
        .find_map(|c| broches.get(&c)?.iter().find(|(bx, by, _)| hyp(bx - x, by - y) < MEME_LIEU_MM).map(|b| b.2))
}

fn _percages(k: &Carte) -> R<Vec<Perce>> {
    let (doc, unite) = (k.doc, k.unite);
    let rang = _rangs(k.couches);
    let broches = _broches(k)?;
    // l'éditeur donne la portée de ses vias et pas celle des trous de composant : quand le
    // document en porte, un trou sans portée est celui d'une pièce (non montée, par exemple)
    let portees = doc.liste("percages").iter().any(|t| t["de"].vrai());
    let mut out = Vec::new();
    let mut lieux: HashMap<(i64, i64), Vec<usize>> = HashMap::new();
    for t in doc.liste("percages") {
        let t = dict(t)?;
        let (x, y) = (flr(t, "x")? * unite, flr(t, "y")? * unite);
        lieux.entry(((x / CASE_MM).floor() as i64, (y / CASE_MM).floor() as i64)).or_default().push(out.len());
        out.push(Perce { n: str_ou_vide(&t["n"]), x, y, r: fl_ou(&t["d"], 0.3)? * unite / 2.0 + 0.1,
                         nu: (t["de"].vrai() || !portees) && _broche_en(&broches, x, y).is_none(),
                         portee: rang.get(&cle(&t["de"])).zip(rang.get(&cle(&t["a"]))).map(|(a, b)| tri2(*a, *b)) });
    }
    // la collerette du via, quand le document la donne
    for t in doc.liste("pastilles") {
        let t = dict(t)?;
        let (x, y) = (flr(t, "x")? * unite, flr(t, "y")? * unite);
        for c in _cases(CASE_MM, x, y, x, y, MEME_LIEU_MM)? {
            for &q in lieux.get(&c).into_iter().flatten() {
                if hyp(out[q].x - x, out[q].y - y) <= MEME_LIEU_MM {
                    out[q].r = maxf(&[out[q].r, fl_ou(&t["r"], 0.0)? * unite]);
                }
            }
        }
    }
    Ok(out)
}

/// Les vias, au grain du graphe : les lieux des perçages qui ne sont pas des trous de composant.
pub(crate) fn _lieux_des_vias(k: &Carte) -> R<HashSet<(i64, i64)>> {
    Ok(_percages(k)?.iter().filter(|v| v.nu).map(|v| (round0(v.x / GRAIN_MM), round0(v.y / GRAIN_MM))).collect())
}

/// Le net `n` a-t-il du cuivre de plan ou de versement sur la couche `c` (toutes : None),
/// au contact d'un rond de rayon r ? On regarde aussi un peu autour : une pastille à
/// freins thermiques est posée dans un vide.
fn _touche_plan(k: &Carte, n: &str, c: Option<&Json>, x: f64, y: f64, r: f64) -> bool {
    let Some(surf) = k.surf else { return false };
    let Some(&id) = surf.ids.get(n) else { return false };
    surf.images.iter().filter(|(nom, _)| c.is_none_or(|c| c.as_str() == Some(nom))).any(|(_, img)| {
        surf.lire_img(img, x, y) == id
            || [r, r + 0.2, r + 0.4, r + 0.6].iter().any(|d| (0..16).any(|q| {
                let a = q as f64 * PI / 8.0;
                surf.lire_img(img, x + d * a.cos(), y + d * a.sin()) == id
            }))
    })
}

/// Une couche de l'empilage déclarée plan du net `n`, que l'un des perçages traverse.
fn _plan_declare(k: &Carte, n: &str, v: &Perce) -> bool {
    k.couches.iter().enumerate().any(|(i, c)| c["role"].as_str() == Some("plane") && c["net"].as_str() == Some(n) && v.atteint(Some(i)))
}

/// Les vias d'où le net ne repart pas : une seule piste y arrive, et ni plan ni broche ne
/// l'y attend. Rend (x, y, r) de chacun.
fn _vias_morts(k: &Carte, percages: &[Perce], segs: &[(&Troncon, usize, usize)]) -> R<Vec<(f64, f64, f64)>> {
    // sans broches dans le document, un trou de composant ne se distingue pas d'un via
    if !k.doc.liste("composants").iter().any(|c| !els(&c["broches"]).is_empty()) && k.doc.liste("percages").iter().all(|t| !t["de"].vrai()) {
        return Ok(Vec::new());
    }
    let rang = _rangs(k.couches);
    let mut grille: HashMap<(&str, i64, i64), Vec<usize>> = HashMap::new();
    for (q, (s, _, _)) in segs.iter().enumerate() {
        for c in _cases(CASE_MM, s.x1, s.y1, s.x2, s.y2, s.w / 2.0)? {
            grille.entry((&s.n, c.0, c.1)).or_default().push(q);
        }
    }
    let mut out = Vec::new();
    for v in percages.iter().filter(|v| v.nu && !v.n.is_empty() && !sans_net(&v.n)) {
        let mut touche: BTreeSet<usize> = BTreeSet::new();
        for c in _cases(CASE_MM, v.x, v.y, v.x, v.y, v.r)? {
            touche.extend(grille.get(&(v.n.as_str(), c.0, c.1)).into_iter().flatten()
                .filter(|q| { let s = segs[**q].0; v.atteint(rang.get(&cle(&s.c)).copied()) && _dist_segment(s, v.x, v.y) < v.r + s.w / 2.0 }));
        }
        let couches: HashSet<String> = touche.iter().map(|q| cle(&segs[*q].0.c)).collect();
        // les bouts, hors du via, des segments qui y passent : au-delà d'un, la piste continue
        let sorties: HashSet<usize> = touche.iter().flat_map(|q| { let (s, a, b) = segs[*q]; [(a, s.x1, s.y1), (b, s.x2, s.y2)] })
            .filter(|(_, x, y)| hyp(x - v.x, y - v.y) > v.r).map(|e| e.0).collect();
        if couches.len() == 1 && sorties.len() == 1 && !_touche_plan(k, &v.n, None, v.x, v.y, v.r) && !_plan_declare(k, &v.n, v) {
            out.push((v.x, v.y, v.r));
        }
    }
    Ok(out)
}

/// La distance d'un point à l'axe d'un tronçon.
fn _dist_segment(s: &Troncon, x: f64, y: f64) -> f64 {
    let (dx, dy) = (s.x2 - s.x1, s.y2 - s.y1);
    let f = (((x - s.x1) * dx + (y - s.y1) * dy) / (dx * dx + dy * dy).max(1e-12)).clamp(0.0, 1.0);
    hyp(x - s.x1 - f * dx, y - s.y1 - f * dy)
}

type NoeudTopo = (String, i64, i64);

/// Le graphe d'un net : ses nœuds dans leur ordre d'apparition, avec leur couche et leur
/// position, et leurs arêtes (voisin, longueur, tronçon -- None : une liaison sans piste).
#[derive(Default)]
struct GrapheTopo<'a> {
    noeuds: IndexMap<NoeudTopo, (&'a Json, f64, f64)>,
    adj: Vec<Vec<(usize, f64, Option<usize>)>>,
    /// Les pastilles qui ne sont pas de simples vias, et leur composant quand on le connaît.
    charges: IndexMap<usize, Option<&'a Json>>,
    /// Le nœud qui vaut pour tout le cuivre de plan du net.
    plan: Option<usize>,
}

impl<'a> GrapheTopo<'a> {
    fn noeud(&mut self, k: NoeudTopo, lieu: (&'a Json, f64, f64)) -> usize {
        // la dernière position vue
        let i = self.noeuds.insert_full(k, lieu).0;
        self.adj.resize(self.noeuds.len(), Vec::new());
        i
    }

    fn lier(&mut self, a: usize, b: usize, l: f64, q: Option<usize>) {
        if a != b {
            self.adj[a].push((b, l, q));
            self.adj[b].push((a, l, q));
        }
    }

    /// Le nœud d'une pastille ou d'un perçage, relié aux bouts de piste qu'il couvre.
    fn etoile(&mut self, k: NoeudTopo, x: f64, y: f64, sur: &[(&'a Json, f64)], bouts: usize) -> usize {
        let lieu = (sur.first().map_or(&Json::Nul, |s| s.0), x, y);
        let i = self.noeud(k, lieu);
        for q in 0..bouts {
            let (c, px, py) = self.noeuds[q];
            if sur.iter().any(|(sc, r)| hyp(px - x, py - y) <= *r && (nul(sc) || cle(sc) == cle(c))) {
                self.lier(i, q, 0.0, None);
            }
        }
        i
    }
}

/// segs : les tronçons d'un net.
fn _graphe_topo<'a>(segs: &[&'a Troncon]) -> GrapheTopo<'a> {
    let mut g = GrapheTopo::default();
    let grain = |kc: &str, p: (f64, f64)| (kc.to_string(), round0(p.0 / GRAIN_MM), round0(p.1 / GRAIN_MM));
    let bouts: Vec<(String, f64, f64)> = segs.iter().flat_map(|t| [(cle(&t.c), t.x1, t.y1), (cle(&t.c), t.x2, t.y2)]).collect();
    let mut greffes = Vec::new();
    for (q, t) in segs.iter().enumerate() {
        let l = t.longueur();
        if l <= 0.0 {
            continue;
        }
        let (ux, uy) = ((t.x2 - t.x1) / l, (t.y2 - t.y1) / l);
        let kc = cle(&t.c);
        let mut coupes: Vec<(f64, (f64, f64))> = bouts.iter().filter(|b| b.0 == kc).filter_map(|(_, x, y)| {
            let d = (x - t.x1) * ux + (y - t.y1) * uy;
            (GRAIN_MM < d && d < l - GRAIN_MM && ((x - t.x1) * uy - (y - t.y1) * ux).abs() <= t.w / 2.0).then_some((d, (*x, *y)))
        }).collect();
        coupes.sort_by(|a, b| a.0.total_cmp(&b.0));
        // un bout posé dans la piste mais pas sur son axe y est relié quand même
        greffes.extend(coupes.iter().map(|(d, b)| (grain(&kc, (t.x1 + ux * d, t.y1 + uy * d)), grain(&kc, *b))));
        coupes.dedup_by(|a, b| a.0 == b.0);
        let mut pts = vec![0.0];
        pts.extend(coupes.iter().map(|c| c.0));
        pts.push(l);
        for d in pts.windows(2) {
            let (pa, pb) = ((t.x1 + ux * d[0], t.y1 + uy * d[0]), (t.x1 + ux * d[1], t.y1 + uy * d[1]));
            let (ka, kb) = (grain(&kc, pa), grain(&kc, pb));
            if ka != kb {
                let (a, b) = (g.noeud(ka, (&t.c, pa.0, pa.1)), g.noeud(kb, (&t.c, pb.0, pb.1)));
                g.lier(a, b, d[1] - d[0], Some(q));
            }
        }
    }
    for (a, b) in greffes {
        if let (Some(a), Some(b)) = (g.noeuds.get_index_of(&a), g.noeuds.get_index_of(&b)) {
            if !g.adj[a].iter().any(|v| v.0 == b) {
                g.lier(a, b, 0.0, None);
            }
        }
    }
    g
}

/// Les pastilles du document, par net : (x, y, demi-longueur, couche), en mm.
type Pastilles<'a> = HashMap<String, Vec<(f64, f64, f64, &'a Json)>>;

fn _pastilles<'a>(k: &Carte<'a>) -> R<Pastilles<'a>> {
    let mut pads: Pastilles = HashMap::new();
    for t in k.doc.liste("pastilles") {
        let t = dict(t)?;
        if t["n"].vrai() {
            pads.entry(str_py(&t["n"])).or_default().push((flr(t, "x")? * k.unite, flr(t, "y")? * k.unite,
                                                          maxf(&[fl_ou(ou(&t["R"], &t["r"]), 0.0)? * k.unite, 0.05]), &t["c"]));
        }
    }
    Ok(pads)
}

/// `_graphe_topo`, plus les perçages, les pastilles et le versement du net.
fn _graphe_net<'a>(k: &Carte<'a>, n: &str, segs: &[&'a Troncon], pads: &Pastilles<'a>, percages: &[&Perce], broches: &HashMap<(i64, i64), Vec<(f64, f64, &'a Json)>>)
                   -> GrapheTopo<'a> {
    let rang = _rangs(k.couches);
    let mut g = _graphe_topo(segs);
    let bouts = g.noeuds.len();
    let couches: IndexMap<String, &'a Json> = segs.iter().map(|t| (cle(&t.c), &t.c)).collect();
    let mut au_plan = Vec::new();
    for (q, v) in percages.iter().enumerate() {
        let sur: Vec<(&Json, f64)> = couches.values().filter(|c| v.atteint(rang.get(&cle(c)).copied())).map(|c| (*c, v.r)).collect();
        let i = g.etoile(("\u{0}via".into(), q as i64, 0), v.x, v.y, &sur, bouts);
        if _touche_plan(k, n, None, v.x, v.y, v.r) || _plan_declare(k, n, v) {
            au_plan.push(i);
        }
    }
    // une pastille par lieu, toutes ses couches ensemble
    let mut lieux: IndexMap<(i64, i64), Vec<(f64, f64, f64, &'a Json)>> = IndexMap::new();
    for p in pads.get(n).into_iter().flatten() {
        if !percages.iter().any(|v| v.nu && hyp(v.x - p.0, v.y - p.1) <= MEME_LIEU_MM) {
            lieux.entry((round0(p.0 / GRAIN_MM), round0(p.1 / GRAIN_MM))).or_default().push(*p);
        }
    }
    for (l, p) in lieux {
        let sur: Vec<(&Json, f64)> = p.iter().map(|q| (q.3, q.2)).collect();
        let (x, y) = (p[0].0, p[0].1);
        let i = g.etoile(("\u{0}pad".into(), l.0, l.1), x, y, &sur, bouts);
        g.charges.insert(i, _broche_en(broches, x, y));
        // le trou d'une broche et sa pastille : un seul cuivre
        for (q, v) in percages.iter().enumerate() {
            if hyp(v.x - x, v.y - y) <= MEME_LIEU_MM {
                let iv = g.noeuds.get_index_of(&("\u{0}via".to_string(), q as i64, 0)).unwrap();
                g.lier(i, iv, 0.0, None);
            }
        }
        if p.iter().any(|q| _touche_plan(k, n, if nul(q.3) { None } else { Some(q.3) }, x, y, q.2)) {
            au_plan.push(i);
        }
    }
    for q in 0..bouts {
        let (c, x, y) = g.noeuds[q];
        if k.surf.is_some_and(|s| s.ids.get(n).is_some_and(|id| s.lire(c, x, y) == *id)) {
            au_plan.push(q);
        }
    }
    if !au_plan.is_empty() {
        let p = g.noeud(("\u{0}plan".into(), 0, 0), (&Json::Nul, 0.0, 0.0));
        for i in au_plan {
            g.lier(p, i, 0.0, None);
        }
        g.plan = Some(p);
    }
    g
}

// ==========================================================================
// LES COURTS-CIRCUITS
// --------------------------------------------------------------------------
// Une piste qui touche, sur sa couche, la piste ou la pastille d'un autre net. La visionneuse
// n'a pas de DRC, et l'audit prenait une piste finissant sur la pastille d'un autre net pour
// une piste raccordée. Une ligne par couple de nets et par couche. Un pont de nets voulu (un
// composant dont deux pastilles de nets différents se touchent, un repère NT, une valeur
// « net tie ») et les nets Antenne (reliés à la masse par leur dessin) sont laissés. Une
// piste contre un plan d'un autre net n'est pas jugée : son dégagement est plus fin que
// l'image des plans.
// ==========================================================================

/// Deux cuivres qui se recouvrent de moins ne sont pas un constat : l'arrondi d'un export.
pub const COURT_CIRCUIT_MM: f64 = 0.02;
/// Le rayon sûr d'une pastille dont on ne connaît que la taille (un polygone de la visionneuse).
pub const PASTILLE_SURE_MM: f64 = 0.15;
static RE_PONT: LazyLock<Regex> = LazyLock::new(|| re(r"^(?i)NT\d"));
static RE_VAL_PONT: LazyLock<Regex> = LazyLock::new(|| re(r"(?i)net[-_ ]?tie"));

pub fn courts_circuits(k: &Carte) -> Regle {
    let (doc, unite) = (k.doc, k.unite);
    let juge = |n: &str| !n.is_empty() && !sans_net(n) && doc.classe(n) != ANTENNE;
    let trous = _lieux_des_vias(k)?;
    // les pastilles : (x, y, rayon sûr, couche, net)
    let mut pads: Vec<(f64, f64, f64, &Json, String)> = Vec::new();
    let mut pres: HashMap<(i64, i64), Vec<usize>> = HashMap::new();
    for t in doc.liste("pastilles") {
        let t = dict(t)?;
        let n = str_ou_vide(&t["n"]);
        if !juge(&n) {
            continue;
        }
        let (x, y) = (flr(t, "x")? * unite, flr(t, "y")? * unite);
        let mut r = fl_ou(&t["r"], 0.0)? * unite;
        if !t["R"].vrai() && !trous.contains(&(round0(x / GRAIN_MM), round0(y / GRAIN_MM))) {
            r = minf(&[r, PASTILLE_SURE_MM]);
        }
        for c in _cases(CASE_MM, x, y, x, y, r)? {
            pres.entry(c).or_default().push(pads.len());
        }
        pads.push((x, y, r, &t["c"], n));
    }
    // les ponts voulus : (net, net, x, y, rayon)
    let mut ponts: Vec<(String, String, f64, f64, f64)> = Vec::new();
    for cp in doc.liste("composants") {
        let declare = cp["pont"].vrai() || RE_PONT.is_match(&str_ou_vide(&dict(cp)?["ref"])) || RE_VAL_PONT.is_match(&format!("{} {}", str_ou_vide(&cp["val"]), str_ou_vide(&cp["pkg"])));
        let mut br = Vec::new();
        for b in els(&cp["broches"]) {
            let (x, y, n) = (flr(b, "x")? * unite, flr(b, "y")? * unite, str_ou_vide(&b["n"]));
            let r = pres.get(&((x / CASE_MM).floor() as i64, (y / CASE_MM).floor() as i64)).into_iter().flatten().map(|q| &pads[*q])
                .filter(|p| p.4 == n && hyp(p.0 - x, p.1 - y) <= MEME_LIEU_MM).map(|p| p.2).fold(0.0, f64::max);
            br.push((x, y, n, r));
        }
        for (i, a) in br.iter().enumerate() {
            for b in &br[..i] {
                let d = hyp(a.0 - b.0, a.1 - b.1);
                if a.2 != b.2 && (declare || d < a.3 + b.3) {
                    ponts.push((a.2.clone(), b.2.clone(), (a.0 + b.0) / 2.0, (a.1 + b.1) / 2.0, d / 2.0 + a.3 + b.3 + 0.5));
                }
            }
        }
    }
    let voulu = |a: &str, b: &str, x: f64, y: f64| ponts.iter().any(|p| ((p.0 == a && p.1 == b) || (p.0 == b && p.1 == a)) && hyp(p.2 - x, p.3 - y) <= p.4);

    // (net, net, couche) -> (recouvrement, x, y, couche, contre une pastille ?, lieux)
    let mut pires: IndexMap<(String, String, String), (f64, f64, f64, &Json, bool, HashSet<(i64, i64)>)> = IndexMap::new();
    let noter = |a: &str, b: &str, c: &Json, e: f64, x: f64, y: f64, pastille: bool| {
        if e <= COURT_CIRCUIT_MM || voulu(a, b, x, y) {
            return None;
        }
        let (n1, n2) = if a <= b { (a, b) } else { (b, a) };
        Some(((n1.to_string(), n2.to_string(), cle(c)), (e, x, y, pastille)))
    };
    let mut trouves = Vec::new();
    let mut grille: HashMap<(String, i64, i64), Vec<usize>> = HashMap::new();
    for (q, t) in k.troncons.iter().enumerate() {
        if !juge(&t.n) {
            continue;
        }
        let kc = cle(&t.c);
        let (mut voisins, mut proches): (BTreeSet<usize>, BTreeSet<usize>) = (BTreeSet::new(), BTreeSet::new());
        for c in _cases(CASE_MM, t.x1, t.y1, t.x2, t.y2, t.w / 2.0)? {
            let case = grille.entry((kc.clone(), c.0, c.1)).or_default();
            voisins.extend(case.iter().copied().filter(|v| k.troncons[*v].n != t.n));
            case.push(q);
            proches.extend(pres.get(&c).into_iter().flatten().copied().filter(|p| pads[*p].4 != t.n));
        }
        for v in voisins {
            let o = &k.troncons[v];
            let (d, x, y) = _dist_troncons(t, o);
            trouves.extend(noter(&t.n, &o.n, &t.c, (t.w + o.w) / 2.0 - d, x, y, false).map(|f| (f, &t.c)));
        }
        for p in proches {
            let (x, y, r, c, n) = &pads[p];
            if nul(c) || cle(c) == kc {
                trouves.extend(noter(&t.n, n, &t.c, r + t.w / 2.0 - _dist_segment(t, *x, *y), *x, *y, true).map(|f| (f, &t.c)));
            }
        }
    }
    for ((k3, (e, x, y, pastille)), c) in trouves {
        let p = pires.entry(k3).or_insert((0.0, x, y, c, pastille, HashSet::new()));
        p.5.insert((round0(x), round0(y))); // au millimètre : une piste en dix segments, un seul lieu
        if e > p.0 {
            (p.0, p.1, p.2, p.4) = (e, x, y, pastille);
        }
    }
    let nets = pires.len();
    let out = pires.into_iter().map(|((n1, n2, _), (e, x, y, c, pastille, lieux))| {
        obj! {"regle" => "court_circuit", "severite" => "critique", "frequences" => Vec::<Json>::new(), "x" => x / unite, "y" => y / unite, "c" => c, "n" => &n1,
              "msg" => format!("Court-circuit : {n1} et {n2} se touchent, une piste {}, sur {e:.2} mm de cuivre{}",
                               if pastille { "sur une pastille" } else { "sur une autre" },
                               if lieux.len() > 1 { format!(" ({} endroits)", lieux.len()) } else { String::new() })}
    }).collect();
    Ok((out, obj! {"couples" => nets}))
}

/// La distance de deux tronçons, et l'endroit où elle se lit.
fn _dist_troncons(a: &Troncon, b: &Troncon) -> (f64, f64, f64) {
    let (ax, ay, bx, by) = (a.x2 - a.x1, a.y2 - a.y1, b.x2 - b.x1, b.y2 - b.y1);
    let det = ax * by - ay * bx;
    if det != 0.0 {
        let (s, t) = (((b.x1 - a.x1) * by - (b.y1 - a.y1) * bx) / det, ((b.x1 - a.x1) * ay - (b.y1 - a.y1) * ax) / det);
        if (0.0..=1.0).contains(&s) && (0.0..=1.0).contains(&t) {
            return (0.0, a.x1 + s * ax, a.y1 + s * ay);
        }
    }
    [(_dist_segment(b, a.x1, a.y1), a.x1, a.y1), (_dist_segment(b, a.x2, a.y2), a.x2, a.y2),
     (_dist_segment(a, b.x1, b.y1), b.x1, b.y1), (_dist_segment(a, b.x2, b.y2), b.x2, b.y2)].into_iter().min_by(|p, q| p.0.total_cmp(&q.0)).unwrap()
}

// ==========================================================================
// LES MOIGNONS DE VIAS
// --------------------------------------------------------------------------
// Un via percé de L1 à L6 dont le signal n'emprunte que L1 à L3 laisse pendre L3 à L6 en
// circuit ouvert : un moignon, qui résonne au quart d'onde. On le garde sous λ/20 au genou
// (λ/10 pour condamner) -- il résonne alors cinq fois plus haut que le genou. La portée
// percée vient du document (`de`, `a` d'un perçage) ; absente, le via est SUPPOSÉ
// traversant, et le message le dit. Un via CONTRE-PERCÉ (`cp` du perçage : face, couche
// gardée, moignon résiduel) ne garde de ce côté que le bout entre la couche empruntée et la
// pointe du foret (`_contre_percage`) ; sans `cp`, rien ne change. Les couches empruntées :
// celles où une piste du net arrive dans le via. Une broche traversante de composant n'est
// pas un via de routage : pas jugée. Une ligne par net, sur le pire via.
// ==========================================================================

/// Le bout de perçage qu'un contre-perçage laisse, ou None.
///
/// `cp` vient du perçage : {cote : "dessous" | "dessus", garde : le nom de la couche de
/// cuivre à ne pas couper, res : le moignon résiduel en mm}. Le foret repassé s'arrête à
/// `res` sous (ou sur) la couche gardée : le moignon de ce côté va de la couche empruntée à
/// sa pointe, jamais plus loin qu'avant. Rend (0 pour le haut, 1 pour le bas ; (L, i1, i2)).
/// Un contre-perçage qui couperait une couche empruntée, ou dont la couche n'est pas dans
/// l'empilage, n'est pas appliqué : sans lui, rien ne change.
fn _contre_percage(cp: &Json, rang: &HashMap<String, usize>, couches: &[Json], z: &[f64], vlo: usize, vhi: usize, ulo: usize, uhi: usize)
                   -> R<Option<(usize, (f64, usize, usize))>> {
    if cp.as_objet().is_none() {
        return Ok(None);
    }
    let g = rang.get(&cle(&cp["garde"])).copied();
    let Ok(res) = (if cp["res"].vrai() { float_py(&cp["res"]) } else { Ok(0.0) }) else { return Ok(None) };
    let res = maxf(&[0.0, res]);
    let Some(g) = g else { return Ok(None) };
    let demi = fl_ou(&couches[g]["thickness"], 0.0)? / 2.0;
    if cp["cote"].as_str() == Some("dessous") && uhi <= g && g < vhi {
        let pointe = minf(&[z[g] + demi + res, z[vhi]]);
        return Ok(Some((1, (maxf(&[0.0, minf(&[z[vhi] - z[uhi], pointe - z[uhi]])]), uhi, (g + 1).min(vhi)))));
    }
    if cp["cote"].as_str() == Some("dessus") && vlo < g && g <= ulo {
        let pointe = maxf(&[z[g] - demi - res, z[vlo]]);
        return Ok(Some((0, (maxf(&[0.0, minf(&[z[ulo] - z[vlo], z[ulo] - pointe])]), (g - 1).max(vlo), ulo))));
    }
    Ok(None)
}

pub fn moignons_vias(k: &Carte) -> Regle {
    let (doc, couches, reg, unite) = (k.doc, k.couches, k.reg, k.unite);
    let rang = _rangs(couches);
    let mut cu: Vec<usize> = rang.values().copied().collect();
    cu.sort_unstable();
    if cu.len() < 3 {
        return Ok((Vec::new(), obj! {}));
    }
    // cote du milieu de chaque couche
    let (mut z, mut h) = (Vec::new(), 0.0);
    for c in couches {
        let t = fl_ou(&c["thickness"], 0.0)?;
        z.push(h + t / 2.0);
        h += t;
    }
    let mut broches: HashMap<(i64, i64), Vec<(f64, f64)>> = HashMap::new();
    for cp in doc.liste("composants") {
        for b in els(&dict(cp)?["broches"]) {
            let (bx, by) = (flr(b, "x")? * unite, flr(b, "y")? * unite);
            broches.entry(((bx / CASE_MM).floor() as i64, (by / CASE_MM).floor() as i64)).or_default().push((bx, by));
        }
    }
    let mut bouts: HashMap<(&str, i64, i64), Vec<(f64, f64, usize)>> = HashMap::new();
    for t in k.troncons {
        if let Some(&r) = rang.get(&cle(&t.c)) {
            for (x, y) in [(t.x1, t.y1), (t.x2, t.y2)] {
                for c in _cases(CASE_MM, x, y, x, y, 0.0)? {
                    bouts.entry((&t.n, c.0, c.1)).or_default().push((x, y, r));
                }
            }
        }
    }
    // net -> (poids du pire, constat, nombre)
    let mut pires: IndexMap<String, ((usize, f64), Json, usize)> = IndexMap::new();
    let mut n_vias = 0usize;
    for t in doc.liste("percages") {
        let t = dict(t)?;
        let n = str_ou_vide(&t["n"]);
        if !doc.signal(&n) {
            continue;
        }
        let (x, y) = (flr(t, "x")? * unite, flr(t, "y")? * unite);
        let mut sur_broche = false;
        for c in _cases(CASE_MM, x, y, x, y, 0.1)? {
            sur_broche |= broches.get(&c).is_some_and(|l| l.iter().any(|(bx, by)| hyp(bx - x, by - y) < 0.1));
        }
        if sur_broche {
            continue;
        }
        let r = fl_ou(&t["d"], 0.3)? * unite / 2.0 + 0.1;
        let mut pris: BTreeSet<usize> = BTreeSet::new();
        for c in _cases(CASE_MM, x, y, x, y, r)? {
            pris.extend(bouts.get(&(n.as_str(), c.0, c.1)).into_iter().flatten().filter(|(bx, by, _)| hyp(bx - x, by - y) <= r).map(|b| b.2));
        }
        if pris.len() < 2 {
            continue;
        }
        n_vias += 1;
        let portee = rang.get(&cle(&t["de"])).zip(rang.get(&cle(&t["a"])));
        let suppose = portee.is_none();
        let (vlo, vhi) = portee.map_or((cu[0], cu[cu.len() - 1]), |(de, a)| tri2(*de, *a));
        let (ulo, uhi) = (*pris.first().unwrap(), *pris.last().unwrap());
        let mut bouts_ = [(z[ulo] - z[vlo], vlo, ulo), (z[vhi] - z[uhi], uhi, vhi)];
        let perce = _contre_percage(&t["cp"], &rang, couches, &z, vlo, vhi, ulo, uhi)?;
        if let Some((cote, bout)) = perce {
            bouts_[cote] = bout;
        }
        // max() de triplets : le premier des plus grands
        let (l, i1, i2) = if bouts_[1] > bouts_[0] { bouts_[1] } else { bouts_[0] };
        if l <= 0.05 {
            continue;
        }
        let er = _er_entre(couches, i1, i2)?;
        let freqs = _par_frequence(reg, &doc.classe(&n), Some(&n), |f_eval, _tr| {
            let r = l / (C0 / (f_eval * er.sqrt()) / 20.0 * 1e3);
            Ok((r, _ratio(r), Json::Nul))
        })?;
        let sev = _pire(verdicts(&freqs));
        if sev == "ok" {
            continue;
        }
        let f_res = C0 / (4.0 * l * 1e-3 * er.sqrt());
        let nom = |i: usize| str_py(&couches[i]["name"]);
        let kc = obj! {"regle" => "moignon_via", "severite" => sev, "frequences" => freqs, "x" => x / unite, "y" => y / unite,
                       "c" => format!("{} → {}", nom(ulo), nom(uhi)), "n" => &n,
                       "msg" => format!("Moignon de {l:.2} mm ({} → {} inemprunté), résonance au quart d'onde à {}{}{}", nom(i1), nom(i2), _hz(f_res),
                                        if suppose { " ; perçage supposé traversant (portée absente du document)" } else { "" },
                                        match perce {
                                            Some((cote, _)) => format!(" ; contre-percé par {}", if cote != 0 { "dessous" } else { "dessus" }),
                                            None => String::new(),
                                        })};
        let poids = (["ok", "vigilance", "critique"].iter().position(|s| *s == sev).unwrap_or(0), l);
        match pires.get_mut(&n) {
            None => {
                pires.insert(n, (poids, kc, 1));
            }
            Some(p0) => {
                p0.2 += 1;
                if poids > p0.0 {
                    (p0.0, p0.1) = (poids, kc);
                }
            }
        }
    }
    let mut out = Vec::new();
    for (_, mut kc, nb) in pires.into_values() {
        if nb > 1 {
            let msg = format!("{} (le pire de {nb} vias à moignon sur ce net)", txt(&kc, "msg"));
            poser(&mut kc, "msg", msg);
        }
        out.push(kc);
    }
    Ok((out, obj! {"vias" => n_vias}))
}

// ==========================================================================
// LES BRANCHES EN T
// --------------------------------------------------------------------------
// Un net qui se ramifie hors pastille -- un T vers une deuxième charge -- n'est plus une
// ligne : chaque branche courte pend comme un moignon, et se juge pareil, 2T_d / t_r face au
// front (10 % vigilance, 20 % critique). À chaque embranchement, les deux branches les plus
// longues font le tronc ; les autres sont des dérivations. La longueur d'une branche va
// jusqu'à sa charge LA PLUS LOINTAINE, à travers les vias, les autres embranchements et les
// pastilles ; deux départs qui se rejoignent plus loin (une boucle) n'en font qu'une. Une
// dérivation qui finit dans le vide est un orphelin (règle à part).
// ==========================================================================

/// Les nœuds visités au plus sur toute la carte : chaque embranchement parcourt son net.
pub const BRANCHES_VISITES_MAX: usize = 5_000_000;

pub fn branches_t(k: &Carte, notes: &mut Vec<String>) -> Regle {
    let (doc, couches, reg, unite) = (k.doc, k.couches, k.reg, k.unite);
    let rang = _rangs(couches);
    let mut par: IndexMap<&str, Vec<&Troncon>> = IndexMap::new();
    for t in k.troncons {
        if doc.signal(&t.n) {
            par.entry(&t.n).or_default().push(t);
        }
    }
    let (pads, broches, percages) = (_pastilles(k)?, _broches(k)?, _percages(k)?);
    let (mut out, mut embranchements, mut visites) = (Vec::new(), 0usize, 0usize);
    let mut non_juges: Vec<&str> = Vec::new();
    for (n, segs) in &par {
        if visites > BRANCHES_VISITES_MAX {
            non_juges.push(n);
            continue;
        }
        let siens: Vec<&Perce> = percages.iter().filter(|v| v.n == *n).collect();
        let g = _graphe_net(k, n, segs, &pads, &siens, &broches);
        // (L, nœud, colonnes, sévérité, nombre de branches)
        let mut pire: Option<(f64, usize, Vec<Json>, &str, usize)> = None;
        for (q, v) in g.adj.iter().enumerate() {
            if v.len() < 3 || Some(q) == g.plan || g.charges.contains_key(&q) || v.iter().any(|a| g.charges.contains_key(&a.0)) {
                continue;
            }
            // la distance de q à tout son net
            let mut dist: HashMap<usize, f64> = HashMap::new();
            // positif : l'ordre des bits d'un flottant est le sien
            let mut file = std::collections::BinaryHeap::from([(std::cmp::Reverse(0u64), q)]);
            while let Some((std::cmp::Reverse(d), x)) = file.pop() {
                if dist.contains_key(&x) {
                    continue;
                }
                let d = f64::from_bits(d);
                dist.insert(x, d);
                file.extend(g.adj[x].iter().filter(|a| !dist.contains_key(&a.0)).map(|a| (std::cmp::Reverse(bits(d + a.1)), a.0)));
            }
            visites += dist.len();
            // par départ, la charge la plus lointaine de ce qui s'atteint sans repasser par q
            let mut branches: Vec<Option<f64>> = Vec::new();
            let mut vus: HashSet<usize> = HashSet::from([q]);
            for &(b, _, _) in v {
                if !vus.insert(b) {
                    continue;
                }
                let (mut pile, mut loin) = (vec![b], None);
                while let Some(x) = pile.pop() {
                    if g.charges.contains_key(&x) {
                        loin = Some(maxf(&[loin.unwrap_or(0.0), dist[&x]]));
                    }
                    pile.extend(g.adj[x].iter().map(|a| a.0).filter(|a| vus.insert(*a)));
                }
                branches.push(loin);
            }
            if branches.len() < 3 {
                continue;
            }
            embranchements += 1;
            let nb = branches.len();
            let mut charges: Vec<f64> = branches.into_iter().flatten().collect();
            charges.sort_by(|a, b| b.total_cmp(a));
            let Some(&l) = charges.get(2) else { continue };
            let er = match rang.get(&cle(g.noeuds[q].0)) {
                Some(&i) => _er_entre(couches, i.saturating_sub(1), i + 1)?,
                None => 4.3,
            };
            let td = l * 1e-3 * er.sqrt() / C0;
            let freqs = _par_frequence(reg, &doc.classe(n), Some(n), |_f_eval, tr| Ok((2.0 * td / tr, _dixieme(2.0 * td / tr), Json::Nul)))?;
            let sev = _pire(verdicts(&freqs));
            if sev != "ok" && pire.as_ref().is_none_or(|p| l > p.0) {
                pire = Some((l, q, freqs, sev, nb));
            }
        }
        if let Some((l, q, freqs, sev, nb)) = pire {
            let (c, x, y) = g.noeuds[q];
            out.push(obj! {"regle" => "branche", "severite" => sev, "frequences" => freqs, "x" => x / unite, "y" => y / unite, "c" => c, "n" => *n,
                           "msg" => format!("Embranchement en T hors pastille ({nb} branches) : une dérivation de {l:.1} mm, jusqu'à sa charge la \
                                             plus lointaine, pend comme un moignon ; routez en chaîne (daisy chain) ou terminez")});
        }
    }
    if !non_juges.is_empty() {
        notes.push(format!("Branches en T non vérifiées sur {} net{} (carte trop ramifiée) : {}{}.", non_juges.len(), s_si(non_juges.len()),
                           non_juges.iter().take(6).copied().collect::<Vec<_>>().join(", "), if non_juges.len() > 6 { "…" } else { "" }));
    }
    Ok((out, obj! {"embranchements" => embranchements}))
}

// ==========================================================================
// LES QUARTZ
// --------------------------------------------------------------------------
// Un quartz se tient tout contre son oscillateur : pistes courtes (10 mm en vigilance, 25 mm
// critique, règle de pouce des notes d'application), et rien d'autre que la masse dessous ni
// tout autour -- une piste qui passe y injecte son bruit dans un circuit à gain élevé et à
// très haute impédance. Quartz : repère Y, XT, XTAL (ou X, G avec une valeur en Hz), et deux
// broches de signal.
// ==========================================================================

fn re(motif: &str) -> Regex {
    Regex::new(motif).unwrap()
}
static RE_QUARTZ: LazyLock<Regex> = LazyLock::new(|| re(r"^(?i)(Y|XT|XTAL)\d"));
// X (aussi un connecteur) et G (oscillateur, CEI) : quartz seulement si la valeur le dit. Un
// filtre SAW (FLT, 868 MHz) n'en est pas un.
static RE_QUARTZ_SI_VALEUR: LazyLock<Regex> = LazyLock::new(|| re(r"^(?i)(X|G)\d"));
static RE_VAL_QUARTZ: LazyLock<Regex> = LazyLock::new(|| re(r"(?i)\d\s*(k|M)Hz|quartz|crystal|xtal"));
pub const QUARTZ_VIGILANCE_MM: f64 = 10.0;
pub const QUARTZ_CRITIQUE_MM: f64 = 25.0;
pub const QUARTZ_MARGE_MM: f64 = 1.0;

pub fn quartz(k: &Carte) -> Regle {
    let (doc, unite, surf) = (k.doc, k.unite, k.surf);
    let mut longueur: HashMap<&str, f64> = HashMap::new();
    for t in k.troncons {
        *longueur.entry(&t.n).or_insert(0.0) += t.longueur();
    }
    let long = |n: &String| longueur.get(n.as_str()).copied().unwrap_or(0.0);
    let (mut out, mut n_quartz) = (Vec::new(), 0usize);
    for cp in doc.liste("composants") {
        let cp = dict(cp)?;
        let repere = str_ou_vide(&cp["ref"]);
        let br = els(&cp["broches"]);
        if !(RE_QUARTZ.is_match(&repere) || (RE_QUARTZ_SI_VALEUR.is_match(&repere) && RE_VAL_QUARTZ.is_match(&str_ou_vide(&cp["val"])))) {
            continue;
        }
        let mut nets: BTreeSet<String> = BTreeSet::new();
        for b in br {
            let n = str_ou_vide(&dict(b)?["n"]);
            if doc.signal(&n) {
                nets.insert(n);
            }
        }
        let sig: Vec<String> = nets.into_iter().collect();
        if sig.len() != 2 {
            continue;
        }
        n_quartz += 1;
        let (mut xs, mut ys) = (Vec::new(), Vec::new());
        for b in br {
            xs.push(flr(b, "x")? * unite);
            ys.push(flr(b, "y")? * unite);
        }
        let (x0, x1_, y0, y1_) = (minf(&xs) - QUARTZ_MARGE_MM, maxf(&xs) + QUARTZ_MARGE_MM, minf(&ys) - QUARTZ_MARGE_MM, maxf(&ys) + QUARTZ_MARGE_MM);
        let (cx, cy) = ((x0 + x1_) / 2.0, (y0 + y1_) / 2.0);
        let constat = |severite: &str, msg: String| {
            obj! {"x" => cx / unite, "y" => cy / unite, "c" => str_ou_vide(&cp["c"]), "n" => &sig[0], "frequences" => Vec::<Json>::new(),
                  "regle" => "quartz", "severite" => severite, "msg" => msg}
        };
        let l = maxf(&sig.iter().map(long).collect::<Vec<_>>());
        if l > QUARTZ_VIGILANCE_MM {
            out.push(constat(if l > QUARTZ_CRITIQUE_MM { "critique" } else { "vigilance" }, format!(
                "{repere} : {l:.1} mm de piste sur {} entre le quartz et son oscillateur ({}) ; rapprochez-le à moins de {QUARTZ_VIGILANCE_MM:.0} mm",
                premier_max(&sig, long).unwrap(), sig.join(" / "))));
        }
        let mut dessous: BTreeSet<String> = BTreeSet::new();
        for t in k.troncons {
            if sig.contains(&t.n) || t.n.is_empty() || sans_net(&t.n) || doc.classe(&t.n) == "Masse" {
                continue;
            }
            let (xa, ya, xb, yb) = (t.x1, t.y1, t.x2, t.y2);
            if maxf(&[xa, xb]) >= x0 && minf(&[xa, xb]) <= x1_ && maxf(&[ya, yb]) >= y0 && minf(&[ya, yb]) <= y1_ {
                let m = ((hyp(xb - xa, yb - ya) / 0.1) as usize).max(2);
                if (0..=m).any(|s| {
                    let (px, py) = (xa + (xb - xa) * s as f64 / m as f64, ya + (yb - ya) * s as f64 / m as f64);
                    x0 <= px && px <= x1_ && y0 <= py && py <= y1_
                }) {
                    dessous.insert(t.n.clone());
                }
            }
        }
        if let Some(surf) = surf {
            for (c, img) in &surf.images {
                let g = surf.lire_img(img, cx, cy);
                let nom = if g > 0 { surf.ids.iter().find(|(_, v)| **v == g).map(|(nm, _)| nm) } else { None };
                if let Some(nom) = nom.filter(|nom| !nom.is_empty() && !sig.contains(nom) && doc.classe(nom) != "Masse") {
                    dessous.insert(format!("{nom} (plan {c})"));
                }
            }
        }
        if !dessous.is_empty() {
            out.push(constat("vigilance", format!(
                "{repere} : {} passe{} sous le quartz ou à moins de {QUARTZ_MARGE_MM:.0} mm ; ne laissez que la masse",
                dessous.iter().take(5).cloned().collect::<Vec<_>>().join(", "), if dessous.len() > 1 { "nt" } else { "" })));
        }
    }
    Ok((out, obj! {"quartz" => n_quartz}))
}

// ==========================================================================
// LA PROTECTION ESD AU PIED DES CONNECTEURS
// --------------------------------------------------------------------------
// Chaque signal qui sort par un connecteur doit trouver, tout près de la broche (10 mm), une
// protection vers la masse : diode, TVS, réseau ESD (repère D, TVS, ESD, Z, ou valeur PESD,
// USBLC, SMAJ…). Un connecteur dont AUCUN signal n'est protégé est sans doute interne
// (programmation, nappe) : info. Un connecteur protégé en partie, ou protégé trop loin :
// vigilance.
// ==========================================================================

static RE_PROTECTION: LazyLock<Regex> = LazyLock::new(|| re(r"^(?i)(D|TVS|ESD|Z|DZ)\d"));
static RE_VAL_PROTECTION: LazyLock<Regex> =
    LazyLock::new(|| re(r"(?i)ESD|TVS|PESD|USBLC|SMAJ|SMBJ|SMF|PRTR|TPD\d|IP4|RCLAMP|SP05|NUP|CDSOT|ESDA"));
// D5 « LED verte » : une diode en repère D, qui éclaire et ne protège rien
static RE_VAL_LED: LazyLock<Regex> = LazyLock::new(|| re(r"(?i)(\A|[^A-Z])LEDS?([^A-Z]|\z)"));
pub const ESD_MM: f64 = 10.0;

pub fn esd(k: &Carte) -> Regle {
    let (doc, unite) = (k.doc, k.unite);
    let comps: Vec<&Json> = doc.liste("composants").iter().filter(|c| c.as_objet().is_some()).collect();
    // net -> [(x, y, ref)] broches de protection
    let mut gardes: HashMap<String, Vec<(f64, f64, String)>> = HashMap::new();
    for cp in &comps {
        let repere = str_ou_vide(&cp["ref"]);
        let val = str_ou_vide(&cp["val"]);
        if !(RE_VAL_PROTECTION.is_match(&val) || RE_PROTECTION.is_match(&repere) && !RE_VAL_LED.is_match(&val)) {
            continue;
        }
        let mut br = Vec::new();
        for b in els(&cp["broches"]) {
            br.push((dict(b)?, str_ou_vide(&b["n"])));
        }
        if !br.iter().any(|(_, n)| doc.classe(n) == "Masse") {
            continue;
        }
        for (b, n) in br {
            if !n.is_empty() && doc.classe(&n) != "Masse" {
                gardes.entry(n).or_default().push((flr(b, "x")? * unite, flr(b, "y")? * unite, repere.clone()));
            }
        }
    }
    let (mut out, mut connecteurs) = (Vec::new(), 0usize);
    for cp in &comps {
        let repere = str_ou_vide(&cp["ref"]);
        if !RE_CONNECTEUR.is_match(&repere) {
            continue;
        }
        let mut sig = Vec::new();
        for b in els(&cp["broches"]) {
            let n = str_ou_vide(&dict(b)?["n"]);
            if doc.signal(&n) {
                sig.push((b, n));
            }
        }
        if sig.is_empty() {
            continue;
        }
        connecteurs += 1;
        let (mut nus, mut loin, mut bons) = (Vec::new(), Vec::new(), 0usize);
        for (b, n) in &sig {
            let (bx, by) = (flr(b, "x")? * unite, flr(b, "y")? * unite);
            // min() de couples (distance, repère)
            let g = gardes.get(n).into_iter().flatten().map(|(x, y, r)| (hyp(bx - x, by - y), r))
                .reduce(|m, p| if p.0 < m.0 || (p.0 == m.0 && p.1 < m.1) { p } else { m });
            match g {
                None => nus.push(n.clone()),
                Some((d, r)) if d > ESD_MM => loin.push(format!("{r} à {d:.0} mm ({n})")),
                Some(_) => bons += 1,
            }
        }
        if nus.is_empty() && loin.is_empty() {
            continue;
        }
        let b0 = sig[0].0;
        let sev = if bons == 0 && loin.is_empty() { "info" } else { "vigilance" };
        let mut msg = format!("{repere} : ");
        if !nus.is_empty() {
            let uniques: BTreeSet<&String> = nus.iter().collect();
            msg += &format!("pas de protection ESD vers la masse sur {}{}", uniques.iter().take(6).map(|s| s.as_str()).collect::<Vec<_>>().join(", "),
                            if uniques.len() > 6 { "…" } else { "" });
        }
        if !loin.is_empty() {
            msg += &format!("{}protection trop loin de la broche : {}", if nus.is_empty() { "" } else { " ; " },
                            loin.iter().take(4).cloned().collect::<Vec<_>>().join(", "));
        }
        if sev == "info" {
            msg += " — aucun signal protégé : connecteur interne ?";
        }
        out.push(obj! {"regle" => "esd", "severite" => sev, "frequences" => Vec::<Json>::new(), "x" => flr(b0, "x")?, "y" => flr(b0, "y")?,
                       "c" => str_ou_vide(&cp["c"]), "n" => &sig[0].1, "msg" => msg});
    }
    Ok((out, obj! {"connecteurs" => connecteurs}))
}

// ==========================================================================
// LE COURANT FACE À LA LARGEUR
// --------------------------------------------------------------------------
// Chaque rail (alimentation, nœud de découpage) passe par sa piste la plus étroite. Ce
// qu'elle tient se lit par IPC-2221 (ΔT = 10 K, couche externe ou interne) : c'est plus
// prudent que l'étalement que résout l'onglet Chute DC, qui reste l'outil pour un chiffre
// précis. Avec un courant donné par rail (`courants` du document, en A), verdict : au-delà
// de ce que la piste tient à +10 K, vigilance ; à +20 K, critique. Sans courant, on signale
// l'étranglement en info : une piste plus de deux fois plus étroite que le reste du rail, et
// ce qu'elle tient.
//
// TOUT LE COURANT DU RAIL NE PASSE PAS PARTOUT. On ne connaît pas le courant de chaque
// broche ; on lit donc sur le graphe du rail ce que chaque piste sépare (`_part_du_rail`) :
// une piste qui ne mène qu'à des condensateurs, à un point de test ou à une résistance de
// rappel ne porte rien ; une piste qui ne dessert qu'UNE broche parmi d'autres, ou qui court
// en parallèle d'une autre, n'est jamais condamnée et le message pose la condition. Ailleurs,
// et partout où le graphe ne se lit pas, on garde le courant entier.
// ==========================================================================

pub const COURANT_DT_VIGILANCE: f64 = 10.0;
pub const COURANT_DT_CRITIQUE: f64 = 20.0;
pub const ETRANGLEMENT: f64 = 0.5;
/// Au-delà, le graphe d'un rail coûterait trop : ses pistes gardent le courant entier.
pub const RAIL_TRONCONS_MAX: usize = 4000;

// d'où un rail peut venir : le courant entier passe alors par cette seule broche
static RE_SOURCE: LazyLock<Regex> = LazyLock::new(|| re(r"^(?i)(J|P|CN|CONN|X|VR|REG|PS|BT|BAT|F|FB|L|Q)\d"));
static RE_SANS_COURANT: LazyLock<Regex> = LazyLock::new(|| re(r"^(?i)(C|TP)\d"));
static RE_R: LazyLock<Regex> = LazyLock::new(|| re(r"^(?i)R\d"));
// 100 Ω et plus : un rappel ou un pont diviseur, pas un shunt
static RE_VAL_R_FORTE: LazyLock<Regex> = LazyLock::new(|| re(r"^\s*([1-9]\d{2,}\s*([RΩ]|ohms?)?\s*$|\d+([.,]\d+)?\s*[kKM])"));

/// Ce qu'on sait du courant qui passe dans une piste d'un rail.
#[derive(Clone, Copy, PartialEq)]
enum Part {
    /// Tout le courant y passe : les deux seules broches du rail sont de part et d'autre.
    Tout,
    /// Tout le courant peut y passer.
    Peut,
    /// Une dérivation vers une seule broche.
    UneBroche,
    /// Une piste doublée par un autre chemin.
    Partage,
}

/// La part du courant du rail que porte chacun de ses tronçons ; None : rien.
fn _part_du_rail(doc: &Doc, g: &GrapheTopo, n_segs: usize) -> Vec<Option<Part>> {
    let inerte = |cp: &Option<&Json>| cp.is_some_and(|cp| {
        let r = str_ou_vide(&cp["ref"]);
        RE_SANS_COURANT.is_match(&r) || (RE_R.is_match(&r) && RE_VAL_R_FORTE.is_match(&str_ou_vide(&cp["val"])))
    });
    // un composant posé sur deux rails (régulateur, diode, shunt) peut alimenter celui-ci
    let source = |cp: &Option<&Json>| cp.is_some_and(|cp| {
        RE_SOURCE.is_match(&str_ou_vide(&cp["ref"]))
            || els(&cp["broches"]).iter().map(|b| str_ou_vide(&b["n"])).filter(|n| ["Alimentation", "Découpage"].contains(&doc.classe(n).as_str()))
                .collect::<HashSet<_>>().len() > 1
    });
    let n = g.noeuds.len();
    // par nœud : broches qui consomment ou alimentent, sources possibles parmi elles, broches inertes
    let mut vifs: Vec<[usize; 3]> = (0..n).map(|i| match g.charges.get(&i) {
        Some(cp) if inerte(cp) => [0, 0, 1],
        Some(cp) => [1, source(cp) as usize, 0],
        None => [0; 3],
    }).collect();
    if g.charges.is_empty() {
        // pas de pastilles dans le document : les bouts de piste en tiennent lieu
        for i in 0..n {
            if g.adj[i].len() == 1 {
                vifs[i][0] = 1;
            }
        }
    }
    let total = vifs.iter().fold([0; 3], |t, v| [0, 1, 2].map(|c| t[c] + v[c]));
    // les ponts du graphe (Tarjan, sans récursion) : ce que leur retrait sépare
    let (mut ordre, mut bas) = (vec![usize::MAX; n], vec![usize::MAX; n]);
    let mut dessous = vifs;
    let mut part: Vec<Option<Part>> = vec![None; n_segs];
    let (mut date, mut morceaux) = (0, 0);
    // (nœud, rang de l'arête d'arrivée, prochaine arête)
    let mut ponts: Vec<(usize, usize)> = Vec::new(); // (tronçon, nœud du dessous)
    let mut boucles: Vec<usize> = Vec::new();
    for racine in 0..n {
        if ordre[racine] != usize::MAX {
            continue;
        }
        morceaux += 1;
        (ordre[racine], bas[racine], date) = (date, date, date + 1);
        let mut pile = vec![(racine, usize::MAX, None, 0usize)];
        while let Some(&mut (x, parent, q, ref mut e)) = pile.last_mut() {
            if let Some(&(y, _, qy)) = g.adj[x].get(*e) {
                *e += 1;
                if ordre[y] == usize::MAX {
                    (ordre[y], bas[y], date) = (date, date, date + 1);
                    pile.push((y, x, qy, 0));
                } else if y != parent {
                    bas[x] = bas[x].min(ordre[y]);
                    boucles.extend(qy);
                }
                continue;
            }
            pile.pop();
            if parent != usize::MAX {
                bas[parent] = bas[parent].min(bas[x]);
                let d = dessous[x];
                dessous[parent] = [0, 1, 2].map(|c| dessous[parent][c] + d[c]);
                if let Some(q) = q {
                    if bas[x] > ordre[parent] { ponts.push((q, x)) } else { boucles.push(q) }
                }
            }
        }
    }
    for q in boucles {
        part[q] = Some(Part::Partage);
    }
    // un tronçon coupé par un T garde le plus chargé de ses morceaux
    let poids = |p: Option<Part>| match p {
        None => 0,
        Some(Part::Partage) => 1,
        Some(Part::UneBroche) => 2,
        Some(Part::Peut) => 3,
        Some(Part::Tout) => 4,
    };
    for (q, x) in ponts {
        let [a, sa, ia] = dessous[x];
        let [b, sb, ib] = [0, 1, 2].map(|c| total[c] - dessous[x][c]);
        let p = if a.min(b) == 0 {
            // rien d'un côté ; mais un bout nu d'un rail en morceaux continue peut-être ailleurs
            if morceaux > 1 && if a == 0 { ia } else { ib } == 0 { Some(Part::Peut) } else { None }
        } else if a == 1 && b == 1 {
            Some(Part::Tout)
        } else if (a == 1 && sa == 0) || (b == 1 && sb == 0) {
            Some(Part::UneBroche)
        } else {
            Some(Part::Peut)
        };
        if poids(p) > poids(part[q]) {
            part[q] = p;
        }
    }
    part
}

/// Le courant qu'une piste tient à +dt kelvins, IPC-2221.
fn _i_max(w_mm: f64, t_mm: f64, externe: bool, dt: f64) -> f64 {
    let k = if externe { dc_solver::IPC2221_K_EXT } else { dc_solver::IPC2221_K_INT };
    k * dt.powf(0.44) * (w_mm * t_mm * dc_solver::MILS2_PAR_MM2).powf(0.725)
}

pub fn courants(k: &Carte, notes: &mut Vec<String>) -> Regle {
    let (doc, couches, unite) = (k.doc, k.couches, k.unite);
    let rang = _rangs(couches);
    let mut cu: Vec<usize> = rang.values().copied().collect();
    cu.sort_unstable();
    let mut donnes: HashMap<&str, f64> = HashMap::new();
    if doc.d["courants"].vrai() {
        for (n, v) in commun_json::objet(&doc.d["courants"]).map_err(|e| Exc::Interne(e.0.replace("'get'", "'items'")))? {
            if !nul(v) && fl(v)? > 0.0 {
                donnes.insert(n, fl(v)?);
            }
        }
    }
    let mut par: IndexMap<&str, Vec<&Troncon>> = IndexMap::new();
    for t in k.troncons {
        if !t.n.is_empty() && ["Alimentation", "Découpage"].contains(&doc.classe(&t.n).as_str()) && t.w > 0.0 {
            par.entry(&t.n).or_default().push(t);
        }
    }
    let mut bilan = obj! {"rails" => par.len()};
    if !donnes.is_empty() {
        // que le rapport dise qu'un courant a été jugé, même sans constat
        poser(&mut bilan, "courants_donnes", donnes.keys().filter(|n| par.contains_key(*n)).count());
        let mut verses: Vec<&str> = donnes.keys().copied().filter(|n| k.surf.is_some_and(|s| s.ids.contains_key(*n))).collect();
        verses.sort();
        if !verses.is_empty() {
            notes.push(format!("Courant des rails : la largeur des versements et des plans n'est pas jugée ({}) ; voyez l'onglet Chute DC.", verses.join(", ")));
        }
    }
    let (pads, broches, percages) = (_pastilles(k)?, _broches(k)?, _percages(k)?);
    let mut out = Vec::new();
    for (n, segs) in &par {
        // ce que chaque tronçon tient, à +10 et +20 °C, et l'épaisseur de son cuivre
        let mut tient = Vec::with_capacity(segs.len());
        for t in segs {
            let i = rang.get(&cle(&t.c)).copied();
            let e = match i {
                Some(i) => ep_cuivre(couches, i)?,
                None => 0.035,
            };
            let externe = i.is_none_or(|i| cu.is_empty() || i == cu[0] || i == cu[cu.len() - 1]);
            tient.push((_i_max(t.w, e, externe, COURANT_DT_VIGILANCE), _i_max(t.w, e, externe, COURANT_DT_CRITIQUE), e));
        }
        let mut longueurs: IndexMap<u64, (f64, f64)> = IndexMap::new();
        for t in segs {
            let w = round(t.w, 3);
            longueurs.entry(bits(w)).or_insert((0.0, w)).0 += t.longueur();
        }
        let longueurs: Vec<(f64, f64)> = longueurs.into_values().collect();
        let tot = py::sum(longueurs.iter().map(|g| g.0));
        let w_dom = premier_max(&longueurs, |g| g.0).unwrap().1;
        let courant = donnes.get(n).copied();
        // le graphe ne se bâtit que s'il y a quelque chose à en dire
        let suspect = |q: usize| match courant {
            Some(i) => i > tient[q].0,
            None => round(segs[q].w, 3) < ETRANGLEMENT * w_dom,
        };
        if !(0..segs.len()).any(suspect) {
            continue;
        }
        let part = if segs.len() > RAIL_TRONCONS_MAX {
            vec![Some(Part::Peut); segs.len()]
        } else {
            let siens: Vec<&Perce> = percages.iter().filter(|v| v.n == *n).collect();
            _part_du_rail(doc, &_graphe_net(k, n, segs, &pads, &siens, &broches), segs.len())
        };
        let severite = |q: usize| match (courant, part[q]) {
            (None, _) => "info",
            (Some(i), Some(Part::Tout | Part::Peut)) if i > tient[q].1 => "critique",
            _ => "vigilance",
        };
        // la plus grave d'abord, puis celle qui tient le moins, puis la plus longue
        let pire = (0..segs.len()).filter(|q| part[*q].is_some() && suspect(*q)).min_by(|a, b| {
            (severite(*a) != "critique").cmp(&(severite(*b) != "critique")).then(tient[*a].0.total_cmp(&tient[*b].0))
                .then(segs[*b].longueur().total_cmp(&segs[*a].longueur()))
        });
        let Some(q) = pire else { continue };
        let (t, (i10, i20, e)) = (segs[q], tient[q]);
        let w = round(t.w, 3);
        let constat = |msg: String| {
            obj! {"regle" => "courant", "frequences" => Vec::<Json>::new(), "x" => (t.x1 + t.x2) / 2.0 / unite, "y" => (t.y1 + t.y2) / 2.0 / unite,
                  "c" => &t.c, "n" => *n, "severite" => severite(q), "msg" => msg}
        };
        let reserve = match part[q] {
            Some(Part::Tout) | None => "",
            Some(Part::Peut) => " — si tout le courant du rail y passe",
            Some(Part::UneBroche) => " — à condition que l'unique broche qu'elle dessert soit celle qui alimente le rail ; sinon elle n'en porte qu'une part",
            Some(Part::Partage) => " — au pire : un autre chemin la double et prend sa part du courant",
        };
        if let Some(courant) = courant {
            out.push(constat(format!(
                "{courant:.2} A dans une piste de {w:.2} mm ({}, {:.0} µm) : elle tient {i10:.2} A à +10 °C, {i20:.2} A à +20 °C \
                 (IPC-2221) ; élargissez-la ou doublez-la{reserve}", str_py(&t.c), e * 1e3)));
        } else {
            let l_min = longueurs.iter().find(|g| g.1 == w).map_or(0.0, |g| g.0);
            if l_min < 0.5 * tot {
                out.push(constat(format!(
                    "Étranglement : {l_min:.1} mm de piste à {w:.2} mm sur un rail tiré à {w_dom:.2} mm ; elle ne tient que {i10:.2} A à \
                     +10 °C (IPC-2221){reserve}. Pour le chiffre exact, onglet Chute DC")));
            }
        }
    }
    Ok((out, bilan))
}
