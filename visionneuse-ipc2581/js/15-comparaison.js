"use strict";
/* =============================================================================
   visionneuse IPC-2581 — 15-comparaison.js
   COMPARER DEUX VERSIONS D'UNE CARTE. La carte ouverte est la référence ; on en
   ouvre une seconde (tout format que la visionneuse lit, pas forcément le même),
   et l'écran montre ce qui a changé : rouge, ce qui a disparu ; vert, ce qui est
   nouveau ; gris, ce qui est commun. Une fenêtre liste les perçages, les
   composants et le nombre d'objets changés par couche.

   L'image est calculée à la résolution de l'écran, à chaque zoom : les deux
   cartes sont peintes chacune sur sa toile, puis retranchées l'une de l'autre, les
   écarts par-dessus tout le reste. Un écart de moins d'un pixel n'y paraît qu'en
   zoomant ; les listes, elles, comparent les cotes des fichiers.

   Une seconde carte dont l'origine a bougé est recalée sur les perçages ; le
   décalage retenu est affiché, jamais tu.
   ============================================================================= */

/* mm : en dessous, deux positions sont la même (l'arrondi d'un Excellon à 3 décimales) */
const CMP_TOL=0.005;
const CMP_COUL={moins:"#ff4d4d",plus:"#3ddc84",egal:"#7d838c"};
let CMP=null;       // null, ou {b (état de la seconde carte), k, dx, dy, paires, liste, choisi}

/* L'état qu'aurait la visionneuse avec cette carte ouverte, sans l'ouvrir : le
   chargement ordinaire, puis tout est remis en place. */
function cmpEtat(modele,nom){
  const avant=Object.assign({},V);
  V.trous={pth:null,npth:null,cp:null};       // mdlChemins remplit cet objet sur place
  try{
    mdlCharger(modele,nom);
    return Object.assign({},V);
  }finally{
    Object.assign(V,avant);
    MDL_FORMES.clear();
    if(V.modele)ltPreparer();
  }
}

/* Les perçages d'une carte en millimètres */
function cmpTrous(e){
  const k=e.unite==="in"?25.4:e.unite==="µm"?0.001:1;
  const nCu=e.couches.filter(c=>c.cuivre).length, rang=i=>e.couches[i]&&e.couches[i].cuivre?e.couches[i].rangCu+1:0;
  const portee=t=>{                            // « L1-L2 » ; rien pour un trou traversant
    const [a,b]=[rang(t.sa),rang(t.sb)].sort((p,q)=>p-q);
    return a&&b>a&&!(a===1&&b===nCu)?"L"+a+"-L"+b:"";
  };
  return e.modele.percages.filter(t=>t.d*k>0.001).map(t=>({x:t.x*k,y:t.y*k,d:t.d*k,l:t.l>t.d?t.l*k:0,
    pth:!/NON/i.test(t.p||""),portee:portee(t)}));
}
/* Un index de points par cases de 1 mm : `pres(x,y,r)` rend ceux à moins de r */
function cmpGrille(L){
  const G=new Map(), cle=(a,b)=>a+","+b;
  for(const p of L){const c=cle(Math.floor(p.x),Math.floor(p.y));const l=G.get(c);if(l)l.push(p);else G.set(c,[p]);}
  return (x,y,r)=>{
    const out=[];
    for(let a=Math.floor(x-r);a<=Math.floor(x+r);a++)for(let b=Math.floor(y-r);b<=Math.floor(y+r);b++)
      for(const p of G.get(cle(a,b))||[])if(Math.hypot(p.x-x,p.y-y)<=r)out.push(p);
    return out;
  };
}
/* Le décalage (mm) qui amène la seconde carte sur la première : celui qui fait
   coïncider le plus de perçages. Zéro d'abord : à égalité, on ne décale pas. */
function cmpDecalage(A,B,boA,boB,tol){
  const essais=[[0,0],[boA.x1-boB.x1,boA.y1-boB.y1]];
  /* Un échantillon de B contre TOUS les trous de A : échantillonner les deux, c'est
     tomber sur des trous sans rapport dès qu'un seul s'ajoute en tête */
  const votes=new Map(), n0=Math.max(20,Math.min(250,Math.floor(5e5/(A.length||1)))), cran=Math.ceil(B.length/n0)||1;
  for(const b of B.filter((_,i)=>i%cran===0))for(const a of A){
    if(Math.abs(a.d-b.d)>0.01)continue;
    const c=Math.round((a.x-b.x)*50)+","+Math.round((a.y-b.y)*50), v=votes.get(c);
    if(v)v.n++;else votes.set(c,{n:1,d:[a.x-b.x,a.y-b.y]});
  }
  essais.push(...[...votes.values()].sort((p,q)=>q.n-p.n).slice(0,5).map(v=>v.d));
  const pres=cmpGrille(A);
  let mieux=[0,0], n=-1;
  for(const [dx,dy] of essais){
    const q=B.filter(b=>pres(b.x+dx,b.y+dy,tol||CMP_TOL).length).length;
    if(q>n){n=q;mieux=[dx,dy];}
  }
  // sans perçage commun, rien ne prouve un décalage : les fichiers gardent leur origine
  return {dx:n>0?mieux[0]:0,dy:n>0?mieux[1]:0,communs:Math.max(n,0)};
}

