/* =============================================================================
   editeur-pcb/test/commun.js
   Ce que partagent les familles d'essais de l'éditeur PCB : le bundle
   dist/pcb.js exécuté sur le DOM minimal partagé (commun/test/dom-stub.js),
   sans navigateur, les assertions, les compteurs et les décors communs.
   Chargé une fois par harness.js (ou par une famille lancée seule).

       cargo run -p outils --bin build-monofichier -- editeur-pcb && node test/harness.js

   L'installation de « canvas » (npm i canvas) est facultative : sans elle, les
   essais qui rasterisent vraiment le cuivre sont ignorés, les autres tournent.
   ============================================================================= */
"use strict";
const fs=require("fs");
const path=require("path");
const dom=require(path.join(__dirname,"..","..","commun","test","dom-stub.js")).install({
  panels:{stack:"Empilage",rules:"Règles de tracé",
          props:"Propriétés",list:"Nets & composants",
          stackup:"Empilage physique",dpair:"Paires différentielles",
          sim:"Simulation EM"},
  canvasId:"board"
});
const realCanvas=dom.realCanvas;
const ctxStub=dom.ctxStub;
const listeners=dom.listeners;
function noop(){}

/* BroadcastChannel simulé : Node en fournit un vrai, mais il livre les messages
   de façon asynchrone alors que ce banc d'essai est synchrone. Celui-ci
   respecte la seule règle qui compte ici — un canal ne reçoit jamais ses
   propres messages — et livre tout de suite. Installé AVANT le bundle : c'est
   au chargement que commun/session.js ouvre le canal. */
const bcBus={};
global.BroadcastChannel=function(nom){
  this.name=nom;this.onmessage=null;
  (bcBus[nom]=bcBus[nom]||[]).push(this);
};
global.BroadcastChannel.prototype.postMessage=function(data){
  for(const c of (bcBus[this.name]||[]).slice())
    if(c!==this&&typeof c.onmessage==="function")
      c.onmessage({data:JSON.parse(JSON.stringify(data))});
};
global.BroadcastChannel.prototype.close=function(){
  const a=bcBus[this.name]||[],i=a.indexOf(this);
  if(i>=0)a.splice(i,1);
};

