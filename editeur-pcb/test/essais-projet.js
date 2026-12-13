/* =============================================================================
   editeur-pcb/test/essais-projet.js
   Banc d'essai de l'éditeur PCB — cartes d'exemple, repérage, nom et dossier
   de projet, groupes du panneau Propriétés, perçage.
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-projet.js
   (ou node editeur-pcb/test/harness.js projet).
   ============================================================================= */
"use strict";
const {firstDiff,NET,T,TA,XSS,assertPropre,assertPresent,carteVide,carte4c,mpRaz}=require("./commun.js");

/* ==========================================================================
   Cartes d'exemple (17-exemples.js)
   Une carte d'exemple est là pour montrer du travail fini. Si elle laissait un
   net ouvert, ou si le contrôle avait quelque chose à lui reprocher, elle
   apprendrait exactement le contraire de ce qu'elle prétend montrer — et
   personne ne s'en apercevrait, puisqu'on l'ouvre justement pour ne pas avoir
   à vérifier soi-même. D'où ces essais : les exemples se chargent comme le
   fait le bouton « Exemples… », et subissent tout ce qu'un utilisateur leur
   ferait subir.
   ========================================================================== */
EXEMPLES.forEach(ex=>{
  T("exemple « "+ex.titre+" » : entièrement routé, et sans remarque au contrôle",()=>{
    loadDoc(ex.build());
    if(S.fps.length<5)throw new Error("carte trop maigre : "+S.fps.length+" empreinte(s)");
    if(!S.tracks.length)throw new Error("aucune piste");
    let miss=0;
    for(const n of conn(true).nets.values())miss+=n.miss;
    if(miss)throw new Error(miss+" liaison(s) non routée(s)");
    /* l'entrée à 45° dans une pastille (acutePadDrc) est le geste du routeur :
       remarque voulue, admise ici — tout le reste doit rester propre */
    const e=runDrc().filter(x=>!/^Angle aigu de \d+° entre la piste et la pastille/.test(x.msg));
    if(e.length)throw new Error(e.length+" remarque(s), la première : "+e[0].msg);
  });
  T("exemple « "+ex.titre+" » : l'aller-retour du document ne le change pas",()=>{
    /* Un exemple s'enregistre et s'annule comme une carte à soi : il passe donc
       par normDoc(), qui doit le rendre tel quel. */
    loadDoc(ex.build());
    const a=JSON.parse(serialize());
    loadDoc(a);
    const d=firstDiff(a,docObj(),"doc");
    if(d)throw new Error("le document a changé en chemin : "+d);
  });
});
T("exemple 4 couches : deux plans internes, une paire couplée, un dos qui sert",()=>{
  loadDoc(exemple2());
  if(S.cu!==4)throw new Error("4 couches attendues, "+S.cu);
  if(layerRole(1)!=="gnd")throw new Error("L2 devrait être un plan de masse");
  if(layerRole(2)!=="pwr")throw new Error("L3 devrait être un plan d'alimentation");
  for(const t of S.tracks)
    if(t.l===1||t.l===2)throw new Error("une piste traverse un plan interne");
  if(!S.tracks.some(t=>t.l===S.cu-1))throw new Error("le dos ne porte aucune piste");
  const q=S.dpPairs[0];
  if(!q)throw new Error("aucune paire différentielle déclarée");
  for(const t of S.tracks)
    if((t.net===q.p||t.net===q.n)&&t.l!==0)
      throw new Error("la paire change de couche : elle perdrait son plan de référence");
  const cp=dpCoupling(q);
  if(Math.abs(cp.len-cp.lenN)>0.05)
    throw new Error("les deux pistes de la paire n'ont pas la même longueur : "+
                    fmt(Math.abs(cp.len-cp.lenN),3)+" mm d'écart");
  const r=dpRuleFor(q);
  if(cp.uncoupled>r.maxUncoupled)
    throw new Error(fmt(cp.uncoupled,2)+" mm découplés pour "+r.maxUncoupled+" admis");
  if(cp.coupled<cp.len*0.9)
    throw new Error("paire couplée sur "+fmt(cp.coupled,1)+" mm seulement, pour "+
                    fmt(cp.len,1)+" mm de piste");
});
T("plan pleine carte : ses sommets sont SUR le contour, pas dehors",()=>{
  /* Le rôle de couche dessine sa zone aux dimensions exactes de la carte : ses
     quatre sommets tombent sur le trait du contour. `inPoly` ne tranche pas sur
     sa propre frontière — un coin y passait, le suivant non — et toute carte à
     plan se voyait donc reprocher un débordement qu'elle n'avait pas. */
  loadDoc(exemple1());
  if(runDrc().some(x=>/débordant/.test(x.msg)))
    throw new Error("le plan pleine carte est compté hors du contour");
  /* Une zone réellement dehors, elle, doit toujours être signalée. */
  push();
  S.zones.push({id:S.nextId++,l:0,net:"GND",
                pts:[{x:-8,y:-8},{x:-2,y:-8},{x:-2,y:-2},{x:-8,y:-2}]});
  touch();
  if(!runDrc().some(x=>/débordant/.test(x.msg)))
    throw new Error("une zone posée hors de la carte passe inaperçue");
  undo();
});


/* ==========================================================================
   Repérage : chercher un repère, mesurer une distance
   --------------------------------------------------------------------------
   Le comportement est dans commun/reperage.js, ce que la carte en fait est
   dans 18-reperage.js. Les deux se vérifient ici par le geste, pas par l'état
   interne : on clique, et on lit ce que la cote annonce.
   ========================================================================== */
