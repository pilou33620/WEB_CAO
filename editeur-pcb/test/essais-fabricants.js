/* =============================================================================
   editeur-pcb/test/essais-fabricants.js
   Banc d'essai de l'éditeur PCB — capacités PCB, profils fabricants (JLCPCB),
   règles, profils d'impédance et PDN.
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-fabricants.js
   (ou node editeur-pcb/test/harness.js fabricants).
   ============================================================================= */
"use strict";
const {ctxStub,T,carte4c,carteRegles,SIM_Y,SIM_X1,SIM_X2,SIM_W,xtDecorChaleur}=require("./commun.js");

/* =============================================================================
   Banc d'essai : Capabilités PCB, Profils Fabricants (JLCPCB) & Règles
   ============================================================================= */
T("Capabilités PCB : vérification exhaustive du profil JLCPCB", () => {
  const p = PCB_DEFAULT_MFG_PROFILES.jlcpcb;
  if(!p) throw new Error("Profil JLCPCB absent");
  if(p.id !== "jlcpcb" || p.name !== "JLCPCB") throw new Error("Identifiant ou nom JLCPCB invalide");

  // 1. Couches & Impédance
  if(p.general.layerCount.min !== 1 || p.general.layerCount.max !== 32)
    throw new Error("Nombre de couches JLCPCB invalide (1-32 attendu)");
  if(!p.general.controlledImpedance.supported || p.general.controlledImpedance.tolerancePercent !== 10)
    throw new Error("Impédance contrôlée JLCPCB invalide");
  if(!Array.isArray(p.general.controlledImpedance.layers) || p.general.controlledImpedance.layers.length < 10)
    throw new Error("Liste des couches d'impédance contrôlée incomplète");

  // 2. Matériaux
  const mats = p.general.materials;
  if(!mats || !mats.some(m => m.type === "FR-4" && m.er === 4.5 && m.prepregs && m.prepregs["7628"] === 4.4))
    throw new Error("Matériau FR-4 ou préimprégnés manquants");
  if(!mats.some(m => m.type === "Aluminum-Core" && m.minDrill === 0.65))
    throw new Error("Spécification Aluminium JLCPCB manquante");
  if(!mats.some(m => m.type === "Copper-Core" && m.minDrill === 1.0))
    throw new Error("Spécification Cuivre dissipateur JLCPCB manquante");
  if(!mats.some(m => m.type === "RF PCB" && m.layers === 2))
    throw new Error("Spécification RF Rogers/PTFE JLCPCB manquante");

  // 3. Dimensions & Tolérances
  if(p.dimensions.max.fr4_1layer.w !== 606 || p.dimensions.max.fr4_2layer.w !== 670)
    throw new Error("Dimensions max FR4 1L/2L invalides");
  if(p.dimensions.max.fr4_2layer.oversizeW !== 1020 || p.dimensions.max.fr4_4layer.oversizeW !== 1016)
    throw new Error("Dimensions oversize JLCPCB manquantes");
  if(p.dimensions.min.fr4_rogers_ptfe.w !== 3 || p.dimensions.min.roundBoardSingle.w !== 20)
    throw new Error("Dimensions min JLCPCB invalides");
  if(p.dimensions.tolerance.cncRegular !== 0.2 || p.dimensions.tolerance.cncPrecision !== 0.1 || p.dimensions.tolerance.vScoring !== 0.4)
    throw new Error("Tolérances dimensionnelles CNC/V-scoring invalides");

  // 4. Épaisseur
  if(p.dimensions.thickness.min !== 0.4 || p.dimensions.thickness.max !== 4.5)
    throw new Error("Plage d'épaisseur 0.4-4.5 mm invalide");
  if(p.dimensions.thickness.toleranceGte1mmPercent !== 10 || p.dimensions.thickness.toleranceLt1mmMm !== 0.1)
    throw new Error("Tolérance d'épaisseur JLCPCB invalide");

  // 5. Cuivre (traces, espacements, anneaux)
  if(!Array.isArray(p.copper.weights) || p.copper.weights.length < 5)
    throw new Error("Poids de cuivre incomplets (1, 2, 2.5, 3.5, 4.5 oz attendus)");
  const w1oz = p.copper.weights[0];
  if(w1oz.minTrackWidth !== 0.10 || w1oz.minTrackSpacing !== 0.10)
    throw new Error("Minima de piste 1 oz (0.10 mm) invalides");
  const w2oz = p.copper.weights[2];
  if(w2oz.minTrackWidth !== 0.16 || w2oz.minTrackSpacing !== 0.16)
    throw new Error("Minima de piste 2 oz (0.16 mm) invalides");
  if(p.copper.pthAnnularRingMinOverall !== 0.20 || p.copper.npthPadAnnularRingMin !== 0.45)
    throw new Error("Couronnes annulaires PTH / NPTH invalides");
  if(p.copper.bga.minPadDia !== 0.20 || p.copper.bga.enigRequiredUnderDia !== 0.25)
    throw new Error("Règles BGA JLCPCB invalides");
  if(p.copper.traceCoils.maskedMin !== 0.15)
    throw new Error("Règle serpentins bobines invalide");

  // 6. Perçage & Vias
  if(p.drilling.drillDiameterMin.layer2Plus !== 0.15 || p.drilling.drillDiameterMin.layer1 !== 0.30)
    throw new Error("Diamètres de forets minimaux invalides");
  if(p.drilling.drillDiameterMin.aluminum !== 0.65 || p.drilling.drillDiameterMin.copperCore !== 1.0)
    throw new Error("Forets alu / cuivre invalides");
  if(p.drilling.holeSizeTolerance.pthPlus !== 0.13 || p.drilling.holeSizeTolerance.pthMinus !== 0.08)
    throw new Error("Tolérance de trou traversant invalide");
  if(p.drilling.holeSizeTolerance.pressFit !== 0.05)
    throw new Error("Tolérance press-fit invalide");
  if(p.drilling.blindBuriedViasSupported !== false)
    throw new Error("Trous borgnes doivent être false chez JLCPCB");
  if(p.drilling.vias.minHoleSize !== 0.15 || p.drilling.vias.minViaDiameter !== 0.25)
    throw new Error("Vias minimaux (0.15 / 0.25 mm) invalides");
  if(p.drilling.slots.platedMinW_2layer !== 0.50 || p.drilling.slots.nonPlatedMinW !== 1.0)
    throw new Error("Fentes fraisées invalides");
  if(p.drilling.castellatedHoles.minHoleDia !== 0.50 || p.drilling.castellatedHoles.holeToEdgeMin !== 1.0)
    throw new Error("Demi-trous métallisés (castellations) invalides");
  if(p.drilling.platedEdges.minPcbSize !== 10 || p.drilling.platedEdges.finishRequired !== "ENIG")
    throw new Error("Bords métallisés invalides");
  if(p.drilling.rectangularHolesSupported !== false)
    throw new Error("Trous rectangulaires sans arrondis doivent être non supportés");

  // 7. Masque & Sérigraphie
  if(p.general.solderMask.expansionRatio !== "1:1" || p.general.solderMask.clearanceToTraceMin !== 0.09)
    throw new Error("Masque LDI 1:1 ou dégagement trace invalide");
  if(p.general.solderMask.bridgeMin["1oz_colors"] !== 0.10)
    throw new Error("Pont de vernis 1 oz invalide");
  if(p.general.solderMask.pluggedVias.maxViaDia !== 0.50)
    throw new Error("Vias bouchés vernis max 0.5 mm invalide");
  if(p.silkscreen.minLineWidth !== 0.15 || p.silkscreen.minTextHeight !== 1.0 || p.silkscreen.preferredWidthToHeightRatio !== "1:6")
    throw new Error("Spécifications de sérigraphie invalides");

  // 8. Découpe & Panélisation
  if(p.outline.routed.copperClearance !== 0.20 || p.outline.vCut.copperClearance !== 0.40)
    throw new Error("Dégagement cuivre découpe CNC / V-cut invalide");
  if(p.outline.vCut.vCutAngle !== 25 || p.outline.panelizationSpacingMin !== 2.0)
    throw new Error("Angle V-cut 25° ou espacement panélisation 2 mm invalide");
  if(p.outline.mouseBites.copperClearance !== 0.20 || p.outline.mouseBites.tabWidthMin !== 4.0)
    throw new Error("Règles attaches mouse-bites invalides");
});

T("Capabilités PCB : gestion multi-profils, création personnalisée et import/export JSON", () => {
  // Profils par défaut
  if(!PCB_DEFAULT_MFG_PROFILES.jlcpcb || !PCB_DEFAULT_MFG_PROFILES.generique ||
     !PCB_DEFAULT_MFG_PROFILES.eurocircuits || !PCB_DEFAULT_MFG_PROFILES.pcbway)
    throw new Error("Au moins 4 profils par défaut doivent être présents");

  // Bascule de profil
  carteRegles();
  const okAct = pcbSetActiveMfgProfile("eurocircuits");
  if(!okAct || pcbGetActiveMfgProfileId() !== "eurocircuits")
    throw new Error("Échec d'activation du profil Eurocircuits");

  // Création profil personnalisé
  const customP = pcbCreateCustomMfgProfile("jlcpcb", "test_mfg_fab", "Test Fabricant Spécial");
  if(!customP || customP.id !== "test_mfg_fab" || customP.name !== "Test Fabricant Spécial")
    throw new Error("Échec de création du profil personnalisé");
  if(pcbGetActiveMfgProfileId() !== "test_mfg_fab")
    throw new Error("Le profil personnalisé devait devenir le profil actif");

  // Export JSON
  const jsonStr = pcbExportMfgProfileToJson("test_mfg_fab");
  const parsed = JSON.parse(jsonStr);
  if(parsed.name !== "Test Fabricant Spécial" || parsed.id !== "test_mfg_fab")
    throw new Error("Export JSON invalide");

  // Import JSON
  parsed.id = "imported_fab";
  parsed.name = "Fabricant Importé Direct";
  const resImp = pcbImportMfgProfileFromJson(JSON.stringify(parsed));
  if(!resImp.ok || !resImp.profile || resImp.profile.id !== "imported_fab")
    throw new Error("Import JSON a échoué : " + (resImp.error || ""));
  if(pcbGetActiveMfgProfileId() !== "imported_fab")
    throw new Error("Le profil importé devait être activé");

  // Suppression profil personnalisé
  const delOk = pcbDeleteCustomMfgProfile("imported_fab");
  if(!delOk || PCB_MFG_PROFILES["imported_fab"])
    throw new Error("Suppression du profil personnalisé a échoué");

  pcbDeleteCustomMfgProfile("test_mfg_fab");
  pcbSetActiveMfgProfile("jlcpcb");
  if(pcbGetActiveMfgProfileId() !== "jlcpcb")
    throw new Error("Retour au profil JLCPCB a échoué");
});

T("Capabilités PCB : application automatique et création des règles de conception", () => {
  carteRegles();
  // Simuler une situation où S.rule et S.classes sont totalement absentes
  delete S.rule;
  delete S.classes;
  delete S.netClass;

  // L'application doit tout recréer automatiquement
  const res = pcbApplyMfgProfileToProject("jlcpcb", { createDedicatedClass: true });
  if(!res || !res.ok) throw new Error("pcbApplyMfgProfileToProject a échoué");

  if(!S.rule) throw new Error("S.rule devait être créé automatiquement");
  if(S.rule.mfgProfile !== "jlcpcb") throw new Error("mfgProfile devait être 'jlcpcb'");
  if(S.rule.edge < 0.20) throw new Error("Marge au bord devait être au moins 0.20 mm");
  if(S.rule.hole < 0.20) throw new Error("Trou à trou devait être au moins 0.20 mm");
  if(S.rule.mask !== 0.0) throw new Error("Masque devait passer à 0.00 mm (1:1 LDI)");

  if(!Array.isArray(S.classes) || S.classes.length < 2)
    throw new Error("S.classes devait être créé et contenir la classe dédiée");
  const defCl = S.classes.find(c => c.name === "Défaut");
  if(!defCl || defCl.w < 0.10 || defCl.clr < 0.10 || defCl.drill < 0.15 || defCl.via < 0.25)
    throw new Error("La classe Défaut ne respecte pas les minima JLCPCB");

  const jlcCl = S.classes.find(c => c.name === "JLCPCB Standard");
  if(!jlcCl) throw new Error("La classe 'JLCPCB Standard' devait être créée");

  // via ↔ via : l'écart cuivre du profil (pas la distance trou/piste) ; pastille ↔ piste : padToTrackClearance
  if(matGet("via", "via") < 0.09)
    throw new Error("Matrice Via ↔ Via devait être relevée à l'écart cuivre du profil");
  if(matGet("smd", "trk") < 0.10)
    throw new Error("Matrice Pastille CMS ↔ Piste devait être relevée à 0.10 mm");
});

