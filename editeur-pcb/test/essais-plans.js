/* =============================================================================
   editeur-pcb/test/essais-plans.js
   Banc d'essai de l'éditeur PCB — export demandé par le schéma, plans de
   fabrication et d'assemblage (Draftsman).
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-plans.js
   (ou node editeur-pcb/test/harness.js plans).
   ============================================================================= */
"use strict";
const {fs,dom,firstDiff,NET,T,TA,carteVide,dfLatin,dfCotesTxt,plateauPoser}=require("./commun.js");

/* ==========================================================================
   Export demandé par le schéma (bouton « ⇉ PCB » de l'éditeur schématique)
   ========================================================================== */
T("export du schéma : la demande ne sert qu'une fois, et pas périmée",()=>{
  dom.session.clear();
  sessionStorage.setItem(PCB_EXPORT_CLE,JSON.stringify({t:Date.now(),projet:""}));
  if(!pcbExportDemande())throw new Error("la demande fraîche devait être lue");
  if(pcbExportDemande()!==null)throw new Error("une demande lue ne doit pas resservir (rechargement)");
  sessionStorage.setItem(PCB_EXPORT_CLE,JSON.stringify({t:Date.now()-10*60*1000,projet:""}));
  if(pcbExportDemande()!==null)throw new Error("une demande vieille de 10 min doit être oubliée");
  if(sessionStorage.getItem(PCB_EXPORT_CLE)!==null)throw new Error("la demande périmée doit être effacée");
});
TA("export du schéma : boîtier changé, empreinte ajoutée, placement gardé",async()=>{
  dom.session.clear();
  carteVide();
  importNetlist(NET,false);
  const r1=S.fps.find(f=>f.ref==="R1");
  r1.x=42;r1.y=17;touch();
  const nl=NET.replace(/(R1\s+10k\s+)0603/,"$10402").replace(/(C1\s+100n\s+)0603/,"$10402")
    .replace("=== Composants ===","=== Composants ===\n    C9      1u                0402              f1")
    .replace(/NET "GND"([^\n]*)\n/,'NET "GND"$1\n    C9.2\n');
  if(nl===NET||!/C9\.2/.test(nl))throw new Error("décor : netlist modifiée attendue");
  sessEcrire("schema",{doc:{format:"schemedit-2",pages:[]},netlist:nl,sale:false,projet:""});
  try{
    const ecrite=await pcbExportDepuisSchema({t:Date.now(),projet:""});
    if(ecrite!==false)throw new Error("sans projet, la carte ne peut pas être écrite");
    const r=S.fps.find(f=>f.ref==="R1"), c=S.fps.find(f=>f.ref==="C1"), c9=S.fps.find(f=>f.ref==="C9");
    if(r.pkg!=="0402"||c.pkg!=="0402")throw new Error("boîtiers 0402 attendus : "+r.pkg+" "+c.pkg);
    if(r.x!==42||r.y!==17)throw new Error("R1 devait rester en place : "+r.x+","+r.y);
    if(!c9||c9.pkg!=="0402"||c9.nets[2]!=="GND")throw new Error("C9 devait être ajouté sur GND : "+JSON.stringify(c9&&c9.nets));
    if(S.fps.length!==5)throw new Error("5 empreintes attendues, "+S.fps.length);
  }finally{carteVide();dom.session.clear();}
});
TA("export du schéma : sans netlist dans la session, rien ne bouge",async()=>{
  dom.session.clear();
  carteVide();
  importNetlist(NET,false);
  const avant=JSON.stringify(S.fps.map(f=>[f.ref,f.pkg,f.x,f.y]));
  try{
    if(await pcbExportDepuisSchema({t:Date.now(),projet:""})!==false)
      throw new Error("sans netlist, l'export doit échouer");
    if(JSON.stringify(S.fps.map(f=>[f.ref,f.pkg,f.x,f.y]))!==avant)
      throw new Error("la carte ne devait pas changer");
  }finally{carteVide();}
});

/* ==========================================================================
   Plans de fabrication et d'assemblage (29-draftsman.js)
   ========================================================================== */
