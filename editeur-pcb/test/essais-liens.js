/* =============================================================================
   editeur-pcb/test/essais-liens.js
   Banc d'essai de l'éditeur PCB — les liens du cuivre (25-liens.js) : pistes
   qui suivent boîtiers et vias, groupes, miroir, glissement.
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-liens.js
   (ou node editeur-pcb/test/harness.js liens).
   ============================================================================= */
"use strict";
const {fs,fire,key,sc,NET,T,suiviDecor,suiviFin,tout45,chemin,viaSuivi,boitierSurPiste,boitierFin,glisseSur}=require("./commun.js");

/* ==========================================================================
   Les liens du cuivre (`25-liens.js`)
   --------------------------------------------------------------------------
   Le cas de référence : une puce X, sa capa de découplage C et l'alimentation.
   L'alimentation arrive sur C.1 et repart de C.1 vers la broche VDD de X ;
   C.2 descend à la masse par un via. Chaque piste part du CENTRE d'une
   pastille et arrive au centre de la suivante : quoi qu'on fasse de C, elles
   doivent y rester.
   ========================================================================== */
function decouplage(){
  const reg=suiviDecor();
  const X=mkFp("U1","X","SOIC-8",8);X.x=10;X.y=20;
  const C=mkFp("C1","100n","0603",2);C.x=20;C.y=20;
  S.fps.push(X,C);touch();
  const pad=(f,n)=>padsWorld(f).find(q=>String(q.n)===String(n));
  const vdd=pad(X,8), c1=pad(C,1), c2=pad(C,2);
  const alim={x:30,y:12,d:0.8,drill:0.4,a:0,b:S.cu-1,net:"+3V3"};
  const gnd={x:c2.x+4,y:c2.y+6,d:0.8,drill:0.4,a:0,b:S.cu-1,net:"GND"};
  S.vias.push(alim,gnd);
  const tX={l:0,net:"+3V3",w:0.3,x1:vdd.x,y1:vdd.y,x2:c1.x,y2:c1.y};
  const tA={l:0,net:"+3V3",w:0.3,x1:c1.x,y1:c1.y,x2:alim.x,y2:alim.y};
  const tG={l:0,net:"GND",w:0.3,x1:c2.x,y1:c2.y,x2:gnd.x,y2:gnd.y};
  S.tracks.push(tX,tA,tG);touch();
  return {reg,X,C,pad,alim,gnd,vdd,tX,tA,tG};
}
/* `chemin` suit le premier segment venu : sur C.1, où deux pistes se
   rejoignent, il peut repartir vers la puce. Ici on cherche en largeur, de
   bout de segment en bout de segment, sans s'arrêter aux pastilles. */
function relie(net,a,b){
  const k=p=>Math.round(p.x*1e4)+"|"+Math.round(p.y*1e4);
  const L=S.tracks.filter(t=>t.net===net), vus=new Set([k(a)]), file=[a];
  while(file.length){
    const p=file.shift();
    if(k(p)===k(b))return;
    for(const t of L)
      for(const [u,v] of [[{x:t.x1,y:t.y1},{x:t.x2,y:t.y2}],[{x:t.x2,y:t.y2},{x:t.x1,y:t.y1}]])
        if(k(u)===k(p)&&!vus.has(k(v))){vus.add(k(v));file.push(v);}
  }
  throw new Error(net+" : "+a.x+","+a.y+" n'est plus relié à "+b.x+","+b.y);
}
/* Les trois liaisons du décor, de bout en bout, d'un centre à l'autre. */
function decouplageRelie(D){
  const c1=D.pad(D.C,1), c2=D.pad(D.C,2), vdd=D.pad(D.X,8);
  relie("+3V3",{x:vdd.x,y:vdd.y},{x:c1.x,y:c1.y});
  relie("+3V3",{x:c1.x,y:c1.y},{x:D.alim.x,y:D.alim.y});
  relie("GND",{x:c2.x,y:c2.y},{x:D.gnd.x,y:D.gnd.y});
}
/* Une pastille touche par sa vraie forme : une piste qui s'arrête dans le
   bout d'une pastille allongée, une via posée de biais dans un plot. */
