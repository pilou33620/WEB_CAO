"use strict";
/* =============================================================================
   visionneuse IPC-2581 — 14-gerber.js
   OUVRIR UN DOSSIER DE FABRICATION : des Gerber et leurs perçages (en vrac ou en
   .zip), ou un projet ODB++ (.tgz, .tar, .zip). Tout se fait ici, sans serveur.

   Les fichiers sont lus par commun/vendor/visualgerber.js ; ce module en fait le
   même modèle JSON que celui du parseur IPC-2581, et rien d'autre dans la
   visionneuse ne sait d'où vient la carte. Un projet ODB++ est d'abord réécrit en
   Gerber par ce lecteur, puis suit le même chemin.

   LA POLARITÉ NÉGATIVE (%LPC*%). Un Gerber efface ce qui est déjà dessiné : c'est
   ainsi que l'éditeur PCB, et bien d'autres, dégagent un plan. Le modèle, lui, ne
   sait pas effacer. Chaque objet recoupé par un effacement qui le suit est donc
   découpé pour de bon, par le calcul de l'export IPC-2581 de l'éditeur
   (`ipcBooleen`, editeur-pcb/js/35-ipc2581-export.js).

   CE QU'UN GERBER NE DIT PAS : ni épaisseurs, ni diélectriques, et souvent ni
   nets ni composants. Rien n'est inventé ; ce qui a été deviné ou approché est
   dans `avertissements`, que le panneau « La carte » affiche.
   ============================================================================= */

