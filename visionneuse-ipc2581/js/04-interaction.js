"use strict";
/* =============================================================================
   visionneuse IPC-2581 — 04-interaction.js
   Déplacer, zoomer, désigner. Une visionneuse ne modifie rien : le bouton
   gauche sert donc à ce qu'on en attend ici, faire glisser la carte, et le
   clic sans déplacement désigne ce qu'il y a dessous.

   Maj tenue élargit ce que ce clic met en évidence, sans changer ce qu'il
   désigne : le clic seul reste sur la couche visée, Maj+clic suit le net d'un
   bout à l'autre de la carte (voir porteeDe, plus bas).

   Le doigt est traité comme la souris (pointer events), et deux doigts pincent
   pour zoomer : ce dépôt se consulte aussi depuis une tablette, c'est même la
   raison d'être de web_cao.
   ============================================================================= */

/* Tolérance de désignation : trois pixels, quel que soit le zoom. En dessous,
   on ne désigne plus une piste, on tire au sort parmi ses voisines. */
const PICK_PX=3;

const POINTEURS=new Map();     // pointerId -> {x,y} en pixels page
let CLIC_PREC=null;              // {t,x,y} du dernier clic : pointerup.detail vaut toujours 0
let GLISSE=null;               // {x,y,ox,oy,bouge} pendant un déplacement
let PINCE=null;                // {d, cx, cy} pendant un pincement

function pos(e){
  const r=cv.getBoundingClientRect();
  return {x:e.clientX-r.left, y:e.clientY-r.top};
}

/* ==========================================================================
   Mesurer
   --------------------------------------------------------------------------
   M arme la règle : un clic pose le départ, le curseur tire le trait, un
   second clic le fige, un troisième recommence. Glisser déplace toujours la
   carte. Un point s'accroche au plus proche du curseur : le centre d'une
   pastille ou d'un perçage (l'entraxe de deux vias), ou le bord de ce qui est
   affiché — piste, pastille, perçage, plan, contour de carte. Le second point
   préfère, sur ce bord, le pied de la perpendiculaire tirée du premier : c'est
   l'isolement, le plus court chemin. Échap ou M range la règle.
   ========================================================================== */
let MESURE=null;               // null, ou {a,b,fixe} en coordonnées monde
const ACCROCHE_PX=8;           // portée de l'accroche aux bords, en pixels

function mesurer(on){
  MESURE=(on===undefined?!MESURE:on)?{a:null,b:null,fixe:false}:null;
  const b=document.getElementById("bMesure");
  if(b)b.classList.toggle("on",!!MESURE);
  hint(MESURE?"Mesure : cliquer le point de départ":"");
  dessiner();
}
function mesurePoint(w,a){
  const s=designer(w.x,w.y), e=bordProche(w,ACCROCHE_PX/V.vue.scale,a);
  if(s&&(s.type==="pad"||s.type==="percage")&&(!e||Math.hypot(s.x-w.x,s.y-w.y)<=e.d))
    return {x:s.x,y:s.y,quoi:"centre"};
  return e?{x:e.x,y:e.y,quoi:e.perp?"⟂ bord":"bord"}:{x:w.x,y:w.y,quoi:""};
}
/* Le bord d'une pastille posée, en polygones plats au repère de la carte ; ou un
   rayon, si elle est ronde (ou de forme inconnue, donc dessinée ronde). */
function padBord(q,modele){
  const M=modele||V.modele, f=M.formes[q.forme], u=M.formesuser[q.forme];
  if((!f&&!(u&&u.plans&&u.plans.length))||(f&&f.t==="CIRCLE"))return {rayon:(f&&f.d||q.d||0)/2,polys:[]};
  let L=[];
  if(!f)for(const g of u.plans)L.push(g.o,...(g.t||[]));
  else if(f.t==="POLYGON")L=[f.p||[]];
  else{
    // rectangle, aux coins arrondis (`mdlForme` rend le chanfrein de même)
    const w=(f.w||0)/2, h=(f.h||0)/2, r=Math.min(w,h,f.t==="OVAL"?Infinity:f.t==="RECTROUND"?f.r||0:f.t==="RECTCHAM"?f.ch||0:0), P=[];
    [[1,1],[-1,1],[-1,-1],[1,-1]].forEach(function(s,i){
      for(let k=0;k<=(r>0?8:0);k++){
        const a=(i+k/8)*Math.PI/2;
        P.push(s[0]*(w-r)+(r>0?r*Math.cos(a):0),s[1]*(h-r)+(r>0?r*Math.sin(a):0));
      }
    });
    L=[P];
  }
  return {rayon:0,polys:L.map(function(p){
    const o=[];
    for(let i=0;i+1<p.length;i+=2){const m=mdlPlacer(p[i],p[i+1],q.x,q.y,q.rot,q.mir);o.push(m.x,m.y);}
    return o;
  })};
}
/* Le point de bord affiché le plus proche de w, à moins de `tol` : {x,y,d,perp}.
   `a` : le départ de la mesure, pour le pied de la perpendiculaire.
   shortcut: chaque objet compte pour lui-même, le bout d'une piste caché sous sa
   pastille accroche aussi ; à fondre par net si cela gêne. */