T("connectivité : une piste ou une via dans la pastille, loin du centre, est reliée",()=>{
  const reg=suiviDecor();
  try{
    const D=mkFp("D1","","",2);D.x=10;D.y=10;
    const R=mkFp("R1","","",2);R.x=30;R.y=10;
    S.fps.push(D,R);
    pcbAppliquerDefEmpreinte(D,"ESSAI-LONG",{style:"chip",pins:2,
      pads:[{n:1,x:-3,y:0,w:3,h:1,shape:"rect",drill:0},{n:2,x:2,y:0,w:3,h:3,shape:"rect",drill:0}]});
    D.nets={1:"A",2:"B"};R.nets={1:"A",2:"B"};touch();
    const p=(f,n)=>padsWorld(f).find(q=>String(q.n)===String(n));
    const a=p(D,1), b=p(D,2), r1=p(R,1), r2=p(R,2);
    // 1,2 mm du centre le long de la pastille : dans le cuivre, hors du disque de 0,5 mm
    S.tracks.push({l:0,net:"A",w:0.25,x1:r1.x,y1:r1.y,x2:a.x+1.2,y2:a.y+0.3});
    const v={x:b.x+1,y:b.y+1,d:0.6,drill:0.3,a:0,b:S.cu-1,net:"B"};
    S.vias.push(v);
    S.tracks.push({l:S.cu-1,net:"B",w:0.25,x1:r2.x,y1:r2.y,x2:v.x,y2:v.y});
    R.side=0;touch();
    // R1.2 est en surface : la piste du dessous va donc de sa via à son trou, s'il en a ;
    // sinon le net B reste à relier par une via sous R1.2, posée ici
    if(!(r2.drill>0))S.vias.push({x:r2.x,y:r2.y,d:0.6,drill:0.3,a:0,b:S.cu-1,net:"B"});
    touch();
    const c=conn(true);
    if(c.nets.get("A").miss!==0)throw new Error("la piste qui finit dans le bout de D1.1 doit la relier");
    if(c.nets.get("B").miss!==0)throw new Error("la via posée dans le plot D1.2, hors du centre, doit le relier");
    // et une piste qui s'arrête juste avant le cuivre ne l'est pas
    S.tracks[0].x2=a.x+1.5+0.125+0.05;S.tracks[0].y2=a.y;touch();
    if(conn(true).nets.get("A").miss!==1)throw new Error("à 0,05 mm du bord, rien ne touche");
  }finally{suiviFin(reg);}
});
T("liens : chaque bout de piste nomme sa pastille ou son via",()=>{
  const D=decouplage();
  try{
    linkSync();
    if(!D.alim.id||!D.gnd.id||D.alim.id===D.gnd.id)throw new Error("chaque via doit avoir son identifiant");
    const e=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
    if(!e(D.tX.a1,{f:D.X.id,p:8}))throw new Error("tX.a1 : "+JSON.stringify(D.tX.a1));
    if(!e(D.tX.a2,{f:D.C.id,p:1}))throw new Error("tX.a2 : "+JSON.stringify(D.tX.a2));
    if(!e(D.tA.a2,{v:D.alim.id}))throw new Error("tA.a2 : "+JSON.stringify(D.tA.a2));
    if(!e(D.tG.a1,{f:D.C.id,p:2}))throw new Error("tG.a1 : "+JSON.stringify(D.tG.a1));
    // un coude en l'air n'est tenu par rien
    S.tracks.push({l:0,net:"N",w:0.3,x1:50,y1:50,x2:55,y2:50});touch();linkSync();
    const z=S.tracks[S.tracks.length-1];
    if(z.a1||z.a2)throw new Error("un bout libre ne doit pas avoir de lien");
    S.tracks.pop();touch();
  }finally{suiviFin(D.reg);}
});
T("liens : enregistrés, relus, et un lien faux est reconstruit",()=>{
  const D=decouplage();
  try{
    const d=JSON.parse(serialize());
    const t=d.tracks.find(o=>o.net==="GND");
    if(!t.a1||t.a1.f!==D.C.id)throw new Error("le lien doit être écrit : "+JSON.stringify(t.a1));
    if(!d.vias.every(v=>v.id>=1))throw new Error("les vias doivent être écrits avec leur identifiant");
    // un lien qui ment (pastille 2 au lieu de 1) : la géométrie le corrige
    d.tracks.find(o=>o.a2&&o.a2.f===D.C.id).a2={f:D.C.id,p:2};
    loadDoc(d);
    linkSync();
    const tx=S.tracks.find(o=>o.a1&&o.a1.p===8);
    if(!tx||tx.a2.p!==1)throw new Error("le lien faux devait redevenir C1.1 : "+JSON.stringify(tx&&tx.a2));
    const ids=S.vias.map(v=>v.id);
    if(new Set(ids).size!==ids.length)throw new Error("identifiants de via en double");
  }finally{suiviFin(D.reg);}
});
T("tourner la capa : les pistes restent au centre de ses pastilles",()=>{
  const D=decouplage();
  clearSel();S.sel.fps.add(D.C.id);
  try{
    for(let k=1;k<=4;k++){
      rotateSel();
      if(D.C.rot!==(90*k)%360)throw new Error("rotation : "+D.C.rot);
      tout45();
      decouplageRelie(D);
    }
    // la puce, elle, n'a pas bougé : sa broche garde son bout de piste
    if(!S.tracks.some(t=>(t.x1===D.vdd.x&&t.y1===D.vdd.y)||(t.x2===D.vdd.x&&t.y2===D.vdd.y)))
      throw new Error("le départ sur la puce a bougé");
  }finally{suiviFin(D.reg);}
});
T("tourner la capa : la sélection d'une piste à côté ne part pas avec",()=>{
  const D=decouplage();
  clearSel();S.sel.fps.add(D.C.id);S.sel.tracks.add(D.tA);
  try{
    rotateSel();
    decouplageRelie(D);
    if(!S.sel.tracks.has(D.tA)||!S.sel.fps.has(D.C.id))throw new Error("la sélection devait être rendue");
  }finally{suiviFin(D.reg);}
});
T("tourner puis annuler : tout revient en place",()=>{
  const D=decouplage();
  clearSel();S.sel.fps.add(D.C.id);
  const avant=JSON.stringify(S.tracks.map(t=>[t.x1,t.y1,t.x2,t.y2]));
  try{
    rotateSel();
    undo();
    const apres=JSON.stringify(S.tracks.map(t=>[t.x1,t.y1,t.x2,t.y2]));
    if(apres!==avant)throw new Error("Ctrl+Z devait rendre les pistes");
    if((fpById(D.C.id).rot||0)!==0)throw new Error("Ctrl+Z devait rendre la rotation");
  }finally{suiviFin(D.reg);}
});
T("cotes saisies : X, Y et rotation emmènent les pistes",()=>{
  const D=decouplage();
  try{
    push();
    transformFps([D.C.id],()=>{D.C.x=23;D.C.y=16;});
    tout45();decouplageRelie(D);
    transformFps([D.C.id],()=>{D.C.rot=270;});
    tout45();decouplageRelie(D);
  }finally{undo();suiviFin(D.reg);}
});
T("tourner un boîtier : la piste entre deux de ses broches tourne avec lui",()=>{
  const reg=suiviDecor();
  const U=mkFp("U2","","SOIC-8",8);U.x=40;U.y=40;S.fps.push(U);touch();
  const q=padsWorld(U), p1=q.find(o=>o.n===1), p2=q.find(o=>o.n===2);
  const t={l:0,net:"N",w:0.3,x1:p1.x,y1:p1.y,x2:p2.x,y2:p2.y};
  S.tracks.push(t);touch();
  clearSel();S.sel.fps.add(U.id);
  try{
    rotateSel();
    const r=padsWorld(U), r1=r.find(o=>o.n===1), r2=r.find(o=>o.n===2);
    relie("N",{x:r1.x,y:r1.y},{x:r2.x,y:r2.y});
  }finally{undo();suiviFin(reg);}
});
T("un bout volontairement décalé garde son décalage, qui tourne avec la pastille",()=>{
  const reg=suiviDecor();
  const R=mkFp("R1","","",2);R.style="row";R.pitch=2.54;R.x=60;R.y=60;S.fps.push(R);touch();
  const p=padsWorld(R)[0];
  const t={l:0,net:"N",w:0.3,x1:p.x+0.3,y1:p.y,x2:p.x+0.3,y2:p.y-8};
  S.tracks.push(t);touch();
  const inv=fpXformInv(R), L0=inv(t.x1,t.y1);
  clearSel();S.sel.fps.add(R.id);
  try{
    rotateSel();
    const bout=S.tracks.filter(o=>o.net==="N").flatMap(o=>[[o.x1,o.y1],[o.x2,o.y2]])
      .map(([x,y])=>fpXformInv(R)(x,y))
      .find(L=>Math.abs(L.x-L0.x)<2e-3&&Math.abs(L.y-L0.y)<2e-3);
    if(!bout)throw new Error("le bout décalé devait garder sa place dans le repère du boîtier");
  }finally{undo();suiviFin(reg);}
});
T("retourner une capa CMS : rien n'est refait d'office, les liaisons sont marquées",()=>{
  const D=decouplage();
  const bas=S.cu-1;
  try{
    push();
    const n=transformFps([D.C.id],()=>{D.C.side=1;});
    if(S.tracks.some(t=>t.l===bas))throw new Error("aucune piste ne doit changer de couche d'office");
    if(n!==3)throw new Error("trois bouts hors de leur pastille : "+n);
    const m=S.aRerouter.filter(g=>/changé de face/.test(g.msg));
    if(m.length!==3)throw new Error("trois liaisons marquées attendues : "+m.length);
    if(runDrc().filter(e=>/changé de face, à re-router/.test(e.msg)).length!==3)
      throw new Error("le DRC devait porter les trois liaisons");
    // un via posé au bout pendant : cette liaison-là est réparée, sa marque tombe
    const b=m[0].bout;
    S.vias.push({x:b.x,y:b.y,d:0.6,drill:0.3,a:0,b:S.cu-1,net:m[0].trk[0].net});touch();
    // deux liaisons arrivent au centre de C.1 : un via là les répare toutes les deux
    const ici=m.filter(g=>g.bout.x===b.x&&g.bout.y===b.y).length;
    if(runDrc().filter(e=>/changé de face/.test(e.msg)).length!==3-ici)
      throw new Error("un via au bout pendant devait lever sa marque");
  }finally{undo();suiviFin(D.reg);}
  if(runDrc().some(e=>/à re-router/.test(e.msg)))throw new Error("annuler devait effacer les marques");
});
/* Un via d'un autre net sur le trajet que prend le suivi. */
function obstacleDecor(avoid){
  const D=decouplage();
  D.reg.route=S.rule.route;
  S.avoid=avoid;S.rule.route="mark";       // le suivi ne contourne pas : seul le relâchement agit
  const ob={x:22.4,y:23.4,d:0.8,drill:0.4,a:0,b:S.cu-1,net:"AUTRE"};
  S.vias.push(ob);touch();
  return Object.assign(D,{ob});
}
function gndContreObstacle(D){
  const clr=classOf("GND").clr;
  let pire=1e9;
  for(const t of S.tracks.filter(t=>t.net==="GND"&&t.l===0)){
    const vx=t.x2-t.x1, vy=t.y2-t.y1, L2=vx*vx+vy*vy;
    const u=L2>0?Math.max(0,Math.min(1,((D.ob.x-t.x1)*vx+(D.ob.y-t.y1)*vy)/L2)):0;
    const d=Math.hypot(t.x1+u*vx-D.ob.x,t.y1+u*vy-D.ob.y)-D.ob.d/2-t.w/2;
    pire=Math.min(pire,d-clr);
  }
  return pire;
}
T("liaison en faute après une rotation : marquée en rouge, jamais refaite d'office",()=>{
  const D=obstacleDecor(true);
  clearSel();S.sel.fps.add(D.C.id);
  try{
    rotateSel();
    const g=S.aRerouter.find(g=>g.trk.some(t=>t.net==="GND"));
    if(!g)throw new Error("la masse en faute devait être marquée");
    if(gndContreObstacle(D)>=0)throw new Error("la liaison ne devait pas être refaite");
    const c2=D.pad(D.C,2);
    relie("GND",{x:c2.x,y:c2.y},{x:D.gnd.x,y:D.gnd.y});
    tout45();
  }finally{undo();suiviFin(D.reg);}
});
T("anti-collision coupée : la liaison en faute est marquée, la marque tombe avec la faute",()=>{
  const D=obstacleDecor(false);
  clearSel();S.sel.fps.add(D.C.id);
  try{
    rotateSel();
    if(gndContreObstacle(D)>=0)throw new Error("le décor devait mettre la masse en faute");
    const g=S.aRerouter.find(g=>g.trk.some(t=>t.net==="GND"));
    if(!g)throw new Error("la liaison en faute devait être marquée");
    if(!runDrc().some(e=>/GND en défaut après le déplacement : à re-router/.test(e.msg)))
      throw new Error("le DRC devait la porter");
    // l'obstacle parti, la liaison n'est plus en faute : le DRC suivant le constate
    S.vias=S.vias.filter(v=>v!==D.ob);touch();
    if(runDrc().some(e=>/à re-router/.test(e.msg)))
      throw new Error("une liaison redevenue saine ne doit plus être marquée");
  }finally{undo();suiviFin(D.reg);}
});
/* Les gestes du déplacement : tourner en glissant, et la conduite des pistes. */
function prise(f){
  const p=[[0,0.3],[-0.3,0.35],[0.3,0.35],[0,0.4],[0,-0.3]].map(([a,b])=>({x:f.x+a,y:f.y+b}))
    .find(p=>{const h=hitTest(p.x,p.y);return h&&h.fp===f;});
  if(!p)throw new Error("aucune prise sur "+f.ref);
  return p;
}
function avecConduite(m,fn){
  const avant=S.moveEtch;
  S.moveEtch=m;
  try{fn();}finally{S.moveEtch=avant;}
}
T("R en plein glissement : la capa tourne, ses pistes suivent, le geste continue",()=>{
  const D=decouplage();
  clearSel();S.sel.fps.add(D.C.id);
  const p=prise(D.C);
  try{
    fire("pointerdown",sc(p.x,p.y));
    fire("pointermove",sc(p.x,p.y+1));
    key("r");
    if(D.C.rot!==90)throw new Error("R devait tourner la capa pendant le geste : "+D.C.rot);
    fire("pointermove",sc(p.x,p.y+3));
    fire("pointerup",sc(p.x,p.y+3));
    if(!(D.C.y>20))throw new Error("la capa devait finir plus bas : "+D.C.y);
    tout45();
    decouplageRelie(D);
    undo();
    if((fpById(D.C.id).rot||0)!==0||fpById(D.C.id).y!==20)throw new Error("un seul Ctrl+Z défait le geste entier");
  }finally{suiviFin(D.reg);}
});
T("Espace en plein glissement : un quart de tour, comme R",()=>{
  const D=decouplage();
  clearSel();S.sel.fps.add(D.C.id);
  const p=prise(D.C);
  try{
    fire("pointerdown",sc(p.x,p.y));
    fire("pointermove",sc(p.x+1,p.y));
    key(" ");key(" ");
    fire("pointerup",sc(p.x+1,p.y));
    if(D.C.rot!==180)throw new Error("deux Espace : un demi-tour, "+D.C.rot);
    decouplageRelie(D);
  }finally{undo();suiviFin(D.reg);}
});
T("conduite « étirer » : le dernier segment s'étire d'un trait jusqu'à la pastille",()=>{
  const D=decouplage();
  clearSel();S.sel.fps.add(D.C.id);
  const p=prise(D.C), n0=S.tracks.length;
  try{
    avecConduite("etirer",()=>{
      glisse(sc(p.x,p.y),sc(p.x,p.y+3));
    });
    if(S.tracks.length!==n0)throw new Error("étirer n'ajoute aucun coude : "+S.tracks.length+" pistes");
    decouplageRelie(D);
  }finally{undo();suiviFin(D.reg);}
});
T("conduite « arracher » : les pistes accrochées partent, le reste ne bouge pas",()=>{
  const D=decouplage();
  const autre={l:0,net:"N",w:0.3,x1:40,y1:40,x2:45,y2:40};
  S.tracks.push(autre);touch();
  clearSel();S.sel.fps.add(D.C.id);
  const p=prise(D.C);
  try{
    avecConduite("arracher",()=>{
      glisse(sc(p.x,p.y),sc(p.x,p.y+3));
    });
    if(S.tracks.some(t=>t.net==="+3V3"||t.net==="GND"))
      throw new Error("les pistes de la capa devaient être retirées");
    if(S.tracks.indexOf(autre)<0)throw new Error("une piste sans rapport ne devait pas partir");
    if(!(D.C.y>20))throw new Error("la capa devait bouger");
    undo();
    if(S.tracks.filter(t=>t.net==="+3V3").length!==2)throw new Error("Ctrl+Z devait rendre les pistes");
  }finally{suiviFin(D.reg);}
});
T("arracher : la piste entre deux broches du boîtier part avec lui, entière",()=>{
  const reg=suiviDecor();
  const U=mkFp("U2","","SOIC-8",8);U.x=40;U.y=40;S.fps.push(U);touch();
  const q=padsWorld(U), p1=q.find(o=>o.n===1), p2=q.find(o=>o.n===2);
  S.tracks.push({l:0,net:"N",w:0.3,x1:p1.x,y1:p1.y,x2:p2.x,y2:p2.y});touch();
  clearSel();S.sel.fps.add(U.id);
  try{
    avecConduite("arracher",()=>{transformFps([U.id],()=>{U.x=45;});});
    const r=padsWorld(U);
    relie("N",{x:r.find(o=>o.n===1).x,y:r.find(o=>o.n===1).y},{x:r.find(o=>o.n===2).x,y:r.find(o=>o.n===2).y});
  }finally{suiviFin(reg);}
});
T("Maj+Espace en plein geste : la conduite change, le geste repart de l'état d'avant",()=>{
  const D=decouplage();
  clearSel();S.sel.fps.add(D.C.id);
  const p=prise(D.C), avant=S.moveEtch;
  try{
    S.moveEtch="glisser";
    fire("pointerdown",sc(p.x,p.y));
    fire("pointermove",sc(p.x,p.y+2));
    key("r");
    key(" ",{shiftKey:true});
    if(S.moveEtch!=="etirer")throw new Error("Maj+Espace devait passer à « étirer » : "+S.moveEtch);
    const C=fpById(D.C.id);
    if(C.rot!==90)throw new Error("le quart de tour devait être rejoué : "+C.rot);
    if(!(C.y>20))throw new Error("le décalage devait être rejoué : "+C.y);
    if(!S.sel.fps.has(C.id))throw new Error("la sélection devait être rendue");
    fire("pointermove",sc(p.x,p.y+3));
    fire("pointerup",sc(p.x,p.y+3));
    const pad=(n)=>padsWorld(C).find(q=>String(q.n)===String(n));
    const X=fpById(D.X.id), vdd=padsWorld(X).find(q=>q.n===8);
    relie("+3V3",{x:vdd.x,y:vdd.y},{x:pad(1).x,y:pad(1).y});
    undo();
    if(fpById(D.C.id).rot||fpById(D.C.id).y!==20)throw new Error("un seul Ctrl+Z défait le geste rejoué");
  }finally{S.moveEtch=avant;suiviFin(D.reg);}
});
/* Plusieurs boîtiers : ils tournent ensemble, autour de leur centre commun. */
T("R sur deux boîtiers : le groupe tourne en bloc, la piste entre eux sans se déformer",()=>{
  const reg=suiviDecor();
  const A=mkFp("R1","","0603",2);A.x=10;A.y=10;
  const B=mkFp("R2","","0603",2);B.x=16;B.y=10;
  S.fps.push(A,B);touch();
  const a2=padsWorld(A).find(q=>q.n===2), b1=padsWorld(B).find(q=>q.n===1);
  S.tracks.push({l:0,net:"N",w:0.3,x1:a2.x,y1:a2.y,x2:b1.x,y2:b1.y});touch();
  clearSel();S.sel.fps.add(A.id);S.sel.fps.add(B.id);
  const d0=Math.hypot(B.x-A.x,B.y-A.y);
  try{
    rotateSel();
    if(A.rot!==90||B.rot!==90)throw new Error("chacun prend le quart de tour : "+A.rot+","+B.rot);
    if(Math.abs(A.x-B.x)>1e-6)throw new Error("côte à côte en x, ils doivent finir l'un sous l'autre : "+A.x+","+B.x);
    if(Math.abs(Math.hypot(B.x-A.x,B.y-A.y)-d0)>1e-6)throw new Error("l'écart entre eux ne change pas");
    const n2=padsWorld(A).find(q=>q.n===2), n1=padsWorld(B).find(q=>q.n===1);
    relie("N",{x:n2.x,y:n2.y},{x:n1.x,y:n1.y});
    tout45();
    if(S.tracks.filter(t=>t.net==="N").length!==1)throw new Error("la piste part en bloc, sans coude ajouté");
    rotateSel();rotateSel();rotateSel();
    if(Math.abs(A.x-10)>1e-6||Math.abs(A.y-10)>1e-6||Math.abs(B.x-16)>1e-6)
      throw new Error("quatre quarts de tour ramènent le groupe en place : "+[A.x,A.y,B.x,B.y]);
  }finally{for(let i=0;i<4;i++)undo();suiviFin(reg);}
});
T("R en glissant deux boîtiers : le groupe tourne en bloc, Maj+Espace le rejoue",()=>{
  const reg=suiviDecor();
  const A=mkFp("R1","","0603",2);A.x=10;A.y=10;
  const B=mkFp("R2","","0603",2);B.x=16;B.y=10;
  S.fps.push(A,B);touch();
  clearSel();S.sel.fps.add(A.id);S.sel.fps.add(B.id);
  const p=prise(A), avant=S.moveEtch;
  try{
    S.moveEtch="glisser";
    fire("pointerdown",sc(p.x,p.y));
    fire("pointermove",sc(p.x,p.y+2));
    key("r");
    key(" ",{shiftKey:true});
    fire("pointerup",sc(p.x,p.y+2));
    const a=fpById(A.id), b=fpById(B.id);
    if(a.rot!==90||b.rot!==90)throw new Error("quart de tour rejoué pour les deux : "+a.rot+","+b.rot);
    if(Math.abs(a.x-b.x)>1e-6)throw new Error("le groupe devait tourner en bloc : "+a.x+","+b.x);
  }finally{S.moveEtch=avant;undo();suiviFin(reg);}
});
T("Alt en glissant : le via de sortie reste en place, comme les pistes",()=>{
  const D=sortieDecor();
  clearSel();S.sel.fps.add(D.C.id);
  const p=prise(D.C), v0={x:D.vs.x,y:D.vs.y};
  try{
    fire("pointerdown",sc(p.x,p.y));
    fire("pointermove",Object.assign(sc(p.x,p.y+1.5),{altKey:true}));
    fire("pointermove",Object.assign(sc(p.x,p.y+3),{altKey:true}));
    fire("pointerup",Object.assign(sc(p.x,p.y+3),{altKey:true}));
    if(!(D.C.y>20))throw new Error("la capa devait bouger");
    if(D.vs.x!==v0.x||D.vs.y!==v0.y)throw new Error("Alt : le via de sortie ne bouge pas : "+D.vs.x+","+D.vs.y);
    if(D.court.x2!==v0.x||D.court.y2!==v0.y)throw new Error("Alt : sa piste reste accrochée au via");
  }finally{undo();suiviFin(D.reg);}
});
T("via marqué « jamais » : il ne suit pas, même à 1,5 mm",()=>{
  const D=sortieDecor();
  D.vs.lie=0;touch();
  clearSel();S.sel.fps.add(D.C.id);
  const v0={x:D.vs.x,y:D.vs.y};
  try{
    rotateSel();
    if(D.vs.x!==v0.x||D.vs.y!==v0.y)throw new Error("un via libre ne suit aucun boîtier");
    const d=JSON.parse(serialize()).vias.find(v=>v.id===D.vs.id);
    if(d.lie!==0)throw new Error("le marquage doit s'enregistrer : "+JSON.stringify(d));
  }finally{undo();suiviFin(D.reg);}
});
T("via marqué sur la capa : il la suit même à 7 mm, pas s'il n'y est plus relié",()=>{
  const D=decouplage();
  D.gnd.lie=D.C.id;touch();
  clearSel();S.sel.fps.add(D.C.id);
  const L0=fpXformInv(D.C)(D.gnd.x,D.gnd.y);
  try{
    rotateSel();
    const L=fpXformInv(D.C)(D.gnd.x,D.gnd.y);
    if(Math.abs(L.x-L0.x)>2e-3||Math.abs(L.y-L0.y)>2e-3)throw new Error("le via marqué devait tourner avec la capa");
    undo();
    // la piste coupée : le marquage ne tient plus, le via reste
    S.tracks=S.tracks.filter(t=>t.net!=="GND");touch();
    const g=S.vias.find(v=>v.net==="GND"), g0={x:g.x,y:g.y};
    clearSel();S.sel.fps.add(D.C.id);
    rotateSel();
    if(g.x!==g0.x||g.y!==g0.y)throw new Error("un via qui n'est plus relié à la capa ne la suit pas");
  }finally{undo();suiviFin(D.reg);}
});
T("accrochage décalé : la piste s'arrête dans la pastille, sans le coude final",()=>{
  const smart=S.rule.smartPads;
  S.fps=[];S.tracks=[];touch();
  const f=mkFp("R1","1k","0805",2);f.x=20;f.y=20;f.nets={1:"N",2:"M"};S.fps.push(f);touch();
  const q=padsWorld(f)[0], o=0.1, w=0.1;
  // à l'horizontale à o au-dessus de l'axe, puis 45° jusqu'au centre
  const segs=[{l:0,w,x1:q.x-10,y1:q.y+o,x2:q.x-o,y2:q.y+o},{l:0,w,x1:q.x-o,y1:q.y+o,x2:q.x,y2:q.y}];
  try{
    S.rule.smartPads=true;
    const r=smartPadsTrim(segs,"N",w);
    if(r.length!==1)throw new Error("le coude final devait tomber : "+JSON.stringify(r));
    const e=r[0];
    if(!padHolds(f,q,0,e.x2,e.y2))throw new Error("le bout doit rester dans la pastille");
    if(e.x2>=q.x-o-1e-6)throw new Error("la piste devait s'arrêter avant, au bord de la pastille : "+e.x2);
    if(e.y2!==r3(q.y+o))throw new Error("la direction doit rester droite");
    // une entrée droite vers le centre ne change pas
    const droit=[{l:0,w,x1:q.x-10,y1:q.y,x2:q.x-3,y2:q.y},{l:0,w,x1:q.x-3,y1:q.y,x2:q.x,y2:q.y}];
    if(smartPadsTrim(droit,"N",w).length!==2)throw new Error("une entrée droite garde ses segments");
    S.rule.smartPads=false;
    if(smartPadsTrim(segs,"N",w)!==segs)throw new Error("option coupée : rien ne change");
  }finally{S.rule.smartPads=smart;S.fps=[];touch();}
});
T("contrôle : un bout de piste arrêté hors du centre de sa pastille est signalé (info)",()=>{
  const reg=suiviDecor(), smart=S.rule.smartPads;
  S.rule.smartPads=false;       // accrochage décalé actif, entrer hors du centre est la règle : rien à dire
  const R=mkFp("R1","","",2);R.style="row";R.pitch=2.54;R.x=60;R.y=60;S.fps.push(R);touch();
  const p=padsWorld(R)[0];
  S.tracks.push({l:0,net:"N",w:0.3,x1:p.x+0.3,y1:p.y,x2:p.x+0.3,y2:p.y-8});
  // et un coude dans la pastille, qui continue jusqu'au centre : pas une entrée
  const q=padsWorld(R)[1];
  S.tracks.push({l:0,net:"M",w:0.3,x1:q.x,y1:q.y,x2:q.x+0.3,y2:q.y-0.3},
                {l:0,net:"M",w:0.3,x1:q.x+0.3,y1:q.y-0.3,x2:q.x+0.3,y2:q.y-8});
  touch();
  try{
    const e=runDrc().filter(x=>/de son centre/.test(x.msg));
    if(e.length!==1||!e[0].info||!/R1\.1 à 0\.30 mm/.test(e[0].msg))
      throw new Error("une seule info attendue, sur R1.1 : "+JSON.stringify(e.map(x=>x.msg)));
    S.rule.smartPads=true;
    if(runDrc().some(x=>/de son centre/.test(x.msg)))throw new Error("accrochage décalé : la remarque se tait");
  }finally{S.rule.smartPads=smart;S.tracks=[];S.fps=[];touch();suiviFin(reg);}
});
/* Empreinte refaite (ECO, LIB, boîtier changé) : les pistes retrouvent la
   pastille de même numéro. */