T("Capabilités PCB : audit de conformité de la carte en temps réel", () => {
  carteRegles();
  pcbSetActiveMfgProfile("jlcpcb");

  // 1. Carte normale conforme
  S.board.w = 100; S.board.h = 80;
  S.cu = 2;
  S.tracks = [{ w: 0.25, net: "VCC", l: 0, pts: [{ x: 10, y: 10 }, { x: 30, y: 10 }] }];
  S.vias = [{ x: 20, y: 20, d: 0.8, drill: 0.3, a: 0, b: 1, net: "VCC" }];
  S.holes = [{ x: 50, y: 50, d: 3.0 }];
  S.rule.edge = 0.4;
  touch();

  const audit1 = pcbAuditBoardAgainstMfg(pcbGetMfgProfile("jlcpcb"));
  if(!Array.isArray(audit1) || audit1.length < 5)
    throw new Error("Audit incomplet");
  const echecs1 = audit1.filter(item => !item.ok);
  if(echecs1.length > 0)
    throw new Error("La carte conforme a produit des non-conformités : " + JSON.stringify(echecs1));

  // 2. Carte non-conforme (piste trop fine, trou trop petit, carte trop grande)
  S.tracks[0].w = 0.05; // 0.05 mm < 0.10 mm
  S.vias[0].drill = 0.08; // 0.08 mm < 0.15 mm
  S.board.w = 800; // 800 mm > 670 mm
  touch();

  const audit2 = pcbAuditBoardAgainstMfg(pcbGetMfgProfile("jlcpcb"));
  const badPiste = audit2.find(item => item.label === "Largeur de piste min");
  if(!badPiste || badPiste.ok) throw new Error("L'audit devait détecter la piste de 0.05 mm trop fine");

  const badDrill = audit2.find(item => item.label === "Diamètre de perçage min");
  if(!badDrill || badDrill.ok) throw new Error("L'audit devait détecter le foret de 0.08 mm trop fin");

  const badDim = audit2.find(item => item.label === "Format de la carte");
  if(!badDim || badDim.ok) throw new Error("L'audit devait détecter la carte hors gabarit (800 mm)");
});

T("Règles & contraintes : intégration complète de la page mfg dans RE_TREE et RE_PAGE", () => {
  carteRegles();
  // Vérifier la présence dans l'arbre
  const treeEntry = RE_TREE.find(c => c.cat === "Fabrication");
  if(!treeEntry || !treeEntry.n.some(item => item[0] === "mfg"))
    throw new Error("Entrée 'mfg' absente de RE_TREE sous Fabrication");
  if(reTitle("mfg") !== "Profil fabricant & Capabilités")
    throw new Error("Titre reTitle('mfg') incorrect : " + reTitle("mfg"));
  if(reCat("mfg") !== "Fabrication")
    throw new Error("Catégorie reCat('mfg') incorrecte : " + reCat("mfg"));

  // Ouverture de la page
  reOpen("mfg");
  if(!reIsOpen()) throw new Error("reOpen('mfg') devait ouvrir la fenêtre");
  const html = $("rePage").innerHTML;

  if(!html.includes("DRC-MFG")) throw new Error("Identifiant DRC-MFG absent");
  if(!html.includes("<svg")) throw new Error("Figure SVG manquante sur la page mfg");
  if(!html.includes("reMfgSelect")) throw new Error("Sélecteur reMfgSelect absent");
  if(!html.includes("reMfgApply")) throw new Error("Bouton d'application absent");
  if(!html.includes("mfg-table")) throw new Error("Tableau d'audit absent");
  if(!html.includes("JLCPCB")) throw new Error("Profil JLCPCB absent de la page");
  if(!html.includes("Général &amp; Matières") && !html.includes("Général & Matières"))
    throw new Error("Section des matières absente");

  // reFindings
  const findings = reFindings("mfg");
  if(!Array.isArray(findings)) throw new Error("reFindings('mfg') devait retourner une liste");

  reClose();
  if(reIsOpen()) throw new Error("reClose() devait fermer la fenêtre");
});

T("Règles de conception : validation Min / Typique / Max et bornage par les capabilités fabricant", () => {
  carteRegles();
  pcbSetActiveMfgProfile("jlcpcb");

  // 1. Initialisation des règles
  const rules = pcbGetProjectDesignRules();
  if(!rules || !rules.trackWidth)
    throw new Error("pcbGetProjectDesignRules devait initialiser les règles");

  // Vérification de l'exemple utilisateur : largeur min 0.10 mm, typique 0.21 mm, max 5.0 mm
  if(rules.trackWidth.min !== 0.10)
    throw new Error("Largeur min par défaut devait être 0.10 mm, trouvé : " + rules.trackWidth.min);
  if(rules.trackWidth.typ !== 0.21)
    throw new Error("Largeur typique devait être 0.21 mm, trouvé : " + rules.trackWidth.typ);
  if(rules.trackWidth.max !== 5.00)
    throw new Error("Largeur max par défaut devait être 5.00 mm, trouvé : " + rules.trackWidth.max);

  // 2. Bornage strict par les capabilités fabricant (impossibilité d'enfreindre la limite machine)
  // Essai de descendre la largeur min sous la borne usine de 0.10 mm
  pcbSetProjectDesignRule("trackWidth", "min", 0.05);
  if(rules.trackWidth.min < 0.10)
    throw new Error("La capabilité fabricant devait bloquer la largeur min à 0.10 mm (obtenu: " + rules.trackWidth.min + ")");

  // Essai de dépasser le plafond usine de 5.0 mm
  pcbSetProjectDesignRule("trackWidth", "max", 12.0);
  if(rules.trackWidth.max > 5.00)
    throw new Error("La capabilité fabricant devait bloquer la largeur max à 5.00 mm (obtenu: " + rules.trackWidth.max + ")");

  // Cohérence interne : typique entre min et max
  pcbSetProjectDesignRule("trackWidth", "typ", 0.35);
  if(rules.trackWidth.typ !== 0.35)
    throw new Error("Typique devait être mis à jour à 0.35 mm");
  // Propagation à la classe active
  const curW = typeof reCls === "function" ? reCls().w : (S.classes && S.classes[0] && S.classes[0].w);
  if(curW !== 0.35)
    throw new Error("La valeur typique devait être propagée à la classe courante (w=0.35)");

  // Perçage : JLCPCB autorise 0.15 mm min en 2 couches
  pcbSetProjectDesignRule("drill", "min", 0.05);
  if(rules.drill.min < 0.15)
    throw new Error("La capabilité fabricant devait bloquer le perçage min à 0.15 mm");

  // 3. Audit de conformité des règles
  const audit = pcbAuditRulesAgainstMfg(rules, pcbGetMfgProfile("jlcpcb"));
  if(!Array.isArray(audit) || audit.length < 5)
    throw new Error("Audit des règles incomplet");
  const badItems = audit.filter(item => !item.ok);
  if(badItems.length > 0)
    throw new Error("Les règles bornées ont produit des non-conformités : " + JSON.stringify(badItems));

  // 4. Réinitialisation aux valeurs recommandées
  const resetRules = pcbResetRulesToMfgRecommendations("jlcpcb");
  if(resetRules.trackWidth.typ !== 0.21)
    throw new Error("Reset devait restaurer la largeur typique de 0.21 mm");
});

T("Règles & contraintes : intégration de l'onglet mfg_rules et bascule avec mfg", () => {
  carteRegles();
  // 1. Présence dans l'arbre RE_TREE
  const treeEntry = RE_TREE.find(c => c.cat === "Fabrication");
  if(!treeEntry || !treeEntry.n.some(item => item[0] === "mfg_rules"))
    throw new Error("Entrée 'mfg_rules' absente de RE_TREE sous Fabrication");
  if(reTitle("mfg_rules") !== "Règles du Projet (Min / Typique / Max)")
    throw new Error("Titre reTitle('mfg_rules') incorrect : " + reTitle("mfg_rules"));
  if(reCat("mfg_rules") !== "Fabrication")
    throw new Error("Catégorie reCat('mfg_rules') incorrecte : " + reCat("mfg_rules"));

  // 2. Ouverture de la page mfg_rules
  reOpen("mfg_rules");
  if(!reIsOpen()) throw new Error("reOpen('mfg_rules') devait ouvrir la fenêtre");
  const html = $("rePage").innerHTML;

  if(!html.includes("DRC-MFG_RULES")) throw new Error("Identifiant DRC-MFG_RULES absent");
  if(!html.includes("<svg")) throw new Error("Figure SVG manquante sur la page mfg_rules");
  if(!html.includes("mfgTabCaps") || !html.includes("mfgTabRules"))
    throw new Error("Onglets de bascule mfgTabCaps / mfgTabRules absents");
  if(!html.includes("mfgRule_min_trackWidth"))
    throw new Error("Champ mfgRule_min_trackWidth absent");
  if(!html.includes("mfgRule_typ_trackWidth"))
    throw new Error("Champ mfgRule_typ_trackWidth absent");
  if(!html.includes("mfgRule_max_trackWidth"))
    throw new Error("Champ mfgRule_max_trackWidth absent");
  if(!html.includes("mfg-rules-table"))
    throw new Error("Tableau mfg-rules-table absent");
  if(!html.includes("reMfgRulesApply"))
    throw new Error("Bouton d'application reMfgRulesApply absent");

  // 3. Navigation par onglets croisés
  const tabCaps = $("mfgTabCaps");
  if(tabCaps){
    tabCaps.onclick();
    if(RE.page !== "mfg") throw new Error("Clic sur mfgTabCaps devait basculer à la page 'mfg'");
  }
  const tabRules = $("mfgTabRules");
  if(tabRules){
    tabRules.onclick();
    if(RE.page !== "mfg_rules") throw new Error("Clic sur mfgTabRules devait basculer à la page 'mfg_rules'");
  }

  // 4. reFindings
  const findings = reFindings("mfg_rules");
  if(!Array.isArray(findings)) throw new Error("reFindings('mfg_rules') devait retourner une liste");

  reClose();
  if(reIsOpen()) throw new Error("reClose() devait fermer la fenêtre");
});

T("Règles & contraintes : 2 onglets principaux d'en-tête (Règles vs Capabilités Fabricant)", () => {
  carteRegles();
  reOpen();
  if(!reIsOpen()) throw new Error("reOpen() devait ouvrir la fenêtre");

  // 1. Présence des 2 onglets d'en-tête
  const tabRules = $("reTabRules");
  const tabMfg = $("reTabMfg");
  if(!tabRules) throw new Error("Onglet #reTabRules absent de l'en-tête");
  if(!tabMfg) throw new Error("Onglet #reTabMfg absent de l'en-tête");

  // Par défaut, l'onglet Règles est actif
  if(RE.tab !== "rules") throw new Error("RE.tab devait valoir 'rules'");
  if(!tabRules.classList.contains("on")) throw new Error("#reTabRules devait avoir la classe 'on'");
  if(tabMfg.classList.contains("on")) throw new Error("#reTabMfg ne devait pas avoir la classe 'on'");

  // 2. Bascule vers l'onglet Capabilités Fabricant
  tabMfg.onclick();
  if(RE.tab !== "mfg") throw new Error("Clic sur tabMfg devait basculer RE.tab à 'mfg'");
  if(!tabMfg.classList.contains("on")) throw new Error("#reTabMfg devait devenir 'on'");
  if(tabRules.classList.contains("on")) throw new Error("#reTabRules ne devait plus être 'on'");

  // Vérifier la présence du tableau comparatif dans mfg
  const mfgHtml = $("rePage").innerHTML;
  if(!mfgHtml.includes("Comparatif : Bornes Usine vs Règles par Défaut du Projet"))
    throw new Error("Tableau comparatif des bornes usine absent de RE_PAGE.mfg");
  if(!mfgHtml.includes("Rôle des capabilités fabricant"))
    throw new Error("Bandeau d'explication du rôle des capabilités absent");

  // Vérifier que le changement de profil ne modifie pas les règles par défaut
  const rulesAvant = JSON.parse(JSON.stringify(pcbGetProjectDesignRules()));
  pcbSetActiveMfgProfile("eurocircuits");
  const rulesApres = pcbGetProjectDesignRules();
  if(rulesApres.trackWidth.typ !== rulesAvant.trackWidth.typ)
    throw new Error("Les capabilités fabricant ont modifié la règle typique de largeur de piste !");
  if(rulesApres.trackWidth.typ !== 0.21)
    throw new Error("La règle par défaut typique de 0.21 mm a été altérée");

  // 3. Bascule vers l'onglet Règles de conception
  tabRules.onclick();
  if(RE.tab !== "rules") throw new Error("Clic sur tabRules devait basculer RE.tab à 'rules'");
  if(!tabRules.classList.contains("on")) throw new Error("#reTabRules devait redevenir 'on'");
  if(tabMfg.classList.contains("on")) throw new Error("#reTabMfg ne devait plus être 'on'");

  reClose();
  if(reIsOpen()) throw new Error("reClose() devait fermer la fenêtre");
});

