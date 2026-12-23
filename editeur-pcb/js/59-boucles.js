"use strict";
/* ==========================================================================
   Éditeur PCB — boucles de courant, dans deux onglets de la Simulation
   --------------------------------------------------------------------------
   Trois boucles, dessinées sur le cuivre et chiffrées sur place, pendant qu'on
   déplace un composant :

     · DÉCOUPLAGE (PI › « Boucles de découplage ») : broche d'alimentation du
       CI → condensateur → masse → broche de masse du CI. Le chemin suit les
       pistes du net quand il existe, sinon il coupe droit (par le plan, ou pas
       encore routé).
     · VIAS (SI › « Current Return Path ») : le chevelu de `simChevelu()`
       (19-simulation.js), déjà chiffré ; ce fichier n'y ajoute que
       l'animation, la surface et les ondes.
     · PISTES (même onglet) : le net sélectionné, et son courant de retour
       dans le plan de référence, juste dessous (en haute fréquence il suit
       la piste) ; là où le plan manque, le retour est coupé.

   L'INDUCTANCE EST CELLE DU MOTEUR DE BOUCLES (rust/rf_reseau/src/boucles.rs) :
   la boucle est découpée en morceaux droits — pistes, corps de composant,
   vias —, z au-dessus du plan de référence, et L est la somme des selfs et
   mutuelles partielles (Neumann, les pistes prises avec leur largeur), plus
   celles de l'IMAGE de chaque morceau dans le plan : c'est le plan qui
   referme la boucle, et sa hauteur qui fixe L. Le calcul tourne ici, à chaque
   image, pour répondre pendant qu'on déplace la capa ; « Vérifier au serveur »
   envoie les mêmes morceaux à /api/boucles — le moteur de référence —, puis
   relance l'analyse de carte pour le verdict « decouplage » (résonance, λ/40).

   LA COPIE JS EST TENUE AU CHIFFRE PRÈS : la piste de référence vaut
   3,4661 nH dans `boucles::essais` (Rust) et dans test/essais-controles.js. Toucher l'une
   sans l'autre fait tomber un des deux essais.
   ========================================================================== */
const BCL={vias:true, pistes:true, anim:true, serveurL:null, diag:null,
           serveur:null, serveurVer:-1, cle:"", res:null, raf:0, t:-1, tDessin:0,
           cible:null}; // {type:"net"|"ref", nom} : le rail ou le composant demandé
/* L'onglet ouvert décide de ce qu'on montre : "dec" (PI), "retour" (SI). */
function bclMode(){
  if(typeof SIM==="undefined"||!SIM.ouvert)return null;
  return SIM.analyse==="decouplage"?"dec":SIM.analyse==="retour"?"retour":null;
}
/* Un rail : reconnu à son nom (+3V3, VCC, VDD…), ou rattaché à la classe
   « Alimentation » — c'est ainsi qu'on déclare un nom que rien ne trahit, et
   la règle « découplage » du serveur lit la même classe. */
function bclEstRail(net){
  if(!net||pcbNomEstMasse(net))return false;
  return pcbNomEstAlim(net)||isPower(net)||/aliment|power/i.test(className(net));
}
function bclDeclarerRail(net){
  push();
  const cl=poserClasseNet(net,"Alimentation");
  touch(); if(typeof zoneCache!=="undefined")zoneCache.clear();
  if(typeof reSync==="function")reSync();
  if(typeof buildList==="function")buildList();
  BCL.cle=""; draw();
  if(typeof hint==="function")hint("Net "+net+" rattaché à la classe "+cl.name+
    " : il compte maintenant comme rail. La classe porte aussi des règles de largeur (Règles) ; Ctrl+Z annule.");
}
const BCL_MU0_4PI=1e-7, BCL_EP_CU=0.035, BCL_RGM=0.2235; // rayon géométrique moyen d'un ruban, en part de w + t
const BCL_GL_X=[-0.9324695142031519,-0.6612093864662645,-0.2386191860831969,0.2386191860831969,0.6612093864662645,0.9324695142031519];
const BCL_GL_W=[0.17132449237917027,0.3607615730481387,0.46791393457269104,0.46791393457269104,0.3607615730481387,0.17132449237917027];

/* ligne_mom::mutuelle_partielle : deux filaments parallèles [z1,z2] et
   [z3,z4] sur des axes distants de d (m). Le signe suit le sens. */
function bclGrover(u,d){ return u*Math.asinh(u/d)-Math.sqrt(u*u+d*d); }
function bclMutPar(z1,z2,z3,z4,d){
  return BCL_MU0_4PI*(bclGrover(z4-z1,d)+bclGrover(z3-z2,d)-bclGrover(z4-z2,d)-bclGrover(z3-z1,d));
}
/* bobines::_neumann pour deux segments éloignés : Gauss-Legendre à 6 points. */
function bclNeumann(a,b){
  let s=0;
  for(let i=0;i<6;i++){
    const ta=0.5*(BCL_GL_X[i]+1), pa=a.p.map((v,k)=>v+ta*(a.q[k]-v));
    for(let j=0;j<6;j++){
      const tb=0.5*(BCL_GL_X[j]+1), pb=b.p.map((v,k)=>v+tb*(b.q[k]-v));
      s+=0.25*BCL_GL_W[i]*BCL_GL_W[j]/Math.max(Math.hypot(pa[0]-pb[0],pa[1]-pb[1],pa[2]-pb[2]),1e-9);
    }
  }
  let dot=0;for(let k=0;k<3;k++)dot+=(a.q[k]-a.p[k])*(b.q[k]-b.p[k]);
  return BCL_MU0_4PI*a.w*b.w*dot*s;
}
/* boucles::dgm : la distance géométrique moyenne de deux rubans à plat, de
   largeurs wa et wb, décalés de x à plat et de h en hauteur. */
function bclDgm(wa,wb,x,h){
  const d=Math.hypot(x,h);
  if(wa*wb<=0||d>5*(wa+wb))return d;
  const g=u=>{const d2=u*u+h*h;return d2<=0?0:(u*u-h*h)/4*Math.log(d2)-0.75*u*u+(h>0?u*h*Math.atan(u/h):0);};
  const s=(wa+wb)/2, t=(wa-wb)/2;
  return Math.exp((g(x+s)-g(x+t)-g(x-t)+g(x-s))/(wa*wb));
}
/* boucles::integrer : l'intervalle est coupé en deux tant que les moitiés ne
   redonnent pas le tout. */
function bclGauss(f,a,b){
  let s=0;for(let k=0;k<6;k++)s+=BCL_GL_W[k]*f(0.5*(a+b+(b-a)*BCL_GL_X[k]));
  return 0.5*(b-a)*s;
}
function bclIntegrer(f,a,b,tout,prof){
  const m=0.5*(a+b), g=bclGauss(f,a,m), d=bclGauss(f,m,b);
  if(!prof||Math.abs(g+d-tout)<=1e-4*Math.abs(g+d))return g+d;
  return bclIntegrer(f,a,m,g,prof-1)+bclIntegrer(f,m,b,d,prof-1);
}
function bclImage(m){ return {p:[m.p[0],m.p[1],-m.p[2]], q:[m.q[0],m.q[1],-m.q[2]], r:m.r, w:-m.w}; }
/* boucles::mutuelle : exacte le long du plus long des deux (asinh), sommée le
   long de l'autre ; la distance est celle des RUBANS, pas celle des axes. */
function bclMutuelle(a,b){
  const sous=(p,q)=>[p[0]-q[0],p[1]-q[1],p[2]-q[2]], scal=(p,q)=>p[0]*q[0]+p[1]*q[1]+p[2]*q[2];
  let ua=sous(a.q,a.p), ub=sous(b.q,b.p), la=Math.hypot(ua[0],ua[1],ua[2]), lb=Math.hypot(ub[0],ub[1],ub[2]);
  if(la<1e-12||lb<1e-12)return 0;
  if(la>lb){[a,b]=[b,a];[ua,ub]=[ub,ua];[la,lb]=[lb,la];}
  const e=ub.map(v=>v/lb), cos=scal(ua,e)/la;
  if(Math.abs(cos)<1e-9)return 0;
  const large=m=>Math.abs(m.q[2]-m.p[2])<1e-12?m.r/BCL_RGM:0;
  const wa=large(a), wb=large(b), rmin=Math.max(a.r,b.r);
  const vu=x=>{
    const v=sous(x,b.p), s=scal(v,e);
    return [s,Math.max(bclDgm(wa,wb,Math.hypot(v[0]-s*e[0],v[1]-s*e[1]),Math.abs(v[2]-s*e[2])),rmin)];
  };
  const cr=Math.hypot(ua[1]*e[2]-ua[2]*e[1],ua[2]*e[0]-ua[0]*e[2],ua[0]*e[1]-ua[1]*e[0])/la;
  if(cr<1e-9){
    const [s1,d]=vu(a.p);
    return a.w*b.w*bclMutPar(0,lb,s1,vu(a.q)[0],d);
  }
  const loin=[0,1,2].map(k=>0.5*(a.p[k]+a.q[k]-b.p[k]-b.q[k]));
  if(Math.hypot(loin[0],loin[1],loin[2])>2*(la+lb))return bclNeumann(a,b);
  const f=t=>{
    const [s,d]=vu([a.p[0]+t*ua[0],a.p[1]+t*ua[1],a.p[2]+t*ua[2]]);
    return Math.asinh((lb-s)/d)+Math.asinh(s/d);
  };
  return BCL_MU0_4PI*a.w*b.w*cos*la*bclIntegrer(f,0,1,bclGauss(f,0,1),12);
}
/* Les morceaux en mm, {a:[x,y,z], b:[x,y,z], largeur | rayon} — le format
   de /api/boucles. Rend L (H) et ses trois parts. */
function bclLBoucle(morceaux, plan){
  const ms=morceaux.map(m=>({p:m.a.map(v=>v*1e-3), q:m.b.map(v=>v*1e-3), w:1,
    r:Math.max(m.rayon>0?m.rayon:BCL_RGM*((m.largeur>0?m.largeur:0.25)+BCL_EP_CU),1e-3)*1e-3}));
  let propre=0, mutu=0, pl=0;
  for(let i=0;i<ms.length;i++){
    const a=ms[i], l=Math.hypot(a.q[0]-a.p[0],a.q[1]-a.p[1],a.q[2]-a.p[2]);
    if(l>1e-12)propre+=bclMutPar(0,l,0,l,a.r);
    /* chaque paire une fois : M(i,j) = M(j,i), l'image aussi */
    for(let j=i;j<ms.length;j++){
      const n=j===i?1:2;
      if(j!==i)mutu+=n*bclMutuelle(a,ms[j]);
      if(plan)pl+=n*bclMutuelle(a,bclImage(ms[j]));
    }
  }
  return {L:propre+mutu+pl, propre, mutu, plan:pl};
}
/* Une chaîne de points à hauteur z, en morceaux. Un point qui porte `w` donne la
   largeur du tronçon qui y arrive (bclChemin) ; les autres prennent `largeur`. */
