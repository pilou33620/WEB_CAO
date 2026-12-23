// ==========================================================================
// LA CARTE DE CHALEUR DU COUPLAGE
// --------------------------------------------------------------------------
// CE QU'ELLE REPOND, ET POURQUOI LA FICHE NE SUFFISAIT PAS. La fiche chiffre
// UN longement : « SW_2 prend 4,1 % sur 3,0 mm a 0,21 mm ». C'est un nombre
// pour toute la longueur, obtenu sur UNE section dont l'ecart est la MOYENNE de
// ce qui longe. Or ce n'est jamais uniforme : trois millimetres a 0,8 mm et un
// demi-millimetre a 0,12 mm donnent la meme moyenne qu'un longement regulier,
// et ce n'est pas du tout la meme carte. La question qu'on se pose devant le
// routage n'est pas « combien », c'est « OU faut-il ecarter ».
//
// COMMENT ON LA CONSTRUIT, ET CE QU'ELLE VAUT :
//
//   · LE TOTAL VIENT DE LA SECTION COMPLETE, celle a N conducteurs deja
//     resolue pour la fiche. C'est le chiffre juste, et la carte ne le change
//     pas : la somme de ce qu'elle etale sur les troncons vaut EXACTEMENT le
//     bruit de la fiche. Une carte qui ne totalise pas ce que la fiche annonce
//     ferait douter des deux ;
//   · LA REPARTITION vient d'une section a DEUX conducteurs resolue a l'ecart
//     LOCAL de chaque troncon -- meme empilage, meme masse coplanaire, meme
//     solveur --, et de chaque MORCEAU de troncon quand l'ecart y change en
//     route (`_morceaux`). Le poids d'un troncon est |k_arriere| local fois sa longueur de
//     longement : c'est le couplage par unite de longueur, et c'est ce qui
//     distingue le demi-millimetre serre des trois millimetres laches.
//
// CE QU'ELLE NE DIT PAS. Le NEXT SATURE : passe la longueur de saturation, en
// rajouter ne l'augmente plus. La carte etale donc un total sature sur les
// troncons qui l'ont construit -- elle montre OU LE COUPLAGE SE FAIT, et non
// une tension mesurable troncon par troncon. C'est ce qu'on veut savoir pour
// ecarter une piste, et c'est dit dans les hypotheses.
//
// ET LA Z DIFFERENTIELLE, sur la meme mecanique et sans rien de plus : la
// section locale a deux conducteurs rend ses modes pair et impair, donc une
// Z_diff PAR TRONCON. C'est la reponse a « ma paire est-elle a 100 ohms sur
// TOUTE sa longueur ? », a laquelle un chiffre unique ne repondait pas.
// ==========================================================================

use super::base::*;
use super::longement::_paire_nommee;
use super::scenes::_ecarts_masse_du_groupe;
use super::section::{geometrie, section_de_couche};
use super::topologie::{_couture_max, _plans_absents};
use std::collections::HashMap;

pub const MAX_SECTIONS_LOCALES: usize = 32; // resolutions de section locales par scene
pub const PAS_ECART_LOCAL: f64 = 0.005; // mm ; le pas auquel les ecarts se regroupent
pub const MAX_MORCEAUX: usize = 32; // morceaux d'ecart different par troncon

/// Le cache des sections locales, commun a toutes les scenes d'un calcul.
pub type CacheLocal = HashMap<String, Json>;

