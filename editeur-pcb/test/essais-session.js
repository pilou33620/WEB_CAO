/* =============================================================================
   editeur-pcb/test/essais-session.js
   Banc d'essai de l'éditeur PCB — session d'onglet et cross-probing
   (commun/session.js, BroadcastChannel).
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-session.js
   (ou node editeur-pcb/test/harness.js session).
   ============================================================================= */
"use strict";
const {dom,firstDiff,NET,T,chemin,carteVide,pied}=require("./commun.js");

/* ==========================================================================
   Session d'onglet (commun/session.js)
   Aller vérifier une valeur sur le schéma, puis revenir : le routage en cours
   doit être là, intact, tant que l'onglet n'a pas été fermé.
   ========================================================================== */
T("session : la carte mise de côté revient à l'identique",()=>{
  dom.session.clear();
  carteVide();
  importNetlist(NET,false);
  const u1=S.fps.find(f=>f.ref==="U1");
  u1.x=20;u1.y=15;touch();
  S.dirty=true;
  const avant=JSON.parse(JSON.stringify(docObj()));
  if(!sessEnregistrer())throw new Error("la carte n'a pas été mise de côté");
  /* la page est rechargée : l'éditeur repart d'une carte vierge */
  carteVide();S.dirty=false;
  if(!sessionPcb())throw new Error("reprise refusée");
  const d=firstDiff(avant,JSON.parse(JSON.stringify(docObj())),"doc");
  if(d)throw new Error("la carte a changé en chemin : "+d);
  if(!S.dirty)throw new Error("l'état « modifié » doit revenir aussi, sinon "+
    "l'onglet se fermerait sans un mot sur un travail jamais enregistré");
});
T("session : projet ouvert, une carte sans travail non enregistré laisse la place au fichier",()=>{
  dom.session.clear();
  projOuvrir("carte PIR");
  try{
    carteVide();S.dirty=false;
    if(!sessEnregistrer())throw new Error("rien de mis de côté");
    if(sessionPcb())throw new Error("une carte vide et propre ne doit pas masquer le fichier du projet");
    importNetlist(NET,false);S.dirty=true;
    sessEnregistrer();
    carteVide();S.dirty=false;
    if(!sessionPcb()||!S.fps.length)throw new Error("le travail non enregistré doit revenir");
    // la carte d'un autre projet ne revient pas
    sessEnregistrer();
    projOuvrir("carte PIR v2");
    carteVide();
    if(sessionPcb())throw new Error("carte d'un autre projet reprise");
  }finally{projFermer();dom.session.clear();carteVide();S.dirty=false;}
});
/* Une carte déposée par un autre outil — la visionneuse IPC-2581 la traduit et
   l'écrit dans la session de l'onglet — arrive sans cadrage : l'éditeur doit
   la montrer en entier, pas le coin de l'ancienne vue. */
T("session : une carte reçue sans cadrage est montrée en entier",()=>{
  dom.session.clear();
  carteVide();
  const d=JSON.parse(serialize());
  d.board={x:0,y:0,w:400,h:300,pts:null};
  d.fps=[{id:1,ref:"J9",x:390,y:290,pins:1,pads:[{n:1,x:0,y:0,w:1,h:1}]}];
  sessEcrire("pcb",{doc:d,sale:true,fichier:"carte"});
  S.scale=50;S.ox=0;S.oy=0;
  if(!sessionPcb())throw new Error("reprise refusée");
  if(!(S.scale<50))throw new Error("la vue n'a pas été recadrée : échelle "+S.scale);
  if(!S.dirty||S.fps[0].ref!=="J9")throw new Error("carte reçue, à enregistrer");
  dom.session.clear();carteVide();
});
/* ==========================================================================
   Cross-probing schéma ↔ PCB (commun/session.js + pcbSonde/pcbSonderCible)
   « ce U1 » sélectionné ici doit amener sur ce même U1 là-bas — et rien de
   sélectionné ne doit rien changer à la navigation d'avant.
   ========================================================================== */