/* --- les perçages : retirés, ajoutés, déplacés, changés --- */
function cmpListeTrous(A,B,tol){
  tol=tol||CMP_TOL;
  const out=[], libres=new Set(B), pres=cmpGrille(B), reste=[], f=v=>cmpNb(v);
  const nom=t=>"⌀"+f(t.d)+(t.l?" × "+f(t.l):"")+(t.pth?"":" non métallisé")+(t.portee?" "+t.portee:"");
  const pareil=(a,b)=>Math.abs(a.d-b.d)<=tol&&Math.abs(a.l-b.l)<=2*tol&&a.pth===b.pth&&a.portee===b.portee;
  // les identiques d'abord : deux microvias empilés sont au même endroit
  const autres=A.filter(a=>{
    const b=pres(a.x,a.y,tol).find(q=>libres.has(q)&&pareil(a,q));
    return !(b&&libres.delete(b));
  });
  for(const a of autres){
    const b=pres(a.x,a.y,tol).find(q=>libres.has(q));
    if(!b){reste.push(a);continue;}
    libres.delete(b);
    out.push({cat:"Perçages",genre:"change",x:a.x,y:a.y,msg:"changé : "+nom(a)+" → "+nom(b)});
  }
  /* un trou parti et un trou identique apparu tout près : il a bougé */
  const pres2=cmpGrille([...libres]);
  for(const a of reste){
    const b=pres2(a.x,a.y,2).filter(q=>libres.has(q)&&pareil(a,q))
      .sort((p,q)=>Math.hypot(p.x-a.x,p.y-a.y)-Math.hypot(q.x-a.x,q.y-a.y))[0];
    if(b){libres.delete(b);out.push({cat:"Perçages",genre:"change",x:b.x,y:b.y,
      msg:"déplacé de "+f(Math.hypot(b.x-a.x,b.y-a.y))+" mm : "+nom(a)});}
    else out.push({cat:"Perçages",genre:"moins",x:a.x,y:a.y,msg:"retiré : "+nom(a)});
  }
  for(const b of libres)out.push({cat:"Perçages",genre:"plus",x:b.x,y:b.y,msg:"ajouté : "+nom(b)});
  return out;
}
/* --- les composants, par repère. `T` ramène un point de B en mm dans le repère de A --- */
function cmpListeComps(A,B,kA,T,autre,tol){
  /* d'un format à l'autre, un nom de boîtier perd ses espaces ou gagne un numéro (« R_0805_9 »), une valeur
     est entourée d'autres mots (« 10K », « R0402_10K_1% »), et un champ vide n'est pas un changement */
  const mots=v=>new Set(v.toUpperCase().split(/[^A-Z0-9.,%]+/).filter(Boolean)), contient=(p,q)=>[...q].every(m=>p.has(m));
  const diff=(a,b,val)=>{
    if(!autre)return (a||"")!==(b||"");
    if(!a||!b)return false;
    const sans=v=>v.replace(/[\W_]/g,""), num=v=>sans(v.replace(/_\d+$/,"")), [p,q]=[sans(a),sans(b)];
    return p!==q&&num(a)!==q&&p!==num(b)&&!(val&&(contient(mots(a),mots(b))||contient(mots(b),mots(a))));
  };
  const out=[], b=new Map(B.map(c=>[c.ref,c])), f=v=>cmpNb(v);
  /* l'ODB++ de KiCad numérote les repères en double (STITCH1, STITCH1_1…) ; un fichier de pose les répète */
  const nu=c=>c.ref.replace(/_\d+$/,""), double=(c,M)=>{const q=autre&&nu(c)!==c.ref&&M.get(nu(c));return !!q&&!diff(c.val,q.val,true);};
  const a0=new Map(A.map(c=>[c.ref,c])), b0=new Map(b);
  const ligne=(genre,p,msg)=>out.push({cat:"Composants",genre,x:p.x,y:p.y,msg});
  /* composants du dessous : l'angle compté vu de dessous ou vu de dessus, selon le format */
  const dessous=autre?A.filter(a=>a.m&&b.has(a.ref)):[], ecart=(a,c,s)=>Math.abs((((s*(c.r||0)-(a.r||0))%360)+540)%360-180)>0.05;
  const vote=s=>dessous.filter(a=>ecart(a,b.get(a.ref),s)).length, envers=vote(-1)<vote(1)?-1:1;
  /* un repère numéroté d'un seul côté (« C8_1 ») sans son double en face : c'est C8 */
  const seul=(L,M,N)=>new Map(autre?L.filter(c=>nu(c)!==c.ref&&!M.has(c.ref)&&!N.has(nu(c))&&M.has(nu(c))).map(c=>[nu(c),c]):[]);
  const sB=seul(B,a0,b0), seulA=seul(A,b0,a0);
  for(const a of A){
    const p={x:a.x*kA,y:a.y*kA}, c=b.get(a.ref)||sB.get(a.ref)||(seulA.get(nu(a))===a?b.get(nu(a)):undefined);
    if(!c&&double(a,b0))continue;
    if(!c){ligne("moins",p,a.ref+" retiré"+(a.val?" ("+a.val+")":""));continue;}
    b.delete(c.ref);
    if((a.pose===false)!==(c.pose===false))continue;   // d'un côté, connu par ses seules pastilles : ni place, ni angle, ni valeur
    const q=T(c.x,c.y), d=Math.hypot(q.x-p.x,q.y-p.y), dit=[];
    if(!!a.m!==!!c.m)dit.push("changé de face");
    if(d>Math.max(0.01,tol))dit.push("déplacé de "+f(d)+" mm");
    const r=((((a.m&&c.m?envers:1)*(c.r||0)-(a.r||0))%360)+540)%360-180;
    if(Math.abs(r)>0.05)dit.push("tourné de "+f(r)+"°");
    if(diff(a.val,c.val,true))dit.push("valeur "+(a.val||"—")+" → "+(c.val||"—"));
    if(diff(a.pkg,c.pkg))dit.push("boîtier "+(a.pkg||"—")+" → "+(c.pkg||"—"));
    if(dit.length)ligne("change",q,a.ref+" "+dit.join(", "));
  }
  for(const c of b.values())if(!double(c,a0))ligne("plus",T(c.x,c.y),c.ref+" ajouté"+(c.val?" ("+c.val+")":""));
  return out;
}