function bclChaine(pts,z,largeur){
  const out=[];
  for(let i=1;i<pts.length;i++)
    if(Math.hypot(pts[i].x-pts[i-1].x,pts[i].y-pts[i-1].y)>1e-6)
      out.push({a:[pts[i-1].x,pts[i-1].y,z], b:[pts[i].x,pts[i].y,z], largeur:pts[i].w||largeur});
  return out;
}
/* La chaîne parcourue dans l'autre sens : la largeur reste à son tronçon. */
function bclInverse(pts){
  return pts.map((p,i)=>({x:p.x,y:p.y,w:i+1<pts.length?pts[i+1].w:undefined})).reverse();
}
/* LE CUIVRE RÉEL D'UN NET SUR UNE COUCHE : le remplissage des zones, isolements
   retirés (`zoneMask`), plus ses pastilles, pistes et vias. Rend « ce point
   est-il du cuivre ? », ou null : pas de zone de ce net ici, masque trop gros,
   ou composant en train d'être déplacé (l'analyse coûte trop cher par image). */
function bclCuivre(l,net){
  if(BCL.cuVer!==S.ver){BCL.cuVer=S.ver;BCL.cu=new Map();}
  const k=l+"|"+net;
  if(BCL.cu.has(k))return BCL.cu.get(k);
  if(!S.zones.some(z=>z.l===l&&z.net===net)||connGelee())return null;
  const M=zoneMask(l,net);
  let f=null;
  if(M){
    const a=Uint8Array.from(M.lab,v=>v?1:0);
    const poser=(x1,y1,x2,y2,dans)=>{
      for(let j=Math.max(0,Math.floor((y1-M.y)*M.res));j<=Math.min(M.H-1,Math.floor((y2-M.y)*M.res));j++)
        for(let i=Math.max(0,Math.floor((x1-M.x)*M.res));i<=Math.min(M.W-1,Math.floor((x2-M.x)*M.res));i++)
          if(dans(M.x+(i+0.5)/M.res,M.y+(j+0.5)/M.res))a[j*M.W+i]=1;
    };
    for(const t of S.tracks)if(t.l===l&&t.net===net){
      const b=trkBBox(t);poser(b.x1,b.y1,b.x2,b.y2,(x,y)=>trkDist(x,y,t)<=t.w/2);
    }
    for(const v of S.vias)if(v.net===net&&l>=v.a&&l<=v.b)
      poser(v.x-v.d/2,v.y-v.d/2,v.x+v.d/2,v.y+v.d/2,(x,y)=>Math.hypot(x-v.x,y-v.y)<=v.d/2);
    for(const fp of S.fps)for(const q of padsWorld(fp))if(q.net===net&&padLayers(fp,q).includes(l)){
      const d=Math.hypot(q.w,q.h)/2;poser(q.x-d,q.y-d,q.x+d,q.y+d,(x,y)=>padDist(x,y,q)<=0);
    }
    f=(x,y)=>{
      const i=Math.floor((x-M.x)*M.res), j=Math.floor((y-M.y)*M.res);
      return i>=0&&j>=0&&i<M.W&&j<M.H&&a[j*M.W+i]===1;
    };
  }
  BCL.cu.set(k,f);
  return f;
}
const BCL_VIA_PRES=2, BCL_VIA_LOIN=10;
/* Le via de masse qui sert une pastille, et le cuivre qui y mène (le chemin
   entre dans la boucle). Dans l'ordre : le plus proche par le cuivre réel de la
   couche, à 10 mm au plus ; à défaut, le plus proche à vol d'oiseau, à 2 mm ;
   sinon le premier atteint par les pistes du net. Rien : un via SUPPOSÉ dans la
   pastille — elle ne touche pas le plan, et le bilan le dit. */
function bclViaPres(net,pad,couche,plan,cuivre){
  const x=pad.x, y=pad.y, rv=v=>(v.drill||v.d*0.5)/2;
  const vias=S.vias.filter(v=>v.net===net&&Math.min(v.a,v.b)<=Math.min(couche,plan)&&Math.max(v.a,v.b)>=Math.max(couche,plan))
    .map(v=>({v,d:Math.hypot(v.x-x,v.y-y)})).sort((a,b)=>a.d-b.d);
  const rend=(v,chemin)=>({x:v.x,y:v.y,r:rv(v),suppose:false,chemin});
  if(cuivre){
    const pres=vias.filter(q=>q.d<=BCL_VIA_LOIN).map(q=>q.v);
    const c=pres.length?bclCheminCuivre(cuivre,pad,pres,[3,BCL_VIA_LOIN],0.2):null;
    if(c)return rend(pres[c.rang],c.pts.slice(1,-1));
  }
  /* masque absent (déplacement en cours) : la pastille posée dans la coulée la
     rejoint quand même, en ligne droite */
  const coulee=!cuivre&&S.zones.some(z=>z.l===couche&&z.net===net&&zoneContient(z,x,y));
  if(vias.length&&vias[0].d<(coulee?BCL_VIA_LOIN:BCL_VIA_PRES))return rend(vias[0].v,[]);
  const ch=vias.length?bclChemin(net,pad,vias.map(({v})=>({x:v.x,y:v.y,w:v.d,h:v.d,rot:0,shape:"circ"}))):null;
  if(ch){
    const fin=ch[ch.length-1];
    return rend(vias.reduce((m,q)=>Math.hypot(q.v.x-fin.x,q.v.y-fin.y)<Math.hypot(m.v.x-fin.x,m.v.y-fin.y)?q:m).v,ch);
  }
  return {x,y,r:0.15,suppose:true,chemin:[]};
}
/* L'aire enclose, règle pair-impair, en 400 lignes de balayage : une boucle qui
   se croise a deux lobes de sens contraires, que la formule des lacets annule. */
function bclAire(pts){
  const ys=pts.map(p=>p.y), y0=Math.min(...ys), dy=(Math.max(...ys)-y0)/400;
  let s=0;
  for(let k=0;k<400;k++){
    const y=y0+(k+0.5)*dy, xs=[];
    for(let i=0;i<pts.length;i++){
      const p=pts[i], q=pts[(i+1)%pts.length];
      if((p.y>y)!==(q.y>y))xs.push(p.x+(y-p.y)*(q.x-p.x)/(q.y-p.y));
    }
    xs.sort((a,b)=>a-b);
    for(let i=1;i<xs.length;i+=2)s+=(xs[i]-xs[i-1])*dy;
  }
  return s;
}
/* Vert, orange, rouge. Un via et son retour : sous 1 nH c'est court, au-delà
   de 3 nH le retour est loin. Une boucle de découplage, montage compris par
   la géométrie : sous 2 nH la capa colle au CI, au-delà de 5 nH elle ne
   découple plus grand-chose au-dessus de quelques dizaines de MHz. */
const BCL_SEUILS_VIA=[1e-9,3e-9], BCL_SEUILS_DEC=[2e-9,5e-9];
function bclNiveau(L,s){ s=s||BCL_SEUILS_VIA; return L<s[0]?0:(L<s[1]?1:2); }
const BCL_COUL=["#49c07a","#e0a63c","#e8564a"];

/* Le chemin le plus court par les pistes du net, d'une pastille à l'autre.
   Les nœuds sont les bouts de piste, sans la couche : un via les relie, et
   deux pistes de couches différentes qui finissent au même point sans via
   sont rares. Chaque point rend la largeur `w` de la piste qui y mène. null si le net ne relie pas les deux pastilles par des pistes.
   shortcut: un arc compte pour sa corde dans le dessin et l'aire. */
function bclChemin(net, pa, pb){ /* pb : une pastille, ou une liste (la première atteinte) */
  const pistes=S.tracks.filter(t=>t.net===net);
  if(!pistes.length)return null;
  const cle=(x,y)=>Math.round(x*1000)+","+Math.round(y*1000);
  const adj=new Map(), pos=new Map();
  const lien=(a,b,d,w)=>{(adj.get(a)||adj.set(a,[]).get(a)).push([b,d,w]);};
  for(const t of pistes){
    const a=cle(t.x1,t.y1), b=cle(t.x2,t.y2), d=trkLen(t);
    pos.set(a,{x:t.x1,y:t.y1}); pos.set(b,{x:t.x2,y:t.y2});
    lien(a,b,d,t.w); lien(b,a,d,t.w);
  }
  const dans=q=>[...pos.keys()].filter(k=>{const p=pos.get(k);return padDist(p.x,p.y,q)<=1e-3;});
  const dep=dans(pa), arr=new Set([].concat(pb).flatMap(dans));
  if(!dep.length||!arr.size)return null;
  const dd=new Map(), prec=new Map(), faits=new Set();
  for(const k of dep)dd.set(k,0);
  for(;;){                                  // Dijkstra sans tas : quelques centaines de nœuds
    let u=null,du=Infinity;
    for(const [k,d] of dd)if(!faits.has(k)&&d<du){u=k;du=d;}
    if(u===null)return null;
    if(arr.has(u)){
      const out=[];
      for(let k=u;k!=null;){const v=prec.get(k);out.unshift(Object.assign({w:v&&v.w},pos.get(k)));k=v&&v.k;}
      return out;
    }
    faits.add(u);
    for(const [v,d,w] of adj.get(u)||[])
      if(du+d<(dd.has(v)?dd.get(v):Infinity)){dd.set(v,du+d);prec.set(v,{k:u,w});}
  }
}

/* Une boucle de découplage par condensateur : sa pastille d'alimentation vers
   la broche du même rail du CI le plus proche, sa pastille de masse vers la
   broche de masse de ce CI la plus proche. */