T("ECO : la capa passe de 0603 en 0805, ses pistes suivent leurs pastilles",()=>{
  const D=decouplage();
  // anti-collision active : la piste qui suit contourne la pastille voisine, plus large
  D.reg.route=S.rule.route;S.avoid=true;S.rule.route="walk";
  const c1=D.pad(D.C,1);
  try{
    const r=pcbAppliquerEco([{type:"BOITIER",active:true,ref:"C1",newPkg:"0805",newPins:2}]);
    if(D.C.pkg!=="0805")throw new Error("le boîtier devait changer : "+D.C.pkg+" "+JSON.stringify(r));
    const n1=D.pad(D.C,1);
    if(n1.x===c1.x&&n1.y===c1.y)throw new Error("le décor : les pastilles du 0805 ne sont pas au même endroit");
    tout45();
    decouplageRelie(D);
    if(S.aRerouter.length)throw new Error("rien à marquer : "+S.aRerouter.map(g=>g.msg));
  }finally{undo();suiviFin(D.reg);}
});
T("plans : le cartouche est celui de l'éditeur — société du profil, titre, noms, dates et n° de la carte",()=>{
  const saved=serialize(), avant=profLire(CARTOUCHE_PROFIL);
  try{
    cartoucheSocieteEcrire({societe:"Societe Essai",adresse:"1 rue A;33000 Ville",tel:"0102",web:"www.essai.example"});
    S.dessin={};S.cartoucheInfo={titre:"T-ESSAI",dessine:"XY",dateDessin:"01/02/2026",verifie:"ZW",dateVerif:"03/02/2026",pcbNo:"N-PCB-9"};
    if(dfCfg().cartouche!=="en")throw new Error("avec une société au profil, « mon cartouche » par défaut");
    const doc=dfDocument(), textes=new Set();
    for(const F of doc.feuilles)for(const it of F.items)if(it.t==="t")textes.add(it.s);
    for(const t of ["SOCIETE ESSAI","1 rue A","TEL : 0102","T-ESSAI","XY","01/02/2026","ZW","03/02/2026","N-PCB-9"])
      if(!textes.has(t))throw new Error("« "+t+" » absent des plans");
  }finally{cartoucheSocieteEcrire(avant);loadDoc(JSON.parse(saved),true);}
});
T("cartouche du PCB : page centrée sur la carte, dessinée à l'endroit, gardée à l'enregistrement",()=>{
  const saved=serialize(), flip=S.flip;
  try{
    if(pcbCartouchePage())throw new Error("aucun cartouche par défaut");
    S.cartouche=cartoucheSuivant(cartoucheSuivant(""));
    const P=pcbCartouchePage(), b=S.board;
    if(S.cartouche!=="A3"||P.w!==420||P.h!==297)throw new Error("A3 attendu : "+S.cartouche+" "+JSON.stringify(P));
    if(Math.abs(P.x+P.w/2-(b.x+b.w/2))>1e-9||Math.abs(P.y+P.h/2-(b.y+b.h/2))>1e-9)throw new Error("page non centrée");
    S.cartoucheInfo={titre:"Carte essai",verifie:"CD",pcbNo:"X1PCB-A"};
    S.flip=true;draw();S.flip=false;draw();
    loadDoc(JSON.parse(serialize()),true);
    if(S.cartouche!=="A3")throw new Error("cartouche perdu : "+S.cartouche);
    if(S.cartoucheInfo.pcbNo!=="X1PCB-A"||S.cartoucheInfo.verifie!=="CD")throw new Error("champs perdus : "+JSON.stringify(S.cartoucheInfo));
  }finally{S.flip=flip;loadDoc(JSON.parse(saved),true);}
});
T("dossier de fabrication : une famille décochée n'est pas dans le .zip, et la carte s'en souvient",()=>{
  const saved=serialize();
  try{
    const noms=()=>buildFabFiles().files.map(f=>f.name);
    if(!noms().some(n=>/\.GTO$/.test(n)))throw new Error("sérigraphie attendue par défaut");
    S.fabExclus=["serigraphie","bom"];
    const l=noms();
    if(l.some(n=>/\.(GTO|GBO)$/.test(n)||n==="bom.csv"))throw new Error("famille décochée exportée : "+l);
    if(!l.some(n=>/\.GTL$/.test(n))||!l.includes("LISEZ-MOI.txt"))throw new Error("le reste doit partir : "+l);
    loadDoc(JSON.parse(serialize()),true);
    if(S.fabExclus.join()!=="serigraphie,bom")throw new Error("choix perdu à l'enregistrement : "+S.fabExclus);
  }finally{loadDoc(JSON.parse(saved),true);}
});
T("ECO : un point de test sans boîtier prend l'empreinte de la LIB, une seule pastille",()=>{
  const saved=serialize();
  try{
    FPLIB["TP-SMD-1.0mm"]=normFpDef({name:"TP-SMD-1.0mm",pkg:"TP-SMD-1.0mm",pins:1,style:"chip",
      pads:[{n:1,x:0,y:0,w:1,h:1,shape:"circ",drill:0,rot:0}]});
    S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();
    applyNetlist(NET.replace("=== Composants ===","=== Composants ===\n    TP1     TP                —                 f1")
                    .replace('NET "GND"   ; feuille 1','NET "GND"   ; feuille 1\n    TP1.1'),false);
    const tp=S.fps.find(f=>f.ref==="TP1");
    if(!tp||tp.pkg)throw new Error("TP1 attendu sans boîtier : "+(tp&&tp.pkg));
    const NET2=NET.replace("=== Composants ===","=== Composants ===\n    TP1     TP                TP-SMD-1.0mm      f1")
                  .replace('NET "GND"   ; feuille 1','NET "GND"   ; feuille 1\n    TP1.1');
    const rap=pcbDetecterDisparitesEco(pcbObtenirDonneesSchema(NET2));
    const it=rap.boitiers.find(b=>b.ref==="TP1");
    if(!it)throw new Error("changement de boîtier non proposé : "+rap.items.map(i=>i.type+" "+i.ref));
    pcbAppliquerEco([it]);
    const pads=padsWorld(tp);
    if(pads.length!==1||pads[0].shape!=="circ"||pads[0].w!==1||pads[0].net!=="GND")
      throw new Error("pastilles : "+JSON.stringify(pads.map(q=>[q.n,q.shape,q.w,q.net])));
  }finally{delete FPLIB["TP-SMD-1.0mm"];loadDoc(JSON.parse(saved),true);}
});
/* Le panneau (pcbAppliquerDefEmpreinte) prenait le fichier de la LIB brut : les
   traits de sérigraphie dessinés dans la Gestion LIB n'arrivaient pas, un corps
   saisi à l'envers passait tel quel, et un fichier abîmé laissait l'empreinte à
   moitié refaite (pastilles sans coordonnées). La netliste (fpApplyDef), elle,
   lisait bien : les deux poses doivent donner la même forme. */