const code=fs.readFileSync(path.join(__dirname,"..","dist","pcb.js"),"utf8");
const EXPOSE=["bclDecouplages","bclCibler","bclBilan","bclBilanHtml","bclCheminCuivre","bclAire","bclCalcul","BCL","bclChoisirPilote","bclDiagHtml","bclDeclarerRail","bclLBoucle","bclTrace","bclPistes","capaDecouplage","capaCibleMasse","capaViasExistants","capaViaPlace","capaViaPoser","capaViasAuto","capaViasTous","uniqueIds","drcEnLAir","routageCuivre","dfNormPt",
  /* édition à la Altium (46-edition.js et suivants) */
  "filtreOk","filtreAppliquer","verrouPoser","verrousRetirer","alignerFps","semblables","collageReseau",
  "largeurSuivante","uniteBasculer","clrZone","ecartThermique","zoneHachures","zonesDrc","zoneNouvelle",
  "zoneOutil","zonePrioDecaler","zoneReglagesLire","gerberCopper","padBras","normZone","zoneIlotsPetits","ipcRemplir","fpSetPad",
  "dessinOutil","dessinClic","arcGeom","arcPoser","texteCuivre","texteSpecial","dessinsMonde","pastilleLibre",
  "coteLineaire","jlcNonPose","arcOf","boardCutouts",
  "mecaNomsAppliquer","mecaGerbers","gerberDessin","keepoutDrc","keepoutCuts","normInterdit","planNegatif",
  "setLayerRole","buildFabFiles","DRW_COUCHES","closeInterdit",
  "busClic","busTouche","busPlan","polyDecalee","busPoser",
  "pcbReglesControler",
  /* contrôles repris de KiCad (45-drc-gestion.js, 54-controles.js) */
  "drcKind","drcCle","drcExclure","drcRetablir","drcExclusNorm","drcFenetre","drcFenetreMaj","fpEncombrement","fpEcartsLib",
  "pcbStatistiques","pcbStatistiquesTexte","couchesPermuter","pkgGeom","fpFreeze","setCuCount","fpTextPos",
  "DP_FALLBACK","pcbImportMfgProfileFromJson","PCB_MFG_PROFILES","PCB_DEFAULT_MFG_PROFILES","pcbLigneCuivre","satValeurF","glyph",
  "simNetCompose","pcbNomPatte","topoGraphe","ipcNomsCuivre","routageUneVia","mecaEntreeEditeur","clsContraintesRenommer","numSaisi","dpMeander",
  "padPadDist","netTieNorm","netTieLire","netTieTexte","netTieRelie","drcGravitesNorm","drcGravitesAppliquer","drcGravitesCodes","drcGravitesOuvrir",
  "couchesJeu","inspLignes","reperesPlacer","reperesCommande","zonesLot","zonesLotCommande","fpTextPos",
  "viaSuivante","viaTailles","verrousCoins","routeViaCurseur","mkVia",
  "pnsWorld","pnsItemsKeepout","distSegPoly","contourTroue","zoneDecoupee","gOrigin","gXY","drwBBox","drwPoints","gerberSilk","viaObstacle","placeVia",
  "coutureZone","cloturePistes","fanoutFps","coutureRetirer","viaEssai","netMasseDefaut","fmtU","uLue","uAff","RP_PCB","hitTest","deleteSel","startRoute",
  "cutsCuivre","ilotContour","drcRangs","drcCategorie","drcFenetre","drcPas","copySelPcb","fpEssai","fpGeneTous","viaEmpilements","smartPadsTrim","padHolds","pcbConnexionsControler","fpGardeAuto","fpGardeVerifier","fpChevauchements","placementDegage","placementBilan","fpPlaceLibre","pasteClipPcb","rotateSel","flipSel","fpGene","routeRetouche","dragMoveBy","beginMove","dragRotate","gridRapide","routeViaCurseur","routeCible","finirTrace","larmesPoser","larmesRetirer","larmesCalc","dpCorps","curseurPose","pushClear","zoneDessus","zoneGroups","S","conn","draw","init","importNetlist","setCuCount","setMode","startRoute",
  "updateRoute","stepRoute","commitRoute","routeToLayer","runDrc","buildTabs","backRoute",
  "buildLayers","refreshPanels","buildList","buildProps","clearSel","rotateSel",
  "BLOC_PLACEMENT","PLACEMENT_SCORE","fpBBox",
  /* sélection multiple : les groupes du panneau Propriétés */
  "mpOuvert","mpIdx","mpSection","mpRangs","MP_MIX",
  /* nature d'un via : traversant, borgne dessus/dessous, enterre */
  "VIA_KINDS","viaKindOf","viaKindTxt","viaKindsAvail","viaSetKind","viaBuild","fabBase",
  "flipSel","push","undo","redo","touch","padsWorld","cuId","serialize","loadDoc","exportPng",
  "setFlip","setContrast","setFaceOpp","faceAlpha","autoPlace","placerSatellites","placeManuelle","satValeurF","conn","netTable","fit","zoneClick","zoneMove","cutClick","unrouteTout","histoEtapes","histoAller","histoMarquer","histoChangements","histoResume","cuivreLiaison","unrouteComposant","unrouteLiaisonAt","unrouteSel",
  "closeZone","fullBoardZone","zoneMask","labelMask","maskAt","classOf","setNetClass","defaultWidth",
  "applyClasses","jointAt","splitTrack","netTracks","selectNetRouting",
  "deleteNetRouting","autoClass","classOptionsHtml","poserClasseNet","schemaPublie","listNets","mkFp","w2s","runDrc","padsOf",
  "buildFabFiles","jlcGerberFiles","jlcBomLignes","jlcBomCsvText","jlcCplLignes","ipcAccess","propsEnMil","jlcCplXlsx","normFp","jlcNonPose","jlcFpsAPoser","vbValeur","vbListe","routeJauge","pousseAuDepot","pousseGlisse","accrocheAxes","accrocheGuides","snapNorm","bouclesRetirer","jlcRotation","vbVerifierLigne","vbValeurFiche","vbJuger","vbRequete","vbMemeBoitier","pcbAppliquerDefEmpreinteBrut","fpReposerBoitier","selTourner","vbVerifier","vbAppliquer","vbRapport","vbEcartes","exportJlcpcb","gerberCopper","gerberMask","gerberPaste","gerberSilk",
  /* animation 3D de fabrication.zip (41-animation-3d.js) */
  "anim3dDonnees","eclateeViser","anim3dThree","anim3dPage","anim3dModeles","anim3dPose","anim3dAuto","anim3dExporter","silkTraits","silkRogne","silkContour","SILK_GARDE","fabLivrer","THREE_CODE",
  "gerberEdge","gerberOutline","ipcNetlist","ipc317","masterDrawingPdf","noAcc",
  "drillFile","buildFabFiles","FAB_GROUPES","fabChoisir","pcbCartouche","pcbCartouchePage","cartoucheSocieteEcrire","CARTOUCHE_PROFIL","dfCfg","cartoucheSuivant","CARTOUCHE_FORMATS","maskOpenings","pasteOpenings","textStrokes","crc32","zipBlob","exportFab",
  "positionsCsvText","bomPcbCsvText","pcbCsvCell","fabReadme","gOutside",
  /* variantes de montage (commun/variantes.js + 26-variantes.js) */
  "varNorm","varVide","varEstMonte","pcbVarDepuisSchema","pcbVarChoisir","pcbVarDessiner",
  "pcbVarOuvrir","pcbVarFermer","fabFpsMontes","listComps",
  "edgeClick","edgeMove","closeEdge","interditsListe","interditEtiquetteY","pcbThermiqueDocument","pcbThermiqueEstimer","boardPoly","setBoardSize","setBoardRect","setBoardDisque","boardDisquePts","contourChanger","inBoard","boardCutouts",
  "boardChanged","polyEdgeDist","segDist","orient","signedArea",
  "coordOpen","coordClose","coordApply","coordMode","coordPoint","coordAnchor",
  "placeOrigin","ux","uy","wxu","wyu","snapX","snapY","gOrigin","routeToPoint","hint",
  "pushClear","magnet","projOnSeg","trkAt","mitreSel","mitreAt","miterCoin","miterClick","collinearRun","runFrom","segClearBad","setActive","segSegDist","segCross","focusNet","cancelRoute","updateRoute","classOf","syncAutoZones","detachAuto","zoneCanvas","zoneCache","inPoly","hitTest","px","dist","boardZonePts",
  "selectLayerZones","couchesToutes","zoneContient","inPoly","zoneUnder",
  /* repérage commun : chercher un repère, mesurer une distance
     (commun/reperage.js + le module d'adaptation de l'éditeur) */
  "cv",
  "RP","rpInit","rpMesClic","rpMesBouge","rpMesRaz","rpMesEnCours","rpMesPaire",
  "rpMesCotes","rpMesLecture","rpMesDire","rpMesTrace","rpRang","rpTrouve",
  "rpQBuild","rpQOuvrir","rpQFermer","rpQAller","rpQBascule","rpCadrer","rpNetBox",
  "RP_PCB",
  /* session d'onglet commune (commun/session.js) */
  "sessBrancher","sessEnregistrer","sessLire","sessEcrire","sessEffacer",
  "sessPoids","sessTient","sessUrl","sessAller","sessQuitte","sessAutonome",
  "sessBarre","sessionPcb","SESS_CLE","SESS_MAX",
  "sessCibleEcrire","sessCiblePrendre","pcbSonde","pcbSonderCible",
  "sessCibleAuChargement","sessCanalDispo","sessMontrerAilleurs",
  "sessEcouterProbe","SESS_CANAL","pcbMontrerAilleurs","pcbCibleTrouver",
  "pcbCibleAller",
  /* espace de travail commun (commun/workspace.js) */
  "wsDefault","wsApply","wsMove","wsPlaceOf","wsLabel","wsToggleFloat","wsToggleMaximize",
  "wsToggleCollapse","wsClose","wsShow","wsMenuBuild","wsLoad","wsSave","wsEl","WS_KEY",
  "wsReveler","wsMaximise",
  "WS_SECTION",
  /* profils utilisateur communs (commun/profils.js) */
  "profNom","profListe","profChoisir","profCreer","profSupprimer","profLire",
  "profEcrire","profOublier","profRecents","profNoterDocument","profNomValide",
  "profEtat","profSurChangement","profSurListe","profBarre","PROF_CLE",
  /* réglages d'affichage propres à l'utilisateur (16-profil.js) */
  "profilEtat","profilNoter","profilAppliquer",
  "esc","fmt","$",
  /* empilage physique et rôles de couche */
  "stackDefaults","stackResize","stackRows","rowT","stackTotal","stackLam",
  "stackCuT","stackDiT","stackSpan","stackFit","stackMirror",
  "worstAspect","applyPreset","presetsFor","diCount","cuT","diAt","maskFaces",
  "stackAsym","asymLabel","viaBuild","viaCensus","aspectOf","viaTented",
  "pressNorm","pressList","dfNotesFab",
  "VIA_FINISH","roleCheck","ASPECT_WARN","ASPECT_MAX",
  "umLabel","ozLabel","buildStackup","stackReport","padLayers","segPadDist","padPadDist",
  "normStack","stkPick","CU_ROLES","CU_ROLE_SHORT","rolePlane",
  "layerRole","roleLabel","setLayerRole","coherentRole","roleFromPlane",
  "roleNet","STACK_PRESETS","FINISHES","MASK_COLORS","DI_KIND","OZ","r1","r2","r3","r4",
  "PAD_SHAPES","padShape","padRadius","padChamferVal","padChamferPts","polyOffset",
  "ptPolyDist","padWorldPts","padClone","padDist","padHalf","fpSetPad","gPad",
  /* sélection multiple et presse-papier */
  "selectHit","toggleHit","altTarget","selCount","fpTextPos","refTaillesPretes",
  "tactileMultiDefinir","tactileMultiActif","pcbRouletteCible","pcbPisteProche","trackRun","selectRun","deleteSel","unrouteSel","copySelPcb","cutSelPcb",
  "pasteClipPcb","pcbClipContent","pcbSetClip","pcbGetClip","freeFpRef","GRID_STEPS",
  "setGridStep","gridShownStep","gridLabel","fpById",
  /* import défensif (normDoc) et aller-retour de document */
  "docObj","normDoc","normDrawingPcb","selDrawingsPcb","normHole","selHolesPcb","mkHole","holeBBox","setNetClass",
  /* paires différentielles : modèle, règles, tracé couplé, contrôle */
  "DP_SUF","DP_FALLBACK","DP_KEYS","DP_PROFILES","DP_MITER","DP_STEP",
  "dpSplit","dpMateName","dpMatch","dpDetect","dpByName","dpOfNet",
  "dpFreeName","dpRuleFor","dpValues","dpMinGap","dpGeom","dpUid",
  "dpProfile","dpIsPlane","dpDiBetween","dpStripGeom","dpZ0","dpZdiff",
  "dpSolveW","dpSolveGap","normDpPair","normDpRule",
  "dpSegs","dpDir","dpPerp","dpCross","dpDot","dpOffset","dpLeg",
  "dpFreeEnd","dpAnchors","dpNearest","dpPrimPair","dpPairAt","dpPush",
  "dpSelected","dpSelect","dpViaSpread","dpPosture","dpGate","dpMid","dpTarget",
  "dpStart","dpUpdate","dpStep","dpVia","dpToLayer","dpCommit","dpCancel",
  "dpBack","drawDp","dpCoupling","dpDrc","dpMakePair","dpAutoAll","dpDelete",
  "dpNetFree","dpNetOpts","dpMateGuess",
  "dpPanelRule","dpMaterialize","dpFigure","dpLayerCells","buildDiffPairs",
  "dpMeander","dpSkewForTrack","busSkewAnalyze","BUS_PRESETS",
  "meanderMenuToggle","meanderMenuClose","busSkewOpen","busSkewClose","_bsState",
  /* ligne de transmission : impédance, retard, C et L de la sélection */
  "LT_C0","LT_KIND","ltEeff","ltZ0","ltSeg","ltVia","ltLine",
  "ltT","ltC","ltL","ltRange","ltTable","ltSection","propsTrack","propsTracks",
  "dpLayerEdit",
  /* cartes d'exemple (17-exemples.js) */
  "EXEMPLES","exemple1","exemple2","exCharger","newDoc","exOuvrir","exDoc","exPlane",
  "exFp","exPin","exWire","exVia","exStub","exPair","exPower",
  /* rendu et fusion des lignes droites */
  "drawTracks","sameLine","routeVia",
  /* géométrie du tracé 45° et posture du coude */
  "route45","routeCorner","minJog","autoPosture","routePosture","dir8",
  "angleOff","angleOk","angleDeg","ANG_TOL","DIR8","tendMagnet",
  "cornerMode","setCornerMode","CORNER_MODES","MITRE_AUTO",
  /* anti-collision et ménage du dépôt */
  "moveClearBad","acutePairs","pruneHooks","pruneDeadTracks","hookAt","endFar","endDir",
  "diagTracks","mitreAfterDrag","chamferPosed","pruneAfterDrag",
  /* moteur de routage : géométrie (10-pns-geom) et modèle du monde (11-pns-node) */
  "pnsOnEdge","pnsInHull","pnsSegPolyHits","pnsSegs","pnsPts","pnsLen",
  "pnsSimplify","pnsSplice","pnsDirOk","pnsIs45","pnsSnap45","pnsSnap45One",
  "PNS_CELL","PNS_EPS","PNS_MARGIN","pnsItemPad","pnsItemVia","pnsItemSeg",
  "pnsItemTrack","pnsMaxClr","pnsClr","pnsGap","pnsPairGap",
  "pnsNode","pnsBuild","pnsWorld","pnsStamp","pnsHullOct",
  "PNS_D8","PNS_D4","pnsSupPad","pnsSupVia","pnsSupSeg","pnsPlaneMeet","pnsOct","pnsUnloop",
  "PNS_WALK_MAX","pnsSurCarte","pnsHullWalk","pnsWalkCross","pnsWalkSide","pnsWalkaround","routeSegsTo",
  "PNS_SHOVE_MAX","PNS_SHOVE_RANG","PNS_SHOVE_TRAVAIL","PNS_SHOVE_MS","pnsPushOut","pnsShoveAside","pnsRelink","pnsShoveVia",
  "pnsShove","pnsShoveHeads","pnsApply","pnsSlideOut","pnsBoutsLibres","crossN","ROUTE_MODES","routeMode","setRouteMode","pushSnap","drawShove",
  "placeVia","mkVia","viaObstacle","viaIsole","viaTrou","viaPaire","dpViaGap","holeClr","viaDrill","pnsItemVia","pnsPairGap","pnsWorld","pnsClr","pnsLineItems","pnsViaEscape","pnsViaSuites","pnsPointEscape","dpNets","dpLine","dpAxis","dpAxisDirect","dpPose",
  "PNS_OPT_WIN","pnsAnchors","pnsMergeTry","pnsOptimize","routeOptimizeTail","pnsEchardes","pnsDejog",
  /* boîtiers nommés : le nom venu du schéma décide de l'empreinte */
  "PKG_LIB","pkgKey","pkgGeom","fpGeomFor","applyPkgGeom","fpWiredPins","pkgNote",
  "PCB_LIB_CACHE","PCB_LIB_LIST","pcbChargerCatalogueEmpreintes","pcbObtenirEmpreinteLib","pcbAppliquerEmpreinteLib",
  "PCB_LIB_ALERTE","pcbTrouverEmpreintesAmettreAJour","pcbEmpreinteAlerteLib","pcbAppliquerMajLib",
  "sessDiffuserLibModif","sessEcouterLibModif",
  "ELIB","explorateurLibOuvrir","explorateurLibFermer","elibFiltrerEtAfficher","pcbOuvrirExplorateurLib","pcbPlacerEmpreinteDepuisLib","pcbChangerEmpreinteSelectionnee","pcbPkgDepuisCatalogue",
  "parseNetlist","parseCompLine","applyNetlist","STYLES","bodyOf",
  /* empreintes dessinees a la main et bibliotheque personnelle */
  "fpFree","padClone","fpAutoBody","fpFreeze","fpGeneric","fpSyncPins",
  "fpSetPad","fpAddPad","fpSetPins","fpSetBody",
  "dPads","dHoles","trousMonde","fpTrousDe","axePercage","followBase","followWorld","fpLibRelire","pcbSurModifLib","drawHoles","dBody","normFpDef","fpApplyDef","fpDessinsMonde","dessinsMonde","fpLibAll","fpLibWrite",
  "fpLibGet",
  "fpLibMerge","FPLIB_KEY","FPLIB_FORMAT",
  "FPLIB","FPLIB_FICHIER","fpLibCharger","fpLibFichier","fpLibPourBoitier",
  /* formes de pastille, rotation, origine de l'empreinte */
  "PAD_SHAPES","padShape","padRadius","padRot","padHalf","padDist","padOpening",
  "fpLocalBox",
  "apSet","apForPad","netAtPoint","padCuLayers","pnsItemsPad","aplatClick","closeAplat","selDecoupes","deleteSel","hitTest","hitTous","selectHit","brocheNum","parseNetlist","applyNetlist","padSurCouche","padLiaison","padBras","zoneLanieres","maskOpenings","pasteOpenings","zoneFichier","zoneSig","CU_MAX","stackDefaults","stackTotal","stackGenerique","histBorner","UNDO_MAX","classesAProposer","carteVide","UNDO_BUDGET","rotChoix","padNom","padDesig",
  /* repère de broche 1 */
  "MARK_D","PASSIF_REF","fpMarkWanted","fpMarkAuto","fpMark","fpSetMark",
  "fpMoveMark","fpSetMarkD","fpXform",
  /* matrice des natures de cuivre et éditeur de règles */
  "DRC_KINDS","DRC_ORDER","DRC_KIND_NAME","matKey","matHas","matGet","matSet",
  "matMax","matEff","clrK","dpGapPair","dMat","pnsKind","pnsClrPair","brochesResoudre",
  "defClass","maxClr","FALLBACK_CLASS",
  "RE_TREE","RE_MATCH","RE_PAGE","reIsOpen","reOpen","reClose","reGo",
  "reSync","reTree","reBind","reTitle","reCat","reFindings","reMatrix","reObj",
  "figClr","figWidth","figVia","figHole","figAspect","figTherm","figEdge","figMask",
  "figShort","figClass","figBoard","reHoleCase","reDimHSoft","reFact","reClassTable",
  "reClassSel","reCls","reFinishSel","aspWarn","aspMax","ASPECT_WARN","ASPECT_MAX",
  "PCB_DEFAULT_MFG_PROFILES","PCB_MFG_PROFILES","pcbLoadMfgProfiles","pcbSaveMfgProfiles",
  "pcbGetMfgProfile","pcbGetActiveMfgProfileId","pcbSetActiveMfgProfile","pcbEnsureDefaultProjectRules",
  "pcbImportMfgProfileFromJson","pcbImportMfgProfileFromFile","pcbExportMfgProfileToJson",
  "pcbCreateCustomMfgProfile","pcbDeleteCustomMfgProfile","pcbApplyMfgProfileToProject",
  "pcbAuditBoardAgainstMfg","figMfg","reMfgSpecsHtml",
  "pcbGetMfgLimits","pcbGetDefaultDesignRules","pcbGetProjectDesignRules",
  "pcbSetProjectDesignRule","pcbPropagateTypiqueToProject","pcbApplyProjectDesignRules",
  "pcbResetRulesToMfgRecommendations","pcbAuditRulesAgainstMfg","PCB_RULE_METAS",
  "figMfgRules","reMfgTabs",
  /* pistes circulaires : l'arc rangé comme une piste de plus */
  "ARC_MIN","ARC_MAX","ARC_SAG","isArc","arcOf","arcSweep","arcOn",
  "trkLen","trkAt","trkMid","trkDist","trkBBox","trkSegs","trkPath",
  "normTrack","gTrk","pnsItemsTrack",
  /* nom de projet commun (commun/projet.js) et nommage des exports */
  "projNom","projOuvrir","projFermer","projDoc",
  "projNomValide","projSurChangement","projPeindre","PROJ_CLE",
  "pcbProjNom","fabBase","fabDocNum","pcbFile",
  /* dossier de projet sur le disque (commun/projet-disque.js) */
  "projdEtat","projdLie","projdChemin","projdRevision","projdAuteur",
  "projdNomDoc","projdNeuf","projdAdopter","projdDetacher","PROJD_FORMAT",
  /* brouillon : la sauvegarde automatique à côté du document */
  "projdNomBrouillon","projdBrouillonTic","projdBrouillonLire","projdBrouillonEffacer",
  "projdBrouillonProposer","saveJsonProjet","pcbChargerProjet",
  /* simulation EM : la masse de référence, l'écart par côté, le découpage en
     plages, la couture de vias (commun/simulation-em.js + 19-simulation.js) */
  "SIM","SIM_PCB","simRefSet","simRefListe","simRefCandidats",
  /* chute continue : les deux bornes, le cuivre du net, les vias */
  "SIM_DCB","simDCClic","simDCPolysPiste","simDCPolyPastille",
  "simDCHauteurVia","simDCBornePastille","simDCCercle",
  "simTableauVias","simDesequilibreVias","SIM_DC_VIAS_MAX",
  "simCorpsDC","simBrancherDC","simRendreDC","simDCArmer",
  "simDCCouleur","simDCConstruireImages","simDCTrace","simDCActif",
  "simDCLegende","SIM_DC_RAMPE","SIM_DC_GRANDEURS","simDCGrandeur",
  "simDCRepeindre","simTableauPire","simCarteDCListe","simTableauBornes",
  "simDCLancer","simRendreBornes","SIM_ANALYSES","simRendre","simAnalyse",
  "simDCFinesse","simDCCuivrePris","SIM_DC_CARREAUX_MINI",
  /* Le verdict, la ligne de contexte, le tableau par net et la thermique :
     autant de morceaux de la fiche DC, eprouvables un a un. */
  "simDCMesures","simVerdictDC","simDCTenueVia","simDCParComposant","simTableauRails","simMetaDC","simTableauNetsDC",
  /* Les unites d'une borne, et le champ de saisie commun a tout le panneau. */
  "SIM_DC_UNITES_V","SIM_DC_UNITES_A","simDCUnites","simDCUnite",
  "simDCListeUnite","simChamp","simCorpsImpedance","simCorpsDiff",
  "simCorpsCrosstalk","simCorpsRetour","simCorpsCarte",
  "SIM_BUS","simCorpsBus","simBrancherBus","simRendreBus","simBusCalculer","SIM_BUS_PROTOCOLES",
  "simDCRendement","simValeurFarads","simPDNEcrireChamps","SIM_PDN","simCorpsPDN","simBrancherPDN","simRendrePDN","simCalculerPDN","simCourbePDN","simPDNActualiserComposants","simPDNExportCsv","simPDNExportJson","simPDNCsvTexte","simPDNJsonTexte","simPDNFormatFreq","simPDNFormatZ","simPDNCalculerModesCavite","simPDNGenererHeatmapCavite",
  /* Le modele multi-port de la cavite : couplage d un port a un mode,
     inductance d epandage et resolution complexe. */
  "simPDNCouplagePort","simPDNSinc","simPDNResoudreComplexe","simPDNInductancesEpandage",
  /* Ce que les deux adaptateurs partagent : filtre, parasites, montage, cavite. */
  "simPDNEstMasse","simPDNEstCondensateur","simPDNParasitesCapa","simPDNParasitesDefaut","simPDNInductanceMontage","simPDNChoisirCavite","simPDNAppliquerCavite","simPDNChoisirCharge","SIM_PARASITES_MURATA_DEFAUT","simPDNLireChamps","simPDNCheminsPiste","simPDNInductanceLineique","simPDNHauteursRetour","simPDNEvaluerEvenement","simPDNZa","simPDNBilanEvenements","simPDNRendreEvenements","simPDNPreparerEvenements","simPDNEvLireChamp","simPDNFicheDefaut","simPDNFicheCharger","simPDNFicheSauver","simPDNFicheModifier","simPDNEvenementsDepuisFiche","SIM_PDN_FICHE","simPDNSynchroDeltaI","simPDNAssistantActif","simPDNBasculerAssistant",
  "simInit","simRafraichir","simAllerAnalyse","simBusRendreNetsBar",
  "simBusBasculerRole","simBusChangerNet","simBusActiverRSerie","simBusDesactiverRSerie","simBusChangerNetAval","simBusChangerRSerieVal","simBusResoudreNetAvecPont","simBusClassifierNets","simBusSupprimerSignal",
  "simThermiqueDC","simDCThermique","simDCThermiquePcb",
  /* Le choix de la couche peinte, et l'oubli qui va avec. */
  "simDCOublier","simDCCouchePeinte","simDCCouchesPeintes",
  "simDCCoucheProposee","simDCCoucheVoulue","simDCNomCouche",
  "simDCCoucheBar","simDCBrancherFiche",
  "simDCIndexer","simDCNoeudEn","simDCLireEn","simDCSurvol",
  /* La sonde sur un via, et le voile qu'on peut couper. */
  "simDCViasEn","simDCTexteVia","SIM_DC_SONDE_VIAS","simBrancherVoile",
  /* La progression, les exports, et le champ de texte des bornes. */
  "simProgres","simDuree","simProgresDemarrer","simProgresFini",
  "simDCExportCsv","simDCExportJson","simDCNomFichier","simCsvLigne",
  "SIM_DC_VIA_ACTIF","SIM_DC_ACTIF_SEUIL","simPorteesSupposees",
  "simCulsDeSac","simDCCoucheInteressante",
  "simChampTexte","SIM_XT","simRendreCrosstalk","simRendreRetour","simRendreCarte",
  "SIM_CARTE","simFicheCarte","simCarteTexte","simCarteReglagesDoc","cuLabel",
  "simCarteReglagesCharger","simCarteReglagesGarder",
  "simCarteParNet","simCarteCourants","simCarteCourantsDC","simCarteMeta",
  "simCarteTrace","simCarteFrontsAvert","simCarteCle","simCarteTri","simCarteNomCarte","SIM_CARTE_DEROG",
  "SIM_CARTE_REF","SIM",
  "simRendreImpedance","simRendreDiff","simDCCsvTexte","simDCJsonTexte",
  "simTermeDiff","simLireDiff","simLectureTexteDiff","simCourbeDiff","simFicheSDiff","simDiffExportS2p","simDb",
  "simDCTraceSonde",
  /* liaison schéma & simulations enrichies */
  "pcbParseVolt","pcbParseCourant","pcbParsePuissance","simParseResistance",
  "pcbParseFrequence","pcbDefinirSchema","pcbSchemaDoc","pcbComposantsSchema",
  "pcbSpecsComposant","pcbParasitesComposant","SIM_PARASITES_MURATA","pcbNetComposants","simFicheSchemaAdaptation","simDiffApres",
  "applyNetlist","pcbNettoyerPistesConflits",
  "pcbVerifierPinout","pcbVerifierPinoutComposant","pcbAcquitterPinout","pcbGeomMesuree","pcbPinoutGroupes","pcbRapportPinout","pcbVerifierEtNotifierPinout","pcbAfficherToastPinout","pcbOuvrirDialoguePinout",
  /* synchronisation schéma ↔ PCB & ECO */
  "PCB_ECO","pcbObtenirDonneesSchema","pcbPistesConnecteesFp","pcbPistesConnecteesPad",
  "pcbDetecterDisparitesEco","pcbAppliquerEco","pcbOuvrirFenetreEco","pcbVerifierEtNotifierEco",
  /* export demandé par le schéma (bouton « ⇉ PCB ») */
  "pcbExportDemande","pcbExportDepuisSchema","PCB_EXPORT_CLE","saveJson","saveProjetGithub",
  "PCB_LIB_DEFAUT",
  "sessDiffuserSchemaModif","sessEcouterSchemaModif",
  "SIM_DC_NOEUDS_CIBLE","SIM_DC_CARREAUX_MAX","SIM_DC_MARGE_GRILLE",
  "simRefCandidatsPcb","simPlagesDe","simMemeEcart","simZoneEn","simCoteEn",
  "simEcartsA","simPlages","simSegments","simCouturePcb","simEspacement",
  "simAccrocherVias","simViaAuRaccord","stackSpan",
  /* Le rangement de la selection en parcours, et ce que la marche n'a pas
     pu trancher. */
  "simChainerPcb","SIM_CHAINE_PCB","SIM_TOL_VIA",
  /* Les lots : un document par parcours continu de la selection. */
  "simLotsDeTracks","SIM_LOTS_MAX","simDocPcb","simPortee",
  /* Le voisinage : le cuivre qui longe la selection, et les paires declarees.
     Sans eux, ni Z differentielle ni crosstalk -- l'autre moitie d'une paire
     et l'agresseur ne sont jamais dans la selection. */
  "simVoisinagePcb","simPairesPcb","SIM_ECART_COUPLAGE",
  "SIM_VOISINAGE_MAX","trkSegs","trkBBox",
  /* L'onglet de Z differentielle (commun/simulation-em.js). */
  "simCouplage","simCouplagePaires","simFicheDiff",
  "simCorpsDiff","simRendreDiff",
  "simDocFinir",
  /* Les DEUX cartes de chaleur, et ce qui les colore. `simCarteSegment` est
     le seul point par lequel un canevas apprend ce qu'il peint. */
  "simCarteQuoi","simCarteActive","simCarteSegment","simCarteRetenir",
  "simChaleurRes","simChaleurLots","simCouleurBande","simZCouleur",
  "simZSegment","simZActif","simZVerdict","simZTolAbs",
  "simZDiffCouleur","simZDiffTolAbs","simZDiffVerdict",
  "simCarteDiffPartenaire","simCarteDiffLegende",
  "simTrackU","simProjSegmentSurPiste","simLotsSontPaireDiff",
  "simZValeurs","simZDrawnLabels","simZTraceLot","simZTrace","simDocDiff",
  /* Le voile : ce qui n'est pas dans la simulation s'estompe. */
  "simVoileActif","SIM_VOILE_ALPHA",
  /* Choisir sa paire a la main plutot que de la laisser deviner. */
  "simDocFinir",
  "simCoupleSection","simCoupleSections",
  "SIM_UNITES_TR","SIM_UNITES_V","simUniteTr","simUniteV",
  "simLotsPeints","simLotsMultiples","simPourChaqueLot","simLotMirroir",
  "simLotBilan","simTableauLots","simOublierRes",
  "simDiscontinuites","simCoteSource",
  /* CROSSTALK : COMBIEN une voisine prend -- en pour-cent, en decibels et en
     VOLTS -- et OU, le long du parcours, cela se fabrique. Section entiere -- l'etat, les commandes, la fiche, la
     carte, le profil d'espacement et son recoupement -- plus les trois
     mesures que seule la page peut faire : les positions de couture, les
     fentes du plan, les vias de masse. */
  "SIM_XT","SIM_XT_ROUTE","SIM_XT_FORMAT","SIM_RF","simOublierPerimes","simRevision",
  "simBrancherCrosstalk","simXtSaisieEcrire","simXtGo","simRepeindre",
  "simCorpsCrosstalk","simRendreCrosstalk","simXtReglages",
  "simXtStatut","simXtStatuts","simXtSeuils","simXtPireStatut",
  "simXtCarteFiche","simXtCartePaires",
  "simXtCarteTrace","simXtCartePeinture","simXtCarteSommes",
  "simXtCtrlPertesSomme","simXtSommeNom","simXtCalculDit",
  
  "simXtCarte","simXtReduire","simXtCouleur","simXtTableauCandidats","simXY",
  "simXtTableauCouples","simXtMasse",
  "simXtAvertissements","SIM_XT_COLONNES",
  "simXtReduireEsp",
  /* La figure : une fiche par victime, l'echantillonnage commun aux trois
     blocs, les cases a cocher, la reglette et sa lecture chiffree. */
  "simXtFiches","simXtEchant","simXtEchantEsp","simXtCoches",
  "simXtLectureLignes","simXtCurseurPoser","SIM_XT_IDENT",
  /* Le cuivre : la chaleur peinte le long des victimes, et le point de la
     reglette qui s'y promene. */
  "simXtVictimesVoulues","simXtVictimesVues","simXtProjVictimes",
  "simXtCurseurPoints","simXtCurseurAgresseur","simXtPos","simXtGeomBrute",
  "simXtCourbeDe","simXtValeurA","simXtPeindreChaleur","simXtPeindreCurseur",
  "simXtCouleurVictime","simXtSurCuivre","simXtCorridor","simXtBoutonChaleur",
  "simXtLargeurCuivre","simXtRisqueTrace","px",
  "SIM_XT_COULEUR_STATUT","simXtPct",
  /* Le repli des reglages : il vaut pour toutes les analyses, il vit donc
     dans les onglets et non dans un corps. */
  "simOnglets","simPoser","simPlierAppliquer","simCorps",
  "simXtBoutonRisques","simXtZonesFondues",
  "simXtResume","simXtReserves","simXtRepli",
  "simXtRapportTexte","simXtExportRapport","simXtActions",
  
  "simXtSensBrancher",
  /* Les zones a risque, posees sur le cuivre : l'algorithme est commun,
     l'outil ne fournit que les deux formes neutres. */
  "simXtRisques","simXtRisqueGeom","simXtRisqueTraits","simXtProjParcours",
  "simXtRisqueCouleur","simXtRisqueTrace","simXtGeometriePcb","simXtPolyDe",
  "SIM_XT_PAS_TRAIT",

  "simXtParcours","simXtAbscisse","simXtCouture","simXtFentes",
  "simXtViasMasse","simXtPlansDe","simXtZoneMasse","SIM_XT_PAS",
  "simXtProbleme","simRefSet",
  /* Le chemin de retour a son propre onglet : « Current Return Path ». */
  "simFicheRetour","simRendreRetour","simCorpsRetour","simViaNotes",
  "SIM_FAMILLES","simCheveluRes",
  "simRetourNotes",
  "simSaisie","simSaisieEcrire","simUnite",
  /* DEUX UNITES DE BANDE, une par borne : le panneau les a separees, et cette
     liste nommait encore l'unique `simUniteBande` d'avant -- elle faisait
     donc echouer le CHARGEMENT du banc entier, pas un cas. */
  "simUniteBande1","simUniteBande2",
  "simUniteChanger","simCorpsImpedance","simEl","SIM_UNITES",
  /* Le chemin de retour et son chevelu. */
  "simBoucleVias","simMutuelleVia","simGroverF","simResoudre",
  /* La traversée entre plans, côté page : la part de chaque pont, et
     l'étalement qui y mène. Mêmes formules que `ligne_mom`. */
  "simPartsPonts","simEtalementViaVia","simHauteurCavite",
  "SIM_ESL_PONT","SIM_C_PONT","SIM_ESR_PONT",
  "simVoisinageVia","simChevelu","simRetourActif","simCotesVia",
  "simAntipadVia","simPlansRef","simPlansJoints","simPlansOntUnNet",
  /* Le net du plan AU DROIT D'UN POINT : c'est lui qui distingue deux
     versements d'une meme couche, et le banc doit pouvoir le lire. */
  "simNetPlanEn",
  "simRetourTrace","simNb","SIM_RAYON_RETOUR",
  "simPontsPlans","SIM_RAYON_PONT","simAireEnRegard",
  "simProjU","simTangente","simStackup","simCuIndex",
  "SIM_ECART_MAX","SIM_COULOIR","SIM_PLAGE_MIN","SIM_PAS",
  /* Le profil d'impédance le long du parcours, et sa réglette. */
  "SIM_ZP","simZProfil","simZCurseurMarques","simZProfilFiche",
  "simZPeindreCurseur","simProblemes","simLotMirroir","simSegments",
  /* La simulation RF : le réseau entre deux ports, et sa persistance. */
  "simRfProbleme","simRfClic","SIM_RF_ATTENTE","simRfEtat","normRf","simRfVariante",
  "simRfZ","simRfExclure","simRfImporter","simRfOublierModele","simRfBroche",
  "simRfValeurSI","simRfApres","simRfTableComposants","trkAt","simRfMasque",
  /* les liens des bouts de piste, et la transformation des boîtiers */
  "transformFps","linkSync","fpXformInv","groupeEtendreSel","groupeCadre","groupeCuivre","pcbAppliquerDefEmpreinte","padDist","updateRoute","hitTest",
  /* plans de fabrication et d'assemblage (29-draftsman.js) */
  "fpPointTest","pointsTest","placeManuelle",
  "dfCfg","dfRegler","dfDocument","dfPdf","dfPdfOctets","dfChercher","dfSvg","dfWinAnsi","dfPdfLit",
  "dfLargeur","dfCouper","dfPercages","dfVue","dfOuvrir","dfFermer","dfExporter","DF_FORMATS","DF","dfImpedances",
  /* fonte embarquée (33-draftsman-export.js), export STEP (commun/export-step.js, 44-export-step.js) */
  "ctrSegments","dffCadre","stepScene","stepSceneEditeur","stepIncorporer","stepFabriquer","STEP_CHOIX","anim3dPosition","stepR","stepNoteTrous","stepLireCarte","stepImporterTexte","pcbCuivreRecu","undo","polyBBox",
  "dfCalque","dfFontePreparer","dffFonte","dffLire","dffBase64","dffGlyphes","DFF_CACHE","DF_FONTE_TTF","dfZone",
  "dfLigne",
  /* dossier mécanique (commun/dossier-meca.js) */
  "mecaDonnees","mecaEntreeEditeur","mecaDossier","stackTotal","exCharger","mecaFeuilles",
  "mecaFichiers","mecaFichiersEditeur","mecaRegler","mecaNormReglages","mecaOblong","mecaDiam",
  /* fiche de mesure du technicien (commun/fiche-mesure.js, 42-fiche-mesure.js) */
  "mesFeuilles","mesDessin","mesMpn","mesResoudre","mesEntreeEditeur","mesNormListe","mesPadSous","mesBrancher","MES_MAX",
  /* retrofit (commun/fiche-mesure.js) */
  "retFeuilles","retNormListe","retBrancher","retRefDeCle","RET_MAX","RET_COUL","dfBoiteTexte",
  /* cotes à la main, vues à la souris, détails (34-draftsman-vues.js) */
  "dfNormCotes","dfNormVues","dfNormDetails","dfResoudre","dfMesurer","dfAccroches","dfAccrocher","dfNormRef","dfRefTexte",
  "dfAjouterCote","dfModifierCote","dfSupprimerCote","dfDeplacerCote","dfAjouterDetail","dfSupprimerDetail",
  "dfReplacer","dfBoiteVue","dfBoiteItems","dfVersFeuille","dfDansPoly","dfCoupeLigne",
  "dfCoupePoly","dfClicFeuille","dfGlisser","dfLacher","dfToucher","dfChoisirOutil","dfOutilsTouche","dfSurSvg",
  "dfOublierCarte","DF_ROUGE","DF_GRILLE",
  /* cote angulaire, chaînes, ordonnées, tolérances, vues qui s'écartent */
  "dfNormTol","dfAngle","dfTolerer","dfPoserVueRepousser","dfPlaceProche","dfValeurCote","dfEditerTolerance",
  "dfCoteEnCours","dfApercuCote","dfRendreListeCotes","DF_COTES","DF_TOL","dfBoitePts",
  /* aperçu du lâcher d'une vue, tolérances par point d'une chaîne ou d'une ordonnée */
  "dfDispositionRepousser","dfApercuVue","dfConsigne","dfNum","DF_APERCUS","dfGenreVue",
  "dfNormTols","dfTolPoint","dfTolererPoint","dfHtmlTolerance",
  /* vue de détail sur une autre feuille */
  "dfFeuilleDetail","dfHtmlFeuilleDetail",
  /* gestionnaire de contraintes (01-core.js pour le modèle, 30-contraintes.js) */
  "cmNorm","cmCle","cmClrClasses","cmClrMax","cmMesures","cmRegleDe","cmVerifier","cmEvaluerGroupe",
  "cmManqueLongueur","cmLargeurPourZ","cmDrc","cmEdit","cmPoser","cmPoserPhysique","cmPoserMatrice",
  "cmNouveauGroupe","cmGroupeModifier","cmGroupeSupprimer","cmCsv","cmLignesNets","cmOuvrir","cmFermer",
  "cmAppliquerLargeurZ","CM","CM_ONGLETS","className","classWidth","cmPoserLargeurCouche","normClass","routeVia",
  /* topologie et moignons (31-topologie.js) */
  "topoGraphe","topoAnalyser","topoVerifier","topoResume","topoMoignonsVias","TOPO_FORMES","stackSpan","cuT",
  /* contre-perçage (01-core.js, 06-panels.js, 04-fabrication.js) */
  "cpNormRegles","cpRegles","cpRegle","cpRegleVia","cpVia","cpViasPerces","cpPaires","cpExcellon",
  "cpGerberX2","cpCouchesEmpruntees","cpCouchesZones","zoneCuivreEn","viaCuivreZone","zoneSig","gXY",
  "cpAjouter","cpModifier","cpSupprimer","CP_SUR","cmHtmlTopologie",
  /* rugosité du cuivre et options de modèle de la simulation (01-core.js) */
  "rugNorm","cuRug","setCuRug","rugLabel","RUG_PRESETS","RUG_MODELES",
  "simModeles","simModelesNorm","setSimModeles","SIM_MODELES_VIA","SIM_VIA_DEFAUT",
  "cmDepuisSchema","cmTousGroupes","cmResumeSchema","cmLireChamp","pcbAppliquerEco","pcbDetecterDisparitesEco","cmEcartSchema",
  /* rooms (32-rooms.js) */
  "roomsDepuisDoc","roomsListe","roomNomCourt","roomCouleur","roomAuLabel","roomEtiquette","roomsBasculer",
  "roomsPeindre","roomsPeindreFond","roomsVisibles","ctx","profilEtat",
  /* export IPC-2581 (35-ipc2581-export.js) */
  "ipc2581Document","ipc2581Fichier","exportIpc2581","ipcFonctionCuivre",
  /* priorité de zone (01-core.js) */
  "zoneDecoupee","zoneAt","ipcRemplir","clrK",
  /* classes d'interface (commun/classes-interface.js) */
  "CLASSES_INTERFACE","familleClasse","simNaturePcb",
  /* lectures du canal de pilotage (commun/lecture-cao.js) */
  "LECTURE_CAO","piloteCao","ECRITURE_CAO","ROUTAGE","PLACEMENT_SCORE","CHEMIN","cheminCommande","cheminGeste"];