function bclDecouplages(){
  const caps=[], cis=[];
  /* CE QUI A ÉTÉ ÉCARTÉ, ET POURQUOI : sans cela, une carte dont les rails ne
     se reconnaissent pas à leur nom ne montre rien, et rien ne dit pourquoi. */
  const diag={caps:0, sansMasse:0, inconnus:new Map(), sansCI:[], sansMasseCI:[]};
  for(const fp of S.fps){
    if(!simFpMonte(fp))continue;
    const ref=String(fp.ref||"");
    if(/^C[0-9]/i.test(ref)){
      const ps=padsWorld(fp);
      if(ps.length<2||ps.length>3)continue;
      diag.caps++;
      const g=ps.find(q=>q.net&&pcbNomEstMasse(q.net));
      if(!g){diag.sansMasse++;continue;}
      const p=ps.find(q=>q!==g&&bclEstRail(q.net));
      if(p){caps.push({fp,g,p});continue;}
      const n=ps.find(q=>q!==g&&q.net&&!pcbNomEstMasse(q.net));
      if(n)(diag.inconnus.get(n.net)||diag.inconnus.set(n.net,[]).get(n.net)).push(ref);
      else diag.sansMasse++;
    }else if(!/^(R|L|FB|J|P|CN|TP|D)[0-9]/i.test(ref))cis.push(fp);
  }
  BCL.diag=diag;
  const out=[];
  for(const c of caps){
    let ci=null, bp=null, bd=Infinity;
    for(const f of cis)for(const q of padsWorld(f))
      if(q.net===c.p.net){const d=dist(q.x,q.y,c.p.x,c.p.y);if(d<bd){bd=d;bp=q;ci=f;}}
    if(!ci){diag.sansCI.push(c.fp.ref+" ("+c.p.net+")");continue;}
    let bg=null; bd=Infinity;
    for(const q of padsWorld(ci))
      if(q.net===c.g.net){const d=dist(q.x,q.y,c.g.x,c.g.y);if(d<bd){bd=d;bg=q;}}
    if(!bg){diag.sansMasseCI.push(c.fp.ref+" → "+ci.ref+" ("+c.g.net+")");continue;}
    if(!bclVise(c.fp.ref,ci.ref,c.p.net))continue;
    const couche=c.fp.side?S.cu-1:0, cuivre=bclCuivre(couche,c.g.net);
    const aller=bclChemin(c.p.net,bp,c.p), piste=bclChemin(c.g.net,c.g,bg);
    /* sans piste de masse, la coulée de la couche ramène peut-être le courant
       sans passer par un via */
    const coulee=!piste&&cuivre&&padLayers(ci,bg).includes(couche)?bclCheminCuivre(cuivre,c.g,[bg],[3,BCL_VIA_LOIN],0.2):null;
    const retour=piste||(coulee&&coulee.pts.slice(1,-1));
    /* chaque piste du chemin porte sa largeur ; hors piste, celle de l'arrivée à la capa */
    const w=(aller&&aller[aller.length-1].w)||0.25;
    /* z : la face du cuivre côté plan, là où le courant coule en haute fréquence */
    const g=dpStripGeom(couche), z=g.h;
    /* broche VCC → piste → capa (son corps) → masse → broche GND → le CI referme */
    const tete=[{x:bp.x,y:bp.y}].concat(aller||[],[{x:c.p.x,y:c.p.y},{x:c.g.x,y:c.g.y}]);
    const k=bclPlanVoisin(couche), kv=k==null?couche:k;
    const vc=bclViaPres(c.g.net,c.g,couche,kv,cuivre), vi=bclViaPres(c.g.net,bg,couche,kv,cuivre);
    const pt=q=>({x:q.x,y:q.y});
    /* le plan ne ramène le courant que là où son cuivre passe : hors de ses
       zones dessinées, le retour se fait par la masse en ligne droite */
    const sous=g.ref>0&&bclSurPlan(couche,tete.concat(retour||[],[pt(bg)],vc.chemin,vi.chemin,[pt(vc),pt(vi)]));
    const avecPlan=g.ref>0&&sous;
    /* LA MÊME LISTE SERT AU CALCUL ET AU DESSIN : ce qui est tracé est ce qui
       est chiffré, vias compris */
    const parLePlan=(vc,vi)=>{
      const desc=tete.concat(vc.chemin,[pt(vc)]), rem=[pt(vi)].concat(bclInverse(vi.chemin),[pt(bg)]);
      return {trace:[{ou:"cu",pts:desc},{ou:"plan",pts:[pt(vc),pt(vi)]},{ou:"cu",pts:rem}], vias:[vc,vi],
        morceaux:bclChaine(desc,z,w)
          .concat([{a:[vc.x,vc.y,z],b:[vc.x,vc.y,0],rayon:vc.r},{a:[vi.x,vi.y,0],b:[vi.x,vi.y,z],rayon:vi.r}],
                  bclChaine(rem.concat([pt(bp)]),z,w))};
    };
    const parDessus=()=>{
      const l=tete.concat(retour||[],[pt(bg)]);
      return {trace:[{ou:retour?"cu":"rien",pts:l}], vias:[], morceaux:bclChaine(l.concat([pt(bp)]),z,w)};
    };
    let ch=avecPlan?parLePlan(vc,vi):parDessus(), parPiste=false;
    let Lgeo=bclLBoucle(ch.morceaux,avecPlan).L;
    /* LA MASSE SUR LA COUCHE DU CONDENSATEUR, piste directe ou coulée : le
       courant prend aussi ce chemin, au ras de l'aller, plutôt que de descendre
       au plan (sur une 2 couches, 1,5 mm plus bas). On garde le meilleur des
       deux — borne haute : les deux en parallèle font encore un peu moins. */
    if(avecPlan&&retour){
      const top=parDessus(), Lt=bclLBoucle(top.morceaux,true).L;
      if(Lt<Lgeo){ch=top;Lgeo=Lt;parPiste=true;}
    }
    const supposes=avecPlan&&!parPiste?vc.suppose+vi.suppose:0, morceaux=ch.morceaux;
    /* CE QU'UN VIA DE PLUS RAPPORTERAIT : la même boucle, avec un via au ras de
       la pastille du condensateur, puis de la broche du CI */
    const gain={};
    if(avecPlan)for(const [qui,q,v] of [["capa",c.g,vc],["ci",bg,vi]]){
      const ras={x:q.x,y:q.y,r:0.15,suppose:false,chemin:[]};
      gain[qui]={L:bclLBoucle((qui==="capa"?parLePlan(ras,vi):parLePlan(vc,ras)).morceaux,true).L,
                 d:v.suppose?null:Math.hypot(v.x-q.x,v.y-q.y)};
    }
    const pts=ch.trace.flatMap(q=>q.pts);
    const aire=bclAire(pts);
    /* L'ESL PROPRE DU BOÎTIER : celle de la LIB (modèle .sub, datasheet) quand
       la pièce y est, sinon la valeur typique de son boîtier */
    const par=typeof pcbParasitesComposant==="function"?pcbParasitesComposant(c.fp):null;
    const esl=par&&par.esl>0?par.esl:0, eslLib=bclEslLib(c.fp,par), L=Lgeo+esl;
    const C=typeof vbValeur==="function"?vbValeur(c.fp.value):null;
    const plan=n=>S.zones.some(z=>z.net===n);
    out.push({type:"dec", cle:c.fp.ref+">"+ci.ref, cap:c.fp.ref, ci:ci.ref, net:c.p.net,
              broche:bp, masse:bg, padMasse:c.g, trace:ch.trace, vias:ch.vias, gain, parCoulee:parPiste&&!piste, pts, aire, L, Lgeo, esl, eslLib, w, morceaux, plan:avecPlan, parPiste, horsPlan:g.ref>0&&!sous, z, supposes,
              f0:C>0&&L>0?1/(2*Math.PI*Math.sqrt(L*C)):null,
              aller:aller?"routé":(plan(c.p.net)?"plan":"non routé"),
              retour:piste?"routé":coulee?"coulée de masse":(plan(c.g.net)?"plan":"non routé")});
  }
  return out.sort((a,b)=>b.L-a.L);
}

/* L'ESL vient-elle de la LIB (ou de la pièce) plutôt que du boîtier ? */
function bclEslLib(fp,par){
  return !!par&&(par.provenance==="spice"||fp.esl!=null||fp.esl_nH!=null);
}
/* Les points sont-ils au-dessus du cuivre du plan voisin de la couche ? Un plan
   sans zone dessinée sur sa couche compte pour plein (rôle « plan »). */
function bclPlanVoisin(couche){
  for(let d=1;d<S.cu;d++)for(const j of [couche-d,couche+d])if(j>=0&&j<S.cu&&dpIsPlane(j))return j;
  return null;
}
function bclSurPlan(couche,pts){
  const k=bclPlanVoisin(couche);
  if(k==null)return false;
  const zs=S.zones.filter(z=>z.l===k&&z.net&&pcbNomEstMasse(z.net));
  if(!zs.length)return !S.zones.some(z=>z.l===k);
  return pts.every(p=>zs.some(z=>zoneContient(z,p.x,p.y)));
}

/* LA COUCHE DE RÉFÉRENCE D'UNE PISTE : la plus proche, au-dessus ou au-dessous,
   qui porte du cuivre de référence — un plan déclaré, ou une zone de masse,
   de la masse de référence ou d'un rail (en alternatif un plan d'alimentation
   ramène aussi le courant). Une coulée de masse importée, que rien ne déclare
   comme plan, compte donc : c'est le cuivre qui décide, pas le rôle de la
   couche. Le retour reste sur CETTE couche : sous une fente, il ne saute pas
   au plan suivant — il faudrait des vias de couture ou des condensateurs pour
   le faire passer —, il contourne. */
function bclZonesRef(k,refs){
  return S.zones.filter(z=>z.l===k&&z.net&&(pcbNomEstMasse(z.net)||refs.has(z.net)||bclEstRail(z.net)));
}
function bclCoucheRef(couche,refs){
  for(let d=1;d<S.cu;d++)for(const k of [couche+d,couche-d])
    if(k>=0&&k<S.cu&&(dpIsPlane(k)||bclZonesRef(k,refs).length))return k;
  return null;
}
/* Le net du cuivre de référence sous (x, y) sur la couche k, ou null. Un plan
   déclaré sans zone dessinée compte pour plein. */
function bclRefSous(k,x,y,refs){
  if(k==null)return null;
  const zs=bclZonesRef(k,refs), z=zs.find(z=>zoneContient(z,x,y));
  if(z)return {k,net:z.net};
  if(!zs.length&&dpIsPlane(k)&&!S.zones.some(z=>z.l===k))return {k,net:S.cuL&&S.cuL[k]&&S.cuL[k].net||""};
  return null;
}
/* --------------------------------------------------------------------------
   QUI PILOTE LE NET : le sens du courant en dépend. Dans l'ordre :
     1. le choix fait à la main, gardé avec la carte (S.pilotes, net → « U2.5 ») ;
     2. le type de broche saisi dans le schéma (ERC : out, tri, oc…) ;
     3. le nom de la broche venu du schéma (TX, DO, SO, MOSI, SPI1_SCK… pilotent ;
        RX, DI, SI, MISO côté maître, SCK nu côté esclave écoutent) ;
   sinon le sens reste conventionnel, et l'étiquette le dit.
   -------------------------------------------------------------------------- */
