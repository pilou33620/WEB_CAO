/* =============================================================================
   commun/simulation-em-panneau.js
   Simulation EM — le panneau : le registre des familles et des analyses
   (SIM_FAMILLES, SIM_ANALYSES), les onglets, la saisie, la progression,
   les lots, le lancement, les exports et le branchement (`simInit`).

   CHARGÉ EN DERNIER, ET C'EST OBLIGATOIRE : le registre nomme au chargement
   les fonctions de toutes les familles.

   Découpé de commun/simulation-em.js, dont l'en-tête donne la liste des
   fichiers et leur ordre de chargement : scripts globaux, même portée.
   ============================================================================= */
"use strict";

/* ==========================================================================
   DEUX FAMILLES, ET DES ANALYSES DEDANS
   --------------------------------------------------------------------------
   Le panneau n'a longtemps porté qu'une question — que vaut l'impédance de ce
   cuivre — et son corps était écrit en dur. Il en portera d'autres, et elles
   ne se rangent pas toutes au même endroit : l'intégrité du SIGNAL demande ce
   qu'un front devient en chemin, l'intégrité de l'ALIMENTATION ce que le
   réseau de distribution laisse passer. Ce sont deux métiers, deux jeux de
   questions, deux façons de lire le résultat ; les empiler dans une seule
   liste d'options obligerait à lire quatre lignes de saisie pour trouver la
   sienne.

   D'où ce registre. Une famille porte des analyses ; une analyse déclare son
   nom, ce qu'elle demande (`corps`), comment on la branche (`brancher`), ce
   qu'elle écrit (`rendre`), et si elle PEINT la carte. Ajouter une analyse,
   c'est ajouter une entrée ici — pas toucher au panneau.

   ON N'INVENTE PAS DE PLACEHOLDERS. La famille PI n'a aucune analyse, et elle
   le dit en toutes lettres plutôt que d'afficher des onglets grisés qui
   promettent ce qui n'existe pas. Un onglet qui ne fait rien coûte plus cher
   qu'une phrase honnête.
   ========================================================================== */
const SIM_FAMILLES=[
  {cle:"si", court:"SI", nom:"Intégrité du signal",
   quoi:"Ce qu'un front devient en parcourant le cuivre : impédance, retard, "+
        "pertes, réflexions.",
   analyses:["impedance","diff","crosstalk","retour","bus","oeil"]},
  {cle:"pi", court:"PI", nom:"Intégrité de l'alimentation",
   quoi:"Ce que le réseau de distribution laisse passer : chute continue, "+
        "impédance vue par le composant, résonances de plan.",
   analyses:["dc","pdn","decouplage"]},
  {cle:"rf", court:"RF", nom:"Radiofréquence",
   quoi:"Ce qu'une chaîne RF laisse passer d'un port à l'autre : pistes, "+
        "composants et adaptation, entre deux impédances complexes.",
   analyses:["s21"]},
  /* PAS « DRC », PAS « Règles de conception » : ce sont déjà le contrôle
     géométrique de l'éditeur et sa fenêtre de règles. Ici, la carte entière
     est jugée en fréquence. */
  {cle:"carte", court:"AUDIT", nom:"Audit de la carte",
   quoi:"Toute la carte, tous les nets, sans sélection : fabrication (angles, "+
        "bouts orphelins, bord), empilage, et à la cadence de chaque classe l'impédance, "+
        "les retours, les fentes, la couture, la diaphonie, les paires et le "+
        "découplage.",
   analyses:["verif"]}
];

/* Le catalogue des analyses. `impedance` est la seule à exister, et tout ce
   qu'elle fait était jusqu'ici le panneau entier — d'où les fonctions qui
   suivent, qui n'ont pas changé de contenu, seulement de propriétaire. */
const SIM_ANALYSES={
  impedance:{
    nom:"Impédance",
    titre:"Impédance caractéristique du cuivre sélectionné, tronçon par "+
          "tronçon, et paramètres S de la liaison.",
    peint:true,
    /* `carte` DIT CE QUE L'ONGLET PEINT, et `peint` reste ce qu'il a toujours
       été : la carte des Z₀, et elle seule. Les deux ne se confondent pas —
       deux onglets peignent maintenant autre chose sur le même cuivre, et
       `peint` à vrai leur ferait afficher des ohms sous une fiche qui parle de
       pourcentages. Voir `simCarteSegment`. */
    carte:"z",
    corps:simCorpsImpedance,
    brancher:simBrancherImpedance,
    rendre:simRendreImpedance
  },
  diff:{
    nom:"Z différentielle",
    titre:"Impédance différentielle et impédance de mode commun des paires "+
          "qui longent la sélection : modes pair et impair de la section à "+
          "deux conducteurs.",
    /* `peint` COMMANDE simZActif(), donc la carte de chaleur des IMPÉDANCES
       SIMPLES. Le mettre à vrai peindrait des Z₀ sous une fiche qui parle de
       Z différentielle — deux chiffres qui ne se comparent pas. */
    peint:false,
    /* ELLE PEINT LA SIENNE : la Z différentielle tronçon par tronçon, reprise
       à l'écart RÉEL de chaque tronçon. C'est la réponse à « ma paire est-elle
       à 100 Ω sur TOUTE sa longueur ? », à laquelle le chiffre unique du
       tableau — obtenu sur l'écart moyen — ne répondait pas. */
    carte:"zdiff",
    corps:simCorpsDiff,
    brancher:simBrancherDiff,
    rendre:simRendreDiff,
    apres:simDiffApres
  },
  crosstalk:{
    nom:"Crosstalk",
    titre:"Niveau 2, le scan normalisé : le pic de bruit relatif qu'une "+
          "victime subit, en % de l'amplitude de l'agresseur — un échelon "+
          "unitaire, des lignes adaptées, un front t_r. k_total, NEXT, FEXT "+
          "et leur statut vert / orange / rouge, paire par paire, pour la "+
          "piste sélectionnée ou pour toute la carte — et OÙ, le long du "+
          "parcours, le NEXT se fabrique.",
    /* `peint` COMMANDE simZActif(), donc la carte de chaleur des IMPÉDANCES.
       Cet onglet ne peint pas la CARTE de l'outil : sa carte de chaleur est
       une figure du PANNEAU — une ligne par victime, l'axe des positions en
       abscisse —, parce que la question posée est « où sur la piste » et non
       « quelle piste ». Peindre le cuivre ne dirait pas la même chose : deux
       victimes sur deux tracés différents ne se comparent qu'alignées sur un
       axe commun, et c'est justement ce que la figure fait. */
    peint:false,
    corps:simCorpsCrosstalk,
    brancher:simBrancherCrosstalk,
    rendre:simRendreCrosstalk,
    /* SON ÉTAT EST LE SIEN, donc son oubli et sa relance aussi. Voir
       `simRafraichir` : sans ces deux crochets, changer de sélection laisserait
       la carte d'une piste sous le nom d'une autre. */
    oublier:simXtOublier,
    relancer:simXtGo,
    /* SES BOUTONS SONT DANS LA FICHE (le sens peint, l'écart, le cuivre), pas
       dans le panneau : ils se rebranchent donc à chaque rendu. */
    apres:simXtSensBrancher
  },
  retour:{
    nom:"Current Return Path",
    titre:"Par où revient le courant de chaque via : les vias de masse qui "+
          "referment la boucle, leur distance, leur part, et l'inductance "+
          "qui en résulte.",
    /* `peint` COMMANDE simZActif(), donc la carte de chaleur des IMPÉDANCES.
       Cet onglet peint autre chose — le chevelu du retour, par `simCheveluRes`
       — et le mettre à vrai ferait apparaître les Z₀ sous une fiche qui n'en
       parle pas. */
    peint:false,
    corps:simCorpsRetour,
    brancher:simBrancherRetour,
    rendre:simRendreRetour,
    apres:simBrancherRetourFiche
  },
  verif:{
    nom:"Vérification",
    titre:"Toute la carte, tous les nets, sans sélection : les onze familles "+
          "de règles, rangées du plus grave au moins grave.",
    peint:false,
    carte:"",
    corps:simCorpsCarte,
    brancher:simBrancherCarte,
    rendre:simRendreCarte,
    apres:simCarteApres,
    /* LA CARTE ENTIÈRE NE DÉPEND PAS DE LA SÉLECTION : cliquer une piste ne
       doit ni effacer le rapport, ni le relancer. Ouvrir une AUTRE carte, si :
       le panneau se repose avec les réglages de celle-ci, sans le rapport de
       la précédente (simCarteReglagesCharger). */
    oublier:function(){
      if(SIM_CARTE.carteReglee!==undefined&&SIM_CARTE.carteReglee!==simCarteNomCarte())
        simPoser();
      return false;
    }
  },
  dc:{
    nom:"Chute DC",
    titre:"Chute de tension continue dans le cuivre (IR drop).",
    /* `peint` COMMANDE simZActif(), donc la carte de chaleur des IMPÉDANCES.
       La chute DC ne peint pas la même chose, et pas sur le même cuivre :
       elle passe par `peindreDC()` de l'adaptateur, quand celui-ci existe.
       Le mettre à vrai ferait repeindre les Z₀ sous l'onglet DC. */
    peint:false,
    corps:simCorpsDC,
    brancher:simBrancherDC,
    rendre:simRendreDC,
    /* LE SÉLECTEUR DE COUCHE VIT DANS LA FICHE, pas dans le panneau : sa liste
       dépend du résultat. Il naît et meurt donc avec chaque rendu, et sans ce
       crochet il serait là, garni du bon état, et muet au clic. */
    apres:simDCBrancherFiche
  },
  bus:{
    nom:"Bus synchrone",
    titre:"Fermeture temporelle Setup & Hold d'un bus synchrone nommé : calcul des temps de vol physiques réels, skews relatifs aux horloges et compensation par serpentins.",
    peint:false,
    carte:"",
    corps:simCorpsBus,
    brancher:simBrancherBus,
    rendre:simRendreBus,
    apres:simBusApres,
    relancer:simBusCalculer,
    oublier:function(){
      return false;
    }
  },
  oeil:{
    nom:"Diagramme de l'œil",
    titre:"La liaison vue par le récepteur, bit après bit : œil PRBS, œil "+
          "pire cas et gabarit du protocole (USB, PCIe, HDMI, LVDS, MIPI, "+
          "SATA, SGMII, SPI, QSPI, SD, eMMC), avec la marge.",
    /* `peint` COMMANDE simZActif(), donc la carte des IMPÉDANCES : l'œil est
       une figure du panneau, il ne peint pas le cuivre. */
    peint:false,
    carte:"",
    corps:simCorpsOeil,
    brancher:simBrancherOeil,
    rendre:simRendreOeil,
    oublier:simOeilOublier,
    relancer:simOeilGo
  },
  s21:{
    nom:"S21",
    titre:"Le S21 entre deux ports d'impédance complexe — la sortie d'une "+
          "puce et un connecteur ou une antenne — à travers les pistes, "+
          "calculées par le solveur de section, et les composants, par leurs "+
          "modèles SPICE ou Touchstone.",
    peint:false,
    carte:"",
    corps:simCorpsRf,
    brancher:simBrancherRf,
    rendre:simRendreRf,
    apres:simRfApres,
    /* LE RÉSEAU NE DÉPEND PAS DE LA SÉLECTION : cliquer une piste pour lire sa
       longueur ne doit ni effacer le résultat, ni le relancer. */
    oublier:function(){return false;}
  },
  /* LES BOUCLES DE DÉCOUPLAGE, calculées et animées sur place par la page qui
     sait les tracer (éditeur PCB, 59-boucles.js) : ailleurs, l'onglet n'existe
     pas (`dispo`). Rien à lancer — elles suivent la carte pendant qu'on
     déplace un condensateur ; la sortie tient le tableau et le constat. */
  decouplage:{
    nom:"Boucles de découplage",
    titre:"Chaque condensateur de découplage et sa boucle vers la broche "+
          "d'alimentation de son CI : aire, inductance (géométrie + ESL), "+
          "résonance, animées sur la carte.",
    peint:false,
    carte:"",
    dispo:function(){ return !!(SIM_ED&&SIM_ED.decouplage); },
    corps:function(){
      return '<div id="bclCibleBox"></div><details class="simAvance"><summary>Avancé</summary>'+
        '<div class="pnl-bar simBarFixe"><span class="pnl-lbl">Boucles</span>'+
        '<label class="simSuivre" title="Faire circuler le courant"><input type="checkbox" data-bcl="anim"> animer</label>'+
        '<button class="tb mini on" id="simDecGo" title="Le moteur de boucles du serveur (/api/boucles), '+
        'puis l\u2019analyse de carte : la règle découplage (résonance, λ/40) remplit la colonne Verdict">'+
        'Vérifier au serveur</button></div></details>';
    },
    brancher:function(){
      SIM_ED.decouplage.panneau(simEl("simCtl"));
      /* le tableau est le résultat, et il est là sans calcul */
      if(typeof wsReveler==="function")wsReveler("resultats");
    },
    rendre:function(){ return '<div id="bclTable"></div>'; },
    apres:function(){ SIM_ED.decouplage.tableau(); }
  },
  pdn:{
    nom:"Z(ω) PDN",
    titre:"Impédance fréquentielle du réseau de distribution d'énergie (PDN) : calcul et tracé de Z(ω) de 10 kHz à 1 GHz avec injection des modèles réels ESR/ESL Murata, impédance cible Z_target, VRM et cavité de plans.",
    peint:false,
    carte:"",
    corps:simCorpsPDN,
    brancher:simBrancherPDN,
    rendre:simRendrePDN,
    apres:simPDNApres,
    relancer:simCalculerPDN,
    oublier:simPDNOublier
  }
};

