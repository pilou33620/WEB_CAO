/* =============================================================================
   editeur-pcb/test/essais-step-fonte.js
   Banc d'essai de l'éditeur PCB — export STEP, fonte TrueType du Master
   Drawing.
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-step-fonte.js
   (ou node editeur-pcb/test/harness.js step-fonte).
   ============================================================================= */
"use strict";
const {fs,path,T,TA,dfLatin,pdfObjet,mdPdf,mdTextes}=require("./commun.js");

/* ==========================================================================
   Export STEP (commun/export-step.js, 44-export-step.js)
   ========================================================================== */
function stepRondRect(x1,y1,x2,y2,r,n){
  const P=[];
  for(const [cx,cy,a0] of [[x2-r,y1+r,-90],[x2-r,y2-r,0],[x1+r,y2-r,90],[x1+r,y1+r,180]])
    for(let i=0;i<=n;i++){const a=(a0+90*i/n)*Math.PI/180;P.push({x:r3(cx+r*Math.cos(a)),y:r3(cy+r*Math.sin(a))});}
  return P;
}
function stepPolygone(cx,cy,r,n){
  const P=[];
  for(let i=0;i<n;i++){const a=2*Math.PI*i/n;P.push({x:r3(cx+r*Math.cos(a)),y:r3(cy+r*Math.sin(a))});}
  return P;
}
/* Le STEP relu : chaque entité définie une fois, toute référence définie, et
   chaque arête prise deux fois, une fois dans chaque sens (coques fermées,
   faces orientées vers l'extérieur). */
