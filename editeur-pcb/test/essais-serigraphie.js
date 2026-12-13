/* =============================================================================
   editeur-pcb/test/essais-serigraphie.js
   Banc d'essai de l'éditeur PCB — traits de sérigraphie utilisateur (F.SilkS /
   B.SilkS).
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-serigraphie.js
   (ou node editeur-pcb/test/harness.js serigraphie).
   ============================================================================= */
"use strict";
const {T}=require("./commun.js");

/* ==========================================================================
   Traits de sérigraphie utilisateur (F.SilkS / B.SilkS)
   ========================================================================== */
T("trait de sérigraphie : normalisation, couches et tolérances",()=>{
  const d=normDrawingPcb({id:4,layer:"silkB",x1:10,y1:20,x2:50,y2:20,width:0.2},0);
  if(!d)throw new Error("trait de sérigraphie non validé");
  if(d.layer!=="silkB"||d.x1!==10||d.y1!==20||d.x2!==50||d.y2!==20||d.width!==0.2)
    throw new Error("propriétés du trait altérées");
  // segment de longueur nulle écarté
  if(normDrawingPcb({x1:10,y1:10,x2:10,y2:10},0))
    throw new Error("segment de longueur nulle accepté");
  // couche inconnue ramenée à silkT
  const d2=normDrawingPcb({layer:"inconnu",x1:0,y1:0,x2:20,y2:0},0);
  if(d2.layer!=="silkT")throw new Error("repli de couche invalide");
  // intégration dans normDoc et docObj
  const doc=normDoc({cu:2,drawings:[d]});
  if(!doc.drawings||doc.drawings.length!==1)throw new Error("normDoc n'a pas retenu le trait");
  loadDoc(doc,true);
  if(S.drawings.length!==1||S.drawings[0].layer!=="silkB")
    throw new Error("loadDoc n'a pas chargé le trait");
  const obj=docObj();
  if(!obj.drawings||obj.drawings.length!==1)
    throw new Error("docObj n'a pas exporté le trait");
});

T("trait de sérigraphie : cycle de création, déplacement, duplication, suppression et retournement",()=>{
  loadDoc({cu:2,drawings:[]},true);
  clearSel();
  const d={id:S.nextId++,layer:"silkT",x1:10,y1:10,x2:30,y2:10,width:0.15};
  S.drawings.push(d);
  if(!S.sel.drawings)S.sel.drawings=new Set();
  S.sel.drawings.add(d.id);
  if(selDrawingsPcb().length!==1)throw new Error("trait non sélectionné");
  // hitTest sur le trait
  const h=hitTest(20,10);
  if(!h||!h.drawing||h.drawing.id!==d.id)throw new Error("hitTest a manqué le trait");
  // retournement F.SilkS <-> B.SilkS
  flipSel();
  if(d.layer!=="silkB")throw new Error("retournement vers B.SilkS échoué");
  flipSel();
  if(d.layer!=="silkT")throw new Error("retournement vers F.SilkS échoué");
  // copier / coller
  if(!copySelPcb())throw new Error("copie échouée");
  S.mouse={x:40,y:40};
  pasteClipPcb();
  if(S.drawings.length!==2)throw new Error("duplication échouée, total = "+S.drawings.length);
  // suppression de la copie sélectionnée
  deleteSel();
  if(S.drawings.length!==1)throw new Error("suppression échouée, total = "+S.drawings.length);
  // annuler
  undo();
  if(S.drawings.length!==2)throw new Error("annulation de suppression échouée");
  redo();
  if(S.drawings.length!==1)throw new Error("rétablissement de suppression échoué");
});

T("trait de sérigraphie : export Gerber .GTO et .GBO",()=>{
  loadDoc({cu:2,drawings:[]},true);
  const dT={id:S.nextId++,layer:"silkT",x1:10,y1:10,x2:40,y2:10,width:0.15};
  const dB={id:S.nextId++,layer:"silkB",x1:15,y1:25,x2:60,y2:25,width:0.2};
  S.drawings.push(dT,dB);
  const gto=gerberSilk(0);
  const gbo=gerberSilk(1);
  if(typeof gto!=="string"||typeof gbo!=="string")
    throw new Error("export Gerber silk invalide");
  // Le trait F.SilkS (0.15mm) doit être présent dans GTO et absent de GBO
  if(gto.indexOf("C,0.1500")<0||gto.indexOf("X10000000")<0||gto.indexOf("X40000000")<0)
    throw new Error("coordonnées F.SilkS absentes du .GTO");
  if(gbo.indexOf("C,0.1500")>=0||gbo.indexOf("X10000000")>=0)
    throw new Error("coordonnées F.SilkS trouvées dans le .GBO");
  // Le trait B.SilkS (0.20mm) doit être présent dans GBO et absent de GTO
  if(gbo.indexOf("C,0.2000")<0||gbo.indexOf("X15000000")<0||gbo.indexOf("X60000000")<0)
    throw new Error("coordonnées B.SilkS absentes du .GBO");
  if(gto.indexOf("C,0.2000")>=0||gto.indexOf("X15000000")>=0)
    throw new Error("coordonnées B.SilkS trouvées dans le .GTO");
});

