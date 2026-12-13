/* =============================================================================
   editeur-pcb/test/essais-espace-selection.js
   Banc d'essai de l'éditeur PCB — espace de travail (commun/workspace.js),
   sélection multiple et presse-papier.
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-espace-selection.js
   (ou node editeur-pcb/test/harness.js espace-selection).
   ============================================================================= */
"use strict";
const {dom,fire,key,sc,USINE,HORS_SUJET_BORD,T}=require("./commun.js");

/* ==========================================================================
   Espace de travail (commun/workspace.js)
   C'est le module dont l'arrivée avait mis le banc d'essai à l'arrêt : il a
   maintenant ses propres essais. Le DOM factice déplace vraiment les panneaux,
   on interroge donc l'arbre et pas seulement l'état interne.
   ========================================================================== */
T("disposition d'usine appliquée au démarrage",()=>{
  const d=wsDefault();
  if(d.docks.dockL!==212)throw new Error("largeur du dock gauche perdue");
  // wsDefault() rend une copie : la modifier ne doit pas polluer la config
  d.order.dockL.push("intrus");d.panels.props.grow=99;
  const e=wsDefault();
  if(e.order.dockL.indexOf("intrus")>=0)throw new Error("wsDefault() partage son tableau");
  if(e.panels.props.grow===99)throw new Error("wsDefault() partage ses panneaux");
  if(JSON.stringify(dom.dockIds("dockL"))!==JSON.stringify(["stack"]))
    throw new Error("dock gauche : "+dom.dockIds("dockL"));
  if(JSON.stringify(dom.dockIds("dockR"))!==JSON.stringify(["props","list","stackup"]))
    throw new Error("dock droit : "+dom.dockIds("dockR"));
  if(dom.dockIds("dockB").length)throw new Error("le dock du bas devrait être vide");
  if(!dom.docks.dockB.classList.contains("empty"))
    throw new Error("un dock vide porte la classe « empty »");
});
T("séparateur entre panneaux d'un même dock",()=>{
  const n=dom.docks.dockR.children.filter(c=>c.classList.contains("psplit")).length;
  if(n!==2)throw new Error("3 panneaux = 2 séparateurs, obtenu "+n);
  const g=dom.docks.dockL.children.filter(c=>c.classList.contains("psplit")).length;
  if(g!==0)throw new Error("1 panneau = aucun séparateur, obtenu "+g);
});
T("déplacer un panneau d'un dock à l'autre",()=>{
  wsMove("props","dockB",0);
  if(wsPlaceOf("props")!=="dockB")throw new Error("place non mise à jour");
  if(wsLabel("props")!=="bas")throw new Error("libellé : "+wsLabel("props"));
  if(dom.panels.props.parentNode!==dom.docks.dockB)
    throw new Error("le panneau n'a pas suivi dans l'arbre");
  if(JSON.stringify(dom.dockIds("dockR"))!==JSON.stringify(["list","stackup"]))
    throw new Error("dock droit après départ : "+dom.dockIds("dockR"));
  // l'ordre demandé est respecté
  wsMove("stack","dockB",0);
  if(JSON.stringify(dom.dockIds("dockB"))!==JSON.stringify(["stack","props"]))
    throw new Error("insertion en tête ratée : "+dom.dockIds("dockB"));
});
T("détacher puis rattacher un panneau",()=>{
  wsToggleFloat("props");
  if(wsPlaceOf("props")!=="float")throw new Error("le panneau devrait flotter");
  if(dom.panels.props.parentNode!==dom.floatLayer)
    throw new Error("le flottant doit vivre dans #floatLayer");
  if(!dom.panels.props.classList.contains("floating"))
    throw new Error("classe « floating » absente");
  const h=dom.panels.props.querySelectorAll(".fres").length;
  if(h!==8)throw new Error("8 poignées de redimensionnement attendues, "+h);
  wsToggleFloat("props");
  if(wsPlaceOf("props")!=="dockB")throw new Error("retour au dernier dock raté");
  if(dom.panels.props.querySelectorAll(".fres").length)
    throw new Error("les poignées devaient disparaître au rattachement");
  if(dom.panels.props.classList.contains("floating"))
    throw new Error("classe « floating » non retirée");
});
T("détacher, maximiser en plein écran puis restaurer un panneau",()=>{
  wsToggleFloat("props");
  if(wsPlaceOf("props")!=="float")throw new Error("le panneau devrait flotter");
  wsToggleMaximize("props");
  if(!dom.panels.props.classList.contains("maximized"))
    throw new Error("classe « maximized » attendue");
  if(dom.panels.props.querySelectorAll(".fres").length)
    throw new Error("les poignées de redimensionnement doivent disparaître en plein écran");
  wsToggleMaximize("props");
  if(dom.panels.props.classList.contains("maximized"))
    throw new Error("classe « maximized » non retirée");
  if(dom.panels.props.querySelectorAll(".fres").length!==8)
    throw new Error("8 poignées attendues après restauration");
  wsToggleFloat("props");
});
T("plein écran depuis un dock : le panneau revient à sa place exacte",()=>{
  const avant=JSON.stringify(dom.dockIds("dockB"));
  wsToggleMaximize("stack");
  if(wsPlaceOf("stack")!=="float")throw new Error("le plein écran passe par le calque flottant");
  if(!dom.panels.stack.classList.contains("maximized"))throw new Error("classe « maximized » attendue");
  if(wsMaximise()!=="stack")throw new Error("wsMaximise doit le désigner");
  wsToggleMaximize("stack");
  if(wsPlaceOf("stack")!=="dockB")throw new Error("retour au dock d'origine raté : "+wsPlaceOf("stack"));
  if(JSON.stringify(dom.dockIds("dockB"))!==avant)
    throw new Error("rang perdu : "+dom.dockIds("dockB")+" au lieu de "+avant);
  if(dom.panels.stack.classList.contains("maximized"))throw new Error("classe « maximized » non retirée");
  if(wsMaximise()!==null)throw new Error("plus aucun panneau en plein écran");
  /* détacher depuis le plein écran rattache aussi à la place d'origine */
  wsToggleMaximize("stack");
  wsToggleFloat("stack");
  if(JSON.stringify(dom.dockIds("dockB"))!==avant)
    throw new Error("détacher depuis le plein écran : "+dom.dockIds("dockB"));
});
T("un panneau fermé ou replié reparaît à sa place quand il a quelque chose à dire",()=>{
  wsClose("list");
  if(!wsReveler("list"))throw new Error("wsReveler doit répondre vrai");
  if(wsPlaceOf("list")!=="dockR")throw new Error("il reparaît dans son dock : "+wsPlaceOf("list"));
  wsToggleCollapse("list");
  wsReveler("list");
  if(dom.panels.list.classList.contains("collapsed"))throw new Error("il doit se déplier");
  if(!dom.panels.list.classList.contains("ws-signal"))throw new Error("son en-tête doit s'allumer");
  if(wsReveler("inconnu"))throw new Error("un panneau inconnu ne se révèle pas");
});
T("fermer et rouvrir un panneau",()=>{
  wsClose("list");
  if(wsPlaceOf("list")!=="hidden")throw new Error("le panneau devrait être masqué");
  if(dom.panels.list.parentNode!==dom.store)
    throw new Error("un panneau fermé retourne au magasin");
  wsShow("list");
  if(wsPlaceOf("list")==="hidden")throw new Error("réouverture ratée");
  if(dom.panels.list.parentNode!==dom.docks.dockR)
    throw new Error("le panneau devrait revenir à son dernier dock");
});
T("replier un panneau",()=>{
  wsToggleCollapse("stackup");
  if(!dom.panels.stackup.classList.contains("collapsed"))throw new Error("repli sans effet");
  wsToggleCollapse("stackup");
  if(dom.panels.stackup.classList.contains("collapsed"))throw new Error("dépli sans effet");
});
T("la disposition est écrite dans le profil de l'utilisateur",()=>{
  const d=profLire(WS_SECTION);
  if(!d)throw new Error("rien sous la section "+WS_SECTION);
  if(d.order.dockB.indexOf("stack")<0)
    throw new Error("le déplacement n'a pas été enregistré : "+JSON.stringify(d.order));
  // et la copie locale porte bien le nom de l'utilisateur, pas la clé nue
  if(dom.storage.getItem(WS_KEY))
    throw new Error("la disposition traîne encore hors du profil");
});
T("relecture d'une disposition enregistrée",()=>{
  const saved=JSON.stringify(profLire(WS_SECTION));
  WS=wsDefault();wsApply(false);
  if(JSON.stringify(dom.dockIds("dockL"))!==JSON.stringify(["stack"]))
    throw new Error("réinitialisation ratée");
  wsLoad();wsApply(false);
  if(wsPlaceOf("stack")!=="dockB")throw new Error("disposition non relue");
  if(JSON.stringify(profLire(WS_SECTION))!==saved)
    throw new Error("wsApply(false) ne doit pas réécrire le profil");
});
T("une disposition corrompue retombe sur l'usine",()=>{
  profEcrire(WS_SECTION,
    {order:{dockL:["stack","fantome","stack"]},docks:{dockL:-9}});
  WS=wsDefault();wsLoad();wsApply(false);
  if(wsPlaceOf("fantome")!=="hidden")
    throw new Error("un panneau inconnu ne doit pas être placé");
  if(dom.dockIds("dockL").filter(x=>x==="stack").length!==1)
    throw new Error("doublon accepté : "+dom.dockIds("dockL"));
  if(WS.docks.dockL<150)throw new Error("largeur négative acceptée : "+WS.docks.dockL);
  // les panneaux absents du fichier retrouvent leur place d'usine
  for(const id of ["stackup","props","list"])
    if(wsPlaceOf(id)==="hidden")throw new Error(id+" a disparu");
  profOublier(WS_SECTION);
  WS=wsDefault();wsLoad();wsApply(false);
  if(JSON.stringify(dom.dockIds("dockL"))!==JSON.stringify(["stack"]))
    throw new Error("section absente : la disposition d'usine devait s'appliquer");
});
T("la disposition d'avant les profils est reprise une dernière fois",()=>{
  // Un dépôt mis à jour trouve une disposition sous la clé nue : elle sert
  // encore, faute de quoi chacun retrouverait ses panneaux d'usine un matin.
  profOublier(WS_SECTION);
  dom.storage.setItem(WS_KEY,JSON.stringify({
    docks:{dockL:212,dockR:330,dockB:200},
    order:{dockL:[],dockR:["props","list","stackup"],dockB:["stack"]},
    panels:{}}));
  WS=wsDefault();wsLoad();wsApply(false);
  if(wsPlaceOf("stack")!=="dockB")
    throw new Error("héritage ignoré : "+wsPlaceOf("stack"));
  wsSave();
  if(!profLire(WS_SECTION))throw new Error("l'héritage n'a pas rejoint le profil");
  dom.storage.removeItem(WS_KEY);
  profOublier(WS_SECTION);
  WS=wsDefault();wsApply(false);      // la suite part de la disposition d'usine
});
T("menu de l'espace de travail : titres échappés",()=>{
  dom.panels.list.dataset.title='Nets <img src=x onerror="pan()">';
  const h=wsMenuBuild().innerHTML;
  dom.panels.list.dataset.title="Nets & composants";
  if(h.indexOf("<img")>=0)throw new Error("titre de panneau injecté tel quel dans le menu");
  if(h.indexOf("&lt;img")<0)throw new Error("titre non échappé : "+h);
  const m=wsMenuBuild().innerHTML;
  for(const t of ["Tout afficher","Disposition en colonnes","Réinitialiser la disposition"])
    if(m.indexOf(t)<0)throw new Error("entrée de menu manquante : "+t);
  if(m.indexOf('data-tgl="stack"')<0)throw new Error("bascule de panneau manquante");
});
T("poignée d'un dock vide neutralisée",()=>{
  const g=document.querySelectorAll(".gut[data-dock]").find(x=>x.dataset.dock==="dockL");
  if(!g)throw new Error("poignée de dock introuvable");
  if(g.classList.contains("off"))throw new Error("un dock peuplé garde sa poignée active");
  wsMove("stack","hidden");
  if(!g.classList.contains("off"))throw new Error("un dock vide neutralise sa poignée");
  wsShow("stack");
});
/* ==========================================================================
   Sélection multiple au Ctrl+clic et presse-papier
   ========================================================================== */
