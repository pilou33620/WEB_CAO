/* =============================================================================
   editeur-pcb/test/essais-pinout.js
   Banc d'essai de l'éditeur PCB — vérification et conformité du pinout PCB.
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-pinout.js
   (ou node editeur-pcb/test/harness.js pinout).
   ============================================================================= */
"use strict";
const {T,TA,carteVide}=require("./commun.js");

/* ==========================================================================
   Vérification et conformité du Pinout PCB (Pitch, Span, Boîtier, Nets)
   ========================================================================== */

T("Pinout PCB : conformité complète d'un composant (pas, taille de boîtier, broches)", ()=>{
  const schDoc = {
    pages: [{
      comps: [{
        ref: "U1",
        value: "NE555",
        pkg: "SOIC-8",
        npins: 8,
        pinout: [
          { number: 1, name: "GND", type: "power" },
          { number: 2, name: "TRIG", type: "input" },
          { number: 3, name: "OUT", type: "output" },
          { number: 4, name: "RESET", type: "input" },
          { number: 5, name: "CTRL", type: "passive" },
          { number: 6, name: "THRES", type: "input" },
          { number: 7, name: "DISCH", type: "output" },
          { number: 8, name: "VCC", type: "power" }
        ]
      }]
    }]
  };
  pcbDefinirSchema(schDoc);

  // Empreinte PCB conforme créée avec SOIC-8 (pitch 1.27, span 5.4, 8 pins)
  const fp = mkFp("U1", "NE555", "SOIC-8", 8);
  fp.nets = { 1: "GND", 8: "+5V" };
  S.fps = [fp];

  const diag = pcbVerifierPinoutComposant(pcbComposantsSchema().get("U1"), fp);
  if (!diag) throw new Error("Diagnostic non retourné");
  if (!diag.conforme) throw new Error("Le composant devrait être déclaré conforme");
  if (!diag.pitchCheck.ok) throw new Error("Le pas (pitch) 1.27mm devrait être conforme");
  if (!diag.spanCheck.ok) throw new Error("La taille de boîtier (span) 5.4mm devrait être conforme");
  if (!diag.pinCountCheck.ok) throw new Error("Le nombre de pastilles (8) devrait être conforme");
  if (diag.anomalies.length > 0) throw new Error("Aucune anomalie attendue : " + diag.anomalies.join(", "));

  const verifGlobale = pcbVerifierPinout();
  if (!verifGlobale.conforme) throw new Error("La vérification globale PCB devrait être conforme");
  if (verifGlobale.nbAnomalies !== 0) throw new Error("nbAnomalies devrait valoir 0");
});

T("Pinout PCB : une anomalie acquittée sort de l'alerte, et revient si elle change",()=>{
  const fpsAvant=S.fps, acqAvant=S.pinoutAcquits;
  try{
    pcbDefinirSchema({pages:[{comps:[{ref:"X1",npins:2,pinMap:["1","9"],pinNames:["A","B"]}]}]});   // « 9 » sans pastille
    const fp=mkFp("X1","","",3);fp.style="row";S.fps=[fp];S.pinoutAcquits={};touch();
    S.undo.length=0;const n0=0;          // la pile est pleine après les essais précédents
    if(pcbVerifierPinout().nbAnomalies!==1)throw new Error("le décor : une anomalie");
    if(!pcbAcquitterPinout("X1",true)||S.undo.length!==n0+1)throw new Error("acquitter : une étape d'historique");
    const r=pcbVerifierPinout();
    if(r.nbAnomalies!==0||!r.conforme||!r.composants[0].acquitte||pcbPinoutGroupes(r).acquittes.length!==1)throw new Error("acquittée : hors de l'alerte");
    pcbOuvrirDialoguePinout(r);const mo=document.getElementById("pcbPinoutModal");if(mo)mo.remove();   // la fenêtre s'ouvre avec le groupe « Acquittées »
    // relue du fichier
    loadDoc(JSON.parse(serialize()),true);
    if(pcbVerifierPinout().nbAnomalies!==0)throw new Error("l'acquittement part au fichier");
    // les anomalies changent (« 9 » devient « 8 ») : l'alerte revient
    pcbDefinirSchema({pages:[{comps:[{ref:"X1",npins:2,pinMap:["1","8"],pinNames:["A","B"]}]}]});touch();
    if(pcbVerifierPinout().nbAnomalies!==1)throw new Error("une autre anomalie n'est pas acquittée");
    pcbAcquitterPinout("X1",true);pcbAcquitterPinout("X1",false);
    if(pcbVerifierPinout().nbAnomalies!==1)throw new Error("ne plus acquitter");
  }finally{S.fps=fpsAvant;S.pinoutAcquits=acqAvant;touch();}
});
T("Pinout PCB : détection d'une mauvaise distance entre les pins (pitch)", ()=>{
  const schDoc = {
    pages: [{
      comps: [{
        ref: "U2",
        value: "ATmega328",
        pkg: "SOIC-28", // attend pitch 1.27 mm
        npins: 28
      }]
    }]
  };
  pcbDefinirSchema(schDoc);

  // Empreinte PCB avec un mauvais pas de 2.54 mm (type DIP au lieu de SOIC)
  const fp = mkFp("U2", "ATmega328", "SOIC-28", 28);
  fp.pitch = 2.54; // Mauvaise distance entre broches !
  S.fps = [fp];

  const diag = pcbVerifierPinoutComposant(pcbComposantsSchema().get("U2"), fp);
  if (diag.conforme) throw new Error("Une anomalie de pas doit être détectée");
  if (diag.pitchCheck.ok) throw new Error("pitchCheck devrait être faux");
  if (!diag.anomalies.some(a => a.toLowerCase().includes("pitch") || a.toLowerCase().includes("distance"))) {
    throw new Error("L'anomalie de pitch doit être explicitement mentionnée dans le diagnostic");
  }
  if (!diag.peutReposer) throw new Error("L'empreinte devrait proposer une correction automatique (peutReposer)");
});

T("Pinout PCB : détection d'une mauvaise taille / écartement du boîtier (span)", ()=>{
  const schDoc = {
    pages: [{
      comps: [{
        ref: "U3",
        value: "LM358",
        pkg: "DIP-8", // attend span 7.62 mm
        npins: 8
      }]
    }]
  };
  pcbDefinirSchema(schDoc);

  // Empreinte PCB avec un écartement incorrect de 4.0 mm
  const fp = mkFp("U3", "LM358", "DIP-8", 8);
  fp.span = 4.0; // Mauvaise taille de boîtier !
  S.fps = [fp];

  const diag = pcbVerifierPinoutComposant(pcbComposantsSchema().get("U3"), fp);
  if (diag.conforme) throw new Error("Une anomalie de span/boîtier doit être détectée");
  if (diag.spanCheck.ok) throw new Error("spanCheck devrait être faux");
  if (!diag.anomalies.some(a => a.toLowerCase().includes("taille") || a.toLowerCase().includes("boîtier") || a.toLowerCase().includes("écartement"))) {
    throw new Error("L'anomalie de taille de boîtier doit être mentionnée");
  }

  // Vérifier la correction automatique avec applyPkgGeom
  const okRepose = applyPkgGeom(fp);
  if (!okRepose) throw new Error("applyPkgGeom devrait réussir");
  const diagApres = pcbVerifierPinoutComposant(pcbComposantsSchema().get("U3"), fp);
  if (!diagApres.conforme) throw new Error("Le composant devrait être devenu conforme après reposer l'empreinte");
  if (!diagApres.spanCheck.ok) throw new Error("Le span devrait être redevenu conforme (7.62 mm)");
});

T("Pinout PCB : détection d'inversion alim / masse et court-circuit sur les broches", ()=>{
  const schDoc = {
    pages: [{
      comps: [{
        ref: "U4",
        value: "STM32F103",
        pkg: "LQFP-48",
        npins: 48,
        pinout: [
          { number: 1, name: "VBAT", type: "power" },
          { number: 8, name: "VSSA", type: "power" },
          { number: 9, name: "VDDA", type: "power" }
        ]
      }]
    }]
  };
  pcbDefinirSchema(schDoc);

  const fp = mkFp("U4", "STM32F103", "LQFP-48", 48);
  // Court-circuit : VSSA (masse) relié au net 3V3, et VDDA (alim) relié à GND !
  fp.nets = { 8: "3V3", 9: "GND" };
  S.fps = [fp];

  const diag = pcbVerifierPinoutComposant(pcbComposantsSchema().get("U4"), fp);
  if (diag.conforme) throw new Error("L'inversion alimentation/masse doit rendre le pinout non-conforme");
  const p8 = diag.pins.find(p => p.pin === 8);
  const p9 = diag.pins.find(p => p.pin === 9);
  if (!p8 || p8.statut !== "critique") throw new Error("La broche 8 (masse connectée à 3V3) doit être en statut critique");
  if (!p9 || p9.statut !== "critique") throw new Error("La broche 9 (alim connectée à GND) doit être en statut critique");
});

T("Pinout PCB : mise à jour de l'UI (bouton entête bCheckPinout et toast)", ()=>{
  // Création du bouton et toast dans le DOM stub
  let btn = document.getElementById("bCheckPinout");
  if (!btn) {
    btn = document.createElement("button");
    btn.id = "bCheckPinout";
    document.body.appendChild(btn);
  }

  const schDoc = {
    pages: [{
      comps: [{
        ref: "R1",
        value: "10k",
        pkg: "0805",
        npins: 2
      }]
    }]
  };
  pcbDefinirSchema(schDoc);

  const fp = mkFp("R1", "10k", "0805", 2);
  S.fps = [fp];

  const res = pcbVerifierEtNotifierPinout(false);
  if (!res || !res.conforme) throw new Error("Vérification R1 devrait réussir");
  if (!btn.className.includes("pcb-btn-pinout-ok")) {
    throw new Error("Le bouton bCheckPinout devrait avoir la classe pcb-btn-pinout-ok");
  }
  if (!btn.innerHTML.includes("Conforme")) {
    throw new Error("Le texte du bouton devrait indiquer Conforme");
  }

  const toast = document.getElementById("pcbPinoutToast");
  if (!toast) throw new Error("Le toast de notification de pinout devrait être présent dans le DOM");
  if (!toast.className.includes("ok")) throw new Error("Le toast devrait avoir la classe ok");
});

T("empreinte Trou metalise : reconnaissance géométrique, pastille oblongue et drill 1.2mm", ()=>{
  const pkgName = "Trou metalise diam. trou 1.2mm - dim. plated 2.54mmx1.6mm";
  const g = pkgGeom(pkgName, 1);
  if(!g) throw new Error("pkgGeom n'a pas reconnu : " + pkgName);
  if(g.pins !== 1) throw new Error("pins attendu 1, obtenu " + g.pins);
  if(!Array.isArray(g.pads) || g.pads.length !== 1) throw new Error("pads manquant dans pkgGeom");
  const p = g.pads[0];
  if(Math.abs(p.drill - 1.2) > 1e-4) throw new Error("drill attendu 1.2, obtenu " + p.drill);
  if(Math.abs(p.w - 2.54) > 1e-4) throw new Error("largeur w attendue 2.54, obtenue " + p.w);
  if(Math.abs(p.h - 1.6) > 1e-4) throw new Error("hauteur h attendue 1.6, obtenue " + p.h);
  if(p.shape !== "oval") throw new Error("forme attendue 'oval', obtenue " + p.shape);

  // Création par mkFp
  const fp = mkFp("TP1", "TP", pkgName, 1);
  const pads = padsOf(fp);
  if(pads.length !== 1) throw new Error("padsOf(fp) doit contenir 1 pastille");
  if(Math.abs(pads[0].drill - 1.2) > 1e-4) throw new Error("drill de pastille incorrect : " + pads[0].drill);
  if(Math.abs(pads[0].w - 2.54) > 1e-4 || Math.abs(pads[0].h - 1.6) > 1e-4) {
    throw new Error("dimensions pastille incorrectes : " + pads[0].w + "x" + pads[0].h);
  }

  // Import par netlist
  const nl = `* Netlist test
=== Composants ===
    TP1     TP                ` + pkgName + `
=== Feuille 1 — Schéma ===
NET "GND"
    TP1.1
`;
  carteVide();
  const res = applyNetlist(nl, true);
  if(res.err) throw new Error("Erreur import netlist : " + res.err);
  const importedFp = S.fps.find(f => f.ref === "TP1");
  if(!importedFp) throw new Error("TP1 non trouvé dans S.fps après import");
  const impPads = padsOf(importedFp);
  if(impPads.length !== 1) throw new Error("Pastilles de TP1 importé != 1");
  if(Math.abs(impPads[0].drill - 1.2) > 1e-4) throw new Error("drill après import != 1.2");
  if(impPads[0].net !== "GND") throw new Error("Net de la pastille TP1.1 attendu 'GND', obtenu: " + impPads[0].net);

  // Vérification de conformité pinout
  const diag = pcbVerifierPinoutComposant({ ref: "TP1", value: "TP", pkg: pkgName, npins: 1 }, importedFp);
  if(!diag || !diag.conforme) throw new Error("TP1 devrait être conforme : " + JSON.stringify(diag));
});

T("empreintes Barrettes 2.54 mm et 1.27 mm : reconnaissance et géométrie", ()=>{
  // Barrettes 2.54 mm
  const g254_4 = pkgGeom("HEADER-2.54-1x4", 4);
  if(!g254_4 || g254_4.pins !== 4 || g254_4.pitch !== 2.54 || g254_4.style !== "row") {
    throw new Error("Échec pkgGeom HEADER-2.54-1x4 : " + JSON.stringify(g254_4));
  }
  const fp254_4 = mkFp("J1", "CONN4", "HEADER-2.54-1x4", 4);
  const pads254 = padsOf(fp254_4);
  if(pads254.length !== 4) throw new Error("HEADER-2.54-1x4 doit avoir 4 pastilles");
  if(pads254[0].shape !== "rect" || pads254[1].shape !== "circ") throw new Error("Broche 1 carrée, suivantes rondes");
  if(pads254[0].drill <= 0) throw new Error("Les pastilles de barrette doivent être traversantes");

  // Barrettes double rangée 2.54 mm
  const g254_2x5 = pkgGeom("HEADER-2.54-2x5", 10);
  if(!g254_2x5 || g254_2x5.pins !== 10 || g254_2x5.style !== "dip" || g254_2x5.span !== 2.54) {
    throw new Error("Échec pkgGeom HEADER-2.54-2x5 : " + JSON.stringify(g254_2x5));
  }

  // Barrettes 1.27 mm
  const g127_4 = pkgGeom("HEADER-1.27-1x4", 4);
  if(!g127_4 || g127_4.pins !== 4 || g127_4.pitch !== 1.27 || g127_4.style !== "row") {
    throw new Error("Échec pkgGeom HEADER-1.27-1x4 : " + JSON.stringify(g127_4));
  }

  // Barrettes double rangée 1.27 mm
  const g127_2x5 = pkgGeom("HEADER-1.27-2x5", 10);
  if(!g127_2x5 || g127_2x5.pins !== 10 || g127_2x5.style !== "dip" || g127_2x5.span !== 1.27) {
    throw new Error("Échec pkgGeom HEADER-1.27-2x5 : " + JSON.stringify(g127_2x5));
  }
});