/// La hauteur au plan de reference d'une couche, en mm ; 0 si elle n'en a
/// pas.
///
/// Les deux ecarts coplanaires ne la changent pas -- elle ne depend que de
/// l'empilage --, on les passe donc a zero. C'est `_poser_section` qui en a
/// besoin, AVANT de savoir quels conducteurs il posera : sans elle, il ne peut
/// pas prevoir de combien le cuivre epais va les elargir.
///
/// `plans_ignores` SUIT `section_de_couche`, et il doit le suivre : la hauteur
/// et la section doivent designer LE MEME plan. Les donner a lire a deux plans
/// differents ferait poser les conducteurs a une hauteur, et les resoudre a
/// une autre.
///
/// `sans_plan` SUIT AUSSI `section_de_couche` : la hauteur rendue est alors
/// l'epaisseur de la plaque, ce qui sert a l'elargissement du cuivre epais.
///
/// `ecart` rend a la place l'ecart b entre plans d'une triplaque (0 sinon) :
/// son cuivre epais s'elargit selon b, pas selon la hauteur.
pub fn _hauteur_de_couche(couches: &[Json], indice: i64, largeur: f64, epaisseur: f64, plans_ignores: &[String], sans_plan: bool, ecart: bool) -> f64 {
    let (geo, info) = section_de_couche(couches, indice, largeur, epaisseur, 0.0, Some(0.0),
                                        plans_ignores, sans_plan);
    // `section_de_couche` decrit une section en METRES, et son `h` aussi :
    // c'est le seul chiffre de cette page qui ne soit pas en millimetres, et le
    // melanger a des largeurs en millimetres donne un logarithme negatif, donc
    // un elargissement de Wheeler NEGATIF -- une correction qui retrecit.
    let cle = if ecart { "b" } else { "h" };
    if geo.is_some() { 1e3 * _nombre(&info[cle], 0.0) } else { 0.0 }
}

/// La section a DEUX conducteurs d'un longement, a son ecart LOCAL.
///
/// Meme empilage et meme masse coplanaire que la section complete ; seuls la
/// voisine et son ecart changent. Rend un dictionnaire de coefficients, avec
/// une `raison` quand la section ne se resout pas -- `plafond` resolutions
/// atteintes comprises : la cascade de la paire refuse alors, plutot que de
/// prendre le troncon pour deux lignes non couplees.
///
/// LE CACHE EST LA POUR CA : une piste de cinquante troncons qui longe sa
/// voisine a ecart constant ne coute qu'une resolution (`_regrouper`).
#[allow(clippy::too_many_arguments)]
pub fn _section_locale(couches: &[Json], scene: &Json, w_v: f64, w_a: f64, ecart: f64, cote: i64, t_r: f64, cache: &mut CacheLocal, plafond: usize) -> Json {
    // `cote` vaut +1 a gauche du sens de parcours, et `_scenes_paralleles` pose
    // alors la voisine en x NEGATIF : on garde la meme convention, sans quoi la
    // carte lirait l'ecart au plan du mauvais cote.
    let x_a = (if cote >= 0 { -1.0 } else { 1.0 }) * ((w_v + w_a) / 2.0 + ecart);
    let poses = [obj! {"x" => 0.0, "w" => w_v}, obj! {"x" => x_a, "w" => w_a}];
    // LES DEUX ECARTS AU PLAN SE CALCULENT AVANT LA CLEF, et ils y entrent :
    // ils dependent des ecarts mesures de la scene ET de sa couture, dont ni
    // l'un ni l'autre n'est dans la geometrie locale. Deux scenes de meme
    // largeur et de meme ecart mais bordees differemment se seraient partage
    // la meme entree de cache -- le cache est commun a toutes les scenes.
    let (e_g, e_d) = _ecarts_masse_du_groupe(
        &poses, &obj! {"largeur" => w_v, "gap_g" => &scene["gap_g"],
                       "gap_d" => &scene["gap_d"],
                       "couture_g" => num(scene, "couture_g"),
                       "couture_d" => num(scene, "couture_d")},
        _couture_max(t_r));
    let couche = scene["couche"].as_f64().unwrap_or(0.0) as i64;
    let ep = num(scene, "epaisseur");
    let cle = format!("{:?}", (_plans_absents(scene), couche, round(ep, 6) + 0.0, round(w_v, 4) + 0.0,
                               round(w_a, 4) + 0.0, round(ecart, 4) + 0.0, if cote >= 0 { 1 } else { -1 },
                               round(e_g, 4) + 0.0, round(e_d, 4) + 0.0));
    if let Some(v) = cache.get(&cle) {
        return v.clone();
    }
    if cache.len() >= plafond {
        return obj! {"raison" => "trop de sections différentes le long de la paire"};
    }

    let (geo, info) = section_de_couche(couches, couche, w_v, ep, e_g, Some(e_d), &[], false);
    let Some(mut geo) = geo else {
        let v = obj! {"raison" => info};
        cache.insert(cle, v.clone());
        return v;
    };
    poser(&mut geo, "conducteurs", poses.iter().map(|p| obj! {"w" => num(p, "w") * 1e-3, "x" => num(p, "x") * 1e-3,
                                                              "masse" => false}).collect::<Vec<Json>>());
    let r = match ligne_mom::solve_multiline(&geometrie(&geo)) {
        Ok(r) => r,
        Err(exc) => {
            let v = obj! {"raison" => exc.0};
            cache.insert(cle, v.clone());
            return v;
        }
    };
    let rang = |entree: usize| r.ordre.iter().position(|&e| e == entree);
    let non_nul = |x: Option<f64>| x.filter(|v| *v != 0.0);
    let p = r.paire.as_ref();
    let v = obj! {
        "raison" => "",
        "z_diff" => non_nul(p.map(|p| p.z_diff)),
        "z_commune" => non_nul(p.map(|p| p.z_commune)),
        "eps_eff_impair" => non_nul(p.map(|p| p.eps_eff_impair)),
        "eps_eff_pair" => non_nul(p.map(|p| p.eps_eff_pair)),
        "z0" => r.lignes[rang(0).unwrap_or(0)].z0,
        "ecart" => ecart,
        // LES MATRICES [L] ET [C] DE LA PAIRE, rangees (selection, voisine)
        // -- et non de gauche a droite comme le solveur les rend. C'est ce
        // que la cascade a quatre acces lit pour une paire DISSYMETRIQUE
        // (5.1.0) : les modes pair et impair n'en sont plus les modes propres.
        "matrices" => _matrices_rangees(&r, rang(0), rang(1)),
    };
    cache.insert(cle, v.clone());
    v
}

