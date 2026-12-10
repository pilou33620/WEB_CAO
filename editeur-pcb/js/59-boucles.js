"use strict";
/* ==========================================================================
   Éditeur PCB — boucles de courant, dans l'onglet « Current Return Path »
   --------------------------------------------------------------------------
   Trois boucles, dessinées sur le cuivre et chiffrées sur place, pendant qu'on
   déplace un composant :

     · DÉCOUPLAGE : broche d'alimentation du CI → condensateur → masse →
       broche de masse du CI. Le chemin suit les pistes du net quand il existe,
       sinon il coupe droit (par le plan, ou pas encore routé).
     · VIAS : le chevelu de `simChevelu()` (19-simulation.js), déjà chiffré ;
       ce fichier n'y ajoute que l'animation, la surface et les ondes.
     · PISTES : chaque piste sélectionnée, et son retour sur le plan de
       référence juste dessous (en haute fréquence il suit la piste).

   L'INDUCTANCE IMMÉDIATE EST GÉOMÉTRIQUE : aire et périmètre de la boucle, la
   formule de la boucle circulaire équivalente. Elle sert à comparer deux
   placements. Le chiffre qui fait foi est celui du serveur — « Vérifier au
   serveur » relance l'analyse de carte (rust/analyse_carte, règle
   « decouplage » : chemin réel, montage du boîtier, résonance, λ/40) et range
   ses verdicts sur les boucles.
   ========================================================================== */
const BCL={dec:true, vias:true, pistes:true, anim:true,
           serveur:null, serveurVer:-1, cle:"", res:null, raf:0, t:-1, tDessin:0};
const BCL_MU0_2PI=2e-7;                    // μ0/2π, H/m

/* L'inductance d'une boucle plane d'aire A et de périmètre P (mm), conducteur
   de largeur w : la boucle circulaire de même rayon équivalent 2A/P,
   L = μ0·R·(ln(8R/a) − 2), avec le rayon équivalent d'un ruban a = w/4.
   Elle retombe sur la ligne bifilaire (μ0/π)·ln(d/a) par mètre quand la boucle
   s'aplatit en aller-retour, ce qui couvre les deux cas qu'on rencontre.
   shortcut: boucle plane, sans épaisseur de diélectrique ni montage du
   boîtier — le serveur les ajoute, passer par lui pour un chiffre à signer. */
function bclInductance(aire, perim, w){
  if(!(perim>0))return 0;
  const R=Math.max(2*aire/perim,1e-3), a=Math.max(w,0.05)/4;
  return BCL_MU0_2PI*perim*1e-3*Math.max(Math.log(8*R/a)-2,0.3);
}
/* L'inductance par mètre d'un microruban de largeur w à hauteur h du plan :
   Z0·√εeff/c, où εr s'en va — Hammerstad. La triplaque prend la même.
   shortcut: microruban pour tout, à remplacer par le solveur de section si la
   triplaque doit être juste à mieux que 20 %. */
function bclLParMetre(w,h){
  const u=Math.max(w,1e-3)/Math.max(h,1e-3);
  return u<=1 ? BCL_MU0_2PI*Math.log(8/u+u/4)
              : 4e-7*Math.PI/(u+1.393+0.667*Math.log(u+1.444));
}
function bclAire(pts){
  let s=0;
  for(let i=0;i<pts.length;i++){const p=pts[i],q=pts[(i+1)%pts.length];s+=p.x*q.y-q.x*p.y;}
  return Math.abs(s)/2;
}
function bclPerim(pts){
  let s=0;
  for(let i=0;i<pts.length;i++){const p=pts[i],q=pts[(i+1)%pts.length];s+=Math.hypot(q.x-p.x,q.y-p.y);}
  return s;
}
function bclCentre(pts){
  let x=0,y=0;for(const p of pts){x+=p.x;y+=p.y;}
  return {x:x/pts.length, y:y/pts.length};
}
/* Vert, orange, rouge. Un via et son retour : sous 1 nH c'est court, au-delà
   de 3 nH le retour est loin. Une boucle de découplage, géométrique et sans le
   plan dessous : sous 3 nH la capa colle au CI, au-delà de 10 nH elle ne
   découple plus grand-chose au-dessus de quelques dizaines de MHz. */
