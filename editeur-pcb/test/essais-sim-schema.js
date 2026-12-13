/* =============================================================================
   editeur-pcb/test/essais-sim-schema.js
   Banc d'essai de l'éditeur PCB — liaison schématique → simulations (chute DC
   et simulation EM).
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-sim-schema.js
   (ou node editeur-pcb/test/harness.js sim-schema).
   ============================================================================= */
"use strict";
const {T}=require("./commun.js");

/* =============================================================================
   LIAISON SCHÉMATIQUE → SIMULATIONS (Chute DC & Simulation EM)
   ============================================================================= */

T("liaison schéma : convertisseurs d'unités électriques (V, A, W, Ω, Hz)",()=>{
  if(pcbParseVolt("3.3V")!==3.3||pcbParseVolt("5 V")!==5||pcbParseVolt("1.8V ~ 3.6V")!==1.8)
    throw new Error("échec pcbParseVolt");
  if(Math.abs(pcbParseCourant("50mA")-0.05)>1e-6||
     Math.abs(pcbParseCourant("250µA")-250e-6)>1e-9||
     pcbParseCourant("1.5A")!==1.5)
    throw new Error("échec pcbParseCourant");
  if(Math.abs(pcbParsePuissance("150mW")-0.15)>1e-6||
     Math.abs(pcbParsePuissance("1/4W")-0.25)>1e-6||
     pcbParsePuissance("1W")!==1)
    throw new Error("échec pcbParsePuissance");
  if(simParseResistance("22")!==22||
     simParseResistance("22 Ω")!==22||
     simParseResistance("4R7")!==4.7||
     simParseResistance("10k")!==10000)
    throw new Error("échec simParseResistance");
  if(pcbParseFrequence("72MHz")!==72e6||
     pcbParseFrequence("1 GHz")!==1e9||
     pcbParseFrequence("100 kHz")!==100e3)
    throw new Error("échec pcbParseFrequence");
});

T("liaison schéma : extraction des composants et spécifications",()=>{
  const mockSch={
    format:"schemedit-2",
    pages:[{
      name:"Alimentation & MCU",
      comps:[
        {
          id:1, type:"regulator", ref:"U2", value:"AMS1117-3.3", pkg:"SOT-223",
          mpn:"AMS1117-3.3", manufacturer:"Advanced Monolithic Systems",
          specs:{"Voltage - Output (Min/Fixed)":"3.3V", "Current - Output":"1A"},
          pinNames:{"1":"GND","2":"VOUT","3":"VIN"}
        },
        {
          id:2, type:"ic", ref:"U1", value:"STM32F103C8T6", pkg:"LQFP-48",
          mpn:"STM32F103C8T6", manufacturer:"STMicroelectronics",
          specs:{"Voltage-Supply":"3.3V", "Operating Current":"50mA", "Frequency":"72MHz"},
          pinNames:{"1":"VBAT","8":"VSS","9":"VDD","10":"PA0"}
        },
        {
          id:3, type:"resistor", ref:"R1", value:"22", pkg:"0805",
          mpn:"RC0805FR-0722RL", manufacturer:"Yageo",
          specs:{"Resistance":"22 Ω", "Tolerance":"±1%"}
        },
        {
          id:4, type:"resistor", ref:"R2", value:"100", pkg:"0805",
          mpn:"RC0805FR-07100RL", manufacturer:"Yageo",
          specs:{"Resistance":"100 Ω", "Tolerance":"±1%"}
        }
      ]
    }]
  };
  pcbDefinirSchema(mockSch);
  const comps=pcbComposantsSchema();
  if(comps.size!==4)throw new Error("composants incomplets : "+comps.size);
  const u2=comps.get("U2");
  if(!u2||u2.mpn!=="AMS1117-3.3")throw new Error("U2 non trouvé");
  const spU2=pcbSpecsComposant(u2);
  if(!spU2.estSource||spU2.voltOut!==3.3||spU2.courantSortie!==1.0)
    throw new Error("spécifications U2 invalides : "+JSON.stringify(spU2));
  const u1=comps.get("U1");
  const spU1=pcbSpecsComposant(u1);
  if(!spU1.estCharge||Math.abs(spU1.courant-0.05)>1e-6||spU1.frequence!==72e6)
    throw new Error("spécifications U1 invalides : "+JSON.stringify(spU1));
});