/* --- les couches : à qui correspond laquelle, et combien d'objets diffèrent --- */
/* D'abord le nom, puis le rang de cuivre, ou le genre et la face : « F.Cu » d'un
   IPC-2581 est le TOP d'un Gerber. */
function cmpPaires(A,B){
  const libres=new Set(B), out=[];
  const face=c=>/BOT|DESSOUS|^B[._]/i.test(c.nom)?"b":/TOP|DESSUS|^F[._]/i.test(c.nom)?"t":"";
  const nCu=L=>L.filter(c=>c.cuivre).length, memeCu=nCu(A)===nCu(B);
  const prend=t=>{for(const b of libres)if(t(b)){libres.delete(b);return b;}return null;};
  const nu=s=>s.toLowerCase().replace(/\.g\w\w$/,"").replace(/[^a-z0-9]/g,"");
  const noms=A.map(a=>prend(b=>b.nom.toLowerCase()===a.nom.toLowerCase()&&b.cuivre===a.cuivre));
  // « F.Courtyard » et le Gerber « carte-F_Courtyard.gbr »
  A.forEach((a,i)=>{const n=nu(a.nom);if(!noms[i]&&!a.cuivre&&n.length>3)noms[i]=prend(b=>{const m=nu(b.nom);return !b.cuivre&&m.length>3&&(m.endsWith(n)||n.endsWith(m));});});
  A.forEach((a,i)=>out.push([a,noms[i]||prend(b=>a.cuivre?b.cuivre&&memeCu&&b.rangCu===a.rangCu
    :!b.cuivre&&a.genre!=="autre"&&b.genre===a.genre&&face(b)===face(a))]));
  for(const b of libres)out.push([null,b]);
  return out;
}
// le point à mi-parcours d'un arc : lui seul distingue l'arc de son complément
const cmpFaite=a=>{const q=mdlArc(a),t=q.d+(q.h?-1:1)*mdlArcAngle(q)/2;return [q.cx+q.r*Math.cos(t),q.cy+q.r*Math.sin(t)];};
const cmpAire=o=>{const T=[];for(let i=0;i+1<o.length;i+=2)T.push({x:o[i],y:o[i+1]});return signedArea(T);};
/* Les objets d'une couche en clés comparables : cotes au micron, en mm dans le
   repère de la première carte, un trait et le même tiré à l'envers étant égaux. */
function cmpCles(c,modele,k,dx,dy){
  const r=v=>Math.round(v*1000+1e-4), P=(x,y)=>r(x*k+dx)+","+r(y*k+dy), L=[];
  const forme=q=>{const f=modele.formes[q.forme]||modele.formesuser[q.forme];
    return f?JSON.stringify(f,(_,v)=>typeof v==="number"?r(v*k):v):"D"+r((q.d||0)*k);};
  const anneau=o=>{const T=[];for(let i=0;i+1<o.length;i+=2)T.push(P(o[i],o[i+1]));return T.sort().join(" ");};
  for(const q of c.pads)L.push("P"+P(q.x,q.y)+"|"+Math.round(((q.rot%360)+360)%360*10)+"|"+(q.mir?1:0)+"|"+forme(q));
  for(const t of c.pistes)for(let i=0;i+3<t.p.length;i+=2)
    L.push("L"+[P(t.p[i],t.p[i+1]),P(t.p[i+2],t.p[i+3])].sort().join("|")+"|"+r(t.w*k));
  for(const a of c.arcs)if(a.s&&a.e&&a.m)L.push("A"+[P(a.s[0],a.s[1]),P(a.e[0],a.e[1])].sort().join("|")+"|"+P(...cmpFaite(a))+"|"+r(a.w*k));
  for(const g of c.plans)for(const ct of g.g)L.push("Z"+anneau(ct.o)+"/"+(ct.t||[]).map(anneau).sort().join("/"));
  for(const t of c.textes)L.push("T"+t.t+"|"+P(t.x,t.y)+"|"+r((t.h||0)*k)+"|"+Math.round((t.r||0)*10)+"|"+(t.m?1:0));
  return L;
}
/* D'un format à l'autre, la même forme s'écrit autrement (macro, rotation, rectangle en
   quatre traits…) et les cotes sont arrondies autrement. Chaque objet devient, en mm dans
   le repère de la première carte, sa boîte `b`, son milieu {x,y}, des mesures `v` qui
   varient peu quand ses points bougent peu, et ce qu'il peint : `l` et `w` (une ligne et sa
   largeur) ou `s` (des surfaces [{o,t}]). */
