/* =============================================================================
   editeur-pcb/test/essais-base.js
   Banc d'essai de l'éditeur PCB — lectures CAO, import de netlist, routage,
   vias, zones, classes, DRC et retouches de piste.
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-base.js
   (ou node editeur-pcb/test/harness.js base).
   ============================================================================= */
"use strict";
const {fs,path,realCanvas,ctxStub,fire,key,firstDiff,sc,zoneDialog,NET,T,suiviDecor,suiviFin,tout45,chemin,viaSuivi,alea}=require("./commun.js");

/* Les registres de lecture ont quitté l'ancien assistant IA pour commun/lecture-cao.js
   (web_suite, registre-cao). Le relevé a été pris AVANT le déplacement, avec le
   code de l'assistant, sur ce même scénario : les sorties doivent être identiques
   au caractère près (Claude lit le texte qu'il lisait). En tête du
   banc : le relevé part d'une page neuve (ni DRC lancé, ni résultat de simulation). */
T("lectures CAO : sorties identiques au relevé pris avant le déplacement",()=>{
  const releve=JSON.parse(fs.readFileSync(path.join(__dirname,"releve-lecture-pcb.json"),"utf8"));
  const vu=[], avant=serialize(), drcAvant=[S.drc,S.drcRun];
  try{ lecturesRelevees(vu); }
  finally{ loadDoc(avant); [S.drc,S.drcRun]=drcAvant; }   // les essais suivants partent d'une page neuve
  if(vu.length!==releve.length)throw new Error(vu.length+" cas, le relevé en a "+releve.length);
  vu.forEach((v,k)=>{
    const d=firstDiff(releve[k],v,"cas "+k+" ("+v.famille+"."+v.quoi+")");
    if(d)throw new Error(d);
  });
  if(!/\[erreur\]/.test(vu[vu.length-1].sortie))throw new Error("la carte abîmée devait donner des erreurs de DRC");
});
function lecturesRelevees(vu){
  const noter=(ex,famille,quoi,args)=>{
    let sortie;
    try{sortie=[].concat(LECTURE_CAO[famille][quoi].fn(args)).join("\n");}catch(e){sortie="ERREUR "+e.message;}
    vu.push({ex,famille,quoi,args,sortie});
  };
  EXEMPLES.forEach((e,i)=>{
    loadDoc(e.build());
    const fp=S.fps[0], net=(S.fps.find(f=>f.nets&&Object.values(f.nets).length)||{nets:{}}).nets;
    const unNet=Object.values(net)[0]||"GND";
    noter(i,"pcb","drc",{});
    for(const q of ["empilage","classes"]) noter(i,"pcb",q,{});
    noter(i,"pcb","composants",{}); noter(i,"pcb","composants",{filtre:"U"});
    noter(i,"pcb","composant",{ref:fp.ref}); noter(i,"pcb","composant",{ref:String(fp.ref).toLowerCase()}); noter(i,"pcb","composant",{ref:"ZZ999"});
    noter(i,"pcb","nets",{}); noter(i,"pcb","nets",{filtre:unNet.slice(0,3)}); noter(i,"pcb","nets",{a_router:true});
    noter(i,"pcb","net",{nom:unNet}); noter(i,"pcb","net",{nom:"inconnu_xyz"});
    runDrc(); noter(i,"pcb","drc",{});
    noter(i,"sim","simulations",{}); noter(i,"sim","simulation",{analyse:"crosstalk",partie:"chiffres"}); noter(i,"sim","simulation",{analyse:"rien"});
  });
  /* une carte abîmée : liaisons à router et erreurs de DRC */
  loadDoc(EXEMPLES[0].build());
  S.tracks.splice(0,5); S.fps[1].x=S.fps[2].x; S.fps[1].y=S.fps[2].y;
  const t0=S.tracks.find(t=>t.net!=="GND"); S.tracks.push(Object.assign({},t0,{net:"GND",x1:t0.x1+0.1,x2:t0.x2+0.1})); touch();
  noter("abimee","pcb","nets",{a_router:true}); runDrc(); noter("abimee","pcb","drc",{});
}