T("cross-probing : pcbSonde répond pour une empreinte, un net, ou rien",()=>{
  dom.session.clear();
  carteVide();importNetlist(NET,false);
  const u1=S.fps.find(f=>f.ref==="U1");
  clearSel();S.sel.fps.add(u1.id);
  const s=pcbSonde("schema");
  if(!s||s.quoi!=="ref"||s.valeur!=="U1")
    throw new Error("une empreinte seule sélectionnée doit sonder sa référence : "+JSON.stringify(s));
  if(pcbSonde("composants")!==null)
    throw new Error("pcbSonde ne répond que pour \"schema\"");
  clearSel();S.hlNet="GND";
  const sn=pcbSonde("schema");
  if(!sn||sn.quoi!=="net"||sn.valeur!=="GND")
    throw new Error("un net mis en évidence doit se sonder par son nom : "+JSON.stringify(sn));
  clearSel();S.hlNet=null;
  if(pcbSonde("schema")!==null)
    throw new Error("rien de sélectionné ne doit rien sonder");
});
T("cross-probing : sessAller écrit la cible, l'arrivée la consomme une seule fois",()=>{
  dom.session.clear();
  carteVide();importNetlist(NET,false);
  sessBrancher("pcb",()=>({doc:docObj(),sale:S.dirty}),pcbSonde);
  const u1=S.fps.find(f=>f.ref==="U1");
  clearSel();S.sel.fps.add(u1.id);
  sessAller("schema");              // écrit la cible {outil:"schema", quoi:"ref", valeur:"U1"}
  const c=sessCiblePrendre("schema");
  if(!c||c.quoi!=="ref"||c.valeur!=="U1")
    throw new Error("la cible écrite pour le schéma ne revient pas telle quelle : "+JSON.stringify(c));
  if(sessCiblePrendre("schema")!==null)
    throw new Error("une cible consommée ne doit pas resservir");
  dom.session.clear();
});
T("cross-probing : arrivée sans sélection ne pose aucune cible",()=>{
  dom.session.clear();
  carteVide();importNetlist(NET,false);
  sessBrancher("pcb",()=>({doc:docObj(),sale:S.dirty}),pcbSonde);
  clearSel();
  sessAller("schema");
  if(sessCiblePrendre("schema")!==null)
    throw new Error("sans sélection, la navigation ne doit pas déposer de cible");
  dom.session.clear();
});
T("cross-probing : pcbSonderCible sélectionne et cadre l'empreinte visée",()=>{
  dom.session.clear();
  carteVide();importNetlist(NET,false);
  clearSel();S.scale=1;S.ox=0;S.oy=0;
  sessCibleEcrire("pcb","ref","D1");
  pcbSonderCible();
  const d1=S.fps.find(f=>f.ref==="D1");
  if(!S.sel.fps.has(d1.id))throw new Error("D1 devait être sélectionné après le saut");
  if(sessCiblePrendre("pcb")!==null)
    throw new Error("pcbSonderCible doit consommer la cible");
  dom.session.clear();
});
/* ==========================================================================
   Cross-probing entre deux onglets (BroadcastChannel)
   Deux onglets côte à côte ne partagent pas sessionStorage : c'est ce canal-ci
   qui porte « montre-moi ça » de l'un à l'autre, sur demande.
   ========================================================================== */