function cmpMesures(c,modele,k,dx,dy){
  const L=[], pt=(x,y)=>({x:x*k+dx,y:y*k+dy}), aire=o=>Math.abs(signedArea(o));
  const suite=p=>{const o=[];for(let i=0;i+1<p.length;i+=2)o.push(pt(p[i],p[i+1]));return o;};
  const mesure=(o,b,a,pente)=>{
    const w=b.x2-b.x1, h=b.y2-b.y1;
    return Object.assign(o,{b,x:(b.x1+b.x2)/2,y:(b.y1+b.y2)/2,v:[w,h,a/(Math.max(w,h)||1),pente]});
  };
  const trait=(l,w,long)=>{
    const b=polyBBox(l), r=w/2, z=l[l.length-1], u=z.x-l[0].x, v=z.y-l[0].y;
    L.push(mesure({l,w},{x1:b.x1-r,y1:b.y1-r,x2:b.x2+r,y2:b.y2+r},w*long+Math.PI*r*r,u*v/(Math.hypot(u,v)||1)));
  };
  const surface=s=>{
    const trous=s.flatMap(g=>g.t).map(t=>mesure({},polyBBox(t),aire(t),0));
    L.push(mesure({s,trous},polyBBox(s.flatMap(g=>g.o)),s.reduce((n,g)=>g.t.reduce((n,t)=>n-aire(t),n+aire(g.o)),0),0));
  };
  for(const q of c.pads){
    const b=padBord(q,modele), u=!modele.formes[q.forme]&&modele.formesuser[q.forme];
    if(!b.rayon&&!b.polys.length)continue;     // ni forme ni diamètre : rien n'est peint
    if(b.rayon)trait([pt(q.x,q.y)],2*b.rayon*k,0);
    else{
      const P=b.polys.map(suite), s=u?u.plans.map(g=>({o:P.shift(),t:P.splice(0,(g.t||[]).length)})):[{o:P[0],t:[]}];
      surface(modele.anneaux_kicad?s.map(cmpAnneau):s);
    }
  }
  for(const t of c.pistes)for(let i=0;i+3<t.p.length;i+=2){
    const l=suite(t.p.slice(i,i+4));
    trait(l,t.w*k,Math.hypot(l[1].x-l[0].x,l[1].y-l[0].y));
  }
  for(const a of c.arcs)if(a.s&&a.e&&a.m){
    const q=mdlArc(a), t=(q.h?-1:1)*mdlArcAngle(q), n=Math.max(2,Math.ceil(Math.abs(t)*Math.sqrt(q.r*k/0.016)));   // 2 µm de flèche
    trait(Array.from({length:n+1},(_,i)=>pt(q.cx+q.r*Math.cos(q.d+t*i/n),q.cy+q.r*Math.sin(q.d+t*i/n))),a.w*k,Math.abs(t)*q.r*k);
  }
  for(const g of c.plans)for(const ct of g.g)surface([{o:suite(ct.o),t:(ct.t||[]).map(suite)}]);
  L.textes=c.textes.filter(t=>!t.traits).map(t=>cmpTexte(t,k,dx,dy));
  return L;
}
/* Un texte donné en toutes lettres : sa place (`b`, et `dans` qui dit si un objet y tient tout
   entier). La police n'est pas dans le fichier : ses lettres ne se comparent pas. */
function cmpTexte(t,k,dx,dy){
  const h=(t.h>0?t.h:1.2/k), n=String(t.t||"").length*h, a=(t.r||0)*Math.PI/180, co=Math.cos(a), si=Math.sin(a), s=t.m?-1:1, g=0.3*h;
  let q=t.b;                                   // la boîte : relative au texte, ou dans le repère de la carte
  const loin=(x,y)=>Math.hypot(Math.max(q[0]-x,0,x-q[2]),Math.max(q[1]-y,0,y-q[3]));
  if(!q)q=[-n,-h,n,h];                         // sans boîte : que la place soit son début, son milieu ou sa fin
  else if(loin(t.x,t.y)<loin(0,0))q=[q[0]-t.x,q[1]-t.y,q[2]-t.x,q[3]-t.y];
  const coin=(x,y)=>({x:(t.x+s*x*co-y*si)*k+dx,y:(t.y+s*x*si+y*co)*k+dy});
  const b=polyBBox([coin(q[0]-g,q[1]-g),coin(q[2]+g,q[1]-g),coin(q[2]+g,q[3]+g),coin(q[0]-g,q[3]+g)]);
  const tient=p=>{const u=(p.x-dx)/k-t.x, v=(p.y-dy)/k-t.y, x=s*(u*co+v*si), y=v*co-u*si;return x>=q[0]-g&&x<=q[2]+g&&y>=q[1]-g&&y<=q[3]+g;};
  return {t:String(t.t||""),x:t.x*k+dx,y:t.y*k+dy,b,dans:o=>(o.l||o.s.flatMap(g=>g.o)).every(tient)};
}
/* KiCad (jusqu'à 10.0.5) écrit un cercle de largeur w avec un trou trop grand de w/2 : le
   trou qu'il fallait. Ce qui n'est pas un anneau rond ne change pas. */
