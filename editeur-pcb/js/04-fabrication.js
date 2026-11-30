"use strict";
/* ==========================================================================
   Éditeur PCB — fabrication
   Masque et pâte, Gerber RS-274X, perçage Excellon, archive ZIP.
   ========================================================================== */

/* ==========================================================================
   Fabrication : masque, pâte, Gerber RS-274X, perçage Excellon
   Les couches de masque et de pâte ne se dessinent pas : elles se déduisent
   des pastilles, une ouverture par pastille, dilatée ou rétreinte selon la
   règle. C'est aussi ce que fait le rendu à l'écran quand on les affiche.
   ========================================================================== */
const C_MASK="#a97bf0", C_PASTE="#c3cad4", C_PTST="#f59e0b";

/* Couche PTST : les points de test. Ce sont les composants « Point de test »
   du schéma (testpoint, testpoint_pth), dont le repère commence par TP ou
   PTST ; la netlist ne transmet que repère, valeur et boîtier, d'où le repère
   et le boîtier comme signature. Ils se placent à la main. */
function fpPointTest(fp){
  return /^(TP|PTST)\d/i.test(String(fp&&fp.ref||""))||
         /^(testpoint|TP-PTH|TP-SMD)$/i.test(String(fp&&fp.pkg||""));
}
function pointsTest(){
  return S.fps.filter(fpPointTest)
    .sort((a,b)=>String(a.ref).localeCompare(String(b.ref),"fr",{numeric:true}));
}

/* ouvertures de masque d'une face : toutes les pastilles présentes, plus les
   vias si on ne les recouvre pas de vernis */
function maskOpenings(side){
  const l=side?S.cu-1:0, out=[];
  for(const fp of S.fps)
    for(const q of padsWorld(fp)){
      if(!padLayers(fp,q).includes(l))continue;
      /* une pastille peut porter sa propre ouverture (carte importée), ou
         n'en avoir aucune : recouverte de vernis */
      if(q.noMask)continue;
      const qc=padSurCouche(q,l)||q, grow=q.mask!=null?q.mask:S.rule.mask;
      if(Math.min(qc.w,qc.h)+2*grow<=0)continue;   // rétreinte à rien : pas d'ouverture (le plancher en laissait une de 10 µm)
      out.push({q:qc,grow});
    }
  if(!viaTented())
    for(const v of S.vias)
      if(l>=v.a&&l<=v.b)
        out.push({q:{x:v.x,y:v.y,w:v.d,h:v.d,shape:"circ",rot:0,drill:v.drill,net:v.net},
                  grow:S.rule.mask});
  return out;
}
/* ouvertures de pochoir : uniquement les pastilles brasées en surface, jamais
   un trou métallisé — on ne sérigraphie pas de pâte dans un trou */
function pasteOpenings(side){
  const l=side?S.cu-1:0, out=[];
  for(const fp of S.fps){
    if(!!fp.side!==!!side)continue;
    for(const q of padsWorld(fp)){
      if(q.drill>0)continue;
      if(!padLayers(fp,q).includes(l))continue;
      if(q.noPaste)continue;
      const grow=-(q.paste!=null?q.paste:S.rule.paste);
      if(Math.min(q.w,q.h)+2*grow<=0)continue;      // retrait plus grand que la demi-pastille : pas de pâte
      out.push({q,grow});
    }
  }
  return out;
}
/* Contour d'une OUVERTURE (masque, pochoir) : la pastille dilatée ou
   rétreinte de `grow`. À ne pas confondre avec padOutline() du rendu, qui
   cerne une pastille telle qu'elle est — les deux portaient le même nom, et
   la seconde déclaration effaçait la première. */
function padOpening(c,q,grow,color,lw){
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
    const ch=(q.chamfer!=null?q.chamfer:padChamferVal(q))+g*(2-Math.SQRT2);   // comme padWorldPts (Gerber)
    const pts=padChamferPts(q.w+2*g,q.h+2*g,ch,q.chamferCorners);
    c.moveTo(pts[0].x,pts[0].y);
    for(let i=1;i<pts.length;i++)c.lineTo(pts[i].x,pts[i].y);
    c.closePath();
  }
  else{
    const w=Math.max(0.02,q.w+2*g), h=Math.max(0.02,q.h+2*g), r=padRadius(q.shape,w,h);
    c.moveTo(-w/2+r,-h/2);
    c.arcTo(w/2,-h/2,w/2,h/2,r);c.arcTo(w/2,h/2,-w/2,h/2,r);
    c.arcTo(-w/2,h/2,-w/2,-h/2,r);c.arcTo(-w/2,-h/2,w/2,-h/2,r);
    c.closePath();
  }
  c.strokeStyle=color;c.lineWidth=lw;c.stroke();
  c.restore();
}
function drawTech(c){
  for(const [side,keyM,keyP] of [[0,"maskT","pasteT"],[1,"maskB","pasteB"]]){
    c.globalAlpha=faceAlpha(!side);
    if(!c.globalAlpha)continue;
    if(S.show[keyM])
      for(const o of maskOpenings(side))padOpening(c,o.q,o.grow,C_MASK,px(1.1));
    if(S.show[keyP])
      for(const o of pasteOpenings(side))padOpening(c,o.q,o.grow,C_PASTE,px(1));
  }
  c.globalAlpha=1;
  if(S.show.ptst){
    /* une cible et le repère : à l'écran, un point de test se repère de loin */
    c.strokeStyle=c.fillStyle=C_PTST;c.lineWidth=px(1.4);
    c.font=px(11)+"px sans-serif";c.textAlign="left";c.textBaseline="middle";
    for(const fp of pointsTest()){
      const r=Math.max(px(7),...padsWorld(fp).map(q=>Math.max(q.w,q.h)/2+px(3)));
      c.beginPath();c.arc(fp.x,fp.y,r,0,Math.PI*2);
      c.moveTo(fp.x-r*1.4,fp.y);c.lineTo(fp.x+r*1.4,fp.y);
      c.moveTo(fp.x,fp.y-r*1.4);c.lineTo(fp.x,fp.y+r*1.4);c.stroke();
      c.fillText(fp.ref||"",fp.x+r*1.5,fp.y);
    }
  }
}

/* ==========================================================================
   Police à traits pour la sérigraphie
   Les Gerber n'ont pas de texte : chaque caractère est une suite de segments,
   sur une grille de 4 × 6. Les points sont codés par paires « xy ».
   ========================================================================== */
const FONT={
  "0":"103041453616050110","1":"122026 0646","2":"01103041420646",
  "3":"01103041423313 334445361605","4":"300444 3036",
  "5":"400003334445361605","6":"4130100105163645443303",
  "7":"004016","8":"103041423313020110 1304051636454433",
  "9":"3313020110304145361605",
  "A":"0602204246 0444","B":"003041423303 03334445360600",
  "C":"4130100105163645","D":"00304145360600","E":"40000333 030646",
  "F":"400006 0333","G":"41301001051636454323","H":"0006 4046 0343",
  "I":"1030 2026 1636","J":"4045361605","K":"0006 400346",
  "L":"000646","M":"0600234046","N":"06004640","O":"103041453616050110",
  "P":"06003041423303","Q":"103041453616050110 2446",
  "R":"06003041423303 2346","S":"413010010213334445361605",
  "T":"0040 2026","U":"000516364540","V":"002640","W":"0016233640",
  "X":"0046 4006","Y":"002340 2326","Z":"00400646",
  "-":"0343","_":"0646",".":"2526","+":"0343 2125","/":"0640",
  "(":"30121436",")":"10323416","*":"0343 1124 1421",":":"2223 2425",
  "µ":"00051636 4046","#":"1016 3036 0242 0444","%":"0640 0102 4445",
  ",":"2526","=":"0242 0444","'":"2022","!":"2024 2526"
};
function glyph(ch){
  if(FONT[ch])return FONT[ch];          // « µ » d'abord : en capitale il devient le Μ grec, absent de la fonte
  const c=String(ch).toUpperCase();
  if(FONT[c])return FONT[c];
  if(c===" ")return "";
  return FONT[c]||"";
}
/* renvoie les polylignes d'un texte, à l'échelle demandée, centrées en (x,y) avec rotation optionnelle */
function textStrokes(txt,x,y,h,mirror,rot){
  const s=h/6, out=[], str=String(txt);
  const wCh=5*s, total=str.length*wCh-s;
  let ox=x-total/2;
  const hasRot=!!rot;
  const rad=hasRot?(rot*Math.PI/180):0;
  const cos=hasRot?Math.cos(rad):1;
  const sin=hasRot?Math.sin(rad):0;
  for(const ch of str){
    const g=glyph(ch);
    if(g)for(const poly of g.split(" ")){
      const pts=[];
      for(let i=0;i+1<poly.length;i+=2){
        const px_=parseInt(poly[i],10), py_=parseInt(poly[i+1],10);
        if(isNaN(px_)||isNaN(py_))continue;
        let gx=ox+px_*s;
        let gy=y-h/2+py_*s;
        if(mirror) gx=2*x-gx;
        if(hasRot){
          const dx=gx-x, dy=gy-y;
          gx=x+dx*cos-dy*sin;
          gy=y+dx*sin+dy*cos;
        }
        pts.push({x:gx, y:gy});
      }
      if(pts.length>1)out.push(pts);
    }
    ox+=wCh;
  }
  return out;
}

/* ==========================================================================
   Écriture Gerber
   ========================================================================== */
function gNum(v){return String(Math.round(v*1e6));}
/* Repère des fichiers : le coin inférieur gauche de la carte par défaut, ou
   l'origine utilisateur si on la préfère — c'est elle que le fabricant verra. */
function gOrigin(){
  if(S.fabOrigin)return {x:S.origin.x, y:S.origin.y};
  return {x:S.board.x, y:S.board.y+S.board.h};
}
function gXY(x,y){
  const o=gOrigin();
  return "X"+gNum(x-o.x)+"Y"+gNum(o.y-y);   // le Gerber a l'axe Y vers le haut
}
function apSet(){
  return {defs:[],macros:[],map:new Map(),next:10,
    get(def,macro){
      if(this.map.has(def))return this.map.get(def);
      if(macro&&this.macros.indexOf(macro)<0)this.macros.push(macro);
      const n=this.next++;
      this.map.set(def,n);
      this.defs.push("%ADD"+n+def+"*%");
      return n;
    }};
}
const AM_RECT="%AMRRECT*\n21,1,$1,$2,0,0,$3*%";
/* Oblong tourné d'un angle quelconque : un rectangle et deux disques à ses
   bouts. Les décalages des disques sont calculés ici et passés en paramètres —
   une macro Gerber ne sait pas prendre un cosinus. */
const AM_OBR="%AMOBR*\n21,1,$1-$2,$2,0,0,$5*\n1,1,$2,$3,$4*\n1,1,$2,-$3,-$4*%";
/* Rectangle à coins arrondis tourné : deux rectangles en croix et un disque
   à chaque coin, centres des disques calculés ici (tournés de $10). */
const AM_RRND="%AMRRND*\n21,1,$1,$2,0,0,$10*\n21,1,$3,$4,0,0,$10*\n"+
  "1,1,$5,$6,$7*\n1,1,$5,-$6,-$7*\n1,1,$5,$8,$9*\n1,1,$5,-$8,-$9*%";
function apForPad(A,q,grow){
  const g=grow||0;
  if(q.shape==="circ")return A.get("C,"+fmt(Math.max(0.01,Math.max(q.w,q.h)+2*g),4));
  let w=Math.max(0.01,q.w+2*g), h=Math.max(0.01,q.h+2*g);
  /* au millième de degré, comme la pastille elle-même : un composant posé à
     12,5° ne doit pas sortir à 13° chez le fabricant. q.rot tourne en sens
     horaire à l'écran (y vers le bas), la macro en trigonométrique (y vers le
     haut) : le signe s'inverse, comme pour l'IPC-2581. */
  let deg=padRot(-(q.rot||0)*180/Math.PI);
  if(deg>=360)deg=0;
  if(q.shape==="oval"){
    /* le grand axe passe en x, quitte à tourner d'un quart de tour : c'est la
       convention de l'ouverture O, et celle de la macro */
    if(h>w){const t=w;w=h;h=t;deg=(deg+90)%360;}
    if(deg===0||deg===180)return A.get("O,"+fmt(w,4)+"X"+fmt(h,4));
    if(deg===90||deg===270)return A.get("O,"+fmt(h,4)+"X"+fmt(w,4));
    const a=deg*Math.PI/180, d=(w-h)/2;
    return A.get("OBR,"+fmt(w,4)+"X"+fmt(h,4)+"X"+fmt(d*Math.cos(a),4)+
                 "X"+fmt(d*Math.sin(a),4)+"X"+deg,AM_OBR);
  }
  /* « rect » est le rectangle adouci de l'écran, des plans et de l'IPC-2581
     (rayon padRadius) ; seul « sharp » a des coins vifs. Le Gerber les
     sortait tous deux à coins vifs : deux cuivres différents dans un dossier. */
  const r=q.shape==="rect"?Math.min(padRadius("rect",w,h),w/2,h/2):0;
  if(r>1e-4){
    const a=deg*Math.PI/180, ca=Math.cos(a), sa=Math.sin(a);
    const dx=w/2-r, dy=h/2-r;
    const n=v=>fmt(Math.abs(v)<5e-5?0:v,4);
    return A.get("RRND,"+[w,h-2*r,w-2*r,h,2*r,
      dx*ca-dy*sa,dx*sa+dy*ca,dx*ca+dy*sa,dx*sa-dy*ca].map(n).join("X")+"X"+deg,AM_RRND);
  }
  if(deg===0||deg===180)return A.get("R,"+fmt(w,4)+"X"+fmt(h,4));
  if(deg===90||deg===270)return A.get("R,"+fmt(h,4)+"X"+fmt(w,4));
  return A.get("RRECT,"+fmt(w,4)+"X"+fmt(h,4)+"X"+deg,AM_RECT);
}
/* `pol` : "Negative" pour le masque, qui dessine les OUVERTURES (l'absence
   de vernis), comme le veut la spécification X2 ; une FAO qui lit l'attribut
   inverserait sinon le masque. */
