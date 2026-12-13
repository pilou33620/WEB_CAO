/* =============================================================================
   editeur-pcb/test/essais-coudes.js
   Banc d'essai de l'éditeur PCB — adoucir un angle droit en 45°, découpe d'un
   segment.
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-coudes.js
   (ou node editeur-pcb/test/harness.js coudes).
   ============================================================================= */
"use strict";
const {fire,key,sc,HORS_SUJET_BORD,T}=require("./commun.js");

/* ---------------- adoucir un angle droit : le coude passe en 45° ---------- */
T("angle droit adouci en 45°",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];
  const h={l:0,net:"T",w:0.3,x1:0, y1:0,x2:20,y2:0};
  const v={l:0,net:"T",w:0.3,x1:20,y1:0,x2:20,y2:30};
  S.tracks.push(h,v);touch();
  setMode("select");S.active=0;clearSel();S.sel.tracks.add(h);
  if(mitreSel()!==1)throw new Error("un angle droit devait être adouci");
  const dia=S.tracks.find(t=>Math.abs(Math.abs(t.x2-t.x1)-Math.abs(t.y2-t.y1))<1e-6
                             &&Math.abs(t.x2-t.x1)>1e-6);
  if(!dia)throw new Error("aucune diagonale posée");
  const a=Math.abs(Math.atan2(dia.y2-dia.y1,dia.x2-dia.x1)*180/Math.PI);
  if(Math.abs(a-45)>1e-6&&Math.abs(a-135)>1e-6)
    throw new Error("la diagonale n'est pas à 45° : "+a);
  // la portion courte (20 mm) est entièrement consommée, l'autre raccourcie
  if(S.tracks.length!==2)throw new Error("2 segments attendus, "+S.tracks.length);
  const rest=S.tracks.find(t=>t!==dia);
  if(Math.abs(rest.x1-20)>1e-9||Math.abs(rest.x2-20)>1e-9)
    throw new Error("la portion restante devait rester verticale");
  if(Math.abs(Math.min(rest.y1,rest.y2)-20)>1e-9)
    throw new Error("elle devait repartir de 20 mm : "+Math.min(rest.y1,rest.y2));
  undo();
});
T("l'angle droit s'adoucit depuis n'importe quel morceau de la portion",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];
  const h1={l:0,net:"T",w:0.3,x1:0, y1:0,x2:10,y2:0};
  const h2={l:0,net:"T",w:0.3,x1:10,y1:0,x2:20,y2:0};
  const v ={l:0,net:"T",w:0.3,x1:20,y1:0,x2:20,y2:30};
  S.tracks.push(h1,h2,v);touch();
  setMode("select");S.active=0;clearSel();S.sel.tracks.add(h1);   // le morceau loin du coude
  if(mitreSel()!==1)throw new Error("le coude de la portion devait être trouvé");
  undo();
});
T("le chanfrein recule devant le cuivre pris dans le coude (U3.2, essai du 21/10/2026)",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];
  const h={l:0,net:"T",w:0.3,x1:0, y1:0,x2:20,y2:0};
  const v={l:0,net:"T",w:0.3,x1:20,y1:0,x2:20,y2:30};
  S.tracks.push(h,v,{l:0,net:"X",w:0.3,x1:12,y1:11.5,x2:12,y2:12.5});   // sur la diagonale maximale
  touch();
  setMode("select");S.active=0;clearSel();S.sel.tracks.add(h);
  if(mitreSel()!==1)throw new Error("le coude devait être adouci, plus court");
  const dia=S.tracks.find(t=>t.net==="T"&&Math.abs(t.x2-t.x1)>1e-6&&Math.abs(t.y2-t.y1)>1e-6);
  if(!dia||Math.abs(dia.x2-dia.x1)>=20)throw new Error("diagonale raccourcie attendue : "+JSON.stringify(dia));
  runDrc();
  const fautes=S.drc.filter(e=>!e.info&&!HORS_SUJET_BORD(e));
  if(fautes.length)throw new Error("le chanfrein a créé : "+fautes.map(e=>e.msg).join(" ; "));
  undo();
});
/* Le chanfrein recule d'autant des deux côtés — c'est ce qui fait le 45°. La
   portion la plus longue gardait donc l'écart des deux longueurs : un reste de
   onze centièmes sous une piste de trois dixièmes, l'écharde que le tracé
   s'interdit maintenant de poser. */