T("simulation Chute DC : importation automatique des sources et charges du schéma",async ()=>{
  // Mise en place de la carte PCB avec empreintes
  S.fps=[];
  S.tracks=[];
  S.vias=[];
  S.zones=[];
  
  // Empreinte U2 (Régulateur)
  const fpU2=mkFp("U2","AMS1117-3.3","SOT-223",3);
  fpU2.x=10; fpU2.y=10;
  fpU2.nets={2:"+3.3V"}; // pin 2 = VOUT
  S.fps.push(fpU2);
  
  // Empreinte U1 (MCU)
  const fpU1=mkFp("U1","STM32F103C8T6","LQFP-48",10);
  fpU1.x=40; fpU1.y=10;
  fpU1.nets={9:"+3.3V"}; // pin 9 = VDD
  S.fps.push(fpU1);

  // Piste reliant U2 à U1 sur +3.3V
  S.tracks.push({x1:10,y1:10,x2:40,y2:10,w:0.5,l:0,net:"+3.3V"});
  
  // Import automatique
  const res=SIM_PCB.dcImporterSchema("+3.3V");
  if(!res.ok)throw new Error("dcImporterSchema a échoué : "+res.erreur);
  if(res.nSources!==1)throw new Error("nombre de sources attendu: 1, obtenu: "+res.nSources);
  if(res.nCharges!==1)throw new Error("nombre de charges attendu: 1, obtenu: "+res.nCharges);

  const bornes=SIM_DCB.bornes;
  if(bornes.length!==2)throw new Error("bornes créées: "+bornes.length);
  const src=bornes.find(b=>b.role==="source");
  const chg=bornes.find(b=>b.role==="charge");
  if(!src||src.valeur!==3.3||src.unite!=="V")
    throw new Error("source invalide : "+JSON.stringify(src));
  if(!chg||Math.abs(chg.valeur-0.05)>1e-6||chg.unite!=="mA")
    throw new Error("charge invalide : "+JSON.stringify(chg));
  if(chg.nom.indexOf("U1.9")<0)
    throw new Error("nom de charge attendu U1.9 : "+chg.nom);
});

T("simulation Chute DC : reconnaissance des clés directes du catalogue CSV (current Rating, Voltage Rating)",()=>{
  const c = {
    ref: "U3",
    type: "ic",
    value: "SENSOR_XYZ",
    specs: {
      "Voltage Rating": "3.3V",
      "current Rating": "120mA"
    }
  };
  const sp = pcbSpecsComposant(c);
  if(!sp) throw new Error("sp null");
  if(Math.abs(sp.courant - 0.12) > 1e-6) throw new Error("courant attendu: 0.12A, obtenu: "+sp.courant);
  if(Math.abs(sp.tension - 3.3) > 1e-6) throw new Error("tension attendue: 3.3V, obtenu: "+sp.tension);
  if(sp.provenance !== "catalogue") throw new Error("provenance catalogue attendue, obtenu: "+sp.provenance);
});

T("simulation Chute DC : repli automatique direct sur catalogue window.CSV_LIB",()=>{
  window.CSV_LIB = [
    {
      "Part Name": "IC_TEST_CAT",
      "Voltage Rating": "1.8V",
      "current Rating": "80mA",
      "Reference designator Prefix": "U"
    }
  ];
  const c = {
    ref: "U_CAT",
    type: "ic",
    value: "IC_TEST_CAT",
    specs: {} // specs vides dans le schéma
  };
  const sp = pcbSpecsComposant(c);
  if(!sp) throw new Error("sp null");
  if(Math.abs(sp.courant - 0.08) > 1e-6) throw new Error("courant attendu 80mA (0.08A), obtenu: "+sp.courant);
  if(Math.abs(sp.voltIn - 1.8) > 1e-6) throw new Error("voltIn attendu 1.8V, obtenu: "+sp.voltIn);
  if(sp.provenance !== "catalogue") throw new Error("provenance catalogue attendue, obtenu: "+sp.provenance);
});

