"use strict";
/* ==========================================================================
   Éditeur PCB — connectivité et contrôles
   Îlots de cuivre, chevelu, DRC, lecture de netlist, aide au placement.
   ========================================================================== */

/* ==========================================================================
   Îlots de cuivre
   Le contour d'une zone ne dit pas où le cuivre subsiste : les dégagements des
   pistes et des pastilles étrangères peuvent le couper en morceaux. On dessine
   donc le remplissage dans une image, et on y cherche les composantes connexes.
   ========================================================================== */
function zoneGroups(){
  const m=new Map();
  for(const z of S.zones){
    if(z.larme||!z.net||z.pts.length<3)continue;       // ce qu'une larme renforce est déjà relié
    const k=z.l+"|"+z.net;
    if(!m.has(k))m.set(k,{l:z.l,net:z.net,zs:[]});
    m.get(k).zs.push(z);
  }
  return [...m.values()];
}
/* composantes connexes en 4-voisinage : deux pixels en diagonale ne se
   touchent que par un coin, ce qui ne conduit aucun courant */
function labelMask(a,W,H){
  const lab=new Int32Array(W*H), stack=new Int32Array(W*H);
  let n=0;
  for(let i=0;i<W*H;i++){
    if(!a[i]||lab[i])continue;
    n++;
    let sp=0;stack[sp++]=i;lab[i]=n;
    while(sp){
      const p=stack[--sp], x=p%W, y=(p-x)/W;
      if(x>0      && a[p-1] && !lab[p-1]){lab[p-1]=n;stack[sp++]=p-1;}
      if(x<W-1    && a[p+1] && !lab[p+1]){lab[p+1]=n;stack[sp++]=p+1;}
      if(y>0      && a[p-W] && !lab[p-W]){lab[p-W]=n;stack[sp++]=p-W;}
      if(y<H-1    && a[p+W] && !lab[p+W]){lab[p+W]=n;stack[sp++]=p+W;}
    }
  }
  return {lab,count:n};
}
function maskAt(M,x,y){
  const cx=Math.floor((x-M.x)*M.res), cy=Math.floor((y-M.y)*M.res);
  if(cx<0||cy<0||cx>=M.W||cy>=M.H)return 0;
  return M.lab[cy*M.W+cx];
}
/* étiquettes rencontrées au point demandé et sur une couronne autour : pour une
   pastille, le cuivre du plan commence au-delà du dégagement, pas au centre */
function maskLabels(M,x,y,r,rot){
  const out=[], c=maskAt(M,x,y);
  if(c)out.push(c);
  for(let k=0;k<8;k++){
    const a=(rot||0)+k*Math.PI/4;
    const l=maskAt(M,x+Math.cos(a)*r,y+Math.sin(a)*r);
    if(l&&out.indexOf(l)<0)out.push(l);
  }
  return out;
}
/* Les îlots qu'aucune broche, via ni piste du net ne touche : du cuivre mort,
   retiré d'office au remplissage (`cutsCuivre`). Un seul balayage du masque :
   surface, boîte et un pixel de repère par îlot. */
function ilotsMorts(M,seen){
  const n=M.count, nb=new Int32Array(n+1), sx=new Float64Array(n+1), sy=new Float64Array(n+1);
  const bx1=new Int32Array(n+1).fill(M.W), by1=new Int32Array(n+1).fill(M.H), bx2=new Int32Array(n+1), by2=new Int32Array(n+1);
  for(let p=0;p<M.lab.length;p++){
    const lb=M.lab[p];
    if(!lb||seen.has(lb))continue;
    const x=p%M.W, y=(p-x)/M.W;
    nb[lb]++;sx[lb]+=x;sy[lb]+=y;
    if(x<bx1[lb])bx1[lb]=x;if(x>bx2[lb])bx2[lb]=x;if(y<by1[lb])by1[lb]=y;if(y>by2[lb])by2[lb]=y;
  }
  const out=[];
  for(let lb=1;lb<=n;lb++){
    if(!nb[lb])continue;
    // le repère : le centre de gravité s'il tombe dans l'îlot, sinon un pixel de l'îlot
    let cx=Math.floor(sx[lb]/nb[lb]), cy=Math.floor(sy[lb]/nb[lb]);
    if(M.lab[cy*M.W+cx]!==lb){const p=M.lab.indexOf(lb);cx=p%M.W;cy=(p-cx)/M.W;}
    out.push({lb,x:r3(M.x+(cx+0.5)/M.res),y:r3(M.y+(cy+0.5)/M.res),aire:nb[lb]/(M.res*M.res),
              bb:[bx1[lb],by1[lb],bx2[lb],by2[lb]]});
  }
  return out;
}
/* Le cuivre mort s'en va comme sous une découpe de zone : écran, Gerber,
   IPC-2581 et simulation lisent les découpes par `cutsCuivre`, qui ajoute à
   celles du document une découpe par îlot mort de l'analyse fine (contour du
   masque élargi d'un pixel sur le vide, pour ne pas laisser de liseré). Rien
   n'est écrit dans le document : l'îlot revient si on le relie.
   `force` : demander l'analyse fine (export) ; sinon, celle déjà faite.
   shortcut: sur une carte trop grosse pour que l'analyse fine se relance seule
   (`_connExactCout`), l'écran garde les îlots jusqu'au DRC ; les fichiers non. */
let _cutsCu=null, _connFinVu=null;
function cutsCuivre(force){
  let c=force?conn(true):(_conn&&_connVer===S.ver&&_connExact?_conn:null);
  /* analyse fine en attente (scheduleRefine) : on garde les îlots de la précédente,
     sinon le cuivre mort réapparaît 220 ms à chaque retouche et clignote.
     shortcut: un îlot que la retouche vient de relier reste masqué jusqu'à l'affinage. */
  if(c)_connFinVu=c;else if(_refineT)c=_connFinVu;
  // les keep-out cuivre interdits aux zones s'y découpent comme une découpe de zone (50-couches.js)
  if(!c)return S.cuts.concat((typeof keepoutCuts==="function"?keepoutCuts():[]));
  if(_cutsCu&&_cutsCu.c===c&&_cutsCu.n===S.cuts.length&&_cutsCu.ver===S.ver)return _cutsCu.a;
  const a=S.cuts.concat((typeof keepoutCuts==="function"?keepoutCuts():[]));
  for(const zi of (c.zoneIslands||[]))for(const pts of (zi.decoupes||[]))a.push({l:zi.l,pts,ilot:true});
  _cutsCu={c,n:S.cuts.length,ver:S.ver,a};
  return a;
}
/* Contour extérieur de l'îlot m (de `ilotsMorts`) du masque M, en mm, ou null s'il n'est pas
   sûr d'y poser une découpe : un autre cuivre (îlot vivant du net, zone d'un
   autre net) logé dans un de ses trous serait effacé avec lui.
   shortcut: un îlot à trou habité est laissé tel quel, à retirer à la main ;
   découper les trous (polygone en trou de serrure) si le cas devient courant. */
function ilotContour(M,m,l,net){
  const {W,H,lab}=M, lb=m.lb;
  let [x1,y1,x2,y2]=m.bb;
  x1=Math.max(0,x1-1);y1=Math.max(0,y1-1);x2=Math.min(W-1,x2+1);y2=Math.min(H-1,y2+1);
  const bw=x2-x1+1, bh=y2-y1+1;
  const L=(x,y)=>x<0||y<0||x>=W||y>=H?0:lab[y*W+x];
  /* l'îlot, plus le vide qui le touche (8 voisins) : jamais un pixel d'un autre îlot */
  const D=new Uint8Array(bw*bh);
  for(let y=0;y<bh;y++)for(let x=0;x<bw;x++){
    const X=x+x1, Y=y+y1, v=L(X,Y);
    if(v===lb){D[y*bw+x]=1;continue;}
    if(v)continue;
    let k=false;
    for(let dy=-1;dy<=1&&!k;dy++)for(let dx=-1;dx<=1;dx++)if(L(X+dx,Y+dy)===lb){k=true;break;}
    if(k)D[y*bw+x]=1;
  }
  const inD=(x,y)=>x>=0&&y>=0&&x<bw&&y<bh&&D[y*bw+x]===1;
  /* arêtes du bord, dans le sens horaire à l'écran (y vers le bas) : l'îlot à
     droite. Un sommet en porte au plus deux (deux pixels qui se touchent par
     un coin). */
  const VW=bw+1, V=VW*(bh+1);
  const e1=new Int8Array(V).fill(-1), e2=new Int8Array(V).fill(-1);
  const add=(x,y,d)=>{const v=y*VW+x;if(e1[v]<0)e1[v]=d;else e2[v]=d;};
  for(let y=0;y<bh;y++)for(let x=0;x<bw;x++){
    if(!D[y*bw+x])continue;
    if(!inD(x,y-1))add(x,y,0);
    if(!inD(x+1,y))add(x+1,y,1);
    if(!inD(x,y+1))add(x+1,y+1,2);
    if(!inD(x-1,y))add(x,y+1,3);
  }
  const DX=[1,0,-1,0], DY=[0,1,0,-1];
  const prendre=(v,d)=>{
    // au coin partagé, on tourne à droite : on longe le même pixel
    const ordre=d<0?[e1[v],e2[v]]:[(d+1)%4,d,(d+3)%4];
    for(const c of ordre){
      if(c<0)continue;
      if(e1[v]===c){e1[v]=e2[v];e2[v]=-1;return c;}
      if(e2[v]===c){e2[v]=-1;return c;}
    }
    return -1;
  };
  let best=null, bestA=0;
  for(let v0=0;v0<V;v0++){
    while(e1[v0]>=0){
      const P=[];
      let v=v0, d=-1, n=0;
      do{
        const nd=prendre(v,d);
        if(nd<0)break;
        if(nd!==d)P.push(v);
        d=nd;
        v+=DX[d]+DY[d]*VW;
      }while(v!==v0&&++n<4*V);
      let a=0;
      for(let i=0,j=P.length-1;i<P.length;j=i++){
        const xi=P[i]%VW, yi=(P[i]-xi)/VW, xj=P[j]%VW, yj=(P[j]-xj)/VW;
        a+=xj*yi-xi*yj;
      }
      if(Math.abs(a)>bestA){bestA=Math.abs(a);best=P;}
    }
  }
  if(!best||best.length<4)return null;
  const loc=best.map(v=>{const x=v%VW;return {x,y:(v-x)/VW};});
  /* ce que le contour enferme sans être l'îlot : balayage ligne à ligne */
  const vert=[];
  for(let i=0,j=loc.length-1;i<loc.length;j=i++)
    if(loc[i].x===loc[j].x)vert.push({x:loc[i].x,ya:Math.min(loc[i].y,loc[j].y),yb:Math.max(loc[i].y,loc[j].y)});
  const wx=x=>M.x+(x+x1)/M.res, wy=y=>M.y+(y+y1)/M.res;
  const bb={x1:wx(0),y1:wy(0),x2:wx(bw),y2:wy(bh)};
  const autres=S.zones.filter(z=>z.l===l&&(z.net||"")!==net&&z.pts.length>=3&&(()=>{
    const b=zoneCalc(z).bb;return !(b.x2<bb.x1||b.x1>bb.x2||b.y2<bb.y1||b.y1>bb.y2);})());
  for(let y=0;y<bh;y++){
    const xs=vert.filter(e=>e.ya<=y&&y<e.yb).map(e=>e.x).sort((a,b)=>a-b);
    for(let k=0;k+1<xs.length;k+=2)
      for(let x=xs[k];x<xs[k+1];x++){
        if(D[y*bw+x])continue;
        if(L(x+x1,y+y1))return null;                       // un autre îlot du net
        const px=wx(x+0.5), py=wy(y+0.5);
        if(autres.some(z=>zoneContient(z,px,py)))return null;   // une zone d'un autre net
      }
  }
  return loc.map(p=>({x:r3(wx(p.x)),y:r3(wy(p.y))}));
}

/* Pixels par mm du masque d'un groupe de zones, boîte (marges comprises) w × h.
   Au moins ~2 pixels par isolation ; plus fin, jusqu'à 20 px/mm, tant que
   l'analyse de toutes les zones tient dans MASK_BUDGET (donc reste immédiate) :
   sur une petite carte, un éclat de cuivre de 0,1 mm y fait alors un îlot. */
function maskRes(w,h){
  const base=clamp(1/Math.max(0.08,maxClr()*0.6),4,14);
  return Math.max(base,Math.min(20,Math.sqrt(MASK_BUDGET/Math.max(1,zoneGroups().length)/(w*h))));
}
function zoneMask(l,net){
  const zs=S.zones.filter(z=>!z.larme&&z.l===l&&(z.net||"")===net&&z.pts.length>=3);
  if(!zs.length)return null;
  const clr=classOf(net).clr;
  let x1=1e9,y1=1e9,x2=-1e9,y2=-1e9;
  for(const z of zs){
    const b=polyBBox(z.pts);
    x1=Math.min(x1,b.x1);y1=Math.min(y1,b.y1);
    x2=Math.max(x2,b.x2);y2=Math.max(y2,b.y2);
  }
  x1-=1;y1-=1;x2+=1;y2+=1;
  const res=maskRes(x2-x1,y2-y1);
  const W=Math.max(1,Math.ceil((x2-x1)*res)), H=Math.max(1,Math.ceil((y2-y1)*res));
  if(W*H>2.5e6)return null;                         // trop gros : on renonce
  const o=document.createElement("canvas");o.width=W;o.height=H;
  const c=o.getContext("2d",{willReadFrequently:true});
  if(!c||!c.getImageData)return null;
  c.setTransform(res,0,0,res,-x1*res,-y1*res);
  c.fillStyle="#fff";
  for(const z of zs){
    zoneFill(c,z);
  }
  if(typeof zonesHachurer==="function")zonesHachurer(c,zs,l);                         // les mailles d'une zone hachurée (47-zones.js)
  clipToBoard(c,x1,y1,x2,y2);
  const zr={net,isol:Math.max(0,...zs.map(z=>z.isol||0))};   // l'isolement propre des zones du net
  /* une zone d'un autre net posée par-dessus recouvre celle-ci à l'écran :
     le masque doit refléter le même ordre de peinture */
  const i0=S.zones.indexOf(zs[0]);
  for(let iz=i0+1;iz<S.zones.length;iz++){
    const z=S.zones[iz];
    if(z.l!==l||(z.net||"")===net||z.pts.length<3)continue;
    const zb=zoneCalc(z).bb;
    if(zb.x2<x1||zb.x1>x2||zb.y2<y1||zb.y1>y2)continue;
    zoneFill(c,z);
  }
  /* les découpes de zone retirent le cuivre, comme à l'écran (`zoneCanvas`) :
     un via posé dans une découpe n'est pas relié au plan qui l'entoure */
  for(const ct of S.cuts.concat((typeof keepoutCuts==="function"?keepoutCuts():[]))){
    if(ct.l!==l||ct.pts.length<3)continue;
    c.beginPath();c.moveTo(ct.pts[0].x,ct.pts[0].y);
    for(let k=1;k<ct.pts.length;k++)c.lineTo(ct.pts[k].x,ct.pts[k].y);
    c.closePath();c.fill();
  }
  /* cuivre plus étroit que cuMin entre deux dégagements. D'un seul tracé : deux
     enveloppes voisines peintes à part laissaient entre elles un liseré
     d'anticrénelage, qui recollait les éclats au plan (toutes de même sens). */
  c.beginPath();
  for(const P of zoneLanieres(l)){
    c.moveTo(P[0].x,P[0].y);for(let k=1;k<P.length;k++)c.lineTo(P[k].x,P[k].y);c.closePath();
  }
  c.fill();
  c.lineWidth=1/res;c.stroke();        // un demi-pixel de débord : le liseré restant passe sous le seuil de `a0`
  c.strokeStyle="#000";c.fillStyle="#000";c.lineCap="round";c.lineJoin="round";
  /* ce qui tombe hors du masque n'y laisse rien : une carte importée compte
     des centaines de zones, chacune ne paie que son voisinage */
  const M=2, hors=(a,b,c2,d)=>c2<x1-M||a>x2+M||d<y1-M||b>y2+M;
  for(const t of S.tracks){
    if(t.l!==l||t.net===net)continue;
    const tb=trkBBox(t);
    if(hors(tb.x1,tb.y1,tb.x2,tb.y2))continue;
    c.lineWidth=t.w+2*clrZone(zr,t.net,"cu","trk");
    c.beginPath();trkPath(c,t);c.stroke();
  }
  for(const v of S.vias){
    if(l<v.a||l>v.b||hors(v.x-v.d,v.y-v.d,v.x+v.d,v.y+v.d))continue;
    c.beginPath();
    c.arc(v.x,v.y,v.net===net?v.drill/2:v.d/2+clrZone(zr,v.net,"cu","via"),0,Math.PI*2);
    c.fill();
  }
  for(const h of trousMonde()){
    const ax=axePercage(h);
    if(hors(Math.min(ax.x1,ax.x2)-ax.d,Math.min(ax.y1,ax.y2)-ax.d,Math.max(ax.x1,ax.x2)+ax.d,Math.max(ax.y1,ax.y2)+ax.d))continue;
    c.beginPath();cheminPercage(c,h,clr);c.fill();
  }
  const thermals=[];
  for(const fp of S.fps)
    for(const q of padsWorld(fp)){
      const qr=Math.max(q.w,q.h);
      if(hors(q.x-qr,q.y-qr,q.x+qr,q.y+qr)||!padLayers(fp,q).includes(l))continue;
      if(q.net===net&&!zs.includes(zoneAt(l,q.x,q.y)))continue;   // hors de sa zone : ni bras ni dégagement à peindre
      if(q.net===net&&zoneFichier(zoneAt(l,q.x,q.y)))continue;   // raccordée par le fichier
      if(q.net===net&&padLiaison(q,l)==="directe"){            // le cuivre de la zone la touche
        if(q.drill>0){c.beginPath();cheminPercage(c,q);c.fill();}
        continue;
      }
      const qc=padSurCouche(q,l);
      if(!qc){
        if(q.drill>0){c.beginPath();cheminPercage(c,q,clrZone(zr,q.net,"cu","th",q));c.fill();}
        continue;
      }
      padFill(c,qc,q.net===net?ecartThermique(q,l):clrZone(zr,q.net,"cu",q.drill>0?"th":"smd",q));
      if(q.net===net)thermals.push(q);
      else if(q.drill>0){c.beginPath();cheminPercage(c,q,clr);c.fill();}
    }
  c.globalCompositeOperation="source-over";
  c.fillStyle="#fff";
  if(typeof zonesPleinesPeindre==="function")zonesPleinesPeindre(c,zs,x1,y1,x2,y2);           // région pleine : son cuivre exact, sans dégagement (47-zones.js)
  for(const q of thermals){
    for(const b of padBras(q,l).ok){                 // les bras que le Gerber trace, pas plus
      c.save();c.translate(q.x,q.y);c.rotate(b.a);c.fillRect(0,-b.tw/2,b.len,b.tw);c.restore();
    }
    if(q.drill>0){
      c.save();c.globalCompositeOperation="destination-out";
      c.beginPath();cheminPercage(c,q);c.fill();c.restore();
    }
  }
  let img;
  try{img=c.getImageData(0,0,W,H);}catch(e){return null;}
  const px8=img.data, a=new Uint8Array(W*H), a0=new Uint8Array(W*H);
  for(let i=0,j=3;i<a.length;i++,j+=4){a[i]=px8[j]>128?1:0;a0[i]=px8[j]>24?1:0;}
  const {lab,count}=labelMask(a,W,H);
  /* a0 : le moindre reste de cuivre, pour les éclats (`computeConn`). Le seuil
     écarte le liseré d'anticrénelage entre deux formes retirées bord à bord. */
  return {x:x1,y:y1,res,W,H,lab,count,a0};
}

