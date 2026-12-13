/* =============================================================================
   editeur-pcb/test/essais-contraintes.js
   Banc d'essai de l'éditeur PCB — gestionnaire de contraintes, topologie et
   moignons, contre-perçage.
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-contraintes.js
   (ou node editeur-pcb/test/harness.js contraintes).
   ============================================================================= */
"use strict";
const {fs,firstDiff,T,carteVide,dfLatin,mdPdf,mdTextes}=require("./commun.js");

/* ==========================================================================
   Gestionnaire de contraintes (01-core.js : modèle ; 30-contraintes.js)
   ========================================================================== */
function cmRaz(){S.contraintes=cmNorm(null);}
function cmMsgs(){runDrc();return S.drc.filter(d=>/^(Contrainte|Groupe) /.test(d.msg));}
T("contraintes : vides, rien ne change — isolation, DRC, routeur",()=>{
  exCharger(1);cmRaz();
  const a="+3V3", b="USB_DP";
  const attendu=Math.max(classOf(a).clr,classOf(b).clr);
  if(clrK(a,b)!==attendu)throw new Error("clrK a changé : "+clrK(a,b));
  if(clrK(a,b,"trk","trk")!==Math.max(attendu,matGet("trk","trk")))throw new Error("clrK a changé");
  if(cmClrMax()!==0||cmClrClasses(a,b)!==0)throw new Error("matrice vide : 0 attendu");
  if(cmMsgs().length)throw new Error("aucun défaut de contrainte attendu sur une carte sans contrainte");
});
T("contraintes : lecture bornée, aller-retour neutre",()=>{
  const n=cmNorm({classes:{Rapide:{z:"50",zTol:-3,lMax:1e9,viasMax:2.6,couches:[0,"3",99,-1,0]}},
    nets:{X:{},Y:"n'importe quoi",Z:{lMin:5}},matrice:{"B|A":0.3,"C|D":-1,"E":2,"F|G":"x"},
    groupes:[{nom:"G",nets:["N1","N1","N2"],mode:"ps",tol:"abc",ref:"inconnu"},{nom:"",nets:["a"]},
             {id:"g1",nom:"H",nets:["N3"]},{id:"g1",nom:"I",nets:["N4"]}]});
  const r=n.classes.Rapide;
  if(r.z!==50||r.zTol!==undefined||r.lMax!==undefined||r.viasMax!==3||JSON.stringify(r.couches)!=="[0,3]")
    throw new Error("règle de classe mal bornée : "+JSON.stringify(r));
  if(Object.keys(n.nets).join()!=="Z")throw new Error("règles de net vides gardées : "+JSON.stringify(n.nets));
  if(JSON.stringify(n.matrice)!=='{"A|B":0.3}')throw new Error("matrice : "+JSON.stringify(n.matrice));
  if(n.groupes.length!==3)throw new Error("groupes : "+JSON.stringify(n.groupes));
  const g=n.groupes[0];
  if(g.nets.join()!=="N1,N2"||g.mode!=="ps"||g.tol!==10||g.ref!=="")throw new Error("groupe : "+JSON.stringify(g));
  if(n.groupes[1].id===n.groupes[2].id)throw new Error("identifiants de groupe en double");
  exCharger(1);
  S.contraintes=n;
  const a=serialize();
  loadDoc(JSON.parse(a),true);
  if(serialize()!==a)throw new Error("l'aller-retour change le document");
  cmRaz();
});
T("contraintes : le net l'emporte sur sa classe, la classe sur le défaut",()=>{
  exCharger(1);cmRaz();
  const net="SPI_CS", cl=className(net);
  cmPoser("classes",cl,"lMax","30");
  let r=cmRegleDe(net);
  if(!r.lMax||r.lMax.v!==30||r.lMax.src!=="classe")throw new Error("héritage de classe : "+JSON.stringify(r.lMax));
  if(r.zTol.v!==10||r.zTol.src!=="défaut")throw new Error("tolérance par défaut : "+JSON.stringify(r.zTol));
  cmPoser("nets",net,"lMax","60");
  r=cmRegleDe(net);
  if(r.lMax.v!==60||r.lMax.src!=="net")throw new Error("le net doit l'emporter : "+JSON.stringify(r.lMax));
  cmPoser("nets",net,"lMax","");
  if(cmRegleDe(net).lMax.src!=="classe")throw new Error("vider le champ rend la classe");
  cmRaz();
});
T("contraintes : longueur, vias, couches au DRC ; un net non routé n'est pas jugé",()=>{
  exCharger(1);cmRaz();
  const M=cmMesures(), m=M.get("SPI_CS");
  if(!(m.len>40))throw new Error("SPI_CS routé sur plus de 40 mm attendu : "+m.len);
  cmPoser("nets","SPI_CS","lMax",String(Math.floor(m.len-1)));
  cmPoser("nets","GND","viasMax","1");
  const l=m.couches[0];
  cmPoser("nets","SPI_CS","couches",String(((l+1)%S.cu)+1));
  const d=cmMsgs().map(x=>x.msg);
  if(!d.some(x=>/^Contrainte SPI_CS : longueur .* au-delà du maximum/.test(x)))throw new Error("longueur max : "+d.join(" | "));
  if(!d.some(x=>/^Contrainte GND : \d+ via\(s\) pour 1 admis/.test(x)))throw new Error("vias max : "+d.join(" | "));
  if(!d.some(x=>/^Contrainte SPI_CS : routé sur L\d/.test(x)))throw new Error("couches : "+d.join(" | "));
  /* même contrainte sur un net sans cuivre : rien */
  const save=S.tracks;
  S.tracks=S.tracks.filter(t=>t.net!=="SPI_CS");touch();
  if(cmMsgs().some(x=>/SPI_CS/.test(x.msg)))throw new Error("un net non routé ne se juge pas");
  S.tracks=save;touch();
  cmRaz();
});
T("contraintes : impédance cible, tenue ou non",()=>{
  exCharger(1);cmRaz();
  const m=cmMesures().get("RF_ANT");
  if(m.z0min==null)throw new Error("Z₀ de RF_ANT non calculée");
  const cl=className("RF_ANT");
  cmPoser("classes",cl,"z",String(Math.round(m.z0min)));
  if(cmVerifier("RF_ANT",m,cmRegleDe("RF_ANT")).length)throw new Error("Z tenue : aucun écart attendu");
  cmPoser("classes",cl,"z",String(Math.round(m.z0min*2)));
  const f=cmVerifier("RF_ANT",cmMesures().get("RF_ANT"),cmRegleDe("RF_ANT"));
  if(f.length!==1||f[0].cle!=="z"||f[0].info)throw new Error("Z hors tolérance : "+JSON.stringify(f));
  cmRaz();
});
T("contraintes : largeur pour une impédance, couche par couche",()=>{
  exCharger(1);cmRaz();
  const w=cmLargeurPourZ(50,0);
  if(!(w>0.05&&w<3))throw new Error("largeur 50 Ω en L1 : "+w);
  const z=ltZ0(dpStripGeom(0),w);
  if(Math.abs(z-50)>0.2)throw new Error("la largeur trouvée donne "+z+" Ω");
  const plan=[...Array(S.cu).keys()].find(l=>["gnd","pwr","shield"].includes(layerRole(l)));
  if(plan!=null&&cmLargeurPourZ(50,plan)!==null)throw new Error("un plan ne porte pas de piste");
  const cl=className("RF_ANT");
  cmPoser("classes",cl,"z","50");
  const w0=classOf("RF_ANT").w;
  const ww=cmAppliquerLargeurZ(cl,0);
  if(Math.abs(classWidth("RF_ANT",0)-ww)>1e-9)throw new Error("largeur de L1 non appliquée");
  if(classOf("RF_ANT").w!==w0)throw new Error("la largeur générale de la classe ne bouge pas");
  undo();
  if(classOf("RF_ANT").wL)throw new Error("Ctrl+Z doit retirer la largeur par couche");
  const toutes=cmAppliquerLargeurZ(cl);
  const sig=[...Array(S.cu).keys()].filter(l=>!["gnd","pwr","shield"].includes(layerRole(l)));
  if(Object.keys(toutes).length!==sig.length)throw new Error("une largeur par couche de signal : "+JSON.stringify(toutes));
  undo();
  cmRaz();
});
T("contraintes : isolation entre classes — routeur et DRC, paire intacte, Ctrl+Z",()=>{
  exCharger(1);cmRaz();
  const a="+3V3", b="SPI_CS", ca=className(a), cb=className(b);
  const avant=clrK(a,b), mx=maxClr();
  cmPoserMatrice(ca,cb,"0,9");
  if(clrK(a,b)!==0.9||clrK(a,b,"trk","via")<0.9)throw new Error("matrice non appliquée : "+clrK(a,b));
  if(clrK(b,a)!==0.9)throw new Error("la case vaut dans les deux sens");
  if(maxClr()<0.9||pnsMaxClr()<0.9)throw new Error("la marge d'interrogation doit l'inclure");
  /* les deux nets d'une paire différentielle gardent l'écart de leur règle */
  const p=S.dpPairs[0];
  const gap=clrK(p.p,p.n);
  cmPoserMatrice(className(p.p),className(p.n),"2");
  if(clrK(p.p,p.n)!==gap)throw new Error("la paire perd son écart : "+clrK(p.p,p.n));
  undo();undo();
  if(clrK(a,b)!==avant||maxClr()!==mx)throw new Error("Ctrl+Z ne rend pas l'isolation d'avant");
  cmRaz();
});
T("contraintes : groupe d'appariement — cible, tolérance, serpentin",()=>{
  exCharger(1);cmRaz();
  const g=cmNouveauGroupe("SPI",["SPI_CS","SPI_MISO","SPI_MOSI","SPI_SCK"],"mm",1);
  const M=cmMesures();
  const e=cmEvaluerGroupe(g);
  const plusLong=["SPI_CS","SPI_MISO","SPI_MOSI","SPI_SCK"].reduce((x,y)=>M.get(y).len>M.get(x).len?y:x);
  if(e.refNet!==plusLong||Math.abs(e.cible-M.get(plusLong).len)>1e-9)throw new Error("cible : le plus long attendu");
  const court=e.membres.find(x=>x.net==="SPI_SCK");
  if(court.ok)throw new Error("SPI_SCK est hors tolérance");
  const manque=cmManqueLongueur("SPI_SCK");
  if(Math.abs(manque-(M.get(plusLong).len-M.get("SPI_SCK").len))>1e-3)throw new Error("serpentin : "+manque);
  if(cmManqueLongueur(plusLong)!==null)throw new Error("la référence n'a rien à ajouter");
  if(!cmMsgs().some(x=>/^Groupe SPI : SPI_SCK à -/.test(x.msg)))throw new Error("DRC du groupe absent");
  /* une paire différentielle garde la priorité au serpentin */
  const t=S.tracks.find(x=>x.net===S.dpPairs[0].p);
  if(!dpSkewForTrack(t))throw new Error("la paire doit rester la première cible");
  /* référence choisie, et en délai */
  cmGroupeModifier(g.id,x=>{x.ref="SPI_MOSI";x.mode="ps";x.tol=5;});
  const e2=cmEvaluerGroupe(cmNorm(S.contraintes).groupes[0]);
  if(e2.refNet!=="SPI_MOSI"||Math.abs(e2.cible-M.get("SPI_MOSI").ps)>1e-6)throw new Error("référence en délai : "+e2.refNet);
  /* tolérance large : tout tient */
  cmGroupeModifier(g.id,x=>{x.mode="mm";x.tol=100;});
  if(cmMsgs().some(x=>/^Groupe /.test(x.msg)))throw new Error("tolérance de 100 mm : rien à signaler");
  cmGroupeSupprimer(g.id);
  if(S.contraintes.groupes.length)throw new Error("groupe non supprimé");
  /* tolérance vide (null du champ) : le défaut, pas ± 0 */
  const d1=cmNouveauGroupe("D1",["SPI_CS","SPI_SCK"],"mm",null), d2=cmNouveauGroupe("D2",["SPI_CS","SPI_SCK"],"ps",null);
  if(d1.tol!==0.5||d2.tol!==10)throw new Error("tolérance vide : "+d1.tol+" / "+d2.tol);
  cmRaz();
});
T("contraintes : règles physiques des classes, nouvelle carte, CSV, fenêtre",()=>{
  exCharger(1);cmRaz();
  const cl=S.classes[0].name, w0=S.classes[0].w;
  if(cmPoserPhysique(cl,"w","abc")!==false||S.classes[0].w!==w0)throw new Error("valeur refusée attendue");
  if(!cmPoserPhysique(cl,"w","0,33")||S.classes[0].w!==0.33)throw new Error("largeur non posée");
  undo();
  if(S.classes[0].w!==w0)throw new Error("Ctrl+Z sur la largeur");
  cmPoser("classes",cl,"z","55");
  cmPoserMatrice(S.classes[0].name,S.classes[1].name,"0.5");
  cmPoser("nets","SPI_CS","lMax","10");
  cmNouveauGroupe("X",["SPI_CS","SPI_SCK"],"mm",1);
  const csv=cmCsv();
  if(!/^Net;Classe;Longueur/.test(csv)||!/\nSPI_CS;[^\n]*;faute;/.test(csv))throw new Error("CSV : "+csv.slice(0,300));
  const conf=global.confirm;global.confirm=()=>true;
  try{newDoc();}finally{global.confirm=conf;}
  if(!S.contraintes.classes[cl]||!Object.keys(S.contraintes.matrice).length)throw new Error("une carte neuve garde les classes et la matrice");
  if(Object.keys(S.contraintes.nets).length||S.contraintes.groupes.length)throw new Error("une carte neuve perd nets et groupes");
  exCharger(1);cmRaz();
  for(const [o] of CM_ONGLETS){cmOuvrir(o);}
  cmFermer();
});
T("contraintes : impédances contrôlées au plan de fabrication",()=>{
  exCharger(1);cmRaz();
  if(dfImpedances().length)throw new Error("sans Z cible, pas de tableau");
  const cl=className("RF_ANT");
  cmPoser("classes",cl,"z","50");
  const imp=dfImpedances();
  if(imp.length!==1||imp[0].classe!==cl||!/L1 : /.test(imp[0].largeurs))throw new Error(JSON.stringify(imp));
  const doc=dfDocument();
  if(!dfChercher(doc,"impedances controlees").length)throw new Error("tableau absent du plan");
  if(!dfChercher(doc,cl).some(h=>h.cat==="impedance"))throw new Error("classe absente du tableau");
  cmRaz();
});