/* La famille courante, et l'analyse dedans. Une famille vide n'a pas
   d'analyse : `SIM.analyse` vaut alors "" et tout ce qui calcule se tait. */
function simFamille(cle){
  return SIM_FAMILLES.find(f=>f.cle===(cle||SIM.famille))||SIM_FAMILLES[0];
}
function simAnalyse(){
  return SIM.analyse?SIM_ANALYSES[SIM.analyse]:null;
}
/* Peut-on calculer ici ? Tout ce qui lance, exporte ou peint passe par là :
   un seul endroit décide, et une famille sans analyse ne peut rien déclencher
   par mégarde. */
function simCalculable(){
  const a=simAnalyse();
  return !!(a&&a.corps);
}

/* Les onglets. Deux rangées : la famille, puis l'analyse dans la famille. La
   seconde s'affiche même quand elle ne porte qu'un onglet — elle NOMME ce
   qu'on regarde, et ce nom est justement ce qui manquera le jour où il y en
   aura trois. */
function simOnglets(){
  let h='<div class="simFam" role="tablist">';
  for(const f of SIM_FAMILLES)
    h+='<button class="simOnglet'+(f.cle===SIM.famille?" on":"")+
       '" data-fam="'+f.cle+'" title="'+esc(f.quoi)+'">'+
       '<b>'+f.court+"</b> "+esc(f.nom)+"</button>";
  h+="</div>";

  const fam=simFamille();
  h+='<div class="simAna" role="tablist">';
  if(!fam.analyses.length)
    h+='<span class="simAnaVide">aucune analyse pour l\'instant</span>';
  else for(const cle of fam.analyses){
    const a=SIM_ANALYSES[cle];
    if(!a||(a.dispo&&!a.dispo()))continue;
    h+='<button class="simOnglet mini'+(cle===SIM.analyse?" on":"")+
       '" data-ana="'+cle+'" title="'+esc(a.titre)+'">'+
       esc(a.nom)+"</button>";
  }
  /* LE REPLI DES RÉGLAGES, au bout de la rangée des analyses et non dans le
     corps de l'une d'elles : il vaut pour toutes, et un bouton posé dans un
     corps naîtrait et mourrait avec lui à chaque changement d'onglet. */
  if(simCalculable())
    h+='<button class="simOnglet mini simPlier'+(SIM.plie?" on":"")+
       '" id="simPlier" title="'+esc(
         "Replier les réglages pour laisser la place aux résultats. Le calcul "+
         "ne bouge pas, et la rangée des boutons reste : on relance sans "+
         "déplier.")+'">'+simXtTexteRepli()+"</button>";
  /* LE RAPPORT, au même endroit et pour la même raison : il vaut pour toutes
     les analyses. Il vit dans commun/simulation-rapport.js — une page qui ne
     le charge pas n'a pas le bouton. */
  if(simCalculable()&&typeof simRapOuvrir==="function")
    h+='<button class="simOnglet mini" id="simRapport" title="'+esc(
         "Générer le rapport complet de cette simulation : la piste, "+
         "l'empilage, les réglages, les résultats et le diagnostic — à "+
         "copier, imprimer en PDF ou enregistrer en .html.")+
       '">📋 Rapport</button>';
  h+="</div>";
  return h;
}
function simXtTexteRepli(){
  return SIM.plie?"▸ réglages":"▾ réglages";
}

/* Replier ou déplier. UNE SEULE CLASSE, POSÉE À UN SEUL ENDROIT : c'est la
   feuille de style qui décide ensuite quelles rangées disparaissent, et les
   rangées qui restent le disent elles-mêmes (`simBarFixe`) là où elles
   s'écrivent. Choisir ici « la dernière rangée », par exemple, aurait caché le
   bouton « Calculer » de la chute DC, qui vit au milieu de ses réglages. */
function simPlierAppliquer(){
  const ctl=simEl("simCtl");
  if(ctl&&ctl.classList)ctl.classList.toggle("simPlie",!!SIM.plie);
}

/* Le corps de l'analyse courante, replacé et rebranché. Appelé au démarrage et
   à chaque changement d'onglet — il n'y a pas deux chemins pour poser le
   panneau, donc pas deux états possibles. */
function simPoser(){
  const onglets=simEl("simOnglets"), ctl=simEl("simCtl");
  if(onglets)onglets.innerHTML=simOnglets();
  if(ctl)ctl.innerHTML=simCalculable()?simAnalyse().corps():"";
  if(onglets)for(const b of onglets.querySelectorAll("[data-fam]"))
    b.onclick=function(){simAllerFamille(this.getAttribute("data-fam"));};
  if(onglets)for(const b of onglets.querySelectorAll("[data-ana]"))
    b.onclick=function(){simAllerAnalyse(this.getAttribute("data-ana"));};
  const pl=simEl("simPlier");
  if(pl)pl.onclick=function(){
    SIM.plie=!SIM.plie;
    this.classList.toggle("on",SIM.plie);
    this.textContent=simXtTexteRepli();
    simPlierAppliquer();
    /* LA FIGURE SE REDESSINE À LA LARGEUR DU PANNEAU, jamais à sa hauteur :
       replier ne change pas la largeur, donc il n'y a rien à refaire. */
  };
  simPlierAppliquer();
  const rap=simEl("simRapport");
  if(rap&&typeof simRapOuvrir==="function")rap.onclick=simRapOuvrir;
  if(simCalculable()&&simAnalyse().brancher)simAnalyse().brancher();
  simRendre();
}
/* Changer de famille prend sa première analyse, ou aucune si elle est vide. */
function simAllerFamille(cle){
  if(cle===SIM.famille)return;
  SIM.famille=cle;
  const fam=simFamille();
  SIM.analyse=fam.analyses.find(k=>SIM_ANALYSES[k]&&!(SIM_ANALYSES[k].dispo&&!SIM_ANALYSES[k].dispo()))||"";
  simPoser();
  /* La carte de chaleur appartient à l'analyse d'impédance : quitter celle-ci
     doit l'éteindre. Le résultat, lui, est GARDÉ — revenir sur l'onglet le
     retrouve tel quel, et relancer un calcul pour rien serait à la fois lent
     et impoli. C'est `simZActif()` qui tranche, en un seul endroit. */
  simRepeindre();
}
function simAllerAnalyse(cle){
  if(cle===SIM.analyse||!SIM_ANALYSES[cle])return;
  if(SIM_ANALYSES[cle].dispo&&!SIM_ANALYSES[cle].dispo())return;
  SIM.analyse=cle;
  simPoser();
  simRepeindre();
}

/* `sortieAilleurs` : la sortie vit dans sa propre section (« Résultats »), et
   ce panneau ne garde que les réglages — qui prennent alors toute la hauteur. */
function simCorps(sortieAilleurs){
  if(sortieAilleurs)return '<div id="simOnglets"></div><div id="simCtl" class="simSeul"></div>';
  return '<div id="simOnglets"></div><div id="simCtl"></div>'+
         '<div class="scroll" id="simSortie"></div>';
}

function simCorpsImpedance(){
  return ''+
  /* La masse de référence en TÊTE des commandes, et non repliée en bas : elle
     commande le calcul coplanaire, donc plusieurs ohms sur le résultat. Elle se
     remplit à part (`simRefEcrire`) parce qu'elle dépend de la carte ouverte, et
     que ce corps-là est posé une fois pour toutes. */
  '<div class="pnl-bar simRefBar" id="simRefBar"></div>'+
  '<div class="pnl-bar">'+
    '<span class="pnl-lbl">Cible</span>'+
    simChamp("simZCible","Impédance visée pour la piste sélectionnée")+
    '<span class="simU">Ω</span>'+
    '<span class="pnl-lbl">Tolérance</span>'+
    simChamp("simZTol","En pourcentage de la cible. 10 % est l'usage.")+
    '<span class="simU">%</span>'+
    '<span class="simU" id="simZTolAbs">—</span>'+
  '</div>'+
  '<div class="pnl-bar simBarF">'+
    '<span class="pnl-lbl">Fréquence</span>'+
    simChamp("simFc","Fréquence centrale : c'est à celle-ci que l'impédance "+
                     "est donnée et que la carte est peinte")+
    simChampUnite("simFUnite","la fréquence centrale")+
    '<span class="pnl-lbl">Réf.</span>'+
    simChamp("simZ0","Impédance de référence des ports, pour les paramètres S")+
    '<span class="simU">Ω</span>'+
    '<span class="pnl-lbl">Port 2</span>'+
    simChamp("simZ02","Impédance du port 2 (l'arrivée), si elle diffère de "+
                      "celle du port 1. Vide : la même.")+
    '<span class="simU">Ω</span>'+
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
  /* CE QUE LE SERVEUR AURAIT CORRIGÉ EN SILENCE, dit AVANT le calcul. Il
     ramène bien une f₀ hors bande au bord et le signale — mais il le signale
     APRÈS, sous un résultat déjà lu, dont les pertes portent alors sur une
     autre fréquence que celle qu'on croyait avoir demandée. */
  '<div class="pnl-bar simFAvertBar simBarFixe"><span id="simFAvert"></span></div>'+
  '<div class="pnl-bar simBarFixe">'+
    '<button class="tb mini on" id="simGo" title="Calculer la sélection">▶ Calculer</button>'+
    '<button class="tb mini" id="simCsv" title="Le tableau des tronçons, à joindre à un dossier de fabrication">.csv</button>'+
    '<button class="tb mini" id="simS2p" title="Les paramètres S au format Touchstone">.s2p</button>'+
    '<button class="tb mini" id="simJson" title="Le problème lui-même : il se donne au solveur en ligne de commande">.json</button>'+
    '<label class="simSuivre" title="Recalculer à chaque changement de sélection"><input type="checkbox" id="simAuto"> suivre</label>'+
    /* LE VOILE, ET SON INTERRUPTEUR. C'est le même que celui de la chute DC,
       et il commande le même drapeau pour les deux cartes d'impédance —
       celle-ci et celle de la Z différentielle, que `simCarteActive()` traite
       ensemble. ALLUMÉ d'office ici, ÉTEINT sous Chute DC : la carte des
       impédances peint TOUT le cuivre sélectionné, donc ce qui reste sous le
       voile est du cuivre étranger et l'estomper est exactement ce qu'on veut ;
       la chute, elle, ne peint qu'un net sur une couche. Voir
       `simVoileActif`. */
    simXtCase("simVoile","estomper le reste",
      "Estomper le cuivre qui n'entre dans AUCUN calcul, pour qu'une couleur "+
      "de couche cesse de se lire comme une couleur d'impédance. Vaut aussi "+
      "pour la carte de Z différentielle.")+
  '</div>';
}

