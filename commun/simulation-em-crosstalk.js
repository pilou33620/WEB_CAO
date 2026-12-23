/* =============================================================================
   commun/simulation-em-crosstalk.js
   Simulation EM, famille SI — « Crosstalk », niveau 2, le scan normalisé.

   Découpé de commun/simulation-em.js, dont l'en-tête donne la liste des
   fichiers et leur ordre de chargement : scripts globaux, même portée.
   ============================================================================= */
"use strict";

/* ==========================================================================
   CROSSTALK — NIVEAU 2, LE SCAN NORMALISÉ
   --------------------------------------------------------------------------
   LA QUESTION : quel pic de bruit relatif une piste victime subit-elle, sans
   connaître ni la tension réelle du signal ni le protocole ? La réponse se lit
   en POUR-CENT de l'amplitude de l'agresseur, et en décibels.

   LES HYPOTHÈSES DE DÉPART
     · l'agresseur fait un échelon UNITAIRE (1 V, 100 %) ;
     · un temps de montée de référence t_r : celui de la piste sélectionnée
       (saisi, ou déduit de la CLASSE de son net), ou un t_r GLOBAL — 1 ns par
       défaut — quand on scanne toute la carte ;
     · des lignes ADAPTÉES à leurs deux bouts sur leur Z0 : on évalue le
       couplage direct, sans allers-retours de réflexions.

   CE QUE LE SERVEUR REND, PAR PAIRE (agresseur, victime) : [C] et [L] par la
   méthode des moments sur la coupe de chaque bloc, puis
     k_total = ½ (Cm/Cv + Lm/La)          le couplage géométrique pur
                 (Cv : capacité totale de la victime, La : self de l'agresseur)
     NEXT    = Kb si 2·T_d ≥ t_r, Kb·2·T_d / t_r sinon   (Kb = k_total / 2)
     FEXT    = |Kf|·T_d / t_r              (Kf = ½ (Lm/La − Cm/Cv))
   et un STATUT DRC — vert sous 3 %, orange jusqu'à 7 %, rouge au-delà, les
   deux seuils réglables — pour le NEXT, pour le FEXT, et pour la paire (le
   pire des deux).

   DEUX PORTÉES, LE MÊME CALCUL. La PISTE SÉLECTIONNÉE (rust/em/src/crosstalk) :
   ses voisines trouvées seules, le tableau Niveau 2, et la carte locale — OÙ,
   le long du parcours, le NEXT se fabrique. TOUTE LA CARTE
   (rust/analyse_carte, règle « diaphonie ») : toutes les paires voisines
   sous le t_r global, avec les mêmes formules et les mêmes seuils. Ces deux
   réglages-là — t_r global et seuils — sont ceux de la vérification de carte :
   un seul jeu, donc jamais deux verdicts pour le même longement.
   ========================================================================== */

const SIM_XT_ROUTE="/api/crosstalk";
const SIM_XT_FORMAT="cao-crosstalk-1";

/* L'état de la section. `saisie` ne porte que ce qui part au serveur pour la
   piste sélectionnée ; les seuils DRC et le t_r global vivent dans
   `SIM_CARTE.reglages`, partagés avec la vérification de carte. */
const SIM_XT={
  res:null, occupe:false, err:"", doc:null,
  /* La carte locale ne porte que le NEXT : le FEXT co-propage avec
     l'agresseur, et tout ce qui se couple arrive au même instant. */
  sens:"next",
  /* La chaleur peinte le long des victimes, et les plages à risque : sur le
     cuivre, allumées d'office. Les montrer ou les cacher ne relance rien. */
  risques:true, chaleur:true,
  /* Les victimes éteintes à la main, par net : un geste d'affichage. */
  caches:{},
  /* Le point que la réglette lit, en fraction du parcours. */
  pos:0.5,
  avance:false,
  /* `tr` en secondes, 0 = déduit de la classe du net agresseur. */
  saisie:{tr:0, distance:0, longueur:0, adjacentes:true, seuil:-40,
          risque:50},
  /* TOUTE LA CARTE : son résultat, son verrou, et ce que le tableau montre. */
  carte:{res:null, err:"", occupe:false, unite:1, tout:false,
         /* Les paires colorées sur le layout, au statut DRC. */
         peindre:true}
};

/* Ce que valent les réglages repliés quand on n'y a pas touché. */
const SIM_XT_AVANCE_DEFAUTS={distance:0, longueur:0, adjacentes:true,
                             risque:50};
const SIM_XT_AVANCE_NOMS={
  distance:"distance de présélection", longueur:"longement minimal",
  adjacentes:"couches adjacentes", risque:"seuil de zone à risque"
};

/* LES RÉGLAGES REPLIÉS QUI NE SONT PLUS À LEUR DÉFAUT, nommés : un réglage
   qui pilote le résultat ne se cache pas. */
function simXtAvanceEcarts(){
  const s=SIM_XT.saisie||{}, out=[];
  for(const cle of Object.keys(SIM_XT_AVANCE_DEFAUTS)){
    const d=SIM_XT_AVANCE_DEFAUTS[cle], v=s[cle];
    if(typeof d==="boolean"){ if(!!v!==d)out.push(SIM_XT_AVANCE_NOMS[cle]); continue; }
    const x=parseFloat(v);
    if(isFinite(x)?Math.abs(x-d)>1e-9:(String(v||"").trim()!==""))
      out.push(SIM_XT_AVANCE_NOMS[cle]);
  }
  return out;
}

function simXtAvanceOuvert(){
  return !!SIM_XT.avance||simXtAvanceEcarts().length>0;
}

function simXtAvanceBouton(){
  const ecarts=simXtAvanceEcarts();
  const ouvert=simXtAvanceOuvert();
  const titre=ecarts.length
    ? "Ces réglages ne sont plus à leur valeur par défaut et pilotent le "+
      "résultat : "+ecarts.join(", ")+"."
    : "La présélection géométrique et le seuil des zones à risque : ils ont "+
      "un défaut qui marche, ou se déduisent quand on les laisse vides.";
  return '<button class="tb mini simXtAvanceBtn'+
    (ecarts.length?" on":"")+'" id="simXtAvanceBtn" title="'+esc(titre)+'">'+
    (ouvert?"▾":"▸")+" avancés"+
    (ecarts.length?" · "+ecarts.length+" modifié"+(ecarts.length>1?"s":""):"")+
    "</button>";
}

function simXtAvanceAppliquer(){
  const g=simEl("simXtAvance");
  if(g&&g.classList)g.classList.toggle("simXtPlie",!simXtAvanceOuvert());
  const b=simEl("simXtAvanceBtn");
  if(b){
    const tmp=document.createElement("div");
    tmp.innerHTML=simXtAvanceBouton();
    const neuf=tmp.firstChild;
    if(neuf){b.className=neuf.className; b.title=neuf.title;
             b.textContent=neuf.textContent;}
  }
}

/* Le transport : le même serveur que les autres analyses. */
async function simXtLancer(doc){
  await simConnecter();
  const rep=await fetch(SIM_BASE+SIM_XT_ROUTE,{
    method:"POST", headers:Object.assign({"Content-Type":"application/json"},ENTETE_WEB),
    body:JSON.stringify(doc)
  });
  if(!rep.ok)throw new Error(await simErreur(rep));
  const res=await rep.json();
  if(!res||!res.etape0)throw new Error("Réponse inattendue du serveur.");
  return res;
}

/* ==========================================================================
   LES SEUILS DRC ET LE STATUT
   --------------------------------------------------------------------------
   UN SEUL JEU, CELUI DE LA VÉRIFICATION DE CARTE. Le statut se recalcule ICI
   à partir des niveaux rendus : changer un seuil re-juge la fiche sans
   relancer le calcul — les niveaux, eux, ne dépendent que du cuivre et du
   front.
   ========================================================================== */
function simXtSeuils(){
  if(typeof simCarteReglagesCharger==="function")simCarteReglagesCharger();
  const r=SIM_CARTE.reglages;
  return {orange:(r.xt_orange>0?r.xt_orange:3)/100,
          rouge:(r.xt_rouge>0?r.xt_rouge:7)/100};
}
function simXtStatut(v){
  const s=simXtSeuils();
  return v>s.rouge?"rouge":(v>=s.orange?"orange":"vert");
}
/* « non calculé » passe devant vert : un zéro faute de calcul ne rassure pas. */
const SIM_XT_ORDRE_STATUT={vert:0, non_calcule:1, orange:2, rouge:3};
function simXtPireStatut(liste){
  let p="vert";
  for(const s of (liste||[]))
    if((SIM_XT_ORDRE_STATUT[s]||0)>SIM_XT_ORDRE_STATUT[p])p=s;
  return p;
}
/* Les statuts d'une paire, re-jugés aux seuils courants. `somme` : celui
   de la victime sous TOUS ses agresseurs — quand le serveur l'a sommée —,
   et il compte dans le statut de la paire : aucun ne dépasse seul, ensemble
   ils franchissent. */
function simXtStatuts(c){
  const n=c.non_calcule?"non_calcule":simXtStatut(+c.next||0),
        f=c.non_calcule?"non_calcule":simXtStatut(+c.fext||0);
  const S=c.somme, s=S?simXtPireStatut([simXtStatut(+S.next||0),
                                       simXtStatut(+S.fext||0)]):null;
  return {next:n, fext:f, somme:s,
          paire:simXtPireStatut(s?[n,f,s]:[n,f])};
}
/* Le statut d'un résultat : ses victimes confirmées, et celles que le calcul n'a pas su chiffrer. */
function simXtStatutTout(r){
  return simXtPireStatut((r.couples||[]).filter(c=>c.confirmee||c.non_calcule)
    .map(c=>simXtStatuts(c).paire));
}
function simXtStatutNom(s){return s==="non_calcule"?"non calculé":s;}
/* Le nom de la somme, tel qu'on le lit. */
function simXtSommeNom(mode){
  return mode==="rss"?"quadratique":"en phase";
}
/* Ce que le calcul a pris : pertes ou non, et la somme — LUS DANS LE
   RÉSULTAT, pas dans les réglages courants, qui ont pu changer depuis. */
function simXtCalculDit(r){
  const reg=(r&&r.reglages)||{};
  const pertes=r&&("pertes" in r)?!!r.pertes:!!reg.pertes;
  const mode=(r&&(r.somme_mode||reg.somme))||"pire";
  return (pertes?"pertes R, G au genou du front":"sans pertes (pire cas)")+
         " · agresseurs sommés "+simXtSommeNom(mode);
}

/* LES PERTES ET LA SOMME DES AGRESSEURS : deux réglages du CALCUL, partagés
   par le panneau Crosstalk et la vérification de carte. Ils vivent dans
   `SIM_CARTE.reglages` ; `pre` préfixe les identifiants de chaque panneau. */
function simXtCtrlPertesSomme(pre){
  const r=SIM_CARTE.reglages||{};
  return '<label class="simSuivre" title="'+esc(
      "Les pertes de la ligne — R (effet de peau) et G (tan δ) — évaluées au "+
      "genou du front, 0,35/t_r. Elles ne font qu'ÔTER du bruit : coupées, le "+
      "niveau 2 reste le pire cas normalisé. Sensibles au-delà de quelques "+
      "centimètres sous un front de 100 ps et moins ; à 1 ns, quelques %.")+
    '"><input type="checkbox" id="'+pre+'Pertes"'+(r.xt_pertes?" checked":"")+
    "> pertes R, G</label>"+
    '<span class="simGr"><span class="pnl-lbl">Σ agresseurs</span>'+
    '<select id="'+pre+'Somme" title="'+esc(
      "Plusieurs agresseurs sur une victime : EN PHASE, la somme arithmétique "+
      "— tous basculent ensemble, le pire cas ; QUADRATIQUE, la racine de la "+
      "somme des carrés — des agresseurs indépendants (power sum).")+'">'+
    '<option value="pire"'+(r.xt_somme==="rss"?"":" selected")+
    ">en phase</option>"+
    '<option value="rss"'+(r.xt_somme==="rss"?" selected":"")+
    ">quadratique</option></select></span>";
}
/* Les branche : `apres` est appelé une fois la valeur écrite. */
function simXtCtrlPertesSommeBrancher(pre,apres){
  const r=SIM_CARTE.reglages;
  const p=simEl(pre+"Pertes"), s=simEl(pre+"Somme");
  if(p){p.checked=!!r.xt_pertes;
        p.onchange=function(){r.xt_pertes=!!this.checked;apres();};}
  if(s){s.value=r.xt_somme==="rss"?"rss":"pire";
        s.onchange=function(){r.xt_somme=this.value==="rss"?"rss":"pire";apres();};}
}
/* Des décibels lisibles : un niveau nul — un FEXT en milieu homogène, par
   exemple — n'a pas de décibels, et « −300 dB » se lirait comme une mesure. */
function simXtDb(db){
  return (db==null||!isFinite(db)||db<=-299)?"—":simNb(db,1);
}
function simXtPastille(s){
  return '<span class="simXtSt simXtSt-'+s+'">'+
         esc(simXtStatutNom(s))+"</span>";
}

/* LE FEXT PLAFONNÉ (`fext_sature`, crosstalk.FEXT_PLAFOND) : au-delà de 50 %
   le serveur n'applique plus la loi linéaire |Kf|·T_d/t_r, il rend le plafond.
   Le chiffre affiché est alors une borne, et il faut le dire à côté. */
const SIM_XT_FEXT_PLAFOND="plafonné à 50 % : l'écart de retard des modes pair "+
  "et impair dépasse le front, la loi linéaire |Kf|·T_d/t_r ne vaut plus "+
  "(lignes seules, avant pertes et hors fente)";
function simXtFextPlafond(c){
  return (c&&c.fext_sature)?' <span class="simTag" title="'+
    esc("FEXT "+SIM_XT_FEXT_PLAFOND)+'">plafonné</span>':"";
}

/* Les réglages tels que le serveur les lit : secondes, fractions, mm. */
function simXtReglages(){
  const s=SIM_XT.saisie, seuils=simXtSeuils();
  return {
    t_r:s.tr>0?s.tr:0,
    tr_classes:Object.assign({},(SIM_CARTE.reglages||{}).tr||{}),
    /* LA PORTEUSE RF DU PANNEAU DE VÉRIFICATION, en hertz : un agresseur de
       classe RF sans front saisi se juge alors à t_r = 0,35 / f au lieu du
       front de sa classe (100 ps), et la fiche le dit. */
    porteuse_rf:Math.max(0,+((SIM_CARTE.reglages||{}).porteuse)||0),
    seuil_orange:seuils.orange, seuil_rouge:seuils.rouge,
    pertes:!!SIM_CARTE.reglages.xt_pertes,
    somme:SIM_CARTE.reglages.xt_somme==="rss"?"rss":"pire",
    distance_max:Math.max(0,+s.distance||0),
    longueur_min:Math.max(0,+s.longueur||0),
    couches_adjacentes:!!s.adjacentes,
    seuil_db:+s.seuil,
    risque:Math.max(0.01,Math.min(0.99,(+s.risque||50)/100))
  };
}

function simXtCase(id,texte,titre){
  return '<label class="simSuivre" title="'+esc(titre)+'">'+
         '<input type="checkbox" id="'+id+'"> '+esc(texte)+"</label>";
}

/* ==========================================================================
   LES COMMANDES
   --------------------------------------------------------------------------
   TROIS RANGÉES EN FAÇADE : la piste sélectionnée (son front, le seuil de
   confirmation), les seuils DRC, et toute la carte (son front global). La
   présélection se replie : elle a un défaut qui marche.
   ========================================================================== */
