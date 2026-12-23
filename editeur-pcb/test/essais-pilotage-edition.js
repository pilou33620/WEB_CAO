/* =============================================================================
   editeur-pcb/test/essais-pilotage-edition.js
   Banc d'essai de l'éditeur PCB — canal de pilotage, échauffement, chemin
   auto, édition (46-edition.js et suivants).
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-pilotage-edition.js
   (ou node editeur-pcb/test/harness.js pilotage-edition).
   ============================================================================= */
"use strict";
const {dom,zoneDialog,T,TA,suiviDecor,suiviFin,carteVide,pied,plateau,carteVariantes}=require("./commun.js");

/* Les commandes de lecture du canal de pilotage (commun/pilote-cao.js), dans le vrai
   bundle : chaque « quoi » répond, et rien n'est écrit (ni historique, ni drapeau). */
TA("canal de pilotage : cao_pcb_lire et cao_sim_lire lisent sans rien écrire",async()=>{
  const cmds={}, ancien=global.Pilote;
  global.Pilote={declarer(){return this;},capture(){return this;},commande(n,d){cmds[n]=d;return this;}};
  try{
    piloteCao("pcb");
    loadDoc(exemple1()); runDrc();
    const pile=S.undo.length, dirty=S.dirty, ver=S.ver;
    for(const quoi of Object.keys(LECTURE_CAO.pcb)){
      const t=await cmds.cao_pcb_lire.executer({quoi,ref:"U1",nom:"GND"});
      if(typeof t!=="string"||!t)throw new Error(quoi+" : rien lu");
    }
    if(!/^- \+5V \[Alimentation\]/m.test(await cmds.cao_pcb_lire.executer({quoi:"nets"})))throw new Error("nets");
    if(!/impedance/.test(await cmds.cao_sim_lire.executer({quoi:"simulations"})))throw new Error("simulations");
    // le catalogue des paramètres réglables (savoir-metier : les unités viennent de l'outil)
    if(!/\[pdn_fiche\][\s\S]*pdn_fiche\.iActifMa \(mA\)/.test(await cmds.cao_sim_lire.executer({quoi:"catalogue"})))throw new Error("catalogue");
    let refus="";
    try{await cmds.cao_pcb_lire.executer({quoi:"feuilles"});}catch(e){refus=e.message;}
    if(!/« quoi » inconnu ici : empilage, classes/.test(refus))throw new Error("refus : "+refus);
    if(S.undo.length!==pile||S.dirty!==dirty||S.ver!==ver)throw new Error("une lecture a écrit : pile "+pile+"→"+S.undo.length+", dirty "+dirty+"→"+S.dirty);
  }finally{global.Pilote=ancien;}
});


TA("canal de pilotage : cao_vue cadre et masque sans écrire, cao_drc rend le DRC du bouton",async()=>{
  const cmds={}, ancien=global.Pilote;
  global.Pilote={declarer(){return this;},capture(){return this;},commande(n,d){cmds[n]=d;return this;}};
  const refus=async a=>{try{await cmds.cao_vue.executer(a);}catch(e){return e.message;}return "";};
  try{
    piloteCao("pcb");
    loadDoc(exemple1());
    S.undo.length=0;                       // pile pleine après les essais précédents : un push n'en changerait pas la longueur
    const pile=S.undo.length, dirty=S.dirty;
    S.scale=1;S.ox=0;S.oy=0;
    if(!/ni repère ni net/.test(await refus({cadrer:"ZZ9"}))||S.ox!==0)throw new Error("repère inconnu : la vue a bougé");
    if(!/Couche « Milieu » inconnue/.test(await refus({cadrer:"U1",couches:["Milieu"]}))||S.ox!==0)throw new Error("couche inconnue");
    const u1=S.fps.find(f=>f.ref==="U1");
    await cmds.cao_vue.executer({cadrer:"u1"});
    if(!S.sel.fps.has(u1.id)||S.ox===0)throw new Error("U1 non cadré");
    const vue=[S.scale,S.ox,S.oy];
    await cmds.cao_vue.executer({surligner:"GND"});
    if(S.hlNet!=="GND"||String([S.scale,S.ox,S.oy])!==String(vue))throw new Error("surligner : "+S.hlNet+" ; vue "+[S.scale,S.ox,S.oy]);
    // surligner ne sélectionne pas le routage du net : Suppr l'effacerait
    if(S.sel.tracks.size||S.sel.vias.size||!S.sel.fps.has(u1.id))throw new Error("surligner a changé la sélection");
    const ver=S.ver;
    await cmds.cao_vue.executer({couches:["top"]});
    if(!S.cuL[0].vis||S.cuL[1].vis)throw new Error("couches : "+S.cuL.map(c=>c.vis));
    if(S.ver!==ver)throw new Error("couches : la révision de la carte a changé (les simulations seraient périmées)");
    await cmds.cao_vue.executer({couches:["Top","Bottom"]});
    if(S.undo.length!==pile||S.dirty!==dirty)throw new Error("la vue a écrit");
    /* une carte abîmée : le DRC lancé par Claude dit autant d'erreurs que le bouton */
    S.tracks.splice(0,5);
    const t0=S.tracks.find(t=>t.net!=="GND"); S.tracks.push(Object.assign({},t0,{net:"GND",x1:t0.x1+0.1,x2:t0.x2+0.1})); touch();
    const t=await cmds.cao_drc.executer({});
    const erreurs=runDrc().filter(d=>!d.info).length;
    if(!erreurs||(t.match(/\[erreur\]/g)||[]).length!==erreurs)throw new Error(erreurs+" erreur(s) attendue(s) :\n"+t);
    if(S.listTab!=="drc")throw new Error("l'onglet DRC devait s'ouvrir, comme au bouton");
    if(S.undo.length!==pile||S.dirty!==dirty)throw new Error("le DRC a écrit");
  }finally{global.Pilote=ancien;}
});

TA("échauffement estimé : cuivre relié mesuré, serveur, DRC tant que la carte n'a pas bougé, cao_thermique",async()=>{
  const saved=serialize(), reg=suiviDecor(), fetchGarde=global.fetch;
  try{
    S.board={x:0,y:0,w:30,h:30,pts:null};
    const L=mkFp("LED1","","",2);L.x=15;L.y=15;S.fps.push(L);
    pcbAppliquerDefEmpreinte(L,"ESSAI-LEDP",{style:"chip",pins:2,
      pads:[{n:1,x:-2,y:0,w:1,h:1,shape:"rect",drill:0},{n:2,x:1,y:0,w:3,h:3,shape:"rect",drill:0,connexion:"directe"}]});
    L.nets={1:"LED_A",2:"GND"};L.puissance=1;touch();
    let doc=pcbThermiqueDocument();
    const nu=doc.composants[0];
    if(!nu||Math.abs(nu.source_mm2-10)>0.01||Math.abs(nu.surface_mm2-10)>0.01||nu.cuivre_um<17)throw new Error("sans zone, les pastilles seules : "+JSON.stringify(nu));
    // le plot relié directement au plan GND : la surface du plan (moins ses dégagements) compte
    S.zones=[{id:S.nextId++,l:0,net:"GND",pts:boardZonePts(),connexion:"directe"}];touch();
    doc=pcbThermiqueDocument();
    const plan=doc.composants[0].surface_mm2;
    if(!(plan>600&&plan<=30*30+10))throw new Error("cuivre relié par le plan : "+plan);
    if(!("epaisseur_stratifie" in doc.thermique)||Math.abs(doc.carte_mm2-900)>1e-6)throw new Error("le bloc thermique et la surface de la carte partent aussi");
    // un plan sur une autre couche : sa distance part, et le tube du via qui y descend (0,3 mm percé, 25 µm)
    if("plan_mm" in JSON.parse(JSON.stringify(doc.composants[0]))||doc.composants[0].vias_w_k!==0)throw new Error("aucun plan sous l'îlot : "+JSON.stringify(doc.composants[0]));
    const zonesAvant=S.zones, bas=S.cu-1, vb=S.vias;
    S.zones=[{id:S.nextId++,l:bas,net:"GND",pts:boardZonePts(),connexion:"directe"}];
    S.vias=[{id:S.nextId++,x:16,y:15,d:0.6,drill:0.3,a:0,b:bas,net:"GND"},{id:S.nextId++,x:25,y:25,d:0.6,drill:0.3,a:0,b:bas,net:"GND"}];touch();
    const pose=pcbThermiqueDocument().composants[0], hBas=simDCHauteurVia(0,bas), tube=0.39*Math.PI*(0.175*0.175-0.15*0.15)/hBas;
    if(Math.abs(pose.plan_mm-hBas)>1e-3||Math.abs(pose.vias_w_k-tube)>1e-4)throw new Error("chemin jusqu'au plan : "+JSON.stringify(pose)+" au lieu de "+hBas+" mm et "+tube+" W/K");
    S.zones=zonesAvant;S.vias=vb;touch();
    // le serveur répond ; le DRC le reprend tant que la carte n'a pas bougé
    let envoye=null;
    global.fetch=async(u,o)=>{envoye=[u,JSON.parse(o.body)];return {ok:true,status:200,json:async()=>({composants:[{ref:"LED1",puissance_w:1,surface_mm2:plan,dT:55,r_th:55,r_etalement:15,r_sortie:40}],modele:"Estimation"})};};
    await pcbThermiqueEstimer();
    if(envoye[0]!=="/api/thermique-composants"||envoye[1].composants[0].ref!=="LED1")throw new Error("requête : "+JSON.stringify(envoye));
    const e=runDrc().find(x=>/LED1 : échauffement estimé 55 K/.test(x.msg));
    if(!e||e.info)throw new Error("au-delà de 40 K : erreur du DRC");
    S.rule.dTMax=60;
    if(runDrc().some(x=>/échauffement estimé/.test(x.msg)))throw new Error("sous la limite : rien");
    S.rule.dTMax=40;touch();
    if(runDrc().some(x=>/échauffement estimé/.test(x.msg)))throw new Error("la carte a bougé : l'estimation ne vaut plus");
    if(!runDrc().some(x=>x.info&&/l'estimation date d'avant la dernière retouche/.test(x.msg)))throw new Error("périmée : le DRC le dit");
    // la commande de pilotage rend le tableau
    const cmds={}, ancien=global.Pilote;
    global.Pilote={declarer(){return this;},capture(){return this;},commande(n,d){cmds[n]=d;return this;}};
    try{piloteCao("pcb");}finally{global.Pilote=ancien;}
    const t=await cmds.cao_thermique.executer({});
    if(!/- LED1 : 55 K pour 1\.00 W/.test(t))throw new Error("cao_thermique : "+t);
    // la puissance part au fichier
    loadDoc(JSON.parse(serialize()),true);
    if(S.fps.find(f=>f.ref==="LED1").puissance!==1)throw new Error("puissance relue");
  }finally{global.fetch=fetchGarde;suiviFin(reg);loadDoc(JSON.parse(saved),true);}
});
T("lectures de la carte : contour, découpes, interdits, zones, sérigraphie, réglages de pastille",()=>{
  const lire=(q,a)=>[].concat(LECTURE_CAO.pcb[q].fn(a||{})).join("\n");
  loadDoc(exemple1());
  S.board.pts=boardDisquePts(30,20,15);boardChanged();
  if(!/Contour : disque Ø 30 mm, centre \(30, 20\)/.test(lire("carte")))throw new Error("lecture carte : "+lire("carte"));
  loadDoc(exemple1());
  const b=S.board,cx=b.x+b.w/2,cy=b.y+b.h/2;
  S.board.cutouts=[[{x:cx-2,y:cy-1},{x:cx+2,y:cy-1},{x:cx+2,y:cy+1},{x:cx-2,y:cy+1}],boardDisquePts(cx+6,cy,1.5)];
  if(!/Découpes : 1\) 4 sommets de \(/.test(lire("carte"))||!/2\) \d+ sommets/.test(lire("carte")))throw new Error("lecture découpes : "+lire("carte"));
  loadDoc(exemple1());
  S.interdits=[{id:S.nextId++,face:"dessous",pts:boardDisquePts(20,15,6),hMax:null,nom:"Côté LED"}];
  S.rule.hDessus=12;S.rule.hDessous=null;
  const zi=S.interdits[0],luI=lire("interdits");
  if(!/dessus 12 mm, dessous pas de limite/.test(luI)||!new RegExp("zone interdite "+zi.id+" « Côté LED » : dessous, aucun composant").test(luI))throw new Error("lecture interdits : "+luI);
  loadDoc(exemple1());
  const net=netTable()[0].name,z={id:S.nextId++,l:0,net,pts:boardPoly().map(q=>({x:q.x,y:q.y})),connexion:"cms-directe"};
  S.zones.push(z);
  if(!lire("zones").split("\n").some(l=>l.startsWith("- zone "+z.id+" : "+net+" sur ")&&/liaison cms-directe/.test(l)))throw new Error("lecture zones : "+lire("zones"));
  loadDoc(exemple1());
  const fp=S.fps[0],t={id:S.nextId++,shape:"text",text:"LED_UV v1",layer:"silkT",x1:10,y1:5,size:1.2,rot:0,width:0.15};
  S.drawings=(S.drawings||[]).concat(t);fp.refOffX=1.5;fp.refOffY=-2;fp.silk=false;
  const luS=lire("serigraphie");
  if(!new RegExp("dessin "+t.id+" \\(dessus\\) : texte « LED_UV v1 »").test(luS)||!new RegExp("repère "+fp.ref+" décalé de \\(1.5, -2\\)").test(luS))throw new Error("lecture sérigraphie : "+luS);
  loadDoc(exemple1());
  const fq=S.fps.find(f=>padsOf(f).some(q=>q.net)),q0=padsOf(fq).find(q=>q.net);
  fpFreeze(fq);
  fq.pads.forEach((q,i)=>{if(String(q.n)===String(q0.n))Object.entries({connexion:"directe",thermalWidth:0.8,thermalSpokes:2,thermalAngle:315,mask:0.1}).forEach(([k,v])=>fpSetPad(fq,i,k,v));});
  const luC=lire("composant",{ref:fq.ref});
  if(!new RegExp("- "+q0.n+" → .*\\(liaison directe, bras 0.8 mm, 2 bras, bras à 315°, masque 0.1 mm\\)").test(luC))throw new Error("lecture pastille : "+luC);
  loadDoc(exemple1());
});

T("écritures en lot : un échec en cours d'application remet le document d'avant ; CSV sans formule",()=>{
  loadDoc(exemple1());
  S.undo.length=0;
  const avant=serialize();
  S.redo.length=0; S.redo.push("rétablir-avant");          // la pile de l'utilisateur doit survivre à l'échec
  const cmd=ECRITURE_CAO.lot({titre:"essai",verifier:()=>({lignes:[{quoi:"x",avant:1,apres:2}],refus:[]}),
    muter:()=>{S.fps[0].x+=5;S.fps[1].ref="ZZ";throw new Error("boum");},rafraichir:()=>{}});
  let m="";try{cmd.appliquer({lot:[{}]},cmd.proposer({lot:[{}]}));}catch(e){m=e.message;}
  if(!/Échec en appliquant, rien n'est changé : boum/.test(m))throw new Error("message : "+m);
  if(serialize()!==avant)throw new Error("le lot à moitié appliqué est resté");
  if(S.redo.length!==1||S.redo[0]!=="rétablir-avant")throw new Error("la pile de rétablissement a changé : "+S.redo.length);
  for(const [v,att] of [["=HYPERLINK(1)","'=HYPERLINK(1)"],["+3V3","'+3V3"],["-40","-40"],["0402","0402"]])
    if(pcbCsvCell(v)!==att)throw new Error("formule : "+v+" → "+pcbCsvCell(v));
});

T("lectures pour router : liaisons (de pastille a pastille) et contenu d'une fenetre",()=>{
  loadDoc(exemple1());
  S.tracks.splice(0,8); touch();                         // l'exemple est route : on lui retire quelques pistes
  const lire=(q,a)=>[].concat(LECTURE_CAO.pcb[q].fn(a||{})).join("\n");
  const rats=conn(true).rats, L=lire("liaisons").split("\n");
  if(!rats.length)throw new Error("l'exemple 1 devrait avoir des liaisons a router");
  if(L.length!==Math.min(rats.length,151))throw new Error(L.length+" lignes pour "+rats.length+" liaisons");
  if(!L.every(l=>/^- \S+ \[[^\]]+\] : \S+\.\S+ \(x [\d.-]+ y [\d.-]+, [^)]+\) → \S+\.\S+ \(x /.test(l)))throw new Error("forme : "+L.slice(0,3).join(" | "));
  const net=rats[0].net;
  if(!lire("liaisons",{filtre:net}).split("\n").every(l=>l.indexOf("- "+net+" [")===0))throw new Error("filtre sur le net");
  if(lire("liaisons",{filtre:"PAS_DE_NET"})!=="Aucune liaison à router sur ce filtre.")throw new Error("filtre vide");
  const u1=S.fps.find(f=>f.ref==="U1"), pw=padsWorld(u1);
  const xs=pw.map(q=>q.x), ys=pw.map(q=>q.y);
  const z=lire("zone",{x1:Math.min(...xs)-1,y1:Math.min(...ys)-1,x2:Math.max(...xs)+1,y2:Math.max(...ys)+1});
  if(pw.some(q=>z.indexOf("- pastille U1."+q.n+" [")<0))throw new Error("pastilles de U1 absentes : "+z.slice(0,300));
  const t=S.tracks.find(t=>pw.some(q=>(t.x1===q.x&&t.y1===q.y)||(t.x2===q.x&&t.y2===q.y)));
  if(t&&z.indexOf("- piste ["+t.net+"]")<0)throw new Error("piste qui touche U1 absente");
  if(lire("zone",{x1:5,y1:5,x2:5,y2:9})!=="Fenêtre vide : x1 ≠ x2 et y1 ≠ y2.")throw new Error("fenetre vide");
  if(lire("zone",{x1:"a"})!=="Donne la fenêtre en mm : x1, y1, x2, y2.")throw new Error("fenetre illisible");
  if(lire("zone",{x1:-1e5,y1:-1e5,x2:-1e5+1,y2:-1e5+1})!=="Rien dans cette fenêtre.")throw new Error("fenetre hors carte");
  const tout=lire("zone",{x1:-1e4,y1:-1e4,x2:1e4,y2:1e4}).split("\n");
  if(tout.length>201||!/objets de plus|contour/.test(tout[tout.length-1]))throw new Error("borne a 200 objets : "+tout.length);
});