/// {"l", "c"} 2 x 2 (H/m, F/m) d'une section a deux conducteurs, dans
/// l'ordre des ENTREES : la selection d'abord, la voisine ensuite.
pub fn _matrices_rangees(r: &ligne_mom::Multiligne, ip: Option<usize>, i_n: Option<usize>) -> Json {
    let (Some(ip), Some(i_n)) = (ip, i_n) else { return Json::Nul };
    let idx = [ip, i_n];
    let range = |m: &[Vec<f64>]| idx.iter().map(|&a| idx.iter().map(|&b| m[a][b]).collect::<Vec<f64>>()).collect::<Vec<_>>();
    obj! {"l" => range(&r.l), "c" => range(&r.c)}
}

/// Une entree de `_grouper_parts` : ((rang, net), {l, ecart, w_v, w_a, cote, net, rang}).
pub type Parts = Vec<((i64, String), Json)>;

/// Les longements d'une scene, rassembles par (rang de troncon, voisine).
///
/// Un meme troncon peut longer plusieurs bouts de la meme voisine : on cumule
/// les longueurs et l'on garde l'ecart le plus SERRE -- pour la geometrie
/// affichee ; la section, elle, se resout morceau par morceau (`_morceaux`).
pub fn _grouper_parts(brutes: &Json, cle: &str) -> Parts {
    let mut parts: Parts = Vec::new();
    for p in els(brutes) {
        let k = (p[cle].as_i64().unwrap_or(0), str_py(&p["net"]));
        let i = match parts.iter().position(|e| e.0 == k) {
            Some(i) => i,
            None => {
                parts.push((k, obj! {"l" => 0.0, "ecart" => &p["ecart"], "w_v" => &p["w_v"],
                                     "w_a" => &p["w_a"], "cote" => &p["cote"],
                                     "net" => &p["net"], "rang" => &p[cle]}));
                parts.len() - 1
            }
        };
        let e = &mut parts[i].1;
        let l = num(e, "l") + num(p, "l");
        poser(e, "l", l);
        if num(p, "ecart") < num(e, "ecart") {
            poser(e, "ecart", &p["ecart"]);
            poser(e, "cote", &p["cote"]);
        }
    }
    parts
}