/* ==========================================================================
   Connectivité
   Un seul union-find couvre pistes, vias et pastilles. Les vias portent les
   liaisons entre couches : c'est ce qui rend le calcul multicouche exact sans
   traiter chaque couche séparément.
   ========================================================================== */
const CELL=5;                       // maille de l'index spatial, en mm
const MASK_BUDGET=200e3;            // pixels au-delà desquels on diffère l'analyse
let _conn=null, _connVer=-1, _connExact=false, _refineT=null;
/* Coût estimé de la rasterisation des zones, en pixels. */
function maskCost(){
  let n=0;
  for(const g of zoneGroups()){
    let x1=1e9,y1=1e9,x2=-1e9,y2=-1e9;
    for(const z of g.zs){
      const b=polyBBox(z.pts);
      x1=Math.min(x1,b.x1);y1=Math.min(y1,b.y1);
      x2=Math.max(x2,b.x2);y2=Math.max(y2,b.y2);
    }
    const w=(x2-x1)+2, h=(y2-y1)+2;
    n+=w*h*maskRes(w,h)**2;
  }
  return n;
}
/* Sur une petite carte, l'analyse des îlots est immédiate. Sur une grande, la
   faire à chaque image bloquerait le glissement d'une empreinte : on répond
   d'abord au contour, puis on affine dès que la main s'arrête. */
/* Durée de la dernière analyse fine. Au-delà de 300 ms, elle ne se relance plus
   d'elle-même après chaque retouche — elle figeait l'écran des secondes sur
   une grosse carte ; le DRC la demande quand il en a besoin (`conn(true)`). */
let _connExactCout=0;
function connExacte(){
  const t0=performance.now(), c=computeConn(true);
  _connExactCout=performance.now()-t0;
  return c;
}
/* Pendant un geste (boîtier tiré, extrémité étirée), l'analyse attend que la
   main se pose : sur une grosse carte elle coûte des centaines de
   millisecondes, et chaque pas du geste la relançait. Le chevelu se remet à
   jour à la moindre pause (150 ms), et au relâchement. */
let _connGeleT=null, _connDegel=false;
function connGelee(){
  return !_connDegel&&typeof drag!=="undefined"&&!!drag&&!!drag.moved;
}
function conn(exact){
  if(_conn && _connVer===S.ver && (!exact||_connExact))return _conn;
  if(_conn&&!exact&&connGelee()){
    clearTimeout(_connGeleT);
    _connGeleT=setTimeout(()=>{
      _connDegel=true;
      try{if(typeof draw==="function")draw();}finally{_connDegel=false;}
    },150);
    return _conn;
  }
  const want = !!exact || maskCost()<=MASK_BUDGET;
  _conn=want?connExacte():computeConn(false); _connVer=S.ver; _connExact=want;
  if(!want)scheduleRefine();
  return _conn;
}
function scheduleRefine(){
  if(_connExactCout>300)return;
  if(_refineT)clearTimeout(_refineT);
  _refineT=setTimeout(()=>{
    _refineT=null;
    if(_connExact&&_connVer===S.ver)return;
    _conn=connExacte();_connVer=S.ver;_connExact=true;
    if(typeof draw==="function")draw();
    if(S.listTab==="nets"&&typeof buildList==="function")buildList();
  },220);
}
/* Le point tombe-t-il dans l'une des zones ? La boîte d'abord : les zones
   importées comptent des milliers de sommets. */
function dansZones(zs,x,y){
  return zs.some(z=>zoneContient(z,x,y));
}
function computeConn(exact){
  const par=new Map();
  function find(k){
    if(!par.has(k))par.set(k,k);
    let r=k;
    while(par.get(r)!==r)r=par.get(r);
    while(par.get(k)!==r){const n=par.get(k);par.set(k,r);k=n;}
    return r;
  }
  function uni(a,b){a=find(a);b=find(b);if(a!==b)par.set(a,b);}

  /* index des segments : couche + cellule */
  const grid=new Map();
  function addSeg(l,i,x1,y1,x2,y2){
    const ax=Math.floor(Math.min(x1,x2)/CELL), bx=Math.floor(Math.max(x1,x2)/CELL);
    const ay=Math.floor(Math.min(y1,y2)/CELL), by=Math.floor(Math.max(y1,y2)/CELL);
    for(let cx=ax;cx<=bx;cx++)for(let cy=ay;cy<=by;cy++){
      const k=l+"|"+cx+"|"+cy; let a=grid.get(k);
      if(!a)grid.set(k,a=[]);
      a.push(i);
    }
  }
  S.tracks.forEach((t,i)=>{const b=trkBBox(t);addSeg(t.l,i,b.x1,b.y1,b.x2,b.y2);});
  function near(l,x,y,r){
    const out=new Set();
    for(let cx=Math.floor((x-r)/CELL);cx<=Math.floor((x+r)/CELL);cx++)
      for(let cy=Math.floor((y-r)/CELL);cy<=Math.floor((y+r)/CELL);cy++){
        const a=grid.get(l+"|"+cx+"|"+cy);
        if(a)for(const i of a)out.add(i);
      }
    return out;
  }

  S.tracks.forEach((t,i)=>uni("T"+i+"a","T"+i+"b"));

  /* contacts exacts : même point, même couche */
  const bucket=new Map();
  function put(l,x,y,k){
    const kk=l+"|"+r3(x)+"|"+r3(y);
    let a=bucket.get(kk);
    if(!a)bucket.set(kk,a=[]);
    a.push(k);
  }
  S.tracks.forEach((t,i)=>{put(t.l,t.x1,t.y1,"T"+i+"a");put(t.l,t.x2,t.y2,"T"+i+"b");});
  S.vias.forEach((v,i)=>{for(let l=v.a;l<=v.b;l++)put(l,v.x,v.y,"V"+i);});
  const padNodes=[];
  for(const fp of S.fps)
    for(const q of padsWorld(fp)){
      const k="P"+fp.id+"."+q.n, ls=padCuLayers(fp,q);
      padNodes.push({k,q,fp,layers:ls});
      for(const l of ls)put(l,q.x,q.y,k);
    }
  for(const arr of bucket.values())
    for(let i=1;i<arr.length;i++)uni(arr[0],arr[i]);

  /* jonctions en T : une extrémité posée au milieu d'une piste connecte aussi */
  function touchSeg(l,x,y,rad,k){
    for(const i of near(l,x,y,rad+1)){
      const t=S.tracks[i];
      if(trkDist(x,y,t)<=rad+t.w/2+1e-6)uni(k,"T"+i+"a");
    }
  }
  S.tracks.forEach((t,i)=>{
    touchSeg(t.l,t.x1,t.y1,t.w/2,"T"+i+"a");
    touchSeg(t.l,t.x2,t.y2,t.w/2,"T"+i+"b");
  });
  /* croisement en X ou recouvrement de deux pistes droites, sans bout commun :
     le cuivre est continu (les arcs restent reliés par leurs bouts) */
  S.tracks.forEach((t,i)=>{
    const b=trkBBox(t), cx=(b.x1+b.x2)/2, cy=(b.y1+b.y2)/2, at=isArc(t);
    for(const j of near(t.l,cx,cy,Math.hypot(b.x2-b.x1,b.y2-b.y1)/2+t.w+1)){
      if(j<=i)continue;
      const u=S.tracks[j], lim=(t.w+u.w)/2+1e-6;
      // un arc se mesure corde par corde : croisé sans bout commun, il restait « non relié »
      if(at||isArc(u)?trkSegs(t).some(a=>trkSegs(u).some(c=>segSegDist(a,c)<=lim)):segSegDist(t,u)<=lim)uni("T"+i+"a","T"+j+"a");
    }
  });
  S.vias.forEach((v,i)=>{for(let l=v.a;l<=v.b;l++)touchSeg(l,v.x,v.y,v.d/2,"V"+i);});
  /* une pastille touche par sa vraie forme : une piste qui s'arrête dans le
     cuivre sans atteindre le centre, ou une via posée dans un plot thermique,
     est reliée — c'est ce que montre le Gerber */
  const viaGrid=new Map();
  let viaR=0;
  S.vias.forEach((v,i)=>{
    viaR=Math.max(viaR,v.d/2);
    const k=Math.floor(v.x/CELL)+"|"+Math.floor(v.y/CELL);
    let a=viaGrid.get(k); if(!a)viaGrid.set(k,a=[]); a.push(i);
  });
  for(const p of padNodes)
    for(const l of p.layers){
      const qc=padSurCouche(p.q,l)||p.q;      // la forme de CETTE couche
      const R=Math.hypot(qc.w,qc.h)/2;
      for(const i of near(l,p.q.x,p.q.y,R+1))
        if(segPadDist(S.tracks[i],qc)<=1e-6)uni(p.k,"T"+i+"a");
      const r=R+viaR;
      for(let cx=Math.floor((p.q.x-r)/CELL);cx<=Math.floor((p.q.x+r)/CELL);cx++)
        for(let cy=Math.floor((p.q.y-r)/CELL);cy<=Math.floor((p.q.y+r)/CELL);cy++)
          for(const i of viaGrid.get(cx+"|"+cy)||[]){
            const v=S.vias[i];
            if(l>=v.a&&l<=v.b&&padDist(v.x,v.y,qc)<=v.d/2+1e-6)uni(p.k,"V"+i);
          }
    }

  /* Zones de cuivre : on ne se contente pas du contour tracé. Le remplissage
     réel est rasterisé puis découpé en îlots ; un item n'est relié qu'à l'îlot
     de cuivre qui le touche vraiment. Un faisceau de pistes qui coupe un plan
     en deux le sépare donc bel et bien en deux nets distincts. */
  const zoneIslands=[];
  /* Les couches où un via touche le cuivre d'une zone de son net : le
     contre-perçage (01-core.js, `cpCouchesEmpruntees`) les compte comme des
     couches où le signal entre. Relevé ici, avec ce qui relie le via à la
     zone, pour qu'un via et le DRC ne voient jamais deux cuivres différents. */
  const viaZones=new Map();
  const viaZone=(v,l)=>{let s=viaZones.get(v);if(!s)viaZones.set(v,s=new Set());s.add(l);};
  /* une pastille n'est reliée à sa zone que par un cuivre réel : liaison directe,
     au moins un bras tracé (padBras), ou le cuivre d'un fichier — pas par le
     plan qui entoure son anneau. « aucune », ou tous les bras écartés : non reliée. */
  const relieeZone=(q,l)=>padLiaison(q,l)==="directe"||zoneFichier(zoneAt(l,q.x,q.y))||padBras(q,l).ok.length>0;
  for(const g of zoneGroups()){
    const M=exact?zoneMask(g.l,g.net):null;
    const seen=new Set();
    /* les îlots sous l'aire minimale des zones du groupe (47-zones.js) ne
       relient rien : ils tombent avec le cuivre mort */
    const petits=typeof zoneIlotsPetits==="function"?zoneIlotsPetits(M,g.zs):new Set();
    const link=(k,labs)=>{
      for(const lb of labs){if(petits.has(lb))continue;seen.add(lb);uni(k,"Z"+g.l+"|"+g.net+"|"+lb);}
    };
    if(!M){
      /* analyse différée, ou carte trop grande pour la rasterisation : on
         retombe sur le contour, quitte à être optimiste le temps d'un geste */
      const zk="Z"+g.l+"|"+g.net+"|poly";
      for(const p of padNodes)
        if(p.q.net===g.net&&p.layers.includes(g.l)&&dansZones(g.zs,p.q.x,p.q.y)&&relieeZone(p.q,g.l))uni(p.k,zk);
      S.vias.forEach((v,i)=>{
        if(v.net===g.net&&g.l>=v.a&&g.l<=v.b&&dansZones(g.zs,v.x,v.y)){
          uni("V"+i,zk);
          if(viaCuivreZone(v,g.l,g.net))viaZone(v,g.l);
        }
      });
      S.tracks.forEach((t,i)=>{
        if(t.l===g.l&&t.net===g.net&&
           (dansZones(g.zs,t.x1,t.y1)||dansZones(g.zs,t.x2,t.y2)))uni("T"+i+"a",zk);
      });
      zoneIslands.push({l:g.l,net:g.net,islands:1,approx:true});
      continue;
    }
    for(const p of padNodes){
      if(p.q.net!==g.net||!p.layers.includes(g.l))continue;
      // centre hors de la zone (encoche, zone d'un autre net par-dessus) : seul un cuivre qui la recouvre vraiment relie
      if(!g.zs.includes(zoneAt(g.l,p.q.x,p.q.y))){link(p.k,maskLabels(M,p.q.x,p.q.y,Math.min(p.q.w,p.q.h)*0.45,p.q.rot));continue;}
      if(!relieeZone(p.q,g.l))continue;
      // on interroge le cuivre là où les bras thermiques rejoignent la zone
      link(p.k,maskLabels(M,p.q.x,p.q.y,
        Math.max(p.q.w,p.q.h)/2+classOf(g.net).clr+0.3,p.q.rot));
    }
    S.vias.forEach((v,i)=>{
      if(v.net!==g.net||g.l<v.a||g.l>v.b)return;
      const labs=maskLabels(M,v.x,v.y,v.drill/2+0.25,0);
      link("V"+i,labs);
      if(labs.length)viaZone(v,g.l);
    });
    S.tracks.forEach((t,i)=>{
      if(t.l!==g.l||t.net!==g.net)return;
      const m=trkMid(t);
      const labs=maskLabels(M,t.x1,t.y1,t.w/2,0)
        .concat(maskLabels(M,t.x2,t.y2,t.w/2,0))
        .concat(maskLabels(M,m.x,m.y,t.w/2,0));
      link("T"+i+"a",labs);
    });
    /* le cuivre mort tombe ; reste signalé celui qu'on ne peut découper sans
       effacer un autre cuivre logé dans ses trous. Une zone que rien ne relie
       encore (plan posé avant le routage) reste entière : on ne retire que
       les îlots d'une zone qui en a au moins un de vivant. */
    const decoupes=[], morts=[];
    if(seen.size&&!g.zs.some(zoneFichier)&&!g.zs.some(z=>z.mortGarde||z.plein)){
      /* LES ÉCLATS. Un reste de cuivre plus fin qu'un pixel du masque (pointe
         entre deux dégagements, queue d'un îlot) n'y fait pas d'îlot, et restait
         à l'écran comme au Gerber. On étiquette donc aussi le masque « faible »
         (tout pixel où il reste un peu de cuivre) : un morceau qui
         n'y porte aucun pixel d'un îlot vivant est mort tout entier, queues
         comprises. Un îlot mort que le masque faible colle au cuivre vivant
         (fente de moins d'un pixel) tombe comme avant, par son seul contour. */
      const M0=Object.assign({},M,labelMask(M.a0,M.W,M.H)), vivant=new Set();
      for(let p=0;p<M.lab.length;p++)if(M.lab[p]&&seen.has(M.lab[p]))vivant.add(M0.lab[p]);
      const tomber=(Mk,m)=>{const P=ilotContour(Mk,m,g.l,g.net);if(P)decoupes.push(P);else morts.push(m);};
      for(const m of ilotsMorts(M0,vivant))tomber(M0,m);
      for(const m of ilotsMorts(M,seen))if(vivant.has(maskAt(M0,m.x,m.y)))tomber(M,m);
    }
    zoneIslands.push({l:g.l,net:g.net,islands:seen.size,total:M.count,morts,decoupes});
  }

  /* regroupement par net + chevelu */
  const nets=new Map(), rats=[];
  let unrouted=0;
  for(const p of padNodes){
    if(!p.q.net)continue;
    let n=nets.get(p.q.net);
    if(!n)nets.set(p.q.net,n={name:p.q.net,pads:[],clusters:1,miss:0});
    n.pads.push(p);
  }
  for(const n of nets.values()){
    const cl=new Map();
    for(const p of n.pads){
      const r=find(p.k);
      if(!cl.has(r))cl.set(r,[]);
      cl.get(r).push(p);
    }
    const groups=[...cl.values()];
    n.clusters=groups.length;
    n.miss=Math.max(0,groups.length-1);
    unrouted+=n.miss;
    if(groups.length>1){
      const used=[groups[0]], rest=groups.slice(1);
      while(rest.length){
        let bi=0,bd=1e18,ba=null,bb=null;
        for(let i=0;i<rest.length;i++)
          for(const g of used)
            for(const p of rest[i])
              for(const q of g){
                const d=dist(p.q.x,p.q.y,q.q.x,q.q.y);
                if(d<bd){bd=d;bi=i;ba=p;bb=q;}
              }
        // les deux broches nommées : le DRC et la fenêtre des connexions disent où
        if(ba)rats.push({x1:ba.q.x,y1:ba.q.y,x2:bb.q.x,y2:bb.q.y,net:n.name,
                         a:padDesig(ba.fp,ba.q),b:padDesig(bb.fp,bb.q)});
        used.push(rest[bi]);rest.splice(bi,1);
      }
    }
  }
  return {find,rats,nets,unrouted,padNodes,near,zoneIslands,viaZones,
          approx:!exact&&zoneGroups().length>0};
}
/* Le cuivre d'une zone du net `net` au point (x, y) de la couche l, sans
   rasterisation : la zone du dessus à cet endroit (l'ordre de peinture), hors
   des découpes et des trous d'une zone au cuivre du fichier. C'est le repli
   de `computeConn` quand le remplissage n'est pas calculé. */
