"use strict";
/* ==========================================================================
   Éditeur PCB — rendu
   Canevas, empilage, remplissage des zones mis en cache, calques techniques.
   ========================================================================== */

/* ==========================================================================
   Rendu
   ========================================================================== */
const cv=$("board"), ctx=cv.getContext("2d");
function resize(){
  const r=cv.parentElement.getBoundingClientRect(), dpr=window.devicePixelRatio||1;
  cv.width=Math.round(r.width*dpr);cv.height=Math.round(r.height*dpr);
  cv.style.width=r.width+"px";cv.style.height=r.height+"px";
  if(typeof cvRectPerime==="function")cvRectPerime();     // le canevas a pu bouger (05-tools.js)
  draw();
}
/* Pas réellement affiché : trop serrée à l'écran, la grille devient un aplat.
   On n'en trace alors qu'une case sur deux, sur cinq… et c'est cette case-là,
   celle que l'œil voit, que le pied de page annonce. */
function gridShownStep(){
  let w=S.grid>0?S.grid:0.5;
  /* On élargit par 2, sauf au passage de 2 où l'on prend 2,5 : la case tracée
     grimpe alors l'échelle 1 · 2 · 5 · 10 du pas de départ. Doubler à chaque
     fois annonçait des cases de 1,6 puis 3,2 mm à partir d'un pas de 0,1 —
     personne ne compte en 1,6 mm, et la case ne retombait jamais sur le
     millimètre. Un pas impérial garde de même ses multiples : 1,27 puis 2,54
     puis 5,08 mm. */
  for(let i=0;i<20&&w*S.scale<7;i++){
    const d=Math.pow(10,Math.floor(Math.log10(w)+1e-9)), m=w/d;
    w=r3(w*(m>=1.5&&m<2.2?2.5:2));
  }
  return w;
}
/* Ce que l'œil voit d'abord — la case tracée — puis, quand le zoom a forcé à
   n'en tracer qu'une sur deux ou sur cinq, le pas d'accrochage réel. */
function gridLabel(){
  const w=gridShownStep();
  return "1 carré = "+String(r3(w)).replace(".",",")+" mm"+
         (w!==S.grid?" · pas "+String(r3(S.grid)).replace(".",",")+" mm":"");
}
function updateGridInfo(){
  const b=$("fGrid");
  if(!b)return;
  const w=gridShownStep();
  b.textContent=gridLabel();
  b.parentElement.title="Accrochage : "+String(r3(S.grid)).replace(".",",")+" mm"+
    (w!==S.grid?"\nÀ ce niveau de zoom, une case affichée en vaut plusieurs.":"");
  const sel=$("selGrid");
  if(sel&&parseFloat(sel.value)!==S.grid)sel.value=String(S.grid);
  const rg=$("rGrid");
  if(rg&&parseFloat(rg.value)!==S.grid)rg.value=String(S.grid);
}
function gridPass(c,w,h,step,col,maj){
  // la grille part de l'origine utilisateur, pas du zéro absolu
  const o=w2s(S.origin.x,S.origin.y);
  const x0=((o.x%step)+step)%step, y0=((o.y%step)+step)%step;
  c.lineWidth=1;c.strokeStyle=col;c.beginPath();
  for(let x=x0;x<w;x+=step){c.moveTo(Math.round(x)+.5,0);c.lineTo(Math.round(x)+.5,h);}
  for(let y=y0;y<h;y+=step){c.moveTo(0,Math.round(y)+.5);c.lineTo(w,Math.round(y)+.5);}
  c.stroke();
  const big=step*5;
  const bx=((o.x%big)+big)%big, by=((o.y%big)+big)%big;
  c.strokeStyle=maj;c.beginPath();
  for(let x=bx;x<w;x+=big){c.moveTo(Math.round(x)+.5,0);c.lineTo(Math.round(x)+.5,h);}
  for(let y=by;y<big+h;y+=big){c.moveTo(0,Math.round(y)+.5);c.lineTo(w,Math.round(y)+.5);}
  c.stroke();
}
/* Le contour de carte, en pixels écran : c'est le repère où se trace la grille,
   pour que ses traits gardent leur épaisseur d'un pixel à tout zoom. */
function boardClipPx(c){
  const P=boardPoly();
  if(!P||P.length<3)return false;
  c.beginPath();
  for(let i=0;i<P.length;i++){
    const q=w2s(P[i].x,P[i].y);
    if(i)c.lineTo(q.x,q.y);else c.moveTo(q.x,q.y);
  }
  c.closePath();
  for(const D of boardCutouts()){
    for(let i=0;i<D.length;i++){
      const q=w2s(D[i].x,D[i].y);
      if(i)c.lineTo(q.x,q.y);else c.moveTo(q.x,q.y);
    }
    c.closePath();
  }
  c.clip("evenodd");
  return true;
}
/* La grille passe PAR-DESSUS le substrat. Peinte dessous, la carte l'avalait :
   dès qu'on entrait dans le contour — là où l'on vise, justement — plus rien ne
   disait où tomberait le point suivant. Le substrat étant plus clair que le
   fond, ses lignes le sont d'autant : même quadrillage, deux teintes, et la
   lisibilité ne change pas au passage du bord. */
function drawGrid(c,w,h){
  if(!S.showGrid)return;
  const step=gridShownStep()*S.scale;
  if(step<7)return;
  gridPass(c,w,h,step,C_GRID,C_GRIDMAJ);
  c.save();
  if(boardClipPx(c))gridPass(c,w,h,step,C_GRID_S,C_GRIDMAJ_S);
  c.restore();
}
/* ordre de peinture : de la couche la plus lointaine à la plus proche, la
   couche active toujours en dernier pour rester lisible */
function layerOrder(){
  const a=[];
  if(S.flip)for(let i=0;i<S.cu;i++)a.push(i);
  else for(let i=S.cu-1;i>=0;i--)a.push(i);
  const r=a.filter(i=>i!==S.active);
  r.push(S.active);
  return r;
}
/* La face qu'on ne regarde pas (sérigraphie, masque, pâte) : vue de dessus,
   c'est le dessous, et inversement. « Face opposée » la laisse, l'atténue ou
   la retire, comme une carte qu'on tient vraiment dans la main. */
function faceAlpha(top){return top===!S.flip?1:[1,0.3,0][S.faceOpp|0];}
/* un dessin : sa couche affichée, sa face non masquée ; une couche sans face se voit des deux côtés */
function drwAlpha(d){const f=drwFace(d.layer);return !S.show[d.layer]?0:f<0?1:faceAlpha(!f);}
function layerAlpha(i){
  if(!S.cuL[i]||!S.cuL[i].vis)return 0;
  if(i===S.active||S.contrast===0)return 1;
  return S.contrast===1?0.34:0;
}
function netAlpha(net){
  if(!S.hlNet)return 1;
  return net===S.hlNet?1:0.28;
}
/* net que l'on suit du regard : celui du tracé en cours, sinon celui choisi
   dans la liste */
function focusNet(){return (S.route&&S.route.net)||S.hlNet||null;}

/* ---------- zones de cuivre ----------
   Le remplissage d'une couche (toutes ses zones) est calculé une fois dans un
   canevas hors écran : le recalculer à chaque image coûterait bien trop cher.
   Le cache est invalidé par le compteur de version, et régénéré quand le zoom
   a suffisamment changé pour que la finesse ne suive plus.
   `fixe` ({res} en px/mm) : toute la couche à cette finesse, hors du cache et
   de la vue — l'animation 3D (41-animation-3d.js) en fait sa texture. */
const zoneCache=new Map();
/* La zone dont un objet prend l'isolement : celle sous son centre, sinon (centre
   dehors, cuivre dedans) la plus prioritaire d'un autre net dont la boîte touche
   la sienne — comme le Gerber (zoneEtrangereProcheZ), qui garde son z.isol. */
