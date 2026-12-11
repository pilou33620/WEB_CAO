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
   mutuelles partielles (Neumann, forme exacte pour deux morceaux parallèles),
   plus celles de l'IMAGE de chaque morceau dans le plan : c'est le plan qui
   referme la boucle, et sa hauteur qui fixe L. Le calcul tourne ici, à chaque
   image, pour répondre pendant qu'on déplace la capa ; « Vérifier au serveur »
   envoie les mêmes morceaux à /api/boucles — le moteur de référence —, puis
   relance l'analyse de carte pour le verdict « decouplage » (résonance, λ/40).

   LA COPIE JS EST TENUE AU CHIFFRE PRÈS : la piste de référence vaut
   3,3667 nH dans `boucles::essais` (Rust) et dans harness.js. Toucher l'une
   sans l'autre fait tomber un des deux essais.
   ========================================================================== */
const BCL={vias:true, pistes:true, anim:true, serveurL:null, diag:null,
           serveur:null, serveurVer:-1, cle:"", res:null, raf:0, t:-1, tDessin:0};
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
const BCL_MU0_4PI=1e-7, BCL_EP_CU=0.035;
const BCL_GL_X=[-0.9324695142031519,-0.6612093864662645,-0.2386191860831969,0.2386191860831969,0.6612093864662645,0.9324695142031519];
const BCL_GL_W=[0.17132449237917027,0.3607615730481387,0.46791393457269104,0.46791393457269104,0.3607615730481387,0.17132449237917027];

/* ligne_mom::mutuelle_partielle : deux filaments parallèles [z1,z2] et
   [z3,z4] sur des axes distants de d (m). Le signe suit le sens. */
function bclGrover(u,d){ return u*Math.asinh(u/d)-Math.sqrt(u*u+d*d); }
function bclMutPar(z1,z2,z3,z4,d){
  return BCL_MU0_4PI*(bclGrover(z4-z1,d)+bclGrover(z3-z2,d)-bclGrover(z4-z2,d)-bclGrover(z3-z1,d));
}
/* bobines::_neumann pour un segment contre un segment : Gauss-Legendre à 6 points. */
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
function bclImage(m){ return {p:[m.p[0],m.p[1],-m.p[2]], q:[m.q[0],m.q[1],-m.q[2]], r:m.r, w:-m.w}; }
function bclMutuelle(a,b){
  const ua=a.q.map((v,k)=>v-a.p[k]), ub=b.q.map((v,k)=>v-b.p[k]);
  const la=Math.hypot(...ua), lb=Math.hypot(...ub);
  if(la<1e-12||lb<1e-12)return 0;
  const e=ua.map(v=>v/la), f=ub.map(v=>v/lb);
  const cr=Math.hypot(e[1]*f[2]-e[2]*f[1],e[2]*f[0]-e[0]*f[2],e[0]*f[1]-e[1]*f[0]);
  if(cr<1e-9){
    const v=b.p.map((x,k)=>x-a.p[k]), z3=v[0]*e[0]+v[1]*e[1]+v[2]*e[2];
    const z4=(b.q[0]-a.p[0])*e[0]+(b.q[1]-a.p[1])*e[1]+(b.q[2]-a.p[2])*e[2];
    const d=Math.max(Math.hypot(v[0]-z3*e[0],v[1]-z3*e[1],v[2]-z3*e[2]),a.r,b.r);
    return a.w*b.w*bclMutPar(0,la,z3,z4,d);
  }
  return bclNeumann(a,b);
}
/* Les morceaux en mm, {a:[x,y,z], b:[x,y,z], largeur | rayon} — le format
   de /api/boucles. Rend L (H) et ses trois parts. */