function bordProche(w,tol,a){
  let m=null;
  const voir=function(x,y,suite){
    const d=Math.hypot(x-w.x,y-w.y);
    if(d<=tol&&(!m||d<m.d))m={x:x,y:y,d:d,suite:suite};
  };
  const pied=function(p,x1,y1,x2,y2){       // projeté sur la droite, t de 0 à 1 sur le segment
    const dx=x2-x1, dy=y2-y1, l2=dx*dx+dy*dy;
    return l2>0?((p.x-x1)*dx+(p.y-y1)*dy)/l2:0;
  };
  const seg=function(x1,y1,x2,y2){
    const t=Math.max(0,Math.min(1,pied(w,x1,y1,x2,y2)));
    voir(x1+t*(x2-x1),y1+t*(y2-y1),function(){
      const s=pied(a,x1,y1,x2,y2);
      return s>=0&&s<=1?[[x1+s*(x2-x1),y1+s*(y2-y1)]]:[];
    });
  };
  /* `ok` : la part du cercle qui existe (un bout de piste, un arc) */
  const cercle=function(cx,cy,r,ok){
    const l=Math.hypot(w.x-cx,w.y-cy);
    if(!(l>0)||!(r>0)||Math.abs(l-r)>tol)return;
    const x=cx+(w.x-cx)*r/l, y=cy+(w.y-cy)*r/l;
    if(ok&&!ok(x,y))return;
    voir(x,y,function(){
      const q=Math.hypot(a.x-cx,a.y-cy);
      return q>0?[1,-1].map(k=>[cx+k*(a.x-cx)*r/q,cy+k*(a.y-cy)*r/q]).filter(p=>!ok||ok(p[0],p[1])):[];
    });
  };
  const poly=function(p){
    for(let i=0,j=p.length-2;i+1<p.length;j=i,i+=2)seg(p[j],p[j+1],p[i],p[i+1]);
  };
  /* un trait épais : ses deux flancs, et un demi-cercle à chaque bout libre */
  const trait=function(x1,y1,x2,y2,r,debut,fin){
    const l=Math.hypot(x2-x1,y2-y1);
    if(!(l>0))return;
    const ux=(x2-x1)/l, uy=(y2-y1)/l;
    for(const k of [r,-r])seg(x1-uy*k,y1+ux*k,x2-uy*k,y2+ux*k);
    if(debut)cercle(x1,y1,r,(x,y)=>(x-x1)*ux+(y-y1)*uy<=0);
    if(fin)cercle(x2,y2,r,(x,y)=>(x-x2)*ux+(y-y2)*uy>=0);
  };
  const loin=b=>w.x<b.x1-tol||w.x>b.x2+tol||w.y<b.y1-tol||w.y>b.y2+tol;

  /* le bord calculé passe au milieu du trait qui le dessine : les flancs du trait n'en sont pas un */
  const ct=V.aff.contour&&V.modele.contour;
  for(const c of V.couches){
    if(!c.visible||(ct&&c.genre==="contour"))continue;
    if(V.aff.pistes)for(const t of c.pistes){
      if(loin(boitePiste(t)))continue;
      for(let i=0,p=t.p;i+3<p.length;i+=2)trait(p[i],p[i+1],p[i+2],p[i+3],(t.w||0)/2,i===0,i+5>p.length);
    }
    if(V.aff.pistes)for(const t of c.arcs){
      if(!t.s||!t.e||!t.m)continue;
      const g=mdlArc(t), deux=2*Math.PI, ouvert=mdlArcAngle(g);
      const ok=(x,y)=>{const th=Math.atan2(y-g.cy,x-g.cx);return ((((g.h?g.d-th:th-g.d)%deux)+deux)%deux)<=ouvert;};
      cercle(g.cx,g.cy,g.r+(t.w||0)/2,ok); cercle(g.cx,g.cy,g.r-(t.w||0)/2,ok);
    }
    if(V.aff.pads)for(const q of c.pads){
      const r=(q.d||0)+tol;
      if(Math.abs(q.x-w.x)>r||Math.abs(q.y-w.y)>r)continue;
      const b=padBord(q);
      if(b.rayon)cercle(q.x,q.y,b.rayon);
      b.polys.forEach(poly);
    }
    if(V.aff.plans)for(const g of c.plans)
      if(!loin(mdlBoitePlan(g)))for(const ct of g.g){poly(ct.o);(ct.t||[]).forEach(poly);}
  }
  if(V.aff.trous)for(const t of V.modele.percages){
    const r=(t.d||0)/2, L=t.l>t.d?(t.l-t.d)/2:0;
    if(Math.abs(t.x-w.x)>r+L+tol||Math.abs(t.y-w.y)>r+L+tol)continue;
    if(!L){cercle(t.x,t.y,r);continue;}
    const b=(t.r||0)*Math.PI/180, dx=L*Math.cos(b), dy=L*Math.sin(b);
    trait(t.x-dx,t.y-dy,t.x+dx,t.y+dy,r,true,true);
  }
  if(ct&&ct.o){poly(ct.o);(ct.t||[]).forEach(poly);}
  if(m&&a){
    const p=m.suite().find(q=>Math.hypot(q[0]-w.x,q[1]-w.y)<=tol&&Math.hypot(q[0]-a.x,q[1]-a.y)>1e-9);
    if(p)return {x:p[0],y:p[1],d:m.d,perp:true};
  }
  return m;
}
function mesureTexte(){
  const a=MESURE.a, b=MESURE.b, dx=b.x-a.x, dy=b.y-a.y;
  const q=(a.quoi||b.quoi)&&a!==b?"  "+(a.quoi||"libre")+" → "+(b.quoi||"libre"):"";
  return mdlMes(Math.hypot(dx,dy))+"  (ΔX "+mdlNb(dx)+"  ΔY "+mdlNb(dy)+")"+q;
}
function peindreMesure(c,dpr){
  if(!MESURE||!MESURE.a||!MESURE.b)return;
  const a=w2s(MESURE.a.x,MESURE.a.y), b=w2s(MESURE.b.x,MESURE.b.y);
  c.setTransform(dpr,0,0,dpr,0,0);
  c.strokeStyle=c.fillStyle="#38bdf8"; c.lineWidth=1.5;
  c.setLineDash([6,4]);
  c.beginPath(); c.moveTo(a.x,a.y); c.lineTo(b.x,b.y); c.stroke();
  c.setLineDash([]);
  for(const p of [a,b]){c.beginPath();c.arc(p.x,p.y,3,0,2*Math.PI);c.fill();}
  const t=mesureTexte();
  c.font="12px "+MONO; c.textAlign="left"; c.textBaseline="bottom";
  const lx=(a.x+b.x)/2+8, ly=(a.y+b.y)/2-6, lw=c.measureText(t).width;
  c.fillStyle="rgba(0,0,0,0.75)"; c.fillRect(lx-4,ly-16,lw+8,20);
  c.fillStyle="#38bdf8"; c.fillText(t,lx,ly);
}