T("mesure : deux points, la cote, les deltas et l'angle",()=>{
  loadDoc(exemple1());
  S.scale=20;                       // portée de l'aimant : px(9) = 0,45 mm
  setMode("mesure");
  /* Hors de la carte : rien à quoi s'accrocher, la grille décide seule. */
  rpMesClic(-10,-10);
  rpMesClic(-7,-6);
  const c=rpMesCotes();
  if(!c)throw new Error("aucune cote après deux clics");
  if(Math.abs(c.dx-3)>1e-6||Math.abs(c.dy-4)>1e-6)
    throw new Error("deltas faux : dX "+c.dx+" dY "+c.dy);
  if(Math.abs(c.d-5)>1e-6)throw new Error("3-4-5 attendu, "+c.d+" mm");
  /* L'angle est celui qu'on lit à l'écran : Y descend, il est donc négatif. */
  if(Math.abs(c.ang+53.13)>0.02)throw new Error("angle : "+c.ang+" degrés");
  setMode("select");
});
T("mesure : le point s'accroche au centre de la pastille, pas au pixel visé",()=>{
  loadDoc(exemple1());
  S.scale=20;setActive(0);
  setMode("mesure");
  const r1=S.fps.find(f=>f.ref==="R1");
  const q=padsWorld(r1)[0];
  rpMesClic(q.x+0.08,q.y-0.06);     // visé à côté, dans la portée de l'aimant
  const a=RP.mes.a;
  if(a.quoi!=="pastille")throw new Error("accroché sur "+a.quoi);
  if(Math.abs(a.x-q.x)>1e-9||Math.abs(a.y-q.y)>1e-9)
    throw new Error("le point n'est pas au centre de la pastille");
  setMode("select");
});
T("mesure : hors de portée d'un aimant, c'est la grille — jamais le point brut",()=>{
  loadDoc(exemple1());
  S.scale=20;setGridStep(0.5);
  setMode("mesure");
  rpMesClic(-10.31,-10.19);
  const a=RP.mes.a;
  if(a.quoi!=="grille")throw new Error("accroché sur "+a.quoi);
  if(a.x!==snapX(-10.31)||a.y!==snapY(-10.19))
    throw new Error("relevé au pixel visé : "+a.x+" ; "+a.y);
  setMode("select");
});
T("mesure : la cote se fige, et un clic de plus repart d'ailleurs",()=>{
  loadDoc(exemple1());
  S.scale=20;
  setMode("mesure");
  rpMesClic(-10,-10);
  rpMesClic(-7,-6);
  /* Figée : la souris qui passe ne doit plus la bouger — c'est ce qui permet
     de relire une cote posée. */
  const avant=rpMesCotes().d;
  rpMesBouge(-30,-30);
  if(Math.abs(rpMesCotes().d-avant)>1e-9)
    throw new Error("la cote figée a suivi la souris");
  rpMesClic(0,0);                   // troisième clic : nouvelle mesure
  if(RP.mes.b)throw new Error("le troisième clic n'a pas rouvert une mesure");
  if(RP.mes.a.x!==0||RP.mes.a.y!==0)
    throw new Error("le nouveau départ n'est pas là où l'on a cliqué");
  setMode("select");
});
T("mesure : quitter le mode efface la cote, Échap aussi",()=>{
  loadDoc(exemple1());
  S.scale=20;
  setMode("mesure");
  rpMesClic(-10,-10);rpMesClic(-7,-6);
  if(!rpMesEnCours())throw new Error("rien de mesuré");
  rpMesRaz();
  if(rpMesEnCours()||rpMesPaire())throw new Error("Échap laisse la cote en place");
  rpMesClic(-10,-10);rpMesClic(-7,-6);
  setMode("select");
  if(rpMesEnCours())
    throw new Error("la cote survit au retour à la sélection");
});
T("mesure : la lecture donne des millimètres, et dit que c'est une cote",()=>{
  loadDoc(exemple1());
  S.scale=20;
  setMode("mesure");
  rpMesClic(-10,-10);rpMesClic(-7,-6);
  const L=rpMesLecture();
  if(!/^Mesure 5 mm/.test(L))throw new Error("lecture : "+L);
  if(L.indexOf("cote figée")<0)throw new Error("la cote figée ne se dit pas : "+L);
  /* Au PCB la mesure EST la cote de fabrication : rien ne doit la relativiser,
     contrairement au schématique. */
  if(L.indexOf("convention de dessin")>=0)
    throw new Error("le PCB relativise une cote qui est pourtant physique");
  setMode("select");
});
T("recherche : le repère tapé en entier passe devant ses homonymes plus longs",()=>{
  loadDoc(exemple1());
  /* R1 existe ; on lui ajoute deux voisins qui le contiennent. Sans classement,
     R1 sortirait après R10 et R100 — c'est-à-dire que la frappe la plus courte,
     la plus fréquente, serait la plus mal servie. */
  for(const r of ["R10","R100"]){
    const f=mkFp(r,"1k","0603",2);
    f.x=40;f.y=30;S.fps.push(f);
  }
  const res=rpTrouve("R1");
  if(!res.length)throw new Error("R1 introuvable");
  if(res[0].cle!=="R1")throw new Error("premier résultat : "+res[0].cle);
  const cles=res.map(x=>x.cle);
  if(cles.indexOf("R10")<0||cles.indexOf("R100")<0)
    throw new Error("les homonymes ont disparu de la liste : "+cles.join(", "));
});
T("recherche : aller sur une empreinte la sélectionne et l'amène au centre",()=>{
  loadDoc(exemple1());
  S.scale=2;clearSel();
  const cible=rpTrouve("Q3").find(x=>x.cle==="Q3");
  if(!cible)throw new Error("Q3 introuvable");
  cible.aller();
  const q3=S.fps.find(f=>f.ref==="Q3");
  if(!S.sel.fps.has(q3.id))throw new Error("Q3 n'est pas sélectionné");
  const p=w2s(q3.x,q3.y);
  if(Math.abs(p.x-cv.clientWidth/2)>2||Math.abs(p.y-cv.clientHeight/2)>2)
    throw new Error("Q3 n'est pas au centre : "+fmt(p.x,0)+" ; "+fmt(p.y,0));
  /* Un SOT-23 vu de trop loin ne se verrait pas : le cadrage s'approche. */
  if(S.scale<2)throw new Error("le cadrage a reculé au lieu de s'approcher");
});
T("recherche : un net se trouve par son nom et sort son cuivre",()=>{
  loadDoc(exemple1());
  clearSel();S.hlNet=null;
  const cible=rpTrouve("SORTIE").find(x=>x.cle==="SORTIE");
  if(!cible)throw new Error("le net SORTIE ne se trouve pas");
  if(cible.type!=="net")throw new Error("trouvé comme "+cible.type);
  cible.aller();
  if(S.hlNet!=="SORTIE")throw new Error("le net n'est pas mis en avant");
  if(!S.sel.tracks.size)throw new Error("aucun segment de SORTIE sélectionné");
  for(const t of S.sel.tracks)
    if(t.net!=="SORTIE")throw new Error("du cuivre étranger dans la sélection");
});
T("recherche : un net déclaré mais nulle part ne fait pas sauter le cadrage",()=>{
  loadDoc(exemple1());
  S.scale=7;
  const s0=S.scale, ox=S.ox, oy=S.oy;
  /* rpNetBox ne rend rien pour un net sans pastille ni cuivre : l'appelant doit
     garder sa vue plutôt que de cadrer sur une boîte vide. */
  if(rpNetBox("NET_FANTOME"))throw new Error("une boîte pour un net absent");
  const cible=rpTrouve("SORTIE").find(x=>x.cle==="SORTIE");
  cible.aller();
  if(S.scale===s0&&S.ox===ox&&S.oy===oy)
    throw new Error("un net bien présent, lui, doit recadrer");
});
T("recherche : la liste échappe ce qui vient du document",()=>{
  loadDoc(exemple1());
  const f=mkFp("R9",XSS,"0603",2);
  f.x=40;f.y=30;S.fps.push(f);
  $("rpQ").value="R9";
  rpQBuild();
  assertPropre($("rpRes").innerHTML,"liste de recherche");
  assertPresent($("rpRes").innerHTML,"liste de recherche");
});
T("recherche : la boîte s'ouvre, se ferme, et ne liste rien sur un champ vide",()=>{
  loadDoc(exemple1());
  $("rpQ").value="";
  rpQOuvrir();
  if(!RP.q.ouvert)throw new Error("la boîte ne s'ouvre pas");
  if(!$("rpBox").classList.contains("on"))throw new Error("la boîte reste cachée");
  /* Champ vide : on invite, on ne liste pas les cent empreintes de la carte. */
  if(RP.q.res.length)throw new Error("une liste sortie d'un champ vide");
  rpQFermer();
  if(RP.q.ouvert||$("rpBox").classList.contains("on"))
    throw new Error("la boîte ne se ferme pas");
});