T("empreinte de la LIB : le panneau la lit comme la netliste (sérigraphie, corps, fichier abîmé)",()=>{
  const def=()=>({format:"pcbfp-1",name:"ESSAI-L",pkg:"ESSAI-L",pins:2,style:"chip",
    pads:[{n:1,x:-1,y:0,w:1,h:1.2,shape:"rect",drill:0},{n:2,x:1,y:0,w:1,h:1.2,shape:"rect",drill:0}],
    body:{x1:1.5,y1:0.8,x2:-1.5,y2:-0.8},holes:[{x:0,y:2,d:1}],
    lines:[{x1:-1.5,y1:-1,x2:1.5,y2:-1,width:0.15}]});
  const neuf=()=>normDoc({fps:[{ref:"R1",pkg:"0603",pins:2,style:"chip",x:10,y:10,nets:{1:"A",2:"B"}}]}).fps[0];
  const forme=f=>JSON.stringify([f.pads.map(({net,...q})=>q),f.body,f.holes,f.dessins,f.style,f.pins,f.nets]);
  const a=neuf(), b=neuf();
  fpApplyDef(a,def());
  if(!pcbAppliquerDefEmpreinte(b,"ESSAI-L",def()))throw new Error("pose refusée");
  if(!b.dessins||b.dessins.length!==1||b.dessins[0].layer!=="silkT"||b.dessins[0].y1!==-1)
    throw new Error("trait de sérigraphie de la LIB perdu : "+JSON.stringify(b.dessins));
  if(b.body.x1!==-1.5||b.body.y2!==0.8)throw new Error("corps non remis à l'endroit : "+JSON.stringify(b.body));
  if(forme(a)!==forme(b))throw new Error("deux formes pour une même définition :\n"+forme(a)+"\n"+forme(b));
  if(b.pkg!=="ESSAI-L")throw new Error("boîtier non renommé : "+b.pkg);
  /* une définition sans trait ni corps retire ceux de la précédente */
  const sans=def();delete sans.lines;delete sans.body;
  pcbAppliquerDefEmpreinte(b,"ESSAI-L",sans);
  if(b.dessins)throw new Error("traits de l'ancienne forme gardés");
  if(b.body)throw new Error("corps de l'ancienne forme gardé : "+JSON.stringify(b.body));
  /* fichier abîmé : rien d'inexploitable n'entre dans l'empreinte */
  const c=neuf();
  pcbAppliquerDefEmpreinte(c,"ABIME",{pins:1e9,style:"<b>",pitch:"x",span:-1,body:{x1:"a"},
    pads:[{n:"x",x:"abc",y:1e300,w:-5,h:1e9,shape:"<img>",drill:"NaN"},null,
          {n:2,x:0,y:0,w:1,h:1,shape:"poly",pts:[null,{x:"a"}]}]});
  const w=padsWorld(c);
  if(!w.length||w.length>4096||!w.every(q=>[q.x,q.y,q.w,q.h,q.rot].every(Number.isFinite)))
    throw new Error("pastilles inexploitables : "+JSON.stringify(w.map(q=>[q.x,q.y,q.w,q.h])));
  if(!(c.pins>=1&&c.pins<=4096)||c.nets[1]!=="A")throw new Error("brochage : "+c.pins+" "+JSON.stringify(c.nets));
});
T("repères renumérotés au schéma : l'empreinte est renommée, ni recréée ni orpheline",()=>{
  const saved=serialize();
  try{
    S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();
    applyNetlist(NET,false);
    S.fps.forEach((f,i)=>{f.x=5+i*7;f.y=9;});touch();
    const avant=new Map(S.fps.map(f=>[f.ref.replace(/1$/,"100"),f]));
    const NET2=NET.replace(/\b([RCUD])1\b/g,"$1100");
    const rap=pcbDetecterDisparitesEco(pcbObtenirDonneesSchema(NET2));
    if(rap.renommages.length!==4||rap.ajouts.length||rap.suppressions.length)
      throw new Error("ECO : "+rap.renommages.length+" renommé(s), "+rap.ajouts.length+" ajout(s), "+rap.suppressions.length+" absent(s)");
    const res=applyNetlist(NET2,false);
    if(res.added||res.renamed!==4||S.fps.length!==4)throw new Error("import : "+JSON.stringify({a:res.added,r:res.renamed,n:S.fps.length}));
    for(const [ref,f] of avant)
      if(f.ref!==ref||!S.fps.includes(f))throw new Error(ref+" : empreinte remplacée ou mal renommée ("+f.ref+")");
  }finally{loadDoc(JSON.parse(saved),true);}
});
T("empreinte de la LIB aux pastilles renumérotées : chaque piste suit SON numéro",()=>{
  const D=decouplage();
  const c1=D.pad(D.C,1), c2=D.pad(D.C,2);
  try{
    push();
    // la même capa, pastilles inversées : la 1 à droite, la 2 à gauche, plus écartées
    const lx=(c1.x-D.C.x)*1.4, rx=(c2.x-D.C.x)*1.4;
    pcbAppliquerDefEmpreinte(D.C,"0603-INV",{style:"chip",pitch:1,span:1,pins:2,
      pads:[{n:2,x:lx,y:0,w:0.9,h:0.95,shape:"rect",drill:0},
            {n:1,x:rx,y:0,w:0.9,h:0.95,shape:"rect",drill:0}]});
    const n1=D.pad(D.C,1);
    if(Math.abs(n1.x-(D.C.x+rx))>1e-6)throw new Error("le décor : la pastille 1 doit être à droite");
    decouplageRelie(D);
  }finally{undo();suiviFin(D.reg);}
});
T("ECO : une broche qui disparaît laisse sa piste en place, marquée à re-router",()=>{
  const D=decouplage();
  const vdd={x:D.vdd.x,y:D.vdd.y};
  try{
    // la puce passe de SOIC-8 à SOT-23-5 : sa broche 8 (VDD) n'existe plus
    pcbAppliquerEco([{type:"BOITIER",active:true,ref:"U1",newPkg:"SOT-23-5",newPins:5}]);
    if(D.pad(D.X,8))throw new Error("le décor : plus de broche 8");
    if(!S.tracks.some(t=>(t.x1===vdd.x&&t.y1===vdd.y)||(t.x2===vdd.x&&t.y2===vdd.y)))
      throw new Error("la piste de l'ancienne broche 8 ne doit pas bouger");
    const g=S.aRerouter.find(g=>/n'existe plus/.test(g.msg));
    if(!g)throw new Error("elle doit être marquée : "+JSON.stringify(S.aRerouter.map(g=>g.msg)));
    if(!runDrc().some(e=>/n'existe plus, à re-router/.test(e.msg)))throw new Error("et portée au DRC");
  }finally{undo();suiviFin(D.reg);}
});
T("empreinte refaite : la conduite « arracher » ne s'applique pas",()=>{
  const D=decouplage();
  const avant=S.moveEtch;
  try{
    S.moveEtch="arracher";
    pcbAppliquerEco([{type:"BOITIER",active:true,ref:"C1",newPkg:"0805",newPins:2}]);
    if(S.tracks.filter(t=>t.net==="+3V3").length<2)throw new Error("un changement de boîtier n'arrache rien");
    decouplageRelie(D);
    if(S.moveEtch!=="arracher")throw new Error("le réglage de l'utilisateur est rendu");
  }finally{S.moveEtch=avant;undo();suiviFin(D.reg);}
});
/* Les groupes (27-groupes.js) : composants et vias d'une pièce. */
function groupeDecor(){
  const D=decouplage();
  // la capa et son via de masse, à 7 mm : trop loin pour un via de sortie automatique
  clearSel();S.sel.fps.add(D.C.id);S.sel.vias.add(D.gnd);
  key("g",{ctrlKey:true});
  clearSel();
  return D;
}
T("groupes : Ctrl+G groupe la capa et son via, un clic sur la capa prend les deux",()=>{
  const D=groupeDecor();
  try{
    if(S.groupes.length!==1||S.groupes[0].nom!=="G1")throw new Error("un groupe G1 attendu : "+JSON.stringify(S.groupes));
    const p=prise(D.C);
    fire("pointerdown",sc(p.x,p.y));fire("pointerup",sc(p.x,p.y));
    if(!S.sel.vias.has(D.gnd))throw new Error("cliquer la capa doit prendre son via de groupe");
    // Ctrl+clic sur un membre déjà pris : tout le groupe sort
    fire("pointerdown",Object.assign(sc(p.x,p.y),{ctrlKey:true}));
    fire("pointerup",Object.assign(sc(p.x,p.y),{ctrlKey:true}));
    if(S.sel.fps.size||S.sel.vias.size)throw new Error("Ctrl+clic retire le groupe entier");
  }finally{undo();suiviFin(D.reg);}
});
T("groupes : glisser la capa emmène son via à 7 mm, la piste entre eux part en bloc",()=>{
  const D=groupeDecor();
  const g0={x:D.gnd.x,y:D.gnd.y}, tg=JSON.stringify(S.tracks.filter(t=>t.net==="GND").map(t=>[t.x2-t.x1,t.y2-t.y1]));
  try{
    const p=prise(D.C);
    glisse(sc(p.x,p.y),sc(p.x+2,p.y+3));
    const dx=D.C.x-20, dy=D.C.y-20;
    if(!dx&&!dy)throw new Error("la capa devait bouger");
    if(Math.abs(D.gnd.x-g0.x-dx)>1e-6||Math.abs(D.gnd.y-g0.y-dy)>1e-6)
      throw new Error("le via du groupe devait suivre : "+D.gnd.x+","+D.gnd.y);
    if(JSON.stringify(S.tracks.filter(t=>t.net==="GND").map(t=>[t.x2-t.x1,t.y2-t.y1]))!==tg)
      throw new Error("la piste interne au groupe ne devait pas changer de forme");
    decouplageRelie(D);
  }finally{undo();undo();suiviFin(D.reg);}
});
T("groupes : R tourne le via du groupe avec la capa",()=>{
  const D=groupeDecor();
  const L0=fpXformInv(D.C)(D.gnd.x,D.gnd.y);
  try{
    S.sel.fps.add(D.C.id);groupeEtendreSel();
    rotateSel();
    const L=fpXformInv(D.C)(D.gnd.x,D.gnd.y);
    if(Math.abs(L.x-L0.x)>2e-3||Math.abs(L.y-L0.y)>2e-3)throw new Error("le via du groupe tourne avec la capa");
    decouplageRelie(D);
  }finally{undo();undo();suiviFin(D.reg);}
});
T("groupes : deux composants groupés tournent en bloc, la piste qui sort suit",()=>{
  const D=decouplage();
  try{
    clearSel();S.sel.fps.add(D.C.id);S.sel.fps.add(D.X.id);
    key("g",{ctrlKey:true});
    clearSel();S.sel.fps.add(D.C.id);groupeEtendreSel();
    if(!S.sel.fps.has(D.X.id))throw new Error("la puce vient avec la capa");
    // la piste puce → capa est interne au groupe : elle tourne telle quelle
    const L0=Math.hypot(D.tX.x2-D.tX.x1,D.tX.y2-D.tX.y1);
    rotateSel();
    if(S.tracks.indexOf(D.tX)<0||Math.abs(Math.hypot(D.tX.x2-D.tX.x1,D.tX.y2-D.tX.y1)-L0)>2e-3)
      throw new Error("la piste interne part en bloc, sans changer de longueur");
    decouplageRelie(D);
  }finally{undo();undo();suiviFin(D.reg);}
});
T("groupes : enregistrés, relus ; un membre effacé les défait ; Ctrl+Maj+G dissout",()=>{
  const D=groupeDecor();
  try{
    const d=JSON.parse(serialize());
    if(!d.groupes||d.groupes.length!==1||d.groupes[0].fps[0]!==D.C.id||d.groupes[0].vias[0]!==D.gnd.id)
      throw new Error("le groupe doit s'écrire : "+JSON.stringify(d.groupes));
    loadDoc(d,true);
    if(S.groupes.length!==1)throw new Error("le groupe doit se relire");
    // la capa effacée : il ne reste qu'un via, le groupe n'a plus lieu d'être
    S.fps=S.fps.filter(f=>f.ref!=="C1");touch();
    if(JSON.parse(serialize()).groupes.length!==0)throw new Error("un groupe sans composant disparaît");
    undo();
    clearSel();S.sel.fps.add(S.fps.find(f=>f.ref==="C1").id);
    key("g",{ctrlKey:true,shiftKey:true});
    if(S.groupes.length!==0)throw new Error("Ctrl+Maj+G dissout le groupe");
  }finally{suiviFin(D.reg);}
});
/* Retourner un groupe (F) : le miroir du groupe entier autour de l'axe
   vertical de son cadre. Une puce tournée d'un quart de tour, une capa à 30°,
   la piste coudée entre elles, le via de masse du groupe, et une piste qui
   sort vers un via lointain. */
function miroirDecor(){
  const reg=suiviDecor();
  const U=mkFp("U1","","SOIC-8",8);U.x=10;U.y=20;U.rot=90;
  const C=mkFp("C1","100n","0603",2);C.x=18;C.y=24;C.rot=30;
  S.fps.push(U,C);touch();
  const pad=(f,n)=>padsWorld(f).find(q=>String(q.n)===String(n));
  const u8=pad(U,8), u1=pad(U,1), c1=pad(C,1), c2=pad(C,2);
  const gv={x:c2.x+2,y:c2.y+4,d:0.6,drill:0.3,a:0,b:S.cu-1,net:"GND"};
  const loin={x:u1.x-10,y:u1.y,d:0.6,drill:0.3,a:0,b:S.cu-1,net:"S"};
  S.vias.push(gv,loin);
  const m={x:(u8.x+c1.x)/2,y:u8.y};
  S.tracks.push({l:0,net:"N",w:0.3,x1:u8.x,y1:u8.y,x2:m.x,y2:m.y},
                {l:0,net:"N",w:0.3,x1:m.x,y1:m.y,x2:c1.x,y2:c1.y},
                {l:0,net:"GND",w:0.3,x1:c2.x,y1:c2.y,x2:gv.x,y2:gv.y},
                {l:0,net:"S",w:0.3,x1:u1.x,y1:u1.y,x2:loin.x,y2:loin.y});
  touch();
  clearSel();S.sel.fps.add(U.id);S.sel.fps.add(C.id);S.sel.vias.add(gv);
  key("g",{ctrlKey:true});
  clearSel();
  return {reg,U,C,pad,gv,loin};
}
// l'état de chaque boîtier et de ses pastilles, en coordonnées monde
function miroirReleve(fps){
  return fps.map(f=>({id:f.id,ref:f.ref,x:f.x,y:f.y,rot:f.rot||0,side:f.side||0,
    ps:padsWorld(f).map(q=>({n:q.n,x:q.x,y:q.y,c:Math.cos(q.rot),s:Math.sin(q.rot)}))}));
}
function miroirVerifie(R,cx){
  for(const o of R){
    const f=fpById(o.id), r=((-o.rot%360)+360)%360;
    if((f.side||0)===o.side)throw new Error(o.ref+" doit changer de face");
    if(Math.abs(f.x-(2*cx-o.x))>2e-3||Math.abs(f.y-o.y)>2e-3)
      throw new Error(o.ref+" : place hors miroir "+f.x+","+f.y+" (axe x="+cx+")");
    if(Math.abs(f.rot-r)>1e-3)throw new Error(o.ref+" : rotation "+f.rot+" au lieu de "+r);
    const ps=padsWorld(f);
    for(const q0 of o.ps){
      const q=ps.find(p=>p.n===q0.n);
      if(Math.abs(q.x-(2*cx-q0.x))>2e-3||Math.abs(q.y-q0.y)>2e-3)
        throw new Error(o.ref+"."+q0.n+" : pastille hors miroir "+q.x+","+q.y);
      if(Math.abs(Math.cos(q.rot)-q0.c)>1e-9||Math.abs(Math.sin(q.rot)+q0.s)>1e-9)
        throw new Error(o.ref+"."+q0.n+" : l'orientation de la pastille n'est pas le miroir");
    }
  }
}
// les bouts des pistes d'un net, éventuellement passés au miroir ; comparés au micron près
function miroirBouts(net,cx){
  const k=(x,y)=>({x:cx==null?x:2*cx-x,y});
  return S.tracks.filter(t=>t.net===net).flatMap(t=>[k(t.x1,t.y1),k(t.x2,t.y2)]);
}
function memesBouts(a,b){
  const pris=new Set();
  return a.length===b.length&&a.every(p=>{
    const i=b.findIndex((q,j)=>!pris.has(j)&&Math.abs(p.x-q.x)<2e-3&&Math.abs(p.y-q.y)<2e-3);
    pris.add(i);
    return i>=0;
  });
}
T("groupes : F retourne le groupe en miroir de son axe, cuivre interne sur la couche miroir",()=>{
  const D=miroirDecor();
  try{
    S.sel.fps.add(D.U.id);groupeEtendreSel();
    const b=groupeCadre(S.groupes[0]), cx=(b.x1+b.x2)/2;
    const R=miroirReleve([D.U,D.C]), N=miroirBouts("N",cx), G=miroirBouts("GND",cx), N0=miroirBouts("N");
    const g0={x:D.gv.x,y:D.gv.y};
    flipSel();
    miroirVerifie(R,cx);
    if(Math.abs(D.gv.x-(2*cx-g0.x))>2e-3||Math.abs(D.gv.y-g0.y)>2e-3)
      throw new Error("le via du groupe passe au miroir : "+D.gv.x+","+D.gv.y);
    const fond=S.cu-1;
    for(const t of S.tracks.filter(t=>t.net==="N"||t.net==="GND"))
      if(t.l!==fond)throw new Error("la piste interne passe sur la couche miroir : "+t.l);
    if(!memesBouts(miroirBouts("N"),N)||!memesBouts(miroirBouts("GND"),G))
      throw new Error("les pistes internes sont le miroir de celles d'avant");
    // la piste qui sort suit la broche, et reste sur sa couche : jugée, marquée à re-router
    const u1=D.pad(D.U,1);
    relie("S",{x:u1.x,y:u1.y},{x:D.loin.x,y:D.loin.y});
    if(!S.aRerouter.some(g=>/changé de face/.test(g.msg)))
      throw new Error("la piste sortante, restée dessus, est marquée : "+JSON.stringify(S.aRerouter.map(g=>g.msg)));
    // un seul Ctrl+Z défait le geste
    undo();
    const U=fpById(D.U.id), C=fpById(D.C.id);
    if(U.side||U.rot!==90||U.x!==10||C.side||C.rot!==30||C.x!==18)
      throw new Error("Ctrl+Z rend le groupe : "+[U.side,U.rot,U.x,C.side,C.rot,C.x].join(","));
    if(S.tracks.some(t=>t.l!==0))throw new Error("Ctrl+Z rend les pistes à leur couche");
    // deux miroirs : retour au point de départ
    clearSel();S.sel.fps.add(U.id);groupeEtendreSel();
    flipSel();flipSel();
    if(Math.abs(U.x-10)>2e-3||Math.abs(C.x-18)>2e-3||U.side||C.side||U.rot!==90||C.rot!==30)
      throw new Error("deux F rendent le groupe : "+[U.x,C.x,U.side,C.side,U.rot,C.rot].join(","));
    if(S.tracks.some(t=>t.l!==0)||!memesBouts(miroirBouts("N"),N0))
      throw new Error("deux F rendent les pistes");
    undo();
  }finally{undo();undo();suiviFin(D.reg);}
});
/* Composant hors groupe : il se retourne sur place, rotation gardée, comme
   avant les groupes. */
T("F sur un composant seul : retourné sur place, rotation et place inchangées",()=>{
  const reg=suiviDecor();
  const C=mkFp("C1","","0603",2);C.x=20;C.y=20;C.rot=90;S.fps.push(C);touch();
  const p1=padsWorld(C).find(q=>q.n===1);
  clearSel();S.sel.fps.add(C.id);
  try{
    flipSel();
    if(C.side!==1||C.rot!==90||C.x!==20||C.y!==20)
      throw new Error("sur place : "+[C.side,C.rot,C.x,C.y].join(","));
    // dessous, le repère local est en miroir : la pastille 1 passe de l'autre côté du centre
    const q1=padsWorld(C).find(q=>q.n===1);
    if(Math.abs(q1.x-p1.x)>2e-3||Math.abs((q1.y-20)+(p1.y-20))>2e-3)
      throw new Error("pastille 1 : "+q1.x+","+q1.y+" (avant "+p1.x+","+p1.y+")");
  }finally{undo();suiviFin(reg);}
});
T("groupes : F en plein glissement, le miroir du groupe ; Maj+Espace le rejoue, un Ctrl+Z le défait",()=>{
  const D=miroirDecor();
  const avant=S.moveEtch;
  try{
    S.moveEtch="glisser";
    const p=prise(D.C);
    fire("pointerdown",sc(p.x,p.y));
    fire("pointermove",sc(p.x+1,p.y+2));
    if(!S.sel.fps.has(D.U.id))throw new Error("le clic sur la capa prend le groupe");
    const b=groupeCadre(S.groupes[0]), cx=(b.x1+b.x2)/2;
    const R=miroirReleve([D.U,D.C]), N=miroirBouts("N",cx);
    key("f");
    miroirVerifie(R,cx);
    if(!memesBouts(miroirBouts("N"),N))throw new Error("la piste interne part au miroir avec le groupe");
    // une autre conduite : le geste repart de l'état d'avant, décalage et F rejoués
    key(" ",{shiftKey:true});
    miroirVerifie(R,cx);
    fire("pointerup",sc(p.x+1,p.y+2));
    miroirVerifie(R,cx);
    const fond=S.cu-1, gv=S.vias.find(v=>v.net==="GND");
    for(const t of S.tracks.filter(t=>t.net==="N"||t.net==="GND"))
      if(t.l!==fond)throw new Error("la piste interne passe sur la couche miroir : "+t.l);
    const c2=padsWorld(fpById(D.C.id)).find(q=>q.n===2);
    relie("GND",{x:c2.x,y:c2.y},{x:gv.x,y:gv.y});
    undo();
    const U=fpById(D.U.id), C=fpById(D.C.id);
    if(U.side||U.x!==10||U.y!==20||C.side||C.rot!==30)
      throw new Error("un seul Ctrl+Z défait glissement et miroir : "+[U.side,U.x,U.y,C.side,C.rot].join(","));
  }finally{S.moveEtch=avant;undo();suiviFin(D.reg);}
});
/* « étirer » n'étire que ce qui va vers le reste de la carte : la piste tendue
   entre deux membres d'un groupe part en bloc, sinon R ou F la décrochait du via. */
T("étirer : la piste entre deux membres d'un groupe part en bloc, R et F compris",()=>{
  const D=miroirDecor();
  const avant=S.moveEtch;
  const relies=()=>{
    const C=fpById(D.C.id), U=fpById(D.U.id), gv=S.vias.find(v=>v.net==="GND");
    relie("GND",D.pad(C,2),gv);relie("N",D.pad(U,8),D.pad(C,1));
  };
  try{
    S.moveEtch="etirer";
    clearSel();S.sel.fps.add(D.C.id);groupeEtendreSel();
    rotateSel();
    relies();
    flipSel();
    relies();
    if(S.tracks.some(t=>t.net!=="S"&&t.l!==S.cu-1))throw new Error("le cuivre interne passe dessous, même en « étirer »");
  }finally{S.moveEtch=avant;undo();undo();undo();suiviFin(D.reg);}
});
T("groupes : F sur 4 couches, In1 ↔ In2, le via borgne passe de l'autre côté",()=>{
  const cu0=S.cu;
  setCuCount(4);
  const reg=suiviDecor();
  try{
    const A=mkFp("R1","","",2);A.style="row";A.pitch=2.54;A.x=10;A.y=10;
    const B=mkFp("R2","","",2);B.style="row";B.pitch=2.54;B.x=20;B.y=10;B.rot=90;
    S.fps.push(A,B);touch();
    const a2=padsWorld(A).find(q=>q.n===2), b1=padsWorld(B).find(q=>q.n===1), b2=padsWorld(B).find(q=>q.n===2);
    const bv={x:b2.x+3,y:b2.y,d:0.6,drill:0.3,a:0,b:1,net:"M"};
    const ti={l:1,net:"N",w:0.3,x1:a2.x,y1:a2.y,x2:b1.x,y2:b1.y};
    const tb={l:0,net:"M",w:0.3,x1:b2.x,y1:b2.y,x2:bv.x,y2:bv.y};
    S.vias.push(bv);S.tracks.push(ti,tb);touch();
    clearSel();S.sel.fps.add(A.id);S.sel.fps.add(B.id);S.sel.vias.add(bv);
    key("g",{ctrlKey:true});
    flipSel();
    if(ti.l!==2)throw new Error("In1 passe en In2 : "+ti.l);
    if(tb.l!==3)throw new Error("F.Cu passe en B.Cu : "+tb.l);
    if(bv.a!==2||bv.b!==3)throw new Error("le via borgne L1–L2 devient L3–L4 : "+bv.a+"–"+bv.b);
    if(B.rot!==270||!A.side||!B.side)throw new Error("R2 à 90° passe à 270°, dessous : "+B.rot);
    const n2=padsWorld(B).find(q=>q.n===2);
    relie("M",{x:n2.x,y:n2.y},{x:bv.x,y:bv.y});
    if(S.aRerouter.length)throw new Error("rien à re-router : "+S.aRerouter.map(g=>g.msg));
    undo();undo();
  }finally{setCuCount(cu0);suiviFin(reg);}
});
/* Copier-coller un groupe : un nouveau groupe, avec son cuivre interne. Dans
   le décor du découplage, la puce, la capa et le via de masse forment le
   groupe ; la piste vers le via d'alimentation en sort. */
T("groupes : copier-coller donne un nouveau groupe, pistes internes copiées et liées aux copies",()=>{
  const D=decouplage();
  try{
    clearSel();S.sel.fps.add(D.X.id);S.sel.fps.add(D.C.id);S.sel.vias.add(D.gnd);
    key("g",{ctrlKey:true});
    // la sélection ne nomme que les composants : le via et les pistes du groupe viennent d'eux-mêmes
    clearSel();S.sel.fps.add(D.X.id);S.sel.fps.add(D.C.id);
    const nf=S.fps.length, nt=S.tracks.length, nv=S.vias.length;
    if(!copySelPcb())throw new Error("copie refusée");
    S.mouse={x:60,y:60};
    pasteClipPcb();
    if(S.fps.length!==nf+2)throw new Error("deux composants collés : "+(S.fps.length-nf));
    if(S.vias.length!==nv+1)throw new Error("le via du groupe vient, pas celui d'alimentation : "+(S.vias.length-nv));
    if(S.tracks.length!==nt+2)throw new Error("puce → capa et capa → masse viennent, pas la piste qui sort : "+(S.tracks.length-nt));
    const X2=S.fps.find(f=>S.sel.fps.has(f.id)&&f.pins===8), C2=S.fps.find(f=>S.sel.fps.has(f.id)&&f.pins===2);
    const v2=S.vias.find(v=>S.sel.vias.has(v));
    const g=S.groupes.find(g=>g.nom==="G1 (copie)");
    if(S.groupes.length!==2||!g)throw new Error("un nouveau groupe « G1 (copie) » : "+S.groupes.map(g=>g.nom));
    if(g.fps.length!==2||g.fps.indexOf(X2.id)<0||g.fps.indexOf(C2.id)<0||g.vias[0]!==v2.id)
      throw new Error("le nouveau groupe tient les copies : "+JSON.stringify(g));
    if(v2.id===D.gnd.id)throw new Error("le via collé a son propre identifiant");
    // les liens des bouts visent les copies
    const tx=[...S.sel.tracks].find(t=>t.net==="+3V3"), tg=[...S.sel.tracks].find(t=>t.net==="GND");
    const vu=a=>a?(a.v!=null?"v"+a.v:a.f+"."+a.p):"-";
    if(vu(tx.a1)!==X2.id+".8"||vu(tx.a2)!==C2.id+".1")throw new Error("puce → capa : "+vu(tx.a1)+" "+vu(tx.a2));
    if(vu(tg.a1)!==C2.id+".2"||vu(tg.a2)!=="v"+v2.id)throw new Error("capa → masse : "+vu(tg.a1)+" "+vu(tg.a2));
    const p=n=>padsWorld(n[0]).find(q=>q.n===n[1]);
    relie("+3V3",p([X2,8]),p([C2,1]));relie("GND",p([C2,2]),v2);
    // la copie se déplace d'un bloc, comme l'original
    clearSel();S.sel.fps.add(C2.id);groupeEtendreSel();
    if(!S.sel.fps.has(X2.id)||!S.sel.vias.has(v2))throw new Error("un clic sur la copie prend le nouveau groupe");
    // un second collage : « G1 (copie 2) »
    clearSel();S.sel.fps.add(D.X.id);groupeEtendreSel();
    copySelPcb();S.mouse={x:60,y:90};pasteClipPcb();
    if(!S.groupes.some(g=>g.nom==="G1 (copie 2)"))throw new Error("second collage : "+S.groupes.map(g=>g.nom));
    undo();undo();
    if(S.groupes.length!==1||S.fps.length!==nf)throw new Error("Ctrl+Z retire copies et groupes");
    // couper le groupe emporte son cuivre interne, pas la piste qui sort
    clearSel();S.sel.fps.add(D.C.id);groupeEtendreSel();
    cutSelPcb();
    if(S.fps.length!==nf-2||S.tracks.length!==nt-2||S.tracks[0].net!=="+3V3")
      throw new Error("Ctrl+X : "+S.fps.length+" composant(s), "+S.tracks.length+" piste(s)");
    undo();
  }finally{undo();suiviFin(D.reg);}
});
/* Les vias de sortie : le via de masse au pied de la capa part avec elle. */
function sortieDecor(){
  const D=decouplage();
  const c2=D.pad(D.C,2);
  // un via de masse à 1,5 mm de C.2, et de là une piste dessous vers le plan
  const vs={x:c2.x+1.5,y:c2.y,d:0.6,drill:0.3,a:0,b:S.cu-1,net:"GND"};
  const court={l:0,net:"GND",w:0.3,x1:c2.x,y1:c2.y,x2:vs.x,y2:vs.y};
  const dessous={l:S.cu-1,net:"GND",w:0.3,x1:vs.x,y1:vs.y,x2:vs.x+8,y2:vs.y};
  S.vias.push(vs);S.tracks.push(court,dessous);touch();
  return Object.assign(D,{vs,court,dessous});
}
T("via de sortie : glisser la capa l'emmène, sa piste du dessous suit",()=>{
  const D=sortieDecor();
  clearSel();S.sel.fps.add(D.C.id);
  const x0=D.vs.x, y0=D.vs.y, fin={x:D.dessous.x2,y:D.dessous.y2};
  try{
    // la saisie : un point du boîtier que ne recouvre aucune piste
    const prise=[[0,0.3],[-0.3,0.35],[0.3,0.35],[0,0.4],[0,-0.3]].map(([a,b])=>({x:D.C.x+a,y:D.C.y+b}))
      .find(p=>{const h=hitTest(p.x,p.y);return h&&h.fp;});
    if(!prise)throw new Error("aucune prise sur le boîtier");
    glisse(sc(prise.x,prise.y),sc(prise.x,prise.y+3));
    const dy=D.C.y-20;
    if(!(dy>0))throw new Error("la capa devait descendre : "+D.C.y);
    if(Math.abs(D.vs.x-x0)>1e-6||Math.abs(D.vs.y-y0-dy)>1e-6)
      throw new Error("le via de sortie devait suivre la capa : "+D.vs.x+","+D.vs.y);
    const c2=D.pad(D.C,2);
    relie("GND",{x:c2.x,y:c2.y},{x:D.vs.x,y:D.vs.y});
    relie("GND",{x:D.vs.x,y:D.vs.y},fin);
    if(S.sel.vias.has(D.vs))throw new Error("le via ne devait pas rester sélectionné");
    tout45();
  }finally{undo();suiviFin(D.reg);}
});
T("via de sortie : il tourne avec la capa, à sa place dans son repère",()=>{
  const D=sortieDecor();
  clearSel();S.sel.fps.add(D.C.id);
  const L0=fpXformInv(D.C)(D.vs.x,D.vs.y), fin={x:D.dessous.x2,y:D.dessous.y2};
  try{
    rotateSel();
    const L=fpXformInv(D.C)(D.vs.x,D.vs.y);
    if(Math.abs(L.x-L0.x)>2e-3||Math.abs(L.y-L0.y)>2e-3)
      throw new Error("le via devait tourner avec la capa : "+JSON.stringify([L0,L]));
    const c2=D.pad(D.C,2);
    relie("GND",{x:c2.x,y:c2.y},{x:D.vs.x,y:D.vs.y});
    relie("GND",{x:D.vs.x,y:D.vs.y},fin);
    decouplageRelie(D);
  }finally{undo();suiviFin(D.reg);}
});
T("via partagé entre deux boîtiers : il ne suit aucun des deux",()=>{
  const D=sortieDecor();
  const C2=mkFp("C2","100n","0603",2);
  const q=padsWorld(C2)[0];
  C2.x=D.vs.x+1.5-(q.x-C2.x);C2.y=D.vs.y-(q.y-C2.y);S.fps.push(C2);touch();
  const p=D.pad(C2,1);
  S.tracks.push({l:0,net:"GND",w:0.3,x1:D.vs.x,y1:D.vs.y,x2:p.x,y2:p.y});touch();
  clearSel();S.sel.fps.add(D.C.id);
  const x0=D.vs.x, y0=D.vs.y;
  try{
    glisse(sc(D.C.x,D.C.y),sc(D.C.x,D.C.y-3));
    if(D.vs.x!==x0||D.vs.y!==y0)throw new Error("le via partagé a bougé : "+D.vs.x+","+D.vs.y);
  }finally{undo();suiviFin(D.reg);}
});
T("via dans la pastille : il suit son boîtier",()=>{
  const D=decouplage();
  const c1=D.pad(D.C,1);
  const v={x:c1.x,y:c1.y,d:0.4,drill:0.2,a:0,b:S.cu-1,net:"+3V3"};
  S.vias.push(v);touch();
  clearSel();S.sel.fps.add(D.C.id);
  try{
    rotateSel();
    const n=D.pad(D.C,1);
    if(v.x!==n.x||v.y!==n.y)throw new Error("le via devait rester au centre de C.1 : "+v.x+","+v.y);
  }finally{undo();suiviFin(D.reg);}
});
T("via loin de la capa : il reste en place",()=>{
  const D=decouplage();
  clearSel();S.sel.fps.add(D.C.id);
  const g={x:D.gnd.x,y:D.gnd.y};
  try{
    rotateSel();
    if(D.gnd.x!==g.x||D.gnd.y!==g.y)throw new Error("le via à 7 mm ne devait pas bouger");
  }finally{undo();suiviFin(D.reg);}
});
T("Ctrl : le bout se pose hors du centre, dans le cuivre de la pastille",()=>{
  const reg=suiviDecor();
  const R=mkFp("R1","","",2);R.style="row";R.pitch=2.54;R.x=60;R.y=60;S.fps.push(R);touch();
  const p=padsWorld(R)[0];
  setMode("track");S.active=0;
  try{
    // sans Ctrl : au centre, même en visant le bord du cuivre
    S.padOff=false;
    startRoute(p.x+0.4,p.y);
    if(S.route.pt.x!==p.x||S.route.pt.y!==p.y)throw new Error("sans Ctrl, le départ est au centre");
    S.route=null;
    // avec Ctrl : là où l'on vise, sur la grille
    S.padOff=true;
    startRoute(p.x+0.4,p.y);
    const o=S.route.pt;
    if(Math.abs(o.x-p.x)<1e-6&&Math.abs(o.y-p.y)<1e-6)throw new Error("avec Ctrl, le départ devait être décalé");
    if(padDist(o.x,o.y,p)>0)throw new Error("le départ décalé doit rester dans le cuivre");
    S.padOff=false;
    updateRoute(o.x,o.y-8);stepRoute();commitRoute();
    const t=S.tracks.find(t=>Math.abs(t.x1-o.x)<1e-6&&Math.abs(t.y1-o.y)<1e-6);
    if(!t)throw new Error("la piste devait partir du point décalé");
    linkSync();
    if(!t.a1||t.a1.f!==R.id)throw new Error("le bout décalé reste lié à sa pastille : "+JSON.stringify(t.a1));
    // hors du cuivre, Ctrl ne décale rien : l'aimant ramène au centre
    S.padOff=true;
    startRoute(p.x+1.2,p.y+1.2);
    const c=S.route.pt;
    S.route=null;
    if(padDist(p.x+1.2,p.y+1.2,p)<=0)throw new Error("le décor devait viser hors du cuivre");
    if(c.x!==p.x||c.y!==p.y)throw new Error("hors du cuivre, Ctrl ne décale pas : "+c.x+","+c.y);
  }finally{S.padOff=false;S.route=null;setMode("select");suiviFin(reg);}
});
/* Sélection de plusieurs boîtiers : on les saisit par n'importe lequel, y
   compris par son repère (le texte passe devant le boîtier au test d'atteinte)
   ou par une pastille où aboutit une piste sélectionnée. Sinon le groupe se
   défaisait et seul le texte, ou le bout de piste, partait. */
function groupeTroisBoitiers(){
  const reg=suiviDecor();
  const fs=[["R1",10,10],["R2",20,10],["R3",30,10]].map(([r,x,y])=>{
    const f=mkFp(r,"10k","0603",2);f.x=x;f.y=y;S.fps.push(f);return f;});
  touch();
  for(const f of fs)S.sel.fps.add(f.id);
  return {reg,fs};
}
function glisse(a,b){
  fire("pointerdown",a);
  fire("pointermove",Object.assign({},a,{clientX:(a.clientX+b.clientX)/2,clientY:(a.clientY+b.clientY)/2}));
  fire("pointermove",b);
  fire("pointerup",b);
}
T("sélection multiple : saisir le repère d'un boîtier emmène tout le groupe",()=>{
  const {reg,fs}=groupeTroisBoitiers();
  const avant=fs.map(f=>[f.x,f.y]);
  const tp=fpTextPos(fs[1]).ref;
  const h=hitTest(tp.x,tp.y);
  try{
    if(!h||!h.fpText)throw new Error("le décor doit viser le repère, pas "+JSON.stringify(Object.keys(h||{})));
    glisse(sc(tp.x,tp.y),sc(tp.x+4,tp.y+3));
    if(S.sel.fps.size!==3)throw new Error("la sélection devait rester entière : "+S.sel.fps.size);
    fs.forEach((f,i)=>{
      if(Math.abs(f.x-avant[i][0]-4)>1e-6||Math.abs(f.y-avant[i][1]-3)>1e-6)
        throw new Error(f.ref+" devait suivre le groupe : "+f.x+","+f.y);
    });
    if(fs[1].refOffX||fs[1].refOffY)throw new Error("le repère ne devait pas se décaler de son boîtier");
  }finally{undo();suiviFin(reg);}
});
T("boîtier seul sélectionné : son repère se déplace toujours à part",()=>{
  const {reg,fs}=groupeTroisBoitiers();
  clearSel();S.sel.fps.add(fs[1].id);
  const tp=fpTextPos(fs[1]).ref;
  try{
    glisse(sc(tp.x,tp.y),sc(tp.x+2,tp.y+1));
    if(fs[1].x!==20||fs[1].y!==10)throw new Error("le boîtier ne devait pas bouger");
    if(!fs[1].refOffX&&!fs[1].refOffY)throw new Error("le repère devait se décaler");
  }finally{undo();suiviFin(reg);}
});
T("sélection multiple : une piste prise avec les boîtiers ne s'étire pas par son bout",()=>{
  const {reg,fs}=groupeTroisBoitiers();
  const q=padsWorld(fs[0]), r=padsWorld(fs[1]);
  const t={l:0,net:"A",w:0.3,x1:q[1].x,y1:q[1].y,x2:r[0].x,y2:r[0].y};
  S.tracks.push(t);touch();S.sel.tracks.add(t);
  try{
    // la pastille de R1 où la piste aboutit : jadis la poignée du bout de piste
    glisse(sc(q[1].x,q[1].y),sc(q[1].x+3,q[1].y+2));
    const len=Math.hypot(t.x2-t.x1,t.y2-t.y1), len0=Math.hypot(r[0].x-q[1].x,r[0].y-q[1].y);
    if(Math.abs(len-len0)>1e-6)throw new Error("la piste devait partir en bloc, pas s'étirer");
    if(Math.abs(fs[2].x-33)>1e-6)throw new Error("R3 devait suivre le groupe : "+fs[2].x);
  }finally{undo();suiviFin(reg);}
});
T("Ctrl+clic sur un boîtier pris : il sort au relâchement, mais Ctrl+glisser emmène le groupe",()=>{
  const {reg,fs}=groupeTroisBoitiers();
  try{
    const c=Object.assign(sc(fs[2].x,fs[2].y),{ctrlKey:true});
    fire("pointerdown",c);fire("pointerup",c);
    if(S.sel.fps.has(fs[2].id)||S.sel.fps.size!==2)throw new Error("le clic seul devait retirer R3");
    S.sel.fps.add(fs[2].id);
    glisse(Object.assign(sc(fs[2].x,fs[2].y),{ctrlKey:true}),Object.assign(sc(fs[2].x+2,fs[2].y),{ctrlKey:true}));
    if(S.sel.fps.size!==3)throw new Error("après un glissement la sélection reste entière");
    if(Math.abs(fs[0].x-12)>1e-6)throw new Error("R1 devait suivre : "+fs[0].x);
  }finally{undo();suiviFin(reg);}
});
T("mode tactile, bouton « Multi » : chaque toucher ajoute ou retire, comme Ctrl",()=>{
  const {reg,fs}=groupeTroisBoitiers();
  const garde=localStorage.getItem("cao.modeTactile");
  localStorage.setItem("cao.modeTactile","1");
  tactileMultiDefinir(true);
  try{
    clearSel();
    const tch=f=>Object.assign(sc(f.x,f.y),{pointerType:"touch"});
    for(const f of fs){fire("pointerdown",tch(f));fire("pointerup",tch(f));}
    if(S.sel.fps.size!==3)throw new Error("trois touchers devaient prendre trois boîtiers : "+S.sel.fps.size);
    fire("pointerdown",tch(fs[0]));fire("pointerup",tch(fs[0]));
    if(S.sel.fps.has(fs[0].id))throw new Error("toucher un boîtier pris devait le retirer");
    tactileMultiDefinir(false);
    fire("pointerdown",tch(fs[2]));fire("pointerup",tch(fs[2]));
    if(S.sel.fps.size!==2)throw new Error("« Multi » relâché, toucher un boîtier pris ne change rien");
  }finally{
    tactileMultiDefinir(false);
    if(garde===null)localStorage.removeItem("cao.modeTactile");else localStorage.setItem("cao.modeTactile",garde);
    S.fps=[];S.tracks=[];touch();clearSel();suiviFin(reg);
  }
});
T("roulette tactile : boîtier, piste ou carte selon ce qui est sous le stylet",()=>{
  const {reg,fs}=groupeTroisBoitiers();
  const t={l:S.active,net:"SIG",w:0.4,x1:10,y1:20,x2:30,y2:20};
  S.tracks.push(t);touch();
  try{
    clearSel();
    const sur=(x,y)=>{const q=sc(x,y);return pcbRouletteCible(q.clientX,q.clientY);};
    const c=sur(fs[1].x,fs[1].y);
    if(c.ctx!=="comp"||c.titre!=="R2")throw new Error("sur R2 : boîtier attendu, reçu "+c.ctx+" "+c.titre);
    if(!S.sel.fps.has(fs[1].id)||selCount()!==1)throw new Error("le boîtier touché doit être pris, seul");
    const f=sur(20,20);
    if(f.ctx!=="fil"||f.titre!=="SIG")throw new Error("sur la piste : net SIG attendu, reçu "+f.ctx+" "+f.titre);
    if(!S.sel.tracks.has(t)||S.sel.fps.size)throw new Error("la piste touchée doit être prise à la place du boîtier");
    if(typeof f.actions.netEntier!=="function")throw new Error("Net entier doit être proposé sur une piste");
    if(sur(20,60).ctx!=="vide")throw new Error("loin de tout : la carte");
    S.route={};
    try{ if(!sur(20,20).occupe)throw new Error("piste en cours : la roulette doit proposer de la terminer"); }
    finally{ S.route=null; }
    clearSel();
    const q=sc(20,20);
    if(pcbRouletteCible(q.clientX,q.clientY+10,"pen").ctx!=="fil")throw new Error("à 10 px de la piste, le stylet doit la prendre");
    if(!S.sel.tracks.has(t))throw new Error("la piste visée doit être sélectionnée, pour Supprimer");
  }finally{S.fps=[];S.tracks=[];touch();clearSel();suiviFin(reg);}
});
T("déplacer un boîtier : la piste entre deux de ses pastilles part en bloc",()=>{
  const reg=suiviDecor();
  const f=mkFp("C1","100n","0603",2);f.x=20;f.y=20;S.fps.push(f);touch();
  const q=padsWorld(f);
  // un pont par-dessus le boîtier : le centre reste libre pour le saisir
  const t ={l:0,net:"A",w:0.3,x1:q[0].x,y1:q[0].y,x2:q[0].x,y2:q[0].y-3};
  const t2={l:0,net:"A",w:0.3,x1:q[0].x,y1:q[0].y-3,x2:q[1].x,y2:q[1].y-3};
  const t3={l:0,net:"A",w:0.3,x1:q[1].x,y1:q[1].y-3,x2:q[1].x,y2:q[1].y};
  S.tracks.push(t,t2,t3);touch();
  S.sel.fps.add(f.id);
  fire("pointerdown",sc(f.x,f.y));
  fire("pointermove",sc(f.x+3,f.y+2));
  fire("pointerup",sc(f.x+3,f.y+2));
  try{
    const r=padsWorld(f);
    if(S.tracks.length!==3)throw new Error("trois segments attendus, "+S.tracks.length);
    if(r[0].x===q[0].x&&r[0].y===q[0].y)throw new Error("le boîtier devait bouger");
    const ddx=r[0].x-q[0].x, ddy=r[0].y-q[0].y;
    if(Math.abs(t2.y1-(q[0].y-3+ddy))>1e-6||Math.abs(t2.x2-(q[1].x+ddx))>1e-6)
      throw new Error("le pont devait se déplacer en bloc, sans se déformer");
    chemin("A",{x:r[0].x,y:r[0].y},{x:r[1].x,y:r[1].y});
  }finally{undo();suiviFin(reg);}
});
/* Aucun coude direct ne passe : la piste qui suit contourne l'obstacle, comme
   au routage interactif, au lieu de buter ou de passer dessous. */
function isolee(net){
  const clr=classOf(net).clr;
  const d=(px,py,t)=>{
    const dx=t.x2-t.x1, dy=t.y2-t.y1, l2=dx*dx+dy*dy;
    const u=l2<1e-12?0:Math.max(0,Math.min(1,((px-t.x1)*dx+(py-t.y1)*dy)/l2));
    return Math.hypot(px-(t.x1+dx*u),py-(t.y1+dy*u));
  };
  for(const t of S.tracks.filter(t=>t.net===net))
    for(const v of S.vias.filter(v=>v.net!==net))
      if(d(v.x,v.y,t)-v.d/2-t.w/2<clr-1e-6)
        throw new Error("la piste passe sous l'isolation du via "+v.net+" en "+v.x+","+v.y);
}
T("via déplacé : la piste contourne l'obstacle qu'aucun coude direct n'évite",()=>{
  const {reg,v}=viaSuivi();
  S.avoid=true;
  S.vias.push({x:15,y:0,d:0.8,drill:0.4,a:0,b:S.cu-1,net:"X"},
              {x:15,y:4,d:0.8,drill:0.4,a:0,b:S.cu-1,net:"Y"});
  touch();
  fire("pointerdown",sc(14,4));
  for(let i=1;i<=10;i++)fire("pointermove",sc(14+i,4));
  fire("pointerup",sc(24,4));
  try{
    if(Math.abs(v.x-24)>1e-6||Math.abs(v.y-4)>1e-6)
      throw new Error("le geste ne devait pas buter : via en "+v.x+","+v.y);
    tout45();
    chemin("S",{x:0,y:0},{x:24,y:4});
    isolee("S");
  }finally{undo();suiviFin(reg);}
});
T("boîtier déplacé : sa piste contourne l'obstacle au lieu de passer dessous",()=>{
  const reg=suiviDecor();
  S.avoid=true;
  const f=mkFp("C1","100n","0603",2);f.x=20;f.y=20;S.fps.push(f);touch();
  const p1=padsWorld(f)[0];
  const x0=p1.x-10;
  S.vias.push({x:x0,y:p1.y,d:0.8,drill:0.4,a:0,b:S.cu-1,net:"A"},
              {x:x0+3,y:p1.y,d:0.8,drill:0.4,a:0,b:S.cu-1,net:"X"},
              {x:x0+7,y:p1.y+4,d:0.8,drill:0.4,a:0,b:S.cu-1,net:"Y"});
  S.tracks.push({l:0,net:"A",w:0.3,x1:x0,y1:p1.y,x2:p1.x,y2:p1.y});
  touch();
  S.sel.fps.add(f.id);
  const fx=f.x, fy=f.y;
  fire("pointerdown",sc(fx,fy));
  for(let i=1;i<=8;i++)fire("pointermove",sc(fx,fy+i*0.5));
  fire("pointerup",sc(fx,fy+4));
  try{
    const r=padsWorld(f)[0];
    if(Math.abs(r.y-p1.y-4)>1e-6)throw new Error("le boîtier devait descendre de 4 mm : "+(r.y-p1.y));
    tout45();
    chemin("A",{x:x0,y:p1.y},{x:r.x,y:r.y});
    isolee("A");
  }finally{undo();suiviFin(reg);}
});
T("boîtier déplacé sur une piste : ses pastilles la poussent (shove)",()=>{
  const {reg,f}=boitierSurPiste("shove");
  try{
    if(Math.abs(f.y-25)>1e-6)throw new Error("le boîtier devait aller en y=25 : "+f.y);
    tout45();
    chemin("X",{x:10,y:25},{x:30,y:25});
    const d=runDrc().filter(x=>!x.info);
    if(d.length)throw new Error("la poussée a laissé une faute : "+d[0].msg);
    if(!S.tracks.some(t=>t.net==="X"&&(t.y1!==25||t.y2!==25)))
      throw new Error("la piste devait s'écarter des pastilles");
    // retendue : elle fait le tour du boîtier entier, sans serpenter entre ses broches
    const nx=S.tracks.filter(t=>t.net==="X").length;
    if(nx>5)throw new Error("la piste poussée serpente : "+nx+" segments");
    undo();
    const x=S.tracks.filter(t=>t.net==="X");
    if(x.length!==1||x[0].y1!==25||x[0].y2!==25||x[0].x1!==10||x[0].x2!==30)
      throw new Error("Ctrl+Z devait rendre la piste d'origine");
    if(Math.abs(S.fps[0].y-20)>1e-6)throw new Error("Ctrl+Z devait rendre le boîtier");
  }finally{boitierFin(reg);}
});
T("boîtier déplacé en règle « contourner » : le cuivre voisin ne bouge pas",()=>{
  const {reg,t}=boitierSurPiste("walk");
  try{
    if(t.y1!==25||t.y2!==25||S.tracks.filter(x=>x.net==="X").length!==1)
      throw new Error("sans shove, la piste étrangère devait rester où elle était");
  }finally{undo();boitierFin(reg);}
});
T("règle libre : le bout du via s'étire, sans coude ajouté",()=>{
  const {reg,v}=viaSuivi();
  S.rule.corner="free";
  fire("pointerdown",sc(14,4));
  fire("pointermove",sc(14,8));
  fire("pointerup",sc(14,8));
  try{
    if(S.tracks.length!==2)throw new Error("2 segments attendus, "+S.tracks.length);
    chemin("S",{x:0,y:0},{x:14,y:8});
  }finally{undo();suiviFin(reg);}
});
/* Le décor de la capture : une pastille tenue par une horizontale, un 45°, une
   verticale. Tirer la verticale au-delà du 45° doit replier celui-ci et laisser
   l'horizontale tenir le coude — pas dessiner un crochet. */
function pisteEnEquerre(){
  S.fps=[];S.tracks=[];S.vias=[];touch();
  const h={l:0,net:"T",w:0.3,x1:-20,y1:0,x2:0, y2:0};
  const d={l:0,net:"T",w:0.3,x1:0,  y1:0,x2:10,y2:10};
  const v={l:0,net:"T",w:0.3,x1:10, y1:10,x2:10,y2:30};
  S.tracks.push(h,d,v);touch();
  setMode("select");S.active=0;clearSel();S.sel.tracks.add(v);
  return {h,d,v};
}
/* Le coude dépassé se replie — le 45° d'origine disparaît, le mur suivant prend
   le relais. Mais le coude, lui, ne doit pas redevenir franc pour autant : le
   relâchement lui rend un chanfrein borné (`mitreAfterDrag`). Raccourcir une
   piste ne doit pas se payer d'un angle droit à reprendre à la main. */
T("le coude dépassé se replie, mais le 45° est rendu au relâchement",()=>{
  const {h,d,v}=pisteEnEquerre();
  fire("pointerdown",sc(10,20));
  fire("pointermove",sc(-4,20));
  fire("pointerup",sc(-4,20));
  if(S.tracks.indexOf(d)>=0)throw new Error("le 45° replié devait disparaître au dépôt");
  if(S.tracks.length!==3)
    throw new Error("l'horizontale, le chanfrein rendu et la verticale : 3 segments, "+
                    S.tracks.length);
  if(Math.abs(h.y2)>1e-9)throw new Error("l'horizontale devait rester horizontale : "+h.y2);
  if(Math.abs(h.x1+20)>1e-9)throw new Error("l'autre bout ne devait pas bouger");
  if(Math.abs(v.x1+4)>0.6)throw new Error("la verticale devait tenir le coude : "+v.x1);
  // la piste reste d'un seul tenant, et sans angle droit d'axe
  const bouts=new Map();
  for(const t of S.tracks)
    for(const k of [t.x1+"|"+t.y1,t.x2+"|"+t.y2])bouts.set(k,(bouts.get(k)||0)+1);
  if([...bouts.values()].filter(n=>n===1).length!==2)
    throw new Error("la piste s'est ouverte : "+[...bouts.entries()].map(e=>e[0]+"×"+e[1]));
  const axe=t=>Math.abs(t.x1-t.x2)<1e-9?"V":(Math.abs(t.y1-t.y2)<1e-9?"H":"D");
  if(!S.tracks.some(t=>axe(t)==="D"))throw new Error("le chanfrein n'a pas été rendu");
  for(const a of S.tracks)
    for(const b of S.tracks){
      if(a===b)continue;
      const touche=dist(a.x2,a.y2,b.x1,b.y1)<1e-9||dist(a.x2,a.y2,b.x2,b.y2)<1e-9||
                   dist(a.x1,a.y1,b.x1,b.y1)<1e-9||dist(a.x1,a.y1,b.x2,b.y2)<1e-9;
      if(!touche)continue;
      if((axe(a)==="H"&&axe(b)==="V")||(axe(a)==="V"&&axe(b)==="H"))
        throw new Error("le coude est redevenu franc");
    }
  /* Ctrl+Z défait le glissement ET le chanfrein rendu d'un seul coup : le
     `push()` du premier mouvement couvre les deux. On juge la géométrie, non
     les objets — `loadDoc` reconstruit des pistes neuves. */
  undo();
  if(S.tracks.length!==3)
    throw new Error("Ctrl+Z devait rendre les trois segments d'origine, "+S.tracks.length);
  if(!S.tracks.some(t=>dist(t.x1,t.y1,0,0)<1e-9&&dist(t.x2,t.y2,10,10)<1e-9))
    throw new Error("le 45° d'origine devait revenir tel quel");
  if(!S.tracks.some(t=>dist(t.x1,t.y1,-20,0)<1e-9&&dist(t.x2,t.y2,0,0)<1e-9))
    throw new Error("l'horizontale d'origine devait revenir telle quelle");
});
T("revenir en arrière rend le coude replié",()=>{
  const {h,d,v}=pisteEnEquerre();
  fire("pointerdown",sc(10,20));
  fire("pointermove",sc(-4,20));            // le 45° est mangé
  fire("pointermove",sc(14,20));            // ... et on revient
  fire("pointerup",sc(14,20));
  if(S.tracks.length!==3)throw new Error("les trois segments devaient revenir, "+S.tracks.length);
  if(Math.abs(d.x1)>1e-9||Math.abs(d.y1)>1e-9)
    throw new Error("le coude replié devait retrouver sa place : "+d.x1+","+d.y1);
  if(Math.abs(Math.abs(d.x2-d.x1)-Math.abs(d.y2-d.y1))>1e-9)
    throw new Error("le 45° devait rester un 45° : "+d.x2+","+d.y2);
  if(Math.abs(h.x2)>1e-9)throw new Error("l'horizontale devait retrouver son bout : "+h.x2);
  undo();
});
/* Le décor de la capture : deux 45° pris entre trois horizontales. Tirer
   l'horizontale du milieu par-dessus l'un des coudes laissait son mur suivant
   parallèle au segment tiré — donc sans appui — et l'articulation se contentait
   alors de suivre la souris : le 45° partait de biais, ni droit ni à 45°, en
   travers de la grille. */
function pisteEnZigzag(){
  S.fps=[];S.tracks=[];S.vias=[];touch();
  const h1={l:0,net:"T",w:0.3,x1:10,y1:10,x2:16,y2:10};
  const d1={l:0,net:"T",w:0.3,x1:16,y1:10,x2:20,y2:14};
  const h2={l:0,net:"T",w:0.3,x1:20,y1:14,x2:30,y2:14};
  const d2={l:0,net:"T",w:0.3,x1:30,y1:14,x2:34,y2:18};
  const h3={l:0,net:"T",w:0.3,x1:34,y1:18,x2:44,y2:18};
  S.tracks.push(h1,d1,h2,d2,h3);touch();
  setMode("select");S.active=0;clearSel();S.sel.tracks.add(h2);
  return {h1,d1,h2,d2,h3};
}
/* Aucun segment de biais : tout reste droit ou à 45°. */
function angles(nom){
  for(const t of S.tracks){
    const dx=Math.abs(t.x2-t.x1), dy=Math.abs(t.y2-t.y1);
    if(dx<1e-9||dy<1e-9||Math.abs(dx-dy)<1e-9)continue;
    throw new Error(nom+" : segment de biais ("+t.x1+","+t.y1+") → ("+t.x2+","+t.y2+")");
  }
}
/* Aucune auto-intersection : deux segments qui ne se touchent pas par un bout
   ne doivent pas se croiser. La polyligne qui se recroise — le papillon — est
   interdite par la spec Gerber dans une région G36/G37. */
function croisements(nom){
  const cote=(p,q,r)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);
  const bout=(a,b)=>[[a.x1,a.y1],[a.x2,a.y2]].some(u=>
    [[b.x1,b.y1],[b.x2,b.y2]].some(v=>Math.abs(u[0]-v[0])<1e-9&&Math.abs(u[1]-v[1])<1e-9));
  for(let i=0;i<S.tracks.length;i++)
    for(let j=i+1;j<S.tracks.length;j++){
      const a=S.tracks[i], b=S.tracks[j];
      if(a.l!==b.l||bout(a,b))continue;
      const A={x:a.x1,y:a.y1},B={x:a.x2,y:a.y2},C={x:b.x1,y:b.y1},D={x:b.x2,y:b.y2};
      const d1=cote(C,D,A),d2=cote(C,D,B),d3=cote(A,B,C),d4=cote(A,B,D);
      if(((d1>1e-9&&d2<-1e-9)||(d1<-1e-9&&d2>1e-9))&&
         ((d3>1e-9&&d4<-1e-9)||(d3<-1e-9&&d4>1e-9)))
        throw new Error(nom+" : papillon ("+a.x1+","+a.y1+")→("+a.x2+","+a.y2+
                        ") croise ("+b.x1+","+b.y1+")→("+b.x2+","+b.y2+")");
    }
}
T("par-dessus le coude, le mur parallèle ne casse pas l'angle",()=>{
  const {h1,d1,h2}=pisteEnZigzag();
  fire("pointerdown",sc(25,14));
  for(let i=1;i<=12;i++)fire("pointermove",sc(25,14-i*0.5));
  fire("pointerup",sc(25,8));
  angles("vers le haut");
  if(Math.abs(h2.y1-8)>0.6||Math.abs(h2.y2-8)>0.6)
    throw new Error("le segment tiré devait monter : "+h2.y1+" / "+h2.y2);
  if(Math.abs(h1.y1-10)>1e-9||Math.abs(h1.y2-10)>1e-9)
    throw new Error("l'horizontale d'en face ne devait pas bouger : "+h1.y2);
  if(Math.abs(d1.x1-16)>1e-9||Math.abs(d1.y1-10)>1e-9)
    throw new Error("la naissance du coude ne devait pas bouger : "+d1.x1+","+d1.y1);
  if(Math.abs(d1.x2-h2.x1)>1e-9||Math.abs(d1.y2-h2.y1)>1e-9)throw new Error("la piste s'est ouverte");
  undo();
});
T("le même geste vers le bas garde ses angles",()=>{
  pisteEnZigzag();
  fire("pointerdown",sc(25,14));
  for(let i=1;i<=12;i++)fire("pointermove",sc(25,14+i*0.5));
  fire("pointerup",sc(25,20));
  angles("vers le bas");
  undo();
});
/* Les deux bouts d'une portion glissent chacun le long de son mur, et rien ne
   les empêchait de se croiser : la portion prenait une longueur négative et la
   piste se recroisait au-dessus d'elle-même — le papillon. Quand le
   retournement du coude renverse la portion, c'est l'appui du premier mur,
   au-delà de sa naissance, qui reprend la main : l'angle est gardé et rien ne
   se croise. */
T("la portion tirée ne se renverse pas : pas de papillon",()=>{
  for(const [dx,dy] of [[-16,-16],[-14,-12],[-16,12],[-10,16],[-16,-10]]){
    const {h1,h2,h3}=pisteEnZigzag();
    fire("pointerdown",sc(25,14));
    for(let i=1;i<=8;i++)fire("pointermove",sc(25+dx*i/8,14+dy*i/8));
    croisements(`pendant d=(${dx},${dy})`);
    fire("pointerup",sc(25+dx,14+dy));
    croisements(`après d=(${dx},${dy})`);
    angles(`d=(${dx},${dy})`);
    if(h2.x2<h2.x1)
      throw new Error(`d=(${dx},${dy}) : la portion tirée est à l'envers `+
        `(${h2.x1},${h2.y1})→(${h2.x2},${h2.y2})`);
    if(Math.abs(h1.y1-10)>1e-9||Math.abs(h1.x1-10)>1e-9)
      throw new Error("le bout libre d'en face ne devait pas bouger");
    if(Math.abs(h3.x2-44)>1e-9||Math.abs(h3.y2-18)>1e-9)
      throw new Error("l'autre bout non plus");
    undo();
  }
});
/* Deux 45° qui convergent tiennent une verticale : leurs lignes se rencontrent
   en (10,10). Tirée au-delà, la verticale se retournait entre ses deux murs, qui
   se croisaient alors l'un par-dessus l'autre — le papillon en grand. Aucun
   arrangement de coudes ne rattrape cela : le geste bute, comme sur un obstacle
   d'isolation, et la piste reste lisible. */
function pisteEnEntonnoir(){
  S.fps=[];S.tracks=[];S.vias=[];touch();
  const w1={l:0,net:"T",w:0.3,x1:0,y1:0, x2:5,y2:5};
  const v ={l:0,net:"T",w:0.3,x1:5,y1:5, x2:5,y2:15};
  const w2={l:0,net:"T",w:0.3,x1:5,y1:15,x2:0,y2:20};
  S.tracks.push(w1,v,w2);touch();
  setMode("select");S.active=0;clearSel();S.sel.tracks.add(v);
  return {w1,v,w2};
}
T("la portion tirée bute au lieu de croiser ses deux murs",()=>{
  const {v}=pisteEnEntonnoir();
  fire("pointerdown",sc(5,10));
  for(let x=5.5;x<=8;x+=0.5)fire("pointermove",sc(x,10));
  croisements("avant la rencontre");
  if(Math.abs(v.x1-8)>1e-9||v.y1>=v.y2)
    throw new Error("la verticale devait suivre en se raccourcissant : "+
                    `(${v.x1},${v.y1})→(${v.x2},${v.y2})`);
  for(let x=8.5;x<=20;x+=0.5)fire("pointermove",sc(x,10));
  croisements("au-delà de la rencontre");
  angles("au-delà de la rencontre");
  fire("pointerup",sc(20,10));
  croisements("au dépôt");
  angles("au dépôt");
  if(S.tracks.length!==2)
    throw new Error("le coude devait rester net : "+
      S.tracks.map(t=>`(${t.x1},${t.y1})→(${t.x2},${t.y2})`).join(" "));
  const c=S.tracks.find(t=>Math.abs(t.x2-10)<1e-9&&Math.abs(t.y2-10)<1e-9);
  if(!c)throw new Error("les deux murs devaient se rejoindre en (10,10)");
  undo();
});
/* Le coude mangé laissait ses deux voisins bout à bout dans le même sens : la
   piste repartait en arrière sur son propre cuivre, puis en l'air — le V refermé
   des captures. Au dépôt, le crochet se défait. */
function pisteEnV(){
  S.fps=[];S.tracks=[];S.vias=[];touch();
  const h1={l:0,net:"T",w:0.3,x1:0,y1:0, x2:8, y2:0};
  const d ={l:0,net:"T",w:0.3,x1:8,y1:0, x2:2, y2:-6};      // 45° qui remonte
  const h2={l:0,net:"T",w:0.3,x1:2,y1:-6,x2:10,y2:-6};
  S.tracks.push(h1,d,h2);touch();
  setMode("select");S.active=0;clearSel();S.sel.tracks.add(h2);
  return {h1,d,h2};
}
T("le crochet se défait au dépôt",()=>{
  pisteEnV();
  fire("pointerdown",sc(6,-6));
  for(let i=1;i<=6;i++)fire("pointermove",sc(6-i,-6+i));    // on ramène le haut sur le bas
  fire("pointerup",sc(0,0));
  for(const t of S.tracks)
    for(const e of [1,2])
      if(hookAt(t,e))throw new Error("un crochet est resté");
  if(S.tracks.some(t=>dist(t.x1,t.y1,t.x2,t.y2)<1e-6))throw new Error("un segment mort est resté");
  if(S.tracks.length!==1)throw new Error("il ne devait rester qu'un segment, "+S.tracks.length);
  const t=S.tracks[0];
  if(Math.abs(t.y1)>1e-9||Math.abs(t.y2)>1e-9)throw new Error("la piste devait rester d'aplomb");
  const x1=Math.min(t.x1,t.x2), x2=Math.max(t.x1,t.x2);
  if(Math.abs(x1)>1e-9||Math.abs(x2-4)>1e-9)
    throw new Error("le cuivre en double devait partir, pas la liaison : "+x1+" → "+x2);
  undo();
});
/* Tirer une horizontale dont l'autre bout est tenu par un via : passé le point
   où le 45° voisin croise la ligne du via, la portion se renversait et le coude
   repartait en arrière — le V à 45° qui dépasse la pastille, comme sur la
   capture eCADSTAR. Le geste bute désormais. */
T("le glissement ne laisse pas d'angle aigu",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();
  const reg={grid:S.grid,avoid:S.avoid};
  S.grid=0.5;S.avoid=false;
  const V=(x,y)=>({x,y,d:0.8,drill:0.4,a:0,b:S.cu-1,net:"A"});
  const h2={l:0,net:"A",w:0.3,x1:14,y1:-6,x2:20,y2:-6};
  S.vias.push(V(0,0),V(20,-6));
  S.tracks.push({l:0,net:"A",w:0.3,x1:0,y1:0,x2:8,y2:0},
                {l:0,net:"A",w:0.3,x1:8,y1:0,x2:14,y2:-6},h2);touch();
  setMode("select");S.active=0;clearSel();S.sel.tracks.add(h2);
  fire("pointerdown",sc(17,-6));
  for(let i=1;i<=8;i++)fire("pointermove",sc(17+1.5*i/8,-6-8*i/8));
  fire("pointerup",sc(18.5,-14));
  try{
    const bad=acutePairs(S.tracks);
    if(bad.size)throw new Error("angle aigu resté : "+JSON.stringify(S.tracks.map(t=>[t.x1,t.y1,t.x2,t.y2])));
  }finally{undo();S.grid=reg.grid;S.avoid=reg.avoid;}
});
/* Tirer un coude par-delà l'un de ses bouts refermait l'équerre en V. */
T("tirer un coude ne laisse pas d'angle aigu",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();
  const reg={grid:S.grid,avoid:S.avoid};
  S.grid=0.5;S.avoid=false;
  const V=(x,y)=>({x,y,d:0.8,drill:0.4,a:0,b:S.cu-1,net:"A"});
  const a={l:0,net:"A",w:0.3,x1:0,y1:0,x2:8,y2:0};
  const b={l:0,net:"A",w:0.3,x1:8,y1:0,x2:8,y2:-8};
  S.vias.push(V(0,0),V(8,-8));S.tracks.push(a,b);touch();
  setMode("select");S.active=0;clearSel();S.sel.tracks.add(a);
  fire("pointerdown",sc(8,0));
  for(let i=1;i<=12;i++)fire("pointermove",sc(8-12*i/12,-4*i/12));
  fire("pointerup",sc(-4,-4));
  try{
    if(acutePairs(S.tracks).size)
      throw new Error("angle aigu resté : "+JSON.stringify(S.tracks.map(t=>[t.x1,t.y1,t.x2,t.y2])));
    if(a.x2===8&&a.y2===0)throw new Error("le coude devait tout de même avancer jusqu'à la butée");
  }finally{undo();S.grid=reg.grid;S.avoid=reg.avoid;}
});
/* En angle libre, la piste d'un boîtier déplacé s'étire d'un trait : passé le
   coude précédent, elle repartait en V. Le boîtier bute. */