/* ==========================================================================
   Désignation
   ========================================================================== */
/* Boîte d'une piste, calculée une fois et gardée sur l'objet : sans elle,
   chaque survol repasserait sur tous les segments de la carte. */
function boitePiste(t){
  if(t._b)return t._b;
  const p=t.p;
  let x1=p[0],y1=p[1],x2=p[0],y2=p[1];
  for(let i=2;i+1<p.length;i+=2){
    if(p[i]<x1)x1=p[i]; else if(p[i]>x2)x2=p[i];
    if(p[i+1]<y1)y1=p[i+1]; else if(p[i+1]>y2)y2=p[i+1];
  }
  const m=(t.w||0)/2;
  t._b={x1:x1-m,y1:y1-m,x2:x2+m,y2:y2+m};
  return t._b;
}
function distSegment(px,py,x1,y1,x2,y2){
  const dx=x2-x1, dy=y2-y1, l2=dx*dx+dy*dy;
  if(l2<=0)return Math.hypot(px-x1,py-y1);
  let t=((px-x1)*dx+(py-y1)*dy)/l2;
  t=t<0?0:(t>1?1:t);
  return Math.hypot(px-(x1+t*dx),py-(y1+t*dy));
}

/* L'ordre dans lequel on interroge les couches : le cuivre d'abord, et dans
   la pile, celui qu'on regarde en premier. Masque, pâte et cuivre se
   superposent partout — une pastille existe sur les trois — et le fichier les
   énumère dans son ordre à lui, qui met souvent le masque en tête. Désigner
   le masque plutôt que la piste qu'il couvre, ce serait annoncer une couche
   que personne ne cherchait, et restreindre la mise en évidence à celle-là. */