console.log("— banc d'essai éditeur PCB —");
T("classes d'interface : la table commune est chargée",()=>{
  if(Object.keys(CLASSES_INTERFACE).length!==7)throw new Error("7 interfaces attendues");
  if(familleClasse("USB HS")!=="Rapide"||familleClasse("CAN")!=="Lent"||familleClasse("RF")!=="RF")
    throw new Error("famille d'une classe");
});
T("import netlist",()=>{
  importNetlist(NET,false);
  if(S.fps.length!==4)throw new Error("4 empreintes attendues, "+S.fps.length);
  const u1=S.fps.find(f=>f.ref==="U1");
  if(u1.pins!==8)throw new Error("U1 doit avoir 8 broches, "+u1.pins);
  if(u1.nets[1]!=="GND")throw new Error("U1.1 devrait être GND");
});
T("nets et chevelu",()=>{
  const c=conn();
  if(c.nets.size!==4)throw new Error("4 nets attendus, "+c.nets.size);
  if(!c.rats.length)throw new Error("chevelu vide");
  if(c.unrouted!==7)throw new Error("7 liaisons attendues, "+c.unrouted);
});
T("empilage 4 couches",()=>{
  setCuCount(4);
  if(S.cu!==4||S.cuL.length!==4)throw new Error("empilage incorrect");
  if(cuId(0,4)!=="L1_Top")throw new Error("nom de couche extérieure faux : "+cuId(0,4));
  if(cuId(1,4)!=="L2_Inner")throw new Error("nom de couche interne faux : "+cuId(1,4));
  if(cuId(3,4)!=="L4_Bottom")throw new Error("nom de couche opposée faux : "+cuId(3,4));
});
T("routage d'un segment entre deux pastilles",()=>{
  S.avoid=false;                       // trajet direct : l'anti-collision a son propre essai
  const u1=S.fps.find(f=>f.ref==="U1"), r1=S.fps.find(f=>f.ref==="R1");
  u1.x=10;u1.y=10;r1.x=30;r1.y=30;touch();
  const a=padsWorld(u1).find(q=>q.n===3), b=padsWorld(r1).find(q=>q.n===1);
  setMode("track");
  startRoute(a.x,a.y);
  if(S.route.net!=="N$1")throw new Error("net de départ faux : "+S.route.net);
  updateRoute(b.x,b.y);stepRoute();
  if(S.route)commitRoute();
  if(!S.tracks.length)throw new Error("aucune piste posée");
  const c=conn();
  if(c.nets.get("N$1").miss!==0)throw new Error("N$1 devrait être routé");
  S.avoid=true;
});
T("via et changement de couche",()=>{
  const n=S.tracks.length;
  setMode("track");
  startRoute(50,50);
  routeToLayer(2);
  if(!S.vias.length)throw new Error("via non posé");
  if(S.route.layer!==2)throw new Error("couche non changée");
  updateRoute(60,58);stepRoute();commitRoute();
  const last=S.tracks[S.tracks.length-1];
  if(last.l!==2)throw new Error("piste posée sur la mauvaise couche");
  if(S.tracks.length<=n)throw new Error("piste manquante");
});
T("dessin au survol : une image par rafale, cliché du fond, pastilles figées, garde du tracé",()=>{
  /* dix demandes entre deux images : une seule image ; un draw() direct annule la demande */
  const raf=global.requestAnimationFrame, file=[];
  global.requestAnimationFrame=f=>{file.push(f);return file.length;};
  try{
    for(let k=0;k<10;k++)drawBientot(k%2===0);
    if(file.length!==1)throw new Error("une seule image demandée, "+file.length);
    draw();FOND.n=7;file.shift()(0);
    if(FOND.n!==7)throw new Error("un draw() direct annule la demande en attente");
  }finally{global.requestAnimationFrame=raf;}
  /* le cliché : pris au deuxième dessin léger, périmé par tout draw(), toute retouche, tout mouvement de vue */
  const seuil=FOND.seuil;FOND.seuil=0;
  try{
    draw();if(FOND.n!==0)throw new Error("draw() périme le cliché");
    drawLeger();if(FOND.n!==1)throw new Error("premier dessin léger : complet");
    drawLeger();if(FOND.n!==2||!FOND.cvs)throw new Error("deuxième : le cliché est pris");
    drawLeger();if(FOND.n!==2)throw new Error("ensuite : le cliché sert");
    touch();drawLeger();if(FOND.n!==1)throw new Error("document retouché : cliché périmé");
    drawLeger();S.ox+=1;drawLeger();S.ox-=1;
    if(FOND.n!==1)throw new Error("vue déplacée : cliché périmé");
    drawLeger();drawLeger();S.hlNet="N$1";drawLeger();S.hlNet=null;
    if(FOND.n!==1)throw new Error("net mis en avant : cliché périmé");
    FOND.seuil=1e9;draw();drawLeger();drawLeger();
    if(FOND.n!==1)throw new Error("carte légère : jamais de cliché");
  }finally{FOND.seuil=seuil;draw();}
  /* les pastilles : les mêmes objets tant que S.ver ne bouge pas, recalculées après */
  const u1=S.fps.find(f=>f.ref==="U1");
  const p1=padsFiges(()=>padsWorld(u1)), p2=padsFiges(()=>padsWorld(u1));
  if(p1!==p2)throw new Error("même version : les pastilles ne se recalculent pas");
  if(padsWorld(u1)===p1)throw new Error("hors de padsFiges : pas de cache");
  u1.x+=1;touch();
  const p3=padsFiges(()=>padsWorld(u1));
  if(p3===p1||p3[0].x===p1[0].x)throw new Error("après une retouche : les pastilles suivent le boîtier");
  u1.x-=1;touch();
  /* le tracé : même cible, rien à refaire ; un appel sans garde recalcule toujours */
  setMode("track");startRoute(50,50);
  if(updateRoute(60,58,true)!==true)throw new Error("nouvelle cible : un calcul");
  const ap=S.route.preview;
  if(updateRoute(60,58,true)!==false||S.route.preview!==ap)throw new Error("même cible : l'aperçu reste");
  if(updateRoute(60,58)!==true||S.route.preview===ap)throw new Error("sans garde : toujours recalculé");
  if(updateRoute(62,58,true)!==true)throw new Error("cible déplacée : un calcul");
  S.route.w+=0.1;
  if(updateRoute(62,58,true)!==true)throw new Error("largeur changée : un calcul");
  cancelRoute();
});
T("connexion via inter-couches",()=>{
  const before=conn().unrouted;
  if(typeof before!=="number")throw new Error("unrouted non calculé");
});
T("annuler pendant une découpe de zone : retire le dernier sommet, garde le tracé",()=>{
  setMode("cut");
  const n=S.cuts.length;
  cutClick(5,5,true);cutClick(20,5,true);cutClick(20,20,true);
  undo();
  if(!S.cutDraft||S.cutDraft.pts.length!==2)throw new Error("2 sommets attendus après annuler");
  undo();undo();
  if(S.cutDraft)throw new Error("le brouillon vide doit disparaître");
  if(S.cuts.length!==n)throw new Error("aucune découpe ne doit être touchée");
  setMode("select");
});
T("Dérouter tout : pistes et vias partent, verrouillés et couture restent",()=>{
  const sv={t:S.tracks,v:S.vias};
  try{
    S.tracks=[{id:S.nextId++,l:0,w:0.2,net:"A",x1:0,y1:0,x2:5,y2:0},{id:S.nextId++,l:0,w:0.2,net:"B",x1:0,y1:2,x2:5,y2:2,locked:true}];
    S.vias=[{id:S.nextId++,x:5,y:0,d:0.6,drill:0.3,a:0,b:1,net:"A"},{id:S.nextId++,x:9,y:9,d:0.6,drill:0.3,a:0,b:1,net:"GND",couture:true}];
    touch();
    if(unrouteTout()!==2)throw new Error("2 objets attendus");
    if(S.tracks.length!==1||!S.tracks[0].locked)throw new Error("la piste verrouillée doit rester");
    if(S.vias.length!==1||!S.vias[0].couture)throw new Error("le via de couture doit rester");
    undo();
    if(S.tracks.length!==2||S.vias.length!==2)throw new Error("Ctrl+Z doit tout rendre");
  }finally{S.tracks=sv.t;S.vias=sv.v;touch();}
});
T("historique : étapes nommées, routage d'un net regroupé, retour à une étape",()=>{
  const sv={fps:S.fps,t:S.tracks,v:S.vias,u:S.undo,r:S.redo,avoid:S.avoid};
  try{
    S.avoid=false;S.fps=[];S.tracks=[];S.vias=[];S.undo=[];S.redo=[];
    const a=mkFp("R1","","",2), b=mkFp("R2","","",2), c=mkFp("R3","","",2);
    a.x=10;a.y=10;b.x=30;b.y=10;c.x=50;c.y=30;S.fps.push(a,b,c);touch();
    const pa=padsWorld(a)[1], pb=padsWorld(b)[0];
    push();S.tracks.push({l:0,w:0.3,net:"N1",x1:pa.x,y1:pa.y,x2:20,y2:pa.y},{l:0,w:0.3,net:"N1",x1:20,y1:pa.y,x2:pb.x,y2:pb.y});touch();
    push();S.tracks.push({l:0,w:0.3,net:"N1",x1:pa.x,y1:pa.y,x2:pa.x,y2:pa.y+5});touch();
    clearSel();S.sel.fps.add(c.id);rotateSel();
    const {E,pos}=histoEtapes();
    rotateSel();
    const G=histoEtapes();
    if(G.E.length!==2||G.E[1].det!=="R3 ×2")throw new Error("deux pivots d'affilée : une icône ×2, "+G.E.map(e=>e.lib+" "+e.det).join(" | "));
    undo();
    if(E.length!==2)throw new Error("2 étapes attendues (routage regroupé, pivoter) : "+E.map(e=>e.lib+" "+e.det).join(" | "));
    if(E[0].lib!=="Routage"||E[0].det!=="N1 · 3 pistes")throw new Error("routage : "+E[0].lib+" "+E[0].det);
    if(E[1].lib!=="Pivoter"||E[1].det!=="R3")throw new Error("pivoter : "+E[1].lib+" "+E[1].det);
    if(pos!==3)throw new Error("position : "+pos);
    histoAller(0);
    if(S.tracks.length!==0||c.rot!==0&&fpById(c.id).rot!==0)throw new Error("retour au début : la carte d'origine");
    histoAller(E[0].fin);
    if(S.tracks.length!==3)throw new Error("après le routage : 3 pistes, "+S.tracks.length);
    if(fpById(c.id).rot!==0)throw new Error("le pivot vient après");
    const F=histoEtapes();
    if(F.E.length!==2||F.pos!==2)throw new Error("les étapes suivantes restent rétablissables");
    histoAller(3);
    if(fpById(c.id).rot!==90)throw new Error("fin : le pivot rétabli");
  }finally{S.fps=sv.fps;S.tracks=sv.t;S.vias=sv.v;S.undo=sv.u;S.redo=sv.r;S.avoid=sv.avoid;touch();clearSel();}
});
T("historique : repère nommé et aperçu des changements d'une étape",()=>{
  const sv={fps:S.fps,t:S.tracks,v:S.vias,u:S.undo,r:S.redo,act:S.active};
  try{
    S.fps=[];S.tracks=[];S.vias=[];S.undo=[];S.redo=[];touch();
    const seg=(y)=>{push();S.tracks.push({l:0,w:0.3,net:"N1",x1:0,y1:y,x2:10,y2:y});touch();};
    seg(0);histoEtapes();
    histoMarquer("avant essai");
    S.active=S.cu-1;                                  // la couche active change : le repère tient
    seg(5);seg(10);
    const {E,hs}=histoEtapes();
    if(E.length!==2)throw new Error("le repère coupe le regroupement : 2 icônes attendues, "+E.map(e=>e.det).join(" | "));
    if(E[0].det!=="N1 · 1 piste"||E[1].det!=="N1 · 2 pistes")throw new Error("détails : "+E.map(e=>e.det).join(" | "));
    const G=histoEtapes();
    histoAller(E[0].fin);
    if(S.tracks.length!==1)throw new Error("retour au repère : 1 piste");
    histoAller(3);
    // aperçu : l'étape regroupée a ajouté deux pistes, rien retiré
    const R=histoChangements(histoResume(G.hs.length&&S.undo[1]),histoResume(serialize()));
    if(R.aj.length!==2||R.re.length)throw new Error("aperçu : "+R.aj.length+" ajoutées, "+R.re.length+" retirées");
    if(R.aj[0].w!==0.3||!(R.aj[0].x2===10))throw new Error("géométrie relue de la clé");
  }finally{S.fps=sv.fps;S.tracks=sv.t;S.vias=sv.v;S.undo=sv.u;S.redo=sv.r;S.active=sv.act;touch();}
});
T("À côté de son circuit : seuls les composants sélectionnés vont contre leur broche",()=>{
  const sv={fps:S.fps,t:S.tracks,avoid:S.avoid};
  try{
    S.avoid=false;S.fps=[];S.tracks=[];
    const u=mkFp("U1","SOIC-8","",8);u.x=30;u.y=20;u.nets={1:"VCC",2:"A",3:"B",4:"GND",5:"C",6:"D",7:"E",8:"VCC"};
    const c1=mkFp("C1","0603","100nF",2);c1.x=5;c1.y=5;c1.value="100nF";c1.nets={1:"VCC",2:"GND"};
    const c2=mkFp("C2","0603","100nF",2);c2.x=55;c2.y=35;c2.value="100nF";c2.nets={1:"VCC",2:"GND"};
    S.fps.push(u,c1,c2);touch();
    const r=placerSatellites(new Set([c1]));
    if(r.decouplage!==1)throw new Error("C1 attendu en découplage : "+JSON.stringify(r));
    if(Math.hypot(c1.x-u.x,c1.y-u.y)>10)throw new Error("C1 doit venir près de U1 : "+c1.x+","+c1.y);
    if(c2.x!==55||c2.y!==35)throw new Error("C2 (non sélectionné) ne bouge pas");
  }finally{S.fps=sv.fps;S.tracks=sv.t;S.avoid=sv.avoid;touch();}
});
T("Dérouter la liaison et Dérouter le composant",()=>{
  const sv={fps:S.fps,t:S.tracks,v:S.vias};
  try{
    S.fps=[];S.tracks=[];S.vias=[];
    const a=mkFp("R1","","",2), b=mkFp("R2","","",2), c=mkFp("R3","","",2);
    a.x=10;a.y=10;b.x=30;b.y=10;c.x=30;c.y=30;S.fps.push(a,b,c);touch();
    const pa=padsWorld(a)[1], pb=padsWorld(b)[0], pc=padsWorld(c)[0], pb2=padsWorld(b)[1];
    const t1={l:0,w:0.3,net:"N1",x1:pa.x,y1:pa.y,x2:20,y2:pa.y}, t2={l:0,w:0.3,net:"N1",x1:20,y1:pa.y,x2:pb.x,y2:pb.y};
    const t3={l:0,w:0.3,net:"N2",x1:pb2.x,y1:pb2.y,x2:pc.x,y2:pc.y};
    S.tracks.push(t1,t2,t3);touch();
    // liaison : les deux segments entre R1 et R2, pas celle de R2 à R3
    if(unrouteLiaisonAt(15,pa.y)!==2)throw new Error("2 segments attendus");
    if(S.tracks.length!==1||S.tracks[0].net!=="N2")throw new Error("la liaison N2 doit rester");
    undo();
    // embranchement : on s'arrête au T
    const t4={l:0,w:0.3,net:"N1",x1:20,y1:pa.y,x2:20,y2:pa.y+6};
    S.tracks.push(t4);touch();
    if(unrouteLiaisonAt(15,pa.y)!==1)throw new Error("au T, seul le segment touché part");
    undo();
    // composant : R1 seul sélectionné → son routage, jusqu'à R2 ; R2-R3 reste
    S.tracks=S.tracks.filter(t=>t.y2!==pa.y+6);touch();
    clearSel();S.sel.fps.add(a.id);
    if(unrouteSel()!==2)throw new Error("U sur R1 seul : son routage");
    if(S.tracks.length!==1||S.tracks[0].net!=="N2")throw new Error("le routage R2-R3 doit rester");
    if(!S.sel.fps.has(a.id))throw new Error("R1 reste sélectionné");
  }finally{S.fps=sv.fps;S.tracks=sv.t;S.vias=sv.v;touch();clearSel();}
});
T("zone dessinée point par point",()=>{
  setCuCount(4);
  S.fps.forEach((f,i)=>{f.x=15+i*20;f.y=20+(i%2)*20;f.side=0;});
  touch();
  setMode("zone");
  zoneClick(5,5);zoneClick(90,5);zoneMove(90,70);zoneClick(90,70);zoneClick(5,70);
  if(S.zoneDraft.pts.length!==4)throw new Error("4 sommets attendus");
  // retour sur le premier point : la zone se ferme et le net est demandé
  zoneClick(5,5);
  if(S.zoneDraft)throw new Error("la zone aurait dû se fermer");
  if(S.zones.length)throw new Error("rien ne doit être posé avant validation");
  zoneDialog("");
  if(S.zones.length!==1)throw new Error("zone non créée");
  const z=S.zones[0];
  if(z.l!==S.active)throw new Error("mauvaise couche");
  if(!S.sel.zones.has(z))throw new Error("la zone créée devrait être sélectionnée");
  setMode("select");
});
T("la zone relie les pastilles de son net",()=>{
  const z=S.zones[0];
  z.l=0;z.net="GND";touch();
  const g=conn().nets.get("GND");
  if(g.miss!==0)throw new Error("GND devrait être relié par la zone, reste "+g.miss);
  z.net="";touch();
  if(conn().nets.get("GND").miss===0)throw new Error("sans net, la zone ne doit rien relier");
  z.net="GND";z.l=2;touch();
  if(conn().nets.get("GND").miss===0)
    throw new Error("une zone interne ne doit pas atteindre les pastilles CMS du dessus");
  z.l=0;touch();
});
T("remplissage et cache",()=>{
  const a=zoneCanvas(0);
  if(!a)throw new Error("remplissage non généré");
  const b=zoneCanvas(0);
  if(a!==b)throw new Error("le cache devrait resservir");
  touch();
  if(zoneCanvas(0)===a)throw new Error("le cache devrait être invalidé après modification");
});
T("sélection par le contour et poignées",()=>{
  const z=S.zones[0];
  const h=hitTest(z.pts[0].x,z.pts[0].y);
  if(!h||h.zone!==z)throw new Error("la zone devrait s'attraper par son contour");
  if(h.inside)throw new Error("le contour est une prise franche, pas un repli");
});
/* Le plein d'une zone la désigne aussi — c'est la seule prise qu'offre un plan
   pleine carte — mais en dernier ressort, et marqué : le clic ne tranche qu'au
   relâchement, pour que le lasso tiré au-dessus d'un plan reste possible. */
