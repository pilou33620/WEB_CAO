/* =============================================================================
   visionneuse-ipc2581/test/harness-sim.js
   Banc d'essai de la MESURE DE MASSE COPLANAIRE, côté visionneuse.

       node test/harness-sim.js

   POURQUOI UN BANC À PART. Les essais du lecteur (caisse ipc2581 de web_suite) éprouvent le PARSEUR — ce qui entre
   dans le modèle. Ce fichier-ci éprouve la GÉOMÉTRIE qu'on lit ensuite dessus :
   où est le cuivre de masse, de quel côté, sur quelle longueur, et si des vias
   le ramènent au plan d'en face. C'est le morceau le plus délicat de la
   simulation dans cet outil, et le seul qui n'était couvert par rien.

   Trois hypothèses tacites sont tombées dans `07-simulation.js`, et ce sont
   elles qu'on vérifie :
     · l'écart était le MINIMUM sur toute la longueur ;
     · il était pris LES DEUX CÔTÉS CONFONDUS, puis posé de part et d'autre ;
     · TOUT cuivre d'un autre net comptait comme masse.

   CE QUI N'EST PAS ICI : le solveur, qui a son propre banc
   (rust/ligne_mom/tests/banc) et ses étalons extérieurs.

   Le style est celui du banc de l'éditeur PCB (editeur-pcb/test/harness.js et commun.js) :
   pas de framework, un décompte à la fin, un code de retour.
   ============================================================================= */
"use strict";
const fs=require("fs");
const path=require("path");

/* Le DOM minimal partagé. Les panneaux de la visionneuse n'ont pas à exister :
   `simInit` rend faux si son conteneur manque, et rien d'autre ici ne touche à
   la page. On lui donne quand même le canevas, que `03-rendu.js` cherche au
   chargement. */
require(path.join(__dirname,"..","..","commun","test","dom-stub.js")).install({
  panels:{}, canvasId:"cv"
});

/* Path2D, qui ENREGISTRE ses points. Node n'en fournit pas, et le DOM minimal
   partagé non plus — mais un chemin muet ne prouverait rien du sous-chemin
   d'une plage, qui est justement une des corrections à vérifier. Celui-ci garde
   la liste des sommets posés, et c'est tout ce qu'il faut : `simSousPoly` ne
   trace que des droites. */
global.Path2D=function(){this.pts=[];};
["moveTo","lineTo"].forEach(function(k){
  global.Path2D.prototype[k]=function(x,y){this.pts.push([x,y]);};
});
["arc","rect","roundRect","closePath","addPath","quadraticCurveTo",
 "bezierCurveTo","ellipse","arcTo"].forEach(function(k){
  global.Path2D.prototype[k]=function(){};
});

/* Les fichiers, dans l'ordre de la page. `06-demarrage.js` et les panneaux ne
   sont pas chargés : ils branchent l'interface, et ce banc ne clique pas. */
const RACINE=path.join(__dirname,"..");
const FICHIERS=[
  path.join(RACINE,"..","commun","echappe.js"),
  path.join(RACINE,"..","commun","classes-interface.js"),
  path.join(RACINE,"js","02-modele.js"),
  /* les panneaux : rien n'y tourne au chargement (que des déclarations) ; le détail d'un composant s'y éprouve */
  path.join(RACINE,"js","05-panneaux.js"),
  path.join(RACINE,"..","commun","simulation-em.js"),
  path.join(RACINE,"..","commun","simulation-em-si.js"),
  path.join(RACINE,"..","commun","simulation-em-crosstalk.js"),
  path.join(RACINE,"..","commun","simulation-em-pi.js"),
  path.join(RACINE,"..","commun","simulation-em-rf.js"),
  path.join(RACINE,"..","commun","simulation-em-oeil.js"),
  path.join(RACINE,"..","commun","simulation-em-audit.js"),
  path.join(RACINE,"..","commun","simulation-em-panneau.js"),
  path.join(RACINE,"..","commun","simulation-datasheet.js"),
  path.join(RACINE,"js","07-simulation.js"),
  /* dossier méca : la visionneuse emprunte le PDF des plans de l'éditeur
     (fonte, Draftsman, vues), et l'export STEP commun */
  path.join(RACINE,"..","editeur-pcb","js","fontes","plans-sans.js"),
  path.join(RACINE,"..","editeur-pcb","js","29-draftsman.js"),
  path.join(RACINE,"..","editeur-pcb","js","33-draftsman-export.js"),
  path.join(RACINE,"..","editeur-pcb","js","34-draftsman-vues.js"),
  path.join(RACINE,"..","commun","dossier-meca.js"),
  path.join(RACINE,"..","commun","export-step.js"),
  path.join(RACINE,"js","08-dossier-meca.js"),
  /* animation 3D (la scène commune, la carte relevée ici) */
  path.join(RACINE,"..","commun","animation-3d.js"),
  path.join(RACINE,"js","11-animation-3d.js"),
  /* fiche de mesure du technicien */
  path.join(RACINE,"..","commun","fiche-mesure.js"),
  path.join(RACINE,"js","09-fiche-mesure.js"),
  /* plans (Draftsman) : fabrication et assemblage */
  path.join(RACINE,"js","10-plans.js")
];
const EXPOSE=["mdlBoitePlan","mdlPoserNature","mdlPlanContient","simDsChamp","simCarteF","simBusMarges","simPDNLireChamps","simDsLire","simDsEcrire","SIM_DS","SIM_PDN","simPDNAssistantActif","SIM_UNITES","simUnite","simUniteChanger","simNbLibre",
  "simSaisie","simPorts","SIM_FORMAT",
  "V","LT","ltAire","ltPreparer","LT_SEUIL_PLAN","mdlLongueur",
  "mdlNetNom","mdlNb","mdlLg","pnlDetail","mdlTexteTrace","mdlCharger","mdlCouches","mdlPlansDans",
  "mdlCheminsNet","mdlMevTout","mdlMonte","mdlPoserMonte","simEstMonte",
  "SIM","SIM_IPC","simRefSet","simRefListe","simRefCandidats","simInit",
  "SIM_BUS","simCorpsBus","simBusRemplirDepuis","simBrancherBus","simRendreBus","simBusCalculer",
  "simBusActiverRSerie","simBusDesactiverRSerie","simBusChangerNet","simBusChangerRSerieVal","simBusChangerNetAval","simBusResoudreNetAvecPont","SIM_ED",
  "simTermeDiff","simLireDiff","simLectureTexteDiff","simCourbeDiff","simFicheSDiff","simDiffExportS2p",
  "simRefCandidatsIpc",
  "simRefIdx","simPlagesDe","simMemeEcart","simKUnite","simCumul","simSurPoly",
  "simProjPoly","simSousPoly","simDistSeg","simGrilleCuivre","simEcartsEn",
  "simPlagesIpc","simCoutureIpc","simSegments","simCuDe","simRangCu",
  "simAccrocherViasIpc","simViaAuRaccordIpc","simKUnite",
  "simChainePistes","simBoutsPiste","simZPistes","simArcEnPolyligne",
  "simJonctionsIpc","simJoncCommuneIpc","SIM_RAYON_JONCTION_IPC","simViasIpc",
  "simContrePercageIpc","simTrouAuPointIpc","mdlContrePercage",
  /* La portée percée de tous les vias, et les options de modèle de la carte. */
  "simPorteeTrouIpc","simPorteeEnvoyeeIpc","simModelesIpc","simModelesIpcPoser",
  "simModelesIpcNorm","simModelesIpcRelire","simModelesIpcForm","SIM_MODELES_VIA_IPC",
  "mdlArc","mdlArcAngle","mdlArcLongueur","mdlPadPlace","mdlPlacer","ltArc","ltNet","ltPiste",
  "simCheveluRes","simRetourCouleurRes","simRetourActifIpc",
  "simRetourTrace",
  "simRetoursIpc","SIM_RAYON_RETOUR_IPC","SIM_RAYON_RETOUR_OPTIMAL_IPC",
  /* Les découplages qui joignent deux plans de nets différents : c'est par
     eux que le retour passe quand aucun via de masse ne peut refermer. */
  "simPontsPlansIpc","simValeurFarads","simCaviteIpc","simAireEnRegardIpc","simPontsCarte","simOhms","simReseauNets","simPasGrille","simLignesCuivre",
  "simBornesNetsIpc","simNbBornesIpc","simPlansCuDeIpc",
  "simNetPlanEnIpc","simPlansNetsEnIpc","simPlansJointsEnIpc",
  "simPlansSansCuivreIpc",
  "simNetDuConducteurIpc","simNetPlanSupposeIpc",
  "SIM_RAYON_PONT_IPC",
  "simStackupIpc","simNetDuPlanIpc",
  "simTopo","simTopoNom","simCoplanaire","simCouture","simVoisins",
  "simNb","simSection","simProvenanceIpc",
  "SIM_GAP_MAX","SIM_COULOIR","SIM_GND_RE","SIM_REF_TAUX",
  /* chute continue : le cuivre livre, les bornes, les percages */
  /* selection multiple et lots */
  "mdlMevTout","selMeme","selPoser","selRefleter","selNets","selRefs",
  "mdlChainePistesMemeCouche",
  "simZPistesDe","simLotsDePistes","SIM_LOTS_MAX","simDocIpc",
  /* Le voisinage : le cuivre qui longe la selection. Sans lui, ni Z
     differentielle ni diaphonie -- l'agresseur n'est jamais dans la
     selection. */
  "simVoisinageIpc","simPairesIpc","SIM_ECART_COUPLAGE_IPC",
  "simRegionEnBande","SIM_REGION_W_MAX","ltAutoRole",
  "SIM_VOISINAGE_MAX_IPC",
  /* CROSSTALK : les trois mesures que seule la page peut faire — l'abscisse
     du parcours, les vias de couture qui s'y projettent, les fentes du plan
     sondées dessous, et les perçages de masse. */
  "simXtParcoursIpc","simXtAbscisseIpc","simXtCoutureIpc","simXtFentes",
  "simXtViasMasseIpc","simXtPlansDeIpc","simXtNomCoucheIpc",
  "simXtZoneMasseIpc",
  "simXtContoursIpc","simXtDansContourIpc","SIM_XT_PAS",
  /* Les zones a risque, posees sur le cuivre : l'algorithme est commun,
     l'outil ne fournit que les deux formes neutres, en MILLIMETRES. */
  "simXtGeometrieIpc","simXtRisqueGeom","simXtRisqueTraits","simXtRisques",
  "simXtProjParcours","simXtRisqueCouleur","SIM_XT_PAS_TRAIT","SIM_XT",
  /* Le panneau lui-meme, et le repli de ses reglages avances : ce qui se
     cache et ce qui refuse de se cacher. */
  "simCorpsCrosstalk","simXtAvanceEcarts","simXtAvanceOuvert",
  "simXtAvanceBouton","SIM_XT_AVANCE_DEFAUTS","SIM_XT_AVANCE_NOMS",
  /* Les deux questions, et ce que la fiche de la première s'interdit. */
  "simXtGeoOu","simXtResume","simXtStatuts","simXtCarte",
  "simXtTableauCouples",
  "simXtRapportTexte",

  /* L'onglet de Z differentielle (commun/simulation-em.js). */
  "simCouplage","simCouplagePaires","simFicheDiff",
  "simCorpsDiff","simRendreDiff",
  /* Les DEUX cartes de chaleur, et ce qui les colore. `simCarteSegment` est
     le seul point par lequel un canevas apprend ce qu'il peint. */
  "simCarteQuoi","simCarteActive","simCarteSegment","simCarteRetenir",
  "simChaleurRes","simChaleurLots","simCouleurBande","simZCouleur",
  "simZSegment","simZActif","simZVerdict","simZTolAbs",
  "simZDiffCouleur","simZDiffTolAbs","simZDiffVerdict",
  "simCarteDiffPartenaire","simCarteDiffLegende",
  "simProjSegmentSurPisteIpc","simLotsSontPaireDiff",
  "simZValeurs","simZDrawnLabels","simZTrace","simDocDiff",
  /* Le voile : ce qui n'est pas dans la simulation s'estompe. */
  "simVoileActif","SIM_VOILE_ALPHA",
  /* Choisir sa paire a la main plutot que de la laisser deviner. */
  "simDocFinir",
  "simCoupleSection","simCoupleSections",
  "SIM_UNITES_TR","SIM_UNITES_V","simUniteTr","simUniteV",
  "simLotsPeints","simLotsMultiples","simPourChaqueLot","simLotMirroir",
  "simLotBilan","simTableauLots","simOublierRes","simZVerdict","simGrouper",
  "SIM_DCB","simDCClic","simDCBornePastilleIpc","simDCPolysPisteIpc",
  "simDCPolysArcIpc","simDCGroupeIpc","simDCPadPolysIpc","simDCFormeIpc","simDCRangIpc",
  "simDCHauteurIpc","simDCCoucheVue","simDCCercle",
  /* Les cotes que le solveur thermique attend, tirees de l'empilage. */
  "simDCThermiqueIpc",
  /* La portee d'un percage, et le compte de celles qui restent supposees. */
  "simXtPortee","simXtPorteesSupposees",
  /* Le choix de la couche peinte : ce que cet outil propose, et ce que la
     fiche en fait. */
  "simDCCouchePeinte","simDCCouchesPeintes","simDCCoucheVoulue",
  "simDCNomCouche","simDCOublier",
  /* Classification des nets et préréglages de simulation */
  "mdlDetecterClasseNet","mdlDetecterTensionNet","mdlAutoDetecterClassesNets",
  "mdlNetPoserClasse",
  "mdlNetPoserNature","MDL_NATURES_SIGNAL",
  /* Les règles que le fichier porte (parseur 1.79) : classes, paires. */
  "mdlRegles","mdlClasseFichier","mdlPaireFichier","mdlNatureDeClasse","simPairesFichierIpc",
  "simDiffPartenaireNom",
  "simAppliquerPrereglagesClassesNets","SIM_PDN",
  /* Le solveur d'impédance du PDN : le moteur est dans
     commun/simulation-em.js, partagé avec l'éditeur PCB, mais la
     visionneuse le pilote par son propre adaptateur SIM_IPC. Le banc le
     lance donc ici aussi, sur un plan de la visionneuse. */
  "simCalculerPDN","simPDNCalculerModesCavite","simPDNInductancesEpandage",
  "simPDNEstMasse","simPDNEstCondensateur","simPDNParasitesCapa","simPDNParasitesDefaut","simPDNInductanceMontage","simPDNChoisirCavite","simPDNAppliquerCavite","simPDNChoisirCharge","SIM_PARASITES_MURATA_DEFAUT",
  "simPDNEstMasseIpc","simFaceDessousIpc","simRendrePDN","simPDNCheminsPiste","simPDNInductanceLineique","simPDNHauteursRetour","simPDNPistesIpc",
  /* De la datasheet aux réglages : commun/simulation-datasheet.js. */
  "simDsCatalogue","simDsPreparer","simDsAppliquer","simDsGroupes","simDsNb","simDsCapaSaisir","simDsTitres","simPDNTableParasites",
  "simDsBorneDe","simDsReappliquerCapas","SIM_DS","simPDNAssistantActif",
  /* La simulation RF : la carte lue, décrite pour le panneau commun. */
  "simRfProbleme","simRfClic","SIM_RF_ATTENTE","simRfPlateauIpc","simRfFormeIpc","simRfZ","simRfModele","simRfVariante","simRfEtat","simRfDesigner","simRfPorts",
  /* Le diagramme de l'œil : la saisie de la gigue, de la diaphonie et des
     fichiers IBIS, et le rendu de l'œil statistique. */
  "SIM_OEIL","simCorpsOeil","simRendreOeil","simOeilReglages",
  "simOeilIbisModeles","simOeilBer",
  /* Œil 2.1.0 : les broches, les paires et le boîtier IBIS, le mode commun
     de la paire, le fichier .ami. */
  "simOeilIbisBroches","simOeilBrocheValide",
  /* Œil 2.2.0 : le brin inverse, les mutuelles et les sections du boîtier. */
  "simOeilBrocheTexte",
  /* classes d'interface (commun/classes-interface.js) */
  "CLASSES_INTERFACE","familleClasse","titreClasse",
  /* sorties empruntées au Draftsman de l'éditeur */
  "dfNouvelle","dfTexte","dfCadre","dfPdf","ctrSegments","stepScene","stepSceneIpc","ipcAnimDonnees","ipcAnimVedettes","anim3dPage",
  /* dossier méca */
  "mecaDonnees","mecaEntreeIpc","mecaIpcDossier","mecaIpcRegler","mecaIpcFichiers","MECA_IPC","mecaPlan","mecaIpcCtx","dfSvg","mecaIpcLib","modeleTexte",
  /* fiche de mesure */
  "mesEntreeIpc","mesFeuilles","mesResoudre","retFeuilles","PLN_CHOIX",
  /* plans (Draftsman) */
  "plnIpcFeuilles","plnPercages",
  /* formule légère et lecture des valeurs */
  "ltZ0","ltEeff","simParseResistance","SIM_RE_HORLOGE","simBusClassifierNets",
  /* les six corrections de l'audit des simulations (essais en fin de fichier) */
  "simVerdictDC","simTableauBornes","simSection","simRfBilan",
  "simDCTensionNet","pcbParseVolt",
  /* restes de l'audit : FEXT plafonné, avertissements, lectures de valeurs */
  "simXtCarteFiche","simOeilV","simOeilT","pcbParseCourant","simRfValeurSI",
  /* relecture des parties jamais relues (essais en fin de fichier) */
  "simRetourNotes","simDCCoucheInteressante","simDCMesures","simBusExportCsv",
  "simPDNCsvTexte","simOccupeQuelconque","simProgresDemarrer","simProgresFini",
  "SIM_CARTE","simCarteGo","simRendreCarte","simBrancherDC","simCorpsDC",
  "SIM_DC_CARREAUX_MINI",
  "simDCRoleRegulateur"];

/* Un seul `eval`, sur les fichiers concaténés : ils se voient l'un
   l'autre comme dans la page, où ils partagent la portée globale. Le "use
   strict" de chacun est retiré — en mode strict, `eval` créerait une portée
   propre et rien ne sortirait. */
const code=FICHIERS.map(f=>fs.readFileSync(f,"utf8")
                            .replace(/^"use strict";\s*/,"")).join("\n;\n");
eval(code+"\n"+fs.readFileSync(path.join(RACINE,"..","commun","test","essai-lots-ztrace.js"),"utf8")+"\n"
     +EXPOSE.concat(["essaiLotsZTrace"]).map(n=>"globalThis."+n+"="+n+";").join("\n"));

let ok=0, ko=0;
function T(nom,fn){
  try{fn();console.log("  ok  "+nom);ok++;}
  catch(e){console.log("  KO  "+nom+" → "+e.message+"\n      "+
                       (e.stack||"").split("\n")[1]);ko++;}
}

/* ==========================================================================
   Une carte de laboratoire
   --------------------------------------------------------------------------
   On monte `V` à la main plutôt que de parser un IPC-2581 : ce banc éprouve la
   géométrie, et un fichier d'essai ne ferait qu'ajouter un parseur entre la
   question et la réponse. Le modèle est celui que `mdlCharger` produit — mêmes
   champs, mêmes unités —, ce qui est justement ce qu'il faut vérifier par
   ailleurs, et que les essais du lecteur (caisse ipc2581 de web_suite) vérifie.

   La carte : 60 × 40 mm, deux couches, une piste de 40 mm sur la couche 0.
   ========================================================================== */
const Y=20, X1=10, X2=50, W=0.4;
const CONTOUR=[0,0, 60,0, 60,40, 0,40];

function rect(x1,y1,x2,y2){return [x1,y1, x2,y1, x2,y2, x1,y2];}

/* `nets` est la table des noms ; un objet porte l'INDICE de son net. */
function carte(opts){
  opts=opts||{};
  const nets=opts.nets||["N$1","GND","N$2"];
  const piste={c:0, n:0, w:W, p:[X1,Y, X2,Y]};
  if(opts.piste)Object.assign(piste,opts.piste);

  const modele={
    unites:"MM",
    nets:nets,
    contour:{o:CONTOUR, t:[]},
    /* L'EMPILAGE SE REMPLACE, et c'est le seul moyen d'éprouver ce qui dépend
       d'une TROISIÈME couche : le voisinage vertical du crosstalk, qui n'a
       aucun sens sur une carte dont les deux cuivres sont un signal et son
       plan. Le défaut reste la carte deux couches de tous les autres essais. */
    empilage:opts.empilage||[
      {nom:"Top",    seq:1, ep:0.035, type:"CONDUCTOR"},
      {nom:"Coeur",  seq:2, ep:0.2,   type:"DIELECTRIC", dk:"4.3", df:"0.02"},
      {nom:"Bottom", seq:3, ep:0.035, type:"PLANE"}
    ],
    /* `couches` est la liste des NOMS, dans l'ordre du fichier : c'est
       `mdlCouches` qui en fait des objets, et les rattache a l'empilage par ce
       nom-la. */
    couches:opts.couches||["Top","Bottom"],
    pistes:(opts.pistes||[piste]),
    arcs:(opts.arcs||[]), plans:(opts.plans||[]), textes:[],
    /* Pastilles et composants : vides par defaut -- la plupart des essais
       n'eprouvent que du cuivre. `padstacks` doit exister meme vide :
       `mdlPadPlace` y cherche la definition avant tout autre test, et un
       modele sans ce champ leverait la ou il devrait retomber sur son repli. */
    padstacks:(opts.padstacks||{}),
    /* Les deux dictionnaires de formes, vides mais PRESENTS : `mdlForme` y
       cherche toute forme nommee par un padstack, et un modele sans ces
       champs leve au chargement la ou il devrait rendre null. Le vrai modele
       les porte toujours. */
    formes:(opts.formes||{}), formesuser:(opts.formesuser||{}),
    pads:(opts.pads||[]), composants:(opts.composants||[]),
    percages:(opts.percages||[])
  };
  mdlCharger(modele);
  /* La PORTÉE : le net entier, sur toutes ses couches. C'est le Maj+clic de la
     page, et c'est ce que `simZPistes` lit. Sans elle, la sélection est vide et
     tout essai passerait à vide sans rien éprouver. */
  V.net=piste.n;
  /* La grille des arêtes est bâtie par modèle : un nouveau modèle, une nouvelle
     grille — c'est `SIM_GRILLES_SRC` qui le garantit, et changer de carte entre
     deux essais l'éprouve au passage. */
  SIM.refCle=null; SIM.refAuto=true; SIM.ref=null;
  return {modele:modele, piste:V.parNet[piste.n].pistes[0]||piste};
}

/* Un plan : un contour extérieur, des trous éventuels. `n` est l'indice du
   net. Le trou est ce que le fondeur creuse autour du cuivre étranger — c'est
   dedans que la piste se trouve, et c'est sa paroi que la mesure cherche. */
function plan(n,o,trous){return {c:0, n:n, g:[{o:o, t:trous||[]}]};}

console.log("— banc d'essai : masse coplanaire, visionneuse IPC-2581 —");

T("classes d'interface : la table commune est chargée",()=>{
  if(Object.keys(CLASSES_INTERFACE).length!==7)throw new Error("7 interfaces attendues");
  if(familleClasse("USB HS")!=="Rapide"||familleClasse("CAN")!=="Lent"||familleClasse("RF")!=="RF")
    throw new Error("famille d'une classe");
});
T("le modèle de laboratoire se charge et l'empilage est prêt",()=>{
  carte();
  if(!LT.pret)throw new Error("LT devrait être prêt");
  if(LT.cu.length!==2)throw new Error("deux conducteurs attendus, "+LT.cu.length);
  if(simCuDe(0)!==0)throw new Error("la couche 0 est le conducteur 0");
  if(!(LT.aire>2000))throw new Error("aire de carte : "+LT.aire);
});

T("la polyligne se paramètre par sa longueur, et la tangente suit le segment",()=>{
  const p=[0,0, 10,0, 10,10];
  const cum=simCumul(p);
  if(cum[cum.length-1]!==20)throw new Error("longueur 20 attendue, "+cum[2]);
  const a=simSurPoly(p,cum,0.25);
  if(Math.abs(a.x-5)>1e-9||Math.abs(a.y)>1e-9)
    throw new Error("le quart tombe à (5,0), pas ("+a.x+","+a.y+")");
  if(Math.abs(a.tx-1)>1e-9||Math.abs(a.ty)>1e-9)
    throw new Error("la tangente du premier segment est (1,0)");
  const b=simSurPoly(p,cum,0.75);
  if(Math.abs(b.x-10)>1e-9||Math.abs(b.y-5)>1e-9)
    throw new Error("les trois quarts tombent à (10,5)");
  if(Math.abs(b.ty-1)>1e-9)
    throw new Error("la tangente du second segment est (0,1), pas ("+
                    b.tx+","+b.ty+")");
});

T("le sous-chemin d'une plage garde les sommets qui tombent dedans",()=>{
  /* LA RÉGRESSION QUI MENAÇAIT : peindre la polyligne entière à la couleur de
     la première plage. Le sous-chemin doit être coupé aux deux bouts, et garder
     les sommets du milieu — sans eux, une plage à cheval sur un coude serait
     peinte en ligne droite au travers du cuivre. */
  const p=[0,0, 10,0, 10,10];
  const cum=simCumul(p);
  const eq=(a,b)=>Math.abs(a-b)<1e-9;

  /* La plage entière : les deux bouts et le coude au milieu. */
  const tout=simSousPoly(p,cum,0,1).pts;
  if(tout.length!==3)
    throw new Error("trois sommets attendus, "+JSON.stringify(tout));
  if(!eq(tout[1][0],10)||!eq(tout[1][1],0))
    throw new Error("le coude doit être gardé : "+JSON.stringify(tout));

  /* Une plage à cheval sur le coude : coupée à 8 et à 12 mm du départ. */
  const cheval=simSousPoly(p,cum,0.4,0.6).pts;
  if(cheval.length!==3)
    throw new Error("le coude doit rester dedans : "+JSON.stringify(cheval));
  if(!eq(cheval[0][0],8)||!eq(cheval[0][1],0))
    throw new Error("départ à (8,0) : "+JSON.stringify(cheval[0]));
  if(!eq(cheval[2][0],10)||!eq(cheval[2][1],2))
    throw new Error("arrivée à (10,2) : "+JSON.stringify(cheval[2]));

  /* Une plage entièrement dans le second segment : aucun sommet à garder. */
  const droit=simSousPoly(p,cum,0.6,0.9).pts;
  if(droit.length!==2)
    throw new Error("deux points seulement : "+JSON.stringify(droit));
  if(!eq(droit[0][1],2)||!eq(droit[1][1],8))
    throw new Error("de (10,2) à (10,8) : "+JSON.stringify(droit));
});

T("masse de référence : GND est devinée sur son nom et son cuivre",()=>{
  carte({plans:[plan(1,rect(2,2,58,38),[rect(5,10,55,30)])]});
  const c=simRefCandidats();
  const gnd=c.find(o=>o.net==="GND");
  if(!gnd)throw new Error("GND devrait être candidate : "+c.map(o=>o.net));
  if(!gnd.defaut)
    throw new Error("GND porte un plan et s'appelle GND : elle doit être "+
                    "proposée d'office");
  if(!simRefSet().has("GND"))throw new Error("l'ensemble retenu doit porter GND");
  if(simRefIdx().has(0))throw new Error("N$1 n'est pas une masse");
  if(!simRefIdx().has(1))throw new Error("l'indice de GND doit y être");
});

T("un net de signal arrosé est candidat mais pas proposé",()=>{
  carte({plans:[plan(2,rect(2,2,58,38),[])]});
  const c=simRefCandidats();
  const n2=c.find(o=>o.net==="N$2");
  if(!n2)throw new Error("N$2 couvre la carte : elle doit être candidate");
  /* Elle couvre plus que le seuil de plan, et aucune masse nommée n'existe :
     c'est le seul candidat évident, donc il EST proposé. Mieux vaut proposer le
     bon plan que laisser le calcul coplanaire désarmé en silence. */
  if(!n2.defaut)
    throw new Error("seul plan de la carte : il doit être proposé faute de "+
                    "mieux");
  /* Mais dès qu'une masse nommée porte un plan, c'est elle qui passe devant. */
  carte({plans:[plan(2,rect(2,2,30,38),[]),
                plan(1,rect(31,2,58,38),[])]});
  const d=simRefCandidats();
  if(!d.find(o=>o.net==="GND").defaut)
    throw new Error("GND doit être proposée");
  if(d.find(o=>o.net==="N$2").defaut)
    throw new Error("N$2 ne doit plus l'être quand GND existe");
});

/* Le cas ordinaire : la piste est dans un TROU du plan, découpé autour d'elle.
   `creux` est la demi-largeur de ce trou, mesurée depuis l'axe.

   LE TROU COURT D'UN BORD À L'AUTRE de la carte, et pas seulement le long de la
   piste : sans cela ses parois VERTICALES tomberaient près des deux bouts, et
   ce n'est pas du cuivre latéral — c'est le couloir qui se referme devant la
   pastille. C'est ce que `simEcartsEn` écarte désormais ; le trou traversant
   évite de faire dépendre tous les autres essais de ce tri-là. */
function avecPlan(creux,net,y1,y2){
  return carte({plans:[plan(net==null?1:net,
                            rect(2,2,58,38),
                            [rect(2,
                                  (y1==null?Y-creux:y1),
                                  58,
                                  (y2==null?Y+creux:y2))])]});
}

T("écart symétrique : la paroi du trou, moins la demi-largeur",()=>{
  const c=avecPlan(0.4);                 // trou de 0,8 mm de large
  const g=simSegments();
  if(g.envoi.length!==1)
    throw new Error("un trou uniforme donne UNE plage, pas "+g.envoi.length);
  const o=g.envoi[0];
  /* 0,4 mm de l'axe à la paroi, moins 0,2 mm de demi-piste : 0,2 mm des deux
     côtés. */
  for(const [nom,v] of [["gauche",o.gap_left],["droite",o.gap_right]])
    if(Math.abs(v-0.2)>0.005)
      throw new Error("écart "+nom+" : "+v+" au lieu de 0,200 mm");
  if(Math.abs(o.length-(X2-X1))>1e-6)
    throw new Error("longueur "+o.length+" au lieu de 40");
});

T("masse d'un seul côté : l'autre reste à zéro, il n'est pas recopié",()=>{
  /* LE CAS QUI ÉTAIT FAUX. Le trou du plan est très large vers les y
     décroissants — le cuivre y est hors de portée — et serré vers les y
     croissants. L'ancienne mesure retenait le minimum des deux côtés confondus
     et le posait de part et d'autre : Z0 tombait deux fois trop. */
  avecPlan(null,1,Y-8,Y+0.4);
  const o=simSegments().envoi[0];
  const plein=Math.max(o.gap_left,o.gap_right);
  const vide=Math.min(o.gap_left,o.gap_right);
  if(Math.abs(plein-0.2)>0.005)
    throw new Error("le côté serré vaut 0,2 mm, pas "+plein);
  if(vide!==0)
    throw new Error("le côté large est hors de portée : il doit rester à "+
                    "zéro, pas "+vide);
});

T("un plan hors de portée ne compte pas du tout",()=>{
  avecPlan(SIM_GAP_MAX+2);               // les deux parois au-delà de 3 mm
  const o=simSegments().envoi[0];
  if(o.gap_left!==0||o.gap_right!==0)
    throw new Error("au-delà de la portée utile, pas d'effet coplanaire : "+
                    o.gap_left+" / "+o.gap_right);
});

T("un îlot d'un autre signal n'est pas de la masse, et il est signalé",()=>{
  /* Du cuivre serré porté par N$2, et un plan GND bien réel mais LOIN. Il faut
     les deux : sans GND nommée, N$2 serait le seul plan de la carte et se
     verrait proposé faute de mieux — ce qui est le bon comportement, mais pas
     ce qu'on éprouve ici. */
  carte({plans:[plan(2,rect(2,Y+0.4,58,38),[]),
                plan(1,rect(2,2,58,Y-5),[])]});
  const g=simSegments();
  const o=g.envoi[0];
  if(o.gap_left!==0||o.gap_right!==0)
    throw new Error("un net de signal ne doit pas entrer dans l'écart : "+
                    o.gap_left+" / "+o.gap_right);
  const v=g.voisins.find(x=>x.net==="N$2");
  if(!v)throw new Error("le cuivre écarté doit être signalé comme couplage : "+
                        JSON.stringify(g.voisins));
  if(Math.abs(v.ecart-0.2)>0.005)
    throw new Error("le couplage est à 0,2 mm, pas "+v.ecart);
  if(Math.abs(v.longueur-(X2-X1))>1)
    throw new Error("il longe toute la piste : "+v.longueur+" mm relevés");
});

T("un plan du même net élargit le conducteur, et l'écart part de son bord",()=>{
  /* La piste de 0,4 mm traverse, de x=20 à x=30, un versement de SON net
     large de 1,6 mm (0,6 au-dessus de l'axe, 1,0 en dessous) ; le GND est
     creusé à 1,3 mm de l'axe des deux côtés. Dans le versement le conducteur
     fait 1,6 mm, ses écarts 0,7 et 0,3 ; hors de lui, la piste et 1,1 mm. */
  carte({plans:[plan(0,rect(20,Y-1.0,30,Y+0.6),[]),
                plan(1,rect(2,2,58,38),[rect(2,Y-1.3,58,Y+1.3)])]});
  const g=simSegments();
  const dans=g.envoi.find(o=>o.start[0]>=19.9&&o.end[0]<=30.1&&o.width>1);
  if(!dans)throw new Error("le tronçon dans le versement doit être élargi : "+
    g.envoi.map(o=>o.start[0]+"→"+o.end[0]+" w="+o.width).join(" ; "));
  if(Math.abs(dans.width-1.6)>0.01)throw new Error("largeur "+dans.width+" au lieu de 1,6");
  const e=[dans.gap_left,dans.gap_right].sort();
  if(Math.abs(e[0]-0.3)>0.01||Math.abs(e[1]-0.7)>0.01)
    throw new Error("écarts "+e+" au lieu de 0,3 / 0,7");
  const hors=g.envoi.find(o=>o.end[0]<=20.1);
  if(!hors||hors.width!==W||Math.abs(hors.gap_left-1.1)>0.01)
    throw new Error("hors du versement, la piste et son écart : "+JSON.stringify(hors));
});

T("le trou qui s'élargit à mi-parcours découpe la piste en deux plages",()=>{
  /* LE CAS QUE LE MINIMUM SUR TOUTE LA LONGUEUR ÉCRASAIT : la moitié serrée
     donnait son écart aux quarante millimètres. Deux trous bout à bout dans le
     même plan, l'un serré et l'autre large. */
  /* UN SEUL polygone de trou, en marche d'escalier : serré de x=2 à x=30, large
     ensuite. Deux rectangles qui se chevauchent auraient des arêtes INTÉRIEURES
     au cuivre absent, et la mesure les prendrait pour des bords de plan — un
     vrai fichier IPC-2581 ne les produit pas, le fondeur ayant déjà fait
     l'union. */
  carte({plans:[plan(1,rect(2,2,58,38),
                     [[2,Y-0.4, 30,Y-0.4, 30,Y-1.2, 58,Y-1.2,
                       58,Y+1.2, 30,Y+1.2, 30,Y+0.4, 2,Y+0.4]])]});
  const g=simSegments();
  if(g.envoi.length!==2)
    throw new Error("deux plages attendues, pas "+g.envoi.length+" ("+
                    g.envoi.map(o=>o.gap_left+"/"+o.gap_right).join(" ")+")");
  const a=g.envoi[0], b=g.envoi[1];
  if(Math.abs(a.gap_left-0.2)>0.01)
    throw new Error("la première moitié est serrée : "+a.gap_left);
  if(Math.abs(b.gap_left-1.0)>0.01)
    throw new Error("la seconde est large : "+b.gap_left);
  const som=a.length+b.length;
  if(Math.abs(som-(X2-X1))>1e-6)
    throw new Error("les plages doivent couvrir toute la piste : "+som);
  if(Math.abs(a.length-20)>0.5)
    throw new Error("la rupture est à mi-parcours : "+a.length+" mm");
  /* Bout à bout : sans cela la mise en cascade signalerait une rupture de
     parcours, et les paramètres S ne voudraient plus rien dire. */
  if(Math.abs(a.end[0]-b.start[0])>1e-6||Math.abs(a.end[1]-b.start[1])>1e-6)
    throw new Error("les plages doivent se toucher");
});

T("couture de vias : l'espacement le plus grand est mesuré, bouts compris",()=>{
  const percages=[];
  for(let x=X1+1;x<=X2-1;x+=4){
    percages.push({x:x, y:Y+1, d:0.4, n:1, p:"PTH"});
    percages.push({x:x, y:Y-1, d:0.4, n:1, p:"PTH"});
  }
  carte({plans:[plan(1,rect(2,2,58,38),[rect(X1-1,Y-0.4,X2+1,Y+0.4)])],
         percages:percages});
  const c=simSegments().couture;
  if(!c)throw new Error("la couture devrait être mesurée");
  if(c.n<20)throw new Error("vingt perçages attendus dans le couloir, "+c.n);
  if(c.ecartMax>4.05)
    throw new Error("un via tous les 4 mm : espacement max "+c.ecartMax);
});

T("aucun via de masse : le trou vaut toute la longueur de la piste",()=>{
  avecPlan(0.4);
  const c=simSegments().couture;
  if(!c)throw new Error("la couture devrait être mesurée");
  if(c.n!==0)throw new Error("aucun perçage attendu, "+c.n);
  if(Math.abs(c.ecartMax-(X2-X1))>1e-6)
    throw new Error("le trou devrait valoir les 40 mm de la piste, pas "+
                    c.ecartMax);
});

T("un via hors du couloir ne coud pas le cuivre qui borde la piste",()=>{
  carte({plans:[plan(1,rect(2,2,58,38),[rect(X1-1,Y-0.4,X2+1,Y+0.4)])],
         percages:[{x:30, y:Y+9, d:0.4, n:1, p:"PTH"}]});
  const c=simSegments().couture;
  if(c.n!==0)
    throw new Error("un via à 9 mm de l'axe est hors du couloir de "+
                    SIM_COULOIR+" mm, "+c.n+" compté(s)");
});

T("paire différentielle : le document part des deux nets, et dit ce qui manque",()=>{
  /* simDocDiff est dans commun/simulation-em.js ; SIM_IPC.diff lui donne les
     plages de la visionneuse. */
  const opts={z0:50,f1:1e8,f2:5e9,points:11,fc:1e9};
  carte({pistes:[{c:0, n:0, w:W, p:[X1,Y, X2,Y]},
                 {c:0, n:2, w:W, p:[X1,Y+0.6, X2,Y+0.6]}]});
  const p=simDocDiff("N$1","N$2",opts);
  if(p.erreur)throw new Error("refus inattendu : "+p.erreur);
  if(JSON.stringify(p.doc.paires)!=='[["N$1","N$2"]]'||p.doc.net!=="N$1")
    throw new Error("paire mal nommée : "+JSON.stringify(p.doc.paires));
  if(!p.doc.voisinage.length)throw new Error("la Piste 2 doit être dans le voisinage");
  if(!p.doc.geometry.objects.length||p.objets.length!==p.doc.geometry.objects.length)
    throw new Error("la Piste 1 doit être envoyée, objet par objet");
  if(!/même net/.test(simDocDiff("N$1","n$1",opts).erreur||""))
    throw new Error("deux fois le même net doit être refusé");
  const pret=LT.pret; LT.pret=false;
  try{
    if(!/empilage de calcul/.test(simDocDiff("N$1","N$2",opts).erreur||""))
      throw new Error("sans empilage de calcul, rien ne part");
  }finally{LT.pret=pret;}
});

T("aucune masse retenue : l'écart tombe à zéro et le panneau le dit",()=>{
  avecPlan(0.4);
  simRefSet();                           // le panneau a affiché la proposition
  SIM.refAuto=false; SIM.ref=new Set();  // puis l'utilisateur a tout décoché
  const g=simSegments();
  if(g.envoi[0].gap_left!==0||g.envoi[0].gap_right!==0)
    throw new Error("sans masse retenue, il n'y a pas d'écart coplanaire");
  const p=SIM_IPC.probleme({z0:50,f1:1e8,f2:5e9,points:11,fc:1e9});
  if(!p.notes||!p.notes.some(n=>/Aucun net de masse/.test(n)))
    throw new Error("le panneau doit signaler qu'aucune masse n'est retenue");
  SIM.refAuto=true; SIM.ref=null;
});

T("une piste coudée se mesure sur les deux segments, sans fausse normale",()=>{
  /* Au sommet d'un coude il y a DEUX tangentes. `simSurPoly` prend celle du
     segment courant : moyenner les deux ferait pointer la normale de biais,
     donc chercher le cuivre là où il n'est pas. Le trou du plan suit le coude ;
     l'écart doit rester le même d'un bout à l'autre. */
  carte({piste:{p:[X1,Y, 30,Y, 30,Y+15]},
         plans:[plan(1,rect(2,2,58,38),
                     /* Le trou suit le coude d'un seul trait : un L de 0,8 mm
                        de large, du bord gauche de la carte jusqu'en haut. */
                     [[2,Y-0.4, 30.4,Y-0.4, 30.4,38, 29.6,38,
                       29.6,Y+0.4, 2,Y+0.4]])]});
  const g=simSegments();
  if(!g.envoi.length)throw new Error("rien envoyé");
  for(const o of g.envoi){
    if(!(o.gap_left>0)||!(o.gap_right>0))
      throw new Error("le coude reste bordé des deux côtés : "+
                      o.gap_left+" / "+o.gap_right);
    /* Le couloir fait 0,8 mm de large, donc 0,2 mm d'écart sur les parties
       droites. AU COIN INTÉRIEUR la masse recule pour de bon — l'angle du
       cuivre s'éloigne en diagonale — et il est juste que l'écart y monte un
       peu. Ce qui ne doit PAS arriver, et qui arriverait avec une tangente
       moyennée au sommet, c'est un écart qui s'effondre à zéro ou qui part
       chercher du cuivre à l'autre bout de la carte. */
    for(const v of [o.gap_left,o.gap_right])
      if(v<0.19||v>0.35)
        throw new Error("écart hors du plausible pour un couloir de 0,8 mm : "+
                        v+" mm (plages : "+
                        g.envoi.map(x=>x.gap_left+"/"+x.gap_right).join(" ")+")");
  }
  /* Et les plages couvrent tout le cuivre, coude compris. */
  const som=g.envoi.reduce((a,o)=>a+o.length,0);
  if(Math.abs(som-35)>1e-6)
    throw new Error("20 mm + 15 mm de cuivre attendus, "+som+" envoyés");
});

T("un fichier en pouces donne les mêmes millimètres",()=>{
  /* Tout ce qui sort d'ici est en millimètres, quelle que soit l'unité du
     fichier. La conversion se fait en un seul endroit, et c'est ce qui doit
     rester vrai : une grille dont le pas serait converti deux fois, ou pas du
     tout, ferait chercher le cuivre dans les mauvaises cases. */
  const k=1/25.4;
  const modele={
    unites:"INCH", nets:["N$1","GND"],
    contour:{o:CONTOUR.map(v=>v*k), t:[]},
    empilage:[{nom:"Top",seq:1,ep:0.035*k,type:"CONDUCTOR"},
              {nom:"Coeur",seq:2,ep:0.2*k,type:"DIELECTRIC",dk:"4.3"},
              {nom:"Bottom",seq:3,ep:0.035*k,type:"PLANE"}],
    /* `couches` est la liste des NOMS, dans l'ordre du fichier : c'est
       `mdlCouches` qui en fait des objets, et les rattache a l'empilage par ce
       nom-la. */
    couches:["Top","Bottom"],
    pistes:[{c:0,n:0,w:W*k,p:[X1*k,Y*k, X2*k,Y*k]}],
    arcs:[], plans:[plan(1,rect(2,2,58,38).map(v=>v*k),
                        [rect(X1-1,Y-0.4,X2+1,Y+0.4).map(v=>v*k)])],
    textes:[], pads:[], composants:[], percages:[]
  };
  mdlCharger(modele);
  V.net=0;
  SIM.refCle=null; SIM.refAuto=true; SIM.ref=null;
  const o=simSegments().envoi[0];
  if(Math.abs(o.gap_left-0.2)>0.005||Math.abs(o.gap_right-0.2)>0.005)
    throw new Error("écart en pouces mal converti : "+
                    o.gap_left+" / "+o.gap_right);
  if(Math.abs(o.length-(X2-X1))>1e-6)
    throw new Error("longueur en pouces mal convertie : "+o.length);
  if(Math.abs(o.width-W)>1e-9)
    throw new Error("largeur en pouces mal convertie : "+o.width);
});

/* ==========================================================================
   CE QUE LA FICHE ÉCRIT
   --------------------------------------------------------------------------
   Les trois corrections ne valent que si elles se LISENT. `simTopo`,
   `simCoplanaire`, `simCouture` et `simVoisins` sont le seul endroit où
   l'utilisateur apprend qu'une masse est d'un seul côté, qu'une couture est
   trop lâche, ou qu'un îlot d'un autre net longe sa piste — et rien ne les
   exerçait. On les appelle donc sur un résultat monté à la main : la mise en
   forme n'a pas besoin d'un solveur pour être fausse.
   ========================================================================== */
function res(segments,ref){
  return {segments:segments, reference_nets:ref||["GND"],
          ligne:{}, avertissements:[], f_centre:1e9};
}
const SEG={z0:50, eps_eff:3.3, longueur:10, largeur:0.4, couche:0,
           topo:"micro", coplanaire:true, cotes:2,
           ecart:0.2, ecart_g:0.2, ecart_d:0.2};

T("le tableau nomme la masse d'un seul côté, et n'invente pas l'autre",()=>{
  const deux=simTopo(Object.assign({},SEG));
  if(!/coplanaire/.test(deux)||/seul/.test(deux))
    throw new Error("deux côtés égaux : « coplanaire (0,200 mm) », lu « "+deux+" »");
  const un=simTopo(Object.assign({},SEG,{cotes:1, ecart_d:0}));
  if(!/un seul côté/.test(un))
    throw new Error("un côté doit être nommé, lu « "+un+" »");
  /* Deux écarts différents s'écrivent tous les deux : un seul chiffre laisserait
     croire à une masse symétrique, ce qui est l'hypothèse qu'on vient de lever. */
  const asym=simTopo(Object.assign({},SEG,{ecart_g:0.2, ecart_d:0.9, ecart:0.2}));
  if(asym.indexOf("0,900")<0||asym.indexOf("0,200")<0)
    throw new Error("les deux écarts doivent figurer, lu « "+asym+" »");
  /* Et un microruban nu ne parle pas de coplanaire. */
  const nu=simTopo({z0:50, topo:"micro", coplanaire:false});
  if(/coplanaire/.test(nu))throw new Error("lu « "+nu+" »");
});

T("la note coplanaire dit ce qui compte comme masse, et la dissymétrie",()=>{
  /* DEUX masses sur la carte, toutes deux nommées et arrosées : elles doivent
     être proposées ensemble, et la note doit les nommer toutes les deux. Une
     carte RF sépare couramment l'analogique du numérique. */
  carte({nets:["N$1","AGND","GND"],
         plans:[plan(1,rect(2,2,30,38),[]), plan(2,rect(31,2,58,38),[])]});
  const l=simRefListe();
  if(l.length!==2||l.join(",")!=="AGND,GND")
    throw new Error("les deux masses doivent être retenues : "+l.join(","));
  const h=simCoplanaire(res([Object.assign({},SEG)]));
  if(h.indexOf("AGND, GND")<0)
    throw new Error("la note doit nommer les nets retenus : "+h);
  if(/dissymétrique/.test(h))
    throw new Error("deux côtés égaux : rien à signaler");
  const d=simCoplanaire(res([Object.assign({},SEG,{ecart_g:0.2, ecart_d:0.9})]));
  if(!/dissymétrique/.test(d))
    throw new Error("un facteur 4,5 entre les côtés doit être signalé");
  if(d.indexOf("0,900")<0)throw new Error("le pire écart doit figurer : "+d);
});

T("la couture est jugée contre λ/10 en haut de bande",()=>{
  SIM.saisie.f2=5e9;                     // λ/10 ≈ 3,3 mm dans un ε_eff de 3,3
  const serre=simCouture(res([Object.assign({},SEG)]));   // SIM.couture absent
  if(serre!=="")throw new Error("sans mesure, rien ne s'écrit");

  SIM.couture={n:20, ecartMax:1.0, couloir:2.0};
  const a=simCouture(res([Object.assign({},SEG)]));
  if(!/serrée/.test(a))throw new Error("1 mm est sous λ/20 : « "+a+" »");

  SIM.couture={n:6, ecartMax:2.5, couloir:2.0};
  const b=simCouture(res([Object.assign({},SEG)]));
  if(!/limite/.test(b))throw new Error("2,5 mm est entre λ/20 et λ/10 : « "+b+" »");

  SIM.couture={n:2, ecartMax:12, couloir:2.0};
  const c=simCouture(res([Object.assign({},SEG)]));
  if(!/lâche/.test(c))throw new Error("12 mm dépasse λ/10 : « "+c+" »");

  SIM.couture={n:0, ecartMax:40, couloir:2.0};
  const d=simCouture(res([Object.assign({},SEG)]));
  if(!/Aucun via de masse/.test(d))
    throw new Error("aucune couture : il faut le dire en toutes lettres");
  /* Et la fréquence qui juge est bien le HAUT de la bande : c'est là que le
     cuivre latéral résonne, pas à f0. */
  SIM.saisie.f2=1e8;
  SIM.couture={n:2, ecartMax:12, couloir:2.0};
  if(!/serrée/.test(simCouture(res([Object.assign({},SEG)]))))
    throw new Error("à 100 MHz, 12 mm est une couture serrée");
  SIM.couture=null; SIM.saisie.f2=5e9;
});

T("le cuivre voisin hors masse est nommé, chiffré, et jamais tu",()=>{
  SIM.voisins=[];
  if(simVoisins()!=="")throw new Error("rien à dire s'il n'y a rien");
  SIM.voisins=[{net:"CLK", ecart:0.2, longueur:12}];
  const h=simVoisins();
  if(h.indexOf("CLK")<0||h.indexOf("0,200")<0||h.indexOf("12,00")<0)
    throw new Error("le net, l'écart et la longueur doivent figurer : "+h);
  if(!/n'entre PAS dans Z/.test(h))
    throw new Error("la note doit dire que ce cuivre ne compte pas dans Z0");
  /* Au-delà de quatre, on compte le reste plutôt que d'écrire une liste. */
  SIM.voisins=[1,2,3,4,5,6].map(i=>({net:"N"+i, ecart:0.3, longueur:i}));
  if(simVoisins().indexOf("2 autre(s)")<0)
    throw new Error("le surplus doit être compté : "+simVoisins());
  SIM.voisins=[];
});

/* ==========================================================================
   LA SECTION RÉSOLUE, ÉCRITE SOUS LA FICHE
   --------------------------------------------------------------------------
   C'est la ligne qui manquait : sans elle, comprendre pourquoi une ligne sort à
   54 Ω au lieu de 50 demandait d'INVERSER le résultat pour retrouver la hauteur
   au plan. Elle doit donc porter toutes les cotes, et surtout leur PROVENANCE —
   « h = 0,380 mm » et « h = 0,380 mm, supposé » ne se lisent pas pareil.
   ========================================================================== */
const SECT={z0:53.4, eps_eff:3.08, longueur:10.69, largeur:0.520, couche:0,
            nom_couche:"Conductor-4", topo:"micro", couvert:false,
            coplanaire:true, cotes:2, ecart:0.287, ecart_g:0.287,
            ecart_d:0.287, plan_haut:"", plan_bas:"Bottom",
            h:0.380, er:4.44, tan_delta:0.02, cuivre:0.035,
            couverture:0, entre_plans:0};

T("la section affiche h, εr, le plan et ε_eff — les cotes, pas seulement Z₀",()=>{
  carte();                               // pour que SIM_IPC.provenance ait LT
  const h=simSection(res([Object.assign({},SECT)]));
  for(const [quoi,motif] of [
      ["la couche",       /Conductor-4/],
      ["le plan",         /plan Bottom/],
      ["la hauteur",      /h 0,380 mm/],
      ["la permittivité", /4,44/],
      ["la tangente",     /tan δ 0,0200/],
      ["le cuivre",       /cuivre 35 µm/],
      ["la largeur",      /piste 0,520 mm/],
      ["eps_eff",         /ε_eff 3,080/],
      ["la topologie",    /microruban/]])
    if(!motif.test(h))throw new Error(quoi+" manque : "+h);
  /* Une couche EXTÉRIEURE porte un masque de soudure, absent de l'empilage
     envoyé : deux à trois pour cent de Z0, et c'est exactement l'ordre de
     grandeur qu'on cherche quand il manque trois ohms. */
  if(!/masque de soudure/.test(h))
    throw new Error("le masque non modélisé doit être signalé sur un "+
                    "microruban nu : "+h);
});

T("une piste interne ne parle pas de masque, et dit sa couverture",()=>{
  carte();
  const h=simSection(res([Object.assign({},SECT,
                          {couvert:true, couverture:0.2})]));
  if(/masque de soudure/.test(h))
    throw new Error("une piste couverte de stratifié n'a pas de masque : "+h);
  if(!/couvert de 0,200 mm de stratifié/.test(h))
    throw new Error("la couverture doit être dite : "+h);
  if(!/microruban couvert/.test(h))throw new Error("topologie : "+h);
});

T("une triplaque dit ses deux plans et où le ruban se trouve entre eux",()=>{
  carte();
  const h=simSection(res([Object.assign({},SECT,
                          {topo:"strip", plan_haut:"Top", plan_bas:"Bottom",
                           entre_plans:1.205, h:0.380})]));
  if(!/plans Top et Bottom/.test(h))throw new Error("les deux plans : "+h);
  if(!/écart entre plans 1,205 mm/.test(h))
    throw new Error("l'écart entre plans commande la triplaque : "+h);
  if(!/ruban à 0,380 mm du plus proche/.test(h))
    throw new Error("la position du ruban : "+h);
  if(/masque de soudure/.test(h))
    throw new Error("une triplaque est enterrée : pas de masque");
});

T("une seule ligne par section distincte, pas une par tronçon",()=>{
  carte();
  /* Trois plages d'écart sur la même piste : même section verticale, seuls les
     bords changent. Trois fois la même ligne n'apprendrait rien. */
  const trois=[
    Object.assign({},SECT,{ecart_g:0.293, ecart_d:0.400, longueur:0.94}),
    Object.assign({},SECT,{ecart_g:0.291, ecart_d:0.363, longueur:0.50}),
    Object.assign({},SECT,{ecart_g:0.287, ecart_d:0.287, longueur:9.25})];
  const h=simSection(res(trois));
  if((h.match(/<p class="simSection">/g)||[]).length!==1)
    throw new Error("une seule ligne attendue : "+h);
  /* Deux couches différentes, en revanche, sont deux sections. */
  const deux=simSection(res([trois[0],
    Object.assign({},SECT,{nom_couche:"Conductor-1", h:0.2})]));
  if((deux.match(/<p class="simSection">/g)||[]).length!==2)
    throw new Error("deux couches, deux sections : "+deux);
  /* Et chacune porte alors la longueur qu'elle couvre, sinon on ne sait pas
     laquelle pèse. */
  if(!/\(0,94 mm\)/.test(deux))
    throw new Error("la longueur par section manque : "+deux);
});

T("rien à décrire ne produit rien",()=>{
  carte();
  if(simSection(res([]))!=="")throw new Error("aucun tronçon : rien à écrire");
  /* Un tronçon écarté par le serveur — pas de plan en face — n'a pas de
     section : il ne porte ni h ni topologie, et l'inventer serait pire que de
     se taire. */
  if(simSection(res([{z0:0, raison:"aucun plan de reference"}]))!=="")
    throw new Error("un tronçon sans impédance n'a pas de section");
});

T("la provenance dit si chaque cote vient du fichier, d'une saisie ou d'un repli",()=>{
  /* Le fichier de laboratoire donne tout : épaisseur de cuivre, épaisseur de
     diélectrique, Dk. Il ne donne PAS de Df — c'est le cas le plus courant. */
  carte();
  const p=SIM_IPC.provenance(Object.assign({},SECT,{plan_bas:"Bottom"}));
  if(!/du fichier/.test(p))
    throw new Error("les valeurs lues doivent être annoncées comme telles : "+p);
  /* ET RIEN D'AUTRE QUE LA PROVENANCE. La phrase portait une réserve générale
     sur l'empilage nominal et la carte pressée ; elle a été retirée, et le
     banc le garde retiré. Elle se répétait à l'identique sous chaque section,
     elle ne se rapportait à aucune des cotes qu'elle suivait, et une réserve
     qu'on lit à chaque calcul cesse d'être lue. */
  if(/[Nn]ominal|press/.test(p))
    throw new Error("la provenance dit d'où viennent les cotes, et rien "+
                    "d'autre : "+p);
  /* Une valeur SAISIE se distingue d'une valeur lue : c'est l'utilisateur qui
     répond du chiffre, et il doit le savoir. */
  V.sur.cu["Top"]=0.070;
  ltPreparer();
  const q=SIM_IPC.provenance(Object.assign({},SECT,{plan_bas:"Bottom"}));
  if(!/cuivre[^;.]*saisi/.test(q))
    throw new Error("une épaisseur saisie doit être dite saisie : "+q);
  V.sur.cu={}; ltPreparer();
});

T("une cote qui manque au fichier est annoncée SUPPOSÉE, avec où la saisir",()=>{
  /* L'empilage ne donne ni épaisseur de diélectrique ni Dk : c'est le cas
     ordinaire d'un IPC-2581 qui ne liste que ses conducteurs, et le repli FR-4
     entre alors en vigueur SANS que rien ne le dise sur la fiche. */
  const modele={
    unites:"MM", nets:["N$1","GND"],
    contour:{o:CONTOUR, t:[]},
    empilage:[{nom:"Top",seq:1,ep:0,type:"CONDUCTOR"},
              {nom:"Bottom",seq:3,ep:0,type:"PLANE"}],
    couches:["Top","Bottom"],
    pistes:[{c:0,n:0,w:W,p:[X1,Y, X2,Y]}],
    arcs:[], plans:[], textes:[], pads:[], composants:[], percages:[]
  };
  mdlCharger(modele); V.net=0;
  SIM.refCle=null; SIM.refAuto=true; SIM.ref=null;
  const p=SIM_IPC.provenance(Object.assign({},SECT,{plan_bas:"Bottom"}));
  if(!/supposé/.test(p))
    throw new Error("une valeur absente du fichier doit être dite supposée : "+p);
  if(!/La carte/.test(p))
    throw new Error("il faut dire OÙ la saisir, sinon l'avertir n'aide pas : "+p);
});


/* ==========================================================================
   L'UNITÉ DES FRÉQUENCES
   --------------------------------------------------------------------------
   La faute qu'on cherche à rendre impossible : écrire 868 dans un champ qui
   attend des gigahertz. Elle ne produisait ni refus ni champ vide — seulement
   une bande ramenée de force par le serveur, des pertes fausses d'un facteur
   trois, et le repère f₀ posé au mauvais endroit sur la courbe.

   CE QUI EST ÉPROUVÉ ICI : changer d'unité GARDE LE NOMBRE ÉCRIT. On corrige
   l'unité de ce qu'on vient de taper : 868 passé de MHz en GHz vaut 868 GHz.
   ========================================================================== */
T("changer d'unité garde le nombre écrit et le relit dans la nouvelle unité",()=>{
  /* ON PASSE PAR LES CHAMPS, parce que c'est par là que passe l'utilisateur :
     `simSaisie()` lit le DOM et le DOM l'emporte sur `SIM.saisie`. */
  const ch=id=>document.getElementById(id);
  SIM.saisie.unite="MHz"; SIM.saisie.uniteBande1="MHz"; SIM.saisie.uniteBande2="MHz";
  ch("simFc").value="868"; ch("simF1").value="100"; ch("simF2").value="1000000";
  simSaisie();
  if(SIM.saisie.fc!==868e6)
    throw new Error("868 en MHz vaut 868 MHz, pas "+SIM.saisie.fc+" Hz");
  simUniteChanger("GHz","fc");
  if(SIM.saisie.unite!=="GHz")throw new Error("l'unité doit avoir changé");
  if(ch("simFc").value!=="868")
    throw new Error("le champ doit garder 868 : « "+ch("simFc").value+" »");
  if(SIM.saisie.fc!==868e9)
    throw new Error("868 en GHz vaut 868 GHz, pas "+SIM.saisie.fc+" Hz");
  /* LA BANDE NE BOUGE PAS, ni son unité : les listes sont indépendantes. */
  if(SIM.saisie.f1!==1e8||SIM.saisie.f2!==1e12)
    throw new Error("la bande ne doit pas bouger");
  if(SIM.saisie.uniteBande1!=="MHz" || SIM.saisie.uniteBande2!=="MHz")
    throw new Error("l'unité de la bande a suivi celle de f₀");
  /* L'aller-retour retombe où il était. */
  simUniteChanger("MHz","fc");
  if(SIM.saisie.fc!==868e6)throw new Error("aller-retour : "+SIM.saisie.fc);
  /* Une unité inconnue ne fait rien plutôt que de poser un facteur absent :
     `simUnite()` retomberait sur GHz et multiplierait par un milliard. */
  simUniteChanger("parsecs","fc");
  if(SIM.saisie.unite!=="MHz")throw new Error("une unité inconnue est refusée");
});

T("les quatre unités portent le bon facteur, et GHz reste le défaut",()=>{
  const attendu={Hz:1, kHz:1e3, MHz:1e6, GHz:1e9};
  for(const u of SIM_UNITES)
    if(u.f!==attendu[u.cle])throw new Error(u.cle+" vaut "+u.f);
  SIM.saisie.unite="GHz";
  if(simUnite().cle!=="GHz")throw new Error("le défaut est le gigahertz");
  /* Une division par un milliard laisse des décimales parasites ; le champ
     doit montrer 0,868, pas 0,8680000000000001. */
  if(simNbLibre(868e6/1e9)!=="0,868")
    throw new Error("écriture du champ : "+simNbLibre(868e6/1e9));
});

/* ==========================================================================
   LES DEUX BOUTS DE LA CHAÎNE
   --------------------------------------------------------------------------
   Le panneau nomme ses ports avec `bout()`. « Port 1 sur la pastille J1.1 » se
   vérifie sans quitter la fiche ; un couple de coordonnées oblige à aller
   regarder la carte, et c'est cette vérification-là qu'on saute.
   ========================================================================== */
T("le bout de la chaîne nomme la pastille et son composant",()=>{
  carte({composants:[{ref:"J1", c:0, x:0, y:0, r:0, m:0,
                      pads:[{x:X1, y:Y, r:0, m:0, ps:"P1", pin:"1", n:0}]}],
         padstacks:{P1:{pad:0.8, pads:[{c:"Top", d:0.8}]}}});
  const obj={layer:simRangCu(0)};
  const t=SIM_IPC.bout([X1,Y],obj);
  if(!/J1[.]1/.test(t))throw new Error("la pastille doit être nommée : « "+t+" »");
  /* Loin de tout cuivre on ne dit RIEN, plutôt que d'attraper la pastille la
     plus proche : un nom faux est pire qu'une coordonnée seule. */
  if(SIM_IPC.bout([X2,Y],obj)!=="")
    throw new Error("l'autre bout ne porte aucune pastille");
  /* Une couche qui n'est pas celle de la pastille ne la voit pas : la même
     coordonnée sur le plan du dessous n'est pas la même chose. */
  if(SIM_IPC.bout([X1,Y],{layer:simRangCu(1)})!=="")
    throw new Error("la pastille est sur Top, pas sur Bottom");
});


/* ==========================================================================
   LA CHUTE CONTINUE : le cuivre d'une carte LIVREE
   --------------------------------------------------------------------------
   Le solveur a ses propres etalons (rust/dc_solver/tests/banc_dc.rs, contre rho L/(W t)).
   Ce qui se joue ici est l'autre moitie : ce que la visionneuse LUI ENVOIE.
   Un solveur juste nourri d'un mauvais cuivre rend un mauvais chiffre, et rien
   dans le panneau ne le dirait.
   ========================================================================== */

/* Une carte a deux couches, deux pastilles traversantes du meme net, une piste
   par couche et un percage au milieu : le courant DOIT changer de couche. */
function dcCarteIpc(opts){
  opts=opts||{};
  const r=carte({
    nets:["VDD","GND"],
    piste:{c:0, n:0, w:0.5, p:[10,20, 30,20]},
    formes:{rond:{t:"CIRCLE", d:1.4}},
    padstacks:{PS:{pad:1.4, pads:[{c:"Top", d:1.4, f:"rond"},
                                  {c:"Bottom", d:1.4, f:"rond"}]}},
    pads:[{ps:"PS", x:10, y:20, n:0, pin:1},
          {ps:"PS", x:50, y:20, n:0, pin:2}],
    percages:opts.percages||[{x:30, y:20, d:0.4, p:"PLATED", n:0}]
  });
  /* La seconde piste, sur la couche du bas. `carte()` n'en pose qu'une. */
  V.modele.pistes.push({c:1, n:0, w:0.5, p:[30,20, 50,20]});
  mdlCharger(V.modele);
  ltPreparer();
  SIM_IPC.dcOublier();
  return r;
}
function dcBorneIpc(role,x,y){
  SIM_IPC.dcChoisir(role);
  simDCClic(x,y);
}

T("chute DC : sans empilage pret, un refus qui dit ou aller",()=>{
  dcCarteIpc();
  const garde=LT.pret;
  try{
    LT.pret=false;
    const r=SIM_IPC.cuivreDC();
    if(!r.erreur)throw new Error("calcul lance sans empilage");
    if(!/[Ee]mpilage/.test(r.erreur))throw new Error("refus muet : "+r.erreur);
    if(!/La carte/.test(r.conseil||""))
      throw new Error("le refus ne dit pas ou completer : "+r.conseil);
  }finally{LT.pret=garde;}
});

T("chute DC : sans les deux bornes, un refus explicite",()=>{
  dcCarteIpc();
  const r=SIM_IPC.cuivreDC();
  if(!r.erreur)throw new Error("aucun refus sans borne");
  if(!/au moins une source et une charge/.test(r.erreur))
    throw new Error("refus muet : "+r.erreur);
});

T("chute DC : le clic prend la pastille et la nomme par son net",()=>{
  dcCarteIpc();
  dcBorneIpc("source",10,20);
  const B=SIM_IPC.dcBornes();
  if(B.length!==1)throw new Error(B.length+" borne(s) apres un clic");
  if(B[0].net!=="VDD")throw new Error("net faux : "+B[0].net);
  if(B[0].role!=="source")throw new Error("role faux : "+B[0].role);
  if(B[0].couche!==0)throw new Error("couche fausse : "+B[0].couche);
});

T("chute DC : un clic loin de tout ne pose rien",()=>{
  dcCarteIpc();
  dcBorneIpc("source",5,38);
  if(SIM_IPC.dcBornes().length)
    throw new Error("une borne posee la ou il n'y a pas de pastille");
});

T("chute DC : le cuivre part sur les DEUX couches, avec son epaisseur",()=>{
  dcCarteIpc();
  dcBorneIpc("source",10,20);
  dcBorneIpc("charge",50,20);
  const r=SIM_IPC.cuivreDC();
  if(r.erreur)throw new Error("refus inattendu : "+r.erreur);
  const couches=[...new Set(r.polygones.map(g=>g.couche))].sort();
  if(couches.join()!=="0,1")
    throw new Error("couches envoyees : "+couches.join()+" au lieu de 0,1");
  for(const g of r.polygones){
    if(g.net!=="VDD")throw new Error("cuivre d'un autre net : "+g.net);
    if(!(g.epaisseur>0))throw new Error("epaisseur nulle sur la couche "+g.couche);
    if(Math.abs(g.epaisseur-LT.cu[g.couche].ep)>1e-12)
      throw new Error("epaisseur "+g.epaisseur+" au lieu de "+
                      LT.cu[g.couche].ep);
  }
});

T("chute DC : le percage part comme un tube, entre couches voisines",()=>{
  dcCarteIpc();
  dcBorneIpc("source",10,20);
  dcBorneIpc("charge",50,20);
  const r=SIM_IPC.cuivreDC();
  const tubes=r.vias.filter(v=>/^T\d/.test(v.repere));
  if(!tubes.length)throw new Error("aucun tube : le courant ne peut pas "+
                                   "changer de couche");
  for(const v of tubes){
    if(Math.abs(v.couche_b-v.couche_a)!==1)
      throw new Error("liaison non contigue : "+v.couche_a+"→"+v.couche_b);
    if(!(v.hauteur>0))throw new Error("hauteur nulle");
    if(v.net!=="VDD")throw new Error("le tube a perdu son net");
  }
  /* LE FICHIER NE DIT PAS LA PORTEE d'un percage : on le suppose traversant,
     et il faut que le panneau le DISE plutot que de le taire. */
  if(!(r.notes||[]).some(t=>/TRAVERSANT/.test(t)))
    throw new Error("l'hypothese de percage traversant n'est pas dite : "+
                    (r.notes||[]).join(" | "));
});

/* ==========================================================================
   LA PORTEE DU PERCAGE — QUATRE COUCHES, PARCE QU'A DEUX ON NE VOIT RIEN
   --------------------------------------------------------------------------
   Sur une carte deux couches, un via ne peut etre que traversant : le defaut
   et la verite se confondent, et l'essai ne prouverait rien. A quatre, un
   borgne 1-2 doit poser UNE liaison la ou l'hypothese traversante en posait
   TROIS -- deux resistances en serie de trop, et deux chemins verticaux qui
   n'existent pas.

   Le cuivre du net est present sur les quatre couches au droit du trou : c'est
   le cas qui piege, parce que le code d'avant en concluait que le trou les
   relie toutes.
   ========================================================================== */
function dcCarte4Ipc(percages){
  const pistes=[0,1,2,3].map(c=>({c:c, n:0, w:0.5, p:[10,20, 40,20]}));
  carte({
    nets:["VDD","GND"],
    piste:pistes[0],
    pistes:pistes,
    couches:["Top","In1","In2","Bottom"],
    empilage:[
      {nom:"Top",    seq:1, ep:0.035, type:"CONDUCTOR"},
      {nom:"D1",     seq:2, ep:0.2,   type:"DIELECTRIC", dk:"4.3", df:"0.02"},
      {nom:"In1",    seq:3, ep:0.035, type:"CONDUCTOR"},
      {nom:"D2",     seq:4, ep:0.4,   type:"DIELECTRIC", dk:"4.3", df:"0.02"},
      {nom:"In2",    seq:5, ep:0.035, type:"CONDUCTOR"},
      {nom:"D3",     seq:6, ep:0.2,   type:"DIELECTRIC", dk:"4.3", df:"0.02"},
      {nom:"Bottom", seq:7, ep:0.035, type:"CONDUCTOR"}
    ],
    percages:percages
  });
  ltPreparer();
  SIM_IPC.dcOublier();
  /* Pas de pastille sur cette carte : les bornes se posent a la main, comme
     dans l'essai des decoupes de plan. */
  SIM_DCB.bornes=[
    {role:"source", nom:"A", x:10, y:20, couche:0, net:"VDD", d:1, valeur:3.3},
    {role:"charge", nom:"B", x:40, y:20, couche:3, net:"VDD", d:1, valeur:1}
  ];
  return SIM_IPC.cuivreDC.call({dcBornes:()=>SIM_DCB.bornes});
}

T("chute DC : sans portee declaree, le trou relie tout et le dit",()=>{
  const r=dcCarte4Ipc([{x:30, y:20, d:0.4, p:"PLATED", n:0}]);
  if(r.erreur)throw new Error("refus inattendu : "+r.erreur);
  const en30=r.vias.filter(v=>Math.abs(v.x-30)<1e-6);
  if(en30.length!==3)
    throw new Error(en30.length+" liaison(s) au lieu de 3 sur quatre couches");
  if(!(r.notes||[]).some(t=>/TRAVERSANT/.test(t)))
    throw new Error("l'hypothese n'est pas dite : "+(r.notes||[]).join(" | "));
  if((r.notes||[]).some(t=>/PORT[ÉE]E d/i.test(t)))
    throw new Error("une portee declaree est annoncee alors qu'il n'y en a pas");
});

T("chute DC : une portee declaree borne le tube, et le cuivre au-dela n'est pas relie",()=>{
  /* LE CAS QUI COMPTE : un borgne Top -> In1 sur une carte qui porte du cuivre
     du meme net sur les quatre couches. `sa` / `sb` sont des index de COUCHE
     du modele -- ici 0 et 1 dans ["Top","In1","In2","Bottom"]. */
  const r=dcCarte4Ipc([{x:30, y:20, d:0.4, p:"PLATED", n:0,
                        sa:0, sb:1, ss:"calque"}]);
  if(r.erreur)throw new Error("refus inattendu : "+r.erreur);
  const en30=r.vias.filter(v=>Math.abs(v.x-30)<1e-6);
  if(en30.length!==1)
    throw new Error(en30.length+" liaison(s) au lieu d'une pour un borgne 1-2");
  const v=en30[0];
  if(v.couche_a!==0||v.couche_b!==1)
    throw new Error("le borgne relie "+v.couche_a+"→"+v.couche_b);
  /* LA HAUTEUR SUIT LA PORTEE : le premier intervalle seul, pas la carte. */
  if(Math.abs(v.hauteur-simDCHauteurIpc(0,1))>1e-9)
    throw new Error("hauteur "+v.hauteur+" au lieu de "+simDCHauteurIpc(0,1));
  const notes=(r.notes||[]).join(" | ");
  if(!/PORT[ÉE]E d[ée]clar/i.test(notes))
    throw new Error("la portee lue n'est pas dite : "+notes);
  if(/TRAVERSANT/.test(notes))
    throw new Error("le trou est encore annonce traversant : "+notes);
  /* LES ANNEAUX HORS PORTEE SONT COMPTES : du cuivre du net existe sur In2 et
     Bottom au droit du trou, et il n'est PAS raccorde par lui. Le taire
     laisserait croire que le trou ne rencontre rien la-bas. */
  if(!/hors de la port[ée]e/i.test(notes))
    throw new Error("le cuivre hors portee n'est pas signale : "+notes);
});

T("chute DC : une portee vers une couche hors empilage est ignoree, pas devinee",()=>{
  /* Une portee a moitie resolue vaudrait moins que rien : elle bornerait le
     tube n'importe ou. On retombe sur l'hypothese traversante, QUI NE PERD
     AUCUN CHEMIN, et on le dit. */
  const r=dcCarte4Ipc([{x:30, y:20, d:0.4, p:"PLATED", n:0,
                        sa:0, sb:99, ss:"calque"}]);
  const en30=r.vias.filter(v=>Math.abs(v.x-30)<1e-6);
  if(en30.length!==3)
    throw new Error(en30.length+" liaison(s) : la portee douteuse a ete suivie");
  if(!(r.notes||[]).some(t=>/TRAVERSANT/.test(t)))
    throw new Error("le repli n'est pas dit : "+(r.notes||[]).join(" | "));
});

/* ==========================================================================
   LES PLANS : UN CHEMIN PAR CONTOUR
   --------------------------------------------------------------------------
   evenodd N'EST PAS UNE UNION, c'est un OU EXCLUSIF -- et tous les contours de
   plans d'une couche etaient verses dans UN SEUL Path2D rempli en evenodd.
   Trois defauts visibles a l'oeil, tous du meme mecanisme :

     · deux DEGAGEMENTS qui se recouvrent -- le cas ordinaire d'un connecteur a
       broches serrees -- se rendent mutuellement leur cuivre : la lentille
       commune se remplit, et un anneau de cuivre apparait entre deux pastilles
       la ou le fondeur n'en a pas laisse ;
     · deux ILOTS de plan qui se recouvrent s'annulent : leur intersection
       devient un TROU, avec le contour de l'intersection pour forme ;
     · le degagement d'un contour, s'il traverse un autre contour, cesse d'etre
       un trou.

   LA BONNE GRANULARITE EST LE CONTOUR : dedans, evenodd fait le trou qu'il
   faut (un degagement est INCLUS dans son exterieur) ; dehors, deux `fill()`
   successifs sont une union.
   ========================================================================== */
T("plans : un chemin par contour, et non un seul pour toute la couche",()=>{
  const carre=(x0,y0,x1,y1)=>[x0,y0, x1,y0, x1,y1, x0,y1];
  /* Deux ilots qui SE RECOUVRENT, chacun avec son degagement. C'est la
     geometrie qui produisait un trou noir a l'intersection. */
  const plans=[{c:0, n:0, g:[
    {o:carre(0,0,20,20), t:[carre(4,4,6,6)]},
    {o:carre(10,0,30,20), t:[carre(24,4,26,6)]}
  ]}];
  const out=mdlPlansDans(plans);
  if(!Array.isArray(out))
    throw new Error("les plans sortent encore en un seul chemin : evenodd y "+
                    "ferait un OU exclusif entre contours");
  if(out.length!==2)
    throw new Error(out.length+" chemin(s) au lieu d'un par contour");
  /* CHAQUE CHEMIN NE PORTE QUE SON CONTOUR : quatre sommets d'exterieur et
     quatre de degagement, et pas ceux du voisin. Le stub de Path2D enregistre
     ses points, ce qui rend la verification exacte. */
  for(const p of out)
    if(p.pts.length!==8)
      throw new Error("un chemin porte "+p.pts.length+" sommets au lieu de 8 :"+
                      " il a ramasse ceux d'un autre contour");
  /* ET LE CHEMIN DU PREMIER CONTOUR EST BIEN LE PREMIER : l'ordre est celui du
     fichier, et c'est celui dans lequel le cuivre se pose. */
  if(out[0].pts[0][0]!==0||out[1].pts[0][0]!==10)
    throw new Error("les contours sont melanges");
  /* RIEN A DESSINER REND NULL, pas un tableau vide : le rendu teste `if
     (chemins.plans)` et un tableau vide est VRAI -- il entrerait dans la
     boucle pour rien a chaque image. */
  if(mdlPlansDans([])!==null)throw new Error("un tableau pour rien");
  if(mdlPlansDans(null)!==null)throw new Error("un tableau sans plans");
  /* UN CONTOUR SANS EXTERIEUR EXPLOITABLE EST ECARTE : trois nombres ne font
     pas un polygone, et `moveTo` sur un tableau court poserait un NaN. */
  if(mdlPlansDans([{c:0,n:0,g:[{o:[0,0,1,1]}]}])!==null)
    throw new Error("un contour a deux sommets a ete garde");
});

T("plans : le cuivre d'un net mis en evidence suit la meme regle",()=>{
  /* La mise en evidence construisait son propre chemin unique, avec le meme
     defaut : surligner un plan de masse trouait sa propre surface la ou deux
     ilots se recouvrent. */
  const carre=(x0,y0,x1,y1)=>[x0,y0, x1,y0, x1,y1, x0,y1];
  carte({
    nets:["GND"],
    piste:{c:0, n:0, w:0.4, p:[10,20, 20,20]},
    plans:[{c:0, n:0, g:[{o:carre(0,0,20,20), t:[]},
                         {o:carre(10,0,30,20), t:[]}]}]
  });
  V.net=0;
  const g=mdlCheminsNet(0,mdlMevTout());
  if(!g.plans)throw new Error("aucune surface mise en evidence");
  if(!Array.isArray(g.plans))
    throw new Error("la mise en evidence garde un chemin unique");
  if(g.plans.length!==2)
    throw new Error(g.plans.length+" chemin(s) au lieu de deux");
});

T("chute DC : les formes ecartees NOMMENT leur couche",()=>{
  /* « 90 forme(s) ecartee(s) » ne se corrige pas : il faut savoir LAQUELLE des
     couches manque a l'empilage de calcul pour aller la completer -- et le
     compte par couche dit s'il s'agit d'un oubli (une couche de cuivre
     entiere absente) ou du cas normal : du cuivre sur une couche technique,
     qui n'a rien a faire dans un reseau resistif. */
  const pistes=[{c:0,n:0,w:0.5,p:[10,20, 40,20]},
                {c:1,n:0,w:0.5,p:[10,22, 40,22]},
                {c:1,n:0,w:0.5,p:[10,24, 40,24]}];
  carte({
    nets:["VDD","GND"],
    piste:pistes[0], pistes:pistes,
    /* La couche 1 est dans `couches` mais PAS dans l'empilage : c'est
       exactement le cas qui ecarte des formes. */
    couches:["Top","Masque","Bottom"],
    empilage:[
      {nom:"Top",    seq:1, ep:0.035, type:"CONDUCTOR"},
      {nom:"D1",     seq:2, ep:0.2,   type:"DIELECTRIC", dk:"4.3"},
      {nom:"Bottom", seq:3, ep:0.035, type:"CONDUCTOR"}
    ]
  });
  ltPreparer();
  SIM_IPC.dcOublier();
  SIM_DCB.bornes=[
    {role:"source", nom:"A", x:10, y:20, couche:0, net:"VDD", d:1, valeur:3.3},
    {role:"charge", nom:"B", x:40, y:20, couche:0, net:"VDD", d:1, valeur:1}
  ];
  const r=SIM_IPC.cuivreDC.call({dcBornes:()=>SIM_DCB.bornes});
  if(r.erreur)throw new Error("refus inattendu : "+r.erreur);
  const n=(r.notes||[]).find(t=>/ecart|écart/.test(t))||"";
  if(!n)throw new Error("aucune note sur les formes ecartees");
  if(!/Masque/.test(n))
    throw new Error("la note ne nomme pas la couche : "+n);
  if(!/\(2\)/.test(n))
    throw new Error("la note ne dit pas combien par couche : "+n);
  if(!/empilage/.test(n))
    throw new Error("la note ne dit pas quoi faire : "+n);
});

T("chute DC : la portee sert aussi au chemin de retour, dans le bon sens",()=>{
  /* LE SENS DE L'ERREUR S'INVERSE ICI, et c'est pour cela que la portee y
     compte encore plus. Cote solveur DC, un borgne pris pour traversant rend
     une resistance SURESTIMEE -- le cote prudent. Cote chemin de retour, il
     fait passer pour REFERMEE une boucle qui reste ouverte : ca rassure. */
  dcCarte4Ipc([]);
  const p=simXtPortee({sa:0, sb:1, ss:"calque"});
  if(!p.declaree)throw new Error("la portee lue n'est pas reconnue");
  if(p.a!==simRangCu(0)||p.b!==simRangCu(1))
    throw new Error("portee envoyee "+p.a+"→"+p.b);
  const q=simXtPortee({});
  if(q.declaree)throw new Error("une portee absente se declare lue");
  if(q.a!==simRangCu(0)||q.b!==simRangCu(3))
    throw new Error("le repli ne couvre pas la carte : "+q.a+"→"+q.b);
  /* ET LE COMPTE : la note d'optimisme ne doit parler QUE des supposes. Zero
     suppose, pas de note -- l'ecrire quand meme apprendrait a ne plus la
     lire. */
  if(simXtPorteesSupposees([{portee_declaree:true},
                            {portee_declaree:true}])!==0)
    throw new Error("des supposes comptes la ou il n'y en a pas");
  if(simXtPorteesSupposees([{portee_declaree:true},{}])!==1)
    throw new Error("un suppose n'est pas compte");
});

T("chute DC : les cotes thermiques viennent de l'empilage, pas d'un repli",()=>{
  /* LE SOLVEUR NE LIT PLUS L'ECHAUFFEMENT SUR UNE CHARTE : il resout
     l'etalement dans le stratifie, et il lui faut deux cotes que seul
     l'empilage porte. Sur la carte a quatre couches ci-dessus : trois
     intervalles de 0,2 + 0,4 + 0,2 = 0,8 mm de dielectrique. */
  const r=dcCarte4Ipc([]);
  const th=r.thermique;
  if(!th)throw new Error("aucune cote thermique envoyee");
  if(Math.abs(th.epaisseur_stratifie-0.8)>1e-9)
    throw new Error("stratifie : "+th.epaisseur_stratifie+" mm au lieu de 0,8");
  /* AUCUN PLAN SUR CETTE CARTE : quatre pistes, rien qui couvre. Le cuivre
     etaleur doit donc etre NUL -- un repli optimiste inventerait un plan de
     masse et rendrait une temperature plus basse que la verite, ce qui est
     l'erreur du cote qui rassure. */
  if(th.cuivre_etaleur>1e-12)
    throw new Error("un cuivre etaleur invente : "+th.cuivre_etaleur);
  /* λ N'EST PAS FOURNI : « FR-4 » ne donne pas une conductivite thermique, il
     la suggere. Le poser ici la ferait passer pour une cote lue ; on laisse le
     solveur mettre son repli et l'ANNONCER comme suppose. */
  if(th.k_stratifie!=null)
    throw new Error("un lambda est fourni alors qu'aucun fichier ne le porte");

  /* AVEC UN PLAN, il doit remonter. Une zone qui couvre la carte sur la couche
     du bas : `ltPreparer` en fait un plan, et le meme taux qui decide d'une
     masse de reference decide de l'ailette. */
  carte({
    nets:["VDD","GND"],
    piste:{c:0, n:0, w:0.5, p:[10,20, 40,20]},
    couches:["Top","Bottom"],
    plans:[{c:1, n:1, g:[{o:CONTOUR, t:[]}]}]
  });
  ltPreparer();
  const th2=simDCThermiqueIpc();
  if(!(th2.cuivre_etaleur>0.03))
    throw new Error("le plan n'etale pas : "+th2.cuivre_etaleur);
  /* ET OU IL EST : la distance au plan, par couche, et le bord de la carte. */
  const h=simDCHauteurIpc(0,1);
  if(Math.abs(th2.distance_plan[0]-h)>1e-9||th2.distance_plan[1]!==null)
    throw new Error("distance au plan : "+JSON.stringify(th2.distance_plan));
  if(!(th2.carte[2]>th2.carte[0]&&th2.carte[3]>th2.carte[1]))
    throw new Error("bord de la carte : "+th2.carte);
});

T("carte DC : cet outil PROPOSE la couche de la charge, il ne l'impose plus",()=>{
  /* CE QUI NE MARCHAIT PAS. La visionneuse affiche toutes les couches et n'a
     pas de couche active : elle prenait celle de la premiere CHARGE, et rien
     d'autre. Sur un rail qui traverse la carte -- le cas ordinaire d'un calcul
     de chute --, la couche ou ca chauffe n'est presque jamais celle-la, et il
     fallait effacer les bornes et les reposer dans un autre ordre pour la
     voir, ce qui relance le calcul pour rien. */
  dcCarte4Ipc([]);
  SIM_DCB.bornes=[
    {role:"source", nom:"A", x:10, y:20, couche:0, net:"VDD", d:1, valeur:3.3},
    {role:"charge", nom:"B", x:40, y:20, couche:3, net:"VDD", d:1, valeur:1}
  ];
  if(SIM_IPC.dcCoucheProposee()!==3)
    throw new Error("la charge n'est pas proposee : "+
                    SIM_IPC.dcCoucheProposee());
  if(SIM_IPC.dcNomCouche(3)!=="Bottom")
    throw new Error("la couche n'est pas nommee : "+SIM_IPC.dcNomCouche(3));
  const garde=SIM.dcImages, gardeC=SIM.dcCouche;
  try{
    SIM.dcImages={images:new Map([[0,{}],[3,{}]]), vmin:0, vmax:1,
                  quoi:"echauffement"};
    SIM.dcCouche=null;
    if(simDCCoucheVue()!==3)
      throw new Error("sans choix, la proposition n'est pas suivie : "+
                      simDCCoucheVue());
    SIM.dcCouche=0;
    if(simDCCoucheVue()!==0)
      throw new Error("le choix de la fiche n'est pas suivi : "+
                      simDCCoucheVue());
  }finally{SIM.dcImages=garde;SIM.dcCouche=gardeC;}
});

T("chute DC : un percage NON metallise ne conduit rien, et c'est dit",()=>{
  dcCarteIpc({percages:[{x:30, y:20, d:0.4, p:"NON_PLATED", n:0}]});
  dcBorneIpc("source",10,20);
  dcBorneIpc("charge",50,20);
  const r=SIM_IPC.cuivreDC();
  /* Les tubes des PASTILLES traversantes restent, eux : ils sont legitimes.
     Ce qu'on verifie, c'est qu'aucun tube ne s'est pose SUR le trou nu. */
  const en30=r.vias.filter(v=>Math.abs(v.x-30)<1e-6&&Math.abs(v.y-20)<1e-6);
  if(en30.length)
    throw new Error("un trou non metallise a ete monte : "+en30.length);
  if(!(r.notes||[]).some(t=>/non m/.test(t)))
    throw new Error("l'ecart n'est pas dit : "+(r.notes||[]).join(" | "));
});

T("chute DC : un trou NU sous une pastille ne se metallise pas tout seul",()=>{
  /* La regle « pastille sur deux couches donc tube » ne doit pas passer par
     dessus ce que le fichier DIT : un trou declare non metallise n'est pas
     plaque, et les anneaux qu'il traverse ne sont pas joints. */
  dcCarteIpc({percages:[{x:10, y:20, d:0.6, p:"NON_PLATED", n:0}]});
  dcBorneIpc("source",10,20);
  dcBorneIpc("charge",50,20);
  const r=SIM_IPC.cuivreDC();
  const en10=r.vias.filter(v=>Math.abs(v.x-10)<1e-6&&Math.abs(v.y-20)<1e-6);
  if(en10.length)
    throw new Error("la regle de pastille a metallise un trou declare nu");
});

T("chute DC : les decoupes d'un plan partent avec lui, et n'evident que lui",()=>{
  const r0=carte({
    nets:["VDD","GND"],
    piste:{c:0, n:0, w:0.5, p:[10,20, 50,20]},
    plans:[{c:0, n:0, g:[{o:rect(5,10,55,30), t:[rect(28,18,32,22)]}]}]
  });
  ltPreparer();
  SIM_IPC.dcOublier();
  /* Sans pastille, on pose les bornes a la main : ce cas n'eprouve que le
     plan. */
  SIM_DCB.bornes=[
    {role:"source", nom:"A", x:10, y:20, couche:0, net:"VDD", d:1, valeur:3.3},
    {role:"charge", nom:"B", x:50, y:20, couche:0, net:"VDD", d:1, valeur:1}
  ];
  const r=SIM_IPC.cuivreDC.call({dcBornes:()=>SIM_DCB.bornes});
  if(r.erreur)throw new Error("refus inattendu : "+r.erreur);
  /* la piste du meme net traverse la decoupe : un `trou` a part l'effacerait */
  if(r.polygones.some(g=>g.trou))throw new Error("une decoupe part a part : elle evide aussi la piste qui la traverse");
  const plan=r.polygones.filter(g=>g.plan);
  if(plan.length!==1||!plan[0].trous||plan[0].trous.length!==1)throw new Error("le plan n'a pas sa decoupe : "+JSON.stringify(plan));
  if(JSON.stringify(plan[0].trous[0][0])!=="[28,18]")throw new Error("decoupe deplacee : "+JSON.stringify(plan[0].trous[0]));
  if(r.polygones.some(g=>!g.plan&&g.trous))throw new Error("la decoupe du plan est aussi sur la piste");
});

T("chute DC : aucun cuivre du net n'est laisse sans liaison verticale",()=>{
  /* L'INVARIANT QUI COMPTE, ET CE QU'IL A COUTE DE NE PAS L'AVOIR.

     Les cas ci-dessus verifient la FORME de ce qui part -- un tube contigu,
     une hauteur juste, un net conserve. Tous passaient pendant que le
     document, dans son ensemble, etait INCALCULABLE : les pastilles
     traversantes posaient du cuivre sur les deux couches et rien ne les
     joignait, faute d'un percage liste a leur emplacement. Le solveur
     refusait tout -- « 1240 noeuds n'atteignent aucune reference » -- et il
     a fallu lui envoyer le document pour le voir.

     Celui-ci le voit sans serveur : toute couche ou le net pose du cuivre
     doit etre atteignable depuis la couche de la source en suivant les
     liaisons envoyees. C'est le seul cas de cette section qui juge le
     document ENTIER plutot qu'un morceau. */
  dcCarteIpc();
  dcBorneIpc("source",10,20);
  dcBorneIpc("charge",50,20);
  const r=SIM_IPC.cuivreDC();
  if(r.erreur)throw new Error("refus inattendu : "+r.erreur);
  const couches=[...new Set(r.polygones.filter(g=>!g.trou).map(g=>g.couche))];
  const vus=new Set([r.sources[0].couche]);
  for(let passe=0;passe<couches.length+1;passe++)
    for(const v of r.vias){
      if(vus.has(v.couche_a))vus.add(v.couche_b);
      if(vus.has(v.couche_b))vus.add(v.couche_a);
    }
  const orphelines=couches.filter(l=>!vus.has(l));
  if(orphelines.length)
    throw new Error("cuivre sans chemin vertical sur la ou les couches "+
                    orphelines.map(l=>l+1).join(", ")+" : le solveur refusera "+
                    "tout le calcul");
});

T("chute DC : une pastille posee sur deux couches emporte son tube",()=>{
  /* Un padstack qui place du cuivre sur deux conducteurs DECRIT un trou
     metallise : c'est le tube qui joint ses anneaux. Le fichier ne liste pas
     toujours le percage a cet endroit -- il faut donc le deduire, et le DIRE. */
  dcCarteIpc({percages:[]});          // aucun percage liste
  dcBorneIpc("source",10,20);
  dcBorneIpc("charge",50,20);
  const r=SIM_IPC.cuivreDC();
  if(r.erreur)throw new Error("refus inattendu : "+r.erreur);
  if(r.vias.length<2)
    throw new Error("les pastilles traversantes n'ont pas de tube : "+
                    r.vias.length);
  if(!(r.notes||[]).some(t=>/SUPPOS/.test(t)))
    throw new Error("le percage suppose n'est pas annonce : "+
                    (r.notes||[]).join(" | "));
});

T("chute DC : un percage sous une pastille ne compte qu'une fois",()=>{
  /* Un percage tombe presque toujours SOUS une pastille. Le compter deux fois
     mettrait deux resistances en parallele la ou il n'y a qu'un tube, et la
     chute ressortirait trop faible -- du cote qui rassure. */
  dcCarteIpc({percages:[{x:10, y:20, d:0.6, p:"PLATED", n:0},
                        {x:30, y:20, d:0.4, p:"PLATED", n:0}]});
  dcBorneIpc("source",10,20);
  dcBorneIpc("charge",50,20);
  const r=SIM_IPC.cuivreDC();
  const en10=r.vias.filter(v=>Math.abs(v.x-10)<1e-6&&Math.abs(v.y-20)<1e-6);
  if(en10.length!==1)
    throw new Error(en10.length+" tubes au meme endroit : le percage et la "+
                    "pastille ont ete comptes chacun de leur cote");
  /* Et c'est le percage DU FICHIER qui gagne sur le repli. */
  if(Math.abs(en10[0].percage-0.6)>1e-9)
    throw new Error("le percage suppose l'emporte sur celui du fichier : "+
                    en10[0].percage);
});

T("chute DC : une piste rend un quadrilatere par segment, allonge aux bouts",()=>{
  const g=simDCPolysPisteIpc({p:[0,0, 10,0], w:1},1);
  if(g.length!==1)throw new Error(g.length+" morceaux pour un segment");
  const xs=g[0].map(p=>p[0]), ys=g[0].map(p=>p[1]);
  if(Math.abs(Math.min.apply(null,xs)+0.5)>1e-9)
    throw new Error("bout non allonge : x min = "+Math.min.apply(null,xs));
  if(Math.abs(Math.max.apply(null,ys)-0.5)>1e-9)
    throw new Error("largeur fausse : y max = "+Math.max.apply(null,ys));
  const b=simDCPolysPisteIpc({p:[0,0, 10,0, 10,10], w:1},1);
  if(b.length!==2)throw new Error("une ligne brisee de deux segments rend "+
                                  b.length+" morceaux");
});

T("chute DC : le pouce se convertit en millimetres",()=>{
  /* LE DOCUMENT D'ECHANGE EST EN MILLIMETRES, toujours. Une carte en pouces
     dont le cuivre partirait tel quel serait 25,4 fois trop petite, et sa
     resistance 25,4 fois trop faible -- du cote qui rassure. */
  const g=simDCPolysPisteIpc({p:[0,0, 1,0], w:0.1},simKUnite());
  const avant=Math.max.apply(null,g[0].map(p=>p[0]));
  V.unite="in";
  const h=simDCPolysPisteIpc({p:[0,0, 1,0], w:0.1},simKUnite());
  const apres=Math.max.apply(null,h[0].map(p=>p[0]));
  V.unite="mm";
  if(Math.abs(apres-avant*25.4)>1e-9)
    throw new Error("le pouce ne vaut pas 25,4 mm ici : "+apres+" contre "+
                    (avant*25.4));
});

T("chute DC : une forme de pastille ronde rend un polygone place et tourne",()=>{
  V.modele={formes:{rond:{t:"CIRCLE", d:2}}, formesuser:{}};
  const g=simDCPadPolysIpc({forme:"rond", x:5, y:7, rot:0, mir:0, d:2},1);
  if(g.plein.length!==1)throw new Error("aucun contour");
  const xs=g.plein[0].map(p=>p[0]), ys=g.plein[0].map(p=>p[1]);
  const cx=(Math.min.apply(null,xs)+Math.max.apply(null,xs))/2;
  const cy=(Math.min.apply(null,ys)+Math.max.apply(null,ys))/2;
  if(Math.abs(cx-5)>1e-9||Math.abs(cy-7)>1e-9)
    throw new Error("centre en "+cx+" ; "+cy+" au lieu de 5 ; 7");
  if(Math.abs(Math.max.apply(null,xs)-6)>1e-9)
    throw new Error("rayon faux : x max = "+Math.max.apply(null,xs));
});

T("chute DC : un rectangle tourne de 90 degres echange ses cotes",()=>{
  V.modele={formes:{r:{t:"RECTCENTER", w:4, h:2}}, formesuser:{}};
  const d=simDCPadPolysIpc({forme:"r", x:0, y:0, rot:0, mir:0},1).plein[0];
  const t=simDCPadPolysIpc({forme:"r", x:0, y:0, rot:90, mir:0},1).plein[0];
  const larg=a=>Math.max.apply(null,a.map(p=>p[0]))-
                Math.min.apply(null,a.map(p=>p[0]));
  const haut=a=>Math.max.apply(null,a.map(p=>p[1]))-
                Math.min.apply(null,a.map(p=>p[1]));
  if(Math.abs(larg(d)-4)>1e-9||Math.abs(haut(d)-2)>1e-9)
    throw new Error("droit : "+larg(d)+" x "+haut(d));
  if(Math.abs(larg(t)-2)>1e-9||Math.abs(haut(t)-4)>1e-9)
    throw new Error("tourne : "+larg(t)+" x "+haut(t));
});

T("chute DC : la couche peinte est celle de la charge",()=>{
  SIM_DCB.bornes=[];
  if(simDCCoucheVue()!==-1)
    throw new Error("une couche est peinte sans borne");
  SIM_DCB.bornes=[{role:"source", couche:1},{role:"charge", couche:0}];
  if(simDCCoucheVue()!==0)
    throw new Error("couche peinte : "+simDCCoucheVue()+" au lieu de 0");
  SIM_DCB.bornes=[];
});


function xm0(){return (X1+X2)/2;}

/* ==========================================================================
   LES COTES DU VIA PARTENT AVEC LA SÉLECTION
   --------------------------------------------------------------------------
   MÊME BESOIN QUE DANS L'ÉDITEUR, SOURCE PLUS PAUVRE. Le serveur chiffrait le
   via sur des replis — 0,3 mm de perçage, 2,5 fois cela en pastille — parce que
   les deux pages ne les envoyaient pas. L'IPC-2581, lui, porte des TROUS d'un
   côté et des PASTILLES de l'autre : c'est à nous de les rapprocher par leur
   position, exactement comme le fait déjà le chemin DC.

   TROIS CAS, ET LE TROISIÈME EST LE PLUS IMPORTANT : un trou déclaré NON
   métallisé ne joint rien, et l'accrocher donnerait une liaison là où le
   fichier dit qu'il n'y en a pas.
   ========================================================================== */

/* Une liaison qui change de couche au milieu, et de quoi la réaliser. */
function carteVia(opts){
  opts=opts||{};
  const xm=(X1+X2)/2;
  const c=carte({
    percages:opts.percages||[],
    pads:opts.pads||[],
    padstacks:opts.padstacks||{}
  });
  /* Deux pistes : couche 0 jusqu'au milieu, couche 1 ensuite. */
  c.modele.pistes=[{c:0, n:0, w:W, p:[X1,Y, xm,Y]},
                   {c:1, n:0, w:W, p:[xm,Y, X2,Y]}];
  mdlCharger(c.modele);
  V.net=0;
  SIM.refCle=null; SIM.refAuto=true; SIM.ref=null;
  return xm;
}

/* Une pastille traversante : le padstack la pose sur les deux cuivres, et
   c'est `mdlPadPlace` qui en fait des pastilles POSÉES avec leur diamètre. */
function padTraversante(d){
  return {padstacks:{V1:{pad:d, pads:[{c:"Top", d:d}, {c:"Bottom", d:d}]}},
          pads:[{x:xm0(), y:Y, ps:"V1", n:0}]};
}

T("le via du raccord part avec ses cotes, sur le bon tronçon",()=>{
  const o=padTraversante(0.55);
  o.percages=[{x:xm0(), y:Y, d:0.25, n:0, p:"PTH"}];
  carteVia(o);
  const g=simSegments();
  if(g.envoi.length!==2)
    throw new Error("deux tronçons attendus, "+g.envoi.length);
  /* LE SERVEUR RANGE LA TRANSITION AU RANG DU SECOND TRONÇON : c'est
     `objets[trans["troncon"]]` qu'il relit. */
  if(g.envoi[0].via)
    throw new Error("le via ne doit pas être accroché au tronçon de départ");
  const v=g.envoi[1].via;
  if(!v)throw new Error("le via n'a pas été accroché");
  if(Math.abs(v.drill_diameter-0.25)>1e-9)
    throw new Error("perçage "+v.drill_diameter+" au lieu de 0,25");
  if(Math.abs(v.pad_diameter-0.55)>1e-9)
    throw new Error("pastille "+v.pad_diameter+" au lieu de 0,55");
  if("height" in v)
    throw new Error("la hauteur ne doit pas être envoyée : le serveur la lit "+
                    "dans l'empilage");
});

T("sans perçage déclaré, deux pastilles au même lieu valent un tube",()=>{
  carteVia(padTraversante(0.60));
  const v=simSegments().envoi[1].via;
  if(!v)throw new Error("deux pastilles au même lieu devraient valoir un tube");
  /* La pastille est LUE ; le perçage se déduit, moins un anneau de 0,25 mm de
     part et d'autre — c'est la règle du chemin DC, et on n'en invente pas une
     seconde. */
  if(Math.abs(v.pad_diameter-0.60)>1e-9)
    throw new Error("pastille "+v.pad_diameter+" au lieu de 0,60");
  if(Math.abs(v.drill_diameter-0.10)>1e-9)
    throw new Error("perçage déduit "+v.drill_diameter+" au lieu de 0,10");
});

/* CE QUE « PAS DE VIA IDENTIFIÉ » VEUT DIRE, ET CE QUE ÇA NE VEUT PAS DIRE.
   Le changement de couche existe indépendamment du perçage qu'on sait nommer :
   ses deux tronçons se raccordent quelque part, et ce quelque part suffit à
   mesurer l'écart aux vias de masse. On envoie donc toujours la POSITION et
   les VIAS VOISINS ; ce qui manque, ce sont les COTES, et elles ont leurs
   replis annoncés.

   POURQUOI CE CONTRAT A CHANGÉ. L'ancien n'envoyait rien du tout tant que le
   perçage n'était pas reconnu. Le serveur en concluait « aucun via de masse ne
   referme la boucle » — une affirmation SUR LA CARTE là où on n'avait
   simplement pas cherché, et fausse dès qu'il y a un via de masse à côté, ce
   qui est le cas courant. */
T("un trou NON métallisé ne donne pas de cotes, mais la position part",()=>{
  const o=padTraversante(0.55);
  o.percages=[{x:xm0(), y:Y, d:0.25, n:0, p:"NON_PLATED"}];
  carteVia(o);
  const v=simSegments().envoi[1].via;
  if(!v)throw new Error("le raccord doit partir même sans via identifié");
  if(v.drill_diameter!==undefined)
    throw new Error("un trou nu a été pris pour un via : perçage "+
                    v.drill_diameter);
  if(Math.abs(v.x-xm0())>1e-9)throw new Error("la position ne part pas");
  if(!Array.isArray(v.retours))
    throw new Error("les vias de masse voisins doivent être cherchés quand "+
                    "même : c'est le seul moyen de ne pas conclure à tort");
});

T("un trou nu AILLEURS sur le net n'empêche pas de voir le via",()=>{
  /* L'ORDRE DES DEUX TESTS COMPTAIT, ET IL ÉTAIT INVERSE. « ce trou n'est pas
     métallisé » sortait de la fonction AVANT qu'on ait vérifié qu'il s'agit du
     trou cherché : un seul trou nu quelque part sur le net — une fixation, un
     point de test — rendait le via du raccord invisible, et toute la fiche
     tombait sur des replis. */
  const o=padTraversante(0.55);
  o.percages=[{x:xm0()-8, y:Y+5, d:2.0, n:0, p:"NON_PLATED"},
              {x:xm0(),   y:Y,   d:0.25, n:0, p:"PTH"}];
  carteVia(o);
  const v=simSegments().envoi[1].via;
  if(!v||Math.abs(v.drill_diameter-0.25)>1e-9)
    throw new Error("le via du raccord n'a pas été vu : "+JSON.stringify(v));
});

T("rien au raccord : pas de cotes, mais le raccord part quand même",()=>{
  carteVia({});
  const v=simSegments().envoi[1].via;
  if(!v)throw new Error("le raccord doit partir même sans via identifié");
  if(v.drill_diameter!==undefined||v.pad_diameter!==undefined)
    throw new Error("des cotes ont été inventées là où il n'y a rien");
});

T("l'empilage envoie le net de ses plans",()=>{
  /* SANS LUI, LE VERDICT EST INDÉCIDABLE. Deux plans de NOMS différents ne
     sont pas deux plans de NETS différents : « TOP se réfère à GND, BOT se
     réfère à GND2 » est le cas ordinaire d'une carte quatre couches, qu'un via
     de masse referme. Sans le net, le serveur voyait deux noms différents et
     criait au défaut grave sur toute carte correcte. */
  carte({nets:["N$1","GND"], plans:[plan(1, rect(2,2,58,38), [])]});
  const st=simStackupIpc();
  const cu=st.layers.filter(l=>l.type==="copper");
  const avecNet=cu.filter(l=>l.net==="GND");
  if(!avecNet.length)
    throw new Error("aucune couche de cuivre ne porte le net de son plan : "+
                    JSON.stringify(cu));
});


/* ==========================================================================
   LES VIAS DE MASSE VOISINS, ET CE QUE L'IPC-2581 N'EN DIT PAS
   --------------------------------------------------------------------------
   POURQUOI LES ENVOYER. Un via n'a pas d'inductance à lui seul : c'est la
   BOUCLE qu'il forme avec ses vias de masse qui en porte une. Sans eux, le
   serveur rend la self d'un conducteur seul — un plancher, qui ne dépend pas
   du routage.

   CE QUE LE FORMAT NE PORTE PAS, ET QU'IL FAUT DIRE. Un perçage IPC-2581
   déclare sa position, son diamètre et son net, mais PAS SES COUCHES : rien
   n'y distingue un via traversant d'un via enterré. On les envoie donc en les
   supposant traversants, avec `portee_supposee` — et un via enterré compté
   comme traversant rendrait une inductance trop PETITE, donc flatteuse. C'est
   la raison pour laquelle le drapeau existe, et ces cas le verrouillent.
   ========================================================================== */

/* Une carte avec une masse : un net nommé GND et ses perçages. `refs` la
   retient parce que son nom la désigne — c'est la même règle que le chemin DC. */
function carteViaMasse(trousGnd, opts){
  opts = opts || {};
  const xm = (X1 + X2) / 2;
  const o = padTraversante(0.55);
  o.percages = [{x:xm, y:Y, d:0.25, n:0, p:"PTH"}].concat(
    (trousGnd || []).map(t => ({x:t.x, y:t.y, d:t.d == null ? 0.30 : t.d,
                                n:1, p:t.p || "PTH"})));
  /* IL FAUT DU CUIVRE PLEIN POUR ÊTRE UNE RÉFÉRENCE, même nommé « GND » :
     `simRefCandidatsIpc` refuse un net qui n'a que des pistes. Un plan arrosé,
     donc — et c'est la bonne règle : un net nommé masse qui ne porte aucun
     cuivre n'est pas un chemin de retour. */
  const c = carte({percages:o.percages, pads:o.pads, padstacks:o.padstacks,
                   nets:["N$1", "GND"],
                   plans:[plan(1, rect(2, 2, 58, 38), [])]});
  c.modele.pistes = [{c:0, n:0, w:W, p:[X1,Y, xm,Y]},
                     {c:1, n:0, w:W, p:[xm,Y, X2,Y]}];
  mdlCharger(c.modele);
  V.net = 0;
  SIM.refCle = null; SIM.refAuto = true; SIM.ref = null;
  return xm;
}

T("les vias de masse voisins partent avec le via, portée supposée",()=>{
  const xm = carteViaMasse([{x:(X1+X2)/2 + 0.6, y:Y}]);
  const v = simSegments().envoi[1].via;
  if(!v)throw new Error("aucun via accroché");
  /* LA POSITION DU VIA DE SIGNAL DÉBLOQUE TOUT LE RESTE : sans elle le serveur
     ne peut mesurer aucun écart. */
  if(Math.abs(v.x - xm) > 1e-6 || Math.abs(v.y - Y) > 1e-6)
    throw new Error("la position du via de signal n'est pas envoyée");
  if(!v.retours || v.retours.length !== 1)
    throw new Error("le via de masse voisin n'est pas envoyé ("+
                    ((v.retours||[]).length)+" trouvé(s))");
  const r = v.retours[0];
  if(r.net !== "GND")throw new Error("le net du retour manque : "+r.net);
  if(!r.portee_supposee)
    throw new Error("la portée est supposée traversante et ne le dit pas — un "+
                    "via enterré passerait alors pour un retour valable");
  if(Math.abs(r.x - (xm + 0.6)) > 1e-6)
    throw new Error("la position du retour est fausse : "+r.x);
});

T("un trou de masse NON métallisé ne referme rien",()=>{
  /* MÊME RÈGLE QUE POUR LE VIA DE SIGNAL, et que pour le chemin du courant
     continu : un trou nu ne conduit pas. L'oublier ici ferait compter un trou
     de fixation comme un via de retour. */
  carteViaMasse([{x:(X1+X2)/2 + 0.6, y:Y, p:"NON_PLATED"}]);
  const v = simSegments().envoi[1].via;
  if(v.retours.length)
    throw new Error("un trou nu a été pris pour un via de retour");
});

T("un via de masse hors de portée n'est pas envoyé mais sa distance est notée",()=>{
  const xm = (X1 + X2) / 2;
  carteViaMasse([{x:xm + SIM_RAYON_RETOUR_IPC + 1.0, y:Y}]);
  const v = simSegments().envoi[1].via;
  if(v.retours.length)
    throw new Error("un via au-delà du rayon a été ramassé");
  if(Math.abs((v.retour_hors_rayon_mm || 0) - (SIM_RAYON_RETOUR_IPC + 1.0)) > 0.01)
    throw new Error("la distance du via hors portée n'est pas transmise : " + v.retour_hors_rayon_mm);
});

T("les retours sont rendus du plus proche au plus lointain",()=>{
  const xm = (X1 + X2) / 2;
  carteViaMasse([{x:xm + 2.0, y:Y}, {x:xm + 0.5, y:Y}, {x:xm, y:Y + 1.2}]);
  const v = simSegments().envoi[1].via;
  if(v.retours.length !== 3)
    throw new Error("trois retours attendus, "+v.retours.length);
  const d = v.retours.map(r => Math.hypot(r.x - xm, r.y - Y));
  for(let i = 1; i < d.length; i++)
    if(d[i] < d[i-1] - 1e-9)
      throw new Error("les retours ne sont pas triés : "+d.map(x=>x.toFixed(2)));
});

T("sans net de référence, aucun retour n'est envoyé",()=>{
  /* Un via de masse n'est un retour que si son net est tenu pour une masse.
     Sans référence déclarée, on n'en invente pas une. */
  carteViaMasse([{x:(X1+X2)/2 + 0.6, y:Y}]);
  /* `simRefSet` remet la sélection à l'automatique dès que la CARTE change :
     il faut donc l'appeler une fois — c'est elle qui estampille la carte —
     avant de forcer une liste vide, sinon l'appel suivant la rétablit. */
  simRefSet();
  SIM.refAuto = false; SIM.ref = new Set();
  const v = simSegments().envoi[1].via;
  SIM.refAuto = true; SIM.ref = null;
  if(v.retours.length)
    throw new Error("un via a servi de retour sans référence déclarée");
});

T("les retours de masse déclarés comme pastilles avec trou sont détectés",()=>{
  const xm = (X1 + X2) / 2;
  const o = padTraversante(0.55);
  o.percages = [{x:xm, y:Y, d:0.25, n:0, p:"PTH"}]; // Via signal
  o.padstacks["VIA_GND"] = {pad:0.50, trou:0.20, pads:[{c:"Top", d:0.50}, {c:"Bottom", d:0.50}]};
  o.pads.push({x:xm + 1.2, y:Y, ps:"VIA_GND", n:1}); // Via masse à 1.2 mm sans élément dans percages
  const c = carte({percages:o.percages, pads:o.pads, padstacks:o.padstacks,
                   nets:["N$1", "GND"],
                   plans:[plan(1, rect(2, 2, 58, 38), [])]});
  c.modele.pistes = [{c:0, n:0, w:W, p:[X1,Y, xm,Y]},
                     {c:1, n:0, w:W, p:[xm,Y, X2,Y]}];
  mdlCharger(c.modele);
  V.net = 0;
  const v = simSegments().envoi[1].via;
  if(!v || !v.retours || v.retours.length !== 1)
    throw new Error("le via de masse en pastille traversante n'a pas été détecté ("+
                    ((v && v.retours || []).length)+" trouvé(s))");
  if(Math.abs(v.retours[0].drill_diameter - 0.20) > 1e-6)
    throw new Error("perçage lu faux : "+v.retours[0].drill_diameter);
});

T("un via de masse en zone de vigilance (entre 1.8 et 5.0 mm) est transmis avec le rayon optimal",()=>{
  const xm = (X1 + X2) / 2;
  carteViaMasse([{x:xm + 3.65, y:Y}]);
  const v = simSegments().envoi[1].via;
  if(!v || !v.retours || v.retours.length !== 1)
    throw new Error("le via à 3.65 mm en zone de vigilance doit être transmis");
  if(v.retours_rayon_optimal_mm !== 1.8)
    throw new Error("le rayon optimal doit être 1.8 mm");
  if(v.retours_rayon_mm !== 5.0)
    throw new Error("le rayon maximal doit être 5.0 mm");
});

/* ==========================================================================
   L'ORDRE DU PARCOURS
   --------------------------------------------------------------------------
   LE DÉFAUT LE PLUS COÛTEUX DE CET OUTIL, et le plus discret. `simZPistes`
   rend les pistes du net dans l'ordre où l'IPC-2581 les a écrites, et le sens
   de chaque polyligne y est arbitraire. Tout ce qui suit — raccords, coudes,
   vias — suppose une chaîne parcourue dans l'ordre envoyé.

   MESURÉ SUR UNE CARTE LIVRÉE : un coude annoncé à 168° — l'angle se prend
   ENTRE VECTEURS, donc 168° est un demi-tour — sur une piste presque droite,
   deux raccords annoncés manquants sur un parcours continu, et AUCUN via
   accroché. Le serveur remplaçait alors le perçage, la pastille, la portée et
   les vias de masse voisins par des replis, et disait « non envoyé ».

   Les trois essais ci-dessous tiennent les trois conséquences : le via se
   raccroche, les côtés ne s'inversent pas, et une dérivation ne se force pas.
   ========================================================================== */

/* La même liaison que `carteVia`, mais dont le second tronçon est ÉCRIT À
   L'ENVERS : il part du bout de la carte et revient vers le via. Rien sur le
   cuivre ne distingue les deux cartes. */
function carteViaEnvers(opts){
  opts=opts||{};
  const xm=(X1+X2)/2;
  const c=carte({percages:opts.percages||[], pads:opts.pads||[],
                 padstacks:opts.padstacks||{}});
  c.modele.pistes=[{c:0, n:0, w:W, p:[X1,Y, xm,Y]},
                   {c:1, n:0, w:W, p:[X2,Y, xm,Y]}];   /* <- à l'envers */
  mdlCharger(c.modele);
  V.net=0;
  SIM.refCle=null; SIM.refAuto=true; SIM.ref=null;
  return xm;
}

T("une piste écrite à l'envers ne casse plus le raccord du via",()=>{
  const o=padTraversante(0.55);
  o.percages=[{x:xm0(), y:Y, d:0.25, n:0, p:"PTH"}];
  const xm=carteViaEnvers(o);
  const g=simSegments();
  if(g.envoi.length!==2)
    throw new Error("deux tronçons attendus, "+g.envoi.length);
  /* LE TRONÇON RETOURNÉ PART DU VIA, pas du bord de la carte. C'est cela que
     `simAccrocherViasIpc` teste, et c'est cela qui échouait. */
  if(Math.abs(g.envoi[1].start[0]-xm)>1e-9)
    throw new Error("le second tronçon part de x="+g.envoi[1].start[0]+
                    " au lieu du via en "+xm);
  if(Math.abs(g.envoi[1].end[0]-X2)>1e-9)
    throw new Error("le second tronçon finit en x="+g.envoi[1].end[0]+
                    " au lieu de "+X2);
  const v=g.envoi[1].via;
  if(!v)
    throw new Error("le via n'a pas été accroché : le chaînage n'a pas remis "+
                    "la piste dans le sens du parcours");
  if(Math.abs(v.drill_diameter-0.25)>1e-9)
    throw new Error("perçage "+v.drill_diameter+" au lieu de 0,25");
  /* ET C'EST TOUTE LA CHAÎNE QUI SUIT : sans via accroché, les vias de masse
     voisins ne partaient pas non plus, et le serveur disait « non envoyé ». */
  if(!("retours" in v))
    throw new Error("le via part sans ses vias de masse voisins");
});

T("gauche et droite ne s'inversent pas avec le sens d'écriture",()=>{
  /* DEUX TRONÇONS QUI VONT DANS LE MÊME SENS SUR LE CUIVRE, dont un écrit à
     l'envers dans le fichier. Le plan est creusé très large d'un côté et serré
     de l'autre : les deux tronçons voient donc la MÊME dissymétrie, et doivent
     la rapporter à l'identique. Sans l'échange gauche/droite, le retourné la
     rapporterait en miroir — « 0,2 / 0 » d'un côté, « 0 / 0,2 » de l'autre —
     dans un panneau qui annonce mesurer chaque côté séparément. */
  const xm=(X1+X2)/2;
  const c=avecPlan(null,1,Y-8,Y+0.4);
  c.modele.pistes=[{c:0, n:0, w:W, p:[X1,Y, xm,Y]},
                   {c:0, n:0, w:W, p:[X2,Y, xm,Y]}];   /* <- à l'envers */
  mdlCharger(c.modele);
  V.net=0;
  SIM.refCle=null; SIM.refAuto=true; SIM.ref=null;
  const g=simSegments();
  if(g.envoi.length!==2)
    throw new Error("deux tronçons attendus, "+g.envoi.length);
  const a=g.envoi[0], b=g.envoi[1];
  /* La dissymétrie doit être RÉELLE, sinon l'essai ne prouverait rien. */
  if(Math.abs(Math.max(a.gap_left,a.gap_right)-0.2)>0.005||
     Math.min(a.gap_left,a.gap_right)!==0)
    throw new Error("le montage n'est pas dissymétrique : "+
                    a.gap_left+" / "+a.gap_right);
  if(a.gap_left!==b.gap_left||a.gap_right!==b.gap_right)
    throw new Error("les côtés sont inversés sur le tronçon retourné : "+
                    a.gap_left+"/"+a.gap_right+" contre "+
                    b.gap_left+"/"+b.gap_right);
});

/* ==========================================================================
   LE RACCORD SE MESURE, IL NE SE RANGE PAS DANS UN CASIER
   --------------------------------------------------------------------------
   TOUS LES ESSAIS DE CHAÎNAGE CI-DESSUS POSENT DES BOUTS EXACTEMENT CONFONDUS,
   et c'est ce qui a laissé passer le défaut. La version précédente rangeait
   chaque bout dans un casier dont la clé était la coordonnée arrondie au
   micron. Un casier n'est pas une tolérance : deux bouts distants de quelques
   microns qui tombent de part et d'autre d'une graduation vont dans DEUX
   casiers et ne se rejoignent jamais. La tolérance effective était zéro, et
   `SIM_TOL_CHAINE_IPC` — déclaré, commenté « la tolérance du serveur » —
   n'était employé nulle part.

   L'ÉDITEUR PCB NE POUVAIT PAS LE MONTRER : ses pistes sont accrochées à la
   grille, donc leurs bouts coïncident au bit près. Un IPC-2581 porte des
   coordonnées lues dans un fichier texte, souvent en pouces multipliés par
   25,4 : les deux bouts d'un même via y diffèrent presque toujours d'un peu.
   ========================================================================== */

T("deux bouts à quelques microns se raccordent quand même",()=>{
  /* L'ÉCART EST CHOISI POUR TOMBER DE PART ET D'AUTRE D'UNE GRADUATION AU
     MICRON : 0,6 µm de décalage suffisait à séparer les deux casiers, alors
     que le cuivre est continu à toute échelle qui compte. */
  const xm=xm0();
  const o=padTraversante(0.55);
  const c=carte({percages:[{x:xm, y:Y, d:0.25, n:0, p:"PTH"}],
                 pads:o.pads, padstacks:o.padstacks});
  /* LA SECONDE EST ÉCRITE À L'ENVERS, comme le fait un vrai fichier : rien
     dans l'IPC-2581 ne dit par quel bout on entre dans une piste. C'est ce qui
     OBLIGE le chaînage à travailler — deux pistes déjà dans le bon ordre
     sortent bonnes même sans lui, et un essai qui les pose ne mesure rien. */
  c.modele.pistes=[{c:0, n:0, w:W, p:[X1,Y, xm-0.0006,Y]},
                   {c:1, n:0, w:W, p:[X2,Y, xm+0.0006,Y]}];
  mdlCharger(c.modele);
  V.net=0;
  SIM.refCle=null; SIM.refAuto=true; SIM.ref=null;
  const g=simSegments();
  if(g.envoi.length!==2)
    throw new Error("deux tronçons attendus, "+g.envoi.length);
  /* LE CHAÎNAGE D'ABORD : sans lui rien de ce qui suit n'arrive. */
  if(g.envoi[0].layer===g.envoi[1].layer)
    throw new Error("les deux tronçons sortent sur la même couche : "+
                    "le parcours n'a pas été reconstruit");
  /* PUIS LE VIA, QUI EN DÉPEND — c'est la cascade réelle du défaut : pas de
     chaîne, pas de via accroché, donc pas de cotes ; et pas de vias de masse
     voisins, donc pas de chevelu du retour. */
  const v=g.envoi[1].via;
  if(!v)
    throw new Error("le via n'est pas accroché : le raccord à 1,2 µm a été "+
                    "pris pour une rupture");
  if(Math.abs(v.drill_diameter-0.25)>1e-9)
    throw new Error("perçage "+v.drill_diameter+" au lieu de 0,25");
  if(!("retours" in v))
    throw new Error("le via part sans ses vias de masse voisins : "+
                    "le chevelu du retour n'aura rien à dessiner");
});

T("une tolérance reste une tolérance : au-delà, pas de raccord",()=>{
  /* LE REVERS DOIT ÊTRE TENU. Élargir le raccord jusqu'à joindre n'importe
     quoi rendrait un parcours là où le cuivre est vraiment coupé, et des
     paramètres S qui ont l'air justes. 50 µm, c'est deux fois et demie la
     tolérance du serveur : ces deux bouts ne se touchent pas, et la sélection
     doit rester visiblement rompue. */
  const xm=xm0();
  const c=carte({});
  c.modele.pistes=[{c:0, n:0, w:W, p:[X1,Y, xm-0.025,Y]},
                   {c:1, n:0, w:W, p:[X2,Y, xm+0.025,Y]}];   /* <- à l'envers */
  mdlCharger(c.modele);
  V.net=0;
  SIM.refCle=null; SIM.refAuto=true; SIM.ref=null;
  const g=simSegments();
  if(g.envoi.length!==2)
    throw new Error("deux tronçons attendus, "+g.envoi.length);
  /* LE CHAÎNAGE DOIT REFUSER : la piste écrite à l'envers reste à l'envers,
     donc elle part de X2 et non du milieu. C'est ce refus qu'on mesure, et non
     seulement l'absence de via — l'accrochage a sa propre tolérance, et un
     essai qui ne regarderait que lui passerait quoi qu'il arrive ici. */
  if(Math.abs(g.envoi[1].start[0]-X2)>1e-9)
    throw new Error("le second tronçon a été retourné : un raccord de 50 µm "+
                    "a été pris pour une continuité");
  if(g.envoi[1].via)
    throw new Error("un via a été accroché sur un raccord de 50 µm : "+
                    "la tolérance joint désormais du cuivre séparé");
});

T("une dérivation ne s'invente pas un parcours, et ne perd rien",()=>{
  /* TROIS PISTES À UN MÊME NŒUD : il n'y a plus de parcours unique. En choisir
     un rendrait des paramètres S qui ont l'air justes. La marche s'arrête, le
     reste part dans l'ordre du fichier, et le serveur continue d'annoncer les
     raccords manquants — une sélection ramifiée doit rester visiblement
     ramifiée. CE QUI NE DOIT PAS ARRIVER, c'est qu'une piste disparaisse ou
     sorte deux fois. */
  const xm=(X1+X2)/2;
  const c=carte({});
  c.modele.pistes=[{c:0, n:0, w:W, p:[X1,Y, xm,Y]},
                   {c:0, n:0, w:W, p:[xm,Y, X2,Y]},
                   {c:0, n:0, w:W, p:[xm,Y, xm,Y+8]}];
  mdlCharger(c.modele);
  V.net=0;
  SIM.refCle=null; SIM.refAuto=true; SIM.ref=null;
  const suite=simChainePistes(simZPistes());
  if(suite.length!==3)
    throw new Error("trois pistes entrées, "+suite.length+" sorties");
  const vues=new Set(suite.map(e=>e.piste));
  if(vues.size!==3)
    throw new Error("une piste sort deux fois, ou une autre a disparu");
});

/* ==========================================================================
   LE RACCORD SE FAIT PAR UNE JONCTION, PAS EN SE TOUCHANT
   --------------------------------------------------------------------------
   CE CAS EST RELEVÉ SUR UNE VRAIE CARTE, coordonnées comprises. Le net
   SPI_SIGN00467 y court sur trois pistes et deux vias, et AUCUN de ses bouts de
   piste n'en touche un autre : les quatre bouts qui arrivent à un via sont à
   exactement 0,5500 mm de son centre — un diamètre de pastille —, parce que
   l'exportateur arrête là le tracé. Les deux vrais bouts de la liaison, eux,
   sont à 0,0000 d'une pastille de composant.

   AUCUNE TOLÉRANCE DE RACCORD NE PEUT SAUVER CELA. Il en faudrait une d'un
   demi-millimètre, qui joindrait alors des pistes étrangères. C'est la
   JONCTION du net — le via, la pastille — qui raccorde, et c'est elle qu'il
   faut suivre.

   TOUT EN DÉPENDAIT, et c'est pour cela que ce cas est ici : sans le bon
   parcours, le premier coude sortait à 168° — un demi-tour sur du cuivre
   presque droit —, le serveur annonçait des raccords manquants, aucun via ne
   s'accrochait, donc ni ses cotes ni les vias de masse voisins ne partaient, et
   le chevelu du retour n'avait rien à dessiner.
   ========================================================================== */

/* Les trois pistes, les deux vias et les deux pastilles de bout, aux
   coordonnées relevées. Les pistes sont posées dans l'ordre du FICHIER, qui
   n'est pas celui du parcours, et la deuxième est celle du milieu. */
function carteJonctions(trousGnd){
  const c=carte({
    /* UN PLAN DE MASSE ARROSÉ : `simRefCandidatsIpc` refuse un net qui n'a que
       des perçages, et il a raison — un net nommé masse sans cuivre n'est pas
       un chemin de retour. Sans référence, aucun via de masse ne part. */
    nets:["N$1","GND"],
    plans:[plan(1, rect(2,2,58,38), [])],
    percages:[{x:13.5, y:32.2, d:0.25, n:0, p:"PLATED", a:0.15},
              {x:16.3, y:29.9, d:0.25, n:0, p:"PLATED", a:0.15}].concat(
              (trousGnd||[]).map(t=>({x:t.x, y:t.y, d:t.d==null?0.30:t.d,
                                      n:1, p:t.p||"PLATED"}))),
    padstacks:{V55:{pad:0.55, pads:[{c:"Top", d:0.55},{c:"Bottom", d:0.55}]},
               P80:{pad:0.80, pads:[{c:"Top", d:0.80}]},
               P58:{pad:0.58, pads:[{c:"Top", d:0.58}]}},
    pads:[{x:13.5,  y:32.2,    ps:"V55", n:0},
          {x:16.3,  y:29.9,    ps:"V55", n:0},
          {x:11.444,y:30.6521, ps:"P80", n:0},
          {x:17.14, y:30.0,    ps:"P58", n:0}]
  });
  c.modele.pistes=[
    {c:0, n:0, w:0.21, p:[13.2242,31.7242, 11.4440,30.6521]},
    {c:0, n:0, w:0.21, p:[16.8500,29.9000, 17.1400,30.0000]},
    {c:1, n:0, w:0.21, p:[15.9111,30.2889, 13.8889,31.8111]}];
  mdlCharger(c.modele);
  V.net=0;
  SIM.refCle=null; SIM.refAuto=true; SIM.ref=null;
}

/* Le cas d'un net MULTIPOINT, relevé lui aussi sur une vraie carte : NFC_SDA,
   où trois pistes de couche extérieure montent de trois pastilles de composant
   vers un même via, d'où une quatrième repart vers une couche interne. Quatre
   bouts sur un nœud. */

/* --------------------------------------------------------------------------
   LA PASTILLE D'UN VIA : LUE, DEVINÉE, OU FABRIQUÉE ICI ?
   --------------------------------------------------------------------------
   CE QUE FAISAIT LA PAGE. Faute de pastille connue, `simViasIpc` envoyait
   `perçage × 2,5` — très exactement le repli que le serveur applique lui-même
   quand la page ne dit rien. Le chiffre était donc le même. Ce qui changeait,
   c'est qu'il arrivait DÉCLARÉ PAR LA PAGE : `_cotes_via` écrit la provenance
   selon que `pad_diameter` est présent ou absent, si bien que
   `pastille_source` passait de « repli » à « page » et `cotes_supposees` à
   faux. Le résultat ne bougeait pas d'un micron ; la fiche cessait de
   prévenir. Une supposition qui se présente comme une mesure est pire qu'une
   supposition.

   ET IL Y EN A UNE DEUXIÈME, EN AMONT. Quand aucun <PadstackDef> ne porte le
   nom du perçage, `ipc2581_parser` fabrique la pastille à « perçage +
   0,3 mm ». La page reçoit donc parfois une pastille qui n'est pas dans le
   fichier — d'où le drapeau `pad_sup`, qu'elle doit relayer.
   -------------------------------------------------------------------------- */

/* Une liaison qui change de couche sur un via, et rien d'autre : ce qu'on
   éprouve ici est la provenance de la pastille, pas la géométrie. */
function cartePastille(ps, padstack, pads){
  const c=carte({
    nets:["N$1","GND"],
    plans:[plan(1, rect(2,2,58,38), [])],
    percages:[Object.assign({x:30, y:20, d:0.25, n:0, p:"PLATED"},
                            ps?{ps:ps}:{})],
    padstacks:padstack||{},
    pads:pads||[]
  });
  /* LES BOUTS S'ARRÊTENT À 0,55 mm DU VIA, comme dans un vrai export — et
     c'est ce qui fait la jonction. Deux bouts qui coïncideraient exactement
     seraient raccordés l'un à l'autre, sans passer par le perçage : il n'y
     aurait alors pas de via à relever, ce qui est le bon comportement mais
     n'éprouve rien ici. */
  c.modele.pistes=[{c:0, n:0, w:0.21, p:[10,20, 29.45,20]},
                   {c:1, n:0, w:0.21, p:[30.55,20, 50,20]}];
  mdlCharger(c.modele);
  V.net=0;
  SIM.refCle=null; SIM.refAuto=true; SIM.ref=null;
  simChainePistes(simZPistes());
  const v=simViasIpc();
  if(v.length!==1)throw new Error(v.length+" via(s) relevé(s) au lieu de 1");
  return v[0];
}

T("une pastille devinée par le lecteur part en le disant",()=>{
  const v=cartePastille("VSUP",
    {VSUP:{pad:0.55, pad_sup:true,
           pads:[{c:"Top", d:0.55},{c:"Bottom", d:0.55}]}});
  if(Math.abs(v.pad_diameter-0.55)>1e-9)
    throw new Error("pastille "+v.pad_diameter+" au lieu de 0,55");
  if(v.pad_diameter_supposee!==true)
    throw new Error("la pastille devinée par le lecteur passe pour une cote "+
                    "du fichier : "+JSON.stringify(v));
});

T("une pastille déclarée dans le fichier part sans réserve",()=>{
  /* LE REVERS, et c'est lui qui donne son sens au drapeau : une mention qui
     s'affiche toujours ne se lit plus. */
  const v=cartePastille("VLU",
    {VLU:{pad:0.70, pads:[{c:"Top", d:0.70},{c:"Bottom", d:0.70}]}});
  if(Math.abs(v.pad_diameter-0.70)>1e-9)
    throw new Error("pastille "+v.pad_diameter+" au lieu de 0,70");
  if("pad_diameter_supposee" in v)
    throw new Error("une pastille lue est annoncée supposée");
});

T("une pastille inconnue n'est pas fabriquée : rien ne part",()=>{
  /* LE CŒUR DU DÉFAUT. Aucun padstack, aucune pastille de composant : la page
     ne sait pas. Elle envoyait `0,25 × 2,5 = 0,625` — le repli du serveur,
     recopié —, ce qui faisait taire la mention « supposée ». Elle doit
     maintenant se taire elle-même, et laisser le serveur appliquer SON repli
     en le déclarant. */
  const v=cartePastille(null,{});
  if("pad_diameter" in v)
    throw new Error("la page fabrique encore une pastille : "+v.pad_diameter);
  if(Math.abs(v.drill_diameter-0.25)>1e-9)
    throw new Error("le perçage, lui, est lu : "+v.drill_diameter);
});

T("une pastille de composant l'emporte sur celle que le lecteur a devinée",()=>{
  /* DEUX SOURCES AU MÊME ENDROIT. Le padstack du perçage est une invention du
     lecteur ; la pastille du <Set> est écrite dans le fichier. La règle n'est
     pas « la plus grande » mais « celle qu'on a lue » — ici l'inventée est
     même la plus grande, et elle doit quand même perdre. */
  const v=cartePastille("VSUP",
    {VSUP:{pad:0.90, pad_sup:true,
           pads:[{c:"Top", d:0.90},{c:"Bottom", d:0.90}]},
     P60:{pad:0.60, pads:[{c:"Top", d:0.60}]}},
    [{x:30, y:20, ps:"P60", n:0}]);
  if(Math.abs(v.pad_diameter-0.60)>1e-9)
    throw new Error("pastille "+v.pad_diameter+" : l'invention du lecteur a "+
                    "gagné contre une cote du fichier");
  if("pad_diameter_supposee" in v)
    throw new Error("une pastille lue est annoncée supposée");
});

function carteRamifiee(){
  const c=carte({
    nets:["N$1","GND"],
    plans:[plan(1, rect(2,2,58,38), [])],
    percages:[{x:29.2, y:10.5, d:0.25, n:0, p:"PLATED", a:0.15}],
    padstacks:{V55:{pad:0.55, pads:[{c:"Top", d:0.55},{c:"Bottom", d:0.55}]},
               P58:{pad:0.58, pads:[{c:"Top", d:0.58}]},
               P10:{pad:1.00, pads:[{c:"Top", d:1.00}]}},
    pads:[{x:29.2,  y:10.5, ps:"V55", n:0},
          {x:28.8,  y:9.5,  ps:"P10", n:0},
          {x:28.46, y:11.1, ps:"P58", n:0},
          {x:30.04, y:10.7, ps:"P58", n:0}]});
  /* Les trois branches extérieures s'arrêtent à 0,55 mm du via, comme partout
     ailleurs dans ce fichier ; la quatrième, en couche interne, aussi. */
  c.modele.pistes=[
    {c:0, n:0, w:0.21, p:[28.8000,9.5000,  29.2000,9.9500]},
    {c:0, n:0, w:0.21, p:[28.4600,11.1000, 28.8111,10.8889]},
    {c:0, n:0, w:0.21, p:[30.0400,10.7000, 29.7124,10.7000]},
    {c:1, n:0, w:0.21, p:[29.2000,11.0500, 29.2000,20.0000]}];
  mdlCharger(c.modele);
  V.net=0;
  SIM.refCle=null; SIM.refAuto=true; SIM.ref=null;
}

T("un net qui se ramifie le DIT, au lieu de se taire",()=>{
  carteRamifiee();
  const g=simSegments();
  const ar=((g.chaine||{}).arrets)||[];
  if(!ar.length)
    throw new Error("la ramification n'est pas relevée : le panneau ne peut "+
                    "pas expliquer pourquoi il n'y a ni via ni chevelu");
  /* LE POINT EST CELUI DU VIA, pas un bout de piste : c'est ce qui permet de "+
     l'aller regarder sur la carte. */
  if(Math.abs(ar[0].x-29.2)>1e-6||Math.abs(ar[0].y-10.5)>1e-6)
    throw new Error("le nœud est annoncé en "+ar[0].x+";"+ar[0].y+
                    " au lieu du via (29,2 ; 10,5)");
  if(ar[0].branches!==4)
    throw new Error(ar[0].branches+" branches annoncées au lieu de 4");
  if(!ar[0].perce)
    throw new Error("le nœud est un via percé et n'est pas annoncé comme tel");
  /* ET LA NOTE ARRIVE JUSQU'AU PANNEAU. Un état relevé que personne ne lit ne
     vaut pas mieux que pas d'état du tout — c'est exactement ce qui est arrivé
     à `res.discontinuites`, resté sans lecteur pendant tout un lot. */
  const p=SIM_IPC.probleme(simSaisie());
  if(!(p.notes||[]).some(t=>/se ramifie/.test(t)))
    throw new Error("la note de ramification n'atteint pas le panneau : "+
                    JSON.stringify(p.notes));
});

T("un net ramifié envoie quand même ses vias, hors de tout parcours",()=>{
  /* LE CŒUR DU LOT. Le parcours n'existe pas — la marche s'arrête au nœud de
     quatre branches —, donc aucun tronçon consécutif ne change de couche,
     donc le serveur ne détectera AUCUNE transition. Le via, lui, est là : il
     part dans la liste `vias`, sans ordre, et son chemin de retour se
     calculera. */
  carteRamifiee();
  const g=simSegments();
  /* ON N'EXIGE PAS QU'AUCUN VIA NE S'ACCROCHE, et c'est délibéré. Une fois la
     marche arrêtée, les pistes restantes partent dans l'ordre du fichier ;
     deux d'entre elles peuvent s'y trouver voisines ET aboutir vraiment au
     même via, auquel cas l'accrochage est fortuit mais pas faux. Ce qui doit
     être VRAI DANS TOUS LES CAS, c'est que le via parte dans la liste : c'est
     la seule voie qui ne dépende pas de l'ordre, et le serveur écarte ensuite
     les doublons. */
  const v=g.vias||[];
  if(v.length!==1)
    throw new Error(v.length+" via(s) envoyé(s) hors chaîne au lieu de 1");
  if(Math.abs(v[0].x-29.2)>1e-6||Math.abs(v[0].y-10.5)>1e-6)
    throw new Error("le via est envoyé en "+v[0].x+";"+v[0].y);
  /* SES DEUX COUCHES, ET ELLES DOIVENT DIFFÉRER : c'est ce qui en fait un via
     plutôt qu'une pastille. */
  if(v[0].layer_from===v[0].layer_to)
    throw new Error("le via ne joint qu'une couche : "+v[0].layer_from);
  if(Math.abs(v[0].drill_diameter-0.25)>1e-9)
    throw new Error("perçage "+v[0].drill_diameter+" au lieu de 0,25");
  if(!("retours" in v[0]))
    throw new Error("le via part sans ses vias de masse voisins");
  /* ET IL PART DANS LE DOCUMENT, pas seulement dans la structure interne. */
  const p=SIM_IPC.probleme(simSaisie());
  if(!p.doc.vias||p.doc.vias.length!==1)
    throw new Error("le document n'emporte pas les vias : "+
                    JSON.stringify(p.doc.vias));
  /* LA VERSION ANNONCÉE DOIT SUIVRE LE CONTENU. `simProbleme` la pose, pas
     l'adaptateur — on vérifie donc la constante, qui est ce que le serveur
     lira. Les pages sont restées à « -1 » pendant tout le passage du serveur
     à « -2 » : personne ne l'a vu, parce que le serveur acceptait les deux. */
  if(SIM_FORMAT!=="cao-sim-em-3")
    throw new Error("les pages s'annoncent « "+SIM_FORMAT+
                    " » alors qu'elles portent la liste des vias");
});

T("un via déjà dans le parcours n'est pas envoyé deux fois",()=>{
  /* LA PAGE PEUT L'ENVOYER SANS SAVOIR — le serveur écarte les doublons —,
     mais ne pas l'envoyer du tout serait perdre le cas où la chaîne échoue.
     Ce qu'on vérifie ici est que la page ne se contredit pas : le via du
     parcours est accroché ET listé, avec les MÊMES cotes. Deux valeurs pour
     une grandeur, c'est le défaut à ne pas refaire. */
  carteJonctions();
  const g=simSegments();
  const accroches=g.envoi.filter(o=>o.via).map(o=>o.via);
  if(accroches.length!==2)
    throw new Error(accroches.length+" via(s) accroché(s) au lieu de 2");
  for(const a of accroches){
    const jumeau=(g.vias||[]).find(v=>Math.abs(v.x-a.x)<1e-6&&
                                       Math.abs(v.y-a.y)<1e-6);
    if(!jumeau)
      throw new Error("le via ("+a.x+";"+a.y+") est accroché mais pas listé");
    if(Math.abs(jumeau.drill_diameter-a.drill_diameter)>1e-9)
      throw new Error("deux perçages pour un même via : "+
                      a.drill_diameter+" contre "+jumeau.drill_diameter);
  }
});

T("carte d'impédance à deux lots : chaque lot peint avec son état, le cuivre avant les étiquettes",()=>{
  const vu=essaiLotsZTrace().join();
  if(vu!=="cuivre 1,cuivre 2,valeurs 1,numéro 1,valeurs 2,numéro 2")throw new Error("ordre ou état des lots : "+vu);
});
T("le chevelu lit les deux listes, et marque ce qui n'est pas cascadé",()=>{
  /* `simCheveluRes` ne lisait que les transitions. Un via hors parcours porte
     exactement les mêmes champs, dans une autre liste — et il doit se
     dessiner, en disant que la courbe S ne le porte pas. */
  SIM.ouvert=true; SIM.analyse="retour";
  SIM.res={discontinuites:{coudes:[], transitions:[], vias_hors_chaine:[{
    rang:0, cascade:false,
    cotes:{pastille_mm:0.55},
    retour:{x:29.2, y:10.5, retenus:1, vias:[
      {x:29.8, y:10.5, part:1.0, retenu:true, raison:""}]},
    modelise:{inductance_nH:0.62, inductance_source:"boucle"}}]}};
  const l=simCheveluRes();
  if(l.length!==1)
    throw new Error("le chevelu ignore les vias hors parcours : "+l.length);
  if(Math.abs(l[0].x-29.2)>1e-9||Math.abs(l[0].y-10.5)>1e-9)
    throw new Error("le chevelu est posé en "+l[0].x+";"+l[0].y);
  if(l[0].cascade!==false)
    throw new Error("le via hors parcours se donne pour cascadé : la courbe "+
                    "S ne le porte pas, et le dessin doit le dire");
  if(l[0].seul)
    throw new Error("un retour referme la boucle et le chiffre est donné "+
                    "pour un plancher");
  /* ET UNE TRANSITION ORDINAIRE RESTE CASCADÉE : l'absence du champ vaut
     vrai, sinon tous les vias du parcours passeraient pour hors parcours. */
  SIM.res={discontinuites:{coudes:[], transitions:[{
    troncon:1, cotes:{pastille_mm:0.55},
    retour:{x:1, y:2, retenus:0, vias:[]},
    modelise:{inductance_nH:0.9, inductance_source:"self"}}]}};
  if(simCheveluRes()[0].cascade!==true)
    throw new Error("une transition du parcours est marquée hors parcours");
  if(simCheveluRes()[0].sansCuivre.length!==0)
    throw new Error("un via sans relevé de plan nu en annonce un");
  /* UN PLAN SANS CUIVRE AU DROIT DU VIA : le serveur le rend, le chevelu le
     garde (il se perdait au retour, et la visionneuse ne pouvait pas le dire). */
  SIM.res.discontinuites.transitions[0].retour.plans_sans_cuivre=["Inner 1"];
  if(simCheveluRes()[0].sansCuivre.join()!=="Inner 1")
    throw new Error("plans sans cuivre perdus au retour : "+JSON.stringify(simCheveluRes()[0].sansCuivre));
  SIM.res=null; SIM.ouvert=false;
});

T("un net qui ne se ramifie pas ne le dit pas",()=>{
  /* LE REVERS, et il compte autant : une note qui paraît sur le cas ordinaire
     cesse d'être lue le jour où elle est vraie. */
  carteJonctions();
  const g=simSegments();
  if((((g.chaine||{}).arrets)||[]).length)
    throw new Error("une ramification est annoncée sur un parcours simple");
  const p=SIM_IPC.probleme(simSaisie());
  if((p.notes||[]).some(t=>/se ramifie/.test(t)))
    throw new Error("la note de ramification paraît sur un parcours simple");
});

T("trois pistes qui ne se touchent pas se chaînent par leurs vias",()=>{
  carteJonctions();
  const suite=simChainePistes(simZPistes());
  if(suite.length!==3)
    throw new Error("trois pistes entrées, "+suite.length+" sorties");
  /* LE PARCOURS EST piste0 -> piste2 -> piste1, et les couches le disent :
     extérieure, intérieure, extérieure. Dans l'ordre du fichier ce serait
     0,0,1 — deux tronçons de même couche à la suite, séparés par un via qui
     n'existe pas. */
  const couches=suite.map(e=>e.couche).join(",");
  if(couches!=="0,1,0")
    throw new Error("ordre des couches : "+couches+" au lieu de 0,1,0 "+
                    "(le chaînage n'a pas suivi les vias)");
});

T("le parcours entre par un vrai bout, et les vias s'accrochent",()=>{
  carteJonctions();
  const g=simSegments();
  /* ON ENTRE PAR UNE PASTILLE DE COMPOSANT, pas au milieu de la liaison. Le
     défaut posait les deux ports à 0,67 mm l'un de l'autre, de part et d'autre
     du premier via : la liaison entière était repliée sur elle-même. */
  const d=g.envoi[0].start, f=g.envoi[g.envoi.length-1].end;
  const bouts=[[11.444,30.6521],[17.14,30.0]];
  const sur=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1])<1e-6;
  if(!bouts.some(q=>sur(d,q))||!bouts.some(q=>sur(f,q)))
    throw new Error("les ports ne sont pas aux bouts de la liaison : "+
                    d+" -> "+f);
  if(Math.hypot(d[0]-f[0],d[1]-f[1])<1)
    throw new Error("les deux ports sont au même endroit : la liaison est "+
                    "repliée sur elle-même");
  /* DEUX CHANGEMENTS DE COUCHE, DONC DEUX VIAS, et ce sont les deux perçages
     du net que le serveur signalait comme inutilisés. */
  const vias=g.envoi.filter(o=>o.via);
  if(vias.length!==2)
    throw new Error(vias.length+" via(s) accroché(s) au lieu de 2");
  for(const o of vias){
    if(Math.abs(o.via.drill_diameter-0.25)>1e-9)
      throw new Error("perçage "+o.via.drill_diameter+" au lieu de 0,25");
    /* LE POINT DU VIA EST CELUI DU PERÇAGE, pas le bout de la piste : c'est de
       là que part le chevelu, et un demi-millimètre d'écart le ferait
       désigner du cuivre nu. */
    const centres=[[13.5,32.2],[16.3,29.9]];
    if(!centres.some(q=>Math.hypot(o.via.x-q[0],o.via.y-q[1])<1e-6))
      throw new Error("le via est posé en "+o.via.x+";"+o.via.y+
                      " au lieu du centre d'un perçage");
    if(!("retours" in o.via))
      throw new Error("le via part sans ses vias de masse voisins : "+
                      "le chevelu du retour n'aura rien à dessiner");
  }
});

T("les vias de masse voisins partent du centre du via, pas du bout de piste",()=>{
  /* LE RAYON DE RECHERCHE EST DE 3 mm, et un demi-millimètre d'erreur sur son
     origine change ce qu'il ramasse. On pose un via de masse à 2,80 mm du
     perçage : il doit être vu. Mesuré depuis le bout de piste, à 0,55 mm de
     là dans la mauvaise direction, il tomberait hors de portée. */
  carteJonctions([{x:13.5, y:35.0}]);
  const g=simSegments();
  const o=g.envoi.find(e=>e.via&&Math.abs(e.via.x-13.5)<1e-6);
  if(!o)throw new Error("le via de (13,5 ; 32,2) n'est pas accroché");
  const r=(o.via.retours||[]).filter(f=>Math.abs(f.y-35.0)<1e-6);
  if(r.length!==1)
    throw new Error("le via de masse à 2,80 mm n'est pas vu : "+
                    JSON.stringify(o.via.retours));
});

/* ==========================================================================
   LE CHEVELU DU COURANT DE RETOUR
   --------------------------------------------------------------------------
   IL EST LU DANS LE RÉSULTAT, et non recalculé. L'éditeur PCB recalcule le
   sien parce qu'il faut répondre pendant qu'on DÉPLACE le via ; la visionneuse
   lit une carte faite, où rien ne bouge, et le seul chevelu qui vaille est
   celui que le modèle a réellement employé. Ces essais tiennent le contrat de
   lecture : ce qui se dessine vient du résultat, et rien d'autre.
   ========================================================================== */

/* Un résultat de serveur réduit à ce que le chevelu y lit. */
function resChevelu(retour,modelise,cotes){
  return {discontinuites:{transitions:[
    {troncon:1, retour:retour, modelise:modelise||{}, cotes:cotes||{}}]}};
}

function avecPanneau(res,fn){
  const o=SIM.ouvert, a=SIM.analyse, r=SIM.res;
  SIM.ouvert=true; SIM.analyse="retour"; SIM.res=res;
  try{ return fn(); }
  finally{ SIM.ouvert=o; SIM.analyse=a; SIM.res=r; }
}

T("le chevelu vient du résultat : parts, motifs et position",()=>{
  const g=avecPanneau(resChevelu(
    {x:10.5, y:20.25, retenus:2,
     vias:[{x:11.1, y:20.25, distance_mm:0.6, net:"GND", retenu:true,
            part:0.62, raison:""},
           {x:10.5, y:21.05, distance_mm:0.8, net:"GND", retenu:true,
            part:0.38, raison:""},
           {x:9.0, y:20.25, distance_mm:1.5, net:"PWR", retenu:false,
            part:0, raison:"ne rejoint pas GND, le plan d'arrivée"}]},
    {inductance_nH:0.4526, inductance_source:"boucle"},
    {pastille_mm:0.75}),
    ()=>simCheveluRes());
  if(g.length!==1)throw new Error("un via attendu, "+g.length);
  const v=g[0];
  if(v.x!==10.5||v.y!==20.25)
    throw new Error("position "+v.x+" ; "+v.y);
  if(v.vias.length!==3)
    throw new Error("trois liens attendus, "+v.vias.length);
  if(v.seul)
    throw new Error("la source dit « boucle » : le chiffre EST une boucle");
  if(Math.abs(v.L_nH-0.4526)>1e-9)
    throw new Error("L "+v.L_nH);
  /* LE MOTIF DU REJET EST CE QUI FAIT LE PRIX DU CHEVELU : sans lui, un trait
     pointillé ne dit pas POURQUOI ce via-là ne compte pas. */
  if(!/ne rejoint pas/.test(v.vias[2].raison))
    throw new Error("le motif du rejet ne remonte pas");
});

T("« self+cavite » n'est pas une boucle : le chiffre est un plancher",()=>{
  /* LE PIÈGE, et il est facile à écrire de travers : la source vaut
     « self+cavite » quand la référence change et que rien ne referme la
     boucle. Chercher « self » marcherait ; chercher l'ABSENCE de « boucle »
     est la seule règle qui tienne aussi pour « boucle+cavite ». */
  const seul=avecPanneau(resChevelu(
    {x:1, y:1, retenus:0, vias:[]},
    {inductance_nH:0.5779, inductance_source:"self+cavite"}),
    ()=>simCheveluRes())[0];
  if(!seul.seul)
    throw new Error("« self+cavite » a été pris pour une boucle refermée");
  const boucle=avecPanneau(resChevelu(
    {x:1, y:1, retenus:1, vias:[{x:2, y:1, retenu:true, part:1}]},
    {inductance_nH:0.6758, inductance_source:"boucle+cavite"}),
    ()=>simCheveluRes())[0];
  if(boucle.seul)
    throw new Error("« boucle+cavite » a été pris pour une self");
});

T("sans position, pas de chevelu : on n'invente pas le point",()=>{
  /* Une page qui n'envoie pas le via ne peut pas se voir dessiner son chevelu.
     Poser le trait au raccord serait dessiner une origine que l'outil ne
     connaît pas. */
  const g=avecPanneau(resChevelu(
    {retenus:0, vias:[], source:"absent"},
    {inductance_nH:0.68, inductance_source:"self"}),
    ()=>simCheveluRes());
  if(g.length)
    throw new Error("un chevelu a été rendu sans position de via");
});

T("le chevelu ne sort pas hors de l'onglet Impédance",()=>{
  const res=resChevelu({x:1, y:1, retenus:1,
                        vias:[{x:2, y:1, retenu:true, part:1}]},
                       {inductance_nH:0.5, inductance_source:"boucle"});
  const o=SIM.ouvert, a=SIM.analyse, r=SIM.res;
  SIM.ouvert=true; SIM.res=res;
  SIM.analyse="dc";
  const horsOnglet=simCheveluRes().length;
  SIM.analyse="retour"; SIM.ouvert=false;
  const panneauFerme=simCheveluRes().length;
  SIM.ouvert=o; SIM.analyse=a; SIM.res=r;
  if(horsOnglet)
    throw new Error("le chevelu se dessine sur l'onglet DC");
  if(panneauFerme)
    throw new Error("le chevelu se dessine panneau fermé");
});

T("la couleur d'un lien suit sa part du courant",()=>{
  const co=f=>simRetourCouleurRes(f);
  if(co({retenu:false, part:0})!==co({retenu:false, part:0.9}))
    throw new Error("un lien écarté a une couleur, et une seule");
  if(co({retenu:true, part:0.62})===co({retenu:true, part:0.12}))
    throw new Error("celui qui travaille et celui qui traîne se confondent");
  if(co({retenu:true, part:0.62})===co({retenu:false, part:0}))
    throw new Error("le retenu et l'écarté se confondent");
});

/* Une toile qui ENREGISTRE ses traits. Le reste du banc n'en avait pas besoin
   — il éprouve des chiffres —, mais la seule chose que le chevelu puisse
   vraiment rater est de poser ses traits AILLEURS que sur le cuivre, et cela
   ne se voit que sur les points tracés. */
function toileMouchard(){
  const t={traits:[], cercles:[], txt:[], _p:null};
  const rien=()=>{};
  const o={
    save:rien, restore:rien, setTransform:rien, scale:rien, stroke:function(){
      if(t._p)t.traits.push(t._p); t._p=null;
    },
    beginPath:function(){t._p=null;},
    moveTo:function(x,y){t._p=[x,y,x,y];},
    lineTo:function(x,y){if(t._p){t._p[2]=x; t._p[3]=y;}},
    arc:function(x,y,r){t.cercles.push([x,y,r]); t._p=null;},
    rect:rien, roundRect:rien, fill:rien,
    fillText:function(s,x,y){t.txt.push({s:s, x:x, y:y});},
    measureText:function(s){return {width:6*String(s).length};},
    setLineDash:rien,
    lineCap:"", lineJoin:"", lineWidth:0, strokeStyle:"", fillStyle:"", font:""
  };
  t.ctx=o;
  return t;
}

T("le chevelu tombe sur le cuivre, en unités du fichier",()=>{
  /* LA SEULE CHOSE QUE CE DESSIN PUISSE VRAIMENT RATER. Le serveur travaille
     en MILLIMÈTRES — c'est l'unité du document envoyé — et le monde de la
     visionneuse est dans l'unité du FICHIER. Sur une carte en pouces le
     facteur vaut 25,4 : une conversion oubliée poserait le chevelu vingt-cinq
     fois trop loin, c'est-à-dire hors de la carte, où personne ne le
     trouverait pour s'en plaindre. */
  const t=toileMouchard();
  const monde=[], ecran=[];
  const vraiPoser=global.poserMonde, vraiW2s=global.w2s;
  global.poserMonde=function(){};
  global.w2s=function(x,y){ecran.push([x,y]); return {x:x, y:y};};
  const uni=V.unite;
  V.unite="in";                            /* 1 unité fichier = 25,4 mm */
  const res={discontinuites:{transitions:[{troncon:1,
    retour:{x:25.4, y:50.8, retenus:1,
            vias:[{x:50.8, y:50.8, retenu:true, part:1, raison:""}]},
    modelise:{inductance_nH:0.5, inductance_source:"boucle"},
    cotes:{pastille_mm:0.762}}]}};
  const o=SIM.ouvert, a=SIM.analyse, r=SIM.res;
  SIM.ouvert=true; SIM.analyse="retour"; SIM.res=res;
  try{
    simRetourTrace(t.ctx,1);
  }finally{
    SIM.ouvert=o; SIM.analyse=a; SIM.res=r; V.unite=uni;
    global.poserMonde=vraiPoser; global.w2s=vraiW2s;
  }
  if(t.traits.length!==1)
    throw new Error("un trait attendu, "+t.traits.length);
  const [x1,y1,x2,y2]=t.traits[0];
  /* 25,4 mm = 1 pouce, 50,8 mm = 2 pouces. */
  if(Math.abs(x1-1)>1e-9||Math.abs(y1-2)>1e-9)
    throw new Error("le trait part de "+x1+" ; "+y1+" au lieu de 1 ; 2");
  if(Math.abs(x2-2)>1e-9||Math.abs(y2-2)>1e-9)
    throw new Error("le trait arrive en "+x2+" ; "+y2+" au lieu de 2 ; 2");
  /* Le cercle du via de signal : son rayon suit la PASTILLE, elle aussi en
     millimètres. */
  if(t.cercles.length!==1)
    throw new Error("un cercle attendu, "+t.cercles.length);
  if(!(t.cercles[0][2]>0.762/25.4/2))
    throw new Error("le cercle est plus petit que la pastille");
  /* ET LE CHIFFRE EST ÉCRIT. Un chevelu muet ne dit pas ce que vaut la
     boucle, qui est la raison de le regarder. */
  if(!t.txt.some(e=>/^L = /.test(e.s)))
    throw new Error("l'inductance de boucle n'est pas écrite : "+
                    t.txt.map(e=>e.s).join(" | "));
});

T("la sélection d'un via dans le rapport met son chevelu en surbrillance",()=>{
  const t=toileMouchard();
  const vraiPoser=global.poserMonde, vraiW2s=global.w2s;
  global.poserMonde=function(){};
  global.w2s=function(x,y){return {x:x, y:y};};
  const res={discontinuites:{transitions:[
    {troncon:1, retour:{x:25.4, y:50.8, retenus:1, vias:[{x:50.8, y:50.8, retenu:true, part:1}]},
     modelise:{inductance_nH:0.5, inductance_source:"boucle"}, cotes:{pastille_mm:0.762}},
    {troncon:2, retour:{x:60, y:60, retenus:1, vias:[{x:70, y:60, retenu:true, part:1}]},
     modelise:{inductance_nH:0.8, inductance_source:"boucle"}, cotes:{pastille_mm:0.762}}
  ]}};
  const o=SIM.ouvert, a=SIM.analyse, r=SIM.res, va=SIM.viaActif;
  SIM.ouvert=true; SIM.analyse="retour"; SIM.res=res;
  SIM.viaActif=0;
  try{
    simRetourTrace(t.ctx,1);
  }finally{
    SIM.ouvert=o; SIM.analyse=a; SIM.res=r; SIM.viaActif=va;
    global.poserMonde=vraiPoser; global.w2s=vraiW2s;
  }
  if(t.cercles.length!==3)
    throw new Error("3 cercles attendus dont le halo du via actif, "+t.cercles.length);
  if(t.txt.filter(e=>/^L = /.test(e.s)).length!==1)
    throw new Error("seul le via sélectionné doit afficher son étiquette d'inductance");
});

/* ==========================================================================
   UNE PISTE COURBE EST UNE PISTE
   --------------------------------------------------------------------------
   L'IPC-2581 range les segments droits et les arcs dans deux collections
   distinctes. `simZPistes` ne lisait que la première. Sur une carte RF — où
   l'on courbe pour ne pas réfléchir — la liaison partait donc au serveur en
   morceaux droits SÉPARÉS par les arcs qui les joignent, et TOUT ce qui suppose
   un parcours en tombait : les raccords, les angles de coude, et surtout
   l'accrochage des vias, qui exige que la fin d'un tronçon rejoigne le début du
   suivant. Aucun via ne partait, donc aucun via de masse voisin non plus, donc
   pas de chevelu.

   Le chemin de la chute continue, lui, pliait déjà les arcs. Deux moitiés du
   même outil ne voyaient pas la même carte.
   ========================================================================== */

/* La topologie de la carte livrée : une droite, un ARC, un changement de
   couche, une droite. Le perçage est au bout de l'arc. */
function carteArc(){
  const c=carte({
    percages:[{x:15, y:21, d:0.25, n:0, p:"PTH"}],
    padstacks:{V1:{pad:0.55, pads:[{c:"Top", d:0.55},{c:"Bottom", d:0.55}]}},
    pads:[{x:15, y:21, ps:"V1", n:0}]
  });
  /* Les pistes d'abord, les arcs ensuite : c'est l'ordre du fichier, et c'est
     précisément ce qui ne dit pas le parcours. */
  c.modele.pistes=[{c:0, n:0, w:W, p:[10,20, 14,20]},
                   {c:1, n:0, w:W, p:[15,21, 19,21]}];
  /* L'arc va de (14,20) à (15,21) autour de (14,21) : un quart de tour, sur la
     couche 0, et c'est lui qui joint la droite au via. */
  c.modele.arcs=[{c:0, n:0, w:W, s:[14,20], e:[15,21], m:[14,21], h:0}];
  mdlCharger(c.modele);
  V.net=0;
  SIM.refCle=null; SIM.refAuto=true; SIM.ref=null;
}

T("un arc est plié en polyligne, et ses bouts sont ceux du fichier",()=>{
  const pts=simArcEnPolyligne({c:0, n:0, w:0.4,
                               s:[14,20], e:[15,21], m:[14,21], h:0});
  if(!pts||pts.length<6)
    throw new Error("l'arc n'est pas plié : "+JSON.stringify(pts));
  /* LES BOUTS SONT REPLACÉS, et ce n'est pas de la coquetterie : le rayon se
     déduit du premier point, le dernier point calculé peut retomber à un
     micron du bout déclaré, et un micron suffit à casser un chaînage. */
  if(pts[0]!==14||pts[1]!==20)
    throw new Error("le premier point a bougé : "+pts[0]+" ; "+pts[1]);
  if(pts[pts.length-2]!==15||pts[pts.length-1]!==21)
    throw new Error("le dernier point a bougé : "+
                    pts[pts.length-2]+" ; "+pts[pts.length-1]);
  /* Et le milieu est bien SUR le cercle, pas sur la corde : un arc plié en
     ligne droite ferait une longueur trop courte et un écart au cuivre mesuré
     au mauvais endroit. */
  const im=2*Math.floor(pts.length/4)*1;
  let hors=0;
  for(let i=0;i+1<pts.length;i+=2){
    const r=Math.hypot(pts[i]-14,pts[i+1]-21);
    if(Math.abs(r-1)>1e-9)hors++;
  }
  if(hors)throw new Error(hors+" point(s) hors du cercle");
});

T("un arc entre deux droites ne casse plus le parcours",()=>{
  carteArc();
  const g=simSegments();
  /* Trois tronçons : la droite, l'arc, la droite. L'arc en fait partie — sans
     lui il n'y en avait que deux, et ils ne se touchaient pas. */
  if(g.envoi.length!==3)
    throw new Error("trois tronçons attendus, "+g.envoi.length);
  /* L'ORDRE EST CELUI DU PARCOURS, pas celui du fichier : l'arc était écrit
     APRÈS les deux droites, il doit sortir ENTRE elles. */
  const suite=g.envoi.map(o=>o.layer).join(",");
  if(suite!=="0,0,2")
    throw new Error("ordre des couches : "+suite+" au lieu de 0,0,2");
  if(Math.abs(g.envoi[1].start[0]-14)>1e-9||Math.abs(g.envoi[1].end[0]-15)>1e-9)
    throw new Error("le tronçon du milieu n'est pas l'arc : "+
                    g.envoi[1].start+" -> "+g.envoi[1].end);
  /* LA LONGUEUR DE L'ARC EST CELLE DE L'ARC, pas celle de sa corde : un quart
     de cercle de rayon 1 fait pi/2, sa corde racine de 2. Les confondre
     raccourcirait la liaison de onze pour cent, et le retard avec. */
  if(Math.abs(g.envoi[1].length-Math.PI/2)>1e-4)
    throw new Error("longueur de l'arc "+g.envoi[1].length+
                    " au lieu de "+(Math.PI/2));
  /* ET LE VIA S'ACCROCHE, ce qui était tout l'enjeu. */
  const v=g.envoi[2].via;
  if(!v)
    throw new Error("le via n'est pas accroché : l'arc ne rejoint pas la "+
                    "droite du parcours");
  if(Math.abs(v.drill_diameter-0.25)>1e-9)
    throw new Error("perçage "+v.drill_diameter+" au lieu de 0,25");
  if(!("retours" in v))
    throw new Error("le via part sans ses vias de masse voisins");
});


/* ==========================================================================
   LA SÉLECTION À PLUSIEURS MORCEAUX, ET LES LOTS
   --------------------------------------------------------------------------
   LE CAS ÉPROUVÉ ICI est celui qui a demandé la chose : une ligne RF de 50 Ω
   coupée par des composants. Le cuivre est alors en morceaux, sur des nets
   différents, et la question — « fait-elle 50 Ω d'un bout à l'autre ? » —
   n'admet pas qu'on les mette en cascade : entre deux morceaux il y a un
   boîtier. Ce qu'on vérifie donc, c'est que chaque morceau part SEUL, avec ses
   seuls tronçons, et que les morceaux qui se TOUCHENT ne sont pas séparés.
   ========================================================================== */

/* Une ligne coupée en trois par deux condensateurs : trois nets, trois
   morceaux de 10 mm, séparés de 2 mm. C'est le montage du cas d'usage. */
function ligneCoupee(){
  const r=carte({
    nets:["RF1","GND","RF2","RF3"],
    pistes:[
      {c:0, n:0, w:W, p:[10,Y, 20,Y]},
      {c:0, n:2, w:W, p:[22,Y, 32,Y]},
      {c:0, n:3, w:W, p:[34,Y, 44,Y]}
    ]
  });
  const p=n=>V.parNet[n].pistes[0];
  return {p0:p(0), p2:p(2), p3:p(3), r:r};
}
function desPiste(pi,couche){
  return {type:"piste", piste:pi, couche:(couche==null?0:couche), net:pi.n};
}
const MEV_COUCHE={couche:0, quoi:"", seul:null};
const OPTS={z0:50, f1:1e8, f2:5e9, points:11, fc:1e9};

T("Ctrl+clic empile les morceaux, un clic simple les remplace",()=>{
  const L=ligneCoupee();
  selPoser(desPiste(L.p0),MEV_COUCHE,false);
  if(V.sel.length!==1)throw new Error("un clic pose UN morceau, "+V.sel.length);
  selPoser(desPiste(L.p2),MEV_COUCHE,true);
  selPoser(desPiste(L.p3),MEV_COUCHE,true);
  if(V.sel.length!==3)throw new Error("trois morceaux attendus, "+V.sel.length);
  /* Le même objet recliqué avec Ctrl SORT de la sélection : c'est ce qui rend
     le geste réversible sans avoir à tout reprendre. */
  selPoser(desPiste(L.p2),MEV_COUCHE,true);
  if(V.sel.length!==2)throw new Error("le morceau recliqué doit sortir, "+
                                      V.sel.length);
  if(V.sel.some(e=>e.s.piste===L.p2))
    throw new Error("c'est le mauvais morceau qui est sorti");
  /* Et un clic SANS Ctrl remplace tout : sans cela on ne pourrait plus revenir
     à une sélection simple qu'en vidant à la main. */
  selPoser(desPiste(L.p3),MEV_COUCHE,false);
  if(V.sel.length!==1||V.sel[0].s.piste!==L.p3)
    throw new Error("le clic simple ne remplace pas : "+V.sel.length);
});

T("le reflet suit la dernière entrée : les fiches lisent le dernier clic",()=>{
  const L=ligneCoupee();
  selPoser(desPiste(L.p0),MEV_COUCHE,false);
  if(V.net!==0)throw new Error("V.net devrait refléter le net 0, "+V.net);
  selPoser(desPiste(L.p3),MEV_COUCHE,true);
  if(V.net!==3)throw new Error("le reflet doit suivre le dernier, "+V.net);
  if(V.mev.couche!==0)throw new Error("la portée du dernier clic est sa couche");
  /* Les listes marquent TOUS les nets retenus, pas seulement le dernier. */
  const nets=[...selNets()].sort();
  if(nets.join(",")!=="0,3")throw new Error("nets retenus : "+nets.join(","));
  /* Vider remet l'état d'avant tout clic : c'est Échap, et le bouton du
     panneau. */
  selPoser(null,null,false);
  if(V.sel.length||V.net!==-1||V.comp!=="")
    throw new Error("la sélection vidée doit tout remettre à zéro");
});

T("la même piste prise deux fois ne part qu'une fois",()=>{
  /* LA RÉGRESSION QUI MENAÇAIT : cliquer une piste, puis Ctrl+Maj+clic pour
     prendre son net entier. La piste est alors dans les deux entrées, et sans
     dédoublonnage elle se chaînerait avec elle-même — deux tronçons au même
     endroit, une longueur double, et un raccord que le serveur compterait. */
  const L=ligneCoupee();
  selPoser(desPiste(L.p0),MEV_COUCHE,false);
  selPoser({type:"net", net:0}, mdlMevTout(), true);
  const liste=simZPistes();
  if(liste.length!==1)
    throw new Error("une seule piste attendue, "+liste.length);
});

T("ce qui ne se touche pas fait deux lots ; ce qui se touche, un seul",()=>{
  const L=ligneCoupee();
  let lots=simLotsDePistes([{piste:L.p0,couche:0},{piste:L.p2,couche:0}]);
  if(lots.length!==2)throw new Error("deux lots attendus, "+lots.length);

  /* Deux pistes du MÊME net, bout à bout : un seul parcours, donc un seul lot —
     et c'est ce qui garde le comportement d'avant sur une liaison routée en
     plusieurs segments. */
  carte({nets:["RF1","GND"], pistes:[
    {c:0, n:0, w:W, p:[10,Y, 20,Y]},
    {c:0, n:0, w:W, p:[20,Y, 30,Y]}
  ]});
  const a=V.parNet[0].pistes[0], b=V.parNet[0].pistes[1];
  lots=simLotsDePistes([{piste:a,couche:0},{piste:b,couche:0}]);
  if(lots.length!==1)throw new Error("un seul lot attendu, "+lots.length);
  if(lots[0].length!==2)throw new Error("le lot porte les deux pistes");

  /* MÊME POINT, NETS DIFFÉRENTS : deux lots. Un via qui passe au ras d'une
     pastille voisine est le cas ordinaire d'une carte dense, et les fondre
     inventerait une liaison que la carte ne porte pas. */
  carte({nets:["RF1","GND","RF2"], pistes:[
    {c:0, n:0, w:W, p:[10,Y, 20,Y]},
    {c:0, n:2, w:W, p:[20,Y, 30,Y]}
  ]});
  lots=simLotsDePistes([{piste:V.parNet[0].pistes[0],couche:0},
                        {piste:V.parNet[2].pistes[0],couche:0}]);
  if(lots.length!==2)
    throw new Error("nets différents au même point : deux lots, pas "+
                    lots.length);
});

T("un lot par morceau, et chacun ne part qu'avec ses tronçons",()=>{
  const L=ligneCoupee();
  selPoser(desPiste(L.p0),MEV_COUCHE,false);
  selPoser(desPiste(L.p2),MEV_COUCHE,true);
  selPoser(desPiste(L.p3),MEV_COUCHE,true);
  const r=SIM_IPC.problemes(OPTS);
  if(r.erreur)throw new Error("refus inattendu : "+r.erreur);
  if(r.lots.length!==3)throw new Error("trois lots attendus, "+r.lots.length);
  /* CHAQUE DOCUMENT EST COMPLET ET SÉPARÉ : un tronçon, son net, sa longueur.
     Un lot qui emporterait le cuivre du voisin rendrait un S21 de la ligne
     entière en ignorant les composants — le chiffre exact qu'on ne veut pas. */
  const nets=r.lots.map(p=>p.doc.net).join(",");
  if(nets!=="RF1,RF2,RF3")
    throw new Error("l'ordre des lots suit les clics : "+nets);
  for(const p of r.lots){
    const o=p.doc.geometry.objects;
    if(o.length!==1)
      throw new Error("un tronçon par lot, "+o.length+" dans "+p.doc.net);
    if(Math.abs(o[0].length-10)>1e-6)
      throw new Error("longueur "+o[0].length+" au lieu de 10 pour "+p.doc.net);
    if(!p.titre||p.titre.indexOf(p.doc.net)<0)
      throw new Error("le titre du lot doit nommer son net : "+p.titre);
  }
});

T("un seul morceau désigné rend un seul lot, par le chemin d'avant",()=>{
  /* CE QU'ON PROTÈGE ICI : un net de masse dont le cuivre est en îlots ne doit
     pas partir en autant de requêtes parce qu'on l'a effleuré. Un clic, un
     Maj+clic, un net choisi dans la liste : un lot, et le même document que
     `probleme` rendait. */
  const L=ligneCoupee();
  selPoser({type:"net", net:0}, mdlMevTout(), false);
  const r=SIM_IPC.problemes(OPTS);
  if(r.erreur)throw new Error("refus inattendu : "+r.erreur);
  if(r.lots.length!==1)throw new Error("un seul lot attendu, "+r.lots.length);
  const seul=SIM_IPC.probleme(OPTS);
  if(seul.doc.geometry.objects.length!==r.lots[0].doc.geometry.objects.length)
    throw new Error("les deux chemins doivent rendre le même document");
});

T("au-delà du plafond, tout part dans un seul document — et la note le dit",()=>{
  /* AUCUN PLAFOND SILENCIEUX : dix-sept morceaux disjoints seraient dix-sept
     allers-retours au serveur. On retombe sur le comportement d'avant, en
     disant que la comparaison n'a pas eu lieu. */
  const pistes=[], nets=["GND"];
  for(let i=0;i<SIM_LOTS_MAX+1;i++){
    nets.push("RF"+i);
    pistes.push({c:0, n:i+1, w:W, p:[2+i*3, Y, 4+i*3, Y]});
  }
  carte({nets:nets, pistes:pistes});
  V.sel=pistes.map((_,i)=>({s:desPiste(V.parNet[i+1].pistes[0]),
                            mev:MEV_COUCHE}));
  selRefleter();
  const r=SIM_IPC.problemes(OPTS);
  if(r.erreur)throw new Error("refus inattendu : "+r.erreur);
  if(r.lots.length!==1)
    throw new Error("un seul document attendu au-delà du plafond, "+
                    r.lots.length);
  if(!r.lots[0].notes.some(n=>/morceaux qui ne se touchent pas/.test(n)))
    throw new Error("la note manque : "+JSON.stringify(r.lots[0].notes));
  if(r.lots[0].doc.geometry.objects.length!==SIM_LOTS_MAX+1)
    throw new Error("le document unique porte tous les tronçons, "+
                    r.lots[0].doc.geometry.objects.length);
});

T("un morceau écarté est nommé, jamais tu",()=>{
  /* Une piste posée sur une couche absente de l'empilage de calcul n'a pas
     d'impédance. Son lot ne peut pas être rendu ; son absence du tableau se
     lirait comme un oubli si personne ne la nommait. */
  carte({nets:["RF1","GND","RF2"], pistes:[
    {c:0, n:0, w:W, p:[10,Y, 20,Y]},
    {c:9, n:2, w:W, p:[24,Y, 34,Y]}     // couche hors empilage
  ]});
  V.sel=[{s:desPiste(V.parNet[0].pistes[0],0), mev:MEV_COUCHE},
         {s:desPiste(V.parNet[2].pistes[0],9), mev:{couche:9,quoi:"",seul:null}}];
  selRefleter();
  const r=SIM_IPC.problemes(OPTS);
  if(r.erreur)throw new Error("refus inattendu : "+r.erreur);
  if(r.lots.length!==1)throw new Error("un lot calculable, "+r.lots.length);
  if(!r.lots[0].notes.some(n=>/écarté/.test(n)))
    throw new Error("l'écart doit être dit : "+JSON.stringify(r.lots[0].notes));
});

T("la carte peint tous les lots, et le reflet est remis en place",()=>{
  /* LE PANNEAU NE DÉPLIE QU'UNE FICHE, LA CARTE MONTRE TOUT : c'est ce qui
     répond d'un coup d'œil à « est-ce 50 Ω partout ». `simPourChaqueLot` pose
     le reflet le temps de peindre — s'il ne le remettait pas, la fiche
     afficherait le dernier lot peint au lieu de celui qu'on a déplié. */
  const faux=(z0,n)=>({res:{segments:[{z0:z0, longueur:10, couche:0,
                                       largeur:0.4, nom_couche:"Top"}],
                            ligne:{z0_min:z0, z0_max:z0, z0_moyen:z0,
                                   longueur:10, troncons:1}},
                       objets:[{couche:"Top"}], rang:n, titre:"lot"+n});
  SIM.lots=[faux(50,1), faux(72,2)];
  SIM.saisie.cible=50; SIM.saisie.tolPct=10;
  simLotMirroir(0);
  const vus=[];
  simPourChaqueLot(l=>vus.push(l.rang+":"+SIM.res.ligne.z0_moyen));
  if(vus.join(" ")!=="1:50 2:72")throw new Error("lots peints : "+vus.join(" "));
  if(SIM.res!==SIM.lots[0].res)
    throw new Error("le reflet n'a pas été remis en place");
  if(!simLotsMultiples())throw new Error("deux lots, c'est multiple");

  /* Le tableau de synthèse : c'est lui la réponse à la question posée. */
  const h=simTableauLots();
  if(!/2 morceaux sélectionnés/.test(h))
    throw new Error("le compte des morceaux manque");
  if(!/1 sur 2 dans la tolérance/.test(h))
    throw new Error("le verdict d'ensemble est faux : "+h.slice(0,200));
  const b=simLotBilan(SIM.lots[1]);
  if(b.dehors!==1)throw new Error("le lot 2 est hors tolérance");
  simOublierRes();
  if(SIM.lots.length||SIM.res)throw new Error("tout doit s'oublier ensemble");
});

/* ==========================================================================
   LE VOISINAGE — CE QUI PART POUR LA DIAPHONIE ET LA Z DIFFÉRENTIELLE
   --------------------------------------------------------------------------
   L'AGRESSEUR N'EST JAMAIS DANS LA SÉLECTION, et l'autre moitié d'une paire
   non plus : on désigne un net, pas deux. Sans ce que la page joint au
   document, les deux onglets n'ont rien à calculer, quel que soit le solveur
   derrière.

   CE QUE CES CAS VERROUILLENT est le CONTRAT — ce qui part, ce qui ne part
   pas, sous quel format et dans quelle unité. L'appariement lui-même et la
   physique sont au serveur, qui les fait pour les deux outils à la fois, et
   `rust/ligne_mom/tests/banc` les mesure.
   ========================================================================== */

/* La carte de laboratoire, plus une piste voisine parallèle à `dy` de l'axe. */
function carteVoisine(dy,net,couche){
  const r=carte({nets:["N$1","GND","AGR"],
                 pistes:[{c:0, n:0, w:W, p:[X1,Y, X2,Y]},
                         {c:(couche==null?0:couche), n:2, w:W,
                          p:[X1,Y+dy, X2,Y+dy]}]});
  /* La PORTÉE reste le net 0 : la voisine n'est pas sélectionnée, et c'est
     tout le point. */
  V.net=0;
  if(net)V.modele.nets[2]=net;
  return r;
}

T("le cuivre qui longe la sélection part avec le problème",()=>{
  carteVoisine(0.65);
  const g=simSegments();
  const v=simVoisinageIpc(g.envoi,g.objets);
  if(v.length!==1)
    throw new Error(v.length+" tronçon(s) de voisinage au lieu de 1");
  const o=v[0];
  if(o.net!=="AGR")throw new Error("net « "+o.net+" »");
  if(o.layer!==simRangCu(0))throw new Error("couche "+o.layer);
  if(Math.abs(o.width-W)>1e-9)throw new Error("largeur "+o.width);
  if(!(o.copper_thickness>0))
    throw new Error("le voisinage part sans épaisseur de cuivre");
  if(Math.abs(o.start[1]-(Y+0.65))>1e-6)
    throw new Error("la voisine est envoyée en y="+o.start[1]);
  /* ET IL ATTEINT LE DOCUMENT, avec le temps de montée. */
  const d=simDocIpc(null,0,{z0:50,f1:1e8,f2:5e9,points:11,fc:1e9,tr:0}).doc;
  if(!d.voisinage||d.voisinage.length!==1)
    throw new Error("le document n'emporte pas le voisinage : "+
                    JSON.stringify(d.voisinage));
  if(!("temps_montee" in d.analyse))
    throw new Error("l'analyse ne porte pas le temps de montée");
});

T("ce qui ne peut pas longer ne part pas",()=>{
  /* TROIS EXCLUSIONS, toutes du ressort de la page : la sélection elle-même,
     une autre couche de cuivre, et ce qui est hors de portée. Le reste —
     parallélisme, recouvrement, écart exact — est au serveur. */
  carteVoisine(30.0);
  let g=simSegments();
  if(simVoisinageIpc(g.envoi,g.objets).length)
    throw new Error("une piste à 30 mm est envoyée comme voisine");

  carteVoisine(0.65,null,1);
  g=simSegments();
  if(simVoisinageIpc(g.envoi,g.objets).length)
    throw new Error("une piste d'une autre couche est envoyée comme voisine");

  /* Les deux pistes du MÊME net : la seconde est dans la sélection, donc pas
     dans le voisinage. */
  carte({nets:["N$1","GND"],
         pistes:[{c:0, n:0, w:W, p:[X1,Y, X2,Y]},
                 {c:0, n:0, w:W, p:[X1,Y+0.65, X2,Y+0.65]}]});
  V.net=0;
  g=simSegments();
  if(simVoisinageIpc(g.envoi,g.objets).length)
    throw new Error("une piste sélectionnée est envoyée comme sa propre voisine");
});

T("le voisinage part en millimètres, même quand le fichier est en pouces",()=>{
  /* LA CONVERSION EST LA MÊME QUE POUR LA GÉOMÉTRIE, et il faut qu'elle le
     soit : le serveur compare les deux listes entre elles pour apparier. Une
     seule des deux en pouces, et il n'y aurait plus jamais de longement — ni
     erreur, ni chiffre, juste un silence. */
  carteVoisine(0.65);
  V.unite="in";
  const g=simSegments();
  const v=simVoisinageIpc(g.envoi,g.objets);
  if(v.length!==1)
    throw new Error(v.length+" tronçon(s) en pouces au lieu de 1");
  const k=simKUnite();
  if(Math.abs(v[0].start[1]-(Y+0.65)*k)>1e-6)
    throw new Error("la voisine sort en "+v[0].start[1]+" au lieu de "+
                    ((Y+0.65)*k));
  if(Math.abs(v[0].width-W*k)>1e-9)
    throw new Error("la largeur sort en "+v[0].width);
  V.unite="MM";
});

/* ==========================================================================
   CROSSTALK — LES TROIS MESURES QUE SEULE CETTE PAGE PEUT FAIRE
   --------------------------------------------------------------------------
   L'onglet Crosstalk demande à la page trois choses que la simulation
   d'impédance ne demandait pas, et sans lesquelles les contrôles de plan de
   référence ne diraient RIEN : les positions des vias de couture sur
   l'ABSCISSE du parcours, les discontinuités du plan sous la piste, et les
   perçages de masse. Une liste vide de zones à risque se lit « rien à
   signaler » — ce qui est exactement le contraire de « on n'a pas regardé »,
   et c'est cette différence-là que les cas ci-dessous défendent.
   ========================================================================== */

/* La même carte, mais dont le plan est sur la couche du DESSOUS : c'est celui
   que le crosstalk sonde, là où `plan()` en pose un sur la couche de la piste
   pour mesurer l'écart coplanaire. */
function planDessous(o,trous){return {c:1, n:1, g:[{o:o, t:trous||[]}]};}

T("une voisine part avec ses écarts à la masse, comme la sélection",()=>{
  /* LES DEUX MOITIÉS DU DOCUMENT SE MESURENT AVEC LA MÊME RÈGLE, et c'est ce
     que ce cas défend. `simEcartsEn` compare des INDICES de net — c'est ce que
     porte la grille des arêtes ; lui passer des noms rendait `refs.has(...)`
     toujours faux, et chaque voisine partait avec un écart nul. Rien ne
     levait : le serveur en concluait simplement qu'aucun cuivre de masse ne
     s'interpose jamais, donc un couplage PESSIMISTE sur toute carte arrosée.
     C'est exactement le genre de faux silencieux qui ne se voit sur aucun
     écran. */
  carte({plans:[plan(1,rect(2,2,58,38),[rect(2,Y-0.4,58,Y+0.4)])],
         pistes:[{c:0, n:0, w:W, p:[X1,Y, X2,Y]},
                 {c:0, n:2, w:W, p:[X1,Y+1.2, X2,Y+1.2]}]});
  const g=simSegments();
  if(!(g.envoi[0].gap_left>0))
    throw new Error("la sélection doit voir la masse : "+g.envoi[0].gap_left);
  const v=simVoisinageIpc(g.envoi,g.objets);
  if(!v.length)throw new Error("la voisine doit partir");
  if(!(v[0].gap_left>0)&&!(v[0].gap_right>0))
    throw new Error("la voisine part sans écart à la masse : "+
                    v[0].gap_left+" / "+v[0].gap_right);
});

T("l'abscisse curviligne d'un point suit le parcours, pas la carte",()=>{
  carte();
  const par=simXtParcoursIpc(simSegments());
  if(Math.abs(par.total-(X2-X1))>0.01)
    throw new Error("le parcours doit faire 40 mm : "+par.total);
  /* C'EST CETTE PROJECTION QUI MET UN VIA DE COUTURE ET UN PIC DE COUPLAGE AU
     MÊME ENDROIT sur la carte, et c'est toute sa raison d'être. */
  const s=simXtAbscisseIpc(par,X1+5,Y+1);
  if(Math.abs(s-5)>0.05)
    throw new Error("un point à 5 mm du départ doit sortir à 5 : "+s);
  /* LA PROJECTION EST TOUJOURS DÉFINIE, et c'est aux appelants de dire à
     quelle distance ils cessent d'y croire : la couture a son couloir, les
     vias de masse leur rayon. Un point situé au-delà du bout de la piste
     tombe donc sur le bout — et c'est bien ce qu'on veut, parce que sa
     DISTANCE, elle, porte l'écart et le fera écarter. */
  if(simXtAbscisseIpc(par,X1-9,Y)>0.01)
    throw new Error("un point avant le départ se rabat sur l'origine");
  if(simXtAbscisseIpc({liste:[],total:0},X1,Y)!==-1)
    throw new Error("un parcours vide n'a pas d'abscisse du tout");
});

T("les vias de couture sortent à leur abscisse, du bon côté",()=>{
  carte({plans:[plan(1,rect(2,2,58,38),[rect(X1-1,Y-0.4,X2+1,Y+0.4)])],
         percages:[{x:X1+5, y:Y+1, d:0.4, n:1, p:"PTH"},
                   {x:X1+20, y:Y+1, d:0.4, n:1, p:"PTH"},
                   {x:X1+12, y:Y-1, d:0.4, n:1, p:"PTH"},
                   /* Hors couloir : il ne coud rien. */
                   {x:X1+30, y:Y+9, d:0.4, n:1, p:"PTH"}]});
  const pos=simXtCoutureIpc(simXtParcoursIpc(simSegments()),simRefIdx());
  if(pos.length!==3)
    throw new Error("trois vias dans le couloir, "+pos.length+" comptés");
  if(Math.abs(pos[0].s-5)>0.05||Math.abs(pos[2].s-20)>0.05)
    throw new Error("abscisses 5, 12 et 20 attendues : "+
                    JSON.stringify(pos.map(p=>p.s)));
  /* LES DEUX BORDS SE DISTINGUENT : le serveur mesure le pas de couture côté
     par côté, et confondre les deux fabriquerait des trous qui n'existent pas
     sur un cuivre cousu en quinconce. */
  if(pos[0].cote!==pos[2].cote)
    throw new Error("deux vias du même bord doivent avoir le même côté");
  if(pos[1].cote===pos[0].cote)
    throw new Error("le via de l'autre bord doit changer de signe");
});

T("un plan qu'on ne sait pas sonder rend null, jamais une liste vide",()=>{
  /* AUCUN CONTOUR DE PLAN SOUS LE PARCOURS : on ne SAIT pas où le cuivre est,
     ce qui n'est pas la même chose que savoir qu'il est partout. Rendre une
     liste vide ferait écrire « aucune zone de vigilance » sous un contrôle qui
     n'a jamais eu lieu. */
  carte();
  const f=simXtFentes(simXtParcoursIpc(simSegments()),simRefIdx());
  if(f!==null)
    throw new Error("sans contour de plan, il faut null : "+JSON.stringify(f));
});

T("une fente du plan sous le parcours est trouvée et localisée",()=>{
  /* LE PLAN, EN DEUX MORCEAUX : il s'arrête à 10 mm du départ de la piste et
     reprend 10 mm plus loin. C'est exactement ce que fait une découpe de plan,
     et c'est ce qui produit un pic de couplage là où le plan paraît continu
     partout ailleurs. */
  carte({plans:[planDessous(rect(2,2,X1+10,38)),
                planDessous(rect(X1+20,2,58,38))]});
  const par=simXtParcoursIpc(simSegments());
  const f=simXtFentes(par,simRefIdx());
  if(!f||!f.length)
    throw new Error("la fente doit être trouvée : "+JSON.stringify(f));
  if(Math.abs(f[0].s-10)>1.0)
    throw new Error("la fente commence vers 10 mm : "+JSON.stringify(f[0]));
  if(Math.abs(f[0].longueur-10)>1.5)
    throw new Error("elle dure une dizaine de millimètres : "+
                    JSON.stringify(f[0]));
  if(!f[0].quoi)throw new Error("une zone doit dire ce qui a été vu");
  /* ET UN PLAN CONTINU N'EN A PAS. */
  carte({plans:[planDessous(rect(2,2,58,38))]});
  const rien=simXtFentes(simXtParcoursIpc(simSegments()),simRefIdx());
  if(rien===null||rien.length)
    throw new Error("un plan continu n'a pas de fente : "+
                    JSON.stringify(rien));
});

T("une fente FINE du plan (0,3 mm) est vue, avec sa largeur et sa position",()=>{
  /* LA FENTE DU CAS 4 DE LA CARTE D'ESSAI DU BANC CROSSTALK, en plus fin :
     0,3 mm, soit moins d'un pas de sonde (0,5 mm). La sonde à pas seule la
     manquait une fois sur deux, et la jetait toujours (« moins de 1,5 pas ») ;
     ses deux arêtes la bornent maintenant exactement. */
  carte({plans:[planDessous(rect(2,2,X1+10,38)),
                planDessous(rect(X1+10.3,2,58,38))]});
  const f=simXtFentes(simXtParcoursIpc(simSegments()),simRefIdx());
  if(!f||f.length!==1)
    throw new Error("une fente de 0,3 mm doit être vue, une seule : "+
                    JSON.stringify(f));
  if(Math.abs(f[0].s-10)>0.01)
    throw new Error("elle commence à 10 mm, au bord du plan : "+
                    JSON.stringify(f[0]));
  if(Math.abs(f[0].longueur-0.3)>0.01)
    throw new Error("elle fait 0,3 mm, mesurée sur ses bords : "+
                    JSON.stringify(f[0]));
  if(!f[0].plans||f[0].plans.length!==1||!f[0].quoi)
    throw new Error("la fente nomme son plan : "+JSON.stringify(f[0]));
  /* UN TROU DE 0,2 MM dans un plan plein est une fente aussi. */
  carte({plans:[planDessous(rect(2,2,58,38),[rect(X1+25,5,X1+25.2,35)])]});
  const c=simXtFentes(simXtParcoursIpc(simSegments()),simRefIdx());
  if(!c||c.length!==1||Math.abs(c[0].s-25)>0.01||Math.abs(c[0].longueur-0.2)>0.01)
    throw new Error("un trou de 0,2 mm est une fente : "+JSON.stringify(c));
  /* ET LA FENTE LARGE GARDE SES BORDS EXACTS : 10 mm pile. */
  carte({plans:[planDessous(rect(2,2,X1+10,38)),
                planDessous(rect(X1+20,2,58,38))]});
  const g=simXtFentes(simXtParcoursIpc(simSegments()),simRefIdx());
  if(!g||g.length!==1||Math.abs(g[0].s-10)>0.01||Math.abs(g[0].longueur-10)>0.01)
    throw new Error("la fente de 10 mm est bornée par ses arêtes : "+
                    JSON.stringify(g));
});

T("la fente part avec ses détours d1 / d2, sa largeur et les plans qui ferment le retour",()=>{
  /* LE PLAN DU DESSOUS, PLEIN, FENDU EN TRAVERS DE LA PISTE : 2 mm de large
     (x de X1+19 à X1+21), de 8 mm sous la piste à 12 mm au-dessus. Le retour
     la contourne par le haut — 12 mm, à GAUCHE du sens de marche (+y pour
     une piste qui va vers +x) : d1 — ou par le bas, 8 mm : d2. C'est ce que
     le serveur ne peut pas mesurer, et dont son terme d'impédance commune
     (Ott, crosstalk 4.5.0) a besoin. */
  const morceaux=[planDessous(rect(2,2,X1+19,38)), planDessous(rect(X1+21,2,58,38)),
                  planDessous(rect(X1+19,2,X1+21,Y-8)),
                  planDessous(rect(X1+19,Y+12,X1+21,38))];
  carte({plans:morceaux});
  let f=simXtFentes(simXtParcoursIpc(simSegments()),simRefIdx());
  if(!f||f.length!==1)
    throw new Error("une fente attendue : "+JSON.stringify(f));
  let t=f[0];
  if(Math.abs(t.s-19)>1.0)
    throw new Error("la fente commence vers 19 mm : "+JSON.stringify(t));
  if(!(Math.abs(t.d1-12)<=1.0))
    throw new Error("d1 — à gauche du sens de marche, vers +y — vaut 12 mm : "+
                    JSON.stringify(t));
  if(!(Math.abs(t.d2-8)<=1.0))
    throw new Error("d2 — à droite, vers −y — vaut 8 mm : "+JSON.stringify(t));
  if(!(t.largeur>=1.5&&t.largeur<=3.0))
    throw new Error("la fente fait 2 mm de large, au pas de sonde près : "+
                    JSON.stringify(t));
  if(t.borne)throw new Error("le plan se referme des deux côtés : pas de plafond");
  if(!Array.isArray(t.retour)||t.retour.length)
    throw new Error("aucun plan ne ferme le retour sous la fente : "+
                    JSON.stringify(t.retour));
  if(Math.abs(t.x-(X1+20))>1.0||Math.abs(t.y-Y)>0.1)
    throw new Error("le franchissement est au milieu de la fente, en mm : "+
                    JSON.stringify(t));
  /* ET L'IMAGE DU PLAN (option B du serveur, crosstalk 4.6.0), en mm : sur
     l'axe de la piste un trou de 2 mm exact, les arêtes de quatre contours
     jointifs n'y font pas de bord ; au-delà du bout de la fente, plein. */
  const im=t.maillage;
  if(!im||im.plans.length!==1||im.plans[0].nom!==t.plans[0])
    throw new Error("l'image porte le plan fendu : "+JSON.stringify(im&&im.plans.map(p=>p.nom)));
  const ligne=v=>im.plans[0].lignes[Math.round((v-im.v0)/im.pas)];
  const axe=ligne(0);
  if(axe.length!==4||Math.abs(axe[1]+1)>0.01||Math.abs(axe[2]-1)>0.01)
    throw new Error("sur l'axe, un trou de 2 mm exact : "+JSON.stringify(axe));
  if(ligne(14).length!==2)
    throw new Error("au-delà du bout de la fente, le plan est plein : "+JSON.stringify(ligne(14)));
  /* UN SECOND PLAN PLEIN DERRIÈRE (Pwr) : il FERME le retour, et `retour`
     le nomme — le serveur n'appliquera pas le terme (cas 4b du banc : fente
     sur un plan, l'autre intact). Seul le plan fendu manque. */
  const empilage=[
    {nom:"Top",  seq:1, ep:0.035, type:"CONDUCTOR"},
    {nom:"D1",   seq:2, ep:0.2,   type:"DIELECTRIC", dk:"4.3", df:"0.02"},
    {nom:"Gnd",  seq:3, ep:0.035, type:"PLANE"},
    {nom:"D2",   seq:4, ep:0.2,   type:"DIELECTRIC", dk:"4.3", df:"0.02"},
    {nom:"Pwr",  seq:5, ep:0.035, type:"PLANE"}
  ];
  carte({empilage:empilage, couches:["Top","Gnd","Pwr"],
         plans:morceaux.concat([{c:2, n:2, g:[{o:rect(2,2,58,38), t:[]}]}])});
  f=simXtFentes(simXtParcoursIpc(simSegments()),simRefIdx());
  if(!f||f.length!==1)throw new Error("la fente doit rester vue");
  if(f[0].retour.join()!=="Pwr")
    throw new Error("le plan plein du dessous ferme le retour : "+
                    JSON.stringify(f[0].retour));
  if(f[0].plans.join()!=="Gnd")
    throw new Error("seul le plan fendu manque : "+JSON.stringify(f[0].plans));
  if(!(Math.abs(f[0].d1-12)<=1.0&&Math.abs(f[0].d2-8)<=1.0))
    throw new Error("les détours ne changent pas : "+JSON.stringify(f[0]));
  /* L'image porte le plan fendu, puis le plein qui ferme le retour. */
  const im2=f[0].maillage;
  if(!im2||im2.plans.map(p=>p.nom).join()!=="Gnd,Pwr"||
     im2.plans[1].lignes.some(l=>l.length!==2))
    throw new Error("le plan fendu puis le plan plein : "+
                    JSON.stringify(im2&&im2.plans.map(p=>[p.nom,p.lignes[0]])));
  /* ET LE SENS DE MARCHE : la même piste dessinée à rebours échange d1 et
     d2 — gauche et droite se définissent dans le sens du parcours, comme le
     côté de la couture que le serveur lit. */
  carte({plans:morceaux, piste:{p:[X2,Y, X1,Y]}});
  f=simXtFentes(simXtParcoursIpc(simSegments()),simRefIdx());
  if(!f||f.length!==1)throw new Error("la fente doit être vue à rebours aussi");
  if(!(Math.abs(f[0].d1-8)<=1.0&&Math.abs(f[0].d2-12)<=1.0))
    throw new Error("à rebours, d1 et d2 s'échangent : "+JSON.stringify(f[0]));
});

T("sous une découpe, le plan de repli est sondé lui aussi",()=>{
  /* LE CAS DE DESIGN1 : le plan le plus proche est découpé sous la piste, et
     le serveur retombe sur le plan SUIVANT de l'empilage. Si celui-ci n'a pas
     de cuivre non plus, il doit être nommé : sinon la section se résout sur
     une référence qui n'existe pas — à la même hauteur quand l'épaisseur
     entre les deux plans manque — et le longement sans plan sort identique à
     son jumeau sur plan plein. */
  const empilage=[
    {nom:"Top",  seq:1, ep:0.035, type:"CONDUCTOR"},
    {nom:"D1",   seq:2, ep:0.2,   type:"DIELECTRIC", dk:"4.3", df:"0.02"},
    {nom:"Gnd",  seq:3, ep:0.035, type:"PLANE"},
    {nom:"D2",   seq:4, ep:0.2,   type:"DIELECTRIC", dk:"4.3", df:"0.02"},
    {nom:"Pwr",  seq:5, ep:0.035, type:"PLANE"}
  ];
  const decoupe=[planDessous(rect(2,2,58,38),[rect(X1-2,Y-3,X2+2,Y+3)])];
  /* Pwr SANS CUIVRE : les deux plans manquent. */
  carte({empilage:empilage, couches:["Top","Gnd","Pwr"], plans:decoupe});
  let f=simXtFentes(simXtParcoursIpc(simSegments()),simRefIdx());
  if(!f||!f.length)throw new Error("la découpe doit être trouvée");
  if(f[0].plans.join()!=="Gnd,Pwr")
    throw new Error("les deux plans manquent : "+JSON.stringify(f[0].plans));
  /* Pwr PLEIN : il referme le retour, seul Gnd est nommé. */
  carte({empilage:empilage, couches:["Top","Gnd","Pwr"],
         plans:decoupe.concat([{c:2, n:2, g:[{o:rect(2,2,58,38), t:[]}]}])});
  f=simXtFentes(simXtParcoursIpc(simSegments()),simRefIdx());
  if(!f||!f.length||f[0].plans.join()!=="Gnd")
    throw new Error("seul Gnd manque : "+JSON.stringify(f&&f[0]&&f[0].plans));
});

T("le cuivre d'un autre net sur la couche de plan est un trou du retour",()=>{
  /* LE COURANT NE PASSE PAS DANS LE CUIVRE D'UN AUTRE NET : une flaque
     d'alimentation posée sur la couche de plan est une fente du retour tout
     autant qu'une absence de cuivre. La compter comme du plan ferait annoncer
     continu un retour qui ne l'est pas. */
  carte({plans:[planDessous(rect(2,2,58,38),[rect(X1+10,2,X1+20,38)]),
                {c:1, n:2, g:[{o:rect(X1+10,2,X1+20,38), t:[]}]}]});
  const f=simXtFentes(simXtParcoursIpc(simSegments()),simRefIdx());
  if(!f||!f.length)
    throw new Error("le cuivre étranger doit ressortir comme une fente : "+
                    JSON.stringify(f));
  if(Math.abs(f[0].s-10)>1.0)
    throw new Error("elle commence vers 10 mm : "+JSON.stringify(f[0]));
});

T("les perçages de masse partent en supposant la portée, et on le dit",()=>{
  carte({plans:[plan(1,rect(2,2,58,38),[rect(X1-1,Y-0.4,X2+1,Y+0.4)])],
         percages:[{x:X1+5, y:Y+1, d:0.4, n:1, p:"PTH"},
                   /* Hors du rayon de retour : il ne referme rien ici. */
                   {x:X1+5, y:Y+12, d:0.4, n:1, p:"PTH"}]});
  const v=simXtViasMasseIpc(simXtParcoursIpc(simSegments()),simRefIdx());
  if(v.length!==1)
    throw new Error("un seul perçage à portée, "+v.length+" envoyé(s)");
  /* LA PORTÉE EST SUPPOSÉE TRAVERSANTE : l'IPC-2581 ne déclare pas les couches
     d'un perçage. C'est une hypothèse OPTIMISTE, et le document doit la dire. */
  if(v[0].a!==simRangCu(0)||v[0].b!==simRangCu(LT.cu.length-1))
    throw new Error("la portée supposée doit couvrir l'empilage : "+
                    JSON.stringify(v[0]));
});

T("le voisinage du crosstalk voit les couches adjacentes, pas celui de la simulation",()=>{
  /* TROIS CUIVRES : deux signaux face à face et un plan. C'est le cas que la
     section droite ne sait PAS décrire — deux pistes superposées —, et
     précisément pour cela qu'il doit arriver au serveur : c'est lui qui dit
     qu'il ne sait pas le modéliser, et le taire ferait lire un couplage nul là
     où il est maximal. */
  carte({empilage:[{nom:"Top",  seq:1, ep:0.035, type:"CONDUCTOR"},
                   {nom:"D1",   seq:2, ep:0.1, type:"DIELECTRIC", dk:"4.3"},
                   {nom:"In1",  seq:3, ep:0.035, type:"CONDUCTOR"},
                   {nom:"D2",   seq:4, ep:0.2, type:"DIELECTRIC", dk:"4.3"},
                   {nom:"Bot",  seq:5, ep:0.035, type:"PLANE"}],
         couches:["Top","In1","Bot"],
         pistes:[{c:0, n:0, w:W, p:[X1,Y, X2,Y]},
                 {c:1, n:2, w:W, p:[X1,Y, X2,Y]}]});
  const g=simSegments();
  const sans=simVoisinageIpc(g.envoi,g.objets);
  const avec=simVoisinageIpc(g.envoi,g.objets,true);
  if(sans.length)
    throw new Error("la simulation ne regarde que la couche de la sélection, "+
                    sans.length+" tronçon(s) retenus");
  if(!avec.length)
    throw new Error("le crosstalk doit voir la piste superposée");
  if(avec[0].layer===g.envoi[0].layer)
    throw new Error("la voisine doit être sur une AUTRE couche : "+
                    avec[0].layer);
});

T("le document de crosstalk porte les trois mesures, et pas les ports",()=>{
  carte({plans:[planDessous(rect(2,2,58,38))],
         percages:[{x:X1+5, y:Y+1, d:0.4, n:1, p:"PTH"},
                   {x:X1+20, y:Y+1, d:0.4, n:1, p:"PTH"}]});
  const p=SIM_IPC.problemeCrosstalk(simSaisie());
  if(p.erreur)throw new Error("le document est refusé : "+p.erreur);
  const d=p.doc;
  if(!d.agresseurs||d.agresseurs.length!==1)
    throw new Error("l'agresseur est la sélection : "+
                    JSON.stringify(d.agresseurs));
  if(!d.couture||!d.couture.positions.length)
    throw new Error("les positions de couture doivent partir");
  if(!d.fentes)
    throw new Error("un plan sondable doit rendre une liste, même vide");
  if(!d.vias_masse||!d.vias_masse.length)
    throw new Error("les vias de masse doivent partir");
  /* `ports` EST CELUI DU DOCUMENT DE SIMULATION — deux impédances de
     référence —, et il ne décrit rien dans un réseau multi-ports dont le
     serveur pose lui-même les ports. Un champ qui ne veut rien dire dans un
     document rejouable finit par être lu comme s'il voulait dire quelque
     chose. */
  if("ports" in d)
    throw new Error("le document de crosstalk ne porte pas de ports");
  /* ET LA LIMITE PROPRE À CETTE PAGE EST DITE : la portée supposée. */
  if(!p.notes.some(n=>/TRAVERSANTS/.test(n)))
    throw new Error("la portée supposée doit être annoncée : "+
                    JSON.stringify(p.notes));
});

T("un plan n'est pas d'un seul net : le net se mesure AU POINT",()=>{
  /* CE QUE L'HYPOTHÈSE « UN NET PAR COUCHE » COÛTAIT, ET C'EST GRAVE. Une
     couche de plan est PARTITIONNÉE : sur une carte réelle, Conductor-3 porte un
     îlot d'alimentation de quelques millimètres carrés et TOUT LE RESTE est de
     la masse. Le net de la couche — celui de la plus grande zone, ou celui que
     le rôle force — s'appliquait à la couche ENTIÈRE.

     Conséquence : un via de signal qui plonge là où le plan est de la MASSE se
     voyait déclaré « la référence change de net, aucun via de masse ne peut
     refermer » — alors que les vias de masse autour de lui referment
     parfaitement. On criait au défaut grave sur un routage correct, et on
     écartait dix vias de retour qui travaillent. */
  const empilage=[
    {nom:"Top",    seq:1, ep:0.035, type:"CONDUCTOR"},
    {nom:"D1",     seq:2, ep:0.2,   type:"DIELECTRIC", dk:"4.3", df:"0.02"},
    {nom:"L1",     seq:3, ep:0.035, type:"PLANE"},
    {nom:"Coeur",  seq:4, ep:0.71,  type:"DIELECTRIC", dk:"4.5", df:"0.02"},
    {nom:"L2",     seq:5, ep:0.035, type:"PLANE"},
    {nom:"D2",     seq:6, ep:0.2,   type:"DIELECTRIC", dk:"4.3", df:"0.02"},
    {nom:"Bottom", seq:7, ep:0.035, type:"CONDUCTOR"}
  ];
  /* L2 : un ÎLOT d'alimentation à gauche, la masse sur tout le reste. C'est la
     carte de l'utilisateur, en miniature. */
  carte({empilage:empilage,
         couches:["Top","L1","L2","Bottom"],
         nets:["N$1","GND","N$2","+3V3"],
         plans:[{c:1, n:1, g:[{o:rect(2,2,58,38), t:[]}]},
                {c:2, n:3, g:[{o:rect(2,2,12,38), t:[]}]},
                {c:2, n:1, g:[{o:rect(14,2,58,38), t:[]}]}],
         padstacks:{p:{trou:0, pad:0.6, pads:[{c:0, d:0.6, f:"circle"}]}},
         composants:[]});

  /* 1. LE NET SE LIT AU POINT, ET IL CHANGE D'UN BOUT À L'AUTRE DE LA COUCHE. */
  const iL2=LT.cu.findIndex(c=>c.nom==="L2");
  const cL2=LT.cu[iL2].couche;
  if(simNetPlanEnIpc(cL2, 6, 20)!=="+3V3")
    throw new Error("dans l'îlot, le net est +3V3 : "+simNetPlanEnIpc(cL2, 6, 20));
  if(simNetPlanEnIpc(cL2, 30, 20)!=="GND")
    throw new Error("hors de l'îlot, le net est GND : "+simNetPlanEnIpc(cL2, 30, 20));
  if(simNetPlanEnIpc(cL2, 13, 20)!=="")
    throw new Error("entre les deux il n'y a pas de cuivre, et rien ne s'invente");

  /* 2. LE NET DE LA COUCHE, LUI, N'EN VOIT QU'UN — c'est le piège. */
  const netCouche=simNetDuConducteurIpc(LT.cu[iL2]);
  if(netCouche!=="GND")
    throw new Error("la plus grande zone de L2 est la masse : "+netCouche);

  /* 3. LES PLANS DE RÉFÉRENCE D'UN VIA, MESURÉS À SA POSITION. À x=30 le plan
     du dessous est de la MASSE : la référence ne change pas de net. */
  const k=simKUnite();
  const loin=simPlansNetsEnIpc(0, 3, 30*k, 20*k);
  if(!loin||loin["L2"]!=="GND"||loin["L1"]!=="GND")
    throw new Error("à x=30 les deux plans sont de la masse : "+JSON.stringify(loin));
  /* Et dans l'îlot, elle change VRAIMENT. */
  const dedans=simPlansNetsEnIpc(0, 3, 6*k, 20*k);
  if(!dedans||dedans["L2"]!=="+3V3"||dedans["L1"]!=="GND")
    throw new Error("dans l'îlot, L2 est une alimentation : "+JSON.stringify(dedans));

  /* 4. LES PLANS QU'UN VIA DE MASSE RACCORDE, mesurés à SA position. */
  const joints=simPlansJointsEnIpc(30, 20, "GND");
  if(joints.indexOf("L1")<0||joints.indexOf("L2")<0)
    throw new Error("à x=30 un via de masse touche les DEUX plans : "+JSON.stringify(joints));
  const dansIlot=simPlansJointsEnIpc(6, 20, "GND");
  if(dansIlot.indexOf("L2")>=0)
    throw new Error("dans l'îlot d'alim, un via de masse ne touche PAS L2 : "+
                    JSON.stringify(dansIlot));
  if(dansIlot.indexOf("L1")<0)
    throw new Error("il touche toujours L1, qui est de la masse partout");

  /* 5. PAS DE CUIVRE DU TOUT = PAS DE RÉFÉRENCE. Entre l'îlot et le reste du
     plan il y a une bande sans cuivre : ce n'est pas « la référence change »,
     c'est « il n'y a pas de référence », et aucun condensateur ne rattrape
     cela. */
  const nu=simPlansSansCuivreIpc(0, 3, 13*k, 20*k);
  if(nu.indexOf("L2")<0)
    throw new Error("entre les deux versements, L2 n'a pas de cuivre : "+
                    JSON.stringify(nu));
  if(simPlansSansCuivreIpc(0, 3, 30*k, 20*k).length)
    throw new Error("là où le cuivre est présent, rien à signaler");

  /* 6. ET LA RECHERCHE DE PONTS SUIT LE MÊME NET LOCAL : là où les deux plans
     sont de la masse, il n'y a rien à ponter. */
  const rien=simPontsPlansIpc(0, 3, 30*k, 20*k);
  if(rien.ponts!==null||!/même net/.test(rien.raison))
    throw new Error("deux masses locales n'ont rien à ponter : "+JSON.stringify(rien));

  /* 7. L'AIRE EN REGARD, PAS CELLE DE LA CARTE. Dans l'îlot, +3V3 (10 × 36)
     face à la masse ; ailleurs, la masse de L2 (44 × 36) face à celle de L1. */
  const ilot=simAireEnRegardIpc(0, 3, 6*k, 20*k), masse=simAireEnRegardIpc(0, 3, 30*k, 20*k);
  if(Math.abs(ilot.aire-360)>1||Math.abs(masse.aire-1584)>1)
    throw new Error("aire en regard : "+ilot.aire+" et "+masse.aire+" mm², attendu 360 et 1584");
  /* et sa boîte, le rectangle de la cavité modale : l'îlot, x 2..12, y 2..38 */
  const rc=ilot.rect;
  if(Math.abs(rc.x0-2)>0.3||Math.abs(rc.a-10)>0.3||Math.abs(rc.y0-2)>0.3||Math.abs(rc.b-36)>0.3)
    throw new Error("rectangle de la cavité : "+JSON.stringify(rc));
  /* et sa grille au pas que sa taille demande : 360 mm², donc 0,25 mm,
     40 × 144 cellules, de x 2 et y 2 */
  const gr=ilot.grille;
  const cellules=gr.lignes.reduce((n,[j,c])=>n+c.reduce((m,v,i)=>m+(i%2?v:-v),0),0);
  if(gr.pas!==0.25||gr.lignes.length!==144||cellules!==5760||Math.abs(gr.x0-2)>1e-9||Math.abs(gr.y0-2)>1e-9)
    throw new Error("grille de la cavité : "+JSON.stringify({pas:gr.pas,x0:gr.x0,y0:gr.y0,n:gr.lignes.length,cellules}));
  const fc=simCaviteIpc({x:6*k, y:20*k}, 0, 3);
  if(Math.abs(fc.aire_plans_mm2-360)>1||fc.aire_plans_majoree||!fc.cavite_rect)
    throw new Error("la fiche porte l'aire mesurée, non majorée : "+JSON.stringify(fc));
});

T("les ponts de la carte : directs, et par un 0 Ω vers un rail découplé",()=>{
  /* P01x291 en miniature : aucun condensateur VDDIO-GND, R211 (0R0) vers VDD,
     et les découplages de VDD. Une résistance de 10 k n'est pas un pont. */
  const r=simPontsCarte([
    {ref:"R211", x:1, y:1, val:"0R0",  nets:["VDD","VDDIO"]},
    {ref:"C1",   x:3, y:1, val:"100nF",nets:["VDD","GND"], pkg:"IPC_0402C"},
    {ref:"R1",   x:0, y:0, val:"10k",  nets:["VDDIO","X"]},
    {ref:"C7",   x:9, y:9, val:"1uF",  nets:["X","GND"]},
    {ref:"R229", x:5, y:1, val:"0R0",  nets:["Vout","VDD"]},
    {ref:"C30",  x:6, y:2, val:"10uF", nets:["Vout","GND"]}], new Set(["GND"]), new Set(["VDDIO"]));
  if(r.directs.length) throw new Error("aucun pont direct : "+JSON.stringify(r.directs));
  if(r.indirects.length!==1||r.indirects[0].repere!=="R211"||r.indirects[0].relais!=="VDD"||
     r.indirects[0].caps.length!==1||r.indirects[0].caps[0].repere!=="C1")
    throw new Error("le relais R211 → VDD → C1 : "+JSON.stringify(r.indirects));
  const s2=r.indirects[0].suivants;
  if(s2.length!==1||s2[0].repere!=="R229"||s2[0].relais!=="Vout"||s2[0].caps[0].repere!=="C30")
    throw new Error("le relais suivant R229 → Vout → C30 : "+JSON.stringify(s2));
  /* LES PARASITES DE LA PI : un 0402 vaut 0,45 nH d'ESL plus 0,5 nH de
     montage ; un boîtier inconnu, 1 nH plus 0,8 nH. */
  const c1=r.indirects[0].caps[0];
  if(Math.abs(c1.esl_nH-0.95)>1e-6||Math.abs(c1.esr_ohm-0.028)>1e-9)
    throw new Error("parasites du 0402 : "+JSON.stringify(c1));
  if(Math.abs(r.indirects[0].esl_nH-1.8)>1e-6)
    throw new Error("ESL du relais sans boîtier : "+r.indirects[0].esl_nH);
  if(simOhms("4R7")!==4.7||simOhms("0R")!==0||simOhms("1k5")!==1500||simOhms("100nF")!==Infinity)
    throw new Error("lecture des ohms");
});

T("les îlots d'une cavité partent avec le réseau de leurs nets",()=>{
  /* Le pas suit la taille : 0,25 mm en dessous de 1 250 mm², 0,5 mm vers
     2 500, jamais plus de 1 mm. */
  if(simPasGrille(360)!==0.25||simPasGrille(2477)!==0.5||simPasGrille(1e6)!==1)
    throw new Error("pas de grille : "+[simPasGrille(360),simPasGrille(2477),simPasGrille(1e6)]);
  /* Deux bandes de recouvrement (x 0..10 et 20..30 mm) ; le net A s'interrompt
     entre elles et une piste de 0,3 mm sur la couche 0 les relie par deux
     perçages, le net B est plein. Le réseau part : les cellules de chaque net
     par couche, la piste, les perçages ; le serveur en tire la self. */
  const pas=0.5, rect=(x1,y1,x2,y2)=>[x1,y1,x2,y1,x2,y2,x1,y2];
  const lignes=[]; for(let j=0;j<20;j++) lignes.push([j,[0,20,40,60]]);
  const cuivre=(cu,net)=>cu===1&&net==="A"?{plein:[[rect(0,0,10,10)],[rect(20,0,30,10)]],vide:[]}
                        :cu===2&&net==="B"?{plein:[[rect(0,0,30,10)]],vide:[]}:{plein:[],vide:[]};
  const o={grille:{pas,x0:0,y0:0,lignes}, k:1, plans:[1,2], nets:["A","B"], nCouches:3, marge:5,
           cuivre, pistes:(cu,net)=>cu===0&&net==="A"?[{w:0.3,p:[9,5,21,5]}]:[],
           vias:net=>net==="A"?[{x:9,y:5,couches:[0,1]},{x:21,y:5,couches:[0,1]}]:[],
           h:cu=>cu===0?0.2:0.71, ep:()=>0.2};
  const r=simReseauNets(o);
  if(!r||r.nets.length!==2) throw new Error("réseau : "+JSON.stringify(r));
  const a=r.nets[0], b=r.nets[1];
  const nb=c=>c.lignes.reduce((n,[j,s])=>n+s.reduce((m,v,i)=>m+(i%2?v:-v),0),0);
  if(a.plan!==1||a.couches.length!==1||nb(a.couches[0])!==800||a.pistes.length!==1||a.vias.length!==2||a.couches[0].fractions.length)
    throw new Error("net A : "+JSON.stringify({plan:a.plan,couches:a.couches.length,cel:nb(a.couches[0]),p:a.pistes.length,v:a.vias.length}));
  if(b.plan!==2||nb(b.couches[0])!==1200) throw new Error("net B : "+nb(b.couches[0]));
  if(r.ep.length!==2) throw new Error("épaisseurs : "+r.ep);
  /* UN VOILE PLUS FIN QU'UNE CELLULE : une bande de 0,2 mm de large, décalée
     entre deux centres de cellules. Lue par centre elle disparaissait ; lue
     par couverture elle reste, une cellule par rangée, à 40 % de cuivre. */
  const voile=simLignesCuivre({plein:[[rect(2.1,0,2.3,5)]],vide:[]}, 0.5, 0, 0, 0, 9, 0, 9, 1);
  if(voile.lignes.length!==10||voile.fractions.length!==10||Math.abs(voile.fractions[0][2]-0.4)>0.01)
    throw new Error("voile : "+JSON.stringify(voile));
  /* sans îlot, rien ne part */
  if(simReseauNets(Object.assign({},o,{grille:{pas,x0:0,y0:0,lignes:lignes.map(([j])=>[j,[0,60]])}})))
    throw new Error("une seule composante : pas de réseau");
});

T("un via au centre de son antipad reconnaît le plan de masse qui l'entoure",()=>{
  const empilage=[
    {nom:"Top",    seq:1, ep:0.035, type:"CONDUCTOR"},
    {nom:"D1",     seq:2, ep:0.2,   type:"DIELECTRIC", dk:"4.3", df:"0.02"},
    {nom:"L1",     seq:3, ep:0.035, type:"PLANE"},
    {nom:"Coeur",  seq:4, ep:0.71,  type:"DIELECTRIC", dk:"4.5", df:"0.02"},
    {nom:"L2",     seq:5, ep:0.035, type:"PLANE"},
    {nom:"D2",     seq:6, ep:0.2,   type:"DIELECTRIC", dk:"4.3", df:"0.02"},
    {nom:"Bottom", seq:7, ep:0.035, type:"CONDUCTOR"},
  ];
  carte({empilage:empilage,
         couches:["Top","L1","L2","Bottom"],
         nets:["N$1","GND","N$2","+3V3"],
         plans:[{c:1, n:1, g:[{o:rect(0,0,50,50), t:[]}]},
                {c:2, n:1, g:[{o:rect(0,0,50,50), t:[rect(15.8, 29.4, 16.8, 30.4)]}]}],
         padstacks:{p:{trou:0.3, pad:0.6, pads:[{c:0, d:0.6, f:"circle"}]}},
         composants:[]});
  // L2 est configuré avec un rôle "pwr" dans l'empilage, mais porte un plan de masse GND
  // avec un dégagement d'antipad de 1.0mm x 1.0mm autour du via à (16.3, 29.9)
  const iL2=LT.cu.findIndex(c=>c.nom==="L2");
  if(iL2>=0) LT.cu[iL2].role="pwr";
  const cL2=LT.cu[iL2].couche;

  // 1. Le via à (16.3, 29.9) est au centre de l'antipad : il doit reconnaître GND
  const netVia=simNetPlanEnIpc(cL2, 16.3, 29.9);
  if(netVia!=="GND")
    throw new Error("le via dans son antipad doit voir GND, obtenu : "+JSON.stringify(netVia));

  // 2. simPlansNetsEnIpc doit renvoyer GND pour L1 et L2
  const k=simKUnite();
  const pn=simPlansNetsEnIpc(0, 3, 16.3*k, 29.9*k);
  if(!pn||pn["L1"]!=="GND"||pn["L2"]!=="GND")
    throw new Error("plans_nets doit contenir L1:GND et L2:GND : "+JSON.stringify(pn));

  // 3. simPontsPlansIpc : deux plans de même net -> pas de ponts à chercher
  const rp=simPontsPlansIpc(0, 3, 16.3*k, 29.9*k);
  if(rp.ponts!==null)
    throw new Error("aucun pont ne doit être cherché entre deux masses : "+JSON.stringify(rp));

  // 4. simPlansSansCuivreIpc : le cuivre est bien présent autour du via
  const sc=simPlansSansCuivreIpc(0, 3, 16.3*k, 29.9*k);
  if(sc.length)
    throw new Error("le plan L2 est présent autour du via : "+JSON.stringify(sc));
});

T("les découplages qui joignent deux plans partent avec le via",()=>{
  /* CE QUE CETTE PAGE NE CHERCHAIT PAS. `simPontsPlans` vivait dans l'éditeur
     PCB seulement : la visionneuse envoyait `ponts` absent, le serveur
     répondait « cette page ne cherche pas les découplages », ne comptait que
     l'étalement dans les plans — donc SOUS-ESTIMAIT la traversée — et le
     chevelu ne montrait jamais par où le retour passe réellement. Sur des
     fichiers IPC-2581, c'est-à-dire sur les cartes qu'on reçoit d'un
     fabricant : celles qu'on ne peut pas corriger soi-même. */
  const empilage=[
    {nom:"Top",    seq:1, ep:0.035, type:"CONDUCTOR"},
    {nom:"D1",     seq:2, ep:0.2,   type:"DIELECTRIC", dk:"4.3", df:"0.02"},
    {nom:"L1",     seq:3, ep:0.035, type:"PLANE"},
    {nom:"Coeur",  seq:4, ep:1.065, type:"DIELECTRIC", dk:"4.5", df:"0.02"},
    {nom:"L2",     seq:5, ep:0.035, type:"PLANE"},
    {nom:"D2",     seq:6, ep:0.2,   type:"DIELECTRIC", dk:"4.3", df:"0.02"},
    {nom:"Bottom", seq:7, ep:0.035, type:"CONDUCTOR"}
  ];
  /* GND sur L1, +3V3 sur L2 : la référence change de NET entre Top et Bottom,
     et AUCUN via de masse ne peut joindre les deux. */
  /* `c` est un index dans `couches` : 0=Top, 1=L1, 2=L2, 3=Bottom. */
  const plansGnd=[{c:1, n:1, g:[{o:rect(2,2,58,38), t:[]}]}];
  const plansPwr=[{c:2, n:3, g:[{o:rect(2,2,58,38), t:[]}]}];
  /* Un 100 nF à deux bornes entre GND et +3V3, et un régulateur à trois pattes
     qui touche les deux nets lui aussi : le filtre est le NOMBRE DE BORNES. */
  const composants=[
    {ref:"C12", val:"100nF", x:X1+3, y:Y, r:0, m:0,
     pads:[{x:-0.5, y:0, ps:"p", n:1}, {x:0.5, y:0, ps:"p", n:3}], pins:[]},
    {ref:"U9",  val:"AMS1117", x:X1+5, y:Y, r:0, m:0,
     pads:[{x:-1, y:0, ps:"p", n:1}, {x:0, y:0, ps:"p", n:3},
           {x:1, y:0, ps:"p", n:3}], pins:[]},
    /* Et un découplage HORS du rayon de dix millimètres. */
    {ref:"C99", val:"100nF", x:X1+40, y:Y, r:0, m:0,
     pads:[{x:-0.5, y:0, ps:"p", n:1}, {x:0.5, y:0, ps:"p", n:3}], pins:[]}
  ];
  carte({empilage:empilage,
         couches:["Top","L1","L2","Bottom"],
         nets:["N$1","GND","N$2","+3V3"],
         plans:plansGnd.concat(plansPwr),
         padstacks:{p:{trou:0, pad:0.6, pads:[{c:0, d:0.6, f:"circle"}]}},
         composants:composants});

  /* LE RÔLE SE FORCE, COMME DANS LE PANNEAU D'EMPILAGE — et il le FAUT ici :
     `ltAutoRole` classe toute couche de type PLANE en « gnd », quel que soit
     son net. Sans ce forçage, les deux plans internes sont vus comme deux
     masses et il n'y a rien à ponter. C'est exactement pour cela que le
     sélecteur signal / gnd / pwr existe. */
  const forcer = r => {V.sur.role = r; ltPreparer();};
  forcer({"L2":"pwr"});

  /* 1. LE FILTRE. Deux bornes, dans le rayon, joignant les deux nets. */
  const rp=simPontsPlansIpc(0, 3, X1, Y);
  const ponts=rp.ponts;
  if(ponts===null)
    throw new Error("les nets des plans sont déclarés et diffèrent : on doit "+
                    "chercher — "+rp.raison);
  const refs=ponts.map(p=>p.repere);
  if(refs.indexOf("C12")<0)
    throw new Error("le 100 nF à deux bornes doit être retenu : "+JSON.stringify(refs));
  if(refs.indexOf("U9")>=0)
    throw new Error("un régulateur à trois pattes ne joint rien en alternatif : "+
                    JSON.stringify(refs));
  if(refs.indexOf("C99")>=0)
    throw new Error("un découplage hors du rayon de recherche ne doit pas être retenu");

  /* 2. LA VALEUR VOYAGE. En dessous de sa résonance c'est SA capacité qui fixe
     l'impédance de la branche, pas son inductance. */
  const c12=ponts.find(p=>p.repere==="C12");
  if(!(Math.abs(c12.capacite_F-1e-7)<1e-12))
    throw new Error("la valeur lue dans `val` doit partir : "+c12.capacite_F);
  if(Math.abs(Math.hypot(c12.x-X1, c12.y-Y)-3)>1e-6)
    throw new Error("le découplage doit être coté à 3 mm du via");

  /* 3. ON NE REND RIEN QUAND IL N'Y A RIEN À TRAVERSER. Deux plans du MÊME net :
     le retour passe par le premier via de masse venu. */
  carte({empilage:empilage,
         couches:["Top","L1","L2","Bottom"],
         nets:["N$1","GND","N$2","+3V3"],
         plans:plansGnd.concat([{c:2, n:1, g:[{o:rect(2,2,58,38), t:[]}]}]),
         padstacks:{p:{trou:0, pad:0.6, pads:[{c:0, d:0.6, f:"circle"}]}},
         composants:composants});
  /* Rôle rendu à la détection automatique : sinon le forçage « pwr » de
     l'étape précédente survit et fabrique un net « PWR » sur ce plan de masse
     — ce qui est justement le sujet de l'étape 7. */
  forcer({});
  const memeNet=simPontsPlansIpc(0, 3, X1, Y);
  if(memeNet.ponts!==null)
    throw new Error("deux plans de masse n'ont rien à faire joindre");
  if(!/même net/.test(memeNet.raison))
    throw new Error("la raison doit nommer la cause : "+memeNet.raison);

  /* 5. LE NET D'UNE BORNE VIENT DE `<LogicalNet>`, PAS DES PADS. C'est ce que
     le parseur écrit noir sur blanc, et c'est la forme d'un export RÉEL : ne
     lire que les pads faisait manquer TOUS les découplages d'un vrai fichier —
     la fiche annonçait « aucun découplage » sur une carte qui en porte
     cinquante. On lit les deux, et on prend celle qui parle. */
  carte({empilage:empilage,
         couches:["Top","L1","L2","Bottom"],
         nets:["N$1","GND","N$2","+3V3"],
         plans:plansGnd.concat(plansPwr),
         padstacks:{p:{trou:0, pad:0.6, pads:[{c:0, d:0.6, f:"circle"}]}},
         composants:[
           /* Pads SANS net, brochage AVEC : la forme d'un export réel. */
           {ref:"C40", val:"100nF", x:X1+3, y:Y, r:0, m:0,
            pads:[{x:-0.5,y:0,ps:"p"},{x:0.5,y:0,ps:"p"}],
            pins:[{num:"1",x:-0.5,y:0,n:1},{num:"2",x:0.5,y:0,n:3}]},
           /* Et un régulateur : trois broches, il ne joint rien en alternatif. */
           {ref:"U9", val:"AMS1117", x:X1+4, y:Y, r:0, m:0, pads:[],
            pins:[{num:"1",x:-1,y:0,n:1},{num:"2",x:0,y:0,n:3},
                  {num:"3",x:1,y:0,n:3}]}
         ]});
  forcer({"L2":"pwr"});
  const parPins=simPontsPlansIpc(0, 3, X1, Y);
  if(!parPins.ponts||!parPins.ponts.length)
    throw new Error("le net porté par les PINS doit être lu : "+parPins.raison);
  if(parPins.ponts.length!==1||parPins.ponts[0].repere!=="C40")
    throw new Error("seul le composant à deux bornes doit être retenu : "+
                    JSON.stringify(parPins.ponts.map(p=>p.repere)));

  /* 6. CHERCHÉ ET RIEN VU : c'est un CONSTAT sur la carte, et la raison doit le
     distinguer d'un fichier qui ne déclare aucune borne. */
  carte({empilage:empilage,
         couches:["Top","L1","L2","Bottom"],
         nets:["N$1","GND","N$2","+3V3"],
         plans:plansGnd.concat(plansPwr),
         padstacks:{p:{trou:0, pad:0.6, pads:[{c:0, d:0.6, f:"circle"}]}},
         composants:[{ref:"C99", val:"100nF", x:X1+40, y:Y, r:0, m:0,
                      pads:[], pins:[{num:"1",x:-0.5,y:0,n:1},
                                     {num:"2",x:0.5,y:0,n:3}]}]});
  forcer({"L2":"pwr"});
  const vide=simPontsPlansIpc(0, 3, X1, Y);
  if(!vide.ponts||vide.ponts.length)
    throw new Error("un découplage hors du rayon ne doit pas être retenu");
  if(!/dans 10 mm/.test(vide.raison))
    throw new Error("la raison doit dire jusqu'où on a cherché : "+vide.raison);

  /* 4. LA LECTURE DES VALEURS. Sans préfixe, « 100 » seul n'est pas cent
     farads : c'est une valeur qu'on ne sait pas lire, et l'inventer serait
     pire que de l'ignorer — le serveur a son repli, annoncé. */
  const proche=(a,b)=>Math.abs(a-b)<=b*1e-9;
  if(!proche(simValeurFarads("100nF"),1e-7))throw new Error("100nF");
  if(!proche(simValeurFarads("4u7"),4.7e-6))throw new Error("4u7 : 4,7 µF (notation RKM)");
  if(!proche(simValeurFarads("4.7uF/16V"),4.7e-6))throw new Error("4.7uF/16V : la tension ne gêne pas");
  if(!proche(simValeurFarads("10V 1uF"),1e-6))throw new Error("10V 1uF : le premier mot qui est une capacité");
  if(simValeurFarads("10k")!==0)throw new Error("10k est une résistance, pas 10 000 F");
  if(simValeurFarads("100")!==0)
    throw new Error("une valeur sans préfixe ne se devine pas");
  if(simValeurFarads("")!==0||simValeurFarads(null)!==0)
    throw new Error("une valeur absente ne se devine pas non plus");

  /* 7. UNE DÉDUCTION NE S'ANNONCE PAS COMME UNE LECTURE — et les deux lecteurs
     du net d'un plan doivent s'accorder. C'est le défaut qui a coûté une
     enquête entière : `simStackupIpc` passait le RÔLE à `simNetDuPlanIpc`,
     `simPontsPlansIpc` passait l'index de boucle de son `.map` — donc deux
     nets différents pour la même couche. Le serveur voyait « GND → PWR » et
     criait au défaut grave ; la page voyait « GND → GND » et renonçait à
     chercher les découplages. */
  /* L2 N'A PAS DE CUIVRE AU DROIT DU VIA — sa zone s'arrête avant. La mesure
     locale ne peut donc rien dire, et c'est le rôle forcé qui tranche : c'est
     précisément le cas où le net est DÉDUIT. Là où le cuivre parle, en
     revanche, c'est lui qui a le dernier mot — voir l'essai « un plan n'est pas
     d'un seul net ». */
  carte({empilage:empilage,
         couches:["Top","L1","L2","Bottom"],
         nets:["N$1","GND","N$2"],
         plans:[{c:1, n:1, g:[{o:rect(2,2,58,38), t:[]}]},
                {c:2, n:1, g:[{o:rect(2,2,10,38), t:[]}]}],
         padstacks:{p:{trou:0, pad:0.6, pads:[{c:0, d:0.6, f:"circle"}]}},
         composants:[]});
  forcer({"L2":"pwr"});
  const pile=simStackupIpc().layers.filter(c=>c.type==="copper");
  const l2=pile.find(c=>c.name==="L2");
  if(l2.net!=="PWR")
    throw new Error("un plan forcé en pwr sans net d'alim rend le littéral PWR : "+l2.net);
  if(l2.net_suppose!==true)
    throw new Error("ce net est DÉDUIT du rôle, pas lu : il doit être marqué");
  const l1=pile.find(c=>c.name==="L1");
  if(l1.net!=="GND"||l1.net_suppose)
    throw new Error("un net LU dans le cuivre ne doit pas être marqué supposé : "+
                    l1.net+" / "+l1.net_suppose);
  /* ET LES DEUX LECTEURS VOIENT LE MÊME NET. */
  const iL2=LT.cu.findIndex(c=>c.nom==="L2");
  if(simNetDuConducteurIpc(LT.cu[iL2])!==l2.net)
    throw new Error("les deux lectures du net d'un plan divergent : "+
                    simNetDuConducteurIpc(LT.cu[iL2])+" contre "+l2.net);
  const parRole=simPontsPlansIpc(0, 3, X1, Y);
  if(parRole.ponts===null)
    throw new Error("avec le rôle passé, les nets diffèrent : on doit chercher — "+
                    parRole.raison);
});

T("un plan qu'on n'a pas su sonder ne met pas de fentes dans le document",()=>{
  /* LE CHAMP EST ABSENT, et c'est ce qui fait écrire au serveur « rien n'a pu
     être examiné » au lieu de « aucune zone de vigilance ».

     LA MASSE EST BIEN RETENUE ICI — elle a du cuivre sur la couche de la
     piste —, et c'est ce qui rend le cas intéressant : ce n'est pas « pas de
     masse », c'est « une masse dont le PLAN ne se voit pas sous le parcours ».
     Les deux silences ne se corrigent pas du même geste. */
  carte({plans:[plan(1,rect(2,2,58,38),[rect(X1-1,Y-0.4,X2+1,Y+0.4)])],
         percages:[{x:X1+5, y:Y+1, d:0.4, n:1, p:"PTH"}]});
  const p=SIM_IPC.problemeCrosstalk(simSaisie());
  if(p.erreur)throw new Error("le document est refusé : "+p.erreur);
  if("fentes" in p.doc)
    throw new Error("sans plan sondable, le champ doit être ABSENT");
  if(!p.notes.some(n=>/pas pu être sondé/.test(n)))
    throw new Error("le silence doit être nommé : "+JSON.stringify(p.notes));
});

/* ==========================================================================
   LES ZONES À RISQUE, POSÉES SUR LE CUIVRE DE LA VICTIME
   --------------------------------------------------------------------------
   L'algorithme est commun aux deux outils ; ce qui est propre à cette page est
   la CONVERSION. Le canevas vit en unités FICHIER, le serveur en millimètres,
   et une seule des deux moitiés oubliée pose la surimpression à vingt-cinq
   fois sa place sur un fichier en pouces — ou pas du tout, ce qui ne se voit
   pas. C'est cela qu'on défend ici.
   ========================================================================== */

function bancRisque(unite){
  /* L'ÉCART EST POSÉ EN MILLIMÈTRES, PAS EN UNITÉS FICHIER : c'est un demi-
     millimètre de cuivre à cuivre dans les deux cas, sans quoi le banc en
     pouces décrirait une victime à douze millimètres — que le couloir écarte
     à juste titre, et l'essai ne mesurerait plus rien de ce qu'il croit. */
  const k=(unite==="in")?25.4:1;
  carte({plans:[plan(1,rect(2,2,58,38),[rect(2,Y-0.4,58,Y+0.4)])],
         pistes:[{c:0, n:0, w:W, p:[X1,Y, X2,Y]},
                 {c:0, n:2, w:W, p:[X1,Y+0.5/k, X2,Y+0.5/k]}]});
  V.unite=unite||"MM";
  SIM.ouvert=true; SIM.analyse="crosstalk"; SIM_XT.risques=true;
  SIM_XT.res={etape0:{candidats:[], seuils:{distance_max:0.75},
                      retenus:["N$2"], espacements:{}},
              couples:[], carte_chaleur:null, masse:{zones:[], mesure:[]},
              agresseurs:["N$1"], principal:"N$1", longueur:X2-X1,
              reglages:{}, avertissements:[], hypotheses:[],
              risques:[{victime:"N$2", agresseur:"N$1", s0:10, s1:20,
                        niveau:1, niveau_db:-30, justifie:true, zone:""}]};
  return simXtRisqueGeom();
}

T("une zone à risque se pose sur le cuivre de SA victime, en millimètres",()=>{
  const zones=bancRisque("MM");
  if(zones.length!==1)throw new Error("une zone attendue, "+zones.length);
  const xs=[], ys=[];
  for(const m of zones[0].traits)
    for(let i=0;i+1<m.length;i+=2){xs.push(m[i]);ys.push(m[i+1]);}
  if(!xs.length)throw new Error("la zone ne porte aucun trait");
  /* ELLE TOMBE SUR LA VICTIME, pas sur l'agresseur : l'ordonnée le dit. */
  if(Math.min(...ys)<Y+0.4||Math.max(...ys)>Y+0.6)
    throw new Error("le trait n'est pas sur la victime : y de "+
                    Math.min(...ys)+" à "+Math.max(...ys));
  /* ET DANS LA PLAGE : l'agresseur part de X1, donc l'abscisse 10 est en
     X1+10. */
  const tol=SIM_XT_PAS_TRAIT+0.01;
  if(Math.min(...xs)<X1+10-tol||Math.max(...xs)>X1+20+tol)
    throw new Error("le trait déborde la plage : x de "+Math.min(...xs)+
                    " à "+Math.max(...xs));
  if(Math.min(...xs)>X1+11||Math.max(...xs)<X1+19)
    throw new Error("le trait ne couvre pas la plage : x de "+
                    Math.min(...xs)+" à "+Math.max(...xs));
  V.unite="MM"; SIM.ouvert=false; SIM_XT.res=null;
});

T("un fichier en pouces rend les mêmes millimètres",()=>{
  /* MÊME RÈGLE QUE LE VOISINAGE, et même conséquence si elle tombe : le
     serveur raisonne en millimètres, la page dessine en unités fichier, et une
     seule conversion oubliée met la surimpression hors de la carte. */
  const zones=bancRisque("in");
  if(zones.length!==1)throw new Error("une zone attendue, "+zones.length);
  const xs=[];
  for(const m of zones[0].traits)
    for(let i=0;i+1<m.length;i+=2)xs.push(m[i]);
  const k=25.4;
  /* Les polylignes sortent en MILLIMÈTRES : la piste va de X1 à X2 en unités
     fichier, donc de X1·25,4 à X2·25,4 en millimètres. La plage 10–20 mm du
     serveur tombe donc tout au début du cuivre. */
  if(Math.min(...xs)<X1*k-1)
    throw new Error("le trait sort en unités fichier au lieu de millimètres :"+
                    " x min "+Math.min(...xs)+", attendu ≥ "+(X1*k-1));
  V.unite="MM"; SIM.ouvert=false; SIM_XT.res=null;
});

T("la surimpression suit son onglet, et s'éteint sans rien jeter",()=>{
  bancRisque("MM");
  SIM_XT.risques=false;
  if(simXtRisques().length)
    throw new Error("éteinte, la surimpression ne rend plus rien");
  if(!SIM_XT.res)throw new Error("l'éteindre ne doit rien jeter");
  SIM_XT.risques=true; SIM.analyse="impedance";
  if(simXtRisques().length)
    throw new Error("elle ne survit pas au changement d'onglet : elle "+
                    "désignerait du cuivre sous une fiche qui n'en parle pas");
  SIM.analyse="crosstalk"; SIM.ouvert=false; SIM_XT.res=null;
});

T("le rôle d'une couche de cuivre peut être forcé en signal ou en plan",()=>{
  /* UNE COUCHE ARROSÉE PEUT ÊTRE DU SIGNAL, ET UNE COUCHE SIGNAL PEUT ÊTRE UN PLAN.
     Quand toutes les couches de cuivre portent un plan de masse arrosé, l'auto-détection
     les classe toutes en plan, ce qui fausse les références. L'utilisateur doit
     pouvoir forcer une couche en signal ou en plan via V.sur.role. */
  carte({nets:["N$1","GND"], plans:[plan(1, rect(2,2,58,38), [])]});
  ltPreparer();
  const c0 = LT.cu[0];
  const c1 = LT.cu[1];
  if(!c1.plan) throw new Error("c1 devrait être auto-détecté en plan");

  // Forcer c1 en signal
  V.sur.role[c1.nom] = "signal";
  ltPreparer();
  if(LT.cu[1].plan !== false) throw new Error("c1 devrait être devenu signal après surcharge");
  if(LT.cu[1].roleSaisi !== true) throw new Error("c1 devrait être marqué roleSaisi");

  // Vérifier que simStackupIpc envoie bien role: "signal"
  let st = simStackupIpc();
  let cu1 = st.layers.find(l => l.name === c1.nom);
  if(cu1.role !== "signal") throw new Error("simStackupIpc devrait émettre role: signal pour c1");

  // Forcer c0 (TOP signal) en plan
  V.sur.role[c0.nom] = "plan";
  ltPreparer();
  if(LT.cu[0].plan !== true) throw new Error("c0 devrait être devenu plan après surcharge");
  st = simStackupIpc();
  let cu0 = st.layers.find(l => l.name === c0.nom);
  if(cu0.role !== "plane") throw new Error("simStackupIpc devrait émettre role: plane pour c0");

  // Forcer c0 en PWR et c1 en GND
  V.sur.role[c0.nom] = "pwr";
  V.sur.role[c1.nom] = "gnd";
  ltPreparer();
  if(LT.cu[0].role !== "pwr" || !LT.cu[0].plan) throw new Error("c0 devrait être pwr");
  if(LT.cu[1].role !== "gnd" || !LT.cu[1].plan) throw new Error("c1 devrait être gnd");
  st = simStackupIpc();
  cu0 = st.layers.find(l => l.name === c0.nom);
  cu1 = st.layers.find(l => l.name === c1.nom);
  if(cu0.role !== "plane" || cu0.net !== "PWR") throw new Error("simStackupIpc pour c0 (pwr) invalide: " + JSON.stringify(cu0));
  if(cu1.role !== "plane" || cu1.net !== "GND") throw new Error("simStackupIpc pour c1 (gnd) invalide: " + JSON.stringify(cu1));

  // Nettoyage de la surcharge
  delete V.sur.role[c0.nom];
  delete V.sur.role[c1.nom];
  ltPreparer();
  if(LT.cu[1].plan !== true) throw new Error("c1 devrait être redevenu plan après retrait de la surcharge");
  if(LT.cu[1].roleSaisi !== false) throw new Error("c1 ne devrait plus être marqué roleSaisi");
});

T("simulation EM IPC-2581 - Z Différentielle : projection géométrique, piste partenaire et déduplication", function(){
  // 1. Enrichissement de simProjPoly avec coordonnées projetées x, y et coordonnée curviligne u
  const poly = [0, 0, 10, 0];
  const cum = simCumul(poly);
  const pr = simProjPoly(poly, cum, 5, 2);
  if (!pr || Math.abs(pr.x - 5) > 1e-4 || Math.abs(pr.y - 0) > 1e-4 || Math.abs(pr.u - 0.5) > 1e-4) {
    throw new Error("simProjPoly doit renvoyer x, y et u projetés corrects : " + JSON.stringify(pr));
  }

  // 2. Recherche de piste partenaire via simPistePartenaireIpc
  const p1 = { p: [0, 0, 20, 0], c: 0, w: 0.2, n: 0 };
  const p2 = { p: [0, 0.4, 20, 0.4], c: 0, w: 0.2, n: 1 };
  const pAutre = { p: [0, 5, 20, 5], c: 1, w: 0.2, n: 1 }; // couche différente

  V.parNet = [
    { i: 0, nom: "DIFF_P", pistes: [p1] },
    { i: 1, nom: "DIFF_N", pistes: [pAutre, p2] }
  ];


  // 3. Projection d'un tronçon couplé via simProjSegmentSurPisteIpc
  const cum1 = simCumul(p1.p);
  const cum2 = simCumul(p2.p);
  const proj = simProjSegmentSurPisteIpc(p1, cum1, 0.25, 0.75, p2, cum2);
  if (!proj || Math.abs(proj.u1 - 0.25) > 1e-3 || Math.abs(proj.u2 - 0.75) > 1e-3) {
    throw new Error("simProjSegmentSurPisteIpc doit projeter fidèlement le tronçon couplé : " + JSON.stringify(proj));
  }

  // 4. Détection de lots appariés pour suppression des badges (1) et (2)
  SIM.lots = [
    { net: "DIFF_P", res: { couplage: { chaleur: [{ z_diff_net: "DIFF_N" }] } } },
    { net: "DIFF_N", res: { couplage: { chaleur: [{ z_diff_net: "DIFF_P" }] } } }
  ];

  SIM.analyse = "impedance";
  if (simLotsSontPaireDiff()) throw new Error("simLotsSontPaireDiff ne doit pas être actif hors mode zdiff");

  SIM.analyse = "diff";
  if (!simLotsSontPaireDiff()) throw new Error("Deux lots formant une paire différentielle doivent être détectés");

  // 5. Test du rendu de l'accolade visuelle et centrage du cartouche pour la paire différentielle
  const p1Diff = { p: [0, 10, 20, 10], c: 0, w: 0.2, n: 0 };
  const p2DiffA = { p: [0, 10.4, 6, 10.4], c: 0, w: 0.2, n: 1 };
  const p2DiffB = { p: [6, 10.4, 20, 10.4], c: 0, w: 0.2, n: 1 };
  V.parNet = [
    { i: 0, nom: "DIFF_P", pistes: [p1Diff] },
    { i: 1, nom: "DIFF_N", pistes: [p2DiffA, p2DiffB] }
  ];
  const lot1 = {
    net: "DIFF_P",
    objets: [{ piste: p1Diff, cum: simCumul(p1Diff.p), u1: 0, u2: 1, coucheIdx: 0 }],
    res: { couplage: { chaleur: [{ z_diff: 97.5, z_diff_net: "DIFF_N" }] } }
  };
  const lot2 = {
    net: "DIFF_N",
    objets: [
      { piste: p2DiffA, cum: simCumul(p2DiffA.p), u1: 0, u2: 1, coucheIdx: 0 },
      { piste: p2DiffB, cum: simCumul(p2DiffB.p), u1: 0, u2: 1, coucheIdx: 0 }
    ],
    res: { couplage: { chaleur: [{ z_diff: 97.5, z_diff_net: "DIFF_P" }, { z_diff: 97.5, z_diff_net: "DIFF_P" }] } }
  };
  SIM.lots = [lot1, lot2];
  SIM.analyse = "diff";
  const oldCarteQuoi = global.simCarteQuoi;
  const oldCarteRetenir = global.simCarteRetenir;
  const oldW2s = global.w2s;
  global.simCarteQuoi = () => "zdiff";
  global.simCarteRetenir = m => [...m.values()];
  global.w2s = (x, y) => ({ x: x, y: y });

  const tDiff = toileMouchard();
  simZDrawnLabels.clear();

  // On simule une échelle écran normale (10 px / unité monde)
  global.w2s = (x, y) => ({ x: x * 10, y: y * 10 });

  /* Le trait tel que la page le rend (SIM_IPC.z.trait), avec ce que le
     segment de la carte y ajoute. */
  const traitsLot1 = [Object.assign(SIM_IPC.z.trait(lot1.objets[0]), {
    texte: "97,5 Ω",
    valeur: 97.5,
    couleur: () => "#00ffff",
    obj: lot1.objets[0],
    seg: { longueur: 20 },
    chaleur: { z_diff: 97.5, z_diff_net: "DIFF_N" }
  })];

  simZValeurs(tDiff.ctx, 1, traitsLot1, lot1);

  // Vérification que le badge est centré entre les deux pistes à Y=102 (+0.5px de baseline)
  if (tDiff.txt.length !== 1 || tDiff.txt[0].s !== "97,5 Ω") {
    throw new Error("Une étiquette '97,5 Ω' attendue, obtenu: " + JSON.stringify(tDiff.txt));
  }
  if (Math.abs((tDiff.txt[0].y - 0.5) - 102) > 1e-3) {
    throw new Error("Le cartouche doit être centré entre les deux pistes à y=102, obtenu: " + (tDiff.txt[0].y - 0.5));
  }
  // Points de contact tracés sur chaque piste (Y=100 et Y=104)
  if (tDiff.cercles.length !== 2) {
    throw new Error("2 points de contact attendus (un sur chaque piste), obtenu: " + tDiff.cercles.length);
  }
  // Ligne de liaison pointillée tracée
  if (tDiff.traits.length < 1) {
    throw new Error("La ligne de liaison entre les 2 pistes doit être tracée");
  }

  // Déduplication : l'appel pour le deuxième lot ne doit pas ajouter de badge doublon
  const traitsLot2 = [Object.assign(SIM_IPC.z.trait(lot2.objets[1]), {
    texte: "97,5 Ω",
    valeur: 97.5,
    couleur: () => "#00ffff",
    obj: lot2.objets[1],
    seg: { longueur: 14 },
    chaleur: { z_diff: 97.5, z_diff_net: "DIFF_P" }
  })];
  simZValeurs(tDiff.ctx, 1, traitsLot2, lot2);
  if (tDiff.txt.length !== 1) {
    throw new Error("L'étiquette de paire différentielle ne doit pas être dupliquée pour le second lot");
  }

  /* LE PEINTRE ENTIER (commun/simulation-em.js, crochets SIM_IPC.z) : chaque
     lot peint son cuivre en trois passes, la piste partenaire avec, puis UNE
     étiquette de paire. Les tracés de la visionneuse sont des Path2D. */
  lot1.res.segments = [{ longueur: 20 }];
  lot2.res.segments = [{ longueur: 6 }, { longueur: 14 }];
  const tTout = toileMouchard();
  let chemins = 0;
  tTout.ctx.stroke = p => { if (p) chemins++; };
  const ouvert = SIM.ouvert, vraiPoser = global.poserMonde;
  SIM.ouvert = true; global.poserMonde = function(){};
  try { simZTrace(tTout.ctx, 1); }
  finally { SIM.ouvert = ouvert; global.poserMonde = vraiPoser; }
  if (chemins < 9 + 6) {
    throw new Error("Trois passes de cuivre par plage, piste partenaire comprise, attendues : " + chemins);
  }
  if (tTout.txt.length !== 1 || tTout.txt[0].s !== "97,5 Ω") {
    throw new Error("Une seule étiquette de paire attendue, obtenu : " + JSON.stringify(tTout.txt));
  }

  global.simCarteQuoi = oldCarteQuoi;
  global.simCarteRetenir = oldCarteRetenir;
  global.w2s = oldW2s;

  SIM.analyse = "impedance";
  SIM.lots = [];
  V.parNet = null;
});

T("sélection et chaînage de piste sur la même couche : mdlChainePistesMemeCouche, selMeme et selPoser double-clic",()=>{
  V.modele = { pistes: [], arcs: [] };
  V.unite = "mm";
  // Net 0 avec deux segments connectés sur la couche 0 (p1 et p2) et un segment sur couche 1 (p3)
  const p1 = { c: 0, n: 0, w: 0.2, p: [0, 0, 10, 0] };
  const p2 = { c: 0, n: 0, w: 0.2, p: [10, 0, 20, 0] };
  const p3 = { c: 1, n: 0, w: 0.2, p: [20, 0, 30, 0] };
  // Net 1 avec une piste parallèle sur la couche 0
  const q1 = { c: 0, n: 1, w: 0.2, p: [0, 0.5, 10, 0.5] };
  const q2 = { c: 0, n: 1, w: 0.2, p: [10, 0.5, 20, 0.5] };

  V.parNet = [
    { i: 0, nom: "NET_P", pistes: [p1, p2, p3], arcs: [] },
    { i: 1, nom: "NET_N", pistes: [q1, q2], arcs: [] }
  ];

  // 1. mdlChainePistesMemeCouche : regroupe p1 et p2 (même couche 0), exclut p3 (couche 1)
  const chaineP = mdlChainePistesMemeCouche(p1);
  if(chaineP.length !== 2 || !chaineP.includes(p1) || !chaineP.includes(p2)){
    throw new Error("mdlChainePistesMemeCouche devait renvoyer [p1, p2], obtenu: " + chaineP.length);
  }

  // 2. selMeme : p1 et p2 appartiennent à la même chaîne continue sur la couche 0
  const s1 = { type: "piste", piste: p1, couche: 0, net: 0 };
  const s2 = { type: "piste", piste: p2, couche: 0, net: 0 };
  const sQ1 = { type: "piste", piste: q1, couche: 0, net: 1 };
  if(!selMeme(s1, s2)){
    throw new Error("selMeme doit reconnaître deux segments de la même chaîne sur la même couche");
  }
  if(selMeme(s1, sQ1)){
    throw new Error("selMeme ne doit pas confondre deux pistes de nets distincts");
  }

  // 3. selPoser avec isDbl=true : un double-clic avec Ctrl ne doit pas désélectionner l'élément
  V.sel = [];
  selPoser(s1, { couche: 0 }, false, false); // Clic simple sur s1
  if(V.sel.length !== 1) throw new Error("s1 devait être sélectionné");

  // Premier clic de Ctrl+double-clic sur sQ1 -> ajout
  selPoser(sQ1, { couche: 0 }, true, false);
  if(V.sel.length !== 2) throw new Error("sQ1 devait être ajouté à la sélection");

  // Deuxième clic de Ctrl+double-clic sur sQ1 -> avec isDbl=true, doit rester sélectionné !
  selPoser(sQ1, { couche: 0 }, true, true);
  if(V.sel.length !== 2){
    throw new Error("Le double-clic avec Ctrl ne doit PAS désélectionner la seconde piste : " + V.sel.length);
  }

  // 4. simZPistesDe : vérifie que toute la chaîne de la même couche est envoyée
  const out = [];
  simZPistesDe(s1, { couche: 0 }, out, new Set());
  if(out.length !== 2){
    throw new Error("simZPistesDe devait inclure les 2 segments de la chaîne sur couche 0, obtenu: " + out.length);
  }

  V.parNet = null;
  V.modele = null;
  V.sel = [];
});

/* La désignation au clic (04-interaction.js, qui n'est pas chargé : il branche
   le canevas) : on en reprend les seules fonctions de désignation, telles
   qu'écrites. Un arc de piste n'était pas désignable — le clic tombait sur le
   plan du dessous ou sur rien. Il l'est maintenant sous le type « piste »,
   que la chaîne et la simulation savent déjà suivre jusqu'à un arc. */
T("désignation : un arc de piste se désigne au clic, dans sa portée et dans les deux sens",()=>{
  const src=fs.readFileSync(path.join(RACINE,"js","04-interaction.js"),"utf8");
  const fn=n=>{const i=src.indexOf("function "+n+"(");return src.slice(i,src.indexOf("\n}\n",i)+2);};
  (0,eval)("var PICK_PX=3;"+["couchesDesignation","boitePiste","distSegment","designer"].map(fn).join("\n"));
  /* Les deux arcs de la carte d'essai de l'éditeur (aller-retour IPC-2581) :
     centre, début, fin, et le sens `h` tel que le lecteur le rend. */
  const aH={c:0,n:0,w:0.25,s:[20,35],e:[25,30],m:[20,30],h:1};   // 90° → 0°, horaire
  const aT={c:0,n:0,w:0.2, s:[30,18],e:[35,13],m:[35,18],h:0};   // 180° → 270°, trigo
  carte({arcs:[aH,aT]});
  V.vue.scale=10; V.vue.flip=false;
  const d=Math.SQRT1_2*5;
  const a1=designer(20+d,30+d), a2=designer(35-d,18-d);
  if(!a1||a1.type!=="piste"||a1.piste!==aH)throw new Error("le milieu de l'arc horaire n'est pas désigné : "+(a1&&a1.type));
  if(!a2||a2.piste!==aT)throw new Error("le milieu de l'arc trigo n'est pas désigné : "+(a2&&a2.type));
  if(designer(20-d,30-d))throw new Error("le côté opposé du cercle (hors portée) est désigné");
  if(designer(35+d,18+d))throw new Error("le côté opposé de l'arc trigo est désigné");
  if(designer(20+d*1.1,30+d*1.1))throw new Error("un point à 0,5 mm du cercle est désigné");
  /* Une désignation utilisable : la simulation la chaîne sans exception, en
     polyligne de la longueur de l'arc. */
  V.sel=[]; selPoser(a1,{couche:0,quoi:"",seul:null},false);
  const z=simZPistes();
  const lg=z.reduce((t,e)=>t+mdlLongueur(e.piste.p),0);
  if(!z.length||Math.abs(lg-Math.PI*5/2)>0.05)throw new Error("simZPistes rend "+z.length+" morceau(x), "+lg.toFixed(3)+" mm");
  const doc=simDocIpc(null,0,{z0:50,f1:1e8,f2:5e9,points:11,fc:1e9,tr:0});
  if(doc.erreur)throw new Error("simDocIpc refuse l'arc : "+doc.erreur);
  V.sel=[];
});

T("arcs dans ltNet et mdlArcLongueur : calcul exact de longueur, impédance et agrégation", function(){
  // 1. mdlArcLongueur sur différents angles
  // Quart de cercle r=10mm, de (10, 0) à (0, 10), centre (0, 0), sens direct (trigonométrique, h=false)
  const arcQuart = { s: [10, 0], e: [0, 10], m: [0, 0], h: false, w: 0.2, c: 0, n: 0 };
  const lenQuart = mdlArcLongueur(arcQuart);
  const attQuart = 10 * Math.PI / 2; // ~15.70796
  if(Math.abs(lenQuart - attQuart) > 1e-4){
    throw new Error("Longueur quart de cercle incorrecte: " + lenQuart + " attendu: " + attQuart);
  }

  // Demi-cercle r=5mm sens horaire (h=true), de (5, 0) à (-5, 0), centre (0, 0)
  const arcDemiH = { s: [5, 0], e: [-5, 0], m: [0, 0], h: true, w: 0.2, c: 0, n: 0 };
  const lenDemiH = mdlArcLongueur(arcDemiH);
  const attDemi = 5 * Math.PI; // ~15.70796
  if(Math.abs(lenDemiH - attDemi) > 1e-4){
    throw new Error("Longueur demi-cercle horaire incorrecte: " + lenDemiH + " attendu: " + attDemi);
  }

  // 2. Modèle avec net contenant piste + arc
  V.unite = "mm";
  V.couches = [
    { nom: "TOP", signal: true, plan: false, pistes: [], arcs: [], plans: [], pads: [], textes: [], cpt: 0 },
    { nom: "GND", signal: false, plan: true, pistes: [], arcs: [], plans: [], pads: [], textes: [], cpt: 0 }
  ];
  // Initialiser LT (empilage)
  LT.pret = true;
  LT.cu = [
    { nom: "TOP", couche: 0, plan: false, signal: true, ep: 0.035, epSrc: true, num: 1 },
    { nom: "GND", couche: 1, plan: true, signal: false, ep: 0.035, epSrc: true, num: 2 }
  ];
  LT.diel = [
    { nom: "FR4", t: 0.2, tSrc: true, er: 4.5, erSrc: true, num: 1 }
  ];
  LT.gap = [
    { c1: 0, c2: 1, t: 0.2, er: 4.5, cle: "TOP/GND", erConnu: true, epSupposee: false, tSrc: true, erSrc: true }
  ];

  const p1 = { p: [0, 0, 10, 0], w: 0.2, c: 0, n: 0 }; // L=10mm
  const a1 = arcQuart; // L=15.708mm

  V.parNet = [
    { i: 0, nom: "NET_MIXTE", pistes: [p1], arcs: [a1], plans: [], pads: [], trous: [], longueur: 10 + lenQuart, couches: new Set([0]) },
    { i: 1, nom: "NET_ARC_SEUL", pistes: [], arcs: [a1], plans: [], pads: [], trous: [], longueur: lenQuart, couches: new Set([0]) }
  ];

  // Test ltArc direct
  const resArc = ltArc(a1, 0);
  if(!resArc || !(resArc.len > 0) || !(resArc.z0 > 0) || !(resArc.tpd > 0)){
    throw new Error("ltArc doit retourner une géométrie et impédance valide: " + JSON.stringify(resArc));
  }
  if(Math.abs(resArc.len - lenQuart) > 1e-4){
    throw new Error("ltArc len incorrecte: " + resArc.len + " vs " + lenQuart);
  }

  // Test ltNet avec piste + arc
  const resNetMixte = ltNet(0);
  if(!resNetMixte){
    throw new Error("ltNet doit retourner un résultat pour un net contenant piste et arc");
  }
  if(resNetMixte.pistes !== 1 || resNetMixte.arcs !== 1){
    throw new Error("ltNet décompte incorrect: pistes=" + resNetMixte.pistes + " arcs=" + resNetMixte.arcs);
  }
  const lenTotale = 10 + lenQuart;
  if(Math.abs(resNetMixte.len - lenTotale) > 1e-4){
    throw new Error("ltNet longueur totale incorrecte: " + resNetMixte.len + " vs " + lenTotale);
  }
  if(resNetMixte.morceaux.length !== 1 || resNetMixte.morceaux[0].n !== 2){
    throw new Error("ltNet doit grouper piste et arc de même couche/largeur dans morceaux: " + JSON.stringify(resNetMixte.morceaux));
  }

  // Test ltNet avec arc seul
  const resNetArcSeul = ltNet(1);
  if(!resNetArcSeul || resNetArcSeul.arcs !== 1 || resNetArcSeul.pistes !== 0){
    throw new Error("ltNet doit fonctionner sur un net composé uniquement d'arcs");
  }
  if(Math.abs(resNetArcSeul.len - lenQuart) > 1e-4){
    throw new Error("ltNet arc seul longueur incorrecte: " + resNetArcSeul.len);
  }

  V.parNet = null;
  V.couches = null;
  LT.pret = false;
});
T("SIM_BUS dans visionneuse IPC-2581 : extraction temps de vol et fermeture temporelle", function(){
  carte({nets: ["CLK", "DATA0", "DATA1", "GND"]});
  V.unite = "mm";
  V.parNet[0].pistes = [{ c: 0, w: 0.25, p: [0, 0, 30, 0] }];
  V.parNet[0].arcs = [];
  V.parNet[1].pistes = [{ c: 0, w: 0.25, p: [0, 5, 30, 5] }];
  V.parNet[1].arcs = [];
  V.parNet[2].pistes = [{ c: 0, w: 0.25, p: [0, 10, 10, 10] }];
  V.parNet[2].arcs = [];

  const clkFlight = SIM_IPC.busNetFlight("CLK");
  if(Math.abs(clkFlight.len - 30) > 0.1) throw new Error("len CLK incorrecte: " + clkFlight.len);
  if(clkFlight.tflight <= 0) throw new Error("tflight CLK doit être positif: " + clkFlight.tflight);

  // Initialisation du panneau avec l'adaptateur IPC
  simInit(SIM_IPC, document.createElement("div"));
  SIM_BUS.nom = "Bus IPC Test";
  SIM_BUS.clocks = ["CLK"];
  SIM_BUS.datas = ["DATA0", "DATA1"];
  SIM_BUS.protocole = "custom";        // T_co max 17,8 ns sur 20 : une donnée par cycle, pas un SPI
  SIM_BUS.dataClockMap = {};
  SIM_BUS.freqMhz = 50;
  SIM_BUS.tsu = 2.0;
  SIM_BUS.th = 1.0;
  SIM_BUS.tcoMin = 1.0;
  SIM_BUS.tcoMax = 17.8;

  simBusCalculer();

  if(!SIM_BUS.result) throw new Error("calcul de bus IPC échoué");
  const res = SIM_BUS.result;
  const d0 = res.signals.find(s => s.net === "DATA0");
  const d1 = res.signals.find(s => s.net === "DATA1");
  if(d0.status !== "ok") throw new Error("DATA0 doit être OK mais est: " + d0.status);
  if(d1.status !== "hold_violation") throw new Error("DATA1 doit être en hold_violation mais est: " + d1.status);
  if(d1.meanderNeededMm <= 0) throw new Error("DATA1 doit avoir besoin de serpentin");

  const html = simRendreBus();
  if(!html.includes("Bus IPC Test")) throw new Error("le nom du bus doit figurer dans le rendu");
  if(!html.includes("Serpentin requis")) throw new Error("la recommandation IPC doit apparaître");

  V.parNet = null;
  V.couches = null;
  LT.pret = false;
});

T("SIM_BUS dans visionneuse IPC-2581 : détection pont série 560Ω et calcul RC", function(){
  carte({nets: ["MOSI", "SPI_SIGN004101", "GND"]});
  V.unite = "mm";
  const compR1 = {
    ref: "R1",
    valeur: "560 ohm",
    package: "0402",
    pads: [
      { n: 0 },
      { n: 1 }
    ]
  };
  V.parRef = new Map([["R1", compR1]]);
  V.parNet[0].pistes = [{ c: 0, w: 0.2, p: [0, 0, 15, 0] }];
  V.parNet[0].arcs = [];
  V.parNet[1].pistes = [{ c: 0, w: 0.2, p: [16, 0, 30, 0] }];
  V.parNet[1].arcs = [];

  const pont = SIM_IPC.trouverPontSerie("MOSI");
  if(!pont) throw new Error("trouverPontSerie IPC n'a pas détecté le pont");
  if(pont.comp !== "R1" || pont.rOhms !== 560 || pont.netAval !== "SPI_SIGN004101"){
    throw new Error("pont série détecté invalide: " + JSON.stringify(pont));
  }

  const flight = SIM_IPC.busNetFlight(pont.label);
  if(flight.rOhms !== 560) throw new Error("busNetFlight doit lire 560 ohms: " + flight.rOhms);
  if(flight.rcDelayPs <= 0) throw new Error("retard RC doit être positif: " + flight.rcDelayPs);
  if(flight.tflightTotal <= flight.tflight) throw new Error("tflightTotal doit inclure le retard RC");

  V.parNet = null;
  V.parRef = null;
  V.couches = null;
  LT.pret = false;
});

T("composant non monté : hors du bus et du PDN, retenu par fichier dans ce navigateur", function(){
  carte({nets: ["MOSI", "SPI_SIGN004101", "GND"]});
  V.unite = "mm"; V.fichier = "dnp.xml";
  const compR1 = {ref: "R1", valeur: "560 ohm", package: "0402", pads: [{n: 0}, {n: 1}]};
  V.parRef = new Map([["R1", compR1]]);
  V.modele.composants = [compR1];
  V.parNet[0].pistes = [{ c: 0, w: 0.2, p: [0, 0, 15, 0] }]; V.parNet[0].arcs = [];
  V.parNet[1].pistes = [{ c: 0, w: 0.2, p: [16, 0, 30, 0] }]; V.parNet[1].arcs = [];
  const cle = "cao.visionneuse.nonmontes.v1.dnp.xml";
  const garde = SIM_ED; global.SIM_ED = SIM_IPC;
  try{
    if(!SIM_IPC.trouverPontSerie("MOSI")) throw new Error("monté, le pont doit être vu");
    mdlPoserMonte("R1", false);
    if(SIM_IPC.trouverPontSerie("MOSI")) throw new Error("un non-monté ne fait pas de pont série");
    if(SIM_IPC.listeComposants().length) throw new Error("un non-monté sort de la liste du bus");
    if(SIM_IPC.listeLiaisonsSeries().length) throw new Error("un non-monté sort des liaisons séries");
    if(simEstMonte("R1") || !simEstMonte("C9")) throw new Error("simEstMonte suit la case");
    if(localStorage.getItem(cle) !== '["R1"]') throw new Error("mémoire : " + localStorage.getItem(cle));
    mdlPoserMonte("R1", true);
    if(localStorage.getItem(cle) !== null) throw new Error("décochée, la mémoire s'efface");
    if(!SIM_IPC.trouverPontSerie("MOSI")) throw new Error("décoché, le pont revient");
  }finally{
    global.SIM_ED = garde; localStorage.removeItem(cle);
    V.parNet = null; V.parRef = null; V.couches = null; LT.pret = false;
  }
});

T("composant non monté : populate=\"false\" du fichier coche la case, la mémoire ne garde que l'écart", function(){
  // carte() charge par mdlCharger, sans nom de fichier : « carte »
  const cle = "cao.visionneuse.nonmontes.v1.carte";
  const charger = () => carte({ composants: [{ ref: "R1", nm: 1, pads: [] }, { ref: "R2", pads: [] }] });
  localStorage.removeItem(cle);
  try{
    charger();
    if (mdlMonte("R1") || !mdlMonte("R2")) throw new Error("R1 non monté par le fichier, R2 monté : " + V.modele.nonMontes);
    mdlPoserMonte("R1", true);
    if (localStorage.getItem(cle) !== "[]") throw new Error("décocher un non-monté du fichier se retient : " + localStorage.getItem(cle));
    charger();
    if (!mdlMonte("R1")) throw new Error("rechargé, la case décochée doit rester décochée");
    mdlPoserMonte("R1", false);
    if (localStorage.getItem(cle) !== null) throw new Error("revenu à la liste du fichier, la mémoire s'efface");
    charger();
    if (mdlMonte("R1")) throw new Error("rechargé sans mémoire : la liste du fichier");
  }finally{ localStorage.removeItem(cle); V.parNet = null; V.parRef = null; V.couches = null; LT.pret = false; }
});

T("SIM_BUS dans visionneuse IPC-2581 : détection pont série avec comp.pins (sans pad.n) et comp.val", function(){
  carte({nets: ["DATA0", "DATA0_R", "GND"]});
  V.unite = "mm";
  const compR1 = {
    ref: "R12",
    val: "560 ohm",
    type: "RESISTOR",
    package: "0402",
    pins: [
      { p: "1", n: "DATA0" },
      { p: "2", n: "DATA0_R" }
    ],
    pads: [
      { x: 0, y: 0, w: 0.5, h: 0.5 },
      { x: 1, y: 0, w: 0.5, h: 0.5 }
    ]
  };
  V.parRef = new Map([["R12", compR1]]);
  V.parNet[0].pistes = [{ c: 0, w: 0.2, p: [0, 0, 10, 0] }];
  V.parNet[0].arcs = [];
  V.parNet[1].pistes = [{ c: 0, w: 0.2, p: [11, 0, 20, 0] }];
  V.parNet[1].arcs = [];

  // Test trouverPontSerie
  const pont = SIM_IPC.trouverPontSerie("DATA0");
  if(!pont) throw new Error("trouverPontSerie IPC n'a pas détecté le pont avec comp.pins");
  if(pont.comp !== "R12" || pont.rOhms !== 560 || pont.netAval !== "DATA0_R"){
    throw new Error("pont série détecté invalide: " + JSON.stringify(pont));
  }
  if(!pont.label.includes("DATA0 + DATA0_R") || !pont.label.includes("560Ω")){
    throw new Error("label du pont invalide: " + pont.label);
  }

  // Test simBusActiverRSerie
  global.SIM_ED = SIM_IPC;
  SIM_BUS.clocks = [];
  SIM_BUS.datas = ["DATA0"];
  SIM_BUS.dataClockMap = {};
  simBusActiverRSerie("data", "DATA0");

  if(SIM_BUS.datas[0] !== pont.label){
    throw new Error("simBusActiverRSerie doit remplacer DATA0 par " + pont.label + " mais a: " + SIM_BUS.datas[0]);
  }

  // Test réseau de résistances 8-pin RN1
  const compRN = {
    ref: "RN1",
    val: "33R",
    pins: [
      { p: "1", n: "D0" }, { p: "8", n: "D0_R" },
      { p: "2", n: "D1" }, { p: "7", n: "D1_R" }
    ]
  };
  V.parRef.set("RN1", compRN);
  const pontRN = SIM_IPC.trouverPontSerie("D0");
  if(!pontRN) throw new Error("trouverPontSerie IPC doit détecter RN1");
  if(pontRN.comp !== "RN1" || pontRN.rOhms !== 33 || pontRN.netAval !== "D0_R"){
    throw new Error("pont réseau RN1 invalide: " + JSON.stringify(pontRN));
  }

  V.parNet = null;
  V.parRef = null;
  V.couches = null;
  LT.pret = false;
});

T("SIM_IPC : détection des rails PDN et extraction des condensateurs avec parasites Murata", () => {
  V.parNet = [
    { nom: "+3V3", pistes: [] },
    { nom: "GND", pistes: [] },
    { nom: "CLK", pistes: [] },
    { nom: "VIN", pistes: [] },
    { nom: "DGND", pistes: [] }
  ];
  V.modele = {
    nets: ["+3V3", "GND", "CLK", "VIN", "DGND"],
    composants: [
      {
        ref: "C10",
        val: "100nF",
        package: "0402",
        mpn: "GCM155R71C104KA55",
        type: "capacitor",
        pins: [
          { p: "1", net: "+3V3" },
          { p: "2", net: "GND" }
        ]
      },
      {
        ref: "C11",
        val: "10uF",
        package: "0805",
        type: "capacitor",
        pins: [
          { p: "1", net: "+3V3" },
          { p: "2", net: "GND" }
        ]
      },
      {
        ref: "C12",
        val: "10µF",
        package: "0805",
        type: "CAPACITOR",
        pins: [
          { p: "1", net: "VIN" },
          { p: "2", net: "DGND" }
        ]
      }
    ]
  };

  const rails = SIM_IPC.pdnRails();
  if (!rails.includes("+3V3")) throw new Error("+3V3 doit être dans pdnRails()");
  if (!rails.includes("VIN")) throw new Error("VIN (connecté à C12 et DGND) doit être détecté dans pdnRails()");
  if (rails.includes("GND")) throw new Error("GND ne doit pas être un rail");
  if (rails.includes("DGND")) throw new Error("DGND ne doit pas être un rail");

  const tous = SIM_IPC.pdnTousNets();
  if (!tous.includes("CLK")) throw new Error("CLK doit figurer dans pdnTousNets()");
  if (tous.includes("GND") || tous.includes("DGND")) throw new Error("Masse ne doit pas figurer dans pdnTousNets()");

  const caps = SIM_IPC.pdnCondensateurs("+3V3");
  if (caps.length !== 2) throw new Error("2 condensateurs attendus sur +3V3, trouvé: " + caps.length);
  const c10 = caps.find(c => c.ref === "C10");
  if (!c10) throw new Error("C10 introuvable");
  if (c10.lMount !== 0.50e-9) throw new Error("L_mount 0402 incorrect");
  if (c10.prov !== "spice") throw new Error("C10 doit utiliser le modèle spice Murata");
  if (Math.abs(c10.esr - 0.0195) > 1e-4) throw new Error("ESR Murata invalide");  // ESL = somme des selfs de l'échelle .sub, ESR = Re Z à f0 (avant : L02/R03 du seul premier étage)

  const capsVin = SIM_IPC.pdnCondensateurs("VIN");
  if (capsVin.length !== 1) throw new Error("1 condensateur attendu sur VIN, trouvé: " + capsVin.length);
  if (capsVin[0].ref !== "C12") throw new Error("C12 attendu sur VIN");

  V.parNet = null;
  V.modele = null;
});

// ---------------------------------------------------------------------------
// Paramètres S différentiels en mode mixte (Différentiel pur, mode commun, conversion CEM)
// ---------------------------------------------------------------------------
T("SIM_IPC : paramètres S en mode mixte (Sdd, Scc, Scd) et rendu UI différentiel", () => {
  const freqs = [1e8, 1e9, 2e9];
  const s_dd = [
    [[0.05, 0], [0.95, 0], [0.95, 0], [0.05, 0]],
    [[0.10, 0], [0.90, 0], [0.90, 0], [0.10, 0]],
    [[0.15, 0], [0.85, 0], [0.85, 0], [0.15, 0]]
  ];
  const s_cc = [
    [[0.40, 0], [0.60, 0], [0.60, 0], [0.40, 0]],
    [[0.45, 0], [0.55, 0], [0.55, 0], [0.45, 0]],
    [[0.50, 0], [0.50, 0], [0.50, 0], [0.50, 0]]
  ];
  const s_cd = [
    [[1e-7, 0], [1e-7, 0], [0.005, 0], [1e-7, 0]],
    [[1e-7, 0], [1e-7, 0], [0.015, 0], [1e-7, 0]],
    [[1e-7, 0], [1e-7, 0], [0.030, 0], [1e-7, 0]]
  ];

  const resTest = {
    net: "DIFF_P",
    freqs: freqs,
    f_centre: 1e9,
    ligne: { z0_moyen: 100, troncons: 1, longueur: 20 },
    couplage: {
      paires: [{ net_voisin: "DIFF_N", differentielle: true, z_diff: 100 }]
    },
    s_diff: {
      partenaire: "DIFF_N",
      delta_l_mm: 0.08,
      z_ref_diff: 100.0,
      z_ref_comm: 25.0,
      s_dd: s_dd,
      s_cc: s_cc,
      s_cd: s_cd,
      touchstone_sdd: "# HZ S MA R 100\n100000000 0.05 0 0.95 0 0.95 0 0.05 0\n",
      touchstone_scc: "# HZ S MA R 25\n100000000 0.40 0 0.60 0 0.60 0 0.40 0\n"
    }
  };

  SIM.res = resTest;
  SIM.modeDiffS = "sdd";

  const ficheHtml = simFicheSDiff(resTest);
  if (!ficheHtml.includes("simDiffModeSdd")) throw new Error("simDiffModeSdd absent de la fiche");
  if (!ficheHtml.includes("simDiffModeScc")) throw new Error("simDiffModeScc absent de la fiche");
  if (!ficheHtml.includes("simDiffModeScd")) throw new Error("simDiffModeScd absent de la fiche");
  if (!ficheHtml.includes("simCourbeDiff")) throw new Error("simCourbeDiff absent de la fiche");

  // Mode Scd
  SIM.modeDiffS = "scd";
  const svgScd = simCourbeDiff(resTest);
  if (!svgScd.includes("Scd21")) throw new Error("Scd21 absent du SVG Scd");
  if (!svgScd.includes("simSeuilCEM")) throw new Error("simSeuilCEM absent du SVG Scd");

  SIM.modeDiffS = "sdd";
});
T("SIM_IPC : la paire dissymétrique dit son Scd exact et son brin le plus long (simulation_em 5.1.0)", () => {
  const plat = v => [[v, 0], [1 - v, 0], [1 - v, 0], [v, 0]];
  const res = {
    net: "DIFF_P", freqs: [1e8, 1e9, 2e9], f_centre: 1e9,
    ligne: { z0_moyen: 100, troncons: 1, longueur: 20 },
    couplage: { paires: [{ net_voisin: "DIFF_N", differentielle: true, z_diff: 100 }] },
    s_diff: {
      partenaire: "DIFF_N", delta_l_mm: 3, z_ref_diff: 100.0, z_ref_comm: 25.0,
      s_dd: [plat(0.05), plat(0.1), plat(0.15)], s_cc: [plat(0.4), plat(0.45), plat(0.5)],
      s_cd: [plat(0.01), plat(0.02), plat(0.03)], s_dc: [plat(0.01), plat(0.02), plat(0.03)],
      touchstone_sdd: "", touchstone_scc: "",
      quatre_acces: true, dissymetries: ["brin DIFF_N plus long de 3 mm"], brin_long: "DIFF_N"
    }
  };
  const avant = SIM.modeDiffS;
  try {
    SIM.modeDiffS = "scd";
    const fiche = simFicheSDiff(res);
    for (const t of ["quatre accès", "brin DIFF_N plus long de 3 mm", "<b>DIFF_N</b>"])
      if (!fiche.includes(t)) throw new Error("absent de la fiche Scd : " + t);
    if (fiche.includes("déséquilibre de longueur")) throw new Error("phrase de l'estimation sur un Scd exact");
    SIM.modeDiffS = "sdd";
    if (!simFicheSDiff(res).includes("brin par brin")) throw new Error("Sdd d'une paire dissymétrique muet");
    /* La paire symétrique garde sa phrase. */
    res.s_diff.quatre_acces = false;
    SIM.modeDiffS = "scd";
    const sym = simFicheSDiff(res);
    if (!sym.includes("déséquilibre de longueur") || sym.includes("quatre accès"))
      throw new Error("la fiche d'une paire symétrique a changé");
  } finally { SIM.modeDiffS = avant; }
});

/* =============================================================================
   Classification des nets (PWR, GND, Signal) et Préréglages Simulation
   ============================================================================= */
T("Détection de tension nominale par nom de net (mdlDetecterTensionNet)", function(){
  if(typeof mdlDetecterTensionNet !== "function") throw new Error("mdlDetecterTensionNet non défini");
  const cas = [
    { nom: "+3V3", attendu: 3.3 },
    { nom: "3V3", attendu: 3.3 },
    { nom: "1V8", attendu: 1.8 },
    { nom: "+5V", attendu: 5.0 },
    { nom: "5V0", attendu: 5.0 },
    { nom: "12V", attendu: 12.0 },
    { nom: "VDD_2V5", attendu: 2.5 },
    { nom: "VCC_0V9", attendu: 0.9 },
    { nom: "1P2V", attendu: 1.2 },
    { nom: "CLK_IN", attendu: null },
    { nom: "GND", attendu: null },
    { nom: "RESET_N", attendu: null }
  ];
  for(const c of cas){
    const v = mdlDetecterTensionNet(c.nom);
    if(c.attendu === null){
      if(v !== null) throw new Error("Attendu null pour "+c.nom+", obtenu : "+v);
    } else {
      if(Math.abs((v||0) - c.attendu) > 0.001) throw new Error("Attendu "+c.attendu+" pour "+c.nom+", obtenu : "+v);
    }
  }
});

T("Auto-détection de classe des nets (GND, PWR, Signal)", function(){
  if(typeof mdlDetecterClasseNet !== "function") throw new Error("mdlDetecterClasseNet non défini");

  // GND
  const gndNets = ["GND", "0V", "AGND", "VSS", "DGND", "GND_ISO", "masse_puissance"];
  for(const nom of gndNets){
    const res = mdlDetecterClasseNet({ nom: nom });
    if(res.classe !== "gnd") throw new Error(nom + " aurait dû être classé en 'gnd', obtenu: " + res.classe);
  }

  // PWR
  const pwrNets = ["+3V3", "3V3", "1V8", "+5V", "12V", "VCC", "VDD", "VDD_IO", "VBAT", "VREF_2V5"];
  for(const nom of pwrNets){
    const res = mdlDetecterClasseNet({ nom: nom });
    if(res.classe !== "pwr") throw new Error(nom + " aurait dû être classé en 'pwr', obtenu: " + res.classe);
  }

  // Signal
  const sigNets = ["CLK_100M", "SPI_MOSI", "I2C_SDA", "RESET_N", "TXD", "RXD", "ETH_RX_P"];
  for(const nom of sigNets){
    const res = mdlDetecterClasseNet({ nom: nom });
    if(res.classe !== "signal") throw new Error(nom + " aurait dû être classé en 'signal', obtenu: " + res.classe);
  }

  // Classe explicite IPC-2581
  const ipcGnd = mdlDetecterClasseNet({ nom: "NET_INCONNU_1" }, { "NET_INCONNU_1": "GROUND" });
  if(ipcGnd.classe !== "gnd") throw new Error("IPC-2581 GROUND aurait dû donner gnd, obtenu: " + ipcGnd.classe);

  const ipcPwr = mdlDetecterClasseNet({ nom: "NET_INCONNU_2" }, { "NET_INCONNU_2": "POWER" });
  if(ipcPwr.classe !== "pwr") throw new Error("IPC-2581 POWER aurait dû donner pwr, obtenu: " + ipcPwr.classe);

  // Détection via condensateurs de découplage vers GND
  const capSet = new Set(["NET_CUSTOM_ALIM"]);
  const capPwr = mdlDetecterClasseNet({ nom: "NET_CUSTOM_ALIM" }, null, capSet);
  if(capPwr.classe !== "pwr") throw new Error("Net relié au découplage aurait dû être classé en pwr");
});

T("Application des classes et modifications manuelles (mdlAutoDetecterClassesNets & mdlNetPoserClasse)", function(){
  V.modele = {
    nets: ["GND", "+3V3", "CLK_OUT", "NET_LIBRE"],
    pistes: [], arcs: [], plans: [], pads: [], textes: [], composants: [], percages: []
  };
  V.parNet = [
    { i: 0, nom: "GND", pistes: [], arcs: [], plans: [], pads: [], trous: [], longueur: 10, couches: new Set([0]) },
    { i: 1, nom: "+3V3", pistes: [], arcs: [], plans: [], pads: [], trous: [], longueur: 5, couches: new Set([0]) },
    { i: 2, nom: "CLK_OUT", pistes: [], arcs: [], plans: [], pads: [], trous: [], longueur: 20, couches: new Set([0]) },
    { i: 3, nom: "NET_LIBRE", pistes: [], arcs: [], plans: [], pads: [], trous: [], longueur: 2, couches: new Set([0]) }
  ];

  mdlAutoDetecterClassesNets(null, null);

  if(V.parNet[0].classe !== "gnd") throw new Error("GND aurait dû être détecté gnd");
  if(V.parNet[1].classe !== "pwr") throw new Error("+3V3 aurait dû être détecté pwr");
  if(V.parNet[2].classe !== "signal") throw new Error("CLK_OUT aurait dû être détecté signal");
  if(V.parNet[3].classe !== "signal") throw new Error("NET_LIBRE aurait dû être détecté signal");
  /* le modèle (donc le .json exporté) ne garde que les choix faits à la main : une
     classe DÉTECTÉE qui y figurait revenait en « Choix mémorisé » à la réouverture */
  if(!V.modele.netClasses || "+3V3" in V.modele.netClasses) throw new Error("V.modele.netClasses ne doit porter que les choix manuels");
  if(V.netClasses["+3V3"] !== "pwr") throw new Error("V.netClasses non synchronisé");

  // Modification manuelle avec mdlNetPoserClasse
  mdlNetPoserClasse(3, "pwr");
  if(V.parNet[3].classe !== "pwr") throw new Error("NET_LIBRE aurait dû passer en pwr");
  if(V.parNet[3].autoDetecte !== false) throw new Error("NET_LIBRE aurait dû avoir autoDetecte = false");
  if(V.modele.netClasses["NET_LIBRE"] !== "pwr") throw new Error("V.modele.netClasses non mis à jour");
});

T("Nature des nets : suggestion du serveur, choix manuel, famille qui suit", function(){
  V.modele = {
    nets: ["GND", "XIN", "USB_DP", "NET_LIBRE"],
    natures_nets: { classes: { GND: "Masse", XIN: "Horloge", USB_DP: "Rapide" },
                    raisons: { XIN: "Motif : Oscillateur 16MHZ" } },
    pistes: [], arcs: [], plans: [], pads: [], textes: [], composants: [], percages: []
  };
  V.parNet = V.modele.nets.map((nom, i) =>
    ({ i, nom, pistes: [], arcs: [], plans: [], pads: [], trous: [], longueur: 1, couches: new Set([0]) }));
  mdlAutoDetecterClassesNets(null, null);
  const nat = V.parNet.map(n => n.nature).join(",");
  if(nat !== "Masse,Horloge,Rapide,Lent") throw new Error("natures : " + nat);
  if(V.parNet[1].natureRaison !== "Motif : Oscillateur 16MHZ") throw new Error("raison perdue");
  // choix manuel, gardé à part et repris à la détection suivante
  mdlNetPoserNature(3, "RF");
  mdlAutoDetecterClassesNets(null, V.modele.netClasses);
  if(V.parNet[3].nature !== "RF" || !V.parNet[3].natureManuelle) throw new Error("choix manuel perdu");
  // Masse change la famille, et un retour en signal retrouve la nature
  mdlNetPoserNature(3, "Masse");
  if(V.parNet[3].classe !== "gnd" || V.parNet[3].nature !== "Masse") throw new Error("Masse -> gnd attendu");
  mdlNetPoserClasse(3, "signal");
  if(V.parNet[3].nature !== "RF") throw new Error("nature du signal oubliée : " + V.parNet[3].nature);
  // une nature inconnue ne change rien
  mdlNetPoserNature(2, "Turbo");
  if(V.parNet[2].nature !== "Rapide") throw new Error("nature inconnue acceptée");
});

T("Préréglages automatiques des simulations SI / PI (simAppliquerPrereglagesClassesNets)", function(){
  V.modele = {
    nets: ["GND", "+3V3", "SIGNAL_50"],
    pistes: [], arcs: [], plans: [], pads: [], textes: [], composants: [], percages: []
  };
  V.parNet = [
    { i: 0, nom: "GND", classe: "gnd", pistes: [], arcs: [], plans: [], pads: [{}], trous: [{}], longueur: 10, couches: new Set([0]) },
    { i: 1, nom: "+3V3", classe: "pwr", tensionNominale: 3.3, pistes: [], arcs: [], plans: [], pads: [{}, {}], trous: [], longueur: 5, couches: new Set([0]) },
    { i: 2, nom: "SIGNAL_50", classe: "signal", pistes: [], arcs: [], plans: [], pads: [{}], trous: [], longueur: 20, couches: new Set([0]) }
  ];

  if(typeof simAppliquerPrereglagesClassesNets === "function"){
    simAppliquerPrereglagesClassesNets();
    if(typeof SIM_PDN !== "undefined"){
      if(SIM_PDN.rail !== "+3V3") throw new Error("SIM_PDN.rail attendu '+3V3', obtenu: " + SIM_PDN.rail);
      if(Math.abs(SIM_PDN.vdd - 3.3) > 0.01) throw new Error("SIM_PDN.vdd attendu 3.3, obtenu: " + SIM_PDN.vdd);
      if(!(SIM_PDN.zTarget > 0)) throw new Error("SIM_PDN.zTarget aurait dû être calculé positivement");
    }
  }
});

T("Impédance Z(ω) du PDN : le solveur partagé tourne aussi depuis la visionneuse", function(){
  /* Le moteur vit dans commun/simulation-em.js et sert les DEUX outils. Ce banc
     vérifie qu'il est joignable depuis la visionneuse et que la branche cavité y
     donne la même physique que côté éditeur : sous le premier mode le plan est
     une grosse impédance capacitive 1/(ωC), et à la résonance il pique.
     La topologie modale a été fautive — admittances mises en parallèle au lieu
     d'impédances sommées en série. |Z_plan| tombait alors à quelques µΩ sur toute
     la bande, le plan passait pour un court-circuit parfait et le verdict de
     conformité devenait un faux négatif. */
  if(typeof simCalculerPDN !== "function") throw new Error("simCalculerPDN introuvable depuis la visionneuse");

  SIM_PDN.rail = "+3V3";
  SIM_PDN.vdd = 3.3;
  SIM_PDN.ripplePct = 5.0;
  SIM_PDN.deltaIA = 1.0;
  SIM_PDN.rVrmMOhm = 2.0;
  SIM_PDN.fVrmKhz = 100.0;
  SIM_PDN.planActif = true;
  SIM_PDN.caviteModesActif = true;
  SIM_PDN.planSurfaceCm2 = null; // plan plein : toute la boîte a × b
  SIM_PDN.planDimXmm = 100.0;   // TM10 tombe à 723 MHz, dans la bande tracée
  SIM_PDN.planDimYmm = 80.0;
  SIM_PDN.planEpaisseurUm = 100.0;
  SIM_PDN.planEr = 4.3;
  SIM_PDN.planTanD = 0.02;
  SIM_PDN.fMin = 1e4;
  SIM_PDN.fMax = 1e9;
  SIM_PDN.nbPoints = 200;
  SIM_PDN.condensateurs = [
    { id:1, ref:"C1", val:"100nF", cap:100e-9, esr:0.0142, esl:0.201e-9,
      lMount:0.50e-9, pkg:"0402", x:10.0, y:10.0, actif:true }
  ];

  simCalculerPDN();
  const r = SIM_PDN.result;
  if(!r || !r.freqs || !r.freqs.length) throw new Error("Aucun résultat PDN produit côté visionneuse");

  const eps0 = 8.854187817e-12;
  const cPlane = eps0 * 4.3 * (0.100 * 0.080) / 100e-6; // 3045,8 pF
  const zCapF0 = 1 / (2 * Math.PI * r.freqs[0] * cPlane);
  if(Math.abs(r.zPlane[0] - zCapF0) / zCapF0 > 0.05){
    throw new Error("À " + (r.freqs[0]/1e3).toFixed(1) + " kHz le plan doit valoir 1/(ωC) ~ " +
                    zCapF0.toFixed(1) + " Ω, obtenu " + r.zPlane[0].toExponential(3) + " Ω");
  }

  const tm10 = r.caviteModes.find(function(m){ return m.modeStr === "TM10"; });
  if(!tm10) throw new Error("Mode TM10 absent des modes de cavité");
  let kPic = -1;
  for(let i=0;i<r.freqs.length;i++){
    if(Math.abs(r.freqs[i] - tm10.f) / tm10.f < 1e-9) kPic = i;
  }
  if(kPic < 0) throw new Error("Aucun échantillon à f_TM10 = " + (tm10.f/1e6).toFixed(1) + " MHz");
  if(!(r.zPlane[kPic] > 5 / (2 * Math.PI * tm10.f * cPlane))){
    throw new Error("Pas de pic modal à f_TM10 : |Z_plan| = " + r.zPlane[kPic].toFixed(3) + " Ω");
  }
});

T("Cavité multi-port : depuis la visionneuse aussi, la position des condensateurs pèse sur Z(ω)", function(){
  /* Même moteur, même physique : une paire de plans est un réseau à (1+n) ports,
     pas un nœud unique. On vérifie ici les deux bornes du modèle depuis le
     chemin IPC-2581 : dégénérescence exacte en mise en parallèle quand la cavité
     est équipotentielle, et pénalité réelle quand le condensateur s'éloigne. */
  if(typeof simCalculerPDN !== "function") throw new Error("simCalculerPDN introuvable depuis la visionneuse");

  const reglages = function(){
    SIM_PDN.rail = "+3V3"; SIM_PDN.vdd = 3.3; SIM_PDN.ripplePct = 5.0; SIM_PDN.deltaIA = 1.0;
    SIM_PDN.rVrmMOhm = 2.0; SIM_PDN.fVrmKhz = 100.0;
    SIM_PDN.planActif = true; SIM_PDN.caviteModesActif = true;
    SIM_PDN.planDimXmm = 100.0; SIM_PDN.planDimYmm = 80.0;
    SIM_PDN.planSurfaceCm2 = null;
    SIM_PDN.planEpaisseurUm = 100.0; SIM_PDN.planEr = 4.3; SIM_PDN.planTanD = 0.02;
    SIM_PDN.fMin = 1e4; SIM_PDN.fMax = 1e9; SIM_PDN.fJugeMax = 1e9; SIM_PDN.nbPoints = 200;
    SIM_PDN.portXmm = 0; SIM_PDN.portYmm = 0; SIM_PDN.portTailleMm = 1.5;
  };
  const condo = function(x, y){
    return { id:1, ref:"C1", val:"100nF", cap:100e-9, esr:0.0142, esl:0.201e-9,
             lMount:0.50e-9, pkg:"0402", x:x, y:y, actif:true };
  };
  const lancer = function(x, y, modes){
    reglages();
    SIM_PDN.caviteModesActif = modes;
    SIM_PDN.condensateurs = [condo(x, y)];
    simCalculerPDN();
    return SIM_PDN.result;
  };

  // Cavité équipotentielle : la position ne peut rien changer.
  const platPres = lancer(0, 0, false);
  const platLoin = lancer(95, 75, false);
  for(let i=0;i<platPres.freqs.length;i++){
    const d = Math.abs(platPres.zPdn[i] - platLoin.zPdn[i]) / platLoin.zPdn[i];
    if(d > 1e-9){
      throw new Error("Modes coupés, la cavité est un simple condensateur : écart " +
                      d.toExponential(2) + " à " + (platPres.freqs[i]/1e6).toFixed(2) + " MHz");
    }
  }

  // Cavité distribuée : le centre est sur la ligne nodale des premiers modes.
  const auPort = lancer(0, 0, true);
  const auCentre = lancer(50, 40, true);
  if(!auPort.multiport) throw new Error("Le résultat doit signaler le modèle multi-port");
  if(auPort.reductionRatee || auCentre.reductionRatee){
    throw new Error("La réduction du (1+n)-port a échoué numériquement");
  }
  if(!(auPort.lEpandPortNh > 0)){
    throw new Error("L'inductance d'épandage au point observé doit être strictement positive, obtenu " +
                    auPort.lEpandPortNh);
  }
  if(!(auCentre.zMax > 1.5 * auPort.zMax)){
    throw new Error("Un 100 nF au centre doit dégrader Z nettement plus qu'au pied du composant : " +
                    (auCentre.zMax*1e3).toFixed(0) + " mΩ contre " + (auPort.zMax*1e3).toFixed(0) + " mΩ");
  }
});

T("PDN : les condensateurs sont rendus dans le repère de la cavité, pas du fichier IPC", function(){
  /* Un IPC-2581 place volontiers son contour loin de l'origine — décalage de
     panneau, datum de fabrication. `pdnCavitePlans` rend une TAILLE
     (bbox.x2 - bbox.x1) et le solveur travaille sur [0,a]×[0,b] : l'adaptateur
     doit donc ramener chaque composant au coin du plan. Sans cela, tous les
     condensateurs seraient plaqués contre un bord de la cavité et Z(ω) serait
     faux tout en restant plausible. */
  const memeUnite = V.unite;
  const memeBbox = V.bbox;
  const memeModele = V.modele;

  V.unite = "mm";
  V.bbox = { x1: 50, y1: 40, x2: 150, y2: 120 };   // carte 100 × 80, coin à (50, 40)
  V.modele = {
    nets: ["GND", "+3V3"], pistes: [], arcs: [], plans: [], pads: [], textes: [], percages: [],
    composants: [
      { ref: "C1", val: "100nF", package: "0402", x: 75, y: 60,
        pins: [{ net: "+3V3" }, { net: "GND" }] }
    ]
  };

  const caps = SIM_IPC.pdnCondensateurs("+3V3");
  if (caps.length !== 1) throw new Error("1 condensateur attendu, trouvé " + caps.length);
  if (Math.abs(caps[0].x - 25) > 1e-6 || Math.abs(caps[0].y - 20) > 1e-6) {
    throw new Error("C1 est à (75, 60) absolu sur une carte dont le coin est à (50, 40) : " +
                    "l'adaptateur doit rendre (25, 20), obtenu (" + caps[0].x + ", " + caps[0].y + ")");
  }

  const plans = SIM_IPC.pdnCavitePlans("+3V3");
  if (Math.abs(plans.dimXmm - 100) > 0.05 || Math.abs(plans.dimYmm - 80) > 0.05) {
    throw new Error("pdnCavitePlans doit rendre la TAILLE du plan (100 × 80), obtenu " +
                    plans.dimXmm + " × " + plans.dimYmm);
  }
  // Le condensateur doit tomber DANS la cavité, jamais borné contre un bord.
  if (!(caps[0].x > 0 && caps[0].x < plans.dimXmm && caps[0].y > 0 && caps[0].y < plans.dimYmm)) {
    throw new Error("Le condensateur doit tomber à l'intérieur de la cavité");
  }

  // En pouces, la conversion s'applique APRÈS le recalage d'origine.
  V.unite = "in";
  V.bbox = { x1: 2, y1: 1, x2: 6, y2: 4 };          // 101,6 × 76,2 mm
  V.modele.composants[0].x = 3; V.modele.composants[0].y = 2;
  const capsIn = SIM_IPC.pdnCondensateurs("+3V3");
  if (Math.abs(capsIn[0].x - 25.4) > 0.01 || Math.abs(capsIn[0].y - 25.4) > 0.01) {
    throw new Error("1 pouce depuis le coin doit donner 25,4 mm, obtenu (" +
                    capsIn[0].x + ", " + capsIn[0].y + ")");
  }

  V.unite = memeUnite; V.bbox = memeBbox; V.modele = memeModele;
});

T("perçages sans attribut net explicite : héritent du net de leur pastille ou piste",()=>{
  const c=carte({
    nets:["ENETB_TX_N","GND"],
    plans:[plan(1, rect(2,2,58,38), [])],
    percages:[
      {x:10.0, y:20.0, d:0.25, n:null, p:"PLATED"},
      {x:12.0, y:20.0, d:0.30, n:null, p:"PLATED"}
    ],
    padstacks:{
      V55:{pad:0.55, pads:[{c:"Top", d:0.55},{c:"Bottom", d:0.55}]}
    },
    pads:[
      {x:10.0, y:20.0, ps:"V55", n:0},
      {x:12.0, y:20.0, ps:"V55", n:1}
    ]
  });
  mdlCharger(c.modele);
  const n0 = V.parNet[0], n1 = V.parNet[1];
  if(!n0.trous || n0.trous.length !== 1)
    throw new Error("le trou de ENETB_TX_N n'a pas hérité du net : "+JSON.stringify(n0.trous));
  if(!n1.trous || n1.trous.length !== 1)
    throw new Error("le trou de GND n'a pas hérité du net : "+JSON.stringify(n1.trous));
  if(n0.trous[0].n !== 0)
    throw new Error("net attendu 0 pour n0.trous[0], obtenu "+n0.trous[0].n);
  if(n1.trous[0].n !== 1)
    throw new Error("net attendu 1 pour n1.trous[0], obtenu "+n1.trous[0].n);
});

T("simulation retour : détection de vias de masse quand les perçages ont t.n == null",()=>{
  /* Même géométrie que carteJonctions mais avec t.n null pour simuler l'export IPC-2581 brut */
  const c=carte({
    nets:["SIG","GND"],
    plans:[plan(1, rect(2,2,58,38), [])],
    percages:[
      {x:13.5, y:32.2, d:0.25, n:null, p:"PLATED"},
      {x:13.5, y:34.0, d:0.30, n:null, p:"PLATED"}
    ],
    padstacks:{
      V55:{pad:0.55, pads:[{c:"Top", d:0.55},{c:"Bottom", d:0.55}]}
    },
    pads:[
      {x:13.5, y:32.2, ps:"V55", n:0},
      {x:13.5, y:34.0, ps:"V55", n:1},
      {x:10.0, y:32.2, ps:"V55", n:0},
      {x:20.0, y:32.2, ps:"V55", n:0}
    ]
  });
  c.modele.pistes=[
    {c:0, n:0, w:0.21, p:[10.0,32.2, 13.5,32.2]},
    {c:1, n:0, w:0.21, p:[13.5,32.2, 20.0,32.2]}
  ];
  mdlCharger(c.modele);
  V.net=0;
  SIM.refCle=null; SIM.refAuto=true; SIM.ref=null;
  const g=simSegments();
  const o=g.envoi.find(e=>e.via&&Math.abs(e.via.x-13.5)<1e-6);
  if(!o)throw new Error("le via de SIG n'a pas été accroché");
  if(!o.via.retours || o.via.retours.length !== 1)
    throw new Error("le via de masse GND à 1.8mm n'a pas été trouvé dans les retours: "+JSON.stringify(o.via.retours));
  if(Math.abs(o.via.retours[0].y - 34.0) > 1e-6)
    throw new Error("le retour trouvé n'est pas en y=34.0: "+JSON.stringify(o.via.retours[0]));
});

T("simulation retour : accrochage de via avec bifurcation/stub vers pastille CMS (C339/C341)",()=>{
  /* Topologie C339: la piste Top a a.end au pad C339 (11.5, 32.2) et a.start au via (13.5, 32.2).
     La piste Inner part du via (13.5, 32.2) vers (20.0, 32.2). */
  const envoi=[
    {
      type:"track",
      start:[13.5, 32.2], end:[11.5, 32.2],
      length:2.0, width:0.2, layer:0,
      net:"SIG", copper_thickness:0.035, gap_left:1, gap_right:1
    },
    {
      type:"track",
      start:[13.5, 32.2], end:[20.0, 32.2],
      length:6.5, width:0.2, layer:2,
      net:"SIG", copper_thickness:0.035, gap_left:1, gap_right:1
    }
  ];
  const c=carte({
    nets:["SIG","GND"],
    plans:[plan(1, rect(2,2,58,38), [])],
    percages:[
      {x:13.5, y:32.2, d:0.25, n:0, p:"PLATED"},
      {x:13.5, y:34.0, d:0.30, n:1, p:"PLATED"}
    ],
    padstacks:{
      V55:{pad:0.55, pads:[{c:"Top", d:0.55},{c:"Bottom", d:0.55}]}
    },
    pads:[
      {x:13.5, y:32.2, ps:"V55", n:0},
      {x:11.5, y:32.2, ps:"V55", n:0},
      {x:13.5, y:34.0, ps:"V55", n:1}
    ]
  });
  mdlCharger(c.modele);
  V.net=0;
  SIM.refCle=null; SIM.refAuto=true; SIM.ref=null;
  const poses = simAccrocherViasIpc(envoi, V.parNet[0]);
  if(poses !== 1)
    throw new Error("le via n'a pas été posé (poses="+poses+")");
  if(!envoi[1].via)
    throw new Error("envoi[1].via non défini");
  if(Math.abs(envoi[1].via.x - 13.5) > 1e-6 || Math.abs(envoi[1].via.y - 32.2) > 1e-6)
    throw new Error("coordonnées du via erronées: "+envoi[1].via.x+", "+envoi[1].via.y);
  if(!envoi[1].via.retours || envoi[1].via.retours.length !== 1)
    throw new Error("retours de masse manquants sur le via avec stub: "+JSON.stringify(envoi[1].via.retours));
});

T("simulation retour : clic simple sur piste inclut le net et ses vias sans exiger Maj+clic",()=>{
  const c=carte({
    nets:["SIG","GND"],
    plans:[plan(1, rect(2,2,58,38), [])],
    percages:[
      {x:13.5, y:32.2, d:0.25, n:0, p:"PLATED"},
      {x:13.5, y:34.0, d:0.30, n:1, p:"PLATED"}
    ],
    padstacks:{
      V55:{pad:0.55, pads:[{c:"Top", d:0.55},{c:"Bottom", d:0.55}]}
    },
    pads:[
      {x:13.5, y:32.2, ps:"V55", n:0},
      {x:13.5, y:34.0, ps:"V55", n:1}
    ]
  });
  const pTop = {c:0, n:0, w:0.21, p:[10.0,32.2, 13.5,32.2]};
  const pInt = {c:1, n:0, w:0.21, p:[13.5,32.2, 20.0,32.2]};
  c.modele.pistes=[pTop, pInt];
  mdlCharger(c.modele);
  V.sel=[{s:{type:"piste", piste:pTop, couche:0, net:0}, mev:{couche:0}}];
  V.net=0;
  SIM.ouvert=true; SIM.analyse="retour";
  try{
    const pistes=simZPistes();
    if(pistes.length < 2)
      throw new Error("simZPistes en analyse retour devait inclure les 2 pistes, obtenu: "+pistes.length);
    const g=simSegments();
    if(!g.envoi.some(e=>e.via))
      throw new Error("le via doit être accroché même sur un clic simple sans Maj en analyse retour");
  }finally{
    SIM.ouvert=false; SIM.analyse="impedance";
  }
});

T("crosstalk : découpage d'une polyligne multipoints aux sommets intermédiaires dans simSegments",()=>{
  const c=carte({
    nets:["AGR","VIC","GND"],
    plans:[plan(1, rect(0,0,50,50), [])]
  });
  /* Piste agresseur en L avec 3 sommets (2 segments rectilignes) */
  const pAgr={c:0, n:0, w:0.35, p:[10,20, 20,20, 20,30]};
  c.modele.pistes=[pAgr];
  mdlCharger(c.modele);
  V.net=0;
  V.sel=[{s:{type:"net", net:0}, mev:mdlMevTout()}];
  const g=simSegments();
  if(g.envoi.length!==2)
    throw new Error("la polyligne à 2 segments devait être découpée en 2 tronçons, obtenu: "+g.envoi.length);
  if(Math.abs(g.envoi[0].start[0]-10)>1e-6 || Math.abs(g.envoi[0].end[0]-20)>1e-6 || Math.abs(g.envoi[0].end[1]-20)>1e-6)
    throw new Error("coordonnées tronçon 1 erronées: "+JSON.stringify(g.envoi[0]));
  if(Math.abs(g.envoi[1].start[0]-20)>1e-6 || Math.abs(g.envoi[1].start[1]-20)>1e-6 || Math.abs(g.envoi[1].end[1]-30)>1e-6)
    throw new Error("coordonnées tronçon 2 erronées: "+JSON.stringify(g.envoi[1]));
  if(Math.abs(g.envoi[0].length-10)>1e-4 || Math.abs(g.envoi[1].length-10)>1e-4)
    throw new Error("longueurs erronées: "+g.envoi[0].length+", "+g.envoi[1].length);
});

T("crosstalk : détection des vias de couture et vias de masse issus de padstacks sans percages explicites",()=>{
  const c=carte({
    nets:["AGR","GND"],
    plans:[plan(1, rect(0,0,50,50), [])],
    padstacks:{
      VIA_TH:{pad:0.6, trou:0.3, pads:[{c:"Top", d:0.6},{c:"Bottom", d:0.6}]}
    },
    pads:[
      /* Via GND à côté de la piste à x=15, y=21 (distance 1.0 mm, couloir <= 1.5 mm) */
      {x:15, y:21, ps:"VIA_TH", n:1}
    ]
  });
  const pAgr={c:0, n:0, w:0.35, p:[10,20, 20,20]};
  c.modele.pistes=[pAgr];
  mdlCharger(c.modele);
  V.net=0;
  V.sel=[{s:{type:"net", net:0}, mev:mdlMevTout()}];
  SIM.ouvert=true; SIM.analyse="crosstalk";
  try{
    const saisie=simSaisie();
    const res=SIM_IPC.problemeCrosstalk(saisie);
    if(!res.doc)
      throw new Error("aucun doc crosstalk généré: "+JSON.stringify(res));
    if(!res.doc.vias_masse || res.doc.vias_masse.length!==1)
      throw new Error("via de masse non détecté depuis padstack: "+JSON.stringify(res.doc.vias_masse));
    if(!res.doc.couture || !res.doc.couture.positions || res.doc.couture.positions.length!==1)
      throw new Error("via de couture non détecté depuis padstack: "+JSON.stringify(res.doc.couture));
    if(Math.abs(res.doc.vias_masse[0].x-15)>1e-6 || Math.abs(res.doc.vias_masse[0].y-21)>1e-6)
      throw new Error("coordonnées du via de masse erronées: "+JSON.stringify(res.doc.vias_masse[0]));
  }finally{
    SIM.ouvert=false; SIM.analyse="impedance";
  }
});

T("paire différentielle : la Piste 2 part en voisinage, jamais dans la ligne",()=>{
  /* CE QUE LE DOCUMENT DOIT DIRE. Les deux moitiés d'une paire désignées d'un
     seul geste ne sont PAS une ligne à deux morceaux : mises en cascade telles
     quelles, elles décriraient une ligne qui saute d'un net à l'autre, et le
     couplage ne serait mesuré nulle part — la partenaire n'étant pas là où il
     se lit. `geometry.objects` ne porte donc QU'UN net, et l'autre est en tête
     du voisinage, avec la paire déclarée pour que le serveur la retrouve. */
  const c=carte({
    nets:["DIFF_P","DIFF_N","GND"],
    plans:[plan(1, rect(0,0,50,50), [])]
  });
  c.modele.pistes=[
    {c:0, n:0, w:0.2, p:[10,20, 30,20]},
    {c:0, n:1, w:0.2, p:[10,20.45, 30,20.45]}
  ];
  mdlCharger(c.modele);
  V.net=0;
  SIM.ouvert=true; SIM.analyse="diff";
  try{
    const saisie=simSaisie();
    const r=SIM_IPC.problemeDiff("DIFF_P","DIFF_N",saisie);
    if(r.erreur)throw new Error("aucun document rendu : "+r.erreur);

    const nets=new Set(r.doc.geometry.objects.map(o=>o.net));
    if(nets.size!==1||!nets.has("DIFF_P"))
      throw new Error("la ligne doit ne porter QUE la Piste 1 : "+JSON.stringify([...nets]));
    if(r.doc.net!=="DIFF_P")
      throw new Error("doc.net doit nommer la Piste 1, obtenu : "+r.doc.net);
    if(!r.doc.voisinage.some(o=>o.net==="DIFF_N"))
      throw new Error("la Piste 2 doit être dans le voisinage : "+JSON.stringify(r.doc.voisinage.map(o=>o.net)));
    if(r.doc.voisinage.some(o=>o.net==="DIFF_P"))
      throw new Error("la Piste 1 ne doit pas être aussi dans le voisinage");
    if(JSON.stringify(r.doc.paires)!==JSON.stringify([["DIFF_P","DIFF_N"]]))
      throw new Error("la paire doit être déclarée : "+JSON.stringify(r.doc.paires));

    /* LA PISTE 2 PASSE DEVANT le reste du voisinage : le serveur écrête à
       MAX_VOISINAGE, et la partenaire est précisément celle qui ne doit jamais
       tomber de la liste. */
    if(r.doc.voisinage.length&&r.doc.voisinage[0].net!=="DIFF_N")
      throw new Error("la partenaire doit être en tête du voisinage : "+r.doc.voisinage[0].net);

    /* L'INVERSION DES DEUX RÔLES EST UN AUTRE PROBLÈME, et elle doit le dire. */
    const inv=SIM_IPC.problemeDiff("DIFF_N","DIFF_P",saisie);
    if(inv.erreur)throw new Error("le sens inverse doit marcher aussi : "+inv.erreur);
    if(inv.doc.net!=="DIFF_N")
      throw new Error("doc.net doit suivre la Piste 1 désignée, obtenu : "+inv.doc.net);

    /* LE VISEUR DU PROFIL SE POSE SUR LE CUIVRE, DANS LE SENS DU PARCOURS :
       à t = 0 le début du tronçon envoyé, à t = 1 sa fin — c'est l'abscisse
       du document qui le commande, et une plage remontée à l'envers poserait
       le viseur à l'autre bout de la piste. */
    const k=simKUnite();
    for(const pb of [r,inv])
      pb.objets.forEach(function(o,i){
        const g=pb.doc.geometry.objects[i];
        for(const [t,bout] of [[0,g.start],[1,g.end]]){
          const p=SIM_IPC.zPoint(o,t);
          if(!p||Math.hypot(p[0]*k-bout[0],p[1]*k-bout[1])>1e-6)
            throw new Error("zPoint("+t+") hors du bout envoyé : "+
                            JSON.stringify(p)+" / "+JSON.stringify(bout));
        }
      });
  }finally{
    SIM.ouvert=false; SIM.analyse="impedance";
  }
});

T("paire différentielle : deux fois le même net, ou un net inconnu, est refusé et dit pourquoi",()=>{
  /* UN REFUS QUI NE DIT PAS QUOI FAIRE fait rouvrir le fichier pour rien. Les
     deux cas sont des erreurs de DÉSIGNATION, pas de dessin, et c'est la seule
     chose que le message a besoin de dire. */
  const c=carte({
    nets:["DIFF_P","DIFF_N","GND"],
    plans:[plan(1, rect(0,0,50,50), [])]
  });
  c.modele.pistes=[
    {c:0, n:0, w:0.2, p:[10,20, 30,20]},
    {c:0, n:1, w:0.2, p:[10,20.45, 30,20.45]}
  ];
  mdlCharger(c.modele);
  V.net=0; V.sel=[];
  SIM.ouvert=true; SIM.analyse="diff";
  try{
    const saisie=simSaisie();

    const memeNet=SIM_IPC.problemeDiff("DIFF_P","DIFF_P",saisie);
    if(!memeNet.erreur||memeNet.erreur.indexOf("même net")<0)
      throw new Error("deux fois le même net doit être refusé : "+JSON.stringify(memeNet.erreur||memeNet.doc&&"doc rendu"));
    if(!memeNet.conseil)
      throw new Error("le refus doit dire quoi faire");

    const inconnu=SIM_IPC.problemeDiff("PAS_LA","DIFF_N",saisie);
    if(!inconnu.erreur||inconnu.erreur.indexOf("Piste 1")<0)
      throw new Error("un net inconnu en Piste 1 doit être nommé comme tel : "+JSON.stringify(inconnu));

    const inconnu2=SIM_IPC.problemeDiff("DIFF_P","PAS_LA",saisie);
    if(!inconnu2.erreur||inconnu2.erreur.indexOf("Piste 2")<0)
      throw new Error("un net inconnu en Piste 2 doit être nommé comme tel : "+JSON.stringify(inconnu2));
  }finally{
    SIM.ouvert=false; SIM.analyse="impedance";
  }
});

T("crosstalk : le repli des réglages avancés ne cache jamais un réglage modifié",()=>{
  /* LE REPLI FAIT DE LA PLACE, IL NE FAIT PAS DISPARAÎTRE UNE HYPOTHÈSE :
     un réglage posé à la main puis replié piloterait le chiffre sans être
     lisible nulle part. */
  const memeSaisie=Object.assign({},SIM_XT.saisie);
  const memeAvance=SIM_XT.avance;
  try{
    SIM_XT.avance=false;
    Object.assign(SIM_XT.saisie,SIM_XT_AVANCE_DEFAUTS);
    if(simXtAvanceEcarts().length!==0)
      throw new Error("aucun écart attendu au défaut : "+simXtAvanceEcarts().join(", "));
    if(simXtAvanceOuvert())
      throw new Error("au défaut et non demandé, le groupe doit être replié");
    if(simXtAvanceBouton().indexOf("modifié")>=0)
      throw new Error("le bouton ne doit pas annoncer de modification");
    SIM_XT.saisie.distance=0.8;
    const e=simXtAvanceEcarts();
    if(e.length!==1||e[0].indexOf("distance")<0)
      throw new Error("la distance de présélection doit être signalée : "+e.join(", "));
    if(!simXtAvanceOuvert())
      throw new Error("un réglage modifié doit rouvrir le groupe, même replié");
    if(simXtAvanceBouton().indexOf("1 modifié")<0)
      throw new Error("le bouton doit compter les écarts : "+simXtAvanceBouton());
    /* LE FRONT ET LE SEUIL SONT EN FAÇADE : ils ne rouvrent rien. */
    SIM_XT.saisie.distance=0;
    SIM_XT.saisie.seuil=-25; SIM_XT.saisie.tr=2e-9;
    if(simXtAvanceEcarts().length!==0||simXtAvanceOuvert())
      throw new Error("le front et le seuil sont en façade");
    SIM_XT.saisie.seuil=-40; SIM_XT.saisie.tr=0;
    SIM_XT.saisie.adjacentes=false;
    const c=simXtAvanceEcarts();
    if(c.length!==1||c[0].indexOf("adjacentes")<0)
      throw new Error("une case décochée doit compter : "+c.join(", "));
    SIM_XT.saisie.risque=30;
    if(simXtAvanceBouton().indexOf("2 modifiés")<0)
      throw new Error("le pluriel doit être accordé : "+simXtAvanceBouton());
    Object.assign(SIM_XT.saisie,SIM_XT_AVANCE_DEFAUTS);
    if(simXtAvanceEcarts().length!==0||simXtAvanceOuvert())
      throw new Error("retour au défaut : le groupe doit se replier à nouveau");
    SIM_XT.avance=true;
    if(!simXtAvanceOuvert())throw new Error("déplier à la main doit marcher");
  }finally{
    Object.assign(SIM_XT.saisie,memeSaisie);
    SIM_XT.avance=memeAvance;
  }
});

T("crosstalk : les rangées expertes sont bien dans le groupe repliable, et les autres dehors",()=>{
  /* EN FAÇADE : le front de la piste, le seuil de confirmation, les seuils
     DRC et le t_r global de toute la carte. REPLIÉE : la présélection et la
     zone à risque, qui ont un défaut qui marche. */
  const h=simCorpsCrosstalk();
  const i=h.indexOf('id="simXtAvance"');
  if(i<0)throw new Error("le groupe des avancés est absent du panneau");
  const facade=h.slice(0,i), replie=h.slice(i);
  for(const id of ["simXtTr","simXtSeuil","simXtOrange","simXtRouge"])
    if(facade.indexOf('"'+id+'"')<0)
      throw new Error(id+" doit rester en façade");
  for(const id of ["simXtDist","simXtLong","simXtAdj","simXtRisque"])
    if(replie.indexOf('"'+id+'"')<0)
      throw new Error(id+" doit être dans le groupe repliable");
  /* LES BOUTONS RESTENT DEHORS, après la fermeture du groupe. */
  const fin=h.indexOf("</div>",h.indexOf('id="simXtRisque"'));
  if(h.indexOf('id="simXtGo"')<fin||h.indexOf('id="simXtCarteGo"')<fin)
    throw new Error("les commandes doivent venir après le groupe replié");
});

T("crosstalk : le niveau 2 n'écrit ni volts ni budget, et désigne une plage",()=>{
  /* LE NIVEAU 2 EST NORMALISÉ : tout se lit en % de l'agresseur et en dB.
     Plus aucune tension, plus de budget ; un statut vert / orange / rouge. */
  const axe=[], vic=[], loin=[];
  for(let x=0;x<=40;x++){
    axe.push(x);
    vic.push(x>=12&&x<=22?0.05:0.005);
    loin.push(0.0006);
  }
  const ligne=(net,v,conf)=>({agresseur:"CLK", victime:net, sens:"next",
    confirmee:conf, valeurs:v, max:Math.max(...v), max_db:-26,
    resolution:1, localise:true});
  const R={principal:"CLK", longueur:40, carte:"banc", t_r:1e-9,
    source_tr:"déduit de la classe « Rapide »", classe:"Rapide",
    couples:[
      {agresseur:"CLK", victime:"VIC", rang:1, confirmee:true, k_total:0.2,
       kb_max:0.1, next:0.05, next_db:-26, fext:0.004, fext_db:-48,
       td_ps:250, sature:false, longement:40, distance:0.1,
       resolution_next:1, cote:"gauche", nom_couche:"Top"},
      {agresseur:"CLK", victime:"LOIN", rang:2, confirmee:false,
       k_total:0.002, kb_max:0.001, next:0.0006, next_db:-64.4, fext:0.0001,
       fext_db:-80, td_ps:250, sature:false, longement:40, distance:1.05,
       resolution_next:1, cote:"droite", nom_couche:"Top",
       raison:"NEXT et FEXT sous le seuil de confirmation de -40.0 dB."}],
    carte_chaleur:{axe:axe, lignes:[ligne("VIC",vic,true),
                                    ligne("LOIN",loin,false)],
                   max:0.05, zones:[], espacements:{}},
    risques:[], actions:[], graves:[], avertissements:[],
    etape0:{candidats:[]}, reglages:{seuil_db:-40}};
  const memeRes=SIM_XT.res;
  try{
    SIM_XT.res=R;
    if(simXtGeoOu(R,"VIC")!=="de 12,0 à 22,0 mm")
      throw new Error("la section serrée doit se dire en plage : "+
                      simXtGeoOu(R,"VIC"));
    if(simXtGeoOu(R,"LOIN")!=="de 0,0 à 40,0 mm, uniforme")
      throw new Error("un profil plat n'a pas de point chaud : "+
                      simXtGeoOu(R,"LOIN"));
    const tension=/\d\s*(mV|µV)\b|\d,\d+\s*V\b/;
    const vues={fiche:simXtResume(R), tableau:simXtTableauCouples(R),
                carte:simXtCarte(R), rapport:simXtRapportTexte(R)};
    for(const k in vues){
      const m=vues[k].match(tension);
      if(m)throw new Error("le niveau 2 écrit une tension dans la "+k+
                           " : « "+m[0]+" »");
      if(/budget/i.test(vues[k]))
        throw new Error("le niveau 2 juge contre un budget dans la "+k);
    }
    /* LE STATUT : 5 % est ORANGE aux seuils par défaut. */
    if(vues.fiche.indexOf("STATUT ORANGE")<0)
      throw new Error("la fiche doit porter le statut : "+vues.fiche);
    if(vues.tableau.indexOf("simXtSt-orange")<0||
       vues.tableau.indexOf("k<sub>total</sub>")<0)
      throw new Error("le tableau doit porter k_total et le statut");
    if(vues.rapport.indexOf("NIVEAU 2")<0||vues.rapport.indexOf("1 ns")<0)
      throw new Error("le rapport doit dire le niveau 2 et son front");
    /* UNE VOISINE NON CALCULÉE NE DISPARAÎT PAS : elle est nommée. */
    R.couples.push({agresseur:"CLK", victime:"PRES", rang:3,
      confirmee:false, non_calcule:true, mesure_partielle:true, kb_max:0,
      next:0, fext:0, longement:18, distance:0.21, cote:"gauche"});
    const fiche=simXtResume(R), rap=simXtRapportTexte(R);
    if(fiche.indexOf("PRES")<0||fiche.indexOf("NON CALCULÉE")<0)
      throw new Error("la fiche doit nommer la voisine non calculée");
    if(rap.indexOf("PRES : NON CALCULÉ")<0)
      throw new Error("le rapport doit nommer la voisine non calculée");
    /* ET ELLE N'EST PAS VERTE : ni seule, ni dans le statut d'ensemble — sans cacher l'orange. */
    if(fiche.indexOf("STATUT ORANGE")<0)
      throw new Error("la voisine non calculée cache le statut orange");
    const seule=Object.assign({},R,{couples:R.couples.slice(-1)}), fs=simXtResume(seule);
    if(simXtStatuts(seule.couples[0]).paire!=="non_calcule"||
       fs.indexOf("STATUT NON CALCULÉ")<0||fs.indexOf("simXtN-vert")>=0)
      throw new Error("une voisine non calculée se lit encore vert : "+fs);
    /* PLUS DE MODES : une seule analyse, géométrique, normalisée. */
    const corps=simCorpsCrosstalk();
    if(corps.indexOf("Analyse électrique")>=0||corps.indexOf("simXtModeSimple")>=0)
      throw new Error("l'analyse électrique a disparu");
  }finally{
    SIM_XT.res=memeRes;
  }
});




T("crosstalk : un conducteur routé en VERSEMENT de cuivre longe comme une piste",()=>{
  /* CE QUI ÉTAIT FAUX, ET QUI NE SE VOYAIT PAS. Certains exporteurs rendent
     une piste en `<Contour><Polygon>` et non en `<Line>` : le modèle la range
     alors en `plans`. `simVoisinageIpc` ne parcourait que `pistes` et `arcs`,
     si bien qu'une victime ainsi dessinée était PUREMENT INVISIBLE au
     crosstalk — l'analyse rendait « aucune victime retenue » sur une carte où
     la victime est à un demi-millimètre. Sur Design1.xml, c'était le cas de
     `victim3`, et la configuration « plan + piste de garde » ne rendait
     simplement rien. */
  const bande=(x1,y1,x2,y2)=>[x1,y1, x2,y1, x2,y2, x1,y2];

  /* La victime : un versement long et étroit, à 0,65 mm de l'axe de la piste
     sélectionnée — donc 0,25 mm de cuivre à cuivre. */
  carte({nets:["N$1","GND","VIC"],
         plans:[{c:0, n:2, g:[{o:bande(X1,Y+0.45,X2,Y+0.85), t:[]}]}]});
  V.net=0;
  let g=simSegments();
  let refus=[];
  let v=simVoisinageIpc(g.envoi,g.objets,false,refus);
  if(v.length!==1)
    throw new Error(v.length+" tronçon(s) de voisinage au lieu de 1 : un "+
                    "versement routé doit longer comme une piste");
  if(v[0].net!=="VIC")throw new Error("net « "+v[0].net+" »");
  if(Math.abs(v[0].width-0.4)>1e-6)
    throw new Error("largeur rendue "+v[0].width+" au lieu de 0.4");
  /* L'AXE EST AU MILIEU DE LA BANDE, pas sur un de ses bords : c'est lui qui
     fixe l'écart, donc le couplage. */
  if(Math.abs(v[0].start[1]-(Y+0.65))>1e-6||
     Math.abs(v[0].end[1]-(Y+0.65))>1e-6)
    throw new Error("axe en y = "+v[0].start[1]+" au lieu de "+(Y+0.65));
  if(Math.abs(Math.abs(v[0].end[0]-v[0].start[0])-(X2-X1))>1e-6)
    throw new Error("longueur "+Math.abs(v[0].end[0]-v[0].start[0]));
  if(refus.length)
    throw new Error("une bande reconnue ne doit pas être signalée comme refus");

  /* UNE FLAQUE N'EST PAS UNE PISTE, et son refus n'est pas une nouvelle : on
     ne l'envoie pas, et on n'en parle pas. Signaler chaque versement d'une
     carte arrosée noierait les refus qui, eux, comptent. */
  carte({nets:["N$1","GND","VIC"],
         plans:[{c:0, n:2, g:[{o:bande(25,25,35,35), t:[]}]}]});
  V.net=0;
  g=simSegments(); refus=[];
  v=simVoisinageIpc(g.envoi,g.objets,false,refus);
  if(v.length)throw new Error("une flaque de 10 × 10 mm n'est pas un conducteur");
  if(refus.length)throw new Error("une flaque refusée n'a pas à être signalée");

  /* DU CUIVRE ÉTROIT QU'ON N'A PAS SU DÉCRIRE SE DIT. Un coude ne se ramène
     pas à une bande droite sans inventer son tracé : on le refuse — mais le
     taire rendrait « aucune victime » exactement comme avant le correctif. */
  carte({nets:["N$1","GND","VIC"],
         plans:[{c:0, n:2, g:[{o:[20,Y+0.45, 21.5,Y+0.45, 21.5,Y+1.95,
                                  21.1,Y+1.95, 21.1,Y+0.85, 20,Y+0.85],
                               t:[]}]}]});
  V.net=0;
  g=simSegments(); refus=[];
  v=simVoisinageIpc(g.envoi,g.objets,false,refus);
  if(v.length)throw new Error("un coude ne doit pas partir comme bande droite");
  if(refus.length!==1||refus[0].net!=="VIC")
    throw new Error("le cuivre étroit refusé doit être signalé : "+
                    JSON.stringify(refus));

  /* Les deux bornes de la reconnaissance, prises à part. */
  if(simRegionEnBande(bande(0,0,20,0.4))===null)
    throw new Error("un rectangle long et mince EST une bande");
  if(simRegionEnBande(bande(0,0,2,1.6))!==null)
    throw new Error("un rectangle trapu n'est pas une bande");
});

T("une couche de signal qui porte deux îlots de masse n'est pas un plan",()=>{
  /* CE QUI ÉTAIT FAUX. `ltAutoRole` lisait le net du plus grand versement de
     la couche SANS regarder combien il en couvrait : quelques thermals GND
     suffisaient à faire passer une couche de signal pour une masse. Sur
     Design1.xml, Conductor-1 — la couche des pistes analysées, 6,8 % de cuivre
     plein — partait au serveur en `role:"plane"`. Une couche de signal
     annoncée comme plan de référence fausse la recherche du plan le plus
     proche, donc la hauteur, donc [C] et [L]. */
  const bande=(x1,y1,x2,y2)=>[x1,y1, x2,y1, x2,y2, x1,y2];
  carte({nets:["N$1","GND"],
         plans:[{c:0, n:1, g:[{o:bande(2,2,8,8), t:[]}]},
                {c:0, n:1, g:[{o:bande(52,2,58,8), t:[]}]}]});
  ltPreparer();
  const c0=LT.cu[0];
  if(c0.plan)
    throw new Error("3 % de cuivre de masse ne font pas un plan de référence");
  if(ltAutoRole(c0)!=="signal")
    throw new Error("rôle « "+ltAutoRole(c0)+" » au lieu de « signal »");
  const st=simStackupIpc().layers.find(l=>l.name===c0.nom);
  if(st.role!=="signal")
    throw new Error("l'empilage envoyé annonce « "+st.role+" » pour la couche "+
                    "des pistes");

  /* LE SEUIL JOUE DANS L'AUTRE SENS AUSSI : arrosée, la même couche EST un
     plan, et son net dit lequel. Sans quoi on aurait remplacé un faux par un
     autre. */
  carte({nets:["N$1","GND"], plans:[{c:0, n:1, g:[{o:bande(2,2,58,38), t:[]}]}]});
  ltPreparer();
  if(!LT.cu[0].plan||ltAutoRole(LT.cu[0])!=="gnd")
    throw new Error("une couche arrosée de masse reste un plan de masse");
});

// ---------------------------------------------------------------------------
// PDN : la cavité du rail, lue sur la carte (révision PI)
// ---------------------------------------------------------------------------
/* UNE CARTE QUATRE COUCHES QUI DÉPARTAGE LES DEUX PAIRES POSSIBLES.
     Top  (signal)
     PP1  0,1 mm
     In1  masse pleine
     Core 1,2 mm
     In2  +3V3 PARTIEL, rect (10,5)-(50,35) : 40 × 30 mm
     PP2  0,2 mm, εr 3,8, tan δ 0,01
     Bot  masse pleine
   Le +3V3 a deux masses en regard : In1 à 1,2 mm, Bottom à 0,2 mm. La cavité
   est la plus rapprochée, In2 ↔ Bottom. L'ancien adaptateur prenait le
   PREMIER diélectrique de l'empilage (PP1, 100 µm) et toute la carte. */
function cartePdn4c(opts){
  opts = opts || {};
  const pins = (a, b) => [{num:"1", n:a}, {num:"2", n:b}];
  const composants = opts.composants || [
    {ref:"C1", pkg:"0402", c:0, x:20, y:15, m:0, val:"100nF", type:"", part:"GCM155R71C104KA55", pins:pins(0, 1)},
    {ref:"C2", pkg:"0805", c:3, x:30, y:20, m:1, val:"10uF", type:"", part:"", pins:pins(0, 1)},
    // Un connecteur relié au rail et à la masse n'est pas un condensateur.
    {ref:"CN1", pkg:"HDR-2", c:0, x:5, y:5, m:0, val:"", type:"", part:"", pins:pins(0, 1)},
    // Le circuit alimenté : huit broches, point observé attendu.
    {ref:"U1", pkg:"SOIC-8", c:0, x:40, y:25, m:0, val:"MCU", type:"", part:"",
     pins:[{num:"1",n:0},{num:"2",n:2},{num:"3",n:2},{num:"4",n:1},
           {num:"5",n:2},{num:"6",n:2},{num:"7",n:2},{num:"8",n:0}]}
  ];
  return carte({
    nets:["+3V3","GND","SIG"],
    piste:{c:0, n:2},
    empilage:[
      {nom:"Top",    seq:1, ep:0.035, type:"CONDUCTOR"},
      {nom:"PP1",    seq:2, ep:0.1,   type:"DIELECTRIC", dk:"4.0", df:"0.02"},
      {nom:"In1",    seq:3, ep:0.035, type:"PLANE"},
      {nom:"Core",   seq:4, ep:1.2,   type:"DIELECTRIC", dk:"4.5", df:"0.02"},
      {nom:"In2",    seq:5, ep:0.035, type:"PLANE"},
      {nom:"PP2",    seq:6, ep:0.2,   type:"DIELECTRIC", dk:"3.8", df:"0.01"},
      {nom:"Bottom", seq:7, ep:0.035, type:"PLANE"}
    ],
    couches:["Top","In1","In2","Bottom"],
    plans: opts.plans || [
      {c:1, n:1, g:[{o:CONTOUR, t:[]}]},
      {c:2, n:0, g:[{o:rect(10,5,50,35), t:[]}]},
      {c:3, n:1, g:[{o:CONTOUR, t:[]}]}
    ],
    composants: composants
  });
}

T("PDN (A1/A2) : la cavité est la paire rail ↔ masse la plus rapprochée, avec SON diélectrique", function(){
  cartePdn4c();
  const cav = SIM_IPC.pdnCavitePlans("+3V3");
  if(!cav.trouve) throw new Error("une cavité In2 ↔ Bottom était attendue : " + cav.raison);
  if(Math.abs(cav.epaisseurUm - 200) > 0.5)
    throw new Error("épaisseur attendue 200 µm (PP2, entre In2 et Bottom), obtenue " + cav.epaisseurUm);
  if(Math.abs(cav.er - 3.8) > 1e-6) throw new Error("εr attendu 3,8, obtenu " + cav.er);
  if(Math.abs(cav.tanD - 0.01) > 1e-6) throw new Error("tan δ attendu 0,01, obtenu " + cav.tanD);
  // B5 : la surface est celle du cuivre en regard, pas celle de la carte.
  if(Math.abs(cav.surfaceCm2 - 12) > 0.01) throw new Error("surface attendue 12 cm², obtenue " + cav.surfaceCm2);
  if(Math.abs(cav.dimXmm - 40) > 1e-6 || Math.abs(cav.dimYmm - 30) > 1e-6)
    throw new Error("emprise attendue 40 × 30, obtenue " + cav.dimXmm + " × " + cav.dimYmm);
  if(cav.x0Mm !== 10 || cav.y0Mm !== 5) throw new Error("origine attendue (10, 5), obtenue (" + cav.x0Mm + ", " + cav.y0Mm + ")");
  if(!/In2/.test(cav.raison) || !/Bottom/.test(cav.raison)) throw new Error("la note doit nommer la paire : " + cav.raison);
});

T("PDN (A1) : sans plan du rail, pas de cavité — et le préréglage ne la force plus", function(){
  // La carte deux couches par défaut : aucun versement +3V3.
  carte({nets:["+3V3","GND"], piste:{c:0, n:0},
         plans:[{c:1, n:1, g:[{o:CONTOUR, t:[]}]}],
         composants:[{ref:"C1", pkg:"0402", c:0, x:20, y:15, m:0, val:"100nF", type:"", part:"",
                      pins:[{num:"1", n:0}, {num:"2", n:1}]}]});
  const cav = SIM_IPC.pdnCavitePlans("+3V3");
  if(cav.trouve !== false) throw new Error("pas de versement +3V3 : trouve doit valoir false");
  if(!/\+3V3/.test(cav.raison)) throw new Error("la raison doit nommer le rail : " + cav.raison);
  // Le repli garde une taille exploitable si l'on recoche le plan à la main.
  if(!(cav.dimXmm > 0 && cav.dimYmm > 0)) throw new Error("le repli doit garder une taille");

  const memo = {planActif: SIM_PDN.planActif, note: SIM_PDN.caviteNote, t: SIM_PDN.caviteTrouvee};
  SIM_PDN.planActif = true;
  simPDNAppliquerCavite(cav);
  if(SIM_PDN.planActif !== false) throw new Error("sans cavité, le plan doit être décoché");
  if(SIM_PDN.caviteTrouvee !== false || !SIM_PDN.caviteNote) throw new Error("la raison doit être gardée pour le panneau");
  // Et le panneau la montre.
  SIM_PDN.condensateurs = [{id:1, ref:"C1", val:"100nF", pkg:"0402", cap:100e-9, esr:0.03, esl:0.45e-9, lMount:0.5e-9, actif:true}];
  simCalculerPDN();
  if(SIM_PDN.result.multiport) throw new Error("sans cavité, le solveur doit rester localisé");
  const html = simRendrePDN();
  if(!/simPDNCaviteNote/.test(html) || !/simAlerte/.test(html)) throw new Error("le panneau doit afficher la raison en alerte");
  SIM_PDN.planActif = memo.planActif; SIM_PDN.caviteNote = memo.note; SIM_PDN.caviteTrouvee = memo.t;
});

T("PDN (A3) : un connecteur ou un circuit intégré n'entre pas dans la liste de découplage", function(){
  cartePdn4c();
  const caps = SIM_IPC.pdnCondensateurs("+3V3").map(c => c.ref).sort();
  if(caps.join(",") !== "C1,C2") throw new Error("C1 et C2 attendus seuls, obtenu " + caps.join(","));
  // Le filtre lui-même, sur les cas qui trompaient l'ancien `/^[cC]/`.
  const cas = [
    [{ref:"C12"}, true], [{ref:"C_3"}, true], [{ref:"CN1"}, false], [{ref:"CONN2"}, false],
    [{ref:"CR1"}, false], [{ref:"U1", val:"100nF"}, false], [{ref:"X1", type:"capacitor"}, true],
    [{ref:"C5", nbBroches:8}, false], [{ref:"E1", val:"4.7uF"}, true], [{ref:"R1", val:"10k"}, false],
    [{ref:"C9", type:"RESISTOR"}, false]
  ];
  for(const [o, attendu] of cas)
    if(simPDNEstCondensateur(o) !== attendu)
      throw new Error(JSON.stringify(o) + " : attendu " + attendu);
});

T("PDN (A4) : les modes de cavité ne sont plus bornés à m, n ≤ 4", function(){
  /* 400 × 300 mm, εr 4,3 : TM50 résonne vers 903 MHz. L'ancienne borne le
     traitait en inductance pure et son pic disparaissait. */
  const modes = simPDNCalculerModesCavite(400, 300, 100, 4.3, 0.02, 1e9);
  const tm50 = modes.find(m => m.m === 5 && m.n === 0);
  if(!tm50) throw new Error("TM50 manquant");
  if(Math.abs(tm50.f - 903e6) > 5e6) throw new Error("TM50 attendu ≈ 903 MHz, obtenu " + tm50.f);
  // Tous les modes sous la fréquence limite, ni plus ni moins.
  const v = 2.99792458e8 / Math.sqrt(4.3), fLim = 2.5e9;
  let n = 0;
  for(let m = 0; m < 80; m++) for(let k = 0; k < 80; k++){
    if(!m && !k) continue;
    if((v / 2) * Math.hypot(m / 0.4, k / 0.3) <= fLim) n++;
  }
  if(modes.length !== n) throw new Error(n + " modes attendus sous 2,5 GHz, obtenu " + modes.length);
  // Les étiquettes restent lisibles au-delà de 9.
  const grand = simPDNCalculerModesCavite(2000, 50, 100, 4.3, 0.02, 1e9).find(m => m.m === 11 && m.n === 0);
  if(!grand || grand.modeStr !== "TM11,0") throw new Error("TM(11,0) doit s'écrire « TM11,0 »");
});

T("PDN (B6/B7) : point observé sur le circuit alimenté, montage selon la profondeur de la cavité", function(){
  cartePdn4c();
  const po = SIM_IPC.pdnPointObserve("+3V3");
  if(!po || po.ref !== "U1") throw new Error("U1 attendu comme point observé, obtenu " + JSON.stringify(po));
  // Repère de la cavité : (40, 25) absolu, origine (10, 5).
  if(Math.abs(po.x - 30) > 1e-6 || Math.abs(po.y - 20) > 1e-6)
    throw new Error("U1 attendu en (30, 20) dans la cavité, obtenu (" + po.x + ", " + po.y + ")");

  const caps = SIM_IPC.pdnCondensateurs("+3V3");
  const c1 = caps.find(c => c.ref === "C1"), c2 = caps.find(c => c.ref === "C2");
  if(Math.abs(c1.x - 10) > 1e-6 || Math.abs(c1.y - 10) > 1e-6) throw new Error("C1 attendu en (10, 10) dans la cavité");
  /* C1 dessus : la paire de vias descend de Top jusqu'à In2, 1,37 mm.
     C2 dessous : sa face EST le plan inférieur de la cavité (Bottom) — la
     paire de vias ne traverse rien avant d'y entrer, h = 0. */
  const l1 = 0.50e-9 + 0.76e-9 * (0.035 + 0.1 + 0.035 + 1.2 - 0.2);
  const l2 = 1.00e-9 + 0.76e-9 * (0 - 0.2);
  if(Math.abs(c1.lMount - l1) > 1e-13) throw new Error("L_mount C1 attendue " + l1 + ", obtenue " + c1.lMount);
  if(Math.abs(c2.lMount - l2) > 1e-13) throw new Error("L_mount C2 attendue " + l2 + ", obtenue " + c2.lMount);
  if(!(c1.lMount > c2.lMount)) throw new Error("un condensateur loin de la cavité doit voir plus d'inductance");
});

T("PDN : le modèle du catalogue (« lib/simulation/X.sub ») trouve la base Murata", function(){
  const p = simPDNParasitesCapa({spice:"lib/simulation/GCM155R71C104KA55.sub", mpn:"GCM155R71C104KA55D", val:"100nF"});
  if(p.prov !== "spice") throw new Error("prov « spice » attendue, obtenue " + p.prov);
  if(Math.abs(p.esr - 0.0195) > 1e-6) throw new Error("ESR Murata attendue 0.0195, obtenue " + p.esr);  // ESL = somme des selfs de l'échelle .sub, ESR = Re Z à f0 (avant : L02/R03 du seul premier étage)
});

T("PDN (B8) : la visionneuse trouve la base Murata par `part`, et chiffre comme l'éditeur", function(){
  cartePdn4c();
  if(!SIM_PARASITES_MURATA_DEFAUT || !SIM_PARASITES_MURATA_DEFAUT.GCM155R71C104KA55)
    throw new Error("la copie embarquée de la base Murata doit vivre dans commun/");
  const caps = SIM_IPC.pdnCondensateurs("+3V3");
  const c1 = caps.find(c => c.ref === "C1"), c2 = caps.find(c => c.ref === "C2");
  if(c1.prov !== "spice") throw new Error("C1 porte un MPN Murata dans `part` : prov « spice » attendue, obtenue " + c1.prov);
  // ESL = somme des selfs de l'échelle .sub, ESR = Re Z à f0 (avant : L02/R03 du seul premier étage)
  if(Math.abs(c1.esr - 0.0195) > 1e-6 || Math.abs(c1.esl - 0.386e-9) > 1e-15)
    throw new Error("ESR/ESL Murata attendues pour C1");
  // Sans MPN : les valeurs typiques partagées (0805, 10 µF).
  const d = simPDNParasitesDefaut("0805", 10e-6, "");
  if(d.esr !== 0.008) throw new Error("un 10 µF est dans la tranche 10 µF (8 mΩ), pas 1 µF : " + d.esr);
  if(c2.esl !== d.esl || c2.esr !== d.esr)
    throw new Error("C2 doit prendre les valeurs typiques partagées : ESL " + c2.esl + " / " + d.esl);
});

T("PDN (B5) : la capacité du plan suit la surface en regard, pas la boîte", function(){
  const memo = JSON.parse(JSON.stringify({a:SIM_PDN.planDimXmm, b:SIM_PDN.planDimYmm, s:SIM_PDN.planSurfaceCm2,
                                          p:SIM_PDN.planActif, m:SIM_PDN.caviteModesActif, d:SIM_PDN.planEpaisseurUm, e:SIM_PDN.planEr}));
  const memoCaps = SIM_PDN.condensateurs;
  SIM_PDN.planActif = true; SIM_PDN.caviteModesActif = false;
  SIM_PDN.planDimXmm = 100; SIM_PDN.planDimYmm = 80; SIM_PDN.planEpaisseurUm = 100; SIM_PDN.planEr = 4.3;
  SIM_PDN.condensateurs = [];
  SIM_PDN.planSurfaceCm2 = null; simCalculerPDN();
  const plein = SIM_PDN.result.cPlaneTotalPf;
  SIM_PDN.planSurfaceCm2 = 40; simCalculerPDN();
  const moitie = SIM_PDN.result.cPlaneTotalPf;
  if(Math.abs(moitie / plein - 0.5) > 1e-9) throw new Error("40 cm² sur 80 : la capacité doit être divisée par deux");
  SIM_PDN.planSurfaceCm2 = 500; simCalculerPDN();
  if(Math.abs(SIM_PDN.result.cPlaneTotalPf - plein) > 1e-9) throw new Error("une surface plus grande que la boîte est bornée par la boîte");
  SIM_PDN.planDimXmm = memo.a; SIM_PDN.planDimYmm = memo.b; SIM_PDN.planSurfaceCm2 = memo.s;
  SIM_PDN.planActif = memo.p; SIM_PDN.caviteModesActif = memo.m; SIM_PDN.planEpaisseurUm = memo.d; SIM_PDN.planEr = memo.e;
  SIM_PDN.condensateurs = memoCaps;
});

T("PDN piste (visionneuse) : longueur et inductance par le cuivre du rail, depuis la charge", function(){
  /* Deux couches : masse pleine dessous (0,2 mm de cœur), rail « +2V8 » en
     pistes sur le dessus. U1 en (10, 20), C0 au bout d'un L de 30 + 15 mm.
     Les pastilles sont posées à la main sur le net : ce banc n'a pas de
     padstacks, et c'est le chemin qu'il éprouve, pas le placement. */
  carte({nets:["+2V8","GND"], piste:{c:0, n:0, w:0.5, p:[10,20, 40,20]},
         pistes:[{c:0, n:0, w:0.5, p:[10,20, 40,20, 40,5]}],
         plans:[{c:1, n:1, g:[{o:CONTOUR, t:[]}]}],
         composants:[
           {ref:"U1", pkg:"SOIC-8", c:0, x:10, y:20, m:0, val:"MCU", type:"", part:"",
            pins:[{num:"1",n:0},{num:"2",n:1},{num:"3",n:1},{num:"4",n:1},{num:"5",n:1},{num:"6",n:1},{num:"7",n:1},{num:"8",n:0}]},
           {ref:"C0", pkg:"0603", c:0, x:40, y:5, m:0, val:"1uF", type:"", part:"", pins:[{num:"1",n:0},{num:"2",n:1}]}
         ]});
  const net = V.parNet.find(o => o.nom === "+2V8");
  net.pads.push({x:10, y:20, d:0.6, hote:{ref:"U1"}}, {x:40, y:5, d:0.6, hote:{ref:"C0"}});
  const caps = SIM_IPC.pdnCondensateurs("+2V8");
  const c0 = caps.find(c => c.ref === "C0");
  if(!c0) throw new Error("C0 attendu");
  if(c0.pisteSource !== "piste" || Math.abs(c0.longueurPisteMm - 45) > 0.01)
    throw new Error("45 mm de cuivre attendus, obtenu " + c0.longueurPisteMm + " (" + c0.pisteSource + ")");
  const lp = simPDNInductanceLineique(0.5, 0.2);
  if(Math.abs(c0.lPiste - 45 * lp) > 1e-13)
    throw new Error("L attendue " + (45 * lp * 1e9).toFixed(2) + " nH (retour à 0,2 mm), obtenue " + (c0.lPiste * 1e9).toFixed(2));

  // Le point observé, lui, est rendu dans le repère affiché (celui du fichier).
  const po = SIM_IPC.pdnPointObserve("+2V8");
  if(!po || po.ref !== "U1" || po.xCarte !== 10 || po.yCarte !== 20)
    throw new Error("U1 attendu en (10, 20) dans le repère du fichier, obtenu " + JSON.stringify(po));
});

T("PDN hauteurs de retour : couche par couche, jusqu'au plan de masse le plus proche", function(){
  const r = simPDNHauteursRetour({
    epCu:[0.035,0.035,0.035,0.035],
    gaps:[{t:0.1},{t:1.2},{t:0.2}],
    zones:[{rang:1, net:"GND", aireMm2:5000}]
  });
  const att = [0.1, 1.3, 1.2, 1.4];     // In1 est la seule masse ; elle-même regarde la plus proche… qui n'existe pas
  if(Math.abs(r.h[0] - 0.1) > 1e-9 || Math.abs(r.h[2] - 1.2) > 1e-9 || Math.abs(r.h[3] - 1.4) > 1e-9)
    throw new Error("hauteurs attendues " + att + ", obtenues " + r.h);
  if(!r.supposee[1] || r.supposee[0]) throw new Error("seule la couche de masse elle-même n'a pas d'autre masse en regard");
});

T("Assistant ΔI (visionneuse) : les préréglages partent de la charge détectée", function(){
  cartePdn4c();
  const memo = {e: SIM_PDN.evenements, c: SIM_PDN.chargeInfo, r: SIM_PDN.rail};
  try{
    SIM_PDN.evenements = null; SIM_PDN.chargeInfo = null;
    simAppliquerPrereglagesClassesNets();
    if(SIM_PDN.rail !== "+3V3") throw new Error("rail +3V3 attendu, obtenu " + SIM_PDN.rail);
    const evs = SIM_PDN.evenements || [];
    if(evs.length !== 3 || !/U1/.test(evs[0].nom)) throw new Error("trois événements partant de U1 attendus, obtenu " + JSON.stringify(evs.map(e => e.nom)));
    if(!evs[0].iSuppose) throw new Error("sans fiche de courant, la valeur doit être « à vérifier »");
  } finally { SIM_PDN.evenements = memo.e; SIM_PDN.chargeInfo = memo.c; SIM_PDN.rail = memo.r; }
});

T("Fiche de la charge (visionneuse) : la clé est la référence de pièce du fichier", function(){
  cartePdn4c();
  V.modele.composants.find(c => c.ref === "U1").part = "R7F100GGG2DFB";
  const info = SIM_IPC.pdnInfosCharge("+3V3");
  if(!info || info.ref !== "U1" || info.cle !== "R7F100GGG2DFB")
    throw new Error("U1 / R7F100GGG2DFB attendus, obtenu " + JSON.stringify(info));
});

T("PDN piste (visionneuse) : sans pastille rattachée, par les broches et le polygone du rail", function(){
  /* Comme un export réel (Design_full) : les pastilles du rail sont LIBRES,
     les composants ne sont reliés au net que par leurs broches, et le rail
     est un polygone — une piste épaisse de 20 × 1 mm. */
  carte({nets:["+2V8","GND","SIG"], piste:{c:0, n:2, w:0.2, p:[1,39, 5,39]},
         plans:[{c:0, n:0, g:[{o:rect(10,19.5,30,20.5), t:[]}]}, {c:1, n:1, g:[{o:CONTOUR, t:[]}]}],
         composants:[
           {ref:"U1", pkg:"SOIC-8", c:0, x:10, y:20, r:0, m:0, val:"MCU", type:"", part:"",
            pins:[{num:"1",n:0,x:0.5,y:0},{num:"2",n:1,x:0,y:-3},{num:"3",n:1,x:1,y:-3},{num:"4",n:1,x:2,y:-3},
                  {num:"5",n:1,x:3,y:-3},{num:"6",n:1,x:4,y:-3},{num:"7",n:1,x:5,y:-3},{num:"8",n:1,x:6,y:-3}]},
           {ref:"C0", pkg:"0402", c:0, x:29.5, y:20, r:90, m:0, val:"1uF", type:"", part:"",
            pins:[{num:"1",n:0,x:0,y:0},{num:"2",n:1,x:0,y:1}]}
         ]});
  const c0 = SIM_IPC.pdnCondensateurs("+2V8").find(c => c.ref === "C0");
  if(!c0) throw new Error("C0 attendu");
  if(c0.pisteSource !== "piste" || Math.abs(c0.longueurPisteMm - 19) > 0.6)
    throw new Error("≈ 19 mm dans le polygone attendus (U1.1 en 10,5 → C0.1 en 29,5), obtenu " + c0.longueurPisteMm + " (" + c0.pisteSource + ")");
});

/* ==========================================================================
   De la datasheet aux réglages (commun/simulation-datasheet.js)
   --------------------------------------------------------------------------
   L'IA propose ; ce registre décide de ce qui passe. On vérifie les trois
   choses qui feraient un faux résultat silencieux : une unité mal convertie,
   une valeur hors bornes acceptée, et une fiche remplie sans que ΔI suive.
   ========================================================================== */
function pdnDeLabo(){
  // Pas « +3V3 » : c'est un des rails par défaut, que le panneau remplace en redétectant.
  SIM_PDN.rail = "VDD_MCU"; SIM_PDN.vdd = 3.3; SIM_PDN.ripplePct = 5; SIM_PDN.deltaIA = 1;
  SIM_PDN.deltaIManuel = false; SIM_PDN.assistantActif = false;
  SIM_PDN.chargeInfo = { ref: "U1", cle: "R7F100GGG2DFB" }; SIM_PDN.portRef = "U1";
  SIM_PDN.fiche = null; SIM_PDN.evenements = null; SIM_PDN.result = null;
  SIM_PDN.condensateurs = [
    { id:1, ref:"C1", val:"100nF", cap:100e-9, esr:0.028, esl:0.45e-9, lMount:0.5e-9, pkg:"0402", mpn:"", x:1, y:1, actif:true, prov:"defaut" },
    { id:2, ref:"C2", val:"10uF", cap:10e-6, esr:0.008, esl:0.7e-9, lMount:0.6e-9, pkg:"0603", mpn:"GRM188R61A106MAAL", x:2, y:2, actif:true, prov:"defaut" }
  ];
}

T("Datasheet : le catalogue nomme chaque simulation, ses clés et leurs unités", function(){
  pdnDeLabo();
  const c = simDsCatalogue();
  for (const k of ["[pdn_fiche]", "[pdn]", "[si]", "[bus]", "[dc]", "[condensateurs]", "[bornes_dc]",
                   "pdn_fiche.iActifMa (mA)", "si.tr (ns)", "bus.tsu (ns)", "pdn.fVrmKhz (kHz)", "C2 10uF 0603 MPN GRM188R61A106MAAL"])
    if (c.indexOf(k) < 0) throw new Error("« " + k + " » absent du catalogue");
  if (c.indexOf("Charge du rail PDN (la fiche pdn_fiche la décrit) : U1") < 0) throw new Error("la charge du rail n'est pas nommée");
  if (!/pdn_fiche\.iActifMa \(mA\) \[actuel : [^\]]*\] \[bornes : [^\]]+ … [^\]]+\]/.test(c)) throw new Error("bornes absentes du catalogue");
});

T("Datasheet : ce qui est hors bornes, inconnu ou sans cible est refusé, avec son motif", function(){
  pdnDeLabo();
  const p = simDsPreparer({ type: "sim_params", composant: "U1", valeurs: [
    { sim: "pdn_fiche", cle: "iActifMa", valeur: "12,5", page: 84, citation: "IDD Run max 12.5 mA" },
    { sim: "pdn", cle: "planEr", valeur: 43 },                 // 4,3 tapé ×10
    { sim: "pdn", cle: "inventee", valeur: 1 },
    { sim: "bus", cle: "protocole", valeur: "can" },
    { sim: "si", cle: "tr", valeur: "abc" }
  ], condensateurs: [{ refs: ["C9"], esl_nh: 0.3 }], bornes_dc: [{ composant: "U1", courant_ma: 40 }] });
  const par = k => p.lignes.find(l => l.cle === k);
  if (!par("iActifMa").ok || par("iActifMa").nouveau !== 12.5) throw new Error("12,5 mA aurait dû passer : " + JSON.stringify(par("iActifMa")));
  if (par("planEr").ok || par("planEr").motif.indexOf("bornes") < 0) throw new Error("εr = 43 aurait dû être refusé");
  if (par("inventee").ok) throw new Error("une clé hors catalogue a été acceptée");
  if (par("protocole").ok) throw new Error("un protocole hors liste a été accepté");
  if (par("tr").ok) throw new Error("une valeur illisible a été acceptée");
  if (par("esl_nh").ok || par("esl_nh").motif.indexOf("aucun condensateur") < 0) throw new Error("C9 n'existe pas : ligne attendue refusée");
  if (par("charge").ok) throw new Error("sans borne DC posée, le courant ne peut pas s'appliquer");
  if (p.avertissements.length) throw new Error("aucun avertissement attendu : " + p.avertissements.join(" / "));
});

T("Datasheet : une fiche remplie pour un autre composant que la charge est signalée", function(){
  pdnDeLabo();
  const p = simDsPreparer({ type: "sim_params", composant: "U5", valeurs: [{ sim: "pdn_fiche", cle: "fClkMHz", valeur: 32 }] });
  if (!p.avertissements.some(a => a.indexOf("U5") >= 0 && a.indexOf("U1") >= 0)) throw new Error("avertissement U5 ≠ U1 attendu");
});

T("Datasheet : appliquer la fiche allume l'assistant ΔI et ΔI suit la datasheet", function(){
  pdnDeLabo();
  const p = simDsPreparer({ type: "sim_params", composant: "U1", valeurs: [
    { sim: "pdn_fiche", cle: "iActifMa", valeur: 40 },
    { sim: "pdn_fiche", cle: "iVeilleUa", valeur: 2 },
    { sim: "pdn_fiche", cle: "nSorties", valeur: 0 },
    { sim: "pdn", cle: "rVrmMOhm", valeur: 12 }
  ] });
  const r = simDsAppliquer(p, p.lignes.map(l => l.id));
  if (r.n !== 4) throw new Error("4 valeurs attendues, " + r.n + " appliquées");
  if (!simPDNAssistantActif()) throw new Error("l'assistant ΔI aurait dû s'allumer");
  if (SIM_PDN.fiche.iActifMa !== 40 || SIM_PDN.fiche.suppose.iActifMa) throw new Error("la fiche n'a pas pris 40 mA, ou reste « supposée »");
  if (SIM_PDN.rVrmMOhm !== 12) throw new Error("R_vrm non appliquée");
  // Réveil : 40 mA − 2 µA ; horloge : 40 mA ; sorties : 0. Le plus gros appel l'emporte.
  if (Math.abs(SIM_PDN.deltaIA - 0.04) > 1e-6) throw new Error("ΔI attendu 0,04 A, obtenu " + SIM_PDN.deltaIA);
  if (!SIM_PDN.result) throw new Error("Z(ω) aurait dû être recalculée");
  if (SIM_DS.journal.length < 4) throw new Error("le journal ne garde pas la trace de ce qui a été appliqué");
});

T("Datasheet : un ΔI coché avec la fiche reste celui de la datasheet", function(){
  pdnDeLabo();
  const p = simDsPreparer({ type: "sim_params", valeurs: [
    { sim: "pdn_fiche", cle: "iActifMa", valeur: 40 },
    { sim: "pdn", cle: "deltaIA", valeur: 0.25 }
  ] });
  simDsAppliquer(p, p.lignes.map(l => l.id));
  if (SIM_PDN.deltaIA !== 0.25 || !SIM_PDN.deltaIManuel) throw new Error("ΔI = 0,25 A fixé à la main attendu, obtenu " + SIM_PDN.deltaIA);
});

T("Datasheet : seules les lignes cochées s'appliquent", function(){
  pdnDeLabo();
  SIM_PDN.fVrmKhz = 100;
  const p = simDsPreparer({ type: "sim_params", valeurs: [
    { sim: "pdn", cle: "vdd", valeur: 1.8 }, { sim: "pdn", cle: "fVrmKhz", valeur: 50 }
  ] });
  simDsAppliquer(p, [p.lignes[0].id]);
  if (SIM_PDN.vdd !== 1.8 || SIM_PDN.fVrmKhz !== 100) throw new Error("vdd seul attendu, obtenu vdd=" + SIM_PDN.vdd + " f_vrm=" + SIM_PDN.fVrmKhz);
});

T("Datasheet : les unités du catalogue sont converties (ns → s, MHz → Hz)", function(){
  const s = SIM.saisie, avant = { tr: s.tr, fc: s.fc, swing: s.swing };
  const trXt = SIM_XT.saisie.tr;
  const p = simDsPreparer({ type: "sim_params", valeurs: [
    { sim: "si", cle: "tr", valeur: 1.2 },
    { sim: "si", cle: "fc", valeur: 240 }, { sim: "si", cle: "swing", valeur: 1.8 }
  ] });
  const r = simDsAppliquer(p, p.lignes.map(l => l.id));
  try {
    if (Math.abs(s.tr - 1.2e-9) > 1e-15) throw new Error("tr : 1,2e-9 s attendu, obtenu " + s.tr);
    if (Math.abs(SIM_XT.saisie.tr - 1.2e-9) > 1e-15) throw new Error("le front du driver devient le t_r de la piste sous Crosstalk : " + SIM_XT.saisie.tr);
    if (Math.abs(s.fc - 240e6) > 1e-3) throw new Error("f₀ : 240 MHz attendus, obtenu " + s.fc);
    if (s.swing !== 1.8) throw new Error("amplitude : 1,8 V attendu");
    if (!r.messages.some(m => m.indexOf("relancez") >= 0)) throw new Error("f₀ et tr changés : il faut dire de relancer");
  } finally { Object.assign(s, avant); SIM_XT.saisie.tr = trXt; }
});

T("Datasheet : timings de bus, et un tco négatif (RGMII) reste permis", function(){
  const avant = Object.assign({}, SIM_BUS);
  const p = simDsPreparer({ type: "sim_params", valeurs: [
    { sim: "bus", cle: "protocole", valeur: "rgmii" }, { sim: "bus", cle: "tsu", valeur: 1 },
    { sim: "bus", cle: "tcoMin", valeur: -0.5 }, { sim: "bus", cle: "tcoMax", valeur: 0.5 }
  ] });
  if (!p.lignes.every(l => l.ok || l.motif === "déjà à cette valeur")) throw new Error(JSON.stringify(p.lignes.filter(l => !l.ok)));
  simDsAppliquer(p, p.lignes.map(l => l.id));
  try {
    if (SIM_BUS.protocole !== "rgmii" || SIM_BUS.tcoMin !== -0.5 || SIM_BUS.tcoMax !== 0.5) throw new Error("bus non réglé : " + JSON.stringify(SIM_BUS));
  } finally { for (const k of ["protocole", "freqMhz", "tsu", "th", "tcoMin", "tcoMax", "result", "erreur"]) SIM_BUS[k] = avant[k]; }
});

T("Datasheet : parasites de condensateurs par repère ou par valeur, f₀ recalculée", function(){
  pdnDeLabo();
  const p = simDsPreparer({ type: "sim_params", condensateurs: [
    { refs: ["C1"], esr_mohm: 15, esl_nh: 0.3 },
    { valeur: "10µF", boitier: "0603", esl_nh: 0.5 }
  ] });
  const lignes = p.lignes.filter(l => l.ok);
  if (lignes.length !== 3) throw new Error("3 lignes valides attendues, " + lignes.length + " : " + JSON.stringify(p.lignes.map(l => l.motif)));
  if (!p.lignes.find(l => l.cle === "esl_nh" && l.cible.refs).note) throw new Error("C1 sans MPN : la note « session seulement » manque");
  simDsAppliquer(p, lignes.map(l => l.id));
  const c1 = SIM_PDN.condensateurs[0], c2 = SIM_PDN.condensateurs[1];
  if (Math.abs(c1.esr - 0.015) > 1e-12 || Math.abs(c1.esl - 0.3e-9) > 1e-18) throw new Error("C1 : ESR 15 mΩ / ESL 0,3 nH attendues");
  if (Math.abs(c2.esl - 0.5e-9) > 1e-18) throw new Error("C2 (10 µF 0603) : ESL 0,5 nH attendue");
  if (c1.prov !== "datasheet" || c2.prov !== "datasheet") throw new Error("provenance « datasheet » attendue");
  const f0 = 1 / (2 * Math.PI * Math.sqrt((0.3e-9 + 0.5e-9) * 100e-9)) * 1e-6;
  if (Math.abs(c1.f0 - f0) > 0.1) throw new Error("f₀ de C1 : " + f0.toFixed(1) + " MHz attendus, obtenu " + c1.f0);
});

T("Tableau PDN : C, ESR, ESL modifiables, bornes, provenance, mémoire par MPN", function(){
  const memoire = {}, garde = [globalThis.profLire, globalThis.profEcrire];
  globalThis.profLire = k => memoire[k]; globalThis.profEcrire = (k, v) => { memoire[k] = v; return true; };
  try {
    pdnDeLabo();
    const [c1, c2] = SIM_PDN.condensateurs;
    c2.prov = "catalogue";
    // la ligne affiche ses trois champs, dans l'unité du catalogue
    simCalculerPDN();
    const h = simRendrePDN();
    for (const t of ['data-id="2" data-cle="cap_nf"', 'data-id="2" data-cle="esr_mohm"', 'data-id="2" data-cle="esl_nh"', 'value="10000"', 'value="8"', 'Bornes : 0,01 … 50 nH'])
      if (!h.includes(t)) throw new Error("tableau : « " + t + " » manque");
    // refus : bornes, texte illisible ; rien ne change, la provenance non plus
    for (const v of ["0", "abc", "", "60"]) {
      const r = simDsCapaSaisir(2, "esl_nh", v);
      if (r.ok || !r.motif) throw new Error("ESL « " + v + " » devait être refusée");
    }
    if (simDsCapaSaisir(2, "inconnu", "1").ok || simDsCapaSaisir(99, "esr_mohm", "1").ok) throw new Error("champ ou ligne inconnus");
    if (c2.prov !== "catalogue" || c2.esl !== 0.7e-9 || memoire.dsCapas) throw new Error("un refus a écrit");
    // la même valeur retapée ne passe pas la ligne en « Datasheet »
    if (!simDsCapaSaisir(2, "esr_mohm", "8").ok || c2.prov !== "catalogue") throw new Error("même valeur : provenance changée");
    // une vraie valeur, virgule décimale : la ligne, sa f₀, la mémoire par MPN, le badge
    if (!simDsCapaSaisir(2, "esl_nh", "0,5").ok) throw new Error("0,5 nH refusée");
    if (Math.abs(c2.esl - 0.5e-9) > 1e-18 || c2.prov !== "datasheet") throw new Error("ESL : " + c2.esl + ", " + c2.prov);
    const f0 = 1 / (2 * Math.PI * Math.sqrt((0.5e-9 + 0.6e-9) * 10e-6)) * 1e-6;
    if (Math.abs(c2.f0 - f0) > 0.1) throw new Error("f₀ : " + c2.f0);
    const m = memoire.dsCapas && memoire.dsCapas.GRM188R61A106MAAL;
    if (!m || m.esl !== c2.esl || m.esr !== c2.esr || m.cap !== c2.cap) throw new Error("dsCapas : " + JSON.stringify(memoire.dsCapas));
    if (!simRendrePDN().includes(">Datasheet</span>")) throw new Error("badge Datasheet absent");
    // même MPN sur deux lignes : la saisie les prend toutes les deux, sans quoi la détection les ferait diverger
    const c3 = Object.assign({}, c2, { id: 3, ref: "C3", esr: 0.05 }); SIM_PDN.condensateurs.push(c3);
    if (!simDsCapaSaisir(2, "esr_mohm", "20").ok || Math.abs(c3.esr - 0.02) > 1e-12) throw new Error("même MPN : " + c3.esr);
    // ce qu'une détection refait : la mémoire reprend le pas sur la valeur typique
    const neuf = [Object.assign({}, c2, { esl: 1e-9, prov: "defaut" })];
    simDsReappliquerCapas(neuf);
    if (neuf[0].esl !== c2.esl || neuf[0].prov !== "datasheet") throw new Error("redétection : " + JSON.stringify(neuf[0]));
    // sans MPN : la ligne seule, rien en mémoire, et le badge le dit
    const dans = Object.keys(memoire.dsCapas).length;
    if (!simDsCapaSaisir(1, "cap_nf", "82").ok || Math.abs(c1.cap - 82e-9) > 1e-15 || Object.keys(memoire.dsCapas).length !== dans) throw new Error("sans MPN : " + c1.cap);
    if (!simRendrePDN().includes("Sans MPN : valable pour cette session seulement.\">Datasheet")) throw new Error("badge sans MPN");
  } finally { globalThis.profLire = garde[0]; globalThis.profEcrire = garde[1]; }
});

T("Catalogue et parasites visibles : title des champs, table entière en lecture seule", function(){
  const champs = { simPDNVdd: { title: "Tension" }, simBusProtocole: { title: "" }, simFc: { title: "" } };
  const fiche = { title: "" };
  const sortie = { querySelector: s => s.includes('"iActifMa"') ? fiche : null };
  const garde = globalThis.document;
  globalThis.document = { getElementById: id => id === "simSortie" ? sortie : (champs[id] || null) };
  try {
    simDsTitres(); simDsTitres();                      // deux rendus : pas deux fois le complément
    if (champs.simPDNVdd.title !== "Tension\nBornes : 0,3 … 60 V. Où la lire : VDD typique de la charge, ou tension de sortie du régulateur.")
      throw new Error("title : " + champs.simPDNVdd.title);
    if (!/^Bornes : 0,001 … 100000 MHz\. Où la lire : /.test(champs.simFc.title)) throw new Error("title simFc : " + champs.simFc.title);
    if (!/^Où la lire : /.test(champs.simBusProtocole.title)) throw new Error("une liste n'a pas de bornes : " + champs.simBusProtocole.title);
    if (!/^Bornes : 0 … 200000 mA\. Où la lire : Datasheet/.test(fiche.title)) throw new Error("fiche : " + fiche.title);
  } finally { globalThis.document = garde; }
  const t = simPDNTableParasites(), n = Object.keys(SIM_PARASITES_MURATA).length;
  if (n < 100 || (t.match(/<tr>/g) || []).length !== n + 1) throw new Error("table entière : " + n + " références");
  if (!/^<details[^>]* id="simPDNParasites">/.test(t) || !t.includes("Parasites par boîtier") || /<input|<button/.test(t)) throw new Error("détail en lecture seule : " + t.slice(0, 120));
  if (!t.includes("GCM0335C1E120FA16") || !t.includes("0,012 nF") || !t.includes("390 mΩ") || !t.includes("0,265 nH")) throw new Error("une ligne de condensateur");
  SIM_PARASITES_MURATA.ESSAI_SELF = { l: 1e-8, dcr: 0.5 };
  try { if (!simPDNTableParasites().includes("L 10 nH, DCR 500 mΩ")) throw new Error("une ligne de self"); }
  finally { delete SIM_PARASITES_MURATA.ESSAI_SELF; }
});

T("Datasheet : une borne DC se reconnaît à son composant, par compRef ou par son nom", function(){
  if (!simDsBorneDe({ compRef: "U7" }, "u7")) throw new Error("compRef U7");
  if (!simDsBorneDe({ nom: "U7 VDD" }, "U7")) throw new Error("nom « U7 VDD »");
  if (!simDsBorneDe({ nom: "U7.12" }, "U7")) throw new Error("nom « U7.12 »");
  if (simDsBorneDe({ nom: "U70 VDD" }, "U7")) throw new Error("U70 n'est pas U7");
  if (simDsBorneDe({ compRef: "U70", nom: "U7 VDD" }, "U7")) throw new Error("le compRef prime sur le nom");
});

/* ==========================================================================
   Simulation RF : la carte lue, jusqu'au document envoyé au serveur
   Une puce, une self série, une capacité à la masse sur un T, un connecteur.
   La branche vers C1 part d'un SOMMET INTÉRIEUR de la polyligne RF_MID : la
   visionneuse doit la couper là, sans toucher au modèle lu.
   ========================================================================== */
const T_ASYNC=[];
function TA(nom,fn){T_ASYNC.push([nom,fn]);}
TA("simulation RF : la carte IPC-2581 donne le réseau, T sur un sommet compris",async ()=>{
  const pad=(x,pin,n)=>({x:x,y:0,ps:"SMD",pin:pin,n:n});
  const comp=(ref,val,x,y,a,b)=>({ref:ref,pkg:"0603",c:0,x:x,y:y,r:0,m:0,
                                  val:val,pads:[pad(-0.8,"1",a),pad(0.8,"2",b)]});
  carte({
    nets:["RF_OUT","GND","RF_MID"],
    padstacks:{SMD:{pad:0.6,pads:[{c:"Top",d:0.6,f:"R"}]}},
    formes:{R:{t:"RECTCENTER",w:0.6,h:0.5}},
    composants:[comp("U1","RADIO",10,20,1,0), comp("L1","3.3nH",20,20,0,2),
                comp("C1","1.5pF",28,26,2,1), comp("J1","UFL",38,20,2,1)],
    pistes:[{c:0,n:0,w:0.35,p:[10.8,20, 19.2,20]},
            {c:0,n:2,w:0.35,p:[20.8,20, 28,20, 37.2,20]},
            {c:0,n:2,w:0.35,p:[28,20, 27.2,26]}],
    percages:[{x:28.8,y:26,d:0.3,p:"PLATED",n:1}]
  });
  const P=simRfPlateauIpc();
  if(P.erreur)throw new Error("plateau : "+P.erreur);
  const u1=P.composants.find(c=>c.ref==="U1");
  if(!u1||u1.pads.length!==2||Math.abs(u1.pads[1].w-0.6)>1e-9)
    throw new Error("pastilles de U1 : "+JSON.stringify(u1&&u1.pads.map(q=>[q.pin,q.net,q.w])));
  /* `rot` place les bords là où `dist` les met ; un contour libre n'a pas d'emprise. */
  const ft=simRfFormeIpc({x:1,y:2,rot:30,forme:"R",d:0.6},1), co=Math.cos(ft.rot), si=Math.sin(ft.rot);
  if(Math.abs(ft.dist(1+ft.w/2*co,2+ft.w/2*si))>1e-9||Math.abs(ft.dist(1-ft.h/2*si,2+ft.h/2*co))>1e-9)
    throw new Error("rot : "+ft.rot);
  V.modele.formes.PL={t:"POLYGON"};
  if(simRfFormeIpc({x:0,y:0,forme:"PL",d:0.6},1).rot!==null||simRfFormeIpc({x:0,y:0,forme:"",d:0.6},1).rot!==0)
    throw new Error("emprise d'un contour libre, ou d'un disque");
  SIM_RF_ATTENTE.port=0; simRfClic(10.8,20);
  SIM_RF_ATTENTE.port=1; simRfClic(37.2,20);
  simRfZ(0,14,8);
  const r=await simRfProbleme({analyse:{f_debut:2e9,f_fin:3e9,points:11,f_centre:2.44e9}});
  if(r.erreur)throw new Error("refus : "+r.erreur+" / "+r.conseil);
  const d=r.doc;
  if(d.ports[0].noeud!=="P:U1.2"||d.ports[1].noeud!=="P:J1.1"||d.ports[0].z[1]!==8)
    throw new Error("ports : "+JSON.stringify(d.ports));
  const mid=d.branches.filter(b=>b.net==="RF_MID");
  if(mid.length!==3)throw new Error(mid.length+" branches RF_MID au lieu de 3");
  if(V.parNet[2].pistes[0].p.length!==6)throw new Error("le modèle lu a été modifié");
  const refs=d.composants.map(c=>c.ref).sort().join(",");
  if(refs!=="C1,L1")throw new Error("composants : "+refs);
  if(d.masses.length!==1||d.masses[0].vias[0].couche_plan!==2)
    throw new Error("via de masse de C1 : "+JSON.stringify(d.masses));
  /* L'EMPILAGE EST CELUI DE LA VISIONNEUSE : 0,2 mm de cœur, εr 4,3. */
  const di=d.stackup.layers.find(c=>c.type==="dielectric");
  if(!di||Math.abs(di.thickness-0.2)>1e-9)throw new Error("empilage : "+JSON.stringify(d.stackup));
  if(!d.pastilles.some(p=>p.noeud==="P:L1.1"&&p.largeur===0.6))
    throw new Error("pastilles : "+JSON.stringify(d.pastilles.slice(0,2)));
});

TA("simulation RF : port différentiel — la borne − cliquée, son net parcouru",async ()=>{
  /* Une puce à sortie différentielle (RF_P / RF_N), une self dans chaque fil,
     un connecteur différentiel : deux ports à deux bornes, sans masse. */
  const pv=(dy,pin,n)=>({x:0,y:dy,ps:"SMD",pin:pin,n:n});
  const ph=(dx,pin,n)=>({x:dx,y:0,ps:"SMD",pin:pin,n:n});
  const vert=(ref,val,x,a,b)=>({ref:ref,pkg:"DIFF",c:0,x:x,y:20,r:0,m:0,val:val,
                                pads:[pv(-1,"1",a),pv(1,"2",b)]});
  const self=(ref,y,a,b)=>({ref:ref,pkg:"0603",c:0,x:20,y:y,r:0,m:0,val:"3.3nH",
                            pads:[ph(-0.8,"1",a),ph(0.8,"2",b)]});
  carte({
    nets:["RF_P","GND","RF_N","OUT_P","OUT_N"],
    padstacks:{SMD:{pad:0.6,pads:[{c:"Top",d:0.6,f:"R"}]}},
    formes:{R:{t:"RECTCENTER",w:0.6,h:0.5}},
    composants:[vert("U1","RADIO",10,0,2), self("L1",19,0,3), self("L2",21,2,4),
                vert("J1","UFL-DIFF",30,3,4)],
    pistes:[{c:0,n:0,w:0.3,p:[10,19, 19.2,19]},{c:0,n:2,w:0.3,p:[10,21, 19.2,21]},
            {c:0,n:3,w:0.3,p:[20.8,19, 30,19]},{c:0,n:4,w:0.3,p:[20.8,21, 30,21]}]
  });
  const rf=simRfEtat(); rf.ports=[null,null];
  SIM_RF_ATTENTE.port=0; simRfClic(10,19);
  SIM_RF_ATTENTE.port=1; simRfClic(30,19);
  simRfDesigner(0,true); simRfClic(10,19);           // la borne + refusée en −
  if(rf.ports[0].ref_n)throw new Error("la borne + acceptée comme borne −");
  simRfDesigner(0,true); simRfClic(10,21);
  simRfDesigner(1,true); simRfClic(30,21);
  const a={analyse:{f_debut:2e9,f_fin:3e9,points:11,f_centre:2.44e9}};
  const r=await simRfProbleme(a);
  if(r.erreur)throw new Error("refus : "+r.erreur+" / "+r.conseil);
  const d=r.doc, pt=d.ports.map(p=>p.noeud+"/"+p.noeud_n).join(" ");
  if(pt!=="P:U1.1/P:U1.2 P:J1.1/P:J1.2")throw new Error("ports : "+pt);
  const refs=d.composants.map(c=>c.ref).sort().join(",");
  if(refs!=="L1,L2")throw new Error("composants (aucune broche annexe) : "+refs);
  if(new Set(d.branches.map(b=>b.net)).size!==4)throw new Error("branches : "+d.branches.map(b=>b.net));
  const nom=simRfPorts()[1];
  if(nom.net_n!=="OUT_N"||nom.perdu)throw new Error("port 2 : "+JSON.stringify(nom));
  /* Recliquer ± revient au port simple : RF_N n'est plus parcouru. */
  simRfDesigner(1,true);
  if(rf.ports[1].ref_n)throw new Error("la borne − du port 2 est restée");
  const r2=await simRfProbleme(a);
  if(r2.erreur||"noeud_n" in r2.doc.ports[1])throw new Error("port simple : "+JSON.stringify(r2.erreur||r2.doc.ports[1]));
  /* Une borne − dont la pastille a disparu est refusée, pas oubliée. */
  rf.ports[1].ref_n="U1"; rf.ports[1].pin_n="9";
  const r3=await simRfProbleme(a);
  if(!/borne − est introuvable/.test(r3.erreur||""))throw new Error("pastille perdue : "+r3.erreur);
  rf.ports=[null,null];
});

TA("simulation RF : raccords d'un vrai fichier — lisière de polygone, bouts décalés",async ()=>{
  /* Ce qu'un export réel (SX1261) a montré : la broche de la puce rejoint sa
     piste par un petit POLYGONE du net, la piste s'arrête à 0,1 mm de sa
     lisière (sa largeur la recouvre), et deux pistes se raccordent avec
     50 µm d'écart. Rien de tout cela n'est une coupure. */
  const pad=(x,pin,n)=>({x:x,y:0,ps:"SMD",pin:pin,n:n});
  const comp=(ref,val,x,y,a,b)=>({ref:ref,pkg:"0603",c:0,x:x,y:y,r:0,m:0,
                                  val:val,pads:[pad(-0.8,"1",a),pad(0.8,"2",b)]});
  carte({
    nets:["RF_OUT","GND","RF_MID"],
    padstacks:{SMD:{pad:0.6,pads:[{c:"Top",d:0.6,f:"R"}]}},
    formes:{R:{t:"RECTCENTER",w:0.6,h:0.5}},
    composants:[comp("U1","RADIO",10,20,1,0), comp("L1","3.3nH",20,20,0,2),
                comp("J1","UFL",38,20,2,1)],
    plans:[{c:0,n:0,g:[{o:rect(10.6,19.8,13,20.2),t:[]}]}],
    pistes:[{c:0,n:0,w:0.35,p:[13.1,20, 19.2,20]},
            {c:0,n:2,w:0.35,p:[20.8,20, 28,20]},
            {c:0,n:2,w:0.35,p:[28.05,20.03, 37.2,20]}]
  });
  SIM_RF_ATTENTE.port=0; simRfClic(10.8,20);
  SIM_RF_ATTENTE.port=1; simRfClic(37.2,20);
  const r=await simRfProbleme({analyse:{f_debut:2e9,f_fin:3e9,points:5,f_centre:2.44e9}});
  if(r.erreur)throw new Error("refus : "+r.erreur);
  const d=r.doc, par={};
  const rac=x=>{while(par[x]&&par[x]!==x)x=par[x];return x;};
  const uni=(a,b)=>{a=rac(a);b=rac(b);if(a!==b)par[a]=b;};
  for(const b of d.branches)uni(b.a,b.b);
  /* Une zone est maillée au serveur : tous ses accès se rejoignent. */
  for(const z of d.zones)for(const a of z.acces)uni(a.noeud,z.noeud);
  for(const c of d.composants)
    if(c.noeuds.length===2&&c.noeuds.indexOf("0")<0)uni(c.noeuds[0],c.noeuds[1]);
  if(rac(d.ports[0].noeud)!==rac(d.ports[1].noeud))
    throw new Error("les deux ports ne sont pas reliés : "+
                    JSON.stringify(d.branches.map(b=>b.a+">"+b.b)));
  if(d.zones.length!==1||!(d.zones[0].aire>0.9))
    throw new Error("zone de raccord : "+JSON.stringify(d.zones));
  if(d.branches.filter(b=>b.net==="RF_MID").length!==2)
    throw new Error("les bouts décalés doivent faire un seul nœud");
});

TA("simulation RF : un code interne dans part n'empêche pas de trouver le .sNp par le MPN",async ()=>{
  const avant=globalThis.fetch;
  try{await simRfProbleme();}catch(e){}   // remet à zéro le catalogue lu
  globalThis.fetch=async url=>({ok:true, json:async()=>
    /composants/.test(url)?{composants:[
      {"Part Number":"SX1261IMLTRT","Modèle Simulation":"SX1261.s2p"}]}
    :{contenu:"# HZ S MA R 50\n868000000 0.1 0 0.9 0 0.9 0 0.1 0\n"}});
  try{
    const m=await simRfModele({ref:"U1",valeur:"",type:"",spice:"",mpn:"ART-00123",
                               cles:["ART-00123","SX1261IMLTRT"],pads:[]},-1);
    if(m.source!=="bibliothèque"||m.spec.type!=="snp"||m.nom!=="SX1261.s2p")
      throw new Error("modèle par le MPN : "+JSON.stringify(m));
  }finally{globalThis.fetch=avant; try{await simRfProbleme();}catch(e){}}
});

TA("simulation RF : le modèle vient de la ligne du catalogue, par le nom de pièce",async ()=>{
  /* Un fichier IPC-2581 ne porte que `part` (le nom de pièce du catalogue) :
     la colonne « Modèle Simulation » se lit dans LIB_composants.csv, et le
     fichier de modèle n'a pas le nom de la référence. Un générique rangé
     sous un chemin reste un générique : l'idéal tiré de la valeur. */
  const avant=globalThis.fetch;
  globalThis.fetch=async url=>({ok:true, json:async()=>
    /composants/.test(url)?{composants:[
      {"Part Name":"C0402_3.3pF_MU","Part Number":"GCM1555C1H3R3CA16D",
       "Modèle Simulation":"lib/simulation/GCM1555C1H3R3CA16.sub"},
      {"Part Name":"C0402_1pF_MU","Part Number":"GJM1555C1H1R0",
       "Modèle Simulation":"lib/simulation/capacitor.sub"}]}
    :{contenu:"* "+decodeURIComponent(url.split("nom=")[1])}});
  try{
    const m=await simRfModele({ref:"C9",valeur:"3.3pF",type:"",spice:"",
                               mpn:"c0402_3.3pF_MU",pads:[]},-1);
    if(m.source!=="bibliothèque"||m.spec.type!=="spice"||
       m.spec.texte!=="* lib/simulation/GCM1555C1H3R3CA16.sub")
      throw new Error("modèle du catalogue : "+JSON.stringify(m));
    const g=await simRfModele({ref:"C8",valeur:"1pF",type:"",spice:"",
                               mpn:"C0402_1pF_MU",pads:[]},-1);
    if(g.source!=="idéal"||g.spec.valeur!==1e-12)
      throw new Error("générique : "+JSON.stringify(g));
    /* UNE LIB MODIFIÉE ENTRE DEUX CALCULS est vue au second, sans recharger :
       le catalogue et le fichier de modèle se relisent à chaque lancement. */
    const pad=(x,pin,n)=>({x:x,y:0,ps:"SMD",pin:pin,n:n});
    const comp=(ref,val,x,part,a,b)=>({ref:ref,pkg:"0603",c:0,x:x,y:20,r:0,m:0,
                        val:val,part:part,pads:[pad(-0.8,"1",a),pad(0.8,"2",b)]});
    carte({nets:["RF_OUT","GND","RF_MID"],
           padstacks:{SMD:{pad:0.6,pads:[{c:"Top",d:0.6,f:"R"}]}},
           formes:{R:{t:"RECTCENTER",w:0.6,h:0.5}},
           composants:[comp("U1","RADIO",10,"",1,0),
                       comp("C9","3.3pF",20,"C0402_3.3pF_MU",0,2),
                       comp("J1","UFL",38,"",2,1)],
           pistes:[{c:0,n:0,w:0.35,p:[10.8,20, 19.2,20]},
                   {c:0,n:2,w:0.35,p:[20.8,20, 37.2,20]}]});
    SIM_RF_ATTENTE.port=0; simRfClic(10.8,20);
    SIM_RF_ATTENTE.port=1; simRfClic(37.2,20);
    const texte=async()=>{
      const r=await simRfProbleme({analyse:{f_debut:1e9,f_fin:2e9,points:3,f_centre:1.5e9}});
      if(r.erreur)throw new Error("refus : "+r.erreur);
      return r.doc.composants.find(c=>c.ref==="C9").modele.texte;
    };
    const t1=await texte();
    const fetch1=globalThis.fetch;
    globalThis.fetch=async url=>/fichier/.test(url)
      ?{ok:true, json:async()=>({contenu:"* modifié"})}:fetch1(url);
    const t2=await texte();
    if(t1!=="* lib/simulation/GCM1555C1H3R3CA16.sub"||t2!=="* modifié")
      throw new Error("relecture de la LIB : "+t1+" puis "+t2);
  }finally{globalThis.fetch=avant;}
});

TA("simulation RF : un Touchstone 3 ports sur une puce à 6 broches, deux états",async ()=>{
  /* Le commutateur AS179 : J3 (1) côté radio, J1 (5) côté antenne, J2 (3)
     vers la réception, GND (2), V1 (4) commandée par R9 depuis le MCU. Le
     fichier nomme ses broches et sa masse : la marche ne passe pas par V1, et
     le bloc va sur 5, 3, 1, rapporté aux vias de 2. La colonne du catalogue
     donne deux fichiers (deux états) : le premier, puis celui qu'on choisit. */
  const avant=globalThis.fetch;
  globalThis.fetch=async url=>({ok:true, json:async()=>
    /composants/.test(url)?{composants:[{"Part Name":"AS179",
      "Modèle Simulation":"lib/simulation/a.s3p | lib/simulation/b.s3p"}]}
    :{contenu:"! broches : 5 3 1\n! masse : 2\n! "+
              decodeURIComponent(url.split("nom=")[1])+"\n"}});
  try{
    const pad=(x,y,pin,n)=>({x:x,y:y,ps:"SMD",pin:pin,n:n});
    carte({nets:["RF_OUT","GND","RF_ANT","RX","CTL","MCU"],
           padstacks:{SMD:{pad:0.6,pads:[{c:"Top",d:0.6,f:"R"}]}},
           formes:{R:{t:"RECTCENTER",w:0.6,h:0.5}},
           composants:[
             {ref:"U1",pkg:"QFN",c:0,x:10,y:20,r:0,m:0,val:"RADIO",
              pads:[pad(-0.8,0,"1",1),pad(0.8,0,"2",0)]},
             {ref:"U2",pkg:"SC-70-6",c:0,x:20,y:20,r:0,m:0,val:"AS179",part:"AS179",
              pads:[pad(-0.8,-0.65,"1",0),pad(-0.8,0,"2",1),pad(-0.8,0.65,"3",3),
                    pad(0.8,0.65,"4",4),pad(0.8,0,"5",2),pad(0.8,-0.65,"6",4)]},
             {ref:"R9",pkg:"0402",c:0,x:25,y:26,r:0,m:0,val:"10k",
              pads:[pad(-0.8,0,"1",4),pad(0.8,0,"2",5)]},
             {ref:"J1",pkg:"UFL",c:0,x:38,y:20,r:0,m:0,val:"UFL",
              pads:[pad(-0.8,0,"1",2),pad(0.8,0,"2",1)]}],
           pistes:[{c:0,n:0,w:0.35,p:[10.8,20, 19.2,19.35]},
                   {c:0,n:2,w:0.35,p:[20.8,20, 37.2,20]},
                   {c:0,n:3,w:0.35,p:[19.2,20.65, 16,24]},
                   {c:0,n:4,w:0.2,p:[20.8,20.65, 24.2,26]}],
           percages:[{x:19.2,y:20,d:0.3,p:"PLATED",n:1}]});
    SIM_RF_ATTENTE.port=0; simRfClic(10.8,20);
    SIM_RF_ATTENTE.port=1; simRfClic(37.2,20);
    const calcul=async()=>{
      const r=await simRfProbleme({analyse:{f_debut:0.8e9,f_fin:0.9e9,points:3,f_centre:0.868e9}});
      if(r.erreur)throw new Error("refus : "+r.erreur+" / "+r.conseil);
      return r;
    };
    const r=await calcul();
    const refs=r.doc.composants.map(c=>c.ref).sort().join(",");
    if(refs!=="U2")throw new Error("composants : "+refs+" (R9 est derrière V1, hors modèle)");
    if(r.doc.branches.some(b=>b.net==="CTL"))throw new Error("la marche est passée par V1");
    const u2=r.doc.composants[0];
    if(u2.noeuds.join(",")!=="P:U2.5,P:U2.3,P:U2.1"||u2.reference!=="G:U2.2")
      throw new Error("broches du Touchstone : "+JSON.stringify([u2.noeuds,u2.reference]));
    if(!/a\.s3p/.test(u2.modele.texte))throw new Error("premier état attendu : "+u2.modele.texte);
    const ligne=r.composants.find(c=>c.ref==="U2");
    if(!ligne.variantes||ligne.variantes.length!==2)throw new Error("variantes : "+JSON.stringify(ligne));
    simRfVariante("U2","lib/simulation/b.s3p");
    const r2=await calcul();
    if(!/b\.s3p/.test(r2.doc.composants[0].modele.texte))
      throw new Error("état choisi non pris : "+r2.doc.composants[0].modele.texte);
    /* Une empreinte qui n'a pas la broche nommée : un refus qui le dit. */
    globalThis.fetch=async url=>({ok:true, json:async()=>
      /composants/.test(url)?{composants:[{"Part Name":"AS179","Modèle Simulation":"x.s3p"}]}
      :{contenu:"! broches : 5 3 9\n"}});
    const r3=await simRfProbleme({analyse:{f_debut:0.8e9,f_fin:0.9e9,points:3,f_centre:0.868e9}});
    if(!r3.erreur||!/broches 5, 3, 9/.test(r3.erreur))throw new Error("broche absente : "+r3.erreur);
  }finally{globalThis.fetch=avant;}
});

T("vérification de la carte : le cuivre seul, et les pastilles placées",()=>{
  carte({
    couches:["Top","Bottom","Silk"],
    pistes:[{c:0,n:0,w:W,p:[X1,Y,X2,Y]}, {c:2,n:0,w:0.1,p:[0,0,5,0]}],
    padstacks:{P1:{trou:0,pad:0,pads:[{c:"Top",d:1,f:"c1",a:0}]}},
    formes:{c1:{t:"CIRCLE",d:1}},
    pads:[{x:X2,y:Y,ps:"P1",n:0}],
    percages:[{x:30,y:Y,d:0.3,p:"PLATED",n:1}]
  });
  const r=SIM_IPC.carteEntiere();
  if(!r.doc||r.doc.unite_mm!==1)throw new Error("document en millimètres attendu");
  const p=r.doc.pistes;
  if(p.length!==1||p[0].c!=="Top"||p[0].n!=="N$1"||p[0].p.join()!==[X1,Y,X2,Y].join())
    throw new Error("seul le cuivre part, nommé : "+JSON.stringify(p));
  const pad=r.doc.pastilles.find(q=>q.x===X2&&q.y===Y);
  if(!pad||pad.r!==0.5||pad.c!=="Top")
    throw new Error("la pastille part placée, avec son rayon inscrit : "+JSON.stringify(pad));
  const trou=r.doc.pastilles.find(q=>q.x===30&&q.y===Y);
  if(!trou||trou.r!==0.15||("c" in trou))
    throw new Error("un perçage vaut pour toutes les couches : "+JSON.stringify(trou));
  if(r.parDefaut.join()!=="N$1")throw new Error("par défaut : "+r.parDefaut.join());
  mdlNetPoserNature(0,"Rapide");
  if(SIM_IPC.carteEntiere().parDefaut.length)
    throw new Error("un net corrigé à la main n'est plus « par défaut »");
});

T("vérification de la carte : un net qui plonge envoie son via, et la vue ne bouge pas",()=>{
  /* N$1 passe de Top à Bottom par un perçage : sa fiche part, nommée, avec
     l'empilage. Le net regardé est celui d'avant l'analyse. */
  carte({pistes:[{c:0,n:0,w:W,p:[X1,Y,30,Y]}, {c:1,n:0,w:W,p:[30,Y,X2,Y]}],
         percages:[{x:30,y:Y,d:0.3,p:"PLATED",n:0}]});
  V.net=-1;
  const r=SIM_IPC.carteEntiere();
  if(V.net!==-1)throw new Error("l'analyse a déplacé la vue");
  const v=r.doc.vias;
  if(v.length!==1||v[0].net!=="N$1"||v[0].layer_from===v[0].layer_to)
    throw new Error("la fiche du via : "+JSON.stringify(v));
  if(!r.doc.stackup||!r.doc.stackup.layers.length||r.doc.natures["GND"]!=="Masse")
    throw new Error("empilage et natures : "+JSON.stringify(r.doc.natures));
});

T("vérification de la carte : surfaces, contour, trous et broches partent aussi",()=>{
  /* Ce que lisent les règles électriques. Une broche sans net (un
     <LogicalNet> muet) prend celui de la pastille posée sur elle ; un trou
     non métallisé ne coud rien et ne part pas comme trou. */
  carte({
    pistes:[{c:0,n:0,w:W,p:[X1,Y,X2,Y]}],
    plans:[{c:1,n:1,g:[{o:[0,0,60,0,60,40,0,40],t:[[10,10,12,10,12,12]]}]}],
    padstacks:{P1:{trou:0,pad:0,pads:[{c:"Top",d:1,f:"c1",a:0}]}},
    formes:{c1:{t:"CIRCLE",d:1}},
    pads:[{x:X2,y:Y,ps:"P1",n:0}, {x:20,y:9,ps:"P1",n:0}],
    composants:[{ref:"U1",pkg:"",c:0,x:20,y:10,r:90,m:0,val:"",
                 pins:[{num:"1",x:1,y:0,n:2},{num:"2",x:-1,y:0}]}],
    percages:[{x:30,y:Y,d:0.3,p:"PLATED",n:1,sa:0,sb:1},{x:31,y:Y,d:1,p:"NONPLATED"}]
  });
  const d=SIM_IPC.carteEntiere().doc;
  const pl=d.plans[0];
  if(d.plans.length!==1||pl.c!=="Bottom"||pl.n!=="GND"||pl.t.length!==1)
    throw new Error("le plan et son trou : "+JSON.stringify(d.plans));
  if(!d.contour||d.contour.o.join()!==CONTOUR.join())
    throw new Error("le contour de la carte : "+JSON.stringify(d.contour));
  if(d.percages.length!==1||d.percages[0].n!=="GND"||d.percages[0].de!=="Top"||
     d.percages[0].a!=="Bottom")
    throw new Error("les trous métallisés et leur portée : "+JSON.stringify(d.percages));
  const u1=d.composants.find(c=>c.ref==="U1");
  const b=u1&&u1.broches;
  if(!b||b.length!==2||Math.abs(b[0].x-20)>1e-9||Math.abs(b[0].y-11)>1e-9||b[0].n!=="N$2"||
     b[0].pin!=="1"||b[1].n!=="N$1")
    throw new Error("les broches placées, et leur net : "+JSON.stringify(u1));
  if(!d.pastilles.some(q=>q.x===X2&&q.y===Y&&q.n==="N$1"))
    throw new Error("la pastille porte son net");
  /* Une pastille en polygone : un L autour de son centre. Rayon inscrit 0,2,
     sommet le plus loin à hypot(1 ; 0,2). */
  V.modele.formes.c1={t:"POLYGON",p:[-0.2,-0.2, 1,-0.2, 1,0.2, 0.2,0.2, 0.2,1, -0.2,1]};
  const l=SIM_IPC.carteEntiere().doc.pastilles.find(q=>q.x===X2&&q.y===Y);
  if(Math.abs(l.r-0.2)>1e-9||Math.abs(l.R-Math.hypot(1,0.2))>1e-9)
    throw new Error("pastille en polygone : "+JSON.stringify(l));
});

/* ==========================================================================
   LE CONTRE-PERÇAGE PART COMME DEPUIS L'ÉDITEUR
   --------------------------------------------------------------------------
   Le modèle porte `cp` sur le perçage (ipc2581_json) : la face, la couche
   à ne pas couper, le moignon résiduel. La simulation le reçoit dans la fiche
   du via (`contre_percage`), AVEC la portée percée — sans elle le serveur ne
   peut rien soustraire ; la vérification de la carte dans `percages[].cp`.
   Ce qui manque au fichier ne part pas : ni portée, ni couche gardée.
   ========================================================================== */
function cpCarteIpc(trou){
  const xm=xm0(), o=padTraversante(0.55);
  const c=carte({
    couches:["Top","In1","In2","Bottom"],
    empilage:[
      {nom:"Top",    seq:1, ep:0.035, type:"CONDUCTOR"},
      {nom:"D1",     seq:2, ep:0.2,   type:"DIELECTRIC", dk:"4.3", df:"0.02"},
      {nom:"In1",    seq:3, ep:0.035, type:"CONDUCTOR"},
      {nom:"D2",     seq:4, ep:0.8,   type:"DIELECTRIC", dk:"4.3", df:"0.02"},
      {nom:"In2",    seq:5, ep:0.035, type:"CONDUCTOR"},
      {nom:"D3",     seq:6, ep:0.2,   type:"DIELECTRIC", dk:"4.3", df:"0.02"},
      {nom:"Bottom", seq:7, ep:0.035, type:"CONDUCTOR"}
    ],
    percages:[Object.assign({x:xm, y:Y, d:0.25, n:0, p:"VIA"},trou||{})],
    pads:o.pads, padstacks:o.padstacks
  });
  c.modele.pistes=[{c:0, n:0, w:W, p:[X1,Y, xm,Y]},
                   {c:1, n:0, w:W, p:[xm,Y, X2,Y]}];
  mdlCharger(c.modele);
  ltPreparer();
  V.net=0;
  SIM.refCle=null; SIM.refAuto=true; SIM.ref=null;
  return xm;
}
const CP_IPC={cote:"dessous", de:3, g:1, res:0.1, prof:0.97, spec:"BD_1A", src:"spec"};

T("contre-perçage : la fiche du via part avec la portée percée et la passe du foret",()=>{
  cpCarteIpc({sa:0, sb:3, cp:CP_IPC});
  const c=mdlContrePercage(V.modele.percages[0]);
  if(!c||!c.complet||c.depart!=="Bottom"||c.garde!=="In1")throw new Error(JSON.stringify(c));
  const v=simSegments().envoi[1].via;
  if(!v||v.layer_from!==0||v.layer_to!==6)throw new Error("portée percée : "+JSON.stringify(v));
  if(JSON.stringify(v.contre_percage)!=='{"cote":"dessous","couche_garde":2,"moignon_residuel_mm":0.1}')
    throw new Error("contre_percage : "+JSON.stringify(v.contre_percage));
  /* la liste des vias du parcours : la portée percée remplace la supposée */
  const L=simViasIpc();
  if(L.length!==1||L[0].layer_from!==0||L[0].layer_to!==6||L[0].portee_supposee||
     !L[0].contre_percage||L[0].contre_percage.couche_garde!==2)
    throw new Error("simViasIpc : "+JSON.stringify(L.map(f=>[f.layer_from,f.layer_to,f.portee_supposee,f.contre_percage])));
});

T("contre-perçage : sans portée, sans couche gardée, ou sans contre-perçage, rien ne change",()=>{
  /* l'option « portée percée de tous les vias » décochée : seul le
     contre-perçage décide ici (l'option a son essai plus bas) */
  const sim=V.sur.sim;
  try{
    simModelesIpcPoser({portees:false});
    /* sans portée déclarée : le serveur ne saurait pas d'où soustraire */
    cpCarteIpc({cp:CP_IPC});
    let v=simSegments().envoi[1].via;
    if("contre_percage" in v||"layer_from" in v)throw new Error("sans portée : "+JSON.stringify(v));
    /* sans couche à ne pas couper : la fiche le dit, rien ne part */
    cpCarteIpc({sa:0, sb:3, cp:{de:3, res:0.1, spec:"BD_1A", src:"spec"}});
    if(mdlContrePercage(V.modele.percages[0]).complet)throw new Error("incomplet");
    v=simSegments().envoi[1].via;
    if("contre_percage" in v||"layer_from" in v)throw new Error("incomplet : "+JSON.stringify(v));
    if(SIM_IPC.carteEntiere().doc.percages[0].cp)throw new Error("incomplet, pas de cp à la vérification");
    /* sans contre-perçage : la fiche d'avant, à l'identique */
    cpCarteIpc({sa:0, sb:3});
    v=simSegments().envoi[1].via;
    if("contre_percage" in v||"layer_from" in v)throw new Error("sans contre-perçage : "+JSON.stringify(v));
    if(mdlContrePercage(V.modele.percages[0])!==null)throw new Error("mdlContrePercage sans cp");
  }finally{if(sim)V.sur.sim=sim;else delete V.sur.sim;}
});

/* ==========================================================================
   LA PORTÉE PERCÉE DE TOUS LES VIAS DÉCLARÉS (option, activée)
   --------------------------------------------------------------------------
   Le serveur ne chiffre un moignon que s'il connaît la portée percée
   (`_moignons`). Seuls les vias contre-percés l'envoyaient ; l'option
   l'envoie pour tout via dont le fichier déclare la portée. Activée par
   défaut depuis le 12/10/2026 ; décochée, la fiche d'avant revient, à
   l'identique (essai précédent).
   ========================================================================== */
T("portée des vias : l'option envoie la portée déclarée, sans contre-perçage",()=>{
  const sim=V.sur.sim;
  try{
    delete V.sur.sim;
    cpCarteIpc({sa:0, sb:3});
    if(simModelesIpc().portees!==true)throw new Error("activée par défaut");
    if(V.sur.sim&&V.sur.sim[V.fichier])throw new Error("au défaut, rien ne s'écrit");
    let v=simSegments().envoi[1].via;
    if(!v||v.layer_from!==0||v.layer_to!==6||"contre_percage" in v)throw new Error("raccord : "+JSON.stringify(v));
    const L=simViasIpc();
    if(L.length!==1||L[0].layer_from!==0||L[0].layer_to!==6||L[0].portee_supposee||"contre_percage" in L[0])
      throw new Error("simViasIpc : "+JSON.stringify(L.map(f=>[f.layer_from,f.layer_to,f.portee_supposee])));
    /* un contre-perçage incomplet : la portée part, la passe du foret non */
    cpCarteIpc({sa:0, sb:3, cp:{de:3, res:0.1, spec:"BD_1A", src:"spec"}});
    v=simSegments().envoi[1].via;
    if(v.layer_from!==0||v.layer_to!==6||"contre_percage" in v)throw new Error("incomplet : "+JSON.stringify(v));
    /* le contre-perçage complet ne change pas */
    cpCarteIpc({sa:0, sb:3, cp:CP_IPC});
    v=simSegments().envoi[1].via;
    if(v.layer_from!==0||v.layer_to!==6||!v.contre_percage||v.contre_percage.couche_garde!==2)
      throw new Error("contre-percé : "+JSON.stringify(v));
    /* une portée que le fichier ne déclare pas ne s'invente pas */
    cpCarteIpc({});
    v=simSegments().envoi[1].via;
    if("layer_from" in v)throw new Error("sans portée déclarée : "+JSON.stringify(v));
    const L2=simViasIpc();
    if(!L2[0].portee_supposee)throw new Error("la portée supposée reste supposée");
    /* une portée sur une couche hors de l'empilage, ou d'une seule couche */
    if(simPorteeTrouIpc({sa:0, sb:0})||simPorteeTrouIpc({sa:0, sb:9})||simPorteeTrouIpc({sa:1}))
      throw new Error("portée incohérente");
    /* décochée : gardée sous le nom du fichier, et un autre fichier ne
       l'hérite pas */
    simModelesIpcPoser({portees:false});
    if(!V.sur.sim||!V.sur.sim[V.fichier]||V.sur.sim[V.fichier].portees!==false)
      throw new Error("gardée sous le nom du fichier : "+JSON.stringify(V.sur.sim));
    const f=V.fichier;
    V.fichier="autre.xml";
    if(!simModelesIpc().portees)throw new Error("l'option suit le fichier");
    V.fichier=f;
    simModelesIpcPoser({portees:true});
    if(V.sur.sim&&V.sur.sim[V.fichier])throw new Error("au défaut, rien ne s'écrit");
  }finally{if(sim)V.sur.sim=sim;else delete V.sur.sim;}
});

/* ==========================================================================
   LES OPTIONS DE MODÈLE : DIÉLECTRIQUE CAUSAL ET MODÈLE DE VIA
   --------------------------------------------------------------------------
   Mêmes choix, mêmes défauts et même envoi que le panneau d'empilage de
   l'éditeur (`simStackup`, editeur-pcb/js/19-simulation.js) : rien par
   défaut, `dielectrique_causal` + `f_ref_dielectrique` quand le
   diélectrique est causal, `modele_via` quand il n'est pas « auto ».
   ========================================================================== */
T("options de modèle : défauts de l'éditeur, rien d'envoyé par défaut",()=>{
  const sim=V.sur.sim;
  try{
    delete V.sur.sim;
    cpCarteIpc({sa:0, sb:3});
    const m=simModelesIpc();
    if(JSON.stringify(m)!=='{"causal":false,"fref":1000000000,"via":"auto","portees":true}')
      throw new Error(JSON.stringify(m));
    const st=simStackupIpc();
    for(const k of ["dielectrique_causal","f_ref_dielectrique","modele_via"])
      if(k in st)throw new Error("envoyé par défaut : "+k);
    if(Object.keys(st).join()!=="layers")throw new Error(Object.keys(st).join());
  }finally{if(sim)V.sur.sim=sim;else delete V.sur.sim;}
});
T("options de modèle : causal, fréquence de fiche et modèle de via partent avec l'empilage",()=>{
  const sim=V.sur.sim;
  try{
    delete V.sur.sim;
    cpCarteIpc({sa:0, sb:3});
    simModelesIpcPoser({causal:true});
    let st=simStackupIpc();
    if(st.dielectrique_causal!==true||st.f_ref_dielectrique!==1e9||"modele_via" in st)
      throw new Error(JSON.stringify(st).slice(-120));
    simModelesIpcPoser({fref:2.5e9, via:"pi"});
    st=simStackupIpc();
    if(st.f_ref_dielectrique!==2.5e9||st.modele_via!=="pi")throw new Error(JSON.stringify(st).slice(-120));
    if(JSON.stringify(V.sur.sim[V.fichier])!=='{"causal":true,"fref":2500000000,"via":"pi"}')
      throw new Error("gardé : "+JSON.stringify(V.sur.sim));
    /* le document de simulation porte cet empilage-là */
    const d=simDocIpc(null,0,{z0:50,f1:1e8,f2:5e9,points:11,fc:1e9,tr:0});
    if(!d.doc||JSON.stringify(d.doc.stackup)!==JSON.stringify(st))
      throw new Error("document : "+JSON.stringify(d.doc.stackup).slice(-120));
    /* non causal : la fréquence ne part plus, mais reste gardée */
    simModelesIpcPoser({causal:false, via:"ligne"});
    st=simStackupIpc();
    if("dielectrique_causal" in st||"f_ref_dielectrique" in st||st.modele_via!=="ligne")
      throw new Error(JSON.stringify(st).slice(-120));
    if(simModelesIpc().fref!==2.5e9)throw new Error("la fréquence de fiche est gardée");
    /* le panneau : les choix cochés, la fréquence désactivée hors causal */
    const h=simModelesIpcForm();
    if(!/id="simViaMIpc"/.test(h)||!/<option value="ligne" selected>/.test(h)||
       !/id="simFrefIpc" value="2,5" disabled/.test(h)||/id="simCausalIpc" checked/.test(h))
      throw new Error(h);
    /* relecture du profil : les valeurs hors norme tombent */
    const r=simModelesIpcRelire({"a.xml":{causal:true,fref:-3,via:"x"},"b.xml":{via:"auto"},"c.xml":"x"});
    if(JSON.stringify(r)!=='{"a.xml":{"causal":true}}')throw new Error(JSON.stringify(r));
    if(simModelesIpcRelire([1,2])!==null||simModelesIpcRelire(null)!==null)throw new Error("relecture");
    /* au défaut, plus rien n'est gardé pour ce fichier */
    simModelesIpcPoser({via:"auto", fref:1e9});
    if(V.sur.sim)throw new Error("tout au défaut : "+JSON.stringify(V.sur.sim));
  }finally{if(sim)V.sur.sim=sim;else delete V.sur.sim;}
});

T("contre-perçage : la vérification de la carte le reçoit comme de l'éditeur",()=>{
  cpCarteIpc({sa:0, sb:3, cp:CP_IPC});
  const p=SIM_IPC.carteEntiere().doc.percages[0];
  if(!p||p.de!=="Top"||p.a!=="Bottom"||JSON.stringify(p.cp)!=='{"cote":"dessous","garde":"In1","res":0.1}')
    throw new Error(JSON.stringify(p));
});

/* ==========================================================================
   Le diagramme de l'œil : ce qui part au serveur, et ce qui en revient
   ========================================================================== */
T("œil : sans gigue, sans diaphonie, sans IBIS, la requête est celle d'avant",()=>{
  const o=simOeilReglages();
  for(const k of ["rj","dj","bruit_v","ber_cible","agresseurs_auto",
                  "ibis_emetteur","ibis_recepteur"])
    if(k in o)throw new Error("champ facultatif envoyé à vide : "+k);
});
T("œil : la gigue, la diaphonie et le fichier IBIS partent quand ils sont saisis",()=>{
  const s=SIM_OEIL.saisie, avant=JSON.stringify(s);
  try{
    s.rj=2e-12; s.xt=true; s.xtSens="meme"; s.ber=1e-15;
    SIM_OEIL.ibis.em={fichier:"u1.ibs", texte:"[Model] OUT", modeles:[{nom:"OUT",type:"Output"}],
                      modele:"OUT", coin:"max"};
    const o=simOeilReglages();
    if(o.rj!==2e-12||o.ber_cible!==1e-15||!o.agresseurs_auto||o.agresseurs_sens!=="meme")
      throw new Error(JSON.stringify(o));
    if(!o.ibis_emetteur||o.ibis_emetteur.coin!=="max"||o.ibis_emetteur.texte!=="[Model] OUT")
      throw new Error("IBIS : "+JSON.stringify(o.ibis_emetteur));
    if("dj" in o||"ibis_recepteur" in o)throw new Error("rien de plus : "+JSON.stringify(o));
    const h=simCorpsOeil();
    for(const id of ["simOeilRj","simOeilDj","simOeilBruit","simOeilBer","simOeilXt",
                     "simOeilIbisMod_em","simOeilIbisCoin_em","simOeilIbis_rx"])
      if(h.indexOf('id="'+id+'"')<0)throw new Error("champ absent : "+id);
  }finally{
    Object.assign(s,JSON.parse(avant)); SIM_OEIL.ibis.em=null;
  }
});
T("œil : les [Model] d'un fichier IBIS se listent avec leur type",()=>{
  const m=simOeilIbisModeles("[IBIS Ver] 5.0\n| [Model] COMMENTE\n[Model] OUT33\n"+
    "Model_type I/O | tampon\n[Pullup]\n0 0\n[Model] IN33\nModel_type Input\n[End]\n");
  if(m.length!==2||m[0].nom!=="OUT33"||m[0].type!=="I/O"||m[1].type!=="Input")
    throw new Error(JSON.stringify(m));
  if(simOeilBer(1e-12)!=="10⁻¹²")throw new Error(simOeilBer(1e-12));
});
T("œil : l'œil statistique, la diaphonie et l'IBIS se rendent",()=>{
  const tau=[], h=[], b=[];
  for(let i=0;i<=128;i++){tau.push(i/64-1);h.push(0.2);b.push(-0.2);}
  const n=128*160;
  SIM_OEIL.res={
    debit:5e9, ui:2e-10, tr:4e-11, mode:"diff", motif:"prbs7", bits:127, seuil:0,
    densite:{nx:128, ny:160, v_haut:0.5, v_bas:-0.5, comptes:new Array(n).fill(1), max:1},
    pire_cas:{tau, haut:h, bas:b},
    mesures:{hauteur_prbs:0.4, largeur_prbs_ui:0.9, hauteur_pire:0.38, largeur_pire_ui:0.85,
             isi_pire:0.01, principal:0.2, niveau_1:0.2, niveau_0:-0.2, v_max_vu:0.3,
             v_min_vu:-0.3, retard:1e-9, violations:0, marge:0.4, marge_pire:0.3,
             hors_limites:0, hauteur_ber:0.3, largeur_ber_ui:0.6, ber_cible:1e-12,
             marge_ber:-0.05},
    gabarit:{id:"x", nom:"essai", fiabilite:"corrobore", fiabilite_texte:"", source:"",
             polygone:[[-0.2,0],[0,0.05],[0.2,0],[0,-0.05]]},
    egalisation:{ctle:null, dfe_v:[], ffe:[1], ffe_principal:0},
    reponse_bit:{dt:1e-11, t0:-1e-10, v:[0,0.2,0]},
    grille:{points:100, df:1e7, f_max:4e10, fenetre:1e-7, h0:1},
    statistique:{niveaux:[1e-6,1e-12], ber_cible:1e-12, tau,
      contours:[{ber:1e-6, hauteur:0.35, largeur_ui:0.7, haut:h, bas:b},
                {ber:1e-12, hauteur:0.3, largeur_ui:0.6, haut:h.map(()=>null), bas:b}],
      baignoire:{tau:tau.slice(32,97).map(t=>t), ber:tau.slice(32,97).map(()=>1e-20)},
      baignoire_v:{v:[0,0.1], ber:[1e-20,1e-3]}, rj_ui:0.01, dj_ui:0, rj_s:2e-12, dj_s:0,
      bruit_v:0, pas_v:1e-3, cases:2048, hypotheses:["bits indépendants"]},
    diaphonie:{agresseurs:[{nom:"SCK", crete_v:0.01, coef:0.01, v:1}], gain_ctle:1,
               crete_totale_v:0.01, note:""},
    ibis:{emetteur:{modele:"OUT33", type:"I/O", coin:"typ", fichier:"u1.ibs", c_comp:3e-12,
                    front_10_90:5e-10, commande:"[Ramp]"},
          pas_s:1e-12, lissage_s:2e-11, v_haut:0.4, v_bas:-0.4, asymetrie:0.1},
    /* ceux de la LIGNE arrivent à part, et doivent se lire aussi */
    avertissements:[], avertissements_ligne:["Plan de référence <rompu> sous la piste"], duree:1
  };
  try{
    const html=simRendreOeil();
    for(const t of ["simOeilContour","simOeilBaignoire","10⁻¹²","SCK","OUT33",
                    "pas à 10⁻¹²","Simulation non linéaire",
                    "Plan de référence &lt;rompu&gt; sous la piste"])
      if(html.indexOf(t)<0)throw new Error("absent du rendu : "+t);
  }finally{SIM_OEIL.res=null;}
});
T("œil : sans broche, boîtier, décalage ni AMI, rien de plus ne part",()=>{
  const s=SIM_OEIL.saisie, avant=JSON.stringify(s);
  try{
    s.mode="diff";
    const o=simOeilReglages();
    for(const k of ["boitier","decalage_n","r_charge_mc","ami_regler"])
      if(k in o)throw new Error("champ facultatif envoyé à vide : "+k);
  }finally{Object.assign(s,JSON.parse(avant));}
});
T("œil : les [Pin] et les [Diff Pin] d'un fichier IBIS se listent",()=>{
  const b=simOeilIbisBroches("[Component] U1\n[Pin] signal_name model_name R_pin L_pin C_pin\n"+
    "A1 DP OUT 0.1 2nH 0.5pF | broche\nA2 DN OUT\nA3 VCC POWER\n"+
    "[Diff Pin] inv_pin vdiff tdelay_typ tdelay_min tdelay_max\nA1 A2 0.1 40ps NA NA\n"+
    "[Model] OUT\n[Algorithmic Model]\nExecutable Linux_gcc_x86_64 tx.so tx.ami\n"+
    "[End Algorithmic Model]\n[End]\n");
  if(b.broches.length!==3||b.broches[0].modele!=="OUT"||b.broches[2].modele!=="POWER")
    throw new Error(JSON.stringify(b.broches));
  if(b.paires.length!==1||b.paires[0].inverse!=="A2"||b.paires[0].tdelay!=="40ps")
    throw new Error(JSON.stringify(b.paires));
  if(!b.ami)throw new Error("[Algorithmic Model] non vu");
});
T("œil : la broche, la paire, le boîtier, le décalage et l'AMI partent quand ils sont choisis",()=>{
  const s=SIM_OEIL.saisie, avant=JSON.stringify(s);
  try{
    const f={fichier:"u1.ibs", texte:"[Model] OUT", modeles:[{nom:"OUT",type:"I/O"}],
             modele:"OUT", coin:"typ", broches:[{nom:"A1",signal:"DP",modele:"OUT"},
             {nom:"A2",signal:"DN",modele:"OUT"},{nom:"A3",signal:"VCC",modele:"POWER"}],
             paires:[{broche:"A1",inverse:"A2",vdiff:"0.1",tdelay:"40ps"}], broche:"A2",
             amiAttendu:true, ami:{fichier:"tx.ami", texte:"(tx)"}};
    SIM_OEIL.ibis.em=f;
    s.mode="simple";
    let o=simOeilReglages();
    if(o.ibis_emetteur.broche!=="A2"||o.ibis_emetteur.ami.fichier!=="tx.ami")
      throw new Error(JSON.stringify(o.ibis_emetteur));
    /* En différentiel, A2 n'est pas la broche d'une paire : elle ne part pas. */
    s.mode="diff"; s.decN=30e-12; s.rmc=25; s.boitier=false; s.amiRegler=true;
    o=simOeilReglages();
    if("broche" in o.ibis_emetteur)throw new Error("broche hors paire : "+o.ibis_emetteur.broche);
    if(o.decalage_n!==30e-12||o.r_charge_mc!==25||o.boitier!==false||!o.ami_regler)
      throw new Error(JSON.stringify(o));
    f.broche="A1";
    if(simOeilReglages().ibis_emetteur.broche!=="A1")throw new Error("paire A1/A2");
    const h=simCorpsOeil();
    for(const id of ["simOeilIbisBroche_em","simOeilAmiX_em","simOeilBoitier","simOeilDecN",
                     "simOeilRmc","simOeilAmiRegler","simOeilAmiFichier"])
      if(h.indexOf('id="'+id+'"')<0)throw new Error("champ absent : "+id);
    if(h.indexOf("A1/A2")<0)throw new Error("la paire n'est pas proposée");
  }finally{
    Object.assign(s,JSON.parse(avant)); SIM_OEIL.ibis.em=null;
  }
});
T("œil 2.2.0 : le modèle et le coin du brin inverse partent en différentiel, choisis",()=>{
  const s=SIM_OEIL.saisie, avant=JSON.stringify(s);
  try{
    const f={fichier:"u1.ibs", texte:"[Model] OUT", modeles:[{nom:"OUT",type:"I/O"},{nom:"OUT2",type:"I/O"}],
             modele:"OUT", coin:"typ", modeleN:"", coinN:"", broches:[], paires:[], broche:""};
    SIM_OEIL.ibis.em=f;
    s.mode="diff";
    let o=simOeilReglages();
    if("modele_n" in o.ibis_emetteur||"coin_n" in o.ibis_emetteur)
      throw new Error("brin inverse envoyé sans choix : "+JSON.stringify(o.ibis_emetteur));
    let h=simCorpsOeil();
    for(const id of ["simOeilIbisModN_em","simOeilIbisCoinN_em"])
      if(h.indexOf('id="'+id+'"')<0)throw new Error("champ absent : "+id);
    f.modeleN="OUT2"; f.coinN="max";
    o=simOeilReglages();
    if(o.ibis_emetteur.modele_n!=="OUT2"||o.ibis_emetteur.coin_n!=="max")
      throw new Error(JSON.stringify(o.ibis_emetteur));
    /* Un modèle qui n'est pas dans le fichier ne part pas. */
    f.modeleN="AUTRE";
    if("modele_n" in simOeilReglages().ibis_emetteur)throw new Error("modèle N hors fichier envoyé");
    /* En mode simple, ni le menu ni les champs. */
    s.mode="simple";
    o=simOeilReglages();
    if("modele_n" in o.ibis_emetteur||"coin_n" in o.ibis_emetteur)
      throw new Error("brin inverse envoyé en mode simple");
    h=simCorpsOeil();
    if(h.indexOf('id="simOeilIbisModN_em"')>=0)throw new Error("menu du brin inverse en mode simple");
  }finally{
    Object.assign(s,JSON.parse(avant)); SIM_OEIL.ibis.em=null;
  }
});
T("œil 2.2.0 : les mutuelles de la paire et les sections du boîtier se disent",()=>{
  const t=simOeilBrocheTexte({broche:"A1", inverse:"A2",
    boitier:{r:0, l:3e-9, c:1.2e-12, source:"[Package Model] PKG (3 section(s))", sections:3},
    boitier_n:{r:0, l:6e-9, c:1e-12, source:"[Package Model] PKG"},
    mutuelle:{r:0, l:3e-9, c:3e-13, k_l:0.5, k_c:0.3, source:"[Package Model] PKG"}});
  for(const x of ["en 3 sections","mutuelles de la paire","3,00 nH","0,30 pF"])
    if(t.indexOf(x)<0)throw new Error("absent : "+x+" — "+t);
});
T("œil : le boîtier, le mode commun de la paire et l'AMI se rendent",()=>{
  const tau=[], h=[], b=[];
  for(let i=0;i<=128;i++){tau.push(i/64-1);h.push(0.2);b.push(-0.2);}
  SIM_OEIL.res={
    debit:1e9, ui:1e-9, tr:1e-10, mode:"diff", motif:"prbs7", bits:127, seuil:0,
    densite:{nx:128, ny:160, v_haut:0.5, v_bas:-0.5, comptes:new Array(128*160).fill(1), max:1},
    pire_cas:{tau, haut:h, bas:b},
    mesures:{hauteur_prbs:0.4, largeur_prbs_ui:0.9, hauteur_pire:0.38, largeur_pire_ui:0.85,
             isi_pire:0.01, principal:0.2, niveau_1:0.2, niveau_0:-0.2, v_max_vu:0.3,
             v_min_vu:-0.3, retard:1e-9, vdiff:0.1, marge_vdiff_prbs:0.1, marge_vdiff_pire:0.09},
    gabarit:null, egalisation:{ctle:null, dfe_v:[], ffe:[1], ffe_principal:0},
    reponse_bit:{dt:1e-11, t0:-1e-10, v:[0,0.2,0]},
    grille:{points:100, df:1e7, f_max:4e10, fenetre:1e-7, h0:1},
    ibis:{emetteur:{modele:"OUT", type:"I/O", coin:"typ", fichier:"u1.ibs", c_comp:1e-12,
                    front_10_90:1e-10, commande:"x", broche:"A1", inverse:"A2", tdelay:4e-11,
                    boitier:{r:0.1, l:2e-9, c:5e-13, source:"[Pin]"},
                    boitier_n:{r:0.2, l:8e-9, c:1e-12, source:"[Package]"},
                    modele_n:"OUT", coin_n:"typ"},
          pas_s:1e-12, lissage_s:2e-11, v_haut:0.4, v_bas:-0.4, asymetrie:0.01, deux_brins:true},
    mode_commun:{continu:0.5, crete_crete:0.08, crete:0.04, rms:0.01, conversion_db:-20,
                 emetteur:{continu:0.5, crete_crete:0.05},
                 courbe:{dt_ui:0.0625, v:[0.5,0.52,0.48,0.5], v_diff:[-0.4,0,0.4,0.4]},
                 hauteur_brute:0.39, hauteur_symetrique:0.41,
                 asymetries:["brin inverse décalé de 40 ps"]},
    ami:{emetteur:{fichier:"tx.ami", modele:"tx", description:"", tronque:false,
                   parametres:[{chemin:"Model_Specific/TX_FFE/Tap/-1", groupe:"specifique",
                                usage:"In", type:"Float", forme:"range", valeur:-0.1,
                                plage:[-0.25,0], liste:null, description:""}]},
         recepteur:null, renvois:[{bout:"émetteur", modele:"OUT", plateforme:"Linux",
                                   bibliotheque:"tx.so", fichier_ami:"tx.ami"}],
         propositions:{notes:["FFE : 3 prises"]}, applique:[],
         note:"Le modèle AMI lui-même n'est PAS exécuté."},
    avertissements:[], duree:1
  };
  try{
    const html=simRendreOeil();
    for(const t of ["broche A1 / inverse A2","8,00 nH","Mode commun (récepteur)","simOeilMcTrace",
                    "paire symétrique","décalé de 40 ps","IBIS-AMI","TX_FFE/Tap/-1","tx.so",
                    "PAS exécuté","Seuil du récepteur","deux brins"])
      if(html.indexOf(t)<0)throw new Error("absent du rendu : "+t);
  }finally{SIM_OEIL.res=null;}
});

T("la rugosité que le fichier déclare part au serveur, et seulement elle",()=>{
  carte();
  let pile=simStackupIpc().layers.filter(c=>c.type==="copper");
  if(pile.some(c=>"rugosite_rms_um" in c||"modele_rugosite" in c))
    throw new Error("un cuivre lisse envoie une rugosité");
  carte({empilage:[
    {nom:"Top",    seq:1, ep:0.035, type:"CONDUCTOR", rug:1.6},
    {nom:"Coeur",  seq:2, ep:0.2,   type:"DIELECTRIC", dk:"4.3", df:"0.02"},
    {nom:"Bottom", seq:3, ep:0.035, type:"PLANE"}]});
  pile=simStackupIpc().layers.filter(c=>c.type==="copper");
  if(pile[0].rugosite_rms_um!==1.6||pile[0].modele_rugosite!=="hammerstad")
    throw new Error("rugosité du dessus : "+JSON.stringify(pile[0]));
  if("rugosite_rms_um" in pile[1])throw new Error("le plan n'en déclare pas");
  carte();
});
/* Le plan DÉCLARÉ lisse (« rug »: 0, ipc2581_json 1.2.0) part avec
   `rugosite_rms_um: 0`, comme le « Lisse déclaré » de l'éditeur : le
   serveur ne lui prête plus la rugosité de la piste. */
T("un plan déclaré lisse dans le fichier part avec rugosite_rms_um: 0",()=>{
  carte({empilage:[
    {nom:"Top",    seq:1, ep:0.035, type:"CONDUCTOR", rug:1.6},
    {nom:"Coeur",  seq:2, ep:0.2,   type:"DIELECTRIC", dk:"4.3", df:"0.02"},
    {nom:"Bottom", seq:3, ep:0.035, type:"PLANE", rug:0}]});
  const pile=simStackupIpc().layers.filter(c=>c.type==="copper");
  if(pile[0].rugosite_rms_um!==1.6)throw new Error("rugosité de la piste : "+JSON.stringify(pile[0]));
  if(pile[1].modele_rugosite!=="hammerstad"||pile[1].rugosite_rms_um!==0)
    throw new Error("plan lisse déclaré : "+JSON.stringify(pile[1]));
  if(!LT.cu[1].rugDecl||LT.cu[0].rugDecl)throw new Error("déclaration : "+JSON.stringify(LT.cu.map(c=>c.rugDecl)));
  carte();
});

/* ==========================================================================
   Les règles que le fichier porte (regles, parseur 1.79) : le classement de
   l'éditeur qui a écrit la carte passe devant la détection, jamais devant un
   choix fait ici ; ses paires partent au serveur et désignent la partenaire ;
   sa rugosité de Huray part avec ses deux paramètres.
   ========================================================================== */
T("les classes du fichier classent les nets avant la détection, la main garde le dernier mot",()=>{
  V.modele={
    nets:["GND","XIN","USB_DP","RF_ANT","SPI_CS","VBAT_SENSE","+5V"],
    regles:{classes:{GND:"Alimentation",XIN:"Horloge",USB_DP:"Rapide",RF_ANT:"Impédance 50Ω",
                     SPI_CS:"Défaut",VBAT_SENSE:"Analogique","+5V":"Rapide"},
            paires:[],contraintes:{},groupes:[],matrice:{}},
    /* la détection dirait autre chose : elle ne doit plus parler */
    natures_nets:{classes:{SPI_CS:"Horloge",XIN:"Lent"},raisons:{SPI_CS:"Motif"}},
    pistes:[],arcs:[],plans:[],pads:[],textes:[],composants:[],percages:[]
  };
  V.parNet=V.modele.nets.map((nom,i)=>({i,nom,pistes:[],arcs:[],plans:[],pads:[],trous:[],longueur:1,couches:new Set([0])}));
  mdlAutoDetecterClassesNets(null,null);
  const nat=V.parNet.map(n=>n.nature).join(",");
  /* GND rangé dans « Alimentation » reste une masse (le nom passe devant,
     comme dans l'éditeur) ; +5V en « Rapide » reste une alimentation ;
     « Impédance 50Ω » est RF ; « Défaut » est Lent, malgré la détection */
  if(nat!=="Masse,Horloge,Rapide,RF,Lent,Analogique,Alimentation")throw new Error("natures : "+nat);
  if(V.parNet[0].classe!=="gnd"||V.parNet[6].classe!=="pwr")throw new Error("familles : "+V.parNet.map(n=>n.classe).join(","));
  if(!/Classe « Horloge » du fichier/.test(V.parNet[1].natureRaison))throw new Error("raison : "+V.parNet[1].natureRaison);
  if(!/Classe « Alimentation » du fichier/.test(V.parNet[0].autoRaison))throw new Error("raison GND : "+V.parNet[0].autoRaison);
  if(mdlClasseFichier("XIN")!=="Horloge"||mdlClasseFichier("INCONNU")!=="")throw new Error("mdlClasseFichier");
  if(mdlNatureDeClasse("USB")!=="Lent"||mdlNatureDeClasse("")!=="")throw new Error("une classe inconnue est Lent, aucune classe ne dit rien");
  /* la main garde le dernier mot, et survit à une nouvelle détection */
  mdlNetPoserNature(4,"RF");
  mdlAutoDetecterClassesNets(null,V.modele.netClasses);
  if(V.parNet[4].nature!=="RF"||!V.parNet[4].natureManuelle)throw new Error("choix manuel perdu");
  mdlNetPoserClasse(2,"pwr");
  if(V.parNet[2].classe!=="pwr")throw new Error("reclassement manuel refusé");
  /* sans règles dans le fichier, rien ne change : la détection reprend */
  delete V.modele.regles;
  mdlAutoDetecterClassesNets(null,null);
  if(V.parNet[4].nature!=="RF"||V.parNet[1].nature!=="Lent")throw new Error("sans règles : "+V.parNet.map(n=>n.nature).join(","));
});

T("classes d'interface : la nature se choisit, revient avec le fichier, part au serveur",()=>{
  for(const k in CLASSES_INTERFACE)
    if(MDL_NATURES_SIGNAL.indexOf(k)<0)throw new Error("nature "+k+" absente du menu");
  if(titreClasse("CAN")!==' title="CAN (ISO 11898)"'||titreClasse("Rapide")!=="")
    throw new Error("info-bulle : "+titreClasse("CAN")+" / "+titreClasse("Rapide"));
  // une classe d'interface écrite par l'éditeur PCB : son nom exact, pas « Lent »
  if(mdlNatureDeClasse("usb hs")!=="USB HS"||mdlNatureDeClasse("ETH 100")!=="ETH 100")
    throw new Error("classe du fichier : "+mdlNatureDeClasse("usb hs")+", "+mdlNatureDeClasse("ETH 100"));
  if(mdlNatureDeClasse("Rapide")!=="Rapide")throw new Error("Rapide : "+mdlNatureDeClasse("Rapide"));
  carte({pistes:[{c:0,n:0,w:W,p:[X1,Y,X2,Y]}]});
  const fichier=V.fichier;
  V.fichier="eth.xml";
  try{
    mdlNetPoserNature(0,"ETH 100");
    if(V.parNet[0].nature!=="ETH 100"||!V.parNet[0].natureManuelle)throw new Error("nature : "+V.parNet[0].nature);
    const mem=JSON.parse(localStorage.getItem("cao.visionneuse.nets.v1.eth.xml")||"null");
    if(!mem||mem.natures["N$1"]!=="ETH 100")throw new Error("mémoire du fichier : "+JSON.stringify(mem));
    if(SIM_IPC.carteEntiere().doc.natures["N$1"]!=="ETH 100")
      throw new Error("envoyée : "+JSON.stringify(SIM_IPC.carteEntiere().doc.natures));
  }finally{
    localStorage.removeItem("cao.visionneuse.nets.v1.eth.xml");
    V.fichier=fichier;
  }
});
T("les paires du fichier partent au serveur devant celles devinées, et nomment la partenaire",()=>{
  const c=carte({nets:["LVDS_P","GND","LVDS_N","AUTRE_P","AUTRE_N"],
                 pistes:[{c:0,n:0,w:W,p:[X1,Y,X2,Y]},{c:0,n:2,w:W,p:[X1,Y+1,X2,Y+1]},
                         {c:0,n:3,w:W,p:[X1,Y+5,X2,Y+5]},{c:0,n:4,w:W,p:[X1,Y+6,X2,Y+6]}]});
  V.modele.regles={classes:{},paires:[{nom:"LVDS",p:"LVDS_P",n:"LVDS_N",zdiff:100},
                                      {nom:"FANTOME",p:"LVDS_P",n:"ABSENT"}],
                   contraintes:{},groupes:[],matrice:{}};
  /* le serveur devine AUTRE_P / AUTRE_N, et redirait LVDS_P avec GND : la
     seconde tombe, LVDS_P étant déjà apparié par le fichier */
  V.modele.natures_nets={classes:{AUTRE_P:"Rapide",AUTRE_N:"Rapide"},paires:[["LVDS_P","GND"],["AUTRE_P","AUTRE_N"]]};
  for(const n of V.parNet)mdlPoserNature(n);
  const pf=simPairesFichierIpc();
  if(JSON.stringify(pf)!==JSON.stringify([{nom:"LVDS",p:"LVDS_P",n:"LVDS_N"}]))
    throw new Error("paires du fichier : "+JSON.stringify(pf));
  const r=SIM_IPC.carteEntiere();
  if(JSON.stringify(r.doc.paires)!==JSON.stringify([["LVDS_P","LVDS_N"],["AUTRE_P","AUTRE_N"]]))
    throw new Error("paires envoyées : "+JSON.stringify(r.doc.paires));
  /* la partenaire : celle du fichier, avant toute devinette sur le nom */
  if(SIM_IPC.partenaire("LVDS_N")!=="LVDS_P"||SIM_IPC.partenaire("GND")!=="")throw new Error("partenaire");
  const p=mdlPaireFichier("LVDS_N");
  if(!p||p.mate!=="LVDS_P"||p.nom!=="LVDS"||p.zdiff!==100)throw new Error("mdlPaireFichier : "+JSON.stringify(p));
  const garde=SIM_ED; global.SIM_ED=SIM_IPC;
  try{
    V.modele.regles.paires[0]={nom:"LVDS",p:"LVDS_P",n:"GND"};   // le fichier a le dernier mot sur le nom
    if(simDiffPartenaireNom("LVDS_P")!=="GND")throw new Error("le fichier doit passer devant le nom");
    delete V.modele.regles;
    if(simDiffPartenaireNom("LVDS_P")!=="LVDS_N")throw new Error("sans fichier, le nom décide");
  }finally{global.SIM_ED=garde;}
  carte();
});

T("la rugosité de Huray du fichier part au serveur avec ses deux paramètres",()=>{
  carte({empilage:[
    {nom:"Top",    seq:1, ep:0.035, type:"CONDUCTOR", rug_huray:{a:0.5,sr:1.5}},
    {nom:"Coeur",  seq:2, ep:0.2,   type:"DIELECTRIC", dk:"4.3", df:"0.02"},
    {nom:"Bottom", seq:3, ep:0.035, type:"PLANE", rug:1.6}]});
  const pile=simStackupIpc().layers.filter(c=>c.type==="copper");
  if(pile[0].modele_rugosite!=="huray"||pile[0].rayon_nodule_um!==0.5||pile[0].rapport_surface!==1.5||"rugosite_rms_um" in pile[0])
    throw new Error("Huray du dessus : "+JSON.stringify(pile[0]));
  if(pile[1].modele_rugosite!=="hammerstad"||pile[1].rugosite_rms_um!==1.6)throw new Error("Rq du plan : "+JSON.stringify(pile[1]));
  carte();
});

/* ==========================================================================
   Dossier méca : les sorties du Draftsman, sans l'éditeur
   ========================================================================== */
T("le Draftsman de l'éditeur sort un PDF à fonte embarquée dans la visionneuse",()=>{
  const ctx={cfg:{format:"A4",societe:"",auteur:"",verifie:"",approuve:""},
             projet:"Essai",docNum:"ESSAI-MECA",rev:"A",date:"2026-10-15",variante:""};
  const F=dfNouvelle(ctx,"Plan mécanique","meca");
  dfTexte(F,"Épaisseur 1,6 mm",30,30,10);
  dfCadre(F,ctx,1,1);
  const pdf=new TextDecoder("latin1").decode(dfPdf([F],{fonte:true}));
  if(!pdf.startsWith("%PDF"))throw new Error("pas un PDF");
  if(!pdf.includes("/FontFile2"))throw new Error("la fonte n'est pas embarquée");
});
T("les arcs du contour se retrouvent sans l'éditeur (commun/export-step.js)",()=>{
  const P=[];
  for(let i=0;i<=8;i++){const a=Math.PI/2*i/8;P.push({x:10+5*Math.cos(a),y:10+5*Math.sin(a)});}
  P.push({x:0,y:15},{x:0,y:0},{x:15,y:0});
  if(ctrSegments(P).filter(s=>s.t==="a").length!==1)throw new Error("arc absent");
});

/* ---------- dossier méca : l'entrée tirée du modèle IPC-2581 ---------- */
function carteMeca(){
  return carte({composants:[
    /* USB au bord gauche, corps donné par le fichier, avec un plot NPTH */
    {ref:"J1",pkg:"USB",c:0,x:2,y:20,r:0,m:0,pads:[],pins:[{num:"1",x:0,y:0}],
     corps:[-2,-3, 2,-3, 2,3, -2,3, -2,-3],hauteur:3.1,props:{PART_NAME:"USB_B"},part:"",val:""},
    /* SOIC dessous, sans contour de boîtier */
    {ref:"U1",pkg:"SOIC8",c:1,x:30,y:20,r:90,m:1,pads:[],
     pins:[{num:"1",x:-2.5,y:-1},{num:"8",x:2.5,y:1}],props:{MPN:"LM358"},part:"LM358",val:""}],
    percages:[{x:5,y:5,d:3.2,p:"NON_PLATED"},{x:3,y:20,d:0.8,p:"NON_PLATED"},{x:10,y:10,d:0.3,p:"PLATED"}]});
}
T("dossier méca, visionneuse : épaisseur de l'empilage quand le fichier ne la donne pas",()=>{
  carteMeca();
  const e=mecaEntreeIpc(V.modele);
  if(Math.abs(e.epaisseur-0.27)>1e-9)throw new Error("épaisseur "+e.epaisseur);
  if(e.contour.length<4||e.contour[1].x!==60)throw new Error("contour "+JSON.stringify(e.contour));
});
T("dossier méca, visionneuse : un NPTH libre est une fixation, celui d'un boîtier non",()=>{
  carteMeca();
  const j=mecaDonnees(mecaEntreeIpc(V.modele),[],{});
  if(j.fixations.length!==1||j.fixations[0].x!==5||j.fixations[0].d!==3.2)throw new Error(JSON.stringify(j.fixations));
});
T("dossier méca, visionneuse : face, corps placé, hauteur du fichier, corps estimé",()=>{
  carteMeca();
  const j=mecaDonnees(mecaEntreeIpc(V.modele),[],{});
  const J1=j.composants.find(c=>c.ref==="J1"), U1=j.composants.find(c=>c.ref==="U1");
  if(J1.face!=="dessus"||J1.hauteur!==3.1||J1.source_hauteur!=="fichier")throw new Error("J1 : "+JSON.stringify(J1));
  const xs=J1.corps.map(p=>p[0]), ys=J1.corps.map(p=>p[1]);
  if(Math.min(...xs)!==0||Math.max(...xs)!==4||Math.min(...ys)!==17||Math.max(...ys)!==23)throw new Error("corps J1 "+JSON.stringify(J1.corps));
  if(!J1.ouverture||J1.ouverture.type!=="bord"||J1.ouverture.bord!=="O")throw new Error("ouverture J1 "+JSON.stringify(J1.ouverture));
  if(U1.face!=="dessous"||!U1.corps_estime)throw new Error("U1 : "+JSON.stringify(U1));
  if(!j.avertissements.some(a=>/^Encombrement estimé.* : U1$/.test(a)))throw new Error(j.avertissements.join(" | "));
});
T("contour du boîtier à l'écran : placé, dans la boîte du composant, absent sans <Outline>",()=>{
  carteMeca();
  const J1=V.parRef.get("J1"), U1=V.parRef.get("U1"), b=J1.boite;
  if(!J1.corpsPl||J1.corpsPl[0]!==0||J1.corpsPl[1]!==17||J1.corpsPl[4]!==4||J1.corpsPl[5]!==23)
    throw new Error("corps placé "+JSON.stringify(J1.corpsPl));
  if(b.x1>0||b.x2<4||b.y1>17||b.y2<23)throw new Error("boîte sans le corps "+JSON.stringify(b));
  if(U1.corpsPl!==null)throw new Error("U1 sans contour : "+JSON.stringify(U1.corpsPl));
});
T("dossier méca, visionneuse : le NPTH d'une empreinte de fixation sans pastille reste sa fixation",()=>{
  carte({composants:[{ref:"MH1",pkg:"MountingHole",c:0,x:30,y:20,r:0,m:0,pads:[],
    pins:[{num:"1",x:-2,y:-2},{num:"2",x:2,y:2}],props:{},part:"",val:""}],
    percages:[{x:30,y:20,d:3.2,p:"NON_PLATED"}]});
  try{
    const j=mecaDonnees(mecaEntreeIpc(V.modele),[],{});
    if(j.fixations.length!==1||j.fixations[0].id!=="MH1"||j.fixations[0].metallise)throw new Error(JSON.stringify(j.fixations));
    if(j.composants.some(c=>c.ref==="MH1"))throw new Error("MH1 compté comme composant");
  }finally{carte();}
});
T("dossier méca, visionneuse : posé sur une couche qui n'est pas du cuivre, la face vient du miroir",()=>{
  carte({couches:["Top","Bottom","Assembly-Bottom"],composants:[{ref:"U5",pkg:"SOIC8",c:2,x:30,y:20,r:0,m:1,pads:[],
    pins:[{num:"1",x:-2,y:-1}],props:{},part:"",val:""}]});
  try{
    const U5=mecaDonnees(mecaEntreeIpc(V.modele),[],{}).composants.find(c=>c.ref==="U5");
    if(U5.face!=="dessous")throw new Error(JSON.stringify(U5));
  }finally{carte();}
});
T("dossier méca, visionneuse : un repère non monté le reste dans le dossier",()=>{
  carteMeca();
  mdlPoserMonte("U1",false);
  try{
    const U1=mecaDonnees(mecaEntreeIpc(V.modele),[],{}).composants.find(c=>c.ref==="U1");
    if(U1.monte!==false)throw new Error(JSON.stringify(U1));
  }finally{
    mdlPoserMonte("U1",true);    // la liste est mémorisée par fichier (localStorage)
    carte();                     // les essais asynchrones partent de la carte par défaut
  }
});

T("fiche de mesure, visionneuse : broches sans pastille rattachée, face dessous en miroir",()=>{
  carteMeca();
  const E=mesEntreeIpc(V.modele), U1=E.composants.find(c=>c.ref==="U1");
  if(!U1||U1.face!=="dessous"||U1.pads.map(p=>p.n).join()!=="1,8")throw new Error(JSON.stringify(U1&&U1.pads));
  const r=mesResoudre(E,"u1-8");
  if(!r.p||r.p.cle!=="U1.8"||r.p.face!=="dessous"||!(r.p.pts.length>=3))throw new Error(JSON.stringify(r));
  if(!mesResoudre(E,"J1").p)throw new Error("J1 n'a qu'une broche : son repère suffit");
  const F=mesFeuilles(E,[{a:"J1",b:"U1.8",type:"Continuité",ech:0}],mecaIpcCtx());
  const txt=F[0].items.filter(it=>it.t==="t").map(it=>it.s);
  if(!txt.some(t=>/^VUE DE DESSOUS/.test(t))||!txt.some(t=>/^DÉTAIL B .*DESSOUS$/.test(t)))throw new Error(txt.join(" | "));
});

T("fiche de mesure, visionneuse : pastille libre en x,xx5 retrouvée sous sa broche, traversante par son perçage",()=>{
  // la forme d'un export de l'éditeur : composants sans pastilles, broches seules, pastilles libres au monde
  carte({padstacks:{P:{trou:0,pad:1.5,pads:[{c:"Top",d:1.5,f:"R",a:0}]}},
         formes:{R:{t:"RECTCENTER",w:1.5,h:0.8}},
         // la broche 1 (2,5 ; 0,4 à 30°, miroir) retombe en 37,63509… : de l'autre côté de l'arrondi que 37,635
         pads:[{x:37.635,y:30.904,ps:"P",n:0},{x:20,y:10,ps:"P",n:1}],
         percages:[{x:20,y:10,d:0.8,p:"PLATED",ps:""}],
         composants:[{ref:"U2",x:40,y:30,r:330,m:1,c:0,pads:[],pins:[{num:"1",x:2.5,y:-0.4,n:0}]},
                     {ref:"J1",x:20,y:10,r:0,m:0,c:0,pads:[],pins:[{num:"1",x:0,y:0,n:1}]}]});
  try{
    const E=mesEntreeIpc(V.modele), p=E.composants[0].pads[0], j=E.composants[1].pads[0];
    const l=Math.max(...p.pts.map(q=>q.x))-Math.min(...p.pts.map(q=>q.x));
    if(l<0.6)throw new Error("U2.1 dessinée en carré de repli ("+l.toFixed(2)+" mm) : sa pastille n'a pas été retrouvée");
    if(p.trou)throw new Error("U2.1 est une CMS");
    if(!j.trou)throw new Error("J1.1 a un perçage métallisé : elle se mesure des deux faces");
  }finally{carte();}
});

T("plans (Draftsman), visionneuse : retrofit coché, liste vide : la feuille vide s'affiche quand même",()=>{
  carteMeca();
  PLN_CHOIX.ret=true;
  try{
    const F=plnIpcFeuilles().find(f=>f.genre==="ret");
    if(!F||!F.items.some(it=>it.t==="t"&&/Aucun composant/.test(it.s)))throw new Error("feuille retrofit vide absente");
  }finally{PLN_CHOIX.ret=null;carte();}
});
T("plans (Draftsman), visionneuse : fiche de mesure et retrofit dans la même fenêtre, cochés d'office",()=>{
  carteMeca();
  V.modele.mesures=[{a:"J1",b:"U1.8",type:"Continuité"}];
  V.modele.retrofit=[{ref:"u1",action:"Remplacer",val:"LM358B"},{ref:"J1",action:"Modifier"}];
  try{
    let t=plnIpcFeuilles().map(f=>f.titre).join("|");
    if(!/Fiche de mesure/.test(t)||!/Retrofit/.test(t))throw new Error(t);
    const F=plnIpcFeuilles().find(f=>f.genre==="ret"), txt=F.items.filter(it=>it.t==="t").map(it=>it.s);
    if(!txt.some(s=>/^DÉTAIL A .*DESSOUS$/.test(s))||!txt.includes("U1 · Remplacer → LM358B")||!txt.includes("LM358")||!txt.includes("SOIC8"))
      throw new Error(txt.join(" | "));
    PLN_CHOIX.mes=false;
    t=plnIpcFeuilles().map(f=>f.titre).join("|");
    if(/Fiche de mesure/.test(t)||!/Retrofit/.test(t))throw new Error("case décochée : "+t);
  }finally{PLN_CHOIX.mes=null;V.modele.mesures=[];V.modele.retrofit=[];carte();}
});

T("plans (Draftsman), visionneuse : fabrication, assemblage dessus et dessous, PDF cherchable",()=>{
  carteMeca();
  const F=plnIpcFeuilles(), t=F.map(f=>f.titre);
  if(t.join("|")!=="Plan de fabrication|Assemblage — face dessus|Assemblage — face dessous")throw new Error(t.join(" | "));
  const g=plnPercages(V.modele);
  if(g.length!==3||g.reduce((a,e)=>a+e.pts.length,0)!==3||g[0].plaque!==true||g[0].d!==0.3)throw new Error(JSON.stringify(g));
  const txt=f=>f.items.filter(it=>it.t==="t").map(it=>it.s);
  for(const s of ["TABLEAU DE PERÇAGE","EMPILAGE","NOTES DE FABRICATION"])
    if(txt(F[0]).indexOf(s)<0)throw new Error("« "+s+" » absent du plan de fabrication");
  if(txt(F[2]).indexOf("U1")<0||txt(F[2]).indexOf("U1 LM358")<0||!/MIROIR/i.test(txt(F[2]).join(" ")))
    throw new Error("assemblage dessous : "+txt(F[2]).join(" | "));
  if(txt(F[1]).indexOf("J1")<0||txt(F[1]).indexOf("U1")>=0)throw new Error("assemblage dessus : "+txt(F[1]).join(" | "));
  const pdf=new TextDecoder("latin1").decode(dfPdf(F,{titre:"t",auteur:"",fonte:false,sujet:"",motsCles:""}));
  if(!pdf.startsWith("%PDF-1.4"))throw new Error("PDF");
  /* empilage sans COPPER : le nombre de couches de cuivre et le nom du fichier viennent de la visionneuse (V), pas de la vue de mesure */
  const emp=V.modele.empilage;
  V.modele.empilage=[];
  try{
    const notes=txt(plnIpcFeuilles()[0]).join(" ");
    if(!/[1-9]\d* couche\(s\) de cuivre/.test(notes)||notes.indexOf("« "+V.fichier+" »")<0)throw new Error(notes);
  }finally{V.modele.empilage=emp;}
});

/* Le même dossier que l'éditeur : ses exports IPC-2581 de banc, relus par la
   chaîne du lecteur (rust/outils/tests/banc_ipc2581_export.rs écrit le modèle,
   le banc de l'éditeur le dossier attendu). Sans eux, l'essai le dit. */
T("dossier méca, visionneuse : sur un export de l'éditeur, les mêmes trous, corps, hauteurs et ouvertures",()=>{
  const dir=path.join(RACINE,"..","editeur-pcb","dist","essai-ipc2581");
  const noms=fs.existsSync(dir)?fs.readdirSync(dir).filter(f=>f.endsWith(".modele.json")).map(f=>f.slice(0,-12))
    .filter(n=>fs.existsSync(path.join(dir,n+".meca.json"))):[];
  if(!noms.length){console.log("      (sauté : lancer le banc de l'éditeur puis cargo test -p outils --test banc_ipc2581_export)");return;}
  const pres=(a,b,q)=>{if(Math.abs(a-b)>0.01)throw new Error(q+" : "+a+" ≠ "+b);};
  const boite=P=>[Math.min(...P.map(p=>p[0])),Math.min(...P.map(p=>p[1])),Math.max(...P.map(p=>p[0])),Math.max(...P.map(p=>p[1]))];
  try{
    for(const n of noms){
      const A=JSON.parse(fs.readFileSync(path.join(dir,n+".meca.json"),"utf8"));
      mdlCharger(JSON.parse(fs.readFileSync(path.join(dir,n+".modele.json"),"utf8")),n+".xml");
      const J=mecaDonnees(mecaEntreeIpc(V.modele),[],{});
      pres(J.carte.epaisseur,A.carte.epaisseur,n+" épaisseur");
      const tri=l=>l.slice().sort((a,b)=>a.x-b.x||a.y-b.y);
      const fa=tri(A.fixations), fj=tri(J.fixations);
      if(fa.length!==fj.length)throw new Error(n+" : "+fj.length+" fixations pour "+fa.length);
      fa.forEach((f,i)=>{pres(fj[i].x,f.x,n+" "+f.id+" x");pres(fj[i].y,f.y,n+" "+f.id+" y");pres(fj[i].d,f.d,n+" "+f.id+" Ø");});
      const parRef=new Map(J.composants.map(c=>[c.ref,c]));
      if(J.composants.length!==A.composants.length)throw new Error(n+" : "+J.composants.length+" composants pour "+A.composants.length);
      for(const a of A.composants){
        const c=parRef.get(a.ref);
        if(!c)throw new Error(n+" : "+a.ref+" absent");
        if(c.face!==a.face)throw new Error(n+" "+a.ref+" face "+c.face);
        const bc=boite(c.corps), ba=boite(a.corps);
        bc.forEach((v,i)=>pres(v,ba[i],n+" "+a.ref+" corps"));
        if(c.corps_estime)throw new Error(n+" "+a.ref+" : corps estimé alors que l'export l'écrit");
        if((c.hauteur==null)!==(a.hauteur==null)||(a.hauteur!=null&&Math.abs(c.hauteur-a.hauteur)>1e-6))
          throw new Error(n+" "+a.ref+" hauteur "+c.hauteur+" ≠ "+a.hauteur);
        const oa=a.ouverture, oc=c.ouverture;
        if(!!oa!==!!oc||(oa&&(oa.type!==oc.type||oa.bord!==oc.bord||oa.face!==oc.face)))
          throw new Error(n+" "+a.ref+" ouverture "+JSON.stringify(oc)+" ≠ "+JSON.stringify(oa));
      }
    }
  }finally{carte();}
});

/* Les fentes (<SlotCavity>) d'un export de l'éditeur : relues avec leur
   longueur et leur angle, dessinées, et au dossier méca (points ouverts, T4). */
T("fentes : lues dans le SlotCavity, dessinées et au dossier méca",()=>{
  const f=path.join(RACINE,"..","editeur-pcb","dist","essai-ipc2581","exemple-1-fentes.modele.json");
  if(!fs.existsSync(f)){console.log("      (sauté : lancer le banc de l'éditeur puis cargo test -p outils --test banc_ipc2581_export)");return;}
  try{
    mdlCharger(JSON.parse(fs.readFileSync(f,"utf8")),"exemple-1-fentes.xml");
    const fe=V.modele.percages.filter(t=>t.l>t.d);
    if(fe.length!==3)throw new Error(fe.length+" fentes relues pour 3");
    const np=fe.find(t=>/NON/i.test(t.p)), pl=fe.find(t=>!/NON/i.test(t.p));
    /* la fente oblique : 30° à l'écran de l'éditeur (y vers le bas) = 330° dans le sens de la norme */
    const ob=fe.find(t=>/NON/i.test(t.p)&&Math.abs(t.r-330)<1e-6);
    if(!ob)throw new Error("fente oblique : angle 330 attendu, vus "+fe.map(t=>t.r).join(", "));
    if(!np||Math.abs(np.l-3)>1e-6||Math.abs(np.d-1)>1e-6)throw new Error("fente NPTH : "+JSON.stringify(np));
    if(!pl||Math.abs(pl.l-1.8)>1e-6||Math.abs(pl.d-0.6)>1e-6)throw new Error("fente métallisée : "+JSON.stringify(pl));
    const E=mecaEntreeIpc(V.modele), t=E.trous.find(h=>h.l);
    if(!t||Math.abs(t.l-3)>1e-6)throw new Error("dossier méca : fente sans longueur : "+JSON.stringify(E.trous));
  }finally{carte();}
});

/* ---------- dossier méca : réglages et fichiers de la visionneuse ---------- */
T("dossier méca, visionneuse : la saisie va dans le modèle (export .json), bornée",()=>{
  carteMeca();
  try{
    mecaIpcRegler("U1","h","1,75");
    mecaIpcRegler("J1","ouv",false);
    mecaIpcRegler("J1","h","1e9");
    mecaIpcRegler("ZZ9","h","2");
    if(JSON.stringify(V.modele.meca)!=='{"h":{"U1":1.75},"ouv":{"J1":false}}')throw new Error(JSON.stringify(V.modele.meca));
    const j=mecaIpcDossier();
    const U1=j.composants.find(c=>c.ref==="U1"), J1=j.composants.find(c=>c.ref==="J1");
    if(U1.hauteur!==1.75||U1.source_hauteur!=="saisie"||J1.ouverture!==null)throw new Error(JSON.stringify([U1,J1]));
    /* « Exporter .json » puis réouverture : les réglages reviennent tels quels */
    const relu=JSON.parse(modeleTexte());
    if(JSON.stringify(relu.meca)!==JSON.stringify(V.modele.meca))throw new Error("export .json : "+JSON.stringify(relu.meca));
    const garde=V.modele; V.modele=relu;
    const U1r=mecaIpcDossier().composants.find(c=>c.ref==="U1");
    V.modele=garde;
    if(U1r.hauteur!==1.75||U1r.source_hauteur!=="saisie")throw new Error("réglage perdu à la réouverture : "+JSON.stringify(U1r));
    V.modele.meca={h:{U1:"x"},ouv:"faux"};
    if(mecaIpcDossier().composants.find(c=>c.ref==="U1").source_hauteur!=="inconnue")throw new Error("réglage abîmé accepté");
  }finally{carte();}
});
T("dossier méca, visionneuse : la hauteur de la LIB, puis le PDF et le JSON du zip (le STEP s'y ajoute à l'export)",()=>{
  carteMeca();
  const garde=MECA_IPC.lib;
  MECA_IPC.lib=[{"Part Name":"","Part Number":"LM358","Maximun Height":"1.75"}];
  try{
    const U1=mecaIpcDossier().composants.find(c=>c.ref==="U1");
    if(U1.hauteur!==1.75||U1.source_hauteur!=="lib")throw new Error(JSON.stringify(U1));
    const f=mecaIpcFichiers();
    if(f.map(x=>x.name.replace(/^.*-/,"")).join()!=="MECA.pdf,MECA.json")throw new Error(f.map(x=>x.name).join());
    if(!new TextDecoder("latin1").decode(f[0].data).startsWith("%PDF"))throw new Error("PDF");
    if(JSON.parse(f[1].text).format!=="web_cao-meca-1")throw new Error("JSON");
  }finally{MECA_IPC.lib=garde;carte();}
});
T("export STEP, visionneuse : carte percée, composants en boîtes, le modèle de la LIB par sa référence",()=>{
  carteMeca();
  const garde=MECA_IPC.lib;
  MECA_IPC.lib=[{"Part Name":"","Part Number":"LM358","Maximun Height":"1.75",
                 "Modèle 3D":"Models/M.stp","Position 3D":"haut=Z+ rot=0 x=0 y=0 z=0"}];
  try{
    const J=stepSceneIpc(), u=J.composants.find(c=>c.ref==="U1");
    if(!u||!u.m3d||u.m3d.nom!=="M.stp")throw new Error("modèle de U1 : "+JSON.stringify(u));
    if(!J.trous.length)throw new Error("aucun trou");
    const mod=stepScene({titre:"MOD",ep:1,contour:[[0,0],[1,0],[1,1],[0,1]],decoupes:[],trous:[],faces:[],composants:[]},
                        {carte:true},{}).texte;
    const r=stepScene(J,{carte:true,dessus:true,dessous:true},{"M.stp":mod});
    if(!r||r.n.modeles!==1||r.n.boites!==J.composants.length-1)throw new Error(JSON.stringify(r&&r.n));
    if(!r.texte.includes("PRODUCT('"+J.titre+"-CARTE'"))throw new Error("carte absente");
  }finally{MECA_IPC.lib=garde;carte();}
});
T("animation 3D, visionneuse : cuivre, pastilles, vias et sérigraphie par face, composants présentés",()=>{
  /* J1 dessus (2 pastilles rondes, net 0 et 1), une piste et un arc du net 0 sur Top, un plan sur Bottom,
     un trait de sérigraphie dessous, un via traversant */
  const ps={P:{pad:1,pads:[{c:"Top",f:"R1",d:1}]}};
  carte({couches:["Top","Bottom","SilkBot"],
    pistes:[{c:0,n:0,w:0.2,p:[1,1,5,1,5,4]},{c:2,n:-1,w:0.15,p:[0,0,3,0]}],
    plans:[{c:1,n:1,g:[{o:[0,0,10,0,10,10,0,10],t:[]}]}],
    formes:{R1:{t:"CIRCLE",d:1}}, padstacks:ps,
    composants:[{ref:"J1",pkg:"USB",c:0,x:20,y:20,r:0,m:0,pins:[],props:{PART_NAME:"USB_B",DESCRIPTION:"Prise USB"},part:"",val:"",
      corps:[-2,-3,2,-3,2,3,-2,3,-2,-3],hauteur:3,
      pads:[{ps:"P",x:-1,y:0,r:0,n:0},{ps:"P",x:1,y:0,r:0,n:1}]}],
    /* le second porte sa portée comme l'écrit le serveur : des INDEX de couche (Top = 0, Bottom = 1) */
    percages:[{x:5,y:5,d:0.3,p:"VIA",ps:"P"},{x:7,y:7,d:0.3,p:"VIA",ps:"P",sa:0,sb:1}]});
  V.modele.arcs=[{c:0,n:0,w:0.2,s:[5,4],e:[5,6],m:[5,5],h:0}];V.couches[0].arcs=V.modele.arcs;
  const garde=MECA_IPC.lib;
  MECA_IPC.lib=[{"Part Name":"USB_B","Description":"Connecteur USB type B","Part Number":""}];
  try{
    const J=ipcAnimDonnees(), D=J.faces[0].cuivre;
    if(D.pistes.filter(s=>s[5]===0).length<4)throw new Error("piste + arc : "+JSON.stringify(D.pistes));
    const fin=D.pistes[D.pistes.length-1];
    if(Math.abs(fin[2]-5)>1e-3||Math.abs(fin[3]-6)>1e-3)throw new Error("arc mal échantillonné : "+fin);
    if(D.pads.length!==2||Math.abs(Math.max(...D.pads[1].map(p=>p[0]))-21.5)>1e-3)throw new Error("pastilles : "+JSON.stringify(D.pads));
    if(D.vias.length!==2||J.faces[1].cuivre.vias.length!==2||D.vias[0][2]!==1||D.vias[0][3]!==0.3)throw new Error("vias : "+JSON.stringify(D.vias));
    if(J.faces[1].cuivre.pistes.length)throw new Error("une piste dessous de trop");
    if(J.faces[1].seri.segs.length!==1||J.faces[0].seri.segs.length)throw new Error("sérigraphie : "+JSON.stringify(J.faces.map(F=>F.seri.segs)));
    const j=J.composants.find(c=>c.ref==="J1");
    if(!j||j.couleur!==0x9ea3a8||j.face!==0)throw new Error("J1 : "+JSON.stringify(j));
    J.vedettes=ipcAnimVedettes(J,["J1"]);
    const v=J.vedettes[0];
    if(J.vedettes.length!==1||v.nom!=="USB_B"||v.desc!=="Connecteur USB type B")throw new Error("vedette : "+JSON.stringify(J.vedettes));
    if(v.nets.join()!=="0")throw new Error("nets allumés (le net 1 n'a pas de piste) : "+v.nets);
    /* la vue éclatée : toutes les couches de cuivre, la portée des vias en rangs, sans la sérigraphie */
    const E=ipcAnimDonnees(true);
    if(J.couches||E.couches.map(c=>c.nom).join()!=="Top,Bottom"||E.couches[0].pistes.length!==D.pistes.length)throw new Error("couches : "+JSON.stringify(E.couches));
    if(E.composants.find(c=>c.ref==="J1").nets.join()!=="0,1")throw new Error("nets de J1 : "+JSON.stringify(E.composants));
    if(JSON.stringify(E.liens)!=="[[5,5,0.3,0,1,-1],[7,7,0.3,0,1,-1]]")throw new Error("perçages : "+JSON.stringify(E.liens));
    globalThis.THREE_CODE=globalThis.THREE_CODE||function(){};   // commun/vendor/three-source.js, hors du banc
    if(anim3dPage(J).split("</script>").length!==3)throw new Error("page");
  }finally{MECA_IPC.lib=garde;carte();}
});
TA("dossier méca, visionneuse : sans serveur, pas de LIB, et la fenêtre le dit",async()=>{
  const garde=global.fetch, lib=MECA_IPC.lib;
  global.fetch=()=>{throw new Error("hors serveur");};
  MECA_IPC.lib=null;
  try{
    await mecaIpcLib();
    if(!MECA_IPC.libKo||!Array.isArray(MECA_IPC.lib)||MECA_IPC.lib.length)throw new Error(JSON.stringify(MECA_IPC));
  }finally{global.fetch=garde;MECA_IPC.lib=lib;MECA_IPC.libKo=false;}
});
T("dossier méca, visionneuse : l'aperçu SVG de la feuille se dessine",()=>{
  carteMeca();
  try{
    const svg=mecaPlan(mecaIpcDossier(),mecaIpcCtx(),null).map(F=>dfSvg(F)).join("");
    if(!/^<svg/.test(svg)||svg.indexOf("Plan mécanique")<0)throw new Error(svg.slice(0,120));
  }finally{carte();}
});

/* ==========================================================================
   LA CASCADE, LA MASSE ET TOUS LES RAILS, SANS SCHÉMA
   --------------------------------------------------------------------------
   J1 (+5V) -> U3, régulateur linéaire 3,3 V -> FB1 (100 mΩ) -> U1, 0,8 A.
   Les broches de masse traversent jusqu'au plan GND du dessous. Tout se lit
   dans la nomenclature : valeur, propriétés, numéros de broche.
   ========================================================================== */
function dcCarteCascadeIpc(){
  const smd={x:0, y:0, r:0, m:0, ps:"SMD"}, th={x:0, y:0, r:0, m:0, ps:"TH"};
  const pad=(b,x,y,pin,n)=>Object.assign({},b,{x:x, y:y, pin:pin, n:n});
  const comp=(ref,val,props,pads)=>({ref:ref, c:0, x:0, y:0, r:0, m:0,
                                      val:val, props:props, pads:pads});
  carte({
    nets:["+5V","GND","+3V3","+3V3_A"],
    piste:{c:0, n:0, w:1, p:[5,10, 20,10]},
    pistes:[{c:0, n:0, w:1, p:[5,10, 20,10]},
            {c:0, n:2, w:1, p:[24,10, 35,10]},
            {c:0, n:3, w:1, p:[38,10, 50,10]}],
    plans:[{c:1, n:1, g:[{o:rect(1,1,59,39), t:[]}]}],
    formes:{rond:{t:"CIRCLE", d:1.4}},
    padstacks:{SMD:{pad:1.4, pads:[{c:"Top", d:1.4, f:"rond"}]},
               TH:{pad:1.4, pads:[{c:"Top", d:1.4, f:"rond"},
                                  {c:"Bottom", d:1.4, f:"rond"}]}},
    composants:[
      comp("J1","CONN",{},[pad(smd,5,10,"1",0), pad(th,5,14,"2",1)]),
      comp("U3","LDO 3.3V",{},[pad(smd,20,10,"1",0), pad(th,22,14,"2",1),
                               pad(smd,24,10,"3",2)]),
      comp("FB1","600R@100MHz",{"DC Resistance":"0.1 Ohm"},
           [pad(smd,35,10,"1",2), pad(smd,38,10,"2",3)]),
      comp("U1","MCU",{"Current Rating":"800mA"},
           [pad(smd,50,10,"1",3), pad(th,50,14,"2",1)])
    ]
  });
  ltPreparer();
  SIM_IPC.dcOublier();
  SIM_IPC.dcMasse(false);
}

TA("chute DC, visionneuse : le rail suit la ferrite, le régulateur est une source",async()=>{
  dcCarteCascadeIpc();
  const r=await SIM_IPC.dcImporterSchema("+3V3");
  if(!r.ok)throw new Error("import refusé : "+r.erreur);
  if(r.nets.join()!=="+3V3,+3V3_A")throw new Error("nets : "+r.nets);
  const B=SIM_IPC.dcBornes();
  const src=B.filter(b=>b.role==="source"), chg=B.filter(b=>b.role==="charge");
  if(src.length!==1||src[0].compRef!=="U3"||Math.abs(src[0].valeur-3.3)>1e-9)
    throw new Error("source : "+JSON.stringify(src.map(b=>[b.nom,b.valeur])));
  if(chg.length!==1||chg[0].compRef!=="U1"||Math.abs(chg[0].valeur-0.8)>1e-9)
    throw new Error("charge : "+JSON.stringify(chg.map(b=>[b.nom,b.valeur])));
  const p=SIM_IPC.cuivreDC();
  if(p.erreur)throw new Error(p.erreur);
  if(p.liaisons.length!==1||p.liaisons[0].repere!=="FB1"||
     Math.abs(p.liaisons[0].resistance-0.1)>1e-12)
    throw new Error("liaison : "+JSON.stringify(p.liaisons));
  if(p.liaisons[0].a.net!=="+3V3"||p.liaisons[0].b.net!=="+3V3_A")
    throw new Error("sens de FB1");
  if(p.polygones.some(g=>g.net==="GND"))throw new Error("la masse sans la case");
  if(p.sources[0].composant!=="U1")throw new Error("le composant de la charge");
});

TA("chute DC, visionneuse : l'entrée du régulateur tire le courant de sa sortie",async()=>{
  dcCarteCascadeIpc();
  const r=await SIM_IPC.dcImporterSchema("+5V");
  if(!r.ok)throw new Error("import refusé : "+r.erreur);
  const chg=SIM_IPC.dcBornes().filter(b=>b.role==="charge");
  if(chg.length!==1||chg[0].compRef!=="U3"||chg[0].provenance!=="cascade")
    throw new Error("charge : "+JSON.stringify(chg.map(b=>[b.nom,b.provenance])));
  /* LDO : Iin = Iout */
  if(Math.abs(chg[0].valeur-0.8)>1e-9)throw new Error("Iin = "+chg[0].valeur);
  const src=SIM_IPC.dcBornes().filter(b=>b.role==="source");
  if(src.length!==1||src[0].compRef!=="J1"||src[0].valeur!==5)
    throw new Error("source : "+JSON.stringify(src.map(b=>[b.nom,b.valeur])));
  const p=SIM_IPC.cuivreDC();
  if(!p.notes.some(t=>/entrée de régulateur, linéaire/.test(t)))
    throw new Error("note de cascade absente");
});

TA("chute DC, visionneuse : sortie de régulateur inconnue, son entrée est comptée par excès",async()=>{
  /* Un découpage dont ni la fiche ni le net de sortie ne disent la tension : Vout = 0
     donnait Iin = 0, « aucun consommateur ». */
  const pad=(pin,net,x)=>({pin:pin, net:net, couche:0, q:{x:x, y:0, d:1}});
  const ctx={estRail:n=>/VDD|\+/.test(n), comps:[
    {ref:"U3", comp:{ref:"U3", mpn:"TPS54331", pinNames:{1:"VIN",3:"VOUT"}}, specs:{estSource:true},
     pads:[pad("1","+5V",0),pad("3","VDD_CORE",4)]},
    {ref:"U1", comp:{ref:"U1", pinNames:{}}, specs:{estCharge:true,courant:0.8}, pads:[pad("1","VDD_CORE",20)]}]};
  const g=simDCGroupeIpc(ctx,"+5V",new Set());
  if(g.charges.length!==1||Math.abs(g.charges[0].valeur-0.8)>1e-9)
    throw new Error("0,8 A attendus : "+JSON.stringify(g.charges.map(b=>[b.nom,b.valeur]))+" "+g.notes.join(" / "));
  if(!g.notes.some(t=>/tension de sortie inconnue/.test(t)))throw new Error("à dire dans une note : "+g.notes);
});

T("chute DC, visionneuse : une pastille étroite injecte sur sa vraie boîte",()=>{
  dcCarteIpc();
  dcBorneIpc("source",10,20);dcBorneIpc("charge",50,20);
  if(SIM_IPC.dcBornes().length!==2)throw new Error("deux bornes attendues");
  const garde=V.modele.formes;
  try{
    V.modele.formes=Object.assign({},garde,{ETROITE:{t:"RECTCENTER",w:0.3,h:1.5}});
    const b=SIM_IPC.dcBornes()[1];
    b.d=1.5; b.q={forme:"ETROITE", x:b.x, y:b.y, rot:0, mir:0, d:1.5};
    const o=SIM_IPC.cuivreDC().sources[0].boite;
    if(Math.abs(o[2]-o[0]-0.3)>1e-9||Math.abs(o[3]-o[1]-1.5)>1e-9)throw new Error("0,3 × 1,5 attendu : "+o);
  }finally{V.modele.formes=garde;SIM_IPC.dcOublier();}
});

TA("chute DC, visionneuse : la masse rend le courant par les broches du composant",async()=>{
  dcCarteCascadeIpc();
  await SIM_IPC.dcImporterSchema("+3V3");
  SIM_IPC.dcMasse(true);
  try{
    const p=SIM_IPC.cuivreDC();
    if(p.erreur)throw new Error(p.erreur);
    if(p.nets.indexOf("GND")<0)throw new Error("nets : "+p.nets);
    const ret=p.sources.filter(s=>s.net==="GND");
    if(ret.length!==1||ret[0].composant!=="U1"||Math.abs(ret[0].courant-0.8)>1e-9)
      throw new Error("retour : "+JSON.stringify(ret));
    const zero=p.references.filter(s=>s.net==="GND");
    if(zero.length!==1||zero[0].composant!=="U3"||zero[0].tension!==0)
      throw new Error("référence de masse : "+JSON.stringify(zero));
    if(!p.polygones.some(g=>g.net==="GND"))throw new Error("pas de cuivre de masse");
    /* LA MASSE ROGNÉE AU RAIL : le cuivre du rail s'arrête vers y = 10,7 mm ;
       le plan GND (jusqu'à y = 39) ne garde que ses 5 mm autour. */
    const yMax=Math.max(...p.polygones.filter(g=>g.net==="GND")
                         .map(g=>Math.max(...g.vertices.map(v=>v[1]))));
    if(!(yMax<16))throw new Error("masse non rognée : y max "+yMax);
    if(!p.notes.some(t=>/Masse : seul son cuivre à moins de 5 mm/.test(t)))
      throw new Error("note de rognage absente");
    if(!p.vias.some(v=>v.net==="GND"))throw new Error("pas de tube de masse");
    const reperes=p.vias.map(v=>v.repere);
    if(new Set(reperes).size!==reperes.length)throw new Error("tubes en double : "+reperes);
  }finally{SIM_IPC.dcMasse(false);}
});

TA("chute DC, visionneuse : tous les rails, un groupe par rail, bornes rendues",async()=>{
  dcCarteCascadeIpc();
  const rails=await SIM_IPC.dcRails();
  const noms=rails.map(r=>r.nets.join(" → "));
  if(noms.join(" | ")!=="+3V3 → +3V3_A | +5V")throw new Error("rails : "+noms.join(" | "));
  SIM_IPC.dcChoisir("source"); simDCClic(5,10);
  const e=SIM_IPC.dcEtat();
  await SIM_IPC.dcImporterSchema("+5V");
  SIM_IPC.dcRestaurer(e);
  const B=SIM_IPC.dcBornes();
  if(B.length!==1||B[0].nom!=="J1.1")throw new Error("bornes rendues : "+B.map(b=>b.nom));
});

TA("chute DC, visionneuse : le bouton d'import dit d'où viennent les bornes",async()=>{
  if(SIM_IPC.dcImporterNom!=="⚡ Des composants")throw new Error(SIM_IPC.dcImporterNom);
});

T("pastille d'un composant posé dessous : la forme tourne comme sa position",()=>{
  const m0=V.modele;
  try{
    V.modele=Object.assign({},m0,{couches:["Top"],padstacks:{P:{pads:[{c:"Top",d:1,f:"R"}]}}});
    const u=0.5, w=0.2;                       // un sommet de la forme, dans le repère de la pastille
    for(const [hm,pm] of [[true,false],[false,true],[true,true],[false,false]]){
      const hote={x:10,y:5,r:30,m:hm,c:0}, pad={x:2,y:1,r:20,m:pm,ps:"P"};
      const out=[];mdlPadPlace(pad,hote,[{}],out);
      const q=out[0], a=q.rot*Math.PI/180, k=q.mir?-1:1;
      const vu={x:q.x+Math.cos(a)*k*u-Math.sin(a)*w, y:q.y+Math.sin(a)*k*u+Math.cos(a)*w};
      // le même sommet par le corps : pastille dans le composant, puis composant sur la carte
      const b=mdlPlacer(pm?-u:u,w,pad.x,pad.y,pad.r,false), vrai=mdlPlacer(b.x,b.y,hote.x,hote.y,hote.r,hm);
      if(Math.hypot(vu.x-vrai.x,vu.y-vrai.y)>1e-9)
        throw new Error("miroir composant "+hm+", pastille "+pm+" : "+JSON.stringify([vu,vrai]));
    }
  }finally{V.modele=m0;}
});

T("simParseResistance : la tolérance après un blanc ne change pas la valeur",()=>{
  const cas={"4.7k 1%":4700,"2.2M 5%":2.2e6,"0.47R 1%":0.47,"4K7":4700,"R47":0.47,"10":10};
  for(const v in cas){
    const r=simParseResistance(v);
    if(!(Math.abs(r-cas[v])<=1e-9*cas[v]))throw new Error(v+" → "+r+" au lieu de "+cas[v]);
  }
});

T("ltZ0 triplaque : Wheeler 1978, le chiffre du solveur, aussi hors IPC-2141A",()=>{
  // rust/ligne_mom : _z_air_triplaque(w, t, b) / sqrt(4,3)
  for(const [w,b,t,z] of [[0.5,0.4,0.035,23.36422862789895],[0.1,0.2,0.035,35.710662990321495],
                          [0.06,0.6,0.035,75.64880331304208],[0.2,0.3,0,40.975872770984545]]){
    const r=ltZ0({kind:"strip",h:b/2,b:b,t:t,er:4.3},w);
    if(!(Math.abs(r-z)<1e-9*z))throw new Error("w="+w+" b="+b+" : "+r+" au lieu de "+z);
  }
});

/* --------------------------------------------------------------------------
   AUDIT DES SIMULATIONS : un essai par correction, chacun échoue sans elle.
   -------------------------------------------------------------------------- */
T("bus : « Remplir » ajoute les nets qui relient deux composants, horloge reconnue, sans doublon", function(){
  const ed=global.SIM_ED, garde={clocks:SIM_BUS.clocks,datas:SIM_BUS.datas,protocole:SIM_BUS.protocole};
  try{
    /* simInit sans conteneur ne fait que désigner l'adaptateur de l'outil */
    simInit({netsEntreComposants:(a,b)=>a==="U1"&&b==="U2"?["MOSI","CLK_SPI","MISO"]:[]},null);
    SIM_BUS.clocks=[];SIM_BUS.datas=[];SIM_BUS.protocole="spi";
    if(simBusRemplirDepuis("U1","U2")!==3)throw new Error("3 nets attendus");
    if(SIM_BUS.clocks.join()!=="CLK_SPI"||SIM_BUS.datas.join()!=="MOSI,MISO")
      throw new Error("classement : horloges "+SIM_BUS.clocks+" ; données "+SIM_BUS.datas);
    if(simBusRemplirDepuis("U1","U2")!==0||SIM_BUS.datas.length!==2)throw new Error("un second clic ne doit rien doubler");
    if(simBusRemplirDepuis("U1","U1")!==0||simBusRemplirDepuis("U1","")!==0)throw new Error("deux composants distincts exigés");
    if(!/id="simBusRemplir"/.test(simCorpsBus()))throw new Error("le bouton manque au panneau");
  }finally{simInit(ed,null);Object.assign(SIM_BUS,garde);}
});
T("bus SPI : au retour (MISO) le retard d'horloge s'ajoute au maintien", function(){
  const garde=SIM_IPC.busNetFlight;
  /* horloge 150 mm (1000 ps), données 10 mm (67 ps) */
  SIM_IPC.busNetFlight=n=>n==="SCK"?{len:150,tflight:1000,psmm:6.67}
                                   :{len:10,tflight:67,psmm:6.67};
  try{
    simInit(SIM_IPC, document.createElement("div"));
    Object.assign(SIM_BUS,{protocole:"spi",clocks:["SCK"],datas:["MISO","MOSI"],
      dataClockMap:{},freqMhz:10,tsu:2,th:0.5,tcoMin:0.5,tcoMax:5});
    simBusCalculer();
    const miso=SIM_BUS.result.signals.find(x=>x.net==="MISO");
    let mosi=SIM_BUS.result.signals.find(x=>x.net==="MOSI");
    /* 10 MHz : la donnée ne change qu'une demi-période (50 000 ps) après la capture.
       retour : 50000 + 1000 + 67 + 500 - 500 ; aller : 50000 + 67 - 1000 + 500 - 500 */
    if(miso.slackHPs!==51067)throw new Error("maintien MISO "+miso.slackHPs+" ps au lieu de +51067");
    if(miso.status!=="ok")throw new Error("MISO ne viole rien : "+miso.status);
    if(mosi.slackHPs!==49067||mosi.status!=="ok")
      throw new Error("maintien MOSI "+mosi.slackHPs+" ps au lieu de +49067");
    /* sur le même front (une donnée par cycle), la donnée arrivée 933 ps trop tôt viole */
    SIM_BUS.protocole="custom"; simBusCalculer();
    mosi=SIM_BUS.result.signals.find(x=>x.net==="MOSI");
    if(mosi.slackHPs!==-933||mosi.status!=="hold_violation")
      throw new Error("même front : violation de maintien attendue : "+mosi.slackHPs);
    /* le bouton propose ce qu'il FAUT (933 ps / 6,67 = 139,88 mm), pas le centrage */
    if(mosi.action.indexOf("+"+mosi.meanderNeededMm+" mm")<0||mosi.meanderNeededMm>200)
      throw new Error("le serpentin proposé doit être le nécessaire : "+mosi.action);
    /* un SPI à 100 kHz se calcule à 100 kHz */
    SIM_BUS.freqMhz=0.1; simBusCalculer();
    if(SIM_BUS.result.summary.Tcyc!==10000)
      throw new Error("Tcyc à 100 kHz : "+SIM_BUS.result.summary.Tcyc+" ns au lieu de 10000");
  }finally{
    SIM_IPC.busNetFlight=garde;
    Object.assign(SIM_BUS,{clocks:[],datas:[],result:null,freqMhz:100});
  }
});

T("chute DC : le pourcentage se rapporte à la consigne du rail de la borne", function(){
  const res={bornes:[
    {role:"tension",consigne:5,net:"+5V",repere:"J1.1",tension:5,chute:0},
    {role:"tension",consigne:3.3,net:"+3V3",repere:"U1.2",tension:3.3,chute:0},
    {role:"courant",consigne:1,net:"+3V3",chute:0.2,repere:"U2.1",tension:3.1},
    {role:"courant",consigne:1,net:"+5V",chute:0.21,repere:"U3.1",tension:4.79}],
    pire_par_net:{},vias:[]};
  const garde=SIM.dcBudget;
  SIM.dcBudget={chute:5, dt:10, via:null, densite:null};
  try{
    /* 200 mV sur 3,3 V = 6,06 % : hors budget, et pire que 210 mV sur 5 V (4,2 %) */
    const v=simVerdictDC(res);
    if(v.indexOf("Hors budget")<0||v.indexOf("6,06 % de 3,30 V")<0||v.indexOf("U2.1")<0)
      throw new Error("verdict : "+v.replace(/<[^>]+>/g," "));
    const t=simTableauBornes(res);
    if(t.indexOf("6,06 %")<0||t.indexOf("4,20 %")<0)
      throw new Error("tableau des bornes : "+t.replace(/<[^>]+>/g," "));
  }finally{SIM.dcBudget=garde;}
});

T("simValeurFarads : blanc avant l'unité, mu grec, suffixe collé", function(){
  const pres=(a,b)=>Math.abs(a-b)<=1e-9*b;
  for(const [txt,v] of [["10 µF",10e-6],["4.7 uF 16V",4.7e-6],["100 nF/50V",100e-9],
                        ["10μF",10e-6],["10uF,X7R",10e-6],["4n7",4.7e-9],["10V 1uF",1e-6]])
    if(!pres(simValeurFarads(txt),v))
      throw new Error(JSON.stringify(txt)+" → "+simValeurFarads(txt)+" au lieu de "+v);
  for(const txt of ["10k","10 m","100nH","5mA","104",""])
    if(simValeurFarads(txt)!==0)
      throw new Error(JSON.stringify(txt)+" n'est pas une capacité : "+simValeurFarads(txt));
});

T("fiche d'impédance : le masque que le serveur a compté est dit compté", function(){
  const seg={z0:46.8,h:0.21,topo:"micro",longueur:40,largeur:0.4,couche:0,er:4.3,
             tan_delta:0.02,cuivre:0.035,eps_eff:3.455,plan_bas:"Inner 1"};
  const avec=simSection({segments:[Object.assign({masque:{epaisseur:0.025,epsilon_r:3.8}},seg)]});
  if(avec.indexOf("non comptés")>=0||avec.indexOf("Masque de soudure compté : 25 µm")<0)
    throw new Error("avec masque : "+avec.replace(/<[^>]+>/g," "));
  if(simSection({segments:[seg]}).indexOf("non comptés")<0)
    throw new Error("sans masque rendu par le serveur, la réserve reste");
});

T("simNb(null) est un tiret, et le bilan RF tient sans limite de validité", function(){
  if(simNb(null)!=="—"||simNb("")!=="—")throw new Error("simNb(null) → "+simNb(null));
  if(simNb(0)!=="0,00")throw new Error("simNb(0) → "+simNb(0));
  const b={f:2.4e9,s21_db:-1,s11_db:-10,s22_db:-10,zin:[50,0],zin_cible:[50,0],
           zout:[50,0],perte_desadaptation_db:0.1,perte_dissipee_db:0.5};
  /* f_max infini chez le serveur → null dans le JSON, limites vides */
  const h=simRfBilan({bilan:b,validite:{f_max:null,limites:[],k0h:0}});
  if(h.indexOf("Validité")>=0)throw new Error("pas de ligne Validité sans limite");
});

T("lecture des valeurs : 3P3V, 3V3, 5VDC, code boîtier en tête, 330E", function(){
  const egal=(nom,a,b)=>{if(a!==b)throw new Error(nom+" → "+a+" au lieu de "+b);};
  egal("simDCTensionNet(3P3V)",simDCTensionNet("3P3V"),3.3);
  egal("simDCTensionNet(VDD_1P8V)",simDCTensionNet("VDD_1P8V"),1.8);
  egal("simDCTensionNet(+3V3)",simDCTensionNet("+3V3"),3.3);
  egal("simDCTensionNet(+12V)",simDCTensionNet("+12V"),12);
  egal("pcbParseVolt(3V3)",pcbParseVolt("3V3"),3.3);
  egal("pcbParseVolt(5VDC)",pcbParseVolt("5VDC"),5);
  egal("pcbParseVolt(3.3V)",pcbParseVolt("3.3V"),3.3);
  egal("pcbParseVolt(500mV)",pcbParseVolt("500mV"),null);
  egal("simParseResistance(0402 10k)",simParseResistance("0402 10k"),10000);
  egal("simParseResistance(0402)",simParseResistance("0402"),null);
  egal("simParseResistance(330E)",simParseResistance("330E"),330);
  egal("simParseResistance(4E7)",simParseResistance("4E7"),4.7);
  egal("simParseResistance(4k7)",simParseResistance("4k7"),4700);
});

/* ---- restes de l'audit des simulations ---- */
T("crosstalk : un FEXT plafonné à 50 % par le serveur (fext_sature) est dit plafonné", function(){
  const cpl=sur=>Object.assign({agresseur:"CLK", victime:"VIC", rang:1, confirmee:true,
    k_total:0.2, kb_max:0.1, next:0.05, next_db:-26, fext:0.5, fext_db:-6,
    td_ps:250, sature:false, fext_sature:true, longement:300, distance:0.1,
    resolution_next:1, cote:"gauche", nom_couche:"Top"},sur||{});
  const R=sat=>({principal:"CLK", longueur:300, carte:"banc", t_r:1e-10,
    source_tr:"saisi", classe:"Rapide", couples:[cpl({fext_sature:sat})],
    carte_chaleur:{axe:[0,300], lignes:[], max:0.05, zones:[], espacements:{}},
    risques:[], actions:[], graves:[], avertissements:[],
    etape0:{candidats:[]}, reglages:{seuil_db:-40}});
  const memeRes=SIM_XT.res, memeCarte=SIM_XT.carte.res;
  try{
    for(const sat of [true,false]){
      const r=R(sat); SIM_XT.res=r;
      const vues={fiche:simXtResume(r), tableau:simXtTableauCouples(r),
                  rapport:simXtRapportTexte(r)};
      SIM_XT.carte.res={bilan:{diaphonie:{t_r:1e-10, paires:[Object.assign(cpl({fext_sature:sat}),
        {couche:"Top", longueur:300, ecart:0.1, statut:"rouge"})]}}, notes:[]};
      vues.carte=simXtCarteFiche();
      for(const k in vues)
        if(/plafonn/.test(vues[k])!==sat)
          throw new Error(k+" : « plafonné » "+(sat?"absent":"présent à tort"));
    }
  }finally{SIM_XT.res=memeRes; SIM_XT.carte.res=memeCarte;}
});

T("Z différentielle : les avertissements du serveur sont dans la fiche, pas seulement dans l'onglet Impédance", function(){
  const meme=SIM.res;
  try{
    SIM.res={f_centre:1e9, reference_nets:["GND"], segments:[],
      avertissements:["PLAN ARROSÉ NON COUSU sur 1 bord(s) de section <b>"],
      couplage:{sections:[], temps_montee:70e-12, temps_montee_source:"", voisinage:12,
        longements:1, hypotheses:[],
        paires:[{couche:0, nom_couche:"Top", net:"USB_DP", net_voisin:"USB_DM",
          longueur:25, ecart:0.25, ecart_min:0.25, largeur:0.25, largeur_voisine:0.25,
          troncons:1, deux_cotes:false, differentielle:true, raison:"", topo:"micro",
          h:0.2, er:4.3, z_diff:99.3, z_commune:32.5, z_impair:49.7, z_pair:65.0,
          eps_eff_impair:3.17, eps_eff_pair:3.58, cote:"gauche", z0:57.1, z0_voisine:57.1,
          k_c:0.104, k_l:0.163, k_arriere:0.067, k_avant:-0.030, next:0.067, fext:-0.065,
          sature:true, longueur_saturation:5.7, retard:1.5e-10}]}};
    const h=simFicheDiff();
    if(h.indexOf("PLAN ARROSÉ NON COUSU")<0)throw new Error("avertissement absent de la fiche");
    if(h.indexOf("section <b>")>=0)throw new Error("avertissement non échappé");
  }finally{SIM.res=meme;}
});

T("œil : une grandeur que le serveur a mise à null est un tiret, pas « 0 »", function(){
  if(simOeilV(null)!=="—"||simOeilT(null)!=="—")
    throw new Error("simOeilV(null) → "+simOeilV(null)+", simOeilT(null) → "+simOeilT(null));
  if(simOeilV(0)==="—"||simOeilT(0)!=="0")throw new Error("zéro reste un nombre");
});

T("lecture des valeurs : rail négatif en valeur absolue, faux amis, V3P3, µ grec, meg", function(){
  const egal=(nom,a,b)=>{if(a!==b)throw new Error(nom+" → "+a+" au lieu de "+b);};
  /* LE MODULE, exprès : chute, pourcentage et puissance se comptent en valeur
     absolue sur un rail négatif (voir simDCTensionNet). */
  egal("simDCTensionNet(-12V)",simDCTensionNet("-12V"),12);
  egal("simDCTensionNet(-5V)",simDCTensionNet("-5V"),5);
  for(const n of ["VEE","V-","USB_D-","IN-","RS485-"])
    egal("simDCTensionNet("+n+")",simDCTensionNet(n),null);
  /* un 7905 : sortie sur « -5V », Vout 5 V au catalogue — reste une sortie */
  egal("rôle d'un régulateur négatif",
       simDCRoleRegulateur({ref:"U1"},{type:""},{estSource:true,voltOut:5},"","-5V"),"sortie");
  egal("simDCTensionNet(V3P3)",simDCTensionNet("V3P3"),3.3);
  egal("simDCTensionNet(V1P8_AUX)",simDCTensionNet("V1P8_AUX"),1.8);
  egal("simDCTensionNet(REV2P1)",simDCTensionNet("REV2P1"),null);
  egal("pcbParseCourant(500 μA)",pcbParseCourant("500 μA"),500e-6);
  egal("pcbParseCourant(500 µA)",pcbParseCourant("500 µA"),500e-6);
  egal("pcbParseCourant(20mA)",pcbParseCourant("20mA"),0.02);
  egal("simRfValeurSI(1meg)",simRfValeurSI("1meg","R"),1e6);
  egal("simRfValeurSI(1MEG)",simRfValeurSI("1MEG","R"),1e6);
  egal("simRfValeurSI(10m)",simRfValeurSI("10m","R"),0.01);
  egal("simRfValeurSI(10μF)",simRfValeurSI("10μF","C"),10*1e-6);
});

/* ==========================================================================
   RELECTURE DES PARTIES JAMAIS RELUES : retour, chute DC, bus, PDN, registre
   ========================================================================== */
const sansBalise=h=>String(h).replace(/<[^>]+>/g,"");

T("retour : un bilan sans f₀ ni front ne fait pas tomber la fiche", function(){
  /* `resHF` était lu avant sa déclaration (ReferenceError) */
  const h=simRetourNotes([{bilan_sante:{f0_hz:0,f_fondamentale:0,temps_montee:1e-10,
    score_reconstruction_pct:90,verdict:"ok",f_knee:3.5e9},retour:{},modelise:{}}]);
  if(h.indexOf("Bilan de santé")<0)throw new Error("bilan absent : "+sansBalise(h));
});

T("retour : le bilan d'impact n'écrit que ce que le serveur a chiffré", function(){
  const via={retour:{vias:[{retenu:true,distance_mm:1.0,part:1}],retenus:1,statut:"optimal",
    rayon_optimal_mm:1.8},modelise:{inductance_nH:0.3}};
  /* sans `impact_retour`, pas de valeurs d'usine (35 ps, 0,300 nH, +60 dB) */
  let h=sansBalise(simRetourNotes([via]));
  if(/Bilan d'impact|35,0 ps|60,0 dB/.test(h))throw new Error("bloc inventé : "+h);
  /* marge CEM non chiffrée : dite, pas remplacée par +60 dB */
  h=sansBalise(simRetourNotes([Object.assign({},via,{impact_retour:{statut:"optimal",tr_s:1e-10,
    fknee_hz:3.5e9,distance_retour_mm:1.0,l_boucle_nh:0.31,z_knee_ohm:6.8,ground_bounce_v:0.2,
    cem_pire_marge_db:null,cem_pire_champ_dbuv_m:null}})]));
  if(/60,0 dB/.test(h)||h.indexOf("champ rayonné non chiffré")<0)
    throw new Error("marge CEM inventée : "+h.slice(-200));
  /* une marge négative n'est pas « maîtrisée » */
  h=sansBalise(simRetourNotes([Object.assign({},via,{impact_retour:{statut:"optimal",tr_s:1e-10,
    fknee_hz:3.5e9,l_boucle_nh:0.31,z_knee_ohm:6.8,ground_bounce_v:0.2,cem_pire_marge_db:-4}})]));
  if(/maîtrisées/.test(h)||h.indexOf("dépassement de 4,0 dB")<0)
    throw new Error("dépassement CEM tu : "+h.slice(-200));
});

T("retour : une boucle ouverte n'est pas annoncée « zone optimale »", function(){
  const h=sansBalise(simRetourNotes([{retour:{retenus:0,statut:"ouvert",source:"self",vias:[]},
    modelise:{inductance_nH:1.2,inductance_source:"self"},
    impact_retour:{statut:"ouvert",tr_s:1e-10,fknee_hz:3.5e9,l_boucle_nh:1.2,z_knee_ohm:26.4,
                   ground_bounce_v:0.8,distance_retour_mm:null}}]));
  if(/Zone optimale|Boucle courte|maîtrisée/.test(h))throw new Error("ouvert dit optimal : "+h);
  if(h.indexOf("Boucle ouverte")<0||h.indexOf("1,200 nH")<0)throw new Error("ouvert non dit : "+h);
});

T("retour : le rang du chevelu est celui de la fiche, via sans position compris", function(){
  const garde={ouvert:SIM.ouvert,analyse:SIM.analyse,res:SIM.res};
  try{
    SIM.ouvert=true; SIM.analyse="retour";
    SIM.res={discontinuites:{coudes:[],transitions:[
      {retour:{source:"absent"},modelise:{}},                     // ligne #1, non tracée
      {retour:{x:5,y:6,retenus:0,vias:[]},modelise:{}}]}};        // ligne #2
    const l=simCheveluRes();
    if(l.length!==1||l[0].idx!==1)
      throw new Error("le via de la ligne #2 porte le rang "+(l[0]&&l[0].idx)+" au lieu de 1");
  }finally{Object.assign(SIM,garde);}
});

T("chute DC : la couche peinte d'office est celle de la charge que le verdict nomme", function(){
  const garde=SIM.resDC;
  const res={bornes:[
    {role:"tension",net:"+5V",consigne:5,repere:"U1.1",couche:0},
    {role:"tension",net:"+3V3",consigne:3.3,repere:"U2.1",couche:2},
    {role:"courant",net:"+5V",chute:0.20,tension:4.8,repere:"U3.1",couche:0},
    {role:"courant",net:"+3V3",chute:0.15,tension:3.15,repere:"U4.1",couche:2}],
    pire_par_net:{},vias:[]};
  try{
    SIM.resDC=res;
    /* 150 mV sur 3,3 V (4,5 %) pèse plus que 200 mV sur 5 V (4 %) */
    if(simDCMesures(res).pire.repere!=="U4.1")throw new Error("verdict : "+simDCMesures(res).pire.repere);
    if(simDCCoucheInteressante()!==2)
      throw new Error("couche peinte "+simDCCoucheInteressante()+" au lieu de 2 (celle de U4.1)");
  }finally{SIM.resDC=garde;}
});

T("chute DC : un budget à décimale s'écrit comme il compte", function(){
  const garde=SIM.dcBudget, ed=global.SIM_ED;
  SIM.dcBudget={chute:5, dt:10, via:null, densite:null};
  try{
    simInit(SIM_IPC, document.createElement("div"));
    simBrancherDC();
    const e=document.getElementById("simDCMaxChute");
    e.value="2,5"; e.onchange();
    if(SIM.dcBudget.chute!==2.5)throw new Error("budget lu : "+SIM.dcBudget.chute);
    if(e.value!=="2,5")throw new Error("le champ réécrit « "+e.value+" » pour 2,5 %");
    /* 2,8 % de chute : hors d'un budget de 2,5 %, et la phrase ne dit pas « budget 3 % » */
    const v=sansBalise(simVerdictDC({bornes:[
      {role:"tension",consigne:5,net:"+5V",repere:"J1.1",tension:5,chute:0},
      {role:"courant",net:"+5V",chute:0.14,repere:"U3.1",tension:4.86}],pire_par_net:{},vias:[]}));
    if(v.indexOf("Hors budget")<0||v.indexOf("budget 2,5 %")<0)throw new Error("verdict : "+v);
    /* l'aide de la trame annonce la règle que le calcul applique */
    if(simCorpsDC().indexOf("au moins "+SIM_DC_CARREAUX_MINI+" carreaux")<0)
      throw new Error("l'aide de la trame ne dit pas "+SIM_DC_CARREAUX_MINI+" carreaux");
  }finally{SIM.dcBudget=garde;simInit(ed,null);}
});

T("bus : le .csv porte le temps total de l'horloge et protège ses points-virgules", function(){
  const garde=SIM_IPC.busNetFlight, B=global.Blob, U=global.URL, ed=global.SIM_ED;
  const etat=Object.assign({},SIM_BUS);
  let sorti="";
  global.Blob=function(p){sorti=p[0];};
  global.URL={createObjectURL:()=>"x",revokeObjectURL:()=>{}};
  SIM_IPC.busNetFlight=n=>/CLK/.test(n)?{len:30,tflight:200,tflightTotal:350,rcDelayPs:150,psmm:6.7}
                                        :{len:30,tflight:200,psmm:6.7};
  try{
    simInit(SIM_IPC, document.createElement("div"));
    Object.assign(SIM_BUS,{protocole:"spi",nom:"bus;A",comp1:"U1",comp2:"U2",
      clocks:["CLK + CLK_R (R1 22Ω)"],datas:["D;0"],dataClockMap:{},
      freqMhz:25,tsu:3,th:1.5,tcoMin:1.5,tcoMax:7});
    simBusCalculer();
    simBusExportCsv();
    const l=sorti.replace(/^﻿/,"").split("\r\n");
    if(l[0].indexOf('"bus;A"')<0)throw new Error("nom du bus non protégé : "+l[0]);
    const clk=l.find(x=>/^HORLOGE/.test(x)).split(";");
    if(clk[5]!=="350")throw new Error("horloge au .csv : "+clk[5]+" ps, 350 à l'écran");
    const d=l.find(x=>/^DATA/.test(x));
    if(d.indexOf('"D;0"')<0)throw new Error("net non protégé : "+d);
  }finally{
    SIM_IPC.busNetFlight=garde; global.Blob=B; global.URL=U;
    Object.assign(SIM_BUS,etat); simInit(ed,null);
  }
});

T("bus : un t_co négatif (RGMII) se saisit", function(){
  const ed=global.SIM_ED, etat=Object.assign({},SIM_BUS);
  try{
    simInit(SIM_IPC, document.createElement("div"));
    Object.assign(SIM_BUS,{protocole:"rgmii",tcoMin:-0.5,clocks:["CK"],datas:["D0"],dataClockMap:{}});
    simBrancherBus();
    const e=document.getElementById("simBusTcoMin");
    e.value="-0,3"; e.oninput();
    if(SIM_BUS.tcoMin!==-0.3)throw new Error("le champ dit −0,3 ns, le calcul garde "+SIM_BUS.tcoMin);
  }finally{Object.assign(SIM_BUS,etat);simInit(ed,null);}
});

T("PDN : une valeur à point-virgule ne décale pas les colonnes du .csv", function(){
  const garde={result:SIM_PDN.result,condensateurs:SIM_PDN.condensateurs,rail:SIM_PDN.rail};
  try{
    SIM_PDN.rail="3V3;A";
    SIM_PDN.result={freqs:[],zPdn:[],zVrm:[],zPlane:[],zTarget:0.1,conforme:true};
    SIM_PDN.condensateurs=[{id:1,ref:"C1",val:"100n;X7R",pkg:"0402",cap:1e-7,esr:0.02,
      esl:4e-10,lMount:5e-10,f0:16,x:5,y:5,prov:"défaut",actif:true}];
    const l=simPDNCsvTexte().split("\r\n");
    const i=l.findIndex(x=>/^id;ref/.test(x));
    if(l[i+1].indexOf('"100n;X7R"')<0)throw new Error("valeur non protégée : "+l[i+1]);
    if(l[i+1].replace(/"[^"]*"/g,"x").split(";").length!==l[i].split(";").length)
      throw new Error("colonnes décalées : "+l[i+1]);
    if(l[0].indexOf('"3V3;A"')<0)throw new Error("rail non protégé : "+l[0]);
  }finally{Object.assign(SIM_PDN,garde);}
});

T("progression : l'horloge tient tant qu'un calcul tourne, diaphonie de carte comprise", function(){
  const g={dc:SIM.occupeDC,xt:SIM_XT.carte.occupe,depuis:SIM.depuis};
  try{
    SIM_XT.carte.occupe=true;
    if(!simOccupeQuelconque())throw new Error("la diaphonie de toute la carte n'est pas comptée comme un calcul");
    SIM_XT.carte.occupe=false;
    /* deux calculs à la fois : la fin du premier ne fige pas le temps du second */
    SIM.occupeDC=true; simProgresDemarrer();
    simProgresFini();
    if(!(SIM.depuis>0))throw new Error("la fin d'un calcul efface l'heure de départ de celui qui tourne");
    SIM.occupeDC=false; simProgresFini();
    if(SIM.depuis!==0)throw new Error("le dernier calcul fini, l'heure de départ reste");
  }finally{SIM.occupeDC=g.dc;SIM_XT.carte.occupe=g.xt;simProgresFini();SIM.depuis=g.depuis;}
});

TA("vérification de carte : une réponse sans rapport est un refus dit, pas un panneau cassé",async ()=>{
  const avant=globalThis.fetch, ed=global.SIM_ED;
  const garde={res:SIM_CARTE.res,err:SIM_CARTE.err};
  globalThis.fetch=async()=>({ok:true,status:200,json:async()=>({dispo:true})});
  try{
    simInit(Object.assign({},SIM_IPC,{carteEntiere:()=>({doc:{unite_mm:1,natures:{}},parDefaut:[]})}),null);
    await simCarteGo();
    if(SIM_CARTE.res||!SIM_CARTE.err)
      throw new Error("réponse sans constats acceptée : "+JSON.stringify(SIM_CARTE.res));
    simRendreCarte();
  }finally{globalThis.fetch=avant;simInit(ed,null);Object.assign(SIM_CARTE,garde);}
});

T("carte : une fréquence garde ses chiffres (13,56 MHz, 32,768 kHz)", function(){
  const vu=[13.56e6,32768,2.4e9,100e6,433.92e6].map(simCarteF).join(" | ");
  if(vu!=="13,56 MHz | 32,768 kHz | 2,4 GHz | 100 MHz | 433,92 MHz")throw new Error(vu);
  if(simCarteF(null)!=="—")throw new Error("fréquence absente : "+simCarteF(null));
});

T("bus : marges setup/hold, aller et retour SPI (calcul commun aux deux écrans)", function(){
  // 50 MHz (20 ns), horloge 200 ps, donnée 300 ps, tsu 2 ns, th 1 ns, tco 1 à 5 ns
  const a=simBusMarges(20000,200,300,2000,1000,1000,5000,6.7,false);
  if(a.slackSuPs!==12900||a.slackHPs!==100||a.status!=="ok")throw new Error("aller : "+JSON.stringify(a));
  const r=simBusMarges(20000,200,300,2000,1000,1000,5000,6.7,true);
  if(r.slackSuPs!==12500||r.slackHPs!==500)throw new Error("retour : "+JSON.stringify(r));
  const h=simBusMarges(20000,500,100,2000,1000,1000,5000,10,false);
  if(h.status!=="hold_violation"||h.meanderNeededMm!==40||h.meanderOptMm<40)throw new Error("hold : "+JSON.stringify(h));
});

/* --------------------------------------------------------------------------
   RÉFÉRENCES, T, COUTURE, TEMPS DE VOL, RÉVISION — les mêmes cas que l'éditeur
   (editeur-pcb/test/essais-sim-coplanaire.js)
   -------------------------------------------------------------------------- */
/* noms neufs : le rôle d'une couche et la classe d'un net se mémorisent par nom */
const E4C=[{nom:"Top",seq:1,ep:.035,type:"CONDUCTOR"},{nom:"D1",seq:2,ep:.21,type:"DIELECTRIC",dk:"4.3",df:"0.02"},
  {nom:"Int1",seq:3,ep:.0175,type:"CONDUCTOR"},{nom:"D2",seq:4,ep:1.025,type:"DIELECTRIC",dk:"4.5",df:"0.01"},
  {nom:"Int2",seq:5,ep:.0175,type:"PLANE"},{nom:"D3",seq:6,ep:.21,type:"DIELECTRIC",dk:"4.3",df:"0.02"},
  {nom:"Bottom",seq:7,ep:.035,type:"CONDUCTOR"}];
const carte4=o=>carte(Object.assign({empilage:E4C,couches:["Top","Int1","Int2","Bottom"]},o));
const planC=(c,n,o)=>({c:c,n:n,g:[{o:o,t:[]}]});
const rolesIpc=d=>d.stackup.layers.filter(c=>c.type==="copper").map(c=>c.role).join();

T("JS-1 : visionneuse, un coulage n'est un plan que sous les tronçons où son cuivre est",()=>{
  const doc=pl=>{carte4({nets:["N$1","GND","VCC"],plans:[planC(2,1,rect(1,1,59,39))].concat(pl)});
                 return SIM_IPC.probleme(simSaisie()).doc;};
  if(rolesIpc(doc([planC(1,2,rect(2,2,6,6))]))!=="signal,signal,plane,signal")
    throw new Error("zone de 4 mm hors de la piste est un plan");
  const d=doc([planC(1,2,rect(1,1,30,39))]), o=d.geometry.objects;
  if(rolesIpc(d)!=="signal,plane,plane,signal")throw new Error("demi-coulage : "+rolesIpc(d));
  if(o.length!==2||o[0].plans_absents||String(o[1].plans_absents)!=="Int1"||Math.abs(o[0].length-20)>0.26)
    throw new Error("demi-coulage : "+JSON.stringify(o.map(x=>[x.length,x.plans_absents])));
  if(rolesIpc(doc([planC(1,0,rect(1,1,59,39))]))!=="signal,signal,plane,signal")
    throw new Error("le cuivre de la piste elle-même n'est pas une référence");
});

T("JS-6 : visionneuse, un moignon posé sur le corps d'une piste est une dérivation",()=>{
  carte4({plans:[planC(2,1,rect(1,1,59,39))],
          pistes:[{c:0,n:0,w:W,p:[X1,Y,X2,Y]},{c:0,n:0,w:W,p:[30,Y,30,Y+8]}]});
  const l=V.parNet[0].pistes.map(p=>({piste:p,couche:0}));
  if(simLotsDePistes(l).length!==1)throw new Error("un seul lot attendu");
  const g=simSegments(l,V.parNet[0]);
  if(g.chaine.arrets.length!==1||g.chaine.arrets[0].branches!==3)throw new Error("dérivation non vue : "+JSON.stringify(g.chaine));
  if(g.envoi.length!==3||Math.abs(g.envoi.reduce((a,x)=>a+x.length,0)-48)>1e-3)
    throw new Error("trois tronçons, 48 mm : "+g.envoi.map(x=>x.length));
});

T("JS-9 : la piste d'un autre net se chaîne sur ses propres vias",()=>{
  /* les bouts s'arrêtent à 0,3 mm du centre du via : sans lui, rien ne se rejoint */
  carte4({plans:[planC(2,1,rect(1,1,59,39))],
          pistes:[{c:0,n:0,w:W,p:[X1,5,X2,5]},{c:0,n:2,w:W,p:[X1,Y,29.7,Y]},{c:3,n:2,w:W,p:[30.3,Y,X2,Y]}],
          percages:[{x:30,y:Y,d:0.3,n:2,p:"VIA"}]});
  V.net=0;                                   // la portée affichée est l'autre net
  const l=V.parNet[2].pistes.map(p=>({piste:p,couche:p.c}));
  const g=simSegments(l,V.parNet[2]);
  if(g.chaine.orphelines||g.vias.length!==1)
    throw new Error("orphelines "+g.chaine.orphelines+", vias "+g.vias.length);
});

T("JS-7 : la couture part avec la sélection et avec ses voisines",()=>{
  carte4({plans:[planC(2,1,rect(1,1,59,39)),{c:0,n:1,g:[{o:rect(1,1,59,39),t:[rect(5,19.5,55,21.1)]}]}],
          pistes:[{c:0,n:0,w:W,p:[X1,Y,X2,Y]},{c:0,n:2,w:W,p:[X1,Y+0.6,X2,Y+0.6]}],
          percages:[{x:20,y:19,d:.3,n:1,p:"VIA"},{x:40,y:19,d:.3,n:1,p:"VIA"}]});
  const g=simSegments(), o=g.envoi[0];
  /* à droite : 10 mm au bord, 20 mm entre les deux vias ; à gauche : aucun, soit 40 mm */
  if(o.couture_right!==20||o.couture_left!==40)throw new Error("sélection : "+o.couture_left+" / "+o.couture_right);
  const v=simVoisinageIpc(g.envoi,g.objets).find(x=>x.net==="N$2");
  if(!v||v.couture_left!==40)throw new Error("voisine : "+JSON.stringify(v));
});

T("JS-10 : visionneuse, εr et tan δ de la cavité lus entre ses deux plans",()=>{
  carte4({nets:["N$1","GND","VCC"],plans:[planC(1,1,rect(1,1,59,39)),planC(2,2,rect(1,1,59,39))]});
  const f=simCaviteIpc({x:30,y:Y},0,3);
  if(f.er_plans!==4.5||f.tan_plans!==0.01)throw new Error("εr "+f.er_plans+", tan δ "+f.tan_plans);
});

T("JS-11 : le temps de vol d'un net compte ses vias",()=>{
  const c=(p,t)=>{carte4({plans:[planC(2,1,rect(1,1,59,39))],pistes:[{c:0,n:0,w:W,p:p}],percages:t});
                  return SIM_IPC.busNetFlight("N$1").tflight;};
  const nu=c([X1,Y,X2,Y],[]), via=c([X1,Y,X2,Y],[{x:X1,y:Y,d:.3,n:0,p:"VIA"}]);
  /* 1,55 mm percés, εr moyen (0,42 × 4,3 + 1,025 × 4,5) / 1,445 */
  const att=1.55*Math.sqrt((0.42*4.3+1.025*4.5)/1.445)/0.299792458;
  if(Math.abs(via-nu-att)>0.11)throw new Error("via : +"+(via-nu).toFixed(2)+" ps, "+att.toFixed(2)+" attendus");
});

T("JS-2 : la révision change avec l'empilage, et revient avec lui",()=>{
  carte4({});
  const a=SIM_IPC.revision(), g=LT.gap[0].t;
  if(SIM_IPC.revision()!==a)throw new Error("la révision bouge toute seule");
  LT.gap[0].t=0.5; if(SIM_IPC.revision()===a)throw new Error("épaisseur changée, même révision");
  LT.gap[0].t=g; if(SIM_IPC.revision()!==a)throw new Error("même empilage, autre révision");
  carte4({}); if(SIM_IPC.revision()===a)throw new Error("autre carte, même révision");
});

T("JS-3 : une fenêtre par protocole, et un centrage qui reste posable",()=>{
  /* SPI 50 MHz, pistes égales : 10 − 7 − 3 = 0 ns de setup ; 10 + 1,5 − 1,5 = 10 ns de hold */
  const s=simBusMarges(20000,300,300,3000,1500,1500,7000,6,false,"front");
  if(s.slackSuPs!==0||s.slackHPs!==10000)throw new Error("SPI : "+JSON.stringify(s));
  /* MISO : l'aller de l'horloge et le retour de la donnée se retranchent du setup */
  const m=simBusMarges(20000,300,300,3000,1500,1500,7000,6,true,"front");
  if(m.slackSuPs!==-600||m.status!=="setup_violation")throw new Error("MISO : "+JSON.stringify(m));
  /* RGMII, donnée retardée de 3,9 ns : 4 − 3,9 − 0,5 − 1 = −1,4 ns, pas +2,6 */
  const r=simBusMarges(8000,300,4200,1000,800,-500,500,6,false,"ddr");
  if(r.slackSuPs!==-1400||r.slackHPs!==2600||r.status!=="setup_violation")throw new Error("RGMII : "+JSON.stringify(r));
  /* une donnée par cycle à 1 MHz : centrer demanderait des dizaines de mètres */
  if(simBusMarges(1e6,300,300,3000,1500,1500,7000,6,false).meanderOptMm!==0)throw new Error("centrage déraisonnable proposé");
  if(!(simBusMarges(20000,300,300,8000,1500,1500,11500,6,false).meanderOptMm>0))throw new Error("un petit centrage doit rester");
});

T("AC-8 : entrées d'ampli op et STEP/STEN ne partent pas en paires",()=>{
  carte({nets:["JS_P","GND","JS_N","AOP_P","AOP_N","CANH","CANL"]});
  V.modele.natures_nets={classes:{JS_P:"Rapide",JS_N:"Rapide",AOP_P:"Analogique",AOP_N:"Analogique",CANH:"Lent",CANL:"Lent"},
                         paires:[["JS_P","JS_N"],["AOP_P","AOP_N"],["CANH","CANL"]]};
  for(const n of V.parNet)mdlPoserNature(n);
  const p=SIM_IPC.carteEntiere().doc.paires.map(x=>x.join("/")).join(" ");
  if(p!=="JS_P/JS_N")throw new Error("paires envoyées : "+p);
});

T("bus : vide et rien de sélectionné, il reste vide", function(){
  const ed=global.SIM_ED, etat=Object.assign({},SIM_BUS);
  try{
    simInit(Object.assign({},SIM_IPC,{netsSelectionnes:()=>[],listeNets:()=>["+3V3","GND","SCK","A","B"]}),
            document.createElement("div"));
    Object.assign(SIM_BUS,{protocole:"spi",clocks:[],datas:[],dataClockMap:{}});
    simBrancherBus();
    if(SIM_BUS.clocks.length||SIM_BUS.datas.length)
      throw new Error("rempli d'office : "+SIM_BUS.clocks.concat(SIM_BUS.datas).join(","));
  }finally{Object.assign(SIM_BUS,etat);simInit(ed,null);}
});

T("PDN : un ΔI, un Vdd ou une ondulation à 0 garde la dernière valeur valable, champ compris", function(){
  const g={v:SIM_PDN.vdd,r:SIM_PDN.ripplePct,d:SIM_PDN.deltaIA};
  const ids=["simPDNVdd","simPDNRipple","simPDNDeltaI"], els=ids.map(id=>{
    const e=document.createElement("input"); e.id=id; e.value="0"; document.body.appendChild(e); return e;});
  try{
    Object.assign(SIM_PDN,{vdd:1.8,ripplePct:3,deltaIA:2.5});
    simPDNLireChamps();
    if(SIM_PDN.vdd!==1.8||SIM_PDN.ripplePct!==3||SIM_PDN.deltaIA!==2.5)
      throw new Error("état : "+[SIM_PDN.vdd,SIM_PDN.ripplePct,SIM_PDN.deltaIA]);
    if(els.map(e=>e.value).join("|")!=="1,8|3|2,5")throw new Error("champs : "+els.map(e=>e.value).join("|"));
    els[0].value="0,9"; simPDNLireChamps();
    if(SIM_PDN.vdd!==0.9)throw new Error("une valeur valable doit passer : "+SIM_PDN.vdd);
  }finally{els.forEach(e=>e.remove&&e.remove());SIM_PDN.vdd=g.v;SIM_PDN.ripplePct=g.r;SIM_PDN.deltaIA=g.d;}
});

T("formule légère, cuivre épais : εeff et Z0 à 2 % de Hammerstad-Jensen 1980, flancs dans l'air",()=>{
  /* Hammerstad et Jensen, « Accurate Models for Microstrip Computer-Aided
     Design », IEEE MTT-S Digest 1980 : Z01 (éq. 1-2), ε(u) (éq. 3-5),
     élargissement dans l'air (éq. 6) et avec le stratifié (éq. 7), puis
     Z0 = Z01(ur)/√ε(ur) et εeff = ε(ur) [Z01(u1)/Z01(ur)]². */
  const er=4.3, h=0.2, w=0.3, u=w/h;
  const z01=x=>376.730313668/(2*Math.PI)*Math.log(
    (6+(2*Math.PI-6)*Math.exp(-Math.pow(30.666/x,0.7528)))/x+Math.sqrt(1+4/(x*x)));
  const eps=x=>{
    const a=1+Math.log((x**4+(x/52)**2)/(x**4+0.432))/49+Math.log(1+(x/18.1)**3)/18.7;
    const b=0.564*Math.pow((er-0.9)/(er+3),0.053);
    return (er+1)/2+(er-1)/2*Math.pow(1+10/x,-a*b);
  };
  let e0=Infinity;
  for(const t of [0.035,0.070,0.105]){
    const T=t/h, cth=1/Math.tanh(Math.sqrt(6.517*u));
    const du1=T/Math.PI*Math.log(1+4*Math.E/(T*cth*cth));
    const u1=u+du1, ur=u+du1*0.5*(1+1/Math.cosh(Math.sqrt(er-1)));
    const zRef=z01(ur)/Math.sqrt(eps(ur)), eRef=eps(ur)*(z01(u1)/z01(ur))**2;
    const g={kind:"micro",er:er,h:h,t:t};
    const e=ltEeff(g,w), z=ltZ0(g,w);
    if(Math.abs(e/eRef-1)>0.02)throw new Error("t="+t+" : εeff "+e+" au lieu de "+eRef);
    if(Math.abs(z/zRef-1)>0.02)throw new Error("t="+t+" : Z0 "+z+" au lieu de "+zRef);
    if(!(e<e0))throw new Error("t="+t+" : εeff doit baisser avec l'épaisseur ("+e+" après "+e0+")");
    e0=e;
  }
  /* triplaque inchangée : noyée, εeff vaut εr */
  if(ltEeff({kind:"strip",er:er,h:0.2,b:0.4,t:0.105},w)!==er)throw new Error("triplaque : εeff ≠ εr");
});

T("bus : une horloge se reconnaît en mots entiers (ni BACKLIGHT, ni ACK, ni LOCK)",()=>{
  const vrais=["CLK","SCK","SCLK","SCL","BCLK","MCLK","CLK_OUT","SPI1_SCK","CK","CLKP","CLKN",
               "I2C1-SCL","/CLK","ck_p","REFCLK","DDR_CK0","LRCLK"];
  const faux=["BACKLIGHT","ACK","LOCK","DQS","MOSI","SDA","CLOCKWISE","SCKX","PLL_LOCK","BACK","CKE"];
  const mal=vrais.filter(n=>!SIM_RE_HORLOGE.test(n)).concat(faux.filter(n=>SIM_RE_HORLOGE.test(n)));
  if(mal.length)throw new Error("mal classés : "+mal.join(", "));
  const c=simBusClassifierNets(["LCD_BACKLIGHT","I2C_ACK","SPI1_SCK","MOSI"],"spi");
  if(c.clocks.join()!=="SPI1_SCK")throw new Error("classement : "+JSON.stringify(c));
});

T("bus : une fréquence à 0 garde la dernière valeur valable, champ compris", function(){
  const ed=global.SIM_ED, etat=Object.assign({},SIM_BUS);
  try{
    simInit(SIM_IPC, document.createElement("div"));
    Object.assign(SIM_BUS,{protocole:"spi",freqMhz:50,clocks:["CK"],datas:["D0"],dataClockMap:{}});
    simBrancherBus();
    const e=document.getElementById("simBusFreq");
    e.value="0"; e.oninput();
    if(SIM_BUS.freqMhz!==50)throw new Error("0 MHz accepté : "+SIM_BUS.freqMhz);
    e.onblur();
    if(e.value!=="50")throw new Error("le champ garde « "+e.value+" »");
    e.value="12,5"; e.oninput();
    if(SIM_BUS.freqMhz!==12.5)throw new Error("une valeur valable doit passer : "+SIM_BUS.freqMhz);
  }finally{Object.assign(SIM_BUS,etat);simInit(ed,null);}
});


T("textes : un repère dont le fichier trace les lettres n'est pas repeint, un texte seul l'est", function(){
  const c={pistes:[{p:[9.6,20,10.4,20]}]};
  if(!mdlTexteTrace({t:"U1",x:10,y:20,h:1},c))throw new Error("lettres tracées autour du repère non vues");
  if(mdlTexteTrace({t:"U1",x:40,y:20,h:1},c))throw new Error("un texte loin de tout trait doit rester peint");
  if(mdlTexteTrace({t:"U1",x:10,y:20,h:0},c))throw new Error("sans hauteur connue, on peint");
});
T("mdlNb : un entier rond garde ses zéros (100 à 0 décimale n'est pas « 1 »)", function(){
  const u=V.unite;
  try{
    V.unite="mm";
    for(const [v,d,att] of [[100,0,"100"],[20,0,"20"],[0,0,"0"],[1.5,3,"1,5"],[10,3,"10"],[0.25,null,"0,25"]])
      if(mdlNb(v,d)!==att)throw new Error("mdlNb("+v+","+d+") = « "+mdlNb(v,d)+" », attendu « "+att+" »");
    V.unite="µm";
    if(mdlNb(250)!=="250")throw new Error("en microns, 250 s'écrit « "+mdlNb(250)+" »");
  }finally{V.unite=u;}
});

T("mdlLg : une longueur en pouces garde deux décimales de plus qu'en mm", function(){
  const u=V.unite;
  try{
    V.unite="mm"; if(mdlLg(12.345,1)!=="12,3 mm")throw new Error("mm : « "+mdlLg(12.345,1)+" »");
    V.unite="in"; if(mdlLg(0.0039,1)!=="0,004 in")throw new Error("piste de 0,1 mm en pouces : « "+mdlLg(0.0039,1)+" »");
  }finally{V.unite=u;}
});
T("détail d'un composant : un net de broche qui n'est pas un entier n'entre pas dans le HTML", function(){
  carte({composants:[{ref:"U1",x:0,y:0,c:0,pins:[{num:"1",x:0,y:0,n:'"><img src=x onerror=alert(1)>'}]}]});
  V.comp="U1";
  try{
    pnlDetail();
    const h=document.getElementById("detail").innerHTML;
    if(!/data-vnet="-1"/.test(h))throw new Error("broche du composant absente du détail");
    if(h.indexOf("<img")>=0)throw new Error("le net de la broche est injecté tel quel dans l'attribut");
  }finally{V.comp=null;}
});

T("couches : hors empilage, la fonction déclarée du calque donne le genre (pâte à braser)", function(){
  carte({couches:["Top","Bottom","PATE_DESSUS","FENTES"]});
  try{
    V.modele.calques={PATE_DESSUS:{f:"SOLDERPASTE",s:"TOP"},FENTES:{f:"ROUT",s:"ALL"}};
    const c=mdlCouches(V.modele);
    if(c[2].genre!=="pate"||c[2].cuivre)throw new Error("PATE_DESSUS lue « "+c[2].genre+" »");
    if(c[3].cuivre)throw new Error("un calque hors empilage ne devient pas du cuivre");
  }finally{carte();}
});

T("plan : la boîte compte le PREMIER sommet, même s'il est le seul extrême", function(){
  // triangle dont le premier sommet est seul à x=10 : sa boîte s'arrêtait à x=5
  const g={c:0,n:0,g:[{o:[10,0, 0,0, 5,-5],t:[]}]};
  const b=mdlBoitePlan(g);
  if(b.x2!==10||b.x1!==0||b.y1!==-5||b.y2!==0)throw new Error("boîte fausse : "+JSON.stringify(b));
  if(!mdlPlanContient(g,7,-1))throw new Error("un point du cuivre (7 ; -1) n'est pas reconnu dans le plan");
});

T("export .json : rouvert, une classe détectée reste détectée, et aucun chemin de dessin ne voyage", function(){
  carte({nets:["SIG","GND","+3V3"]});
  V.modele.composants=[{ref:"U1",x:0,y:0,r:0,c:0,pads:[],corpsChemin:new Path2D()}];
  mdlNetPoserClasse(0,"pwr");                      // un choix manuel, et un seul
  const m=JSON.parse(modeleTexte());
  if("corpsChemin" in m.composants[0])throw new Error("le Path2D du boîtier part dans le .json (il en revient en {})");
  mdlCharger(m,"essai.json");
  const par=n=>V.parNet.find(x=>x.nom===n);
  if(par("SIG").classe!=="pwr"||par("SIG").autoDetecte!==false)throw new Error("le choix manuel est perdu");
  if(par("GND").classe!=="gnd"||par("GND").autoDetecte!==true)
    throw new Error("GND revient « "+par("GND").autoRaison+" » au lieu de détecté");
  if(par("+3V3").autoDetecte!==true)throw new Error("+3V3 revient en choix mémorisé");
});

(async()=>{
  for(const [nom,fn] of T_ASYNC){
    try{await fn();console.log("  ok  "+nom);ok++;}
    catch(e){console.log("  KO  "+nom+" \u2192 "+e.message+"\n      "+
                         (e.stack||"").split("\n")[1]);ko++;}
  }
  console.log("\n"+ok+" essais r\u00e9ussis, "+ko+" en \u00e9chec.");
  process.exit(ko?1:0);
})();