function zoneCuivreEn(l,net,x,y){
  const z=zoneAt(l,x,y);
  if(!z||(z.net||"")!==net)return false;
  if(S.cuts.some(c=>c.l===l&&c.pts.length>2&&inPoly(x,y,c.pts)))return false;
  if(dansTrouZone(z,x,y))return false;
  return true;
}
/* Un via touche-t-il le cuivre de la zone, sans rasterisation ? Mêmes points
   que `maskLabels` : le centre, et une couronne juste au-delà du perçage — là
   où une liaison directe ou les bras d'une liaison thermique rejoignent le
   plan. Un via pris dans un dégagement n'en touche aucun. */
function viaCuivreZone(v,l,net){
  if(zoneCuivreEn(l,net,v.x,v.y))return true;
  const r=v.drill/2+0.25;
  for(let k=0;k<8;k++){
    const a=k*Math.PI/4;
    if(zoneCuivreEn(l,net,v.x+Math.cos(a)*r,v.y+Math.sin(a)*r))return true;
  }
  return false;
}
function netAtPoint(x,y,layer){
  for(const fp of S.fps)
    for(const q of padsWorld(fp)){
      if(!padCuLayers(fp,q).includes(layer))continue;
      if(padDist(x,y,padSurCouche(q,layer))<=0)return {net:q.net,pad:q,fp};
    }
  for(const t of S.tracks)
    if(t.l===layer && trkDist(x,y,t)<=t.w/2)return {net:t.net,track:t};
  for(const v of S.vias)
    if(layer>=v.a&&layer<=v.b&&dist(x,y,v.x,v.y)<=v.d/2)return {net:v.net,via:v};
  return null;
}
/* distance d'un point au bord d'une pastille (négative à l'intérieur) */
/* Distance d'un point au cuivre d'une pastille, négative à l'intérieur.
   L'oblong est traité pour ce qu'il est — un rectangle à bouts ronds : sans
   cela, une piste rejoignant son extrémité en biais se croirait déjà dans le
   cuivre. Le rectangle adouci, lui, reste mesuré comme un rectangle : ses
   coins ne mangent que 0,22 fois le petit côté, et l'écart va dans le sens
   prudent. */
function padDist(px,py,q){
  const dx=px-q.x, dy=py-q.y, ca=Math.cos(-q.rot), sa=Math.sin(-q.rot);
  const lx=dx*ca-dy*sa, ly=dx*sa+dy*ca;
  if(q.shape==="circ")return Math.hypot(lx,ly)-Math.max(q.w,q.h)/2;
  if(q.shape==="poly"&&Array.isArray(q.pts)&&q.pts.length>=3){
    return ptPolyDist(lx,ly,q.pts);
  }
  if(q.shape==="chamfer"){
    const ch=q.chamfer!=null?q.chamfer:padChamferVal(q);
    const pts=padChamferPts(q.w,q.h,ch,q.chamferCorners);
    return ptPolyDist(lx,ly,pts);
  }
  const r=(q.shape==="oval")?Math.min(q.w,q.h)/2:0;
  const ex=Math.abs(lx)-(q.w/2-r), ey=Math.abs(ly)-(q.h/2-r);
  if(ex<=0&&ey<=0)return Math.max(ex,ey)-r;
  return Math.hypot(Math.max(ex,0),Math.max(ey,0))-r;
}

/* ==========================================================================
   Contrôle DRC — vérification allégée, sans notion de classe de net
   ========================================================================== */
/* Deux segments qui se croisent sont à distance nulle : sans ce test, la
   comparaison des seules extrémités déclarerait un croisement franc « éloigné ». */
function segCross(a,b){
  const d1=a.x2-a.x1, d2=a.y2-a.y1, d3=b.x2-b.x1, d4=b.y2-b.y1;
  const den=d1*d4-d2*d3;
  if(Math.abs(den)<1e-12)return false;
  const ex=b.x1-a.x1, ey=b.y1-a.y1;
  const t=(ex*d4-ey*d3)/den, u=(ex*d2-ey*d1)/den;
  return t>=0&&t<=1&&u>=0&&u<=1;
}
/* Axe d'un perçage contre l'axe d'une piste. Rond : comme avant, du centre ;
   fente sur une piste droite : de segment à segment ; sur un arc : l'axe
   échantillonné au dixième de millimètre. */
function distAxePiste(a,t){
  if(a.x1===a.x2&&a.y1===a.y2)return trkDist(a.x1,a.y1,t);
  if(!arcOf(t))return segSegDist(a,t);
  const n=Math.max(2,Math.ceil(dist(a.x1,a.y1,a.x2,a.y2)/0.1));
  let best=1e9;
  for(let i=0;i<=n;i++)best=Math.min(best,trkDist(a.x1+(a.x2-a.x1)*i/n,a.y1+(a.y2-a.y1)*i/n,t));
  return best;
}
function segSegDist(a,b){
  if(segCross(a,b))return 0;
  return Math.min(
    segDist(a.x1,a.y1,b.x1,b.y1,b.x2,b.y2),
    segDist(a.x2,a.y2,b.x1,b.y1,b.x2,b.y2),
    segDist(b.x1,b.y1,a.x1,a.y1,a.x2,a.y2),
    segDist(b.x2,b.y2,a.x1,a.y1,a.x2,a.y2));
}
/* Écart piste/pastille. Droite : exact, bouts contre la pastille et bords
   de la pastille contre l'axe (un croisement vaut 0). Les 48 échantillons
   d'avant laissaient passer une pastille posée entre deux d'entre eux sur une
   piste longue. Arc : échantillonné au quart du petit côté de la pastille. */
function segPadDist(t,q){
  let best;
  if(!arcOf(t)){
    best=Math.min(padDist(t.x1,t.y1,q),padDist(t.x2,t.y2,q));
    const P=padWorldPts(q);
    for(let i=0;i<P.length&&best>0;i++){
      const a=P[i], b=P[(i+1)%P.length];
      best=Math.min(best,segSegDist(t,{x1:a.x,y1:a.y,x2:b.x,y2:b.y}));
    }
  }else{
    const n=Math.max(2,Math.ceil(trkLen(t)/Math.max(0.02,Math.min(q.w,q.h)/4)));
    best=1e9;
    for(let i=0;i<=n;i++){
      const p=trkAt(t,i/n);
      best=Math.min(best,padDist(p.x,p.y,q));
    }
  }
  return best-t.w/2;
}
/* LES BRAS D'UNE LIAISON THERMIQUE, sur la couche l. Un bras part du centre
   de la pastille et traverse l'isolement de la zone ; tracé tel quel, il
   passait aussi par-dessus l'isolement d'un AUTRE net — le plot thermique
   d'une LED rejoignait l'anode, à 0,5 mm, sans que rien ne le dise. Un bras
   qui passerait à moins de l'isolement du cuivre d'un autre net (pastille,
   piste, via), d'un trou ou du bord n'est donc pas tracé : `ok` les bras
   gardés, `bras` tous, chacun avec ce qui le gêne. Écran, îlots, Gerber,
   IPC-2581 et simulation tracent `ok` ; le DRC dit ce qui manque. Mémoïsé
   par révision de la carte. */
const BRAS_MEMO={ver:-1,m:new Map(),obs:new Map()};
/* Le cuivre et les trous d'une couche, indexés par cases de 2 mm : construit
   une fois par révision, interrogé par chaque pastille (un plan sous 600
   pastilles demandait sinon toutes les empreintes, pour chaque bras). */
function brasObstacles(l){
  let o=BRAS_MEMO.obs.get(l);
  if(o)return o;
  const items=[], G=new Map(), PAS=2;
  const ranger=it=>{
    const k=items.push(it)-1, b=it.b;
    for(let x=Math.floor(b.x1/PAS);x<=Math.floor(b.x2/PAS);x++)
      for(let y=Math.floor(b.y1/PAS);y<=Math.floor(b.y2/PAS);y++){
        const c=x+"|"+y;let a=G.get(c);if(!a)G.set(c,a=[]);a.push(k);
      }
  };
  for(const f of S.fps)
    for(const p of padsWorld(f)){
      if(!padLayers(f,p).includes(l))continue;
      const pc=padSurCouche(p,l);
      if(!pc)continue;
      const r=Math.hypot(pc.w,pc.h)/2+(p.clr>0?p.clr:0);   // l'isolement propre porte plus loin que `loin`
      ranger({k:"pad",net:p.net,pc,drill:p.drill,clr:p.clr>0?p.clr:0,nom:"la pastille "+padDesig(f,p)+(p.net?" ("+p.net+")":""),
              b:{x1:p.x-r,y1:p.y-r,x2:p.x+r,y2:p.y+r}});
    }
  for(const t of S.tracks)if(t.l===l){
    const b=trkBBox(t), r=t.w/2;
    ranger({k:"trk",net:t.net,t,b:{x1:b.x1-r,y1:b.y1-r,x2:b.x2+r,y2:b.y2+r}});
  }
  for(const v of S.vias)if(l>=v.a&&l<=v.b)
    ranger({k:"via",net:v.net,v,b:{x1:v.x-v.d/2,y1:v.y-v.d/2,x2:v.x+v.d/2,y2:v.y+v.d/2}});
  for(const h of trousMonde()){
    const ah=axePercage(h), r=ah.d/2;
    ranger({k:"trou",ah,b:{x1:Math.min(ah.x1,ah.x2)-r,y1:Math.min(ah.y1,ah.y2)-r,x2:Math.max(ah.x1,ah.x2)+r,y2:Math.max(ah.y1,ah.y2)+r}});
  }
  o={items,pres:(x1,y1,x2,y2)=>{
    const vus=new Set();
    for(let x=Math.floor(x1/PAS);x<=Math.floor(x2/PAS);x++)
      for(let y=Math.floor(y1/PAS);y<=Math.floor(y2/PAS);y++)
        for(const k of G.get(x+"|"+y)||[])vus.add(k);
    return [...vus].map(k=>items[k]);
  }};
  BRAS_MEMO.obs.set(l,o);
  return o;
}
function padBras(q,l){
  if(BRAS_MEMO.ver!==S.ver){BRAS_MEMO.ver=S.ver;BRAS_MEMO.m.clear();BRAS_MEMO.obs.clear();}
  const cle=l+"|"+(q.fp?q.fp.id:"")+"|"+q.n+"|"+q.x+"|"+q.y;
  const vu=BRAS_MEMO.m.get(cle);
  if(vu)return vu;
  // la pastille impose ses bras, sinon sa zone (47-zones.js), sinon la règle
  const zb=zoneDuPad(q,l);
  const tw=(q.thermalWidth>0)?q.thermalWidth:(zb&&zb.brasLarg>0)?zb.brasLarg:S.rule.thermal;
  const n=padLiaison(q,l)==="aucune"?0:(q.thermalSpokes>0)?q.thermalSpokes:(zb&&zb.brasNb>0)?zb.brasNb:4;
  const a0=(q.rot||0)+(((q.thermalAngle!=null)?q.thermalAngle:(zb&&zb.brasAngle)||0)*Math.PI/180);
  // le dégagement est peint autour de la forme de CETTE couche (padSurCouche) : les bras le traversent
  const qcb=padSurCouche(q,l)||q;
  const len=Math.max(q.w,q.h,qcb.w,qcb.h)/2+ecartThermique(q,l)+0.2;
  const cq=q.clr>0?q.clr:0;                    // isolement propre de la pastille : le plus grand avec la règle, comme KiCad
  const loin=len+tw+Math.max(maxClr(),cq)+0.1; // au-delà, rien ne peut gêner
  // les voisins, une fois pour tous les bras ; la pastille elle-même et son net ne gênent pas
  const voisins=n?brasObstacles(l).pres(q.x-loin,q.y-loin,q.x+loin,q.y+loin).filter(o=>o.k==="trou"||o.net!==q.net||!q.net):[];
  const bras=[];
  for(let k=0;k<n;k++){
    const a=a0+2*Math.PI*k/n;
    const ax={x1:q.x,y1:q.y,x2:q.x+len*Math.cos(a),y2:q.y+len*Math.sin(a)};
    const sw=Object.assign({},ax,{w:tw});
    let gene=null;
    for(const o of voisins){
      const g=o.k==="pad"?segPadDist(sw,o.pc)-Math.max(clrK(q.net,o.net,"cu",o.drill>0?"th":"smd"),cq,o.clr)
             :o.k==="trk"?distAxePiste(ax,o.t)-o.t.w/2-tw/2-Math.max(clrK(q.net,o.t.net,"cu","trk"),cq)
             :o.k==="via"?segDist(o.v.x,o.v.y,ax.x1,ax.y1,ax.x2,ax.y2)-o.v.d/2-tw/2-Math.max(clrK(q.net,o.v.net,"cu","via"),cq)
             :segSegDist(ax,o.ah)-o.ah.d/2-tw/2-Math.max(classOf(q.net).clr,cq);
      if(g<-1e-6){gene=o.k==="pad"?o.nom:o.k==="trk"?"une piste "+(o.net||"sans net"):o.k==="via"?"une via "+(o.net||"sans net"):"un trou non métallisé";break;}
    }
    if(!gene&&!axeDansCarte(ax,S.rule.edge+tw/2))gene="le bord de carte";
    bras.push({a,len,tw,ax,gene});
  }
  const r={tw,len,bras,ok:bras.filter(b=>!b.gene)};
  BRAS_MEMO.m.set(cle,r);
  return r;
}
/* LES LANIÈRES D'UNE ZONE, sur la couche l. Entre deux pastilles voisines (ou
   une pastille et une via), le cuivre que leurs dégagements laissent peut être
   plus étroit que `S.rule.cuMin` : une bande au fond d'une fente, des pointes
   à ses bouts, entre les coins arrondis des deux dégagements (carte LED_UV,
   quatre pointes autour de la LED). Ce cuivre-là se décolle et ne relie rien.
   Rend les polygones à retirer, comme des découpes de zone : l'enveloppe
   convexe des bords des deux dégagements qui sont à moins de cuMin l'un de
   l'autre — la fente seule, pas tout l'entre-deux d'un coin à l'autre. Une
   forme pleine du net de la zone (liaison directe, via du net) tient ce cuivre
   tout du long : il ne se décolle pas, rien à retirer. Écran, îlots, Gerber, IPC-2581
   et simulation s'en servent ; mémoïsé par révision.
   Pastilles, vias et pistes (droites et arcs). */