T("paire différentielle : la Piste 2 part en voisinage, jamais dans la ligne",()=>{
  /* MÊME CONTRAT QUE DANS LA VISIONNEUSE. Les deux moitiés d'une paire ne sont
     pas une ligne à deux morceaux : mises en cascade telles quelles, elles
     décriraient une ligne qui saute d'un net à l'autre et ne mesureraient
     AUCUN couplage — la partenaire n'étant pas là où il se lit. */
  carte4c(); S.cuts=[]; S.vias=[]; clearSel();
  const tp={l:0, net:"DIFF_P", w:SIM_W, x1:SIM_X1, y1:SIM_Y,   x2:SIM_X2, y2:SIM_Y};
  const tn={l:0, net:"DIFF_N", w:SIM_W, x1:SIM_X1, y1:SIM_Y+0.8, x2:SIM_X2, y2:SIM_Y+0.8};
  S.tracks.push(tp, tn); touch();

  const r=SIM_PCB.problemeDiff("DIFF_P","DIFF_N",simSaisie());
  if(r.erreur)throw new Error("aucun document rendu : "+r.erreur);

  const nets=new Set(r.doc.geometry.objects.map(o=>o.net));
  if(nets.size!==1||!nets.has("DIFF_P"))
    throw new Error("la ligne doit ne porter QUE la Piste 1 : "+JSON.stringify([...nets]));
  if(r.doc.net!=="DIFF_P")
    throw new Error("doc.net doit nommer la Piste 1, obtenu : "+r.doc.net);
  if(!r.doc.voisinage.length||r.doc.voisinage[0].net!=="DIFF_N")
    throw new Error("la Piste 2 doit être en tête du voisinage : "+
                    JSON.stringify(r.doc.voisinage.map(o=>o.net)));
  if(r.doc.voisinage.some(o=>o.net==="DIFF_P"))
    throw new Error("la Piste 1 ne doit pas être aussi dans le voisinage");
  if(JSON.stringify(r.doc.paires)!==JSON.stringify([["DIFF_P","DIFF_N"]]))
    throw new Error("la paire doit être déclarée : "+JSON.stringify(r.doc.paires));

  /* DEUX FOIS LE MÊME NET, ET UN NET INCONNU : deux erreurs de DÉSIGNATION,
     et un refus qui ne dit pas quoi faire fait rouvrir la carte pour rien. */
  const memeNet=SIM_PCB.problemeDiff("DIFF_P","DIFF_P",simSaisie());
  if(!memeNet.erreur||memeNet.erreur.indexOf("même net")<0)
    throw new Error("deux fois le même net doit être refusé : "+JSON.stringify(memeNet.erreur));
  if(!memeNet.conseil)throw new Error("le refus doit dire quoi faire");

  clearSel();
  const inconnu=SIM_PCB.problemeDiff("PAS_LA","DIFF_N",simSaisie());
  if(!inconnu.erreur||inconnu.erreur.indexOf("Piste 1")<0)
    throw new Error("un net inconnu en Piste 1 doit être nommé comme tel : "+JSON.stringify(inconnu));
  const inconnu2=SIM_PCB.problemeDiff("DIFF_P","PAS_LA",simSaisie());
  if(!inconnu2.erreur||inconnu2.erreur.indexOf("Piste 2")<0)
    throw new Error("un net inconnu en Piste 2 doit être nommé comme tel : "+JSON.stringify(inconnu2));
});


/* Un canevas qui ne dessine rien mais retient ce qu'on lui a demande. */
function xtCanevasMuet(){
  const vu={traits:0, epaisseurs:[]};
  vu.c={save(){},restore(){},beginPath(){},moveTo(){},lineTo(){},
        arc(){},fill(){},closePath(){},
        stroke(){vu.traits++;},
        set strokeStyle(v){}, set lineCap(v){}, set lineJoin(v){},
        set lineWidth(v){vu.epaisseurs.push(v);}};
  return vu;
}

T("crosstalk : la chaleur peinte couvre le cuivre, et son épaisseur ne suit pas le zoom",()=>{
  /* CE QUI A ETE TROUVE FAUX. L'epaisseur valait `px(2.5) + 0,10 mm` : une part
     qui RETRECIT quand on s'approche. Sur une piste de 0,8 mm elle faisait un
     filet de 0,5 mm en vue large et tombait vers 0,10 mm des qu'on zoomait pour
     la regarder — plus on cherchait a voir, moins il y avait a voir, et sur une
     piste large la carte passait pour absente. La visionneuse prenait depuis
     toujours 1,15 fois la largeur du cuivre ; c'est la MEME carte. */
  const d=xtDecorChaleur(0.8);
  try{
    if(Math.abs(simXtLargeurCuivre()-0.8)>1e-9)
      throw new Error("la largeur de reference est celle de la VICTIME : "+simXtLargeurCuivre());

    /* À DEUX ZOOMS TRES DIFFERENTS, la meme epaisseur — et toujours au moins
       la largeur du cuivre, sans quoi la piste depasse de sa propre carte. */
    const mesure=()=>{const v=xtCanevasMuet();
      simXtRisqueTrace(v.c,1); return v;};
    const memeScale=S.scale;
    S.scale=6.25;  const large=mesure();
    S.scale=400;   const pres=mesure();
    S.scale=memeScale;
    if(!large.traits||!pres.traits)
      throw new Error("la chaleur doit se peindre aux deux zooms : "+
                      large.traits+" / "+pres.traits);
    const eLarge=large.epaisseurs[0], ePres=pres.epaisseurs[0];
    if(Math.abs(eLarge-ePres)>1e-9)
      throw new Error("l'epaisseur ne doit plus dependre du zoom : "+eLarge+" vs "+ePres);
    if(eLarge<0.8)
      throw new Error("la chaleur doit COUVRIR le cuivre de 0,8 mm, obtenu "+eLarge);

    /* ET UN CUIVRE TRES FIN RESTE DESIGNABLE : le plancher en pixels reprend
       la main plutot que de laisser un trait d'un centieme de millimetre. */
    const fin=xtDecorChaleur(0.05);
    S.scale=6.25;
    const v=xtCanevasMuet(); simXtRisqueTrace(v.c,1);
    S.scale=memeScale;
    if(!(v.epaisseurs[0]>0.05))
      throw new Error("un cuivre fin doit rester visible : "+v.epaisseurs[0]);
  }finally{
    SIM.ouvert=false; SIM.analyse="impedance"; SIM_XT.res=null;
  }
});

T("crosstalk : le sens peint sans courbe ne peint rien — et c'est le sens, pas la carte",()=>{
  /* LE PIEGE A CONNAITRE, et la raison d'etre de cet essai. La carte de chaleur
     se peint DANS UN SENS (`SIM_XT.sens`). Quand les deux vitesses sont egales,
     le serveur ne trace AUCUNE courbe FEXT — sa loi d'arrivee est plate, aucune
     abscisse n'existe, et c'est un refus deliberé. Le cuivre reste alors vierge
     alors que la fiche, elle, affiche un verdict : on croit la carte cassee. */
  xtDecorChaleur(0.4);
  const memeSens=SIM_XT.sens;
  try{
    SIM_XT.sens="next";
    const a=xtCanevasMuet(); simXtPeindreChaleur(a.c,(x,y)=>[x,y],0.5);
    if(!a.traits)throw new Error("en NEXT la chaleur doit se peindre");

    SIM_XT.sens="fext";
    const b=xtCanevasMuet(); simXtPeindreChaleur(b.c,(x,y)=>[x,y],0.5);
    if(b.traits)throw new Error("en FEXT il n'y a aucune courbe : rien ne doit se peindre");

    /* CE N'EST PAS UN DEFAUT DE LA CARTE, ET ON DOIT POUVOIR LE DISTINGUER :
       la garde reste vraie, la geometrie reste projetee, seule la courbe
       manque. Un essai qui confondrait les deux laisserait passer une vraie
       panne de projection. */
    if(!simXtSurCuivre())
      throw new Error("le resultat porte bien une carte de chaleur");
    if(!(simXtProjVictimes()["victim1"]||[]).length)
      throw new Error("la victime reste projetee sur le cuivre");
    if(simXtCourbeDe("victim1","next")===null)
      throw new Error("la courbe NEXT, elle, existe");
    if(simXtCourbeDe("victim1","fext")!==null)
      throw new Error("la courbe FEXT est bien absente du resultat");
  }finally{
    SIM_XT.sens=memeSens;
    SIM.ouvert=false; SIM.analyse="impedance"; SIM_XT.res=null;
  }
});


/* --------------------------------------------------------------------------
   LE PROFIL LE LONG DU PARCOURS — IMPÉDANCE ET Z DIFFÉRENTIELLE
   --------------------------------------------------------------------------
   La réglette pose un viseur sur la piste, à l'abscisse lue ; en paire, un
   viseur par piste et un losange au milieu pour la Z_diff. Ce qu'on éprouve :
   que l'abscisse tombe sur le BON tronçon et le bon millimètre de cuivre, que
   le point de la Piste 2 soit celui qui fait FACE à la Piste 1, et que la
   piste désignée comme fautive soit celle dont la Z₀ s'écarte.
   -------------------------------------------------------------------------- */
function zpEtat(){
  return {ouvert:SIM.ouvert, analyse:SIM.analyse, lots:SIM.lots, res:SIM.res,
          objets:SIM.objets, doc:SIM.doc, actif:SIM.lotActif, pos:SIM_ZP.pos,
          p1:SIM.saisie.diffPiste1, p2:SIM.saisie.diffPiste2,
          paireN:SIM.saisie.paireN};
}
function zpRendre(e){
  SIM.ouvert=e.ouvert; SIM.analyse=e.analyse; SIM.lots=e.lots; SIM.res=e.res;
  SIM.objets=e.objets; SIM.doc=e.doc; SIM.lotActif=e.actif; SIM_ZP.pos=e.pos;
  SIM.saisie.diffPiste1=e.p1; SIM.saisie.diffPiste2=e.p2;
  SIM.saisie.paireN=e.paireN;
  SIM_ZP.profil=null; SIM_ZP.src=null;
}
function zpSeg(z0,longueur){
  return {z0:z0, longueur:longueur, largeur:SIM_W, couche:1, topo:"micro"};
}

T("profil d'impédance : la réglette tombe sur le bon tronçon et le bon millimètre",()=>{
  const e=zpEtat();
  try{
    carte4c(); S.cuts=[]; S.vias=[]; clearSel();
    const t1={l:0, net:"SIG", w:SIM_W, x1:10, y1:SIM_Y, x2:20, y2:SIM_Y};
    const t2={l:0, net:"SIG", w:SIM_W, x1:20, y1:SIM_Y, x2:30, y2:SIM_Y};
    S.tracks.push(t1,t2); touch();
    const g=simSegments([t1,t2]);
    if(g.objets.length!==2)throw new Error("deux tronçons attendus, "+g.objets.length);
    const res={net:"SIG", ligne:{cumuls_valides:true},
               segments:[zpSeg(50,10),zpSeg(62,10)]};
    SIM.ouvert=true; SIM.analyse="impedance";
    SIM.lots=[{rang:1, net:"SIG", doc:{geometry:{objects:g.envoi}},
               objets:g.objets, res:res}];
    simLotMirroir(0); SIM_ZP.profil=null;
    const P=simZProfil();
    if(!P||Math.abs(P.total-20)>1e-6)throw new Error("longueur : "+(P&&P.total));
    SIM_ZP.pos=0.75;
    const m=simZCurseurMarques();
    if(m.length!==1)throw new Error("un viseur attendu, "+m.length);
    if(Math.abs(m[0].x-25)>1e-6||Math.abs(m[0].y-SIM_Y)>1e-6)
      throw new Error("le viseur doit être à x = 25 mm : "+m[0].x+" ; "+m[0].y);
    if(m[0].texte.indexOf("62")<0)
      throw new Error("à 15 mm on lit le second tronçon : "+m[0].texte);
    SIM_ZP.pos=0.25;
    if(simZCurseurMarques()[0].texte.indexOf("50")<0)
      throw new Error("à 5 mm on lit le premier tronçon");
    const h=simZProfilFiche();
    if(h.indexOf('id="simZpPos"')<0)
      throw new Error("la fiche doit porter la réglette");
    /* SEULE LA RÉGLETTE DÉPLACE LE CURSEUR : aucune zone de survol sur la
       courbe, sans quoi passer la souris dessus le ferait bouger. */
    if(h.indexOf("simZpZone")>=0)
      throw new Error("la courbe ne doit pas suivre la souris");
    /* Le dessin passe sur un canevas factice sans rien lever. */
    simZPeindreCurseur(ctxStub(),1,(x,y)=>[x,y]);
    /* HORS DE SON ONGLET, RIEN : le viseur ne survit pas à un changement
       d'analyse. */
    SIM.analyse="crosstalk";
    if(simZCurseurMarques().length)throw new Error("viseur peint hors de l'onglet");
  }finally{zpRendre(e);}
});