function couchesDesignation(){
  const cu=V.couches.filter(c=>c.cuivre).sort((a,b)=>a.seq-b.seq);
  if(V.vue.flip)cu.reverse();               // vue de dessous : le dessous d'abord
  return cu.concat(V.couches.filter(c=>!c.cuivre));
}

/* Ce que désigne un point du monde. L'ordre est celui de la précision : une
   pastille et une piste sont des objets, la boîte d'un composant n'est qu'un
   cadre — elle passe donc en dernier, sinon elle avalerait tout ce qu'elle
   contient. */
function designer(wx,wy){
  if(!V.modele)return null;                 // aucune carte ouverte : rien à désigner
  const tol=PICK_PX/V.vue.scale;
  const ordre=couchesDesignation();

  if(V.aff.pads){
    for(const couche of ordre){
      if(!couche.visible)continue;
      for(const q of couche.pads){
        const r=(q.d||0)/2+tol;
        if(Math.abs(q.x-wx)>r||Math.abs(q.y-wy)>r)continue;
        if(Math.hypot(q.x-wx,q.y-wy)>r)continue;
        /* Le trou sous la pastille, s'il y en a un : c'est ce qui fait d'elle
           un via ou une broche traversante plutôt qu'un simple appui de CMS,
           et ce qui décide de ce que le clic met en évidence. */
        return {type:"pad",x:q.x,y:q.y,r:Math.max((q.d||0)/2,tol),d:q.d||0,
                net:(q.pad.n==null?-1:q.pad.n),couche:q.c,
                pin:q.pad.pin||"",ps:q.pad.ps||"",
                trou:mdlTrouEn(q.x,q.y),
                comp:q.hote?q.hote.ref:""};
      }
    }
  }
  if(V.aff.trous){
    for(const t of V.modele.percages){
      const r=(t.d||0)/2+tol;
      if(Math.abs(t.x-wx)>r||Math.abs(t.y-wy)>r)continue;
      if(Math.hypot(t.x-wx,t.y-wy)>r)continue;
      return {type:"percage",x:t.x,y:t.y,r:Math.max((t.d||0)/2,tol),
              net:(t.n==null?-1:t.n),trou:t};
    }
  }
  if(V.aff.pistes){
    for(const couche of ordre){
      if(!couche.visible)continue;
      for(const t of couche.pistes){
        const b=boitePiste(t);
        if(wx<b.x1-tol||wx>b.x2+tol||wy<b.y1-tol||wy>b.y2+tol)continue;
        const seuil=(t.w||0)/2+tol, p=t.p;
        for(let i=0;i+3<p.length;i+=2){
          if(distSegment(wx,wy,p[i],p[i+1],p[i+2],p[i+3])<=seuil)
            return {type:"piste",x:wx,y:wy,r:seuil,net:t.n,couche:couche.i,
                    piste:t};
        }
      }
      /* Les arcs, sous le même type : `mdlChainePistesMemeCouche` et la
         simulation (`simZPistesDe`) savent déjà qu'un maillon peut être un
         arc ({s,e,m,h}) plutôt qu'une polyligne. */
      for(const a of couche.arcs){
        if(!a.s||!a.e||!a.m)continue;
        const g=mdlArc(a), seuil=(a.w||0)/2+tol;
        if(Math.abs(Math.hypot(wx-g.cx,wy-g.cy)-g.r)>seuil)continue;
        // portée angulaire : `h` vrai, l'angle décroît du début à la fin (Path2D.arc)
        const th=Math.atan2(wy-g.cy,wx-g.cx), deux=2*Math.PI;
        const ecart=(((g.h?g.d-th:th-g.d)%deux)+deux)%deux;
        const bout=Math.min(Math.hypot(wx-a.s[0],wy-a.s[1]),Math.hypot(wx-a.e[0],wy-a.e[1]));
        if(ecart<=mdlArcAngle(g)||bout<=seuil)
          return {type:"piste",x:wx,y:wy,r:seuil,net:a.n,couche:couche.i,
                  piste:a};
      }
    }
  }
  /* Les plans : du cuivre comme le reste, mais une surface. Ils passent après
     tout ce qu'ils portent — un plan de masse couvre la carte, et le tester
     d'abord reviendrait à ne plus jamais désigner un via au milieu d'une
     masse.

     Du cuivre, et rien d'autre : les couches de documentation portent elles
     aussi des surfaces — contour de carte, zones d'assemblage — qui couvrent
     de grandes étendues sans rien apprendre de la carte. Les désigner, ce
     serait rendre le vide cliquable et cacher les boîtiers qui sont dessous. */
  if(V.aff.plans){
    for(const couche of ordre){
      if(!couche.cuivre||!couche.visible||!couche.plans.length)continue;
      for(const g of couche.plans){
        if(!mdlPlanContient(g,wx,wy))continue;
        return {type:"plan",x:wx,y:wy,net:(g.n==null?-1:g.n),
                couche:couche.i,plan:g};
      }
    }
  }
  if(V.aff.composants){
    let trouve=null, aire=Infinity;
    for(const comp of V.modele.composants){
      const b=comp.boite;
      if(wx<b.x1||wx>b.x2||wy<b.y1||wy>b.y2)continue;
      /* Deux boîtiers qui se recouvrent : le plus petit est celui qu'on visait,
         le grand est presque toujours un connecteur ou un dissipateur. */
      const a=(b.x2-b.x1)*(b.y2-b.y1);
      if(a<aire){aire=a;trouve=comp;}
    }
    if(trouve)
      return {type:"composant",ref:trouve.ref,boite:trouve.boite,
              couche:trouve.c,comp:trouve};
  }
  return null;
}

