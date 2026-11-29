/* =============================================================================
   editeur-schematique — 09-interaction.js
   Interaction souris / pointeur (pose, fils, glisser, zoom)
   ============================================================================= */
"use strict";
/* ==========================================================================
   Interaction souris
   ========================================================================== */
function mpos(e){
  const r=cv.getBoundingClientRect();
  return s2w(e.clientX-r.left, e.clientY-r.top);
}
function nearestPin(wx,wy,tol){
  let best=null,bd=tol*tol;
  for(const el of S.comps){
    allPins(el).forEach(p=>{
      const d=(p.x-wx)**2+(p.y-wy)**2;
      if(d<bd){bd=d;best={x:p.x,y:p.y,el};}
    });
  }
  return best;
}
function hitComp(wx,wy){
  for(let i=S.comps.length-1;i>=0;i--){
    const b=hitBox(S.comps[i]);
    if(wx>=b.x1&&wx<=b.x2&&wy>=b.y1&&wy<=b.y2)return S.comps[i];
  }
  return null;
}
/* Libellés : ils passent devant les symboles et les fils. Un repère posé sur
   un fil voisin doit rester attrapable, et c'est le texte affiché — compTexts,
   décalage compris — qui sert de cible, pas sa position théorique. */
function hitText(wx,wy){
  for(let i=S.comps.length-1;i>=0;i--){
    const el=S.comps[i];
    for(const t of compTexts(el)){
      const b=textBox(t);
      if(wx>=b.x1&&wx<=b.x2&&wy>=b.y1&&wy<=b.y2)return {el,kind:t.kind};
    }
  }
  return null;
}
function hitNetLabel(wx,wy){
  if(!S.netLabels||S.scale<.45)return null;
  for(const b of netLabelBoxes())
    if(wx>=b.x&&wx<=b.x+b.w&&wy>=b.y&&wy<=b.y+b.h)return b;
  return null;
}
function hitWire(wx,wy){
  const tol=6/S.scale;
  for(let i=S.wires.length-1;i>=0;i--){
    const w=S.wires[i];
    const dx=w.x2-w.x1, dy=w.y2-w.y1, len2=dx*dx+dy*dy||1;
    let t=((wx-w.x1)*dx+(wy-w.y1)*dy)/len2;t=Math.max(0,Math.min(1,t));
    const px=w.x1+t*dx, py=w.y1+t*dy;
    if((px-wx)**2+(py-wy)**2<tol*tol)return i;
  }
  return -1;
}
function ptSegDistSq(px, py, x1, y1, x2, y2){
  const dx=x2-x1, dy=y2-y1, len2=dx*dx+dy*dy||1;
  let t=((px-x1)*dx+(py-y1)*dy)/len2; t=Math.max(0,Math.min(1,t));
  const qx=x1+t*dx, qy=y1+t*dy;
  return (qx-px)**2+(qy-py)**2;
}
function hitDrawing(wx,wy){
  const tol=8/S.scale;
  const tol2=tol*tol;
  const list=S.drawings||[];
  for(let i=list.length-1;i>=0;i--){
    const d=list[i];
    if(d.shape==="rect"){
      const x1=d.x1, y1=d.y1, x2=d.x2, y2=d.y2;
      if(ptSegDistSq(wx,wy,x1,y1,x2,y1)<tol2||
         ptSegDistSq(wx,wy,x2,y1,x2,y2)<tol2||
         ptSegDistSq(wx,wy,x2,y2,x1,y2)<tol2||
         ptSegDistSq(wx,wy,x1,y2,x1,y1)<tol2) return d;
    }else{
      if(ptSegDistSq(wx,wy,d.x1,d.y1,d.x2,d.y2)<tol2) return d;
    }
  }
  return null;
}

/* Pointer Events : une seule implémentation pour souris, stylet et tactile.
   La capture garantit que le glissement continue même hors du canvas. */
const PTR=new Map();
let pinch=null;

/* Points d'ancrage d'un déplacement : broches des composants concernés et
   extrémités des fils sélectionnés. Toute extrémité de fil posée sur l'un de
   ces points suit le mouvement, ce qui préserve le câblage — un fil voisin
   s'étire au lieu de se décrocher. */
function isProbe(el){return !!defOf(el.type).probe;}
function anchorKeys(els,wires){
  const a=new Set();
  // une sonde de mesure n'est pas électrique : la déplacer ne doit pas
  // arracher l'extrémité du fil qu'elle mesure
  for(const el of els){
    if(isProbe(el))continue;
    for(const q of allPins(el)) a.add(key(q.x,q.y));
  }
  for(const w of wires){a.add(key(w.x1,w.y1));a.add(key(w.x2,w.y2));}
  return a;
}
/* Réciproque : les sondes accrochées à un point qui bouge suivent le mouvement,
   sinon déplacer une résistance laisserait sa mesure orpheline à côté. Une sonde
   posée en plein milieu d'un fil suit ce fil s'il se déplace en entier. */
function probeFollowers(anchors,moving){
  if(!anchors)return [];
  const out=[];
  for(const el of S.comps){
    if(!isProbe(el)||(moving&&moving.has(el)))continue;
    const ps=allPins(el);
    if(!ps.length)continue;
    const p=ps[0];
    let hit=anchors.has(key(p.x,p.y));
    if(!hit)for(const w of S.wires){
      if(!anchors.has(key(w.x1,w.y1))||!anchors.has(key(w.x2,w.y2)))continue;
      if(insideSeg(p,w)){hit=true;break;}
    }
    if(hit)out.push({el,x0:el.x,y0:el.y});
  }
  return out;
}
function applyProbes(probes,dx,dy){
  for(const pr of probes){pr.el.x=pr.x0+dx;pr.el.y=pr.y0+dy;}
}
const PROBE_SNAP=3*G;              // portée d'accrochage d'une sonde, en px monde
function clamp(v,a,b){return Math.min(Math.max(v,Math.min(a,b)),Math.max(a,b));}
/* Point d'un fil le plus proche d'une position, recalé sur la grille sans
   quitter le segment : c'est ce qui permet de faire coulisser une sonde le
   long de son net au lieu de la décrocher. */
function nearestOnWires(x,y,wires){
  let best=null;
  for(const w of wires){
    const dx=w.x2-w.x1, dy=w.y2-w.y1, l2=dx*dx+dy*dy||1;
    let t=((x-w.x1)*dx+(y-w.y1)*dy)/l2;
    t=Math.max(0,Math.min(1,t));
    let px=w.x1+t*dx, py=w.y1+t*dy;
    if(dy===0){px=clamp(snap(px),w.x1,w.x2);py=w.y1;}          // fil horizontal
    else if(dx===0){py=clamp(snap(py),w.y1,w.y2);px=w.x1;}     // fil vertical
    const d=Math.hypot(px-x,py-y);
    if(!best||d<best.dist)best={x:px,y:py,dist:d,w};
  }
  return best;
}
// une sonde est « flat » : sa broche est un simple décalage local
function probePin(el){const p=pinsOf(el)[0]||[0,0];return {x:el.x+p[0],y:el.y+p[1]};}
function setProbePin(el,x,y){
  const p=pinsOf(el)[0]||[0,0];
  el.x=x-p[0];el.y=y-p[1];
}
/* Rallonge posée pendant le glissement : le fil s'étire depuis le point mesuré
   jusqu'à la sonde. Les segments sont de vrais fils, recréés à chaque mouvement
   parce qu'un coude peut apparaître ou disparaître. */