T("empreintes Connecteurs USB : USB-C-6P, USB-C-16P, MICRO-USB-B", ()=>{
  // USB-C 6P (Alim)
  const gC6 = pkgGeom("USB-C-6P", 5);
  if(!gC6 || !Array.isArray(gC6.pads) || gC6.pads.length !== 10) {
    throw new Error("USB-C-6P doit comporter 10 pastilles (6 CMS + 4 traversantes de blindage)");
  }
  const fpC6 = mkFp("J_USB1", "USB-C", "USB-C-6P", 5);
  const padsC6 = padsOf(fpC6);
  const smdC6 = padsC6.filter(p => p.drill === 0);
  const pthC6 = padsC6.filter(p => p.drill > 0);
  if(smdC6.length !== 6 || pthC6.length !== 4) {
    throw new Error("Mauvaise répartition CMS / traversant pour USB-C-6P : " + smdC6.length + " / " + pthC6.length);
  }

  // USB-C 16P
  const gC16 = pkgGeom("USB-C-16P", 8);
  if(!gC16 || !Array.isArray(gC16.pads) || gC16.pads.length !== 16) {
    throw new Error("USB-C-16P doit comporter 16 pastilles (12 CMS + 4 traversantes)");
  }
  const fpC16 = mkFp("J_USB2", "USB-C", "USB-C-16P", 8);
  const padsC16 = padsOf(fpC16);
  if(padsC16.length !== 16) throw new Error("Nombre de pastilles USB-C-16P incorrect : " + padsC16.length);

  // Micro-USB Type-B
  const gMicro = pkgGeom("MICRO-USB-B", 6);
  if(!gMicro || !Array.isArray(gMicro.pads) || gMicro.pads.length !== 9) {
    throw new Error("MICRO-USB-B doit comporter 9 pastilles (5 CMS + 4 traversantes)");
  }
  const fpMicro = mkFp("J_USB3", "MICRO-USB", "MICRO-USB-B", 6);
  const padsMicro = padsOf(fpMicro);
  if(padsMicro.length !== 9) throw new Error("Nombre de pastilles MICRO-USB-B incorrect : " + padsMicro.length);
});

T("empreintes Diodes & Protections : SOT-23-6 et SOD-523", ()=>{
  const gSOT = pkgGeom("SOT-23-6", 6);
  if(!gSOT || gSOT.pins !== 6 || gSOT.style !== "sop" || gSOT.pitch !== 0.95) {
    throw new Error("Échec pkgGeom SOT-23-6 : " + JSON.stringify(gSOT));
  }
  const fpSOT = mkFp("U_ESD", "USBLC6", "SOT-23-6", 6);
  const padsSOT = padsOf(fpSOT);
  if(padsSOT.length !== 6) throw new Error("SOT-23-6 doit avoir 6 pastilles");

  const gSOD = pkgGeom("SOD-523", 2);
  if(!gSOD || gSOD.pins !== 2 || gSOD.style !== "chip" || gSOD.span !== 1.6) {
    throw new Error("Échec pkgGeom SOD-523 : " + JSON.stringify(gSOD));
  }
});

T("importation netlist complète : intégration des 5 familles de nouveaux composants", ()=>{
  const nl = `* Netlist complète nouveaux composants
=== Composants ===
    U1      LM358             SOIC-8
    FB1     120R              0805
    D1      TVS               SOD-323
    U2      USBLC6            SOT-23-6
    J1      USB-C             USB-C-6P
    J2      USB-C             USB-C-16P
    J3      MICRO-USB         MICRO-USB-B
    J4      CONN4             HEADER-2.54-1x4
    J5      CONN2x5           HEADER-1.27-2x5
=== Feuille 1 — Schéma ===
NET "VBUS"
    J1.1  J2.1  J3.1  FB1.1
NET "GND"
    J1.2  J2.2  J3.5  U1.5  U2.2  D1.1
NET "VCC"
    FB1.2  U1.4  U2.5
NET "USB_DP"
    J2.3  J3.3  U2.1  J4.2
NET "USB_DM"
    J2.4  J3.2  U2.3  J4.3
NET "SHIELD"
    J1.5  J2.8  J3.6
`;
  carteVide();
  const res = applyNetlist(nl, true);
  if(res.err) throw new Error("Erreur import netlist : " + res.err);

  const refs = ["U1","FB1","D1","U2","J1","J2","J3","J4","J5"];
  for(const ref of refs) {
    const fp = S.fps.find(f => f.ref === ref);
    if(!fp) throw new Error("Composant manquant après import : " + ref);
    const pads = padsOf(fp);
    if(!pads.length) throw new Error("Aucune pastille pour " + ref);
  }

  // Vérifier qu'un signal commun (VBUS) est bien rattaché aux pastilles correspondantes
  const j1 = S.fps.find(f => f.ref === "J1");
  const j1Pads = padsOf(j1);
  const j1VbusPads = j1Pads.filter(p => p.n === 1);
  if(j1VbusPads.length !== 2) throw new Error("J1 devrait avoir 2 pastilles d'alim VBUS (n:1)");
  for(const p of j1VbusPads) {
    if(p.net !== "VBUS") throw new Error("Pastille VBUS de J1 mal rattachée : " + p.net);
  }

  // Vérifier J5 (HEADER-1.27-2x5)
  const j5 = S.fps.find(f => f.ref === "J5");
  if(j5.pitch !== 1.27 || j5.span !== 1.27 || j5.pins !== 10) {
    throw new Error("J5 (HEADER-1.27-2x5) géométrie incorrecte : " + JSON.stringify(j5));
  }
});

T("simulation EM - Z Différentielle : projection géométrique, piste partenaire et déduplication de paire", () => {
  S.tracks = [];
  const tP = { l: 0, net: "D_P", w: 0.2, x1: 10, y1: 10, x2: 10, y2: 40 };
  const tN = { l: 0, net: "D_N", w: 0.2, x1: 10.3, y1: 10, x2: 10.3, y2: 40 };
  const tLoin = { l: 0, net: "D_N", w: 0.2, x1: 50, y1: 10, x2: 50, y2: 40 };
  const tAutreCouche = { l: 1, net: "D_N", w: 0.2, x1: 10.3, y1: 10, x2: 10.3, y2: 40 };
  S.tracks.push(tP, tN, tLoin, tAutreCouche);

  // 2. Calcul du paramètre u sur la piste
  const uMid = simTrackU(tP, { x: 10, y: 25 });
  if (Math.abs(uMid - 0.5) > 1e-4) throw new Error("u au milieu devrait être 0.5, obtenu: " + uMid);

  // 3. Projection du segment sur la piste partenaire
  const proj = simProjSegmentSurPiste(tP, 0.2, 0.8, tN);
  if (!proj) throw new Error("La projection devrait réussir pour deux pistes couplées");
  if (Math.abs(proj.u1 - 0.2) > 1e-3 || Math.abs(proj.u2 - 0.8) > 1e-3) {
    throw new Error("u1 et u2 projetés invalides : " + JSON.stringify(proj));
  }

  // 4. Détection de lots appariés pour suppression des badges redondants (1) et (2)
  SIM.lots = [
    { net: "D_P", res: { couplage: { chaleur: [{ z_diff_net: "D_N" }] } } },
    { net: "D_N", res: { couplage: { chaleur: [{ z_diff_net: "D_P" }] } } }
  ];
  // En mode autre que zdiff, retourne false
  if (simLotsSontPaireDiff()) throw new Error("simLotsSontPaireDiff ne doit être actif qu'en mode zdiff");

  // Simule l'analyse en mode zdiff
  SIM.analyse = "zdiff";
  if (!simLotsSontPaireDiff()) throw new Error("Deux lots mutuellement appariés en zdiff doivent être reconnus comme paire");

  // 5. Test du rendu de l'accolade visuelle, centrage et déduplication pour la paire différentielle
  SIM.ouvert = true;
  SIM.analyse = "diff";
  const lotP = {
    net: "D_P",
    objets: [{ trk: tP, u1: 0, u2: 1 }],
    res: {
      segments: [{ longueur: 10, z0: 50 }],
      couplage: { chaleur: [{ z_diff: 100, z_diff_net: "D_N" }] }
    }
  };
  const lotN = {
    net: "D_N",
    objets: [{ trk: tN, u1: 0, u2: 1 }],
    res: {
      segments: [{ longueur: 10, z0: 50 }],
      couplage: { chaleur: [{ z_diff: 100, z_diff_net: "D_P" }] }
    }
  };
  SIM.lots = [lotP, lotN];
  simZDrawnLabels.clear();

  const canvasEd = {
    traits: [], cercles: [], txt: [], _p: null,
    save() {}, restore() {}, setTransform() {}, scale() {},
    stroke() { if (this._p) this.traits.push(this._p); this._p = null; },
    beginPath() { this._p = null; },
    moveTo(x, y) { this._p = [x, y, x, y]; },
    lineTo(x, y) { if (this._p) { this._p[2] = x; this._p[3] = y; } },
    arc(x, y, r) { this.cercles.push([x, y, r]); this._p = null; },
    rect() {}, roundRect() {}, fill() {},
    fillText(s, x, y) { this.txt.push({ s, x, y }); },
    measureText(s) { return { width: 6 * String(s).length }; },
    setLineDash() {}
  };

  SIM.objets = lotP.objets;
  SIM.res = lotP.res;

  /* Les traits viennent du peintre du cuivre (commun), comme dans simZTrace ;
     son propre tracé ne compte pas dans ce qui suit. */
  const traitsP = simZTraceLot(canvasEd, 1, lotP);
  canvasEd.traits.length = 0; canvasEd.cercles.length = 0;
  simZValeurs(canvasEd, 1, traitsP, lotP);

  if (canvasEd.txt.length !== 1 || canvasEd.txt[0].s !== "100,0 Ω") {
    throw new Error("Badge '100,0 Ω' attendu, obtenu: " + JSON.stringify(canvasEd.txt));
  }
  // tP est à x=10, tN est à x=10.3 => milieu calculé par w2s
  const expMidX = (w2s(10, 25).x + w2s(10.3, 25).x) / 2;
  if (Math.abs(canvasEd.txt[0].x - expMidX) > 1e-3) {
    throw new Error("Le cartouche doit être centré entre les deux pistes à " + expMidX + ", obtenu: " + canvasEd.txt[0].x);
  }
  if (canvasEd.cercles.length !== 2) {
    throw new Error("2 points de contact attendus (sur tP et tN), obtenu: " + canvasEd.cercles.length);
  }
  if (canvasEd.traits.length < 1) {
    throw new Error("La ligne pointillée de liaison doit être tracée");
  }

  // Second lot: déduplication
  SIM.objets = lotN.objets;
  SIM.res = lotN.res;
  simZValeurs(canvasEd, 1, simZTraceLot(canvasEd, 1, lotN), lotN);
  if (canvasEd.txt.length !== 1) {
    throw new Error("Le second lot ne doit pas dupliquer le badge");
  }

  /* LE PEINTRE ENTIER (commun/simulation-em.js, crochets SIM_PCB.z) : le cuivre
     des deux lots et celui de la piste partenaire, puis UNE étiquette de paire,
     sans numéro de lot (deux moitiés d'une même paire). */
  canvasEd.traits.length = 0; canvasEd.txt.length = 0; canvasEd.cercles.length = 0;
  simZTrace(canvasEd, 1);
  if (canvasEd.traits.length < 12) {
    throw new Error("Trois passes de cuivre par lot, piste partenaire comprise, attendues : " + canvasEd.traits.length);
  }
  if (canvasEd.txt.length !== 1 || canvasEd.txt[0].s !== "100,0 Ω") {
    throw new Error("Une seule étiquette de paire attendue, obtenu : " + JSON.stringify(canvasEd.txt));
  }

  SIM.analyse = "impedance";
  SIM.lots = [];
  SIM.ouvert = false;
  S.tracks = [];
});

T("pastilles de formes arbitraires : polygone, chanfrein, découpe thermique et export Gerber", function(){
  // 1. PAD_SHAPES et padShape
  if(!PAD_SHAPES.chamfer || !PAD_SHAPES.poly){
    throw new Error("PAD_SHAPES doit contenir chamfer et poly: " + JSON.stringify(PAD_SHAPES));
  }
  if(padShape("chamfer") !== "chamfer" || padShape("poly") !== "poly"){
    throw new Error("padShape doit accepter chamfer et poly");
  }

  // 2. padChamferPts
  // Rectangle 2x2mm avec chanfrein 0.5mm sur 4 coins (octogone à 8 sommets)
  const pts4 = padChamferPts(2, 2, 0.5, "all");
  if(pts4.length !== 8){
    throw new Error("padChamferPts 4 coins doit produire 8 sommets, obtenu: " + pts4.length);
  }
  // Sommet 0: x = -1 + 0.5 = -0.5, y = -1
  if(Math.abs(pts4[0].x - (-0.5)) > 1e-6 || Math.abs(pts4[0].y - (-1)) > 1e-6){
    throw new Error("Sommet 0 de chanfrein incorrect: " + JSON.stringify(pts4[0]));
  }
  // Chanfrein pin 1 uniquement: 5 sommets
  const ptsPin1 = padChamferPts(2, 2, 0.5, "pin1");
  if(ptsPin1.length !== 5){
    throw new Error("padChamferPts pin1 doit produire 5 sommets, obtenu: " + ptsPin1.length);
  }

  // 3. polyOffset
  // Triangle équilatéral ou carré
  const carre = [{x:-1, y:-1}, {x:1, y:-1}, {x:1, y:1}, {x:-1, y:1}];
  const carreDilate = polyOffset(carre, 0.2);
  if(carreDilate.length !== 4){
    throw new Error("polyOffset doit conserver le nombre de sommets d'un carré");
  }
  // Pour un carré dilaté de 0.2, les sommets doivent être autour de (+-1.2, +-1.2)
  if(Math.abs(Math.abs(carreDilate[0].x) - 1.2) > 0.05 || Math.abs(Math.abs(carreDilate[0].y) - 1.2) > 0.05){
    throw new Error("polyOffset carré dilaté incorrect: " + JSON.stringify(carreDilate));
  }

  // 4. ptPolyDist & padDist
  // Point au centre (0, 0) d'une pastille polygone carré 2x2: à l'intérieur à distance -1mm du bord
  const padPoly = {
    n: 1, x: 10, y: 10, w: 2, h: 2, rot: 0,
    shape: "poly",
    pts: [{x:-1, y:-1}, {x:1, y:-1}, {x:1, y:1}, {x:-1, y:1}]
  };
  const dCentre = padDist(10, 10, padPoly);
  if(Math.abs(dCentre - (-1)) > 1e-4){
    throw new Error("padDist au centre du polygone doit valoir -1, obtenu: " + dCentre);
  }
  // Point à l'extérieur: (10, 12) -> distance = 2 - 1 = +1mm
  const dExt = padDist(10, 12, padPoly);
  if(Math.abs(dExt - 1) > 1e-4){
    throw new Error("padDist à l'extérieur doit valoir +1, obtenu: " + dExt);
  }

  // 5. padDist sur pastille chamfer
  const padChamf = {
    n: 2, x: 20, y: 20, w: 2, h: 2, rot: 0,
    shape: "chamfer", chamfer: 0.5, chamferCorners: "all"
  };
  const dChamfCentre = padDist(20, 20, padChamf);
  if(dChamfCentre >= 0){
    throw new Error("padDist au centre du chanfrein doit être négatif");
  }

  // 6. padClone avec champs personnalisés (pts, chamfer, thermalSpokes, etc.)
  const qSource = {
    n: 3, x: 5, y: 6, w: 2.5, h: 1.8, rot: 45, drill: 0,
    shape: "poly", pts: [{x:-1, y:-0.5}, {x:1, y:-0.5}, {x:0, y:1}],
    chamfer: 0.3, chamferCorners: "pin1",
    thermalSpokes: 2, thermalWidth: 0.4, thermalAngle: 45
  };
  const qCopie = padClone(qSource);
  if(qCopie.shape !== "poly" || !Array.isArray(qCopie.pts) || qCopie.pts.length !== 3){
    throw new Error("padClone doit cloner les sommets pts");
  }
  if(qCopie.thermalSpokes !== 2 || qCopie.thermalWidth !== 0.4 || qCopie.thermalAngle !== 45){
    throw new Error("padClone doit cloner les réglages thermiques: " + JSON.stringify(qCopie));
  }

  // 7. gPad et export Gerber: doit émettre G36/G37 pour poly et chamfer
  const body = [];
  const A = { get: function(k){ return "10"; } };
  gPad(body, A, padPoly, 0);
  const gerberStr = body.join("\n");
  if(!gerberStr.includes("G36*") || !gerberStr.includes("G37*")){
    throw new Error("gPad pour une pastille polygone doit générer une région Gerber G36*/G37*, obtenu: " + gerberStr);
  }
});