function gHeader(fn,pol){
  return ["G04 Editeur PCB - "+fn+"*",
          "%FSLAX46Y46*%","%MOMM*%",
          "%TF.GenerationSoftware,Editeur PCB,HTML,1.2*%",
          "%TF.CreationDate,"+new Date().toISOString()+"*%",
          "%TF.FileFunction,"+fn+"*%",
          "%TF.FilePolarity,"+(pol||"Positive")+"*%",
          "%LPD*%","G01*"];
}
function gAssemble(head,A,body){
  return head.concat(A.macros,A.defs,body,["M02*"]).join("\n")+"\n";
}
function gSeg(body,A,x1,y1,x2,y2,w){
  body.push("D"+A.get("C,"+fmt(Math.max(0.01,w),4))+"*");
  body.push(gXY(x1,y1)+"D02*");
  body.push(gXY(x2,y2)+"D01*");
}
/* Perçage dans le cuivre, élargi de `grow` : un éclair rond comme avant, ou
   le trait de l'axe de la fente à la largeur voulue */
function gPercage(body,A,o,grow){
  const ax=axePercage(o);
  if(ax.x1===ax.x2&&ax.y1===ax.y2)gFlash(body,A,A.get("C,"+fmt(ax.d+2*grow,4)),o.x,o.y);
  else gTrk(body,A,ax,ax.d+2*grow);
}
/* Une piste, droite ou circulaire. L'arc sort en arc — le Gerber sait le dire
   depuis toujours (G02/G03, mode multi-quadrant G75) — et non en escalier de
   cordes : le fabricant lit un cercle rond là où une découpe lui aurait donné
   un polygone, et le fichier tient en trois lignes au lieu de cent.
   Le sens s'inverse au passage : l'axe Y du Gerber monte, celui du document
   descend, si bien qu'un arc horaire à l'écran est antihoraire dans le
   fichier. Les décalages I/J vont du départ au centre, signés — c'est ce que
   le mode multi-quadrant attend, et il faut le déclarer, la norme ne fixant
   pas le mode d'arc au démarrage. On revient en G01 derrière : tout ce qui
   suit est de nouveau du trait droit. */
function gTrk(body,A,t,w){
  const arc=arcOf(t);
  if(!arc){gSeg(body,A,t.x1,t.y1,t.x2,t.y2,w);return;}
  body.push("D"+A.get("C,"+fmt(Math.max(0.01,w),4))+"*");
  body.push(gXY(t.x1,t.y1)+"D02*");
  body.push("G75*");
  body.push((t.ca>0?"G02":"G03")+gXY(t.x2,t.y2)+
            "I"+gNum(arc.cx-t.x1)+"J"+gNum(t.y1-arc.cy)+"D01*");
  body.push("G01*");
}
function gFlash(body,A,ap,x,y){
  body.push("D"+ap+"*");
  body.push(gXY(x,y)+"D03*");
}
function gRegion(body,pts){
  if(pts.length<3)return;
  body.push("G36*");
  body.push(gXY(pts[0].x,pts[0].y)+"D02*");
  for(let i=1;i<pts.length;i++)body.push(gXY(pts[i].x,pts[i].y)+"D01*");
  body.push(gXY(pts[0].x,pts[0].y)+"D01*");
  body.push("G37*");
}
/* Une zone ou une découpe de cuivre, arcs gardés. Le modèle n'en range que
   les sommets : une zone ronde y est une suite de cordes égales, que l'on
   reconnaît comme au contour de carte (`ctrSegments`, `edgeSegs`) et à la
   même finesse (`gArcsFins`) — le cuivre écrit reste celui que le DRC a
   mesuré. Dans une région, le tracé doit être continu : le sens d'un arc se
   lit au point d'où l'on arrive, comme à l'IPC-2581 (`contourArcs`), et le
   dernier pas retombe exactement sur le départ, la région restant fermée. */
function gRegionArcs(body,pts){
  const Q=pts.map(p=>({x:p.x,y:-p.y})), segs=pts.length>=3?ctrSegments(Q):[];
  if(!segs.some(s=>s.t==="a")||!gArcsFins(Q,segs)){gRegion(body,pts);return;}
  const pt=(s,a)=>({x:s.c.x+s.r*Math.cos(a*Math.PI/180),y:s.c.y+s.r*Math.sin(a*Math.PI/180)});
  const i0=Math.max(0,segs.findIndex(s=>s.t==="l"));
  const L=segs.slice(i0).concat(segs.slice(0,i0));
  const dep=contourDepart(L,pt);
  let cur=dep;
  body.push("G36*");
  body.push(gXY(dep.x,-dep.y)+"D02*");
  body.push("G75*");
  L.forEach((s,k)=>{
    if(s.t==="l"){cur=s.b;body.push("G01"+gXY(cur.x,-cur.y)+"D01*");return;}   // G02/G03 sont modaux : sans G01, la droite après un arc serait un arc sans I/J
    const p1=pt(s,s.a1), p2=pt(s,s.a2);
    const cw=Math.hypot(p2.x-cur.x,p2.y-cur.y)<Math.hypot(p1.x-cur.x,p1.y-cur.y);
    const to=k===L.length-1?dep:(cw?p1:p2);
    body.push((cw?"G02":"G03")+gXY(to.x,-to.y)+"I"+gNum(s.c.x-cur.x)+"J"+gNum(s.c.y-cur.y)+"D01*");
    cur=to;
  });
  body.push("G01*");
  body.push("G37*");
}
function gPad(body,A,q,grow){
  if(q.shape==="poly"||q.shape==="chamfer"){
    gRegion(body,padWorldPts(q,grow));
  }else{
    gFlash(body,A,apForPad(A,q,grow),q.x,q.y);
  }
}
/* Extérieur du contour de carte, en une seule région : le rectangle englobant
   parcouru dans un sens, le contour dans l'autre, reliés par une entaille —
   c'est la construction admise pour une région à trou. Puis une bande au trait
   le long du bord retire la marge. */
function gOutside(body,A,x1,y1,x2,y2){
  const P=boardPoly(), m=S.rule.edge;
  // l'entaille relie les sommets les plus proches : partie du coin out[0], elle traversait la carte
  gRegion(body,contourTroue([{x:x1,y:y1},{x:x2,y:y1},{x:x2,y:y2},{x:x1,y:y2}],[P]));
  if(m>0)
    for(let i=0,j=P.length-1;i<P.length;j=i++)
      gSeg(body,A,P[j].x,P[j].y,P[i].x,P[i].y,2*m);
  /* les découpes intérieures : effacées, marge comprise */
  for(const D of boardCutouts()){
    gRegion(body,D);
    if(m>0)
      for(let i=0,j=D.length-1;i<D.length;j=i++)
        gSeg(body,A,D[j].x,D[j].y,D[i].x,D[i].y,2*m);
  }
}
/* La zone d'un autre net qu'un objet touche sans la recouvrir par son
   milieu : un bord de la zone à moins de `marge(z)` de l'objet (`ecart`
   mesure l'objet contre une arête). Tester le seul milieu laissait en plein
   cuivre une piste qui entre dans un plan partiel : court-circuit gravé. */
/* La zone qu'un trou NPTH dégage sur la couche i : celle sous son centre,
   sinon sous un bout de sa fente, sinon la plus proche à moins de son
   écartement — un trou n'a pas de net, toute zone compte, celle sans net
   aussi. L'écran (zoneCanvas) et le Gerber jugent ainsi pareil. Rend le net
   de la zone, ou null. */
const TOUS_LES_NETS={};      // zoneEtrangereProche : n'exclure aucune zone
function zoneDuTrou(i,h,zs){
  const ax=axePercage(h), zn=(x,y)=>{const z=zoneAt(i,x,y);return z?(z.net||""):null;};
  let z=zn(h.x,h.y);
  if(z===null)z=zn(ax.x1,ax.y1);
  if(z===null)z=zn(ax.x2,ax.y2);
  if(z===null){
    // seules les zones dont la boîte passe près du trou peuvent l'atteindre
    const m=ax.d/2+5, X1=Math.min(ax.x1,ax.x2)-m, X2=Math.max(ax.x1,ax.x2)+m,
          Y1=Math.min(ax.y1,ax.y2)-m, Y2=Math.max(ax.y1,ax.y2)+m;
    zs=zs.filter(o=>{const b=zoneCalc(o).bb;return !(b.x2<X1||b.x1>X2||b.y2<Y1||b.y1>Y2);});
  }
  if(z===null)z=zoneEtrangereProche(zs,TOUS_LES_NETS,(a,b)=>segSegDist(ax,{x1:a.x,y1:a.y,x2:b.x,y2:b.y}),q=>h.d/2+classOf(q.net).clr);
  return z;
}
function zoneEtrangereProche(zs,net,ecart,marge){
  const z=zoneEtrangereProcheZ(zs,net,ecart,marge);
  return z?z.net:null;
}
/* La zone elle-même : son isolement propre (z.isol) compte au dégagement, pas
   seulement celui de la classe de son net. */
function zoneEtrangereProcheZ(zs,net,ecart,marge){
  for(const z of zs){
    if(net!==TOUS_LES_NETS&&(z.net||"")===(net||""))continue;   // un trou : aucun net à exclure
    const P=z.pts, lim=marge(z);
    for(let k=0,j=P.length-1;k<P.length;j=k++)
      if(ecart(P[j],P[k])<lim)return z;
  }
  return null;
}
/* La zone qui demande le plus grand isolement : `zo` (sous l'objet, d'un autre
   net) et toutes les zones d'un autre net dont un bord passe à moins de
   demi + clr(z). Prendre la première trouvée laissait 0,2 mm de cuivre HT
   contre une piste dont le milieu tombait dans le GND voisin. */
function zoneEtrangerePire(zs,net,zo,ecart,demi,clr){
  let pire=zo, c=zo?clr(zo):-1;
  for(const z of zs){
    if(z===zo||(z.net||"")===(net||""))continue;
    const v=clr(z);
    if(v<=c)continue;
    const P=z.pts, lim=demi+v;
    for(let k=0,j=P.length-1;k<P.length;j=k++)
      if(ecart(P[j],P[k])<lim){pire=z;c=v;break;}
  }
  return pire;
}
/* Le cuivre d'une couche reprend l'ordre exact du rendu : la zone, puis les
   dégagements en polarité négative, puis le cuivre par-dessus. */