function zoneDegagement(l,x,y,b,net){
  const z=zoneAt(l,x,y);
  if(z)return z;
  let best=null;
  for(const o of S.zones){
    if(o.l!==l||o.larme||(o.net||"")===(net||"")||!o.pts||o.pts.length<3)continue;
    const zb=polyBBox(o.pts);
    if(zb.x2<b.x1||zb.x1>b.x2||zb.y2<b.y1||zb.y1>b.y2)continue;
    if(!best||zonePrio(o)>zonePrio(best))best=o;
  }
  return best;
}
function zoneCanvas(i,fixe){
  const zs=S.zones.filter(z=>z.l===i&&z.pts.length>=3);
  if(!zs.length)return null;
  let x1=1e9,y1=1e9,x2=-1e9,y2=-1e9;
  for(const z of zs){
    const b=zoneCalc(z).bb;
    x1=Math.min(x1,b.x1);y1=Math.min(y1,b.y1);
    x2=Math.max(x2,b.x2);y2=Math.max(y2,b.y2);
  }
  const pad=1;
  x1-=pad;y1-=pad;x2+=pad;y2+=pad;
  /* À fort zoom, seule la vue et une demi-vue de marge tout autour sont
     rastérisées : la carte entière à 20 px/mm coûtait une seconde à chaque
     palier de zoom. Le plan est refait quand la vue sort de cette région. */
  const v=fixe?null:VUE_MONDE;
  const vx1=v?Math.max(x1,v.x1):x1, vy1=v?Math.max(y1,v.y1):y1;
  const vx2=v?Math.min(x2,v.x2):x2, vy2=v?Math.min(y2,v.y2):y2;
  if(v){
    const mx=(v.x2-v.x1)/2, my=(v.y2-v.y1)/2;
    x1=Math.max(x1,v.x1-mx);y1=Math.max(y1,v.y1-my);
    x2=Math.min(x2,v.x2+mx);y2=Math.min(y2,v.y2+my);
    if(x2<=x1||y2<=y1)return null;
  }
  /* La résolution suit l'écran (pixels réels, dpr compris) : plafonnée à
     20 px/mm, l'image du plan était agrandie quatre fois à fort zoom et ses
     bords bavaient. Le budget de 6 Mpx par couche borne la mémoire. */
  const dpr=(typeof window!=="undefined"&&window.devicePixelRatio)||1;
  const res=fixe?fixe.res:Math.max(3,Math.min(S.scale*Math.max(2,dpr),Math.sqrt(6e6/((x2-x1)*(y2-y1)))));
  const old=zoneCache.get(i);
  const couvre=o=>vx1>=o.x&&vy1>=o.y&&vx2<=o.x+o.w&&vy2<=o.y+o.h;
  /* l'analyse fine arrive après coup sur une grosse carte : le plan est refait
     quand elle apporte le cuivre mort à retirer */
  if(!fixe)conn();                         // l'analyse fine, tout de suite sur une petite carte
  const connFin=!!(_conn&&_connVer===S.ver&&_connExact);
  if(!fixe&&old&&old.ver===S.ver&&old.fin===connFin&&old.res>=res*0.85&&old.res<=res*2.5&&couvre(old))return old;
  /* En plein geste (boîtier tiré, extrémité étirée, vue qui glisse), l'ancien
     plan reste : le recalcul coûte des centaines de millisecondes sur une
     grosse carte, il attend que le geste se pose. */
  if(!fixe&&old&&typeof drag!=="undefined"&&drag&&drag.moved)return old;
  const W=Math.max(1,Math.ceil((x2-x1)*res)), H=Math.max(1,Math.ceil((y2-y1)*res));
  if(W*H>36e6)return null;                     // garde-fou mémoire
  const o=document.createElement("canvas");o.width=W;o.height=H;
  const c=o.getContext("2d");
  c.setTransform(res,0,0,res,-x1*res,-y1*res);
  const col=layerColor(i);
  c.fillStyle=col;
  for(const z of zs){
    const b=zoneCalc(z).bb;
    if(b.x2<x1||b.x1>x2||b.y2<y1||b.y1>y2)continue;   // hors de la région
    zoneFill(c,z);
  }
  if(typeof zonesHachurer==="function")zonesHachurer(c,zs,i);                    // les mailles d'une zone hachurée (47-zones.js)
  /* le cuivre s'arrête à la marge de bord, quoi qu'ait tracé la main */
  clipToBoard(c,x1,y1,x2,y2);

  /* dégagements : tout ce qui n'appartient pas à la zone qui le recouvre */
  /* l'écartement est celui de la zone qui recouvre l'objet, comme au Gerber :
     une couche peut porter des zones de classes différentes */
  const thermals=[];
  const sameNet=(x,y,net)=>{
    const z=zoneAt(i,x,y);
    return !!(z&&net&&z.net===net);
  };
  const zoneNetAt=(l,x,y)=>{const z=zoneAt(l,x,y);return z?z.net:"";};
  // ce qui tombe hors de la région rastérisée n'y laisse rien (marge : l'isolation)
  const hors=(a,b,c2,d,r)=>c2+r+2<x1||a-r-2>x2||d+r+2<y1||b-r-2>y2;
  c.strokeStyle="#000";c.fillStyle="#000";c.lineCap="round";c.lineJoin="round";
  for(const ct of cutsCuivre(!!fixe)){      // découpes du document et cuivre mort
    if(ct.l!==i||ct.pts.length<2)continue;
    c.beginPath();
    c.moveTo(ct.pts[0].x,ct.pts[0].y);
    for(let k=1;k<ct.pts.length;k++)c.lineTo(ct.pts[k].x,ct.pts[k].y);
    c.closePath();c.fill();
  }
  /* cuivre plus étroit que cuMin entre deux dégagements. D'un seul tracé : deux
     enveloppes voisines peintes à part laissaient entre elles un liseré
     d'anticrénelage, qui recollait les éclats au plan (toutes de même sens). */
  c.beginPath();
  for(const P of zoneLanieres(i)){
    c.moveTo(P[0].x,P[0].y);for(let k=1;k<P.length;k++)c.lineTo(P[k].x,P[k].y);c.closePath();
  }
  c.fill();
  c.lineWidth=2/res;c.stroke();        // un pixel de débord : plus de liseré le long d'un dégagement
  for(const t of S.tracks){
    if(t.l!==i)continue;
    const tb=trkBBox(t);
    if(hors(tb.x1,tb.y1,tb.x2,tb.y2,t.w))continue;
    const m=trkMid(t);
    if(sameNet(m.x,m.y,t.net))continue;
    c.lineWidth=t.w+2*clrZone(zoneDegagement(i,m.x,m.y,tb,t.net),t.net,"cu","trk");
    c.beginPath();trkPath(c,t);c.stroke();
  }
  for(const v of S.vias){
    if(i<v.a||i>v.b||hors(v.x,v.y,v.x,v.y,v.d))continue;
    const same=sameNet(v.x,v.y,v.net);
    c.beginPath();
    c.arc(v.x,v.y,same?v.drill/2:v.d/2+clrZone(zoneDegagement(i,v.x,v.y,{x1:v.x-v.d/2,y1:v.y-v.d/2,x2:v.x+v.d/2,y2:v.y+v.d/2},v.net),v.net,"cu","via"),0,Math.PI*2);
    c.fill();
  }
  for(const h of trousMonde()){       // trou NPTH : la zone choisie comme au Gerber (zoneDuTrou)
    const ax=axePercage(h);
    if(hors(Math.min(ax.x1,ax.x2),Math.min(ax.y1,ax.y2),Math.max(ax.x1,ax.x2),Math.max(ax.y1,ax.y2),ax.d))continue;
    const z=zoneDuTrou(i,h,zs);
    if(z===null)continue;
    c.beginPath();cheminPercage(c,h,classOf(z).clr);c.fill();
  }
  for(const fp of S.fps)
    for(const q of padsWorld(fp)){
      if(hors(q.x,q.y,q.x,q.y,Math.max(q.w,q.h))||!padLayers(fp,q).includes(i))continue;
      const same=sameNet(q.x,q.y,q.net);
      /* zone au cuivre du fichier : la pastille de son net y est déjà raccordée
         comme le fabricant l'a voulu — seul le trou se perce */
      /* liaison directe : le cuivre de la zone touche la pastille, seul le trou se perce */
      if(same&&(zoneFichier(zoneAt(i,q.x,q.y))||padLiaison(q,i)==="directe")){
        if(q.drill>0){c.beginPath();cheminPercage(c,q);c.fill();}
        continue;
      }
      const zq=zoneDegagement(i,q.x,q.y,{x1:q.x-q.w,y1:q.y-q.h,x2:q.x+q.w,y2:q.y+q.h},q.net);
      const qc=padSurCouche(q,i);
      if(!qc){                         // pas de cuivre sur cette couche : le trou seul
        if(q.drill>0){c.beginPath();cheminPercage(c,q,clrZone(zq,q.net,"cu","th",q));c.fill();}
        continue;
      }
      padFill(c,qc,same?ecartThermique(q,i):clrZone(zq,q.net,"cu",q.drill>0?"th":"smd",q));
      if(same)thermals.push(q);
      else if(q.drill>0){c.beginPath();cheminPercage(c,q,clrZone(zq,q.net,"cu","th",q));c.fill();}
    }
  /* liaisons thermiques : quatre bras par défaut, ou configuration personnalisée */
  c.globalCompositeOperation="source-over";
  c.fillStyle=col;
  if(typeof zonesPleinesPeindre==="function")zonesPleinesPeindre(c,zs,x1,y1,x2,y2);    // région pleine : son cuivre exact, sans dégagement (47-zones.js)
  for(const q of thermals){
    // padBras : un bras qui toucherait le cuivre d'un autre net n'est pas tracé
    for(const b of padBras(q,i).ok){
      c.save();c.translate(q.x,q.y);c.rotate(b.a);c.fillRect(0,-b.tw/2,b.len,b.tw);c.restore();
    }
    if(q.drill>0){
      c.save();c.globalCompositeOperation="destination-out";
      c.beginPath();cheminPercage(c,q);c.fill();c.restore();
    }
  }
  const rec={ver:S.ver,fin:connFin,res,cvs:o,x:x1,y:y1,w:W/res,h:H/res};
  if(!fixe)zoneCache.set(i,rec);
  return rec;
}
/* Trace le contour de la pastille dans le repère du canevas et laisse l'état
   sauvegardé : à l'appelant de peindre puis de restaurer. */
function padPath(c,q,grow){
  c.save();c.translate(q.x,q.y);c.rotate(q.rot);
  const g=grow||0;
  c.beginPath();
  if(q.shape==="circ")c.arc(0,0,Math.max(q.w,q.h)/2+g,0,Math.PI*2);
  else if(q.shape==="poly"&&Array.isArray(q.pts)&&q.pts.length>=3){
    const pts=polyOffset(q.pts,g);
    c.moveTo(pts[0].x,pts[0].y);
    for(let i=1;i<pts.length;i++)c.lineTo(pts[i].x,pts[i].y);
    c.closePath();
  }
  else if(q.shape==="chamfer"){
    // l'arête du chanfrein recule de g sur sa normale : le chanfrein grandit de g·(2−√2), pas de g
    const ch=(q.chamfer!=null?q.chamfer:padChamferVal(q))+g*(2-Math.SQRT2);
    const pts=padChamferPts(q.w+2*g,q.h+2*g,ch,q.chamferCorners);
    c.moveTo(pts[0].x,pts[0].y);
    for(let i=1;i<pts.length;i++)c.lineTo(pts[i].x,pts[i].y);
    c.closePath();
  }
  else{
    /* Les formes standard (rect, sharp, oval) selon le rayon des coins */
    const w=q.w+2*g, h=q.h+2*g, r=padRadius(q.shape,w,h);
    c.moveTo(-w/2+r,-h/2);
    c.arcTo(w/2,-h/2,w/2,h/2,r);c.arcTo(w/2,h/2,-w/2,h/2,r);
    c.arcTo(-w/2,h/2,-w/2,-h/2,r);c.arcTo(-w/2,-h/2,w/2,-h/2,r);
    c.closePath();
  }
}
function padFill(c,q,grow,color){
  padPath(c,q,grow);
  if(color)c.fillStyle=color;
  c.fill();
  c.restore();
}
function padOutline(c,q,color,lw){
  padPath(c,q,0);
  c.strokeStyle=color;c.lineWidth=lw;
  c.stroke();
  c.restore();
}
function polyPath(c,pts){
  if(!pts||pts.length<2)return;
  c.moveTo(pts[0].x,pts[0].y);
  for(let i=1;i<pts.length;i++)c.lineTo(pts[i].x,pts[i].y);
  c.closePath();
}
/* Rogne ce qui a été peint au contour de carte, marge de bord comprise : on
   efface l'extérieur du polygone, puis on mange une bande au trait le long du
   bord. Le même traitement sert au rendu et à l'analyse des îlots. */