function simCorpsCrosstalk(){
  return ''+
  '<div class="pnl-bar simRefBar" id="simRefBar"></div>'+
  '<div class="pnl-bar simBarF" id="simBarSignal">'+
    '<span class="pnl-lbl" id="simBarSignalLbl">Piste sélectionnée</span>'+
    '<span class="simGr" id="simGrTr"><span class="pnl-lbl">t<sub>r</sub></span>'+
    simChamp("simXtTr","Le temps de montée de l'agresseur sélectionné, en "+
      "nanosecondes. VIDE = déduit de la CLASSE de son net (Horloge 2 ns, "+
      "Rapide 1 ns, RF 100 ps, Lent 10 ns… — les fronts du tableau des "+
      "classes de la vérification de carte). Une classe sans front (Masse, "+
      "Alimentation…) se juge comme Lent, 10 ns ; 1 ns seulement pour un net "+
      "sans classe. La fiche dit lequel a servi.")+
    '<span class="simU">ns</span>'+
    '<span class="simU simFaible" id="simXtTrDit"></span></span>'+
    '<span class="simGr"><span class="pnl-lbl">confirmation</span>'+
    simChamp("simXtSeuil","En deçà, la voisine reste au tableau AVEC ses "+
      "niveaux, mais n'est ni peinte ni comptée. Il s'applique au pire du "+
      "NEXT et du FEXT : c'est une atténuation, il est négatif (−40 dB = "+
      "1 %).")+
    '<span class="simU">dB</span></span>'+
    simXtAvanceBouton()+
  '</div>'+
  '<div class="pnl-bar simBarF" id="simBarSeuils">'+
    '<span class="pnl-lbl">Statut DRC</span>'+
    '<span class="simGr"><span class="pnl-lbl">orange dès</span>'+
    simChamp("simXtOrange","Au-dessus, le niveau passe ORANGE ; en dessous il "+
      "est VERT. En % de l'amplitude de l'agresseur (3 % par défaut). Le même "+
      "seuil que la vérification de carte.")+
    '<span class="simU">%</span></span>'+
    '<span class="simGr"><span class="pnl-lbl">rouge au-delà de</span>'+
    simChamp("simXtRouge","Au-delà, le niveau est ROUGE (7 % par défaut). "+
      "Changer un seuil re-juge la fiche sans relancer le calcul.")+
    '<span class="simU">%</span></span>'+
    simXtCtrlPertesSomme("simXt")+
  '</div>'+
  '<div id="simXtAvance"'+(simXtAvanceOuvert()?"":' class="simXtPlie"')+'>'+
  '<div class="pnl-bar simBarF">'+
    '<span class="pnl-lbl">Présélection</span>'+
    '<span class="simGr"><span class="pnl-lbl">distance</span>'+
    simChamp("simXtDist","La distance latérale au-delà de laquelle une piste "+
      "n'est plus candidate. VIDE = déduite : trois fois le plus grand de la "+
      "largeur de piste et de la hauteur au plan — la règle 3W vue des deux "+
      "côtés.")+
    '<span class="simU">mm</span></span>'+
    '<span class="simGr"><span class="pnl-lbl">longement mini</span>'+
    simChamp("simXtLong","En deçà, c'est un croisement et non un longement. "+
      "VIDE = déduit de l'écart et de la hauteur au plan.")+
    '<span class="simU">mm</span></span>'+
    simXtCase("simXtAdj","couches adjacentes",
      "Deux pistes SUPERPOSÉES sans plan entre elles couplent souvent PLUS "+
      "que les mêmes côte à côte : elles sont résolues à part et comptées. "+
      "Celles qu'un plan de référence sépare sont écartées : le plan est un "+
      "écran.")+
    '<span class="simGr"><span class="pnl-lbl">zone à risque</span>'+
    simChamp("simXtRisque","La fraction du PIRE POINT de chaque victime "+
      "au-delà de laquelle la portion se peint sur le cuivre. 50 % sépare une "+
      "crête de son pied.")+
    '<span class="simU">%</span></span>'+
  '</div>'+
  '</div>'+
  '<div class="pnl-bar simBarFixe">'+
    '<button class="tb mini on" id="simXtGo" title="Le niveau 2 de la piste '+
      'sélectionnée : ses voisines, k_total, NEXT, FEXT et leur statut">'+
      '▶ Analyser la piste</button>'+
    '<button class="tb mini" id="simXtCsv" title="Le tableau Niveau 2 et la '+
      'carte locale, position par position">.csv</button>'+
    '<button class="tb mini" id="simXtJson" title="Le problème lui-même, '+
      'rejouable">.json</button>'+
    '<button class="tb mini" id="simXtRapport" title="Le rapport COMPLET en '+
      'texte : statut, tableau, réserves, présélection, plan de référence, '+
      'hypothèses">rapport</button>'+
  '</div>'+
  '<div class="pnl-bar simBarFixe" id="simBarCarteXt">'+
    '<span class="pnl-lbl">Toute la carte</span>'+
    '<span class="simGr"><span class="pnl-lbl">t<sub>r</sub> global</span>'+
    simChamp("simXtTrCarte","Le temps de montée de référence appliqué à TOUTES "+
      "les paires de la carte, en nanosecondes : 1 ns par défaut, la majorité "+
      "des fronts rapides du numérique moderne. Le même que la règle "+
      "« diaphonie » de la vérification de carte.")+
    '<span class="simU">ns</span></span>'+
    '<button class="tb mini on" id="simXtCarteGo" title="Toutes les paires '+
      'de pistes voisines de la carte, sous le t_r global : k_total, NEXT, '+
      'FEXT et statut, paire par paire">▶ Toute la carte</button>'+
    '<button class="tb mini" id="simXtCarteCsv" title="Le tableau de toutes '+
      'les paires">.csv</button>'+
  '</div>';
}

/* ==========================================================================
   BRANCHEMENT
   --------------------------------------------------------------------------
   CE QUI PART AU SERVEUR JETTE LE RÉSULTAT QU'IL A PRODUIT : le front de la
   piste, la confirmation, la présélection — et le t_r global pour le tableau
   de toute la carte. LES SEUILS DRC NE JETTENT RIEN : ils re-jugent des
   niveaux qui ne dépendent que du cuivre et du front.
   ========================================================================== */
function simBrancherCrosstalk(){
  simXtSaisieEcrire();
  simRefEcrire();
  const pose=(id,quoi,fn)=>{const e=simEl(id);if(e)e[quoi]=fn;};
  pose("simXtGo","onclick",simXtGo);
  pose("simXtCsv","onclick",simXtExportCsv);
  pose("simXtJson","onclick",simXtExportJson);
  pose("simXtRapport","onclick",simXtExportRapport);
  pose("simXtCarteGo","onclick",simXtCarteGo);
  pose("simXtCarteCsv","onclick",simXtExportCarteCsv);
  pose("simXtAvanceBtn","onclick",function(){
    SIM_XT.avance=!simXtAvanceOuvert();
    simXtAvanceAppliquer();
  });
  const jeter=function(quoi){
    simXtSaisie();
    simXtTrDire();
    if(SIM_XT.res&&!SIM_XT.occupe){
      SIM_XT.res=null;
      SIM_XT.err=quoi+" : relancez l'analyse.";
      simRendre(); simRepeindre();
    }
  };
  const champs={simXtTr:"Le temps de montée a changé",
                simXtSeuil:"Le seuil de confirmation a changé",
                simXtDist:"Le seuil de distance a changé",
                simXtLong:"Le longement minimal a changé",
                simXtRisque:"Le seuil de zone à risque a changé"};
  for(const id of Object.keys(champs))
    pose(id,"oninput",function(){jeter(champs[id]);});
  pose("simXtAdj","onchange",function(){
    SIM_XT.saisie.adjacentes=this.checked;
    jeter("La portée en couches a changé");
  });
  /* LES SEUILS DRC : partagés avec la vérification de carte, gardés avec
     elle, et ils ne jettent rien. */
  for(const [id,cle] of [["simXtOrange","xt_orange"],["simXtRouge","xt_rouge"]])
    pose(id,"oninput",function(){
      const v=simLireNb(this.value);
      if(v>0&&v<100){
        SIM_CARTE.reglages[cle]=v;
        if(typeof simCarteReglagesGarder==="function")simCarteReglagesGarder();
        simRendre(); simRepeindre();
      }
    });
  /* LES PERTES ET LA SOMME CHANGENT LES NIVEAUX : les deux résultats,
     piste et carte entière, partent. */
  simXtCtrlPertesSommeBrancher("simXt",function(){
    if(typeof simCarteReglagesGarder==="function")simCarteReglagesGarder();
    const quoi=["Les pertes ou la somme des agresseurs ont changé"];
    let jete=false;
    if(SIM_XT.res&&!SIM_XT.occupe){
      SIM_XT.res=null; SIM_XT.err=quoi+" : relancez l'analyse."; jete=true;
    }
    if(SIM_XT.carte.res&&!SIM_XT.carte.occupe){
      SIM_XT.carte.res=null;
      SIM_XT.carte.err=quoi+" : relancez « toute la carte »."; jete=true;
    }
    if(jete){simRendre(); simRepeindre();}
  });
  pose("simXtTrCarte","oninput",function(){
    const v=simLireNb(this.value);
    if(v>0){
      SIM_CARTE.reglages.xt_tr=v*1e-9;
      if(typeof simCarteReglagesGarder==="function")simCarteReglagesGarder();
      if(SIM_XT.carte.res&&!SIM_XT.carte.occupe){
        SIM_XT.carte.res=null;
        SIM_XT.carte.err="Le t_r global a changé : relancez « toute la carte ».";
        simRendre();
      }
    }
  });
}

/* LES RÉGLAGES D'AFFICHAGE, DANS LA FICHE : ils se rebranchent à chaque
   rendu, puisque la fiche se réécrit. */
function simXtSensBrancher(){
  const z=simEl("simXtVoirRisques");
  if(z)z.onclick=function(){
    SIM_XT.risques=!SIM_XT.risques;
    simRendre();
    if(SIM_ED&&typeof SIM_ED.redessiner==="function")SIM_ED.redessiner();
  };
  const ch=simEl("simXtVoirChaleur");
  if(ch)ch.onclick=function(){
    SIM_XT.chaleur=!SIM_XT.chaleur;
    simRendre();
    if(SIM_ED&&typeof SIM_ED.redessiner==="function")SIM_ED.redessiner();
  };
  const g=simEl("simXtPos");
  if(g)g.oninput=function(){simXtCurseurPoser(+this.value);};
  for(const b of document.querySelectorAll("[data-xtvic]"))
    b.onchange=function(){
      const net=this.getAttribute("data-xtvic");
      if(!SIM_XT.caches)SIM_XT.caches={};
      SIM_XT.caches[net]=!this.checked;
      simRendre();
      if(SIM_ED&&typeof SIM_ED.redessiner==="function")SIM_ED.redessiner();
    };
  /* TOUTE LA CARTE : une ligne du tableau centre la vue sur la paire. */
  for(const b of document.querySelectorAll("[data-xtpaire]"))
    b.onclick=function(){
      const p=simXtCartePaires()[+this.getAttribute("data-xtpaire")];
      const u=SIM_XT.carte.unite||1;
      if(p&&p.x!=null&&SIM_ED&&typeof SIM_ED.centrerSurVia==="function")
        SIM_ED.centrerSurVia(p.x*u,p.y*u);
    };
  const t=simEl("simXtCarteTout");
  if(t)t.onchange=function(){
    SIM_XT.carte.tout=this.checked;simRendre();
    if(SIM_ED&&typeof SIM_ED.redessiner==="function")SIM_ED.redessiner();
  };
  const pc=simEl("simXtCartePeindre");
  if(pc)pc.onchange=function(){
    SIM_XT.carte.peindre=this.checked;
    if(SIM_ED&&typeof SIM_ED.redessiner==="function")SIM_ED.redessiner();
  };
}

/* LES CHAMPS SONT LUS EN NOMBRES : la virgule décimale est une affaire
   d'affichage. Un champ VIDE est une intention — « déduis-le » — et vaut
   zéro ; une saisie illisible retombe sur la valeur précédente. */
function simXtSaisie(){
  const lu=(id,defaut,videZero)=>{
    const e=simEl(id);
    if(!e)return defaut;
    const t=String(e.value||"").trim();
    if(!t)return videZero?0:defaut;
    const v=simLireNb(t);
    return isFinite(v)?v:defaut;
  };
  const s=SIM_XT.saisie;
  const tr=lu("simXtTr",s.tr*1e9,true);
  s.tr=tr>0?tr*1e-9:0;
  s.seuil=lu("simXtSeuil",s.seuil);
  s.distance=lu("simXtDist",s.distance,true);
  s.longueur=lu("simXtLong",s.longueur,true);
  s.risque=lu("simXtRisque",s.risque);
  return s;
}

function simXtSaisieEcrire(){
  const s=SIM_XT.saisie;
  const met=(id,v)=>{const e=simEl(id);if(e)e.value=v;};
  met("simXtTr",s.tr>0?simNbLibre(+(s.tr*1e9).toPrecision(6)):"");
  met("simXtSeuil",simNbLibre(s.seuil));
  met("simXtDist",s.distance?simNbLibre(s.distance):"");
  met("simXtLong",s.longueur?simNbLibre(s.longueur):"");
  met("simXtRisque",simNbLibre(s.risque));
  const e=simEl("simXtAdj");
  if(e)e.checked=!!s.adjacentes;
  if(typeof simCarteReglagesCharger==="function")simCarteReglagesCharger();
  const r=SIM_CARTE.reglages||{};
  met("simXtOrange",simNbLibre(r.xt_orange>0?r.xt_orange:3));
  met("simXtRouge",simNbLibre(r.xt_rouge>0?r.xt_rouge:7));
  met("simXtTrCarte",simNbLibre(+((r.xt_tr>0?r.xt_tr:1e-9)*1e9).toPrecision(6)));
  simXtTrDire();
}

/* CE QUE LE CHAMP VIDE VEUT DIRE, écrit à côté de lui : le front que la
   dernière analyse a pris, et d'où. */
function simXtTrDire(){
  const e=simEl("simXtTrDit");
  if(!e)return;
  const r=SIM_XT.res;
  if(SIM_XT.saisie.tr>0){e.textContent="saisi";return;}
  e.textContent=(r&&r.t_r)
    ? "vide → "+simDureeXt(r.t_r)+" ("+(r.classe?"classe "+r.classe
                                               :"classe inconnue")+")"
    : "vide → classe du net";
}

/* ==========================================================================
   LE PROBLÈME, ET SON ENVOI
   ========================================================================== */
function simXtProbleme(){
  if(!SIM_ED||typeof SIM_ED.problemeCrosstalk!=="function"){
    SIM_XT.err="Cet outil ne sait pas décrire de problème de crosstalk.\n"+
      "Il lui faut, en plus de la géométrie : les positions des vias de "+
      "couture le long du parcours, les discontinuités du plan de référence, "+
      "et les vias de masse.";
    return null;
  }
  const p=SIM_ED.problemeCrosstalk(simSaisie());
  if(!p||p.erreur){
    SIM_XT.err=((p&&p.erreur)||"Rien à analyser.")+
               ((p&&p.conseil)?"\n"+p.conseil:"");
    return null;
  }
  const doc=p.doc;
  doc.format=SIM_XT_FORMAT;
  doc.source=SIM_ED.outil||"";
  doc.reference_nets=simRefListe();
  doc.reglages=simXtReglages();
  /* RIEN D'AUTRE : ni bande, ni ports, ni matrice. Le front et les seuils
     sont dans `reglages`, la classe du net dans `natures`. */
  delete doc.analyse;
  SIM_XT.err="";
  return p;
}

/* Oublier le résultat de la piste. Celui de toute la carte reste : il ne
   dépend pas de la sélection. */
function simXtOublier(){
  const avait=!!SIM_XT.res;
  SIM_XT.res=null; SIM_XT.doc=null;
  return avait;
}

/* CHAQUE `simRendre` EST SUIVI D'UN `simRepeindre` : la chaleur et les zones
   vivent sur le canevas, et sans redessin elles n'apparaîtraient qu'au
   déplacement suivant. */
async function simXtGo(){
  if(SIM_XT.occupe)return;
  SIM_XT.res=null; SIM_XT.err=""; simRendre(); simRepeindre();
  simXtSaisie();
  const p=simXtProbleme();
  if(!p){simRendre();simRepeindre();return;}
  const gen=SIM_GEN;
  SIM_XT.occupe=true; simProgresDemarrer(); simRendre();
  try{
    const res=await simXtLancer(p.doc);
    if(gen===SIM_GEN){SIM_XT.res=res; SIM_XT.doc=p.doc; SIM_XT.portee=p.portee||"";}
  }catch(e){
    if(gen===SIM_GEN)SIM_XT.err=e.message||String(e);
  }finally{
    SIM_XT.occupe=false;
    simProgresFini();
    simRendre(); simRepeindre();
    simXtTrDire();
    if(gen!==SIM_GEN)simApresPerime();
  }
}

/* ==========================================================================
   TOUTE LA CARTE
   --------------------------------------------------------------------------
   LA RÈGLE « DIAPHONIE » DE LA VÉRIFICATION DE CARTE, SEULE : chaque paire de
   pistes voisines, sous le t_r global, avec les mêmes formules et les mêmes
   seuils. Le serveur rend toutes les paires — vertes comprises —, et le
   tableau montre d'office celles qui passent orange ou rouge.
   ========================================================================== */