function gerberCopper(i){
  const A=apSet(), body=[];
  const zs=S.zones.filter(z=>z.l===i&&z.pts.length>=3);
  const b=S.board, m=S.rule.edge;
  if(zs.length){
    /* de la priorité la plus basse à la plus haute (tri stable : sans priorité,
       l'ordre du document) ; les trous d'une zone recoupée s'effacent avant que
       la zone plus prioritaire ne s'y peigne.
       shortcut: ces trous effacent aussi une zone moins prioritaire du net de
       la zone qui recoupe (anneau d'isolement), cas rare ; sinon, aplatir les trous en coupures */
    for(const z of zs.slice().sort((a,b)=>zonePrio(a)-zonePrio(b))){
      const il=zoneDecoupee(z);
      if(!il){gRegionArcs(body,z.pts);continue;}
      for(const o of il)gRegionArcs(body,o.o);
      if(il.some(o=>o.t.length)){
        body.push("%LPC*%");
        for(const o of il)for(const t of o.t)gRegion(body,t);
        body.push("%LPD*%");
      }
    }
    /* hors carte : on rogne comme à l'écran, contour libre compris */
    body.push("%LPC*%");
    let zx1=1e9,zy1=1e9,zx2=-1e9,zy2=-1e9;
    for(const z of zs){
      const q=polyBBox(z.pts);
      zx1=Math.min(zx1,q.x1);zy1=Math.min(zy1,q.y1);
      zx2=Math.max(zx2,q.x2);zy2=Math.max(zy2,q.y2);
    }
    // la carte entière dans le rectangle : s'il la coupait, le contour d'effacement se recroiserait
    {const bb=polyBBox(boardPoly());zx1=Math.min(zx1,bb.x1);zy1=Math.min(zy1,bb.y1);zx2=Math.max(zx2,bb.x2);zy2=Math.max(zy2,bb.y2);}
    zx1-=1;zy1-=1;zx2+=1;zy2+=1;
    gOutside(body,A,zx1,zy1,zx2,zy2);
    for(const ct of cutsCuivre(true)){      // découpes du document et cuivre mort
      if(ct.l===i&&ct.pts.length>=3)gRegionArcs(body,ct.pts);
    }
    for(const P of zoneLanieres(i))gRegion(body,P);   // cuivre plus étroit que cuMin entre deux dégagements
    for(const z of zs)for(const P of zoneHachures(z,i))gRegion(body,P);   // mailles des zones hachurées (47-zones.js)
    /* les trous du cuivre d'une zone importée, tels que le fabricant les a */
    for(const z of zs)
      if(zoneFichier(z)&&Array.isArray(z.trous))
        for(const t of z.trous)if(t&&t.length>=3)gRegion(body,t);
    const seg=(a,b)=>({x1:a.x,y1:a.y,x2:b.x,y2:b.y});
    for(const t of S.tracks){
      if(t.l!==i)continue;
      const m=trkMid(t);
      /* la zone sous le milieu, et si elle est du même net (ou absente) celle d'un autre net
         où la piste déborde (plan divisé) : la marge compte l'isolement propre de la zone */
      let zo=zoneAt(i,m.x,m.y);
      const zt=zo&&zo.net===t.net&&t.net?null:zo;
      zo=zoneEtrangerePire(zs,t.net,zt,(a,b)=>segSegDist(t,seg(a,b)),t.w/2,q=>clrZone(q,t.net,"cu","trk"))||zo;
      // même net : rien à dégager ; sans net des deux côtés, si (l'écran et les lanières l'isolent)
      if(!zo||(zo.net===t.net&&t.net))continue;
      gTrk(body,A,t,t.w+2*clrZone(zo,t.net,"cu","trk"));
    }
    for(const v of S.vias){
      if(i<v.a||i>v.b)continue;
      let zo=zoneAt(i,v.x,v.y);
      const zv=zo&&zo.net===v.net&&v.net?null:zo;
      zo=zoneEtrangerePire(zs,v.net,zv,(a,b)=>segDist(v.x,v.y,a.x,a.y,b.x,b.y),v.d/2,q=>clrZone(q,v.net,"cu","via"))||zo;
      if(!zo)continue;
      if(zo.net===v.net&&v.net)gFlash(body,A,A.get("C,"+fmt(v.drill,4)),v.x,v.y);
      else gFlash(body,A,A.get("C,"+fmt(v.d+2*clrZone(zo,v.net,"cu","via"),4)),v.x,v.y);
    }
    /* trou NPTH (carte ou empreinte) : la zone s'en écarte de l'écartement de
       sa classe — le foret ne doit pas mordre le cuivre ni le laisser à vif */
    for(const h of trousMonde()){
      const z=zoneDuTrou(i,h,zs);
      if(z===null)continue;
      gPercage(body,A,h,classOf(z).clr);
    }
    const thermals=[];
    for(const fp of S.fps)
      for(const q of padsWorld(fp)){
        if(!padLayers(fp,q).includes(i))continue;
        let zo=zoneAt(i,q.x,q.y);
        if(!zo||zo.net!==q.net||!q.net)zo=zoneEtrangerePire(zs,q.net,zo,(a,b)=>segPadDist(Object.assign(seg(a,b),{w:0}),q),0,
          o=>clrZone(o,q.net,"cu",q.drill>0?"th":"smd",q));
        if(!zo)continue;
        const z=zo.net;
        const same=(z===q.net&&q.net);
        if(same&&zoneFichier(zoneAt(i,q.x,q.y)))continue;   // raccordée par le fichier
        if(same&&padLiaison(q,i)==="directe")continue;       // la zone la recouvre, sans bras
        const qc=padSurCouche(q,i);
        if(!qc){                       // pas de cuivre ici : le trou seul se dégage
          if(q.drill>0)gPercage(body,A,q,clrZone(zo,q.net,"cu","th",q));
          continue;
        }
        gPad(body,A,qc,same?ecartThermique(q,i):
          clrZone(zo,q.net,"cu",q.drill>0?"th":"smd",q));
        if(same)thermals.push(q);
        else if(q.drill>0)
          gPercage(body,A,q,clrZone(zo,q.net,"cu","th",q));
      }
    body.push("%LPD*%");
    /* région pleine : son cuivre exact, par-dessus les dégagements (47-zones.js).
       Les trous qu'y creuse une zone plus prioritaire entrent dans le même
       contour par des coupures (cut-in) : un %LPC% effacerait aussi le cuivre
       de cette zone-là, déjà peint. */
    // les larmes aussi : peintes avec les zones, le dégagement d'un plan voisin les effaçait
    for(const z of zs)if(z.plein||z.larme){const il=z.plein?zoneDecoupee(z):null;
      if(!il)gRegionArcs(body,z.pts);
      else for(const o of il){if(o.t.length)gRegion(body,contourTroue(o.o,o.t));else gRegionArcs(body,o.o);}}
    /* une région pleine repeinte déborde du contour et des découpes : on la rogne
       comme à l'écran ; un trou NPTH dessous (la vis touchait le cuivre) se redégage */
    if(zs.some(z=>z.plein)){
      body.push("%LPC*%");
      gOutside(body,A,zx1,zy1,zx2,zy2);
      for(const h of trousMonde()){const z=zoneDuTrou(i,h,zs);if(z!==null)gPercage(body,A,h,classOf(z).clr);}
      body.push("%LPD*%");
    }
    for(const q of thermals){          // liaisons thermiques : les bras qui ne touchent aucun autre net (padBras)
      for(const b of padBras(q,i).ok)gSeg(body,A,b.ax.x1,b.ax.y1,b.ax.x2,b.ax.y2,b.tw);
      if(q.drill>0){
        body.push("%LPC*%");
        gPercage(body,A,q,0);
        body.push("%LPD*%");
      }
    }
  }
  for(const t of S.tracks)
    if(t.l===i)gTrk(body,A,t,t.w);
  for(const v of S.vias)
    if(i>=v.a&&i<=v.b)gFlash(body,A,A.get("C,"+fmt(v.d,4)),v.x,v.y);
  for(const fp of S.fps)
    for(const q of padsWorld(fp))
      if(padLayers(fp,q).includes(i)){
        const qc=padSurCouche(q,i);
        if(qc)gPad(body,A,qc,0);
      }
  const fn="Copper,L"+(i+1)+","+(i===0?"Top":(i===S.cu-1?"Bot":"Inr"));
  if(S.cuL[i]&&S.cuL[i].negatif&&rolePlane(layerRole(i)))   // plan négatif (50-couches.js)
    return gAssemble(gHeader(fn,"Negative"),A,gerberNegatif(body));
  return gAssemble(gHeader(fn),A,body);
}
function gerberMask(side){
  const A=apSet(), body=[];
  for(const o of maskOpenings(side))gPad(body,A,o.q,o.grow);
  return gAssemble(gHeader("Soldermask,"+(side?"Bot":"Top"),"Negative"),A,body);
}
function gerberPaste(side){
  const A=apSet(), body=[];
  for(const o of pasteOpenings(side))gPad(body,A,o.q,o.grow);
  return gAssemble(gHeader("Paste,"+(side?"Bot":"Top")),A,body);
}
/* La sérigraphie d'une face, en traits du monde : le Gerber la trace, l'animation
   3D (41-animation-3d.js) la dessine. Chaque trait, dans l'ordre du fichier :
   {k:"seg",x1,y1,x2,y2,w}, {k:"pt",x,y,d} (repère de broche 1), {k:"poly",pts,trous}. */
/* Le contour d'office d'un boîtier est le corps réel : sur une puce, un QFN,
   un module, il passe sur les pastilles, et l'encre posée sur le cuivre nu
   gêne la brasure (le fabricant l'efface, ou pas). Chaque côté est donc coupé
   là où il approche une ouverture du vernis à moins d'un demi-trait + la
   garde — comme le rognage de KiCad ou d'Altium. L'écran trace les mêmes
   morceaux que le Gerber. */
const SILK_GARDE=0.05;
function silkRogne(x1,y1,x2,y2,w,ouv){
  const L=Math.hypot(x2-x1,y2-y1);
  const at=t=>({x:x1+(x2-x1)*t,y:y1+(y2-y1)*t});
  const cuts=[];
  for(const {q,grow} of ouv){
    const clr=(grow||0)+w/2+SILK_GARDE, R=Math.hypot(q.w,q.h)/2+clr;
    if(Math.min(x1,x2)>q.x+R||Math.max(x1,x2)<q.x-R||Math.min(y1,y2)>q.y+R||Math.max(y1,y2)<q.y-R)continue;
    /* shortcut: la distance à une pastille convexe est convexe le long du trait
       (un minimum, deux racines) ; une pastille polygone creuse peut être mal
       rognée — passer à un échantillonnage si la LIB en a */
    const f=t=>{const p=at(t);return padDist(p.x,p.y,q)-clr;};
    let a=0,b=1;
    for(let i=0;i<60;i++){const m1=a+(b-a)/3,m2=b-(b-a)/3;if(f(m1)<f(m2))b=m2;else a=m1;}
    const tm=(a+b)/2;
    if(f(tm)>=0)continue;
    // la borne gardée est toujours celle du dehors : le trait restant ne touche pas l'ouverture
    const racine=(dedans,dehors)=>{for(let i=0;i<50;i++){const m=(dedans+dehors)/2;if(f(m)<0)dedans=m;else dehors=m;}return dehors;};
    cuts.push([f(0)<0?0:racine(tm,0),f(1)<0?1:racine(tm,1)]);
  }
  if(!cuts.length)return [[x1,y1,x2,y2]];
  cuts.sort((u,v)=>u[0]-v[0]);
  const out=[];let t=0;
  for(const [c0,c1] of cuts){if(c0>t)out.push([t,c0]);t=Math.max(t,c1);}
  if(t<1)out.push([t,1]);
  return out.filter(([u,v])=>(v-u)*L>1e-3).map(([u,v])=>{const p=at(u),r=at(v);return [p.x,p.y,r.x,r.y];});
}
/* Les morceaux imprimés du contour d'office de `fp`, ouvertures `ouv` = maskOpenings(face). */
function silkContour(fp,ouv,w){
  const T=fpXform(fp), bb=bodyOf(fp);
  const c=[T(bb.x1,bb.y1),T(bb.x2,bb.y1),T(bb.x2,bb.y2),T(bb.x1,bb.y2)];
  const xs=c.map(p=>p.x), ys=c.map(p=>p.y);
  const x1=Math.min(...xs), x2=Math.max(...xs), y1=Math.min(...ys), y2=Math.max(...ys);
  const proches=ouv.filter(({q,grow})=>{const R=Math.hypot(q.w,q.h)/2+(grow||0)+w;
    return q.x+R>=x1&&q.x-R<=x2&&q.y+R>=y1&&q.y-R<=y2;});
  const out=[];
  for(let k=0;k<4;k++){const a=c[k],z=c[(k+1)%4];out.push(...silkRogne(a.x,a.y,z.x,z.y,w,proches));}
  return out;
}
function silkTraits(side){
  const out=[], lw=0.15, ouv=maskOpenings(side);
  const seg=(x1,y1,x2,y2,w)=>out.push({k:"seg",x1,y1,x2,y2,w});
  for(const fp of S.fps){
    if(!!fp.side!==!!side)continue;
    if(fp.silk===false)continue;          // sérigraphie importée : dans ses dessins (fp.dessins)
    const T=fpXform(fp);
    for(const s of silkContour(fp,ouv,lw))seg(s[0],s[1],s[2],s[3],lw);
    /* point de repère de la broche 1, là où l'écran le montre — un composant
       symétrique n'en a pas, et celui qu'on a retiré ne revient pas ici */
    const mk=fpMark(fp);
    if(mk){
      const w=T(mk.x,mk.y);
      out.push({k:"pt",x:w.x,y:w.y,d:mk.d});
    }
    const tr=fpTextPos(fp).ref;
    // sur la face inférieure, le texte doit être en miroir dans le fichier
    // pour se lire à l'endroit une fois la carte retournée
    if(tr.imprime)for(const poly of textStrokes(fp.ref,tr.x,tr.y,tr.size,!!side,tr.rot))
      for(let k=0;k+1<poly.length;k++)
        seg(poly[k].x,poly[k].y,poly[k+1].x,poly[k+1].y,tr.w);
  }
  if(S.drawings){
    const targetLayer = side ? "silkB" : "silkT";
    for(const d of dessinsMonde()){
      if(d.layer !== targetLayer) continue;
      const w = d.width || lw;
      if(d.shape === "poly"){
        /* aplat : la région pleine, puis ses trous effacés */
        out.push({k:"poly",pts:d.pts,trous:d.trous||[]});
        continue;
      }
      for(const P of drwTraits(d))
        for(let k=0;k+1<P.length;k++)seg(P[k].x, P[k].y, P[k+1].x, P[k+1].y, w);
    }
  }
  return out;
}
function gerberSilk(side){
  const A=apSet(), body=[];
  for(const t of silkTraits(side)){
    if(t.k==="seg")gSeg(body,A,t.x1,t.y1,t.x2,t.y2,t.w);
    else if(t.k==="pt")gFlash(body,A,A.get("C,"+fmt(t.d,4)),t.x,t.y);
    else{
      /* une seule région à coupures (cut-in) : un %LPC% effaçait aussi la sérigraphie
         déjà écrite dessous (repères, contours, dessins précédents) */
      gRegion(body,t.trous.length?contourTroue(t.pts,t.trous):t.pts);
    }
  }
  return gAssemble(gHeader("Legend,"+(side?"Bot":"Top")),A,body);
}
/* ==========================================================================
   Contour de carte — profil de découpe et keepout
   --------------------------------------------------------------------------
   Deux fichiers pour deux choses que l'on confond souvent :

     .GM1  Mechanical Layer 1 — le PROFIL DE DÉCOUPE. C'est lui qui dit où la
           fraise passe. Il porte l'attribut X2 « Profile,NP » (Not Plated),
           et il doit être unique dans le dossier : deux fichiers annonçant
           le profil, et le fabricant demande lequel croire.

     .GKO  Keep-Out Layer — l'interdiction de cuivre. Même géométrie ici,
           mais ce n'est PAS le même propos : un keepout ne se découpe pas.

   Historiquement l'éditeur n'écrivait que le .GKO, avec l'attribut de profil
   dedans. Le contour était donc juste, mais son extension annonçait un
   keepout : les chaînes CAM issues d'Altium lisent l'extension d'abord, et
   affichaient « Keepout Layer Gerber Data » — d'où un dossier refusé au
   contrôle d'entrée pour contour mécanique manquant. Les deux sont maintenant
   écrits séparément, chacun avec l'attribut qui le décrit.
   ========================================================================== */
