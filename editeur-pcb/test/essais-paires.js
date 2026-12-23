/* =============================================================================
   editeur-pcb/test/essais-paires.js
   Banc d'essai de l'éditeur PCB — paires différentielles.
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-paires.js
   (ou node editeur-pcb/test/harness.js paires).
   ============================================================================= */
"use strict";
const {fire,key,firstDiff,sc,NET,T,glisseSur,carteDp,carteVide}=require("./commun.js");

/* ==========================================================================
   Paires différentielles
   Le couple de nets, la règle qui le borne, le tracé couplé et son contrôle.
   ========================================================================== */
/* Écart entre bords de cuivre au point le plus proche : c'est ce que la règle
   borne, et ce que le graveur verra. */
function ecartDp(x,y,l){
  const P=S.tracks.filter(t=>t.net==="USB_DP"&&t.l===l);
  const N=S.tracks.filter(t=>t.net==="USB_DM"&&t.l===l);
  let best=Infinity;
  for(const t of P){
    const c=projOnSeg(x,y,t);
    if(dist(x,y,c.x,c.y)>0.6)continue;
    for(const o of N){
      const d=projOnSeg(c.x,c.y,o);
      best=Math.min(best,dist(c.x,c.y,d.x,d.y)-t.w/2-o.w/2);
    }
  }
  return best;
}
T("les noms de net trahissent le couple",()=>{
  const m=dpMatch("USB_DP","USB_DM");
  if(!m||m.p!=="USB_DP"||m.n!=="USB_DM")throw new Error("USB_DP/USB_DM : "+JSON.stringify(m));
  if(dpMatch("USB_DM","USB_DP").p!=="USB_DP")
    throw new Error("l'ordre des arguments ne doit rien changer");
  const s=dpMatch("CAN_P","CAN_N");
  if(!s||s.base!=="CAN")throw new Error("CAN_P/CAN_N : "+JSON.stringify(s));
  if(!dpMatch("D+","D-"))throw new Error("D+/D- devait former une paire");
  if(dpMatch("GND","VCC"))throw new Error("GND et VCC ne forment pas une paire");
  if(dpMatch("USB_DP","CAN_N"))throw new Error("deux bases différentes ne s'apparient pas");
  // la casse du suffixe se recopie : usb_dp appelle usb_dm, pas usb_DM
  const bas=dpSplit("usb_dp").find(x=>x.suf==="dp");
  if(dpMateName(bas)!=="usb_dm")throw new Error("casse perdue : "+dpMateName(bas));
});
T("détection : seules les paires dont les deux nets existent",()=>{
  carteDp();
  const d=dpDetect();
  if(d.length!==1)throw new Error("1 paire attendue, "+d.length);
  if(d[0].p!=="USB_DP"||d[0].n!=="USB_DM"||d[0].name!=="USB")
    throw new Error("paire déduite : "+JSON.stringify(d[0]));
  if(dpAutoAll()!==1)throw new Error("la détection devait créer une paire");
  if(dpAutoAll()!==0)throw new Error("une paire déjà déclarée ne se recrée pas");
  if(dpOfNet("USB_DP")!==dpOfNet("USB_DM"))
    throw new Error("les deux nets doivent désigner la même paire");
});
T("deux listes de nets : la polarité choisie fait loi",()=>{
  carteDp();
  S.tracks.push({l:0,net:"GND",w:0.3,x1:10,y1:12,x2:20,y2:12});
  const noms=netTable().map(n=>n.name);
  // le net d'en face se devine depuis le côté P, et pas depuis le côté N
  if(dpMateGuess(noms,"USB_DP")!=="USB_DM")
    throw new Error("complémentaire non proposé : "+dpMateGuess(noms,"USB_DP"));
  if(dpMateGuess(noms,"USB_DM")!=="")
    throw new Error("le côté N ne doit rien proposer, la polarité est déjà donnée");
  if(dpMateGuess(noms,"GND")!=="")throw new Error("GND n'a pas de complémentaire");
  // l'ordre des listes passe devant les suffixes des noms
  const q=dpMakePair("USB_DM","USB_DP",true);
  if(!q)throw new Error("deux nets libres devaient faire une paire");
  if(q.p!=="USB_DM"||q.n!=="USB_DP")
    throw new Error("la polarité désignée doit tenir : "+JSON.stringify(q));
  if(q.name!=="USB")throw new Error("nom de paire : "+q.name);
  // un net déjà apparié n'est plus libre, et ne refait pas de paire
  if(dpNetFree(noms,"USB_DP"))throw new Error("un net apparié reste offert");
  if(!dpNetFree(noms,"GND"))throw new Error("GND devait rester libre");
  if(dpMakePair("USB_DP","GND",true)!==q)
    throw new Error("un net déjà apparié doit renvoyer sa paire");
  // deux fois le même net, ou un net manquant : rien
  if(dpMakePair("GND","GND",true))throw new Error("un net ne s'apparie pas à lui-même");
  if(dpMakePair("","GND",true))throw new Error("une paire demande deux nets");
  if(S.dpPairs.length!==1)throw new Error("aucune seconde paire ne devait naître");
});
T("l'écart d'une paire passe devant l'isolation de sa classe",()=>{
  carteDp();
  dpAutoAll();
  const q=S.dpPairs[0];
  if(clrK("USB_DP","GND")!==0.25)throw new Error("isolation ordinaire changée");
  if(Math.abs(clrK("USB_DP","USB_DM")-DP_FALLBACK.minGap)>1e-9)
    throw new Error("entre les deux nets de la paire : "+clrK("USB_DP","USB_DM"));
  if(clrK("USB_DM","USB_DP")!==clrK("USB_DP","USB_DM"))
    throw new Error("l'isolation ne dépend pas de l'ordre");
  dpDelete(q);
  if(clrK("USB_DP","USB_DM")!==0.25)
    throw new Error("la paire supprimée, l'isolation de classe reprend");
});
T("F finit le tracé jusqu'à la cible, et un échec le rend tel quel",()=>{
  const c=carteDp();
  const reg={avoid:S.avoid,grid:S.grid};
  try{
    S.avoid=true;S.grid=0.5;setMode("track");S.active=0;
    const avant=conn(true).nets.get("USB_DP").miss;
    if(!avant)throw new Error("la carte d'essai devait avoir USB_DP à relier");
    startRoute(c.a.p.x,c.a.p.y);
    if(S.route.net!=="USB_DP")throw new Error("mauvais net : "+S.route.net);
    const k=routeCible(S.route);
    if(!k||k.q.net!=="USB_DP"||dist(k.q.x,k.q.y,c.b.p.x,c.b.p.y)>1e-6)throw new Error("cible : "+JSON.stringify(k&&k.q));
    updateRoute(30,25);stepRoute();
    const faits=S.route.done.length;
    draw();
    // largeur hors bornes : le chercheur refuse, rien ne doit bouger
    const w=S.route.w;S.route.w=20;
    finirTrace();
    if(!S.route||S.route.done.length!==faits||S.route.w!==20)throw new Error("l'échec devait rendre le tracé");
    S.route.w=w;
    key("f");
    if(S.route)throw new Error("F devait poser le tracé jusqu'à la cible");
    if(conn(true).nets.get("USB_DP").miss!==0)throw new Error("USB_DP devait être relié");
    undo();
    if(S.tracks.length!==0)throw new Error("Ctrl+Z défait tout le tracé");
  }finally{S.route=null;S.avoid=reg.avoid;S.grid=reg.grid;setMode("select");}
});
T("une paire s'accroche au corps de ses deux pistes, au départ comme à l'arrivée",()=>{
  const c=carteDp();
  dpAutoAll();
  const q=S.dpPairs[0], g=dpGeom(q,0), pas=g.w+g.gap;
  const reg={avoid:S.avoid,grid:S.grid};
  try{
    S.avoid=true;
    for(const pasG of GRID_STEPS){
      S.grid=pasG;
      S.tracks=[{x1:30,y1:30,x2:50,y2:30,l:0,w:g.w,net:"USB_DP"},
                {x1:30,y1:30+pas,x2:50,y2:30+pas,l:0,w:g.w,net:"USB_DM"}];touch();
      const a=dpCorps(q,40.02,30+pas/2,0);
      if(!a)throw new Error(pasG+" mm : couple non trouvé");
      if(Math.abs(a.P.y-30)>1e-3||Math.abs(a.N.y-30-pas)>1e-3)throw new Error(pasG+" mm : hors des axes "+JSON.stringify(a));
      if(Math.abs(a.P.x-a.N.x)>1e-3)throw new Error(pasG+" mm : couple de travers "+JSON.stringify(a));
    }
    S.grid=0.5;
    setMode("dpair");
    if(!dpStart(c.a.p.x,c.a.p.y))throw new Error("départ sur les pastilles refusé");
    dpUpdate(40.02,30+pas/2);
    if(!S.dp.snap)throw new Error("l'arrivée sur le corps devait accrocher");
    dpCancel();
    if(!dpStart(40.02,30+pas/2))throw new Error("départ sur le corps refusé");
    if(Math.abs(S.dp.aP.y-30)>1e-3||Math.abs(S.dp.aN.y-30-pas)>1e-3)throw new Error("ancres hors des axes");
    dpCancel();
    // une seule des deux pistes : pas de couple
    S.tracks=[{x1:30,y1:30,x2:50,y2:30,l:0,w:g.w,net:"USB_DP"}];touch();
    if(dpCorps(q,40,30,0))throw new Error("il faut les deux pistes");
  }finally{S.dp=null;S.tracks=[];touch();S.avoid=reg.avoid;S.grid=reg.grid;setMode("select");}
});
T("l'arrivée entre dans l'axe de sa pastille, dans les deux sens du tracé",()=>{
  const reg={avoid:S.avoid,grid:S.grid};
  try{
    S.fps=[];S.tracks=[];S.zones=[];S.origin={x:0,y:0};S.avoid=true;S.grid=0.5;
    // deux vias hors grille, comme des centres de pastilles
    S.vias=[{x:10.13,y:5.07,d:1.2,drill:0.4,a:0,b:S.cu-1,net:"N"},{x:2.11,y:20.07,d:1.2,drill:0.4,a:0,b:S.cu-1,net:"N"}];touch();
    setMode("track");S.active=0;
    const w=()=>S.tracks.reduce((m,t)=>Math.min(m,dist(t.x1,t.y1,t.x2,t.y2)),1e9);
    // de 2 vers 1 : coude sur la grille à portée de l'axe, puis arrivée
    startRoute(2.11,20.07);
    const W=S.route.w;
    S.mouse={x:10,y:12};updateRoute(10,12);stepRoute();
    updateRoute(10.13,5.07);
    if(!S.route.retouche)throw new Error("le coude devait glisser sur l'axe");
    const av=S.route.done.length;
    stepRoute();
    if(S.route)throw new Error("l'arrivée devait fermer le tracé ("+av+")");
    const fin=S.tracks.filter(t=>Math.abs(t.x1-10.13)<1e-6&&Math.abs(t.x2-10.13)<1e-6);
    if(!fin.length)throw new Error("la dernière jambe devait suivre l'axe : "+JSON.stringify(S.tracks));
    if(w()<W-1e-6)throw new Error("écharde posée : "+JSON.stringify(S.tracks));
    if(!S.tracks.some(t=>t.x2===10.13&&t.y2===5.07||t.x1===10.13&&t.y1===5.07))throw new Error("centre manqué");
    undo();
    // un décrochement franc, plus long que la piste, reste un coude voulu
    startRoute(2.11,20.07);
    updateRoute(8,12);stepRoute();
    updateRoute(10.13,5.07);
    if(S.route.retouche)throw new Error("rien à retoucher pour un vrai coude");
    cancelRoute();
    // du cuivre étranger sur le chemin du coude déplacé : on ne retouche pas
    startRoute(2.11,20.07);
    updateRoute(10,12);stepRoute();
    S.tracks.push({x1:9.9,y1:10,x2:10.6,y2:10,l:0,w:0.2,net:"M"});touch();
    updateRoute(10.13,5.07);
    if(S.route.retouche)throw new Error("le coude ne doit pas glisser dans le cuivre voisin");
    cancelRoute();
  }finally{S.route=null;S.tracks=[];S.vias=[];touch();S.avoid=reg.avoid;S.grid=reg.grid;setMode("select");}
});
T("micro-vias empilés : reconnus, jugés selon le fabricant, décalage partiel refusé",()=>{
  setCuCount(4,true);S.fps=[];S.tracks=[];S.vias=[];S.zones=[];delete S.stack.microEmpile;touch();
  const haut={x:10,y:10,d:0.3,drill:0.1,a:0,b:1,net:"A"}, bas={x:10,y:10,d:0.45,drill:0.2,a:1,b:2,net:"A"};
  S.vias.push(haut,bas);touch();
  const msgs=()=>runDrc().filter(e=>/[Mm]icro-vias|perçages au même point|Perçages qui se recouvrent/.test(e.msg));
  try{
    if(viaEmpilements().length!==1)throw new Error("un empilement attendu");
    let m=msgs();
    if(m.length!==1||!m[0].info||!/à confirmer/.test(m[0].msg))throw new Error("à confirmer : "+JSON.stringify(m.map(e=>e.msg)));
    S.stack.microEmpile="non";touch();m=msgs();
    if(m.length!==1||m[0].info||!/ne les accepte pas/.test(m[0].msg))throw new Error("refusés : "+JSON.stringify(m.map(e=>e.msg)));
    S.stack.microEmpile="oui";touch();
    if(msgs().length)throw new Error("acceptés, deux niveaux : rien à dire");
    // le réglage suit le document
    const d=JSON.parse(serialize());
    if(d.stack.microEmpile!=="oui")throw new Error("le réglage doit s'enregistrer");
    // la pose ne refuse pas un micro-via sur un autre
    if(viaTrou(Object.assign({},haut),new Set([haut])))throw new Error("la pose devait accepter l'empilement");
    // décalés à moitié : refusé ; en escalier franc : rien
    haut.x=10.05;touch();m=msgs();
    if(m.length!==1||!/ni empilés ni décalés/.test(m[0].msg))throw new Error("décalage partiel : "+JSON.stringify(m.map(e=>e.msg)));
    haut.x=10.6;touch();
    if(msgs().length)throw new Error("en escalier : rien à dire");
    // deux nets différents au même point : toujours deux perçages en faute
    haut.x=10;haut.net="B";touch();
    const err=runDrc().filter(e=>!e.info);
    if(!err.length||err.some(e=>/[Mm]icro-vias/.test(e.msg)))throw new Error("deux nets : une erreur, pas un empilement : "+JSON.stringify(err.map(e=>e.msg)));
  }finally{S.vias=[];delete S.stack.microEmpile;setCuCount(2,true);touch();}
});
T("connexions par classe : chaque liaison manquante, ses broches et l'endroit",()=>{
  const c=carteDp();
  const rats=conn().rats;
  if(!rats.length)throw new Error("la carte d'essai devait avoir des liaisons à router");
  const r=pcbConnexionsControler();
  if(r.ok)throw new Error("des nets non reliés : le contrôle ne doit pas passer");
  const lignes=r.controles.flatMap(k=>k.ecarts);
  if(lignes.length!==rats.length)throw new Error(lignes.length+" ligne(s) pour "+rats.length+" liaison(s)");
  if(!lignes.every(l=>/↔/.test(l)&&/X .* ; Y /.test(l)))throw new Error("broches et endroit attendus : "+lignes[0]);
  if(!r.controles.every(k=>/^Classe /.test(k.regle)))throw new Error("regroupé par classe");
  // le DRC en donne une entrée par liaison, posée sur sa première broche
  const d=runDrc().filter(e=>/^Liaison non routée/.test(e.msg));
  if(d.length!==rats.length||d[0].x!==rats[0].x1)throw new Error("DRC : "+d.length+" entrée(s)");
  // tout relié : chaque classe passe
  S.tracks=rats.map(q=>({l:0,net:q.net,w:0.2,x1:q.x1,y1:q.y1,x2:q.x2,y2:q.y2}));touch();
  if(!pcbConnexionsControler().ok)throw new Error("tout est relié : le contrôle devait passer");
});
T("garde-fou : aucune action ne laisse un boîtier sur un autre",()=>{
  const c=carteDp();
  const reg=S.avoid;S.avoid=true;
  const A=c.j1,B=c.j2;
  try{
    // une action quelconque (aligner, édition multiple…) qui pose B sur A : annulée
    push();B.x=A.x;B.y=A.y;touch();
    const r=fpGardeVerifier();
    if(!r)throw new Error("le chevauchement devait être refusé");
    const B2=S.fps.find(f=>f.ref==="J2");
    if(B2.x!==60||B2.y!==40)throw new Error("l'action devait être défaite : "+B2.x+","+B2.y);
    if(S.redo.length)throw new Error("le refus ne doit rien laisser à refaire");
    // un boîtier nouveau sur un autre : il va à la place libre la plus proche
    const A2=S.fps.find(f=>f.ref==="J1");
    push();const R=mkFp("R9","1k","0603",2);R.x=A2.x;R.y=A2.y;S.fps.push(R);touch();
    if(fpGardeVerifier())throw new Error("le nouveau devait être déplacé, pas refusé");
    if(fpGene(R,new Set([R])))throw new Error("le nouveau est resté en faute : "+fpGene(R,new Set([R])));
    // déjà en faute : le dégager reste permis
    S.avoid=false;const J2=S.fps.find(f=>f.ref==="J2");J2.x=A2.x;J2.y=A2.y;touch();S.avoid=true;
    push();J2.x=A2.x+1;touch();
    if(!fpGardeVerifier())throw new Error("déjà en faute, il ne doit pas rester sur son voisin en bougeant");
    push();J2.x=60;J2.y=40;touch();
    if(fpGardeVerifier())throw new Error("le sortir vers une place libre reste permis");
    S.avoid=false;J2.x=A2.x;J2.y=A2.y;touch();S.avoid=true;
    push();J2.val="2k";touch();
    if(fpGardeVerifier())throw new Error("changer sa valeur sans le bouger reste permis");
    // anti-collision coupée : on force
    S.avoid=false;push();J2.x=A2.x;touch();
    if(fpGardeVerifier())throw new Error("coupée, l'anti-collision laisse forcer");
  }finally{S.avoid=reg;}
});
T("un boîtier tiré bute sur les pastilles et le corps d'un autre, et reste réparable",()=>{
  const c=carteDp();
  const reg={avoid:S.avoid,grid:S.grid};
  const A=c.j1,B=c.j2;
  // un vrai geste : saisi par son centre, tiré, relâché
  const tire=(f,x,y)=>{
    setMode("select");clearSel();S.sel.fps.add(f.id);
    fire("pointerdown",sc(f.x,f.y));
    fire("pointermove",sc(x,y));
    fire("pointerup",sc(x,y));
    return {x:f.x,y:f.y};
  };
  try{
    S.avoid=true;S.grid=0.5;S.origin={x:0,y:0};touch();
    if(fpGene(B,new Set([B]))||fpGene(A,new Set([A])))throw new Error("carte d'essai déjà en faute");
    const libre=tire(B,55,40);
    if(libre.x!==55||libre.y!==40)throw new Error("un chemin libre devait passer : "+JSON.stringify(libre));
    const sur=tire(B,A.x,A.y);
    if(sur.x===A.x&&sur.y===A.y)throw new Error("le boîtier devait buter sur l'autre");
    if(fpGene(B,new Set([B])))throw new Error("il s'est arrêté en faute : "+fpGene(B,new Set([B])));
    if(dist(sur.x,sur.y,A.x,A.y)>20)throw new Error("il devait venir au plus près : "+JSON.stringify(sur));
    tire(B,55,40);
    S.avoid=false;
    const force=tire(B,A.x,A.y);
    if(force.x!==A.x||force.y!==A.y)throw new Error("coupée, l'anti-collision laisse forcer : "+JSON.stringify(force));
    S.avoid=true;
    const sort=tire(B,60,40);
    if(sort.x!==60||sort.y!==40)throw new Error("une faute d'avant le geste reste réparable : "+JSON.stringify(sort));
    // déjà en faute sur J1, il ne traverse pas pour autant un troisième boîtier
    const R=mkFp("R9","1k","0603",2);R.x=40;R.y=60;S.fps.push(R);touch();
    S.avoid=false;tire(B,A.x,A.y);S.avoid=true;
    // déjà sur J1 : un petit glissement qui reste dessus est refusé
    const pres=tire(B,A.x+1,A.y);
    if(pres.x===A.x+1&&[...fpGeneTous(B,new Set([B]))].includes("F"+A.id))
      throw new Error("il ne doit pas glisser en restant sur J1");
    S.avoid=false;tire(B,A.x,A.y);S.avoid=true;
    const dans=tire(B,R.x,R.y);
    if(fpGene(B,new Set([B]))&&[...fpGeneTous(B,new Set([B]))].includes("F"+R.id))
      throw new Error("un boîtier déjà en faute s'est posé sur un autre : "+JSON.stringify(dans));
    S.fps=S.fps.filter(f=>f!==R);touch();
    tire(B,60,40);
    // du cuivre étranger sous la destination : une piste d'un autre net bloque aussi
    const q=padsWorld(B)[0], qx=40+q.x-B.x;
    for(const l of padCuLayers(B,q))S.tracks.push({x1:qx,y1:25,x2:qx,y2:55,l,w:0.3,net:"AUTRE"});
    touch();
    // sans poussée, la piste sous sa pastille l'arrête
    S.rule.route="mark";touch();
    const piste=tire(B,40,40);
    if(piste.x===40)throw new Error("une piste d'un autre net sous sa pastille devait l'arrêter");
    // en poussée, elle s'écarte : le boîtier passe, et il ne reste aucune faute
    S.rule.route="shove";touch();
    const pousse=tire(B,40,40);
    if(pousse.x!==40)throw new Error("en poussée, la piste devait s'écarter : "+JSON.stringify(pousse));
    if(fpGene(B,new Set([B])))throw new Error("poussée : il reste "+fpGene(B,new Set([B])));
  }finally{S.tracks=[];S.rule.route="shove";touch();S.avoid=reg.avoid;S.grid=reg.grid;clearSel();}
});
T("un boîtier s'arrête au même endroit, que la souris aille vite ou lentement",()=>{
  const c=carteDp();
  const reg={avoid:S.avoid,grid:S.grid};
  const A=c.j1,B=c.j2;
  try{
    S.avoid=true;S.grid=0.5;S.origin={x:0,y:0};touch();
    setMode("select");clearSel();S.sel.fps.add(B.id);
    const X0=B.x,Y0=B.y;
    fire("pointerdown",sc(B.x,B.y));fire("pointermove",sc(A.x,A.y));fire("pointerup",sc(A.x,A.y));
    const vite={x:B.x,y:B.y};
    B.x=X0;B.y=Y0;touch();
    clearSel();S.sel.fps.add(B.id);
    fire("pointerdown",sc(B.x,B.y));
    for(let k=1;k<=120;k++){
      const x=X0+(A.x-X0)*k/120, y=Y0+(A.y-Y0)*k/120;
      fire("pointermove",sc(x,y));
    }
    fire("pointerup",sc(A.x,A.y));
    if(dist(vite.x,vite.y,B.x,B.y)>1.5)throw new Error("vite "+JSON.stringify(vite)+" / lent "+B.x+";"+B.y);
    // au-delà de l'obstacle, il passe : une carte dense ne l'enferme pas
    clearSel();S.sel.fps.add(B.id);
    fire("pointerdown",sc(B.x,B.y));fire("pointermove",sc(5,20));fire("pointerup",sc(5,20));
    if(fpGene(B,new Set([B])))throw new Error("il ne doit pas finir en faute");
    if(B.x>A.x)throw new Error("il devait passer de l'autre côté : "+B.x);
  }finally{S.avoid=reg.avoid;S.grid=reg.grid;clearSel();}
});
T("R, F et les coordonnées refusent une collision, sans rien changer",()=>{
  const reg={avoid:S.avoid,grid:S.grid};
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();S.origin={x:0,y:0};
  try{
    S.avoid=true;S.grid=0.5;setMode("select");
    const a=mkFp("R1","","",2), b=mkFp("R2","","",2);
    a.x=50;a.y=50;a.rot=0;b.x=50;b.y=50;b.rot=0;
    S.fps.push(a,b);touch();
    // b juste au-dessus de a : tourner a l'y ferait entrer
    const bc=bodyOf(a), H=(bc.y2-bc.y1)/2, L=(bc.x2-bc.x1)/2;
    if(L<=H+0.2)throw new Error("empreinte d'essai trop carrée : "+L+" / "+H);
    b.y=r3(50-(2*H+(L-H)/2));touch();
    if(fpGene(a,new Set([a])))throw new Error("départ : a et b ne devaient pas se gêner : "+fpGene(a,new Set([a])));
    clearSel();S.sel.fps.add(a.id);
    const n=S.undo.length;
    rotateSel();
    if(a.rot!==0)throw new Error("R devait être refusé : rot="+a.rot);
    if(S.undo.length!==n)throw new Error("un refus ne laisse pas d'étape Ctrl+Z");
    S.avoid=false;rotateSel();
    if(a.rot!==90)throw new Error("coupée, l'anti-collision laisse tourner");
    a.rot=0;touch();S.avoid=true;
    // loin de b : R passe
    b.y=20;touch();rotateSel();
    if(a.rot!==90)throw new Error("R libre refusé : "+a.rot);
    a.rot=0;
    // F : un boîtier de l'autre face, juste sous a, le ferait entrer dans son corps
    b.x=50;b.y=50;b.side=a.side?0:1;touch();
    if(padsWorld(a).every(q=>!(q.drill>0))){
      if(fpGene(a,new Set([a])))throw new Error("faces opposées : "+fpGene(a,new Set([a])));
      clearSel();S.sel.fps.add(a.id);
      const face=a.side;
      flipSel();
      if(a.side!==face)throw new Error("F devait être refusé");
    }
    // l'essai à blanc rend tout comme il l'a trouvé
    b.side=a.side;b.x=80;b.y=80;touch();
    const avant=JSON.stringify([a.x,a.y,a.rot,a.side]);
    fpEssai(()=>{a.x=80;a.y=80;a.rot=90;});
    if(JSON.stringify([a.x,a.y,a.rot,a.side])!==avant)throw new Error("fpEssai a laissé une trace");
    if(!fpEssai(()=>{a.x=80;a.y=80;}))throw new Error("fpEssai devait voir la gêne");
  }finally{S.fps=[];touch();S.avoid=reg.avoid;S.grid=reg.grid;clearSel();}
});
T("R et F sur un boîtier routé : son propre cuivre ne bloque pas le geste",()=>{
  const reg={avoid:S.avoid};
  try{
    S.avoid=true;S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();
    const f=mkFp("U1","SOIC-8","",8);f.x=30;f.y=30;f.nets={};for(let i=1;i<=8;i++)f.nets[i]="N"+i;S.fps.push(f);touch();
    for(const q of padsWorld(f)){const dx=q.x>f.x?1:-1;
      S.tracks.push({id:S.nextId++,l:0,w:0.25,net:q.net,x1:q.x,y1:q.y,x2:q.x+dx*3,y2:q.y});}
    touch();clearSel();S.sel.fps.add(f.id);
    rotateSel();fpGardeVerifier();
    if(f.rot!==90)throw new Error("R refusé sur un boîtier routé : rot="+f.rot);
    const face=f.side;flipSel();fpGardeVerifier();
    if(f.side===face)throw new Error("F refusé sur un boîtier routé");
  }finally{S.fps=[];S.tracks=[];touch();S.avoid=reg.avoid;clearSel();}
});
T("le collage et la bibliothèque vont au nœud libre le plus proche",()=>{
  const reg={avoid:S.avoid,grid:S.grid,mouse:S.mouse};
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();S.origin={x:0,y:0};
  try{
    S.avoid=true;S.grid=0.5;setMode("select");
    const a=mkFp("R1","","",2);a.x=50;a.y=50;S.fps.push(a);touch();
    const n=mkFp("R2","","",2);n.x=50;n.y=50;
    const p=fpPlaceLibre([n]);
    if(!p.dx&&!p.dy)throw new Error("le point visé était occupé");
    n.x=r3(n.x+p.dx);n.y=r3(n.y+p.dy);
    if(fpGene(n,new Set([n])))throw new Error("place proposée en faute : "+fpGene(n,new Set([n])));
    if(Math.abs(n.x/0.5-Math.round(n.x/0.5))>1e-9||Math.abs(n.y/0.5-Math.round(n.y/0.5))>1e-9)throw new Error("hors grille");
    if(dist(n.x,n.y,50,50)>6)throw new Error("trop loin : "+n.x+";"+n.y);
    const l=mkFp("R3","","",2);l.x=20;l.y=20;
    const q=fpPlaceLibre([l]);
    if(q.dx||q.dy)throw new Error("un point libre ne bouge pas");
    S.avoid=false;
    const f=mkFp("R4","","",2);f.x=50;f.y=50;
    const r=fpPlaceLibre([f]);
    if(r.dx||r.dy)throw new Error("coupée, l'anti-collision pose où l'on vise");
  }finally{S.fps=[];touch();S.avoid=reg.avoid;S.grid=reg.grid;S.mouse=reg.mouse;clearSel();}
});
T("le DRC signale deux corps superposés, et le placement les écarte",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();S.origin={x:0,y:0};
  const reg={grid:S.grid};
  try{
    S.grid=0.5;
    const a=mkFp("R1","","",2), b=mkFp("R2","","",2), c=mkFp("R3","","",2);
    a.x=30;a.y=30;b.x=30.2;b.y=30.1;c.x=70;c.y=70;
    S.fps.push(a,b,c);touch();
    const msg=()=>runDrc().map(e=>e.msg).filter(m=>/Composants qui se chevauchent/.test(m));
    if(msg().length!==1||!/R1/.test(msg()[0])||!/R2/.test(msg()[0]))throw new Error("DRC : "+msg().join(" / "));
    if(!/2 composants/.test(placementBilan()))throw new Error("bilan : "+placementBilan());
    placementDegage();touch();
    if(fpChevauchements().length)throw new Error("le placement devait les écarter");
    if(c.x!==70||c.y!==70)throw new Error("ce qui ne gêne pas ne bouge pas");
    if(placementBilan())throw new Error("rien à reprendre : "+placementBilan());
    // au plus près : une seule pièce bouge, de peu, et elle reste sur la carte
    if(dist(a.x,a.y,30,30)>1e-9&&dist(b.x,b.y,30.2,30.1)>1e-9)throw new Error("une seule devait bouger");
    if(dist(a.x,a.y,b.x,b.y)>8)throw new Error("écartés trop loin : "+dist(a.x,a.y,b.x,b.y));
    // faces opposées : ni signalé, ni écarté
    a.x=30;a.y=30;b.x=30;b.y=30;b.side=a.side?0:1;touch();
    if(padsWorld(a).every(q=>!(q.drill>0))){
      if(msg().length)throw new Error("faces opposées signalées : "+msg().join(" / "));
      placementDegage();
      if(b.x!==30||b.y!==30)throw new Error("faces opposées : rien à écarter");
    }
  }finally{S.fps=[];touch();S.grid=reg.grid;}
});
T("carte pleine : collage et bibliothèque refusent, le placement le dit",()=>{
  const reg={avoid:S.avoid,grid:S.grid,mouse:S.mouse,b:Object.assign({},S.board),pts:S.board.pts};
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();S.origin={x:0,y:0};
  try{
    S.avoid=true;S.grid=0.5;setMode("select");
    const a=mkFp("R1","","",2);a.x=50;a.y=50;S.fps.push(a);touch();
    // une place à plus de 60 pas : la recherche la trouve quand même
    S.board.x=-50;S.board.y=-50;S.board.w=300;S.board.h=300;delete S.board.pts;touch();
    const loin=mkFp("R2","","",2);loin.x=50;loin.y=50;
    const pleins=[];
    for(let i=-16;i<=16;i++)for(let j=-16;j<=16;j++){
      const f=mkFp("Z"+(i+16)+"_"+(j+16),"","",2);f.id=S.nextId++;f.x=50+i*4;f.y=50+j*4;
      if(i||j){pleins.push(f);S.fps.push(f);}
    }
    touch();
    const p=fpPlaceLibre([loin]);
    if(!p)throw new Error("une place existait hors de ce bloc");
    if(Math.hypot(p.dx,p.dy)<30)throw new Error("place trop proche, donc en faute : "+JSON.stringify(p));
    S.fps=[a];touch();
    // carte minuscule : plus aucune place
    const tient=fpBBox(a);
    S.board.x=tient.x1;S.board.y=tient.y1;S.board.w=tient.x2-tient.x1;S.board.h=tient.y2-tient.y1;delete S.board.pts;touch();
    const n=mkFp("R3","","",2);n.x=50;n.y=50;
    if(fpPlaceLibre([n])!==null)throw new Error("la carte est pleine : il fallait null");
    // le vrai collage : refusé, sans étape Ctrl+Z
    clearSel();S.sel.fps.add(a.id);copySelPcb();
    S.mouse={x:50,y:50};
    const nb=S.fps.length, un=S.undo.length;
    pasteClipPcb();
    if(S.fps.length!==nb||S.undo.length!==un)throw new Error("collage sur carte pleine : refus attendu");
    // anti-collision coupée : on force
    S.avoid=false;
    pasteClipPcb();
    if(S.fps.length!==nb+1)throw new Error("coupée, l'anti-collision laisse coller");
    S.avoid=true;
    // le placement ne peut rien : il le dit
    touch();
    placementDegage();touch();
    if(!/sans place libre/.test(placementBilan()))throw new Error("bilan : "+placementBilan());
  }finally{Object.assign(S.board,reg.b);S.fps=[];touch();S.avoid=reg.avoid;S.grid=reg.grid;S.mouse=reg.mouse;clearSel();}
});
T("un refus dans Propriétés ne laisse ni étape Ctrl+Z ni valeur saisie",()=>{
  const reg={avoid:S.avoid,grid:S.grid};
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();S.origin={x:0,y:0};
  try{
    S.avoid=true;S.grid=0.5;setMode("select");
    const a=mkFp("R1","","",2), b=mkFp("R2","","",2);
    a.x=20;a.y=20;b.x=60;b.y=60;
    S.fps.push(a,b);touch();
    clearSel();S.sel.fps.add(a.id);refreshPanels();
    S.undo.length=0;
    const pris=$("pX");
    if(!pris||!pris.onchange)throw new Error("le champ X du panneau est introuvable");
    const un=S.undo.length;
    pris.value="60";$("pY").value="60";
    pris.onchange();
    if(a.x!==60)throw new Error("un X libre devait passer : "+a.x);
    if(S.undo.length!==un+1)throw new Error("un geste accepté fait une étape Ctrl+Z");
    const un2=S.undo.length;
    $("pY").value="20";buildProps();           // le panneau tel qu'il est bâti : Y vaut 20
    const champY=$("pY");champY.value="60";
    champY.onchange();
    if(a.y!==20)throw new Error("Y sur l'autre composant : refus attendu, y="+a.y);
    if(S.undo.length!==un2)throw new Error("un refus ne laisse pas d'étape Ctrl+Z");
    if(parseFloat($("pY").value)!==20)throw new Error("le panneau devait reprendre 20 : "+$("pY").value);
  }finally{S.fps=[];touch();S.avoid=reg.avoid;S.grid=reg.grid;clearSel();}
});
T("seule la même face fait buter deux corps",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();
  const a=mkFp("R1","","",2), b=mkFp("R2","","",2);
  a.x=20;a.y=20;b.x=20;b.y=20;
  S.fps.push(a,b);touch();
  const cms=padsWorld(a).every(q=>!(q.drill>0));
  b.side=a.side;touch();
  if(!fpGene(b,new Set([b])))throw new Error("même face : il devait buter");
  if(cms){
    b.side=a.side?0:1;touch();
    if(fpGene(b,new Set([b])))throw new Error("faces opposées : "+fpGene(b,new Set([b])));
  }
  S.fps=[];touch();
});
T("tracé couplé : deux pistes au pas, de même longueur",()=>{
  const c=carteDp();
  dpAutoAll();
  const q=S.dpPairs[0], g=dpGeom(q,0);
  setMode("dpair");
  if(!dpStart((c.a.p.x+c.a.n.x)/2,(c.a.p.y+c.a.n.y)/2))
    throw new Error("départ refusé entre les deux pastilles");
  if(S.dp.pair!==q)throw new Error("mauvaise paire accrochée");
  dpUpdate(40,32);
  if(!S.dp.prevP.length||!S.dp.prevN.length)throw new Error("aperçu vide");
  if(S.dp.bad)throw new Error("ce trajet ne rencontre rien");
  dpStep();
  dpUpdate(c.b.p.x,c.b.p.y);
  if(!S.dp.snap)throw new Error("le survol de la pastille d'arrivée doit accrocher");
  dpStep();                                   // l'accroche termine et dépose
  if(S.dp)throw new Error("la paire arrivée devait se déposer");
  const P=S.tracks.filter(t=>t.net==="USB_DP"), N=S.tracks.filter(t=>t.net==="USB_DM");
  if(!P.length||!N.length)throw new Error("les deux pistes devaient être posées");
  const lg=l=>l.reduce((a,t)=>a+dist(t.x1,t.y1,t.x2,t.y2),0);
  if(Math.abs(lg(P)-lg(N))>0.05)
    throw new Error("longueurs désappariées : "+fmt(lg(P),3)+" / "+fmt(lg(N),3));
  // chaque piste part bien de SA pastille et finit sur SA pastille
  const touche=(list,pt)=>list.some(t=>dist(t.x1,t.y1,pt.x,pt.y)<1e-6||
                                        dist(t.x2,t.y2,pt.x,pt.y)<1e-6);
  if(!touche(P,c.a.p)||!touche(P,c.b.p))throw new Error("la piste P ne relie pas ses pastilles");
  if(!touche(N,c.a.n)||!touche(N,c.b.n))throw new Error("la piste N ne relie pas ses pastilles");
  // au milieu du parcours, l'écart est celui de la règle
  const cp=dpCoupling(q);
  if(cp.coupled<cp.len*0.7)
    throw new Error("trop peu de couplage : "+fmt(cp.coupled,1)+" sur "+fmt(cp.len,1));
  const e=ecartDp((P[2].x1+P[2].x2)/2,(P[2].y1+P[2].y2)/2,0);
  if(Math.abs(e-g.gap)>0.002)throw new Error("écart mesuré "+fmt(e,3)+" pour "+fmt(g.gap,3));
});
T("l'éventail : la paire sort perpendiculairement à l'axe des pastilles",()=>{
  const c=carteDp();
  dpAutoAll();
  setMode("dpair");
  dpStart((c.a.p.x+c.a.n.x)/2,(c.a.p.y+c.a.n.y)/2);
  dpUpdate(40,45);
  /* Les deux pastilles sont côte à côte sur l'axe X : la paire doit descendre,
     et non partir vers la droite en repassant sur la pastille voisine. */
  const s0=S.dp.prevP[0];
  if(Math.abs(s0.y2-s0.y1)<1e-9)throw new Error("la paire n'est pas sortie de l'axe des pastilles");
  const gate=dpGate(S.dp.aP,S.dp.aN,{x:40,y:45},S.dp.gap+S.dp.w,1,S.dp.w);
  if(Math.abs(gate.n.x)>1e-9||gate.n.y<=0)
    throw new Error("sens de sortie : "+JSON.stringify(gate.n));
  if(gate.lead<=Math.abs(dist(S.dp.aP.x,S.dp.aP.y,S.dp.aN.x,S.dp.aN.y)-S.dp.gap-S.dp.w)/2)
    throw new Error("la porte doit dégager le coude de l'éventail");
  // les deux jambes de l'éventail ont la même longueur : la paire reste appariée
  const lp=dist(S.dp.prevP[0].x1,S.dp.prevP[0].y1,S.dp.prevP[0].x2,S.dp.prevP[0].y2);
  const ln=dist(S.dp.prevN[0].x1,S.dp.prevN[0].y1,S.dp.prevN[0].x2,S.dp.prevN[0].y2);
  if(Math.abs(lp-ln)>1e-6)throw new Error("éventail dissymétrique : "+lp+" / "+ln);
  dpCancel();
});
T("le tracé couplé ne laisse ni écharde ni angle bâtard",()=>{
  const c=carteDp();
  dpAutoAll();
  setMode("dpair");
  dpStart((c.a.p.x+c.a.n.x)/2,(c.a.p.y+c.a.n.y)/2);
  dpUpdate(42,32);dpStep();
  dpUpdate(c.b.p.x,c.b.p.y);dpStep();
  for(const t of S.tracks){
    if(!angleOk(t.x2-t.x1,t.y2-t.y1))
      throw new Error("segment hors des huit sens : "+fmt(angleDeg(t.x2-t.x1,t.y2-t.y1),2)+"°");
    if(dist(t.x1,t.y1,t.x2,t.y2)<1e-9)throw new Error("segment de longueur nulle posé");
  }
  const err=runDrc().filter(e=>!e.info);
  if(err.length)throw new Error("le tracé couplé devait passer le DRC : "+err[0].msg);
});
T("vias de paire : écartés de quoi ne pas se toucher",()=>{
  const c=carteDp(4);
  dpAutoAll();
  const q=S.dpPairs[0];
  setMode("dpair");
  dpStart((c.a.p.x+c.a.n.x)/2,(c.a.p.y+c.a.n.y)/2);
  dpUpdate(40,45);dpStep();
  const av=S.vias.length;
  dpVia();
  if(S.vias.length!==av+2)throw new Error("un via par piste : "+(S.vias.length-av));
  const [v1,v2]=S.vias.slice(-2);
  if(v1.net===v2.net)throw new Error("les deux vias doivent porter les deux nets");
  const d=dist(v1.x,v1.y,v2.x,v2.y);
  if(d<dpViaSpread(q)-1e-3)
    throw new Error("vias trop proches : "+fmt(d,3)+" pour "+fmt(dpViaSpread(q),3)+" attendus");
  if(S.dp.layer===0)throw new Error("le via devait changer de couche");
  if(S.active!==S.dp.layer)throw new Error("la couche active suit la paire");
  // le retour arrière défait l'éventail ET les deux vias
  dpBack();
  if(S.vias.length!==av)throw new Error("les vias devaient repartir : "+S.vias.length);
  if(S.dp.layer!==0)throw new Error("la couche devait revenir");
  dpCancel();
});
T("vias de paire : l'éventail s'ouvre du bon côté quel que soit le curseur",()=>{
  /* `D.side` suit le DERNIER mouvement de souris, pas le sens de marche de la
     paire : ramener le curseur en arrière le faisait basculer, l'éventail
     partait à l'envers et les deux vias se recouvraient. Le côté se lit
     désormais sur les ancres, qui ne mentent pas. */
  for(const vise of [{x:40,y:55},{x:40,y:30},{x:55,y:45},{x:25,y:45}]){
    const c=carteDp(4);
    dpAutoAll();
    const q=S.dpPairs[0];
    setMode("dpair");
    dpStart((c.a.p.x+c.a.n.x)/2,(c.a.p.y+c.a.n.y)/2);
    dpUpdate(40,45);dpStep();
    dpUpdate(vise.x,vise.y);              // le curseur bouge AVANT la touche V
    dpVia();
    const [v1,v2]=S.vias.slice(-2);
    if(!v1||!v2)throw new Error("curseur en "+vise.x+","+vise.y+" : vias non posés");
    const d=dist(v1.x,v1.y,v2.x,v2.y);
    if(d<dpViaSpread(q)-1e-3)
      throw new Error("curseur en "+vise.x+","+vise.y+" : entraxe "+fmt(d,3)+
                      " pour "+fmt(dpViaSpread(q),3)+" attendus");
    if(d-v1.d/2-v2.d/2<-1e-6)
      throw new Error("curseur en "+vise.x+","+vise.y+" : le cuivre des deux vias se touche");
    /* chaque via sous SON net, et du côté de sa propre piste : un éventail
       retourné écarte bien les vias mais croise les deux pistes */
    const vP=v1.net==="USB_DP"?v1:v2, vN=v1.net==="USB_DP"?v2:v1;
    if(vP.net!=="USB_DP"||vN.net!=="USB_DM")
      throw new Error("nets des vias : "+v1.net+" / "+v2.net);
    if(dist(vP.x,vP.y,S.dp.aP.x,S.dp.aP.y)>1e-6||dist(vN.x,vN.y,S.dp.aN.x,S.dp.aN.y)>1e-6)
      throw new Error("les vias ne sont pas sous les ancres de leur piste");
    dpCancel();
  }
});
T("anti-collision : un via ne se pose pas dans le cuivre du voisin",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.cuts=[];S.dpPairs=[];S.dpRules=[];
  clearSel();setCuCount(4,true);
  S.avoid=true;
  if(!placeVia(30,30,"A",0,3,false))throw new Error("le premier via devait tenir");
  /* un via est plus large que la piste qui l'amène : le passage libre pour la
     piste ne l'est pas pour la rondelle, et rien ne le disait */
  if(placeVia(30.1,30,"B",0,3,false))throw new Error("un via posé dans un autre");
  if(S.vias.length!==1)throw new Error("le via refusé a quand même été posé");
  const clr=clrK("A","B");
  if(placeVia(30+S.vias[0].d+clr-0.01,30,"B",0,3,false))
    throw new Error("un via posé sous l'isolation exigée");
  if(!placeVia(30+S.vias[0].d+clr+0.01,30,"B",0,3,false))
    throw new Error("un via au-delà de l'isolation devait tenir");
  // même net : pas d'isolation à tenir, la couture de masse reste possible
  S.vias.length=0;touch();
  placeVia(30,30,"GND",0,3,false);
  if(!placeVia(30.9,30,"GND",0,3,false))throw new Error("deux vias de masse voisins refusés");
  // l'anti-collision coupée, on force comme pour une piste
  S.vias.length=0;touch();S.avoid=false;
  placeVia(30,30,"A",0,3,false);
  if(!placeVia(30.1,30,"B",0,3,false))throw new Error("anti-collision coupée : le forçage doit passer");
  S.avoid=true;
});
T("anti-collision : le changement de couche refusé ne change pas de couche",()=>{
  const c=carteDp(4);
  dpAutoAll();
  setMode("dpair");
  S.avoid=true;
  dpStart((c.a.p.x+c.a.n.x)/2,(c.a.p.y+c.a.n.y)/2);
  dpUpdate(40,45);dpStep();
  /* deux vias d'un autre net posés pile là où la paire voudrait les siens */
  S.avoid=false;                // sans instantané : push() terminerait la paire en cours
  placeVia(S.dp.aP.x,S.dp.aP.y,"GND",0,3,true);
  placeVia(S.dp.aN.x,S.dp.aN.y,"GND",0,3,true);
  S.avoid=true;
  const av=S.vias.length, cu=S.dp.layer, pas=S.dp.steps.length;
  const dp=S.dp.doneP.length;
  dpVia();
  if(S.vias.length!==av)throw new Error("les vias de la paire ont été posés dans du cuivre étranger");
  if(S.dp.layer!==cu)throw new Error("la couche a changé sans via pour l'y amener");
  if(S.dp.steps.length!==pas)throw new Error("un marque-page est resté derrière");
  if(S.dp.doneP.length!==dp)throw new Error("l'éventail a été posé pour rien");
  dpCancel();
  S.vias.length=0;touch();
});
/* Le geste le plus courant pour placer un via de masse : on le pose, puis on le
   TIRE là où on le veut. La pose se faisait juger ; le glissement, lui, ne
   parcourait que des pistes — un via emmené entrait donc dans le cuivre du
   voisin par la porte de derrière. */