/* Ce que le pied de page dit de l'objet survolé — la même phrase que celle du
   panneau de sélection, en plus court. */
function resume(s){
  if(!s)return "";
  if(s.type==="composant"){
    const c=s.comp;
    return c.ref+(c.val?" · "+c.val:"")+" · "+(c.pkg||"?")+
           " · "+mdlCoucheNom(c.c);
  }
  if(s.type==="pad")
    return "pastille"+(s.comp?" "+s.comp:"")+(s.pin?" broche "+s.pin:"")+
           (s.net>=0?" · net "+mdlNetNom(s.net):"")+" · "+mdlCoucheNom(s.couche);
  if(s.type==="percage")
    return "perçage ⌀"+mdlMes(s.trou.d)+" · "+
           (/NON/i.test(s.trou.p||"")?"non métallisé":"métallisé")+
           (s.net>=0?" · net "+mdlNetNom(s.net):"");
  if(s.type==="piste")
    return "piste "+mdlMes(s.piste.w)+" · net "+mdlNetNom(s.net)+
           " · "+mdlCoucheNom(s.couche);
  if(s.type==="plan")
    return "plan"+(s.net>=0?" · net "+mdlNetNom(s.net):"")+
           " · "+mdlCoucheNom(s.couche);
  return "";
}

/* ==========================================================================
   Sélection
   --------------------------------------------------------------------------
   UN CLIC REMPLACE, CTRL+CLIC AJOUTE. C'est la convention de tous les outils de
   dessin, et celle de l'éditeur PCB de ce dépôt (`S.sel`, 05-tools.js) : la
   visionneuse n'avait pas de raison d'en avoir une autre.

   POURQUOI UNE VISIONNEUSE A BESOIN DE SÉLECTIONNER PLUSIEURS CHOSES. Pas pour
   les déplacer — elle ne modifie rien — mais pour les COMPARER. Le cas qui l'a
   demandée est une ligne RF à 50 Ω coupée par trois condensateurs de liaison :
   ce n'est pas un net mais quatre, et la question « fait-elle 50 Ω sur toute sa
   longueur ? » ne se pose qu'une fois. Ctrl+clic sur les quatre morceaux, et le
   panneau de simulation rend quatre résultats côte à côte (voir « LES LOTS »,
   commun/simulation-em.js).

   LA DERNIÈRE ENTRÉE COMMANDE LES FICHES. `V.net`, `V.comp` et `V.mev`
   reflètent le dernier morceau cliqué : la fiche montre ce qu'on vient de
   désigner, comme avant, et la liste ne sert qu'à ceux qui la parcourent. Sans
   ce reflet il aurait fallu reprendre tous les panneaux pour un geste que la
   plupart des lectures n'emploient pas.

   OÙ VIT QUOI. Les fonctions qui ne font que TOUCHER À L'ÉTAT — `selPoser`,
   `selRefleter`, `selMeme`, `selNets`, `selRefs` — sont dans 02-modele.js,
   auprès du `V` qu'elles modifient, et le banc d'essai les y trouve sans avoir
   à charger le canevas. Ce qui reste ici touche à l'ÉCRAN : rafraîchir les
   panneaux, redessiner, recadrer la vue.
   ========================================================================== */

function selOter(i){
  if(i<0||i>=V.sel.length)return;
  V.sel.splice(i,1);
  selRefleter();
  pnlComps(); pnlNets(); pnlDetail(); dessiner();
}

