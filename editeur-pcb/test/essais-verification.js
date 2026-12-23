/* =============================================================================
   editeur-pcb/test/essais-verification.js
   Banc d'essai de l'éditeur PCB — vérification de la carte (famille « Audit de
   la carte »).
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-verification.js
   (ou node editeur-pcb/test/harness.js verification).
   ============================================================================= */
"use strict";
const {T,TA,carteVide}=require("./commun.js");

/* ==========================================================================
   Vérification de la carte (famille « Audit de la carte ») : ce que l'éditeur envoie, et
   le rapport qu'il en lit. Les règles elles-mêmes sont éprouvées côté serveur
   (rust/analyse_carte/tests/banc).
   ========================================================================== */
function carteVerif(){
  carteVide();
  const fp=mkFp("J1","","",2);
  fp.x=10;fp.y=20;fp.nets={1:"CLK",2:"$BN1"};
  S.fps.push(fp);
  const q=padsWorld(fp)[0];
  S.tracks.push({l:0,net:"CLK",w:0.2,x1:q.x,y1:q.y,x2:30,y2:q.y});
  S.tracks.push({l:0,net:"",w:0.2,x1:0,y1:0,x2:1,y2:0});
  S.vias.push({id:S.nextId++,x:40,y:20,a:0,b:S.cu-1,d:0.6,drill:0.3,net:"CLK"});
  touch();
  return {fp,q};
}
T("Vérification de la carte : l'éditeur envoie toute la carte, pastilles placées",()=>{
  const {fp,q}=carteVerif();
  const r=SIM_PCB.carteEntiere();
  if(!r.doc||r.doc.unite_mm!==1)throw new Error("document en millimètres attendu");
  if(r.doc.pistes.length!==2)throw new Error("2 pistes attendues, "+r.doc.pistes.length);
  const clk=r.doc.pistes.find(p=>p.n==="CLK");
  if(!clk||clk.c!==cuLabel(0,S.cu)||clk.p.join()!==[q.x,q.y,30,q.y].join())
    throw new Error("piste CLK mal décrite : "+JSON.stringify(clk));
  if(!r.doc.pistes.some(p=>p.n===""))throw new Error("le cuivre sans net doit partir, nommé vide");
  const pads=r.doc.pastilles.filter(p=>p.x===q.x&&p.y===q.y);
  const couches=padLayers(fp,q).map(l=>cuLabel(l,S.cu)).join();
  if(pads.map(p=>p.c).join()!==couches||pads.some(p=>p.r!==Math.min(q.w,q.h)/2))
    throw new Error("la pastille part placée, sur ses couches : "+JSON.stringify(pads));
  const via=r.doc.pastilles.filter(p=>p.x===40&&p.y===20);
  if(via.length!==S.cu||via.some(p=>p.r!==0.3))
    throw new Error("un via couvre chaque couche de sa portée : "+JSON.stringify(via));
  /* CLK est routé sans classe : lent par défaut. $BN1 n'a pas de piste, le
     cuivre sans net n'est pas un net. */
  if(r.parDefaut.join()!=="CLK")throw new Error("par défaut : "+r.parDefaut.join());
  /* Ce que les règles électriques lisent : l'empilage, la nature de chaque
     net, la masse de référence. CLK sans classe est lent ; un nom de masse
     est une masse. */
  if(!r.doc.stackup||r.doc.stackup.layers.filter(c=>c.type==="copper").length!==S.cu)
    throw new Error("l'empilage part avec la carte");
  if(r.doc.natures.CLK!=="Lent"||!Array.isArray(r.doc.reference_nets)||!Array.isArray(r.doc.vias))
    throw new Error("natures / masse / vias : "+JSON.stringify(r.doc.natures));
  S.netClass.CLK="Horloge";
  if(SIM_PCB.carteEntiere().parDefaut.length)
    throw new Error("un net rattaché à une classe n'est plus « par défaut »");
  delete S.netClass.CLK;
  carteVide();
  if(!SIM_PCB.carteEntiere().erreur)throw new Error("une carte sans piste doit le dire");
});

T("Vérification de la carte : un via qui plonge part avec son net, une masse non",()=>{
  /* CLK passe de Top à Bottom par un via : sa fiche part, nommée. Le même via
     sous GND ne part pas — une masse ne se juge pas comme un signal. */
  for(const net of ["CLK","GND"]){
    carteVide();
    S.tracks.push({l:0,net,w:0.2,x1:0,y1:20,x2:40,y2:20});
    S.tracks.push({l:S.cu-1,net,w:0.2,x1:40,y1:20,x2:60,y2:20});
    S.vias.push({id:S.nextId++,x:40,y:20,a:0,b:S.cu-1,d:0.6,drill:0.3,net});
    touch();
    const v=SIM_PCB.carteEntiere().doc.vias;
    if(net==="CLK"&&!(v.length===1&&v[0].net==="CLK"&&v[0].layer_from!==v[0].layer_to))
      throw new Error("la fiche du via de CLK : "+JSON.stringify(v));
    if(net==="GND"&&v.length)throw new Error("un via de masse ne se juge pas en signal");
  }
  carteVide();
});