/* les mêmes que 01-core.js de l'éditeur, que la visionneuse ne charge pas */
function inPoly(x,y,pts){
  let dedans=false;
  for(let i=0,j=pts.length-1;i<pts.length;j=i++){
    const a=pts[i], b=pts[j];
    if((a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)dedans=!dedans;
  }
  return dedans;
}
function polyBBox(pts){
  let x1=Infinity,y1=Infinity,x2=-Infinity,y2=-Infinity;
  for(const p of pts){x1=Math.min(x1,p.x);x2=Math.max(x2,p.x);y1=Math.min(y1,p.y);y2=Math.max(y2,p.y);}
  return {x1,y1,x2,y2};
}
function signedArea(pts){
  let a=0;
  for(let i=0,j=pts.length-1;i<pts.length;j=i++)a+=pts[j].x*pts[i].y-pts[i].x*pts[j].y;
  return a/2;
}

/* type du lecteur → nom de couche (ceux de l'export de l'éditeur), fonction */
const GRB_COUCHES=[
  ["top-silk","SERIGRAPHIE_DESSUS","SILKSCREEN"],["top-paste","PATE_DESSUS","SOLDERPASTE"],
  ["top-mask","MASQUE_DESSUS","SOLDERMASK"],
  ["top-copper","TOP",""],["inner","",""],["bottom-copper","BOTTOM",""],
  ["bottom-mask","MASQUE_DESSOUS","SOLDERMASK"],["bottom-paste","PATE_DESSOUS","SOLDERPASTE"],
  ["bottom-silk","SERIGRAPHIE_DESSOUS","SILKSCREEN"],["outline","CONTOUR","BOARD_OUTLINE"]
];

const grbR=v=>Math.round(v*1e6)/1e6;
const grbPlat=P=>{const o=[];for(const p of P)o.push(grbR(p.x),grbR(p.y));return o;};
const grbPts=P=>P.map(p=>({x:p[0],y:p[1]}));

/* ==========================================================================
   Surfaces : une liste de contours {o:[{x,y}…], t:[trous]}
   ========================================================================== */
/* « Ce point est-il dans le polygone ? » Un grand polygone est rangé par bandes
   horizontales : un plan de 5 000 sommets est interrogé des centaines de milliers
   de fois par `ipcBooleen`. */
function grbDedans(P){
  if(P.length<64)return (x,y)=>inPoly(x,y,P);
  const b=polyBBox(P), n=Math.min(2048,P.length>>2), h=(b.y2-b.y1)/n||1, B=Array.from({length:n+1},()=>[]);
  P.forEach((a,i)=>{
    const c=P[(i+1)%P.length];
    for(let k=Math.floor((Math.min(a.y,c.y)-b.y1)/h);k<=Math.floor((Math.max(a.y,c.y)-b.y1)/h);k++)B[k].push([a,c]);
  });
  return (x,y)=>{
    let dedans=false;
    for(const [a,c] of B[Math.floor((y-b.y1)/h)]||[])
      if((a.y>y)!==(c.y>y)&&x<(c.x-a.x)*(y-a.y)/(c.y-a.y)+a.x)dedans=!dedans;
    return dedans;
  };
}
/* « Dans la surface ? » : dans un contour, hors de ses trous */
function grbTest(S){
  const L=S.map(c=>({b:polyBBox(c.o),o:grbDedans(c.o),t:c.t.map(grbDedans)}));
  const pres=grbRanger(L);
  return (x,y)=>pres({x1:x,y1:y,x2:x,y2:y}).some(c=>x>=c.b.x1&&x<=c.b.x2&&y>=c.b.y1&&y<=c.b.y2&&c.o(x,y)&&!c.t.some(t=>t(x,y)));
}
/* Des objets à boîte `b`, rangés par cases : `pres(b)` rend, dans leur ordre, ceux des
   cases que touche b — à trier ensuite */
function grbRanger(L){
  if(L.length<64)return ()=>L;
  const B=polyBBox(L.flatMap(o=>[{x:o.b.x1,y:o.b.y1},{x:o.b.x2,y:o.b.y2}])), n=Math.max(16,Math.min(256,Math.ceil(2*Math.sqrt(L.length)))), G=new Map();
  const cx=x=>Math.max(0,Math.min(n-1,Math.floor((x-B.x1)/((B.x2-B.x1)/n||1)))), cy=y=>Math.max(0,Math.min(n-1,Math.floor((y-B.y1)/((B.y2-B.y1)/n||1))));
  const cases=(b,f)=>{for(let i=cx(b.x1);i<=cx(b.x2);i++)for(let j=cy(b.y1);j<=cy(b.y2);j++)f(i*n+j);};
  L.forEach((o,k)=>cases(o.b,c=>{if(G.has(c))G.get(c).push(k);else G.set(c,[k]);}));
  const une=new Map();                         // la liste d'une seule case, retenue : un point en demande des milliers
  return b=>{
    const c=cx(b.x1)*n+cy(b.y1);
    if(c===cx(b.x2)*n+cy(b.y2)){
      if(!une.has(c))une.set(c,(G.get(c)||[]).map(k=>L[k]));
      return une.get(c);
    }
    const S=new Set();
    cases(b,c=>{for(const k of G.get(c)||[])S.add(k);});
    return [...S].sort((p,q)=>p-q).map(k=>L[k]);
  };
}
function grbPolys(S){return S.flatMap(c=>[c.o].concat(c.t));}
function grbBoite(S){return polyBBox(S.flatMap(c=>c.o));}
/* Deux surfaces ont-elles une partie commune ? dA, dB : leurs `grbTest` */
function grbTouche(A,B,dA,dB){
  const P=grbPolys(A), Q=grbPolys(B);
  if(P.some(p=>dB(p[0].x,p[0].y))||Q.some(q=>dA(q[0].x,q[0].y)))return true;
  const cote=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
  for(const p of P)for(let i=0;i<p.length;i++){
    const a=p[i], b=p[(i+1)%p.length];
    for(const q of Q)for(let j=0;j<q.length;j++){
      const c=q[j], d=q[(j+1)%q.length];
      if(cote(a,b,c)*cote(a,b,d)<0&&cote(c,d,a)*cote(c,d,b)<0)return true;
    }
  }
  return false;
}

/* ==========================================================================
   Les ouvertures (apertures)
   ========================================================================== */
/* La forme d'une ouverture, à l'échelle et au miroir de l'objet qui la pose. Le
   miroir est cuit dans la forme : deux pastilles qui se recouvrent en tournant en
   sens contraire s'effaceraient au remplissage. Rend {f (forme standard) ou s
   (surface), d (plus grande cote)}. */
function grbForme(ap,ech,mir){
  const cache=ap._formes||(ap._formes={}), cle=ech+"|"+mir;
  if(cache[cle])return cache[cle];
  const k=ech, d=VISUAL_GERBER.apSize(ap)*k;
  const rect=(w,h)=>[{x:-w/2,y:-h/2},{x:w/2,y:-h/2},{x:w/2,y:h/2},{x:-w/2,y:h/2}];
  let f=null, o=null, s=null;
  if(ap.t==="C"){f={t:"CIRCLE",d};o=()=>ipcCercle(0,0,d/2);}
  else if(ap.t==="R"){f={t:"RECTCENTER",w:ap.w*k,h:ap.h*k};o=()=>rect(ap.w*k,ap.h*k);}
  else if(ap.t==="O"){
    const w=ap.w*k, h=ap.h*k, r=Math.min(w,h)/2, x=w/2-r, y=h/2-r;
    f={t:"OVAL",w,h};o=()=>ipcGelule(-x,-y,x,y,r);
  }else if(ap.t==="P"){
    const P=[];
    for(let i=0;i<ap.n;i++){
      const a=ap.rot*Math.PI/180+2*Math.PI*i/ap.n;
      P.push({x:(mir?-1:1)*Math.cos(a)*d/2,y:Math.sin(a)*d/2});
    }
    if(mir)P.reverse();
    f={t:"POLYGON",p:grbPlat(P)};o=()=>P;
  }else s=grbMacro(ap,k,mir);
  if(ap.hd>0&&o)s=[{o:o(),t:[ipcCercle(0,0,ap.hd*k/2).reverse()]}];
  return cache[cle]={f:s?null:f,s:s||[{o:o(),t:[]}],d};
}
/* Une macro : ses primitives se posent ou s'effacent dans l'ordre, et la dernière
   qui couvre un point décide. */
function grbMacro(ap,k,mir,pas){
  pas=pas||1e4;
  const u=ap.u*k, L=[], sx=mir?-1:1;
  const rot=(x,y,deg)=>{const a=deg*Math.PI/180;return [x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)];};
  const pose=(P,exp)=>{
    /* Au dixième de micron, et une seule fois la même forme : KiCad écrit une gélule en
       rectangle arrondi dont le cœur fait 20 nm, et ses pièces presque confondues
       faisaient échouer la fusion ; si elle échoue encore, au micron */
    const r=v=>Math.round(v*pas)/pas, Q=P.map(p=>({x:r(sx*p.x*u),y:r(p.y*u)})), z=L[L.length-1];
    if(Q.length<3||Math.abs(signedArea(Q))<1e-7)return;
    if(signedArea(Q)<0)Q.reverse();
    const cle=exp+JSON.stringify(Q);
    if(!L.some(q=>q.cle===cle)||z.exp!==exp)L.push({P:Q,exp,cle});
  };
  for(const p of ap.prims){
    if(p.k==="c")pose(ipcCercle(p.x,p.y,p.r),p.exp!==0);
    else if(p.k==="p")pose(grbPts(p.pts),p.exp!==0);
    else{                                      // thermique : un anneau, coupé d'une croix
      const [x,y]=rot(p.cx,p.cy,p.rot);
      pose(ipcCercle(x,y,p.od/2),true);
      pose(ipcCercle(x,y,p.id/2),false);
      for(const [w,h] of [[p.od*1.1,p.gap],[p.gap,p.od*1.1]])
        pose([[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]].map(q=>{const r=rot(q[0]+p.cx,q[1]+p.cy,p.rot);return {x:r[0],y:r[1]};}),false);
    }
  }
  if(L.length===1&&L[0].exp)return [{o:L[0].P,t:[]}];
  const S=ipcBooleen(L.map(q=>q.P),(x,y)=>{
    for(let i=L.length-1;i>=0;i--)if(inPoly(x,y,L[i].P))return L[i].exp;
    return false;
  });
  if(!S&&pas>1e3)return grbMacro(ap,k,mir,1e3);
  return S||L.filter(q=>q.exp).map(q=>({o:q.P,t:[]}));
}