T("Gestion LIB PCB : catalogue centralisé d'empreintes et application depuis le cache LIB", function(){
  if(typeof PCB_LIB_CACHE !== "object"){
    throw new Error("PCB_LIB_CACHE doit être défini");
  }
  // Enregistrer une empreinte issue de la bibliothèque centralisée
  PCB_LIB_CACHE.set("TEST_LIB_FP", {
    pads: [
      { n: 1, x: -2, y: 0, w: 1.2, h: 1.2, shape: "rect" },
      { n: 2, x: 2, y: 0, w: 1.2, h: 1.2, shape: "round" }
    ],
    body: { w: 6, h: 3 }
  });

  const fp = pcbObtenirEmpreinteLib("TEST_LIB_FP");
  if(!fp || !Array.isArray(fp.pads) || fp.pads.length !== 2){
    throw new Error("pcbObtenirEmpreinteLib doit retourner l'empreinte du cache avec 2 pastilles");
  }

  // pkgGeom doit automatiquement résoudre depuis le cache LIB
  const geom = pkgGeom("TEST_LIB_FP");
  if(!geom || !geom.pads || geom.pads.length !== 2){
    throw new Error("pkgGeom doit retourner la géométrie depuis PCB_LIB_CACHE");
  }

  // Application à un composant
  const comp = { id: "U99", ref: "U99", val: "TEST", pkg: "DIP8", x: 50, y: 50 };
  const okApp = pcbAppliquerEmpreinteLib(comp, "TEST_LIB_FP");
  if(!okApp || comp.pkg !== "TEST_LIB_FP"){
    throw new Error("pcbAppliquerEmpreinteLib doit modifier le boîtier du composant");
  }
});

TA("Gestion LIB PCB : alerte de modification d'empreinte et mise à jour assistée", async function(){
  // Préparer une empreinte sur la carte
  const c1 = mkFp("C1", "100nF", "TEST_RELOAD_FP", 2);
  c1.pads = [
    { n: 1, x: -1, y: 0, w: 0.8, h: 0.8, shape: "rect", net: "GND" },
    { n: 2, x: 1, y: 0, w: 0.8, h: 0.8, shape: "rect", net: "+5V" }
  ];
  c1.nets = { 1: "GND", 2: "+5V" };
  S.fps = [c1];

  // Détection des empreintes ciblées
  const matches = pcbTrouverEmpreintesAmettreAJour("TEST_RELOAD_FP");
  if(matches.length !== 1 || matches[0].ref !== "C1") {
    throw new Error("pcbTrouverEmpreintesAmettreAJour doit trouver C1");
  }

  // Simulation de l'alerte
  PCB_LIB_ALERTE.active = true;
  PCB_LIB_ALERTE.pkgNames = new Set(["TEST_RELOAD_FP"]);
  if(!pcbEmpreinteAlerteLib(c1)) {
    throw new Error("pcbEmpreinteAlerteLib doit retourner true pour C1");
  }

  /* Nouvelle version en bibliothèque (pastilles agrandies à 1.2x1.2 mm). La mise à jour
     vide le cache puis relit la définition au serveur : le serveur est simulé. */
  const nouvelle = {
    pads: [
      { n: 1, x: -1.2, y: 0, w: 1.2, h: 1.2, shape: "rect" },
      { n: 2, x: 1.2, y: 0, w: 1.2, h: 1.2, shape: "round" }
    ],
    body: { w: 4, h: 2 }
  };
  PCB_LIB_CACHE.set("TEST_RELOAD_FP", { pads: [], body: { w: 1, h: 1 } });     // l'ancienne, oubliée
  const fetchAvant = global.fetch;
  global.fetch = async () => ({ ok: true, json: async () => ({ data: nouvelle }) });
  try { await pcbAppliquerMajLib("TEST_RELOAD_FP"); } finally { global.fetch = fetchAvant; }

  if(c1.pads[0].w !== 1.2 || c1.pads[1].w !== 1.2) {
    throw new Error("La géométrie des pastilles n'a pas été mise à jour");
  }
  // Les nets doivent être préservés
  // le net effectif (fp.nets, lu par padsOf) : un q.net recopié sur la pastille n'était plus tenu à jour
  if(padsOf(c1)[0].net !== "GND" || padsOf(c1)[1].net !== "+5V") {
    throw new Error("Les liaisons net des pastilles doivent être conservées après mise à jour LIB");
  }
  if(pcbEmpreinteAlerteLib(c1)) {
    throw new Error("L'alerte doit être levée après la mise à jour");
  }
});

T("Pré-placement assisté par blocs : module BLOC_PLACEMENT et gestion des zones", function(){
  if (typeof BLOC_PLACEMENT === "undefined") {
    throw new Error("BLOC_PLACEMENT doit être défini");
  }

  // Injection de zones et vérification de la détection
  const zonesTest = [
    { id: "z1", nom: "Alim Principale", categorie: "power", couleur: "#10b981", composants: ["U1", "C1", "C2", "L1"] },
    { id: "z2", nom: "MCU Core", categorie: "mcu", couleur: "#3b82f6", composants: ["U2", "Y1", "C3", "C4"] }
  ];
  BLOC_PLACEMENT.injecterZones(zonesTest);

  const fpU1 = { id: 1, ref: "U1", x: 20, y: 20 };
  const fpY1 = { id: 2, ref: "Y1", x: 40, y: 40 };
  const fpInconnu = { id: 3, ref: "R99", x: 50, y: 50 };

  const zU1 = BLOC_PLACEMENT.trouverZonePourFp(fpU1);
  if (!zU1 || zU1.nom !== "Alim Principale") {
    throw new Error("trouverZonePourFp(U1) doit identifier la zone 'Alim Principale'");
  }

  const zY1 = BLOC_PLACEMENT.trouverZonePourFp(fpY1);
  if (!zY1 || zY1.nom !== "MCU Core") {
    throw new Error("trouverZonePourFp(Y1) doit identifier la zone 'MCU Core'");
  }

  const zR99 = BLOC_PLACEMENT.trouverZonePourFp(fpInconnu);
  if (zR99 !== null) {
    throw new Error("trouverZonePourFp(R99) doit retourner null pour un composant hors zone");
  }
});

T("Pré-placement assisté par blocs : gabarit buck_compact et agencement anti-collision", function(){
  // Configuration d'un convertisseur Buck
  const u1 = mkFp("U1", "TPS5430", "SOIC-8", 8);
  u1.x = 30; u1.y = 30;
  const cIn = mkFp("C1", "10uF", "0805", 2);
  cIn.x = 5; cIn.y = 5;
  const ind = mkFp("L1", "10uH", "IND_SMD_6x6", 2);
  ind.x = 5; ind.y = 10;
  const d1 = mkFp("D1", "B340A", "SMA", 2);
  d1.x = 5; d1.y = 15;
  const cOut = mkFp("C2", "22uF", "0805", 2);
  cOut.x = 5; cOut.y = 20;

  S.fps = [u1, cIn, ind, d1, cOut];

  const motifBuck = {
    id: "pat_buck_1",
    type: "buck_converter",
    label: "Alimentation Buck TPS5430",
    layout_template: "buck_compact",
    main_component: "U1",
    components: ["U1", "C1", "L1", "D1", "C2"],
    role_map: {
      cin: ["C1"],
      sw_inductor: "L1",
      diodes: ["D1"],
      cout: ["C2"]
    }
  };

  const res = BLOC_PLACEMENT.calculerAgencement(motifBuck);
  if (!res || !res.anchor) {
    throw new Error("calculerAgencement doit retourner le résultat d'agencement");
  }

  if (res.anchor.ref !== "U1") {
    throw new Error("L'ancre doit être U1");
  }

  // Vérification de la disposition relative
  // C1 (Cin) doit être à gauche de U1 (x_C1 < x_U1)
  if (cIn.x >= u1.x) {
    throw new Error("C1 (Cin) doit être placé à gauche de U1 (x < u1.x)");
  }

  // L1 (inductance de découpage) doit être à droite de U1 (x_L1 > x_U1)
  if (ind.x <= u1.x) {
    throw new Error("L1 (inductance) doit être placée à droite de U1 (x > u1.x)");
  }

  // C2 (Cout) doit être à droite de l'inductance L1
  if (cOut.x <= ind.x) {
    throw new Error("C2 (Cout) doit être placé à droite de l'inductance L1 (x > ind.x)");
  }

  // Vérification anti-collision : aucune empreinte ne doit se chevaucher
  for (let i = 0; i < S.fps.length; i++) {
    for (let j = i + 1; j < S.fps.length; j++) {
      const a = S.fps[i], b = S.fps[j];
      const ba = fpBBox(a), bb = fpBBox(b);
      const overlapX = Math.min(ba.x2, bb.x2) - Math.max(ba.x1, bb.x1);
      const overlapY = Math.min(ba.y2, bb.y2) - Math.max(ba.y1, bb.y1);
      if (overlapX > 0 && overlapY > 0) {
        throw new Error("Collision détectée entre " + a.ref + " et " + b.ref + " après agencement");
      }
    }
  }
});

T("Pré-placement assisté par blocs : actions compacterSurPlace et deposerEnGrappe", function(){
  const u1 = mkFp("U1", "TPS5430", "SOIC-8", 8);
  u1.x = 25; u1.y = 25;
  const cIn = mkFp("C1", "10uF", "0805", 2);
  cIn.x = 5; cIn.y = 5;
  const ind = mkFp("L1", "10uH", "IND_SMD_6x6", 2);
  ind.x = 5; ind.y = 10;
  S.fps = [u1, cIn, ind];
  S.board = { x: 0, y: 0, w: 100, h: 80 };

  const motif = {
    id: "pat_test",
    label: "Bloc test",
    layout_template: "buck_compact",
    components: ["U1", "C1", "L1"],
    role_map: { cin: ["C1"], sw_inductor: "L1" }
  };
  BLOC_PLACEMENT.injecterMotifs({ motifs: [motif] });

  // Action 1-clic : Compacter sur place
  const okCompact = BLOC_PLACEMENT.compacterSurPlace(motif);
  if (!okCompact) {
    throw new Error("compacterSurPlace doit réussir");
  }

  // U1 doit être resté ancre (proche de (25, 25))
  if (Math.abs(u1.x - 25) > 0.01 || Math.abs(u1.y - 25) > 0.01) {
    throw new Error("L'ancre U1 doit rester à sa position d'origine lors de compacterSurPlace");
  }
  // C1 et L1 ont été rapprochés de U1
  if (Math.hypot(cIn.x - u1.x, cIn.y - u1.y) > 15) {
    throw new Error("C1 doit être compacté à proximité de U1");
  }

  // Action 1-clic : Déposer en grappe
  const okDepot = BLOC_PLACEMENT.deposerEnGrappe(motif, 60, 50);
  if (!okDepot) {
    throw new Error("deposerEnGrappe doit réussir");
  }

  if (Math.abs(u1.x - 60) > 0.01 || Math.abs(u1.y - 50) > 0.01) {
    throw new Error("L'ancre U1 doit être déposée à la position cible (60, 50)");
  }
  // La disposition relative entre C1 et U1 doit être préservée
  if (cIn.x >= u1.x) {
    throw new Error("L'agencement relatif doit être préservé lors du dépôt en grappe");
  }
});

T("simulation EM - Bus numérique : détection pont série réseau de résistances RN1 et repli schéma", () => {
  carteVide();
  // 1. Test parsing syntaxe résistance
  if(simParseResistance("560") !== 560) throw new Error("simParseResistance 560 doit valoir 560");
  if(simParseResistance("560 ohm") !== 560) throw new Error("simParseResistance 560 ohm doit valoir 560");
  if(simParseResistance("4R7") !== 4.7) throw new Error("simParseResistance 4R7 doit valoir 4.7");
  if(simParseResistance("22R") !== 22) throw new Error("simParseResistance 22R doit valoir 22");
  if(simParseResistance("10k") !== 10000) throw new Error("simParseResistance 10k doit valoir 10000");
  if(simParseResistance("R050") !== 0.05) throw new Error("simParseResistance R050 doit valoir 0.05");
  if(simParseResistance("0402") !== null) throw new Error("0402 ne doit pas être pris pour une résistance");

  // 2. Test réseau de résistances RN1 à 8 broches
  S.fps = [
    {
      id: 50, ref: "RN1", value: "33Ω", pkg: "RES_ARRAY_0402x4", pins: 8,
      nets: { 1: "D0", 8: "D0_DOWN", 2: "D1", 7: "D1_DOWN", 3: "D2", 6: "D2_DOWN", 4: "D3", 5: "D3_DOWN" },
      pads: [
        { n: 1, net: "D0", x: 0, y: 0 },
        { n: 2, net: "D1", x: 0.5, y: 0 },
        { n: 3, net: "D2", x: 1.0, y: 0 },
        { n: 4, net: "D3", x: 1.5, y: 0 },
        { n: 5, net: "D3_DOWN", x: 1.5, y: 1 },
        { n: 6, net: "D2_DOWN", x: 1.0, y: 1 },
        { n: 7, net: "D1_DOWN", x: 0.5, y: 1 },
        { n: 8, net: "D0_DOWN", x: 0, y: 1 }
      ]
    },
    // R2 : empreinte sans value, dont la valeur est dans le schéma
    {
      id: 60, ref: "R2", value: "", pkg: "0402", pins: 2,
      nets: { 1: "CLK_IN", 2: "CLK_OUT" },
      pads: [
        { n: 1, net: "CLK_IN", x: 10, y: 0 },
        { n: 2, net: "CLK_OUT", x: 11, y: 0 }
      ]
    }
  ];

  // Définir un schéma avec R2 valant "47Ω"
  const schDoc = {
    pages: [{
      comps: [{ ref: "R2", spec: "47Ω", pkg: "0402" }]
    }]
  };
  pcbDefinirSchema(schDoc);

  SIM.res = null;
  SIM.analyse = "bus";
  const cont = document.createElement("div");
  simInit(SIM_PCB, cont);

  // Détection RN1 sur D0 -> doit trouver D0_DOWN et 33Ω
  const pontD0 = SIM_PCB.trouverPontSerie("D0");
  if(!pontD0) throw new Error("trouverPontSerie doit détecter RN1 sur D0");
  if(pontD0.comp !== "RN1" || pontD0.rOhms !== 33 || pontD0.netAval !== "D0_DOWN"){
    throw new Error("pont RN1 D0 invalide: " + JSON.stringify(pontD0));
  }

  // Détection RN1 sur D1 -> doit trouver D1_DOWN et 33Ω
  const pontD1 = SIM_PCB.trouverPontSerie("D1");
  if(!pontD1) throw new Error("trouverPontSerie doit détecter RN1 sur D1");
  if(pontD1.netAval !== "D1_DOWN"){
    throw new Error("pont RN1 D1 doit avoir netAval D1_DOWN: " + JSON.stringify(pontD1));
  }

  // Détection R2 avec repli schéma -> doit extraire 47Ω
  const pontR2 = SIM_PCB.trouverPontSerie("CLK_IN");
  if(!pontR2) throw new Error("trouverPontSerie doit détecter R2 sur CLK_IN");
  if(pontR2.comp !== "R2" || pontR2.rOhms !== 47 || pontR2.netAval !== "CLK_OUT"){
    throw new Error("pont R2 repli schéma invalide: " + JSON.stringify(pontR2));
  }

  // Test de simBusActiverRSerie sur D0
  SIM_BUS.clocks = [];
  SIM_BUS.datas = ["D0"];
  SIM_BUS.dataClockMap = {};
  simBusActiverRSerie("data", "D0");
  if(SIM_BUS.datas[0] !== "D0 + D0_DOWN (RN1 33Ω)"){
    throw new Error("simBusActiverRSerie datas[0] doit être D0 + D0_DOWN (RN1 33Ω) mais a: " + SIM_BUS.datas[0]);
  }

  // Test de simBusChangerNet avec R série active : changer D0 -> CLK_IN
  simBusChangerNet("data", SIM_BUS.datas[0], "CLK_IN");
  if(SIM_BUS.datas[0] !== "CLK_IN + CLK_OUT (R2 47Ω)"){
    throw new Error("simBusChangerNet doit détecter automatiquement R2 47Ω et CLK_OUT pour CLK_IN mais a: " + SIM_BUS.datas[0]);
  }
});