const BCL_SORTIE=/^(OUT\w*|\w+_OUT\d*|TXD?\d*|\w+_TXD?\d*|DOUT\w*|DO\d?|SDO\w*|SO\d?|Q\d*|CLKOUT\w*|MCO\d*|\w*MOSI\w*|(\w+_)(SCK|SCLK|CLK|NSS|CS\d*|SS)\d*|PWM\w*)$/;
const BCL_ENTREE=/^(IN\d*|\w+_IN\d*|RXD?\d*|\w+_RXD?\d*|DIN\w*|DI\d?|SDI\w*|SI\d?|CLKIN\w*|\w*MISO\w*|SCK|SCLK|CLK|NSS|CS\d*|SS|RESET|RST|EN|ENABLE)$/;
const BCL_TYPES_PILOTES={out:3,pwr_out:3,tri:2,oc:2,bidir:1};
function bclTypesSchema(){
  /* les types de broches saisis dans le schéma, par repère : pinTypes y est
     rangé comme pinNames (patte moins un), sauf quand un pinMap renumérote */
  if(BCL.typesVer===S.ver&&BCL.types)return BCL.types;
  const m=new Map(), doc=typeof pcbSchemaDoc==="function"?pcbSchemaDoc():null;
  for(const pg of doc?(Array.isArray(doc.pages)?doc.pages:[doc]):[])
    for(const c of Array.isArray(pg.comps)?pg.comps:[])
      if(c&&c.ref&&Array.isArray(c.pinTypes)&&!Array.isArray(c.pinMap))m.set(c.ref,c.pinTypes);
  BCL.types=m; BCL.typesVer=S.ver;
  return m;
}
function bclNomsSchema(){
  if(BCL.nomsVer===S.ver&&BCL.noms)return BCL.noms;
  BCL.noms=typeof pcbComposantsSchema==="function"?pcbComposantsSchema():new Map(); BCL.nomsVer=S.ver;
  return BCL.noms;
}
/* Les pastilles du net, chacune avec son nom de broche et ce qu'on en devine. */
function bclPastillesNet(net){
  const noms=bclNomsSchema(), types=bclTypesSchema(), out=[];
  for(const fp of S.fps){
    if(typeof simFpMonte==="function"&&!simFpMonte(fp))continue;
    for(const q of padsWorld(fp)){
      if(q.net!==net)continue;
      const nom=typeof pcbNomPatte==="function"?pcbNomPatte(noms.get(fp.ref),q):"";
      const t=(types.get(fp.ref)||[])[(+q.n)-1]||"";
      const n=String(nom).replace(/^[~\/!]+/,"").replace(/^n(?=[A-Z])/,"").toUpperCase();
      let score=0, pourquoi="";
      if(BCL_TYPES_PILOTES[t]){score=10*BCL_TYPES_PILOTES[t];pourquoi="type "+t+" au schéma";}
      else if(t==="in"||t==="pwr_in"){score=-10;pourquoi="type "+t+" au schéma";}
      else if(n&&BCL_SORTIE.test(n)){score=5;pourquoi="broche "+nom;}
      else if(n&&BCL_ENTREE.test(n)){score=-5;pourquoi="broche "+nom;}
      out.push({fp,q,id:fp.ref+"."+q.n,nom,score,pourquoi});
    }
  }
  return out;
}
function bclPilote(net){
  const ps=bclPastillesNet(net);
  const choisi=S.pilotes&&S.pilotes[net], m=choisi&&ps.find(p=>p.id===choisi);
  if(m)return {p:m,source:"choisi"};
  const tri=ps.slice().sort((a,b)=>b.score-a.score);
  /* deviné seulement quand une pastille se détache : deux candidates à égalité
     ne disent rien du sens */
  if(tri.length&&tri[0].score>0&&!(tri[1]&&tri[1].score===tri[0].score))return {p:tri[0],source:"deviné"};
  return {p:null,source:"supposé"};
}
function bclChoisirPilote(net,id){
  push();
  S.pilotes=Object.assign({},S.pilotes||{});
  if(id)S.pilotes[net]=id;else delete S.pilotes[net];
  touch(); BCL.cle=""; draw();
}

/* --------------------------------------------------------------------------
   LE DÉTOUR D'UN RETOUR COUPÉ : sous une fente, le courant de retour ne
   traverse pas ; il longe le bord du cuivre de référence jusqu'à retrouver
   la piste de l'autre côté. Son chemin est le plus court dans ce cuivre, sur
   une grille (Dijkstra, 8 voisins), dans une fenêtre qui s'élargit jusqu'à
   40 mm autour de la fente ; puis on tend le fil (on saute les points qu'une
   ligne droite dans le cuivre permet d'éviter).
   shortcut: le plus court chemin approche celui de moindre inductance (le
   retour colle au bord de la fente côté piste) ; les vias de couture et les
   condensateurs vers un autre plan ne sont pas cherchés comme raccourcis.
   -------------------------------------------------------------------------- */
function bclDetour(k,refs,pa,pb){
  const zs=bclZonesRef(k,refs), plein=!zs.length&&dpIsPlane(k)&&!S.zones.some(z=>z.l===k);
  const dans=(x,y)=>plein||zs.some(z=>zoneContient(z,x,y));
  const d0=Math.hypot(pb.x-pa.x,pb.y-pa.y);
  return bclCheminCuivre(dans,pa,[pb],[Math.max(3,d0),Math.max(10,3*d0),40],0.5);
}
/* Le plus court chemin dans le cuivre `dans(x,y)`, de pa au premier atteint des
   points pbs (son rang dans `rang`), fenêtre élargie selon `marges`, pas de la
   grille borné par pasMax : plus large qu'un isolement, il sauterait par-dessus. */
function bclCheminCuivre(dans,pa,pbs,marges,pasMax){
  const xs=[pa,...pbs].map(p=>p.x), ys=[pa,...pbs].map(p=>p.y);
  const xa=Math.min(...xs), xb=Math.max(...xs), ya=Math.min(...ys), yb=Math.max(...ys);
  const d0=Math.hypot(xb-xa,yb-ya);
  for(const marge of marges){
    const g=Math.max(0.15,Math.min(pasMax,(d0+2*marge)/160));
    const x0=xa-marge, y0=ya-marge;
    const nx=Math.ceil((xb-xa+2*marge)/g)+1, ny=Math.ceil((yb-ya+2*marge)/g)+1;
    const ok=new Uint8Array(nx*ny);
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)ok[j*nx+i]=dans(x0+i*g,y0+j*g)?1:0;
    /* départ et arrivée : la cellule de cuivre la plus proche du point */
    const proche=p=>{
      let best=-1,bd=Infinity;
      const ci=Math.round((p.x-x0)/g), cj=Math.round((p.y-y0)/g), r=Math.ceil(1.5/g);
      for(let j=Math.max(0,cj-r);j<=Math.min(ny-1,cj+r);j++)for(let i=Math.max(0,ci-r);i<=Math.min(nx-1,ci+r);i++)
        if(ok[j*nx+i]){const d=(i-ci)**2+(j-cj)**2;if(d<bd){bd=d;best=j*nx+i;}}
      return best;
    };
    const a=proche(pa), fins=new Map();
    pbs.forEach((p,i)=>{const q=proche(p);if(q>=0&&!fins.has(q))fins.set(q,i);});
    if(a<0||!fins.size)return null;
    let b=-1;
    const dist=new Float64Array(nx*ny).fill(Infinity), prec=new Int32Array(nx*ny).fill(-1);
    const tas=[];                                   // tas binaire de [d, cellule]
    const pousser=e=>{tas.push(e);let i=tas.length-1;while(i>0){const p=(i-1)>>1;if(tas[p][0]<=tas[i][0])break;[tas[p],tas[i]]=[tas[i],tas[p]];i=p;}};
    const tirer=()=>{const t=tas[0],f=tas.pop();if(tas.length){tas[0]=f;let i=0;for(;;){const l=2*i+1,r=l+1;let m=i;
      if(l<tas.length&&tas[l][0]<tas[m][0])m=l;if(r<tas.length&&tas[r][0]<tas[m][0])m=r;if(m===i)break;[tas[m],tas[i]]=[tas[i],tas[m]];i=m;}}return t;};
    dist[a]=0; pousser([0,a]);
    const V=[[1,0,1],[-1,0,1],[0,1,1],[0,-1,1],[1,1,Math.SQRT2],[1,-1,Math.SQRT2],[-1,1,Math.SQRT2],[-1,-1,Math.SQRT2]];
    while(tas.length){
      const [d,u]=tirer();
      if(fins.has(u)){b=u;break;}
      if(d>dist[u])continue;
      const ui=u%nx, uj=(u/nx)|0;
      for(const [di,dj,c] of V){
        const i=ui+di, j=uj+dj;
        if(i<0||j<0||i>=nx||j>=ny)continue;
        const v=j*nx+i;
        if(!ok[v]||(di&&dj&&!(ok[uj*nx+i]&&ok[j*nx+ui])))continue;   // pas de coin coupé
        const nd=d+c*g;
        if(nd<dist[v]){dist[v]=nd;prec[v]=u;pousser([nd,v]);}
      }
    }
    if(b<0)continue;                 // fenêtre trop étroite : on élargit
    const pts=[];
    for(let u=b;u>=0;u=prec[u])pts.unshift({x:x0+(u%nx)*g,y:y0+((u/nx)|0)*g});
    /* tendre le fil */
    const droit=(p,q)=>{const n=Math.ceil(Math.hypot(q.x-p.x,q.y-p.y)/(g/2));
      for(let i=1;i<n;i++)if(!dans(p.x+(q.x-p.x)*i/n,p.y+(q.y-p.y)*i/n))return false;return true;};
    const tendu=[pts[0]];
    for(let i=0;i<pts.length-1;){
      let j=pts.length-1;
      while(j>i+1&&!droit(pts[i],pts[j]))j--;
      tendu.push(pts[j]); i=j;
    }
    let long=0;
    for(let i=1;i<tendu.length;i++)long+=Math.hypot(tendu[i].x-tendu[i-1].x,tendu[i].y-tendu[i-1].y);
    return {pts:tendu,long,rang:fins.get(b)};
  }
  return null;
}

/* Les 80 % du courant de retour tiennent dans ±3h de part et d'autre de
   l'axe de la piste : la densité sous un microruban va comme 1/(1+(x/h)²),
   et (2/π)·atan(3) = 0,795. */
const BCL_ETALEMENT=3;

/* LE NET SÉLECTIONNÉ, MIS BOUT À BOUT, ET SON RETOUR DANS LE PLAN. Les tronçons
   s'orientent depuis un bout libre — sans pilote connu, le sens du courant
   est conventionnel —, et chacun se découpe tous les 0,5 mm en morceaux
   « sous plan » ou non. Le retour en haute fréquence suit la piste, juste
   dessous ; là où le plan manque (fente, bord de coulée), il est coupé et
   cherche un détour : la boucle s'ouvre et rayonne. */