T("simulation Chute DC : source multi-broches (ex: connecteur J1 avec 2 broches sur rail +5V)",()=>{
  S.fps = [];
  S.tracks = [];
  S.vias = [];
  S.zones = [];

  const schDoc = {
    pages: [{
      comps: [
        {
          ref: "J1",
          type: "conn",
          value: "CONN_2P",
          specs: { "Output Voltage": "5.0V", "Max Current": "2A" },
          pinNames: { "1": "VBUS", "2": "VBUS" }
        },
        {
          ref: "U_LOAD",
          type: "ic",
          value: "TEST_LOAD",
          specs: { "Supply Current": "100mA" },
          pinNames: { "1": "VIN" }
        }
      ]
    }]
  };
  pcbDefinirSchema(schDoc);

  // Connecteur J1 avec 2 broches sur +5V
  const fpJ1 = mkFp("J1", "CONN_2P", "HEADER-2", 2);
  fpJ1.x = 10; fpJ1.y = 10;
  fpJ1.nets = { 1: "+5V", 2: "+5V" };
  S.fps.push(fpJ1);

  // Charge U_LOAD avec 1 broche sur +5V
  const fpL = mkFp("U_LOAD", "TEST_LOAD", "SOIC-8", 8);
  fpL.x = 30; fpL.y = 10;
  fpL.nets = { 1: "+5V" };
  S.fps.push(fpL);

  const res = SIM_PCB.dcImporterSchema("+5V");
  if(!res.ok) throw new Error("dcImporterSchema a échoué : "+res.erreur);
  if(res.nSources !== 2) throw new Error("2 sources attendues pour J1 multi-broches, obtenu: "+res.nSources);
  if(res.nCharges !== 1) throw new Error("1 charge attendue, obtenu: "+res.nCharges);

  const srcBornes = SIM_DCB.bornes.filter(b => b.role === "source");
  if(srcBornes.length !== 2) throw new Error("2 bornes sources attendues, obtenu: "+srcBornes.length);
  if(srcBornes[0].valeur !== 5 || srcBornes[1].valeur !== 5)
    throw new Error("toutes les broches sources doivent avoir la tension 5V");
  if(srcBornes[0].nom.indexOf("[1/2]") < 0 || srcBornes[1].nom.indexOf("[2/2]") < 0)
    throw new Error("nommage multi-broches source attendu ([1/2] et [2/2]) : "+srcBornes.map(b=>b.nom).join(", "));
});

T("simulation Chute DC : charge multi-broches et division équitable du courant (ex: MCU avec 4 broches VDD)",()=>{
  S.fps = [];
  S.tracks = [];
  S.vias = [];
  S.zones = [];

  const schDoc = {
    pages: [{
      comps: [
        {
          ref: "VR1",
          type: "regulator",
          value: "REG_3V3",
          specs: { "Output Voltage": "3.3V" },
          pinNames: { "2": "VOUT" }
        },
        {
          ref: "MCU1",
          type: "ic",
          value: "MCU_4VDD",
          specs: { "Supply Current": "120mA" },
          pinNames: { "1": "VDD1", "2": "VDD2", "3": "VDD3", "4": "VDD4" }
        }
      ]
    }]
  };
  pcbDefinirSchema(schDoc);

  const fpVR = mkFp("VR1", "REG_3V3", "SOT-223", 3);
  fpVR.x = 10; fpVR.y = 10;
  fpVR.nets = { 2: "+3.3V" };
  S.fps.push(fpVR);

  // MCU avec 4 pastilles reliées au même rail +3.3V
  const fpMcu = mkFp("MCU1", "MCU_4VDD", "LQFP-48", 48);
  fpMcu.x = 50; fpMcu.y = 10;
  fpMcu.nets = { 1: "+3.3V", 2: "+3.3V", 3: "+3.3V", 4: "+3.3V" };
  S.fps.push(fpMcu);

  const res = SIM_PCB.dcImporterSchema("+3.3V");
  if(!res.ok) throw new Error("dcImporterSchema a échoué : "+res.erreur);
  if(res.nCharges !== 4) throw new Error("4 charges attendues pour les 4 VDD, obtenu: "+res.nCharges);

  const charges = SIM_DCB.bornes.filter(b => b.role === "charge");
  if(charges.length !== 4) throw new Error("4 bornes de charges attendues");
  // 120 mA divisé par 4 broches = 30 mA (0.03 A) par broche
  for(const c of charges){
    if(Math.abs(c.valeur - 0.03) > 1e-6)
      throw new Error("courant par broche attendu: 0.03 A (30mA), obtenu: "+c.valeur);
    if(c.nbBroches !== 4)
      throw new Error("nbBroches attendu: 4, obtenu: "+c.nbBroches);
  }
  if(charges[0].nom.indexOf("[1/4]") < 0 || charges[3].nom.indexOf("[4/4]") < 0)
    throw new Error("nommage multi-broches charge attendu ([1/4]..[4/4]) : "+charges.map(b=>b.nom).join(", "));
});