T("Explorateur visuel pop-up PCB : initialisation en mode empreinte, sélection et pose sur carte", () => {
  if (typeof explorateurLibOuvrir !== "function" || typeof ELIB === "undefined") {
    throw new Error("explorateurLibOuvrir ou ELIB non disponible dans l'éditeur PCB");
  }

  window.CSV_LIB = [
    {
      "Part Name": "RES_0805_1K",
      "Reference designator Prefix": "R",
      "Value": "1k",
      "Package type": "0805",
      "Empreinte PCB": "0805.json",
      "Description": "Résistance CMS 1k 0805"
    },
    {
      "Part Name": "MCU_STM32_LQFP48",
      "Reference designator Prefix": "U",
      "Value": "STM32F0",
      "Package type": "LQFP-48",
      "Empreinte PCB": "LQFP-48.json",
      "Description": "MCU 48 broches"
    }
  ];

  let selectedItem = null;
  explorateurLibOuvrir({
    mode: "pcb",
    onSelect: (item) => { selectedItem = item; }
  });

  if (!ELIB.open) throw new Error("Le modal ELIB doit être ouvert");
  if (ELIB.mode !== "pcb") throw new Error("ELIB doit être configuré en mode 'pcb'");

  // Filtrer
  ELIB.query = "LQFP";
  elibFiltrerEtAfficher();
  if (ELIB.filtered.length !== 1 || ELIB.filtered[0]["Part Name"] !== "MCU_STM32_LQFP48") {
    throw new Error("Filtre LQFP incorrect dans l'explorateur PCB");
  }

  explorateurLibFermer();
  if (ELIB.open) throw new Error("Le modal ELIB doit être fermé");

  // Tester la pose directe de l'empreinte
  S.fps = [];
  pcbPlacerEmpreinteDepuisLib(window.CSV_LIB[1]);

  if (S.fps.length !== 1) throw new Error("1 empreinte attendue sur la carte, obtenu: " + S.fps.length);
  const fp = S.fps[0];
  if (!fp.ref.startsWith("U")) throw new Error("Préfixe U attendu pour le MCU: " + fp.ref);
  if (fp.value !== "STM32F0") throw new Error("Valeur attendue STM32F0: " + fp.value);
  if (!S.sel.fps.has(fp.id)) throw new Error("L'empreinte posée doit être immédiatement sélectionnée");

  const pads = padsOf(fp);
  if (pads.length !== 48) throw new Error("48 pastilles attendues pour le boîtier LQFP-48, obtenu: " + pads.length);
});

T("Explorateur visuel pop-up PCB : réaffectation dynamique d'une empreinte existante via pcbChangerEmpreinteSelectionnee", () => {
  if (typeof pcbChangerEmpreinteSelectionnee !== "function") {
    throw new Error("pcbChangerEmpreinteSelectionnee non disponible");
  }

  // Poser un composant initial U1 en SOIC-8 avec un net câblé sur la broche 1
  S.fps = [];
  const fp = mkFp("U1", "LM358", "SOIC-8", 8);
  fp.nets = { 1: "VCC", 4: "GND" };
  fp.pads = [
    { n: 1, x: -1.9, y: -1.9, w: 1.5, h: 0.6, shape: "rect", net: "VCC" },
    { n: 2, x: -1.9, y: -0.63, w: 1.5, h: 0.6, shape: "rect" },
    { n: 3, x: -1.9, y: 0.63, w: 1.5, h: 0.6, shape: "rect" },
    { n: 4, x: -1.9, y: 1.9, w: 1.5, h: 0.6, shape: "rect", net: "GND" },
    { n: 5, x: 1.9, y: 1.9, w: 1.5, h: 0.6, shape: "rect" },
    { n: 6, x: 1.9, y: 0.63, w: 1.5, h: 0.6, shape: "rect" },
    { n: 7, x: 1.9, y: -0.63, w: 1.5, h: 0.6, shape: "rect" },
    { n: 8, x: 1.9, y: -1.9, w: 1.5, h: 0.6, shape: "rect" }
  ];
  S.fps.push(fp);
  clearSel();
  S.sel.fps.add(fp.id);

  // Fournir une définition en cache de TSSOP-8
  if (!PCB_LIB_CACHE) PCB_LIB_CACHE = {};
  PCB_LIB_CACHE.set("TSSOP8", {
    name: "TSSOP-8",
    style: "smd",
    pitch: 0.65,
    span: 4.4,
    pins: 8,
    pads: [
      { n: 1, x: -2.2, y: -0.975, w: 1.0, h: 0.4, shape: "rect" },
      { n: 2, x: -2.2, y: -0.325, w: 1.0, h: 0.4, shape: "rect" },
      { n: 3, x: -2.2, y: 0.325, w: 1.0, h: 0.4, shape: "rect" },
      { n: 4, x: -2.2, y: 0.975, w: 1.0, h: 0.4, shape: "rect" },
      { n: 5, x: 2.2, y: 0.975, w: 1.0, h: 0.4, shape: "rect" },
      { n: 6, x: 2.2, y: 0.325, w: 1.0, h: 0.4, shape: "rect" },
      { n: 7, x: 2.2, y: -0.325, w: 1.0, h: 0.4, shape: "rect" },
      { n: 8, x: 2.2, y: -0.975, w: 1.0, h: 0.4, shape: "rect" }
    ]
  });

  // Réaffecter l'empreinte via l'explorateur
  let capturedOnSelect = null;
  const originalExplorateur = (typeof window !== "undefined" && window.explorateurLibOuvrir) || explorateurLibOuvrir;
  window.explorateurLibOuvrir = (opts) => {
    capturedOnSelect = opts.onSelect;
  };

  pcbChangerEmpreinteSelectionnee(fp);
  if (!capturedOnSelect) throw new Error("pcbChangerEmpreinteSelectionnee doit appeler explorateurLibOuvrir");

  // Simuler la sélection d'un TSSOP-8 dans la bibliothèque
  capturedOnSelect({
    "Part Name": "OPAMP_TSSOP8",
    "Package type": "TSSOP-8",
    "Empreinte PCB": "TSSOP-8.json"
  });

  window.explorateurLibOuvrir = originalExplorateur;

  if (fp.pkg !== "TSSOP-8") throw new Error("Boîtier attendu TSSOP-8, obtenu: " + fp.pkg);
  if (fp.pitch !== 0.65) throw new Error("Pitch attendu 0.65 mm, obtenu: " + fp.pitch);
  // Vérifier la préservation des nets connectés
  const p1 = padsOf(fp).find(q => q.n === 1);
  const p4 = padsOf(fp).find(q => q.n === 4);
  if (!p1 || p1.net !== "VCC") throw new Error("Le net VCC de la broche 1 doit être conservé après réaffectation");
  if (!p4 || p4.net !== "GND") throw new Error("Le net GND de la broche 4 doit être conservé après réaffectation");
});

T("Catalogue → PCB : l'empreinte associée l'emporte sur le « Package type » du catalogue", () => {
  /* Le cas réel : 281 lignes du catalogue ont un « Package type » de variante
     (« 0402C », « SOT23-3 ») qui ne désigne aucun fichier, et une empreinte
     associée juste. Lu par le premier, un 0402 devenait une puce générique au
     pas de 2,4 mm. */
  if (!PCB_LIB_CACHE) PCB_LIB_CACHE = {};
  PCB_LIB_CACHE.set("0402", {
    name: "0402", style: "chip", pitch: 0.95, span: 0.95, pins: 2,
    pads: [
      { n: 1, x: -0.475, y: 0, w: 0.5225, h: 0.589, shape: "rect" },
      { n: 2, x: 0.475, y: 0, w: 0.5225, h: 0.589, shape: "rect" }
    ]
  });
  const ligne = {
    "Part Name": "C0402_0.7pF_COG_50V_AUTO_MU", "Reference designator Prefix": "C",
    "Value": "0.7pF", "Package type": "0402C", "Empreinte PCB": "lib/empreinte/0402.json"
  };
  if (pcbPkgDepuisCatalogue(ligne) !== "0402")
    throw new Error("Boîtier lu : " + pcbPkgDepuisCatalogue(ligne) + ", attendu 0402");

  S.fps = [];
  pcbPlacerEmpreinteDepuisLib(ligne);
  const fp = S.fps[0];
  if (fp.pkg !== "0402") throw new Error("Empreinte posée : " + fp.pkg + ", attendu 0402");
  if (fp.pitch !== 0.95) throw new Error("Pas attendu 0,95 mm (vrai 0402), obtenu : " + fp.pitch);
  const pads = padsOf(fp);
  if (pads.length !== 2) throw new Error("2 pastilles attendues, obtenu : " + pads.length);

  // Sans empreinte associée, le « Package type » sert de repli...
  if (pcbPkgDepuisCatalogue({ "Package type": "SOT-23", "Empreinte PCB": "" }) !== "SOT-23")
    throw new Error("Le Package type doit servir quand aucune empreinte n'est associée");
  // ... sauf s'il ne dit rien : « None » n'est pas un boîtier
  if (pcbPkgDepuisCatalogue({ "Package type": "None" }) !== "")
    throw new Error("« None » ne doit pas être pris pour un nom de boîtier");
  // Un élément de l'explorateur d'empreintes (sans colonne catalogue)
  if (pcbPkgDepuisCatalogue({ "Fichier": "TSSOP-8.json" }) !== "TSSOP-8")
    throw new Error("Un fichier d'empreinte doit donner son nom de boîtier");
});

T("Simulation SI/PI : injection des grandeurs parasites réelles (ESR/ESL Murata et DCR inductances)", () => {
  if (typeof pcbParasitesComposant !== "function") {
    throw new Error("pcbParasitesComposant non disponible");
  }

  // 1. Condensateur avec modèle réel Murata GCM
  const compC = {
    ref: "C1",
    value: "12pF",
    pkg: "0201",
    mpn: "GCM0335C1E120FA16",
    spice: "GCM0335C1E120FA16.sub"
  };
  const parC = pcbParasitesComposant(compC);
  if (!parC) throw new Error("pcbParasitesComposant doit renvoyer un objet pour C1");
  if (parC.provenance !== "spice") throw new Error("Provenance attendue 'spice' pour Murata GCM0335C1E120FA16: " + parC.provenance);
  // ESL = somme des selfs de l'échelle .sub, ESR = Re Z à f0 (avant : L02/R03 du seul premier étage)
  if (Math.abs(parC.esr - 0.39) > 1e-3) throw new Error("ESR attendu ~0.39 ohm, obtenu: " + parC.esr);
  if (Math.abs(parC.esl - 2.65e-10) > 1e-12) throw new Error("ESL attendu ~0.265 nH, obtenu: " + parC.esl);

  // 2. Inductance avec modèle réel Murata LQW
  const compL = {
    ref: "L1",
    value: "10nH",
    pkg: "0402",
    mpn: "LQW15AN10NG00",
    spice: "LQW15AN10NG00.sub"
  };
  const parL = pcbParasitesComposant(compL);
  if (!parL) throw new Error("pcbParasitesComposant doit renvoyer un objet pour L1");
  if (parL.provenance !== "spice") throw new Error("Provenance attendue 'spice' pour Murata LQW: " + parL.provenance);
  if (Math.abs(parL.dcr - 0.12) > 1e-3) throw new Error("DCR attendu ~0.12 ohm, obtenu: " + parL.dcr);

  // 3. Injection dans pcbSpecsComposant pour les calculs de chute DC
  const spL = pcbSpecsComposant(compL);
  if (!spL) throw new Error("pcbSpecsComposant doit renvoyer un objet pour L1");
  if (Math.abs(spL.resistance - 0.12) > 1e-3) {
    throw new Error("La résistance DC de L1 doit être égale à son DCR réel (0.12 ohm), obtenu: " + spL.resistance);
  }
  if (spL.dcr !== 0.12) throw new Error("DCR attendu 0.12 ohm dans specs: " + spL.dcr);

  // 4. Heuristiques boîtier 0402 pour composant générique sans SPICE
  const compGen = { ref: "C2", value: "100nF", pkg: "0402" };
  const parGen = pcbParasitesComposant(compGen);
  if (parGen.provenance !== "defaut") throw new Error("Provenance attendue 'defaut' pour composant sans modèle");
  if (Math.abs(parGen.esl - 0.45e-9) > 1e-11) throw new Error("ESL 0402 attendu ~0.45 nH, obtenu: " + parGen.esl);
  if (Math.abs(parGen.esr - 0.028) > 1e-3) throw new Error("ESR 100nF attendu ~0.028 ohm, obtenu: " + parGen.esr);
});

T("Synchronisation Schéma ↔ PCB : extraction des données schéma (session, netlist, JSON)", () => {
  // 1. Extraction depuis une netlist texte
  const nlTxt = [
    "* Netlist — Test",
    "=== Composants ===",
    "    U1      NE555             SOIC-8",
    "    R1      10k               0805",
    "=== Nets globaux ===",
    'NET "GND"',
    "    U1.1",
    "    R1.1",
    'NET "VCC"',
    "    U1.8",
    "    R1.2"
  ].join("\n");

  const dataNl = pcbObtenirDonneesSchema(nlTxt);
  if (!dataNl.disponible) throw new Error("Les données schéma doivent être disponibles depuis la netlist");
  if (!dataNl.comps.has("U1") || !dataNl.comps.has("R1")) throw new Error("U1 et R1 doivent être présents");
  if (dataNl.comps.get("U1").pkg !== "SOIC-8") throw new Error("U1 doit avoir le boîtier SOIC-8");
  if (dataNl.pinNet.get("U1.1") !== "GND") throw new Error("U1.1 doit être sur GND");
  if (dataNl.pinNet.get("U1.8") !== "VCC") throw new Error("U1.8 doit être sur VCC");

  // 2. Extraction depuis un document schéma JSON avec netlist embarquée
  const schJson = JSON.stringify({
    format: "schemedit-2",
    pages: [{ comps: [{ ref: "C1", value: "100nF", pkg: "0402" }] }],
    netlist: nlTxt
  });
  const dataJson = pcbObtenirDonneesSchema(schJson);
  if (!dataJson.disponible) throw new Error("Données schéma JSON doivent être disponibles");
  if (!dataJson.comps.has("U1")) throw new Error("La netlist embarquée doit fournir U1");
});

