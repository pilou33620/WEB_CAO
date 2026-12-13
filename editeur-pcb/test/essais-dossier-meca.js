/* =============================================================================
   editeur-pcb/test/essais-dossier-meca.js
   Banc d'essai de l'éditeur PCB — dossier mécanique.
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-dossier-meca.js
   (ou node editeur-pcb/test/harness.js dossier-meca).
   ============================================================================= */
"use strict";
const {T,dfCotesTxt}=require("./commun.js");

/* ==========================================================================
   Dossier mécanique : le calcul commun (commun/dossier-meca.js)
   --------------------------------------------------------------------------
   Une entrée neutre écrite à la main : carte 44 × 30, repère des Gerber
   (Y vers le haut), épaisseur 1,6.
   ========================================================================== */
function mecaRect(x1,y1,x2,y2){return [{x:x1,y:y1},{x:x2,y:y1},{x:x2,y:y2},{x:x1,y:y2}];}
function mecaEntree(){
  return {
    contour:mecaRect(0,0,44,30), decoupes:[], epaisseur:1.6,
    trous:[{x:3.5,y:3.5,d:3.2,metallise:false}],
    composants:[
      /* USB au bord S, qui déborde de 0,5 mm */
      {id:1,ref:"J1",face:"dessus",x:22,y:2,rot:0,corps:mecaRect(18,-0.5,26,4.5),
       part_name:"USB_MICRO_B",mpn:"10118194-0001LF",pkg:"USB-MICRO-B",val:"",monte:true,trous:[]},
      /* connecteur au milieu de la carte : par le couvercle */
      {id:2,ref:"J2",face:"dessus",x:22,y:15,rot:0,corps:mecaRect(19,13,25,17),
       part_name:"",mpn:"HDR-2X5",pkg:"HDR-2X5",val:"",monte:true,trous:[]},
      /* LED loin du bord */
      {id:3,ref:"D1",face:"dessus",x:30,y:20,rot:0,corps:mecaRect(29.5,19.6,30.5,20.4),
       part_name:"LED_0603_VERTE",mpn:"",pkg:"0603",val:"LED verte",monte:true,trous:[]},
      /* résistance du dessous, sans hauteur nulle part */
      {id:4,ref:"R1",face:"dessous",x:10,y:20,rot:0,corps:mecaRect(9.2,19.6,10.8,20.4),
       part_name:"R0603_INCONNUE",mpn:"",pkg:"0603",val:"1k",monte:true,trous:[]},
      /* non-monté, hauteur venue du fichier */
      {id:5,ref:"U2",face:"dessous",x:30,y:8,rot:0,corps:mecaRect(28,6,32,10),
       part_name:"",mpn:"",pkg:"SOIC-8",val:"",hauteur_fichier:1.75,monte:false,trous:[]},
      /* trou de fixation métallisé, en empreinte */
      {id:6,ref:"MH1",face:"dessus",x:40.5,y:26.5,rot:0,corps:mecaRect(37.5,23.5,43.5,29.5),
       part_name:"",mpn:"",pkg:"MountingHole_3.2mm",val:"",monte:true,
       trous:[{x:40.5,y:26.5,d:3.2,metallise:true,pad:6}]}
    ]};
}
const MECA_LIB=[
  {"Part Name":"USB_MICRO_B","Part Number":"","manufacturer part Number":"","Maximun Height":"2.95000"},
  {"Part Name":"AUTRE","Part Number":"HDR-2X5","manufacturer part Number":"","Maximun Height":"8.5"},
  {"Part Name":"LED_0603_VERTE","Part Number":"","manufacturer part Number":"","Maximun Height":"0.80000"},
  {"Part Name":"SOIC8","Part Number":"","manufacturer part Number":"","Maximun Height":"xx"}];