function clearStub(pr){
  if(!pr||!pr.stub)return;
  for(const w of pr.stub){const i=S.wires.indexOf(w);if(i>=0)S.wires.splice(i,1);}
  pr.stub=null;touchWires();
}
function setStub(pr,segs){
  clearStub(pr);
  if(!segs||!segs.length)return;
  pr.stub=segs;
  S.wires.push(...segs);
  touchWires();
}
/* Choisit le coude qui ne touche aucun autre net ; si les deux sont dangereux,
   aucune rallonge n'est posée — la sonde reste alors visiblement en l'air. */
function planStub(from,to,net){
  const h=Math.abs(to.x-from.x)>=Math.abs(to.y-from.y);
  for(const first of [h,!h]){
    const segs=routeAxis(from,to,first);
    if(segs.length&&stubClean(segs,net))return segs;
  }
  return null;
}
// point appartenant au segment, extrémités comprises
function pointOnSeg(p,w){
  const dx=w.x2-w.x1, dy=w.y2-w.y1;
  if((p.x-w.x1)*dy-(p.y-w.y1)*dx!==0)return false;
  const t=(p.x-w.x1)*dx+(p.y-w.y1)*dy;
  return t>=0 && t<=dx*dx+dy*dy;
}
/* Une rallonge ne doit jamais souder deux nets. Les croisements francs sont sans
   effet (pas de jonction sans extrémité commune) ; le danger vient des points de
   contact : extrémité d'un fil étranger posée sur la rallonge, extrémité de la
   rallonge tombant sur un fil étranger, ou broche traversée. */
function stubClean(segs,net){
  const own=new Set(net.wires), ownPts=new Set();
  for(const w of net.wires){ownPts.add(key(w.x1,w.y1));ownPts.add(key(w.x2,w.y2));}
  const foreign=[];
  for(const w of S.wires){
    if(own.has(w))continue;
    for(const e of [[w.x1,w.y1],[w.x2,w.y2]])
      if(!ownPts.has(key(e[0],e[1])))foreign.push({x:e[0],y:e[1]});
  }
  for(const el of S.comps){
    if(isProbe(el))continue;
    for(const q of allPins(el)) if(!ownPts.has(key(q.x,q.y)))foreign.push(q);
  }
  for(const sg of segs) for(const f of foreign) if(pointOnSeg(f,sg))return false;
  const tips=[];
  for(const sg of segs)tips.push({x:sg.x1,y:sg.y1},{x:sg.x2,y:sg.y2});
  for(const w of S.wires){
    if(own.has(w))continue;
    for(const t of tips) if(pointOnSeg(t,w))return false;
  }
  return true;
}
/* Glissement d'une sonde seule : elle reste accrochée à son net.
   · à portée d'un fil du net → elle coulisse dessus ;
   · au-delà → le net s'allonge d'une rallonge orthogonale jusqu'à elle ;
   · si elle était en l'air, elle s'accroche au premier fil rencontré. */
function probeDragMove(p){
  const d=S.drag, pr=d.probe, el=pr.el;
  const tx=pr.px0+(p.x-d.sx), ty=pr.py0+(p.y-d.sy);
  if((tx!==pr.px0||ty!==pr.py0)&&!d.moved){d.moved=true;d.before=serialize();}
  const pool=pr.net?pr.net.wires:S.wires;
  const near=pool.length?nearestOnWires(tx,ty,pool):null;
  if(near&&near.dist<=PROBE_SNAP){
    clearStub(pr);
    setProbePin(el,near.x,near.y);
  }else{
    setProbePin(el,snap(tx),snap(ty));
    // la rallonge part du point du net le plus proche, pas du point d'accroche
    // d'origine : sinon elle se superposerait aux fils déjà en place
    if(pr.net)setStub(pr,planStub(near||pr.from,probePin(el),pr.net));
  }
  if(pr.net)S.hoverNet=pr.net;         // halo : on voit le net auquel elle tient
}
function endsAt(anchors){
  const out=[];
  for(const w of S.wires){
    if(anchors.has(key(w.x1,w.y1)))out.push({w,e:1,x0:w.x1,y0:w.y1});
    if(anchors.has(key(w.x2,w.y2)))out.push({w,e:2,x0:w.x2,y0:w.y2});
  }
  return out;
}
/* Fils en équerre pendant un déplacement. Une extrémité qui suit une broche ne
   se contente plus d'être tirée en ligne droite — le fil partait en biais dès
   que le symbole quittait l'axe du segment. Chaque extrémité reçoit un plan :
   · « move »  : l'autre bout bouge aussi, le fil est simplement translaté ;
   · « slide » : l'autre bout est un coude libre (un seul fil perpendiculaire,
                 ni broche ni jonction) — le coude glisse avec le fil, le
                 voisin s'allonge sur son propre axe, on garde un L ;
   · « elbow » : sinon, le fil reste droit le long de son axe et un décroché
                 en Z (ou en L) rattrape l'écart ; ses segments sont de vrais
                 fils, recréés à chaque mouvement ;
   · sans plan (fil oblique, Alt+glisser) : étirement libre, comme avant. */
function wireAxis(w){
  if(w.y1===w.y2&&w.x1!==w.x2)return "h";
  if(w.x1===w.x2&&w.y1!==w.y2)return "v";
  return w.x1===w.x2&&w.y1===w.y2?"0":null;
}
function freeCorner(w,o,anchors){
  if(anchors.has(key(o.x,o.y)))return null;
  for(const el of S.comps) for(const q of allPins(el)) if(q.x===o.x&&q.y===o.y)return null;
  let hit=null;
  for(const w2 of S.wires){
    if(w2===w)continue;
    const e=(w2.x1===o.x&&w2.y1===o.y)?1:(w2.x2===o.x&&w2.y2===o.y)?2:0;
    if(!e){if(insideSeg(o,w2))return null;continue;}
    if(hit)return null;                       // jonction : au moins trois fils
    hit={w:w2,e};
  }
  if(!hit)return null;
  const a=wireAxis(w), b=wireAxis(hit.w);
  if(!(a==="h"&&b==="v")&&!(a==="v"&&b==="h"))return null;
  const r=hit.e===1?{x:hit.w.x2,y:hit.w.y2}:{x:hit.w.x1,y:hit.w.y1};
  if(anchors.has(key(r.x,r.y)))return null;
  hit.x0=o.x;hit.y0=o.y;
  return hit;
}
function planEnds(ends,anchors){
  for(const a of ends){
    const w=a.w, o=a.e===1?{x:w.x2,y:w.y2}:{x:w.x1,y:w.y1};
    a.ox0=o.x;a.oy0=o.y;
    if(anchors.has(key(o.x,o.y))){a.mode="move";continue;}
    a.axis=wireAxis(w);
    if(!a.axis)continue;                      // fil oblique : étirement libre
    a.corner=a.axis==="0"?null:freeCorner(w,o,anchors);
    a.mode=a.corner?"slide":"elbow";
    a.extra=[];
  }
  return ends;
}
function setEnd(w,e,x,y){
  if(e===1){w.x1=x;w.y1=y;}else{w.x2=x;w.y2=y;}
}
function applyEnds(ends,dx,dy){
  for(const a of ends){
    const px=a.x0+dx, py=a.y0+dy;
    if(a.mode==="slide"){
      const ox=a.axis==="v"?a.ox0+dx:a.ox0, oy=a.axis==="h"?a.oy0+dy:a.oy0;
      setEnd(a.w,a.e,px,py);
      setEnd(a.w,a.e===1?2:1,ox,oy);
      setEnd(a.corner.w,a.corner.e,ox,oy);
    }else if(a.mode==="elbow"){
      for(const s of a.extra){const i=S.wires.indexOf(s);if(i>=0)S.wires.splice(i,1);}
      a.extra=[];
      // chaîne O → coude(s) → P' ; le fil d'origine garde le premier tronçon
      const o={x:a.ox0,y:a.oy0}, p={x:px,y:py}, pts=[o];
      if(a.axis==="h"&&py!==o.y){
        const mx=snap((o.x+px)/2);
        pts.push({x:mx,y:o.y},{x:mx,y:py});
      }else if(a.axis==="v"&&px!==o.x){
        const my=snap((o.y+py)/2);
        pts.push({x:o.x,y:my},{x:px,y:my});
      }else if(a.axis==="0"&&px!==o.x&&py!==o.y){
        const s0=routeL(o,p)[0];
        pts.push({x:s0.x2,y:s0.y2});
      }
      pts.push(p);
      const chain=pts.filter((q,i)=>!i||q.x!==pts[i-1].x||q.y!==pts[i-1].y);
      const n1=chain[1]||o;
      setEnd(a.w,a.e,n1.x,n1.y);
      for(let i=2;i<chain.length;i++){
        const s={x1:chain[i-1].x,y1:chain[i-1].y,x2:chain[i].x,y2:chain[i].y};
        if(a.w.bus)s.bus=true;
        a.extra.push(s);
      }
      S.wires.push(...a.extra);
    }else{
      setEnd(a.w,a.e,px,py);
    }
  }
  if(ends.length)touchWires();
}
/* Au dépôt : un coude qui a glissé jusqu'au bout de son voisin, ou un fil
   ramené sur lui-même, laisse un segment nul qu'on retire. */