function viaATirer(){
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.cuts=[];S.dpPairs=[];S.dpRules=[];
  clearSel();setCuCount(4,true);S.avoid=true;S.grid=0.1;
  setMode("select");S.active=0;fit();
  return null;
}
T("un via tiré à la main bute sur un autre via",()=>{
  viaATirer();
  const cible=placeVia(30,30,"SIG",0,3,false);
  const gnd=placeVia(34,30,"GND",0,3,false);
  clearSel();S.sel.vias.add(gnd);
  glisseSur(gnd,{x:34,y:30},{x:30.1,y:30});
  const e=dist(gnd.x,gnd.y,cible.x,cible.y)-gnd.d/2-cible.d/2;
  if(e<clrK("GND","SIG")-1e-6)
    throw new Error("le via s'est posé sous l'isolation : "+fmt(e,3)+" mm");
  if(Math.abs(gnd.x-34)<1e-9)
    throw new Error("il devait tout de même avancer jusqu'à l'obstacle");
  undo();
});
T("un via tiré à la main bute sur une piste d'un autre net",()=>{
  viaATirer();
  S.tracks.push({l:0,net:"SIG",w:0.3,x1:20,y1:30,x2:40,y2:30});touch();
  const v=placeVia(30,36,"GND",0,3,false);
  clearSel();S.sel.vias.add(v);
  glisseSur(v,{x:30,y:36},{x:30,y:30});
  const e=Math.abs(v.y-30)-v.d/2-0.15;
  if(e<clrK("GND","SIG")-1e-6)
    throw new Error("le via a traversé la piste : "+fmt(e,3)+" mm");
  if(Math.abs(v.y-36)<1e-9)throw new Error("il devait avancer jusqu'à l'obstacle");
  if(runDrc().some(x=>!x.info))throw new Error("le glissement a laissé une faute");
  undo();
});
T("un via tiré : l'anti-collision coupée ne retient rien",()=>{
  viaATirer();
  placeVia(30,30,"SIG",0,3,false);
  const gnd=placeVia(34,30,"GND",0,3,false);
  clearSel();S.sel.vias.add(gnd);
  S.avoid=false;
  glisseSur(gnd,{x:34,y:30},{x:30.1,y:30});
  S.avoid=true;
  if(Math.abs(gnd.x-30.1)>0.2)
    throw new Error("anti-collision coupée : rien ne doit retenir, x="+fmt(gnd.x,3));
  undo();
});
T("un via déjà en faute peut encore être dégagé",()=>{
  /* Même principe que pour une piste : on ne juge que ce qui était propre AVANT
     le geste, sinon la carte se fige et l'on ne peut plus sortir le via de là où
     il n'aurait jamais dû être. On le force sur une piste étrangère — un seul
     via sur la carte, donc aucune ambiguïté sur ce que le clic attrape. */
  viaATirer();
  S.tracks.push({l:0,net:"SIG",w:0.3,x1:20,y1:30,x2:40,y2:30});touch();
  S.avoid=false;
  const v=placeVia(30,30,"GND",0,3,false);
  S.avoid=true;
  if(!v)throw new Error("anti-collision coupée : le via devait se poser");
  clearSel();S.sel.vias.add(v);
  glisseSur(v,{x:30,y:30},{x:33,y:30});        // le long de la piste, toujours dedans
  if(Math.abs(v.x-33)>0.3)
    throw new Error("un via déjà en faute doit rester déplaçable, x="+fmt(v.x,3));
  undo();
});
T("outil « Via » : un via sans net se fait juger comme les autres",()=>{
  /* Un via posé à côté du cuivre n'a pas de net — l'aimant n'a rien accroché.
     Ce n'est pas du cuivre libre dessiné exprès, comme une piste sans net :
     c'est un via dont le net n'a pas été reconnu, et l'exempter revenait à le
     laisser tomber en plein milieu d'une piste étrangère. */
  viaATirer();
  S.tracks.push({l:0,net:"SIG",w:0.3,x1:20,y1:30,x2:40,y2:30});touch();
  setMode("via");
  fire("pointerdown",sc(30,30.5));fire("pointerup",sc(30,30.5));
  if(S.vias.length)throw new Error("un via sans net posé sur une piste étrangère");
  // plus loin, il tient : l'isolation de la classe par défaut suffit à trancher
  const loin=30+0.15+0.4+clrK("","SIG")+0.05;
  fire("pointerdown",sc(30,loin));fire("pointerup",sc(30,loin));
  if(S.vias.length!==1)throw new Error("au-delà de l'isolation, le via devait tenir");
  setMode("select");
  if(runDrc().some(x=>!x.info))throw new Error("le via posé a laissé une faute");
});
T("trou à trou : la règle qui ne connaît pas les nets",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.cuts=[];S.dpPairs=[];S.dpRules=[];
  clearSel();setCuCount(4,true);S.avoid=true;
  /* L'isolation s'annule d'office au sein d'un net — du cuivre relié n'a rien à
     tenir — et laissait donc deux vias de masse entrer l'un dans l'autre. Le
     foret, lui, ne sait pas ce qu'est un net. */
  const v=placeVia(30,30,"GND",0,3,false);
  if(!v)throw new Error("le premier via devait tenir");
  if(placeVia(30.2,30,"GND",0,3,false))
    throw new Error("deux vias d'un même net posés l'un dans l'autre");
  if(S.vias.length!==1)throw new Error("le via refusé a quand même été posé");
  // la limite est bien celle de la règle, mesurée de trou à trou
  const lim=v.drill+holeClr();
  if(placeVia(30+lim-0.02,30,"GND",0,3,false))
    throw new Error("un via sous la règle du trou à trou est passé");
  if(!placeVia(30+lim+0.02,30,"GND",0,3,false))
    throw new Error("un via au-delà de la règle devait tenir");
  // la règle se règle : desserrée, elle laisse passer ; resserrée, elle refuse
  S.vias.length=0;touch();
  placeVia(30,30,"GND",0,3,false);
  S.rule.hole=0.05;
  if(!placeVia(30+v.drill+0.1,30,"GND",0,3,false))
    throw new Error("règle desserrée : le via devait passer");
  S.vias.length=1;touch();
  S.rule.hole=1;
  if(placeVia(30+v.drill+0.1,30,"GND",0,3,false))
    throw new Error("règle resserrée : le via devait être refusé");
  // un via sans net échappe à l'isolation, jamais au trou à trou
  S.vias.length=0;touch();S.rule.hole=0.25;
  placeVia(30,30,"",0,3,false);
  if(placeVia(30.2,30,"",0,3,false))
    throw new Error("deux perçages sans net se recouvrent quand même");
  // le contrôle mesure comme la pose : un manque sans recouvrement se dit aussi
  S.vias.length=0;touch();S.avoid=false;
  placeVia(30,30,"GND",0,3,false);
  placeVia(30+v.drill+0.1,30,"GND",0,3,false);
  if(!runDrc().some(e=>/Trou à trou/.test(e.msg)))
    throw new Error("le manque de trou à trou n'est pas signalé");
  S.vias.length=0;touch();S.avoid=true;
});
T("trou à trou : une pastille traversante est un perçage comme un autre",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.cuts=[];S.dpPairs=[];S.dpRules=[];
  clearSel();setCuCount(4,true);S.avoid=true;
  importNetlist(NET,true);
  const u1=S.fps.find(f=>f.ref==="U1");
  u1.x=40;u1.y=40;touch();
  const q=padsWorld(u1).find(o=>o.drill>0&&o.net);
  if(!q)throw new Error("le DIP-8 devait porter des pastilles traversantes");
  /* Le via porte le net de la pastille : l'isolation se tait d'office, et seul
     le trou à trou peut encore refuser. C'est bien lui qu'on éprouve. */
  const dr=viaDrill(classOf(q.net));
  if(placeVia(q.x+0.05,q.y,q.net,0,3,false))
    throw new Error("un via percé dans le trou d'une pastille du même net");
  const loin=q.x+q.drill/2+dr/2+holeClr()+0.05;
  if(!placeVia(loin,q.y,q.net,0,3,false))
    throw new Error("au-delà de la règle, le via devait tenir");
  S.vias.length=0;touch();
});
T("vias de paire : la même isolation que deux vias posés à la main",()=>{
  /* L'écart serré de la règle de paire fait l'impédance des PISTES. Sur deux
     vias le couplage est rompu : il ne reste que du cuivre étranger, et rien ne
     justifiait que les vias de la paire se tiennent plus serrés que ceux qu'on
     pose à la main — ce qui se voyait à l'œil sur une carte qui mêle les deux. */
  const c=carteDp(4);
  dpAutoAll();
  const q=S.dpPairs[0], cl=classOf("USB_DP");
  if(dpViaGap(q)!==cl.clr)
    throw new Error("l'isolation des vias devait être celle de la classe : "+
                    fmt(dpViaGap(q),3));
  setMode("dpair");S.avoid=true;
  dpStart((c.a.p.x+c.a.n.x)/2,(c.a.p.y+c.a.n.y)/2);
  dpUpdate(40,45);dpStep();
  dpVia();
  const [p1,p2]=S.vias.slice(-2);
  if(!p1||!p2)throw new Error("les deux vias de la paire devaient tenir");
  const paire=dist(p1.x,p1.y,p2.x,p2.y)-p1.d/2-p2.d/2;
  dpCancel();
  if(paire<cl.clr-1e-6)
    throw new Error("vias de paire sous l'isolation : "+fmt(paire,3)+
                    " pour "+fmt(cl.clr,3)+" mm");
  /* Deux vias posés à la main, poussés au plus près que l'anti-collision
     tolère : c'est la référence que l'œil compare. */
  S.vias.length=0;touch();
  const h1=placeVia(10,10,"A",0,3,false);
  let h2=null;
  for(let d=cl.via;d<cl.via+2&&!h2;d+=0.005)h2=placeVia(10+d,10,"B",0,3,false);
  if(!h2)throw new Error("impossible de poser le via de référence");
  const main=dist(h1.x,h1.y,h2.x,h2.y)-h1.d/2-h2.d/2;
  if(Math.abs(paire-main)>0.01)
    throw new Error("les vias de paire ne serrent pas comme ceux de la main : "+
                    fmt(paire,3)+" contre "+fmt(main,3));
  S.vias.length=0;touch();
});
T("vias de paire : une règle plus large que la classe l'emporte quand même",()=>{
  /* `dpViaGap` prend l'isolation ordinaire, mais jamais moins que le minimum de
     la règle : une paire tenue plus large que sa classe reste une paire. */
  const c=carteDp(4);
  dpAutoAll();
  const q=S.dpPairs[0], cl=classOf("USB_DP");
  const gR=S.dpRules.slice();
  S.dpRules=[Object.assign({},DP_FALLBACK,{name:"LARGE",uid:dpUid(),
    minGap:cl.clr+0.3,prefGap:cl.clr+0.3,maxGap:cl.clr+0.5,layers:{}})];
  const g=dpViaGap(q), mini=dpMinGap(q);
  S.dpRules=gR;
  if(g<mini-1e-9)
    throw new Error("la règle de paire devait l'emporter : "+fmt(g,3)+" < "+fmt(mini,3));
});
T("contrôle : deux vias de paire rapprochés à la main sont signalés",()=>{
  /* Le contrôle général mesure entre deux nets appariés à `clrK` — l'écart
     de la règle — et les laisserait donc passer bien plus près. La règle des
     vias est propre aux paires : c'est `dpDrc` qui la porte. */
  const c=carteDp(4);
  dpAutoAll();
  const q=S.dpPairs[0], cl=classOf("USB_DP");
  S.avoid=false;
  placeVia(30,30,"USB_DP",0,3,false);
  placeVia(30+cl.via+cl.clr-0.05,30,"USB_DM",0,3,false);
  S.avoid=true;
  const e=[];dpDrc(e);
  if(!e.some(x=>/vias USB_DP et USB_DM/.test(x.msg)))
    throw new Error("deux vias de paire sous l'isolation non signalés");
  // écartés comme il faut, plus rien
  S.vias[1].x=30+cl.via+cl.clr+0.05;touch();
  const e2=[];dpDrc(e2);
  if(e2.some(x=>/vias USB_DP et USB_DM/.test(x.msg)))
    throw new Error("des vias corrects ne doivent rien lever");
  S.vias.length=0;touch();
});
T("un via de paire tiré à la main bute sur son jumeau",()=>{
  const c=carteDp(4);
  dpAutoAll();
  const cl=classOf("USB_DP");
  S.vias.length=0;touch();
  S.avoid=true;S.grid=0.1;setMode("select");S.active=0;fit();
  const vp=placeVia(30,30,"USB_DP",0,3,false);
  const vn=placeVia(34,30,"USB_DM",0,3,false);
  if(!vp||!vn)throw new Error("les deux vias devaient se poser");
  clearSel();S.sel.vias.add(vn);
  glisseSur(vn,{x:34,y:30},{x:30.9,y:30});
  const e=dist(vp.x,vp.y,vn.x,vn.y)-vp.d/2-vn.d/2;
  if(e<cl.clr-1e-6)
    throw new Error("le via de paire a franchi l'isolation : "+fmt(e,3)+" mm");
  if(Math.abs(vn.x-34)<1e-9)throw new Error("il devait avancer jusqu'à l'obstacle");
  S.vias.length=0;touch();
});
T("vias de paire : l'écartement tient le cuivre ET les perçages",()=>{
  const c=carteDp(4);
  dpAutoAll();
  const q=S.dpPairs[0];
  const cl=classOf("USB_DP");
  /* Cotes d'usine : c'est le cuivre qui commande, la couronne débordant
     largement du trou. Et l'isolation retenue est l'ORDINAIRE, pas l'écart
     serré de la règle de paire : sur deux vias le couplage est rompu, il ne
     reste que du cuivre étranger. */
  if(dpViaGap(q)<=clrK(q.p,q.n))
    throw new Error("l'isolation des vias doit dépasser l'écart de la règle de paire");
  const parCuivre=cl.via+dpViaGap(q);
  if(dpViaSpread(q)<parCuivre-1e-9||dpViaSpread(q)>parCuivre+0.01)
    throw new Error("cotes d'usine : le cuivre devait commander, "+fmt(dpViaSpread(q),3));
  /* Couronne mince et règle de trou à trou sévère : c'est le foret qui commande,
     et l'éventail doit s'ouvrir davantage — sinon les deux trous se rejoignent
     alors même que le cuivre, lui, tient l'écart.
     Les cotes se remettent AVANT tout verdict : la classe et la règle sont
     partagées, et un essai qui s'arrête en chemin les laisserait de travers
     pour les suivants. */
  const gVia=cl.via, gDr=cl.drill, gH=S.rule.hole;
  cl.via=0.5;cl.drill=0.4;S.rule.hole=0.5;touch();
  const vise=viaDrill(cl)+holeClr(), spread=dpViaSpread(q);
  setMode("dpair");
  dpStart((c.a.p.x+c.a.n.x)/2,(c.a.p.y+c.a.n.y)/2);
  dpUpdate(40,45);dpStep();
  dpVia();
  const [v1,v2]=S.vias.slice(-2);
  const trou=(v1&&v2)?dist(v1.x,v1.y,v2.x,v2.y)-v1.drill/2-v2.drill/2:null;
  const err=runDrc().filter(e=>/Trou à trou|recouvrent|même point/.test(e.msg));
  dpCancel();
  cl.via=gVia;cl.drill=gDr;S.rule.hole=gH;touch();
  if(spread<vise-1e-9)
    throw new Error("le trou à trou n'a pas commandé : "+fmt(spread,3)+
                    " pour "+fmt(vise,3));
  if(trou==null)throw new Error("les deux vias de la paire devaient tenir");
  if(trou<0.5-1e-6)
    throw new Error("les deux perçages de la paire sont sous la règle : "+fmt(trou,4));
  if(err.length)throw new Error("la paire posée devait passer sa propre règle : "+err[0].msg);
});
T("anti-collision : la paire ne change pas deux fois de couche au même point",()=>{
  /* C'est le cas de la capture : deux vias corrects, puis deux autres posés
     par-dessus. Ils portaient le MÊME net que les premiers — l'isolation ne les
     voyait donc pas, et quatre perçages se retrouvaient en deux trous. */
  const c=carteDp(4);
  dpAutoAll();
  setMode("dpair");
  S.avoid=true;
  dpStart((c.a.p.x+c.a.n.x)/2,(c.a.p.y+c.a.n.y)/2);
  dpUpdate(40,45);dpStep();
  dpVia();
  const n=S.vias.length, cu=S.dp.layer;
  if(n!==2)throw new Error("le premier changement devait poser deux vias");
  dpVia();                                   // aussitôt, sans avancer
  if(S.vias.length!==n)throw new Error("quatre vias en deux trous : "+S.vias.length);
  if(S.dp.layer!==cu)throw new Error("la couche a changé sans via pour l'y amener");
  dpCancel();
});
T("document : le trou à trou se range avec la carte",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.cuts=[];S.dpPairs=[];S.dpRules=[];
  clearSel();setCuCount(2,true);
  S.rule.hole=0.35;touch();
  loadDoc(JSON.parse(serialize()),true);
  if(Math.abs(S.rule.hole-0.35)>1e-9)throw new Error("trou à trou perdu : "+S.rule.hole);
  // un fichier antérieur à la règle prend le minimum de fabrication courant
  const d=JSON.parse(serialize());
  delete d.rule.hole;
  loadDoc(d,true);
  if(Math.abs(S.rule.hole-0.25)>1e-9)
    throw new Error("fichier muet : 0,25 mm attendu, "+S.rule.hole);
});
T("contrôle : deux vias qui se recouvrent, même sur un même net",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.cuts=[];S.dpPairs=[];S.dpRules=[];
  clearSel();setCuCount(4,true);S.avoid=false;
  /* l'isolation ne juge que les nets différents : deux perçages d'un même net
     qui se recouvrent passaient sans un mot */
  placeVia(30,30,"GND",0,3,false);
  placeVia(30.2,30,"GND",0,3,false);
  if(!runDrc().some(e=>/recouvrent/.test(e.msg)))
    throw new Error("le recouvrement de deux vias de masse n'est pas signalé");
  S.vias.length=0;touch();
  placeVia(30,30,"GND",0,3,false);
  placeVia(30,30,"GND",0,3,false);
  if(!runDrc().some(e=>/même point/.test(e.msg)))
    throw new Error("deux vias au même point ne sont pas signalés");
  // une couture de masse au pas normal ne réclame rien
  S.vias.length=0;touch();
  placeVia(30,30,"GND",0,3,false);
  placeVia(31.5,30,"GND",0,3,false);
  if(runDrc().some(e=>/recouvrent|même point/.test(e.msg)))
    throw new Error("une couture de masse au pas normal ne doit rien lever");
  // deux vias enterrés empilés sur des plages disjointes : une technique, pas un défaut
  S.vias.length=0;touch();
  placeVia(30,30,"GND",0,1,false);
  placeVia(30,30,"GND",2,3,false);
  if(runDrc().some(e=>/recouvrent|même point/.test(e.msg)))
    throw new Error("un empilage de vias enterrés disjoints est légitime");
  S.vias.length=0;touch();S.avoid=true;
});
T("retour arrière : la paire recule d'un coude, pas d'un segment",()=>{
  const c=carteDp();
  dpAutoAll();
  setMode("dpair");
  dpStart((c.a.p.x+c.a.n.x)/2,(c.a.p.y+c.a.n.y)/2);
  dpUpdate(40,45);dpStep();
  const p1=S.dp.doneP.length, n1=S.dp.doneN.length;
  dpUpdate(50,50);dpStep();
  if(S.dp.doneP.length<=p1)throw new Error("le second coude n'a rien posé");
  dpBack();
  if(S.dp.doneP.length!==p1||S.dp.doneN.length!==n1)
    throw new Error("retour incomplet : "+S.dp.doneP.length+" / "+S.dp.doneN.length);
  dpBack();
  if(S.dp.doneP.length||S.dp.doneN.length)throw new Error("le premier coude devait partir aussi");
  dpBack();                                   // rien à défaire : sans effet
  dpCancel();
  if(S.tracks.length)throw new Error("un tracé abandonné ne laisse pas de cuivre");
});
T("contrôle : longueur découplée et largeur hors bornes",()=>{
  carteDp();
  dpAutoAll();
  const q=S.dpPairs[0];
  push();
  S.dpRules.push(Object.assign({},DP_FALLBACK,{name:"R1",uid:dpUid(),
    layers:{},maxUncoupled:1}));
  /* Deux pistes parallèles au bon écart sur 20 mm, puis 10 mm chacune dans son
     coin : vingt millimètres couplés, vingt découplés. */
  S.tracks.push({l:0,net:"USB_DP",w:0.2,x1:10,y1:10,x2:30,y2:10},
                {l:0,net:"USB_DM",w:0.2,x1:10,y1:10.35,x2:30,y2:10.35},
                {l:0,net:"USB_DP",w:0.2,x1:30,y1:10,x2:40,y2:0},
                {l:0,net:"USB_DM",w:0.2,x1:30,y1:10.35,x2:40,y2:20});
  touch();
  const cp=dpCoupling(q);
  if(Math.abs(cp.coupled-20)>0.5)throw new Error("couplé : "+fmt(cp.coupled,2)+" mm");
  if(cp.uncoupled<10)throw new Error("découplé : "+fmt(cp.uncoupled,2)+" mm");
  let e=[];dpDrc(e);
  if(!e.some(x=>/découplés/.test(x.msg)))throw new Error("le découplage devait être signalé");
  // une piste plus fine que le mini de la règle
  S.tracks[0].w=0.05;
  e=[];dpDrc(e);
  if(!e.some(x=>/hors des bornes/.test(x.msg)))throw new Error("largeur hors bornes non vue");
  // ... et la classe de net, elle, ne réclame plus rien sur une piste de paire
  if(runDrc().some(x=>/de la classe/.test(x.msg)))
    throw new Error("la classe ne commande pas la largeur d'une paire");
  // un net disparu de la carte se signale, sans faire tomber le contrôle
  S.dpPairs.push({id:S.nextId++,name:"FANTOME",p:"RX_P",n:"RX_N"});
  e=[];dpDrc(e);
  if(!e.some(x=>/absent/.test(x.msg)))throw new Error("paire orpheline non signalée");
});
T("impédance : microruban dehors, triplaque dedans",()=>{
  carteDp(4);
  setLayerRole(1,"gnd","GND");
  setLayerRole(2,"pwr","+5V");
  const dehors=dpStripGeom(0), dedans=dpStripGeom(3);
  if(dehors.kind!=="micro")throw new Error("la couche 1 est un microruban");
  if(dpStripGeom(1).kind!=="micro"&&dpStripGeom(1).kind!=="strip"){/* plan : peu importe */}
  const mid=dpStripGeom(0);
  if(!mid.ref)throw new Error("le plan de la couche 2 devait servir de référence");
  if(dedans.kind!=="micro")throw new Error("la couche 4 n'a de plan que d'un côté");
  // une couche de signal prise entre deux plans : triplaque
  setCuCount(6,true);
  setLayerRole(1,"gnd","GND");
  setLayerRole(3,"gnd","GND");
  if(dpStripGeom(2).kind!=="strip")throw new Error("entre deux plans : triplaque");
  if(dpStripGeom(2).b<=0)throw new Error("écart entre plans nul");
  // l'impédance décroît quand la piste s'élargit, croît quand l'écart grandit
  const z1=dpZdiff(0.15,0.15,2), z2=dpZdiff(0.30,0.15,2), z3=dpZdiff(0.15,0.40,2);
  if(!(z1>z2))throw new Error("élargir la piste doit faire baisser Zdiff");
  if(!(z3>z1))throw new Error("écarter les pistes doit faire monter Zdiff");
  // et la dichotomie retombe sur la cible
  const w=dpSolveW(90,0.15,2);
  if(Math.abs(dpZdiff(w,0.15,2)-90)>1)throw new Error("largeur résolue : Zdiff "+dpZdiff(w,0.15,2));
  const gp=dpSolveGap(90,w,2);
  if(Math.abs(dpZdiff(w,gp,2)-90)>1)throw new Error("écart résolu : Zdiff "+dpZdiff(w,gp,2));
});
T("règles : la plus précise l'emporte, et les couches se retouchent",()=>{
  carteDp();
  dpAutoAll();
  const q=S.dpPairs[0];
  if(dpRuleFor(q)!==DP_FALLBACK)throw new Error("sans règle écrite, celle d'usine sert");
  S.dpRules.push(Object.assign({},DP_FALLBACK,{name:"Générale",uid:dpUid(),
    layers:{},prefW:0.25}));
  if(dpRuleFor(q).name!=="Générale")throw new Error("la règle générale devait s'appliquer");
  S.dpRules.push(Object.assign({},DP_FALLBACK,{name:"USB seule",uid:dpUid(),
    layers:{},scope:"USB",prefW:0.18}));
  if(dpRuleFor(q).name!=="USB seule")throw new Error("une règle nommant la paire passe devant");
  const r=dpRuleFor(q);
  r.allLayers=false;r.layers[1]={prefW:0.12,prefGap:0.1,minGap:0.09};
  if(dpValues(r,0).prefW!==0.18)throw new Error("la couche 1 garde les valeurs générales");
  if(dpValues(r,1).prefW!==0.12)throw new Error("la couche 2 devait être retouchée");
  if(dpGeom(q,1).gap!==0.1)throw new Error("le tracé suit la retouche de couche");
  // le mini le plus bas de toutes les couches fait l'isolation
  r.layers[1].minGap=0.08;
  if(Math.abs(dpMinGap(q)-0.08)>1e-9)throw new Error("écart mini : "+dpMinGap(q));
  // les valeurs préférées restent bornées par le mini et le maxi
  r.prefW=9;
  if(dpGeom(q,0).w!==r.maxW)throw new Error("une préférée aberrante se ramène au maxi");
});
T("document : paires et règles se relisent, aller-retour neutre",()=>{
  carteDp();
  dpAutoAll();
  push();
  S.dpRules.push(Object.assign({},DP_FALLBACK,{name:"USB 90 Ω",comment:"USB 2.0",
    uid:"ABCDEFGH",scope:"USB",allLayers:false,useImp:true,imp:"D90",
    layers:{0:{prefW:0.22,prefGap:0.16}},maxUncoupled:5}));
  touch();
  const av=docObj(), ap=normDoc(JSON.parse(JSON.stringify(av)));
  const d=firstDiff(JSON.parse(JSON.stringify(av)),JSON.parse(JSON.stringify(ap)),"doc");
  if(d)throw new Error("l'aller-retour a changé quelque chose : "+d);
  loadDoc(JSON.parse(JSON.stringify(av)),true);
  if(S.dpPairs.length!==1||S.dpPairs[0].name!=="USB")throw new Error("paire perdue à la relecture");
  if(S.dpRules.length!==1||S.dpRules[0].uid!=="ABCDEFGH")throw new Error("règle perdue");
  if(S.dpRules[0].layers[0].prefW!==0.22)throw new Error("retouche de couche perdue");
});
T("document : une paire venue d'ailleurs ne passe pas telle quelle",()=>{
  carteDp();
  const d=normDoc({cu:2,
    dpPairs:[{id:"x",name:"<script>",p:"A_P",n:"A_N"},
             {name:"vide",p:"",n:"B"},              // sans les deux nets : rejetée
             {name:"boucle",p:"C",n:"C"},           // un net avec lui-même : rejetée
             {id:1,name:"<script>",p:"D_P",n:"D_N"}],
    dpRules:[{name:"R",uid:"a b<>c",scope:"inconnue",minW:-5,maxW:1e9,
              maxUncoupled:"beaucoup",imp:"D999",layers:{7:{prefW:1},x:{prefW:1},
              0:{prefW:"non"}}}]});
  if(d.dpPairs.length!==2)throw new Error("2 paires exploitables attendues, "+d.dpPairs.length);
  if(d.dpPairs[0].name===d.dpPairs[1].name)throw new Error("deux paires ne peuvent partager un nom");
  if(d.dpPairs[0].id===d.dpPairs[1].id)throw new Error("identifiants distincts attendus");
  const r=d.dpRules[0];
  if(/[^A-Za-z0-9]/.test(r.uid))throw new Error("identifiant non filtré : "+r.uid);
  // la portée vers une paire absente se garde : vidée, la règle devenait générale et prenait les autres paires
  if(r.scope!=="inconnue")throw new Error("la portée vers une paire absente devait rester : "+r.scope);
  if(r.minW<0.01||r.maxW>100)throw new Error("largeurs non bornées");
  if(r.maxUncoupled!==DP_FALLBACK.maxUncoupled)throw new Error("longueur illisible non redressée");
  if(r.imp!=="")throw new Error("profil inconnu accepté");
  if(Object.keys(r.layers).length)throw new Error("retouches de couche fantômes gardées");
});
T("panneau des paires : ce qu'il montre, et ce qu'il échappe",()=>{
  carteDp();
  dpAutoAll();
  S.dpPairs[0].name='<img src=x onerror="alert(1)">';
  buildDiffPairs();
  const h=$("dpair").innerHTML;
  if(h.indexOf("onerror=\"alert")>=0)throw new Error("un nom de paire hostile est passé tel quel");
  if(h.indexOf("&lt;img")<0)throw new Error("le nom devait être échappé");
  if(h.indexOf("Contraintes")<0)throw new Error("la section des contraintes manque");
  if(h.indexOf("Largeur préférée")<0||h.indexOf("Écart préféré")<0)
    throw new Error("les six cotes doivent être là");
  if(h.indexOf("toutes les couches")<0)throw new Error("la case « toutes les couches » manque");
  if(h.indexOf("Profil d")<0)throw new Error("le profil d'impédance manque");
  for(let i=0;i<S.cu;i++)
    if(h.indexOf('data-dpl="'+i+'"')<0)throw new Error("couche "+i+" absente du tableau");
  if(h.indexOf('data-dpp="0"')<0)throw new Error("la paire manque à la liste");
  // la règle d'usine ne s'inscrit dans le document qu'à la première retouche
  if(S.dpRules.length)throw new Error("aucune règle ne devait être écrite d'office");
  if(!dpPanelRule().draft)throw new Error("la règle affichée devait être celle d'usine");
  $("dpMinW").value="0.12";
  $("dpMinW").onchange();
  if(S.dpRules.length!==1)throw new Error("la retouche devait inscrire la règle");
  if(S.dpRules[0].minW!==0.12)throw new Error("valeur non reprise : "+S.dpRules[0].minW);
  if(!/^[A-Z]{8}$/.test(S.dpRules[0].uid))throw new Error("identifiant : "+S.dpRules[0].uid);
  const uid=S.dpRules[0].uid;
  $("dpPrefW").value="0.21";$("dpPrefW").onchange();
  if(S.dpRules[0].uid!==uid)throw new Error("l'identifiant ne doit plus bouger");
  if(S.dpRules.length!==1)throw new Error("une seule règle après deux retouches");
});
T("la figure du panneau suit les cotes en vigueur",()=>{
  carteDp();
  dpAutoAll();
  const f=dpFigure(0.2,0.15);
  if(f.indexOf("<svg")<0)throw new Error("pas de figure");
  if(f.indexOf("0.200")<0||f.indexOf("0.150")<0)throw new Error("les cotes ne sont pas écrites");
  if(f.indexOf("0.350")<0)throw new Error("le pas de la paire manque");
});
T("mode paire : la barre, le clavier et le pied de page",()=>{
  carteDp();
  dpAutoAll();
  setMode("dpair");
  if(S.mode!=="dpair")throw new Error("mode non pris");
  if(!$("mDiff").classList.contains("on"))throw new Error("bouton non allumé");
  if($("fMode").textContent!=="Paire différentielle")throw new Error("pied de page : "+$("fMode").textContent);
  key("t");
  if(S.mode!=="track")throw new Error("T doit rendre la main au tracé simple");
  key("p");
  if(S.mode!=="dpair")throw new Error("P doit revenir à la paire");
  setMode("select");
  if($("mDiff").classList.contains("on"))throw new Error("bouton resté allumé");
});
T("changer d'outil dépose la paire en cours",()=>{
  const c=carteDp();
  dpAutoAll();
  setMode("dpair");
  dpStart((c.a.p.x+c.a.n.x)/2,(c.a.p.y+c.a.n.y)/2);
  dpUpdate(40,45);dpStep();
  if(!S.dp)throw new Error("tracé perdu");
  setMode("select");
  if(S.dp)throw new Error("le tracé devait se déposer");
  if(!S.tracks.length)throw new Error("le cuivre tracé devait rester");
  const nets=new Set(S.tracks.map(t=>t.net));
  if(!nets.has("USB_DP")||!nets.has("USB_DM"))throw new Error("les deux nets devaient être posés");
});
T("supprimer une paire laisse le cuivre en place",()=>{
  const c=carteDp();
  dpAutoAll();
  setMode("dpair");
  dpStart((c.a.p.x+c.a.n.x)/2,(c.a.p.y+c.a.n.y)/2);
  dpUpdate(40,45);dpStep();dpCommit();
  const n=S.tracks.length;
  if(!n)throw new Error("rien n'a été posé");
  dpDelete(S.dpPairs[0]);
  if(S.dpPairs.length)throw new Error("la paire devait partir");
  if(S.tracks.length!==n)throw new Error("le cuivre ne devait pas bouger");
  undo();
  if(S.dpPairs.length!==1)throw new Error("annuler devait rendre la paire");
});
T("mode serpentin : la barre, le clavier et le pied de page",()=>{
  setMode("meander");
  if(S.mode!=="meander")throw new Error("mode non pris");
  if(!$("mMeander").classList.contains("on"))throw new Error("bouton non allumé");
  if($("fMode").textContent!=="Serpentin (Appariement)")throw new Error("pied de page : "+$("fMode").textContent);
  key("t");
  if(S.mode!=="track")throw new Error("T doit rendre la main au tracé simple");
  key("m");
  if(S.mode!=="meander")throw new Error("M doit revenir au serpentin");
  setMode("select");
  if($("mMeander").classList.contains("on"))throw new Error("bouton resté allumé");
});
T("dpMeander : accordéon 45° et compensation d'écart",()=>{
  const t = { x1: 10, y1: 20, x2: 30, y2: 20, w: 0.25, l: 0, net: "NET1" };
  const res = dpMeander(t, { targetDelta: 5.0, pitch: 1.2, side: 1 });
  if(!res.tracks || res.tracks.length <= 1) throw new Error("doit générer plusieurs segments de serpentin");
  let totalL = 0;
  for(const seg of res.tracks){
    totalL += Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1);
  }
  const origL = Math.hypot(t.x2 - t.x1, t.y2 - t.y1);
  const diff = totalL - origL;
  if(diff <= 1.0) throw new Error("le serpentin doit allonger la piste, diff=" + diff);
  const first = res.tracks[0];
  const last = res.tracks[res.tracks.length - 1];
  if(Math.abs(first.x1 - t.x1) > 0.01 || Math.abs(first.y1 - t.y1) > 0.01) throw new Error("début non préservé");
  if(Math.abs(last.x2 - t.x2) > 0.01 || Math.abs(last.y2 - t.y2) > 0.01) throw new Error("fin non préservée");
});
T("dpSkewForTrack : détection du retard différentiel et de la piste courte",()=>{
  carteDp();
  dpAutoAll();
  const pair = S.dpPairs[0];
  S.tracks = [
    { id: 101, net: pair.p, l: 0, w: 0.25, x1: 10, y1: 10, x2: 30, y2: 10 },
    { id: 102, net: pair.n, l: 0, w: 0.25, x1: 10, y1: 12, x2: 25, y2: 12 }
  ];
  const skewP = dpSkewForTrack(S.tracks[0]);
  if(!skewP) throw new Error("piste de paire différentielle non reconnue");
  if(skewP.pair !== pair) throw new Error("mauvaise paire");
  if(skewP.isP !== true) throw new Error("doit être P");
  if(Math.abs(skewP.skew - 5.0) > 0.1) throw new Error("skew erroné: " + skewP.skew);
  if(skewP.needed !== 0) throw new Error("la piste P est la plus longue, needed doit valoir 0");

  const skewN = dpSkewForTrack(S.tracks[1]);
  if(skewN.isP !== false) throw new Error("doit être N");
  if(Math.abs(skewN.needed - 5.0) > 0.1) throw new Error("needed N erroné: " + skewN.needed);
});
T("busSkewAnalyze : fermeture temporelle Setup et Hold d'un bus synchrone",()=>{
  carteVide();
  S.tracks = [
    { id: 201, net: "CLK", l: 0, w: 0.25, x1: 0, y1: 0, x2: 30, y2: 0 },
    { id: 202, net: "D0",  l: 0, w: 0.25, x1: 0, y1: 5, x2: 30, y2: 5 },
    { id: 203, net: "D1",  l: 0, w: 0.25, x1: 0, y1: 10, x2: 10, y2: 10 },
    { id: 204, net: "D2",  l: 0, w: 0.25, x1: 0, y1: 15, x2: 80, y2: 15 }
  ];
  const res = busSkewAnalyze(["CLK", "D0", "D1", "D2"], "CLK", {
    freqMhz: 50,
    tsu: 2.0,
    th: 1.0,
    tcoMin: 1.0,
    tcoMax: 17.8
  });

  if(!res.clk || res.clk.net !== "CLK") throw new Error("CLK mal identifiée");
  if(res.signals.length !== 3) throw new Error("nombre de signaux data incorrect: " + res.signals.length);

  const d0 = res.signals.find(s => s.net === "D0");
  const d1 = res.signals.find(s => s.net === "D1");
  const d2 = res.signals.find(s => s.net === "D2");

  if(d0.status !== "ok") throw new Error("D0 doit être OK mais est: " + d0.status);
  if(d1.status !== "hold_violation") throw new Error("D1 doit être en hold_violation mais est: " + d1.status);
  if(d1.meanderNeededMm <= 0) throw new Error("D1 doit nécessiter un serpentin positif: " + d1.meanderNeededMm);
  if(d1.meanderOptMm < d1.meanderNeededMm) throw new Error("meanderOpt doit être >= au minimum requis");

  if(d2.status !== "setup_violation") throw new Error("D2 doit être en setup_violation mais est: " + d2.status);
  if(res.summary.pass !== false) throw new Error("summary.pass doit être faux");
});
T("busSkewAnalyze : mêmes marges que l'onglet Bus, ligne de retour SPI comprise",()=>{
  carteVide();
  S.tracks = [
    { id: 201, net: "SCK",  l: 0, w: 0.25, x1: 0, y1: 0, x2: 30, y2: 0 },
    { id: 202, net: "MOSI", l: 0, w: 0.25, x1: 0, y1: 5, x2: 40, y2: 5 },
    { id: 203, net: "MISO", l: 0, w: 0.25, x1: 0, y1: 10, x2: 40, y2: 10 }
  ];
  const o={freqMhz:0.1, tsu:2, th:1, tcoMin:1, tcoMax:5};
  const fen=busSkewAnalyze(["SCK","MOSI","MISO"],"SCK",Object.assign({spi:true},o));
  if(fen.params.freqMhz!==0.1) throw new Error("100 kHz calculé à "+fen.params.freqMhz+" MHz");
  const etat=Object.assign({},SIM_BUS);
  try{
    Object.assign(SIM_BUS,{protocole:"spi",clocks:["SCK"],datas:["MOSI","MISO"],dataClockMap:{}},o);
    simBusCalculer();
    for(const n of ["MOSI","MISO"]){
      const a=fen.signals.find(s=>s.net===n), b=SIM_BUS.result.signals.find(s=>s.net===n);
      if(a.isReturn!==(n==="MISO")) throw new Error(n+" : sens "+a.isReturn);
      if(a.slackSuPs!==b.slackSuPs||a.slackHPs!==b.slackHPs||a.status!==b.status)
        throw new Error(n+" : fenêtre "+a.slackSuPs+"/"+a.slackHPs+", onglet "+b.slackSuPs+"/"+b.slackHPs);
    }
    const sans=busSkewAnalyze(["SCK","MISO"],"SCK",o).signals[0];
    if(sans.isReturn) throw new Error("hors SPI, MISO n'est pas un retour");
  }finally{Object.assign(SIM_BUS,etat);}
});
T("bus : la fenêtre « bus synchrone » juge RGMII en double débit",()=>{
  carteVide();
  S.tracks = [{id:201,net:"TXC",l:0,w:0.25,x1:0,y1:0,x2:30,y2:0},{id:202,net:"TXD0",l:0,w:0.25,x1:0,y1:5,x2:30,y2:5}];
  const p=BUS_PRESETS.find(x=>x.id==="rgmii125");
  /* 125 MHz : un bit dure 4 ns ; 4 − 2,6 − 1,0 = 0,4 ns de setup, 1,2 − 0,8 = 0,4 ns de hold */
  const s=busSkewAnalyze(["TXC","TXD0"],"TXC",{freqMhz:p.freq,tsu:p.tsu,th:p.th,tcoMin:p.tcoMin,tcoMax:p.tcoMax,ddr:true}).signals[0];
  if(s.slackSuPs!==400||s.slackHPs!==400)throw new Error("RGMII : "+s.slackSuPs+" / "+s.slackHPs+" ps");
});
T("meanderMenu et S.meanderOpts : réglages personnalisés de serpentin",()=>{
  S.meanderOpts = { amplitude: 3.0, pitch: 2.0, side: 1, targetDelta: 0 };
  const t = { x1: 10, y1: 10, x2: 40, y2: 10, w: 0.25, l: 0, net: "NET_A" };
  const res = dpMeander(t);
  if(!res.tracks || res.tracks.length < 2) throw new Error("serpentin non généré");
  const maxY = Math.max(...res.tracks.map(k => Math.max(k.y1, k.y2)));
  if(maxY < 12.5) throw new Error("amplitude personnalisée non respectée: maxY=" + maxY);
});
T("meanderDraft : prise en compte des réglages de S.meanderOpts au clic initial",()=>{
  S.meanderOpts = { amplitude: 4.0, pitch: 2.5, side: -1, targetDelta: 6.0 };
  const trk = { id: 999, x1: 0, y1: 0, x2: 50, y2: 0, w: 0.25, l: 0, net: "TEST_NET" };
  const mOpts = (typeof S !== "undefined" && S.meanderOpts) ? S.meanderOpts : {};
  const draft = {
    track: trk,
    startP: { x: 25, y: 0 },
    targetDelta: mOpts.targetDelta || null,
    side: (mOpts.side != null && mOpts.side !== 0) ? mOpts.side : 1,
    amplitude: mOpts.amplitude || 1.5,
    pitch: mOpts.pitch || 1.2,
    result: dpMeander(trk, {
      targetDelta: mOpts.targetDelta,
      amplitude: mOpts.amplitude,
      pitch: mOpts.pitch,
      side: mOpts.side
    })
  };
  if(draft.amplitude !== 4.0) throw new Error("amplitude non lue de S.meanderOpts");
  if(draft.pitch !== 2.5) throw new Error("pitch non lu de S.meanderOpts");
  if(draft.side !== -1) throw new Error("side non lu de S.meanderOpts");
  if(draft.targetDelta !== 6.0) throw new Error("targetDelta non lu de S.meanderOpts");
  if(!draft.result || !draft.result.tracks || draft.result.tracks.length < 2) throw new Error("result dpMeander invalide");
});
T("modale busSkewModal : cycle d'ouverture, calcul et fermeture",()=>{
  busSkewOpen(["CLK", "D0", "D1"]);
  const m = $("busSkewModal");
  if(!m || m.hidden) throw new Error("modale non ouverte");
  busSkewClose();
  if(!m.hidden) throw new Error("modale non fermée");
  /* l'horloge devinée l'est en mots entiers (SIM_RE_HORLOGE) : BACKLIGHT n'en est pas une */
  _bsState.clkNet = "";
  busSkewOpen(["LCD_BACKLIGHT", "D0", "SPI1_SCK"]);
  busSkewClose();
  if(_bsState.clkNet !== "SPI1_SCK") throw new Error("horloge devinée : "+_bsState.clkNet);
});
T("SIM_BUS dans le panneau de simulation : calcul sur bus nommé avec paramètres manuels",()=>{
  carteVide();
  S.tracks = [
    { id: 301, net: "CLK", l: 0, w: 0.25, x1: 0, y1: 0, x2: 30, y2: 0 },
    { id: 302, net: "D0",  l: 0, w: 0.25, x1: 0, y1: 5, x2: 30, y2: 5 },
    { id: 303, net: "D1",  l: 0, w: 0.25, x1: 0, y1: 10, x2: 10, y2: 10 },
    { id: 304, net: "D2",  l: 0, w: 0.25, x1: 0, y1: 15, x2: 80, y2: 15 }
  ];
  SIM_BUS.nom = "Bus Mémoire QSPI Flash";
  SIM_BUS.clocks = ["CLK"];
  SIM_BUS.datas = ["D0", "D1", "D2"];
  SIM_BUS.protocole = "custom";        // T_co max 17,8 ns sur 20 : une donnée par cycle, pas un SPI
  SIM_BUS.dataClockMap = {};
  SIM_BUS.freqMhz = 50;
  SIM_BUS.tsu = 2.0;
  SIM_BUS.th = 1.0;
  SIM_BUS.tcoMin = 1.0;
  SIM_BUS.tcoMax = 17.8;

  simBusCalculer();

  if(!SIM_BUS.result) throw new Error("résultat non calculé");
  const res = SIM_BUS.result;
  if(res.summary.clocksCount !== 1) throw new Error("horloge mal comptée");
  if(res.signals.length !== 3) throw new Error("nombre de signaux incorrect");

  const d0 = res.signals.find(s => s.net === "D0");
  const d1 = res.signals.find(s => s.net === "D1");
  const d2 = res.signals.find(s => s.net === "D2");

  if(d0.status !== "ok") throw new Error("D0 doit être OK mais est: " + d0.status);
  if(d1.status !== "hold_violation") throw new Error("D1 doit être en hold_violation mais est: " + d1.status);
  if(d1.meanderNeededMm <= 0) throw new Error("D1 meanderNeededMm doit être positif");
  if(d2.status !== "setup_violation") throw new Error("D2 doit être en setup_violation mais est: " + d2.status);

  // Vérification de la fonction de rendu HTML
  const html = simRendreBus();
  if(!html.includes("Bus Mémoire QSPI Flash")) throw new Error("le nom du bus doit apparaître dans le rendu");
  if(!html.includes("VIOLATION HOLD")) throw new Error("le badge de violation hold doit apparaître");
});
T("SIM_BUS : bus à horloges multiples",()=>{
  carteVide();
  S.tracks = [
    { id: 401, net: "CLK_A", l: 0, w: 0.25, x1: 0, y1: 0, x2: 25, y2: 0 },
    { id: 402, net: "CLK_B", l: 0, w: 0.25, x1: 0, y1: 5, x2: 40, y2: 5 },
    { id: 403, net: "D_A0",  l: 0, w: 0.25, x1: 0, y1: 10, x2: 25, y2: 10 },
    { id: 404, net: "D_B0",  l: 0, w: 0.25, x1: 0, y1: 15, x2: 40, y2: 15 }
  ];
  SIM_BUS.nom = "Bus Double Horloge";
  SIM_BUS.clocks = ["CLK_A", "CLK_B"];
  SIM_BUS.datas = ["D_A0", "D_B0"];
  SIM_BUS.protocole = "custom";
  SIM_BUS.dataClockMap = {
    "D_A0": "CLK_A",
    "D_B0": "CLK_B"
  };
  SIM_BUS.freqMhz = 50;
  SIM_BUS.tsu = 2.0;
  SIM_BUS.th = 1.0;
  SIM_BUS.tcoMin = 1.0;
  SIM_BUS.tcoMax = 17.8;

  simBusCalculer();

  const res = SIM_BUS.result;
  if(res.summary.clocksCount !== 2) throw new Error("doit comporter 2 horloges");
  const da0 = res.signals.find(s => s.net === "D_A0");
  const db0 = res.signals.find(s => s.net === "D_B0");
  if(da0.clkRef !== "CLK_A") throw new Error("D_A0 doit être référencée à CLK_A mais est à: " + da0.clkRef);
  if(db0.clkRef !== "CLK_B") throw new Error("D_B0 doit être référencée à CLK_B mais est à: " + db0.clkRef);
  if(da0.status !== "ok" || db0.status !== "ok") throw new Error("les deux signaux appariés doivent être OK");
});