function mecaComp(j,ref){
  const c=j.composants.find(k=>k.ref===ref);
  if(!c)throw new Error(ref+" absent des composants");
  return c;
}
T("dossier méca : la carte, son épaisseur et son format",()=>{
  const j=mecaDonnees(mecaEntree(),MECA_LIB,{},{projet:"Essai",revision:"B",date:"2026-10-15"});
  if(j.format!=="web_cao-meca-1"||j.projet!=="Essai"||j.revision!=="B")throw new Error("en-tête : "+JSON.stringify([j.format,j.projet,j.revision]));
  const e=j.carte.encombrement;
  if(e.x1!==0||e.y1!==0||e.x2!==44||e.y2!==30)throw new Error("encombrement "+JSON.stringify(e));
  if(j.carte.epaisseur!==1.6)throw new Error("épaisseur "+j.carte.epaisseur);
  if(JSON.stringify(j.carte.contour[1])!=="[44,0]")throw new Error("contour en [x, y] : "+JSON.stringify(j.carte.contour));
});
T("dossier méca : un trou non métallisé et une empreinte MH1 sont deux fixations",()=>{
  const j=mecaDonnees(mecaEntree(),[],{});
  if(j.fixations.length!==2)throw new Error(JSON.stringify(j.fixations));
  const h=j.fixations.find(f=>!f.metallise), m=j.fixations.find(f=>f.id==="MH1");
  if(!h||h.id!=="H1"||h.d!==3.2||h.d_degagement!==5.2)throw new Error("trou libre : "+JSON.stringify(h));
  if(!m||!m.metallise||m.d_degagement!==6||m.x!==40.5)throw new Error("MH1 : "+JSON.stringify(m));
  if(j.composants.some(c=>c.ref==="MH1"))throw new Error("une fixation n'est pas un composant");
});
T("dossier méca : une fente garde sa forme dans le JSON et la nomenclature",()=>{
  const e=mecaEntree();
  e.trous.push({x:20,y:10,d:1.2,l:3.2,rot:90,metallise:false});
  const J=mecaDonnees(e,[],{}), f=J.fixations.find(f=>f.l);
  if(!f||f.l!==3.2||f.rot!==90||f.d!==1.2)throw new Error("fente : "+JSON.stringify(J.fixations));
  if(J.fixations.find(f=>f.id==="H1").l!==undefined)throw new Error("un trou rond reste rond");
  const P=mecaOblong(f,0), ys=P.map(p=>p.y), xs=P.map(p=>p.x);
  if(Math.abs(Math.max(...ys)-Math.min(...ys)-3.2)>1e-9||Math.abs(Math.max(...xs)-Math.min(...xs)-1.2)>1e-9)
    throw new Error("contour de la fente à 90° : "+(Math.max(...xs)-Math.min(...xs))+" × "+(Math.max(...ys)-Math.min(...ys)));
  if(mecaDiam(f)!=="1,20 × 3,20"&&mecaDiam(f)!=="1,2 × 3,2")throw new Error("Ø : "+mecaDiam(f));
});
T("dossier méca : un trou libre ne prend pas le nom d'une empreinte de fixation",()=>{
  const e=mecaEntree();
  e.composants.find(c=>c.ref==="MH1").ref="H1";
  const ids=mecaDonnees(e,[],{}).fixations.map(f=>f.id).sort();
  if(ids.join()!=="H1,H2")throw new Error(ids.join());
});
T("dossier méca : hauteur par Part Name, puis référence fabricant ; la saisie l'emporte",()=>{
  const j=mecaDonnees(mecaEntree(),MECA_LIB,{h:{3:1.2}});
  const u=mecaComp(j,"J1"), h=mecaComp(j,"J2"), d=mecaComp(j,"D1");
  if(u.hauteur!==2.95||u.source_hauteur!=="lib")throw new Error("J1 : "+u.hauteur+" "+u.source_hauteur);
  if(h.hauteur!==8.5||h.source_hauteur!=="lib")throw new Error("J2 par Part Number : "+h.hauteur);
  if(d.hauteur!==1.2||d.source_hauteur!=="saisie")throw new Error("D1 saisie : "+d.hauteur+" "+d.source_hauteur);
});
T("dossier méca : la hauteur du fichier passe avant la LIB",()=>{
  const e=mecaEntree();
  e.composants.find(c=>c.ref==="J1").hauteur_fichier=3.3;
  const u=mecaComp(mecaDonnees(e,MECA_LIB,{}),"J1");
  if(u.hauteur!==3.3||u.source_hauteur!=="fichier")throw new Error(u.hauteur+" "+u.source_hauteur);
});
T("dossier méca : sans hauteur, null, « inconnue » et un avertissement",()=>{
  const j=mecaDonnees(mecaEntree(),MECA_LIB,{});
  const r=mecaComp(j,"R1");
  if(r.hauteur!==null||r.source_hauteur!=="inconnue")throw new Error(JSON.stringify(r));
  if(!j.avertissements.some(a=>/^Hauteur inconnue.* : R1$/.test(a)))throw new Error(j.avertissements.join(" | "));
});
T("dossier méca : une seule note pour tous les composants sans hauteur, liste tronquée",()=>{
  const e=mecaEntree();
  for(let i=0;i<40;i++)e.composants.push({id:100+i,ref:"C"+(i+1),face:"dessus",x:5,y:5,rot:0,
    corps:mecaRect(4,4,6,6),part_name:"",mpn:"",pkg:"0402",val:"",monte:true,trous:[]});
  const a=mecaDonnees(e,MECA_LIB,{}).avertissements.filter(t=>/^Hauteur inconnue/.test(t));
  if(a.length!==1||!/41 composant\(s\)/.test(a[0])||!/\(\+11\)$/.test(a[0]))throw new Error(a.join(" | "));
});
T("dossier méca : un repère « constructor » ne lit pas le prototype des réglages",()=>{
  const e=mecaEntree();
  e.composants.find(c=>c.ref==="R1").id="constructor";
  const r=mecaDonnees(e,MECA_LIB,{h:{},ouv:{}}).composants.find(c=>c.ref==="R1");
  if(r.source_hauteur!=="inconnue"||r.ouverture!==null)throw new Error(JSON.stringify(r));
});
T("dossier méca : une saisie hors bornes est ignorée",()=>{
  for(const v of [-1,0,1e9,"abc",NaN,null]){
    const d=mecaComp(mecaDonnees(mecaEntree(),MECA_LIB,{h:{3:v}}),"D1");
    if(d.source_hauteur!=="lib"||d.hauteur!==0.8)throw new Error(String(v)+" : "+d.hauteur+" "+d.source_hauteur);
  }
});
T("dossier méca : le connecteur au bord est une ouverture de bord, avec sa plage",()=>{
  const o=mecaComp(mecaDonnees(mecaEntree(),MECA_LIB,{}),"J1").ouverture;
  if(!o||o.type!=="bord"||o.bord!=="S"||o.debut!==18||o.fin!==26||o.z_min!==0||o.z_max!==2.95)
    throw new Error(JSON.stringify(o));
});
T("dossier méca : un connecteur au milieu et une LED s'ouvrent sur leur face, pas une résistance",()=>{
  const j=mecaDonnees(mecaEntree(),MECA_LIB,{});
  const h=mecaComp(j,"J2").ouverture, d=mecaComp(j,"D1").ouverture;
  if(!h||h.type!=="face"||h.face!=="dessus")throw new Error("J2 : "+JSON.stringify(h));
  if(!d||d.type!=="face"||d.face!=="dessus")throw new Error("D1 : "+JSON.stringify(d));
  if(mecaComp(j,"R1").ouverture!==null)throw new Error("R1 n'a pas d'ouverture");
});
T("dossier méca : la case retire une ouverture et en ajoute une",()=>{
  const j=mecaDonnees(mecaEntree(),MECA_LIB,{ouv:{1:false,4:true}});
  if(mecaComp(j,"J1").ouverture!==null)throw new Error("J1 décoché");
  const r=mecaComp(j,"R1").ouverture;
  if(!r||r.type!=="face"||r.face!=="dessous")throw new Error("R1 coché : "+JSON.stringify(r));
});
T("dossier méca : l'ouverture d'un composant du dessous descend sous la carte",()=>{
  const e=mecaEntree();
  Object.assign(e.composants.find(c=>c.ref==="J1"),{face:"dessous"});
  const o=mecaComp(mecaDonnees(e,MECA_LIB,{}),"J1").ouverture;
  if(o.z_max!==-1.6||o.z_min!==-4.55)throw new Error(JSON.stringify(o));
});
T("dossier méca : un non-monté reste, marqué, et compte dans la hauteur maximale",()=>{
  const j=mecaDonnees(mecaEntree(),MECA_LIB,{});
  const u=mecaComp(j,"U2");
  if(u.monte!==false||u.hauteur!==1.75)throw new Error(JSON.stringify(u));
  const m=j.hauteur_max;
  if(m.dessus!==8.5||m.dessous!==1.75||m.total!==11.85)throw new Error(JSON.stringify(m));
});
T("dossier méca : le JSON se relit à l'identique",()=>{
  const j=mecaDonnees(mecaEntree(),MECA_LIB,{});
  const t=JSON.stringify(j);
  if(/NaN|Infinity/.test(t))throw new Error("valeur non finie");
  if(JSON.stringify(JSON.parse(t))!==t)throw new Error("aller-retour");
  const e=mecaEntree();e.epaisseur=null;
  const k=mecaDonnees(e,[],{});
  if(k.carte.epaisseur!==null||!k.avertissements.some(a=>/paisseur/.test(a)))throw new Error("épaisseur inconnue : "+JSON.stringify(k.carte));
});