function dropNullWires(ends){
  const cand=new Set();
  for(const a of ends){
    cand.add(a.w);
    if(a.corner)cand.add(a.corner.w);
    for(const s of a.extra||[])cand.add(s);
  }
  let n=0;
  for(const w of cand){
    if(w.x1!==w.x2||w.y1!==w.y2)continue;
    const i=S.wires.indexOf(w);
    if(i>=0){S.wires.splice(i,1);S.selW.delete(w);n++;}
  }
  if(n)touchWires();
  return n;
}
function moveSelBy(dx,dy){
  const els=selEls(), wires=selWires(), drawings=selDrawings();
  if(!els.length&&!wires.length&&!drawings.length)return;
  const anchors=anchorKeys(els,wires);
  const ends=planEnds(endsAt(anchors),anchors);
  const probes=probeFollowers(anchors,new Set(els));
  const contacts=pinContacts(els);
  for(const el of els){el.x+=dx;el.y+=dy;}
  for(const d of drawings){d.x1+=dx;d.y1+=dy;d.x2+=dx;d.y2+=dy;}
  applyProbes(probes,dx,dy);
  applyEnds(ends,dx,dy);
  dropNullWires(ends);
  reconnectContacts(contacts);   // une flèche suffit à décoller deux broches
  draw();
}
/* Prépare un glissement.
   handle non nul = une seule extrémité de fil est saisie : le segment s'étire.
   detach     = les voisins raccordés restent en place au lieu de suivre. */
function beginDrag(p,handle,detach){
  const els=handle?[]:selEls();
  const wires=handle?[]:selWires();
  const drawings=handle?[]:selDrawings();
  let ends, anchors=null;
  if(handle){
    const k=handle.e===1?key(handle.w.x1,handle.w.y1):key(handle.w.x2,handle.w.y2);
    if(detach){
      ends=[{w:handle.w,e:handle.e,
             x0:handle.e===1?handle.w.x1:handle.w.x2,
             y0:handle.e===1?handle.w.y1:handle.w.y2}];
    }else{
      anchors=new Set([k]);
      ends=endsAt(anchors);
    }
  }else if(detach){
    ends=[];
    for(const w of wires)ends.push({w,e:1,x0:w.x1,y0:w.y1},{w,e:2,x0:w.x2,y0:w.y2});
  }else{
    anchors=anchorKeys(els,wires);
    ends=planEnds(endsAt(anchors),anchors);   // fils gardés en équerre
  }
  S.drag={sx:p.x,sy:p.y,moved:false,before:null,handle:!!handle,
          items:els.map(c=>({el:c,x0:c.x,y0:c.y})),
          drawings:drawings.map(d=>({d,x1:d.x1,y1:d.y1,x2:d.x2,y2:d.y2})),
          probes:probeFollowers(anchors,new Set(els)),   // vide si Ctrl+glisser
          probe:null,
          contacts:pinContacts(els),   // broches collées à un symbole qui reste
          ends};
  // sonde seule, sans Ctrl : glissement accroché (coulisse ou étire le fil)
  if(!handle&&!detach&&!wires.length&&els.length===1&&isProbe(els[0])){
    const el=els[0], pin=probePin(el);
    S.drag.probe={el,px0:pin.x,py0:pin.y,from:{x:pin.x,y:pin.y},
                  net:netAtLive(pin.x,pin.y),stub:null};
  }
}
function finishDrag(){
  if(!S.drag)return;
  // Ctrl/Maj sur un élément déjà pris, sans glisser : c'était un retrait
  const off=S.drag.toggleOff;
  if(off&&!S.drag.moved)off.set.delete(off.id);
  if(S.drag.moved){
    push(S.drag.before);                 // instantané pris au premier déplacement réel
    dropNullWires(S.drag.ends);
    // deux broches qui se séparent gardent leur liaison : un fil la matérialise
    reconnectContacts(S.drag.contacts);
    resolveSplits();                     // découpe seulement au dépôt, pas pendant le glissement
  }
  S.drag=null;refreshPanels();draw();
}
function finishMarquee(){
  if(!S.marquee)return;
  const m=S.marquee, x1=Math.min(m.x1,m.x2),x2=Math.max(m.x1,m.x2),
        y1=Math.min(m.y1,m.y2),y2=Math.max(m.y1,m.y2);
  if(Math.abs(x2-x1)>4||Math.abs(y2-y1)>4){
    for(const el of S.comps){
      const b=bbox(el);
      if(b.x1>=x1&&b.x2<=x2&&b.y1>=y1&&b.y2<=y2)S.sel.add(el.id);
    }
    for(const w of S.wires){                 // fils entièrement contenus
      if(Math.min(w.x1,w.x2)>=x1&&Math.max(w.x1,w.x2)<=x2&&
         Math.min(w.y1,w.y2)>=y1&&Math.max(w.y1,w.y2)<=y2)S.selW.add(w);
    }
    for(const d of (S.drawings||[])){        // traits entièrement contenus
      if(Math.min(d.x1,d.x2)>=x1&&Math.max(d.x1,d.x2)<=x2&&
         Math.min(d.y1,d.y2)>=y1&&Math.max(d.y1,d.y2)<=y2)S.selD.add(d.id);
    }
  }
  S.marquee=null;refreshPanels();draw();
}

let schLongpressTimer=null, schLongpressStart=null;
function cancelSchLongpress(){
  if(schLongpressTimer){clearTimeout(schLongpressTimer);schLongpressTimer=null;}
  schLongpressStart=null;
}