function choisirNet(i,ajouter){
  /* Depuis une liste, on n'a désigné aucune couche : c'est le net entier
     qu'on demande, comme avec Maj sur la carte. */
  const s={type:"net",net:i,couche:null};
  if(!ajouter&&V.net===i&&V.sel.length<=1){selPoser(null,null,false);}
  else selPoser(s,mdlMevTout(),!!ajouter);
  pnlNets(); pnlDetail(); dessiner();
}
function choisirComp(ref,centrer,ajouter){
  const c=V.parRef.get(ref);
  const s=c?{type:"composant",ref:ref,boite:c.boite,couche:c.c,comp:c}:null;
  if(!ajouter&&V.comp===ref&&!centrer&&V.sel.length<=1){
    selPoser(null,null,false);
  }else if(s){
    selPoser(s,mdlMevTout(),!!ajouter);
    if(centrer){
      const b=c.boite, W=cv.clientWidth||1, H=cv.clientHeight||1;
      const k=Math.min(W/((b.x2-b.x1)*6+1),H/((b.y2-b.y1)*6+1));
      centrerSur((b.x1+b.x2)/2,(b.y1+b.y2)/2,
                 Math.max(V.vue.scale,Math.min(k,400)));
    }
  }
  pnlComps(); pnlNets(); pnlDetail(); dessiner();
}
function choisirRien(){
  V.sel=[]; selRefleter();
  pnlComps(); pnlNets(); pnlDetail(); dessiner();
}

/* ==========================================================================
   Souris, doigt, molette
   ========================================================================== */