async function simXtCarteGo(){
  const C=SIM_XT.carte;
  if(C.occupe)return;
  C.occupe=true; C.err=""; C.res=null;
  simProgresDemarrer(); simRendre();
  try{
    if(!SIM_ED||typeof SIM_ED.carteEntiere!=="function")
      throw new Error("Cet outil ne sait pas encore décrire sa carte entière.");
    const rev=simRevision();
    const c=SIM_ED.carteEntiere();
    if(!c||c.erreur)
      throw new Error(((c&&c.erreur)||"Rien à analyser.")+
                      (c&&c.conseil?"\n"+c.conseil:""));
    if(typeof simCarteReglagesCharger==="function")simCarteReglagesCharger();
    await simConnecter();
    const envoi=await simCorpsJson(Object.assign({format:SIM_CARTE_FORMAT},c.doc,
                                   {reglages:simCarteReglagesDoc(),
                                    regles:["diaphonie"]}));
    const rep=await fetch((SIM_BASE||"")+SIM_CARTE_ROUTE,{
      method:"POST", headers:envoi.headers, body:envoi.body
    });
    let corps=null;
    try{corps=await rep.json();}catch(e){corps=null;}
    if(!rep.ok)
      throw new Error((corps&&corps.detail)||
                      ("Le serveur a refusé l'analyse ("+rep.status+")."));
    if(!corps||!Array.isArray(corps.constats))        // voir simCarteGo
      throw new Error("Le serveur a répondu sans rapport lisible.");
    C.res=corps; C.rev=rev;
    C.unite=+c.doc.unite_mm||1;
  }catch(e){
    C.res=null;
    C.err=(e&&e.message)||String(e);
  }finally{
    C.occupe=false;
    simOublierPerimes();   // la carte a changé pendant le calcul : ce résultat est celui d'une autre carte
    simProgresFini();
    simRendre();
  }
}

/* TOUTE LA CARTE, COLORÉE SUR LE LAYOUT : la portion de chaque victime qui
   fait face à son agresseur, à la couleur du statut DRC de la paire,
   re-jugé aux seuils courants. Les paires vertes ne se peignent qu'avec
   « montrer aussi les paires vertes » ; les rouges passent par-dessus. Le
   trait est EN PIXELS : il désigne du cuivre à toute échelle. Les traits
   sont dans les unités de l'outil, celles de `w2s`. */
function simXtCartePeinture(){
  const C=SIM_XT.carte;
  if(typeof SIM==="undefined"||!SIM.ouvert||SIM.analyse!=="crosstalk"||
     !C.res||C.peindre===false)return [];
  const out=[];
  for(const p of simXtCartePaires()){
    const s=simXtStatuts(p).paire;
    if(s==="vert"&&!C.tout)continue;
    if((p.traits||[]).length)out.push({s:s, traits:p.traits});
  }
  return out.sort((a,b)=>SIM_XT_ORDRE_STATUT[a.s]-SIM_XT_ORDRE_STATUT[b.s]);
}
function simXtCarteTrace(c,dpr,w2s){
  if(typeof w2s!=="function")return;
  const L=simXtCartePeinture();
  if(!L.length)return;
  c.save();
  c.setTransform(dpr||1,0,0,dpr||1,0,0);
  c.lineCap="round";
  c.globalAlpha=0.85;
  for(const x of L){
    c.strokeStyle=SIM_XT_COULEUR_STATUT[x.s];
    c.lineWidth=x.s==="vert"?3:5;
    c.beginPath();
    for(const t of x.traits){
      const a=w2s(t[0],t[1]), b=w2s(t[2],t[3]);
      if(!a||!b||!isFinite(a.x)||!isFinite(b.x))continue;
      c.moveTo(a.x,a.y); c.lineTo(b.x,b.y);
    }
    c.stroke();
  }
  c.restore();
}

/* LES VICTIMES À PLUSIEURS AGRESSEURS, sommés : ce qu'aucune paire ne dit
   seule. Le statut se re-juge aux seuils courants, comme celui des paires. */
function simXtCarteSommes(d){
  const L=(d.sommes||[]).map(x=>({x:x,s:simXtPireStatut(
            [simXtStatut(+x.next||0),simXtStatut(+x.fext||0)])}))
    .filter(y=>SIM_XT.carte.tout||y.s!=="vert");
  if(!L.length)return "";
  let h='<p class="simNote"><b>Σ agresseurs</b> — somme '+
    esc(simXtSommeNom(d.somme_mode))+" de tous les voisins d’une victime "+
    "(NEXT et FEXT chacun de leur côté) :</p>"+
    '<table class="simTab simXtN2"><thead><tr><th>victime</th>'+
    "<th>agresseurs</th><th>Σ NEXT</th><th>Σ FEXT</th><th>statut</th>"+
    "</tr></thead><tbody>";
  for(const y of L.slice(0,200))
    h+="<tr><td><b>"+esc(y.x.victime)+"</b></td><td>"+
       esc((y.x.agresseurs||[]).join(", "))+"</td><td>"+
       simXtPct(y.x.next)+" %</td><td>"+simXtPct(y.x.fext)+" %</td><td>"+
       simXtPastille(y.s)+"</td></tr>";
  return h+"</tbody></table>";
}

/* Toutes les paires que le serveur a jugées, dans son ordre (le pire en
   tête). */
function simXtCartePaires(){
  const r=SIM_XT.carte.res;
  return (r&&r.bilan&&r.bilan.diaphonie&&r.bilan.diaphonie.paires)||[];
}

function simXtCarteFiche(){
  const C=SIM_XT.carte;
  if(C.occupe)
    return '<div class="simXtBloc"><b>Toute la carte</b>'+
      simProgres("Toutes les paires de pistes voisines : section résolue "+
                 "par la méthode des moments à l'écart réel, puis le niveau 2 "+
                 "sous le t_r global.")+"</div>";
  if(C.err)return '<div class="simXtBloc"><b>Toute la carte</b><p class="simErr">'+
                  esc(C.err)+"</p></div>";
  if(!C.res)return "";
  const d=(C.res.bilan&&C.res.bilan.diaphonie)||{};
  const paires=simXtCartePaires();
  const seuils=simXtSeuils();
  const st=paires.map(p=>simXtStatuts(p).paire);
  const n={vert:0, orange:0, rouge:0};
  for(const s of st)n[s]++;
  const pire=simXtPireStatut(st);
  let h='<div class="simXtBloc simXtCarteEntiere"><b>Toute la carte</b> '+
    simXtPastille(pire)+' <span class="simNote">t<sub>r</sub> global '+
    esc(simDureeXt(d.t_r||(SIM_CARTE.reglages.xt_tr||1e-9)))+" · "+
    (d.paires_total||paires.length)+" paire(s) jugée(s) · "+
    "<b>"+n.rouge+"</b> rouge(s), <b>"+n.orange+"</b> orange(s), "+n.vert+
    " verte(s) · seuils "+simNb(100*seuils.orange,1)+" % / "+
    simNb(100*seuils.rouge,1)+" %"+
    ((d.paires_total||0)>paires.length?" · les "+paires.length+
      " plus couplées affichées":"")+" · "+
    (d.pertes?"pertes R, G":"sans pertes")+"</span>";
  if(d.partiel)
    h+='<p class="simErr">Résultat <b>partiel</b> : budget de calcul épuisé, '+
       d.partiel.longements+" longement(s) non chiffré(s), à partir de "+
       simNb(d.partiel.ecart_min,3)+" mm d’écart. Ce n’est pas un couplage nul.</p>";
  h+='<p><label class="simSuivre"><input type="checkbox" id="simXtCarteTout"'+
     (C.tout?" checked":"")+"> montrer aussi les paires vertes</label> "+
     '<label class="simSuivre" title="'+esc("Colorer sur le layout la "+
       "portion de chaque victime qui fait face à son agresseur, à la "+
       "couleur du statut de la paire")+'"><input type="checkbox" '+
     'id="simXtCartePeindre"'+(C.peindre!==false?" checked":"")+
     "> colorer sur le layout</label></p>";
  h+=simXtCarteSommes(d);
  const vues=paires.map((p,i)=>({p:p,i:i,s:simXtStatuts(p)}))
                   .filter(x=>C.tout||x.s.paire!=="vert");
  if(!vues.length)
    return h+'<p class="simNote">Aucune paire n’atteint le seuil orange '+
      "sous ce front"+(d.partiel?" parmi celles qui ont été chiffrées"
                                :" : tout est vert")+".</p></div>";
  h+='<table class="simTab simXtN2"><thead><tr><th>victime ← agresseur</th>'+
     "<th>couche</th><th>longueur</th><th>écart</th>"+
     "<th>k<sub>total</sub></th><th>NEXT</th><th>FEXT</th><th>statut</th>"+
     "</tr></thead><tbody>";
  for(const x of vues){
    const p=x.p;
    h+='<tr class="simXtLigneCarte" data-xtpaire="'+x.i+'" title="'+
       esc("Centrer la vue sur cette paire")+'"><td><b>'+
       esc(p.victime)+"</b> ← "+esc(p.agresseur)+
       (p.superposee?' <span class="simTag">superposées</span>':"")+
       (p.fente?' <span class="simTag" title="'+esc("fente du plan franchie "+
         "par les deux : +"+simXtPct(p.fente.next)+" % NEXT / FEXT par impédance "+
         "commune ("+simXtModeleFente(p.fente)+"), fourchette "+simXtPct(p.fente.next_fourchette[0])+" à "+
         simXtPct(p.fente.next_fourchette[1])+" % ; lignes seules NEXT "+
         simXtPct((p.lignes||{}).next)+" %")+'">fente</span>':"")+"</td>"+
       "<td>"+esc(p.couche||"")+"</td>"+
       "<td>"+simNb(p.longueur,1)+" mm</td>"+
       "<td>"+simNb(p.ecart,3)+" mm</td>"+
       "<td>"+simXtPct(p.k_total)+" %</td>"+
       "<td>"+simXtPct(p.next)+" % "+simXtPastille(x.s.next)+"</td>"+
       "<td>"+simXtPct(p.fext)+" % "+simXtPastille(x.s.fext)+simXtFextPlafond(p)+"</td>"+
       "<td>"+simXtPastille(x.s.paire)+"</td></tr>";
  }
  h+="</tbody></table>";
  const notes=(C.res.notes||[]).filter(t=>/diaphonie|section|plan de référence/i.test(t));
  if(notes.length)
    h+='<p class="simNote">· '+notes.map(esc).join("<br>· ")+"</p>";
  return h+"</div>";
}

/* ==========================================================================
   LA FICHE
   ========================================================================== */
function simRendreCrosstalk(){
  let h="";
  if(SIM_XT.occupe)
    h+=simProgres("Présélection géométrique, puis [C] et [L] bloc par bloc "+
      "par la méthode des moments, puis le niveau 2 de chaque paire.");
  else if(SIM_XT.err&&!SIM_XT.res)
    h+='<p class="simErr">'+esc(SIM_XT.err)+"</p>";
  else if(!SIM_XT.res)
    h+='<p class="simEtat">Sélectionnez la piste AGRESSEUR, puis '+
      "analysez — ou lancez <b>toute la carte</b>.<br><small>Le niveau 2 "+
      "rend le pic de bruit relatif que chaque victime subit, en % de "+
      "l’amplitude de l’agresseur : un échelon unitaire, des lignes "+
      "adaptées, un front t<sub>r</sub>. Ni tension ni protocole à "+
      "connaître.</small></p>";
  else{
    const r=SIM_XT.res;
    if(SIM_XT.err)h+='<p class="simErr">'+esc(SIM_XT.err)+"</p>";
    h+=simXtResume(r);
    h+=simXtActions(r);
    h+=simXtReserves(r);
    h+=simXtTableauCouples(r);
    h+=simXtCarte(r);
    h+=simXtRepli("Étape 0a — ce qui longe, et ce qui a été écarté",
                  simXtTableauCandidats(r))+
       simXtRepli("Tous les avertissements",simXtAvertissements(r))+
       simXtRepli("Le plan de référence",simXtMasse(r))+
       simXtHypotheses(r);
  }
  h+=simXtCarteFiche();
  return h;
}

/* UN BLOC REPLIÉ. Vide, il ne pose même pas son titre. */
function simXtRepli(titre,corps){
  if(!corps)return "";
  return '<details class="simXtHyp"><summary>'+esc(titre)+
         "</summary>"+corps+"</details>";
}

/* Une durée dans son ordre de grandeur : « 1 ns », « 350 ps ». */
function simDureeXt(t){
  if(!(t>0))return "—";
  const v=t>=1e-9?t*1e9:t*1e12;
  return String(+v.toPrecision(3)).replace(".",",")+(t>=1e-9?" ns":" ps");
}

/* CE QUI N'A PAS PU ÊTRE CALCULÉ, À PART ET JAMAIS EN QUEUE : un niveau nul
   faute de section résolue n'est pas un couplage nul. */
function simXtNonCalcules(r){
  return (r.couples||[]).filter(c=>c.non_calcule);
}
function simXtNonCalculesDit(nc){
  return nc.map(c=>esc(c.victime)+" ("+simNb(c.longement,1)+" mm à "+
                   simNb(c.distance,2)+" mm)").join(", ");
}

/* OÙ LA VICTIME PREND LE PLUS, relu de la carte locale : le plateau autour
   du maximum (à 10 % près), « uniforme » quand il couvre tout le longement. */
function simXtGeoPic(r,net){
  const ch=r.carte_chaleur;
  if(!ch||!ch.lignes||!ch.axe)return null;
  const l=ch.lignes.filter(x=>x.victime===net&&x.sens==="next")[0];
  const v=(l&&l.valeurs)||[];
  if(!v.length)return null;
  let i=0;
  for(let k=1;k<v.length;k++)if(v[k]>v[i])i=k;
  if(!(v[i]>0))return null;
  const haut=0.9*v[i];
  let a=i, b=i;
  while(a>0&&v[a-1]>=haut)a--;
  while(b<v.length-1&&v[b+1]>=haut)b++;
  const actifs=v.filter(x=>x>0);
  let d=0, f=v.length-1;
  while(d<f&&!(v[d]>0))d++;
  while(f>d&&!(v[f]>0))f--;
  return {s0:ch.axe[a], s1:ch.axe[b], d0:ch.axe[d], d1:ch.axe[f],
          uniforme:actifs.length>1&&Math.min(...actifs)>=haut};
}

function simXtGeoOu(r,net){
  const p=simXtGeoPic(r,net);
  if(!p)return "";
  if(p.uniforme)return "de "+simNb(p.d0,1)+" à "+simNb(p.d1,1)+
                       " mm, uniforme";
  if(p.s1-p.s0<1)return "vers "+simNb(0.5*(p.s0+p.s1),1)+" mm";
  return "de "+simNb(p.s0,1)+" à "+simNb(p.s1,1)+" mm";
}

/* ==========================================================================
   LE RÉSUMÉ : LE STATUT, LE PIRE, ET D'OÙ VIENT LE FRONT
   ========================================================================== */