const LANIERES_MEMO={ver:-1,m:new Map()};
function enveloppeConvexe(P){
  const p=P.slice().sort((a,b)=>a.x-b.x||a.y-b.y), h=[];
  const cr=(o,a,b)=>(a.x-o.x)*(b.y-o.y)-(a.y-o.y)*(b.x-o.x);
  for(const pass of [p,p.slice().reverse()]){
    const d=h.length;
    for(const q of pass){while(h.length>=d+2&&cr(h[h.length-2],h[h.length-1],q)<=0)h.pop();h.push(q);}
    h.pop();
  }
  return h;
}
function zoneLanieres(l){
  const w=S.rule.cuMin;
  if(!(w>0)||!S.zones.some(z=>z.l===l))return [];
  if(LANIERES_MEMO.ver!==S.ver){LANIERES_MEMO.ver=S.ver;LANIERES_MEMO.m.clear();}
  if(LANIERES_MEMO.m.has(l))return LANIERES_MEMO.m.get(l);
  /* chaque forme dégagée par la zone : son bord (points tous les 0,1 mm, faits à
     la demande), sa distance à ce bord, sa boîte. Le cuivre plein du net de la
     zone (liaison directe, piste ou via du net) n'en est pas : il tient le
     cuivre qui le touche. */
  const formes=[];
  const bord=P=>{const o=[];P.forEach((a,k)=>{const b=P[(k+1)%P.length], n=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/0.1));
    for(let j=0;j<n;j++)o.push({x:a.x+(b.x-a.x)*j/n,y:a.y+(b.y-a.y)*j/n});});return o;};
  const cercle=(x,y,r,a0,a1)=>{const n=Math.max(4,Math.ceil(Math.abs(a1-a0)*r/0.1)),o=[];
    for(let k=0;k<=n;k++){const a=a0+(a1-a0)*k/n;o.push({x:x+r*Math.cos(a),y:y+r*Math.sin(a)});}return o;};
  const ligne=(a,b)=>{const n=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/0.1)),o=[];
    for(let j=0;j<=n;j++)o.push({x:a.x+(b.x-a.x)*j/n,y:a.y+(b.y-a.y)*j/n});return o;};
  // le bord d'une gélule de rayon R : un flanc, le bout arrondi, l'autre flanc, l'autre bout
  const capsule=(p,q,R)=>{
    const a=Math.atan2(q.y-p.y,q.x-p.x), nx=-Math.sin(a)*R, ny=Math.cos(a)*R;
    return ligne({x:p.x+nx,y:p.y+ny},{x:q.x+nx,y:q.y+ny}).concat(cercle(q.x,q.y,R,a+Math.PI/2,a-Math.PI/2),
      ligne({x:q.x-nx,y:q.y-ny},{x:p.x-nx,y:p.y-ny}),cercle(p.x,p.y,R,a-Math.PI/2,a-3*Math.PI/2));
  };
  // la distance à une gélule, sans appel : c'est elle que tout le calcul répète
  const dGelule=(p,q,R)=>{
    const dx=q.x-p.x, dy=q.y-p.y, L2=dx*dx+dy*dy||1;
    return (x,y)=>{let u=((x-p.x)*dx+(y-p.y)*dy)/L2;u=u<0?0:u>1?1:u;return Math.hypot(x-p.x-u*dx,y-p.y-u*dy)-R;};
  };
  const ajouter=(F,x1,y1,x2,y2)=>{F.b={x1:x1-w,y1:y1-w,x2:x2+w,y2:y2+w};formes.push(F);};
  for(const fp of S.fps)
    for(const q of padsWorld(fp)){
      if(!padLayers(fp,q).includes(l))continue;
      const qc=padSurCouche(q,l), z=qc&&zoneAt(l,q.x,q.y);
      if(!z||zoneFichier(z))continue;
      const meme=!!q.net&&q.net===z.net;
      const e=meme?(padLiaison(q,l,z)==="directe"?0:ecartThermique(q,l)):clrZone(z,q.net,"cu",q.drill>0?"th":"smd",q);
      if(meme&&e===0)continue;
      const r=Math.hypot(qc.w,qc.h)/2+e;
      /* la distance au dégagement TEL QU'IL EST TRACÉ : coins vifs pour une pastille à pans
         (padWorldPts, comme l'écran et le Gerber), ronds pour un cercle ou un oblong */
      if(qc.shape==="circ"||qc.shape==="oval"){
        ajouter({fait:()=>bord(padWorldPts(qc,e)),d:(x,y)=>padDist(x,y,qc)-e,net:q.net},q.x-r,q.y-r,q.x+r,q.y+r);
        continue;
      }
      const W=qc.w+2*e, H=qc.h+2*e, Rc=Math.min(padRadius(qc.shape,W,H),W/2,H/2);
      if(Rc>0){
        /* « rect » : coins arrondis de padRadius sur la pastille dilatée, comme padPath et le Gerber */
        const ca=Math.cos(qc.rot||0), sa=Math.sin(qc.rot||0), hx=W/2-Rc, hy=H/2-Rc;
        ajouter({rond:true,net:q.net,
          d:(x,y)=>{const dx=x-qc.x, dy=y-qc.y, u=Math.abs(dx*ca+dy*sa)-hx, v=Math.abs(-dx*sa+dy*ca)-hy;
            return Math.hypot(Math.max(u,0),Math.max(v,0))+Math.min(Math.max(u,v),0)-Rc;},
          fait:(g=0)=>{const o=[];
            for(const [sx,sy,a0] of [[1,1,0],[-1,1,Math.PI/2],[-1,-1,Math.PI],[1,-1,1.5*Math.PI]])
              for(const p of cercle(sx*hx,sy*hy,Rc+g,a0,a0+Math.PI/2))o.push({x:qc.x+p.x*ca-p.y*sa,y:qc.y+p.x*sa+p.y*ca});
            return bord(o);}},
          q.x-r,q.y-r,q.x+r,q.y+r);
        continue;
      }
      const PP=padWorldPts(qc,e);
      ajouter({fait:()=>bord(PP),d:(x,y)=>ptPolyDist(x,y,PP),net:q.net},q.x-r,q.y-r,q.x+r,q.y+r);
    }
  for(const v of S.vias){
    if(l<v.a||l>v.b)continue;
    const z=zoneAt(l,v.x,v.y);
    if(!z||zoneFichier(z)||(v.net&&v.net===z.net))continue;
    const r=v.d/2+clrZone(z,v.net,"cu","via");
    ajouter({rond:true,fait:(g=0)=>cercle(v.x,v.y,r+g,0,2*Math.PI),d:(x,y)=>Math.hypot(x-v.x,y-v.y)-r,net:v.net},v.x-r,v.y-r,v.x+r,v.y+r);
  }
  /* les pistes, par TRONÇONS (2 mm au plus ; un arc : 1 mm ou 15° au plus) : l'enveloppe d'une
     paire reste locale — celle de deux arcs entiers couvrait tout le creux d'un virage, du cuivre
     sain — et une longue diagonale ne s'apparie qu'à ses voisines. Chaque tronçon regarde la
     zone sous son milieu : une piste qui sort d'un plan partiel y est jugée là où elle y est. */
  for(const t0 of S.tracks){
    if(t0.l!==l)continue;
    const A0=arcOf(t0), len=trkLen(t0);
    const n=A0?Math.max(1,Math.ceil(Math.max(len/1,Math.abs(t0.ca)/(Math.PI/12)))):Math.max(1,Math.ceil(len/2));
    for(let k=0;k<n;k++){
      const p1=trkAt(t0,k/n), p2=trkAt(t0,(k+1)/n);
      const t=A0?{l:t0.l,net:t0.net,w:t0.w,x1:p1.x,y1:p1.y,x2:p2.x,y2:p2.y,ca:t0.ca/n}:{l:t0.l,net:t0.net,w:t0.w,x1:p1.x,y1:p1.y,x2:p2.x,y2:p2.y};
      const m=trkMid(t), z=zoneAt(l,m.x,m.y);
      if(!z||zoneFichier(z)||(t.net&&t.net===z.net))continue;
      const r=t.w/2+clrZone(z,t.net,"cu","trk"), A=arcOf(t);
      if(A){
        const b=trkBBox(t);
        const r0=r;
        ajouter({piste:true,net:t.net,d:(x,y)=>trkDist(x,y,t)-r,
                 // le bord, en boucle ordonnée : le flanc extérieur, un bout, le flanc intérieur, l'autre bout
                 rond:true,fait:(g=0)=>{const m2=Math.max(2,Math.ceil(trkLen(t)/0.1)),ext=[],int=[],r=r0+g;
                   const ang=p=>Math.atan2(p.y-A.cy,p.x-A.cx);
                   for(let j=0;j<=m2;j++){const p=trkAt(t,j/m2), a=ang(p);
                     ext.push({x:p.x+r*Math.cos(a),y:p.y+r*Math.sin(a)});int.unshift({x:p.x-r*Math.cos(a),y:p.y-r*Math.sin(a)});}
                   const q=trkAt(t,1-1/m2), a2=ang({x:t.x2,y:t.y2}), a1=ang({x:t.x1,y:t.y1});
                   const s=Math.cos(a2)*(t.y2-q.y)-Math.sin(a2)*(t.x2-q.x)>=0?1:-1;   // de quel côté part l'avant
                   return ext.concat(cercle(t.x2,t.y2,r,a2,a2+s*Math.PI),int,cercle(t.x1,t.y1,r,a1+Math.PI,a1+Math.PI+s*Math.PI));}},
                b.x1-r,b.y1-r,b.x2+r,b.y2+r);
        continue;
      }
      ajouter({piste:true,net:t.net,d:dGelule({x:t.x1,y:t.y1},{x:t.x2,y:t.y2},r),
                        rond:true,fait:(g=0)=>capsule({x:t.x1,y:t.y1},{x:t.x2,y:t.y2},r+g)},
              Math.min(t.x1,t.x2)-r,Math.min(t.y1,t.y2)-r,Math.max(t.x1,t.x2)+r,Math.max(t.y1,t.y2)+r);
    }
  }
  /* LES BORDS : la marge le long du contour de carte et de ses découpes (une gélule de rayon
     `edge` par arête, ce que rogne clipToBoard), et le contour de chaque zone là où le cuivre
     s'arrête vraiment — dans la carte, sans autre zone derrière (rayon 0,01 mm : il faut une
     épaisseur au gradient). Par tronçons de 2 mm, comme les pistes ; deux bords ne font pas
     une fente entre eux. */
  const gelule=(a,b,rg,net)=>{
    const len=Math.hypot(b.x-a.x,b.y-a.y), n=Math.max(1,Math.ceil(len/2));
    if(len<1e-6)return;
    for(let k=0;k<n;k++){
      const p={x:a.x+(b.x-a.x)*k/n,y:a.y+(b.y-a.y)*k/n}, q={x:a.x+(b.x-a.x)*(k+1)/n,y:a.y+(b.y-a.y)*(k+1)/n};
      ajouter({piste:true,bord:true,net,d:dGelule(p,q,rg),
               rond:true,fait:(g=0)=>capsule(p,q,rg+g)},
              Math.min(p.x,q.x)-rg,Math.min(p.y,q.y)-rg,Math.max(p.x,q.x)+rg,Math.max(p.y,q.y)+rg);
    }
  };
  const BP=boardPoly(), me=S.rule.edge;
  if(me>0)for(const R of [BP].concat(boardCutouts()))
    R.forEach((a,k)=>gelule(a,R[(k+1)%R.length],me,"\0bord"));
  S.zones.forEach((z,iz)=>{
    if(z.l!==l||z.larme||z.plein||z.pts.length<3||zoneFichier(z))return;
    z.pts.forEach((a,k)=>{
      const b=z.pts[(k+1)%z.pts.length], len=Math.hypot(b.x-a.x,b.y-a.y);
      if(len<1e-6)return;
      // juste dehors, au milieu de l'arête : hors carte ou sous une autre zone, ce n'est pas un bord de cuivre
      const mx=(a.x+b.x)/2, my=(a.y+b.y)/2, ux=-(b.y-a.y)/len*0.02, uy=(b.x-a.x)/len*0.02;
      const h=zoneContient(z,mx+ux,my+uy)?{x:mx-ux,y:my-uy}:{x:mx+ux,y:my+uy};
      if(!inPoly(h.x,h.y,BP)||polyEdgeDist(h.x,h.y,BP)<=me||zoneAt(l,h.x,h.y))return;
      gelule(a,b,0.01,"\0zone"+iz);
    });
  });
  /* les paires proches, par cases de 2 mm : une piste longue rendait inutile un balayage en x */
  const G=new Map(), PAS=2;
  formes.forEach((F,k)=>{
    for(let x=Math.floor(F.b.x1/PAS);x<=Math.floor(F.b.x2/PAS);x++)
      for(let y=Math.floor(F.b.y1/PAS);y<=Math.floor(F.b.y2/PAS);y++){const c=x+"|"+y;let A=G.get(c);if(!A)G.set(c,A=[]);A.push(k);}
  });
  const pts=F=>F.pts||(F.pts=F.fait());
  // seuls les points en face de l'autre forme (dans sa boîte) passent la mesure exacte
  const face=(F,H)=>pts(F).filter(p=>p.x>=H.b.x1&&p.x<=H.b.x2&&p.y>=H.b.y1&&p.y<=H.b.y2&&H.d(p.x,p.y)<w);
  /* r : le rayon du disque. Le gradient de la distance d'une forme, puis son bord poussé de r ;
     les centres où le disque touche les deux formes à la fois (d_A = d_B = r) sont les
     changements de signe de d_B − r le long de ce bord, affinés par Newton. */
  const r=w/2, ro=r-Math.min(0.003,r/10);
  const grad=(F,x,y)=>{const e=1e-4, gx=F.d(x+e,y)-F.d(x-e,y), gy=F.d(x,y+e)-F.d(x,y-e), n=Math.hypot(gx,gy)||1;return {x:gx/n,y:gy/n};};
  const pousse=(F,p)=>{const g=grad(F,p.x,p.y), k=r-F.d(p.x,p.y);return {x:p.x+k*g.x,y:p.y+k*g.y};};
  const dec=F=>{
    if(F.dec)return F.dec;
    if(F.rond)return F.dec=F.fait(r);      // cercles et gélules : le bord décalé se calcule, sans gradient
    const Q=pts(F).map(p=>pousse(F,p)), o=[];
    // autour d'un coin vif, le bord décalé tourne d'un arc : on le garnit tous les 0,05 mm
    Q.forEach((a,k)=>{
      const b=Q[(k+1)%Q.length], n=Math.min(40,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/0.12));
      o.push(a);
      for(let j=1;j<n;j++)o.push(pousse(F,pousse(F,{x:a.x+(b.x-a.x)*j/n,y:a.y+(b.y-a.y)*j/n})));
    });
    return F.dec=o;
  };
  const affine=(c,A,B)=>{
    for(let k=0;k<4;k++){
      const a=A.d(c.x,c.y)-r, b=B.d(c.x,c.y)-r;
      if(Math.abs(a)<1e-6&&Math.abs(b)<1e-6)break;
      const ga=grad(A,c.x,c.y), gb=grad(B,c.x,c.y), det=ga.x*gb.y-ga.y*gb.x;
      if(Math.abs(det)<1e-3)break;
      c={x:c.x-(a*gb.y-b*ga.y)/det,y:c.y-(ga.x*b-gb.x*a)/det};
    }
    return c;
  };
  const croise=(A,B)=>{
    const vu=(A.cr||(A.cr=new Map())).get(B);      // la troisième forme (cote) redemande les mêmes paires
    if(vu)return vu;
    const Q=dec(A), C=[], f=q=>(q.x<B.b.x1||q.x>B.b.x2||q.y<B.b.y1||q.y>B.b.y2)?1:B.d(q.x,q.y)-r;
    let qp=Q[Q.length-1], fp=f(qp);
    for(const q of Q){
      const fq=f(q);
      if((fp<0)!==(fq<0)){const u=fp/(fp-fq);C.push(affine({x:qp.x+(q.x-qp.x)*u,y:qp.y+(q.y-qp.y)*u},A,B));}
      qp=q;fp=fq;
    }
    A.cr.set(B,C);
    return C;
  };
  const pied=(F,c,k)=>{const g=grad(F,c.x,c.y);return {x:c.x-k*g.x,y:c.y-k*g.y};};   // le point de F en face de c, k plus loin
  const arc=(c,p,q)=>{                                                              // l'arc court du disque (rayon ro), de p à q
    const a0=Math.atan2(p.y-c.y,p.x-c.x);let da=Math.atan2(q.y-c.y,q.x-c.x)-a0;
    da-=2*Math.PI*Math.round(da/(2*Math.PI));
    const n=Math.max(2,Math.ceil(Math.abs(da)/(Math.PI/12))), o=[];
    for(let k=0;k<=n;k++)o.push({x:c.x+ro*Math.cos(a0+da*k/n),y:c.y+ro*Math.sin(a0+da*k/n)});
    return o;
  };
  /* UNE TROISIÈME FORME dans le disque posé en c entre A et B : il n'y tient pas. Les tronçons
     voisins d'une même piste (ou d'un même bord) n'en sont pas : leur jonction n'est pas du cuivre. */
  const tiers=(c,A,B)=>{
    for(const k of (G.get(Math.floor(c.x/PAS)+"|"+Math.floor(c.y/PAS))||[])){
      const T=formes[k];
      if(T===A||T===B||c.x<T.b.x1||c.x>T.b.x2||c.y<T.b.y1||c.y>T.b.y2)continue;
      if(T.piste&&T.net&&(T.net===A.net||T.net===B.net))continue;
      if(T.d(c.x,c.y)<r-1e-3)return T;
    }
    return null;
  };
  /* Le côté d'une fente, de l'intérieur de A à l'intérieur de B : l'arc du disque posé en c.
     Si une troisième forme T l'en empêche, le disque se pose entre A et T puis entre T et B
     (les centres les plus proches de c) et le bord passe par T ; si là non plus il ne tient
     pas — trois dégagements autour d'une poche — la poche part entière, par l'intérieur de T. */
  const proche=(L,c)=>L.slice().sort((p,q)=>Math.hypot(p.x-c.x,p.y-c.y)-Math.hypot(q.x-c.x,q.y-c.y))[0];
  const cote=(A,B,c,T)=>{
    const A1=pied(A,c,r+0.05), B1=pied(B,c,r+0.05);
    if(!T)return [A1].concat(arc(c,pied(A,c,ro),pied(B,c,ro)),[B1]);
    const ca=proche(croise(A,T),c), cb=proche(croise(T,B),c);
    if(ca&&cb&&!tiers(ca,A,T)&&!tiers(cb,T,B))return [A1].concat(cote(A,T,ca,null),cote(T,B,cb,null),[B1]);
    return [A1,pied(T,c,T.d(c.x,c.y)+0.05),B1];
  };
  const out=[], vues=new Set();
  for(const cases of G.values())
    for(let i=0;i<cases.length;i++)
      for(let j=i+1;j<cases.length;j++){
        const a=cases[i], b=cases[j], cle=a<b?a+"|"+b:b+"|"+a;
        if(vues.has(cle))continue;
        vues.add(cle);
        const A=formes[a], B=formes[b];
        if(A.b.x2<B.b.x1||B.b.x2<A.b.x1||A.b.y2<B.b.y1||B.b.y2<A.b.y1)continue;
        // une piste et ce qui est de son net (segment suivant, sa pastille) : la jonction, pas une fente
        if((A.piste||B.piste)&&A.net&&A.net===B.net)continue;
        if(A.bord&&B.bord)continue;
        const C=croise(A,B);
        if(C.length===2){
          /* LA FERMETURE DE RAYON cuMin/2 (l'« Inflate » de KiCad, zone_filler.cpp) : le cuivre
             garde tout ce qu'un disque de ce rayon peut atteindre. Entre deux dégagements, le
             disque bute en deux centres ; ce qui reste au-delà de ses deux arcs part, bordé de
             congés. Les cordes rentrent de 0,05 mm dans chaque dégagement : rien ne reste au bord.
             L'arc est tracé 3 µm en deçà du disque (ro) : il coupe franchement le bord du
             dégagement au lieu de lui être tangent, ce qu'aucun calcul booléen (IPC-2581) n'aime. */
          const [c1,c2]=C, t1=tiers(c1,A,B), t2=tiers(c2,A,B);
          const h=Math.hypot(c2.x-c1.x,c2.y-c1.y)/2, Ps=[];
          if(t1||t2||h>=ro)Ps.push(cote(A,B,c1,t1).concat(cote(A,B,c2,t2).reverse()));
          else{
            // les deux disques se recouvrent : un éclat de chaque côté, jusqu'au point où les arcs se croisent
            const a1=pied(A,c1,ro), b1=pied(B,c1,ro), a2=pied(A,c2,ro), b2=pied(B,c2,ro);
            const A1=pied(A,c1,r+0.05), B1=pied(B,c1,r+0.05), A2=pied(A,c2,r+0.05), B2=pied(B,c2,r+0.05);
            const k=Math.sqrt(ro*ro-h*h)/(2*h||1), mx=(c1.x+c2.x)/2, my=(c1.y+c2.y)/2;
            let I={x:mx-(c2.y-c1.y)*k,y:my+(c2.x-c1.x)*k}, J={x:mx+(c2.y-c1.y)*k,y:my-(c2.x-c1.x)*k};
            if(A.d(J.x,J.y)<A.d(I.x,I.y))[I,J]=[J,I];
            Ps.push([A1].concat(arc(c1,a1,I),arc(c2,I,a2),[A2]),[B1].concat(arc(c1,b1,J),arc(c2,J,b2),[B2]));
          }
          for(const P of Ps){
            if(signedArea(P)<0)P.reverse();          // toutes de même sens, comme les enveloppes
            if(signedArea(P)>1e-5)out.push(P);
          }
          continue;
        }
        if(!C.length)continue;
        // formes qui se traversent (plus de deux croisements) : l'enveloppe des bords en regard
        const pres=face(A,B).concat(face(B,A));
        if(pres.length<3)continue;
        const H=enveloppeConvexe(pres);
        if(H.length>=3&&Math.abs(signedArea(H))>1e-4)out.push(H);
      }
  LANIERES_MEMO.m.set(l,out);
  return out;
}
/* Écart cuivre à cuivre entre deux pastilles : sommets de chacune contre
   l'autre, et bords qui se croisent. Mesurer du centre de l'une, moins son
   demi petit côté, rendait 0,85 mm pour deux pastilles 2×0,5 bout à bout
   écartées de 0,10 mm. */