T("déplacer un boîtier en angle libre ne laisse pas d'angle aigu",()=>{
  const reg=suiviDecor();
  S.rule.corner="free";
  const f=mkFp("C1","100n","0603",2);f.x=20;f.y=20;f.nets={1:"A",2:"B"};S.fps.push(f);touch();
  const [p]=padsWorld(f);
  S.vias.push({x:p.x-8,y:p.y-6,d:0.8,drill:0.4,a:0,b:S.cu-1,net:"A"});
  S.tracks.push({l:0,net:"A",w:0.3,x1:p.x-8,y1:p.y-6,x2:p.x-4,y2:p.y-6},
                {l:0,net:"A",w:0.3,x1:p.x-4,y1:p.y-6,x2:p.x,y2:p.y-2},
                {l:0,net:"A",w:0.3,x1:p.x,y1:p.y-2,x2:p.x,y2:p.y});
  touch();
  S.sel.fps.add(f.id);
  fire("pointerdown",sc(f.x,f.y+0.4));
  for(let i=1;i<=8;i++)fire("pointermove",sc(f.x+6*i/8,f.y+0.4-3*i/8));
  fire("pointerup",sc(f.x+6,f.y-2.6));
  try{
    if(acutePairs(S.tracks).size)
      throw new Error("angle aigu resté : "+JSON.stringify(S.tracks.map(t=>[t.x1,t.y1,t.x2,t.y2])));
    if(f.x===20&&f.y===20)throw new Error("le boîtier devait tout de même avancer jusqu'à la butée");
    const q=padsWorld(f)[0];
    chemin("A",{x:p.x-8,y:p.y-6},{x:q.x,y:q.y});
  }finally{undo();suiviFin(reg);}
});
/* Le routeur refuse d'avancer sous l'isolation ; le glissement, lui, ne
   regardait rien : on traversait un boîtier entier sans un mot, et seul le DRC,
   après coup, le disait. */