/// Une portion de troncon ou l'ecart a la partenaire est le meme, en mm depuis son « start ».
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Morceau {
    pub debut: f64,
    pub fin: f64,
    pub ecart: f64,
    pub w_v: f64,
    pub w_a: f64,
    pub cote: i64,
}

/// Les longements d'un troncon par la partenaire, coupes a chaque changement d'ecart.
///
/// A CHAQUE ABSCISSE, LE BOUT LE PLUS PROCHE : un serpentin longe deux fois le
/// meme cuivre, et c'est la premiere passe qui fait la paire. Deux pistes qui
/// divergent n'ont pas UN ecart : leur longement se debite en tranches, au plus
/// huit, d'un quart de l'ecart chacune.
pub fn _morceaux(parts: &[&Json]) -> Vec<Morceau> {
    let mut tranches: Vec<Morceau> = Vec::new();
    for p in parts {
        let (d, f, e, pente) = (num(p, "debut"), num(p, "fin"), num(p, "ecart"), num(p, "pente"));
        let serre = e - pente.abs() * (f - d) / 2.0;
        let n = if serre > 0.0 { (pente.abs() * (f - d) / (0.25 * serre)).ceil().clamp(1.0, 8.0) } else { 1.0 };
        let pas = (f - d) / n;
        for k in 0..n as usize {
            let k = k as f64;
            tranches.push(Morceau { debut: d + k * pas, fin: d + (k + 1.0) * pas, ecart: e + pente * pas * (k + 0.5 - n / 2.0),
                                    w_v: num(p, "w_v"), w_a: num(p, "w_a"), cote: p["cote"].as_i64().unwrap_or(0) });
        }
    }
    let mut bornes: Vec<f64> = tranches.iter().flat_map(|m| [m.debut, m.fin]).collect();
    bornes.sort_by(f64::total_cmp);
    bornes.dedup_by(|a, b| *a - *b < 1e-6);
    let mut out: Vec<Morceau> = Vec::new();
    for b in bornes.windows(2) {
        let milieu = (b[0] + b[1]) / 2.0;
        let proche = tranches.iter().filter(|m| m.debut <= milieu && milieu <= m.fin).min_by(|x, y| x.ecart.total_cmp(&y.ecart));
        if let Some(m) = proche {
            out.push(Morceau { debut: b[0], fin: b[1], ..*m });
        }
    }
    out = _fondre(out);
    // shortcut: au-dela de MAX_MORCEAUX le plus court prend l'ecart de son voisin le plus
    // ressemblant ; a relever si un serpentin de plus de 32 pas longe un seul troncon
    while out.len() > MAX_MORCEAUX {
        let accole = |i: usize| (out[i + 1].debut - out[i].fin).abs() < 1e-6;
        let lg = |i: usize| out[i].fin - out[i].debut;
        let Some(k) = (0..out.len()).filter(|&i| i > 0 && accole(i - 1) || i + 1 < out.len() && accole(i)).min_by(|&a, &b| lg(a).total_cmp(&lg(b))) else { break };
        let ecart_a = |i: usize| (out[i].ecart - out[k].ecart).abs();
        let g = (k > 0 && accole(k - 1)).then(|| k - 1);
        let d = (k + 1 < out.len() && accole(k)).then_some(k + 1);
        let v = match (g, d) {
            (Some(g), Some(d)) if ecart_a(d) < ecart_a(g) => d,
            (Some(g), _) => g,
            (None, d) => d.unwrap_or(k),
        };
        out[k] = Morceau { debut: out[k].debut, fin: out[k].fin, ..out[v] };
        out = _fondre(out);
    }
    out
}