/* ==========================================================================
   Un objet du Gerber en surface
   ========================================================================== */
/* La pose d'un objet : échelle, miroir, rotation (degrés), tirés de %LM %LR %LS */
function grbPose(op){
  const m=op.m;
  if(!m)return {k:1,mir:false,r:0};
  const k=VISUAL_GERBER.opScale(op);
  return {k,mir:m[0]*m[3]-m[1]*m[2]<0,r:grbR(Math.atan2(-m[1],m[3])*180/Math.PI)};
}
function grbSurface(op){
  if(op._s)return op._s;
  const VG=VISUAL_GERBER;
  if(op.t==="region")
    return op._s=op.contours.map(c=>{
      const P=[];
      for(const s of c)
        if(s.t==="A")P.push(...grbPts(VG.arcPoints(s.cx,s.cy,s.r,s.a0,s.a1).slice(1)));
        else P.push({x:s.x,y:s.y});
      const a=P[0], z=P[P.length-1];
      if(P.length>1&&Math.hypot(a.x-z.x,a.y-z.y)<1e-6)P.pop();
      return {o:P,t:[]};
    }).filter(c=>c.o.length>=3);
  const q=grbPose(op), F=grbForme(op.ap,q.k,q.mir), a=q.r*Math.PI/180, co=Math.cos(a), si=Math.sin(a);
  const pose=(P,x,y)=>P.map(p=>({x:x+p.x*co-p.y*si,y:y+p.x*si+p.y*co}));
  if(op.t==="flash")return op._s=F.s.map(c=>({o:pose(c.o,op.x,op.y),t:c.t.map(t=>pose(t,op.x,op.y))}));
  const gel=(x1,y1,x2,y2)=>({o:ipcGelule(x1,y1,x2,y2,F.d/2),t:[]});
  if(op.t==="arc"){
    const P=VG.arcPoints(op.cx,op.cy,op.r,op.a0,op.a1);
    return op._s=P.slice(1).map((p,i)=>gel(P[i][0],P[i][1],p[0],p[1]));
  }
  // un trait tiré avec un rectangle : l'enveloppe de ses deux bouts
  if(op.ap.t==="R")
    return op._s=[{o:ipcEnveloppe(pose(F.s[0].o,op.x1,op.y1).concat(pose(F.s[0].o,op.x2,op.y2))),t:[]}];
  return op._s=[gel(op.x1,op.y1,op.x2,op.y2)];
}

/* Les pourtours fermés que dessinent les traits d'un bord : [{p:[[x,y]…], jours}].
   Les traits font un réseau de points reliés ; on part du point le plus à gauche et
   on suit l'extérieur, en prenant à chaque point la branche la plus dehors. Un trait
   parcouru dans les deux sens ne borde rien (un repère accroché au bord) : il est ôté
   et on recommence. Un pourtour trouvé, ses traits sont ôtés, et le suivant se cherche
   dans ce qui reste : une ligne en travers de la carte tombe ainsi d'elle-même.
   shortcut: deux traits qui se croisent sans y avoir de bout, ou se recouvrent en
   partie, ne se joignent pas ; les couper là si un vrai fichier est dessiné ainsi. */