T("sélection par le plein, en dernier ressort",()=>{
  const z=S.zones[0];
  const mx=(z.pts[0].x+z.pts[2].x)/2, my=(z.pts[0].y+z.pts[2].y)/2;
  const inside=hitTest(mx,my);
  if(!inside||inside.zone!==z)throw new Error("le plein devrait désigner la zone");
  if(!inside.inside)throw new Error("une prise par le plein doit s'annoncer comme telle");
  // ce qui est posé par-dessus garde la priorité
  const onEdge=hitTest(z.pts[0].x,z.pts[0].y);
  if(onEdge.inside)throw new Error("le contour passe avant le plein");
  // zones masquées : rien à attraper
  S.show.plane=false;
  if(hitTest(mx,my))throw new Error("zones masquées : le plein ne doit rien rendre");
  S.show.plane=true;
});
T("le cuivre d'une couche se prend par sa couche",()=>{
  const z=S.zones[0], act=S.active;
  clearSel();
  selectLayerZones(z.l);
  if(!S.sel.zones.has(z))throw new Error("selectLayerZones devrait prendre la zone");
  const seules=S.zones.filter(o=>o.l===z.l).length;
  if(S.sel.zones.size!==seules)throw new Error("toutes les zones de la couche, et elles seules");
  clearSel();S.active=act;
});
T("plan pleine carte",()=>{
  const n=S.zones.length;
  fullBoardZone();
  zoneDialog("");
  if(S.zones.length!==n+1)throw new Error("plan non créé");
  const z=S.zones[S.zones.length-1];
  if(z.pts.length!==4)throw new Error("rectangle attendu");
  S.zones.pop();clearSel();touch();
});
T("rôle plan de couche",()=>{
  S.cuL[3].plane=true;S.cuL[3].net="GND";syncAutoZones();
  const z=S.zones.find(o=>o.auto&&o.l===3);
  if(!z)throw new Error("plan non créé");
  if(z.pts.length!==4)throw new Error("rectangle attendu");
  const w0=z.pts[1].x-z.pts[0].x;
  S.board.w+=20;syncAutoZones();
  if(S.zones.find(o=>o.auto&&o.l===3).pts[1].x-z.pts[0].x<=w0)
    throw new Error("le plan devrait suivre la carte");
  S.board.w-=20;syncAutoZones();
  // le déformer le rend libre
  detachAuto(z);
  if(S.cuL[3].plane)throw new Error("le rôle devrait retomber en signal");
  if(S.zones.indexOf(z)<0)throw new Error("la zone devrait survivre au détachement");
  S.zones=S.zones.filter(o=>o!==z);touch();
  // et le retirer du rôle supprime son plan
  S.cuL[3].plane=true;S.cuL[3].net="GND";syncAutoZones();
  const n=S.zones.length;
  S.cuL[3].plane=false;syncAutoZones();
  if(S.zones.length!==n-1)throw new Error("le plan aurait dû disparaître");
});
T("étiquetage des îlots",()=>{
  // une bande pleine coupée en deux par une colonne vide
  const W=20,H=6,a=new Uint8Array(W*H);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++)a[y*W+x]=(x===10)?0:1;
  const r=labelMask(a,W,H);
  if(r.count!==2)throw new Error("2 îlots attendus, "+r.count);
  if(r.lab[0]===r.lab[W-1])throw new Error("les deux moitiés ne doivent pas partager l'étiquette");
  // un contact en diagonale ne conduit pas
  const b=new Uint8Array(4);b[0]=1;b[3]=1;
  if(labelMask(b,2,2).count!==2)throw new Error("la diagonale ne doit pas relier");
});
T("un faisceau qui coupe un plan le coupe vraiment",()=>{
  if(!realCanvas){console.log("     (canvas absent : essai ignoré)");return;}
  const saved=serialize();          // l'essai repart d'une carte neuve, on rendra l'autre
  // carte propre : deux pastilles GND de part et d'autre, plan pleine carte
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();
  setCuCount(2);
  S.board={x:0,y:0,w:60,h:40};
  const mk=(ref,x,y)=>{
    const f=mkFp(ref,"","",2);f.style="row";f.pitch=2.54;f.x=x;f.y=y;
    f.nets={1:"GND",2:"GND"};S.fps.push(f);return f;
  };
  mk("J1",10,20);mk("J2",50,20);
  S.zones.push({id:999,l:0,net:"GND",pts:boardZonePts()});
  touch();
  if(conn().nets.get("GND").miss!==0)throw new Error("le plan intact devrait tout relier");
  // huit pistes serrées, de bord à bord, en travers du plan
  for(let i=0;i<8;i++){
    const x=26+i*1.2;
    S.tracks.push({l:0,net:"SIG"+i,w:0.6,x1:x,y1:-2,x2:x,y2:42});
  }
  touch();
  const m=conn().nets.get("GND").miss;
  if(m===0)throw new Error("le plan est coupé : GND ne devrait plus être relié");
  const zi=conn().zoneIslands[0];
  if(!zi||zi.islands<2)throw new Error("les deux îlots devraient être comptés, "+(zi&&zi.islands));
  // un via de couture ne suffit pas non plus : on rouvre un passage à la place
  S.tracks=S.tracks.filter(t=>t.y2!==42);
  for(const t of S.tracks)t.y2=20;
  touch();
  if(conn().nets.get("GND").miss!==0)
    throw new Error("le passage rouvert devrait rétablir GND");
  const e=runDrc();
  if(e.some(x=>/îlots/.test(x.msg)))throw new Error("plus de coupure : plus d'erreur d'îlot");
  loadDoc(JSON.parse(saved),true);
});
T("îlot de cuivre isolé : retiré d'office au remplissage, écran et Gerber, le reste du plan intact",()=>{
  if(!realCanvas){console.log("     (canvas absent : essai ignoré)");return;}
  const saved=serialize();
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.cuts=[];touch();
  setCuCount(2);
  S.board={x:0,y:0,w:60,h:40};
  const f=mkFp("J1","","",2);f.style="row";f.pitch=2.54;f.x=8;f.y=8;f.nets={1:"GND",2:"GND"};S.fps.push(f);
  S.zones.push({id:999,l:0,net:"GND",pts:boardZonePts()});
  touch();
  const g0=gerberCopper(0);
  // une piste SIG en carré fermé : le GND qu'elle enferme n'est relié à rien
  const c=[[30,15],[45,15],[45,30],[30,30]];
  for(let i=0;i<4;i++){const a=c[i],b=c[(i+1)%4];S.tracks.push({l:0,net:"SIG",w:0.5,x1:a[0],y1:a[1],x2:b[0],y2:b[1]});}
  touch();
  if(runDrc().some(x=>x.ilot))throw new Error("l'îlot découpable ne doit plus être une erreur");
  const il=cutsCuivre(true).filter(x=>x.ilot);
  if(il.length!==1||il[0].l!==0)throw new Error("une découpe d'îlot attendue, "+il.length);
  if(S.cuts.length)throw new Error("rien ne doit s'écrire dans le document");
  if(!inPoly(37.5,22.5,il[0].pts))throw new Error("le centre de l'îlot devrait être retiré");
  if(inPoly(20,22.5,il[0].pts)||inPoly(50,22.5,il[0].pts))throw new Error("la découpe déborde sur le plan vivant");
  if(conn().nets.get("GND").miss!==0)throw new Error("GND devrait rester relié");
  if(!/%LPC\*%/.test(gerberCopper(0))||gerberCopper(0).length<=g0.length)throw new Error("le Gerber devrait retirer l'îlot");
  // à l'écran : le centre de l'îlot est vide, le plan vivant reste
  zoneCache.clear();
  const zc=zoneCanvas(0,{res:4}), ctx=zc.cvs.getContext("2d");
  const a=(x,y)=>ctx.getImageData(Math.floor((x-zc.x)*zc.cvs.width/zc.w),Math.floor((y-zc.y)*zc.cvs.height/zc.h),1,1).data[3];
  if(a(37.5,22.5)>0)throw new Error("l'îlot est encore peint");
  if(a(20,22.5)===0)throw new Error("le plan vivant a disparu");
  // relié par un via... ici une piste GND : l'îlot revient
  S.tracks.push({l:0,net:"GND",w:0.3,x1:8,y1:8,x2:37.5,y2:22.5});touch();
  if(cutsCuivre(true).some(x=>x.ilot&&inPoly(40,25,x.pts)))throw new Error("relié, le cuivre doit revenir");
  loadDoc(JSON.parse(saved),true);
});
T("éclats de cuivre : entre des pistes serrées, aucun morceau isolé ne reste peint, même sous le pixel du masque",()=>{
  if(!realCanvas){console.log("     (canvas absent : essai ignoré)");return;}
  const saved=serialize();
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.cuts=[];touch();
  setCuCount(2);
  S.board={x:0,y:0,w:30,h:20};
  S.zones.push({id:999,l:1,net:"GND",pts:boardZonePts()});
  // trois pistes parallèles qui tournent à 45° : les lanières laissaient des triangles de 0,2 mm
  const P=(x1,y1,x2,y2,n)=>S.tracks.push({l:1,net:n,w:0.3,x1,y1,x2,y2});
  P(5,5,12,5,"A");P(12,5,15,8,"A");P(15,8,15,14,"A");
  P(5,5.75,11.6,5.75,"B");P(11.6,5.75,15,9.15,"B");P(15,9.15,15.9,10.05,"B");P(15.9,10.05,15.9,14,"B");
  P(5,6.6,11,6.6,"C");P(11,6.6,14,9.6,"C");P(14,9.6,14,14,"C");
  S.vias.push(mkVia(3,3,"GND",0,1));
  touch();conn(true);zoneCache.clear();
  const zc=zoneCanvas(1,{res:40}), W=zc.cvs.width, H=zc.cvs.height;
  const d=zc.cvs.getContext("2d").getImageData(0,0,W,H).data, a=new Uint8Array(W*H);
  for(let i=0,j=3;i<a.length;i++,j+=4)a[i]=d[j]>40?1:0;
  const n=labelMask(a,W,H).count;
  if(n!==1)throw new Error("un seul morceau de cuivre attendu à l'écran, "+n);
  loadDoc(JSON.parse(saved),true);
});
T("un via traversant se prend au clic quand le Top est masqué, au lieu du plan qui l'entoure",()=>{
  const saved=serialize();
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.cuts=[];touch();
  setCuCount(2);
  S.board={x:0,y:0,w:30,h:20};
  S.zones.push({id:999,l:1,net:"GND",pts:boardZonePts()});
  const v=mkVia(10,10,"GND",0,1);S.vias.push(v);
  S.active=1;S.cuL[0].vis=false;touch();
  const h=hitTest(10,10,null);
  // un CMS du dessus, cuivre et sérigraphie masqués : invisible, il ne vole pas le clic
  const f=mkFp("R9","","",2);f.style="chip";f.x=20;f.y=10;S.fps.push(f);touch();
  const q=padsWorld(f)[0], silk=S.show.silkT;
  const cms=!(q.drill>0);
  S.show.silkT=false;
  const hp=hitTest(q.x,q.y,null);
  S.cuL[0].vis=true;
  const hv=hitTest(q.x,q.y,null);
  S.show.silkT=silk;
  if(!h||h.via!==v)throw new Error("le via devrait être pris, pas "+JSON.stringify(h&&Object.keys(h)));
  if(!cms)throw new Error("l'essai attend un boîtier CMS");
  if(hp&&hp.fp)throw new Error("un CMS du Top masqué ne doit pas être pris");
  if(!hv||hv.fp!==f)throw new Error("Top visible, le boîtier doit être pris");
  loadDoc(JSON.parse(saved),true);
});
T("classes de net",()=>{
  const d=classOf("N$1");
  if(d.name!=="Défaut")throw new Error("classe par défaut attendue");
  if(defaultWidth("N$1")!==d.w)throw new Error("largeur par défaut faussée");
  setNetClass("N$1","Alimentation");
  const a=S.classes.find(x=>x.name==="Alimentation");
  if(classOf("N$1").name!=="Alimentation")throw new Error("rattachement raté");
  if(defaultWidth("N$1")!==a.w)throw new Error("la largeur devrait suivre la classe");
  // l'isolation retenue entre deux nets est la plus exigeante
  a.clr=0.4;
  if(Math.abs(clrK("N$1","N$2")-0.4)>1e-9)throw new Error("isolation de paire fausse");
  a.clr=0.25;
  // le routage existant ne bouge qu'à la demande
  const t=S.tracks.find(x=>x.net==="N$1");
  const w0=t.w;
  if(t.w!==w0)throw new Error("largeur modifiée sans demande");
  applyClasses();
  if(Math.abs(t.w-a.w)>1e-9)throw new Error("la piste devrait être recalée sur sa classe");
  // les nets d'alimentation sont rattachés d'office à l'import
  autoClass();
  if(classOf("GND").name!=="Alimentation")throw new Error("GND devrait être en Alimentation");
  if(classOf("N$2").name!=="Défaut")throw new Error("un net de signal ne doit pas bouger");
  setNetClass("N$1","Défaut");
  if(S.netClass["N$1"])throw new Error("le rattachement par défaut ne doit rien stocker");
  reSync();
});
T("largeur de classe au tracé",()=>{
  setNetClass("N$2","Alimentation");
  const a=S.classes.find(x=>x.name==="Alimentation");
  const u1=S.fps.find(f=>f.ref==="U1"), c1=S.fps.find(f=>f.ref==="C1");
  const p=padsWorld(u1).find(q=>q.n===6), q=padsWorld(c1).find(x=>x.n===1);
  setMode("track");
  startRoute(p.x,p.y);
  if(Math.abs(S.route.w-a.w)>1e-9)throw new Error("le tracé devrait prendre la largeur de classe");
  updateRoute(q.x,q.y);stepRoute();
  if(S.route)commitRoute();
  setMode("select");
});
/* Le routeur pose un segment par clic, et route45 en pose deux. Suivre une même
   direction sur plusieurs clics laissait autant de morceaux bout à bout là où
   l'œil ne voit qu'un trait — et les coutures se voyaient à l'écran. */