/* Deux empreintes posées pour ces essais : le document a pu être remplacé par
   les essais précédents, on ne s'appuie pas sur la netlist importée. */
function deuxEmpreintes(){
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.cuts=[];
  const a=mkFp("U1","NE555","DIP-8",8); a.x=20; a.y=20;
  const b=mkFp("C1","100n","0603",2);   b.x=45; b.y=20;
  S.fps.push(a,b);touch();clearSel();
  return [a,b];
}
T("Ctrl+clic ajoute puis retire de la sélection",()=>{
  setMode("select");S.active=0;
  const [u1,c1]=deuxEmpreintes();
  clearSel();
  fire("pointerdown",sc(u1.x,u1.y));fire("pointerup",sc(u1.x,u1.y));
  if(S.sel.fps.size!==1)throw new Error("clic simple : une seule empreinte");
  fire("pointerdown",Object.assign(sc(c1.x,c1.y),{ctrlKey:true}));
  fire("pointerup",sc(c1.x,c1.y));
  if(S.sel.fps.size!==2)throw new Error("Ctrl+clic devait ajouter, "+S.sel.fps.size);
  // second Ctrl+clic : elle sort de la sélection
  fire("pointerdown",Object.assign(sc(c1.x,c1.y),{ctrlKey:true}));
  fire("pointerup",sc(c1.x,c1.y));
  if(S.sel.fps.size!==1)throw new Error("Ctrl+clic devait retirer, "+S.sel.fps.size);
  if(!S.sel.fps.has(u1.id))throw new Error("la mauvaise empreinte est sortie");
  // clic simple sur le vide : tout retombe
  fire("pointerdown",sc(-50,-50));fire("pointerup",sc(-50,-50));
  if(selCount())throw new Error("le vide devait vider la sélection");
});
T("une sélection multiple se déplace d'un bloc",()=>{
  const [u1,c1]=deuxEmpreintes();
  clearSel();
  fire("pointerdown",sc(u1.x,u1.y));fire("pointerup",sc(u1.x,u1.y));
  fire("pointerdown",Object.assign(sc(c1.x,c1.y),{ctrlKey:true}));
  fire("pointerup",sc(c1.x,c1.y));
  const x0=u1.x, y0=u1.y, x1=c1.x, y1=c1.y;
  fire("pointerdown",sc(c1.x,c1.y));
  fire("pointermove",sc(c1.x+5,c1.y+5));
  fire("pointerup",sc(c1.x+5,c1.y+5));
  if(Math.abs(u1.x-(x0+5))>0.6||Math.abs(u1.y-(y0+5))>0.6)
    throw new Error("la première empreinte devait suivre : "+u1.x+","+u1.y);
  if(Math.abs(c1.x-(x1+5))>0.6)throw new Error("la seconde n'a pas bougé");
  undo();
});
/* La touche U de l'éditeur schématique, portée sur la carte : le lasso prend
   tout, U ne retire que le cuivre routé — segments et vias — et laisse les
   empreintes en place, et sélectionnées. Les zones ne sont pas du routage. */