function dfToutes(){return {fab:true,asmT:true,asmB:true,bom:true,couches:true};}
T("plans : dossier de couches (cuivre, vernis, pâte, PTST, BOARD) et cartouche « en »",()=>{
  exCharger(1);
  const fp=S.fps[0], ref0=fp.ref;
  fp.ref="TP9";          // un point de test du schéma arrive avec un repère TP…
  S.dessin={fonte:false,cartouche:"en",societe:"ACME",titre:"D-G4",adresse:"1 rue A;33000 Ville",tel:"0102",
    feuilles:{fab:true,asmT:true,asmB:true,bom:false,couches:true,masques:true,pates:true,ptst:true,board:true}};
  try{
    if(!fpPointTest(fp)||!placeManuelle(fp)||fpPointTest({ref:"R1",pkg:"0603"}))throw new Error("reconnaissance des points de test");
    if(!fpPointTest({ref:"PTST12"})||!fpPointTest({ref:"X1",pkg:"testpoint"}))throw new Error("PTST… et boîtier testpoint");
    const doc=dfDocument(), t=doc.feuilles.map(f=>f.titre);
    const attendu=[];
    for(let i=0;i<S.cu;i++)attendu.push("Layer_"+(i+1)+(i===0?" (Top)":i===S.cu-1?" (Bottom)":""));
    const faces=S.cu>1?["Top","Bottom"]:["Top"];
    attendu.push(...faces.map(f=>"Solder_Mask "+f),...faces.map(f=>"Solder_Paste "+f),"Equipement Top");
    if(S.fps.some(f=>f.side))attendu.push("Equipement Bottom");
    attendu.push("PTST");
    if(JSON.stringify(t.slice(0,attendu.length))!==JSON.stringify(attendu))
      throw new Error("ordre des feuilles :\n"+t.join(" | "));
    if(t.indexOf("Drilling")<0||t[t.length-1]!=="BOARD")throw new Error("Drilling et BOARD attendus : "+t.join(" | "));
    const ptst=doc.feuilles.find(f=>f.titre==="PTST");
    if(!ptst.items.some(it=>it.t==="t"&&it.s==="TP9"))throw new Error("TP9 absent de la feuille PTST");
    const L1=doc.feuilles[0];
    if(!L1.items.some(it=>it.t==="p"&&Array.isArray(it.plein)))throw new Error("le cuivre doit être en couleur");
    const txt=L1.items.filter(it=>it.t==="t").map(it=>it.s);
    for(const s of ["DESIGN TITLE","D-G4","DRAWING NAME","Layer_1 (Top)","PCB NO.","ACME","TEL : 0102","33000 Ville"])
      if(txt.indexOf(s)<0)throw new Error("cartouche : « "+s+" » absent");
    if(!txt.some(s=>/^CONFIDENTIAL : .*ACME/.test(s)))throw new Error("mention de confidentialité");
    if(!dfLatin(dfPdfOctets(doc)).startsWith("%PDF-1.4"))throw new Error("PDF");
    if(process.env.DF_OUT)fs.writeFileSync(process.env.DF_OUT,Buffer.from(dfPdfOctets(doc)));
  }finally{fp.ref=ref0;S.dessin=null;}
});
T("plans : fiche de mesure, points par repère.pastille ou par net, détails et sondes",()=>{
  exCharger(1);
  const fp=S.fps.find(f=>f.ref&&padsWorld(f).length>=2), q=padsWorld(fp), autre=S.fps.find(f=>f!==fp&&f.ref&&padsWorld(f).length);
  const net=q.map(p=>p.net).find(Boolean);
  const non={fab:false,asmT:false,asmB:false,bom:false,couches:false,mes:true};
  S.dessin={fonte:false,feuilles:non,mesures:[
    {a:fp.ref.toLowerCase()+"-"+q[0].n,b:autre.ref+"."+padsWorld(autre)[0].n,type:"Tension DC",att:"3,3 V",tol:"± 5 %"},
    {a:net,b:fp.ref+"."+q[1].n,type:"Continuité"},
    {a:"ZZ9.1",b:fp.ref+"."+q[0].n,type:"Résistance"},
    {a:autre.ref+"."+padsWorld(autre)[0].n,b:fp.ref+"."+q[0].n,type:"Résistance"}]};
  try{
    const E=mesEntreeEditeur();
    const r=mesResoudre(E," "+fp.ref.toLowerCase()+" "+q[0].n);
    if(!r.p||r.p.cle!==fp.ref+"."+q[0].n)throw new Error("repère.pastille : "+JSON.stringify(r.err||r.p.cle));
    if(!mesResoudre(E,fp.ref).err&&padsWorld(fp).length>1)throw new Error("un repère seul à plusieurs pastilles doit être refusé");
    if(!mesResoudre(E,fp.ref+".9999").err||!mesResoudre(E,"PASUNNET").err)throw new Error("points inconnus acceptés");
    if(net){const n=mesResoudre(E,net.toLowerCase());if(!n.p||!n.p.parNet||n.p.net!==net)throw new Error("net : "+JSON.stringify(n));}
    if(mesNormListe([{a:"U1.1"},{a:"A",b:"B",type:"?",ech:7}]).map(m=>m.type+m.ech).join()!=="Tension DC0")
      throw new Error("normalisation de la liste");
    const doc=dfDocument(), F=doc.feuilles.find(f=>f.genre==="mes");
    if(!F||doc.feuilles.length!==1)throw new Error("une feuille de mesure attendue : "+doc.feuilles.map(f=>f.titre).join(" | "));
    const txt=F.items.filter(it=>it.t==="t"&&!it.cache).map(it=>it.s);
    for(const s of ["DÉTAIL A — ÉCHELLE","+","−","Tension DC","3,3 V",fp.ref+"."+q[0].n])
      if(!txt.some(t=>t.indexOf(s)>=0))throw new Error("« "+s+" » absent de la fiche");
    if(!txt.some(t=>/ATTENTION.*n° 3/.test(t)))throw new Error("la mesure au point introuvable doit être signalée");
    if(!dfChercher(doc,"detail a").length)throw new Error("la fiche doit se chercher");
    if(!F.items.some(it=>it.t==="p"&&Array.isArray(it.plein)))throw new Error("pastilles mesurées en couleur");
    /* les mesures 1 et 4 ont les mêmes points : un seul repère par point, deux lettres */
    if(!txt.some(t=>/^[A-Z], [A-Z]$/.test(t)))throw new Error("repères des mêmes points non regroupés : "+txt.join(" | "));
    const cle=fp.ref+"."+q[0].n, zs=F.mesZones.filter(z=>z.cle===cle);
    if(zs.length<2)throw new Error("la pastille mesurée doit être cliquable sur la vue et dans son détail");
    for(const z of zs)if(mesPadSous(F,(z.x1+z.x2)/2,(z.y1+z.y2)/2,0.5)!==cle)throw new Error("clic sur "+cle);
    if(mesPadSous(F,1,1,0.5)!==null)throw new Error("un clic hors pastille ne choisit rien");
    /* mesures 1 et 4 : mêmes points, bulles « 1 » et « 4 » côte à côte, pas l'une sur l'autre */
    const b1=F.items.find(it=>it.t==="t"&&it.s==="1"&&it.cat==="mesure"&&it.y<F.h-80),
          b4=F.items.find(it=>it.t==="t"&&it.s==="4"&&it.cat==="mesure"&&it.y<F.h-80);
    if(!b1||!b4||Math.hypot(b1.x-b4.x,b1.y-b4.y)<3.8)throw new Error("bulles superposées : "+JSON.stringify([b1,b4]));
    if(!dfLatin(dfPdfOctets(doc)).startsWith("%PDF-1.4"))throw new Error("PDF");
    if(process.env.MES_OUT)fs.writeFileSync(process.env.MES_OUT,dfSvg(F,[]));
  }finally{S.dessin=null;}
});
T("fiche de mesure : le repère d'un composant couché tient entre ses pastilles",()=>{
  const rect=(x1,y1,x2,y2)=>[{x:x1,y:y1},{x:x2,y:y1},{x:x2,y:y2},{x:x1,y:y2}];
  const E={contour:[],decoupes:[],composants:[{ref:"C402",face:"dessus",corps:rect(0,0,6,2.6),
    pads:[{n:"1",pts:rect(0,0,2.2,2.6)},{n:"2",pts:rect(3.8,0,6,2.6)}]}]};
  const F={items:[]};
  mesDessin(F,E,(x,y)=>({x,y}),false,new Map(),null);
  const t=F.items.find(it=>it.t==="t"&&it.s==="C402");
  if(!t||t.rot!==90)throw new Error("repère debout attendu : "+JSON.stringify(t));
  const bt=dfBoiteTexte(t);
  if(bt.x1<2.2-1e-6||bt.x2>3.8+1e-6)throw new Error("le repère déborde sur les pastilles : "+JSON.stringify(bt));
});
T("retrofit : le MPN vient de la LIB quand le composant n'a que son nom de pièce",()=>{
  const lib=[{"Part Name":"L0402_Bead_110R800M_MURATA","Part Number":"BLM15PX111SN1"}];
  const r=[mesMpn(lib,"","l0402_bead_110r800m_murata "),mesMpn(lib,"GRM155","L0402_Bead_110R800M_MURATA"),
           mesMpn(lib,"","INCONNU"),mesMpn(null,"","")].join("|");
  if(r!=="BLM15PX111SN1|GRM155|INCONNU|")throw new Error(r);
});
T("plans : PDF valide, chaque entrée de la table xref tombe sur son objet",()=>{
  exCharger(1);
  /* Helvetica en WinAnsi : la fonte embarquée a ses propres essais */
  S.dessin={feuilles:dfToutes(),fonte:false};
  try{
    const doc=dfDocument();
    if(doc.feuilles.length!==1+1+1+S.cu)
      throw new Error("fabrication, assemblage dessus, nomenclature et "+S.cu+" couches attendus : "+
                      doc.feuilles.map(f=>f.titre).join(" | "));
    const t=dfLatin(dfPdfOctets(doc));
    if(!t.startsWith("%PDF-1.4"))throw new Error("signature");
    if(!/%%EOF\n$/.test(t))throw new Error("fin de fichier");
    const sx=+(/startxref\n(\d+)\n%%EOF/.exec(t)||[])[1];
    if(t.slice(sx,sx+5)!=="xref\n")throw new Error("startxref ne pointe pas sur la table");
    const m=/^xref\n0 (\d+)\n/.exec(t.slice(sx));
    const n=+m[1];
    const lignes=t.slice(sx+m[0].length).split("\n");
    for(let i=1;i<n;i++){
      const off=+lignes[i].slice(0,10);
      if(!t.startsWith(i+" 0 obj\n",off))throw new Error("objet "+i+" : décalage "+off+" faux");
    }
    /* chaque flux annonce sa vraie longueur */
    const re=/<< \/Length (\d+) >>\nstream\n/g;let r,k=0;
    while((r=re.exec(t))){
      const fin=re.lastIndex+(+r[1]);
      if(t.slice(fin,fin+10)!=="\nendstream")throw new Error("longueur de flux fausse");
      k++;
    }
    if(k!==doc.feuilles.length)throw new Error(k+" flux pour "+doc.feuilles.length+" feuilles");
    if(t.indexOf("/WinAnsiEncoding")<0)throw new Error("fontes sans codage WinAnsi : les accents ne se chercheraient pas");
  }finally{S.dessin=null;}
});
T("plans : le texte est du vrai texte — repères visibles, valeurs invisibles, accents",()=>{
  exCharger(1);
  S.dessin={fonte:false};       // codage WinAnsi lisible tel quel ; la fonte embarquée plus bas
  const t=dfLatin(dfPdfOctets());
  S.dessin=null;
  if(t.indexOf("(U1) Tj")<0)throw new Error("le repère U1 n'est pas écrit en texte");
  /* invisible : mode de rendu 3, la valeur posée sur le corps du composant */
  if(!/3 Tr [^\n]*\(C3 100n\) Tj/.test(t))throw new Error("valeur de C3 absente ou visible");
  if(!/0 Tr [^\n]*\(U1\) Tj/.test(t))throw new Error("le repère doit rester visible (mode 0)");
  /* « Épaisseur » : É = 0xC9 en WinAnsi, octal 311 */
  if(t.indexOf("\\311paisseur")<0)throw new Error("accent perdu dans « Épaisseur »");
  if(/\(Carte\) Tj/.test(t)===false)throw new Error("nom du projet absent du cartouche");
});
T("plans : codage WinAnsi et ce qui n'y entre pas",()=>{
  const c=dfWinAnsi("é€Ω≥µ");
  const att=[0xE9,0x80,0x4F,0x68,0x6D,0x3E,0x3D,0xB5];
  if(JSON.stringify(c)!==JSON.stringify(att))throw new Error(JSON.stringify(c));
  if(dfPdfLit("a(b)\\c")!=="(a\\(b\\)\\\\c)")throw new Error(dfPdfLit("a(b)\\c"));
  if(dfPdfLit("ő")!=="(o)")throw new Error("lettre hors Latin-1 : "+dfPdfLit("ő"));
  if(dfPdfLit("日")!=="(?)")throw new Error("idéogramme : "+dfPdfLit("日"));
});
T("plans : coupe des lignes à la largeur de la colonne",()=>{
  const l=dfCouper("C1, C2, C3, C4, C5, C6, C7, C8, C9, C10, C11, C12, C13, C14",20,7);
  if(l.length<3)throw new Error("trop peu de lignes : "+JSON.stringify(l));
  for(const x of l)if(dfLargeur(x,7)>20+1e-9)throw new Error("« "+x+" » dépasse");
  const m=dfCouper("RÉFÉRENCEFABRICANTTRÈSLONGUESANSESPACE",15,7);
  for(const x of m)if(dfLargeur(x,7)>15+1e-9)throw new Error("mot coupé trop large : "+x);
  if(m.join("")!=="RÉFÉRENCEFABRICANTTRÈSLONGUESANSESPACE")throw new Error("lettres perdues");
});
T("plans : recherche — repère, valeur, net, sans accents ni casse",()=>{
  exCharger(1);
  const doc=dfDocument();
  const asm=doc.feuilles.findIndex(f=>f.genre==="asmT");
  const u1=dfChercher(doc,"u1").filter(h=>h.p===asm);
  if(u1.length!==1||u1[0].cat!=="repere")throw new Error("U1 sur l'assemblage : "+JSON.stringify(u1));
  const fp=S.fps.find(f=>f.ref==="U1");
  const b=u1[0].box;
  if(!(b.x2-b.x1>3&&b.y2-b.y1>3))throw new Error("la cible doit être le corps de U1, pas son texte");
  const val=dfChercher(doc,"100N").filter(h=>h.p===asm);
  const n100=S.fps.filter(f=>f.value==="100n"&&!f.side).length;
  if(val.length!==n100)throw new Error(n100+" condensateurs de 100n, "+val.length+" trouvés");
  const gnd=dfChercher(doc,"gnd").filter(h=>h.p===asm&&h.cat==="net");
  if(!gnd.length||!/broche/.test(gnd[0].lieu))throw new Error("le net GND n'est pas cherchable sur l'assemblage");
  if(!dfChercher(doc,"epaisseur").some(h=>/Épaisseur/.test(h.s)))throw new Error("la recherche doit ignorer les accents");
  if(dfChercher(doc,"   ").length)throw new Error("une recherche vide ne trouve rien");
  if(!fp)throw new Error("U1 absent de l'exemple");
});
T("plans : signets — une entrée par feuille, une par composant de l'assemblage",()=>{
  exCharger(1);
  const doc=dfDocument();
  const t=dfLatin(dfPdf(doc.feuilles,doc.meta));
  const dest=(t.match(/\/Dest \[/g)||[]).length;
  const attendus=doc.feuilles.length+S.fps.filter(f=>!f.side).length;
  if(dest!==attendus)throw new Error(attendus+" signets attendus, "+dest);
  if(t.indexOf("/PageMode /UseOutlines")<0)throw new Error("les signets doivent s'ouvrir avec le document");
  /* les titres de signets en UTF-16 : « Assemblage — face dessus » garde son tiret long */
  const h=Buffer.from("﻿2. Assemblage — face dessus","utf16le").swap16().toString("hex").toUpperCase();
  if(t.indexOf("<"+h+">")<0)throw new Error("titre de signet UTF-16 introuvable");
});
T("plans : tableau de perçage — autant de trous que les fichiers Excellon",()=>{
  exCharger(1);
  const g=dfPercages();
  const n=g.reduce((a,e)=>a+e.pts.length,0);
  if(n!==drillFile().holes)throw new Error(n+" trous au plan, "+drillFile().holes+" à l'Excellon");
  const vias=g.filter(e=>e.usages.has("vias"));
  if(!vias.length||vias.some(e=>!e.plaque))throw new Error("vias métallisés attendus");
  S.holes=[mkHole(5,5,3.2)];
  try{
    const g2=dfPercages(), np=g2.find(e=>!e.plaque);
    if(!np||np.pts.length!==1||Math.abs(np.d-3.2)>1e-9)throw new Error("trou de fixation absent : "+JSON.stringify(np));
    if(!np.usages.has("fixation"))throw new Error("un trou de carte est une fixation : "+[...np.usages].join(", "));
    const doc=dfDocument();
    if(!dfChercher(doc,"fixation").length)throw new Error("le tableau des trous de fixation manque");
  }finally{S.holes=[];}
});
T("trous NPTH d'empreinte : IPC-2581, plans et dossier méca (M1-4)",()=>{
  exCharger(1);
  const date={date:"2026-10-16T00:00:00Z"}, avant=ipc2581Document(date);
  const fp=S.fps[0];fp.holes=[{x:0,y:0,d:2.5}];touch();
  try{
    const g=dfPercages(), n=g.reduce((a,e)=>a+e.pts.length,0);
    if(n!==drillFile().holes)throw new Error(n+" trous au plan, "+drillFile().holes+" à l'Excellon");
    const ge=g.find(e=>!e.plaque&&Math.abs(e.d-2.5)<1e-9);
    if(!ge)throw new Error("trou d'empreinte absent du tableau de perçage");
    /* un plot de centrage n'est pas une fixation de la carte */
    if(!ge.usages.has("centrage")||ge.usages.has("fixation"))
      throw new Error("trou d'empreinte rangé sous « "+[...ge.usages].join(", ")+" »");
    if(!dfChercher(dfDocument(),"centrage "+fp.ref).length)
      throw new Error("le tableau des trous non métallisés ne nomme pas l'empreinte");
    const apres=ipc2581Document(date);
    if(apres.stats.trousNpth!==avant.stats.trousNpth+1)throw new Error("IPC-2581 : trou d'empreinte non compté NONPLATED");
    /* contrat de commun/dossier-meca.js : `trous` = trous libres (hors empreinte),
       ceux d'une empreinte vont chez son composant, comme dans la visionneuse */
    const E=mecaEntreeEditeur();
    if(E.trous.some(t=>Math.abs(t.d-2.5)<1e-9))throw new Error("dossier méca : trou d'empreinte compté comme fixation");
    const m=E.composants.find(c=>c.id===fp.id).trous.filter(t=>Math.abs(t.d-2.5)<1e-9);
    if(m.length!==1||m[0].metallise!==false)throw new Error("dossier méca, trous du composant : "+JSON.stringify(m));
  }finally{delete fp.holes;touch();}
  if(ipc2581Document(date).xml!==avant.xml)throw new Error("sans trou d'empreinte, l'IPC-2581 doit rester le même");
});
T("perçages oblongs : G85 dans l'Excellon, à part au tableau de perçage (M2-3)",()=>{
  exCharger(1);
  const avant=drillFile();
  const fp=S.fps[0], sauve=JSON.stringify({pads:fp.pads,holes:fp.holes,style:fp.style,pins:fp.pins,pitch:fp.pitch,span:fp.span,body:fp.body});
  const nBefore=avant.holes;
  fpApplyDef(fp,{name:"FENTE",pins:1,style:"row",pads:[{n:1,x:0,y:0,w:2.4,h:1.2,shape:"oval",drill:0.6,slot:1.8}],
    holes:[{x:0,y:3,d:1,w:3,rot:0}]});touch();
  try{
    const r=drillFile(), o=gOrigin(), q=padsWorld(fp)[0], a=axePercage(q), h=axePercage(trousMonde().find(t=>t.fp===fp));
    const pth=r.files.find(f=>f.kind!=="npth"&&f.text.indexOf("G85")>=0);
    const g85=(u)=>"X"+fmt(u.x1-o.x,3)+"Y"+fmt(o.y-u.y1,3)+"G85X"+fmt(u.x2-o.x,3)+"Y"+fmt(o.y-u.y2,3);
    if(!pth||pth.text.indexOf(g85(a))<0)throw new Error("fente métallisée absente du fichier traversant :\n"+(pth?pth.text:"aucun G85"));
    const npth=r.files.find(f=>f.kind==="npth");
    if(!npth||npth.text.indexOf(g85(h))<0)throw new Error("trou NPTH oblong absent de -NPTH.TXT :\n"+(npth&&npth.text));
    const g=dfPercages(), n=g.reduce((s,e)=>s+e.pts.length,0);
    if(n!==r.holes)throw new Error(n+" trous au plan, "+r.holes+" à l'Excellon");
    if(!g.some(e=>e.plaque&&Math.abs(e.d-0.6)<1e-9&&Math.abs(e.L-1.8)<1e-9))throw new Error("fente métallisée non distinguée au tableau de perçage");
  }finally{const s=JSON.parse(sauve);Object.assign(fp,s);for(const k of ["pads","holes","body"])if(!(k in s))delete fp[k];touch();}
  if(drillFile().holes!==nBefore)throw new Error("carte rendue : même nombre de trous qu'avant");
});
T("fentes en vraie forme aux plans (points ouverts, T5)",()=>{
  exCharger(1);
  const fp=S.fps[0], sauve=JSON.stringify({pads:fp.pads,holes:fp.holes,style:fp.style,pins:fp.pins,pitch:fp.pitch,span:fp.span,body:fp.body});
  fpApplyDef(fp,{name:"FENTE",pins:1,style:"row",pads:[{n:1,x:0,y:0,w:2.4,h:1.2,shape:"oval",drill:0.6,slot:1.8}],
    holes:[{x:0,y:3,d:1,w:3,rot:0}]});touch();
  try{
    /* contourOblong : 26 sommets ; le détail de fabrication et la feuille cuivre en portent */
    dfRegler("couches",true);
    const doc=dfDocument(), oblongs=doc.feuilles.reduce((s,f)=>s+f.items.filter(it=>it.t==="p"&&it.sp&&it.sp[0].length===26).length,0);
    if(oblongs<2)throw new Error("fentes dessinées en cercle aux feuilles cuivre ("+oblongs+" contours oblongs)");
  }finally{dfRegler("couches",false);const s=JSON.parse(sauve);Object.assign(fp,s);for(const k of ["pads","holes","body"])if(!(k in s))delete fp[k];touch();}
});
T("plans : variante — non montés en tirets, hors nomenclature",()=>{
  exCharger(1);
  const c3=S.fps.find(f=>f.ref==="C3");
  S.variantes={liste:[{id:"eco",nom:"Économique"}],active:"eco"};
  c3.nonMonte=["eco"];
  try{
    const doc=dfDocument();
    const asm=doc.feuilles.find(f=>f.genre==="asmT");
    const nm=asm.items.find(it=>it.t==="t"&&it.s==="NM");
    if(!nm)throw new Error("marque NM absente");
    if(!asm.items.some(it=>it.t==="p"&&it.tirets))throw new Error("corps du non-monté sans tirets");
    const bom=doc.feuilles.find(f=>f.genre==="bom");
    /* le tableau (cat « bom ») ne porte plus C3 ; la liste des non-montés, si */
    const refs=bom.items.filter(it=>it.t==="t"&&it.cat==="bom").map(it=>it.s).join(" | ");
    if(/\bC3\b/.test(refs))throw new Error("C3 encore dans la nomenclature : "+refs);
    if(!bom.items.some(it=>it.t==="t"&&/non montés dans la variante « économique »/i.test(it.s)))
      throw new Error("titre des non-montés absent");
    if(!bom.items.some(it=>it.t==="t"&&it.cat==="note"&&/\bC3\b/.test(it.s)))
      throw new Error("C3 absent de la liste des non-montés");
    const cart=doc.feuilles[0].items.find(it=>it.t==="t"&&/^Variante de montage : Économique$/.test(it.s));
    if(!cart)throw new Error("la variante doit figurer près du cartouche");
  }finally{delete c3.nonMonte;S.variantes={liste:[],active:""};}
});
T("plans : face dessous — feuille propre, vue en miroir",()=>{
  exCharger(1);
  const fp=S.fps.find(f=>f.ref==="U2");
  fp.side=1;
  try{
    const doc=dfDocument();
    const B=doc.feuilles.find(f=>f.genre==="asmB");
    if(!B)throw new Error("feuille d'assemblage dessous absente");
    if(B.signets.length!==1||!/^U2/.test(B.signets[0].titre))throw new Error("U2 seul attendu dessous");
    const T0=doc.feuilles.find(f=>f.genre==="asmT");
    if(T0.signets.some(s=>/^U2/.test(s.titre)))throw new Error("U2 ne doit plus être dessus");
    /* miroir : le composant le plus à gauche dessus est le plus à droite dessous */
    const box={x:0,y:0,w:200,h:150};
    const V0=dfVue(box,0,5), V1=dfVue(box,1,5);
    const a=V0.T(fp.x,fp.y), b=V1.T(fp.x,fp.y);
    if(Math.abs((a.x-box.w/2)+(b.x-box.w/2))>1e-6||Math.abs(a.y-b.y)>1e-6)
      throw new Error("la vue de dessous n'est pas le miroir de celle de dessus");
  }finally{fp.side=0;}
});
T("plans : couches de cuivre — le nom des nets se cherche sur chaque couche",()=>{
  exCharger(1);
  S.dessin={feuilles:{fab:false,asmT:false,asmB:false,bom:false,couches:true}};
  try{
    const doc=dfDocument();
    if(doc.feuilles.length!==S.cu)throw new Error(S.cu+" feuilles attendues, "+doc.feuilles.length);
    const t=S.tracks.find(x=>x.net);
    const h=dfChercher(doc,t.net).filter(x=>x.cat==="net");
    if(!h.some(x=>x.p===t.l))throw new Error("net "+t.net+" introuvable sur sa couche L"+(t.l+1));
  }finally{S.dessin=null;}
});
T("plans : réglages dans le document, bornés, aller-retour neutre",()=>{
  exCharger(1);
  S.dessin={format:"Z9",auteur:"x".repeat(500),feuilles:{bom:"oui",couches:true}};
  const c=dfCfg();
  if(c.format!=="A3")throw new Error("format inconnu : A3 attendu");
  if(c.auteur.length!==120)throw new Error("champ non borné");
  if(c.feuilles.bom!==true||c.feuilles.couches!==true)throw new Error("feuilles mal lues");
  dfRegler("format","A4");dfRegler("asmT",false);dfRegler("societe","ACME Électronique");
  if(S.dessin.format!=="A4"||S.dessin.feuilles.asmT!==false)throw new Error("réglage non retenu");
  const a=serialize();
  loadDoc(JSON.parse(a),true);
  if(serialize()!==a)throw new Error("l'aller-retour change le document");
  if(dfCfg().societe!=="ACME Électronique")throw new Error("société perdue au rechargement");
  const doc=dfDocument();
  if(doc.feuilles[0].w!==DF_FORMATS.A4.w)throw new Error("format A4 non appliqué");
  if(doc.feuilles.some(f=>f.genre==="asmT"))throw new Error("feuille décochée encore produite");
  S.dessin=null;
});
T("plans : dans le dossier de fabrication, annoncés par le master drawing",()=>{
  exCharger(1);
  const files=buildFabFiles().files;
  const plans=files.find(f=>/-PLANS\.pdf$/.test(f.name));
  if(!plans||!(plans.data instanceof Uint8Array))throw new Error("plans absents de l'archive");
  const md=files.find(f=>/MASTER-DRAWING\.pdf$/.test(f.name));
  if(dfLatin(md.data).indexOf(plans.name)<0)throw new Error("le master drawing n'annonce pas "+plans.name);
  const ip=files.indexOf(plans), im=files.indexOf(md);
  if(ip>im)throw new Error("les plans doivent précéder le master drawing qui les liste");
  /* aucune feuille : ni fichier, ni annonce */
  S.dessin={feuilles:{fab:false,asmT:false,asmB:false,bom:false,couches:false}};
  try{
    if(dfPdfOctets()!==null)throw new Error("sans feuille, pas de PDF");
    const f2=buildFabFiles().files;
    if(f2.some(f=>/-PLANS\.pdf$/.test(f.name)))throw new Error("PDF vide dans l'archive");
    const md2=dfLatin(f2.find(f=>/MASTER-DRAWING\.pdf$/.test(f.name)).data);
    if(md2.indexOf("-PLANS.pdf")>=0)throw new Error("le master drawing annonce des plans absents");
  }finally{S.dessin=null;}
});
T("plans : aperçu SVG et fenêtre",()=>{
  exCharger(1);
  const doc=dfDocument();
  const asm=doc.feuilles.find(f=>f.genre==="asmT");
  const svg=dfSvg(asm,[{x1:1,y1:1,x2:5,y2:5,actif:true}]);
  if(!/^<svg [^>]*viewBox="0 0 420 297"/.test(svg))throw new Error("cadre A3 attendu");
  if(svg.indexOf(">U1</text>")<0)throw new Error("repère absent de l'aperçu");
  if(/>C3 100n</.test(svg))throw new Error("un texte invisible ne se peint pas dans l'aperçu");
  if(svg.indexOf('class="df-hit on"')<0)throw new Error("surlignage absent");
  dfOuvrir();
  try{
    if(!DF.doc||!DF.doc.feuilles.length)throw new Error("la fenêtre n'a rien construit");
  }finally{dfFermer();}
});

/* ---------- cotes à la main, vues à la souris, détails (34-draftsman-vues.js) ---------- */
function dfFab(doc){return doc.feuilles.find(f=>f.genre==="fab");}
function dfCoin(){
  const P=boardPoly();
  return {x:Math.min(...P.map(p=>p.x)),y:Math.min(...P.map(p=>p.y))};
}
T("plans : cote accrochée à une pastille — elle suit le composant et se met à jour",()=>{
  exCharger(1);
  const j=S.fps.find(f=>f.ref==="J2"), q=padsWorld(j).find(p=>String(p.n)==="1");
  S.holes=[mkHole(q.x-10,q.y,3.2)];
  const h=S.holes[0];
  try{
    const id=dfAjouterCote({vue:"fab/carte",type:"h",a:{type:"trou",id:h.id},
                            b:{type:"pastille",fp:"J2",pad:"1",ou:"c"},dx:0,dy:-8});
    if(!id)throw new Error("cote refusée");
    let F=dfFab(dfDocument());
    if(JSON.stringify(dfCotesTxt(F))!=='["10,00"]')throw new Error("10,00 attendu : "+dfCotesTxt(F));
    const e0=F.cotes.find(c=>c.id===id);
    if(!e0||e0.orph)throw new Error("la cote doit être tenue");
    /* le connecteur bouge de 2,5 mm vers la droite : la cote suit */
    const b0=dfBoiteItems(F,e0.i0,e0.i1);
    j.x+=2.5;
    F=dfFab(dfDocument());
    if(JSON.stringify(dfCotesTxt(F))!=='["12,50"]')throw new Error("12,50 attendu : "+dfCotesTxt(F));
    const e1=F.cotes.find(c=>c.id===id), b1=dfBoiteItems(F,e1.i0,e1.i1);
    const V=F.vues.find(v=>v.cle==="fab/carte").V;
    if(Math.abs((b1.x2-b0.x2)-2.5*V.k)>0.05)throw new Error("la ligne de cote n'a pas suivi la pastille");
    /* bord gauche de la même pastille : à gauche du centre, à sa hauteur */
    const g=dfResoudre({type:"pastille",fp:"J2",pad:"1",ou:"g"}), c=dfResoudre({type:"pastille",fp:"J2",pad:"1",ou:"c"});
    if(!(g&&c&&g.x<c.x&&Math.abs(g.y-c.y)<1e-9))throw new Error("bord gauche de pastille mal résolu");
    if(!(c.d>0))throw new Error("une pastille percée a un diamètre");
  }finally{S.holes=[];}
});
T("plans : une cote s'accroche à un trou d'empreinte, et le suit",()=>{
  /* La référence est (empreinte, rang du trou) : le connecteur bouge, la cote
     suit ; l'empreinte renommée, la cote est orpheline. */
  exCharger(1);
  const j=S.fps.find(f=>f.ref==="J2");
  j.holes=[{x:0,y:0,d:1.6},{x:3,y:0,d:2.2}];touch();
  try{
    const a=dfAccroches().find(p=>p.ref.type==="trou-fp"&&p.ref.fp==="J2"&&p.ref.i===1);
    if(!a||Math.abs(a.d-2.2)>1e-9)throw new Error("le trou 2 de J2 n'est pas proposé à l'accroche");
    const ref=dfNormRef(JSON.parse(JSON.stringify(a.ref)));
    if(JSON.stringify(ref)!==JSON.stringify(a.ref))throw new Error("référence mal relue : "+JSON.stringify(ref));
    const p0=dfResoudre(ref);
    if(!p0||Math.abs(p0.x-a.x)>1e-9||Math.abs(p0.d-2.2)>1e-9)throw new Error("trou mal résolu : "+JSON.stringify(p0));
    j.x+=2.5;touch();
    const p1=dfResoudre(ref);
    if(!p1||Math.abs(p1.x-p0.x-2.5)>1e-6)throw new Error("la cote n'a pas suivi le connecteur");
    if(dfRefTexte(ref)!=="J2, trou n° 2")throw new Error("nom de la référence : "+dfRefTexte(ref));
    if(dfResoudre({type:"trou-fp",fp:"J2",i:5})!==null)throw new Error("un rang absent doit rendre null");
    if(dfResoudre({type:"trou-fp",fp:"J99",i:0})!==null)throw new Error("une empreinte absente doit rendre null");
  }finally{delete j.holes;j.x-=2.5;touch();}
});
T("plans : cote orpheline — rouge, signalée, jamais fausse en silence",()=>{
  exCharger(1);
  const j=S.fps.find(f=>f.ref==="J2");
  S.holes=[mkHole(dfCoin().x+4,dfCoin().y+4,3.2)];
  const h=S.holes[0];
  try{
    const ia=dfAjouterCote({vue:"asmT/carte",type:"a",a:{type:"pastille",fp:"J2",pad:"2",ou:"c"},
                            b:{type:"contour",i:0},dx:3,dy:3});
    const id=dfAjouterCote({vue:"fab/carte",type:"d",a:{type:"trou",id:h.id},dx:6,dy:-6});
    let doc=dfDocument();
    const asm=doc.feuilles.find(f=>f.genre==="asmT"), fab=dfFab(doc);
    if(asm.cotes.some(c=>c.orph)||fab.cotes.some(c=>c.orph))throw new Error("rien d'orphelin au départ");
    if(dfCotesTxt(fab).indexOf("Ø3,20")<0)throw new Error("cote de diamètre : "+dfCotesTxt(fab));
    /* le repère renommé, le trou effacé : deux orphelines */
    j.ref="J99";S.holes=[];
    doc=dfDocument();
    const a2=doc.feuilles.find(f=>f.genre==="asmT"), f2=dfFab(doc);
    const oa=a2.cotes.find(c=>c.id===ia), of=f2.cotes.find(c=>c.id===id);
    if(!oa||!oa.orph||!of||!of.orph)throw new Error("les deux cotes doivent être orphelines");
    const t=a2.items.slice(oa.i0,oa.i1).find(it=>it.t==="t");
    if(!t||!/\(orpheline\)$/.test(t.s))throw new Error("texte de l'orpheline : "+(t&&t.s));
    if(JSON.stringify(t.c)!==JSON.stringify(DF_ROUGE))throw new Error("une orpheline s'écrit en rouge");
    if(!a2.items.slice(oa.i0,oa.i1).some(it=>it.t==="p"&&it.tirets))throw new Error("une orpheline se trace en tirets");
    if(!dfChercher(doc,"orpheline").length)throw new Error("l'orpheline doit se chercher");
    /* codage WinAnsi, lisible tel quel : la fonte embarquée a ses propres essais */
    const fo=S.dessin.fonte;S.dessin.fonte=false;
    try{if(dfLatin(dfPdfOctets(doc)).indexOf("\\(orpheline\\)")<0)throw new Error("l'orpheline doit figurer au PDF");}
    finally{S.dessin.fonte=fo;}
    /* le repère revenu, la cote reprend sa place et sa valeur */
    j.ref="J2";
    const a3=dfDocument().feuilles.find(f=>f.genre==="asmT");
    if(a3.cotes.find(c=>c.id===ia).orph)throw new Error("la référence revenue, la cote doit revivre");
  }finally{S.holes=[];}
});
T("plans : cotes, positions de vues et détails — aller-retour du document, bornes",()=>{
  exCharger(1);
  const c0=dfCoin();
  dfAjouterCote({vue:"fab/carte",type:"v",a:{type:"contour",i:0},b:{type:"bord",i:1,t:0.5},dx:-5,dy:0});
  dfAjouterCote({vue:"asmT/carte",type:"h",a:{type:"pastille",fp:"J2",pad:"1",ou:"g"},
                 b:{type:"pastille",fp:"J2",pad:"4",ou:"d"},dx:0,dy:6});
  dfPoserVueRepousser("fab/notes",31.2,42.6);
  const did=dfAjouterDetail({source:"fab/carte",forme:"rect",x:c0.x+5,y:c0.y+5,w:8,h:6,echelle:4});
  if(!did)throw new Error("détail refusé");
  dfPoserVueRepousser("det/"+did,40,150);
  const a=serialize();
  loadDoc(JSON.parse(a),true);
  if(serialize()!==a)throw new Error("l'aller-retour change le document");
  const c=dfCfg();
  if(c.cotes.length!==2||c.details.length!==1||!c.vues["fab/notes"]||!c.vues["det/"+did])
    throw new Error("perdu au rechargement : "+JSON.stringify(c));
  if(c.vues["fab/notes"].x!==30||c.vues["fab/notes"].y!==42.5)throw new Error("position non aimantée : "+JSON.stringify(c.vues["fab/notes"]));
  if(c.details[0].lettre!=="A"||c.details[0].echelle!==4)throw new Error("détail : "+JSON.stringify(c.details[0]));
  if(c.cotes[1].b.ou!=="d"||c.cotes[0].b.type!=="bord")throw new Error("références mal relues");
  /* ce qui ne tient pas debout est écarté, pas cru */
  S.dessin={cotes:[{id:1,vue:"fab/carte",type:"x",a:{type:"trou",id:1},b:{type:"trou",id:2}},
                   {id:2,vue:"fab/carte",type:"h",a:{type:"trou",id:"z"},b:{type:"trou",id:2}},
                   {id:3,vue:"<script>",type:"h",a:{type:"trou",id:1},b:{type:"trou",id:2}},
                   {id:4,vue:"fab/carte",type:"d",a:{type:"trou",id:1},dx:"9e9"},
                   {id:4,vue:"fab/carte",type:"d",a:{type:"trou",id:1}}],
            vues:{"fab/carte":{x:"a",y:1},"asmT/carte":{x:12,y:20},"x y":{x:1,y:1}},
            details:[{id:1,source:"det/2",x:0,y:0},{id:2,source:"fab/carte",x:1,y:2,r:-4,lettre:"a"},
                     {id:3,source:"fab/carte",x:1,y:2,forme:"rect",lettre:"A"}]};
  const n=dfCfg();
  if(n.cotes.length!==1||n.cotes[0].id!==4||n.cotes[0].dx!==1000)throw new Error("cotes : "+JSON.stringify(n.cotes));
  if(JSON.stringify(n.vues)!=='{"asmT/carte":{"x":12,"y":20}}')throw new Error("vues : "+JSON.stringify(n.vues));
  if(n.details.length!==2||n.details[0].r!==0.2||n.details[1].lettre!=="B")
    throw new Error("détails : "+JSON.stringify(n.details));
  /* une carte neuve n'hérite pas des cotes de l'ancienne ; le cartouche reste */
  S.dessin={societe:"ACME",cotes:[{id:1,vue:"fab/carte",type:"d",a:{type:"trou",id:1}}],vues:{"fab/notes":{x:1,y:1}}};
  const conf=global.confirm;global.confirm=()=>true;
  try{newDoc();}finally{global.confirm=conf;}
  const z=dfCfg();
  if(z.cotes.length||Object.keys(z.vues).length||z.societe!=="ACME")throw new Error("nouvelle carte : "+JSON.stringify(z));
  S.dessin=null;
});
T("plans : vue déplacée — aimantée, gardée dans le cadre et hors du cartouche",()=>{
  exCharger(1);
  const avant=JSON.stringify(dfDocument().feuilles.map(F=>F.items));
  dfPoserVueRepousser("asmT/carte",-80,9999);
  dfPoserVueRepousser("fab/percage",30.3,41.2);
  dfPoserVueRepousser("bom/nomenclature",9999,9999);
  const doc=dfDocument();
  for(const [g,cle] of [["asmT","asmT/carte"],["fab","fab/percage"],["bom","bom/nomenclature"]]){
    const F=doc.feuilles.find(f=>f.genre===g), v=F.vues.find(v=>v.cle===cle);
    if(!v||!v.place)throw new Error(cle+" n'a pas été posée");
    const b=dfBoiteVue(F,v), Z=dfZone(F), C=Z.cart;
    /* un tableau pleine largeur déborde de la demi-épaisseur de son trait */
    if(b.x1<Z.x1-1e-6||b.y1<Z.y1-1e-6||b.x2>Z.x2+0.5||b.y2>Z.y2+0.5)
      throw new Error(cle+" sort du cadre : "+JSON.stringify(b));
    if(b.x1<C.x+C.w&&b.x2>C.x&&b.y1<C.y+C.h&&b.y2>C.y)throw new Error(cle+" recouvre le cartouche");
  }
  const F=dfFab(doc), b=dfBoiteVue(F,F.vues.find(v=>v.cle==="fab/percage"));
  if(Math.abs(b.x1-30)>1e-6||Math.abs(b.y1-40)>1e-6)throw new Error("aimant de 2,5 mm : "+b.x1+", "+b.y1);
  /* la recherche suit la vue : U1 surligné sur la vue déplacée */
  const asm=doc.feuilles.findIndex(f=>f.genre==="asmT"), A=doc.feuilles[asm];
  const bv=dfBoiteVue(A,A.vues.find(v=>v.cle==="asmT/carte"));
  const u1=dfChercher(doc,"u1").find(h=>h.p===asm&&h.cat==="repere");
  if(!u1||u1.box.x1<bv.x1||u1.box.x2>bv.x2||u1.box.y1<bv.y1||u1.box.y2>bv.y2)throw new Error("U1 n'a pas suivi sa vue");
  if(!A.signets.every(s=>s.x>=bv.x1&&s.x<=bv.x2&&s.y>=bv.y1&&s.y<=bv.y2))throw new Error("signets restés en place");
  /* replacer : exactement la disposition calculée */
  dfReplacer();
  if(JSON.stringify(dfDocument().feuilles.map(F=>F.items))!==avant)throw new Error("« replacer » ne rend pas la disposition calculée");
  S.dessin=null;
});
T("plans : vue de détail — échelle, découpe à la fenêtre, repère et cotes",()=>{
  exCharger(1);
  const c0=dfCoin(), cx=c0.x+2, cy=c0.y+2;
  S.holes=[mkHole(cx-1.5,cy,1),mkHole(cx+2.5,cy,1)];
  try{
    const id=dfAjouterDetail({source:"fab/carte",forme:"cercle",x:cx,y:cy,r:5,echelle:5});
    let doc=dfDocument(), F=dfFab(doc);
    const v=F.vues.find(v=>v.cle==="det/"+id);
    if(!v)throw new Error("détail absent du plan de fabrication");
    const it=F.items.slice(v.i0,v.i1);
    if(!it.some(t=>t.t==="t"&&t.s==="DÉTAIL A — ÉCHELLE 5:1"))throw new Error("étiquette du détail absente");
    const mere=F.vues.find(u=>u.cle==="fab/carte");
    if(!F.items.slice(mere.i0,mere.i1).some(t=>t.t==="t"&&t.s==="A"&&t.cat==="detail"))throw new Error("repère A absent de la vue mère");
    /* les trous à leur vraie taille, à l'échelle 5:1 : Ø1 → r 2,5 ; 4 mm → 20 mm */
    const P=(x,y)=>{const p=v.V.T(x,y);return {x:p.x+v.dx,y:p.y+v.dy};};
    const trous=it.filter(c=>c.t==="c"&&Math.abs(c.r-2.5)<1e-9);
    if(trous.length!==2)throw new Error(trous.length+" trou(s) à 5:1");
    if(Math.abs(Math.hypot(trous[1].x-trous[0].x,trous[1].y-trous[0].y)-20)>1e-6)throw new Error("échelle fausse");
    /* découpe : rien ne dépasse la fenêtre (rayon 25 mm), et le contour de
       carte, coupé, s'arrête sur son bord */
    const O=P(cx,cy);
    let surBord=0;
    for(const x of it){
      if(x.t==="p")for(const pts of x.sp)for(const p of pts){
        const r=Math.hypot(p.x-O.x,p.y-O.y);
        if(r>25+x.lw/2+1e-6)throw new Error("objet hors de la fenêtre : r = "+r);
        if(Math.abs(r-25)<0.05)surBord++;
      }
    }
    if(surBord<2)throw new Error("le contour n'est pas coupé à la fenêtre");
    const Z=dfZone(F), b=dfBoiteVue(F,v), C=Z.cart;
    if(b.x1<Z.x1-1e-6||b.x2>Z.x2+1e-6||b.y1<Z.y1-1e-6||b.y2>Z.y2+1e-6)throw new Error("détail hors du cadre");
    if(b.x1<C.x+C.w&&b.x2>C.x&&b.y1<C.y+C.h&&b.y2>C.y)throw new Error("détail sur le cartouche");
    /* une cote sur le détail : la valeur réelle, une longueur de feuille ×5 */
    const cid=dfAjouterCote({vue:"det/"+id,type:"h",a:{type:"trou",id:S.holes[0].id},
                             b:{type:"trou",id:S.holes[1].id},dx:0,dy:-14});
    F=dfFab(dfDocument());
    const e=F.cotes.find(c=>c.id===cid), cote=F.items.slice(e.i0,e.i1);
    const t=cote.find(x=>x.t==="t");
    if(!t||t.s!=="4,00")throw new Error("cote du détail : "+(t&&t.s));
    const ligne=cote.filter(x=>x.t==="p"&&x.sp[0].length===2&&Math.abs(x.sp[0][0].y-x.sp[0][1].y)<1e-9&&Math.abs(x.lw-0.18)<1e-9);
    if(!ligne.length||Math.abs(Math.abs(ligne[0].sp[0][1].x-ligne[0].sp[0][0].x)-20)>1e-6)throw new Error("ligne de cote du détail : 20 mm attendus");
    /* le détail effacé emporte ses cotes */
    dfSupprimerDetail(id);
    if(dfCfg().cotes.length||dfCfg().details.length)throw new Error("le détail doit partir avec ses cotes");
  }finally{S.holes=[];S.dessin=null;}
});
T("plans : PDF toujours produit — cotes, vues déplacées, détails, toutes feuilles",()=>{
  exCharger(1);
  S.dessin={feuilles:dfToutes(),fonte:false};   // codage WinAnsi lisible tel quel
  const c0=dfCoin();
  dfAjouterCote({vue:"fab/carte",type:"h",a:{type:"contour",i:0},b:{type:"contour",i:1},dx:0,dy:-20});
  dfAjouterCote({vue:"cu0/carte",type:"v",a:{type:"pastille",fp:"J2",pad:"1",ou:"c"},b:{type:"pastille",fp:"J2",pad:"4",ou:"c"},dx:-8,dy:0});
  dfAjouterCote({vue:"asmT/carte",type:"r",a:{type:"pastille",fp:"J2",pad:"1",ou:"c"},dx:5,dy:-5});
  /* une orpheline : son trou effacé après la pose */
  S.holes=[mkHole(c0.x+3,c0.y+3,2)];
  dfAjouterCote({vue:"asmT/carte",type:"h",a:{type:"trou",id:S.holes[0].id},b:{type:"contour",i:0},dx:0,dy:5});
  S.holes=[];
  dfAjouterDetail({source:"asmT/carte",forme:"rect",x:c0.x+6,y:c0.y+6,w:10,h:8,echelle:3});
  dfAjouterDetail({source:"cu0/carte",forme:"cercle",x:c0.x+10,y:c0.y+10,r:4,echelle:10});
  dfPoserVueRepousser("fab/empilage",20,150);
  try{
    const doc=dfDocument();
    const t=dfLatin(dfPdfOctets(doc));
    if(!t.startsWith("%PDF-1.4")||!/%%EOF\n$/.test(t))throw new Error("PDF mal formé");
    const sx=+(/startxref\n(\d+)\n%%EOF/.exec(t)||[])[1];
    const n=+/^xref\n0 (\d+)\n/.exec(t.slice(sx))[1];
    const lignes=t.slice(sx).split("\n").slice(2);
    for(let i=1;i<n;i++)if(!t.startsWith(i+" 0 obj\n",+lignes[i].slice(0,10)))throw new Error("xref fausse, objet "+i);
    if(t.indexOf("(D\\311TAIL A \\227 \\311CHELLE 3:1) Tj")<0)throw new Error("étiquette du détail A absente du PDF");
    if(t.indexOf("(D\\311TAIL B \\227 \\311CHELLE 10:1) Tj")<0)throw new Error("étiquette du détail B absente du PDF");
    if(!/\(R0,\d\d\) Tj/.test(t))throw new Error("cote de rayon absente du PDF");
    if(t.indexOf("\\(orpheline\\)")<0)throw new Error("cote orpheline absente du PDF");
    if(t.indexOf("0.82 0.08 0.08 rg")<0)throw new Error("l'orpheline doit être rouge au PDF");
    if(doc.feuilles.length!==1+1+1+S.cu)throw new Error("feuilles : "+doc.feuilles.length);
  }finally{S.dessin=null;}
});
/* Un détail posé sur une autre feuille : il y est seul, et les deux feuilles
   se renvoient l'une à l'autre ; sa feuille décochée, il revient chez sa
   vue mère, sans renvoi. */
T("plans : vue de détail sur une autre feuille — renvois, repli, annulation",()=>{
  exCharger(1);
  S.dessin={fonte:false};                       // codage WinAnsi lisible tel quel
  const c0=dfCoin(), txt=(F,v)=>F.items.slice(v.i0,v.i1).filter(t=>t.t==="t"&&!t.cache).map(t=>t.s);
  try{
    const n=dfNormDetails([{id:1,source:"fab/carte",x:0,y:0,feuille:"<x>"},{id:2,source:"fab/carte",x:0,y:0,feuille:"cu3"},
                           {id:3,source:"fab/carte",x:0,y:0,feuille:["fab"]}]);
    if(n.length!==3||n[0].feuille!==undefined||n[1].feuille!=="cu3"||n[2].feuille!==undefined)
      throw new Error("feuille mal bornée : "+JSON.stringify(n));
    const id=dfAjouterDetail({source:"fab/carte",forme:"cercle",x:c0.x+3,y:c0.y+3,r:4,echelle:5}), cle="det/"+id;
    if(dfFeuilleDetail(id,"zz")!==false)throw new Error("une feuille inconnue doit être refusée");
    dfPoserVueRepousser(cle,40,150);
    if(!dfFeuilleDetail(id,"asmT"))throw new Error("feuille refusée");
    if(dfCfg().vues[cle])throw new Error("la place d'avant ne vaut plus sur l'autre feuille");
    let doc=dfDocument();
    const nf=doc.feuilles.findIndex(F=>F.genre==="fab")+1, na=doc.feuilles.findIndex(F=>F.genre==="asmT")+1;
    let F=dfFab(doc);
    const A=doc.feuilles[na-1];
    if(F.vues.some(v=>v.cle===cle)||!A.vues.some(v=>v.cle===cle))throw new Error("le détail doit être sur l'assemblage, pas sur la fabrication");
    const mere=txt(F,F.vues.find(v=>v.cle==="fab/carte"));
    if(mere.indexOf("A")<0||mere.indexOf("FEUILLE "+na)<0)throw new Error("renvoi absent de la vue mère : "+mere.filter(s=>/FEUILLE/.test(s)));
    if(txt(A,A.vues.find(v=>v.cle===cle)).indexOf("DÉTAIL A — ÉCHELLE 5:1 — VOIR FEUILLE "+nf)<0)throw new Error("étiquette sans renvoi");
    const pdf=dfLatin(dfPdfOctets(doc));
    if(pdf.indexOf("(FEUILLE "+na+") Tj")<0||pdf.indexOf("VOIR FEUILLE "+nf+") Tj")<0)throw new Error("renvois absents du PDF");
    /* les deux feuilles se tiennent : un glisser refait tout le document */
    const c=dfCfg();
    if(dfGenreVue(c,cle)!==null||dfGenreVue(c,"fab/carte")!==null||dfGenreVue(c,"asmT/carte")!==null||dfGenreVue(c,"bom~1/bom")!=="bom")
      throw new Error("dfGenreVue doit refaire tout le document");
    /* le volet : la feuille du détail choisi */
    DF.doc=doc;DF.sel={genre:"vue",cle};
    const h=dfHtmlFeuilleDetail(c);
    if(h.indexOf('data-op="detFeuille"')<0||h.indexOf('value="asmT" selected')<0||h.indexOf('value="cu0"')<0)throw new Error("volet : "+h);
    /* retour sur la feuille de la vue mère : une étape d'annulation */
    dfFeuilleDetail(id,"");
    if(dfCfg().details[0].feuille!==undefined)throw new Error("la feuille doit s'effacer");
    undo();
    if(dfCfg().details[0].feuille!=="asmT")throw new Error("Ctrl+Z doit rendre la feuille");
    /* l'assemblage décoché : le détail revient chez sa mère, sans renvoi */
    dfRegler("asmT",false);
    doc=dfDocument();F=dfFab(doc);
    const v=F.vues.find(v=>v.cle===cle);
    if(!v||txt(F,v).indexOf("DÉTAIL A — ÉCHELLE 5:1")<0)throw new Error("le détail doit revenir sur la fabrication");
    if(doc.feuilles.some(G=>G.items.some(t=>t.t==="t"&&!t.cache&&/FEUILLE/.test(t.s)&&t.cat==="detail")))throw new Error("un renvoi reste sans feuille");
  }finally{DF.sel=null;DF.doc=null;S.dessin=null;}
});
T("plans : outils de la fenêtre — cote posée à la souris, glissée, effacée, annulée",()=>{
  exCharger(1);
  const c0=dfCoin();
  S.holes=[mkHole(c0.x+5,c0.y+5,3.2),mkHole(c0.x+25,c0.y+5,3.2)];
  dfOuvrir();
  try{
    DF.page=0;
    let F=DF.doc.feuilles[0];
    const v=F.vues.find(v=>v.cle==="fab/carte"), P=dfVersFeuille(v);
    const a=P(S.holes[0].x,S.holes[0].y), b=P(S.holes[1].x,S.holes[1].y);
    dfChoisirOutil("h");
    dfClicFeuille(F,a.x+0.3,a.y-0.2,1.5);
    dfClicFeuille(F,b.x-0.2,b.y+0.3,1.5);
    if(DF.clics.length!==2)throw new Error("deux points accrochés attendus");
    const id=dfClicFeuille(F,(a.x+b.x)/2,a.y-12,1.5);
    let c=dfCfg().cotes;
    if(!id||c.length!==1||c[0].a.type!=="trou"||c[0].b.id!==S.holes[1].id)throw new Error("cote : "+JSON.stringify(c));
    F=DF.doc.feuilles[0];
    if(dfCotesTxt(F).indexOf("20,00")<0)throw new Error("valeur posée : "+dfCotesTxt(F));
    /* sélection, glisser de 5 mm vers le haut */
    dfChoisirOutil("sel");
    const e=F.cotes.find(x=>x.id===id), t=F.items.slice(e.i0,e.i1).find(x=>x.t==="t");
    const h=dfClicFeuille(F,t.x,t.y-1,1.5);
    if(!h||h.genre!=="cote"||h.id!==id)throw new Error("la cote doit se choisir au clic : "+JSON.stringify(h));
    if(dfSurSvg(F).indexOf('class="df-c on"')<0)throw new Error("sélection non montrée");
    dfGlisser(t.x,t.y-6);
    if(!dfLacher())throw new Error("glisser non retenu");
    c=dfCfg().cotes;
    if(Math.abs(c[0].dy-(-12-5))>1e-6)throw new Error("cote non déplacée : "+c[0].dy);
    /* Suppr efface, Ctrl+Z rend */
    DF.sel={genre:"cote",id};
    if(!dfOutilsTouche({key:"Delete",target:{tagName:"DIV"}})||dfCfg().cotes.length)throw new Error("Suppr n'efface pas la cote");
    dfOutilsTouche({key:"z",ctrlKey:true,target:{tagName:"DIV"}});
    if(dfCfg().cotes.length!==1)throw new Error("Ctrl+Z ne rend pas la cote");
    /* un détail tracé à la souris : centre puis rayon */
    dfChoisirOutil("detC");
    F=DF.doc.feuilles[0];
    const v2=F.vues.find(v=>v.cle==="fab/carte"), P2=dfVersFeuille(v2);
    const o=P2(c0.x+5,c0.y+5), r=P2(c0.x+8,c0.y+5);
    dfClicFeuille(F,o.x,o.y,1.5);
    const did=dfClicFeuille(F,r.x,r.y,1.5);
    const d=dfCfg().details[0];
    if(!did||!d||Math.abs(d.r-3)>1e-6||Math.abs(d.x-(c0.x+5))>1e-6||d.echelle!==DF.ech)throw new Error("détail : "+JSON.stringify(d));
    /* une vue glissée : la position est enregistrée, aimantée */
    F=DF.doc.feuilles[0];
    const vd=F.vues.find(v=>v.cle==="det/"+did), bd=dfBoiteVue(F,vd);
    dfClicFeuille(F,(bd.x1+bd.x2)/2,(bd.y1+bd.y2)/2,1.5);
    if(!DF.sel||DF.sel.cle!=="det/"+did)throw new Error("le détail doit se choisir : "+JSON.stringify(DF.sel));
    dfGlisser((bd.x1+bd.x2)/2+10.4,(bd.y1+bd.y2)/2+3.1);
    dfLacher();
    const p=dfCfg().vues["det/"+did];
    if(!p||p.x%DF_GRILLE||p.y%DF_GRILLE)throw new Error("position du détail : "+JSON.stringify(p));
    /* Échap : d'abord le geste en cours, puis l'outil, et la fenêtre reste ouverte */
    dfChoisirOutil("v");
    dfClicFeuille(F,a.x,a.y,1.5);
    if(!dfOutilsTouche({key:"Escape",target:{tagName:"DIV"}})||DF.clics.length)throw new Error("Échap doit défaire le clic");
    if(!dfOutilsTouche({key:"Escape",target:{tagName:"DIV"}})||DF.outil!=="sel")throw new Error("Échap doit rendre la sélection");
    if(dfOutilsTouche({key:"Delete",target:{tagName:"INPUT"}}))throw new Error("Suppr dans un champ reste au champ");
  }finally{dfChoisirOutil("sel");DF.sel=null;dfFermer();S.holes=[];S.dessin=null;}
});

/* ---------- cote angulaire, chaînes, ordonnées, tolérances, vues qui s'écartent ---------- */
/* Les textes d'une cote posée, dans l'ordre où elle les dessine. */
function dfTxtCote(F,id){
  const e=F.cotes.find(c=>c.id===id);
  if(!e)throw new Error("cote "+id+" absente de la feuille");
  return F.items.slice(e.i0,e.i1).filter(it=>it.t==="t").map(it=>it.s);
}
/* La fenêtre ouverte sur la carte du moment : sans feuilles ni accroches
   d'un essai précédent (la fenêtre les refait d'ordinaire après 180 ms). */
function dfOuvrirNeuf(){DF.doc=null;DF.acc=null;dfOuvrir();}
/* Un trapèze connu : le côté 3 (du sommet 3 au sommet 0) monte à 45° du
   côté 0 ; la droite du côté 1 coupe celle du côté 3 à 45° aussi. */
function dfTrapeze(){
  const c=dfCoin(), x=c.x, y=c.y;
  plateauPoser([{x,y},{x:x+40,y},{x:x+40,y:y+20},{x:x+20,y:y+20}]);
  return {x,y};
}
T("plans : cote angulaire — trois points ou deux arêtes, valeur exacte, elle suit le contour",()=>{
  exCharger(1);
  const o=dfTrapeze();
  try{
    const i3=dfAjouterCote({vue:"fab/carte",type:"ang",s:{type:"contour",i:0},a:{type:"contour",i:1},
                            b:{type:"contour",i:3},dx:12,dy:5});
    const i2=dfAjouterCote({vue:"fab/carte",type:"ang",a:{type:"bord",i:1,t:0.5},b:{type:"bord",i:3,t:0.5},dx:-4,dy:-9});
    if(!i3||!i2)throw new Error("cote angulaire refusée");
    const c=dfCfg().cotes;
    if(Math.abs(dfMesurer(c[0]).v-45)>1e-9)throw new Error("trois points : "+dfMesurer(c[0]).v+"° au lieu de 45°");
    const g=dfAngle(c[1]);
    if(!g||Math.abs(g.v-45)>1e-9||Math.abs(g.s.x-(o.x+40))>1e-9||Math.abs(g.s.y-(o.y+40))>1e-9)
      throw new Error("deux arêtes : sommet et angle faux "+JSON.stringify(g&&{s:g.s,v:g.v}));
    let F=dfFab(dfDocument());
    if(JSON.stringify(dfTxtCote(F,i3))!=='["45,0°"]'||JSON.stringify(dfTxtCote(F,i2))!=='["45,0°"]')
      throw new Error("valeurs : "+dfTxtCote(F,i3)+" / "+dfTxtCote(F,i2));
    /* l'arc : centré au sommet, du rayon où on l'a posé (13 mm de feuille) */
    const v=F.vues.find(v=>v.cle==="fab/carte"), S0=dfVersFeuille(v)(o.x,o.y), e=F.cotes.find(k=>k.id===i3);
    const arc=F.items.slice(e.i0,e.i1).find(it=>it.t==="p"&&it.sp[0].length>8);
    if(!arc||arc.sp[0].some(p=>Math.abs(Math.hypot(p.x-S0.x,p.y-S0.y)-13)>1e-6))throw new Error("arc mal placé");
    if(F.items.slice(e.i0,e.i1).filter(it=>it.t==="p"&&it.plein!=null).length!==2)throw new Error("deux flèches attendues");
    /* posée dans l'angle opposé par le sommet : l'arc y passe, même valeur */
    const io=dfAjouterCote({vue:"fab/carte",type:"ang",s:{type:"contour",i:0},a:{type:"contour",i:1},b:{type:"contour",i:3},dx:-8,dy:-3});
    F=dfFab(dfDocument());
    const eo=F.cotes.find(k=>k.id===io), bis={x:Math.cos(Math.PI/8),y:Math.sin(Math.PI/8)};
    const arcO=F.items.slice(eo.i0,eo.i1).find(it=>it.t==="p"&&it.sp[0].length>8);
    if(dfTxtCote(F,io)[0]!=="45,0°"||arcO.sp[0].some(p=>(p.x-S0.x)*bis.x+(p.y-S0.y)*bis.y>-1e-6))throw new Error("angle opposé par le sommet");
    dfSupprimerCote(io);
    /* le sommet 3 glisse : les deux cotes suivent */
    S.board.pts[3]={x:o.x+10,y:o.y+20};boardChanged();
    F=dfFab(dfDocument());
    if(dfTxtCote(F,i3)[0]!=="63,4°")throw new Error("après déplacement : "+dfTxtCote(F,i3));
    /* un sommet en moins : la cote de trois points devient orpheline, l'autre
       tient toujours (côté 3 → côté 2 renuméroté : on vérifie qu'elle se
       mesure encore, sans rien en dire de plus) */
    plateauPoser([{x:o.x,y:o.y},{x:o.x+40,y:o.y},{x:o.x+40,y:o.y+20}]);
    F=dfFab(dfDocument());
    const t=dfTxtCote(F,i3);
    if(!F.cotes.find(k=>k.id===i3).orph||t[0]!=="63,4° (orpheline)")throw new Error("orpheline : "+t);
    /* deux arêtes parallèles : pas de sommet, rien à coter */
    dfTrapeze();
    if(dfAngle({a:{type:"bord",i:0,t:0.5},b:{type:"bord",i:2,t:0.5}}))throw new Error("arêtes parallèles acceptées");
  }finally{S.dessin=null;}
});
T("plans : cote angulaire posée à la souris — sommet et deux points, puis deux arêtes",()=>{
  exCharger(1);
  const o=dfTrapeze();
  dfOuvrirNeuf();
  try{
    DF.page=0;
    let F=DF.doc.feuilles[0];
    const P=dfVersFeuille(F.vues.find(v=>v.cle==="fab/carte"));
    const s=P(o.x,o.y), a=P(o.x+40,o.y), b=P(o.x+20,o.y+20);
    dfChoisirOutil("ang");
    dfClicFeuille(F,s.x+0.2,s.y-0.2,1.5);dfClicFeuille(F,a.x,a.y,1.5);dfClicFeuille(F,b.x,b.y,1.5);
    if(DF.clics.length!==3)throw new Error("trois points accrochés attendus : "+DF.clics.length);
    if(dfSurSvg(F).indexOf("df-el on")<0)throw new Error("l'arc doit se voir avant d'être posé");
    const id=dfClicFeuille(F,s.x+15,s.y+4,1.5);
    const c=dfCfg().cotes.find(k=>k.id===id);
    if(!c||c.type!=="ang"||c.s.type!=="contour"||c.s.i!==0||c.a.i!==1||c.b.i!==3||c.b.type!=="contour"||Math.abs(c.dx-15)>1e-6)throw new Error("cote : "+JSON.stringify(c));
    /* deux arêtes : cliquées loin de leurs sommets */
    F=DF.doc.feuilles[0];
    const m0=P(o.x+30,o.y), m3=P(o.x+5,o.y+5), m2=P(o.x+30,o.y+20);
    dfChoisirOutil("ang");
    dfClicFeuille(F,m0.x,m0.y+0.3,1.5);
    if(!DF.clics.length||DF.clics[0].ref.type!=="bord")throw new Error("la première arête n'est pas prise : "+DF.msg);
    dfClicFeuille(F,m2.x,m2.y,1.5);
    if(DF.clics.length!==1)throw new Error("une arête parallèle doit être refusée");
    dfClicFeuille(F,m3.x,m3.y,1.5);
    const id2=dfClicFeuille(F,s.x+12,s.y+6,1.5);
    const c2=dfCfg().cotes.find(k=>k.id===id2);
    if(!c2||c2.s||c2.a.type!=="bord"||c2.b.i!==3)throw new Error("cote sur arêtes : "+JSON.stringify(c2));
    if(dfTxtCote(DF.doc.feuilles[0],id2)[0]!=="45,0°")throw new Error("valeur : "+dfTxtCote(DF.doc.feuilles[0],id2));
  }finally{dfChoisirOutil("sel");DF.sel=null;dfFermer();S.dessin=null;}
});
T("plans : cotes en chaîne — une seule ligne, elles suivent le composant, une référence perdue n'en touche qu'une",()=>{
  exCharger(1);
  const j=S.fps.find(f=>f.ref==="J2"), q=padsWorld(j).find(p=>String(p.n)==="1");
  S.holes=[mkHole(q.x-10,q.y+1,3.2),mkHole(q.x+25,q.y-1,3.2)];
  const [h0,h1]=S.holes;
  try{
    /* posés dans le désordre : la chaîne range ses points dans le sens coté */
    const id=dfAjouterCote({vue:"fab/carte",type:"ch",sens:"h",dx:0,dy:-12,
      pts:[{type:"trou",id:h1.id},{type:"trou",id:h0.id},{type:"pastille",fp:"J2",pad:"1",ou:"c"}]});
    if(!id)throw new Error("chaîne refusée");
    let F=dfFab(dfDocument());
    if(JSON.stringify(dfTxtCote(F,id))!=='["10,00","25,00"]')throw new Error("valeurs : "+dfTxtCote(F,id));
    const lignes=F2=>{const e=F2.cotes.find(k=>k.id===id);
      return F2.items.slice(e.i0,e.i1).filter(it=>it.t==="p"&&Math.abs(it.lw-0.18)<1e-9&&it.sp[0].length===2);};
    const L=lignes(F);
    if(L.length!==2||Math.abs(L[0].sp[0][0].y-L[1].sp[0][0].y)>1e-9)throw new Error("les cotes d'une chaîne s'alignent sur une ligne");
    /* le connecteur bouge de 2,5 mm : les deux valeurs suivent */
    j.x+=2.5;
    F=dfFab(dfDocument());
    if(JSON.stringify(dfTxtCote(F,id))!=='["12,50","22,50"]')throw new Error("après déplacement : "+dfTxtCote(F,id));
    /* le second trou effacé : sa cote seule devient orpheline, à sa dernière place */
    S.holes=[h0];
    F=dfFab(dfDocument());
    const e=F.cotes.find(k=>k.id===id), t=F.items.slice(e.i0,e.i1).filter(it=>it.t==="t");
    if(e.orph!==1)throw new Error("une seule valeur orpheline attendue : "+e.orph);
    if(t[0].s!=="12,50"||t[0].c!==0||t[1].s!=="22,50 (orpheline)"||JSON.stringify(t[1].c)!==JSON.stringify(DF_ROUGE))
      throw new Error("chaîne à moitié orpheline : "+t.map(x=>x.s+" "+JSON.stringify(x.c)));
  }finally{S.holes=[];S.dessin=null;}
});
T("plans : cotes en chaîne posées à la souris — points, puis un clic hors accroche",()=>{
  exCharger(1);
  const c0=dfCoin();
  S.holes=[mkHole(c0.x+5,c0.y+5,3.2),mkHole(c0.x+15,c0.y+5.5,3.2),mkHole(c0.x+32,c0.y+4.5,3.2)];
  dfOuvrirNeuf();
  try{
    DF.page=0;
    const F=DF.doc.feuilles[0], v=F.vues.find(v=>v.cle==="fab/carte"), P=dfVersFeuille(v), b=dfBoiteVue(F,v);
    dfChoisirOutil("ch");DF.sens="h";
    for(const h of S.holes){const p=P(h.x,h.y);dfClicFeuille(F,p.x+0.2,p.y+0.1,1.5);}
    if(DF.clics.length!==3)throw new Error("trois points attendus : "+DF.clics.length+" "+DF.msg);
    const p0=P(S.holes[0].x,S.holes[0].y);
    /* l'aperçu suit la souris, puis la ligne se pose au-dessus de la carte */
    DF.souris={X:p0.x,Y:b.y1-6};
    if(dfSurSvg(F).indexOf("df-el-t")<0)throw new Error("l'aperçu doit montrer les valeurs");
    const id=dfClicFeuille(F,p0.x,b.y1-6,1.5);
    const c=dfCfg().cotes.find(k=>k.id===id);
    if(!c||c.type!=="ch"||c.pts.length!==3||c.sens!=="h"||Math.abs(c.dy-(b.y1-6-p0.y))>1e-6)throw new Error("chaîne : "+JSON.stringify(c));
    if(JSON.stringify(dfTxtCote(DF.doc.feuilles[0],id))!=='["10,00","17,00"]')throw new Error("valeurs : "+dfTxtCote(DF.doc.feuilles[0],id));
    /* Entrée clôt la chaîne à la souris */
    dfChoisirOutil("ch");DF.sens="v";
    const F2=DF.doc.feuilles[0];
    for(const h of S.holes.slice(0,2)){const p=P(h.x,h.y);dfClicFeuille(F2,p.x,p.y,1.5);}
    DF.souris={X:b.x1-8,Y:p0.y};
    if(!dfOutilsTouche({key:"Enter",target:{tagName:"DIV"}}))throw new Error("Entrée doit poser la chaîne");
    const c2=dfCfg().cotes[1];
    if(!c2||c2.sens!=="v"||dfTxtCote(DF.doc.feuilles[0],c2.id)[0]!=="0,50")throw new Error("chaîne verticale : "+JSON.stringify(c2));
  }finally{dfChoisirOutil("sel");DF.sel=null;DF.sens="h";dfFermer();S.holes=[];S.dessin=null;}
});
T("plans : cotes d'ordonnée — depuis l'origine des fichiers de fabrication, ou d'un point accroché",()=>{
  exCharger(1);
  const o=gOrigin();
  S.holes=[mkHole(o.x+10,o.y-5,3.2),mkHole(o.x+30,o.y-15,3.2)];
  const fo=S.fabOrigin, so=S.origin;
  try{
    const ref=S.holes.map(h=>({type:"trou",id:h.id}));
    const ix=dfAjouterCote({vue:"fab/carte",type:"ord",sens:"h",o:{type:"origine"},pts:ref,dx:0,dy:9});
    const iy=dfAjouterCote({vue:"fab/carte",type:"ord",sens:"v",o:{type:"origine"},pts:ref,dx:-9,dy:0});
    let F=dfFab(dfDocument());
    if(JSON.stringify(dfTxtCote(F,ix))!=='["0","10,00","30,00"]')throw new Error("abscisses : "+dfTxtCote(F,ix));
    /* Y vers le haut, comme les Gerber : le trou le plus haut a la plus grande ordonnée */
    if(JSON.stringify(dfTxtCote(F,iy))!=='["15,00","5,00","0"]')throw new Error("ordonnées : "+dfTxtCote(F,iy));
    /* les abscisses se lisent debout, au bout de lignes de rappel verticales */
    const e=F.cotes.find(k=>k.id===ix), it=F.items.slice(e.i0,e.i1);
    if(!it.filter(x=>x.t==="t").every(x=>x.rot===90))throw new Error("abscisses : texte debout attendu");
    if(it.filter(x=>x.t==="p").length!==3)throw new Error("une ligne de rappel par valeur");
    /* l'origine des fichiers passe à l'origine utilisateur : les cotes suivent */
    S.origin={x:o.x+10,y:o.y-5};S.fabOrigin=true;
    F=dfFab(dfDocument());
    if(JSON.stringify(dfTxtCote(F,ix))!=='["0","0,00","20,00"]')throw new Error("depuis l'origine utilisateur : "+dfTxtCote(F,ix));
    S.fabOrigin=fo;S.origin=so;
    /* origine accrochée : le premier trou ; le second perdu devient seul orphelin */
    const io=dfAjouterCote({vue:"fab/carte",type:"ord",sens:"h",o:ref[0],pts:[ref[1]],dx:0,dy:-20});
    F=dfFab(dfDocument());
    if(JSON.stringify(dfTxtCote(F,io))!=='["0","20,00"]')throw new Error("origine accrochée : "+dfTxtCote(F,io));
    S.holes=[S.holes[0]];
    F=dfFab(dfDocument());
    if(F.cotes.find(k=>k.id===io).orph!==1||dfTxtCote(F,io)[1]!=="20,00 (orpheline)")throw new Error("orpheline : "+dfTxtCote(F,io));
    /* à la souris : origine des fichiers, deux points, un clic hors accroche */
    S.holes=[mkHole(o.x+10,o.y-5,3.2),mkHole(o.x+30,o.y-15,3.2)];
    dfOuvrirNeuf();
    try{
      DF.page=0;
      const G=DF.doc.feuilles[0], v=G.vues.find(v=>v.cle==="fab/carte"), P=dfVersFeuille(v), b=dfBoiteVue(G,v);
      dfChoisirOutil("ord");DF.origFab=true;DF.sens="h";
      for(const h of S.holes){const p=P(h.x,h.y);dfClicFeuille(G,p.x,p.y,1.5);}
      const id=dfClicFeuille(G,P(o.x,o.y).x,b.y2+6,1.5);
      const c=dfCfg().cotes.find(k=>k.id===id);
      if(!c||c.type!=="ord"||c.o.type!=="origine"||c.pts.length!==2)throw new Error("ordonnée à la souris : "+JSON.stringify(c));
      if(JSON.stringify(dfTxtCote(DF.doc.feuilles[0],id))!=='["0","10,00","30,00"]')throw new Error("valeurs : "+dfTxtCote(DF.doc.feuilles[0],id));
    }finally{dfChoisirOutil("sel");DF.sel=null;DF.origFab=false;dfFermer();}
  }finally{S.fabOrigin=fo;S.origin=so;S.holes=[];S.dessin=null;}
});
T("plans : tolérances portées sur la cote — écran, PDF cherchable",()=>{
  exCharger(1);
  const c0=dfCoin();
  S.holes=[mkHole(c0.x+5,c0.y+5,3.2),mkHole(c0.x+15,c0.y+5,3.2)];
  S.dessin={fonte:false};                     // codage WinAnsi lisible tel quel
  const a={type:"trou",id:S.holes[0].id}, b={type:"trou",id:S.holes[1].id};
  try{
    const poser=(tol,dy)=>dfAjouterCote({vue:"fab/carte",type:"h",a,b,dx:0,dy,tol});
    const sym=poser({genre:"sym",sup:-0.1},-6), asym=poser({genre:"asym",sup:0.1,inf:-0.05},-12),
          lim=poser({genre:"lim",sup:-0.05,inf:0.1},-18), ref=poser({genre:"ref"},-24),
          base=poser({genre:"base"},-30), fin=poser({genre:"sym",sup:0.005},-36);
    const ang=dfAjouterCote({vue:"fab/carte",type:"d",a,dx:6,dy:6,tol:{genre:"asym",sup:0.1,inf:0}});
    const c=dfCfg().cotes;
    if(c[0].tol.sup!==0.1||c[2].tol.sup!==0.1||c[2].tol.inf!==-0.05)throw new Error("écarts mal rangés : "+JSON.stringify(c.map(k=>k.tol)));
    const doc=dfDocument(), F=dfFab(doc), J=id=>JSON.stringify(dfTxtCote(F,id));
    if(J(sym)!=='["10,00 ±0,10"]')throw new Error("symétrique : "+J(sym));
    if(J(asym)!=='["10,00","+0,10","−0,05"]')throw new Error("asymétrique : "+J(asym));
    if(J(lim)!=='["10,10","9,95"]')throw new Error("limites : "+J(lim));
    if(J(ref)!=='["(10,00)"]')throw new Error("référence : "+J(ref));
    if(J(base)!=='["10,00"]')throw new Error("exacte : "+J(base));
    if(J(fin)!=='["10,00 ±0,005"]')throw new Error("écart fin : "+J(fin));
    if(J(ang)!=='["Ø3,20","+0,10","0"]')throw new Error("diamètre tolérancé : "+J(ang));
    /* les écarts superposés : plus petits, l'un au-dessus de l'autre */
    const e=F.cotes.find(k=>k.id===asym), t=F.items.slice(e.i0,e.i1).filter(x=>x.t==="t");
    if(!(t[1].pt<t[0].pt&&t[1].y<t[2].y&&t[1].x===t[2].x))throw new Error("écarts mal superposés");
    /* la cote exacte est encadrée : un rectangle fermé autour de sa valeur */
    const eb=F.cotes.find(k=>k.id===base), tb=F.items.slice(eb.i0,eb.i1);
    const cadre=tb.find(x=>x.t==="p"&&x.ferme&&x.plein==null), bt=dfBoiteItems(F,eb.i0,eb.i1);
    const tx=tb.find(x=>x.t==="t"), bx=cadre&&dfBoitePts(cadre.sp[0]);
    if(!cadre||!(bx.x1<tx.x&&bx.x2>tx.x+dfLargeur("10,00",tx.pt)&&bx.y1<tx.y&&bx.y2>tx.y)||!bt)throw new Error("cadre de la cote exacte");
    /* au PDF : du vrai texte, qui se cherche */
    const pdf=dfLatin(dfPdfOctets(doc));
    for(const s of ["(10,00 \\2610,10) Tj","(+0,10) Tj","(-0,05) Tj","(10,10) Tj","(9,95) Tj","(\\(10,00\\)) Tj","(\\3303,20) Tj"])
      if(pdf.indexOf(s)<0)throw new Error("absent du PDF : "+s);
    if(!dfChercher(doc,"±0,10").length||!dfChercher(doc,"(10,00)").length)throw new Error("la tolérance doit se chercher");
    /* saisie : changer, effacer, refuser l'absurde */
    if(!dfTolerer(sym,{genre:"asym",sup:0.2,inf:-0.1})||dfCfg().cotes[0].tol.genre!=="asym")throw new Error("tolérance non modifiée");
    if(dfTolerer(sym,{genre:"zz"})!==false)throw new Error("genre inconnu accepté");
    dfTolerer(sym,null);
    if("tol" in dfCfg().cotes[0])throw new Error("tolérance non effacée");
    /* un angle se tolère en degrés */
    if(dfValeurCote({type:"ang",tol:{genre:"sym",sup:0.5}},45,false).p!=="45,0° ±0,5°")throw new Error("angle tolérancé");
    if(dfValeurCote({type:"ang",tol:{genre:"lim",sup:0.25,inf:-0.25}},45,false).haut!=="45,25°")throw new Error("limites d'angle");
  }finally{S.holes=[];S.dessin=null;}
});
T("plans : tolérance saisie dans la liste ou au double-clic sur la cote",()=>{
  exCharger(1);
  const c0=dfCoin();
  S.holes=[mkHole(c0.x+5,c0.y+5,3.2),mkHole(c0.x+15,c0.y+5,3.2)];
  const id=dfAjouterCote({vue:"fab/carte",type:"h",a:{type:"trou",id:S.holes[0].id},b:{type:"trou",id:S.holes[1].id},dx:0,dy:-8});
  dfOuvrirNeuf();
  try{
    if(!dfEditerTolerance(id))throw new Error("le double-clic doit ouvrir la tolérance");
    if(!DF.sel||DF.sel.id!==id)throw new Error("la cote doit être choisie");
    const liste=document.getElementById("dfCotes").innerHTML;
    if(liste.indexOf('data-tol="genre"')<0||liste.indexOf("df-cote-l on")<0)throw new Error("volet de tolérance absent");
  }finally{DF.sel=null;dfFermer();S.holes=[];S.dessin=null;}
});
T("plans : cotes nouvelles — aller-retour du document, bornes",()=>{
  exCharger(1);
  const o=dfTrapeze();
  S.holes=[mkHole(o.x+5,o.y+5,3.2),mkHole(o.x+15,o.y+5,3.2)];
  const r=S.holes.map(h=>({type:"trou",id:h.id}));
  try{
    dfAjouterCote({vue:"fab/carte",type:"ang",s:{type:"contour",i:0},a:{type:"contour",i:1},b:{type:"bord",i:3,t:0.25},dx:9,dy:3,
                   tol:{genre:"sym",sup:0.5}});
    dfAjouterCote({vue:"fab/carte",type:"ang",a:{type:"bord",i:1,t:0.5},b:{type:"bord",i:3,t:0.5},dx:2,dy:2,tol:{genre:"base"}});
    dfAjouterCote({vue:"asmT/carte",type:"ch",sens:"v",pts:[r[0],r[1],{type:"contour",i:0}],dx:-7,dy:0,tol:{genre:"lim",sup:0.1,inf:-0.1}});
    dfAjouterCote({vue:"fab/carte",type:"ord",sens:"h",o:{type:"origine"},pts:r,dx:0,dy:5,tol:{genre:"ref"}});
    dfDocument();                                  // les mémoires se remplissent au dessin
    loadDoc(JSON.parse(serialize()),true);         // un trou neuf perd au premier passage ses champs par défaut
    const a=serialize();
    loadDoc(JSON.parse(a),true);
    if(serialize()!==a)throw new Error("l'aller-retour change le document : "+firstDiff(JSON.parse(a),JSON.parse(serialize()),""));
    const c=dfCfg().cotes;
    if(c.length!==4||c[0].s.type!=="contour"||c[1].s||c[2].pts.length!==3||c[2].sens!=="v"||c[3].o.type!=="origine")
      throw new Error("perdu au rechargement : "+JSON.stringify(c));
    if(c[0].tol.sup!==0.5||c[1].tol.genre!=="base"||c[2].tol.inf!==-0.1||c[3].tol.genre!=="ref")throw new Error("tolérances perdues");
    if(!c[2].memo||c[2].memo.pts.length!==3||!c[3].memo.o||!c[0].memo||c[0].memo.v!==45)throw new Error("mémoires : "+JSON.stringify(c.map(k=>k.memo)));
    /* ce qui ne tient pas debout est écarté */
    S.dessin={cotes:[
      {id:1,vue:"fab/carte",type:"ch",sens:"h",pts:[r[0]]},                           // une chaîne d'un point
      {id:2,vue:"fab/carte",type:"ord",sens:"h",pts:[r[0]]},                          // une ordonnée sans origine
      {id:3,vue:"fab/carte",type:"ang",a:r[0],b:r[1]},                                // un angle sans sommet ni arêtes
      {id:4,vue:"fab/carte",type:"ch",sens:"x",pts:[r[0],{type:"trou",id:"q"}]},      // une référence mal formée
      {id:5,vue:"fab/carte",type:"ang",s:{type:"zz"},a:r[0],b:r[1]},                  // un sommet mal formé
      {id:6,vue:"fab/carte",type:"h",a:r[0],b:r[1],tol:{genre:"asym",sup:0.1}},       // un écart manquant
      {id:7,vue:"fab/carte",type:"ch",sens:"x",pts:[r[0],r[1]],tol:{genre:"sym",sup:"-0,2"}}]};
    const n=dfCfg().cotes;
    if(n.length!==2||n[0].id!==6||"tol" in n[0]||n[1].sens!=="h"||"tol" in n[1])throw new Error("bornes : "+JSON.stringify(n));
    if(JSON.stringify(dfNormTol({genre:"lim",sup:-0.1,inf:0.2}))!=='{"genre":"lim","sup":0.2,"inf":-0.1}')throw new Error("limites inversées");
  }finally{S.holes=[];S.dessin=null;}
});
T("plans : une vue lâchée sur une autre la repousse vers la place libre la plus proche",()=>{
  exCharger(1);
  const avant=JSON.stringify(dfDocument().feuilles.map(F=>F.items));
  let F=dfFab(dfDocument());
  const cles=F.vues.map(v=>v.cle);
  const vn=F.vues.find(v=>v.cle==="fab/notes"), vp=F.vues.find(v=>v.cle==="fab/percage");
  if(!vn||!vp)throw new Error("vues attendues sur le plan de fabrication : "+cles);
  const bp=dfBoiteVue(F,vp);
  const r=dfPoserVueRepousser("fab/notes",bp.x1,bp.y1);
  if(!r||r.repoussees.indexOf("fab/percage")<0)throw new Error("le tableau de perçage doit s'écarter : "+JSON.stringify(r));
  if(r.recouvertes.length)throw new Error("il y avait de la place : "+JSON.stringify(r));
  const cfg=dfCfg();
  if(!cfg.vues["fab/notes"]||!cfg.vues["fab/percage"])throw new Error("positions non enregistrées");
  F=dfFab(dfDocument());
  const Z=dfZone(F), C=Z.cart, b=k=>dfBoiteVue(F,F.vues.find(v=>v.cle===k));
  const aire=(p,q)=>Math.max(0,Math.min(p.x2,q.x2)-Math.max(p.x1,q.x1))*Math.max(0,Math.min(p.y2,q.y2)-Math.max(p.y1,q.y1));
  const bn=b("fab/notes");
  /* à l'aimant et au cadre près */
  if(Math.abs(bn.x1-bp.x1)>DF_GRILLE||Math.abs(bn.y1-bp.y1)>DF_GRILLE)throw new Error("la vue lâchée doit rester où on l'a posée");
  for(const v of F.vues)if(v.cle!=="fab/notes"&&aire(dfBoiteVue(F,v),bn)>1e-6)throw new Error(v.cle+" recouvre encore les notes");
  const bq=b("fab/percage");
  if(bq.x1<Z.x1-1e-6||bq.y1<Z.y1-1e-6||bq.x2>Z.x2+0.5||bq.y2>Z.y2+0.5)throw new Error("perçage hors du cadre");
  if(aire(bq,{x1:C.x,y1:C.y,x2:C.x+C.w,y2:C.y+C.h})>0)throw new Error("perçage sur le cartouche");
  /* un seul pas d'historique */
  undo();
  if(Object.keys(dfCfg().vues).length)throw new Error("Ctrl+Z doit tout rendre");
  if(JSON.stringify(dfDocument().feuilles.map(F=>F.items))!==avant)throw new Error("la disposition calculée a changé");
  /* sans place libre : la moins recouvrante, et elle le dit */
  const p=dfPlaceProche(F,60,40,100,100,[{x1:0,y1:0,x2:F.w,y2:F.h}]);
  if(!p||!(p.recouvre>0))throw new Error("une feuille pleine doit le signaler : "+JSON.stringify(p));
  if(dfPlaceProche(F,F.w,F.h,0,0,[])!==null)throw new Error("une boîte plus grande que le cadre n'a pas de place");
  S.dessin=null;
});

/* Pendant le glisser d'une vue : ce que le lâcher fera, montré et jamais
   écrit. On amène les notes sur le tableau de perçage, aimanté pile sur la
   grille pour savoir quelle position aimantée on vise. */
T("plans : glisser une vue montre celles qui s'écarteraient — calculé, rien d'écrit, Échap abandonne",()=>{
  exCharger(1);
  S.dessin=null;
  dfOuvrirNeuf();
  try{
    DF.page=0;
    let F=DF.doc.feuilles[0];
    const bn=dfBoiteVue(F,F.vues.find(v=>v.cle==="fab/notes")), bp=dfBoiteVue(F,F.vues.find(v=>v.cle==="fab/percage"));
    const avant=serialize(), G=DF_GRILLE;
    dfChoisirOutil("sel");
    const X0=(bn.x1+bn.x2)/2, Y0=(bn.y1+bn.y2)/2;
    const saisir=()=>{
      const h=dfClicFeuille(F,X0,Y0,1.5);
      if(!h||h.cle!=="fab/notes")throw new Error("les notes doivent se saisir : "+JSON.stringify(h));
    };
    /* la souris qui amène le coin des notes en (x,y) */
    const vers=(x,y)=>dfGlisser(X0+x-bn.x1,Y0+y-bn.y1);
    const cx=Math.round(bp.x1/G)*G, cy=Math.round(bp.y1/G)*G;
    saisir();
    const n0=DF.nApercus;
    vers(cx,cy);
    const a=dfApercuVue(DF.glisse);
    if(!a||a.repoussees.indexOf("fab/percage")<0)throw new Error("le perçage doit s'écarter : "+JSON.stringify(a&&a.repoussees));
    if(DF.nApercus!==n0+1)throw new Error("un calcul pour une position aimantée, "+(DF.nApercus-n0));
    /* calculé, pas appliqué */
    if(serialize()!==avant||Object.keys(dfCfg().vues).length)throw new Error("le glisser ne doit rien écrire");
    /* au calque : le perçage en tirets à sa place future, une flèche depuis sa place actuelle */
    const e=a.ecarts.find(x=>x.cle==="fab/percage"), n=dfNum;
    if(!e||!e.vers)throw new Error("place future du perçage : "+JSON.stringify(e));
    const sur=document.getElementById("dfSur").innerHTML;
    if(sur!==dfSurSvg(F))throw new Error("le calque affiché doit être l'aperçu");
    if(sur.indexOf('<rect class="df-ecart" x="'+n(e.vers.x1)+'" y="'+n(e.vers.y1)+'"')<0)throw new Error("contour en tirets absent : "+sur.slice(0,400));
    if(sur.indexOf('<line class="df-ecart-f" x1="'+n((bp.x1+bp.x2)/2)+'" y1="'+n((bp.y1+bp.y2)/2)+'"')<0)
      throw new Error("la flèche doit partir de la place actuelle du perçage");
    if(sur.indexOf("df-plein-t")>=0||sur.indexOf("ecart plein")>=0)throw new Error("il y avait de la place : pas de feuille pleine");
    if(document.getElementById("dfMsg").textContent.indexOf("Tableau de perçage")<0||dfConsigne().indexOf("Échap")<0)
      throw new Error("la consigne doit dire ce que le lâcher fera : "+dfConsigne());
    /* le coût : la même position aimantée ne se recalcule pas, une position déjà vue non plus */
    vers(cx+0.4,cy-0.3);dfSurSvg(F);
    if(DF.nApercus!==n0+1)throw new Error("même position aimantée : rien à recalculer");
    vers(cx+5*G,cy);
    if(DF.nApercus!==n0+2)throw new Error("nouvelle position aimantée : un calcul");
    vers(cx,cy);
    if(DF.nApercus!==n0+2)throw new Error("position déjà vue pendant ce geste : gardée");
    /* au plus une fois par image : dix mouvements, une image, un calcul — la dernière position */
    const raf=global.requestAnimationFrame, file=[];
    global.requestAnimationFrame=f=>{file.push(f);return file.length;};
    let n1;
    try{
      n1=DF.nApercus;
      for(let k=1;k<=10;k++)vers(cx+k*G,cy+G);
      if(DF.nApercus!==n1)throw new Error("rien ne se calcule avant l'image");
      if(file.length!==1)throw new Error("une seule image demandée, "+file.length);
    }finally{global.requestAnimationFrame=raf;while(file.length)file.shift()(0);}
    if(DF.nApercus!==n1+1)throw new Error("un seul calcul pour l'image, "+(DF.nApercus-n1));
    if(dfApercuVue(DF.glisse)!==DF.glisse.apercus.get(Math.round((cx+10*G)/G)+"|"+Math.round((cy+G)/G)))
      throw new Error("l'image montre la dernière position");
    /* Échap : le geste s'abandonne, l'aperçu part avec lui, rien n'a bougé */
    vers(cx,cy);
    if(!dfOutilsTouche({key:"Escape",target:{tagName:"DIV"}})||DF.glisse)throw new Error("Échap doit abandonner le glisser");
    if(document.getElementById("dfSur").innerHTML.indexOf("df-ecart")>=0)throw new Error("l'aperçu doit disparaître");
    if(serialize()!==avant||Object.keys(dfCfg().vues).length)throw new Error("Échap ne doit rien laisser");
    /* le même geste lâché fait exactement ce que l'aperçu montrait */
    saisir();vers(cx,cy);
    const b=dfApercuVue(DF.glisse);
    if(!dfLacher())throw new Error("lâcher non retenu");
    const cfg=dfCfg();
    for(const x of b.ecarts)
      if(!cfg.vues[x.cle]||cfg.vues[x.cle].x!==x.vers.x1||cfg.vues[x.cle].y!==x.vers.y1)
        throw new Error(x.cle+" : l'aperçu montrait "+JSON.stringify(x.vers)+", le lâcher pose "+JSON.stringify(cfg.vues[x.cle]));
    F=DF.doc.feuilles[0];
    const bq=dfBoiteVue(F,F.vues.find(v=>v.cle==="fab/percage"));
    if(Math.abs(bq.x1-e.vers.x1)>1e-6||Math.abs(bq.y1-e.vers.y1)>1e-6)throw new Error("le perçage n'est pas là où l'aperçu le montrait");
    undo();
    if(Object.keys(dfCfg().vues).length)throw new Error("Ctrl+Z doit tout rendre");
  }finally{DF.sel=null;DF.glisse=null;dfFermer();S.dessin=null;}
});
/* L'aperçu ne refait que la feuille de la vue glissée : le genre se lit dans
   la clé (suite ôtée, vue mère d'un détail), et la feuille refaite seule a
   les mêmes vues, aux mêmes places, que dans le document entier. */
T("plans : l'aperçu du glisser ne refait que la feuille de la vue",()=>{
  exCharger(1);
  S.dessin=null;
  try{
    dfRegler("couches",true);
    const did=dfAjouterDetail({source:"asmT/carte",forme:"rect",x:20,y:20,w:8,h:6,echelle:3});
    const c=dfCfg();
    const g={"fab/notes":"fab","fab~1/notes":"fab","asmT/carte":"asmT","bom~2/bom":"bom",
             "cu2/carte":"cu2","det/999":null,"":null};
    g["det/"+did]="asmT";
    for(const k of Object.keys(g))
      if(dfGenreVue(c,k)!==g[k])throw new Error(k+" → "+dfGenreVue(c,k)+", attendu "+g[k]);
    const tout=dfDocument(), boites=F=>JSON.stringify(F.vues.map(v=>[v.cle,dfBoiteVue(F,v)]));
    for(const genre of ["fab","asmT","cu1"]){
      const part=dfDocument(genre).feuilles, ref=tout.feuilles.filter(F=>F.genre===genre);
      if(!part.length||part.length!==ref.length||part.some(F=>F.genre!==genre))
        throw new Error(genre+" : "+part.map(F=>F.genre)+" contre "+ref.length+" feuille(s)");
      if(part.length>=tout.feuilles.length)throw new Error(genre+" : le document entier a été refait");
      part.forEach((F,i)=>{if(boites(F)!==boites(ref[i]))throw new Error(genre+" : vues déplacées "+boites(F)+" contre "+boites(ref[i]));});
    }
    /* la disposition d'un glisser sur l'assemblage : le détail y est, rien d'écrit */
    const avant=serialize();
    const r=dfDispositionRepousser(dfCfg(),"det/"+did,30,40);
    if(!r.boite)throw new Error("la vue de détail doit se retrouver sur sa feuille");
    if(serialize()!==avant)throw new Error("la disposition ne doit rien écrire");
  }finally{S.dessin=null;}
});
/* Feuille pleine : un détail qui couvre presque tout le cadre, glissé. Les
   autres vues n'ont plus où aller : l'aperçu le dit, en rouge, avant le
   lâcher — et toujours sans rien écrire. */
T("plans : glisser une vue sur une feuille pleine — l'aperçu le signale avant le lâcher",()=>{
  exCharger(1);
  S.dessin=null;
  let F=dfFab(dfDocument());
  const Z=dfZone(F), vc=F.vues.find(v=>v.cle==="fab/carte"), bc=dfBoiteVue(F,vc), k=10;
  const centre=vc.V.inv((bc.x1+bc.x2)/2-vc.dx,(bc.y1+bc.y2)/2-vc.dy);
  const id=dfAjouterDetail({source:"fab/carte",forme:"rect",x:centre.x,y:centre.y,
                            w:(Z.x2-Z.x1)*0.8/k,h:(Z.y2-Z.y1)*0.8/k,echelle:k});
  if(!id)throw new Error("détail non posé");
  dfOuvrirNeuf();
  try{
    DF.page=0;
    F=DF.doc.feuilles[0];
    const bd=dfBoiteVue(F,F.vues.find(v=>v.cle==="det/"+id)), avant=serialize();
    dfChoisirOutil("sel");
    const h=dfClicFeuille(F,(bd.x1+bd.x2)/2,(bd.y1+bd.y2)/2,1.5);
    if(!h||h.cle!=="det/"+id)throw new Error("le détail doit se saisir : "+JSON.stringify(h));
    dfGlisser((bd.x1+bd.x2)/2+DF_GRILLE*2,(bd.y1+bd.y2)/2+DF_GRILLE*2);
    const a=dfApercuVue(DF.glisse);
    if(!a||!a.recouvertes.length)throw new Error("la feuille pleine doit se voir : "+JSON.stringify(a&&a.recouvertes));
    const sur=document.getElementById("dfSur").innerHTML;
    if(sur.indexOf('class="df-ecart plein"')<0||sur.indexOf("df-plein-t")<0||sur.indexOf("Feuille pleine")<0)
      throw new Error("feuille pleine non montrée au calque");
    if(dfConsigne().indexOf("Feuille pleine")<0)throw new Error("feuille pleine non dite : "+dfConsigne());
    if(serialize()!==avant)throw new Error("le glisser ne doit rien écrire");
    dfOutilsTouche({key:"Escape",target:{tagName:"DIV"}});
    if(DF.glisse||serialize()!==avant)throw new Error("Échap ne doit rien laisser");
  }finally{DF.sel=null;DF.glisse=null;dfFermer();S.dessin=null;}
});
/* Tolérances par point : une ordonnée et une chaîne de trois trous, la
   tolérance commune ±0,10 et des valeurs à part. */
T("plans : tolérance propre à chaque point d'une ordonnée et d'une chaîne — écran, PDF, aller-retour",()=>{
  exCharger(1);
  const o=gOrigin();
  S.holes=[mkHole(o.x+10,o.y-5,3.2),mkHole(o.x+30,o.y-15,3.2),mkHole(o.x+45,o.y-25,3.2)];
  S.dessin={fonte:false};                     // codage WinAnsi lisible tel quel
  try{
    const r=S.holes.map(h=>({type:"trou",id:h.id}));
    const ord=dfAjouterCote({vue:"fab/carte",type:"ord",sens:"h",o:{type:"origine"},pts:r,dx:0,dy:9,
      tol:{genre:"sym",sup:0.1},tols:[null,{genre:"asym",sup:0.05,inf:-0.02},{genre:"aucune"}]});
    const ch=dfAjouterCote({vue:"fab/carte",type:"ch",sens:"h",pts:[r[2],r[0],r[1]],dx:0,dy:-14,
      tol:{genre:"sym",sup:0.1}});
    /* la chaîne : la valeur de 20 mm aboutit au deuxième trou (indice 2 dans pts) */
    if(!dfTolererPoint(ch,2,{genre:"lim",sup:0.1,inf:-0.1}))throw new Error("tolérance de point refusée");
    if(dfTolererPoint(ch,3,{genre:"sym",sup:0.1})!==false||dfTolererPoint(ch,0,{genre:"zz"})!==false)
      throw new Error("point inexistant ou genre inconnu acceptés");
    let c=dfCfg().cotes;
    if(JSON.stringify(c[1].tols)!=='[null,null,{"genre":"lim","sup":0.1,"inf":-0.1}]')throw new Error("tols : "+JSON.stringify(c[1].tols));
    if(dfTolPoint(c[0],0).sup!==0.1||dfTolPoint(c[0],1).genre!=="asym"||dfTolPoint(c[0],2)!==null)throw new Error("dfTolPoint");
    /* à l'écran : la feuille, et son aperçu SVG */
    const doc=dfDocument(), F=dfFab(doc), J=id=>JSON.stringify(dfTxtCote(F,id));
    if(J(ord)!=='["0","10,00 ±0,10","30,00","+0,05","−0,02","45,00"]')throw new Error("ordonnée : "+J(ord));
    if(J(ch)!=='["20,10","19,90","15,00 ±0,10"]')throw new Error("chaîne : "+J(ch));
    const svg=dfSvg(F);
    for(const s of ["10,00 ±0,10","+0,05","−0,02","20,10","19,90"])
      if(svg.indexOf(">"+s+"<")<0)throw new Error("absent de l'aperçu SVG : "+s);
    /* au PDF : du vrai texte, qui se cherche */
    const pdf=dfLatin(dfPdfOctets(doc));
    for(const s of ["(10,00 \\2610,10) Tj","(+0,05) Tj","(-0,02) Tj","(20,10) Tj","(19,90) Tj","(45,00) Tj"])
      if(pdf.indexOf(s)<0)throw new Error("absent du PDF : "+s);
    if(!dfChercher(doc,"+0,05").length||!dfChercher(doc,"19,90").length)throw new Error("la tolérance de point doit se chercher");
    /* aller-retour : identique ; l'ancien format (sans tols) aussi */
    loadDoc(JSON.parse(serialize()),true);
    const a=serialize();
    loadDoc(JSON.parse(a),true);
    if(serialize()!==a)throw new Error("l'aller-retour change le document");
    c=dfCfg().cotes;
    if(JSON.stringify(c[0].tols)!=='[null,{"genre":"asym","sup":0.05,"inf":-0.02},{"genre":"aucune"}]'||!c[1].tols)
      throw new Error("tols perdues au rechargement : "+JSON.stringify(c.map(k=>k.tols)));
    const ancien={id:1,vue:"fab/carte",type:"ord",sens:"h",o:{type:"origine"},pts:r,dx:0,dy:9,tol:{genre:"sym",sup:0.1}};
    if(JSON.stringify(dfNormCotes([ancien])[0])!==JSON.stringify(ancien))throw new Error("l'ancien format doit se relire à l'identique");
    /* bornes : longueur fausse, tout à null, entrée absurde */
    if(dfNormTols([null],2)!==null||dfNormTols([null,null],2)!==null)throw new Error("tols vides ou mal alignées gardées");
    if(JSON.stringify(dfNormTols([{genre:"zz"},{genre:"ref"}],2))!=='[null,{"genre":"ref"}]')throw new Error("entrée absurde gardée");
    /* rendre la valeur à la commune : tols disparaît quand tout est commun */
    dfTolererPoint(ch,2,null);
    if("tols" in dfCfg().cotes[1])throw new Error("tols doit disparaître");
    /* le volet : choix de la valeur, puis sa tolérance */
    dfOuvrirNeuf();
    try{
      DF.sel={genre:"cote",id:ord};DF.tolVal=null;
      dfRendreListeCotes();
      let h=document.getElementById("dfCotes").innerHTML;
      if(h.indexOf('data-tol="val"')<0||h.indexOf("Toutes les valeurs (tolérance commune)")<0||h.indexOf("Point 3 : 45,00")<0)
        throw new Error("choix de la valeur absent du volet");
      DF.tolVal={id:ord,i:1};
      dfRendreListeCotes();
      h=document.getElementById("dfCotes").innerHTML;
      if(h.indexOf('<option value="asym" selected>')<0||h.indexOf("commune (±0,10)")<0||h.indexOf('value="0,05"')<0)
        throw new Error("tolérance du point 2 absente du volet");
      DF.tolVal={id:ord,i:2};
      dfRendreListeCotes();
      if(document.getElementById("dfCotes").innerHTML.indexOf('<option value="aucune" selected>')<0)throw new Error("« aucune » du point 3");
    }finally{DF.sel=null;DF.tolVal=null;dfFermer();}
  }finally{S.holes=[];S.dessin=null;}
});

if(require.main===module)require("./commun.js").fin();