function simXtResume(r){
  const seuils=simXtSeuils();
  const conf=(r.couples||[]).filter(c=>c.confirmee);
  const statut=simXtStatutTout(r);
  const graves=r.graves||[];
  let h='<div class="simXtResume simXtN-'+statut+'">';
  h+='<div class="simXtVerdict">NIVEAU 2 — '+
     (r.preselection_vide?"RIEN N’A ÉTÉ CALCULÉ"
       :conf.length||statut!=="vert"?"STATUT "+simXtStatutNom(statut).toUpperCase():"AUCUNE VICTIME CONFIRMÉE")+
     (graves.length?' <span class="simXtSousRes">sous réserve</span>':"")+
     "</div>";
  h+='<p class="simXtMethode">Échelon unitaire de <b>'+
     esc(r.principal||"—")+"</b>, lignes adaptées, <b>t<sub>r</sub> = "+
     esc(simDureeXt(r.t_r))+"</b> ("+esc(r.source_tr||"")+") · "+
     "vert &lt; "+simNb(100*seuils.orange,1)+" % ≤ orange ≤ "+
     simNb(100*seuils.rouge,1)+" % &lt; rouge · "+simXtCalculDit(r)+"</p>";
  /* LE FRONT QUE PERSONNE N'A SAISI, DIT EN ALERTE : la classe RF impose
     100 ps — le plus raide de la table — et le FEXT, qui varie comme 1/t_r,
     sort dix fois celui d'un front de 1 ns. C'est la même alerte que les
     autres réserves de la fiche (le serveur la met dans `graves`), répétée
     ici, à côté du t_r, pour qu'on ne la cherche pas. */
  h+=simXtFrontImpose(r);
  const somme=(r.couples||[]).filter(c=>c.somme)[0];
  if(somme){
    const S=somme.somme, st=simXtStatuts(somme).somme;
    h+="<p>Sous <b>tous ses agresseurs</b> (somme "+
       esc(simXtSommeNom(S.mode))+" de "+(S.agresseurs||[]).length+
       ") : NEXT "+simXtPct(S.next)+" %, FEXT "+simXtPct(S.fext)+" % "+
       simXtPastille(st)+" — compté dans le statut de "+
       "<b>"+esc(somme.victime)+"</b>"+
       ((r.couples||[]).filter(c=>c.somme).length>1?" et des autres victimes sommées":"")+
       ".</p>";
  }
  const nc=simXtNonCalcules(r);
  if(nc.length)
    h+='<p class="simXtAlerte"><b>'+nc.length+" voisine(s) NON CALCULÉE(S)"+
       "</b> : "+simXtNonCalculesDit(nc)+". Aucune section droite n’y a "+
       "été résolue — plan de référence absent —, et leur niveau nul <b>n’est "+
       "pas un couplage nul</b> : ce statut ne les couvre pas.</p>";
  if(r.preselection_vide){
    const cands=(((r.etape0||{}).candidats)||[]);
    h+="<p><b>Aucune candidate n’a passé la présélection géométrique</b> : ce "+
       "résultat ne dit RIEN sur le couplage de cette piste. "+
       (cands.length
         ? cands.length+" candidate(s) ont été vues et écartées ; le tableau "+
           "<b>« ce qui longe »</b> donne la raison de chacune."
         : "Aucune voisine n’a même été vue à portée.")+"</p>";
    return h+"</div>";
  }
  const pire=(r.couples||[]).filter(c=>!c.non_calcule)
    .slice().sort((a,b)=>Math.max(b.next,b.fext)-Math.max(a.next,a.fext))[0];
  if(pire){
    const s=simXtStatuts(pire);
    h+="<p>La plus bruitée est <b>"+esc(pire.victime)+"</b> : "+
       "<b>NEXT "+simXtPct(pire.next)+" %</b> ("+simXtDb(pire.next_db)+" dB) "+
       simXtPastille(s.next)+" · <b>FEXT "+simXtPct(pire.fext)+" %</b> ("+
       simXtDb(pire.fext_db)+" dB) "+simXtPastille(s.fext)+
       " · k<sub>total</sub> "+simXtPct(pire.k_total)+" %"+
       (pire.sature?" · NEXT <b>saturé</b> (2T<sub>d</sub> ≥ t<sub>r</sub>)"
                   :" · NEXT non saturé (2T<sub>d</sub> = "+
                    simNb(2*(pire.td_ps||0),0)+" ps &lt; t<sub>r</sub>)")+
       (pire.fext_sature?" · FEXT <b>plafonné</b> à 50 % (écart de retard des "+
                         "modes ≥ t<sub>r</sub>)":"")+
       (pire.confirmee?"":" — <i>sous le seuil de confirmation</i>")+".</p>";
  }
  if(!conf.length&&pire)
    h+="<p>Aucune voisine ne dépasse le seuil de confirmation de <b>"+
       simNb((r.reglages||{}).seuil_db!=null?r.reglages.seuil_db:-40,1)+
       " dB</b> : leurs courbes sont tracées <b>quand même</b>, ci-dessous — "+
       "une figure vide se lirait « aucun couplage ».</p>";
  h+='<p class="simXtCompte">'+conf.length+" victime(s) confirmée(s) sur "+
     (((r.etape0||{}).candidats)||[]).length+" candidate(s) · "+
     simNb(r.longueur,2)+" mm"+
     (graves.length?" · <b>"+graves.length+" réserve(s)</b>":"")+"</p>";
  h+='<p class="simXtMethode">Méthode : la coupe de chaque bloc → [C] et [L] '+
     "par la méthode des moments → k<sub>total</sub> = ½(C<sub>m</sub>/C<sub>v</sub> + "+
     "L<sub>m</sub>/L<sub>a</sub>), K<sub>b</sub> = k<sub>total</sub>/2, K<sub>f</sub> = "+
     "½(L<sub>m</sub>/L<sub>a</sub> − C<sub>m</sub>/C<sub>v</sub>), v la victime et "+
     "a l’agresseur → NEXT = K<sub>b</sub> si "+
     "2T<sub>d</sub> ≥ t<sub>r</sub>, K<sub>b</sub>·2T<sub>d</sub>/t<sub>r</sub> "+
     "sinon ; FEXT = |K<sub>f</sub>|·T<sub>d</sub>/t<sub>r</sub>, T<sub>d</sub> "+
     "sommé bloc par bloc le long du couplage.</p>";
  return h+"</div>";
}

/* LE FRONT IMPOSÉ PAR LA CLASSE RF, OU DÉDUIT DE LA PORTEUSE : `front_impose`
   du serveur (crosstalk 4.4.1). Rien quand le front est saisi ou vient d'une
   autre classe ; une ALERTE quand c'est la classe qui l'impose, une simple
   note quand la porteuse du panneau l'a donné. */
function simXtFrontImpose(r){
  const fi=r&&r.front_impose;
  if(!fi)return "";
  if(fi.porteuse_rf==null)
    return '<p class="simXtAlerte"><b>'+
           esc(fi.titre||("t_r = "+simDureeXt(fi.t_r)+" imposé par la classe "+
                             (fi.classe||"RF")+" — saisissez un front ou une "+
                             "porteuse pour affiner"))+
           "</b> — le FEXT varie comme 1/t<sub>r</sub> : ce chiffre est "+
           "celui du front de la classe, pas du signal.</p>";
  return '<p class="simNote">· '+esc(fi.titre||"")+"</p>";
}

/* CE QUI CHANGE LA LECTURE, EN UNE LIGNE, la version longue repliée. */
function simXtReserves(r){
  const g=r.graves||[];
  if(!g.length)return "";
  const titre=x=>typeof x==="string"?x:(x.titre||x.texte||"");
  const texte=x=>typeof x==="string"?x:(x.texte||x.titre||"");
  let h='<div class="simXtAvert"><b>'+g.length+" réserve"+
        (g.length>1?"s":"")+"</b> · "+
        esc(g.map(titre).join(" · "));
  h+='<details class="simXtPourquoi"><summary>pourquoi, et quoi en faire'+
     "</summary><ul>";
  for(const a of g)
    h+="<li><b>"+esc(titre(a))+"</b><br>"+esc(texte(a))+"</li>";
  return h+"</ul></details></div>";
}

/* CE QU'IL Y A À FAIRE, construit par le serveur : le fichier exporté et la
   fiche disent la même chose. */
function simXtActions(r){
  const a=r.actions||[];
  if(!a.length)return "";
  let h='<div class="simXtFaire"><b>À faire</b><ol>';
  for(const x of a)
    h+="<li><b>"+esc(x.quoi)+"</b> "+esc(x.cible)+" — "+
       esc(x.ou)+"</li>";
  h+="</ol>";
  h+='<details class="simXtPourquoi"><summary>pourquoi ces gestes-là, et '+
     "dans cet ordre</summary><ul>";
  for(const x of a)
    h+="<li><b>"+esc(x.quoi+" "+x.cible+" "+x.ou)+"</b><br>"+
       esc(x.pourquoi)+"</li>";
  h+="</ul></details>";
  if(r.actions_omises&&r.actions_omises.nombre>0)
    h+='<p class="simNote">· '+esc(r.actions_omises.detail)+"</p>";
  return h+"</div>";
}

function simXtAvertissements(r){
  const liste=r.avertissements||[];
  if(!liste.length)return "";
  let h='<div class="simXtAvert"><b>À lire avant la carte</b><ul>';
  for(const a of liste)h+="<li>"+esc(a)+"</li>";
  return h+"</ul></div>";
}

/* ==========================================================================
   LE TABLEAU NIVEAU 2 — UNE LIGNE PAR PAIRE
   --------------------------------------------------------------------------
   LE TUPLE DE DIAGNOSTIC, dans l'ordre où il se lit : k_total (le couplage
   géométrique pur), le NEXT et le FEXT en % et en dB avec leur statut, le
   statut de la paire, puis ce qui explique le chiffre — T_d, la saturation,
   où le couplage se fabrique, le longement et l'écart.
   ========================================================================== */
/* UNE VICTIME QUE SEUL UN AUTRE AGRESSEUR DE LA SÉLECTION ATTEINT porte son nom. */
function simXtAutreAgresseur(r,c,f){
  return c.agresseur&&c.agresseur!==r.principal?" ← "+f(c.agresseur):"";
}
function simXtTableauCouples(r){
  const liste=(r.couples||[]).filter(c=>!c.non_calcule);
  const nc=simXtNonCalcules(r);
  if(!liste.length&&!nc.length)return "";
  let h='<div class="simXtBloc"><b>Étape 0b — niveau 2, paire par paire</b>'+
        '<table class="simTab simXtN2"><thead><tr><th>#</th><th>victime</th>'+
        "<th>k<sub>total</sub></th><th>NEXT</th><th>NEXT dB</th>"+
        "<th>FEXT</th><th>FEXT dB</th>"+
        '<th title="La victime sous TOUS ses agresseurs voisins, NEXT et '+
        'FEXT sommés chacun — en phase ou en quadratique">Σ agresseurs</th>'+
        "<th>statut</th>"+
        "<th>T<sub>d</sub></th><th>NEXT saturé</th><th>où</th>"+
        "<th>longement</th><th>écart</th><th>couche</th></tr></thead><tbody>";
  for(const c of liste){
    const s=simXtStatuts(c);
    const ou=simXtGeoOu(r,c.victime);
    h+="<tr"+(c.confirmee?"":' class="simXtHors"')+">"+
       "<td>"+(c.rang||"")+"</td><td><b>"+esc(c.victime)+"</b>"+
       simXtAutreAgresseur(r,c,esc)+
       (c.superposee?' <span class="simTag">superposée '+
                     simNb(c.longueur_superposee,1)+" mm</span>":"")+
       /* LE TERME DE FENTE, DIT À PART : le niveau de la paire le contient,
          et la fiche doit pouvoir dire d'où il vient — et sa fourchette. */
       (c.fente?' <span class="simTag" title="'+esc("impédance commune"+
         " d'une fente du plan franchie par les deux ("+simXtModeleFente(c.fente)+") : +"+
         simXtPct(c.fente.next)+" % en NEXT comme en FEXT, fourchette "+
         simXtPct(c.fente.next_fourchette[0])+" à "+
         simXtPct(c.fente.next_fourchette[1])+" % ; lignes seules : NEXT "+
         simXtPct((c.lignes||{}).next)+" %, FEXT "+simXtPct((c.lignes||{}).fext)+
         " %"+(c.fente.resonance_sensible?" ; la résonance de la fente a pesé":""))+
         '">fente +'+simXtPct(c.fente.next)+" %</span>":"")+
       (c.confirmee?"":' <span class="simXtSeuilBout">sous le seuil</span>')+
       "</td>"+
       "<td>"+simXtPct(c.k_total)+" %</td>"+
       "<td>"+simXtPct(c.next)+" % "+simXtPastille(s.next)+"</td>"+
       "<td>"+simXtDb(c.next_db)+"</td>"+
       "<td>"+simXtPct(c.fext)+" % "+simXtPastille(s.fext)+simXtFextPlafond(c)+"</td>"+
       "<td>"+simXtDb(c.fext_db)+"</td>"+
       "<td>"+(c.somme?'<span title="'+esc("somme "+
         simXtSommeNom(c.somme.mode)+" : "+((c.somme.agresseurs||[])
           .map(x=>x.agresseur).join(", ")))+'">NEXT '+simXtPct(c.somme.next)+
         " %, FEXT "+simXtPct(c.somme.fext)+" % "+simXtPastille(s.somme)+
         "</span>":"—")+"</td>"+
       "<td>"+simXtPastille(s.paire)+"</td>"+
       "<td>"+simNb(c.td_ps||0,1)+" ps</td>"+
       '<td title="'+esc(c.t_sature_ps>0?"saturé sous un front de "+
                    simNb(c.t_sature_ps,0)+" ps":"")+'">'+
       (c.sature?"oui":"non")+"</td>"+
       "<td>"+(ou?esc(ou):"—")+"</td>"+
       "<td>"+simNb(c.longement,1)+" mm</td>"+
       "<td>"+simNb(c.distance,3)+" mm</td>"+
       "<td>"+esc(c.nom_couche||c.type||"")+"</td></tr>";
  }
  for(const c of nc)
    h+='<tr class="simXtAlerte"><td>—</td><td><b>'+esc(c.victime)+
       '</b></td><td colspan="10">non calculé — ce n’est pas un couplage '+
       "nul</td><td>"+simNb(c.longement,1)+" mm</td><td>"+
       simNb(c.distance,3)+" mm</td><td>"+
       esc(c.nom_couche||c.type||"")+"</td></tr>";
  return h+"</tbody></table></div>";
}

/* ==========================================================================
   LA CARTE LOCALE — OÙ LE NEXT SE FABRIQUE
   --------------------------------------------------------------------------
   UNE COURBE PAR VICTIME, toutes sur l'axe du parcours de l'agresseur : le
   NEXT local, Kb(x)·min(1, 2T_d/t_r) — le NEXT qu'aurait la paire si tout son
   longement couplait comme à cet endroit. Les deux seuils DRC y sont tracés
   quand ils tombent dans l'échelle. La CHALEUR se peint en plus le long du
   vrai cuivre des victimes, et le point de la réglette s'y promène.
   ========================================================================== */
const SIM_XT_COLONNES=400;      // points tracés ; au-delà, c'est du DOM

/* LES COULEURS DU STATUT DRC, sur le cuivre comme dans la fiche : la
   chaleur ne se lit plus « par rapport au pire point », elle se lit aux
   seuils — une portion verte est tranquille, quelle que soit la carte. */
const SIM_XT_COULEUR_STATUT={vert:"rgb(52,178,96)", orange:"rgb(240,150,32)",
                             rouge:"rgb(232,58,50)"};
function simXtCouleur(v){
  return SIM_XT_COULEUR_STATUT[simXtStatut(+v||0)];
}

/* Le maximum par case : on garde le pic, jamais sa moyenne. */
function simXtReduire(valeurs,n){
  if(valeurs.length<=n)return valeurs.slice();
  const out=new Array(n).fill(0);
  for(let i=0;i<valeurs.length;i++){
    const k=Math.min(n-1,Math.floor(i*n/valeurs.length));
    if(valeurs[i]>out[k])out[k]=valeurs[i];
  }
  return out;
}

/* L'ESPACEMENT SE RÉDUIT PAR LE MINIMUM — le pire d'un espacement est le plus
   petit —, et une case où rien ne longe reste vide (null), jamais zéro. */
function simXtReduireEsp(valeurs,n){
  const out=new Array(n).fill(null);
  for(let i=0;i<valeurs.length;i++){
    const v=valeurs[i];
    if(v===null||v===undefined)continue;
    const k=Math.min(n-1,Math.floor(i*n/valeurs.length));
    if(out[k]===null||v<out[k])out[k]=v;
  }
  return out;
}

const SIM_XT_IDENT=["#5ad1a0","#f0b429","#ff8bd0","#8ee6f0","#b3a1ff","#ff9d6b"];
/* Ce que la réglette a posé à la dernière écriture de la figure. */
let SIM_XT_REPERE=null;

/* UNE FICHE PAR VICTIME : sa courbe, son couple, sa couleur, et si elle est
   montrée. Les confirmées s'allument ; les autres attendent leur case — SAUF
   quand aucune n'est confirmée, et alors tout s'allume. Une case touchée
   prend le dessus. */
function simXtFiches(r){
  const c=(r&&r.carte_chaleur)||{};
  const parNet={}, ordre=[];
  for(const l of (c.lignes||[])){
    if(l.sens!=="next")continue;
    if(!parNet[l.victime]){
      parNet[l.victime]={net:l.victime, agresseur:l.agresseur||"",
                         next:l, couple:null, esp:null};
      ordre.push(parNet[l.victime]);
    }
  }
  const esp=c.espacements||{};
  const caches=SIM_XT.caches||{};
  ordre.forEach(function(f,k){
    f.esp=esp[f.net]||null;
    f.couple=((r&&r.couples)||[]).filter(x=>x.victime===f.net)[0]||null;
    f.couleur=SIM_XT_IDENT[k%SIM_XT_IDENT.length];
    f.confirmee=(f.next&&f.next.confirmee!==undefined)?!!f.next.confirmee
                :!!(f.couple&&f.couple.confirmee);
  });
  const uneConf=ordre.some(f=>f.confirmee);
  for(const f of ordre){
    const dit=caches[f.net];
    f.visible=(dit===true)?false:((dit===false)?true:(f.confirmee||!uneConf));
  }
  return ordre;
}