T("profil diff : un viseur par piste, la Z_diff au milieu, et la piste fautive nommée",()=>{
  const e=zpEtat();
  try{
    carte4c(); S.cuts=[]; S.vias=[]; clearSel();
    const tp={l:0, net:"DIFF_P", w:SIM_W, x1:SIM_X1, y1:SIM_Y,     x2:SIM_X2, y2:SIM_Y};
    const tn={l:0, net:"DIFF_N", w:SIM_W, x1:SIM_X1, y1:SIM_Y+0.8, x2:SIM_X2, y2:SIM_Y+0.8};
    S.tracks.push(tp,tn); touch();
    SIM.analyse="diff";
    SIM.saisie.diffPiste1="DIFF_P"; SIM.saisie.diffPiste2="DIFF_N";
    SIM.saisie.paireN="DIFF_N";
    /* LA PISTE 2 EST AUSSI CALCULÉE POUR ELLE-MÊME : c'est le second lot. */
    const P0=simProblemes();
    if(!P0||P0.length!==2)throw new Error("deux problèmes attendus, "+(P0&&P0.length));
    if(!P0[1].inverse||P0[1].doc.net!=="DIFF_N")
      throw new Error("le second doit être la Piste 2, marqué inverse : "+
                      P0[1].doc.net);
    if(P0[1].doc.geometry.objects.some(o=>o.net!=="DIFF_N"))
      throw new Error("le second ne doit mettre en ligne QUE la Piste 2");
    const L=SIM_X2-SIM_X1;
    const ch=zd=>[{z_diff:zd, ecart:0.4, z_diff_net:"x", z_diff_declare:true}];
    SIM.ouvert=true;
    SIM.lots=[
      {rang:1, net:"DIFF_P", doc:P0[0].doc, objets:P0[0].objets,
       res:{net:"DIFF_P", ligne:{}, segments:[zpSeg(55,L)],
            couplage:{chaleur:ch(98)}}},
      {rang:2, net:"DIFF_N", inverse:true, doc:P0[1].doc, objets:P0[1].objets,
       res:{net:"DIFF_N", ligne:{}, segments:[zpSeg(62,L)],
            couplage:{chaleur:ch(97)}}}];
    simLotMirroir(0); SIM_ZP.profil=null;
    SIM_ZP.pos=0.5;
    const m=simZCurseurMarques();
    const de=r=>m.filter(q=>q.role===r)[0];
    const p1=de("p1"), p2=de("p2"), c=de("centre");
    if(!p1||!p2||!c)throw new Error("trois repères attendus : "+m.map(q=>q.role));
    if(Math.abs(p1.y-SIM_Y)>1e-6||Math.abs(p2.y-(SIM_Y+0.8))>1e-6)
      throw new Error("chaque viseur sur SA piste : "+p1.y+" / "+p2.y);
    if(Math.abs(p2.x-p1.x)>1e-6)
      throw new Error("la Piste 2 est lue EN FACE de la Piste 1 : "+p1.x+" / "+p2.x);
    if(Math.abs(c.y-(SIM_Y+0.4))>1e-6)throw new Error("la Z_diff se pose au milieu");
    if(c.texte.indexOf("98")<0)throw new Error("la Z_diff lue : "+c.texte);
    if(p1.texte.indexOf("55")<0||p2.texte.indexOf("62")<0)
      throw new Error("les Z₀ de chaque piste : "+p1.texte+" / "+p2.texte);
    if(p1.alerte||!p2.alerte)
      throw new Error("c'est la Piste 2 qui s'écarte, et elle seule");
    const h=simZProfilFiche();
    if(h.indexOf("DIFF_N")<0||h.indexOf("s’écarte")<0)
      throw new Error("la lecture doit nommer la piste fautive");
    simZPeindreCurseur(ctxStub(),1,(x,y)=>[x,y]);
  }finally{zpRendre(e);}
});

/* --------------------------------------------------------------------------
   PDN : la cavité du rail, lue sur la carte (révision PI)
   Quatre couches qui départagent les deux paires possibles :
     Top (signal) · 0,1 mm · Inner 1 masse · 1,2 mm · Inner 2 +3V3 PARTIEL ·
     0,2 mm (εr 3,8, tan δ 0,01) · Bottom masse
   Le +3V3 a deux masses en regard ; la cavité est la plus rapprochée,
   Inner 2 ↔ Bottom. L'adaptateur lisait `S.stackup` — qui n'existe pas —
   et rendait toujours 100 µm, sur toute la carte.
   -------------------------------------------------------------------------- */
function pdnCarte4c(){
  S.fps=[]; S.tracks=[]; S.vias=[]; S.zones=[]; S.cuts=[];
  S.board={x:0,y:0,w:100,h:80,pts:null};
  setCuCount(4,true);
  S.stack.di[0].t=0.1; S.stack.di[0].er=4.0; S.stack.di[0].df=0.02;
  S.stack.di[1].t=1.2; S.stack.di[1].er=4.5; S.stack.di[1].df=0.02;
  S.stack.di[2].t=0.2; S.stack.di[2].er=3.8; S.stack.di[2].df=0.01;
  for(let i=0;i<4;i++) S.stack.cu[i].t=0.035;
  setLayerRole(0,"signal");
  setLayerRole(1,"gnd","GND");
  setLayerRole(2,"signal");
  setLayerRole(3,"gnd","GND");
  // Le +3V3 : une zone partielle de 40 × 30 mm sur Inner 2, coin en (10, 5).
  S.zones.push({id:S.nextId++,l:2,net:"+3V3",auto:false,
                pts:[{x:10,y:5},{x:50,y:5},{x:50,y:35},{x:10,y:35}]});

  const c1=mkFp("C1","100nF","0402",2);
  c1.mpn="GCM155R71C104KA55"; c1.nets={1:"+3V3",2:"GND"}; c1.x=20; c1.y=15;
  const c2=mkFp("C2","10uF","0805",2);
  c2.nets={1:"+3V3",2:"GND"}; c2.x=30; c2.y=20; c2.side=1;
  // Un connecteur et un circuit intégré, tous deux sans type déclaré.
  const cn=mkFp("CN1","","HDR",2);
  cn.nets={1:"+3V3",2:"GND"}; cn.x=5; cn.y=5;
  const u1=mkFp("U1","MCU","SOIC",8);
  u1.nets={1:"+3V3",4:"GND",8:"+3V3"}; u1.x=40; u1.y=25;
  S.fps.push(c1,c2,cn,u1);
}

T("PDN (A1/A2) : cavité = paire rail ↔ masse la plus rapprochée, avec SON diélectrique", ()=>{
  pdnCarte4c();
  const cav=SIM_PCB.pdnCavitePlans("+3V3");
  if(!cav.trouve) throw new Error("cavité attendue : "+cav.raison);
  if(Math.abs(cav.epaisseurUm-200)>0.5) throw new Error("200 µm attendus (Inner 2 ↔ Bottom), obtenu "+cav.epaisseurUm);
  if(Math.abs(cav.er-3.8)>1e-9||Math.abs(cav.tanD-0.01)>1e-9) throw new Error("εr / tan δ de CE diélectrique attendus");
  if(cav.rangRail!==2||cav.rangGnd!==3) throw new Error("paire attendue 2 ↔ 3, obtenue "+cav.rangRail+" ↔ "+cav.rangGnd);
  // B5 : surface et emprise du cuivre en regard, origine au coin de la zone.
  if(Math.abs(cav.surfaceCm2-12)>1e-6) throw new Error("12 cm² attendus, obtenu "+cav.surfaceCm2);
  if(cav.dimXmm!==40||cav.dimYmm!==30||cav.x0Mm!==10||cav.y0Mm!==5)
    throw new Error("emprise 40 × 30 en (10, 5) attendue, obtenue "+JSON.stringify(cav));

  // Une découpe dans la zone retire son cuivre.
  S.cuts.push({id:S.nextId++,l:2,pts:[{x:20,y:10},{x:30,y:10},{x:30,y:20},{x:20,y:20}]});
  const cav2=SIM_PCB.pdnCavitePlans("+3V3");
  if(Math.abs(cav2.surfaceCm2-11)>1e-6) throw new Error("une découpe de 1 cm² doit laisser 11 cm², obtenu "+cav2.surfaceCm2);
});

T("PDN (A1) : une carte deux couches sans plan d'alimentation n'a pas de cavité", ()=>{
  S.fps=[]; S.zones=[]; S.cuts=[];
  S.board={x:0,y:0,w:100,h:80,pts:null};
  setCuCount(2,true);
  setLayerRole(0,"signal"); setLayerRole(1,"gnd","GND");
  const c=mkFp("C1","100nF","0402",2); c.nets={1:"+3V3",2:"GND"}; c.x=20; c.y=20;
  S.fps.push(c);
  const cav=SIM_PCB.pdnCavitePlans("+3V3");
  if(cav.trouve!==false) throw new Error("pas de zone +3V3 : trouve doit valoir false");
  if(cav.dimXmm!==100||cav.dimYmm!==80) throw new Error("le repli garde la taille de la carte");

  const memo={p:SIM_PDN.planActif,n:SIM_PDN.caviteNote,t:SIM_PDN.caviteTrouvee,r:SIM_PDN.rail,c:SIM_PDN.condensateurs};
  SIM_PDN.planActif=true;
  simPDNAppliquerCavite(cav);
  if(SIM_PDN.planActif!==false||!/\+3V3/.test(SIM_PDN.caviteNote))
    throw new Error("sans cavité : plan décoché et raison nommant le rail");
  // simCalculerPDN redessine le panneau : il doit être sur l'analyse PDN.
  const analyse=SIM.analyse; SIM.analyse="pdn";
  try{ simCalculerPDN(); } finally { SIM.analyse=analyse; }
  if(SIM_PDN.result.multiport) throw new Error("sans cavité, le solveur reste localisé");
  if(SIM_PDN.result.caviteTrouvee!==false) throw new Error("le résultat doit porter le constat");
  SIM_PDN.planActif=memo.p; SIM_PDN.caviteNote=memo.n; SIM_PDN.caviteTrouvee=memo.t;
  SIM_PDN.rail=memo.r; SIM_PDN.condensateurs=memo.c;
});

T("PDN (A3) : un circuit intégré ou un connecteur n'est plus un condensateur de découplage", ()=>{
  /* `Object.assign({type:"capacitor"}, fp, …)` faisait de toute empreinte sans
     type un condensateur : U1 entrait dans la liste comme un 100 nF. */
  pdnCarte4c();
  const refs=SIM_PCB.pdnCondensateurs("+3V3").map(c=>c.ref).sort().join(",");
  if(refs!=="C1,C2") throw new Error("C1,C2 attendus seuls, obtenu "+refs);
});

T("PDN (A4) : TM50 d'une carte de 400 mm est dans la liste des modes", ()=>{
  const modes=simPDNCalculerModesCavite(400,300,100,4.3,0.02,1e9);
  if(!modes.some(m=>m.m===5&&m.n===0)) throw new Error("TM50 (≈ 903 MHz) manquant");
  if(!modes.every(m=>m.f<=2.5e9)) throw new Error("un mode au-delà de la limite");
  // Une petite carte garde exactement ses modes d'avant.
  const petits=simPDNCalculerModesCavite(50,50,100,4.3,0.02,1e9).map(m=>m.modeStr).sort().join(",");
  if(petits!=="TM01,TM10,TM11") throw new Error("50 × 50 : TM01, TM10, TM11 attendus, obtenu "+petits);
});

T("PDN (B6/B7) : point observé sur U1, montage selon la profondeur de la cavité", ()=>{
  pdnCarte4c();
  const po=SIM_PCB.pdnPointObserve("+3V3");
  if(!po||po.ref!=="U1") throw new Error("U1 attendu, obtenu "+JSON.stringify(po));
  if(po.x!==30||po.y!==20) throw new Error("U1 attendu en (30, 20) dans la cavité, obtenu ("+po.x+", "+po.y+")");
  const caps=SIM_PCB.pdnCondensateurs("+3V3");
  const c1=caps.find(c=>c.ref==="C1"), c2=caps.find(c=>c.ref==="C2");
  if(c1.x!==10||c1.y!==10) throw new Error("C1 attendu en (10, 10) dans la cavité");
  const l1=0.50e-9+0.76e-9*(0.035+0.1+0.035+1.2-0.2);   // dessus → Inner 2
  const l2=1.00e-9+0.76e-9*(0-0.2);                     // dessous : Bottom EST le plan
  if(Math.abs(c1.lMount-l1)>1e-13) throw new Error("L_mount C1 attendue "+l1+", obtenue "+c1.lMount);
  if(Math.abs(c2.lMount-l2)>1e-13) throw new Error("L_mount C2 attendue "+l2+", obtenue "+c2.lMount);
  // Sans cavité, la table par boîtier est rendue telle quelle.
  if(simPDNInductanceMontage("0402")!==0.50e-9) throw new Error("table 0402 inchangée sans profondeur");
});

T("PDN (B8) : éditeur et visionneuse partagent parasites et base Murata", ()=>{
  pdnCarte4c();
  const caps=SIM_PCB.pdnCondensateurs("+3V3");
  const c1=caps.find(c=>c.ref==="C1"), c2=caps.find(c=>c.ref==="C2");
  const m=simPDNParasitesCapa({ref:"C1",val:"100nF",pkg:"0402",mpn:"GCM155R71C104KA55"});
  if(m.prov!=="spice"||c1.esr!==m.esr||c1.esl!==m.esl) throw new Error("C1 : mêmes parasites Murata que le helper partagé");
  if(Math.abs(c1.cap-1.02e-7)>1e-12) throw new Error("la capacité Murata mesurée (102 nF) doit primer sur la valeur nominale");
  const d=simPDNParasitesCapa({ref:"C2",val:"10uF",pkg:"0805"});
  if(c2.esr!==d.esr||c2.esl!==d.esl) throw new Error("C2 : valeurs typiques partagées attendues");
  if(d.esr!==0.008) throw new Error("10 µF → 8 mΩ (seuil flottant)");
});

