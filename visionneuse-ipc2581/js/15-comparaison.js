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
  return e.modele.percages.filter(t=>t.d>0).map(t=>({x:t.x*k,y:t.y*k,d:t.d*k,l:t.l>t.d?t.l*k:0,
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
function cmpDecalage(A,B,boA,boB){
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
    const q=B.filter(b=>pres(b.x+dx,b.y+dy,CMP_TOL).length).length;
    if(q>n){n=q;mieux=[dx,dy];}
  }
  // sans perçage commun, rien ne prouve un décalage : les fichiers gardent leur origine
  return {dx:n>0?mieux[0]:0,dy:n>0?mieux[1]:0,communs:Math.max(n,0)};
}

/* --- les perçages : retirés, ajoutés, déplacés, changés --- */
function cmpListeTrous(A,B){
  const out=[], libres=new Set(B), pres=cmpGrille(B), reste=[], f=v=>cmpNb(v);
  const nom=t=>"⌀"+f(t.d)+(t.l?" × "+f(t.l):"")+(t.pth?"":" non métallisé")+(t.portee?" "+t.portee:"");
  const pareil=(a,b)=>Math.abs(a.d-b.d)<=CMP_TOL&&Math.abs(a.l-b.l)<=CMP_TOL&&a.pth===b.pth&&a.portee===b.portee;
  // les identiques d'abord : deux microvias empilés sont au même endroit
  const autres=A.filter(a=>{
    const b=pres(a.x,a.y,CMP_TOL).find(q=>libres.has(q)&&pareil(a,q));
    return !(b&&libres.delete(b));
  });
  for(const a of autres){
    const b=pres(a.x,a.y,CMP_TOL).find(q=>libres.has(q));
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
function cmpListeComps(A,B,kA,T){
  const out=[], b=new Map(B.map(c=>[c.ref,c])), f=v=>cmpNb(v);
  const ligne=(genre,p,msg)=>out.push({cat:"Composants",genre,x:p.x,y:p.y,msg});
  for(const a of A){
    const p={x:a.x*kA,y:a.y*kA}, c=b.get(a.ref);
    if(!c){ligne("moins",p,a.ref+" retiré"+(a.val?" ("+a.val+")":""));continue;}
    b.delete(a.ref);
    const q=T(c.x,c.y), d=Math.hypot(q.x-p.x,q.y-p.y), dit=[];
    if(!!a.m!==!!c.m)dit.push("changé de face");
    if(d>0.01)dit.push("déplacé de "+f(d)+" mm");
    const r=((((c.r||0)-(a.r||0))%360)+540)%360-180;
    if(Math.abs(r)>0.05)dit.push("tourné de "+f(r)+"°");
    if((a.val||"")!==(c.val||""))dit.push("valeur "+(a.val||"—")+" → "+(c.val||"—"));
    if((a.pkg||"")!==(c.pkg||""))dit.push("boîtier "+(a.pkg||"—")+" → "+(c.pkg||"—"));
    if(dit.length)ligne("change",q,a.ref+" "+dit.join(", "));
  }
  for(const c of b.values())ligne("plus",T(c.x,c.y),c.ref+" ajouté"+(c.val?" ("+c.val+")":""));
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
  const noms=A.map(a=>prend(b=>b.nom.toLowerCase()===a.nom.toLowerCase()&&b.cuivre===a.cuivre));
  A.forEach((a,i)=>out.push([a,noms[i]||prend(b=>a.cuivre?b.cuivre&&memeCu&&b.rangCu===a.rangCu
    :!b.cuivre&&a.genre!=="autre"&&b.genre===a.genre&&face(b)===face(a))]));
  for(const b of libres)out.push([null,b]);
  return out;
}
/* Les objets d'une couche en clés comparables : cotes au micron, en mm dans le
   repère de la première carte, un trait et le même tiré à l'envers étant égaux. */
function cmpCles(c,modele,k,dx,dy,autre){
  const r=v=>Math.round(v*1000+1e-4), P=(x,y)=>r(x*k+dx)+","+r(y*k+dy), L=[];
  /* entre un Gerber et un IPC-2581, la même pastille s'écrit autrement (macro, rotation) :
     c'est son encombrement sur la carte qui compte, au centième, l'arrondi loin des cotes usuelles */
  const cadre=q=>{
    const b=padBord(q,modele), X=[], Y=[], c100=v=>Math.round(v*100+0.137);
    for(const p of b.polys)for(let i=0;i+1<p.length;i+=2){X.push(p[i]);Y.push(p[i+1]);}
    const bo=X.length?polyBBox(X.map((x,i)=>({x,y:Y[i]}))):{x1:q.x-b.rayon,x2:q.x+b.rayon,y1:q.y-b.rayon,y2:q.y+b.rayon};
    return "P"+[bo.x1*k+dx,bo.y1*k+dy,bo.x2*k+dx,bo.y2*k+dy].map(c100).join();
  };
  const forme=q=>{const f=modele.formes[q.forme]||modele.formesuser[q.forme];
    return f?JSON.stringify(f,(_,v)=>typeof v==="number"?r(v*k):v):"D"+r((q.d||0)*k);};
  const anneau=o=>{const T=[];for(let i=0;i+1<o.length;i+=2)T.push(P(o[i],o[i+1]));return T.sort().join(" ");};
  for(const q of c.pads)L.push(autre?cadre(q):"P"+P(q.x,q.y)+"|"+Math.round(((q.rot%360)+360)%360*10)+"|"+(q.mir?1:0)+"|"+forme(q));
  for(const t of c.pistes)for(let i=0;i+3<t.p.length;i+=2)
    L.push("L"+[P(t.p[i],t.p[i+1]),P(t.p[i+2],t.p[i+3])].sort().join("|")+"|"+r(t.w*k));
  for(const a of c.arcs)if(a.s&&a.e&&a.m)L.push("A"+[P(a.s[0],a.s[1]),P(a.e[0],a.e[1])].sort().join("|")+"|"+P(a.m[0],a.m[1])+"|"+r(a.w*k));
  for(const g of c.plans)for(const ct of g.g)L.push("Z"+anneau(ct.o)+"/"+(ct.t||[]).map(anneau).sort().join("/"));
  // d'un format à l'autre, un texte est un texte ou des traits : pas comparable
  if(!autre)for(const t of c.textes)L.push("T"+t.t+"|"+P(t.x,t.y)+"|"+r((t.h||0)*k)+"|"+Math.round((t.r||0)*10)+"|"+(t.m?1:0));
  return L;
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
  const P=o=>{const T=[];for(let i=0;i+1<o.length;i+=2)T.push({x:o[i]*k,y:o[i+1]*k});return Math.abs(signedArea(T));};
  return {s:(ct.t||[]).reduce((s,t)=>s-P(t),P(ct.o)),n:(ct.t||[]).length};
}
/* Des millimètres lisibles, quelle que soit l'unité de la carte ouverte */
function cmpNb(v){return String(Math.round(v*1000)/1000).replace(".",",");}

/* Toute la comparaison, sans écran : rend l'état CMP */
function cmpFaire(modele,nom){
  const b=cmpEtat(modele,nom), kA=mdlK(), kB=b.unite==="in"?25.4:b.unite==="µm"?0.001:1;
  const bo=(q,k)=>({x1:q.x1*k,y1:q.y1*k,x2:q.x2*k,y2:q.y2*k}), boA=bo(V.bbox,kA), boB=bo(b.bbox,kB);
  const tA=cmpTrous(V), tB=cmpTrous(b), rec=cmpDecalage(tA,tB,boA,boB), {dx,dy}=rec;
  const T=(x,y)=>({x:x*kB+dx,y:y*kB+dy});
  const liste=cmpListeTrous(tA,tB.map(t=>Object.assign({},t,{x:t.x+dx,y:t.y+dy})));
  /* un fichier qui ne nomme aucun composant (un Gerber, souvent) ne dit pas qu'ils ont été retirés */
  const comps=V.modele.composants.length&&b.modele.composants.length;
  if(comps)liste.push(...cmpListeComps(V.modele.composants,b.modele.composants,kA,T));
  const autre=(V.modele.origine||"")!==(b.modele.origine||"");
  const cA=cmpContour(V.modele.contour,kA), cB=cmpContour(b.modele.contour,kB), f2=v=>String(Math.round(v*100)/100).replace(".",",");
  const contour=!cA&&!cB?"":!cA?"absent de la première":!cB?"absent de la seconde"
    :Math.abs(cA.s-cB.s)>0.02+1e-4*cA.s||cA.n!==cB.n?"surface "+f2(cA.s)+" → "+f2(cB.s)+" mm², découpes "+cA.n+" → "+cB.n:"";
  const paires=cmpPaires(V.couches,b.couches);
  // d'un format à l'autre, le bord est une couche ou ne l'est pas : `contour` en juge
  const couches=paires.filter(([p,q])=>((p&&p.cpt)||(q&&q.cpt))&&!(autre&&(p||q).genre==="contour")).map(([p,q])=>Object.assign({nom:p?p.nom:q.nom,avec:p&&q?q.nom:"",a:!!p,b:!!q},
    cmpCompter(p?cmpCles(p,V.modele,kA,0,0,autre):[],q?cmpCles(q,b.modele,kB,dx,dy,autre):[])));
  const dim=q=>cmpNb(q.x2-q.x1)+" × "+cmpNb(q.y2-q.y1)+" mm";
  return {b,k:kB/kA,dx:dx/kA,dy:dy/kA,paires,couches,liste,contour,comps,choisi:-1,communs:rec.communs,
          nTrous:[tA.length,tB.length],
          taille:Math.abs((boA.x2-boA.x1)-(boB.x2-boB.x1))>0.01||Math.abs((boA.y2-boA.y1)-(boB.y2-boB.y1))>0.01?dim(boA)+" → "+dim(boB):""};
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