function clipToBoard(c,x1,y1,x2,y2){
  const P=boardPoly(), m=S.rule.edge;
  c.globalCompositeOperation="destination-out";
  c.beginPath();
  c.rect(x1-1,y1-1,(x2-x1)+2,(y2-y1)+2);
  polyPath(c,P);
  c.fill("evenodd");
  /* les découpes : vidées, puis leur marge rognée de la même bande */
  const D=boardCutouts();
  if(D.length){
    c.beginPath();for(const d of D)polyPath(c,d);c.fill();
  }
  if(m>0){
    c.beginPath();polyPath(c,P);for(const d of D)polyPath(c,d);
    c.lineWidth=2*m;c.lineJoin="round";c.lineCap="round";
    c.strokeStyle="#000";c.stroke();
  }
}
/* Substrat et contour se peignent en deux temps : la grille se glisse entre
   les deux. Tracée après le contour, elle en entaillait le trait à chaque
   croisement. */
function drawSub(c){
  const P=boardPoly();
  c.fillStyle=C_SUB;
  c.beginPath();polyPath(c,P);
  for(const d of boardCutouts())polyPath(c,d);
  c.fill("evenodd");
}
function drawBoard(c){
  const P=boardPoly();
  if(S.show.edge){
    c.strokeStyle=S.sel.edge?C_SEL:C_EDGE;
    c.lineWidth=px(S.sel.edge?2:1.6);
    c.beginPath();polyPath(c,P);c.stroke();
    /* les découpes intérieures : le même trait, elles aussi sont fraisées */
    for(const d of boardCutouts()){
      const sel=S.sel.decoupes&&S.sel.decoupes.has(d);
      c.strokeStyle=sel?C_SEL:C_EDGE;c.lineWidth=px(sel?2:1.6);
      c.beginPath();polyPath(c,d);c.stroke();
      if(sel){
        c.fillStyle=C_SEL;
        for(const p of d){c.beginPath();c.arc(p.x,p.y,px(3.5),0,Math.PI*2);c.fill();}
      }
    }
    c.strokeStyle="rgba(230,232,236,.20)";c.lineWidth=px(1);
    c.setLineDash([px(5),px(4)]);
    c.beginPath();polyPath(c,P);c.stroke();      // rappel visuel de la marge
    c.setLineDash([]);
    if(S.sel.edge){
      c.fillStyle=C_SEL;
      for(const p of P){c.beginPath();c.arc(p.x,p.y,px(3.5),0,Math.PI*2);c.fill();}
    }
  }
}
function drawOrigin(c){
  const o=S.origin, r=px(9);
  c.strokeStyle="#f2c744";c.lineWidth=px(1.4);
  c.beginPath();c.arc(o.x,o.y,r*0.55,0,Math.PI*2);c.stroke();
  c.beginPath();
  c.moveTo(o.x-r,o.y);c.lineTo(o.x+r,o.y);
  c.moveTo(o.x,o.y-r);c.lineTo(o.x,o.y+r);
  c.stroke();
  if(S.scale>3)TXT(c,"0,0",o.x+px(20),o.y-px(10),px(11),"#f2c744");
}
function drawEdgeDraft(c){
  const Z=S.edgeDraft;
  if(!Z||!Z.pts.length)return;
  const pts=Z.pts.concat(Z.cur?[Z.cur]:[]);
  c.strokeStyle=C_EDGE;c.lineWidth=px(1.8);c.setLineDash([px(7),px(4)]);
  c.beginPath();
  c.moveTo(pts[0].x,pts[0].y);
  for(let k=1;k<pts.length;k++)c.lineTo(pts[k].x,pts[k].y);
  c.stroke();c.setLineDash([]);
  if(pts.length>2){
    c.globalAlpha=0.12;c.fillStyle=C_EDGE;
    c.beginPath();
    c.moveTo(pts[0].x,pts[0].y);
    for(let k=1;k<pts.length;k++)c.lineTo(pts[k].x,pts[k].y);
    c.closePath();c.fill();c.globalAlpha=1;
  }
  c.fillStyle=C_EDGE;
  for(const p of Z.pts){c.beginPath();c.arc(p.x,p.y,px(2.6),0,Math.PI*2);c.fill();}
  c.strokeStyle=C_SEL;c.lineWidth=px(1.6);
  c.beginPath();c.arc(Z.pts[0].x,Z.pts[0].y,px(6),0,Math.PI*2);c.stroke();
}
/* La sélection s'annonce par un halo posé sous le cuivre. Une bande tracée
   à l'intérieur de la piste, comme avant, masquait son axe : sur un segment
   presque — mais pas tout à fait — droit, cet axe traverse la largeur du
   cuivre et le trait de sélection semblait alors dériver le long du bord.
   Or c'est justement l'axe qu'on regarde pour juger du centrage. */
/* Un segment se peint d'un bout rond, et deux segments bout à bout se
   recouvrent donc au coude. Peints l'un après l'autre, ils y déposent deux fois
   l'encre : la couture se voit comme un cran en travers de la piste, d'autant
   plus net que la couche est en retrait ou le net en veille — le halo de
   sélection, lui, passait carrément au travers. Réunis dans le même chemin, ils
   ne sont peints qu'une fois : la ligne est continue, coupée ou non. */
function strokeRuns(c,segs){
  c.beginPath();
  for(const t of segs)trkPath(c,t);
  c.stroke();
}
function drawTracks(c,i,a){
  c.lineCap="round";c.lineJoin="round";
  const col=layerColor(i);
  // un lot par largeur (et par transparence pour le cuivre) : le pinceau ne
  // sait faire qu'une largeur à la fois
  const halo=new Map(), cu=new Map(), rouge=new Map();
  const lot=(m,k)=>{let v=m.get(k);if(!v)m.set(k,v=[]);return v;};
  // les liaisons à re-router après un déplacement (`25-liens.js`)
  const marque=new Set();
  for(const g of (S.aRerouter||[]))for(const t of g.trk)marque.add(t);
  for(const t of S.tracks){
    if(t.l!==i)continue;
    // hors de la vue, comme les pastilles et les vias : rien à tracer
    const b=trkBBox(t);
    if(horsVue(b.x1-t.w,b.y1-t.w,b.x2+t.w,b.y2+t.w))continue;
    if(S.sel.tracks.has(t))lot(halo,t.w).push(t);
    if(marque.has(t))lot(rouge,t.w).push(t);
    lot(cu,t.w+"|"+netAlpha(t.net)).push(t);
  }
  c.globalAlpha=a*0.55;c.strokeStyle=C_SEL;
  for(const [w,segs] of halo){c.lineWidth=w+px(3.4);strokeRuns(c,segs);}
  c.globalAlpha=a*0.8;c.strokeStyle=C_ERR;
  for(const [w,segs] of rouge){c.lineWidth=w+px(4);strokeRuns(c,segs);}
  c.strokeStyle=col;
  for(const [k,segs] of cu){
    const s=k.split("|");
    c.globalAlpha=a*(+s[1]);c.lineWidth=+s[0];
    strokeRuns(c,segs);
  }
  c.globalAlpha=1;
}
/* Comme le cuivre traversant, la pastille SMD est peinte AVANT les pistes de sa
   couche. Peinte par-dessus, elle avalait la fin de la piste : arrivée au centre
   ou arrêtée de travers au bord, on voyait la même chose — un trait qui disparaît
   sous le rectangle. Elle reste peinte après les zones, donc lisible sous un
   plan ; sous la piste qui la rejoint, c'est le cuivre autour du trait qui donne
   sa forme — un contour serait de la couleur de la piste et n'apprendrait rien. */
function drawSmdPads(c,i,a){
  const col=layerColor(i);
  for(const fp of S.fps){
    for(const q of padsWorld(fp)){
      if(q.drill>0||padHorsVue(q))continue;
      if(padLayers(fp,q)[0]!==i)continue;
      c.globalAlpha=a*netAlpha(q.net);
      padFill(c,q,0,col);
    }
  }
  c.globalAlpha=1;
}
/* Cuivre traversant et cuivre des vias : peints AVANT les pistes.
   Peints par-dessus, ils avalaient la fin de la piste, et l'on ne pouvait plus
   voir si elle rejoignait vraiment le centre de la pastille : ce qui sortait de
   l'anneau, centré ou de travers, avait la même allure. Le contour et le
   perçage, eux, repassent au-dessus (drawThruMarks / drawViaMarks) pour que la
   pastille reste reconnaissable sous un plan ou une piste de passage. */
function drawThruPads(c){
  for(const fp of S.fps)
    for(const q of padsWorld(fp)){
      if(!(q.drill>0)||padHorsVue(q))continue;
      c.globalAlpha=netAlpha(q.net);
      padFill(c,q,0,C_THRU);
    }
  c.globalAlpha=1;
}
function drawThruMarks(c){
  for(const fp of S.fps)
    for(const q of padsWorld(fp)){
      if(!(q.drill>0)||padHorsVue(q))continue;
      c.globalAlpha=netAlpha(q.net);
      padOutline(c,q,C_THRU,px(1.2));
      c.fillStyle=C_DRILL;
      c.beginPath();cheminPercage(c,q);c.fill();
    }
  c.globalAlpha=1;
}
/* Les vias traversants par lot de transparence : des milliers d'arcs en un
   seul remplissage. Les borgnes, rares et bicolores, restent un par un. */
function lotsVias(){
  const lots=new Map();
  for(const v of S.vias){
    if(horsVue(v.x-v.d,v.y-v.d,v.x+v.d,v.y+v.d))continue;
    const k=(v.a===0&&v.b===S.cu-1?"T":"B")+netAlpha(v.net);
    let l=lots.get(k);if(!l)lots.set(k,l=[]);
    l.push(v);
  }
  return lots;
}
function arcsVias(c,vs,r){
  c.beginPath();
  for(const v of vs){const q=r(v);c.moveTo(v.x+q,v.y);c.arc(v.x,v.y,q,0,Math.PI*2);}
}
function drawVias(c){
  for(const [k,vs] of lotsVias()){
    if(k[0]!=="T")continue;
    c.globalAlpha=+k.slice(1);c.fillStyle=C_THRU;
    arcsVias(c,vs,v=>v.d/2);c.fill();
  }
  for(const v of S.vias){
    if((v.a===0&&v.b===S.cu-1)||horsVue(v.x-v.d,v.y-v.d,v.x+v.d,v.y+v.d))continue;
    c.globalAlpha=netAlpha(v.net);
    c.fillStyle=layerColor(v.a);
    c.beginPath();c.arc(v.x,v.y,v.d/2,0,Math.PI*2);c.fill();
    // via borgne : anneau bicolore, de a vers b
    c.strokeStyle=layerColor(v.b);c.lineWidth=v.d*0.22;
    c.beginPath();c.arc(v.x,v.y,v.d/2-v.d*0.11,0,Math.PI*2);c.stroke();
  }
  c.globalAlpha=1;
}
function drawViaMarks(c){
  c.lineWidth=px(1.2);
  for(const [k,vs] of lotsVias()){
    c.globalAlpha=+k.slice(1);
    if(k[0]==="T"){c.strokeStyle=C_THRU;arcsVias(c,vs,v=>v.d/2);c.stroke();}
    else for(const v of vs){            // borgne : l'anneau à la couleur de sa couche d'arrivée
      c.strokeStyle=layerColor(v.b);
      c.beginPath();c.arc(v.x,v.y,v.d/2,0,Math.PI*2);c.stroke();
    }
    c.fillStyle=C_DRILL;arcsVias(c,vs,v=>v.drill/2);c.fill();
  }
  c.globalAlpha=1;c.strokeStyle=C_SEL;c.lineWidth=px(1.6);
  for(const v of S.sel.vias){
    c.beginPath();c.arc(v.x,v.y,v.d/2+px(2),0,Math.PI*2);c.stroke();
  }
  c.globalAlpha=1;
}
/* Les ouvertures de masque rangées par case de 5 mm, une fois par image :
   `silkContour` passait toute la liste pour chaque boîtier (78 % de l'image
   à 800 boîtiers). Rend la fonction qui donne celles d'un cadre, dans l'ordre
   de la liste ; une ouverture géante (plus de 400 cases) est toujours rendue. */