T("rectangle de sérigraphie : normalisation, hit-test périmétrique, panneau et export Gerber 4 segments",()=>{
  loadDoc({cu:2,drawings:[]},true);
  clearSel();

  // 1. Normalisation
  const nr=normDrawingPcb({shape:"rect",layer:"silkT",x1:10,y1:10,x2:50,y2:30,width:0.15},0);
  if(!nr||nr.shape!=="rect"||nr.type!=="rect")
    throw new Error("normDrawingPcb n'a pas normalisé la forme rect");
  // rectangle dégénéré (aire nulle) : gardé comme un trait, plutôt que perdu au Ctrl+Z
  if((normDrawingPcb({shape:"rect",x1:10,y1:10,x2:10,y2:30},0)||{}).shape!=="line")
    throw new Error("rectangle sans largeur : un trait attendu");
  if((normDrawingPcb({shape:"rect",x1:10,y1:10,x2:50,y2:10},0)||{}).shape!=="line")
    throw new Error("rectangle sans hauteur : un trait attendu");

  // 2. Hit-test sur le périmètre
  const d={id:S.nextId++,shape:"rect",type:"rect",layer:"silkT",x1:10,y1:10,x2:50,y2:30,width:0.15};
  S.drawings.push(d);

  // Bord haut (x=30, y=10)
  let h=hitTest(30,10);
  if(!h||!h.drawing||h.drawing.id!==d.id)throw new Error("hitTest a manqué le bord haut du rectangle");
  // Bord bas (x=30, y=30)
  h=hitTest(30,30);
  if(!h||!h.drawing||h.drawing.id!==d.id)throw new Error("hitTest a manqué le bord bas du rectangle");
  // Bord gauche (x=10, y=20)
  h=hitTest(10,20);
  if(!h||!h.drawing||h.drawing.id!==d.id)throw new Error("hitTest a manqué le bord gauche du rectangle");
  // Bord droit (x=50, y=20)
  h=hitTest(50,20);
  if(!h||!h.drawing||h.drawing.id!==d.id)throw new Error("hitTest a manqué le bord droit du rectangle");
  // Intérieur du rectangle (x=30, y=20) : ne doit PAS attraper le rectangle pour laisser l'accès aux composants/pistes
  h=hitTest(30,20);
  if(h&&h.drawing&&h.drawing.id===d.id)throw new Error("hitTest a attrapé l'intérieur du rectangle (doit être périmétrique)");

  // 3. Panneau Propriétés
  if(!S.sel.drawings)S.sel.drawings=new Set();
  S.sel.drawings.add(d.id);
  buildProps();
  const pHtml=document.getElementById("props").innerHTML;
  if(pHtml.indexOf("pDrwShape")<0||pHtml.indexOf("Rectangle (cadre)")<0)
    throw new Error("panneau de propriétés incomplet pour le rectangle");

  // 4. Export Gerber F.SilkS (.GTO) : 4 segments fermés
  const gto=gerberSilk(0);
  const gbo=gerberSilk(1);
  if(typeof gto!=="string"||typeof gbo!=="string")
    throw new Error("export Gerber silk invalide");
  // Doit contenir les 4 sommets du cadre
  const o=gOrigin();
  const yTop=String(Math.round((o.y-10)*1e6));
  const yBot=String(Math.round((o.y-30)*1e6));
  if(gto.indexOf("X10000000Y"+yTop+"D02*")<0||gto.indexOf("X50000000Y"+yTop+"D01*")<0)
    throw new Error("segment 1 (haut) absent du .GTO");
  if(gto.indexOf("X50000000Y"+yBot+"D01*")<0)
    throw new Error("segment 2 (droit) absent du .GTO");
  if(gto.indexOf("X10000000Y"+yBot+"D01*")<0)
    throw new Error("segment 3 (bas) absent du .GTO");
  if(gto.indexOf("X10000000Y"+yTop+"D01*")<0)
    throw new Error("segment 4 (gauche retour) absent du .GTO");
  if(gbo.indexOf("X10000000")>=0)
    throw new Error("coordonnées F.SilkS trouvées dans .GBO");

  // 5. Rectangle sur B.SilkS (.GBO)
  const dBot={id:S.nextId++,shape:"rect",type:"rect",layer:"silkB",x1:5,y1:5,x2:25,y2:15,width:0.2};
  S.drawings.push(dBot);
  const gbo2=gerberSilk(1);
  if(gbo2.indexOf("X5000000")<0||gbo2.indexOf("X25000000")<0)
    throw new Error("segments B.SilkS absents du .GBO");
});

