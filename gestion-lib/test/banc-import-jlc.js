"use strict";
/* =============================================================================
   gestion-lib/test/banc-import-jlc.js
   Banc d'essai unitaire pour l'importation JLCPCB / LCSC et conformité 39 colonnes
   ============================================================================= */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

let totalTests = 0;
let passedTests = 0;

function assert(condition, message) {
  totalTests++;
  if (!condition) {
    console.error("  FAIL: " + message);
    throw new Error(message);
  }
  passedTests++;
  console.log("  OK: " + message);
}

// Charger 07-import-jlc.js dans un contexte VM
const codePath = path.join(__dirname, "..", "js", "07-import-jlc.js");
const code = fs.readFileSync(codePath, "utf8");

const sandbox = {
  console,
  document: {
    getElementById: () => null,
    createElement: () => ({ style: {}, appendChild: () => {} }),
    body: { appendChild: () => {} },
    addEventListener: () => {}
  },
  window: { location: { search: "" } },
  fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
};
vm.createContext(sandbox);
vm.runInContext(code, sandbox);

console.log("— Démarrage des tests banc-import-jlc.js —");

// 1. Vérification des 39 colonnes
const cols = vm.runInContext("COLONNES_CATALOGUE_39", sandbox);
assert(Array.isArray(cols), "COLONNES_CATALOGUE_39 est un tableau");
assert(cols.length === 39, "Le catalogue comporte exactement 39 colonnes (obtenu: " + cols.length + ")");
assert(cols[0] === "Part Name", "La 1ère colonne est 'Part Name'");
assert(cols[38] === "Modèle Simulation", "La 39ème colonne est 'Modèle Simulation'");

// 2. Inférence des classes et préfixes
const infererClasse = vm.runInContext("infererClasseEtPrefixe", sandbox);
const resR = infererClasse("Chip Resistor", "Surface Mount", "10k 0805", "10k resistor");
assert(resR.classe === "Resistor" && resR.prefix === "R" && resR.deviceType === "Passive", "Inférence résistance correcte");

const resC = infererClasse("Capacitor", "MLCC", "100nF", "100nF ceramic capacitor");
assert(resC.classe === "Capacitor" && resC.prefix === "C" && resC.deviceType === "Passive", "Inférence condensateur correcte");

const resLdo = infererClasse("Linear Voltage Regulators", "LDO", "AMS1117-3.3", "1A LDO");
assert(resLdo.classe === "Voltage Regulator" && resLdo.prefix === "U" && resLdo.deviceType === "Active", "Inférence régulateur LDO correcte");

const resMcu = infererClasse("Microcontroller Units", "ARM Cortex-M3", "STM32F103C8T6", "32-bit MCU");
assert(resMcu.classe === "Integrated Circuit" && resMcu.prefix === "U" && resMcu.deviceType === "Active", "Inférence microcontrôleur correcte");

// « led » et « del » en mots entiers : « Sealed », « controlled », « model » ne font pas une LED
const resSw = infererClasse("Switches", "Tactile", "TS-1187A", "Sealed tactile switch, model A");
assert(resSw.classe === "Switch", "« Sealed … model » n'est pas une LED (obtenu: " + resSw.classe + ")");
assert(infererClasse("Optoelectronics", "LEDs", "KT-0603R", "Red LED 0603").sym === "led.json", "une LED reste une LED");

// 3. Inférence des empreintes PCB
const infererFp = vm.runInContext("infererEmpreintePcb", sandbox);
assert(infererFp("0805", "Resistor", 2) === "0805.json", "Empreinte 0805");
assert(infererFp("SOT-223", "Regulator", 3) === "SOT-223.json", "Empreinte SOT-223");
assert(infererFp("LQFP-48", "MCU", 48) === "LQFP-48.json", "Empreinte LQFP-48");

// 4. Conversion JLCPCB vers 39 colonnes complètes (AMS1117-3.3)
const jlcVers39 = vm.runInContext("jlcVers39Colonnes", sandbox);
const partAMS = {
  lcsc: "C6186",
  model: "AMS1117-3.3",
  manufacturer: "Advanced Monolithic Systems",
  category: "Linear Voltage Regulators",
  subcategory: "LDO",
  package: "SOT-223",
  description: "1A 3.3V Linear Voltage Regulator LDO SOT-223",
  datasheet: "https://datasheet.lcsc.com/lcsc/xxx.pdf",
  pin_count: 3
};
const pinoutAMS = {
  pins: [
    { number: "1", name: "GND/ADJ", electrical_type: "power" },
    { number: "2", name: "VOUT", electrical_type: "output" },
    { number: "3", name: "VIN", electrical_type: "input" }
  ]
};