function ouvParCase(ouv,w){
  const G=new Map(), gros=[], k=v=>Math.floor(v/5);
  ouv.forEach((o,i)=>{
    const R=Math.hypot(o.q.w,o.q.h)/2+(o.grow||0)+w;
    const ax=k(o.q.x-R), bx=k(o.q.x+R), ay=k(o.q.y-R), by=k(o.q.y+R);
    if(!((bx-ax+1)*(by-ay+1)<=400)){gros.push(i);return;}
    for(let x=ax;x<=bx;x++)for(let y=ay;y<=by;y++){
      const c=x+"|"+y;let a=G.get(c);if(!a)G.set(c,a=[]);a.push(i);}
  });
  return (x1,y1,x2,y2)=>{
    if(!((k(x2)-k(x1)+1)*(k(y2)-k(y1)+1)<=1e4))return ouv;   // boîtier démesuré : la liste entière
    const s=new Set(gros);
    for(let x=k(x1);x<=k(x2);x++)for(let y=k(y1);y<=k(y2);y++)for(const i of G.get(x+"|"+y)||[])s.add(i);
    return [...s].sort((a,b)=>a-b).map(i=>ouv[i]);
  };
}
function drawSilk(c){
  const OUV=[null,null], ouvDe=f=>OUV[f]||(OUV[f]=ouvParCase(maskOpenings(f),0.15));
  for(const fp of S.fps){
    const top=!fp.side;
    const sel=S.sel.fps.has(fp.id);
    const bb=bodyOf(fp), rr=Math.max(-bb.x1,bb.x2,-bb.y1,bb.y2)*1.5+3+
      Math.hypot(fp.refOffX||0,fp.refOffY||0,fp.valOffX||0,fp.valOffY||0);
    if(horsVue(fp.x-rr,fp.y-rr,fp.x+rr,fp.y+rr))continue;
    /* La sélection se voit même sérigraphie masquée (« Cuivre seul ») : sur une
       carte importée et routée, le contour pointillé seul se perdait dans le
       cuivre, alors chaque pastille du boîtier pris est cernée. */
    if(sel)for(const q of padsWorld(fp))padOutline(c,q,C_SEL,px(1.6));
    const fa=sel?1:faceAlpha(top);
    if(!(top?S.show.silkT:S.show.silkB)&&!sel||!fa)continue;
    const T=fpXform(fp), b=bodyOf(fp);
    const pts=[T(b.x1,b.y1),T(b.x2,b.y1),T(b.x2,b.y2),T(b.x1,b.y2)];
    /* Sérigraphie automatique coupée (carte importée : sa vraie sérigraphie
       est dans les dessins) : ni contour, ni point de broche 1 imprimés. Le
       contour ne revient qu'en pointillés à la sélection, pour voir ce qu'on
       tient, et le repère passe en gris — le gris de ce qui ne s'imprime pas. */
    const auto=fp.silk!==false;
    c.globalAlpha=(S.hlNet?0.55:1)*fa;
    c.strokeStyle=sel?C_SEL:(top?C_SILK_T:C_SILK_B);
    c.lineWidth=px(1.2);
    // le contour imprimé, rogné autour des pastilles comme dans le Gerber (silkContour)
    if(auto){
      c.beginPath();
      const xs=pts.map(p=>p.x), ys=pts.map(p=>p.y);
      for(const s of silkContour(fp,ouvDe(fp.side?1:0)(Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)),0.15)){c.moveTo(s[0],s[1]);c.lineTo(s[2],s[3]);}
      c.stroke();
    }
    c.beginPath();
    c.moveTo(pts[0].x,pts[0].y);
    for(let i=1;i<4;i++)c.lineTo(pts[i].x,pts[i].y);
    c.closePath();
    if(sel&&!auto){c.setLineDash([px(4),px(3)]);c.stroke();c.setLineDash([]);}
    if(sel){
      c.fillStyle="rgba(138,240,255,.10)";c.fill();
    }
    /* Repère de broche 1 : le point de sérigraphie, tel qu'il sortira sur le
       film — même place, même diamètre. L'écran montrait un anneau large
       autour de la pastille, qui n'existait dans aucun fichier et masquait le
       cuivre ; ce qu'on voit est maintenant ce qui sera imprimé. */
    const mk=auto&&(top?S.show.silkT:S.show.silkB)?fpMark(fp):null;
    if(mk){
      const w=T(mk.x,mk.y);
      c.fillStyle=sel?C_SEL:(top?C_SILK_T:C_SILK_B);
      c.beginPath();c.arc(w.x,w.y,mk.d/2,0,Math.PI*2);c.fill();
    }
    // le repère, avec les traits du Gerber (textStrokes) : ce qu'on voit est ce qui sera imprimé
    const tr = fpTextPos(fp).ref;
    c.strokeStyle = sel?C_SEL:(!tr.imprime?"#9aa3b0":(top?C_SILK_T:C_SILK_B));
    if(!tr.imprime&&!sel)c.globalAlpha*=0.3;         // pâle : ne s'imprime pas
    c.lineWidth = Math.max(tr.w, px(1)); c.lineCap = "round"; c.lineJoin = "round";
    c.beginPath();
    for(const P of textStrokes(fp.ref,tr.x,tr.y,tr.size,!top,tr.rot)){
      c.moveTo(P[0].x,P[0].y);
      for(let k=1;k<P.length;k++)c.lineTo(P[k].x,P[k].y);
    }
    c.stroke();
    c.globalAlpha=(S.hlNet?0.55:1)*fa;
  }
  /* dessins de la carte et des empreintes, couche par couche */
  if(S.drawings){
    /* Les traits simples non sélectionnés partent en un lot par face et par
       largeur : une carte importée en compte des dizaines de milliers, et un
       trait = un save/stroke/restore la figeait. */
    const lots=new Map();
    for(const d of dessinsMonde()){
      const sel = !d.fp && S.sel.drawings && S.sel.drawings.has(d.id);
      const fa = sel ? 1 : drwAlpha(d);
      if(!fa)continue;
      const coul = DRW_COUL[d.layer];
      if(!sel&&d.shape!=="rect"&&d.shape!=="text"&&d.shape!=="poly"){
        const e=(d.width||0)/2, bb=drwBBox(d);
        if(horsVue(bb.x1-e,bb.y1-e,bb.x2+e,bb.y2+e))continue;
        const k=d.layer+"|"+(d.width||0.15);
        let p=lots.get(k);if(!p)lots.set(k,p=[]);
        p.push(d);
        continue;
      }
      c.save();
      c.lineCap = "round";
      c.lineJoin = "round";
      const isRect = d.shape === "rect";
      const isText = d.shape === "text";
      if(d.shape === "poly"){
        c.globalAlpha = (S.hlNet ? 0.55 : 1) * fa;
        c.fillStyle = sel ? C_SEL : coul;
        c.beginPath();
        for(const P of [d.pts].concat(d.trous||[])){
          c.moveTo(P[0].x,P[0].y);
          for(let k=1;k<P.length;k++)c.lineTo(P[k].x,P[k].y);
          c.closePath();
        }
        c.fill("evenodd");
        c.restore();
        continue;
      }
      if(isText){
        const mirror = drwMiroir(d);   // miroir du fichier ; la vue dessous retourne déjà tout le canevas
        const strokes = (typeof textStrokes === "function")
          ? textStrokes(d.text != null ? d.text : "TEXT", d.x1, d.y1, d.size || d.height || 1.5, mirror, d.rot || 0)
          : [];
        if(sel){
          c.strokeStyle = C_SEL;
          c.lineWidth = Math.max(d.width || 0.15, px(2)) + px(3);
          c.globalAlpha = 0.4;
          for(const poly of strokes){
            if(poly.length < 2) continue;
            c.beginPath();
            c.moveTo(poly[0].x, poly[0].y);
            for(let k = 1; k < poly.length; k++) c.lineTo(poly[k].x, poly[k].y);
            c.stroke();
          }
        }
        c.globalAlpha = (S.hlNet ? 0.55 : 1) * fa;
        c.strokeStyle = sel ? C_SEL : coul;
        c.lineWidth = Math.max(d.width || 0.15, px(1));
        for(const poly of strokes){
          if(poly.length < 2) continue;
          c.beginPath();
          c.moveTo(poly[0].x, poly[0].y);
          for(let k = 1; k < poly.length; k++) c.lineTo(poly[k].x, poly[k].y);
          c.stroke();
        }
        if(sel){
          c.save();
          c.strokeStyle = C_SEL;
          c.lineWidth = px(1);
          c.setLineDash([px(3), px(2)]);
          const L = String(d.text != null ? d.text : "TEXT").length;
          const h = d.size || d.height || 1.5;
          const hw = Math.max(0.5, (L * (5 * (h / 6))) / 2) + px(2);
          const hh = Math.max(0.5, h / 2) + px(2);
          c.translate(d.x1, d.y1);
          c.rotate((d.rot || 0) * Math.PI / 180);
          c.strokeRect(-hw, -hh, hw * 2, hh * 2);
          c.restore();
          c.fillStyle = C_SEL;
          const hr = px(3);
          c.beginPath(); c.arc(d.x1, d.y1, hr, 0, Math.PI * 2); c.fill();
        }
        c.restore();
        continue;
      }
      if(sel){
        c.strokeStyle = C_SEL;
        c.lineWidth = Math.max(d.width||0.15, px(2)) + px(3);
        c.globalAlpha = 0.4;
        if(isRect){
          const rx=Math.min(d.x1,d.x2), ry=Math.min(d.y1,d.y2);
          const rw=Math.abs(d.x2-d.x1), rh=Math.abs(d.y2-d.y1);
          c.strokeRect(rx, ry, rw, rh);
        }else{
          c.beginPath();
          drwTrait(c, d);
          c.stroke();
        }
      }
      c.globalAlpha = (S.hlNet ? 0.55 : 1) * fa;
      c.strokeStyle = sel ? C_SEL : coul;
      c.lineWidth = Math.max(d.width || 0.15, px(1));
      if(isRect){
        const rx=Math.min(d.x1,d.x2), ry=Math.min(d.y1,d.y2);
        const rw=Math.abs(d.x2-d.x1), rh=Math.abs(d.y2-d.y1);
        c.strokeRect(rx, ry, rw, rh);
      }else{
        c.beginPath();
        drwTrait(c, d);
        c.stroke();
      }
      if(sel){
        c.fillStyle = C_SEL;
        c.globalAlpha = 1;
        const hr = px(3.5);
        if(isRect){
          c.fillRect(d.x1-hr, d.y1-hr, hr*2, hr*2);
          c.fillRect(d.x2-hr, d.y1-hr, hr*2, hr*2);
          c.fillRect(d.x2-hr, d.y2-hr, hr*2, hr*2);
          c.fillRect(d.x1-hr, d.y2-hr, hr*2, hr*2);
        }else{
          c.beginPath(); c.arc(d.x1, d.y1, hr, 0, Math.PI*2); c.fill();
          c.beginPath(); c.arc(d.x2, d.y2, hr, 0, Math.PI*2); c.fill();
        }
      }
      c.restore();
    }
    c.save();
    c.lineCap="round";c.lineJoin="round";
    for(const [k,p] of lots){
      c.globalAlpha=(S.hlNet?0.55:1)*drwAlpha(p[0]);
      c.strokeStyle=DRW_COUL[p[0].layer];
      c.lineWidth=Math.max(+k.split("|")[1],px(1));
      c.beginPath();
      for(const d of p)drwTrait(c,d);
      c.stroke();
    }
    c.restore();
  }
  /* prévisualisation d'un aplat de sérigraphie */
  if(S.aplatDraft&&S.aplatDraft.pts.length){
    const Z=S.aplatDraft, pts=Z.pts.concat(Z.cur?[Z.cur]:[]);
    const top=!(S.flip||S.active===S.cu-1), col=top?C_SILK_T:C_SILK_B;
    c.save();
    c.beginPath();c.moveTo(pts[0].x,pts[0].y);
    for(let k=1;k<pts.length;k++)c.lineTo(pts[k].x,pts[k].y);
    if(pts.length>2){c.closePath();c.globalAlpha=0.35;c.fillStyle=col;c.fill();c.globalAlpha=1;}
    c.strokeStyle=col;c.lineWidth=px(1.5);c.setLineDash([px(4),px(3)]);c.stroke();c.setLineDash([]);
    c.fillStyle=col;
    for(const p of Z.pts){c.beginPath();c.arc(p.x,p.y,px(2.6),0,Math.PI*2);c.fill();}
    c.strokeStyle=C_SEL;c.lineWidth=px(1.6);
    c.beginPath();c.arc(Z.pts[0].x,Z.pts[0].y,px(6),0,Math.PI*2);c.stroke();
    c.restore();
  }
  /* prévisualisation du tracé de sérigraphie */
  if(S.silkDraft){
    c.save();
    c.lineCap = "round";
    c.lineJoin = "round";
    const top = (S.flip || S.active === S.cu - 1) ? false : true;
    c.strokeStyle = top ? C_SILK_T : C_SILK_B;
    c.lineWidth = px(1.5);
    c.setLineDash([px(4), px(3)]);
    if(S.silkShape === "rect"){
      const rx=Math.min(S.silkDraft.x1, S.silkDraft.x2), ry=Math.min(S.silkDraft.y1, S.silkDraft.y2);
      const rw=Math.abs(S.silkDraft.x2 - S.silkDraft.x1), rh=Math.abs(S.silkDraft.y2 - S.silkDraft.y1);
      c.strokeRect(rx, ry, rw, rh);
      c.fillStyle = top ? C_SILK_T : C_SILK_B;
      c.setLineDash([]);
      const hr = px(3);
      c.fillRect(S.silkDraft.x1-hr, S.silkDraft.y1-hr, hr*2, hr*2);
      c.fillRect(S.silkDraft.x2-hr, S.silkDraft.y2-hr, hr*2, hr*2);
    }else{
      c.beginPath();
      c.moveTo(S.silkDraft.x1, S.silkDraft.y1);
      c.lineTo(S.silkDraft.x2, S.silkDraft.y2);
      c.stroke();
      c.fillStyle = top ? C_SILK_T : C_SILK_B;
      c.setLineDash([]);
      c.beginPath(); c.arc(S.silkDraft.x1, S.silkDraft.y1, px(3), 0, Math.PI*2); c.fill();
      c.beginPath(); c.arc(S.silkDraft.x2, S.silkDraft.y2, px(3), 0, Math.PI*2); c.fill();
    }
    c.restore();
  }
  if(typeof dessinApercu==="function")dessinApercu(c);   // arc, cercle, cote en cours (49-dessin.js)
  if(typeof busApercu==="function")busApercu(c);
  if(typeof verrousDessiner==="function")verrousDessiner(c);   // cadenas des objets verrouillés (46-edition.js)         // bus en cours (51-bus.js)
  c.globalAlpha=1;
}
function TXT(c,t,x,y,size,col){
  c.save();
  c.translate(x,y);
  if(S.flip)c.scale(-1,1);
  c.fillStyle=col||"#fff";
  c.font="bold "+size+'px "Segoe UI",system-ui,sans-serif';
  c.textAlign="center";c.textBaseline="middle";
  c.fillText(String(t),0,0);
  c.restore();
}
/* Toutes les pastilles du net suivi reçoivent un halo : pendant un routage,
   savoir d'un coup d'œil où sont les points à relier change tout. */