T("texte libre de sérigraphie : normalisation, hit-test, rotation, miroir bottom et export Gerber",()=>{
  loadDoc({cu:2,drawings:[]},true);
  clearSel();

  // 1. Normalisation
  const nt=normDrawingPcb({shape:"text",layer:"silkT",text:"ANTENNA",size:2.0,rot:90,x1:15,y1:25,width:0.2},0);
  if(!nt||nt.shape!=="text"||nt.text!=="ANTENNA"||nt.size!==2.0||nt.rot!==90||nt.x1!==15||nt.y1!==25)
    throw new Error("normDrawingPcb n'a pas normalisé correctement le texte");

  // Intégration dans docObj et normDoc (aller-retour)
  const doc=normDoc({cu:2,drawings:[nt]});
  if(!doc.drawings||doc.drawings.length!==1||doc.drawings[0].shape!=="text")
    throw new Error("normDoc n'a pas préservé le texte libre");
  loadDoc(doc,true);
  if(S.drawings.length!==1||S.drawings[0].text!=="ANTENNA")
    throw new Error("loadDoc n'a pas chargé le texte");
  const obj=docObj();
  if(!obj.drawings||obj.drawings.length!==1||obj.drawings[0].text!=="ANTENNA")
    throw new Error("docObj n'a pas exporté le texte");

  // 2. Hit-test au centre et rotation
  const d=S.drawings[0];
  const h=hitTest(15,25);
  if(!h||!h.drawing||h.drawing.id!==d.id)
    throw new Error("hitTest a manqué le texte");
  if(!S.sel.drawings)S.sel.drawings=new Set();
  S.sel.drawings.add(d.id);
  rotateSel();
  if(d.rot!==180)throw new Error("rotateSel n'a pas pivoté le texte à 180° : rot="+d.rot);

  // 3. Panneau Propriétés
  buildProps();
  const pHtml=document.getElementById("props").innerHTML;
  if(pHtml.indexOf("pDrwTxt")<0||pHtml.indexOf("Texte de sérigraphie")<0)
    throw new Error("champ de saisie texte absent du panneau propriétés");

  // 4. Export Gerber F.SilkS (.GTO) avec rotation
  const gto=gerberSilk(0);
  const gbo=gerberSilk(1);
  if(typeof gto!=="string"||typeof gbo!=="string")
    throw new Error("export Gerber silk texte invalide");
  // F.SilkS doit contenir des traits D01/D02 générés par textStrokes
  if(gto.indexOf("D01*")<0||gto.indexOf("D02*")<0)
    throw new Error("tracés de police vectorielle absents du .GTO");

  // 5. Bascule sur B.SilkS (miroir automatique)
  flipSel();
  if(d.layer!=="silkB")throw new Error("flipSel n'a pas basculé le texte sur silkB");
  const gboAfter=gerberSilk(1);
  if(gboAfter.indexOf("D01*")<0)
    throw new Error("tracés vectoriels du texte absents du .GBO après flip");
});