cv.addEventListener("pointerdown",e=>{
  PTR.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(e.pointerType!=="mouse"&&e.cancelable)e.preventDefault();

  // deux doigts : pincement pour zoomer et déplacer la vue
  if(PTR.size===2){
    cancelSchLongpress();
    finishDrag();finishMarquee();S.pan=null;
    const [a,b]=[...PTR.values()];
    pinch={d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),
           mx:(a.x+b.x)/2,my:(a.y+b.y)/2,scale:S.scale,ox:S.ox,oy:S.oy};
    return;
  }
  if(PTR.size>2)return;

  // appui long (tactile) : déclenche menu contextuel / annulation
  if(e.pointerType==="touch"&&e.button===0){
    cancelSchLongpress();
    schLongpressStart={x:e.clientX,y:e.clientY,id:e.pointerId};
    schLongpressTimer=setTimeout(()=>{
      schLongpressTimer=null;
      if(typeof document!=="undefined"&&document.body){
        const rip=document.createElement("div");
        rip.className="longpress-ripple";
        rip.style.left=e.clientX+"px";
        rip.style.top=e.clientY+"px";
        document.body.appendChild(rip);
        setTimeout(()=>{if(rip.parentNode)rip.parentNode.removeChild(rip);},500);
      }
      try{
        cv.dispatchEvent(new MouseEvent("contextmenu",{bubbles:true,cancelable:true,clientX:e.clientX,clientY:e.clientY,button:2}));
      }catch(_){}
    },550);
  }
  try{cv.setPointerCapture(e.pointerId);}catch(_){}

  const p=mpos(e);
  /* Alt sert à deux choses qui ne se marchent pas dessus : sur le vide, il
     déplace la vue comme le bouton du milieu ; sur un élément, il détache le
     câblage pendant le glissement. Ctrl est désormais pris par la sélection
     multiple, il fallait bien loger le détachement quelque part. */
  const onSomething = e.altKey && S.mode==="select" && !!(
    hitText(p.x,p.y)||hitNetLabel(p.x,p.y)||hitComp(p.x,p.y)||hitWire(p.x,p.y)>=0||hitDrawing(p.x,p.y));
  if(e.button===1||(e.button===0&&e.altKey&&!onSomething)){
    S.pan={x:e.clientX,y:e.clientY,ox:S.ox,oy:S.oy};e.preventDefault();return;
  }
  if(e.button===2)return;

  // pose de composant
  if(S.place){
    push();
    const el=addComp(S.place,p.x,p.y);
    el.rot=S.placeRot||0;
    if(S.placeLibItem)schPoserDepuisCatalogue(el,S.placeLibItem);
    if(!e.shiftKey){
      S.place=null;S.placeLibItem=null;setPalette(null);
      // « Clic sur la feuille pour poser… » restait affiché après la pose
      document.getElementById("fHint").textContent=(el.ref||"Composant")+" posé · Ctrl+Z pour annuler.";
    }
    clearSel();S.sel.add(el.id);
    refreshPanels();draw();return;
  }
  /* Ctrl et Maj font la même chose : ajouter à la sélection (ou en retirer).
     Au doigt, la commande « Multi » de la roulette tactile en tient lieu. */
  const multi=typeof tactileMultiActif==="function"&&tactileMultiActif();
  const addSel=e.shiftKey||e.ctrlKey||e.metaKey||multi;
  /* Saisir un élément d'une sélection de plusieurs, c'est emmener le groupe :
     ses poignées (bout de fil, coin de trait) et ses libellés ne passent devant
     que lorsqu'il est seul sélectionné. */
  const several=selCount()>1;
  /* Prise d'un élément : sans modificateur, il remplace la sélection s'il n'en
     faisait pas partie ; avec, il y entre — ou en sort, mais seulement au
     relâchement : si le geste glisse, c'est toute la sélection qui part. */
  const grab=(set,id,handleOf)=>{
    let off=null;
    if(addSel){if(set.has(id))off={set,id};else set.add(id);}
    else if(!set.has(id)){clearSel();set.add(id);}
    beginDrag(p,(!addSel&&handleOf)?handleOf():null,e.altKey);
    S.drag.toggleOff=off;
    refreshPanels();draw();
  };
  if(S.mode==="mesure"){rpMesClic(p.x,p.y);draw();return;}
  if(S.mode==="draw"){
    const pt={x:snap(p.x),y:snap(p.y)};
    if(!S.drawStart){
      S.drawStart=pt;
    }else{
      if(pt.x!==S.drawStart.x||pt.y!==S.drawStart.y){
        const sh=S.drawShape||"line";
        const isZ=Boolean(S.drawIsZone||sh==="zone");
        const realSh=(sh==="zone"?"rect":sh);
        const col=isZ?"#f59e0b":(realSh==="rect"?"#2f86cc":"#6b7280");
        const lbl=isZ?"ALIMENTATION":"";
        const cat=isZ?"Alimentation":"";
        push();                       // sans étape : ni Ctrl+Z, ni « modifié » avant de fermer
        const nd={id:S.uid++,shape:realSh,type:realSh,x1:S.drawStart.x,y1:S.drawStart.y,x2:pt.x,y2:pt.y,
                  style:"dashed",width:2,color:col,label:lbl,isZone:isZ,category:cat};
        if(!S.drawings)S.drawings=[];
        S.drawings.push(nd);
        clearSel();
        S.selD.add(nd.id);
        if(isZ&&typeof SCHEMA_PATTERNS!=="undefined"&&SCHEMA_PATTERNS.analyser){
          SCHEMA_PATTERNS.analyser(150);
        }
      }
      S.drawStart=null;
      S.drawIsZone=false;
    }
    refreshPanels();draw();return;
  }
  if(S.mode==="wire"||S.mode==="bus"){
    const isBus=(S.mode==="bus");
    const pin=nearestPin(p.x,p.y,(e.pointerType==="mouse"?12:20)/S.scale);
    const pt=pin?{x:pin.x,y:pin.y}:{x:snap(p.x),y:snap(p.y)};
    if(!S.wireStart){
      S.wireStart=pt;
      if(!isBus){
        const b = (typeof schBusDuPoint === "function") ? schBusDuPoint(pt.x, pt.y, S.wires, 8/S.scale) : null;
        S.wireBusStart = b ? { bus: b.bus, pt: {x: pt.x, y: pt.y} } : null;
      } else {
        S.wireBusStart = null;
      }
    }
    else{
      let busTapped = null;
      let busTapPt = null;
      if(!isBus){
        if(S.wireBusStart){
          busTapped = S.wireBusStart.bus;
          busTapPt = S.wireBusStart.pt;
        } else {
          const bEnd = (typeof schBusDuPoint === "function") ? schBusDuPoint(pt.x, pt.y, S.wires, 8/S.scale) : null;
          if(bEnd){
            busTapped = bEnd.bus;
            busTapPt = {x: pt.x, y: pt.y};
          }
        }
      }
      const segs=routeL(S.wireStart,pt);
      if(segs.length){
        push();
        for(const s of segs){if(isBus)s.bus=true;S.wires.push(s);}
        touchWires();resolveSplits();
      }
      S.wireStart=pin?null:pt;   // arrivée sur une broche = fin de fil
      S.wireBusStart=null;

      if(busTapped && segs.length && typeof schOuvrirPiquageModal === "function"){
        /* resolveSplits a pu couper le segment posé : on reprend, dans S.wires, le fil
           ordinaire qui touche le bus au point de piquage */
        const surBus = w => !w.bus && ((w.x1 === busTapPt.x && w.y1 === busTapPt.y) || (w.x2 === busTapPt.x && w.y2 === busTapPt.y));
        const wireCible = S.wires.find(surBus) || segs[segs.length - 1];
        schOuvrirPiquageModal(busTapped, wireCible, busTapPt);
      }
    }
    refreshPanels();draw();return;
  }
  if(S.mode==="erase"){
    const el=hitComp(p.x,p.y);
    if(el){push();deleteComps([el.id]);refreshPanels();draw();return;}
    const wi=hitWire(p.x,p.y);
    if(wi>=0){push();S.selW.delete(S.wires[wi]);S.wires.splice(wi,1);touchWires();refreshPanels();draw();return;}
    const hd=hitDrawing(p.x,p.y);
    if(hd){
      push();
      const idx=(S.drawings||[]).indexOf(hd);
      if(idx>=0)S.drawings.splice(idx,1);
      S.selD.delete(hd.id);
      refreshPanels();draw();return;
    }
    return;
  }
  // poignées d'extrémités des traits sélectionnés (étirement)
  if(!addSel&&!several){
    for(const d of selDrawings()){
      const tol=(e.pointerType==="mouse"?9:18)/S.scale;
      if(Math.hypot(p.x-d.x1,p.y-d.y1)<=tol){
        S.drag={sx:p.x,sy:p.y,moved:false,before:null,handle:false,items:[],
                probes:[],probe:null,ends:[],contacts:[],
                drawingHandle:{d,e:1,x0:d.x1,y0:d.y1}};
        return;
      }
      if(Math.hypot(p.x-d.x2,p.y-d.y2)<=tol){
        S.drag={sx:p.x,sy:p.y,moved:false,before:null,handle:false,items:[],
                probes:[],probe:null,ends:[],contacts:[],
                drawingHandle:{d,e:2,x0:d.x2,y0:d.y2}};
        return;
      }
      if(d.shape==="rect"){
        if(Math.hypot(p.x-d.x2,p.y-d.y1)<=tol){
          S.drag={sx:p.x,sy:p.y,moved:false,before:null,handle:false,items:[],
                  probes:[],probe:null,ends:[],contacts:[],
                  drawingHandle:{d,e:3,x0:d.x2,y0:d.y1}};
          return;
        }
        if(Math.hypot(p.x-d.x1,p.y-d.y2)<=tol){
          S.drag={sx:p.x,sy:p.y,moved:false,before:null,handle:false,items:[],
                  probes:[],probe:null,ends:[],contacts:[],
                  drawingHandle:{d,e:4,x0:d.x1,y0:d.y2}};
          return;
        }
      }
    }
  }
  /* broche d'un CI en disposition « Libre », seul sélectionné : la glisser la
     déplace (icMovePin), le câblage suit ; une étape Ctrl+Z au relâchement */
  if(!addSel&&!several&&S.sel.size===1){
    const ci=S.comps.find(c=>S.sel.has(c.id));
    if(ci&&typeof defOf(ci.type).pins==="function"&&icShapeOf(ci)==="libre"){
      const tol=(e.pointerType==="mouse"?6:14)/S.scale;
      const i=allPins(ci).findIndex(q=>Math.hypot(p.x-q.x,p.y-q.y)<=tol);
      if(i>=0){
        const q=pinPos(ci,i);
        S.drag={sx:p.x,sy:p.y,moved:false,before:null,handle:false,items:[],
                probes:[],probe:null,ends:[],contacts:[],
                pinMove:{el:ci,i,x0:q.x,y0:q.y,fait:false}};
        document.getElementById("fHint").textContent=
          "Broche "+(i+1)+" : glisser pour la déplacer · une case déjà prise est refusée.";
        draw();return;
      }
    }
  }
  // libellé de composant : il se saisit avant le symbole
  const ht=hitText(p.x,p.y);
  // Ctrl/Maj, ou composant pris dans un groupe : le libellé vaut son composant
  if(ht&&(addSel||(several&&S.sel.has(ht.el.id)))){grab(S.sel,ht.el.id);return;}
  if(ht){
    if(!S.sel.has(ht.el.id)){clearSel();S.sel.add(ht.el.id);}
    const cur=textOff(ht.el,ht.kind)||[0,0];
    S.drag={sx:p.x,sy:p.y,moved:false,before:null,handle:false,items:[],
            probes:[],probe:null,ends:[],contacts:[],
            text:{el:ht.el,kind:ht.kind,x0:cur[0],y0:cur[1]}};
    document.getElementById("fHint").textContent=
      "Glisser le texte le déplace · double-clic pour le remettre à sa place.";
    refreshPanels();draw();return;
  }
  // étiquette de net : elle se déplace de la même façon, et le clic sélectionne
  // le net pour que le panneau propose de la masquer
  const hn=hitNetLabel(p.x,p.y);
  if(hn&&!addSel&&several&&hn.net.wires.some(w=>S.selW.has(w))){
    beginDrag(p,null,e.altKey);refreshPanels();draw();return;
  }
  if(hn){
    const cur=(hn.wire&&hn.wire.lblOff)||[0,0];
    if(!addSel)selectNet(hn.net);
    S.drag={sx:p.x,sy:p.y,moved:false,before:null,handle:false,items:[],
            probes:[],probe:null,ends:[],contacts:[],
            netLbl:{wires:hn.net.wires.slice(),x0:cur[0],y0:cur[1]}};
    document.getElementById("fHint").textContent=
      "Glisser l'étiquette la déplace · double-clic pour la remettre en place · "+
      "le panneau des propriétés permet de la masquer.";
    draw();return;
  }
  // bloc hiérarchique sur la feuille racine (page 0) ; un composant posé par-dessus
  // passe avant : sinon il n'était plus sélectionnable
  if(S.page===0 && typeof hitSheetBlock==="function" && !hitComp(p.x,p.y)){
    const sb=hitSheetBlock(p.x,p.y);
    if(sb){
      if(!addSel)clearSel();
      S.selBlock=sb.key;
      S.drag={sx:p.x,sy:p.y,moved:false,before:null,handle:false,items:[],
              probes:[],probe:null,ends:[],contacts:[],
              sheetBlock:{key:sb.key,x0:sb.x,y0:sb.y}};
      document.getElementById("fHint").textContent=
        "Bloc « "+sb.name+" » sélectionné · glisser pour déplacer · double-clic pour ouvrir la feuille.";
      refreshPanels();draw();return;
    }
  }
  // sélection : composant d'abord, puis fil, puis trait
  const el=hitComp(p.x,p.y);
  if(el){grab(S.sel,el.id);return;}
  const wi=hitWire(p.x,p.y);
  if(wi>=0){
    const w=S.wires[wi];
    // extrémité d'un fil seul sélectionné : on étire le segment au lieu de le translater
    grab(S.selW,w,()=>{
      if(selCount()!==1)return null;
      const tol=(e.pointerType==="mouse"?9:18)/S.scale;
      if(Math.hypot(p.x-w.x1,p.y-w.y1)<=tol)return {w,e:1};
      if(Math.hypot(p.x-w.x2,p.y-w.y2)<=tol)return {w,e:2};
      return null;
    });
    return;
  }
  const hd=hitDrawing(p.x,p.y);
  if(hd){grab(S.selD,hd.id);return;}
  if(e.pointerType==="touch"&&!multi){
    // au doigt, glisser sur le vide déplace la vue : plus naturel qu'un lasso
    // (« Multi » enclenché, le doigt trace le lasso ; deux doigts déplacent la vue).
    // Le stylet, lui, trace le lasso comme la souris.
    S.pan={x:e.clientX,y:e.clientY,ox:S.ox,oy:S.oy};
    if(!addSel)clearSel();
  }else{
    if(!addSel)clearSel();          // Ctrl ou Maj : le lasso s'ajoute à l'existant
    S.marquee={x1:p.x,y1:p.y,x2:p.x,y2:p.y};
  }
  refreshPanels();draw();
});