T("U ne déroute que le cuivre de la sélection",()=>{
  const [u1,c1]=deuxEmpreintes();
  setMode("select");S.active=0;
  S.tracks=[{l:0,net:"N$1",w:0.3,x1:10,y1:10,x2:20,y2:10},
            {l:0,net:"N$1",w:0.3,x1:20,y1:10,x2:20,y2:20}];
  S.vias=[{x:20,y:20,d:0.8,drill:0.4,a:0,b:S.cu-1,net:"N$1"}];
  S.zones=[{l:0,net:"GND",pts:[{x:0,y:0},{x:30,y:0},{x:30,y:30},{x:0,y:30}]}];
  touch();clearSel();
  // le lasso a tout pris : deux empreintes, deux segments, un via, une zone
  S.sel.fps.add(u1.id);S.sel.fps.add(c1.id);
  S.tracks.forEach(t=>S.sel.tracks.add(t));
  S.vias.forEach(v=>S.sel.vias.add(v));
  S.zones.forEach(z=>S.sel.zones.add(z));
  const n=unrouteSel();
  if(n!==3)throw new Error("2 segments et 1 via devaient partir, "+n);
  if(S.tracks.length)throw new Error(S.tracks.length+" segment(s) restent");
  if(S.vias.length)throw new Error("le via devait partir avec sa piste");
  if(S.fps.length!==2)throw new Error("les empreintes devaient rester");
  if(S.sel.fps.size!==2)throw new Error("les empreintes devaient rester sélectionnées");
  if(S.zones.length!==1||S.sel.zones.size!==1)
    throw new Error("une zone de cuivre n'est pas du routage : elle reste");
  // sélection sans cuivre routé : rien ne bouge, et surtout pas les empreintes
  if(unrouteSel())throw new Error("il n'y avait plus rien à dérouter");
  if(S.fps.length!==2)throw new Error("une sélection sans piste ne doit rien supprimer");
  if(S.zones.length!==1)throw new Error("la zone ne devait pas partir non plus");
  // seul le cuivre sélectionné part
  S.tracks=[{l:0,net:"N$1",w:0.3,x1:0,y1:0,x2:10,y2:0},
            {l:0,net:"N$2",w:0.3,x1:0,y1:5,x2:10,y2:5}];
  touch();clearSel();S.sel.tracks.add(S.tracks[1]);
  if(unrouteSel()!==1)throw new Error("un seul segment devait partir");
  if(S.tracks.length!==1)throw new Error("il devait rester un segment");
  if(S.tracks[0].net!=="N$1")throw new Error("le mauvais segment est parti");
  // et le geste se défait
  undo();
  if(S.tracks.length!==2)throw new Error("Ctrl+Z devait rendre le segment déroutés");
  // rien de sélectionné du tout : U le dit et ne touche à rien
  clearSel();
  if(unrouteSel())throw new Error("sans sélection, U ne supprime rien");
  if(S.tracks.length!==2)throw new Error("le cuivre non sélectionné ne bouge pas");
  // la touche elle-même, et le bouton de la barre d'outils
  S.sel.tracks.add(S.tracks[0]);
  key("u");
  if(S.tracks.length!==1)throw new Error("la touche U n'est pas branchée");
  S.sel.tracks.add(S.tracks[0]);
  $("bUnroute").onclick();
  if(S.tracks.length!==0)throw new Error("le bouton « Dérouter » n'est pas branché");
});
T("copier / coller une sélection",()=>{
  const u1=deuxEmpreintes()[0];
  S.tracks=[{l:0,net:"N$1",w:0.3,x1:10,y1:10,x2:20,y2:10}];
  touch();
  clearSel();S.sel.fps.add(u1.id);S.sel.tracks.add(S.tracks[0]);
  const nf=S.fps.length, nt=S.tracks.length;
  if(!copySelPcb())throw new Error("copie refusée");
  S.mouse={x:60,y:40};
  pasteClipPcb();
  if(S.fps.length!==nf+1)throw new Error("une empreinte devait naître, "+S.fps.length);
  if(S.tracks.length!==nt+1)throw new Error("une piste devait naître");
  const refs=S.fps.map(f=>f.ref);
  if(new Set(refs).size!==refs.length)throw new Error("repères en double : "+refs.join(" "));
  if(S.sel.fps.size!==1||S.sel.tracks.size!==1)
    throw new Error("le collage doit sélectionner ce qu'il pose");
  /* Le coin haut-gauche du bloc atterrit sous le pointeur : ici c'est le début
     de la piste (10,10), l'empreinte étant 10 mm plus loin dans les deux sens. */
  const piste=S.tracks.find(t=>S.sel.tracks.has(t));
  if(Math.abs(piste.x1-60)>0.6||Math.abs(piste.y1-40)>0.6)
    throw new Error("collage hors du pointeur : "+piste.x1+","+piste.y1);
  const neuf=S.fps.find(f=>S.sel.fps.has(f.id));
  if(Math.abs(neuf.x-70)>0.6||Math.abs(neuf.y-50)>0.6)
    throw new Error("écart interne au bloc non conservé : "+neuf.x+","+neuf.y);
  if(neuf.value!==u1.value)throw new Error("la copie a perdu sa valeur");
  undo();
  if(S.fps.length!==nf)throw new Error("l'annulation devait tout retirer");
});
T("presse-papier : un contenu invalide ne casse rien",()=>{
  const nf=S.fps.length, nt=S.tracks.length;
  pcbSetClip({fps:[{style:"inconnu"},null],tracks:[{x1:0,y1:0}],vias:["x"]});
  S.mouse={x:0,y:0};
  pasteClipPcb();
  if(S.tracks.length!==nt)throw new Error("une piste inutilisable a été posée");
  if(S.fps.length!==nf+1)throw new Error("l'empreinte devait être rattrapée par les valeurs d'usine");
  undo();
});
T("repère libre : R12 devient R13 puis R14",()=>{
  const used=new Set(["R12","R13"]);
  if(freeFpRef("R12",used)!=="R14")throw new Error(freeFpRef("R12",used));
  if(freeFpRef("Q1",used)!=="Q1")throw new Error("un repère libre ne doit pas changer");
  if(freeFpRef("",used)!=="U1")throw new Error("un repère vide reçoit un numéro");
});
T("réglages d'usine : grille 0,5 mm et pistes à 45°",()=>{
  if(USINE.grid!==0.5)throw new Error("grille d'usine attendue à 0,5 mm : "+USINE.grid);
  if(USINE.corner!=="45")throw new Error("angle d'usine attendu à 45° : "+USINE.corner);
  if(!GRID_STEPS.includes(0.1))throw new Error("0,1 mm doit rester dans les pas proposés");
});
/* Trois règles d'angle pour le tracé. Le contrat est le même pour les trois :
   des segments bout à bout, aucun de longueur nulle, et l'arrivée où on l'a
   demandée. La posture bascule le départ du coude dans les deux règles qui en
   posent deux. */
