/* =============================================================================
   editeur-pcb/test/essais-empilage.js
   Banc d'essai de l'éditeur PCB — empilage physique et rôles de couche.
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-empilage.js
   (ou node editeur-pcb/test/harness.js empilage).
   ============================================================================= */
"use strict";
const {NET,T}=require("./commun.js");

/* ==========================================================================
   Empilage physique et rôles de couche
   ========================================================================== */
T("empilage physique : les modèles d'usine tombent sur leur épaisseur",()=>{
  for(const pr of STACK_PRESETS){
    setCuCount(pr.n);
    if(!applyPreset(pr))throw new Error("modèle refusé : "+pr.name);
    if(S.stack.cu.length!==pr.n)throw new Error(pr.name+" : "+S.stack.cu.length+" cuivres");
    if(S.stack.di.length!==Math.max(1,pr.n-1))
      throw new Error(pr.name+" : "+S.stack.di.length+" diélectriques");
    const e=Math.abs(stackTotal()-pr.th);
    if(e>0.02)throw new Error(pr.name+" : "+stackTotal()+" mm au lieu de "+pr.th);
    if(stackAsym().length)throw new Error(pr.name+" : modèle asymétrique");
  }
  setCuCount(4);
});
T("empilage physique : le compte de couches l'entraîne",()=>{
  setCuCount(2);
  S.stack.target=1;S.stack.cu[0].t=0.07;stackFit();
  const t0=S.stack.cu[0].t;
  setCuCount(6);
  if(S.stack.cu.length!==6)throw new Error("6 cuivres attendus, "+S.stack.cu.length);
  if(S.stack.di.length!==5)throw new Error("5 diélectriques attendus, "+S.stack.di.length);
  if(Math.abs(S.stack.cu[0].t-t0)>1e-9)throw new Error("le cuivre extérieur devait être gardé");
  if(Math.abs(S.stack.target-1)>1e-9)throw new Error("l'épaisseur visée devait être gardée");
  if(Math.abs(stackTotal()-1)>0.02)
    throw new Error("les diélectriques devaient se répartir : "+stackTotal());
  setCuCount(1);
  if(S.stack.cu.length!==1||S.stack.di.length!==1)
    throw new Error("une simple face garde une âme : "+S.stack.cu.length+"/"+S.stack.di.length);
  if(maskFaces()!==1)throw new Error("une simple face n'a qu'une face vernie");
  setCuCount(4);
});
T("empilage physique : répartir, symétriser",()=>{
  setCuCount(4);applyPreset(presetsFor(4)[0]);
  S.stack.target=2.4;
  if(!stackFit())throw new Error("répartition refusée");
  if(Math.abs(stackTotal()-2.4)>0.02)throw new Error("cible manquée : "+stackTotal());
  if(stackAsym().length)throw new Error("une répartition proportionnelle reste symétrique");
  S.stack.di[0].t=0.4;
  if(!stackAsym().length)throw new Error("l'asymétrie devrait être vue");
  stackMirror();
  if(stackAsym().length)throw new Error("symétrisation ratée");
  // le cuivre à lui seul dépasse la cible : la répartition refuse plutôt que d'inventer
  S.stack.target=0.05;
  if(stackFit())throw new Error("cible inatteignable acceptée");
  S.stack.target=1.6;stackFit();
});
T("empilage physique : perçages et rapport d'aspect",()=>{
  setCuCount(4);applyPreset(presetsFor(4)[0]);
  const lam=stackLam();
  if(Math.abs(stackSpan(0,3)-lam)>1e-9)
    throw new Error("un via traversant fait toute l'épaisseur : "+stackSpan(0,3)+"/"+lam);
  if(!(stackSpan(0,1)<stackSpan(0,3)))throw new Error("un via borgne est plus court");
  S.fps=[];S.vias=[{x:5,y:5,d:0.8,drill:0.4,a:0,b:3,net:"GND"},
                   {x:8,y:5,d:0.5,drill:0.25,a:0,b:1,net:"GND"}];
  touch();
  const a=worstAspect();
  if(!a)throw new Error("aucun rapport d'aspect calculé");
  if(Math.abs(a.ratio-lam/0.4)>1e-6)
    throw new Error("le via traversant devrait être le plus défavorable : "+a.ratio);
  // le panneau Propriétés d'un via rend compte de la longueur percée
  clearSel();S.sel.vias.add(S.vias[1]);buildProps();
  const h=$("props").innerHTML;
  if(h.indexOf("rapport d'aspect")<0)throw new Error("rapport d'aspect absent du via");
  if(h.indexOf(fmt(stackSpan(0,1),3))<0)
    throw new Error("un via borgne devrait annoncer sa longueur percée : "+h);
  clearSel();
  S.vias=[];touch();
  if(worstAspect())throw new Error("sans perçage, pas de rapport d'aspect");
});
T("panneau d'empilage : lignes de coupe et échappement",()=>{
  setCuCount(4);applyPreset(presetsFor(4)[0]);
  const rows=stackRows();
  // sérigraphie, masque, 4 cuivres, 3 diélectriques, masque, sérigraphie
  if(rows.length!==11)throw new Error("11 lignes attendues, "+rows.length);
  if(rows[0].kind!=="silk"||rows[rows.length-1].kind!=="silk")
    throw new Error("la coupe commence et finit par la sérigraphie");
  if(rows[1].kind!=="mask")throw new Error("le masque vient sous la sérigraphie");
  if(rows.filter(r=>r.kind==="cu").length!==4)throw new Error("4 cuivres dans la coupe");
  if(rowT(rows[0])!==0)throw new Error("la sérigraphie ne pèse rien dans l'épaisseur");
  if(Math.abs(rowT(rows[2])-S.stack.cu[0].t)>1e-9)throw new Error("épaisseur de ligne fausse");
  setCuCount(1);
  if(stackRows().filter(r=>r.kind==="mask").length!==1)
    throw new Error("une simple face n'a qu'un masque dans sa coupe");
  if(stackRows().filter(r=>r.kind==="silk").length!==1)
    throw new Error("une simple face n'a qu'une sérigraphie dans sa coupe");
  setCuCount(4);
  S.cuL[1].name='Masse <img src=x onerror="pan()">';S.cuL[1].custom=true;
  S.stack.di[0].mat='FR-4 <script>pan()</script>';
  buildStackup();
  const h=$("stk").innerHTML;
  if(h.indexOf("<img")>=0||h.indexOf("<script")>=0)
    throw new Error("nom de couche ou matière injecté tel quel");
  if(h.indexOf("&lt;img")<0)throw new Error("nom de couche non échappé");
  if(h.indexOf("&lt;script")<0)throw new Error("matière non échappée");
  // une ligne de tableau par élément de la coupe, plus le pied
  if((h.match(/data-r="/g)||[]).length!==stackRows().length)
    throw new Error("le tableau ne compte pas une ligne par élément");
  for(const c of ["Nom","Matière","Rôle","Poids","Dk","Df"])
    if(h.indexOf(">"+c+"<")<0)throw new Error("colonne manquante : "+c);
  if(h.indexOf("Épaisseur totale")<0)throw new Error("total absent du pied de tableau");
  if(h.indexOf(fmt(stackTotal(),3))<0)throw new Error("épaisseur totale non affichée");
  S.cuL[1].name="Inner 1";S.cuL[1].custom=false;S.stack.di[0].mat="FR-4";
});
T("panneau d'empilage : les champs modifient l'empilage et s'annulent",()=>{
  setCuCount(4);applyPreset(presetsFor(4)[0]);
  buildStackup();
  const before=S.stack.cu[0].t;
  // la ligne choisie par défaut est le premier cuivre
  $("skT").value="70";$("skT").onchange();
  if(Math.abs(S.stack.cu[0].t-0.07)>1e-9)
    throw new Error("cuivre non repris : "+S.stack.cu[0].t);
  undo();
  if(Math.abs(S.stack.cu[0].t-before)>1e-9)
    throw new Error("l'annulation n'a pas rendu l'empilage : "+S.stack.cu[0].t);
  // une saisie illisible ne casse rien
  buildStackup();
  $("skT").value="beaucoup";$("skT").onchange();
  if(!(S.stack.cu[0].t>0))throw new Error("épaisseur détruite par une saisie illisible");
  // « autre… » passe par une invite ; le banc la laisse sans réponse
  const t1=S.stack.cu[0].t;
  buildStackup();
  $("skT").value="autre";$("skT").onchange();
  if(Math.abs(S.stack.cu[0].t-t1)>1e-9)
    throw new Error("invite sans réponse : l'épaisseur ne doit pas bouger");
  // une épaisseur hors catalogue reste offerte au choix
  S.stack.cu[0].t=0.025;buildStackup();
  if($("stk").innerHTML.indexOf(">25 µm")<0)
    throw new Error("l'épaisseur en place devrait figurer dans la liste des cuivres");
  // le diélectrique : on choisit sa ligne, puis on l'édite
  const rows=stackRows();
  const k=rows.findIndex(r=>r.kind==="di");
  stkPick("di",rows[k].i);
  $("skDT").value="0.5";$("skDT").onchange();
  if(Math.abs(S.stack.di[0].t-0.5)>1e-9)throw new Error("diélectrique non repris");
  $("skEr").value="3.2";$("skEr").onchange();
  if(Math.abs(S.stack.di[0].er-3.2)>1e-9)throw new Error("εr non repris");
  $("skK").value="film";$("skK").onchange();
  if(S.stack.di[0].k!=="film")throw new Error("rôle du diélectrique non repris");
  $("skK").value="tissu de verre";$("skK").onchange();
  if(S.stack.di[0].k!=="film")throw new Error("rôle inconnu accepté");
  applyPreset(presetsFor(4)[0]);
  stkPick("cu",0);
});
T("panneau d'empilage : cible, finition et couleurs",()=>{
  setCuCount(4);applyPreset(presetsFor(4)[0]);
  S.cuL[1].plane=true;S.cuL[1].net="GND";syncAutoZones();
  S.classes=[{name:"Défaut",w:0.3,clr:0.25,via:0.8,drill:0.4}];
  buildStackup();
  $("skTarget").value="2";$("skTarget").onchange();
  if(Math.abs(S.stack.target-2)>1e-9)throw new Error("cible non reprise");
  $("skFit").onclick();
  if(Math.abs(stackTotal()-2)>0.02)throw new Error("répartition sans effet : "+stackTotal());
  $("skFin").value=FINISHES[2];$("skFin").onchange();
  if(S.stack.finish!==FINISHES[2])throw new Error("finition non reprise");
  $("skFin").value="peinture dorée";$("skFin").onchange();
  if(S.stack.finish!==FINISHES[2])throw new Error("finition inconnue acceptée");
  // couleurs : celle du masque et celle de l'encre s'éditent depuis leur ligne
  stkPick("mask",0);
  $("skMC").value="noir";$("skMC").onchange();
  if(S.stack.maskColor!=="noir")throw new Error("couleur de masque non reprise");
  stkPick("silk",0);
  $("skSC").value="jaune";$("skSC").onchange();
  if(S.stack.silkColor!=="jaune")throw new Error("couleur d'encre non reprise");
  $("skSC").value="rose fluo";$("skSC").onchange();
  if(S.stack.silkColor!=="jaune")throw new Error("couleur inconnue acceptée");
  stkPick("cu",0);
  S.cuL[1].plane=false;S.zones=[];syncAutoZones();
  S.classes=[{name:"Défaut",w:0.3,clr:0.25,via:0.8,drill:0.4},
             {name:"Alimentation",w:0.6,clr:0.25,via:0.9,drill:0.45}];
});
T("rôle d'une couche de cuivre",()=>{
  setCuCount(4);applyPreset(presetsFor(4)[0]);
  S.zones=[];S.cuL.forEach(L=>{L.plane=false;L.net="";L.role="signal";});
  touch();
  if(layerRole(0)!=="signal")throw new Error("rôle par défaut : "+layerRole(0));
  // un plan de masse pose sa zone pleine carte et sert de référence
  if(!setLayerRole(1,"gnd"))throw new Error("rôle refusé");
  if(!S.cuL[1].plane)throw new Error("un plan de masse pose du cuivre plein");
  if(!S.cuL[1].net)throw new Error("un plan sans net : le net par défaut manque");
  if(!S.zones.some(z=>z.auto&&z.l===1))throw new Error("zone pleine carte absente");
  const z=S.zones.find(o=>o.auto&&o.l===1);
  if(z.net!==S.cuL[1].net)throw new Error("la zone du plan devrait porter son net");
  if(z.pts.length!==boardZonePts().length)
    throw new Error("la zone du plan devrait épouser le contour");
  // le net du plan se change sans changer de rôle
  setLayerRole(1,"gnd","+5V");
  if(S.cuL[1].net!=="+5V")throw new Error("net du plan non repris");
  if(layerRole(1)!=="gnd")throw new Error("le rôle a bougé avec le net");
  // repasser en signal retire le cuivre plein
  setLayerRole(1,"signal");
  if(S.cuL[1].plane||S.cuL[1].net)throw new Error("le plan devait être retiré");
  if(S.zones.some(o=>o.auto&&o.l===1))throw new Error("la zone auto devait partir");
  // alimentation et blindage sont des plans, mixte n'en est pas un
  for(const r of ["pwr","shield"]){
    setLayerRole(2,r);
    if(!rolePlane(r)||!S.cuL[2].plane)throw new Error(r+" devrait être un plan");
    if(roleLabel(2).indexOf(CU_ROLE_SHORT[r])<0)
      throw new Error("libellé inattendu : "+roleLabel(2));
  }
  setLayerRole(2,"mixed");
  if(S.cuL[2].plane)throw new Error("une couche mixte ne porte pas de plan pleine carte");
  if(layerRole(2)!=="mixed")throw new Error("le rôle mixte devrait tenir");
  // un rôle inventé est refusé
  if(setLayerRole(2,"antenne"))throw new Error("rôle inconnu accepté");
  if(layerRole(2)!=="mixed")throw new Error("le rôle a été abîmé par un refus");
  S.cuL.forEach((L,i)=>setLayerRole(i,"signal"));
});
T("rôle : le cuivre posé tranche, et le rôle s'annule",()=>{
  setCuCount(4);
  S.zones=[];S.cuL.forEach(L=>{L.plane=false;L.net="";L.role="signal";});touch();
  // rôle qui contredit le cuivre : c'est `plane` qui dit la vérité
  S.cuL[1].role="gnd";
  if(layerRole(1)!=="signal")
    throw new Error("un plan annoncé sans cuivre plein n'est pas un plan : "+layerRole(1));
  // un rôle absent se déduit du couple (cuivre plein, net)
  if(roleFromPlane(true,"GND")!=="gnd")
    throw new Error("du cuivre plein sur un net de masse est un plan de masse");
  if(roleFromPlane(true,"+5V")!=="pwr")
    throw new Error("du cuivre plein sur une alimentation est un plan d'alimentation");
  if(roleFromPlane(false,"GND")!=="signal")
    throw new Error("sans cuivre plein, c'est une couche de signal");
  // aller-retour par le document : la normalisation remet le rôle d'aplomb
  S.cuL[1].role="signal";setLayerRole(1,"pwr","+5V");
  S.cuL[1].role="signal";                  // document trafiqué : rôle incohérent
  loadDoc(JSON.parse(serialize()),true);
  if(layerRole(1)!=="pwr")throw new Error("rôle non reconstruit à la lecture");
  if(!S.cuL[1].plane)throw new Error("le plan a été perdu à la lecture");
  // et il s'annule comme le reste
  setLayerRole(1,"signal");
  push();setLayerRole(1,"gnd");
  const n=S.zones.length;
  undo();
  if(layerRole(1)!=="signal")throw new Error("l'annulation n'a pas rendu le rôle");
  if(S.zones.length>=n)throw new Error("la zone du plan devait disparaître avec lui");
  S.zones=[];S.cuL.forEach(L=>{L.plane=false;L.net="";L.role="signal";});touch();
});
T("panneau d'empilage : le rôle se change depuis la coupe",()=>{
  setCuCount(4);applyPreset(presetsFor(4)[0]);
  S.zones=[];S.cuL.forEach(L=>{L.plane=false;L.net="";L.role="signal";});touch();
  stkPick("cu",2);buildStackup();
  $("skRole").value="pwr";$("skRole").onchange();
  if(layerRole(2)!=="pwr")throw new Error("rôle non repris depuis la coupe");
  if(!S.zones.some(z=>z.auto&&z.l===2))throw new Error("le plan n'a pas posé sa zone");
  $("skNet").value="+5V";$("skNet").onchange();
  if(S.cuL[2].net!=="+5V")throw new Error("net du plan non repris depuis la coupe");
  $("skRole").value="tapisserie";$("skRole").onchange();
  if(layerRole(2)!=="pwr")throw new Error("rôle inconnu accepté par le panneau");
  // la coupe nomme les rôles, et le net du plan n'apparaît que pour un plan
  setLayerRole(1,"gnd");buildStackup();
  let h=$("stk").innerHTML;
  if(h.indexOf(CU_ROLE_SHORT.gnd)<0||h.indexOf(CU_ROLE_SHORT.pwr)<0)
    throw new Error("la coupe devrait nommer les rôles");
  // l'éditeur d'un plan propose son net, celui d'un signal n'en parle pas
  stkPick("cu",1);buildStackup();
  if($("stk").innerHTML.indexOf("Net du plan")<0)
    throw new Error("un plan devrait proposer son net");
  stkPick("cu",0);buildStackup();
  if($("stk").innerHTML.indexOf("Net du plan")>=0)
    throw new Error("une couche de signal n'a pas de net de plan");
  setLayerRole(0,"signal");setLayerRole(1,"signal");setLayerRole(2,"signal");
  buildStackup();
  if($("stk").innerHTML.indexOf("skRole")<0)throw new Error("sélecteur de rôle absent");
  S.zones=[];S.cuL.forEach(L=>{L.plane=false;L.net="";L.role="signal";});touch();
});
T("couches : badges GND et PWR dans les onglets, la liste et sélection directe dans la couche active",()=>{
  setCuCount(4);
  setLayerRole(1, "gnd", "GND");
  setLayerRole(2, "pwr", "+3V3");
  buildTabs();
  buildLayers();
  const tabsH = $("tabs").innerHTML;
  if(tabsH.indexOf("GND") < 0) throw new Error("GND attendu dans les onglets de couche");
  if(tabsH.indexOf("PWR") < 0) throw new Error("PWR attendu dans les onglets de couche");
  const layersH = $("layers").innerHTML;
  if(layersH.indexOf(">GND<") < 0) throw new Error("badge GND attendu dans la liste des couches");
  if(layersH.indexOf(">PWR<") < 0) throw new Error("badge PWR attendu dans la liste des couches");
  // Sélection active sur la couche 2 (pwr)
  S.active = 2;
  buildLayers();
  const actH = $("actLay").innerHTML;
  if(actH.indexOf('id="laRole"') < 0) throw new Error("sélecteur de rôle attendu dans la couche active");
  if(actH.indexOf('id="laNet"') < 0) throw new Error("sélecteur de net attendu dans la couche active pour un plan");
  // Repasser en signal depuis la couche active
  $("laRole").value = "signal";
  $("laRole").onchange();
  if(layerRole(2) !== "signal") throw new Error("changement de rôle depuis la couche active non pris en compte");
  S.zones=[];S.cuL.forEach(L=>{L.plane=false;L.net="";L.role="signal";});touch();
});
T("panneau d'empilage : les boutons sans effet le disent",()=>{
  setCuCount(4);applyPreset(presetsFor(4)[0]);
  buildStackup();
  let h=$("stk").innerHTML;
  // empilage d'usine : sur la cible et symétrique, donc rien à corriger
  if(h.indexOf('id="skFit" disabled')<0)
    throw new Error("« Répartir » devrait être neutralisé sur la cible");
  if(h.indexOf('id="skSym" disabled')<0)
    throw new Error("« Symétriser » devrait être neutralisé sur un empilage symétrique");
  if(h.indexOf("l'empilage tient l'épaisseur commandée")<0)
    throw new Error("l'écart devrait être expliqué");
  if(h.indexOf("il apparaîtra dès qu'un via")<0)
    throw new Error("le rapport d'aspect absent devrait être expliqué");
  // on casse la symétrie et la cible : les deux boutons reprennent du service
  S.stack.di[0].t=0.5;S.stack.target=1.2;touch();
  buildStackup();h=$("stk").innerHTML;
  if(h.indexOf('id="skFit" disabled')>=0)throw new Error("« Répartir » devrait être actif");
  if(h.indexOf('id="skSym" disabled')>=0)throw new Error("« Symétriser » devrait être actif");
  $("skSym").onclick();
  if(stackAsym().length)throw new Error("le bouton n'a pas symétrisé");
  $("skFit").onclick();
  if(Math.abs(stackTotal()-1.2)>0.02)throw new Error("le bouton n'a pas réparti");
  applyPreset(presetsFor(4)[0]);
});
T("traitement des vias : lecture, migration, feuille",()=>{
  setCuCount(4);applyPreset(presetsFor(4)[0]);
  S.rule.viaFinish="filled";
  if(!viaTented())throw new Error("un via bouché et plaqué n'est pas ouvert");
  // un fichier d'avant le traitement porte encore le booléen
  let doc=JSON.parse(serialize());
  delete doc.rule.viaFinish;doc.rule.tented=false;
  loadDoc(doc,true);
  if(S.rule.viaFinish!=="open")throw new Error("migration de tented=false : "+S.rule.viaFinish);
  doc=JSON.parse(serialize());
  delete doc.rule.viaFinish;doc.rule.tented=true;
  loadDoc(doc,true);
  if(S.rule.viaFinish!=="tented")throw new Error("migration de tented=true : "+S.rule.viaFinish);
  // un traitement inventé retombe sur le recouvrement
  doc=JSON.parse(serialize());doc.rule.viaFinish="peinture";
  loadDoc(doc,true);
  if(!VIA_FINISH[S.rule.viaFinish])throw new Error("traitement inventé accepté : "+S.rule.viaFinish);
  // le panneau le propose, la feuille et le LISEZ-MOI le disent
  S.rule.viaFinish="plugged";
  buildStackup();
  const h=$("stk").innerHTML;
  if(h.indexOf("skVia")<0)throw new Error("sélecteur de traitement absent du panneau");
  if(h.indexOf("Bouchés résine")<0)throw new Error("libellé du traitement absent");
  $("skVia").value="filled";$("skVia").onchange();
  if(S.rule.viaFinish!=="filled")throw new Error("traitement non repris par le panneau");
  $("skVia").value="peinture";$("skVia").onchange();
  if(S.rule.viaFinish!=="filled")throw new Error("valeur inconnue acceptée par le panneau");
  S.fps=[];S.tracks=[{l:0,net:"GND",w:0.3,x1:1,y1:1,x2:20,y2:1}];
  S.vias=[{x:5,y:5,d:0.8,drill:0.4,a:0,b:3,net:"GND"}];touch();
  const files=buildFabFiles().files;
  const emp=files.find(x=>x.name==="EMPILAGE.txt").text;
  const rm=files.find(x=>x.name==="LISEZ-MOI.txt").text;
  if(emp.indexOf("bouches et plaques")<0)
    throw new Error("la feuille devrait dire le traitement : "+emp.slice(0,400));
  if(rm.indexOf("IPC-4761")<0)throw new Error("le LISEZ-MOI devrait citer la norme");
  if(emp.indexOf("Vias : 1 traversant")<0)
    throw new Error("la feuille devrait recenser les vias");
  S.rule.viaFinish="tented";
});
T("empilage : nature des vias que le pressage permet",()=>{
  setCuCount(4);applyPreset(presetsFor(4)[0]);
  // 4 couches : prépreg / âme / prépreg
  if(viaBuild(0,3).kind!=="through"||!viaBuild(0,3).ok)
    throw new Error("un via traversant est toujours faisable");
  const bur=viaBuild(1,2);
  if(bur.kind!=="buried"||!bur.ok)
    throw new Error("un via enterré dans une âme se perce avant pressage : "+bur.why);
  const bl=viaBuild(0,1);
  if(bl.kind!=="blind"||!bl.ok)
    throw new Error("un borgne dans le prépreg extérieur passe au laser : "+bl.why);
  if(viaBuild(0,2).ok)throw new Error("un borgne sur deux diélectriques n'est pas gratuit");
  if(viaBuild(1,3).ok)throw new Error("un borgne côté soudure sur deux diélectriques non plus");
  if(!/séquentiel/.test(viaBuild(0,2).why))throw new Error("le pourquoi devrait parler de laminage");
  // l'ordre des couches n'a pas d'importance
  if(JSON.stringify(viaBuild(3,1))!==JSON.stringify(viaBuild(1,3)))
    throw new Error("viaBuild devrait être symétrique");
  // 6 couches : un enterré entre deux prépregs ne tient pas en un pressage
  setCuCount(6);applyPreset(presetsFor(6)[0]);
  if(viaBuild(2,3).ok)throw new Error("pas d'âme entre L3 et L4 : il faut un second pressage");
  if(!viaBuild(1,2).ok)throw new Error("L2→L3 traverse une âme : faisable");
  if(viaBuild(1,4).ok)throw new Error("un enterré sur trois diélectriques n'est pas faisable");
  // recensement
  S.vias=[{x:1,y:1,d:0.8,drill:0.4,a:0,b:5,net:"GND"},
          {x:2,y:1,d:0.6,drill:0.3,a:1,b:2,net:"GND"},
          {x:3,y:1,d:0.6,drill:0.3,a:2,b:3,net:"GND"}];
  touch();
  const c=viaCensus();
  if(c.through!==1||c.buried!==2)throw new Error("recensement faux : "+JSON.stringify(c));
  if(c.seq!==1)throw new Error("un seul via hors pressage unique attendu, "+c.seq);
  setCuCount(4);applyPreset(presetsFor(4)[0]);S.vias=[];touch();
});
T("Règles : repères de pose, sérigraphie, anneaux, points de test, empilage (53-regles-controle.js)",()=>{
  const avant=serialize();
  try{
    S.fps=[];S.vias=[];S.tracks=[];S.zones=[];S.drawings=[];
    const r1=mkFp("R1","","",2);r1.style="chip";r1.x=10;r1.y=10;r1.nets={1:"A",2:"B"};r1.refSize=0.5;
    const r2=mkFp("R2","","",2);r2.style="chip";r2.x=20;r2.y=10;r2.nets={1:"A",2:"B"};
    const tp=mkFp("TP1","","",1);tp.x=30;tp.y=10;tp.nets={1:"A"};
    S.fps.push(r1,r2,tp);
    S.vias.push({x:5,y:5,d:0.4,drill:0.35,a:0,b:S.cu-1,net:"A"},{x:6,y:5,d:0.6,drill:0.3,a:0,b:S.cu-1,net:"A"});
    S.stack.cu[0].t=0.07;touch();
    const r=pcbReglesControler(), de=k=>r.controles.find(c=>c.regle===k).ecarts.join(" | ");
    if(r.ok)throw new Error("des écarts attendus");
    if(!/dessus peuplée : 0 repère/.test(de("C30"))||/dessous/.test(de("C30")))throw new Error("C30 : "+de("C30"));
    if(!/Repère R1 : texte de 0,5 mm/.test(de("C36"))||/R2/.test(de("C36")))throw new Error("C36 : "+de("C36"));
    if(!/^1 via\(s\) Ø 0,4 mm percé 0,35 mm/.test(de("R16")))throw new Error("R16 : "+de("R16"));
    if(!/1 net\(s\) sans point de test \(TP…\) : B\./.test(de("C39")))throw new Error("C39 : "+de("C39"));
    if(!/Cuivres 1 \(0,07 mm\)/.test(de("C7")))throw new Error("C7 : "+de("C7"));
    if(!r.controles.some(c=>c.regle==="R1"))throw new Error("le DRC fait partie du contrôle");
  }finally{loadDoc(JSON.parse(avant),true);}
});
T("DRC : rapport d'aspect et faisabilité des vias",()=>{
  setCuCount(4);applyPreset(presetsFor(4)[0]);
  S.fps=[];S.tracks=[];S.zones=[];S.cuts=[];
  S.cuL.forEach(L=>{L.plane=false;L.net="";L.role="signal";});
  const lam=stackLam();
  const fin=Math.round(lam/(ASPECT_MAX+1)*1000)/1000;   // rapport franchement au-delà
  const moy=Math.round(lam/(ASPECT_WARN+1)*1000)/1000;  // entre l'alerte et la limite
  S.vias=[{x:10,y:10,d:0.5,drill:fin,a:0,b:3,net:"GND"},
          {x:20,y:10,d:0.6,drill:moy,a:0,b:3,net:"GND"},
          {x:30,y:10,d:0.8,drill:0.4,a:0,b:3,net:"GND"},
          {x:40,y:10,d:0.6,drill:0.3,a:0,b:2,net:"GND"}];
  touch();
  const e=runDrc();
  const asp=e.filter(x=>/Rapport d'aspect/.test(x.msg));
  if(asp.length!==2)throw new Error("2 rapports d'aspect signalés attendus, "+asp.length);
  const dur=asp.find(x=>!x.info), mou=asp.find(x=>x.info);
  if(!dur||dur.via!==S.vias[0])throw new Error("le perçage le plus fin devrait être une erreur");
  if(!mou||mou.via!==S.vias[1])throw new Error("l'alerte devrait porter sur le via moyen");
  if(asp.some(x=>x.via===S.vias[2]))throw new Error("un via confortable ne doit rien déclencher");
  // le via fautif voyage avec l'entrée : la liste peut le sélectionner
  clearSel();S.sel.vias.add(dur.via);
  if(!S.sel.vias.has(S.vias[0]))throw new Error("l'entrée ne désigne pas le bon via");
  clearSel();
  const fais=e.filter(x=>/^Via /.test(x.msg));
  if(fais.length!==1)throw new Error("1 via infaisable attendu, "+fais.length);
  if(fais[0].via!==S.vias[3])throw new Error("le borgne sur deux diélectriques devrait être visé");
  if(!fais[0].info)throw new Error("un laminage séquentiel est une remarque, pas une erreur");
  if(!/L1_Top → L3_Inner/.test(fais[0].msg))throw new Error("message : "+fais[0].msg);
  S.vias=[];touch();
});
/* Laminage séquentiel : la séquence de pressages décrite dans l'empilage
   (S.stack.press) remplace l'hypothèse du pressage unique. 6 couches d'usine :
   prépreg / âme / prépreg / âme / prépreg — L2–L5 pressé d'abord, puis la carte. */
T("laminage séquentiel : pressages décrits, vias, DRC et sorties",()=>{
  const save=serialize();
  setCuCount(6);applyPreset(presetsFor(6)[0]);
  S.fps=[];S.tracks=[];S.zones=[];S.cuts=[];S.vias=[];
  const di=S.stack.di;
  // validation : bornes, croisement, âme coupée, carte entière, doublon, chaînes
  const nrm=L=>JSON.stringify(pressNorm(L,6,di));
  if(nrm([{a:1,b:4}])!=='[{"a":1,"b":4}]')throw new Error("L2–L5 valide refusé : "+nrm([{a:1,b:4}]));
  for(const bad of [[{a:-1,b:4}],[{a:1,b:6}],[{a:3,b:3}],[{a:4,b:1}],[{a:1.5,b:4}],
                    [{a:0,b:5}],[{a:2,b:4}],[{a:1,b:3}],[{a:null,b:4}],[null],"x"])
    if(nrm(bad)!=="[]")throw new Error("plage invalide acceptée : "+JSON.stringify(bad)+" → "+nrm(bad));
  if(nrm([{a:"1",b:"4"}])!=='[{"a":1,"b":4}]')throw new Error("chaîne numérique mal lue");
  if(nrm([{a:1,b:4},{a:1,b:4}])!=='[{"a":1,"b":4}]')throw new Error("doublon gardé");
  // 8 couches : P/C/P/C/P/C/P — L2–L5 et L4–L7 se croisent, L2–L5 et L2–L7 s'emboîtent
  const di8=stackDefaults(8).di;
  if(JSON.stringify(pressNorm([{a:1,b:4},{a:3,b:6}],8,di8))!=='[{"a":1,"b":4}]')
    throw new Error("plages croisées acceptées");
  if(JSON.stringify(pressNorm([{a:1,b:6},{a:1,b:4}],8,di8))!=='[{"a":1,"b":4},{"a":1,"b":6}]')
    throw new Error("plages emboîtées : rangées de l'intérieur vers l'extérieur attendues");
  // sans séquence : la règle d'aujourd'hui, une remarque au DRC
  S.vias=[{x:10,y:10,d:0.6,drill:0.3,a:1,b:4,net:"GND"}];touch();
  if(viaBuild(1,4).ok)throw new Error("sans pressage décrit, L2–L5 reste hors d'un pressage unique");
  let f=runDrc().filter(x=>/^Via /.test(x.msg));
  if(f.length!==1||!f[0].info)throw new Error("sans séquence : une remarque attendue");
  // avec la séquence
  S.stack.press=[{a:1,b:4}];touch();
  const bur=viaBuild(1,4);
  if(!bur.ok||bur.kind!=="buried"||!/pressage L2–L5/.test(bur.why))
    throw new Error("L2–L5 se perce après son pressage : "+JSON.stringify(bur));
  const las=viaBuild(0,1);
  if(!las.ok||las.kind!=="blind")throw new Error("L1–L2 au laser : "+las.why);
  if(!viaBuild(1,2).ok)throw new Error("une âme se perce avant pressage");
  if(viaBuild(0,2).ok)throw new Error("L1–L3 : aucun pressage ne le permet");
  if(viaBuild(2,3).ok)throw new Error("L3–L4 : ni âme ni surface de pressage");
  if(!/pressage/.test(viaBuild(0,2).why))throw new Error("le pourquoi doit nommer les pressages");
  if(JSON.stringify(viaBuild(2,0))!==JSON.stringify(viaBuild(0,2)))throw new Error("viaBuild symétrique");
  f=runDrc().filter(x=>/^Via /.test(x.msg));
  if(f.length)throw new Error("L2–L5 pressé : plus rien à signaler, "+f.map(x=>x.msg));
  S.vias.push({x:20,y:10,d:0.6,drill:0.3,a:0,b:2,net:"GND"});touch();
  f=runDrc().filter(x=>/^Via /.test(x.msg));
  if(f.length!==1||f[0].info||f[0].via!==S.vias[1])
    throw new Error("séquence décrite : une erreur sur L1–L3 attendue, "+JSON.stringify(f.map(x=>[x.msg,x.info])));
  // sorties
  const rep=stackReport();
  if(rep.indexOf("Laminage sequentiel, 2 pressages : L2-L5, puis la carte entiere.")<0)
    throw new Error("la feuille d'empilage doit donner la séquence");
  if(rep.indexOf("qu'aucun pressage declare ne permet")<0)throw new Error("feuille : via fautif");
  if(!dfNotesFab({cfg:{}}).some(n=>/2 pressages : L2–L5, puis la carte entière/.test(n.texte)))
    throw new Error("notes Draftsman : séquence absente");
  const md=buildFabFiles().files.find(x=>/MASTER-DRAWING\.pdf$/.test(x.name));
  const txt=Buffer.from(md.data).toString("latin1");
  if(txt.indexOf("2 pressings")<0||txt.indexOf("Lamination sequence: L2-L5, then full board.")<0)
    throw new Error("plan maître : séquence absente");
  if(txt.indexOf("A VALIDER")>=0)throw new Error("plan maître : « A VALIDER » malgré la séquence");
  const lu=[].concat(LECTURE_CAO.pcb.empilage.fn({})).join("\n");
  if(lu.indexOf('2 pressages : L2–L5, puis la carte entière (stack.press [{"a":1,"b":4}])')<0)
    throw new Error("lecture MCP : séquence absente : "+lu);
  // panneau : la liste, retirer puis ajouter, une étape d'annulation chacun
  buildStackup();
  if(!$("skPrX0")||!$("skPrAdd"))throw new Error("liste des pressages absente du panneau");
  $("skPrX0").onclick();
  if(S.stack.press)throw new Error("pressage non retiré");
  undo();
  if(JSON.stringify(S.stack.press)!=='[{"a":1,"b":4}]')throw new Error("annuler doit rendre le pressage");
  buildStackup();
  $("skPrA").value="2";$("skPrB").value="4";$("skPrAdd").onclick();
  if(JSON.stringify(S.stack.press)!=='[{"a":1,"b":4}]')throw new Error("une âme coupée refusée");
  $("skPrA").value="4";$("skPrB").value="1";$("skPrAdd").onclick();
  if(JSON.stringify(S.stack.press)!=='[{"a":1,"b":4}]')throw new Error("doublon refusé");
  // aller-retour du document, plage invalide écartée au chargement
  const doc=JSON.parse(serialize());
  doc.stack.press.push({a:3,b:5},{a:0,b:2});
  loadDoc(doc,true);
  if(JSON.stringify(S.stack.press)!=='[{"a":1,"b":4}]')
    throw new Error("relu : "+JSON.stringify(S.stack.press));
  // changer le nombre de couches : ce qui ne tient plus part
  setCuCount(8);
  if(JSON.stringify(S.stack.press)!=='[{"a":1,"b":4}]')throw new Error("8 couches : L2–L5 tient encore");
  setCuCount(4);
  if(S.stack.press)throw new Error("4 couches : L2–L5 ne tient plus");
  // sans séquence, le document ne l'écrit pas
  if("press" in JSON.parse(serialize()).stack)throw new Error("press écrit sans séquence");
  loadDoc(JSON.parse(save),true);
});
/* Une plage qui n'est qu'une âme n'est pas un pressage : elle comptait pour
   un, et faisait passer la carte en laminage séquentiel. Relue aussi après
   qu'un diélectrique est devenu une âme. */
T("laminage séquentiel : une âme seule n'est pas un pressage",()=>{
  const save=serialize();
  try{
    setCuCount(6);applyPreset(presetsFor(6)[0]);
    const di=S.stack.di;                               // prépreg / âme / prépreg / âme / prépreg
    if(JSON.stringify(pressNorm([{a:1,b:2}],6,di))!=="[]")throw new Error("L2–L3, une âme, accepté comme pressage");
    for(const d of di)d.k="prepreg";
    S.stack.press=[{a:2,b:3}];
    if(pressList().length!==1)throw new Error("L3–L4 dans un prépreg : un pressage");
    di[2].k="core";
    if(pressList().length)throw new Error("L3–L4 devenu une âme : plus un pressage, "+JSON.stringify(pressList()));
  }finally{loadDoc(JSON.parse(save),true);}
});
T("DRC : le rôle annoncé contre le cuivre posé",()=>{
  setCuCount(4);applyPreset(presetsFor(4)[0]);
  S.fps=[];S.tracks=[];S.zones=[];S.vias=[];
  S.cuL.forEach(L=>{L.plane=false;L.net="";L.role="signal";});
  touch();
  if(roleCheck(0))throw new Error("une couche de signal nue ne pose pas de question");
  // un plan qui porte des pistes
  setLayerRole(1,"gnd");
  S.tracks=[{l:1,net:"GND",w:0.3,x1:1,y1:1,x2:20,y2:1}];touch();
  const rc=roleCheck(1);
  if(!rc)throw new Error("un plan qui porte une piste devrait interpeller");
  if(rc.hint.indexOf("Mixte")<0)throw new Error("le conseil devrait proposer « Mixte » : "+rc.hint);
  let e=runDrc().filter(x=>/annoncée/.test(x.msg));
  if(!e.length)throw new Error("le DRC devrait le signaler");
  if(e[0].layer!==1)throw new Error("l'entrée devrait désigner la couche 1");
  if(!e[0].info)throw new Error("c'est une remarque, pas une erreur de règles");
  // le panneau le dit aussi, et marque la ligne du tableau
  stkPick("cu",1);buildStackup();
  const h=$("stk").innerHTML;
  if(h.indexOf("Rôle douteux")<0)throw new Error("l'éditeur devrait signaler le rôle douteux");
  if(h.indexOf("douteux\"")<0&&h.indexOf(" douteux")<0)
    throw new Error("la ligne du tableau devrait être marquée");
  // une couche de signal qui porte une zone pleine carte
  S.tracks=[];setLayerRole(1,"signal");
  S.zones=[{id:S.nextId++,l:1,net:"GND",pts:boardZonePts()}];touch();
  const rc2=roleCheck(1);
  if(!rc2||rc2.msg.indexOf("pleine carte")<0)
    throw new Error("une zone pleine carte sur un signal devrait interpeller");
  // une couche mixte sans aucune zone
  S.zones=[];S.cuL[1].role="mixed";S.cuL[1].plane=false;touch();
  const rc3=roleCheck(1);
  if(!rc3||rc3.hint.indexOf("Signal")<0)
    throw new Error("une mixte sans zone devrait proposer « Signal » : "+JSON.stringify(rc3));
  S.cuL.forEach(L=>{L.plane=false;L.net="";L.role="signal";});
  S.zones=[];S.tracks=[];touch();
});
T("empilage : l'asymétrie est nommée",()=>{
  setCuCount(4);applyPreset(presetsFor(4)[0]);
  if(stackAsym().length)throw new Error("un modèle d'usine est symétrique");
  S.stack.di[0].t=0.5;
  const a=stackAsym();
  if(a.length!==1)throw new Error("une seule paire fautive attendue, "+a.length);
  if(a[0].what!=="di"||a[0].i!==0||a[0].j!==2)
    throw new Error("la paire désignée est fausse : "+JSON.stringify(a[0]));
  const lbl=asymLabel(a[0]);
  if(lbl.indexOf("Diélectrique 1")<0||lbl.indexOf("0.500")<0||lbl.indexOf("3")<0)
    throw new Error("libellé peu utile : "+lbl);
  // le cuivre aussi, et la nature du diélectrique
  S.stack.cu[0].t=0.07;
  S.stack.di[0].t=S.stack.di[2].t;S.stack.di[0].k="film";
  const b=stackAsym();
  if(b.length!==2)throw new Error("cuivre et nature devraient être vus : "+JSON.stringify(b));
  if(!b.some(x=>x.what==="cu"&&/µm/.test(x.a)))throw new Error("le cuivre devrait être en µm");
  if(!b.some(x=>x.what==="di"&&x.a===DI_KIND.film))
    throw new Error("la nature du diélectrique devrait être nommée");
  // le panneau les liste
  buildStackup();
  const h=$("stk").innerHTML;
  if(h.indexOf("Diélectrique 1")<0||h.indexOf("Cuivre 1")<0)
    throw new Error("le panneau devrait nommer les paires fautives");
  applyPreset(presetsFor(4)[0]);
  if(stackAsym().length)throw new Error("le modèle d'usine devrait tout remettre d'aplomb");
});
T("feuille d'empilage dans le dossier de fabrication",()=>{
  setCuCount(4);applyPreset(presetsFor(4)[0]);
  S.cuL[1].plane=true;S.cuL[1].net="GND";syncAutoZones();
  importNetlist(NET,true);
  const files=buildFabFiles().files;
  const f=files.find(x=>x.name==="EMPILAGE.txt");
  if(!f)throw new Error("EMPILAGE.txt absent : "+files.map(x=>x.name).join(" "));
  for(const s of ["feuille d'empilage","Epaisseur visee","Finition du cuivre",
                  "Coupe, de la face composants","Prepreg","Tolerance usuelle",
                  "Serigraphie dessus","Masque dessous"])
    if(f.text.indexOf(s)<0)throw new Error("« "+s+" » absent de la feuille");
  if(f.text.indexOf(CU_ROLE_SHORT.gnd)<0)
    throw new Error("le rôle des couches devrait figurer dans la feuille");
  const rm=files.find(x=>x.name==="LISEZ-MOI.txt");
  if(rm.text.indexOf("EMPILAGE.txt")<0)
    throw new Error("le LISEZ-MOI devrait renvoyer à la feuille d'empilage");
  if(drillFile().files.some(f=>f.text.indexOf("epaisseur du stratifie")<0))
    throw new Error("l'Excellon devrait rappeler l'épaisseur");
  S.cuL[1].plane=false;S.zones=[];syncAutoZones();
});
T("import : empilage physique borné et listes fermées",()=>{
  const doc=JSON.parse(serialize());
  doc.cu=4;doc.cuL=[{},{},{},{}];
  doc.stack={target:-5,finish:"onyx massif",maskT:99,maskEr:0,
             maskColor:"rose fluo; background:url(x)",silkColor:42,
             cu:[{t:-1},{t:"0.0175"},null,{}],
             di:[{k:"béton",t:-2,er:0,df:"x",mat:"   "},{t:0.3},"non"]};
  loadDoc(doc,true);
  const st=S.stack;
  if(st.cu.length!==4)throw new Error("4 cuivres attendus, "+st.cu.length);
  if(st.di.length!==3)throw new Error("3 diélectriques attendus, "+st.di.length);
  if(!(st.target>0))throw new Error("épaisseur visée négative acceptée");
  if(FINISHES.indexOf(st.finish)<0)throw new Error("finition inventée acceptée : "+st.finish);
  if(MASK_COLORS.indexOf(st.maskColor)<0)
    throw new Error("couleur de masque inventée acceptée : "+st.maskColor);
  if(typeof st.silkColor!=="string")throw new Error("couleur de sérigraphie non textuelle");
  if(!(st.cu[0].t>0))throw new Error("cuivre négatif accepté");
  if(Math.abs(st.cu[1].t-0.0175)>1e-9)throw new Error("chaîne numérique mal convertie");
  if(!DI_KIND[st.di[0].k])throw new Error("rôle de diélectrique inventé accepté : "+st.di[0].k);
  if(!(st.di[0].t>0)||!(st.di[0].er>=1))throw new Error("diélectrique hors bornes accepté");
  if(!st.di[0].mat)throw new Error("matière vide acceptée");
  if(!(st.maskEr>=1))throw new Error("εr de vernis hors bornes accepté");
  draw();buildStackup();stackReport();
  // un document sans empilage du tout : celui d'usine
  loadDoc({cu:2},true);
  if(S.stack.cu.length!==2||!(stackTotal()>0))throw new Error("empilage d'usine attendu");
  buildStackup();stackReport();
});

T("le rôle « plan de couche » survit à un annuler",()=>{
  setCuCount(4);
  S.zones=[];S.cuL.forEach(L=>{delete L.plane;delete L.net;});
  S.cuL[3].plane=true;S.cuL[3].net="GND";syncAutoZones();
  const n=S.zones.length;
  push();S.board.w+=5;touch();
  undo();
  if(S.zones.length!==n)
    throw new Error("l'annulation a dupliqué la zone du plan : "+n+" → "+S.zones.length);
  if(!S.cuL[3].plane)throw new Error("le rôle « plan » a été effacé par l'annulation");
  if(S.cuL[3].net!=="GND")throw new Error("le net du plan a été perdu");
  // un fichier V1.0, lui, doit toujours être converti : rôle sans zone auto
  const doc=JSON.parse(serialize());
  doc.zones=doc.zones.filter(z=>!z.auto);
  loadDoc(doc,true);
  if(!S.zones.some(z=>z.l===3&&z.net==="GND"))
    throw new Error("fichier V1.0 : le plan de couche n'a pas été converti en zone");
  if(S.cuL[3].plane)throw new Error("fichier V1.0 : le rôle devait être retiré après conversion");
  S.zones=[];S.cuL.forEach(L=>{delete L.plane;delete L.net;});
  setCuCount(2);touch();
});

if(require.main===module)require("./commun.js").fin();