T("une ligne droite tracée en plusieurs clics fait un seul segment",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();
  S.avoid=false;
  setMode("track");S.active=0;
  startRoute(0,0,true);
  updateRoute(10,10);stepRoute();         // 45° plein
  updateRoute(20,20);stepRoute();         // on continue dans le même axe
  updateRoute(30,30);stepRoute();
  updateRoute(40,30);stepRoute();         // changement de direction : nouveau segment
  commitRoute();
  setMode("select");
  if(S.tracks.length!==2)
    throw new Error("un segment par direction attendu, "+S.tracks.length+" : "
      +S.tracks.map(t=>`(${t.x1},${t.y1})->(${t.x2},${t.y2})`).join(" "));
  const d=S.tracks[0];
  if(Math.abs(d.x2-30)>1e-9||Math.abs(d.y2-30)>1e-9)
    throw new Error("la diagonale devait aller d'un bout à l'autre : "+d.x2+","+d.y2);
  S.avoid=true;
  undo();
});
/* Le chemin en L chanfreiné se décompose en une diagonale et une portion
   droite. Prise comme |dx| - |dy|, la seconde devient négative dès que le trajet
   est plus haut que large : elle repart en arrière par-dessus la diagonale et le
   contour se recroise — le papillon, cette auto-intersection que la spec Gerber
   refuse dans une région G36/G37. */
T("route45 : deux longueurs positives, quel que soit le trajet",()=>{
  const cas=[[3,10],[-3,10],[3,-10],[-3,-10],[10,3],[10,-3],[-10,3],[-10,-3],
             [0.5,7],[7,0.5],[1,1000]];
  for(const p of [false,true])
    for(const [bx,by] of cas){
      const segs=route45({x:0,y:0},{x:bx,y:by},p);
      if(segs.length!==2)
        throw new Error(`(${bx},${by}) posture ${p} : deux segments attendus, `+segs.length);
      let px=0,py=0;
      for(const s of segs){
        const dx=Math.abs(s.x2-s.x1), dy=Math.abs(s.y2-s.y1);
        if(dx<1e-9&&dy<1e-9)
          throw new Error(`(${bx},${by}) posture ${p} : segment de longueur nulle`);
        if(dx>1e-9&&dy>1e-9&&Math.abs(dx-dy)>1e-9)
          throw new Error(`(${bx},${by}) posture ${p} : segment de biais`);
        // bout à bout, et jamais un retour en arrière sur le précédent
        if(Math.abs(s.x1-px)>1e-9||Math.abs(s.y1-py)>1e-9)
          throw new Error(`(${bx},${by}) posture ${p} : la polyligne s'est ouverte`);
        px=s.x2;py=s.y2;
      }
      const u={x:segs[0].x2-segs[0].x1,y:segs[0].y2-segs[0].y1};
      const v={x:segs[1].x2-segs[1].x1,y:segs[1].y2-segs[1].y1};
      if(u.x*v.x+u.y*v.y<=0)
        throw new Error(`(${bx},${by}) posture ${p} : la portion droite repart en arrière`);
      if(Math.abs(px-bx)>1e-9||Math.abs(py-by)>1e-9)
        throw new Error(`(${bx},${by}) posture ${p} : l'arrivée n'y est pas`);
    }
  // trajets dégénérés : un seul segment, pas de point milieu
  for(const [bx,by] of [[10,0],[0,10],[10,10],[-10,10]])
    if(route45({x:0,y:0},{x:bx,y:by},false).length!==1||
       route45({x:0,y:0},{x:bx,y:by},true).length!==1)
      throw new Error(`(${bx},${by}) : un seul segment attendu`);
  if(route45({x:5,y:5},{x:5,y:5},false).length!==0)throw new Error("sur place : rien à poser");
});
/* Le papillon mort, l'écharde restait. `s` n'est plus négatif, mais avec un
   curseur libre il ne vaut jamais exactement zéro : trois centièmes de
   décrochement, une languette plus fine que la piste qu'elle prolonge, que le
   bain de gravure sous-attaque. `minSeg` déplace alors l'arrivée pour forcer le
   rail — c'est l'aimant angulaire du routeur de KiCad. */
T("route45 : le décrochement sous le seuil s'aimante sur le rail",()=>{
  const W=0.3;
  for(const sx of [1,-1])
    for(const sy of [1,-1]){
      const segs=route45({x:0,y:0},{x:sx*10,y:sy*9.97},false,W);
      if(segs.length!==1)
        throw new Error("un seul segment attendu : "+JSON.stringify(segs));
      const s=segs[0];
      if(Math.abs(Math.abs(s.x2-s.x1)-Math.abs(s.y2-s.y1))>1e-9)
        throw new Error("l'aimant devait donner un 45° exact : "+JSON.stringify(s));
      if(Math.abs(s.x2-sx*9.985)>1e-9||Math.abs(s.y2-sy*9.985)>1e-9)
        throw new Error("l'arrivée devait venir sur la diagonale : "+JSON.stringify(s));
      // diagonale trop courte : c'est l'axe qui aimante
      const ax=route45({x:0,y:0},{x:sx*10,y:sy*0.03},false,W);
      if(ax.length!==1||Math.abs(ax[0].y2-ax[0].y1)>1e-9||Math.abs(ax[0].x2-sx*10)>1e-9)
        throw new Error("l'aimant devait redresser sur l'axe : "+JSON.stringify(ax));
    }
  if(route45({x:0,y:0},{x:10,y:9.5},false,W).length!==2)
    throw new Error("un décrochement franc reste un décrochement");
  // aucun segment plus court que le seuil, sur tout le balayage de la zone morte
  for(let i=0;i<=400;i++){
    const y=Math.round(i*25)/1000;
    for(const p of [false,true])
      for(const s of route45({x:0,y:0},{x:10,y:y},p,W)){
        const L=Math.hypot(s.x2-s.x1,s.y2-s.y1);
        if(L>1e-9&&L<W-1e-9)
          throw new Error("écharde de "+L.toFixed(3)+" mm à y="+y);
      }
  }
  // sans seuil, la géométrie reste celle d'avant : l'aimant ne s'invite pas
  if(route45({x:0,y:0},{x:10,y:9.97},false).length!==2)
    throw new Error("sans seuil, le décrochement se pose tel quel");
});
/* L'aimant angulaire ne dépasse pas le pas de grille : en grille fine, chaque
   nœud reste atteignable (l'arrivée tombe sous le curseur, comme dans Altium),
   et seul le reliquat d'une ancre hors grille, plus court qu'un pas, est écrasé. */
T("grille fine : l'arrivée tombe sur le nœud visé, le reliquat hors grille reste écrasé",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();
  S.avoid=false;setMode("track");S.active=0;S.grid=0.1;S.origin={x:0,y:0};
  startRoute(0,0,true);
  if(!(S.route.w>0.1))throw new Error("l'essai veut une piste plus large que le pas");
  const vise=(x,y)=>{
    updateRoute(x,y);
    const e=S.route.end;
    if(Math.abs(e.x-snapX(x))>1e-9||Math.abs(e.y-snapY(y))>1e-9)
      throw new Error("visé "+snapX(x)+";"+snapY(y)+", arrivé "+e.x+";"+e.y);
  };
  // les nœuds collés aux rails (diagonale, axes), que l'aimant large avalait
  for(const [x,y] of [[10,9.9],[10,9.8],[10,9.7],[10,0.1],[10,0.2],[0.1,10],[9.93,9.71],[10.04,0.33]])vise(x,y);
  S.route=null;
  // depuis une ancre hors grille, le reliquat de 0,04 ne fait pas de marche
  startRoute(0,0.04,true);
  updateRoute(10,0);
  const p=S.route.preview;
  if(p.length!==1||Math.abs(p[0].y2-0.04)>1e-9)throw new Error("reliquat non écrasé : "+JSON.stringify(p));
  S.route=null;setMode("select");
});
T("grille fine : un contournement ne mange pas les coudes déjà cliqués",()=>{
  const avant=serialize(), reg={grid:S.grid,avoid:S.avoid,scale:S.scale};
  try{
    loadDoc(EXEMPLES[0].build());
    S.grid=0.1;S.avoid=true;S.rule.route="shove";S.scale=60;   // l'aimant porte en pixels : le zoom du relevé
    S.tracks=S.tracks.filter(t=>t.net!=="12V");touch();
    let dep=null;
    for(const fp of S.fps)for(const q of padsWorld(fp))if(!dep&&q.net==="12V"&&padCuLayers(fp,q).includes(0))dep=q;
    setMode("track");S.active=0;startRoute(dep.x,dep.y);
    updateRoute(dep.x+2.03,dep.y+0.37);stepRoute();
    updateRoute(dep.x+3.512,dep.y+0.33);stepRoute();
    updateRoute(dep.x+4.47,dep.y+1.76);
    if(!S.route.contourne&&!S.route.shove)throw new Error("l'essai veut un troisième clic contourné");
    stepRoute();
    const som=S.route.done.map(s=>s.x2+";"+s.y2);
    for(const v of [[dep.x+2,r3(dep.y+0.34)],[dep.x+3.5,r3(dep.y+0.34)]])
      if(!som.includes(v[0]+";"+v[1]))throw new Error("coude cliqué "+v+" disparu : "+som.join(" "));
    S.route=null;setMode("select");
  }finally{loadDoc(JSON.parse(avant),true);S.grid=reg.grid;S.avoid=reg.avoid;S.scale=reg.scale;}
});
/* Le départ et l'arrivée sur le corps d'une piste : à chaque pas proposé, le point
   reste sur l'axe, même quand la piste passe entre deux nœuds. */