T("PDN (B5) : surface et emprise se règlent séparément dans le panneau", ()=>{
  const memo={a:SIM_PDN.planDimXmm,b:SIM_PDN.planDimYmm,s:SIM_PDN.planSurfaceCm2};
  SIM_PDN.planDimXmm=40; SIM_PDN.planDimYmm=30; SIM_PDN.planSurfaceCm2=8;
  // Les champs portent l'état : un plan partiel reste partiel à la relecture.
  simPDNEcrireChamps();
  simPDNLireChamps();
  if(SIM_PDN.planSurfaceCm2!==8) throw new Error("8 cm² dans une boîte de 12 : la surface ne doit pas être recalée");
  document.getElementById("simPDNPlaneDimX").value="20"; document.getElementById("simPDNPlaneDimY").value="20";
  simPDNLireChamps();
  if(SIM_PDN.planSurfaceCm2!==4) throw new Error("boîte réduite à 4 cm² : la surface est ramenée à la boîte");
  SIM_PDN.planDimXmm=memo.a; SIM_PDN.planDimYmm=memo.b; SIM_PDN.planSurfaceCm2=memo.s;
  simPDNEcrireChamps();
});

/* --------------------------------------------------------------------------
   PDN : la réponse temporelle, les pics affinés, la bande jugée, le changement
   de rail et la carte modifiée.
   -------------------------------------------------------------------------- */
/* Tout l'état PDN mis de côté, un réseau posé, l'essai, puis tout remis. */
function pdnAvec(reglages,essai){
  const memo=Object.assign({},SIM_PDN), analyse=SIM.analyse;
  SIM.analyse="pdn";
  try{
    Object.assign(SIM_PDN,{rail:"+3V3",vdd:3.3,ripplePct:5,deltaIA:1,rVrmMOhm:20,fVrmKhz:50,planActif:false,
      caviteModesActif:true,planSurfaceCm2:null,planEpaisseurUm:100,planEr:4.3,planTanD:0.02,portTailleMm:1.5,
      caviteX0Carte:0,caviteY0Carte:0,fMin:1e4,fMax:1e9,fJugeMax:1e8,nbPoints:200,assistantActif:false,
      detecte:null,condensateurs:[],evenements:null,fiche:null,chargeInfo:null},reglages);
    return essai();
  }finally{ Object.assign(SIM_PDN,memo); SIM.analyse=analyse; simPDNEcrireChamps(); }
}
const pdnCapa=(ref,cap,esr,l)=>({ref:ref,val:"",cap:cap,esr:esr,esl:0.4*l,lMount:0.6*l,actif:true});

/* La même question posée au temps : régulateur R-L et branches R-L-C en
   parallèle, courant imposé, équations d'état intégrées par Runge-Kutta 4. */
function pdnCreteTemporelle(rV,fV,capas,front,tenue,iA,duree,dt){
  const lV=rV/(2*Math.PI*fV), L=capas.map(c=>c.esl+c.lMount), n=L.length;
  const S=1/lV+L.reduce((a,l)=>a+1/l,0);
  const di=t=>t<front?iA/front:(tenue==null||t<front+tenue)?0:t<2*front+tenue?-iA/front:0;
  const V=(d,x)=>{ let s=-rV*x[0]/lV-d; for(let k=0;k<n;k++)s+=(x[1+n+k]-capas[k].esr*x[1+k])/L[k]; return s/S; };
  const der=(d,x)=>{ const v=V(d,x), y=[(-rV*x[0]-v)/lV];
    for(let k=0;k<n;k++){ y[1+k]=(x[1+n+k]-capas[k].esr*x[1+k]-v)/L[k]; y[1+n+k]=-x[1+k]/capas[k].cap; } return y; };
  let x=new Array(1+2*n).fill(0), crete=0;
  const pas=(a,b,h)=>a.map((v,i)=>v+h*b[i]);
  for(let t=0;t<duree;t+=dt){
    const d=di(t+dt/2), a=der(d,x), b=der(d,pas(x,a,dt/2)), c=der(d,pas(x,b,dt/2)), e=der(d,pas(x,c,dt));
    x=x.map((v,i)=>v+dt/6*(a[i]+2*b[i]+2*c[i]+e[i]));
    crete=Math.max(crete,Math.abs(V(d,x)));
  }
  return crete;
}

T("PDN (PI-1) : un front est jugé par la réponse temporelle, d'accord avec une intégration indépendante", ()=>{
  const cas=[
    // 0,3 A en 20 ns sur 100 nF seul : lu à 0,35/t, « 8,3 mV, tient » ; 230 mV en réalité.
    {capas:[pdnCapa("C1",100e-9,0.02,1e-9)], ev:{type:"charge",iA:0.3,frontNs:20}, attendu:0.230},
    {capas:[pdnCapa("C1",10e-6,0.005,1.3e-9),pdnCapa("C2",100e-9,0.02,1e-9)], ev:{type:"charge",iA:1,frontNs:50}},
    {capas:[pdnCapa("C1",1e-6,0.01,1e-9),pdnCapa("C2",10e-9,0.05,0.8e-9)], ev:{type:"reveil",iA:0.2,frontNs:2000}},
    // Huit sorties : une impulsion, puis la même bornée à 4 mA par broche (elle dure plus longtemps).
    {capas:[pdnCapa("C1",100e-9,0.02,1e-9)], ev:{type:"gpio",n:8,cPf:30,frontNs:3}},
    {capas:[pdnCapa("C1",100e-9,0.02,1e-9)], ev:{type:"gpio",n:8,cPf:30,frontNs:3,iMaxA:0.004}}];
  for(const c of cas) pdnAvec({condensateurs:c.capas,assistantActif:true,evenements:[Object.assign({id:1,nom:"x",actif:true},c.ev)]},()=>{
    simCalculerPDN();
    const l=simPDNBilanEvenements(SIM_PDN.result).lignes[0], e=simPDNEvaluerEvenement(c.ev,3.3);
    const ref=pdnCreteTemporelle(0.02,5e4,c.capas,e.front,e.tenue,e.dI,6e-6,Math.min(e.front/20,1e-9));
    if(Math.abs(l.dV/ref-1)>0.03) throw new Error(JSON.stringify(c.ev)+" : "+l.dV+" V au lieu de "+ref);
    if(c.attendu&&(Math.abs(l.dV-c.attendu)>0.003||l.ok!==false)) throw new Error("230 mV pour 165 admis : dépassement attendu, obtenu "+l.dV);
  });
});

T("PDN (PI-1) : une horloge est jugée aussi sur ses harmoniques", ()=>{
  const memo={e:SIM_PDN.evenements,v:SIM_PDN.vdd};
  try{
    SIM_PDN.vdd=3.3; SIM_PDN.evenements=[{id:2,type:"horloge",nom:"H",iA:0.1,fHz:1e7,actif:true}];
    // Un pic de 3 Ω à 30 MHz : l'harmonique 3 y pèse 3/3 = 1 Ω, plus que 0,05 Ω au fondamental.
    const l=simPDNBilanEvenements({freqs:[1e6,2e7,3e7,4e7,1e9],zPdn:[0.05,0.05,3,0.05,0.05]}).lignes[0];
    if(Math.abs(l.zCarte-1)>1e-9) throw new Error("1 Ω attendu, obtenu "+l.zCarte);
  } finally { SIM_PDN.evenements=memo.e; SIM_PDN.vdd=memo.v; }
});

T("PDN (PI-2) : le maximum lu ne dépend plus de la grille", ()=>{
  const capas=[pdnCapa("C1",10e-6,0.003,1.1e-9),pdnCapa("C2",100e-9,0.01,0.8e-9),pdnCapa("C3",10e-9,0.03,0.7e-9)];
  const pose=[[10,12],[31,22],[44,35]];
  capas.forEach((c,i)=>{ c.x=pose[i][0]; c.y=pose[i][1]; });
  const nu={condensateurs:[],planActif:true,planDimXmm:100,planDimYmm:80,portXmm:30,portYmm:20,rVrmMOhm:2,fVrmKhz:100};
  const cav={condensateurs:capas,planActif:true,planDimXmm:50,planDimYmm:40,portXmm:21,portYmm:17,rVrmMOhm:2,fVrmKhz:100};
  for(const reseau of [nu,cav,Object.assign({},cav,{planActif:false})]) pdnAvec(Object.assign({fJugeMax:1e9},reseau),()=>{
    simCalculerPDN(); const page=SIM_PDN.result;
    SIM_PDN.nbPoints=12001; simCalculerPDN(); const fin=SIM_PDN.result;
    if(Math.abs(page.zMax/fin.zMax-1)>0.005) throw new Error(page.zMax+" Ω sur 200 points, "+fin.zMax+" Ω sur 12 001");
    if(page.freqs.length>600) throw new Error("coût non borné : "+page.freqs.length+" points");
    if(reseau===nu&&Math.abs(page.zMax-44.7)>0.5) throw new Error("plan nu : 44,7 Ω attendus, obtenu "+page.zMax);
  });
});

T("PDN (PI-6) : jugé jusqu'à 100 MHz par défaut, et un bord de bande n'est pas une anti-résonance", ()=>{
  const capas=[]; for(let i=0;i<8;i++) capas.push(pdnCapa("C"+(i+1),10e-6,0.005,0.8e-9));
  pdnAvec({condensateurs:capas,rVrmMOhm:2,fVrmKhz:100,deltaIA:1,fJugeMax:undefined},()=>{
    simCalculerPDN(); let r=SIM_PDN.result;
    // Huit fois 0,8 nH en parallèle, soit 0,1 nH, et les 3,18 nH du régulateur : 0,097 nH,
    // donc 61 mΩ à 100 MHz et 609 mΩ à 1 GHz, pour 165 admis.
    if(r.fJuge!==1e8||r.fZMax!==1e8||Math.abs(r.zMax-0.061)>0.001) throw new Error("61 mΩ à 100 MHz attendus, obtenu "+r.zMax+" à "+r.fZMax);
    if(!r.conforme||r.freqs[r.freqs.length-1]!==1e9) throw new Error("conforme sur la bande jugée, courbe tracée jusqu'à 1 GHz");
    if(!/de 10 kHz à 100\.0 MHz/.test(simRendrePDN())) throw new Error("le verdict dit la bande jugée");
    SIM_PDN.fJugeMax=1e9; simCalculerPDN(); r=SIM_PDN.result;
    const html=simRendrePDN();
    if(r.conforme||!r.auBord) throw new Error("jusqu'à 1 GHz : 609 mΩ au bord, non conforme");
    if(/Pic d'anti-résonance culminant/.test(html)||!/Ce n'est pas une anti-résonance/.test(html)) throw new Error("un bord de bande n'est pas une anti-résonance");
    if(!/id="simPDNDcBias"/.test(html)) throw new Error("la perte de capacité sous tension doit être dite");
    SIM_PDN.condensateurs.forEach(c=>{c.prov="datasheet";});
    if(/id="simPDNDcBias"/.test(simRendrePDN())) throw new Error("capacités saisies d'après la datasheet : plus rien à dire");
  });
});

/* +3V3 (Inner 2, 40 × 30 mm, C1 C2, U1), +1V2 (Inner 2, 20 × 15 mm, C3, U2), +1V8 sans plan ni condensateur. */
function pdnCarteRails(){
  pdnCarte4c();
  S.zones.push({id:S.nextId++,l:2,net:"+1V2",auto:false,pts:[{x:60,y:40},{x:80,y:40},{x:80,y:55},{x:60,y:55}]});
  const f=(r,v,p,n,x,y,nets)=>{ const q=mkFp(r,v,p,n); q.nets=nets; q.x=x; q.y=y; S.fps.push(q); };
  f("C3","1uF","0402",2,65,45,{1:"+1V2",2:"GND"});
  f("U2","FPGA","SOIC",8,75,50,{1:"+1V2",4:"GND",8:"+1V2"});
  f("U3","OSC","SOIC",8,5,70,{1:"+1V8",4:"GND"});
  f("U4","RF","SOIC",8,5,60,{1:"VDD_RF",4:"GND"});
}

T("PDN (PI-3/4/5) : changer de rail réécrit tout le panneau, Vdd et cavité comprises", ()=>{
  pdnCarteRails();
  const champ=id=>document.getElementById(id);
  pdnAvec({fJugeMax:1e9,railVdd:null},()=>{
    simPDNActualiserComposants(true); simBrancherPDN(); simCalculerPDN();
    const liste=champ("simPDNRail");
    const aller=rail=>{ liste.value=rail; liste.onchange(); };
    aller("+1V2");
    if(SIM_PDN.vdd!==1.2) throw new Error("Vdd lue dans « +1V2 » attendue, obtenu "+SIM_PDN.vdd);
    const z=SIM_PDN.result.zMax;
    champ("simPDNGo").onclick();                 // « Calculer » relit les champs
    if(SIM_PDN.planDimXmm!==20||SIM_PDN.planDimYmm!==15) throw new Error("l'emprise de l'ancien rail est revenue : "+SIM_PDN.planDimXmm);
    if(Math.abs(SIM_PDN.result.zMax/z-1)>1e-9) throw new Error("« Calculer » sans rien changer : "+z+" → "+SIM_PDN.result.zMax);
    aller("+1V8");
    if(SIM_PDN.result.multiport||SIM_PDN.condensateurs.length) throw new Error("+1V8 n'a ni plan ni condensateur");
    if(!/\+1V8/.test(SIM_PDN.result.caviteNote)||/\+1V2/.test(SIM_PDN.result.caviteNote)) throw new Error("note de l'ancien rail : "+SIM_PDN.result.caviteNote);
    if(champ("simPDNPlaneActif").checked) throw new Error("la case Plan doit suivre");
    aller("VDD_RF");
    if(SIM_PDN.vdd!==3.3||!/id="simPDNVddNote"/.test(simRendrePDN())) throw new Error("tension illisible : 3,3 V supposés, et dits");
    champ("simPDNVdd").value="1,1"; champ("simPDNVdd").oninput();
    if(SIM_PDN.vdd!==1.1||SIM_PDN.vddNote) throw new Error("une saisie lève l'avertissement");
    simPDNActualiserComposants(true);
    if(SIM_PDN.vdd!==1.1) throw new Error("redétecter le même rail garde la tension saisie");
  });
});