/// Les morceaux accoles de meme section n'en font qu'un.
fn _fondre(morceaux: Vec<Morceau>) -> Vec<Morceau> {
    let mut out: Vec<Morceau> = Vec::new();
    for m in morceaux {
        match out.last_mut() {
            Some(d) if (m.debut - d.fin).abs() < 1e-6 && (m.ecart - d.ecart).abs() < 1e-6 && (m.w_a, m.cote) == (d.w_a, d.cote) => d.fin = m.fin,
            _ => out.push(m),
        }
    }
    out
}

/// L'ecart auquel la section est resolue : au pas fin, ou -- `rel` > 0 -- sur
/// une grille geometrique de raison 1 + `rel`.
fn _regrouper(ecart: f64, rel: f64) -> f64 {
    if rel > 0.0 {
        ((ecart.ln() / rel).round_ties_even() * rel).exp()
    } else {
        (ecart / PAS_ECART_LOCAL).round_ties_even() * PAS_ECART_LOCAL
    }
}

/// Etale la Z differentielle d'une scene sur SES troncons.
///
/// `chaleur` est aligne sur `geometry.objects` -- la selection. On ecrit dans
/// la liste, et l'on rend le regroupement relatif des ecarts (0 au pas fin).
///
/// LA PAIRE DE LA SCENE : `partenaire`, celle que la page a declaree ou que les
/// suffixes nomment, a defaut la voisine LA PLUS PROCHE. La seconde n'est pas
/// une paire et la carte le dit -- mais peindre la Z differentielle de la
/// voisine d'a cote reste la seule facon de voir un ecartement qui derive.
///
/// UN TRONCON DONT L'ECART CHANGE EN ROUTE PORTE SES `morceaux`, et sa Z
/// differentielle est celle de l'ecart qui en tient le plus long ;
/// `z_diff_min` et `z_diff_max` disent le reste. Un troncon longe en partie
/// porte aussi ses `morceaux` : le reste n'est pas couple.
///
/// PLUS D'ECARTS QUE DE SECTIONS PERMISES : ils se regroupent, de plus en plus
/// gros, jusqu'a tenir. En choisir vingt-quatre et taire les suivants faisait
/// dependre le resultat du sens de parcours.
#[allow(clippy::too_many_arguments)]
pub fn _chaleur_scene(couches: &[Json], scene: &Json, fiches: &[Json], partenaire: Option<&str>, t_r: f64, chaleur: &mut [Json], cache: &mut CacheLocal) -> f64 {
    for ((i, _), e) in _grouper_parts(&scene["parts"], "i") {
        let Some(c) = chaleur.get_mut(i as usize) else { continue };
        if nul(c) {
            *c = obj! {"net" => &scene["net"], "couche" => &scene["couche"],
                       "ecart" => &e["ecart"], "longueur" => 0.0,
                       "z_diff" => Json::Nul, "z_diff_net" => "",
                       "z_diff_declare" => false};
        }
        let l = num(c, "longueur") + num(&e, "l");
        poser(c, "longueur", l);
        let serre = minf(&[num(c, "ecart"), num(&e, "ecart")]);
        poser(c, "ecart", serre);
    }

    let longe = |net: &str| els(&scene["parts"]).iter().any(|p| p["net"].as_str() == Some(net));
    let declare = partenaire.is_some_and(longe);
    let partenaire = if declare {
        partenaire.map(String::from)
    } else {
        fiches.iter().min_by(|a, b| _nombre(&a["ecart"], 1e9).total_cmp(&_nombre(&b["ecart"], 1e9))).map(|f| str_py(&f["net_voisin"]))
    };
    let Some(partenaire) = partenaire else { return 0.0 };

    let mut par_troncon: std::collections::BTreeMap<usize, Vec<&Json>> = Default::default();
    for p in els(&scene["parts"]).iter().filter(|p| p["net"].as_str() == Some(&partenaire)) {
        par_troncon.entry(p["i"].as_i64().unwrap_or(0) as usize).or_default().push(p);
    }
    let decoupes: Vec<(usize, f64, Vec<Morceau>)> = par_troncon.iter().map(|(&i, parts)| (i, num(parts[0], "long"), _morceaux(parts))).collect();
    let compte = |rel: f64| {
        let bits = |x: f64| round(x, 4).to_bits();
        decoupes.iter().flat_map(|d| &d.2).map(|m| (bits(m.w_v), bits(m.w_a), m.cote, bits(_regrouper(m.ecart, rel))))
            .collect::<std::collections::HashSet<_>>().len()
    };
    let rel = [0.0, 0.02, 0.04, 0.08, 0.16].into_iter().find(|&r| compte(r) <= MAX_SECTIONS_LOCALES).unwrap_or(0.32);
    let plafond = cache.len() + MAX_SECTIONS_LOCALES;

    for (i, long, morceaux) in decoupes {
        let Some(c) = chaleur.get_mut(i) else { continue };
        let fiches: Vec<Json> = morceaux.iter().map(|m| {
            let loc = _section_locale(couches, scene, m.w_v, m.w_a, _regrouper(m.ecart, rel), m.cote, t_r, cache, plafond);
            let arrondi = |cle: &str, n: usize| if loc[cle].vrai() { Some(round(num(&loc, cle), n)) } else { None };
            let mut f = obj! {"debut" => round(m.debut, 4), "fin" => round(m.fin, 4), "ecart" => m.ecart,
                              "z_diff" => arrondi("z_diff", 2),
                              "z_commune" => arrondi("z_commune", 2),
                              "eps_eff_impair" => arrondi("eps_eff_impair", 4),
                              "eps_eff_pair" => arrondi("eps_eff_pair", 4)};
            if !loc["z_diff"].vrai() {
                poser(&mut f, "raison", if loc["raison"].vrai() { str_py(&loc["raison"]) } else { "modes de la paire illisibles".to_string() });
            }
            // LA SECTION ENTIERE DE LA PAIRE, pour la cascade a quatre acces :
            // [L] et [C] (selection, partenaire) et les deux largeurs.
            if loc["matrices"].vrai() {
                let mut mp = loc["matrices"].clone();
                poser(&mut mp, "largeur_p", round(m.w_v, 4));
                poser(&mut mp, "largeur_n", round(m.w_a, 4));
                poser(&mut f, "matrices_paire", mp);
            }
            f
        }).collect();
        // L'ECART QUI TIENT LE PLUS LONG, tous ses morceaux additionnes.
        let tenue = |z: &Json| -> f64 { morceaux.iter().zip(&fiches).filter(|(_, f)| f["z_diff"] == *z).map(|(m, _)| m.fin - m.debut).sum() };
        let Some(principale) = fiches.iter().max_by(|a, b| tenue(&a["z_diff"]).total_cmp(&tenue(&b["z_diff"])).then(num(b, "ecart").total_cmp(&num(a, "ecart")))) else { continue };
        for cle in ["ecart", "z_diff", "z_commune", "eps_eff_impair", "eps_eff_pair", "raison", "matrices_paire"] {
            if contient(principale, cle) {
                poser(c, cle, &principale[cle]);
            }
        }
        poser(c, "z_diff_net", &partenaire);
        poser(c, "z_diff_declare", declare);
        if fiches.len() > 1 {
            let zs: Vec<f64> = fiches.iter().filter(|f| f["z_diff"].vrai()).map(|f| num(f, "z_diff")).collect();
            if !zs.is_empty() {
                poser(c, "z_diff_min", minf(&zs));
                poser(c, "z_diff_max", maxf(&zs));
            }
        }
        if fiches.len() > 1 || morceaux[0].debut > 1e-6 || morceaux[0].fin < long - 1e-6 {
            poser(c, "morceaux", fiches);
        }
    }
    rel
}