const compAMS = jlcVers39(partAMS, pinoutAMS);
const clesComp = Object.keys(compAMS);
assert(clesComp.length === 39, "Le composant généré contient exactement 39 colonnes (obtenu: " + clesComp.length + ")");
cols.forEach(c => {
  assert(c in compAMS, "Colonne présente: " + c);
});
assert(compAMS["Part Name"] === "AMS1117-3.3", "Part Name conforme");
assert(compAMS["Par class"] === "Voltage Regulator", "Par class conforme");
assert(compAMS["Reference designator Prefix"] === "U", "Prefix conforme");
assert(compAMS["Number Of pins"] === "3", "Number Of pins conforme");
assert(compAMS["Device type"] === "Active", "Device type conforme");
assert(compAMS["vendor reference"] === "C6186", "vendor reference conforme (C6186)");
assert(compAMS["Package type"] === "SOT-223", "Package type conforme");
assert(compAMS["Empreinte PCB"] === "SOT-223.json", "Empreinte PCB conforme");
assert(compAMS["Empreinte Schématique"] === "regulator.json", "Empreinte Schématique conforme");

// 4b. Import prudent : température en °C seulement, valeur tirée de la référence pour les passifs seulement
{
  const lm = jlcVers39({ model: "LM358P", category: "Amplifiers", subcategory: "Operational Amplifier", description: "Dual op amp 4~20mA loop" }, null);
  assert(lm["Value"] === "LM358P", "LM358P : la valeur reste la référence (obtenu: " + lm["Value"] + ")");
  assert(lm["Maximum operating temperature"] === "" && lm["Minimum operating temperature"] === "", "« 4~20mA » n'est pas une température");
  const r = jlcVers39({ model: "RC0805-10k", category: "Chip Resistor", description: "10k -55℃~+155℃" }, null);
  assert(r["Value"] === "10k" && r["Minimum operating temperature"] === "-55" && r["Maximum operating temperature"] === "155",
    "Résistance : valeur tirée de la référence, température en ℃ lue");
  assert(jlcVers39({ model: "X", specs: { "Operating Temperature": "-40°C ~ +85°C" } }, null)["Maximum operating temperature"] === "85", "« -40°C ~ +85°C » lu");
  const buck = jlcVers39({ model: "TPS5430", category: "DC-DC Converters", description: "Buck 5.5V~36V 4~20mA -40℃~+125℃" }, null);
  assert(buck["Minimum operating temperature"] === "-40" && buck["Maximum operating temperature"] === "125",
    "Une plage sans unité avant la température (« 4~20mA -40℃~+125℃ ») ne la cache pas");
  assert(infererClasse("Analog Switches / Multiplexers", "", "CD4066BM", "Quad bilateral switch").classe === "Integrated Circuit",
    "« Analog Switches » : un CI, pas un interrupteur");
  assert(infererClasse("Digital Transistors", "", "DTC114EKA", "NPN digital transistor with built-in resistor").classe === "Transistor",
    "« digital transistor … resistor » : un transistor");
}

// 5. Génération de symbole schématique custom (STM32F103 avec pinout)
const jlcGenererSym = vm.runInContext("jlcGenererSymbole", sandbox);
const pinsMcu = [];
for (let i = 1; i <= 48; i++) {
  pinsMcu.push({ number: String(i), name: "PIN_" + i, electrical_type: i === 1 ? "power" : "io" });
}
const symMcu = jlcGenererSym("STM32F103C8T6.json", { pins: pinsMcu }, "U", "STM32F103C8T6");
assert(symMcu.format === "schsym-1", "Format de symbole schsym-1 valide");
assert(symMcu.id === "STM32F103C8T6", "ID de symbole conforme");
assert(symMcu.pinCount === 48, "Nombre de broches du symbole = 48");
assert(Array.isArray(symMcu.pins) && symMcu.pins.length === 48, "Tableau de 48 broches généré");
assert(Array.isArray(symMcu.primitives) && symMcu.primitives.length >= 1, "Primitives géométriques présentes");