TA("canal de pilotage : cao_router, simule puis charge, une etape, tout ou rien par route",async()=>{
  const cmds={}, ancien=global.Pilote;
  global.Pilote={declarer(){return this;},capture(){return this;},commande(n,d){cmds[n]=d;return this;}};
  try{
    piloteCao("pcb");
    loadDoc(exemple1());
    const retirees=S.tracks.splice(0,8); touch(); S.undo.length=0; S.redo.length=0; S.dirty=false;
    const d=cmds.cao_router;
    if(!(d&&d.ecriture&&d.historique))throw new Error("cao_router : ecriture par l'historique attendue");
    const c=conn(true);
    const bout=(x,y,net)=>{const p=c.padNodes.find(q=>q.q.x===x&&q.q.y===y&&q.q.net===net);return p.fp.ref+"."+p.q.n;};
    const routes=c.rats.slice(0,4).map(r=>({depart:bout(r.x1,r.y1,r.net),arrivee:bout(r.x2,r.y2,r.net)}));
    const u1=S.fps.find(f=>f.ref==="U1"); clearSel(); S.sel.fps.add(u1.id);
    const etat=()=>JSON.stringify([serialize(),S.undo.length,S.redo.length,S.dirty,[...S.sel.fps],S.scale,S.ox,S.oy,S.active,S.avoid]);
    const avant=etat(), docAvant=serialize();
    const prop=d.proposer({routes});
    if(etat()!==avant)throw new Error("proposer a laisse une trace");
    if(!/^route 1 \(\S+\) : posée$/m.test(prop.apres)||!ROUTAGE.apercu||!ROUTAGE.apercu.pistes.length)throw new Error("carte ou apercu : "+prop.apres);
    const ratsAvant=conn(true).rats.length, relevé=prop.resultat;
    d.appliquer({routes},prop);
    if(S.undo.length!==1)throw new Error("une seule etape attendue : "+S.undo.length);
    const cuivre=JSON.parse(serialize()), CU=["fps","tracks","vias","zones","holes","nextId"];
    if(JSON.stringify(CU.map(k=>cuivre[k]))!==relevé)throw new Error("le cuivre applique n'est pas celui de l'apercu");
    if(conn(true).rats.length>=ratsAvant)throw new Error("aucune liaison routee");
    if(ROUTAGE.apercu)throw new Error("l'apercu doit s'effacer au clic");
    if(!/^DRC : \d+ erreurs? avant → \d+ après\.$/m.test(prop.apres))throw new Error("bilan DRC : "+prop.apres);
    undo();
    if(serialize()!==docAvant)throw new Error("Ctrl+Z ne remet pas tout");
    S.undo.length=0;
    /* tout ou rien par route : une bonne, une mauvaise (arrivee sur un autre net), un depart dans le vide */
    const autre=c.padNodes.find(q=>q.q.net&&q.q.net!==c.rats[0].net);
    const mix=[routes[0],{depart:routes[1].depart,arrivee:autre.fp.ref+"."+autre.q.n},{depart:{x:-500,y:-500},arrivee:routes[2].arrivee}];
    const p2=d.proposer({routes:mix});
    if(!/^route 1 .* : posée$/m.test(p2.apres)||!/^route 2 : refusée, \S+ \(\S+\) et \S+ \(\S+\) ne sont pas sur le même net$/m.test(p2.apres)||
       !/^route 3 : refusée, le départ \(-500, -500\) n'est sur le cuivre d'aucun net$/m.test(p2.apres))throw new Error("tout ou rien : "+p2.apres);
    const pistesMix=JSON.parse(p2.resultat)[1].length;
    d.appliquer({routes:mix},p2);
    if(p2.resultat!==null)throw new Error("le document releve doit etre libere au clic");
    const seules=pistesMix-JSON.parse(docAvant).tracks.length;
    if(seules<=0||S.tracks.length!==JSON.parse(docAvant).tracks.length+seules)throw new Error("seule la route posee doit rester");
    undo(); S.undo.length=0;
    /* le document bouge entre la carte et le clic : refus */
    const p3=d.proposer({routes:[routes[0]]});
    S.tracks.push(Object.assign({},S.tracks[0])); touch();
    let m="";try{d.appliquer({routes:[routes[0]]},p3);}catch(e){m=e.message;}
    if(!/a changé depuis la proposition/.test(m)||S.undo.length!==0)throw new Error("carte perimee : "+m);
    if(ROUTAGE.apercu)throw new Error("l'apercu d'une carte perimee doit tomber");
    S.tracks.pop(); touch();
    /* rien d'applicable : refus de la carte */
    m="";try{d.proposer({routes:[{depart:{x:-500,y:-500},arrivee:{x:-490,y:-500}}]});}catch(e){m=e.message;}
    if(!/^Rien n'est posé : route 1 : refusée/.test(m))throw new Error("rien de pose : "+m);
    for(const [a,motif] of [[{},/Rien à router/],[{routes:Array.from({length:21},()=>routes[0])},/20 routes au plus/],[{routes,mode:"sauter"},/pousser ou contourner/]]){
      m="";try{d.proposer(a);}catch(e){m=e.message;}
      if(!motif.test(m))throw new Error("refus attendu "+motif+" : "+m);
    }
    /* les reglages de l'utilisateur ne bougent pas au clic : coins, mode du routeur, couche active, couches vues */
    S.rule.corner="90"; S.rule.route="mark"; S.active=S.cu-1; S.cuL[0].vis=false; touch();
    const pr=d.proposer({routes:[routes[0]]});
    d.appliquer({routes:[routes[0]]},pr);
    if(S.rule.corner!=="90"||S.rule.route!=="mark"||S.active!==S.cu-1||S.cuL[0].vis!==false)
      throw new Error("le clic a change les reglages : "+[S.rule.corner,S.rule.route,S.active,S.cuL[0].vis]);
    undo(); S.undo.length=0; S.rule.corner="45"; S.rule.route="shove"; S.active=0; S.cuL[0].vis=true;
    /* règle « arrondi » : le routeur la garde (90° et libre passent en 45°) et pose des arcs aux coudes */
    S.rule.corner="arc"; touch();
    const parc=d.proposer({routes});
    if(!JSON.parse(parc.resultat)[1].some(isArc)||!ROUTAGE.apercu.pistes.some(isArc))
      throw new Error("cao_router en règle arrondi : aucun arc posé — "+parc.apres);
    if(S.rule.corner!=="arc")throw new Error("la règle de l'utilisateur doit rester : "+S.rule.corner);
    d.refuser(); S.rule.corner="45"; touch();
    /* masquer une couche entre la carte et le clic ne la rend pas perimee */
    const pv=d.proposer({routes:[routes[0]]}); S.cuL[1].vis=false; touch();
    d.appliquer({routes:[routes[0]]},pv);
    if(S.undo.length!==1||S.cuL[1].vis!==false)throw new Error("une couche masquee a rendu la carte perimee, ou a ete remise");
    undo(); S.undo.length=0; S.cuL[1].vis=true;
    /* Refuser dans le panneau efface l'apercu (crochet appele par pilote.js) */
    d.proposer({routes:[routes[0]]});
    if(!ROUTAGE.apercu||typeof d.refuser!=="function")throw new Error("apercu et crochet refuser attendus");
    d.refuser(); if(ROUTAGE.apercu)throw new Error("refuser doit effacer l'apercu");
    /* le DRC affiche n'est pas efface par une proposition */
    runDrc(); const drc=JSON.stringify(S.drc);
    d.proposer({routes:[routes[0]]}); d.refuser();
    if(!S.drcRun||JSON.stringify(S.drc)!==drc)throw new Error("la proposition a efface le DRC");
    /* un geste en cours dans l'editeur : refus, rien n'est detruit */
    S.zoneDraft={pts:[]};
    m="";try{d.proposer({routes:[routes[0]]});}catch(e){m=e.message;}
    S.zoneDraft=null;
    if(!/tracé est en cours/.test(m))throw new Error("geste en cours : "+m);
    /* deux pastilles de nets differents ; trop de points dans le lot */
    m="";try{d.proposer({routes:[{depart:routes[0].depart,arrivee:autre.fp.ref+"."+autre.q.n}]});}catch(e){m=e.message;}
    if(!/ne sont pas sur le même net/.test(m))throw new Error("nets differents : "+m);
    m="";try{d.proposer({routes:Array.from({length:6},()=>Object.assign({},routes[0],{points:Array.from({length:200},()=>({x:1,y:1}))}))});}catch(e){m=e.message;}
    if(!/1000 points de passage au plus/.test(m))throw new Error("points du lot : "+m);
    /* changer de couche en chemin : une via a l'aller, une au retour sur la pastille */
    const r0=c.rats[0], mx=(r0.x1+r0.x2)/2, my=(r0.y1+r0.y2)/2+2;
    const bas=LECTURE_CAO.aides.nomCouchePcb(S.cu-1);
    const p4=d.proposer({routes:[{depart:routes[0].depart,points:[{x:mx,y:my,couche:bas}],arrivee:routes[0].arrivee,largeur:0.42}]});
    if(!/^route 1 .* : posée$/m.test(p4.apres)||!(ROUTAGE.apercu.vias.length>=1&&ROUTAGE.apercu.pistes.some(t=>t.l===S.cu-1)))
      throw new Error("changement de couche : "+p4.apres);
    if(!ROUTAGE.apercu.pistes.filter(t=>t.l===S.cu-1).every(t=>t.w===0.42))throw new Error("la largeur demandee doit tenir apres la via");
  }finally{global.Pilote=ancien;}
});

TA("canal de pilotage : cao_paire, une paire declaree routee en un lot",async()=>{
  const cmds={}, ancien=global.Pilote;
  global.Pilote={declarer(){return this;},capture(){return this;},commande(n,d){cmds[n]=d;return this;}};
  try{
    piloteCao("pcb");
    loadDoc(exemple2());
    const pair=S.dpPairs[0];
    S.tracks=S.tracks.filter(t=>t.net!==pair.p&&t.net!==pair.n); touch(); S.undo.length=0;
    const pads=net=>S.fps.flatMap(f=>padsWorld(f).filter(q=>q.net===net).map(q=>({f,q})));
    const P=pads(pair.p), N=pads(pair.n);
    // les deux bouts : la pastille de N la plus proche de chaque pastille de P
    const bouts=P.map(a=>{const b=N.reduce((m,x)=>Math.hypot(x.q.x-a.q.x,x.q.y-a.q.y)<Math.hypot(m.q.x-a.q.x,m.q.y-a.q.y)?x:m);return {x:(a.q.x+b.q.x)/2,y:(a.q.y+b.q.y)/2,ref:a.f.ref};});
    const d=cmds.cao_paire;
    const prop=d.proposer({paire:pair.name.toLowerCase(),depart:{x:bouts[0].x,y:bouts[0].y},arrivee:{x:bouts[1].x,y:bouts[1].y}});
    if(!/^paire usb \(USB_DP \/ USB_DM\) : posée$/m.test(prop.apres)||!ROUTAGE.apercu.pistes.some(t=>t.net===pair.p)||!ROUTAGE.apercu.pistes.some(t=>t.net===pair.n))
      throw new Error("carte : "+prop.apres);
    const avant=serialize();
    d.appliquer({paire:"usb"},prop);
    if(S.undo.length!==1||!S.tracks.some(t=>t.net===pair.p)||!S.tracks.some(t=>t.net===pair.n))throw new Error("paire non posee en une etape");
    undo();
    if(serialize()!==avant)throw new Error("Ctrl+Z ne remet pas tout");
    const refus=async(a,motif)=>{let m="";try{d.proposer(a);}catch(e){m=e.message;}if(!motif.test(m))throw new Error("refus attendu "+motif+" : "+m);};
    await refus({paire:"HDMI",depart:{x:bouts[0].x,y:bouts[0].y},arrivee:{x:bouts[1].x,y:bouts[1].y}},/paire « HDMI » inconnue \(USB\)/);
    await refus({paire:"USB",depart:{x:-400,y:-400},arrivee:{x:bouts[1].x,y:bouts[1].y}},/pas de départ de la paire/);
    await refus({paire:"USB",depart:{x:bouts[0].x,y:bouts[0].y},arrivee:{x:bouts[1].x,y:bouts[1].y},mode:"sauter"},/pousser ou contourner/);
    if(S.undo.length!==0||serialize()!==avant)throw new Error("un refus a laisse une trace");
  }finally{global.Pilote=ancien;}
});

T("bouton Chemin auto : la liaison de la pastille cliquée en une étape ; sinon la raison, et rien de posé",()=>{
  const garde=serialize(), pied=()=>document.getElementById("fHint").textContent;
  try{
    loadDoc(exemple1());
    S.tracks=[];S.vias=[];touch();clearSel();S.hlNet=null;S.undo.length=0;
    const avant=serialize(), refus=re=>{
      if(cheminGeste()||!re.test(pied()))throw new Error("refus "+re+" : "+pied());
      if(serialize()!==avant||S.undo.length)throw new Error("un refus a écrit ("+re+")");
    };
    refus(/rien n'est posé — cliquez d'abord une pastille/);
    // une liaison assez longue pour y enfermer un bout
    const c=conn(true), rat=c.rats.find(r=>dist(r.x1,r.y1,r.x2,r.y2)>6), reste=c.rats.length;
    const fp=S.fps.find(f=>padsWorld(f).some(q=>q.net===rat.net&&dist(q.x,q.y,rat.x1,rat.y1)<1e-6));
    S.sel.fps.add(fp.id);
    S.selPad={id:fp.id,k:padsWorld(fp).findIndex(q=>q.net===rat.net&&dist(q.x,q.y,rat.x1,rat.y1)<1e-6)};
    S.route={};refus(/Un tracé est en cours/);S.route=null;
    // enfermé par un mur sur toutes les couches : pas de chemin, et la raison
    const mur=[];
    for(let l=0;l<S.cu;l++)for(const [a,b,e,f] of [[-2,-2,2,-2],[2,-2,2,2],[2,2,-2,2],[-2,2,-2,-2]])
      mur.push({l,net:"MUR",w:0.3,x1:rat.x1+a,y1:rat.y1+b,x2:rat.x1+e,y2:rat.y1+f});
    const seul=S.tracks;S.tracks=mur;touch();
    if(cheminGeste()||!/rien n'est posé — aucun chemin/.test(pied())||S.undo.length)throw new Error("enfermé : "+pied());
    S.tracks=seul;touch();
    if(serialize()!==avant)throw new Error("le mur n'est pas retiré");
    if(!cheminGeste())throw new Error("liaison non posée : "+pied());
    if(!/^Chemin auto : .+ → .+ mm, \d+ via\(s\)\. DRC/.test(pied()))throw new Error("bilan : "+pied());
    if(conn(true).rats.length!==reste-1)throw new Error("liaisons : "+conn(true).rats.length+", "+(reste-1)+" attendues");
    if(S.undo.length!==1||!S.tracks.length)throw new Error("une étape et du cuivre attendus : "+S.undo.length);
    undo();
    if(serialize()!==avant)throw new Error("Ctrl+Z ne retire pas la piste");
    // un net tout routé (ou sans liaison) : rien à faire, et il le dit
    S.hlNet="NET_QUI_N_EXISTE_PAS";clearSel();
    refus(/plus de liaison à router/);
  }finally{S.route=null;loadDoc(JSON.parse(garde),true);}
});

TA("chemin-auto : cao_chemin propose des points que cao_router pose, sans rien écrire",async()=>{
  const cmds={}, ancien=global.Pilote;
  global.Pilote={declarer(){return this;},capture(){return this;},commande(n,d){cmds[n]=d;return this;}};
  const garde={doc:serialize(),undo:S.undo.slice(),redo:S.redo.slice()};
  try{
    piloteCao("pcb");
    const d=cmds.cao_chemin;
    if(!d||d.ecriture||typeof d.executer!=="function")throw new Error("cao_chemin est une lecture");
    loadDoc(exemple1());
    S.tracks=[];S.vias=[];touch();                       // l'exemple dérouté : toutes ses liaisons sont à faire
    const c=conn(true), parPos=new Map(c.padNodes.map(q=>[q.q.x+","+q.q.y+","+q.q.net,q]));
    const nom=(x,y,net)=>{const p=parPos.get(x+","+y+","+net);return p&&p.fp.ref+"."+p.q.n;};
    const liaisons=c.rats.map(r=>({depart:nom(r.x1,r.y1,r.net),arrivee:nom(r.x2,r.y2,r.net)})).filter(l=>l.depart&&l.arrivee).slice(0,4);
    if(liaisons.length<3)throw new Error("l'exemple doit avoir des liaisons de pastille à pastille : "+liaisons.length);
    S.undo.length=0;
    const avant=serialize(), t0=Date.now();
    const r=await d.executer({liaisons});
    if(serialize()!==avant||S.undo.length)throw new Error("cao_chemin a écrit");
    if(r.routes.length!==liaisons.length)throw new Error("chemins : "+JSON.stringify(r.resultats));
    const P=boardPoly();
    for(const rt of r.routes){
      for(const p of rt.points)if(!inPoly(p.x,p.y,P))throw new Error("point hors de la carte : "+JSON.stringify(p));
      for(let k=1;k<rt.points.length;k++){
        const dx=Math.abs(rt.points[k].x-rt.points[k-1].x), dy=Math.abs(rt.points[k].y-rt.points[k-1].y);
        if(!(dx<1e-6||dy<1e-6||Math.abs(dx-dy)<2e-3))throw new Error("segment hors 45° : "+JSON.stringify(rt.points.slice(k-1,k+1)));
      }
    }
    // les routes proposées passent la carte de cao_router : chacune posée, puis appliquées en une étape
    const routeur=cmds.cao_router, prop=routeur.proposer({routes:r.routes});
    const lignes=prop.apres.split("\n").filter(l=>/^route /.test(l));
    if(lignes.length!==liaisons.length||!lignes.every(l=>/: posée$/.test(l)))throw new Error("cao_router : "+prop.apres+" / routes : "+JSON.stringify(r.routes));
    const restantes=conn(true).rats.length;
    routeur.appliquer({routes:r.routes},prop);
    if(conn(true).rats.length!==restantes-liaisons.length)throw new Error("liaisons restantes : "+conn(true).rats.length+" au lieu de "+(restantes-liaisons.length));
    // refus par liaison, sans arrêter l'appel ; refus de l'appel entier
    const r2=await d.executer({liaisons:[{depart:"ZZ9.1",arrivee:liaisons[0].arrivee},{depart:liaisons[0].depart,arrivee:liaisons[1].arrivee}]});
    if(r2.resultats[0].trouve||!/introuvable/.test(r2.resultats[0].raison))throw new Error("pastille inconnue : "+JSON.stringify(r2.resultats[0]));
    const memeNet=c.rats[0].net===c.rats[1].net;
    if(!memeNet&&(r2.resultats[1].trouve||!/pas sur le même net/.test(r2.resultats[1].raison)))throw new Error("nets différents : "+JSON.stringify(r2.resultats[1]));
    for(const [a,motif] of [[{liaisons:[]},/de 1 à 20/],[{liaisons:liaisons,pas:0}, /« pas »/],[{liaisons:Array(21).fill(liaisons[0])},/de 1 à 20/]]){
      let m="";try{await d.executer(a);}catch(e){m=e.message;}
      if(!motif.test(m))throw new Error("refus attendu "+motif+" : "+m);
    }
    if(Date.now()-t0>20000)throw new Error("trop lent : "+(Date.now()-t0)+" ms");
  }finally{
    global.Pilote=ancien;
    loadDoc(JSON.parse(garde.doc),true);S.undo=garde.undo;S.redo=garde.redo;
  }
});

TA("chemin-auto : une paire déclarée, son axe proposé, posée par cao_paire",async()=>{
  const cmds={}, ancien=global.Pilote;
  global.Pilote={declarer(){return this;},capture(){return this;},commande(n,d){cmds[n]=d;return this;}};
  const garde={doc:serialize(),undo:S.undo.slice(),redo:S.redo.slice()};
  try{
    piloteCao("pcb");
    loadDoc(exemple2());
    const pair=S.dpPairs[0];
    S.tracks=S.tracks.filter(t=>t.net!==pair.p&&t.net!==pair.n); touch();
    const pads=net=>S.fps.flatMap(f=>padsWorld(f).filter(q=>q.net===net).map(q=>({f,q,nom:f.ref+"."+q.n})));
    const P=pads(pair.p), N=pads(pair.n);
    const proche=a=>N.reduce((m,x)=>Math.hypot(x.q.x-a.q.x,x.q.y-a.q.y)<Math.hypot(m.q.x-a.q.x,m.q.y-a.q.y)?x:m);
    const li={paire:pair.name.toLowerCase(),depart:[P[0].nom,proche(P[0]).nom],arrivee:[P[1].nom,proche(P[1]).nom]};
    const avant=serialize();
    const r=await cmds.cao_chemin.executer({liaisons:[li]});
    if(serialize()!==avant)throw new Error("cao_chemin a écrit");
    if(r.routes.length||r.paires.length!==1||!r.resultats[0].trouve||r.resultats[0].paire!==pair.name)throw new Error("paire : "+JSON.stringify(r));
    const pp=r.paires[0];
    if(Math.abs(pp.depart.x-(P[0].q.x+proche(P[0]).q.x)/2)>1e-3)throw new Error("départ : le milieu des deux pastilles "+JSON.stringify(pp));
    const prop=cmds.cao_paire.proposer(pp);
    if(!/: posée$/m.test(prop.apres))throw new Error("cao_paire : "+prop.apres+" / "+JSON.stringify(pp));
    // un mur d'un autre net sur la ligne droite : l'axe le contourne, et la paire se pose encore
    S.tracks.push({l:0,net:"MUR",w:0.5,x1:20,y1:17,x2:20,y2:22.5});touch();
    const rm=await cmds.cao_chemin.executer({liaisons:[li]});
    const pm=rm.paires[0];
    if(!pm||!pm.points.length)throw new Error("détour attendu : "+JSON.stringify(rm));
    const propm=cmds.cao_paire.proposer(pm);
    if(!/: posée$/m.test(propm.apres))throw new Error("cao_paire avec détour : "+propm.apres+" / "+JSON.stringify(pm));
    S.tracks.pop();touch();
    // refus : paire inconnue, bouts qui ne sont pas ses deux nets, largeur imposée
    for(const [a,motif] of [[Object.assign({},li,{paire:"HDMI"}),/paire « HDMI » inconnue/],
                            [Object.assign({},li,{depart:[P[0].nom,P[1].nom]}),/ne sont pas les deux nets/],
                            [Object.assign({},li,{depart:P[0].nom}),/\[« REF\.pastille »/],
                            [Object.assign({},li,{largeur:0.3}),/règle/]]){
      const x=await cmds.cao_chemin.executer({liaisons:[a]});
      if(x.resultats[0].trouve||!motif.test(x.resultats[0].raison))throw new Error("refus attendu "+motif+" : "+JSON.stringify(x.resultats[0]));
    }
  }finally{
    global.Pilote=ancien;
    loadDoc(JSON.parse(garde.doc),true);S.undo=garde.undo;S.redo=garde.redo;
  }
});

TA("chemin-auto : un mur sur le dessus fait passer dessous par deux vias ; sans issue, une raison",async()=>{
  const cmds={}, ancien=global.Pilote;
  global.Pilote={declarer(){return this;},capture(){return this;},commande(n,d){cmds[n]=d;return this;}};
  const garde={doc:serialize(),undo:S.undo.slice(),redo:S.redo.slice()};
  try{
    piloteCao("pcb");
    loadDoc(exemple1());
    carteVide();
    S.board={x:0,y:0,w:50,h:30,pts:null};
    const A=mkFp("R1","","0603",2);A.x=10;A.y=15;A.nets={1:"SIG",2:"Z1"};
    const B=mkFp("R2","","0603",2);B.x=40;B.y=15;B.nets={1:"SIG",2:"Z2"};
    S.fps.push(A,B);
    S.tracks.push({l:0,net:"MUR",w:0.5,x1:25,y1:0,x2:25,y2:30});   // le dessus coupé d'un bord à l'autre
    touch();
    const li={depart:"R1.1",arrivee:"R2.1"};
    const r=await cmds.cao_chemin.executer({liaisons:[li]});
    const res=r.resultats[0], rt=r.routes[0];
    if(!res.trouve||res.vias!==2)throw new Error("deux vias attendues : "+JSON.stringify(r));
    const bas=LECTURE_CAO.aides.nomCouchePcb(S.cu-1), haut=LECTURE_CAO.aides.nomCouchePcb(0);
    const couches=rt.points.filter(p=>p.couche).map(p=>p.couche);
    if(couches.join()!==[bas,haut].join())throw new Error("dessous puis retour dessus : "+JSON.stringify(rt.points));
    const ix=rt.points.findIndex(p=>p.couche===bas), iy=rt.points.findIndex(p=>p.couche===haut);
    if(!(rt.points[ix-1].x<25&&rt.points[iy-1].x>25))throw new Error("les vias de part et d'autre du mur : "+JSON.stringify(rt.points));
    const prop=cmds.cao_router.proposer({routes:r.routes});
    if(!/^route 1 \(SIG\) : posée$/m.test(prop.apres))throw new Error("cao_router : "+prop.apres+" / "+JSON.stringify(rt));
    // le mur aussi dessous : plus d'issue, la raison le dit
    S.tracks.push({l:S.cu-1,net:"MUR",w:0.5,x1:25,y1:0,x2:25,y2:30});touch();
    const r2=await cmds.cao_chemin.executer({liaisons:[li]});
    if(r2.resultats[0].trouve||!/aucun chemin sur la grille de 0.25 mm/.test(r2.resultats[0].raison)||r2.routes.length)
      throw new Error("sans issue : "+JSON.stringify(r2));
  }finally{
    global.Pilote=ancien;
    loadDoc(JSON.parse(garde.doc),true);S.undo=garde.undo;S.redo=garde.redo;
  }
});

TA("chemin-auto : une paire passe sous un mur par deux vias de paire, que cao_paire pose",async()=>{
  const cmds={}, ancien=global.Pilote;
  global.Pilote={declarer(){return this;},capture(){return this;},commande(n,d){cmds[n]=d;return this;}};
  const garde={doc:serialize(),undo:S.undo.slice(),redo:S.redo.slice()};
  try{
    piloteCao("pcb");
    loadDoc(exemple1());
    carteVide();S.dpPairs=[];S.dpRules=[];
    setCuCount(2,true);
    S.board={x:0,y:0,w:50,h:30,pts:null};
    // deux 0603 debout : P et N l'un au-dessus de l'autre, la paire sort vers ±x
    const A=mkFp("R1","","0603",2);A.x=8;A.y=15;A.rot=90;A.nets={1:"USB_DP",2:"USB_DM"};
    const B=mkFp("R2","","0603",2);B.x=42;B.y=15;B.rot=90;B.nets={1:"USB_DP",2:"USB_DM"};
    S.fps.push(A,B);
    S.tracks.push({l:0,net:"MUR",w:0.5,x1:25,y1:0,x2:25,y2:30});   // le dessus coupé d'un bord à l'autre
    touch();
    if(dpAutoAll()!==1)throw new Error("la paire USB devait se déclarer");
    const li={paire:S.dpPairs[0].name,depart:["R1.1","R1.2"],arrivee:["R2.1","R2.2"]};
    const avant=serialize();
    const r=await cmds.cao_chemin.executer({liaisons:[li]});
    if(serialize()!==avant)throw new Error("cao_chemin a écrit");
    const res=r.resultats[0], pp=r.paires[0];
    if(!res.trouve||res.vias!==2||!pp)throw new Error("deux vias de paire attendues : "+JSON.stringify(r));
    const bas=LECTURE_CAO.aides.nomCouchePcb(1), haut=LECTURE_CAO.aides.nomCouchePcb(0);
    const couches=pp.points.concat([pp.arrivee]).filter(p=>p.couche).map(p=>p.couche);
    if(couches.join()!==[bas,haut].join())throw new Error("dessous puis retour dessus : "+JSON.stringify(pp));
    const av=S.vias.length, drc0=new Set(runDrc().filter(e=>!e.info).map(e=>e.msg)), prop=cmds.cao_paire.proposer(pp);
    if(!/: posée$/m.test(prop.apres))throw new Error("cao_paire : "+prop.apres+" / "+JSON.stringify(pp));
    cmds.cao_paire.appliquer(pp,prop);
    if(S.vias.length!==av+4)throw new Error("deux vias par via de paire : "+(S.vias.length-av));
    if(S.vias.slice(av).filter(v=>v.x<25).length!==2)throw new Error("une via de paire de part et d'autre du mur : "+JSON.stringify(S.vias.slice(av)));
    const err=runDrc().filter(e=>!e.info&&!drc0.has(e.msg));     // la zone d'exemple1 déborde déjà de la petite carte
    if(err.length)throw new Error("DRC : "+err.map(e=>e.msg).join(" ; "));
    if(conn(true).rats.some(x=>x.net==="USB_DP"||x.net==="USB_DM"))throw new Error("la paire n'est pas reliée");
  }finally{
    global.Pilote=ancien;
    loadDoc(JSON.parse(garde.doc),true);S.undo=garde.undo;S.redo=garde.redo;
  }
});

/* La carte d'essai des vias de paire : deux 0603 debout, la paire USB entre
   eux, le dessus coupé d'un mur ; `plus` y ajoute du cuivre. Rend la réponse
   de cao_chemin et, si une paire est proposée, ce qu'en dit cao_paire. */
async function cheminPaireMur(cmds,plus,regle){
  loadDoc(exemple1());
  carteVide();S.dpPairs=[];S.dpRules=regle?[normDpRule(regle,0,2)]:[];
  setCuCount(2,true);
  S.board={x:0,y:0,w:50,h:30,pts:null};
  const A=mkFp("R1","","0603",2);A.x=8;A.y=15;A.rot=90;A.nets={1:"USB_DP",2:"USB_DM"};
  const B=mkFp("R2","","0603",2);B.x=42;B.y=15;B.rot=90;B.nets={1:"USB_DP",2:"USB_DM"};
  S.fps.push(A,B);
  S.tracks.push({l:0,net:"MUR",w:0.5,x1:25,y1:0,x2:25,y2:30});
  plus();touch();
  if(dpAutoAll()!==1)throw new Error("la paire USB devait se déclarer");
  const r=await cmds.cao_chemin.executer({liaisons:[{paire:S.dpPairs[0].name,depart:["R1.1","R1.2"],arrivee:["R2.1","R2.2"]}]});
  let dit=null;
  if(r.paires[0]){try{dit=cmds.cao_paire.proposer(r.paires[0]).apres;}catch(e){dit=e.message;}}
  return {r,dit};
}
/* Les vias d'une paire tombent en avant du point (l'éventail) et à la grille de
   la page : le disque réservé par cao_chemin les couvre. Une via d'un autre net
   en biais devant le point : avant, « trouvé » puis « vias de la paire
   refusées ». */
TA("chemin-auto : le disque d'une via de paire couvre les vias que cao_paire pose",async()=>{
  const cmds={}, ancien=global.Pilote;
  global.Pilote={declarer(){return this;},capture(){return this;},commande(n,d){cmds[n]=d;return this;}};
  const garde={doc:serialize(),undo:S.undo.slice(),redo:S.redo.slice()};
  try{
    piloteCao("pcb");
    const n=Math.hypot(0.276,0.401);
    const {r,dit}=await cheminPaireMur(cmds,()=>{
      S.tracks.push({l:1,net:"MUR",w:0.5,x1:22.4,y1:0,x2:22.4,y2:30});        // dessous, un mur avant le premier
      S.vias.push({x:r3(23.75+0.276/n*1.27),y:r3(15+0.401/n*1.27),d:0.6,drill:0.3,net:"MUR",a:0,b:1});
    });
    if(r.resultats[0].trouve&&!/: posée$/m.test(dit))throw new Error("cao_chemin trouve, cao_paire refuse : "+dit+" / "+JSON.stringify(r.paires[0]));
  }finally{
    global.Pilote=ancien;
    loadDoc(JSON.parse(garde.doc),true);S.undo=garde.undo;S.redo=garde.redo;
  }
});
/* Une paire large : la porte de dpGate est loin devant ses pastilles, la via
   de retour ne se pose pas avant. Avant : « deux vias » puis « croisées ». */
TA("chemin-auto : paire large, la via de retour laisse la place de la porte",async()=>{
  const cmds={}, ancien=global.Pilote;
  global.Pilote={declarer(){return this;},capture(){return this;},commande(n,d){cmds[n]=d;return this;}};
  const garde={doc:serialize(),undo:S.undo.slice(),redo:S.redo.slice()};
  try{
    piloteCao("pcb");
    const {r,dit}=await cheminPaireMur(cmds,()=>{},{minW:0.8,prefW:0.8,maxW:0.8,minGap:0.2,prefGap:0.2,maxGap:0.2});
    if(!r.resultats[0].trouve||r.resultats[0].vias!==2)throw new Error("deux vias attendues : "+JSON.stringify(r.resultats));
    if(!/: posée$/m.test(dit))throw new Error("cao_paire : "+dit+" / "+JSON.stringify(r.paires[0]));
  }finally{
    global.Pilote=ancien;
    loadDoc(JSON.parse(garde.doc),true);S.undo=garde.undo;S.redo=garde.redo;
  }
});

/* Une arrivée libre, loin du cuivre de la paire : la paire s'y arrête (pose en plusieurs
   fois). Une arrivée sur ses pastilles (le milieu que rend cao_chemin) doit s'y accrocher :
   sinon refusée, rien de posé (avant : « posée », une paire pendante). */
TA("canal de pilotage : cao_paire, arrivée libre posée, arrivée sur les pastilles accrochée ou refusée",async()=>{
  const cmds={}, ancien=global.Pilote;
  global.Pilote={declarer(){return this;},capture(){return this;},commande(n,d){cmds[n]=d;return this;}};
  const garde={doc:serialize(),undo:S.undo.slice(),redo:S.redo.slice()};
  try{
    piloteCao("pcb");
    loadDoc(exemple1());
    carteVide();S.dpPairs=[];S.dpRules=[];
    setCuCount(2,true);
    S.board={x:0,y:0,w:50,h:30,pts:null};
    const A=mkFp("R1","","0603",2);A.x=8;A.y=15;A.rot=90;A.nets={1:"USB_DP",2:"USB_DM"};
    const B=mkFp("R2","","0603",2);B.x=42;B.y=15;B.rot=90;B.nets={1:"USB_DP",2:"USB_DM"};
    S.fps.push(A,B);touch();
    if(dpAutoAll()!==1)throw new Error("la paire USB devait se déclarer");
    const libre=cmds.cao_paire.proposer({paire:"USB",depart:{x:8,y:15},arrivee:{x:20,y:15}});
    if(!/: posée$/m.test(libre.apres))throw new Error("arrivée libre : "+libre.apres);
    const avant=serialize();
    let m="",dit="";try{dit=cmds.cao_paire.proposer({paire:"USB",depart:{x:8,y:15},arrivee:{x:41.2,y:15}}).apres;}catch(e){m=e.message;}
    if(m){
      if(!/l'arrivée \(41\.2, 15\) n'est pas accrochée par les deux pistes/.test(m))throw new Error("refus attendu : "+m);
      if(serialize()!==avant)throw new Error("un refus a laissé une trace");
    }else if(!/: posée$/m.test(dit))throw new Error("arrivée sur les pastilles : "+dit);
  }finally{
    global.Pilote=ancien;
    loadDoc(JSON.parse(garde.doc),true);S.undo=garde.undo;S.redo=garde.redo;
  }
});

TA("canal de pilotage : cao_score, routage (liaisons, DRC, vias, longueur) et placement (serveur)",async()=>{
  const cmds={}, ancien=global.Pilote, fetchGarde=global.fetch;
  global.Pilote={declarer(){return this;},capture(){return this;},commande(n,d){cmds[n]=d;return this;}};
  try{
    piloteCao("pcb");
    const d=cmds.cao_score;
    if(!d||d.ecriture)throw new Error("cao_score est une lecture");
    loadDoc(exemple1());
    const lire=()=>d.executer({quoi:"routage"});
    const avant=serialize(), t1=await lire();
    const L=S.tracks.reduce((t,x)=>t+trkLen(x),0);
    if(!new RegExp("liaisons restantes : "+conn(true).unrouted+"\\n").test(t1)||!new RegExp("vias : "+S.vias.length+" ; longueur totale de pistes : "+r3(L)+" mm").test(t1))
      throw new Error("routage : "+t1);
    S.tracks.splice(0,8); touch();
    const t2=await lire(), u=conn(true).unrouted;
    if(!u||!new RegExp("liaisons restantes : "+u+"\\n").test(t2))throw new Error("carte abimee : "+t2);
    const tot=s=>+s.match(/total indicatif : ([\d.]+)/)[1];
    if(!(tot(t2)>tot(t1)))throw new Error("le total doit monter quand il reste des liaisons");
    loadDoc(JSON.parse(avant),true);
    if(serialize()!==avant)throw new Error("une lecture a ecrit");
    /* placement : le document du panneau part au serveur ; une reponse en erreur est un refus clair */
    let corps=null;
    global.fetch=async(url,o)=>{ corps=o.body; return {ok:true,status:200,json:async()=>({succes:true,hpwl_mm:123.456,top_contributeurs:[{ref:"U1"}]})}; };
    const tp=await d.executer({quoi:"placement"});
    if(corps!==JSON.stringify(PLACEMENT_SCORE.documentPcb())||!/HPWL\) : 123\.456 mm/.test(tp)||!/top_contributeurs : \[\{"ref":"U1"\}\]/.test(tp))throw new Error("placement : "+tp);
    global.fetch=async()=>({ok:false,status:500,json:async()=>null});
    let m="";try{await d.executer({quoi:"placement"});}catch(e){m=e.message;}
    if(!/n'a pas pu scorer le placement : HTTP 500/.test(m))throw new Error("erreur serveur : "+m);
    m="";try{await d.executer({quoi:"tout"});}catch(e){m=e.message;}
    if(!/routage ou placement/.test(m))throw new Error("quoi inconnu : "+m);
  }finally{global.Pilote=ancien; global.fetch=fetchGarde;}
});

T("zones interdites : les noms voisins ne se chevauchent pas",()=>{
  const o=[], h=1;
  const a=interditEtiquetteY(o,0,30,0,h);     // garde MH100, nom long
  const b=interditEtiquetteY(o,0,30,0,h);     // même trou, autre face : ligne suivante
  const c=interditEtiquetteY(o,20,50,0,h);    // MH101 à droite, son nom croise les deux
  const d=interditEtiquetteY(o,60,80,0,h);    // assez loin : reste en haut
  if(a!==0||b!==1||c!==2||d!==0)throw new Error([a,b,c,d].join(","));
});

/* ---------- édition à la Altium (46-edition.js) ---------- */
function editionDecor(){
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.cuts=[];S.drawings=[];S.holes=[];clearSel();S.filtre={};
  setGridStep(0.5);S.scale=20;S.ox=0;S.oy=0;S.origin.x=0;S.origin.y=0;S.avoid=false;S.flip=false;
  const mk=(ref,x,y)=>{const f=mkFp(ref,"10k","R_0603",2);f.x=x;f.y=y;f.nets={1:"A",2:""};S.fps.push(f);return f;};
  const R1=mk("R1",10,10), R2=mk("R2",23,14), R3=mk("R3",30,20);
  S.tracks.push({l:0,net:"A",w:0.3,x1:5,y1:40,x2:15,y2:40},{l:0,net:"B",w:0.5,x1:5,y1:45,x2:15,y2:45},
                {l:0,net:"A",w:0.3,x1:20,y1:40,x2:30,y2:40});
  setMode("select");S.active=0;touch();
  return {R1,R2,R3};
}
T("filtre de sélection : le clic et le lasso ignorent les types exclus",()=>{
  editionDecor();
  if(!(hitTest(10,40)||{}).track)throw new Error("la piste devait se prendre");
  S.filtre.tracks=false;
  const h=hitTest(10,40);
  if(h&&h.track)throw new Error("piste exclue par le filtre, prise quand même");
  S.tracks.forEach(t=>S.sel.tracks.add(t));S.sel.fps.add(S.fps[0].id);
  filtreAppliquer();
  if(S.sel.tracks.size||S.sel.fps.size!==1)throw new Error("le filtre devait retirer les pistes seules");
  setMode("meander");
  if(!filtreOk("tracks"))throw new Error("hors Sélection, le filtre ne doit pas jouer");
  setMode("select");S.filtre={};
});
T("verrou : ni supprimé ni déplacé, gardé à l'enregistrement",()=>{
  const {R1}=editionDecor();
  clearSel();S.sel.fps.add(R1.id);verrouPoser(true);
  const t=S.tracks[0];clearSel();S.sel.tracks.add(t);verrouPoser(true);
  S.sel.fps.add(R1.id);deleteSel();
  if(!fpById(R1.id)||S.tracks.indexOf(t)<0)throw new Error("un objet verrouillé a été supprimé");
  const x=R1.x;clearSel();S.sel.fps.add(R1.id);alignerFps("gauche");rotateSel();
  if(R1.x!==x||R1.rot)throw new Error("un composant verrouillé a bougé");
  loadDoc(JSON.parse(serialize()),true);
  const f=S.fps.find(o=>o.ref==="R1");
  if(!f||!f.locked||!S.tracks[0].locked)throw new Error("le verrou s'est perdu à la relecture");
  clearSel();S.sel.fps.add(f.id);verrouPoser(false);deleteSel();
  if(S.fps.find(o=>o.ref==="R1"))throw new Error("déverrouillé, il devait partir");
});
T("aligner et répartir les composants",()=>{
  const {R1,R2,R3}=editionDecor();
  clearSel();[R1,R2,R3].forEach(f=>S.sel.fps.add(f.id));
  alignerFps("gauche");
  const x1=[R1,R2,R3].map(f=>fpBBox(f).x1);
  if(Math.max(...x1)-Math.min(...x1)>1e-3)throw new Error("bords gauches : "+x1);
  alignerFps("centreY");
  const cy=[R1,R2,R3].map(f=>{const b=fpBBox(f);return (b.y1+b.y2)/2;});
  if(Math.max(...cy)-Math.min(...cy)>1e-3)throw new Error("centres : "+cy);
  R2.x=12;R3.x=40;touch();
  alignerFps("repH");
  const B=[R1,R2,R3].map(fpBBox).sort((a,b)=>a.x1-b.x1);
  const g1=B[1].x1-B[0].x2, g2=B[2].x1-B[1].x2;
  if(Math.abs(g1-g2)>2e-3)throw new Error("vides inégaux : "+g1+" / "+g2);
  undo();
});
T("sélectionner les semblables : même net, même largeur",()=>{
  editionDecor();
  clearSel();S.sel.tracks.add(S.tracks[0]);
  if(semblables("net")!==1||!S.sel.tracks.has(S.tracks[2]))throw new Error("même net");
  clearSel();S.sel.tracks.add(S.tracks[1]);
  if(semblables("taille")!==0)throw new Error("aucune autre piste de 0,5 mm");
  clearSel();S.sel.fps.add(S.fps[0].id);
  if(semblables("valeur")!==2)throw new Error("même valeur : deux autres résistances");
});
T("collage en réseau : en ligne puis en cercle",()=>{
  const {R1}=editionDecor();
  clearSel();S.sel.fps.add(R1.id);
  if(collageReseau({n:3,mode:"ligne",dx:10,dy:0})!==2)throw new Error("deux copies attendues");
  const xs=S.fps.filter(f=>f.value==="10k").map(f=>r3(f.x)).sort((a,b)=>a-b);
  if(!xs.includes(20)||!xs.includes(30)||S.fps.length!==5)throw new Error("positions : "+xs);
  if(new Set(S.fps.map(f=>f.ref)).size!==S.fps.length)throw new Error("repères en double");
  undo();
  if(S.fps.length!==3)throw new Error("Ctrl+Z devait tout retirer");
  clearSel();S.sel.fps.add(R1.id);
  collageReseau({n:4,mode:"cercle",angle:90,cx:0,cy:0});
  const c=S.fps.slice(3);
  if(c.length!==3||!c.some(f=>Math.abs(f.x-10)<1e-3&&Math.abs(f.y+10)<1e-3)||!c.some(f=>f.rot===180))
    throw new Error("cercle : "+c.map(f=>f.x+","+f.y+"@"+f.rot).join(" "));
});
T("largeur suivante en plein tracé (W)",()=>{
  const {R1,R2}=editionDecor();
  S.tracks=[];touch();
  const a=padsWorld(R1)[0];
  setMode("track");S.active=0;startRoute(a.x,a.y);
  const w0=S.route.w;
  largeurSuivante(1);
  if(!(S.route.w>w0))throw new Error("la largeur devait monter : "+S.route.w);
  const w1=S.route.w;
  updateRoute(a.x+8,a.y);stepRoute();if(S.route)commitRoute();
  setMode("select");
  if(!S.tracks.length||Math.abs(S.tracks[0].w-w1)>1e-9)throw new Error("piste posée à "+(S.tracks[0]||{}).w);
  largeurSuivante(-1);   // hors tracé : sans effet
});
T("unité mil : barre d'état, mesure et saisie de coordonnées",()=>{
  uniteBasculer("mil");
  try{
    if(fmtU(25.4)!=="1000.0"||uLue(100)!==2.54||RP_PCB.mm(2.54)!==100||RP_PCB.unite()!=="mil")
      throw new Error("conversions mil");
  }finally{uniteBasculer("mm");}
  if(fmtU(1.234)!=="1.23")throw new Error("retour au mm");
});

/* ---------- réglages de zone (47-zones.js) ---------- */
function zonesDecor(){
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.cuts=[];S.drawings=[];S.holes=[];clearSel();S.filtre={};
  S.board={x:0,y:0,w:60,h:40,pts:null};
  setGridStep(0.5);S.scale=20;S.ox=0;S.oy=0;S.avoid=false;
  const J=mkFp("J1","","",2);J.style="row";J.pitch=2.54;J.x=20;J.y=20;J.nets={1:"GND",2:"SIG"};S.fps.push(J);
  const z={id:S.nextId++,l:0,net:"GND",pts:[{x:5,y:5},{x:45,y:5},{x:45,y:35},{x:5,y:35}]};
  S.zones.push(z);
  S.tracks.push({l:0,net:"SIG",w:0.3,x1:10,y1:30,x2:40,y2:30});
  touch();
  return {J,z};
}
T("zone : isolement propre, au moins celui des classes, jusqu'au Gerber",()=>{
  const {z}=zonesDecor();
  const base=clrZone(z,"SIG","cu","trk");
  if(Math.abs(base-clrK("GND","SIG","cu","trk"))>1e-9)throw new Error("sans réglage, l'isolement des classes");
  z.isol=1.2;touch();
  if(clrZone(z,"SIG","cu","trk")!==1.2)throw new Error("isolement propre ignoré");
  if(!gerberCopper(0).includes("C,2.7000"))throw new Error("le Gerber devait dégager la piste de 1,2 mm (Ø 2,7)");
  z.isol=0.01;touch();
  if(clrZone(z,"SIG","cu","trk")!==base)throw new Error("jamais sous les classes");
});
T("zone : bras thermiques réglés par la zone, la pastille garde le dernier mot",()=>{
  const {J,z}=zonesDecor();
  const q=padsWorld(J).find(p=>p.net==="GND");
  z.brasNb=2;z.brasLarg=0.6;z.brasEcart=0.7;touch();
  const b=padBras(q,0);
  if(b.bras.length!==2||b.tw!==0.6)throw new Error("bras de la zone : "+b.bras.length+" × "+b.tw);
  if(ecartThermique(q,0)!==0.7)throw new Error("écart de la zone");
  fpSetPad(J,padsOf(J).findIndex(o=>String(o.n)===String(q.n)),"thermalSpokes",3);touch();
  const q2=padsWorld(J).find(p=>p.net==="GND");
  if(q2.thermalSpokes!==3||padBras(q2,0).bras.length!==3)throw new Error("la pastille impose ses bras");
});
T("zone : hachures creusées à l'écran comme au Gerber, cadre gardé",()=>{
  const {z}=zonesDecor();
  const avant=gerberCopper(0);
  z.hachure={pas:2,larg:0.4};touch();
  const H=zoneHachures(z,0);
  if(H.length<200)throw new Error("trop peu de mailles : "+H.length);
  if(H.some(P=>P.some(p=>p.x<5.4-1e-9||p.y<5.4-1e-9)))throw new Error("une maille mord le cadre");
  const apres=gerberCopper(0);
  const n=t=>(t.match(/G36\*/g)||[]).length;
  if(!(n(apres)>=n(avant)+H.length))throw new Error("les mailles devaient partir au Gerber : "+n(avant)+" → "+n(apres));
  if(zoneHachures(z,1).length)throw new Error("pas de maille sur une autre couche");
});
T("région pleine : rien ne la dégage, le DRC voit l'autre cuivre",()=>{
  const {z}=zonesDecor();
  const nG=t=>(t.match(/G36\*/g)||[]).length, g0=nG(gerberCopper(0));
  z.plein=true;touch();
  const out=[];zonesDrc(out);
  if(!out.some(e=>/Région pleine GND.*la piste SIG la touche/.test(e.msg)))throw new Error("piste SIG non signalée : "+out.map(e=>e.msg).join(" | "));
  if(!out.some(e=>/pastille J1\.2/.test(e.msg)))throw new Error("pastille SIG non signalée");
  // la région repeinte, puis l'extérieur de la carte effacé par-dessus (une région, plus une par découpe)
  if(nG(gerberCopper(0))!==g0+2+boardCutouts().length)throw new Error("la région pleine devait être repeinte après les dégagements, puis rognée");
  const r=ipcRemplir(z);
  if(!r||!r.ilots.length||r.ilots.some(o=>o.t.length))throw new Error("IPC-2581 : la région ne doit porter aucun trou");
  delete z.plein;touch();
  const o2=[];zonesDrc(o2);if(o2.length)throw new Error("zone ordinaire : rien à dire ici");
});
T("zone : réglages relus à l'identique, fill rectangle et plan divisé",()=>{
  const {z}=zonesDecor();
  Object.assign(z,{isol:0.5,brasNb:2,brasLarg:0.4,brasEcart:0.6,brasAngle:45,hachure:{pas:1.5,larg:0.3},
                   ilotMin:2,mortGarde:true,nom:"Masse nord"});
  loadDoc(JSON.parse(serialize()),true);
  const r=S.zones[0];
  for(const k of ["isol","brasNb","brasLarg","brasEcart","brasAngle","ilotMin","mortGarde","nom"])
    if(r[k]!==z[k])throw new Error(k+" perdu : "+r[k]);
  if(!r.hachure||r.hachure.pas!==1.5||r.hachure.larg!==0.3)throw new Error("hachure perdue");
  const o={};zoneReglagesLire({isol:-3,brasNb:12,hachure:{pas:0.5,larg:9}},o);
  if(o.isol||o.brasNb||o.hachure.larg!==0.45)throw new Error("valeurs absurdes non bornées : "+JSON.stringify(o));
  // fill : deux coins puis Entrée
  zoneOutil({plein:true,rect:true});
  zoneClick(10,10);zoneClick(20,16);
  closeZone();zoneDialog("GND");
  const nz=S.zones[S.zones.length-1];
  if(!nz.plein||nz.pts.length!==4)throw new Error("fill : rectangle plein attendu");
  // plan divisé : passe devant tout ce qui est sur la couche
  r.priorite=3;touch();
  zoneOutil({divise:true});
  zoneClick(30,10);zoneClick(40,10);zoneClick(40,20);
  closeZone();zoneDialog("SIG");
  const pd=S.zones[S.zones.length-1];
  if(pd.priorite!==4||pd.plein)throw new Error("plan divisé : priorité "+pd.priorite);
  setMode("select");
  if(S.zoneSuivante)throw new Error("l'outil devait s'oublier");
  zonePrioDecaler(pd,-1);if(pd.priorite!==3)throw new Error("ordre de remplissage");
});

/* ---------- vias en série (48-vias.js) ---------- */
T("vias de couture : réseau au pas, retrait du bord, aucun via en faute",()=>{
  const {z}=zonesDecor();
  if(coutureZone(z,{pas:3,pasY:3,retrait:1})!==0)throw new Error("sans zone GND sur une autre couche, un via ne relierait rien");
  S.zones.push({id:S.nextId++,l:1,net:"GND",pts:z.pts.map(p=>({x:p.x,y:p.y}))});touch();
  push();
  const n=coutureZone(z,{pas:3,pasY:3,retrait:1});
  if(n<50)throw new Error("trop peu de vias : "+n);
  const vs=S.vias.filter(v=>v.couture);
  if(vs.length!==n||vs.some(v=>v.net!=="GND"))throw new Error("vias de couture : net ou marque");
  if(vs.some(v=>polyEdgeDist(v.x,v.y,z.pts)<1+v.d/2-1e-9))throw new Error("retrait du bord non tenu");
  // aucun n'empiète sur la piste SIG (y = 30) ni sur J1
  if(vs.some(v=>segDist(v.x,v.y,10,30,40,30)<0.15+v.d/2+clrK("GND","SIG","cu","via")-1e-6))throw new Error("via trop près de la piste SIG");
  const fautes=runDrc().filter(e=>e.via&&e.via.couture);
  if(fautes.length)throw new Error("DRC : "+fautes[0].msg);
  loadDoc(JSON.parse(serialize()),true);
  if(S.vias.filter(v=>v.couture).length!==n)throw new Error("marque couture perdue à la relecture");
  if(coutureRetirer()!==n||S.vias.length)throw new Error("retrait d'un coup");
  undo();
});
T("clôture de vias : deux rangées le long de la piste, net de masse",()=>{
  zonesDecor();
  if(netMasseDefaut()!=="GND")throw new Error("masse par défaut : "+netMasseDefaut());
  const t=S.tracks[0];
  const n=cloturePistes([t],{pas:2});
  if(n<20)throw new Error("rangées incomplètes : "+n);
  const vs=S.vias;
  if(!vs.some(v=>v.y<30)||!vs.some(v=>v.y>30))throw new Error("il faut les deux côtés");
  const e=t.w/2+clrK("GND","SIG","cu","via")+vs[0].d/2;
  if(vs.some(v=>Math.abs(Math.abs(v.y-30)-e)>0.02))throw new Error("écart à l'axe");
});
T("fanout : chaque pastille CMS sort par un via, sans faute",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.cuts=[];clearSel();
  S.board={x:0,y:0,w:60,h:40,pts:null};S.avoid=true;
  const U=mkFp("U1","","SOIC-8",8);U.x=30;U.y=20;
  U.nets={1:"A",2:"B",3:"C",4:"GND",5:"E",6:"F",7:"G",8:""};S.fps.push(U);touch();
  const r=fanoutFps([U]);
  if(r.vias!==7)throw new Error("7 pastilles à sortir, "+r.vias+" (refus "+r.refus+")");
  if(S.tracks.length!==7||S.vias.some(v=>!v.net))throw new Error("pistes / vias");
  const d=runDrc().filter(e=>!/Piste hors|non rout|liaison|Composants/i.test(e.msg));
  const iso=d.filter(e=>/isol|trou à trou|Isolation/i.test(e.msg));
  if(iso.length)throw new Error("DRC : "+iso[0].msg);
  if(fanoutFps([U]).vias!==0)throw new Error("déjà sorties : rien à refaire");
});

/* ---------- outils de dessin (49-dessin.js) ---------- */
T("arc et cercle sur le cuivre : de vraies pistes en arc",()=>{
  zonesDecor();S.tracks=[];S.active=0;touch();
  dessinOutil("arc",{arcForme:"arc",arcCible:"cuivre"});
  dessinClic(10,10);dessinClic(15,10);dessinClic(10,5);
  const t=S.tracks[0], A=arcOf(t);
  if(!A||Math.abs(A.r-5)>1e-3||Math.abs(t.ca+Math.PI/2)>1e-3)throw new Error("arc : "+JSON.stringify(t));
  if(Math.abs(t.x2-10)>1e-3||Math.abs(t.y2-5)>1e-3)throw new Error("fin de l'arc : "+t.x2+","+t.y2);
  dessinOutil("arc",{arcForme:"cercle"});
  dessinClic(30,20);dessinClic(33,20);
  const c=S.tracks.slice(1);
  if(c.length!==2||Math.abs(c[0].ca+c[1].ca+2*Math.PI)>1e-3)throw new Error("cercle : deux demi-arcs attendus");
  if(Math.abs(c[1].x2-c[0].x1)>1e-3||Math.abs(c[1].y2-c[0].y1)>1e-3)throw new Error("le cercle doit se refermer");
  setMode("select");
});
T("arc de sérigraphie, découpe ronde, zone ronde",()=>{
  zonesDecor();S.drawings=[];S.board.cutouts=undefined;touch();
  S.arcCible="silk";
  arcPoser(arcGeom({x:10,y:10},{x:14,y:10},{x:10,y:6}));
  const d0=S.drawings[0];
  if(S.drawings.length!==1||d0.layer!=="silkT"||Math.abs(d0.ca+Math.PI/2)>1e-3)throw new Error("arc de sérigraphie natif : "+JSON.stringify(S.drawings));
  // sélection sur le renflement, Gerber en cordes fines, relecture et copie qui gardent l'arc
  const m={x:10+4*Math.cos(-Math.PI/4),y:10+4*Math.sin(-Math.PI/4)};
  setMode("select");
  if(!(hitTest(m.x,m.y)||{}).drawing)throw new Error("l'arc se prend sur son milieu");
  if(drwBBox(d0).y1>6.01)throw new Error("boîte de l'arc : "+JSON.stringify(drwBBox(d0)));
  const g=gerberSilk(0), nTraits=(g.match(/D01\*/g)||[]).length;
  if(nTraits<20)throw new Error("Gerber : l'arc en cordes fines, "+nTraits+" traits");
  loadDoc(JSON.parse(serialize()),true);
  if(Math.abs(S.drawings[0].ca+Math.PI/2)>1e-3)throw new Error("l'arc se perd à la relecture");
  clearSel();S.sel.drawings=new Set([S.drawings[0].id]);
  collageReseau({n:2,mode:"ligne",dx:10,dy:0});
  if(S.drawings.length!==2||Math.abs(S.drawings[1].ca+Math.PI/2)>1e-3)throw new Error("l'arc se perd à la copie");
  S.arcCible="silk";
  arcPoser(arcGeom({x:30,y:10},{x:33,y:10},null));
  if(S.drawings.length!==4)throw new Error("cercle de sérigraphie : deux demi-arcs");
  S.arcCible="decoupe";
  arcPoser(arcGeom({x:30,y:20},{x:32,y:20},null));
  if(boardCutouts().length!==1)throw new Error("découpe ronde absente");
  S.arcCible="zone";
  const n=S.zones.length;
  arcPoser(arcGeom({x:12,y:12},{x:15,y:12},null));zoneDialog("GND");
  if(S.zones.length!==n+1||S.zones[n].pts.length<16)throw new Error("zone ronde");
  S.arcCible="decoupe";
  if(arcPoser(arcGeom({x:30,y:20},{x:32,y:20},{x:30,y:18})))throw new Error("une découpe en arc ouvert doit être refusée");
  S.arcCible="cuivre";
});
T("texte sur cuivre, droit puis inversé ; chaînes spéciales",()=>{
  zonesDecor();S.tracks=[];touch();
  if(texteSpecial(".Couches couches")!==S.cu+" couches")throw new Error("chaîne spéciale : "+texteSpecial(".Couches couches"));
  if(texteSpecial("v.Inconnu")!=="v.Inconnu")throw new Error("une chaîne inconnue reste telle quelle");
  const r=texteCuivre({texte:"AB",x:20,y:20,h:2,ep:0.25,l:0});
  if(!r||r.tracks.length<6||r.tracks.some(t=>t.net!==""||t.l!==0||t.w!==0.25))throw new Error("texte droit");
  const ri=texteCuivre({texte:"OK",x:20,y:10,h:2,ep:0.25,l:0,inverse:true});
  if(!ri.zone||ri.zone.net!==""||!ri.cuts.length||!(ri.zone.priorite>=1))throw new Error("texte inversé");
  if(!gerberCopper(0).includes("G36*"))throw new Error("l'aplat du texte inversé doit partir au Gerber");
  S.drawings=[{id:S.nextId++,shape:"text",type:"text",layer:"silkT",text:"Rév .Couches",x1:5,y1:5,x2:5,y2:5,size:1.5,height:1.5,rot:0,width:0.15}];
  const m=dessinsMonde().find(d=>d.shape==="text");
  if(m.text!=="Rév "+S.cu||S.drawings[0].text!=="Rév .Couches")throw new Error("substitution : "+m.text);
});
T("pastille libre : point de test et mire, hors schéma",()=>{
  zonesDecor();S.hlNet=null;
  const f=pastilleLibre(10,10,"fiducial","GND");
  if(!f||f.ref!=="FID1"||!f.libre||(f.nets[1]||"")!==""||!jlcNonPose(f))throw new Error("mire : "+JSON.stringify(f&&{ref:f.ref,libre:f.libre}));
  const q=padsWorld(f)[0];
  if(q.drill||q.mask!==0.5)throw new Error("mire : CMS, ouverture de vernis élargie");
  const tp=pastilleLibre(14,10,"traversante","GND");
  if(tp.ref!=="TP1"||padsWorld(tp)[0].drill!==1||padsWorld(tp)[0].net!=="GND")throw new Error("point de test traversant");
  loadDoc(JSON.parse(serialize()),true);
  if(!S.fps.find(o=>o.ref==="FID1").libre)throw new Error("marque libre perdue");
});
T("cote linéaire posée sur la carte",()=>{
  zonesDecor();S.drawings=[];touch();
  const r=coteLineaire({x:0,y:0},{x:10,y:0},{x:5,y:-3});
  const t=r.find(d=>d.shape==="text");
  if(!t||t.text!=="10.00 mm"||t.layer!=="dwgs"||Math.abs(t.rot)>1e-9)throw new Error("texte de cote : "+JSON.stringify(t));
  if(r.filter(d=>d.shape==="line").length!==7)throw new Error("traits de cote : "+r.length);
  if(!r.some(d=>d.shape==="line"&&Math.abs(d.y1+3)<1e-6&&Math.abs(d.y2+3)<1e-6))throw new Error("ligne de cote à y = −3");
});

/* ---------- couches (50-couches.js) ---------- */
T("couches mécaniques : nommées, dessinées, parties au Gerber",()=>{
  zonesDecor();S.drawings=[];S.mecaNoms={};mecaNomsAppliquer();touch();
  if(buildFabFiles(null,k=>k==="mecanique").files.some(f=>/\.GM\d$/.test(f.name)))throw new Error("aucune couche dessinée : aucun fichier");
  S.drawings.push({id:S.nextId++,shape:"line",type:"line",layer:"mec2",x1:0,y1:0,x2:10,y2:0,width:0.2});
  S.mecaNoms={mec2:"Découpe boîtier"};mecaNomsAppliquer();
  if(DRW_COUCHES.find(c=>c[0]==="mec2")[1]!=="Découpe boîtier")throw new Error("nom non appliqué");
  const f=buildFabFiles(null,k=>k==="mecanique").files.find(x=>/\.GM3$/.test(x.name));
  if(!f||!f.text.includes("%TF.FileFunction,Other,Decoupe-boitier*%")||!f.text.includes("D01*"))throw new Error("Gerber mécanique : "+(f&&f.text.slice(0,300)));
  loadDoc(JSON.parse(serialize()),true);
  if(S.mecaNoms.mec2!=="Découpe boîtier"||S.drawings[0].layer!=="mec2")throw new Error("relecture");
  S.mecaNoms={};mecaNomsAppliquer();
  if(DRW_COUCHES.find(c=>c[0]==="mec2")[1]!=="Mécanique 2")throw new Error("nom d'usine");
});
T("keep-out cuivre : les zones s'y découpent, le DRC y voit pistes et vias",()=>{
  const {z}=zonesDecor();
  const g0=(gerberCopper(0).match(/G36\*/g)||[]).length;
  S.interdits=[normInterdit({face:"dessus",pts:[{x:8,y:28},{x:20,y:28},{x:20,y:33},{x:8,y:33}],ko:{l:0}},0)];
  S.vias.push(mkVia(12,31,"SIG"));touch();
  if(!S.interdits[0].ko||S.interdits[0].ko.l!==0||!S.interdits[0].ko.zones)throw new Error("lecture du keep-out");
  if(keepoutCuts().length!==1)throw new Error("une découpe par couche visée");
  if(!((gerberCopper(0).match(/G36\*/g)||[]).length>g0))throw new Error("la zone devait se découper au Gerber");
  const out=[];keepoutDrc(out);
  if(!out.some(e=>/Piste SIG dans le keep-out/.test(e.msg))||!out.some(e=>/Via SIG dans le keep-out/.test(e.msg)))
    throw new Error("DRC : "+out.map(e=>e.msg).join(" | "));
  S.interdits[0].ko.l=1;touch();
  const o2=[];keepoutDrc(o2);
  if(o2.some(e=>/Piste/.test(e.msg))||!o2.some(e=>/Via/.test(e.msg)))throw new Error("couche 2 seule : le via traversant y passe, pas la piste");
  // l'outil Zone interdite en mode keep-out
  S.interdits=[];setMode("interdit");S.interditKo=true;
  closeInterdit({pts:[{x:1,y:1},{x:4,y:4}]});
  if(!S.interdits[0]||!S.interdits[0].ko||!/^Keep-out/.test(S.interdits[0].nom))throw new Error("l'outil devait poser un keep-out");
  setMode("select");if(S.interditKo)throw new Error("l'outil devait s'oublier");
});
T("plan négatif : polarité inversée au Gerber, cadre sombre d'abord",()=>{
  zonesDecor();
  if(S.cu<2)setCuCount(2);
  setLayerRole(1,"gnd","GND");touch();
  const pos=gerberCopper(1);
  if(!planNegatif(1,true))throw new Error("refusé");
  const neg=gerberCopper(1);
  if(!neg.includes("%TF.FilePolarity,Negative*%")||pos.includes("Negative"))throw new Error("polarité du fichier");
  const nL=(t,k)=>(t.match(new RegExp("%LP"+k+"\\*%","g"))||[]).length;
  if(nL(neg,"C")!==nL(pos,"D"))throw new Error("polarités non inversées : "+nL(neg,"C")+" / "+nL(pos,"D"));
  loadDoc(JSON.parse(serialize()),true);
  if(!S.cuL[1].negatif)throw new Error("relecture");
  if(planNegatif(0,true))throw new Error("une couche signal ne s'écrit pas en négatif");
  planNegatif(1,false);
  if(gerberCopper(1).includes("Negative"))throw new Error("retour au positif");
});

/* ---------- bus (51-bus.js) ---------- */
T("bus : quatre pistes parallèles au pas largeur + isolement, sans croisement",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.cuts=[];clearSel();
  S.board={x:0,y:0,w:80,h:60,pts:null};S.active=0;setGridStep(0.5);S.scale=20;S.ox=0;S.oy=0;
  const J=mkFp("J1","","",4);J.style="row";J.pitch=2.54;J.x=10;J.y=20;J.nets={1:"D0",2:"D1",3:"D2",4:"D3"};
  S.fps.push(J);touch();
  setMode("bus");
  for(const q of padsWorld(J))busClic(q.x,q.y);
  if(S.bus.pads.length!==4)throw new Error("4 pastilles attendues");
  const P=padsWorld(J), ys=P.map(q=>q.y), xs=P.map(q=>q.x);
  const vertical=Math.abs(xs[0]-xs[3])<1e-6;
  // trajet perpendiculaire à la rangée, puis un coude
  const ax=vertical?{x:20,y:(ys[0]+ys[3])/2}:{x:(xs[0]+xs[3])/2,y:30};
  const bx=vertical?{x:40,y:ax.y}:{x:ax.x,y:45};
  const cx=vertical?{x:50,y:ax.y+10}:{x:ax.x+10,y:55};
  busClic(ax.x,ax.y);busClic(bx.x,bx.y);busClic(cx.x,cx.y);
  busTouche("enter");
  if(S.bus)throw new Error("le bus devait se poser");
  const nets=new Set(S.tracks.map(t=>t.net));
  if(nets.size!==4||S.tracks.length!==12)throw new Error("pistes : "+S.tracks.length+" sur "+nets.size+" nets");
  // le tronçon central de chaque net : parallèles, au pas
  const mil=[...nets].map(n=>S.tracks.filter(t=>t.net===n)[1]);
  const pos=mil.map(t=>vertical?t.y1:t.x1).sort((a,b)=>a-b);
  const pas=defaultWidth("D0",0)+clrK("D0","D1","trk","trk");
  for(let k=1;k<pos.length;k++)if(Math.abs(pos[k]-pos[k-1]-pas)>2e-3)throw new Error("pas : "+pos.join(" "));
  for(let a=0;a<S.tracks.length;a++)for(let b=a+1;b<S.tracks.length;b++){
    const A=S.tracks[a],B=S.tracks[b];
    if(A.net!==B.net&&segCross(A,B))throw new Error("deux pistes du bus se croisent : "+A.net+" / "+B.net);
  }
  setMode("select");
  undo();if(S.tracks.length)throw new Error("Ctrl+Z retire le bus entier");
});
T("polyligne décalée : onglet aux coudes",()=>{
  const Q=polyDecalee([{x:0,y:0},{x:10,y:0},{x:10,y:10}],1);
  if(Math.abs(Q[0].y-1)>1e-9||Math.abs(Q[1].x-9)>1e-9||Math.abs(Q[1].y-1)>1e-9||Math.abs(Q[2].x-9)>1e-9)
    throw new Error(JSON.stringify(Q));
});

/* ---------- keep-out dans le routeur et le chemin auto ---------- */
T("keep-out : le routeur refuse d'y entrer, la touche V aussi ; le DRC d'isolation l'ignore",()=>{
  zonesDecor();S.avoid=true;
  S.interdits=[normInterdit({pts:[{x:20,y:10},{x:26,y:10},{x:26,y:20},{x:20,y:20}],ko:{l:0}},0)];touch();
  const W=pnsWorld();
  if(!W.segBad({x1:15,y1:15,x2:30,y2:15},0,"SIG",0.3,new Set()))throw new Error("une piste qui traverse devait buter");
  if(W.segBad({x1:15,y1:8,x2:30,y2:8},0,"SIG",0.3,new Set()))throw new Error("une piste à côté ne doit pas buter");
  if(W.segBad({x1:15,y1:15,x2:30,y2:15},1,"SIG",0.3,new Set()))throw new Error("keep-out du dessus seul : le dessous est libre");
  if(!/^dans le keep-out « /.test(viaObstacle(mkVia(23,15,"SIG"))))
    throw new Error("via dans le keep-out : "+viaObstacle(mkVia(23,15,"SIG")));
  S.interdits[0].ko.vias=false;touch();
  if(viaObstacle(mkVia(23,15,"SIG")))throw new Error("vias permis : le via passe");
  S.tracks.push({l:0,net:"SIG",w:0.3,x1:15,y1:15,x2:30,y2:15});touch();
  const d=runDrc();
  if(d.some(e=>/keep-out/.test(e.msg)&&/Isolation/.test(e.msg)))throw new Error("le DRC d'isolation ne doit pas voir le keep-out");
  if(!d.some(e=>/Piste SIG dans le keep-out/.test(e.msg)))throw new Error("keepoutDrc doit le dire");
});
TA("keep-out : le chemin auto le contourne",async()=>{
  const cmds={}, ancien=global.Pilote;
  global.Pilote={declarer(){return this;},capture(){return this;},commande(n,d){cmds[n]=d;return this;}};
  const garde={doc:serialize(),undo:S.undo.slice(),redo:S.redo.slice()};
  try{
    piloteCao("pcb");
    loadDoc(exemple1());carteVide();
    S.board={x:0,y:0,w:50,h:30,pts:null};
    const A=mkFp("R1","","0603",2);A.x=10;A.y=15;A.nets={1:"SIG",2:"Z1"};
    const B=mkFp("R2","","0603",2);B.x=40;B.y=15;B.nets={1:"SIG",2:"Z2"};
    S.fps.push(A,B);
    // un keep-out sur toutes les couches, du bord haut à y = 22 : il reste un passage en bas
    S.interdits=[normInterdit({pts:[{x:22,y:0},{x:28,y:0},{x:28,y:22},{x:22,y:22}],ko:{}},0)];
    touch();
    const r=await cmds.cao_chemin.executer({liaisons:[{depart:"R1.1",arrivee:"R2.1"}]});
    const rt=r.routes[0];
    if(!r.resultats[0].trouve||!rt)throw new Error("chemin : "+JSON.stringify(r.resultats));
    const P=S.interdits[0].pts;
    for(let k=1;k<rt.points.length;k++){
      const a=rt.points[k-1], b=rt.points[k];
      if(distSegPoly({x1:a.x,y1:a.y,x2:b.x,y2:b.y},P)<0.15-1e-6)throw new Error("le chemin entre dans le keep-out : "+JSON.stringify(rt.points));
    }
  }finally{
    global.Pilote=ancien;
    loadDoc(JSON.parse(garde.doc),true);S.undo=garde.undo;S.redo=garde.redo;
  }
});

/* ---------- hachures tournées, contour troué, arcs au DRC ---------- */
T("hachures à 45° et zone en L : chaque maille garde le cadre, coin rentrant compris",()=>{
  const {z}=zonesDecor();
  z.pts=[{x:5,y:5},{x:45,y:5},{x:45,y:20},{x:25,y:20},{x:25,y:35},{x:5,y:35}];   // un L, coin rentrant en (25,20)
  z.hachure={pas:2,larg:0.4,angle:45};S.tracks=[];touch();
  const H=zoneHachures(z,0);
  if(H.length<100)throw new Error("mailles : "+H.length);
  const P=H[0], dx=P[1].x-P[0].x, dy=P[1].y-P[0].y;
  if(Math.abs(Math.abs(dx)-Math.abs(dy))>1e-3)throw new Error("la maille doit être tournée de 45° : "+JSON.stringify(P));
  for(const M of H){
    if(M.some(p=>!inPoly(p.x,p.y,z.pts)))throw new Error("une maille sort de la zone");
    // la distance du bord de la zone à la maille : au moins une largeur de trait
    for(const v of z.pts)if(!inPoly(v.x,v.y,M)&&polyEdgeDist(v.x,v.y,M)<0.4-1e-3)throw new Error("le cadre mord au sommet "+v.x+","+v.y);
    if(M.some(p=>polyEdgeDist(p.x,p.y,z.pts)<0.4-1e-3))throw new Error("une maille trop près du bord");
  }
  const o={};zoneReglagesLire({hachure:{pas:2,larg:0.4,angle:225}},o);
  if(o.hachure.angle!==45)throw new Error("angle ramené dans [0, 180[ : "+o.hachure.angle);
});
T("région pleine trouée par une zone prioritaire : un seul contour à coupures",()=>{
  const O=[{x:0,y:0},{x:10,y:0},{x:10,y:10},{x:0,y:10}], T1=[{x:3,y:3},{x:6,y:3},{x:6,y:6},{x:3,y:6}];
  const R=contourTroue(O,[T1]);
  if(inPoly(4.5,4.5,R)||!inPoly(1,1,R)||!inPoly(8,8,R))throw new Error("le trou doit rester vide, le reste plein");
  const {z}=zonesDecor();
  z.plein=true;
  S.zones.push({id:S.nextId++,l:0,net:"SIG",priorite:5,pts:[{x:15,y:12},{x:25,y:12},{x:25,y:18},{x:15,y:18}]});
  touch();
  const g=gerberCopper(0);
  const il=zoneDecoupee(z);
  if(!il||!il.some(x=>x.t.length))throw new Error("la zone prioritaire devait trouer la région");
  // la région part en un contour qui passe par les sommets du trou
  const t=il.find(x=>x.t.length).t[0][0];
  // la région repeinte : le bloc qui passe à la fois par le contour de la région et par un sommet du trou
  const blocs=g.split("G36*").slice(1).map(b=>b.slice(0,b.indexOf("G37*")));
  if(!blocs.some(b=>b.includes(gXY(t.x,t.y))&&z.pts.some(p=>b.includes(gXY(p.x,p.y)))))
    throw new Error("le contour de la région doit contourner le trou");
});
T("keep-out et région pleine : un arc jugé sur son renflement, pas sa corde",()=>{
  zonesDecor();S.tracks=[];
  S.interdits=[normInterdit({pts:[{x:18,y:28},{x:22,y:28},{x:22,y:32},{x:18,y:32}],ko:{l:0}},0)];
  // corde de (10,20) à (30,20), arc qui descend jusqu'à y≈30 : la corde passe hors du keep-out
  S.tracks.push({l:0,net:"SIG",w:0.3,x1:10,y1:20,x2:30,y2:20,ca:-Math.PI});touch();
  const A=arcOf(S.tracks[0]);
  if(!A||Math.abs(A.cy-20)>1e-6)throw new Error("décor : demi-cercle attendu");
  const bas=A.cy+A.r*Math.sin(A.a1+A.ca/2);
  const out=[];keepoutDrc(out);
  if(!(bas>28&&bas<32))throw new Error("décor : le renflement doit tomber dans le keep-out, y="+bas);
  if(!out.some(e=>/Piste SIG dans le keep-out/.test(e.msg)))throw new Error("l'arc entre par son renflement : rien de signalé");
  S.tracks[0].ca=0;touch();              // la même corde droite : hors du keep-out
  const o2=[];keepoutDrc(o2);if(o2.length)throw new Error("la corde seule est dehors");
});

/* ---------- Maj+V et cadenas ---------- */
T("Maj+V : taille de via suivante en plein tracé, posée telle quelle",()=>{
  const {R1}=editionDecor();
  S.tracks=[];S.vias=[];S.avoid=false;touch();
  const a=padsWorld(R1)[0], cl=classOf("A");
  setMode("track");S.active=0;startRoute(a.x,a.y);
  const t=viaSuivante(1);
  if(!t||(t.d===r3(cl.via)&&t.drill===r3(viaDrill(cl))))throw new Error("la taille devait changer : "+JSON.stringify(t));
  if(mkVia(0,0,"A",0,1).d!==t.d)throw new Error("mkVia doit suivre la taille choisie pendant le tracé");
  updateRoute(a.x+6,a.y);stepRoute();
  routeViaCurseur();
  if(S.route)commitRoute();
  setMode("select");
  const v=S.vias[S.vias.length-1];
  if(!v||v.d!==t.d||v.drill!==t.drill)throw new Error("via posé : "+JSON.stringify(v));
  if(mkVia(0,0,"A",0,1).d!==cl.via)throw new Error("hors tracé : la taille de la classe");
  const L=viaTailles("A");
  for(let k=1;k<L.length;k++)if(L[k].d<L[k-1].d)throw new Error("tailles non triées");
});
T("verrou : un cadenas au coin de chaque objet verrouillé",()=>{
  const {R1}=editionDecor();
  if(verrousCoins().length)throw new Error("rien de verrouillé");
  clearSel();S.sel.fps.add(R1.id);S.sel.tracks.add(S.tracks[0]);verrouPoser(true);
  const P=verrousCoins();
  if(P.length!==2)throw new Error("deux cadenas attendus : "+P.length);
  const b=fpBBox(R1);
  if(!P.some(p=>p.x===b.x2&&p.y===b.y1))throw new Error("cadenas du composant à son coin haut droit");
});

/* ---------- audit : collage en cercle, bus, unité mil, chemin auto, IPC-D-356 ---------- */
T("collage en cercle : boîtier, fente, texte et zone interdite tournent comme leurs positions",()=>{
  const {R1}=editionDecor();
  const h={id:S.nextId++,x:20,y:30,d:1,w:3,rot:0,locked:false};S.holes.push(h);
  const t={id:S.nextId++,shape:"text",type:"text",layer:"silkT",text:"AB",x1:25,y1:30,x2:25,y2:30,size:1.5,height:1.5,rot:0,width:0.15};
  S.drawings.push(t);
  S.interdits=[normInterdit({pts:[{x:30,y:5},{x:34,y:5},{x:34,y:8}]},0)];
  touch();clearSel();S.sel.fps.add(R1.id);S.sel.holes.add(h.id);S.sel.drawings.add(t.id);S.sel.interdits.add(S.interdits[0]);
  // 45° dans le sens direct à l'écran (y vers le bas) ; à 90° une fente ne montrerait pas le sens
  const cx=10, cy=10, c=Math.cos(-Math.PI/4), s=Math.sin(-Math.PI/4);
  const Q=p=>({x:cx+(p.x-cx)*c-(p.y-cy)*s,y:cy+(p.x-cx)*s+(p.y-cy)*c});
  const ax=axePercage(h);
  const att={pads:padsWorld(R1).map(Q),a1:Q({x:ax.x1,y:ax.y1}),a2:Q({x:ax.x2,y:ax.y2}),
             traits:textStrokes("AB",25,30,1.5,false,0).map(L=>L.map(Q)),zi:S.interdits[0].pts.map(Q)};
  try{
    collageReseau({n:2,mode:"cercle",angle:45,cx,cy});
    const pres=(a,b)=>!!a&&!!b&&Math.abs(a.x-b.x)<2e-3&&Math.abs(a.y-b.y)<2e-3;
    const P=padsWorld(S.fps[S.fps.length-1]);
    if(!att.pads.every((p,k)=>pres(p,P[k])))throw new Error("pastilles : "+JSON.stringify(P)+" ≠ "+JSON.stringify(att.pads));
    const a=axePercage(S.holes[S.holes.length-1]), b1={x:a.x1,y:a.y1}, b2={x:a.x2,y:a.y2};
    if(!(pres(att.a1,b1)&&pres(att.a2,b2)||pres(att.a1,b2)&&pres(att.a2,b1)))throw new Error("fente : "+JSON.stringify(a));
    const d=S.drawings[S.drawings.length-1], tr=textStrokes("AB",d.x1,d.y1,1.5,false,d.rot);
    if(!att.traits.every((L,i)=>L.every((p,j)=>pres(p,(tr[i]||[])[j]))))throw new Error("texte tourné à l'envers : rot "+d.rot);
    if(S.interdits.length!==2||!att.zi.every((p,k)=>pres(p,S.interdits[1].pts[k])))throw new Error("zone interdite : "+JSON.stringify(S.interdits.map(z=>z.pts)));
    if(!S.sel.interdits.has(S.interdits[1]))throw new Error("la zone interdite copiée doit rester sélectionnée");
  }finally{S.interdits=[];}
});
T("bus : deux clics au même point ne font pas de tronçon nul (pas de court-circuit)",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.cuts=[];clearSel();
  S.board={x:0,y:0,w:80,h:60,pts:null};S.active=0;setGridStep(0.5);S.scale=20;S.ox=0;S.oy=0;
  const J=mkFp("J1","","",2);J.style="row";J.pitch=2.54;J.x=10;J.y=20;J.nets={1:"D0",2:"D1"};
  S.fps.push(J);touch();
  setMode("bus");
  for(const q of padsWorld(J))busClic(q.x,q.y);
  busClic(30,40);busClic(30,40);busClic(50,40);
  if(S.bus.pts.length!==2)throw new Error("le point répété devait être ignoré : "+S.bus.pts.length+" sommets");
  busTouche("enter");setMode("select");
  const bouts=n=>S.tracks.filter(t=>t.net===n).flatMap(t=>[t.x1+","+t.y1,t.x2+","+t.y2]);
  const d1=new Set(bouts("D1"));
  if(bouts("D0").some(k=>d1.has(k)))throw new Error("D0 et D1 se touchent");
});
T("unité mil : Propriétés reconstruites, tous les champs relus en mm, champ inchangé sans dérive",()=>{
  const {R1}=editionDecor();
  clearSel();S.sel.tracks.add(S.tracks[0]);
  const props=document.getElementById("props");
  props.innerHTML="périmé";
  uniteBasculer("mil");
  const u0=S.unite;
  try{
    if(props.innerHTML==="périmé")throw new Error("le panneau Propriétés devait se reconstruire au changement d'unité");
    const box=dom.el("div"), L=[];
    box.addEventListener=(t,f)=>L.push(f);
    const champ=(lab,v)=>{const d=dom.el("div"), l=dom.el("label"), i=dom.el("input");
      l.textContent=lab;i.value=v;d.appendChild(l);d.appendChild(i);box.appendChild(d);return i;};
    const pas=champ("Pas (mm)","2"), larg=champ("Largeur des traits (mm)","0.8");
    propsEnMil(box);
    if(pas.value!=="78.7"||larg.value!=="31.5")throw new Error("affichage en mil : "+pas.value+" / "+larg.value);
    let lu=null;
    pas.onchange=()=>{lu=[pas.value,larg.value];};
    pas.value="100";
    L[0]({target:pas});pas.onchange();if(L[1])L[1]({target:pas});
    if(!lu||lu[0]!=="2.54"||lu[1]!=="0.8")throw new Error("le gestionnaire lit "+JSON.stringify(lu)+" au lieu de 2.54 / 0.8");
    if(pas.value!=="100.0"||larg.value!=="31.5")throw new Error("les champs devaient revenir en mil : "+pas.value+" / "+larg.value);
  }finally{uniteBasculer("mm");}
  if(u0!=="mil"||S.unite!=="mm")throw new Error("bascule");
});
TA("chemin auto : une région pleine d'un autre net est un obstacle",async()=>{
  const cmds={}, ancien=global.Pilote;
  global.Pilote={declarer(){return this;},capture(){return this;},commande(n,d){cmds[n]=d;return this;}};
  const garde={doc:serialize(),undo:S.undo.slice(),redo:S.redo.slice()};
  try{
    piloteCao("pcb");
    loadDoc(exemple1());carteVide();S.interdits=[];
    S.board={x:0,y:0,w:50,h:30,pts:null};
    const A=mkFp("R1","","0603",2);A.x=10;A.y=15;A.nets={1:"SIG",2:"Z1"};
    const B=mkFp("R2","","0603",2);B.x=40;B.y=15;B.nets={1:"SIG",2:"Z2"};
    S.fps.push(A,B);
    // une région pleine de GND sur chaque couche, du bord haut à y = 22 : il reste un passage en bas
    const P=[{x:22,y:0},{x:28,y:0},{x:28,y:22},{x:22,y:22}];
    for(let l=0;l<S.cu;l++)S.zones.push({id:S.nextId++,l,net:"GND",plein:true,pts:P.map(p=>({...p}))});
    touch();
    const r=await cmds.cao_chemin.executer({liaisons:[{depart:"R1.1",arrivee:"R2.1"}]});
    const rt=r.routes[0];
    if(!r.resultats[0].trouve||!rt)throw new Error("chemin : "+JSON.stringify(r.resultats));
    for(let k=1;k<rt.points.length;k++){
      const a=rt.points[k-1], b=rt.points[k];
      if(distSegPoly({x1:a.x,y1:a.y,x2:b.x,y2:b.y},P)<0.15-1e-6)throw new Error("le chemin traverse la région pleine : "+JSON.stringify(rt.points));
    }
  }finally{
    global.Pilote=ancien;
    loadDoc(JSON.parse(garde.doc),true);S.undo=garde.undo;S.redo=garde.redo;
  }
});
T("IPC-D-356 : un via enterré n'est pas déclaré accessible par le dessous",()=>{
  const cu=S.cu;
  try{
    S.cu=4;
    if(ipcAccess([0,1,2,3])!=="A00"||ipcAccess([0,1])!=="A01"||ipcAccess([2,3])!=="A04")throw new Error("faces extérieures");
    if(ipcAccess([1,2])!=="A02")throw new Error("via L2-L3 : "+ipcAccess([1,2]));
  }finally{S.cu=cu;}
});