T("le chanfrein ne laisse pas d'écharde derrière lui",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];
  const h={l:0,net:"T",w:0.3,x1:0,   y1:0,x2:5.11,y2:0};
  const v={l:0,net:"T",w:0.3,x1:5.11,y1:0,x2:5.11,y2:5};
  S.tracks.push(h,v);touch();
  setMode("select");S.active=0;clearSel();S.sel.tracks.add(h);
  if(mitreSel()!==1)throw new Error("l'angle droit devait être adouci");
  for(const t of S.tracks){
    const L=Math.hypot(t.x2-t.x1,t.y2-t.y1);
    if(L<t.w-1e-9)
      throw new Error("écharde de "+L.toFixed(3)+" mm : "+JSON.stringify(t));
    if(!angleOk(t.x2-t.x1,t.y2-t.y1))
      throw new Error("segment de biais : "+JSON.stringify(t));
  }
  // un chanfrein plus court que la piste ne veut rien dire
  S.tracks=[{l:0,net:"T",w:0.3,x1:0,y1:0,x2:0.2,y2:0},
            {l:0,net:"T",w:0.3,x1:0.2,y1:0,x2:0.2,y2:0.2}];
  touch();clearSel();S.sel.tracks.add(S.tracks[0]);
  if(mitreSel()!==0)throw new Error("un chanfrein sous la largeur de piste se refuse");
  undo();
});
T("un 45° déjà en place n'est pas retouché",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];
  const a={l:0,net:"T",w:0.3,x1:0, y1:0, x2:20,y2:0};
  const b={l:0,net:"T",w:0.3,x1:20,y1:0, x2:30,y2:10};
  S.tracks.push(a,b);touch();
  setMode("select");S.active=0;clearSel();S.sel.tracks.add(a);
  const n=S.tracks.length;
  if(mitreSel()!==0)throw new Error("un 45° n'est pas un angle droit");
  if(S.tracks.length!==n)throw new Error("rien ne devait changer");
});
/* Miter : un coin du contour s'arrondit en cordes que l'export reconnaît en arc */
T("miter : coin de carte arrondi, chanfrein, rayon trop grand, coude de piste",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];
  S.board.pts=null;delete S.board.cutouts;setBoardSize(40,30);
  const b=S.board, P0=boardPoly();
  setMode("miter");S.active=0;
  if(!miterClick(P0[0].x,P0[0].y,5))throw new Error("le coin devait s'arrondir");
  const P=S.board.pts;
  if(!P||P.length<8)throw new Error("le rectangle devait devenir un contour libre arrondi");
  if(P.some(p=>dist(p.x,p.y,b.x,b.y)<1e-6))throw new Error("le sommet du coin devait disparaître");
  const arcs=ctrSegments(P).filter(s=>s.t==="a");
  if(arcs.length!==1||Math.abs(arcs[0].r-5)>0.01)throw new Error("un arc de 5 mm attendu : "+JSON.stringify(arcs.map(a=>a.r)));
  undo();
  if(S.board.pts)throw new Error("Ctrl+Z devait rendre le rectangle");
  // chanfrein : deux points de tangence à 5 mm du coin
  const c=miterCoin(P0,0,-5);
  if(c.pts.length!==2||dist(c.pts[0].x,c.pts[0].y,b.x,b.y+5)>1e-6||dist(c.pts[1].x,c.pts[1].y,b.x+5,b.y)>1e-6)
    throw new Error("chanfrein : "+JSON.stringify(c.pts));
  // le côté entier consommé : rayon égal au demi-côté, pas de point doublé
  const d=miterCoin(P0,0,31);
  if(d.pts||d.rMax!==30)throw new Error("rayon trop grand : "+JSON.stringify(d));
  const e=miterCoin(P0,0,30), A=P0[P0.length-1];
  if(!e.pts||e.pts.some(p=>dist(p.x,p.y,A.x,A.y)<0.0015))throw new Error("le voisin atteint ne doit pas être doublé");
  // coude de piste à angle droit : l'arc tangent de mitreAt
  const h={l:0,net:"T",w:0.3,x1:0,y1:0,x2:20,y2:0}, v={l:0,net:"T",w:0.3,x1:20,y1:0,x2:20,y2:30};
  S.tracks.push(h,v);touch();
  if(!miterClick(20,0,2))throw new Error("le coude devait s'arrondir");
  const arc=S.tracks.find(t=>t.ca);
  if(!arc||Math.abs(arcOf(arc).r-2)>0.01)throw new Error("arc de 2 mm attendu");
  S.tracks=[];touch();
  // une zone de cuivre de la couche active s'arrondit aussi, et le Gerber l'écrit en arc
  const z={l:0,net:"GND",pts:[{x:5,y:5},{x:25,y:5},{x:25,y:20},{x:5,y:20}],prio:0};
  S.zones.push(z);touch();
  if(!miterClick(25,20,4))throw new Error("le coin de la zone devait s'arrondir");
  const za=ctrSegments(z.pts).filter(q=>q.t==="a");
  if(za.length!==1||Math.abs(za[0].r-4)>0.01)throw new Error("zone : un arc de 4 mm attendu");
  if(!/^G0[23]X.*I.*J.*D01\*$/m.test(gerberCopper(0)))throw new Error("le Gerber devait écrire la zone en arc");
  S.zones=[];setMode("select");touch();
});
/* Un champ garde ses lettres pour lui — sans quoi taper « 0,3 » dans l'isolation
   basculerait de couche. Mais le canevas n'est pas focusable : cliquer dessus ne
   retirait pas le focus du dernier réglage touché, et les raccourcis d'une seule
   touche restaient muets pour le reste de la séance. D ne cassait plus aucun
   angle droit, et rien ne le disait. */