function cmpAnneau(g){
  if(g.t.length!==1||g.o.length<12)return g;
  const O=polyBBox(g.o), I=polyBBox(g.t[0]), D=O.x2-O.x1, d=I.x2-I.x1, x=(I.x1+I.x2)/2, y=(I.y1+I.y2)/2;
  if(Math.abs(signedArea(g.o))<0.75*D*D||Math.abs(signedArea(g.o))>0.8*D*D)return g;
  const z=(D-(D-d)/0.75)/d;
  return {o:g.o,t:z>0?[g.t[0].map(p=>({x:x+(p.x-x)*z,y:y+(p.y-y)*z}))]:[]};
}
/* Le bord d'un objet : des points espacés de 0,1 mm au plus (0,5 % du côté s'il est long) et
   leur normale vers le dehors */
function cmpBord(o){
  const B=[], longer=(a,b,nx,ny,r)=>{
    const l=Math.hypot(b.x-a.x,b.y-a.y), n=Math.ceil(l/Math.max(0.1,l/200))||1;
    for(let i=0;i<n;i++){const t=(i+0.5)/n;B.push([a.x+(b.x-a.x)*t+nx*r,a.y+(b.y-a.y)*t+ny*r,nx,ny]);}
  };
  if(o.l){
    const r=o.w/2, z=o.l[o.l.length-1];
    for(let i=1;i<o.l.length;i++){
      const a=o.l[i-1], b=o.l[i], l=Math.hypot(b.x-a.x,b.y-a.y);
      if(l)for(const s of [1,-1])longer(a,b,-s*(b.y-a.y)/l,s*(b.x-a.x)/l,r);
    }
    for(const p of [o.l[0],z])for(let i=0;i<16;i++){const u=Math.cos(i*Math.PI/8), v=Math.sin(i*Math.PI/8);B.push([p.x+u*r,p.y+v*r,u,v]);}
  }else for(const g of o.s)[g.o,...g.t].forEach((P,n)=>{
    const s=(signedArea(P)>0?1:-1)*(n?-1:1);
    P.forEach((a,i)=>{const b=P[(i+1)%P.length], l=Math.hypot(b.x-a.x,b.y-a.y);if(l)longer(a,b,s*(b.y-a.y)/l,-s*(b.x-a.x)/l,0);});
  });
  return B;
}
/* L'objet peint-il ce point, à e près ? */
function cmpPeint(o,x,y,e){
  if(o.l){
    const r=o.w/2+e;
    if(o.l.length<2)return Math.hypot(x-o.l[0].x,y-o.l[0].y)<=r;
    for(let i=1;i<o.l.length;i++)if(distSegment(x,y,o.l[i-1].x,o.l[i-1].y,o.l[i].x,o.l[i].y)<=r)return true;
    return false;
  }
  const t=o.test||(o.test=grbTest(o.s));
  const f=e*Math.SQRT1_2;
  return t(x,y)||(e>0&&[[e,0],[-e,0],[0,e],[0,-e],[f,f],[f,-f],[-f,f],[-f,-f]].some(([u,v])=>t(x+u,y+v)));
}
/* Ceux de R dont l'autre carte ne peint pas toute la surface. Là où il manque de la matière,
   le bord du manque est un bout de l'objet ou un bout de ce que l'autre peint : on essaie des
   points juste en dedans de l'un, juste en dehors des autres. */
function cmpManque(R,B,tol,juste){
  const pres=grbRanger(B);
  return R.filter(a=>{
    const voisins=pres(a.b).filter(q=>ipcSeRecoupent(q.b,a.b));
    if(!voisins.length)return true;
    const g=tol+juste, X1=a.b.x1-g, X2=a.b.x2+g, Y1=a.b.y1-g, Y2=a.b.y2+g;
    const ici=voisins.length<64?()=>voisins:pres;
    const nu=(x,y)=>cmpPeint(a,x,y,0)&&!ici({x1:x-tol,y1:y-tol,x2:x+tol,y2:y+tol}).some(q=>x>=q.b.x1-tol&&x<=q.b.x2+tol&&y>=q.b.y1-tol&&y<=q.b.y2+tol&&cmpPeint(q,x,y,tol));
    return cmpBord(a).some(([x,y,u,v])=>nu(x-u*juste,y-v*juste))
      ||voisins.some(q=>(q.bord||(q.bord=cmpBord(q))).some(([x,y,u,v])=>x>=X1&&x<=X2&&y>=Y1&&y<=Y2&&nu(x+u*(tol+juste),y+v*(tol+juste))));
  });
}
/* Les objets sans jumeau, puis, parmi eux, ceux que l'autre carte ne dessine pas autrement */
function cmpApparier(A,B,tol,pas){
  const juste=pas?tol:0.002;                   // retrait des points d'essai : la taille aussi est arrondie, ou un rond est à facettes (5 µm)
  const jumeau=(a,L,pris)=>L.find(q=>!pris.has(q)&&q.v.every((v,i)=>Math.abs(v-a.v[i])<=2*tol));
  const memesTrous=(a,b)=>{
    const S=a.trous||[], T=b.trous||[], pris=new Set(), pres=T.length?cmpGrille(T):()=>[];
    return S.length===T.length&&S.every(t=>{const q=jumeau(t,pres(t.x,t.y,tol),pris);return q&&pris.add(q);});
  };
  const pres=cmpGrille(B), pris=new Set(), seuls=A.filter(a=>{
    const b=jumeau(a,pres(a.x,a.y,tol).filter(q=>memesTrous(a,q)),pris);
    return !(b&&pris.add(b));
  });
  const libres=B.filter(b=>!pris.has(b)), TA=A.textes||[], TB=B.textes||[], encre=new Set();
  const meme=(t,L)=>L.some(q=>q.t===t.t&&Math.hypot(q.x-t.x,q.y-t.y)<=2*tol);
  /* un texte d'un côté, ses lettres en traits de l'autre : présent si des objets sans jumeau y tiennent */
  const absents=(T,U,L)=>{
    const pres=grbRanger(L);
    return T.filter(t=>{const l=pres(t.b).filter(t.dans);l.forEach(o=>encre.add(o));return !l.length&&!meme(t,U);}).length;
  };
  const tA=absents(TA,TB,libres), tB=absents(TB,TA,seuls), reste=o=>!encre.has(o);
  return {plus:tB+cmpManque(libres.filter(reste),A,tol,juste).length,moins:tA+cmpManque(seuls.filter(reste),B,tol,juste).length};
}
/* Le pas (mm) auquel un fichier arrondit ses positions, 0 s'il est plus fin que 2,5 µm */
function cmpPas(modele,k){
  // sans les oblongs : leur milieu tombe entre deux pas
  const P=modele.percages.concat(modele.pads).filter(q=>!q.l).slice(0,3000).flatMap(q=>[q.x*k,q.y*k]);
  return P.length<20?0:[0.0254,0.01,0.00254].find(p=>P.every(v=>Math.abs(v/p-Math.round(v/p))*p<2e-5))||0;
}
function cmpCompter(a,b){
  const n=new Map();
  for(const c of a)n.set(c,(n.get(c)||0)+1);
  let plus=0;
  for(const c of b){const q=n.get(c)||0;if(q)n.set(c,q-1);else plus++;}
  let moins=0;
  for(const q of n.values())moins+=q;
  return {plus,moins};
}