/* ---------- audit : couches, verrous, DRC, netlist (01/02/05/13/28/48/49/50) ---------- */
T("passer de 2 à 4 couches : découpes, keep-out, règles de paire et pastilles par couche suivent",()=>{
  zonesDecor();setCuCount(2);
  const z={id:S.nextId++,l:1,net:"GND",pts:[{x:5,y:5},{x:30,y:5},{x:30,y:30},{x:5,y:30}]};
  const ct={id:S.nextId++,l:1,pts:[{x:10,y:10},{x:12,y:10},{x:12,y:12},{x:10,y:12}]};
  S.zones.push(z);S.cuts.push(ct);
  S.interdits=[normInterdit({face:"dessus",pts:[{x:40,y:5},{x:44,y:5},{x:44,y:9}],ko:{l:1}},0)];
  const garde=S.dpRules;
  S.dpRules=[{name:"R",layers:{1:{prefW:0.11}}}];
  S.fps[0].pads=padsOf(S.fps[0]).map(q=>Object.assign({},q,{parCouche:{1:{shape:"aucune"},int:{shape:"aucune"}}}));
  try{
    setCuCount(4);
    if(z.l!==3||ct.l!==3)throw new Error("la découpe devait suivre sa zone en couche 4 : zone "+z.l+", découpe "+ct.l);
    if(S.interdits[0].ko.l!==3)throw new Error("keep-out resté en couche "+S.interdits[0].ko.l);
    if(!S.dpRules[0].layers[3]||S.dpRules[0].layers[1])throw new Error("règle de paire : "+JSON.stringify(S.dpRules[0].layers));
    const pc=S.fps[0].pads[0].parCouche;
    if(!pc[3]||pc[1]||!pc.int)throw new Error("pastille par couche : "+JSON.stringify(pc));
  }finally{S.dpRules=garde;S.interdits=[];setCuCount(2);}
});
T("verrou : ni poussé (shove), ni effacé avec son net, ni déplacé par le placement auto",()=>{
  plateau();
  const G={l:0,net:"GENE",w:0.3,x1:10,y1:20.3,x2:50,y2:20.3,locked:true};
  S.tracks.push(G);touch();
  setMode("track");startRoute(15,20,true);
  S.route.net="SIG";S.route.w=0.3;
  routeToPoint({x:45,y:20});
  const pousse=S.route.shove&&S.route.shove.lignes.some(L=>L.net==="GENE");
  cancelRoute();setMode("select");
  if(pousse)throw new Error("la piste verrouillée a été poussée");
  if(S.tracks.length!==1||S.tracks[0]!==G||G.y1!==20.3)throw new Error("la piste verrouillée a changé");
  S.tracks.push({l:0,net:"GENE",w:0.3,x1:10,y1:25,x2:50,y2:25});
  S.vias.push(Object.assign(mkVia(30,30,"GENE"),{locked:true}));touch();
  deleteNetRouting("GENE");
  if(S.tracks.length!==1||S.tracks[0]!==G||S.vias.length!==1)throw new Error("deleteNetRouting a emporté du verrouillé");
  S.tracks=[];S.vias=[];
  for(const [r,x] of [["R1",10],["R2",12],["R3",14]]){const f=mkFp(r,"","R0805",2);f.x=x;f.y=20;f.nets={1:"A",2:"B"};S.fps.push(f);}
  S.fps[0].locked=true;touch();
  autoPlace(30);
  const f0=S.fps.find(f=>f.ref==="R1");
  if(f0.x!==10||f0.y!==20)throw new Error("composant verrouillé déplacé : "+f0.x+","+f0.y);
  S.fps=[];touch();
});
T("DRC : le cuivre d'un via trop près d'un trou NPTH est signalé, comme une piste",()=>{
  loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);clearSel();
  S.board={x:0,y:0,w:60,h:40,pts:null};
  S.holes=[mkHole(30,20,3)];
  S.vias=[Object.assign(mkVia(30+1.5+0.4+0.06,20,"SIG"),{d:0.8,drill:0.4})];touch();
  const e=runDrc().filter(o=>o.msg&&o.msg.indexOf("Cuivre trop proche du trou NPTH")>=0);
  if(!e.length)throw new Error("via à 0,06 mm du trou non signalé");
  S.holes=[];S.vias=[];touch();
});
T("DRC : un texte cuivre n'est ni sans net, ni trop fin, ni en défaut d'isolation avec lui-même",()=>{
  zonesDecor();S.zones=[];touch();
  texteCuivre({texte:"AB",x:20,y:10,h:2,ep:0.15,l:0});
  if(!S.tracks.some(t=>t.texte))throw new Error("les traits du texte devaient être marqués");
  loadDoc(JSON.parse(serialize()),true);
  if(!S.tracks.some(t=>t.texte))throw new Error("la marque texte perdue à la relecture");
  const e=runDrc().filter(o=>o.msg&&/Piste sans net|Isolation piste\/piste|Piste de 0.150/.test(o.msg));
  if(e.length)throw new Error(e.length+" erreur(s) sur le texte : "+e[0].msg);
});
T("keep-out : une région pleine qui y entre est signalée",()=>{
  const {z}=zonesDecor();
  z.plein=true;
  S.interdits=[normInterdit({face:"dessus",pts:[{x:40,y:2},{x:50,y:2},{x:50,y:10},{x:40,y:10}],ko:{l:0,pistes:false,vias:false}},0)];touch();
  const out=[];keepoutDrc(out);
  S.interdits=[];
  if(!out.some(e=>/Région pleine GND dans le keep-out/.test(e.msg)))throw new Error("région pleine non signalée : "+out.map(e=>e.msg).join(" | "));
});
T("DRC : une piste en arc dit son écart le plus petit, pas celui de la première corde",()=>{
  zonesDecor();S.zones=[];S.fps=[];
  const A={l:0,net:"A",w:0.2,x1:10,y1:20,x2:20,y2:20,ca:Math.PI*0.9};
  const B={l:0,net:"B",w:0.2,x1:5,y1:20.35,x2:25,y2:20.15};
  S.tracks=[A,B];touch();
  const lu=runDrc().filter(e=>/Isolation piste\/piste/.test(e.msg));
  if(lu.length!==1)throw new Error("une seule erreur attendue, "+lu.length);
  const vrai=Math.max(0,Math.min(...trkSegs(A).map(s=>segSegDist(s,B)))-0.2);
  const d=parseFloat(lu[0].msg.replace(/^Isolation piste\/piste /,""));
  if(Math.abs(d-vrai)>1.5e-3)throw new Error("écart affiché "+d+", le plus petit vaut "+fmt(vrai,3));
});
T("netlist « supprimer les absents » : les pastilles libres restent",()=>{
  zonesDecor();
  const f=pastilleLibre(10,10,"fiducial","");
  applyNetlist("* Netlist\n=== Composants ===\n    J1     X     \n=== Feuille 1 ===\nNET \"GND\"\n    J1.1\n",true);
  if(!S.fps.includes(f))throw new Error("la mire libre a été supprimée");
});