cv.addEventListener("pointerdown",function(e){
  if(!V.modele)return;
  cv.setPointerCapture(e.pointerId);
  POINTEURS.set(e.pointerId,pos(e));
  if(POINTEURS.size===2){
    GLISSE=null;
    const p=[...POINTEURS.values()];
    PINCE={d:Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y),
           cx:(p[0].x+p[1].x)/2, cy:(p[0].y+p[1].y)/2};
    return;
  }
  const p=pos(e);
  GLISSE={x:p.x,y:p.y,ox:V.vue.ox,oy:V.vue.oy,bouge:false};
});
cv.addEventListener("pointermove",function(e){
  if(!V.modele)return;
  const p=pos(e);
  if(POINTEURS.has(e.pointerId))POINTEURS.set(e.pointerId,p);

  if(PINCE&&POINTEURS.size===2){
    const q=[...POINTEURS.values()];
    const d=Math.hypot(q[0].x-q[1].x,q[0].y-q[1].y);
    const cx=(q[0].x+q[1].x)/2, cy=(q[0].y+q[1].y)/2;
    if(PINCE.d>0&&d>0)zoomer(d/PINCE.d,cx,cy);
    /* Le pincement déplace aussi : deux doigts qui glissent ensemble sont un
       déplacement, et les séparer serait un geste de moins. */
    V.vue.ox+=cx-PINCE.cx; V.vue.oy+=cy-PINCE.cy;
    PINCE={d:d,cx:cx,cy:cy};
    dessiner();
    return;
  }
  if(GLISSE){
    const dx=p.x-GLISSE.x, dy=p.y-GLISSE.y;
    if(!GLISSE.bouge&&Math.hypot(dx,dy)<3)return;   // le clic a droit au tremblement
    GLISSE.bouge=true;
    V.vue.ox=GLISSE.ox+dx; V.vue.oy=GLISSE.oy+dy;
    redessiner();
    return;
  }
  /* Survol : la position, et ce qu'il y a dessous. */
  const w=s2w(p.x,p.y);
  document.getElementById("fPos").textContent=
    "X "+mdlNb(w.x)+"  Y "+mdlNb(w.y)+"  "+V.unite;
  if(MESURE&&MESURE.a&&!MESURE.fixe){
    MESURE.b=mesurePoint(w,MESURE.a); hint(mesureTexte()); redessiner(); return;
  }
  /* LA SONDE DE LA CARTE DE CHALEUR, quand elle est affichée. Elle ne rend
     vrai que si l'on a changé de carreau : sans cela on redessinerait toute
     la carte à chaque pixel parcouru. */
  if(typeof simDCSurvol==="function"&&typeof simDCCoucheVue==="function"&&
     simDCSurvol(w.x,w.y,simDCCoucheVue()))redessiner();
  const avant=V.survol;
  V.survol=designer(w.x,w.y);
  const t=resume(V.survol);
  if(t||avant)hint(t||"");
  cv.style.cursor=V.survol?"pointer":"crosshair";
  /* Un plan : son bord souligné ne dépend pas de la souris (x la suit), on compare donc le
     plan lui-même — sinon toute la carte était repeinte à chaque mouvement sur une masse. */
  const repere=s=>s&&(s.plan||s.x);
  if((avant&&avant.type)!==(V.survol&&V.survol.type)||
     repere(avant)!==repere(V.survol)||
     (avant&&avant.ref)!==(V.survol&&V.survol.ref))
    redessiner();
});
function fin(e){
  const glisse=GLISSE;
  POINTEURS.delete(e.pointerId);
  if(POINTEURS.size<2)PINCE=null;
  GLISSE=null;
  try{cv.releasePointerCapture(e.pointerId);}catch(_){}
  if(!V.modele||!glisse||glisse.bouge)return;
  /* Un clic, pas un déplacement : on désigne. */
  const p=pos(e), w=s2w(p.x,p.y);
  if(MESURE){
    if(!MESURE.a||MESURE.fixe){MESURE.a=MESURE.b=mesurePoint(w);MESURE.fixe=false;}
    else{MESURE.b=mesurePoint(w,MESURE.a);MESURE.fixe=true;}
    hint(mesureTexte()); dessiner(); return;
  }
  /* DÉSIGNER UNE BORNE DE CHUTE CONTINUE. Le panneau de simulation arme
     l'attente ; ce clic-là choisit la pastille et ne touche ni au net montré
     ni à la sélection — on désigne un point de mesure, on ne navigue pas.
     Le test passe par `typeof` : 07-simulation.js est chargé après ce
     fichier, et un banc d'essai peut ne pas le charger du tout. */
  if(typeof SIM_DCB!=="undefined"&&SIM_DCB&&SIM_DCB.attente){
    simDCClic(w.x,w.y);dessiner();return;
  }
  /* DÉSIGNER UN PORT RF : même attente, armée par le panneau. Le panneau
     compte en millimètres, le fichier peut être en pouces. */
  if(typeof SIM_RF_ATTENTE!=="undefined"&&SIM_RF_ATTENTE.port!=null){
    const k=simKUnite();
    simRfClic(w.x*k,w.y*k);dessiner();return;
  }
  /* Clic sur un via ou chevelu de retour sous l'onglet Current Return Path */
  if(typeof simRetourClicIpc==="function"&&simRetourClicIpc(w.x,w.y)){
    dessiner();return;
  }
  /* CTRL AJOUTE À LA SÉLECTION, sans changer ce que le clic désigne : les deux
     touches ne se marchent pas sur les pieds. Ctrl+Maj+clic ajoute donc un net
     entier, ce qui est le geste qu'on fait pour comparer trois liaisons.
     Cmd sur un Mac, comme partout ailleurs dans ce dépôt. */
  const ajouter=e.ctrlKey||e.metaKey;
  const s=designer(w.x,w.y);
  const isDbl=!!CLIC_PREC&&e.timeStamp-CLIC_PREC.t<400&&Math.hypot(p.x-CLIC_PREC.x,p.y-CLIC_PREC.y)<6;
  CLIC_PREC=isDbl?null:{t:e.timeStamp,x:p.x,y:p.y};
  /* LE VIDE NE VIDE PAS UNE SÉLECTION QU'ON EST EN TRAIN DE CONSTRUIRE. Un
     Ctrl+clic à côté d'une piste — cela arrive, les pistes sont fines — ferait
     autrement perdre les cinq morceaux déjà pris. Sans Ctrl, il désélectionne,
     ce qui est ce qu'on attend d'un clic dans le vide. */
  if(!s){if(!ajouter)choisirRien();return;}
  /* UN BOÎTIER RECLIQUÉ SE DÉSÉLECTIONNE, et c'était déjà le cas — un cadre
     jaune posé sur un connecteur qu'on voulait seulement regarder se retire du
     même geste qu'il a été mis, sauf au double-clic, qui désigne. Les autres objets, non : recliquer une piste
     avec Maj sert à élargir la portée, pas à la lâcher. */
  if(!ajouter&&!isDbl&&s.type==="composant"){choisirComp(s.ref,false);V.survol=s;
                                             pnlDetail();dessiner();return;}
  selPoser(s,porteeDe(s,e.shiftKey),ajouter,isDbl);
  pnlComps(); pnlNets();
  V.survol=s; pnlDetail(); dessiner();
}

/* Jusqu'où va la mise en évidence de ce qu'on vient de cliquer. Sans Maj on
   reste sur place : la couche cliquée pour une piste, un plan ou une
   pastille, le seul perçage pour un via. Avec Maj on suit le net — sur toutes
   les couches où il court quand c'est du cuivre, de via en via quand c'est un
   via. Le geste ne change pas d'objet, il change de question : « qu'est-ce
   qui court ici » d'abord, « où va ce signal » ensuite.

   Un via cliqué ne montre que des perçages, jamais le cuivre du net : sans
   quoi le plan de masse recouvre la carte et on ne voit plus aucun via —
   c'est précisément ce qu'on venait chercher. Un perçage sans net (trou
   mécanique) n'a personne à suivre : il reste seul, Maj ou non.

   Viser un via, c'est en pratique viser sa pastille : le trou est au milieu,
   la pastille tout autour, et c'est elle que la désignation rencontre. Une
   pastille qui a un trou compte donc comme un via — ce qu'elle est. */