T("PDN (PI-7) : la carte modifiée est relue au calcul, les saisies gardées", ()=>{
  pdnCarteRails();
  pdnAvec({railVdd:null},()=>{
    simPDNActualiserComposants(true); simCalculerPDN();
    if(SIM_PDN.result.capasCount!==2||SIM_PDN.rev!==simRevision()) throw new Error("deux condensateurs, à la révision de la carte");
    // Saisies : l'épaisseur, C1 décoché, sa capacité relevée dans une datasheet.
    SIM_PDN.planEpaisseurUm=150;
    const c1=SIM_PDN.condensateurs.find(c=>c.ref==="C1");
    c1.actif=false; c1.cap=60e-9; c1.prov="datasheet";
    S.fps=S.fps.filter(f=>f.ref!=="C2");
    S.zones.find(z=>z.net==="+3V3").pts=[{x:10,y:5},{x:40,y:5},{x:40,y:35},{x:10,y:35}];
    touch();
    simCalculerPDN();
    if(SIM_PDN.condensateurs.some(c=>c.ref==="C2")) throw new Error("C2 supprimé reste compté");
    if(SIM_PDN.planDimXmm!==30) throw new Error("le plan redessiné doit être relu : "+SIM_PDN.planDimXmm);
    const n=SIM_PDN.condensateurs.find(c=>c.ref==="C1");
    if(SIM_PDN.planEpaisseurUm!==150||n.actif||n.cap!==60e-9) throw new Error("les saisies doivent survivre");
  });
});

T("PDN (PI-11/PI-12) : pastille traversée par une piste, et « 3M 100nF »", ()=>{
  // Une piste de 40 mm passe sur les deux pastilles sans y avoir d'extrémité : 20 mm entre elles.
  const p=simPDNCheminsPiste({segs:[{x1:0,y1:0,x2:40,y2:0,w:0.5,h:0.2,t:0.035}]},
    [{x:10,y:0.1,r:0.4}], new Map([["C1",[{x:30,y:0,r:0.4}]]])).get("C1");
  if(p.source!=="piste"||Math.abs(p.longueurMm-20)>1e-6) throw new Error("20 mm par la piste attendus, obtenu "+p.longueurMm+" ("+p.source+")");
  if(Math.abs(simValeurFarads("3M 100nF")-100e-9)>1e-18) throw new Error("« 3M 100nF » → "+simValeurFarads("3M 100nF"));
  if(simValeurFarads("3m")!==0||Math.abs(simValeurFarads("1mF")-1e-3)>1e-15) throw new Error("des millifarads s'écrivent avec leur F");
});

/* --------------------------------------------------------------------------
   PDN : la piste entre condensateur et charge, et le repère du point observé
   La carte type : deux couches, masse pleine dessous, le rail +2V8 routé en
   piste sur le dessus. U1 (la charge) en (10, 20) ; C6 à 2 mm de lui ; C0 au
   bout d'une piste de 30 mm, au pied du régulateur. Sans cavité, l'ancien
   modèle posait C0 au pied de U1.
   -------------------------------------------------------------------------- */
function pdnCarte2cPiste(){
  S.fps=[]; S.tracks=[]; S.vias=[]; S.zones=[]; S.cuts=[];
  S.board={x:0,y:0,w:60,h:40,pts:null};
  S.origin={x:0,y:0};
  setCuCount(2,true);
  S.stack.di[0].t=1.5; S.stack.cu[0].t=0.035; S.stack.cu[1].t=0.035;
  setLayerRole(0,"signal"); setLayerRole(1,"gnd","GND");
  const pose=(fp,x,y)=>{fp.x=x;fp.y=y;S.fps.push(fp);return fp;};
  const u1=pose(mkFp("U1","MCU","SOIC",8),10,20); u1.nets={1:"+2V8",4:"GND"};
  const c6=pose(mkFp("C6","100nF","0402",2),10,12); c6.nets={1:"+2V8",2:"GND"};
  const c0=pose(mkFp("C0","1uF","0603",2),40,5); c0.nets={1:"+2V8",2:"GND"};
  // Les pistes partent et arrivent au centre des pastilles « +2V8 ».
  const pad=(fp,n)=>padsWorld(fp).find(q=>String(q.n)===String(n));
  const pU=pad(u1,1), p6=pad(c6,1), p0=pad(c0,1);
  const w=0.5;
  // U1 → coude → C0 : un L de deux segments ; C6 se branche en T sur le premier.
  const coude={x:p0.x, y:pU.y};
  S.tracks.push({l:0,net:"+2V8",w:w,x1:pU.x,y1:pU.y,x2:coude.x,y2:coude.y});
  S.tracks.push({l:0,net:"+2V8",w:w,x1:coude.x,y1:coude.y,x2:p0.x,y2:p0.y});
  S.tracks.push({l:0,net:"+2V8",w:w,x1:p6.x,y1:p6.y,x2:p6.x,y2:pU.y});
  return {pU,p6,p0,coude,w};
}

T("PDN piste : inductance linéique d'une piste au-dessus de son plan (Hammerstad, Z₀ dans l'air / c)", ()=>{
  const l=simPDNInductanceLineique(0.5,1.5)*1e9;          // nH/mm
  if(Math.abs(l-0.637)>0.005) throw new Error("0,5 mm à 1,5 mm du plan : ≈ 0,637 nH/mm attendus, obtenu "+l.toFixed(4));
  // Plus large ou plus près du plan : moins d'inductance.
  if(!(simPDNInductanceLineique(2,1.5)<simPDNInductanceLineique(0.5,1.5))) throw new Error("plus large → moins de L");
  if(!(simPDNInductanceLineique(0.5,0.2)<simPDNInductanceLineique(0.5,1.5))) throw new Error("plus près du plan → moins de L");
  // Continuité au raccord des deux branches (w = h).
  const a=simPDNInductanceLineique(0.999,1), b=simPDNInductanceLineique(1.001,1);
  if(Math.abs(a-b)/a>0.01) throw new Error("les deux formules doivent se raccorder à w = h");
});

T("PDN piste : le chemin suit le cuivre du rail, jonctions en T comprises", ()=>{
  const g=pdnCarte2cPiste();
  const caps=SIM_PCB.pdnCondensateurs("+2V8");
  const c0=caps.find(c=>c.ref==="C0"), c6=caps.find(c=>c.ref==="C6");
  const l0=Math.abs(g.coude.x-g.pU.x)+Math.abs(g.p0.y-g.coude.y);
  // Descente de C6 jusqu'à la piste principale, puis la piste jusqu'à U1.
  const l6=Math.abs(g.pU.y-g.p6.y)+Math.abs(g.p6.x-g.pU.x);
  if(c0.pisteSource!=="piste"||Math.abs(c0.longueurPisteMm-l0)>0.01)
    throw new Error("C0 : "+l0.toFixed(2)+" mm de cuivre attendus, obtenu "+c0.longueurPisteMm+" ("+c0.pisteSource+")");
  if(c6.pisteSource!=="piste"||Math.abs(c6.longueurPisteMm-l6)>0.01)
    throw new Error("C6 : "+l6.toFixed(2)+" mm attendus (jonction en T), obtenu "+c6.longueurPisteMm);
  // Hauteur de retour : la masse est dessous, à 1,5 mm.
  const lp=simPDNInductanceLineique(g.w,1.5);
  if(Math.abs(c0.lPiste-l0*lp)>1e-13) throw new Error("L piste C0 attendue "+(l0*lp*1e9).toFixed(2)+" nH, obtenue "+(c0.lPiste*1e9).toFixed(2));
  const r=1.72e-8*1e3/(g.w*0.035)*l0;
  if(Math.abs(c0.rPiste-r)/r>1e-9) throw new Error("R piste C0 attendue "+r+", obtenue "+c0.rPiste);
  // L'inductance suit la longueur de cuivre, à largeur et hauteur égales.
  if(Math.abs(c0.lPiste/c6.lPiste-l0/l6)>1e-9) throw new Error("L piste proportionnelle à la longueur attendue");

  // Une piste coupée : C0 n'est plus joignable, repli à vol d'oiseau annoncé.
  S.tracks.pop(); S.tracks.pop(); S.tracks.shift();
  const c0b=SIM_PCB.pdnCondensateurs("+2V8").find(c=>c.ref==="C0");
  if(c0b.pisteSource!=="estimee") throw new Error("sans chemin de cuivre, la longueur doit être annoncée estimée");
});

T("PDN piste : sans cavité, la piste est en série avec son condensateur ; avec cavité, elle ne compte pas", ()=>{
  pdnCarte2cPiste();
  const memo={r:SIM_PDN.rail,c:SIM_PDN.condensateurs,p:SIM_PDN.planActif,a:SIM.analyse,v:SIM_PDN.rVrmMOhm};
  SIM.analyse="pdn";
  try{
    const c0=SIM_PCB.pdnCondensateurs("+2V8").find(c=>c.ref==="C0");
    SIM_PDN.planActif=false;
    // Un seul condensateur, C0 : sa résonance série descend quand on ajoute la piste.
    const fMin=cps=>{SIM_PDN.condensateurs=cps; simCalculerPDN();
      const r=SIM_PDN.result; let k=0; for(let i=1;i<r.zPdn.length;i++) if(r.zPdn[i]<r.zPdn[k]) k=i; return r.freqs[k];};
    // Un régulateur transparent (1 kΩ) : seul C0 dessine le creux.
    SIM_PDN.rVrmMOhm=1e6;
    const avec=fMin([c0]);
    if(!SIM_PDN.result.pistesComptees) throw new Error("le résultat doit dire que les pistes sont comptées");
    const sans=fMin([Object.assign({},c0,{lPiste:0,rPiste:0})]);
    const attendu=1/(2*Math.PI*Math.sqrt((c0.esl+c0.lMount+c0.lPiste)*c0.cap));
    if(!(avec<sans*0.5)) throw new Error("la piste de C0 doit faire nettement descendre sa résonance : "+avec+" contre "+sans);
    if(Math.abs(avec/attendu-1)>0.08) throw new Error("résonance attendue ≈ "+(attendu/1e6).toFixed(2)+" MHz, obtenue "+(avec/1e6).toFixed(2));
    // Avec une cavité, l'épandage porte le trajet : la piste est ignorée.
    SIM_PDN.planActif=true; SIM_PDN.caviteModesActif=false; SIM_PDN.planSurfaceCm2=null;
    SIM_PDN.condensateurs=[c0]; simCalculerPDN();
    const z1=SIM_PDN.result.zPdn.slice();
    SIM_PDN.condensateurs=[Object.assign({},c0,{lPiste:0,rPiste:0})]; simCalculerPDN();
    if(SIM_PDN.result.zPdn.some((z,i)=>Math.abs(z-z1[i])>1e-12*Math.max(1,z))) throw new Error("avec cavité, lPiste ne doit rien changer");
  } finally {
    SIM_PDN.rail=memo.r; SIM_PDN.condensateurs=memo.c; SIM_PDN.planActif=memo.p; SIM.analyse=memo.a;
    SIM_PDN.rVrmMOhm=memo.v;
  }
});