cv.addEventListener("pointermove",e=>{
  if(PTR.has(e.pointerId))PTR.set(e.pointerId,{x:e.clientX,y:e.clientY});

  if(schLongpressTimer&&schLongpressStart){
    if(Math.hypot(e.clientX-schLongpressStart.x,e.clientY-schLongpressStart.y)>10){
      cancelSchLongpress();
    }
  }

  if(pinch&&PTR.size>=2){
    const [a,b]=[...PTR.values()];
    const d=Math.max(1,Math.hypot(a.x-b.x,a.y-b.y));
    const r=cv.getBoundingClientRect();
    const k=Math.max(.25,Math.min(4,pinch.scale*d/pinch.d))/pinch.scale;
    const mx=pinch.mx-r.left, my=pinch.my-r.top;
    S.scale=pinch.scale*k;
    S.ox=mx-(mx-pinch.ox)*k+((a.x+b.x)/2-pinch.mx);
    S.oy=my-(my-pinch.oy)*k+((a.y+b.y)/2-pinch.my);
    draw();return;
  }

  const p=mpos(e);S.mouse=p;
  // coordonnées en pas de grille ; une décimale dès que l'accrochage est plus
  // fin qu'un pas, sinon l'affichage arrondirait ce que la souris vient de poser
  const dec=(S.grid||G)<G?1:0;
  document.getElementById("fX").textContent=(p.x/G).toFixed(dec);
  document.getElementById("fY").textContent=(p.y/G).toFixed(dec);
  if(S.pan){
    S.ox=S.pan.ox+(e.clientX-S.pan.x);S.oy=S.pan.oy+(e.clientY-S.pan.y);draw();return;
  }
  if(S.drag){
    const dx=snap(p.x-S.drag.sx), dy=snap(p.y-S.drag.sy);
    if((dx||dy)&&!S.drag.moved){
      S.drag.moved=true;
      S.drag.before=serialize();   // l'état est encore intact à cet instant
    }
    if(S.drag.drawingHandle){
      const dh=S.drag.drawingHandle;
      if(dh.e===1){dh.d.x1=snap(dh.x0+dx);dh.d.y1=snap(dh.y0+dy);}
      else if(dh.e===2){dh.d.x2=snap(dh.x0+dx);dh.d.y2=snap(dh.y0+dy);}
      else if(dh.e===3){dh.d.x2=snap(dh.x0+dx);dh.d.y1=snap(dh.y0+dy);}
      else if(dh.e===4){dh.d.x1=snap(dh.x0+dx);dh.d.y2=snap(dh.y0+dy);}
      draw();return;
    }
    if(S.drag.sheetBlock){
      synPosSet(S.drag.sheetBlock.key,S.drag.sheetBlock.x0+dx,S.drag.sheetBlock.y0+dy);
      draw();return;
    }
    if(S.drag.text){
      const t=S.drag.text;
      setTextOff(t.el,t.kind,t.x0+dx,t.y0+dy);
      draw();return;
    }
    if(S.drag.netLbl){
      const n=S.drag.netLbl;
      for(const w of n.wires){
        if(!(n.x0+dx)&&!(n.y0+dy))delete w.lblOff;
        else w.lblOff=[n.x0+dx,n.y0+dy];
      }
      draw();return;
    }
    if(S.drag.pinMove){
      const pm=S.drag.pinMove, el=pm.el, o=orient(el), s=CS[o.rot];
      // monde → repère du symbole (inverse de pinPos)
      const wx=pm.x0+dx-el.x, wy=pm.y0+dy-el.y;
      let lx=wx*s[0]+wy*s[1]; const ly=-wx*s[1]+wy*s[0];
      if(o.mir)lx=-lx;
      if(icMovePin(el,pm.i,lx,ly)===1)pm.fait=true;
      else if(!pm.fait)S.drag.moved=false;     // rien n'a bougé : pas d'étape vide
      draw();return;
    }
    if(S.drag.probe){probeDragMove(p);draw();return;}
    for(const it of S.drag.items){it.el.x=it.x0+dx;it.el.y=it.y0+dy;}
    for(const it of (S.drag.drawings||[])){
      it.d.x1=snap(it.x1+dx);it.d.y1=snap(it.y1+dy);
      it.d.x2=snap(it.x2+dx);it.d.y2=snap(it.y2+dy);
    }
    applyProbes(S.drag.probes,dx,dy);
    applyEnds(S.drag.ends,dx,dy);  // aucune copie profonde : les extrémités
    draw();return;                 // concernées sont repérées une fois au départ
  }
  if(S.mode==="mesure"){if(rpMesBouge(p.x,p.y))draw();return;}
  if(S.marquee){S.marquee.x2=p.x;S.marquee.y2=p.y;draw();return;}
  // net survolé : halo sur tout le net et rappel dans la barre d'état
  const wi=hitWire(p.x,p.y);
  let hn=null;
  if(wi>=0)hn=nets().byWire.get(S.wires[wi])||null;
  else{
    const pin=nearestPin(p.x,p.y,10/S.scale);
    if(pin)hn=netAt(pin.x,pin.y);
  }
  const hoverChanged=(hn!==S.hoverNet);
  if(hoverChanged){
    S.hoverNet=hn;
    document.getElementById("fNet").textContent = hn
      ? hn.name+" · "+hn.nodes.length+(hn.nodes.length>1?" nœuds":" nœud")
      : "—";
  }

  // Survol des blocs et broches sur la feuille hiérarchique racine (page 0)
  let hoverHierChanged = false, synHb = null;
  if(S.page === 0){
    // une seule lecture du synoptique par mouvement : liaisons, blocs, routes
    const synL = sheetLinks(), synB = sheetBlocks(synL);
    const hb = hitSheetBlock(p.x, p.y, synB);
    const hl = hb ? null : hitSheetLink(p.x, p.y, 0, sheetRoutes(synB, synL));
    synHb = hb;
    const hbIdx = hb ? hb.key : null;
    if(hl !== S.hoverSheetLink || hbIdx !== S.hoverSheetBlock){
      S.hoverSheetLink = hl;
      S.hoverSheetBlock = hbIdx;
      hoverHierChanged = true;
      const fNet = document.getElementById("fNet");
      if(hl && fNet){
        const blocs = new Map(synB.map(b => [b.key, b]));
        const nom = k => blocs.has(k) ? blocs.get(k).name + " " + k : k;
        fNet.textContent = (hl.isPower ? "Alim : " : (hl.isBus ? "Bus : " : "Liaison : ")) + hl.names.join(", ") +
          " (" + nom(hl.a) + (hl.dir === "a" ? " → " : " ↔ ") + nom(hl.b) + ")";
      }
    }
  }

  if(S.mode==="select"){
    // indice de survol : le curseur annonce ce qui est saisissable — libellés
    // compris, sans quoi personne ne devinerait qu'ils se déplacent
    const isHierTarget = !!synHb;
    cv.style.cursor=(hitText(p.x,p.y)||hitNetLabel(p.x,p.y)||hitComp(p.x,p.y)||wi>=0||hitDrawing(p.x,p.y)||isHierTarget)
      ? "pointer" : "crosshair";
  }
  S.hoverPin = (S.mode==="wire")?nearestPin(p.x,p.y,12/S.scale):null;
  if(S.mode==="wire"||S.place||(S.mode==="draw"&&S.drawStart)||hoverChanged||hoverHierChanged)draw();
});