T("le corps d'une piste accroche départ et arrivée, à tous les pas",()=>{
  const reg={grid:S.grid,avoid:S.avoid};
  try{
    for(const g of GRID_STEPS){
      S.fps=[];S.vias=[];S.zones=[];S.origin={x:0,y:0};S.avoid=true;
      setMode("track");S.active=0;S.grid=g;
      const P={x1:0,y1:10.2,x2:20,y2:10.2,l:0,w:0.3,net:"N"};   // à 10 mm du bord : l'essai vise l'accroche, pas la marge
      S.tracks=[P,{x1:30,y1:20,x2:30,y2:18,l:0,w:0.3,net:"N"},
                  {x1:40,y1:20,x2:40,y2:18,l:0,w:0.3,net:"M"}];
      touch();
      startRoute(10.02,10.25);
      if(S.route.net!=="N")throw new Error(g+" mm : départ sans net");
      if(Math.abs(S.route.pt.y-10.2)>1e-3)throw new Error(g+" mm : départ hors de l'axe");
      // le cuivre d'où l'on repart n'est pas une arrivée
      updateRoute(14,10.2);stepRoute();
      if(!S.route)throw new Error(g+" mm : refermé sur sa propre piste de départ");
      cancelRoute();
      const nb=S.tracks.length;
      startRoute(30,18);updateRoute(10.02,10.25);stepRoute();
      if(S.route)throw new Error(g+" mm : arrivée sur le corps non reconnue");
      // le chanfrein range ses segments à la suite : le dernier n'est pas forcément l'arrivée
      const posee=S.tracks.slice(nb);
      if(!posee.some(t=>trkDist(t.x2,t.y2,P)<=1e-3))
        throw new Error(g+" mm : arrivée hors de l'axe "+JSON.stringify(posee));
      // un net étranger ne ferme rien
      startRoute(40,18);updateRoute(10.02,10.25);
      if(S.route.end.net)throw new Error(g+" mm : accroché sur un net étranger");
      cancelRoute();
    }
    S.grid=0.5;
    S.tracks=[{x1:0,y1:0,x2:10,y2:10,l:0,w:0.3,net:"N"}];touch();
    startRoute(5.03,4.98);
    if(S.route.pt.x!==5||S.route.pt.y!==5)throw new Error("diagonale : "+JSON.stringify(S.route.pt));
    cancelRoute();
    const arc={x1:0,y1:5,x2:10,y2:5,ca:Math.PI/2,l:0,w:0.3,net:"N"};
    S.tracks=[arc];touch();
    const mi=trkMid(arc);
    startRoute(mi.x+0.02,mi.y+0.02);
    if(S.route.net!=="N"||trkDist(S.route.pt.x,S.route.pt.y,arc)>1e-3)
      throw new Error("arc : "+JSON.stringify(S.route.pt));
    cancelRoute();
  }finally{S.tracks=[];touch();S.grid=reg.grid;S.avoid=reg.avoid;setMode("select");}
});
T("Maj+G fait tourner les trois pas rapides (0,1 · 0,5 · 1), tracé en cours compris",()=>{
  const reg={grid:S.grid,avoid:S.avoid,mouse:S.mouse};
  try{
    S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.origin={x:0,y:0};S.avoid=false;touch();
    setMode("track");S.grid=2.54;
    gridRapide();if(S.grid!==0.5)throw new Error("un autre pas revient à 0,5");
    gridRapide();if(S.grid!==1)throw new Error("0,5 → 1 attendu");
    gridRapide();if(S.grid!==0.1)throw new Error("1 → 0,1 attendu");
    gridRapide();if(S.grid!==0.5)throw new Error("0,1 → 0,5 attendu");
    startRoute(0,0);
    S.mouse={x:3.4,y:0};updateRoute(3.4,0);
    if(S.route.end.x!==3.5)throw new Error("au pas de 0,5 : "+S.route.end.x);
    gridRapide();
    if(S.route.end.x!==3)throw new Error("le tracé en cours devait suivre le pas de 1 : "+S.route.end.x);
    // la jauge : longueur posée, et la cible du net quand il en a une
    const J=routeJauge(S.route,3,null);
    if(!/^3\.00 mm/.test(J.txt)||J.faute)throw new Error("jauge : "+JSON.stringify(J));
    cancelRoute();
  }finally{S.grid=reg.grid;S.avoid=reg.avoid;S.mouse=reg.mouse;setMode("select");}
});
T("V attache le via au curseur, le clic le pose au bout du segment",()=>{
  const reg={avoid:S.avoid,grid:S.grid,mouse:S.mouse};
  try{
    S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.origin={x:0,y:0};S.avoid=true;S.grid=0.5;touch();
    S.tracks.push({x1:0,y1:10,x2:2,y2:10,l:0,w:0.3,net:"N"});touch();   // à 10 mm du bord : l'essai vise l'attache au curseur
    setMode("track");S.active=0;
    startRoute(2,10);
    S.mouse={x:6,y:10};updateRoute(6,10);
    const n=S.vias.length;
    key("v");
    if(!S.route.viaNext||S.vias.length!==n)throw new Error("V ne doit encore rien poser");
    draw();
    key("v");
    if(S.route.viaNext)throw new Error("un second V y renonce");
    key("v");
    stepRoute();
    if(S.vias.length!==n+1)throw new Error("le clic devait poser le via");
    const v=S.vias[S.vias.length-1];
    if(v.x!==6||v.y!==10)throw new Error("via hors du bout : "+v.x+";"+v.y);
    if(S.route.layer===0||S.route.viaNext)throw new Error("la couche devait changer");
    commitRoute();
    // du cuivre étranger sur l'autre couche : le curseur n'y est pas repoussé, le
    // via y passerait, et le clic ne pose alors ni le segment ni le via
    S.tracks=[{x1:0,y1:10,x2:2,y2:10,l:0,w:0.3,net:"N"},{x1:0,y1:15,x2:12,y2:15,l:1,w:0.3,net:"M"}];
    S.vias=[];S.rule.route="mark";touch();
    S.active=0;startRoute(2,10);
    S.mouse={x:6,y:15};updateRoute(6,15);
    key("v");
    if(!S.route.viaGene)throw new Error("la gêne du via devait se voir dans l'aperçu : "+JSON.stringify(S.route.end));
    const nb=S.route.done.length;
    stepRoute();
    if(S.vias.length||S.route.done.length!==nb)throw new Error("un via refusé ne pose rien");
    cancelRoute();
  }finally{S.vias=[];S.tracks=[];touch();S.rule.route="shove";S.avoid=reg.avoid;S.grid=reg.grid;S.mouse=reg.mouse;setMode("select");}
});
T("le curseur reste sur la grille : coudes et points repoussés, à tous les pas",()=>{
  const reg={avoid:S.avoid,grid:S.grid};
  const hors=(v,g)=>Math.abs(v/g-Math.round(v/g))*g>1e-6;
  let graine=7;const alea=()=>(graine=(graine*1664525+1013904223)>>>0)/4294967296;
  try{
    for(const g of GRID_STEPS){
      S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.origin={x:0,y:0};S.avoid=false;S.grid=g;touch();
      setMode("track");S.active=0;
      for(let e=0;e<8;e++){
        startRoute(100,100);
        const R=S.route;
        for(let k=0;k<12;k++){
          const L=2+alea()*8;
          updateRoute(R.pt.x+L+alea()*0.6-0.3,R.pt.y+L);stepRoute();
          if(hors(R.pt.x,g)||hors(R.pt.y,g))throw new Error(g+" mm : coude hors grille "+JSON.stringify(R.pt));
        }
        S.route=null;
      }
      // repoussé par un via étranger : un nœud libre, et jamais dans l'isolation
      S.avoid=true;S.rule.route="walk";
      S.vias=[{x:50,y:50,d:0.8,drill:0.4,a:0,b:S.cu-1,net:"B"}];touch();
      for(let i=0;i<16;i++){
        const a=i/16*6.28;
        const p=pushClear({x:50+0.5*Math.cos(a),y:50+0.5*Math.sin(a)},0,"A",0.3);
        if(p.pushed&&(hors(p.x,g)||hors(p.y,g)))throw new Error(g+" mm : point repoussé hors grille "+JSON.stringify(p));
        if(p.pushed&&dist(p.x,p.y,50,50)<0.4+0.15+classOf("A").clr-1e-6)throw new Error(g+" mm : repoussé dans l'isolation");
      }
      S.rule.route="shove";
    }
  }finally{S.vias=[];S.tracks=[];touch();S.rule.route="shove";S.avoid=reg.avoid;S.grid=reg.grid;setMode("select");}
});
T("les larmes : posées, relues, exportées, détourées par le plan, et signalées périmées",()=>{
  S.fps=[];S.vias=[];S.zones=[];S.cuts=[];S.origin={x:0,y:0};clearSel();
  S.vias=[{x:10,y:10,d:0.8,drill:0.4,a:0,b:S.cu-1,net:"N"}];
  S.tracks=[{x1:10,y1:10,x2:20,y2:10,l:0,w:0.25,net:"N"}];touch();
  const zlarmes=()=>S.zones.filter(z=>z.larme);
  larmesPoser();
  if(zlarmes().length!==1)throw new Error("une larme attendue : "+zlarmes().length);
  const z=zlarmes()[0];
  if(z.net!=="N"||z.l!==0||!zoneFichier(z))throw new Error("zone mal faite : "+JSON.stringify(z));
  for(const p of z.pts){
    if(p.x<10-1e-6||p.x>10.4+0.6+1e-3)throw new Error("sommet hors de la portée : "+JSON.stringify(p));
    if(Math.abs(p.y-10)>0.4*Math.sin(Math.PI/3)+1e-3)throw new Error("plus large que le via : "+JSON.stringify(p));
  }
  if(zoneGroups().length)throw new Error("une larme ne compte pas dans les liaisons");
  if(zoneAt(0,10.5,10))throw new Error("une larme n'est pas une zone pour la logique");
  const drc=()=>runDrc().map(e=>e.msg);
  const propre=drc();
  if(propre.some(m=>/larme|zone/i.test(m)))throw new Error("DRC : "+propre.join(" / "));
  // relue d'un fichier
  const doc=JSON.parse(serialize());
  loadDoc(doc,true);
  if(zlarmes().length!==1||!zoneFichier(zlarmes()[0]))throw new Error("larme perdue à la relecture");
  // au Gerber et à l'IPC-2581
  const gAvec=gerberCopper(0), date={date:"2026-10-16T00:00:00Z"}, iAvec=ipc2581Document(date).xml;
  larmesRetirer();
  if(zlarmes().length)throw new Error("Retirer devait les enlever");
  if(gerberCopper(0)===gAvec)throw new Error("la larme devait être au Gerber");
  if(ipc2581Document(date).xml===iAvec)throw new Error("la larme devait être à l'IPC-2581");
  undo();
  if(zlarmes().length!==1)throw new Error("Ctrl+Z devait la remettre");
  // un plan d'un autre net se détoure autour d'elle
  const plan={id:S.nextId++,l:0,net:"GND",pts:[{x:0,y:0},{x:40,y:0},{x:40,y:40},{x:0,y:40}]};
  S.zones.unshift(plan);touch();
  if(!zoneDessus(plan))throw new Error("le plan devait se détourer autour de la larme");
  S.zones=S.zones.filter(o=>o!==plan);touch();
  // un plan au cuivre figé ne se détoure pas : pas de larme dedans
  const fige={id:S.nextId++,l:0,net:"GND",pts:plan.pts,fichier:true,trous:[],sig:zoneSig(plan.pts)};
  S.zones.push(fige);touch();
  if(larmesCalc().length)throw new Error("un plan figé d'un autre net interdit la larme");
  S.zones=S.zones.filter(o=>o!==fige);touch();
  // le cuivre bouge : le DRC le dit, et le geste répare
  S.tracks[0].y2=14;touch();
  if(!drc().some(m=>/Larmes à refaire/.test(m)))throw new Error("la larme périmée devait se signaler");
  larmesPoser();
  if(drc().some(m=>/Larmes à refaire/.test(m)))throw new Error("refaite, elle ne doit plus se signaler");
  S.tracks[0].y2=10;touch();larmesRetirer();
  // un voisin à l'isolement : la larme s'amincit ou renonce, jamais dans l'isolation
  const clr=classOf("N").clr;
  S.tracks.push({x1:10,y1:10.75,x2:20,y2:10.75,l:0,w:0.25,net:"M"});touch();
  for(const o of larmesCalc())
    for(const p of o.pts)
      if(Math.abs(p.y-10.75)-0.125<clr-0.01)throw new Error("larme dans l'isolation : "+JSON.stringify(p));
  S.tracks.pop();touch();
  // ne se pose pas : via plus étroit que la piste, piste qui s'arrête dans le via, pastille non ronde
  S.tracks=[{x1:10,y1:10,x2:20,y2:10,l:0,w:0.9,net:"N"}];touch();
  if(larmesCalc().length)throw new Error("piste plus large que le via");
  S.tracks=[{x1:10,y1:10,x2:10.45,y2:10,l:0,w:0.25,net:"N"}];touch();
  if(larmesCalc().length)throw new Error("piste trop courte");
  S.tracks=[];S.vias=[];S.zones=[];touch();
});
/* Celles qu'un ancien clic a posées, ou qu'une arrivée sur une pastille hors
   grille impose, ne se voient qu'au contrôle. */