function pisteSurBoitier(){
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();
  const u=mkFp("U9","NE555","DIP-8",8);
  u.x=40;u.y=20;u.nets={1:"GND",2:"N$2",3:"N$1",8:"+5V"};
  S.fps.push(u);
  const t={l:0,net:"AUTRE",w:0.3,x1:30,y1:12,x2:50,y2:12};   // au-dessus du boîtier
  S.tracks.push(t);touch();
  setMode("select");S.active=0;clearSel();S.sel.tracks.add(t);
  return {u,t};
}
T("une piste tirée bute sur les pastilles d'un autre net",()=>{
  const {t}=pisteSurBoitier();
  glisseSur(t,{x:40,y:12},{x:40,y:18.7});    // 18,73 : la rangée du haut, net N$2
  if(segClearBad(t,0,t.net,t.w,null))
    throw new Error("la piste s'est posée sous l'isolation : y="+t.y1);
  if(Math.abs(t.y1-12)<1e-9)throw new Error("elle devait tout de même avancer jusqu'à l'obstacle");
  undo();
});
T("anti-collision coupée : le geste passe quand même",()=>{
  const {t}=pisteSurBoitier();
  S.avoid=false;
  glisseSur(t,{x:40,y:12},{x:40,y:20});
  S.avoid=true;
  if(Math.abs(t.y1-20)>0.6)throw new Error("sans anti-collision, rien ne doit retenir : "+t.y1);
  undo();
});
/* Une carte déjà en faute doit rester réparable : sinon le geste se fige et
   l'on ne peut plus sortir la piste de là où elle n'aurait jamais dû être. */