T("angle des pistes : 45°, 90° et libre",()=>{
  const attendu={
    "45":{droit:[[0,0,6,0],[6,0,10,4]], autre:[[0,0,4,4],[4,4,10,4]]},
    "90":{droit:[[0,0,10,0],[10,0,10,4]],autre:[[0,0,0,4],[0,4,10,4]]},
    "free":{droit:[[0,0,10,4]],          autre:[[0,0,10,4]]}
  };
  for(const m in attendu)
    for(const pose of ["droit","autre"]){
      const got=routeCorner({x:0,y:0},{x:10,y:4},pose==="autre",m)
                  .map(s=>[s.x1,s.y1,s.x2,s.y2].join());
      const want=attendu[m][pose].map(v=>v.join());
      if(got.join(" ")!==want.join(" "))
        throw new Error(m+" / "+pose+" : "+got.join(" ")+" au lieu de "+want.join(" "));
    }
  // trajets dégénérés : un seul segment, quelle que soit la règle
  for(const m in CORNER_MODES){
    if(routeCorner({x:0,y:0},{x:10,y:0},false,m).length!==1)
      throw new Error(m+" : un trajet droit ne fait qu'un segment");
    if(routeCorner({x:3,y:3},{x:3,y:3},false,m).length!==0)
      throw new Error(m+" : sur place, rien à poser");
  }
  if(routeCorner({x:0,y:0},{x:10,y:10},false,"90").length!==2)
    throw new Error("à 90°, un trajet en diagonale reste un coude");
});
T("la règle d'angle s'applique au tracé et se défait",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();
  S.avoid=false;setMode("track");S.active=0;
  setCornerMode("90");
  if(cornerMode()!=="90")throw new Error("la règle n'a pas pris");
  startRoute(0,0,true);
  fire("pointermove",sc(10,4));            // la bascule repart du curseur
  const p=S.route.preview;
  if(p.length!==2||Math.abs(p[0].y2)>1e-9||Math.abs(p[1].x2-p[1].x1)>1e-9)
    throw new Error("coude à 90° attendu : "+JSON.stringify(p));
  key("/");
  if(Math.abs(S.route.preview[0].x2)>1e-9)
    throw new Error("la posture devait basculer sur l'autre axe : "+
                    JSON.stringify(S.route.preview));
  commitRoute();
  setCornerMode("free");
  startRoute(0,0,true);updateRoute(10,4);
  if(S.route.preview.length!==1)throw new Error("en libre, un seul segment");
  cancelRoute();setMode("select");
  undo();                                  // la règle est dans le document
  if(cornerMode()!=="90")throw new Error("l'annulation devait rendre 90° : "+cornerMode());
  setCornerMode("45");
  if(setCornerMode("zigzag")||cornerMode()!=="45")
    throw new Error("une règle inconnue ne doit rien changer");
});
/* La règle « 45 » dit le L chanfreiné. `routeCorner` ne voit pourtant que la
   jambe du clic en cours : un clic franchement horizontal suivi d'un clic
   franchement vertical ne posait qu'un segment chacun, et les deux mis bout à
   bout faisaient l'angle droit franc que la touche D sert à rattraper. */