function bclLBoucle(morceaux, plan){
  const ms=morceaux.map(m=>({p:m.a.map(v=>v*1e-3), q:m.b.map(v=>v*1e-3), w:1,
    r:Math.max(m.rayon>0?m.rayon:0.2235*((m.largeur>0?m.largeur:0.25)+BCL_EP_CU),1e-3)*1e-3}));
  let propre=0, mutu=0, pl=0;
  for(let i=0;i<ms.length;i++){
    const a=ms[i], l=Math.hypot(a.q[0]-a.p[0],a.q[1]-a.p[1],a.q[2]-a.p[2]);
    if(l>1e-12)propre+=bclMutPar(0,l,0,l,a.r);
    for(let j=0;j<ms.length;j++){
      if(j!==i)mutu+=bclMutuelle(a,ms[j]);
      if(plan)pl+=bclMutuelle(a,bclImage(ms[j]));
    }
  }
  return {L:propre+mutu+pl, propre, mutu, plan:pl};
}
/* Une chaîne de points à hauteur z, en morceaux. */
function bclChaine(pts,z,largeur){
  const out=[];
  for(let i=1;i<pts.length;i++)
    if(Math.hypot(pts[i].x-pts[i-1].x,pts[i].y-pts[i-1].y)>1e-6)
      out.push({a:[pts[i-1].x,pts[i-1].y,z], b:[pts[i].x,pts[i].y,z], largeur});
  return out;
}
/* Le via de masse qui sert une pastille : le plus proche à 2 mm au plus ; sinon
   le premier qu'on atteint EN SUIVANT LES PISTES du net depuis la pastille (le
   chemin entre alors dans la boucle) ; sinon un via supposé dans la pastille —
   une pastille de masse sans via ne touche pas le plan, et le tableau le dit.
   shortcut: une pastille posée dans un remplissage de masse de sa couche n'est
   pas suivie à travers le cuivre, seulement par les pistes. */