/* La surface d'une carte (mm²) et son nombre de découpes ; null sans contour */
function cmpContour(ct,k){
  if(!ct||!ct.o)return null;
  const P=o=>Math.abs(cmpAire(o))*k*k;
  return {s:(ct.t||[]).reduce((s,t)=>s-P(t),P(ct.o)),n:(ct.t||[]).length};
}
/* Des millimètres lisibles, quelle que soit l'unité de la carte ouverte */
function cmpNb(v){return String(Math.round(v*1000)/1000).replace(".",",");}

/* Toute la comparaison, sans écran : rend l'état CMP */
function cmpFaire(modele,nom){
  const b=cmpEtat(modele,nom), kA=mdlK(), kB=b.unite==="in"?25.4:b.unite==="µm"?0.001:1;
  const bo=(q,k)=>({x1:q.x1*k,y1:q.y1*k,x2:q.x2*k,y2:q.y2*k}), boA=bo(V.bbox,kA), boB=bo(b.bbox,kB);
  const autre=(V.modele.origine||"")!==(b.modele.origine||""), pas=autre?Math.max(cmpPas(V.modele,kA),cmpPas(b.modele,kB)):0;
  const tol=Math.max(CMP_TOL,pas);             // l'arrondi déplace un point de 0,71 pas au plus, un petit arc un peu davantage
  const tA=cmpTrous(V), tB=cmpTrous(b), rec=cmpDecalage(tA,tB,boA,boB,tol), {dx,dy}=rec;
  const T=(x,y)=>({x:x*kB+dx,y:y*kB+dy});
  const liste=cmpListeTrous(tA,tB.map(t=>Object.assign({},t,{x:t.x+dx,y:t.y+dy})),tol);
  /* un fichier qui ne nomme aucun composant (un Gerber, souvent) ne dit pas qu'ils ont été retirés */
  const comps=V.modele.composants.length&&b.modele.composants.length;
  if(comps)liste.push(...cmpListeComps(V.modele.composants,b.modele.composants,kA,T,autre,tol));
  const cA=cmpContour(V.modele.contour,kA), cB=cmpContour(b.modele.contour,kB), f2=v=>String(Math.round(v*100)/100).replace(".",",");
  const contour=!cA&&!cB?"":!cA?"absent de la première":!cB?"absent de la seconde"
    :Math.abs(cA.s-cB.s)>(autre?4*tol*Math.sqrt(cA.s):0)+0.02+1e-4*cA.s||cA.n!==cB.n?"surface "+f2(cA.s)+" → "+f2(cB.s)+" mm², découpes "+cA.n+" → "+cB.n:"";
  const paires=cmpPaires(V.couches,b.couches);
  // d'un format à l'autre, le bord est une couche ou ne l'est pas : `contour` en juge
  const lire=autre?cmpMesures:cmpCles;
  const couches=paires.filter(([p,q])=>((p&&p.cpt)||(q&&q.cpt))&&!(autre&&(p||q).genre==="contour")).map(([p,q])=>Object.assign({nom:p?p.nom:q.nom,avec:p&&q?q.nom:"",a:!!p,b:!!q},
    (autre?cmpApparier:cmpCompter)(p?lire(p,V.modele,kA,0,0):[],q?lire(q,b.modele,kB,dx,dy):[],tol,pas)));
  const dim=q=>cmpNb(q.x2-q.x1)+" × "+cmpNb(q.y2-q.y1)+" mm";
  return {b,k:kB/kA,dx:dx/kA,dy:dy/kA,paires,couches,liste,contour,comps,pas,tol,anneaux:autre&&!!(V.modele.anneaux_kicad||b.modele.anneaux_kicad),textes:autre?paires.flat().filter(Boolean).reduce((n,c)=>n+c.textes.filter(t=>!t.traits).length,0):0,choisi:-1,communs:rec.communs,
          nTrous:[tA.length,tB.length],
          taille:Math.abs((boA.x2-boA.x1)-(boB.x2-boB.x1))>2*tol||Math.abs((boA.y2-boA.y1)-(boB.y2-boB.y1))>2*tol?dim(boA)+" → "+dim(boB):""};
}