T("cliquer le plan de travail rend les raccourcis d'une touche",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];
  const a={l:0,net:"T",w:0.3,x1:0, y1:0, x2:20,y2:0};
  const b={l:0,net:"T",w:0.3,x1:20,y1:0, x2:20,y2:20};
  S.tracks.push(a,b);touch();
  setMode("select");S.active=0;clearSel();S.sel.tracks.add(a);
  /* le champ « isolation » du panneau Règles : celui qu'on touche juste avant
     de revenir router */
  const champ=document.createElement("input");
  champ.focus();
  if(!/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName))
    throw new Error("le banc d'essai ne modélise pas le focus");
  const n=S.tracks.length;
  key("d");
  if(S.tracks.length!==n)throw new Error("un champ focusé doit garder la touche D");
  // le clic sur le plan de travail rend la main aux raccourcis
  fire("pointerdown",sc(-40,-40));fire("pointerup",sc(-40,-40));
  clearSel();S.sel.tracks.add(a);
  key("d");
  // deux jambes de même longueur : le chanfrein les mange, il reste la diagonale
  if(S.tracks.length!==1||Math.abs(S.tracks[0].x2-S.tracks[0].y2)>1e-9)
    throw new Error("D devait adoucir l'angle droit après un clic sur le canevas : "+
                    JSON.stringify(S.tracks.map(t=>[t.x1,t.y1,t.x2,t.y2])));
});
/* Le sommet déplacé à la main était le dernier endroit d'où sortait un angle
   bâtard : les deux jambes partaient de biais, ni droites ni à 45°. Le geste
   reste libre, mais les places d'aplomb sont magnétiques. */
