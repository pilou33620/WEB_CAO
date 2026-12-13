/* =============================================================================
   editeur-pcb/test/essais-import.js
   Banc d'essai de l'éditeur PCB — échappement HTML et import défensif
   (normDoc).
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-import.js
   (ou node editeur-pcb/test/harness.js import).
   ============================================================================= */
"use strict";
const {firstDiff,NET,T,XSS,assertPropre,assertPresent,mpRaz}=require("./commun.js");

/* ==========================================================================
   Échappement HTML : une netlist ou un document .json malveillant
   Le grammaire de la netlist borne les repères (^[A-Za-z_][\w$-]*) mais laisse
   libres la valeur, le boîtier et le nom de net : ce sont eux qu'on éprouve.
   Tout ce qui finit dans innerHTML doit passer par esc().
   ========================================================================== */
const XSS_Q='"><img src=x onerror="pan()">';
T("carte d'impédance à deux lots : chaque lot peint avec son état, le cuivre avant les étiquettes",()=>{
  const vu=essaiLotsZTrace().join();
  if(vu!=="cuivre 1,cuivre 2,valeurs 1,numéro 1,valeurs 2,numéro 2")throw new Error("ordre ou état des lots : "+vu);
});
T("Propriétés : tout ce qui se sélectionne se lit dans le panneau",()=>{
  const saved=serialize();
  try{
    const zA={id:901,face:"dessus",pts:[{x:0,y:0},{x:5,y:0},{x:5,y:5}],hMax:null,nom:"Garde A"};
    const zB={id:902,face:"dessous",pts:[{x:0,y:0},{x:5,y:0},{x:5,y:5}],hMax:2,nom:"Garde B"};
    S.interdits=[zA,zB];
    S.board.cutouts=[[{x:1,y:1},{x:3,y:1},{x:3,y:3}]];
    S.holes=[{id:903,x:1,y:1,d:2.2},{id:904,x:2,y:2,d:3.2}];
    S.drawings=[{id:905,shape:"text",layer:"silkT",text:"LOGO",x1:1,y1:1,x2:1,y2:1,size:1.5,width:0.15},
                {id:906,shape:"line",layer:"silkT",x1:0,y1:0,x2:5,y2:0,width:0.15}];
    const D=boardCutouts()[0], [h1,h2]=S.holes, [d1,d2]=S.drawings, fp=S.fps[0];
    const vu=(...hits)=>{
      clearSel();for(const h of hits)selectHit(h,true);
      buildProps();
      return $("props").innerHTML;
    };
    const attend=(html,...mots)=>{
      if(html.indexOf("Rien de sélectionné")>=0)throw new Error("panneau vide pour "+mots[0]);
      for(const m of mots)if(html.indexOf(m)<0)throw new Error("manque « "+m+" »");
    };
    // seuls : chacun a sa fiche
    attend(vu({interdit:zA}),"Zone interdite","Garde A");
    attend(vu({decoupe:D}),"Découpe de carte");
    attend(vu({hole:h1}),"Trou NPTH");
    attend(vu({drawing:d1}),"LOGO");
    attend(vu({edge:true}));
    // à plusieurs de la même famille, ou mêlés : tous sont dits
    attend(vu({interdit:zA},{interdit:zB}),"Zones interdites · 2","Garde A","Garde B","2 zones interdites");
    attend(vu({hole:h1},{hole:h2}),"Trous NPTH · 2","2 trous");
    attend(vu({drawing:d1},{drawing:d2}),"Dessins et textes · 2","LOGO");
    attend(vu({fp},{interdit:zA},{hole:h1},{decoupe:D},{edge:true}),
      "Empreintes · 1","Zones interdites · 1","Trous NPTH · 1","Découpes de carte · 1",
      "1 découpe de carte","contour de carte",String(fp.ref));
    // une famille homogène se lit sans ligne à choisir
    attend(vu({fp}),String(fp.ref));
    // et le champ commande le groupe (« tous », ouvert d'office sans ligne retenue)
    mpRaz();vu({interdit:zA},{interdit:zB});
    $("mpZiH").value="2.5";$("mpZiH").onchange();
    if(zA.hMax!==2.5||zB.hMax!==2.5)throw new Error("hauteur non appliquée au groupe");
    mpRaz();vu({hole:h1},{hole:h2});
    $("mpHlD").value="99";$("mpHlD").onchange();
    if(h1.d!==30||h2.d!==30)throw new Error("diamètre hors bornes : "+h1.d);
    // ce qui n'existe plus ne se montre pas (annulation, suppression)
    vu({interdit:zA});S.interdits=[];buildProps();
    if($("props").innerHTML.indexOf("Rien de sélectionné")<0)throw new Error("fiche fantôme d'une zone disparue");
  }finally{clearSel();loadDoc(JSON.parse(saved),true);}
});
T("esc() couvre les caractères dangereux",()=>{
  const got=esc('<&>"\'`');
  if(got!=="&lt;&amp;&gt;&quot;&#39;&#96;")throw new Error("échappement : "+got);
});
T("netlist malveillante : panneaux et listes restent propres",()=>{
  const nl="=== Composants ===\n"+
           "    R1      "+XSS+"      <svg onload=pan()>\n\n"+
           "=== Feuille 1 — Principale ===\n\n"+
           'NET "'+XSS+'"\n'+
           "    R1.1\n"+
           "    R1.2\n";
  importNetlist(nl,true);
  if(!S.fps.length)throw new Error("la netlist n'a pas été acceptée : essai vide");
  const fp=S.fps.find(f=>f.ref==="R1");
  if(!fp||fp.value.indexOf("<img")<0)throw new Error("la valeur n'a pas été reprise");
  if(!netTable().some(n=>n.name.indexOf("<img")>=0))
    throw new Error("le nom de net n'a pas été repris");
  reSync();buildLayers();buildTabs();
  S.listTab="comps";buildList();
  assertPropre($("list").innerHTML,"liste des composants");
  assertPresent($("list").innerHTML,"liste des composants");
  S.listTab="nets";buildList();
  assertPropre($("list").innerHTML,"liste des nets");
  assertPresent($("list").innerHTML,"liste des nets");
  runDrc();S.listTab="drc";buildList();
  assertPropre($("list").innerHTML,"liste DRC");
  clearSel();S.sel.fps.add(fp.id);buildProps();
  assertPropre($("props").innerHTML,"propriétés d'empreinte");
  assertPresent($("props").innerHTML,"propriétés d'empreinte");
  clearSel();buildProps();
  assertPropre($("props").innerHTML,"panneau vide");
});
T("document .json trafiqué : les textes libres arrivent échappés",()=>{
  /* repères, valeurs, boîtiers, noms de couche, de classe et de net sont
     libres par nature : normDoc les laisse passer (tronqués), ce sont les
     panneaux qui doivent les échapper. */
  const doc=JSON.parse(serialize());
  doc.cuL=doc.cuL.map(L=>Object.assign({},L,{name:XSS_Q,net:XSS_Q}));
  doc.classes=[{name:XSS_Q,w:0.3,clr:0.25,via:0.8,drill:0.4},
               {name:"Alimentation",w:0.6,clr:0.25,via:0.9,drill:0.45}];
  doc.netClass={};
  doc.netClass[XSS_Q]="Alimentation";
  if(doc.fps&&doc.fps.length){
    doc.fps[0].ref=XSS_Q;doc.fps[0].value=XSS_Q;doc.fps[0].pkg=XSS_Q;
    doc.fps[0].nets={1:XSS_Q};
  }
  if(doc.tracks&&doc.tracks.length)doc.tracks[0].net=XSS_Q;
  if(doc.vias&&doc.vias.length)doc.vias[0].net=XSS_Q;
  loadDoc(doc,true);
  if(S.cuL[0].name.indexOf("<img")<0)throw new Error("nom de couche non repris : essai vide");
  if(S.classes[0].name.indexOf("<img")<0)throw new Error("nom de classe non repris");
  buildLayers();buildTabs();reSync();
  assertPropre($("layers").innerHTML,"empilage");
  assertPresent($("layers").innerHTML,"empilage");
  /* Le nom de classe s'affichait dans le panneau « Règles de tracé » ; il
     s'affiche maintenant dans la fenêtre des règles. On juge le balisage qui
     interpole vraiment du texte du document : le tableau des classes et son
     sélecteur. `assertPropre` refuse toute balise <svg>, or les figures en
     portent une par construction — la figure se juge donc à part, sur la seule
     balise que l'injection produirait. */
  assertPropre(reClassTable()+reClassSel(),"tableau des classes de net");
  assertPresent(reClassTable(),"tableau des classes de net");
  if(figClass().indexOf("<img")>=0)
    throw new Error("figure de classe : balise injectée telle quelle");
  if(figClass().indexOf("&lt;img")<0)
    throw new Error("figure de classe : la charge n'apparaît pas, l'essai ne prouve rien");
  S.listTab="comps";buildList();
  assertPropre($("list").innerHTML,"liste des composants");
  S.listTab="nets";buildList();
  assertPropre($("list").innerHTML,"liste des nets");
  if(S.fps.length){
    clearSel();S.sel.fps.add(S.fps[0].id);buildProps();
    assertPropre($("props").innerHTML,"propriétés d'empreinte");
    assertPresent($("props").innerHTML,"propriétés d'empreinte");
  }
  if(S.tracks.length){
    clearSel();S.sel.tracks.add(S.tracks[0]);buildProps();
    assertPropre($("props").innerHTML,"propriétés de piste");
  }
  if(S.vias.length){
    clearSel();S.sel.vias.add(S.vias[0]);buildProps();
    assertPropre($("props").innerHTML,"propriétés de via");
  }
  clearSel();buildProps();
});