T("Vérification de la carte : un front qui ne tient pas à sa fréquence est signalé",()=>{
  const r=JSON.parse(JSON.stringify(SIM_CARTE.reglages));
  if(simCarteFrontsAvert(r).length)throw new Error("les défauts ne doivent rien signaler");
  r.tr.Analogique=1e-6;                       // 1 µs à 1 MHz : plus que T/2
  r.tr.RF=1e-13;                              // 0,1 ps : faute d'unité
  const L=simCarteFrontsAvert(r);
  if(L.length!==2||!/^RF/.test(L[0])||!/^Analogique/.test(L[1]))
    throw new Error("attendu RF puis Analogique : "+L.join(" | "));
  r.porteuse=868e6;
  if(simCarteFrontsAvert(r).length!==1)throw new Error("avec une porteuse, le front RF ne compte plus");
});
T("Vérification de la carte : hors projet, une carte porte le nom de son fichier",()=>{
  /* Sans projet, deux cartes s'appelaient « carte » et partageaient leurs
     réglages d'audit. L'exemple ouvert donne son titre ; « Nouveau » rend
     « carte ». */
  const garde=serialize();
  try{
    exCharger(1);
    if(SIM_PCB.carte()!==EXEMPLES[1].titre)throw new Error("exemple 2 : "+SIM_PCB.carte());
    exCharger(0);
    if(SIM_PCB.carte()!==EXEMPLES[0].titre)throw new Error("exemple 1 : "+SIM_PCB.carte());
    newDoc();
    if(SIM_PCB.carte()!=="carte")throw new Error("carte vide : "+SIM_PCB.carte());
  }finally{
    loadDoc(JSON.parse(garde));
  }
});

T("Vérification de la carte : chaque carte garde ses réglages",()=>{
  /* Une carte LoRa réglée à 868 MHz ; la carte NFC ouverte ensuite repart
     des défauts ; revenir à la première rend ses 868 MHz et ses courants. */
  const carte=SIM_PCB.carte, garde=JSON.stringify(SIM_CARTE.reglages), r=SIM_CARTE.reglages;
  let nom="LORA.pcb";
  SIM_PCB.carte=()=>nom;
  try{
    simCarteReglagesCharger();
    r.porteuse=868e6; r.courants="VCC=0,5 A"; r.cadences.Horloge=1e8;
    simCarteReglagesGarder();
    SIM_CARTE.res={constats:[]};
    nom="NFC.pcb"; simCarteReglagesCharger();
    if(SIM_CARTE.res!==null)throw new Error("le rapport de la carte LoRa survit sur la NFC");
    if(SIM_CARTE.reglages!==r)throw new Error("l'objet des réglages doit rester le même");
    if(r.porteuse!==0||r.courants!==""||r.cadences.Horloge!==5e7)
      throw new Error("la carte NFC hérite de la LoRa : "+JSON.stringify(r));
    nom="LORA.pcb"; simCarteReglagesCharger();
    if(r.porteuse!==868e6||r.courants!=="VCC=0,5 A"||r.cadences.Horloge!==1e8||r.cadences.Lent!==1e7)
      throw new Error("la carte LoRa a perdu ses réglages : "+JSON.stringify(r));
  }finally{
    SIM_PCB.carte=carte;
    for(const n of ["LORA.pcb","NFC.pcb"])localStorage.removeItem("cao.carte.reglages.v1."+n);
    SIM_CARTE.carteReglee=undefined; SIM_CARTE.res=null;
    Object.assign(r,JSON.parse(garde));
  }
});

T("Vérification de la carte : les réglages partent en unités du serveur",()=>{
  const d=simCarteReglagesDoc();
  /* une cadence par classe, plus de fréquences communes ; la diaphonie au
     niveau 2 : un front global et deux seuils, en secondes et en fractions */
  if("frequences" in d||"fmax" in d||"budget" in d||d.z0!==50||
     d.zdiff!==100||Math.abs(d.tr.Lent-1e-8)>1e-20||d.cadences.Lent!==1e7||
     d.cadences.Horloge!==5e7||d.cadences.RF!==1e9||d.porteuse_rf!==0||
     Math.abs(d.xt_tr-1e-9)>1e-21||Math.abs(d.xt_orange-0.03)>1e-12||
     Math.abs(d.xt_rouge-0.07)>1e-12)
    throw new Error("réglages : "+JSON.stringify(d));
  for(const k in d.tr)
    if(0.1/d.cadences[k]<d.tr[k]*(1-1e-9))
      throw new Error(k+" : la cadence écrase le front par défaut");
});