function padPadDist(a,b){
  const A=padWorldPts(a), B=padWorldPts(b);
  // le centre de l'une dans l'autre : deux pastilles confondues ont leurs
  // sommets sur le bord de l'autre (écart 0), pas dedans
  let best=Math.min(padDist(a.x,a.y,b),padDist(b.x,b.y,a));
  for(const p of A)best=Math.min(best,padDist(p.x,p.y,b));
  for(const p of B)best=Math.min(best,padDist(p.x,p.y,a));
  if(best>0)
    for(let i=0;i<A.length;i++)
      for(let j=0;j<B.length;j++){
        const a1=A[i],a2=A[(i+1)%A.length],b1=B[j],b2=B[(j+1)%B.length];
        // bords qui se croisent : les cuivres se recouvrent (profondeur non mesurée)
        if(segCross({x1:a1.x,y1:a1.y,x2:a2.x,y2:a2.y},{x1:b1.x,y1:b1.y,x2:b2.x,y2:b2.y}))return -1e-3;
      }
  /* Écart nul : bord à bord, ou recouvrement dont tous les sommets tombent
     sur le bord de l'autre (deux pastilles de même hauteur décalées d'une
     demi-largeur). Rétrécies d'un micron, les premières se séparent, les
     secondes se recouvrent encore. */
  if(best===0&&!a.retreci){
    const r=q=>Object.assign({},q,{retreci:true,w:q.w-2e-3,h:q.h-2e-3},
      Array.isArray(q.pts)?{pts:polyOffset(q.pts,-1e-3)}:{},q.chamfer!=null?{chamfer:Math.max(0,q.chamfer-1e-3)}:{});
    if(padPadDist(r(a),r(b))<0)return -1e-3;
  }
  return best;
}
function inBoard(x,y,m){
  const P=boardPoly();
  if(!inPoly(x,y,P))return false;
  if(m&&polyEdgeDist(x,y,P)<m)return false;
  for(const D of boardCutouts()){
    if(inPoly(x,y,D))return false;
    if(m&&polyEdgeDist(x,y,D)<m)return false;
  }
  return true;
}
/* Une fente dans la carte : ses deux bouts dedans, et tout son axe à `m` du
   contour et des découpes — une encoche entre les deux bouts compte aussi */
function axeDansCarte(a,m){
  if(!inBoard(a.x1,a.y1,0)||!inBoard(a.x2,a.y2,0))return false;
  for(const P of [boardPoly(),...boardCutouts()])
    for(let i=0,j=P.length-1;i<P.length;j=i++)
      if(segSegDist(a,{x1:P[j].x,y1:P[j].y,x2:P[i].x,y2:P[i].y})<m)return false;
  return true;
}
/* La même marge pour l'axe d'une piste du net `net` sur la couche `l`, une
   pastille de bord mise à part : celle dont le centre est dans la marge
   (demi-trou, doigt de tranche) est posée là exprès, et la piste qui la
   rejoint n'est pas jugée à moins de `m` de son cuivre. DRC et routeur. */
function axePisteAuBord(a,m,net,l){
  if(axeDansCarte(a,m))return true;
  const qs=[];
  if(net)for(const fp of S.fps)for(const q of padsWorld(fp))
    if(q.net===net&&!inBoard(q.x,q.y,S.rule.edge)&&padLayers(fp,q).includes(l))qs.push(q);
  if(!qs.length)return false;
  // shortcut: axe échantillonné au 0,05 mm, une encoche plus étroite entre deux points échappe ; passer au découpage exact du segment si cela compte
  const n=Math.max(1,Math.ceil(dist(a.x1,a.y1,a.x2,a.y2)/0.05));
  for(let i=0;i<=n;i++){
    const x=a.x1+(a.x2-a.x1)*i/n, y=a.y1+(a.y2-a.y1)*i/n;
    if(!inBoard(x,y,m)&&!qs.some(q=>padDist(x,y,q)<m))return false;
  }
  return true;
}
/* ---------- angles aigus piste / pastille ----------
   La piste qui entre en biais dans une pastille forme avec son bord le même V
   qu'entre deux segments : le coin sous la piste piège le bain de gravure.
   On coupe l'axe de la piste (prolongé d'une demi-largeur : un bout posé au
   ras du bord compte) avec le contour de la pastille, et on mesure l'angle à
   chaque traversée. Près d'un sommet du contour, le cuivre de la piste comble
   le coin : rien à dire. Même seuil que entre deux segments (ACUTE_MAX).
   shortcut: pastilles rondes et oblongues non jugées (pas de bord droit), à
   reprendre si le cas se présente. */