T("le DRC signale le décrochement plus court que la piste",()=>{
  const keep=serialize();
  S.fps=[];S.vias=[];S.zones=[];
  S.tracks=[{l:0,net:"A",w:0.3,x1:0,y1:0,x2:5,y2:0},
            {l:0,net:"A",w:0.3,x1:5,y1:0,x2:5.03,y2:0.03},
            {l:0,net:"A",w:0.3,x1:5.03,y1:0.03,x2:10,y2:0.03}];
  touch();
  if(!runDrc().some(e=>/écharde/.test(e.msg)))
    throw new Error("le décrochement de 0,03 mm devrait être signalé");
  // un bout de piste libre est court par nécessité, pas par accident
  S.tracks=[{l:0,net:"A",w:0.3,x1:0,y1:0,x2:5,y2:0},
            {l:0,net:"A",w:0.3,x1:5,y1:0,x2:5.1,y2:0}];
  touch();
  if(runDrc().some(e=>/écharde/.test(e.msg)))
    throw new Error("un moignon en bout de piste n'est pas une écharde");
  loadDoc(JSON.parse(keep),true);
});
/* La posture ne se mémorise pas : la retenir verrouille le coude en angle droit,
   et le chanfrein ne réapparaît plus. Elle se relève à chaque mouvement de la
   direction déjà prise — la piste continue tout droit, puis tourne. */
T("la posture se recalcule à chaque mouvement",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();
  S.avoid=false;setMode("track");S.active=0;
  startRoute(0,0,true);
  updateRoute(30,0);stepRoute();                  // une horizontale
  updateRoute(36,4);
  let p=S.route.preview;
  if(p.length!==2||Math.abs(p[0].y2)>1e-9)
    throw new Error("la droite devait continuer avant de tourner : "+JSON.stringify(p));
  updateRoute(40,10);stepRoute();                 // puis un 45° plein
  if(S.route.done[S.route.done.length-1].x2!==40)
    throw new Error("le 45° devait être posé : "+JSON.stringify(S.route.done));
  updateRoute(48,14);
  p=S.route.preview;
  if(p.length!==2)throw new Error("le chanfrein devait revenir : "+JSON.stringify(p));
  if(Math.abs(Math.abs(p[0].x2-p[0].x1)-Math.abs(p[0].y2-p[0].y1))>1e-9)
    throw new Error("après un 45°, la diagonale devait passer devant : "+JSON.stringify(p));
  commitRoute();setMode("select");
});
/* Repartir en arrière posait la portion droite par-dessus le cuivre qu'on venait
   de poser : deux segments bout à bout en sens contraire, un recouvrement de
   surface nulle. La diagonale, elle, quitte le point tout de suite. */
T("la portion droite ne double pas le cuivre posé",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();
  S.avoid=false;setMode("track");S.active=0;
  startRoute(0,0,true);
  updateRoute(30,0);stepRoute();
  updateRoute(20,3);
  const p=S.route.preview;
  if(p.length!==2)throw new Error("deux segments attendus : "+JSON.stringify(p));
  if(Math.abs(Math.abs(p[0].x2-p[0].x1)-Math.abs(p[0].y2-p[0].y1))>1e-9)
    throw new Error("la diagonale devait partir la première : "+JSON.stringify(p));
  commitRoute();setMode("select");
});
/* « / » bascule la posture à la main, comme le routeur de KiCad — et la bascule
   ne vaut que pour le coude en cours. */
T("la touche / bascule la posture, rendue au dépôt",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();
  S.avoid=false;setMode("track");S.active=0;
  startRoute(0,0,true);
  fire("pointermove",sc(10,4));                   // la bascule repart du curseur
  const droit=S.route.preview.map(s=>[s.x2,s.y2].join());
  if(Math.abs(S.route.preview[0].y2)>1e-9)
    throw new Error("la portion droite devait partir la première : "+JSON.stringify(S.route.preview));
  key("/");
  const diag=S.route.preview.map(s=>[s.x2,s.y2].join());
  if(droit.join()===diag.join())throw new Error("la posture n'a pas basculé");
  if(Math.abs(S.route.preview[0].x2-4)>1e-9||Math.abs(S.route.preview[0].y2-4)>1e-9)
    throw new Error("la diagonale devait passer devant : "+JSON.stringify(S.route.preview));
  stepRoute();
  if(S.route.flip)throw new Error("la bascule devait être rendue au dépôt");
  commitRoute();setMode("select");
});
T("un via garde la césure au milieu d'une ligne droite",()=>{
  if(S.cu<2)setCuCount(2);
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();
  S.avoid=false;
  setMode("track");S.active=0;
  startRoute(0,0,true);
  updateRoute(0,10);stepRoute();
  routeVia();                             // B : via, et on revient sur la couche 0
  routeToLayer(0);
  updateRoute(0,20);stepRoute();
  commitRoute();
  setMode("select");
  if(S.tracks.length!==2)
    throw new Error("le via devait garder la césure, "+S.tracks.length+" segment(s)");
  S.avoid=true;
  undo();
});
/* Deux segments bout à bout se recouvrent au coude : peints l'un après l'autre,
   ils y déposent deux fois l'encre et la couture se voit. */
T("les segments d'une même piste ne sont peints qu'une fois",()=>{
  S.fps=[];S.tracks=[];S.vias=[];touch();
  const a={l:0,net:"T",w:0.3,x1:0, y1:0,x2:10,y2:0};
  const b={l:0,net:"T",w:0.3,x1:10,y1:0,x2:20,y2:0};
  const e={l:0,net:"T",w:0.5,x1:20,y1:0,x2:30,y2:0};   // autre largeur : son propre lot
  S.tracks.push(a,b,e);touch();
  clearSel();S.sel.tracks.add(a);S.sel.tracks.add(b);
  const cx=ctxStub();
  let n=0;cx.stroke=()=>n++;
  drawTracks(cx,0,1);
  if(n!==3)throw new Error("3 coups de pinceau attendus (halo, 0,3 mm, 0,5 mm), "+n);
  clearSel();
});
/* Le centre d'une pastille de 2 mm est à plus d'un millimètre de son bord :
   mesurer l'accroche depuis le centre ne l'attrapait qu'en visant le milieu.
   Manqué de peu, le point retombait sur le quadrillage — hors de l'axe de la
   pastille, et court d'un rien : la piste n'entrait plus au centre. */
function deuxPastilles(netB){
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();
  setGridStep(0.5);S.scale=20;S.ox=0;S.oy=0;S.origin.x=0;S.origin.y=0;
  const A=mkFp("J8","","",2);A.style="row";A.pitch=2.54;A.x=10;A.y=10;A.nets={1:"T",2:""};
  const B=mkFp("J9","","",2);B.style="row";B.pitch=2.54;B.x=40;B.y=25;B.nets={1:netB,2:""};
  S.fps.push(A,B);touch();
  const a=padsWorld(A).find(p=>p.n===1), b=padsWorld(B).find(p=>p.n===1);
  if(Math.abs(b.x-snapX(b.x))<1e-9)throw new Error("le décor voulait une pastille hors grille");
  return {a,b};
}
T("une pastille attire depuis son cuivre, pas depuis son centre",()=>{
  const {b}=deuxPastilles("T");
  S.active=0;
  const m=magnet(b.x-b.w/2-px(4),b.y+b.h/4,0);   // juste dehors, près du bord
  if(!m||!m.pad)throw new Error("la pastille devait accrocher depuis son bord");
  if(Math.abs(m.x-b.x)>1e-9||Math.abs(m.y-b.y)>1e-9)
    throw new Error("l'accroche devait rendre le centre : "+m.x+","+m.y);
  if(magnet(b.x-b.w/2-px(30),b.y,0))
    throw new Error("loin de la pastille, plus rien ne doit accrocher");
});
T("la piste entre au centre de la pastille d'arrivée",()=>{
  const {a,b}=deuxPastilles("T");
  S.avoid=false;
  setMode("track");S.active=0;
  startRoute(a.x,a.y);
  updateRoute(b.x-b.w/2-px(4),b.y+b.h/4);      // on vise le bord, pas le milieu
  stepRoute();
  if(S.route)commitRoute();
  setMode("select");
  const last=S.tracks[S.tracks.length-1];
  if(!last)throw new Error("aucune piste posée");
  if(Math.abs(last.x2-b.x)>1e-9||Math.abs(last.y2-b.y)>1e-9)
    throw new Error("la piste devait finir au centre : "+last.x2+","+last.y2+
                    " au lieu de "+b.x+","+b.y);
  S.avoid=true;
  undo();
});
T("édition des extrémités de piste",()=>{
  S.tracks=[];S.vias=[];touch();
  const a={l:0,net:"T",w:0.3,x1:10,y1:10,x2:20,y2:10};
  const b={l:0,net:"T",w:0.3,x1:20,y1:10,x2:20,y2:20};
  S.tracks.push(a,b);touch();
  const j=jointAt(20,10,0);
  if(j.ends.length!==2)throw new Error("le coude réunit deux extrémités, "+j.ends.length);
  setMode("select");S.active=0;
  clearSel();S.sel.tracks.add(a);S.sel.tracks.add(b);
  // entre deux bouts fixes, l'équerre n'a que deux places d'aplomb : (20,10),
  // d'où elle part, et (10,20), où l'aimant l'amène
  fire("pointerdown",sc(20,10));
  fire("pointermove",sc(11,19));
  fire("pointerup",sc(11,19));
  if(Math.abs(a.x2-10)>1e-9||Math.abs(a.y2-20)>1e-9||Math.abs(b.x1-10)>1e-9)
    throw new Error("les deux extrémités devaient suivre : "+a.x2+" / "+b.x1);
  if(Math.abs(a.x1-10)>1e-9)throw new Error("l'autre bout ne devait pas bouger");
});
/* Un centre de pastille tombe rarement sur la grille : une rangée au pas de
   2,54 mm pose ses colonnes à 1,27 mm de son axe. Accrocher la suite du tracé
   au seul quadrillage faisait sortir la piste de travers du centre — d'un
   décalage plus large que la piste elle-même. */