function drawNetPads(c){
  const n=focusNet();
  if(!n)return;
  const col=netColor(n);
  for(const fp of S.fps)
    for(const q of padsWorld(fp)){
      if(q.net!==n)continue;
      const r=Math.max(q.w,q.h)/2+px(3.5);
      c.globalAlpha=0.22;c.fillStyle=col;
      c.beginPath();c.arc(q.x,q.y,r,0,Math.PI*2);c.fill();
      c.globalAlpha=1;c.strokeStyle=col;c.lineWidth=px(1.8);
      c.beginPath();c.arc(q.x,q.y,r,0,Math.PI*2);c.stroke();
    }
  c.globalAlpha=1;
}
function drawRats(c){
  if(!S.show.rats)return;
  const R=conn().rats, fn=focusNet();
  c.lineWidth=px(1);
  c.setLineDash([px(4),px(3)]);
  for(const r of R){
    const hl=fn&&r.net===fn;
    c.globalAlpha=fn?(hl?1:(S.hlNet?0.12:0.45)):0.75;
    c.strokeStyle=hl?netColor(r.net):C_RATS;
    if(hl)c.lineWidth=px(1.6);else c.lineWidth=px(1);
    c.beginPath();c.moveTo(r.x1,r.y1);c.lineTo(r.x2,r.y2);c.stroke();
  }
  c.setLineDash([]);c.globalAlpha=1;
}
/* TOUS LES MARQUEURS EN UN SEUL CHEMIN, et c'est ce qui rend l'éditeur
   utilisable sur une carte à demi routée. Ils portent tous le même trait :
   les poser un par un demandait deux `stroke()` chacun — trente-deux mille
   rasterisations par image sur les seize mille écarts que sort couramment une
   carte en cours de travail, soit une demi-seconde par redessin, donc par
   clic. Le rayon et les branches de la croix ne dépendent que du zoom, qui ne
   bouge pas pendant un dessin : ils se calculent une fois. Le `moveTo` avant
   chaque arc est ce qui empêche le chemin unique de relier un marqueur au
   suivant par un trait.

   CE QUI CHANGE À L'ÉCRAN, ET C'EST TOUT : là où la croix touche son cercle,
   les deux traits sont désormais peints d'une seule passe au lieu de deux, si
   bien que les pixels de bord n'y cumulent plus deux fois leur couverture. Le
   marqueur a le même rayon, la même croix et le même trait ; seul son
   anticrénelage y perd une sursaturation qui n'était qu'un artefact de la
   double passe. Vérifié à l'agrandissement : les deux versions se
   superposent. Le nombre de marqueurs, lui, ne bouge pas — ils sont TOUS
   peints, et c'est ce que promet le pied de la liste des écarts. */