/* Un arc n'est écrit que si ses cordes en sont déjà très proches : la flèche
   de chacune sous 10 µm. Un polygone grossier (dodécagone de 5 mm : 0,17 mm)
   reste en cordes, celles que le DRC et le remplissage des zones mesurent ;
   sinon la fraise couperait plus près du cuivre que la marge de bord. */
/* Le départ d'un contour rangé en droites et arcs (`ctrSegments`) : le bout
   de L[0] partagé avec le dernier élément. Le sens d'un arc se lit au point
   d'où l'on arrive ; un arc concave tourne à rebours du contour, et partir
   de son autre bout fait arriver hors de l'arc suivant. */
function contourDepart(L,pt){
  if(L[0].t==="l")return L[0].a;
  const bouts=s=>s.t==="l"?[s.a,s.b]:[pt(s,s.a1),pt(s,s.a2)], Z=bouts(L[L.length-1]);
  const d=p=>Math.min(...Z.map(z=>Math.hypot(z.x-p.x,z.y-p.y))), [e1,e2]=bouts(L[0]);
  return d(e1)<=d(e2)?e1:e2;
}
function gArcsFins(Q,segs){
  for(const s of segs){
    if(s.t!=="a")continue;
    const tour=((s.a2-s.a1)%360+360)%360||360, tol=0.005+s.r*2e-4;
    const sur=p=>Math.abs(Math.hypot(p.x-s.c.x,p.y-s.c.y)-s.r)<=tol;
    for(let k=0;k<Q.length;k++){
      const a=Q[k], b=Q[(k+1)%Q.length];
      if(!sur(a)||!sur(b))continue;
      const m=Math.atan2((a.y+b.y)/2-s.c.y,(a.x+b.x)/2-s.c.x)*180/Math.PI;
      if(((m-s.a1)%360+360)%360>tour)continue;           // corde d'un autre arc du même cercle
      const L=Math.hypot(b.x-a.x,b.y-a.y);
      if(s.r-Math.sqrt(Math.max(0,s.r*s.r-L*L/4))>0.01)return false;
    }
  }
  return true;
}
function edgeSegs(body,A){
  /* le contour, puis chaque découpe intérieure : le fraisage les suit tous.
     Les suites de cordes égales (coin arrondi, carte ronde) sortent en arcs,
     reconnus comme au STEP et à l'IPC-2581 (ctrSegments, Y vers le haut) :
     G03 antihoraire de a1 à a2, I/J du départ au centre, en multi-quadrant. */
  for(const c of [boardPoly()].concat(boardCutouts())){
    const Q=c.map(p=>({x:p.x,y:-p.y})), segs=ctrSegments(Q);
    if(!gArcsFins(Q,segs)){
      for(let k=0;k<c.length;k++)gSeg(body,A,c[k].x,c[k].y,c[(k+1)%c.length].x,c[(k+1)%c.length].y,0.1);
      continue;
    }
    for(const s of segs){
      if(s.t==="l"){gSeg(body,A,s.a.x,-s.a.y,s.b.x,-s.b.y,0.1);continue;}
      const rad=a=>a*Math.PI/180, pt=a=>({x:s.c.x+s.r*Math.cos(rad(a)),y:-(s.c.y+s.r*Math.sin(rad(a)))});
      const p1=pt(s.a1), p2=pt(s.a2);
      body.push("D"+A.get("C,"+fmt(0.1,4))+"*");
      body.push(gXY(p1.x,p1.y)+"D02*");
      body.push("G75*");
      body.push("G03"+gXY(p2.x,p2.y)+"I"+gNum(-s.r*Math.cos(rad(s.a1)))+"J"+gNum(-s.r*Math.sin(rad(s.a1)))+"D01*");
      body.push("G01*");
    }
  }
}
/* Le profil de découpe. « NP » : le bord n'est pas métallisé — un contour
   plaqué existe (bords dorés, connecteur de carte) mais se commande à part. */
function gerberOutline(){
  const A=apSet(), body=[];
  edgeSegs(body,A);
  return gAssemble(gHeader("Profile,NP"),A,body);
}
/* Le keepout. « Other » est la fonction X2 des couches qui ne relèvent
   d'aucune catégorie normalisée ; le nom qui suit la qualifie. */
function gerberEdge(){
  const A=apSet(), body=[];
  edgeSegs(body,A);
  return gAssemble(gHeader("Other,Keepout"),A,body);
}

/* ==========================================================================
   Netlist IPC-D-356
   --------------------------------------------------------------------------
   Ce que le fabricant met sur son testeur : la liste des points de contact,
   chacun avec le net auquel il appartient. Le testeur pique deux points d'un
   même net et vérifie qu'ils se touchent ; il pique deux points de nets
   différents et vérifie qu'ils ne se touchent pas. Sans ce fichier, il ne
   sait pas ce qu'il doit trouver, et la gravure part sans test electrique
   — un court-circuit sous une puce ne se voit pas à l'oeil.

   Le format est à colonnes fixes, hérité de la carte perforée : chaque champ
   occupe une position imposée, et un champ décalé d'un caractère fait un
   fichier illisible. D'où pad() partout plutôt qu'une concaténation libre.

   Enregistrement 317 (trou métallisé) ou 327 (pastille CMS), colonnes de
   l'IPC-D-356A (celles du rédacteur de KiCad) :
     col 1-3    "317" ou "327"
     col 4-17   nom du net, 14 caractères
     col 18-20  "   "
     col 21-26  repère du composant, 6 caractères
     col 27     "-" s'il y a une broche
     col 28-31  numéro de broche, 4 caractères
     col 32     blanc (pas de point milieu)
     col 33-38  trou : "D" + diamètre sur 4 chiffres + "P"/"U", blanc sinon
     col 39-41  accès aux couches (Ann) : A00 = toutes, A01 = dessus,
                Ann = numéro de la couche du dessous
     col 42-49  X                    (X±nnnnnn), en 0,0001 pouce
     col 50-57  Y                    (Y±nnnnnn)
   Les unités du format sont impériales : tout ce qui sort d'ici est converti
   depuis le millimètre, et l'origine est celle des Gerber pour que les deux
   se superposent chez le fabricant.
   ========================================================================== */
const IPC_MM=1/0.00254;                // mm vers 0,0001 pouce (393,7 par mm)
function ipcNum(mm,digits){
  const v=Math.round(Math.abs(mm)*IPC_MM);
  return String(v).padStart(digits,"0").slice(-digits);
}
/* Coordonnée signée : le signe occupe sa propre colonne, le format ne connaît
   pas le moins collé au chiffre. */
function ipcCoord(mm){
  return (mm<0?"-":"+")+ipcNum(mm,6);
}
/* Les noms de net du format tiennent en 14 caractères, sans accent ni espace :
   un testeur qui lit « ALIM 5V » y voit deux champs. */
function ipcName(net){
  return noAcc(String(net||"")).toUpperCase()
    .replace(/[^A-Z0-9_+\-.$]/g,"_").slice(0,14);
}
/* Le champ d'accès dit sur quelles couches le point est piquable : A00 pour un
   trou traversant, A01 pour la face composants, Ann (nn = S.cu) pour la face
   soudure, Ann d'une couche interne pour un via enterré.
   C'est ce qui permet au testeur de choisir ses aiguilles. */
function ipcAccess(layers){
  if(layers.length>=S.cu&&S.cu>1)return "A00";
  if(layers.indexOf(0)>=0)return "A01";
  if(!layers.length||layers.indexOf(S.cu-1)>=0)return "A"+String(S.cu).padStart(2,"0");
  // enterré : aucune face piquable ; la couche touchée la plus haute, la plus proche du dessus (A01)
  return "A"+String(Math.min(...layers)+1).padStart(2,"0");
}
/* Un enregistrement 317, champs à leur colonne. `pin` vide pour un via : le
   format admet un point de test qui n'appartient à aucun composant. */
function ipc317(net,ref,pin,drill,plated,layers,x,y){
  const o=gOrigin();
  const aPin=pin!==""&&pin!=null;
  let s=drill>0?"317":"327";
  s+=ipcName(net).padEnd(14," ");
  s+="   ";
  s+=(ref?noAcc(String(ref)).toUpperCase().slice(0,6):"").padEnd(6," ");
  s+=aPin?"-":" ";
  s+=(aPin?String(pin).slice(0,4):"").padEnd(4," ");
  s+=" ";
  s+=drill>0?"D"+ipcNum(drill,4)+(plated?"P":"U"):"      ";
  s+=ipcAccess(layers);
  s+="X"+ipcCoord(x-o.x);
  s+="Y"+ipcCoord(o.y-y);       // le Y du format monte, celui du document descend
  return s;
}
/* Le fichier complet. Les points sont groupés par net, et les nets triés comme
   dans le tableau des nets : un fabricant qui l'ouvre y retrouve l'ordre de
   l'éditeur, et un diff entre deux révisions reste lisible. */
function ipcNetlist(){
  const L=["C  IPC-D-356 - Editeur PCB",
           "C  "+new Date().toISOString(),
           "C  carte "+fmt(S.board.w,2)+" x "+fmt(S.board.h,2)+" mm, "+
             S.cu+" couche(s) de cuivre",
           "C  origine "+(S.fabOrigin?"utilisateur":"coin inferieur gauche")+
             ", identique aux Gerber",
           "C  unites 0,0001 pouce",
           "P  UNITS CUST 0",
           "C"];
  /* Points par net : une pastille est un point, un via en est un autre. Les
     pastilles sans net ne se testent pas — un point isolé n'a rien à vérifier
     — et les vias sans net non plus. */
  const byNet=new Map();
  const add=(net,...rec)=>{
    if(!net)return;
    if(!byNet.has(net))byNet.set(net,[]);
    byNet.get(net).push(rec);
  };
  for(const fp of S.fps)
    for(const q of padsWorld(fp))
      add(q.net,fp.ref,q.n,q.drill,true,padLayers(fp,q),q.x,q.y);
  /* Un via recouvert de vernis n'est pas piquable : le testeur ne traverse pas
     le masque. On le déclare quand même — il porte la continuité du net entre
     deux couches, et le fabricant en a besoin pour bâtir son modèle — mais
     sans repère de composant, ce qui le désigne comme point de passage. */
  for(const v of S.vias){
    const ls=[];
    for(let i=Math.min(v.a,v.b);i<=Math.max(v.a,v.b);i++)ls.push(i);
    add(v.net,"","",v.drill,true,ls,v.x,v.y);
  }
  /* Un nom par net : tronqués à 14 caractères et en majuscules,
     « /ALIM/VBUS_PROT » et « /ALIM/VBUS_PROT2 », ou « Vcc » et « VCC », n'en
     feraient qu'un pour le testeur. Le suivant prend un suffixe ; les nets sont
     pris dans l'ordre trié pour que le nom ne change pas d'un export à l'autre. */
  const noms=new Map(), pris=new Set();
  for(const n of [...byNet.keys()].sort()){
    let s=ipcName(n);
    for(let k=2;pris.has(s);k++)s=ipcName(n).slice(0,13-String(k).length)+"_"+k;
    pris.add(s);noms.set(n,s);
  }
  const nets=netTable().map(n=>n.name);
  for(const n of byNet.keys())if(nets.indexOf(n)<0)nets.push(n);
  for(const n of nets){
    const recs=byNet.get(n);
    if(!recs||!recs.length)continue;
    for(const r of recs)L.push(ipc317(noms.get(n),...r));
  }
  L.push("999");
  return L.join("\n")+"\n";
}