/* ==========================================================================
   Nom de projet : d'où viennent les noms de fichiers
   --------------------------------------------------------------------------
   Le nom du projet est choisi à l'accueil et vit dans localStorage. Tous les
   noms de fichiers en découlent — et sans projet, ils doivent rester ceux
   d'avant, au caractère près.
   ========================================================================== */
const PROJ_FIXES=new Set(["LISEZ-MOI.txt","positions.csv","bom.csv","EMPILAGE.txt"]);
T("noms de fichiers : le projet les mène, et sans projet rien ne change",()=>{
  loadDoc(exemple1());
  projFermer();
  const avant=buildFabFiles().files.map(f=>f.name);
  for(const n of ["carte.GTL","carte.GM1","carte.ipc","carte-MASTER-DRAWING.pdf"])
    if(!avant.includes(n))throw new Error("sans projet, "+n+" a changé de nom");
  projOuvrir("carte PIR");
  try{
    if(fabBase()!=="carte PIR-PCB")throw new Error("fabBase : "+fabBase());
    const apres=buildFabFiles().files.map(f=>f.name);
    if(apres.length!==avant.length)
      throw new Error(avant.length+" fichiers sans projet, "+apres.length+" avec");
    /* Un projet ne doit rien faire d'autre que préfixer : même liste, même
       ordre, seule la base change. Les fichiers à nom fixe ne bougent pas. */
    for(let i=0;i<avant.length;i++){
      const attendu=PROJ_FIXES.has(avant[i])?avant[i]
                    :avant[i].replace(/^carte/,"carte PIR-PCB");
      if(apres[i]!==attendu)
        throw new Error(attendu+" attendu, "+apres[i]+" obtenu");
    }
  }finally{ projFermer(); }
});
T("master drawing : le PDF n'annonce aucun fichier que l'archive n'écrit pas",()=>{
  loadDoc(exemple1());
  projOuvrir("carte PIR");
  try{
    const files=buildFabFiles().files;
    const noms=files.map(f=>f.name);
    const pdf=files.find(f=>/MASTER-DRAWING\.pdf$/.test(f.name));
    if(!pdf)throw new Error("pas de master drawing dans l'archive");
    const txt=Buffer.from(pdf.data).toString("latin1");
    if(txt.indexOf("P01x")>=0)throw new Error("le nom figé P01xXXX est resté");
    const annonces=[...new Set(txt.match(/carte PIR-PCB[-\w]*\.[A-Za-z0-9]{2,4}/g)||[])];
    if(!annonces.length)throw new Error("le PDF n'annonce plus aucun nom de fichier");
    const manquants=annonces.filter(n=>!noms.includes(n));
    if(manquants.length)
      throw new Error("annoncé dans le PDF mais absent de l'archive : "+manquants.join(", "));
  }finally{ projFermer(); }
});
T("entête : le nom du projet s'affiche, et s'effface à sa fermeture",()=>{
  const el=document.createElement("span");
  el.setAttribute("data-cao-projet","pcb");
  document.body.appendChild(el);
  try{
    projOuvrir("carte PIR");
    projPeindre();
    if(el.textContent!=="carte PIR-PCB")throw new Error("affiché : "+el.textContent);
    if(el.hidden)throw new Error("le nom reste masqué");
    projFermer();
    projPeindre();
    if(el.textContent!=="")throw new Error("le nom subsiste : "+el.textContent);
    if(!el.hidden)throw new Error("la place reste visible sans projet");
  }finally{ projFermer(); }
});

/* ==========================================================================
   Dossier de projet (commun/projet-disque.js)
   --------------------------------------------------------------------------
   Une couche au-dessus du nom : un fichier projet.cao.json qui porte la
   révision et les liens vers le schéma et la carte. Le miroir synchrone fait
   que projdRevision() et les autres répondent sans attendre, alors que le
   fichier est asynchrone.
   ========================================================================== */