function bclPistes(pistes){ // sans argument : la sélection
  const refs=simRefSet(), parNet=new Map();
  for(const t of pistes||S.sel.tracks){
    if(refs.has(t.net)||!(trkLen(t)>0))continue;
    const n=t.net||"";
    (parNet.get(n)||parNet.set(n,[]).get(n)).push(t);
  }
  const cle=(x,y)=>Math.round(x*1000)+","+Math.round(y*1000), out=[];
  for(const [net,ts] of parNet){
    const adj=new Map();
    for(const t of ts)for(const k of [cle(t.x1,t.y1),cle(t.x2,t.y2)])(adj.get(k)||adj.set(k,[]).get(k)).push(t);
    const faits=new Set(), troncons=[], amene=new Map(); // bout de piste → {x: le tronçon qui y mène, d: la longueur depuis le départ}
    /* LE SENS : depuis la pastille du pilote quand on le connaît (le bout de
       piste le plus proche d'elle), sinon depuis un bout libre */
    const pil=bclPilote(net);
    let depPil=null;
    if(pil.p){
      let bd=Infinity;
      for(const k of adj.keys()){const [x,y]=k.split(",").map(v=>v/1000), d=Math.hypot(x-pil.p.q.x,y-pil.p.q.y);if(d<bd){bd=d;depPil=k;}}
    }
    const departs=(depPil?[depPil]:[]).concat([...adj.keys()].filter(k=>adj.get(k).length===1),[...adj.keys()]);
    for(const k0 of departs){
      const file=[k0];
      if(!amene.has(k0))amene.set(k0,{x:null,d:0});
      while(file.length){
        const k=file.shift();
        for(const t of adj.get(k)){
          if(faits.has(t))continue; faits.add(t);
          const avant=cle(t.x1,t.y1)===k;
          const a=avant?{x:t.x1,y:t.y1}:{x:t.x2,y:t.y2}, b=avant?{x:t.x2,y:t.y2}:{x:t.x1,y:t.y1};
          /* les morceaux sous plan, tous les 0,5 mm au plus */
          const len=trkLen(t), n=Math.min(200,Math.max(1,Math.ceil(len/0.5))), parts=[], kRef=bclCoucheRef(t.l,refs);
          for(let i=0;i<n;i++){
            const f0=i/n, f1=(i+1)/n, fm=(f0+f1)/2;
            const r=bclRefSous(kRef,a.x+(b.x-a.x)*fm,a.y+(b.y-a.y)*fm,refs);
            const q={a:{x:a.x+(b.x-a.x)*f0,y:a.y+(b.y-a.y)*f0},b:{x:a.x+(b.x-a.x)*f1,y:a.y+(b.y-a.y)*f1},ref:r};
            const der=parts[parts.length-1];
            if(der&&(der.ref&&der.ref.k)===(r&&r.k))der.b=q.b;else parts.push(q);
          }
          for(const q of parts)q.h=q.ref?dpDiBetween(t.l,q.ref.k).t:0;
          const x={t,a,b,len,parts,kRef}, kb=cle(b.x,b.y);
          troncons.push(x);
          if(!amene.has(kb))amene.set(kb,{x,d:amene.get(k).d+len});
          file.push(kb);
        }
      }
    }
    const long=troncons.reduce((s,x)=>s+x.len,0);
    let sans=0, hMoy=0, sous=0;
    const couches=new Map();
    for(const x of troncons)for(const q of x.parts){
      const l=Math.hypot(q.b.x-q.a.x,q.b.y-q.a.y);
      if(!q.ref){sans+=l;continue;}
      sous+=l; hMoy+=q.h*l;
      const c=cuLabel(q.ref.k,S.cu)+(q.ref.net?" ("+q.ref.net+")":"");
      couches.set(c,(couches.get(c)||0)+l);
    }
    hMoy=sous>0?hMoy/sous:0;
    /* L DE LA LIAISON : du départ au bout le plus loin, à leur hauteur au-dessus
       du plan, fermés aux deux bouts par une descente au plan. Un net en T n'est
       pas une chaîne : ses branches ne portent pas le même courant l'une après
       l'autre. Seulement si le plan est sous toute la piste : sinon la boucle
       n'est plus fermée par lui. */
    let L=0, morceaux=[], chemin=[];
    if(troncons.length&&!(sans>0.05)){
      let loin=[...amene.values()].reduce((m,q)=>q.d>m.d?q:m);
      for(;loin.x;loin=amene.get(cle(loin.x.a.x,loin.x.a.y)))chemin.unshift(loin.x);
      morceaux=chemin.map(x=>({a:[x.a.x,x.a.y,hMoy],b:[x.b.x,x.b.y,hMoy],largeur:x.t.w}));
      const deb=chemin[0].a, fin=chemin[chemin.length-1].b;
      morceaux.unshift({a:[deb.x,deb.y,0],b:[deb.x,deb.y,hMoy],rayon:0.15});
      morceaux.push({a:[fin.x,fin.y,hMoy],b:[fin.x,fin.y,0],rayon:0.15});
      L=bclLBoucle(morceaux,true).L;
    }
    /* LES COUPURES, le long du net dans l'ordre du courant : un morceau sans
       plan, ou plusieurs qui se suivent, d'un point couvert au suivant. Pour
       chacune, le détour du retour et la boucle qu'il ouvre. */
    const coupures=[];
    let ouverte=null, dernier=null;
    for(const x of troncons){
      const suite=dernier&&Math.hypot(x.a.x-dernier.x,x.a.y-dernier.y)<1e-6;
      if(ouverte&&!suite){ouverte.fin=null;coupures.push(ouverte);ouverte=null;}
      for(const q of x.parts){
        if(!q.ref){
          if(!ouverte)ouverte={debut:q.a,signal:[q.a],fin:null,k:x.kRef,l:x.t.l,w:x.t.w};
          ouverte.signal.push(q.b);
        }else if(ouverte){ouverte.fin=q.a;coupures.push(ouverte);ouverte=null;}
      }
      dernier=x.b;
    }
    if(ouverte)coupures.push(ouverte);
    for(const cp of coupures){
      /* une coupure qui touche un bout du net n'a pas d'autre rive à rejoindre */
      const auBout=cp.fin==null||!troncons.some(x=>x.parts.some(q=>q.ref&&Math.hypot(q.b.x-cp.debut.x,q.b.y-cp.debut.y)<1e-6));
      cp.long=0;
      for(let i=1;i<cp.signal.length;i++)cp.long+=Math.hypot(cp.signal[i].x-cp.signal[i-1].x,cp.signal[i].y-cp.signal[i-1].y);
      cp.detour=(!auBout&&cp.k!=null)?bclDetour(cp.k,refs,cp.debut,cp.fin):null;
      cp.auBout=auBout;
      if(cp.detour){
        /* la boucle ouverte : le signal au-dessus de la fente, à sa hauteur,
           et le retour qui revient par le détour, dans le plan. Sans image :
           là, le plan ne la referme pas. */
        const h=dpDiBetween(cp.l,cp.k).t;
        const m=bclChaine(cp.signal,h,cp.w).concat(
          [{a:[cp.fin.x,cp.fin.y,h],b:[cp.fin.x,cp.fin.y,0],rayon:0.15}],
          bclChaine(cp.detour.pts.slice().reverse(),0,0.5),
          [{a:[cp.debut.x,cp.debut.y,0],b:[cp.debut.x,cp.debut.y,h],rayon:0.15}]);
        cp.L=bclLBoucle(m,false).L;
        cp.aire=bclAire(cp.signal.concat(cp.detour.pts.slice().reverse()));
      }
    }
    const plusLong=troncons.reduce((m,x)=>x.len>m.len?x:m,troncons[0]);
    out.push({type:"piste", cle:"piste:"+net, net, troncons, len:long, h:hMoy, sans, sous, coupures,
              pilote:pil,
              ref:[...couches].sort((p,q)=>q[1]-p[1]).map(c=>c[0]).join(" + "),
              plan:sous>0&&!(sans>0.05), morceaux, L, branches:chemin.length>0&&chemin.length<troncons.length,
              milieu:{x:(plusLong.a.x+plusLong.b.x)/2,y:(plusLong.a.y+plusLong.b.y)/2}});
  }
  return out;
}

/* --------------------------------------------------------------------------
   LA CIBLE : un net ou un composant, et l'outil choisit l'analyse. Un rail
   ouvre ses boucles de découplage, un signal son retour dans le plan, un
   composant les deux : ses condensateurs, et le bilan de chacun de ses signaux.
   -------------------------------------------------------------------------- */
function bclVise(capa,ci,net){
  const c=BCL.cible;
  return !c||(c.type==="net"?c.nom===net:c.nom===capa||c.nom===ci);
}
function bclEstSignal(net){ return !!net&&!pcbNomEstMasse(net)&&!bclEstRail(net); }
function bclNets(){
  const n=new Set();
  for(const f of S.fps)for(const q of padsWorld(f))if(q.net)n.add(q.net);
  for(const t of S.tracks)if(t.net)n.add(t.net);
  return [...n].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
}
function bclOnglet(analyse){
  SIM.famille=analyse==="retour"?"si":"pi"; SIM.analyse=analyse;
  simPoser();
}
/* Rend faux, avec la raison dans la barre d'état, quand rien ne correspond. */
function bclCibler(texte){
  const nom=String(texte||"").trim(), bas=nom.toLowerCase();
  if(!nom){BCL.cible=null;BCL.cle="";bclCalcul();draw();return true;}
  const fp=S.fps.find(f=>String(f.ref||"").toLowerCase()===bas);
  const net=fp?null:bclNets().find(n=>n.toLowerCase()===bas);
  if(!fp&&!net){hint("Ni net ni composant « "+nom+" » sur cette carte.");return false;}
  if(net&&pcbNomEstMasse(net)){
    hint(net+" est la masse : c'est le retour lui-même. Choisissez un signal, une alimentation ou un composant.");
    return false;
  }
  if(fp||bclEstRail(net)){
    BCL.cible={type:fp?"ref":"net",nom:fp?fp.ref:net};
    bclOnglet("decouplage"); draw();
    return true;
  }
  BCL.cible=null;
  bclOnglet("retour");
  selectNetRouting(net);
  BCL.cle=""; bclCalcul();
  if(S.sel.tracks.size)simGo();
  return true;
}
/* Ce qui est sélectionné sur la carte, comme cible. */
function bclCiblerSelection(){
  const f=[...S.sel.fps][0], o=[...S.sel.tracks,...S.sel.vias,...S.sel.zones][0];
  const fp=f&&typeof f!=="object"?S.fps.find(q=>q.id===f):f;
  if(fp)return bclCibler(fp.ref);
  if(o&&o.net)return bclCibler(o.net);
  hint("Sélectionnez d'abord une piste, un via ou un composant sur la carte.");
  return false;
}

/* --------------------------------------------------------------------------
   LE BILAN : une ligne par boucle ou par signal, {niv:0|1|2, titre, conseil}.
   -------------------------------------------------------------------------- */
