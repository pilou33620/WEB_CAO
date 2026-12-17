"use strict";
/* ==========================================================================
   Éditeur PCB — envoyer la carte vers un autre outil de WEB·SUITE, et
   recevoir ce qu'ils renvoient (commun/transfert.js porte le geste)
   --------------------------------------------------------------------------
   Vers WEB_ANTENNA : la carte en IPC-2581 (35-ipc2581-export.js), que
     WEB_ANTENNA ouvre comme un fichier choisi : y dessiner ou y chercher une
     antenne, directement sur la carte ; en mode expert, ou en mode client
     (la carte fait l'étape 1 des huit étapes guidées).
   Vers WEB_3D : la carte en STEP, avec ses composants (44-export-step.js),
     insérée en référence dans la conception : le boîtier se dessine autour.
   Reçu de WEB_3D : un STEP, dont la plus grande face plane devient le contour
     de la carte (stepImporterTexte, comme « Importer contour STEP… »).
   Reçu de WEB_ANTENNA : le cuivre d'une antenne (web_suite-cuivre-1), posé
     sur la carte (pcbCuivreRecu).
   ========================================================================== */

/* cible : "antenna" (mode expert) ou "antenna-client" (les huit étapes guidées) */
function pcbEnvoyerAntenne(cible){
  WebSuiteTransfert.envoyer(cible,function(){
    if(!S.fps.length&&!S.tracks.length&&!(S.board&&S.board.pts&&S.board.pts.length)){
      hint("Rien à envoyer : la carte est vide.");return null;
    }
    if(typeof pcbVarDepuisSchema==="function")pcbVarDepuisSchema();
    const f=ipc2581Fichier();
    return {nom:f.name,contenu:f.text,type:"application/xml",role:"carte"};
  },hint);
}

/* Les composants partent avec la carte : ce sont leurs hauteurs qui font le boîtier. */
const PCB_ENVOI_3D={carte:true,vias:false,dessus:true,dessous:true,cuivre:false,seri:false};
function pcbEnvoyer3d(){
  WebSuiteTransfert.envoyer("3d",function(){
    hint("Vers WEB_3D : chargement des modèles 3D de la LIB…");
    return stepFabriquer(stepSceneEditeur(),PCB_ENVOI_3D).then(function(r){
      if(!r){hint("Rien à envoyer : ni contour ni composant.");return null;}
      return {nom:pcbFile("-3D.step","carte-3D.step"),contenu:r.texte,type:"model/step",role:"carte"};
    });
  },hint);
}

/* Le cuivre d'une antenne reçu de WEB_ANTENNA : mm, Y vers le haut, dans le
   repère des fichiers (l'origine de l'IPC-2581 envoyé, ou le coin bas-gauche
   de la carte dessinée là-bas). Chaque surface devient une zone « du fichier »
   (son cuivre exact, comme les larmes, 41-larmes.js), d'une priorité au-dessus
   des zones déjà là : un plan de masse s'écarte de l'antenne au lieu de la
   recouvrir. Les couches vont par rang : dessus sur dessus, dessous sur
   dessous, les internes dans l'ordre. Une étape d'annulation ; tout reste
   sélectionné, pour être déplacé d'un geste.
   Les fentes de l'antenne (dans un plan de masse) arrivent en `decoupes` et
   deviennent des découpes de zone sur leur couche : elles ouvrent le plan de
   masse du PCB comme elles ouvraient celui de WEB_ANTENNA.
   shortcut: la zone réservée autour de l'antenne (sur une carte réelle) ne revient pas : une
   découpe effacerait aussi le cuivre de l'antenne ; poser à la main la découpe autour de lui. */