function porteeDe(s,maj){
  const trou=(s.type==="percage")?s.trou:(s.type==="pad"?s.trou:null);
  if(trou)
    return {couche:-1,quoi:"trous",seul:(maj&&s.net>=0)?null:trou};
  return {couche:(maj||s.couche==null)?-1:s.couche,quoi:"",seul:null};
}
cv.addEventListener("pointerup",fin);
cv.addEventListener("dblclick",function(e){
  if(!V.modele||MESURE)return;
  const p=pos(e), w=s2w(p.x,p.y);
  const s=designer(w.x,w.y);
  if(!s)return;
  const ajouter=e.ctrlKey||e.metaKey;
  selPoser(s,porteeDe(s,e.shiftKey),ajouter,true);
  pnlComps(); pnlNets();
  V.survol=s; pnlDetail(); dessiner();
});
cv.addEventListener("pointercancel",function(e){
  POINTEURS.delete(e.pointerId);
  if(POINTEURS.size<2)PINCE=null;
  GLISSE=null;
});
cv.addEventListener("pointerleave",function(){
  if(V.survol){V.survol=null;redessiner();}
  document.getElementById("fPos").textContent="—";
});
cv.addEventListener("wheel",function(e){
  if(!V.modele)return;
  e.preventDefault();
  const p=pos(e);
  /* deltaMode 1 = lignes (Firefox) : un cran y vaut quelques pixels ailleurs. */
  const d=e.deltaY*(e.deltaMode===1?16:1);
  zoomer(Math.pow(0.9985,d),p.x,p.y);
},{passive:false});
cv.addEventListener("contextmenu",function(e){
  e.preventDefault();
  if(V.net < 0 && !V.comp && typeof designer === "function" && typeof s2w === "function"){
    const p = pos(e), w = s2w(p.x, p.y);
    const s = designer(w.x, w.y);
    if(s && typeof selPoser === "function" && typeof porteeDe === "function"){
      selPoser(s, porteeDe(s, false), false);
      if(typeof pnlComps === "function") pnlComps();
      if(typeof pnlNets === "function") pnlNets();
      if(typeof pnlDetail === "function") pnlDetail();
      if(typeof dessiner === "function") dessiner();
    }
  }
});

/* ==========================================================================
   Clavier
   ========================================================================== */
document.addEventListener("keydown",function(e){
  const cible=e.target;
  if(cible&&/^(INPUT|TEXTAREA|SELECT)$/.test(cible.tagName))return;
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  const k=e.key.toLowerCase();
  if(k==="f"){fit();}
  else if(k==="b"){basculerFace();}
  else if(k==="r"){basculer("refs","bRefs");}
  else if(k==="d"){basculer("trous","bTrous");}
  else if(k==="p"){basculer("plans","bPlans");}
  else if(k==="m"){mesurer();}
  else if(k==="escape"){if(MESURE)mesurer(false);else choisirRien();}
  else if(k==="+"||k==="="){zoomer(1.25,cv.clientWidth/2,cv.clientHeight/2);}
  else if(k==="-"){zoomer(0.8,cv.clientWidth/2,cv.clientHeight/2);}
  else if(k==="o"&&!e.shiftKey){document.getElementById("fichier").click();}
  else return;
  e.preventDefault();
});

function basculer(cle,bouton){
  V.aff[cle]=!V.aff[cle];
  const b=bouton?document.getElementById(bouton):null;
  if(b)b.classList.toggle("on",!!V.aff[cle]);
  pnlElements();
  prefEcrire();
  dessiner();
}
function basculerFace(){
  V.vue.flip=!V.vue.flip;
  const b=document.getElementById("bFlip"), t=document.getElementById("bFlipTxt");
  if(b)b.classList.toggle("on",V.vue.flip);
  /* Le bouton nomme ce vers quoi il mene, jamais l'etat courant : « Dessous »
     quand on regarde le dessus. Le pied de page, lui, dit l'etat. */
  if(t)t.textContent=V.vue.flip?"Dessus":"Dessous";
  prefEcrire();
  dessiner();
}
function hint(t){
  const el=document.getElementById("fHint");
  if(el)el.textContent=t;
}