/* ---------- perçage Excellon ---------- */
/* Génère UN fichier Excellon par portée de via (traversant, borgne, enterré).
   Les pastilles traversantes (drill>0) atterrissent dans le fichier de la
   portée la plus large — en pratique, toujours le traversant s'il existe.

   Les couches sont numérotées **à partir de 1** dans le nom, comme chez le
   fabricant : `carte-1-2.TXT` va du cuivre 1 au cuivre 2, `carte-1-4.TXT` est
   le traversant d'une quatre couches. Il n'existe pas de couche 0, et un
   dossier qui en annonce une se fait retourner au contrôle d'entrée.

   La portée voyage AVEC le fichier (`a`, `b`, `kind`) : le master drawing et le
   LISEZ-MOI la lisent là plutôt que de la relire dans le nom, qui commence par
   celui du projet — « carte 2 » y aurait glissé son chiffre. */
/* Entrée Excellon d'un perçage : son centre s'il est rond, ses deux bouts
   s'il est oblong (ligne G85) */
function entreePercage(o){
  const a=axePercage(o);
  if(a.x1===a.x2&&a.y1===a.y2)return {drill:a.d,x:o.x,y:o.y};
  return {drill:a.d,x:a.x1,y:a.y1,x2:a.x2,y2:a.y2};
}
function drillFile(){
  /* Construit le contenu d'un fichier Excellon pour la liste de trous donnée.
     holes : [{drill, x, y, x2?, y2?}] — avec x2, y2 : perçage oblong, en G85 */
  const buildOne=(name,holes)=>{
    const tools=new Map();
    for(const {drill:d,x,y,x2,y2} of holes){
      const k=fmt(d,3);
      if(!tools.has(k))tools.set(k,[]);
      tools.get(k).push(x2!=null?{x,y,x2,y2}:{x,y});
    }
    const keys=[...tools.keys()].sort((a,b)=>parseFloat(a)-parseFloat(b));
    const out=["M48","; Editeur PCB - "+name,
               "; epaisseur du stratifie "+fmt(stackLam(),3)+" mm",
               "; "+new Date().toISOString(),"METRIC,TZ"];
    keys.forEach((k,i)=>out.push("T"+(i+1)+"C"+k));
    out.push("%","G90","G05");
    const o=gOrigin();
    keys.forEach((k,i)=>{
      out.push("T"+(i+1));
      for(const p of tools.get(k))
        out.push("X"+fmt(p.x-o.x,3)+"Y"+fmt(o.y-p.y,3)+
                 (p.x2!=null?"G85X"+fmt(p.x2-o.x,3)+"Y"+fmt(o.y-p.y2,3):""));
    });
    out.push("T0","M30");
    return {text:out.join("\n")+"\n",
            tools:keys.length,
            holes:[...tools.values()].reduce((a,v)=>a+v.length,0)};
  };

  /* Collecte les drills des pastilles brasées. Une pastille traversante est
     codée avec toutes les couches, mais padLayers() retourne [0..cu-1].
     Elle aterrit donc toujours dans le span traversant (0-cu-1). */
  const padDrills=[];
  for(const fp of S.fps){
    for(const q of padsWorld(fp)){
      if(q.drill>0)padDrills.push(entreePercage(q));
    }
  }

  /* Collecte les drills des vias par span. */
  const viaSpans=new Map();  // key="a-b" -> [{drill,x,y}]
  for(const v of S.vias){
    let a=v.a, b=v.b;
    if(b<a){const k=a;a=b;b=k;}
    const key=a+"-"+b;
    if(!viaSpans.has(key))viaSpans.set(key,[]);
    viaSpans.get(key).push({drill:v.drill,x:v.x,y:v.y});
  }

  /* Détermine les spans effectivement requis : chaque span de via, plus le
     span traversant (0-cu-1) s'il y a des pastilles ou des vias qui le font.
     Les spans sont triés par portée décroissante (traversant d'abord). */
  const allSpans=new Set(viaSpans.keys());
  const throughSpan="0-"+(S.cu-1);
  if(padDrills.length)allSpans.add(throughSpan); // pastilles → fichier traversant
  const sortedSpans=[...allSpans].sort((a,b)=>{
    const ra=a.split("-").map(Number), rb=b.split("-").map(Number);
    return (rb[1]-rb[0])-(ra[1]-ra[0]); // portée la plus large en premier
  });

  const files=[];
  for(const k of sortedSpans){
    const viaHoles=viaSpans.get(k)||[];
    // les pastilles ne vont que dans le span le plus large (traversant)
    const holes=k===throughSpan ? viaHoles.concat(padDrills) : viaHoles;
    if(!holes.length)continue;
    const [a,b]=k.split("-").map(Number);
    const bInfo=viaBuild(a,b);
    const kind=bInfo.kind==="blind"?"borgne":(bInfo.kind==="buried"?"enterre":"traverse");
    const la=a+1, lb=b+1;
    files.push({name:fabBase()+"-"+la+"-"+lb+".TXT", a:a, b:b, kind:bInfo.kind,
                 ...buildOne("percage "+kind+" - L"+la+"-L"+lb,holes)});
  }

  /* Trous non métallisés (NPTH) autonomes : fichier Excellon séparé sans métallisation */
  const npthHoles=[];
  for(const h of trousMonde()){
    if(h.d>0)npthHoles.push(entreePercage(h));
  }
  if(npthHoles.length){
    files.push({name:fabBase()+"-NPTH.TXT", a:0, b:S.cu-1, kind:"npth", npth:true,
                 ...buildOne("percage non metallise (NPTH)", npthHoles)});
  }
  /* Contre-perçages (01-core.js) : un fichier par face et par couche à ne
     pas couper, après les perçages métallisés qu'ils repassent. */
  for(const p of cpPaires())files.push(cpExcellon(p));

  /* Stats agrégées pour le résumé */
  const totalTools=files.reduce((a,f)=>a+f.tools,0);
  const totalHoles=files.reduce((a,f)=>a+f.holes,0);
  return {files, tools:totalTools, holes:totalHoles};
}
/* Le fichier d'un contre-perçage (back-drill). Comme KiCad et Altium, un
   fichier par paire de couches : la face d'où l'on repasse et la couche à ne
   pas couper, dans le nom (`carte-BACKDRILL-B-In2.DRL` : par-dessous,
   jusqu'à In2 gardée — L3 d'une quatre couches) et en tête, en commentaire,
   avec la profondeur de chaque outil. Excellon n'a pas de champ de
   profondeur que tous les outils CAM lisent : c'est le commentaire, et le
   tableau du plan de fabrication, qui la portent. Les diamètres sont ceux du
   foret — perçage du via + surperçage. */
function cpExcellon(p){
  const n=S.cu, de=p.cote==="dessous"?n-1:0;
  const outils=[...p.outils.values()].sort((a,b)=>(a.diam-b.diam)||(a.prof-b.prof));
  const c1=p.cote==="dessous"?p.garde+2:1, c2=p.cote==="dessous"?n:p.garde;
  const L=["M48","; Editeur PCB - contre-percage (back-drill) "+noAcc(CP_COTES[p.cote]),
    "; face percee : "+cpNomCouche(de)+" ("+cpCoucheFichier(de)+")",
    "; couche a ne pas couper (must-not-cut) : "+cpNomCouche(p.garde)+" ("+cpCoucheFichier(p.garde)+")",
    "; couches retirees du fut : L"+Math.min(c1,c2)+(c1!==c2?"-L"+Math.max(c1,c2):""),
    "; moignon residuel admis : "+fmt(p.res,3)+" mm sous la couche gardee",
    "; epaisseur du stratifie "+fmt(stackLam(),3)+" mm",
    "; "+new Date().toISOString(),"METRIC,TZ"];
  outils.forEach((t,i)=>{
    L.push("; T"+(i+1)+" : profondeur "+fmt(t.prof,3)+" mm depuis la face "+cpCoucheFichier(de)+
           ", "+t.pts.length+" trou(s)");
    L.push("T"+(i+1)+"C"+fmt(t.diam,3));
  });
  L.push("%","G90","G05");
  const o=gOrigin();
  outils.forEach((t,i)=>{
    L.push("T"+(i+1));
    for(const q of t.pts)L.push("X"+fmt(q.x-o.x,3)+"Y"+fmt(o.y-q.y,3));
  });
  L.push("T0","M30");
  return {name:fabBase()+"-BACKDRILL-"+cpCoucheFichier(de)+"-"+cpCoucheFichier(p.garde)+".DRL",
          text:L.join("\n")+"\n",kind:"backdrill",cote:p.cote,de:de,garde:p.garde,
          a:Math.min(de,p.garde),b:Math.max(de,p.garde),
          tools:outils.length,holes:p.n,prof:outils.map(t=>t.prof)};
}
/* Le même contre-perçage en Gerber X2, à côté du .DRL et sans le remplacer.

   CE QUE LA NORME PORTE, ET CE QU'ELLE NE PORTE PAS. La spécification Gerber
   d'Ucamco n'a pas de fonction de fichier propre au contre-perçage : un
   fichier de perçage se dit `Plated` ou `NonPlated`, avec la paire de couches
   qu'il traverse et `PTH`, `NPTH`, `Blind` ou `Buried`. Elle a en revanche
   une fonction d'ouverture dédiée, `.AperFunction,BackDrill`. On écrit donc
   ce qu'écrit KiCad pour la même passe : `NonPlated,i,j,Blind,Drill`, la
   portée étant celle des couches que le foret retire (la face comprise, la
   couche gardée exclue), et `BackDrill` sur chaque outil.
   Ni la profondeur ni la couche à ne pas couper n'ont d'attribut normalisé :
   elles partent en attributs UTILISATEUR (sans point devant, comme la norme
   le réserve), aux noms repris des types `<Backdrill>` d'IPC-2581 —
   START_LAYER, MUST_NOT_CUT_LAYER, MAX_STUB_LENGTH — pour qu'un outil de FAO
   les reconnaisse :
     %TFBackDrill_StartLayer,4*%        la face percée (couches comptées de 1)
     %TFBackDrill_MustNotCutLayer,2*%   la couche à ne pas couper
     %TFBackDrill_MaxStubLengthMM,0.1*% le moignon résiduel admis
     %TABackDrill_DepthMM,1.234*%       la profondeur de l'outil qui suit
   Un champ, cette fois, et non un commentaire : c'est ce qui manquait au
   .DRL, qui reste tel quel pour les ateliers qui ne lisent que l'Excellon. */
function cpGerberX2(p){
  const n=S.cu, de=p.cote==="dessous"?n-1:0;
  const outils=[...p.outils.values()].sort((a,b)=>(a.diam-b.diam)||(a.prof-b.prof));
  const c1=p.cote==="dessous"?p.garde+2:1, c2=p.cote==="dessous"?n:p.garde;
  const head=gHeader("NonPlated,"+Math.min(c1,c2)+","+Math.max(c1,c2)+",Blind,Drill");
  head[0]="G04 Editeur PCB - contre-percage (back-drill) "+noAcc(CP_COTES[p.cote])+"*";
  head.splice(head.indexOf("%LPD*%"),0,
    "%TFBackDrill_StartLayer,"+(de+1)+"*%",
    "%TFBackDrill_MustNotCutLayer,"+(p.garde+1)+"*%",
    "%TFBackDrill_MaxStubLengthMM,"+fmt(p.res,3)+"*%");
  const defs=[], body=[];
  outils.forEach((t,i)=>{
    defs.push("%TA.AperFunction,BackDrill*%","%TABackDrill_DepthMM,"+fmt(t.prof,3)+"*%",
              "%ADD"+(10+i)+"C,"+fmt(t.diam,4)+"*%");
    body.push("D"+(10+i)+"*");
    for(const q of t.pts)body.push(gXY(q.x,q.y)+"D03*");
  });
  if(defs.length)defs.push("%TD*%");
  return {name:fabBase()+"-BACKDRILL-"+cpCoucheFichier(de)+"-"+cpCoucheFichier(p.garde)+".gbr",
          text:head.concat(defs,body,["M02*"]).join("\n")+"\n",kind:"backdrill-x2",
          cote:p.cote,de:de,garde:p.garde,tools:outils.length,holes:p.n,prof:outils.map(t=>t.prof)};
}
/* ==========================================================================
   Feuille d'empilage
   Ce que le fabricant doit reproduire : la coupe de la carte, ses matières et
   ses épaisseurs. Les Gerber ne portent pas cette information — d'où un
   fichier à part, joint à l'archive et exportable seul depuis le panneau.
   Pas d'accent dans ce fichier : il traverse des chaînes d'outils CAM qui n'en
   veulent pas toujours, comme le LISEZ-MOI et l'Excellon.
   ========================================================================== */