function pcbCuivreRecu(d,nom){
  if(!d||d.format!=="web_suite-cuivre-1")throw new Error("ce n'est pas du cuivre envoyé par WEB_ANTENNA");
  const o=gOrigin(), V=(x,y)=>({x:r3(o.x+(+x)),y:r3(o.y-(+y))});
  const n=Math.max(1,d.cuivres|0);
  const couche=r=>{r=r|0;return r<=0?0:r>=n-1?S.cu-1:Math.min(r,S.cu-1);};
  const sommets=p=>{
    const pts=[];
    if(!Array.isArray(p))return pts;
    for(let i=0;i+1<p.length;i+=2)if(Number.isFinite(+p[i])&&Number.isFinite(+p[i+1]))pts.push(V(p[i],p[i+1]));
    if(pts.length>3&&pts[0].x===pts[pts.length-1].x&&pts[0].y===pts[pts.length-1].y)pts.pop();
    return pts;
  };
  const net=v=>String(v||"").slice(0,64);
  const prio=S.zones.reduce((m,z)=>Math.max(m,zonePrio(z)),0)+1;
  const zs=[],ts=[],vs=[],cs=[];
  for(const f of d.surfaces||[]){
    const pts=sommets(f.o);
    if(pts.length<3)continue;
    zs.push({l:couche(f.cu),net:net(f.net),pts:pts,priorite:prio,fichier:true,
             trous:(f.t||[]).map(sommets).filter(t=>t.length>=3),sig:zoneSig(pts)});
  }
  for(const p of d.pistes||[]){
    const pts=sommets(p.p), w=+p.w>0?r3(+p.w):0.3;
    for(let i=0;i+1<pts.length;i++)
      if(pts[i].x!==pts[i+1].x||pts[i].y!==pts[i+1].y)
        ts.push({l:couche(p.cu),net:net(p.net),w:w,x1:pts[i].x,y1:pts[i].y,x2:pts[i+1].x,y2:pts[i+1].y});
  }
  for(const q of d.vias||[]){
    if(!Number.isFinite(+q.x)||!Number.isFinite(+q.y)||!(+q.d>0))continue;
    const c=V(q.x,q.y), v=mkVia(c.x,c.y,net(q.net),0,S.cu-1);
    v.drill=r3(+q.d);
    if(v.d<=v.drill)v.d=r3(v.drill+0.3);
    vs.push(v);
  }
  for(const c of d.decoupes||[]){
    const pts=sommets(c.o);
    if(pts.length>=3)cs.push({l:couche(c.cu),pts:pts});
  }
  if(!zs.length&&!ts.length&&!vs.length&&!cs.length)throw new Error("aucun cuivre dans ce qui a été reçu");
  push();
  clearSel();
  for(const z of zs){z.id=S.nextId++;S.zones.push(z);S.sel.zones.add(z);}
  for(const t of ts){S.tracks.push(t);S.sel.tracks.add(t);}
  for(const v of vs){S.vias.push(v);S.sel.vias.add(v);}
  for(const c of cs){c.id=S.nextId++;S.cuts.push(c);S.sel.cuts.add(c);}
  const nz=zs.length,nt=ts.length,nv=vs.length,nc=cs.length;
  touch();
  if(typeof document!=="undefined"){refreshPanels();draw();}
  hint("Antenne reçue de WEB_ANTENNA (« "+nom+" ») : "+nz+" surface(s), "+nt+" segment(s) de piste, "+nv+
       " via(s)"+(nc?", "+nc+" fente(s) en découpe de zone":"")+", posés à l'origine des fichiers et sélectionnés — déplacez-les d'un geste. Ctrl+Z annule.");
  return {surfaces:nz,pistes:nt,vias:nv,decoupes:nc};
}

/* L'onglet vient de s'ouvrir : la carte du projet se lit d'abord, sinon elle
   arriverait par-dessus ce qui a été reçu (ou serait refusée, la carte étant
   déjà modifiée). */
async function pcbAttendreProjet(){
  // shortcut: 3 s au plus pour que le dossier du projet se rattache ; au-delà on reçoit sur la carte en cours
  for(let i=0;i<20&&!PCB_PROJET_P&&!PCB_PROJET_LU;i++)await new Promise(r=>setTimeout(r,150));
  if(PCB_PROJET_P)await PCB_PROJET_P.catch(()=>{});
}

if(typeof document!=="undefined"&&typeof WebSuiteTransfert!=="undefined"){
  $("bEnvAntenne").onclick=()=>pcbEnvoyerAntenne("antenna");
  $("bEnvAntenneClient").onclick=()=>pcbEnvoyerAntenne("antenna-client");
  $("bEnv3d").onclick=pcbEnvoyer3d;
  WebSuiteTransfert.recevoir(async function(f,info){
    await pcbAttendreProjet();
    if(/\.(step|stp)$/i.test(f.name)){stepImporterTexte(await f.text(),f.name);return;}
    if(info.role==="cuivre"){pcbCuivreRecu(JSON.parse(await f.text()),f.name);return;}
    throw new Error("ce fichier ne s'ouvre pas dans l'éditeur PCB");
  });
}