function voisinOnglet(){
  /* un onglet d'à côté : il écoute le même canal sans être le nôtre */
  const bc=new BroadcastChannel(SESS_CANAL);
  bc.recu=[];
  bc.onmessage=ev=>{bc.recu.push(ev.data);};
  return bc;
}
T("2 onglets : le canal est disponible et la demande part avec le bon repère",()=>{
  const voisin=voisinOnglet();
  carteVide();importNetlist(NET,false);
  const u1=S.fps.find(f=>f.ref==="U1");
  clearSel();S.sel.fps.add(u1.id);
  if(!sessCanalDispo())throw new Error("le canal devait être disponible");
  pcbMontrerAilleurs();
  const m=voisin.recu.find(x=>x.type==="montre");
  if(!m)throw new Error("aucune demande n'est partie vers l'onglet voisin");
  if(m.outil!=="schema"||m.quoi!=="ref"||m.valeur!=="U1")
    throw new Error("demande inattendue : "+JSON.stringify(m));
  voisin.close();
});
T("2 onglets : sans sélection, rien ne part et on le dit",()=>{
  const voisin=voisinOnglet();
  carteVide();importNetlist(NET,false);
  clearSel();S.hlNet=null;
  pcbMontrerAilleurs();
  if(voisin.recu.length)
    throw new Error("rien ne devait partir : "+JSON.stringify(voisin.recu));
  voisin.close();
});
T("2 onglets : l'accusé de réception distingue « vu » de « absent »",()=>{
  const voisin=voisinOnglet();
  carteVide();importNetlist(NET,false);
  const u1=S.fps.find(f=>f.ref==="U1");
  clearSel();S.sel.fps.add(u1.id);
  /* l'onglet voisin répond qu'il l'a trouvé */
  voisin.onmessage=ev=>{
    if(ev.data.type==="montre")
      voisin.postMessage({v:1,type:"vu",outil:"schema",ok:true});
  };
  pcbMontrerAilleurs();
  if(!/montré sur le schéma/.test(pied()))
    throw new Error("« vu » devait être annoncé : "+pied());
  /* et maintenant qu'il ne l'a pas */
  voisin.onmessage=ev=>{
    if(ev.data.type==="montre")
      voisin.postMessage({v:1,type:"vu",outil:"schema",ok:false});
  };
  pcbMontrerAilleurs();
  if(!/n'est pas sur le schéma/.test(pied()))
    throw new Error("« absent » devait être annoncé : "+pied());
  voisin.close();
});
T("2 onglets : une demande venue d'à côté sélectionne et répond « vu »",()=>{
  const voisin=voisinOnglet();
  carteVide();importNetlist(NET,false);
  clearSel();
  voisin.postMessage({v:1,type:"montre",outil:"pcb",quoi:"ref",valeur:"D1"});
  const d1=S.fps.find(f=>f.ref==="D1");
  if(!S.sel.fps.has(d1.id))throw new Error("D1 devait être sélectionné");
  const vu=voisin.recu.find(x=>x.type==="vu");
  if(!vu||vu.ok!==true)throw new Error("l'accusé « vu » devait revenir : "+JSON.stringify(vu));
  /* un repère absent : on répond, mais en disant que non */
  voisin.recu.length=0;clearSel();
  voisin.postMessage({v:1,type:"montre",outil:"pcb",quoi:"ref",valeur:"ZZ99"});
  const non=voisin.recu.find(x=>x.type==="vu");
  if(!non||non.ok!==false)throw new Error("l'accusé devait dire « pas trouvé »");
  if(S.sel.fps.size)throw new Error("rien ne devait être sélectionné");
  voisin.close();
});
T("2 onglets : une demande adressée à un autre outil est ignorée",()=>{
  const voisin=voisinOnglet();
  carteVide();importNetlist(NET,false);
  clearSel();
  voisin.postMessage({v:1,type:"montre",outil:"schema",quoi:"ref",valeur:"D1"});
  if(S.sel.fps.size)throw new Error("le PCB ne doit pas répondre à une demande pour le schéma");
  if(voisin.recu.some(x=>x.type==="vu"))throw new Error("aucun accusé ne devait partir");
  voisin.close();
});
T("cross-probing : le saut attend la fin du chargement, sinon fit() l'efface",()=>{
  /* Régression : commun/workspace.js est chargé APRÈS js/18-reperage.js et se
     termine par resize() puis fit(). Consommée au fil du script, la cible
     était bien trouvée et sélectionnée, puis fit() recadrait sur la carte
     entière — la sélection devenait un point invisible et le saut paraissait
     n'avoir rien fait. sessCibleAuChargement() diffère jusqu'à « load », qui
     passe forcément après le dernier script de la page. */
  let appels=0;
  const marque=()=>{appels++;};
  sessCibleAuChargement(marque);
  if(appels)throw new Error("le document n'est pas « complete » : il fallait attendre");
  dom.fireWin("load",{});
  if(appels!==1)throw new Error("« load » devait déclencher le saut, "+appels+" appel(s)");
  /* une page déjà chargée n'a rien à attendre : on ne diffère pas pour rien */
  const sauve=document.readyState;
  document.readyState="complete";
  let direct=0;
  sessCibleAuChargement(()=>{direct++;});
  document.readyState=sauve;
  if(direct!==1)throw new Error("document complete : le saut devait partir tout de suite");
});
T("cross-probing : une cible introuvable ne casse rien et ne sélectionne rien",()=>{
  dom.session.clear();
  carteVide();importNetlist(NET,false);
  clearSel();
  sessCibleEcrire("pcb","ref","N_EXISTE_PAS");
  pcbSonderCible();                 // ne doit pas lever
  if(S.sel.fps.size)throw new Error("rien ne devait être sélectionné");
  dom.session.clear();
});
T("session : un état illisible, périmé ou hostile est écarté",()=>{
  dom.session.setItem(SESS_CLE+"pcb","pas du json");
  if(sessLire("pcb"))throw new Error("du texte quelconque ne doit rien donner");
  dom.session.setItem(SESS_CLE+"pcb",JSON.stringify({v:99,t:1,etat:{doc:{}}}));
  if(sessLire("pcb"))throw new Error("une autre version du format doit être ignorée");
  dom.session.setItem(SESS_CLE+"pcb",JSON.stringify({v:1,t:1,etat:"bonjour"}));
  if(sessLire("pcb"))throw new Error("un état qui n'est pas un objet doit être ignoré");
  /* un état retouché à la main : normDoc() le passe au tamis, comme à l'import */
  carteVide();
  dom.session.setItem(SESS_CLE+"pcb",JSON.stringify({v:1,t:1,etat:{
    doc:{format:"pcbedit-1",fps:"beaucoup",tracks:[{x1:"ici"}],cu:99},sale:true}}));
  sessionPcb();
  if(S.fps.length)throw new Error("aucune empreinte ne devait sortir de ce document");
  dom.session.clear();
});
T("session : un état qui déborde ne laisse pas de carte périmée derrière lui",()=>{
  dom.session.clear();
  const gros={pave:"x".repeat(SESS_MAX)};
  if(sessTient(gros))throw new Error("cet état devait être jugé trop gros");
  if(sessEcrire("pcb",gros))throw new Error("il ne devait pas être écrit");
  if(sessLire("pcb"))throw new Error("rien ne doit rester en session");
  /* une copie plus ancienne, plus petite, ne survit pas à l'état trop gros */
  if(!sessEcrire("pcb",{doc:{ancien:true}}))throw new Error("petit état non écrit");
  sessEcrire("pcb",gros);
  if(sessLire("pcb"))throw new Error("l'ancienne copie aurait remplacé le travail récent");
  /* quota atteint pendant l'écriture : l'état précédent, devenu faux, s'en va */
  dom.session.setItem(SESS_CLE+"pcb",JSON.stringify({v:1,t:1,etat:{doc:{}}}));
  const vrai=dom.session.setItem;
  dom.session.setItem=()=>{throw new Error("quota");};
  const ecrit=sessEcrire("pcb",{doc:{}});
  dom.session.setItem=vrai;
  if(ecrit)throw new Error("l'écriture aurait dû échouer");
  if(sessLire("pcb"))throw new Error("l'état périmé devait être retiré");
});
T("session : changer d'outil met de côté et fait taire la garde de sortie",()=>{
  dom.session.clear();
  SESS_QUITTE=false;
  carteVide();importNetlist(NET,false);S.dirty=true;
  sessAller("schema");
  if(location.href!=="../editeur-schematique/editeur-schematique.html")
    throw new Error("adresse inattendue : "+location.href);
  if(!sessLire("pcb"))throw new Error("la carte devait partir en session");
  if(!sessQuitte())throw new Error("la garde de sortie devait se taire");
  let barre=false;
  const ev=()=>({preventDefault(){barre=true;},returnValue:""});
  dom.fireWin("beforeunload",ev());
  if(barre)throw new Error("changer d'outil ne doit rien demander");
  /* une vraie fermeture d'onglet, elle, reste protégée */
  SESS_QUITTE=false;
  dom.fireWin("beforeunload",ev());
  if(!barre)throw new Error("fermer sur une carte non enregistrée doit avertir");
  dom.session.clear();
});
T("session : chemins relatifs, et pas de barre dans la version un seul fichier",()=>{
  if(sessUrl("pcb")!=="../editeur-pcb/editeur-pcb.html")
    throw new Error("chemin du PCB : "+sessUrl("pcb"));
  if(sessUrl("schema")!=="../editeur-schematique/editeur-schematique.html")
    throw new Error("chemin du schéma : "+sessUrl("schema"));
  if(sessUrl("accueil")!=="../index.html")throw new Error("chemin de l'accueil");
  if(sessUrl("inconnu")!==null)throw new Error("une cible inconnue ne mène nulle part");
  const b1=document.createElement("button"), b2=document.createElement("button");
  b1.setAttribute("data-cao-nav","composants");
  b2.setAttribute("data-cao-nav","ailleurs");
  document.body.appendChild(b1);document.body.appendChild(b2);
  if(sessBarre()!==1)throw new Error("un seul bouton était câblable");
  if(typeof b1.onclick!=="function")throw new Error("bouton non câblé");
  if(!b2.hidden)throw new Error("une cible inconnue doit disparaître");
  const chemin=dom.location.pathname;
  dom.location.pathname="/editeur-pcb/dist/editeur-pcb.html";
  if(!sessAutonome())throw new Error("la version un seul fichier doit se reconnaître");
  if(sessBarre()!==0)throw new Error("elle ne doit câbler aucun bouton");
  if(!b1.hidden)throw new Error("les boutons doivent s'effacer");
  dom.location.pathname=chemin;
  b1.remove();b2.remove();
});

if(require.main===module)require("./commun.js").fin();