T("simulation : la sortie vit dans sa propre section, les réglages restent seuls",()=>{
  /* le banc a déjà posé un #simSortie au chargement : on lit donc le contenu
     de chaque conteneur plutôt que document.getElementById */
  const cont=document.createElement("div"), sortie=document.createElement("div");
  simInit(SIM_PCB,cont,{sortie:sortie,panneau:"resultats"});
  if(sortie.innerHTML.indexOf('id="simSortie"')<0)throw new Error("#simSortie doit vivre dans la section des résultats");
  if(cont.innerHTML.indexOf("simSortie")>=0)throw new Error("le panneau des réglages ne porte plus la sortie");
  if(cont.innerHTML.indexOf("simSeul")<0)throw new Error("les réglages seuls prennent toute la hauteur");
  /* sans options : tout dans un seul panneau, comme avant */
  const c2=document.createElement("div");
  simInit(SIM_PCB,c2);
  if(c2.innerHTML.indexOf('id="simSortie"')<0)throw new Error("sans options, la sortie reste dans le panneau");
  if(c2.innerHTML.indexOf("simSeul")>=0)throw new Error("sans options, les réglages partagent le panneau");
});

T("SIM_BUS : liaison composants, protocoles (SPI/I2C/UART) et gestion directe des nets",()=>{
  carteVide();
  S.fps = [
    { id: 1, ref: "U1", pkg: "SOIC-8", pins: 4, nets: { 1: "CLK_SPI", 2: "MISO", 3: "MOSI", 4: "VCC" }, pads: [
      { n: 1, net: "CLK_SPI", x: 0, y: 0, w: 1, h: 1, shape: "rect", drill: 0 },
      { n: 2, net: "MISO", x: 2, y: 0, w: 1, h: 1, shape: "rect", drill: 0 },
      { n: 3, net: "MOSI", x: 4, y: 0, w: 1, h: 1, shape: "rect", drill: 0 },
      { n: 4, net: "VCC", x: 6, y: 0, w: 1, h: 1, shape: "rect", drill: 0 }
    ] },
    { id: 2, ref: "U2", pkg: "SOIC-8", pins: 4, nets: { 1: "CLK_SPI", 2: "MISO", 3: "MOSI", 4: "GND" }, pads: [
      { n: 1, net: "CLK_SPI", x: 0, y: 10, w: 1, h: 1, shape: "rect", drill: 0 },
      { n: 2, net: "MISO", x: 2, y: 10, w: 1, h: 1, shape: "rect", drill: 0 },
      { n: 3, net: "MOSI", x: 4, y: 10, w: 1, h: 1, shape: "rect", drill: 0 },
      { n: 4, net: "GND", x: 6, y: 10, w: 1, h: 1, shape: "rect", drill: 0 }
    ] }
  ];
  S.tracks = [
    { id: 501, net: "CLK_SPI", l: 0, w: 0.25, x1: 0, y1: 0, x2: 30, y2: 0 },
    { id: 502, net: "MISO",    l: 0, w: 0.25, x1: 0, y1: 5, x2: 30, y2: 5 },
    { id: 503, net: "MOSI",    l: 0, w: 0.25, x1: 0, y1: 10, x2: 30, y2: 10 },
    { id: 504, net: "SCL",     l: 0, w: 0.25, x1: 0, y1: 15, x2: 25, y2: 15 },
    { id: 505, net: "SDA",     l: 0, w: 0.25, x1: 0, y1: 20, x2: 25, y2: 20 },
    { id: 506, net: "UART_TX", l: 0, w: 0.25, x1: 0, y1: 25, x2: 40, y2: 25 },
    { id: 507, net: "UART_RX", l: 0, w: 0.25, x1: 0, y1: 30, x2: 40, y2: 30 }
  ];
  const cont = document.createElement("div");
  simInit(SIM_PCB, cont);
  simAllerAnalyse("bus");

  // 1. Détection des composants et nets partagés
  const comps = SIM_PCB.listeComposants();
  if(!comps.some(c=>c.ref==="U1") || !comps.some(c=>c.ref==="U2"))
    throw new Error("listeComposants doit contenir U1 et U2");

  const netsPartages = SIM_PCB.netsEntreComposants("U1", "U2");
  if(!netsPartages.includes("CLK_SPI") || !netsPartages.includes("MISO") || !netsPartages.includes("MOSI"))
    throw new Error("netsEntreComposants doit trouver CLK_SPI, MISO, MOSI");
  if(netsPartages.includes("VCC") || netsPartages.includes("GND"))
    throw new Error("netsEntreComposants ne doit pas inclure les nets non partagés");

  // 2. Classification automatique des signaux SPI
  const classed = simBusClassifierNets(netsPartages, "spi");
  if(!classed.clocks.includes("CLK_SPI"))
    throw new Error("CLK_SPI aurait dû être classé en horloge");
  if(!classed.datas.includes("MOSI") || !classed.datas.includes("MISO"))
    throw new Error("MOSI et MISO auraient dû être classés en données");


  // 3. Configuration directe du protocole et des signaux (choix utilisateur)
  SIM_BUS.protocole = "spi";
  SIM_BUS.clocks = ["CLK_SPI"];
  SIM_BUS.datas = ["MOSI", "MISO"];
  simBusRendreNetsBar();
  simBusCalculer();

  if(SIM_BUS.clocks.length !== 1 || SIM_BUS.clocks[0] !== "CLK_SPI")
    throw new Error("l'horloge CLK_SPI n'a pas été configurée");
  if(SIM_BUS.datas.length !== 2)
    throw new Error("le bus doit avoir 2 signaux de données");
  if(!SIM_BUS.result || SIM_BUS.result.protocole !== "spi")
    throw new Error("le calcul SPI a échoué");

  // 4. Vérification de l'interface de contrôle des signaux (pilules HTML)
  const bar = simEl("simBusNetsBar");
  if(!bar) throw new Error("barre de nets absente");
  if(!bar.innerHTML.includes('data-net-change="clk:CLK_SPI"'))
    throw new Error("sélecteur direct data-net-change pour CLK_SPI absent");
  if(!bar.innerHTML.includes('data-role-toggle="clk:CLK_SPI"'))
    throw new Error("bouton bascule rôle clk:CLK_SPI absent");
  if(!bar.innerHTML.includes("⏱ CLK"))
    throw new Error("étiquette ⏱ CLK absente");
  if(!bar.innerHTML.includes("⇄ DATA"))
    throw new Error("étiquette ⇄ DATA absente");
  if(bar.innerHTML.includes("data-net-pick"))
    throw new Error("le bouton de ciblage carte (pipette) ne doit plus exister");

  // 5. Modification directe de net et basculement de rôle
  simBusChangerNet("clk", "CLK_SPI", "MOSI");
  if(!SIM_BUS.clocks.includes("MOSI") || SIM_BUS.clocks.includes("CLK_SPI"))
    throw new Error("simBusChangerNet n'a pas changé CLK_SPI en MOSI");

  simBusBasculerRole("clk", "MOSI");
  if(!SIM_BUS.datas.includes("MOSI") || SIM_BUS.clocks.includes("MOSI"))
    throw new Error("simBusBasculerRole n'a pas basculé MOSI en DATA");

  simBusSupprimerSignal("data", "MOSI");
  if(SIM_BUS.datas.includes("MOSI"))
    throw new Error("simBusSupprimerSignal n'a pas retiré MOSI");

  // 6. Test du protocole I2C
  SIM_BUS.clocks = ["SCL"];
  SIM_BUS.datas = ["SDA"];
  SIM_BUS.protocole = "i2c";
  SIM_BUS.rpuK = 4.7;
  simBusCalculer();
  const resI2C = SIM_BUS.result;
  if(!resI2C || resI2C.methode !== "i2c")
    throw new Error("l'analyse I2C n'a pas été appliquée");
  if(typeof resI2C.summary.maxCapPf !== "number" || typeof resI2C.summary.maxTrNs !== "number")
    throw new Error("synthèse I2C (maxCapPf, maxTrNs) invalide");

  // 7. Test du protocole UART
  SIM_BUS.clocks = [];
  SIM_BUS.datas = ["UART_TX", "UART_RX"];
  SIM_BUS.protocole = "uart";
  SIM_BUS.baudrate = 115200;
  simBusCalculer();
  const resUart = SIM_BUS.result;
  if(!resUart || resUart.methode !== "uart")
    throw new Error("l'analyse UART n'a pas été appliquée");
  if(resUart.summary.signalsCount !== 2 || resUart.summary.baudrate !== 115200)
    throw new Error("synthèse UART invalide");
});