/* WS est réassigné par « Réinitialiser la disposition » : on l'expose en
   accesseur pour que le banc d'essai voie toujours l'objet courant. */
eval(code.replace(/^"use strict";/,"")+"\n"
     +fs.readFileSync(path.join(__dirname,"..","..","commun","test","essai-lots-ztrace.js"),"utf8")+"\n"
     +EXPOSE.concat(["essaiLotsZTrace","ouvParCase","FOND","drawLeger","drawBientot","padsFiges"]).map(n=>"globalThis."+n+"="+n+";").join("\n")+"\n"
     +'Object.defineProperty(globalThis,"WS",'
     +'{get:()=>WS,set:v=>{WS=v;},configurable:true});'
     /* SESS_QUITTE bascule à la sortie vers un autre outil : le banc
        d'essai doit pouvoir le remettre à zéro entre deux essais */
     +'Object.defineProperty(globalThis,"SESS_QUITTE",'
     +'{get:()=>SESS_QUITTE,set:v=>{SESS_QUITTE=v;},configurable:true});'
     /* RE, l'état de la fenêtre des règles : en accesseur lui aussi, pour
        qu'un essai puisse le remettre à l'état où il est au démarrage —
        pas encore initialisé — et vérifier que rien n'en dépend. */
     +'Object.defineProperty(globalThis,"RE",'
     +'{get:()=>RE,set:v=>{RE=v;},configurable:true});'
     /* la relecture de la carte du projet : rejouée par l'essai du brouillon */
     +'Object.defineProperty(globalThis,"PCB_PROJET_LU",'
     +'{get:()=>PCB_PROJET_LU,set:v=>{PCB_PROJET_LU=v;},configurable:true});'
     +'Object.defineProperty(globalThis,"PCB_REPRISE",'
     +'{get:()=>PCB_REPRISE,set:v=>{PCB_REPRISE=v;},configurable:true});'
     +'Object.defineProperty(globalThis,"PCB_PROJET_P",{get:()=>PCB_PROJET_P,configurable:true});');