T("ECO : détection automatique des disparités de boîtier, empreinte, netlist, ajouts et suppressions", () => {
  // Préparer une carte PCB
  loadDoc({
    fps: [
      { id: 1, ref: "U1", value: "10k", pkg: "DIP-8", pins: 8, x: 20, y: 20, rot: 0, nets: { 1: "GND", 2: "VCC", 3: "OUT" } },
      { id: 2, ref: "R1", value: "1k", pkg: "0805", pins: 2, x: 40, y: 20, rot: 0, nets: { 1: "GND", 2: "SIG" } },
      { id: 3, ref: "C_OLD", value: "10uF", pkg: "0805", pins: 2, x: 60, y: 20, rot: 0, nets: { 1: "GND", 2: "VCC" } }
    ],
    tracks: [
      { x1: 20, y1: 20, x2: 25, y2: 20, layer: 0, w: 0.25, net: "GND" }
    ],
    vias: []
  });

  // Schéma avec :
  // - U1 : boîtier changé en SOIC-8, valeur changée en NE555, broche 3 passée sur RESET au lieu de OUT
  // - R1 : inchangé
  // - C_OLD : absent du schéma (orphelin)
  // - R2 : nouveau composant (0805, 4.7k, broches 1:VCC, 2:SIG)
  const schNl = [
    "=== Composants ===",
    "    U1      NE555             SOIC-8",
    "    R1      1k                0805",
    "    R2      4.7k              0805",
    "=== Nets globaux ===",
    'NET "GND"',
    "    U1.1",
    "    R1.1",
    'NET "VCC"',
    "    U1.2",
    "    R2.1",
    'NET "RESET"',
    "    U1.3",
    'NET "SIG"',
    "    R1.2",
    "    R2.2"
  ].join("\n");

  const schData = pcbObtenirDonneesSchema(schNl);
  const diag = pcbDetecterDisparitesEco(schData);

  if (!diag.disponible) throw new Error("Le diagnostic ECO doit être disponible");
  if (diag.total < 4) throw new Error("Au moins 4 disparités attendues, obtenu: " + diag.total);

  // Vérifier chaque catégorie détectée
  const ajoutR2 = diag.ajouts.find(x => x.ref === "R2");
  if (!ajoutR2) throw new Error("R2 doit être détecté comme nouvel ajout");
  if (!ajoutR2.active) throw new Error("Les ajouts doivent être cochés par défaut");

  const boitierU1 = diag.boitiers.find(x => x.ref === "U1");
  if (!boitierU1) throw new Error("U1 doit être détecté en changement de boîtier");
  if (boitierU1.oldPkg !== "DIP-8" || boitierU1.newPkg !== "SOIC-8") {
    throw new Error("Boîtier U1 attendu DIP-8 -> SOIC-8, obtenu: " + boitierU1.oldPkg + " -> " + boitierU1.newPkg);
  }

  const valU1 = diag.valeurs.find(x => x.ref === "U1");
  if (!valU1) throw new Error("U1 doit être détecté en changement de valeur");
  if (valU1.newValue !== "NE555") throw new Error("Nouvelle valeur U1 attendue NE555, obtenu: " + valU1.newValue);

  const netU1Pin3 = diag.nets.find(x => x.ref === "U1" && x.pin === 3);
  if (!netU1Pin3) throw new Error("U1.3 doit être détecté en changement de net");
  if (netU1Pin3.oldNet !== "OUT" || netU1Pin3.newNet !== "RESET") {
    throw new Error("Net U1.3 attendu OUT -> RESET, obtenu: " + netU1Pin3.oldNet + " -> " + netU1Pin3.newNet);
  }

  const supprCold = diag.suppressions.find(x => x.ref === "C_OLD");
  if (!supprCold) throw new Error("C_OLD doit être détecté comme composant absent du schéma");
  if (supprCold.active !== false) throw new Error("La suppression de composant orphelin doit être DÉCOCHÉE par défaut");
});

T("ECO : application avec conservation rigoureuse du routage et des pistes existantes", () => {
  // Carte PCB avec des pistes routées
  loadDoc({
    fps: [
      { id: 1, ref: "U1", value: "10k", pkg: "DIP-8", pins: 8, x: 20, y: 20, rot: 0, nets: { 1: "GND", 2: "VCC", 3: "OUT" } },
      { id: 2, ref: "R1", value: "1k", pkg: "0805", pins: 2, x: 40, y: 20, rot: 0, nets: { 1: "GND", 2: "SIG" } }
    ],
    tracks: [
      { x1: 20, y1: 20, x2: 25, y2: 20, layer: 0, w: 0.25, net: "GND" },
      { x1: 25, y1: 20, x2: 30, y2: 20, layer: 0, w: 0.25, net: "GND" },
      { x1: 40, y1: 20, x2: 45, y2: 20, layer: 0, w: 0.25, net: "SIG" }
    ],
    vias: [
      { x: 30, y: 20, d: 0.8, drill: 0.4, net: "GND", layers: [0, 1] }
    ]
  });

  const nbTracksInitial = S.tracks.length;
  const nbViasInitial = S.vias.length;
  if (nbTracksInitial !== 3) throw new Error("Attendu 3 pistes initiales");

  const schNl = [
    "=== Composants ===",
    "    U1      NE555             SOIC-8",
    "    R1      1k                0805",
    "    R2      4.7k              0805",
    "=== Nets globaux ===",
    'NET "GND"',
    "    U1.1",
    "    R1.1",
    'NET "RESET"',
    "    U1.3"
  ].join("\n");

  const schData = pcbObtenirDonneesSchema(schNl);
  const diag = pcbDetecterDisparitesEco(schData);

  // Appliquer l'ECO avec conservation rigoureuse du routage (garderRoutage: true)
  const res = pcbAppliquerEco(diag.items, {
    garderRoutage: true,
    nettoyerConflits: false,
    supprimerPistesOrphelines: false
  });

  if (!res.succes) throw new Error("Application ECO doit réussir");

  // Vérification de la conservation intégrale du cuivre
  if (S.tracks.length !== nbTracksInitial) {
    throw new Error(`Conservation du routage violée ! Attendu ${nbTracksInitial} pistes, obtenu: ${S.tracks.length}`);
  }
  if (S.vias.length !== nbViasInitial) {
    throw new Error(`Conservation des vias violée ! Attendu ${nbViasInitial} vias, obtenu: ${S.vias.length}`);
  }

  // Vérifier la mise à jour géométrique de U1 (SOIC-8) à sa position intacte
  const u1 = S.fps.find(f => f.ref === "U1");
  if (!u1) throw new Error("U1 doit être conservé sur la carte");
  if (u1.pkg !== "SOIC-8") throw new Error("Le boîtier de U1 doit être mis à jour vers SOIC-8: " + u1.pkg);
  if (u1.value !== "NE555") throw new Error("La valeur de U1 doit être mise à jour vers NE555: " + u1.value);
  if (u1.x !== 20 || u1.y !== 20) throw new Error("La position de U1 ne doit pas avoir bougé: x=" + u1.x + ", y=" + u1.y);
  if (u1.nets[3] !== "RESET") throw new Error("Le net U1.3 doit être RESET: " + u1.nets[3]);

  // Vérifier l'ajout de R2
  const r2 = S.fps.find(f => f.ref === "R2");
  if (!r2) throw new Error("R2 doit avoir été créé sur la carte");
  if (r2.value !== "4.7k" || r2.pkg !== "0805") throw new Error("Propriétés de R2 incorrectes");

  // Test du Undo / Redo
  undo();
  const u1ApresUndo = S.fps.find(f => f.ref === "U1");
  if (u1ApresUndo.pkg !== "DIP-8") throw new Error("Undo doit rétablir DIP-8 pour U1: " + u1ApresUndo.pkg);
  if (u1ApresUndo.value !== "10k") throw new Error("Undo doit rétablir 10k pour U1: " + u1ApresUndo.value);
  if (S.fps.some(f => f.ref === "R2")) throw new Error("Undo doit retirer R2");
  if (S.tracks.length !== nbTracksInitial) throw new Error("Undo doit conserver les pistes: " + S.tracks.length);
});

T("ECO : interface modale et mise à jour du badge de notification d'entête", () => {
  // Installer le badge dans le DOM stub
  let btn = document.getElementById("bEcoSync");
  if (!btn) {
    btn = document.createElement("button");
    btn.id = "bEcoSync";
    const badge = document.createElement("span");
    badge.id = "ecoBadge";
    badge.style.display = "none";
    btn.appendChild(badge);
    document.body.appendChild(btn);
  }

  // Session sans schéma
  sessEffacer("schema");
  delete S.schDoc;
  if (typeof localStorage !== "undefined") {
    localStorage.removeItem("schemedit.autosave");
    localStorage.removeItem("cao_schema_backup");
    localStorage.removeItem("schema_auto");
  }
  /* une vieille sauvegarde du navigateur ne doit plus servir de schéma : seul
     le dossier du projet (ou la session de l'onglet) fait foi */
  localStorage.setItem("schemedit.autosave", JSON.stringify({ t: 1,
    doc: { pages: [{ comps: [{ ref: "R9", value: "vieux", pkg: "0805" }] }] } }));
  const repVide = pcbVerifierEtNotifierEco(true);
  localStorage.removeItem("schemedit.autosave");
  const badge = document.getElementById("ecoBadge");
  if (badge.style.display !== "none") throw new Error("Le badge doit être masqué quand aucun schéma n'est disponible");

  // Écrire un schéma en session avec 1 composant manquant sur le PCB
  loadDoc({
    fps: [{ id: 1, ref: "R1", value: "1k", pkg: "0805", pins: 2, nets: { 1: "SIG" } }],
    tracks: [], vias: []
  });

  sessEcrire("schema", {
    doc: { pages: [{ comps: [{ ref: "R1", value: "1k", pkg: "0805" }, { ref: "R2", value: "2.2k", pkg: "0805" }] }] },
    netlist: "=== Composants ===\n    R1      1k      0805\n    R2      2.2k    0805\n=== Nets ===\nNET \"SIG\"\n    R1.1\n    R2.1\n",
    sale: false
  });

  const rep = pcbVerifierEtNotifierEco(true);
  if (!rep || rep.total !== 1) throw new Error("1 disparité attendue (R2 à ajouter), obtenu: " + (rep ? rep.total : 0));
  if (badge.style.display === "none") throw new Error("Le badge doit être affiché");
  if (badge.textContent !== "1") throw new Error("Le badge doit afficher '1', obtenu: " + badge.textContent);

  // Ouvrir la modale ECO
  pcbOuvrirFenetreEco();
  const modal = document.getElementById("pcbEcoModal");
  if (!modal) throw new Error("La modale pcbEcoModal doit être créée dans le DOM");
  if (!modal.innerHTML.includes('id="ecoBtnCount"')) throw new Error("Le contenu ECO doit inclure ecoBtnCount");
  if (!modal.innerHTML.includes("1 action(s) sélectionnée(s)")) throw new Error("La modale doit afficher 1 action sélectionnée");

  // Fermer la modale
  modal.remove();
  if (modal.parentNode) throw new Error("La modale doit être détachée du DOM");
});

T("Pré-placement automatique par motifs : import netlist avec régulateur Buck en grappe fonctionnelle", () => {
  loadDoc({
    fps: [],
    tracks: [],
    vias: []
  });

  const nlBuck = 
`=== Composants ===
    U1      MP1584      SOIC-8
    L1      10uH        IND-0805
    D1      SS34        SOD-123
    C1      10uF        0805
    C2      22uF        0805
    R1      10k         0603

=== Nets ===
NET "VIN"
    U1.1
    C1.1

NET "SW"
    U1.2
    L1.1
    D1.1

NET "VOUT"
    L1.2
    C2.1
    R1.1

NET "GND"
    U1.3
    C1.2
    C2.2
    D1.2
    R1.2
`;

  applyNetlist(nlBuck);

  if (S.fps.length !== 6) throw new Error("6 composants attendus sur le PCB, trouvé: " + S.fps.length);

  const u1 = S.fps.find(f => f.ref === "U1");
  const l1 = S.fps.find(f => f.ref === "L1");
  const c1 = S.fps.find(f => f.ref === "C1");
  const c2 = S.fps.find(f => f.ref === "C2");
  const d1 = S.fps.find(f => f.ref === "D1");

  if (!u1 || !l1 || !c1 || !c2 || !d1) throw new Error("Composants du Buck introuvables");

  // Vérifier la proximité en grappe 2D du régulateur et de ses composants clés
  const distU1_L1 = Math.hypot(u1.x - l1.x, u1.y - l1.y);
  const distU1_C1 = Math.hypot(u1.x - c1.x, u1.y - c1.y);
  const distU1_C2 = Math.hypot(u1.x - c2.x, u1.y - c2.y);

  if (distU1_L1 > 35) throw new Error("L1 doit être pré-placé à proximité de U1 (trouvé: " + distU1_L1.toFixed(1) + " mm)");
  if (distU1_C1 > 30) throw new Error("C1 doit être pré-placé à proximité de U1 (trouvé: " + distU1_C1.toFixed(1) + " mm)");
  if (distU1_C2 > 45) throw new Error("C2 doit être pré-placé à proximité du convertisseur (trouvé: " + distU1_C2.toFixed(1) + " mm)");

  // Vérification de l'absence de collision entre boîtiers
  for (let i = 0; i < S.fps.length; i++) {
    for (let j = i + 1; j < S.fps.length; j++) {
      const b1 = fpBBox(S.fps[i]);
      const b2 = fpBBox(S.fps[j]);
      const chevauchement = !(b1.x2 < b2.x1 || b1.x1 > b2.x2 || b1.y2 < b2.y1 || b1.y1 > b2.y2);
      if (chevauchement) {
        throw new Error("Collision détectée entre " + S.fps[i].ref + " et " + S.fps[j].ref);
      }
    }
  }
});

T("Simulation PI : enregistrement de l'analyse pdn dans SIM_FAMILLES et SIM_ANALYSES", () => {
  const famPi = SIM_FAMILLES.find(f => f.cle === "pi");
  if (!famPi) throw new Error("Famille 'pi' introuvable dans SIM_FAMILLES");
  if (!famPi.analyses.includes("pdn")) {
    throw new Error("L'analyse 'pdn' doit être déclarée dans les analyses de la famille 'pi'");
  }
  const aPdn = SIM_ANALYSES.pdn;
  if (!aPdn) throw new Error("Entrée 'pdn' introuvable dans SIM_ANALYSES");
  if (typeof aPdn.corps !== "function") throw new Error("corps() manquant pour SIM_ANALYSES.pdn");
  if (typeof aPdn.brancher !== "function") throw new Error("brancher() manquant pour SIM_ANALYSES.pdn");
  if (typeof aPdn.rendre !== "function") throw new Error("rendre() manquant pour SIM_ANALYSES.pdn");
  if (typeof aPdn.relancer !== "function") throw new Error("relancer() manquant pour SIM_ANALYSES.pdn");
});

T("Simulation PI : calcul et impédance fréquentielle Z(ω) du PDN avec résonances et impédance cible Z_target", () => {
  // Configurer des paramètres connus
  SIM_PDN.vdd = 3.3;
  SIM_PDN.ripplePct = 5.0; // 5% de 3.3V = 165 mV
  SIM_PDN.deltaIA = 1.5;   // 1.5 A -> Z_target = 0.165 / 1.5 = 0.11 Ohm = 110 mOhm
  SIM_PDN.rVrmMOhm = 2.0;  // 2 mOhm DC
  SIM_PDN.fVrmKhz = 100.0;
  SIM_PDN.planActif = false; // Isoler l'effet des condensateurs seuls
  SIM_PDN.fMin = 1e4;
  SIM_PDN.fMax = 1e9;
  SIM_PDN.nbPoints = 200;

  // Un condensateur céramique Murata 100 nF (SRF vers 60 MHz)
  SIM_PDN.condensateurs = [
    { id: 1, ref: "C1", val: "100nF", cap: 100e-9, esr: 0.015, esl: 0.2e-9, lMount: 0.5e-9, pkg: "0402", prov: "spice", actif: true }
  ];

  simCalculerPDN();

  const r = SIM_PDN.result;
  if (!r) throw new Error("Résultat PDN non généré par simCalculerPDN()");
  if (Math.abs(r.zTarget - 0.11) > 1e-4) {
    throw new Error("Impédance cible attendue 0.110 Ω, obtenu: " + r.zTarget);
  }

  // En très basse fréquence (10 kHz), le VRM domine : |Z| ≈ R_vrm = 0.002 Ω
  const z10k = r.zPdn[0];
  if (Math.abs(z10k - 0.002) > 0.001) {
    throw new Error("En basse fréquence (10 kHz), l'impédance doit être proche de R_vrm (2 mΩ), obtenu: " + (z10k * 1e3).toFixed(2) + " mΩ");
  }

  // Trouver le creux de résonance du condensateur (autour de 60 MHz)
  const fResTheorique = 1 / (2 * Math.PI * Math.sqrt((0.2e-9 + 0.5e-9) * 100e-9)); // ~60.15 MHz
  let minDiff = Infinity, idxRes = 0;
  for (let i = 0; i < r.freqs.length; i++) {
    const diff = Math.abs(r.freqs[i] - fResTheorique);
    if (diff < minDiff) { minDiff = diff; idxRes = i; }
  }
  const zCreux = r.zPdn[idxRes];
  if (Math.abs(zCreux - 0.015) > 0.005) {
    throw new Error("Au creux de résonance de C1 (~60 MHz), l'impédance doit approcher l'ESR (15 mΩ), obtenu: " + (zCreux * 1e3).toFixed(2) + " mΩ");
  }

  // Ajouter un second condensateur pour créer une anti-résonance
  SIM_PDN.condensateurs.push(
    { id: 2, ref: "C2", val: "10µF", cap: 10e-6, esr: 0.008, esl: 0.9e-9, lMount: 1.0e-9, pkg: "0805", prov: "catalogue", actif: true }
  );
  simCalculerPDN();
  const r2 = SIM_PDN.result;
  if (!r2.antiresonances || !r2.antiresonances.length) {
    throw new Error("Une anti-résonance au moins devrait être détectée entre 10 µF et 100 nF");
  }
});