function simZTolEcrire(){
  const el=simEl("simZTolAbs");
  if(el)el.textContent="± "+simNb(simZTolAbs(),1)+" Ω";
}
/* Un nombre écrit comme on le saisirait : virgule décimale, et pas les douze
   décimales parasites que laisse une division par un million. */
function simNbLibre(v){
  if(!isFinite(v))return "";
  return String(Number(Number(v).toPrecision(12))).replace(".",",");
}

function simSaisieEcrire(){
  const s=SIM.saisie, pose=(id,v)=>{const e=simEl(id);if(e)e.value=v;};
  const k=simUnite().f, kb1=simUniteBande1().f, kb2=simUniteBande2().f;
  pose("simF1",simNbLibre(s.f1/kb1));
  pose("simF2",simNbLibre(s.f2/kb2));
  pose("simFc",simNbLibre(s.fc/k));
  pose("simN",s.points); pose("simZ0",s.z0);
  pose("simZ02",s.z02>0?simNbLibre(s.z02):"");
  pose("simZCible",String(s.cible).replace(".",","));
  pose("simZTol",String(s.tolPct).replace(".",","));
  pose("simZDiffCible",String(s.cibleDiff).replace(".",","));
  pose("simZDiffTol",String(s.tolDiffPct).replace(".",","));
  pose("simDiffNet1",s.diffPiste1||"");
  pose("simDiffNet2",s.diffPiste2||"");
  /* UN TEMPS DE MONTEE A ZERO N'EST PAS UN TEMPS DE MONTEE : le champ reste
     VIDE, et c'est ce qui dit « deduis-le de la bande ». Y ecrire 0 laisserait
     croire a un front infiniment raide. */
  pose("simTr",s.tr>0?simNbLibre(s.tr/simUniteTr().f):"");
  pose("simSwing",simNbLibre(s.swing/simUniteV().f));
  const selTr=simEl("simTrUnite");
  if(selTr)selTr.value=simUniteTr().cle;
  const selV=simEl("simSwingUnite");
  if(selV)selV.value=simUniteV().cle;
  pose("simMaille25D",s.maille25d?simNbLibre(s.maille25d):"");
  const sel=simEl("simFUnite");
  if(sel)sel.value=simUnite().cle;
  const selb1=simEl("simFUniteBande1");
  if(selb1)selb1.value=simUniteBande1().cle;
  const selb2=simEl("simFUniteBande2");
  if(selb2)selb2.value=simUniteBande2().cle;
  simZTolEcrire();
  simFAvertEcrire();
}
/* Ce que l'utilisateur a saisi, ramené aux unités du document : les fréquences
   se saisissent dans l'unité choisie et circulent en hertz. Une saisie vide ou
   aberrante retombe sur la valeur précédente plutôt que sur zéro — une bande
   nulle est un refus du serveur, pas une intention.

   LE PLANCHER SUIT L'UNITÉ : un hertz, quelle que soit la case dans laquelle
   on l'écrit. Il était figé à 1e-6, ce qui voulait dire un kilohertz en GHz —
   et aurait voulu dire un millionième de hertz en Hz. */
function simSaisie(){
  const lu=(id,defaut,mini)=>{
    const el=simEl(id);
    // « 1 500 » (milliers à la française) se lisait 1 : le champ affichait 1 500 MHz, le calcul partait à 1 MHz
    const v=el?simLireNb(el.value):NaN;
    return (isFinite(v)&&v>=(mini==null?0:mini))?v:defaut;
  };
  const s=SIM.saisie, k=simUnite().f, kb1=simUniteBande1().f, kb2=simUniteBande2().f;
  /* LE PLANCHER SUIT SON PROPRE CHAMP : un hertz reste un hertz, mais il ne
     s'écrit pas pareil selon la case, et les deux cases n'ont plus la même. */
  s.f1=lu("simF1",s.f1/kb1,1/kb1)*kb1;
  s.f2=lu("simF2",s.f2/kb2,1/kb2)*kb2;
  s.fc=lu("simFc",s.fc/k,1/k)*k;
  s.points=Math.round(lu("simN",s.points,1));
  s.z0=lu("simZ0",s.z0,1);
  const z2=simEl("simZ02");
  s.z02=z2&&!String(z2.value).trim()?0:lu("simZ02",s.z02,1);   // vidé : comme le port 1
  s.cible=lu("simZCible",s.cible,0.1);
  s.tolPct=lu("simZTol",s.tolPct,0);
  s.cibleDiff=lu("simZDiffCible",s.cibleDiff,0.1);
  s.tolDiffPct=lu("simZDiffTol",s.tolDiffPct,0);
  const d1=simEl("simDiffNet1");
  if(d1&&d1.value)s.diffPiste1=String(d1.value).trim();
  const d2=simEl("simDiffNet2");
  if(d2&&d2.value){s.diffPiste2=String(d2.value).trim();s.paireN=s.diffPiste2;}
  if(!s.diffPiste2&&s.paireN)s.diffPiste2=s.paireN;
  if(!s.paireN&&s.diffPiste2)s.paireN=s.diffPiste2;
  /* LE CHAMP VIDE VAUT ZERO ICI, et c'est voulu : zero veut dire « pas de
     front donne », donc « deduis-le de la bande ». `lu` retombe sur la valeur
     precedente pour une saisie illisible ; un champ vide n'est pas illisible,
     c'est une intention. */
  const ktr=simUniteTr().f, kv=simUniteV().f;
  const tr=simEl("simTr");
  if(tr)s.tr=String(tr.value).trim()?lu("simTr",s.tr/ktr,0)*ktr:0;
  s.swing=lu("simSwing",s.swing/kv,0)*kv;
  const m25=simEl("simMaille25D");
  if(m25)s.maille25d=String(m25.value).trim()?lu("simMaille25D",s.maille25d||0.35,0.05):null;
  return s;
}

/* CHANGER D'UNITÉ GARDE LE NOMBRE ÉCRIT. 868 en MHz passé en GHz devient
   868 GHz : on corrige l'unité de ce qu'on vient de taper, sans avoir à le
   retaper. La valeur physique change donc, exactement comme si on avait tapé
   dans le champ : c'est le gestionnaire `oninput` du champ qui est rejoué, et
   lui seul sait ce que son panneau doit invalider. */
function simUniteChanger(cle,laquelle){
  /* CHAQUE CHAMP A SA LISTE, et l'on vérifie contre LA SIENNE : poser « ns »
     sur la fréquence centrale doit être refusé comme le serait « GHz » sur le
     temps de montée. Une seule liste pour tout laisserait passer les deux. */
  const listes={tr:SIM_UNITES_TR, swing:SIM_UNITES_V};
  const liste=listes[laquelle]||SIM_UNITES;
  if(!liste.some(u=>u.cle===cle))return;
  if(laquelle==="bande1")SIM.saisie.uniteBande1=cle;
  else if(laquelle==="bande2")SIM.saisie.uniteBande2=cle;
  else if(laquelle==="bande")SIM.saisie.uniteBande=cle;
  else if(laquelle==="tr")SIM.saisie.uniteTr=cle;
  else if(laquelle==="swing")SIM.saisie.uniteV=cle;
  else                  SIM.saisie.unite=cle;
  const champ=simEl({fc:"simFc",tr:"simTr",bande1:"simF1",bande2:"simF2",
                     swing:"simSwing"}[laquelle]);
  if(champ&&champ.oninput)champ.oninput.call(champ);
  else simSaisie();                  // relit le nombre écrit, dans la nouvelle unité
  simFAvertEcrire();
}

/* Quand l'utilisateur change la fréquence de travail f₀ (par exemple 8 MHz pour
   un SPI MOSI ou 10 kHz pour un bus de commande), si celle-ci descend sous le
   début de bande S (f1 = 100 MHz par défaut), on adapte immédiatement la bande
   pour qu'elle englobe f₀. Cela évite d'alarmer l'utilisateur avec un
   avertissement inutile, et garantit que le serveur calcule avec la bande
   englobant le signal. */
function simAjusterBandePourFc(){
  const s=SIM.saisie;
  if(!s||!(s.fc>0))return;
  let modif=false;
  if(s.f1>0&&s.fc<s.f1){
    s.f1=Math.max(1,Math.round(s.fc*0.1));
    s.uniteBande1=s.unite;
    modif=true;
  }
  if(s.f2>0&&s.fc>s.f2){
    s.f2=Math.round(s.fc*1.5);
    s.uniteBande2=s.unite;
    modif=true;
  }
  if(modif)simSaisieEcrire();
}

/* CE QUE LE SERVEUR AURAIT CORRIGÉ EN SILENCE. Si f₀ est hors de la bande S,
   le serveur l'étend automatiquement pour inclure la fréquence de travail.
   Le dire pendant la saisie informe sans inquiéter. */
function simFAvertEcrire(){
  const el=simEl("simFAvert");
  if(!el)return;
  const s=SIM.saisie;
  const f1=Math.min(s.f1,s.f2), f2=Math.max(s.f1,s.f2);
  const msgs=[];
  if(s.fc<f1||s.fc>f2){
    msgs.push("f₀ "+simFreq(s.fc)+" est hors de la bande S ("+simFreq(f1)+" – "+
      simFreq(f2)+") : le serveur étendra automatiquement la bande pour inclure f₀.");
  }
  if(s.fc>0 && s.tr>0 && s.tr > (0.5 / s.fc)){
    msgs.push("Attention : le temps de montée (tr) dépasse une demi-période du signal.");
  }
  const txt=msgs.join(" · ");
  el.textContent=txt;
  const bar=el.parentNode;
  if(bar)bar.style.display=txt?"flex":"none";
}