T("dossier : miroir synchrone, détacher, et le nom de fichier se déduit du projet",()=>{
  projdDetacher();
  if(projdLie())throw new Error("détaché mais encore lié");
  projOuvrir("carte PIR");
  const f=projdNeuf(projNom());
  f.revision="B";
  f.fichiers.pcb="carte PIR-PCB.json";
  projdAdopter("test","C:\\test\\carte PIR",f);
  if(projdChemin()!=="C:\\test\\carte PIR")throw new Error("chemin: "+projdChemin());
  if(projdRevision()!=="B")throw new Error("révision: "+projdRevision());
  if(projdNomDoc("pcb")!=="carte PIR-PCB.json")
    throw new Error("nom du document pcb: "+projdNomDoc("pcb"));
  if(projdNomDoc("schema")!=="carte PIR-SCH.json")
    throw new Error("nom du document schéma: "+projdNomDoc("schema"));
  projdDetacher();
  if(projdLie())throw new Error("re-détaché mais encore lié");
  if(projdChemin()!=="")throw new Error("le chemin subsiste");
  /* Le nom du projet survit au détachement : on peut nommer sans attacher. */
  if(projNom()!=="carte PIR")throw new Error("le nom du projet est effacé");
  projFermer();
});
T("dossier : la révision du fichier projet alimente le master drawing",()=>{
  projdDetacher();
  loadDoc(exemple1());
  const avant=buildFabFiles();
  if(!avant||!avant.files.length)throw new Error("aucun fichier de fabrication");
  const pdf1=avant.files.find(f=>/MASTER-DRAWING\.pdf$/i.test(f.name));
  if(!pdf1)throw new Error("pas de master drawing");
  const txt1=Buffer.from(pdf1.data).toString("latin1");
  if(txt1.indexOf("REV: A")<0)throw new Error("révision A attendue, absente");
  projOuvrir("carte PIR");
  const f=projdNeuf(projNom());
  f.revision="C3";
  projdAdopter("test","C:\\test\\carte PIR",f);
  const apres=buildFabFiles();
  const pdf2=apres.files.find(f=>/MASTER-DRAWING\.pdf$/i.test(f.name));
  const txt2=Buffer.from(pdf2.data).toString("latin1");
  if(txt2.indexOf("REV: C3")<0)throw new Error("révision C3 attendue, absente du PDF");
  if(txt2.indexOf("REV: A")>=0)throw new Error("révision A subsiste dans le PDF");
  /* Elle figure aussi dans le tableau de la page 1, pas seulement au cartouche */
  if(txt2.indexOf("[C3]")<0)throw new Error("révision absente du tableau de la page 1");
  projdDetacher();
  projFermer();
});

/* Brouillon : le serveur simulé tient la carte et son brouillon. La minuterie
   n'écrit que si la carte est modifiée et a changé ; l'enregistrement efface
   le brouillon ; à la réouverture, un brouillon plus récent se propose,
   repris (carte « modifiée ») ou effacé. */
TA("dossier : brouillon écrit par la minuterie, effacé à l'enregistrement, proposé à la réouverture",async()=>{
  const avant=global.fetch, conf=global.confirm, luAvant=PCB_PROJET_LU, repAvant=PCB_REPRISE, tic=()=>new Promise(r=>setTimeout(r,0));
  const disque={}, appels=[];
  let horloge=1000;
  const rep=(st,o)=>Promise.resolve({ok:st<400,status:st,text:()=>Promise.resolve(JSON.stringify(o))});
  global.fetch=(url,opt)=>{
    const u=String(url), m=(opt&&opt.method)||"GET";
    if(u.split("?")[0]!=="/api/projet/doc")return rep(404,{detail:"absent"});
    const cle=/doc=pcb/.test(u)?(/brouillon=1/.test(u)?"brouillon":"pcb"):"autre";
    appels.push(m+" "+cle);
    if(m==="PUT"){disque[cle]={document:JSON.parse(opt.body),modifie:horloge+=1000};return rep(200,{fichier:cle,modifie:horloge});}
    if(m==="DELETE"){delete disque[cle];return rep(200,{ok:true});}
    return disque[cle]?rep(200,disque[cle]):rep(404,{detail:"introuvable"});
  };
  PCB_PROJET_LU=true;            // l'adoption du projet ne relit pas la carte : l'essai le fait
  projOuvrir("carte PIR");
  try{
    projdAdopter("serveur","carte PIR",projdNeuf("carte PIR"),{pcb:{fichier:"carte PIR-PCB.json",present:true,modifie:horloge}});
    if(projdNomBrouillon("pcb")!=="carte PIR-PCB.brouillon.json")throw new Error("nom : "+projdNomBrouillon("pcb"));
    carteVide();importNetlist(NET,false);S.dirty=false;
    if(await projdBrouillonTic("pcb",S.dirty,docObj)||appels.length)throw new Error("carte propre : rien à écrire");
    S.dirty=true;
    if(!await projdBrouillonTic("pcb",S.dirty,docObj))throw new Error("carte modifiée : brouillon attendu");
    if(await projdBrouillonTic("pcb",S.dirty,docObj))throw new Error("rien n'a changé : pas de nouveau brouillon");
    S.fps[0].x+=5;
    if(!await projdBrouillonTic("pcb",S.dirty,docObj))throw new Error("la carte a changé : brouillon attendu");
    if(appels.join()!=="PUT brouillon,PUT brouillon")throw new Error("appels : "+appels);
    if(disque.brouillon.document.fps[0].x!==S.fps[0].x)throw new Error("le brouillon n'a pas la carte du moment");
    /* enregistrer : la carte part, le brouillon s'efface (l'avis de sauvegarde
       remplit son HTML, que le DOM simulé ne découpe pas) */
    const avis=document.getElementById("projdAvis"), qs=avis.querySelector;
    avis.querySelector=()=>({textContent:""});
    try{ if(!await saveJsonProjet(docObj(),false))throw new Error("enregistrement refusé"); }
    finally{ avis.querySelector=qs; }
    await tic();await tic();await tic();
    if(disque.brouillon)throw new Error("le brouillon devait être effacé après l'enregistrement");
    // « GET autre » : le schéma du projet, relu à chaque contrôle d'ECO (le fichier fait foi, pas la copie de l'onglet)
    if(appels.slice(2).filter(x=>x!=="GET autre").join()!=="PUT pcb,DELETE brouillon")throw new Error("appels : "+appels);
    if(S.dirty)throw new Error("la carte enregistrée reste modifiée");
    const enregistree=disque.pcb.document;
    /* réouverture, brouillon plus récent : proposé, accepté -> repris, carte modifiée */
    const brouillon=JSON.parse(JSON.stringify(enregistree));brouillon.fps[0].x+=7;
    disque.brouillon={document:brouillon,modifie:horloge+500};
    let question="";
    global.confirm=t=>{question=t;return true;};
    carteVide();S.dirty=false;PCB_REPRISE=false;PCB_PROJET_LU=false;
    pcbChargerProjet();await PCB_PROJET_P;
    if(!/brouillon de la carte plus récent/.test(question))throw new Error("question : "+question);
    if(S.fps[0].x!==brouillon.fps[0].x)throw new Error("le brouillon n'est pas repris");
    if(!S.dirty)throw new Error("un brouillon repris doit rester « modifié »");
    if(!disque.brouillon)throw new Error("le brouillon repris reste jusqu'à l'enregistrement");
    /* refusé -> la carte enregistrée ; le brouillon reste sur le disque jusqu'au prochain enregistrement */
    global.confirm=()=>false;
    carteVide();S.dirty=false;PCB_PROJET_LU=false;
    pcbChargerProjet();await PCB_PROJET_P;
    if(!disque.brouillon)throw new Error("refusé, le brouillon devait rester sur le disque");
    if(S.dirty||S.fps[0].x!==enregistree.fps[0].x)throw new Error("la carte enregistrée devait être chargée");
    /* plus ancien que la carte : ni question ni effacement */
    disque.brouillon={document:brouillon,modifie:1};question="";
    global.confirm=t=>{question=t;return true;};
    carteVide();S.dirty=false;PCB_PROJET_LU=false;
    pcbChargerProjet();await PCB_PROJET_P;
    if(question||S.dirty||!disque.brouillon)throw new Error("un brouillon plus ancien ne se propose ni ne s'efface");
    await new Promise(r=>setTimeout(r,400));   // la synchro du schéma part après 350 ms : sous ce fetch-ci
    /* serveur arrêté : rien d'écrit, la carte reste modifiée, l'avis offre une copie ; un refus n'en offre pas */
    let bouton=null;
    avis.querySelector=()=>({textContent:"",appendChild:b=>{bouton=b;}});
    try{
      global.fetch=()=>rep(403,{detail:"refus"});
      if(await saveJsonProjet(docObj(),false)||bouton)throw new Error("un refus du serveur n'offre pas de copie");
      global.fetch=()=>Promise.reject(new TypeError("Failed to fetch"));
      if(await saveJsonProjet(docObj(),false))throw new Error("serveur arrêté : rien n'est enregistré");
    }finally{ avis.querySelector=qs; }
    if(!S.dirty||!bouton)throw new Error("serveur arrêté : carte modifiée et bouton attendus");
    const co=URL.createObjectURL, blobs=[];
    URL.createObjectURL=b=>{blobs.push(b);return "blob:essai";};
    try{ bouton.onclick(); }finally{ URL.createObjectURL=co; }
    if(blobs.length!==1||!S.dirty)throw new Error("la copie part sans marquer la carte enregistrée");
  }finally{
    global.fetch=avant;global.confirm=conf;PCB_PROJET_LU=luAvant;PCB_REPRISE=repAvant;
    projdDetacher();projFermer();carteVide();S.dirty=false;
  }
});