T("le routeur en règle 45° ne laisse pas d'angle droit",()=>{
  const coudes=()=>{
    const vus=new Set(), out=[];
    for(const t of S.tracks)for(const en of [1,2]){
      const x=en===1?t.x1:t.x2, y=en===1?t.y1:t.y2, k=x+","+y;
      if(vus.has(k))continue;
      const j=jointAt(x,y,t.l);
      if(j.ends.length!==2||j.ends[0].t===j.ends[1].t)continue;
      vus.add(k);
      const a=endDir(j.ends[0].t,j.ends[0].e), b=endDir(j.ends[1].t,j.ends[1].e);
      const c=(a.x*b.x+a.y*b.y)/(Math.hypot(a.x,a.y)*Math.hypot(b.x,b.y));
      out.push({at:k,deg:Math.acos(Math.max(-1,Math.min(1,c)))*180/Math.PI});
    }
    return out;
  };
  const trace=pts=>{
    S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();clearSel();
    S.avoid=false;setMode("track");S.active=0;
    startRoute(pts[0].x,pts[0].y,true);
    for(const p of pts.slice(1)){updateRoute(p.x,p.y);stepRoute();}
    if(S.route)commitRoute();
    setMode("select");
  };
  setCornerMode("45");
  for(const [nom,pts] of [
        ["horizontal puis vertical",[{x:0,y:0},{x:10,y:0},{x:10,y:-8}]],
        ["vertical puis horizontal",[{x:0,y:0},{x:0,y:10},{x:9,y:10}]],
        ["deux coudes francs",     [{x:0,y:0},{x:12,y:0},{x:12,y:12},{x:24,y:12}]]]){
    trace(pts);
    const droits=coudes().filter(o=>Math.abs(o.deg-90)<0.5);
    if(droits.length)
      throw new Error(nom+" : "+droits.length+" angle(s) droit(s) posé(s) en règle 45° — "+
                      JSON.stringify(S.tracks.map(t=>[t.x1,t.y1,t.x2,t.y2])));
    for(const t of S.tracks)
      if(!angleOk(t.x2-t.x1,t.y2-t.y1))
        throw new Error(nom+" : angle bâtard posé "+JSON.stringify([t.x1,t.y1,t.x2,t.y2]));
    if(S.sel.tracks.size)throw new Error(nom+" : un dépôt ne doit rien sélectionner");
  }
  // en règle 90°, l'angle droit est ce qu'on demande : on n'y touche pas
  setCornerMode("90");
  trace([{x:0,y:0},{x:10,y:0},{x:10,y:-8}]);
  if(!coudes().some(o=>Math.abs(o.deg-90)<0.5))
    throw new Error("la règle 90° doit garder son angle droit : "+
                    JSON.stringify(S.tracks.map(t=>[t.x1,t.y1,t.x2,t.y2])));
  setCornerMode("45");
  S.avoid=true;
});
/* La règle « arrondi » : le tracé du 45°, puis au dépôt un arc tangent à
   chaque coude — l'angle droit de deux clics comme le coude à 45° du routeur.
   Les bouts de l'arc sont ceux des jambes reculées : rien ne se décroche. */