function stackReport(){
  const st=S.stack, L=[];
  const pad=(s,n)=>{s=String(s);return s.length>=n?s:s+" ".repeat(n-s.length);};
  const lpad=(s,n)=>{s=String(s);return s.length>=n?s:" ".repeat(n-s.length)+s;};
  L.push("Editeur PCB - feuille d'empilage");
  L.push(new Date().toLocaleString("fr-FR"));
  L.push("");
  L.push("Carte "+fmt(S.board.w,2)+" x "+fmt(S.board.h,2)+" mm, "+
         S.cu+" couche(s) de cuivre.");
  L.push("Epaisseur visee "+fmt(st.target,3)+" mm, obtenue "+fmt(stackTotal(),3)+
         " mm (masque compris).");
  L.push("Stratifie nu "+fmt(stackLam(),3)+" mm : cuivre "+fmt(stackCuT(),3)+
         " mm + dielectrique "+fmt(stackDiT(),3)+" mm.");
  L.push("Finition du cuivre : "+st.finish+".");
  L.push("Masque "+st.maskColor+", "+fmt(st.maskT,3)+" mm par face, er "+
         fmt(st.maskEr,2)+".");
  L.push("Serigraphie "+st.silkColor+".");
  L.push("Traitement des vias : "+VIA_TXT[S.rule.viaFinish]+".");
  const asym=stackAsym();
  if(!asym.length)L.push("Empilage symetrique.");
  else{
    L.push("Empilage ASYMETRIQUE, a compenser ou a valider :");
    for(const x of asym)
      L.push("  "+(x.what==="cu"?"cuivre ":"dielectrique ")+(x.i+1)+
             " ("+x.a+") contre le "+(x.j+1)+" ("+x.b+")");
  }
  const a=worstAspect();
  if(a)L.push("Rapport d'aspect le plus defavorable : "+fmt(a.ratio,1)+
              " pour 1 (percage "+fmt(a.drill,2)+" mm sur "+fmt(a.len,2)+" mm)"+
              (a.ratio>aspWarn()?", au-dela de "+aspWarn()+" pour 1.":"."));
  const vc=viaCensus(), P=pressList();
  if(P.length)L.push("Laminage sequentiel, "+(P.length+1)+" pressages : "+noAcc(pressTxt(P))+".");
  if(S.vias.length){
    L.push("Vias : "+vc.through+" traversant(s), "+vc.blind+" borgne(s), "+
           vc.buried+" enterre(s)"+
           (vc.seq?" dont "+vc.seq+(P.length?" qu'aucun pressage declare ne permet :"
                                           :" hors d'un pressage unique :"):"."));
    for(const v of S.vias){
      const b=viaBuild(v.a,v.b);
      if(!b.ok)L.push("  "+cuId(v.a,S.cu)+" vers "+cuId(v.b,S.cu)+" : "+noAcc(b.why));
    }
  }
  /* le contre-perçage se commande avec l'empilage : la profondeur se compte
     dans ses épaisseurs */
  if(cpRegles().length){
    L.push("Contre-percage (back-drill), regles :");
    for(const r of cpRegles())L.push("  "+noAcc(cpLibelle(r)));
    for(const p of cpPaires()){
      const de=p.cote==="dessous"?S.cu-1:0;
      L.push("  depuis "+cpNomCouche(de)+", couche a ne pas couper "+cpNomCouche(p.garde)+" : "+
             p.n+" via(s), profondeur "+[...p.outils.values()].map(t=>fmt(t.prof,3)).join(" / ")+
             " mm, moignon residuel "+fmt(p.res,3)+" mm.");
    }
  }
  L.push("");
  L.push("Coupe, de la face composants vers la face soudure :");
  L.push("");
  L.push("  "+pad("Element",26)+pad("Role",14)+pad("Matiere",18)+
         lpad("Epaisseur",11)+lpad("er",6)+lpad("tan d",7));
  L.push("  "+"-".repeat(80));
  for(const r of stackRows()){
    let el="", role="", mat="", th="", er="", df="";
    if(r.kind==="silk"){
      el="Serigraphie "+(r.i?"dessous":"dessus");
      role="-";mat="encre "+st.silkColor;
      th="-";er="-";df="-";
    }else if(r.kind==="mask"){
      el="Masque "+(r.i?"dessous":"dessus");
      role="-";mat="vernis "+st.maskColor;
      th=fmt(st.maskT,3)+" mm";er=fmt(st.maskEr,2);df="-";
    }else if(r.kind==="cu"){
      el=(r.i+1)+" "+cuId(r.i,S.cu);
      role=roleLabel(r.i);
      mat="cuivre "+ozLabel(cuT(r.i));
      th=fmt(cuT(r.i)*1000,1)+" um";er="-";df="-";
    }else{
      const d=diAt(r.i);
      el="  "+(d.k==="core"?"Ame (core)":(d.k==="prepreg"?"Prepreg":"Film"));
      role="-";mat=d.mat;
      th=fmt(d.t,3)+" mm";er=fmt(d.er,2);df=fmt(d.df,3);
    }
    L.push("  "+pad(el,26)+pad(role,14)+pad(mat,18)+lpad(th,11)+lpad(er,6)+lpad(df,7));
  }
  L.push("");
  L.push("Tolerance usuelle du fabricant sur l'epaisseur totale : +/- 10 %.");
  L.push("Les epaisseurs de cuivre sont celles apres depot : une couche interne");
  L.push("commandee en 17,5 um sort a 17,5 um, une couche externe en 35 um sort");
  L.push("plus epaisse si un cuivrage de trous s'y ajoute.");
  return L.join("\n")+"\n";
}
/* Les libellés de l'interface portent des accents ; ces fichiers-là n'en
   veulent pas. Ce qui vient de l'utilisateur — noms de couche, de net, de
   matière — passe tel quel : le déformer serait pire que de l'accentuer. */
function noAcc(s){
  const M={"à":"a","â":"a","ä":"a","ç":"c","é":"e","è":"e","ê":"e","ë":"e",
           "î":"i","ï":"i","ô":"o","ö":"o","ù":"u","û":"u","ü":"u","ÿ":"y",
           "œ":"oe","æ":"ae","É":"E","È":"E","Ê":"E","À":"A","Â":"A","Ç":"C",
           "Î":"I","Ô":"O","Û":"U","«":'"',"»":'"',"’":"'","—":"-","–":"-",
           "…":"...","·":"-","µ":"u","Ω":"ohm","²":"2"};
  return String(s).replace(/[^ -~]/g,ch=>M[ch]===undefined?ch:M[ch]);
}
const VIA_TXT={
  open   :"ouverts au masque",
  tented :"recouverts de vernis (IPC-4761 type II)",
  plugged:"bouches resine, non plaques (IPC-4761 type V)",
  filled :"bouches et plaques, via-in-pad (IPC-4761 type VII)"
};
function fabReadme(files,dr){
  // un paragraphe par fichier réellement dans l'archive, sous son vrai nom (fabBase)
  const base=fabBase(), a=n=>files.some(f=>f.name===n);
  const gerber=files.some(f=>/\.G(TL|BL|L\d+|TS|BS|TP|BP|TO|BO|M1|KO)$/.test(f.name));
  const L=[];
  L.push("Editeur PCB — dossier de fabrication");
  L.push(new Date().toLocaleString("fr-FR"));
  L.push("");
  L.push("Carte : "+fmt(S.board.w,2)+" x "+fmt(S.board.h,2)+" mm"+
         (S.board.pts?" (contour libre, "+S.board.pts.length+" sommets)":" (rectangle)")+
         (boardCutouts().length?", "+boardCutouts().length+" decoupe(s) interieure(s)":"")+
         ", "+S.cu+" couche(s) de cuivre.");
  L.push("Empilage : "+fmt(stackTotal(),3)+" mm, finition "+S.stack.finish+
         (a("EMPILAGE.txt")?" ; la coupe complete est dans EMPILAGE.txt.":"."));
  L.push("Origine des coordonnees : "+(S.fabOrigin
    ? "origine utilisateur (les coordonnees peuvent etre negatives)"
    : "coin inferieur gauche de la carte")+".");
  if(gerber)L.push("Gerber RS-274X, millimetres, format 4.6 ; polarite positive, sauf le masque de soudure"+
    (S.cuL.some(L=>L&&L.negatif)?" et les plans en negatif":"")+" (FileFunction et FilePolarity de chaque fichier).");
  const drl=dr.files.filter(f=>files.includes(f));
  if(drl.length){
    L.push("Percage Excellon metrique, trous metallises.");
    /* Un dossier peut porter trois .TXT : sans legende, le fabricant ne sait pas
       lequel s'arrete en route. Les couches se comptent a partir de 1. */
    L.push("Un fichier de percage par portee, couches numerotees a partir de 1 :");
  }
  for(const f of drl){
    if(f.kind==="backdrill"){
      L.push("  "+f.name+" : CONTRE-PERCAGE (back-drill) depuis "+cpNomCouche(f.de)+
             ", ne pas couper "+cpNomCouche(f.garde)+", profondeur "+
             f.prof.map(x=>fmt(x,3)).join(" / ")+" mm, "+f.holes+" trou(s), "+f.tools+" outil(s).");
      const x2=files.find(g=>g.kind==="backdrill-x2"&&g.de===f.de&&g.garde===f.garde);
      if(x2)L.push("  "+x2.name+" : le meme contre-percage en Gerber X2 (voir plus bas).");
      continue;
    }
    L.push("  "+f.name+" : percage "+
           (f.kind==="npth"?"non metallise (NPTH)":(f.kind==="blind"?"borgne":f.kind==="buried"?"enterre":"traversant"))+
           (f.kind==="npth"?"":" L"+(f.a+1)+"-L"+(f.b+1))+", "+f.holes+" trou(s), "+f.tools+" outil(s).");
  }
  if(files.some(f=>f.kind==="backdrill-x2")){
    L.push("Contre-percage : le .DRL (Excellon) porte la profondeur en commentaire,");
    L.push("seule place qu'Excellon lui laisse. Le .gbr (Gerber X2) la porte en champ.");
    L.push("La norme Gerber n'a pas de fonction de fichier propre au back-drill :");
    L.push("le fichier se declare NonPlated,i,j,Blind,Drill (i a j : les couches que");
    L.push("le foret retire) et chaque outil .AperFunction,BackDrill, comme chez KiCad.");
    L.push("Profondeur et couche a ne pas couper n'ont pas d'attribut normalise : ils");
    L.push("sont en attributs utilisateur nommes d'apres IPC-2581 <Backdrill> :");
    L.push("  BackDrill_StartLayer, BackDrill_MustNotCutLayer (couches comptees de 1),");
    L.push("  BackDrill_MaxStubLengthMM (fichier), BackDrill_DepthMM (par outil, mm).");
    L.push("Un outil qui n'exporte pas d'IPC-2581 n'a que ces attributs pour le dire"+
           (files.some(f=>f.kind==="ipc2581")?" ;":"."));
    if(files.some(f=>f.kind==="ipc2581"))
      L.push("ici, le fichier IPC-2581 (.xml) le porte aussi, en <Spec><Backdrill>.");
  }
  if(a(base+".GM1")){
    L.push("Board Outline ("+base+".GM1) : Mechanical Layer 1, PROFIL DE DECOUPE.");
    L.push("C'est ce fichier qui definit le detourage de la carte. Il porte");
    L.push("l'attribut Gerber X2 << Profile,NP >> (bord non metallise).");
  }
  if(a(base+".GKO")){
    L.push(base+".GKO reprend la meme geometrie en Keep-Out Layer : interdiction");
    L.push("de cuivre, et non une consigne de decoupe. En cas de doute, c'est");
    L.push(base+".GM1 qui fait foi pour l'usinage.");
  }
  if(a(base+".ipc")){
    L.push("IPC-D-356 ("+base+".ipc) : netlist de test electrique (E-test / flying probe).");
    L.push("Sans ce fichier, le fabricant ne peut pas verifier la conformite");
    L.push("electrique de la gravure par rapport au schema.");
  }
  for(const x of files.filter(f=>f.kind==="ipc2581"))
    L.push(x.name+" : IPC-2581 revision C, toute la carte en un fichier XML (empilage,",
           "cuivre et nets, zones remplies, percages et contre-percage, composants,",
           "nomenclature), millimetres, meme origine que les Gerber. En cas de",
           "desaccord, les Gerber et l'Excellon font foi.");
  const asm=["positions.csv","bom.csv"].filter(a);
  if(asm.length){
    L.push(asm.join(" et ")+(asm.length>1?" servent":" sert")+" a l'assemblage : millimetres,");
    L.push("rotation en degres dans le sens anti-horaire vu de dessus (IPC-7351), de");
    L.push("0 a 360, meme origine que les Gerber. "+(asm.length>1?"Ils ne concernent":"Il ne concerne")+" pas le");
    L.push("fabricant du circuit nu.");
  }
  {
    const vid=(S.variantes&&S.variantes.active)||"";
    const nm=varReperesNonMontes(S.fps,vid);
    L.push("Variante de montage : "+(vid?varNom(S.variantes,vid):"carte complete (tout est monte)")+".");
    if(nm.length){
      L.push("Composants NON MONTES (DNP), absents de bom.csv et positions.csv,");
      L.push("pastilles gravees mais laissees vides : "+nm.join(" "));
    }
  }
  L.push("");
  L.push("Fichiers :");
  for(const f of files)L.push("  "+f.name);
  L.push("");
  L.push("Regles :");
  for(const c of S.classes)
    L.push("  classe "+String(c.name).normalize("NFD").replace(/[\u0300-\u036f]/g,"")+" : piste "+fmt(c.w,2)+" mm, isolation "+fmt(c.clr,2)+
           " mm, via "+fmt(c.via,2)+"/"+fmt(c.drill,2)+" mm");
  L.push("  dilatation du masque : "+fmt(S.rule.mask,2)+" mm");
  L.push("  retrait de la pate : "+fmt(S.rule.paste,2)+" mm");
  L.push("  traitement des vias : "+VIA_TXT[S.rule.viaFinish]);
  if(files.some(f=>/\.(DRL|XLN|TXT)$/.test(f.name)))L.push("  percages : "+dr.tools+" outil(s), "+dr.holes+" trou(s)");   // pas de ligne si le percage n'est pas dans l'archive
  if(gerber){
    L.push("");
    L.push("Les zones de cuivre utilisent la polarite negative (LPC) pour leurs");
    L.push("degagements, conformement a la norme RS-274X.");
  }
  return L.join("\n")+"\n";
}