function drawDrc(c){
  if(!S.show.drc||!S.drc.length)return;
  const r=px(9), b=px(6);
  c.strokeStyle=C_ERR;c.lineWidth=px(1.6);
  c.beginPath();
  for(const e of S.drc){
    if(e.info)continue;
    c.moveTo(e.x+r,e.y);c.arc(e.x,e.y,r,0,Math.PI*2);
    c.moveTo(e.x-b,e.y-b);c.lineTo(e.x+b,e.y+b);
    c.moveTo(e.x+b,e.y-b);c.lineTo(e.x-b,e.y+b);
  }
  c.stroke();
  /* l'écart choisi dans la fenêtre DRC : un anneau jaune autour du marqueur */
  const e=S.drcSel;
  if(e&&S.drc.indexOf(e)>=0){
    c.strokeStyle="#f2c744";c.lineWidth=px(2.4);
    c.beginPath();c.arc(e.x,e.y,px(16),0,Math.PI*2);c.stroke();
  }
}
function drawZones(c,i,a){
  /* les contours non sélectionnés : un seul tracé pointillé pour la couche */
  c.globalAlpha=a*0.5;c.strokeStyle=layerColor(i);c.lineWidth=px(1);
  c.setLineDash([px(5),px(4)]);
  c.beginPath();
  for(const z of S.zones){
    if(z.larme||z.l!==i||z.pts.length<2||S.sel.zones.has(z))continue;
    if(z.pts.length>=3){const b=zoneCalc(z).bb;if(horsVue(b.x1,b.y1,b.x2,b.y2))continue;}
    c.moveTo(z.pts[0].x,z.pts[0].y);
    for(let k=1;k<z.pts.length;k++)c.lineTo(z.pts[k].x,z.pts[k].y);
    c.closePath();
  }
  c.stroke();c.setLineDash([]);
  for(const z of S.sel.zones){
    if(z.l!==i||z.pts.length<2)continue;
    c.globalAlpha=a;c.strokeStyle=C_SEL;c.lineWidth=px(1.6);
    c.beginPath();
    c.moveTo(z.pts[0].x,z.pts[0].y);
    for(let k=1;k<z.pts.length;k++)c.lineTo(z.pts[k].x,z.pts[k].y);
    c.closePath();c.stroke();
    c.fillStyle=C_SEL;
    for(const p of z.pts){
      c.beginPath();c.arc(p.x,p.y,px(3.5),0,Math.PI*2);c.fill();
    }
  }
  for(const ct of S.cuts){
    if(ct.l!==i||ct.pts.length<2)continue;
    c.globalAlpha=a*0.6;
    c.strokeStyle="#000"; // Noir / Trou
    c.lineWidth=px(1);
    c.setLineDash([px(3),px(3)]);
    c.beginPath();
    c.moveTo(ct.pts[0].x,ct.pts[0].y);
    for(let k=1;k<ct.pts.length;k++)c.lineTo(ct.pts[k].x,ct.pts[k].y);
    c.closePath();c.stroke();
    c.setLineDash([]);
  }
  c.globalAlpha=1;
}
function drawZoneDraft(c){
  const Z=S.zoneDraft;
  if(!Z||!Z.pts.length)return;
  const col=layerColor(Z.l);
  const pts=Z.pts.concat(Z.cur?[Z.cur]:[]);
  c.strokeStyle=col;c.lineWidth=px(1.6);c.setLineDash([px(6),px(4)]);
  c.beginPath();
  c.moveTo(pts[0].x,pts[0].y);
  for(let k=1;k<pts.length;k++)c.lineTo(pts[k].x,pts[k].y);
  if(pts.length>2){
    c.globalAlpha=0.45;c.lineTo(pts[0].x,pts[0].y);
  }
  c.stroke();c.globalAlpha=1;c.setLineDash([]);
  if(pts.length>2){
    c.globalAlpha=0.16;c.fillStyle=col;
    c.beginPath();
    c.moveTo(pts[0].x,pts[0].y);
    for(let k=1;k<pts.length;k++)c.lineTo(pts[k].x,pts[k].y);
    c.closePath();c.fill();c.globalAlpha=1;
  }
  c.fillStyle=col;
  for(const p of Z.pts){c.beginPath();c.arc(p.x,p.y,px(2.6),0,Math.PI*2);c.fill();}
  // le premier point est la cible de fermeture : on le montre comme tel
  c.strokeStyle=C_SEL;c.lineWidth=px(1.6);
  c.beginPath();c.arc(Z.pts[0].x,Z.pts[0].y,px(6),0,Math.PI*2);c.stroke();
}
function drawCutDraft(c){
  const C=S.cutDraft;
  if(!C||!C.pts.length)return;
  const pts=C.pts.concat(C.cur?[C.cur]:[]);
  c.strokeStyle="#000";c.lineWidth=px(1.6);c.setLineDash([px(6),px(4)]);
  c.beginPath();
  c.moveTo(pts[0].x,pts[0].y);
  for(let k=1;k<pts.length;k++)c.lineTo(pts[k].x,pts[k].y);
  if(pts.length>2){c.globalAlpha=0.45;c.lineTo(pts[0].x,pts[0].y);}
  c.stroke();c.globalAlpha=1;c.setLineDash([]);
  c.fillStyle="#000";
  for(const p of C.pts){c.beginPath();c.arc(p.x,p.y,px(2.6),0,Math.PI*2);c.fill();}
  c.strokeStyle=C_SEL;c.lineWidth=px(1.6);
  c.beginPath();c.arc(C.pts[0].x,C.pts[0].y,px(6),0,Math.PI*2);c.stroke();
}
/* Le cuivre que le tracé en cours pousserait s'il se posait ici. Il n'existe
   encore nulle part — ni dans `S.tracks`, ni sur la carte — mais le montrer est
   toute la différence entre « pousser » et « avoir poussé » : on voit le voisin
   s'écarter pendant qu'on vise, et on peut renoncer avant de cliquer.
   Chaque ligne est peinte de la couleur de sa couche, en pointillé, pour qu'on
   la distingue du cuivre déjà posé qu'elle recouvre. */
function drawShove(c,sh){
  const R=sh||(S.route&&S.route.shove);
  if(!R||!R.lignes)return;
  c.lineCap="round";c.lineJoin="round";
  c.globalAlpha=0.8;c.setLineDash([px(3),px(3)]);
  for(const L of R.lignes){
    if(!L.pts||L.pts.length<2)continue;
    c.strokeStyle=layerColor(L.l);c.lineWidth=L.w;
    c.beginPath();
    c.moveTo(L.pts[0].x,L.pts[0].y);
    for(let k=1;k<L.pts.length;k++)c.lineTo(L.pts[k].x,L.pts[k].y);
    c.stroke();
  }
  for(const v of (R.vias||[])){
    if(!v)continue;
    c.strokeStyle=C_SEL;c.lineWidth=px(1.4);
    c.beginPath();c.arc(v.x,v.y,v.orig.d/2,0,Math.PI*2);c.stroke();
  }
  c.setLineDash([]);c.globalAlpha=1;
}
function drawRoute(c){
  const R=S.route;
  if(!R)return;
  drawShove(c);
  const col=layerColor(R.layer);
  c.lineCap="round";c.lineJoin="round";
  c.globalAlpha=0.85;
  /* d'un seul trait par couche et par largeur : sinon les coutures se voient ;
     un changement de couche peut changer la largeur (classWidth) */
  const lots=new Map();
  for(const s of R.done){
    const k=s.l+"|"+(s.w!=null?s.w:R.w);
    let v=lots.get(k);if(!v)lots.set(k,v=[]);v.push(s);
  }
  for(const [k,segs] of lots){
    const p=k.split("|");
    c.strokeStyle=layerColor(+p[0]);c.lineWidth=+p[1];
    strokeRuns(c,segs);
  }
  const clr=R.net?classOf(R.net).clr:0, bout=R.end||R.pt;
  if(clr>0){                          // l'isolation qu'il faut tenir autour de l'aperçu
    c.globalAlpha=0.16;c.strokeStyle=col;c.lineWidth=R.w+2*clr;
    strokeRuns(c,R.preview);
    c.globalAlpha=0.85;
  }
  c.strokeStyle=col;c.lineWidth=R.w;
  c.setLineDash([px(6),px(4)]);
  if(R.bad)c.strokeStyle=C_ERR;       // l'aperçu passe au rouge s'il ne respecte pas l'isolation
  strokeRuns(c,R.preview);
  c.setLineDash([]);
  if(R.viaNext&&!bout.net){           // le via attendu au bout du curseur, avec son isolation
    const v=routeViaVise(R), teinte=R.viaGene?C_ERR:col;
    c.fillStyle=teinte;
    c.globalAlpha=0.16;c.beginPath();c.arc(v.x,v.y,v.d/2+clr,0,Math.PI*2);c.fill();
    c.globalAlpha=0.85;c.beginPath();c.arc(v.x,v.y,v.d/2,0,Math.PI*2);c.fill();
    c.fillStyle=C_BG;c.beginPath();c.arc(v.x,v.y,v.drill/2,0,Math.PI*2);c.fill();
  }
  const cible=routeCible(R);
  if(cible){                          // le chevelu du tracé : où il lui reste à aller
    c.strokeStyle=C_RATS;c.lineWidth=px(1);
    c.setLineDash([px(4),px(4)]);
    c.beginPath();c.moveTo(bout.x,bout.y);c.lineTo(cible.q.x,cible.q.y);c.stroke();
    c.setLineDash([]);
    c.beginPath();c.arc(cible.q.x,cible.q.y,px(7),0,Math.PI*2);c.stroke();
  }
  c.globalAlpha=1;
  let long=0;
  for(const s of R.done)long+=dist(s.x1,s.y1,s.x2,s.y2);
  for(const s of R.preview)long+=dist(s.x1,s.y1,s.x2,s.y2);
  if(long>0){
    const J=routeJauge(R,long,cible);
    TXT(c,J.txt,bout.x,bout.y-px(16),px(11),J.faute?C_ERR:"#fff");
  }
  c.fillStyle=C_SEL;
  c.beginPath();c.arc(R.pt.x,R.pt.y,px(3),0,Math.PI*2);c.fill();
  if(R.end&&R.pushed){                // repoussé : on montre où le point a été ramené
    c.strokeStyle=C_ERR;c.lineWidth=px(1.4);
    c.beginPath();c.arc(R.end.x,R.end.y,px(7),0,Math.PI*2);c.stroke();
  }
}
function drawMeanderDraft(c){
  if(S.mode!=="meander")return;
  const d=S.meanderDraft;
  if(!d||!d.result||!d.result.tracks||!d.result.tracks.length)return;
  c.save();
  c.lineCap="round";c.lineJoin="round";
  c.strokeStyle="#00d4ff";
  c.lineWidth=d.track.w;
  c.beginPath();
  for(const t of d.result.tracks){
    c.moveTo(t.x1,t.y1);
    c.lineTo(t.x2,t.y2);
  }
  c.stroke();

  c.strokeStyle="rgba(255,255,255,0.45)";
  c.lineWidth=px(1);
  c.setLineDash([px(3),px(3)]);
  c.beginPath();
  c.moveTo(d.track.x1,d.track.y1);
  c.lineTo(d.track.x2,d.track.y2);
  c.stroke();
  c.setLineDash([]);

  const mx=(d.track.x1+d.track.x2)/2, my=(d.track.y1+d.track.y2)/2;
  const txt="+"+fmt(d.result.addedLen,2)+" mm";
  c.font="bold "+px(11)+"px monospace";
  const tw=c.measureText(txt).width;
  c.fillStyle="rgba(0,0,0,0.85)";
  c.fillRect(mx-tw/2-px(4),my-px(18),tw+px(8),px(14));
  c.strokeStyle="#00d4ff";
  c.lineWidth=px(1);
  c.strokeRect(mx-tw/2-px(4),my-px(18),tw+px(8),px(14));
  c.fillStyle="#00d4ff";
  c.textAlign="center";
  c.textBaseline="middle";
  c.fillText(txt,mx,my-px(11));
  c.restore();
}
function drawTextLink(c){
  if(!S.hlText)return;
  const fp=S.hlText.fpText;
  if(!fp)return;
  const tr=fpTextPos(fp).ref, tx=tr.x, ty=tr.y;
  c.strokeStyle=C_SEL;
  c.lineWidth=px(1);
  c.setLineDash([px(2),px(2)]);
  c.beginPath();
  c.moveTo(fp.x,fp.y);
  c.lineTo(tx,ty);
  c.stroke();
  c.setLineDash([]);
}
/* Le point où le clic posera : une petite croix, nœud de grille ou point accroché. */
function drawCurseur(c){
  const h=S.curseur;
  if(!h||S.mode==="select")return;
  const r=px(6);
  c.strokeStyle=C_SEL;c.lineWidth=px(1);
  c.beginPath();
  c.moveTo(h.x-r,h.y);c.lineTo(h.x+r,h.y);
  c.moveTo(h.x,h.y-r);c.lineTo(h.x,h.y+r);
  c.stroke();
}
function drawHover(c){
  if(S.mode==="select"||!S.hover)return;
  const h=S.hover;
  c.strokeStyle=C_SEL;c.lineWidth=px(1.6);
  if(S.mode==="hole"){
    const d=S.curHoleD||3.2;
    c.beginPath();c.arc(h.x,h.y,d/2,0,Math.PI*2);c.stroke();
    c.setLineDash([px(3),px(2)]);
    c.beginPath();c.arc(h.x,h.y,d/2,0,Math.PI*2);c.stroke();
    c.setLineDash([]);
    return;
  }
  if(S.mode==="silk"&&S.silkShape==="text"){
    c.save();
    c.setLineDash([px(3),px(2)]);
    c.strokeRect(h.x-px(15),h.y-px(6),px(30),px(12));
    c.restore();
    return;
  }
  c.beginPath();c.arc(h.x,h.y,px(7),0,Math.PI*2);c.stroke();
  if(h.quoi)TXT(c,h.quoi,h.x,h.y+px(18),px(10),C_SEL);     // ce qui a accroché : centre, bout, milieu, piste, via
}
function drawHoles(c){
  for(const h of trousMonde()){
    const r=h.d/2;
    c.fillStyle=C_BG;
    c.beginPath();cheminPercage(c,h);c.fill();
    c.strokeStyle="#8da2b5";
    c.lineWidth=px(1.2);
    c.beginPath();cheminPercage(c,h);c.stroke();
    const cr=Math.min(r,Math.max(px(3),0.8));
    c.beginPath();
    c.moveTo(h.x-cr,h.y);c.lineTo(h.x+cr,h.y);
    c.moveTo(h.x,h.y-cr);c.lineTo(h.x,h.y+cr);
    c.stroke();
    if(h.d*S.scale>20&&typeof TXT==="function"){
      TXT(c,"Ø"+fmt(h.d,2),h.x,h.y+r+px(8),px(9),"#8da2b5");
    }
    if(S.sel.holes&&S.sel.holes.has(h.id)){
      c.strokeStyle=C_SEL;c.lineWidth=px(1.8);
      c.beginPath();c.arc(h.x,h.y,r+px(2.5),0,Math.PI*2);c.stroke();
    }
  }
}
/* Le rectangle du monde à l'écran, élargi d'une marge, le temps d'une image :
   ce qui tombe dehors n'est pas peint. Une grosse carte zoomée ne paie plus
   que ce qu'on voit. */