/* ---------- le routeur contre le DRC (audit du 11/11/2026) ----------
   Chaque essai pose du cuivre par le routeur puis lit le DRC : ce que le routeur
   accepte, le contrôle ne doit pas le refuser. `rtCarte` rend la carte d'avant. */
function rtCarte(doc,fn){
  const g={doc:serialize(),undo:S.undo.slice(),redo:S.redo.slice(),grid:S.grid,active:S.active,avoid:S.avoid,scale:S.scale};
  try{
    loadDoc(Object.assign({cu:2,board:{x:0,y:0,w:60,h:40},fps:[],tracks:[],vias:[]},doc));
    S.avoid=true;S.active=0;
    fn();
  }finally{
    S.route=null;S.dp=null;
    loadDoc(JSON.parse(g.doc),true);
    S.undo=g.undo;S.redo=g.redo;S.grid=g.grid;S.active=g.active;S.avoid=g.avoid;S.scale=g.scale;
  }
}
const rtErr=re=>runDrc().filter(d=>!d.info&&(!re||re.test(d.msg))).map(d=>d.msg);
const rtClic=(x,y)=>{routeToPoint({x,y});stepRoute();};
const RT_A={l:0,net:"A",w:0.3,x1:8,y1:10,x2:10,y2:10};
T("shove : une ligne poussée deux fois dans le même geste n'est posée qu'une fois",()=>{
  rtCarte({tracks:[{l:0,net:"A",w:0.3,x1:20,y1:8,x2:20,y2:10},
    {l:0,net:"N0",w:0.3,x1:20,y1:12.5,x2:23.5,y2:16},{l:0,net:"N1",w:0.3,x1:19.5,y1:12,x2:23,y2:8.5}]},()=>{
    startRoute(20,10,true);rtClic(24,17.5);if(S.route)commitRoute();
    const n1=S.tracks.filter(t=>t.net==="N1");
    if(n1.length!==1)throw new Error("N1 posée en "+n1.length+" morceaux, sa géométrie intermédiaire est restée");
    const e=rtErr(/Isolation/);
    if(e.length)throw new Error(e[0]);
  });
});
T("shove : le cuivre poussé ne traverse pas les coudes déjà cliqués du tracé en cours",()=>{
  rtCarte({tracks:[RT_A,{l:0,net:"B",w:0.3,x1:5,y1:10.6,x2:30,y2:10.6}]},()=>{
    startRoute(10,10,true);rtClic(20,10);rtClic(20,14);if(S.route)commitRoute();
    const e=rtErr(/Isolation/);
    if(e.length)throw new Error(e[0]);
  });
});
T("shove : un via poussé est jugé à sa nouvelle place (via voisin, piste d'une autre couche, bord)",()=>{
  const B={x:20,y:10.2,d:0.8,drill:0.4,a:0,b:1,net:"B"};
  for(const [quoi,doc] of [
    ["via voisin",{tracks:[RT_A],vias:[B,{x:20,y:11.3,d:0.8,drill:0.4,a:0,b:1,net:"C"},{x:20,y:8.6,d:0.8,drill:0.4,a:0,b:1,net:"D"}]}],
    ["piste d'une autre couche",{tracks:[RT_A,{l:1,net:"C",w:0.3,x1:15,y1:11.2,x2:25,y2:11.2}],vias:[B]}],
    ["bord",{tracks:[{l:0,net:"A",w:0.3,x1:8,y1:1.5,x2:10,y2:1.5}],vias:[{x:20,y:1.3,d:0.8,drill:0.4,a:0,b:1,net:"B"}],y:1.5}]])
    rtCarte(doc,()=>{
      const y=doc.y||10;
      startRoute(10,y,true);rtClic(30,y);if(S.route)commitRoute();
      const e=rtErr(/Isolation|Via hors du contour/);
      if(e.length)throw new Error(quoi+" : "+e[0]);
    });
});
T("shove : cartes au hasard en mode « pousser », le DRC ne trouve aucune isolation nouvelle",()=>{
  let seed=1;const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
  const R=(a,b)=>a+(b-a)*rnd(), pick=a=>a[Math.floor(rnd()*a.length)], g=v=>Math.round(v*4)/4;
  for(let c=0;c<25;c++){
    const fps=[],tracks=[];
    for(let i=0;i<14;i++){
      const w=R(0.6,2.4);
      fps.push({ref:"P"+i,x:g(R(6,54)),y:g(R(6,34)),rot:pick([0,90,30]),side:0,nets:{1:pick(["N1","N2","N3","N4"])},
        pads:[{n:1,x:0,y:0,w,h:R(0.6,2.4),shape:pick(["rect","oval"]),drill:0}]});
    }
    for(let i=0;i<6;i++){
      const x=g(R(6,54)),y=g(R(6,34)),d=pick([[1,0],[0,1],[1,1],[1,-1]]),len=g(R(2,12));
      const x2=x+d[0]*len,y2=y+d[1]*len;
      if(!len||x2>54||y2<6||y2>34)continue;
      tracks.push({l:0,net:pick(["X1","X2"]),w:pick([0.2,0.3,0.5]),x1:x,y1:y,x2,y2});
    }
    rtCarte({fps,tracks,rule:{route:"shove"}},()=>{
      const avant=new Set(rtErr(/Isolation/));
      for(let k=0;k<6;k++){
        const q=padsWorld(pick(S.fps))[0];
        S.active=0;startRoute(q.x,q.y,true);
        if(!S.route.net){S.route=null;continue;}
        for(let j=1+Math.floor(rnd()*2);j>0&&S.route;j--){
          routeToPoint({x:g(R(3,57)),y:g(R(3,37))});
          if(!S.route.bad)stepRoute();
        }
        if(S.route)commitRoute();
        const neuf=rtErr(/Isolation/).filter(m=>!avant.has(m));
        if(neuf.length)throw new Error("carte "+c+", tracé "+k+" : "+neuf[0]);
      }
    });
  }
});
T("paire : chaque tronçon garde la largeur de sa couche au dépôt",()=>{
  rtCarte({fps:[{ref:"J1",x:10,y:10,rot:0,side:0,nets:{1:"DP",2:"DN"},
      pads:[{n:1,x:0,y:-0.5,w:0.6,h:0.6,shape:"rect"},{n:2,x:0,y:0.5,w:0.6,h:0.6,shape:"rect"}]}],
    dpPairs:[{id:1,name:"USB",p:"DP",n:"DN"}],
    dpRules:[{name:"R",allLayers:false,minW:0.1,prefW:0.15,maxW:0.5,minGap:0.13,prefGap:0.15,maxGap:0.4,layers:{1:{prefW:0.4}}}]},()=>{
    S.scale=20;S.grid=0;
    if(!dpStart(10,10))throw new Error("départ de paire refusé");
    dpUpdate(20,10);dpStep();dpVia();dpUpdate(30,10);dpStep();dpCommit();
    const w0=[...new Set(S.tracks.filter(t=>t.l===0).map(t=>t.w))], w1=[...new Set(S.tracks.filter(t=>t.l===1).map(t=>t.w))];
    if(w0.join()!=="0.15"||w1.join()!=="0.4")throw new Error("largeurs posées : couche 0 "+w0+", couche 1 "+w1);
    const e=rtErr(/Isolation/);
    if(e.length)throw new Error(e[0]);
  });
});
T("shove : un texte cuivre ne se pousse pas",()=>{
  rtCarte({tracks:[RT_A,{l:0,net:"",w:0.2,x1:20,y1:8,x2:20,y2:12,texte:true}]},()=>{
    startRoute(10,10,true);rtClic(30,10);if(S.route)commitRoute();
    const t=S.tracks.filter(x=>!x.net);
    if(t.length!==1||!t[0].texte||t[0].y1!==8||t[0].y2!==12)throw new Error("le trait du texte a été déformé : "+JSON.stringify(t));
  });
});
T("shove : un via poussé n'emmène pas une piste verrouillée",()=>{
  rtCarte({tracks:[RT_A,{l:0,net:"B",w:0.3,x1:20,y1:10.2,x2:20,y2:20,locked:true}],
           vias:[{x:20,y:10.2,d:0.8,drill:0.4,a:0,b:1,net:"B"}]},()=>{
    startRoute(10,10,true);rtClic(30,10);if(S.route)commitRoute();
    const t=S.tracks.filter(x=>x.net==="B");
    if(t.length!==1||!t[0].locked||t[0].y1!==10.2)throw new Error("la piste verrouillée a bougé : "+JSON.stringify(t));
  });
});
T("contournement : le détour ne passe pas entre l'obstacle et le bord, sous la marge du DRC",()=>{
  rtCarte({rule:{route:"walk"},tracks:[{l:0,net:"A",w:0.3,x1:8,y1:1.5,x2:10,y2:1.5}],
           fps:[{ref:"U1",x:20,y:1.6,rot:0,side:0,nets:{1:"B"},pads:[{n:1,x:0,y:0,w:1.5,h:1.5,shape:"rect"}]}]},()=>{
    startRoute(10,1.5,true);rtClic(30,1.5);if(S.route)commitRoute();
    if(S.tracks.length<2)throw new Error("rien n'est posé");
    const e=rtErr(/trop près du bord|Isolation/);
    if(e.length)throw new Error(e[0]);
  });
});
T("tracé : une région pleine d'un autre net est un obstacle pour le routeur",()=>{
  rtCarte({tracks:[RT_A],zones:[{id:5,l:0,net:"B",plein:true,pts:[{x:15,y:5},{x:25,y:5},{x:25,y:15},{x:15,y:15}]}]},()=>{
    startRoute(10,10,true);rtClic(30,10);if(S.route)commitRoute();
    const e=rtErr(/Région pleine/);
    if(e.length)throw new Error(e[0]);
  });
});
T("Ctrl+Z en plein tracé : le geste est abandonné, l'édition d'avant reste",()=>{
  rtCarte({tracks:[RT_A,{l:0,net:"B",w:0.3,x1:5,y1:10.6,x2:30,y2:10.6},{l:0,net:"C",w:0.3,x1:40,y1:30,x2:50,y2:30}]},()=>{
    S.undo=[serialize()];S.redo=[];
    startRoute(10,10,true);rtClic(20,10);rtClic(20,14);
    undo();
    if(S.route)throw new Error("le tracé est encore en cours");
    if(S.undo.length!==1||S.redo.length)throw new Error("l'historique a bougé : "+S.undo.length+" / "+S.redo.length);
    if(S.tracks.length!==3||S.tracks.filter(t=>t.net==="B").length!==1)throw new Error("la carte n'est pas celle d'avant le geste : "+S.tracks.length+" pistes");
  });
});
T("retour arrière sous un changement de couche : le via repart avec lui",()=>{
  rtCarte({tracks:[RT_A]},()=>{
    startRoute(10,10,true);rtClic(20,10);
    if(!routeVia())throw new Error("via refusé");
    rtClic(20,20);backRoute();
    if(S.vias.length!==1)throw new Error("le via devait rester tant qu'on est dessus");
    backRoute();
    if(S.route.layer!==0||S.vias.length)throw new Error("couche "+S.route.layer+", "+S.vias.length+" via(s) resté(s)");
  });
});