T("largeur par couche : sans réglage, la largeur de la classe partout",()=>{
  exCharger(1);
  for(const c of S.classes)if(c.wL)throw new Error("une carte d'exemple n'a pas de largeur par couche");
  for(let l=0;l<S.cu;l++)if(classWidth("SPI_CS",l)!==classOf("SPI_CS").w)throw new Error("L"+(l+1));
  if(classWidth("SPI_CS")!==classOf("SPI_CS").w)throw new Error("sans couche : la largeur générale");
});
T("largeur par couche : lecture bornée, aller-retour neutre",()=>{
  const c=normClass({name:"X",w:0.2,wL:{"0":0.37,"3":"0.12","9":0.01,"a":1,"-1":0.3,"2":99}},0);
  if(JSON.stringify(c.wL)!=='{"0":0.37,"3":0.12}')throw new Error(JSON.stringify(c.wL));
  if("wL" in normClass({name:"Y",w:0.2,wL:{"0":0}},0))throw new Error("une table vide ne s'écrit pas");
  exCharger(1);
  cmPoserLargeurCouche(className("SPI_CS"),3,"0,18");
  const a=serialize();
  loadDoc(JSON.parse(a),true);
  if(serialize()!==a)throw new Error("l'aller-retour change le document");
  if(classWidth("SPI_CS",3)!==0.18||classWidth("SPI_CS",0)!==classOf("SPI_CS").w)throw new Error("largeur perdue");
  if(cmPoserLargeurCouche(className("SPI_CS"),3,"0,01")!==false)throw new Error("0,01 mm doit être refusé");
  cmPoserLargeurCouche(className("SPI_CS"),3,"");
  if(classOf("SPI_CS").wL)throw new Error("vider la case rend la largeur de la classe");
});
T("largeur par couche : le routeur la prend, et en change au via",()=>{
  setCuCount(4);
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();
  S.avoid=false;
  const cl=defClass(), avant=cl.wL;
  cl.wL={0:0.42,3:0.17};
  try{
    setMode("track");S.active=0;
    startRoute(0,0,true);
    if(S.route.w!==0.42)throw new Error("départ sur L1 : 0,42 attendu, "+S.route.w);
    updateRoute(0,10);stepRoute();
    routeToLayer(3);
    if(S.route.w!==0.17)throw new Error("après le via vers L4 : 0,17 attendu, "+S.route.w);
    updateRoute(10,10);stepRoute();
    routeToLayer(1);
    if(S.route.w!==cl.w)throw new Error("L2 sans réglage : la largeur de la classe, "+S.route.w);
    updateRoute(10,20);stepRoute();
    commitRoute();setMode("select");
    const w=S.tracks.map(t=>t.l+":"+t.w).join(" ");
    if(w!=="0:0.42 3:0.17 1:"+cl.w)throw new Error("chaque tronçon garde la largeur de sa couche : "+w);
  }finally{cl.wL=avant;if(!avant)delete cl.wL;S.avoid=true;setCuCount(2);}
});
T("largeur par couche : DRC, alignement sur la classe, report des couches",()=>{
  exCharger(1);
  const t=S.tracks.find(x=>x.net==="SPI_CS"), cl=classOf("SPI_CS");
  cmPoserLargeurCouche(cl.name,t.l,String(t.w+0.1));
  runDrc();
  const d=S.drc.filter(x=>/^Piste de .* de la classe /.test(x.msg)&&/ sur L\d/.test(x.msg));
  if(!d.length)throw new Error("piste plus fine que la largeur de sa couche : défaut attendu");
  applyClasses();
  if(S.tracks.filter(x=>x.net==="SPI_CS"&&x.l===t.l).some(x=>Math.abs(x.w-cl.wL[t.l])>1e-9))
    throw new Error("aligner sur la classe doit prendre la largeur de la couche");
  if(S.tracks.filter(x=>x.net==="SPI_CS"&&x.l!==t.l).some(x=>Math.abs(x.w-cl.w)>1e-9))
    throw new Error("les autres couches gardent la largeur de la classe");
  /* 4 couches → 2 : dessus et dessous gardent leur réglage, les internes partent */
  cl.wL={0:0.31,1:0.12,3:0.29};
  cmPoser("nets","SPI_CS","couches","1,2,4");
  setCuCount(2);
  try{
    if(JSON.stringify(cl.wL)!=='{"0":0.31,"1":0.29}')throw new Error("report des largeurs : "+JSON.stringify(cl.wL));
    if(JSON.stringify(S.contraintes.nets.SPI_CS.couches)!=="[0,1]")
      throw new Error("report des couches permises : "+JSON.stringify(S.contraintes.nets.SPI_CS.couches));
  }finally{delete cl.wL;exCharger(1);}
});

/* ==========================================================================
   Topologie et moignons (31-topologie.js) — cartes construites pour l'essai
   ========================================================================== */