/* Le navigateur envoie « load » une fois tous les scripts lus : la reprise de session
   (07-app.js) l'attend, comme le saut du cross-probing. */
dom.fireWin("load",{});

const fire=dom.fire, key=dom.key;
/* Première différence entre deux documents, ou null s'ils sont équivalents.
   On compare la structure et non le texte JSON : l'ordre des clés n'a pas de
   sens ici, ce qui compte est qu'aucune valeur ne soit perdue ni modifiée. */
function firstDiff(a,b,path){
  const t=v=>v===null?"null":Array.isArray(v)?"array":typeof v;
  if(t(a)!==t(b))return path+" : "+t(a)+" devenu "+t(b);
  if(t(a)==="array"){
    if(a.length!==b.length)return path+" : "+a.length+" élément(s) devenus "+b.length;
    for(let i=0;i<a.length;i++){
      const d=firstDiff(a[i],b[i],path+"["+i+"]");
      if(d)return d;
    }
    return null;
  }
  if(t(a)==="object"){
    const ka=Object.keys(a).sort(), kb=Object.keys(b).sort();
    for(const k of ka)if(kb.indexOf(k)<0)return path+"."+k+" : clé perdue";
    for(const k of kb)if(ka.indexOf(k)<0)return path+"."+k+" : clé ajoutée";
    for(const k of ka){
      const d=firstDiff(a[k],b[k],path+"."+k);
      if(d)return d;
    }
    return null;
  }
  return a===b?null:path+" : "+JSON.stringify(a)+" devenu "+JSON.stringify(b);
}
function sc(x,y){const p=w2s(x,y);return {clientX:p.x,clientY:p.y};}
/* closeZone() et fullBoardZone() demandent le net dans une boîte <dialog> :
   on choisit le net et on clique « Valider » à la place de l'utilisateur.
   net===null -> bouton « Annuler ». */