T("l'aimant angulaire redresse le sommet tiré",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();
  S.avoid=false;setMode("select");S.active=0;S.grid=0.1;
  const h={l:0,net:"T",w:0.3,x1:0, y1:0,x2:10,y2:0};
  const v={l:0,net:"T",w:0.3,x1:10,y1:0,x2:10,y2:10};
  S.tracks.push(h,v);touch();clearSel();S.sel.tracks.add(h);
  fire("pointerdown",sc(10,0));
  fire("pointermove",sc(0.2,9.9));            // près d'une place d'aplomb : (0,10)
  fire("pointerup",sc(0.2,9.9));
  if(Math.abs(h.x2)>1e-9||Math.abs(h.y2-10)>1e-9)
    throw new Error("le sommet devait s'aimanter sur (0,10) : "+h.x2+","+h.y2);
  for(const t of [h,v])
    if(!angleOk(t.x2-t.x1,t.y2-t.y1))
      throw new Error("jambe bâtarde : "+JSON.stringify(t));
  // un bout libre se projette sur le rail le plus proche des huit
  S.tracks=[{l:0,net:"T",w:0.3,x1:0,y1:0,x2:10,y2:0}];
  const t=S.tracks[0];
  touch();clearSel();S.sel.tracks.add(t);
  fire("pointerdown",sc(10,0));
  fire("pointermove",sc(14.2,0.2));
  fire("pointerup",sc(14.2,0.2));
  if(Math.abs(t.y2)>1e-9||Math.abs(t.x2-14.2)>1e-9)
    throw new Error("le bout devait revenir sur l'axe : "+t.x2+","+t.y2);
  // loin de toute place d'aplomb aussi : en 45°, l'aimant n'a pas de portée
  fire("pointerdown",sc(t.x2,t.y2));
  fire("pointermove",sc(18,5));
  fire("pointerup",sc(18,5));
  if(Math.abs(t.x2-18)>1e-9||Math.abs(t.y2)>1e-9)
    throw new Error("même loin, le bout devait retomber sur le rail le plus proche : "+
                    t.x2+","+t.y2);
  // en angle libre, le geste reste libre : c'est un choix
  setCornerMode("free");
  fire("pointerdown",sc(t.x2,t.y2));
  fire("pointermove",sc(22,5));
  fire("pointerup",sc(22,5));
  setCornerMode("45");
  if(Math.abs(t.x2-22)>1e-9||Math.abs(t.y2-5)>1e-9)
    throw new Error("en angle libre, le point suit la souris : "+t.x2+","+t.y2);
});
/* Un embranchement n'a pas de place d'aplomb où que l'on tire : en 45°, le
   geste bute plutôt que de poser trois jambes de biais. */
T("en 45°, un sommet sans place d'aplomb bute",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();
  S.avoid=false;setMode("select");S.active=0;S.grid=0.5;setCornerMode("45");
  const a={l:0,net:"T",w:0.3,x1:0, y1:0, x2:10,y2:0};
  const b={l:0,net:"T",w:0.3,x1:10,y1:0, x2:20,y2:0};
  const c={l:0,net:"T",w:0.3,x1:10,y1:0, x2:10,y2:10};
  S.tracks.push(a,b,c);touch();clearSel();S.sel.tracks.add(a);
  fire("pointerdown",sc(10,0));
  fire("pointermove",sc(13,-4));
  fire("pointerup",sc(13,-4));
  try{
    for(const t of S.tracks)
      if(!angleOk(t.x2-t.x1,t.y2-t.y1))throw new Error("jambe de biais posée : "+JSON.stringify(t));
  }finally{undo();}
});
T("glisser une portion posée sur une pastille : un talon la garde reliée",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];
  const f=mkFp("R9","","",2);f.style="chip";f.x=20;f.y=20;f.nets={1:"N",2:""};S.fps.push(f);touch();
  const q=padsWorld(f)[0];
  const a={l:0,net:"N",w:0.25,x1:q.x,y1:q.y,x2:q.x-6,y2:q.y};
  S.tracks.push(a);touch();
  S.avoid=false;setMode("select");S.active=0;S.grid=0.5;setCornerMode("45");
  clearSel();S.sel.tracks.add(a);
  fire("pointerdown",sc(q.x-3,q.y));
  fire("pointermove",sc(q.x-3,q.y+1.5));
  fire("pointerup",sc(q.x-3,q.y+1.5));
  try{
    if(Math.abs(a.y1-(q.y+1.5))>1e-6)throw new Error("la portion devait suivre : "+JSON.stringify(a));
    if(!S.tracks.some(t=>t!==a&&((t.x1===q.x&&t.y1===q.y)||(t.x2===q.x&&t.y2===q.y))))
      throw new Error("plus rien sur la pastille : "+JSON.stringify(S.tracks));
  }finally{undo();S.fps=[];S.tracks=[];touch();}
});
/* Ce que l'aimant ne peut pas empêcher — deux bouts fixes ne laissent pas
   toujours de place d'aplomb — le contrôle le dit avant l'export. */