/* ==========================================================================
   Fichiers de placement (positions.csv) et nomenclature (bom.csv)
   Destinés à l'assemblage (JLCPCB, PCBA…).  Les conventions suivent celles
   de la nomenclature du schéma : échappement CSV, BOM UTF-8.
   ========================================================================== */

/* Échappement CSV. Ces fichiers-là sont séparés par la virgule, et non par le
   point-virgule de la nomenclature du schéma : c'est ce qu'attendent les
   assembleurs. C'est donc la virgule qu'il faut protéger — une valeur comme
   « 10k, 1% » couperait la ligne en deux sans cela. */
function pcbCsvCell(v){
  let t=String(v==null?"":v);
  // un tableur lit « =… », « +… », « @… » comme une formule : la valeur vient du projet, pas d'un calcul
  // « -… » aussi, sauf un nombre entier (« -1+cmd|… » passait : un chiffre ne suffit pas)
  if(/^[=+@\t\r]|^-(?!\d*\.?\d+$)/.test(t))t="'"+t;
  return /[",\r\n]/.test(t)?'"'+t.replace(/"/g,'""')+'"':t;
}

/* Fichier de placement : une ligne par empreinte.
   Colonnes : Designator, Value, Package, X (mm), Y (mm), Rotation (°), Side.
   La rotation est positive dans le sens anti-horaire vu de dessus
   (IPC-7351, KiCad, CPL JLCPCB).
   La face est "Top" ou "Bottom" comme sur la plupart des assembleurs.
   L'origine est la même que pour les Gerber. */
/* Variante de montage (26-variantes.js) : les empreintes qu'elle ne pose pas
   ne sont ni placées ni commandées -- elles sortent des deux fichiers. */
function fabFpsMontes(){
  const vid=(S.variantes&&S.variantes.active)||"";
  return S.fps.filter(fp=>varEstMonte(fp,vid));
}
function positionsCsvText(){
  const o=gOrigin(), rows=[];
  rows.push("Designator,Value,Package,X,Y,Rotation,Side");
  for(const fp of jlcFpsAPoser()){   // ni trou de fixation, ni logo, ni mire, ni point de test : rien à poser
    const x=fmt(fp.x-o.x,4);
    const y=fmt(o.y-fp.y,4);   // Y Gerber monte, le document descend
    /* anti-horaire vu de dessus (IPC-7351, KiCad), comme le CPL JLCPCB ;
       l'éditeur tourne en horaire. -90 ou 450 saisis sortent en 90 / 270 */
    /* Dessous, c'est l'angle de KiCad : son boîtier retourné se pose par miroir haut-bas
       puis rotation, l'éditeur par miroir gauche-droite (fpXform) — un demi-tour d'écart. */
    const rot=padRot((fp.side?180:360)-(fp.rot||0));
    const side=fp.side?"Bottom":"Top";
    rows.push([
      fp.ref,
      fp.value||"",
      fp.pkg||"",
      x,y,rot,side
    ].map(pcbCsvCell).join(","));
  }
  return rows.join("\r\n")+"\r\n";
}

/* Nomenclature pour assemblage : regroupement par (valeur, empreinte).
   Chaque ligne donne un composant unique avec ses repères, puis un
   récapitulatif avec les quantités.  C'est la même structure que la
   nomenclature du schéma, mais les données viennent du PCB. */
function bomPcbCsvText(){
  const rows=[];
  for(const fp of jlcFpsAPoser())    // la même règle que positions.csv et le dossier JLCPCB
    rows.push({ref:fp.ref||"", value:fp.value||"", pkg:fp.pkg||""});
  rows.sort((a,b)=>String(a.ref).localeCompare(String(b.ref),"fr",{numeric:true}));
  const out=["Reference,Value,Package"];
  for(const r of rows)
    out.push([r.ref,r.value,r.pkg].map(pcbCsvCell).join(","));
  // récapitulatif par référence de commande
  const groups=new Map();
  for(const r of rows){
    const k=r.value+"|"+r.pkg;
    if(!groups.has(k))groups.set(k,{...r,refs:[]});
    groups.get(k).refs.push(r.ref);
  }
  out.push("","Qty,Value,Package,References");
  for(const g of [...groups.values()].sort((a,b)=>b.refs.length-a.refs.length))
    out.push([g.refs.length,g.value,g.pkg,g.refs.join(" ")].map(pcbCsvCell).join(","));
  return out.join("\r\n")+"\r\n";
}

/* Base de tous les noms de fichiers du dossier de fabrication.
   UNE seule source : le PDF annonce ces noms dans sa page « Files included »,
   et l'archive les génère. Deux littéraux « carte » séparés se seraient mis à
   mentir l'un sur l'autre dès qu'un projet est nommé.
   Sans projet ouvert — ou hors navigateur, au banc d'essai — on garde
   « carte », le nom d'avant. */
/* Le nom du document PCB dérivé du projet ouvert, ou "" s'il n'y en a pas.
   Le nom vient de commun/projet.js ; hors navigateur (banc d'essai) la
   fonction n'existe pas, d'où le garde-fou. */
function pcbProjNom(){
  try{
    if(typeof projDoc==="function"){
      const n=projDoc("pcb","");
      if(n)return n;
    }
  }catch(_){}
  return "";
}
function fabBase(){ return pcbProjNom()||"carte"; }
/* Nom du master drawing, sans extension. Il sert deux fois : de numéro de
   document imprimé dans le cartouche, et de nom du fichier dans l'archive.
   Une seule source, sinon le document s'annonce sous un nom que l'archive
   n'écrit pas — le défaut même qu'on corrige ici. */
function fabDocNum(){ return fabBase()+"-MASTER-DRAWING"; }
/* Nom d'un fichier exporté : « carte PIR-PCB.png » avec un projet, sinon
   `repli` — exactement le nom d'avant, pour ne rien changer à l'habitude de
   ceux qui n'en nomment pas. */
function pcbFile(suffixe, repli){
  const n=pcbProjNom();
  return n?n+suffixe:repli;
}
/* Les familles de fichiers du dossier de fabrication, que l'utilisateur coche
   ou non avant l'export (fabChoisir). La carte garde celles qu'il a ôtées
   (S.fabExclus) : une carte sans sérigraphie le reste d'un export à l'autre. */
const FAB_GROUPES=[
  ["cuivre","Cuivre (Gerber .GTL, .GBL, couches internes)"],
  ["masque","Vernis épargne (.GTS, .GBS)"],
  ["pate","Pâte à braser (.GTP, .GBP)"],
  ["serigraphie","Sérigraphie (.GTO, .GBO)"],
  ["contour","Contour de découpe (.GM1, .GKO)"],
  ["mecanique","Couches mécaniques dessinées (.GM2 à .GM9)"],
  ["percage","Perçage (Excellon, contre-perçage)"],
  ["ipc","Netlist de test (.ipc)"],
  ["ipc2581","Carte complète IPC-2581 (.xml)"],
  ["plans","Plans Draftsman (PDF)"],
  ["master","Master Drawing (PDF)"],
  ["empilage","Empilage (EMPILAGE.txt)"],
  ["positions","Positions de placement (positions.csv)"],
  ["bom","Nomenclature (bom.csv)"],
  ["lisezmoi","LISEZ-MOI.txt"]
];
function fabVeut(k){return !(S.fabExclus||[]).includes(k);}
/* `extra` : des fichiers venus d'ailleurs (l'animation 3D, 41-animation-3d.js),
   posés avant le Master Drawing et le LISEZ-MOI, qui les annoncent. */
function buildFabFiles(extra,veut){
  const prend=veut||fabVeut;   // le dossier JLCPCB ne prend que les Gerber et le perçage
  const base=fabBase();
  const files=[];
  if(prend("cuivre"))
    for(let i=0;i<S.cu;i++){
      const ext = i===0?".GTL":(i===S.cu-1?".GBL":".GL"+(i+1));
      files.push({name:base+ext,text:gerberCopper(i)});
    }
  if(prend("masque")){
    files.push({name:base+".GTS",text:gerberMask(0)});
    if(S.cu>1)files.push({name:base+".GBS",text:gerberMask(1)});
  }
  if(prend("pate")){
    files.push({name:base+".GTP",text:gerberPaste(0)});
    if(S.cu>1)files.push({name:base+".GBP",text:gerberPaste(1)});
  }
  if(prend("serigraphie")){
    files.push({name:base+".GTO",text:gerberSilk(0)});
    if(S.cu>1)files.push({name:base+".GBO",text:gerberSilk(1)});
  }
  if(prend("contour")){
    files.push({name:base+".GM1",text:gerberOutline()});   // profil de découpe
    files.push({name:base+".GKO",text:gerberEdge()});      // keepout (même géométrie)
  }
  if(prend("mecanique"))for(const f of mecaGerbers(base))files.push(f);   // couches mécaniques dessinées (50-couches.js)
  const dr=drillFile();
  if(prend("percage")){
    for(const f of dr.files)files.push(f);
    /* le contre-perçage, aussi en Gerber X2 : la profondeur y est un champ.
       Hors de `dr.files`, que le plan de fabrication détaille comme Excellon. */
    for(const p of cpPaires())files.push(cpGerberX2(p));
  }
  /* La netlist de test : elle vient après les Gerber et le perçage, parce
     qu'elle décrit ce que ces fichiers-là auront gravé. */
  if(prend("ipc"))files.push({name:base+".ipc",text:ipcNetlist()});
  /* Toute la carte en un fichier IPC-2581 (35-ipc2581-export.js), avant le
     Master Drawing qui l'annonce. */
  if(prend("ipc2581")&&typeof ipc2581Fichier==="function")files.push(ipc2581Fichier());
  /* Le Master Drawing PDF : trois pages IPC (PCB Details, Files, Stack-up).
     Pur JS, zero dépendance. On passe la liste déjà construite pour éviter
     une récursion buildFabFiles → masterDrawingPdf → buildFabFiles. */
  /* Les plans (29-draftsman.js) avant le Master Drawing : celui-ci les
     annonce dans sa liste de fichiers. */
  if(prend("plans")&&typeof dfPdfOctets==="function"){
    const plans=dfPdfOctets();
    if(plans)files.push({name:fabBase()+"-PLANS.pdf",data:plans});
  }
  if(extra)files.push(...extra);
  /* Empilage, placement et nomenclature avant le Master Drawing et le
     LISEZ-MOI : tous deux ne marquent présent que ce qui est déjà dans la liste. */
  if(prend("empilage"))files.push({name:"EMPILAGE.txt",text:stackReport()});
  if(prend("positions"))files.push({name:"positions.csv",text:positionsCsvText()});
  if(prend("bom"))files.push({name:"bom.csv",text:bomPcbCsvText()});
  const md=prend("master")&&masterDrawingPdf(files);
  if(md)files.push({name:fabDocNum()+".pdf",data:md});
  if(prend("lisezmoi"))files.push({name:"LISEZ-MOI.txt",text:fabReadme(files,dr)});
  return {files,drill:dr};
}

/* ==========================================================================
   Dossier PCBA JLCPCB : les trois fichiers que JLCPCB demande pour fabriquer
   ET assembler, à téléverser tels quels — l'archive Gerber + perçage, la
   nomenclature (BOM) et le placement (CPL), à leurs colonnes à eux.
   ========================================================================== */
const JLC_GERBER=["cuivre","masque","pate","serigraphie","contour","percage"];
function jlcGerberFiles(){
  // .GKO répète le .GM1 : JLCPCB y verrait deux contours
  return buildFabFiles(null,k=>JLC_GERBER.includes(k)).files.filter(f=>!/\.GKO$/.test(f.name));
}
/* BOM : une ligne par pièce (valeur, empreinte, code LCSC), repères groupés.
   Le code LCSC vient du schéma (champ lcsc, ou « vendor reference » de la LIB). */
/* points de test, mires, trous de fixation : rien à poser, JLCPCB les
   listerait en « Unmatched components ». H1 est aussi un connecteur
   (header) : un trou de fixation se reconnaît à son empreinte (sans cuivre,
   ou « MountingHole »), pas au seul H */
/* un trou métallisé sans valeur (passage de fil) n'a rien à poser */
function jlcNonPose(fp){
  return fpSansCuivre(fp)||/^(TP|FID|MH)\d/i.test(fp.ref||"")||/test.?point|fiducial|mounting.?hole/i.test(fp.pkg||"")||(!fp.value&&/^trou\b/i.test(fp.pkg||""));
}
function jlcFpsAPoser(){return fabFpsMontes().filter(fp=>!jlcNonPose(fp));}
/* Le code LCSC du catalogue (colonne « vendor reference »), retrouvé par la Part Name
   ou la référence fabricant exactes : jamais par la valeur, qui donnerait la pièce d'un autre. */
function jlcCodeLib(fp,c){
  const lib=(typeof window!=="undefined"&&Array.isArray(window.CSV_LIB))?window.CSV_LIB:[];
  const k=v=>String(v||"").trim().replace(/^'/,"").toLowerCase();
  const nom=k(fp.csvPartName), mpn=k(fp.csvMpn||fp.mpn||c.mpn);
  const l=(nom&&lib.find(l=>k(l["Part Name"])===nom))||
          (mpn&&lib.find(l=>k(l["manufacturer part Number"])===mpn||k(l["Part Number"])===mpn));
  const code=l?String(l["vendor reference"]||"").trim():"";
  return /^C\d+$/i.test(code)?code.toUpperCase():"";
}
function jlcBomLignes(){
  let sch=new Map();
  try{if(typeof pcbComposantsSchema==="function")sch=pcbComposantsSchema();}catch(_){}
  const groupes=new Map();
  for(const fp of jlcFpsAPoser()){
    const c=sch.get(fp.ref)||{};
    const val=fp.value||c.value||c.mpn||"", pkg=fp.pkg||"", lcsc=String(fp.lcsc||c.lcsc||jlcCodeLib(fp,c)).trim();   // fp.lcsc : choisi par la Vérif BOM
    const k=val+"|"+pkg+"|"+lcsc;
    if(!groupes.has(k))groupes.set(k,{val,pkg,lcsc,refs:[]});
    groupes.get(k).refs.push(fp.ref);
  }
  const nat=(a,b)=>String(a).localeCompare(String(b),"fr",{numeric:true});
  const out=[...groupes.values()];
  for(const g of out)g.refs.sort(nat);
  return out.sort((a,b)=>nat(a.refs[0],b.refs[0]));
}
function jlcBomCsvText(){
  const out=["Comment,Designator,Footprint,JLCPCB Part #"];
  for(const g of jlcBomLignes())out.push([g.val,g.refs.join(","),g.pkg,g.lcsc].map(pcbCsvCell).join(","));
  return out.join("\r\n")+"\r\n";
}
/* CPL : centre de l'empreinte (origine des Gerber, Y vers le haut), face, et
   l'angle compté dans le sens anti-horaire vu de dessus comme le veut JLCPCB —
   l'éditeur, lui, tourne dans le sens horaire (fpXform, y vers le bas). */
/* Dessous, JLCPCB veut 180° − l'angle KiCad (kicad-jlcpcb-tools, « bottom angles need to be
   mirrored on Y-axis ») ; l'angle KiCad d'un boîtier dessous vaut ici 180° − rot (miroir
   gauche-droite d'fpXform contre miroir haut-bas de KiCad) : il reste rot. Avec 360 − rot,
   toute pièce dessous hors 0/180° partait retournée d'un demi-tour. */
function jlcRotation(fp){return padRot(fp.side?(fp.rot||0):360-(fp.rot||0));}
function jlcCplLignes(){
  const o=gOrigin(), rows=[["Designator","Mid X","Mid Y","Layer","Rotation"]];
  for(const fp of jlcFpsAPoser())
    rows.push([fp.ref,fmt(fp.x-o.x,4)+"mm",fmt(o.y-fp.y,4)+"mm",fp.side?"Bottom":"Top",
      String(jlcRotation(fp))]);
  return rows;
}
/* CPL au gabarit .xlsx de JLCPCB (JLCSMT_Sample_CPL) : en-tête jaune gras, cellules
   centrées à bordure fine, rotation numérique. Classeur minimal, chaînes en ligne. */
function jlcCplXlsx(){
  const esc=t=>String(t).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  const col="ABCDE", larg=[13.56,16.22,14.44,12.33,14.11];
  const rows=jlcCplLignes().map((r,i)=>'<row r="'+(i+1)+'">'+r.map((v,j)=>{
    const ref=col[j]+(i+1), st=i?2:1;
    return i&&j===4?'<c r="'+ref+'" s="2"><v>'+v+'</v></c>'
      :'<c r="'+ref+'" s="'+st+'" t="inlineStr"><is><t>'+esc(v)+'</t></is></c>';
  }).join("")+'</row>').join("");
  const X='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS='xmlns="http://schemas.openxmlformats.org/';
  const R=NS+'package/2006/relationships"', RT='http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  const al='<alignment horizontal="center" vertical="center"/>';
  const files=[
    {name:"[Content_Types].xml",text:X+'<Types '+NS+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'},
    {name:"_rels/.rels",text:X+'<Relationships '+R+'><Relationship Id="rId1" Type="'+RT+'officeDocument" Target="xl/workbook.xml"/></Relationships>'},
    {name:"xl/workbook.xml",text:X+'<workbook '+NS+'spreadsheetml/2006/main" xmlns:r="'+RT.slice(0,-1)+'"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>'},
    {name:"xl/_rels/workbook.xml.rels",text:X+'<Relationships '+R+'><Relationship Id="rId1" Type="'+RT+'worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="'+RT+'styles" Target="styles.xml"/></Relationships>'},
    {name:"xl/styles.xml",text:X+'<styleSheet '+NS+'spreadsheetml/2006/main"><fonts count="3"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font><font><sz val="11"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color auto="1"/></left><right style="thin"><color auto="1"/></right><top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">'+al+'</xf><xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">'+al+'</xf></cellXfs></styleSheet>'},
    {name:"xl/worksheets/sheet1.xml",text:X+'<worksheet '+NS+'spreadsheetml/2006/main"><cols>'+larg.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join("")+'</cols><sheetData>'+rows+'</sheetData></worksheet>'}];
  return zipOctets(files);
}
function jlcLisezMoi(base,sansCode){
  const L=["Dossier PCBA JLCPCB — "+base,"",
    "1. jlcpcb.com > Order now : téléverser "+base+"-gerber.zip (Gerber + perçage).",
    "2. Cocher « PCB Assembly », choisir la face à assembler.",
    "3. Téléverser "+base+"-BOM-JLCPCB.csv (BOM) et "+base+"-CPL-JLCPCB.xlsx (CPL).",
    "4. Vérifier l'orientation de chaque pièce dans l'aperçu de placement : le zéro",
    "   des pièces de la bibliothèque JLCPCB n'est pas toujours celui de l'empreinte.",
    "",
    "Coordonnées en mm depuis l'origine des Gerber, rotation en degrés dans le sens",
    "anti-horaire vu de dessus."];
  if(sansCode.length)L.push("","Sans code LCSC (JLCPCB ne les posera pas tant qu'aucune pièce n'est choisie) :",
    ...sansCode.map(g=>"  "+g.refs.join(",")+" — "+(g.val||"?")+" ("+(g.pkg||"?")+")"));
  return L.join("\n")+"\n";
}
/* Carte mécanique ou plaque de blindage : des vias, une zone ou des trous
   suffisent à faire un dossier, sans boîtier ni piste. */
function fabVide(){return !S.fps.length&&!S.tracks.length&&!S.vias.length&&!S.zones.length&&!(S.holes||[]).length;}
function exportJlcpcb(){
  if(fabVide()){alert("Rien à fabriquer : la carte est vide.");return null;}
  if(typeof pcbVarDepuisSchema==="function")pcbVarDepuisSchema();
  const vid=(S.variantes&&S.variantes.active)||"", sl=vid?"-"+varSlug(S.variantes,vid):"";
  const base=fabBase()+sl, sansCode=jlcBomLignes().filter(g=>!g.lcsc);
  const gerber=zipOctets(jlcGerberFiles());
  const files=[{name:base+"-gerber.zip",data:gerber},
    {name:base+"-BOM-JLCPCB.csv",text:jlcBomCsvText()},
    {name:base+"-CPL-JLCPCB.xlsx",data:jlcCplXlsx()},
    {name:"LISEZ-MOI-JLCPCB.txt",text:jlcLisezMoi(base,sansCode)}];
  const nom=pcbFile("-PCBA-JLCPCB"+sl+".zip","PCBA-JLCPCB"+sl+".zip");
  dl(zipBlob(files),nom);
  hint("Dossier JLCPCB exporté dans "+nom+" — "+jlcFpsAPoser().length+" composant(s) à placer"+
       (sansCode.length?", "+sansCode.length+" ligne(s) de BOM sans code LCSC (liste dans le LISEZ-MOI).":"."));
  return files;
}

/* L'archive ZIP (crc32, zipBlob) est dans commun/zip.js : la visionneuse
   IPC-2581 s'en sert aussi, pour le dossier mécanique. */
function exportFab(){
  if(fabVide()){
    alert("Rien à fabriquer : la carte est vide.");
    return null;
  }
  // les variantes du schéma ont pu changer depuis que la carte les a copiées
  if(typeof pcbVarDepuisSchema==="function")pcbVarDepuisSchema();
  return fabLivrer();
}
/* Le bouton « Fabrication .zip » : une case par famille de fichiers, puis
   l'export. Le choix part avec la carte, en une étape d'historique. */
function fabChoisir(){
  if(typeof document==="undefined")return;
  const m=document.createElement("div");
  m.className="modal";
  m.innerHTML='<div class="box" style="max-width:460px">'+
    '<h3>🏭 Dossier de fabrication</h3>'+
    '<p style="color:var(--txt-dim);font-size:12.5px;margin:6px 0 10px">Fichiers à mettre dans le .zip :</p>'+
    FAB_GROUPES.map(([k,t])=>'<label style="display:flex;align-items:center;gap:8px;padding:3px 0;font-size:12.5px;cursor:pointer">'+
      '<input type="checkbox" data-fab="'+k+'"'+(fabVeut(k)?" checked":"")+'> '+esc(t)+'</label>').join("")+
    '<div style="display:flex;justify-content:space-between;gap:8px;margin-top:14px">'+
    '<span><button class="tb mini" id="fabTout">Tout cocher</button></span>'+
    '<span style="display:flex;gap:8px"><button class="tb" id="fabAnnuler">Annuler</button>'+
    '<button class="tb on" id="fabExporter">Exporter le .zip</button></span>'+
    '</div></div>';
  document.body.appendChild(m);
  const cases=[...m.querySelectorAll("input[data-fab]")];
  const close=()=>m.remove();
  m.onclick=e=>{if(e.target===m)close();};
  document.getElementById("fabAnnuler").onclick=close;
  document.getElementById("fabTout").onclick=()=>cases.forEach(c=>{c.checked=true;});
  document.getElementById("fabExporter").onclick=()=>{
    const exclus=cases.filter(c=>!c.checked).map(c=>c.dataset.fab);
    if(exclus.length===FAB_GROUPES.length){alert("Cochez au moins un fichier.");return;}
    if(exclus.join()!==(S.fabExclus||[]).join()){push();S.fabExclus=exclus;touch();}
    close();
    exportFab();
  };
}
function fabLivrer(){
  const {files,drill}=buildFabFiles();
  const vid=(S.variantes&&S.variantes.active)||"";
  const sl=vid?varSlug(S.variantes,vid):"";
  const zipNom=pcbFile("-fabrication"+(sl?"-"+sl:"")+".zip","fabrication"+(sl?"-"+sl:"")+".zip");
  dl(zipBlob(files),zipNom);
  hint(files.length+" fichier(s) exportés dans "+zipNom+" — "+
       drill.holes+" trou(s), "+drill.tools+" outil(s) de perçage, "+
       S.fps.length+" empreinte(s)"+
       (vid?" — variante « "+varNom(S.variantes,vid)+" », "+(S.fps.length-fabFpsMontes().length)+" non montée(s).":"."));
  return files;
}