function zoneDialog(net){
  const d=dom.dialog();
  if(!d)throw new Error("aucune boîte de dialogue ouverte");
  const sel=d.querySelector("select");
  if(!sel)throw new Error("sélecteur de net absent de la boîte");
  const btns=d.querySelectorAll("button");
  if(btns.length!==2)throw new Error("2 boutons attendus, "+btns.length);
  if(net===null){btns[0].onclick();return null;}
  sel.value=net||"";
  btns[1].onclick();
  return S.zones[S.zones.length-1];
}

const NET=`* Netlist — Éditeur schématique
* 1 feuille(s) · 4 net(s)

=== Composants ===
    R1      10k               0603              f1
    C1      100n              0603              f1
    U1      NE555             DIP-8             f1
    D1      LED               0805              f1

=== Nets globaux (masses, alimentations, étiquettes globales) ===

NET "GND"   ; feuille 1
    C1.2
    U1.1
    R1.2

NET "+5V"   ; feuille 1
    U1.8
    U1.4
    D1.1

=== Feuille 1 — Principale ===

NET "N$1"
    U1.3        SORTIE
    R1.1

NET "N$2"
    U1.6
    U1.2
    C1.1
`;

/* Réglages d'usine, relevés avant que le premier essai ne les remue : c'est ce
   que voit l'utilisateur qui ouvre l'éditeur. */