/* ==========================================================================
   Sélection multiple : les groupes du panneau Propriétés
   ========================================================================== */
/* Cinq vias, dont trois de mêmes cotes : c'est le cas que le panneau doit
   ramener à deux lignes plus la ligne « tous ». */
function cinqVias(){
  carte4c();
  S.vias=[{x:5,y:5,d:0.8,drill:0.4,a:0,b:3,net:"GND"},
          {x:8,y:5,d:0.8,drill:0.4,a:0,b:3,net:"GND"},
          {x:11,y:5,d:0.8,drill:0.4,a:0,b:3,net:"GND"},
          {x:14,y:5,d:0.6,drill:0.3,a:0,b:3,net:"VCC"},
          {x:17,y:5,d:0.5,drill:0.25,a:0,b:1,net:"CLK"}];
  touch();
  clearSel();S.vias.forEach(v=>S.sel.vias.add(v));
  mpRaz();
  buildProps();
  return S.vias;
}
T("cinq vias sélectionnés : trois de mêmes cotes tiennent sur une ligne",()=>{
  const v=cinqVias();
  const h=$("props").innerHTML;
  if(h.indexOf("Vias · 5")<0)throw new Error("la section doit annoncer les cinq vias");
  if(h.indexOf("×3")<0)throw new Error("les trois vias identiques doivent tenir sur une ligne");
  if(h.indexOf("tous")<0)throw new Error("la ligne « tous » manque");
  /* deux groupes d'un seul via : autant de lignes ×1 */
  if(h.split("×1").length-1!==2)throw new Error("deux vias isolés, deux lignes ×1");
  /* la ligne « tous » est ouverte d'office : les cotes diffèrent, elle le dit */
  if(h.indexOf('id="mpViaD" type="number" step="0.05" min="0.2" placeholder="mixte"')<0)
    throw new Error("diamètres différents : le champ doit porter « mixte »");
  if(h.indexOf("— mixte —")<0)throw new Error("le net diffère : l'option « mixte » manque");
  if(v.length!==5)throw new Error("le panneau ne doit toucher à rien");
});
T("le groupe de trois change de diamètre sans entraîner les deux autres",()=>{
  const v=cinqVias();
  /* le clic sur la ligne du groupe : le banc d'essai le fait par l'index */
  const r=mpIdx["vias:0"];
  if(!r||r.list.length!==3)throw new Error("le premier groupe devrait être celui des trois");
  mpOuvert.vias=r.ancre;
  buildProps();
  const h=$("props").innerHTML;
  if(h.indexOf('id="mpViaD" type="number" step="0.05" min="0.2" value="0.80"')<0)
    throw new Error("le groupe partage un diamètre : le champ doit le montrer");
  $("mpViaD").value="1.2";
  $("mpViaD").onchange();
  if(!v.slice(0,3).every(x=>Math.abs(x.d-1.2)<1e-9))
    throw new Error("les trois vias du groupe devaient suivre");
  if(Math.abs(v[3].d-0.6)>1e-9||Math.abs(v[4].d-0.5)>1e-9)
    throw new Error("les deux autres vias ne sont pas du groupe");
  /* un seul coup d'annulation pour les trois */
  undo();
  if(!S.vias.slice(0,3).every(x=>Math.abs(x.d-0.8)<1e-9))
    throw new Error("Ctrl+Z devait rendre les trois diamètres d'un coup");
});
T("un perçage ne peut pas dépasser la pastille, même changé en groupe",()=>{
  const v=cinqVias();
  mpOuvert.vias=mpIdx["vias:0"].ancre;
  buildProps();
  $("mpViaDr").value="5";
  $("mpViaDr").onchange();
  for(const x of v.slice(0,3))
    if(!(x.drill<=x.d-0.1+1e-9))throw new Error("perçage plus large que la pastille : "+x.drill);
});
T("la ligne « tous » aligne toute la sélection sur le champ renseigné",()=>{
  const v=cinqVias();
  if(mpOuvert.vias!=="tous")throw new Error("plusieurs groupes : « tous » s'ouvre d'office");
  $("mpViaD").value="0.7";
  $("mpViaD").onchange();
  if(!v.every(x=>Math.abs(x.d-0.7)<1e-9))throw new Error("les cinq vias devaient suivre");
  /* le net, lui, n'a pas été touché : « mixte » laissé tel quel ne change rien */
  if(v[0].net!=="GND"||v[3].net!=="VCC"||v[4].net!=="CLK")
    throw new Error("un champ laissé sur « mixte » ne doit rien écrire");
});
T("le champ laissé sur « mixte » ne touche à rien",()=>{
  const v=cinqVias();
  $("mpViaN").value=MP_MIX;
  $("mpViaN").onchange();
  if(v[0].net!=="GND"||v[3].net!=="VCC")throw new Error("« mixte » a écrasé les nets");
  /* renseigné, en revanche, il rattache toute la sélection */
  $("mpViaN").value="GND";
  $("mpViaN").onchange();
  if(!v.every(x=>x.net==="GND"))throw new Error("le net choisi devait s'appliquer aux cinq");
});
T("le groupe ouvert le reste après la modification qui l'a déplacé",()=>{
  const v=cinqVias();
  mpOuvert.vias=mpIdx["vias:0"].ancre;
  buildProps();
  const ancre=mpOuvert.vias;
  $("mpViaD").value="1.4";
  $("mpViaD").onchange();
  /* les cotes ont changé, donc la signature du groupe aussi : c'est l'objet
     d'ancrage qui doit le retrouver, pas son rang */
  if(mpIdx[Object.keys(mpIdx).find(k=>mpIdx[k].ouvert)].list.indexOf(ancre)<0)
    throw new Error("la ligne ouverte devait rester celle du groupe modifié");
  if(mpIdx[Object.keys(mpIdx).find(k=>mpIdx[k].ouvert)].list.length!==3)
    throw new Error("le groupe compte toujours ses trois vias");
});
T("empreintes sélectionnées : mêmes boîtier et valeur, une seule ligne",()=>{
  carte4c();
  S.fps=[mkFp("C1","100nF","0402",2),mkFp("C2","100nF","0402",2),
         mkFp("C3","100nF","0402",2),mkFp("R1","10k","0603",2)];
  S.fps.forEach((f,i)=>{f.x=5+i*4;f.y=20;});
  touch();
  clearSel();S.fps.forEach(f=>S.sel.fps.add(f.id));
  mpRaz();
  buildProps();
  const h=$("props").innerHTML;
  if(h.indexOf("Empreintes · 4")<0)throw new Error("la section doit annoncer les quatre");
  if(h.indexOf("×3")<0)throw new Error("les trois condensateurs devaient se grouper");
  if(h.indexOf("C1, C2, C3")<0)throw new Error("la ligne doit nommer ses repères");
  /* le repère et la position ne sont pas modifiables en groupe */
  if(h.indexOf('id="mpFpRef"')>=0||h.indexOf('id="mpFpX"')>=0)
    throw new Error("ni repère ni position en groupe");
  mpOuvert.fps=mpIdx["fps:0"].ancre;
  buildProps();
  $("mpFpRot").value="90";
  $("mpFpRot").onchange();
  const c=S.fps.filter(f=>f.value==="100nF");
  if(!c.every(f=>f.rot===90))throw new Error("les trois condensateurs devaient pivoter");
  if(S.fps.find(f=>f.ref==="R1").rot!==0)throw new Error("R1 n'est pas du groupe");
  $("mpFpVal").value="220nF";
  $("mpFpVal").onchange();
  if(!S.fps.filter(f=>f.rot===90).every(f=>f.value==="220nF"))
    throw new Error("la valeur devait suivre sur les trois");
});
T("une découpe seule a maintenant son panneau",()=>{
  carte4c();
  S.cuts=[{id:S.nextId++,l:0,pts:[{x:5,y:5},{x:9,y:5},{x:9,y:9}]}];
  clearSel();S.sel.cuts.add(S.cuts[0]);
  mpRaz();
  buildProps();
  const h=$("props").innerHTML;
  if(h.indexOf("Découpes · 1")<0)throw new Error("la découpe sélectionnée n'est plus « rien »");
  if(h.indexOf('id="mpCtL"')<0)throw new Error("sa couche doit être modifiable");
  S.cuts=[];clearSel();
});
T("repère et pastille cliqués seuls ont leur panneau",()=>{
  carte4c();
  const f=mkFp("R7","","0603",2);f.x=20;f.y=20;S.fps.push(f);
  const auto=fpTextPos(f).ref.size;
  clearSel();S.selRef=f.id;buildProps();
  if($("props").innerHTML.indexOf("Repère sérigraphie — R7")<0)throw new Error("le repère seul doit avoir son panneau");
  $("rtSize").value="2.2";$("rtSize").onchange({target:$("rtSize")});
  if(f.refSize!==2.2||fpTextPos(f).ref.size!==2.2)throw new Error("la hauteur du repère doit suivre");
  if(normFp(JSON.parse(JSON.stringify(f))).refSize!==2.2)throw new Error("la hauteur doit passer l'enregistrement");
  $("rtSize").value="";$("rtSize").onchange({target:$("rtSize")});
  if("refSize" in f||fpTextPos(f).ref.size!==auto)throw new Error("vide rend la taille automatique");
  const P=refTaillesPretes();
  if(!P.liste.length||P.liste.some(o=>o.h<P.hMin||o.w<P.wMin))throw new Error("les tailles prêtes respectent le fabricant");
  const g=mkFp("R9","","0603",2);g.x=30;g.y=20;S.fps.push(g);
  $("rtPreset").value="0";$("rtPreset").onchange({target:$("rtPreset")});
  if(f.refSize!==P.liste[0].h||f.refWidth!==P.liste[0].w)throw new Error("la taille prête pose hauteur et trait");
  $("rtAll").onclick();
  if(g.refSize!==f.refSize||g.refWidth!==f.refWidth)throw new Error("le bouton recopie la taille sur tous les repères");
  S.fps=S.fps.filter(o=>o!==g);
  clearSel();
  if(S.selRef!==null)throw new Error("clearSel doit oublier le repère");
  S.sel.fps.add(f.id);S.selPad={id:f.id,k:1};buildProps();
  if($("props").innerHTML.indexOf("Pastille R7.2")<0)throw new Error("la pastille seule doit avoir son panneau");
  $("ppW").value="1.3";$("ppW").onchange({target:$("ppW")});
  if(padsOf(f)[1].w!==1.3||padsOf(f)[0].w===1.3)throw new Error("seule la pastille 2 doit changer");
  S.fps=S.fps.filter(o=>o!==f);clearSel();
});
T("panneaux piste et via : X/Y emmènent ce qui s'y rejoint ; trait du repère jusqu'au Gerber",()=>{
  carte4c();
  const a={x1:10,y1:10,x2:20,y2:10,w:0.2,l:0,net:"N"}, b={x1:20,y1:10,x2:20,y2:20,w:0.2,l:0,net:"N"};
  const c={x1:20,y1:10,x2:30,y2:10,w:0.2,l:S.cu-1,net:"N"}, v=mkVia(20,10,"N",0,S.cu-1);
  S.tracks=[a,b,c];S.vias=[v];
  clearSel();S.sel.tracks.add(a);buildProps();
  $("tX2").value=String(ux(22));$("tX2").onchange({target:$("tX2")});
  if(a.x2!==22||b.x1!==22||v.x!==22||c.x1!==22)throw new Error("le bout doit emmener voisin, via et piste de l'autre face");
  clearSel();S.sel.vias.add(v);buildProps();
  $("vY").value=String(uy(12));$("vY").onchange({target:$("vY")});
  if(v.y!==12||a.y2!==12||b.y1!==12||c.y1!==12||a.y1!==10)throw new Error("le via doit emmener ses bouts, pas les autres");
  S.tracks=[];S.vias=[];
  const f=mkFp("R8","","0603",2);f.x=20;f.y=20;S.fps.push(f);
  const larg=()=>new Set((gerberSilk(0).match(/%ADD\d+C,[\d.]+/g)||[]).map(s=>s.split("C,")[1]));
  const avant=gerberSilk(0).length;
  f.refHide=true;
  const sans=gerberSilk(0);
  if(sans.length>=avant)throw new Error("le nom caché ne doit plus être imprimé");
  if(!/D01\*/.test(sans))throw new Error("le contour reste imprimé quand seul le nom est caché");
  if(normFp(JSON.parse(JSON.stringify(f))).refHide!==true)throw new Error("le nom caché doit passer l'enregistrement");
  delete f.refHide;
  f.refWidth=0.3;
  if(!larg().has("0.300000")&&![...larg()].some(x=>Math.abs(+x-0.3)<1e-6))throw new Error("le trait 0,3 mm du repère doit être dans le Gerber");
  S.fps=S.fps.filter(o=>o!==f);clearSel();
});
T("sélection mêlée : une section par famille, et le cuivre se déroute à part",()=>{
  carte4c();
  S.fps=[mkFp("U1","","SOIC-8",8)];S.fps[0].x=20;S.fps[0].y=20;
  S.tracks=[{l:0,net:"GND",w:0.3,x1:2,y1:2,x2:9,y2:2}];
  S.vias=[{x:5,y:5,d:0.8,drill:0.4,a:0,b:3,net:"GND"}];
  S.zones=[{id:S.nextId++,l:0,net:"GND",pts:boardZonePts()}];
  touch();
  clearSel();
  S.sel.fps.add(S.fps[0].id);S.sel.tracks.add(S.tracks[0]);
  S.sel.vias.add(S.vias[0]);S.sel.zones.add(S.zones[0]);
  mpRaz();
  buildProps();
  const h=$("props").innerHTML;
  for(const t of ["Empreintes · 1","Segments · 1","Vias · 1","Zones · 1"])
    if(h.indexOf(t)<0)throw new Error("section manquante : "+t);
  if(h.indexOf("Dérouter 1 segment et 1 via")<0)
    throw new Error("le bouton de déroutage doit rester");
  /* un seul groupe par famille : pas de tableau à choisir */
  if(h.indexOf('data-mp=')>=0)throw new Error("une famille homogène n'a rien à choisir");
  $("mpTrW").value="0.5";
  $("mpTrW").onchange();
  if(Math.abs(S.tracks[0].w-0.5)>1e-9)throw new Error("la largeur devait s'appliquer");
});
T("panneau de groupes : ce qui vient du document reste échappé",()=>{
  carte4c();
  S.fps=[mkFp("R1",XSS,XSS,2),mkFp("R2",XSS,XSS,2)];
  S.fps.forEach((f,i)=>{f.x=5+i*4;f.y=20;});
  S.vias=[{x:5,y:5,d:0.8,drill:0.4,a:0,b:3,net:XSS},
          {x:9,y:5,d:0.6,drill:0.3,a:0,b:3,net:"GND"}];
  touch();
  clearSel();
  S.fps.forEach(f=>S.sel.fps.add(f.id));
  S.vias.forEach(v=>S.sel.vias.add(v));
  mpRaz();
  buildProps();
  assertPropre($("props").innerHTML,"panneau de groupes");
  assertPresent($("props").innerHTML,"panneau de groupes");
});