let VUE_MONDE=null;
function horsVue(x1,y1,x2,y2){
  const v=VUE_MONDE;
  return !!v&&(x2<v.x1||x1>v.x2||y2<v.y1||y1>v.y2);
}
function padHorsVue(q){
  const r=Math.max(q.w,q.h);
  return horsVue(q.x-r,q.y-r,q.x+r,q.y+r);
}
/* `part` : "fond" ou "dessus" pour n'en peindre qu'une moitié (drawLeger). */
function paint(c,dpr,w,h,noGrid,part){
  const a=s2w(0,0), b=s2w(w/dpr,h/dpr), m=px(30);
  VUE_MONDE={x1:Math.min(a.x,b.x)-m,y1:Math.min(a.y,b.y)-m,
             x2:Math.max(a.x,b.x)+m,y2:Math.max(a.y,b.y)+m};
  PADS_IMAGE=new Map();
  try{
    if(part!=="dessus")paintFond(c,dpr,w,h,noGrid);
    if(part!=="fond")paintDessus(c,dpr,w,h,noGrid);
  }
  finally{VUE_MONDE=null;PADS_IMAGE=null;}
}
/* LE FOND : la carte telle qu'elle est posée. Rien ici ne dépend du curseur,
   du survol ni de l'aperçu d'un tracé — c'est ce qui permet à `drawLeger` de
   le garder en cliché. Seule exception connue, le net suivi (`focusNet`), qui
   entre dans la clé du cliché. */
function paintFond(c,dpr,w,h,noGrid){
  c.setTransform(1,0,0,1,0,0);
  c.fillStyle=C_BG;c.fillRect(0,0,w,h);

  setWorld(c,dpr);
  drawSub(c);
  // après le substrat, avant le cuivre : la grille se voit là où l'on travaille
  if(!noGrid){c.save();c.setTransform(dpr,0,0,dpr,0,0);drawGrid(c,w/dpr,h/dpr);c.restore();}
  pcbCartouche(c);
  drawBoard(c);
  /* CUIVRE FINAL (contraste 3) : la couche active telle que le Gerber la grave —
     zone opaque, isolements, bras et lanières retirées, sans chevelu, sans
     sérigraphie, sans contour pointillé ni repère de DRC. C'est là qu'un bras
     sur une pastille voisine ou une pointe de cuivre se voit. */
  const fin=S.contrast===3;
  /* le fond des rooms : sous le cuivre (32-rooms.js) */
  if(!fin&&!noGrid&&typeof roomsPeindreFond==="function")roomsPeindreFond(c);

  drawVias(c);                                 // cuivre : sous les pistes
  drawThruPads(c);
  for(const i of layerOrder()){
    const a=layerAlpha(i);
    if(a<=0)continue;
    if(S.show.plane||fin){
      const o=zoneCanvas(i);
      if(o){
        const zn=S.zones.find(z=>!z.larme&&z.l===i&&z.net);
        c.globalAlpha=fin?1:a*(S.hlNet&&(!zn||zn.net!==S.hlNet)?0.2:0.85);
        c.drawImage(o.cvs,o.x,o.y,o.w,o.h);
        c.globalAlpha=1;
      }
      if(!fin)drawZones(c,i,a);
    }
    drawSmdPads(c,i,a);                        // cuivre : sous les pistes
    drawTracks(c,i,a);
  }
  drawViaMarks(c);                             // contour et perçage : par-dessus
  drawThruMarks(c);
  drawHoles(c);
  if(!fin){
    drawNetPads(c);
    drawRats(c);
    drawSilk(c);
    if(typeof interditsDessiner==="function")interditsDessiner(c);   // zones interdites (38-interdits.js)
    if(typeof pcbVarDessiner==="function")pcbVarDessiner(c);   // non montés de la variante
    if(typeof groupesDessiner==="function")groupesDessiner(c); // cadre du groupe sélectionné
    drawTech(c);
  }
}
/* LE DESSUS : aperçus, curseur, survol, annotations de travail. */
function paintDessus(c,dpr,w,h,noGrid){
  const fin=S.contrast===3;
  drawRoute(c);
  if(typeof routageApercuDessiner==="function")routageApercuDessiner(c);   // l'aperçu d'une carte de routage (37-routage-pilote.js)
  if(S.dragShove)drawShove(c,S.dragShove);     // le cuivre qu'écarte le boîtier tiré
  if(typeof drawDp==="function")drawDp(c);
  drawZoneDraft(c);
  drawCutDraft(c);
  if(typeof histoApercuDessiner==="function")histoApercuDessiner(c);   // ce qu'une étape de l'historique a changé (58-historique.js)
  drawEdgeDraft(c);
  drawOrigin(c);
  if(typeof drawMeanderDraft==="function")drawMeanderDraft(c);
  drawTextLink(c);
  drawHover(c);
  drawCurseur(c);
  if(typeof drawGuides==="function")drawGuides(c);
  if(!fin)drawDrc(c);
  if(S.marquee){
    const m=S.marquee;
    c.strokeStyle=C_SEL;c.lineWidth=px(1);c.setLineDash([px(4),px(3)]);
    c.strokeRect(Math.min(m.x1,m.x2),Math.min(m.y1,m.y2),
      Math.abs(m.x2-m.x1),Math.abs(m.y2-m.y1));
    c.setLineDash([]);
  }
  /* La cote de mesure passe en dernier : c'est une annotation de travail, elle
     doit rester lisible par-dessus le cuivre le plus dense. Elle suit la grille
     — absente de l'image exportee, comme elle : ni l'une ni l'autre ne
     decrivent la carte. */
  /* La carte de chaleur de la simulation d'impédance (19-simulation.js), quand
     le panneau est ouvert sur ce mode : elle repeint le cuivre sélectionné
     selon son écart à l'impédance visée. Elle passe après le DRC — les deux
     jugent le tracé, et celui qui répond à la question posée à l'instant doit
     rester au-dessus — mais avant la cote et le phare, qui désignent au lieu
     de décrire. Absente du .png exporté, pour la même raison qu'eux. */
  /* LE VOILE : le cuivre qui n'est pas dans la simulation s'estompe, pour ne
     pas se confondre avec celui qui porte une couleur de chaleur. Il se pose
     JUSTE AVANT les cartes — celle des impedances comme celle du potentiel —
     et n'existe que tant que l'une d'elles peint. */
  if(!noGrid&&typeof simVoile==="function")simVoile(c,w,h,C_BG);
  if(!noGrid&&typeof simZTrace==="function")simZTrace(c,dpr);
  /* La carte de POTENTIEL (chute DC), sur la couche affichée. Elle passe au
     même rang que la carte d'impédance et pour la même raison — les deux
     jugent le tracé —, et jamais en même temps qu'elle : `simDCActif()` exige
     l'onglet DC, `simZActif()` l'onglet impédance. */
  /* LA COUCHE PEINTE : celle que la fiche a choisie, sinon la couche ACTIVE
     que cet outil propose. `simDCCouchePeinte` (module commun) tranche, et le
     survol lit la MEME couche -- sans quoi la sonde rendrait la valeur d'une
     couche que personne ne voit. */
  if(!noGrid&&typeof simDCTrace==="function")
    simDCTrace(c,(typeof simDCCoucheVoulue==="function")
                   ?simDCCoucheVoulue():S.active);
  /* Le CHEVELU DU CHEMIN DE RETOUR : les vias de masse qui referment la boucle
     d'un via de signal sélectionné, et l'inductance qu'ils lui donnent
     (19-simulation.js). Il passe APRÈS les deux cartes de chaleur — il désigne
     des objets, il ne décrit pas le cuivre — et avant la cote et le phare, qui
     désignent un point. Absent du .png exporté, comme eux : il montre une
     décision de routage, pas la carte. */
  if(!noGrid&&typeof simRetourTrace==="function")simRetourTrace(c,dpr);
  /* Les BOUCLES DE COURANT du même onglet (59-boucles.js) : découplage, vias,
     pistes sélectionnées, animées. Absentes du .png, comme le chevelu. */
  if(!noGrid&&typeof bclTrace==="function")bclTrace(c,dpr);
  /* LES ZONES À RISQUE DU CROSSTALK, peintes sur le cuivre des victimes : les
     portions où LEUR couplage se fabrique. Même place que le chevelu, et pour
     la même raison — elles désignent des portions de cuivre, elles ne décrivent
     pas le cuivre —, donc absentes du .png exporté comme lui. */
  if(!noGrid&&typeof simXtRisqueTrace==="function")simXtRisqueTrace(c,dpr);
  /* LE VISEUR DU PROFIL D'IMPÉDANCE : il désigne un point de la piste, comme
     celui du crosstalk, et passe donc au-dessus des cartes. */
  if(!noGrid&&typeof simZCurseurTrace==="function")simZCurseurTrace(c,dpr);
  /* L'étiquette de la sonde, tout au-dessus de la carte de chaleur : elle
     désigne un point, elle ne décrit pas le cuivre. Comme la cote, elle est
     absente du .png exporté. */
  if(!noGrid&&typeof simDCTraceSonde==="function")
    simDCTraceSonde(c,dpr,w2s);
  /* Le constat choisi dans la vérification de la carte : une marque sur un
     point, absente du .png exporté comme la sonde. */
  if(!noGrid&&typeof simCarteTrace==="function")simCarteTrace(c,dpr,w2s);
  if(!noGrid&&typeof rpMesTrace==="function")rpMesTrace(c,dpr);
  if(!noGrid&&typeof rpPhareTrace==="function")rpPhareTrace(c,dpr);
  /* Badges visuels et color-coding des blocs et zones fonctionnels (Rooms) */
  /* Les blocs fonctionnels du schéma, encadrés comme les rooms d'Altium
     (32-rooms.js) : le cadre et l'étiquette, par-dessus. Ils remplacent les
     pastilles de couleur de 22-bloc-placement.js. */
  if(!fin&&!noGrid&&typeof roomsPeindre==="function")roomsPeindre(c);
  c.setTransform(1,0,0,1,0,0);
}
/* Vue rapide : sur une carte lourde, un cran de molette ou un pas de
   panoramique ne repeint pas tout — la dernière image complète est déplacée et
   mise à l'échelle à la cadence de l'écran, et la vraie revient dès que le
   geste se pose. Une carte légère (`cout` bas) reste repeinte en direct. */