/* L'IMAGE DU CUIVRE DES PLANS AUTOUR D'UNE FENTE — ce que l'option B du
   serveur (`crosstalk` 4.6.0, `peec_fente`) maille pour y RÉSOUDRE le courant
   de retour : une fente de toute forme, franchie sous tout angle, un plan qui
   reste dessous, des vias de masse. Les détours d1 / d2 ne suffisent plus.

   Une fenêtre carrée centrée sur le franchissement, u le long de la piste
   (sens de marche), v à sa gauche (le côté de d1), de demi-côté
   min(30, max(d1, d2)) + 5 mm. Pour chaque plan, des LIGNES à v constant :
   chacune coupée aux arêtes du cuivre qu'elle croise — les bords sont donc
   EXACTS le long de la piste, quelle que soit la finesse de la fente —, et
   chaque plage entre deux arêtes jugée par son milieu. Une ligne porte les
   bords de ses plages de cuivre en u, en mm : [u0, u1, u2, u3…].

   Les deux pages appellent ceci avec leurs propres outils, dans leur unité
   (`k` mm par unité) : `plans` = [{nom, aretes : [[x1,y1,x2,y2,boîte…]],
   cuivre(x, y)}], `vias` = [{x, y, d (mm), couches : [noms] ou null}],
   `coupe` = leur intersection corde / arête (`simXtCoupe`). */
const SIM_XT_IMAGE_LIGNES=500;   /* lignes en travers de la fenêtre, au plus */
const SIM_XT_IMAGE_MARGE=5;      /* mm autour des détours */
const SIM_XT_IMAGE_DETOUR_MAX=30;/* mm — le plafond des détours (SIM_XT_FENTE_MAX) */
function simXtImageFente(o){
  const k=o.k>0?o.k:1;
  const V=Math.min(SIM_XT_IMAGE_DETOUR_MAX,Math.max(o.d1||0,o.d2||0))+SIM_XT_IMAGE_MARGE;
  const U=V;
  const pas=Math.max(0.05,2*V/SIM_XT_IMAGE_LIGNES);
  const ux=o.ux, uy=o.uy, nx=-uy, ny=ux;
  const r3=x=>Math.round(x*1000)/1000;
  /* La boîte de la fenêtre, pour ne garder que les arêtes qui y passent. */
  const R=Math.SQRT2*V/k;
  const bx1=o.x-R, by1=o.y-R, bx2=o.x+R, by2=o.y+R;
  const n=Math.round(2*V/pas);
  const plans=[];
  for(const p of o.plans){
    const ar=p.aretes.filter(a=>!(a[6]<bx1||a[4]>bx2||a[7]<by1||a[5]>by2));
    const lignes=[];
    for(let j=0;j<n;j++){
      const v=-V+pas/2+j*pas;
      const ax=o.x+(-U*ux+v*nx)/k, ay=o.y+(-U*uy+v*ny)/k;
      const bx=o.x+(U*ux+v*nx)/k,  by=o.y+(U*uy+v*ny)/k;
      const ts=[0,1];
      for(const a of ar){
        const t=o.coupe(ax,ay,bx,by,a);
        if(t>0&&t<1)ts.push(t);
      }
      ts.sort((p_,q)=>p_-q);
      const bords=[];
      let dedans=false;
      for(let i=0;i+1<ts.length;i++){
        if(ts[i+1]-ts[i]<1e-9)continue;
        const tm=(ts[i]+ts[i+1])/2;
        const c=!!p.cuivre(ax+(bx-ax)*tm,ay+(by-ay)*tm);
        if(c!==dedans){bords.push(r3(-U+2*U*ts[i]));dedans=c;}
      }
      if(dedans)bords.push(r3(U));
      lignes.push(bords);
    }
    plans.push({nom:p.nom, lignes:lignes});
  }
  const vias=[];
  for(const v of (o.vias||[])){
    const dx=(v.x-o.x)*k, dy=(v.y-o.y)*k;
    const vu=dx*ux+dy*uy, vv=dx*nx+dy*ny;
    if(Math.abs(vu)<=U&&Math.abs(vv)<=V)
      vias.push({u:r3(vu), v:r3(vv), d:r3(v.d||0.3), couches:v.couches||null});
  }
  return {x:r3(o.x*k), y:r3(o.y*k), ux:ux, uy:uy, U:U, V:V,
          v0:r3(-V+pas/2), pas:pas, plans:plans, vias:vias};
}

/* LE MODÈLE D'UN TERME DE FENTE, en clair : résolu sur l'image des plans
   (option B) ou estimé par la formule d'Ott (option A). */
function simXtModeleFente(f){
  return (f&&f.modele==="B")?"retour résolu sur l'image des plans":"Ott";
}

/* UN POURCENTAGE QUI NE S'ARRONDIT PAS À ZÉRO : le nombre de décimales suit
   l'ordre de grandeur. */
function simXtPct(v){
  const p=100*Math.max(0,v||0);
  if(!(p>0))return "0";
  if(p<0.0001)return "< 0,0001";
  return simNb(p,p>=1?2:(p>=0.1?3:4));
}

function simXtCouleurVictime(net){
  const f=simXtFiches(SIM_XT.res||{}).filter(x=>x.net===net)[0];
  return f?f.couleur:SIM_XT_IDENT[0];
}

/* EXACTEMENT n VALEURS : la courbe et le curseur partagent un seul index. */
function simXtEchant(valeurs,n){
  const v=simXtReduire(valeurs||[],n);
  while(v.length<n)v.push(v.length?v[v.length-1]:0);
  return v.slice(0,n);
}
function simXtEchantEsp(valeurs,n){
  const v=simXtReduireEsp(valeurs||[],n);
  while(v.length<n)v.push(null);
  return v.slice(0,n);
}

/* LES CASES À COCHER, AVEC CE QUE CHAQUE VICTIME PREND : NEXT et FEXT côte à
   côte, chacun avec son statut — jamais leur somme : ils n'arrivent pas au
   même bout de la victime. */
function simXtCoches(fiches){
  if(!fiches.length)return "";
  let h='<div class="simXtVicts">';
  for(const f of fiches){
    const c=f.couple||{};
    const nc=!!c.non_calcule;
    const s=simXtStatuts(c);
    h+='<label class="simXtCoche'+(f.visible?"":" simXtOff")+
       (f.confirmee?"":" simXtSousSeuil")+'" title="'+
       esc("Allumer ou éteindre « "+f.net+" » : sa courbe, sa chaleur "+
              "peinte sur le cuivre, son point de réglette et ses plages à "+
              "risque. Le calcul ne bouge pas.")+'">'+
       '<input type="checkbox" data-xtvic="'+esc(f.net)+'"'+
       (f.visible?" checked":"")+">"+
       '<i style="background:'+f.couleur+'"></i>'+
       "<b>"+esc(f.net)+"</b>"+
       (nc?'<span class="simXtSeuilBout">non calculé</span>'
          :(f.confirmee?"":'<span class="simXtSeuilBout">sous le seuil</span>'))+
       (nc
         ? "<span><b>pas un couplage nul</b> — aucune section résolue</span>"
         : "<span>NEXT <b>"+simXtPct(c.next)+" %</b> "+simXtPastille(s.next)+
           "</span><span>FEXT <b>"+simXtPct(c.fext)+" %</b> "+
           simXtPastille(s.fext)+"</span>")+
       "</label>";
  }
  return h+"</div>";
}

/* CE QUE LE CURSEUR LIT : le NEXT local de chaque victime montrée, et
   l'écart mesuré qui l'explique — ou ne l'explique pas. */
function simXtLectureLignes(i){
  const R=SIM_XT_REPERE;
  if(!R||!R.fiches.length)
    return '<span class="simFaible">Aucune victime affichée : cochez-en une.'+
           "</span>";
  let h="";
  for(const f of R.fiches)
    h+='<div><i style="background:'+f.couleur+'"></i><b>'+esc(f.net)+
       "</b> — NEXT local "+(f.vNext&&f.vNext[i]!=null?simXtPct(f.vNext[i])+" %":"—")+
       (f.espV?(f.espV[i]==null
                 ? ' · <span class="simFaible">ne longe pas ici</span>'
                 : " · écart "+simNb(f.espV[i],3)+" mm")
              :"")+"</div>";
  return h;
}

/* L'ABSCISSE QUE LA RÉGLETTE DÉSIGNE, en millimètres le long du parcours :
   le seul état partagé entre la fiche et le cuivre. */
function simXtPos(){
  const c=SIM_XT.res&&SIM_XT.res.carte_chaleur;
  const axe=(c&&c.axe)||[];
  const total=axe.length?axe[axe.length-1]:0;
  return total*Math.max(0,Math.min(1,SIM_XT.pos||0));
}

/* LE CURSEUR SE DÉPLACE SANS QUE LA FICHE NE SE REDESSINE : un trait, des
   cercles, et la lecture. Le canevas, lui, se repeint si le cran a changé. */
function simXtCurseurPoser(i){
  const R=SIM_XT_REPERE;
  if(!R)return;
  const n=R.n;
  let k=Math.round(i);
  if(!isFinite(k))k=0;
  k=Math.max(0,Math.min(n-1,k));
  const avant=SIM_XT.pos;
  SIM_XT.pos=(n>1)?k/(n-1):0;
  const x=R.xs[k];
  const trait=simEl("simXtCur");
  if(trait){
    trait.setAttribute("x1",simXY(x));
    trait.setAttribute("x2",simXY(x));
  }
  R.fiches.forEach(function(f,j){
    const e=simEl("simXtPtN-"+j);
    if(!e||!f.yNext||f.yNext[k]==null)return;
    e.setAttribute("cx",simXY(x));
    e.setAttribute("cy",simXY(f.yNext[k]));
  });
  const v=simEl("simXtPosVal");
  if(v)v.textContent=simNb(R.total*k/Math.max(1,n-1),2)+" mm";
  const l=simEl("simXtLect");
  if(l)l.innerHTML=simXtLectureLignes(k);
  if(avant!==SIM_XT.pos&&SIM_ED&&typeof SIM_ED.redessiner==="function")
    SIM_ED.redessiner();
}

/* LES HACHURES DES ZONES DE VIGILANCE, en motifs plutôt qu'en aplats : elles
   ne sont pas du couplage, et un aplat se lirait comme une amplitude. */
const SIM_XT_HACHURES=[
  {cle:"couture",     couleur:"var(--yellow)"},
  {cle:"fente",       couleur:"var(--red)"},
  {cle:"transition",  couleur:"var(--blue)"}
];
/* LES ZONES FONDUES PAR TYPE, POUR LA FIGURE SEULEMENT : le tableau garde
   chaque mesure ; à l'écran, quatorze rectangles qui se recouvrent ne se
   liraient plus. Type par type, jamais entre types. */
function simXtZonesFondues(zones,total){
  const parType={};
  for(const z of (zones||[])){
    const t=z.type||"couture";
    (parType[t]=parType[t]||[]).push(z);
  }
  const sortie=[];
  for(const t of Object.keys(parType)){
    const l=parType[t].slice().sort((a,b)=>a.s0-b.s0);
    let cour=null;
    for(const z of l){
      const s0=+z.s0, s1=Math.max(+z.s1,+z.s0);
      if(cour&&s0<=cour.s1){
        cour.s1=Math.max(cour.s1,s1); cour.n++;
        if(cour.detail!==z.detail)cour.divers=true;
      }else{
        if(cour)sortie.push(cour);
        cour={type:t,s0:s0,s1:s1,n:1,detail:z.detail||"",divers:false};
      }
    }
    if(cour)sortie.push(cour);
  }
  for(const z of sortie)
    if(z.n>1)
      z.detail=z.n+" mesures fondues ("+simNb(z.s0,2)+" → "+simNb(z.s1,2)+
        " mm)"+(z.divers?"":" — "+z.detail);
  return sortie.sort((a,b)=>a.s0-b.s0);
}

function simXtHachures(){
  let h="<defs>";
  for(const z of SIM_XT_HACHURES)
    h+='<pattern id="simXtH-'+z.cle+'" width="8" height="8" '+
       'patternUnits="userSpaceOnUse" patternTransform="rotate(45)">'+
       '<line x1="0" y1="0" x2="0" y2="8" stroke="'+z.couleur+
       '" stroke-width="2.5" opacity="0.55"/></pattern>';
  return h+"</defs>";
}

/* LES DEUX BOUTONS DU CUIVRE : la chaleur, et les plages à risque. */
function simXtBoutonChaleur(){
  return '<button class="tb mini'+(SIM_XT.chaleur?" on":"")+
    '" id="simXtVoirChaleur" title="Peindre le NEXT local le long du cuivre '+
    'des victimes, sur la carte">chaleur sur le cuivre</button>';
}
function simXtBoutonRisques(){
  const n=((SIM_XT.res&&SIM_XT.res.risques)||[]).length;
  return '<button class="tb mini'+(SIM_XT.risques?" on":"")+
    '" id="simXtVoirRisques" title="Peindre sur le cuivre de chaque victime '+
    'les portions où son NEXT se fabrique">zones à risque'+
    (n?" ("+n+")":"")+"</button>";
}