/* ==========================================================================
   Perçage : la portée dans le nom, et la nature qu'on choisit
   ========================================================================== */
T("perçage Excellon : les couches du nom se comptent à partir de 1",()=>{
  const save=serialize();
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();
  setCuCount(4);
  S.board={x:0,y:0,w:40,h:30,pts:null};
  const cls=classOf(null);
  S.vias.push({x:10,y:10,d:cls.via,drill:cls.drill,net:null,a:0,b:3});
  S.vias.push({x:15,y:10,d:cls.via,drill:cls.drill,net:null,a:0,b:1});
  touch();
  const d=drillFile();
  const names=d.files.map(f=>f.name);
  /* Il n'existe pas de couche 0 : un dossier qui en annonce une se fait
     retourner au contrôle d'entrée. */
  if(names.some(n=>/-0-|-0\.TXT/.test(n)))
    throw new Error("couche 0 dans un nom de fichier : "+names.join(" "));
  const bl=d.files.find(f=>f.kind==="blind");
  if(!bl)throw new Error("le borgne manque");
  if(bl.name!=="carte-1-2.TXT")throw new Error("le borgne va de L1 à L2 : "+bl.name);
  if(bl.a!==0||bl.b!==1)throw new Error("la portée doit voyager avec le fichier");
  /* Trois .TXT dans une archive ne se distinguent pas sans légende. */
  const rm=buildFabFiles().files.find(f=>f.name==="LISEZ-MOI.txt").text;
  if(rm.indexOf("carte-1-2.TXT : percage borgne L1-L2")<0)
    throw new Error("le LISEZ-MOI devrait donner la portée de chaque fichier");
  if(rm.indexOf("carte-1-4.TXT : percage traversant L1-L4")<0)
    throw new Error("le traversant aussi");
  loadDoc(JSON.parse(save),true);setCuCount(2);touch();
});
/* La portée se lisait dans le nom du fichier, à coups d'expression régulière.
   Le nom commence par celui du projet : un chiffre dedans, et le master drawing
   annonçait n'importe quoi. Elle voyage maintenant avec le fichier. */