/* Ce qu'affiche la zone de sortie, selon là où on en est. Un seul endroit
   décide : sans cela, un message d'erreur survivait au calcul suivant.

   Une famille sans analyse écrit ce qu'elle EST et ce qu'elle n'a pas encore,
   plutôt qu'une page blanche ou un « à venir » qui n'apprend rien. */
function simRendre(){
  const box=simEl("simSortie");
  if(!box)return;
  const a=simAnalyse();
  if(!a){box.innerHTML=simRendreVide();SIM_REPERE=null;return;}
  box.innerHTML=a.rendre?a.rendre():"";
  simDaterResultats();
  /* La courbe vient d'être réécrite : ses gestionnaires sont partis avec
     l'ancien DOM, on les remet. Un seul endroit le fait, comme pour le reste. */
  SIM_LARGEUR=box.clientWidth;
  simBrancherLots();
  simBrancherCourbe();
  simZpBrancher();
  /* LES BOUTONS QUI VIVENT DANS LA FICHE, et non dans le panneau. Ceux du
     panneau sont branchés par `brancher` au moment où le panneau s'écrit ;
     ceux-ci naissent et meurent avec CHAQUE rendu, et sans ce crochet ils sont
     muets — visiblement là, armés du bon état, et sans effet au clic. C'est le
     genre de panne qui ne se voit pas en relisant : il faut cliquer. */
  if(a.apres)a.apres();
  if(typeof simDsTitres==="function")simDsTitres();
  simSurveillerLargeur(box);
  simSortieSiNouveau();
}

/* LES CALCULS LOCAUX — Z(ω) PDN, bus synchrone — ne passent pas par la barre de
   progression, donc pas par `simProgresFini`. Leur fin se reconnaît à ce que
   le résultat affiché est NOUVEAU : revenir sur l'onglet d'un résultat déjà vu
   ne fait rien reparaître. */
const SIM_SORTIE_VUS={};
function simSortieSiNouveau(){
  const r=SIM.analyse==="pdn"?SIM_PDN.result:SIM.analyse==="bus"?SIM_BUS.result:null;
  if(!r||SIM_SORTIE_VUS[SIM.analyse]===r)return;
  SIM_SORTIE_VUS[SIM.analyse]=r;
  simSortieReveler();
}

/* Le panneau se redimensionne — on le détache, on l'agrandit, on le met en
   plein écran. Le tracé est dessiné à une largeur fixée AU MOMENT du rendu :
   sans cela il resterait à l'ancienne, étiré ou rétréci, avec ses cotes
   déformées. On le refait quand la largeur a bougé POUR DE BON : un rendu
   change la barre de défilement, qui change la largeur de quelques pixels, qui
   déclencherait un rendu — la boucle est là, le seuil l'évite.

   TROIS DÉCLENCHEURS, ET C'EST VOULU. `ResizeObserver` est le bon mécanisme et
   le plus prompt, mais il ne livre ses notifications que dans le cycle de
   rendu : une page qui ne compose pas de frame ne le voit jamais partir. Les
   deux autres n'en dépendent pas — le redimensionnement de la fenêtre, et
   l'entrée du pointeur dans la zone de sortie, qui rattrape le cas d'un
   panneau redimensionné à la poignée juste avant qu'on vienne y lire quelque
   chose. Aucun des trois ne redessine si la largeur n'a pas changé, donc les
   cumuler ne coûte rien. */
let SIM_LARGEUR=0, SIM_OBSERVATEUR=null, SIM_RETARD_LARGEUR=null;
function simVerifierLargeur(box,differe){
  if(!SIM.res||!simCalculable()||!box)return;
  if(Math.abs(box.clientWidth-SIM_LARGEUR)<24)return;
  if(SIM_RETARD_LARGEUR)clearTimeout(SIM_RETARD_LARGEUR);
  if(!differe){SIM_RETARD_LARGEUR=null;simRendre();return;}
  SIM_RETARD_LARGEUR=setTimeout(function(){
    SIM_RETARD_LARGEUR=null; simRendre();
  },120);
}
function simSurveillerLargeur(box){
  box.onpointerenter=function(){simVerifierLargeur(box,false);};
  if(SIM_OBSERVATEUR)return;
  if(typeof ResizeObserver==="function"){
    SIM_OBSERVATEUR=new ResizeObserver(function(){
      simVerifierLargeur(box,true);
    });
    SIM_OBSERVATEUR.observe(box);
  }
  if(typeof window!=="undefined"&&window.addEventListener)
    window.addEventListener("resize",function(){
      simVerifierLargeur(simEl("simSortie"),true);
    });
}

/* ==========================================================================
   LA PROGRESSION — CE QUI TOURNE, DEPUIS COMBIEN DE TEMPS, ET OU ÇA EN EST
   --------------------------------------------------------------------------
   CE QU'IL Y AVAIT, ET POURQUOI ÇA NE SUFFISAIT PAS. « Le solveur travaille… »,
   une fois, et plus rien. Sur un calcul de dix secondes — soixante mille nœuds,
   quatre couches — la page est identique à la seconde 1 et à la seconde 30 :
   rien ne distingue un solveur qui avance d'un solveur bloqué, et rien ne dit
   s'il faut attendre encore ou aller relancer le serveur.

   PAS DE FAUX POURCENTAGE. Le solveur ne rend rien avant d'avoir fini : une
   barre qui monterait de 0 à 90 % en devinant serait un mensonge, et le genre
   de mensonge qu'on croit. Ce qui est VRAI et qui suffit :

     · le TEMPS ÉCOULÉ, qui avance à chaque seconde — c'est lui qui prouve que
       ça tourne, et c'est lui qu'on compare à la fois précédente ;
     · la TAILLE du problème, qui dit pourquoi c'est long ;
     · les ÉTAPES en clair, pour savoir ce qui se passe ;
     · et, quand il y en a, la PROGRESSION RÉELLE : les lots d'une sélection
       éparse sont comptés un par un, et là la barre est déterminée.

   LE TERMINAL EN DIT PLUS, et le panneau le rappelle : `dc_solver` et
   `simulation_em` y écrivent une ligne par étape avec sa durée, donc c'est là
   qu'on va voir LAQUELLE coince. Un panneau ne peut pas remplacer ça — il n'a
   pas la main pendant que le serveur calcule.

   L'ANIMATION EST EN CSS, indéterminée : une bande qui glisse. Elle ne
   prétend rien mesurer, elle montre que quelque chose est en cours.
   ========================================================================== */
function simDuree(ms){
  const s=Math.max(0,Math.round(ms/1000));
  if(s<60)return s+" s";
  return Math.floor(s/60)+" min "+String(s%60).padStart(2,"0")+" s";
}

function simProgres(detail,faits,total){
  const ecoule=SIM.depuis?simDuree(Date.now()-SIM.depuis):"";
  const determine=(total>1&&faits>=0);
  const part=determine?Math.max(0,Math.min(100,100*faits/total)):0;
  let h='<div class="simProg">';
  h+='<div class="simProgBar'+(determine?"":" simProgInd")+'">'+
     '<i style="width:'+(determine?part:100)+'%"></i></div>';
  h+='<div class="simProgLigne"><span>'+
     (determine?("lot "+Math.min(faits+1,total)+" sur "+total)
               :"le solveur travaille")+"</span>"+
     (ecoule?"<span>"+esc(ecoule)+"</span>":"")+
     (SIM.taille?"<span>"+esc(SIM.taille)+"</span>":"")+
     "</div>";
  h+='<p class="simNote">· '+esc(detail)+"</p>";
  /* OÙ REGARDER QUAND C'EST LONG. Le terminal du serveur porte une ligne par
     étape, avec sa durée : c'est le seul endroit qui dise LAQUELLE coince. */
  h+='<p class="simNote">· Le terminal du serveur (<code>demarrer_WEB_CAO'+
     "</code>) écrit une ligne par étape, avec sa durée : c'est là "+
     "que se lit ce qui prend du temps.</p>";
  return h+"</div>";
}

/* LE COMPTEUR AVANCE TOUT SEUL. Sans lui, « 0 s » resterait affiché pendant
   trente secondes et ne prouverait rien. Un rendu par seconde ne coûte rien —
   la zone de sortie ne porte alors que la barre — et il s'arrête de lui-même
   dès que plus rien ne tourne, sans que personne ait à penser à l'éteindre. */
let SIM_TIC=null;
function simOccupeQuelconque(){
  return !!(SIM.occupe||SIM.occupeDC||SIM_RF.occupe||SIM_CARTE.occupe||SIM_OEIL.occupe||
            (typeof SIM_XT!=="undefined"&&SIM_XT&&
             (SIM_XT.occupe||(SIM_XT.carte&&SIM_XT.carte.occupe))));
}
function simProgresDemarrer(taille){
  SIM.depuis=Date.now();
  SIM.taille=taille||"";
  if(SIM_TIC)return;
  if(typeof setInterval!=="function")return;
  SIM_TIC=setInterval(function(){
    if(!simOccupeQuelconque()){
      clearInterval(SIM_TIC);
      SIM_TIC=null;
      return;
    }
    simRendre();
  },1000);
}
function simProgresFini(){
  /* Un AUTRE calcul tourne encore (DC lancé, puis l'audit) : son horloge
     continue, sinon son temps écoulé se figeait à la fin du premier. */
  if(simOccupeQuelconque()){simSortieReveler();return;}
  SIM.depuis=0; SIM.taille="";
  if(SIM_TIC){clearInterval(SIM_TIC);SIM_TIC=null;}
  simSortieReveler();
}
/* UN CALCUL VIENT DE FINIR : sa section de résultats reparaît si elle était
   fermée, se déplie si elle était repliée, et s'allume un instant — sans
   changer de place. Rien à faire quand la sortie vit dans ce panneau-ci, ni
   hors d'un espace de travail (banc d'essai, page seule). */
function simSortieReveler(){
  if(SIM_SORTIE_PNL&&typeof wsReveler==="function")wsReveler(SIM_SORTIE_PNL);
}

function simRendreVide(){
  const fam=simFamille();
  return '<p class="simEtat"><b>'+esc(fam.nom)+"</b> — "+esc(fam.quoi)+
    "<br><small>Aucune analyse de cette famille n'est encore écrite. Ce qui "+
    "existe est dans <b>SI</b>, à côté.<br>"+
    "Le jour où l'une arrive, elle se déclare dans <code>SIM_ANALYSES</code> "+
    "(<code>commun/simulation-em.js</code>) et l'onglet apparaît tout seul."+
    "</small></p>";
}

function simRendreImpedance(){
  if(SIM.occupe){
    /* LES LOTS SONT UNE PROGRESSION RÉELLE, et la barre est alors déterminée :
       chaque lot est un aller-retour, et on sait combien il en reste. */
    const msg="Une résolution de section par largeur et par couche, puis les paramètres S sur la bande.";
    const h=simProgres(msg,
      SIM.lots.length,SIM.lotsAttendus);
    /* Les lots déjà rendus restent affichés pendant que les suivants
       calculent : sur une ligne coupée en six, attendre six allers-retours
       devant un panneau vide n'apprend rien qu'une attente. */
    return h+simTableauLots()+(SIM.res?simFiche():"");
  }
  /* UNE ERREUR N'EMPORTE PAS LE TABLEAU DES LOTS : elle peut n'être que celle
     du lot qu'on vient de déplier, les autres restant justes. */
  if(SIM.err&&!SIM.res)
    return simTableauLots()+'<p class="simErr">'+esc(SIM.err)+"</p>";
  if(SIM.res)return simTableauLots()+simLotEntete()+simFiche();
  return '<p class="simEtat">Sélectionnez une piste, puis calculez.<br>'+
    "<small><b>Clic</b> : le tronçon cliqué seul. <b>Maj+clic</b> : la piste "+
    "entière. <b>Maj+clic à nouveau</b> : la piste sur toutes les couches.<br>"+
    "<b>Ctrl+clic</b> : ajouter un morceau à la sélection — chaque parcours "+
    "continu est alors calculé SÉPARÉMENT, ce qu'il faut pour vérifier une "+
    "ligne RF coupée par des composants.<br>"+
    "Le calcul a lieu sur le serveur (<code>demarrer_WEB_CAO</code>), pas "+
    "dans le navigateur.</small></p>";
}