/* Une carte quatre couches vide, et de quoi y poser des boîtiers deux pattes
   (patte 1 sur `net`) et des pistes d'un point à l'autre. */
function topoCarte(){
  setCuCount(4);carteVide();S.holes=[];S.dpPairs=[];cmRaz();
}
function topoFp(ref,x,y,net){
  const fp=mkFp(ref,"","0603",2);
  fp.x=x;fp.y=y;fp.nets={1:net,2:"AUTRE_"+ref};
  S.fps.push(fp);
  return padsWorld(fp).find(q=>q.n===1);
}
function topoPiste(net,a,b,l){
  S.tracks.push({l:l||0,net,w:0.2,x1:r3(a.x),y1:r3(a.y),x2:r3(b.x),y2:r3(b.y)});
}
function topoFin(){touch();}
function topoMsgs(net){return cmVerifier(net,cmMesures().get(net),cmRegleDe(net)).map(f=>f.msg);}
T("topologie : chaîne, son ordre, et l'ordre imposé",()=>{
  topoCarte();
  const a=topoFp("U1",0,0,"BUS"), b=topoFp("U2",20,0,"BUS"), c=topoFp("U3",40,0,"BUS");
  topoPiste("BUS",a,b);topoPiste("BUS",b,c);topoFin();
  const T=topoAnalyser("BUS");
  if(T.forme!=="chaîne"||T.ordre.join(">")!=="U1>U2>U3")throw new Error(T.forme+" "+T.ordre.join(">"));
  cmPoser("nets","BUS","topo","chaine");
  cmPoser("nets","BUS","ordre","U1, U2, U3");
  if(topoMsgs("BUS").length)throw new Error("chaîne dans l'ordre : rien à dire — "+topoMsgs("BUS"));
  cmPoser("nets","BUS","ordre","U3 > U2 > U1");
  if(topoMsgs("BUS").length)throw new Error("l'ordre se lit dans les deux sens");
  cmPoser("nets","BUS","ordre","U1 → U3 → U2");
  const m=topoMsgs("BUS");
  if(!m.some(x=>/^ordre U1 → U2 → U3 le long du cuivre, attendu U1 → U3 → U2/.test(x)))throw new Error(m.join(" | "));
  runDrc();
  if(!S.drc.some(d=>/^Contrainte BUS : ordre /.test(d.msg)))throw new Error("l'ordre doit partir au DRC");
});
T("topologie : dérivation — chaîne refusée, moignon mesuré, point de test nommé",()=>{
  topoCarte();
  const a=topoFp("U1",0,0,"BUS"), c=topoFp("U3",40,0,"BUS");
  const b=topoFp("U2",20,-4,"BUS"), tp=topoFp("TP1",30,3,"BUS");
  topoPiste("BUS",a,c);                                   // le tronc, d'un trait
  topoPiste("BUS",{x:20,y:a.y},b);                        // en T au milieu, vers U2
  topoPiste("BUS",{x:30,y:a.y},tp);                       // en T, vers le point de test
  topoFin();
  const T=topoAnalyser("BUS");
  const mU2=T.moignons.find(m=>m.ref==="U2"), mTP=T.moignons.find(m=>m.ref==="TP1");
  if(!mU2||Math.abs(mU2.len-r3(dist(20,a.y,b.x,b.y)))>1e-6)
    throw new Error("moignon vers U2 : "+T.moignons.map(m=>m.broche+" "+m.len).join(", "));
  if(!mTP||!mTP.tp)throw new Error("point de test non reconnu");
  if(T.ordre.join(">")!=="U1>U2>TP1>U3")throw new Error("ordre avec dérivations : "+T.ordre.join(">"));
  cmPoser("nets","BUS","topo","chaine");
  if(!topoMsgs("BUS").some(x=>/^chaîne attendue : U2\.1 pend sur /.test(x)))throw new Error(topoMsgs("BUS").join(" | "));
  cmPoser("nets","BUS","stubMax","2");
  const m=topoMsgs("BUS");
  if(!m.some(x=>/^moignon de [\d,]+ mm vers U2\.1, 2,00 mm admis/.test(x)))throw new Error(m.join(" | "));
  if(!m.some(x=>/vers TP1\.1 \(point de test\)/.test(x)))throw new Error("point de test : "+m.join(" | "));
  if(m.some(x=>/pend sur/.test(x)))throw new Error("avec un moignon max, un seul message par dérivation");
  cmPoser("nets","BUS","stubMax","10");
  if(topoMsgs("BUS").length)throw new Error("moignons sous 10 mm : rien à dire");
});
T("topologie : étoile — branches égales ou non, source exclue, centre sur une broche",()=>{
  topoCarte();
  const C={x:50,y:50};
  const a=topoFp("U1",50,30,"CLK"), b=topoFp("U2",70,50,"CLK"), c=topoFp("U3",50,72,"CLK");
  for(const p of [a,b,c])topoPiste("CLK",C,p);
  topoFin();
  const T=topoAnalyser("CLK");
  if(T.forme!=="étoile"||T.branches.length!==3)throw new Error(T.forme+" "+JSON.stringify(T.branches));
  cmPoser("nets","CLK","topo","etoile");
  const m=topoMsgs("CLK");
  if(!m.some(x=>/^branches de l'étoile inégales : U3\.1 /.test(x)))throw new Error(m.join(" | "));
  cmPoser("nets","CLK","etoileTol","5");
  if(topoMsgs("CLK").length)throw new Error("tolérance de 5 mm : rien à dire");
  /* U1 et U2 : 20,0 et 19,2 mm (la patte 1 est décalée du centre du boîtier),
     U3 : 22 mm — la source, dont la branche ne compte pas */
  cmPoser("nets","CLK","etoileTol","1");
  cmPoser("nets","CLK","ordre","U3");
  if(topoMsgs("CLK").length)throw new Error("la branche de la source ne compte pas : "+topoMsgs("CLK"));
  /* une chaîne n'est pas une étoile */
  cmPoser("nets","CLK","topo","chaine");cmPoser("nets","CLK","ordre","");
  if(!topoMsgs("CLK").some(x=>/^chaîne attendue, le cuivre fait une étoile/.test(x)))throw new Error(topoMsgs("CLK").join(" | "));
  /* le pilote au centre : trois pistes partent de sa broche */
  topoCarte();
  const s=topoFp("U9",0,0,"CK2");
  for(const [r,x,y] of [["U1",10,0],["U2",0,10],["U3",-10,0]])topoPiste("CK2",s,topoFp(r,x,y,"CK2"));
  topoFin();
  if(topoAnalyser("CK2").forme!=="étoile")throw new Error("pilote au centre : "+topoAnalyser("CK2").forme);
});
T("topologie : point à point, fly-by et terminaison",()=>{
  topoCarte();
  const a=topoFp("U1",0,0,"N1"), b=topoFp("U2",20,0,"N1"), c=topoFp("U3",40,0,"N1");
  topoPiste("N1",a,b);topoPiste("N1",b,c);topoFin();
  cmPoser("nets","N1","topo","p2p");
  if(!topoMsgs("N1").some(x=>/^point à point attendu, le net relie 3 broches/.test(x)))throw new Error(topoMsgs("N1").join(" | "));
  /* fly-by : la résistance de terminaison au bout opposé */
  topoCarte();
  const u1=topoFp("U1",0,0,"A0"), d0=topoFp("U2",20,0,"A0"), d1=topoFp("U3",40,0,"A0"), rt=topoFp("R1",60,0,"A0");
  topoPiste("A0",u1,d0);topoPiste("A0",d0,d1);topoPiste("A0",d1,rt);topoFin();
  cmPoser("nets","A0","topo","flyby");
  if(topoMsgs("A0").length)throw new Error("fly-by terminé : "+topoMsgs("A0").join(" | "));
  topoCarte();
  const v1=topoFp("U1",0,0,"A0"), r1=topoFp("R1",20,0,"A0"), w1=topoFp("U2",40,0,"A0"), w2=topoFp("U3",60,0,"A0");
  topoPiste("A0",v1,r1);topoPiste("A0",r1,w1);topoPiste("A0",w1,w2);topoFin();
  cmPoser("nets","A0","topo","flyby");
  if(!topoMsgs("A0").some(x=>/^fly-by : une résistance de terminaison doit être au bout de la ligne/.test(x)))
    throw new Error(topoMsgs("A0").join(" | "));
  cmPoser("nets","A0","ordre","U1,R1,U2,U3");           // l'ordre dit qui termine : U3
  if(topoMsgs("A0").length)throw new Error("terminaison donnée par l'ordre : "+topoMsgs("A0").join(" | "));
});
T("topologie : moignon de via et bout de piste libre",()=>{
  topoCarte();
  const a=topoFp("U1",0,0,"SIG"), b=topoFp("U2",30,0,"SIG");
  S.vias.push({x:10,y:0,d:0.6,drill:0.3,a:0,b:3,net:"SIG"},{x:20,y:0,d:0.6,drill:0.3,a:0,b:3,net:"SIG"});
  topoPiste("SIG",a,{x:10,y:0},0);topoPiste("SIG",{x:10,y:0},{x:20,y:0},1);topoPiste("SIG",{x:20,y:0},b,0);
  topoFin();
  const T=topoAnalyser("SIG");
  if(T.forme!=="point à point")throw new Error("le passage par L2 reste point à point : "+T.forme);
  const attendu=stackSpan(1,3)-cuT(1);
  if(T.moignonsVias.length!==2||Math.abs(T.moignonsVias[0].len-r3(attendu))>1e-6)
    throw new Error("moignon L2→L4 attendu "+attendu+" : "+JSON.stringify(T.moignonsVias.map(v=>v.len)));
  cmPoser("nets","SIG","viaStubMax","0,2");
  const m=topoMsgs("SIG");
  if(m.filter(x=>/^moignon de via de [\d,]+ mm \(via L1→L2 percé L1–L4\)/.test(x)).length!==2)throw new Error(m.join(" | "));
  /* un via borgne L1–L2 n'a pas de moignon */
  for(const v of S.vias)v.b=1;
  topoFin();
  if(topoAnalyser("SIG").moignonsVias.length)throw new Error("via borgne : pas de moignon");
  /* bout libre : une piste qui part de U1 et ne mène nulle part */
  topoPiste("SIG",a,{x:a.x,y:a.y+3},0);topoFin();
  cmPoser("nets","SIG","stubMax","1");
  if(!topoMsgs("SIG").some(x=>/^bout de piste libre de 3,00 mm/.test(x)))throw new Error(topoMsgs("SIG").join(" | "));
});
T("topologie : boucle, plan, routage incomplet, contrainte de classe",()=>{
  topoCarte();
  const a=topoFp("U1",0,0,"L"), b=topoFp("U2",20,0,"L");
  topoPiste("L",a,b);topoPiste("L",a,{x:10,y:8});topoPiste("L",{x:10,y:8},b);topoFin();
  cmPoser("nets","L","topo","p2p");
  if(topoAnalyser("L").forme!=="maillé"||!topoMsgs("L").some(x=>/le cuivre forme une boucle/.test(x)))
    throw new Error(topoAnalyser("L").forme+" "+topoMsgs("L").join(" | "));
  /* un net à plan n'est pas jugé */
  S.zones.push({id:S.nextId++,l:1,net:"L",pts:[{x:-5,y:-5},{x:25,y:-5},{x:25,y:10},{x:-5,y:10}]});topoFin();
  if(topoAnalyser("L").forme!=="plan"||topoMsgs("L").length)throw new Error("plan : non jugé");
  /* une broche pas encore reliée : signalée pour information */
  topoCarte();
  const c=topoFp("U1",0,0,"M"), d=topoFp("U2",20,0,"M");topoFp("U3",40,0,"M");
  topoPiste("M",c,d);topoFin();
  cmPoser("classes",className("M"),"topo","chaine");
  const f=topoVerifier("M",cmRegleDe("M"));
  if(f.length!==1||!f[0].info||!/U3\.1 pas encore relié/.test(f[0].msg))throw new Error(JSON.stringify(f));
  if(cmRegleDe("M").topo.src!=="classe")throw new Error("la topologie vient de la classe");
  cmRaz();setCuCount(2);
});
T("topologie : réglages bornés, aller-retour, onglet de la fenêtre",()=>{
  const n=cmNorm({nets:{X:{topo:"spirale",ordre:["U1"," ","U2",3],stubMax:0,viaStubMax:500,etoileTol:"2"}}});
  const r=n.nets.X;
  if(r.topo!==undefined||JSON.stringify(r.ordre)!=='["U1","U2","3"]'||r.stubMax!==0||r.viaStubMax!==undefined||r.etoileTol!==2)
    throw new Error(JSON.stringify(r));
  exCharger(1);cmRaz();
  cmPoser("nets","SPI_CS","topo","p2p");cmPoser("nets","SPI_CS","ordre","U1,U2");cmPoser("classes","Défaut","stubMax","1,5");
  const a=serialize();
  loadDoc(JSON.parse(a),true);
  if(serialize()!==a)throw new Error("l'aller-retour change le document");
  if(topoMsgs("SPI_CS").length)throw new Error("SPI_CS est point à point sur l'exemple : "+topoMsgs("SPI_CS"));
  cmOuvrir("topologie");cmFermer();
  cmRaz();
});

T("topologie : une piste qui traverse une pastille du net s'y raccorde",()=>{
  topoCarte();
  const a=topoFp("U1",0,0,"BUS"), c=topoFp("U3",40,0,"BUS");
  const b=topoFp("U2",20.8,0,"BUS");                     // patte 1 de U2 en (20, 0) : sur le trajet
  topoPiste("BUS",a,c);topoFin();                        // une seule piste, de U1 à U3, sans arrêt sur U2
  const T=topoAnalyser("BUS");
  if(T.forme!=="chaîne"||T.ordre.join(">")!=="U1>U2>U3")throw new Error(T.forme+" "+T.ordre.join(">"));
  if(T.moignons.length)throw new Error("U2 est sur le chemin : pas de moignon — "+T.moignons.map(m=>m.broche).join(" "));
  cmPoser("nets","BUS","topo","chaine");cmPoser("nets","BUS","ordre","U1,U2,U3");
  if(topoMsgs("BUS").length)throw new Error(topoMsgs("BUS").join(" | "));
  /* une piste qui passe à côté, sans toucher la pastille, ne s'y raccorde pas */
  S.fps.find(f=>f.ref==="U2").y=3;topoFin();
  if(topoAnalyser("BUS").forme!=="incomplet")throw new Error("pastille à 3 mm : non reliée, "+topoAnalyser("BUS").forme);
  if(b.n!==1)throw new Error("patte");
  cmRaz();setCuCount(2);
});
T("contraintes du schéma : reprises à part, le PCB garde le dernier mot",()=>{
  exCharger(1);cmRaz();
  const doc={format:"schemedit-2",pages:[],contraintes:{
    nets:{SPI_CS:{lMax:10,topo:"p2p"},SPI_SCK:{z:"abc",viasMax:0}},
    groupes:[{id:"g1",nom:"SPI",nets:["SPI_CS","SPI_SCK","SPI_MOSI"],mode:"mm",tol:1}]}};
  if(!cmDepuisSchema(doc))throw new Error("première reprise : changement attendu");
  if(cmDepuisSchema(doc))throw new Error("même document : rien ne change");
  /* Ctrl+Z défait la reprise, et la reprise se refait */
  undo();
  if(Object.keys(S.contraintes.schema.nets).length)throw new Error("Ctrl+Z doit défaire la reprise");
  cmDepuisSchema(doc);
  const C=S.contraintes;
  if(JSON.stringify(C.schema.nets.SPI_SCK)!=='{"viasMax":0}')throw new Error("bornes du schéma : "+JSON.stringify(C.schema.nets));
  if(Object.keys(C.nets).length||C.groupes.length)throw new Error("rien n'est recopié dans les réglages du PCB");
  let r=cmRegleDe("SPI_CS");
  if(r.lMax.src!=="schéma"||r.lMax.v!==10||r.topo.v!=="p2p")throw new Error(JSON.stringify(r.lMax));
  const m=cmVerifier("SPI_CS",cmMesures().get("SPI_CS"),r).map(f=>f.msg);
  if(!m.some(x=>/longueur .* au-delà du maximum de 10,00 mm \(schéma\)/.test(x)))throw new Error(m.join(" | "));
  /* le PCB passe devant ; vidé, le schéma revient */
  cmPoser("nets","SPI_CS","lMax","100");
  r=cmRegleDe("SPI_CS");
  if(r.lMax.src!=="net"||r.lMax.v!==100)throw new Error("le réglage du PCB doit l'emporter");
  if(r.topo.src!=="schéma")throw new Error("les autres champs restent ceux du schéma");
  cmPoser("nets","SPI_CS","lMax","");
  if(cmRegleDe("SPI_CS").lMax.src!=="schéma")throw new Error("vidé : le schéma revient");
  /* les groupes du schéma : évalués, au DRC, en lecture seule */
  const g=cmTousGroupes();
  if(g.length!==1||!g[0].schema||g[0].id!=="s:g1")throw new Error(JSON.stringify(g));
  runDrc();
  if(!S.drc.some(d=>/^Groupe SPI : /.test(d.msg)))throw new Error("groupe du schéma absent du DRC");
  if(cmManqueLongueur("SPI_SCK")==null)throw new Error("le serpentin suit aussi les groupes du schéma");
  /* aller-retour du document */
  cmDepuisSchema(doc);
  const a=serialize();loadDoc(JSON.parse(a),true);
  if(serialize()!==a)throw new Error("aller-retour");
  if(cmResumeSchema()!=="2 net(s), 1 groupe(s)")throw new Error(cmResumeSchema());
  cmRaz();
});
T("contraintes du schéma : l'ECO et la fenêtre les reprennent",()=>{
  exCharger(1);cmRaz();
  const avant=S.schDoc;
  S.schDoc={format:"schemedit-2",pages:[],contraintes:{nets:{USB_DP:{z:90}},groupes:[]}};
  try{
    cmOuvrir("nets");cmFermer();
    if(!S.contraintes.schema.nets.USB_DP)throw new Error("l'ouverture du gestionnaire doit relire le schéma");
    /* l'ECO : une ligne « contraintes » quand seules elles changent, appliquée
       si elle reste cochée, et rien d'autre ne bouge */
    const doc2={format:"schemedit-2",pages:[],contraintes:{nets:{USB_DM:{z:90}},groupes:[]}};
    /* le schéma tel que la carte : seules les contraintes diffèrent */
    const pinNet=new Map();
    for(const f of S.fps)for(const q of padsOf(f))if(q.net)pinNet.set(f.ref+"."+q.n,q.net);
    const sch=d=>({disponible:true,comps:new Map(S.fps.map(f=>[f.ref,{ref:f.ref,value:f.value,pkg:f.pkg,pins:f.pins}])),
                   pinNet,schDoc:d,sourceNom:"essai"});
    const R=pcbDetecterDisparitesEco(sch(doc2));
    if(R.items.some(x=>x.type!=="CONTRAINTES"))
      throw new Error("le schéma d'essai devait coller à la carte : "+R.items.map(x=>x.type+" "+(x.ref||"")).join(", "));
    const it=R.items.find(x=>x.type==="CONTRAINTES");
    if(!it||!/2 net\(s\) modifié\(s\)/.test(it.resume))throw new Error("ligne ECO : "+JSON.stringify(it&&it.resume));
    const decoche=R.items.map(x=>Object.assign({},x,{active:x.type!=="CONTRAINTES"&&x.active}));
    pcbAppliquerEco(decoche,{});
    if(S.contraintes.schema.nets.USB_DM)throw new Error("décochée, la ligne ne s'applique pas");
    const r=pcbAppliquerEco(R.items.filter(x=>x.type==="CONTRAINTES"),{});
    if(!r.succes||r.contraintes!==1||!S.contraintes.schema.nets.USB_DM||S.contraintes.schema.nets.USB_DP)
      throw new Error("l'ECO doit reprendre les contraintes du schéma : "+JSON.stringify(S.contraintes.schema.nets));
    if(pcbDetecterDisparitesEco(sch(doc2)).items.some(x=>x.type==="CONTRAINTES"))
      throw new Error("une fois reprises, plus de ligne");
    if(cmLireChamp("ordre","U1 → U4 > U5")+""!=="U1,U4,U5")throw new Error("lecture commune de l'ordre");
  }finally{S.schDoc=avant;cmRaz();}
});

/* ==========================================================================
   Contre-perçage (back-drill) : règles de l'empilage, moignon résiduel,
   perçage de fabrication et plan (01-core.js, 04-fabrication.js, 29-draftsman.js)
   ========================================================================== */
function cpRaz(){if(S.stack)delete S.stack.cp;cmRaz();touch();}
/* la carte des moignons de via : 4 couches, deux vias traversants que le
   signal n'emprunte que de L1 à L2 — chacun laisse L2 → L4 pendre */
function cpCarte(){
  topoCarte();cpRaz();
  const a=topoFp("U1",0,0,"SIG"), b=topoFp("U2",30,0,"SIG");
  S.vias.push({x:10,y:0,d:0.6,drill:0.3,a:0,b:3,net:"SIG"},{x:20,y:0,d:0.6,drill:0.3,a:0,b:3,net:"SIG"});
  topoPiste("SIG",a,{x:10,y:0},0);topoPiste("SIG",{x:10,y:0},{x:20,y:0},1);topoPiste("SIG",{x:20,y:0},b,0);
  topoFin();
}
const cpMsgsVia=()=>topoMsgs("SIG").filter(x=>/^moignon de via/.test(x));
T("contre-perçage : moignon résiduel, règle de classe, de net ou de via, DRC",()=>{
  cpCarte();
  cmPoser("nets","SIG","viaStubMax","0,2");
  if(cpMsgsVia().length!==2)throw new Error("sans contre-perçage, deux moignons : "+topoMsgs("SIG"));
  const r=cpAjouter({cote:"dessous",garde:-1,res:0.1});
  if(r.id!=="cp1"||r.sur!==CP_SUR||r.garde!==-1)throw new Error(JSON.stringify(r));
  if(cpVia(S.vias[0])||cpMsgsVia().length!==2)throw new Error("une règle que personne ne prend ne change rien");
  /* la classe la prend : la couche gardée est la dernière empruntée, L2 */
  cmPoser("classes",className("SIG"),"cp","cp1");
  const c=cpVia(S.vias[0]);
  if(!c||c.src!=="classe"||c.cote!=="dessous"||c.garde!==1||!c.auto||c.faute)throw new Error(JSON.stringify(c&&{src:c.src,garde:c.garde,faute:c.faute}));
  if(Math.abs(c.moignon-0.1)>1e-9||Math.abs(c.moignon0-r4(stackSpan(1,3)-cuT(1)))>1e-9)
    throw new Error("moignon "+c.moignon+" (avant "+c.moignon0+")");
  if(Math.abs(c.prof-r4(stackLam()-stackSpan(0,1)-0.1))>1e-9||c.diam!==0.55||c.coupees.join()!=="2,3")
    throw new Error("profondeur "+c.prof+", foret "+c.diam+", couches "+c.coupees);
  const T=topoAnalyser("SIG");
  if(T.moignonsVias.length!==2||T.moignonsVias.some(m=>Math.abs(m.len-0.1)>1e-9||!/contre-percé jusque sous L2/.test(m.txt)))
    throw new Error(JSON.stringify(T.moignonsVias.map(m=>[m.len,m.txt])));
  if(cpMsgsVia().length)throw new Error("le moignon résiduel tient sous 0,2 mm : "+cpMsgsVia());
  /* le via d'abord : « non » lui rend son moignon */
  S.vias[1].cp="non";touch();
  if(cpVia(S.vias[1])||cpMsgsVia().length!==1)throw new Error("via sans contre-perçage : "+cpMsgsVia());
  /* le net passe devant la classe ; le via devant le net */
  cmPoser("nets","SIG","cp","non");
  if(cpVia(S.vias[0])||cpMsgsVia().length!==2)throw new Error("« non » sur le net");
  S.vias[1].cp="cp1";touch();
  if(!cpVia(S.vias[1])||cpVia(S.vias[1]).src!=="via"||cpMsgsVia().length!==1)throw new Error("règle du via");
  if(cmRegleDe("SIG").cp.v!=="non"||cmRegleDe("SIG").cp.src!=="net")throw new Error("cmRegleDe : cp");
  /* une couche gardée trop haute couperait le signal : faute au DRC, moignon entier */
  cmPoser("nets","SIG","cp","");
  const g=cpAjouter({cote:"dessous",garde:0});
  S.vias[0].cp=g.id;touch();
  const f=cpVia(S.vias[0]);
  if(!f||!/couperait L2/.test(f.faute))throw new Error("faute attendue : "+JSON.stringify(f&&f.faute));
  if(Math.abs(topoAnalyser("SIG").moignonsVias.find(m=>m.v===S.vias[0]).len-r3(stackSpan(1,3)-cuT(1)))>1e-9)
    throw new Error("un contre-perçage fautif ne retire rien");
  runDrc();
  if(!S.drc.some(d=>d.via===S.vias[0]&&/^Contre-perçage cp2 .*couperait L2/.test(d.msg)))
    throw new Error("DRC : "+S.drc.map(d=>d.msg).filter(m=>/Contre/.test(m)).join(" | "));
  /* un moignon admis plus épais que le diélectrique laisse la couche suivante reliée */
  cpModifier(g.id,"garde",2);cpModifier(g.id,"res",0.5);
  if(!/L4 resterait reliée/.test(cpVia(S.vias[0]).faute))throw new Error(cpVia(S.vias[0]).faute);
  /* par-dessus : un via que le signal n'emprunte que de L3 à L4 */
  cpModifier(g.id,"cote","dessus");
  if(cpRegle(g.id).garde!==-1)throw new Error("changer de face remet la couche gardée en auto");
  for(const t of S.tracks)t.l=t.l===1?2:3;
  touch();
  const h=cpVia(S.vias[0]);
  if(!h||h.cote!=="dessus"||h.garde!==2||h.faute||Math.abs(h.prof-r4(stackSpan(0,2)-cuT(2)-0.5))>1e-9)
    throw new Error(JSON.stringify(h&&{garde:h.garde,prof:h.prof,faute:h.faute}));
  /* le panneau du via le dit */
  clearSel();S.sel.vias.add(S.vias[0]);buildProps();
  if(!/Contre-perçage/.test($("props").innerHTML)||!/Contre-percé depuis le dessus jusque sur L3/.test($("props").innerHTML))
    throw new Error("panneau du via");
  clearSel();
  cpRaz();
  if(cpVia(S.vias[0]))throw new Error("sans règle, plus de contre-perçage");
});
T("contre-perçage : enregistré dans l'empilage, aller-retour, règle retirée",()=>{
  cpCarte();
  loadDoc(JSON.parse(serialize()),true);          // la carte d'essai, une fois relue
  const vide=serialize();
  if(/"cp"/.test(vide))throw new Error("un document sans contre-perçage n'en écrit rien");
  loadDoc(JSON.parse(vide),true);
  if(serialize()!==vide)throw new Error("aller-retour sans contre-perçage : "+firstDiff(JSON.parse(vide),JSON.parse(serialize()),""));
  const r=cpAjouter({cote:"dessous",garde:1,sur:0.2,res:0.15});
  cmPoser("classes",className("SIG"),"cp",r.id);
  S.vias[1].cp="non";touch();
  const a=serialize();
  loadDoc(JSON.parse(a),true);
  if(serialize()!==a)throw new Error("l'aller-retour change le document");
  if(!S.stack.cp||S.stack.cp[0].garde!==1||S.stack.cp[0].sur!==0.2||S.vias[1].cp!=="non"||
     S.contraintes.classes[className("SIG")].cp!==r.id)throw new Error("règles perdues");
  /* lecture bornée : identifiants uniques, couche gardée dans la pile, cotes bornées */
  const n=cpNormRegles([{id:"cp1",cote:"dessus",garde:0,sur:9,res:-1},{id:"cp1",garde:12},{id:"non"},
                        {id:"x y",cote:"?",garde:"auto"},null],4);
  if(JSON.stringify(n.map(x=>[x.id,x.cote,x.garde,x.sur,x.res]))!==
     '[["cp1","dessus",1,2,0],["cp2","dessous",2,0.25,0.15],["cp3","dessous",-1,0.25,0.15],["cp4","dessous",-1,0.25,0.15]]')
    throw new Error(JSON.stringify(n));
  if(cmNorm({nets:{A:{cp:"cp<1>"},B:{cp:" non "}}}).nets.A||cmNorm({nets:{B:{cp:" non "}}}).nets.B.cp!=="non")
    throw new Error("contrainte cp bornée");
  /* plus de couches : la règle reste, sa couche gardée dans la nouvelle pile */
  setCuCount(6);
  if(!S.stack.cp||S.stack.cp[0].garde!==1)throw new Error("règle perdue au changement de couches");
  setCuCount(4);
  /* l'empilage physique la montre et la saisit */
  buildStackup();
  if(!/Contre-perçage \(back-drill\)/.test($("stk").innerHTML)||!/skCpG0/.test($("stk").innerHTML))
    throw new Error("panneau d'empilage");
  cmOuvrir("topologie");
  const ht=cmHtmlTopologie();
  if(!/Contre-perçage<\/th>/.test(ht)||ht.indexOf('<option value="'+r.id+'" selected>'+r.id)<0)
    throw new Error("colonne du gestionnaire");
  cmFermer();
  if(!/;Contre-perçage;État;/.test(cmCsv())||!new RegExp("\\nSIG;[^\\n]*;"+r.id+";").test(cmCsv()))
    throw new Error("CSV : "+cmCsv().split("\n").filter(l=>/^SIG;|^Net;/.test(l)).join(" / "));
  /* retirée, plus personne ne la vise */
  cpSupprimer(r.id);
  if(S.stack.cp||S.contraintes.classes[className("SIG")]||S.vias[1].cp!=="non")
    throw new Error("une règle retirée laisse des références");
  cpRaz();
});
T("contre-perçage : fichier Excellon, LISEZ-MOI, empilage et plan de fabrication",()=>{
  cpCarte();
  const avant=drillFile().files.map(f=>f.name).join();
  if(/BACKDRILL/.test(avant))throw new Error("pas de fichier sans contre-perçage");
  if(dfChercher(dfDocument(),"back-drill").length)throw new Error("pas de tableau sans contre-perçage");
  const r=cpAjouter({cote:"dessous",garde:-1,res:0.1});
  cmPoser("nets","SIG","cp",r.id);
  const d=drillFile();
  const f=d.files.find(x=>/BACKDRILL/.test(x.name));
  if(!f||f.name!=="carte-BACKDRILL-B-In1.DRL"||f.kind!=="backdrill"||f.holes!==2||f.tools!==1)
    throw new Error(JSON.stringify(d.files.map(x=>[x.name,x.holes])));
  const prof=fmt(stackLam()-stackSpan(0,1)-0.1,3);
  for(const s of ["M48","METRIC,TZ","couche a ne pas couper (must-not-cut) : L2 (In1)","face percee : L4 (B)",
                  "couches retirees du fut : L3-L4","T1C0.550","; T1 : profondeur "+prof+" mm","X10.000","T0","M30"])
    if(f.text.indexOf(s)<0)throw new Error("Excellon sans « "+s+" » :\n"+f.text);
  if(/[^\x00-\x7f]/.test(f.text))throw new Error("pas d'accent dans un Excellon");
  if(d.files.find(x=>x.name==="carte-1-4.TXT").holes!==2)throw new Error("le perçage d'origine reste");
  /* un contre-perçage fautif ne part pas en fabrication */
  S.vias[1].cp=cpAjouter({cote:"dessous",garde:0}).id;touch();
  if(drillFile().files.find(x=>/BACKDRILL/.test(x.name)).holes!==1)throw new Error("le via fautif part en fabrication");
  delete S.vias[1].cp;touch();
  const B=buildFabFiles();
  if(!B.files.some(x=>x.name==="carte-BACKDRILL-B-In1.DRL"))throw new Error("absent de fabrication.zip");
  const lis=B.files.find(x=>x.name==="LISEZ-MOI.txt").text;
  if(!/carte-BACKDRILL-B-In1\.DRL : CONTRE-PERCAGE \(back-drill\) depuis L4, ne pas couper L2/.test(lis))
    throw new Error("LISEZ-MOI");
  if(!/Contre-percage \(back-drill\), regles :/.test(stackReport())||!/couche a ne pas couper L2 : 2 via\(s\)/.test(stackReport()))
    throw new Error("feuille d'empilage :\n"+stackReport());
  /* le plan : le tableau, la coupe, la note */
  const doc=dfDocument();
  if(!dfChercher(doc,"contre-percage (back-drill)").length)throw new Error("tableau absent du plan");
  const lig=dfChercher(doc,"In1 (L2)");
  if(!lig.some(h=>h.cat==="percage"))throw new Error("ligne du tableau : "+JSON.stringify(lig));
  if(!dfChercher(doc,fmt(stackLam()-stackSpan(0,1)-0.1,3).replace(".",",")).some(h=>h.cat==="percage"))
    throw new Error("profondeur absente du tableau");
  if(!dfChercher(doc,"B→In1").some(h=>h.cat==="empilage"))throw new Error("passe absente de la coupe");
  if(!dfChercher(doc,"BACKDRILL-*.DRL").some(h=>h.cat==="note"))throw new Error("note de fabrication");
  /* la simulation et la vérification de la carte reçoivent le contre-perçage */
  const cv=simCotesVia(S.vias[0],10,0,0,1);
  if(!cv.contre_percage||cv.contre_percage.cote!=="dessous"||cv.contre_percage.couche_garde!==simCuIndex(1)||
     cv.contre_percage.moignon_residuel_mm!==0.1)throw new Error(JSON.stringify(cv.contre_percage));
  const ce=SIM_PCB.carteEntiere().doc;
  const p=(ce.percages||[]).find(t=>t.x===10&&t.y===0);
  if(!p||!p.cp||p.cp.garde!==cuLabel(1,4)||p.cp.res!==0.1)throw new Error(JSON.stringify(p));
  cpRaz();
  if("contre_percage" in simCotesVia(S.vias[0],10,0,0,1))throw new Error("sans règle, pas de champ");
});

/* Une zone du net sur une couche, autour du premier via de la carte des
   moignons ; une découpe, ou la zone d'un autre net posée par-dessus, la
   met en dégagement. La carte est posée à l'écart du bord : rasterisée (avec
   « canvas »), la marge de bord rognerait le cuivre autour d'un via à y = 0. */
function cpZone(net,l,x1,y1,x2,y2){
  const z={id:S.nextId++,l,net,pts:[{x:x1,y:y1},{x:x2,y:y1},{x:x2,y:y2},{x:x1,y:y2}]};
  S.zones.push(z);touch();return z;
}
T("contre-perçage : une zone du net touche le fût, le foret ne la coupe pas",()=>{
  const bord=S.board;
  try{
    cpCarte();
    S.board={x:-10,y:-10,w:50,h:20,pts:null};touch();
    const r=cpAjouter({cote:"dessous",garde:1,res:0.1});
    cmPoser("nets","SIG","cp",r.id);
    if(cpVia(S.vias[0]).faute)throw new Error("sans zone, L2 gardée se perce : "+cpVia(S.vias[0]).faute);
    /* une coulée SIG sur L3 autour du premier via : le signal y entre */
    const z=cpZone("SIG",2,5,-3,15,3);
    if(!cpCouchesZones(S.vias[0]).has(2)||cpCouchesZones(S.vias[1]).size)
      throw new Error("couches de zone : "+[...cpCouchesZones(S.vias[0])]+" / "+[...cpCouchesZones(S.vias[1])]);
    const f=cpVia(S.vias[0]);
    if(!f||!/couperait L3 \(zone SIG\), où le signal entre/.test(f.faute))throw new Error("faute attendue : "+(f&&f.faute));
    if(cpVia(S.vias[1]).faute)throw new Error("le second via n'est pas dans la zone");
    runDrc();
    if(!S.drc.some(d=>d.via===S.vias[0]&&/^Contre-perçage cp1 .*couperait L3 \(zone SIG\)/.test(d.msg)))
      throw new Error("DRC : "+S.drc.map(d=>d.msg).filter(m=>/Contre/.test(m)).join(" | "));
    if(drillFile().files.find(x=>/BACKDRILL/.test(x.name)).holes!==1)throw new Error("le via fautif part en fabrication");
    /* « auto » garde alors L3, et le moignon se mesure depuis elle */
    cpModifier(r.id,"garde",-1);
    const a=cpVia(S.vias[0]);
    if(!a||a.faute||a.garde!==2||Math.abs(a.moignon0-r4(stackSpan(2,3)-cuT(2)))>1e-9||Math.abs(a.moignon-0.1)>1e-9)
      throw new Error(JSON.stringify(a&&{garde:a.garde,m0:a.moignon0,m:a.moignon,faute:a.faute}));
    if(cpVia(S.vias[1]).garde!==1)throw new Error("le second via garde L2");
    if(cpPaires().length!==2)throw new Error("deux passes : B→In1 et B→In2");
    /* la même zone en dégagement : une découpe autour du via, sans effet */
    cpModifier(r.id,"garde",1);
    S.cuts.push({l:2,pts:[{x:9,y:-1},{x:11,y:-1},{x:11,y:1},{x:9,y:1}]});touch();
    if(cpCouchesZones(S.vias[0]).size||cpVia(S.vias[0]).faute)
      throw new Error("une découpe autour du via le met en dégagement : "+cpVia(S.vias[0]).faute);
    S.cuts=[];touch();
    if(!cpVia(S.vias[0]).faute)throw new Error("sans la découpe, la faute revient");
    /* ou la zone d'un autre net posée par-dessus ; ou une zone qui ne touche pas le fût */
    cpZone("GND",2,8,-2,12,2);
    if(cpVia(S.vias[0]).faute)throw new Error("une zone GND par-dessus recouvre la coulée SIG");
    S.zones=[z];z.pts=[{x:11,y:-3},{x:15,y:-3},{x:15,y:3},{x:11,y:3}];touch();
    if(cpVia(S.vias[0]).faute)throw new Error("une zone qui passe à côté ne compte pas");
    /* le remplissage du fichier : un trou autour du via est un dégagement */
    z.pts=[{x:5,y:-3},{x:15,y:-3},{x:15,y:3},{x:5,y:3}];
    z.fichier=true;z.sig=zoneSig(z.pts);z.trous=[[{x:9,y:-1},{x:11,y:-1},{x:11,y:1},{x:9,y:1}]];touch();
    if(cpVia(S.vias[0]).faute)throw new Error("le trou du fichier autour du via est un dégagement");
    z.trous=[];touch();
    if(!cpVia(S.vias[0]).faute)throw new Error("plein autour du via, la zone compte");
    /* une zone d'un autre net sous le via n'a jamais compté */
    z.net="GND";touch();
    if(cpVia(S.vias[0]).faute)throw new Error("une zone d'un autre net ne compte pas");
  }finally{S.board=bord;S.zones=[];S.cuts=[];cpRaz();}
});
T("contre-perçage : fichier Gerber X2 à côté du .DRL, profondeur en champ",()=>{
  cpCarte();
  if(buildFabFiles().files.some(f=>/\.gbr$/.test(f.name)))throw new Error("pas de .gbr sans contre-perçage");
  const r=cpAjouter({cote:"dessous",garde:-1,res:0.1});
  cmPoser("nets","SIG","cp",r.id);
  const B=buildFabFiles();
  const x=B.files.find(f=>f.name==="carte-BACKDRILL-B-In1.gbr");
  if(!x||x.kind!=="backdrill-x2"||x.holes!==2||x.tools!==1)throw new Error(JSON.stringify(B.files.map(f=>f.name)));
  const prof=fmt(stackLam()-stackSpan(0,1)-0.1,3);
  for(const t of ["%FSLAX46Y46*%","%MOMM*%","%TF.FileFunction,NonPlated,3,4,Blind,Drill*%","%TF.FilePolarity,Positive*%",
                  "%TFBackDrill_StartLayer,4*%","%TFBackDrill_MustNotCutLayer,2*%","%TFBackDrill_MaxStubLengthMM,0.100*%",
                  "%TA.AperFunction,BackDrill*%","%TABackDrill_DepthMM,"+prof+"*%","%ADD10C,0.5500*%","%TD*%","D10*","M02*"])
    if(x.text.indexOf(t)<0)throw new Error("X2 sans « "+t+" » :\n"+x.text);
  /* les deux vias, flashés dans le repère des Gerber */
  if((x.text.match(/D03\*/g)||[]).length!==2||x.text.indexOf(gXY(10,0)+"D03*")<0)throw new Error("flashs :\n"+x.text);
  /* l'attribut d'ouverture précède sa définition, et l'outil suit */
  const L=x.text.split("\n");
  if(L.indexOf("%TA.AperFunction,BackDrill*%")>L.indexOf("%ADD10C,0.5500*%")||L.indexOf("D10*")<L.indexOf("%TD*%"))
    throw new Error("ordre des attributs :\n"+x.text);
  if(/[^\x00-\x7f]/.test(x.text))throw new Error("pas d'accent dans un Gerber");
  /* le .DRL ne change pas : même texte que `cpExcellon`, au tampon près */
  const sansDate=t=>t.split("\n").filter(l=>!/^; \d{4}-\d\d-\d\dT/.test(l)).join("\n");
  const drl=B.files.find(f=>f.name==="carte-BACKDRILL-B-In1.DRL");
  if(!drl||sansDate(drl.text)!==sansDate(cpExcellon(cpPaires()[0]).text)||/TF\.|BackDrill_/.test(drl.text))
    throw new Error("le .DRL a changé");
  if(drillFile().files.some(f=>/\.gbr$/.test(f.name)))throw new Error("le .gbr n'entre pas dans les perçages du plan");
  /* par-dessus, gardant L3 : couches 1 et 2 retirées */
  cpModifier(r.id,"cote","dessus");cpModifier(r.id,"garde",2);
  for(const t of S.tracks)t.l=t.l===1?2:3;
  touch();
  const y=cpGerberX2(cpPaires()[0]);
  if(y.name!=="carte-BACKDRILL-F-In2.gbr"||y.text.indexOf("%TF.FileFunction,NonPlated,1,2,Blind,Drill*%")<0||
     y.text.indexOf("%TFBackDrill_StartLayer,1*%")<0||y.text.indexOf("%TFBackDrill_MustNotCutLayer,3*%")<0)
    throw new Error(y.name+"\n"+y.text);
  const lis=buildFabFiles().files.find(f=>f.name==="LISEZ-MOI.txt").text;
  for(const t of ["carte-BACKDRILL-F-In2.gbr : le meme contre-percage en Gerber X2","NonPlated,i,j,Blind,Drill",
                  "BackDrill_MustNotCutLayer","n'exporte pas d'IPC-2581"])
    if(lis.indexOf(t)<0)throw new Error("LISEZ-MOI sans « "+t+" »");
  cpRaz();
});
T("contre-perçage : le Master Drawing annonce le Gerber X2 sous son Excellon",()=>{
  const bord=S.board;
  cpCarte();
  try{
    if(mdTextes(mdPdf()).some(x=>/BACKDRILL/.test(x.s)))throw new Error("sans contre-perçage, rien d'annoncé");
    const r=cpAjouter({cote:"dessous",garde:-1,res:0.1});
    cmPoser("nets","SIG","cp",r.id);
    const tx=mdTextes(mdPdf()).map(x=>x.s);
    const iD=tx.indexOf("carte-BACKDRILL-B-In1.DRL"), iX=tx.indexOf("carte-BACKDRILL-B-In1.gbr");
    if(iD<0||iX<0)throw new Error("fichiers annoncés : "+tx.filter(s=>/BACKDRILL/.test(s)).join(" | "));
    const dX="Back-drill Gerber X2 (depth as attribute), copper layer 4, must-not-cut layer 2";
    /* la ligne du X2 suit celle du .DRL (nom, puis libellé), sur une seule ligne */
    if(tx[iD+1]!=="Back-drill Excellon file from copper layer 4, must-not-cut layer 2"||tx[iX-1]!=="X"||tx[iX+1]!==dX||iX!==iD+3)
      throw new Error(JSON.stringify(tx.slice(iD-1,iX+3)));
    /* deux passes (une coulée SIG sur L3 fait garder L3 au premier via) :
       chacune son X2, chacun sous son Excellon */
    S.board={x:-10,y:-10,w:50,h:20,pts:null};
    cpZone("SIG",2,5,-3,15,3);
    if(cpPaires().length!==2)throw new Error("deux passes attendues");
    const ty=mdTextes(mdPdf()).map(x=>x.s), noms=ty.filter(s=>/^carte-BACKDRILL/.test(s));
    if(noms.join()!=="carte-BACKDRILL-B-In1.DRL,carte-BACKDRILL-B-In1.gbr,carte-BACKDRILL-B-In2.DRL,carte-BACKDRILL-B-In2.gbr")
      throw new Error(noms.join(" | "));
    if(ty.indexOf("Back-drill Gerber X2 (depth as attribute), copper layer 4, must-not-cut layer 3")<0)
      throw new Error("libellé de la seconde passe");
  }finally{S.board=bord;S.zones=[];cpRaz();}
});
T("LISEZ-MOI et Master Drawing : seulement ce qui est dans le zip, sous le nom du projet",()=>{
  const saved=serialize(), avant=profLire(CARTOUCHE_PROFIL);
  loadDoc(exemple1());
  projOuvrir("carte PIR");
  try{
    const b=fabBase(), lis=()=>buildFabFiles().files.find(f=>f.name==="LISEZ-MOI.txt").text;
    let t=lis();
    if(/carte\.(GM1|GKO|ipc)/.test(t))throw new Error("noms en dur : "+t);
    for(const n of [b+".GM1",b+".GKO",b+".ipc","coupe complete est dans EMPILAGE.txt",...(drillFile().files.length?["Percage Excellon"]:[])])
      if(t.indexOf(n)<0)throw new Error("LISEZ-MOI sans « "+n+" »");
    S.fabExclus=["contour","ipc","percage","empilage","bom"];
    t=lis();
    for(const n of [".GM1",".GKO",".ipc","Percage Excellon","coupe complete","bom.csv"])
      if(t.indexOf(n)>=0)throw new Error("famille décochée décrite : « "+n+" »\n"+t);
    if(t.indexOf("positions.csv sert a l'assemblage")<0)throw new Error("positions.csv : "+t);
    /* le tableau « Files included » : X devant le nom seulement s'il est dans le zip */
    cartoucheSocieteEcrire({});
    let tx=mdTextes(mdPdf()).map(x=>x.s);
    const x=n=>{const i=tx.indexOf(n);if(i<0)throw new Error(n+" absent du tableau");return tx[i-1]==="X";};
    if(!x("positions.csv")||x("bom.csv")||x("EMPILAGE.txt"))throw new Error("marques : "+tx.join(" | "));
    const conf=tx.find(s=>/^CONFIDENTIAL/.test(s))||"";
    if(/property of it|property of \./.test(conf)||conf.indexOf("proprietary and shall not")<0)throw new Error("sans société : "+conf);
    cartoucheSocieteEcrire({societe:"Societe Essai"});
    tx=mdTextes(mdPdf()).map(x=>x.s);
    if(!tx.some(s=>s.indexOf("the property of Societe Essai. It shall not")>=0))throw new Error("société absente de la mention");
  }finally{projFermer();cartoucheSocieteEcrire(avant);loadDoc(JSON.parse(saved),true);}
});
T("plans : retrofit, composants cerclés, reliés à leur détail, tableau et repère introuvable",()=>{
  exCharger(1);
  const fps=S.fps.filter(f=>f.ref&&padsWorld(f).length);
  const non={fab:false,asmT:false,asmB:false,bom:false,couches:false,ret:true};
  S.dessin={fonte:false,feuilles:non,retrofit:[
    {ref:fps[0].ref.toLowerCase(),action:"Remplacer",val:"LM358B",note:"lot 2"},
    {ref:fps[1].ref,action:"?",val:""},
    {ref:fps[0].ref,action:"Retirer"},                  // doublon : ignoré
    {ref:"ZZ9",action:"Ajouter"}]};
  try{
    if(dfCfg().retrofit.length!==3||dfCfg().retrofit[1].action!=="Remplacer")throw new Error("normalisation : "+JSON.stringify(dfCfg().retrofit));
    const doc=dfDocument(), F=doc.feuilles.find(f=>f.genre==="ret");
    if(!F||doc.feuilles.length!==1)throw new Error("une feuille retrofit attendue : "+doc.feuilles.map(f=>f.titre).join(" | "));
    const txt=F.items.filter(it=>it.t==="t"&&!it.cache).map(it=>it.s);
    for(const s of ["DÉTAIL A — ÉCHELLE","DÉTAIL B — ÉCHELLE","LM358B","lot 2","Remplacer",fps[0].ref+" · Remplacer → LM358B"])
      if(!txt.some(t=>t.indexOf(s)>=0))throw new Error("« "+s+" » absent de la feuille : "+txt.join(" | "));
    if(!txt.some(t=>/ATTENTION.*ZZ9/.test(t)))throw new Error("le repère introuvable doit être signalé");
    /* remplacement sans nouvelle valeur : à l'identique, la référence actuelle dans le tableau */
    if(!txt.some(t=>t.startsWith(fps[1].ref+" · Remplacer → À l'identique")))throw new Error("remplacement à l'identique : "+txt.join(" | "));
    for(const s of ["Référence (MPN)","Boîtier",fps[1].pkg].filter(Boolean))
      if(!txt.includes(s))throw new Error("« "+s+" » absent du tableau");
    /* un cercle sur la vue et un sur le détail par composant, et un trait de l'un à l'autre */
    const orange=RET_COUL.Remplacer, cercles=F.items.filter(it=>it.t==="c"&&it.trait===orange);
    if(cercles.length<1)throw new Error("cercle du composant sur la vue");
    const traits=F.items.filter(it=>it.t==="p"&&it.trait===orange&&!it.ferme);
    if(!traits.length)throw new Error("trait de liaison vers le détail");
    if(!F.signets.some(s=>/^Retrofit A — /.test(s.titre)))throw new Error("signet du détail");
    const z=F.mesZones.find(q=>q.cle.startsWith(fps[0].ref+"."));
    if(!z||retRefDeCle(mesPadSous(F,(z.x1+z.x2)/2,(z.y1+z.y2)/2,0.5))!==fps[0].ref)throw new Error("clic sur le composant");
    if(!dfChercher(doc,"detail b").length)throw new Error("la feuille doit se chercher");
    if(!dfLatin(dfPdfOctets(doc)).startsWith("%PDF-1.4"))throw new Error("PDF");
    if(process.env.RET_OUT)fs.writeFileSync(process.env.RET_OUT,dfSvg(F,[]));
  }finally{S.dessin=null;}
});
T("retrofit : feuille cochée, liste vide : une feuille qui le dit",()=>{
  exCharger(1);
  S.dessin={fonte:false,feuilles:{fab:false,asmT:false,asmB:false,bom:false,couches:false,ret:true}};
  try{
    const F=dfDocument().feuilles.find(f=>f.genre==="ret");
    if(!F||!F.items.some(it=>it.t==="t"&&/Aucun composant/.test(it.s)))throw new Error("feuille retrofit vide absente");
  }finally{S.dessin=null;}
});
T("retrofit : six détails, les traits droits passent sous les détails, titres, légendes et lettres",()=>{
  exCharger(1);
  const fps=S.fps.filter(f=>f.ref&&padsWorld(f).length).slice(0,6);
  S.dessin={fonte:false,feuilles:{fab:false,asmT:false,asmB:false,bom:false,couches:false,ret:true},
            retrofit:fps.map(f=>({ref:f.ref,action:"Remplacer"}))};
  try{
    const F=dfDocument().feuilles.find(f=>f.genre==="ret");
    if(process.env.RET_OUT)fs.writeFileSync(process.env.RET_OUT,dfSvg(F,[]));
    const I=F.items, traits=[], disques=[];
    I.forEach((it,i)=>{
      if(it.t==="p"&&!it.ferme&&it.lw===0.2&&Array.isArray(it.trait))traits.push(i);
      if(it.t==="c"&&it.plein===1&&it.trait===null&&it.r>10)disques.push(i);
    });
    if(traits.length!==fps.length||disques.length!==fps.length)throw new Error(traits.length+" traits, "+disques.length+" détails pour "+fps.length);
    if(traits.some(i=>I[i].sp[0].length!==2))throw new Error("les traits sont droits");
    if(Math.max(...traits)>Math.min(...disques))throw new Error("un trait est tracé par-dessus un détail");
    /* chaque titre, légende et lettre : un fond blanc juste avant, qui le couvre */
    I.forEach((it,i)=>{
      if(it.t!=="t"||it.cache||!/^(detail|retrofit)$/.test(it.cat)||!it.lieu||i<Math.min(...disques))return;   // pas les cases du tableau
      const f=I[i-1], b=dfBoiteTexte(it);
      if(!f||f.t!=="p"||f.plein!==1||f.trait!==null)throw new Error("« "+it.s+" » sans fond blanc");
      const xs=f.sp[0].map(p=>p.x), ys=f.sp[0].map(p=>p.y);
      if(Math.min(...xs)>b.x1||Math.max(...xs)<b.x2||Math.min(...ys)>b.y1||Math.max(...ys)<b.y2)throw new Error("fond trop petit pour « "+it.s+" »");
    });
  }finally{S.dessin=null;}
});
T("retrofit : une liste de repères en une saisie, inconnus refusés, doublons ignorés",()=>{
  const ch={}, h={}, err={textContent:""};
  for(const k of ["ref","action","val","note"])ch[k]={value:"",dataset:{ret:k}};
  ch.action.value="Ajouter";
  const z={querySelector:s=>s===".ret-err"?err:ch[(/data-ret="(\w+)"/.exec(s)||[])[1]]||null,
           addEventListener:(e,f)=>{h[e]=f;}};
  const E={composants:[{ref:"R1"},{ref:"C2"},{ref:"U3"}]};
  let liste=[{ref:"U3",action:"Retirer",val:"",note:""}];
  const ui=retBrancher(z,{entree:()=>E,liste:()=>liste,ecrire:l=>{liste=l;}});
  const ajout=()=>h.click({target:{closest:()=>({dataset:{retA:"ajout"}})}});
  ch.ref.value="r1, X9";ajout();
  if(liste.length!==1||!/X9/.test(err.textContent))throw new Error("inconnu accepté : "+err.textContent);
  ch.ref.value="r1 c2;u3";ajout();
  if(liste.map(l=>l.ref+l.action).join()!=="U3Retirer,R1Ajouter,C2Ajouter"||ch.ref.value!==""||!/U3/.test(err.textContent))
    throw new Error(JSON.stringify(liste)+" "+err.textContent);
  ui.choisir("R1");ui.choisir("R1");ui.choisir("C2");
  if(ch.ref.value!=="R1 C2")throw new Error("clic : "+ch.ref.value);
  liste=Array.from({length:RET_MAX},(_,i)=>({ref:"X"+i,action:"Ajouter"}));
  E.composants.push({ref:"Q9"});ch.ref.value="Q9";ajout();
  if(liste.length!==RET_MAX||!/plein/.test(err.textContent))throw new Error("au-delà de "+RET_MAX+" : "+err.textContent);
});
T("fiche de mesure : la 41e est refusée avec un message, la saisie reste",()=>{
  const ch={}, h={}, err={textContent:""};
  for(const k of ["a","b","type","att","tol","note","ech"])ch[k]={value:"",dataset:{mes:k},style:{}};
  const z={querySelector:s=>s===".mes-err"?err:ch[(/data-mes="(\w+)"/.exec(s)||[])[1]]||null,
           addEventListener:(e,f)=>{h[e]=f;}};
  let liste=Array.from({length:MES_MAX},(_,i)=>({a:"A"+i,b:"B"+i})), ecrit=0;
  const E={composants:[{ref:"R1",face:0,pads:[{n:"1",x:0,y:0},{n:"2",x:1,y:0}]}]};
  mesBrancher(z,{entree:()=>E,liste:()=>liste,ecrire:l=>{ecrit++;liste=l;}});
  ch.a.value="R1.1";ch.b.value="R1.2";
  h.click({target:{closest:()=>({dataset:{mesA:"ajout"}})}});
  if(ecrit||liste.length!==MES_MAX)throw new Error("la 41e est partie : "+liste.length);
  if(!/Fiche pleine/.test(err.textContent))throw new Error("pas de message : "+err.textContent);
  if(ch.a.value!=="R1.1"||ch.b.value!=="R1.2")throw new Error("saisie perdue");
  liste=liste.slice(1);   // une place libre : la même saisie passe
  h.click({target:{closest:()=>({dataset:{mesA:"ajout"}})}});
  if(ecrit!==1||liste.length!==MES_MAX||liste[MES_MAX-1].a!=="R1.1")throw new Error("ajout refusé avec une place libre");
});

if(require.main===module)require("./commun.js").fin();