function endPointer(e){
  cancelSchLongpress();
  // geste annulé (roulette tactile, système) : pas un clic, rien ne sort de la sélection
  if(e.type==="pointercancel"&&S.drag)S.drag.toggleOff=null;
  PTR.delete(e.pointerId);
  if(pinch&&PTR.size<2)pinch=null;
  if(PTR.size>0)return;
  if(S.pan){S.pan=null;return;}
  finishDrag();
  finishMarquee();
}
window.addEventListener("pointerup",endPointer);
window.addEventListener("pointercancel",endPointer);

cv.addEventListener("contextmenu",e=>{
  e.preventDefault();
  if(S.wireStart){S.wireStart=null;draw();}
  else if(S.drawStart){S.drawStart=null;draw();}
  else if(S.place){S.place=null;S.placeLibItem=null;setPalette(null);draw();}
  else{
    const ctx=typeof tactileRouletteClicDroit==="function"?tactileRouletteClicDroit(e.clientX,e.clientY):null;
    if(!ctx||ctx==="vide"){clearSel(); refreshPanels(); draw();}
  }
});
cv.addEventListener("dblclick",e=>{
  if(S.wireStart){S.wireStart=null;draw();return;}
  if(S.drawStart){S.drawStart=null;draw();return;}
  const p=mpos(e);
  if(S.page===0 && typeof hitSheetBlock==="function" && !hitComp(p.x,p.y)){
    const sb=hitSheetBlock(p.x,p.y);
    if(sb){
      gotoPage(sb.sheetIndex);           // ouvre la feuille du composant, sélectionné
      for(const el of S.comps) if(el.ref===sb.key) S.sel.add(el.id);
      refreshPanels();draw();
      return;
    }
  }
  const ht=hitText(p.x,p.y);
  if(ht&&textOff(ht.el,ht.kind)){
    push();setTextOff(ht.el,ht.kind,0,0);draw();return;
  }
  const hn=hitNetLabel(p.x,p.y);
  if(hn&&hn.moved){
    push();
    for(const w of hn.net.wires)delete w.lblOff;
    draw();
    return;
  }
  const comp=hitComp(p.x,p.y);
  if(comp&&typeof ceOpen==="function"){
    ceOpen(comp);
    return;
  }
});
/* Roulette du mode tactile (commun/tactile.js). Un appui long au stylet
   l'ouvre ; cette fonction lui dit ce qu'il y a sous la pointe, et prend
   l'élément s'il ne l'était pas, pour que ses commandes agissent sur lui.
   Un fil ou un trait en cours : « occupe », la roulette propose alors de le
   terminer par le double-clic ci-dessus. */