// 6. Lecture du catalogue CSV (01-donnees.js) : BOM d'Excel, champ sur deux lignes
const sbCsv = { console, localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  document: sandbox.document, window: { location: { search: "" } }, fetch: sandbox.fetch };
vm.createContext(sbCsv);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "..", "commun", "csv.js"), "utf8"), sbCsv);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "01-donnees.js"), "utf8"), sbCsv);
vm.runInContext("initialiserColonnesVisibles = () => {}", sbCsv);
vm.runInContext("parserCsvBrut", sbCsv)('﻿Part Name;Description\r\nR1;"ligne 1\r\nligne 2"\r\nC1;ok\r\n');
const etatCsv = vm.runInContext("LIB_STATE", sbCsv);
assert(etatCsv.colonnes[0] === "Part Name", "Le BOM d'Excel ne colle plus au premier en-tête");
assert(etatCsv.composants.length === 2 && etatCsv.composants[0].Description === "ligne 1\r\nligne 2",
  "Un champ entre guillemets sur deux lignes reste un seul composant");
vm.runInContext("parserCsvBrut", sbCsv)('Part Name;Description;FP\nJ1;Barrette 0.1" 3 points;HDR-3\nR1;"a;""b""";R0603\nC1;ok;C0603\n');
const etatPouce = vm.runInContext("LIB_STATE", sbCsv);
assert(etatPouce.composants.length === 3 && etatPouce.composants[0].Description === 'Barrette 0.1" 3 points'
  && etatPouce.composants[0].FP === "HDR-3" && etatPouce.composants[1].Description === 'a;"b"' && etatPouce.composants[2].FP === "C0603",
  "Un guillemet au milieu d'un champ non cité (0.1\") n'avale pas les lignes suivantes");

// 5c. « Générer Symbole CI » dessine toutes les broches, même en nombre impair (7 = 4 + 3)
{
  const sbEd = { console, document: { getElementById: () => ({ value: "7" }), addEventListener: () => {} }, window: {} };
  vm.createContext(sbEd);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "05-editeur-lib.js"), "utf8"), sbEd);
  vm.runInContext("EDITEUR_LIB.data = {}; editeurHistoriquePush = () => {}; remplirFormulaireEditeur = () => {}; basculerSousOngletEditeur = () => {}; editeurGenererCiSch();", sbEd);
  const broches = vm.runInContext("EDITEUR_LIB.data.pins", sbEd);
  assert(broches.length === 7 && new Set(broches.map(b => b.n)).size === 7, "Symbole CI à 7 broches : 7 broches numérotées 1 à 7");
}