const BCL_VIA_SIGNAL=1.8; // mm, le rayon « optimal » du chevelu
function bclBilanBoucle(b){
  const masse=b.padMasse.net, conseils=[], nh=v=>bclNb((v+b.esl)*1e9,2)+" nH";
  let niv=bclNiveau(b.Lgeo,BCL_SEUILS_DEC);
  if(b.supposes){
    niv=Math.max(niv,1);
    if(b.vias[0].suppose)conseils.push("ajouter un via "+masse+" contre "+b.cap+" : sa masse ne rejoint aucun via, le calcul en suppose un");
    if(b.vias[1].suppose)conseils.push("ajouter un via "+masse+" contre la broche "+b.masse.n+" de "+b.ci+" : aucun n'est relié, le calcul en suppose un");
  }
  /* le via de plus qui rapporte le plus, s'il fait gagner 10 % */
  const g=[["capa",b.cap],["ci","la broche "+b.masse.n+" de "+b.ci]].map(([k,ou])=>Object.assign({ou},b.gain[k]))
    .filter(q=>q.d!=null&&(b.Lgeo-q.L)/b.L>0.1).sort((x,y)=>x.L-y.L)[0];
  if(g)conseils.push("ajouter un via "+masse+" contre "+g.ou+" (le plus proche que son cuivre atteint est à "+bclNb(g.d,2)+" mm) : ≈ "+nh(g.L)+" au lieu de "+nh(b.Lgeo));
  if(b.horsPlan)conseils.push("prolonger le plan "+masse+" sous la boucle : elle en sort");
  if(b.aller==="non routé")conseils.push("relier "+b.cap+" à "+b.ci+" : le rail n'est pas routé entre eux");
  if(niv>0&&!conseils.length)conseils.push("rapprocher "+b.cap+" de "+b.ci+", ou élargir sa liaison");
  return {niv,titre:b.cap+" → "+b.ci+" ("+b.net+") : "+bclNb(b.L*1e9,2)+" nH",conseil:conseils.join(" ; ")};
}
function bclBilanSignal(net,pistes,vias){
  const p=bclPistes(pistes).find(q=>q.net===net), conseils=[], faits=[];
  let niv=0;
  const pire=n=>{niv=Math.max(niv,n);};
  if(p&&p.sans>0.05){
    pire(2); faits.push(bclNb(p.sans,1)+" mm sans plan dessous");
    conseils.push("faire passer la piste au-dessus d'un plan plein, ou refermer la fente");
  }
  const gs=vias.map(simVoisinageVia), n=l=>l.length+" via"+(l.length>1?"s":"");
  const vides=gs.filter(g=>g.sansCuivre.length), change=gs.filter(g=>!g.sansCuivre.length&&g.change);
  const seuls=gs.filter(g=>!g.sansCuivre.length&&!g.change&&g.seul);
  const loin=gs.filter(g=>!g.sansCuivre.length&&!g.change&&!g.seul&&g.retenus[0]&&g.retenus[0].distance>BCL_VIA_SIGNAL);
  if(vides.length){
    pire(2); faits.push(n(vides)+" sans plan de référence");
    conseils.push("étendre le plan sous ces vias");
  }
  if(change.length){
    pire(2);
    const g=change[0], noms=l=>[...new Set(l.map(i=>simNetPlanEn(i,g.via.x,g.via.y)).filter(Boolean))].join("/");
    const a=noms(g.plansDep), b=noms(g.plansArr);
    const pont=g.ponts.reduce((m,q)=>{const d=Math.hypot(q.x-g.via.x,q.y-g.via.y);return !m||d<m.d?{d,r:q.repere}:m;},null);
    faits.push(n(change)+" sans retour direct ("+a+" → "+b+")");
    conseils.push("poser un condensateur "+a+"/"+b+" contre ces vias"+(pont?" (le plus proche, "+pont.r+", est à "+bclNb(pont.d,2)+" mm)":"")+
      ", ou garder la piste sur une couche au-dessus de "+a);
  }
  if(seuls.length){
    pire(2); faits.push(n(seuls)+" sans via de masse");
    conseils.push("ajouter un via de masse à moins de "+bclNb(BCL_VIA_SIGNAL,1)+" mm");
  }
  if(loin.length){
    pire(1); faits.push(n(loin)+" au retour éloigné ("+bclNb(loin[0].retenus[0].distance,2)+" mm)");
    conseils.push("rapprocher un via de masse à moins de "+bclNb(BCL_VIA_SIGNAL,1)+" mm");
  }
  return {niv,net,titre:net+" : "+(faits.join(", ")||"retour continu"+(p&&p.ref?" sur "+p.ref:"")),conseil:conseils.join(" ; ")};
}
function bclBilan(){
  const r=BCL.res||{dec:[],pistes:[]}, out=[];
  if(bclMode()==="retour"){
    const nets=new Set([...S.sel.tracks,...S.sel.vias].map(o=>o.net).filter(bclEstSignal));
    for(const n of nets)out.push(bclBilanSignal(n,[...S.sel.tracks].filter(t=>t.net===n),[...S.sel.vias].filter(v=>v.net===n)));
  }else{
    out.push(...r.dec.map(bclBilanBoucle));
    const fp=BCL.cible&&BCL.cible.type==="ref"&&S.fps.find(f=>f.ref===BCL.cible.nom);
    if(fp)for(const n of new Set(padsWorld(fp).map(q=>q.net).filter(bclEstSignal))){
      const g=netTracks(n);
      if(g.tracks.length)out.push(bclBilanSignal(n,g.tracks,g.vias));
    }
  }
  return out.sort((a,b)=>b.niv-a.niv);
}
const BCL_BILAN_MAX=6;
function bclBilanHtml(l){
  if(!l.length)return '<p class="simNote">'+(bclMode()==="retour"
    ?"Choisissez un signal, une alimentation ou un composant : le reste est automatique."
    :"Aucune boucle de découplage à montrer"+(BCL.cible?" pour "+esc(BCL.cible.nom):"")+" : le constat, dans Résultats, dit pourquoi.")+"</p>";
  const ligne=b=>'<li class="bclN'+b.niv+'"'+(b.net&&bclMode()==="dec"?' data-bcl-net="'+esc(b.net)+'" title="Voir le retour de ce signal"':"")+"><b>"+esc(b.titre)+"</b>"+
    (b.conseil?"<small>"+esc(b.conseil)+"</small>":"")+"</li>";
  const n=l.filter(b=>b.niv===2).length, m=l.filter(b=>b.niv===1).length;
  return '<p class="simVerdict '+(n?"dehors":m?"vigilance":"dedans")+'">'+
    (n?n+" à corriger":"")+(n&&m?", ":"")+(m?m+" à améliorer":"")+(n||m?"":"Rien à corriger")+"</p>"+
    '<ul class="bclListe">'+l.slice(0,BCL_BILAN_MAX).map(ligne).join("")+"</ul>"+
    (l.length>BCL_BILAN_MAX?'<details><summary>'+(l.length-BCL_BILAN_MAX)+' de plus</summary><ul class="bclListe">'+l.slice(BCL_BILAN_MAX).map(ligne).join("")+"</ul></details>":"");
}
function bclBilanEcrire(){
  const el=typeof document!=="undefined"&&document.getElementById("bclBilan");
  if(!el||!BCL.res)return;
  el.innerHTML=bclBilanHtml(bclBilan());
  for(const li of el.querySelectorAll("[data-bcl-net]"))li.onclick=function(){bclCibler(this.dataset.bclNet);};
  const ch=document.getElementById("bclCible");
  if(ch&&document.activeElement!==ch)
    ch.value=bclMode()==="dec"?(BCL.cible?BCL.cible.nom:""):(BCL.res.pistes.length===1?BCL.res.pistes[0].net:"");
}
function bclCiblePoser(){
  const el=typeof document!=="undefined"&&document.getElementById("bclCibleBox");
  if(!el)return;
  el.innerHTML='<div class="pnl-bar simBarFixe"><input type="search" class="simChamp simTxt" id="bclCible" list="bclCibles" autocomplete="off" '+
    'placeholder="Net ou composant : VCC, SPI_CS, U1…" aria-label="Net ou composant à analyser" title="Un rail montre ses condensateurs, un signal son retour, un composant les deux">'+
    '<datalist id="bclCibles">'+S.fps.map(f=>f.ref).filter(Boolean).concat(bclNets().filter(n=>!pcbNomEstMasse(n)))
      .map(n=>'<option value="'+esc(n)+'"></option>').join("")+"</datalist>"+
    '<button class="tb mini" id="bclCibleSel" title="Analyser ce qui est sélectionné sur la carte">Sélection</button></div>'+
    '<div id="bclBilan"></div>';
  const ch=document.getElementById("bclCible"), sel=document.getElementById("bclCibleSel");
  if(ch)ch.onchange=function(){this.blur();bclCibler(this.value);};
  if(sel)sel.onclick=bclCiblerSelection;
}

/* Le calcul, une fois par état de la carte et de la sélection : paint() passe
   ici à chaque image de l'animation. */
function bclCalcul(){
  const m=bclMode();
  const ids=s=>[...s].map(o=>o.id).join(",");
  const cle=[S.ver,ids(S.sel.tracks),ids(S.sel.vias),m,BCL.pistes,BCL.cible?BCL.cible.nom:"",connGelee(),(typeof simRefSet==="function"?[...simRefSet()].join(","):"")].join("|");
  if(BCL.cle===cle&&BCL.res)return BCL.res;
  BCL.cle=cle;
  BCL.res={dec:m==="dec"?padsFiges(bclDecouplages):[], pistes:m==="retour"&&BCL.pistes?bclPistes():[]};
  bclTableEcrire(); bclPiloteEcrire(); bclBilanEcrire();
  return BCL.res;
}
function bclActif(){
  return bclMode()!=null;
}

/* --------------------------------------------------------------------------
   LE DESSIN — dans le repère du monde, après le chevelu (03-render.js).
   -------------------------------------------------------------------------- */
function bclTemps(){ return (typeof performance!=="undefined"?performance.now():Date.now())/1000; }

/* Le courant qui avance : un trait lumineux en tirets qui défilent. */
function bclFlux(c,pts,coul,ep,t,ferme,trait){
  const p1=px(1);
  c.save();
  c.lineJoin="round"; c.lineCap="round";
  c.strokeStyle=coul; c.globalAlpha=0.35; c.lineWidth=ep+p1*6;
  c.beginPath(); pts.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y)); if(ferme)c.closePath();
  c.stroke();
  c.globalAlpha=1; c.lineWidth=ep; c.setLineDash([p1*10,p1*8]);
  c.lineDashOffset=BCL.anim?-t*p1*40:0;
  c.strokeStyle=trait||"#ffffff"; c.stroke();
  c.restore();
}
/* Les ondes de champ : trois cercles qui partent du centre d'une grande
   boucle. Plus la boucle est grande, plus elles portent loin. */