const VUE={img:null,cout:0,s:1,ox:0,oy:0,raf:0,t:0};
function drawVue(){
  if(VUE.cout<8||typeof requestAnimationFrame!=="function"){draw();return;}
  if(!VUE.img){
    const o=document.createElement("canvas");o.width=cv.width;o.height=cv.height;
    o.getContext("2d").drawImage(cv,0,0);
    VUE.img=o;
  }
  if(!VUE.raf)VUE.raf=requestAnimationFrame(()=>{
    VUE.raf=0;
    if(!VUE.img)return;
    const dpr=window.devicePixelRatio||1, k=S.scale/VUE.s;
    ctx.setTransform(1,0,0,1,0,0);
    ctx.fillStyle=C_BG;ctx.fillRect(0,0,cv.width,cv.height);
    ctx.drawImage(VUE.img,dpr*(S.ox-VUE.ox*k),dpr*(S.oy-VUE.oy*k),cv.width*k,cv.height*k);
    $("fZoom").textContent=Math.round(S.scale*20)+"%";
  });
  clearTimeout(VUE.t);
  VUE.t=setTimeout(draw,150);
}
/* Cadre de page et cartouche (commun/cartouche.js), la page centrée sur la
   carte. En vue de dessous, le miroir est défait pour lui : le texte reste
   à l'endroit, et la page, centrée sur l'axe du miroir, ne bouge pas. */
function pcbCartouchePage(){
  const F=CARTOUCHE_FORMATS[S.cartouche];
  if(!F)return null;
  const b=S.board;
  return {x:b.x+b.w/2-F.w/2,y:b.y+b.h/2-F.h/2,w:F.w,h:F.h};
}
function pcbCartouche(c){
  const P=pcbCartouchePage();
  if(!P)return;
  c.save();
  if(S.flip){c.translate(2*bcx(),0);c.scale(-1,1);}
  const vid=(S.variantes&&S.variantes.active)||"";
  cartoucheDessiner(c,P.x,P.y,1,S.cartouche,
    cartoucheChamps(S.cartoucheInfo,cuId(S.active,S.cu)+(S.flip?" (Bottom view)":""),"1/1",
                    vid&&typeof varNom==="function"?varNom(S.variantes,vid):""),"pcb");
  c.restore();
}
/* Le bouton : format de page, champs de la carte, société du profil */
/* `apres` : ce qui suit l'application (les plans se refont) */
function pcbCartoucheDialogue(apres){
  cartoucheDialogue({format:S.cartouche||"",info:S.cartoucheInfo,appliquer:(f,info)=>{
    push();
    const avant=S.cartouche||"";
    S.cartouche=f;S.cartoucheInfo=info;touch();
    if(f!==avant)fit();else draw();
    if(typeof apres==="function")apres();
  }});
}
/* Un seul dessin par image, quel que soit le nombre de mouvements reçus entre
   deux : 1 = le dessus seul (`drawLeger`), 2 = tout. Un `draw()` direct annule
   la demande. Onglet caché : pas d'image à attendre, on dessine tout de suite. */
let DRAW_ATT=0;
function drawBientot(leger){
  const q=leger?1:2;
  if(typeof requestAnimationFrame!=="function"||(typeof document!=="undefined"&&document.hidden)){
    if(leger)drawLeger();else draw();
    return;
  }
  if(DRAW_ATT){if(q>DRAW_ATT)DRAW_ATT=q;return;}
  DRAW_ATT=q;
  requestAnimationFrame(()=>{
    const a=DRAW_ATT;
    if(!a)return;                    // un draw() complet est passé entre-temps
    DRAW_ATT=0;
    if(a===1)drawLeger();else draw();
  });
}
/* Pendant un survol ou un tracé, seul le dessus change : le fond est gardé dans
   un cliché et recollé tel quel, pixel pour pixel. Tout `draw()` périme le
   cliché ; il ne sert qu'entre deux dessins complets, à document (`S.ver`),
   vue, taille et net suivi inchangés, et se refait de toute façon chaque
   seconde. Le premier dessin léger après un complet repeint tout : un cliché
   ne se prend que si le survol dure. Carte légère (`seuil`, en ms) : pas de
   cliché, la repeindre coûte moins que de l'entretenir. */
const FOND={cvs:null,n:0,cle:"",t:0,seuil:3};
const FOND_ETAT=["fillStyle","strokeStyle","lineWidth","lineCap","lineJoin","miterLimit","lineDashOffset",
                 "globalAlpha","globalCompositeOperation","font","textAlign","textBaseline"];
/* L'état du pinceau passe d'un canevas à l'autre : certains tracés héritent de
   celui que le dessin d'avant a laissé (le contour de carte et ses angles
   arrondis, par exemple). Sans cela, le cliché différait de l'écran. */
function fondEtat(de,vers){
  for(const k of FOND_ETAT)vers[k]=de[k];
  if(de.getLineDash)vers.setLineDash(de.getLineDash());
}
function fondCle(){return [S.ver,S.scale,S.ox,S.oy,cv.width,cv.height,focusNet(),S.hlNet].join("|");}
function drawLeger(){
  if(VUE.cout<FOND.seuil||VUE.img||!FOND.n||fondCle()!==FOND.cle||performance.now()-FOND.t>1000){
    draw();FOND.n=1;return;
  }
  const dpr=window.devicePixelRatio||1, w=cv.width, h=cv.height;
  if(FOND.n===1){
    const o=FOND.cvs||(FOND.cvs=document.createElement("canvas"));
    if(o.width!==w||o.height!==h){o.width=w;o.height=h;}
    fondEtat(ctx,o.getContext("2d"));     // le fond part de l'état qu'il aurait trouvé à l'écran
    paint(o.getContext("2d"),dpr,w,h,false,"fond");
    FOND.n=2;
  }
  DRAW_ATT=0;
  ctx.setTransform(1,0,0,1,0,0);
  ctx.globalAlpha=1;ctx.globalCompositeOperation="source-over";
  ctx.drawImage(FOND.cvs,0,0);
  setWorld(ctx,dpr);
  fondEtat(FOND.cvs.getContext("2d"),ctx);  // et le dessus, de celui que le fond a laissé
  paint(ctx,dpr,w,h,false,"dessus");
}
function draw(){
  DRAW_ATT=0;FOND.n=0;
  clearTimeout(VUE.t);VUE.img=null;
  const bc=$("bCartouche");
  if(bc){bc.textContent="Cartouche : "+(S.cartouche||"aucun");bc.classList.toggle("on",!!S.cartouche);}
  const dpr=window.devicePixelRatio||1, t0=performance.now();
  paint(ctx,dpr,cv.width,cv.height,false);
  VUE.cout=performance.now()-t0;VUE.s=S.scale;VUE.ox=S.ox;VUE.oy=S.oy;
  FOND.cle=fondCle();FOND.t=t0;
  $("fZoom").textContent=Math.round(S.scale*20)+"%";
  updateGridInfo();
  $("fN").textContent=S.fps.length;
  $("fT").textContent=S.tracks.length;
  $("fV").textContent=S.vias.length;
  const cc=conn();
  $("fU").textContent=(cc.approx?"~":"")+cc.unrouted;
  $("fLayer").textContent=cuId(S.active,S.cu);
}
function fit(){
  const b=pcbCartouchePage()||S.board;      // avec un cartouche : toute la page
  let x1=b.x,y1=b.y,x2=b.x+b.w,y2=b.y+b.h;
  for(const fp of S.fps){
    const q=fpBBox(fp);
    x1=Math.min(x1,q.x1);y1=Math.min(y1,q.y1);x2=Math.max(x2,q.x2);y2=Math.max(y2,q.y2);
  }
  const pad=8, W=cv.clientWidth, H=cv.clientHeight;
  S.scale=clamp(Math.min(W/(x2-x1+pad*2),H/(y2-y1+pad*2)),0.5,60);
  const cx=(x1+x2)/2, cy=(y1+y2)/2;
  S.ox=W/2-mirX(cx)*S.scale;
  S.oy=H/2-cy*S.scale;
  draw();
}