/* ==========================================================================
   LES LOTS — PLUSIEURS MORCEAUX SÉLECTIONNÉS, UN RÉSULTAT CHACUN
   --------------------------------------------------------------------------
   LE CAS QUI L'A DEMANDÉ, ET IL EST ORDINAIRE EN RF. Une ligne 50 Ω coupée par
   trois condensateurs de liaison n'est pas UN net : c'est quatre nets bout à
   bout, séparés par des boîtiers. La question posée, elle, est unique — « fait-
   elle 50 Ω sur toute sa longueur ? » — et jusqu'ici il fallait la poser quatre
   fois, cliquer quatre fois, relire quatre fiches, et se souvenir des chiffres
   entre-temps. Le même besoin revient partout où le cuivre est coupé sans que
   la LIAISON le soit : un té de polarisation, un filtre, une résistance série,
   un pont de mesure.

   CE QU'UN LOT EST, ET CE QU'IL N'EST PAS. Un lot est un PARCOURS CONTINU : du
   cuivre qui se touche, sur un seul net. Deux morceaux qui ne se touchent pas
   font deux lots, et c'est le point : on ne peut pas les mettre en cascade —
   le produit de matrices ABCD suppose que la sortie de l'un soit l'entrée du
   suivant, et il y a un composant entre les deux, dont ce panneau ne sait rien.
   Les additionner rendrait un S₂₁ qui aurait l'air d'être celui de la ligne
   entière alors qu'il ignorerait les composants ; les séparer rend quatre
   résultats justes et laisse le jugement à qui sait ce que sont les boîtiers.

   POURQUOI `SIM.res` SURVIT. Tout ce qui affiche, peint et exporte lit
   `SIM.res` et `SIM.objets` depuis toujours. Plutôt que de les faire disparaître
   au profit d'une liste, le lot ACTIF s'y reflète (`simLotMirroir`) : la fiche
   complète, la courbe S, la section résolue, le .csv, le .s2p et les deux
   canevas continuent de fonctionner sans une ligne de changement, et la
   sélection d'un seul morceau — le geste de tous les jours — se comporte
   exactement comme avant. Ce qui s'ajoute est AU-DESSUS : un tableau de
   synthèse, une ligne par lot, et un clic pour déplier celui qu'on veut lire.

   LA CARTE, ELLE, MONTRE TOUT. Les couleurs de chaleur se peignent pour TOUS
   les lots (`simPourChaqueLot`), parce que la réponse à « est-ce 50 Ω partout »
   est un coup d'œil sur la carte, pas une lecture de tableau.
   ========================================================================== */

/* Un résultat porte sur UNE sélection : dès qu'elle bouge, tout part — les lots
   comme le reflet. Un seul endroit le fait, sinon un lot survit à la sélection
   qui l'a produit et la carte peint des couleurs qui ne sont plus à personne. */
function simOublierRes(){
  SIM.res=null; SIM.objets=[]; SIM.lots=[]; SIM.lotActif=0; SIM.lotsAttendus=0;
}

/* Les lots à peindre. Un résultat sans lot — il n'y en a plus, mais un banc
   d'essai peut poser `SIM.res` à la main — vaut un lot unique : le canevas n'a
   pas à connaître les deux cas. */
function simLotsPeints(){
  /* LA COHÉRENCE SE VÉRIFIE ICI, une fois pour tous ceux qui peignent : un lot
     dont le serveur n'a pas rendu autant de tronçons qu'on lui en a envoyé
     appareillerait des couleurs avec le cuivre du voisin. */
  const bon=l=>l&&l.res&&l.objets&&l.objets.length&&
               l.res.segments.length===l.objets.length;
  if(SIM.lots.length)return SIM.lots.filter(bon);
  const seul={res:SIM.res, objets:SIM.objets, rang:1};
  return bon(seul)?[seul]:[];
}
function simLotsMultiples(){return simLotsPeints().length>1;}
function simLotsSontPaireDiff(){
  const quoi=typeof simCarteQuoi==="function"?simCarteQuoi():"";
  const isDiff=quoi==="zdiff"||(typeof SIM!=="undefined"&&(SIM.analyse==="diff"||SIM.analyse==="zdiff"));
  if(!isDiff)return false;
  if(typeof SIM==="undefined"||!SIM.lots||SIM.lots.length<2)return false;
  const nets=new Set(SIM.lots.map(l=>l.net).filter(Boolean));
  if(nets.size<2)return false;
  for(const l of SIM.lots){
    const ch=typeof simChaleurRes==="function"?simChaleurRes(l.res):(l.res&&l.res.couplage&&l.res.couplage.chaleur);
    const vn=Array.isArray(ch)&&ch.find(it=>it&&it.z_diff_net);
    if(!vn||!nets.has(vn.z_diff_net))return false;
  }
  return true;
}

/* Peindre chaque lot à son tour. Le reflet est posé le temps de l'appel, puis
   remis en place : `simZSegment`, `simZActif` et tout ce que les canevas
   appellent lisent `SIM.res` — leur passer un lot en argument aurait demandé de
   les réécrire tous les deux, et de les tenir d'accord ensuite. */
function simPourChaqueLot(fn){
  const lots=simLotsPeints();
  const res0=SIM.res, obj0=SIM.objets, doc0=SIM.doc;
  try{
    /* LE DOCUMENT SUIT, ET IL LE FAUT : la carte des voisines lit sa géométrie
       dans `SIM.doc.voisinage`, et chaque lot a le sien. Sans ce reflet-là, le
       lot 3 peindrait ses couleurs sur le voisinage du lot 1. */
    for(const l of lots){
      SIM.res=l.res; SIM.objets=l.objets; SIM.doc=l.doc||doc0; fn(l);
    }
  }finally{SIM.res=res0; SIM.objets=obj0; SIM.doc=doc0;}
}

/* Le lot actif, reflété dans l'état que tout le reste lit. */
function simLotMirroir(i){
  const l=SIM.lots[i];
  if(!l)return false;
  SIM.lotActif=i;
  SIM.res=l.res; SIM.objets=l.objets; SIM.doc=l.doc;
  SIM.portee=l.portee||""; SIM.notes=l.notes||[];
  SIM.couture=l.couture||null; SIM.voisins=l.voisins||[];
  SIM.err=l.err||"";
  return true;
}
function simLotActiver(i){
  if(!simLotMirroir(i))return;
  simRendre(); simRepeindre();
}

/* CE QU'UN LOT VAUT, EN CHIFFRES COMPARABLES. On compte comme la fiche compte :
   en sections regroupées (`simGrouper`) et non en tronçons envoyés, sans quoi un
   arc — une vingtaine de cordes — pèserait vingt fois plus qu'une droite dans
   le décompte des sections hors tolérance. */
function simLotBilan(lot){
  if(!lot||!lot.res)return null;
  const L=lot.res.ligne||{};
  const gr=simGrouper(lot.res.segments||[]);
  const sortis=gr.filter(g=>g.seg.z0>0&&simZVerdict(g.seg.z0)!==0);
  return {longueur:L.longueur||0, z0min:L.z0_min||0, z0max:L.z0_max||0,
          z0moy:L.z0_moyen||0, sections:gr.length,
          dehors:sortis.length,
          mmDehors:sortis.reduce((a,g)=>a+g.longueur,0),
          couches:[...new Set(gr.map(g=>g.couche))]};
}

/* LE TABLEAU DE SYNTHÈSE, et c'est lui la réponse à la question posée. Une
   ligne par lot, le pire écart en évidence, et un clic pour déplier la fiche
   complète de celui qu'on veut regarder de près.

   LE VERDICT D'ENSEMBLE EST EN TÊTE parce que c'est ce qu'on est venu chercher :
   « les quatre morceaux sont dans la tolérance » se lit sans parcourir le
   tableau. Il ne dit rien de la continuité électrique entre les lots — elle
   passe par des composants, dont ce panneau ne sait rien — et le note. */
function simTableauLots(){
  const lots=SIM.lots;
  if(lots.length<2)return "";
  const bons=lots.filter(l=>{const b=simLotBilan(l);return b&&!b.dehors;}).length;
  const rates=lots.filter(l=>!l.res).length;
  let h='<div class="simLots">';
  h+='<p class="simVerdict '+((bons===lots.length&&!rates)?"dedans":"dehors")+
     '">'+lots.length+" morceaux sélectionnés"+
     (rates?", "+rates+" non calculé"+(rates>1?"s":""):"")+
     " — "+((bons===lots.length&&!rates)
        ? "tous dans la tolérance"
        : bons+" sur "+lots.length+" dans la tolérance")+
     " <span>cible "+simNb(SIM.saisie.cible,1)+" Ω ± "+
     simNb(simZTolAbs(),1)+" Ω</span></p>";
  h+='<table class="simTab simTabLots"><tr><th>Lot</th><th>Portée</th>'+
     "<th>l (mm)</th><th>Z₀ min–max</th><th>Moyenne</th><th>Hors tol.</th></tr>";
  lots.forEach(function(l,i){
    const b=simLotBilan(l);
    const actif=(i===SIM.lotActif);
    h+='<tr class="simLotL'+(actif?" on":"")+'" data-simlot="'+i+'" '+
       'title="'+esc("Voir la fiche complète de ce lot")+'">';
    h+='<td><i class="simPuce" style="background:'+
       (b?simZCouleur(b.z0max&&simZVerdict(b.z0max)!==0?b.z0max:b.z0moy)
          :"rgba(139,145,156,1)")+'"></i>'+(i+1)+"</td>";
    h+="<td>"+esc(l.titre||l.portee||l.net||"—")+"</td>";
    if(!b){
      h+='<td colspan="4" class="simLotErr">'+
         esc(l.err||"non calculé")+"</td></tr>";
      return;
    }
    h+="<td>"+simNb(b.longueur,2)+"</td>"+
       "<td>"+simNb(b.z0min,1)+" – "+simNb(b.z0max,1)+"</td>"+
       "<td>"+simNb(b.z0moy,1)+"</td>"+
       '<td class="'+(b.dehors?"z0haut":"z0ok")+'">'+
       (b.dehors?b.dehors+" sect., "+simNb(b.mmDehors,2)+" mm":"—")+
       "</td></tr>";
  });
  h+="</table>";
  /* CE QUE LE PANNEAU NE PEUT PAS DIRE, et il vaut mieux qu'il le dise. Entre
     deux lots il y a du cuivre qui n'est pas là — un condensateur, une
     résistance, un connecteur. Leur effet sur la ligne n'est pas dans ces
     chiffres, et aucune addition des lots ne le ferait apparaître. */
  h+='<p class="simNote">· Chaque lot est un parcours continu, calculé seul : '+
     "les paramètres S ci-dessous sont ceux du lot déplié. Ce qui relie deux "+
     "lots — un condensateur de liaison, une résistance série, un connecteur — "+
     "n'est pas dans le modèle : la mise en cascade s'arrête au bord du cuivre."+
     "</p>";
  h+="</div>";
  return h;
}