T("le DRC signale l'angle bâtard",()=>{
  const keep=serialize();
  S.fps=[];S.vias=[];S.zones=[];
  S.tracks=[{l:0,net:"A",w:0.3,x1:0, y1:0,x2:10,y2:0},
            {l:0,net:"A",w:0.3,x1:10,y1:0,x2:20,y2:6.25}];      // 32°
  touch();
  const e=runDrc().filter(x=>/hors des huit sens/.test(x.msg));
  if(e.length!==1)throw new Error("un seul segment de biais attendu : "+e.length);
  if(!/32,?\.?0°|32.0°/.test(e[0].msg))throw new Error("l'angle devait être dit : "+e[0].msg);
  setCornerMode("free");
  if(runDrc().some(x=>/hors des huit sens/.test(x.msg)))
    throw new Error("en angle libre, c'est un choix : le contrôle se tait");
  setCornerMode("45");
  loadDoc(JSON.parse(keep),true);
});
/* Le V refermé d'une carte importée — la capture eCADSTAR : la diagonale
   retombe sur le bout de l'horizontale, à 45°. */
T("le DRC signale l'angle aigu",()=>{
  const keep=serialize();
  S.fps=[];S.vias=[];S.zones=[];
  S.tracks=[{l:0,net:"A",w:0.3,x1:0, y1:0,x2:10,y2:0},
            {l:0,net:"A",w:0.3,x1:10,y1:0,x2:4, y2:-6},      // 45° qui repart en arrière
            {l:0,net:"A",w:0.3,x1:4, y1:-6,x2:4, y2:-10}];   // 45° ouvert : 135°, rien à dire
  touch();
  try{
    const e=runDrc().filter(x=>/^Angle aigu/.test(x.msg));
    if(e.length!==1)throw new Error("un seul angle aigu attendu : "+e.length);
    if(!/45°/.test(e[0].msg)||e[0].x!==10||e[0].y!==0)
      throw new Error("l'angle et le point devaient être dits : "+JSON.stringify(e[0]));
    if(!reFindings("angle").some(x=>/^Angle aigu/.test(x.msg)))
      throw new Error("la page « Angle des pistes » devait compter l'angle aigu");
  }finally{loadDoc(JSON.parse(keep),true);}
});
T("découpe d'un segment (Alt+clic)",()=>{
  S.tracks=[{l:0,net:"T",w:0.3,x1:10,y1:10,x2:20,y2:10},
            {l:0,net:"T",w:0.3,x1:20,y1:10,x2:20,y2:20}];
  S.vias=[];touch();
  const a=S.tracks[0], n=S.tracks.length;
  clearSel();S.sel.tracks.add(a);
  const pt={x:(a.x1+a.x2)/2,y:(a.y1+a.y2)/2};
  fire("pointerdown",Object.assign(sc(pt.x,pt.y),{altKey:true}));
  fire("pointerup",sc(pt.x,pt.y));
  if(S.tracks.length!==n+1)throw new Error("un segment aurait dû naître");
  if(Math.abs(a.x2-pt.x)>1e-6)throw new Error("le segment d'origine devait s'arrêter au point");
});
T("segment réduit à un point : supprimé",()=>{
  const n=S.tracks.length, t=S.tracks[0];
  clearSel();S.sel.tracks.add(t);
  fire("pointerdown",sc(t.x2,t.y2));
  fire("pointermove",sc(t.x1,t.y1));
  fire("pointerup",sc(t.x1,t.y1));
  if(S.tracks.length!==n-1)throw new Error("le segment nul devait disparaître");
});
T("opérations sur tout le net",()=>{
  S.tracks=[];touch();
  for(let i=0;i<4;i++)S.tracks.push({l:0,net:"BUS",w:0.3,x1:i*5,y1:0,x2:i*5+4,y2:0});
  S.vias.push({x:2,y:0,d:0.8,drill:0.4,a:0,b:1,net:"BUS"});
  touch();
  selectNetRouting("BUS");
  if(S.sel.tracks.size!==4||S.sel.vias.size!==1)throw new Error("sélection du net incomplète");
  deleteNetRouting("BUS");
  if(S.tracks.length||S.vias.length)throw new Error("le net devait être dérouté");
});
T("couches de masque et de pâte",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();
  setCuCount(2);
  S.board={x:0,y:0,w:40,h:30};
  const cms=mkFp("R1","10k","0603",2);            // puce : pastilles CMS dessus
  cms.style="chip";cms.x=10;cms.y=10;cms.nets={1:"N1",2:"GND"};
  const dip=mkFp("U1","NE555","DIP-8",8);         // DIP : trous traversants
  dip.style="dip";dip.x=25;dip.y=15;dip.nets={1:"GND",8:"+5V"};
  const bot=mkFp("C1","100n","0603",2);
  bot.style="chip";bot.side=1;bot.x=10;bot.y=22;bot.nets={1:"GND",2:"+5V"};
  S.fps.push(cms,dip,bot);touch();
  const mT=maskOpenings(0), mB=maskOpenings(1);
  if(mT.length!==2+8)throw new Error("masque dessus : 10 ouvertures attendues, "+mT.length);
  if(mB.length!==2+8)throw new Error("masque dessous : 10 attendues, "+mB.length);
  const pT=pasteOpenings(0), pB=pasteOpenings(1);
  if(pT.length!==2)throw new Error("pâte dessus : seules les 2 pastilles CMS, "+pT.length);
  if(pB.length!==2)throw new Error("pâte dessous : les 2 pastilles de C1, "+pB.length);
  if(pT.some(o=>o.q.drill>0))throw new Error("pas de pâte dans un trou métallisé");
  // les vias suivent le réglage de recouvrement
  S.vias.push({x:20,y:20,d:0.8,drill:0.4,a:0,b:1,net:"GND"});touch();
  S.rule.viaFinish="tented";
  if(maskOpenings(0).length!==10)throw new Error("via recouvert : pas d'ouverture");
  S.rule.viaFinish="open";
  if(maskOpenings(0).length!==11)throw new Error("via ouvert : une ouverture de plus");
  for(const k of ["tented","plugged","filled"]){
    S.rule.viaFinish=k;
    if(!viaTented())throw new Error(k+" : le masque devrait rester fermé");
    if(maskOpenings(0).length!==10)throw new Error(k+" : ouverture de trop");
  }
  S.rule.viaFinish="tented";
  // dilatation effective
  S.rule.mask=0.06;
  if(Math.abs(maskOpenings(0)[0].grow-0.06)>1e-9)throw new Error("dilatation non appliquée");
});

if(require.main===module)require("./commun.js").fin();