T("tracé : un clic dans la marge du bord de carte est refusé, à la cote du DRC",()=>{
  rtCarte({tracks:[{l:0,net:"A",w:0.3,x1:8,y1:1.5,x2:10,y2:1.5}]},()=>{
    startRoute(10,1.5,true);
    routeToPoint({x:12,y:0.5});                   // axe à 0,5 mm du contour : il en faut 0,4 + 0,15
    if(!S.route.bad||!S.route.bord)throw new Error("le trajet dans la marge devait être refusé");
    const n=S.route.done.length;stepRoute();
    if(S.route.done.length!==n)throw new Error("un trajet refusé ne se pose pas");
    routeToPoint({x:12,y:0.55});                  // pile à la cote : accepté, et le DRC d'accord
    if(S.route.bad)throw new Error("à la cote exacte, le trajet devait passer");
    stepRoute();commitRoute();
    const e=rtErr(/trop près du bord/);
    if(e.length)throw new Error(e[0]);
  });
});
T("tracé : on sort d'une pastille de bord de carte, on ne longe pas le bord depuis elle",()=>{
  const fp=(h,y)=>({ref:"J1",x:20,y,rot:0,side:0,nets:{1:"A"},pads:[{n:1,x:0,y:0,w:1.5,h,shape:"rect"}]});
  // pastille au ras du contour, centre à 0,75 mm : la sortie vers l'intérieur passe, routeur et DRC d'accord
  rtCarte({fps:[fp(1.5,0.75)]},()=>{
    startRoute(20,0.75,true);routeToPoint({x:20,y:5});
    if(S.route.bad)throw new Error("la sortie perpendiculaire devait passer");
    stepRoute();commitRoute();
    const e=rtErr(/trop près du bord/);
    if(e.length)throw new Error(e[0]);
    startRoute(20,0.75,true);routeToPoint({x:30,y:0.3});
    if(!S.route.bad)throw new Error("longer le bord dans la marge devait être refusé");
  });
  /* centre de la pastille DANS la marge (0,3 mm) : posée là exprès (doigt de tranche) ;
     la sortie perpendiculaire passe, routeur et DRC d'accord, longer le bord reste refusé */
  rtCarte({fps:[fp(0.6,0.3)]},()=>{
    startRoute(20,0.3,true);routeToPoint({x:20,y:5});
    if(S.route.bad)throw new Error("la sortie d'une pastille de bord devait passer");
    stepRoute();commitRoute();
    const e=rtErr(/trop près du bord/);
    if(e.length)throw new Error(e[0]);
    startRoute(20,0.3,true);routeToPoint({x:30,y:0.3});
    if(!S.route.bad)throw new Error("longer le bord loin de la pastille devait être refusé");
  });
});
T("demi-trou (castellation) : ni la pastille coupée ni sa piste ne sont signalées, une piste quelconque au bord si",()=>{
  const j=(y,drill)=>({ref:"J1",x:20,y,rot:0,side:0,nets:{1:"A"},pads:[{n:1,x:0,y:0,w:1.2,h:1.2,shape:"circ",drill}]});
  rtCarte({fps:[j(0,0.6)],tracks:[{l:0,net:"A",w:0.3,x1:20,y1:0,x2:20,y2:5},
                                  {l:0,net:"B",w:0.3,x1:30,y1:0.3,x2:40,y2:0.3},
                                  {l:0,net:"A",w:0.3,x1:20,y1:0.3,x2:30,y2:0.3}]},()=>{
    const e=runDrc().filter(d=>!d.info&&/contour de carte/.test(d.msg));
    if(e.some(d=>/Pastille/.test(d.msg)))throw new Error("demi-trou signalé : "+e.map(d=>d.msg));
    const bord=e.filter(d=>/Piste/.test(d.msg));
    if(bord.length!==2)throw new Error("seules les deux pistes qui longent le bord sont attendues : "+bord.map(d=>d.msg+" @"+d.x));
    if(bord.some(d=>d.x===20&&d.y===2.5))throw new Error("la piste du demi-trou est signalée");
  });
  // une CMS qui déborde reste une erreur, une traversante entière dehors aussi
  rtCarte({fps:[{ref:"J1",x:20,y:0,rot:0,side:0,nets:{},pads:[{n:1,x:0,y:0,w:1.2,h:1.2,shape:"rect"}]},
                {ref:"J2",x:30,y:-2,rot:0,side:0,nets:{},pads:[{n:1,x:0,y:0,w:1.2,h:1.2,shape:"circ",drill:0.6}]}]},()=>{
    const n=runDrc().filter(d=>/^Pastille J[12]\.1 hors du contour/.test(d.msg)).length;
    if(n!==2)throw new Error("deux pastilles hors du contour attendues, "+n);
  });
});
T("via : refusé dans la marge du bord de carte (touche V, paire différentielle)",()=>{
  rtCarte({tracks:[{l:0,net:"A",w:0.3,x1:8,y1:0.6,x2:10,y2:0.6}]},()=>{
    startRoute(10,0.6,true);routeToPoint({x:20,y:0.6});stepRoute();
    if(routeVia()||S.vias.length)throw new Error("via posé à 0,2 mm du contour");
    if(S.route.layer!==0)throw new Error("un via refusé ne change pas de couche");
  });
  rtCarte({fps:[{ref:"J1",x:10,y:1.2,rot:0,side:0,nets:{1:"DP",2:"DN"},
      pads:[{n:1,x:0,y:-0.5,w:0.6,h:0.6,shape:"rect"},{n:2,x:0,y:0.5,w:0.6,h:0.6,shape:"rect"}]}],
    dpPairs:[{id:1,name:"USB",p:"DP",n:"DN"}]},()=>{
    S.scale=20;S.grid=0;
    if(!dpStart(10,1.2))throw new Error("départ de paire refusé");
    dpUpdate(20,1.2);
    if(S.dp.bad)throw new Error("la paire à 1,2 mm du bord devait passer");
    dpStep();dpVia();
    if(S.vias.length||S.dp.layer!==0)throw new Error("vias de paire posés dans la marge : "+S.vias.length);
    dpUpdate(30,0.4);
    if(!S.dp.bad)throw new Error("la paire dans la marge du bord devait être refusée");
  });
});
T("paire différentielle : jusqu'à deux demi-trous de bord, pas le long du bord loin d'eux",()=>{
  const dp=(ref,y,drill)=>({ref,x:30,y,rot:0,side:0,nets:{1:"DP",2:"DN"},
    pads:[{n:1,x:-0.75,y:0,w:0.8,h:0.8,shape:drill?"circ":"rect",drill},{n:2,x:0.75,y:0,w:0.8,h:0.8,shape:drill?"circ":"rect",drill}]});
  rtCarte({fps:[dp("J1",10,0),dp("J2",0,0.4)],dpPairs:[{id:1,name:"USB",p:"DP",n:"DN"}]},()=>{
    S.scale=20;S.grid=0;
    if(!dpStart(30,10))throw new Error("départ de paire refusé");
    dpUpdate(30,0);
    if(S.dp.bad)throw new Error("la paire jusqu'aux deux demi-trous devait passer");
    dpUpdate(45,0.4);
    if(!S.dp.bad)throw new Error("la paire qui longe le bord loin des demi-trous devait être refusée");
  });
  // le détour du routeur : une ligne du net jusqu'au demi-trou reste sur la carte à sa marge
  rtCarte({fps:[dp("J2",0,0.4)]},()=>{
    const m=S.rule.edge+0.1, pts=[{x:29.25,y:5},{x:29.25,y:0}];
    if(!pnsSurCarte(pts,m,"DP",0))throw new Error("jusqu'au demi-trou de son net : sur la carte");
    if(pnsSurCarte(pts,m,"B",0))throw new Error("un autre net n'a pas l'exception");
    if(pnsSurCarte([{x:29.25,y:0.2},{x:45,y:0.2}],m,"DP",0))throw new Error("loin du demi-trou, le long du bord : refusé");
  });
});