T("simulation Chute DC : préservation des personnalisations manuelles lors d'un ré-import",()=>{
  // A partir de l'état précédent : l'utilisateur modifie la borne 0 du MCU à 60 mA
  const charges = SIM_DCB.bornes.filter(b => b.role === "charge");
  const idx = SIM_DCB.bornes.indexOf(charges[0]);
  SIM_PCB.dcValeur(idx, 0.06); // 60 mA manuels

  if(SIM_DCB.bornes[idx].valeur !== 0.06 || SIM_DCB.bornes[idx].provenance !== "manuel")
    throw new Error("la borne modifiée doit porter la valeur 0.06 et provenance manuel");

  // L'utilisateur relance un import du schéma sur le même rail
  const res = SIM_PCB.dcImporterSchema("+3.3V");
  if(!res.ok) throw new Error("ré-import échoué");

  // La borne personnalisée manuellement doit être conservée à 0.06 A
  const chgPerso = SIM_DCB.bornes.find(b => b.role === "charge" && Math.abs(b.x - charges[0].x) < 1e-6 && Math.abs(b.y - charges[0].y) < 1e-6);
  if(!chgPerso) throw new Error("borne personnalisée introuvable");
  if(Math.abs(chgPerso.valeur - 0.06) > 1e-6)
    throw new Error("la valeur manuelle a été écrasée lors du ré-import ! Valeur actuelle: "+chgPerso.valeur);
  if(chgPerso.provenance !== "manuel")
    throw new Error("la provenance manuelle doit être conservée");
});