T("PDN repère : le point observé se saisit dans le repère AFFICHÉ, pas dans celui de la cavité", ()=>{
  /* Une origine utilisateur en (10, 10) et un plan +3V3 partiel qui commence
     en (10, 5) : trois repères différents. U1 est à (40, 25) dans le
     document, donc (30, 15) à l'écran, et (30, 20) dans la cavité. */
  pdnCarte4c();
  S.origin={x:10,y:10};
  const cav=SIM_PCB.pdnCavitePlans("+3V3");
  if(cav.x0Carte!==0||cav.y0Carte!==-5) throw new Error("origine de la cavité à l'écran attendue (0, -5), obtenue ("+cav.x0Carte+", "+cav.y0Carte+")");
  const po=SIM_PCB.pdnPointObserve("+3V3");
  if(po.xCarte!==30||po.yCarte!==15) throw new Error("U1 attendu en (30, 15) à l'écran, obtenu ("+po.xCarte+", "+po.yCarte+")");
  if(po.x!==30||po.y!==20) throw new Error("U1 attendu en (30, 20) dans la cavité");

  const memo={r:SIM_PDN.rail,c:SIM_PDN.condensateurs,a:SIM.analyse,m:SIM_PDN.caviteModesActif,s:SIM_PDN.planSurfaceCm2};
  SIM.analyse="pdn";
  try{
    SIM_PDN.rail="+3V3";
    simPDNAppliquerCavite(cav);
    SIM_PDN.portXmm=po.xCarte; SIM_PDN.portYmm=po.yCarte;   // ce que l'utilisateur lit et tape
    SIM_PDN.condensateurs=SIM_PCB.pdnCondensateurs("+3V3");
    simCalculerPDN();
    const r=SIM_PDN.result;
    if(r.portXmm!==30||r.portYmm!==20) throw new Error("le solveur doit ramener (30, 15) à (30, 20) dans la cavité, obtenu ("+r.portXmm+", "+r.portYmm+")");
    if(r.portXCarte!==30||r.portYCarte!==15) throw new Error("le résumé doit afficher les coordonnées saisies");
  } finally {
    S.origin={x:0,y:0};
    SIM_PDN.rail=memo.r; SIM_PDN.condensateurs=memo.c; SIM.analyse=memo.a;
    SIM_PDN.caviteModesActif=memo.m; SIM_PDN.planSurfaceCm2=memo.s;
    SIM_PDN.caviteX0Carte=0; SIM_PDN.caviteY0Carte=0;
  }
});

/* --------------------------------------------------------------------------
   PDN : l'assistant ΔI — « combien de courant d'un coup, et à quelle vitesse »
   -------------------------------------------------------------------------- */
T("Assistant ΔI : chaque événement donne son ΔI et sa fréquence", ()=>{
  const g=simPDNEvaluerEvenement({type:"gpio",n:8,cPf:20,frontNs:5},2.8);
  if(Math.abs(g.dI-0.0896)>1e-9) throw new Error("8 × 20 pF × 2,8 V / 5 ns = 89,6 mA attendus, obtenu "+g.dI);
  if(Math.abs(g.f-70e6)>1) throw new Error("front de 5 ns → 0,35 / 5 ns = 70 MHz attendus, obtenu "+g.f);
  const r=simPDNEvaluerEvenement({type:"reveil",iA:0.005,frontNs:1000},2.8);
  if(r.dI!==0.005||Math.abs(r.f-350e3)>1e-6) throw new Error("réveil : 5 mA à 350 kHz attendus");
  const h=simPDNEvaluerEvenement({type:"horloge",iA:0.005,fHz:32e6},2.8);
  if(h.f!==32e6) throw new Error("l'horloge tombe à sa propre fréquence");
  const c=simPDNEvaluerEvenement({type:"charge",iA:0.02,frontNs:10},2.8);
  if(c.dI!==0.02||Math.abs(c.f-35e6)>1) throw new Error("LED : 20 mA à 35 MHz attendus");
});

T("Assistant ΔI : ΔV = ΔI × Z(f) lu sur la courbe, comparé à la marge Vdd × ondulation", ()=>{
  const memo={v:SIM_PDN.vdd,o:SIM_PDN.ripplePct,e:SIM_PDN.evenements};
  try{
    SIM_PDN.vdd=2.8; SIM_PDN.ripplePct=5;                       // marge : 140 mV
    // Une courbe synthétique : 0,1 Ω à 100 kHz, 2 Ω à 100 MHz, droite en log-log.
    const res={freqs:[1e5,1e8], zPdn:[0.1,2]};
    const zMilieu=simPDNZa(res,Math.sqrt(1e5*1e8));
    if(Math.abs(zMilieu-Math.sqrt(0.1*2))>1e-9) throw new Error("interpolation log-log attendue");
    SIM_PDN.evenements=[
      {id:1,type:"reveil",iA:0.005,frontNs:1000,actif:true},
      {id:2,type:"gpio",n:8,cPf:20,frontNs:5,actif:true},
      {id:3,type:"charge",nom:"Relais",iA:0.5,frontNs:1000,actif:false}
    ];
    const b=simPDNBilanEvenements(res);
    if(Math.abs(b.tolV-0.14)>1e-12) throw new Error("marge 140 mV attendue");
    const [rev,gpio,rel]=b.lignes;
    if(!rev.ok) throw new Error("le réveil (5 mA sur ≈ 0,2 Ω) doit tenir");
    if(gpio.ok) throw new Error("8 sorties (90 mA sur ≈ 1,6 Ω) ne doivent pas tenir");
    if(Math.abs(gpio.dV-gpio.dI*simPDNZa(res,70e6))>1e-12) throw new Error("ΔV = ΔI × Z(f)");
    if(b.nbActifs!==2||b.nbOk!==1) throw new Error("1 / 2 tenus attendus (le relais est décoché)");
    if(Math.abs(b.dImax-0.0896)>1e-9) throw new Error("ΔI max des seuls événements actifs attendu");
    // Le rendu : les deux lignes, le verdict et l'étiquette « à vérifier ».
    SIM_PDN.evenements.push({id:4,type:"reveil",iA:0.01,frontNs:1000,actif:true,iSuppose:true});
    const html=simPDNRendreEvenements(res);
    if(!/Fiche de la charge/.test(html)||!/Appels de courant/.test(html)||!/tient/.test(html)||!/la marge/.test(html)||!/à vérifier/.test(html))
      throw new Error("le tableau doit montrer verdicts et valeurs à vérifier");
  } finally { SIM_PDN.vdd=memo.v; SIM_PDN.ripplePct=memo.o; SIM_PDN.evenements=memo.e; }
});

T("Assistant ΔI : saisie dans les unités affichées (mA, µs, MHz)", ()=>{
  const ev={id:1,type:"horloge",iA:0.01,fHz:16e6,iSuppose:true,fSupposee:true};
  simPDNEvLireChamp(ev,"iA_mA","4,5");
  simPDNEvLireChamp(ev,"f_MHz","32");
  if(Math.abs(ev.iA-0.0045)>1e-12||ev.fHz!==32e6) throw new Error("4,5 mA et 32 MHz attendus");
  if(ev.iSuppose||ev.fSupposee) throw new Error("une valeur saisie n'est plus « à vérifier »");
  simPDNEvLireChamp(ev,"iA_mA","abc");
  if(Math.abs(ev.iA-0.0045)>1e-12) throw new Error("une saisie illisible ne change rien");
});

T("Assistant ΔI : la fiche de la charge préremplit courant et horloge", ()=>{
  pdnCarte2cPiste();
  const u1=S.fps.find(f=>f.ref==="U1");
  const memo={e:SIM_PDN.evenements,c:SIM_PDN.chargeInfo};
  try{
    // Sans fiche : pas de courant inventé, l'assistant le marque « à vérifier ».
    let info=SIM_PCB.pdnInfosCharge("+2V8");
    if(info.ref!=="U1"||info.courantA!=null) throw new Error("sans fiche, pas de courant rendu : "+JSON.stringify(info));
    SIM_PDN.evenements=null; SIM_PDN.chargeInfo=null;
    simPDNPreparerEvenements(info);
    if(!SIM_PDN.evenements[0].iSuppose) throw new Error("courant inconnu → « à vérifier »");

    // Avec une fiche : 5 mA, 32 MHz.
    u1.specs={"Supply Current":"5 mA","Clock Frequency":"32 MHz"};
    info=SIM_PCB.pdnInfosCharge("+2V8");
    if(Math.abs(info.courantA-0.005)>1e-12||info.freqHz!==32e6) throw new Error("5 mA / 32 MHz attendus, obtenu "+JSON.stringify(info));
    SIM_PDN.evenements=null; SIM_PDN.chargeInfo=null;
    simPDNPreparerEvenements(info);
    const [rev,hor]=SIM_PDN.evenements;
    if(rev.iA!==0.005||rev.iSuppose||hor.fHz!==32e6||hor.fSupposee) throw new Error("réveil et horloge doivent reprendre la fiche");
    // Même charge : les saisies de l'utilisateur sont gardées.
    rev.iA=0.007;
    simPDNPreparerEvenements(info);
    if(SIM_PDN.evenements[0].iA!==0.007) throw new Error("une nouvelle détection sur la même charge ne doit pas effacer les saisies");
  } finally { delete u1.specs; SIM_PDN.evenements=memo.e; SIM_PDN.chargeInfo=memo.c; }
});