function pastilleHorsGrille(){
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();
  const j=mkFp("J9","","",2);
  j.style="row";j.pitch=2.54;j.x=10;j.y=10;j.nets={1:"T"};
  S.fps.push(j);touch();
  setGridStep(0.5);S.scale=20;S.ox=0;S.oy=0;S.origin.x=0;S.origin.y=0;
  const q=padsWorld(j).find(p=>p.n===1);
  if(Math.abs(q.x-snapX(q.x))<1e-9)throw new Error("le décor voulait une pastille hors grille");
  return q;
}
T("la piste sort droit du centre d'une pastille hors grille",()=>{
  const q=pastilleHorsGrille();
  S.avoid=false;
  setMode("track");S.active=0;
  startRoute(q.x,q.y);
  if(Math.abs(S.route.pt.x-q.x)>1e-9)throw new Error("le départ doit être le centre de la pastille");
  updateRoute(q.x+0.1,q.y+8);stepRoute();     // la main vise la colonne de la pastille
  if(S.route)commitRoute();
  setMode("select");
  if(S.tracks.length!==1)throw new Error("un seul segment attendu, "+S.tracks.length);
  const t=S.tracks[0];
  if(Math.abs(t.x1-q.x)>1e-9||Math.abs(t.x2-q.x)>1e-9)
    throw new Error("la piste devait rester sur la colonne de la pastille : "+t.x1+" → "+t.x2);
  S.avoid=true;
});
T("un clic sur une pastille prend le boîtier, même si une piste y aboutit (carte importée)",()=>{
  const q=pastilleHorsGrille();
  const fp=q.fp;
  S.tracks=[{l:0,net:"T",w:0.3,x1:q.x,y1:q.y,x2:q.x+8,y2:q.y}];touch();
  setMode("select");S.active=0;
  const h=hitTest(q.x,q.y);
  if(!h||h.fp!==fp)throw new Error("le clic sur la pastille devait prendre le boîtier : "+JSON.stringify(h&&Object.keys(h)));
  const t=hitTest(q.x+6,q.y);
  if(!t||!t.track)throw new Error("la piste, loin de la pastille, reste attrapable");
});
T("une piste sous un boîtier se prend d'un clic ; hitTous rend ce qui est dessous, dans l'ordre",()=>{
  const saved=serialize();
  try{
    setCuCount(2);S.tracks=[];S.vias=[];S.zones=[];
    const f=S.fps[0], b=bodyOf(f);
    // un point du corps hors de toute pastille, et une piste de l'autre couche qui y passe
    let pt=null;
    for(let u=0.05;u<1&&!pt;u+=0.05)for(let v=0.05;v<1&&!pt;v+=0.05){
      const lx=b.x1+(b.x2-b.x1)*u, ly=b.y1+(b.y2-b.y1)*v, a=(f.rot||0)*Math.PI/180;
      const x=f.x+(f.side?-lx:lx)*Math.cos(a)-ly*Math.sin(a), y=f.y+(f.side?-lx:lx)*Math.sin(a)+ly*Math.cos(a);
      const h=hitTest(x,y);
      if(h&&h.fp===f&&!h.pad&&padsWorld(f).every(q=>padDist(x,y,q)>0.5))pt={x,y};
    }
    if(!pt)throw new Error("l'essai attend un corps de boîtier libre");
    S.active=f.side?S.cu-1:0;
    const t={l:f.side?0:S.cu-1,net:"T",w:0.3,x1:pt.x-0.2,y1:pt.y,x2:pt.x+0.2,y2:pt.y};
    S.tracks=[t];touch();
    const L=[...hitTous(pt.x,pt.y,null)];
    if(!L[0]||L[0].track!==t)throw new Error("la piste d'abord : "+JSON.stringify(L.map(h=>Object.keys(h))));
    if(!L.some(h=>h.fp===f))throw new Error("le boîtier ensuite");
    if(hitTest(pt.x,pt.y).track!==t)throw new Error("hitTest rend le premier");
  }finally{loadDoc(JSON.parse(saved),true);}
});
T("recentrer une piste sur le centre d'une pastille",()=>{
  const q=pastilleHorsGrille();
  const g=snapX(q.x);                         // là où la grille seule posait le bout
  const a={l:0,net:"T",w:0.3,x1:g,y1:q.y,x2:g,y2:q.y+8};
  const b={l:0,net:"T",w:0.3,x1:g,y1:q.y+8,x2:g+10,y2:q.y+8};
  S.tracks=[a,b];touch();
  setMode("select");S.active=0;
  clearSel();S.sel.tracks.add(a);
  fire("pointerdown",sc(a.x1,a.y1));
  fire("pointermove",sc(q.x,q.y));
  fire("pointerup",sc(q.x,q.y));
  if(Math.abs(a.x1-q.x)>1e-9)throw new Error("le bout devait rejoindre le centre : "+a.x1);
  if(Math.abs(a.x2-q.x)>1e-9)throw new Error("le segment devait se redresser : "+a.x2);
  if(Math.abs(b.x1-q.x)>1e-9)throw new Error("le coude devait suivre : "+b.x1);
  if(Math.abs(b.y1-(q.y+8))>1e-9)throw new Error("le voisin devait rester horizontal : "+b.y1);
  if(Math.abs(b.x2-(g+10))>1e-9)throw new Error("l'autre bout du voisin ne devait pas bouger");
  undo();
});
/* Décor de la prise à la piste entière : une piste en L sur la couche du
   dessus, avec un embranchement, qui plonge par un via vers un segment de la
   couche 1 ; à côté, un morceau d'un autre net qui ne doit jamais suivre. */
function pisteDeuxCouches(){
  setCuCount(4);
  S.fps=[];S.tracks=[];S.vias=[];touch();
  const a ={l:0,net:"T",w:0.3,x1: 0,y1:0, x2:10,y2: 0};
  const b ={l:0,net:"T",w:0.3,x1:10,y1:0, x2:20,y2: 0};
  const c ={l:0,net:"T",w:0.3,x1:20,y1:0, x2:20,y2:10};   // vers le via
  const br={l:0,net:"T",w:0.3,x1:20,y1:0, x2:30,y2: 0};   // embranchement
  const d ={l:1,net:"T",w:0.3,x1:20,y1:10,x2:30,y2:10};   // de l'autre côté du via
  const o ={l:0,net:"U",w:0.3,x1: 0,y1:5, x2:10,y2: 5};   // net voisin
  S.tracks.push(a,b,c,br,d,o);
  const v={x:20,y:10,d:0.6,h:0.3,a:0,b:3,net:"T"};
  S.vias.push(v);touch();
  setMode("select");S.active=0;clearSel();
  return {a,b,c,br,d,o,v};
}
T("Maj+clic prend la piste entière sur sa couche",()=>{
  const {a,b,c,br,d,o}=pisteDeuxCouches();
  fire("pointerdown",Object.assign(sc(15,0),{shiftKey:true}));
  fire("pointerup",Object.assign(sc(15,0),{shiftKey:true}));
  for(const [nom,t] of [["a",a],["b",b],["c",c],["embranchement",br]])
    if(!S.sel.tracks.has(t))throw new Error(nom+" devait entrer dans la sélection");
  if(S.sel.tracks.has(d))throw new Error("la couche d'en dessous ne se prend qu'au doublé");
  if(S.sel.tracks.has(o))throw new Error("le net voisin n'a rien à faire dans la sélection");
  if(S.sel.vias.size)throw new Error("le via tient la piste à l'autre couche : pas au premier clic");
  if(S.sel.tracks.size!==4)throw new Error("4 segments attendus, "+S.sel.tracks.size);
});
T("le doublé Maj+clic étend la piste à toutes les couches",()=>{
  const {a,b,c,br,d,o,v}=pisteDeuxCouches();
  const clic=()=>{
    fire("pointerdown",Object.assign(sc(15,0),{shiftKey:true}));
    fire("pointerup",Object.assign(sc(15,0),{shiftKey:true}));
  };
  clic();clic();
  for(const [nom,t] of [["a",a],["b",b],["c",c],["embranchement",br],["couche 1",d]])
    if(!S.sel.tracks.has(t))throw new Error(nom+" devait entrer dans la sélection");
  if(S.sel.tracks.has(o))throw new Error("le net voisin n'a rien à faire dans la sélection");
  if(!S.sel.vias.has(v))throw new Error("le via qui relie les deux couches devait suivre");
  if(S.sel.tracks.size!==5)throw new Error("5 segments attendus, "+S.sel.tracks.size);
});
T("Maj+clic remplace la sélection, Ctrl+Maj l'y ajoute",()=>{
  const {a,o}=pisteDeuxCouches();
  S.sel.tracks.add(o);
  fire("pointerdown",Object.assign(sc(15,0),{shiftKey:true}));
  fire("pointerup",Object.assign(sc(15,0),{shiftKey:true}));
  if(S.sel.tracks.has(o))throw new Error("Maj seul repart d'une sélection vide");
  clearSel();S.sel.tracks.add(o);
  fire("pointerdown",Object.assign(sc(15,0),{shiftKey:true,ctrlKey:true}));
  fire("pointerup",Object.assign(sc(15,0),{shiftKey:true,ctrlKey:true}));
  if(!S.sel.tracks.has(o))throw new Error("Ctrl+Maj devait garder ce qui était pris");
  if(!S.sel.tracks.has(a))throw new Error("Ctrl+Maj devait ajouter la piste entière");
});
/* Le cas qui manquait : la piste change de couche, revient, et repart. Le
   parcours doit franchir autant de vias qu'il en rencontre — s'arrêter au
   premier laissait le bout du dessus derrière. */
function pisteAllerRetour(){
  setCuCount(2);
  S.fps=[];S.tracks=[];S.vias=[];touch();
  const A={l:0,net:"T",w:0.3,x1: 5,y1:5,x2:15,y2:5};
  const B={l:1,net:"T",w:0.3,x1:15,y1:5,x2:25,y2:5};
  const C={l:0,net:"T",w:0.3,x1:25,y1:5,x2:35,y2:5};
  const D={l:1,net:"T",w:0.3,x1:35,y1:5,x2:45,y2:5};
  S.tracks.push(A,B,C,D);
  const v1={x:15,y:5,d:0.8,h:0.4,a:0,b:1,net:"T"};
  const v2={x:25,y:5,d:0.8,h:0.4,a:0,b:1,net:"T"};
  const v3={x:35,y:5,d:0.8,h:0.4,a:0,b:1,net:"T"};
  S.vias.push(v1,v2,v3);touch();
  setMode("select");S.active=0;clearSel();
  return {A,B,C,D,v1,v2,v3};
}
T("le doublé franchit tous les vias, pas seulement le premier",()=>{
  const {A,B,C,D}=pisteAllerRetour();
  const r=trackRun(A,true);
  for(const [nom,t] of [["dessus 1",A],["dessous 1",B],["dessus 2",C],["dessous 2",D]])
    if(!r.tracks.has(t))throw new Error(nom+" manque : la piste s'est arrêtée en route");
  if(r.vias.size!==3)throw new Error("les 3 vias de passage devaient suivre, "+r.vias.size);
});
T("le doublé part aussi bien du bout que du milieu de la piste",()=>{
  const {A,C,D}=pisteAllerRetour();
  for(const [nom,dep] of [["du milieu",C],["de la fin",D]]){
    const r=trackRun(dep,true);
    if(r.tracks.size!==4)throw new Error("en partant "+nom+" : 4 segments attendus, "+r.tracks.size);
    if(!r.tracks.has(A))throw new Error("en partant "+nom+" : le tout premier bout manque");
  }
});
/* Un bout posé dans le cuivre du via sans tomber pile sur son axe y est relié
   pour de bon — la connectivité le dit, la sélection doit le dire aussi. */