T("une piste déjà en faute peut encore être déplacée",()=>{
  const {t}=pisteSurBoitier();
  t.y1=t.y2=18.73;touch();                 // posée en plein sur une rangée
  if(!segClearBad(t,0,t.net,t.w,null))throw new Error("le décor voulait une faute");
  glisseSur(t,{x:40,y:18.73},{x:40,y:17.5});
  if(Math.abs(t.y1-18.73)<1e-9)throw new Error("le geste s'est figé sur une faute d'avant");
  undo();
});
T("un bout de piste tiré bute aussi sur l'obstacle",()=>{
  const {t}=pisteSurBoitier();
  clearSel();S.sel.tracks.add(t);
  glisseSur(t,{x:t.x2,y:t.y2},{x:43.81,y:18.73});   // droit sur la pastille 7
  if(segClearBad(t,0,t.net,t.w,null))
    throw new Error("le bout s'est posé sous l'isolation : "+t.x2+","+t.y2);
  undo();
});
T("Alt pendant le glissement détache le voisin",()=>{
  S.tracks=[];S.vias=[];touch();
  const a={l:0,net:"T",w:0.3,x1:10,y1:10,x2:20,y2:10};
  const b={l:0,net:"T",w:0.3,x1:20,y1:10,x2:20,y2:20};
  S.tracks.push(a,b);touch();
  setMode("select");S.active=0;
  clearSel();S.sel.tracks.add(a);
  const mid={x:(a.x1+a.x2)/2,y:a.y1};
  fire("pointerdown",sc(mid.x,mid.y));
  fire("pointermove",Object.assign(sc(mid.x,mid.y+4),{altKey:true}));
  fire("pointerup",sc(mid.x,mid.y+4));
  if(Math.abs(a.y1-14)>0.6)throw new Error("le segment tiré devait descendre : "+a.y1);
  if(Math.abs(b.y1-10)>1e-9)throw new Error("Alt devait laisser le voisin en place : "+b.y1);
  undo();
});
/* Tirer une piste ne déplace pas le via qui la tient : il reste où il est,
   la piste de l'autre couche aussi, et un talon à 45° relie le via au
   segment tiré. Pour emporter le via, on le sélectionne avec la piste. */