/// La selection porte deux nets : on met le premier en ligne, l'autre en voisin.
///
/// UNE PAIRE ENVOYEE ENTIERE N'EST PAS UNE LIGNE A DEUX MORCEAUX. La page
/// laisse designer les deux moities d'une paire differentielle d'un seul
/// geste, et tout arrive alors dans `geometry.objects`. Mis en cascade tel
/// quel, cela decrit une ligne unique qui sauterait d'un net a l'autre --
/// une Z de mode commun deguisee en Z de ligne, et AUCUN couplage, puisque la
/// partenaire n'est pas dans le voisinage ou le couplage se lit.
///
/// LE PARTAGE EST DONC FAIT ICI, UNE FOIS, ET AVANT TOUT LE RESTE : la
/// principale reste dans `objets`, l'autre passe en tete de `voisinage`, et la
/// paire est declaree pour que `_couplage` la retrouve. `_couplage` ne le
/// refait pas -- voir son premier commentaire.
///
/// QUI EST LA PRINCIPALE : une paire deja declaree dans `doc["paires"]` decide
/// seule ; sinon le net nomme par `doc["net"]` ; sinon le premier dans l'ordre
/// alphabetique, qui est arbitraire mais stable -- deux analyses du meme
/// dessin ne doivent pas rendre deux fiches differentes.
///
/// Rend la liste des objets retenus, et modifie `doc` sur place. Le cuivre verse
/// est marque `selection` : la partenaire est alors celle qu'on a designee, d'un
/// bout a l'autre, et sa longueur se compare telle quelle. `paire_supposee` dit
/// que rien -- ni declaration ni suffixes -- ne faisait de ces nets une paire.
pub fn _partager_paire(doc: &mut Json, objets: Vec<Json>) -> Vec<Json> {
    let declarees = els(&doc["paires"]).to_vec();
    let net_de = |o: &Json| str_ou_vide(&o["net"]);
    let nets: Noms = objets.iter().map(net_de).filter(|n| !n.is_empty()).collect();
    if nets.len() < 2 {
        return objets;
    }

    let mut paire: Option<(String, String)> = None;
    for p in &declarees {
        let l = els(p);
        if l.len() >= 2 && nets.contains(&str_py(&l[0])) && nets.contains(&str_py(&l[1])) {
            paire = Some((str_py(&l[0]), str_py(&l[1])));
            break;
        }
    }
    let trouvee = paire.is_some();
    let (net_prim, net_part) = paire.unwrap_or_else(|| {
        let nomme = str_ou_vide(&doc["net"]);
        let principal = if nets.contains(&nomme) { nomme } else { nets.first().cloned().unwrap_or_default() };
        let autres = || nets.iter().filter(|n| **n != principal);
        let autre = autres().find(|n| _paire_nommee(&principal, n, &[])).or_else(|| autres().next()).cloned().unwrap_or_default();
        (principal, autre)
    });

    let (retenus, mut verses): (Vec<Json>, Vec<Json>) = objets.iter().cloned().partition(|o| net_de(o) == net_prim);
    if retenus.is_empty() || verses.is_empty() {
        return objets;
    }

    for v in verses.iter_mut() {
        poser(v, "selection", true);
    }
    verses.extend(els(&doc["voisinage"]).iter().cloned());
    poser(doc, "voisinage", verses);
    if !trouvee {
        if !_paire_nommee(&net_prim, &net_part, &[]) {
            poser(doc, "paire_supposee", true);
        }
        let mut paires = declarees;
        paires.push(vec![net_prim.clone(), net_part].j());
        poser(doc, "paires", paires);
    }
    if !doc["net"].vrai() {
        poser(doc, "net", net_prim);
    }
    retenus
}