const GRB_JOINT=0.05, GRB_JOUR=0.5;            // mm : points confondus ; bout libre relié, et c'est dit
function grbPourtours(traits){
  const N=[], loin=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  /* des points rangés par cases de côté h : `pres(p)` rend ceux à moins de h */
  const ranger=h=>{
    const M=new Map(), k=v=>Math.floor(v/h);
    return {met(n){const c=k(n.x)+","+k(n.y);if(M.has(c))M.get(c).push(n);else M.set(c,[n]);},
      pres(p){const out=[];
        for(let i=k(p.x)-1;i<=k(p.x)+1;i++)for(let j=k(p.y)-1;j<=k(p.y)+1;j++)
          for(const n of M.get(i+","+j)||[])if(loin(n,p)<h)out.push(n);
        return out;}};
  };
  const joints=ranger(GRB_JOINT), voisins=ranger(GRB_JOUR);
  const noeud=([x,y])=>{
    const n={x,y,v:[]}, deja=joints.pres(n)[0];
    if(deja)return deja;
    N.push(n);joints.met(n);voisins.met(n);
    return n;
  };
  const lie=(a,b)=>a.v.some(l=>l.n===b);       // un trait dessiné deux fois ne compte qu'une fois
  const lier=(a,b,jour)=>{if(a!==b&&!lie(a,b)){a.v.push({n:b,jour});b.v.push({n:a,jour});}};
  const oter=(a,b)=>{a.v=a.v.filter(l=>l.n!==b);b.v=b.v.filter(l=>l.n!==a);};
  for(const s of traits){const P=s.map(noeud);for(let i=1;i<P.length;i++)lier(P[i-1],P[i],0);}

  /* un jour sépare un bout libre d'un point voisin auquel rien ne le relie sur place */
  const paires=[];
  for(const a of N)if(a.v.length===1){
    const ici=new Set([a]);
    for(const n of ici)for(const l of n.v)if(loin(a,l.n)<GRB_JOUR)ici.add(l.n);
    for(const b of voisins.pres(a))if(!ici.has(b))paires.push({a,b,d:loin(a,b)});
  }
  for(const {a,b} of paires.sort((p,q)=>p.d-q.d))if(a.v.length===1)lier(a,b,1);

  for(const n of N){                           // les branches, dans le sens trigonométrique depuis l'ouest
    for(const l of n.v)l.a=Math.atan2(l.n.y-n.y,l.n.x-n.x);
    n.v.sort((p,q)=>p.a-q.a);
  }
  const out=[];
  for(const n0 of N.slice().sort((a,b)=>a.x-b.x||a.y-b.y))while(n0.v.length){
    const pas=[], allers=new Map();            // allers : point → points vers lesquels on en est parti
    let n=n0, l=n0.v[0];
    do{
      pas.push([n,l]);
      if(!allers.has(n))allers.set(n,new Set());
      allers.get(n).add(l.n);
      const de=n;
      n=l.n;
      l=n.v[(n.v.findIndex(q=>q.n===de)+1)%n.v.length];
    }while(n!==n0||l!==n0.v[0]);
    const inutiles=pas.filter(([a,q])=>allers.get(q.n).has(a));
    if(!inutiles.length)out.push({p:pas.map(([a])=>[a.x,a.y]),jours:pas.reduce((t,[,q])=>t+q.jour,0)});
    for(const [a,q] of inutiles.length?inutiles:pas)oter(a,q.n);
  }
  return out;
}

/* ==========================================================================
   Le modèle
   ========================================================================== */
/* fichiers : [{name, text}] → le modèle de la visionneuse, ou null si aucun n'est
   un Gerber. `avert` : ce que la lecture a déjà à dire. */