const BCL_SEUILS_VIA=[1e-9,3e-9], BCL_SEUILS_DEC=[3e-9,10e-9];
function bclNiveau(L,s){ s=s||BCL_SEUILS_VIA; return L<s[0]?0:(L<s[1]?1:2); }
const BCL_COUL=["#49c07a","#e0a63c","#e8564a"];

/* Le chemin le plus court par les pistes du net, d'une pastille à l'autre.
   Les nœuds sont les bouts de piste, sans la couche : un via les relie, et
   deux pistes de couches différentes qui finissent au même point sans via
   sont rares. null si le net ne relie pas les deux pastilles par des pistes.
   shortcut: un arc compte pour sa corde dans le dessin et l'aire. */
function bclChemin(net, pa, pb){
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
  const dep=dans(pa), arr=new Set(dans(pb));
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
  for(const fp of S.fps){
    if(!simFpMonte(fp))continue;
    const ref=String(fp.ref||"");
    if(/^C[0-9]/i.test(ref)){
      const ps=padsWorld(fp);
      if(ps.length<2||ps.length>3)continue;
      const g=ps.find(q=>q.net&&pcbNomEstMasse(q.net));
      const p=ps.find(q=>q!==g&&q.net&&!pcbNomEstMasse(q.net)&&(pcbNomEstAlim(q.net)||isPower(q.net)));
      if(g&&p)caps.push({fp,g,p});
    }else if(!/^(R|L|FB|J|P|CN|TP|D)[0-9]/i.test(ref))cis.push(fp);
  }
  const out=[];
  for(const c of caps){
    let ci=null, bp=null, bd=Infinity;
    for(const f of cis)for(const q of padsWorld(f))
      if(q.net===c.p.net){const d=dist(q.x,q.y,c.p.x,c.p.y);if(d<bd){bd=d;bp=q;ci=f;}}
    if(!ci)continue;
    let bg=null; bd=Infinity;
    for(const q of padsWorld(ci))
      if(q.net===c.g.net){const d=dist(q.x,q.y,c.g.x,c.g.y);if(d<bd){bd=d;bg=q;}}
    if(!bg)continue;
    const aller=bclChemin(c.p.net,bp,c.p), retour=bclChemin(c.g.net,c.g,bg);
    const pts=[{x:bp.x,y:bp.y}].concat(aller||[],[{x:c.p.x,y:c.p.y},{x:c.g.x,y:c.g.y}],
                                        retour||[],[{x:bg.x,y:bg.y}]);
    const w=S.tracks.find(t=>t.net===c.p.net)?.w||0.25;
    const aire=bclAire(pts), L=bclInductance(aire,bclPerim(pts),w);
    const C=typeof vbValeur==="function"?vbValeur(c.fp.value):null;
    const plan=n=>S.zones.some(z=>z.net===n);
    out.push({type:"dec", cle:c.fp.ref+">"+ci.ref, cap:c.fp.ref, ci:ci.ref, net:c.p.net,
              broche:bp, pts, aire, L, w,
              f0:C>0&&L>0?1/(2*Math.PI*Math.sqrt(L*C)):null,
              aller:aller?"routé":(plan(c.p.net)?"plan":"non routé"),
              retour:retour?"routé":(plan(c.g.net)?"plan":"non routé")});
  }
  return out.sort((a,b)=>b.L-a.L);
}

/* Chaque piste sélectionnée, avec son retour sur le plan de référence. */
function bclPistes(){
  const refs=simRefSet(), out=[];
  for(const t of S.sel.tracks){
    if(refs.has(t.net)||!(trkLen(t)>0))continue;
    const g=dpStripGeom(t.l), len=trkLen(t);
    out.push({type:"piste", t, net:t.net||"", len, h:g.h, plan:g.ref>0,
              L:g.ref>0?bclLParMetre(t.w,g.h)*len*1e-3:0});
  }
  return out;
}