/* ---------- restes de l'audit : fabrication, « Nouveau », saisie, lecture, profil, sérigraphie ---------- */
T("bom.csv et positions.csv : ni mire ni point de test, comme le dossier JLCPCB",()=>{
  const g=serialize();
  try{
    loadDoc({cu:2,fps:[{id:1,ref:"R1",value:"10k",pkg:"0603",style:"chip",pins:2,x:30,y:30},
      {id:2,ref:"FID1",pkg:"Fiducial",libre:true,pins:1,x:10,y:10,pads:[{n:1,x:0,y:0,w:1,h:1,shape:"circ"}]},
      {id:3,ref:"TP1",pkg:"TestPoint",libre:true,pins:1,x:20,y:10,pads:[{n:1,x:0,y:0,w:1,h:1,shape:"circ"}]}]});
    const t=bomPcbCsvText()+positionsCsvText();
    if(/FID1|TP1/.test(t))throw new Error("mire ou point de test à poser :\n"+t);
    if((t.match(/R1/g)||[]).length<3)throw new Error("R1 doit rester dans les deux fichiers :\n"+t);
  }finally{loadDoc(JSON.parse(g),true);}
});
T("« Nouveau » ne garde ni découpe de zone, ni keep-out, ni port RF de la carte d'avant",()=>{
  const g=serialize(), conf=global.confirm;let demandes=0;
  global.confirm=()=>{demandes++;return true;};
  try{
    loadDoc({cu:2,fps:[{id:1,ref:"R1",style:"chip",pins:2,x:30,y:30}],
      cuts:[{id:5,l:0,pts:[{x:1,y:1},{x:5,y:1},{x:5,y:5}]}],
      interdits:[{id:7,nom:"KO",pts:[{x:25,y:5},{x:45,y:5},{x:45,y:25},{x:25,y:25}],ko:{l:-1,pistes:true,vias:true,zones:true}}],
      rf:{ports:[{ref:"R1",pin:"1"},null]}});
    if(!S.cuts.length||!S.interdits.length||!S.rf.ports[0])throw new Error("décor : "+JSON.stringify([S.cuts,S.interdits,S.rf]));
    newDoc();
    if(S.cuts.length||S.interdits.length||S.rf.ports[0])
      throw new Error("restes : cuts "+S.cuts.length+", keep-out "+S.interdits.length+", RF "+JSON.stringify(S.rf.ports[0]));
    // une carte faite de pistes seulement se vidait sans question
    loadDoc({cu:2,tracks:[{l:0,net:"A",w:0.3,x1:1,y1:1,x2:9,y2:1}]});
    demandes=0;newDoc();
    if(demandes!==1)throw new Error("carte sans boîtier vidée sans confirmation");
  }finally{global.confirm=conf;loadDoc(JSON.parse(g),true);}
});
T("export de fabrication : une carte de vias, zone et trous n'est pas « vide »",()=>{
  const g=serialize(), al=global.alert;let dit="";
  global.alert=m=>{dit=m;};
  try{
    loadDoc({cu:2,vias:[{x:10,y:10,d:0.8,drill:0.4,a:0,b:1,net:"GND"}],holes:[{id:3,x:5,y:5,d:3.2}],
      zones:[{id:1,l:0,net:"GND",pts:[{x:0,y:0},{x:50,y:0},{x:50,y:40},{x:0,y:40}]}]});
    if(!exportFab()||dit)throw new Error("exportFab refusé : "+dit);
    if(!exportJlcpcb()||dit)throw new Error("exportJlcpcb refusé : "+dit);
    loadDoc({cu:2});
    if(exportFab()||!/vide/.test(dit))throw new Error("une carte vraiment vide reste refusée");
  }finally{global.alert=al;loadDoc(JSON.parse(g),true);}
});
T("Propriétés : le champ Texte d'un dessin ne pousse qu'un instantané par saisie",()=>{
  const g=serialize();
  try{
    loadDoc({cu:2,drawings:[{id:1,shape:"text",layer:"silkT",text:"A",x1:10,y1:10,size:1.5}]});
    clearSel();S.sel.drawings.add(S.drawings[0].id);buildProps();
    const el=document.getElementById("pDrwTxt"), n0=S.undo.length;
    for(const v of ["AB","ABC","ABCD"])el.oninput({type:"input",target:{value:v}});
    el.onchange({type:"change",target:{value:"ABCD"}});
    if(S.drawings[0].text!=="ABCD")throw new Error("texte : "+S.drawings[0].text);
    if(S.undo.length-n0!==1)throw new Error((S.undo.length-n0)+" instantanés pour une saisie");
    undo();
    if(S.drawings[0].text!=="A")throw new Error("un Ctrl+Z doit rendre « A » : "+S.drawings[0].text);
    // la saisie suivante est un autre pas
    S.sel.drawings.add(S.drawings[0].id);buildProps();
    const e2=document.getElementById("pDrwTxt"), n1=S.undo.length;
    e2.oninput({type:"input",target:{value:"B"}});e2.onchange({type:"change",target:{value:"B"}});
    e2.oninput({type:"input",target:{value:"C"}});
    if(S.undo.length-n1!==2)throw new Error("deux saisies : "+(S.undo.length-n1)+" instantané(s)");
  }finally{loadDoc(JSON.parse(g),true);}
});
T("lecture : une piste de plus de 2 m ou un arc presque fermé est écarté",()=>{
  const d=(x2,y2,ca)=>normTrack(Object.assign({l:0,net:"A",w:0.3,x1:0,y1:0,x2,y2},ca?{ca}:{}),2);
  if(d(30000,30000))throw new Error("diagonale de 30 m gardée");
  if(d(10,0,6.2822))throw new Error("arc de 10 mm de corde et de plusieurs mètres de rayon gardé");
  if(!d(1500,1500)||!d(10,0,3)||!d(10,0,-1))throw new Error("une piste ordinaire doit rester");
  const g=serialize();
  try{
    loadDoc({cu:2,tracks:[{l:0,net:"A",w:0.3,x1:0,y1:0,x2:30000,y2:30000},{l:0,net:"A",w:0.3,x1:0,y1:0,x2:5,y2:0}]});
    if(S.tracks.length!==1)throw new Error(S.tracks.length+" piste(s) lue(s)");
  }finally{loadDoc(JSON.parse(g),true);}
});
T("profil fabricant inconnu de ce navigateur : le repli sur JLCPCB est dit",()=>{
  const garde=S.rule.mfgProfile, h=document.getElementById("fHint"), set=localStorage.setItem;
  try{
    h.textContent="";S.rule.mfgProfile="custom_ailleurs";
    if(pcbGetMfgProfile().id!=="jlcpcb")throw new Error("repli attendu sur jlcpcb");
    if(!/custom_ailleurs.*JLCPCB/.test(h.textContent))throw new Error("repli muet : « "+h.textContent+" »");
    h.textContent="";pcbGetMfgProfile();
    if(h.textContent)throw new Error("le repli ne se redit pas à chaque appel");
    S.rule.mfgProfile="jlcpcb";pcbGetMfgProfile();
    if(h.textContent)throw new Error("un profil connu ne dit rien");
    // l'enregistrement refusé par le navigateur se dit aussi
    localStorage.setItem=()=>{throw new Error("QuotaExceededError");};
    pcbSaveMfgProfiles();
    if(!/non enregistré/.test(h.textContent))throw new Error("écriture refusée muette : « "+h.textContent+" »");
  }finally{localStorage.setItem=set;S.rule.mfgProfile=garde;h.textContent="";}
});
T("sérigraphie à l'écran : les ouvertures rangées par case donnent le même contour que la liste entière",()=>{
  const g=serialize();
  try{
    const fps=[];let s=7;const rnd=()=>(s=(s*16807)%2147483647)/2147483647;
    for(let i=0;i<60;i++)fps.push({id:i+1,ref:"R"+(i+1),style:i%3?"chip":"sop",pins:i%3?2:8,
      x:5+rnd()*60,y:5+rnd()*60,rot:[0,90,45,30][i%4],side:i%5?0:1});
    loadDoc({cu:2,board:{x:0,y:0,w:70,h:70},fps,vias:[{x:20,y:20,d:0.8,drill:0.4,a:0,b:1,net:""}]});
    for(const f of [0,1]){
      const ouv=maskOpenings(f), de=ouvParCase(ouv,0.15);
      for(const fp of S.fps){
        if(!!fp.side!==!!f)continue;
        const b=fpBBox(fp), m=10;   // cadre large : seul compte que rien d'utile ne manque
        const a=JSON.stringify(silkContour(fp,ouv,0.15)), z=JSON.stringify(silkContour(fp,de(b.x1-m,b.y1-m,b.x2+m,b.y2+m),0.15));
        if(a!==z)throw new Error(fp.ref+" : contour différent");
      }
    }
    // et au cadre exact du corps, celui que prend drawSilk
    const fp=S.fps[0], ouv=maskOpenings(0), T2=fpXform(fp), bb=bodyOf(fp);
    const c=[T2(bb.x1,bb.y1),T2(bb.x2,bb.y1),T2(bb.x2,bb.y2),T2(bb.x1,bb.y2)], xs=c.map(p=>p.x), ys=c.map(p=>p.y);
    const z=silkContour(fp,ouvParCase(ouv,0.15)(Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)),0.15);
    if(JSON.stringify(z)!==JSON.stringify(silkContour(fp,ouv,0.15)))throw new Error("cadre exact : contour différent");
    draw();
  }finally{loadDoc(JSON.parse(g),true);}
});
T("variantes PCB : un boîtier à plusieurs parties est non monté dès qu'une partie le dit, dans les deux ordres",()=>{
  const g=serialize(), sch=carteVariantes();
  try{
    const nm=()=>JSON.stringify(S.fps.find(f=>f.ref==="U1").nonMonte||null);
    sch.pages[0].comps=[{ref:"U1",type:"ic",nonMonte:["v1"]},{ref:"U1",type:"ic"}];
    pcbVarDepuisSchema(sch);
    if(nm()!=='["v1"]')throw new Error("U1A non monté, U1B lu après : "+nm());
    sch.pages[0].comps.reverse();
    pcbVarDepuisSchema(sch);
    if(nm()!=='["v1"]')throw new Error("ordre inverse : "+nm());
  }finally{loadDoc(JSON.parse(g),true);}
});
T("dessin : texte, cadre et arc sortent les mêmes traits au Gerber de sérigraphie et à celui d'une couche de dessin",()=>{
  const g=serialize();
  try{
    const D=l=>[{id:1,shape:"text",layer:l,text:"Ab1",x1:10,y1:10,size:1.5,rot:90},
      {id:2,shape:"rect",layer:l,x1:20,y1:20,x2:30,y2:25,width:0.2},
      {id:3,shape:"line",layer:l,x1:5,y1:30,x2:15,y2:30,ca:1.2,width:0.2}];
    const corps=t=>t.split("\n").filter(x=>/D0[123]\*$/.test(x)).join("\n");
    for(const face of ["T","B"]){
      loadDoc({cu:2,board:{x:0,y:0,w:50,h:40},drawings:D("silk"+face)});
      const a=corps(gerberSilk(face==="B"?1:0));
      loadDoc({cu:2,board:{x:0,y:0,w:50,h:40},drawings:D("fab"+face)});
      const b=corps(gerberDessin("fab"+face,"Fab"));
      if(!a||a!==b)throw new Error("face "+face+" : tracés différents ("+a.split("\n").length+" / "+b.split("\n").length+" lignes)");
    }
  }finally{loadDoc(JSON.parse(g),true);}
});