/* ==========================================================================
   Import défensif (normDoc)
   Ce qui n'est pas un texte libre est ramené dans ses bornes dès l'entrée :
   pas de couche inexistante, de largeur négative ni de couleur qui n'en est pas.
   ========================================================================== */
T("import : une couleur de couche qui n'en est pas est refusée",()=>{
  const doc=JSON.parse(serialize());
  doc.cuL[0].color='#123';                 // notation courte : légitime
  doc.cuL[1].color='red; background:url(x)';
  loadDoc(doc,true);
  if(S.cuL[0].color!=="#123")throw new Error("la notation courte devait passer");
  if(!/^#[0-9a-fA-F]{6}$/.test(S.cuL[1].color))
    throw new Error("couleur non reprise en main : "+S.cuL[1].color);
});
T("import : indices de couche, largeurs et diamètres bornés",()=>{
  const doc=JSON.parse(serialize());
  doc.cu=4;
  doc.cuL=[{},{},{},{}];
  doc.tracks=[{l:99,net:"A",w:-3,x1:0,y1:0,x2:10,y2:0},
              {l:1,net:"B",w:0.3,x1:5,y1:5,x2:5,y2:5},      // segment nul
              {l:"2",net:"C",w:"0.4",x1:"0",y1:"1",x2:"9",y2:"1"}];
  doc.vias=[{x:1,y:1,d:-5,drill:99,a:7,b:7,net:"A"}];
  doc.zones=[{id:1,l:50,net:"A",pts:[{x:0,y:0},{x:1,y:0}]},  // 2 sommets
             {id:2,l:1,net:"B",pts:[{x:0,y:0},{x:5,y:0},{x:5,y:5}]}];
  loadDoc(doc,true);
  if(S.tracks.length!==2)throw new Error("2 pistes exploitables attendues, "+S.tracks.length);
  const t0=S.tracks[0];
  if(t0.l<0||t0.l>3)throw new Error("indice de couche hors empilage : "+t0.l);
  if(!(t0.w>0))throw new Error("largeur négative acceptée : "+t0.w);
  const t1=S.tracks[1];
  if(t1.l!==2||Math.abs(t1.w-0.4)>1e-9)
    throw new Error("chaînes numériques mal converties : "+t1.l+" / "+t1.w);
  if(typeof t1.x2!=="number")throw new Error("coordonnée restée en chaîne");
  const v=S.vias[0];
  if(!(v.d>0))throw new Error("diamètre négatif accepté : "+v.d);
  if(!(v.drill<v.d))throw new Error("perçage plus large que le via : "+v.drill+"/"+v.d);
  if(v.a===v.b)throw new Error("un via doit relier deux couches distinctes");
  if(v.a<0||v.b>3)throw new Error("via hors empilage : "+v.a+"→"+v.b);
  if(S.zones.length!==1)throw new Error("la zone à 2 sommets devait être écartée");
});
T("import : identifiants uniques et nextId au-dessus",()=>{
  const doc=JSON.parse(serialize());
  doc.fps=[{ref:"R1",pins:2,id:5},{ref:"R2",pins:2,id:5},{ref:"R3",pins:2,id:"x"}];
  doc.nextId=1;
  loadDoc(doc,true);
  const ids=S.fps.map(f=>f.id);
  if(new Set(ids).size!==ids.length)throw new Error("identifiants en doublon : "+ids);
  if(ids.some(i=>!Number.isInteger(i)||i<1))throw new Error("identifiant non entier : "+ids);
  if(S.nextId<=Math.max(...ids))throw new Error("nextId sous les identifiants existants");
  // la sélection par identifiant retrouve bien l'empreinte
  clearSel();S.sel.fps.add(S.fps[0].id);buildProps();
  if($("props").innerHTML.indexOf("R1")<0)throw new Error("empreinte introuvable par son id");
});
T("import : un document vide ou absurde ne casse rien",()=>{
  loadDoc({},true);
  if(S.cu!==2||S.cuL.length!==2)throw new Error("empilage par défaut attendu");
  if(S.fps.length||S.tracks.length)throw new Error("carte vide attendue");
  if(!S.classes.length)throw new Error("il faut au moins une classe");
  draw();runDrc();buildLayers();reSync();refreshPanels();buildList();
  loadDoc({cu:"beaucoup",cuL:"non",fps:"non",tracks:{},vias:null,zones:0,
           board:"grande",rule:[],classes:[],netClass:"x",active:-4},true);
  if(S.cu<1||S.cu>8)throw new Error("nombre de couches hors bornes : "+S.cu);
  if(S.cuL.length!==S.cu)throw new Error("empilage incohérent");
  if(S.active<0||S.active>=S.cu)throw new Error("couche active hors empilage : "+S.active);
  draw();runDrc();buildLayers();reSync();refreshPanels();buildList();
});
T("import : rattachement de classe orphelin écarté",()=>{
  const doc=JSON.parse(serialize());
  doc.classes=[{name:"Défaut",w:0.3,clr:0.25,via:0.8,drill:0.4},
               {name:"Alimentation",w:0.6,clr:0.25,via:0.9,drill:0.45}];
  doc.netClass={GND:"Alimentation","+5V":"Classe disparue",SIG:"Défaut"};
  loadDoc(doc,true);
  if(S.netClass["GND"]!=="Alimentation")throw new Error("rattachement valide perdu");
  if(S.netClass["+5V"])throw new Error("rattachement orphelin conservé");
  if(S.netClass["SIG"])throw new Error("le rattachement par défaut ne se stocke pas");
  if(classOf("+5V").name!=="Défaut")throw new Error("classe de repli inattendue");
});
T("classes du schéma : celui d'un autre projet ne touche pas la carte, l'application s'annule",()=>{
  S.netClass={};S.netClassAuto={};S.undo.length=0;
  importNetlist(NET,true);
  projOuvrir("carte PIR");
  try{
    const bc=new BroadcastChannel("web_cao_patterns_sync");
    bc.postMessage({type:"netclasses_updated",projet:"autre carte",classes:{"N$2":"RF"}});
    if(S.netClass["N$2"])throw new Error("classe d'un autre projet appliquée");
    bc.postMessage({type:"netclasses_updated",projet:"carte PIR",classes:{"N$2":"RF"}});
    bc.close();
    if(S.netClass["N$2"]!=="RF")throw new Error("classe du même projet non appliquée");
    if(!S.undo.length)throw new Error("pas d'étape Ctrl+Z");
  }finally{sessionStorage.removeItem("web_cao_netclasses");projFermer();S.netClass={};S.netClassAuto={};}
});
T("classes du schéma : une correction faite après coup atteint la carte",()=>{
  S.classes=[{name:"Défaut",w:0.3,clr:0.25,via:0.8,drill:0.4},
             {name:"Alimentation",w:0.6,clr:0.25,via:0.9,drill:0.45}];
  S.netClass={};S.netClassAuto={};
  sessionStorage.setItem("web_cao_netclasses",JSON.stringify({GND:"Masse","N$1":"Horloge","+5V":"Alimentation"}));
  importNetlist(NET,true);
  if(S.netClass["GND"]!=="Masse")throw new Error("GND : "+S.netClass["GND"]);
  if(S.netClass["N$1"]!=="Horloge")throw new Error("N$1 : "+S.netClass["N$1"]);
  const h=S.classes.find(c=>c.name==="Horloge");
  if(!h||h.clr<2*h.w-1e-9)throw new Error("Horloge : isolation 3W attendue");
  // un choix fait dans le PCB
  setNetClass("+5V","Horloge");
  // la correction arrive du schéma, dans un autre onglet
  const bc=new BroadcastChannel("web_cao_patterns_sync");
  bc.postMessage({type:"netclasses_updated",classes:{GND:"Masse","N$1":"Lent","+5V":"Masse","N$2":"RF"}});
  bc.close();
  if(S.netClass["N$1"])throw new Error("Lent = classe par défaut, pas "+S.netClass["N$1"]);
  if(S.netClass["+5V"]!=="Horloge")throw new Error("le choix fait dans le PCB doit rester");
  const rf=classOf("N$2");
  if(rf.name!=="RF"||!(rf.w>0.05&&rf.w<3))throw new Error("RF : "+JSON.stringify(rf));
  // onglet sans schéma : on complète, on ne défait rien
  sessionStorage.removeItem("web_cao_netclasses");
  autoClass();
  if(S.netClass["N$2"]!=="RF")throw new Error("classe du schéma défaite sans schéma");
  // relu depuis un fichier, la provenance tient
  const doc=JSON.parse(serialize());loadDoc(doc,true);
  if(S.netClassAuto["N$2"]!=="RF"||S.netClassAuto["+5V"]===S.netClass["+5V"])
    throw new Error("provenance perdue : "+JSON.stringify(S.netClassAuto));
  // fichier antérieur : tout ce qui est rattaché est réputé venir du schéma
  delete doc.netClassAuto;loadDoc(doc,true);
  if(S.netClassAuto["+5V"]!=="Horloge")throw new Error("migration : "+JSON.stringify(S.netClassAuto));
  S.netClassAuto={};
});
T("classes de net : toutes celles du schéma se choisissent, créées au besoin",()=>{
  S.netClass={};S.netClassAuto={};
  importNetlist(NET,true);
  S.classes=S.classes.filter(c=>c.name==="Défaut"||c.name==="Alimentation");
  const h=classOptionsHtml("Défaut");
  for(const k of ["Horloge","Rapide","RF","Analogique","Antenne","Masse"])
    if(h.indexOf('value="'+k+'"')<0)throw new Error("classe "+k+" absente du menu :\n"+h);
  if(/value="Alimentation"/.test(h))throw new Error("Alimentation existe déjà, pas de doublon");
  const c=poserClasseNet("N$2","Antenne");
  if(c.name!=="Antenne"||S.netClass["N$2"]!=="Antenne")throw new Error("Antenne non créée : "+JSON.stringify(c));
  if(!S.classes.some(x=>x.name==="Antenne"))throw new Error("la classe doit rejoindre la carte");
  if(/value="Antenne"/.test(classOptionsHtml("Antenne")))throw new Error("Antenne proposée deux fois");
  // la liste des nets propose le même menu
  S.listTab="nets";const box=document.createElement("div");listNets(box);
  if(box.innerHTML.indexOf('value="Horloge"')<0)throw new Error("menu de la liste des nets incomplet");
  // « Lent » n'est pas une classe de la carte : c'est Défaut
  poserClasseNet("N$2","Lent");
  if(S.netClass["N$2"])throw new Error("Lent = Défaut : "+S.netClass["N$2"]);
});
T("classes de net : le schéma d'un autre onglet est relu par le projet, sans rien défaire s'il est partiel",()=>{
  S.netClass={};S.netClassAuto={};
  importNetlist(NET,true);
  sessionStorage.removeItem("web_cao_netclasses");
  sessionStorage.removeItem("web_cao_netclasses_partiel");
  projOuvrir("carte PIR");
  const cle="web_cao_netclasses."+projNom();
  try{
    localStorage.setItem(cle,JSON.stringify({classes:{"N$1":"Analogique","N$2":"Horloge"},partiel:false}));
    autoClass();
    if(S.netClass["N$1"]!=="Analogique"||S.netClass["N$2"]!=="Horloge")
      throw new Error("copie du projet non relue : "+JSON.stringify(S.netClass));
    // schéma sans serveur : il ne cite que ses corrections, le reste tient
    localStorage.setItem(cle,JSON.stringify({classes:{"N$1":"RF"},partiel:true}));
    autoClass();
    if(S.netClass["N$1"]!=="RF")throw new Error("correction non appliquée : "+S.netClass["N$1"]);
    if(S.netClass["N$2"]!=="Horloge")throw new Error("classe défaite par un schéma partiel");
    // complet : un net qu'il ne cite plus revient au défaut
    localStorage.setItem(cle,JSON.stringify({classes:{"N$1":"RF"},partiel:false}));
    autoClass();
    if(S.netClass["N$2"])throw new Error("un schéma complet doit défaire : "+S.netClass["N$2"]);
    // la session de l'onglet passe avant la copie du projet
    sessionStorage.setItem("web_cao_netclasses",JSON.stringify({"N$1":"Analogique"}));
    if(schemaPublie().classes["N$1"]!=="Analogique")throw new Error("la session doit primer");
  }finally{
    localStorage.removeItem(cle);
    sessionStorage.removeItem("web_cao_netclasses");
    projFermer();
    S.netClass={};S.netClassAuto={};
  }
});
T("paires du schéma : créées entre nets rapides, une seule fois",()=>{
  S.dpPairs=[];S.dpSchema=[];S.netClass={};S.netClassAuto={};
  importNetlist(NET,true);
  const bc=new BroadcastChannel("web_cao_patterns_sync");
  const envoyer=cl=>bc.postMessage({type:"netclasses_updated",classes:cl,paires:[["N$1","N$2"]]});
  envoyer({"N$1":"Analogique","N$2":"Analogique"});
  if(S.dpPairs.length)throw new Error("paire créée entre nets analogiques");
  envoyer({"N$1":"Rapide","N$2":"Rapide"});
  if(S.dpPairs.length!==1||S.dpPairs[0].p!=="N$1"||S.dpPairs[0].n!=="N$2")
    throw new Error("paire attendue : "+JSON.stringify(S.dpPairs));
  S.dpPairs=[];                                  // supprimée à la main
  envoyer({"N$1":"Horloge","N$2":"Horloge"});
  if(S.dpPairs.length)throw new Error("paire supprimée recréée");
  loadDoc(JSON.parse(serialize()),true);
  if(S.dpSchema.join()!=="N$1|N$2")throw new Error("dpSchema perdu : "+S.dpSchema);
  bc.close();
  sessionStorage.removeItem("web_cao_netclasses");sessionStorage.removeItem("web_cao_paires_diff");
  S.netClassAuto={};S.dpSchema=[];S.netClass={};
});
T("classes d'interface : au menu, créées aux règles de leur famille, vues par la vérification",()=>{
  S.netClass={};S.netClassAuto={};S.dpPairs=[];S.dpSchema=[];
  importNetlist(NET,true);
  const classes=JSON.stringify(S.classes);
  S.classes=S.classes.filter(c=>c.name==="Défaut");
  const h=classOptionsHtml("Défaut");
  for(const k in CLASSES_INTERFACE)
    if(h.indexOf('value="'+k+'"')<0)throw new Error("interface "+k+" absente du menu :\n"+h);
  if(h.indexOf('title="Ethernet 100BASE-TX"')<0)throw new Error("nom long absent du menu :\n"+h);
  // USB HS prend les règles de Rapide, CAN celles de la classe par défaut
  const usb=poserClasseNet("N$1","USB HS"), can=poserClasseNet("N$2","CAN");
  if(usb.name!=="USB HS"||usb.w!==0.25||usb.clr!==0.25)throw new Error("USB HS : "+JSON.stringify(usb));
  if(can.name!=="CAN"||can.w!==defClass().w)throw new Error("CAN : "+JSON.stringify(can));
  // une classe Rapide réglée sur la carte passe devant la table
  S.classes.push({name:"Rapide",w:0.15,clr:0.3,via:0.7,drill:0.35});
  const lvds=poserClasseNet("N$3","LVDS");
  if(lvds.w!==0.15||lvds.clr!==0.3||lvds.via!==0.7||lvds.drill!==0.35)
    throw new Error("LVDS : "+JSON.stringify(lvds));
  const rs=poserClasseNet("N$4","RS-485");      // famille Lent : la classe par défaut, pas Rapide
  if(rs.w!==defClass().w||rs.clr!==defClass().clr)throw new Error("RS-485 : "+JSON.stringify(rs));
  if(/value="USB HS"/.test(classOptionsHtml("USB HS")))throw new Error("USB HS proposée deux fois");
  if(classOptionsHtml("USB HS").indexOf('<option selected title="USB 2.0 High Speed">USB HS</option>')<0)
    throw new Error("nom long absent de la classe de la carte");
  // la vérification de la carte reçoit le nom de l'interface, pas « Lent »
  if(simNaturePcb("N$1")!=="USB HS"||simNaturePcb("N$2")!=="CAN")
    throw new Error("natures : "+simNaturePcb("N$1")+", "+simNaturePcb("N$2"));
  poserClasseNet("N$2","Rapide");
  if(simNaturePcb("N$2")!=="Rapide")throw new Error("Rapide : "+simNaturePcb("N$2"));
  // une paire du schéma : oui entre deux USB HS (famille rapide) et entre deux
  // CAN (même interface, famille lente), non entre deux interfaces lentes différentes
  S.netClass={};S.netClassAuto={};
  const bc=new BroadcastChannel("web_cao_patterns_sync");
  const envoyer=cl=>bc.postMessage({type:"netclasses_updated",classes:cl,paires:[["N$1","N$2"]]});
  try{
    envoyer({"N$1":"CAN","N$2":"RS-485"});
    if(S.dpPairs.length)throw new Error("paire créée entre CAN et RS-485");
    envoyer({"N$1":"CAN","N$2":"CAN"});
    if(S.dpPairs.length!==1)throw new Error("paire CAN attendue : "+JSON.stringify(S.dpPairs));
    S.dpPairs=[];S.dpSchema=[];
    envoyer({"N$1":"USB HS","N$2":"USB HS"});
    if(S.dpPairs.length!==1)throw new Error("paire USB HS attendue : "+JSON.stringify(S.dpPairs));
  }finally{
    bc.close();
    sessionStorage.removeItem("web_cao_netclasses");sessionStorage.removeItem("web_cao_paires_diff");
    S.netClassAuto={};S.dpSchema=[];S.dpPairs=[];S.netClass={};
    S.classes=JSON.parse(classes);
  }
});
T("import : deux classes de même nom sont distinguées",()=>{
  const doc=JSON.parse(serialize());
  doc.classes=[{name:"Défaut",w:0.3,clr:0.25,via:0.8,drill:0.4},
               {name:"Défaut",w:0.9,clr:0.25,via:0.8,drill:0.4}];
  doc.netClass={};
  loadDoc(doc,true);
  const names=S.classes.map(c=>c.name);
  if(new Set(names).size!==names.length)throw new Error("noms en doublon : "+names);
  // sans quoi classOf() renverrait toujours la première et l'autre serait morte
  if(S.classes.length!==2)throw new Error("2 classes attendues, "+S.classes.length);
});
T("import : neutre sur un document produit par l'éditeur",()=>{
  /* loadDoc() sert aussi à annuler/rétablir : la normalisation ne doit RIEN
     changer à un document que l'éditeur a lui-même écrit, sinon chaque Ctrl+Z
     déformerait la carte. */
  /* les essais précédents ont pu renommer les classes : on repart d'un jeu
     connu, sinon le rattachement ci-dessous serait orphelin */
  S.classes=[{name:"Défaut",w:0.3,clr:0.25,via:0.8,drill:0.4},
             {name:"Alimentation",w:0.6,clr:0.25,via:0.9,drill:0.45}];
  S.netClass={};
  importNetlist(NET,true);
  setCuCount(4);
  S.board={x:0,y:0,w:80,h:60,pts:null};
  S.origin={x:2,y:3};S.fabOrigin=true;
  S.fps.forEach((f,i)=>{f.x=10+i*15;f.y=20;f.rot=(i%2)?90:0;f.side=i%2;});
  S.fps[0].refOffX=1.5;S.fps[0].refOffY=-2;
  S.fps[0].pins=2;S.fps[0].nets={1:"GND",2:"+5V",3:"RESTE"};  // clé au-delà de pins
  S.tracks=[{l:0,net:"GND",w:0.35,x1:1,y1:1,x2:20,y2:1},
            {l:2,net:"+5V",w:0.6,x1:2,y1:5,x2:2,y2:30}];
  S.vias=[{x:2,y:5,d:0.8,drill:0.4,a:0,b:3,net:"+5V"}];
  S.zones=[{id:S.nextId++,l:1,net:"GND",pts:boardZonePts()}];
  S.cuts=[{id:S.nextId++,l:1,pts:[{x:5,y:5},{x:15,y:5},{x:15,y:15}]}];
  S.cuL[1].custom=true;S.cuL[1].name="Masse";S.cuL[1].color="#12ab34";
  setNetClass("+5V","Alimentation");
  S.rule.viaFinish="plugged";S.rule.mask=0.06;
  touch();
  const a=docObj();
  loadDoc(JSON.parse(JSON.stringify(a)),true);
  const b=docObj();
  const diff=firstDiff(a,b,"doc");
  if(diff)throw new Error("l'aller-retour a modifié le document : "+diff);
  // et le second aller-retour non plus : la normalisation est idempotente
  loadDoc(JSON.parse(JSON.stringify(b)),true);
  const c=firstDiff(b,docObj(),"doc");
  if(c)throw new Error("second aller-retour instable : "+c);
});

if(require.main===module)require("./commun.js").fin();