const USINE={grid:S.grid,corner:S.rule.corner};

/* Tracés d'essai posés sans souci du contour de la carte courante : la marge
   au bord des pistes est vraie, mais hors du sujet de ces essais. */
function HORS_SUJET_BORD(e){
  return /^Piste hors du contour/.test(e.msg);
}
let ok=0,ko=0;
// le garde-fou des chevauchements se juge à la main ici : le banc est synchrone
fpGardeAuto(false);
function T(name,fn){
  try{fn();console.log("  ok  "+name);ok++;}
  catch(e){console.log("  KO  "+name+" → "+e.message+"\n"+(e.stack||"").split("\n")[1]);ko++;}
}
/* LES ESSAIS ASYNCHRONES ATTENDENT LEUR TOUR, à la fin : `T` n'attend pas une
   promesse, et un essai `async` qui lui est confié passe au vert quoi qu'il
   arrive. */
const T_ASYNC=[];
function TA(name,fn){T_ASYNC.push([name,fn]);}

/* =============================================================================
   Décors et aides lus par plusieurs familles : déplacés tels quels depuis
   leur section d'origine.
   ============================================================================= */
/* Déplacer un via ou un boîtier déjà routé : le cuivre suit en gardant ses 45°
   (le glissement de KiCad / Altium), au lieu d'étirer le dernier segment d'un
   seul trait — le « V » de la capture. */
function suiviDecor(){
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();
  const reg={grid:S.grid,avoid:S.avoid,corner:S.rule.corner};
  S.grid=0.5;S.avoid=false;S.rule.corner="45";
  setMode("select");S.active=0;clearSel();
  return reg;
}

function suiviFin(reg){S.grid=reg.grid;S.avoid=reg.avoid;S.rule.corner=reg.corner;
  if(reg.route)S.rule.route=reg.route;}

function tout45(){
  for(const t of S.tracks){
    const dx=Math.abs(t.x2-t.x1), dy=Math.abs(t.y2-t.y1);
    if(dx<1e-9&&dy<1e-9)throw new Error("un segment replié est resté après le relâchement");
    // la tolérance de l'éditeur et du DRC : l'arrondi au micron d'un coude poussé
    if(!angleOk(t.x2-t.x1,t.y2-t.y1))
      throw new Error("angle bâtard : "+[t.x1,t.y1,t.x2,t.y2].join(","));
  }
}

function chemin(net,a,b){
  // les segments du net doivent former une ligne d'un seul tenant de a à b
  const L=S.tracks.filter(t=>t.net===net);
  let p={x:a.x,y:a.y}, n=0;
  const used=new Set();
  while(Math.abs(p.x-b.x)>1e-6||Math.abs(p.y-b.y)>1e-6){
    const t=L.find(t=>!used.has(t)&&((Math.abs(t.x1-p.x)<1e-6&&Math.abs(t.y1-p.y)<1e-6)||
                                     (Math.abs(t.x2-p.x)<1e-6&&Math.abs(t.y2-p.y)<1e-6)));
    if(!t)throw new Error("la piste s'est ouverte en "+p.x+","+p.y);
    used.add(t);n++;
    p=Math.abs(t.x1-p.x)<1e-6&&Math.abs(t.y1-p.y)<1e-6?{x:t.x2,y:t.y2}:{x:t.x1,y:t.y1};
    if(n>50)throw new Error("boucle");
  }
  return n;
}

function viaSuivi(){
  const reg=suiviDecor();
  const v0={x:0,y:0,d:0.8,drill:0.4,a:0,b:S.cu-1,net:"S"};
  const v ={x:14,y:4,d:0.8,drill:0.4,a:0,b:S.cu-1,net:"S"};
  const h={l:0,net:"S",w:0.3,x1:0,y1:0,x2:10,y2:0};
  const d={l:0,net:"S",w:0.3,x1:10,y1:0,x2:14,y2:4};
  S.vias.push(v0,v);S.tracks.push(h,d);touch();
  S.sel.vias.add(v);
  return {reg,v,h,d};
}

/* Shove au déplacement d'un boîtier : ses pastilles poussent le cuivre voisin,
   comme la tête du routage interactif. */