/* ---------- l'entrée tirée de la carte de l'éditeur (36-dossier-meca.js) ---------- */
T("dossier méca, éditeur : contour et épaisseur de l'exemple 2 dans le repère des Gerber",()=>{
  exCharger(1);
  const E=mecaEntreeEditeur(), j=mecaDonnees(E,[],{});
  const e=j.carte.encombrement;
  if(Math.abs(e.x2-e.x1-66)>1e-6||Math.abs(e.y2-e.y1-42)>1e-6)throw new Error("66 × 42 attendus : "+JSON.stringify(e));
  const o=gOrigin();
  if(Math.abs(e.x1-(S.board.x-o.x))>1e-6||Math.abs(e.y1-(o.y-S.board.y-S.board.h))>1e-6)
    throw new Error("repère : "+JSON.stringify(e));
  if(Math.abs(j.carte.epaisseur-stackTotal())>1e-3)throw new Error("épaisseur "+j.carte.epaisseur+" ≠ "+stackTotal());
});
T("dossier méca, éditeur : un NPTH et une empreinte MH1 deviennent deux fixations",()=>{
  exCharger(1);
  const o=gOrigin();
  S.holes=[{id:900,x:S.board.x+3,y:S.board.y+3,d:3.2}];
  const fp=mkFp("MH1","","MountingHole_3.2mm",1);
  fp.x=S.board.x+S.board.w-4;fp.y=S.board.y+4;
  fp.pads=[{n:"1",x:0,y:0,w:6,h:6,shape:"round",drill:3.2}];
  S.fps.push(fp);
  const f=mecaDonnees(mecaEntreeEditeur(),[],{}).fixations;
  const h=f.find(k=>k.id==="H1"), m=f.find(k=>k.id==="MH1");
  if(!h||h.metallise||Math.abs(h.x-3-(S.board.x-o.x))>1e-6||h.d_degagement!==5.2)throw new Error("H1 : "+JSON.stringify(h));
  if(!m||!m.metallise||m.d!==3.2||m.d_degagement!==6||Math.abs(m.y-(o.y-fp.y))>1e-6)throw new Error("MH1 : "+JSON.stringify(m));
  exCharger(1);
});
T("dossier méca, éditeur : le connecteur USB, au milieu sur sa face, contre le bord gauche sur le bord O",()=>{
  exCharger(1);
  const J1=S.fps.find(f=>f.ref==="J1");
  const oj=()=>mecaDossier().composants.find(c=>c.ref==="J1").ouverture;
  if(!oj()||oj().type!=="face")throw new Error("à 7 mm du bord : "+JSON.stringify(oj()));
  J1.x=S.board.x+0.5;
  if(!oj()||oj().type!=="bord"||oj().bord!=="O")throw new Error("contre le bord : "+JSON.stringify(oj()));
  exCharger(1);
});
T("dossier méca, éditeur : un composant retourné passe dessous, corps dans le repère des Gerber",()=>{
  exCharger(1);
  const fp=S.fps.find(f=>!/^(J|P|CN|USB|X|SW|LED|DS|BT)\d/i.test(f.ref)&&!f.side);
  fp.side=1;
  const j=mecaDossier();
  const r=j.composants.find(c=>c.ref===fp.ref);
  if(r.face!=="dessous")throw new Error(fp.ref+" : "+r.face);
  /* le corps, dans le repère des Gerber */
  const T=fpXform(fp), b=bodyOf(fp), o=gOrigin(), q=T(b.x1,b.y1);
  if(Math.abs(r.corps[0][0]-(q.x-o.x))>1e-3||Math.abs(r.corps[0][1]-(o.y-q.y))>1e-3)
    throw new Error("corps "+JSON.stringify(r.corps[0])+" ≠ "+JSON.stringify([q.x-o.x,o.y-q.y]));
  exCharger(1);
});