T("règle arrondi : un arc tangent à chaque coude, raccordé aux deux droites",()=>{
  const trace=pts=>{
    S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();clearSel();
    S.avoid=false;setMode("track");S.active=0;
    startRoute(pts[0].x,pts[0].y,true);
    for(const p of pts.slice(1)){updateRoute(p.x,p.y);stepRoute();}
    if(S.route)commitRoute();
    setMode("select");
  };
  const verifie=(nom,coudes)=>{
    const arcs=S.tracks.filter(isArc);
    if(arcs.length!==coudes.length)throw new Error(nom+" : "+coudes.length+" arc(s) attendu(s), "+arcs.length+" — "+
      JSON.stringify(S.tracks.map(t=>[t.x1,t.y1,t.x2,t.y2,t.ca])));
    arcs.forEach((a,i)=>{
      const A=arcOf(a);
      if(Math.abs(Math.abs(a.ca)-coudes[i]*Math.PI/180)>1e-3)throw new Error(nom+" : arc de "+a.ca+" rad pour un coude de "+coudes[i]+"°");
      if(A.r<a.w-1e-6)throw new Error(nom+" : rayon "+A.r+" sous la largeur");
      for(const [x,y] of [[a.x1,a.y1],[a.x2,a.y2]]){
        const j=jointAt(x,y,a.l), o=j.ends.find(e=>e.t!==a);
        if(j.ends.length!==2||!o||isArc(o.t))throw new Error(nom+" : bout d'arc non raccordé à une droite ("+x+", "+y+")");
        const d=endDir(o.t,o.e);
        // tangente : la jambe est perpendiculaire au rayon qui tombe sur le bout
        if(Math.abs((d.x*(x-A.cx)+d.y*(y-A.cy))/Math.hypot(d.x,d.y)/A.r)>2e-3)
          throw new Error(nom+" : l'arc n'est pas tangent à sa jambe en ("+x+", "+y+")");
      }
    });
    if(S.tracks.length!==2*coudes.length+1)throw new Error(nom+" : droites et arcs en alternance attendus, "+S.tracks.length+" pistes");
    for(const t of S.tracks)t.net="T";        // tracé dans le vide, sans net : le DRC les verrait tous étrangers
    touch();
    const fautes=runDrc().filter(e=>!e.info&&!HORS_SUJET_BORD(e));
    if(fautes.length)throw new Error(nom+" : "+fautes.map(e=>e.msg).join(" ; "));
    if(S.sel.tracks.size)throw new Error(nom+" : un dépôt ne doit rien sélectionner");
  };
  setCornerMode("arc");
  if(cornerMode()!=="arc")throw new Error("la règle arrondi n'a pas pris");
  trace([{x:0,y:0},{x:10,y:0},{x:10,y:-8}]);
  verifie("angle droit",[90]);
  const a=S.tracks.find(isArc);
  if(Math.abs(arcOf(a).r-MITRE_AUTO*a.w)>2e-3)throw new Error("rayon borné à "+MITRE_AUTO+" largeurs : "+arcOf(a).r);
  if(a.ca>=0)throw new Error("le coude tourne à gauche à l'écran : angle négatif attendu, "+a.ca);
  trace([{x:0,y:0},{x:10,y:4}]);
  verifie("coude du routeur à 45°",[45]);
  trace([{x:0,y:0},{x:12,y:0},{x:12,y:12},{x:24,y:12}]);
  verifie("deux angles droits",[90,90]);
  setCornerMode("45");
  S.avoid=true;
  /* du cuivre pris dans le coude : le rayon recule, ou le coude reste franc */
  const coude=obst=>{
    S.fps=[];S.vias=[];S.zones=[];
    S.tracks=[{l:0,net:"T",w:0.3,x1:0,y1:0,x2:20,y2:0},{l:0,net:"T",w:0.3,x1:20,y1:0,x2:20,y2:30},obst];
    touch();clearSel();
    return mitreAt(0,20,0,false,MITRE_AUTO,true);
  };
  if(!coude({l:0,net:"X",w:0.3,x1:19.4,y1:0.6,x2:19.4,y2:0.61}))throw new Error("le coude devait s'arrondir, plus serré");
  const r=arcOf(S.tracks.find(isArc)).r;
  if(r>=MITRE_AUTO*0.3-1e-6)throw new Error("rayon réduit attendu : "+r);
  const fautes=runDrc().filter(e=>!e.info&&!HORS_SUJET_BORD(e));
  if(fautes.length)throw new Error("l'arc a créé : "+fautes.map(e=>e.msg).join(" ; "));
  if(coude({l:0,net:"X",w:0.3,x1:19.6,y1:0.4,x2:19.6,y2:0.41})||S.tracks.some(isArc)||S.tracks.length!==3)
    throw new Error("sans place, le coude reste tel quel");
});
/* Un coude presque droit (0,1° ici) : le pas de recul de l'arc, arrondi au
   micron, valait 0, et la boucle de recul ne finissait plus — le dépôt
   figeait la page. */