function schRouletteCible(clientX,clientY,type){
  if(S.wireStart||S.drawStart)return {occupe:true};
  /* Ouverte par le bouton « Roulette » de l'entête, sans pointe : la roulette
     de ce qui est déjà sélectionné, sans rien prendre ni lâcher. */
  if(clientX==null){
    const n=selCount(), ws=selWires();
    if(!n){const pg=S.pages&&S.pages[S.page];return {ctx:"vide", titre:(pg&&pg.name)||"Feuille"};}
    if(ws.length===n){
      const net=netAtLive(ws[0].x1,ws[0].y1);
      return {ctx:"fil", titre:n>1?n+" sél.":((net&&net.name)||"fil"),
        actions:net?{netEntier:()=>selectNet(net)}:{}};
    }
    const comp=n===1&&S.sel.size===1?S.comps.find(c=>c.id===[...S.sel][0]):null;
    return {ctx:"comp", titre:comp?comp.ref:n+" sél.",
      actions:comp&&typeof ceOpen==="function"?{props:()=>ceOpen(comp)}:{}};
  }
  const r=cv.getBoundingClientRect(), p=s2w(clientX-r.left,clientY-r.top);
  /* l'élément touché entre dans la sélection ; elle n'est remplacée que s'il
     n'en faisait pas partie et que « Multi » n'est pas enclenché */
  const prendre=(set,v)=>{
    if(set.has(v))return;
    if(!(typeof tactileMultiActif==="function"&&tactileMultiActif()))clearSel();
    set.add(v);refreshPanels();draw();
  };
  const comp=hitComp(p.x,p.y);
  if(comp){
    prendre(S.sel,comp.id);
    return {ctx:"comp", titre:selCount()>1?selCount()+" sél.":comp.ref,
      actions:typeof ceOpen==="function"?{props:()=>ceOpen(comp)}:{}};
  }
  // un fil fait 2 px : au doigt ou au stylet, on le cherche plus large qu'à la souris
  const hn=hitNetLabel(p.x,p.y), wi=hn?-1:schFilProche(p.x,p.y,(type==="touch"?22:14)/S.scale);
  if(hn||wi>=0){
    const w=wi>=0?S.wires[wi]:null;
    const net=hn?hn.net:netAtLive(w.x1,w.y1);
    if(w)prendre(S.selW,w);
    return {ctx:"fil", titre:(net&&net.name)||"fil",
      actions:net?{netEntier:()=>selectNet(net)}:{}};
  }
  const pg=S.pages&&S.pages[S.page];
  return {ctx:"vide", titre:(pg&&pg.name)||"Feuille"};
}
function schFilProche(wx,wy,tol){
  let best=-1,bd=tol*tol;
  for(let i=S.wires.length-1;i>=0;i--){
    const w=S.wires[i], d=ptSegDistSq(wx,wy,w.x1,w.y1,w.x2,w.y2);
    if(d<bd){bd=d;best=i;}
  }
  return best;
}
cv.addEventListener("auxclick",e=>{if(e.button===1)e.preventDefault();});
cv.addEventListener("wheel",e=>{
  e.preventDefault();
  const r=cv.getBoundingClientRect(), mx=e.clientX-r.left, my=e.clientY-r.top;
  const before=s2w(mx,my);
  const f=e.deltaY<0?1.12:1/1.12;
  S.scale=Math.max(.25,Math.min(4,S.scale*f));
  const after=s2w(mx,my);
  S.ox+=(after.x-before.x)*S.scale;S.oy+=(after.y-before.y)*S.scale;
  draw();
},{passive:false});

/* =============================================================================
   Boîte de dialogue contextuelle de piquage de bus
   ============================================================================= */
function schFermerPiquageModal(){
  if(typeof document === "undefined") return;
  const m = document.getElementById("schPiquageModal");
  if(m) m.remove();
}