/* ---------- la feuille « Plan mécanique » (commun/dossier-meca.js) ---------- */
function mecaDoc(){
  S.dessin={feuilles:{fab:false,asmT:false,asmB:false,bom:false,couches:false,meca:true},fonte:false};
  return dfDocument();
}
T("plan mécanique : décoché par défaut, les plans ne changent pas",()=>{
  exCharger(1);
  S.dessin=null;
  if(dfCfg().feuilles.meca!==false)throw new Error("la feuille doit être décochée par défaut");
  if(dfDocument().feuilles.some(F=>F.genre==="meca"))throw new Error("feuille méca sans qu'on l'ait demandée");
});
T("plan mécanique : la feuille sort au PDF, cotes hors tout et trou de fixation cherchables",()=>{
  exCharger(1);
  S.holes=[mkHole(S.board.x+4,S.board.y+4,3.2)];
  const doc=mecaDoc(), F=doc.feuilles[0];
  try{
    if(!F||F.genre!=="meca")throw new Error("feuilles : "+doc.feuilles.map(f=>f.genre).join());
    if(!F.items.some(it=>it.t==="t"&&it.cat==="cartouche"&&it.s==="Plan mécanique"))throw new Error("pas de cartouche");
    for(const q of ["66,00 mm","42,00 mm","H1","Ø 3,20"])
      if(!dfChercher(doc,q).length)throw new Error("« "+q+" » introuvable");
    if(!F.vues.some(v=>v.cle==="meca/carte"&&v.V))throw new Error("vue meca/carte non déclarée");
    if(!F.vues.some(v=>v.cle==="meca/elevations"))throw new Error("vues de face et de gauche non déclarées");
    const t=Buffer.from(dfPdfOctets(doc)).toString("latin1");
    if(!t.startsWith("%PDF")||!/%%EOF\n$/.test(t))throw new Error("PDF");
  }finally{S.dessin=null;exCharger(1);}
});
T("plan mécanique : une ouverture se repère, un composant sans hauteur est cité",()=>{
  exCharger(1);
  const doc=mecaDoc();
  try{
    if(!dfChercher(doc,"Ouvertures").length)throw new Error("tableau des ouvertures absent");
    const J1=dfChercher(doc,"J1").filter(h=>!h.cache);
    if(!J1.length)throw new Error("J1 (connecteur) non repéré");
    if(!dfChercher(doc,"hauteur inconnue").length)throw new Error("sans LIB, les hauteurs inconnues doivent être citées");
  }finally{S.dessin=null;}
});
T("plan mécanique : une cote posée à la main sur la vue suit la géométrie",()=>{
  exCharger(1);
  const j=S.fps.find(f=>f.ref==="J2"), q=padsWorld(j).find(p=>String(p.n)==="1");
  S.holes=[mkHole(q.x-10,q.y,3.2)];
  mecaDoc();
  try{
    const id=dfAjouterCote({vue:"meca/carte",type:"h",a:{type:"trou",id:S.holes[0].id},
                            b:{type:"pastille",fp:"J2",pad:"1",ou:"c"},dx:0,dy:-8});
    if(!id)throw new Error("cote refusée");
    const F=dfDocument().feuilles.find(f=>f.genre==="meca");
    if(JSON.stringify(dfCotesTxt(F))!=='["10,00"]')throw new Error("10,00 attendu : "+dfCotesTxt(F));
  }finally{S.dessin=null;exCharger(1);}
});