T("règle arrondi : un coude presque droit ne fige pas le dépôt",()=>{
  S.fps=[];S.vias=[];S.zones=[];
  S.tracks=[{l:0,net:"GND",w:0.3,x1:5,y1:10,x2:10.2,y2:10.01}];
  touch();clearSel();setCornerMode("arc");S.avoid=false;setMode("track");S.active=0;
  try{
    startRoute(10.2,10.01,true);
    routeToPoint({x:10.4,y:10.01});stepRoute();routeToPoint({x:10.4,y:15});stepRoute();
    if(S.route)commitRoute();
  }finally{setMode("select");setCornerMode("45");S.avoid=true;}
  if(S.route||S.tracks.length!==3||S.tracks.some(isArc))throw new Error("trois droites attendues : "+JSON.stringify(S.tracks));
});
T("import : la règle d'angle est une liste fermée",()=>{
  const d=normDoc({rule:{corner:"90"}});
  if(d.rule.corner!=="90")throw new Error("une règle valide doit passer");
  for(const v of ["<script>",42,null,"120",""])
    if(normDoc({rule:{corner:v}}).rule.corner!=="45")
      throw new Error("valeur refusée attendue à 45° : "+JSON.stringify(v));
  if(normDoc({}).rule.corner!=="45")
    throw new Error("un fichier antérieur au réglage se lit à 45°");
});
T("pas de grille : valeurs rondes et pas impériaux",()=>{
  for(const g of [0.1,0.5,1,1.27,2.54])
    if(!GRID_STEPS.includes(g))throw new Error("pas manquant : "+g);
  setGridStep(1);
  if(S.grid!==1)throw new Error("réglage non appliqué");
  S.scale=20;
  if(gridLabel()!=="1 carré = 1 mm")throw new Error(gridLabel());
  setGridStep(0.5);
  S.scale=5;                       // trop serré : on n'en trace qu'une sur deux
  if(gridShownStep()<=S.grid)throw new Error("la case affichée devait être élargie");
  setGridStep(0.5);S.scale=20;
});

if(require.main===module)require("./commun.js").fin();