T("simulation Chute DC : cascade — ferrite en série, entrée de régulateur, retour par la masse",()=>{
  S.fps=[]; S.tracks=[]; S.vias=[]; S.zones=[];
  pcbDefinirSchema({pages:[{comps:[
    {ref:"J1", type:"conn", value:"CONN_2P", specs:{"Output Voltage":"5V"}, pinNames:{"1":"VBUS","2":"GND"}},
    {ref:"U3", type:"regulator", value:"REG_3V3", specs:{"Output Voltage":"3.3V"},
     pinNames:{"1":"VIN","2":"VOUT","3":"GND"}},
    {ref:"FB1", type:"inductor", value:"BLM18", specs:{"DC Resistance":"0.1"}},
    {ref:"U1", type:"ic", value:"CHARGE", specs:{"Supply Current":"200mA"}, pinNames:{"1":"VDD","2":"GND"}}
  ]}]});
  const pose=(ref,val,pkg,n,x,nets)=>{const f=mkFp(ref,val,pkg,n);f.x=x;f.y=10;f.nets=nets;S.fps.push(f);};
  pose("J1","CONN_2P","HEADER-2",2,0,{1:"+5V",2:"GND"});
  pose("U3","REG_3V3","SOT-223",3,20,{1:"+5V",2:"+3V3",3:"GND"});
  pose("FB1","BLM18","0603",2,40,{1:"+3V3",2:"+3V3_A"});
  pose("U1","CHARGE","SOIC-8",2,60,{1:"+3V3_A",2:"GND"});
  SIM_DCB.masse=false;

  // l'entrée du régulateur n'est plus une source sur le +5V
  if(pcbNetComposants("+5V").sources.some(s=>s.fp.ref==="U3"))
    throw new Error("U3.VIN pris pour une source du +5V");

  // le +3V3 se prolonge par FB1 jusqu'au +3V3_A
  let r=SIM_PCB.dcImporterSchema("+3V3");
  if(!r.ok||r.nets.join()!=="+3V3,+3V3_A"||r.liaisons!==1)
    throw new Error("groupe du +3V3 : "+JSON.stringify(r));
  let p=SIM_PCB.cuivreDC();
  if(p.erreur)throw new Error(p.erreur+" "+(p.conseil||""));
  if(p.liaisons.length!==1||p.liaisons[0].resistance!==0.1||p.liaisons[0].b.net!=="+3V3_A")
    throw new Error("liaison FB1 : "+JSON.stringify(p.liaisons));

  // avec la masse : U1 rend 200 mA par sa broche GND, la masse de U3 est à 0 V
  SIM_DCB.masse=true;
  p=SIM_PCB.cuivreDC();
  SIM_DCB.masse=false;
  if(p.erreur)throw new Error(p.erreur);
  const retour=p.sources.find(s=>s.net==="GND");
  if(!retour||Math.abs(retour.courant-0.2)>1e-9||retour.composant!=="U1")
    throw new Error("retour de U1 : "+JSON.stringify(p.sources));
  if(!p.references.some(x=>x.net==="GND"&&x.tension===0&&x.composant==="U3"))
    throw new Error("masse de U3 à 0 V : "+JSON.stringify(p.references));

  // le +5V voit l'entrée de U3 : 3,3 V × 0,2 A / (0,85 × 5 V)
  r=SIM_PCB.dcImporterSchema("+5V");
  const e=SIM_DCB.bornes.find(b=>b.role==="charge"&&b.compRef==="U3");
  if(!e||Math.abs(e.valeur-3.3*0.2/(0.85*5))>1e-6||e.provenance!=="cascade")
    throw new Error("entrée de U3 : "+JSON.stringify(e));

  // tous les rails : deux groupes, l'aval de FB1 ne repart pas seul
  const rails=SIM_PCB.dcRails();
  if(rails.map(x=>x.nets.join("+")).join(" | ")!=="+3V3++3V3_A | +5V")
    throw new Error("rails : "+JSON.stringify(rails));
  // et les bornes de l'utilisateur reviennent après le balayage
  const avant=SIM_PCB.dcEtat();
  SIM_PCB.dcImporterSchema("+3V3");
  SIM_PCB.dcRestaurer(avant);
  if(SIM_DCB.bornes.length!==avant.bornes.length||!SIM_DCB.bornes.some(b=>b.compRef==="U3"&&b.role==="charge"))
    throw new Error("bornes non rendues");
  SIM.dcRails={total:2, encours:null, lignes:[
    {net:"+3V3", nets:["+3V3","+3V3_A"], courant:0.2, classe:"dehors",
     mesures:{pire:{repere:"U1.1", chute:0.2}, pct:6, dt:1, viasKO:[], densKO:[]}},
    {net:"+5V", nets:["+5V"], erreur:"Le net +5V ne porte aucun cuivre."}]};
  const h=simTableauRails();
  SIM.dcRails=null;
  if(!/\+3V3 → \+3V3_A/.test(h)||!/non calculé/.test(h)||!/z0ko/.test(h))
    throw new Error("tableau des rails : "+h.replace(/<[^>]*>/g," "));
});

T("chute DC : ce que voit un composant, rail moins masse, et la pire charge",()=>{
  const res={bornes:[
    {role:"tension", net:"+3V3", consigne:3.3, tension:3.3, chute:0, composant:"U3", repere:"U3.2"},
    {role:"tension", net:"GND", consigne:0, tension:0, chute:0, composant:"U3", repere:"U3.3 (masse)"},
    {role:"courant", net:"+3V3", consigne:-0.2, tension:3.25, chute:0.05, composant:"U1", repere:"U1.1"},
    {role:"courant", net:"GND", consigne:0.2, tension:0.02, chute:-0.02, composant:"U1", repere:"U1.2 (masse)"}],
    pire_par_net:{}, vias:[]};
  const c=simDCParComposant(res);
  if(c.length!==1||Math.abs(c[0].vu-3.23)>1e-9||Math.abs(c[0].perdu-0.07)>1e-9)
    throw new Error("U1 : "+JSON.stringify(c));
  const m=simDCMesures(res);
  if(Math.abs(m.pire.chute-0.07)>1e-9)throw new Error("pire : "+JSON.stringify(m.pire));
  if(!/Composant/.test(simTableauBornes(res)))throw new Error("pas de tableau par composant");
});