function grbModele(fichiers,nom,avert){
  const VG=VISUAL_GERBER, dit=new Set(avert||[]);
  const L=[], nu=n=>n.split(/[\\/:]/).pop().replace(/\.\w+$/,"").toLowerCase();
  /* les motifs qu'un perçage appelle (M99,nom) : des morceaux, pas des perçages de la carte */
  const motifs=new Set(fichiers.flatMap(f=>[...f.text.matchAll(/^M99,\s*([^\s,]+)/gim)].map(m=>nu(m[1]))));
  for(const f of fichiers){
    if(motifs.has(nu(f.name)))continue;
    const base=f.name.split("/").pop();         // le dossier (« Outline_v2/ ») ne dit pas le rôle
    let type=VG.detectType(base,f.text);
    const gerber=/%FS|%MO|%AD/.test(f.text.slice(0,20000));
    if(type==="ignore"){
      if(!gerber)continue;
      type=/FileFunction,Drillmap/i.test(f.text.slice(0,4000))||/\.(gdd|gg\d+)$/i.test(f.name)?"":"autre";
      if(!type)continue;                       // plan de perçage : un dessin, pas la carte
    }
    if(!gerber&&!/^(drill|drill-npth|pnp)$/.test(type))continue;   // un nom de Gerber, pas le contenu
    const e={nom:base,name:f.name,text:f.text,type,ops:[]};
    if(gerber){
      e.parsed=VG.parseGerber(f.text); e.ops=e.parsed.ops;
      for(const w of e.parsed.warnings)dit.add(e.nom+" : "+w);
    }
    L.push(e);
  }
  if(!L.some(e=>e.ops.length))return null;
  const de=t=>L.filter(e=>e.type===t);

  /* --- les couches, dans l'ordre où la carte les empile --- */
  const m={format:"cao-ipc2581-1",fichier:nom,unites:"MILLIMETER",couches:[],empilage:[],calques:{},
           nets:[],pistes:[],arcs:[],plans:[],textes:[],pads:[],padstacks:{},formes:{},formesuser:{},
           composants:[],percages:[]};
  const rangInterne=e=>{
    const x=/^Copper,L(\d+)/i.exec((e.parsed.attrs||{}).FileFunction||"");
    if(x)return +x[1];
    const n=/(?:in|inner|gp|g|ly|layer|l)[ ._-]*(\d+)(?!.*\d)/i.exec(e.nom);
    return n?+n[1]:999;
  };
  const internes=de("inner").sort((a,b)=>rangInterne(a)-rangInterne(b)||a.nom.localeCompare(b.nom));
  if(internes.length>1&&internes.some(e=>!/^Copper,L\d/i.test((e.parsed.attrs||{}).FileFunction||"")))
    dit.add("ordre des couches internes déduit des noms de fichiers : "+internes.map(e=>e.nom).join(", "));
  const poses=[];                              // [rang de couche, fichiers]
  const couche=(nom,f,L2,cache)=>{
    let n=nom;                                 // deux dossiers, un même nom de fichier : le nom désigne la couche
    for(let k=2;m.couches.includes(n);k++)n=nom+" ("+k+")";
    const i=m.couches.push(n)-1;
    if(f)m.calques[n]=Object.assign({f},cache?{cache:1}:{});
    else m.empilage.push({nom:n,seq:2*m.empilage.length+1,type:"CONDUCTOR",ep:0,mat:"",dk:"",df:""});
    poses.push([i,L2]);
    return i;
  };
  for(const [type,n,f] of GRB_COUCHES){
    if(type==="inner"){internes.forEach((e,i)=>couche("L"+(i+2),"",[e]));continue;}
    const L2=de(type);
    if(!L2.length)continue;
    if(L2.length>1&&type!=="outline")dit.add(L2.length+" fichiers réunis sur "+n+" : "+L2.map(e=>e.nom).join(", "));
    couche(n,f,L2);
  }
  const autres=de("autre");
  for(const e of autres)couche(e.nom,"DOCUMENT",[e],true);
  if(autres.length)dit.add("rôle inconnu, couches masquées : "+autres.map(e=>e.nom).join(", "));
  const cuivres=m.empilage.map(e=>m.couches.indexOf(e.nom));
  if(!cuivres.length)dit.add("aucune couche de cuivre reconnue");

  /* --- les nets --- */
  const rangs=new Map();
  const net=op=>{
    const n=op.oa&&op.oa.N;
    if(!n||/^N\/C$/i.test(n))return -1;
    if(!rangs.has(n)){rangs.set(n,m.nets.length);m.nets.push(n);}
    return rangs.get(n);
  };

  /* --- les formes et les empilements de pastilles --- */
  const ids=new Map();
  const idDe=(cle,prefixe,range)=>{
    if(!ids.has(cle)){const id=prefixe+ids.size;ids.set(cle,id);range(id);}
    return ids.get(cle);
  };
  const forme=F=>{
    if(F.id)return F.id;
    if(F.f){const o={};for(const k in F.f)o[k]=typeof F.f[k]==="number"?grbR(F.f[k]):F.f[k];
      return F.id=idDe(JSON.stringify(o),"F",id=>{m.formes[id]=o;});}
    const o={plans:F.s.map(c=>({o:grbPlat(c.o),t:c.t.map(grbPlat)}))};
    return F.id=idDe(JSON.stringify(o),"U",id=>{m.formesuser[id]=o;});
  };
  const pile=parts=>idDe(JSON.stringify(parts),"P",id=>{
    m.padstacks[id]={pad:Math.max(...parts.map(p=>p.d)),trou:0,pads:parts};
  });
  const portees=new Map();                     // pastilles d'un composant, réunies d'une couche à l'autre
  const pastille=(op,c)=>{
    const q=grbPose(op), F=grbForme(op.ap,q.k,q.mir), n=net(op), x=grbR(op.x), y=grbR(op.y);
    const part={c:m.couches[c],f:forme(F),d:grbR(F.d)};
    const p=op.oa&&op.oa.P?op.oa.P.split(","):null;
    if(p&&p[0]&&cuivres.includes(c)){
      const cle=[p[0],p[1]||"",x,y,q.r].join("|"), e=portees.get(cle);
      // deux formes au même centre sur la même face : une pastille thermique et le via qui la perce
      if(e){if(!e.parts.some(a=>a.c===part.c&&a.f===part.f))e.parts.push(part);}
      else portees.set(cle,{ref:p[0],pin:p[1]||"",x,y,r:q.r,n,parts:[part]});
      return;
    }
    const o={x,y,ps:pile([part])};
    if(q.r)o.r=q.r;
    if(n>=0)o.n=n;
    m.pads.push(o);
  };

  /* --- le dessin de chaque couche --- */
  for(const [c,fs] of poses)for(const e of fs){
    const vides=[];                            // les effacements : [rang, surface, boîte]
    e.ops.forEach((op,i)=>{if(!op.dark){const s=grbSurface(op);if(s.length)vides.push({i,s,b:grbBoite(s),P:s.map(k=>({P:k.o,b:polyBBox(k.o)})),dans:grbTest(s)});}});
    const pres=grbRanger(vides);
    let rate=0;
    e.ops.forEach((op,i)=>{
      if(!op.dark)return;
      if(vides.length&&vides[vides.length-1].i>i){
        const s=grbSurface(op);
        if(!s.length)return;
        const b=grbBoite(s), dans=grbTest(s);
        const V2=pres(b).filter(v=>v.i>i&&ipcSeRecoupent(v.b,b)&&(op.t==="region"||grbTouche(s,v.s,dans,v.dans)));
        if(V2.length){
          const P=V2.flatMap(v=>grbPolys(v.s));
          // un effacement troué (ouverture creuse) n'efface pas son trou : test exact, à part
          const troue=v=>v.s.some(k=>k.t.length);
          const creux=V2.filter(troue).map(v=>v.dans);
          const plein=ipcGrille(V2.filter(v=>!troue(v)).flatMap(v=>v.P));
          let R=null;
          try{R=ipcBooleen(grbPolys(s).concat(P),(x,y)=>dans(x,y)&&!plein(x,y)&&!creux.some(f=>f(x,y)),b);}catch(_){R=null;}
          if(R){
            if(R.length)m.plans.push({c,n:net(op),g:R.map(r=>({o:grbPlat(r.o),t:r.t.map(grbPlat)}))});
            return;
          }
          rate++;
        }
      }
      if(op.t==="flash"){pastille(op,c);return;}
      if(op.t==="region"){
        const g=grbSurface(op).map(k=>({o:grbPlat(k.o)}));
        if(g.length)m.plans.push({c,n:net(op),g});
        return;
      }
      const w=grbR(VG.apSize(op.ap)*VG.opScale(op));
      if(op.t==="arc"){
        const o={c,n:net(op),w,s:[grbR(op.x1),grbR(op.y1)],e:[grbR(op.x2),grbR(op.y2)],m:[grbR(op.cx),grbR(op.cy)]};
        if(op.a1<op.a0)o.h=true;
        m.arcs.push(o);
      }else if(op.ap.t==="R")m.plans.push({c,n:net(op),g:grbSurface(op).map(k=>({o:grbPlat(k.o)}))});
      // un trait de longueur nulle est un point : le canevas ne le tracerait pas
      else if(Math.hypot(op.x2-op.x1,op.y2-op.y1)<1e-6)pastille(Object.assign({},op,{t:"flash",x:op.x1,y:op.y1,_s:null}),c);
      else m.pistes.push({c,n:net(op),w,p:[grbR(op.x1),grbR(op.y1),grbR(op.x2),grbR(op.y2)]});
    });
    if(rate)dit.add(e.nom+" : "+rate+" effacement(s) (polarité négative) non calculé(s), le cuivre montré y est trop grand");
  }

  /* --- le contour --- */
  const boucles=grbPourtours(VG.outlineSegments(de("outline").flatMap(e=>e.ops)))
    .map(b=>Object.assign(b,{a:Math.abs(VG.polyArea(b.p))})).filter(b=>b.a>0.01).sort((a,b)=>b.a-a.a)
    .filter((b,i,T)=>!T.slice(0,i).some(q=>Math.abs(q.a-b.a)<0.01*q.a&&Math.hypot(q.p[0][0]-b.p[0][0],q.p[0][1]-b.p[0][1])<0.5));
  /* La plus grande boucle n'est la carte que si elle entoure la moitié au moins des objets de cuivre :
     quand le bord ne se referme pas, il ne reste que les trous de fixation. */
  const cu=poses.filter(p=>cuivres.includes(p[0])).flatMap(p=>p[1]).flatMap(e=>e.ops)
    .map(op=>op.t==="flash"?[op.x,op.y]:op.t==="region"?null:[op.x1,op.y1]).filter(Boolean);
  const entoure=p=>2*cu.filter(q=>VG.pip(q,p)).length>=cu.length;
  if(boucles.length){
    const B=boucles[0].p;
    if(!entoure(B)||boucles.some(b=>b.a>0.1*boucles[0].a&&!VG.pip(b.p[0],B)&&b.p!==B))
      dit.add("contour mal fermé, ou de plusieurs cartes : laissé en traits, la carte n'a pas de bord utilisable");
    else{
      const dedans=boucles.slice(1).filter(b=>VG.pip(b.p[0],B));
      const trous=dedans.filter(b=>!dedans.some(q=>q.a>b.a&&VG.pip(b.p[0],q.p)));
      m.contour={o:grbPlat(grbPts(B)),t:trous.map(b=>grbPlat(grbPts(b.p)))};
      const jours=trous.reduce((t,b)=>t+b.jours,boucles[0].jours);
      if(jours)dit.add("contour refermé : "+jours+" jour(s) de moins de "+String(GRB_JOUR).replace(".",",")+" mm entre ses traits");
    }
  }else dit.add(de("outline").length?"contour ouvert : la carte n'a pas de bord fermé":"aucun fichier de contour");
  let bo=m.contour?polyBBox(boucles[0].p.map(p=>({x:p[0],y:p[1]}))):null;
  if(!bo){
    const b=VG.opsBounds(poses.filter(p=>cuivres.includes(p[0])||m.couches[p[0]]==="CONTOUR").flatMap(p=>p[1]).flatMap(e=>e.ops));
    if(b[2]>b[0])bo={x1:b[0],y1:b[1],x2:b[2],y2:b[3]};
  }

  /* --- les perçages --- */
  const vus=new Set();
  const trou=(h,plaque,extra)=>{
    const l=h.x2==null?0:Math.hypot(h.x2-h.x,h.y2-h.y);
    const x=l?(h.x+h.x2)/2:h.x, y=l?(h.y+h.y2)/2:h.y, d=grbR(h.d);
    const cle=[mdlCleXY(x,y),Math.round(d*100),Math.round(l*100)].join("|"), entre=cle+(extra?"|"+extra.sa+"-"+extra.sb:"");
    if(!(d>0)||vus.has(entre))return;          // le même trou en Excellon et en Gerber ; deux microvias empilés sont deux trous
    vus.add(cle);vus.add(entre);
    m.percages.push(Object.assign({x:grbR(x),y:grbR(y),d,p:plaque?"PLATED":"NONPLATED",ps:"",n:-1},
      l?{l:grbR(l+d),r:grbR(Math.atan2(h.y2-h.y,h.x2-h.x)*180/Math.PI)}:{},h.suite?{suite:1}:{},extra));   // suite : le même coup de fraise que le précédent
  };
  for(const e of L){
    if(e.type!=="drill"&&e.type!=="drill-npth")continue;
    const r=VG.parseExcellon(e.text,e.nom,n=>(fichiers.find(f=>nu(f.name)===nu(n))||{}).text);
    if(r.manques.length)dit.add(e.nom+" : "+r.manques.join(", ")+" : des perçages peuvent manquer ou être mal placés");
    /* un Excellon sans format ni virgule : l'échelle est celle qui met les trous sur la carte */
    let k=1;
    if(r.scaleGuess&&bo&&r.holes.length){
      const tol=0.02*Math.max(bo.x2-bo.x1,bo.y2-bo.y1);
      let n=-1;
      for(const f of [1,10,0.1,100,0.01]){
        const q=r.holes.filter(h=>h.x*f>=bo.x1-tol&&h.x*f<=bo.x2+tol&&h.y*f>=bo.y1-tol&&h.y*f<=bo.y2+tol).length;
        if(q>n){n=q;k=f;}
      }
      if(k!==1)dit.add(e.nom+" : format non déclaré, échelle des perçages déduite de la carte");
    }
    /* la portée : attribut X2, ou le commentaire de l'éditeur PCB (« L1-L2 ») */
    const s=/FileFunction,(?:Non)?Plated,(\d+),(\d+)/i.exec(e.text)||/^;.*\bL(\d+)-L(\d+)\b/m.exec(e.text);
    const a=s?cuivres[+s[1]-1]:null, b=s?cuivres[+s[2]-1]:null;
    const portee=a!=null&&b!=null&&(+s[1]>1||+s[2]<cuivres.length)?{sa:a,sb:b,ss:"calque"}:null;
    for(const h of r.holes)
      trou({x:h.x*k,y:h.y*k,x2:h.x2==null?null:h.x2*k,y2:h.y2==null?null:h.y2*k,d:h.d,suite:h.suite},e.type==="drill"&&h.plated,portee);
  }
  const flashs=poses.filter(p=>cuivres.includes(p[0])).flatMap(p=>p[1]).flatMap(e=>e.ops).filter(o=>o.t==="flash");
  for(const e of de("drill-gerber")){
    const np=VG.gerberDrillNP({parsed:e.parsed,name:e.nom},flashs);
    for(const o of e.ops){
      if(!o.dark||(o.t!=="flash"&&o.t!=="line"))continue;
      const d=VG.apSize(o.ap)*VG.opScale(o);
      trou(o.t==="flash"?{x:o.x,y:o.y,d}:{x:o.x1,y:o.y1,x2:o.x2,y2:o.y2,d},!np);
    }
  }
  if(!m.percages.length)dit.add("aucun perçage trouvé");

  /* --- les composants : le fichier de pose, et les pastilles qui nomment le leur --- */
  const parRef=new Map(), haut=cuivres.length?cuivres[0]:-1, bas=cuivres.length?cuivres[cuivres.length-1]:-1;
  const pose=de("pnp").map(e=>VG.parsePnP(e.text,e.nom));
  let comps=pose.flatMap(p=>p.comps);
  if(comps.length&&bo){
    const r=VG.fitComps(comps,[bo.x1,bo.y1,bo.x2,bo.y2],pose.every(p=>p.unitExplicit));
    comps=r.comps;
    if(r.note)dit.add("fichier de pose : "+r.note);
  }
  for(const c of comps){
    if(!c.ref||parRef.has(c.ref))continue;
    const t=c.dims||VG.pkgSize(c.pkg,c.ref);
    const o={ref:c.ref,val:c.val,pkg:c.pkg,x:grbR(c.x),y:grbR(c.y),r:grbR(c.rot),m:!!c.bottom,c:c.bottom?bas:haut,
             pads:[],taille:[t[0],t[1]]};      // taille : estimée, le cadre reste en tirets
    parRef.set(c.ref,o);m.composants.push(o);
  }
  const seuls=new Map();                       // repères que seules les pastilles connaissent
  for(const p of portees.values())if(!parRef.has(p.ref)){
    const l=seuls.get(p.ref)||[];l.push(p);seuls.set(p.ref,l);
  }
  for(const [ref,l] of seuls){
    const b=polyBBox(l), dessous=l.every(p=>p.parts.length===1&&p.parts[0].c==="BOTTOM");
    const o={ref,val:"",pkg:"",pose:false,x:grbR((b.x1+b.x2)/2),y:grbR((b.y1+b.y2)/2),r:0,m:false,c:dessous?bas:haut,pads:[]};
    parRef.set(ref,o);m.composants.push(o);
  }
  for(const p of portees.values()){
    /* la pastille est au repère de la carte ; le modèle la veut à celui du composant
       (l'inverse de mdlPlacer et de mdlPadPlace) */
    const c=parRef.get(p.ref), a=-c.r*Math.PI/180, dx=p.x-c.x, dy=p.y-c.y;
    const lx=dx*Math.cos(a)-dy*Math.sin(a), ly=dx*Math.sin(a)+dy*Math.cos(a);
    const o={x:grbR(c.m?-lx:lx),y:grbR(ly),ps:pile(p.parts),pin:p.pin,r:grbR(c.m?c.r-p.r:p.r-c.r)};
    if(c.m)o.m=1;
    if(p.n>=0)o.n=p.n;
    c.pads.push(o);
    if(c.taille)delete c.taille;               // les vraies pastilles valent mieux qu'une estimation
  }

  m.avertissements=[...dit];
  m.stats={composants:m.composants.length,nets:m.nets.length,pistes:m.pistes.length,arcs:m.arcs.length,
    longueur_cuivre:m.pistes.reduce((s,p)=>s+(cuivres.includes(p.c)?mdlLongueur(p.p):0),0),
    plans:m.plans.length,textes:0,percages:m.percages.filter(t=>!t.suite).length,
    percages_metallises:m.percages.filter(t=>t.p==="PLATED"&&!t.suite).length};
  return m;
}