/* De quel lot la fiche qui suit parle. Sans cette ligne, un tableau de six
   lots suivi d'une fiche ne dit pas laquelle des six on lit. */
function simLotEntete(){
  if(SIM.lots.length<2)return "";
  const l=SIM.lots[SIM.lotActif];
  return '<p class="simLotTitre">Lot '+(SIM.lotActif+1)+" sur "+
    SIM.lots.length+" — "+esc(l.titre||l.portee||l.net||"")+
    " <small>cliquez une ligne du tableau pour en déplier un autre</small></p>";
}

function simBrancherLots(){
  const box=simEl("simSortie");
  if(!box||SIM.lots.length<2)return;
  box.querySelectorAll("[data-simlot]").forEach(function(tr){
    tr.onclick=function(){
      const i=+tr.getAttribute("data-simlot");
      if(i>=0&&i<SIM.lots.length)simLotActiver(i);
    };
  });
}

/* ==========================================================================
   Lancer
   ========================================================================== */
/* Ce que tout document envoyé porte, quel que soit l'outil et quel que soit le
   lot. Un seul endroit le pose : le .json exporté et ce qui part au serveur
   doivent être le même document. */
function simDocFinir(doc){
  doc.format=SIM_FORMAT;
  doc.moteur="2d";
  /* L'HYPOTHÈSE PART AVEC LE PROBLÈME. Le serveur ne s'en sert pas — les écarts
     sont déjà mesurés — mais le résultat, le .csv et l'entête Touchstone doivent
     dire ce qui a été tenu pour de la masse. Un chiffre sans son hypothèse
     n'est pas vérifiable. */
  doc.reference_nets=simRefListe();
  /* LA PAIRE CHOISIE À LA MAIN VOYAGE COMME UNE PAIRE DÉCLARÉE. C'est le même
     champ que celui où l'éditeur met les siennes, et le serveur ne les
     distingue pas : `_paire_nommee` accepte la première qui correspond. Elle
     passe en TÊTE pour que ce soit elle qui gagne si l'outil en déclarait déjà
     une autre avec le même net — un choix explicite prime sur une convention.

     ELLE PART SOUS TOUS LES ONGLETS, et pas seulement sous « Z différentielle » :
     le document envoyé doit être le même que celui qu'exporte le bouton .json,
     et le crosstalk écarte de ses victimes l'autre moitié d'une paire. */
  const nDiff=String(SIM.saisie.diffPiste2||SIM.saisie.paireN||"");
  const nDiff1=String(SIM.saisie.diffPiste1||doc.net||"");
  if(nDiff&&nDiff1&&nDiff!==nDiff1){
    if(!doc.net)doc.net=nDiff1;
    doc.paires=[[nDiff1,nDiff]].concat(doc.paires||[]);
  } else if(nDiff&&doc.net&&nDiff!==doc.net)
    doc.paires=[[doc.net,nDiff]].concat(doc.paires||[]);
  if(SIM.saisie&&SIM.saisie.cibleDiff>0)
    doc.cible_diff=SIM.saisie.cibleDiff;
  return doc;
}

function simProbleme(){
  if(!SIM_ED||typeof SIM_ED.probleme!=="function"){
    SIM.err="Cet outil ne sait pas décrire de problème.";
    return null;
  }
  const p=SIM_ED.probleme(simSaisie());
  if(!p||p.erreur){
    SIM.err=((p&&p.erreur)||"Rien à calculer.")+
            ((p&&p.conseil)?"\n"+p.conseil:"");
    return null;
  }
  simDocFinir(p.doc);
  SIM.doc=p.doc;
  SIM.portee=p.portee||"";
  SIM.notes=p.notes||[];
  SIM.couture=p.couture||null;
  SIM.voisins=p.voisins||[];
  SIM.err="";
  return p;
}

/* LES PROBLÈMES À ENVOYER, un par lot.

   L'OUTIL DÉCIDE DU DÉCOUPAGE, PAS LE PANNEAU : lui seul sait ce qui se touche
   sur sa carte. S'il ne sait pas découper — `problemes` absent —, on retombe
   sur `probleme` et il y a un lot, ce qui est le comportement d'avant. */
function simProblemes(){
  /* L'ŒIL EN DIFFÉRENTIEL PREND LE MÊME CHEMIN QUE « Z différentielle » :
     les deux pistes de la paire, l'une en ligne, l'autre en voisinage. */
  const enDiff=SIM.analyse==="diff"||(SIM.analyse==="oeil"&&simOeilMode()==="diff");
  if(enDiff&&SIM_ED&&typeof SIM_ED.problemeDiff==="function"){
    const p1=SIM.saisie&&SIM.saisie.diffPiste1;
    const p2=SIM.saisie&&SIM.saisie.diffPiste2;
    if(p1&&p2&&String(p1).trim().toLowerCase()===String(p2).trim().toLowerCase()){
      const part=simDiffPartenaireNom(p1);
      SIM.err="Piste 1 et Piste 2 ont le même net (« "+p1+" »).\n"+
              "Une paire différentielle nécessite deux pistes distinctes."+
              (part?" Partenaire suggéré : « "+part+" ».":"");
      return null;
    }
    const sels=(typeof SIM_ED.netsSelectionnes==="function")?SIM_ED.netsSelectionnes():[];
    if((p1&&p2)||(sels&&sels.length>=2)){
      const r=SIM_ED.problemeDiff(p1,p2,simSaisie());
      if(!r||r.erreur){
        SIM.err=((r&&r.erreur)||"Rien à calculer.")+
                ((r&&r.conseil)?"\n"+r.conseil:"");
        return null;
      }
      /* LES DEUX NOMS SONT LUS AVANT `simDocFinir`, qui peut empiler d'autres
         paires devant celle de l'outil. */
      const n1=String((r.doc&&r.doc.net)||p1||"");
      const n2=String(((r.doc&&r.doc.paires&&r.doc.paires[0])||[])[1]||p2||"");
      simDocFinir(r.doc);
      SIM.err="";
      /* LA PISTE 2 EST CALCULÉE AUSSI, POUR ELLE-MÊME. Le problème de l'outil
         met la Piste 1 en ligne et la Piste 2 en VOISINAGE : le serveur rend
         donc la Z₀ de la seule Piste 1, et la Piste 2 n'y est qu'un cuivre qui
         longe. Or la question « laquelle des deux pistes sort ? » demande la
         Z₀ des DEUX — une paire à 100 Ω dont une moitié s'est rétrécie a une
         Z_diff qui dérive, et seule la comparaison des deux Z₀ dit laquelle.
         Le même problème, rôles échangés, le rend ; il se range en second
         lot, marqué `inverse`, et c'est le premier qui reste la fiche. Voir
         « LE PROFIL LE LONG DU PARCOURS ». */
      const lots=[r];
      if(n1&&n2&&n1!==n2){
        const r2=SIM_ED.problemeDiff(n2,n1,simSaisie());
        if(r2&&!r2.erreur&&r2.doc&&r2.objets&&r2.objets.length){
          simDocFinir(r2.doc);
          r2.inverse=true;
          lots.push(r2);
        }
      }
      return lots;
    }
  }
  if(SIM_ED&&typeof SIM_ED.problemes==="function"){
    const r=SIM_ED.problemes(simSaisie());
    if(!r||r.erreur){
      SIM.err=((r&&r.erreur)||"Rien à calculer.")+
              ((r&&r.conseil)?"\n"+r.conseil:"");
      return null;
    }
    const lots=(r.lots||[]).filter(p=>p&&p.doc&&p.objets&&p.objets.length);
    if(!lots.length){
      SIM.err="La sélection ne porte aucun tronçon exploitable.";
      return null;
    }
    lots.forEach(p=>simDocFinir(p.doc));
    SIM.err="";
    return lots;
  }
  const p=simProbleme();
  return p?[p]:null;
}

async function simGo(){
  if(SIM.occupe||!simCalculable())return;
  /* Le résultat précédent s'efface AVANT le calcul : garder à l'écran, et sur
     la carte, la couleur d'une autre sélection est le meilleur moyen de lire
     un chiffre pour un autre. */
  simOublierRes(); SIM.err="";
  const P=simProblemes();
  if(!P){simRendre();simRepeindre();return;}
  const gen=SIM_GEN; let perime=false;
  SIM.occupe=true; SIM.lotsAttendus=P.length;
  simProgresDemarrer(P.length>1?(P.length+" morceau(x)"):"");
  simRendre(); simRepeindre();
  try{
    /* UN LOT À LA FOIS, ET LE PANNEAU SUIT. Quatre morceaux sont quatre
       résolutions de section : les envoyer en parallèle mettrait quatre fois le
       solveur sur la même machine et ne rendrait rien plus tôt. On affiche donc
       chaque lot dès qu'il arrive — le premier se lit pendant que le dernier
       calcule. */
    for(let i=0;i<P.length;i++){
      const p=P[i];
      const lot={rang:i+1, cle:p.cle||("lot"+(i+1)), titre:p.titre||"",
                 net:(p.doc&&p.doc.net)||"", doc:p.doc, objets:p.objets,
                 portee:p.portee||"", notes:p.notes||[],
                 couture:p.couture||null, voisins:p.voisins||[],
                 inverse:!!p.inverse, res:null, err:""};
      SIM.lots.push(lot);
      try{
        const res=await simLancer(p.doc);
        if(res.segments.length!==p.objets.length)
          throw new Error("Le serveur a rendu "+res.segments.length+
                          " tronçon(s) pour "+p.objets.length+" envoyé(s).");
        /* Le nom de couche est connu de l'outil, pas du serveur : on le recopie
           ici pour que le tableau le nomme au lieu d'un indice. */
        res.segments.forEach((s,j)=>{s.nom_couche=p.objets[j].couche||"";});
        /* ET LES LONGEMENTS EN PROFITENT. Ils portent un indice de couche, pas
           un nom — le serveur n'en connaît pas —, et les deux fiches de
           couplage écriraient « couche 4 » là où le tableau des tronçons écrit
           « In2 ». Le dictionnaire vient des tronçons qu'on vient de nommer :
           un longement est toujours sur la couche d'un tronçon sélectionné. */
        const nomsCouche={};
        res.segments.forEach(s=>{if(s.nom_couche)nomsCouche[s.couche]=s.nom_couche;});
        for(const f of ((res.couplage&&res.couplage.paires)||[]))
          f.nom_couche=nomsCouche[f.couche]||"";
        lot.res=res;
      }catch(e){
        /* UN LOT QUI ÉCHOUE N'EMPORTE PAS LES AUTRES, et c'est tout l'intérêt
           de les séparer : un morceau posé sur une couche sans plan de référence
           n'a pas d'impédance, les trois autres en ont une. L'erreur reste
           attachée à SA ligne du tableau. */
        lot.err=e.message||String(e);
      }
      if(gen!==SIM_GEN){perime=true;return;}   // sélection changée pendant le calcul
      /* Le premier lot calculable devient le lot actif : la fiche s'ouvre sur
         quelque chose plutôt que sur une erreur, même si le lot 1 a échoué. */
      const bon=SIM.lots.findIndex(l=>l.res);
      simLotMirroir(bon>=0?bon:0);
      simRendre(); simRepeindre();
    }
    const calcules=SIM.lots.filter(l=>l.res);
    if(!calcules.length)
      throw new Error(SIM.lots.map(l=>l.err).filter(Boolean)[0]||
                      "Aucun lot n'a été calculé.");
    if(SIM_ED.astuce){
      /* UNE PAIRE N'EST PAS DEUX LOTS À COMPARER : son second lot est la même
         paire vue de l'autre piste. */
      if(calcules.length>1&&SIM.analyse!=="diff"){
        const z=calcules.map(simLotBilan);
        SIM_ED.astuce("Simulation : "+calcules.length+" lots, Z₀ "+
          simNb(Math.min(...z.map(b=>b.z0min)),1)+"–"+
          simNb(Math.max(...z.map(b=>b.z0max)),1)+" Ω, "+
          z.filter(b=>!b.dehors).length+" dans la tolérance.");
      }else{
        const res=calcules[0].res;
        SIM_ED.astuce("Simulation : "+res.ligne.troncons+" tronçon(s), Z₀ "+
                      simNb(res.ligne.z0_min,1)+"–"+simNb(res.ligne.z0_max,1)+
                      " Ω à "+simFreq(res.f_centre)+".");
      }
    }
  }catch(e){
    SIM.err=e.message||String(e);
    SIM.res=null; SIM.objets=[]; SIM.lots=[];
  }finally{
    SIM.occupe=false; SIM.lotsAttendus=0; simProgresFini();
    simRendre(); simRepeindre();
    if(perime)simApresPerime();
  }
}