T("un via franchit même si les bouts ne tombent pas sur son axe",()=>{
  const {A,B,C,v2}=pisteAllerRetour();
  v2.x=25.2;v2.y=5.15;touch();                 // via décalé, mais toujours dessus
  const r=trackRun(A,true);
  if(!r.tracks.has(C))throw new Error("le bout d'après le via décalé manque");
  if(!r.vias.has(v2))throw new Error("le via décalé devait entrer dans la sélection");
  if(!r.tracks.has(B))throw new Error("le dessous ne devait pas se perdre au passage");
});
T("un via posé au milieu d'une ligne relie quand même",()=>{
  setCuCount(2);
  S.fps=[];S.tracks=[];S.vias=[];touch();
  const A={l:0,net:"T",w:0.3,x1:0,y1:0,x2:30,y2:0};
  const B={l:1,net:"T",w:0.3,x1:15,y1:0,x2:15,y2:20};
  S.tracks.push(A,B);
  const v={x:15,y:0,d:0.8,h:0.4,a:0,b:1,net:"T"};
  S.vias.push(v);touch();
  setMode("select");S.active=0;clearSel();
  const r=trackRun(A,true);
  if(!r.tracks.has(B))throw new Error("la branche du dessous, prise en cours de ligne, manque");
  if(!r.vias.has(v))throw new Error("le via du milieu devait suivre");
});
T("le franchissement s'arrête au via d'un autre net",()=>{
  const {A,v1}=pisteAllerRetour();
  v1.net="V";touch();
  const r=trackRun(A,true);
  if(r.tracks.size!==1)throw new Error("un via nommé autrement n'est pas de la piste, "+r.tracks.size);
  if(r.vias.size)throw new Error("et il n'entre pas dans la sélection");
});
T("trackRun ne franchit pas un via qui change de net",()=>{
  const {c,d,v}=pisteDeuxCouches();
  d.net="V";v.net="V";touch();
  const r=trackRun(c,true);
  if(r.tracks.has(d))throw new Error("un net différent arrête la piste, via ou non");
  if(r.tracks.size!==4)throw new Error("4 segments attendus, "+r.tracks.size);
});
T("glisser un segment : la piste reste d'un seul tenant",()=>{
  S.tracks=[];S.vias=[];touch();
  const a={l:0,net:"T",w:0.3,x1:10,y1:10,x2:20,y2:10};
  const b={l:0,net:"T",w:0.3,x1:20,y1:10,x2:20,y2:20};
  S.tracks.push(a,b);touch();
  setMode("select");S.active=0;
  clearSel();S.sel.tracks.add(a);
  const mid={x:(a.x1+a.x2)/2,y:a.y1};
  fire("pointerdown",sc(mid.x,mid.y));
  fire("pointermove",sc(mid.x,mid.y+4));
  fire("pointerup",sc(mid.x,mid.y+4));
  if(Math.abs(a.y1-14)>0.6||Math.abs(a.y2-14)>0.6)
    throw new Error("le segment tiré devait descendre : "+a.y1+" / "+a.y2);
  if(Math.abs(b.x1-20)>0.6||Math.abs(b.y1-14)>0.6)
    throw new Error("le voisin devait s'étirer jusqu'au segment : "+b.x1+","+b.y1);
  if(Math.abs(b.y2-20)>1e-9)throw new Error("l'autre bout du voisin ne devait pas bouger");
  undo();
});
/* Le décor de la capture : une pastille, un 45°, une longue portion droite
   découpée en trois segments par le routeur, un second 45°. */
function pisteEnZ(){
  S.fps=[];S.tracks=[];S.vias=[];touch();   // le décor est nu : on juge la géométrie
  const d ={l:0,net:"T",w:0.3,x1:0, y1:0, x2:10,y2:10};
  const r1={l:0,net:"T",w:0.3,x1:10,y1:10,x2:20,y2:10};
  const r2={l:0,net:"T",w:0.3,x1:20,y1:10,x2:40,y2:10};
  const r3={l:0,net:"T",w:0.3,x1:40,y1:10,x2:50,y2:10};
  const e ={l:0,net:"T",w:0.3,x1:50,y1:10,x2:60,y2:20};
  S.tracks.push(d,r1,r2,r3,e);touch();
  setMode("select");S.active=0;clearSel();
  return {d,r1,r2,r3,e};
}
T("la portion droite entière se déplace, pas le seul morceau tiré",()=>{
  const {d,r1,r2,r3,e}=pisteEnZ();
  S.sel.tracks.add(r2);
  fire("pointerdown",sc(30,10));
  fire("pointermove",sc(30,14));
  fire("pointerup",sc(30,14));
  for(const [nom,t] of [["r1",r1],["r2",r2],["r3",r3]])
    if(Math.abs(t.y1-14)>0.6||Math.abs(t.y2-14)>0.6)
      throw new Error(nom+" devait suivre la portion : "+t.y1+" / "+t.y2);
  if(S.sel.tracks.size!==3)throw new Error("la portion droite devait être prise entière, "+S.sel.tracks.size);
  if(S.sel.tracks.has(d)||S.sel.tracks.has(e))throw new Error("un coude ne fait pas partie de la portion");
  undo();
});
T("les coudes voisins glissent sans changer d'angle",()=>{
  const {d,r1,r3,e,r2}=pisteEnZ();
  const ang=t=>Math.atan2(t.y2-t.y1,t.x2-t.x1);
  const a0=ang(d), a1=ang(e);
  S.sel.tracks.add(r2);
  fire("pointerdown",sc(30,10));
  fire("pointermove",sc(30,14));
  fire("pointerup",sc(30,14));
  if(Math.abs(ang(d)-a0)>1e-6)throw new Error("le 45° de gauche a bougé : "+(ang(d)*180/Math.PI));
  if(Math.abs(ang(e)-a1)>1e-6)throw new Error("le 45° de droite a bougé : "+(ang(e)*180/Math.PI));
  // le coude glisse le long du voisin jusqu'à retomber sur la piste tirée
  if(Math.abs(d.x2-14)>0.6||Math.abs(d.y2-14)>0.6)
    throw new Error("le coude de gauche devait glisser en 14,14 : "+d.x2+","+d.y2);
  if(Math.abs(e.x1-54)>0.6||Math.abs(e.y1-14)>0.6)
    throw new Error("le coude de droite devait glisser en 54,14 : "+e.x1+","+e.y1);
  if(Math.abs(r1.x1-d.x2)>1e-9||Math.abs(r1.y1-d.y2)>1e-9)
    throw new Error("la piste s'est ouverte à gauche");
  if(Math.abs(r3.x2-e.x1)>1e-9||Math.abs(r3.y2-e.y1)>1e-9)
    throw new Error("la piste s'est ouverte à droite");
  if(Math.abs(d.x1)>1e-9||Math.abs(d.y1)>1e-9)throw new Error("le bout sur la pastille ne devait pas bouger");
  if(Math.abs(e.x2-60)>1e-9||Math.abs(e.y2-20)>1e-9)throw new Error("l'autre bout ne devait pas bouger");
  undo();
});
/* Tirer la portion plus loin que la naissance de son coude faisait repartir le
   45° en arrière : la piste se repliait en crochet au-dessus de son départ.
   Sans mur derrière lui, le coude se retourne — son angle intact. */
T("le coude se retourne au lieu de partir en crochet",()=>{
  S.fps=[];S.tracks=[];S.vias=[];touch();
  const d={l:0,net:"T",w:0.3,x1:0,y1:0,x2:10,y2:10};
  const v={l:0,net:"T",w:0.3,x1:10,y1:10,x2:10,y2:30};
  S.tracks.push(d,v);touch();
  setMode("select");S.active=0;clearSel();S.sel.tracks.add(v);
  fire("pointerdown",sc(10,20));
  fire("pointermove",sc(-4,20));
  fire("pointerup",sc(-4,20));
  if(d.y2<d.y1)throw new Error("la piste repart en crochet au-dessus de son départ : "+d.y2);
  if(Math.abs(Math.abs(d.x2-d.x1)-Math.abs(d.y2-d.y1))>1e-9)
    throw new Error("le 45° devait rester un 45° : "+d.x2+","+d.y2);
  if(Math.abs(d.x2+4)>0.6||Math.abs(d.y2-4)>0.6)
    throw new Error("le coude devait passer de l'autre côté : "+d.x2+","+d.y2);
  if(Math.abs(v.x1-d.x2)>1e-9||Math.abs(v.y1-d.y2)>1e-9)throw new Error("la piste s'est ouverte");
  if(Math.abs(d.x1)>1e-9||Math.abs(d.y1)>1e-9)throw new Error("le départ ne devait pas bouger");
  undo();
});
T("déplacer un via : le coude glisse, la piste garde ses 45°",()=>{
  const {reg,v}=viaSuivi();
  fire("pointerdown",sc(14,4));
  fire("pointermove",sc(14,6));
  fire("pointermove",sc(14,8));
  fire("pointerup",sc(14,8));
  try{
    if(Math.abs(v.x-14)>1e-6||Math.abs(v.y-8)>1e-6)throw new Error("le via devait aller en 14,8 : "+v.x+","+v.y);
    tout45();
    const n=chemin("S",{x:0,y:0},{x:14,y:8});
    if(n!==2)throw new Error("deux segments attendus (droit puis 45°), "+n);
    if(!S.tracks.some(t=>t.y1===0&&t.y2===0&&Math.max(t.x1,t.x2)===6))
      throw new Error("le coude devait glisser sur l'horizontale jusqu'en 6,0");
  }finally{undo();suiviFin(reg);}
});
T("déplacer un via en arrière : pas de crochet, une diagonale franche",()=>{
  const {reg,v}=viaSuivi();
  fire("pointerdown",sc(14,4));
  for(let i=1;i<=8;i++)fire("pointermove",sc(14-i,4-i*1.25));
  fire("pointerup",sc(6,-6));
  try{
    if(Math.abs(v.x-6)>1e-6||Math.abs(v.y+6)>1e-6)throw new Error("le via devait aller en 6,-6 : "+v.x+","+v.y);
    tout45();
    const n=chemin("S",{x:0,y:0},{x:6,y:-6});
    if(n!==1)throw new Error("une seule diagonale attendue, "+n+" segment(s)");
  }finally{undo();suiviFin(reg);}
});
T("déplacer un via puis le ramener : la piste revient intacte",()=>{
  const {reg,v,h,d}=viaSuivi();
  fire("pointerdown",sc(14,4));
  fire("pointermove",sc(20,10));
  fire("pointermove",sc(14,4));
  fire("pointerup",sc(14,4));
  try{
    if(S.tracks.length!==2)throw new Error("2 segments attendus, "+S.tracks.length);
    if(h.x2!==10||h.y2!==0||d.x2!==14||d.y2!==4)throw new Error("la piste devait retrouver sa forme");
  }finally{undo();suiviFin(reg);}
});
T("déplacer un boîtier : ses pistes le suivent, à 45°",()=>{
  const reg=suiviDecor();
  const f=mkFp("C1","100n","0603",2);f.x=20;f.y=20;S.fps.push(f);touch();
  const q=padsWorld(f);
  const p1=q[0], p2=q[1];
  const v1={x:p1.x-10,y:p1.y,d:0.8,drill:0.4,a:0,b:S.cu-1,net:"A"};
  const v2={x:p2.x+10,y:p2.y,d:0.8,drill:0.4,a:0,b:S.cu-1,net:"B"};
  const a={l:0,net:"A",w:0.3,x1:v1.x,y1:v1.y,x2:p1.x,y2:p1.y};
  const b={l:0,net:"B",w:0.3,x1:p2.x,y1:p2.y,x2:v2.x,y2:v2.y};
  S.vias.push(v1,v2);S.tracks.push(a,b);touch();
  S.sel.fps.add(f.id);
  fire("pointerdown",sc(f.x,f.y));
  fire("pointermove",sc(f.x,f.y+1));
  fire("pointermove",sc(f.x,f.y+2));
  fire("pointerup",sc(f.x,f.y+2));
  try{
    if(f.y<=20)throw new Error("le boîtier devait descendre : "+f.y);
    const r=padsWorld(f);
    tout45();
    chemin("A",{x:v1.x,y:v1.y},{x:r[0].x,y:r[0].y});
    chemin("B",{x:r[1].x,y:r[1].y},{x:v2.x,y:v2.y});
  }finally{undo();suiviFin(reg);}
});

if(require.main===module)require("./commun.js").fin();