function simXtCarte(r){
  SIM_XT_REPERE=null;
  const c=r.carte_chaleur;
  if(!c||!c.lignes||!c.lignes.length)
    return '<div class="simXtBloc"><b>Carte locale</b><p class="simNote">'+
      "Aucune candidate n'a de profil le long du parcours : il n'y a pas de "+
      "courbe à tracer.</p></div>";
  const fiches=simXtFiches(r);
  const vus=fiches.filter(f=>f.visible);
  const axe=c.axe||[];
  const total=axe.length?axe[axe.length-1]:0;
  const n=Math.max(2,Math.min(SIM_XT_COLONNES,axe.length||2));
  const WT=simLargeurTrace(), MG=58, MD=14, HT=150, MH=12, PIED=26;
  const W=WT-MG-MD, H=HT;
  const xs=[];
  for(let k=0;k<n;k++)xs.push(MG+W*k/(n-1));
  let mx=0;
  for(const f of vus){
    f.vNext=simXtEchant(f.next.valeurs,n);
    f.espV=f.esp&&f.esp.valeurs?simXtEchantEsp(f.esp.valeurs,n):null;
    for(const v of f.vNext)if(v>mx)mx=v;
  }
  const seuils=simXtSeuils();
  /* LES SEUILS TOMBENT DANS L'ÉCHELLE OU SE DISENT HORS D'ELLE : monter
     l'échelle jusqu'à 7 % quand les courbes culminent à 0,1 % les écraserait
     sur l'axe. */
  const haut=Math.max(mx*1.15,1e-6);
  const yDe=v=>MH+H-H*Math.max(0,Math.min(1,v/haut));
  let g='<svg class="simXtFig" width="'+WT+'" height="'+(MH+H+PIED)+'" '+
        'viewBox="0 0 '+WT+" "+(MH+H+PIED)+'">'+simXtHachures();
  for(const z of simXtZonesFondues(c.zones,total)){
    if(!(total>0))break;
    const x0=MG+W*Math.max(0,z.s0)/total, x1=MG+W*Math.min(total,z.s1)/total;
    g+='<rect x="'+simXY(x0)+'" y="'+simXY(MH)+'" width="'+
       simXY(Math.max(1,x1-x0))+'" height="'+simXY(H)+'" fill="url(#simXtH-'+
       (SIM_XT_HACHURES.some(m=>m.cle===z.type)?z.type:"couture")+
       ')"><title>'+esc(z.type+" : "+z.detail)+"</title></rect>";
  }
  for(const t of [0,0.5,1]){
    const y=yDe(haut*t);
    g+='<line class="simXtGrille" x1="'+MG+'" x2="'+(MG+W)+'" y1="'+simXY(y)+
       '" y2="'+simXY(y)+'"/>'+
       '<text class="simXtGrad" x="'+(MG-4)+'" y="'+simXY(y+3)+
       '" text-anchor="end">'+(t?simXtPct(haut*t)+" %":"0")+"</text>";
  }
  const horsEchelle=[];
  for(const [nom,v,coul] of [["orange",seuils.orange,"var(--yellow)"],
                             ["rouge",seuils.rouge,"var(--red)"]]){
    if(v<=haut){
      const y=yDe(v);
      g+='<line x1="'+MG+'" x2="'+(MG+W)+'" y1="'+simXY(y)+'" y2="'+simXY(y)+
         '" stroke="'+coul+'" stroke-dasharray="6 4" stroke-width="1.2">'+
         "<title>seuil "+nom+" "+simNb(100*v,1)+" %</title></line>";
    }else horsEchelle.push(nom+" "+simNb(100*v,1)+" %");
  }
  vus.forEach(function(f,j){
    f.yNext=f.vNext.map(yDe);
    let d="";
    for(let k=0;k<n;k++)d+=(k?"L":"M")+simXY(xs[k])+","+simXY(f.yNext[k]);
    g+='<path class="simXtCourbe" d="'+d+'" fill="none" stroke="'+f.couleur+
       '" stroke-width="1.8"><title>'+esc(f.net+" — NEXT local")+
       "</title></path>";
  });
  const k0=Math.round((n-1)*Math.max(0,Math.min(1,SIM_XT.pos||0)));
  g+='<line id="simXtCur" class="simXtCurseur" x1="'+simXY(xs[k0])+'" x2="'+
     simXY(xs[k0])+'" y1="'+MH+'" y2="'+(MH+H)+'"/>';
  vus.forEach(function(f,j){
    g+='<circle id="simXtPtN-'+j+'" r="3.2" cx="'+simXY(xs[k0])+'" cy="'+
       simXY(f.yNext[k0])+'" fill="'+f.couleur+'"/>';
  });
  for(let t=0;t<=4;t++){
    const x=MG+W*t/4;
    g+='<text class="simXtGrad" x="'+simXY(x)+'" y="'+(MH+H+16)+
       '" text-anchor="middle">'+simNb(total*t/4,1)+" mm</text>";
  }
  g+="</svg>";
  SIM_XT_REPERE={n:n, xs:xs, total:total, fiches:vus};
  let h='<div class="simXtBloc"><b>Carte locale — où le NEXT se fabrique</b> '+
    simXtBoutonChaleur()+" "+simXtBoutonRisques()+
    '<p class="simNote">NEXT local = K<sub>b</sub>(x)·min(1, 2T<sub>d</sub>/'+
    "t<sub>r</sub>) : le NEXT qu’aurait la paire si tout son longement "+
    "couplait comme à cet endroit. Pas d’axe : "+
    simNb(((c.lignes[0]||{}).resolution)||0,2)+" mm. Les tirets sont les "+
    "seuils DRC"+(horsEchelle.length?" (hors de l’échelle : "+
    esc(horsEchelle.join(", "))+")":"")+" ; les hachures, les zones de "+
    "vigilance du plan de référence.</p>";
  h+=simXtCoches(fiches);
  h+=g;
  h+='<div class="simXtRegle"><label for="simXtPos">Position</label>'+
     '<input type="range" id="simXtPos" min="0" max="'+(n-1)+'" value="'+k0+
     '"><span id="simXtPosVal">'+simNb(total*k0/Math.max(1,n-1),2)+
     " mm</span></div>"+
     '<div class="simXtLect" id="simXtLect">'+simXtLectureLignes(k0)+"</div>";
  return h+"</div>";
}

/* ==========================================================================
   LES ZONES À RISQUE, POSÉES SUR LE CUIVRE
   --------------------------------------------------------------------------
   LA CARTE DU PANNEAU RANGE LES VICTIMES EN LIGNES SUR UN AXE COMMUN, ce qui
   est exactement ce qu'il faut pour les COMPARER : un pic à la même abscisse
   sur deux lignes désigne un accident du plan, un pic sur une seule désigne le
   tracé de cette victime-là. Mais devant le dessin, la question n'est plus
   « laquelle prend le plus » — c'est « quel millimètre de CELLE-CI dois-je
   reprendre ». Une abscisse en millimètres le long d'un parcours ne répond pas
   à ça : il faut aller la chercher sur la carte, à la règle.
   Ces plages-là répondent, et c'est le même chiffre : le serveur rend, pour
   chaque victime confirmée, les portions du parcours où SON couplage se
   fabrique, et la page les reporte sur SON cuivre.

   ON NE RECONSTRUIT PAS LA POSITION DE LA VICTIME PAR DÉCALAGE LATÉRAL, et
   c'est la décision qui rend ce code fiable. On aurait pu prendre le point du
   parcours à l'abscisse s et le décaler de l'entre-axes mesuré : cela suppose
   de retrouver EXACTEMENT la convention de signe du serveur, dans deux outils,
   et un signe inversé poserait le trait sur la piste d'en face — visiblement
   juste, et faux. On fait l'inverse, qui ne suppose rien : on parcourt le
   cuivre de la victime, on PROJETTE chaque point sur le parcours de
   l'agresseur, et l'on garde ce qui tombe dans la plage. La géométrie est
   alors celle du dessin, pas celle d'une reconstruction.

   LES FORMES SONT NEUTRES, et l'algorithme vit ici une seule fois. Chaque
   outil sait fabriquer deux choses et rien de plus : le PARCOURS de
   l'agresseur — une suite de {s0, longueur, pts} en millimètres, dans l'ordre —
   et les POLYLIGNES d'un net, en millimètres aussi. Le reste — projeter,
   découper, recoller — est le même des deux côtés, et deux copies auraient
   fini par ne plus désigner le même cuivre.
   ========================================================================== */

/* Le pas d'échantillonnage du cuivre de la victime. Un quart de millimètre :
   assez fin pour qu'un bout de plage ne saute pas un coude, assez gros pour
   qu'une liaison de cent millimètres tienne en quatre cents points. */
const SIM_XT_PAS_TRAIT=0.25;

/* La projection d'un point sur le parcours : son abscisse curviligne et sa
   distance. On garde la plus PROCHE des projections — deux tronçons d'un même
   repli peuvent tous deux l'accepter, et prendre le premier venu placerait le
   point à l'autre bout du parcours. */
function simXtProjParcours(parcours,x,y){
  let best=null;
  for(const e of parcours){
    const p=e.pts;
    if(!(e.total>0)){
      /* LA LONGUEUR DE LA POLYLIGNE, calculée une fois et gardée sur l'objet :
         l'outil peut la donner s'il l'a sous la main, sinon elle se déduit. */
      let L=0;
      for(let i=0;i+3<p.length;i+=2)
        L+=Math.hypot(p[i+2]-p[i],p[i+3]-p[i+1]);
      e.total=L||e.longueur||1;
    }
    /* L'ABSCISSE DANS LE TRONÇON est comptée sur la polyligne, et ramenée à la
       longueur ENVOYÉE AU SERVEUR : les deux peuvent différer d'un cheveu
       quand un arc a été plié, et c'est la seconde qui fait foi puisque c'est
       elle qui a construit l'axe. Le cumul se porte en marchant — le
       recalculer depuis le début à chaque segment serait quadratique, et cette
       fonction tourne quelques centaines de fois par plage. */
    let avant=0;
    for(let i=0;i+3<p.length;i+=2){
      const ax=p[i], ay=p[i+1], bx=p[i+2], by=p[i+3];
      const dx=bx-ax, dy=by-ay, l2=dx*dx+dy*dy;
      const t=l2>0?Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/l2)):0;
      const px=ax+dx*t, py=ay+dy*t;
      const d=Math.hypot(x-px,y-py);
      if(!best||d<best.d){
        const surTroncon=avant+Math.hypot(px-ax,py-ay);
        const total=e.total||1;
        best={d:d, s:e.s0+Math.max(0,Math.min(1,surTroncon/total))*e.longueur};
      }
      avant+=Math.sqrt(l2);
    }
  }
  return best;
}

/* Le cuivre d'une victime qui tombe dans une plage : une ou plusieurs
   polylignes, en millimètres.

   ON DÉCOUPE EN MORCEAUX CONTIGUS, et un trou reste un trou : une victime qui
   s'écarte au milieu de la plage — elle contourne un composant — donne deux
   morceaux, pas un trait qui traverse le vide. C'est la même règle que le trou
   du profil d'espacement, et pour la même raison. */
function simXtRisqueTraits(parcours,traits,s0,s1,corridor){
  const out=[];
  if(!parcours.length)return out;
  for(const p of traits){
    if(!p||p.length<4)continue;
    let morceau=null;
    for(let i=0;i+3<p.length;i+=2){
      const ax=p[i], ay=p[i+1], bx=p[i+2], by=p[i+3];
      const l=Math.hypot(bx-ax,by-ay);
      const n=Math.max(1,Math.ceil(l/SIM_XT_PAS_TRAIT));
      for(let k=0;k<=n;k++){
        /* Le dernier point d'un segment est le premier du suivant : on le
           saute, sauf sur le tout dernier, sans quoi chaque sommet compterait
           deux fois. */
        if(k===n&&i+5<p.length)break;
        const x=ax+(bx-ax)*k/n, y=ay+(by-ay)*k/n;
        const pr=simXtProjParcours(parcours,x,y);
        const dedans=pr&&pr.s>=s0&&pr.s<=s1&&pr.d<=corridor;
        if(dedans){
          if(!morceau){morceau=[];out.push(morceau);}
          morceau.push(x,y);
        }else morceau=null;
      }
    }
  }
  return out.filter(m=>m.length>=4);
}

/* Ce que le serveur a rendu, quand l'onglet est ouvert et qu'il y a de quoi.
   Même garde que `simCheveluRes` : une surimpression qui survivrait au
   changement d'onglet désignerait du cuivre sous une fiche qui n'en parle
   pas. */
function simXtRisques(){
  if(typeof SIM==="undefined"||!SIM.ouvert||SIM.analyse!=="crosstalk")return [];
  if(!SIM_XT.risques||!SIM_XT.res)return [];
  return SIM_XT.res.risques||[];
}

/* La géométrie, calculée UNE FOIS par résultat et gardée. Elle coûte quelques
   centaines de projections ; la refaire à chaque redessin — donc à chaque
   déplacement de la souris — se verrait. */
let SIM_XT_GEOM=null, SIM_XT_GEOM_SRC=null;

function simXtRisqueGeom(){
  /* LES VICTIMES ÉTEINTES DANS LA FIGURE LE SONT AUSSI SUR LE CUIVRE. Le
     filtre est posé À LA SORTIE, et sur TOUS les chemins de sortie : la
     géométrie est gardée par résultat, et la recalculer à chaque case cochée
     coûterait quelques centaines de projections pour un geste d'affichage.
     Filtrer au seul chemin de calcul laissait le cas gardé rendre la victime
     éteinte — c'est-à-dire le cas ordinaire, celui d'un deuxième clic. */
  const sortie=()=>{
    const caches=SIM_XT.caches||{};
    return SIM_XT_GEOM.filter(z=>!caches[z.victime]);
  };
  const zones=simXtRisques();
  if(!zones.length)return [];
  if(SIM_XT_GEOM_SRC===SIM_XT.res&&SIM_XT_GEOM)return sortie();
  SIM_XT_GEOM_SRC=SIM_XT.res; SIM_XT_GEOM=[];
  /* LA GÉOMÉTRIE EST DEMANDÉE UNE FOIS ET PARTAGÉE : la chaleur peinte le long
     des victimes et le point de la réglette lisent le même cuivre, et deux
     appels auraient fait construire deux fois la même chose à l'outil. */
  const g=simXtGeomBrute();
  if(!g||!g.parcours||!g.parcours.length)return sortie();
  const corridor=simXtCorridor();
  for(const z of zones){
    const traits=(g.victimes||{})[z.victime];
    if(!traits||!traits.length)continue;
    const morceaux=simXtRisqueTraits(g.parcours,traits,z.s0,z.s1,corridor);
    if(morceaux.length)SIM_XT_GEOM.push(Object.assign({},z,{traits:morceaux}));
  }
  return sortie();
}

/* LA COULEUR DIT LE VERDICT AVANT DE DIRE LE NIVEAU, et c'est l'inverse d'une
   carte de chaleur ordinaire. Une plage que le dessin des pistes explique est
   ambre : on la corrige en écartant, et c'est un geste connu. Une plage que
   RIEN n'explique est rouge : elle ne se corrige pas en écartant, et c'est
   justement ce qu'il faut savoir avant de déplacer la piste pour rien. Le
   niveau module l'opacité, pas la teinte. */
function simXtRisqueCouleur(z){
  const a=0.35+0.55*Math.max(0,Math.min(1,z.niveau||0));
  return z.justifie?"rgba(232,164,58,"+a.toFixed(2)+")"
                   :"rgba(232,68,58,"+a.toFixed(2)+")";
}

/* ==========================================================================
   LE COUPLAGE PEINT SUR LE CUIVRE, ET LE POINT DE LA RÉGLETTE
   --------------------------------------------------------------------------
   LA FIGURE DU PANNEAU DIT « COMBIEN, À QUELLE ABSCISSE » ; le cuivre dit
   « SUR QUEL MILLIMÈTRE DE QUELLE PISTE ». Les deux sont la même mesure, et
   c'est le point blanc qui les recoud : il se pose au même instant sur les
   deux courbes et sur la vraie piste, à l'abscisse que la réglette désigne.
   Un schéma de piste dans le panneau faisait ce travail de tête ; la carte le
   fait pour de bon.

   TOUT PART DE LA MÊME PROJECTION, celle des zones à risque : on parcourt le
   cuivre de la victime, on projette chaque point sur le parcours de
   l'agresseur, et l'on garde son abscisse curviligne. On ne reconstruit RIEN
   par décalage latéral — voir « LES ZONES À RISQUE, POSÉES SUR LE CUIVRE » :
   un signe inversé poserait le trait sur la piste d'en face, visiblement juste
   et faux.

   ELLE SE CALCULE UNE FOIS PAR RÉSULTAT. Le canevas se redessine à chaque
   déplacement de souris ; refaire quelques milliers de projections à ce
   rythme-là se verrait. On garde donc, par victime, la suite des points de son
   cuivre AVEC leur abscisse — dans l'ordre du cuivre, un morceau par passage
   dans le couloir —, et le reste n'est que de la lecture.
   ========================================================================== */

/* Les nets dont on demande le cuivre à l'outil. Les DEUX usages y sont : les
   plages à risque, et la chaleur peinte le long des victimes affichées. Les
   demander séparément aurait fini par donner à l'un ce que l'autre n'a pas. */
function simXtVictimesVoulues(){
  const res=(typeof SIM_XT!=="undefined")?SIM_XT.res:null;
  const vu={}, out=[];
  const ajoute=n=>{if(n&&!vu[n]){vu[n]=true;out.push(n);}};
  /* TOUTE COURBE TRACÉE PEUT ÊTRE ALLUMÉE, donc son cuivre peut être demandé :
     une candidate sous le seuil qu'on coche doit se peindre comme les autres,
     sans quoi la case l'allumerait dans la figure et pas sur la carte. */
  for(const l of ((res&&res.carte_chaleur&&res.carte_chaleur.lignes)||[]))
    ajoute(l.victime);
  for(const c of ((res&&res.couples)||[]))if(c.confirmee)ajoute(c.victime);
  for(const v of ((res&&res.victimes)||[]))ajoute(v);
  for(const z of ((res&&res.risques)||[]))ajoute(z.victime);
  return out;
}

/* Le couloir de recherche : celui de la présélection, élargi d'une demi-largeur
   de part et d'autre. C'est la distance en deçà de laquelle le serveur a
   accepté de regarder cette victime, et il n'y a pas de raison d'en prendre
   une autre ici. */
function simXtCorridor(){
  const s=(SIM_XT.res&&SIM_XT.res.etape0&&SIM_XT.res.etape0.seuils)||{};
  return Math.max(0.2,(s.distance_max||0.5))+1.0;
}

/* La géométrie brute rendue par l'outil, gardée par résultat. Deux appelants
   la partagent — les plages et la chaleur —, et l'outil ne la construit donc
   qu'une fois. */
let SIM_XT_BRUTE=null, SIM_XT_BRUTE_SRC=null;
function simXtGeomBrute(){
  if(SIM_XT_BRUTE_SRC===SIM_XT.res&&SIM_XT_BRUTE!==null)return SIM_XT_BRUTE;
  SIM_XT_BRUTE_SRC=SIM_XT.res;
  SIM_XT_BRUTE=(SIM_ED&&typeof SIM_ED.xtGeometrie==="function")
    ? (SIM_ED.xtGeometrie()||false) : false;
  return SIM_XT_BRUTE;
}