function bclViaPres(net,x,y,pad){
  let best=null, bd=2;
  const rv=v=>(v.drill||v.d*0.5)/2;
  for(const v of S.vias)if(v.net===net){const d=Math.hypot(v.x-x,v.y-y);if(d<bd){bd=d;best=v;}}
  if(best)return {x:best.x,y:best.y,r:rv(best),suppose:false,chemin:[]};
  const vias=S.vias.filter(v=>v.net===net);
  const ch=pad&&vias.length?bclChemin(net,pad,vias.map(v=>({x:v.x,y:v.y,w:v.d,h:v.d,rot:0,shape:"circ"}))):null;
  if(ch){
    const fin=ch[ch.length-1];
    const v=vias.reduce((m,q)=>Math.hypot(q.x-fin.x,q.y-fin.y)<Math.hypot(m.x-fin.x,m.y-fin.y)?q:m);
    return {x:v.x,y:v.y,r:rv(v),suppose:false,chemin:ch};
  }
  return {x,y,r:0.15,suppose:true,chemin:[]};
}
function bclAire(pts){
  let s=0;
  for(let i=0;i<pts.length;i++){const p=pts[i],q=pts[(i+1)%pts.length];s+=p.x*q.y-q.x*p.y;}
  return Math.abs(s)/2;
}
function bclCentre(pts){
  let x=0,y=0;for(const p of pts){x+=p.x;y+=p.y;}
  return {x:x/pts.length, y:y/pts.length};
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
   sont rares. null si le net ne relie pas les deux pastilles par des pistes.
   shortcut: un arc compte pour sa corde dans le dessin et l'aire. */
function bclChemin(net, pa, pb){ /* pb : une pastille, ou une liste (la première atteinte) */
  const pistes=S.tracks.filter(t=>t.net===net);
  if(!pistes.length)return null;
  const cle=(x,y)=>Math.round(x*1000)+","+Math.round(y*1000);
  const adj=new Map(), pos=new Map();
  const lien=(a,b,d)=>{(adj.get(a)||adj.set(a,[]).get(a)).push([b,d]);};
  for(const t of pistes){
    const a=cle(t.x1,t.y1), b=cle(t.x2,t.y2), d=trkLen(t);
    pos.set(a,{x:t.x1,y:t.y1}); pos.set(b,{x:t.x2,y:t.y2});
    lien(a,b,d); lien(b,a,d);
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
      for(let k=u;k!=null;k=prec.get(k))out.unshift(pos.get(k));
      return out;
    }
    faits.add(u);
    for(const [v,d] of adj.get(u)||[])
      if(du+d<(dd.has(v)?dd.get(v):Infinity)){dd.set(v,du+d);prec.set(v,u);}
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
    const aller=bclChemin(c.p.net,bp,c.p), retour=bclChemin(c.g.net,c.g,bg);
    const pts=[{x:bp.x,y:bp.y}].concat(aller||[],[{x:c.p.x,y:c.p.y},{x:c.g.x,y:c.g.y}],
                                        retour||[],[{x:bg.x,y:bg.y}]);
    const w=S.tracks.find(t=>t.net===c.p.net)?.w||0.25;
    const g=dpStripGeom(c.fp.side?S.cu-1:0), z=g.h+g.t/2;
    /* broche VCC → piste → capa (son corps) → masse → broche GND → le CI referme */
    const tete=[{x:bp.x,y:bp.y}].concat(aller||[],[{x:c.p.x,y:c.p.y},{x:c.g.x,y:c.g.y}]);
    const vc=bclViaPres(c.g.net,c.g.x,c.g.y,c.g), vi=bclViaPres(c.g.net,bg.x,bg.y,bg);
    /* le plan ne ramène le courant que là où son cuivre passe : hors de ses
       zones dessinées, le retour se fait par la masse en ligne droite */
    const sous=g.ref>0&&bclSurPlan(c.fp.side?S.cu-1:0,
      pts.concat(vc.chemin,vi.chemin,[{x:vc.x,y:vc.y},{x:vi.x,y:vi.y}]));
    const avecPlan=g.ref>0&&sous;
    let morceaux, supposes=0;
    if(avecPlan){
      supposes=vc.suppose+vi.suppose;
      morceaux=bclChaine(tete.concat(vc.chemin,[{x:vc.x,y:vc.y}]),z,w)
        .concat([{a:[vc.x,vc.y,z],b:[vc.x,vc.y,0],rayon:vc.r},{a:[vi.x,vi.y,0],b:[vi.x,vi.y,z],rayon:vi.r}],
                bclChaine([{x:vi.x,y:vi.y}].concat(vi.chemin.slice().reverse(),[{x:bg.x,y:bg.y},{x:bp.x,y:bp.y}]),z,w));
    }else morceaux=bclChaine(tete.concat(retour||[],[{x:bg.x,y:bg.y},{x:bp.x,y:bp.y}]),z,w);
    let Lgeo=bclLBoucle(morceaux,avecPlan).L, parPiste=false;
    /* UNE PISTE DE MASSE DIRECTE sur la couche du condensateur : le courant prend
       aussi ce chemin, au ras de l'aller, plutôt que de descendre au plan (sur
       une 2 couches, 1,5 mm plus bas). On garde le meilleur des deux — borne
       haute : les deux chemins en parallèle font encore un peu moins. */
    if(avecPlan&&retour){
      const top=bclChaine(tete.concat(retour,[{x:bg.x,y:bg.y},{x:bp.x,y:bp.y}]),z,w), Lt=bclLBoucle(top,true).L;
      if(Lt<Lgeo){morceaux=top;Lgeo=Lt;parPiste=true;supposes=0;}
    }
    const aire=bclAire(pts);
    /* L'ESL PROPRE DU BOÎTIER : celle de la LIB (modèle .sub, datasheet) quand
       la pièce y est, sinon la valeur typique de son boîtier */
    const par=typeof pcbParasitesComposant==="function"?pcbParasitesComposant(c.fp):null;
    const esl=par&&par.esl>0?par.esl:0, eslLib=bclEslLib(c.fp,par), L=Lgeo+esl;
    const C=typeof vbValeur==="function"?vbValeur(c.fp.value):null;
    const plan=n=>S.zones.some(z=>z.net===n);
    out.push({type:"dec", cle:c.fp.ref+">"+ci.ref, cap:c.fp.ref, ci:ci.ref, net:c.p.net,
              broche:bp, pts, aire, L, Lgeo, esl, eslLib, w, morceaux, plan:avecPlan, parPiste, horsPlan:g.ref>0&&!sous, z, supposes,
              f0:C>0&&L>0?1/(2*Math.PI*Math.sqrt(L*C)):null,
              aller:aller?"routé":(plan(c.p.net)?"plan":"non routé"),
              retour:retour?"routé":(plan(c.g.net)?"plan":"non routé")});
  }
  return out.sort((a,b)=>b.L-a.L);
}

