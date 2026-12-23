/* =============================================================================
   commun/simulation-em-si.js
   Simulation EM, famille SI — intégrité du signal : la section résolue, la
   masse et les plages d'écart constant, la couture, les ports, les
   discontinuités, le chemin de retour et son chevelu, la Z différentielle
   et le mode mixte, le profil le long du parcours, le bus synchrone.

   Découpé de commun/simulation-em.js, dont l'en-tête donne la liste des
   fichiers et leur ordre de chargement : scripts globaux, même portée.
   ============================================================================= */
"use strict";

/* ==========================================================================
   LA SECTION RÉSOLUE, ÉCRITE EN CLAIR
   --------------------------------------------------------------------------
   POURQUOI ELLE EST LÀ. Une ligne à 54 Ω sur une carte qui doit en faire 50,
   c'est trois ohms à expliquer — et la fiche n'aidait pas : elle montrait
   l'impédance sans montrer SUR QUOI elle avait été obtenue. Ni la hauteur au
   plan, ni la permittivité, ni quelle couche servait de référence, ni si ces
   valeurs venaient du fichier, d'une saisie ou d'un repli. Retrouver la cause
   demandait d'inverser le résultat, ce qui est absurde quand le serveur les a
   toutes sous la main.

   ET C'EST PRESQUE TOUJOURS LÀ QUE SE TROUVE LA RÉPONSE. Le solveur est vérifié
   à 0,25 % contre la transformation conforme sur la section coplanaire, à 0,42 %
   contre Hammerstad-Jensen sur le microruban : quand il ne tombe pas sur la
   carte réelle, ce sont ses ENTRÉES qui diffèrent — et c'est la provenance de
   chaque cote, écrite en italique sous la section, qui le dit.

   UNE LIGNE PAR SECTION DISTINCTE, et non par tronçon : une piste découpée en
   trois plages d'écart a la même section droite verticale — même couche, même
   hauteur au plan, même stratifié —, seuls ses bords changent. Trois fois la
   même ligne n'apprendrait rien.
   ========================================================================== */

/* Ce qui fait qu'une section est LA MÊME : la couche, la géométrie verticale,
   le stratifié, le cuivre et la largeur. L'écart au plan coplanaire n'y est
   pas — il varie d'une plage à l'autre, et c'est le tableau qui le porte. */
function simSectionCle(s){
  return [s.nom_couche||s.couche, s.topo, s.h, s.er, s.cuivre,
          s.couverture, s.entre_plans, s.largeur].join("|");
}

function simSection(res){
  const vues=new Map();
  for(const s of res.segments){
    if(!(s.z0>0)||s.h==null||!simTopoNom(s))continue;   // rien résolu à décrire
    const cle=simSectionCle(s);
    const v=vues.get(cle);
    if(!v)vues.set(cle,{seg:s, longueur:s.longueur});
    else v.longueur+=s.longueur;
  }
  if(!vues.size)return "";

  let h="";
  for(const v of [...vues.values()].sort((a,b)=>b.longueur-a.longueur).slice(0,4)){
    const s=v.seg;
    const bouts=[];
    if(s.topo==="strip"){
      /* Triplaque : ce qui compte est l'écart ENTRE plans et où le ruban se
         trouve dedans — un empilage 4 couches n'est jamais symétrique, et
         c'est justement ce que la formule IPC ne sait pas prendre. */
      bouts.push("plans "+esc(s.plan_haut||"?")+" et "+
                 esc(s.plan_bas||"?"));
      bouts.push("écart entre plans "+simNb(s.entre_plans,3)+" mm");
      bouts.push("ruban à "+simNb(s.h,3)+" mm du plus proche");
    }else{
      bouts.push("plan "+esc(s.plan_haut||s.plan_bas||"?"));
      bouts.push("h "+simNb(s.h,3)+" mm");
      if(s.couverture>0)
        bouts.push("couvert de "+simNb(s.couverture,3)+" mm de stratifié");
    }
    bouts.push("ε<sub>r</sub> "+simNb(s.er,2));
    bouts.push("tan δ "+simNb(s.tan_delta,4));
    bouts.push("cuivre "+simNb(1000*s.cuivre,0)+" µm");
    bouts.push("piste "+simNb(s.largeur,3)+" mm");

    /* LA PROVENANCE vient de l'outil, pas du serveur : lui seul sait si une
       épaisseur a été lue dans le fichier, saisie à la main, ou remplacée par
       un repli. C'est la moitié de l'information — « h = 0,380 mm » et
       « h = 0,380 mm, supposé » ne se lisent pas de la même façon. */
    const prov=(SIM_ED&&typeof SIM_ED.provenance==="function")
      ? SIM_ED.provenance(s) : "";

    h+='<p class="simSection"><b>Section</b> '+
       esc(s.nom_couche||("couche "+s.couche))+" — "+
       esc(simTopoNom(s))+" : "+bouts.join(", ")+
       " → ε_eff "+simNb(s.eps_eff,3)+
       (vues.size>1?" ("+simNb(v.longueur,2)+" mm)":"")+"."+
       (prov?" <i>"+esc(prov)+"</i>":"")+
       /* LE MASQUE DE SOUDURE, sur une piste de couche extérieure, compte : il
          remplit l'écart coplanaire, là où le champ est le plus fort — deux à
          trois pour cent de Z₀ en moins. Le serveur le pose désormais lui-même
          (`_masque_exterieur`, rust/em/src/simulation_em : celui de l'empilage,
          sinon 25 µm à ε_r 3,8) et le rend dans `s.masque` : on dit alors ce
          qui a été COMPTÉ. La note « non compté » ne reste que pour un
          résultat qui ne le porte pas. Le dire ICI, sur la section concernée :
          une piste interne n'a pas de masque. */
       ((s.topo==="micro"&&s.masque)
         ? " <i>Masque de soudure compté : "+
           simNb(s.masque.epaisseur*1e3,0)+" µm, ε<sub>r</sub> "+
           simNb(s.masque.epsilon_r,2)+".</i>"
         : (s.topo==="micro"&&!(s.couverture>0))
         ? ' <i>Le masque de soudure n\'est pas dans l\'empilage : sur une '+
           "couche extérieure il fait baisser Z₀ de deux à trois pour cent, "+
           "non comptés ici.</i>"
         : "")+
       "</p>";
  }
  if(vues.size>4)
    h+='<p class="simSection">… et '+(vues.size-4)+" autre(s) section(s).</p>";
  return h;
}

/* Le nom de la topologie, sans l'écart coplanaire : celui-ci varie d'une plage
   à l'autre et appartient au tableau. `simTopo` le porte, lui. */
function simTopoNom(s){
  if(s.topo==="strip")return "triplaque";
  if(s.topo==="micro")return s.couvert?"microruban couvert":"microruban";
  if(s.topo==="2.5d_pleine_onde"||s.topo==="2.5d_mom"||s.topo==="2.5d")return "pleine onde 2.5D MoM";
  return "";                       // topologie inconnue : rien à nommer
}

/* ==========================================================================
   QUI EST LA MASSE
   --------------------------------------------------------------------------
   C'EST UNE HYPOTHÈSE, PAS UNE MESURE, et c'est pourquoi elle est ici plutôt
   qu'enfouie dans les deux adaptateurs. Le calcul coplanaire a besoin de savoir
   quel cuivre latéral est un plan de retour. Jusqu'ici la règle était « tout
   net différent de celui de la piste », et elle est fausse deux fois :

     · un ÎLOT d'un autre signal qui longe la piste comptait comme masse. Il
       n'en est pas : il ne porte pas le courant de retour, il se couple. Z₀
       sortait trop bas, et rien ne le disait ;
     · à l'inverse, un plan d'ALIMENTATION découplé EST une masse RF. Il faut
       donc pouvoir le compter — et c'est un choix, pas une évidence.

   D'où cet ensemble de nets, proposé par l'outil et corrigeable d'un clic. Les
   deux adaptateurs le lisent par `simRefSet()` : un seul endroit décide, et le
   document d'échange l'emporte avec lui pour que le .csv et le .s2p disent sous
   quelle hypothèse leurs chiffres ont été obtenus.
   ========================================================================== */

/* Les candidats, tels que l'outil les voit. Un outil qui ne sait pas répondre
   rend une liste vide : `simRefSet()` est alors vide, et l'adaptateur retombe
   sur « pas de masse coplanaire » plutôt que d'en inventer une. */
function simRefCandidats(){
  if(!SIM_ED||typeof SIM_ED.refCandidats!=="function")return [];
  const l=SIM_ED.refCandidats();
  return Array.isArray(l)?l.filter(c=>c&&c.net):[];
}

/* L'ensemble des nets tenus pour de la masse.

   TANT QU'ON SUIT LA PROPOSITION on la recalcule à chaque appel : changer le
   rôle d'une couche dans l'éditeur, ou compléter l'empilage dans la
   visionneuse, doit se voir tout de suite. Dès qu'un clic a tranché, on garde.

   ON NE REPREND LA MAIN QUE SUR UNE AUTRE CARTE, et c'est important : un choix
   fait sur une carte ne veut rien dire sur la suivante, mais dessiner une zone
   de plus sur la même carte ne l'invalide en rien. Le déclencheur est donc le
   NOM DE LA CARTE, et non la liste des candidats — laquelle bouge au moindre
   coup de crayon, et reprendre la main à chaque fois effacerait un choix
   délibéré.

   Un net choisi qui n'est plus candidat est retiré : il n'y a plus de cuivre
   derrière. Vider l'ensemble à la main reste en revanche respecté — c'est un
   choix, et la fiche le signale plutôt que de le défaire.

   Appelé UNE FOIS par construction de problème, pas par point de mesure : les
   adaptateurs se passent l'ensemble et non la fonction. */
function simRefSet(){
  const cle=(SIM_ED&&SIM_ED.carte)?String(SIM_ED.carte()):"";
  if(SIM.refCle!==cle){SIM.refCle=cle; SIM.refAuto=true; SIM.ref=null;}
  const cand=simRefCandidats();
  if(SIM.refAuto||!SIM.ref)
    SIM.ref=new Set(cand.filter(c=>c.defaut).map(c=>c.net));
  else{
    const noms=new Set(cand.map(c=>c.net));
    SIM.ref=new Set([...SIM.ref].filter(n=>noms.has(n)));
  }
  return SIM.ref;
}
function simRefListe(){return [...simRefSet()].sort();}
function simRefBasculer(net){
  const s=simRefSet();
  if(s.has(net))s.delete(net); else s.add(net);
  SIM.refAuto=false;
  /* L'hypothèse a changé, donc l'impédance : le résultat affiché ne lui
     correspond plus. Même parti pris que la fréquence — on l'efface et on le
     dit, plutôt que de laisser lire un chiffre pour un autre. */
  if(SIM.res){SIM.res=null; SIM.objets=[];}
  SIM.err="La masse de référence a changé : relancez le calcul.";
  simRefEcrire(); simRendre(); simRepeindre();
}
function simRefAuto(){
  SIM.refAuto=true; SIM.ref=null;
  if(SIM.res){SIM.res=null; SIM.objets=[];}
  SIM.err="Masse de référence revenue à ce que propose la carte.";
  simRefEcrire(); simRendre(); simRepeindre();
}

/* La rangée de pastilles. Pas un `<select multiple>` : dans un panneau étroit
   il faut le dérouler pour savoir ce qu'il contient, et c'est justement ce
   qu'il faut voir sans cliquer. Huit candidats au plus — au-delà, ce ne sont
   plus des plans. */
const SIM_REF_MAX=8;
function simRefEcrire(){
  const box=simEl("simRefBar");
  if(!box)return;
  const cand=simRefCandidats(), s=simRefSet();
  if(!cand.length){
    /* DEUX SILENCES DIFFÉRENTS, et les confondre envoie chercher au mauvais
       endroit : un outil qui ne sait pas répondre, et une carte qui n'a pas de
       cuivre plein. Le second est le cas courant — une carte pas encore
       arrosée — et il n'y a alors rien à corriger. */
    const sait=!!(SIM_ED&&typeof SIM_ED.refCandidats==="function");
    box.innerHTML='<span class="pnl-lbl">Masse</span>'+
      '<span class="simRefVide">'+
      (sait
        ? "aucun net ne porte de cuivre plein sur cette carte : il n'y a pas "+
          "de masse coplanaire à compter."
        : "cet outil ne sait pas proposer de net de référence : le cuivre "+
          "coplanaire n'est pas compté.")+
      "</span>";
    return;
  }
  let h='<span class="pnl-lbl" title="Les nets tenus pour plan de retour. '+
        "Le cuivre de ces nets qui borde la piste sur sa propre couche entre "+
        'dans le calcul ; celui des autres nets, non.">Masse</span>';
  for(const c of cand.slice(0,SIM_REF_MAX))
    h+='<button class="simRefNet'+(s.has(c.net)?" on":"")+
       '" data-ref="'+esc(c.net)+'" title="'+esc(c.quoi||"")+'">'+
       esc(c.net)+"</button>";
  if(cand.length>SIM_REF_MAX)
    h+='<span class="simRefVide">+'+(cand.length-SIM_REF_MAX)+" autre(s)</span>";
  h+='<span class="simRefEtat">'+
     (SIM.refAuto?"proposé par la carte"
                 :'<span class="simRefRaz" id="simRefRaz">revenir à la '+
                  "proposition</span>")+"</span>";
  box.innerHTML=h;
  for(const b of box.querySelectorAll("[data-ref]"))
    b.onclick=function(){simRefBasculer(this.getAttribute("data-ref"));};
  const raz=simEl("simRefRaz");
  if(raz)raz.onclick=simRefAuto;
}

/* ==========================================================================
   LES PLAGES D'ÉCART CONSTANT
   --------------------------------------------------------------------------
   POURQUOI DÉCOUPER. Retenir le point le plus serré de toute la piste, c'est
   la calculer entière au pire de ce qu'elle rencontre : un couloir de plan qui
   s'ouvre à mi-parcours donnait une impédance de bout en bout qui n'était juste
   sur aucun des deux bouts. La mise en cascade des matrices ABCD sait pourtant
   enchaîner des sections différentes — c'est exactement son métier —, et une
   piste découpée en plages homogènes lui donne le problème qu'elle sait
   résoudre.

   ICI ET PAS DANS LES DEUX ADAPTATEURS, parce que « plage » doit vouloir dire
   la même chose des deux côtés. L'éditeur sonde des zones de cuivre, la
   visionneuse mesure des arêtes de plan ; mais le seuil au-delà duquel deux
   écarts sont « différents », et la longueur en dessous de laquelle une plage
   n'est plus une section, sont des choix de MODÉLISATION. Deux valeurs
   divergentes feraient répondre les deux outils différemment sur la même carte,
   et personne ne saurait laquelle croire.

   DEUX GARDE-FOUS, sans quoi une piste de cinquante millimètres sortirait en
   deux cents tronçons illisibles :
     · on regroupe les échantillons dont les DEUX côtés s'accordent à dix pour
       cent près ; l'absence de masse est sa propre classe, et ne se confond
       avec aucun écart, même très grand ;
     · une plage de moins d'un demi-millimètre n'est pas une section, c'est une
       discontinuité — et le modèle de ligne ne sait pas traiter une
       discontinuité. Elle rejoint donc sa voisine la plus longue et en prend la
       section, plutôt que d'entrer dans le calcul comme une ligne qu'elle
       n'est pas.
   ========================================================================== */
const SIM_PAS=0.25;             // mm ; le pas d'échantillonnage sur l'axe
const SIM_ECH_MAX=400;          // au-delà, la piste est longue et le pas grossit
const SIM_PLAGE_MIN=0.5;        // mm ; en deçà, ce n'est pas une section
const SIM_PLAGE_TOL=0.10;       // 10 % : deux échantillons de la même plage
const SIM_SANS_PLAN_MIN=2.0;    // mm ; en deçà, un manque de plan est une fente qu'on franchit, pas une section

function simMemeEcart(a,b){
  if(!(a>0)&&!(b>0))return true;            // ni l'un ni l'autre : même classe
  if(!(a>0)||!(b>0))return false;           // l'un oui, l'autre non : rupture
  return Math.abs(a-b)<=SIM_PLAGE_TOL*Math.max(a,b);
}

/* L'AIRE OÙ DEUX CUIVRES SE FONT FACE, par balayage de lignes — celle qui fixe
   la capacité d'une paire de plans. Chaque cuivre est {plein, vide} : des
   GROUPES d'anneaux en sommets à plat [x0,y0,x1,y1,…] (un extérieur et ses
   trous, jugés par parité), réunis entre groupes ; `vide` (découpes) se
   retranche. Chaque ligne coupe les arêtes : O(arêtes × lignes), un plan de
   23 000 sommets en quelques dizaines de millisecondes. Rend {aire, x1, y1,
   x2, y2} — l'aire dans l'unité des sommets au carré, et la boîte du
   recouvrement, qui sert de rectangle à la cavité modale ; `pas` dans la même
   unité. */
function simAireCommune(A, B, pas){
  const boite = C => {
    let y1 = Infinity, y2 = -Infinity;
    for(const g of C.plein) for(const p of g)
      for(let i = 1; i < p.length; i += 2){ if(p[i] < y1) y1 = p[i]; if(p[i] > y2) y2 = p[i]; }
    return [y1, y2];
  };
  const [a1, a2] = boite(A), [b1, b2] = boite(B);
  let somme = 0, x1 = Infinity, x2 = -Infinity, y1 = Infinity, y2 = -Infinity;
  for(let y = Math.max(a1, b1) + pas / 2; y < Math.min(a2, b2); y += pas){
    const sa = simSpansMoins(simSpansLigne(A.plein, y), simSpansLigne(A.vide || [], y));
    const sb = simSpansMoins(simSpansLigne(B.plein, y), simSpansLigne(B.vide || [], y));
    for(let i = 0, j = 0; i < sa.length && j < sb.length;){
      const g = Math.max(sa[i][0], sb[j][0]), d = Math.min(sa[i][1], sb[j][1]);
      if(d > g){
        somme += d - g;
        if(g < x1) x1 = g; if(d > x2) x2 = d;
        if(y < y1) y1 = y - pas / 2; if(y > y2) y2 = y + pas / 2;
      }
      if(sa[i][1] < sb[j][1]) i++; else j++;
    }
  }
  return {aire: somme * pas, x1: x1, y1: y1, x2: x2, y2: y2};
}

/* LE PAS DE LA GRILLE D'UNE CAVITÉ, en mm : 0,25 mm sur une petite cavité,
   plus gros quand elle grandit, pour rester sous 20 000 cellules (0,5 mm sur
   les 2 477 mm² de P01x291), jamais plus de 1 mm. Au quart de mm près. */
function simPasGrille(aireMm2){
  const p = Math.ceil(Math.sqrt(Math.max(aireMm2, 0) / 20000) / 0.25) * 0.25;
  return Math.min(1, Math.max(0.25, p));
}

/* LES CELLULES D'UN CUIVRE QUI CONDUISENT, ligne par ligne, au pas et à
   l'origine d'une grille. PAR COUVERTURE et non par centre : une cellule
   compte dès que le cuivre en couvre une part, lue sur deux lignes par
   rangée (au quart et aux trois quarts). Un plan criblé d'antipads (VDDIO de
   P01x291) ne garde entre eux que des voiles plus fins qu'une cellule, et la
   lecture par centre les effaçait : le réseau se coupait en morceaux là où le
   cuivre est continu. La part couverte voyage avec la cellule quand elle
   n'est pas pleine (`fractions`), pour que la self d'un voile reste celle
   d'un voile.

   PAR SEAUX D'ARÊTES : chaque arête ne coupe que les lignes qu'elle traverse
   — un plan de 50 000 arêtes ne se relit pas à chaque ligne. `C` : {plein,
   vide} en unités des sommets ; `k` mm par unité ; rangées j1..j2, colonnes
   i1..i2. Rend {lignes: [[j, [i1, i2, …]]], fractions: [[j, i, part], …]}. */
function simLignesCuivre(C, pas, x0, y0, j1, j2, i1, i2, k){
  const nR = 2 * (j2 - j1 + 1);                           // deux lignes par rangée
  const yDe = r => y0 + (Math.floor(r / 2) + j1 + (r % 2 ? 0.75 : 0.25)) * pas;
  const seaux = (groupes) => {
    const rows = Array.from({length: nR}, () => new Map());
    groupes.forEach((anneaux, gi) => {
      for(const p of anneaux){
        const n = p.length / 2;
        for(let a = 0, b = n - 1; a < n; b = a++){
          const xa = p[2*a] * k, ya = p[2*a+1] * k, xb = p[2*b] * k, yb = p[2*b+1] * k;
          if(ya === yb) continue;
          const lo = Math.min(ya, yb), hi = Math.max(ya, yb);
          const r1 = Math.max(0, Math.floor(((lo - y0) / pas - j1) * 2 - 0.5));
          const r2 = Math.min(nR - 1, Math.ceil(((hi - y0) / pas - j1) * 2));
          for(let r = r1; r <= r2; r++){
            const y = yDe(r);
            if((ya > y) === (yb > y)) continue;
            const m = rows[r];
            if(!m.has(gi)) m.set(gi, []);
            m.get(gi).push(xa + (y - ya) * (xb - xa) / (yb - ya));
          }
        }
      }
    });
    return rows.map(m => {
      const tous = [];
      for(const xs of m.values()){
        xs.sort((u, v) => u - v);
        for(let t = 0; t + 1 < xs.length; t += 2) tous.push([xs[t], xs[t + 1]]);
      }
      tous.sort((u, v) => u[0] - v[0]);
      const out = [];
      for(const sg of tous){
        const d = out[out.length - 1];
        if(d && sg[0] <= d[1]) d[1] = Math.max(d[1], sg[1]); else out.push(sg.slice());
      }
      return out;
    });
  };
  const pleins = seaux(C.plein), vides = (C.vide && C.vide.length) ? seaux(C.vide) : null;
  const lignes = [], fractions = [];
  for(let jr = 0; jr < nR / 2; jr++){
    const couv = new Map();                                // cellule → longueur couverte
    for(const r of [2 * jr, 2 * jr + 1]){
      const sp = vides ? simSpansMoins(pleins[r], vides[r]) : pleins[r];
      for(const [a, b] of sp){
        const ia = Math.max(i1, Math.floor((a - x0) / pas)), ib = Math.min(i2, Math.ceil((b - x0) / pas) - 1);
        for(let i = ia; i <= ib; i++){
          const l = Math.min(b, x0 + (i + 1) * pas) - Math.max(a, x0 + i * pas);
          if(l > 0) couv.set(i, (couv.get(i) || 0) + l);
        }
      }
    }
    if(!couv.size) continue;
    const is = [...couv.keys()].sort((u, v) => u - v), cel = [], j = jr + j1;
    for(const i of is){
      const part = couv.get(i) / (2 * pas);
      if(part < 0.95) fractions.push([j, i, Math.round(part * 100) / 100]);
      if(cel.length && cel[cel.length - 1] === i) cel[cel.length - 1] = i + 1;
      else cel.push(i, i + 1);
    }
    lignes.push([j, cel]);
  }
  return {lignes: lignes, fractions: fractions};
}

/* LE RÉSEAU DES DEUX NETS QUI RELIE LES ÎLOTS D'UNE CAVITÉ. Un îlot du
   recouvrement porte les deux mêmes nets que la cavité principale, et chacun
   la rejoint par son cuivre — versements, pistes, perçages — sur toutes les
   couches. On en envoie la description, au pas et à l'origine de la grille :
   pour chaque net, ses cellules de cuivre couche par couche (en lignes, comme
   la grille), ses pistes (largeur et bouts, en mm) et ses perçages (couches
   desservies). Le serveur en résout la self équivalente, chemins parallèles
   compris (`ligne_mom._liens_par_reseau`) — un plus court chemin traitait un
   plan comme une piste d'une cellule de large.

   `o` : {grille, k (mm par unité des sommets), plans: [cuA, cuB], nets:
   [nA, nB], nCouches, marge (mm), cuivre(cu, net) → {plein, vide} en unités
   des sommets, pistes(cu, net) → [{w (mm), p: [x, y, …] en unités des
   sommets}], vias(net) → [{x, y (mm), couches: [cu…]}], h(cu) → mm de la
   couche au plan le plus proche, ep(cuA, cuB) → mm}. Rend null quand la
   grille n'a pas d'îlot. */
function simReseauNets(o){
  const g = o.grille, pas = g.pas, k = o.k || 1;
  // des îlots ? (sinon rien à relier)
  const cle = (i, j) => i + "," + j, vu = new Set(), cellules = new Set();
  for(const [j, c] of g.lignes) for(let t = 0; t < c.length; t += 2)
    for(let i = c[t]; i < c[t + 1]; i++) cellules.add(cle(i, j));
  let composantes = 0;
  for(const s of cellules){
    if(vu.has(s)) continue;
    if(++composantes > 1) break;
    const pile = [s]; vu.add(s);
    while(pile.length){
      const [i, j] = pile.pop().split(",").map(Number);
      for(const v of [cle(i + 1, j), cle(i - 1, j), cle(i, j + 1), cle(i, j - 1)])
        if(cellules.has(v) && !vu.has(v)){ vu.add(v); pile.push(v); }
    }
  }
  if(composantes < 2) return null;
  let i1 = Infinity, i2 = -Infinity, j1 = Infinity, j2 = -Infinity;
  for(const [j, c] of g.lignes){ j1 = Math.min(j1, j); j2 = Math.max(j2, j);
    i1 = Math.min(i1, c[0]); i2 = Math.max(i2, c[c.length - 1]); }
  const m = Math.ceil((o.marge || 15) / pas);
  i1 -= m; i2 += m; j1 -= m; j2 += m;
  const xmin = g.x0 + i1 * pas, xmax = g.x0 + (i2 + 1) * pas;
  const ymin = g.y0 + j1 * pas, ymax = g.y0 + (j2 + 1) * pas;
  const dans = (x, y) => x >= xmin && x <= xmax && y >= ymin && y <= ymax;
  const r3 = v => Math.round(v * 1000) / 1000;
  const nets = o.nets.map((net, q) => {
    const couches = [];
    for(let cu = 0; cu < o.nCouches; cu++){
      const C = o.cuivre(cu, net);
      if(!C || !C.plein.length) continue;
      const lc = simLignesCuivre(C, pas, g.x0, g.y0, j1, j2, i1, i2, k);
      if(lc.lignes.length) couches.push({cu: cu, h: r3(o.h(cu)), lignes: lc.lignes,
                                         fractions: lc.fractions});
    }
    const pistes = [];
    for(let cu = 0; cu < o.nCouches; cu++)
      for(const p of o.pistes(cu, net) || [])
        for(let t = 0; t + 3 < p.p.length; t += 2){
          const xa = p.p[t] * k, ya = p.p[t + 1] * k, xb = p.p[t + 2] * k, yb = p.p[t + 3] * k;
          if(dans(xa, ya) || dans(xb, yb)) pistes.push([cu, r3(p.w), r3(xa), r3(ya), r3(xb), r3(yb)]);
        }
    const vias = (o.vias(net) || []).filter(v => dans(v.x, v.y) && v.couches.length > 1)
      .map(v => [r3(v.x), r3(v.y), v.couches]);
    return {plan: o.plans[q], couches: couches, pistes: pistes, vias: vias};
  });
  const ep = [];
  for(let cu = 0; cu + 1 < o.nCouches; cu++) ep.push(r3(o.ep(cu, cu + 1)));
  return {i1: i1, i2: i2, j1: j1, j2: j2, ep: ep, nets: nets};
}

/* LE RECOUVREMENT MAILLÉ, pour la cavité sur sa forme réelle : les mêmes
   lignes que `simAireCommune`, au pas `pas`, chaque cellule carrée gardée si
   son centre tombe dans le cuivre commun. Rend {pas, x0, y0, lignes:
   [[j, [i1, i2, i3, i4, …]]]} — des plages de cellules [i1, i2) par ligne,
   dans l'unité des sommets — ou null quand rien ne se recouvre. Le serveur en
   tire les modes propres (`ligne_mom.cavite_grille`). */
function simGrilleCommune(A, B, pas){
  const boite = C => {
    let y1 = Infinity, y2 = -Infinity;
    for(const g of C.plein) for(const p of g)
      for(let i = 1; i < p.length; i += 2){ if(p[i] < y1) y1 = p[i]; if(p[i] > y2) y2 = p[i]; }
    return [y1, y2];
  };
  const [a1, a2] = boite(A), [b1, b2] = boite(B);
  const y0 = Math.max(a1, b1), rangs = [];
  let x0 = Infinity;
  for(let j = 0, y = y0 + pas / 2; y < Math.min(a2, b2); j++, y += pas){
    const sa = simSpansMoins(simSpansLigne(A.plein, y), simSpansLigne(A.vide || [], y));
    const sb = simSpansMoins(simSpansLigne(B.plein, y), simSpansLigne(B.vide || [], y));
    const inter = [];
    for(let i = 0, k = 0; i < sa.length && k < sb.length;){
      const g = Math.max(sa[i][0], sb[k][0]), d = Math.min(sa[i][1], sb[k][1]);
      if(d > g){ inter.push([g, d]); if(g < x0) x0 = g; }
      if(sa[i][1] < sb[k][1]) i++; else k++;
    }
    if(inter.length) rangs.push([j, inter]);
  }
  if(!rangs.length) return null;
  x0 = Math.floor(x0 / pas) * pas;
  const lignes = [];
  for(const [j, inter] of rangs){
    const cel = [];
    for(const [g, d] of inter){
      const i1 = Math.ceil((g - x0) / pas - 0.5), i2 = Math.floor((d - x0) / pas - 0.5) + 1;
      if(i2 <= i1) continue;
      if(cel.length && cel[cel.length - 1] >= i1) cel[cel.length - 1] = Math.max(cel[cel.length - 1], i2);
      else cel.push(i1, i2);
    }
    if(cel.length) lignes.push([j, cel]);
  }
  return lignes.length ? {pas: pas, x0: x0, y0: y0, lignes: lignes} : null;
}

/* Les intervalles [x1, x2] couverts à l'ordonnée y : parité par groupe (ses
   trous l'évident), puis réunion des groupes, triés. */
function simSpansLigne(groupes, y){
  const tous = [];
  for(const anneaux of groupes){
    const xs = [];
    for(const p of anneaux){
      const n = p.length / 2;
      for(let i = 0, j = n - 1; i < n; j = i++){
        const yi = p[2*i+1], yj = p[2*j+1];
        if((yi > y) !== (yj > y))
          xs.push(p[2*i] + (y - yi) * (p[2*j] - p[2*i]) / (yj - yi));
      }
    }
    xs.sort((u, v) => u - v);
    for(let i = 0; i + 1 < xs.length; i += 2) tous.push([xs[i], xs[i+1]]);
  }
  tous.sort((u, v) => u[0] - v[0]);
  const out = [];
  for(const s of tous){
    const der = out[out.length - 1];
    if(der && s[0] <= der[1]) der[1] = Math.max(der[1], s[1]);
    else out.push(s.slice());
  }
  return out;
}

/* TOUS LES PONTS DE LA CARTE entre deux plans de nets `nA` et `nB` (des Set),
   pour la cavité modale : chacun devient un port à sa position, il n'y a plus
   de rayon. `comps` : [{ref, x, y, val, nets:[n1, n2]}], deux bornes, en mm.

   · DIRECTS : tout composant à deux bornes qui joint les deux nets (la même
     règle que la recherche dans le rayon) ;
   · INDIRECTS : une résistance de 1 Ω au plus (0 Ω, strap) d'un des deux nets
     vers un RELAIS, puis les condensateurs du relais vers l'autre net — et,
     de relais en relais (`suivants`, trois étages au plus), ceux des rails
     plus loin. Sur P01x291 c'est le seul chemin : VDDIO → R211 (0R0) → VDD
     (100 pF) → R229 (0R0) → Vout et ses découplages.
   LES PARASITES SONT CEUX DE LA PI : base Murata par modèle ou référence
   fabricant, puis valeurs par boîtier et par valeur (`simPDNParasitesCapa`),
   plus le montage selon le boîtier et la hauteur de la face du composant au
   plan de la cavité (`simPDNInductanceMontage`). `h` : {haut, bas} en mm,
   absent quand l'empilage ne la donne pas. Les composants portent en plus
   {pkg, mpn, partName, bas} quand l'outil les connaît.
   ponytail: ni ferrite ni régulateur suivis (un chemin ignoré rend la
   traversée plus chère, jamais moins). */
function simPontsCarte(comps, nA, nB, h){
  const montage = c => simPDNInductanceMontage(c.pkg, h ? (c.bas ? h.bas : h.haut) : undefined);
  const parasites = (c, o) => {
    const p = simPDNParasitesCapa({ref: c.ref, val: c.val, pkg: c.pkg, mpn: c.mpn,
                                   partName: c.partName});
    o.esl_nH = Math.round((p.esl + montage(c)) * 1e12) / 1e3;
    o.esr_ohm = p.esr;
    o.parasites = p.prov;
    return o;
  };
  const directs = [], res = [], caps = [];
  for(const c of comps){
    const [p, q] = c.nets;
    if(!p || !q || p === q) continue;
    const a = nA.has(p) || nA.has(q), b = nB.has(p) || nB.has(q);
    /* une résistance ou une self ne joint pas deux plans en HF (sauf la
       résistance de liaison ≤ 1 Ω, traitée plus bas) ; leur valeur n'est pas
       une capacité */
    const rl = /^(R|L|FB)/i.test(c.ref || "");
    const f = rl ? 0 : simValeurFarads(c.val);
    if(a && b && rl && !(/^R/i.test(c.ref || "") && simOhms(c.val) <= 1)) continue;
    if(a && b){
      const o = {x: c.x, y: c.y, repere: c.ref || ""};
      if(f) o.capacite_F = f;
      directs.push(f ? parasites(c, o) : o);
    }else if(/^R/i.test(c.ref || "") && simOhms(c.val) <= 1) res.push(c);
    else if(f) caps.push(c);
  }
  const vers = (net, face) => caps
    .filter(c => c.nets.includes(net) && (face.has(c.nets[0]) || face.has(c.nets[1])))
    .map(c => parasites(c, {x: c.x, y: c.y, repere: c.ref || "",
                             capacite_F: simValeurFarads(c.val)}));
  const descendre = (net, face, vus, etage) => {
    const out = [];
    if(etage > 3) return out;
    for(const r of res){
      if(!r.nets.includes(net)) continue;
      const autre = r.nets[0] === net ? r.nets[1] : r.nets[0];
      if(vus.has(autre)) continue;
      const o = {x: r.x, y: r.y, repere: r.ref || "", relais: autre, r_ohm: simOhms(r.val),
                 esl_nH: Math.round((simPDNParasitesDefaut(r.pkg, 0).esl + montage(r)) * 1e12) / 1e3,
                 caps: vers(autre, face),
                 suivants: descendre(autre, face, new Set([...vus, autre]), etage + 1)};
      if(o.caps.length || o.suivants.length) out.push(o);
    }
    return out;
  };
  const vus = new Set([...nA, ...nB]), indirects = [];
  nA.forEach(n => indirects.push(...descendre(n, nB, vus, 1)));
  nB.forEach(n => indirects.push(...descendre(n, nA, vus, 1)));
  return {directs: directs, indirects: indirects};
}

/* Une valeur de résistance en ohms : « 0R0 », « 4R7 », « 1k5 », « 10m »,
   « 0 », « 0Ω » ; Infinity quand elle ne se lit pas. */
function simOhms(txt){
  const s = String(txt == null ? "" : txt).trim().replace(",", ".")
              .replace(/\s*(Ω|ohms?)$/i, "");
  const mult = {R: 1, r: 1, "": 1, k: 1e3, K: 1e3, M: 1e6, m: 1e-3};
  let m = s.match(/^(\d*)([RrkKMm])(\d+)$/);
  if(m) return parseFloat((m[1] || "0") + "." + m[3]) * mult[m[2]];
  m = s.match(/^(\d+(?:\.\d+)?)\s*([RrkKMm]?)$/);
  return m ? parseFloat(m[1]) * mult[m[2]] : Infinity;
}

/* `a` privé de `b`, deux listes triées d'intervalles disjoints. */
function simSpansMoins(a, b){
  if(!b.length) return a;
  const out = [];
  for(const [x1, x2] of a){
    let g = x1;
    for(const [c1, c2] of b){
      if(c2 <= g || c1 >= x2) continue;
      if(c1 > g) out.push([g, c1]);
      g = Math.max(g, c2);
    }
    if(g < x2) out.push([g, x2]);
  }
  return out;
}

/* Découpe une piste de longueur `total` (mm) en plages d'écart constant.

   `mesure(u, i)` rend {g, d} — les deux écarts, en millimètres, à la fraction
   `u` du parcours. L'appelant y fait ce qu'il veut d'autre : relever le cuivre
   voisin, compter les côtés qui portent de la masse. Ce n'est pas le problème
   d'ici.

   Rend {plages, pas, n} : `plages` porte {u1, u2, longueur, g, d, nus}, l'écart
   retenu d'une plage étant le point le plus SERRÉ qu'elle contient. Le minimum
   reste le choix prudent — mais sur une plage homogène il ne s'écarte plus de
   la moyenne que de dix pour cent, alors qu'un minimum pris sur la piste
   entière pouvait en être à un facteur dix.

   `nus`, que `mesure` peut rendre : les couches coulées qui n'ont PAS de cuivre
   sous ce point. Un plan qui s'arrête change la section, il découpe donc aussi. */
/* Un manque plus court que SIM_SANS_PLAN_MIN ne compte pas, sauf s'il couvre
   la piste entière. */
function simOublierFentes(ech,pas){
  for(const c of new Set(ech.flatMap(e=>e.nus||[])))
    for(let i=0;i<ech.length;i++){
      let j=i;
      while(j<ech.length&&(ech[j].nus||[]).includes(c))j++;
      if(j>i&&j-i<ech.length&&(j-i)*pas<SIM_SANS_PLAN_MIN)
        for(let k=i;k<j;k++)ech[k].nus=ech[k].nus.filter(x=>x!==c);
      i=j;
    }
}
function simPlagesDe(total,mesure){
  if(!(total>0))return {plages:[], pas:0, n:0};
  const n=Math.max(1,Math.min(SIM_ECH_MAX,Math.ceil(total/SIM_PAS)));
  const pas=total/n;
  const plages=[], ech=[];
  /* `w`, facultatif : la largeur du conducteur quand elle n'est pas celle de
     la piste — un plan du même net qui l'élargit. Zéro veut dire « la piste ».
     Elle découpe comme un écart, et la plage en garde la moyenne. */
  for(let i=0;i<n;i++)ech.push(mesure((i+0.5)/n,i)||{g:0,d:0});
  simOublierFentes(ech,pas);
  for(let i=0;i<n;i++){
    const e=ech[i];
    const w=e.w||0, nus=e.nus||[];
    const p=plages[plages.length-1];
    /* Au PREMIER écart de la plage, pas à son minimum : celui-ci glisse avec
       un écart qui se resserre, et la plage avalait alors tout le biseau. */
    if(p&&simMemeEcart(p.g0,e.g)&&simMemeEcart(p.d0,e.d)&&
       p.nus.join()===nus.join()&&simMemeEcart(p.ws/(p.i2-p.i1+1),w)){
      p.i2=i; p.ws+=w;
      if(e.g>0)p.g=(p.g>0)?Math.min(p.g,e.g):e.g;
      if(e.d>0)p.d=(p.d>0)?Math.min(p.d,e.d):e.d;
    }else plages.push({i1:i, i2:i, g:e.g||0, d:e.d||0, g0:e.g||0, d0:e.d||0, ws:w, nus:nus});
  }

  /* Les plages trop courtes rejoignent leur voisine la plus longue. On
     recommence tant qu'il en reste : absorber une plage courte peut en laisser
     une autre courte à côté. Une piste entière plus courte que le seuil garde
     sa plage unique — elle n'a pas de voisine, et ne pas la calculer du tout
     serait pire que de la calculer telle quelle. */
  let encore=true;
  while(encore&&plages.length>1){
    encore=false;
    for(let i=0;i<plages.length;i++){
      const p=plages[i];
      if((p.i2-p.i1+1)*pas>=SIM_PLAGE_MIN)continue;
      const a=plages[i-1], b=plages[i+1];
      const cible=(!a)?b:((!b)?a:((a.i2-a.i1)>=(b.i2-b.i1)?a:b));
      const wm=cible.ws/(cible.i2-cible.i1+1);   // elle garde SA largeur
      cible.i1=Math.min(cible.i1,p.i1);
      cible.i2=Math.max(cible.i2,p.i2);
      cible.ws=wm*(cible.i2-cible.i1+1);
      plages.splice(i,1);
      encore=true;
      break;
    }
  }

  return {
    n:n, pas:pas,
    plages:plages.map(function(p){
      return {u1:p.i1/n, u2:(p.i2+1)/n,
              longueur:(p.i2-p.i1+1)*pas, g:p.g, d:p.d, nus:p.nus,
              w:Math.round(p.ws/(p.i2-p.i1+1)*1000)/1000};
    })
  };
}

/* Les plages d'une piste ramenées au morceau [ua, ub] de son parcours — celui
   qu'une jonction en T a coupé. */
function simBornerPlages(plages,ua,ub){
  return plages.filter(p=>Math.min(p.u2,ub)-Math.max(p.u1,ua)>1e-9)
    .map(p=>Object.assign({},p,{u1:Math.max(p.u1,ua), u2:Math.min(p.u2,ub)}));
}

/* ==========================================================================
   LA COUTURE DE VIAS
   --------------------------------------------------------------------------
   CE QUI FAIT QU'UN PLAN COPLANAIRE EST VRAIMENT DE LA MASSE. Le calcul de
   section tient le cuivre latéral à zéro volt — c'est sa condition aux
   limites, et c'est ce que « plan de masse » veut dire. Sur une carte, ce
   cuivre ne l'est qu'autant que des vias le ramènent au plan de référence
   d'en face. Sans couture, il flotte : à partir d'une certaine fréquence il
   résonne, cesse d'être une masse, et l'impédance calculée ne décrit plus rien.

   ON NE LE MODÉLISE PAS — il faudrait l'onde complète, et le moteur 2,5D
   pleine onde (`mom_solver/`) a été retiré du dépôt le 2026-09-16 (commit
   ab691cb) : rien ici ne résout la couture. On le CONTRÔLE :
   l'outil mesure
   l'espacement le plus grand entre deux coutures consécutives le long de la
   piste, et on le compare à la longueur d'onde dans le stratifié en haut de la
   bande analysée. C'est là que le risque est le plus fort, pas à f₀.

   λ/20 est l'usage pour une couture qui tient, λ/10 la limite au-delà de
   laquelle on ne peut plus dire que le cuivre latéral est de la masse. Les deux
   chiffres sont des règles de l'art, pas des théorèmes : le verdict dit
   « vérifiez », il ne dit pas « faux ».
   ========================================================================== */
function simCouture(res){
  const c=SIM.couture;
  if(!c)return "";
  /* La permittivité effective la plus forte de la sélection : c'est elle qui
     raccourcit le plus la longueur d'onde, donc celle qui juge. */
  let eps=1;
  for(const s of res.segments)if(s.eps_eff>eps)eps=s.eps_eff;
  const f=SIM.saisie.f2;                       // le haut de la bande analysée
  const lambda=299792458/(f*Math.sqrt(eps))*1e3;   // en mm
  const l10=lambda/10, l20=lambda/20;
  const ou=" (λ/10 = "+simNb(l10,2)+" mm à "+simFreq(f)+", ε_eff "+
           simNb(eps,2)+")";

  if(!c.n)
    return '<p class="simNote">· <b>Aucun via de masse</b> dans le couloir de '+
      simNb(c.couloir,2)+" mm qui borde la piste. Le cuivre latéral est "+
      "compté comme plan de retour par le calcul, mais rien ne le ramène au "+
      "plan d'en face : à cette fréquence il peut résonner au lieu de servir "+
      "de masse, et Z₀ ne décrirait alors plus la ligne"+ou+".</p>";

  const e=c.ecartMax;
  const verdict=e<=l20
    ? "<b>couture serrée</b> : le cuivre latéral se comporte en masse, "+
      "l'hypothèse coplanaire tient"
    : (e<=l10
        ? "<b>couture limite</b> : entre λ/20 et λ/10. Le cuivre latéral tient "+
          "encore lieu de masse, mais la marge est mince — resserrez si la "+
          "bande doit monter"
        : "<b>couture trop lâche</b> : au-delà de λ/10, le cuivre latéral peut "+
          "résonner et cesser d'être une masse. L'impédance calculée le suppose "+
          "pourtant à zéro volt");
  return '<p class="simNote">· Couture de vias : '+c.n+" via(s) de masse dans "+
    "le couloir de "+simNb(c.couloir,2)+" mm, espacement maximal "+
    simNb(e,2)+" mm — "+verdict+ou+".</p>";
}

/* ==========================================================================
   LE CUIVRE VOISIN QUI N'EST PAS DE LA MASSE
   --------------------------------------------------------------------------
   Ce que le filtre des nets de référence a écarté, et qu'il ne faut surtout
   pas jeter en silence. Un îlot d'un autre signal à deux dixièmes de
   millimètre n'est pas un plan de retour — il n'entre donc pas dans Z₀ — mais
   il est un COUPLAGE, et le modèle de ligne ne le voit pas. L'écarter du calcul
   sans le dire remplacerait une erreur par un silence.
   ========================================================================== */
function simVoisins(){
  const v=SIM.voisins;
  if(!v||!v.length)return "";
  const l=v.slice(0,4).map(o=>esc(o.net)+" à "+simNb(o.ecart,3)+" mm sur "+
                             simNb(o.longueur,2)+" mm");
  return '<p class="simNote">· Du cuivre <b>qui n\'est pas de la masse</b> '+
    "longe la piste sur sa propre couche : "+l.join(", ")+
    (v.length>4?", et "+(v.length-4)+" autre(s)":"")+
    ". Il n'entre PAS dans Z₀ — ce n'est pas un plan de retour —, mais c'est "+
    "un couplage, et le modèle de ligne ne le voit pas. Si l'un de ces nets "+
    "est en réalité de la masse, ajoutez-le à « Masse » ci-dessus.</p>";
}

/* ==========================================================================
   Les ports, écrits noir sur blanc
   --------------------------------------------------------------------------
   PERSONNE NE LES PLACE, ET C'EST VOULU. Le modèle est une chaîne de lignes
   uniformes : elle a exactement deux bouts, et il n'y a donc rien à choisir.
   Le port 1 est le DÉPART du premier tronçon envoyé, le port 2 l'ARRIVÉE du
   dernier ; tous deux sont ramenés à l'impédance du champ « Réf. ».

   Ce que cela veut dire, et qu'il vaut mieux lire que deviner :
     · ils sont IDÉAUX — pas de pastille, pas de via, pas de connecteur, pas
       de longueur d'accès à retrancher. S₁₁ est la réflexion du cuivre nu ;
     · leur ORDRE suit celui d'envoi des tronçons, qui n'est pas forcément le
       sens de parcours électrique. Sur une chaîne c'est sans conséquence pour
       S₂₁ ; pour S₁₁ contre S₂₂, cela dit lequel est « l'entrée ».

   ON LES NOMME QUAND L'OUTIL SAIT CE QU'IL Y A LÀ. « Port 1 sur la pastille
   J1.1 » se vérifie d'un coup d'œil ; « (12,40 ; 8,15) » oblige à aller
   regarder, et c'est justement la vérification qu'on saute. Les coordonnées
   restent — elles départagent deux pastilles du même repère —, mais elles ne
   sont plus la seule chose écrite. L'adaptateur répond par `bout()` ; celui
   qui ne sait pas répondre rend une chaîne vide, et on retombe sur les
   coordonnées seules. */
function simPorts(res){
  const objs=(SIM.doc&&SIM.doc.geometry&&SIM.doc.geometry.objects)||[];
  const zr=res.impedance_reference||SIM.saisie.z0, z2=res.impedance_port2||zr;
  const ou=function(p,obj){
    if(!(p&&p.length>=2))return "";
    const xy=" ("+simNb(p[0],2)+" ; "+simNb(p[1],2)+")";
    const nom=(SIM_ED&&typeof SIM_ED.bout==="function")
      ? (SIM_ED.bout(p,obj)||"") : "";
    return (nom?", sur "+nom:"")+xy;
  };
  const pre=objs.length?objs[0]:null;
  const der=objs.length?objs[objs.length-1]:null;
  const a=pre?ou(pre.start,pre):"";
  const b=der?ou(der.end,der):"";
  /* NOMMER LA PASTILLE ET DIRE QU'ELLE N'EST PAS MODÉLISÉE n'est pas une
     contradiction, c'est le point entier : le port est posé LÀ où elle est,
     et son cuivre à elle ne compte pas. Sans les deux phrases côte à côte, on
     lit S₁₁ comme s'il comprenait la pastille. */
  return '<p class="simNote">· Ports déduits, non placés : <b>1</b> au départ '+
    "du premier tronçon"+esc(a)+", <b>2</b> à l'arrivée du dernier"+
    esc(b)+(z2!==zr?", le premier sur "+simNb(zr,0)+" Ω, le second sur "+simNb(z2,0)
      :", tous deux sur "+simNb(zr,0))+" Ω. Le modèle est une chaîne : "+
    "elle a exactement deux bouts, il n'y a donc rien à placer. Ils sont "+
    "idéaux — le port est posé là, mais ni la pastille, ni le via, ni le "+
    "connecteur, ni la longueur d'accès n'entrent dans le modèle : S₁₁ est la "+
    "réflexion du cuivre nu, et il est nécessairement meilleur qu'une mesure "+
    "au VNA.</p>"+
    '<p class="simNote">· Un plan déclaré est supposé continu sous la piste : '+
    "ses fentes et ses découpes ne changent pas Z₀ ici. L'onglet Crosstalk, "+
    "lui, les cherche.</p>";
}

/* Fiche d'adaptation et composants schéma pour la ligne sous Impédance */
function simFicheSchemaAdaptation(res){
  if(!(SIM_ED&&typeof SIM_ED.schemaInfosNet==="function"))return "";
  const netNom=(res&&res.net)||SIM.portee||"";
  const info=SIM_ED.schemaInfosNet(netNom);
  if(!info||(!info.composants.length&&info.rTerm==null))return "";
  
  let h='<div class="simCardSchema">';
  h+='<span class="simBadgeSchema">⚡ Schéma & Adaptation</span>';
  if(info.composants.length){
    h+='<span class="simSchemaComps">Composants : <b>'+info.composants.map(esc).join(" → ")+'</b></span>';
  }
  const z0=(res&&res.ligne&&res.ligne.z0_moyen)||50;
  if(info.rTerm!=null){
    const rDrv=20;
    const rs=rDrv+info.rTerm;
    const gamma=(rs-z0)/(rs+z0);
    const gAbs=Math.abs(gamma);
    const evalTxt=gAbs<=0.1?"Excellente adaptation série (|Γ| ≤ 0,10)"
                 :(gAbs<=0.25?"Bonne adaptation série (|Γ| ≤ 0,25)":"Adaptation modérée");
    h+='<div class="simSchemaRterm">'+
       'Terminaison série détectée : <b>'+esc(info.rTermRef||"R")+' = '+simNb(info.rTerm,1)+' Ω</b>'+
       (info.rTermComp&&info.rTermComp.mpn?' ('+esc(info.rTermComp.mpn)+')':'')+'. '+
       'Source équivalente R<sub>s</sub> ≈ '+simNb(rs,1)+' Ω (émetteur supposé à 20 Ω, à vérifier dans son modèle IBIS, + R<sub>série</sub>), '+
       'Z₀ ligne ≈ '+simNb(z0,1)+' Ω → réflexion source <b>Γ ≈ '+(gamma>=0?"+":"")+simNb(gamma,2)+'</b> ('+evalTxt+').'+
       '</div>';
  }else if(res&&res.ligne&&res.ligne.retard>300e-12){
    h+='<div class="simSchemaRterm simSchemaConseil">'+
       'Ligne longue (retard '+simRetard(res.ligne.retard)+') sans résistance série détectée : '+
       'une résistance d\'amortissement série (~'+Math.max(10,Math.round(z0-20))+' Ω) près du driver amortirait les réflexions.'+
       '</div>';
  }
  h+='</div>';
  return h;
}

/* Le nom de la section. « Microruban couvert » n'est pas une coquetterie : une
   piste interne qui n'a de plan que d'un côté a du stratifié au-dessus d'elle
   et pas de l'air, ce qui la sépare d'une piste de couche extérieure par une
   dizaine de pour cent d'impédance. Les deux portent le même mot dans les
   normes ; les distinguer ici évite de croire à une erreur en comparant deux
   lignes du tableau. */
function simTopo(s){
  if(s.topo==="2.5d_pleine_onde"||s.topo==="2.5d_mom"||s.topo==="2.5d")return "2.5D MoM";
  const base=simTopoNom(s);
  if(!base)return "—";
  /* « Coplanaire » n'est pas un détail de vocabulaire : c'est ce qui sépare
     57 Ω de 50 Ω sur la même piste. Le tableau doit le dire, avec l'écart
     mesuré, sans quoi on ne sait pas quel calcul on lit.

     ET AVEC LE NOMBRE DE CÔTÉS. Une masse d'un seul côté ne fait pas la moitié
     de l'effet, elle en fait les deux tiers environ — mais surtout, écrire
     « coplanaire (0,20 mm) » pour une piste qui longe une découpe laisse croire
     à un écart des deux côtés, et c'est exactement l'hypothèse qu'on vient de
     lever. Un seul côté se nomme donc, et les deux écarts s'écrivent quand ils
     diffèrent. */
  if(!s.coplanaire)return base;
  if(s.cotes===1)
    return base+" coplanaire, un seul côté ("+simNb(s.ecart,3)+" mm)";
  const g=s.ecart_g, d=s.ecart_d;
  if(g>0&&d>0&&Math.abs(g-d)>0.001*Math.max(g,d)+1e-6)
    return base+" coplanaire ("+simNb(Math.min(g,d),3)+" / "+
           simNb(Math.max(g,d),3)+" mm)";
  return base+" coplanaire ("+simNb(s.ecart,3)+" mm)";
}

/* Ce que la masse coplanaire a fait au résultat, et d'où vient l'écart mesuré.
   Deux outils, deux provenances, et il faut pouvoir les distinguer : l'éditeur
   PCB CONNAÎT son isolation — c'est elle qui creuse le plan —, la visionneuse
   la MESURE sur le cuivre livré. */
/* ==========================================================================
   CE QUI A ÉTÉ CASCADÉ ENTRE LES TRONÇONS
   --------------------------------------------------------------------------
   POURQUOI CETTE SECTION EXISTE. Le serveur calcule les coudes et les vias,
   il les insère dans la cascade ABCD, et donc la courbe S les porte — mais
   RIEN ne le disait. `res.discontinuites` arrivait dans le résultat et n'était
   lu nulle part. Devant un |S₂₁| qui plonge, personne ne pouvait savoir si un
   via y était compté ni ce qu'il pesait ; et devant une liaison qui change de
   couche, personne ne pouvait vérifier que le via avait seulement été VU.

   CE QUE LA COLONNE « PHASE » VEUT DIRE, ET POURQUOI ELLE EST LÀ. Une
   inductance en nanohenrys ne dit pas si elle compte : 1 nH est négligeable à
   100 MHz et dominant à 10 GHz. La phase que l'élément vaut À LA FRÉQUENCE
   CENTRALE, elle, se lit directement — sous un degré, on peut passer.

   LA PROVENANCE DE CHAQUE COTE VOYAGE AVEC. Les pages n'envoient pas encore le
   perçage ni la pastille : le modèle tourne alors sur des replis, et un
   chiffre supposé affiché comme un chiffre mesuré est pire que pas de chiffre.
   La hauteur, elle, se lit dans l'empilage et n'est plus supposée — c'est
   pourquoi on distingue cote par cote plutôt que de mettre un seul drapeau.
   ========================================================================== */
function simCoteSource(c,cle){
  return (c&&c[cle+"_source"])||"repli";
}

/* ==========================================================================
   OÙ LE COURANT TOURNE — la section « Discontinuités » du moteur 2,5D
   --------------------------------------------------------------------------
   POURQUOI CETTE SECTION EXISTE, ET CE QU'ELLE NE DIT PAS. Le moteur 2D nomme
   chaque discontinuité et la CHIFFRE : « le coude vaut 29 fF et 3,3° de phase,
   le via 65,6 fF et 41 pH de boucle ». Le 2,5D les résout sans modèle — il
   voit d'ailleurs 0,67 dB de perte là où le modèle localisé du 2D n'en voit
   que 0,19 — mais il ne sait pas les isoler : il faudrait résoudre la même
   géométrie SANS chacune d'elles, une résolution de plus par discontinuité.

   CE QU'IL PEUT DIRE POUR RIEN, EN REVANCHE : OÙ, ET DE QUEL GENRE. Sur un
   tronçon droit, le courant va tout droit ; à un coude il vire, à un via il
   descend. La part du courant qui n'est pas dans l'axe du parcours EST, par
   définition, le courant que la géométrie redirige. Mesuré : 0,035 de bruit
   sur une ligne droite, 0,590 à un coude à 90°, et une part verticale de
   0,458 au fût d'un via contre EXACTEMENT zéro sur du cuivre à plat — ce qui
   distingue un coude d'un via sans rien supposer. Voir `_points_chauds` côté
   serveur, qui porte les mesures et les deux fausses pistes écartées avant.

   ELLE NE REMPLACE DONC PAS LE MOTEUR 2D, ET LE DIT À CHAQUE FOIS. « 59 % du
   courant passe en travers au coude de 4,0 mm » est une localisation, pas un
   chiffrage : pour les farads et les henrys, il faut repasser la même
   sélection en 2D. Un utilisateur qui lirait ce tableau comme un bilan de
   discontinuités repartirait en croyant tenir un chiffre qu'il n'a pas.
   ========================================================================== */
function simPointsChauds(res){
  const pc=(res.discontinuites||{}).points_chauds;
  if(!pc)return "";
  const pts=pc.points||[];

  /* LE SILENCE EST UNE RÉPONSE, ET ICI C'EN EST UNE BONNE. Rien au-dessus du
     seuil veut dire que le courant reste dans l'axe du ruban d'un bout à
     l'autre — donc qu'aucun coude et aucun via ne le fait tourner
     franchement. C'est une information, pas une absence. */
  if(!pts.length){
    if(!(pc.longueur_mm>0))return "";
    return '<p class="simNote">· <b>Le courant reste dans l\'axe</b> sur les '+
      simNb(pc.longueur_mm,2)+" mm de la liaison : sa part transverse ne "+
      "dépasse nulle part "+simNb(pc.seuil_perp*100,0)+" % (fond de bruit du "+
      "maillage : "+simNb(pc.fond_de_bruit*100,1)+" %), et sa part verticale "+
      "reste nulle hors des ports. Aucun coude ni via ne le redirige "+
      "franchement. <i>Ce que les discontinuités COÛTENT en farads et en "+
      "henrys se lit avec le moteur 2D, sur la même sélection.</i></p>";
  }

  let h='<p class="simVerdict dedans">Où le courant tourne <span>'+
        pts.length+" endroit"+(pts.length>1?"s":"")+
        " sur "+simNb(pc.longueur_mm,2)+" mm</span></p>";

  h+=simPointsChaudsCourbe(pc);

  h+='<table class="simTab simTabD"><tr><th>À</th><th>Genre</th>'+
     "<th>Cause</th><th>En travers</th><th>Vertical</th><th>Étendue</th></tr>";
  for(const p of pts){
    /* LA CAUSE EST APPARIÉE PAR L'ABSCISSE, avec une tolérance liée à la
       maille. « Non nommée » veut dire qu'aucun coude ni via ne tombe assez
       près : l'entassement vient alors d'autre chose — un bord de zone, une
       jonction de largeur — et on ne devine pas. */
    const cause=p.cause
      ? esc(p.cause)+(p.ecart_repere_mm>0
          ? ' <small>à '+simNb(p.ecart_repere_mm,2)+" mm</small>" : "")
      : '<i class="simFaible">non nommée</i>';
    /* LE VERTICAL EST UN DISCRIMINANT BINAIRE : il vaut exactement zéro sur du
       cuivre à plat. Un tiret plutôt qu'un « 0,000 » — l'un se lit « il n'y en
       a pas », l'autre se lit « c'est petit ». */
    const vert=(p.part_verticale>=pc.seuil_vert)
      ? simNb(p.part_verticale*100,0)+" %"
      : '<span class="simFaible">—</span>';
    h+="<tr><td>"+simNb(p.s_mm,2)+" mm</td>"+
       "<td>"+esc(p.genre)+"</td>"+
       "<td>"+cause+"</td>"+
       "<td>"+simNb(p.part_transverse*100,0)+" %</td>"+
       "<td>"+vert+"</td>"+
       "<td>"+simNb(p.etendue_mm,2)+" mm</td></tr>";
  }
  h+="</table>";

  const pire=pts[0];
  h+='<p class="simNote">· <b>C\'est un OÙ, pas un COMBIEN.</b> Ces '+
     "pourcentages sont la part du courant qui sort de l'axe du parcours : "+
     "« "+simNb(pire.part_transverse*100,0)+" % en travers » veut dire qu'à "+
     "cet endroit-là, "+simNb(pire.part_transverse*100,0)+" % du courant "+
     "traverse le ruban au lieu de le suivre. C'est vérifiable sur la carte "+
     "Jsurf, et cela localise la discontinuité — cela ne la chiffre pas. Pour "+
     "ce qu'elle coûte — capacité, inductance de boucle, phase, chemin de "+
     "retour et couture — repassez la même sélection au moteur 2D, qui la "+
     "modélise élément par élément.</p>";

  h+='<p class="simNote">· Le fond de bruit du maillage est à '+
     simNb(pc.fond_de_bruit*100,1)+" % ; le seuil est à "+
     simNb(pc.seuil_perp*100,0)+" %. Les "+simNb(pc.bords_ecartes_mm,2)+
     " mm de chaque extrémité sont écartés : le fût du port y fait descendre "+
     "le courant vers le plan (part verticale de l'ordre de 50 %), et ce fût "+
     "n'est pas sur la carte — la piste réelle continue au-delà.</p>";

  if(pc.largeur_constante===false)
    h+='<p class="simNote">· La sélection n\'est pas de largeur constante : '+
       "un changement de largeur fait tourner le courant lui aussi, et peut "+
       "donc ressortir ici — ce qui est légitime, c'en est une.</p>";

  h+='<p class="simNote">· Ces endroits sont listés ci-dessus, avec leur '+
     "abscisse.</p>";

  return h;
}

/* Les deux profils le long du parcours, et les seuils qui ont décidé.
   UN SVG ÉCRIT À LA MAIN, comme la courbe des paramètres S et pour la même
   raison : il se redimensionne avec le panneau sans qu'on écoute quoi que ce
   soit. Toute géométrie passe par `simXY` — la virgule décimale française
   dans un attribut SVG coûte le dessin entier, voir son commentaire. */
function simPointsChaudsCourbe(pc){
  const pp=pc.profil_perp||[], pv=pc.profil_vert||[];
  if(pp.length<4)return "";
  const W=520, H=84, mg=4, hb=14;
  const n=pp.length;
  const sp=pc.seuil_perp||0.15;
  const haut=Math.max(sp*1.4, ...pp, ...pv, 0.2);
  const ech=v=>H-hb-mg-Math.max(0,Math.min(1,v/haut))*(H-hb-2*mg);
  const abs=i=>mg+(i+0.5)/n*(W-2*mg);
  const trace=(serie)=>{
    let d="";
    for(let i=0;i<n;i++){
      const v=serie[i];
      if(!isFinite(v))continue;
      d+=(d?"L":"M")+simXY(abs(i))+" "+simXY(ech(v))+" ";
    }
    return d;
  };

  let h='<svg class="simPCCourbe" viewBox="0 0 '+W+" "+H+
        '" preserveAspectRatio="none" role="img">';
  /* Les bords écartés, grisés : on voit ainsi que les courbes y montent sans
     que personne ne les ait comptées — c'est le fût du port. */
  const nb=Math.round((pc.bords_ecartes_mm||0)/Math.max(pc.pas_mm||1,1e-6));
  if(nb>0){
    const lg=nb/n*(W-2*mg);
    h+='<rect x="'+simXY(mg)+'" y="'+simXY(mg)+'" width="'+simXY(lg)+
       '" height="'+simXY(H-hb-2*mg)+'" class="simPCBord"/>';
    h+='<rect x="'+simXY(W-mg-lg)+'" y="'+simXY(mg)+'" width="'+simXY(lg)+
       '" height="'+simXY(H-hb-2*mg)+'" class="simPCBord"/>';
  }
  h+='<line x1="'+simXY(mg)+'" y1="'+simXY(ech(sp))+'" x2="'+simXY(W-mg)+
     '" y2="'+simXY(ech(sp))+'" class="simPCSeuil"/>';
  h+='<path d="'+trace(pv)+'" class="simPCVert"/>';
  h+='<path d="'+trace(pp)+'" class="simPCTrace"/>';
  for(const p of (pc.points||[])){
    const i=Math.min(n-1,Math.max(0,
      Math.round(p.s_mm/Math.max(pc.pas_mm,1e-6)-0.5)));
    h+='<circle cx="'+simXY(abs(i))+'" cy="'+
       simXY(ech(Math.max(p.part_transverse,p.part_verticale)))+
       '" r="2.6" class="simPCPic"/>';
  }
  h+='<text x="'+simXY(mg)+'" y="'+simXY(H-3)+'" class="simPCAxe">0</text>';
  h+='<text x="'+simXY(W-mg)+'" y="'+simXY(H-3)+
     '" class="simPCAxe" text-anchor="end">'+simNb(pc.longueur_mm,1)+
     " mm</text>";
  h+='<text x="'+simXY(W/2)+'" y="'+simXY(H-3)+
     '" class="simPCAxe" text-anchor="middle">'+
     "courant hors de l'axe — en travers, vertical</text>";
  h+="</svg>";
  return h;
}

function simDiscontinuites(res){
  const d=res.discontinuites||{};
  /* EN 2,5D, C'EST UNE AUTRE SECTION. Le tableau ci-dessous chiffre des L et
     des C que ce moteur-là ne produit pas : ses listes `coudes` et
     `transitions` sont vides par construction, et l'ancien code tombait donc
     dans la note « aucune discontinuité entre les tronçons — la liaison est
     une suite de sections droites sur une seule couche », qui est FAUSSE sur
     une liaison à coudes et à vias. Voir `simPointsChauds`. */
  if(d.points_chauds)return simPointsChauds(res);
  /* LES VIAS HORS PARCOURS ENTRENT DANS LA MÊME TABLE, et il le faut : c'est
     là qu'on vient chercher « qu'est-ce que ce via me coûte ». Ils n'entrent
     PAS dans la cascade — ils portent `cascade:false` —, et le tableau le dit
     à la ligne près plutôt que dans une note générale : un chiffre qui n'est
     pas dans la courbe et un chiffre qui y est ne se lisent pas pareil. */
  const seuls=d.vias_hors_chaine||[];
  const coudes=d.coudes||[], vias=(d.transitions||[]).concat(seuls);
  const n=coudes.length+vias.length;

  /* LE SILENCE EST UNE RÉPONSE, MAIS SEULEMENT SI ON LE DIT. Une liaison d'un
     seul tronçon n'a rien entre ses tronçons : inutile d'ouvrir une section.
     Une liaison de plusieurs tronçons sans discontinuité, en revanche, mérite
     la ligne — c'est une information, pas une absence. */
  if(!n){
    if(((res.ligne&&res.ligne.troncons)||0)<2)return "";
    return '<p class="simNote">· Aucune discontinuité entre les tronçons : '+
      "la liaison est une suite de sections droites sur une seule couche, et "+
      "la courbe S ne porte que les lignes.</p>";
  }

  const quoi=[];
  if(coudes.length)quoi.push(coudes.length+" coude"+(coudes.length>1?"s":""));
  if(vias.length)quoi.push(vias.length+" via"+(vias.length>1?"s":""));

  /* LE TITRE NE PEUT PLUS DIRE « CASCADÉES » TOUT COURT dès qu'une partie ne
     l'est pas. Un en-tête qui affirme plus que le contenu est exactement le
     genre de texte qu'on relit six mois plus tard en le croyant. */
  let h='<p class="simVerdict dedans">'+
        (seuls.length&&seuls.length===vias.length&&!coudes.length
          ? "Discontinuités hors parcours"
          : (seuls.length?"Discontinuités":"Discontinuités cascadées"))+
        " <span>"+quoi.join(", ")+"</span></p>";

  h+='<table class="simTab simTabD"><tr><th>Après</th><th>Type</th>'+
     /* PLUS DE COLONNE « RETOUR » ICI. Elle répondait à une autre question que
        celle de ce tableau — qui chiffre ce que la discontinuité COÛTE À LA
        LIAISON —, et une colonne en marge ne remplace pas une fiche. Voir
        l'onglet « Current Return Path ». */
     "<th>Détail</th><th>L</th><th>C</th><th>Phase</th></tr>";

  const lignes=[];
  for(const c of coudes)
    lignes.push({rang:c.troncon, type:"Coude",
                 detail:simNb(c.angle_deg,0)+"°",
                 m:c.modelise||{}, l:"inductance_pH", ul:" pH", dl:0});
  for(const t of vias){
    const c=t.cotes||{};
    const horsChaine=t.cascade===false;
    const cotes=[simNb(c.hauteur_mm,3)+" mm",
                 "⌀"+simNb(c.percage_mm,2),
                 "past. "+simNb(c.pastille_mm,2)];
    if(c.antipad_mm)cotes.push("anti. "+simNb(c.antipad_mm,2));
    /* LE MOIGNON SE LIT SOUS LES COTES DU VIA, parce que c'est une cote du via
       — celle qu'on ne voit pas sur le dessin. Sa RÉSONANCE part avec, et
       c'est elle qui décide : une capacité en femtofarads ne dit pas si le
       moignon est un problème, la fréquence à laquelle il court-circuite la
       liaison, si. */
    const moi=simMoignonTexte(t);
    lignes.push({/* UN VIA HORS PARCOURS N'A PAS DE RANG DE TRONÇON : il ne
                    tombe APRÈS rien. Le tri les met en queue, ce qui est leur
                    place — on lit d'abord la chaîne, puis ce qui n'en est pas. */
                 rang:horsChaine?Infinity:t.troncon,
                 apres:horsChaine?"—":null,
                 type:horsChaine?"Via <small>hors parcours</small>":"Via",
                 detail:esc((t.nom_depart||"?")+" → "+(t.nom_arrivee||"?"))+
                        '<br><small>'+esc(cotes.join(" · "))+"</small>"+moi,
                 m:t.modelise||{}, l:"inductance_nH", ul:" nH", dl:3,
                 cotes:c,
                 /* LA CAPACITÉ AFFICHÉE EST CELLE QUI EST CASCADÉE : celle du
                    via PLUS celle de ses moignons. Montrer la seule capacité
                    du via à côté d'une phase qui compte les deux ferait deux
                    chiffres pour une grandeur. */
                 c:(t.modelise||{}).capacite_totale_fF});
  }
  lignes.sort((a,b)=>a.rang-b.rang);

  for(const L of lignes){
    /* SOUS UN DIXIÈME DE DEGRÉ, L'ÉLÉMENT NE PÈSE RIEN, et le dire évite qu'on
       aille chercher une cause là où il n'y en a pas. */
    const ph=L.m.phase_deg;
    const faible=isFinite(ph)&&Math.abs(ph)<0.1;
    /* UN VIA HORS PARCOURS N'A NI CAPACITÉ NI PHASE À MONTRER : rien de lui
       n'entre dans une matrice ABCD, et afficher un zéro le ferait passer
       pour mesuré. Un tiret dit « pas calculé » ; un zéro dit « négligeable »,
       et ce n'est pas la même chose. */
    const hors=L.apres==="—";
    h+="<tr><td>"+(hors?"—":"tronçon "+L.rang)+"</td>"+
       "<td>"+L.type+"</td>"+
       "<td>"+L.detail+"</td>"+
       "<td>"+simNb(L.m[L.l],L.dl)+L.ul+"</td>"+
       "<td>"+(hors?"—":simNb(L.c==null?L.m.capacite_fF:L.c,2)+" fF")+"</td>"+
       '<td class="'+(faible&&!hors?"z0ok":"")+'">'+
       (hors?"—":simNb(ph,2)+"°")+"</td></tr>";
  }
  h+="</table>";

  /* LES REPLIS, NOMMÉS UN PAR UN. « Cotes supposées » tout court ne dit pas
     LAQUELLE l'est : depuis que la hauteur se lit dans l'empilage, il n'y a
     plus qu'un drapeau à lever pour le perçage et la pastille, et il faut
     qu'on sache que la hauteur, elle, est exacte. */
  /* TROIS PROVENANCES, ET LA PHRASE SUIT. « La page n'envoie pas encore ces
     cotes » était vrai tant qu'il n'y avait que « page » et « repli ». Il ne
     l'est plus : la visionneuse envoie désormais la pastille que le lecteur
     IPC-2581 a fabriquée faute de padstack — « perçage + 0,3 mm » — en la
     déclarant devinée. Le doute est le même, sa cause ne l'est pas, et ce
     qu'il y a à faire non plus : un repli se corrige en enrichissant la page,
     une pastille devinée se corrige en regardant pourquoi le fichier ne
     déclare pas son padstack. */
  const supposees=vias.filter(t=>t.cotes_supposees);
  if(supposees.length){
    const c=supposees[0].cotes||{};
    const repli=[], devine=[];
    for(const [cle,nom,val] of [["percage","perçage",c.percage_mm],
                                ["pastille","pastille",c.pastille_mm]]){
      const s=simCoteSource(c,cle);
      if(s==="page")continue;
      (s==="supposee"?devine:repli).push(nom+" "+simNb(val,2)+" mm");
    }
    h+='<p class="simNote">· '+
       (supposees.length>1?supposees.length+" vias sont chiffrés":
                           "Le via est chiffré")+" avec ";
    const bouts=[];
    if(repli.length)
      bouts.push("des valeurs par défaut du solveur ("+
                 esc(repli.join(", "))+"), que la page n'envoie pas encore");
    if(devine.length)
      bouts.push("des cotes que le lecteur du fichier a devinées ("+
                 esc(devine.join(", "))+") faute de padstack déclaré — "+
                 "ce ne sont pas des cotes du fichier");
    h+=bouts.join(" et ")+
       ". La hauteur, elle, est lue dans l'empilage ("+
       simNb((supposees[0].cotes||{}).hauteur_mm,3)+
       " mm) et n'est pas supposée.</p>";
  }

  if(seuls.length)
    h+='<p class="simNote">· '+
       (seuls.length>1?seuls.length+" vias ne sont PAS dans la cascade":
                       "Ce via n'est PAS dans la cascade")+
       " : la sélection n'est pas un parcours unique — un net qui se ramifie "+
       "n'en a pas —, et il n'y a donc pas d'ordre dans lequel les enchaîner. "+
       "Ce qui est rendu ici ne dépend d'aucun ordre : la hauteur percée, les "+
       "cotes, l'inductance de BOUCLE et le chemin de retour. Ce qui manque, "+
       "et qui en dépendrait : la capacité cascadée, la phase, et la part "+
       "que ce via prend dans la courbe S.</p>";

  /* LES NOTES DU CHEMIN DE RETOUR ONT DÉMÉNAGÉ. Elles répondaient ici à une
     question que cette fiche ne pose pas — « par où revient le courant » — au
     bas d'un tableau qui chiffre ce que la discontinuité coûte à la liaison.
     Elles sont désormais le SUJET de l'onglet « Current Return Path », où
     elles se lisent avec les vias de masse qu'elles commentent. */
  /* CE QUI RESTE ICI : les notes qui parlent du VIA — le moignon et
     l'antipad. Ce sont deux cotes, elles chargent la liaison, elles entrent
     dans la cascade, et ce sont elles qui expliquent la capacité et la phase
     du tableau ci-dessus. Les emporter aurait laissé un chiffre sans sa
     cause. Voir `simViaNotes`. */
  h+=simViaNotes(vias);

  /* CE QUE LE MODÈLE DE VIA EST, ET CE QU'IL N'EST PAS. Un π L-C localisé
     décrit un via court devant la longueur d'onde. Il compte désormais
     l'antipad de chaque plan traversé et l'inductance de BOUCLE avec les vias
     de masse ; il ne décrit toujours ni le moignon qui dépasse, ni la cavité
     entre deux plans. À 200 MHz sur une carte de 1,3 mm ces deux-là ne pèsent
     rien ; en haut de bande, il faut le savoir. */
  if(vias.length)
    h+='<p class="simNote">· Le via est un π L-C localisé, chargé par ses '+
       "moignons et par la traversée de cavité quand il y en a une. Ce qui "+
       "n'y est pas : les résonances propres de la paire de plans, et le "+
       "couplage entre deux vias voisins. C'est bon tant que le via est court "+
       "devant la longueur d'onde.</p>";

  return h;
}

/* ==========================================================================
   CE QUE LE CHEMIN DE RETOUR DIT, EN UNE CELLULE ET EN QUELQUES NOTES
   --------------------------------------------------------------------------
   POURQUOI UNE COLONNE ENTIÈRE POUR ÇA. L'inductance d'un via n'existe pas
   toute seule : c'est la BOUCLE qu'il forme avec ses vias de masse qui en
   porte une. Afficher « 1,29 nH » sans dire d'où ce chiffre sort laisse croire
   qu'il décrit la carte, alors qu'il peut décrire un conducteur seul — un
   chiffre qui ne dépend pas du routage, posé au milieu d'un tableau qui juge
   le routage.

   TROIS ÉTATS, ET ILS NE SE CONFONDENT PAS :
     · « 2 vias · 0,6 mm » — la boucle est refermée, le chiffre dépend du
       placement, et le rapprocher le fera baisser ;
     · « aucun » — rien ne referme la boucle. Le chiffre est une self, il ne
       bougera pas quoi qu'on route ;
     · « ⚠ GND→PWR » — la référence change et aucun via de masse ne peut la
       rejoindre. C'est le seul cas où la réponse n'est pas un chiffre mais un
       conseil : ne pas changer de référence.
   ========================================================================== */
/* Le moignon, sous les cotes du via. Absent quand il n'y en a pas — et DIT
   quand on ne peut pas savoir : une page qui n'envoie pas la portée percée
   n'est pas une carte sans moignon, et choisir le silence reviendrait à
   retenir le cas le plus flatteur par défaut. */
function simMoignonTexte(t){
  const mo=t.moignons||{};
  if(mo.incoherent)
    return '<br><small class="z0ko">portée percée incohérente</small>';
  if(!mo.connu)
    return '<br><small class="simFaible">moignon inconnu</small>';
  const bouts=[mo.depart,mo.arrivee].filter(Boolean);
  if(!bouts.length)return "";
  return "<br><small>"+bouts.map(f=>
    "moignon "+simNb(f.longueur_mm,3)+" mm"+(f.contre_perce?" (contre-percé)":"")+" · rés. "+
    simNb((f.resonance_hz||0)/1e9,1)+" GHz").join(" · ")+"</small>";
}

function simRetourCellule(t){
  const r=t.retour||{}, cav=t.cavite||{};
  /* LE COÛT CHIFFRÉ PASSE AVANT TOUT : quand on sait ce que la traversée coûte,
     c'est cela qu'il faut lire, pas un avertissement. En OHMS et non en
     nanohenrys : la cavité n'est pas une inductance, elle résonne — la
     capacité répartie des plans et l'inductance du découplage forment une
     résonance parallèle où l'impédance culmine. */
  if(cav.impedance_fc_ohm!=null){
    const score=(t.modelise||{}).score_reconstruction_pct;
    return '<span class="z0ko">cavité</span><br><small>'+
           simNb(cav.impedance_fc_ohm,2)+" Ω"+
           (score!=null?" · "+simNb(score,1)+"%":"")+
           "</small>";
  }
  if(r.reference_change)
    return '<span class="z0ko">⚠ '+
           esc((r.nets_depart||r.plans_depart||["?"]).join("/")+"→"+
                  (r.nets_arrivee||r.plans_arrivee||["?"]).join("/"))+"</span>";
  /* LE DOUTE A SA PROPRE CASE, et il ne se confond ni avec le défaut ni avec
     le cas sain : deux plans de noms différents dont on ignore les nets
     peuvent être deux masses (ordinaire) ou une masse et une alimentation
     (grave), et rien ici ne permet de trancher. */
  if(r.plan_change&&r.nets_differents==null)
    return '<span class="simFaible">? '+
           esc((r.plans_depart||["?"]).join("/")+"→"+
                  (r.plans_arrivee||["?"]).join("/"))+"</span>";
  if(r.source==="absent")
    return '<span class="simFaible">non envoyé</span>';
  if(!r.retenus){
    if(r.plus_proche_hors_rayon_mm!=null){
      return '<span class="z0ko" title="Aucun via dans le rayon de '+(r.rayon_mm||5)+' mm — le plus proche trouvé est à '+simNb(r.plus_proche_hors_rayon_mm,2)+' mm (trop éloigné, boucle ouverte)">aucun &le; '+(r.rayon_mm||5)+' mm</span><br><small class="simFaible">plus proche : '+simNb(r.plus_proche_hors_rayon_mm,2)+' mm</small>';
    }
    return '<span class="z0ko">aucun</span>';
  }
  const proche=(r.vias||[]).filter(v=>v.retenu)
                           .reduce((m,v)=>Math.min(m,v.distance_mm),Infinity);
  const score=(t.modelise||{}).score_reconstruction_pct;
  const isVigi = (r.statut === "vigilance" || (isFinite(proche) && proche > (r.rayon_optimal_mm || 1.8)));
  if(isVigi){
    return '<span class="z0warn" style="color:#f59f00;font-weight:700;" title="Zone de vigilance (1,8 mm &lt; d &le; 5,0 mm) : boucle large, inductance de boucle réelle calculée">vigilance</span><br><small style="color:#f59f00;">'+
           r.retenus+" via"+(r.retenus>1?"s":"")+" · "+simNb(proche,2)+" mm"+
           (score!=null?" · "+simNb(score,1)+"%":"")+
           "</small>";
  }
  return '<span class="z0ok">'+r.retenus+" via"+(r.retenus>1?"s":"")+
         "</span><br><small>"+simNb(proche,2)+" mm"+
         (score!=null?" · "+simNb(score,1)+"%":"")+
         "</small>";
}

/* ==========================================================================
   LE CHEVELU, LU DANS LE RÉSULTAT
   --------------------------------------------------------------------------
   DEUX PAGES, DEUX SOURCES, ET C'EST VOULU. L'éditeur PCB dessine son chevelu
   pendant qu'on ROUTE : il le recalcule à chaque déplacement du via, sans rien
   demander au serveur — un outil de routage qui attendrait un calcul ne
   servirait à rien. La visionneuse, elle, lit une carte DÉJÀ FAITE : rien n'y
   bouge, et le seul chevelu qui vaille est celui que le modèle a réellement
   employé. Elle le lit donc dans le résultat.

   ET C'EST LA MEILLEURE SOURCE POUR ELLE. Le serveur a déjà tranché : quels
   vias de masse referment la boucle, lesquels ne le peuvent pas et pourquoi,
   quelle part du courant chacun porte, ce que vaut la boucle. Le recalculer
   côté page donnerait une seconde implémentation de la même physique — et deux
   implémentations d'une même grandeur finissent toujours par en donner deux
   valeurs. Ce qu'on dessine ici est, au trait près, ce que la fiche chiffre.

   Rend une liste, une entrée par via de signal dont on connaît la position.
   Les coordonnées sont en MILLIMÈTRES : c'est l'unité du document envoyé, et
   chaque page la ramène à la sienne. */
function simCheveluRes(){
  /* LE CHEVELU APPARTIENT DÉSORMAIS À « CURRENT RETURN PATH ». Il vivait sous
     l'onglet « Impédance », où il donnait à voir un défaut dont la fiche ne
     parlait pas. */
  if(typeof SIM==="undefined"||!SIM.ouvert||SIM.analyse!=="retour")return [];
  const r=SIM.res;
  if(!r)return [];
  /* LES DEUX LISTES, ET C'EST TOUT L'OBJET DU LOT. Les `transitions` sont les
     vias que la CHAÎNE a vus — ceux qui tombent entre deux tronçons
     consécutifs d'un parcours unique. `vias_hors_chaine` porte les autres :
     sur un net qui se ramifie il n'y a pas de parcours, donc pas une seule
     transition, et pourtant les vias sont là. Leur chemin de retour ne doit
     rien à l'ordre des tronçons, et le chevelu se dessine pareil.

     LE SEUL ÉCART EST `cascade` : un via hors parcours ne figure dans aucune
     matrice ABCD, la courbe S ne le porte pas, et la fiche doit le dire
     plutôt que de laisser croire qu'il y entre. */
  const d=r.discontinuites||{};
  const trs=(d.transitions||[]).concat(d.vias_hors_chaine||[]);
  const out=[];
  /* LE RANG EST CELUI DE LA FICHE (`simFicheRetour`), vias sans position
     compris : compté sur les seuls vias tracés, un via sans x/y décalait tous
     les suivants, et cliquer la ligne #2 allumait le via #3. */
  let idx=-1;
  for(const t of trs){
    idx++;
    const ret=t.retour||{}, mod=t.modelise||{}, cotes=t.cotes||{};
    /* LES PONTS VIENNENT DU RÉSULTAT, PAS DE LA PAGE. Ce chevelu-ci est celui
       qui lit `SIM.res` — c'est le seul que la visionneuse ait, et l'éditeur
       s'en sert aussi hors routage. Le serveur a déjà fait le travail :
       `cavite.ponts_detail` porte chaque découplage retenu, sa distance, son
       repère ET SA PART du courant, calculée par division de courant complexe.
       On n'en refait donc rien ici — deux calculs pour une même grandeur, ce
       sont deux valeurs le jour où l'un bouge. */
    const cav=t.cavite||{};
    /* SANS POSITION, PAS DE TRAIT. Une page qui n'envoie pas le via ne peut
       pas se voir dessiner son chevelu, et l'inventer au raccord serait poser
       un point là où l'outil n'en connaît aucun. */
    if(ret.x==null||ret.y==null)continue;
    out.push({
      idx:idx,
      x:ret.x, y:ret.y,
      pastille:cotes.pastille_mm||0,
      vias:ret.vias||[],
      retenus:ret.retenus||0,
      L_nH:mod.inductance_nH||0,
      /* « boucle » dans la source veut dire qu'un retour la referme —
         « self », « self+cavite » veulent dire que non, et le chiffre est
         alors un PLANCHER, pas une mesure. */
      seul:String(mod.inductance_source||"").indexOf("boucle")<0,
      change:!!ret.reference_change,
      doute:!!(ret.plan_change&&ret.nets_differents==null),
      plans:(ret.plans_depart||[]).join("/")+" → "+
            (ret.plans_arrivee||[]).join("/"),
      /* `cascade` absent vaut VRAI : les transitions ne le portent pas, et
         elles sont bien cascadées. Seuls les vias hors parcours le posent, et
         à faux. */
      cascade:t.cascade!==false,
      /* L'IPC-2581 ne déclare pas la portée d'un perçage : les retours y sont
         SUPPOSÉS traversants. Un via enterré pris pour traversant rend une
         inductance trop petite de près de vingt pour cent, donc flatteuse — le
         chevelu doit le dire, sinon il donne à voir une certitude qu'il n'a
         pas. */
      supposee:!!ret.portee_supposee,
      /* Le chemin que le retour prend RÉELLEMENT quand aucun via de masse ne
         peut refermer : les découplages qui joignent les deux plans, chacun
         avec sa part. Vide quand la référence ne change pas de net — le retour
         passe alors par les vias de masse, qui sont déjà à l'écran. */
      ponts:(cav.ponts_detail||[]),
      partCavite:cav.part_cavite==null?0:cav.part_cavite,
      freqParts:cav.freq_parts_hz||0,
      pontRayon:cav.rayon_mm||0,
      /* `cherche` à faux veut dire que la page n'a pas regardé : ce n'est pas
         « il n'y a pas de découplage », et les deux ne se disent pas pareil. */
      pontsCherches:cav.plan_haut?cav.cherche!==false:null,
      /* Les plans sans cuivre au droit du via (noms de couche) : pas de
         référence du tout, ce qui se dit avant tout le reste. */
      sansCuivre:ret.plans_sans_cuivre||[]
    });
  }
  return out;
}

/* La couleur d'un lien, par sa part du courant de retour. Le vert du panneau
   pour celui qui travaille, l'ambre pour celui qui traîne, le gris pour celui
   qui ne rend presque rien, le rouge pour celui qui ne ferme pas. Ce sont les
   couleurs de la carte de chaleur des impédances, et c'est voulu : une même
   échelle pour un même jugement. */
function simRetourCouleurRes(f){
  if(!f.retenu)return "#e8564a";
  const part=f.part||0;
  if(part>=0.30)return "#49c07a";
  if(part>=0.10)return "#e0a63c";
  return "#7d8590";
}

/* ==========================================================================
   LE CHEVELU DU COURANT DE RETOUR, PEINT — un seul peintre pour les deux
   pages. Ce qu'il peint vient de `SIM_ED.retour`, l'adaptateur de la page :
     · `liens()` les vias de signal, chacun avec ses vias de masse et ses
       ponts, sous la forme de `simCheveluRes` — positions en millimètres,
       noms de couche déjà écrits. La visionneuse le lit dans le résultat ;
       l'éditeur le calcule à chaque image (il faut répondre pendant qu'on
       déplace le via) et le met à cette forme ;
     · `k()` les millimètres par unité du monde de la page ;
     · `monde(c, dpr)` pose le repère du monde et rend un pixel écran dans
       l'unité du monde.
   ========================================================================== */
function simRetourTrace(c,dpr){
  /* paint() passe ici avant que le panneau ne soit branché (simInit). */
  const R=SIM_ED&&SIM_ED.retour;
  if(!R)return;
  const liens=R.liens();
  if(!liens.length)return;
  const k=R.k();
  if(!(k>0))return;
  const u=v=>v/k;                          /* millimètres -> unités de la page */

  const actif=(typeof SIM!=="undefined"&&SIM.viaActif!=null)?SIM.viaActif:null;
  const actifGnd=(actif!=null&&typeof SIM!=="undefined"&&SIM.gndViaActif!=null)?SIM.gndViaActif:null;

  const px=R.monde(c,dpr);                  /* un pixel écran, en unités monde */
  c.save();
  c.lineCap="round";

  for(const g of liens){
    const isSel=(actif!=null&&g.idx===actif);
    const dimmed=(actif!=null&&!isSel);
    const gx=u(g.x), gy=u(g.y);

    c.save();
    if(dimmed){
      c.globalAlpha=0.22;
    }

    /* Le halo de mise en surbrillance si ce via est sélectionné au rapport */
    if(isSel){
      c.save();
      c.beginPath();
      c.arc(gx,gy,u(g.pastille)/2+px*12,0,Math.PI*2);
      c.fillStyle="rgba(73, 192, 122, 0.22)";
      c.fill();
      c.strokeStyle="#ffe066";
      c.lineWidth=px*3.2;
      c.stroke();
      c.restore();
    }

    const vias=g.vias||[];
    for(let fIdx=0; fIdx<vias.length; fIdx++){
      const f=vias[fIdx];
      const isThisGnd=(isSel&&actifGnd===fIdx);
      const isOtherGndDimmed=(isSel&&actifGnd!=null&&!isThisGnd);

      c.save();
      if(isOtherGndDimmed){
        c.globalAlpha=0.20;
      }

      c.strokeStyle=isThisGnd?"#ffe066":simRetourCouleurRes(f);
      /* L'ÉPAISSEUR DIT LA PART DU COURANT */
      let baseW=f.retenu?px*(1.2+4.0*Math.max(f.part||0,0)):px*1.2;
      if(isSel){
        baseW*=isThisGnd?2.6:1.4;
        if(f.retenu&&!isThisGnd&&actifGnd==null)
          c.strokeStyle=(f.part>=0.20?"#5efc82":"#ffd166");
      }
      c.lineWidth=baseW;
      /* UN REFUS STRUCTUREL NE SE RÉPÈTE PAS PAR VIA. Quand la référence change
         de NET, AUCUN via de masse ne peut refermer : ils échouent tous pour la
         même raison, et sur un plan bien cousu cela fait une douzaine de traits
         rouges identiques qui noient le seul trait qui compte — celui du
         condensateur. On les garde VISIBLES, parce que les effacer laisserait
         croire qu'on ne les a pas regardés, mais on les met en sourdine. */
      if(!f.retenu&&g.change&&!isThisGnd)c.globalAlpha*=0.40;
      c.setLineDash(f.retenu?[]:[px*3,px*3]);
      c.beginPath();
      c.moveTo(gx,gy);
      c.lineTo(u(f.x),u(f.y));
      c.stroke();

      /* Halo brillant doré sur le via de masse ciblé */
      if(isThisGnd){
        c.save();
        c.beginPath();
        c.arc(u(f.x),u(f.y),px*10,0,Math.PI*2);
        c.fillStyle="rgba(255, 224, 102, 0.35)";
        c.fill();
        c.strokeStyle="#ffe066";
        c.lineWidth=px*2.5;
        c.stroke();
        c.restore();
      }
      c.restore();
    }

    /* LE CHEMIN QUE LE RETOUR PREND VRAIMENT. Quand la référence change de net,
       aucun via de masse ne referme — ils sont tous barrés de rouge — et le
       courant passe par les condensateurs qui joignent les deux plans. Un trait
       CYAN par pont, et son épaisseur dit sa part, exactement comme pour les
       vias de retour. La part vient du SERVEUR (`cavite.ponts_detail`) : le
       trait et le chiffre ont la même source, il ne peut pas y avoir de
       désaccord entre le dessin et la fiche. */
    for(const p of (g.ponts||[])){
      const part=Math.max(p.part||0,0);
      c.save();
      /* Sous 5 % le trait s'efface presque : ce pont est là, il ne sert pas —
         c'est une information, pas un chemin. */
      if(part<0.05)c.globalAlpha*=0.35;
      c.setLineDash([px*7,px*4]);
      c.strokeStyle="#38bdf8";
      c.lineWidth=px*(isSel?1.4:1.0)*(1.0+3.0*part);
      c.beginPath();
      c.moveTo(gx,gy);
      c.lineTo(u(p.x),u(p.y));
      c.stroke();
      c.setLineDash([]);
      c.beginPath();
      c.arc(u(p.x),u(p.y),px*7,0,Math.PI*2);
      c.fillStyle="rgba(56, 189, 248, "+(0.10+0.30*part).toFixed(3)+")";
      c.fill();
      c.stroke();
      c.restore();
    }

    /* Le via de signal, cerclé : c'est lui dont on parle. */
    c.setLineDash([]);
    c.strokeStyle=isSel?"#ffffff":(g.retenus?"#49c07a":"#e8564a");
    c.lineWidth=isSel?px*2.8:px*1.6;
    c.beginPath();
    c.arc(gx,gy,u(g.pastille)/2+px*3,0,Math.PI*2);
    c.stroke();

    c.restore();
  }
  c.restore();
  simRetourValeurs(c,liens,dpr,u,px);
}


/* Les chiffres, tracés en pixels écran : une étiquette qui grossit avec le
   zoom finit par couvrir la carte, et celle-ci doit rester lisible quand on
   dézoome pour voir la liaison entière. C'est la règle de `simZValeurs`. */
function simRetourValeurs(c,liens,dpr,u,px){
  c.save();
  c.setTransform(1,0,0,1,0,0);
  c.scale(dpr,dpr);
  c.textAlign="center"; c.textBaseline="middle";

  const actif=(typeof SIM!=="undefined"&&SIM.viaActif!=null)?SIM.viaActif:null;
  const actifGnd=(actif!=null&&typeof SIM!=="undefined"&&SIM.gndViaActif!=null)?SIM.gndViaActif:null;

  const cartouche=(e,txt,bord,dy,petit,isSel)=>{
    c.font=(petit?(isSel?"700 10.5px ":"600 9.5px "):(isSel?"700 12px ":"600 11px "))+
      "\"JetBrains Mono\",\"SF Mono\",Consolas,\"Roboto Mono\",monospace";
    const w=c.measureText(txt).width+10, hh=petit?15:18;
    c.fillStyle=isSel?"rgba(20,24,28,0.96)":"rgba(15,16,18,0.86)";
    c.beginPath();
    if(c.roundRect)c.roundRect(e.x-w/2,e.y+dy-hh/2,w,hh,4);
    else c.rect(e.x-w/2,e.y+dy-hh/2,w,hh);
    c.fill();
    c.strokeStyle=isSel?"#ffe066":bord; c.lineWidth=isSel?2.0:1.2; c.stroke();
    c.fillStyle=isSel?"#ffffff":"#e6e8ec";
    c.fillText(txt,e.x,e.y+dy+0.5);
  };

  for(const g of liens){
    const isSel=(actif!=null&&g.idx===actif);
    const dimmed=(actif!=null&&!isSel);
    if(dimmed)continue; // Si un via précis est sélectionné, on n'affiche que ses étiquettes

    const o=w2s(u(g.x),u(g.y));
    const vias=g.vias||[];
    /* UNE MÊME RAISON NE S'ÉCRIT QU'UNE FOIS. Dix vias de masse écartés
       portaient dix fois « ne rejoint pas Conductor-3 » : la répétition
       n'ajoute rien et couvre le dessin — c'est illisible sur une carte cousue.
       On garde tous les TRAITS, chacun désignant un via bien examiné, et on ne
       pose l'étiquette qu'au premier de chaque raison. Une raison DIFFÉRENTE,
       elle, s'écrit : « ne couvre pas » désigne un via borgne, qui se répare,
       et le confondre avec le refus structurel ferait manquer le cas
       actionnable. */
    const raisonsVues=new Set();
    for(let fIdx=0; fIdx<vias.length; fIdx++){
      const f=vias[fIdx];
      const isThisGnd=(isSel&&actifGnd===fIdx);
      const isOtherGndDimmed=(isSel&&actifGnd!=null&&!isThisGnd);
      if(isOtherGndDimmed)continue;
      if(!isSel&&SIM_ED.retour.survol&&!SIM_ED.retour.survol(u(g.x),u(g.y)))break;
      const e=w2s(u(f.x),u(f.y));
      const lg=Math.hypot(e.x-o.x,e.y-o.y);
      if(lg<45&&f.retenu&&!isSel&&!isThisGnd)continue;
      const m={x:o.x+0.66*(e.x-o.x), y:o.y+0.66*(e.y-o.y)};
      if(!f.retenu){
        const r=f.raison||"écarté";
        /* Le via explicitement désigné au rapport garde la sienne, toujours :
           on a cliqué dessus pour la lire. */
        if(isThisGnd||!raisonsVues.has(r)){
          raisonsVues.add(r);
          cartouche(m,r,"#e8564a",-14,true,isThisGnd||isSel);
        }
      }
      else if((f.part||0)>=0.05||isThisGnd)
        cartouche(m,Math.round(100*f.part)+" %",
                  isThisGnd?"#ffe066":simRetourCouleurRes(f),0,true,isThisGnd||isSel);
    }
    /* La page qui sait où est le pointeur ne détaille que le via survolé. */
    const bref=!isSel&&SIM_ED.retour.survol&&!SIM_ED.retour.survol(u(g.x),u(g.y));
    const txt=(g.seul
      ? "L ≥ "+simNb(g.L_nH,2)+" nH · sans retour"
      : "L = "+simNb(g.L_nH,2)+" nH")+(g.cascade?"":" · hors parcours");
    const rayon=(u(g.pastille)/2)/px+14;
    cartouche(o,txt,g.seul?"#e8564a":(isSel?"#ffe066":"#49c07a"),-Math.max(18,rayon),false,isSel);
    if(bref)continue;

    /* PAS DE RÉFÉRENCE DU TOUT, comme dans l'éditeur : un plan sans cuivre au
       droit du via n'est pas une référence qui change, et c'est le seul
       message. */
    if(g.sansCuivre.length){
      cartouche(o,"aucun cuivre sur "+g.sansCuivre.join("/")+" sous ce via : pas de plan de référence ici",
                "#e8564a",Math.max(20,rayon),true,isSel);
    }else if(g.change){
      cartouche(o,"référence "+g.plans+" : aucun via ne peut joindre les deux",
                "#e8564a",Math.max(20,rayon),true,isSel);
      /* ET CE QUI PORTE LE RETOUR À LEUR PLACE, nommé, coté et CHIFFRÉ. Sans
         ces étiquettes, le dessin disait le défaut sans jamais désigner le
         chemin — ni dire lequel des découplages le porte. */
      if(g.ponts&&g.ponts.length){
        for(const p of g.ponts){
          const part=Math.max(p.part||0,0);
          /* On n'étiquette que ce qui travaille : sous 5 % le trait pâle suffit
             à dire « il est là et il ne sert pas ». */
          if(part<0.05&&g.ponts.length>1)continue;
          const e=w2s(u(p.x),u(p.y));
          cartouche({x:o.x+0.6*(e.x-o.x), y:o.y+0.6*(e.y-o.y)},
                    (p.repere||"découplage")+" · "+simNb(p.distance_mm,2)+
                    " mm · "+Math.round(100*part)+" %",
                    "#38bdf8",-12,true,isSel);
        }
        /* LA CAVITÉ EST UN CHEMIN SANS OBJET À DESSINER : le courant de
           déplacement passe par la capacité répartie des deux plans, il ne
           traverse aucun composant. On ne peut pas lui tracer un trait, alors
           on écrit sa part — sinon les pourcentages ne somment à rien. Et la
           fréquence avec, parce que ce partage en dépend, et fortement. */
        cartouche(o,(g.partCavite>=0.005
                       ? Math.round(100*g.partCavite)+" % par la capacité des plans · "
                       : "")+"parts à "+simFreq(g.freqParts),
                  "#38bdf8",Math.max(20,rayon)+17,true,isSel);
      }else if(g.pontsCherches===false){
        /* « On n'a pas regardé » n'est pas « il n'y a rien ». */
        cartouche(o,"découplages entre les deux plans non cherchés",
                  "#e0a63c",Math.max(20,rayon)+17,true,isSel);
      }else{
        cartouche(o,"aucun découplage entre les deux plans dans "+
                  simNb(g.pontRayon,0)+" mm",
                  "#e8564a",Math.max(20,rayon)+17,true,isSel);
      }
    }
    else if(g.doute)
      cartouche(o,"référence "+g.plans+" : nets des plans non déclarés",
                "#e0a63c",Math.max(20,rayon),true,isSel);
    else if(g.supposee&&!g.seul)
      cartouche(o,"portée des vias de masse supposée traversante",
                "#7d8590",Math.max(20,rayon),true,isSel);
  }
  c.restore();
}

function simRetourNotes(vias){
  if(!vias.length)return "";
  let h="";
  const graves=vias.filter(t=>(t.retour||{}).reference_change
                              &&!(t.retour||{}).raccorde
                              &&(t.cavite||{}).impedance_fc_ohm==null
                              &&!(t.cavite||{}).etalement_seul);
  const cavites=vias.filter(t=>(t.cavite||{}).plan_haut);
  const doutes=vias.filter(t=>(t.retour||{}).plan_change
                              &&!(t.retour||{}).reference_change
                              &&(t.retour||{}).nets_differents==null);
  const nus=vias.filter(t=>((t.retour||{}).source==="self"||((t.modelise||{}).inductance_source==="self"))
                           &&!(t.retour||{}).retenus
                           &&!(t.retour||{}).reference_change);
  const muets=vias.filter(t=>(t.retour||{}).source==="absent");
  const flous=vias.filter(t=>(t.retour||{}).plans_incertains);

  /* LE DÉFAUT GRAVE EN PREMIER, ET SEUL DE SON ESPÈCE. Il ne se corrige pas
     avec un via de plus : un via de masse joint de la masse à de la masse. */
  if(graves.length){
    const r=graves[0].retour;
    h+='<p class="simNote simAlerte">· <b>Le plan de référence change</b> à '+
       (graves.length>1?graves.length+" vias":"ce via")+" — "+
       esc((r.plans_depart||["?"]).join("/"))+" d'un côté, "+
       esc((r.plans_arrivee||["?"]).join("/"))+" de l'autre — et aucun via "+
       "de masse ne joint les deux. Le courant de retour passe par la cavité "+
       "entre plans et ses condensateurs de découplage, absents de ce modèle : "+
       "l'inductance réelle est plus grande, donc |S₁₁| est meilleur ici qu'il "+
       "ne le sera sur la carte. Un via de masse n'y peut rien — il joindrait "+
       "de la masse à de la masse. La réponse est de garder la même référence "+
       "des deux côtés du via.</p>";
  }
  /* « PLANCHER » N'EST PAS UNE PRÉCAUTION DE STYLE. Sans retour identifié, le
     courant revient quand même — par le cuivre des plans, plus loin. La self
     partielle est ce que vaudrait la boucle si le retour était collé au via :
     la vraie valeur est plus grande, jamais plus petite. Annoncer un chiffre
     tout court laisserait croire qu'on a mesuré la carte. */
  /* LE DOUTE EST UNE RÉPONSE, ET IL DOIT ÊTRE LISIBLE COMME TELLE. Deux plans
     de NOMS différents ne sont pas deux plans de NETS différents : « TOP se
     réfère à In1, BOT se réfère à In2 » est le cas ordinaire d'une carte
     quatre couches, qu'un via de masse referme si les deux sont de la masse.
     Trancher au vu des seuls noms faisait crier au défaut grave sur toute
     carte correcte dont l'empilage ne nomme pas ses nets. */
  if(doutes.length){
    const r=doutes[0].retour;
    h+='<p class="simNote">· Le plan de référence change à '+
       (doutes.length>1?doutes.length+" vias":"ce via")+" — "+
       esc((r.plans_depart||["?"]).join("/"))+" d'un côté, "+
       esc((r.plans_arrivee||["?"]).join("/"))+" de l'autre — et "+
       "<b>on ne peut pas dire si c'est grave</b> : l'empilage ne déclare pas "+
       "le net de ces plans. Deux plans de MASSE sont le cas ordinaire, qu'un "+
       "via de masse referme ; une masse et une alimentation sont le défaut "+
       "que rien ne referme. Renseigner le net des plans tranche.</p>";
  }
  if(cavites.length){
    const cav=cavites[0].cavite;
    /* CE QUE LE RETOUR TRAVERSE, ET PAR OÙ. Un via de masse ne peut PAS joindre
       deux plans de nets différents ; le courant passe par la capacité
       répartie des deux plans et par les découplages qui les joignent. C'est
       la section 7.14 de Bogatin : le plan intermédiaire, même flottant, porte
       des courants induits qui referment la boucle. Il n'y a jamais « pas de
       chemin » — il y a un chemin dont on connaît plus ou moins bien le prix. */
    h+='<p class="simNote">· Le retour change de plan — '+
       esc(cav.plan_haut+" → "+cav.plan_bas)+", "+simNb(cav.hauteur_mm,3)+
       " mm entre eux. <b>Aucun via de masse ne peut les joindre</b> : il "+
       "joindrait de la masse à de la masse. Le courant passe par la capacité "+
       "répartie des deux plans ("+simNb(cav.capacite_plans_pF,0)+" pF"+
       (cav.aire_source==="page"?"":", aire supposée")+
       (cav.aire_majoree?", aire de la CARTE ENTIÈRE donc majorée":"")+
       ") et par les découplages.</p>";
    /* UNE DÉDUCTION NE S'ANNONCE PAS COMME UNE LECTURE. Le net d'un plan peut
       venir du RÔLE forcé dans l'empilage plutôt que de son cuivre — « PWR »
       sur une couche déclarée d'alimentation dont aucun net d'alim ne porte de
       zone. Tout le verdict ci-dessus en découle, et il est CRITIQUE : la
       personne qui le lit doit savoir sur quoi il repose. */
    const sup=(cavites[0].retour&&cavites[0].retour.nets_supposes)||[];
    if(sup.length)
      h+='<p class="simNote">· Le net de <b>'+esc(sup.join(" / "))+
         "</b> n'a pas été lu dans le cuivre : il est <b>déduit du rôle</b> "+
         "donné à la couche dans l'empilage. Tout ce verdict en dépend — "+
         "vérifiez ce rôle avant d'y croire.</p>";
    if(cav.etalement_seul){
      /* POURQUOI ON N'A PAS CHERCHÉ, quand la page sait le dire. La phrase
         générique « cette page ne cherche pas les découplages » était la seule
         possible ici, et elle est FAUSSE dès que la page cherche mais s'arrête :
         net d'un plan illisible, deux plans du même net, empilage pas prêt.
         Trois causes, trois gestes — et un seul message, de quoi chercher une
         heure une fonction qui marche. */
      h+='<p class="simNote">· '+
         (cav.ponts_raison
            ? "Les découplages n'ont pas été cherchés — <b>"+
              esc(cav.ponts_raison)+"</b>. On"
            : "Cette page ne cherche pas les découplages : on")+
         " ne compte que l'étalement dans les plans ("+
         simNb(cav.etalement_cavite_nH,2)+" nH), et la traversée est donc "+
         "<b>sous-estimée</b>.</p>";
    }else if(cav.modele==="modal"){
      /* LA CAVITÉ MODALE : le réseau à ports de la simulation PI, le via et
         chaque pont de la carte à sa position. Il n'y a plus de pont supposé. */
      const r=cav.cavite_rect||{}, g=cav.grille;
      h+='<p class="simNote">· La traversée pèse <b>'+
         simNb(cav.impedance_fc_ohm,2)+" Ω</b> à f₀, cascadés dans le résultat. "+
         (g ? "Cavité maillée sur sa forme réelle ("+(g.noeuds||g.cellules||0)+" cellules de "+
              simNb(g.pas_mm,1)+" mm, modes propres compris"+
              (cav.f_premier_mode_hz?", premier à "+simNb(cav.f_premier_mode_hz/1e6,0)+" MHz":"")+
              (g.convergence_pct!=null?", maille juste à "+simNb(g.convergence_pct,1)+" % près":"")+
              (g.via_hors_recouvrement_mm?" ; rien en regard sous le via, la cavité est à "+
                 simNb(g.via_hors_recouvrement_mm,1)+" mm":"")+"), "
            : "Cavité modale de "+simNb(r.a,0)+" × "+simNb(r.b,0)+" mm (modes TM compris), ")+
         simNb(cav.capacite_plans_pF,0)+" pF, "+(cav.ponts||0)+" pont(s) sur la carte"+
         (cav.pont
            ? " ; le plus proche : "+esc(cav.pont.repere||"?")+" à "+
              simNb(cav.pont.distance_mm,2)+" mm."
            : " — <b>aucun</b>, direct ni par un 0 Ω : le retour ne traverse que par la cavité.")+
         "</p>";
      const fo=cav.fourchette_ilots;
      if(fo)
        h+='<p class="simNote">· Le via est sur un <b>îlot</b> du recouvrement, relié '+
           (g&&g.lien_ilot_nH!=null
              ? "par le cuivre réel de ses deux nets ("+simNb(g.lien_ilot_nH,2)+" nH"+
                (g.lien_ilot_peec?", mutuelle comprise":"")+")"
              : "par estimation (1 nH/mm)")+
           " : la traversée y résonne entre "+simNb(Math.min(fo.f_bas,fo.f_haut)/1e6,0)+" et "+
           simNb(Math.max(fo.f_bas,fo.f_haut)/1e6,0)+" MHz selon ce lien ("+
           (g&&g.lien_ilot_bornes?"du couplage parfait de l'aller et du retour à aucun couplage"
                                 :"self ÷ 2 à × 2")+").</p>";
      const ry=(cav.rayonnement||{}).pire;
      if(ry)
        h+='<p class="simNote">· La cavité <b>rayonne</b> par ses bords au pire '+
           simNb(ry.champ_dbuv_m,0)+" dBµV/m à "+simNb(ry.freq_hz/1e6,0)+" MHz (limite "+
           simNb(ry.limite_dbuv_m,0)+", <b>marge "+(ry.marge_db>=0?"+":"")+simNb(ry.marge_db,0)+
           " dB</b>, classe "+esc(cav.rayonnement.classe)+" à "+simNb(cav.rayonnement.distance_m,0)+
           " m) — cavité seule, ni câbles ni mode commun.</p>";
    }else{
      h+='<p class="simNote">· La traversée pèse <b>'+
         simNb(cav.impedance_fc_ohm,2)+" Ω</b> à f₀, cascadés dans le "+
         "résultat"+
         (cav.borne
            ? " — aucun découplage n'a été trouvé dans le rayon optimal de "+
              simNb(cav.rayon_mm,1)+" mm"+
              (cav.plus_proche_hors_rayon_mm!=null
                ? " (le plus proche trouvé "+(cav.plus_proche_hors_rayon_ref?"["+esc(cav.plus_proche_hors_rayon_ref)+"] ":"")+"est à <b>"+simNb(cav.plus_proche_hors_rayon_mm,2)+" mm</b>, trop éloigné)"
                : "")+
              " : on a supposé le plus proche <b>à ce rayon</b>, ce qui est un <b>minorant</b>."
            : ", par "+esc(cav.pont.repere||"le découplage le plus proche")+
              " à "+simNb(cav.pont.distance_mm,2)+" mm.")+
         " Elle se décompose en "+simNb(cav.etalement_nH,2)+
         " nH d'étalement dans les plans (Bogatin éq. 13-35) et "+
         simNb(cav.esl_nH,2)+" nH de montage du condensateur"+
         (cav.esl_source==="page"?"":", supposés")+".</p>";
      /* LE CONSEIL N'EST PAS CELUI QU'ON ATTEND, et c'est pour cela qu'il est
         écrit. L'étalement croît LINÉAIREMENT avec l'écart entre plans et
         seulement en LOGARITHME avec la distance au condensateur. */
      h+='<p class="simNote">· Rapprocher le découplage ne gagne qu\'en '+
         "logarithme ; amincir le diélectrique entre les deux plans gagne "+
         "proportionnellement. L'impédance de la paire de plans vaut ici "+
         simNb(cav.impedance_plans_ohm,2)+" Ω — c'est elle qu'il faut comparer "+
         "à celle de la ligne pour savoir si la traversée compte.</p>";
    }
  }

  /* Lu par les deux bilans : déclaré APRÈS le premier, un bilan sans f₀ ni
     front le lisait avant sa déclaration et toute la fiche tombait. */
  const resHF = (typeof SIM !== "undefined" && SIM.res) || {};

  /* LE BILAN DE SANTÉ DU SIGNAL */
  const avecBilan=vias.filter(t=>t.bilan_sante||(t.cavite||{}).bilan_sante);
  if(avecBilan.length){
    const b=avecBilan[0].bilan_sante||(avecBilan[0].cavite||{}).bilan_sante;
    const isDegrade = (b.score_reconstruction_pct != null && b.score_reconstruction_pct < 85);
    const colBilan = isDegrade ? "#f59f00" : "#49c07a";
    const fBilan = (b.f_fondamentale || b.f0_hz || (resHF && resHF.f_centre) || 0);
    const trBilan = (b.temps_montee || b.temps_montee_s || (resHF && resHF.temps_montee) || 0);
    const avertBilan = (fBilan > 0 && trBilan > (0.5 / fBilan))
      ? '<div style="margin-top:4px; color:#f59f00; font-size:10.5px; font-weight:600;">⚠️ Attention : le temps de montée (t<sub>r</sub>) dépasse une demi-période du signal.</div>'
      : '';
    h+='<div class="simBilanBloc" style="margin-top:8px; padding:8px 12px; background:rgba(255,255,255,0.03); border-left:3px solid '+colBilan+'; border-radius:3px;">';
    h+='<p class="simNote" style="margin:0 0 6px 0;">· <b>Bilan de santé du signal : '+simNb(b.score_reconstruction_pct,1)+
       '% de fidélité de reconstruction</b> — '+esc(b.verdict)+
       '<br><small>Signal f₀ = '+simFreq(fBilan)+
       ', front t<sub>r</sub> = '+simRetard(trBilan)+
       ' (f<sub>knee</sub> = '+simFreq(b.f_knee||b.f_knee_hz)+')</small></p>'+
       avertBilan;
    h+='</div>';
  }

  /* BILAN D'IMPACT PHYSIQUE DU RETOUR HF, REBOND DE MASSE & CEM */
  /* SEULEMENT CE QUE LE SERVEUR A CHIFFRÉ : sans `impact_retour`, le bloc
     affichait des valeurs d'usine (0,300 nH, 0,020 Ω, front de 35 ps, marge
     de +60 dB) comme si elles sortaient du calcul. */
  const avecImpact = vias.filter(t => t.impact_retour);
  if (avecImpact.length) {
    const vigis = avecImpact.filter(t => {
      const imp = t.impact_retour;
      if (imp && imp.statut === "vigilance") return true;
      const r = t.retour || {};
      const proche = (r.vias || []).filter(v => v.retenu).reduce((m, v) => Math.min(m, v.distance_mm), Infinity);
      return isFinite(proche) && proche > (r.rayon_optimal_mm || 1.8);
    });

    const estVigi = vigis.length > 0;
    const toutOuvert = !estVigi && avecImpact.every(t => t.impact_retour.statut === "ouvert");
    const bordCouleur = estVigi ? "#f59f00" : (toutOuvert ? "#e8564a" : "#49c07a");
    const titreCouleur = bordCouleur;

    /* UNE BOUCLE OUVERTE N'EST PAS « OPTIMALE » : le serveur dit « ouvert »
       quand aucun via de masse ne la referme, et ce via-là passait par la
       branche verte « Boucle courte, inductance maîtrisée » — sous la note qui
       dit que rien ne referme la boucle. */
    const ouvert = t => t.impact_retour.statut === "ouvert";
    const tRef = vigis[0] || avecImpact.find(t => !ouvert(t)) || avecImpact[0];
    const impGlobal = tRef.impact_retour || {};
    const trGlobal = impGlobal.tr_s != null ? impGlobal.tr_s : (resHF.temps_montee || 35e-12);
    const fkneeGlobal = impGlobal.fknee_hz != null ? impGlobal.fknee_hz : (0.35 / trGlobal);

    h += '<div class="simBilanBloc" style="margin-top:8px; padding:8px 12px; background:rgba(255,255,255,0.03); border-left:3px solid ' + bordCouleur + '; border-radius:3px;">';
    h += '<p style="margin:0 0 6px 0; font-weight:700; font-size:11px; color:' + titreCouleur + ';">⚡ Bilan d\'impact physique du retour HF &amp; Rayonnement CEM</p>';
    h += '<p class="simNote" style="margin:0 0 8px 0; line-height:1.45;">' +
         '<b>En haute fréquence</b> (front t<sub>r</sub> = ' + simRetard(trGlobal) +
         ', soit f<sub>knee</sub> = ' + simFreq(fkneeGlobal) + ') :<br>' +
         'Le courant cherche le chemin de moindre inductance de boucle (Z = j&omega;L). ' +
         'L\'inductance d\'une boucle dépend directement de sa surface (S = hauteur h &times; distance d au retour).' +
         '</p>';

    if (estVigi) {
      vigis.forEach(function(tv) {
        const vImp = tv.impact_retour || impGlobal;
        const vIdx = vias.indexOf(tv) + 1;
        const rTv = tv.retour || {};
        const mTv = tv.modelise || {};

        const dRet = (vImp.distance_retour_mm != null ? vImp.distance_retour_mm : (vImp.d_retour_mm != null ? vImp.d_retour_mm : (rTv.vias && rTv.vias[0] ? rTv.vias[0].distance_mm : 3.65)));
        const lBoucle = (vImp.l_boucle_nh != null ? vImp.l_boucle_nh : (vImp.inductance_boucle_nH != null ? vImp.inductance_boucle_nH : (mTv.inductance_nH != null ? mTv.inductance_nH : 0.86)));
        const trS = (vImp.tr_s != null ? vImp.tr_s : trGlobal);
        const fKnee = (vImp.fknee_hz != null ? vImp.fknee_hz : fkneeGlobal);
        const zL = (vImp.z_knee_ohm != null ? vImp.z_knee_ohm : (vImp.zl_fknee_ohm != null ? vImp.zl_fknee_ohm : (2 * Math.PI * fKnee * lBoucle * 1e-9)));
        const diA = (vImp.i_signal_a != null ? vImp.i_signal_a : (vImp.di_A != null ? vImp.di_A : (3.3 / 50.0)));
        const gbV = (vImp.ground_bounce_v != null ? vImp.ground_bounce_v : (vImp.delta_v_ground_bounce_v != null ? vImp.delta_v_ground_bounce_v : (lBoucle * 1e-9 * (diA / trS))));
        const sBoucle = (vImp.aire_boucle_mm2 != null ? vImp.aire_boucle_mm2 : (((tv.cotes && tv.cotes.hauteur_mm) || 1.6) * dRet));
        const dCible = (vImp.d_cible_mm != null ? vImp.d_cible_mm : 1.0);
        const gainL = (vImp.gain_l_nh != null ? vImp.gain_l_nh : (vImp.gain_inductance_nH != null ? vImp.gain_inductance_nH : Math.max(0.04, lBoucle - 0.25)));
        const gainZ = (vImp.gain_z_ohm != null ? vImp.gain_z_ohm : (vImp.gain_impedance_ohm != null ? vImp.gain_impedance_ohm : (2 * Math.PI * fKnee * gainL * 1e-9)));
        const gainGb = (vImp.gain_gb_v != null ? vImp.gain_gb_v : (vImp.gain_ground_bounce_v != null ? vImp.gain_ground_bounce_v : (gainL * 1e-9 * (diA / trS))));
        const gainCem = (vImp.gain_cem_db != null ? vImp.gain_cem_db : (vImp.gain_emc_db != null ? vImp.gain_emc_db : (dRet > 1.0 ? 20 * Math.log10(dRet / 1.0) : 0)));

        const eMax = (vImp.cem_pire_champ_dbuv_m != null ? vImp.cem_pire_champ_dbuv_m : vImp.e_max_cispr32_dbuv_m);
        const margeCispr = (vImp.cem_pire_marge_db != null ? vImp.cem_pire_marge_db : vImp.marge_cispr32_db);

        const zLStr = zL < 0.1 ? simNb(zL, 3) : simNb(zL, 1);
        const gbStr = gbV < 0.01 ? simNb(gbV * 1000, 1) + ' mV' : simNb(gbV, 2) + ' V';
        const gainZStr = gainZ < 0.1 ? simNb(gainZ, 3) : simNb(gainZ, 1);
        const gainGbStr = gainGb < 0.01 ? simNb(gainGb * 1000, 1) + ' mV' : simNb(gainGb, 2) + ' V';

        let cemTxt = '';
        if (eMax != null) {
          cemTxt = 'champ max estimé E<sub>max</sub> &approx; <b>' + simNb(eMax, 1) + ' dB&mu;V/m</b> à 3 m — ' +
            (margeCispr != null && margeCispr < 0
              ? '<span style="color:#e8564a; font-weight:700;">dépassement de ' + simNb(-margeCispr, 1) + ' dB de la norme CISPR 32 Classe B</span>'
              : (margeCispr != null ? 'marge CISPR 32 Classe B : +' + simNb(margeCispr, 1) + ' dB' : 'hors des fréquences limitées par CISPR 32'));
        } else {
          /* Pas de champ rendu par le serveur : on ne chiffre pas. L'estimation
             de repli prenait la fréquence en MHz dans une formule en Hz (champ
             10¹² fois trop faible) et annonçait « marge +160 dB » à une carte
             hors norme. */
          cemTxt = 'champ rayonné non chiffré (le serveur ne l\'a pas calculé pour ce via)';
        }

        const f0Sig = (vImp.f0_hz || resHF.f_centre || 0);
        let alerteTrTxt = '';
        if (f0Sig > 0 && trS > (0.5 / f0Sig)) {
          alerteTrTxt = '<div style="margin:4px 0 6px; padding:4px 8px; background:rgba(245,159,0,0.15); border-left:3px solid #f59f00; border-radius:3px; font-size:10.5px; color:#f59f00; font-weight:600;">' +
            '⚠️ Attention : le temps de montée (t<sub>r</sub>) dépasse une demi-période du signal.' +
            '</div>';
        }
        let zLNote = '';

        h += '<div style="margin:6px 0; padding:8px 10px; background:rgba(245,159,0,0.08); border-radius:4px; border:1px solid rgba(245,159,0,0.25);">';
        h += '<div style="font-weight:700; font-size:11px; color:#f59f00; margin-bottom:4px;">' +
             'Via #' + vIdx + ' — Boucle large (retour à ' + simNb(dRet, 2) + ' mm &gt; 1,8 mm, zone de vigilance) :</div>';
        h += alerteTrTxt;
        h += '<ul style="margin:0 0 6px 16px; padding:0; font-size:10.5px; line-height:1.45; color:var(--txt);">';
        h += '<li><b>Surface de boucle élargie :</b> S &approx; ' + simNb(sBoucle, 2) + ' mm² &rarr; ' +
             'L\'inductance de boucle monte à <b>' + simNb(lBoucle, 3) + ' nH</b> (contre ~0,30 nH pour un retour optimal &le; 1,8 mm).</li>';
        h += '<li><b>Impédance de retour élevée :</b> À f<sub>knee</sub> = ' + simFreq(fKnee) +
             ', Z<sub>L</sub> = 2&pi;&middot;f&middot;L &approx; <b>' + zLStr + ' &Omega;</b>' + zLNote + ' ! ' +
             'Le courant de retour rencontre un obstacle sur le plan de masse au lieu d\'un plan idéal continu à 0 &Omega;.</li>';
        h += '<li><b>Rebond de masse (Ground Bounce) &amp; Diaphonie :</b> Avec un front de ' + simRetard(trS) +
             ' et une commutation &Delta;I &approx; ' + Math.round(diA * 1000) + ' mA, ' +
             '&Delta;V = L&middot;(dI/dt) induit une pointe de tension de <b>&Delta;V &approx; ' + gbStr + '</b> créant un bruit de masse localisé qui pollue les signaux voisins.</li>';
        h += '<li><b>Rayonnement &amp; CEM (Antenne cadre) :</b> La boucle agit comme une antenne rayonnante (' + cemTxt + ').</li>';
        h += '</ul>';
        h += '<div style="font-size:10px; color:#f59f00; font-weight:600; line-height:1.35; padding-top:4px; border-top:1px dashed rgba(245,159,0,0.3);">' +
             '💡 <b>Conseil d\'optimisation :</b> Rapprocher le via de masse à &le; ' + simNb(dCible, 1) + ' mm ferait gagner <b>' +
             simNb(gainL, 2) + ' nH</b> d\'inductance, abaisserait l\'impédance de retour de <b>' +
             gainZStr + ' &Omega;</b>, réduirait le rebond de masse de <b>' +
             gainGbStr + '</b> et améliorerait la marge CEM de <b>+' +
             simNb(gainCem, 1) + ' dB</b>.</div>';
        h += '</div>';
      });
    } else if (toutOuvert) {
      const lO = impGlobal.l_boucle_nh != null ? impGlobal.l_boucle_nh : impGlobal.inductance_boucle_nH;
      h += '<p class="simNote" style="margin:0; color:#e8564a;">' +
           '✖ <b>Boucle ouverte :</b> aucun via de masse ne referme le retour. ' +
           'Les chiffres de ce via sont ceux d\'un conducteur seul' +
           (lO != null ? ' (L &ge; ' + simNb(lO, 3) + ' nH)' : '') +
           ' : un plancher, la boucle réelle vaut davantage.</p>';
    } else {
      const impOpt = (tRef && tRef.impact_retour) || impGlobal || {};
      const dOpt = impOpt.distance_retour_mm != null ? impOpt.distance_retour_mm : impOpt.d_retour_mm;
      const lOpt = impOpt.l_boucle_nh != null ? impOpt.l_boucle_nh : (impOpt.inductance_boucle_nH != null ? impOpt.inductance_boucle_nH : 0.30);
      const zOpt = impOpt.z_knee_ohm != null ? impOpt.z_knee_ohm : (impOpt.zl_fknee_ohm != null ? impOpt.zl_fknee_ohm : 0.02);
      const gbOpt = impOpt.ground_bounce_v != null ? impOpt.ground_bounce_v : (impOpt.delta_v_ground_bounce_v != null ? impOpt.delta_v_ground_bounce_v : 0.01);
      /* La marge CEM manque quand le serveur n'a pas chiffré le rayonnement :
         on le dit, comme dans la branche « vigilance », au lieu d'écrire
         +60 dB ; et une marge négative n'est pas « maîtrisée ». */
      const mOpt = impOpt.cem_pire_marge_db != null ? impOpt.cem_pire_marge_db : impOpt.marge_cispr32_db;
      const cemOpt = mOpt == null ? 'champ rayonné non chiffré'
        : mOpt < 0 ? '<span style="color:#e8564a; font-weight:700;">dépassement de ' + simNb(-mOpt, 1) + ' dB de la norme CISPR 32 Classe B</span>'
        : 'émissions CEM maîtrisées (marge CISPR 32 : +' + simNb(mOpt, 1) + ' dB)';
      const zOptStr = zOpt < 0.1 ? simNb(zOpt, 3) : simNb(zOpt, 1);
      const gbOptStr = gbOpt < 0.01 ? simNb(gbOpt * 1000, 1) + ' mV' : simNb(gbOpt, 2) + ' V';
      h += '<p class="simNote" style="margin:0; color:#49c07a;">' +
           '✔ <b>Zone optimale (&le; 1,8 mm) :</b> Boucle courte' + (dOpt != null ? ' (d &le; ' + simNb(dOpt, 2) + ' mm)' : '') + ', ' +
           'inductance maîtrisée (' + simNb(lOpt, 3) + ' nH), impédance de retour Z<sub>L</sub> &approx; ' +
           zOptStr + ' &Omega;, rebond de masse &Delta;V &approx; ' +
           gbOptStr + ' et ' + cemOpt + '.' +
           '</p>';
    }
    h += '</div>';
  }

  if(nus.length){
    const dHors=nus[0].retour&&nus[0].retour.plus_proche_hors_rayon_mm;
    const rOpt=(nus[0].retour&&nus[0].retour.rayon_optimal_mm)||1.8;
    const rMax=(nus[0].retour&&nus[0].retour.rayon_mm)||5.0;
    if(dHors!=null){
      h+='<p class="simNote">· <b>Aucun via de masse dans le rayon de '+simNb(rMax,1)+' mm</b> à '+
         (nus.length>1?nus.length+" vias":"ce via")+" — le plus proche trouvé est à <b>"+
         simNb(dHors,2)+" mm</b> (trop éloigné &gt; "+simNb(rMax,1)+" mm, boucle ouverte). "+
         "Le chiffre affiché est la self d'un conducteur seul, c'est-à-dire un <b>plancher</b> "+
         "— la boucle réelle vaut davantage — et il <b>ne dépend pas du routage</b>. "+
         "Placez un via de masse de retour dans la zone optimale (&le; "+simNb(rOpt,1)+" mm) pour refermer la boucle.</p>";
    }else{
      h+='<p class="simNote">· Aucun via de masse ne referme la boucle à '+
         (nus.length>1?nus.length+" vias":"ce via")+" : le chiffre affiché est "+
         "la self d'un conducteur seul, c'est-à-dire un <b>plancher</b> — la "+
         "boucle réelle vaut davantage — et il <b>ne dépend pas du routage</b>.</p>";
    }
  }
  if(muets.length)
    h+='<p class="simNote">· Les vias de masse voisins ne sont pas envoyés par '+
       "cette page : le chiffre affiché est la self d'un conducteur seul, un "+
       "<b>plancher</b> qui ne dépend pas de leur placement.</p>";
  if(flous.length)
    h+='<p class="simNote">· L\'empilage ne déclare pas le net de ses plans : '+
       "on ne peut pas distinguer un plan de masse d'un plan d'alimentation, "+
       "et les vias de retour sont acceptés sans cette vérification. Renseigner "+
       "le net des plans lèverait le doute.</p>";

  /* LA PORTÉE SUPPOSÉE. L'IPC-2581 ne déclare pas les couches d'un perçage :
     un via enterré pris pour traversant rend une inductance trop PETITE de
     près de vingt pour cent, donc flatteuse. Le dire est tout ce qu'on peut
     faire, et c'est mieux que de rendre la visionneuse aveugle. */
  if(vias.some(t=>(t.retour||{}).portee_supposee))
    h+='<p class="simNote">· La portée des vias de masse est <b>supposée '+
       "traversante</b> : le format ne déclare pas les couches d'un perçage. "+
       "Un via enterré compté comme traversant donnerait une inductance trop "+
       "faible.</p>";

  /* LA RÉPARTITION DU COURANT, quand il y a de quoi la montrer. Elle dit
     LEQUEL des vias travaille — et donc lequel ne sert à rien là où il est. */
  const partages=vias.filter(t=>((t.retour||{}).retenus||0)>1);
  if(partages.length){
    const r=partages[0].retour;
    const parts=(r.vias||[]).filter(v=>v.retenu)
      .map(v=>simNb(v.distance_mm,2)+" mm : "+Math.round(100*v.part)+" %");
    h+='<p class="simNote">· Les vias de retour ne se partagent pas le courant '+
       "à parts égales — leur mutuelle les en empêche, et c'est pourquoi trois "+
       "vias ne divisent pas l'inductance par trois. Au tronçon "+
       partages[0].troncon+" : "+esc(parts.join(" · "))+".</p>";
  }

  return h;
}
/* ==========================================================================
   LES NOTES QUI PARLENT DU VIA LUI-MÊME, ET NON DE SON RETOUR
   --------------------------------------------------------------------------
   POURQUOI DEUX LISTES. `simRetourNotes` les portait toutes, et elles
   seraient parties ensemble quand le chemin de retour a pris son propre
   onglet. Or elles ne parlent pas de la même chose : le MOIGNON est la part
   du perçage que le signal n'emprunte pas, et l'ANTIPAD la fenêtre découpée
   dans les plans. Ce sont deux cotes du via ; elles chargent la liaison,
   elles entrent dans la cascade, et ce sont elles qui expliquent la capacité
   et la phase du tableau des discontinuités.

   Les emporter sous « Current Return Path » aurait laissé la fiche
   d'impédance montrer une capacité sans dire d'où elle vient.
   ========================================================================== */
function simViaNotes(vias){
  if(!vias.length)return "";
  let h="";
  const moignons=vias.filter(t=>((t.moignons||{}).depart)
                                ||((t.moignons||{}).arrivee));
  const flousM=vias.filter(t=>(t.moignons||{}).connu===false);
  if(moignons.length){
    const f=(moignons[0].moignons.arrivee||moignons[0].moignons.depart);
    h+='<p class="simNote">· '+
       (moignons.length>1?moignons.length+" vias laissent":"Le via laisse")+
       " un <b>moignon</b> — la part du perçage que le signal n'emprunte pas. "+
       "Il pend en circuit ouvert et charge la liaison : "+
       simNb(f.longueur_mm,3)+" mm valent "+simNb(f.capacite_fF,0)+
       " fF ici. À sa résonance quart d'onde ("+
       simNb((f.resonance_hz||0)/1e9,1)+" GHz) il la <b>court-circuite</b>. "+
       "Un via enterré ou un contre-perçage l'enlèvent.</p>";
  }
  if(flousM.length)
    h+='<p class="simNote">· La portée percée des vias n\'est pas envoyée par '+
       "cette page : on ne peut pas savoir s'ils laissent un moignon. Un via "+
       "traversant utilisé jusqu'à une couche interne et un via enterré bien "+
       "ajusté ont ici exactement la même apparence.</p>";

  /* LA FOURCHETTE D'ANTIPAD, quand les plans traversés n'ont pas la même
     règle. Le calcul prend le plus serré ; le taire donnerait un chiffre exact
     à l'air d'être le seul possible. */
  const fourchette=vias.filter(t=>(t.cotes||{}).antipad_max
                                  &&(t.cotes||{}).antipad_max>(t.cotes||{}).antipad_mm);
  if(fourchette.length){
    const c=fourchette[0].cotes;
    h+='<p class="simNote">· Les plans traversés n\'ont pas la même règle '+
       "d'isolation : l'antipad va de "+simNb(c.antipad_mm,2)+" à "+
       simNb(c.antipad_max,2)+" mm. La capacité est calculée au plus serré, "+
       "c'est-à-dire au plus capacitif.</p>";
  }
  return h;
}

function simCoplanaire(res){
  const cop=res.segments.filter(s=>s.coplanaire&&s.ecart>0);
  if(!cop.length)return "";
  const ecarts=[...new Set(cop.map(s=>s.ecart))].sort((a,b)=>a-b);
  /* « à de 0,287 à 0,293 mm » : la phrase portait déjà son « à », et la plage en
     ajoutait un second. Une fourchette se dit « entre … et … », un écart unique
     « à … » — deux tournures, pas une avec un trou dedans. */
  const quoi=ecarts.length>1
    ? "entre "+simNb(ecarts[0],3)+" et "+
      simNb(ecarts[ecarts.length-1],3)+" mm"
    : "à "+simNb(ecarts[0],3)+" mm";
  const refs=simRefListe();
  /* CE N'EST PAS UNE RÉSERVE, C'EST LE CALCUL QUI A ÉTÉ FAIT, et la phrase
     doit le dire dans cet ordre. Écrite comme un avertissement — « du cuivre
     borde la piste », « l'ignorer donnerait un chiffre trop haut » — elle se
     lisait comme un défaut de la carte, alors qu'une piste RF noyée dans un
     plan arrosé et cousu est le cas NORMAL, que c'est ce qui la fait tomber à
     l'impédance voulue, et que l'outil l'a pris en compte. Le chiffre affiché
     est celui de la carte ; c'est un calculateur de microruban ordinaire qui
     se tromperait ici, pas celui-ci. */
  let h='<p class="simNote">· Ligne <b>coplanaire</b> — le cas ordinaire sur '+
    "une carte RF arrosée : du cuivre de masse borde la piste sur sa propre "+
    "couche, "+quoi+". Ce cuivre prend une part du champ et abaisse Z₀ de "+
    "plusieurs ohms, et <b>l'impédance affichée en tient compte</b> : c'est "+
    "pour cela qu'elle décrit votre carte, là où un calculateur de microruban "+
    "ordinaire sortirait nettement plus haut sur la même piste. Chaque côté "+
    "est mesuré SÉPARÉMENT et entre dans le calcul pour ce qu'il est. "+
    "L'écart vient "+
    (SIM_ED&&SIM_ED.outil==="editeur-pcb"
      ? "de la règle d'isolation qui creuse le plan"
      : "d'une mesure sur le cuivre du fichier")+
    (refs.length?", et « masse » veut dire "+esc(refs.join(", ")):"")+
    "."+
    /* CE QUE CE CALCUL SUPPOSE est contrôlé par la note suivante, et les deux
       ne se lisent bien qu'ensemble : le cuivre latéral n'est tenu à zéro volt
       que si des vias l'y ramènent. Renvoyer explicitement évite qu'on lise
       l'une sans l'autre. */
    (SIM.couture
      ? " Ce que ce calcul suppose — que ce cuivre soit vraiment de la masse — "+
        "est contrôlé juste en dessous."
      : "")+
    "</p>";

  /* CE QUE LA DISSYMÉTRIE A CHANGÉ. Une piste dont les deux bords ne voient
     pas la même chose est le cas ordinaire dès qu'un plan s'arrête, et c'est
     précisément ce que le calcul d'avant ne savait pas prendre. Le dire avec
     le pire écart des deux côtés permet de juger si ça compte. */
  let pire=null;
  for(const s of cop){
    const g=s.ecart_g, d=s.ecart_d;
    if(!(g>0&&d>0))continue;
    const r=Math.max(g,d)/Math.min(g,d);
    if(!pire||r>pire.r)pire={r:r, g:Math.min(g,d), d:Math.max(g,d)};
  }
  if(pire&&pire.r>1.5)
    h+='<p class="simNote">· Masse <b>dissymétrique</b> : jusqu\'à '+
      simNb(pire.g,3)+" mm d'un côté contre "+simNb(pire.d,3)+
      " mm de l'autre. Les deux côtés partent au solveur tels quels — les "+
      "poser égaux, comme le faisait la version précédente, aurait fait "+
      "tomber Z₀ nettement trop bas.</p>";
  return h;
}

/* De combien la dispersion a déplacé Z₀ entre le quasi-statique et f₀ : on
   prend l'écart le plus fort de la sélection, parce que c'est celui qui décide
   si le chiffre affiché tient encore. */
function simDispersion(segments){
  let pire=null;
  for(const s of segments){
    if(!(s.z0>0)||!(s.z0_statique>0))continue;
    const e=Math.abs(s.z0-s.z0_statique)/s.z0_statique;
    if(!pire||e>pire.e)pire={e:e, s:s};
  }
  if(!pire||pire.e<0.01)return "";
  return "Dispersion (Getsinger) : à f₀ elle porte Z₀ de "+
         simNb(pire.s.z0_statique,1)+" Ω à "+simNb(pire.s.z0,1)+" Ω sur le "+
         "tronçon le plus touché, soit "+simNb(100*pire.e,1)+" %. "+
         "C'est un modèle, pas un calcul — au-delà de quelques gigahertz sur "+
         "stratifié courant, ce déplacement-là est le moins sûr du résultat.";
}

/* Les tronçons identiques qui se suivent, regroupés. « Identiques » veut dire
   même couche, même largeur, même impédance — donc la même section droite. */
function simGrouper(segments){
  const out=[];
  for(const s of segments){
    const p=out[out.length-1];
    if(p&&p.seg.couche===s.couche&&p.seg.largeur===s.largeur&&
       p.seg.z0===s.z0){
      p.n++; p.longueur+=s.longueur; continue;
    }
    out.push({seg:s, n:1, longueur:s.longueur,
              couche:s.nom_couche||("couche "+s.couche)});
  }
  return out;
}

/* ==========================================================================
   CURRENT RETURN PATH — LE CHEMIN DE RETOUR DU COURANT, POUR LUI-MÊME
   --------------------------------------------------------------------------
   POURQUOI IL SORT DE L'IMPÉDANCE. Le chemin de retour vivait en pièces
   détachées sous l'onglet « Impédance » : une colonne du tableau des
   discontinuités, quelques notes en bas de fiche, et un chevelu sur la carte.
   Trois endroits, aucun qui réponde à la question qu'on se pose vraiment —
   « par où revient le courant de ce via, et est-ce que ça se ferme ». On lisait
   une impédance et on trouvait, en marge, de quoi s'inquiéter d'autre chose.

   ET CE N'EST PAS LA MÊME QUESTION. L'impédance caractéristique est une
   propriété de la SECTION DROITE : la largeur, la hauteur au plan, le
   stratifié. Le chemin de retour est une propriété de la LIAISON VERTICALE :
   quels vias de masse entourent le via de signal, à quelle distance, et si le
   plan de référence est le même des deux côtés. Une piste parfaitement à 50 Ω
   peut avoir un retour catastrophique, et c'est précisément le cas qu'on ne
   voyait pas.

   LE CALCUL EST LE MÊME, et c'est voulu. Le serveur rend les deux dans une
   seule réponse ; changer d'onglet ne relance rien. Ce qui change est ce qu'on
   montre — et le fait que la carte peigne le chevelu ici, et la carte de
   chaleur des Z0 là-bas.
   ========================================================================== */
function simCorpsRetour(){
  /* L'éditeur PCB n'a besoin que d'un net ou d'un composant (59-boucles.js) :
     les réglages y sont repliés. La visionneuse, sans ce champ, les montre. */
  const cible=!!(SIM_ED&&SIM_ED.retour&&SIM_ED.retour.boucles);
  return (cible?'<div id="bclCibleBox"></div><details class="simAvance"><summary>Avancé</summary>':'')+
  /* LA MASSE DE RÉFÉRENCE EN TÊTE, et plus qu'ailleurs : ici elle ne déplace
     pas un résultat de quelques ohms, elle décide QUELS VIAS SONT DES VIAS DE
     RETOUR. Un net oublié dans cette liste, et le chevelu est vide. */
  '<div class="pnl-bar simRefBar" id="simRefBar"></div>'+
  /* Le retour dessiné sur la carte, juste sous la masse : il n'attend pas le
     calcul, et un panneau étroit le perdait tout en bas. */
  '<div id="simBoucles"></div>'+
  '<div class="pnl-bar simBarF">'+
    '<span class="pnl-lbl">Fréquence</span>'+
    simChamp("simFc","Fréquence de travail / fondamentale : elle ne change pas l’inductance "+
                     "de boucle, mais elle décide de ce qui compte comme long")+
    simChampUnite("simFUnite","la fréquence de travail")+
    '<span class="simGr"><span class="pnl-lbl">t<sub>r</sub></span>'+
    simChamp("simTr","Temps de montée du signal (10-90%). Détermine le spectre HF (f_knee = 0,35 / tr) "+
                     "et l’excitation de la cavité inter-plans. Vide, il est déduit de la fréquence.")+
    simChampUnite("simTrUnite","le temps de montée",SIM_UNITES_TR)+'</span>'+
    /* L'AMPLITUDE DU SIGNAL : elle entre LINÉAIREMENT dans le rayonnement de
       la boucle de retour — un facteur deux, six décibels sur le champ. */
    '<span class="simGr" id="simGrSwing"><span class="pnl-lbl">amplitude</span>'+
    simChamp("simSwing","L'amplitude crête à crête du signal (VOH − VOL, ou "+
                        "VDDIO en CMOS) : elle fixe le rayonnement de la boucle "+
                        "de retour, linéairement.")+
    simChampUnite("simSwingUnite","l'amplitude",SIM_UNITES_V)+'</span>'+
  '</div>'+
  '<div class="pnl-bar simBarF">'+
    '<span class="pnl-lbl">Bande S</span>'+
    simChamp("simF1","Début de bande, dans l'unité choisie à droite")+
    simChampUnite("simFUniteBande1","le début de la bande S")+
    '<span class="simSep">→</span>'+
    simChamp("simF2","Fin de bande, dans l'unité choisie à droite")+
    simChampUnite("simFUniteBande2","la fin de la bande S")+
    '<span class="simGr"><span class="pnl-lbl">Points</span>'+
    simChamp("simN","Nombre de points de la courbe S")+"</span>"+
  '</div>'+
  '<div class="pnl-bar simFAvertBar simBarFixe"><span id="simFAvert"></span></div>'+
  '<div class="pnl-bar simBarFixe">'+
    '<button class="tb mini on" id="simGo" title="Calculer la sélection">▶ Calculer</button>'+
    '<button class="tb mini" id="simJson" title="Le problème lui-même : il se donne au solveur en ligne de commande">.json</button>'+
    '<label class="simSuivre" title="Recalculer à chaque changement de sélection"><input type="checkbox" id="simAuto"> suivre</label>'+
  '</div>'+(cible?'</details>':'');
}

function simBrancherRetour(){
  simSaisieEcrire();
  simRefEcrire();
  if(SIM_ED&&SIM_ED.retour&&SIM_ED.retour.boucles)SIM_ED.retour.boucles(simEl("simBoucles"));
  const pose=(id,quoi,fn)=>{const e=simEl(id);if(e)e[quoi]=fn;};
  pose("simGo","onclick",simGo);
  pose("simJson","onclick",simExportJson);
  const auto=simEl("simAuto");
  if(auto){auto.checked=SIM.suivre;
           auto.onchange=function(){SIM.suivre=this.checked;};}
  /* La fréquence change le calcul : le résultat affiché ne lui correspond
     plus, et le dire vaut mieux que de laisser croire. */
  pose("simFc","oninput",function(){
    simSaisie();
    simAjusterBandePourFc();
    simFAvertEcrire();
    if(SIM.res&&!SIM.occupe){
      SIM.res=null; SIM.objets=[];
      SIM.err="La fréquence a changé : relancez le calcul.";
      simRendre(); simRepeindre();
    }
  });
  pose("simFUnite","onchange",function(){simUniteChanger(this.value,"fc");});
  pose("simSwing","oninput",function(){
    simSaisie();
    if(SIM.res&&!SIM.occupe){
      SIM.res=null; SIM.objets=[];
      SIM.err="L'amplitude a changé : relancez le calcul.";
      simRendre(); simRepeindre();
    }
  });
  pose("simSwingUnite","onchange",function(){simUniteChanger(this.value,"swing");});
  pose("simTr","oninput",function(){
    simSaisie();
    simFAvertEcrire();
    if(SIM.res&&!SIM.occupe){
      SIM.res=null; SIM.objets=[];
      SIM.err="Le temps de montée a changé : relancez le calcul.";
      simRendre(); simRepeindre();
    }
  });
  pose("simTrUnite","onchange",function(){simUniteChanger(this.value,"tr");});
  /* Les champs de bande S : début, fin, points */
  for(const id of ["simF1","simF2","simN"])
    pose(id,"oninput",function(){
      simSaisie();
      simFAvertEcrire();
      if(SIM.res&&!SIM.occupe){
        SIM.res=null; SIM.objets=[];
        SIM.err="La bande S a changé : relancez le calcul.";
        simRendre(); simRepeindre();
      }
    });
  pose("simFUniteBande1","onchange",
       function(){simUniteChanger(this.value,"bande1");});
  pose("simFUniteBande2","onchange",
       function(){simUniteChanger(this.value,"bande2");});
}

function simRendreRetour(){
  if(SIM.occupe)
    return simProgres("Les vias de la sélection, et les vias de masse qui "+
      "referment leur boucle.");
  if(SIM.err)return '<p class="simErr">'+esc(SIM.err)+"</p>";
  if(SIM.res)return simFicheRetour();
  return '<p class="simEtat">Sélectionnez une piste, puis calculez.<br>'+
    "<small>Cette analyse ne montre QUE le chemin de retour : les vias de la "+
    "sélection, les vias de masse qui referment leur boucle, et l’inductance "+
    "qui en résulte. Pour l’impédance de la piste elle-même, voir l’onglet "+
    "<b>Impédance</b>.</small></p>";
}

/* La fiche : un via par ligne, et ce que son retour vaut. */
function simFicheRetour(){
  const res=SIM.res, d=res.discontinuites||{};
  const seuls=d.vias_hors_chaine||[];
  const vias=(d.transitions||[]).concat(seuls);

  /* AUCUN VIA EST UNE RÉPONSE, pas une page vide. Une liaison qui reste sur
     une seule couche n’a pas de courant de retour vertical à chiffrer — et le
     dire vaut mieux que de laisser croire à un calcul qui n’a pas abouti. */
  if(!vias.length){
    let h='<p class="simVerdict dedans">Aucun via dans la sélection'+
          ' <span>'+esc(SIM.portee||res.net||"—")+"</span></p>";
    h+='<p class="simNote">· La sélection ne change pas de couche : le '+
       "courant revient par le plan de référence, sous la piste, et il n’y a "+
       "pas de liaison verticale à chiffrer. Le chemin de retour ne devient "+
       "une question qu’au moment où le signal traverse.</p>";
    return h;
  }

  /* LE VERDICT COMPTE CE QUI SE FERME, et rien d’autre. « 4 vias » ne dit pas
     si le courant revient ; « 3 sur 4 se referment » le dit. « boucle » dans
     la source veut dire qu’un retour la referme — « self », « self+cavite »
     veulent dire que non, et le chiffre est alors un PLANCHER. */
  const ferme=t=>String(((t.modelise||{}).inductance_source)||"")
                 .indexOf("boucle")>=0;
  const ouverts=vias.filter(t=>!ferme(t));
  const graves=vias.filter(t=>(t.retour||{}).reference_change
                              &&!(t.retour||{}).raccorde);
  const vigilances=vias.filter(t=>{
    const r=t.retour||{};
    if(!ferme(t))return false;
    if(r.statut==="vigilance")return true;
    const proche=(r.vias||[]).filter(v=>v.retenu)
                             .reduce((m,v)=>Math.min(m,v.distance_mm),Infinity);
    return isFinite(proche)&&proche>(r.rayon_optimal_mm||1.8);
  });
  let h='<p class="simVerdict '+
    (ouverts.length||graves.length?"dehors":(vigilances.length?"vigilance":"dedans"))+'">'+
    (ouverts.length
      ? ouverts.length+" via"+(ouverts.length>1?"s":"")+" sur "+vias.length+
        " sans retour identifié"
      : (vigilances.length
          ? vigilances.length+" via"+(vigilances.length>1?"s":"")+" sur "+vias.length+
            " en zone de vigilance (boucle large &gt; 1,8 mm)"
          : (vias.length>1
              ? "Les "+vias.length+" vias ont un retour identifié"
              : "Le via a un retour identifié")))+
    ' <span>'+esc(SIM.portee||res.net||"—")+" · "+
    simFreq(res.f_centre)+
    (res.temps_montee?" · t<sub>r</sub> "+simRetard(res.temps_montee):"")+"</span></p>";

  /* LA MASSE RETENUE, écrite ici et pas seulement dans la barre de commande :
     c’est elle qui décide quels perçages comptent comme retour, et une fiche
     détachée de son panneau ne se lit pas sans elle. */
  h+='<div class="simMeta"><span>'+vias.length+" via"+
     (vias.length>1?"s":"")+"</span>"+
     "<span>masse : "+esc((res.reference_nets||[]).join(", ")||
                             "non déclarée")+"</span>"+
     (seuls.length?"<span>"+seuls.length+" hors parcours</span>":"")+
     "<span>"+simNb(res.duree,2)+" s</span></div>";

  h+='<table class="simTab simTabRetour"><tr><th>Via</th>'+
     "<th>Couches</th><th>Retour</th><th>L boucle</th>"+
     "<th>Vias de masse</th></tr>";

  let rang=0;
  for(const t of vias){
    const r=t.retour||{}, m=t.modelise||{};
    const hors=t.cascade===false;
    const vIdx=rang;
    rang++;
    const estActif=(typeof SIM!=="undefined"&&SIM.viaActif===vIdx);
    /* LES VIAS DE MASSE, UN PAR UN : distance, part du courant, et lesquels
       sont écartés. C’est la seule colonne qui réponde à « que faire » —
       rapprocher, ou en ajouter un. */
    const gndVias=r.vias||[];
    const gndItems=gndVias.map(function(v, idx){
      const isGndSel=(estActif&&typeof SIM!=="undefined"&&SIM.gndViaActif===idx);
      const isVigiGnd=v.retenu&&(v.statut==="vigilance"||v.distance_mm>(r.rayon_optimal_mm||1.8));
      const cls=v.retenu?(isVigiGnd?"simVigilance":(v.part>=0.20?"z0ok":"simFaible")):"z0ko";
      const plansTip=(v.plans&&v.plans.length)?' · Connecté aux plans : '+esc(v.plans.join(', ')):'';
      return '<div class="simGndItem '+cls+(isGndSel?' simGndActif':'')+'" data-via-idx="'+vIdx+'" data-gnd-idx="'+idx+'" title="Cliquez pour isoler ce via de retour sur le PCB'+plansTip+(isVigiGnd?' [Zone de vigilance : boucle large]':'')+'">'+
             '#'+(idx+1)+' · '+simNb(v.distance_mm,2)+" mm"+
             (isVigiGnd?' <span style="color:#f59f00;font-size:9px;font-weight:700;">[vigilance]</span>':'')+
             (v.plans&&v.plans.length?' <span class="simFaible" style="font-size:9px;" title="Plans connectés : '+esc(v.plans.join(', '))+'">['+esc(v.plans.join('/'))+']</span>':'')+
             (v.retenu?" · <b>"+Math.round((v.part||0)*100)+" %</b>":" · <i>écarté</i>")+
             (v.raison?' <small title="'+esc(v.raison)+'">('+esc(v.raison)+')</small>':'')+
             '</div>';
    }).join("");
    const gndCol=gndVias.length>3
      ? '<div class="simGndScroll" title="Faites défiler pour voir tous les vias">'+
        gndItems+'</div>'
      : (gndItems||(r.plus_proche_hors_rayon_mm!=null
          ? '<span class="simFaible" title="Aucun via de masse dans le rayon de '+(r.rayon_mm||5)+' mm">aucun &le; '+(r.rayon_mm||5)+' mm<br><small style="color:#e8564a;">(plus proche à '+simNb(r.plus_proche_hors_rayon_mm,2)+' mm)</small></span>'
          : '<span class="simFaible">aucun</span>'));

    const posTxt=r.x==null?"—":(simNb(r.x,2)+" ; "+simNb(r.y,2));

    h+='<tr data-via-idx="'+vIdx+'" class="'+(estActif?'simLigneActive':'')+'" style="cursor:pointer;'+
       (estActif?'background:rgba(73,192,122,0.18);box-shadow:inset 3px 0 0 #49c07a;':'')+'" title="Cliquez pour mettre ce via en surbrillance sur le PCB">'+
       '<td><b>#'+rang+'</b>'+(hors?'<br><small class="simFaible">hors</small>':'')+
       '<br><small class="simFaible" style="font-size:9.5px;color:var(--txt-dim);white-space:nowrap;" title="Position X ; Y">'+posTxt+'</small></td>'+
       '<td><div style="font-size:11px;font-weight:600;line-height:1.2;">'+
       esc(t.nom_depart||"?")+'<br><span style="color:var(--txt-dim);font-size:9.5px;font-weight:400;">→ '+esc(t.nom_arrivee||"?")+'</span></div></td>'+
       '<td>'+simRetourCellule(t)+'</td>'+
       '<td style="text-align:right;">'+(m.inductance_nH!=null
                ? '<b>'+simNb(m.inductance_nH,3)+' nH</b><br><small class="simFaible">'+
                  esc(m.inductance_source||"")+'</small>'
                : "—")+'</td>'+
       '<td>'+gndCol+'</td></tr>';
  }
  h+="</table>";

  /* LES MÊMES NOTES QU’AVANT, mais à leur place : ici elles sont le sujet, là
     elles étaient en marge d’une fiche qui parlait d’autre chose. */
  h+=simRetourNotes(vias);
  return h;
}

/* Sélectionner un via au clic dans le tableau pour le mettre en surbrillance
   sur le PCB avec son chevelu de retour. */
function simSelectionnerVia(idx){
  if(typeof SIM==="undefined")return;
  if(SIM.viaActif===idx&&SIM.gndViaActif==null){
    SIM.viaActif=null;
    SIM.gndViaActif=null;
  }else{
    SIM.viaActif=idx;
    SIM.gndViaActif=null;
    const liens=simCheveluRes();
    const g=liens.find(item=>item.idx===idx);
    if(g&&SIM_ED&&typeof SIM_ED.centrerSurVia==="function"){
      SIM_ED.centrerSurVia(g.x, g.y);
    }
  }
  simRendre();
  if(SIM_ED&&typeof SIM_ED.redessiner==="function")SIM_ED.redessiner();
}

/* Sélectionner un via de masse précis pour le surligner seul avec son rayon */
function simSelectionnerGndVia(vIdx, gIdx){
  if(typeof SIM==="undefined")return;
  if(SIM.viaActif===vIdx&&SIM.gndViaActif===gIdx){
    SIM.gndViaActif=null;
  }else{
    SIM.viaActif=vIdx;
    SIM.gndViaActif=gIdx;
    const liens=simCheveluRes();
    const g=liens.find(item=>item.idx===vIdx);
    if(g&&g.vias&&g.vias[gIdx]&&SIM_ED&&typeof SIM_ED.centrerSurVia==="function"){
      const gv=g.vias[gIdx];
      SIM_ED.centrerSurVia(gv.x, gv.y);
    }
  }
  simRendre();
  if(SIM_ED&&typeof SIM_ED.redessiner==="function")SIM_ED.redessiner();
}

function simBrancherRetourFiche(){
  const box=simEl("simSortie");
  if(!box)return;
  box.querySelectorAll("[data-via-idx]").forEach(function(tr){
    tr.onclick=function(e){
      if(e.target&&e.target.closest&&e.target.closest(".simGndItem"))return;
      if(e.target&&(e.target.tagName==="SUMMARY"||e.target.tagName==="A"||e.target.tagName==="DETAILS"))return;
      const idx=+tr.getAttribute("data-via-idx");
      simSelectionnerVia(idx);
    };
  });
  box.querySelectorAll(".simGndItem").forEach(function(item){
    item.onclick=function(e){
      e.stopPropagation();
      const vIdx=+item.getAttribute("data-via-idx");
      const gIdx=+item.getAttribute("data-gnd-idx");
      simSelectionnerGndVia(vIdx, gIdx);
    };
  });
}

/* ==========================================================================
   IMPÉDANCE DIFFÉRENTIELLE — UNE SECTION À N CONDUCTEURS, LUE EN OHMS
   --------------------------------------------------------------------------
   CE QUE C'EST. La section à deux conducteurs résolue par
   `ligne_mom.solve_multiline` : la matrice de capacité de Maxwell [C], puis
   [L] = μ₀ε₀[C₀]⁻¹. Les modes pair et impair en sortent, donc Z différentielle
   et Z commune. La question est « ma paire fait-elle 100 Ω, sur toute sa
   longueur ? », et elle se lit en ohms.

   CE N'EST PAS LA QUESTION DU COUPLAGE, et les deux ne se lisent pas dans les
   mêmes colonnes. « Qu'est-ce que ce bus inflige à sa voisine » se lit sous
   « Crosstalk », en pour-cent, en volts et avec une abscisse le long du
   parcours. Ici, un couplage n'est pas un défaut : c'est le mode impair d'une
   paire, celui que le récepteur différentiel rejette.

   OÙ EST L'AUTRE MOITIÉ DE LA PAIRE. Elle n'est pas toujours dans la
   sélection. Les deux outils envoient donc, à côté de la géométrie
   sélectionnée, le `voisinage` : les tronçons de piste qui passent à portée.
   Le serveur les apparie (`simulation_em._scenes_paralleles`) : même couche,
   parallèles à quinze degrés près, un recouvrement réel, et un écart de
   cuivre à cuivre qui reste un écart. Un outil qui n'envoie pas de voisinage
   voit l'onglet le dire, plutôt que d'afficher une page vide qui ressemble à
   « aucun problème ».

   CE QUE CES DEUX ONGLETS NE RELANCENT PAS : le calcul. C'est la même réponse
   du serveur que celle de l'onglet « Impédance » — changer d'onglet ne coûte
   rien, et les trois fiches parlent nécessairement du même cuivre.

   LE TEMPS DE MONTÉE N'EST PAS UNE FRÉQUENCE. Il ne change ni [C] ni [L] :
   il décide de la SATURATION du bruit arrière et de l'amplitude du bruit
   avant. C'est pour cela qu'il a son champ à lui, sous l'onglet qui s'en sert,
   et qu'il n'apparaît pas sous « Impédance » où il ne voudrait rien dire.
   ========================================================================== */

function simCouplage(){
  return (SIM.res&&SIM.res.couplage)||null;
}
/* Les longements chiffrés, les plus bruyants d'abord — c'est le serveur qui
   les a triés, et il ne faut pas deux ordres pour une même liste. */
function simCouplagePaires(){
  const c=simCouplage();
  return (c&&c.paires)||[];
}
/* Ce qui manque, et pourquoi. Trois silences différents, trois phrases : le
   serveur est d'une version qui ne sait pas coupler, l'outil n'envoie pas de
   voisinage, ou il n'y a réellement rien qui longe. Les confondre ferait
   chercher un défaut de dessin là où il y a un défaut de branchement. */
function simCouplageVide(quoi){
  const c=simCouplage();
  if(!c)
    return '<p class="simEtat">Ce serveur ne rend pas de couplage.<br>'+
      "<small>La réponse ne porte pas de section « couplage » : le solveur "+
      "est d'une version antérieure à celle qui résout N conducteurs. "+
      "Relancez <code>demarrer_WEB_CAO</code> depuis ce dépôt.</small></p>";
  if(!c.voisinage)
    return '<p class="simEtat">Aucun cuivre voisin n’a été envoyé.<br>'+
      "<small>Le couplage se calcule entre la sélection et ce qui la longe ; "+
      "l’agresseur n’est jamais dans la sélection. Cet outil n’a rien joint "+
      "au problème — ou il n’y a aucune autre piste à portée sur la "+
      "couche.</small></p>";
  if(SIM.analyse==="diff" && SIM.saisie && SIM.saisie.diffPiste1 && SIM.saisie.diffPiste2){
    return '<p class="simVerdict dehors">Aucun couplage trouvé entre les deux pistes'+
      ' <span>'+esc(SIM.portee||"—")+"</span></p>"+
      '<p class="simNote">· Les pistes <b>'+esc(SIM.saisie.diffPiste1)+'</b> et <b>'+
      esc(SIM.saisie.diffPiste2)+'</b> ne se côtoient pas en parallèle sur la même couche à portée de couplage électromagnétique.<br>'+
      '<small>Vérifiez que les deux pistes sont bien sur la même couche et parallèles.</small></p>';
  }
  return '<p class="simVerdict dedans">Rien ne longe la sélection'+
    ' <span>'+esc(SIM.portee||"—")+"</span></p>"+
    '<p class="simNote">· '+c.voisinage+" tronçon(s) voisin(s) ont été "+
    "examinés, et aucun ne longe la sélection assez pour "+quoi+" : ni sur la "+
    "même couche, ni parallèle, ni assez près. C’est une réponse, pas une "+
    "absence de calcul.</p>";
}

/* Les deux nets d'un longement, dans l'ordre victime → agresseur. */
function simCoupleNoms(f){
  return esc(f.net||"?")+" ↔ "+esc(f.net_voisin||"?");
}
/* La colonne « géométrie » : ce sur quoi le chiffre a été obtenu. Sans elle,
   deux lignes du tableau qui diffèrent de vingt ohms n'ont pas d'explication
   visible — et l'explication est toujours là. */
function simCoupleGeom(f){
  return simNb(f.longueur,2)+" mm<br><small>"+
    simNb(f.largeur,3)+" / "+simNb(f.largeur_voisine,3)+" mm à "+
    simNb(f.ecart,3)+" mm"+
    (Math.abs(f.ecart-f.ecart_min)>0.005
      ? " <i>(mini "+simNb(f.ecart_min,3)+")</i>":"")+
    "</small>";
}
/* LA SECTION RÉSOLUE, ÉCRITE EN CLAIR — et c'est la moitié de la réponse.

   « 6,6 % de NEXT » ne se comprend pas sans savoir SUR QUOI il a été obtenu :
   combien de conducteurs étaient dans la matrice, à quelles positions, si une
   piste de garde y était, et à quelle distance le plan coplanaire bordait le
   groupe. C'est exactement la même raison qui a fait écrire `simSection()`
   sous l'onglet Impédance — un chiffre sans ses entrées n'est pas vérifiable.

   ON MONTRE LA COUPE, à l'échelle des positions : la sélection au centre, les
   voisines de part et d'autre, les gardes marquées, et les deux écarts au
   plan. Une piste et ses deux voisines forment UNE section à trois
   conducteurs, et il faut le voir pour comprendre pourquoi le couplage n'est
   pas celui de deux paires calculées séparément. */
/* Une garde DÉDUITE n'est pas une piste que quelqu'un a routée : la première
   sort de deux écarts mesurés, la seconde est dans le fichier. Les confondre
   ferait chercher sur la carte un cuivre qui n'y est pas sous cette forme. */
function simCoupleSection(sec){
  if(!sec)return "";
  let h='<p class="simSection"><b>SECTION RÉSOLUE</b> ';
  if(sec.raison)
    return h+'<i class="simFaible">'+esc(sec.raison)+"</i></p>";
  const bouts=[];
  if(sec.ecart_g>0)bouts.push("plan à "+simNb(sec.ecart_g,3)+" mm");
  else bouts.push('<i class="simFaible">pas de plan à portée</i>');
  /* RANGES COMME ON LES VOIT, de gauche a droite. Le serveur les rend dans
     l'ordre ou la page les a poses -- la selection d'abord, puis les voisines
     par distance croissante -- et cet ordre-la ne se lit pas comme une coupe.
     C'est le signe de x qui fait la gauche et la droite. */
  const ordre=(sec.conducteurs||[]).slice().sort((a,b)=>a.x-b.x);
  const dedans=ordre.map(function(d){
    return (d.selection?"<b>":"")+esc(d.net)+(d.selection?"</b>":"")+
           /* TENUE OU FLOTTANTE : les deux se dessinent pareil dans une coupe,
              et elles ne font PAS la même chose. Une garde cousue blinde ; une
              garde qui ne l’est pas transfère, et peut faire pire que pas de
              garde du tout. La marque est en rouge parce que c’est le seul
              cuivre de cette fiche qui RASSURE à tort quand on le regarde. */
           (d.garde
              ? (d.flottant
                   ? ' <i class="z0ko" title="Ce cuivre de masse n’est pas assez'+
                     ' cousu au plan : le plus grand trou entre deux vias y'+
                     ' atteint '+simNb(d.couture||0,1)+' mm. Il n’est donc pas'+
                     ' tenu à zéro volt — il est posé FLOTTANT, et il ne blinde'+
                     ' pas : il transfère.">garde NON COUSUE'+
                     (d.couture?' ('+simNb(d.couture,1)+' mm)':"")+'</i>'
                   : (d.interposee
                      ? ' <i class="z0ok" title="Du cuivre de masse s’interpose'+
                        ' entre la sélection et sa voisine : la page a mesuré'+
                        ' les deux dégagements, et le modèle pose la bande qui'+
                        ' reste entre les deux à zéro volt.">garde déduite</i>'
                      : ' <i class="z0ok">garde</i>'))
              : "")+
           " <i>"+simNb(d.largeur,3)+" mm @ "+
           (d.x>0?"+":"")+simNb(d.x,3)+"</i>";
  });
  if(sec.ecart_d>0)bouts.push("plan à "+simNb(sec.ecart_d,3)+" mm");
  else bouts.push('<i class="simFaible">pas de plan à portée</i>');
  h+=[bouts[0]].concat(dedans,[bouts[1]]).join(" │ ");
  h+=" · "+simTopoNom({topo:sec.topo})+", h = "+simNb(sec.h,3)+" mm, ε<sub>r</sub> "+
     simNb(sec.er,2);
  h+="</p>";
  /* CE QUI N'A PAS PU ENTRER, et pourquoi. Une voisine qui disparaît sans un
     mot se lit comme un couplage nul. */
  for(const e of (sec.ecartes||[]))
    h+='<p class="simNote">· <b>'+esc(e.net)+"</b> n’entre pas dans la "+
       "section : "+esc(e.raison)+". Son couplage n’est pas chiffré.</p>";
  /* LE PLAN ABSENT EST UNE HYPOTHÈSE, pas un fait : la page sonde jusqu'à
     trois millimètres, et au-delà elle ne rend rien. Sans plan, le couplage
     rendu est un MAJORANT. */
  if(!(sec.ecart_g>0)&&!(sec.ecart_d>0))
    h+='<p class="simNote">· Aucun plan de masse coplanaire n’a été trouvé à '+
       "portée du groupe : le couplage est calculé sans lui, donc "+
       "<b>majoré</b>. Du cuivre de masse à côté le réduit — et une piste de "+
       "garde <i>entre</i> les deux le divise.</p>";
  /* LA GARDE DÉDUITE MÉRITE SA PHRASE. Elle n'est pas dans le fichier : elle
     sort de deux écarts mesurés, et elle change le résultat d'un facteur. Qui
     lit « 0,01 % » doit savoir que c'est le cuivre de masse entre les deux
     qui le vaut, et à quelle condition. */
  const deduites=(sec.conducteurs||[]).filter(d=>d.interposee);
  if(deduites.length)
    h+='<p class="simNote">· Du cuivre de <b>masse s’interpose</b> entre la '+
       "sélection et "+(deduites.length>1?"ses voisines":"sa voisine")+" : "+
       deduites.map(d=>simNb(d.largeur,3)+" mm").join(" et ")+
       " de large, posé"+(deduites.length>1?"s":"")+" dans la section à zéro "+
       "volt. C’est lui qui fait l’essentiel du blindage, et le couplage "+
       "ci-dessous en tient compte. <b>Il le suppose tenu à zéro volt sur "+
       "toute la longueur</b> — ce qu’un plan cousu de vias fait, et ce qu’une "+
       "garde sans vias ne fait pas : sans couture, elle peut résonner et le "+
       "couplage revient.</p>";
  return h;
}
/* Toutes les sections d'un résultat, celles qui portent une ligne du tableau
   d'abord. Une seule sélection ne donne qu'une section dans le cas ordinaire —
   il y en a plusieurs quand la sélection court sur plusieurs couches. */
function simCoupleSections(){
  const c=simCouplage();
  return ((c&&c.sections)||[]).map(simCoupleSection).join("");
}

/* Le pied de fiche, commun aux deux onglets : ce que le calcul suppose. Il
   vient du serveur et non de la page — c'est lui qui sait ce qu'il a résolu. */
function simCoupleHypotheses(){
  const c=simCouplage();
  let h="";
  for(const t of ((c&&c.hypotheses)||[]))
    h+='<p class="simNote">· '+esc(t)+"</p>";
  return h;
}

/* ==========================================================================
   CE QUI LONGE PAR-DESSUS — LE COUPLAGE ENTRE COUCHES
   --------------------------------------------------------------------------
   LE SILENCE QU'ON REMPLACE. La section droite du solveur n'a qu'UN plan de
   conducteurs : elle pose tous ses rubans à la même hauteur et ne sait pas
   décrire deux pistes superposées. Ces voisines-là étaient donc écartées côté
   serveur AVANT tout calcul, et disparaissaient sans un mot — ni ligne dans le
   tableau, ni entrée dans « n'entre pas dans la section », ni avertissement.
   Un bus routé en parallèle sur deux couches adossées affichait « aucune
   voisine ne longe » : le pire cas rendu comme le meilleur.

   ON NE LES CHIFFRE TOUJOURS PAS, et ce tableau ne prétend pas le faire : il
   n'a pas de colonne de bruit, parce qu'il n'y a pas de bruit à mettre dedans.
   Il porte la GÉOMÉTRIE, qui suffit à dire où regarder — la longueur en
   regard, le décalage de cuivre à cuivre vu de dessus, et l'épaisseur de
   diélectrique entre les deux faces. Trois nombres, et le lecteur sait s'il a
   un problème.

   LES LONGEMENTS QU'UN PLAN SÉPARE NE SONT PAS LISTÉS, ils sont COMPTÉS. Un
   plan de référence entre deux couches de signal est un écran, et c'est la
   raison d'être d'un empilage : les lister ferait une alarme sur la moitié des
   cartes quatre couches, pour un empilage qui fait exactement son travail. Les
   compter dit « on a regardé », ce qui n'est pas la même chose que se taire.
   ========================================================================== */
function simCoupleSuperposes(){
  const c=simCouplage(); if(!c)return "";
  const sup=c.superposes||[], blindes=+(c.superposes_blindes||0);
  /* RIEN AU-DESSUS : on ne dit quelque chose que si l'on a VU quelque chose.
     Un empilage qui blinde mérite sa phrase — c'est un résultat, pas une
     absence —, mais une sélection qui n'a personne au-dessus n'a rien à
     apprendre à personne. */
  if(!sup.length)
    return blindes
      ? '<p class="simNote">· '+blindes+" longement(s) ont été trouvés sur "+
        "d’AUTRES couches, tous séparés de la sélection par un <b>plan de "+
        "référence</b> : le plan est un écran, ils ne couplent pas. Rien à "+
        "chiffrer, et c’est l’empilage qui le vaut.</p>"
      : "";
  let h='<p class="simSection"><b>AU-DESSUS ET AU-DESSOUS</b> '+sup.length+
        " longement"+(sup.length>1?"s":"")+" entre couches, "+
        "<i>non chiffré"+(sup.length>1?"s":"")+"</i></p>";
  h+='<table class="simTab simTabC"><tr><th>Net</th><th>Couches</th>'+
     "<th>en regard</th><th>décalage</th><th>diélectrique</th></tr>";
  for(const s of sup)
    h+="<tr><td>"+esc(s.net||"?")+"</td>"+
       "<td>"+esc(s.nom_couche||"?")+" <i>sous</i> "+
       esc(s.nom_depuis||"?")+"</td>"+
       "<td>"+simNb(s.longueur,1)+" mm</td>"+
       "<td>"+(s.decalage>0?simNb(s.decalage,3)+" mm"
                          :"<b>0</b> <i>(superposées)</i>")+"</td>"+
       "<td>"+simNb(s.hauteur,3)+" mm</td></tr>";
  h+="</table>";
  h+='<p class="simNote simAlerte">· Ces pistes-là longent la sélection '+
     "<b>par-dessus ou par-dessous</b>, sans plan entre les deux couches, et "+
     "leur couplage <b>n’est pas dans les chiffres ci-dessus</b>. Deux pistes "+
     "superposées couplent souvent PLUS que les mêmes côte à côte, d’autant "+
     "plus que le diélectrique est mince : tout ce que cette fiche annonce "+
     "est donc un <b>plancher</b> tant que ces longements existent. Routez "+
     "ces deux couches en orthogonal, décalez les pistes, ou glissez un plan "+
     "entre elles.</p>";
  h+='<p class="simNote">· Le <b>décalage</b> se compte de cuivre à cuivre vu '+
     "de dessus : zéro veut dire que les deux pistes se chevauchent en "+
     "projection, ce qui est le pire cas. Le <b>diélectrique</b> est "+
     "l’épaisseur entre les deux faces en regard, lue dans l’empilage — c’est "+
     "elle qui décide, pas la distance entre les milieux des deux cuivres.</p>";
  if(blindes)
    h+='<p class="simNote">· '+blindes+" autre(s) longement(s) entre couches "+
       "ont été trouvés mais <b>séparés par un plan de référence</b> : ils ne "+
       "sont pas listés, parce que le plan les blinde.</p>";
  return h;
}

/* ==========================================================================
   LES DEUX LÉGENDES DES CARTES DE COUPLAGE
   --------------------------------------------------------------------------
   UNE CARTE DE CHALEUR SANS LÉGENDE EST UN DESSIN. Celle des impédances en a
   une depuis toujours (`simZLegende`), et pour la même raison : le vert n'y
   veut pas dire « bon », il veut dire « trop bas ». Ici il faut dire deux
   choses de plus, qu'aucune couleur ne porte — sur QUOI la couleur est
   graduée, et ce que la carte ne prétend pas être.
   ========================================================================== */

/* Ce que le serveur a peint, tous lots confondus : la liste des tronçons
   colorés. La légende en tire ses extrêmes, pour ne pas annoncer une échelle
   que le cuivre n'atteint pas. */
function simChaleurLots(){
  const out=[];
  for(const l of simLotsPeints())
    for(const c of (simChaleurRes(l.res)||[]))if(c)out.push(c);
  return out;
}

/* LA PAIRE QUE LA CARTE A PEINTE, telle que le serveur l'a retenue : le net,
   et si c'était une paire DÉCLARÉE ou seulement la voisine la plus proche. Les
   deux ne se lisent pas pareil, et la fiche doit pouvoir le dire. */
function simCarteDiffPartenaire(){
  for(const c of simChaleurLots())
    if(c.z_diff_net)
      return {net:c.z_diff_net, declare:!!c.z_diff_declare};
  return null;
}

function simCarteDiffLegende(){
  const cible=SIM.saisie.cibleDiff, t=simZDiffTolAbs();
  const par=simCarteDiffPartenaire();
  const peints=simChaleurLots().filter(c=>c.z_diff>0);
  if(!par||!peints.length)
    return '<p class="simNote">· La carte de chaleur n’a rien à peindre : '+
      "aucun tronçon de la sélection ne longe de voisine sur assez de "+
      "longueur pour qu’une section couplée s’y résolve.</p>";
  const zs=peints.map(c=>c.z_diff);
  const dehors=zs.filter(z=>simZDiffVerdict(z)!==0).length;
  return '<p class="simSection"><b>SUR LA CARTE</b> '+
    "Z<sub>diff</sub> tronçon par tronçon, avec <b>"+esc(par.net)+"</b>"+
    (par.declare?"":" <i>(la voisine la plus proche, pas une paire déclarée)</i>")+
    " — de "+simNb(Math.min(...zs),1)+" à "+simNb(Math.max(...zs),1)+" Ω sur "+
    peints.length+" tronçon"+(peints.length>1?"s":"")+
    (dehors?", <b>"+dehors+" hors tolérance</b>":", tous dans la tolérance")+
    "</p>"+
    '<div class="simLegZ">'+
      '<span><i style="background:'+simZDiffCouleur(cible-2*t)+'"></i>'+
        "trop faible (&lt; "+simNb(cible-t,1)+" Ω)</span>"+
      '<span><i style="background:'+simZDiffCouleur(cible)+'"></i>'+
        "dans la tolérance</span>"+
      '<span><i style="background:'+simZDiffCouleur(cible+2*t)+'"></i>'+
        "trop élevé (&gt; "+simNb(cible+t,1)+" Ω)</span>"+
      '<span><i style="background:rgba(139,145,156,1)"></i>'+
        "la paire ne longe pas ici</span>"+
    "</div>"+
    '<p class="simNote">· Chaque tronçon est repris à SON écart, dans une '+
    "section à deux conducteurs : c’est pour cela que la carte n’affiche pas "+
    "partout le chiffre du tableau, qui est obtenu sur l’écart MOYEN du "+
    "longement. Le gris n’est pas une valeur nulle, c’est l’absence de "+
    "voisine — et c’est ainsi qu’on voit où la paire se sépare.</p>";
}


/* ==========================================================================
   L'ONGLET « Z DIFFÉRENTIELLE »
   ========================================================================== */
function simChampPisteDiff(id, listId, placeholder){
  return '<input id="'+id+'" type="text" class="simChamp simInputTxt" placeholder="'+esc(placeholder)+'" list="'+listId+'" autocomplete="off" spellcheck="false">';
}

/* LES DEUX PISTES D'UNE PAIRE, ÉCRITES UNE FOIS. « Z différentielle » et
   « Diagramme de l'œil » posent le même cadre, avec les mêmes identifiants : ce
   sont les mêmes champs de `SIM.saisie`, et une paire choisie sous un onglet
   l'est sous l'autre. Voir `simDiffPistesBrancher`. */
function simDiffPistesHtml(){
  return ''+
  '<div class="simDiffPistesCadre">'+
    '<div class="pnl-bar simDiffPisteLigne">'+
      '<span class="pnl-lbl simDiffLbl">Piste 1</span>'+
      '<div class="simDiffEncart">'+
        '<button class="tb mini simBtnPick" id="simDiffPick1" title="Assigner la piste/net sélectionné(e) à Piste 1">🎯</button>'+
        simChampPisteDiff("simDiffNet1", "simDiffNetsList1", "Nom du net ou recherche...")+
        '<datalist id="simDiffNetsList1"></datalist>'+
        '<button class="tb mini simBtnClear" id="simDiffClear1" title="Effacer Piste 1">✕</button>'+
      '</div>'+
    '</div>'+
    '<div class="pnl-bar simDiffPisteLigne">'+
      '<span class="pnl-lbl simDiffLbl">Piste 2</span>'+
      '<div class="simDiffEncart">'+
        '<button class="tb mini simBtnPick" id="simDiffPick2" title="Assigner la piste/net sélectionné(e) à Piste 2">🎯</button>'+
        simChampPisteDiff("simDiffNet2", "simDiffNetsList2", "Nom du net ou recherche...")+
        '<datalist id="simDiffNetsList2"></datalist>'+
        '<button class="tb mini simBtnClear" id="simDiffClear2" title="Effacer Piste 2">✕</button>'+
      '</div>'+
      '<button class="tb mini" id="simDiffSwap" title="Inverser Piste 1 et Piste 2">⇄</button>'+
    '</div>'+
  '</div>';
}

function simCorpsDiff(){
  return ''+
  '<div class="pnl-bar simRefBar" id="simRefBar"></div>'+
  '<div class="pnl-bar">'+
    '<span class="pnl-lbl">Cible Z<sub>diff</sub></span>'+
    simChamp("simZDiffCible","Impédance différentielle visée. 100 Ω pour USB "+
                             "et Ethernet, 90 Ω pour USB 2.0, 100 ou 85 Ω "+
                             "selon les normes PCIe.")+
    '<span class="simU">Ω</span>'+
    '<span class="pnl-lbl">Tolérance</span>'+
    simChamp("simZDiffTol","En pourcentage de la cible. 10 % est l'usage.")+
    '<span class="simU">%</span>'+
  '</div>'+
  simDiffPistesHtml()+
  '<div class="pnl-bar simBarFixe">'+
    '<button class="tb mini on" id="simGo" title="Calculer la paire différentielle">▶ Calculer</button>'+
    '<button class="tb mini" id="simJson" title="Le problème lui-même : il se donne au solveur en ligne de commande">.json</button>'+
    '<button class="tb mini" id="simDiffExportS2pBar" title="Télécharger le fichier Touchstone .s2p de la paire différentielle">.s2p</button>'+
    '<label class="simSuivre" title="Recalculer à chaque changement de sélection"><input type="checkbox" id="simAuto"> suivre</label>'+
  '</div>';
}

function simDiffPartenaireNom(nom){
  if(!nom)return "";
  /* l'outil hôte sait parfois la réponse — la paire déclarée dans le
     document (éditeur PCB) ou dans le fichier lu (visionneuse IPC-2581) —,
     et elle passe devant toute devinette sur le nom */
  if(SIM_ED&&typeof SIM_ED.partenaire==="function"){
    const p=SIM_ED.partenaire(nom);
    if(p&&p!==nom)return String(p);
  }
  const allNets=(SIM_ED&&typeof SIM_ED.listeNets==="function")?SIM_ED.listeNets():[];
  const set=new Set(allNets.map(n=>String(n).trim()));
  const s=String(nom).trim();

  const regles=[
    [/([_\-\.]?)N$/i, "$1P"],
    [/([_\-\.]?)P$/i, "$1N"],
    [/([_\-\.]?)DN$/i, "$1DP"],
    [/([_\-\.]?)DP$/i, "$1DN"],
    [/([_\-\.]?)DM$/i, "$1DP"],
    [/([_\-\.]?)DP$/i, "$1DM"],
    [/([_\-\.]?)TN$/i, "$1TP"],
    [/([_\-\.]?)TP$/i, "$1TN"],
    [/([_\-\.]?)RN$/i, "$1RP"],
    [/([_\-\.]?)RP$/i, "$1RN"],
    [/([_\-\.]?)MINUS$/i, "$1PLUS"],
    [/([_\-\.]?)PLUS$/i, "$1MINUS"],
    [/([_\-\.]?)\-$/, "$1+"],
    [/([_\-\.]?)\+$/, "$1-"],
    [/_N([_\-\.0-9]+)$/i, "_P$1"],
    [/_P([_\-\.0-9]+)$/i, "_N$1"]
  ];

  for(const [re, rep] of regles){
    if(re.test(s)){
      const cand=s.replace(re, rep);
      if(cand!==s){
        if(set.has(cand))return cand;
        for(const n of set){
          if(n.toLowerCase()===cand.toLowerCase())return n;
        }
      }
    }
  }
  return "";
}

/* ==========================================================================
   LE DOCUMENT D'UNE PAIRE DIFFÉRENTIELLE (PISTE 1 / PISTE 2) — un seul pour
   les deux pages. Ce qui diffère tient dans `SIM_ED.diff`, l'adaptateur :
     · `pret()` un refus si la page ne peut rien envoyer, sinon null ;
     · `pistes(nom)` les pistes du net, `selection()` les pistes sélectionnées,
       `netDe(piste)` le nom du net d'une piste (vide s'il n'en a pas) ;
     · `segments(pistes)` le parcours à envoyer (`simSegments` de la page) ;
     · `voisinsMasse(pistes, g)` le cuivre des nets de masse retenus qui
       borde la piste 1, et `masseVide()` vrai si aucun n'est retenu ;
     · `stackup()`.
   ========================================================================== */
function simDocDiff(piste1, piste2, opts){
  const P=SIM_ED.diff;
  opts=opts||(typeof simSaisie==="function"?simSaisie():{});
  const refus=P.pret();
  if(refus)return refus;
  let list1=piste1?P.pistes(piste1):[], list2=piste2?P.pistes(piste2):[];

  // Si non trouvées par nom exact mais qu'on a des pistes sélectionnées sur la carte :
  const sel=(!list1.length||!list2.length)?P.selection():[];
  if(sel.length>=2){
    const parNet=new Map();
    sel.forEach((e,i)=>{
      const n=P.netDe(e)||("anonyme_"+i);
      if(!parNet.has(n))parNet.set(n,[]);
      parNet.get(n).push(e);
    });
    const entries=[...parNet.entries()];
    if(entries.length>=2){
      if(!list1.length){list1=entries[0][1]; piste1=entries[0][0];}
      if(!list2.length){list2=entries[1][1]; piste2=entries[1][0];}
    }else if(sel.length===2){
      /* Deux pistes d'un même net : on les prend quand même, et le refus
         « même net » qui suit dit ce qui ne va pas. */
      if(!list1.length){list1=[sel[0]]; piste1=P.netDe(sel[0])||"Piste_1";}
      if(!list2.length){list2=[sel[1]]; piste2=P.netDe(sel[1])||"Piste_2";}
    }
  }

  if(!list1.length)return {
    erreur:"Piste 1 introuvable ou ne contient aucun cuivre.",
    conseil:"Sélectionnez la piste sur la carte et cliquez sur 🎯 Piste 1, ou saisissez son nom de net."
  };
  if(!list2.length)return {
    erreur:"Piste 2 introuvable ou ne contient aucun cuivre.",
    conseil:"Sélectionnez la 2ème piste sur la carte et cliquez sur 🎯 Piste 2, ou saisissez son nom de net."
  };

  const g1=P.segments(list1);
  if(!g1.envoi.length)return {erreur:"La Piste 1 ne porte aucun tronçon exploitable."};
  const g2=P.segments(list2);
  if(!g2.envoi.length)return {erreur:"La Piste 2 ne porte aucun tronçon exploitable."};

  const nom1=piste1||P.netDe(list1[0])||"Piste_1";
  const nom2=piste2||P.netDe(list2[0])||"Piste_2";

  if(String(nom1).trim().toLowerCase()===String(nom2).trim().toLowerCase()){
    const part=(typeof simDiffPartenaireNom==="function")?simDiffPartenaireNom(nom1):"";
    return {
      erreur:"Piste 1 et Piste 2 ont le même net (« "+nom1+" »).",
      conseil:"Une paire différentielle nécessite 2 pistes distinctes."+(part?" Partenaire suggéré : « "+part+" ».":"")
    };
  }

  /* Le voisinage ciblé : les segments de la Piste 2, et la masse coplanaire
     déclarée pour tenir compte des blindages. */
  const voisinage=g2.envoi.slice();
  for(const v of P.voisinsMasse(list1,g1))
    if(v.net&&v.net!==nom2)voisinage.push(v);

  const notes=[];
  if(P.masseVide())
    notes.push("Aucun net de masse retenu : le cuivre qui borde la piste sur sa propre couche n'est pas compté. Choisissez la masse dans la barre du panneau.");

  const saisie=(typeof SIM!=="undefined"&&SIM.saisie)||{};
  return {
    doc:{
      carte:SIM_ED.carte(), net:nom1,
      stackup:P.stackup([...g1.envoi,...g2.envoi]),
      geometry:{objects:g1.envoi},
      vias:g1.vias||((g1.chaine||{}).vias)||[],
      ports:[{id:1, impedance:opts.z0||50}, {id:2, impedance:opts.z02||opts.z0||50}],
      voisinage:voisinage,
      paires:[[nom1, nom2]],
      partenaire_entiere:true,   // les deux pistes sont désignées : leur différence de longueur compte
      cible_diff:opts.cibleDiff||saisie.cibleDiff||100,
      analyse:{
        f_debut:opts.f1, f_fin:opts.f2, points:opts.points,
        f_centre:opts.fc, temps_montee:opts.tr||0,
        amplitude_v:saisie.swing||0,
        z_ref_diff:opts.cibleDiff||saisie.cibleDiff||100
      }
    },
    objets:g1.objets,
    portee:nom1+" / "+nom2+" (Paire diff)",
    titre:nom1+" / "+nom2+" · Paire différentielle",
    notes:notes,
    couture:g1.couture,
    voisins:g1.voisins
  };
}

function simDiffNetlistEcrire(){
  const allNets=(SIM_ED&&typeof SIM_ED.listeNets==="function")?SIM_ED.listeNets():[];
  const sorted=[...new Set(allNets)].filter(Boolean)
    .sort((a,b)=>String(a).localeCompare(String(b),"fr",{numeric:true}));
  let opts='';
  for(const n of sorted){
    opts+='<option value="'+esc(n)+'">';
  }
  const dl1=simEl("simDiffNetsList1"), dl2=simEl("simDiffNetsList2");
  if(dl1)dl1.innerHTML=opts;
  if(dl2)dl2.innerHTML=opts;
}

function simDiffSuivreSelection(){
  if(!SIM_ED||typeof SIM_ED.netsSelectionnes!=="function")return;
  const sels=SIM_ED.netsSelectionnes();
  if(!sels||!sels.length)return;
  const e1=simEl("simDiffNet1"), e2=simEl("simDiffNet2");
  if(sels.length>=2){
    SIM.saisie.diffPiste1=sels[0];
    SIM.saisie.diffPiste2=sels[1];
    SIM.saisie.paireN=sels[1];
    if(e1)e1.value=sels[0];
    if(e2)e2.value=sels[1];
    simRendre();
  } else if(sels.length===1){
    const s0=sels[0];
    if(!SIM.saisie.diffPiste1){
      SIM.saisie.diffPiste1=s0;
      if(e1)e1.value=s0;
      if(!SIM.saisie.diffPiste2||SIM.saisie.diffPiste2===s0){
        const part=simDiffPartenaireNom(s0);
        if(part){
          SIM.saisie.diffPiste2=part;
          SIM.saisie.paireN=part;
          if(e2)e2.value=part;
        }
      }
      simRendre();
    } else if(SIM.saisie.diffPiste1!==s0){
      SIM.saisie.diffPiste2=s0;
      SIM.saisie.paireN=s0;
      if(e2)e2.value=s0;
      simRendre();
    }
  }
}

/* Les boutons et les champs du cadre des deux pistes. `apresEchange` dit ce
   que l'onglet fait quand on permute Piste 1 et Piste 2 : « Z différentielle »
   relance son calcul s'il en avait un, l'œil se contente de redessiner. */
function simDiffPistesBrancher(apresEchange){
  const pose=(id,quoi,fn)=>{const e=simEl(id);if(e)e[quoi]=fn;};
  // Bouton Capture Piste 1
  pose("simDiffPick1","onclick",function(){
    const sels=(SIM_ED&&typeof SIM_ED.netsSelectionnes==="function")?SIM_ED.netsSelectionnes():[];
    if(sels&&sels.length){
      SIM.saisie.diffPiste1=sels[0];
      const e1=simEl("simDiffNet1");
      if(e1)e1.value=sels[0];
      if(sels.length>=2){
        SIM.saisie.diffPiste2=sels[1];
        SIM.saisie.paireN=sels[1];
        const e2=simEl("simDiffNet2");
        if(e2)e2.value=sels[1];
      } else if(!SIM.saisie.diffPiste2||SIM.saisie.diffPiste2===sels[0]){
        const part=simDiffPartenaireNom(sels[0]);
        if(part){
          SIM.saisie.diffPiste2=part;
          SIM.saisie.paireN=part;
          const e2=simEl("simDiffNet2");
          if(e2)e2.value=part;
        }
      }
      if(SIM_ED&&typeof SIM_ED.astuce==="function")
        SIM_ED.astuce("🎯 Piste 1 assignée à « "+sels[0]+" »"+(SIM.saisie.diffPiste2?" (Piste 2 : « "+SIM.saisie.diffPiste2+" »)":""));
      simRendre();
    } else {
      if(SIM_ED&&typeof SIM_ED.astuce==="function")
        SIM_ED.astuce("Sélectionnez une piste sur le circuit puis cliquez sur 🎯 Piste 1.");
    }
  });

  // Bouton Capture Piste 2
  pose("simDiffPick2","onclick",function(){
    const sels=(SIM_ED&&typeof SIM_ED.netsSelectionnes==="function")?SIM_ED.netsSelectionnes():[];
    if(sels&&sels.length){
      let choisi=sels.find(n=>n!==SIM.saisie.diffPiste1);
      if(!choisi){
        choisi=simDiffPartenaireNom(SIM.saisie.diffPiste1||sels[0]);
      }
      if(choisi&&choisi!==SIM.saisie.diffPiste1){
        SIM.saisie.diffPiste2=choisi;
        SIM.saisie.paireN=choisi;
        const e2=simEl("simDiffNet2");
        if(e2)e2.value=choisi;
        if(SIM_ED&&typeof SIM_ED.astuce==="function")
          SIM_ED.astuce("🎯 Piste 2 assignée à « "+choisi+" »");
        simRendre();
      } else {
        if(SIM_ED&&typeof SIM_ED.astuce==="function")
          SIM_ED.astuce("« "+sels[0]+" » est déjà dans Piste 1. Cliquez sur la piste partenaire sur le circuit puis cliquez sur 🎯 Piste 2.");
      }
    } else {
      const part=simDiffPartenaireNom(SIM.saisie.diffPiste1);
      if(part&&part!==SIM.saisie.diffPiste1){
        SIM.saisie.diffPiste2=part;
        SIM.saisie.paireN=part;
        const e2=simEl("simDiffNet2");
        if(e2)e2.value=part;
        if(SIM_ED&&typeof SIM_ED.astuce==="function")
          SIM_ED.astuce("🎯 Piste 2 automatiquement associée au partenaire « "+part+" »");
        simRendre();
      } else if(SIM_ED&&typeof SIM_ED.astuce==="function"){
        SIM_ED.astuce("Sélectionnez la deuxième piste sur le circuit puis cliquez sur 🎯 Piste 2.");
      }
    }
  });

  // Effacer Piste 1
  pose("simDiffClear1","onclick",function(){
    SIM.saisie.diffPiste1="";
    const e1=simEl("simDiffNet1");
    if(e1)e1.value="";
    simRendre();
  });

  // Effacer Piste 2
  pose("simDiffClear2","onclick",function(){
    SIM.saisie.diffPiste2="";
    SIM.saisie.paireN="";
    const e2=simEl("simDiffNet2");
    if(e2)e2.value="";
    simRendre();
  });

  // Inverser Piste 1 et Piste 2
  pose("simDiffSwap","onclick",function(){
    const tmp=SIM.saisie.diffPiste1;
    SIM.saisie.diffPiste1=SIM.saisie.diffPiste2;
    SIM.saisie.diffPiste2=tmp;
    SIM.saisie.paireN=tmp;
    const e1=simEl("simDiffNet1"), e2=simEl("simDiffNet2");
    if(e1)e1.value=SIM.saisie.diffPiste1||"";
    if(e2)e2.value=SIM.saisie.diffPiste2||"";
    if(SIM_ED&&typeof SIM_ED.astuce==="function")
      SIM_ED.astuce("⇄ Piste 1 et Piste 2 permutées.");
    if(apresEchange)apresEchange();
    else simRendre();
  });

  // Saisie textuelle / autocomplétion
  pose("simDiffNet1","oninput",function(){
    SIM.saisie.diffPiste1=String(this.value||"").trim();
  });
  pose("simDiffNet1","onchange",function(){
    SIM.saisie.diffPiste1=String(this.value||"").trim();
    simRendre();
  });

  pose("simDiffNet2","oninput",function(){
    SIM.saisie.diffPiste2=String(this.value||"").trim();
    SIM.saisie.paireN=SIM.saisie.diffPiste2;
  });
  pose("simDiffNet2","onchange",function(){
    SIM.saisie.diffPiste2=String(this.value||"").trim();
    SIM.saisie.paireN=SIM.saisie.diffPiste2;
    simRendre();
  });
}

function simBrancherDiff(){
  simSaisieEcrire();
  simRefEcrire();
  simDiffNetlistEcrire();

  const pose=(id,quoi,fn)=>{const e=simEl(id);if(e)e[quoi]=fn;};
  pose("simGo","onclick",simGo);
  pose("simJson","onclick",simExportJson);
  pose("simDiffExportS2pBar","onclick",simDiffExportS2p);
  const auto=simEl("simAuto");
  if(auto){auto.checked=SIM.suivre;
           auto.onchange=function(){SIM.suivre=this.checked;};}
  simBrancherVoile("simVoile","z");

  for(const id of ["simZDiffCible","simZDiffTol"])
    pose(id,"oninput",function(){simSaisie();simRendre();simRepeindre();});

  simDiffPistesBrancher(function(){
    if(SIM.res&&!SIM.occupe)simGo();
    else simRendre();
  });

  simDiffSuivreSelection();
}

/* ==========================================================================
   CASCADE DE PARAMÈTRES S EN MODE MIXTE (DIFFÉRENTIEL PUR, COMMUN, CONVERSION)
   ========================================================================== */
let SIM_REPERE_DIFF=null;

function simTermeDiff(res,mode,k,i,j){
  if(!res||!res.s_diff)return [0,0];
  const list=(mode==="scc")?res.s_diff.s_cc:
             (mode==="scd")?res.s_diff.s_cd:res.s_diff.s_dd;
  if(!list||!list[k])return [0,0];
  const p=i*2+j;
  return list[k][p]||[0,0];
}

function simLireDiff(k){
  const R=SIM_REPERE_DIFF;
  if(!R||!R.res||!R.res.freqs)return null;
  const res=R.res, f=res.freqs[k], mode=SIM.modeDiffS||"sdd";
  if(mode==="scd"){
    const scd=simTermeDiff(res,"scd",k,1,0);
    const sdd=simTermeDiff(res,"sdd",k,1,0);
    return {f:f, mode:mode, scd:simDb(scd), sdd:simDb(sdd)};
  }
  const s11=simTermeDiff(res,mode,k,0,0);
  const s21=simTermeDiff(res,mode,k,1,0);
  const m=Math.hypot(s11[0],s11[1]);
  const ros=m<1?(1+m)/(1-m):Infinity;
  const zr=(mode==="scc")?(res.s_diff.z_ref_comm||25):(res.s_diff.z_ref_diff||100);
  const ar=1+s11[0], ai=s11[1], br=1-s11[0], bi=-s11[1];
  const d=br*br+bi*bi;
  const zre=d>1e-15?zr*(ar*br+ai*bi)/d:Infinity;
  const zim=d>1e-15?zr*(ai*br-ar*bi)/d:0;
  return {f:f, mode:mode, s11:simDb(s11), s21:simDb(s21), ros:ros, zre:zre, zim:zim};
}

function simLectureTexteDiff(k){
  const v=simLireDiff(k);
  if(!v)return "";
  if(v.mode==="scd"){
    return simFreq(v.f)+"  ·  Scd₂₁ (conversion) "+simNb(v.scd,1)+" dB"+
      "  ·  Sdd₂₁ "+simNb(v.sdd,1)+" dB"+
      (v.scd>-20
        ? '  ·  <span style="color:#ef4444;font-weight:bold">⚠ Dépasse seuil CEM (−20 dB)</span>'
        : '  ·  <span style="color:#10b981">✓ Conforme CEM (&lt; −20 dB)</span>');
  }
  const nom11=v.mode==="scc"?"Scc₁₁":"Sdd₁₁";
  const nom21=v.mode==="scc"?"Scc₂₁":"Sdd₂₁";
  const signe=v.zim>=0?"+ j":"− j";
  return simFreq(v.f)+"  ·  "+nom11+" "+simNb(v.s11,1)+" dB  ·  "+nom21+" "+
    simNb(v.s21,2)+" dB  ·  ROS "+(isFinite(v.ros)?simNb(v.ros,2):"∞")+
    "  ·  Z "+simNb(v.zre,1)+" "+signe+simNb(Math.abs(v.zim),1)+" Ω";
}

function simBrancherCourbeDiff(){
  const R=SIM_REPERE_DIFF;
  const zone=simEl("simDiffCurZone"), grp=simEl("simDiffCurseur"),
        txt=simEl("simDiffLecture");
  if(!R||!zone||!grp||!txt)return;
  const svg=zone.ownerSVGElement||zone.closest("svg");
  if(!svg)return;
  const pts=grp.querySelectorAll(".simCurPt");
  const trait=grp.querySelector(".simCurTrait");
  const repos=txt.innerHTML;

  const bouger=function(ev){
    const r=svg.getBoundingClientRect();
    if(!r.width)return;
    const x=(ev.clientX-r.left)*R.W/r.width;
    const u=(x-R.mg.g)/(R.W-R.mg.g-R.mg.d);
    const n=R.res.freqs.length;
    const k=Math.max(0,Math.min(n-1,Math.round(u*(n-1))));
    const v=simLireDiff(k);
    if(!v)return;
    txt.innerHTML=simLectureTexteDiff(k);
    grp.style.display="";
    const xPt=R.X(R.res.freqs[k]);
    if(trait){trait.setAttribute("x1",xPt.toFixed(1));trait.setAttribute("x2",xPt.toFixed(1));}
    if(v.mode==="scd"){
      if(pts[0]){pts[0].setAttribute("cx",xPt.toFixed(1));pts[0].setAttribute("cy",R.Y(v.scd).toFixed(1));}
    }else{
      if(pts[0]){pts[0].setAttribute("cx",xPt.toFixed(1));pts[0].setAttribute("cy",R.Y(v.s11).toFixed(1));}
      if(pts[1]){pts[1].setAttribute("cx",xPt.toFixed(1));pts[1].setAttribute("cy",R.Y(v.s21).toFixed(1));}
    }
  };
  const quitter=function(){
    grp.style.display="none";
    txt.innerHTML=repos;
  };
  zone.onmousemove=bouger;
  zone.onmouseleave=quitter;
}

function simCourbeDiff(res){
  if(!res||!res.s_diff||!res.freqs||res.freqs.length<2){SIM_REPERE_DIFF=null;return "";}
  const mode=SIM.modeDiffS||"sdd";
  const W=simLargeurTrace(), H=170, mg={g:44,d:10,h:12,b:26};
  let hi=-1e9, lo=1e9;

  let traces=[];
  if(mode==="scd"){
    traces=[{mode:"scd", i:1, j:0, nom:"Scd21 (conversion)", couleur:"#ef4444"}];
  } else if(mode==="scc"){
    traces=[
      {mode:"scc", i:0, j:0, nom:"Scc11", couleur:"var(--yellow)"},
      {mode:"scc", i:1, j:0, nom:"Scc21", couleur:"var(--blue)"}
    ];
  } else {
    traces=[
      {mode:"sdd", i:0, j:0, nom:"Sdd11", couleur:"var(--yellow)"},
      {mode:"sdd", i:1, j:0, nom:"Sdd21", couleur:"var(--blue)"}
    ];
  }

  for(const t of traces)for(let k=0;k<res.freqs.length;k++){
    const v=simDb(simTermeDiff(res,t.mode,k,t.i,t.j));
    if(v>hi)hi=v; if(v<lo)lo=v;
  }
  if(mode==="scd"){
    if(hi<-10)hi=0;
    if(lo>-60)lo=-60;
  }
  if(!isFinite(hi)||!isFinite(lo)){hi=0;lo=-60;}
  if(hi-lo<6){hi+=3;lo-=3;}
  if(hi-lo>120)lo=hi-120;

  const f0=res.freqs[0], f1=res.freqs[res.freqs.length-1];
  const X=f=>mg.g+(W-mg.g-mg.d)*((f1>f0)?(f-f0)/(f1-f0):0.5);
  const Y=v=>mg.h+(H-mg.h-mg.b)*(1-(Math.max(lo,Math.min(hi,v))-lo)/(hi-lo));

  SIM_REPERE_DIFF={res:res, W:W, H:H, mg:mg, f0:f0, f1:f1, lo:lo, hi:hi, X:X, Y:Y};

  let svg='<svg class="simCourbe simCourbeDiff" viewBox="0 0 '+W+' '+H+'" '+
          'preserveAspectRatio="xMidYMid meet" role="img" '+
          'aria-label="Paramètres S en mode mixte">';
  for(let i=0;i<=3;i++){
    const v=lo+(hi-lo)*i/3, y=Y(v);
    svg+='<line class="simGrille" x1="'+mg.g+'" y1="'+y.toFixed(1)+
         '" x2="'+(W-mg.d)+'" y2="'+y.toFixed(1)+'"/>'+
         '<text class="simCote" x="'+(mg.g-6)+'" y="'+(y+3.5).toFixed(1)+
         '" text-anchor="end">'+simNb(v,0)+"</text>";
  }
  /* Ligne de seuil CEM -20 dB en mode scd */
  if(mode==="scd" && -20>=lo && -20<=hi){
    const y20=Y(-20);
    svg+='<line class="simSeuilCEM" x1="'+mg.g+'" y1="'+y20.toFixed(1)+
         '" x2="'+(W-mg.d)+'" y2="'+y20.toFixed(1)+
         '" stroke="#ef4444" stroke-dasharray="4 3" stroke-width="1.2" opacity="0.8"/>'+
         '<text class="simCote" x="'+(W-mg.d-4)+'" y="'+(y20-4).toFixed(1)+
         '" text-anchor="end" fill="#ef4444">Seuil CEM −20 dB</text>';
  }
  /* Repère fréquence centrale f0 */
  if(res.f_centre>=f0&&res.f_centre<=f1){
    const x=X(res.f_centre);
    svg+='<line class="simFc" x1="'+x.toFixed(1)+'" y1="'+mg.h+
         '" x2="'+x.toFixed(1)+'" y2="'+(H-mg.b)+'"/>'+
         '<text class="simCote simFcTxt" x="'+(x+4).toFixed(1)+'" y="'+
         (mg.h+9)+'">f₀</text>';
  }
  svg+='<text class="simCote" x="'+mg.g+'" y="'+(H-8)+'">'+simFreq(f0)+"</text>"+
       '<text class="simCote" x="'+(W-mg.d)+'" y="'+(H-8)+
       '" text-anchor="end">'+simFreq(f1)+"</text>"+
       '<text class="simCote simUnite" x="4" y="'+(mg.h+4)+'">dB</text>';

  /* Traces */
  for(const t of traces){
    let d="";
    for(let k=0;k<res.freqs.length;k++)
      d+=(k?"L":"M")+X(res.freqs[k]).toFixed(1)+" "+
         Y(simDb(simTermeDiff(res,t.mode,k,t.i,t.j))).toFixed(1);
    svg+='<path class="simTrace" d="'+d+'" stroke="'+t.couleur+'"/>';
  }

  /* Curseur de lecture */
  svg+='<g id="simDiffCurseur" style="display:none">'+
       '<line class="simCurTrait" y1="'+mg.h+'" y2="'+(H-mg.b)+'"/>';
  for(const t of traces)
    svg+='<circle class="simCurPt" r="3.2" fill="'+t.couleur+'"/>';
  svg+="</g>"+
       '<rect id="simDiffCurZone" x="'+mg.g+'" y="'+mg.h+'" width="'+
       (W-mg.g-mg.d)+'" height="'+(H-mg.h-mg.b)+'" fill="transparent"/>';
  svg+="</svg>";

  let leg='<div class="simLeg">';
  for(const t of traces)
    leg+='<span><i style="background:'+t.couleur+'"></i>'+t.nom+"</span>";
  leg+='<span class="simLecture" id="simDiffLecture">'+
       "survolez la courbe pour lire une fréquence</span>";
  leg+="</div>";

  return svg+leg;
}

function simFicheSDiff(res){
  if(!res||!res.s_diff)return "";
  const sd=res.s_diff;
  const mode=SIM.modeDiffS||"sdd";
  const zRefDiff=sd.z_ref_diff||100;
  const zRefComm=sd.z_ref_comm||(zRefDiff/4);
  const deltaL=sd.delta_l_mm!=null?sd.delta_l_mm:0;

  let h='<div class="simSDiffBloc" style="margin-top:12px;border-top:1px solid var(--border);padding-top:10px">';
  h+='<p class="simSection" style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">'+
     '<b>Paramètres S en mode mixte ('+(mode==="sdd"?"Différentiel pur Sdd":mode==="scc"?"Mode commun Scc":"Conversion CEM Scd")+')</b>'+
     '<span style="font-size:11px;font-weight:normal;color:var(--txt-dim)">'+
     'Skew ΔL = <b>'+simNb(deltaL,3)+' mm</b> · Réf. diff <b>'+simNb(zRefDiff,0)+' Ω</b> · Réf. comm <b>'+simNb(zRefComm,1)+' Ω</b>'+
     '</span></p>';

  h+='<div class="pnl-bar" style="margin-bottom:6px;gap:6px;flex-wrap:wrap">'+
     '<span class="pnl-lbl">Mode :</span>'+
     '<button class="tb mini '+(mode==="sdd"?"on":"")+'" id="simDiffModeSdd" title="Mode différentiel pur (Sdd11 et Sdd21 sur '+simNb(zRefDiff,0)+' Ω)">Sdd (différentiel)</button>'+
     '<button class="tb mini '+(mode==="scc"?"on":"")+'" id="simDiffModeScc" title="Mode commun pur (Scc11 et Scc21 sur '+simNb(zRefComm,1)+' Ω)">Scc (commun)</button>'+
     '<button class="tb mini '+(mode==="scd"?"on":"")+'" id="simDiffModeScd" title="Conversion de mode différentiel vers commun induite par le déséquilibre/skew">Scd (conversion CEM)</button>'+
     '<button class="tb mini" id="simDiffExportS2p" style="margin-left:auto" title="Télécharger le fichier Touchstone .s2p du mode '+mode+'">📥 .s2p ('+(mode==="scc"?"scc":"sdd")+')</button>'+
     '</div>';

  h+=simCourbeDiff(res);

  if(mode==="sdd"){
    h+='<p class="simNote">· <b>Mode différentiel pur (Sdd)</b> : normalisé sur Z<sub>ref,diff</sub> = '+simNb(zRefDiff,0)+
       ' Ω. Sdd₁₁ mesure les pertes de réflexion différentielle et Sdd₂₁ l\'atténuation différentielle de la liaison.</p>';
  } else if(mode==="scc"){
    h+='<p class="simNote">· <b>Mode commun pur (Scc)</b> : normalisé sur Z<sub>ref,comm</sub> = Z<sub>ref,diff</sub> / 4 = '+simNb(zRefComm,1)+
       ' Ω. Les deux conducteurs sont excités en phase : mesure la sensibilité au bruit commun et la réflexion de mode commun.</p>';
  } else if(mode==="scd"&&sd.quatre_acces){
    /* LA PAIRE DISSYMÉTRIQUE (simulation_em 5.1.0) : Scd exact, de la
       cascade à quatre accès — et ce qui le fait. */
    h+='<p class="simNote">· <b>Conversion de mode CEM (Scd₂₁)</b>, exacte : la paire est mise en cascade brin par brin (quatre accès), '+
       'et ses dissymétries convertissent le différentiel en commun — '+esc((sd.dissymetries||[]).join(" ; ")||"cascade forcée")+
       (sd.brin_long?" ; brin le plus long : <b>"+esc(sd.brin_long)+"</b>":"")+
       '. Un niveau supérieur à <b>−20 dB</b> constitue un risque accru de rayonnement électromagnétique parasite.</p>';
  } else if(mode==="scd"){
    h+='<p class="simNote">· <b>Conversion de mode CEM (Scd₂₁)</b> : mesure la proportion d\'énergie différentielle convertie en mode commun par le déséquilibre de longueur (skew ΔL = '+
       simNb(deltaL,3)+' mm). Un niveau supérieur à <b>−20 dB</b> constitue un risque accru de rayonnement électromagnétique parasite.</p>';
  }
  if(sd.quatre_acces&&mode!=="scd")
    h+='<p class="simNote">· Paire dissymétrique ('+esc((sd.dissymetries||[]).join(" ; "))+
       ') : Sdd et Scc viennent de la cascade à quatre accès, brin par brin, conversions de mode comprises.</p>';

  h+='</div>';
  return h;
}

function simDiffExportS2p(){
  if(!SIM.res||!SIM.res.s_diff){
    SIM.err="Pas de paramètres S différentiels calculés : vérifiez la sélection de la paire.";
    simRendre();return;
  }
  const mode=SIM.modeDiffS||"sdd";
  const sd=SIM.res.s_diff;
  let txt="";
  let nomExt="";
  if(mode==="scc"){
    txt=sd.touchstone_scc;
    nomExt="-diff-scc.s2p";
  }else{
    txt=sd.touchstone_sdd;
    nomExt="-diff-sdd.s2p";
  }
  if(!txt){
    SIM.err="Fichier Touchstone non disponible pour ce mode.";
    simRendre();return;
  }
  simTelecharger(txt,simNomFichier(nomExt),"text/plain");
}

function simDiffApres(){
  const btDiff=simEl("simDiffApplyTarget");
  if(btDiff)btDiff.onclick=function(){
    const z=parseFloat(this.getAttribute("data-z"));
    if(z>0){
      SIM.saisie.cibleDiff=z;
      const inp=simEl("simZDiffCible");
      if(inp)inp.value=simNbLibre(z);
      if(SIM_ED&&typeof SIM_ED.astuce==="function")
        SIM_ED.astuce("⚡ Cible d'impédance différentielle ajustée à "+z+" Ω.");
      simRendre();simRepeindre();
    }
  };
  const pose=(id,quoi,fn)=>{const e=simEl(id);if(e)e[quoi]=fn;};
  pose("simDiffModeSdd","onclick",function(){ SIM.modeDiffS="sdd"; simRendre(); });
  pose("simDiffModeScc","onclick",function(){ SIM.modeDiffS="scc"; simRendre(); });
  pose("simDiffModeScd","onclick",function(){ SIM.modeDiffS="scd"; simRendre(); });
  pose("simDiffExportS2p","onclick",simDiffExportS2p);
  pose("simDiffExportS2pBar","onclick",simDiffExportS2p);
  simBrancherCourbeDiff();
}

function simRendreDiff(){
  if(SIM.occupe)
    return simProgres("Une section à deux conducteurs par couple de pistes "+
      "qui se longent : la matrice de Maxwell, puis les modes pair et "+
      "impair.",SIM.lots.length,SIM.lotsAttendus);
  if(SIM.err)return '<p class="simErr">'+esc(SIM.err)+"</p>";
  const p1=SIM.saisie&&SIM.saisie.diffPiste1;
  const p2=SIM.saisie&&SIM.saisie.diffPiste2;
  if(p1&&p2&&String(p1).trim().toLowerCase()===String(p2).trim().toLowerCase()){
    const part=simDiffPartenaireNom(p1);
    return '<p class="simErr" style="background:rgba(239,68,68,0.12);border:1px solid #ef4444;padding:8px 12px;border-radius:6px;">'+
      '⚠️ <b>Piste 1 et Piste 2 ont le même net (« '+esc(p1)+' »).</b><br>'+
      'Une paire différentielle nécessite 2 pistes distinctes.'+
      (part?'<br><small>💡 Partenaire suggéré : <b>'+esc(part)+'</b> (cliquez sur 🎯 Piste 2 pour l’assigner automatiquement).</small>':'')+
      '</p>';
  }
  if(!SIM.res){
    if(p1&&p2){
      return '<p class="simEtat">Paire différentielle prête à simuler : <b>'+esc(p1)+'</b> et <b>'+esc(p2)+'</b>.<br>'+
        '<small>Cliquez sur <b>▶ Calculer</b> pour lancer la simulation électromagnétique entre ces deux pistes.</small></p>';
    }
    return '<p class="simEtat">Définissez la Piste 1 et la Piste 2 ci-dessus, puis calculez.<br>'+
      '<small>Astuce : utilisez les boutons <b>🎯</b> pour capturer les pistes sélectionnées sur le circuit, ou saisissez les noms des nets avec recherche assistée.<br>'+
      'La sélection de 2 pistes sur le circuit renseigne automatiquement les deux encarts.</small></p>';
  }
  return simFicheDiff();
}

function simFicheDiff(){
  const paires=simCouplagePaires();
  if(!paires.length)return simCouplageVide("qu’une section couplée ait un sens");

  /* LES PAIRES NOMMÉES D'ABORD. Deux pistes quelconques qui se longent ONT une
     impédance différentielle — c'est une propriété de la géométrie, pas une
     intention —, mais personne ne s'en sert. Celles qui portent les suffixes
     d'une paire, ou que l'éditeur a déclarées, sont la question ; les autres
     sont un renseignement, et elles se rangent après. */
  const declarees=paires.filter(f=>f.differentielle);
  const autres=paires.filter(f=>!f.differentielle);
  const cible=SIM.saisie.cibleDiff, tol=cible*SIM.saisie.tolDiffPct/100;
  const juge=f=>(f.z_diff==null)?"":
    (Math.abs(f.z_diff-cible)<=tol?"z0ok":"z0ko");

  const dehors=declarees.filter(f=>juge(f)==="z0ko").length;
  let h='<p class="simVerdict '+(declarees.length&&!dehors?"dedans":"dehors")+'">'+
    (!declarees.length
      ? "Aucune paire différentielle reconnue"
      : (dehors
          ? dehors+" paire"+(dehors>1?"s":"")+" sur "+declarees.length+
            " hors tolérance"
          : (declarees.length>1
              ? "Les "+declarees.length+" paires sont dans la tolérance"
              : "La paire est dans la tolérance")))+
    ' <span>'+esc(SIM.portee||"—")+" · cible "+simNb(cible,0)+" ± "+
    simNb(tol,1)+" Ω</span></p>";

  /* PAS DE FRÉQUENCE DANS LE BANDEAU : elle n'entre pas dans ce calcul, et
     l'afficher à côté d'une Z différentielle laisse croire qu'elle en dépend.
     Ce qui compte ici, c'est la paire retenue — et d'où vient ce choix. */
  const partenaire=simCarteDiffPartenaire();
  h+='<div class="simMeta"><span>'+paires.length+" longement"+
     (paires.length>1?"s":"")+"</span>"+
     "<span>masse : "+esc(((SIM.res.reference_nets)||[]).join(", ")||
                             "non déclarée")+"</span>"+
     "<span>paire : "+(partenaire
        ? esc(partenaire.net)+" <small>("+
          (partenaire.declare
            ? (SIM.saisie.paireN===partenaire.net?"choisie":"reconnue")
            : "la plus proche")+")</small>"
        : "<small>aucune</small>")+"</span></div>";

  if(SIM_ED&&typeof SIM_ED.schemaInfosDiff==="function"){
    const dInfo=SIM_ED.schemaInfosDiff(partenaire?partenaire.net:null);
    if(dInfo&&dInfo.rTerm!=null){
      h+='<p class="simNote">⚡ <b>Terminaison différentielle au schéma</b> : '+
         esc(dInfo.ref)+' = <b>'+simNb(dInfo.rTerm,0)+' Ω</b>'+
         (dInfo.mpn?' ('+esc(dInfo.mpn)+')':'')+'. '+
         '<button class="tb mini" id="simDiffApplyTarget" data-z="'+dInfo.rTerm+'" '+
         'title="Aligner la cible différentielle sur la résistance du schéma">Cibler '+
         simNb(dInfo.rTerm,0)+' Ω</button></p>';
    }
  }

  const tableau=function(liste,titre){
    if(!liste.length)return "";
    let t=titre?'<p class="simSection"><b>'+esc(titre)+"</b></p>":"";
    t+='<table class="simTab simTabC"><tr><th>Nets</th>'+
       "<th>Longement</th><th>Z<sub>diff</sub></th><th>Z<sub>comm</sub></th>"+
       "<th>impair / pair</th><th>ε<sub>eff</sub></th></tr>";
    for(const f of liste){
      if(f.raison){
        t+="<tr><td>"+simCoupleNoms(f)+"</td><td>"+simCoupleGeom(f)+"</td>"+
           '<td colspan="4" class="simFaible">'+esc(f.raison)+"</td></tr>";
        continue;
      }
      t+="<tr><td>"+simCoupleNoms(f)+
         '<br><small class="simFaible">'+esc(f.nom_couche||("couche "+f.couche))+
         (f.deux_cotes?" · des deux côtés":"")+"</small></td>"+
         "<td>"+simCoupleGeom(f)+"</td>"+
         '<td class="'+juge(f)+'">'+simNb(f.z_diff,2)+" Ω</td>"+
         "<td>"+simNb(f.z_commune,2)+" Ω</td>"+
         "<td>"+simNb(f.z_impair,1)+" / "+simNb(f.z_pair,1)+" Ω</td>"+
         "<td>"+simNb(f.eps_eff_impair,3)+" / "+simNb(f.eps_eff_pair,3)+
         "</td></tr>";
    }
    return t+"</table>";
  };

  h+=simCoupleSections();
  h+=simCarteDiffLegende();
  h+=simZProfilFiche();
  h+=tableau(declarees,declarees.length&&autres.length?"Paires reconnues":"");
  if(autres.length)
    h+=tableau(autres,"Autres longements — ce ne sont pas des paires");

  if(SIM.res&&SIM.res.s_diff)
    h+=simFicheSDiff(SIM.res);

  if(!declarees.length)
    h+='<p class="simNote">· Aucun des nets qui se longent ne porte les '+
       "suffixes d’une paire (<b>_P/_N</b>, <b>+/−</b>, <b>_DP/_DM</b>) et "+
       "aucune paire n’est déclarée dans l’éditeur. Les impédances ci-dessus "+
       "restent justes — deux pistes qui se longent ONT un mode impair —, "+
       "mais rien ne dit qu’elles portent un signal différentiel. "+
       "<b>Choisissez-la vous-même</b> avec les encarts « Piste 1 » et « Piste 2 » "+
       "de l’onglet : désignez chaque piste (🎯 prend la piste sélectionnée sur la carte, ✕ "+
       "l’efface, ⇄ les échange) ; le net désigné est déclaré comme l’autre "+
       "moitié, au même titre que ceux de l’éditeur.</p>";

  /* LE MODE IMPAIR N'EST PAS LA MOITIÉ DE Z_DIFF PAR CONVENTION : la tension
     différentielle est celle qui existe ENTRE les deux conducteurs. Le dire
     évite de croire à un facteur deux d'affichage. */
  h+='<p class="simNote">· <b>Z<sub>diff</sub> = 2 Z<sub>impair</sub></b> et '+
     "<b>Z<sub>comm</sub> = Z<sub>pair</sub> / 2</b> : le facteur deux n’est "+
     "pas une convention d’affichage, c’est que la tension différentielle est "+
     "celle qui existe ENTRE les deux pistes, soit deux fois celle de chacune "+
     "au plan de symétrie.</p>";
  h+='<p class="simNote">· ε<sub>eff</sub> du mode impair est plus petit que '+
     "celui du mode pair : son champ passe entre les deux pistes, donc par "+
     "l’air. C’est ce déséquilibre qui fait exister le bruit AVANT (FEXT) — "+
     "voir l’onglet <b>Crosstalk</b> — et il n’existe pas en triplaque.</p>";
  /* TROIS CONDUCTEURS OU PLUS : Z_diff d'une paire n'a plus de sens tout seul,
     il faut dire ce qu'on a fait des autres. */
  if(((simCouplage().sections||[])[0]||{}).conducteurs &&
     simCouplage().sections.some(x=>(x.conducteurs||[]).length>2))
    h+='<p class="simNote">· La section porte plus de deux conducteurs : '+
       "chaque Z<sub>diff</sub> ci-dessus est celle de SA paire, <b>les autres "+
       "conducteurs tenus à la masse</b>. C’est une réduction exacte de la "+
       "matrice de Maxwell, mais une piste réellement terminée sur son "+
       "impédance n’est pas une piste à la masse.</p>";
  /* AVANT LES HYPOTHÈSES, PAS DEDANS : une hypothèse dit ce que le calcul
     suppose, ce bloc-ci dit ce qu'il a TROUVÉ et laissé de côté. */
  h+=simCoupleSuperposes();
  /* LES AVERTISSEMENTS DU SERVEUR, ICI AUSSI : plan non cousu, cuivre
     flottant, voisinage tronqué changent la Z_diff affichée, et ne se lisaient
     que dans l'onglet Impédance. */
  for(const a of ((SIM.res&&SIM.res.avertissements)||[]))
    h+='<p class="simNote">· '+esc(a)+"</p>";
  h+=simCoupleHypotheses();
  return h;
}


/* ==========================================================================
   LE PROFIL LE LONG DU PARCOURS — IMPÉDANCE ET Z DIFFÉRENTIELLE
   --------------------------------------------------------------------------
   CE QUI MANQUAIT. La carte de chaleur dit OÙ une piste sort de la bande, le
   tableau dit DE COMBIEN, mais il fallait les recouper de tête : « 2 × Top,
   57,3 Ω » ne dit pas quel millimètre de cuivre est en cause. Le crosstalk a
   déjà la réponse — une courbe le long du parcours et une réglette qui pose
   un point sur la vraie piste —, et c'est la même lecture qu'on donne ici aux
   deux onglets d'impédance.

   UNE ABSCISSE, CELLE DES TRONÇONS ENVOYÉS. Les outils les envoient dans
   l'ordre du parcours (`simChainerPcb`, `simChainePistes`) ; le cumul de leurs
   longueurs est donc la position le long de la piste. Sur une sélection
   ramifiée ce n'est le trajet de personne, et la fiche le dit.

   EN PAIRE DIFFÉRENTIELLE, TROIS VALEURS ET TROIS POINTS. La Z_diff est une
   propriété du COUPLE : elle se pose au milieu, entre les deux pistes. La Z₀
   de chaque piste se pose sur sa piste — et c'est leur écart qui dit laquelle
   des deux fait dériver la paire. L'abscisse est celle de la Piste 1 ; le
   point de la Piste 2 est le plus proche d'elle SUR LE CUIVRE, pas à la même
   fraction de longueur : deux pistes d'une paire n'ont presque jamais la même
   longueur, et c'est même ce que corrige un serpentin.

   LA GÉOMÉTRIE DE RECHERCHE EST CELLE DU DOCUMENT, en millimètres — les
   cordes de chaque tronçon. Celle du DESSIN appartient à l'outil : c'est
   `SIM_ED.zPoint(obj, t)` qui rend le point du cuivre, arcs compris, dans
   l'unité de son monde. Un outil qui ne le déclare pas a la courbe et la
   lecture, pas le point sur la carte.
   ========================================================================== */
const SIM_ZP_CRANS=1000;          // crans de la réglette
const SIM_ZP_ECHANT=300;          // points de la courbe de la Piste 2
const SIM_ZP_PORTEE=4.0;          // mm — au-delà, la Piste 2 ne longe pas ici
/* L'ÉCART DE Z₀ ENTRE LES DEUX PISTES à partir duquel on en nomme une. C'est
   un seuil de LECTURE, pas une norme : en deçà, les deux pistes sont réputées
   pareilles et la fiche ne désigne personne. */
const SIM_ZP_DESEQ=0.03;
/* Les couleurs d'identité des deux pistes, les mêmes sur la courbe et sur le
   cuivre : c'est ce qui dit, d'un coup d'œil, quel trait est quelle piste. */
const SIM_ZP_COUL=["#4ea1ff","#f5a524"];
const SIM_ZP_ALERTE="#ef4444";
const SIM_ZP={pos:0, profil:null, src:null, repere:null};

function simZpTroncons(lot){
  const segs=(lot.res&&lot.res.segments)||[];
  const ch=simChaleurRes(lot.res)||[];
  const doc=lot.doc||SIM.doc;
  const geo=(doc&&doc.geometry&&doc.geometry.objects)||[];
  const out=[];
  let s=0;
  segs.forEach(function(g,i){
    const l=Math.max(0,+g.longueur||0), c=ch[i]||null;
    out.push({i:i, s0:s, s1:s+l, seg:g, geo:geo[i]||null,
              z0:g.z0>0?g.z0:null,
              zd:(c&&c.z_diff>0)?c.z_diff:null,
              ecart:(c&&c.z_diff>0&&c.ecart!=null)?c.ecart:null});
    s+=l;
  });
  return {lot:lot, net:String(lot.net||(lot.res&&lot.res.net)||""),
          troncons:out, total:s};
}

/* Le tronçon sous l'abscisse s, et la fraction parcourue dedans. */
function simZpA(A,s){
  const tr=A.troncons;
  if(!tr.length)return null;
  let k=tr.length-1;
  for(let i=0;i<tr.length;i++)if(s<=tr[i].s1+1e-9){k=i;break;}
  const t=tr[k], l=t.s1-t.s0;
  return {tr:t, t:l>0?Math.max(0,Math.min(1,(s-t.s0)/l)):0.5};
}
/* Le point du document (mm) à cette fraction du tronçon. */
function simZpMm(tr,t){
  const g=tr.geo;
  if(!g||!g.start||!g.end)return null;
  return [g.start[0]+(g.end[0]-g.start[0])*t, g.start[1]+(g.end[1]-g.start[1])*t];
}
/* Le point de la Piste 2 le plus proche, SUR LA MÊME COUCHE : un tronçon de
   l'autre moitié passé sous un plan, à la verticale, n'est pas en regard. */
function simZpProjeter(B,p,couche){
  let best=null;
  for(const tr of B.troncons){
    const g=tr.geo;
    if(!g||!g.start||!g.end)continue;
    if(couche!=null&&g.layer!=null&&g.layer!==couche)continue;
    const ax=g.start[0], ay=g.start[1];
    const dx=g.end[0]-ax, dy=g.end[1]-ay, l2=dx*dx+dy*dy;
    const t=l2>1e-12?Math.max(0,Math.min(1,((p[0]-ax)*dx+(p[1]-ay)*dy)/l2)):0;
    const d=Math.hypot(ax+dx*t-p[0],ay+dy*t-p[1]);
    if(!best||d<best.d)best={tr:tr, t:t, d:d};
  }
  return (best&&best.d<=SIM_ZP_PORTEE)?best:null;
}

/* La médiane pondérée par la longueur : la Z₀ « ordinaire » de la paire, à
   laquelle on compare chaque piste. Une moyenne se laisserait tirer par le
   tronçon fautif, qui est justement celui qu'on cherche. */
function simZpMediane(liste){
  const v=liste.filter(x=>x.z>0&&x.l>0).sort((a,b)=>a.z-b.z);
  const tot=v.reduce((a,x)=>a+x.l,0);
  if(!(tot>0))return null;
  let c=0;
  for(const x of v){c+=x.l;if(c>=tot/2)return x.z;}
  return v[v.length-1].z;
}

/* LE PROFIL, construit une fois par résultat. `A` est la piste dont on suit
   l'abscisse — la seule en Impédance, la Piste 1 en paire —, `B` l'autre
   moitié quand le lot inverse existe. */
function simZProfil(){
  const quoi=simCarteQuoi();
  if(!SIM.ouvert||(quoi!=="z"&&quoi!=="zdiff"))return null;
  const lots=simLotsPeints();
  if(!lots.length)return null;
  let a=null, b=null;
  if(quoi==="z")a=lots.filter(l=>l.res===SIM.res)[0]||lots[0];
  else{
    a=lots.filter(l=>!l.inverse)[0]||lots[0];
    b=lots.filter(l=>l!==a&&l.net&&l.net!==a.net)[0]||null;
  }
  const src=SIM_ZP.src;
  if(SIM_ZP.profil&&src&&src.quoi===quoi&&src.a===a.res&&
     src.b===(b?b.res:null))
    return SIM_ZP.profil;
  const A=simZpTroncons(a);
  if(!(A.total>0))return null;
  const P={quoi:quoi, A:A, B:b?simZpTroncons(b):null, total:A.total,
           ramifie:!!(a.res.ligne&&a.res.ligne.cumuls_valides===false),
           echB:[], ref:null};
  if(P.B){
    for(let k=0;k<=SIM_ZP_ECHANT;k++){
      const s=P.total*k/SIM_ZP_ECHANT, l=simZpLire(P,s);
      P.echB.push({s:s, z0:(l.b&&l.b.tr.z0)||null});
    }
    P.ref=simZpMediane(A.troncons.concat(P.B.troncons)
                        .map(t=>({z:t.z0, l:t.s1-t.s0})));
  }
  SIM_ZP.profil=P;
  SIM_ZP.src={quoi:quoi, a:a.res, b:b?b.res:null};
  return P;
}

/* CE QUE LE CURSEUR LIT À L'ABSCISSE s : le tronçon de la Piste 1, et en
   paire celui de la Piste 2 qui lui fait face. */
function simZpLire(P,s){
  const a=simZpA(P.A,s);
  let b=null;
  if(P.B&&a){
    const p=simZpMm(a.tr,a.t);
    if(p)b=simZpProjeter(P.B,p,a.tr.geo?a.tr.geo.layer:null);
  }
  return {s:s, a:a, b:b};
}
function simZpPos(P){
  return P.total*Math.max(0,Math.min(1,SIM_ZP.pos||0));
}

/* LE VERDICT DE LA PAIRE À CET ENDROIT : laquelle des deux pistes s'écarte.
   On compare leurs Z₀ entre elles, puis chacune à la Z₀ ordinaire de la
   paire : celle qui en est la plus loin est celle qu'il faut reprendre. */
function simZpFautive(P,L){
  const z1=L.a&&L.a.tr.z0, z2=L.b&&L.b.tr.z0;
  if(!(z1>0)||!(z2>0))return null;
  const ref=P.ref>0?P.ref:(z1+z2)/2;
  const dz=z1-z2, rel=Math.abs(dz)/ref;
  let qui=0;
  if(rel>SIM_ZP_DESEQ)qui=Math.abs(z1-ref)>=Math.abs(z2-ref)?1:2;
  return {z1:z1, z2:z2, dz:dz, rel:rel, ref:ref, qui:qui};
}

function simZpClasse(v){return v===0?"z0ok":(v>0?"z0haut":"z0bas");}
function simZpEcartTxt(v,cible){
  const d=v-cible;
  return (d>=0?"+":"−")+simNb(Math.abs(d),1)+" Ω";
}

/* LA LECTURE EN TOUTES LETTRES. La carte dit où, la courbe dit combien ;
   cette ligne dit « ici, ça fait combien, et à cause de quoi ». */
function simZpLecture(P,L){
  const pos="<b>"+simNb(L.s,2)+" mm</b>";
  if(!L.a)return "";
  const tA=L.a.tr, sA=tA.seg||{};
  const couche=s=>esc(s.nom_couche||("couche "+s.couche));
  if(P.quoi==="z"){
    const v=tA.z0;
    return '<div>'+pos+" · "+couche(sA)+" · piste "+simNb(sA.largeur,3)+
      " mm"+(simTopo(sA)?" · "+esc(simTopo(sA)):"")+"</div>"+
      (v>0
        ? '<div><i style="background:'+simZCouleur(v)+'"></i>Z₀ <b>'+
          simNb(v,1)+' Ω</b> <span class="'+simZpClasse(simZVerdict(v))+'">'+
          simZpEcartTxt(v,SIM.saisie.cible)+"</span></div>"
        : '<div><span class="simFaible">Tronçon non calculé : pas de plan '+
          "de référence en face, ou couche absente de l’empilage.</span></div>");
  }
  const zd=tA.zd!=null?tA.zd:(L.b?L.b.tr.zd:null);
  const ecart=tA.ecart!=null?tA.ecart:(L.b?L.b.tr.ecart:null);
  let h='<div>'+pos+" le long de <b>"+esc(P.A.net||"Piste 1")+"</b>"+
    (ecart!=null?" · écart "+simNb(ecart,3)+" mm":"")+"</div>";
  h+=(zd>0)
    ? '<div><i style="background:'+simZDiffCouleur(zd)+'"></i>Z<sub>diff</sub> <b>'+
      simNb(zd,1)+' Ω</b> <span class="'+simZpClasse(simZDiffVerdict(zd))+'">'+
      simZpEcartTxt(zd,SIM.saisie.cibleDiff)+"</span></div>"
    : '<div><i style="background:rgba(139,145,156,1)"></i>Z<sub>diff</sub> '+
      '<span class="simFaible">— la paire ne longe pas ici</span></div>';
  const F=simZpFautive(P,L);
  const piste=(k,net,tr,sg)=>{
    const alerte=F&&F.qui===k;
    return '<div><i style="background:'+SIM_ZP_COUL[k-1]+'"></i>Piste '+k+
      " <b>"+esc(net||"?")+"</b> : "+
      (tr&&tr.z0>0
        ? "Z₀ <b"+(alerte?' class="z0ko"':"")+">"+simNb(tr.z0,1)+" Ω</b>"+
          " · piste "+simNb(sg.largeur,3)+" mm · "+couche(sg)
        : '<span class="simFaible">'+(tr?"Z₀ non calculée":
            "ne longe pas ici (rien à moins de "+simNb(SIM_ZP_PORTEE,0)+
            " mm sur la même couche)")+"</span>")+
      (alerte?' <b class="z0ko">◀ s’écarte</b>':"")+"</div>";
  };
  h+=piste(1,P.A.net,tA,sA);
  if(P.B)h+=piste(2,P.B.net,L.b?L.b.tr:null,L.b?(L.b.tr.seg||{}):{});
  else h+='<div><i style="background:'+SIM_ZP_COUL[1]+'"></i>Piste 2 : '+
    '<span class="simFaible">Z₀ non calculée — relancez le calcul pour '+
    "l’obtenir.</span></div>";
  if(F)
    h+='<div>ΔZ₀ <b>'+simNb(Math.abs(F.dz),1)+" Ω</b> ("+
      simNb(100*F.rel,1)+" %) — "+
      (F.qui
        ? '<b class="z0ko">'+esc(F.qui===1?P.A.net:P.B.net)+
          "</b> s’écarte de la Z₀ ordinaire de la paire ("+simNb(F.ref,1)+" Ω)"
        : "les deux pistes sont équilibrées ici")+"</div>";
  return h;
}

/* LA FIGURE. Un graphe en Impédance ; deux en paire, l'un au-dessus de
   l'autre et sur le même axe : la Z_diff avec sa bande, puis la Z₀ de chaque
   piste. Les empiler sur une seule échelle écraserait l'écart entre les deux
   pistes — trois ohms sous une échelle qui monte à cent dix — alors que c'est
   lui qu'on vient chercher. */
function simZpFigure(P){
  const W=simLargeurTrace(), MG=44, MD=10, LW=W-MG-MD;
  const GH=100, GAP=24, HAUT=16, BAS=32;
  const cles=P.quoi==="z"?["z"]:["zd","z0"];
  const H=HAUT+cles.length*GH+(cles.length-1)*GAP+BAS;
  const X=s=>MG+LW*(P.total>0?Math.max(0,Math.min(P.total,s))/P.total:0);
  const tA=P.A.troncons;
  const traces=[];
  let svg='<svg class="simCourbe simZp" viewBox="0 0 '+W+" "+H+'" '+
          'preserveAspectRatio="xMidYMid meet" role="img" '+
          'aria-label="Impédance le long du parcours">';
  cles.forEach(function(cle,g){
    const y0=HAUT+g*(GH+GAP);
    const vals=[];
    let cible=null, tol=0, titre="";
    if(cle==="z"){
      tA.forEach(t=>{if(t.z0>0)vals.push(t.z0);});
      cible=SIM.saisie.cible; tol=simZTolAbs(); titre="Z₀ (Ω)";
    }else if(cle==="zd"){
      tA.forEach(t=>{if(t.zd>0)vals.push(t.zd);});
      cible=SIM.saisie.cibleDiff; tol=simZDiffTolAbs();
      titre="Z diff (Ω)";
    }else{
      tA.forEach(t=>{if(t.z0>0)vals.push(t.z0);});
      P.echB.forEach(e=>{if(e.z0>0)vals.push(e.z0);});
      titre="Z₀ de chaque piste (Ω)";
    }
    if(cible>0){vals.push(cible-tol,cible+tol);}
    if(P.ref>0&&cle==="z0")vals.push(P.ref);
    let lo=vals.length?Math.min(...vals):0, hi=vals.length?Math.max(...vals):1;
    const marge=Math.max(1,(hi-lo)*0.12);
    lo-=marge; hi+=marge;
    const Y=v=>y0+GH*(1-(Math.max(lo,Math.min(hi,v))-lo)/(hi-lo));
    for(let i=0;i<=2;i++){
      const v=lo+(hi-lo)*i/2, y=Y(v);
      svg+='<line class="simGrille" x1="'+MG+'" y1="'+simXY(y)+'" x2="'+
           (W-MD)+'" y2="'+simXY(y)+'"/>'+
           '<text class="simCote" x="'+(MG-6)+'" y="'+simXY(y+3.5)+
           '" text-anchor="end">'+simNb(v,0)+"</text>";
    }
    /* LA BANDE DE TOLÉRANCE EN FOND : c'est elle qu'on regarde d'abord, et la
       courbe se juge à ce qu'elle en sort. */
    if(cible>0){
      svg+='<rect class="simZpBande" x="'+MG+'" y="'+simXY(Y(cible+tol))+
           '" width="'+LW+'" height="'+simXY(Math.max(0,Y(cible-tol)-Y(cible+tol)))+'"/>'+
           '<line class="simZpCible" x1="'+MG+'" y1="'+simXY(Y(cible))+'" x2="'+
           (W-MD)+'" y2="'+simXY(Y(cible))+'"/>';
    }
    if(P.ref>0&&cle==="z0")
      svg+='<line class="simZpCible" x1="'+MG+'" y1="'+simXY(Y(P.ref))+'" x2="'+
           (W-MD)+'" y2="'+simXY(Y(P.ref))+'"><title>'+
           esc("Z₀ ordinaire de la paire : "+simNb(P.ref,1)+" Ω")+"</title></line>";
    svg+='<text class="simCote simZpTitre" x="'+(MG+4)+'" y="'+(y0-4)+'">'+
         titre+"</text>";
    /* LES PALIERS DE LA PISTE 1, chacun à la couleur de son verdict en
       Impédance et en Z_diff — la couleur de la carte —, à la couleur
       d'identité de la piste pour les Z₀ d'une paire. */
    const cleA=cle==="zd"?"zd":"z0";
    const coul=v=>cle==="z"?simZCouleur(v):
                  (cle==="zd"?simZDiffCouleur(v):SIM_ZP_COUL[0]);
    let prec=null;
    for(const t of tA){
      const v=t[cleA];
      if(!(v>0)){prec=null;continue;}
      const x0=X(t.s0), x1=X(t.s1), y=Y(v);
      if(prec)svg+='<line class="simZpLien" x1="'+simXY(x0)+'" y1="'+
                   simXY(prec)+'" x2="'+simXY(x0)+'" y2="'+simXY(y)+'"/>';
      svg+='<line class="simZpPalier" x1="'+simXY(x0)+'" y1="'+simXY(y)+
           '" x2="'+simXY(Math.max(x1,x0+0.8))+'" y2="'+simXY(y)+
           '" stroke="'+coul(v)+'"/>';
      prec=y;
    }
    traces.push({id:"simZpPt-"+traces.length, Y:Y,
                 val:L=>L.a?L.a.tr[cleA]:null,
                 coul:L=>{const v=L.a?L.a.tr[cleA]:null;
                          return v>0?coul(v):"transparent";}});
    /* LA PISTE 2, projetée : sa Z₀ en face de chaque point de la Piste 1. */
    if(cle==="z0"&&P.B){
      let d="", ouvert=false;
      for(const e of P.echB){
        if(!(e.z0>0)){ouvert=false;continue;}
        d+=(ouvert?"L":"M")+simXY(X(e.s))+" "+simXY(Y(e.z0));
        ouvert=true;
      }
      if(d)svg+='<path class="simTrace" d="'+d+'" stroke="'+SIM_ZP_COUL[1]+'"/>';
      traces.push({id:"simZpPt-"+traces.length, Y:Y,
                   val:L=>L.b?L.b.tr.z0:null, coul:()=>SIM_ZP_COUL[1]});
    }
  });
  const yBas=HAUT+cles.length*GH+(cles.length-1)*GAP;
  for(let k=0;k<=4;k++){
    const x=MG+k*LW/4;
    svg+='<text class="simCote" x="'+simXY(x)+'" y="'+(yBas+13)+
         '" text-anchor="'+(k===0?"start":(k===4?"end":"middle"))+'">'+
         simNb(P.total*k/4,1)+"</text>";
  }
  svg+='<text class="simCote" x="'+simXY(MG+LW/2)+'" y="'+(yBas+26)+
       '" text-anchor="middle">'+esc("position le long de "+
         (P.A.net||"la piste")+" (mm)")+"</text>";
  /* LE CURSEUR, PAR-DESSUS TOUT. SEULE LA RÉGLETTE LE DÉPLACE, comme au
     crosstalk : une courbe qui le suivrait au survol le ferait bouger à
     chaque passage de la souris, et le point posé sur le cuivre avec lui. */
  const L=simZpLire(P,simZpPos(P)), xc=X(L.s);
  svg+='<line id="simZpCur" class="simZpCur" x1="'+simXY(xc)+'" y1="'+
       (HAUT-4)+'" x2="'+simXY(xc)+'" y2="'+yBas+'"/>';
  for(const t of traces){
    const v=t.val(L);
    svg+='<circle id="'+t.id+'" class="simCurPt" r="3.4" cx="'+simXY(xc)+
         '" cy="'+simXY(v>0?t.Y(v):0)+'" fill="'+t.coul(L)+'"'+
         (v>0?"":' style="display:none"')+"/>";
  }
  svg+="</svg>";
  SIM_ZP.repere={P:P, W:W, X:X, traces:traces};
  return svg;
}

/* LE BLOC ENTIER : le titre, la figure, la réglette, la lecture. Vide quand il
   n'y a rien à tracer — une fiche sans profil vaut mieux qu'un cadre vide. */
function simZProfilFiche(){
  SIM_ZP.repere=null;
  const P=simZProfil();
  if(!P)return "";
  const L=simZpLire(P,simZpPos(P));
  const cran=Math.round(Math.max(0,Math.min(1,SIM_ZP.pos||0))*SIM_ZP_CRANS);
  let h='<div class="simZpBloc"><p class="simSection"><b>LE LONG DU PARCOURS</b> '+
    (P.quoi==="z"
      ? "Z₀ tronçon par tronçon. La réglette pose un point sur la piste, à "+
        "l’abscisse lue."
      : "Z<sub>diff</sub> et Z₀ de chaque piste. La réglette pose un point sur "+
        "chaque piste et un au milieu, pour la Z<sub>diff</sub> : "+
        "la piste dont la Z₀ s’écarte est celle qui fait dériver la paire.")+
    "</p>";
  if(P.quoi==="zdiff")
    h+='<div class="simLeg">'+
      '<span><i style="background:'+SIM_ZP_COUL[0]+'"></i>Piste 1 '+
        esc(P.A.net||"")+"</span>"+
      '<span><i style="background:'+SIM_ZP_COUL[1]+'"></i>Piste 2 '+
        esc(P.B?P.B.net:"—")+"</span>"+
      (P.ref>0?'<span><i style="background:var(--txt-dim)"></i>Z₀ ordinaire '+
        "de la paire "+simNb(P.ref,1)+" Ω</span>":"")+"</div>";
  h+=simZpFigure(P);
  h+='<div class="simXtRegle"><label for="simZpPos">Position</label>'+
     '<input type="range" id="simZpPos" min="0" max="'+SIM_ZP_CRANS+
     '" step="1" value="'+cran+'" title="'+esc(
       "Le point lu partout à la fois : sur les courbes, et sur le cuivre — "+
       "un viseur s'y promène, à l'abscisse exacte du parcours.")+'">'+
     '<span id="simZpPosVal">'+simNb(L.s,2)+" mm</span></div>"+
     '<div class="simXtLect" id="simZpLect">'+simZpLecture(P,L)+"</div>";
  if(P.ramifie)
    h+='<p class="simNote">· La sélection se ramifie : l’abscisse cumule les '+
       "tronçons dans l’ordre d’envoi, elle ne suit le trajet d’aucun front.</p>";
  return h+"</div>";
}

/* LE CURSEUR SE DÉPLACE SANS QUE LA FICHE NE SE REDESSINE — comme celui du
   crosstalk : un trait, quelques cercles, la lecture. Le canevas, lui, se
   repeint, et seulement si le cran a vraiment changé. */
function simZpPoser(frac){
  const R=SIM_ZP.repere;
  if(!R)return;
  const cran=Math.round(Math.max(0,Math.min(1,frac||0))*SIM_ZP_CRANS);
  const avant=SIM_ZP.pos;
  SIM_ZP.pos=cran/SIM_ZP_CRANS;
  const L=simZpLire(R.P,simZpPos(R.P)), x=R.X(L.s);
  const trait=simEl("simZpCur");
  if(trait){trait.setAttribute("x1",simXY(x));trait.setAttribute("x2",simXY(x));}
  for(const t of R.traces){
    const e=simEl(t.id);
    if(!e)continue;
    const v=t.val(L);
    if(v>0){
      e.setAttribute("cx",simXY(x)); e.setAttribute("cy",simXY(t.Y(v)));
      e.setAttribute("fill",t.coul(L)); e.style.display="";
    }else e.style.display="none";
  }
  const r=simEl("simZpPos");
  if(r&&+r.value!==cran)r.value=String(cran);
  const pv=simEl("simZpPosVal");
  if(pv)pv.textContent=simNb(L.s,2)+" mm";
  const l=simEl("simZpLect");
  if(l)l.innerHTML=simZpLecture(R.P,L);
  if(avant!==SIM_ZP.pos&&SIM_ED&&typeof SIM_ED.redessiner==="function")
    SIM_ED.redessiner();
}
function simZpBrancher(){
  const R=SIM_ZP.repere;
  const r=simEl("simZpPos");
  if(!R||!r)return;
  r.oninput=function(){simZpPoser(+this.value/SIM_ZP_CRANS);};
}

/* CE QUE LE CANEVAS PEINT : un viseur par piste, et en paire un losange au
   milieu pour la Z_diff. Les points viennent de l'outil (`zPoint`) : le
   document ne porte que des cordes, et un point pris sur la corde d'un arc
   tomberait à côté du cuivre. */
function simZCurseurMarques(){
  if(!SIM_ED||typeof SIM_ED.zPoint!=="function")return [];
  const P=simZProfil();
  if(!P)return [];
  const L=simZpLire(P,simZpPos(P));
  if(!L.a)return [];
  const pt=(lot,tr,t)=>{
    const o=(lot.objets||[])[tr.i];
    const p=o?SIM_ED.zPoint(o,t):null;
    return (p&&isFinite(p[0])&&isFinite(p[1]))?p:null;
  };
  const pa=pt(P.A.lot,L.a.tr,L.a.t);
  const out=[];
  if(P.quoi==="z"){
    const v=L.a.tr.z0;
    if(pa)out.push({role:"seul", x:pa[0], y:pa[1],
                    couleur:v>0?simZCouleur(v):"rgba(139,145,156,1)",
                    texte:v>0?"Z₀ "+simNb(v,1)+" Ω":"non calculé"});
    return out;
  }
  const F=simZpFautive(P,L);
  const pb=(P.B&&L.b)?pt(P.B.lot,L.b.tr,L.b.t):null;
  const z1=L.a.tr.z0, z2=L.b?L.b.tr.z0:null;
  if(pa)out.push({role:"p1", x:pa[0], y:pa[1], couleur:SIM_ZP_COUL[0],
                  alerte:!!(F&&F.qui===1),
                  texte:z1>0?simNb(z1,1)+" Ω":"—"});
  if(pb)out.push({role:"p2", x:pb[0], y:pb[1], couleur:SIM_ZP_COUL[1],
                  alerte:!!(F&&F.qui===2),
                  texte:z2>0?simNb(z2,1)+" Ω":"—"});
  if(pa&&pb){
    const zd=L.a.tr.zd!=null?L.a.tr.zd:L.b.tr.zd;
    out.push({role:"centre", x:(pa[0]+pb[0])/2, y:(pa[1]+pb[1])/2,
              couleur:zd>0?simZDiffCouleur(zd):"rgba(139,145,156,1)",
              texte:zd>0?"Zdiff "+simNb(zd,1)+" Ω":"Zdiff —"});
  }
  return out;
}

/* LE DESSIN, EN PIXELS D'ÉCRAN. `w2e` fait passer du monde de l'outil aux
   pixels CSS du canevas : le viseur et ses étiquettes gardent leur taille quel
   que soit le zoom — un repère qui grossit finit par cacher le millimètre de
   piste qu'il désigne. Même dessin que le viseur du crosstalk : cerne sombre,
   anneau de couleur, cœur blanc. */
function simZPeindreCurseur(c,dpr,w2e){
  const m=simZCurseurMarques();
  if(!m.length)return;
  const E=m.map(q=>{const e=w2e(q.x,q.y);return Object.assign({ex:e[0],ey:e[1]},q);});
  const de=r=>E.filter(q=>q.role===r)[0]||null;
  const p1=de("p1"), p2=de("p2"), ctr=de("centre");
  c.save();
  c.setTransform(dpr,0,0,dpr,0,0);
  c.lineCap="round"; c.lineJoin="round";
  if(p1&&p2){
    c.setLineDash([3,3]);
    c.strokeStyle="rgba(0,0,0,0.6)"; c.lineWidth=3;
    c.beginPath(); c.moveTo(p1.ex,p1.ey); c.lineTo(p2.ex,p2.ey); c.stroke();
    c.strokeStyle="rgba(255,255,255,0.85)"; c.lineWidth=1.2;
    c.beginPath(); c.moveTo(p1.ex,p1.ey); c.lineTo(p2.ex,p2.ey); c.stroke();
    c.setLineDash([]);
  }
  const R=5.5;
  for(const q of E){
    if(q.role==="centre")continue;
    if(q.alerte){
      c.strokeStyle=SIM_ZP_ALERTE; c.lineWidth=2;
      c.beginPath(); c.arc(q.ex,q.ey,R+4,0,6.2832); c.stroke();
    }
    c.strokeStyle="rgba(0,0,0,0.6)"; c.lineWidth=3.2;
    c.beginPath(); c.arc(q.ex,q.ey,R,0,6.2832); c.stroke();
    c.strokeStyle=q.couleur; c.lineWidth=2;
    c.beginPath(); c.arc(q.ex,q.ey,R,0,6.2832); c.stroke();
    c.fillStyle="#fff";
    c.beginPath(); c.arc(q.ex,q.ey,2.3,0,6.2832); c.fill();
  }
  if(ctr){
    const d=5;
    c.beginPath();
    c.moveTo(ctr.ex,ctr.ey-d); c.lineTo(ctr.ex+d,ctr.ey);
    c.lineTo(ctr.ex,ctr.ey+d); c.lineTo(ctr.ex-d,ctr.ey); c.closePath();
    c.fillStyle=ctr.couleur; c.fill();
    c.strokeStyle="rgba(0,0,0,0.7)"; c.lineWidth=1.4; c.stroke();
  }
  /* LES ÉTIQUETTES S'ÉCARTENT DE LA PAIRE : celle de chaque piste vers
     l'extérieur, celle de la Z_diff le long des pistes. Posées toutes trois du
     même côté, elles se recouvriraient dès que l'écart tient en quelques
     pixels — c'est-à-dire en vue d'ensemble. */
  c.font="600 11px \"JetBrains Mono\",\"SF Mono\",Consolas,\"Roboto Mono\",monospace";
  c.textAlign="center"; c.textBaseline="middle";
  const etiquette=(q,vx,vy)=>{
    const n=Math.hypot(vx,vy)||1; vx/=n; vy/=n;
    const w=c.measureText(q.texte).width+10, h=16;
    const dist=R+8+Math.max(Math.abs(vx)*w/2,Math.abs(vy)*h/2);
    const cx=q.ex+vx*dist, cy=q.ey+vy*dist;
    c.fillStyle="rgba(15,16,18,0.9)";
    c.fillRect(cx-w/2,cy-h/2,w,h);
    c.strokeStyle=q.alerte?SIM_ZP_ALERTE:q.couleur; c.lineWidth=1.2;
    c.strokeRect(cx-w/2,cy-h/2,w,h);
    c.fillStyle="#e6e8ec";
    c.fillText(q.texte,cx,cy+0.5);
  };
  if(p1&&p2){
    let dx=p2.ex-p1.ex, dy=p2.ey-p1.ey;
    if(Math.hypot(dx,dy)<1){dx=1;dy=0;}
    etiquette(p1,-dx,-dy);
    etiquette(p2,dx,dy);
    if(ctr){
      /* La perpendiculaire à la paire, du côté du haut de l'écran. */
      let nx=-dy, ny=dx;
      if(ny>0||(ny===0&&nx<0)){nx=-nx;ny=-ny;}
      etiquette(ctr,nx,ny);
    }
  }else for(const q of E)etiquette(q,0.7,-0.7);
  c.restore();
}

/* ===========================================================================
   L'ANALYSE « BUS SYNCHRONE » (Timing Closure : Setup & Hold)
   
   Vérification physique de la fermeture temporelle d'un bus synchrone nommé :
   temps de vol réels de transmission, skews relatifs aux horloges,
   marges d'établissement (Setup Slack) et de maintien (Hold Slack),
   détection des violations et calcul d'allongement par serpentins.
   =========================================================================== */
const SIM_BUS_PROTOCOLES={
  spi:{
    nom:"SPI (Synchrone)",
    court:"SPI",
    methode:"timing",
    fenetre:"front",
    freq:25,
    tsu:3.0,
    th:1.5,
    tcoMin:1.5,
    tcoMax:7.0,
    rpu:4.7,
    baud:115200,
    desc:"Bus synchrone 4 fils (SCK, MOSI, MISO, CS). Vérification des skews d'aller et aller-retour."
  },
  qspi:{
    nom:"QSPI Flash (Rapide)",
    court:"QSPI",
    methode:"timing",
    fenetre:"front",
    freq:100,
    tsu:1.5,
    th:0.8,
    tcoMin:1.2,
    tcoMax:3.5,
    rpu:4.7,
    baud:115200,
    desc:"Quad-SPI Flash haute vitesse. Skew strict sur les 4 lignes de données IO0..IO3."
  },
  i2c:{
    nom:"I2C (Open-Drain)",
    court:"I2C",
    methode:"i2c",
    freq:0.4,
    tsu:0.1,
    th:0,
    tcoMin:0,
    tcoMax:0.9,
    rpu:4.7,
    baud:115200,
    desc:"Bus open-drain 2 fils (SCL, SDA). Vérification de la capacité parasite et du temps de montée RC."
  },
  uart:{
    nom:"UART Asynchrone",
    court:"UART",
    methode:"uart",
    freq:0.1152,
    tsu:0,
    th:0,
    tcoMin:0,
    tcoMax:0,
    rpu:4.7,
    baud:115200,
    desc:"Liaison série point-à-point (TX, RX). Vérification de l'intégrité de signal et dégradation de front."
  },
  rgmii:{
    nom:"RGMII Gigabit (125 MHz)",
    court:"RGMII",
    methode:"timing",
    fenetre:"ddr",
    freq:125,
    tsu:1.0,
    th:0.8,
    tcoMin:-0.5,
    tcoMax:0.5,
    rpu:4.7,
    baud:115200,
    desc:"Bus Ethernet source-synchrone DDR 125 MHz. Skew horloge/données critique."
  },
  sdram:{
    nom:"SDRAM / DDR",
    court:"SDRAM",
    methode:"timing",
    freq:133,
    tsu:1.5,
    th:0.8,
    tcoMin:1.5,
    tcoMax:5.4,
    rpu:4.7,
    baud:115200,
    desc:"Bus mémoire synchrone. Vérification de l'alignement des temps de vol."
  },
  custom:{
    nom:"Manuel / Expert",
    court:"MANUEL",
    methode:"timing",
    freq:50,
    tsu:2.0,
    th:1.0,
    tcoMin:1.0,
    tcoMax:5.0,
    rpu:4.7,
    baud:115200,
    desc:"Paramétrage entièrement libre de la fréquence et des contraintes d'émission/réception."
  }
};

const SIM_BUS={
  nom:"Bus synchrone",
  comp1:"",
  comp2:"",
  protocole:"spi",
  freqMhz:25,
  tsu:3.0,
  th:1.5,
  tcoMin:1.5,
  tcoMax:7.0,
  rpuK:4.7,
  baudrate:115200,
  clocks:[],
  datas:[],
  dataClockMap:{},
  result:null,
  erreur:""
};

const _simR1=v=>Math.round(v*10)/10;
const _simR2=v=>Math.round(v*100)/100;
const _simR3=v=>Math.round(v*1000)/1000;

function simCorpsBus(){
  const b=SIM_BUS;
  const pKey=b.protocole||"spi";
  const pCfg=SIM_BUS_PROTOCOLES[pKey]||SIM_BUS_PROTOCOLES.spi;

  // Ligne 1 : Choix du protocole et réglages associés
  let h='<div class="pnl-bar" id="simBusRowParams" style="gap:6px;flex-wrap:wrap;background:rgba(255,255,255,0.02);padding:4px 6px;border-radius:4px;border:1px solid var(--border2)">'+
    '<span class="pnl-lbl">Protocole</span>'+
    '<select class="simU simUSel" id="simBusProtocole" title="Protocole du bus (définit automatiquement la méthode et les tolérances)" style="max-width:130px">';
  for(const k in SIM_BUS_PROTOCOLES){
    h+='<option value="'+k+'"'+(k===pKey?' selected':'')+'>'+esc(SIM_BUS_PROTOCOLES[k].nom)+'</option>';
  }
  h+='</select>'+
    '<span class="simBusProtoBadge simBusProto_'+pKey+'">'+pCfg.court+'</span>';

  if(pCfg.methode==="i2c"){
    h+='<span class="pnl-lbl">Mode</span>'+
      '<select class="simU simUSel" id="simBusI2cMode" title="Mode I2C">'+
        '<option value="0.1"'+(b.freqMhz<=0.1?' selected':'')+'>Standard (100 kHz)</option>'+
        '<option value="0.4"'+(b.freqMhz>0.1&&b.freqMhz<=0.4?' selected':'')+'>Fast-mode (400 kHz)</option>'+
        '<option value="1.0"'+(b.freqMhz>0.4?' selected':'')+'>Fast-mode Plus (1 MHz)</option>'+
      '</select>'+
      '<span class="pnl-lbl">R_pullup</span>'+
      '<input class="simChamp" id="simBusRpu" value="'+(b.rpuK||4.7)+'" style="width:40px" title="Résistance de pull-up (kΩ)">'+
      '<span class="simU">kΩ</span>';
  }else if(pCfg.methode==="uart"){
    h+='<span class="pnl-lbl">Débit</span>'+
      '<select class="simU simUSel" id="simBusBaud" title="Baudrate UART">';
    for(const bd of [9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600]){
      h+='<option value="'+bd+'"'+(bd===(b.baudrate||115200)?' selected':'')+'>'+bd+' bauds</option>';
    }
    h+='</select>';
  }else{ // timing (SPI, QSPI, RGMII, SDRAM, Custom)
    h+='<span class="pnl-lbl">f</span>'+
      '<input class="simChamp" id="simBusFreq" value="'+b.freqMhz+'" style="width:40px" title="Fréquence d\'horloge du bus (MHz)">'+
      '<span class="simU">MHz</span>'+
      '<span class="simU">t_su</span>'+
      '<input class="simChamp" id="simBusTsu" value="'+b.tsu+'" style="width:36px" title="Setup Time : temps d\'établissement requis (ns)">'+
      '<span class="simU">ns</span>'+
      '<span class="simU">t_h</span>'+
      '<input class="simChamp" id="simBusTh" value="'+b.th+'" style="width:36px" title="Hold Time : temps de maintien requis (ns)">'+
      '<span class="simU">ns</span>'+
      '<span class="simU">T_co min</span>'+
      '<input class="simChamp" id="simBusTcoMin" value="'+b.tcoMin+'" style="width:36px" title="Délai min d\'émission (clock-to-output hold, ns)">'+
      '<span class="simU">ns</span>'+
      '<span class="simU">T_co max</span>'+
      '<input class="simChamp" id="simBusTcoMax" value="'+b.tcoMax+'" style="width:36px" title="Délai max d\'émission (clock-to-output valid, ns)">'+
      '<span class="simU">ns</span>';
  }
  h+='</div>';

  // Ligne 2 : Nom, gestion manuelle des signaux et boutons d'action
  h+='<div class="pnl-bar simBarFixe" style="gap:6px;flex-wrap:wrap">'+
    '<span class="pnl-lbl">Nom</span>'+
    '<input class="simChamp simChampTexte" id="simBusNom" value="'+esc(b.nom)+'" style="width:125px" placeholder="Nom du bus">'+
    '<select class="simU simUSel" id="simBusAddNet" title="Sélectionner un net du design à ajouter manuellement au bus" style="max-width:130px">'+
      '<option value="">+ Ajouter net… ▾</option>'+
    '</select>'+
    /* remplir le bus depuis deux composants : listeComposants, netsEntreComposants et
       simBusClassifierNets existaient, essayés, sans commande pour les appeler */
    '<select class="simU simUSel" id="simBusCompA" title="Premier composant du bus (le maître)" style="max-width:90px"></select>'+
    '<select class="simU simUSel" id="simBusCompB" title="Second composant du bus" style="max-width:90px"></select>'+
    '<button class="tb mini" id="simBusRemplir" title="Ajouter au bus les nets qui relient ces deux composants (hors alimentations), classés en horloge et données">Remplir</button>'+
    '<button class="tb mini" id="simBusAddClk" title="Ajouter une ligne Horloge (CLK)">+ Horloge</button>'+
    '<button class="tb mini" id="simBusAddData" title="Ajouter une ligne Donnée (DATA)">+ Donnée</button>'+
    '<button class="tb mini" id="simBusRaz" title="Vider tous les signaux">Vider</button>'+
    '<button class="tb mini on" id="simBusGo" title="Lancer la simulation du bus">▶ Simuler</button>'+
    '<button class="tb mini" id="simBusCsv" title="Exporter le rapport au format .csv">.csv</button>'+
    '<button class="tb mini" id="simBusJson" title="Exporter la configuration au format .json">.json</button>'+
  '</div>'+
  '<div class="simBusNetsList" id="simBusNetsBar"></div>';

  return h;
}

/* UN NET D'HORLOGE, EN MOTS ENTIERS : CLK, SCK, SCL, CK, et tout mot qui finit
   par CLK (MCLK, BCLK, SCLK, REFCLK…), suivi au besoin de P/N, OUT ou IN. Le mot
   est borné par tout ce qui n'est pas une lettre (début, fin, _, -, chiffre, /) :
   `/clk|ck|sck|scl|bclk/i` prenait BACKLIGHT, ACK ou LOCK pour une horloge. */
const SIM_RE_HORLOGE=/(?:^|[^a-z])(?:[a-z]*clk(?:[pn]|out|in)?|sck|scl|ck[pn]?)(?![a-z])/i;

function simBusClassifierNets(nets, proto){
  const clocks=[], datas=[];
  const p=proto||"spi";

  for(const net of nets){
    if(p!=="uart"&&SIM_RE_HORLOGE.test(net)) clocks.push(net);
    else datas.push(net);
  }

  if(p!=="uart"&&clocks.length===0&&datas.length>0){
    clocks.push(datas.shift());
  }

  return {clocks, datas};
}

/* Ajoute au bus les nets qui relient deux composants ; rend le nombre de signaux ajoutés.
   Une horloge déjà désignée reste la seule : les nouveaux nets entrent alors en données. */
function simBusRemplirDepuis(refA, refB){
  if(!refA||!refB||refA===refB||!SIM_ED||typeof SIM_ED.netsEntreComposants!=="function")return 0;
  const deja=n=>SIM_BUS.clocks.includes(n)||SIM_BUS.datas.includes(n);
  const nets=SIM_ED.netsEntreComposants(refA,refB).filter(n=>!deja(n));
  const methode=(SIM_BUS_PROTOCOLES[SIM_BUS.protocole]||SIM_BUS_PROTOCOLES.spi).methode;
  const c=SIM_BUS.clocks.length?{clocks:[],datas:nets}:simBusClassifierNets(nets,methode);
  SIM_BUS.clocks.push(...c.clocks);
  SIM_BUS.datas.push(...c.datas);
  return nets.length;
}

function simBusRendreNetsBar(){
  const bar=simEl("simBusNetsBar");
  if(!bar)return;
  const allNets=(SIM_ED&&typeof SIM_ED.listeNets==="function")?SIM_ED.listeNets():[];

  // Met à jour la liste déroulante "+ Ajouter net..."
  const addNetSel=simEl("simBusAddNet");
  if(addNetSel){
    const selNets=(SIM_ED&&typeof SIM_ED.netsSelectionnes==="function")?SIM_ED.netsSelectionnes():[];
    let optHtml='<option value="">+ Ajouter net… ▾</option>';
    const estDansBus=(n)=>{
      for(const c of [...SIM_BUS.clocks, ...SIM_BUS.datas]){
        const parts=c.replace(/\s*\([^)]*\)/g, "").split("+").map(s=>s.trim());
        if(parts.includes(n)) return true;
      }
      return false;
    };
    const dispoNets=allNets.filter(n=>!estDansBus(n));
    const selDispo=selNets.filter(n=>!estDansBus(n));
    if(selDispo.length){
      optHtml+='<optgroup label="Sélectionné sur la carte">';
      for(const sn of selDispo){
        optHtml+='<option value="'+esc(sn)+'">⚡ '+esc(sn)+'</option>';
      }
      optHtml+='</optgroup>';
    }
    const seriesBridges=(SIM_ED&&typeof SIM_ED.listeLiaisonsSeries==="function")?SIM_ED.listeLiaisonsSeries():[];
    const bridgesDispo=seriesBridges.filter(b=>!SIM_BUS.clocks.includes(b)&&!SIM_BUS.datas.includes(b));
    if(bridgesDispo.length){
      optHtml+='<optgroup label="Liaisons série (Résistances d\'adaptation)">';
      for(const sb of bridgesDispo){
        optHtml+='<option value="'+esc(sb)+'">🔗 '+esc(sb)+'</option>';
      }
      optHtml+='</optgroup>';
    }
    optHtml+='<optgroup label="Tous les nets du design">';
    for(const an of dispoNets){
      optHtml+='<option value="'+esc(an)+'">'+esc(an)+'</option>';
    }
    optHtml+='</optgroup>';
    addNetSel.innerHTML=optHtml;
  }

  const comps=(SIM_ED&&typeof SIM_ED.listeComposants==="function")?SIM_ED.listeComposants():[];
  for(const [id,cle,invite] of [["simBusCompA","comp1","Composant A…"],["simBusCompB","comp2","Composant B…"]]){
    const sel=simEl(id);
    if(!sel)continue;
    sel.innerHTML='<option value="">'+invite+'</option>'+comps.map(c=>
      '<option value="'+esc(c.ref)+'"'+(c.ref===SIM_BUS[cle]?' selected':'')+'>'+esc(c.ref+(c.val?" · "+c.val:""))+'</option>').join("");
    sel.onchange=()=>{SIM_BUS[cle]=sel.value;};
  }

  if(!SIM_BUS.clocks.length&&!SIM_BUS.datas.length){
    bar.innerHTML='<p class="simNote" style="margin:4px 0">Aucun signal dans le bus. Choisissez vos signaux via <b>+ Ajouter net… ▾</b> ou les boutons <b>+ Horloge / + Donnée</b>.<br><small>Cochez <b>R série</b> sur n\'importe quelle ligne pour prendre en compte une résistance d\'adaptation série (détection automatique ou manuelle).</small></p>';
    return;
  }

  const renderNetOptions=(currentNet, pool)=>{
    let opts='';
    const baseList = pool || allNets;
    const list = (currentNet && !baseList.includes(currentNet)) ? [currentNet, ...baseList] : baseList;
    for(const n of list){
      opts+='<option value="'+esc(n)+'"'+(n===currentNet?' selected':'')+'>'+esc(n)+'</option>';
    }
    return opts;
  };

  const renderPill=(role, net, extraHtml)=>{
    const isChained=net.includes("+");
    const cleanBase=net.replace(/\s*\([^)]*\)/g, "").split("+")[0].trim();
    const cleanAval=isChained?net.replace(/\s*\([^)]*\)/g, "").split("+")[1].trim():"";
    const rAnnotMatch=net.match(/\(([^)]+)\)/);
    const rAnnot=rAnnotMatch?rAnnotMatch[1]:"";

    const roleClass=role==="clk"?"simBusRoleClk":"simBusRoleData";
    const roleLabel=role==="clk"?"⏱ CLK":"⇄ DATA";
    const roleTitle=role==="clk"
      ?"Rôle : Horloge (CLK) — Cliquez pour basculer en Donnée (DATA)"
      :"Rôle : Donnée (DATA) — Cliquez pour basculer en Horloge (CLK)";

    let rSerieHtml="";
    if(isChained){
      const dispoAval=allNets.filter(n=>n!==cleanBase);
      let rComp = "R";
      let rValNum = 22;
      if(rAnnot){
        const parts = rAnnot.trim().split(/\s+/);
        rComp = parts[0] || "R";
        if(parts.length > 1){
          const valStr = parts.slice(1).join(" ");
          let parsed = null;
          parsed = simParseResistance(valStr);
          if(parsed != null && parsed >= 0){
            rValNum = parsed;
          }else{
            const vMatch = valStr.match(/([0-9]+(?:\.[0-9]+)?)/);
            if(vMatch){
              let valNum = parseFloat(vMatch[1]);
              if(/k/i.test(valStr)) valNum *= 1000;
              rValNum = valNum;
            }
          }
        }else if(!/^\d/.test(parts[0])){
          /* Un jeton seul qui commence par une lettre est un REPÈRE (R5,
             RS3) : le parseur le lisait comme une valeur préfixée « R »
             (R5 -> 0,5 Ω). La valeur type reste 22 Ω. */
          rComp = parts[0];
          rValNum = 22;
        }else{
          let parsed = null;
          parsed = simParseResistance(parts[0]);
          if(parsed != null && parsed >= 0){
            rValNum = parsed;
          }else{
            const vMatch = parts[0].match(/([0-9]+(?:\.[0-9]+)?)/);
            if(vMatch) rValNum = parseFloat(vMatch[1]);
          }
        }
      }
      rSerieHtml='<label class="simBusRSerieLabel" title="Résistance d\'adaptation série active sur cette ligne">'+
          '<input type="checkbox" class="simBusRSerieChk" data-rserie-toggle="'+role+':'+esc(net)+'" checked> R série'+
        '</label>'+
        '<span style="color:var(--txt-dim);font-size:10px;margin:0 1px">➔</span>'+
        '<span class="simBadge" style="font-size:8.5px;background:rgba(99,102,241,0.18);color:#a5b4fc;border:1px solid rgba(99,102,241,0.35);padding:1px 4px;border-radius:3px" title="Composant série d\'adaptation (référence PCB)">'+
          esc(rComp)+
        '</span>'+
        '<input type="number" class="simBusRValInput" data-rval-change="'+role+':'+esc(net)+'" value="'+rValNum+'" min="0" max="100000" step="any" title="Valeur de la résistance d\'adaptation en Ohms (modifiable pour tester différentes valeurs)">'+
        '<span style="font-size:10px;color:var(--txt-dim);margin:0 2px 0 1px">Ω</span>'+
        '<span style="color:var(--txt-dim);font-size:10px;margin:0 1px">➔</span>'+
        '<select class="simBusNetSelect" data-downstream-change="'+role+':'+esc(net)+'" title="Net aval (suite du bus après la résistance série)">'+
          renderNetOptions(cleanAval, dispoAval)+
        '</select>'+
        '<button class="simBusDelBtn" data-unchain="'+role+':'+esc(net)+'" title="Déchaîner / retirer la résistance série">✂</button>';
    }else{
      rSerieHtml='<label class="simBusRSerieLabel" title="Cocher s\'il y a une résistance d\'adaptation série sur cette ligne (ex: damping 22Ω)">'+
          '<input type="checkbox" class="simBusRSerieChk" data-rserie-toggle="'+role+':'+esc(net)+'"> R série'+
        '</label>';
    }

    return '<span class="simBusNetPill">'+
      '<button class="simBusRoleBtn '+roleClass+'" data-role-toggle="'+role+':'+esc(net)+'" title="'+esc(roleTitle)+'">'+roleLabel+'</button>'+
      '<select class="simBusNetSelect" data-net-change="'+role+':'+esc(net)+'" title="Net émetteur / amont : cliquez pour choisir un autre net">'+
        renderNetOptions(cleanBase, allNets)+
      '</select>'+
      rSerieHtml+
      (extraHtml||'')+
      '<button class="simBusDelBtn" data-del-net="'+role+':'+esc(net)+'" title="Retirer ce signal">×</button>'+
    '</span>';
  };

  let h='';
  for(const clk of SIM_BUS.clocks){
    h+=renderPill("clk", clk);
  }

  for(const data of SIM_BUS.datas){
    let selClkHtml="";
    if(SIM_BUS.clocks.length>1){
      const curClk=SIM_BUS.dataClockMap[data]||SIM_BUS.clocks[0];
      selClkHtml='<span style="color:var(--txt-dim);font-size:9.5px;margin-left:2px">ref:</span>'+
        '<select class="simU simUSel" data-clk-map="'+esc(data)+'" style="padding:1px 12px 1px 2px;font-size:9.5px" title="Horloge de référence associée">'+
          SIM_BUS.clocks.map(c=>'<option value="'+esc(c)+'"'+(c===curClk?' selected':'')+'>'+esc(c)+'</option>').join('')+
        '</select>';
    }
    h+=renderPill("data", data, selClkHtml);
  }

  bar.innerHTML=h;

  bar.querySelectorAll("[data-role-toggle]").forEach(btn=>{
    btn.onclick=()=>{
      const parts=btn.getAttribute("data-role-toggle").split(":");
      simBusBasculerRole(parts[0], parts.slice(1).join(":"));
    };
  });

  bar.querySelectorAll("[data-net-change]").forEach(sel=>{
    sel.onchange=()=>{
      const parts=sel.getAttribute("data-net-change").split(":");
      simBusChangerNet(parts[0], parts.slice(1).join(":"), sel.value);
    };
  });

  bar.querySelectorAll("[data-rserie-toggle]").forEach(chk=>{
    chk.onchange=()=>{
      const parts=chk.getAttribute("data-rserie-toggle").split(":");
      const role=parts[0];
      const targetNet=parts.slice(1).join(":");
      if(chk.checked){
        simBusActiverRSerie(role, targetNet);
      }else{
        simBusDesactiverRSerie(role, targetNet);
      }
    };
  });

  bar.querySelectorAll("[data-rval-change]").forEach(inp=>{
    inp.onchange=()=>{
      const parts=inp.getAttribute("data-rval-change").split(":");
      const role=parts[0];
      const targetNet=parts.slice(1).join(":");
      simBusChangerRSerieVal(role, targetNet, inp.value);
    };
    inp.onkeydown=(e)=>{
      if(e.key==="Enter"){
        inp.blur();
      }
    };
  });

  bar.querySelectorAll("[data-downstream-change]").forEach(sel=>{
    sel.onchange=()=>{
      const parts=sel.getAttribute("data-downstream-change").split(":");
      const role=parts[0];
      const targetNet=parts.slice(1).join(":");
      simBusChangerNetAval(role, targetNet, sel.value);
    };
  });

  bar.querySelectorAll("[data-unchain]").forEach(btn=>{
    btn.onclick=()=>{
      const parts=btn.getAttribute("data-unchain").split(":");
      simBusDesactiverRSerie(parts[0], parts.slice(1).join(":"));
    };
  });

  bar.querySelectorAll("[data-del-net]").forEach(btn=>{
    btn.onclick=()=>{
      const parts=btn.getAttribute("data-del-net").split(":");
      simBusSupprimerSignal(parts[0], parts.slice(1).join(":"));
    };
  });

  bar.querySelectorAll("[data-clk-map]").forEach(sel=>{
    sel.onchange=()=>{
      const n=sel.getAttribute("data-clk-map");
      SIM_BUS.dataClockMap[n]=sel.value;
      simBusCalculer();
    };
  });
}

function simBusSuivreSelection(){
  if(!SIM_ED||typeof SIM_ED.netsSelectionnes!=="function") return;
  const selNets=SIM_ED.netsSelectionnes();
  if(!selNets||!selNets.length) return;

  let modif=false;
  for(const rawNet of selNets){
    if(!rawNet) continue;
    const cleanSel=rawNet.replace(/\s*\([^)]*\)/g, "").split("+")[0].trim();
    if(!cleanSel) continue;
    const cleanSelUpper=cleanSel.toUpperCase();

    // 1. Si le net est déjà présent sans pont, vérifier si un pont est désormais disponible
    let upgraded=false;
    const resNet=simBusResoudreNetAvecPont(cleanSel);
    if(resNet!==cleanSel){
      const clkIdx=SIM_BUS.clocks.findIndex(c=>c.trim().toUpperCase()===cleanSelUpper);
      if(clkIdx>=0&&!SIM_BUS.clocks[clkIdx].includes("+")){
        SIM_BUS.clocks[clkIdx]=resNet;
        modif=true; upgraded=true;
      }
      const dataIdx=SIM_BUS.datas.findIndex(d=>d.trim().toUpperCase()===cleanSelUpper);
      if(dataIdx>=0&&!SIM_BUS.datas[dataIdx].includes("+")){
        SIM_BUS.datas[dataIdx]=resNet;
        if(SIM_BUS.dataClockMap[cleanSel]){
          SIM_BUS.dataClockMap[resNet]=SIM_BUS.dataClockMap[cleanSel];
          delete SIM_BUS.dataClockMap[cleanSel];
        }
        modif=true; upgraded=true;
      }
    }
    if(upgraded) continue;

    // 2. Vérifier si ce net est déjà présent (en amont ou en aval)
    const dejaPresent=[...SIM_BUS.clocks, ...SIM_BUS.datas].some(s=>{
      const parts=s.replace(/\s*\([^)]*\)/g, "").split("+").map(x=>x.trim().toUpperCase());
      return parts.includes(cleanSelUpper);
    });

    if(!dejaPresent){
      if(SIM_RE_HORLOGE.test(resNet)&&!SIM_BUS.clocks.length&&SIM_BUS.protocole!=="uart"){
        SIM_BUS.clocks.push(resNet);
      }else if(!SIM_BUS.datas.includes(resNet)&&!SIM_BUS.clocks.includes(resNet)){
        SIM_BUS.datas.push(resNet);
      }
      modif=true;
    }
  }

  if(modif){
    simBusRendreNetsBar();
    simBusCalculer();
  }
}

function simBusResoudreNetAvecPont(net){
  if(!net) return net;
  if(net.includes("+")) return net; // Déjà un net composé
  if(SIM_ED && typeof SIM_ED.trouverPontSerie === "function"){
    const pont = SIM_ED.trouverPontSerie(net);
    if(pont && pont.netAval){
      return pont.label;
    }
  }
  return net;
}

function simBusChangerRSerieVal(role, targetNet, newValOhms){
  const parts=targetNet.replace(/\s*\([^)]*\)/g, "").split("+");
  const cleanBase=parts[0].trim();
  const cleanAval=(parts[1]||"").trim();
  const rAnnotMatch=targetNet.match(/\(([^)]+)\)/);
  let compRef="R";
  if(rAnnotMatch){
    compRef=rAnnotMatch[1].trim().split(/\s+/)[0]||"R";
  }
  let vNum=parseFloat(newValOhms);
  if(isNaN(vNum)||vNum<0) vNum=0;
  const newNet=cleanBase+(cleanAval?(" + "+cleanAval):"")+" ("+compRef+" "+vNum+"Ω)";

  if(role==="clk"){
    const idx=SIM_BUS.clocks.indexOf(targetNet);
    if(idx>=0) SIM_BUS.clocks[idx]=newNet;
    for(const k in SIM_BUS.dataClockMap){
      if(SIM_BUS.dataClockMap[k]===targetNet) SIM_BUS.dataClockMap[k]=newNet;
    }
  }else{
    const idx=SIM_BUS.datas.indexOf(targetNet);
    if(idx>=0) SIM_BUS.datas[idx]=newNet;
    if(SIM_BUS.dataClockMap[targetNet]){
      SIM_BUS.dataClockMap[newNet]=SIM_BUS.dataClockMap[targetNet];
      delete SIM_BUS.dataClockMap[targetNet];
    }
  }

  simBusRendreNetsBar();
  simBusCalculer();
}

function simBusActiverRSerie(role, targetNet){
  const cleanBase=targetNet.replace(/\s*\([^)]*\)/g, "").split("+")[0].trim();
  const allNets=(SIM_ED&&typeof SIM_ED.listeNets==="function")?SIM_ED.listeNets():[];

  // 1. Chercher si un composant passif série existe sur la carte connecté à ce net
  const pont=(SIM_ED&&typeof SIM_ED.trouverPontSerie==="function")?SIM_ED.trouverPontSerie(cleanBase):null;

  let newNet="";
  if(pont&&pont.netAval){
    newNet=pont.label;
  }else{
    const dispo=allNets.filter(n=>n!==cleanBase&&!SIM_BUS.clocks.includes(n)&&!SIM_BUS.datas.includes(n));
    const nextNet=dispo[0]||(cleanBase+"_LOAD");
    newNet=cleanBase+" + "+nextNet+" (R 22Ω)";
  }

  if(role==="clk"){
    const idx=SIM_BUS.clocks.indexOf(targetNet);
    if(idx>=0) SIM_BUS.clocks[idx]=newNet;
    for(const k in SIM_BUS.dataClockMap){
      if(SIM_BUS.dataClockMap[k]===targetNet) SIM_BUS.dataClockMap[k]=newNet;
    }
  }else{
    const idx=SIM_BUS.datas.indexOf(targetNet);
    if(idx>=0) SIM_BUS.datas[idx]=newNet;
    if(SIM_BUS.dataClockMap[targetNet]){
      SIM_BUS.dataClockMap[newNet]=SIM_BUS.dataClockMap[targetNet];
      delete SIM_BUS.dataClockMap[targetNet];
    }
  }

  simBusRendreNetsBar();
  simBusCalculer();
}

function simBusDesactiverRSerie(role, targetNet){
  const cleanBase=targetNet.replace(/\s*\([^)]*\)/g, "").split("+")[0].trim();
  if(role==="clk"){
    const idx=SIM_BUS.clocks.indexOf(targetNet);
    if(idx>=0) SIM_BUS.clocks[idx]=cleanBase;
    for(const k in SIM_BUS.dataClockMap){
      if(SIM_BUS.dataClockMap[k]===targetNet) SIM_BUS.dataClockMap[k]=cleanBase;
    }
  }else{
    const idx=SIM_BUS.datas.indexOf(targetNet);
    if(idx>=0) SIM_BUS.datas[idx]=cleanBase;
    if(SIM_BUS.dataClockMap[targetNet]){
      SIM_BUS.dataClockMap[cleanBase]=SIM_BUS.dataClockMap[targetNet];
      delete SIM_BUS.dataClockMap[targetNet];
    }
  }

  simBusRendreNetsBar();
  simBusCalculer();
}

function simBusChangerNetAval(role, targetNet, newAval){
  if(!newAval) return;
  const parts=targetNet.replace(/\s*\([^)]*\)/g, "").split("+");
  const cleanBase=parts[0].trim();
  const rAnnotMatch=targetNet.match(/\(([^)]+)\)/);
  const annot=rAnnotMatch?(" ("+rAnnotMatch[1]+")"):"";
  const newNet=cleanBase+" + "+newAval+annot;

  if(role==="clk"){
    const idx=SIM_BUS.clocks.indexOf(targetNet);
    if(idx>=0) SIM_BUS.clocks[idx]=newNet;
    for(const k in SIM_BUS.dataClockMap){
      if(SIM_BUS.dataClockMap[k]===targetNet) SIM_BUS.dataClockMap[k]=newNet;
    }
  }else{
    const idx=SIM_BUS.datas.indexOf(targetNet);
    if(idx>=0) SIM_BUS.datas[idx]=newNet;
    if(SIM_BUS.dataClockMap[targetNet]){
      SIM_BUS.dataClockMap[newNet]=SIM_BUS.dataClockMap[targetNet];
      delete SIM_BUS.dataClockMap[targetNet];
    }
  }

  simBusRendreNetsBar();
  simBusCalculer();
}

function simBusBasculerRole(role, net){
  if(role==="clk"){
    SIM_BUS.clocks=SIM_BUS.clocks.filter(x=>x!==net);
    if(!SIM_BUS.datas.includes(net)) SIM_BUS.datas.push(net);
  }else{
    SIM_BUS.datas=SIM_BUS.datas.filter(x=>x!==net);
    if(!SIM_BUS.clocks.includes(net)) SIM_BUS.clocks.push(net);
    delete SIM_BUS.dataClockMap[net];
  }
  simBusRendreNetsBar();
  simBusCalculer();
}

function simBusChangerNet(role, oldNet, newNet){
  if(!newNet) return;
  const cleanOld=oldNet.replace(/\s*\([^)]*\)/g, "").split("+")[0].trim();
  if(oldNet.includes("+") && cleanOld===newNet) return;

  let targetReplacement=newNet;
  if(oldNet.includes("+")){
    const pontAuto=(SIM_ED&&typeof SIM_ED.trouverPontSerie==="function")?SIM_ED.trouverPontSerie(newNet):null;
    if(pontAuto&&pontAuto.netAval){
      targetReplacement=pontAuto.label;
    }else{
      const allNets=(SIM_ED&&typeof SIM_ED.listeNets==="function")?SIM_ED.listeNets():[];
      const dispo=allNets.filter(n=>n!==newNet&&!SIM_BUS.clocks.includes(n)&&!SIM_BUS.datas.includes(n));
      const nextNet=dispo[0]||(newNet+"_LOAD");
      const rAnnotMatch=oldNet.match(/\(([^)]+)\)/);
      const annot=rAnnotMatch?(" ("+rAnnotMatch[1]+")"):" (R 22Ω)";
      targetReplacement=newNet+" + "+nextNet+annot;
    }
  }

  if(role==="clk"){
    const idx=SIM_BUS.clocks.indexOf(oldNet);
    if(idx>=0) SIM_BUS.clocks[idx]=targetReplacement;
    for(const k in SIM_BUS.dataClockMap){
      if(SIM_BUS.dataClockMap[k]===oldNet) SIM_BUS.dataClockMap[k]=targetReplacement;
    }
  }else{
    const idx=SIM_BUS.datas.indexOf(oldNet);
    if(idx>=0) SIM_BUS.datas[idx]=targetReplacement;
    if(SIM_BUS.dataClockMap[oldNet]){
      SIM_BUS.dataClockMap[targetReplacement]=SIM_BUS.dataClockMap[oldNet];
      delete SIM_BUS.dataClockMap[oldNet];
    }
  }
  simBusRendreNetsBar();
  simBusCalculer();
}

function simBusSupprimerSignal(role, net){
  SIM_BUS.clocks=SIM_BUS.clocks.filter(x=>x!==net);
  SIM_BUS.datas=SIM_BUS.datas.filter(x=>x!==net);
  delete SIM_BUS.dataClockMap[net];
  simBusRendreNetsBar();
  simBusCalculer();
}

function simBrancherBus(){
  const protoSel=simEl("simBusProtocole");
  if(protoSel) protoSel.onchange=()=>{
    SIM_BUS.protocole=protoSel.value;
    const p=SIM_BUS_PROTOCOLES[protoSel.value];
    if(p){
      if(p.freq) SIM_BUS.freqMhz=p.freq;
      if(p.tsu) SIM_BUS.tsu=p.tsu;
      if(p.th) SIM_BUS.th=p.th;
      if(p.tcoMin) SIM_BUS.tcoMin=p.tcoMin;
      if(p.tcoMax) SIM_BUS.tcoMax=p.tcoMax;
      if(p.rpu) SIM_BUS.rpuK=p.rpu;
      if(p.baud) SIM_BUS.baudrate=p.baud;
    }
    simPoser();
    simBusCalculer();
  };

  const nomIn=simEl("simBusNom");
  if(nomIn){
    nomIn.value=SIM_BUS.nom||"";
    nomIn.oninput=()=>{SIM_BUS.nom=nomIn.value.trim()||"Bus synchrone";};
  }

  /* `signe` : un t_co peut être NÉGATIF (RGMII : −0,5 ns, la donnée part
     avant le front). Refusé, le champ gardait le nombre tapé et le calcul
     l'ancien. */
  const numInput=(id, key, signe)=>{
    const el=simEl(id);
    if(!el)return;
    el.value=SIM_BUS[key];
    el.oninput=()=>{
      const v=simLireNb(el.value);
      if(isFinite(v)&&(signe===true||v>0||(v===0&&signe!=="positif"))){
        SIM_BUS[key]=v;
        simBusCalculer();
      }
    };
    /* Comme `simPDNLireChamps` : un nombre refusé ne reste pas affiché quand on
       quitte le champ, la dernière valeur valable y est réécrite. */
    el.onblur=()=>{el.value=simNbLibre(SIM_BUS[key]);};
  };
  /* Fréquence 0 refusée : le calcul prenait alors 100 MHz en silence. */
  numInput("simBusFreq","freqMhz","positif");
  numInput("simBusTsu","tsu");
  numInput("simBusTh","th");
  numInput("simBusTcoMin","tcoMin",true);
  numInput("simBusTcoMax","tcoMax",true);
  numInput("simBusRpu","rpuK");

  const selI2cMode=simEl("simBusI2cMode");
  if(selI2cMode){
    selI2cMode.onchange=()=>{
      SIM_BUS.freqMhz=parseFloat(selI2cMode.value)||0.4;
      simBusCalculer();
    };
  }

  const selBaud=simEl("simBusBaud");
  if(selBaud){
    selBaud.onchange=()=>{
      SIM_BUS.baudrate=parseInt(selBaud.value,10)||115200;
      simBusCalculer();
    };
  }

  const addNetSel=simEl("simBusAddNet");
  if(addNetSel){
    addNetSel.onchange=()=>{
      let net=addNetSel.value;
      if(!net)return;
      net=simBusResoudreNetAvecPont(net);
      if(SIM_RE_HORLOGE.test(net)&&!SIM_BUS.clocks.length&&SIM_BUS.protocole!=="uart"){
        if(!SIM_BUS.clocks.includes(net)) SIM_BUS.clocks.push(net);
      }else{
        if(!SIM_BUS.datas.includes(net)&&!SIM_BUS.clocks.includes(net)) SIM_BUS.datas.push(net);
      }
      addNetSel.value="";
      simBusRendreNetsBar();
      simBusCalculer();
    };
  }

  const bAddClk=simEl("simBusAddClk");
  if(bAddClk){
    bAddClk.onclick=()=>{
      const all=(SIM_ED&&typeof SIM_ED.listeNets==="function")?SIM_ED.listeNets():[];
      const dispo=all.filter(n=>!SIM_BUS.clocks.includes(n)&&!SIM_BUS.datas.includes(n));
      const clkCandidate=dispo.find(n=>SIM_RE_HORLOGE.test(n))||dispo[0]||("CLK_"+(SIM_BUS.clocks.length+1));
      SIM_BUS.clocks.push(simBusResoudreNetAvecPont(clkCandidate));
      simBusRendreNetsBar();
      simBusCalculer();
    };
  }

  const bAddData=simEl("simBusAddData");
  if(bAddData){
    bAddData.onclick=()=>{
      const all=(SIM_ED&&typeof SIM_ED.listeNets==="function")?SIM_ED.listeNets():[];
      const dispo=all.filter(n=>!SIM_BUS.clocks.includes(n)&&!SIM_BUS.datas.includes(n));
      const dataCandidate=dispo[0]||all.find(n=>!SIM_BUS.clocks.includes(n)&&!SIM_BUS.datas.includes(n))||("DATA_"+(SIM_BUS.datas.length+1));
      SIM_BUS.datas.push(simBusResoudreNetAvecPont(dataCandidate));
      simBusRendreNetsBar();
      simBusCalculer();
    };
  }

  const bRemplir=simEl("simBusRemplir");
  if(bRemplir){
    bRemplir.onclick=()=>{
      const n=simBusRemplirDepuis(SIM_BUS.comp1,SIM_BUS.comp2);
      SIM_BUS.erreur=n?"":"Aucun net (hors alimentations) ne relie ces deux composants : choisissez les composants A et B.";
      simBusRendreNetsBar();
      if(n)simBusCalculer();else simRendre();
    };
  }

  const bRaz=simEl("simBusRaz");
  if(bRaz){
    bRaz.onclick=()=>{
      SIM_BUS.clocks=[];
      SIM_BUS.datas=[];
      SIM_BUS.dataClockMap={};
      SIM_BUS.result=null;
      SIM_BUS.erreur="";
      simBusRendreNetsBar();
      simRendre();
    };
  }

  const bGo=simEl("simBusGo");
  if(bGo) bGo.onclick=()=>{ simBusCalculer(); };

  const bCsv=simEl("simBusCsv");
  if(bCsv) bCsv.onclick=simBusExportCsv;

  const bJson=simEl("simBusJson");
  if(bJson) bJson.onclick=simBusExportJson;

  // Auto-population au premier affichage si vide
  if(!SIM_BUS.clocks.length&&!SIM_BUS.datas.length){
    let initNets=[];
    if(SIM_ED&&typeof SIM_ED.netsSelectionnes==="function"){
      initNets=SIM_ED.netsSelectionnes();
    }
    /* Rien de sélectionné : le bus reste vide. Il se remplissait des sept
       premiers nets de la carte (alimentations comprises), y compris après
       « Effacer » ; « Remplir » entre deux composants met les bons nets. */
    for(const n of initNets){
      const resNet=simBusResoudreNetAvecPont(n);
      if(SIM_RE_HORLOGE.test(resNet)&&!SIM_BUS.clocks.length){
        SIM_BUS.clocks.push(resNet);
      }else if(!SIM_BUS.datas.includes(resNet)){
        SIM_BUS.datas.push(resNet);
      }
    }
  }

  simBusRendreNetsBar();
  simBusCalculer();
}

/* Les noms d'une ligne de retour SPI (l'esclave répond au maître). */
const SIM_BUS_RETOUR=/miso|din|rx|so\b|somi/i;
/* Ce que la fiche dit de la fenêtre de capture, par protocole. */
const SIM_BUS_FENETRES={
  front:"capture sur le front opposé à celui de l'émission : T_cyc / 2. Un contrôleur qui décale son échantillonnage se calcule en « Manuel »",
  ddr:"double débit, un bit par demi-période : T_cyc / 2. Pour un PHY à retard interne (RGMII-ID), l'ajouter à T_co min et T_co max"
};
const SIM_BUS_CENTRER_MAX=50;   // mm ; au-delà, centrer coûte plus de cuivre qu'il ne rapporte de marge
/* Marges setup et hold d'UNE donnée, en ps. Seul calcul des deux écrans (onglet
   Bus et fenêtre « bus synchrone » de l'éditeur PCB), qui en avaient chacun une
   copie. `retour` : ligne lue par le maître (MISO). `fenetre`, celle du
   protocole : "front" (SPI, la donnée change une demi-période avant et après la
   capture), "ddr" (un bit par demi-période), ou rien (une donnée par cycle, même
   front : SDRAM). */
function simBusMarges(TcycPs,clkDelay,sDelay,tsuPs,thPs,tcoMinPs,tcoMaxPs,psmm,retour,fenetre){
  let slackSuPs, slackHPs;
  const avance=fenetre==="front"?TcycPs/2:0;     // de la capture au changement suivant
  if(fenetre)TcycPs/=2;
  if(retour){
    // aller de l'horloge + temps interne de l'esclave + retour de la donnée
    slackSuPs=_simR1(TcycPs - (clkDelay + tcoMaxPs + sDelay) - tsuPs);
    /* Au retour la donnée ne quitte l'esclave qu'APRÈS l'aller de l'horloge :
       le retard d'horloge s'AJOUTE à l'arrivée, il ne se retranche pas. */
    slackHPs=_simR1(avance + clkDelay + sDelay + tcoMinPs - thPs);
  }else{
    slackSuPs=_simR1((TcycPs + clkDelay - sDelay) - (tcoMaxPs + tsuPs));
    slackHPs=_simR1(avance + (sDelay - clkDelay) + tcoMinPs - thPs);
  }
  let status="ok", meanderNeededMm=0, meanderOptMm=0;
  /* Le retard de donnée qui égalise setup et hold ; au retour l'horloge
     compte en moins (elle retarde déjà la donnée). */
  const tdataOptPs=(TcycPs - avance + (retour?-2:2)*clkDelay + thPs - tsuPs - tcoMinPs - tcoMaxPs)/2;
  if(tdataOptPs>sDelay) meanderOptMm=_simR2((tdataOptPs - sDelay)/psmm);
  if(meanderOptMm>SIM_BUS_CENTRER_MAX) meanderOptMm=0;
  if(slackHPs<0){
    status="hold_violation";
    meanderNeededMm=_simR2(-slackHPs/psmm);
    if(meanderOptMm<meanderNeededMm) meanderOptMm=meanderNeededMm;
  }else if(slackSuPs<0) status="setup_violation";
  return {slackSuPs,slackHPs,status,meanderNeededMm,meanderOptMm};
}

function simBusCalculer(){
  SIM_BUS.erreur="";
  const proto=SIM_BUS.protocole||"spi";
  const pCfg=SIM_BUS_PROTOCOLES[proto]||SIM_BUS_PROTOCOLES.spi;

  if(!SIM_ED||typeof SIM_ED.busNetFlight!=="function"){
    SIM_BUS.erreur="Cet outil ne fournit pas de calcul physique de bus.";
    simRendre();
    return;
  }

  const allSignals=[...SIM_BUS.clocks, ...SIM_BUS.datas];
  if(!allSignals.length){
    SIM_BUS.result=null;
    SIM_BUS.erreur="";
    simRendre();
    return;
  }

  if(pCfg.methode==="i2c"){
    // -------------------------------------------------------------
    // SIMULATION I2C : Capacité parasite & Temps de montée RC
    // -------------------------------------------------------------
    const allSignals=[...SIM_BUS.clocks, ...SIM_BUS.datas];
    if(!allSignals.length){
      SIM_BUS.erreur="Veuillez désigner au moins une ligne I2C (ex: SCL, SDA).";
      simRendre();
      return;
    }
    const fMhz=SIM_BUS.freqMhz||0.4;
    const rpuOhm=(SIM_BUS.rpuK||4.7)*1000;
    let trMaxNs=1000, maxCbusPf=400, modeNom="Standard-mode (100 kHz)";
    if(fMhz>0.4){
      trMaxNs=120; maxCbusPf=550; modeNom="Fast-mode Plus (1 MHz)";
    }else if(fMhz>0.1){
      trMaxNs=300; maxCbusPf=400; modeNom="Fast-mode (400 kHz)";
    }

    const signals=[];
    let allPass=true;
    let maxCapSeen=0;
    let maxTrSeen=0;

    for(const net of allSignals){
      const info=SIM_ED.busNetFlight(net);
      const capPf=info.capPf||_simR2(info.len*0.08)||1.0;
      if(capPf>maxCapSeen) maxCapSeen=capPf;

      // Temps de montée standard I2C : tr = ln(0.7/0.3) * Rpu * C ≈ 0.8473 * Rpu * C
      const trNs=_simR1(0.8473 * rpuOhm * (capPf * 1e-12) * 1e9);
      if(trNs>maxTrSeen) maxTrSeen=trNs;

      const rpuMaxK=_simR1((trMaxNs * 1e-9) / (0.8473 * (capPf * 1e-12) * 1000));
      let status="ok";
      if(capPf>maxCbusPf){
        status="cap_violation";
        allPass=false;
      }else if(trNs>trMaxNs){
        status="rise_violation";
        allPass=false;
      }

      signals.push({
        net:net,
        role:SIM_BUS.clocks.includes(net)?"SCL (Clock)":"SDA (Data)",
        len:info.len,
        capPf:capPf,
        trNs:trNs,
        trMaxNs:trMaxNs,
        rpuMaxK:rpuMaxK,
        status:status
      });
    }

    SIM_BUS.result={
      methode:"i2c",
      protocole:proto,
      protoNom:pCfg.nom,
      modeNom:modeNom,
      fMhz:fMhz,
      rpuK:SIM_BUS.rpuK||4.7,
      allPass:allPass,
      signals:signals,
      summary:{
        allPass:allPass,
        maxCapPf:_simR2(maxCapSeen),
        maxTrNs:_simR1(maxTrSeen),
        maxCbusPf:maxCbusPf,
        trMaxNs:trMaxNs,
        signalsCount:signals.length
      }
    };
    simRendre();
    return;
  }

  if(pCfg.methode==="uart"){
    // -------------------------------------------------------------
    // SIMULATION UART : Intégrité asynchrone point-à-point
    // -------------------------------------------------------------
    const allSignals=[...SIM_BUS.clocks, ...SIM_BUS.datas];
    if(!allSignals.length){
      SIM_BUS.erreur="Veuillez désigner au moins une ligne UART (ex: TX, RX).";
      simRendre();
      return;
    }
    const baud=SIM_BUS.baudrate||115200;
    const tbitNs=_simR1(1e9 / baud);

    const signals=[];
    let allPass=true;
    let maxFlightPs=0;

    for(const net of allSignals){
      const info=SIM_ED.busNetFlight(net);
      if(info.tflight>maxFlightPs) maxFlightPs=info.tflight;
      const tflightNs=_simR3(info.tflight/1000);
      const ratioPct=_simR2((tflightNs/tbitNs)*100);
      let status="ok";
      if(ratioPct>5){
        status="warning";
        allPass=false;
      }
      signals.push({
        net:net,
        role:/tx/i.test(net)?"TX (Émission)":(/rx/i.test(net)?"RX (Réception)":"Ligne UART"),
        len:info.len,
        tflightPs:info.tflight,
        tbitNs:tbitNs,
        ratioPct:ratioPct,
        status:status
      });
    }

    SIM_BUS.result={
      methode:"uart",
      protocole:proto,
      protoNom:pCfg.nom,
      baudrate:baud,
      tbitNs:tbitNs,
      allPass:allPass,
      signals:signals,
      summary:{
        allPass:allPass,
        baudrate:baud,
        tbitNs:tbitNs,
        maxFlightPs:maxFlightPs,
        signalsCount:signals.length
      }
    };
    simRendre();
    return;
  }

  // -------------------------------------------------------------
  // SIMULATION SYNCHRONE (SPI, QSPI, RGMII, SDRAM, Custom)
  // -------------------------------------------------------------
  if(!SIM_BUS.clocks.length || !SIM_BUS.datas.length){
    if(SIM_BUS.clocks.length && !SIM_BUS.datas.length){
      SIM_BUS.erreur="Veuillez désigner au moins un signal de Donnée (DATA) pour calculer le bus synchrone.";
    }else if(!SIM_BUS.clocks.length && SIM_BUS.datas.length){
      SIM_BUS.erreur="Veuillez désigner au moins un signal d'Horloge (CLK) pour calculer le bus synchrone.";
    }
    SIM_BUS.result=null;
    simRendre();
    return;
  }

  /* Plancher à 1 kHz : un SPI à 100 kHz se calcule à 100 kHz, pas à 1 MHz. */
  const freq=Math.max(0.001, SIM_BUS.freqMhz||100);
  const Tcyc=1000/freq;
  const TcycPs=Tcyc*1000;
  const tsuPs=SIM_BUS.tsu*1000;
  const thPs=SIM_BUS.th*1000;
  const tcoMinPs=SIM_BUS.tcoMin*1000;
  const tcoMaxPs=SIM_BUS.tcoMax*1000;

  const clkMap={};
  for(const clkNet of SIM_BUS.clocks){
    clkMap[clkNet]=SIM_ED.busNetFlight(clkNet);
  }

  const signals=[];
  let worstHoldSlack=Infinity;
  let worstSetupSlack=Infinity;
  let worstSkewPs=0;
  let allPass=true;

  for(const dataNet of SIM_BUS.datas){
    const sInfo=SIM_ED.busNetFlight(dataNet);
    let clkRefName=SIM_BUS.dataClockMap[dataNet]||SIM_BUS.clocks[0];
    if(!clkMap[clkRefName]) clkRefName=SIM_BUS.clocks[0];
    const clkInfo=clkMap[clkRefName]||{len:0,tflight:0,psmm:6.7};

    const sDelay=(sInfo.tflightTotal||sInfo.tflight);
    const clkDelay=(clkInfo.tflightTotal||clkInfo.tflight);

    const isSpiReturn=(proto==="spi"||proto==="qspi")&&SIM_BUS_RETOUR.test(dataNet);

    const skewPs=_simR1(sDelay - clkDelay);
    const skewMm=_simR3(sInfo.len - clkInfo.len);
    if(Math.abs(skewPs)>Math.abs(worstSkewPs)) worstSkewPs=skewPs;

    const psmm=sInfo.psmm||clkInfo.psmm||6.7;
    const {slackSuPs,slackHPs,status,meanderNeededMm,meanderOptMm}=
      simBusMarges(TcycPs,clkDelay,sDelay,tsuPs,thPs,tcoMinPs,tcoMaxPs,psmm,isSpiReturn,pCfg.fenetre);
    if(slackHPs<worstHoldSlack) worstHoldSlack=slackHPs;
    if(slackSuPs<worstSetupSlack) worstSetupSlack=slackSuPs;
    if(status!=="ok") allPass=false;

    let actionHtml="—";
    if(status==="hold_violation"){
      if(SIM_ED&&typeof SIM_ED.armerSerpentin==="function"){
        actionHtml='<button class="tb mini on simBtnMeander" data-net="'+esc(dataNet)+'" data-add="'+meanderNeededMm+'" title="Armer l\'outil serpentin pour ce net">Régler serpentin (+'+meanderNeededMm+' mm)</button>';
      }else{
        actionHtml='<span style="color:var(--txt-danger,#ef4444);font-weight:600">Serpentin requis (+'+meanderNeededMm+' mm)</span>';
      }
    }else if(meanderOptMm>0.3){
      if(SIM_ED&&typeof SIM_ED.armerSerpentin==="function"){
        actionHtml='<button class="tb mini simBtnMeander" data-net="'+esc(dataNet)+'" data-add="'+meanderOptMm+'" title="Centrer la donnée au milieu de l\'œil">Centrer (+'+meanderOptMm+' mm)</button>';
      }else{
        actionHtml='<span style="color:var(--txt-dim)">Allonger (+'+meanderOptMm+' mm)</span>';
      }
    }

    signals.push({
      net:dataNet,
      clkRef:clkRefName,
      isReturn:isSpiReturn,
      direction:isSpiReturn?"Esclave ➔ Maître":"Maître ➔ Esclave",
      len:sInfo.len,
      tflight:sDelay,
      tflightLine:sInfo.tflight,
      rcDelayPs:sInfo.rcDelayPs||0,
      rOhms:sInfo.rOhms||0,
      rComp:sInfo.rComp||"",
      psmm:psmm,
      skewPs:skewPs,
      skewMm:skewMm,
      slackSuPs:slackSuPs,
      slackHPs:slackHPs,
      status:status,
      meanderNeededMm:meanderNeededMm,
      meanderOptMm:meanderOptMm,
      action:actionHtml
    });
  }

  SIM_BUS.result={
    methode:"timing",
    protocole:proto,
    protoNom:pCfg.nom,
    clkMap:clkMap,
    signals:signals,
    summary:{
      allPass:allPass,
      worstHoldSlack:worstHoldSlack===Infinity?0:worstHoldSlack,
      worstSetupSlack:worstSetupSlack===Infinity?0:worstSetupSlack,
      worstSkewPs:worstSkewPs,
      fenetre:pCfg.fenetre||"",
      freqMhz:freq,
      Tcyc:Tcyc,
      clocksCount:SIM_BUS.clocks.length,
      datasCount:signals.length
    }
  };

  simRendre();
}

function simBusFormatNetLabel(netName){
  if(!netName) return "—";
  if(!netName.includes("+")) return '<b>'+esc(netName)+'</b>';
  const cleanStr=netName.replace(/\s*\([^)]*\)/g, "");
  const parts=cleanStr.split("+").map(s=>s.trim());
  const rMatch=netName.match(/\(([^)]+)\)/);
  const rAnnot=rMatch?rMatch[1]:"R série";
  return '<div style="display:inline-flex;align-items:center;gap:3px;font-family:var(--mono);font-size:10.5px">'+
    '<b>'+esc(parts[0])+'</b>'+
    '<span style="color:var(--txt-dim);font-size:9px">➔</span>'+
    '<span class="simBadge" style="font-size:8px;background:rgba(99,102,241,0.18);color:#a5b4fc;border:1px solid rgba(99,102,241,0.35);padding:1px 3px;border-radius:2px" title="Résistance / composant d\'adaptation série">'+esc(rAnnot)+'</span>'+
    '<span style="color:var(--txt-dim);font-size:9px">➔</span>'+
    '<b>'+esc(parts[1]||"")+'</b>'+
  '</div>';
}

function simRendreBus(){
  if(SIM_BUS.erreur){
    return '<div class="simBusWrap"><p class="simErr">'+esc(SIM_BUS.erreur)+'</p></div>';
  }
  const r=SIM_BUS.result;
  if(!r){
    return '<div class="simBusWrap"><p class="simEtat">Choisissez votre <b>Protocole</b> et ajoutez vos signaux via <b>+ Ajouter net… ▾</b> ou les boutons <b>+ Horloge / + Donnée</b>, puis cliquez sur <b>▶ Simuler</b>.<br>'+
      '<small>Cochez <b>R série</b> sur n\'importe quel signal pour prendre en compte automatiquement ou manuellement une résistance d\'adaptation série.</small></p></div>';
  }

  let h='<div class="simBusWrap">';

  const compInfo=(SIM_BUS.comp1&&SIM_BUS.comp2)?(' · '+esc(SIM_BUS.comp1)+' ➔ '+esc(SIM_BUS.comp2)):'';
  h+='<div class="simBusCard">'+
    '<div class="simBusCardHead">'+
      '<div><b>'+esc(SIM_BUS.nom||"Liaison Bus")+'</b>'+compInfo+' · <span class="simBusProtoBadge simBusProto_'+r.protocole+'">'+esc(r.protoNom)+'</span></div>'+
      (r.allPass
        ? '<span class="simBadge simBadgeOk">✔ CONFORME</span>'
        : '<span class="simBadge simBadgeCritique">⚠ VIOLATIONS DÉTECTÉES</span>')+
    '</div>';

  if(r.methode==="i2c"){
    const s=r.summary;
    h+='<div style="font-size:10.5px;color:var(--txt-dim);display:flex;gap:14px;flex-wrap:wrap">'+
      '<span>Mode : <b>'+r.modeNom+'</b></span>'+
      '<span>Pull-up : <b>'+r.rpuK+' kΩ</b></span>'+
      '<span>Capacité max : <b style="color:'+(s.maxCapPf<=s.maxCbusPf?'#49c07a':'#ef4444')+'">'+s.maxCapPf+' pF (limite '+s.maxCbusPf+' pF)</b></span>'+
      '<span>Temps montée max : <b style="color:'+(s.maxTrNs<=s.trMaxNs?'#49c07a':'#f59e0b')+'">'+s.maxTrNs+' ns (limite '+s.trMaxNs+' ns)</b></span>'+
    '</div>'+
    '</div>';

    h+='<div style="max-height:340px;overflow-y:auto;border:1px solid var(--border2);border-radius:4px">'+
      '<table class="simBusTab">'+
        '<thead><tr>'+
          '<th>Signal</th>'+
          '<th>Net</th>'+
          '<th style="text-align:right">Longueur</th>'+
          '<th style="text-align:right">Capacité C_bus</th>'+
          '<th style="text-align:right">Temps montée t_r</th>'+
          '<th style="text-align:right">Limite norme</th>'+
          '<th style="text-align:center">Statut</th>'+
          '<th>Recommandation R_pu</th>'+
        '</tr></thead><tbody>';

    for(const sig of r.signals){
      let badgeHtml='<span class="simBadge simBadgeOk">OK</span>';
      let recoHtml='R_pu ≤ '+sig.rpuMaxK+' kΩ';
      if(sig.status==="cap_violation"){
        badgeHtml='<span class="simBadge simBadgeCritique">CAP EXCESSIVE</span>';
        recoHtml='Raccourcir la piste ou réduire le nombre de pastilles';
      }else if(sig.status==="rise_violation"){
        badgeHtml='<span class="simBadge simBadgeAlerte">MONTÉE LENTE</span>';
        recoHtml='Diminuer R_pullup (max '+sig.rpuMaxK+' kΩ)';
      }
      h+='<tr>'+
        '<td><span class="simBusRoleBtn '+(sig.role.includes("SCL")?'simBusRoleClk':'simBusRoleData')+'">'+esc(sig.role)+'</span></td>'+
        '<td>'+simBusFormatNetLabel(sig.net)+'</td>'+
        '<td class="n">'+sig.len+' mm</td>'+
        '<td class="n">'+sig.capPf+' pF</td>'+
        '<td class="n">'+sig.trNs+' ns</td>'+
        '<td class="n" style="color:var(--txt-dim)">'+sig.trMaxNs+' ns</td>'+
        '<td style="text-align:center">'+badgeHtml+'</td>'+
        '<td style="font-size:10px">'+recoHtml+'</td>'+
      '</tr>';
    }
    h+='</tbody></table></div>';
    h+='<p class="simNote" style="margin-top:8px">· <b>Norme I2C</b> : La capacité totale d\'une ligne ne doit pas dépasser 400 pF (ou 550 pF en Fast+). Le temps de montée dépend directement de la résistance de pull-up (<code>t_r ≈ 0.847 · R_pu · C_bus</code>). C_bus est ici celle du cuivre seul : ajouter celle des broches, jusqu\'à 10 pF par composant.</p>';

  }else if(r.methode==="uart"){
    const s=r.summary;
    h+='<div style="font-size:10.5px;color:var(--txt-dim);display:flex;gap:14px;flex-wrap:wrap">'+
      '<span>Débit : <b>'+s.baudrate+' bauds</b></span>'+
      '<span>Durée d\'un bit : <b>'+s.tbitNs+' ns</b></span>'+
      '<span>Temps de vol max : <b>'+s.maxFlightPs+' ps</b></span>'+
    '</div>'+
    '</div>';

    h+='<div style="max-height:340px;overflow-y:auto;border:1px solid var(--border2);border-radius:4px">'+
      '<table class="simBusTab">'+
        '<thead><tr>'+
          '<th>Signal</th>'+
          '<th>Net</th>'+
          '<th style="text-align:right">Longueur</th>'+
          '<th style="text-align:right">Temps de vol</th>'+
          '<th style="text-align:right">Durée du bit</th>'+
          '<th style="text-align:right">Ratio vol / bit</th>'+
          '<th style="text-align:center">Statut</th>'+
        '</tr></thead><tbody>';

    for(const sig of r.signals){
      let badgeHtml='<span class="simBadge simBadgeOk">EXCELLENT</span>';
      if(sig.status==="warning"){
        badgeHtml='<span class="simBadge simBadgeAlerte">ATTENTION</span>';
      }
      h+='<tr>'+
        '<td><span class="simBusRoleBtn simBusRoleData">'+esc(sig.role)+'</span></td>'+
        '<td>'+simBusFormatNetLabel(sig.net)+'</td>'+
        '<td class="n">'+sig.len+' mm</td>'+
        '<td class="n">'+sig.tflightPs+' ps</td>'+
        '<td class="n">'+sig.tbitNs+' ns</td>'+
        '<td class="n">'+sig.ratioPct+' %</td>'+
        '<td style="text-align:center">'+badgeHtml+'</td>'+
      '</tr>';
    }
    h+='</tbody></table></div>';
    h+='<p class="simNote" style="margin-top:8px">· <b>Liaison UART</b> : Le temps de vol sur le PCB est généralement négligeable (< 0.1% du temps bit). Les débits élevés (> 1 Mbauds) requièrent une vérification d\'adaptation d\'impédance en ligne de transmission.</p>';

  }else{
    // Timing (SPI, QSPI, RGMII, SDRAM, Custom)
    const s=r.summary;
    h+='<div style="font-size:10.5px;color:var(--txt-dim);display:flex;gap:12px;flex-wrap:wrap">'+
      '<span>Worst Hold Slack : <b style="color:'+(s.worstHoldSlack>=0?'#49c07a':'#ef4444')+'">'+(s.worstHoldSlack>0?'+':'')+s.worstHoldSlack+' ps</b></span>'+
      '<span>Worst Setup Slack : <b style="color:'+(s.worstSetupSlack>=0?'#49c07a':'#f59e0b')+'">'+(s.worstSetupSlack>0?'+':'')+s.worstSetupSlack+' ps</b></span>'+
      '<span>Skew max : <b>'+s.worstSkewPs+' ps</b></span>'+
      '<span>f = <b>'+s.freqMhz+' MHz</b> (T_cyc = '+_simR2(s.Tcyc)+' ns)</span>'+
    '</div>'+
    '</div>';

    h+='<div style="max-height:340px;overflow-y:auto;border:1px solid var(--border2);border-radius:4px">'+
      '<table class="simBusTab">'+
        '<thead><tr>'+
          '<th>Rôle</th>'+
          '<th>Sens</th>'+
          '<th>Horloge réf.</th>'+
          '<th>Net</th>'+
          '<th style="text-align:right">Longueur</th>'+
          '<th style="text-align:right">Temps vol</th>'+
          '<th style="text-align:right">Skew Δt</th>'+
          '<th style="text-align:right">Hold Slack</th>'+
          '<th style="text-align:right">Setup Slack</th>'+
          '<th style="text-align:center">Statut</th>'+
          '<th>Action / Reco</th>'+
        '</tr></thead><tbody>';

    for(const clkNet of SIM_BUS.clocks){
      const ci=r.clkMap[clkNet]||{len:0,tflight:0};
      h+='<tr style="background:rgba(59,130,246,0.08)">'+
        '<td><span class="simBusRoleBtn simBusRoleClk">CLK</span></td>'+
        '<td style="color:var(--txt-dim);font-size:10px">Maître ➔ Esclave</td>'+
        '<td style="color:var(--txt-dim)">réf.</td>'+
        '<td>'+simBusFormatNetLabel(clkNet)+'</td>'+
        '<td class="n">'+ci.len+' mm</td>'+
        '<td class="n"'+(ci.rcDelayPs?' title="Délai ligne: '+ci.tflight+' ps + Retard RC: '+ci.rcDelayPs+' ps"':'')+'>'+(ci.tflightTotal||ci.tflight)+' ps</td>'+
        '<td class="n" style="color:var(--txt-dim)">0 ps</td>'+
        '<td class="n" style="color:var(--txt-dim)">—</td>'+
        '<td class="n" style="color:var(--txt-dim)">—</td>'+
        '<td style="text-align:center"><span class="simBadge" style="background:rgba(59,130,246,0.2);color:#93c5fd">RÉF CLK</span></td>'+
        '<td style="color:var(--txt-dim)">—</td>'+
      '</tr>';
    }

    for(const sig of r.signals){
      let badgeHtml="";
      if(sig.status==="hold_violation"){
        badgeHtml='<span class="simBadge simBadgeCritique">VIOLATION HOLD (-'+Math.abs(sig.slackHPs)+' ps)</span>';
      }else if(sig.status==="setup_violation"){
        badgeHtml='<span class="simBadge simBadgeAlerte">VIOLATION SETUP (-'+Math.abs(sig.slackSuPs)+' ps)</span>';
      }else{
        badgeHtml='<span class="simBadge simBadgeOk">CONFORME (+'+sig.slackHPs+' ps)</span>';
      }

      h+='<tr>'+
        '<td><span class="simBusRoleBtn simBusRoleData">DATA</span></td>'+
        '<td style="font-size:10px;color:var(--txt-dim)">'+esc(sig.direction||"—")+'</td>'+
        '<td><span style="font-family:var(--mono);font-size:10px">'+esc(sig.clkRef)+'</span></td>'+
        '<td>'+simBusFormatNetLabel(sig.net)+'</td>'+
        '<td class="n">'+sig.len+' mm</td>'+
        '<td class="n"'+(sig.rcDelayPs?' title="Délai ligne: '+sig.tflightLine+' ps + Retard RC: '+sig.rcDelayPs+' ps"':'')+'>'+sig.tflight+' ps</td>'+
        '<td class="n" style="color:'+(sig.skewPs>=0?'var(--txt)':'var(--yellow)')+'">'+(sig.skewPs>0?'+':'')+sig.skewPs+' ps</td>'+
        '<td class="n" style="color:'+(sig.slackHPs>=0?'#49c07a':'#ef4444')+'">'+(sig.slackHPs>0?'+':'')+sig.slackHPs+' ps</td>'+
        '<td class="n" style="color:'+(sig.slackSuPs>=0?'#49c07a':'#f59e0b')+'">'+(sig.slackSuPs>0?'+':'')+sig.slackSuPs+' ps</td>'+
        '<td style="text-align:center">'+badgeHtml+'</td>'+
        '<td>'+(sig.action||"—")+'</td>'+
      '</tr>';
    }

    h+='</tbody></table></div>';
    if(SIM_BUS_FENETRES[s.fenetre])
      h+='<p class="simNote">· Fenêtre : '+esc(SIM_BUS_FENETRES[s.fenetre])+'.</p>';
    h+='<p class="simNote" style="margin-top:8px">· <b>Violation Hold</b> : le signal arrive trop vite sur le récepteur et écraserait la donnée précédente avant la fin de <code>t_h</code>. L\'ajout d\'un serpentin retarde la ligne pour la caler dans la fenêtre valide.<br>'+
       '· <b>Violation Setup</b> : le signal arrive trop tard sur le récepteur (piste trop longue). En SPI, sur <code>MISO</code>, le temps total compte l\'aller de l\'horloge + le délai esclave + le retour de la donnée.</p>';
  }

  h+='</div>';
  return h;
}

function simBusApres(){
  const box=simEl("simSortie");
  if(!box)return;
  box.querySelectorAll(".simBtnMeander").forEach(btn=>{
    btn.onclick=()=>{
      const net=btn.getAttribute("data-net");
      const addMm=parseFloat(btn.getAttribute("data-add"))||0;
      if(SIM_ED&&typeof SIM_ED.armerSerpentin==="function"){
        SIM_ED.armerSerpentin(net, addMm);
      }
    };
  });
}

function simBusExportCsv(){
  if(!SIM_BUS.result){
    SIM_BUS.erreur="Rien à exporter : simulez d'abord le bus.";
    simRendre();
    return;
  }
  const r=SIM_BUS.result;
  const n=v=>String(v).replace(".",",");
  /* `simCsvLigne` : un nom de bus, de net ou de composant qui porte un « ; »
     décalait toutes les colonnes de sa ligne. */
  const l=[simCsvLigne(["bus_nom",SIM_BUS.nom||"bus","protocole",r.protocole,"composant_1",SIM_BUS.comp1||"","composant_2",SIM_BUS.comp2||""])];
  if(r.methode==="i2c"){
    l.push("signal;net;longueur_mm;cap_pf;tr_ns;tr_max_ns;statut;rpu_max_k");
    for(const sig of r.signals){
      l.push(simCsvLigne([sig.role, sig.net, n(sig.len), n(sig.capPf), n(sig.trNs), n(sig.trMaxNs), sig.status, n(sig.rpuMaxK)]));
    }
  }else if(r.methode==="uart"){
    l.push("signal;net;longueur_mm;tflight_ps;tbit_ns;ratio_pct;statut");
    for(const sig of r.signals){
      l.push(simCsvLigne([sig.role, sig.net, n(sig.len), n(sig.tflightPs), n(sig.tbitNs), n(sig.ratioPct), sig.status]));
    }
  }else{
    l.push("role;direction;horloge_ref;net;longueur_mm;tflight_ps;skew_ps;hold_slack_ps;setup_slack_ps;statut;meander_opt_mm");
    for(const clk of SIM_BUS.clocks){
      const ci=r.clkMap[clk]||{len:0,tflight:0};
      /* le temps TOTAL, R série comprise : celui de l'écran et du skew */
      l.push(simCsvLigne(["HORLOGE","aller","ref",clk,n(ci.len),n(ci.tflightTotal||ci.tflight),0,0,0,"REF_CLK",0]));
    }
    for(const sig of r.signals){
      l.push(simCsvLigne(["DATA", sig.direction||"", sig.clkRef, sig.net, n(sig.len), n(sig.tflight), n(sig.skewPs), n(sig.slackHPs), n(sig.slackSuPs), sig.status, n(sig.meanderOptMm)]));
    }
  }
  const nom=(SIM_BUS.nom||"bus").toLowerCase().replace(/[^a-z0-9_-]+/g,"_")+"-"+r.protocole+".csv";
  simTelecharger("\ufeff"+l.join("\r\n")+"\r\n", nom, "text/csv;charset=utf-8");
}

function simBusExportJson(){
  const obj={
    nom:SIM_BUS.nom,
    comp1:SIM_BUS.comp1,
    comp2:SIM_BUS.comp2,
    protocole:SIM_BUS.protocole,
    params:{
      freqMhz:SIM_BUS.freqMhz,
      tsu:SIM_BUS.tsu,
      th:SIM_BUS.th,
      tcoMin:SIM_BUS.tcoMin,
      tcoMax:SIM_BUS.tcoMax,
      rpuK:SIM_BUS.rpuK,
      baudrate:SIM_BUS.baudrate
    },
    clocks:SIM_BUS.clocks,
    datas:SIM_BUS.datas,
    dataClockMap:SIM_BUS.dataClockMap,
    result:SIM_BUS.result
  };
  const nom=(SIM_BUS.nom||"bus").toLowerCase().replace(/[^a-z0-9_-]+/g,"_")+"-"+SIM_BUS.protocole+".json";
  simTelecharger(JSON.stringify(obj,null,2), nom, "application/json");
}