T("Vérification de la carte : une ligne par classe d'interface, sa Z_diff, ses réglages mémorisés",()=>{
  const r=SIM_CARTE.reglages, garde=JSON.stringify(r), carte=SIM_PCB.carte;
  const unites=JSON.stringify(SIM_CARTE.unites);
  SIM_PCB.carte=()=>"USB.pcb";
  try{
    for(const k in CLASSES_INTERFACE){
      const i=CLASSES_INTERFACE[k];
      if(r.tr[k]!==i.tr||r.cadences[k]!==i.cadence||r.z0c[k]!==0||r.zdc[k]!==i.zdiff)
        throw new Error(k+" : "+JSON.stringify([r.tr[k],r.cadences[k],r.z0c[k],r.zdc[k]]));
    }
    // une ligne par interface, avec un champ Z_diff ; « — » pour les classes d'origine
    const h=simCorpsCarte();
    for(const id of ["simCarteTrUSB_HS","simCarteCadETH_100","simCarteZ0cRS-485","simCarteZdcCAN"])
      if(h.indexOf('id="'+id+'"')<0)throw new Error("champ "+id+" absent du panneau");
    if(h.indexOf('id="simCarteZdcRapide"')>=0)throw new Error("Z_diff de classe pour Rapide");
    if(h.indexOf("Ethernet 100BASE-TX")<0)throw new Error("nom long de l'interface absent");
    // rien de changé : ni Z₀ ni Z_diff d'interface ne partent, le serveur a la norme
    let d=simCarteReglagesDoc();
    if("z0_classes" in d||"zdiff_classes" in d)throw new Error("envoyés vides : "+JSON.stringify(d));
    r.zdc["ETH 100"]=95; r.z0c["USB HS"]=45;
    d=simCarteReglagesDoc();
    if(JSON.stringify(d.zdiff_classes)!=='{"ETH 100":95}'||d.z0_classes["USB HS"]!==45)
      throw new Error("saisis : "+JSON.stringify(d));
    if(d.tr["USB HS"]!==5e-10||d.cadences["CAN"]!==5e5)throw new Error("fronts : "+JSON.stringify(d.tr));
    // des réglages mémorisés AVANT les interfaces se complètent, sans rien perdre
    localStorage.setItem("cao.carte.reglages.v1.USB.pcb",
      JSON.stringify({reglages:{tr:{Lent:2e-8},z0c:{Rapide:90}},unites:{tr:{Lent:"ns"}}}));
    SIM_CARTE.carteReglee=undefined; simCarteReglagesCharger();
    if(r.tr.Lent!==2e-8||r.z0c.Rapide!==90||r.tr["USB HS"]!==5e-10||r.zdc["ETH 100"]!==100||
       SIM_CARTE.unites.tr["USB HS"]!=="ps")
      throw new Error("complétés : "+JSON.stringify(r)+" "+JSON.stringify(SIM_CARTE.unites.tr));
  }finally{
    SIM_PCB.carte=carte;
    localStorage.removeItem("cao.carte.reglages.v1.USB.pcb");
    SIM_CARTE.carteReglee=undefined;
    Object.assign(r,JSON.parse(garde));
    Object.assign(SIM_CARTE.unites,JSON.parse(unites));
  }
});
T("Vérification de la carte : Z₀ par classe, porteuses par net, courants par rail",()=>{
  const r=SIM_CARTE.reglages, garde=JSON.stringify(r), bornes=SIM_DCB.bornes;
  try{
    // vides, rien ne part : le document d'avant
    let d=simCarteReglagesDoc();
    if("z0_classes" in d||"porteuses" in d)throw new Error("champs vides envoyés : "+JSON.stringify(d));
    r.z0c.Rapide=90; r.porteuses="NFC_ANT=13,56 MHz ; LORA = 868 ; X=abc ; 2G4=2.4GHz";
    d=simCarteReglagesDoc();
    if(JSON.stringify(d.z0_classes)!=='{"Rapide":90}'||Math.abs(d.porteuses.NFC_ANT-13.56e6)>1||
       d.porteuses.LORA!==868e6||d.porteuses["2G4"]!==2.4e9||"X" in d.porteuses)
      throw new Error("lus : "+JSON.stringify(d));
    r.courants="VCC=0,5 ; 3V3=250 mA";
    const c=simCarteCourants();
    if(c.VCC!==0.5||Math.abs(c["3V3"]-0.25)>1e-12)throw new Error("courants : "+JSON.stringify(c));
    // REPRIS DE CHUTE DC : les charges d'un rail s'additionnent, une source
    // ne compte pas, un rail saisi et absent de l'onglet reste
    SIM_DCB.bornes=[{role:"charge",net:"3V3",valeur:0.1},{role:"charge",net:"3V3",valeur:0.2},
                    {role:"source",net:"3V3",valeur:3.3}];
    const pcb=SIM_PCB.dcBornes;
    SIM_PCB.dcBornes=()=>SIM_DCB.bornes;
    try{ if(simCarteCourantsDC()!==1)throw new Error("un rail repris"); }
    finally{ SIM_PCB.dcBornes=pcb; }
    const c2=simCarteCourants();
    if(c2.VCC!==0.5||Math.abs(c2["3V3"]-0.3)>1e-12)throw new Error("repris : "+r.courants);
    // l'en-tête du rapport les dit
    const L=simCarteMeta({pistes:1,tolerance_deg:1,bilan:{courant:{rails:2,courants_donnes:2}},
      reglages:{cadences:{Horloge:5e7},z0:50,budget:0.05,z0_classes:{Rapide:90},porteuses:{NFC:13.56e6}}}).join(" | ");
    if(!/cadence par classe : Horloge 50 MHz/.test(L)||
       !/Z₀ par classe : Rapide 90 Ω/.test(L)||!/porteuses par net : NFC 13,56 MHz/.test(L)||
       !/courant donné pour 2 rail/.test(L))throw new Error("en-tête : "+L);
  }finally{
    Object.assign(r,JSON.parse(garde)); SIM_DCB.bornes=bornes;
  }
});

T("Vérification de la carte : un arc part dans le sens que le serveur lit",()=>{
  /* La tangente que rust/analyse_carte prend au départ d'un arc, avec
     le même `h`. Un congé posé bout à bout avec la piste qui le précède doit
     la prolonger : sinon chaque arc de la carte sortirait en angle droit. */
  const tangente=a=>{
    const sens=a.h?-1:1, rx=a.s[0]-a.m[0], ry=a.s[1]-a.m[1];
    return [-sens*ry, sens*rx];
  };
  for(const ca of [Math.PI/2,-Math.PI/2]){
    carteVide();
    S.tracks.push({l:0,net:"A",w:0.2,x1:0,y1:0,x2:10,y2:0});
    S.tracks.push({l:0,net:"A",w:0.2,x1:10,y1:0,x2:15,y2:(ca>0?5:-5),ca:ca});
    const a=SIM_PCB.carteEntiere().doc.arcs[0];
    const [tx,ty]=tangente(a);
    if(!(tx>0&&Math.abs(ty)<1e-9))
      throw new Error("ca="+ca.toFixed(2)+" : tangente de départ ("+tx+", "+ty+
                      ") au lieu de +x — h="+a.h+" est inversé");
  }
  carteVide();
});