function acutePadDrc(out,pads){
  const G=new Map(), cle=(i,j)=>i+","+j;
  for(const p of pads){
    const q=p.q;
    if(q.shape==="circ"||q.shape==="oval"||!q.net)continue;
    const P=padWorldPts(q,0), b=polyBBox(P);
    const e={p,P,b};
    for(let i=Math.floor(b.x1/CELL);i<=Math.floor(b.x2/CELL);i++)
      for(let j=Math.floor(b.y1/CELL);j<=Math.floor(b.y2/CELL);j++){
        const k=cle(i,j);(G.get(k)||G.set(k,[]).get(k)).push(e);
      }
  }
  if(!G.size)return;
  for(const t of S.tracks){
    if(isArc(t)||!t.net)continue;
    const L=dist(t.x1,t.y1,t.x2,t.y2);
    if(L<1e-9)continue;
    const ux=(t.x2-t.x1)/L, uy=(t.y2-t.y1)/L, h=t.w/2;
    const a={x1:t.x1-ux*h,y1:t.y1-uy*h,x2:t.x2+ux*h,y2:t.y2+uy*h};
    const vus=new Set();
    for(let i=Math.floor(Math.min(a.x1,a.x2)/CELL);i<=Math.floor(Math.max(a.x1,a.x2)/CELL);i++)
      for(let j=Math.floor(Math.min(a.y1,a.y2)/CELL);j<=Math.floor(Math.max(a.y1,a.y2)/CELL);j++)
        for(const e of G.get(cle(i,j))||[]){
          if(vus.has(e))continue;
          vus.add(e);
          const {p,P,b}=e;
          if(p.q.net!==t.net||!p.layers.includes(t.l))continue;
          if(Math.max(a.x1,a.x2)<b.x1||Math.min(a.x1,a.x2)>b.x2||Math.max(a.y1,a.y2)<b.y1||Math.min(a.y1,a.y2)>b.y2)continue;
          let pire=null;
          for(let k=0;k<P.length;k++){
            const A=P[k], B=P[(k+1)%P.length];
            const ex=B.x-A.x, ey=B.y-A.y, el=Math.hypot(ex,ey);
            if(el<1e-9)continue;
            const den=(a.x2-a.x1)*ey-(a.y2-a.y1)*ex;
            if(Math.abs(den)<1e-12)continue;           // parallèle au bord : pas de coin
            const wx=A.x-a.x1, wy=A.y-a.y1;
            const s=(wx*ey-wy*ex)/den, u=(wx*(a.y2-a.y1)-wy*(a.x2-a.x1))/den;
            if(s<0||s>1||u<0||u>1)continue;
            if(Math.min(u,1-u)*el<h)continue;          // au coin de la pastille : comblé par la piste
            const deg=Math.acos(Math.min(1,Math.abs(ux*ex+uy*ey)/el))*180/Math.PI;
            if(deg<ACUTE_MAX&&(!pire||deg<pire.deg))
              pire={deg,x:a.x1+s*(a.x2-a.x1),y:a.y1+s*(a.y2-a.y1)};
          }
          if(pire)out.push({info:true,x:pire.x,y:pire.y,l:t.l,
            msg:"Angle aigu de "+fmt(pire.deg,0)+"° entre la piste et la pastille "+p.tag+" ("+t.net+
                ") : le coin sous la piste piège le bain de gravure, entrez dans l'axe du bord"});
        }
  }
}
function runDrc(){
  const out=[];
  conn(true);              // le contrôle exige l'analyse fine des îlots
  const pads=[];
  for(const fp of S.fps)
    for(const q of padsWorld(fp))
      pads.push({q,fp,layers:padLayers(fp,q),tag:padDesig(fp,q)});

  /* ---------- isolations ----------
     Les conflits se comptaient deux à deux : toutes les pistes contre toutes
     les pistes, toutes les pastilles contre toutes les pastilles. Le coût y
     était le carré du nombre d'objets, et c'était le vrai point noir du
     contrôle sur une carte chargée. Le modèle du monde (`11-pns-node.js`) range
     le cuivre dans un index spatial : on n'interroge plus qu'un voisinage.
     Les mesures et les seuils n'ont pas bougé d'un micron — `pnsPairGap`
     rappelle exactement les fonctions d'ici, et `PNS_EPS` vaut la tolérance de
     ce contrôle. Les messages sont rangés par famille avant d'être versés :
     l'index, lui, rend le voisinage dans l'ordre du hachage.
     Deux nouveautés, que le balayage croisé ne voyait pas : deux vias trop
     proches — le contrôle les ignorait purement et simplement — et le fait que
     le routeur, désormais, juge du même œil. */
  const N=pnsWorld();
  const vu=new Map(), idOf=new Map();
  /* Une piste circulaire entre dans le monde en une vingtaine de cordes : sans
     cela, un même défaut d'isolation se serait écrit vingt fois, une par corde.
     C'est la piste qui compte, pas le morceau par lequel on l'a mesurée ; on
     garde l'écart le plus petit de toutes ses cordes. */
  const uid=it=>{const o=it.arc||(it.k==="P"?it.src:it);let k=idOf.get(o);if(k==null)idOf.set(o,k=idOf.size);return k;};
  const cle=(a,b)=>{const i=uid(a), j=uid(b);return i<j?i+"|"+j:j+"|"+i;};
  const tagOf=it=>padDesig(it.fp,it.src)+(it.trouSeul?" (trou, sans pastille sur cette couche)":"");
  const bTT=[], bTP=[], bV=[], bPP=[];
  for(const a of N.all())
    for(const b of N.colliding(a)){
      if(a.npth||b.npth)continue;       // les trous NPTH ont leur propre bloc, plus bas
      if(a.ko||b.ko)continue;           // le keep-out aussi (keepoutDrc, 50-couches.js)
      if(a.src&&a.src.texte&&b.src&&b.src.texte)continue;   // deux traits d'un texte cuivre se touchent
      const k=cle(a,b), gap=Math.max(0,pnsPairGap(a,b)), deja=vu.get(k);
      if(deja&&deja.gap<=gap)continue;
      const d=fmt(gap,3);
      let bk=null, e=null;
      /* La cote exigée est dite en clair : sans elle, une case de la matrice
         relevée pour les vias seulement resterait invisible dans la liste, et
         deux défauts de 0,2 mm se liraient comme le même défaut. */
      const req=" : la règle en exige "+fmt(pnsClrPair(a,b),3)+" mm";
      if(a.k==="S"&&b.k==="S")
        bk=bTT,e={x:(a.seg.x1+a.seg.x2+b.seg.x1+b.seg.x2)/4,
                  y:(a.seg.y1+a.seg.y2+b.seg.y1+b.seg.y2)/4, l:a.l0,
          msg:"Isolation piste/piste "+d+" mm ("+(a.net||"?")+" / "+(b.net||"?")+")"+req};
      else if(a.k==="P"&&b.k==="P"){
        // même empreinte : jugée plus bas, sur une autre règle et sans couches
        if(a.fp!==b.fp)
          bk=bPP,e={x:(a.q.x+b.q.x)/2,y:(a.q.y+b.q.y)/2,l:a.l0,
            msg:"Pastilles trop proches : "+tagOf(a)+" / "+tagOf(b)};
      }else if(a.k==="V"&&b.k==="V")
        bk=bV,e={x:(a.v.x+b.v.x)/2,y:(a.v.y+b.v.y)/2,l:a.l0,
          msg:"Isolation via/via "+d+" mm ("+(a.net||"?")+" / "+(b.net||"?")+")"+req};
      else{
        const s=a.k==="S"?a:(b.k==="S"?b:null);
        const v=a.k==="V"?a:(b.k==="V"?b:null);
        const p=a.k==="P"?a:(b.k==="P"?b:null);
        /* Le défaut se pose sur la piste, au plus près de la pastille : posé au centre
           de la pastille, deux pistes y partageaient la même clé d'exclusion, et
           tolérer l'une masquait le court-circuit de l'autre. */
        /* Même raison pour le via : sur la piste au plus près, ou à mi-chemin du via et de la pastille. */
        if(s&&p)bk=bTP,e={...drcSurPiste(s.seg,p.q.x,p.q.y),l:s.l0,
          msg:"Isolation piste/pastille "+tagOf(p)+" : "+d+" mm"+req};
        else if(v&&s)bk=bV,e={...drcSurPiste(s.seg,v.v.x,v.v.y),l:s.l0,
          msg:"Isolation via/piste "+d+" mm"+req};
        else if(v&&p)bk=bV,e={x:r3((v.v.x+p.q.x)/2),y:r3((v.v.y+p.q.y)/2),l:v.l0,
          msg:"Isolation via/pastille "+tagOf(p)+" : "+d+" mm"+req};
      }
      if(!e)continue;
      if(deja){Object.assign(deja.e,e);deja.gap=gap;}   // corde plus serrée : on réécrit l'entrée
      else{bk.push(e);vu.set(k,{e,gap});}
    }
  for(const e of bTT)out.push(e);
  for(const e of bTP)out.push(e);
  for(const e of bV)out.push(e);
  /* ---------- trou à trou ----------
     L'isolation ci-dessus ne juge que les nets DIFFÉRENTS : deux vias d'un même
     net, elle les laisse passer, et à juste titre — du cuivre déjà relié n'a
     aucune isolation à tenir. Les deux PERÇAGES, eux, ne s'en moquent pas : la
     bande de stratifié qui les sépare, c'est le foret qui la réclame, et il ne
     sait pas ce qu'est un net. Deux trous trop voisins, c'est une paroi qui
     casse au perçage ; deux trous qui se recouvrent, c'est un seul trou déchiré,
     que le fichier de perçage rend illisible. Le cas naît d'un double clic sur
     une couture de masse, d'un via reposé sur un via déjà là, ou d'une paire
     différentielle qui change deux fois de couche au même endroit — et rien ne
     le signalait.
     La mesure est celle que l'anti-collision applique à la pose (`viaTrou`) :
     le routeur et le contrôle ne peuvent pas juger différemment.
     On ne rapproche que ce qui partage une couche : deux vias enterrés sur des
     plages disjointes empilés au même point sont une technique, pas un défaut.
     Les pastilles traversantes comptent comme des perçages, ce qu'elles sont. */
  const hcl=holeClr();
  const neuf=(a,b)=>{const k=cle(a,b);if(vu.has(k))return false;vu.set(k,null);return true;};   // une paire déjà jugée plus haut ne l'est pas deux fois
  for(const a of N.all()){
    if(a.k!=="V"||!(a.v.drill>0))continue;
    const r=a.v.d/2+hcl;
    for(const b of N.query(a.l0,a.l1,a.v.x-r,a.v.y-r,a.v.x+r,a.v.y+r)){
      if(b.npth)continue;                 // un trou NPTH : jugé par son bloc, sur son axe
      if(b===a||!neuf(a,b))continue;
      let d=0,cx=0,cy=0,qui="";
      // deux micro-vias empilés au même point : c'est une technique, jugée plus bas
      const pile=b.k==="V"&&viaEmpilable(a.v,b.v);
      if(pile&&dist(a.v.x,a.v.y,b.v.x,b.v.y)<=1e-6)continue;
      if(b.k==="V"){d=b.v.drill;cx=b.v.x;cy=b.v.y;
        qui="deux vias ("+(a.net||"sans net")+" / "+(b.net||"sans net")+")";}
      else if(b.k==="P"&&b.q.drill>0){d=b.q.drill;cx=b.q.x;cy=b.q.y;
        qui="un via et la pastille "+padDesig(b.fp,b.src);}
      else continue;
      /* une fente se mesure sur son axe ; un rond, de centre à centre comme avant */
      const ax=b.k==="P"&&b.q.slot?axePercage(b.q):null;
      const e=(ax?segDist(a.v.x,a.v.y,ax.x1,ax.y1,ax.x2,ax.y2):dist(a.v.x,a.v.y,cx,cy))-a.v.drill/2-d/2;
      if(e>=hcl-1e-6)continue;
      if(pile){
        // percés au laser dans deux diélectriques : seul le recouvrement compte
        if(e<-1e-6)out.push({via:a.v,x:(a.v.x+cx)/2,y:(a.v.y+cy)/2,l:a.l0,
          msg:"Micro-vias ni empilés ni décalés (net "+a.v.net+") : le second se pose à moitié dans le creux du "+
              "premier. Empilez-les au même point, ou décalez-les d'au moins "+fmt((a.v.drill+d)/2,3)+" mm"});
        continue;
      }
      out.push({via:a.v,x:(a.v.x+cx)/2,y:(a.v.y+cy)/2,l:a.l0,
        msg:dist(a.v.x,a.v.y,cx,cy)<1e-6
          ? "Deux perçages au même point ("+qui+") : un seul suffit"
          : e<-1e-6
          ? "Perçages qui se recouvrent de "+fmt(-e,3)+" mm ("+qui+
            ") : les deux trous n'en font qu'un, déchiré"
          : "Trou à trou de "+fmt(e,3)+" mm ("+qui+") : la règle en exige "+
            fmt(hcl,3)+" mm"});
    }
  }
  for(const v of S.vias)
    if(!inBoard(v.x,v.y,S.rule.edge+v.d/2))
      out.push({x:v.x,y:v.y,l:v.a,msg:"Via hors du contour de carte ou trop près du bord"});
  /* trous de carte et trous d'empreinte, contrôlés de la même façon. Une
     pastille de l'empreinte qui porte le trou peut en être plus près que
     l'écartement — la fiche l'a voulu (couronne d'une entretoise, pattes d'un
     connecteur) — mais jamais le recouvrir */
  const trous=trousMonde();
  const sienne=(h,p,e)=>h.fp&&h.fp===p.fp&&e>=-1e-6;
  if(trous.length){                     // hcl : holeClr(), comme les vias (0 permis)
    const axes=new Map(trous.map(h=>[h,axePercage(h)]));
    const rond=a=>a.x1===a.x2&&a.y1===a.y2;
    for(const h of trous){
      const a=axes.get(h);
      if(!(rond(a)?inBoard(h.x,h.y,h.d/2+S.rule.edge):axeDansCarte(a,h.d/2+S.rule.edge)))
        out.push({x:h.x,y:h.y,msg:"Trou NPTH Ø"+fmt(h.d,2)+" hors du contour de carte ou trop près du bord"});
    }
    for(let i=0;i<trous.length;i++){
      for(let j=i+1;j<trous.length;j++){
        const h1=trous[i], h2=trous[j], a1=axes.get(h1), a2=axes.get(h2);
        const e=(rond(a1)&&rond(a2)?dist(h1.x,h1.y,h2.x,h2.y):segSegDist(a1,a2))-h1.d/2-h2.d/2;
        if(e<hcl-1e-6){
          out.push({x:(h1.x+h2.x)/2,y:(h1.y+h2.y)/2,
            msg:e<-1e-6
              ? "Trous NPTH qui se recouvrent ("+fmt(-e,3)+" mm)"
              : "Trou à trou NPTH de "+fmt(e,3)+" mm : la règle exige "+fmt(hcl,3)+" mm"});
        }
      }
    }
    for(const h of trous){
      for(const v of S.vias){
        const a=axes.get(h);
        const e=(rond(a)?dist(h.x,h.y,v.x,v.y):segDist(v.x,v.y,a.x1,a.y1,a.x2,a.y2))-h.d/2-v.drill/2;
        if(e<hcl-1e-6){
          out.push({x:(h.x+v.x)/2,y:(h.y+v.y)/2,
            msg:"Trou NPTH Ø"+fmt(h.d,2)+" trop proche du perçage de via ("+fmt(Math.max(0,e),3)+" mm, min "+fmt(hcl,3)+" mm)"});
        }
        // le cuivre du via, lui, tient l'isolation de sa classe, comme une piste
        const clr=(classOf(v.net)&&classOf(v.net).clr)||0.25;
        const ec=e+v.drill/2-v.d/2;
        if(ec<clr-1e-6){
          // à mi-chemin, pas au centre du trou : une exclusion ne couvre pas un autre via au même trou
          out.push({x:r3((h.x+v.x)/2),y:r3((h.y+v.y)/2),l:v.a,
            msg:"Cuivre trop proche du trou NPTH Ø"+fmt(h.d,2)+" (via "+(v.net||"sans net")+" à "+fmt(Math.max(0,ec),3)+" mm, min "+fmt(clr,3)+" mm)"});
        }
      }
    }
    for(const h of trous){
      for(const p of pads){
        if(p.q.drill>0){
          const a=axes.get(h), b=axePercage(p.q);
          const e=(rond(a)&&rond(b)?dist(h.x,h.y,p.q.x,p.q.y):segSegDist(a,b))-h.d/2-p.q.drill/2;
          if(e<hcl-1e-6){
            out.push({x:(h.x+p.q.x)/2,y:(h.y+p.q.y)/2,
              msg:"Trou NPTH Ø"+fmt(h.d,2)+" trop proche du perçage de "+p.tag+" ("+fmt(Math.max(0,e),3)+" mm, min "+fmt(hcl,3)+" mm)"});
          }
        }
      }
    }
    for(const h of trous){
      for(const t of S.tracks){
        const clr=(classOf(t.net)&&classOf(t.net).clr)||0.25;
        const e=distAxePiste(axes.get(h),t)-t.w/2-h.d/2;
        if(e<clr-1e-6){
          out.push({...drcSurPiste(t,h.x,h.y),l:t.l,
            msg:"Cuivre trop proche du trou NPTH Ø"+fmt(h.d,2)+" (piste "+(t.net||"sans net")+" à "+fmt(Math.max(0,e),3)+" mm, min "+fmt(clr,3)+" mm)"});
        }
      }
      for(const p of pads){
        const clr=(classOf(p.q.net)&&classOf(p.q.net).clr)||0.25;
        const a=axes.get(h);
        const e=rond(a)?padDist(h.x,h.y,p.q)-h.d/2:segPadDist({...a,w:a.d},p.q);
        if(e<clr-1e-6&&!sienne(h,p,e)){
          out.push({x:r3((h.x+p.q.x)/2),y:r3((h.y+p.q.y)/2),l:p.layers[0],
            msg:"Pastille "+p.tag+" trop proche du trou NPTH Ø"+fmt(h.d,2)+" ("+fmt(Math.max(0,e),3)+" mm, min "+fmt(clr,3)+" mm)"});
        }
      }
    }
  }
  for(const e of bPP)out.push(e);
  /* une fente plus longue que sa pastille sort du cuivre : le foret coupe
     l'anneau (le minimum d'anneau face au fabricant est dans l'audit) */
  for(const fp of S.fps)
    for(const q of padsWorld(fp))
      if(q.drill>0&&q.slot>q.drill&&(q.slot>Math.max(q.w,q.h)+1e-6||q.drill>Math.min(q.w,q.h)+1e-6))
        out.push({x:q.x,y:q.y,l:0,
          msg:"Fente de la pastille "+padDesig(fp,q)+" ("+fmt(q.drill,2)+" × "+fmt(q.slot,2)+" mm) plus grande que sa pastille ("+
              fmt(q.w,2)+" × "+fmt(q.h,2)+" mm) : le foret coupe l'anneau"});
  /* ---------- pastilles d'une même empreinte ----------
     Deux pastilles d'une même empreinte se touchent presque, par construction :
     un QFN au pas de 0,5 mm n'a pas 0,25 mm entre ses plages, et ce n'est pas
     un défaut de la carte. Le recouvrement franc, lui, ne peut venir que d'un
     dessin fait à la main — et deux nets qui se recouvrent sont un
     court-circuit. La règle ne regarde pas les couches : une pastille dessinée
     par-dessus une autre est fautive où qu'elle soit. C'est pour cela qu'elle
     reste hors de l'index, qui ne rapproche que ce qui partage une couche. */
  const parFp=new Map();
  for(const p of pads){
    let a=parFp.get(p.fp);
    if(!a)parFp.set(p.fp,a=[]);
    a.push(p);
  }
  /* Joindre deux nets en un point est parfois voulu — deux masses réunies sous
     un convertisseur, un pont de zéro ohm dessiné en cuivre. La règle
     « autoriser les court-circuits » se tait alors, plutôt que de répéter
     quinze fois un défaut qu'on a posé exprès. */
  /* L'isolement propre d'une pastille (`q.clr`), lui, vaut aussi contre ses
     voisines : posé à la main, il dit l'écart voulu ; le plus grand des deux,
     comme KiCad. */
  /* Un pont de nets (`fp.netTie`, comme le net_tie_pad_groups de KiCad) est
     fait pour réunir ses nets : les pastilles d'un même groupe se touchent exprès. */
  for(const g of parFp.values())
    for(let i=0;i<g.length;i++)
      for(let j=i+1;j<g.length;j++){
        const a=g[i], b=g[j];
        if(!(a.q.net&&b.q.net&&a.q.net!==b.q.net)||netTieRelie(a.fp,a.q,b.q))continue;
        const e=padPadDist(a.q,b.q), c=Math.max(a.q.clr>0?a.q.clr:0,b.q.clr>0?b.q.clr:0);
        if(e<-1e-6){
          if(!S.rule.short)
            out.push({x:(a.q.x+b.q.x)/2,y:(a.q.y+b.q.y)/2,l:a.layers[0],
              msg:"Pastilles superposées : "+a.tag+" / "+b.tag+
                  " ("+a.q.net+" / "+b.q.net+")"});
        }else if(e<c-1e-6&&a.layers.some(l=>b.layers.includes(l)))
          out.push({x:(a.q.x+b.q.x)/2,y:(a.q.y+b.q.y)/2,l:a.layers.find(l=>b.layers.includes(l)),
            msg:"Pastilles trop proches : "+a.tag+" / "+b.tag+" : "+fmt(e,3)+
                " mm, l'isolement propre de la pastille en exige "+fmt(c,3)+" mm"});
      }
  /* largeur, net manquant, débordement */
  for(const t of S.tracks){
    const cl=classOf(t.net), m=trkMid(t), wc=classWidth(t.net,t.l);
    /* Une piste de paire différentielle est plus fine que sa classe par
       construction : c'est l'impédance qui décide de sa largeur, pas la classe
       de net. C'est la règle de paire qui la borne, et `dpDrc` le vérifie. */
    if(t.w<wc-1e-6&&!t.texte&&!(typeof dpOfNet==="function"&&dpOfNet(t.net)))
      out.push({x:m.x,y:m.y,l:t.l,
        msg:"Piste de "+fmt(t.w,3)+" mm sous les "+fmt(wc,2)+
            " mm de la classe "+cl.name+(cl.wL&&cl.wL[t.l]>0?" sur "+cuId(t.l,S.cu):"")});
    if(!t.net&&!t.texte)                // un texte cuivre (49-dessin.js) n'a pas de net
      out.push({x:m.x,y:m.y,l:t.l,msg:"Piste sans net"});
    /* l'arc par ses cordes, la flèche ajoutée à la marge */
    if(!trkSegs(t,0.01).every(s=>axePisteAuBord(s,S.rule.edge+t.w/2+(arcOf(t)?0.01:0),t.net,t.l)))
      out.push({x:m.x,y:m.y,l:t.l,msg:"Piste hors du contour de carte ou trop près du bord"});
  }
  /* une pastille peut venir au ras du bord (embase SMA de bord de carte, connecteur
     de tranche) : seule celle qui déborde du contour est une erreur ; sauf la
     traversante que le contour coupe en son trou : un demi-trou, voulu */
  for(const p of pads)
    if(!padWorldPts(p.q).every(c=>inBoard(c.x,c.y,0))&&
       !(p.q.drill>0&&polyEdgeDist(p.q.x,p.q.y,boardPoly())<p.q.drill/2))
      out.push({x:p.q.x,y:p.q.y,l:p.layers[0],msg:"Pastille "+p.tag+" hors du contour de carte"});

  /* ---------- échardes de gravure ----------
     Un décrochement plus court que la piste qu'il prolonge n'est pas un coude :
     c'est une languette de cuivre plus fine que le reste du trait, que le bain
     sous-grave et que le fabricant compte parmi ses défauts — *sliver* dans un
     rapport de DFM. Le tracé aimante maintenant l'arrivée pour ne plus en
     produire ; ceux que d'anciens clics ont posés, ou qu'une arrivée sur une
     pastille hors grille impose, ne se voient que d'ici.
     On ne juge que les décrochements — un segment pris entre deux autres. Un
     moignon entre une pastille et un via est court par nécessité, et un via
     ancre le cuivre autour de lui : dans les deux cas, rien à redresser. */
  const tEnds=new Map();
  const eKey=(l,x,y)=>l+"|"+r3(x)+"|"+r3(y);
  for(const t of S.tracks){
    for(const k of [eKey(t.l,t.x1,t.y1),eKey(t.l,t.x2,t.y2)])
      tEnds.set(k,(tEnds.get(k)||0)+1);
  }
  for(const t of S.tracks){
    /* Un arc court n'est pas une écharde : c'est un congé, et le graveur en
       fait un cuivre continu — la règle ne juge que les segments droits. */
    if(isArc(t))continue;
    const L=dist(t.x1,t.y1,t.x2,t.y2);
    if(L<1e-9||L>=t.w-1e-6)continue;
    if((tEnds.get(eKey(t.l,t.x1,t.y1))||0)<2)continue;
    if((tEnds.get(eKey(t.l,t.x2,t.y2))||0)<2)continue;
    if(viaAt(t.l,t.x1,t.y1)||viaAt(t.l,t.x2,t.y2))continue;
    out.push({info:true,x:(t.x1+t.x2)/2,y:(t.y1+t.y2)/2,l:t.l,
      msg:"Décrochement de "+fmt(L,3)+" mm sur "+(t.net||"?")+" : plus court que la "+
          "piste ("+fmt(t.w,2)+" mm), le graveur en fera une écharde"});
  }

  /* ---------- angles bâtards ----------
     Un segment qui ne tombe sur aucun des huit sens du tracé est un
     *off-angle track* : le rendu Gerber ne l'optimise plus, et certains
     fabricants le refusent au contrôle d'entrée. Il ne naît pas du routeur —
     qui ne pose que du 45° — mais d'un sommet déplacé à la main entre deux
     bouts fixes, là où aucun arrangement de coudes ne rend l'angle.
     La règle se tait quand l'angle libre est celui qu'on a demandé : c'est
     alors un choix, pas un accident. */
  if(cornerMode()!=="free")
    for(const t of S.tracks){
      /* La corde d'un arc tombe où elle veut : ce n'est pas un angle bâtard,
         c'est une courbe, et le Gerber la sort telle quelle (G02/G03). */
      if(isArc(t))continue;
      if(dist(t.x1,t.y1,t.x2,t.y2)<1e-9)continue;
      const dx=t.x2-t.x1, dy=t.y2-t.y1;
      const off=angleOff(dx,dy);
      if(off<=ANG_TOL)continue;
      out.push({info:true,x:(t.x1+t.x2)/2,y:(t.y1+t.y2)/2,l:t.l,
        msg:"Segment à "+fmt(angleDeg(dx,dy),1)+"° sur "+(t.net||"?")+
            " : hors des huit sens du tracé, à "+fmt(off*180/Math.PI,1)+
            "° du plus proche"});
    }

  /* ---------- angles aigus ----------
     Deux segments du même net qui se rejoignent à moins de 80° : le V refermé
     qu'un glissement mal tenu laisse derrière lui. Le fond du V retient le
     bain de gravure (*acid trap*) et le cuivre y est en double. L'éditeur ne
     les produit plus en déplaçant ; ceux d'une carte importée ou d'un geste
     forcé ne se voient que d'ici. */
  for(const a of acutePairs(S.tracks).values())
    out.push({info:true,x:a.x,y:a.y,l:a.l,
      msg:"Angle aigu de "+fmt(a.deg,0)+"° sur "+(a.net||"?")+
          " : le fond du V piège le bain de gravure, reprenez le coude"});
  acutePadDrc(out,pads);

  /* Liaisons thermiques : un bras qui toucherait le cuivre d'un autre net n'est
     pas tracé (padBras). Comme KiCad, le dire quand il en reste moins de deux :
     sur une barrette au pas de 2,54, deux bras sur quatre tombent toujours entre
     les pastilles, ce n'est pas un défaut. Aucun : la pastille n'est plus reliée. */
  if(S.zones.length)for(let l=0;l<S.cu;l++)
    for(const fp of S.fps)
      for(const q of padsWorld(fp)){
        if(!q.net||!padLayers(fp,q).includes(l)||!padSurCouche(q,l))continue;
        const z=zoneAt(l,q.x,q.y);
        if(!z||z.net!==q.net||zoneFichier(z)||padLiaison(q,l,z)!=="thermique")continue;
        const B=padBras(q,l), retires=B.bras.filter(b=>b.gene);
        if(!retires.length||B.ok.length>=Math.min(2,B.bras.length))continue;
        const qui=[...new Set(retires.map(b=>b.gene))].join(", ");
        out.push(B.ok.length?{info:true,x:q.x,y:q.y,l,
            msg:"Liaison thermique "+padDesig(fp,q)+" ("+q.net+") : "+retires.length+" bras sur "+B.bras.length+
                " non tracé(s), trop près de "+qui}
          :{x:q.x,y:q.y,l,
            msg:"Liaison thermique "+padDesig(fp,q)+" ("+q.net+") : aucun bras possible ("+qui+
                ") — la pastille n'est pas reliée à sa zone, passez-la en liaison directe ou dégagez-la"});
      }
  /* intégration mécanique : zones interdites par face, hauteurs (38-interdits.js) */
  if(typeof interditsDrc==="function")interditsDrc(out);
  if(typeof thermiqueDrc==="function")thermiqueDrc(out);     // l'estimation de la révision courante (39-thermique.js)
  /* Sérigraphie sur une ouverture du masque (maskOpenings) : le fabricant
     efface l'encre sur le cuivre nu, un repère y devient illisible (« D1 » posé
     sur l'anode de la LED de LED_UV). Les repères et les dessins (textes,
     traits, cadres), avec les traits du Gerber. Le contour d'office
     des boîtiers n'est pas jugé : il est rogné autour des ouvertures
     (silkContour, 04-fabrication.js). shortcut: un aplat n'est pas jugé. */
  for(const side of [0,1]){
    const ouv=maskOpenings(side).map(o=>({o,q:o.grow?Object.assign({},o.q,{w:o.q.w+2*o.grow,h:o.q.h+2*o.grow}):o.q}));
    if(!ouv.length)continue;
    const juger=(nom,polys,w,x,y)=>{
      // les ouvertures proches du texte entier d'abord : une carte importée en compte des milliers
      let bx1=1e9,by1=1e9,bx2=-1e9,by2=-1e9;
      for(const P of polys)for(const p of P){bx1=Math.min(bx1,p.x);by1=Math.min(by1,p.y);bx2=Math.max(bx2,p.x);by2=Math.max(by2,p.y);}
      const proches=ouv.filter(({q})=>{const R=Math.hypot(q.w,q.h)/2+w;return q.x+R>=bx1&&q.x-R<=bx2&&q.y+R>=by1&&q.y-R<=by2;});
      if(!proches.length)return;
      for(const P of polys)for(let k=0;k+1<P.length;k++){
        const sg={x1:P[k].x,y1:P[k].y,x2:P[k+1].x,y2:P[k+1].y,w};
        for(const {o,q} of proches){
          const R=Math.hypot(q.w,q.h)/2+w;
          if(Math.min(sg.x1,sg.x2)>q.x+R||Math.max(sg.x1,sg.x2)<q.x-R||Math.min(sg.y1,sg.y2)>q.y+R||Math.max(sg.y1,sg.y2)<q.y-R)continue;
          if(segPadDist(sg,q)<0){
            const qui=o.q.fp?"la pastille "+padDesig(o.q.fp,o.q):"une via";
            out.push({info:true,x,y,l:side?S.cu-1:0,
              msg:"Sérigraphie sur le cuivre nu ("+(side?"dessous":"dessus")+") : "+nom+" recouvre "+qui+
                  " — le fabricant l'efface là ; déplacez-le"});
            return;
          }
        }
      }
    };
    for(const fp of S.fps){
      if(!!fp.side!==!!side||fp.silk===false)continue;
      const tr=fpTextPos(fp).ref;
      if(tr.imprime)juger("le repère "+fp.ref,textStrokes(fp.ref,tr.x,tr.y,tr.size,!!side,tr.rot),tr.w,tr.x,tr.y);
    }
    const parFp=new Map();         // celle d'un composant : un jugement par composant et par largeur
    for(const d of dessinsMonde()){
      if(d.layer!==(side?"silkB":"silkT")||d.shape==="poly")continue;
      const w=d.width||0.15;
      const P=drwTraits(d);
      if(d.fp){const k=d.fp.id+"|"+w;if(!parFp.has(k))parFp.set(k,{fp:d.fp,w,P:[]});parFp.get(k).P.push(...P);continue;}
      juger(d.shape==="text"?"le texte « "+d.text+" »":"le "+(d.shape==="rect"?"cadre":"trait")+" "+d.id,P,w,d.x1,d.y1);
    }
    for(const g of parFp.values())juger("la sérigraphie de "+g.fp.ref,g.P,g.w,g.fp.x,g.fp.y);
  }
  for(const z of S.zones){
    const b=polyBBox(z.pts);
    if(!z.net)out.push({x:(b.x1+b.x2)/2,y:(b.y1+b.y2)/2,l:z.l,
      msg:"Zone de cuivre sans net : elle reste isolée"});
    /* Un sommet posé exactement SUR le contour n'en déborde pas : c'est le cas
       de tout plan pleine carte, que le rôle de couche dessine précisément aux
       dimensions de la carte (`boardZonePts`). `inPoly` ne tranche pas sur sa
       propre frontière — un coin y passe, le suivant non — d'où la distance au
       contour, qui vaut zéro sur le trait et grandit dès qu'on en sort. Les
       sommets sont arrondis au micron (r3) : un contour aux sommets plus fins
       (disque, polygone importé) en sort d'un demi-micron, qui n'est pas un
       débordement. */
    const dehors=p=>!inBoard(p.x,p.y,0)&&polyEdgeDist(p.x,p.y,boardPoly())>1e-3;
    if(z.pts.some(dehors))
      out.push({x:(b.x1+b.x2)/2,y:(b.y1+b.y2)/2,l:z.l,
        msg:"Zone débordant du contour de carte (le remplissage y est rogné)"});
  }
  larmesPerimees(out);
  if(typeof zonesDrc==="function")zonesDrc(out);                 // régions pleines contre le cuivre des autres nets (47-zones.js)
  if(typeof keepoutDrc==="function")keepoutDrc(out);               // pistes et vias dans un keep-out cuivre (50-couches.js)
  for(const [a,b] of fpChevauchements())
    out.push({x:r3((a.x+b.x)/2),y:r3((a.y+b.y)/2),l:a.side?S.cu-1:0,
      msg:"Composants qui se chevauchent : "+a.ref+" et "+b.ref+" ("+(a.side?"dessous":"dessus")+")"});
  const c=conn(true);
  for(const zi of (c.zoneIslands||[])){
    if(zi.approx||zi.islands<2)continue;
    const z=S.zones.find(o=>o.l===zi.l&&o.net===zi.net);
    const b=z?polyBBox(z.pts):{x1:0,x2:0,y1:0,y2:0};
    out.push({x:(b.x1+b.x2)/2,y:(b.y1+b.y2)/2,l:zi.l,
      msg:"Zone "+zi.net+" sur "+cuId(zi.l,S.cu)+" : cuivre coupé en "+zi.islands+
          " îlots reliés à des broches"});
  }
  for(const zi of (c.zoneIslands||[]))
    for(const m of (zi.morts||[]))
      // la surface reste hors du message : il ne change pas quand l'îlot se retaille
      out.push({x:m.x,y:m.y,l:zi.l,ilot:true,aire:m.aire,
        msg:"Îlot de cuivre isolé : zone "+zi.net+" sur "+cuId(zi.l,S.cu)+
            ", relié à rien, un autre cuivre loge dans ses trous : à retirer à la main (découpe)"});
  /* ---------- l'anneau des vias ----------
     Un via sans cuivre autour de son trou ne relie rien de fiable ; seule la
     fenêtre des règles le disait (R16), même seuil ici. */
  for(const v of S.vias){
    const an=(v.d-v.drill)/2;
    if(an<0.05-1e-9)out.push({x:v.x,y:v.y,l:v.a,via:v,
      msg:"Anneau de via de "+fmt(Math.max(0,an),3)+" mm (Ø "+fmt(v.d,2)+" percé "+fmt(v.drill,2)+") : il en faut au moins 0.050 mm"});
  }
  /* ---------- ce que l'empilage impose ----------
     Le rapport d'aspect et la nature des vias ne se voient pas sur le dessin :
     c'est la pile qui les décide, d'où leur place ici plutôt que dans le seul
     panneau d'empilage. Les entrées portent le via fautif, pour qu'un clic
     dans la liste le sélectionne. */
  /* sans séquence décrite, un pressage unique est une hypothèse : la remarque
     suffit ; décrite, un via qu'aucun pressage ne permet est une erreur */
  const seqDecl=pressList().length>0;
  // les micro-vias empilés : ce que le fabricant en accepte
  const me=S.stack&&S.stack.microEmpile;
  for(const P of viaEmpilements()){
    const v=P[0], ch=cuId(Math.min(v.a,v.b),S.cu)+P.map(u=>" → "+cuId(Math.max(u.a,u.b),S.cu)).join("");
    const dit="Micro-vias empilés "+ch+" (net "+v.net+", "+P.length+" niveaux)";
    if(me==="non")
      out.push({via:v,x:v.x,y:v.y,l:Math.min(v.a,v.b),msg:dit+" : le fabricant ne les accepte pas, décalez-les en escalier"});
    else if(me==="oui"){
      if(P.length>MICRO_EMPILE_MAX)
        out.push({info:true,via:v,x:v.x,y:v.y,l:Math.min(v.a,v.b),
          msg:dit+" : au-delà de "+MICRO_EMPILE_MAX+" niveaux la fiabilité baisse, préférez l'escalier"});
    }else
      out.push({info:true,via:v,x:v.x,y:v.y,l:Math.min(v.a,v.b),
        msg:dit+" : chacun doit être rempli de cuivre et bouché, à confirmer avec le fabricant (Empilage physique)"});
  }
  for(const v of S.vias){
    const len=stackSpan(v.a,v.b), r=aspectOf(len,v.drill);
    const dit=fmt(len,2)+" mm percés pour "+fmt(v.drill,2)+" mm";
    if(r>aspMax())
      out.push({via:v,x:v.x,y:v.y,l:v.a,
        msg:"Rapport d'aspect "+fmt(r,1)+" : 1 ("+dit+
            ") : au-delà de "+aspMax()+" : 1, peu de fabricants suivent"});
    else if(r>aspWarn())
      out.push({info:true,via:v,x:v.x,y:v.y,l:v.a,
        msg:"Rapport d'aspect "+fmt(r,1)+" : 1 ("+dit+
            ") : au-delà de "+aspWarn()+" : 1 la métallisation du trou se paie"});
    const b=viaBuild(v.a,v.b);
    if(!b.ok)
      out.push({info:!seqDecl,via:v,x:v.x,y:v.y,l:v.a,
        msg:"Via "+cuId(v.a,S.cu)+" → "+cuId(v.b,S.cu)+" : "+b.why});
  }
  /* le contre-perçage qui ne peut pas se faire tel quel : il couperait le
     signal, ou laisserait une couche reliée au fût (01-core.js, `cpVia`) */
  if(typeof cpViasPerces==="function")
    for(const c of cpViasPerces())
      if(c.faute)out.push({via:c.v,x:c.v.x,y:c.v.y,l:c.garde,
        msg:"Contre-perçage "+c.regle.id+" du via "+(c.v.net||"sans net")+" ("+CP_COTES[c.cote]+
            ", "+cpNomCouche(c.garde)+" gardée) : "+c.faute});
  /* les pastilles traversantes se regroupent par diamètre de perçage : une
     entrée par trou noierait la liste sur un connecteur */
  const byDrill=new Map();
  for(const p of pads){
    if(!(p.q.drill>0))continue;
    const k=fmt(p.q.drill,3);
    if(!byDrill.has(k))byDrill.set(k,{n:0,p:p});
    byDrill.get(k).n++;
  }
  for(const [k,g] of byDrill){
    const r=aspectOf(stackLam(),g.p.q.drill);
    if(r<=aspWarn())continue;
    out.push({info:r<=aspMax(),x:g.p.q.x,y:g.p.q.y,l:0,
      msg:g.n+" perçage(s) de "+k+" mm : rapport d'aspect "+fmt(r,1)+" : 1 sur "+
          fmt(stackLam(),2)+" mm de stratifié (ex. "+g.p.tag+")"});
  }
  /* ---------- le rôle annoncé contre le cuivre posé ---------- */
  for(let i=0;i<S.cu;i++){
    const rc=roleCheck(i);
    if(rc)out.push({info:true,layer:i,x:bcx(),y:S.board.y+S.board.h/2,l:i,
      msg:cuId(i,S.cu)+" annoncée « "+CU_ROLES[layerRole(i)]+" » : "+rc.msg+
          " — "+rc.hint});
  }

  // une entrée par liaison manquante, posée sur sa première broche
  for(const r of c.rats)
    out.push({info:true,x:r.x1,y:r.y1,l:0,
      msg:"Liaison non routée · classe "+className(r.net)+" · net "+r.net+" : "+r.a+" ↔ "+r.b});
  /* les paires différentielles : largeur hors bornes, trajet découplé trop
     long, net disparu — le module qui les connaît fait lui-même le contrôle */
  if(typeof dpDrc==="function")dpDrc(out);
  /* les contraintes du gestionnaire : longueurs, vias, couches, impédance,
     groupes d'appariement (30-contraintes.js) */
  if(typeof cmDrc==="function")cmDrc(out);
  /* les liaisons qu'un déplacement de boîtier a laissées en faute */
  if(typeof rerouteDrc==="function")rerouteDrc(out);
  /* les bouts de piste qui n'entrent pas au centre de leur pastille (info) */
  if(typeof linkHorsCentreDrc==="function")linkHorsCentreDrc(out);

  /* contrôles repris de KiCad (54-controles.js) : encombrement, vernis, sérigraphie, bouts en l'air, LIB */
  if(typeof drcComplements==="function")drcComplements(out,pads);
  S.drc=typeof drcTrier==="function"?drcTrier(out):out; S.drcRun=true;
  if(typeof drcFenetreMaj==="function")drcFenetreMaj();   // la fenêtre DRC, si elle est ouverte
  return S.drc;              // sans les exclus ni les ignorés : les comptes des appelants suivent la liste
}