/* ==========================================================================
   L'image
   ========================================================================== */
/* Peindre la seconde carte : sa vue est celle de l'écran, décalée et à son unité */
function cmpVueB(fn){
  const v=V.vue, s=v.scale, k=CMP.k, avant=Object.assign({},v), x0=v.flip?bcx():0;
  v.scale=s*k;
  v.ox=v.flip?avant.ox+2*x0*s*(1-k)-CMP.dx*s:avant.ox+CMP.dx*s;
  v.oy=avant.oy-CMP.dy*s;
  try{fn();}finally{Object.assign(v,avant);}
}
const CMP_TOILES=[];
/* Appelé par peindre() : peint la comparaison à la place des couches ; faux s'il n'y en a pas */
function cmpTrace(c,dpr,W,H){
  if(!CMP)return false;
  while(CMP_TOILES.length<4)CMP_TOILES.push(document.createElement("canvas").getContext("2d"));
  const [ta,tb,td,ecarts]=CMP_TOILES;
  const vide=t=>{t.setTransform(1,0,0,1,0,0);t.globalCompositeOperation="source-over";t.globalAlpha=1;t.clearRect(0,0,W,H);};
  for(const t of CMP_TOILES){
    if(t.canvas.width!==W||t.canvas.height!==H){t.canvas.width=W;t.canvas.height=H;}
    vide(t);
  }
  /* x, combiné à y décalé de chaque cran de D, teint, puis posé sur `sur` */
  const poser=(x,op,y,D,coul,sur,alpha)=>{
    vide(td);td.drawImage(x.canvas,0,0);
    td.globalCompositeOperation=op;
    for(const [dx,dy] of D)td.drawImage(y.canvas,dx,dy);
    td.globalCompositeOperation="source-in";td.fillStyle=coul;td.fillRect(0,0,W,H);
    sur.setTransform(1,0,0,1,0,0);sur.globalAlpha=alpha;sur.drawImage(td.canvas,0,0);sur.globalAlpha=1;
  };
  /* retrancher en débordant d'un pixel : le lissage des bords laisserait un liseré partout */
  const JUSTE=[[0,0]], LARGE=[[0,0],[1,0],[-1,0],[0,1],[0,-1]];
  const etape=(pa,pb,egal,alpha)=>{
    vide(ta);vide(tb);
    if(pa)pa(ta);
    if(pb)cmpVueB(()=>pb(tb));
    if(pa&&pb)poser(ta,"destination-in",tb,JUSTE,egal,c,alpha);
    if(pa)poser(ta,"destination-out",tb,LARGE,CMP_COUL.moins,ecarts,1);
    if(pb)poser(tb,"destination-out",ta,LARGE,CMP_COUL.plus,ecarts,1);
  };
  const couche=q=>q&&(t=>{const o=Object.assign({},q,{couleur:"#fff"});peindreCouche(t,dpr,o,true);peindreTextes(t,dpr,[o]);});
  const ordre=ordreCouches();
  const rang=p=>p[0]?ordre.indexOf(p[0]):ordre.length;
  for(const [a,b] of CMP.paires.slice().sort((p,q)=>rang(p)-rang(q)))
    if(a?a.visible:b.visible)etape(couche(a),couche(b),CMP_COUL.egal,0.45);
  const trous=t=>o=>{poserMonde(o,dpr);o.fillStyle="#fff";o.fill(t.pth,"nonzero");o.fill(t.npth,"nonzero");};
  if(V.aff.trous)etape(trous(V.trous),trous(CMP.b.trous),TROU,1);
  const bord=p=>p&&(o=>{poserMonde(o,dpr);o.strokeStyle="#fff";o.lineWidth=1.5/V.vue.scale;o.stroke(p);});
  if(V.aff.contour)etape(bord(V.contour),bord(CMP.b.contour),CMP_COUL.egal,1);
  c.setTransform(1,0,0,1,0,0);c.drawImage(ecarts.canvas,0,0);
  const e=CMP.liste[CMP.choisi];
  if(e){
    const p=w2s(e.x/mdlK(),e.y/mdlK());
    c.setTransform(dpr,0,0,dpr,0,0);c.strokeStyle="#f2c744";c.lineWidth=2;
    c.beginPath();c.arc(p.x,p.y,16,0,2*Math.PI);c.stroke();
  }
  return true;
}

/* ==========================================================================
   La fenêtre
   ========================================================================== */