function boitierSurPiste(route){
  const reg=suiviDecor();
  reg.route=S.rule.route;
  S.avoid=true;S.rule.route=route;
  const f=mkFp("C1","100n","0603",2);f.x=20;f.y=20;S.fps.push(f);
  const a={x:10,y:25,d:0.8,drill:0.4,a:0,b:S.cu-1,net:"X"};
  const b={x:30,y:25,d:0.8,drill:0.4,a:0,b:S.cu-1,net:"X"};
  const t={l:0,net:"X",w:0.3,x1:10,y1:25,x2:30,y2:25};
  S.vias.push(a,b);S.tracks.push(t);touch();
  S.sel.fps.add(f.id);
  const fx=f.x, fy=f.y;
  fire("pointerdown",sc(fx,fy));
  for(let i=1;i<=10;i++)fire("pointermove",sc(fx,fy+i*0.5));
  fire("pointerup",sc(fx,fy+5));
  return {reg,f,t};
}

function boitierFin(reg){S.rule.route=reg.route;suiviFin(reg);}

function glisseSur(t,de,vers){
  fire("pointerdown",sc(de.x,de.y));
  for(let i=1;i<=16;i++)
    fire("pointermove",sc(de.x+(vers.x-de.x)*i/16,de.y+(vers.y-de.y)*i/16));
  fire("pointerup",sc(vers.x,vers.y));
}

const XSS='<img src=x onerror=pan()>';

function assertPropre(html,quoi){
  /* une injection réussie produit forcément un « < » non échappé : c'est le
     seul indice à chercher — la charge échappée, elle, contient encore le
     texte « onerror= » sans le moindre danger. */
  if(html.indexOf("<img")>=0||html.indexOf("<svg")>=0)
    throw new Error(quoi+" : balise injectée telle quelle");
}

/* la charge doit se retrouver échappée, sinon l'essai ne prouve rien */
function assertPresent(html,quoi){
  if(html.indexOf("&lt;img")<0&&html.indexOf("&lt;svg")<0)
    throw new Error(quoi+" : la charge n'apparaît pas, l'essai ne prouve rien");
}

function fpLibRaz(){for(const k of Object.keys(FPLIB))delete FPLIB[k];}

const NET_DP=`* Netlist — Éditeur schématique
* 1 feuille(s) · 2 net(s)

=== Composants ===
    J1      USB               DIP-4             f1
    J2      USB               DIP-4             f1

=== Feuille 1 — Principale ===

NET "USB_DP"
    J1.2
    J2.2

NET "USB_DM"
    J1.3
    J2.3
`;

/* Deux connecteurs posés à plat, la paire à router de l'un à l'autre. Rendu :
   les deux pastilles de départ, les deux d'arrivée. */
function carteDp(cu){
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.cuts=[];S.dpPairs=[];S.dpRules=[];
  S.dp=null;clearSel();
  setCuCount(cu||2,true);
  importNetlist(NET_DP,true);
  const j1=S.fps.find(f=>f.ref==="J1"), j2=S.fps.find(f=>f.ref==="J2");
  j1.x=20;j1.y=20;j2.x=60;j2.y=40;
  touch();
  const pads=f=>{
    const l=padsWorld(f);
    return {p:l.find(q=>q.net==="USB_DP"),n:l.find(q=>q.net==="USB_DM")};
  };
  return {j1:j1,j2:j2,a:pads(j1),b:pads(j2)};
}

function carteVide(){
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.cuts=[];S.drc=[];
  clearSel();touch();
}

function pied(){ return document.getElementById("fHint").textContent||""; }

/* Un générateur reproductible : deux exécutions du banc doivent tomber sur la
   même carte, faute de quoi un échec ne se rejoue pas. */
function alea(graine){
  let s=graine>>>0;
  return ()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};
}

/* Un plateau nu : la carte, une couche active, l'anti-collision en marche. */
function plateau(w,h,mode){
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();
  setCuCount(2);S.board={x:0,y:0,w:w||60,h:h||40,pts:null};boardChanged();
  setActive(0);S.avoid=true;setCornerMode("45");
  S.rule.route=mode||"shove";
  S.grid=0;S.origin.x=0;S.origin.y=0;
  touch();
}

/* Une carte 4 couches avec ses deux plans internes : la couche 0 est un
   microruban sur le prépreg, la couche 1 une triplaque entre les deux plans.
   C'est l'empilage sur lequel on route vraiment de la ligne contrôlée. */
function carte4c(){
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();
  setCuCount(4);applyPreset(presetsFor(4)[0]);
  S.board={x:0,y:0,w:60,h:40,pts:null};boardChanged();
  setLayerRole(0,"signal");setLayerRole(1,"gnd");
  setLayerRole(2,"pwr");setLayerRole(3,"signal");
  setActive(0);S.grid=0;touch();
}

/* Une carte nue : deux couches, un contour, aucune classe retouchée. Chaque
   essai de cette section repart de là, sinon l'isolation mesurée serait celle
   qu'un essai précédent a laissée. */
function carteRegles(){
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.cuts=[];
  S.dpPairs=[];S.dpRules=[];clearSel();
  setCuCount(2);
  S.classes=[{name:"Défaut",w:0.25,clr:0.25,via:0.8,drill:0.4}];
  S.netClass={};
  S.rule.mat={};S.rule.hole=0.25;S.rule.short=false;
  S.rule.aspWarn=ASPECT_WARN;S.rule.aspMax=ASPECT_MAX;
  S.board={x:0,y:0,w:60,h:40,pts:null};boardChanged();
  S.grid=0;S.avoid=true;touch();
}

/* La carte des essais : 4 couches, une piste droite de 40 mm sur Top, et rien
   d'autre. Chaque essai pose le cuivre latéral qu'il veut éprouver. */
const SIM_Y=20, SIM_X1=10, SIM_X2=50, SIM_W=0.4;

function simCarte(){
  carte4c();
  S.cuts=[];
  S.tracks.push({l:0, net:"N$1", w:SIM_W,
                 x1:SIM_X1, y1:SIM_Y, x2:SIM_X2, y2:SIM_Y});
  clearSel(); S.sel.tracks.add(S.tracks[S.tracks.length-1]);
  /* La proposition de masse se refait : `simRefSet` ne reprend la main que sur
     une AUTRE carte, et ici c'est toujours la même. */
  SIM.refCle=null; SIM.refAuto=true; SIM.ref=null;
  touch();
  return S.tracks[S.tracks.length-1];
}

/* Un rectangle de zone, sur la couche 0. */
function simZone(net,x1,y1,x2,y2){
  const z={id:S.nextId++, l:0, net:net,
           pts:[{x:x1,y:y1},{x:x2,y:y1},{x:x2,y:y2},{x:x1,y:y2}]};
  S.zones.push(z); touch();
  return z;
}

function simCoupe(x1,y1,x2,y2){
  S.cuts.push({id:S.nextId++, l:0,
               pts:[{x:x1,y:y1},{x:x2,y:y1},{x:x2,y:y2},{x:x1,y:y2}]});
  touch();
}

/* Trois tronçons colinéaires, POUSSÉS DANS LE DÉSORDRE — c'est ce que donne
   une piste retouchée : le segment redessiné passe en fin de liste. */
function simCarteDesordre(alEnvers){
  carte4c();
  S.cuts=[]; S.vias=[];
  const a=(SIM_X1+SIM_X2)/3, b=2*(SIM_X1+SIM_X2)/3;
  const droite=(x1,x2)=>({l:0, net:"N$1", w:SIM_W,
                          x1:x1, y1:SIM_Y, x2:x2, y2:SIM_Y});
  clearSel();
  /* ordre du document : premier, DERNIER, milieu */
  const t1=droite(SIM_X1,a);
  const t3=droite(b,SIM_X2);
  const t2=alEnvers?droite(b,a):droite(a,b);   /* le milieu, parfois à l'envers */
  for(const t of [t1,t3,t2]){S.tracks.push(t); S.sel.tracks.add(t);}
  SIM.refCle=null; SIM.refAuto=true; SIM.ref=null;
  touch();
  return {a:a, b:b};
}

function dcCarte(){
  carte4c();
  S.cuts=[];
  /* Deux empreintes a deux broches, posees loin l'une de l'autre. Le net
     d'une pastille vient de `fp.nets`, indexe par le NUMERO de broche :
     l'ecrire sur l'objet rendu par padsOf() ne servirait a rien, cet objet
     est reconstruit a chaque appel. Les pastilles sont TRAVERSANTES
     (`drill` > 0) : c'est ce qui les fait exister sur les quatre couches. */
  const mk=(ref,x,y)=>{
    const fp=mkFp(ref,"","",2);
    fp.x=x;fp.y=y;
    fp.nets={1:"VDD"};
    fp.pads=padsOf(fp).map(q=>Object.assign(padClone(q),
                    {w:1.4,h:1.4,shape:"circ",drill:0.6}));
    S.fps.push(fp);
    return fp;
  };
  const a=mk("J1",10,20), b=mk("J2",50,20);
  S.tracks.push({l:0, net:"VDD", w:0.5, x1:padsWorld(a)[0].x, y1:20, x2:30, y2:20});
  S.tracks.push({l:3, net:"VDD", w:0.5, x1:30, y1:20, x2:padsWorld(b)[0].x, y2:20});
  S.vias.push({id:S.nextId++, x:30, y:20, a:0, b:3, d:0.8, drill:0.4,
               net:"VDD"});
  SIM_PCB.dcOublier();
  touch();
  return {a:a, b:b};
}

/* Poser une borne comme le ferait un clic sur la carte. */
function dcBorne(role,x,y){
  SIM_PCB.dcChoisir(role);
  simDCClic(x,y);
}

/* Un resultat de laboratoire pour la fiche : une piste de VDD qui tient sa
   chute et chauffe un peu, avec les DEUX modeles thermiques et les cotes sur
   lesquelles l'etalement a travaille. Les chiffres sont ceux du banc Rust
   (`rust/dc_solver/tests/banc_dc.rs`, carte nue) pour qu'on les reconnaisse. */