/* L'ESL vient-elle de la LIB (ou de la pièce) plutôt que du boîtier ? */
function bclEslLib(fp,par){
  return !!par&&(par.provenance==="spice"||fp.esl!=null||fp.esl_nH!=null);
}
/* Les points sont-ils au-dessus du cuivre du plan voisin de la couche ? Un plan
   sans zone dessinée sur sa couche compte pour plein (rôle « plan »). */
function bclSurPlan(couche,pts){
  let k=null;
  for(let d=1;d<S.cu&&k==null;d++)for(const j of [couche-d,couche+d])if(j>=0&&j<S.cu&&dpIsPlane(j)){k=j;break;}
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
function bclPistes(){
  const refs=simRefSet(), parNet=new Map();
  for(const t of S.sel.tracks){
    if(refs.has(t.net)||!(trkLen(t)>0))continue;
    const n=t.net||"";
    (parNet.get(n)||parNet.set(n,[]).get(n)).push(t);
  }
  const cle=(x,y)=>Math.round(x*1000)+","+Math.round(y*1000), out=[];
  for(const [net,ts] of parNet){
    const adj=new Map();
    for(const t of ts)for(const k of [cle(t.x1,t.y1),cle(t.x2,t.y2)])(adj.get(k)||adj.set(k,[]).get(k)).push(t);
    const faits=new Set(), troncons=[];
    const departs=[...adj.keys()].filter(k=>adj.get(k).length===1).concat([...adj.keys()]);
    for(const k0 of departs){
      const file=[k0];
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
          troncons.push({t,a,b,len,parts});
          file.push(cle(b.x,b.y));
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
    /* L DE LA LIAISON : les tronçons à leur hauteur au-dessus du plan, fermés
       aux deux bouts par une descente au plan. Seulement si le plan est sous
       toute la piste : sinon la boucle n'est plus fermée par lui. */
    let L=0, morceaux=[];
    if(troncons.length&&!(sans>0.05)){
      morceaux=troncons.map(x=>({a:[x.a.x,x.a.y,hMoy],b:[x.b.x,x.b.y,hMoy],largeur:x.t.w}));
      const deb=troncons[0].a, fin=troncons[troncons.length-1].b;
      morceaux.unshift({a:[deb.x,deb.y,0],b:[deb.x,deb.y,hMoy],rayon:0.15});
      morceaux.push({a:[fin.x,fin.y,hMoy],b:[fin.x,fin.y,0],rayon:0.15});
      L=bclLBoucle(morceaux,true).L;
    }
    const plusLong=troncons.reduce((m,x)=>x.len>m.len?x:m,troncons[0]);
    out.push({type:"piste", cle:"piste:"+net, net, troncons, len:long, h:hMoy, sans, sous,
              ref:[...couches].sort((p,q)=>q[1]-p[1]).map(c=>c[0])[0]||"",
              plan:sous>0&&!(sans>0.05), morceaux, L,
              milieu:{x:(plusLong.a.x+plusLong.b.x)/2,y:(plusLong.a.y+plusLong.b.y)/2}});
  }
  return out;
}

/* Le calcul, une fois par état de la carte et de la sélection : paint() passe
   ici à chaque image de l'animation. */
function bclCalcul(){
  const m=bclMode();
  const cle=[S.ver,S.sel.tracks.size,S.sel.vias.size,m,BCL.pistes,(typeof simRefSet==="function"?[...simRefSet()].join(","):"")].join("|");
  if(BCL.cle===cle&&BCL.res)return BCL.res;
  BCL.cle=cle;
  BCL.res={dec:m==="dec"?padsFiges(bclDecouplages):[], pistes:m==="retour"&&BCL.pistes?bclPistes():[]};
  bclTableEcrire();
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

function bclTrace(c,dpr){
  if(!bclActif())return;
  const r=bclCalcul(), t=bclTemps(), p1=px(1);
  const verdicts=bclVerdicts(), poses=[];
  for(const b of r.dec){
    const sv=verdicts[b.cle], niv=sv?(sv.sev==="ok"?0:sv.sev==="critique"?2:1):bclNiveau(b.Lgeo,BCL_SEUILS_DEC);
    const coul=BCL_COUL[niv];
    c.save();
    c.beginPath(); b.pts.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y)); c.closePath();
    c.fillStyle=coul; c.globalAlpha=0.22; c.fill();
    c.restore();
    bclFlux(c,b.pts,coul,Math.max(b.w,p1*2),t,true);
    const ctr=bclCentre(b.pts);
    if(niv>0)bclOndes(c,ctr,Math.max(Math.sqrt(b.aire/Math.PI),p1*12),coul,t);
    bclEtiquette(c,dpr,ctr.x,ctr.y,
      [b.cap+" → "+b.ci+" ("+b.net+")",
       "A "+bclNb(b.aire,1)+" mm²  L≈"+bclNb(b.L*1e9,2)+" nH (dont ESL "+bclNb(b.esl*1e9,2)+")"+(b.f0?"  f₀ "+bclHz(b.f0):"")]
      .concat(sv?["serveur : "+(sv.sev==="ok"?"OK":sv.sev)]:[]),coul,poses);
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
    const coul=b.sans>0.05?"#e8564a":"#38bdf8";
    bclEtiquette(c,dpr,b.milieu.x,b.milieu.y,[(b.net||"(sans net)")+" · "+bclNb(b.len,1)+" mm"].concat(
      b.sous>0?["retour sur "+b.ref+", h "+bclNb(b.h,2)+" mm : 80 % dans ±"+bclNb(BCL_ETALEMENT*b.h,2)+" mm"]:[],
      b.plan?["L boucle ≈ "+bclNb(b.L*1e9,2)+" nH"]:[],
      b.sans>0.05?[(b.sous>0?bclNb(b.sans,1)+" mm sans plan dessous":"aucun plan dessous")+" : le retour contourne, la boucle s'ouvre"]:[],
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
      if(bclNiveau(g.L)>0||!g.retenus.length)bclOndes(c,{x:g.via.x,y:g.via.y},Math.max((g.via.d||0.6)*2,p1*14),coul,t);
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
  const cb=(k,txt,titre)=>'<label class="simSuivre" title="'+titre+'"><input type="checkbox" data-bcl="'+k+'"'+
    (BCL[k]?" checked":"")+"> "+txt+"</label>";
  /* l'onglet découplage écrit sa rangée lui-même (commun) : on la branche */
  if(mode!=="dec")el.innerHTML='<div class="pnl-bar"><span class="pnl-lbl">Retour sur la carte</span>'+
       cb("pistes","pistes","Le net sélectionné et son courant de retour dans le plan, juste dessous")+
       cb("vias","vias","Les vias de signal sélectionnés et leurs vias de retour")+
       cb("anim","animer","Faire circuler le courant")+
     '</div>';
  for(const i of el.querySelectorAll("input[data-bcl]")){
    i.checked=!!BCL[i.dataset.bcl];
    i.onchange=function(){BCL[this.dataset.bcl]=this.checked;BCL.cle="";draw();};
  }
  const go=el.querySelector("#simDecGo");
  if(go)go.onclick=bclServeur;
  BCL.cle=""; bclCalcul();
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
        (b.f0?bclHz(b.f0):"—")+"</td><td>"+b.aller+" / "+(b.parPiste?"piste de masse":b.plan?"plan"+(b.supposes?" (via supposé)":""):(b.horsPlan?"hors plan, ":"")+b.retour)+"</td><td>"+
        (sv?esc(sv.sev==="ok"?"OK":sv.sev):"—")+"</td></tr>";
    }).join("")+"</table>"+
    '<p class="simNote">· L : selfs et mutuelles partielles des morceaux de la boucle (pistes, corps de la capa, '+
    "vias) et leur image dans le plan de référence — le moteur de rust/rf_reseau, calculé ici en direct —, plus "+
    "l’ESL propre du condensateur : « LIB » quand elle vient de sa fiche (modèle .sub, datasheet), « typ. » sinon. "+
    "La couleur juge la géométrie seule (2 / 5 nH), ce que le placement règle. "+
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