const CMP_LIGNES=400;
function cmpAfficher(){
  let box=document.getElementById("cmpFen");
  if(!CMP){if(box)box.hidden=true;return;}
  if(!box){
    box=document.createElement("div");
    box.id="cmpFen";box.className="modal-box drc-fen";
    document.body.appendChild(box);
  }
  box.hidden=false;
  const puce=(coul,t)=>'<span style="color:'+coul+'">■</span> '+t;
  let h='<header class="modal-head"><div><h3>Comparaison</h3><small>'+esc(V.fichier)+" → "+esc(CMP.b.fichier)+'</small></div>'+
    '<div><button class="pnl-btn" id="cmpFermer" title="Quitter la comparaison">✕</button></div></header>'+
    '<div class="drc-infos">'+puce(CMP_COUL.moins,"retiré")+" "+puce(CMP_COUL.plus,"ajouté")+" "+puce(CMP_COUL.egal,"commun");
  if(CMP.dx||CMP.dy)h+="<br>Origine différente : seconde carte recalée de X "+esc(mdlMes(CMP.dx))+", Y "+esc(mdlMes(CMP.dy))+".";
  if(CMP.nTrous[0]&&CMP.nTrous[1]&&CMP.communs*2<Math.min(...CMP.nTrous))
    h+="<br><b>"+CMP.communs+" perçage(s) en commun sur "+Math.min(...CMP.nTrous)+" : est-ce bien la même carte ?</b>";
  if(CMP.contour)h+="<br>Contour : "+esc(CMP.contour)+".";
  if(CMP.taille)h+="<br>Dimensions : "+esc(CMP.taille)+".";
  h+='</div><div class="drc-liste">';
  const cat=(t,n)=>'<div class="drc-cat">'+t+' <span>'+n+'</span></div>';
  for(const t of ["Perçages","Composants"]){
    const L=CMP.liste.map((e,i)=>[e,i]).filter(([e])=>e.cat===t);
    h+=cat(t,L.length);
    if(!L.length)h+='<div class="drc-vide">'+(t==="Composants"&&!CMP.comps?"Non comparés : un des deux fichiers ne nomme aucun composant.":"Aucun changement.")+'</div>';
    for(const [e,i] of L.slice(0,CMP_LIGNES))
      h+='<div class="drc-row'+(i===CMP.choisi?" on":"")+'" data-i="'+i+'" style="color:'+(CMP_COUL[e.genre]||"#f2c744")+'">'+esc(e.msg)+'</div>';
    if(L.length>CMP_LIGNES)h+='<div class="drc-vide">… et '+(L.length-CMP_LIGNES)+" autre(s).</div>";
  }
  h+=cat("Couches (objets du fichier)",CMP.couches.filter(c=>c.plus||c.moins).length);
  const mot=t=>'<div class="drc-vide">'+t+"</div>";
  if(CMP.pas)h+=mot("Positions arrondies à "+cmpNb(CMP.pas)+" mm dans l'un des fichiers : un écart de moins de "+cmpNb(CMP.tol)+" mm ne s'y voit pas. Un export plus précis (KiCad : champ « Precision ») le montrerait.");
  if(CMP.anneaux)h+=mot("Cercles tracés : l'ODB++ de KiCad les écrit trop fins d'un quart. Comparés avec leur vraie largeur.");
  if(CMP.textes)h+=mot(CMP.textes+" texte(s) écrits en toutes lettres : leur présence est vérifiée, pas leur contenu quand l'autre fichier les dessine en traits.");
  for(const c of CMP.couches)
    h+='<div class="drc-vide" style="padding:4px 18px 4px 26px'+(c.plus||c.moins?";color:#f2c744":"")+'">'+esc(c.nom)+(c.avec&&c.avec!==c.nom?" ↔ "+esc(c.avec):"")+" : "+
      (!c.b?"absente de la seconde":!c.a?"nouvelle":c.plus||c.moins?c.moins+" retiré(s), "+c.plus+" ajouté(s)":"identique")+'</div>';
  h+='</div>';
  box.innerHTML=h;
  box.querySelector("#cmpFermer").onclick=cmpFermer;
  box.querySelectorAll(".drc-row").forEach(r=>r.onclick=()=>{
    CMP.choisi=+r.dataset.i;
    const e=CMP.liste[CMP.choisi];
    centrerSur(e.x/mdlK(),e.y/mdlK(),Math.max(V.vue.scale,20*mdlK()));
    box.querySelectorAll(".drc-row.on").forEach(q=>q.classList.remove("on"));
    r.classList.add("on");
  });
}
function cmpFermer(){
  CMP=null;cmpAfficher();
  const b=document.getElementById("bCmp");
  if(b)b.classList.remove("on");
  if(V.modele)dessiner();
}
async function cmpOuvrir(fichiers){
  if(!V.modele||!fichiers.length)return;
  attente(true,"Lecture de "+fichiers[0].name+"…","seconde version, à comparer");
  try{
    const m=await apiCharger(fichiers);
    CMP=cmpFaire(m,m.fichier||fichiers[0].name);
    document.getElementById("bCmp").classList.add("on");
    cmpAfficher();dessiner();
    const n=t=>CMP.liste.filter(e=>e.cat===t).length;
    hint("Changés : "+n("Perçages")+" perçage(s), "+n("Composants")+" composant(s), "
      +CMP.couches.filter(c=>c.plus||c.moins).length+" couche(s). Rouge : retiré, vert : ajouté.");
  }catch(e){hint("Comparaison impossible : "+String(e.message||e).split(/\r?\n/)[0]);}
  finally{attente(false);}
}

if(typeof document!=="undefined"){
  const b=document.getElementById("bCmp"), f=document.getElementById("fichierCmp");
  if(b&&f){
    b.onclick=()=>{
      if(CMP){cmpFermer();return;}
      if(!V.modele){hint("Ouvrez d'abord la première version de la carte.");return;}
      f.click();
    };
    f.addEventListener("change",()=>{const L=[...f.files];f.value="";cmpOuvrir(L);});
  }
}