/* LE CUIVRE DE CHAQUE VICTIME, ÉCHANTILLONNÉ ET ABSCISSÉ. Un morceau par
   passage dans le couloir, dans l'ordre du cuivre : c'est ce qui permet à la
   fois de peindre un trait continu et de retrouver un point à une abscisse
   donnée. Une victime qui contourne un composant a deux morceaux, et le trou
   entre les deux reste un trou — elle n'y longe pas, elle n'y couple pas. */
let SIM_XT_PROJ=null, SIM_XT_PROJ_SRC=null;
function simXtProjVictimes(){
  if(SIM_XT_PROJ_SRC===SIM_XT.res&&SIM_XT_PROJ)return SIM_XT_PROJ;
  SIM_XT_PROJ_SRC=SIM_XT.res; SIM_XT_PROJ={};
  const g=simXtGeomBrute();
  if(!g||!g.parcours||!g.parcours.length)return SIM_XT_PROJ;
  const corridor=simXtCorridor();
  for(const net of Object.keys(g.victimes||{})){
    const morceaux=[];
    for(const p of (g.victimes[net]||[])){
      if(!p||p.length<4)continue;
      let morceau=null;
      for(let i=0;i+3<p.length;i+=2){
        const ax=p[i], ay=p[i+1], bx=p[i+2], by=p[i+3];
        const l=Math.hypot(bx-ax,by-ay);
        const nb=Math.max(1,Math.ceil(l/SIM_XT_PAS_TRAIT));
        for(let k=0;k<=nb;k++){
          /* Le dernier point d'un segment est le premier du suivant : on le
             saute, sauf sur le tout dernier — sans quoi chaque sommet
             compterait deux fois. */
          if(k===nb&&i+5<p.length)break;
          const x=ax+(bx-ax)*k/nb, y=ay+(by-ay)*k/nb;
          const pr=simXtProjParcours(g.parcours,x,y);
          if(pr&&pr.d<=corridor){
            if(!morceau){morceau=[];morceaux.push(morceau);}
            morceau.push({s:pr.s, x:x, y:y, d:pr.d});
          }else morceau=null;
        }
      }
    }
    SIM_XT_PROJ[net]=morceaux.filter(m=>m.length>=2);
  }
  return SIM_XT_PROJ;
}

/* Les victimes qu'on peint : celles que la fiche affiche, et rien d'autre.
   LA DÉCISION EST PRISE UNE SEULE FOIS, dans `simXtFiches` : allumer par
   défaut est une règle à trois cas — cochée, décochée, jamais touchée —, et la
   réécrire ici aurait fini par peindre sur le cuivre une victime que la figure
   n'affiche pas. */
function simXtVictimesVues(){
  const vues={};
  for(const f of simXtFiches(SIM_XT.res||{}))if(f.visible)vues[f.net]=true;
  return simXtVictimesVoulues().filter(n=>vues[n]);
}

/* Peint-on quelque chose sur le cuivre ? Même garde que `simXtRisques` : une
   surimpression qui survivrait au changement d'onglet désignerait du cuivre
   sous une fiche qui n'en parle pas. */
function simXtSurCuivre(){
  return !(typeof SIM==="undefined"||!SIM.ouvert||SIM.analyse!=="crosstalk"
           ||!SIM_XT.res||!SIM_XT.res.carte_chaleur);
}

/* La courbe d'une victime dans le sens PEINT, et sa valeur à une abscisse.
   On se cale sur le point CALCULÉ le plus proche, jamais sur une
   interpolation : la carte a une résolution, et inventer une valeur entre deux
   points la ferait lire plus fine qu'elle n'est. */
function simXtCourbeDe(net,sens){
  const c=SIM_XT.res&&SIM_XT.res.carte_chaleur;
  if(!c)return null;
  return (c.lignes||[]).filter(l=>l.victime===net&&l.sens===sens)[0]||null;
}
function simXtValeurA(ligne,total,s){
  const v=ligne&&ligne.valeurs;
  if(!v||!v.length)return 0;
  const i=Math.max(0,Math.min(v.length-1,
            Math.round((total>0?Math.max(0,Math.min(total,s))/total:0)
                       *(v.length-1))));
  return v[i]||0;
}

/* LA CHALEUR LE LONG DU CUIVRE. Un segment par pas d'échantillonnage, de la
   couleur du STATUT DRC à cette abscisse-là : vert, orange, rouge, aux seuils
   courants — c'est la carte locale du panneau, posée là où l'on corrige.
   LA VALEUR LOCALE EST BORNÉE PAR LE NEXT DE LA PAIRE : elle dit ce que
   ferait la paire si tout son longement couplait comme ici, et une crête
   courte ne doit pas peindre en rouge une paire que le niveau 2 juge verte.
   Une abscisse sans couplage ne se peint pas.

   `conv` fait passer des millimètres à l'unité de dessin de l'outil, et `ep`
   donne l'épaisseur : le calcul est commun aux deux éditeurs, la conversion
   leur appartient. */
function simXtPeindreChaleur(c,conv,ep){
  if(!SIM_XT.chaleur||!simXtSurCuivre())return;
  const proj=simXtProjVictimes();
  const ch=SIM_XT.res.carte_chaleur;
  const axe=ch.axe||[];
  const total=axe.length?axe[axe.length-1]:0;
  const plafond={};
  for(const k of (SIM_XT.res.couples||[]))
    if(!k.non_calcule&&isFinite(k.next))
      plafond[k.victime]=Math.max(plafond[k.victime]||0,+k.next);
  c.save();
  c.lineCap="round";
  c.lineJoin="round";
  c.lineWidth=ep;
  for(const net of simXtVictimesVues()){
    const ligne=simXtCourbeDe(net,SIM_XT.sens);
    if(!ligne)continue;
    for(const m of (proj[net]||[])){
      if(!m.length)continue;
      /* LA VALEUR DE LA CARTE, ET RIEN D'AUTRE. Une « enveloppe » comblait ici
         le creux que la carte laissait au milieu d'un longement uniforme, en
         y peignant une proximité (d_min/d)² inventée : la carte traçait alors
         la réponse IMPULSIONNELLE, qui ne marque que les bords. Elle trace
         désormais la réponse à un ÉCHELON — K_b(x), haute sur tout le
         longement —, et le rustinage n'aurait plus fait que maquiller la
         mesure : peindre en rouge une portion que le calcul dit tranquille. */
      let lastColor=null;
      for(let i=0;i+1<m.length;i++){
        const a=m[i], b=m[i+1];
        const vA=simXtValeurA(ligne,total,a.s);
        const vB=simXtValeurA(ligne,total,b.s);
        const v=Math.min(Math.max(vA,vB),
                         net in plafond?plafond[net]:Infinity);
        const p0=conv(a.x,a.y), p1=conv(b.x,b.y);
        if(!(v>0)){
          if(lastColor!==null){c.stroke(); lastColor=null;}
          continue;
        }
        const color=simXtCouleur(v);
        if(color!==lastColor){
          if(lastColor!==null)c.stroke();
          c.beginPath();
          c.strokeStyle=color;
          c.moveTo(p0[0],p0[1]);
          lastColor=color;
        }
        c.lineTo(p1[0],p1[1]);
      }
      if(lastColor!==null)c.stroke();
    }
  }
  c.restore();
}

/* LE POINT DE LA RÉGLETTE, SUR LE CUIVRE. Un par victime affichée — et DEUX si
   elle repasse deux fois à cette abscisse-là, ce qui est un fait du dessin et
   non un défaut : les deux morceaux couplent tous les deux.

   LA TOLÉRANCE EST CELLE DU PAS DE L'AXE, pas celle du pixel : la réglette
   avance par crans, et un point qui n'apparaîtrait qu'au millimètre exact
   clignoterait entre deux crans. */
function simXtCurseurPoints(){
  if(!simXtSurCuivre())return [];
  const proj=simXtProjVictimes();
  const ch=SIM_XT.res.carte_chaleur;
  const axe=ch.axe||[];
  const total=axe.length?axe[axe.length-1]:0;
  const s=simXtPos();
  const tol=Math.max(SIM_XT_PAS_TRAIT,
                     (axe.length>1?total/(axe.length-1):total)*0.75);
  const out=[];
  for(const net of simXtVictimesVues()){
    for(const m of (proj[net]||[])){
      let best=null;
      for(const p of m){
        const d=Math.abs(p.s-s);
        if(best===null||d<best.d)best={d:d, p:p};
      }
      if(best&&best.d<=tol)
        out.push({net:net, x:best.p.x, y:best.p.y,
                  couleur:simXtCouleurVictime(net)});
    }
  }
  return out;
}

/* Le point de l'AGRESSEUR à la même abscisse : c'est de SON parcours que
   l'abscisse est comptée, et sans lui on lit deux points sur des victimes sans
   savoir d'où ils se mesurent. */
function simXtCurseurAgresseur(){
  if(!simXtSurCuivre())return null;
  const g=simXtGeomBrute();
  if(!g||!g.parcours||!g.parcours.length)return null;
  const s=simXtPos();
  for(const e of g.parcours){
    const fin=e.s0+(e.longueur||0);
    if(s<e.s0-1e-9||s>fin+1e-9)continue;
    let reste=s-e.s0;
    const p=e.pts;
    for(let i=0;i+3<p.length;i+=2){
      const l=Math.hypot(p[i+2]-p[i],p[i+3]-p[i+1]);
      if(reste<=l||i+5>=p.length){
        const t=l>0?Math.max(0,Math.min(1,reste/l)):0;
        return {x:p[i]+(p[i+2]-p[i])*t, y:p[i+1]+(p[i+3]-p[i+1])*t};
      }
      reste-=l;
    }
  }
  return null;
}

/* Le dessin des points. TROIS TRAITS FINS PLUTÔT QU'UN GROS DISQUE : un cerne
   sombre qui le détache du fond, l'anneau de la victime, un cœur blanc. C'est
   un VISEUR, pas une pastille — il désigne un millimètre de piste, et une
   pastille de la taille d'un pad recouvre justement ce qu'on est venu voir.
   Son rayon est donné par l'outil EN UNITÉS DU MONDE mais calculé À TAILLE
   D'ÉCRAN : un repère qui grossit avec le zoom finit par cacher la piste sur
   laquelle il se pose, ce qui est exactement l'inverse de ce qu'on lui demande.

   CELUI DE L'AGRESSEUR EST CREUX — il dit « c'est d'ici que l'abscisse se
   compte », il ne dit pas « voilà du couplage ». */
function simXtPeindreCurseur(c,conv,r){
  if(!simXtSurCuivre())return;
  const pts=simXtCurseurPoints();
  const agr=simXtCurseurAgresseur();
  if(!pts.length&&!agr)return;
  c.save();
  c.lineJoin="round";
  c.lineCap="round";
  if(agr){
    const p=conv(agr.x,agr.y);
    /* DEUX CERCLES CONCENTRIQUES ET RIEN AU MILIEU : sur le cuivre de
       l'agresseur, qui est peint comme la piste sélectionnée, un anneau seul
       se confond avec un bord de piste. */
    c.strokeStyle="rgba(0,0,0,0.55)";
    c.lineWidth=r*0.42;
    c.beginPath(); c.arc(p[0],p[1],r*0.92,0,6.2832); c.stroke();
    c.strokeStyle="rgba(255,255,255,0.92)";
    c.lineWidth=r*0.24;
    c.beginPath(); c.arc(p[0],p[1],r*0.92,0,6.2832); c.stroke();
  }
  for(const q of pts){
    const p=conv(q.x,q.y);
    /* LE CERNE SOMBRE PASSE EN PREMIER, et il déborde : c'est lui qui rend le
       viseur lisible aussi bien sur une piste rouge vif que sur un fond noir,
       sans qu'aucune des deux couleurs utiles n'ait à être épaissie. */
    c.strokeStyle="rgba(0,0,0,0.6)";
    c.lineWidth=r*0.46;
    c.beginPath(); c.arc(p[0],p[1],r*0.80,0,6.2832); c.stroke();
    /* L'ANNEAU PORTE LA COULEUR DE LA VICTIME : trois points blancs identiques
       sur trois pistes ne disent pas lequel est lequel, et c'est justement la
       question qu'on pose en cochant les cases. */
    c.strokeStyle=q.couleur;
    c.lineWidth=r*0.30;
    c.beginPath(); c.arc(p[0],p[1],r*0.80,0,6.2832); c.stroke();
    c.beginPath();
    c.arc(p[0],p[1],r*0.42,0,6.2832);
    c.fillStyle="#fff";
    c.fill();
  }
  c.restore();
}

/* ==========================================================================
   LES DEUX TABLEAUX, ET ILS RESTENT DEUX
   --------------------------------------------------------------------------
   C'est la contrainte la plus importante de cette section, et elle se voit
   ici : la présélection GÉOMÉTRIQUE et la confirmation par SIMULATION sont
   deux tableaux distincts. Fusionnés, on ne saurait plus si une piste absente
   du résultat est LOIN ou PROCHE ET BLINDÉE — et ce sont deux gestes de
   routage opposés : écarter davantage dans le premier cas, ajouter du cuivre
   de masse dans le second.
   ========================================================================== */
function simXtTableauCandidats(r){
  const liste=(r.etape0&&r.etape0.candidats)||[];
  const s=(r.etape0&&r.etape0.seuils)||{};
  let h='<div class="simXtBloc"><b>Étape 0a — ce qui longe</b> '+
    '<span class="simNote">seuil de distance '+simNb(s.distance_max,3)+
    " mm, "+esc(s.source||"")+" ; longement minimal "+
    esc(s.longueur_min_source||"")+" ; couches adjacentes "+
    (s.couches_adjacentes?"comprises":"EXCLUES")+" ; "+
    ((r.etape0&&r.etape0.regardes)||0)+" tronçons regardés.</span>";
  if(!liste.length)
    return h+'<p class="simNote">Aucun cuivre ne passe à portée de la '+
      "sélection.</p></div>";
  const esp=(r.etape0&&r.etape0.espacements)||{};
  h+='<table class="simTab"><thead><tr><th>piste</th><th>couche</th>'+
     "<th>type</th><th>côté</th><th>distance</th><th>écart médian</th>"+
     "<th>longement</th><th>retenue</th></tr></thead><tbody>";
  for(const c of liste){
    const e=esp[c.net];
    h+='<tr class="'+(c.retenu?"":"simXtHors")+'"><td>'+esc(c.net)+
       (c.paire?' <span class="simTag">paire</span>':"")+
       (c.role==="agresseur"?' <span class="simTag">agresseur</span>':"")+
       "</td><td>"+esc(c.nom_couche||("couche "+c.couche))+"</td><td>"+
       esc(c.type)+"</td><td>"+esc(c.cote||"—")+"</td><td>"+
       simNb(c.distance,3)+" mm</td><td>"+
       /* LA DISTANCE EST LE MINIMUM, L'ÉCART MÉDIAN EST CE QUE LA PISTE FAIT
          LA PLUPART DU TEMPS. Les deux ensemble disent si le longement est
          régulier ou s'il tient à un seul resserrement — et c'est ce dernier
          cas qui se corrige d'un coup de souris. */
       (e?simNb(e.median,3)+" mm <span class=\"simNote\">("+
          simNb(e.min,3)+"…"+simNb(e.max,3)+")</span>"
         :'<span class="simNote">—</span>')+
       "</td><td>"+simNb(c.longueur,2)+" mm</td><td>"+
       (c.retenu?"oui":esc(c.raison||"non"))+"</td></tr>";
  }
  h+="</tbody></table>";
  const sans=liste.filter(c=>c.retenu&&!esp[c.net]);
  if(sans.length)
    h+='<p class="simNote">· Pas de profil d\'espacement pour '+
       sans.map(c=>"<b>"+esc(c.net)+"</b>").join(", ")+" : le "+
       "recouvrement d'une couche adjacente se mesure en LONGUEUR et non en "+
       "abscisse — on ne saurait pas où le poser sur l'axe, et une position "+
       "inventée serait pire que pas de profil du tout. La distance mesurée, "+
       "elle, est dans la colonne ci-dessus.</p>";
  return h+"</div>";
}