function dcResFiche(sur){
  return Object.assign({
    pas:0.1, n_noeuds:12000, n_aretes:23000, n_vias:2,
    couches:[0,1],
    chute_par_net:{VDD:0.0312}, courant_par_net:{VDD:3.0},
    reference_nets:[],
    bornes:[{repere:"U1.3", role:"tension", couche:0, consigne:3.3,
             tension:3.3, chute:0},
            {repere:"U5.1", role:"courant", couche:1, consigne:-3.0,
             tension:3.2688, chute:0.0312}],
    pire_par_net:{VDD:{densite:42.9, largeur:2, echauffement:6.06,
                       echauffement_etalement:6.06,
                       echauffement_ipc2221:5.34,
                       largeur_chaude:2,
                       echauffement_en:[21,1,0], densite_en:[21,1,0]}},
    modele_thermique:"Étalement dans la carte — IPC-2152 … IPC-2221 à côté",
    thermique:{modele:"etalement", k_stratifie:0.8, epaisseur_stratifie:1.6,
               cuivre_etaleur:0, h_surface:12, longueur_etalement:7.3,
               replis:["conductivité du stratifié"]},
    couches_externes:[0], vias:[], avertissements:[]
  },sur||{});
}

/* Un resultat de laboratoire : quatre carreaux d'un millimetre, en L, sur deux
   couches. Les valeurs sont choisies pour se reconnaitre du premier coup. */
function dcResSonde(){
  return {pas:1,
          noeuds:[[10,10,0],[11,10,0],[12,10,0],[10,11,0],[10,10,3]],
          potentiel:[3.3, 3.2, 3.1, 3.0, 2.9],
          densite:  [ 10,  20,  30,  40,  50],
          echauffement:[1, 2, 3, 4, 5]};
}

function dcSondeArmer(quoi){
  SIM.resDC=dcResSonde();
  SIM.dcIndex=simDCIndexer(SIM.resDC);
  SIM.dcImages={images:new Map([[0,{}],[3,{}]]), vmin:0, vmax:1,
                quoi:(quoi||"echauffement")};
  SIM.dcQuoi=quoi||"echauffement";
  SIM.ouvert=true; SIM.analyse="dc"; SIM.dcSonde=null;
}

/* Le decor commun aux deux essais qui suivent : un agresseur, une victime qui
   le longe, et un resultat serveur tel que `crosstalk` le rend vraiment —
   une ligne NEXT, pas de ligne FEXT (les deux vitesses etant egales, sa loi
   d'arrivee est plate et le serveur n'en trace aucune). */
function xtDecorChaleur(largeur){
  carte4c(); S.cuts=[]; S.vias=[]; clearSel();
  const agr={l:0,net:"agressor1",w:largeur,x1:5,y1:20,x2:28.99,y2:20};
  const vic={l:0,net:"victim1",  w:largeur,x1:5,y1:20+largeur+0.4,
             x2:28.99,y2:20+largeur+0.4};
  S.tracks.push(agr,vic); S.sel.tracks.add(agr); touch();
  const axe=[],valeurs=[];
  for(let i=0;i<400;i++){axe.push(23.99*i/399); valeurs.push(0.029*(1-i/399));}
  SIM_XT.res={etape0:{seuils:{distance_max:2.0}},
    couples:[{victime:"victim1",agresseur:"agressor1",confirmee:true,
              pire_db:-7.1,next_localise:true,fext_localise:false}],
    victimes:["victim1"], risques:[],
    carte_chaleur:{axe:axe,max:0.029,espacements:{},
      lignes:[{victime:"victim1",agresseur:"agressor1",sens:"next",
               confirmee:true,valeurs:valeurs,max:0.029}]}};
  SIM.ouvert=true; SIM.analyse="crosstalk";
  return {agr:agr, vic:vic};
}

function carteVariantes(){
  carteVide();
  S.variantes=varVide();
  for(const [r,v,pk,x] of [["R1","10k","0603",10],["R2","10k","0603",20],["C1","100n","0402",30],["U1","MCU","SOIC-8",40]]){
    const f=mkFp(r,v,pk,pk==="SOIC-8"?8:2);f.x=x;f.y=20;S.fps.push(f);
  }
  touch();
  // le schéma qui les décrit : Lite ne pose ni R2 ni C1
  return {format:"schemedit-2",variantes:{liste:[{id:"v1",nom:"Lite"},{id:"v2",nom:"Pro"}],active:"v1"},
    pages:[{name:"Essai",comps:[{ref:"R1",type:"resistor"},{ref:"R2",type:"resistor",nonMonte:["v1"]},
      {ref:"C1",type:"capacitor",nonMonte:["v1","inconnue"]},{ref:"U1",type:"ic",nonMonte:["v2"]}]}]};
}

/* Le PDF en chaîne latin1 : un octet, un caractère — les décalages de la
   table xref se vérifient directement dessus. */
function dfLatin(pdf){return Buffer.from(pdf).toString("latin1");}

/* Les textes de cote posés à la main sur une feuille (pas les cotes hors
   tout calculées : leur `lieu` est vide). */
function dfCotesTxt(F){return F.items.filter(it=>it.t==="t"&&it.cat==="cote"&&it.lieu).map(it=>it.s);}

function plateauPoser(P){S.board.pts=P;boardChanged();}

/* Le texte d'un PDF tel qu'un lecteur le retrouve : chaque Tj décodé par la
   /ToUnicode de sa fonte (hexadécimal) ou lu en WinAnsi (littéral). */
function pdfObjet(t,id){
  const i=t.indexOf("\n"+id+" 0 obj\n");
  if(i<0)throw new Error("objet "+id+" absent");
  const d=i+String(id).length+8, f=t.indexOf("\nendobj",d);
  const corps=t.slice(d,f);
  const m=/\/Length (\d+)[^\n]*\nstream\n/.exec(corps);
  return {dict:corps.slice(0,corps.indexOf("\n")),flux:m?corps.substr(m.index+m[0].length,+m[1]):null};
}

function mdPdf(){return buildFabFiles().files.find(f=>/-MASTER-DRAWING\.pdf$/.test(f.name)).data;}

/* Le texte du Master Drawing tel qu'un lecteur le retrouve : chaque littéral
   décodé par la /ToUnicode d'un octet de sa fonte, ou lu tel quel (WinAnsi). */
function mdTextes(pdf){
  const t=dfLatin(pdf);
  const res=/\/Font << \/F1 (\d+) 0 R \/F2 (\d+) 0 R/.exec(t);
  const cartes={};
  for(const [nom,id] of [["1",res[1]],["2",res[2]]]){
    const tu=/\/ToUnicode (\d+) 0 R/.exec(pdfObjet(t,id).dict);
    if(!tu)continue;
    const m=new Map();
    for(const x of pdfObjet(t,tu[1]).flux.matchAll(/<([0-9A-F]{2})> <((?:[0-9A-F]{4})+)>/g))
      m.set(parseInt(x[1],16),Buffer.from(x[2],"hex").swap16().toString("utf16le"));
    cartes[nom]=m;
  }
  const out=[];
  for(const x of t.matchAll(/BT \/F(\d) [^\n]*? Td (\((?:\\[0-7]{3}|\\.|[^\\)])*\)) Tj ET/g)){
    const o=x[2].slice(1,-1).replace(/\\([0-7]{3}|.)/g,(a,b)=>b.length===3?String.fromCharCode(parseInt(b,8)):b);
    let s="";
    for(const c of o){
      if(!cartes[x[1]]){s+=c;continue;}
      const u=cartes[x[1]].get(c.charCodeAt(0));
      if(u==null)throw new Error("code "+c.charCodeAt(0)+" sans /ToUnicode");
      s+=u;
    }
    out.push({f:x[1],s});
  }
  return out;
}

/* mpRaz a quitté le code (rien ne l'appelait en marche) : le banc garde son geste */
function mpRaz(){for(const k in mpOuvert)delete mpOuvert[k];}

/* La fin du banc : les essais asynchrones attendent leur tour ici, puis le
   bilan et le code de sortie. Appelée une fois, après la dernière famille. */
function fin(){
(async()=>{
  for(const [name,fn] of T_ASYNC){
    try{await fn();console.log("  ok  "+name);ok++;}
    catch(e){console.log("  KO  "+name+" → "+e.message+"\n"+(e.stack||"").split("\n")[1]);ko++;}
  }
  console.log("\n"+ok+" essais réussis, "+ko+" en échec.");
  process.exit(ko?1:0);
})();
}

module.exports={fs,path,dom,realCanvas,ctxStub,listeners,noop,bcBus,code,EXPOSE,fire,key,firstDiff,sc,zoneDialog,NET,USINE,HORS_SUJET_BORD,T,T_ASYNC,TA,suiviDecor,suiviFin,tout45,chemin,viaSuivi,boitierSurPiste,boitierFin,glisseSur,XSS,assertPropre,assertPresent,fpLibRaz,NET_DP,carteDp,carteVide,pied,alea,plateau,carte4c,carteRegles,SIM_Y,SIM_X1,SIM_X2,SIM_W,simCarte,simZone,simCoupe,simCarteDesordre,dcCarte,dcBorne,dcResFiche,dcResSonde,dcSondeArmer,xtDecorChaleur,carteVariantes,dfLatin,dfCotesTxt,plateauPoser,pdfObjet,mdPdf,mdTextes,mpRaz,fin};