function bclOndes(c,ctr,R,coul,t){
  const p1=px(1);
  c.save(); c.strokeStyle=coul;
  for(let k=0;k<3;k++){
    const f=BCL.anim?((t*0.6+k/3)%1):(k+1)/4;
    c.globalAlpha=0.6*(1-f); c.lineWidth=p1*2;
    c.beginPath(); c.arc(ctr.x,ctr.y,R*(0.3+1.2*f),0,2*Math.PI); c.stroke();
  }
  c.restore();
}
function bclEtiquette(c,dpr,x,y,lignes,coul,poses,dessous){
  const p=w2s(x,y);
  c.save(); c.setTransform(dpr,0,0,dpr,0,0);
  c.font="600 11px \"JetBrains Mono\",Consolas,monospace";
  const w=Math.max(...lignes.map(l=>c.measureText(l).width))+10, h=14*lignes.length+6;
  if(dessous){p.y+=h/2+dessous;p.x-=w/2+8;}   // sous la piste, pour ne pas la cacher
  /* Deux boucles voisines posent leur étiquette au même endroit : on descend
     la seconde sous la première. */
  for(let i=0;i<poses.length;i++){
    const r=poses[i];
    if(p.x+8<r.x+r.w&&r.x<p.x+8+w&&p.y-h/2<r.y+r.h&&r.y<p.y+h/2){p.y=r.y+r.h+h/2+2;i=-1;}
  }
  poses.push({x:p.x+8,y:p.y-h/2,w,h});
  c.fillStyle="rgba(15,16,18,0.88)"; c.fillRect(p.x+8,p.y-h/2,w,h);
  c.strokeStyle=coul; c.lineWidth=1.2; c.strokeRect(p.x+8,p.y-h/2,w,h);
  c.fillStyle="#e6e8ec"; c.textBaseline="middle";
  lignes.forEach((l,i)=>c.fillText(l,p.x+13,p.y-h/2+10+14*i));
  c.restore();
}
const bclNb=(v,d)=>v.toFixed(d).replace(".",",");
function bclHz(f){ return f>=1e9?bclNb(f/1e9,2)+" GHz":(f>=1e6?bclNb(f/1e6,1)+" MHz":bclNb(f/1e3,0)+" kHz"); }

/* Le détail d'une étiquette ne sort que sous le pointeur. */
function bclSurvol(pts){
  const m=S.mouse, d=px(14);
  return !!m&&pts.some((p,i)=>i?segDist(m.x,m.y,pts[i-1].x,pts[i-1].y,p.x,p.y)<d:Math.hypot(m.x-p.x,m.y-p.y)<d);
}
function bclTrace(c,dpr){
  if(!bclActif())return;
  const r=bclCalcul(), t=bclTemps(), p1=px(1);
  const verdicts=bclVerdicts(), poses=[];
  for(const b of r.dec){
    const sv=verdicts[b.cle], niv=Math.max(bclNiveau(b.Lgeo,BCL_SEUILS_DEC), // la règle du serveur ne juge pas ce chemin : son « ok » n'efface rien
      !sv||sv.sev==="ok"?0:sv.sev==="critique"?2:1);
    const coul=BCL_COUL[niv];
    c.save();
    c.beginPath(); b.pts.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y)); c.closePath();
    c.fillStyle=coul; c.globalAlpha=0.12; c.fill("evenodd");
    /* le CI referme la boucle entre ses deux broches : ce n'est pas du cuivre */
    c.globalAlpha=0.8; c.strokeStyle="#e6e8ec"; c.lineWidth=p1; c.setLineDash([p1*2,p1*4]);
    c.beginPath(); c.moveTo(b.broche.x,b.broche.y); c.lineTo(b.masse.x,b.masse.y); c.stroke();
    c.restore();
    /* LE SENS : le condensateur alimente la broche, la masse du CI lui revient.
       La trace est rangée depuis la broche d'alimentation, on la remonte. */
    for(const q of b.trace){
      const l=q.pts.slice().reverse();
      if(q.ou==="plan")bclFlux(c,l,"#38bdf8",p1*2.5,t,false,"#7dd3fc");
      else if(q.ou==="cu")bclFlux(c,l,"#ffd166",p1*2.5,t,false,"#fff3c4");
      else bclFlux(c,l,"#e8564a",p1*1.5,t,false,"#e8564a");
    }
    for(const v of b.vias){
      c.save(); c.strokeStyle=v.suppose?"#e8564a":"#38bdf8"; c.lineWidth=p1*2.5;
      if(v.suppose)c.setLineDash([p1*3,p1*3]);
      c.beginPath(); c.arc(v.x,v.y,v.r+p1*4,0,2*Math.PI); c.stroke(); c.restore();
    }
    bclEtiquette(c,dpr,b.padMasse.x,b.padMasse.y,bclSurvol(b.pts)
      ?[b.cap+" → "+b.ci+" ("+b.net+")",
        "A "+bclNb(b.aire,1)+" mm²  L≈"+bclNb(b.L*1e9,2)+" nH (dont ESL "+bclNb(b.esl*1e9,2)+")"+(b.f0?"  f₀ "+bclHz(b.f0):""),
        "couche → jaune · plan → bleu"].concat(sv?["serveur : "+(sv.sev==="ok"?"OK":sv.sev)]:[])
      :[b.cap+" "+bclNb(b.L*1e9,2)+" nH"],coul,poses);
  }
  for(const b of r.pistes){
    for(const x of b.troncons){
      const dx=x.b.x-x.a.x, dy=x.b.y-x.a.y, n=Math.hypot(dx,dy)||1, nx=-dy/n, ny=dx/n;
      for(const q of x.parts){
        if(q.ref){
          /* la bande où passent 80 % du retour, et le retour lui-même sur ses
             deux bords, en sens inverse du signal */
          const e=Math.max(BCL_ETALEMENT*q.h,x.t.w/2+p1*3), o=Math.max(q.h*1.2,x.t.w/2+p1*3);
          c.save(); c.fillStyle="#38bdf8"; c.globalAlpha=0.16;
          c.beginPath(); c.moveTo(q.a.x+nx*e,q.a.y+ny*e); c.lineTo(q.b.x+nx*e,q.b.y+ny*e);
          c.lineTo(q.b.x-nx*e,q.b.y-ny*e); c.lineTo(q.a.x-nx*e,q.a.y-ny*e); c.closePath(); c.fill(); c.restore();
          for(const sg of [1,-1])
            bclFlux(c,[{x:q.b.x+sg*nx*o,y:q.b.y+sg*ny*o},{x:q.a.x+sg*nx*o,y:q.a.y+sg*ny*o}],"#38bdf8",p1*2,t,false,"#7dd3fc");
        }else{
          const e=Math.max(x.t.w*1.5,p1*8);
          c.save(); c.fillStyle="#e8564a"; c.globalAlpha=0.28;
          c.beginPath(); c.moveTo(q.a.x+nx*e,q.a.y+ny*e); c.lineTo(q.b.x+nx*e,q.b.y+ny*e);
          c.lineTo(q.b.x-nx*e,q.b.y-ny*e); c.lineTo(q.a.x-nx*e,q.a.y-ny*e); c.closePath(); c.fill(); c.restore();
          const m={x:(q.a.x+q.b.x)/2,y:(q.a.y+q.b.y)/2};
          bclOndes(c,m,Math.max(Math.hypot(q.b.x-q.a.x,q.b.y-q.a.y)/2,p1*14),"#e8564a",t);
        }
      }
      bclFlux(c,[x.a,x.b],"#ffd166",Math.max(x.t.w,p1*2),t,false,"#fff3c4");
    }
    for(const cp of b.coupures){
      if(!cp.detour)continue;
      const boucle=cp.signal.concat(cp.detour.pts.slice().reverse());
      c.save(); c.fillStyle="#e8564a"; c.globalAlpha=0.14;
      c.beginPath(); boucle.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y)); c.closePath(); c.fill(); c.restore();
      /* le retour revient par le détour : de la rive d'arrivée à celle de départ */
      bclFlux(c,cp.detour.pts.slice().reverse(),"#e0a63c",p1*3,t,false,"#ffd8a8");
      const m=cp.detour.pts[Math.floor(cp.detour.pts.length/2)];
      bclEtiquette(c,dpr,m.x,m.y,["détour du retour "+bclNb(cp.detour.long,1)+" mm","boucle ouverte ≈ "+bclNb(cp.L*1e9,1)+" nH, "+bclNb(cp.aire,1)+" mm²"],"#e0a63c",poses);
    }
    const coul=b.sans>0.05?"#e8564a":"#38bdf8";
    const pil=b.pilote.p?("piloté par "+b.pilote.p.id+(b.pilote.p.nom?" ("+b.pilote.p.nom+")":"")+(b.pilote.source==="choisi"?"":" · deviné : "+b.pilote.p.pourquoi))
                        :"sens supposé : choisir le pilote dans le panneau";
    const titre=(b.net||"(sans net)")+" · "+bclNb(b.len,1)+" mm";
    bclEtiquette(c,dpr,b.milieu.x,b.milieu.y,!b.troncons.some(x=>bclSurvol([x.a,x.b]))?[titre]:[titre,pil].concat(
      b.sous>0?["retour sur "+b.ref+", h "+bclNb(b.h,2)+" mm : 80 % dans ±"+bclNb(BCL_ETALEMENT*b.h,2)+" mm"]:[],
      b.plan?["L boucle ≈ "+bclNb(b.L*1e9,2)+" nH"+(b.branches?" (jusqu'au bout le plus loin)":"")]:[],
      b.sans>0.05?[(b.sous>0?bclNb(b.sans,1)+" mm sans plan dessous":"aucun plan dessous")+
        (b.coupures.some(cp=>cp.detour)?" : le retour contourne (orange)":b.coupures.some(cp=>cp.auBout)?" : au bout du net, rien à contourner":" : aucun chemin dans le cuivre à 40 mm, le retour passe par un autre plan")]:[],
      ["signal → jaune · retour ← bleu"]),
      coul,poses,Math.max(BCL_ETALEMENT*b.h/p1,8)+10);
  }
  if(BCL.vias&&bclMode()==="retour"&&typeof simChevelu==="function")
    for(const g of simChevelu()){
      const coul=g.retenus.length?BCL_COUL[bclNiveau(g.L)]:BCL_COUL[2];
      for(const f of g.retenus){
        const a={x:g.via.x,y:g.via.y}, b={x:f.via.x,y:f.via.y};
        c.save(); c.strokeStyle=coul; c.globalAlpha=0.20; c.lineCap="round";
        c.lineWidth=Math.max(g.via.d||0.6,f.via.d||0.6)*1.6;
        c.beginPath(); c.moveTo(a.x,a.y); c.lineTo(b.x,b.y); c.stroke(); c.restore();
        bclFlux(c,[a,b],coul,p1*2.5,t,false);
      }
      if(bclNiveau(g.L)>1||!g.retenus.length)bclOndes(c,{x:g.via.x,y:g.via.y},Math.max((g.via.d||0.6)*2,p1*14),coul,t);
    }
  bclAnimer();
}

/* L'animation tourne tant que l'onglet est ouvert et qu'il y a une boucle à
   montrer, à 25 images par seconde au plus : repeindre toute la carte coûte. */