/* ---------- vues de face et de côté ---------- */
/* les polygones d'un calque de la feuille */
function mecaCalque(F,nom){
  const out=[];let dans=false;
  for(const it of F.items){
    if(it.t==="cal"){dans=it.nom===nom;continue;}
    if(dans&&it.t==="p")out.push(it);
  }
  return out;
}
T("plan mécanique : vue de face, le plus haut composant coté à sa hauteur, l'épaisseur aussi",()=>{
  exCharger(1);
  const garde=window.CSV_LIB;
  window.CSV_LIB=[{"Part Name":"CONN_Embase_SMA_CI_Bord_de_carte","Maximun Height":"9.5"}];
  try{
    const F=mecaDoc().feuilles[0];
    const cotes=F.items.filter(it=>it.t==="t"&&it.cat==="cote").map(it=>it.s);
    if(cotes.indexOf("9,50")<0)throw new Error("hauteur max 9,50 non cotée : "+cotes.join(" | "));
    if(cotes.indexOf(fmt(stackTotal(),2).replace(".",","))<0)throw new Error("épaisseur non cotée : "+cotes.join(" | "));
    if(!dfChercher({feuilles:[F]},"VUE DE FACE").length||!dfChercher({feuilles:[F]},"VUE DE GAUCHE").length)
      throw new Error("titres des vues");
  }finally{window.CSV_LIB=garde;S.dessin=null;}
});
T("plan mécanique : chaque composant a son pavé dans les deux vues, l'inconnu en tirets",()=>{
  exCharger(1);
  const F=mecaDoc().feuilles[0], n=mecaDossier().composants.length;
  try{
    for(const nom of ["VUE_FACE","VUE_COTE"]){
      const p=mecaCalque(F,nom+"_COMPOSANTS");
      if(p.length!==n)throw new Error(nom+" : "+p.length+" pavés pour "+n+" composants");
      if(!p.every(it=>it.tirets))throw new Error(nom+" : sans LIB, tous les pavés sont en tirets");
    }
  }finally{S.dessin=null;}
});