// 5b. Un import n'écrase jamais un symbole existant qui n'est pas celui de la pièce (npn.json…)
(async () => {
  const appels = [];
  const vals = { "Part Name": "BC847", "Part Number": "BC847", "Empreinte Schématique": "npn.json", "Reference designator Prefix": "Q" };
  const cols = vm.runInContext("COLONNES_CATALOGUE_39", sandbox);
  sandbox.document.getElementById = id => { const m = /^jlc_input_col_(\d+)$/.exec(id); return m ? { value: vals[cols[+m[1]]] || "" } : null; };
  sandbox.sauvegarderFichierLib = async (t, nom, d, o) => appels.push({ nom, siAbsent: !!(o && o.si_absent) });
  sandbox.enregistrerCatalogue = async () => {};
  sandbox.afficherToast = () => {};
  vm.runInContext('LIB_STATE = { composants: [], filtres: {} }; JLC_IMPORT_ETAT.pinoutActif = { pins: [{number:"1",name:"B"},{number:"2",name:"E"},{number:"3",name:"C"}] };', sandbox);
  await vm.runInContext("validerEtEnregistrerJlc", sandbox)();
  assert(appels.length === 1 && appels[0].nom === "npn.json" && appels[0].siAbsent, "Symbole générique partagé : écriture refusée si existant (si_absent)");
  // la même pièce une seconde fois : pas de ligne en double (elle bloquerait le catalogue), sa fiche est ouverte
  const alertes = [], toasts = [], choisis = [];
  sandbox.alert = m => alertes.push(m);
  sandbox.afficherToast = m => toasts.push(m);
  sandbox.selectionnerComposant = id => choisis.push(id);
  await vm.runInContext("validerEtEnregistrerJlc", sandbox)();
  assert(vm.runInContext("LIB_STATE.composants.length", sandbox) === 1 && !alertes.length && /déjà dans la bibliothèque/.test(toasts[0] || "")
    && choisis[0] === 0, "Pièce déjà au catalogue : rien d'écrit, sa fiche est ouverte");
  sandbox.afficherToast = () => {};
  // enregistrement refusé par le serveur : la ligne ajoutée est retirée
  vm.runInContext("LIB_STATE.composants = [];", sandbox);
  sandbox.enregistrerCatalogue = async () => { throw new Error("409"); };
  await vm.runInContext("validerEtEnregistrerJlc", sandbox)();
  assert(vm.runInContext("LIB_STATE.composants.length", sandbox) === 0, "Enregistrement refusé : la ligne ajoutée est retirée");
  sandbox.enregistrerCatalogue = async () => {};
  appels.length = 1;
  vals["Empreinte Schématique"] = "BC847.json";
  await vm.runInContext("validerEtEnregistrerJlc", sandbox)();
  assert(appels[1].nom === "BC847.json" && !appels[1].siAbsent, "Symbole propre à la pièce : réécriture permise");
  // un catalogue à l'en-tête sans accent, et sans « tolerance » : rien de la ligne importée ne se perd
  vm.runInContext('LIB_STATE = { composants: [], filtres: {}, colonnes: ["Part Name", "Empreinte Schematique"] };', sandbox);
  await vm.runInContext("validerEtEnregistrerJlc", sandbox)();
  const etatJ = vm.runInContext("LIB_STATE", sandbox), ligneJ = etatJ.composants[0];
  assert(ligneJ["Empreinte Schematique"] === "BC847.json" && !("Empreinte Schématique" in ligneJ),
    "En-tête sans accent : la ligne importée prend l'en-tête du catalogue");
  assert(Object.keys(ligneJ).every(k => k === "_id" || etatJ.colonnes.includes(k)) && etatJ.colonnes.includes("tolerance")
    && !etatJ.colonnes.includes("Empreinte Schématique"), "Les colonnes manquantes s'ajoutent au catalogue, sans doublon d'accent");
  // empreinte absente de la LIB : l'empreinte KiCad de pcbparts est convertie en pcbfp-1, jamais écrite telle quelle
  {
    const sbCl = { console };
    vm.createContext(sbCl);
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "..", "commun", "composants-lib.js"), "utf8"), sbCl);
    sandbox.COMPOSANTS_LIB = vm.runInContext("COMPOSANTS_LIB", sbCl);
    sandbox.ENTETE_WEB = {};
    const mod = '(footprint "Package_TO_SOT_SMD:SOT-23-5" (layer "F.Cu") (descr "SOT, 5 \\"broches\\"")' +
      ' (pad "1" smd roundrect (at -1.1375 -0.95) (size 1.325 0.6) (layers "F.Cu" "F.Paste" "F.Mask"))' +
      ' (pad "2" smd roundrect (at -1.1375 0) (size 1.325 0.6) (layers "F.Cu"))' +
      ' (pad "3" smd roundrect (at -1.1375 0.95) (size 1.325 0.6) (layers "F.Cu"))' +
      ' (pad "4" smd roundrect (at 1.1375 0.95) (size 1.325 0.6) (layers "F.Cu"))' +
      ' (pad "5" smd roundrect (at 1.1375 -0.95) (size 1.325 0.6) (layers "F.Cu")))';
    const ext = vm.runInContext("jlcExtraireKicadMod", sandbox);
    assert(ext({ data: { symbol: '(kicad_symbol_lib (symbol "X" (property "Footprint" "SOT-23-5")))', fp: "```\n" + mod + "\n```" } }) === mod,
      "Bloc (footprint …) extrait d'une réponse imbriquée, parenthèse dans une chaîne comprise");
    const fam = vm.runInContext("jlcFamilleIpc", sandbox);
    assert(JSON.stringify(fam("SOT-23-3L")) === '["sot",{"variante":"SOT-23-3"}]' && fam("SOP-8_150mil")[0] === "soic"
      && fam("SOP-8_208mil") === null && fam("QFN-24-EP(4x4)") === null && fam("0603")[1].code === "0603",
      "Boîtier JLC → famille IPC-7351B, boîtiers larges ou sans cotes écartés");

    const ecrits = [];
    sandbox.sauvegarderFichierLib = async (t, nom, d, o) => ecrits.push({ t, nom, d });
    sandbox.fetch = async (u, o) => ({ ok: true, json: async () => JSON.parse(o.body).name === "cse_get_kicad" ? { data: { footprint: mod } } : {} });
    vals["Part Name"] = vals["Part Number"] = "TLV70033"; vals["Empreinte Schématique"] = ""; vals["Empreinte PCB"] = "SOT-23-5.json";
    vm.runInContext('LIB_STATE = { composants: [], filtres: {}, fichiers: { pcb: [] } }; JLC_IMPORT_ETAT.candidatActif = { model: "TLV70033", package: "SOT-23-5" };', sandbox);
    await vm.runInContext("validerEtEnregistrerJlc", sandbox)();
    const fp = ecrits.find(e => e.t === "pcb");
    assert(fp && fp.nom === "SOT-23-5.json" && fp.d.format === "pcbfp-1" && fp.d.pads.length === 5 && !ecrits.some(e => /kicad/i.test(e.nom)),
      "Empreinte KiCad convertie en pcbfp-1 et enregistrée, aucun fichier KiCad");
    assert(vm.runInContext('LIB_STATE.composants[0]["Empreinte PCB"]', sandbox) === "SOT-23-5.json", "Le catalogue pointe vers l'empreinte créée");

    // pas d'empreinte KiCad : générateur IPC-7351B depuis le boîtier
    ecrits.length = 0;
    sandbox.fetch = async () => ({ ok: true, json: async () => ({ data: { _message: "not found" } }) });
    vals["Part Name"] = vals["Part Number"] = "LM358"; vals["Empreinte PCB"] = "SOIC-8.json";
    vm.runInContext('LIB_STATE = { composants: [], filtres: {}, fichiers: { pcb: [] } }; JLC_IMPORT_ETAT.candidatActif = { model: "LM358", package: "SOIC-8_150mil" };', sandbox);
    await vm.runInContext("validerEtEnregistrerJlc", sandbox)();
    assert(ecrits.length === 1 && ecrits[0].nom === "SOIC-8.json" && ecrits[0].d.pads.length === 8, "Sans KiCad : empreinte IPC-7351B générée");

    // empreinte déjà dans la LIB : rien n'est demandé ni écrit
    ecrits.length = 0;
    let appelsReseau = 0;
    sandbox.fetch = async () => { appelsReseau++; return { ok: false }; };
    vals["Part Name"] = vals["Part Number"] = "NE555";
    vm.runInContext('LIB_STATE = { composants: [], filtres: {}, fichiers: { pcb: ["SOIC-8.json"] } };', sandbox);
    await vm.runInContext("validerEtEnregistrerJlc", sandbox)();
    assert(!ecrits.length && !appelsReseau, "Empreinte déjà dans la LIB : reprise telle quelle");
    delete sandbox.COMPOSANTS_LIB;
    delete vals["Empreinte PCB"];
  }
  // un prix reçu en texte (pcbparts) : la liste s'affiche quand même, prix compris
  {
    const corps = { innerHTML: "", querySelectorAll: () => [] };
    sandbox.document.getElementById = id => id === "inpJlcQuery" ? { value: "100nF" } : id === "jlcModalBody" ? corps : null;
    sandbox.esc = t => String(t == null ? "" : t).replace(/[&<>"']/g, "_");
    sandbox.ENTETE_WEB = {};
    sandbox.fetch = async () => ({ ok: true, json: async () => ({ data: { results: [
      { lcsc: "C1", model: "A", price: "0.012", stock: 5 }, { lcsc: "C2", model: "B", price: 0.5 }, { lcsc: "C3", model: "C", price: "<b>" }] } }) });
    await vm.runInContext("lancerRechercheJlc", sandbox)();
    assert(!/Erreur/.test(corps.innerHTML) && /0\.012 \$/.test(corps.innerHTML) && /0\.500 \$/.test(corps.innerHTML) && !/NaN/.test(corps.innerHTML),
      "Prix reçu en texte : les résultats s'affichent, un prix illisible donne « — »");
  }
  console.log("\nRésultat : " + passedTests + "/" + totalTests + " tests réussis avec succès !");
})().catch(e => { console.error(e); process.exit(1); });