function bclAnimer(){
  if(!BCL.anim||BCL.raf||typeof requestAnimationFrame!=="function")return;
  if(typeof document!=="undefined"&&document.hidden)return;
  const r=BCL.res||{dec:[],pistes:[]};
  if(!r.dec.length&&!r.pistes.length&&!(BCL.vias&&bclMode()==="retour"&&S.sel.vias.size))return;
  BCL.raf=requestAnimationFrame(function(ts){
    BCL.raf=0;
    if(!bclActif())return;
    /* Même garde que le phare (18-reperage.js) : une horloge qui n'avance pas,
       c'est un banc d'essai, et la boucle ne s'arrêterait jamais. */
    if(!(ts>BCL.t)){BCL.t=-1;return;}
    if(ts-BCL.tDessin<40){BCL.t=ts;bclAnimer();return;}
    BCL.t=ts; BCL.tDessin=ts;
    draw();
  });
}

/* --------------------------------------------------------------------------
   LE PANNEAU — un bloc de l'onglet « Current Return Path » (commun).
   -------------------------------------------------------------------------- */
function bclPanneau(el,mode){
  if(!el)return;
  bclCiblePoser();
  const cb=(k,txt,titre)=>'<label class="simSuivre" title="'+titre+'"><input type="checkbox" data-bcl="'+k+'"'+
    (BCL[k]?" checked":"")+"> "+txt+"</label>";
  /* l'onglet découplage écrit sa rangée lui-même (commun) : on la branche */
  if(mode!=="dec")el.innerHTML='<div class="pnl-bar"><span class="pnl-lbl">Retour sur la carte</span>'+
       cb("pistes","pistes","Le net sélectionné et son courant de retour dans le plan, juste dessous")+
       cb("vias","vias","Les vias de signal sélectionnés et leurs vias de retour")+
       cb("anim","animer","Faire circuler le courant")+
     '</div><div class="pnl-bar" id="bclPiloteBox" style="display:none"></div>';
  for(const i of el.querySelectorAll("input[data-bcl]")){
    i.checked=!!BCL[i.dataset.bcl];
    i.onchange=function(){BCL[this.dataset.bcl]=this.checked;BCL.cle="";draw();};
  }
  const go=el.querySelector("#simDecGo");
  if(go)go.onclick=bclServeur;
  BCL.cle=""; bclCalcul();
}
/* LE PILOTE DU NET SÉLECTIONNÉ, à choisir quand rien ne le dit (ou pour
   corriger la devinette) : gardé avec la carte. */
function bclPiloteEcrire(){
  const el=typeof document!=="undefined"&&document.getElementById("bclPiloteBox");
  if(!el||!BCL.res)return;
  const ps=BCL.res.pistes;
  if(!el.style)el.style={};
  if(ps.length!==1||!ps[0].net){el.style.display="none";el.innerHTML="";return;}
  const b=ps[0], pads=bclPastillesNet(b.net), choisi=S.pilotes&&S.pilotes[b.net]||"";
  const devine=b.pilote.source==="deviné"?b.pilote.p.id:(b.pilote.source==="choisi"?"":"");
  el.style.display="";
  el.innerHTML='<span class="pnl-lbl">Pilote</span><select id="bclPilote" title="La broche qui émet le signal : le courant part d’elle, et son retour y revient">'+
    '<option value="">auto'+(devine?" — "+esc(devine):" — inconnu, sens supposé")+'</option>'+
    pads.map(p=>'<option value="'+esc(p.id)+'"'+(p.id===choisi?" selected":"")+'>'+esc(p.id+(p.nom?" "+p.nom:""))+"</option>").join("")+
    "</select>";
  const sel=el.querySelector&&el.querySelector("#bclPilote");
  if(sel)sel.onchange=function(){bclChoisirPilote(b.net,this.value);};
}
/* Le constat écrit dans la sortie de l'onglet « Boucles de découplage ». */
function bclDiagHtml(){
  const d=BCL.diag;
  if(!d)return "";
  const n=BCL.res?BCL.res.dec.length:0, l=[];
  l.push(d.caps+" condensateur(s) vu(s), "+n+" boucle(s) tracée(s)"+(d.sansMasse?" ; "+d.sansMasse+" sans pastille de masse (liaison, filtre série), écarté(s)":"")+".");
  if(d.inconnus.size){
    const nets=[...d.inconnus].sort((a,b)=>b[1].length-a[1].length);
    l.push("Vers la masse, mais l’autre net n’est pas reconnu comme rail — un filtre sur un signal, ou un rail au nom muet : "+
      nets.slice(0,10).map(([net,refs])=>'<span class="bclInconnu"><b>'+esc(net)+"</b> ("+esc(refs.slice(0,4).join(", ")+(refs.length>4?"…":""))+") "+
        '<button class="tb mini" data-bcl-rail="'+esc(net)+'" title="Rattacher ce net à la classe Alimentation : il comptera comme rail, ici et dans l’audit">⚡ c’est un rail</button></span>').join(" · ")+
      (nets.length>10?" · et "+(nets.length-10)+" autre(s)":""));
  }
  if(d.sansCI.length)l.push("Aucun CI sur le même rail : "+esc(d.sansCI.slice(0,8).join(", "))+(d.sansCI.length>8?"…":"")+".");
  if(d.sansMasseCI.length)l.push("Le CI n’a pas de broche sur la masse du condensateur : "+esc(d.sansMasseCI.slice(0,8).join(", "))+".");
  return l.map(x=>'<p class="simNote">· '+x+"</p>").join("");
}
function bclTableEcrire(){
  const el=typeof document!=="undefined"&&document.getElementById("bclTable");
  if(!el||!BCL.res)return;
  const v=bclVerdicts(), dec=BCL.res.dec;
  const pire=dec[0];
  el.innerHTML='<div class="simMeta"><span>'+dec.length+" boucle(s) de découplage</span>"+
    (pire?"<span>la plus grande : "+esc(pire.cap+" → "+pire.ci)+" "+bclNb(pire.L*1e9,2)+" nH</span>":"")+"</div>"+
    (dec.length?'<table class="simTab"><tr><th>Boucle</th><th>Rail</th><th>Aire</th><th>L</th><th>dont ESL</th><th>L serveur</th><th>f₀</th><th>Chemin</th><th>Verdict</th></tr>'+
    dec.map(b=>{
      const sv=v[b.cle], ls=bclLServeur(b.cle);
      return '<tr title="'+esc(sv?sv.msg:"")+'"><td style="color:'+BCL_COUL[bclNiveau(b.Lgeo,BCL_SEUILS_DEC)]+'">'+esc(b.cap+" → "+b.ci)+
        "</td><td>"+esc(b.net)+"</td><td>"+bclNb(b.aire,1)+" mm²</td><td>"+bclNb(b.L*1e9,2)+" nH</td><td>"+
        bclNb(b.esl*1e9,2)+(b.eslLib?" LIB":" typ.")+"</td><td>"+(ls!=null?bclNb((ls+b.esl)*1e9,2)+" nH":"—")+"</td><td>"+
        (b.f0?bclHz(b.f0):"—")+"</td><td>"+b.aller+" / "+(b.parPiste?(b.parCoulee?"coulée de masse":"piste de masse"):b.plan?"plan"+(b.supposes?" (via supposé)":""):(b.horsPlan?"hors plan, ":"")+b.retour)+"</td><td>"+
        (sv?esc(sv.sev==="ok"?"OK":sv.sev):"—")+"</td></tr>";
    }).join("")+"</table>"+
    '<p class="simNote">· L : selfs et mutuelles partielles des morceaux de la boucle (pistes, corps de la capa, '+
    "vias) et leur image dans le plan de référence — le moteur de rust/rf_reseau, calculé ici en direct —, plus "+
    "l’ESL propre du condensateur : « LIB » quand elle vient de sa fiche (modèle .sub, datasheet), « typ. » sinon. "+
    "La couleur juge la géométrie seule (2 / 5 nH), ce que le placement règle. "+
    "Dans le plan, le courant s'étale : le trait bleu en est le trajet le plus direct, L compte l'image exacte. "+
    "« L serveur » : le même calcul fait par le serveur (/api/boucles) ; « Verdict » : la règle découplage "+
    "de l’analyse de carte (résonance, λ/40).</p>":"")+bclDiagHtml();
  for(const b of el.querySelectorAll("[data-bcl-rail]"))
    b.onclick=function(){bclDeclarerRail(this.dataset.bclRail);};
}

/* Les verdicts du serveur, par boucle. La règle « decouplage » ne rend que
   les rails EN DÉFAUT, un constat par (CI, rail) posé sur la broche la plus
   mal servie : une boucle de ce CI et de ce rail en hérite, les autres sont
   bonnes. Valables pour la carte analysée seulement. */
function bclVerdicts(){
  if(!BCL.serveur||BCL.serveurVer!==S.ver||!BCL.res)return {};
  const out={};
  for(const b of BCL.res.dec){
    const ci=S.fps.find(f=>f.ref===b.ci), pads=ci?padsWorld(ci):[];
    const k=BCL.serveur.find(q=>q.n===b.net&&pads.some(p=>Math.hypot(p.x-q.x,p.y-q.y)<1e-3));
    out[b.cle]=k?{sev:k.severite,msg:k.msg}:{sev:"ok",msg:"Rail jugé bon par le serveur."};
  }
  return out;
}
function bclLServeur(cle){
  return BCL.serveurL&&BCL.serveurVer===S.ver&&BCL.serveurL[cle]!=null?BCL.serveurL[cle]:null;
}
async function bclServeur(){
  const ver=S.ver, r=BCL.res||{dec:[],pistes:[]};
  const boucles=r.dec.concat(r.pistes.filter(b=>b.plan))
    .map(b=>({cle:b.cle, plan:b.type==="piste"||b.plan, morceaux:b.morceaux}));
  try{
    if(boucles.length){
      const envoi=await simCorpsJson({boucles});
      await simConnecter();
      const rep=await fetch((SIM_BASE||"")+"/api/boucles",{method:"POST",headers:envoi.headers,body:envoi.body});
      const corps=await rep.json().catch(()=>null);
      if(!rep.ok||!corps||!Array.isArray(corps.boucles))
        throw new Error((corps&&corps.detail)||"Le serveur n'a pas chiffré les boucles ("+rep.status+").");
      if(S.ver===ver){
        BCL.serveurL={};
        for(const b of corps.boucles)BCL.serveurL[b.cle]=b.L_H;
      }
    }
  }catch(e){ if(typeof hint==="function")hint("Boucles : "+((e&&e.message)||e)); }
  await simCarteGo();
  const res=SIM_CARTE.res;
  if(res&&S.ver===ver){
    const u=SIM_CARTE.unite||1;
    BCL.serveur=res.constats.filter(k=>k.regle==="decouplage")
      .map(k=>Object.assign({},k,{x:k.x*u,y:k.y*u}));
  }
  if(S.ver===ver)BCL.serveurVer=ver;
  /* simCarteGo a réécrit la sortie : le tableau des boucles avec. */
  BCL.cle=""; bclCalcul(); bclTableEcrire();
  draw();
}