T("trous non métallisés (NPTH) autonomes hors empreinte : normalisation, hit-test, déplacement, DRC et perçage Excellon",()=>{
  loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);
  clearSel();

  // 1. Normalisation
  const nh=normHole({x:25.5,y:30.25,d:3.2,locked:false},0);
  if(!nh||nh.x!==25.5||nh.y!==30.25||nh.d!==3.2||nh.locked)
    throw new Error("normHole n'a pas normalisé correctement le trou NPTH");
  // Diamètres bornés
  const hMin=normHole({x:10,y:10,d:0.1},0);
  if(hMin.d<0.4)throw new Error("diamètre min NPTH non respecté");
  const hMax=normHole({x:10,y:10,d:50},0);
  if(hMax.d>30.0)throw new Error("diamètre max NPTH non respecté");

  // Aller-retour docObj & normDoc
  const doc=normDoc({cu:2,holes:[nh]});
  if(!doc.holes||doc.holes.length!==1||doc.holes[0].d!==3.2)
    throw new Error("normDoc n'a pas préservé le trou NPTH");
  loadDoc(doc,true);
  if(S.holes.length!==1||S.holes[0].d!==3.2)
    throw new Error("loadDoc n'a pas chargé le trou NPTH");
  const obj=docObj();
  if(!obj.holes||obj.holes.length!==1||obj.holes[0].d!==3.2)
    throw new Error("docObj n'a pas exporté le trou NPTH");

  // 2. Hit-test, sélection et déplacement
  const h=S.holes[0];
  const hit=hitTest(25.5,30.25);
  if(!hit||!hit.hole||hit.hole.id!==h.id)
    throw new Error("hitTest a manqué le trou NPTH");
  if(!S.sel.holes)S.sel.holes=new Set();
  S.sel.holes.add(h.id);
  if(selHolesPcb().length!==1)throw new Error("selHolesPcb n'a pas retourné le trou sélectionné");

  // Panneau propriétés
  buildProps();
  const pHtml=document.getElementById("props").innerHTML;
  if(pHtml.indexOf("pHoleD")<0||pHtml.indexOf("Trou NPTH")<0)
    throw new Error("panneau de propriétés pour trou NPTH manquant");

  // Copier / coller
  if(!copySelPcb())throw new Error("copie du trou NPTH échouée");
  S.mouse={x:50,y:50};
  pasteClipPcb();
  if(S.holes.length!==2)throw new Error("collage du trou NPTH échoué, total="+S.holes.length);

  // Suppression
  deleteSel();
  if(S.holes.length!==1)throw new Error("suppression du trou NPTH sélectionné échouée");

  // 3. Contrôle DRC
  // a) Trou trop près du bord de carte
  h.x=0.5; h.y=0.5; // Board par défaut 0..100, 0..80, bord=0.4, d=3.2 (r=1.6) -> hors contour
  let errs=runDrc();
  if(!errs.some(e=>e.msg&&e.msg.indexOf("Trou NPTH")>=0&&e.msg.indexOf("hors du contour")>=0))
    throw new Error("DRC n'a pas détecté le trou NPTH trop près du bord");

  // b) Trou à trou trop proche
  h.x=30; h.y=30; h.d=3.0; // r=1.5
  const h2=mkHole(32.8,30,3.0); // r=1.5 -> entraxe 2.8, gap = 2.8 - 3.0 = -0.2 < 0.25
  S.holes.push(h2);
  errs=runDrc();
  if(!errs.some(e=>e.msg&&e.msg.indexOf("NPTH")>=0&&e.msg.indexOf("recouvrent")>=0))
    throw new Error("DRC n'a pas détecté le chevauchement de trous NPTH");
  S.holes.pop();

  // c) Piste cuivre trop proche du perçage NPTH
  S.tracks.push({l:0,x1:25,y1:30,x2:35,y2:30,w:0.5,net:"VCC"});
  errs=runDrc();
  if(!errs.some(e=>e.msg&&e.msg.indexOf("Cuivre trop proche du trou NPTH")>=0))
    throw new Error("DRC n'a pas détecté la piste traversant le trou NPTH");
  S.tracks.pop();

  // 4. Export perçage Excellon *-NPTH.TXT
  h.x=20; h.y=20; h.d=3.2;
  const drillRes=drillFile();
  const drills=drillRes&&drillRes.files;
  if(!Array.isArray(drills))throw new Error("drillFile n'a pas retourné une liste de fichiers");
  const npthFile=drills.find(f=>f.kind==="npth"||(f.name&&f.name.indexOf("-NPTH.TXT")>=0));
  if(!npthFile)throw new Error("Fichier de perçage *-NPTH.TXT non généré par drillFile");
  if(npthFile.text.indexOf("T1C3.200")<0)
    throw new Error("Outil T1C3.200 absent du fichier NPTH : "+npthFile.text);
  if(npthFile.text.indexOf("X20.000Y60.000")<0)
    throw new Error("Coordonnées de perçage NPTH absentes du fichier : "+npthFile.text);

  // Fab archive buildFabFiles
  const fab=buildFabFiles().files;
  if(!fab.some(f=>f.name&&f.name.indexOf("-NPTH.TXT")>=0))
    throw new Error("Archive de fabrication buildFabFiles ne contient pas le fichier *-NPTH.TXT");
});

if(require.main===module)require("./commun.js").fin();