function simXtMasse(r){
  const m=r.masse;
  if(!m)return "";
  let h='<div class="simXtBloc"><b>Plan de référence</b> '+
    '<span class="simNote">seuil de pas de couture '+simNb(m.seuil,2)+
    " mm, tiré de "+esc(m.source||"")+
    /* D'OÙ SORT LE SEUIL, ET CE QUE L'AUTRE RÈGLE AURAIT DIT. C'est le haut
       de bande qui le fixe le plus souvent, et le haut de bande se règle deux
       centimètres plus haut dans le même panneau : sans cette ligne, on part
       chercher dans le cuivre la cause d'une alarme qui vient d'un champ. */
    (m.ecarte?" ("+esc(m.ecarte)+")":"")+
    ". Ces contrôles sont "+
    "INDÉPENDANTS du couplage : le blindage est déjà dans [C] et [L], et le "+
    "compter deux fois serait le compter faux.</span>";
  if(!(m.mesure||[]).length)
    return h+'<p class="simErr">Rien n\'a pu être examiné : la page n\'envoie '+
      "ni positions de couture, ni discontinuités, ni vias de masse. "+
      "L'absence de zone sur la carte ne veut donc pas dire qu'il n'y en a "+
      "pas.</p></div>";
  h+='<p class="simNote">Examiné : '+esc(m.mesure.join(" ; "))+".</p>";
  if(!(m.zones||[]).length)
    return h+'<p class="simNote">Aucune zone de vigilance.</p></div>';
  /* LA PART COUVERTE, AVANT LE TABLEAU. Deux lignes identiques à l'œil sont
     les DEUX CÔTÉS du parcours, et sans la colonne « côté » elles se lisent
     comme un doublon — donc comme un bug. Et quand l'union couvre presque
     tout, la fiche doit le dire ici aussi : c'est le tableau qu'on relit pour
     savoir ce que vaut un « expliqué par le plan » écrit plus haut. */
  if(m.couvert>0)
    h+='<p class="simNote'+(m.vain?" simXtAlerte":"")+'">Union des zones : '+
       simNb(100*m.couvert,0)+" % du parcours"+
       (m.vain?" — <b>trop pour qu'une coïncidence explique quoi que ce "+
         "soit</b> : les pics qui y tombent sont dits INDÉCIDABLES, pas "+
         "« expliqués par le plan »."
              :".")+"</p>";
  h+='<table class="simTab"><thead><tr><th>type</th><th>côté</th><th>de</th>'+
     "<th>à</th><th>ce qui a été vu</th></tr></thead><tbody>";
  for(const z of m.zones)
    h+="<tr><td>"+esc(z.type)+"</td><td>"+esc(z.cote||"—")+"</td><td>"+
       simNb(z.s0,2)+" mm</td><td>"+
       simNb(z.s1,2)+" mm</td><td>"+esc(z.detail||"")+"</td></tr>";
  return h+"</tbody></table></div>";
}

function simXtHypotheses(r){
  if(!(r.hypotheses||[]).length)return "";
  let h='<details class="simXtHyp"><summary>Sous quelles hypothèses '+
        "</summary><ul>";
  for(const x of r.hypotheses)h+="<li>"+esc(x)+"</li>";
  return h+"</ul></details>";
}

/* ==========================================================================
   LES SORTIES
   --------------------------------------------------------------------------
   LE .CSV PORTE LE TABLEAU NIVEAU 2, puis la carte locale position par
   position, avec l'espacement mesuré. L'EN-TÊTE PORTE LES HYPOTHÈSES : un
   fichier se détache de la page qui l'a produit, et sans le front ni les
   seuils il ne reste que des nombres invérifiables.
   ========================================================================== */
function simXtExportCsv(){
  const r=SIM_XT.res;
  if(!r||!(r.couples||[]).length){
    SIM_XT.err=r?"Rien à enregistrer : aucune paire n'a été chiffrée."
                :"Rien à enregistrer : analysez d'abord.";
    simRendre();return;
  }
  const n=v=>String(v).replace(".",",");
  const seuils=simXtSeuils();
  const l=[];
  l.push("# crosstalk niveau 2 — "+(r.carte||"")+" — agresseur "+
         (r.principal||""));
  l.push("# echelon unitaire, lignes adaptees, t_r = "+n(r.t_r)+" s ("+
         (r.source_tr||"")+")");
  l.push("# seuils DRC : orange "+n(100*seuils.orange)+" %, rouge "+
         n(100*seuils.rouge)+" %");
  l.push("# "+simXtCalculDit(r));
  l.push("victime;k_total_%;NEXT_%;NEXT_dB;statut_NEXT;FEXT_%;FEXT_dB;"+
         "statut_FEXT;somme_NEXT_%;somme_FEXT_%;statut_somme;statut;Td_ps;"+
         "NEXT_sature;longement_mm;ecart_mm;confirmee;non_calcule;FEXT_plafonne");
  for(const c of (r.couples||[])){
    const s=simXtStatuts(c);
    l.push([c.victime+simXtAutreAgresseur(r,c,String), n(100*(c.k_total||0)), n(100*(c.next||0)),
            n(c.next_db), simXtStatutNom(s.next), n(100*(c.fext||0)), n(c.fext_db), simXtStatutNom(s.fext),
            c.somme?n(100*c.somme.next):"", c.somme?n(100*c.somme.fext):"",
            s.somme||"", simXtStatutNom(s.paire), n(c.td_ps||0), c.sature?"oui":"non", n(c.longement),
            n(c.distance), c.confirmee?"oui":"non",
            c.non_calcule?"oui":"non", c.fext_sature?"oui":"non"].join(";"));
  }
  const ch=r.carte_chaleur;
  if(ch&&ch.lignes&&ch.lignes.length){
    l.push("");
    l.push("# carte locale : NEXT local en % de l'agresseur ; une case"+
           " d'ecart vide = la victime ne longe pas ici");
    const esp=ch.espacements||{};
    const tete=["position_mm"];
    for(const x of ch.lignes){
      tete.push(x.victime+"_NEXT_local_%");
      if(esp[x.victime])tete.push(x.victime+"_ecart_mm");
    }
    tete.push("zone");
    l.push(tete.join(";"));
    for(let i=0;i<(ch.axe||[]).length;i++){
      const ligne=[n(ch.axe[i])];
      for(const x of ch.lignes){
        ligne.push(n(100*((x.valeurs||[])[i]||0)));
        if(esp[x.victime]){
          const e=(esp[x.victime].valeurs||[])[i];
          ligne.push(e==null?"":n(e));
        }
      }
      ligne.push((ch.zones||[]).filter(z=>ch.axe[i]>=z.s0&&ch.axe[i]<=z.s1)
                 .map(z=>z.type).join("+"));
      l.push(ligne.join(";"));
    }
  }
  simTelecharger("﻿"+l.join("\r\n")+"\r\n",
                 simXtNomFichier("-crosstalk.csv"),"text/csv;charset=utf-8");
}

/* LE TABLEAU DE TOUTE LA CARTE, paire par paire — vertes comprises. */
function simXtExportCarteCsv(){
  const C=SIM_XT.carte;
  const paires=simXtCartePaires();
  if(!C.res||!paires.length){
    C.err=C.res?"Rien à enregistrer : aucune paire voisine."
               :"Rien à enregistrer : lancez « toute la carte » d'abord.";
    simRendre();return;
  }
  const n=v=>String(v).replace(".",",");
  const d=(C.res.bilan&&C.res.bilan.diaphonie)||{};
  const seuils=simXtSeuils();
  const l=["# crosstalk niveau 2 — toute la carte — t_r global "+n(d.t_r||0)+
           " s ; seuils orange "+n(100*seuils.orange)+" %, rouge "+
           n(100*seuils.rouge)+" % ; "+(d.pertes?"pertes R, G":"sans pertes")+
           " ; agresseurs sommes "+simXtSommeNom(d.somme_mode),
           "victime;agresseur;couche;superposees;longueur_mm;ecart_mm;"+
           "k_total_%;NEXT_%;NEXT_dB;statut_NEXT;FEXT_%;FEXT_dB;statut_FEXT;"+
           "statut;Td_ps;NEXT_sature;x;y;FEXT_plafonne"];
  for(const p of paires){
    const s=simXtStatuts(p);
    l.push([p.victime,p.agresseur,p.couche,p.superposee?"oui":"non",
            n(p.longueur),n(p.ecart),n(100*p.k_total),n(100*p.next),
            n(p.next_db),s.next,n(100*p.fext),n(p.fext_db),s.fext,s.paire,
            n(p.td_ps),p.sature?"oui":"non",n(p.x),n(p.y),
            p.fext_sature?"oui":"non"].join(";"));
  }
  if((d.sommes||[]).length){
    l.push("");
    l.push("victime;agresseurs;somme_NEXT_%;somme_FEXT_%;statut_somme");
    for(const x of d.sommes)
      l.push([x.victime,(x.agresseurs||[]).join(" + "),n(100*x.next),
              n(100*x.fext),simXtPireStatut([simXtStatut(+x.next||0),
                                            simXtStatut(+x.fext||0)])].join(";"));
  }
  simTelecharger("﻿"+l.join("\r\n")+"\r\n",
                 ((SIM_ED&&SIM_ED.carte?SIM_ED.carte():"")||"carte")
                   .replace(/[^\w.-]+/g,"_")+"-crosstalk-carte.csv",
                 "text/csv;charset=utf-8");
}

/* LE RAPPORT TEXTE : TOUT CE QUE LA FICHE REPLIE, dans l'ordre où il se lit
   — le statut, le tableau, les réserves, les gestes, puis les pièces. */
function simXtRapportTexte(r){
  const L=[], t=x=>L.push(x);
  const seuils=simXtSeuils();
  const conf=(r.couples||[]).filter(c=>c.confirmee);
  const statut=simXtStatutTout(r);
  t("CROSSTALK — NIVEAU 2 (scan normalisé)");
  t("Carte                : "+(r.carte||"—"));
  t("Agresseur analysé    : "+(r.principal||"—")+
    (r.classe?" (classe "+r.classe+")":""));
  t("Longueur du parcours : "+simNb(r.longueur,2)+" mm");
  t("Hypothèses           : échelon unitaire (100 %), lignes adaptées");
  t("Temps de montée      : "+simDureeXt(r.t_r)+" — "+(r.source_tr||""));
  if(r.front_impose&&r.front_impose.porteuse_rf==null)
    t("ATTENTION            : "+(r.front_impose.titre||
      "t_r imposé par la classe RF — saisissez un front ou une porteuse"));
  t("Seuils DRC           : vert < "+simNb(100*seuils.orange,1)+
    " % ≤ orange ≤ "+simNb(100*seuils.rouge,1)+" % < rouge");
  t("Calcul               : "+simXtCalculDit(r));
  t("STATUT               : "+(conf.length||statut!=="vert"?simXtStatutNom(statut).toUpperCase()
                                          :"aucune victime confirmée"));
  t("");
  t("PAIRE PAR PAIRE");
  for(const c of (r.couples||[])){
    if(c.non_calcule){
      t("  "+c.victime+" : NON CALCULÉ — ce n'est pas un couplage nul ("+
        simNb(c.longement,1)+" mm à "+simNb(c.distance,3)+" mm)");
      continue;
    }
    const s=simXtStatuts(c);
    t("  "+c.victime+simXtAutreAgresseur(r,c,String)+(c.confirmee?"":" (sous le seuil de confirmation)")+
      "   k_total "+simXtPct(c.k_total)+" %"+
      "   NEXT "+simXtPct(c.next)+" % ("+simXtDb(c.next_db)+" dB, "+s.next+
      (c.sature?", saturé":"")+")"+
      "   FEXT "+simXtPct(c.fext)+" % ("+simXtDb(c.fext_db)+" dB, "+s.fext+
      (c.fext_sature?", plafonné":"")+")"+
      (c.somme?"   Σ "+simXtSommeNom(c.somme.mode)+" NEXT "+
               simXtPct(c.somme.next)+" % FEXT "+simXtPct(c.somme.fext)+
               " % ("+s.somme+")":"")+
      "   statut "+s.paire+
      "   T_d "+simNb(c.td_ps||0,1)+" ps   "+simNb(c.longement,1)+" mm à "+
      simNb(c.distance,3)+" mm"+
      (c.superposee?"   dont "+simNb(c.longueur_superposee,1)+
                    " mm superposés":"")+
      (c.fente?"   dont fente du plan (impédance commune, "+simXtModeleFente(c.fente)+") : +"+
               simXtPct(c.fente.next)+" % NEXT / FEXT, fourchette "+
               simXtPct(c.fente.next_fourchette[0])+" à "+
               simXtPct(c.fente.next_fourchette[1])+" %, lignes seules NEXT "+
               simXtPct((c.lignes||{}).next)+" % FEXT "+
               simXtPct((c.lignes||{}).fext)+" %":""));
  }
  if((r.actions||[]).length){
    t(""); t("À FAIRE");
    for(const x of r.actions)t("  · "+x.quoi+" "+x.cible+" "+x.ou+" — "+
                               x.pourquoi);
    if(r.actions_omises&&r.actions_omises.nombre>0)
      t("  · "+r.actions_omises.detail);
  }
  const g=r.graves||[];
  if(g.length){
    t(""); t("RÉSERVES");
    for(const x of g)t("  · "+(x.titre||x)+"\r\n    "+(x.texte||""));
  }
  const cands=((r.etape0||{}).candidats)||[];
  if(cands.length){
    t(""); t("ÉTAPE 0a — CE QUI LONGE");
    for(const c of cands)
      t("  "+c.net+"   "+(c.nom_couche||"")+"   "+c.type+"   "+
        simNb(c.distance,3)+" mm   "+simNb(c.longueur,2)+" mm   "+
        (c.retenu?"retenue":"écartée : "+(c.raison||"")));
  }
  const m=r.masse;
  if(m){
    t(""); t("PLAN DE RÉFÉRENCE");
    t("  seuil de couture "+simNb(m.seuil,2)+" mm ("+(m.source||"")+")");
    for(const z of (m.zones||[]))
      t("  "+z.type+" "+(z.cote||"")+" de "+simNb(z.s0,2)+" à "+
        simNb(z.s1,2)+" mm — "+(z.detail||""));
  }
  if((r.avertissements||[]).length){
    t(""); t("AVERTISSEMENTS");
    for(const a of r.avertissements)t("  · "+a);
  }
  if((r.hypotheses||[]).length){
    t(""); t("HYPOTHÈSES");
    for(const a of r.hypotheses)t("  · "+a);
  }
  return L.join("\r\n")+"\r\n";
}

/* ==========================================================================
   LES QUATRE SORTIES
   --------------------------------------------------------------------------
   LE .CSV EST LA DONNÉE BRUTE, et c'est le seul qui compte pour recouper avec
   le dessin : une colonne de positions, une colonne par (victime, sens), une
   colonne d'ESPACEMENT par victime, et une dernière qui dit à quelle zone de
   vigilance chaque position appartient. C'est ce qu'on ouvre à côté du layout
   pour aller voir le millimètre que la carte a désigné.

   L'ESPACEMENT EST DANS LE MÊME FICHIER, ET C'EST TOUT L'INTÉRÊT. Séparé, il
   faudrait le réaligner à la main sur l'axe des positions — et un désalignement
   d'une colonne ferait conclure à un désaccord qui n'existe pas. Une case vide
   n'est PAS un zéro : c'est « la victime ne longe pas ici ».

   L'EN-TÊTE PORTE LES HYPOTHÈSES. Un fichier se détache de la page qui l'a
   produit ; sans la bande, la fenêtre, la résolution et la source de la
   matrice, il ne reste que des nombres dont on ne peut plus vérifier sur quoi
   ils ont été obtenus.
   ========================================================================== */
function simXtNomFichier(ext){
  const net=(SIM_XT.res&&SIM_XT.res.principal)||"";
  const carte=(SIM_XT.res&&SIM_XT.res.carte)||
              (SIM_ED&&SIM_ED.carte?SIM_ED.carte():"")||"carte";
  const propre=s=>String(s).replace(/[^\w.-]+/g,"_").replace(/^_+|_+$/g,"");
  return (propre(carte)||"carte")+(net?"-"+propre(net):"")+ext;
}

function simXtExportRapport(){
  const r=SIM_XT.res;
  if(!r){
    SIM_XT.err="Rien à rapporter : lancez l'analyse d'abord.";
    simRendre();
    return;
  }
  simTelecharger("\ufeff"+simXtRapportTexte(r),
                 simXtNomFichier("-crosstalk.txt"),
                 "text/plain;charset=utf-8");
}

function simXtExportJson(){
  const doc=SIM_XT.doc||(simXtProbleme()||{}).doc;
  if(!doc){simRendre();return;}
  simTelecharger(JSON.stringify(doc,null,1),
                 simXtNomFichier("-crosstalk.json"),"application/json");
}