T("Vérification de la carte : le rapport range par règle, puis par net",()=>{
  const garde=Object.assign({},SIM_CARTE);
  try{
    Object.assign(SIM_CARTE,{err:"",occupe:false,actif:-1,unite:1,
      parDefaut:["$BN4","DATA"],natures:{CLK:"Horloge","Non-Net":"Lent"},
      res:{pistes:3,tolerance_deg:1,compte:{critique:2,vigilance:1,info:0},
           constats:[
        {regle:"angle_droit",severite:"critique",x:1,y:2,c:"Top",n:"CLK",msg:"Angle droit"},
        {regle:"angle_droit",severite:"critique",x:3,y:4,c:"Top",n:"Non-Net",msg:"Angle droit"},
        {regle:"jonction",severite:"vigilance",x:5,y:6,c:"Bottom",n:"CLK",msg:"Jonction en T"}]}});
    const h=simRendreCarte();
    if(!/1 critique</.test(h))throw new Error("le marquage ne compte pas parmi les critiques des nets");
    if(h.indexOf("Angles droits")>h.indexOf("Jonctions"))throw new Error("ordre des règles");
    if(!/Marquages : cuivre sans net · 1/.test(h))throw new Error("marquages absents");
    if(!/Lent par défaut, non vérifiés · 2/.test(h)||!/\$BN4, DATA/.test(h))
      throw new Error("nets par défaut absents");
    if((h.match(/data-carte-i=/g)||[]).length!==3)throw new Error("une ligne cliquable par constat");
    const t=simCarteTexte();
    for(const attendu of ["== ANGLES DROITS (critique) — 1 ==","  Top  (1,000 ; 2,000) mm  [critique] Angle droit",
                          "#### MARQUAGES : CUIVRE SANS NET — 1","$BN4, DATA","CLK (Horloge)"])
      if(t.indexOf(attendu)<0)throw new Error("rapport texte sans « "+attendu+" »:\n"+t);
    if(/Non-Net \(/.test(t))throw new Error("le cuivre sans net n'a pas de classe:\n"+t);
    SIM_CARTE.res.constats=[];
    if(!/Aucun défaut sur les pistes/.test(simRendreCarte()))throw new Error("une carte propre doit le dire");
  }finally{
    Object.assign(SIM_CARTE,garde);
  }
});

T("Vérification de la carte : les nœuds de découpage du schéma partent au serveur",()=>{
  carteVerif();
  try{
    sessionStorage.setItem("web_cao_nets_bruyants",JSON.stringify(["CLK","INCONNU"]));
    autoClass();
    if(S.netBruyants.join()!=="CLK,INCONNU")throw new Error("gardés : "+S.netBruyants);
    if(docObj().netBruyants.join()!=="CLK,INCONNU")throw new Error("pas dans le document");
    const d=SIM_PCB.carteEntiere().doc;
    // seuls les nets de la carte partent
    if(d.bruyants.join()!=="CLK")throw new Error("envoyés : "+JSON.stringify(d.bruyants));
  }finally{
    sessionStorage.removeItem("web_cao_nets_bruyants");
    S.netBruyants=[];
    carteVide();
  }
});

T("Vérification de la carte : dérogations, référence et tout peindre",()=>{
  const garde=Object.assign({},SIM_CARTE);
  const res=()=>({pistes:2,tolerance_deg:1,compte:{critique:1,vigilance:1,info:0},
    constats:[
      {regle:"angle_droit",severite:"vigilance",x:1,y:2,c:"Top",n:"CLK",msg:"Angle droit"},
      {regle:"orphelin",severite:"critique",x:5,y:5,c:"Top",n:"DATA",msg:"Piste isolée"}]});
  const carte=simCarteNomCarte();
  try{
    localStorage.removeItem(SIM_CARTE_DEROG+carte);
    localStorage.removeItem(SIM_CARTE_REF);
    Object.assign(SIM_CARTE,{err:"",occupe:false,actif:-1,unite:1,parDefaut:[],natures:{},
                             res:res()});
    // UNE DÉROGATION : le constat accepté quitte le compte et le rapport, il
    // reste listé à part
    const cle=simCarteCle(SIM_CARTE.res.constats[1]);
    if(cle!=="orphelin|DATA|Top|10|10")throw new Error("clé : "+cle);
    localStorage.setItem(SIM_CARTE_DEROG+carte,JSON.stringify({[cle]:"2026-09-30"}));
    const h=simRendreCarte();
    if(!/0 critique/.test(h)||!/Dérogations acceptées · 1/.test(h))
      throw new Error("dérogation mal rangée");
    const t=simCarteTexte();
    if(t.indexOf("#### DÉROGATIONS ACCEPTÉES — 1")<0||
       t.split("#### DÉROGATIONS")[0].indexOf("Piste isolée")>=0)
      throw new Error("rapport texte :\n"+t);
    // LA RÉFÉRENCE : gardée avec l'angle droit seul ; la révision suivante a
    // en plus un orphelin (nouveau), et l'angle droit a disparu (résolu)
    localStorage.removeItem(SIM_CARTE_DEROG+carte);
    localStorage.setItem(SIM_CARTE_REF,JSON.stringify({carte:"rev-B",date:"2026-09-29",
      cles:{[simCarteCle(SIM_CARTE.res.constats[0])]:"Angles droits · CLK",
            "aigu|X|Top|0|0":"Angles aigus · X · Top · V"}}));
    const T=simCarteTri();
    if(T.nouveaux!==1||T.resolus.join()!=="aigu|X|Top|0|0")
      throw new Error("comparaison : "+JSON.stringify(T));
    const h2=simRendreCarte();
    if(!/1<\/b> nouveau/.test(h2)||!/Résolus depuis la référence · 1/.test(h2)||
       (h2.match(/simCarteNeuf/g)||[]).length!==1)
      throw new Error("référence mal affichée");
    // TOUT PEINDRE : un anneau par constat actif
    SIM_CARTE.tout=true;
    const avant=SIM.analyse;
    SIM.analyse="verif";
    let arcs=0;
    const pinceau={save(){},restore(){},setTransform(){},beginPath(){},stroke(){},
                   moveTo(){},lineTo(){},arc(){arcs++;}};
    simCarteTrace(pinceau,1,(x,y)=>({x,y}));
    SIM.analyse=avant;
    if(arcs!==2)throw new Error("anneaux : "+arcs);
  }finally{
    localStorage.removeItem(SIM_CARTE_DEROG+carte);
    localStorage.removeItem(SIM_CARTE_REF);
    Object.assign(SIM_CARTE,garde);
  }
});

T("Vérification de la carte : chaque règle du serveur a son bloc dans le rapport",()=>{
  /* le rapport ne parcourt que SIM_CARTE_REGLES : une règle oubliée ici rendrait ses constats invisibles */
  const lire=f=>require("fs").readFileSync(__dirname+"/../../"+f,"utf8");
  const src=lire("rust/analyse_carte/src/lib.rs"), page=lire("commun/simulation-em-audit.js");
  const regles=[...src.matchAll(/^ +"(\w+)" => (?:regles|topologie|diaphonie|retours)::/gm)].map(m=>m[1]);
  const sans=regles.filter(r=>!page.includes("\n  "+r+":{titre:"));
  if(regles.length<10||sans.length)throw new Error(regles.length+" règles lues, sans bloc : "+sans.join(", "));
});

TA("Score de placement : sans circuit alimenté « — », sans condensateur c'est dit",async()=>{
  const f0=global.fetch, el=document.getElementById("pnlPlacementBody");
  const rendre=async decouplage=>{
    global.fetch=async()=>({ok:true,status:200,json:async()=>({succes:true,hpwl_mm:1,decouplage})});
    PLACEMENT_SCORE.actualiser(0);
    await new Promise(r=>setTimeout(r,30));
    return el.innerHTML;
  };
  carteVerif();
  if(!S.fps.length)S.fps.push(mkFp("C1","100n","0805",2));
  try{
    const vide=await rendre({conform_pct:null,mean_dist_mm:null,total_caps_decouplage:0,details:[]});
    if(!/—/.test(vide)||/>\s*0%/.test(vide)||!/Aucun circuit intégré alimenté/.test(vide))throw new Error("null mal rendu : "+vide.slice(0,3000));
    const nu=await rendre({conform_pct:0,mean_dist_mm:null,total_caps_decouplage:0,
      details:[{cap_ref:null,ic_ref:"U<1",net:"1V8",dist_mm:null,conforme:false,cap_pos:null,ic_pos:[0,0]}]});
    if(!/0%/.test(nu)||!/aucun condensateur/.test(nu)||!/U&lt;1/.test(nu)||/null/.test(nu))throw new Error("rail nu : "+nu.slice(0,3000));
  }finally{global.fetch=f0;}
});

T("Vérification de la carte : zones, contour, trous et broches partent aussi",()=>{
  /* Ce que lisent les règles électriques : le cuivre des zones (les découpes
     de la couche en trous), le bord de la carte, les trous métallisés avec
     leur portée, les broches de chaque empreinte avec leur net. */
  const {q}=carteVerif();
  // la piste CLK du décor traverse une pastille d'un autre net : sa lanière (cuivre mini) s'ajouterait aux trous
  const cuMin=S.rule.cuMin;S.rule.cuMin=0;
  S.zones.push({id:S.nextId++,l:0,net:"GND",
                pts:[{x:0,y:0},{x:50,y:0},{x:50,y:50},{x:0,y:50}]});
  S.cuts.push({l:0,pts:[{x:10,y:10},{x:12,y:10},{x:12,y:12}]});
  touch();
  const d=SIM_PCB.carteEntiere().doc;
  const z=d.plans.find(p=>p.n==="GND");
  if(!z||z.c!==cuLabel(0,S.cu)||z.o.join()!=="0,0,50,0,50,50,0,50"||
     z.t[z.t.length-1].join()!=="10,10,12,10,12,12")
    throw new Error("la zone et sa découpe : "+JSON.stringify(z));
  /* LA ZONE PART REMPLIE : un trou autour de chaque via étranger, plus large
     que le via de l'isolement */
  for(const v of S.vias.filter(v=>v.net!=="GND"&&v.a<=0&&v.b>=0)){
    const h=z.t.find(t=>{
      const xs=t.filter((_,k)=>k%2===0), ys=t.filter((_,k)=>k%2===1);
      return Math.min(...xs)<v.x&&Math.max(...xs)>v.x&&Math.min(...ys)<v.y&&Math.max(...ys)>v.y;
    });
    if(!h)throw new Error("pas de dégagement autour du via "+v.net+" : "+JSON.stringify(z.t));
    const r=(Math.max(...h.filter((_,k)=>k%2===0))-Math.min(...h.filter((_,k)=>k%2===0)))/2;
    if(!(r>v.d/2))throw new Error("dégagement plus petit que le via : "+r);
  }
  if(!d.contour||d.contour.o.length!==2*boardPoly().length)
    throw new Error("le contour de la carte : "+JSON.stringify(d.contour));
  const v=d.percages.find(t=>t.x===40&&t.y===20);
  if(!v||v.n!=="CLK"||v.d!==0.3||v.de!==cuLabel(0,S.cu)||v.a!==cuLabel(S.cu-1,S.cu))
    throw new Error("le via part comme trou, avec sa portée : "+JSON.stringify(v));
  const j1=d.composants.find(c=>c.ref==="J1");
  if(!j1||j1.broches.length!==2||j1.broches[0].n!=="CLK"||j1.broches[0].x!==q.x)
    throw new Error("les broches de J1 : "+JSON.stringify(j1));
  if(!d.pastilles.some(p=>p.x===q.x&&p.y===q.y&&p.n==="CLK"))
    throw new Error("la pastille porte son net");
  S.rule.cuMin=cuMin;carteVide();
});

T("Vérification de la carte : la zone part rognée au bord, ses pastilles en liaisons thermiques",()=>{
  /* Rejoue la peinture du serveur (_Surfaces) : les plus grandes surfaces
     d'abord, chacune puis ses trous, au remplissage par parité. */
  const {fp}=carteVerif();
  const bord=S.board, regle=S.rule.edge;
  S.board={x:0,y:0,w:40,h:30,pts:null};S.rule.edge=0.4;
  fp.nets[2]="GND";
  S.tracks=S.tracks.filter(t=>t.net!=="CLK");          // elle traversait la pastille GND : ses bras seraient retirés
  S.zones.push({id:S.nextId++,l:0,net:"GND",
                pts:[{x:-10,y:-10},{x:60,y:-10},{x:60,y:60},{x:-10,y:60}]});
  touch();
  try{
    const d=SIM_PCB.carteEntiere().doc, c0=cuLabel(0,S.cu);
    const pts=f=>{const o=[];for(let k=0;k<f.length;k+=2)o.push({x:f[k],y:f[k+1]});return o;};
    const aire=f=>Math.abs(signedArea(pts(f)));
    const plans=d.plans.filter(p=>p.c===c0).sort((a,b)=>aire(b.o)-aire(a.o));
    const net=(x,y)=>{
      let v="";
      for(const p of plans){
        if(inPoly(x,y,pts(p.o)))v=p.n;
        for(const t of p.t)if(inPoly(x,y,pts(t)))v="";
      }
      return v;
    };
    const q=padsWorld(fp).find(p=>p.net==="GND"), clr=classOf("GND").clr;
    const cas=[["au milieu de la carte",20,5,"GND"],["hors de la carte",45,15,""],
               ["dans la marge de bord",0.2,15,""],["juste après la marge",0.6,15,"GND"],
               ["sur la pastille du net",q.x,q.y,"GND"],
               ["sur un bras",q.x,q.y-q.h/2-clr/2,"GND"],
               ["entre deux bras",q.x+q.w/2+clr/2,q.y-q.h/2-clr/2,""]];
    for(const [quoi,x,y,attendu] of cas)
      if(net(x,y)!==attendu)throw new Error(quoi+" ("+x+", "+y+") : « "+net(x,y)+
                                            " », attendu « "+attendu+" »");
    // le bras vers la pastille CLK voisine (pas de 2,54) n'est pas tracé : padBras
    const nb=padBras(q,0).ok.length;
    if(nb<3||plans.filter(p=>p.n==="GND").length!==1+1+nb)
      throw new Error("la zone, la pastille et ses bras : "+plans.length+" pour "+nb+" bras");
  }finally{
    S.board=bord;S.rule.edge=regle;carteVide();
  }
});

T("Vérification de la carte : un constat de carte n'a ni net ni position",()=>{
  const garde=Object.assign({},SIM_CARTE);
  try{
    Object.assign(SIM_CARTE,{err:"",occupe:false,actif:-1,unite:1,parDefaut:[],
      natures:{GND:"Masse"},
      res:{pistes:1,tolerance_deg:1,bilan:{couture:{cavites:1}},
           reglages:{cadences:{Rapide:1e8},z0:50,budget:0.05,zdiff:90,tr:{}},
           constats:[
        {regle:"empilage",severite:"vigilance",x:null,y:null,c:"empilage",n:null,
         frequences:[],msg:"Empilage dissymétrique"},
        {regle:"couture",severite:"critique",x:5,y:6,c:"L2 ↔ L3",n:"GND",msg:"Trou sans via",
         frequences:[{f:1e8,tr:1e-9,f_eval:3.5e8,valeur:2.37,verdict:"critique"}]}]}});
    const h=simRendreCarte();
    if(/Marquages/.test(h))throw new Error("un constat de carte n'est pas un marquage");
    if(!/toute la carte/.test(h))throw new Error("il se range sous « toute la carte »");
    if(!/2,37 × λ\/20/.test(h))throw new Error("une couture se lit en λ/20");
    if(!/cavités de masse/.test(h)||!/Z diff 90 Ω/.test(h))
      throw new Error("ce qui a été jugé, et la cible des paires");
    const t=simCarteTexte();
    for(const attendu of ["  empilage  [vigilance] Empilage dissymétrique",
                          "100 MHz (front 1,00 ns) 2,37 × λ/20 critique"])
      if(t.indexOf(attendu)<0)throw new Error("rapport texte sans « "+attendu+" »:\n"+t);
    /* Un clic sur un constat sans position ne déplace rien et ne marque rien. */
    const avant=SIM.analyse;
    SIM.analyse="verif";
    let traces=0;
    const pinceau={save(){traces++;},setTransform(){},beginPath(){},arc(){},moveTo(){},
                   lineTo(){},stroke(){},restore(){}};
    try{
      SIM_CARTE.actif=0;
      simCarteTrace(pinceau,1,(x,y)=>({x,y}));
      if(traces)throw new Error("un constat de carte ne se marque pas sur le cuivre");
      SIM_CARTE.actif=1;
      simCarteTrace(pinceau,1,(x,y)=>({x,y}));
      if(traces!==1)throw new Error("un constat placé se marque");
    }finally{SIM.analyse=avant;}
  }finally{
    Object.assign(SIM_CARTE,garde);
  }
});

T("Chevelu du retour : sur GND→PWR, c'est le découplage qui porte le retour, pas les vias de masse", ()=>{
  /* CE QUE LE CHEVELU MONTRAIT, ET CE QU'IL NE MONTRAIT PAS. Sur un empilage
     TOP / GND / PWR / BOT, un via de signal qui plonge de TOP à BOT change de
     NET de référence : la piste du haut se réfère à GND, celle du bas à PWR.
     AUCUN via de masse ne peut refermer ce retour — il joindrait de la masse à
     de la masse. Le chevelu les barrait tous en rouge, à juste titre, mais ne
     désignait jamais ce qui porte RÉELLEMENT le courant : le condensateur qui
     joint les deux plans. On voyait le défaut sans voir le chemin. */
  const garde = {cu:S.cu, cuL:S.cuL, di:S.di, vias:S.vias, fps:S.fps,
                 ref:SIM.ref, refAuto:SIM.refAuto, refCle:SIM.refCle};
  try{
    S.cu = 4;
    /* `coherentRole` exige que `plane` et le rôle s'accordent : un rôle de
       plan sur une couche qui ne porte pas de cuivre plein ne veut rien dire. */
    S.cuL = [{name:"Top", role:"signal", plane:false},
             {name:"L1", role:"gnd", plane:true, net:"GND"},
             {name:"L2", role:"pwr", plane:true, net:"+3.3V"},
             {name:"Bottom", role:"signal", plane:false}];
    if(Array.isArray(S.di))
      S.di = [{t:0.2, er:4.3}, {t:1.065, er:4.5}, {t:0.2, er:4.3}];

    const viaSig = {x:10, y:10, a:0, b:3, d:0.55, drill:0.3, net:"SIG"};
    /* Quatre vias de masse tout autour : le geste réflexe, et sur cet empilage
       il ne sert à rien. Ils échouent TOUS pour la même raison. */
    const gnds = [{x:10.7, y:10}, {x:9.3, y:10}, {x:10, y:10.7}, {x:10, y:9.3}]
      .map(q => ({x:q.x, y:q.y, a:0, b:3, d:0.55, drill:0.3, net:"GND"}));
    S.vias = [viaSig].concat(gnds);
    /* Un 100 nF à deux bornes entre GND et +3,3 V, à 2 mm : le vrai chemin. */
    /* Un 0402 à deux bornes : `padsOf` construit ses pastilles à partir du
       style et du brochage, et lit leur net dans `nets`. Le filtre de
       `simPontsPlans` est le NOMBRE DE BORNES — un composant à vingt pattes qui
       touche les deux nets est un régulateur, il ne joint rien en alternatif. */
    S.fps = [{ref:"C12", value:"100n", x:12, y:10, rot:0,
              style:"chip", pins:2, pitch:0, span:1.0,
              nets:{1:"GND", 2:"+3.3V"}}];
    SIM.refCle = null; SIM.refAuto = true; SIM.ref = null;

    const g = simVoisinageVia(viaSig);

    /* 1. Le diagnostic : la référence change de NET, et c'est certain. */
    if(!g.planChange) throw new Error("le plan de référence doit changer entre Top et Bottom");
    if(g.netsDiff !== true) throw new Error("GND et +3.3V doivent être vus comme des nets différents");
    if(!g.change) throw new Error("le défaut grave doit être nommé");

    /* 2. AUCUN via de masse ne referme, et chacun le dit. */
    if(g.retenus.length !== 0)
      throw new Error("aucun via de masse ne peut joindre GND à PWR, or " +
                      g.retenus.length + " sont retenus");
    if(g.voisins.length !== 4)
      throw new Error("les quatre vias de masse doivent rester VISIBLES — les " +
                      "effacer laisserait croire qu'on ne les a pas regardés ; " +
                      "obtenu " + g.voisins.length);
    for(const f of g.voisins){
      if(f.retenu) throw new Error("un via de masse retenu sur GND→PWR");
      if(!/ne rejoint pas/.test(f.raison))
        throw new Error("raison attendue « ne rejoint pas … » : " + f.raison);
    }
    /* Et la raison est LA MÊME pour les quatre : c'est un refus STRUCTUREL, pas
       quatre défauts distincts. C'est ce qui justifie de ne l'écrire qu'une
       fois et de mettre les traits en sourdine. */
    const raisons = new Set(g.voisins.map(f => f.raison));
    if(raisons.size !== 1)
      throw new Error("un refus structurel doit donner UNE seule raison, obtenu " +
                      raisons.size);

    /* 3. LE CHEMIN RÉEL : le condensateur, retenu et coté. */
    if(!g.pont) throw new Error("le découplage qui joint les deux plans doit être remonté au dessin");
    if(g.pont.repere !== "C12") throw new Error("le repère du découplage doit être porté, obtenu : " + g.pont.repere);
    if(Math.abs(Math.hypot(g.pont.x - viaSig.x, g.pont.y - viaSig.y) - 2) > 1e-6)
      throw new Error("le découplage doit être coté à 2 mm du via");
    if(!(Math.abs(g.pont.capacite_F - 1e-7) < 1e-12))
      throw new Error("la valeur lue sur le composant doit voyager : " + g.pont.capacite_F);
    if(!(g.pontRayon > 0)) throw new Error("le rayon de recherche du pont doit être porté");

    /* 4. L'inductance affichée reste un PLANCHER : rien ne referme la boucle. */
    if(!g.seul) throw new Error("sans retour retenu, l'inductance rendue est une self partielle");

    /* 5. LE MÊME DESSIN AVEC DEUX PLANS DE MASSE : le via de masse travaille,
       et il n'y a plus de pont à montrer — le retour passe par lui. */
    S.cuL[2] = {name:"L2", role:"gnd", plane:true, net:"GND"};
    SIM.refCle = null; SIM.refAuto = true; SIM.ref = null;
    const g2 = simVoisinageVia(viaSig);
    if(g2.change) throw new Error("deux plans de masse ne sont pas un changement de référence");
    if(g2.retenus.length !== 4)
      throw new Error("les quatre vias de masse doivent refermer, obtenu " + g2.retenus.length);
    if(g2.pont)
      throw new Error("sans changement de net, le retour passe par les vias de masse : " +
                      "aucun pont à montrer");
    if(g2.seul) throw new Error("avec des retours retenus, l'inductance est une mesure");
    /* QUATRE RETOURS SYMÉTRIQUES À 0,7 mm PASSENT SOUS LE PLANCHER, et c'est
       bien ce qu'on attend d'une couture serrée. */
    if(!(g2.L < g.L))
      throw new Error("quatre retours à 0,7 mm devraient passer sous le plancher : " +
                      (g2.L * 1e9).toFixed(3) + " nH contre " + (g.L * 1e9).toFixed(3));

    /* MAIS LE PLANCHER N'EST PAS UNE BOUCLE, ET C'EST LE PIÈGE DE LECTURE.
       Avec UN SEUL retour à 0,7 mm, l'inductance MONTE au-dessus du plancher —
       parce qu'elle cesse d'être une borne inférieure pour devenir une mesure.
       Quelqu'un qui pose un via de masse et voit le nombre grimper doit trouver
       cette explication dans l'outil, pas la deviner. */
    S.vias = [viaSig, gnds[0]];
    const g3 = simVoisinageVia(viaSig);
    if(g3.retenus.length !== 1) throw new Error("un seul via de retour attendu");
    if(!(g3.L > g.L))
      throw new Error("un seul retour à 0,7 mm devrait passer AU-DESSUS du plancher : " +
                      (g3.L * 1e9).toFixed(3) + " nH contre " + (g.L * 1e9).toFixed(3));
  } finally {
    S.cu = garde.cu; S.cuL = garde.cuL; S.di = garde.di;
    S.vias = garde.vias; S.fps = garde.fps;
    SIM.ref = garde.ref; SIM.refAuto = garde.refAuto; SIM.refCle = garde.refCle;
  }
});

T("Chevelu du retour : la part de chaque condensateur, MÊME formule que le serveur", ()=>{
  /* LE CHEVELU DOIT RÉPONDRE PENDANT QU'ON DÉPLACE UN VIA, sans aller-retour au
     serveur : c'est ce qui fait vivre `simPartsPonts` à côté de
     `ligne_mom.repartition_traversee`. Il faut donc que ce soit la MÊME
     physique — deux calculs pour une même grandeur, ce sont deux valeurs le
     jour où l'un bouge. Les valeurs de référence viennent du banc Rust
     (`tous_les_ponts_comptent_pas_seulement_le_plus_proche`). */
  const ref = {
    freq: 12e6, lCav: 1.0917e-9, cPlans: 74.82e-12,
    branches: [{l:2.6704e-9, c:100e-9, esr:0.03},
               {l:3.2808e-9, c:100e-9, esr:0.03},
               {l:3.7735e-9, c:1e-9,   esr:0.03}],
    parts: [0.6166, 0.3899, 0.0036], cavite: 0.0003
  };
  const r = simPartsPonts(ref.freq, ref.lCav, ref.cPlans, ref.branches);
  for(let i = 0; i < ref.parts.length; i++)
    if(Math.abs(r.parts[i] - ref.parts[i]) > 1e-3)
      throw new Error("part " + i + " : " + r.parts[i].toFixed(6) +
                      " contre " + ref.parts[i] + " côté serveur");
  if(Math.abs(r.cavite - ref.cavite) > 1e-3)
    throw new Error("part de cavité : " + r.cavite.toFixed(6) + " contre " + ref.cavite);

  /* LA VALEUR DU CONDENSATEUR COMPTE PLUS QUE SA DISTANCE en basse fréquence :
     c'est SA capacité qui fixe l'impédance de la branche, pas son étalement. */
  if(!(r.parts[2] < 0.01))
    throw new Error("un 1 nF à 7 mm ne doit presque rien porter à 12 MHz : " + r.parts[2]);
  if(!(r.parts[0] > r.parts[1] && r.parts[1] > r.parts[2]))
    throw new Error("l'ordre des parts ne suit pas les branches");

  /* LA SOMME PEUT DÉPASSER 100 %, et c'est le courant circulant de
     l'antirésonance — pas une erreur. Forcer la somme à un l'effacerait. */
  const haut = simPartsPonts(3e8, ref.lCav, ref.cPlans, ref.branches);
  const somme = haut.parts.reduce((a, b) => a + b, 0) + haut.cavite;
  if(!(somme > 1.5))
    throw new Error("le courant circulant doit apparaître près de l'antirésonance, somme = " + somme);

  /* Une fréquence nulle ne rend pas NaN : elle rend « tout par la cavité ». */
  const zero = simPartsPonts(0, ref.lCav, ref.cPlans, ref.branches);
  if(!(zero.cavite === 1) || zero.parts.some(x => x !== 0))
    throw new Error("à fréquence nulle, le partage n'est pas défini et doit se lire ainsi");

  /* L'ÉTALEMENT ENTRE DEUX VIAS est la même équation 13-35 que côté serveur :
     21 pH par mil d'écartement entre plans, en logarithme de la distance. */
  const l1 = simEtalementViaVia(1.065, 2.0, 0.3);
  const l2 = simEtalementViaVia(1.065, 4.0, 0.3);
  if(Math.abs(l1 - 1.6704e-9) > 1e-11)
    throw new Error("étalement à 2 mm : " + l1.toExponential(4) + " au lieu de 1,6704 nH");
  if(!(l2 > l1))
    throw new Error("l'étalement doit croître avec la distance");
  /* Linéaire en écartement des plans, logarithmique en distance : c'est le
     conseil que la fiche porte, et il n'est pas celui qu'on attend. */
  if(Math.abs(simEtalementViaVia(2.130, 2.0, 0.3) - 2 * l1) > 1e-13)
    throw new Error("l'étalement doit être LINÉAIRE en écartement des plans");
  if(simEtalementViaVia(1.065, 0.2, 0.3) !== 0)
    throw new Error("un pont plus proche que le perçage n'a pas de sens");
});

if(require.main===module)require("./commun.js").fin();