T("tirer une piste laisse le via en place, un talon le relie",()=>{
  if(S.cu<2)setCuCount(2);
  S.fps=[];S.tracks=[];S.vias=[];touch();
  const reg=S.rule.corner;S.rule.corner="45";
  const a={l:0,net:"T",w:0.3,x1:10,y1:10,x2:20,y2:10};
  const b={l:1,net:"T",w:0.3,x1:20,y1:10,x2:30,y2:10};
  S.tracks.push(a,b);
  const v={x:20,y:10,d:0.8,drill:0.4,a:0,b:1,net:"T"};
  S.vias.push(v);touch();
  setMode("select");S.active=0;
  clearSel();S.sel.tracks.add(a);
  fire("pointerdown",sc(15,10));
  fire("pointermove",sc(15,14));
  fire("pointerup",sc(15,14));
  try{
    if(v.x!==20||v.y!==10)throw new Error("le via ne devait pas bouger : "+v.x+","+v.y);
    if(b.y1!==10||b.y2!==10||b.x1!==20)throw new Error("la piste de l'autre couche ne devait pas bouger");
    if(Math.abs(a.y1-14)>0.6)throw new Error("le segment tiré devait descendre : "+a.y1);
    const top=S.tracks.filter(t=>t.l===0);
    if(top.length!==2)throw new Error("un talon devait relier le via : "+top.length+" segment(s)");
    for(const t of top)if(!surGrille(t))throw new Error("talon de travers");
    chemin("T",{x:10,y:a.y1},{x:30,y:10});
  }finally{undo();S.rule.corner=reg;}
});
T("via sélectionné avec la piste : il part avec elle",()=>{
  if(S.cu<2)setCuCount(2);
  S.fps=[];S.tracks=[];S.vias=[];touch();
  const a={l:0,net:"T",w:0.3,x1:10,y1:10,x2:20,y2:10};
  const b={l:1,net:"T",w:0.3,x1:20,y1:10,x2:20,y2:30};
  S.tracks.push(a,b);
  const v={x:20,y:10,d:0.8,drill:0.4,a:0,b:1,net:"T"};
  S.vias.push(v);touch();
  setMode("select");S.active=0;
  clearSel();S.sel.tracks.add(a);S.sel.vias.add(v);
  fire("pointerdown",sc(15,10));
  fire("pointermove",sc(15,14));
  fire("pointerup",sc(15,14));
  try{
    if(Math.abs(v.y-14)>0.6)throw new Error("le via sélectionné devait suivre : "+v.y);
    const ys=[b.y1,b.y2].sort((p,q)=>p-q);
    if(b.x1!==20||b.x2!==20||Math.abs(ys[0]-14)>0.6||ys[1]!==30)
      throw new Error("la piste du dessous devait glisser : "+JSON.stringify(b));
  }finally{undo();}
});
/* Garde-fou : un glissement ne doit jamais créer d'angle bâtard. Une ligne
   droite se trouve coupée par tout ce qu'elle rencontre — pastille traversée,
   via, embranchement, changement de largeur ; si un morceau restait en
   arrière, il basculerait de travers faute d'intersection à calculer. */
function surGrille(t){
  const a=((Math.atan2(t.y2-t.y1,t.x2-t.x1)*180/Math.PI)%180+180)%180;
  return [0,45,90,135,180].some(k=>Math.abs(a-k)<1e-6);
}
function glisseSansBiais(nom,build,from,to){
  T("aucun angle bâtard : "+nom,()=>{
    const g=build();
    setMode("select");S.active=0;clearSel();
    S.sel.tracks.add(g.pick);
    fire("pointerdown",sc(from.x,from.y));
    fire("pointermove",sc(to.x,to.y));
    fire("pointerup",sc(to.x,to.y));
    for(const t of S.tracks)
      if(!surGrille(t))
        throw new Error("segment de travers ("+t.x1+","+t.y1+")→("+t.x2+","+t.y2+")");
    undo();
  });
}
glisseSansBiais("ligne droite traversant une pastille",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];
  const f=mkFp("R6","0R0","0603",2);f.x=30;f.y=10;
  S.fps.push(f);
  const q=padsWorld(f)[0];
  const h1={l:0,net:"T",w:0.3,x1:10,y1:q.y,x2:q.x,y2:q.y};
  const h2={l:0,net:"T",w:0.3,x1:q.x,y1:q.y,x2:50,y2:q.y};
  const d ={l:0,net:"T",w:0.3,x1:50,y1:q.y,x2:60,y2:q.y+10};
  S.tracks.push(h1,h2,d);touch();
  return {pick:h2};
},{x:45,y:10},{x:45,y:14});
glisseSansBiais("ligne droite changeant de largeur",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];
  S.tracks.push({l:0,net:"T",w:0.5,x1:10,y1:10,x2:30,y2:10},
                {l:0,net:"T",w:0.3,x1:30,y1:10,x2:50,y2:10},
                {l:0,net:"T",w:0.3,x1:50,y1:10,x2:60,y2:20});
  touch();
  return {pick:S.tracks[1]};
},{x:40,y:10},{x:40,y:14});
glisseSansBiais("ligne droite passant par un via",()=>{
  if(S.cu<2)setCuCount(2);
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];
  S.tracks.push({l:0,net:"T",w:0.3,x1:10,y1:10,x2:30,y2:10},
                {l:0,net:"T",w:0.3,x1:30,y1:10,x2:50,y2:10},
                {l:0,net:"T",w:0.3,x1:50,y1:10,x2:60,y2:20});
  S.vias.push({x:30,y:10,d:0.8,drill:0.4,a:0,b:1,net:"T"});
  touch();
  return {pick:S.tracks[1]};
},{x:40,y:10},{x:40,y:14});
glisseSansBiais("ligne droite avec un embranchement",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];
  S.tracks.push({l:0,net:"T",w:0.3,x1:10,y1:10,x2:30,y2:10},
                {l:0,net:"T",w:0.3,x1:30,y1:10,x2:50,y2:10},
                {l:0,net:"T",w:0.3,x1:30,y1:10,x2:30,y2:25});
  touch();
  return {pick:S.tracks[1]};
},{x:40,y:10},{x:40,y:14});
T("l'embranchement reste d'aplomb et se raccourcit",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];
  const h1={l:0,net:"T",w:0.3,x1:10,y1:10,x2:30,y2:10};
  const h2={l:0,net:"T",w:0.3,x1:30,y1:10,x2:50,y2:10};
  const br={l:0,net:"T",w:0.3,x1:30,y1:10,x2:30,y2:25};
  S.tracks.push(h1,h2,br);touch();
  setMode("select");S.active=0;clearSel();S.sel.tracks.add(h2);
  fire("pointerdown",sc(40,10));
  fire("pointermove",sc(40,14));
  fire("pointerup",sc(40,14));
  if(Math.abs(h1.y1-14)>0.6||Math.abs(h1.y2-14)>0.6)
    throw new Error("la ligne droite devait suivre en entier : "+h1.y1+" / "+h1.y2);
  if(Math.abs(br.x1-30)>1e-9||Math.abs(br.x2-30)>1e-9)
    throw new Error("l'embranchement a basculé : "+br.x1+" / "+br.x2);
  if(Math.abs(br.y1-14)>0.6)throw new Error("l'embranchement devait se raccourcir : "+br.y1);
  if(Math.abs(br.y2-25)>1e-9)throw new Error("son autre bout ne devait pas bouger");
  undo();
});

if(require.main===module)require("./commun.js").fin();