T("Simulation PI : détection et injection des condensateurs du rail PCB avec modèles Murata réels", () => {
  S.fps = [];
  S.tracks = [];
  S.vias = [];
  S.zones = [];
  // Poser un rail +3V3 et un rail GND
  const fp1 = mkFp("C1", "100nF", "0402", 2);
  fp1.mpn = "GCM155R71C104KA55"; // Référence Murata réelle du catalogue
  fp1.type = "capacitor";
  fp1.nets = { 1: "+3V3", 2: "GND" };
  S.fps.push(fp1);

  const fp2 = mkFp("C2", "1uF", "0603", 2);
  fp2.type = "capacitor";
  fp2.nets = { 1: "+3V3", 2: "GND" };
  S.fps.push(fp2);

  // Un condensateur sur un autre rail (+5V)
  const fp3 = mkFp("C3", "10uF", "0805", 2);
  fp3.type = "capacitor";
  fp3.nets = { 1: "+5V", 2: "GND" };
  S.fps.push(fp3);

  // Vérifier pdnRails()
  const rails = SIM_PCB.pdnRails();
  if (!rails.includes("+3V3")) throw new Error("+3V3 doit figurer dans pdnRails()");
  if (!rails.includes("+5V")) throw new Error("+5V doit figurer dans pdnRails()");
  if (rails.includes("GND")) throw new Error("GND ne doit pas être proposé comme rail d'alimentation");

  // Extraire les condensateurs pour le rail +3V3
  const caps3v3 = SIM_PCB.pdnCondensateurs("+3V3");
  if (caps3v3.length !== 2) throw new Error("2 condensateurs attendus sur +3V3, trouvé: " + caps3v3.length);

  const c1 = caps3v3.find(c => c.ref === "C1");
  if (!c1) throw new Error("C1 introuvable dans pdnCondensateurs(+3V3)");
  if (c1.prov !== "spice") throw new Error("C1 (GCM155R71C104KA55) doit avoir prov 'spice', trouvé: " + c1.prov);
  // Vérifier valeurs réelles Murata pour GCM155R71C104KA55 : ESR = 0.0195 Ω, ESL = 0.386 nH
  // (ESL = somme des selfs de l'échelle .sub, ESR = Re Z à f0 (avant : L02/R03 du seul premier étage))
  if (Math.abs(c1.esr - 0.0195) > 1e-4) throw new Error("ESR Murata attendue 0.0195, trouvé: " + c1.esr);
  if (Math.abs(c1.esl - 0.386e-9) > 1e-12) throw new Error("ESL Murata attendue 0.386 nH, trouvé: " + c1.esl);
  if (c1.lMount !== 0.50e-9) throw new Error("L_mount pour boîtier 0402 attendue 0.50 nH, trouvé: " + c1.lMount);
});

T("Simulation PI : le modèle du catalogue (« lib/simulation/X.sub ») trouve la base Murata", () => {
  /* La colonne porte le chemin, la référence un suffixe d'emballage : aucune
     des deux clés brutes n'est dans la table. */
  const p = pcbParasitesComposant({ spice: "lib/simulation/GCM155R71C104KA55.sub", mpn: "GCM155R71C104KA55D" });
  if (p.provenance !== "spice") throw new Error("provenance « spice » attendue, obtenue " + p.provenance);
  if (Math.abs(p.esr - 0.0195) > 1e-6) throw new Error("ESR Murata attendue 0.0195, trouvé: " + p.esr);  // ESL = somme des selfs de l'échelle .sub, ESR = Re Z à f0 (avant : L02/R03 du seul premier étage)
});

T("Simulation PI : les condensateurs sont rendus dans le repère de la cavité, pas du document", () => {
  /* `pdnCavitePlans` rend une TAILLE, et le solveur travaille sur [0,a]×[0,b].
     Mais S.board.x / .y ne valent zéro que sur une carte dessinée de zéro : un
     import les recale sur le contour lu. Si l'adaptateur rendait les positions
     absolues, tous les condensateurs seraient décalés de l'origine, puis bornés
     par le solveur contre un bord de la cavité — une réponse fausse et
     plausible, la pire espèce. */
  S.fps = [];
  S.board = { x: 30, y: 20, w: 100, h: 80, pts: null };

  const fp = mkFp("C1", "100nF", "0402", 2);
  fp.type = "capacitor";
  fp.nets = { 1: "+3V3", 2: "GND" };
  fp.x = 45; fp.y = 35;          // absolu : 15 mm / 15 mm dans la carte
  S.fps.push(fp);

  const caps = SIM_PCB.pdnCondensateurs("+3V3");
  if (caps.length !== 1) throw new Error("1 condensateur attendu, trouvé " + caps.length);
  if (Math.abs(caps[0].x - 15) > 1e-6 || Math.abs(caps[0].y - 15) > 1e-6) {
    throw new Error("C1 est à (45, 35) absolu sur une carte dont le coin est à (30, 20) : " +
                    "l'adaptateur doit rendre (15, 15), obtenu (" + caps[0].x + ", " + caps[0].y + ")");
  }

  // Le plan rend bien une taille, cohérente avec ce repère.
  const plans = SIM_PCB.pdnCavitePlans("+3V3");
  if (Math.abs(plans.dimXmm - 100) > 1e-6 || Math.abs(plans.dimYmm - 80) > 1e-6) {
    throw new Error("pdnCavitePlans doit rendre la TAILLE du plan (100 × 80), obtenu " +
                    plans.dimXmm + " × " + plans.dimYmm);
  }

  // Origine à zéro : rien ne bouge, l'ancien comportement est préservé.
  S.board.x = 0; S.board.y = 0;
  const caps0 = SIM_PCB.pdnCondensateurs("+3V3");
  if (Math.abs(caps0[0].x - 45) > 1e-6 || Math.abs(caps0[0].y - 35) > 1e-6) {
    throw new Error("Origine à zéro, les coordonnées doivent être rendues telles quelles");
  }
});

T("Simulation PI : tracé SVG logarithmique, curseur de mesure et export CSV/JSON", () => {
  SIM_PDN.rail = "+3V3";
  SIM_PDN.vdd = 3.3;
  SIM_PDN.ripplePct = 5.0;
  SIM_PDN.deltaIA = 1.0;
  SIM_PDN.condensateurs = [
    { id: 1, ref: "C1", val: "100nF", cap: 100e-9, esr: 0.0195, esl: 0.386e-9, lMount: 0.50e-9, pkg: "0402", mpn: "GCM155R71C104KA55", prov: "spice", f0: 16.9, actif: true },
    { id: 2, ref: "C2", val: "10µF", cap: 10e-6, esr: 0.008, esl: 0.9e-9, lMount: 1.0e-9, pkg: "0805", prov: "catalogue", f0: 3.65, actif: true }
  ];
  simCalculerPDN();

  // Test rendu SVG
  const svg = simCourbePDN(SIM_PDN.result, 600, 260);
  if (!svg.includes('<svg class="simCourbe"')) throw new Error("Balise SVG .simCourbe manquante");
  if (!svg.includes('Z_target =')) throw new Error("Ligne de seuil Z_target manquante dans le SVG");
  if (!svg.includes('class="simTrace"')) throw new Error("Tracé .simTrace manquant dans le SVG");
  if (!svg.includes('id="simPDNCurZone"')) throw new Error("Zone de survol simPDNCurZone manquante");

  // Test rendu HTML du panneau
  const htmlCorps = simCorpsPDN();
  if (!htmlCorps.includes('id="simPDNRail"')) throw new Error("Sélecteur de rail simPDNRail manquant");
  if (!htmlCorps.includes('id="simPDNGo"')) throw new Error("Bouton simPDNGo manquant");

  const htmlRendu = simRendrePDN();
  if (!htmlRendu.includes('Murata SPICE')) throw new Error("Badge 'Murata SPICE' manquant dans le tableau des condensateurs: " + htmlRendu);
  if (!htmlRendu.includes('simPDNCapToggle')) throw new Error("Cases à cocher simPDNCapToggle manquantes");

  // Test formateurs
  if (simPDNFormatFreq(1e4) !== "10.0 kHz") throw new Error("Format freq 10 kHz échoué");
  if (simPDNFormatFreq(50e6) !== "50.0 MHz") throw new Error("Format freq 50 MHz échoué");
  if (simPDNFormatZ(0.015) !== "15.0 mΩ") throw new Error("Format Z 15 mΩ échoué");
});

T("Simulation PI : calcul analytique exact des modes de résonance spatiale 2D de cavité", () => {
  // Cavité de référence rectangulaire : a = 100 mm, b = 80 mm, d = 100 µm, er = 4.3, tanD = 0.02
  const aMm = 100.0;
  const bMm = 80.0;
  const dUm = 100.0;
  const er = 4.3;
  const tanD = 0.02;

  const modes = simPDNCalculerModesCavite(aMm, bMm, dUm, er, tanD, 2e9);
  if (!Array.isArray(modes) || modes.length < 3) {
    throw new Error("Au moins 3 modes de résonance doivent être trouvés pour 100x80 mm sous 2 GHz");
  }

  // Vérifier tri croissant par fréquence
  for (let i = 1; i < modes.length; i++) {
    if (modes[i].f < modes[i - 1].f) {
      throw new Error("Les modes de cavité doivent être triés par fréquence croissante");
    }
  }

  // 1. Mode fondamental longitudinal TM10 (m=1, n=0)
  // f_10 = (c / (2 * sqrt(er))) * (1 / a) = (2.99792e8 / (2 * sqrt(4.3))) * 10 = 722.85 MHz
  const tm10 = modes.find(m => m.modeStr === "TM10");
  if (!tm10) throw new Error("Mode TM10 introuvable");
  const f10Theorique = (2.99792458e8 / (2 * Math.sqrt(er))) * (1 / (aMm * 1e-3));
  if (Math.abs(tm10.f - f10Theorique) > 1e4) {
    throw new Error("Fréquence TM10 incorrecte : attendu " + (f10Theorique * 1e-6).toFixed(2) + " MHz, obtenu " + (tm10.f * 1e-6).toFixed(2) + " MHz");
  }
  if (tm10.type !== "Longitudinal X") throw new Error("Type TM10 attendu 'Longitudinal X', obtenu: " + tm10.type);
  if (tm10.q < 10 || tm10.q > 50) throw new Error("Facteur Q pour TM10 doit être réaliste (10..50), obtenu: " + tm10.q);

  // 2. Mode transversal TM01 (m=0, n=1)
  // f_01 = (c / (2 * sqrt(er))) * (1 / b) = (2.99792e8 / (2 * sqrt(4.3))) * 12.5 = 903.56 MHz
  const tm01 = modes.find(m => m.modeStr === "TM01");
  if (!tm01) throw new Error("Mode TM01 introuvable");
  const f01Theorique = (2.99792458e8 / (2 * Math.sqrt(er))) * (1 / (bMm * 1e-3));
  if (Math.abs(tm01.f - f01Theorique) > 1e4) {
    throw new Error("Fréquence TM01 incorrecte : attendu " + (f01Theorique * 1e-6).toFixed(2) + " MHz, obtenu " + (tm01.f * 1e-6).toFixed(2) + " MHz");
  }
  if (tm01.type !== "Transversal Y") throw new Error("Type TM01 attendu 'Transversal Y', obtenu: " + tm01.type);

  // 3. Mode diagonal 2D TM11 (m=1, n=1)
  // f_11 = (c / (2 * sqrt(er))) * sqrt( (1/a)^2 + (1/b)^2 ) = 1157.2 MHz
  const tm11 = modes.find(m => m.modeStr === "TM11");
  if (!tm11) throw new Error("Mode TM11 introuvable");
  const f11Theorique = (2.99792458e8 / (2 * Math.sqrt(er))) * Math.sqrt(1 / (aMm * aMm * 1e-6) + 1 / (bMm * bMm * 1e-6));
  if (Math.abs(tm11.f - f11Theorique) > 1e4) {
    throw new Error("Fréquence TM11 incorrecte : attendu " + (f11Theorique * 1e-6).toFixed(2) + " MHz, obtenu " + (tm11.f * 1e-6).toFixed(2) + " MHz");
  }
  if (tm11.type !== "Fondamental 2D") throw new Error("Type TM11 attendu 'Fondamental 2D', obtenu: " + tm11.type);

  // Impédance crête modale non nulle
  if (tm10.zPeak <= 0 || tm11.zPeak <= 0) {
    throw new Error("L'impédance crête des modes doit être strictement positive");
  }
});

T("Simulation PI : cartographie spatiale 2D (heatmap SVG), modes stationnaires et repères HF", () => {
  SIM_PDN.rail = "+3V3";
  SIM_PDN.planActif = true;
  SIM_PDN.caviteModesActif = true;
  SIM_PDN.planDimXmm = 100.0;
  SIM_PDN.planDimYmm = 80.0;
  SIM_PDN.planEr = 4.3;
  SIM_PDN.planTanD = 0.02;
  SIM_PDN.planEpaisseurUm = 100.0;
  SIM_PDN.caviteModeSel = "TM11";

  SIM_PDN.condensateurs = [
    { id: 1, ref: "C1", val: "10µF", cap: 10e-6, esr: 0.008, esl: 0.9e-9, lMount: 1.0e-9, pkg: "0805", prov: "catalogue", f0: 3.65, x: 2.0, y: 2.0, actif: true },
    { id: 2, ref: "C2", val: "100nF", cap: 100e-9, esr: 0.0195, esl: 0.386e-9, lMount: 0.50e-9, pkg: "0402", mpn: "GCM155R71C104KA55", prov: "spice", f0: 16.9, x: 50.0, y: 40.0, actif: true }
  ];

  simCalculerPDN();
  const r = SIM_PDN.result;
  if (!r) throw new Error("Résultat PDN manquant");
  if (!r.caviteModes || !r.caviteModes.length) {
    throw new Error("Modes de cavité non calculés dans SIM_PDN.result");
  }

  // Vérifier présence des repères modaux dans le SVG Z(ω)
  const svgZ = simCourbePDN(r, 600, 260);
  if (!svgZ.includes('Modes 2D')) throw new Error("Légende 'Modes 2D' manquante dans le graphe SVG Z(ω)");
  if (!svgZ.includes('TM10')) throw new Error("Repère modal 'TM10' manquant sur la courbe SVG Z(ω)");

  // Tester la génération de la heatmap 2D
  const svgHeatmap = simPDNGenererHeatmapCavite(r, "TM11", 560, 260);
  if (!svgHeatmap.includes('id="simPDNCaviteSvg"')) throw new Error("Balise SVG #simPDNCaviteSvg manquante dans la heatmap 2D");
  if (!svgHeatmap.includes('id="hotGlow"')) throw new Error("Filtre hotGlow manquant dans la heatmap");
  if (!svgHeatmap.includes('simPDNCapMarker')) throw new Error("Marqueurs de condensateurs simPDNCapMarker manquants");
  if (!svgHeatmap.includes('simPDNCaviteZone')) throw new Error("Zone interactive simPDNCaviteZone manquante");

  // C1 est placé à (2, 2) mm, tout près du coin (0, 0) : son efficacité sur TM11 doit être très élevée (>80%)
  if (!svgHeatmap.includes('data-ref="C1"')) throw new Error("Marqueur C1 introuvable");

  // Vérifier le rendu complet du panneau simRendrePDN
  const html = simRendrePDN();
  if (!html.includes('Résonances spatiales 2D de cavité')) {
    throw new Error("Titre de la section Résonances spatiales 2D de cavité manquant dans simRendrePDN()");
  }
  if (!html.includes('simPDNModeBtn')) {
    throw new Error("Boutons de sélection de mode .simPDNModeBtn manquants dans simRendrePDN()");
  }
  if (!html.includes('Règle des 20-H')) {
    throw new Error("Conseils de conception CEM / 20-H manquants dans simRendrePDN()");
  }

  // Vérifier l'intégration dans l'export CSV et JSON
  const csvContenu = simPDNCsvTexte();
  if (!csvContenu) throw new Error("Aucun texte CSV produit par simPDNCsvTexte()");
  if (!csvContenu.includes("cavite_dim_x_mm")) throw new Error("Paramètres de cavité manquants dans l'export CSV");
  if (!csvContenu.includes("mode_cavite;frequence_MHz")) throw new Error("En-tête de tableau des modes manquant dans l'export CSV");
  if (!csvContenu.includes("TM10")) throw new Error("Mode TM10 absent de l'export CSV");

  const jsonContenu = simPDNJsonTexte();
  if (!jsonContenu) throw new Error("Aucun texte JSON produit par simPDNJsonTexte()");
  const jsonDoc = JSON.parse(jsonContenu);
  if (!jsonDoc.config || jsonDoc.config.planDimXmm !== 100) throw new Error("planDimXmm manquant ou incorrect dans JSON config");
  if (!jsonDoc.result || !jsonDoc.result.caviteModes || !jsonDoc.result.caviteModes.length) {
    throw new Error("caviteModes manquant dans JSON result");
  }
});