/* ==========================================================================
   Des fichiers au modèle
   ========================================================================== */
const GRB_OCTETS_MAX=512*1024*1024;            // le plafond de lireZip (commun/kicad.js)
const GRB_INUTILES=/(^|\/)(__MACOSX\/|\._|\.DS_Store)|\.(pdf|png|jpe?g|gif|bmp|gbrjob|json|html?|md|docx?|xlsx?|step|stp|wrl|zip|rar|7z|tgz)$/i;

async function grbDegonfler(u8){
  const lecteur=new Blob([u8]).stream().pipeThrough(new DecompressionStream("gzip")).getReader(), L=[];
  let n=0;
  for(;;){
    const {done,value}=await lecteur.read();
    if(done)break;
    n+=value.length;
    if(n>GRB_OCTETS_MAX){lecteur.cancel();throw new Error("Archive de plus de 512 Mo une fois décompressée : refusée.");}
    L.push(value);
  }
  const out=new Uint8Array(n);
  let o=0;
  for(const v of L){out.set(v,o);o+=v.length;}
  return out;
}
/* L'archive .zip contient-elle un IPC-2581 ? Le nom suffit, sauf .xml : on regarde le début. */
async function grbZipIpc(u8,noms){
  if(noms.some(n=>/\.(cvg|ipc|ipc2581)$/i.test(n)))return true;
  if(VISUAL_GERBER.odbRoot(noms)!=null)return false;
  for(const n of noms.filter(x=>/\.xml$/i.test(x))){
    let x;
    try{x=await KICAD.lireZip(u8,c=>c===n);}catch(_){return true;}   // trop gros pour ici : le serveur
    if(/IPC-2581/i.test(new TextDecoder().decode(x.get(n).subarray(0,4000))))return true;
  }
  return false;
}
/* Fichiers choisis ou déposés → modèle ; null si c'est au serveur de les lire (IPC-2581). */
async function grbOuvrir(fichiers){
  const E=[];                                  // [{path, data}]
  for(const f of fichiers){
    if(f.size>GRB_OCTETS_MAX)throw new Error("Fichier trop grand : "+moPoids(f.size)+" (maximum 512 Mo).");
    let u8=new Uint8Array(await f.arrayBuffer());
    if(u8[0]===0x50&&u8[1]===0x4b&&u8[2]===3){
      const noms=[];
      await KICAD.lireZip(u8,c=>{noms.push(c);return false;});
      if(fichiers.length===1&&await grbZipIpc(u8,noms))return null;
      for(const [path,data] of await KICAD.lireZip(u8,c=>!GRB_INUTILES.test(c)))E.push({path,data});
      continue;
    }
    if(u8[0]===31&&u8[1]===139)u8=await grbDegonfler(u8);
    if(new TextDecoder("latin1").decode(u8.subarray(257,262))==="ustar"||/\.(tar|tgz|tar\.gz)$/i.test(f.name))
      for(const e of VISUAL_GERBER.odbUntar(u8)){if(!GRB_INUTILES.test(e.path))E.push(e);}
    else E.push({path:f.name,data:u8});
  }
  const T=E.map(e=>({path:e.path,name:e.path,text:VISUAL_GERBER.odbText(e.data)}));
  /* en vrac, le nom vient d'un Gerber, pas du LISEZMOI qui l'accompagne */
  const nom=fichiers.length===1?fichiers[0].name
    :(T.find(e=>/%FS/.test(e.text))||T[0]).name.replace(/\.[^.]+$/,"")+" (+"+(fichiers.length-1)+")";
  const odb=VISUAL_GERBER.odbRoot(T.map(e=>e.path))!=null?VISUAL_GERBER.convertOdb(T,nom):null;
  const m=odb?grbModele(odb.files.filter(f=>!f.ignore),nom,
                odb.warn.concat(odb.files.filter(f=>f.ignore&&f.hint).map(f=>f.hint)))
             :grbModele(T,nom);
  if(!m&&fichiers.length>1&&[...fichiers].some(apiEstIpc))return null;
  if(!m)throw new Error("Aucun Gerber (RS-274X) ni projet ODB++ reconnu dans « "+nom+" ».");
  m.origine=odb?"ODB++":"Gerber";
  if(odb&&odb.kicad)m.anneaux_kicad=true;         // 15-comparaison.js
  return m;
}