function schOuvrirPiquageModal(busWire, signalWire, tapPt){
  if(typeof document === "undefined" || !document.body) return;
  schFermerPiquageModal();

  const busNom = (busWire && busWire.net) ? String(busWire.net).trim() : "BUS";
  const signaux = (typeof schDevelopperSignauxBus === "function") ? schDevelopperSignauxBus(busNom) : [busNom];
  const suggere = (typeof schSuggererProchainSignal === "function") ? schSuggererProchainSignal(busNom) : (signaux[0] || "D0");
  const occupes = (typeof schSignauxOccupesSurBus === "function") ? schSignauxOccupesSurBus(busWire) : new Set();

  const m = document.createElement("div");
  m.id = "schPiquageModal";
  m.className = "modal";
  m.style.cssText = "position:fixed; top:0; left:0; width:100vw; height:100vh; background:rgba(0,0,0,0.65); z-index:9999; display:flex; align-items:center; justify-content:center;";

  let chipsHtml = "";
  for(const sig of signaux){
    const isOcc = occupes.has(sig);
    const isSugg = (sig === suggere);
    chipsHtml += '<button type="button" class="sch-piq-chip" data-sig="'+esc(sig)+'" style="'+
      'padding:6px 12px; border-radius:4px; font-family:var(--mono, monospace); font-size:12px; cursor:pointer; font-weight:600; transition:all 0.15s ease; '+
      (isSugg ? 'background:#0e3a47; border:2px solid #00c4df; color:#8af0ff; box-shadow:0 0 10px rgba(0,196,223,0.4);'
              : (isOcc ? 'background:#1f242d; border:1px solid #374151; color:#9ca3af;'
                       : 'background:#1e293b; border:1px solid #475569; color:#f1f5f9;'))+
      '">'+esc(sig)+(isOcc?' <span style="font-size:10px; opacity:0.6;">(occupé)</span>':'')+'</button>';
  }

  m.innerHTML =
    '<div class="modal-box" style="background:#161920; border:1px solid #00c4df; border-radius:8px; width:460px; max-width:92vw; padding:18px; box-shadow:0 12px 36px rgba(0,0,0,0.85); display:flex; flex-direction:column; gap:14px;">'+
      '<div class="modal-head" style="display:flex; align-items:center; justify-content:space-between; border-bottom:1px solid #283141; padding-bottom:10px;">'+
        '<div style="font-weight:bold; font-size:14px; color:#00c4df; display:flex; align-items:center; gap:8px;">'+
          '<span>⚡ Piquage de bus</span>'+
          '<span style="background:#09242b; color:#8af0ff; padding:2px 8px; border-radius:4px; border:1px solid #00c4df; font-family:var(--mono); font-size:11.5px;">'+esc(busNom)+'</span>'+
        '</div>'+
        '<button id="schPiqClose" class="pnl-btn" style="background:none; border:none; color:#94a3b8; font-size:16px; cursor:pointer;">✕</button>'+
      '</div>'+
      '<div>'+
        '<div style="font-size:12px; color:#94a3b8; margin-bottom:8px;">Signaux disponibles (cliquez pour sélectionner) :</div>'+
        '<div style="display:flex; flex-wrap:wrap; gap:7px; max-height:160px; overflow-y:auto; padding:2px;">'+
          chipsHtml+
        '</div>'+
      '</div>'+
      '<div style="display:flex; flex-direction:column; gap:6px;">'+
        '<label style="font-size:11px; font-weight:600; color:#cbd5e1; text-transform:uppercase; letter-spacing:0.05em;">Signal à dériver :</label>'+
        '<input id="schPiqInput" type="text" value="'+esc(suggere)+'" style="background:#0b0d11; border:1px solid #334155; border-radius:4px; padding:8px 10px; color:#f8fafc; font-family:var(--mono); font-size:13px; outline:none;" autofocus>'+
        '<div style="font-size:10.5px; color:#64748b;">Astuce : Entrée valide le signal suggéré · Échap ferme sans nommer.</div>'+
      '</div>'+
      '<div style="display:flex; justify-content:flex-end; gap:10px; margin-top:6px;">'+
        '<button id="schPiqCancel" class="tb" style="padding:6px 14px; cursor:pointer;">Annuler</button>'+
        '<button id="schPiqApply" class="tb on" style="padding:6px 16px; background:#00c4df; color:#0b0d11; font-weight:bold; border:none; cursor:pointer;">✓ Valider le piquage</button>'+
      '</div>'+
    '</div>';

  document.body.appendChild(m);

  const inp = document.getElementById("schPiqInput");
  if(inp){
    inp.focus();
    inp.select();
  }

  function valider(nom){
    const s = String(nom || (inp ? inp.value : "")).trim();
    if(s && typeof schPiquerSignal === "function"){
      schPiquerSignal(signalWire, s, busNom);
    }
    schFermerPiquageModal();
  }

  m.querySelectorAll(".sch-piq-chip").forEach(btn => {
    btn.onclick = () => {
      valider(btn.dataset.sig);
    };
  });

  const bApply = document.getElementById("schPiqApply");
  if(bApply) bApply.onclick = () => valider();

  const bCancel = document.getElementById("schPiqCancel");
  if(bCancel) bCancel.onclick = schFermerPiquageModal;

  const bClose = document.getElementById("schPiqClose");
  if(bClose) bClose.onclick = schFermerPiquageModal;

  m.onclick = e => {
    if(e.target === m) schFermerPiquageModal();
  };

  if(inp){
    inp.onkeydown = e => {
      if(e.key === "Enter"){
        e.preventDefault();
        valider();
      } else if(e.key === "Escape"){
        e.preventDefault();
        schFermerPiquageModal();
      }
    };
  }
}

/* Ce que le catalogue apporte à un composant posé depuis une de ses lignes : repère
   préfixé, valeur, boîtier (nom de l'empreinte), MPN, brochage, modèle de simulation,
   spécifications. La pose à la souris et le dessin par Claude (28-dessin-pilote.js)
   passent par ici. */
function schPoserDepuisCatalogue(el, it){
  el.csvPartName = it["Part Name"] || "";
  el.csvMpn = it["Part Number"] || it["Part Number "] || "";
  if(it["Manufacturer"]) el.manufacturer = it["Manufacturer"];
  if(it["Value"]) el.value = it["Value"];
  // le code LCSC de la ligne (« xx » quand il n'y en a pas) : il part dans la BOM JLCPCB
  const lcsc = String(it["vendor reference"] || "").trim();
  if(/^C\d+$/i.test(lcsc)) el.lcsc = lcsc.toUpperCase(); else delete el.lcsc;
  const sym = it["Empreinte Schématique"] || it["Empreinte Schematique"] || "";
  if(sym) el.symSch = sym;
  const pref = String(it["Reference designator Prefix"] || "").trim().toUpperCase();
  if(pref && typeof nextRef === "function" && !el.ref.startsWith(pref)) {
    el.ref = nextRef(pref);
  }
  const nPins = parseInt(it["Number Of pins"], 10);
  if(el.type === "ic" && nPins > 0) {
    el.npins = Math.min(64, nPins);             // la géométrie lit npins (icCount, 1..64)
  } else if(el.type === "header" && nPins > 0 && Object.prototype.hasOwnProperty.call(LIB, "header_1x" + nPins)) {
    el.type = "header_1x" + nPins;              // la barrette dessinée à N broches, si la bibliothèque l'a
  } else if(el.type === "header" && nPins > 0 && nPins !== pinsOf(el).length && typeof icSetCount === "function") {
    icSetCount(el, nPins);                      // le connecteur du catalogue a ses N broches, pas les 2 du symbole
  }
  const fp = it["Empreinte PCB"] || "";
  if(fp) {
    el.fpPcb = fp;
    /* « lib/empreinte/SC-70.json » → « SC-70 » : le PCB cherche le
       boîtier par son nom, pas par le chemin du catalogue */
    const cleanPkg = fp.replace(/^.*[\\\/]/, "").replace(/\.json$/i, "");
    if(cleanPkg) el.pkg = cleanPkg;
  } else if(it["Package type"] && it["Package type"] !== "xx") {
    el.pkg = it["Package type"];
  } else {
    // aucun boîtier au catalogue : celui du symbole, recalculé sur le nombre de broches ou le type devenus
    const def = defOf(el.type);
    if(def.pkg) el.pkg = (typeof def.pkg === "function") ? def.pkg(el) : def.pkg;
  }
  const sim = it["Modèle Simulation"] || it["Modele Simulation"] || "";
  if(sim && sim !== "-" && sim !== "xx") el.simModel = sim;
  // broche du symbole → patte de l'empreinte, selon la référence
  if(typeof brDepuisLib === "function") brDepuisLib(el, it, true);

  // Spécifications électriques
  const specs = el.specs ? { ...el.specs } : {};
  const vRating = it["Voltage Rating"] || it["Voltage"] || "";
  const cRating = it["current Rating"] || it["Current Rating"] || "";
  const wRating = it["wattage"] || it["Wattage"] || "";
  const fRating = it["fréquency"] || it["frequency"] || "";
  let hasSpecs = false;
  if (vRating && vRating !== "xx" && vRating !== "-") { specs["Voltage Rating"] = vRating; hasSpecs = true; }
  if (cRating && cRating !== "xx" && cRating !== "-") { specs["Current Rating"] = cRating; hasSpecs = true; }
  if (wRating && wRating !== "xx" && wRating !== "-") { specs["Power Rating"] = wRating; hasSpecs = true; }
  if (fRating && fRating !== "xx" && fRating !== "-") { specs["Frequency"] = fRating; hasSpecs = true; }
  if (hasSpecs) {
    el.specs = specs;
    el.specsProvenance = "catalogue";
  }
}