function stepLu(t){
  if(!t.startsWith("ISO-10303-21;\nHEADER;")||!t.endsWith("ENDSEC;\nEND-ISO-10303-21;\n"))throw new Error("enveloppe du fichier");
  const d=t.slice(t.indexOf("\nDATA;\n")+7,t.lastIndexOf("\nENDSEC;")), ents=new Map();
  for(const l of d.split(/;\n/)){
    const m=/^#(\d+)=([\s\S]*?);?$/.exec(l);
    if(!m)throw new Error("entité illisible : "+l.slice(0,60));
    if(ents.has(+m[1]))throw new Error("#"+m[1]+" défini deux fois");
    ents.set(+m[1],m[2]);
  }
  for(const [id,v] of ents)
    for(const r of v.replace(/'(?:[^']|'')*'/g,"''").match(/#\d+/g)||[])
      if(!ents.has(+r.slice(1)))throw new Error("#"+id+" cite "+r+", absent");
  const sens=new Map();
  for(const v of ents.values()){
    const m=/^ORIENTED_EDGE\('',\*,\*,#(\d+),\.(T|F)\.\)$/.exec(v);
    if(m)sens.set(m[1],(sens.get(m[1])||"")+m[2]);
  }
  for(const [e,s] of sens)if(s.length!==2||s[0]===s[1])throw new Error("arête #"+e+" prise « "+s+" » : coque ouverte ou mal orientée");
  const n=type=>[...ents.values()].filter(v=>v.startsWith(type+"(")).length;
  const noms=[...ents.values()].filter(v=>v.startsWith("PRODUCT(")).map(v=>/^PRODUCT\('((?:[^']|'')*)'/.exec(v)[1]);
  return {ents,n,noms};
}
function stepCarte(contour,decoupes,trous){
  const xy=P=>P.map(p=>[p.x,p.y]);
  return stepScene({titre:"T",ep:1.6,contour:xy(contour),decoupes:(decoupes||[]).map(xy),trous:trous||[],faces:[],composants:[]},
                   {carte:true},{});
}
T("STEP : la carte seule — AP214 en mm, un solide fermé, Z = 0 dessus, trous en deux demi-cylindres",()=>{
  const r=stepCarte([{x:0,y:0},{x:20,y:0},{x:20,y:10},{x:0,y:10}],[],[[5,5,3],[15,5,2]]), L=stepLu(r.texte);
  if(!/FILE_SCHEMA\(\('AUTOMOTIVE_DESIGN/.test(r.texte)||!r.texte.includes("SI_UNIT(.MILLI.,.METRE.)"))throw new Error("AP214 en mm");
  if(r.n.pieces!==1||L.n("MANIFOLD_SOLID_BREP")!==1)throw new Error(r.n.pieces+" pièce(s)");
  if(L.noms.join()!=="T-CARTE,T")throw new Error("produits : "+L.noms.join());
  if(L.n("CYLINDRICAL_SURFACE")!==4||L.n("ADVANCED_FACE")!==10)
    throw new Error(L.n("CYLINDRICAL_SURFACE")+" cylindres, "+L.n("ADVANCED_FACE")+" faces");
  for(const p of ["(5.,5.,-1.6)","(0.,0.,0.)","(0.,0.,-1.6)"])
    if(!r.texte.includes("CARTESIAN_POINT('',"+p+")"))throw new Error("point "+p+" absent");
  /* deux trous qui se touchent casseraient le solide : le second tombe */
  if(stepLu(stepCarte([{x:0,y:0},{x:20,y:0},{x:20,y:10},{x:0,y:10}],[],[[5,5,3],[6,5,2]]).texte).n("CYLINDRICAL_SURFACE")!==2)
    throw new Error("trous chevauchants");
});
T("STEP : demi-trous — le bord contourne le trou ; un trou hors de la carte tombe",()=>{
  const ct=[{x:0,y:0},{x:20,y:0},{x:20,y:10},{x:0,y:10}], dec=[[{x:10,y:4},{x:12,y:4},{x:12,y:6},{x:10,y:6}]];
  for(const [trous,attendu] of [[[[10,0,1]],"1,0,1"],[[[5,0,1],[10,0,1],[0,0,2]],"3,0,3"],[[[12,5,1]],"1,0,1"],
                                [[[30,5,1]],"0,1,0"],[[[11,5,0.5]],"0,1,0"],[[[5,5,1]],"0,0,2"]])
    for(const c of [ct,ct.slice().reverse()]){
      const r=stepCarte(c,dec,trous), L=stepLu(r.texte), vu=[r.n.demiTrous,r.n.trousIgnores,L.n("CYLINDRICAL_SURFACE")].join();
      if(vu!==attendu)throw new Error(JSON.stringify(trous)+" : "+vu+" au lieu de "+attendu);
    }
  /* sur un bord arrondi : coin arrondi (l'arc du coin se coupe en deux), carte ronde, découpe ronde */
  const a=Math.PI/4, rc=stepRondRect(0,0,40,20,5,8), coin=[35+5*Math.cos(-a),5+5*Math.sin(-a),1.6];
  for(const c of [rc,rc.slice().reverse()]){
    const r=stepCarte(c,[],[coin]), L=stepLu(r.texte);
    if([r.n.demiTrous,r.n.trousIgnores,L.n("CYLINDRICAL_SURFACE")].join()!=="1,0,6")
      throw new Error("coin arrondi : "+[r.n.demiTrous,r.n.trousIgnores,L.n("CYLINDRICAL_SURFACE")]);
  }
  const ronde=stepCarte(stepPolygone(0,0,15,72),[],[[15,0,1],[0,15,1],[-15,0,1.2],[0,-15,1]]);
  stepLu(ronde.texte);
  if(ronde.n.demiTrous!==4||ronde.n.trousIgnores)throw new Error("carte ronde : "+JSON.stringify(ronde.n));
  const dr=stepCarte(ct.map(p=>({x:p.x*2,y:p.y*2})),[stepPolygone(20,10,4,36)],[[24,10,1.5]]);
  stepLu(dr.texte);
  if(dr.n.demiTrous!==1)throw new Error("découpe ronde : "+JSON.stringify(dr.n));
  /* l'entaille creuse la carte : le demi-trou du bas passe au-dessus de y = 0 */
  const t=stepCarte(ct,[],[[10,0,1]]).texte;
  if(!t.includes("CARTESIAN_POINT('',(9.5,0.,0.))")||!t.includes("CARTESIAN_POINT('',(10.5,0.,0.))"))throw new Error("points d'entaille");
  if(stepNoteTrous({demiTrous:2,trousIgnores:1})!==", 2 demi-trou(s) en bord, 1 trou(s) hors carte ou à cheval sur plusieurs bords, non percé(s)")
    throw new Error("message : "+stepNoteTrous({demiTrous:2,trousIgnores:1}));
});
T("STEP : arcs retrouvés — coins arrondis en quarts de cylindre, carte ronde, l'octogone reste plat",()=>{
  const cyl=(c,d)=>{const L=stepLu(stepCarte(c,d).texte);return [L.n("CYLINDRICAL_SURFACE"),L.n("ADVANCED_FACE")].join();};
  const rr=stepRondRect(10,10,70,50,5,8);
  if(cyl(rr)!=="4,10")throw new Error("coins arrondis : "+cyl(rr));
  if(cyl(rr,[stepPolygone(40,30,4,36)])!=="6,12")throw new Error("découpe ronde : "+cyl(rr,[stepPolygone(40,30,4,36)]));
  if(cyl(stepPolygone(50,50,30,72))!=="2,4")throw new Error("carte ronde : "+cyl(stepPolygone(50,50,30,72)));
  if(cyl(stepPolygone(50,50,30,8))!=="0,10")throw new Error("octogone : "+cyl(stepPolygone(50,50,30,8)));
  if(ctrSegments([{x:0,y:0},{x:10,y:0},{x:10,y:10},{x:0,y:10}]).some(s=>s.t!=="l"))throw new Error("rectangle");
  /* un arc garde le sens du parcours */
  const a=ctrSegments(stepPolygone(50,50,30,72).reverse());
  if(a.length!==2||a.some(s=>s.ccw!==false||!s.de||!s.vers))throw new Error("sens du parcours : "+JSON.stringify(a[0]));
});
T("STEP : composants — le modèle de la LIB recopié une fois et placé pour chacun, les autres en boîtes",()=>{
  const mod=stepCarte([{x:0,y:0},{x:1,y:0},{x:1,y:0.5},{x:0,y:0.5}]).texte.replace(/'T(-CARTE)?'/g,"'MOD$1'");
  const corps=[[0,0],[2,0],[2,1],[0,1]], pos="haut=Z+ rot=0 x=0 y=0 z=0";
  const J={titre:"B",ep:1.6,contour:[[-10,-10],[30,-10],[30,20],[-10,20]],decoupes:[],trous:[],faces:[],
    composants:[{ref:"R1",face:0,corps,h:0.5,m3d:{nom:"M.stp",pos,x:10,y:5,rot:0}},
                {ref:"R2",face:1,corps,h:0.5,m3d:{nom:"M.stp",pos,x:3,y:4,rot:90}},
                {ref:"U1",face:0,corps,h:1.2},{ref:"U2",face:1,corps,h:1.2}]};
  const r=stepScene(J,{carte:true,dessus:true,dessous:true},{"M.stp":mod}), L=stepLu(r.texte);
  if(JSON.stringify(r.n)!=='{"pieces":5,"modeles":2,"boites":2,"demiTrous":0,"trousIgnores":0}')throw new Error(JSON.stringify(r.n));
  if(L.noms.filter(n=>n==="MOD").length!==1)throw new Error("le modèle doit être recopié une fois : "+L.noms.join());
  if(L.n("NEXT_ASSEMBLY_USAGE_OCCURRENCE")!==6)throw new Error("liens : "+L.n("NEXT_ASSEMBLY_USAGE_OCCURRENCE"));
  /* R2 dessous : en (3, 4, −1,6), son axe Z vers le bas */
  const E=L.ents, pose=[...E.values()].some(v=>{
    const m=/^AXIS2_PLACEMENT_3D\('',#(\d+),#(\d+),#(\d+)\)$/.exec(v);
    return m&&E.get(+m[1])==="CARTESIAN_POINT('',(3.,4.,-1.6))"&&E.get(+m[2])==="DIRECTION('',(0.,0.,-1.))";
  });
  if(!pose||!r.texte.includes("CARTESIAN_POINT('',(10.,5.,0.))"))throw new Error("pose des modèles");
  if(stepScene(J,{dessus:true},{"M.stp":mod}).n.pieces!==2)throw new Error("sans « dessous » : R1 et U1 seuls");
  const q=stepScene(J,{dessus:true,dessous:true},{"M.stp":"pas un STEP"});
  if(q.n.modeles!==0||q.n.boites!==4)throw new Error("modèle illisible : la boîte "+JSON.stringify(q.n));
  if(stepScene(J,{cuivre:true},{})!==null)throw new Error("rien à écrire : null");
});
T("STEP : la carte de l'exemple — carte, composants, cuivre et sérigraphie, une pièce par face",()=>{
  exCharger(1);
  S.holes=[mkHole(5,5,3.2)];
  try{
    const J=stepSceneEditeur(), r=stepScene(J,{carte:true,dessus:true,dessous:true,cuivre:true,seri:true},{}), L=stepLu(r.texte);
    for(const n of [fabBase()+"-CARTE","CUIVRE_DESSUS","SERIGRAPHIE_DESSUS"].concat(S.cu>1?["CUIVRE_DESSOUS"]:[]))
      if(!L.noms.includes(n))throw new Error(n+" absent : "+L.noms.join());
    if(r.n.boites!==J.composants.length)throw new Error(r.n.boites+" boîtes pour "+J.composants.length+" composants");
    const o=gOrigin(), x=stepR(5-o.x), y=stepR(o.y-5);
    if(!r.texte.includes("CARTESIAN_POINT('',("+x+","+y+","+stepR(-J.ep)+"))"))throw new Error("trou de fixation hors du repère des Gerber");
    const nz=S.zones.filter(z=>(z.l===0||z.l===S.cu-1)&&z.pts.length>=3).length;
    if(J.faces.reduce((n,F)=>n+(F.cuivre.zones||[]).length,0)!==nz)throw new Error("zones extérieures : "+nz+" attendues");
  }finally{S.holes=[];}
});
T("STEP : importer le contour — aller-retour de l'exemple, origine gardée, perçages pas doublés, Ctrl+Z",()=>{
  exCharger(1);
  S.holes=[mkHole(S.board.x+5,S.board.y+5,3.2)];
  touch();
  const o=gOrigin(), bb=polyBBox(boardPoly()), nTrous=S.holes.length;
  const t=stepScene(stepSceneEditeur(),{carte:true,dessus:true},{}).texte;
  /* une autre carte, l'origine des fichiers restée où elle était */
  S.origin={x:o.x,y:o.y};S.fabOrigin=true;
  S.board.pts=[{x:o.x,y:o.y-10},{x:o.x+10,y:o.y-10},{x:o.x+10,y:o.y},{x:o.x,y:o.y}];boardChanged();
  S.holes=[];
  const avant=serialize();
  const r=stepImporterTexte(t,"carte.step");
  if(!r)throw new Error("import refusé");
  const b2=polyBBox(boardPoly());
  for(const k of ["x1","y1","x2","y2"])if(Math.abs(b2[k]-bb[k])>1e-3)throw new Error("contour : "+k+" "+b2[k]+" ≠ "+bb[k]);
  if(gOrigin().x!==o.x||gOrigin().y!==o.y||!S.fabOrigin)throw new Error("l'origine des fichiers doit rester");
  if(S.holes.length!==nTrous)throw new Error(S.holes.length+" trou(s) importé(s), "+nTrous+" attendu(s) : les pastilles et vias ne reviennent pas");
  stepImporterTexte(t,"carte.step");
  if(S.holes.length!==nTrous)throw new Error("réimporter ne double pas les trous");
  undo();        // le réimport n'a rien changé : son étape vide s'efface, un seul Ctrl+Z suffit
  if(serialize()!==avant)throw new Error("Ctrl+Z doit rendre la carte d'avant");
  if(stepImporterTexte("pas un STEP","x.step")!==null)throw new Error("un fichier illisible est refusé");
  exCharger(1);
});
T("STEP : lire une carte — découpes, trous, demi-trou dans le contour, face la plus grande, unité pouce",()=>{
  const ct=stepRondRect(-20,-10,40,25,5,8).map(p=>[p.x,p.y]);
  const J={titre:"T",ep:1.6,contour:ct,decoupes:[[[0,0],[8,0],[8,4],[0,4]]],trous:[[30,15,3.2],[-15,-5,2.5],[10,-10,1]],faces:[],
    composants:[{ref:"U1",face:0,corps:[[20,0],[30,0],[30,8],[20,8]],h:2}]};
  const t=stepScene(J,{carte:true,dessus:true},{}).texte, r=stepLireCarte(t);
  const arcs=ctrSegments(r.contour).filter(s=>s.t==="a").map(s=>Math.round(s.r*100)/100).sort().join();
  if(arcs!=="0.5,5,5,5,5")throw new Error("arcs du contour : "+arcs);
  if(r.decoupes.length!==1||JSON.stringify(r.trous)!=='[{"x":30,"y":15,"d":3.2},{"x":-15,"y":-5,"d":2.5}]')
    throw new Error(JSON.stringify(r.decoupes)+" "+JSON.stringify(r.trous));
  const pouce=stepLireCarte(t.replace("(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))",
    "(CONVERSION_BASED_UNIT('INCH',#1)LENGTH_UNIT()NAMED_UNIT(*))"));
  if(Math.abs(Math.max(...pouce.contour.map(p=>p.x))-40*25.4)>1e-3)throw new Error("pouces");
  if(!stepLireCarte("ISO-10303-21;\nDATA;\n#1=CARTESIAN_POINT('',(0.,0.,0.));\nENDSEC;").erreur)throw new Error("sans face plane");
});
T("STEP : un bouton à part ; fabrication.zip n'a plus de DXF",()=>{
  exCharger(1);
  if(buildFabFiles().files.some(f=>/\.dxf$/i.test(f.name))||FAB_GROUPES.some(([k])=>k==="dxf"))throw new Error("DXF au dossier de fabrication");
  if(STEP_CHOIX.map(([k])=>k).join()!=="carte,vias,dessus,dessous,cuivre,seri")throw new Error("cases : "+STEP_CHOIX.map(([k])=>k));
  /* carte nue légère : les vias percés seulement sur demande ; un trait = 2 droites + 2 arcs */
  const J=stepSceneEditeur(), nv=J.trous.filter(t=>t[3]).length;
  const cyl=o=>(stepScene(J,o,{}).texte.match(/CYLINDRICAL_SURFACE/g)||[]).length;
  if(!nv)throw new Error("l'exemple n'a pas de via traversant");
  if(cyl({carte:true,vias:true})<=cyl({carte:true}))throw new Error("la case vias ne perce rien de plus");
  const seri=stepScene(J,{seri:true},{}).texte, ns=J.faces.reduce((n,F)=>n+F.seri.segs.length,0);
  if((seri.match(/ADVANCED_FACE/g)||[]).length>6*(ns+J.faces.reduce((n,F)=>n+F.seri.pts.length,0)))throw new Error("sérigraphie encore facettée");
  const html=fs.readFileSync(path.join(__dirname,"..","editeur-pcb.html"),"utf8");
  if(!/id="bStep"/.test(html)||!/commun\/export-step\.js/.test(html))throw new Error("bouton ou script absent de la page");
});
TA("STEP : relu par OpenCascade (occt-import-js de WEB_3D), si présent",async()=>{
  const f=path.join(__dirname,"..","..","..","WEB_3D","vendor","occt","occt-import-js.js");
  if(!fs.existsSync(f)){console.log("     (occt-import-js absent : STEP non relu)");return;}
  const occt=await require(f)();
  exCharger(1);
  const r=stepScene(stepSceneEditeur(),{carte:true,dessus:true,dessous:true,cuivre:true,seri:true},{});
  const res=occt.ReadStepFile(new TextEncoder().encode(r.texte),null);
  if(!res.success||res.meshes.length<r.n.pieces)throw new Error("OpenCascade : "+res.success+", "+res.meshes.length+" maillage(s)");
  const carte=res.meshes.find(m=>m.name===fabBase()+"-CARTE");
  if(!carte)throw new Error("carte absente");
  const p=carte.attributes.position.array;
  let z1=Infinity,z2=-Infinity;
  for(let i=2;i<p.length;i+=3){z1=Math.min(z1,p[i]);z2=Math.max(z2,p[i]);}
  if(Math.abs(z2)>1e-6||Math.abs(z1+stackTotal())>1e-3)throw new Error("épaisseur relue : "+z1+" … "+z2);
});

function pdfTextes(pdf){
  const t=dfLatin(pdf);
  const res=/\/Font << \/F1 (\d+) 0 R \/F2 (\d+) 0 R >>/.exec(t);
  const cartes={};
  for(const [nom,id] of [["1",res[1]],["2",res[2]]]){
    const o=pdfObjet(t,id), tu=/\/ToUnicode (\d+) 0 R/.exec(o.dict);
    if(!tu)continue;
    const m=new Map(), cm=Buffer.from(pdfObjet(t,tu[1]).flux,"latin1").toString("latin1");
    for(const x of cm.matchAll(/<([0-9A-F]{4})> <([0-9A-F]+)>/g))
      m.set(x[1],Buffer.from(x[2],"hex").swap16().toString("utf16le"));
    cartes[nom]=m;
  }
  const out=[];
  for(const x of t.matchAll(/BT \/F(\d) [^\n]*?(<[0-9A-F]*>|\((?:\\.|[^\\)])*\)) Tj ET/g)){
    const s=x[2];
    if(s[0]==="<"){
      let o="";
      for(let i=1;i+4<=s.length-1;i+=4){const u=cartes[x[1]].get(s.substr(i,4));if(u==null)throw new Error("CID "+s.substr(i,4)+" sans /ToUnicode");o+=u;}
      out.push({f:x[1],s:o});
    }else out.push({f:x[1],s:s.slice(1,-1)});
  }
  return out;
}
function pdfXrefJuste(t){
  const sx=+(/startxref\n(\d+)\n%%EOF/.exec(t)||[])[1];
  const m=/^xref\n0 (\d+)\n/.exec(t.slice(sx));
  if(!m)throw new Error("table xref introuvable");
  const lignes=t.slice(sx+m[0].length).split("\n");
  for(let i=1;i<+m[1];i++){
    const off=+lignes[i].slice(0,10);
    if(!t.startsWith(i+" 0 obj\n",off))throw new Error("objet "+i+" : décalage "+off+" faux");
  }
  const re=/\/Length (\d+)[^>\n]*>>\nstream\n/g;let r;
  while((r=re.exec(t))){
    const fin=re.lastIndex+(+r[1]);
    if(t.slice(fin,fin+10)!=="\nendstream")throw new Error("longueur de flux fausse");
  }
}
const DF_NOTE_SYMB="Tolérance 10 kΩ ± 5 %, 4,7 µF, Tg ≥ 150 °C, ≤ 0,1 mm";
T("plans PDF : fonte embarquée — FontFile2, CIDFontType2, ToUnicode, sous-ensemble",()=>{
  exCharger(1);
  S.dessin={notes:DF_NOTE_SYMB};
  try{
    if(dfCfg().fonte!==true)throw new Error("la fonte embarquée est l'option par défaut");
    const pdf=dfPdfOctets(), t=dfLatin(pdf);
    pdfXrefJuste(t);
    for(const k of ["/FontFile2","/CIDFontType2","/ToUnicode","/Identity-H","/CIDToGIDMap /Identity","+PlansSans-Regular","+PlansSans-Bold"])
      if(t.indexOf(k)<0)throw new Error(k+" absent");
    if(t.indexOf("/WinAnsiEncoding")>=0)throw new Error("plus d'Helvetica quand les deux graisses sont embarquées");
    if((t.match(/\/FontFile2 /g)||[]).length!==2)throw new Error("deux fontes : normale et grasse");
    /* le sous-ensemble : bien plus petit que la fonte entière, et il a les
       glyphes de chaque caractère employé */
    const full=dffBase64(DF_FONTE_TTF.normal);
    const re=/\/Length (\d+) \/Length1 \d+ >>\nstream\n/g;let r;const subs=[];
    while((r=re.exec(t)))subs.push(Buffer.from(t.substr(re.lastIndex,+r[1]),"latin1"));
    for(const b of subs)if(!(b.length<full.length*0.6))throw new Error("sous-ensemble de "+b.length+" octets pour "+full.length);
    const Fo=dffLire(new Uint8Array(subs[0]));
    if(Fo.ng>=dffFonte("normal").ng/2)throw new Error(Fo.ng+" glyphes gardés sur "+dffFonte("normal").ng);
    const normaux=pdfTextes(pdf).filter(x=>x.f==="1").map(x=>x.s).join("");
    for(const ch of new Set(normaux)){
      const g=Fo.cmap.get(ch.codePointAt(0));
      if(!g)throw new Error("« "+ch+" » sans glyphe dans le sous-ensemble");
      if(ch.trim()&&Fo.loca[g+1]===Fo.loca[g])throw new Error("« "+ch+" » : glyphe vide");
    }
    for(const ch of "ΩµΩ±≥≤°É")if(normaux.indexOf(ch)>=0&&!Fo.cmap.get(ch.codePointAt(0)))throw new Error(ch);
  }finally{S.dessin=null;}
});
T("plans PDF : le texte se retrouve par la /ToUnicode — accents, Ω, µ, ±, °, ≤, ≥, invisibles",()=>{
  exCharger(1);
  S.dessin={notes:DF_NOTE_SYMB};
  try{
    const tx=pdfTextes(dfPdfOctets()).map(x=>x.s);
    const tout=tx.join("\n");
    if(tout.indexOf(DF_NOTE_SYMB)<0)throw new Error("note aux symboles mal relue : "+tx.filter(s=>/Tol/.test(s)).join(" | "));
    for(const s of ["U1","C3 100n","Épaisseur totale","Plan de fabrication","Tg ≥ "])
      if(tout.indexOf(s)<0)throw new Error("« "+s+" » introuvable dans le texte extrait");
    /* le centrage suit les vraies chasses : la largeur de « U1 » en PlansSans gras */
    const FE=dfFontePreparer(dfDocument().feuilles);
    if(Math.abs(FE.largeur("Wi",10,false)-dfLargeur("Wi",10,false))>1e-3)throw new Error("Liberation Sans doit avoir les chasses d'Helvetica");
    /* sans la fonte, Ω redevient « Ohm » : c'est le codage WinAnsi */
    S.dessin={notes:DF_NOTE_SYMB,fonte:false};
    const h=pdfTextes(dfPdfOctets()).map(x=>x.s).join("\n");
    if(h.indexOf("10 kOhm \\261 5 %")<0)throw new Error("repli WinAnsi : "+h.split("\n").filter(s=>/Tol/.test(s)));
  }finally{S.dessin=null;}
});
T("plans PDF : repli sur Helvetica — option décochée, fonte absente, réglage gardé",()=>{
  exCharger(1);
  S.dessin={fonte:false};
  try{
    const t=dfLatin(dfPdfOctets());
    if(t.indexOf("/FontFile2")>=0||t.indexOf("/WinAnsiEncoding")<0)throw new Error("décochée : Helvetica en WinAnsi");
    S.dessin=null;
    dfRegler("fonte",false);
    const a=serialize();loadDoc(JSON.parse(a),true);
    if(dfCfg().fonte!==false||serialize()!==a)throw new Error("le choix suit le document");
    dfRegler("fonte",true);
    /* la fonte qui ne se charge pas : le PDF sort quand même, en Helvetica */
    const avant=DFF_CACHE.normal;
    DFF_CACHE.normal=null;
    try{
      const t2=dfLatin(dfPdfOctets());
      if(t2.indexOf("/FontFile2")>=0||t2.indexOf("/Helvetica")<0)throw new Error("fonte absente : repli attendu");
      pdfXrefJuste(t2);
    }finally{DFF_CACHE.normal=avant;}
    /* un caractère que la fonte n'a pas : la substitution d'avant, puis « ? » */
    const Fo=dffFonte("normal");
    const g=dffGlyphes(Fo,"⌀✓ǎ日").map(x=>x.u).join("");
    if(g!=="ØOKa?")throw new Error(g);
  }finally{S.dessin=null;}
});
T("plans : vérification externe du PDF (pdftotext), si l'outil est là",()=>{
  const cp=require("child_process"), os=require("os");
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"plans-"));
  try{
    exCharger(1);
    S.dessin={notes:DF_NOTE_SYMB};
    const fpdf=path.join(dir,"plans.pdf");
    fs.writeFileSync(fpdf,dfPdfOctets());
    S.dessin=null;
    const p=cp.spawnSync("pdftotext",["-enc","UTF-8",fpdf,"-"],{encoding:"utf8"});
    if(p.error)console.log("     (pdftotext absent : PDF non vérifié)");
    else{
      if(p.status!==0)throw new Error("pdftotext : "+p.stderr);
      for(const s of ["10 kΩ","≥ 150","µF","U1","Épaisseur"])if(p.stdout.indexOf(s)<0)throw new Error("pdftotext ne retrouve pas « "+s+" »");
      if(/Syntax Error|Error/.test(p.stderr))throw new Error("pdftotext : "+p.stderr);
    }
  }finally{S.dessin=null;fs.rmSync(dir,{recursive:true,force:true});}
});

/* ==========================================================================
   Master Drawing : la fonte des plans, en TrueType simple (04-pdf-masterdraw.js,
   33-draftsman-export.js)
   ========================================================================== */
/* Un sous-ensemble de fonte simple : sa cmap (1,0) de format 6, code d'un
   octet → glyphe, et si un glyphe est vide (loca longue). */
function mdCmap6(u8){
  const dv=new DataView(u8.buffer,u8.byteOffset,u8.byteLength), tab={};
  for(let i=0;i<dv.getUint16(4);i++)
    tab[String.fromCharCode(...u8.subarray(12+16*i,16+16*i))]=dv.getUint32(12+16*i+8);
  const C=tab.cmap, vide=g=>dv.getUint32(tab.loca+4*g+4)===dv.getUint32(tab.loca+4*g);
  if(dv.getInt16(tab.head+50)!==1)throw new Error("loca longue attendue");
  for(let i=0;i<dv.getUint16(C+2);i++){
    const o=C+dv.getUint32(C+8+8*i);
    if(dv.getUint16(C+4+8*i)===1&&dv.getUint16(C+6+8*i)===0&&dv.getUint16(o)===6){
      const a=dv.getUint16(o+6), c6=new Map();
      for(let k=0;k<dv.getUint16(o+8);k++)c6.set(a+k,dv.getUint16(o+10+2*k));
      return {c6,vide};
    }
  }
  throw new Error("pas de cmap (1,0) de format 6");
}
T("master drawing : fonte embarquée — FontFile2, ToUnicode, accents et symboles retrouvés",()=>{
  exCharger(1);
  S.dessin=null;
  projOuvrir("Éclairage 10 kΩ");
  try{
    if(dfCfg().fonte!==true)throw new Error("la fonte embarquée est l'option par défaut");
    const pdf=mdPdf(), t=dfLatin(pdf);
    pdfXrefJuste(t);
    for(const k of ["/Subtype /TrueType","/ToUnicode","+PlansSans-Regular","+PlansSans-Bold"])
      if(t.indexOf(k)<0)throw new Error(k+" absent");
    if((t.match(/\/FontFile2 /g)||[]).length!==2)throw new Error("deux fontes embarquées : normale et grasse");
    if(t.indexOf("/Helvetica")>=0)throw new Error("aucune fonte substituée quand la fonte est embarquée");
    if(!/\/FontDescriptor \/FontName \/[A-Z]{6}\+PlansSans-Regular \/Flags 4 /.test(t))throw new Error("fonte simple symbolique (Flags 4)");
    /* le contenu reste lisible en clair : l'ASCII garde son code */
    if(t.indexOf("(SHEET: 1 / ")<0||t.indexOf("(REV: A)")<0)throw new Error("le contenu ASCII doit se lire tel quel");
    /* le texte retrouvé : accents, Ω, µ, ±, °, ≥, ε */
    const tx=mdTextes(pdf), tout=tx.map(x=>x.s).join("\n");
    for(const s of ["TITLE: Éclairage 10 kΩ-PCB-MASTER-DRAWING","≥ 100 V","≥ 20 µm","(±10%)","150 °C","εr 4.30","118–236 µin (3–6 µm)"])
      if(tout.indexOf(s)<0)throw new Error("« "+s+" » introuvable dans le texte extrait");
    /* le sous-ensemble : petit, et chaque code a son glyphe dessiné */
    const re=/\/Length (\d+) \/Length1 \d+ >>\nstream\n/g;let r;const subs=[];
    while((r=re.exec(t)))subs.push(new Uint8Array(Buffer.from(t.substr(re.lastIndex,+r[1]),"latin1")));
    const full=dffBase64(DF_FONTE_TTF.normal);
    if(subs.length!==2||subs.some(b=>!(b.length<full.length*0.5)))throw new Error("sous-ensembles : "+subs.map(b=>b.length));
    const {c6,vide}=mdCmap6(subs[0]);
    const normaux=tx.filter(x=>x.f==="1").map(x=>x.s).join("");
    const tu=new Map();
    const id=/\/Font << \/F1 (\d+) 0 R/.exec(t)[1];
    for(const x of pdfObjet(t,/\/ToUnicode (\d+) 0 R/.exec(pdfObjet(t,id).dict)[1]).flux.matchAll(/<([0-9A-F]{2})> <((?:[0-9A-F]{4})+)>/g))
      tu.set(Buffer.from(x[2],"hex").swap16().toString("utf16le"),parseInt(x[1],16));
    for(const ch of new Set(normaux)){
      const g=c6.get(tu.get(ch));
      if(!g)throw new Error("« "+ch+" » sans glyphe dans le sous-ensemble");
      if(ch.trim()&&vide(g))throw new Error("« "+ch+" » : glyphe vide");
    }
  }finally{projFermer();S.dessin=null;}
});
T("master drawing : repli sur Helvetica en WinAnsi — option décochée, fonte absente",()=>{
  exCharger(1);
  projOuvrir("Éclairage 10 kΩ");
  S.dessin={fonte:false};
  try{
    const t=dfLatin(mdPdf());
    pdfXrefJuste(t);
    if(t.indexOf("/FontFile2")>=0)throw new Error("décochée : rien d'embarqué");
    for(const k of ["/BaseFont /Helvetica /Encoding /WinAnsiEncoding","/BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding"])
      if(t.indexOf(k)<0)throw new Error(k+" absent");
    /* WinAnsi : É et ± en un octet, Ω en « Ohm », ≥ en « >= » */
    for(const s of ["TITLE: \\311clairage 10 kOhm-PCB","(\\26110%)",">= 100 V","150 \\260C"])
      if(t.indexOf(s)<0)throw new Error("« "+s+" » attendu en WinAnsi");
    /* la fonte qui ne se charge pas : Helvetica aussi, même cochée */
    S.dessin=null;
    const avant=DFF_CACHE.gras;
    DFF_CACHE.gras=null;
    try{
      const t2=dfLatin(mdPdf());
      pdfXrefJuste(t2);
      if(t2.indexOf("/FontFile2")>=0||t2.indexOf("/BaseFont /Helvetica-Bold")<0)throw new Error("fonte absente : repli attendu");
    }finally{DFF_CACHE.gras=avant;}
  }finally{projFermer();S.dessin=null;}
});
/* Les pages du Master Drawing, dans l'ordre : leur flux et leurs textes, avec
   position (mm depuis le haut, comme la mise en page) et largeur exacte, lue
   dans les /Widths de la fonte embarquée. */
function mdPages(pdf){
  const t=dfLatin(pdf), mm=v=>v*25.4/72;
  const res=/\/Font << \/F1 (\d+) 0 R \/F2 (\d+) 0 R/.exec(t);
  const larg={};
  for(const [nom,id] of [["1",res[1]],["2",res[2]]]){
    const d=pdfObjet(t,id).dict, fc=/\/FirstChar (\d+)/.exec(d), w=/\/Widths \[([^\]]*)\]/.exec(d);
    if(!fc||!w)throw new Error("fonte F"+nom+" sans /Widths : la fonte embarquée est attendue");
    larg[nom]={c0:+fc[1],w:w[1].trim().split(/\s+/).map(Number)};
  }
  const kids=/\/Type \/Pages \/Kids \[([^\]]*)\]/.exec(t)[1].match(/\d+(?= 0 R)/g);
  return kids.map(id=>{
    const flux=pdfObjet(t,/\/Contents (\d+) 0 R/.exec(pdfObjet(t,id).dict)[1]).flux;
    const textes=[];
    for(const l of flux.split("\n")){
      const m=/^BT \/F(\d) ([\d.]+) Tf [\d.]+ g ([\d.-]+) ([\d.-]+) Td \((.*)\) Tj ET$/.exec(l);
      if(!m)continue;
      const s=m[5].replace(/\\([0-7]{3}|.)/g,(a,b)=>b.length===3?String.fromCharCode(parseInt(b,8)):b);
      const L=larg[m[1]], pt=+m[2];
      let w=0;
      for(const c of s)w+=L.w[c.charCodeAt(0)-L.c0]||0;
      const x=mm(+m[3]), y=297-mm(+m[4]);
      textes.push({f:m[1],pt,s,x,y,w:mm(w/1000*pt),
        b:{x1:x,x2:x+mm(w/1000*pt),y1:y-mm(0.9*pt),y2:y+mm(0.22*pt)}});
    }
    return {flux,textes};
  });
}
const mdDisjointes=(a,b)=>a.x2<=b.x1||b.x2<=a.x1||a.y2<=b.y1||b.y2<=a.y1;
/* La boîte, en mm depuis le haut, des coordonnées des lignes `lignes` du flux. */
function mdBoite(lignes){
  const b={x1:Infinity,y1:Infinity,x2:-Infinity,y2:-Infinity};
  for(const l of lignes){
    /* « x y m », « x1 y1 x2 y2 x3 y3 c », « x y m x y l S » : des couples */
    const n=l.trim().split(/\s+/).filter(x=>/^-?\d+(\.\d+)?$/.test(x)).map(Number);
    for(let i=0;i+1<n.length;i+=2){
      const x=n[i]*25.4/72, y=297-n[i+1]*25.4/72;
      b.x1=Math.min(b.x1,x);b.x2=Math.max(b.x2,x);b.y1=Math.min(b.y1,y);b.y2=Math.max(b.y2,y);
    }
  }
  return b;
}
T("master drawing : épaisseurs de l'empilage en millimètres, cuivre et vernis compris",()=>{
  exCharger(1);
  S.dessin=null;
  const P=mdPages(mdPdf()).find(p=>p.textes.some(x=>x.s==="Stackup table:   Unit = Millimeter"));
  if(!P)throw new Error("page de l'empilage introuvable");
  /* la colonne « Thickness » : x = marge + 7 + 31 + 24 + 62 + 2 mm */
  const col=P.textes.filter(x=>Math.abs(x.x-(16+7+31+24+62+2))<0.2&&/^\d+\.\d+ mm$/.test(x.s));
  const total=col.filter(x=>x.f==="2"), cel=col.filter(x=>x.f==="1").map(x=>parseFloat(x.s));
  if(total.length!==1||total[0].s!==fmt(stackTotal(),3)+" mm")throw new Error("total : "+total.map(x=>x.s));
  if(cel.length!==S.cu+(S.cu-1)+2)throw new Error(cel.length+" épaisseurs pour "+S.cu+" cuivres");
  /* l'unité juste : chaque couche plus mince que la carte, et la somme fait l'empilage */
  if(cel.some(v=>!(v>0&&v<stackTotal())))throw new Error("une épaisseur dépasse la carte : "+cel.join(" "));
  const somme=cel.reduce((a,v)=>a+v,0), att=stackLam()+2*S.stack.maskT;
  if(Math.abs(somme-att)>5e-4)throw new Error("somme "+somme+" mm pour "+att+" mm");
  for(let i=0;i<S.cu;i++){
    const s=fmt(cuT(i),4).replace(/0$/,"")+" mm";
    if(!col.some(x=>x.s===s))throw new Error("cuivre L"+(i+1)+" : « "+s+" » attendu");
  }
  if(!col.some(x=>x.s===fmt(S.stack.maskT,4).replace(/0$/,"")+" mm"))throw new Error("vernis en mm");
  if(P.textes.some(x=>/^\d{2,}\.\d{3} mm$/.test(x.s)&&parseFloat(x.s)>=10))throw new Error("une épaisseur en µm écrite « mm »");
});
T("master drawing : le contour de carte dans son cadre, au-dessus du cartouche",()=>{
  for(const [w,h] of [[0,0],[30,80]]){
    exCharger(1);
    S.dessin=null;
    if(w){S.board={x:0,y:0,w,h,pts:null};boardChanged();}
    try{
      const P=mdPages(mdPdf()).find(p=>p.textes.some(x=>x.s==="BOARD OUTLINE DRAWING"));
      if(!P)throw new Error("page du contour introuvable");
      const L=P.flux.split("\n");
      const i=L.indexOf("q 0.6 G 0.5 w"), j=L.indexOf("Q",i);
      if(i<0||j<0)throw new Error("tracé du contour introuvable");
      const C=mdBoite(L.slice(i+1,j));
      const rect=re=>{const n=re.split(" ").slice(-6,-2).map(Number).map(v=>v*25.4/72);
        return {x1:n[0],x2:n[0]+n[2],y2:297-n[1],y1:297-n[1]-n[3]};};
      const cad=L.filter(l=>/ 0\.400 w .* re S$/.test(l)).map(rect).find(r=>Math.abs(r.x2-r.x1-110)<0.01);
      const car=L.filter(l=>/ 0\.500 w .* re S$/.test(l)).map(rect).find(r=>Math.abs(r.x2-r.x1-178)<0.01);
      if(!cad||!car)throw new Error("cadre ou cartouche introuvable");
      const e=0.01;
      if(C.x1<cad.x1-e||C.x2>cad.x2+e||C.y1<cad.y1-e||C.y2>cad.y2+e)
        throw new Error("contour hors du cadre : "+JSON.stringify(C)+" dans "+JSON.stringify(cad));
      if(!(C.y2<car.y1&&cad.y2<car.y1))throw new Error("le contour descend sur le cartouche");
      /* à l'échelle, centré : marges égales, proportions de la carte */
      const B=boardPoly(), bw=Math.max(...B.map(p=>p.x))-Math.min(...B.map(p=>p.x)), bh=Math.max(...B.map(p=>p.y))-Math.min(...B.map(p=>p.y));
      if(Math.abs((C.x2-C.x1)/(C.y2-C.y1)-bw/bh)>2e-3)throw new Error("proportions faussées");
      if(Math.abs((C.x1-cad.x1)-(cad.x2-C.x2))>0.01||Math.abs((C.y1-cad.y1)-(cad.y2-C.y2))>0.01)throw new Error("contour décentré");
      /* les cotes ne croisent pas leurs traits d'attache */
      const hT=P.textes.find(x=>x.s===fmt(bh,2)+" mm"), wT=P.textes.find(x=>x.s===fmt(bw,2)+" mm");
      if(!hT||!wT||hT.b.x2>cad.x1-1.5||wT.b.y1<cad.y2+1.5)throw new Error("cote sur son trait d'attache");
    }finally{exCharger(1);}
  }
});
T("master drawing : le schéma de l'anneau ne touche aucun texte de la page 1",()=>{
  exCharger(1);
  S.dessin=null;
  const P=mdPages(mdPdf())[0], L=P.flux.split("\n");
  const cer=[];
  for(let i=0;i<L.length;i++)if(L[i]==="0.500 G 0.4 w")cer.push(mdBoite(L.slice(i+1,i+6)));
  if(cer.length!==2)throw new Error("deux cercles attendus, "+cer.length);
  const lab=P.textes.find(x=>x.s==="Annular ring");
  if(!lab)throw new Error("légende du schéma absente");
  const S1={x1:Math.min(cer[0].x1,lab.b.x1),x2:Math.max(cer[0].x2,lab.b.x2),y1:Math.min(cer[0].y1,lab.b.y1),y2:Math.max(cer[0].y2,lab.b.y2)};
  const autres=P.textes.filter(x=>x!==lab);
  const touche=autres.filter(x=>!mdDisjointes(x.b,S1));
  if(touche.length)throw new Error("le schéma touche « "+touche.map(x=>x.s).join(" », « ")+" »");
  /* dans la section « Pattern », avant « Surface details » */
  const yP=autres.find(x=>x.s==="PATTERN").y, yS=autres.find(x=>x.s==="SURFACE DETAILS").y;
  if(!(S1.y1>yP&&S1.y2<yS-4))throw new Error("schéma hors de sa section");
  const via=autres.find(x=>x.s.startsWith("Via protection"));
  if(!(S1.x2<via.b.x1))throw new Error("le schéma doit rester à gauche de la colonne de droite");
});
T("master drawing : vérification externe (pdffonts, pdftotext, pypdf), si les outils sont là",()=>{
  const cp=require("child_process"), os=require("os");
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"md-"));
  try{
    exCharger(1);
    projOuvrir("Éclairage 10 kΩ");
    const f=path.join(dir,"md.pdf");
    try{fs.writeFileSync(f,mdPdf());}finally{projFermer();}
    const pf=cp.spawnSync("pdffonts",[f],{encoding:"utf8"});
    if(pf.error)console.log("     (pdffonts absent)");
    else{
      const l=pf.stdout.trim().split("\n").slice(2);
      if(l.length!==2||l.some(x=>!/PlansSans-(Regular|Bold) +TrueType .* yes yes yes /.test(x)))throw new Error("pdffonts : "+pf.stdout);
    }
    const p=cp.spawnSync("pdftotext",["-enc","UTF-8",f,"-"],{encoding:"utf8"});
    if(p.error)console.log("     (pdftotext absent)");
    else{
      if(p.status!==0||/Error/.test(p.stderr))throw new Error("pdftotext : "+p.stderr);
      for(const s of ["Éclairage 10 kΩ","≥ 100 V","µm","±10%","150 °C","SHEET: 1 /"])
        if(p.stdout.indexOf(s)<0)throw new Error("pdftotext ne retrouve pas « "+s+" »");
    }
    const py="import sys\nfrom pypdf import PdfReader\nr=PdfReader(sys.argv[1],strict=True)\n"+
             "sys.stdout.buffer.write('\\n'.join(p.extract_text() for p in r.pages).encode('utf-8'))";
    const e=cp.spawnSync("python3",["-c",py,f],{encoding:"utf8"});
    if(e.error||/No module named/.test(e.stderr||""))console.log("     (pypdf absent)");
    else{
      if(e.status!==0)throw new Error("pypdf : "+e.stderr);
      for(const s of ["Éclairage 10 kΩ","≥ 20 µm","εr"])if(e.stdout.indexOf(s)<0)throw new Error("pypdf ne retrouve pas « "+s+" »");
    }
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

if(require.main===module)require("./commun.js").fin();