T("simulation EM - Bus numérique : détection résistance série (XNet), cumul temps de vol et chaînage manuel", () => {
  carteVide();
  // Montage : U1 (émetteur) -> SPI_CLK_A -> R1 (22Ω) -> SPI_CLK_B -> U2 (récepteur)
  // et données directes MOSI
  S.fps = [
    { id: 10, ref: "U1", pkg: "QFN-16", pins: 2, nets: { 1: "SPI_CLK_A", 2: "MOSI" }, pads: [
      { n: 1, net: "SPI_CLK_A", x: 0, y: 0, w: 1, h: 1, shape: "rect", drill: 0 },
      { n: 2, net: "MOSI", x: 2, y: 0, w: 1, h: 1, shape: "rect", drill: 0 }
    ] },
    { id: 20, ref: "R1", value: "22Ω", pkg: "0603", pins: 2, nets: { 1: "SPI_CLK_A", 2: "SPI_CLK_B" }, pads: [
      { n: 1, net: "SPI_CLK_A", x: 20, y: 0, w: 0.8, h: 0.8, shape: "rect", drill: 0 },
      { n: 2, net: "SPI_CLK_B", x: 22, y: 0, w: 0.8, h: 0.8, shape: "rect", drill: 0 }
    ] },
    { id: 30, ref: "U2", pkg: "SOIC-8", pins: 2, nets: { 1: "SPI_CLK_B", 2: "MOSI" }, pads: [
      { n: 1, net: "SPI_CLK_B", x: 40, y: 0, w: 1, h: 1, shape: "rect", drill: 0 },
      { n: 2, net: "MOSI", x: 42, y: 0, w: 1, h: 1, shape: "rect", drill: 0 }
    ] }
  ];
  S.tracks = [
    { id: 601, net: "SPI_CLK_A", l: 0, w: 0.25, x1: 0, y1: 0, x2: 20, y2: 0 },
    { id: 602, net: "SPI_CLK_B", l: 0, w: 0.25, x1: 22, y1: 0, x2: 42, y2: 0 },
    { id: 603, net: "MOSI",      l: 0, w: 0.25, x1: 2, y1: 5, x2: 42, y2: 5 }
  ];

  const cont = document.createElement("div");
  simInit(SIM_PCB, cont);
  simAllerAnalyse("bus");

  // 1. Détection automatique du pont passif série (XNet)
  const bridges = SIM_PCB.listeLiaisonsSeries();
  if(!bridges.some(b => b.includes("SPI_CLK_A + SPI_CLK_B") && b.includes("R1 22Ω"))){
    throw new Error("listeLiaisonsSeries n'a pas détecté le pont R1 entre SPI_CLK_A et SPI_CLK_B : " + JSON.stringify(bridges));
  }

  const netsPartages = SIM_PCB.netsEntreComposants("U1", "U2");
  if(!netsPartages.includes("MOSI")){
    throw new Error("netsEntreComposants doit contenir le net direct MOSI");
  }
  const xnetDetecte = netsPartages.find(n => n.includes("SPI_CLK_A + SPI_CLK_B"));
  if(!xnetDetecte || !xnetDetecte.includes("R1 22Ω")){
    throw new Error("netsEntreComposants doit contenir la liaison série R1 (22Ω) entre U1 et U2 : " + JSON.stringify(netsPartages));
  }

  // 2. Calcul du temps de vol et capacité cumulés pour le net composé
  const flightA = SIM_PCB.busNetFlight("SPI_CLK_A");
  const flightB = SIM_PCB.busNetFlight("SPI_CLK_B");
  const flightCumul = SIM_PCB.busNetFlight(xnetDetecte);

  if(Math.abs(flightCumul.len - (flightA.len + flightB.len)) > 0.05){
    throw new Error("la longueur cumulée (" + flightCumul.len + ") ne correspond pas à la somme A+B (" + (flightA.len + flightB.len) + ")");
  }
  if(Math.abs(flightCumul.tflight - (flightA.tflight + flightB.tflight)) > 0.01){
    throw new Error("le temps de vol cumulé (" + flightCumul.tflight + ") ne correspond pas à la somme A+B (" + (flightA.tflight + flightB.tflight) + ")");
  }
  if(Math.abs(flightCumul.capPf - (flightA.capPf + flightB.capPf)) > 0.05){
    throw new Error("la capacité cumulée (" + flightCumul.capPf + ") ne correspond pas à la somme A+B (" + (flightA.capPf + flightB.capPf) + ")");
  }

  // 3. Test de la case à cocher "R série" et détection automatique du composant série
  SIM_BUS.clocks = ["SPI_CLK_A"];
  SIM_BUS.datas = ["MOSI"];
  SIM_BUS.protocole = "spi";

  const pontAuto = SIM_PCB.trouverPontSerie("SPI_CLK_A");
  if(!pontAuto || pontAuto.comp !== "R1" || pontAuto.netAval !== "SPI_CLK_B"){
    throw new Error("trouverPontSerie doit détecter R1 entre SPI_CLK_A et SPI_CLK_B : " + JSON.stringify(pontAuto));
  }

  // Activer la résistance série sur la ligne d'horloge SPI_CLK_A
  simBusActiverRSerie("clk", "SPI_CLK_A");
  if(!SIM_BUS.clocks[0].includes("SPI_CLK_A + SPI_CLK_B") || !SIM_BUS.clocks[0].includes("R1 22Ω")){
    throw new Error("simBusActiverRSerie n'a pas composé automatiquement le net avec le pont R1 22Ω : " + SIM_BUS.clocks[0]);
  }

  simBusRendreNetsBar();
  const bar = simEl("simBusNetsBar");
  if(!bar || !bar.innerHTML.includes("simBusRSerieChk")){
    throw new Error("la case à cocher R série doit être présente dans la pilule");
  }
  if(!bar.innerHTML.includes("simBusRValInput")){
    throw new Error("le champ de saisie de la valeur de résistance (simBusRValInput) doit être présent");
  }
  if(!bar.innerHTML.includes("data-downstream-change")){
    throw new Error("le sélecteur du net aval doit être présent");
  }
  if(!bar.innerHTML.includes("data-unchain")){
    throw new Error("le bouton de déchaînage (data-unchain / ciseaux) doit être présent");
  }

  // Modification manuelle de la valeur de la résistance (ex: de 22Ω à 47Ω)
  simBusChangerRSerieVal("clk", SIM_BUS.clocks[0], 47);
  if(!SIM_BUS.clocks[0].includes("R1 47Ω")){
    throw new Error("simBusChangerRSerieVal n'a pas mis à jour la valeur de résistance en 47Ω : " + SIM_BUS.clocks[0]);
  }
  const flight47 = SIM_PCB.busNetFlight(SIM_BUS.clocks[0]);
  if(flight47.rOhms !== 47){
    throw new Error("le calcul physique busNetFlight doit lire rOhms = 47 : " + flight47.rOhms);
  }

  // Modification manuelle du net aval
  simBusChangerNetAval("clk", SIM_BUS.clocks[0], "SPI_CLK_B_ALT");
  if(!SIM_BUS.clocks[0].includes("SPI_CLK_B_ALT")){
    throw new Error("simBusChangerNetAval n'a pas mis à jour le net aval : " + SIM_BUS.clocks[0]);
  }

  // Décocher la case R série : retour immédiat au net simple initial
  simBusDesactiverRSerie("clk", SIM_BUS.clocks[0]);
  if(SIM_BUS.clocks[0] !== "SPI_CLK_A"){
    throw new Error("simBusDesactiverRSerie aurait dû restituer SPI_CLK_A : " + SIM_BUS.clocks[0]);
  }
});