/* Le calcul, une fois par état de la carte et de la sélection : paint() passe
   ici à chaque image de l'animation. */
function bclCalcul(){
  const cle=[S.ver,S.sel.tracks.size,S.sel.vias.size,BCL.dec,BCL.pistes].join("|");
  if(BCL.cle===cle&&BCL.res)return BCL.res;
  BCL.cle=cle;
  BCL.res={dec:BCL.dec?padsFiges(bclDecouplages):[], pistes:BCL.pistes?bclPistes():[]};
  bclTableEcrire();
  return BCL.res;
}
function bclActif(){
  return typeof SIM!=="undefined"&&SIM.ouvert&&SIM.analyse==="retour";
}

/* --------------------------------------------------------------------------
   LE DESSIN — dans le repère du monde, après le chevelu (03-render.js).
   -------------------------------------------------------------------------- */
function bclTemps(){ return (typeof performance!=="undefined"?performance.now():Date.now())/1000; }

/* Le courant qui avance : un trait lumineux en tirets qui défilent. */
function bclFlux(c,pts,coul,ep,t,ferme){
  const p1=px(1);
  c.save();
  c.lineJoin="round"; c.lineCap="round";
  c.strokeStyle=coul; c.globalAlpha=0.35; c.lineWidth=ep+p1*6;
  c.beginPath(); pts.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y)); if(ferme)c.closePath();
  c.stroke();
  c.globalAlpha=1; c.lineWidth=ep; c.setLineDash([p1*10,p1*8]);
  c.lineDashOffset=BCL.anim?-t*p1*40:0;
  c.strokeStyle="#ffffff"; c.stroke();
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
function bclEtiquette(c,dpr,x,y,lignes,coul,poses){
  const p=w2s(x,y);
  c.save(); c.setTransform(dpr,0,0,dpr,0,0);
  c.font="600 11px \"JetBrains Mono\",Consolas,monospace";
  const w=Math.max(...lignes.map(l=>c.measureText(l).width))+10, h=14*lignes.length+6;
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
    const sv=verdicts[b.cle], niv=sv?(sv.sev==="ok"?0:sv.sev==="critique"?2:1):bclNiveau(b.L,BCL_SEUILS_DEC);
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
       "A "+bclNb(b.aire,1)+" mm²  L≈"+bclNb(b.L*1e9,2)+" nH"+(b.f0?"  f₀ "+bclHz(b.f0):"")]
      .concat(sv?["serveur : "+(sv.sev==="ok"?"OK":sv.sev)]:[]),coul,poses);
  }
  for(const b of r.pistes){
    const T=b.t, coul=b.plan?"#38bdf8":"#e8564a";
    const dx=T.x2-T.x1, dy=T.y2-T.y1, n=Math.hypot(dx,dy)||1;
    const o=Math.max(T.w*1.2,p1*6), ox=-dy/n*o, oy=dx/n*o;
    const ret=[{x:T.x2+ox,y:T.y2+oy},{x:T.x1+ox,y:T.y1+oy}];
    c.save();
    c.beginPath(); c.moveTo(T.x1,T.y1); c.lineTo(T.x2,T.y2); c.lineTo(ret[0].x,ret[0].y); c.lineTo(ret[1].x,ret[1].y); c.closePath();
    c.fillStyle=coul; c.globalAlpha=0.18; c.fill(); c.restore();
    bclFlux(c,[{x:T.x1,y:T.y1},{x:T.x2,y:T.y2}],"#ffd166",Math.max(T.w,p1*2),t,false);
    if(b.plan)bclFlux(c,ret,coul,p1*2,t,false);
    const m={x:(T.x1+T.x2)/2,y:(T.y1+T.y2)/2};
    if(!b.plan)bclOndes(c,m,Math.max(b.len/4,p1*12),coul,t);
    bclEtiquette(c,dpr,m.x,m.y,[b.net+" · "+bclNb(b.len,1)+" mm",
      b.plan?"retour sur le plan, h "+bclNb(b.h,2)+" mm  L≈"+bclNb(b.L*1e9,2)+" nH"
            :"aucun plan dessous : le retour cherche son chemin"],coul,poses);
  }
  if(BCL.vias&&typeof simChevelu==="function")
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
  if(!r.dec.length&&!r.pistes.length&&!(BCL.vias&&S.sel.vias.size))return;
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
function bclPanneau(el){
  if(!el)return;
  const cb=(k,txt,titre)=>'<label class="simSuivre" title="'+titre+'"><input type="checkbox" data-bcl="'+k+'"'+
    (BCL[k]?" checked":"")+"> "+txt+"</label>";
  el.innerHTML='<div class="pnl-bar"><span class="pnl-lbl">Boucles</span>'+
    cb("dec","découplage","Chaque condensateur de découplage et sa boucle vers le CI")+
    cb("vias","vias","Les vias de signal sélectionnés et leurs vias de retour")+
    cb("pistes","pistes","Les pistes sélectionnées et leur retour sur le plan")+
    cb("anim","animer","Faire circuler le courant")+
    '<button class="tb mini" id="bclServeur" title="Relance l’analyse de carte au serveur : chemin réel, montage du boîtier, résonance, λ/40">Vérifier au serveur</button>'+
    '</div><div id="bclTable"></div>';
  for(const i of el.querySelectorAll("input[data-bcl]"))
    i.onchange=function(){BCL[this.dataset.bcl]=this.checked;BCL.cle="";draw();};
  const go=el.querySelector("#bclServeur");
  if(go)go.onclick=bclServeur;
  BCL.cle=""; bclCalcul();
}
function bclTableEcrire(){
  const el=typeof document!=="undefined"&&document.getElementById("bclTable");
  if(!el||!BCL.res)return;
  const v=bclVerdicts(), dec=BCL.res.dec;
  if(!dec.length){
    el.innerHTML=BCL.dec?'<p class="simNote">· Aucun condensateur entre un rail et la masse près d’un CI.</p>':"";
    return;
  }
  el.innerHTML='<table class="simTab"><tr><th>Boucle</th><th>Rail</th><th>Aire</th><th>L</th><th>f₀</th><th>Chemin</th><th>Serveur</th></tr>'+
    dec.map(b=>{
      const sv=v[b.cle];
      return '<tr title="'+esc(sv?sv.msg:"")+'"><td style="color:'+BCL_COUL[bclNiveau(b.L,BCL_SEUILS_DEC)]+'">'+esc(b.cap+" → "+b.ci)+
        "</td><td>"+esc(b.net)+"</td><td>"+bclNb(b.aire,1)+" mm²</td><td>"+bclNb(b.L*1e9,2)+" nH</td><td>"+
        (b.f0?bclHz(b.f0):"—")+"</td><td>"+b.aller+" / "+b.retour+"</td><td>"+
        (sv?esc(sv.sev==="ok"?"OK":sv.sev):"—")+"</td></tr>";
    }).join("")+"</table>"+
    '<p class="simNote">· L géométrique (aire et périmètre de la boucle) : elle compare deux placements. '+
    "Le montage du boîtier et la résonance exacte viennent du serveur.</p>";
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
async function bclServeur(){
  const ver=S.ver;
  await simCarteGo();
  const res=SIM_CARTE.res;
  if(res&&S.ver===ver){
    const u=SIM_CARTE.unite||1;
    BCL.serveur=res.constats.filter(k=>k.regle==="decouplage")
      .map(k=>Object.assign({},k,{x:k.x*u,y:k.y*u}));
    BCL.serveurVer=ver;
  }
  /* simCarteGo a réécrit le panneau : le bloc des boucles avec. */
  bclPanneau(document.getElementById("simBoucles"));
  draw();
}