/* ---------- outils de vue et de lot (52-outils-vue.js, jeux de couches) ---------- */
const ETAT_AVANT_OUTILS=serialize();   // les essais asynchrones, à la fin, reprennent la carte laissée ici
T("jeux de couches : dessus, dessous, plans, signaux ; la couche active reste visible",()=>{
  loadDoc({cu:4,board:{x:0,y:0,w:50,h:40}});
  S.cuL[1].role="gnd";S.cuL[1].plane=true;S.cuL[1].net="GND";S.active=2;
  const vis=()=>S.cuL.map(L=>L.vis?1:0).join("");
  couchesJeu("dessus");
  if(vis()!=="1000"||S.active!==0||S.show.silkB||!S.show.silkT)throw new Error("dessus : "+vis()+" active "+S.active);
  couchesJeu("dessous");
  if(vis()!=="0001"||S.active!==3||S.show.silkT||!S.show.silkB)throw new Error("dessous : "+vis());
  couchesJeu("plans");
  if(vis()!=="0100"||S.active!==1)throw new Error("plans : "+vis());
  couchesJeu("signaux");
  if(vis()!=="1011")throw new Error("signaux : "+vis());
  couchesJeu("tout");
  if(vis()!=="1111"||!S.show.silkT||!S.show.silkB)throw new Error("tout : "+vis());
  S.cuL[1].role="signal";S.cuL[1].plane=false;
  couchesJeu("plans");
  if(vis()!=="1111")throw new Error("sans plan, rien ne doit changer : "+vis());
  couchesJeu("seule");
  if(S.contrast!==2)throw new Error("couche seule : contraste "+S.contrast);
  setContrast(0);
});
T("inspecteur : net, couche, largeur et isolement de ce qui est sous le pointeur",()=>{
  loadDoc({cu:2,board:{x:0,y:0,w:50,h:40}});
  S.tracks.push({l:0,net:"SIG",w:0.3,x1:5,y1:5,x2:20,y2:5});
  S.vias.push(mkVia(30,10,"GND"));touch();
  const t=inspLignes(hitTest(10,5)).join(" | ");
  if(!/^Piste · SIG/.test(t)||!/largeur 0\.3 mm/.test(t)||!/Isolement \d/.test(t))throw new Error(t);
  const v=inspLignes(hitTest(30,10)).join(" | ");
  if(!/^Via · GND/.test(v)||!/perçage/.test(v))throw new Error(v);
  if(inspLignes(hitTest(40,30)).length)throw new Error("rien sous le pointeur : pas de bulle");
  S.unite="mil";
  if(!/largeur 11\.8 mil/.test(inspLignes(hitTest(10,5)).join(" ")))throw new Error("unité mil");
  S.unite="mm";
});
T("repères : au-dessus, au centre, en dessous, à gauche, à droite ; un composant verrouillé ne bouge pas",()=>{
  loadDoc({cu:2,board:{x:0,y:0,w:50,h:40}});
  const R=mkFp("R1","10k","",2);R.x=20;R.y=20;S.fps.push(R);
  const C=mkFp("C1","1u","",2);C.x=35;C.y=20;C.locked=true;S.fps.push(C);touch();
  const bb=fpBBox(R);
  reperesPlacer([R],"centre");
  if(Math.abs(fpTextPos(R).ref.y-(bb.y1+bb.y2)/2)>1e-3||Math.abs(fpTextPos(R).ref.x-20)>1e-3)throw new Error("centre");
  reperesPlacer([R],"dessous");
  if(!(fpTextPos(R).ref.y>bb.y2))throw new Error("dessous");
  reperesPlacer([R],"gauche");
  if(!(fpTextPos(R).ref.x<bb.x1))throw new Error("gauche");
  reperesPlacer([R],"droite");
  if(!(fpTextPos(R).ref.x>bb.x2))throw new Error("droite");
  reperesPlacer([R],"dessus");
  if(R.refOffX||R.refOffY)throw new Error("au-dessus : le repère d'usine, sans décalage");
  R.refOffY=3;
  if(reperesCommande("centre",true)!==1||C.refOffY)throw new Error("le verrouillé reste");
  undo();if(S.fps.find(f=>f.ref==="R1").refOffY!==3)throw new Error("Ctrl+Z rend le décalage");
});
T("zones en lot : zone → polygone plein → rectangle plein → hachurée, net changé d'un coup",()=>{
  loadDoc({cu:2,board:{x:0,y:0,w:50,h:40}});
  const z1={l:0,net:"GND",pts:[{x:5,y:5},{x:15,y:5},{x:12,y:15}]}, z2={l:1,net:"GND",pts:[{x:20,y:5},{x:30,y:5},{x:30,y:15},{x:20,y:15}],hachure:{pas:1,larg:0.25}};
  S.zones.push(z1,z2);clearSel();S.sel.zones.add(z1);S.sel.zones.add(z2);touch();
  zonesLotCommande({type:"polygone plein",net:"3V3"});
  if(!z1.plein||!z2.plein||z2.hachure||z1.net!=="3V3"||z2.net!=="3V3"||z1.pts.length!==3)throw new Error("polygone plein");
  zonesLotCommande({type:"rectangle plein",net:""});
  if(z1.pts.length!==4||z1.pts[2].x!==15||z1.pts[2].y!==15||z1.net!=="3V3")throw new Error("rectangle plein : "+JSON.stringify(z1.pts));
  zonesLotCommande({type:"zone hachurée",net:"(aucun)"});
  if(z1.plein||!z1.hachure||z1.net!=="")throw new Error("hachurée, sans net");
  zonesLotCommande({type:"zone de cuivre",net:""});
  if(z1.plein||z1.hachure)throw new Error("zone de cuivre");
  undo();if(!S.zones.some(z=>z.hachure))throw new Error("Ctrl+Z rend la zone hachurée");
  clearSel();
  if(zonesLotCommande({type:"polygone plein"})!==0)throw new Error("sans sélection : rien");
});
loadDoc(JSON.parse(ETAT_AVANT_OUTILS),true);

if(require.main===module)require("./commun.js").fin();