function simRepeindre(){
  if(SIM_ED&&SIM_ED.redessiner)SIM_ED.redessiner();
}

/* ==========================================================================
   Enregistrer les trois sorties
   ========================================================================== */
function simExportCsv(){
  if(!SIM.res){SIM.err="Rien à enregistrer : calculez d'abord.";simRendre();return;}
  const n=v=>String(v).replace(".",",");
  const c=SIM.saisie.cible;
  const verdict=z=>z>0?(simZVerdict(z)>0?"trop eleve"
                       :(simZVerdict(z)<0?"trop faible":"dans la tolerance"))
                     :"non calculable";
  /* TOUS LES LOTS DANS LE MÊME FICHIER, et une colonne pour dire lequel. C'est
     la raison d'être du tableau : une ligne RF coupée par trois condensateurs
     se contrôle d'un coup d'œil sur une seule feuille, pas en rapprochant
     quatre fichiers dont rien ne dit qu'ils viennent du même calcul. Chaque lot
     garde son propre bloc de synthèse en dessous de ses tronçons — sa portée,
     sa couture, ses notes —, parce que ce sont ses chiffres et pas ceux du
     voisin. */
  const lots=SIM.lots.length
    ? SIM.lots.filter(l=>l.res)
    : [{rang:1, res:SIM.res, portee:SIM.portee, notes:SIM.notes,
        couture:SIM.couture, voisins:SIM.voisins}];
  const multi=lots.length>1;
  const pre=multi?"lot;":"";
  /* `z0_statique` accompagne `z0` : la différence entre les deux est ce que la
     dispersion a ajouté, et c'est la part la moins sûre du chiffre. Un dossier
     de fabrication qui reprend l'un doit pouvoir retrouver l'autre. */
  /* L'écart de masse tient TROIS colonnes et non une : le côté gauche, le côté
     droit, et le nombre de côtés qui portent de la masse. Une seule colonne ne
     pouvait pas distinguer une coplanaire serrée des deux côtés d'une piste qui
     longe une découpe — et ce sont plusieurs ohms d'écart. */
  /* LA SECTION RÉSOLUE TIENT SES PROPRES COLONNES. Un `.csv` se détache de la
     page où il a été produit : sans la hauteur au plan, la permittivité et le
     plan de référence, il ne reste qu'une impédance dont on ne peut plus
     vérifier sur quoi elle a été obtenue — et c'est là que se trouve la cause
     neuf fois sur dix quand elle ne tombe pas sur la carte réelle. */
  const l=[pre+"troncon;couche;longueur_mm;largeur_mm;topologie;"+
           "ecart_masse_gauche_mm;ecart_masse_droite_mm;cotes_avec_masse;"+
           "plan_reference;h_mm;er;tan_delta;cuivre_mm;couverture_mm;"+
           "z0_ohm;z0_statique_ohm;ecart_ohm;eps_eff;retard_ps;pertes_db;verdict"];
  const rang=lot=>multi?(lot.rang+";"):"";
  for(const lot of lots){
    lot.res.segments.forEach((s,i)=>{
      l.push(rang(lot)+[i+1, s.nom_couche||s.couche, n(s.longueur),
              n(s.largeur),
              simTopo(s).replace(/[éè]/g,"e"),
              s.coplanaire?n(s.ecart_g||0):"",
              s.coplanaire?n(s.ecart_d||0):"",
              s.coplanaire?(s.cotes==null?"":s.cotes):"",
              String(s.plan_haut||s.plan_bas||"").replace(/[;\r\n]+/g," "),
              s.h!=null?n(s.h):"",
              s.er!=null?n(s.er):"",
              s.tan_delta!=null?n(s.tan_delta):"",
              s.cuivre!=null?n(s.cuivre):"",
              s.couverture!=null?n(s.couverture):"",
              s.z0>0?n(Math.round(s.z0*10)/10):"",
              s.z0_statique>0?n(Math.round(s.z0_statique*10)/10):"",
              s.z0>0?n(Math.round((s.z0-c)*10)/10):"",
              s.eps_eff?n(s.eps_eff):"",
              s.retard?n(Math.round(s.retard*1e13)/10):"",
              s.pertes_db!=null?n(s.pertes_db):"",
              verdict(s.z0)].join(";"));
    });
  }
  l.push("");
  l.push("cible_ohm;"+n(c)+";tolerance_pct;"+n(SIM.saisie.tolPct)+
         ";tolerance_ohm;"+n(Math.round(simZTolAbs()*10)/10));
  for(const lot of lots){
    const L=lot.res.ligne;
    if(multi)l.push("");
    if(multi)l.push("lot;"+lot.rang+";sections_hors_tolerance;"+
                    (simLotBilan(lot)||{}).dehors);
    l.push((multi?"lot;"+lot.rang+";":"")+
           "frequence_hz;"+n(lot.res.f_centre)+";z0_moyen_ohm;"+n(L.z0_moyen)+
           ";longueur_mm;"+n(L.longueur)+";pertes_db;"+n(L.pertes_db)+
           ";impedance_reference_ohm;"+
           n(lot.res.impedance_reference||SIM.saisie.z0)+
           ";impedance_port2_ohm;"+n(lot.res.impedance_port2||lot.res.impedance_reference||SIM.saisie.z0));
    l.push((multi?"lot;"+lot.rang+";":"")+"portee;"+(lot.portee||""));
    /* SOUS QUELLE HYPOTHÈSE. Le calcul coplanaire dépend entièrement de ce qui a
       été tenu pour de la masse : deux jeux de nets donnent deux impédances sur
       le même cuivre. Sans cette ligne, le tableau n'est pas reproductible. */
    const refs=(lot.res.reference_nets||simRefListe());
    l.push((multi?"lot;"+lot.rang+";":"")+
           "masse_de_reference;"+(refs.length?refs.join(" "):"non declaree"));
    if(lot.couture)
      l.push((multi?"lot;"+lot.rang+";":"")+
             "couture_vias;"+lot.couture.n+";espacement_max_mm;"+
             n(Math.round(lot.couture.ecartMax*100)/100)+";couloir_mm;"+
             n(lot.couture.couloir));
    for(const v of (lot.voisins||[]))
      l.push((multi?"lot;"+lot.rang+";":"")+
             "cuivre_voisin_hors_masse;"+String(v.net).replace(/[;\r\n]+/g," ")+
             ";ecart_mm;"+n(v.ecart)+";longueur_mm;"+n(v.longueur));
    /* Les réserves partent AVEC les chiffres. Un .csv se détache de la page où
       il a été produit : sans elles, il ne reste qu'un tableau qui a l'air sûr.
       LES NOTES DE L'OUTIL AUSSI, et elles manquaient : « les vias ne sont pas
       modélisés », « l'épaisseur de diélectrique est supposée » ne partaient
       qu'avec le panneau, et le .csv avait donc l'air plus sûr que la page. */
    for(const a of (lot.notes||[]))
      l.push((multi?"lot;"+lot.rang+";":"")+
             "note;"+String(a).replace(/[;\r\n]+/g," "));
    for(const a of (lot.res.avertissements||[]))
      l.push((multi?"lot;"+lot.rang+";":"")+
             "avertissement;"+String(a).replace(/[;\r\n]+/g," "));
  }
  /* Le BOM UTF-8 : sans lui, Excel lit les accents de travers. */
  /* LE NOM DU FICHIER NE PORTE PAS DE NUMÉRO DE LOT ICI : il les contient
     tous. `simNomFichier` en ajoute un pour le .s2p et le .json, qui sont
     par nature ceux d'un seul lot. */
  const nom=multi
    ? simNomFichier("-impedance.csv").replace("-lot"+(SIM.lotActif+1),
                                              "-"+lots.length+"lots")
    : simNomFichier("-impedance.csv");
  simTelecharger("﻿"+l.join("\r\n")+"\r\n",
                 nom, "text/csv;charset=utf-8");
}
function simExportS2p(){
  if(!SIM.res||!SIM.res.touchstone){
    /* DEUX SILENCES QUI NE SE RESSEMBLENT PAS. « Calculez d'abord » devant un
       calcul déjà fait envoie chercher un bouton qu'on vient d'appuyer : le
       .s2p manque parce que la cascade a été refusée, et c'est cette
       phrase-là qu'il faut rendre. */
    SIM.err=(SIM.res&&SIM.res.cascade_refusee)
      ? "Pas de .s2p : "+SIM.res.cascade_refusee
      : "Rien à enregistrer : calculez d'abord.";
    simRendre();return;
  }
  simTelecharger(SIM.res.touchstone,simNomFichier(".s2p"),"text/plain");
}
function simExportJson(){
  /* CE QUI EST PARTI, ET NON CE QUI PARTIRAIT. Avec des lots, le document est
     celui du lot déplié : c'est exactement ce que le serveur a reçu pour rendre
     la fiche qu'on regarde, et le nom du fichier porte son numéro. Redécrire le
     problème ici aurait rendu un document unique couvrant TOUTE la sélection,
     que le serveur aurait vu rompu et refusé de cascader — un fichier qui ne
     correspond à aucun résultat affiché. */
  const doc=(SIM.lots.length&&SIM.doc)?SIM.doc:(simProbleme()||{}).doc;
  if(!doc){simRendre();return;}
  simTelecharger(JSON.stringify(doc,null,1),simNomFichier("-sim.json"),
                 "application/json");
}

/* ==========================================================================
   Branchement
   Appelé une fois par l'outil, quand le DOM est là. `conteneur` est l'élément
   qui reçoit le corps du panneau — chaque outil le déclare dans son HTML.
   ========================================================================== */