T("master drawing : la portée du perçage ne se relit pas dans le nom du projet",()=>{
  const save=serialize();
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();
  setCuCount(4);
  S.board={x:0,y:0,w:40,h:30,pts:null};
  const cls=classOf(null);
  S.vias.push({x:10,y:10,d:cls.via,drill:cls.drill,net:null,a:0,b:1});
  touch();
  projOuvrir("carte 2");
  try{
    const files=buildFabFiles().files;
    const dr=files.filter(f=>/\.TXT$/.test(f.name));
    if(dr.length!==1)throw new Error("un seul perçage attendu, "+dr.length);
    if(dr[0].name!==fabBase()+"-1-2.TXT")throw new Error("nom du fichier : "+dr[0].name);
    const pdf=files.find(f=>/MASTER-DRAWING\.pdf$/i.test(f.name));
    const txt=Buffer.from(pdf.data).toString("latin1");
    if(txt.indexOf("copper layer 1 to 2")<0)
      throw new Error("le master drawing devrait annoncer la portée L1-L2");
  }finally{ projFermer(); }
  loadDoc(JSON.parse(save),true);setCuCount(2);touch();
});
T("type de via : la nature choisie pose la portée",()=>{
  carte4c();
  const v={x:10,y:10,d:0.8,drill:0.4,a:0,b:3,net:"GND"};
  S.vias=[v];touch();
  if(viaKindOf(v)!=="through")throw new Error("0-3 sur quatre couches : traversant");
  clearSel();S.sel.vias.add(v);buildProps();
  if($("props").innerHTML.indexOf('id="vK"')<0)
    throw new Error("le panneau d'un via doit offrir sa nature");
  $("vK").value="blindTop";$("vK").onchange();
  if(v.a!==0||v.b!==1)throw new Error("borgne dessus : L1-L2, obtenu "+v.a+"-"+v.b);
  if(viaKindOf(v)!=="blindTop")throw new Error("relu, c'est toujours un borgne dessus");
  $("vK").value="blindBot";$("vK").onchange();
  if(v.a!==2||v.b!==3)throw new Error("borgne dessous : L3-L4, obtenu "+v.a+"-"+v.b);
  $("vK").value="buried";$("vK").onchange();
  if(!(v.a>0&&v.b<S.cu-1))throw new Error("enterré : deux couches internes, "+v.a+"-"+v.b);
  $("vK").value="through";$("vK").onchange();
  if(v.a!==0||v.b!==S.cu-1)throw new Error("traversant : de bout en bout");
  /* chaque nature est un coup d'annulation */
  undo();
  if(viaKindOf(S.vias[0])!=="buried")throw new Error("Ctrl+Z devait rendre l'enterré");
});
T("le panneau d'un via dit ce qu'un seul pressage permet",()=>{
  carte4c();
  const v={x:10,y:10,d:0.8,drill:0.4,a:0,b:2,net:"GND"};   // borgne sur deux diélectriques
  S.vias=[v];touch();
  clearSel();S.sel.vias.add(v);buildProps();
  const h=$("props").innerHTML;
  if(h.indexOf("laminage séquentiel")<0)
    throw new Error("un borgne sur deux diélectriques demande un laminage séquentiel");
  if(h.indexOf("valider avec le fabricant")<0)
    throw new Error("et cela doit se voir, pas se découvrir sur le devis");
});
T("l'empilage ferme les natures qu'il ne permet pas",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();
  setCuCount(2);touch();
  const k2=viaKindsAvail().map(x=>x[0]);
  if(k2.length!==1||k2[0]!=="through")
    throw new Error("deux couches : le traversant est la seule nature, "+k2.join(" "));
  setCuCount(4);touch();
  const k4=viaKindsAvail().map(x=>x[0]);
  for(const k of ["through","blindTop","blindBot","buried"])
    if(k4.indexOf(k)<0)throw new Error("quatre couches : "+k+" devrait être offert");
});
T("Ctrl+clic sur plusieurs vias : la nature se change pour tout le groupe",()=>{
  carte4c();
  S.vias=[{x:5,y:5,d:0.8,drill:0.4,a:0,b:3,net:"GND"},
          {x:9,y:5,d:0.8,drill:0.4,a:0,b:3,net:"GND"},
          {x:13,y:5,d:0.6,drill:0.3,a:0,b:3,net:"VCC"}];
  touch();
  clearSel();S.vias.forEach(x=>S.sel.vias.add(x));
  mpRaz();buildProps();
  const h=$("props").innerHTML;
  if(h.indexOf('id="mpViaK"')<0)throw new Error("le groupe doit offrir la nature du via");
  if(h.indexOf("traversant")<0)throw new Error("la ligne doit dire ce que sont ces vias");
  $("mpViaK").value="blindTop";$("mpViaK").onchange();
  if(!S.vias.every(x=>x.a===0&&x.b===1))
    throw new Error("les trois vias devaient passer en borgne dessus");
  undo();
  if(!S.vias.every(x=>x.b===3))throw new Error("un seul coup d'annulation pour les trois");
  /* et le perçage qui en sort tient dans un fichier de portée L1-L2 */
  clearSel();S.vias.forEach(x=>S.sel.vias.add(x));
  mpRaz();buildProps();
  $("mpViaK").value="blindTop";$("mpViaK").onchange();
  const names=drillFile().files.map(f=>f.name);
  if(names.length!==1||names[0]!=="carte-1-2.TXT")
    throw new Error("le dossier devrait porter le seul borgne L1-L2 : "+names.join(" "));
});

if(require.main===module)require("./commun.js").fin();