/* ==========================================================================
   Netlist : lecture du fichier produit par l'éditeur schématique
   ========================================================================== */
/* Une ligne de la section « Composants » : repère, valeur, boîtier, puis le
   numéro de feuille. Les colonnes sont séparées par deux espaces au moins —
   le schématique s'en assure — et « — » marque un champ vide, si bien que le
   boîtier est toujours le deuxième champ. Les netlists produites avant cette
   garantie pouvaient coller les colonnes d'un composant sans valeur : il ne
   reste alors qu'un champ, et c'est un boîtier s'il en a le nom. Le boîtier
   décide de l'empreinte : le laisser filer, c'est router un SOIC-8 en DIP. */
function parseCompLine(line){
  let p=line.trim().split(/\s{2,}/);
  if(p.length<2)p=line.trim().split(/\s+/);
  const ref=p[0];
  if(!ref||!/^[A-Za-z]/.test(ref))return null;
  const f=p.slice(1).map(t=>t.trim()).filter(t=>t&&!/^f\d+$/.test(t));
  const val=t=>(t==null||t==="—")?"":t;
  let value=val(f[0]), pkg=val(f[1]);
  if(f.length===1&&value&&pkgGeom(value)){pkg=value;value="";}
  return {ref:ref,value:value,pkg:pkg};
}
function parseNetlist(txt){
  const lines=String(txt).split(/\r?\n/);
  const comps=new Map(), nets=new Map();
  let sect="", cur=null;
  for(const raw of lines){
    const line=raw.replace(/\s+$/,"");
    if(!line.trim())continue;
    const h=line.match(/^===\s*(.*?)\s*===$/);
    if(h){sect=/composant/i.test(h[1])?"comps":"nets";cur=null;continue;}
    const nm=line.match(/^\s*NET\s+"([^"]*)"/i)||line.match(/^\s*NET\s+([^\s;]+)/i);
    if(nm){cur=nm[1].trim();sect="nets";if(!nets.has(cur))nets.set(cur,[]);continue;}
    if(/^\s*[;*]/.test(line))continue;
    if(sect==="comps"){
      const m=parseCompLine(line);
      if(m)comps.set(m.ref,m);
      continue;
    }
    if(cur){
      /* une broche est un numéro (« U1.7 ») ou un nom (« U1.A1 », « D3.K ») :
         le nom se résout plus loin sur l'empreinte (brocheNum) */
      const nd=line.trim().match(/^([A-Za-z_][\w$\-]*)\.([A-Za-z0-9_+\-]+)(.*)$/);
      if(nd)nets.get(cur).push({ref:nd[1],pin:/^\d+$/.test(nd[2])?+nd[2]:nd[2]});
    }
  }
  return {comps,nets};
}
/* ==========================================================================
   Broches nommées
   --------------------------------------------------------------------------
   Le numéro de pastille reste l'entier qui porte le net. Une netlist qui
   nomme ses broches — un BGA (« A1 »), une diode (« K ») — se résout ici :
   par le nom porté par la pastille (`nom`, posé à la main, par un fichier
   ou par une netlist précédente), puis, pour un BGA calculé par
   l'éditeur, par sa grille (lettre = rangée, chiffre = colonne, lettres
   JEDEC : sans I, O, Q, S, X, Z). Rien de cela : null, et l'appelant
   attribue un numéro libre en gardant le nom sur la pastille.
   ========================================================================== */
const BGA_LETTRES="ABCDEFGHJKLMNPRTUVWY";
function bgaRangee(l){
  const L=String(l).toUpperCase();
  if(L.length===1)return BGA_LETTRES.indexOf(L);
  if(L.length===2){
    const a=BGA_LETTRES.indexOf(L[0]), b=BGA_LETTRES.indexOf(L[1]);
    return (a<0||b<0)?-1:(a+1)*BGA_LETTRES.length+b;
  }
  return -1;
}
/* Le point d'une piste {x1,y1,x2,y2} le plus proche de (x,y) : là se pose un écart DRC, propre à cette piste. */
function drcSurPiste(g,x,y){
  const dx=g.x2-g.x1, dy=g.y2-g.y1, u=clamp(((x-g.x1)*dx+(y-g.y1)*dy)/((dx*dx+dy*dy)||1),0,1);
  return {x:r3(g.x1+u*dx),y:r3(g.y1+u*dy)};
}
function brocheNum(fp,pin){
  if(typeof pin==="number")return pin;
  const nom=String(pin).toUpperCase();
  for(const q of padsOf(fp))if(q.nom&&String(q.nom).toUpperCase()===nom)return q.n;
  if(fp.style==="bga"&&!fpFree(fp)){
    const m=nom.match(/^([A-Z]{1,2})(\d+)$/);
    if(m){
      const cols=Math.max(1,Math.ceil(Math.sqrt(fp.pins)));
      const r=bgaRangee(m[1]), c=+m[2]-1;
      if(r>=0&&c>=0&&c<cols){
        const n=r*cols+c+1;
        if(n<=fp.pins)return n;
      }
    }
  }
  return null;
}
/* Résout toutes les broches d'un composant ; celles qu'aucun nom ne désigne
   reçoivent un numéro libre, et l'empreinte devient dessinée (pastilles
   figées) pour que le nom reste écrit sur la pastille. Rend Map broche → n. */
function brochesResoudre(fp,pins){
  const res=new Map(), libres=[];
  // une pastille sans numéro (nom vide) n'est la broche de personne, comme dans KiCad : la broche reste sans pastille
  const vides=new Set(padsOf(fp).filter(q=>q.nom==="").map(q=>q.n));
  for(const p of pins){
    if(res.has(p))continue;
    const n=brocheNum(fp,p);
    if(n!=null&&vides.has(n))continue;
    if(n!=null)res.set(p,n);else libres.push(p);
  }
  if(libres.length){
    const pris=new Set(res.values());
    for(const q of padsOf(fp))if(q.nom!=null)pris.add(q.n);
    let n=1;
    for(const p of libres){
      while(pris.has(n))n++;
      res.set(p,n);pris.add(n);
    }
    const max=Math.max(fp.pins,...res.values());
    if(max>fp.pins)fpSetPins(fp,max);
    // figée pour porter les noms, elle reste une empreinte calculée (fp.lib) : un autre boîtier la refera
    if(!fpFree(fp)){fp.pads=padsOf(fp).map(padClone);fpSyncPins(fp);fp.lib=fp.lib||fp.pkg;}
    for(const p of libres){
      const q=fp.pads.find(o=>o.n===res.get(p));
      if(q)q.nom=padNom(p);
    }
  }
  return res;
}
/* Applique une netlist : les empreintes déjà posées gardent leur place, les
   nouvelles sont rangées à côté de la carte. Rien n'est routé automatiquement. */