/* LA SORTIE PEUT VIVRE AILLEURS. `options.sortie` est l'élément (ou son id) qui
   reçoit la zone de résultats, dans une section à part que l'on place, agrandit
   ou met en plein écran comme les autres ; `options.panneau` est l'identifiant
   de cette section pour l'espace de travail, qui la fait reparaître à la fin
   d'un calcul. Sans options, tout reste dans un seul panneau, comme avant.
   Rien d'autre ne change : chaque analyse écrit dans `#simSortie` où qu'il
   soit, et le tracé suit la largeur de la section qui le porte. */
let SIM_SORTIE_PNL=null;
function simInit(adaptateur,conteneur,options){
  SIM_ED=adaptateur;
  const box=(typeof conteneur==="string")?simEl(conteneur):conteneur;
  if(!box||!SIM_ED)return false;
  const o=options||{};
  const sortie=(typeof o.sortie==="string")?simEl(o.sortie):(o.sortie||null);

  box.innerHTML=simCorps(!!sortie);
  if(sortie)sortie.innerHTML='<div class="scroll" id="simSortie"></div>';
  SIM_SORTIE_PNL=sortie?(o.panneau||null):null;
  SIM.ouvert=true;
  simPoser();
  return true;
}

/* Le branchement de l'analyse d'impédance. Il est refait à chaque fois que ses
   commandes sont reposées — changer d'onglet et revenir remplace le DOM, et
   des gestionnaires accrochés à des éléments disparus ne servent personne.
   Les valeurs, elles, vivent dans `SIM.saisie` : elles survivent au va-et-vient
   entre les onglets, ce qui est bien le moindre. */
function simBrancherImpedance(){
  simSaisieEcrire();
  simRefEcrire();
  const pose=(id,quoi,fn)=>{const e=simEl(id);if(e)e[quoi]=fn;};
  pose("simGo","onclick",simGo);
  pose("simCsv","onclick",simExportCsv);
  pose("simS2p","onclick",simExportS2p);
  pose("simJson","onclick",simExportJson);
  const auto=simEl("simAuto");
  if(auto){auto.checked=SIM.suivre;
           auto.onchange=function(){SIM.suivre=this.checked;};}

  /* La cible et la tolérance ne demandent PAS de recalcul : elles ne changent
     pas l'impédance, seulement la bande dans laquelle on la juge. La carte se
     repeint donc au fil de la frappe, sans toucher au serveur. */
  for(const id of ["simZCible","simZTol"])
    pose(id,"oninput",function(){
      simSaisie(); simZTolEcrire(); simRendre(); simRepeindre();
    });
  /* La fréquence et la bande, elles, changent le calcul : le résultat affiché
     ne leur correspond plus, et le dire vaut mieux que de laisser croire. */
  for(const id of ["simFc","simF1","simF2","simN","simZ0","simZ02"])
    pose(id,"oninput",function(){
      simSaisie();
      if(id==="simFc")simAjusterBandePourFc();
      simFAvertEcrire();
      if(SIM.res&&!SIM.occupe){
        simOublierRes();
        SIM.err="La fréquence a changé : relancez le calcul.";
        simRendre(); simRepeindre();
      }
    });
  /* L'UNITÉ GARDE LE NOMBRE ÉCRIT : la fréquence change, et
     `simUniteChanger` rejoue la saisie du champ ci-dessus, qui efface le
     résultat. */
  pose("simFUnite","onchange",function(){simUniteChanger(this.value,"fc");});
  pose("simFUniteBande1","onchange",
       function(){simUniteChanger(this.value,"bande1");});
  pose("simFUniteBande2","onchange",
       function(){simUniteChanger(this.value,"bande2");});
}

/* La sélection a bougé — ou la carte. L'outil appelle, le panneau suit.

   `garderCarte` évite la boucle : l'outil appelle souvent depuis son propre
   rafraîchissement de panneaux, lui-même suivi d'un redessin. Vrai, on ne
   redemande pas de dessin — celui qui suit lira l'état de toute façon. */
let SIM_MINUTEUR=null;
/* Génération de la sélection : chaque rafraîchissement l'avance. Un calcul
   la note avant d'attendre le serveur et jette sa réponse si elle a changé —
   sinon la réponse de l'ancienne sélection, arrivée après l'oubli, se posait
   sur la nouvelle (Z₀ d'un net affiché pour un autre). */
let SIM_GEN=0;
/* Révision de la carte que rend l'outil (compteur de modifications de
   l'éditeur, modèle chargé de la visionneuse) ; undefined s'il n'en dit rien. */
function simRevision(){
  return (SIM_ED&&typeof SIM_ED.revision==="function")?SIM_ED.revision():undefined;
}
/* Les résultats qui ne dépendent pas de la sélection (chute DC, RF, diaphonie
   de toute la carte, vérification) portent la révision de la carte calculée.
   Carte modifiée ou autre carte ouverte : ils partent, avec un mot, au lieu
   de peindre l'ancienne carte de tension sur le cuivre déplacé. */
/* Ceux qui portent sur une sélection aussi : ils restaient à l'écran quand on
   modifiait la carte depuis un autre onglet. Aucun ne peut être rendu sans
   passer par `simRendre`, qui les date de la carte affichée. */
const SIM_DATES=new WeakMap();
const SIM_DATABLES=[
  {res:()=>SIM.res, oublier:m=>{simOublierRes();SIM.err=m;}},
  {res:()=>SIM_XT.res, oublier:m=>{simXtOublier();SIM_XT.err=m;}},
  {res:()=>SIM_OEIL.res, oublier:m=>{simOeilOublier();SIM_OEIL.err=m;}},
  {res:()=>SIM_BUS.result, oublier:m=>{SIM_BUS.result=null;SIM_BUS.erreur=m;}},
  /* la révision posée par simCalculerPDN ; rouvrir l'onglet PDN recalcule et efface le mot */
  {res:()=>SIM_PDN.result, rev:()=>SIM_PDN.rev, oublier:m=>{SIM_PDN.result=null;SIM_PDN.erreur=m;}}
];
function simDaterResultats(){
  const rev=simRevision();
  for(const d of SIM_DATABLES){
    const r=d.res();
    if(r&&!SIM_DATES.has(r))SIM_DATES.set(r,(d.rev&&d.rev())??rev);
  }
}
/* Rend vrai si quelque chose est parti : la fiche ouverte est alors à réécrire. */
function simOublierPerimes(){
  const rev=simRevision();
  if(rev===undefined)return false;
  let parti=false;
  const dire="La carte a changé depuis le calcul : relancez-le.";
  for(const d of SIM_DATABLES){
    const r=d.res();
    if(r&&SIM_DATES.has(r)&&SIM_DATES.get(r)!==rev){d.oublier(dire);parti=true;}
  }
  if(SIM.resDC&&SIM.dcRev!==rev){simDCOublier();SIM.erreurDC=dire;parti=true;}
  if(SIM_RF.res&&SIM_RF.rev!==rev){SIM_RF.res=null;SIM_RF.err=dire;parti=true;}
  if(SIM_XT.carte.res&&SIM_XT.carte.rev!==rev){SIM_XT.carte.res=null;SIM_XT.carte.err=dire;parti=true;}
  if(SIM_CARTE.res&&SIM_CARTE.rev!==rev){SIM_CARTE.res=null;SIM_CARTE.err=dire;parti=true;}
  return parti;
}
/* Fin d'un calcul dont la sélection a changé en route : en mode « suivre »,
   on relance pour la nouvelle (le relancement avait été sauté, calcul en cours). */
function simApresPerime(){
  if(SIM.suivre)simRafraichir(true);
}
function simRafraichir(garderCarte){
  /* Une famille sans analyse n'a rien à rafraîchir, et surtout rien à relancer
     en mode « suivre » : le panneau ne doit pas parler au serveur pendant qu'on
     regarde un onglet qui ne calcule pas. */
  if(!SIM.ouvert)return;
  SIM_GEN++;
  const perime=simOublierPerimes();
  if(!simCalculable())return;
  /* Un résultat porte sur UNE sélection. Dès qu'elle change, il ne vaut plus
     rien : on l'efface, plutôt que de peindre l'impédance d'une piste sur une
     autre. */
  /* CHAQUE ANALYSE OUBLIE LE SIEN, ET RELANCE LE SIEN. Les quatre analyses de
     section partagent `SIM.res` ; « Crosstalk » a son propre état, sa propre
     route et son propre bouton. Sans ces deux crochets, changer de sélection
     sous l'onglet Crosstalk laissait sa carte à l'écran — donc le couplage
     d'une piste peint sous le nom d'une autre, exactement ce que l'oubli
     ci-dessus existe pour empêcher — et relançait par-dessus un calcul
     d'impédance dont personne n'avait besoin. */
  const a=simAnalyse();
  const avait=a.oublier?a.oublier():(function(){
    const eu=!!SIM.res||SIM.lots.length>0;
    simOublierRes();
    return eu;
  })();
  if(avait&&!perime)SIM.err="";
  if(avait||perime)simRendre();
  if(SIM.analyse==="diff"||(SIM.analyse==="oeil"&&simOeilMode()==="diff")){
    simDiffSuivreSelection();
  }
  if(SIM.analyse==="bus"){
    simBusSuivreSelection();
    simBusRendreNetsBar();
  }
  if(SIM.analyse==="pdn"){
    if(SIM_ED&&typeof SIM_ED.netsSelectionnes==="function"){
      const sels=SIM_ED.netsSelectionnes();
      if(sels&&sels.length){
        const nomSel=sels[0];
        const isGnd=/^(gnd|0v|vss|ground|earth|mass|masse|[adp]?gnd.*)$/i.test(String(nomSel).trim());
        /* COMME LE RESTE : sans « suivre », cliquer sur une piste pour lire
           sa longueur ne bascule pas le rail étudié sur un net de signal. */
        if(SIM.suivre&&!isGnd&&nomSel!==SIM_PDN.rail){
          SIM_PDN.rail=nomSel;
          simPDNActualiserComposants(true);
          simCalculerPDN();
          const selRail=simEl("simPDNRail");
          if(selRail){
            let exists=false;
            for(let i=0;i<selRail.options.length;i++){
              if(selRail.options[i].value===nomSel){
                selRail.selectedIndex=i;
                exists=true;
                break;
              }
            }
            if(!exists){
              const opt=document.createElement("option");
              opt.value=nomSel;
              opt.textContent=nomSel;
              opt.selected=true;
              selRail.insertBefore(opt,selRail.firstChild);
            }
          }
          simRendre();
        }
      }
    }
  }

  simRefEcrire();
  if(!garderCarte)simRepeindre();

  /* En mode « suivre », on relance — mais après un court repos : déplacer la
     sélection à la souris déclenche des dizaines de rafraîchissements, et on
     n'envoie pas dix requêtes pour un geste. */
  if(!SIM.suivre||SIM.occupe)return;
  /* `simGo` N'EST LE CALCUL QUE DES ANALYSES DE SECTION. Pris par défaut pour
     toutes, il lançait un calcul d'impédance sous l'onglet « Chute DC » — qui
     n'en affiche rien, et qui a son propre bouton. */
  const relancer=a.relancer||
    (["impedance","diff","retour"].indexOf(SIM.analyse)>=0?simGo:null);
  if(!relancer)return;
  if(SIM_MINUTEUR)clearTimeout(SIM_MINUTEUR);
  SIM_MINUTEUR=setTimeout(function(){SIM_MINUTEUR=null;relancer();},180);
}