T("simulation EM - Impédance : détection résistance adaptation série et calcul réflexion",()=>{
  // Empreinte R1 (22 ohms) sur la liaison
  const fpR1=mkFp("R1","22","0805",2);
  fpR1.nets={1:"SPI_SCK", 2:"SPI_SCK_IN"};
  S.fps.push(fpR1);

  const info=SIM_PCB.schemaInfosNet("SPI_SCK");
  if(!info||info.rTerm!==22||info.rTermRef!=="R1")
    throw new Error("R_term attendu: 22 Ω (R1), obtenu: "+JSON.stringify(info));

  const mockRes={net:"SPI_SCK", ligne:{z0_moyen:50, retard:150e-12}};
  const cardHtml=simFicheSchemaAdaptation(mockRes);
  if(cardHtml.indexOf("22,0 Ω")<0&&cardHtml.indexOf("22 Ω")<0)
    throw new Error("résistance absente de la carte adaptation : "+cardHtml);
  if(cardHtml.indexOf("R<sub>s</sub> ≈ 42")<0&&cardHtml.indexOf("Rs ≈ 42")<0&&cardHtml.indexOf("42")<0)
    throw new Error("Rs 42 ohm absent : "+cardHtml);
});

T("simulation EM - Z Différentielle : détection terminaison différentielle (R_term)",()=>{
  // Empreinte R2 connectée entre USB_D+ et USB_D-
  const fpR2=mkFp("R2","100","0805",2);
  fpR2.nets={1:"USB_D+", 2:"USB_D-"};
  S.fps.push(fpR2);

  const diffInfo=SIM_PCB.schemaInfosDiff("USB_D+","USB_D-");
  if(!diffInfo||diffInfo.rTerm!==100||diffInfo.ref!=="R2")
    throw new Error("terminaison diff attendue: 100 Ω (R2), obtenu: "+JSON.stringify(diffInfo));
});

T("netlist & conflits : détection et nettoyage automatique des pistes de cuivre en conflit",()=>{
  S.fps=[]; S.tracks=[]; S.vias=[]; S.zones=[];
  // 1. Mise en place initiale avec une netlist
  const nl1 = `=== Composants ===
    U1      AMS1117       SOT-223
=== Feuille 1 ===
NET "+3.3V"
    U1.2
NET "GND"
    U1.1
`;
  applyNetlist(nl1, false);
  const u1 = S.fps.find(f => f.ref === "U1");
  if (!u1 || u1.nets[2] !== "+3.3V" || u1.nets[1] !== "GND")
    throw new Error("empreinte U1 mal initialisée");

  // Router une piste connectée à la pastille 2 (alors sur +3.3V)
  const p2 = padsWorld(u1).find(q => q.n === 2);
  S.tracks.push({ x1: p2.x, y1: p2.y, x2: p2.x + 10, y2: p2.y, w: 0.5, l: 0, net: "+3.3V" });
  if (S.tracks.length !== 1) throw new Error("piste non ajoutée");

  // 2. Netlist modifiée (inversion pin 1 et pin 2 : U1.2 devient GND)
  const nl2 = `=== Composants ===
    U1      AMS1117       SOT-223
=== Feuille 1 ===
NET "+3.3V"
    U1.1
NET "GND"
    U1.2
`;
  const res = applyNetlist(nl2, false);
  if (!res.conflicts || res.conflicts.length !== 1)
    throw new Error("conflit attendu: 1, obtenu: " + (res.conflicts ? res.conflicts.length : 0));
  const conf = res.conflicts[0];
  if (conf.ref !== "U1" || conf.pin !== 2 || conf.oldNet !== "+3.3V" || conf.newNet !== "GND")
    throw new Error("détail du conflit invalide: " + JSON.stringify(conf));
  if (conf.tracks.length !== 1)
    throw new Error("piste en conflit non répertoriée");

  // 3. Nettoyage assisté des pistes en conflit
  const deleted = pcbNettoyerPistesConflits(res.conflicts);
  if (deleted !== 1 || S.tracks.length !== 0)
    throw new Error("la piste en conflit n'a pas été supprimée");
});

if(require.main===module)require("./commun.js").fin();