/* Refait la forme d'une empreinte pour un nouveau boîtier : l'empreinte de la LIB quand le
   boîtier en a une, sinon la géométrie de la table. Une empreinte dessinée à la main
   (pastilles explicites qui ne viennent pas de la LIB) garde son dessin : la refaire
   effacerait un travail qu'aucun boîtier ne sait reproduire. Rend "lib", "table" ou ""
   (rien de refait). À appeler dans fpReshape, pour que les pistes suivent les pastilles.
   L'import de la netlist s'en sert. */
function fpReposerBoitier(fp,pkg,pins){
  // les noms de broche (A, K…) suivent leur numéro sur la nouvelle forme
  const noms=new Map(padsOf(fp).filter(q=>q.nom).map(q=>[q.n,q.nom]));
  const r=fpReposerBoitierBrut(fp,pkg,pins);
  if(r&&noms.size){
    if(!fpFree(fp)){fp.pads=padsOf(fp).map(padClone);fpSyncPins(fp);fp.lib=fp.lib||fp.pkg;}
    for(const q of fp.pads)if(q.nom==null&&noms.has(q.n))q.nom=noms.get(q.n);
  }
  return r;
}
function fpReposerBoitierBrut(fp,pkg,pins){
  const dessin=fpFree(fp)&&!fp.lib;
  const lib=dessin?null:((typeof fpLibPourBoitier==="function")?fpLibPourBoitier(pkg):null);
  if(lib&&fpApplyDef(fp,lib)){fp.lib=lib.name;return "lib";}
  if(dessin)return "";
  if(fp.lib){delete fp.pads;delete fp.body;delete fp.lib;delete fp.dessins;}
  const g=fpGeomFor(pkg,pins);
  fp.style=g.style;fp.pitch=g.pitch;fp.span=g.span;fp.pins=g.pins;
  fpTrousDe(fp,g);
  if(g.pads){
    fp.pads=g.pads.map(padClone);
    if(g.body)fp.body={...g.body};
    fp.lib=g.pkg;
    fpSyncPins(fp);
  }
  return "table";
}
/* Repères renumérotés au schéma (D1 → D100) : l'empreinte que le schéma n'a plus
   et le repère nouveau de même préfixe, même boîtier et mêmes nets sont la même
   pièce. La renommer garde sa place et ses pistes ; sans cela, l'import la
   laissait orpheline et en posait une neuve à côté de la carte. À clés égales
   (deux pièces interchangeables), l'appariement suit l'ordre des numéros.
   refsSch : repères du schéma ; pkgDe(ref), netsDe(ref) : son boîtier, ses nets. */
function fpRenommages(refsSch,pkgDe,netsDe){
  const num=r=>+((/\d+$/.exec(r)||["0"])[0]);
  const cle=(ref,pkg,nets)=>String(ref).replace(/\d+$/,"")+"|"+String(pkg||"").trim().toUpperCase()+
                            "|"+nets.filter(Boolean).sort().join(",");
  const libres=new Map(), surPcb=new Set(S.fps.map(f=>f.ref));
  for(const f of S.fps){
    const nets=Object.values(f.nets||{});
    if(refsSch.has(f.ref)||(!f.pkg&&!nets.length))continue;
    const k=cle(f.ref,f.pkg,nets);
    if(!libres.has(k))libres.set(k,[]);
    libres.get(k).push(f);
  }
  for(const l of libres.values())l.sort((a,b)=>num(a.ref)-num(b.ref));
  const out=[];
  for(const ref of [...refsSch].filter(r=>!surPcb.has(r)).sort((a,b)=>num(a)-num(b))){
    const l=libres.get(cle(ref,pkgDe(ref),netsDe(ref)||[]));
    if(l&&l.length)out.push({fp:l.shift(),ref});
  }
  return out;
}
function applyNetlist(txt,dropMissing){
  const {comps,nets}=parseNetlist(txt);
  const pinCount=new Map(), pinNet=new Map(), brochesDe=new Map();
  for(const [name,nodes] of nets)
    for(const nd of nodes){
      if(!brochesDe.has(nd.ref))brochesDe.set(nd.ref,new Set());
      brochesDe.get(nd.ref).add(nd.pin);
      pinNet.set(nd.ref+"."+nd.pin,name);
    }
  /* broches nécessaires : le plus grand numéro, ou le compte des broches
     quand certaines sont nommées */
  for(const [ref,set] of brochesDe){
    let max=0,noms=0,nums=0;
    for(const p of set){if(typeof p==="number"){max=Math.max(max,p);nums++;}else noms++;}
    pinCount.set(ref,noms?Math.max(max,nums+noms):max);
  }
  const refs=new Set([...comps.keys(),...pinCount.keys()]);
  if(!refs.size)return {err:"Aucun composant reconnu dans ce fichier."};
  push();
  const netsDe=new Map();
  for(const [k,n] of pinNet){
    const r=k.slice(0,k.indexOf("."));
    if(!netsDe.has(r))netsDe.set(r,[]);
    netsDe.get(r).push(n);
  }
  const renommes=fpRenommages(refs,r=>(comps.get(r)||{}).pkg,r=>netsDe.get(r));
  for(const {fp,ref} of renommes)fp.ref=ref;
  const byRef=new Map(S.fps.map(f=>[f.ref,f]));
  const added=[], kept=[], repkg=[], libFp=[];
  const conflicts=[];
  /* l'empreinte de la LIB, quand le boîtier en a une : c'est elle que Gestion
     LIB a dessinée (pastilles, perçages, sérigraphie). Sans elle, seule la
     géométrie générique déduite du nom était posée, et il fallait passer par
     « Réaffecter » composant par composant. */
  const libPour=pkg=>(typeof fpLibPourBoitier==="function")?fpLibPourBoitier(pkg):null;
  for(const ref of refs){
    const meta=comps.get(ref)||{value:"",pkg:""};
    /* broches câblées au schéma : 0 pour un trou de fixation sans net. Le plancher
       de 2 ne sert qu'à créer une empreinte ; il ne doit jamais ajouter de pastille. */
    const cablees=pinCount.get(ref)||0, pins=Math.max(1,cablees||2);
    let fp=byRef.get(ref);
    if(!fp){
      fp=mkFp(ref,meta.value,meta.pkg,pins);
      const lib=libPour(meta.pkg);
      if(lib&&fpApplyDef(fp,lib)){
        if(cablees>fp.pins)fpSetPins(fp,cablees);
        fp.lib=lib.name;
        libFp.push(fp);
      }
      S.fps.push(fp);added.push(fp);
    }else{
      fp.value=meta.value||fp.value;
      /* le boîtier choisi au schéma commande l'empreinte : s'il a changé, la
         géométrie suit ; s'il n'a pas bougé, les cotes retouchées à la main
         sur la carte restent en place — c'est tout l'intérêt de réimporter. */
      if(meta.pkg&&meta.pkg!==fp.pkg){
        fp.pkg=meta.pkg;
        /* le brochage du nouveau boîtier l'emporte sur celui de l'ancien ;
           seules les broches câblées font plancher.
           Empreinte dessinée à la main : le nouveau nom est noté, le dessin
           reste. Le refaire effacerait un travail que la netlist ne sait pas
           reproduire — la fenêtre d'empreinte le dit et laisse rendre la main
           au calcul d'un clic. */
        /* dessinée à la main : pastilles explicites qui ne viennent pas de
           la LIB. Celles que la LIB a posées se refont comme les autres. */
        /* fpReshape, comme la fenêtre ECO : les pistes suivent les
           pastilles déplacées, au lieu de rester à l'ancienne place */
        const refaire=()=>{
          const r=fpReposerBoitier(fp,meta.pkg,pins);
          if(r==="lib")libFp.push(fp);
          if(r)repkg.push(fp);
        };
        if(typeof fpReshape==="function")fpReshape(fp,refaire);else refaire();
      }
      kept.push(fp);
      if(cablees>fp.pins)fpSetPins(fp,cablees);
    }
    const oldNets={...(fp.nets||{})};
    fp.nets={};
    const num=brochesResoudre(fp,[...(brochesDe.get(ref)||[])]);
    for(const [p,n] of num){
      const nn=pinNet.get(ref+"."+p);
      if(nn)fp.nets[n]=nn;
    }
    // Détection des conflits sur les pastilles déjà routées
    if(Array.isArray(S.tracks)&&S.tracks.length>0&&typeof padsWorld==="function"){
      for(const [pStr,oldN] of Object.entries(oldNets)){
        const p=+pStr;
        const newN=fp.nets[p]||"";
        if(oldN&&newN&&oldN!==newN){
          const pads=padsWorld(fp);
          const pad=pads.find(q=>q.n===p);
          if(pad){
            const touchTracks=S.tracks.filter(t=>t.net===oldN&&(typeof padDist==="function"?(padDist(t.x1,t.y1,pad)<=0.02||padDist(t.x2,t.y2,pad)<=0.02):false));
            if(touchTracks.length>0){
              conflicts.push({ref:fp.ref,pin:p,pad:pad,oldNet:oldN,newNet:newN,tracks:touchTracks});
            }
          }
        }
      }
    }
  }
  let removed=0;
  if(dropMissing){
    const before=S.fps.length;
    // une pastille libre (49-dessin.js) ou une empreinte sans cuivre (trou de fixation) n'est pas au schéma, comme dans l'ECO
    S.fps=S.fps.filter(f=>refs.has(f.ref)||f.libre||fpSansCuivre(f));
    removed=before-S.fps.length;
  }
  arrange(added);
  /* les nets d'alimentation rejoignent d'office la classe du même nom : sans
     cela, une carte fraîchement importée laisse la classe Alimentation vide */
  autoClass();
  touch();
  return {added:added.length,kept:kept.length,removed,repkg:repkg.length,nets:nets.size,conflicts,
          renamed:renommes.length,
          lib:libFp.length,
          /* créées sans empreinte LIB alors que la LIB n'est pas encore lue :
             l'appelant peut aller la chercher (importNetlist) */
          sansLib:added.filter(f=>!libFp.includes(f))};
}

/* Nettoie ou détache automatiquement les pistes de cuivre en conflit après un changement de brochage */
function pcbNettoyerPistesConflits(conflicts){
  if(!conflicts||!Array.isArray(conflicts)||!conflicts.length)return 0;
  if(typeof push==="function")push();
  const toDelete=new Set();
  for(const c of conflicts){
    if(c&&Array.isArray(c.tracks)){
      for(const t of c.tracks)toDelete.add(t);
    }
  }
  if(!toDelete.size)return 0;
  S.tracks=S.tracks.filter(t=>!toDelete.has(t));
  if(typeof zoneCache!=="undefined"&&zoneCache.clear)zoneCache.clear();
  if(typeof touch==="function")touch();
  if(typeof conn==="function")conn();
  if(typeof runDrc==="function")runDrc();
  if(typeof refreshPanels==="function")refreshPanels();
  if(typeof draw==="function")draw();
  return toDelete.size;
}
/* Rangement des nouvelles empreintes : pré-agencement par grappes fonctionnelles
   (régulateurs, filtres, quartz, découplage) si le moteur BLOC_PLACEMENT est disponible,
   ou alignement ordonné le long du bord droit. */
function arrange(list){
  if(!list||!list.length)return;
  if(typeof BLOC_PLACEMENT !== "undefined" && typeof BLOC_PLACEMENT.agencerListeNouveauxComposants === "function"){
    BLOC_PLACEMENT.agencerListeNouveauxComposants(list);
    return;
  }
  const b=S.board;
  let x=b.x+b.w+6, y=b.y, rowH=0, col=0;
  const maxY=b.y+b.h*1.4;
  for(const fp of list){
    fp.x=0;fp.y=0;
    const bb=fpBBox(fp), w=bb.x2-bb.x1, h=bb.y2-bb.y1;
    if(y+h>maxY&&rowH>0){y=b.y;x+=rowH+3;rowH=0;col++;}
    fp.x=snapX(x+w/2);fp.y=snapY(y+h/2);
    rowH=Math.max(rowH,w);
    y+=h+2;
  }
}
/* Les empreintes en attente à côté de la carte (rangées là par l'import, jamais
   posées dessus) suivent un nouveau contour : une carte de 100 mm réduite à un
   disque de 26 mm les laissait à 80 mm de lui (LED_UV). Celles qui étaient sur
   la carte ne bougent pas, même si le nouveau contour les laisse dehors ; ni
   une empreinte reliée à une piste (un connecteur de bord dont l'origine
   dépasse : ses pistes resteraient pendantes), ni une posée dans une découpe.
   `fn` change le contour ; rend le nombre d'empreintes rangées. */
function contourChanger(fn){
  const P=boardPoly();
  const attente=S.fps.filter(fp=>!inPoly(fp.x,fp.y,P)&&!pcbPistesConnecteesFp(fp).length);
  fn();
  if(attente.length){arrange(attente);touch();}
  return attente.length;
}
/* Placement assisté : attraction le long du chevelu, répulsion des boîtiers.
   Quelques dizaines d'itérations suffisent pour dégrossir. Les empreintes
   encore hors de la carte (rangées à côté après un import) partent d'une
   grille sur la carte : sans cela elles s'entassaient contre le bord droit.
   Les points de test ne bougent pas : ils se placent à la main. Une fois
   l'ensemble dégrossi, les satellites (découplage, composants série) vont
   contre leur broche — placerSatellites(), 28-placement-satellites.js. */
function autoPlace(iter){
  const fixe=fp=>fp.locked||typeof placeManuelle==="function"&&placeManuelle(fp);
  const items=S.fps.map(fp=>({fp,bb:fpBBox(fp)}));
  if(items.filter(i=>!fixe(i.fp)).length<2)return null;
  push();
  const b=S.board;
  /* un circuit garde autour de lui la place de ses satellites et des pistes
     qui en sortent ; un petit composant, juste de quoi passer une piste */
  const marge=fp=>padsOf(fp).length>=3?3:1;
  const pos=new Map(items.map(i=>[i.fp.id,{x:i.fp.x,y:i.fp.y,fixe:fixe(i.fp),
    w:(i.bb.x2-i.bb.x1)/2+marge(i.fp), h:(i.bb.y2-i.bb.y1)/2+marge(i.fp)}]));
  /* départ : les empreintes hors carte se répartissent sur une grille */
  const dehors=items.filter(i=>!fixe(i.fp)&&!inBoard(i.fp.x,i.fp.y));
  if(dehors.length){
    const nc=Math.max(1,Math.ceil(Math.sqrt(dehors.length*b.w/Math.max(1,b.h))));
    const nr=Math.ceil(dehors.length/nc);
    dehors.forEach((i,k)=>{
      const p=pos.get(i.fp.id);
      p.x=b.x+b.w*((k%nc)+0.5)/nc;
      p.y=b.y+b.h*(Math.floor(k/nc)+0.5)/nr;
    });
  }
  /* liens : une arête par paire de broches d'un même net */
  const links=[];
  const byNet=new Map();
  for(const fp of S.fps)
    for(const q of padsOf(fp)){
      if(!q.net)continue;
      if(!byNet.has(q.net))byNet.set(q.net,[]);
      byNet.get(q.net).push(fp.id);
    }
  for(const [nm,ids] of byNet){
    if(ids.length>14)continue;                   // les nets d'alimentation ne dirigent rien
    const u=[...new Set(ids)];
    for(let i=0;i<u.length;i++)for(let j=i+1;j<u.length;j++)links.push([u[i],u[j]]);
  }
  const keys=[...pos.keys()];
  const pas=(attire)=>{
    const f=new Map(keys.map(k=>[k,{x:0,y:0}]));
    if(attire)
      for(const [a,c] of links){
        const p=pos.get(a), q=pos.get(c);
        if(!p||!q)continue;
        const dx=q.x-p.x, dy=q.y-p.y;
        f.get(a).x+=dx*0.012; f.get(a).y+=dy*0.012;
        f.get(c).x-=dx*0.012; f.get(c).y-=dy*0.012;
      }
    let recouvre=false;
    for(let i=0;i<keys.length;i++)
      for(let j=i+1;j<keys.length;j++){
        const p=pos.get(keys[i]), q=pos.get(keys[j]);
        const ox=(p.w+q.w)-Math.abs(q.x-p.x), oy=(p.h+q.h)-Math.abs(q.y-p.y);
        if(ox>0&&oy>0){                          // boîtiers en collision : on écarte
          recouvre=true;
          /* contre une empreinte fixe, l'autre fait tout le chemin */
          const ki=p.fixe?0:(q.fixe?1:0.5), kj=q.fixe?0:(p.fixe?1:0.5);
          if(ox<oy){
            const s=(q.x>p.x?1:-1)*ox;
            f.get(keys[i]).x-=s*ki;f.get(keys[j]).x+=s*kj;
          }else{
            const s=(q.y>p.y?1:-1)*oy;
            f.get(keys[i]).y-=s*ki;f.get(keys[j]).y+=s*kj;
          }
        }
      }
    for(const k of keys){
      const p=pos.get(k), d=f.get(k);
      if(p.fixe)continue;
      p.x=clamp(p.x+clamp(d.x,-2,2), b.x+p.w, b.x+b.w-p.w);
      p.y=clamp(p.y+clamp(d.y,-2,2), b.y+p.h, b.y+b.h-p.h);
    }
    return recouvre;
  };
  for(let it=0;it<(iter||120);it++)pas(true);
  /* puis on écarte seulement, jusqu'à ce que plus rien ne se recouvre */
  for(let it=0;it<200&&pas(false);it++);
  for(const fp of S.fps){
    const p=pos.get(fp.id);
    if(p&&!p.fixe){fp.x=snapX(p.x);fp.y=snapY(p.y);}
  }
  placementDegage();
  const res=typeof placerSatellites==="function"?placerSatellites():null;
  touch();
  return res||{};
}