T("Simulation PI : la cavite s'ajoute en SERIE sur l'impedance du plan (pic modal, pas court-circuit)", () => {
  /* NON-REGRESSION. Le developpement modal d'Okoshi / Novak donne l'impedance
     au port comme Z_plane = 1/(jwC) + somme(Z_mn) : une somme d'IMPEDANCES.
     Le solveur accumulait les termes modaux en ADMITTANCE, en parallele avec la
     capacite inter-plans. Le comportement etait alors inverse : a la resonance,
     Z_mn est grand donc Y_mn ~ 0 et le pic disparaissait ; hors resonance Z_mn
     est petit donc Y_mn est enorme et le plan degenerait en court-circuit. Avec
     ce plan de 100 x 80 mm, |Z_plane| valait 53 uOhm a 1 MHz au lieu de 5 kOhm,
     et le verdict de conformite tombait en faux negatif.
     Les trois griefs sont verifies separement ci-dessous. */
  SIM_PDN.rail = "";
  SIM_PDN.vdd = 3.3;
  SIM_PDN.ripplePct = 5.0;
  SIM_PDN.deltaIA = 1.0;
  SIM_PDN.rVrmMOhm = 2.0;
  SIM_PDN.fVrmKhz = 100.0;
  SIM_PDN.planActif = true;
  SIM_PDN.planDimXmm = 100.0;   // TM10 tombe a 723 MHz, dans la bande tracee
  SIM_PDN.planDimYmm = 80.0;
  SIM_PDN.planEpaisseurUm = 100.0;
  SIM_PDN.planEr = 4.3;
  SIM_PDN.planTanD = 0.02;
  SIM_PDN.planSurfaceCm2 = null;   // plan plein : toute la boite a x b
  SIM_PDN.fMin = 1e4;
  SIM_PDN.fMax = 1e9;
  SIM_PDN.fJugeMax = 1e9;          // le verdict verifie ici porte sur toute la bande tracee
  SIM_PDN.nbPoints = 200;

  const capsRef = [{ id: 1, ref: "C1", val: "100nF", cap: 100e-9, esr: 0.0142,
                     esl: 0.201e-9, lMount: 0.50e-9, pkg: "0402", x: 10.0, y: 10.0, actif: true }];
  const lancer = (modes) => {
    SIM_PDN.condensateurs = JSON.parse(JSON.stringify(capsRef));
    SIM_PDN.caviteModesActif = modes;
    simCalculerPDN();
    return SIM_PDN.result;
  };
  const avec = lancer(true);
  const sans = lancer(false);

  const eps0 = 8.854187817e-12;
  const cPlane = eps0 * 4.3 * (0.100 * 0.080) / 100e-6; // 3045.8 pF
  if (Math.abs(avec.cPlaneTotalPf - cPlane * 1e12) / (cPlane * 1e12) > 1e-3) {
    throw new Error("C_plane incorrect : attendu " + (cPlane * 1e12).toFixed(1) +
                    " pF, obtenu " + avec.cPlaneTotalPf.toFixed(1) + " pF");
  }

  // 1. Plancher capacitif : loin sous le premier mode, le plan vaut 1/(wC).
  const f0 = avec.freqs[0];
  const zCapF0 = 1 / (2 * Math.PI * f0 * cPlane);
  if (Math.abs(avec.zPlane[0] - zCapF0) / zCapF0 > 0.05) {
    throw new Error("A " + (f0 / 1e3).toFixed(1) + " kHz le plan doit valoir 1/(wC) ~ " +
                    zCapF0.toFixed(1) + " Ohm, obtenu " + avec.zPlane[0].toExponential(3) +
                    " Ohm (termes modaux mis en parallele au lieu d'etre sommes en serie ?)");
  }

  // 2. Le maillage force un echantillon exactement sur chaque mode de la bande.
  const tm10 = avec.caviteModes.find(m => m.modeStr === "TM10");
  if (!tm10) throw new Error("Mode TM10 absent des modes calcules");
  let kPic = -1;
  for (let i = 0; i < avec.freqs.length; i++) {
    if (Math.abs(avec.freqs[i] - tm10.f) / tm10.f < 1e-9) kPic = i;
  }
  if (kPic < 0) {
    throw new Error("Aucun echantillon a f_TM10 = " + (tm10.f / 1e6).toFixed(1) +
                    " MHz : un pic a Q ~ " + tm10.q.toFixed(0) + " est plus etroit que le pas de grille");
  }

  // 3. A la resonance, le plan pique au-dessus du plancher capacitif, pres de zPeak.
  const zCapPic = 1 / (2 * Math.PI * tm10.f * cPlane);
  if (!(avec.zPlane[kPic] > 5 * zCapPic)) {
    throw new Error("A f_TM10 le plan doit piquer bien au-dessus du plancher capacitif (" +
                    zCapPic.toFixed(3) + " Ohm), obtenu " + avec.zPlane[kPic].toFixed(3) + " Ohm");
  }
  if (Math.abs(avec.zPlane[kPic] - tm10.zPeak) / tm10.zPeak > 0.30) {
    throw new Error("Pic modal a " + avec.zPlane[kPic].toFixed(3) + " Ohm, loin du zPeak annonce " +
                    tm10.zPeak.toFixed(3) + " Ohm");
  }

  /* 4. Tout en bas de bande, activer les modes ne doit rien changer : le plan y
     est une impédance énorme, il ne shunte rien et n'épand rien. La borne
     s'arrête à 100 kHz à dessein — au-delà, l'anti-résonance entre l'inductance
     du VRM et le 100 nF (vers 9 MHz ici) amplifie légitimement le moindre écart,
     et une borne serrée y mesurerait la sensibilité du circuit, pas un bug.
     C'est cette vérification qui rattrape la topologie modale inversée : elle
     donnait un facteur 3800 ici, pas quelques pourcents. */
  for (let i = 0; i < avec.freqs.length && avec.freqs[i] <= 1e5; i++) {
    let j = -1;
    for (let u = 0; u < sans.freqs.length; u++) {
      if (Math.abs(sans.freqs[u] - avec.freqs[i]) / avec.freqs[i] < 1e-9) j = u;
    }
    if (j < 0) continue;
    if (Math.abs(avec.zPdn[i] - sans.zPdn[j]) / sans.zPdn[j] > 1e-6) {
      throw new Error("A " + (avec.freqs[i] / 1e3).toFixed(1) + " kHz, les modes font varier Z_pdn de " +
                      (100 * (avec.zPdn[i] / sans.zPdn[j] - 1)).toExponential(2) +
                      "% alors que le plan est hors d'etat de shunter quoi que ce soit");
    }
  }

  // 5. Le verdict doit rester sensible : un seul 100nF sur ce plan ne tient pas 165 mOhm.
  if (avec.conforme) {
    throw new Error("Un unique condensateur de 100 nF ne peut pas tenir Z_target sur 10 kHz - 1 GHz : " +
                    "zMax = " + (avec.zMax * 1e3).toFixed(1) + " mOhm vs cible " + (avec.zTarget * 1e3).toFixed(1) + " mOhm");
  }
  if (!avec.antiresonances.some(a => a.depassement)) {
    throw new Error("Aucune anti-resonance signalee en depassement alors que zMax depasse Z_target");
  }
});

T("Simulation PI : inductance d'épandage, invariants physiques de la somme de queue", () => {
  /* L'auto-impédance d'un port PONCTUEL diverge : la somme modale de Z_ii croît
     sans fin avec l'ordre de troncature. C'est l'ouverture finie du port qui la
     fait converger. On éprouve ici les invariants que la formule
     L_ij = μ₀d/(π²ab) · Σ c²_m c²_n κ_i κ_j / k²_mn doit respecter, quels que
     soient l'ordre de sommation et la taille du port. */
  const ports = [{ x: 0, y: 0 }, { x: 50, y: 40 }, { x: 100, y: 80 }, { x: 2, y: 2 }];
  const nP = ports.length;
  const L = simPDNInductancesEpandage(ports, [], 100, 80, 100, 1.5);
  const Ld = simPDNInductancesEpandage(ports, [], 100, 80, 200, 1.5);
  const g = (M, i, j) => M[i * nP + j];

  for (let i = 0; i < nP; i++) {
    if (!(g(L, i, i) > 0)) throw new Error("L_" + i + i + " doit être strictement positive");
    for (let j = 0; j < nP; j++) {
      if (Math.abs(g(L, i, j) - g(L, j, i)) > 1e-18) {
        throw new Error("La matrice d'épandage doit être symétrique (cavité réciproque)");
      }
      if (Math.abs(g(L, i, j)) > g(L, i, i) + 1e-18) {
        throw new Error("Le couplage mutuel L_" + i + j + " ne peut pas dépasser l'auto-inductance L_" + i + i);
      }
    }
  }

  // Une inductance ne dépend pas de ε_r et croît linéairement avec l'épaisseur.
  for (let i = 0; i < nP; i++) {
    if (Math.abs(g(Ld, i, i) / g(L, i, i) - 2) > 1e-9) {
      throw new Error("L doit être linéaire en épaisseur de diélectrique, rapport obtenu " +
                      (g(Ld, i, i) / g(L, i, i)).toFixed(6));
    }
  }
  const Ler = simPDNInductancesEpandage(ports, [], 100, 80, 100, 1.5);
  if (Math.abs(Ler[0] - L[0]) > 1e-21) throw new Error("La somme de queue doit être reproductible");

  // Un coin confine le champ, le centre non : l'auto-inductance y est bien plus forte.
  if (!(g(L, 0, 0) > 3 * g(L, 1, 1))) {
    throw new Error("L'auto-inductance à un coin (" + (g(L, 0, 0) * 1e9).toFixed(3) +
                    " nH) doit dominer celle du centre (" + (g(L, 1, 1) * 1e9).toFixed(3) + " nH)");
  }
  // Deux ports voisins sont fortement couplés, deux ports éloignés ne le sont pas.
  if (!(Math.abs(g(L, 0, 3)) > 10 * Math.abs(g(L, 0, 1)))) {
    throw new Error("Le couplage doit décroître avec la distance : L(0→3mm) = " +
                    (g(L, 0, 3) * 1e9).toFixed(4) + " nH vs L(0→centre) = " + (g(L, 0, 1) * 1e9).toFixed(4) + " nH");
  }
});

T("Simulation PI : résolution complexe à pivot partiel", () => {
  // (1+j)x + 2y = 3 ; 4x + (1-2j)y = -1
  const A = new Float64Array([1, 1, 2, 0, 4, 0, 1, -2]);
  const b = new Float64Array([3, 0, -1, 0]);
  const x = simPDNResoudreComplexe(A, b, 2);
  if (!x) throw new Error("Le solveur a rendu null sur un système régulier");
  const mul = (ar, ai, br, bi) => [ar * br - ai * bi, ar * bi + ai * br];
  const l1 = mul(1, 1, x[0], x[1]), l1b = mul(2, 0, x[2], x[3]);
  const l2 = mul(4, 0, x[0], x[1]), l2b = mul(1, -2, x[2], x[3]);
  if (Math.abs(l1[0] + l1b[0] - 3) > 1e-12 || Math.abs(l1[1] + l1b[1]) > 1e-12) {
    throw new Error("Première équation non satisfaite");
  }
  if (Math.abs(l2[0] + l2b[0] + 1) > 1e-12 || Math.abs(l2[1] + l2b[1]) > 1e-12) {
    throw new Error("Seconde équation non satisfaite");
  }
  // Matrice singulière : doit rendre null, pas des NaN
  const S = new Float64Array([1, 0, 2, 0, 2, 0, 4, 0]);
  const c = new Float64Array([1, 0, 2, 0]);
  if (simPDNResoudreComplexe(S, c, 2) !== null) {
    throw new Error("Une matrice singulière doit rendre null");
  }
});