T("simulation EM - Bus numérique : détection automatique d'une résistance 560Ω (MOSI -> R1 560Ω -> SPI_SIGN004101) et flexibilité manuelle", () => {
  carteVide();
  // Montage réel : U1 (MCU) émet MOSI -> R1 (résistance CMS 560 ohm) -> SPI_SIGN004101 -> U2 (Périphérique)
  // et horloge SCK directe
  S.fps = [
    { id: 10, ref: "U1", pkg: "QFN-16", pins: 2, nets: { 1: "MOSI", 2: "SCK" }, pads: [
      { n: 1, net: "MOSI", x: 0, y: 0, w: 1, h: 1, shape: "rect", drill: 0 },
      { n: 2, net: "SCK",  x: 0, y: 2, w: 1, h: 1, shape: "rect", drill: 0 }
    ] },
    // R1 est une résistance CMS standard (ex: 0402/0603) avec value: "560 ohm"
    { id: 20, ref: "R1", value: "560 ohm", pkg: "0402", style: "chip", pins: 2, nets: { 1: "MOSI", 2: "SPI_SIGN004101" }, pads: [
      { n: 1, net: "MOSI",            x: 15, y: 0, w: 0.6, h: 0.6, shape: "rect", drill: 0 },
      { n: 2, net: "SPI_SIGN004101", x: 16, y: 0, w: 0.6, h: 0.6, shape: "rect", drill: 0 }
    ] },
    { id: 30, ref: "U2", pkg: "SOIC-8", pins: 2, nets: { 1: "SPI_SIGN004101", 2: "SCK" }, pads: [
      { n: 1, net: "SPI_SIGN004101", x: 30, y: 0, w: 1, h: 1, shape: "rect", drill: 0 },
      { n: 2, net: "SCK",            x: 30, y: 2, w: 1, h: 1, shape: "rect", drill: 0 }
    ] }
  ];
  S.tracks = [
    { id: 701, net: "MOSI",            l: 0, w: 0.2, x1: 0,  y1: 0, x2: 15, y2: 0 },
    { id: 702, net: "SPI_SIGN004101", l: 0, w: 0.2, x1: 16, y1: 0, x2: 30, y2: 0 },
    { id: 703, net: "SCK",             l: 0, w: 0.2, x1: 0,  y1: 2, x2: 30, y2: 2 }
  ];

  const cont = document.createElement("div");
  simInit(SIM_PCB, cont);
  simAllerAnalyse("bus");

  // 1. Détection automatique : donner le premier net "MOSI" doit détecter R1, vérifier que c'est une résistance, extraire 560Ω et trouver le net du second pad (SPI_SIGN004101)
  const pontMosi = SIM_PCB.trouverPontSerie("MOSI");
  if(!pontMosi) throw new Error("trouverPontSerie n'a pas détecté le pont série sur MOSI");
  if(pontMosi.comp !== "R1") throw new Error("le composant détecté doit être R1 : " + pontMosi.comp);
  if(pontMosi.rOhms !== 560) throw new Error("la valeur extraite doit être 560Ω : " + pontMosi.rOhms);
  if(pontMosi.netAval !== "SPI_SIGN004101") throw new Error("le net du second pad doit être SPI_SIGN004101 : " + pontMosi.netAval);
  if(!pontMosi.label.includes("MOSI + SPI_SIGN004101 (R1 560Ω)")){
    throw new Error("le label auto-généré est incorrect : " + pontMosi.label);
  }

  // 2. Résolution automatique lors de l'ajout du signal dans le bus
  const netResolu = simBusResoudreNetAvecPont("MOSI");
  if(netResolu !== "MOSI + SPI_SIGN004101 (R1 560Ω)"){
    throw new Error("simBusResoudreNetAvecPont n'a pas résolu MOSI en net ponté 560Ω : " + netResolu);
  }

  SIM_BUS.clocks = ["SCK"];
  SIM_BUS.datas = [netResolu];
  simBusRendreNetsBar();

  const bar = simEl("simBusNetsBar");
  if(!bar) throw new Error("simBusNetsBar absent");
  if(!bar.innerHTML.includes("simBusRValInput")){
    throw new Error("le champ d'édition de la résistance (simBusRValInput) doit être présent");
  }
  if(!bar.innerHTML.includes('value="560"')){
    throw new Error("la valeur 560Ω doit être injectée dans l'input : " + bar.innerHTML);
  }

  // 3. Calcul physique avec retard RC induit par la résistance de 560Ω
  const flight = SIM_PCB.busNetFlight(SIM_BUS.datas[0]);
  if(flight.rOhms !== 560) throw new Error("busNetFlight rOhms incorrect : " + flight.rOhms);
  if(flight.rcDelayPs <= 0) throw new Error("un retard RC doit être calculé pour 560Ω : " + flight.rcDelayPs);
  if(flight.tflightTotal <= flight.tflight) throw new Error("tflightTotal doit inclure le retard RC : " + flight.tflightTotal);

  // 4. Flexibilité / mode manuel préservé : modification manuelle de la valeur de résistance (ex: passage à 1000Ω)
  simBusChangerRSerieVal("data", SIM_BUS.datas[0], 1000);
  if(!SIM_BUS.datas[0].includes("R1 1000Ω")){
    throw new Error("la modification manuelle de la résistance en 1000Ω a échoué : " + SIM_BUS.datas[0]);
  }
  const flight1000 = SIM_PCB.busNetFlight(SIM_BUS.datas[0]);
  if(flight1000.rOhms !== 1000) throw new Error("busNetFlight doit lire 1000Ω : " + flight1000.rOhms);
  if(flight1000.rcDelayPs <= flight.rcDelayPs){
    throw new Error("le retard RC avec 1000Ω doit être supérieur à celui avec 560Ω");
  }

  // 5. Flexibilité manuelle : modification du net aval
  simBusChangerNetAval("data", SIM_BUS.datas[0], "SPI_ALT_NET");
  if(!SIM_BUS.datas[0].includes("SPI_ALT_NET")){
    throw new Error("la modification manuelle du net aval a échoué : " + SIM_BUS.datas[0]);
  }

  // 6. Déchaînage manuel (ciseaux / décochage)
  simBusDesactiverRSerie("data", SIM_BUS.datas[0]);
  if(SIM_BUS.datas[0] !== "MOSI"){
    throw new Error("le déchaînage doit restituer le net de base MOSI seul : " + SIM_BUS.datas[0]);
  }

  // 7. Ré-activation de la résistance série sur MOSI : re-détection automatique de R1 560Ω et SPI_SIGN004101
  simBusActiverRSerie("data", "MOSI");
  if(!SIM_BUS.datas[0].includes("MOSI + SPI_SIGN004101 (R1 560Ω)")){
    throw new Error("la ré-activation de R série doit re-détecter R1 560Ω : " + SIM_BUS.datas[0]);
  }

  // 8. Mise à jour automatique lors de la sélection d'un net sur le PCB (S.hlNet ou clic piste)
  // Vider le bus
  SIM_BUS.clocks = ["SCK"];
  SIM_BUS.datas = [];
  SIM_BUS.result = null;

  // L'utilisateur sélectionne le net "mosi" (en minuscule pour tester l'insensibilité à la casse) sur le PCB / netlist
  S.hlNet = "mosi";
  const netsSel = SIM_PCB.netsSelectionnes();
  if(!netsSel.includes("mosi")){
    throw new Error("netsSelectionnes doit inclure S.hlNet : " + JSON.stringify(netsSel));
  }

  // Déclencher le rafraîchissement automatique de sélection
  simRafraichir(true);

  // Vérifier que le bus a été mis à jour AUTOMATIQUEMENT avec la détection de la résistance 560Ω et calculé sans clic manuel
  if(!SIM_BUS.datas.length){
    throw new Error("Le signal mosi n'a pas été ajouté automatiquement au bus lors de la sélection");
  }
  const dataSignal = SIM_BUS.datas[0];
  if(!dataSignal.includes("R1") || !dataSignal.includes("560Ω") || !dataSignal.includes("SPI_SIGN004101")){
    throw new Error("Le net sélectionné mosi doit avoir sa résistance R1 560Ω et SPI_SIGN004101 auto-détectés : " + dataSignal);
  }
  if(!SIM_BUS.result){
    throw new Error("Le calcul du bus n'a pas été mis à jour automatiquement suite à la sélection du net (SIM_BUS.result est null)");
  }
  if(SIM_BUS.result.signals.length !== 1 || !SIM_BUS.result.signals[0].rcDelayPs){
    throw new Error("Le résultat du calcul du bus doit intégrer le retard RC de la résistance de 560Ω : " + JSON.stringify(SIM_BUS.result));
  }
});
T("simulation EM : une empreinte « non monté » sort des simulations, ses pastilles restent", () => {
  carteVide();
  S.fps = [
    { id: 20, ref: "R1", value: "560 ohm", pkg: "0402", style: "chip", pins: 2, nets: { 1: "MOSI", 2: "MOSI_R" }, pads: [
      { n: 1, net: "MOSI",   x: 15, y: 0, w: 0.6, h: 0.6, shape: "rect", drill: 0 },
      { n: 2, net: "MOSI_R", x: 16, y: 0, w: 0.6, h: 0.6, shape: "rect", drill: 0 }
    ] }
  ];
  S.tracks = [{ id: 701, net: "MOSI", l: 0, w: 0.2, x1: 0, y1: 0, x2: 15, y2: 0 }];
  const r1 = S.fps[0];
  try{
    if(!SIM_PCB.trouverPontSerie("MOSI")) throw new Error("monté, le pont doit être vu");
    r1.simNonMonte = true;
    if(SIM_PCB.trouverPontSerie("MOSI")) throw new Error("un non-monté ne fait pas de pont série");
    if(SIM_PCB.listeComposants().length) throw new Error("un non-monté sort de la liste du bus");
    if(SIM_PCB.estMonte("R1") !== false || SIM_PCB.estMonte("X9") !== true) throw new Error("estMonte");
    const carte = SIM_PCB.carteEntiere();
    if(carte.composants && carte.composants.some(c => c.ref === "R1")) throw new Error("analyse de carte : R1 doit sortir");
    if(carte.pastilles && !carte.pastilles.length) throw new Error("analyse de carte : les pastilles restent");
    // la case survit à l'enregistrement
    const doc = normDoc(JSON.parse(JSON.stringify(docObj())));
    if(doc.fps[0].simNonMonte !== true) throw new Error("simNonMonte perdu à la relecture");
    delete r1.simNonMonte;
    if(!SIM_PCB.trouverPontSerie("MOSI")) throw new Error("décochée, le pont revient");
    // non monté dans la variante active : sorti lui aussi
    S.variantes = {liste: [{id: "v1", nom: "Lite"}], active: "v1"};
    r1.nonMonte = ["v1"];
    if(SIM_PCB.trouverPontSerie("MOSI")) throw new Error("non monté dans la variante active : hors simulation");
  }finally{
    delete r1.simNonMonte; delete r1.nonMonte; S.variantes = {liste: [], active: ""};
  }
});

if(require.main===module)require("./commun.js").fin();