T("Assistant ΔI : chaque événement est reporté sur la courbe, à sa fréquence et à sa cible", ()=>{
  const memo={v:SIM_PDN.vdd,o:SIM_PDN.ripplePct,e:SIM_PDN.evenements,a:SIM_PDN.assistantActif};
  try{
    SIM_PDN.assistantActif=true;
    SIM_PDN.vdd=2.8; SIM_PDN.ripplePct=5;
    SIM_PDN.evenements=[{id:1,type:"reveil",iA:0.005,frontNs:1000,actif:true},
                        {id:2,type:"gpio",n:8,cPf:20,frontNs:5,actif:true}];
    const res={freqs:[1e4,1e9],zPdn:[0.1,5],zMax:5,zTarget:0.14/0.05,caviteModes:[],zVrm:[],zPlane:[]};
    const svg=simCourbePDN(res);
    const n=(svg.match(/<circle [^>]*r="6.5"/g)||[]).length;
    if(n!==2) throw new Error("2 repères d'événements attendus sur la courbe, obtenu "+n);
    if(!/#22c55e/.test(svg)||!/#f97316/.test(svg)) throw new Error("un repère vert (tient) et un orange (ne tient pas) attendus");
  } finally { SIM_PDN.vdd=memo.v; SIM_PDN.ripplePct=memo.o; SIM_PDN.evenements=memo.e; SIM_PDN.assistantActif=memo.a; }
});

T("Fiche de la charge : les valeurs de datasheet donnent les trois appels de courant", ()=>{
  const f=simPDNFicheDefaut({});
  Object.assign(f,{fClkMHz:32,iActifMa:5,iVeilleUa:1,tReveilUs:20,nSorties:8,tMonteeNs:5,cSortiePf:20,iSortieMaxMa:2});
  const [rev,hor,gpio]=simPDNEvenementsDepuisFiche(f,"U1",null);
  const e1=simPDNEvaluerEvenement(rev,2.8), e2=simPDNEvaluerEvenement(hor,2.8), e3=simPDNEvaluerEvenement(gpio,2.8);
  if(Math.abs(e1.dI-(0.005-1e-6))>1e-12) throw new Error("réveil : actif − veille = 4,999 mA attendus");
  if(Math.abs(e1.f-17500)>1e-6) throw new Error("réveil en 20 µs → 0,35 / 20 µs = 17,5 kHz attendus, obtenu "+e1.f);
  if(e2.f!==32e6||e2.dI!==0.005) throw new Error("horloge : 5 mA à 32 MHz attendus");
  // 20 pF × 2,8 V / 5 ns = 11,2 mA par sortie, borné à 2 mA par la datasheet.
  if(Math.abs(e3.dI-0.016)>1e-12) throw new Error("8 sorties bornées à 2 mA = 16 mA attendus, obtenu "+e3.dI);
  if(!/de U1/.test(rev.nom)) throw new Error("les événements nomment la charge");
  // Sans fiche : les champs indispensables sont « à vérifier ».
  const d=simPDNFicheDefaut({});
  for(const c of ["fClkMHz","iActifMa","nSorties"]) if(!d.suppose[c]) throw new Error(c+" doit être « à vérifier » par défaut");
  // Les champs ont tous leur mode d'emploi.
  for(const c of SIM_PDN_FICHE) if(!c.ou||!c.lib) throw new Error("le champ "+c.cle+" doit dire où le trouver");
});

T("Fiche de la charge : une saisie redéduit les appels, en gardant cases et charges ajoutées", ()=>{
  const memo={f:SIM_PDN.fiche,e:SIM_PDN.evenements,c:SIM_PDN.chargeInfo};
  try{
    SIM_PDN.chargeInfo={ref:"U1",cle:"R7F100GGG"};
    SIM_PDN.fiche=simPDNFicheCharger(SIM_PDN.chargeInfo);
    if(SIM_PDN.fiche.cle!=="R7F100GGG") throw new Error("la fiche est rangée sous la pièce, pas sous le repère");
    SIM_PDN.evenements=simPDNEvenementsDepuisFiche(SIM_PDN.fiche,"U1",null);
    SIM_PDN.evenements[2].actif=false;
    SIM_PDN.evenements.push({id:9,type:"charge",nom:"LED",iA:0.01,frontNs:10,actif:true});
    if(!simPDNFicheModifier("iActifMa","4,2")) throw new Error("saisie refusée");
    if(simPDNFicheModifier("iActifMa","abc")) throw new Error("une saisie illisible doit être refusée");
    const evs=SIM_PDN.evenements;
    if(Math.abs(evs[1].iA-0.0042)>1e-12||evs[1].iSuppose) throw new Error("l'horloge doit reprendre 4,2 mA, plus « à vérifier »");
    if(evs[2].actif!==false) throw new Error("une ligne décochée le reste");
    if(!evs.some(e=>e.id===9)) throw new Error("les charges ajoutées sont gardées");
    // La même pièce, redétectée : rien n'est effacé.
    simPDNPreparerEvenements({ref:"U1",cle:"R7F100GGG"});
    if(Math.abs(SIM_PDN.evenements[1].iA-0.0042)>1e-12) throw new Error("une nouvelle détection de la même pièce garde la fiche");
    // Une autre pièce : on repart de sa propre fiche.
    simPDNPreparerEvenements({ref:"U7",cle:"STM32G0"});
    if(SIM_PDN.fiche.cle!=="STM32G0"||!SIM_PDN.fiche.suppose.iActifMa) throw new Error("une autre pièce repart de sa propre fiche");
  } finally { SIM_PDN.fiche=memo.f; SIM_PDN.evenements=memo.e; SIM_PDN.chargeInfo=memo.c; }
});

T("Fiche de la charge : la tension min de la datasheet situe la marge d'ondulation", ()=>{
  const memo={f:SIM_PDN.fiche,e:SIM_PDN.evenements,v:SIM_PDN.vdd,o:SIM_PDN.ripplePct,c:SIM_PDN.chargeInfo};
  try{
    SIM_PDN.vdd=2.8; SIM_PDN.ripplePct=5; SIM_PDN.chargeInfo={ref:"U1"};
    SIM_PDN.fiche=simPDNFicheDefaut({}); SIM_PDN.fiche.vddMinV=1.6;
    SIM_PDN.evenements=simPDNEvenementsDepuisFiche(SIM_PDN.fiche,"U1",null);
    const html=simPDNRendreEvenements({freqs:[1e4,1e9],zPdn:[0.1,1]});
    if(!/1.6 V/.test(html)||!/43 %/.test(html)) throw new Error("(2,8 − 1,6) / 2,8 = 43 % de tolérance attendue dans la note");
  } finally { SIM_PDN.fiche=memo.f; SIM_PDN.evenements=memo.e; SIM_PDN.vdd=memo.v; SIM_PDN.ripplePct=memo.o; SIM_PDN.chargeInfo=memo.c; }
});

T("Fiche de la charge : la clé est la pièce de la charge (éditeur)", ()=>{
  pdnCarte2cPiste();
  const u1=S.fps.find(f=>f.ref==="U1");
  u1.mpn="R7F100GGG2DFB";
  try{
    const info=SIM_PCB.pdnInfosCharge("+2V8");
    if(info.cle!=="R7F100GGG2DFB") throw new Error("clé attendue : le MPN, obtenue "+info.cle);
  } finally { delete u1.mpn; }
});

T("PDN piste : un polygone de cuivre du rail conduit, et le chemin reste DANS le cuivre", ()=>{
  // Une piste épaisse de 20 × 2 mm dessinée en polygone : 18 mm entre les pastilles.
  const droite=simPDNCheminsPiste({segs:[],zones:[{pts:[{x:0,y:0},{x:20,y:0},{x:20,y:2},{x:0,y:2}],h:0.37,t:0.035}]},
    [{x:1,y:1,r:0.4}], new Map([["C1",[{x:19,y:1,r:0.4}]]])).get("C1");
  if(droite.source!=="piste"||Math.abs(droite.longueurMm-18)>0.5) throw new Error("18 mm attendus dans le polygone, obtenu "+droite.longueurMm+" ("+droite.source+")");
  const wEq=40/droite.longueurMm;
  if(Math.abs(droite.lH-droite.longueurMm*simPDNInductanceLineique(wEq,0.37))>1e-12) throw new Error("L = longueur × L'(aire / longueur, h)");
  // Un L : le chemin contourne le coude au lieu de couper à vol d'oiseau.
  const L=simPDNCheminsPiste({zones:[{pts:[{x:0,y:0},{x:20,y:0},{x:20,y:20},{x:18,y:20},{x:18,y:2},{x:0,y:2}],h:1,t:0.035}]},
    [{x:1,y:1,r:0.4}], new Map([["C1",[{x:19,y:19,r:0.4}]]])).get("C1");
  if(L.source!=="piste"||!(L.longueurMm>33&&L.longueurMm<39)) throw new Error("≈ 36 mm par le coude attendus (25 à vol d'oiseau), obtenu "+L.longueurMm);
  // Un trou coupe le passage : plus de chemin, repli annoncé.
  const coupe=simPDNCheminsPiste({zones:[{pts:[{x:0,y:0},{x:20,y:0},{x:20,y:2},{x:0,y:2}],
    trous:[[{x:9,y:-1},{x:11,y:-1},{x:11,y:3},{x:9,y:3}]],h:1,t:0.035}]},
    [{x:1,y:1,r:0.4}], new Map([["C1",[{x:19,y:1,r:0.4}]]])).get("C1");
  if(coupe.source!=="estimee") throw new Error("un trou qui coupe le polygone doit couper le chemin");
});

T("Assistant ΔI : ΔI du haut suit le plus gros appel de courant, sauf saisie à la main", ()=>{
  const memo={f:SIM_PDN.fiche,e:SIM_PDN.evenements,c:SIM_PDN.chargeInfo,d:SIM_PDN.deltaIA,m:SIM_PDN.deltaIManuel,v:SIM_PDN.vdd,o:SIM_PDN.ripplePct,a:SIM_PDN.assistantActif};
  try{
    SIM_PDN.assistantActif=true;
    SIM_PDN.vdd=2.8; SIM_PDN.ripplePct=5; SIM_PDN.deltaIManuel=false; SIM_PDN.deltaIA=1;
    SIM_PDN.fiche=null; SIM_PDN.evenements=null; SIM_PDN.chargeInfo=null;
    simPDNPreparerEvenements({ref:"U1",cle:"TEST-DI"});
    // Défauts : 8 sorties × 20 pF × 2,8 V / 5 ns = 89,6 mA, le plus gros.
    if(Math.abs(SIM_PDN.deltaIA-0.0896)>1e-9) throw new Error("ΔI = 89,6 mA attendu (le plus gros appel), obtenu "+SIM_PDN.deltaIA);
    if(Math.abs(SIM_PDN.zTarget-0.14/0.0896)>1e-6) throw new Error("Z_target doit suivre");
    simPDNFicheModifier("nSorties","2");
    if(Math.abs(SIM_PDN.deltaIA-0.0224)>1e-9) throw new Error("2 sorties → 22,4 mA attendus, obtenu "+SIM_PDN.deltaIA);
    // Tapé à la main : il ne bouge plus.
    SIM_PDN.deltaIManuel=true; SIM_PDN.deltaIA=0.5;
    simPDNFicheModifier("nSorties","8");
    if(SIM_PDN.deltaIA!==0.5) throw new Error("un ΔI saisi à la main ne doit pas être écrasé");
  } finally { Object.assign(SIM_PDN,{fiche:memo.f,evenements:memo.e,chargeInfo:memo.c,deltaIA:memo.d,deltaIManuel:memo.m,vdd:memo.v,ripplePct:memo.o,assistantActif:memo.a}); }
});

T("PDN verdict : l'ondulation estimée (plus gros ΔV) face à l'ondulation admise", ()=>{
  const memo={f:SIM_PDN.fiche,e:SIM_PDN.evenements,r:SIM_PDN.result,v:SIM_PDN.vdd,o:SIM_PDN.ripplePct,c:SIM_PDN.condensateurs,a:SIM_PDN.assistantActif};
  try{
    SIM_PDN.assistantActif=true;
    SIM_PDN.vdd=2.8; SIM_PDN.ripplePct=5;
    SIM_PDN.evenements=[{id:1,type:"reveil",nom:"Réveil de U1",iA:0.005,frontNs:1000,actif:true},
                        {id:3,type:"gpio",nom:"Sorties qui basculent ensemble",n:8,cPf:20,frontNs:5,actif:true}];
    SIM_PDN.fiche=simPDNFicheDefaut({});
    SIM_PDN.condensateurs=[];
    SIM_PDN.result={freqs:[1e4,1e9],zPdn:[0.1,5],zMax:5,fZMax:1e9,zTarget:1.56,conforme:false,capasCount:0,caviteModes:[],zVrm:[],zPlane:[],antiresonances:[]};
    const html=simRendrePDN();
    if(!/ONDULATION ESTIMÉE/.test(html)) throw new Error("le verdict principal doit donner l'ondulation estimée");
    if(!/Sorties qui basculent ensemble/.test(html)||!/Dépassement par/.test(html)) throw new Error("le verdict doit nommer l'appel fautif");
    if(!/Vérification la plus sévère/.test(html)) throw new Error("la cible unique reste affichée en second");
  } finally { Object.assign(SIM_PDN,{fiche:memo.f,evenements:memo.e,result:memo.r,vdd:memo.v,ripplePct:memo.o,condensateurs:memo.c,assistantActif:memo.a}); }
});

T("Assistant ΔI : décoché par défaut, le panneau reste simple (ΔI saisi, une seule cible)", ()=>{
  const memo={a:SIM_PDN.assistantActif,e:SIM_PDN.evenements,f:SIM_PDN.fiche,r:SIM_PDN.result,d:SIM_PDN.deltaIA,m:SIM_PDN.deltaIManuel,c:SIM_PDN.condensateurs,ch:SIM_PDN.chargeInfo,v:SIM_PDN.vdd,o:SIM_PDN.ripplePct};
  try{
    SIM_PDN.vdd=2.8; SIM_PDN.ripplePct=5;
    SIM_PDN.assistantActif=null;                 // rien dans le profil du banc
    if(simPDNAssistantActif()!==false) throw new Error("l'assistant doit être décoché par défaut");
    // Décoché : ΔI reste la saisie, même quand la charge est détectée.
    SIM_PDN.deltaIA=0.25; SIM_PDN.deltaIManuel=false; SIM_PDN.fiche=null; SIM_PDN.evenements=null; SIM_PDN.chargeInfo=null;
    simPDNPreparerEvenements({ref:"U1",cle:"TEST-SIMPLE"});
    if(SIM_PDN.deltaIA!==0.25) throw new Error("décoché, ΔI saisi ne doit pas être remplacé, obtenu "+SIM_PDN.deltaIA);
    SIM_PDN.condensateurs=[];
    SIM_PDN.result={freqs:[1e4,1e9],zPdn:[0.1,5],zMax:5,fZMax:1e9,zTarget:0.56,conforme:false,capasCount:0,caviteModes:[],zVrm:[],zPlane:[],antiresonances:[]};
    const html=simRendrePDN();
    if(/ONDULATION ESTIMÉE/.test(html)) throw new Error("décoché, pas d'ondulation estimée");
    if(!/DÉPASSEMENT DE L'IMPÉDANCE CIBLE/.test(html)) throw new Error("décoché, le verdict est celui de la cible unique");
    if(!/Assistant ΔI<\/b> \(désactivé\)/.test(html)||/Fiche de la charge/.test(html)) throw new Error("décoché, l'assistant n'est qu'une ligne grisée");
    if((simCourbePDN(SIM_PDN.result).match(/<circle [^>]*r="6.5"/g)||[]).length) throw new Error("décoché, pas de repères sur la courbe");
    // Coché : ΔI repart de l'assistant (89,6 mA par défaut), même après une saisie.
    SIM_PDN.deltaIManuel=true;
    simPDNBasculerAssistant(true);
    if(SIM_PDN.deltaIManuel||Math.abs(SIM_PDN.deltaIA-0.0896)>1e-9) throw new Error("coché : ΔI = plus gros appel de l'assistant attendu, obtenu "+SIM_PDN.deltaIA);
    if(!/ONDULATION ESTIMÉE/.test(simRendrePDN())) throw new Error("coché, l'ondulation estimée revient");
    simPDNBasculerAssistant(false);
    if(simPDNAssistantActif()) throw new Error("décochage");
  } finally { Object.assign(SIM_PDN,{assistantActif:memo.a,evenements:memo.e,fiche:memo.f,result:memo.r,deltaIA:memo.d,deltaIManuel:memo.m,condensateurs:memo.c,chargeInfo:memo.ch,vdd:memo.v,ripplePct:memo.o}); }
});

/* reFact échappe sa valeur : un nom déjà passé par esc() s'affichait « A&amp;B »,
   et le lien de la documentation usine en balises brutes. */
T("Capabilités fabricant : nom du profil échappé une seule fois, lien usine cliquable", () => {
  const memo = S.rule.mfgProfile;
  PCB_MFG_PROFILES.essai_esc = Object.assign(JSON.parse(JSON.stringify(PCB_MFG_PROFILES.jlcpcb)),
    {id:"essai_esc", name:"A&B <zz>", vendorUrl:"https://exemple.test/?a=1&b=2", _custom:true});
  S.rule.mfgProfile = "essai_esc";
  try {
    const h = RE_PAGE.mfg();
    if(/&amp;amp;|&amp;lt;/.test(h)) throw new Error("nom échappé deux fois");
    if(h.includes("<zz>")) throw new Error("nom non échappé");
    if(!h.includes('<a href="https://exemple.test/?a=1&amp;b=2"')) throw new Error("lien usine absent ou affiché en texte");
    if(h.includes("&lt;a href")) throw new Error("lien usine échappé en texte");
  } finally { delete PCB_MFG_PROFILES.essai_esc; S.rule.mfgProfile = memo; }
});

if(require.main===module)require("./commun.js").fin();