T("Simulation PI : cavité multi-port, la position des condensateurs pèse sur Z(ω)", () => {
  /* Une paire de plans n'est pas un nœud unique. Chaque condensateur est un port
     de la cavité à sa position réelle, et ne parle au point observé qu'à travers
     l'impédance de transfert — c'est elle qui porte l'épandage. Le modèle doit
     néanmoins dégénérer EXACTEMENT en l'ancienne mise en parallèle partout où la
     cavité est équipotentielle, faute de quoi la correction serait une régression
     déguisée en amélioration. */
  const reglages = () => {
    SIM_PDN.rail = ""; SIM_PDN.vdd = 3.3; SIM_PDN.ripplePct = 5.0; SIM_PDN.deltaIA = 1.0;
    SIM_PDN.rVrmMOhm = 2.0; SIM_PDN.fVrmKhz = 100.0;
    SIM_PDN.planActif = true; SIM_PDN.caviteModesActif = true;
    SIM_PDN.planDimXmm = 100.0; SIM_PDN.planDimYmm = 80.0;
    SIM_PDN.planEpaisseurUm = 100.0; SIM_PDN.planEr = 4.3; SIM_PDN.planTanD = 0.02;
    SIM_PDN.fMin = 1e4; SIM_PDN.fMax = 1e9; SIM_PDN.fJugeMax = 1e9; SIM_PDN.nbPoints = 200;
    SIM_PDN.planSurfaceCm2 = null;
    SIM_PDN.portXmm = 0; SIM_PDN.portYmm = 0; SIM_PDN.portTailleMm = 1.5;
  };
  const condo = (id, x, y) => ({ id: id, ref: "C" + id, val: "100nF", cap: 100e-9, esr: 0.0142,
                                 esl: 0.201e-9, lMount: 0.50e-9, pkg: "0402", x: x, y: y, actif: true });
  const lancer = (caps, opts) => {
    reglages();
    if (opts) for (const k in opts) SIM_PDN[k] = opts[k];
    SIM_PDN.condensateurs = JSON.parse(JSON.stringify(caps));
    simCalculerPDN();
    return SIM_PDN.result;
  };

  // 1. Cavité équipotentielle (modes coupés) : la position ne doit RIEN changer.
  const sansModesPres = lancer([condo(1, 0, 0)], { caviteModesActif: false });
  const sansModesLoin = lancer([condo(1, 95, 75)], { caviteModesActif: false });
  for (let i = 0; i < sansModesPres.freqs.length; i++) {
    const d = Math.abs(sansModesPres.zPdn[i] - sansModesLoin.zPdn[i]) / sansModesLoin.zPdn[i];
    if (d > 1e-9) {
      throw new Error("Modes coupés, la cavité est un simple condensateur : la position ne peut pas " +
                      "changer Z. Écart " + d.toExponential(2) + " à " + (sansModesPres.freqs[i] / 1e6).toFixed(2) + " MHz");
    }
  }

  // 2. Sous le premier mode, le réseau reste équipotentiel : accord avec le modèle localisé.
  const avecModes = lancer([condo(1, 95, 75)]);
  for (let i = 0; i < avecModes.freqs.length && avecModes.freqs[i] <= 1e6; i++) {
    const d = Math.abs(avecModes.zPdn[i] - sansModesLoin.zPdn[i]) / sansModesLoin.zPdn[i];
    if (d > 1e-3) {
      throw new Error("À " + (avecModes.freqs[i] / 1e3).toFixed(1) + " kHz la cavité est équipotentielle, " +
                      "les modes ne peuvent pas déjà peser (écart " + (100 * d).toFixed(2) + " %)");
    }
  }

  // 3. Un condensateur posé sur le point observé est meilleur qu'à l'autre bout de la carte.
  const auPort = lancer([condo(1, 0, 0)]);
  const auCentre = lancer([condo(1, 50, 40)]);
  if (!(auCentre.zMax > 1.5 * auPort.zMax)) {
    throw new Error("Un 100 nF posé au centre (ligne nodale des premiers modes) doit dégrader Z nettement " +
                    "plus qu'au pied du composant : zMax " + (auCentre.zMax * 1e3).toFixed(0) +
                    " mOhm contre " + (auPort.zMax * 1e3).toFixed(0) + " mOhm");
  }
  if (!(auPort.multiport) || auPort.portXmm !== 0 || auPort.reductionRatee !== 0) {
    throw new Error("Le résultat doit porter le modèle multi-port et n'avoir raté aucune réduction");
  }

  // 4. Des condensateurs groupés près du composant valent mieux que les mêmes dispersés.
  const groupes = [], disperses = [];
  for (let i = 0; i < 8; i++) groupes.push(condo(i + 1, 3 + 2 * (i % 4), 3 + 2 * Math.floor(i / 4)));
  for (let i = 0; i < 8; i++) disperses.push(condo(i + 1, 10 + 11 * (i % 4), 15 + 40 * Math.floor(i / 4)));
  const rG = lancer(groupes), rD = lancer(disperses);
  if (!(rD.zMax > rG.zMax)) {
    throw new Error("Huit condensateurs dispersés ne peuvent pas battre les mêmes groupés au pied du " +
                    "composant : " + (rD.zMax * 1e3).toFixed(0) + " mOhm contre " + (rG.zMax * 1e3).toFixed(0) + " mOhm");
  }
  if (rG.reductionRatee || rD.reductionRatee) {
    throw new Error("La réduction du (1+n)-port a échoué numériquement sur un cas ordinaire");
  }
});

T("Simulation PI : la réduction du (1+n)-port concorde avec une inversion directe", () => {
  /* La production calcule Z_in par complément de Schur sur un système n×n :
     Z_in = Z_00 − Z_0L·(Z_LL + diag(Z_cap))⁻¹·Z_L0. On refait ici le même résultat
     par une tout autre route : monter la matrice complète (1+n)×(1+n), y ajouter
     les terminaisons, résoudre M·I = e₀ et lire Z_in = 1/I₀. Deux tailles, deux
     algèbres, un seul résultat possible. */
  const aMm = 100, bMm = 80, dUm = 100, er = 4.3, tanD = 0.02, wPort = 1.5;
  const eps0 = 8.854187817e-12;
  const cPlane = eps0 * er * (aMm * 1e-3) * (bMm * 1e-3) / (dUm * 1e-6);
  const caps = [
    { id: 1, ref: "C1", val: "10µF", cap: 10e-6, esr: 0.008, esl: 0.9e-9, lMount: 1.0e-9, pkg: "0805", x: 5, y: 5, actif: true },
    { id: 2, ref: "C2", val: "100nF", cap: 100e-9, esr: 0.0142, esl: 0.201e-9, lMount: 0.50e-9, pkg: "0402", x: 50, y: 40, actif: true },
    { id: 3, ref: "C3", val: "10nF", cap: 10e-9, esr: 0.0493, esl: 0.192e-9, lMount: 0.50e-9, pkg: "0402", x: 88, y: 70, actif: true },
    { id: 4, ref: "C4", val: "1nF", cap: 1e-9, esr: 0.245, esl: 0.145e-9, lMount: 0.35e-9, pkg: "0201", x: 20, y: 62, actif: true }
  ];
  SIM_PDN.rail = ""; SIM_PDN.vdd = 3.3; SIM_PDN.ripplePct = 5.0; SIM_PDN.deltaIA = 1.0;
  SIM_PDN.rVrmMOhm = 2.0; SIM_PDN.fVrmKhz = 100.0;
  SIM_PDN.planActif = true; SIM_PDN.caviteModesActif = true;
  SIM_PDN.planDimXmm = aMm; SIM_PDN.planDimYmm = bMm; SIM_PDN.planEpaisseurUm = dUm;
  SIM_PDN.planEr = er; SIM_PDN.planTanD = tanD;
  SIM_PDN.fMin = 1e4; SIM_PDN.fMax = 1e9; SIM_PDN.nbPoints = 120;
  SIM_PDN.planSurfaceCm2 = null;
  SIM_PDN.portXmm = 12; SIM_PDN.portYmm = 27; SIM_PDN.portTailleMm = wPort;
  SIM_PDN.condensateurs = JSON.parse(JSON.stringify(caps));
  simCalculerPDN();
  const r = SIM_PDN.result;
  const modes = r.caviteModes;
  const ports = [{ x: 12, y: 27 }].concat(caps.map(c => ({ x: c.x, y: c.y })));
  const nP = ports.length;
  const Lep = simPDNInductancesEpandage(ports, modes, aMm, bMm, dUm, wPort);
  const kp = (cm, pt) => simPDNCouplagePort(cm, pt.x, pt.y, aMm, bMm, wPort);

  const zinDirect = (f) => {
    const om = 2 * Math.PI * f;
    const yg = om * cPlane * tanD, yb = om * cPlane, yn = yg * yg + yb * yb;
    const zcR = yg / yn, zcI = -yb / yn;
    const M = [];
    for (let i = 0; i < nP; i++) {
      const ligne = [];
      for (let j = 0; j < nP; j++) {
        let re = zcR, im = zcI + om * Lep[i * nP + j];
        for (const cm of modes) {
          const wm = 2 * Math.PI * cm.f, K = cm.cm2cn2 / cPlane;
          const dR = wm * wm - om * om, dI = (om * wm) / cm.q, dn = dR * dR + dI * dI;
          const kk = kp(cm, ports[i]) * kp(cm, ports[j]);
          re += (om * K * dI) / dn * kk;
          im += (om * K * dR) / dn * kk;
        }
        if (i === j && i > 0) {
          const c = caps[i - 1];
          re += c.esr;
          im += om * (c.esl + c.lMount) - 1 / (om * c.cap);
        }
        ligne.push([re, im]);
      }
      M.push(ligne);
    }
    const b = [];
    for (let i = 0; i < nP; i++) b.push(i === 0 ? [1, 0] : [0, 0]);
    for (let c = 0; c < nP; c++) {
      let piv = c, best = -1;
      for (let rr = c; rr < nP; rr++) {
        const n2 = M[rr][c][0] * M[rr][c][0] + M[rr][c][1] * M[rr][c][1];
        if (n2 > best) { best = n2; piv = rr; }
      }
      const tm = M[c]; M[c] = M[piv]; M[piv] = tm;
      const tb = b[c]; b[c] = b[piv]; b[piv] = tb;
      const pr = M[c][c][0], pi = M[c][c][1], pn = pr * pr + pi * pi;
      for (let rr = 0; rr < nP; rr++) {
        if (rr === c) continue;
        const ar = M[rr][c][0], ai = M[rr][c][1];
        const fr = (ar * pr + ai * pi) / pn, fi = (ai * pr - ar * pi) / pn;
        for (let k = c; k < nP; k++) {
          const cr = M[c][k][0], ci = M[c][k][1];
          M[rr][k][0] -= fr * cr - fi * ci;
          M[rr][k][1] -= fr * ci + fi * cr;
        }
        const br = b[c][0], bi = b[c][1];
        b[rr][0] -= fr * br - fi * bi;
        b[rr][1] -= fr * bi + fi * br;
      }
    }
    const dr = M[0][0][0], di = M[0][0][1], dn = dr * dr + di * di;
    const x0r = (b[0][0] * dr + b[0][1] * di) / dn, x0i = (b[0][1] * dr - b[0][0] * di) / dn;
    const xn = x0r * x0r + x0i * x0i;
    return [x0r / xn, -x0i / xn];
  };

  const rV = 2e-3, lV = rV / (2 * Math.PI * 1e5);
  let pire = 0, pireF = 0;
  for (let i = 0; i < r.freqs.length; i++) {
    const f = r.freqs[i], om = 2 * Math.PI * f;
    const zd = rV * rV + (om * lV) * (om * lV);
    let g = rV / zd, bb = -(om * lV) / zd;
    const z = zinDirect(f), zn = z[0] * z[0] + z[1] * z[1];
    g += z[0] / zn; bb += -z[1] / zn;
    const zRef = 1 / Math.sqrt(g * g + bb * bb);
    const d = Math.abs(zRef - r.zPdn[i]) / zRef;
    if (d > pire) { pire = d; pireF = f; }
  }
  if (!(pire < 1e-8)) {
    throw new Error("Le complément de Schur s'écarte de l'inversion directe de " + pire.toExponential(2) +
                    " à " + (pireF / 1e6).toFixed(2) + " MHz");
  }
  if (!r.zPdn.every(v => v > 0 && isFinite(v))) {
    throw new Error("Un réseau passif ne peut pas produire d'impédance nulle, négative ou infinie");
  }
});

// ---------------------------------------------------------------------------
// Cascade de paramètres S en mode mixte (Différentiel pur, mode commun, conversion CEM)
// ---------------------------------------------------------------------------
T("simulation EM - Paramètres S différentiels : calcul Sdd, Scc, Scd et modes mixtes", () => {
  const nFreqs = 11;
  const freqs = [1e8, 5e8, 1e9, 1.5e9, 2e9, 2.5e9, 3e9, 3.5e9, 4e9, 4.5e9, 5e9];
  const s_dd = [];
  const s_cc = [];
  const s_cd = [];
  for (let k = 0; k < nFreqs; k++) {
    s_dd.push([[0.1, 0.0], [0.89, 0.0], [0.89, 0.0], [0.1, 0.0]]);
    s_cc.push([[0.5, 0.0], [0.5, 0.0], [0.5, 0.0], [0.5, 0.0]]);
    const scdVal = 0.01 * (k + 1);
    s_cd.push([[1e-7, 0.0], [1e-7, 0.0], [scdVal, 0.0], [1e-7, 0.0]]);
  }

  const resTest = {
    net: "USB_DP",
    freqs: freqs,
    f_centre: 1e9,
    ligne: { z0_min: 98.5, z0_max: 101.2, z0_moyen: 99.8, troncons: 2, longueur: 25.4, retard: 1.5e-10, pertes_db: 0.8 },
    segments: [
      { z0: 50.2, longueur: 12.7, largeur: 0.2, couche: "TOP", er: 4.2, eps_eff: 3.1 },
      { z0: 49.8, longueur: 12.7, largeur: 0.2, couche: "TOP", er: 4.2, eps_eff: 3.1 }
    ],
    couplage: {
      paires: [
        { net_voisin: "USB_DM", differentielle: true, z_diff: 99.8, z_commune: 25.1, z_impair: 49.9, z_pair: 50.2, eps_eff_impair: 3.05, eps_eff_pair: 3.15, longueur: 25.4 }
      ],
      sections: [{ conducteurs: ["USB_DP", "USB_DM"] }]
    },
    s_diff: {
      partenaire: "USB_DM",
      delta_l_mm: 0.15,
      z_ref_diff: 100.0,
      z_ref_comm: 25.0,
      s_dd: s_dd,
      s_cc: s_cc,
      s_cd: s_cd,
      touchstone_sdd: "# HZ S MA R 100\n100000000 0.1 0 0.89 0 0.89 0 0.1 0\n",
      touchstone_scc: "# HZ S MA R 25\n100000000 0.5 0 0.5 0 0.5 0 0.5 0\n"
    }
  };

  SIM.res = resTest;
  SIM.modeDiffS = "sdd";

  // Test extraction termes S
  const t11_dd = simTermeDiff(resTest, "sdd", 0, 0, 0);
  if (Math.abs(t11_dd[0] - 0.1) > 1e-6) throw new Error("simTermeDiff Sdd11 invalide");
  const t21_dd = simTermeDiff(resTest, "sdd", 0, 1, 0);
  if (Math.abs(t21_dd[0] - 0.89) > 1e-6) throw new Error("simTermeDiff Sdd21 invalide");

  // Test tracé courbe Sdd
  const svgSdd = simCourbeDiff(resTest);
  if (!svgSdd.includes('class="simCourbe simCourbeDiff"')) throw new Error("SVG simCourbeDiff manquant");
  if (!svgSdd.includes('Sdd11')) throw new Error("Légende Sdd11 manquante");
  if (!svgSdd.includes('Sdd21')) throw new Error("Légende Sdd21 manquante");
  if (!svgSdd.includes('id="simDiffCurZone"')) throw new Error("Zone de survol simDiffCurZone manquante");

  // Test lecture au survol en mode Sdd
  const lectureSdd = simLireDiff(0);
  if (!lectureSdd || Math.abs(lectureSdd.s11 - simDb([0.1, 0])) > 0.1) throw new Error("simLireDiff Sdd11 invalide");
  if (Math.abs(lectureSdd.zre - 122.2) > 2.0) throw new Error("Zin Sdd calculée invalide");

  // Test mode Scc
  SIM.modeDiffS = "scc";
  const svgScc = simCourbeDiff(resTest);
  if (!svgScc.includes('Scc11') || !svgScc.includes('Scc21')) throw new Error("Traces Scc manquantes");
  const lectureScc = simLireDiff(0);
  if (!lectureScc || Math.abs(lectureScc.s11 - simDb([0.5, 0])) > 0.1) throw new Error("simLireDiff Scc11 invalide");

  // Test mode Scd (Conversion CEM)
  SIM.modeDiffS = "scd";
  const svgScd = simCourbeDiff(resTest);
  if (!svgScd.includes('Scd21')) throw new Error("Trace Scd21 manquante");
  if (!svgScd.includes('Seuil CEM −20 dB')) throw new Error("Ligne de seuil CEM -20 dB manquante");
  const lectureScd = simLireDiff(0);
  if (!lectureScd || Math.abs(lectureScd.scd - simDb([0.01, 0])) > 0.1) throw new Error("simLireDiff Scd invalide");

  // Test rendu fiche complète
  const htmlFiche = simFicheSDiff(resTest);
  if (!htmlFiche.includes('simDiffModeSdd')) throw new Error("Bouton simDiffModeSdd manquant");
  if (!htmlFiche.includes('simDiffModeScc')) throw new Error("Bouton simDiffModeScc manquant");
  if (!htmlFiche.includes('simDiffModeScd')) throw new Error("Bouton simDiffModeScd manquant");
  if (!htmlFiche.includes('simDiffExportS2p')) throw new Error("Bouton simDiffExportS2p manquant");
  if (!htmlFiche.includes('Skew ΔL =')) throw new Error("Indication du skew manquante");

  // Nettoyage état
  SIM.modeDiffS = "sdd";
});

if(require.main===module)require("./commun.js").fin();