/* ---------- zip du dossier ---------- */
T("dossier méca : le zip a le PDF et le JSON au nom de la carte (le STEP s'y ajoute à l'export)",()=>{
  exCharger(1);
  S.holes=[mkHole(S.board.x+4,S.board.y+4,3.2)];
  try{
    const f=mecaFichiersEditeur(), base=fabBase();
    const noms=f.map(x=>x.name).join();
    if(noms!==[base+"-PLAN-MECA.pdf",base+"-MECA.json"].join())throw new Error(noms);
    if(!Buffer.from(f[0].data).toString("latin1").startsWith("%PDF"))throw new Error("PDF");
    S.dessin={fonte:false};           // Helvetica en WinAnsi : le texte se lit dans le PDF
    if(!Buffer.from(mecaFichiersEditeur()[0].data).toString("latin1").includes("("+base+"-MECA)"))
      throw new Error("le cartouche porte le n° de document du dossier méca");
    S.dessin=null;
    const j=JSON.parse(f[1].text);
    if(j.format!=="web_cao-meca-1"||j.fixations.length!==1)throw new Error("JSON : "+f[1].text.slice(0,120));
    if(JSON.stringify(j)!==JSON.stringify(mecaDossier()))throw new Error("le JSON compacté ne se relit pas à l'identique");
    if(!/\[-?[\d.]+, -?[\d.]+\]/.test(f[1].text))throw new Error("points non compactés");
    if(!zipBlob(f))throw new Error("archive non produite");
  }finally{exCharger(1);}
});
/* ---------- réglages posés à la main ---------- */
T("dossier méca : une hauteur saisie l'emporte, et la case retire une ouverture",()=>{
  exCharger(1);
  S.dessin=null;
  const J1=S.fps.find(f=>f.ref==="J1"), U=S.fps.find(f=>/^U/.test(f.ref));
  try{
    mecaRegler(U.id,"h","2,4");
    mecaRegler(J1.id,"ouv",false);
    const j=mecaDossier(), u=j.composants.find(c=>c.ref===U.ref);
    if(u.hauteur!==2.4||u.source_hauteur!=="saisie")throw new Error(U.ref+" : "+u.hauteur+" "+u.source_hauteur);
    if(j.composants.find(c=>c.ref==="J1").ouverture!==null)throw new Error("J1 décoché garde son ouverture");
    mecaRegler(U.id,"h","");
    if(mecaDossier().composants.find(c=>c.ref===U.ref).source_hauteur==="saisie")throw new Error("champ vidé : la saisie doit tomber");
  }finally{S.dessin=null;}
});
T("dossier méca : les réglages suivent la carte à l'enregistrement",()=>{
  exCharger(1);
  S.dessin=null;
  const J1=S.fps.find(f=>f.ref==="J1"), id=J1.id;
  mecaRegler(id,"ouv",false);mecaRegler(id,"h",3.1);
  const txt=serialize();
  exCharger(0);
  loadDoc(JSON.parse(txt));
  try{
    const c=mecaDossier().composants.find(k=>k.ref==="J1");
    if(c.ouverture!==null||c.hauteur!==3.1)throw new Error(JSON.stringify(c));
  }finally{S.dessin=null;exCharger(1);}
});
T("dossier méca : une saisie invalide est refusée, un document abîmé ne casse rien",()=>{
  exCharger(1);
  S.dessin=null;
  const id=S.fps[0].id;
  for(const v of ["abc",-1,1e9,"NaN"]){
    mecaRegler(id,"h",v);
    if(Object.keys(dfCfg().meca.h).length)throw new Error(String(v)+" accepté : "+JSON.stringify(dfCfg().meca));
  }
  S.dessin={meca:{h:{999999:5,[id]:"x","__proto__":3},ouv:"faux"}};
  const m=dfCfg().meca;
  if(JSON.stringify(m)!=='{"h":{},"ouv":{}}')throw new Error(JSON.stringify(m));
  S.dessin={meca:[1,2]};
  if(!mecaDossier().composants.length)throw new Error("dossier vide");
  S.dessin=null;
});

if(require.main===module)require("./commun.js").fin();
