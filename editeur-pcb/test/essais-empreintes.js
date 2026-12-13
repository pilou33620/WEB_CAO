/* =============================================================================
   editeur-pcb/test/essais-empreintes.js
   Banc d'essai de l'éditeur PCB — boîtiers nommés, empreintes dessinées à la
   main, bibliothèque, formes de pastille, repère de broche 1.
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-empreintes.js
   (ou node editeur-pcb/test/harness.js empreintes).
   ============================================================================= */
"use strict";
const {realCanvas,firstDiff,sc,NET,T,TA,fpLibRaz,carteVide}=require("./commun.js");

/* ==========================================================================
   Boîtiers nommés (01-core.js) et netlist qui les transporte (02-connectivity.js)
   Le boîtier choisi côté schématique doit décider de l'empreinte : c'est le
   seul lien entre « SOIC-8 » écrit dans la netlist et des pastilles au bon pas.
   ========================================================================== */
T("boîtier reconnu : style, pas et brochage",()=>{
  const cas=[
    ["0603",2,"chip",1.5],
    ["0805",2,"chip",1.9],
    ["SOIC-8",8,"sop",1.27],
    ["DIP-8",8,"dip",2.54],
    ["DIP-40",40,"dip",2.54],
    ["TSSOP-20",20,"sop",0.65],
    ["SOT-23",3,"sop",0.95],
    ["SOT-23-5",5,"sop",0.95],
    ["TO-220",3,"row",2.54],
    ["TO-252 (DPAK)",3,"sop",2.3],       // le surnom entre parenthèses n'est pas un brochage
    ["TQFP-64",64,"quad",0.5],
    ["LQFP-44",44,"quad",0.8],
    ["QFN-32",32,"quad",0.5],
    ["BGA-256",256,"bga",0.8],
    ["sot 23",3,"sop",0.95],             // séparateurs et casse indifférents
    ["QFN32",32,"quad",0.5]
  ];
  for(const [nom,pins,style,pitch] of cas){
    const g=pkgGeom(nom,0);
    if(!g)throw new Error(nom+" : boîtier non reconnu");
    if(g.style!==style)throw new Error(nom+" : style "+g.style+" au lieu de "+style);
    if(g.pins!==pins)throw new Error(nom+" : "+g.pins+" broches au lieu de "+pins);
    if(Math.abs(g.pitch-pitch)>1e-9)throw new Error(nom+" : pas "+g.pitch+" au lieu de "+pitch);
    if(!(g.span>0))throw new Error(nom+" : écartement nul");
  }
  // le SOIC passe en large au delà de 16 broches, le DIP à 32
  if(!(pkgGeom("SOIC-28",0).span>pkgGeom("SOIC-16",0).span))
    throw new Error("SOIC-28 devait être plus large que SOIC-16");
  if(!(pkgGeom("DIP-40",0).span>pkgGeom("DIP-16",0).span))
    throw new Error("DIP-40 devait être plus large que DIP-16");
  // l'écartement d'un boîtier à quatre côtés suit le brochage
  if(!(pkgGeom("TQFP-100",0).span>pkgGeom("TQFP-64",0).span))
    throw new Error("TQFP-100 devait être plus grand que TQFP-64");
});
T("boîtier hors table : rien n'est inventé",()=>{
  for(const nom of ["","SOD-80","XYZ-12","0805X7R","boîtier maison"])
    if(pkgGeom(nom,4))throw new Error("« "+nom+" » n'aurait pas dû être reconnu");
  // repli sur le brochage, comme avant les boîtiers nommés
  const g=fpGeomFor("XYZ-12",8);
  if(g.style!=="dip"||g.pins!==8)throw new Error("repli incorrect : "+JSON.stringify(g));
});
T("boîtier : une broche câblée ne reste jamais sans pastille",()=>{
  const g=pkgGeom("SOIC-8",14);
  if(g.pins!==14)throw new Error("14 broches câblées attendues, "+g.pins);
  if(g.style!=="sop")throw new Error("le style du boîtier devait rester : "+g.style);
  const c=pkgGeom("0603",3);
  if(c.pins!==3)throw new Error("une puce à trois broches câblées : "+c.pins);
});
T("empreinte à quatre côtés : numérotation trigonométrique",()=>{
  const fp=mkFp("U9","","TQFP-32",0);
  if(fp.style!=="quad"||fp.pins!==32)throw new Error("empreinte quad attendue");
  const ps=padsOf(fp);
  if(ps.length!==32)throw new Error("32 pastilles attendues, "+ps.length);
  const at=n=>ps[n-1];
  const sp=fp.span;
  if(Math.abs(at(1).x+sp/2)>1e-9||!(at(1).y<0))throw new Error("broche 1 en haut à gauche");
  if(Math.abs(at(8).x+sp/2)>1e-9||!(at(8).y>0))throw new Error("broche 8 en bas à gauche");
  if(Math.abs(at(9).y-sp/2)>1e-9||!(at(9).x<0))throw new Error("broche 9 en bas à gauche");
  if(Math.abs(at(17).x-sp/2)>1e-9||!(at(17).y>0))throw new Error("broche 17 en bas à droite");
  if(Math.abs(at(25).y+sp/2)>1e-9||!(at(25).x>0))throw new Error("broche 25 en haut à droite");
  const vus=new Set(ps.map(q=>q.x.toFixed(3)+";"+q.y.toFixed(3)));
  if(vus.size!==32)throw new Error("pastilles superposées : "+vus.size+" positions");
  for(const q of ps)
    if(q.drill)throw new Error("un QFP n'a pas de trou traversant");
  // les pastilles des côtés gauche et droit sont couchées, celles du haut et du bas debout
  if(!(at(1).w>at(1).h)||!(at(9).h>at(9).w))throw new Error("pastilles mal orientées");
});
T("empreinte quad : brochage non multiple de quatre",()=>{
  const fp=mkFp("U8","","QFN-14",14);
  fp.style="quad";fp.pins=14;
  const ps=padsOf(fp);
  if(ps.length!==14)throw new Error("14 pastilles attendues, "+ps.length);
  const vus=new Set(ps.map(q=>q.x.toFixed(3)+";"+q.y.toFixed(3)));
  if(vus.size!==14)throw new Error("pastilles superposées");
});
T("empreinte en grille : un BGA tient son pas",()=>{
  const fp=mkFp("U7","","BGA-16",0);
  if(fp.style!=="bga"||fp.pins!==16)throw new Error("grille attendue : "+fp.style+"/"+fp.pins);
  const ps=padsOf(fp);
  if(ps.length!==16)throw new Error("16 billes attendues, "+ps.length);
  const xs=[...new Set(ps.map(q=>q.x.toFixed(3)))].sort();
  if(xs.length!==4)throw new Error("grille 4×4 attendue, "+xs.length+" colonnes");
  const d=Math.abs(+xs[1]-+xs[0]);
  if(Math.abs(d-fp.pitch)>1e-9)throw new Error("pas de la grille : "+d);
});
T("SOT-23 et SOT-23-5 : les pattes sur la grille du boîtier",()=>{
  const at=(ps,n)=>{const q=ps.find(p=>p.n===n);return q.x.toFixed(3)+","+q.y.toFixed(3);};
  /* SOT-23-5 : 1-2-3 à gauche, la 4 en face de la 3, la 5 en face de la 1,
     rien au milieu à droite */
  const u=padsOf(mkFp("U1","","SOT-23-5",0));
  const attendu={1:"-1.300,-0.950",2:"-1.300,0.000",3:"-1.300,0.950",
                 4:"1.300,0.950",5:"1.300,-0.950"};
  if(u.length!==5)throw new Error("5 pastilles attendues, "+u.length);
  for(const n in attendu)
    if(at(u,+n)!==attendu[n])throw new Error("SOT-23-5 broche "+n+" en "+at(u,+n)+" au lieu de "+attendu[n]);
  // même boîtier écrit autrement
  if(at(padsOf(mkFp("U2","","SOT23-5",0)),4)!==attendu[4])throw new Error("« SOT23-5 » devait donner le même brochage");
  /* SOT-23 : broches 1 et 2 à 1,9 mm l'une de l'autre, la 3 au milieu d'en face */
  const q=padsOf(mkFp("Q1","","SOT-23",0));
  if(at(q,1)!=="-1.300,-0.950"||at(q,2)!=="-1.300,0.950"||at(q,3)!=="1.300,0.000")
    throw new Error("SOT-23 : "+[1,2,3].map(n=>at(q,n)).join(" / "));
  // un brochage annoncé différent retombe sur le calcul, sans perdre de broche
  const g=pkgGeom("SOT-23-8",0);
  if(g.pads||g.pins!==8)throw new Error("SOT-23-8 : "+JSON.stringify(g));
  /* une carte dessinée avant la correction (pastilles calculées) se voit
     proposer de reposer l'empreinte, et le bouton la remet d'aplomb */
  const old=mkFp("U3","","SOT-23-5",0);
  delete old.pads;delete old.body;delete old.lib;
  if(!/pPkgApply/.test(pkgNote(old)))throw new Error("le bouton « Reposer l'empreinte » devait paraître");
  applyPkgGeom(old);
  if(at(padsOf(old),5)!==attendu[5])throw new Error("empreinte non reposée : "+at(padsOf(old),5));
});
T("deux rangées : la rangée impaire est recentrée",()=>{
  const q=mkFp("Q1","","SOT-23",0);
  const ps=padsOf(q);
  if(ps.length!==3)throw new Error("3 pastilles attendues, "+ps.length);
  if(Math.abs(ps[2].y)>1e-9)throw new Error("la broche 3 d'un SOT-23 est dans l'axe : "+ps[2].y);
  if(Math.abs(ps[0].y+ps[1].y)>1e-9)throw new Error("broches 1 et 2 dissymétriques");
  if(!(ps[0].x<0&&ps[2].x>0))throw new Error("les deux rangées sont de part et d'autre");
  // brochage pair : rien ne change par rapport aux DIP d'avant, la broche 8
  // reste en face de la 1 et la 5 en face de la 4
  const u=mkFp("U1","","DIP-8",8), pu=padsOf(u);
  if(Math.abs(pu[7].y-pu[0].y)>1e-9||Math.abs(pu[4].y-pu[3].y)>1e-9)
    throw new Error("un DIP-8 doit rester face à face : "+pu.map(q=>q.y).join(" "));
});
T("netlist : le boîtier survit à une valeur absente",()=>{
  // format courant : « — » tient la colonne de la valeur
  const a=parseCompLine("    J1      —                 DIP-8");
  if(a.pkg!=="DIP-8"||a.value!=="")throw new Error("colonnes mal relues : "+JSON.stringify(a));
  // format d'avant : la colonne vide laissait les deux champs collés
  const b=parseCompLine("    J1                        DIP-8");
  if(b.pkg!=="DIP-8"||b.value!=="")throw new Error("ancienne netlist : "+JSON.stringify(b));
  // valeur seule, sans boîtier : elle reste une valeur
  const c=parseCompLine("    R1      10k               —      f2");
  if(c.value!=="10k"||c.pkg!=="")throw new Error("valeur seule : "+JSON.stringify(c));
  const d=parseCompLine("    R2      10k               0603   f3");
  if(d.value!=="10k"||d.pkg!=="0603")throw new Error("trois colonnes : "+JSON.stringify(d));
  // le numéro de feuille n'est pas un boîtier
  if(parseCompLine("    C1      100n              f1").pkg)
    throw new Error("« f1 » n'est pas un boîtier");
  if(parseCompLine("    ; repère  valeur  boîtier")===null){}   // les titres sont écartés en amont
});
T("import netlist : le boîtier pose l'empreinte",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();touch();
  importNetlist(`=== Composants ===
    R1      10k               0603
    U1      MCP6001           SOT-23-5
    U2      STM32F030         TQFP-48
    J1      —                 DIP-8
    U3      —                 XYZ-99

=== Feuille 1 — Principale ===
NET "N$1"
    R1.1
    U1.1
NET "N$2"
    U2.1
    J1.2
    U3.3
`,true);
  const f=r=>S.fps.find(x=>x.ref===r);
  if(S.fps.length!==5)throw new Error("5 empreintes attendues, "+S.fps.length);
  if(f("R1").style!=="chip"||Math.abs(f("R1").span-1.5)>1e-9)
    throw new Error("R1 devait arriver en puce 0603 : "+JSON.stringify(f("R1")));
  if(f("U1").style!=="sop"||f("U1").pins!==5)
    throw new Error("U1 devait arriver en SOT-23-5 : "+JSON.stringify(f("U1")));
  if(f("U2").style!=="quad"||f("U2").pins!==48)
    throw new Error("U2 devait arriver en TQFP-48 : "+JSON.stringify(f("U2")));
  // valeur absente : le boîtier passe quand même, et c'est bien un DIP
  if(f("J1").pkg!=="DIP-8"||f("J1").style!=="dip"||f("J1").pins!==8)
    throw new Error("J1 a perdu son boîtier : "+JSON.stringify(f("J1")));
  if(f("J1").value)throw new Error("le tiret n'est pas une valeur : "+f("J1").value);
  // boîtier inconnu : repli sur le brochage, et le nom est conservé tel quel
  if(f("U3").pkg!=="XYZ-99"||f("U3").style!=="row")
    throw new Error("U3 : repli attendu sur le brochage : "+JSON.stringify(f("U3")));
  // les nets sont bien accrochés aux pastilles créées par le boîtier
  if(f("U2").nets[1]!=="N$2")throw new Error("U2.1 devait porter N$2");
  if(padsOf(f("U2")).length!==48)throw new Error("48 pastilles attendues sur U2");
});
T("réimport : boîtier inchangé, réglages manuels conservés",()=>{
  const u=S.fps.find(x=>x.ref==="U1");
  u.x=12;u.y=8;u.pitch=1.1;u.span=3.4;u.rot=90;
  const res=applyNetlist(`=== Composants ===
    U1      MCP6001           SOT-23-5

=== Feuille 1 — Principale ===
NET "N$1"
    U1.1
`,false);
  if(res.repkg)throw new Error("aucun boîtier n'a changé : "+res.repkg+" refonte(s)");
  const v=S.fps.find(x=>x.ref==="U1");
  if(v.x!==12||v.y!==8||v.rot!==90)throw new Error("l'empreinte a bougé");
  if(Math.abs(v.pitch-1.1)>1e-9||Math.abs(v.span-3.4)>1e-9)
    throw new Error("les cotes retouchées à la main devaient rester : "+v.pitch+"/"+v.span);
});
T("réimport : boîtier changé au schéma, empreinte refaite",()=>{
  const before=S.fps.find(x=>x.ref==="U1");
  before.x=12;before.y=8;
  const res=applyNetlist(`=== Composants ===
    U1      MCP6001           MSOP-8

=== Feuille 1 — Principale ===
NET "N$1"
    U1.1
`,false);
  if(res.repkg!==1)throw new Error("une refonte attendue, "+res.repkg);
  const u=S.fps.find(x=>x.ref==="U1");
  if(u.pkg!=="MSOP-8"||u.pins!==8)throw new Error("U1 devait passer en MSOP-8 : "+JSON.stringify(u));
  if(Math.abs(u.pitch-0.65)>1e-9)throw new Error("pas du MSOP : "+u.pitch);
  if(u.x!==12||u.y!==8)throw new Error("changer de boîtier ne déplace pas l'empreinte");
});
T("panneau Propriétés : saisir un boîtier repose l'empreinte",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();touch();
  const fp=mkFp("U1","","",8);
  fp.x=20;fp.y=20;fp.nets={1:"GND",8:"+5V"};
  S.fps.push(fp);S.sel.fps.add(fp.id);touch();
  buildProps();
  const inp=$("pPkg");
  if(!inp)throw new Error("champ Boîtier absent du panneau");
  inp.value="TSSOP-8";inp.onchange();
  if(fp.style!=="sop"||Math.abs(fp.pitch-0.65)>1e-9)
    throw new Error("l'empreinte devait suivre le boîtier saisi : "+JSON.stringify(fp));
  // brochage câblé respecté : une broche 8 tenue par un net garde sa pastille
  inp.value="SOT-23";inp.onchange();
  if(fp.pins<8)throw new Error("les broches câblées devaient tenir : "+fp.pins);
  // boîtier hors table : la géométrie reste telle quelle
  const avant=JSON.stringify([fp.style,fp.pitch,fp.span,fp.pins]);
  inp.value="boîtier maison";inp.onchange();
  if(JSON.stringify([fp.style,fp.pitch,fp.span,fp.pins])!==avant)
    throw new Error("un boîtier inconnu ne doit rien changer");
  if(fp.pkg!=="boîtier maison")throw new Error("le nom saisi doit être conservé");
});
T("document : les styles quad et bga se relisent",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();touch();
  const a=mkFp("U1","","TQFP-32",0), b=mkFp("U2","","BGA-16",0);
  a.x=10;a.y=10;b.x=30;b.y=20;
  S.fps.push(a,b);touch();
  const doc=normDoc(JSON.parse(JSON.stringify(docObj())));
  const ra=doc.fps.find(f=>f.ref==="U1"), rb=doc.fps.find(f=>f.ref==="U2");
  if(ra.style!=="quad"||ra.pins!==32)throw new Error("style quad perdu : "+JSON.stringify(ra));
  if(rb.style!=="bga"||rb.pins!==16)throw new Error("style bga perdu : "+JSON.stringify(rb));
  if(Math.abs(ra.pitch-0.8)>1e-9)throw new Error("pas du TQFP-32 perdu : "+ra.pitch);
  // un style inventé retombe sur le brochage, comme les autres champs
  if(normDoc({fps:[{ref:"U3",pins:8,style:"quadrifoglio"}]}).fps[0].style!=="dip")
    throw new Error("un style inconnu doit retomber sur le brochage");
});

/* netlist de réimport : U1 change de boîtier au schéma et gagne une broche 10 */
const NET_MANUEL = [
  "=== Composants ===",
  "    U1      NE555             MSOP-8",
  "",
  "=== Feuille 1 — Principale ===",
  'NET "N$1"',
  "    U1.10",
  ""].join("\n");

/* =============================================================================
   Empreintes dessinées à la main
   ============================================================================= */
/* Figer une empreinte ne doit rien changer à l'œil : c'est le même cuivre, au
   micron près, seulement décrit autrement. Sans cela, passer en dessin manuel
   déplacerait le cuivre déjà routé. */
T("figer une empreinte ne déplace pas une pastille",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();touch();
  const fp=mkFp("U1","","DIP-8",8);
  fp.x=30;fp.y=25;S.fps.push(fp);touch();
  const avant=JSON.stringify(padsOf(fp)), bAvant=JSON.stringify(bodyOf(fp));
  if(fpFree(fp))throw new Error("une empreinte neuve est calculée");
  if(!fpFreeze(fp))throw new Error("le figeage devait avoir lieu");
  if(!fpFree(fp))throw new Error("l'empreinte devait passer en liste explicite");
  if(JSON.stringify(padsOf(fp))!==avant)
    throw new Error("les pastilles ont bougé :\n"+avant+"\n"+JSON.stringify(padsOf(fp)));
  if(JSON.stringify(bodyOf(fp))!==bAvant)throw new Error("le contour a bougé");
  if(fpFreeze(fp))throw new Error("figer deux fois ne fait rien de plus");
});
T("retoucher la position d'une pastille fait passer l'empreinte en dessin à la main",()=>{
  S.fps=[];clearSel();touch();
  const fp=mkFp("U1","","SOIC-8",8);
  S.fps.push(fp);touch();
  const avant=padsOf(fp);
  fpSetPad(fp,0,"x",-4);fpSetPad(fp,0,"y",-3);
  if(!fpFree(fp))throw new Error("le premier déplacement fige l'empreinte");
  const apres=padsOf(fp);
  if(apres[0].x!==-4||apres[0].y!==-3)
    throw new Error("pastille 1 mal posée : "+JSON.stringify(apres[0]));
  for(let i=1;i<apres.length;i++)
    if(apres[i].x!==avant[i].x||apres[i].y!==avant[i].y)
      throw new Error("la pastille "+apres[i].n+" n'avait pas à bouger");
  /* les cotes génériques ne commandent plus : le pas ne redessine rien */
  const fige=JSON.stringify(padsOf(fp));
  fp.pitch=5;
  if(JSON.stringify(padsOf(fp))!==fige)
    throw new Error("le pas ne doit plus rien commander sur une empreinte libre");
});
T("pastille : dimensions, forme et perçage bornés",()=>{
  S.fps=[];clearSel();touch();
  const fp=mkFp("J1","","",4);
  S.fps.push(fp);touch();
  fpSetPad(fp,0,"w",1.6);fpSetPad(fp,0,"h",1.6);fpSetPad(fp,0,"shape","circ");
  fpSetPad(fp,0,"drill",9);
  const q=padsOf(fp)[0];
  if(q.shape!=="circ")throw new Error("forme non prise : "+q.shape);
  if(q.drill>q.w-0.049)
    throw new Error("un perçage plus large que la pastille ne laisse pas de cuivre : "+
      q.drill+" pour "+q.w);
  fpSetPad(fp,0,"w",0.5);
  if(padsOf(fp)[0].drill>0.451)
    throw new Error("retailler la pastille doit recaler le perçage : "+padsOf(fp)[0].drill);
  fpSetPad(fp,0,"w",-3);
  if(padsOf(fp)[0].w<0.05)throw new Error("une pastille garde une largeur positive");
  if(fpSetPad(fp,0,"couleur","rouge"))throw new Error("champ inconnu : rien à faire");
});
T("nombre de pastilles : ajout à la suite, retrait par la fin",()=>{
  S.fps=[];clearSel();touch();
  const fp=mkFp("J1","","",4);
  S.fps.push(fp);touch();
  fpFreeze(fp);
  const avant=padsOf(fp).map(q=>[q.x,q.y].join()).join(" ");
  fpSetPins(fp,6);
  const ps=padsOf(fp);
  if(ps.length!==6)throw new Error("6 pastilles attendues, "+ps.length);
  if(ps.map(q=>[q.x,q.y].join()).slice(0,4).join(" ")!==avant)
    throw new Error("les pastilles déjà placées n'avaient pas à bouger");
  if(ps[4].n!==5||ps[5].n!==6)throw new Error("les nouvelles se numérotent à la suite");
  fpSetPins(fp,3);
  if(padsOf(fp).length!==3)throw new Error("3 pastilles attendues après retrait");
  if(fp.pins!==3)throw new Error("le brochage suit : "+fp.pins);
});
T("retour au calcul : le boîtier reprend la main",()=>{
  S.fps=[];clearSel();touch();
  const fp=mkFp("U1","","TSSOP-8",8);
  S.fps.push(fp);touch();
  const attendu=JSON.stringify(padsOf(fp));
  fpSetPad(fp,0,"x",-9);fpSetPad(fp,0,"y",-9);
  fpSetBody(fp,{x1:-9,y1:-9,x2:9,y2:9});
  if(!fpGeneric(fp))throw new Error("le retour au calcul devait avoir lieu");
  if(fpFree(fp)||fp.body)throw new Error("ni pastilles ni contour ne doivent rester");
  if(JSON.stringify(padsOf(fp))!==attendu)
    throw new Error("le TSSOP-8 devait être reposé à l'identique");
  if(fpGeneric(fp))throw new Error("une empreinte déjà calculée n'a rien à rendre");
});
T("contour de sérigraphie imposé puis rendu au calcul",()=>{
  S.fps=[];clearSel();touch();
  const fp=mkFp("U1","","DIP-8",8);
  S.fps.push(fp);touch();
  const auto=JSON.stringify(fpAutoBody(fp));
  fpSetBody(fp,{x1:2,y1:2,x2:-6,y2:-4});             // coins dans le désordre
  const b=bodyOf(fp);
  if(b.x1!==-6||b.y1!==-4||b.x2!==2||b.y2!==2)
    throw new Error("le rectangle devait être remis d'aplomb : "+JSON.stringify(b));
  if(JSON.stringify(fpAutoBody(fp))!==auto)
    throw new Error("le contour automatique ne dépend pas du contour imposé");
  fpSetBody(fp,{x1:0,y1:0,x2:0,y2:0});
  const d=bodyOf(fp);
  if(d.x2-d.x1<0.1||d.y2-d.y1<0.1)throw new Error("un contour plat n'est pas un contour");
  fpSetBody(fp,null);
  if(JSON.stringify(bodyOf(fp))!==auto)throw new Error("le calcul devait reprendre la main");
});
T("pastilles superposées : le DRC les compte",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();touch();
  const fp=mkFp("U1","","",2);
  fp.x=40;fp.y=30;fp.nets={1:"GND",2:"+5V"};
  S.fps.push(fp);
  fpFreeze(fp);
  fpSetPad(fp,1,"x",padsOf(fp)[0].x);                // la pastille 2 sur la 1
  fpSetPad(fp,1,"y",padsOf(fp)[0].y);
  touch();
  if(!runDrc().some(e=>/superpos/.test(e.msg)))
    throw new Error("deux nets superposés sont un court-circuit : le DRC doit le dire");
  /* mêmes pastilles, même net : c'est un choix de dessin, pas un défaut */
  fp.nets={1:"GND",2:"GND"};touch();
  if(runDrc().some(e=>/superpos/.test(e.msg)))
    throw new Error("deux pastilles d'un même net peuvent se recouvrir");
});
T("document : une empreinte dessinée fait l'aller-retour sans rien perdre",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();touch();
  const fp=mkFp("U1","NE555","DIP-8",8);
  fp.x=20;fp.y=15;fp.nets={1:"GND",8:"+5V"};
  S.fps.push(fp);
  fpFreeze(fp);
  fpSetPad(fp,0,"x",-3.81);fpSetPad(fp,0,"y",-4.5);
  fpSetPad(fp,0,"shape","circ");
  fpSetPad(fp,0,"drill",0.8);
  fpSetBody(fp,{x1:-4,y1:-5,x2:4,y2:5});
  touch();
  const doc=docObj();
  const d=firstDiff(JSON.parse(JSON.stringify(doc)),
                    normDoc(JSON.parse(JSON.stringify(doc))),"doc");
  if(d)throw new Error("la relecture a changé le document : "+d);
  /* fichier retouché à la main : le brochage se relit sur les pastilles */
  const bricole=normDoc({fps:[{ref:"U9",pins:2,
    pads:[{n:1,x:0,y:0,w:1,h:1},{n:7,x:2,y:0,w:1,h:1},{x:"nulle part"}]}]});
  if(bricole.fps[0].pins!==7)
    throw new Error("sept broches attendues d'après les pastilles : "+bricole.fps[0].pins);
  if(bricole.fps[0].pads.length!==2)
    throw new Error("la pastille sans centre devait être écartée");
  const vide=normDoc({fps:[{ref:"U9",pins:8,pads:[]}]}).fps[0];
  if(!vide.pads||vide.pads.length||vide.pins!==0)
    throw new Error("une liste vide est une empreinte sans cuivre, sans pastille calculée");
});
T("empreinte dessinée : ni le boîtier ni la netlist ne la refont",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();touch();
  const fp=mkFp("U1","","DIP-8",8);
  fp.x=20;fp.y=15;S.fps.push(fp);touch();
  fpSetPad(fp,0,"x",-5);fpSetPad(fp,0,"y",-5);
  const dessin=JSON.stringify(padsOf(fp));
  if(applyPkgGeom(fp))throw new Error("le boîtier ne doit pas refaire un dessin manuel");
  const res=applyNetlist(NET_MANUEL,false);
  if(res.repkg)throw new Error("aucune refonte ne doit être annoncée : "+res.repkg);
  const u=S.fps.find(f=>f.ref==="U1");
  if(u.pkg!=="MSOP-8")throw new Error("le nom du boîtier suit le schéma");
  const apres=JSON.parse(dessin), maintenant=padsOf(u);
  for(const q of apres){
    const r=maintenant.find(x=>x.n===q.n);
    if(!r||r.x!==q.x||r.y!==q.y)throw new Error("la pastille "+q.n+" a bougé");
  }
  /* une broche câblée au-delà du dessin reçoit une pastille : rien de ce que
     porte la netlist ne peut rester sans cuivre */
  if(u.pins<10)throw new Error("la broche 10 câblée doit avoir sa pastille : "+u.pins);
  if(!padsOf(u).some(q=>q.n===10))throw new Error("pastille 10 absente");
});

/* =============================================================================
   Bibliothèque d'empreintes
   ============================================================================= */
/* La LIB du serveur, simulée : liste, lecture, écriture et effacement de
   lib_empreinte_pcb/. Une entrée illisible et un ancien stockage du
   navigateur vérifient la lecture défensive et la reprise unique. */
TA("mise à jour LIB : le miroir FPLIB est relu, pas seulement le cache (points ouverts, T10)",async()=>{
  fpLibRaz();
  const avant=global.fetch;
  const neuf={format:"pcbfp-1",name:"RJ45-MAJ",pkg:"RJ45-MAJ",pins:1,style:"row",
    pads:[{n:1,x:0,y:0,w:1.5,h:1.5,shape:"circ",drill:0.9}],holes:[{x:0,y:3,d:3.25}]};
  const rep=o=>Promise.resolve({ok:true,status:200,text:()=>Promise.resolve(JSON.stringify(o))});
  global.fetch=(url,opt)=>{
    if(!String(url).startsWith("/api/lib/"))return avant(url,opt);
    return rep({data:neuf});
  };
  try{
    FPLIB["RJ45-MAJ"]=normFpDef({name:"RJ45-MAJ",pkg:"RJ45-MAJ",pins:1,style:"row"});   // l'ancienne définition, sans trous
    FPLIB_FICHIER["RJ45-MAJ"]="RJ45-MAJ.json";
    await pcbAppliquerMajLib("RJ45-MAJ");
    await PCB_LIB_ALERTE.relu;
    const d=fpLibPourBoitier("RJ45-MAJ");
    if(!d||!d.holes||d.holes.length!==1)throw new Error("FPLIB non relu après la mise à jour : "+JSON.stringify(d));
  }finally{global.fetch=avant;fpLibRaz();}
});
TA("bibliothèque : lue dans la LIB, écrite dans la LIB, plus dans le navigateur",async()=>{
  fpLibRaz();
  const disque={"0402.json":{format:"pcbfp-1",name:"0402",pins:2,style:"chip",pitch:0.95,span:0.95},
                "casse.json":{name:"",pins:"beaucoup"}};
  const appels=[];
  const avant=global.fetch;
  const rep=o=>Promise.resolve({ok:true,status:200,text:()=>Promise.resolve(JSON.stringify(o))});
  global.fetch=(url,opt)=>{
    const m=(opt&&opt.method)||"GET";       // URL est simulé par dom-stub : lecture à la main
    if(!String(url).startsWith("/api/lib/"))return avant(url,opt);   // profils & co : hors sujet
    if(String(url).split("?")[0]==="/api/lib/fichiers")return rep({pcb:Object.keys(disque)});
    const nom=decodeURIComponent((String(url).match(/nom=([^&]*)/)||[])[1]||"");
    if(m==="GET")return rep({data:disque[nom]});
    const corps=opt.body?JSON.parse(opt.body):{};
    appels.push(m+" "+(corps.nom||nom));
    if(m==="PUT")disque[corps.nom]=corps.data;else delete disque[nom];
    return rep({ok:true});
  };
  localStorage.setItem(FPLIB_KEY,JSON.stringify({"DIP-8 maison":{name:"DIP-8 maison",pins:8,style:"dip"}}));
  try{
    if(!await fpLibCharger())throw new Error("la LIB devait se charger");
    const noms=Object.keys(FPLIB).sort().join();
    if(noms!=="0402,DIP-8 maison")throw new Error("bibliothèque : "+noms);
    if(appels.join()!=="PUT DIP-8 maison.json")throw new Error("reprise : "+appels);
    if(localStorage.getItem(FPLIB_KEY))throw new Error("l'ancien stockage devait être effacé");
    if(disque["DIP-8 maison.json"].format!=="pcbfp-1")throw new Error("format du fichier écrit");
  }finally{global.fetch=avant;fpLibRaz();localStorage.removeItem(FPLIB_KEY);}
});
T("bibliothèque : appliquer une empreinte de la LIB",()=>{
  fpLibRaz();
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();touch();
  const src=mkFp("U1","","DIP-8",8);
  src.x=20;src.y=15;S.fps.push(src);
  fpSetPad(src,0,"x",-6);fpSetPad(src,0,"y",-6);
  fpSetPad(src,0,"drill",0.9);
  FPLIB["DIP-8 maison"]=normFpDef({name:"DIP-8 maison",pins:8,style:"dip",pads:fpFree(src).map(padClone)});
  const cible=mkFp("U2","LM358","SOIC-8",8);
  cible.x=60;cible.y=40;cible.rot=90;cible.side=1;cible.nets={1:"GND",8:"+5V"};
  S.fps.push(cible);touch();
  if(!fpApplyDef(cible,fpLibGet("DIP-8 maison")))throw new Error("application refusée");
  const forme=ps=>JSON.stringify(ps.map(q=>[q.n,q.x,q.y,q.w,q.h,q.shape,q.drill]));
  if(forme(padsOf(cible))!==forme(padsOf(src)))
    throw new Error("le cuivre devait être le même");
  if(cible.ref!=="U2"||cible.value!=="LM358"||cible.pkg!=="SOIC-8")
    throw new Error("le repère, la valeur et le boîtier appartiennent à la carte");
  if(cible.x!==60||cible.y!==40||cible.rot!==90||cible.side!==1)
    throw new Error("la position et la face ne bougent pas");
  if(padsOf(cible).find(q=>q.n===8).net!=="+5V")throw new Error("les nets devaient rester");
  /* une définition calculée (sans pastilles) rend la cible au calcul */
  const d2=normFpDef({name:"0805 large",pkg:"0805",pins:2,style:"chip",pitch:2,span:2});
  if(!fpApplyDef(cible,d2))throw new Error("application de l'empreinte calculée refusée");
  if(fpFree(cible))throw new Error("elle devait rendre la cible au calcul");
  if(cible.style!=="chip")throw new Error("style attendu chip : "+cible.style);
  if(cible.pins<8)throw new Error("les broches câblées font plancher : "+cible.pins);
  fpLibRaz();
});
T("trous NPTH d'empreinte : lus, posés sur la carte, relus (M1-1, M1-2)",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.holes=[];clearSel();touch();
  const def=normFpDef({name:"RJ45 essai",pins:2,style:"row",pads:[
    {n:1,x:-1,y:0,w:1.5,h:1.5,shape:"sharp",drill:0.9},{n:2,x:1,y:0,w:1.5,h:1.5,shape:"circ",drill:0.9}],
    holes:[{x:-5.7,y:3.05,d:3.25},{x:5.7,y:3.05,d:3.25},{x:"?",y:0,d:1},null,{x:0,y:-4,d:99}]});
  if(!def.holes||def.holes.length!==3)throw new Error("trois trous exploitables attendus : "+JSON.stringify(def.holes));
  if(def.holes[2].d!==30)throw new Error("Ø hors bornes non ramené : "+def.holes[2].d);
  const fp=mkFp("J1","","RJ45",2);fp.x=40;fp.y=30;S.fps.push(fp);
  if(!fpApplyDef(fp,def))throw new Error("application refusée");
  if(JSON.stringify(fp.holes)!==JSON.stringify([{x:-5.7,y:3.05,d:3.25},{x:5.7,y:3.05,d:3.25},{x:0,y:-4,d:30}]))
    throw new Error("trous posés : "+JSON.stringify(fp.holes));
  const relu=normDoc(JSON.parse(JSON.stringify(docObj())));
  if(JSON.stringify(relu.fps[0].holes)!==JSON.stringify(fp.holes))
    throw new Error("aller-retour du fichier de carte : "+JSON.stringify(relu.fps[0].holes));
  /* une définition sans trous retire ceux de l'empreinte, et ne laisse aucune clé */
  if(!fpApplyDef(fp,normFpDef({name:"RJ45 nu",pins:2,style:"row"})))throw new Error("seconde application refusée");
  if("holes" in fp)throw new Error("les trous devaient partir avec l'ancienne définition");
  const sans=normFpDef({name:"SOIC",pins:8,style:"sop"});
  if("holes" in sans)throw new Error("une définition sans trous ne doit pas gagner de clé holes");
  S.fps=[];touch();
});
T("trous NPTH d'empreinte : en coordonnées monde et dans le fichier NPTH (M1-3, M1-4)",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();
  const carte=mkHole(20,20,3.2);S.holes=[carte];touch();
  /* sans trou d'empreinte : la liste est S.holes, mêmes objets, même ordre */
  const seuls=trousMonde();
  if(seuls.length!==1||seuls[0]!==carte)throw new Error("S.holes seul attendu tel quel");
  const npth0=drillFile().files.find(f=>f.kind==="npth").text;
  const fp=mkFp("J1","","RJ45",2);fp.x=40;fp.y=30;fp.rot=90;
  fp.holes=[{x:-5.7,y:3.05,d:3.25}];S.fps.push(fp);touch();
  const w=trousMonde();
  if(w.length!==2||w[0]!==carte)throw new Error("le trou de carte d'abord : "+JSON.stringify(w));
  const t=w[1];
  if(t.fp!==fp||t.i!==0||t.d!==3.25)throw new Error("origine du trou d'empreinte perdue");
  if(Math.abs(t.x-36.95)>1e-9||Math.abs(t.y-24.3)>1e-9)throw new Error("face dessus, 90° : "+t.x+", "+t.y);
  fp.side=1;touch();
  const u=trousMonde()[1];
  if(Math.abs(u.x-36.95)>1e-9||Math.abs(u.y-35.7)>1e-9)throw new Error("face dessous, 90° : "+u.x+", "+u.y);
  const o=gOrigin(), npth=drillFile().files.find(f=>f.kind==="npth").text;
  if(npth.indexOf("T2C3.250")<0||npth.indexOf("X"+fmt(36.95-o.x,3)+"Y"+fmt(o.y-35.7,3))<0)
    throw new Error("trou d'empreinte absent du fichier NPTH :\n"+npth);
  /* et la carte rendue à son état d'avant sort le même fichier, à la date près */
  S.fps=[];touch();
  const sansDate=s=>s.replace(/^; \d{4}-.*$/m,"");
  if(sansDate(drillFile().files.find(f=>f.kind==="npth").text)!==sansDate(npth0))
    throw new Error("sans trou d'empreinte, le fichier NPTH doit rester le même");
  S.holes=[];touch();
});
T("trous NPTH d'empreinte : dessinés et jugés face au fabricant (M1-4)",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.holes=[];clearSel();
  const fp=mkFp("H1","","MECA",1);fp.x=12;fp.y=8;fp.holes=[{x:1,y:0,d:0.45}];S.fps.push(fp);touch();
  const arcs=[];
  const c=new Proxy({},{get:(_,k)=>k==="arc"?(x,y,r)=>arcs.push([x,y,r]):()=>{},set:()=>true});
  drawHoles(c);
  if(!arcs.some(a=>Math.abs(a[0]-13)<1e-9&&Math.abs(a[1]-8)<1e-9&&Math.abs(a[2]-0.225)<1e-9))
    throw new Error("trou d'empreinte non dessiné à sa place monde : "+JSON.stringify(arcs));
  const it=pcbAuditBoardAgainstMfg(pcbGetMfgProfile("jlcpcb")).find(i=>i.label==="Trou NPTH min");
  if(!it||it.ok||it.val!=="0.45 mm")throw new Error("Ø 0,45 d'empreinte devait être jugé trop petit : "+JSON.stringify(it));
  S.fps=[];touch();
});
T("trous NPTH d'empreinte : contrôlés comme des trous de carte (M1-5)",()=>{
  loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);clearSel();
  const def={name:"J essai",pins:2,style:"row",pads:[
    {n:1,x:-1,y:0,w:1.5,h:1.5,shape:"sharp",drill:0.9},{n:2,x:1,y:0,w:1.5,h:1.5,shape:"circ",drill:0.9}]};
  const fp=mkFp("J1","","J",2);fp.x=30;fp.y=30;S.fps.push(fp);
  fpApplyDef(fp,Object.assign({},def,{holes:[{x:0,y:3,d:1},{x:-1,y:1.35,d:1}]}));touch();
  const pres=(mot,x,y)=>runDrc().some(e=>e.msg&&e.msg.indexOf(mot)>=0&&Math.abs(e.x-x)<1.5&&Math.abs(e.y-y)<1.5);
  /* le trou (-1 ; 1,35) est à 0,1 mm de la pastille 1 de sa propre empreinte : voulu par la fiche */
  if(pres("trou NPTH",29,31.35)||pres("Trou NPTH",29,31.35))throw new Error("trou à 0,1 mm d'une pastille de sa propre empreinte : ne doit pas être signalé");
  S.tracks.push({l:0,x1:25,y1:33.7,x2:35,y2:33.7,w:0.25,net:"VCC"});touch();
  if(!pres("Cuivre trop proche du trou NPTH",30,33))throw new Error("piste trop près d'un trou d'empreinte non signalée");
  S.tracks=[];
  const voisin=mkFp("J2","","J",2);voisin.x=31;voisin.y=34.1;S.fps.push(voisin);
  fpApplyDef(voisin,def);touch();
  if(!pres("trop proche du trou NPTH",30,33))throw new Error("pastille d'une autre empreinte trop près non signalée");
  S.fps.pop();
  /* l'écart entre perçages est une contrainte de fabrication, pas un choix de la
     fiche : un trou à 0,1 mm du perçage d'une broche de sa propre empreinte reste signalé */
  fpApplyDef(fp,Object.assign({},def,{holes:[{x:-1,y:1.05,d:1.1}]}));touch();
  if(!pres("trop proche du perçage",29,31))throw new Error("perçage à perçage dans la même empreinte : doit rester signalé");
  /* recouvrement d'une pastille de sa propre empreinte : toujours une faute */
  fpApplyDef(fp,Object.assign({},def,{holes:[{x:-1,y:1.0,d:1}]}));touch();
  if(!pres("trop proche du trou NPTH",29,31))throw new Error("trou qui recouvre une pastille de son empreinte : doit être signalé");
  /* posé sur un trou de carte : recouvrement */
  fpApplyDef(fp,Object.assign({},def,{holes:[{x:0,y:3,d:1}]}));
  S.holes=[mkHole(30,33,1)];touch();
  if(!pres("Trous NPTH qui se recouvrent",30,33))throw new Error("trou d'empreinte sur un trou de carte : recouvrement non signalé");
  loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);
});
T("trous NPTH : la zone de cuivre les dégage, trou de carte comme trou d'empreinte (D4)",()=>{
  loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);clearSel();
  S.zones=[{id:S.nextId++,l:0,net:"GND",pts:[{x:5,y:5},{x:60,y:5},{x:60,y:50},{x:5,y:50}]}];touch();
  const clr=classOf("GND").clr, ap=d=>"C,"+fmt(d+2*clr,4);
  if(gerberCopper(0).indexOf(ap(3.25))>=0)throw new Error("aucun trou : aucun dégagement attendu");
  const fp=mkFp("J1","","J",1);fp.x=30;fp.y=25;fp.holes=[{x:0,y:0,d:3.25}];S.fps.push(fp);
  S.holes=[mkHole(15,15,2.2)];touch();
  try{
    const g=gerberCopper(0);
    if(g.indexOf(ap(3.25))<0)throw new Error("trou d'empreinte non dégagé dans la zone :\n"+g.slice(0,600));
    if(g.indexOf(ap(2.2))<0)throw new Error("trou de carte non dégagé dans la zone");
    /* un trou hors de toute zone ne dégage rien */
    S.zones=[];touch();
    if(gerberCopper(0).indexOf(ap(3.25))>=0)throw new Error("sans zone, pas de dégagement");
  }finally{loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);}
});
T("trous NPTH d'empreinte : suivent l'empreinte de la LIB par tous les chemins, et partent avec elle",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.holes=[];clearSel();touch();
  const def={name:"RJ45-ESSAI",pins:2,style:"row",pads:[
    {n:1,x:-1,y:0,w:1.5,h:1.5,shape:"sharp",drill:0.9},{n:2,x:1,y:0,w:1.5,h:1.5,shape:"circ",drill:0.9}],
    holes:[{x:-5.7,y:3.05,d:3.25},{x:"?",y:0,d:1}]};
  const attendu=JSON.stringify([{x:-5.7,y:3.05,d:3.25}]);
  PCB_LIB_CACHE.set(pkgKey("RJ45-ESSAI"),def);
  try{
    /* application d'une empreinte de la LIB (import, explorateur, mise à jour) */
    const a=mkFp("J1","","SOIC-8",8);S.fps.push(a);
    pcbAppliquerDefEmpreinte(a,"RJ45-ESSAI",def);
    if(JSON.stringify(a.holes)!==attendu)throw new Error("pcbAppliquerDefEmpreinte : "+JSON.stringify(a.holes));
    /* boîtier tiré du cache de la LIB (mkFp, changement de boîtier) */
    const b=mkFp("J2","","RJ45-ESSAI",2);
    if(JSON.stringify(b.holes)!==attendu)throw new Error("mkFp depuis la LIB : "+JSON.stringify(b.holes));
    /* vers un boîtier calculé sans pastilles, la forme dessinée reste — ses trous aussi */
    b.pkg="SOIC-8";applyPkgGeom(b);
    if(JSON.stringify(b.holes)!==attendu)throw new Error("forme gardée : ses trous devaient rester");
    /* vers un boîtier qui refait les pastilles, la forme change : les trous partent */
    b.pkg="SOT-23";applyPkgGeom(b);
    if("holes" in b)throw new Error("changement de boîtier : les trous de l'ancienne empreinte devaient partir");
    const c=mkFp("J3","","RJ45-ESSAI",2);S.fps.push(c);c.pkg="BOITIER-INCONNU";
    fpGeneric(c);
    if("holes" in c)throw new Error("retour au générique : les trous devaient partir");
    pcbAppliquerDefEmpreinte(a,"SOIC-NU",{name:"SOIC-NU",pins:8,style:"sop",pads:[{n:1,x:0,y:0,w:1,h:1,shape:"rect",drill:0}]});
    if("holes" in a)throw new Error("une empreinte LIB sans trous retire les anciens");
  }finally{PCB_LIB_CACHE.delete(pkgKey("RJ45-ESSAI"));S.fps=[];touch();}
});
T("trous NPTH : îlots, IPC-2581 et ECO suivent le dégagement et l'empreinte (revue M1)",()=>{
  loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);clearSel();
  const smd={name:"PAD-ESSAI",pins:1,style:"chip",pads:[{n:1,x:0,y:0,w:1,h:1,shape:"rect",drill:0}]};
  for(const [r,x] of [["P1",10],["P2",40]]){const p=mkFp(r,"","PAD",1);p.x=x;p.y=22;fpApplyDef(p,smd);p.nets={1:"GND"};S.fps.push(p);}
  S.zones=[{id:S.nextId++,l:0,net:"GND",pts:[{x:5,y:20},{x:45,y:20},{x:45,y:24},{x:5,y:24}]}];touch();
  const ilots=()=>runDrc().some(e=>e.msg&&/Zone GND .* îlots/.test(e.msg));
  /* le masque des îlots demande un vrai canevas (module canvas de Node) */
  if(realCanvas&&ilots())throw new Error("bande pleine : un seul îlot attendu");
  const date={date:"2026-10-16T00:00:00Z"}, x0=ipc2581Document(date).xml;
  S.holes=[mkHole(25,22,4.4)];touch();   // dégagement 4,9 mm : coupe franchement la bande de 4 mm
  try{
    if(realCanvas&&!ilots())throw new Error("le dégagement du trou coupe la bande : deux îlots attendus");
    if(ipc2581Document(date).xml===x0)throw new Error("IPC-2581 : la zone doit se dégager autour du trou, comme au Gerber");
  }finally{S.holes=[];S.zones=[];touch();}
  /* ECO « boîtier » : une empreinte calculée qui passe à un boîtier de la LIB en prend les trous */
  const def={name:"RJ45-ECO",pins:2,style:"row",pads:[{n:1,x:-1,y:0,w:1.5,h:1.5,shape:"sharp",drill:0.9},
    {n:2,x:1,y:0,w:1.5,h:1.5,shape:"circ",drill:0.9}],holes:[{x:0,y:3,d:3.25}]};
  PCB_LIB_CACHE.set(pkgKey("RJ45-ECO"),def);
  try{
    const j=mkFp("J1","","HDR",2);j.x=30;j.y=40;S.fps.push(j);touch();
    pcbAppliquerEco([{type:"BOITIER",active:true,ref:"J1",newPkg:"RJ45-ECO",newPins:2}]);
    if(JSON.stringify(j.holes)!==JSON.stringify([{x:0,y:3,d:3.25}]))throw new Error("ECO boîtier : trous "+JSON.stringify(j.holes));
  }finally{PCB_LIB_CACHE.delete(pkgKey("RJ45-ECO"));loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);}
});
T("perçages oblongs : lus, gardés, passés au monde (M2-1)",()=>{
  loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);clearSel();
  const memeAxe=(a,p,q,msg)=>{
    const ok=(u,v)=>Math.abs(u[0]-v[0])<1e-6&&Math.abs(u[1]-v[1])<1e-6;
    const A=[a.x1,a.y1],B=[a.x2,a.y2];
    if(!((ok(A,p)&&ok(B,q))||(ok(A,q)&&ok(B,p))))throw new Error(msg+" : "+JSON.stringify(a));
  };
  const def=normFpDef({name:"FENTE",pins:1,style:"row",
    pads:[{n:1,x:0,y:0,w:2,h:1,shape:"oval",drill:0.6,slot:1.6},{n:2,x:5,y:0,w:1,h:1,shape:"circ",drill:0.6,slot:0.5}],
    holes:[{x:0,y:3,d:1,w:3,rot:30},{x:0,y:-3,d:1,w:0.8}]});
  if(def.pads[0].slot!==1.6)throw new Error("slot perdu à la lecture");
  if("slot" in def.pads[1])throw new Error("slot plus court que le perçage : la pastille reste ronde");
  if(def.holes[0].w!==3||def.holes[0].rot!==30)throw new Error("trou oblong perdu : "+JSON.stringify(def.holes[0]));
  if("w" in def.holes[1]||"rot" in def.holes[1])throw new Error("w ≤ d : le trou reste rond, sans clé");
  if(padClone(def.pads[0]).slot!==1.6)throw new Error("padClone perd la fente");
  const fp=mkFp("J1","","FENTE",2);fp.x=0;fp.y=0;fpApplyDef(fp,def);S.fps.push(fp);touch();
  memeAxe(axePercage(padsWorld(fp)[0]),[-0.5,0],[0.5,0],"fente à 0°");
  const rond=axePercage(padsWorld(fp)[1]);
  if(rond.x1!==rond.x2||rond.y1!==rond.y2||rond.d!==0.6)throw new Error("perçage rond : un point : "+JSON.stringify(rond));
  fp.rot=90;touch();
  memeAxe(axePercage(padsWorld(fp)[0]),[0,-0.5],[0,0.5],"fente à 90°");
  /* trou oblong d'empreinte : rot local 30°, empreinte en (40 ; 30) à 90° → 120°, face dessous → 60° */
  fp.x=40;fp.y=30;touch();
  const bout=deg=>{const a=deg*Math.PI/180;return [[37+Math.cos(a),30+Math.sin(a)],[37-Math.cos(a),30-Math.sin(a)]];};
  let t=trousMonde().find(h=>h.fp===fp&&h.i===0);
  memeAxe(axePercage(t),...bout(120),"trou oblong, face dessus à 90°");
  fp.side=1;touch();
  t=trousMonde().find(h=>h.fp===fp&&h.i===0);
  memeAxe(axePercage(t),...bout(60),"trou oblong, face dessous à 90°");
  /* trou de carte oblong : aller-retour du document */
  S.holes=[normHole({x:10,y:10,d:1.2,w:4,rot:45},0)];
  const relu=normDoc(JSON.parse(JSON.stringify(docObj()))).holes[0];
  if(relu.w!==4||relu.rot!==45)throw new Error("trou de carte oblong relu : "+JSON.stringify(relu));
  if("w" in normHole({x:1,y:1,d:3.2},0))throw new Error("trou de carte rond : aucune clé w");
  loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);
});
T("perçages oblongs : contrôlés sur leur vraie forme, et face au fabricant (M2-4)",()=>{
  loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);clearSel();
  const pres=(mot,x,y,r)=>runDrc().some(e=>e.msg&&e.msg.indexOf(mot)>=0&&Math.abs(e.x-x)<(r||2)&&Math.abs(e.y-y)<(r||2));
  try{
  /* fente NPTH de 28 à 32 en x : loin de son centre, près de son bout */
  S.holes=[normHole({x:30,y:30,d:1,w:5,rot:0},0)];
  S.tracks=[{l:0,x1:32.6,y1:25,x2:32.6,y2:35,w:0.25,net:"VCC"}];touch();
  if(!pres("Cuivre trop proche du trou NPTH",30,30,3))throw new Error("piste au bout de la fente NPTH non signalée");
  S.tracks=[];
  S.vias=[{x:32.8,y:30,d:0.6,drill:0.3,a:0,b:1,net:"VCC"}];touch();
  if(!pres("trop proche du perçage de via",31,30,3))throw new Error("via au bout de la fente NPTH non signalé");
  S.vias=[];S.holes=[];
  /* fente métallisée de pastille : axe de 49,1 à 50,9 */
  const fp=mkFp("J1","","FENTE",1);fp.x=50;fp.y=30;S.fps.push(fp);
  fpApplyDef(fp,{name:"FENTE",pins:1,style:"row",pads:[{n:1,x:0,y:0,w:3,h:1.2,shape:"oval",drill:0.6,slot:2.4}]});
  /* un via près du bout de la fente touche d'abord l'anneau de cuivre : c'est
     l'isolation qui le signale, le trou à trou n'est jamais seul en cause */
  S.vias=[{x:51.45,y:30,d:0.5,drill:0.3,a:0,b:1,net:""}];touch();
  if(!pres("Isolation via/pastille",51.45,30,1))throw new Error("via sur l'anneau d'une fente : isolation non signalée");
  S.vias=[];touch();
  /* audit : largeur, allongement, anneau de la fente métallisée ; largeur de la fente NPTH */
  fpApplyDef(fp,{name:"FENTE",pins:1,style:"row",pads:[{n:1,x:0,y:0,w:1.0,h:0.9,shape:"oval",drill:0.4,slot:0.7}]});
  S.holes=[normHole({x:20,y:20,d:0.8,w:2.5,rot:90},0)];touch();
  const A=pcbAuditBoardAgainstMfg(pcbGetMfgProfile("jlcpcb")), it=l=>A.find(i=>i.label===l);
  for(const l of ["Fente métallisée min","Allongement des fentes métallisées","Anneau des fentes min","Fente NPTH min"])
    if(!it(l)||it(l).ok)throw new Error("audit : « "+l+" » devait être en défaut : "+JSON.stringify(it(l)));
  }finally{loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);}
  if(pcbAuditBoardAgainstMfg(pcbGetMfgProfile("jlcpcb")).some(i=>/[Ff]ente/.test(i.label)))
    throw new Error("sans fente, l'audit ne gagne aucun poste");
});
T("perçages oblongs : dessinés en vraie forme, dégagés dans les zones (M2-2, M2-4)",()=>{
  loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);clearSel();
  try{
    /* dessin : la fente NPTH de 28 à 32 en x se trace jusqu'à ses bouts */
    S.holes=[normHole({x:30,y:30,d:1,w:5,rot:0},0)];touch();
    const pts=[];
    const c=new Proxy({},{get:(_,k)=>k==="moveTo"||k==="lineTo"?(x,y)=>pts.push([x,y]):()=>{},set:()=>true});
    drawHoles(c);
    if(!pts.some(p=>Math.abs(p[0]-32.5)<1e-6)||!pts.some(p=>Math.abs(p[0]-27.5)<1e-6))
      throw new Error("fente dessinée sans ses bouts : "+JSON.stringify(pts.slice(0,6)));
    /* zone : la fente se dégage en trait (D01), pas en simple éclair ; l'IPC-2581 aussi change */
    S.zones=[{id:S.nextId++,l:0,net:"GND",pts:[{x:5,y:5},{x:60,y:5},{x:60,y:50},{x:5,y:50}]}];touch();
    const date={date:"2026-10-16T00:00:00Z"}, gO=gerberCopper(0), iO=ipc2581Document(date).xml;
    S.holes=[normHole({x:30,y:30,d:1},0)];touch();
    const gR=gerberCopper(0), iR=ipc2581Document(date).xml, d01=s=>(s.match(/D01\*/g)||[]).length;
    if(d01(gO)!==d01(gR)+1)throw new Error("Gerber : la fente doit se dégager par un trait ("+d01(gO)+" D01 contre "+d01(gR)+")");
    if(iO===iR)throw new Error("IPC-2581 : le dégagement de la fente doit différer de celui du rond");
  }finally{loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);}
});
T("perçages oblongs : IPC-2581C en SlotCavity, sur un calque ROUT (M2-5)",()=>{
  loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);clearSel();
  try{
    const date={date:"2026-10-16T00:00:00Z"};
    const fp=mkFp("J1","","FENTE",1);fp.x=40;fp.y=30;S.fps.push(fp);
    fpApplyDef(fp,{name:"FENTE",pins:1,style:"row",pads:[{n:1,x:0,y:0,w:2.4,h:1.2,shape:"oval",drill:0.6,slot:1.8}]});
    fp.nets={1:"GND"};
    S.holes=[normHole({x:20,y:20,d:1,w:3,rot:90},0)];touch();
    const d=ipc2581Document(date), x=d.xml;
    if(!/<Layer name="FENTES" layerFunction="ROUT"/.test(x))throw new Error("calque ROUT des fentes absent");
    const sc=x.match(/<SlotCavity [^>]*>[\s\S]*?<\/SlotCavity>/g)||[];
    if(sc.length!==2)throw new Error(sc.length+" SlotCavity pour 2 fentes");
    const pl=sc.find(s=>/platingStatus="PLATED"/.test(s)), np=sc.find(s=>/platingStatus="NONPLATED"/.test(s));
    if(!pl||!/<Oval width="1\.8" height="0\.6"/.test(pl))throw new Error("fente métallisée : "+pl);
    if(!np||!/<Oval width="3" height="1"/.test(np)||!/<Xform rotation="270"|<Xform rotation="90"/.test(np))throw new Error("fente NPTH : "+np);
    if(!/<Location /.test(np))throw new Error("SlotCavity sans Location");
    if(/<Hole [^>]*diameter="0\.6"/.test(x))throw new Error("la fente ne doit plus sortir en Hole rond");
    if(d.stats.fentes!==2)throw new Error("stats.fentes : "+d.stats.fentes);
  }finally{loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);}
});
T("perçages oblongs : constats de la revue M2 (zone à cheval, couche sans cuivre, presse-papier, rotation, méca)",()=>{
  loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);clearSel();
  try{
    /* fente NPTH de 27 à 33 en x, zone qui commence à 31,5 : le Gerber doit dégager le bout */
    S.zones=[{id:S.nextId++,l:0,net:"GND",pts:[{x:31.5,y:5},{x:60,y:5},{x:60,y:50},{x:31.5,y:50}]}];touch();
    const d01=s=>(s.match(/D01\*/g)||[]).length, sans=d01(gerberCopper(0));
    S.holes=[normHole({x:30,y:30,d:1,w:6,rot:0},0)];touch();
    if(d01(gerberCopper(0))!==sans+1)throw new Error("fente à cheval sur le bord de zone : non dégagée au Gerber");
    /* boîte d'un trou oblong : jusqu'à ses bouts (placement) */
    const b=holeBBox(S.holes[0]);
    if(Math.abs(b.x1-27)>1e-9||Math.abs(b.x2-33)>1e-9)throw new Error("holeBBox d'une fente : "+JSON.stringify(b));
    /* presse-papier et rotation d'un trou de carte oblong */
    clearSel();S.sel.holes=new Set([S.holes[0].id]);
    copySelPcb();S.mouse={x:50,y:50};pasteClipPcb();
    const c=S.holes[1];
    if(!c||c.w!==6)throw new Error("collé : la fente devient ronde : "+JSON.stringify(c));
    clearSel();S.sel.holes=new Set([S.holes[0].id]);rotateSel();
    if(S.holes[0].rot!==90)throw new Error("rotation d'un trou oblong seul : rot "+S.holes[0].rot);
    /* dossier méca : longueur et angle (repère des Gerber, Y vers le haut) */
    const t=mecaEntreeEditeur().trous.find(h=>h.d===1);
    if(!t||t.l!==6||t.rot!==270)throw new Error("dossier méca : "+JSON.stringify(t));
  }finally{loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);}
  /* routeur / contrôle : là où la pastille n'a pas de cuivre (couche interne), reste la FENTE */
  loadDoc({cu:4,holes:[],tracks:[],vias:[],fps:[]},true);clearSel();
  try{
    const fp=mkFp("J1","","FENTE",1);fp.x=50;fp.y=30;S.fps.push(fp);
    fpApplyDef(fp,{name:"FENTE",pins:1,style:"row",pads:[{n:1,x:0,y:0,w:4,h:1.6,shape:"oval",drill:0.8,slot:3.4,parCouche:{int:{shape:"aucune"}}}]});
    S.tracks=[{l:1,x1:51,y1:20,x2:51,y2:40,w:0.25,net:"VCC"}];touch();
    if(!runDrc().some(e=>e.msg&&/J1\.1/.test(e.msg)))throw new Error("piste interne dans la fente : non signalée");
  }finally{loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);}
});
T("routeur : les trous NPTH sont des obstacles, pour tous les nets (points ouverts, T1)",()=>{
  loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);clearSel();
  try{
    const ligne=y=>({l:0,net:"SIG",w:0.3,pts:[{x:20,y},{x:40,y}]});
    if(pnsWorld().firstObstacle(ligne(30)))throw new Error("carte vide : aucun obstacle");
    S.holes=[mkHole(30,30,3.2)];touch();
    const o=pnsWorld().firstObstacle(ligne(30));
    if(!o||!o.it.npth)throw new Error("piste au travers d'un trou de carte : pas d'obstacle");
    const sansNet=pnsWorld().firstObstacle({l:1,net:"",w:0.3,pts:[{x:20,y:30},{x:40,y:30}]});
    if(!sansNet)throw new Error("une piste sans net doit aussi buter sur le trou, sur l'autre face");
    /* fente d'empreinte : obstacle jusqu'à son bout (axe de 47 à 53) */
    S.holes=[];
    const fp=mkFp("J1","","FENTE",1);fp.x=50;fp.y=10;S.fps.push(fp);
    fpApplyDef(fp,{name:"FENTE",pins:1,style:"row",pads:[{n:1,x:0,y:-5,w:1.5,h:1.5,shape:"circ",drill:0.8}],holes:[{x:0,y:20,d:1,w:7,rot:0}]});touch();
    if(!pnsWorld().firstObstacle({l:0,net:"SIG",w:0.2,pts:[{x:53.2,y:20},{x:53.2,y:40}]}))
      throw new Error("piste au bout d'une fente d'empreinte : pas d'obstacle");
    /* le contrôle ne compte pas deux fois : le trou reste jugé par le seul bloc NPTH */
    S.tracks=[{l:0,x1:20,y1:30,x2:60,y2:30,w:0.3,net:"SIG"}];touch();
    const msgs=runDrc().map(e=>e.msg||"");
    if(msgs.some(m=>/Isolation piste\/pastille/.test(m)))throw new Error("trou compté comme pastille par le DRC : "+msgs.join(" | "));
    if(!msgs.some(m=>/trou NPTH/.test(m)))throw new Error("le bloc NPTH doit toujours signaler la piste : "+msgs.join(" | "));
    /* un bout de piste posé sur un trou ne s'y raccroche pas comme à une pastille */
    if(pnsWorld().jointAt(0,50,30).pads.length)throw new Error("jointAt prend la fente pour une pastille");
  }finally{loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);}
});
T("DRC des fentes : fente plus longue que sa pastille, axe trop près d'une découpe (points ouverts, T2)",()=>{
  loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);clearSel();
  try{
    S.board={x:0,y:0,w:100,h:80,cutouts:[[{x:29,y:20},{x:31,y:20},{x:31,y:29.6},{x:29,y:29.6}]]};
    const msgs=()=>runDrc().map(e=>e.msg||"");
    /* fente NPTH de 27 à 33 en y = 30 : ses bouts sont loin de la découpe, son milieu non */
    S.holes=[normHole({x:30,y:30,d:1,w:6,rot:0},0)];touch();
    if(!msgs().some(m=>/Trou NPTH .*contour de carte ou trop près du bord/.test(m)))throw new Error("fente au bord d'une découpe : non signalée");
    S.holes=[];
    /* fente plus longue que sa pastille */
    const fp=mkFp("J1","","FENTE",1);fp.x=60;fp.y=40;S.fps.push(fp);
    fpApplyDef(fp,{name:"FENTE",pins:1,style:"row",pads:[{n:1,x:0,y:0,w:2,h:1,shape:"oval",drill:0.6,slot:2.4}]});touch();
    if(!msgs().some(m=>/J1\.1/.test(m)&&/fente/i.test(m)))throw new Error("fente qui sort de sa pastille : non signalée");
    fpApplyDef(fp,{name:"FENTE",pins:1,style:"row",pads:[{n:1,x:0,y:0,w:2.4,h:1.2,shape:"oval",drill:0.6,slot:1.8}]});touch();
    if(msgs().some(m=>/fente/i.test(m)))throw new Error("fente dans sa pastille : rien à signaler");
  }finally{loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);}
});
T("Gerber : un trou près d'une zone SANS net y est dégagé (points ouverts, T3)",()=>{
  loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);clearSel();
  try{
    S.zones=[{id:S.nextId++,l:0,net:"",pts:[{x:31.5,y:5},{x:60,y:5},{x:60,y:50},{x:31.5,y:50}]}];touch();
    const d03=s=>(s.match(/D03\*/g)||[]).length, sans=d03(gerberCopper(0));
    S.holes=[mkHole(31.1,30,1)];touch();   // centre hors de la zone, bord à 0,1 mm dedans
    if(d03(gerberCopper(0))!==sans+1)throw new Error("trou au bord d'une zone sans net : non dégagé au Gerber");
  }finally{loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);}
});
T("encombrement : un plot qui dépasse du corps élargit la boîte de l'empreinte (points ouverts, T6)",()=>{
  loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);clearSel();
  try{
    const fp=mkFp("J1","","J",1);fp.x=20;fp.y=20;S.fps.push(fp);
    fpApplyDef(fp,{name:"J",pins:1,style:"row",pads:[{n:1,x:0,y:0,w:1.5,h:1.5,shape:"circ",drill:0.8}],
      body:{x1:-1,y1:-1,x2:1,y2:1}});touch();
    const b0=fpBBox(fp);
    fp.holes=[{x:4,y:0,d:2},{x:0,y:0,d:1,w:7,rot:90}];touch();
    const b=fpBBox(fp);
    if(Math.abs(b.x2-25)>1e-9)throw new Error("plot à x = 4 (Ø2) : x2 attendu 25, vu "+b.x2);
    if(Math.abs(b.y1-16.5)>1e-9||Math.abs(b.y2-23.5)>1e-9)throw new Error("fente verticale de 7 hors tout : y de 16,5 à 23,5, vu "+b.y1+" à "+b.y2);
    if(b0.x1!==b.x1)throw new Error("rien à gauche : x1 inchangé");
    fp.rot=90;touch();
    if(Math.abs(fpBBox(fp).y2-25)>1e-9)throw new Error("tournée de 90° : le plot passe en y = 24, boîte jusqu'à 25");
  }finally{loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);}
});
T("écran : le dégagement suit la zone qui contient l'objet, comme le Gerber (points ouverts, T7)",()=>{
  loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);clearSel();
  const avantCE=document.createElement;
  try{
    S.classes.push({name:"HV",w:0.5,clr:1.0,via:0.8,drill:0.4});setNetClass("HT","HV");
    S.zones=[{id:S.nextId++,l:0,net:"GND",pts:[{x:5,y:5},{x:30,y:5},{x:30,y:50},{x:5,y:50}]},
             {id:S.nextId++,l:0,net:"HT",pts:[{x:35,y:5},{x:60,y:5},{x:60,y:50},{x:35,y:50}]}];
    S.holes=[mkHole(47,30,2)];touch();
    if(classOf("HT").clr!==1.0)throw new Error("classe HV non posée");
    const arcs=[];
    const ctx=new Proxy({},{get:(_,k)=>k==="arc"?(x,y,r)=>arcs.push([x,y,r]):k==="getImageData"?undefined:()=>{},set:()=>true});
    document.createElement=t=>t==="canvas"?{width:0,height:0,getContext:()=>ctx}:avantCE.call(document,t);
    zoneCache.clear();zoneCanvas(0);
    const a=arcs.find(a=>Math.abs(a[0]-47)<1e-9&&Math.abs(a[1]-30)<1e-9);
    if(!a||Math.abs(a[2]-(1+1.0))>1e-9)throw new Error("trou dans la zone HV : rayon de dégagement "+(a&&a[2])+" au lieu de 2 (Ø/2 + 1,0)");
  }finally{document.createElement=avantCE;zoneCache.clear();loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);}
});
T("panneau d'un trou de carte : longueur et angle d'une fente (points ouverts, T8)",()=>{
  loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);clearSel();
  try{
    const h=mkHole(20,20,1.2);S.holes=[h];S.sel.holes=new Set([h.id]);touch();
    buildProps();
    const ev=v=>({target:{value:v}});
    if(!$("pHoleL")||!$("pHoleR"))throw new Error("champs L et Rot absents du panneau");
    $("pHoleL").onchange(ev("4"));
    if(S.holes[0].w!==4)throw new Error("longueur non posée : "+JSON.stringify(S.holes[0]));
    $("pHoleR").onchange(ev("-30"));
    if(S.holes[0].rot!==330)throw new Error("angle ramené dans [0 ; 360[ attendu 330 : "+S.holes[0].rot);
    $("pHoleL").onchange(ev("1"));            // L ≤ Ø : le trou redevient rond
    if("w" in S.holes[0]||"rot" in S.holes[0])throw new Error("L ≤ Ø : trou rond, sans clé : "+JSON.stringify(S.holes[0]));
  }finally{loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);}
});
T("trous NPTH : constats de la revue des points ouverts (via, règle commune, glisser, écran à cheval)",()=>{
  loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);clearSel();
  try{
    const msgs=()=>runDrc().map(e=>e.msg||"");
    /* 1. via près d'un trou de carte : un seul message, sans « pastille trou NPTH » */
    S.holes=[mkHole(30,30,3.2)];S.vias=[{x:31.9,y:30,d:0.6,drill:0.3,a:0,b:1,net:"VCC"}];touch();
    let m=msgs();
    if(m.some(x=>/pastille trou NPTH|trou NPTH\.0/.test(x)))throw new Error("faux libellé de pastille : "+m.join(" | "));
    if(m.filter(x=>/Trou à trou|trop proche du perçage de via/.test(x)).length!==1)throw new Error("via près du trou : un seul message attendu : "+m.join(" | "));
    const pose={x:31.9,y:30,d:0.6,drill:0.3,a:0,b:1,net:"VCC"};   // un via qu'on pose : pas encore sur la carte
    S.vias=[];touch();
    if(!/trou NPTH/.test(viaTrou(pose)))throw new Error("pose du via : le trou doit être nommé : "+viaTrou(pose));
    /* … et au bout d'une fente de 7 mm (de 26,5 à 33,5) */
    S.holes=[normHole({x:30,y:30,d:1,w:7,rot:0},0)];touch();
    // via à 0,05 mm du bout de la fente (perçage de 33,55 à 33,85)
    if(!viaTrou({x:33.7,y:30,d:0.6,drill:0.3,a:0,b:1,net:"VCC"}))throw new Error("via au bout d'une fente : la pose doit buter");
    /* 2. une seule règle : classe « Fin » à 0,15 mm, piste à 0,20 mm du trou → ni le DRC ni le routeur ne refusent */
    S.classes.push({name:"Fin",w:0.15,clr:0.15,via:0.6,drill:0.3});setNetClass("SIGF","Fin");
    S.holes=[mkHole(30,30,2)];touch();
    const y=30+1+0.20+0.075;   // bord du trou + 0,20 + demi-largeur de piste
    S.tracks=[{l:0,x1:20,y1:y,x2:40,y2:y,w:0.15,net:"SIGF"}];touch();
    if(msgs().some(x=>/trou NPTH/.test(x)))throw new Error("DRC : 0,20 mm ≥ 0,15 mm, rien à signaler");
    S.tracks=[];touch();
    if(pnsWorld().firstObstacle({l:0,net:"SIGF",w:0.15,pts:[{x:20,y},{x:40,y}]}))throw new Error("routeur plus sévère que le DRC autour du trou");
    /* 3. glisser d'une empreinte : ses trous restent des obstacles */
    S.holes=[];
    const fp=mkFp("J1","","J",1);fp.x=60;fp.y=30;S.fps.push(fp);
    fpApplyDef(fp,{name:"J",pins:1,style:"row",pads:[{n:1,x:0,y:-6,w:1.5,h:1.5,shape:"circ",drill:0.8}],holes:[{x:0,y:0,d:3}]});touch();
    const F={fps:[fp],vias:[],mobile:[],chains:[]};F.base=followBase(F);
    if(!followWorld(F).firstObstacle({l:0,net:"SIG",w:0.3,pts:[{x:50,y:30},{x:70,y:30}]}))throw new Error("pendant le glisser, le trou de l'empreinte a disparu");
  }finally{loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);}
  /* 4. écran : trou au centre 0,5 mm hors d'une zone HV, comme au Gerber */
  loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);
  const avantCE=document.createElement;
  try{
    S.classes.push({name:"HV",w:0.5,clr:1.0,via:0.8,drill:0.4});setNetClass("HT","HV");
    S.zones=[{id:S.nextId++,l:0,net:"HT",pts:[{x:35,y:5},{x:60,y:5},{x:60,y:50},{x:35,y:50}]}];
    S.holes=[mkHole(34.5,30,2)];touch();
    const arcs=[];
    const ctx=new Proxy({},{get:(_,k)=>k==="arc"?(x,y,r)=>arcs.push([x,y,r]):k==="getImageData"?undefined:()=>{},set:()=>true});
    document.createElement=tg=>tg==="canvas"?{width:0,height:0,getContext:()=>ctx}:avantCE.call(document,tg);
    zoneCache.clear();zoneCanvas(0);
    const a=arcs.find(a=>Math.abs(a[0]-34.5)<1e-9&&Math.abs(a[1]-30)<1e-9);
    if(!a||Math.abs(a[2]-2)>1e-9)throw new Error("trou à cheval sur une zone HV : rayon "+(a&&a[2])+" au lieu de 2");
  }finally{document.createElement=avantCE;zoneCache.clear();loadDoc({cu:2,holes:[],tracks:[],vias:[],fps:[]},true);}
});
TA("mise à jour LIB : la Gestion LIB signale une empreinte absente de la carte, FPLIB la relit quand même (revue)",async()=>{
  fpLibRaz();
  const avant=global.fetch;
  const neuf={format:"pcbfp-1",name:"RJ45-LIB",pkg:"RJ45-X",pins:1,style:"row",
    pads:[{n:1,x:0,y:0,w:1.5,h:1.5,shape:"circ",drill:0.9}],holes:[{x:0,y:3,d:3.25}]};
  const rep=o=>Promise.resolve({ok:true,status:200,text:()=>Promise.resolve(JSON.stringify(o))});
  global.fetch=(url,opt)=>String(url).startsWith("/api/lib/")?rep({data:neuf}):avant(url,opt);
  try{
    /* entrée dont le nom diffère du boîtier : retrouvée par le boîtier */
    FPLIB["RJ45-LIB"]=normFpDef({name:"RJ45-LIB",pkg:"RJ45-X",pins:1,style:"row"});FPLIB_FICHIER["RJ45-LIB"]="RJ45-LIB.json";
    S.fps=[];touch();
    pcbSurModifLib({typeFichier:"pcb",nom:"RJ45-X.json"});   // ce que le canal de session appelle
    await PCB_LIB_ALERTE.relu;
    const d=fpLibPourBoitier("RJ45-X");
    if(!d||!d.holes)throw new Error("FPLIB non relu pour une empreinte absente de la carte : "+JSON.stringify(d));
  }finally{global.fetch=avant;fpLibRaz();}
});
T("bibliothèque : la reprise de l'ancien stockage fusionne sans écraser",()=>{
  fpLibRaz();
  const pont=n=>normFpDef({name:"pont 4 broches",pins:n,style:"row",pitch:2.54});
  fpLibMerge([pont(4)]);
  /* même nom, même empreinte : une seule entrée */
  fpLibMerge([pont(4)]);
  if(Object.keys(FPLIB).length!==1)throw new Error("le doublon exact ne crée rien : "+Object.keys(FPLIB));
  /* même nom, empreinte différente : renommée, jamais écrasée en silence */
  const m=fpLibMerge([pont(6)]);
  if(m.renamed.length!==1)throw new Error("le conflit devait renommer : "+JSON.stringify(m));
  if(Object.keys(FPLIB).length!==2)throw new Error("deux entrées attendues : "+Object.keys(FPLIB));
  if(fpLibGet("pont 4 broches").pins!==4)throw new Error("l'originale ne bouge pas");
  fpLibRaz();
});

/* =============================================================================
   Formes de pastille, rotation, origine de l'empreinte
   ============================================================================= */
T("quatre formes de pastille, un rayon de coin chacune",()=>{
  if(padRadius("sharp",2,1)!==0)throw new Error("les angles droits n'ont pas de rayon");
  if(padRadius("oval",2,1)!==0.5)throw new Error("l'oblong s'arrondit sur son petit côté");
  if(Math.abs(padRadius("rect",2,1)-0.22)>1e-9)throw new Error("le rectangle reste adouci");
  /* une forme inconnue retombe sur celle des empreintes calculées */
  if(padShape("étoile")!=="rect")throw new Error("forme inconnue : rectangle adouci");
  if(padShape("oval")!=="oval")throw new Error("l'oblong doit être reconnu");
  /* l'oblong est mesuré pour ce qu'il est : un rectangle à bouts ronds */
  const ov={x:0,y:0,w:2,h:1,shape:"oval",rot:0};
  const sh={x:0,y:0,w:2,h:1,shape:"sharp",rot:0};
  if(Math.abs(padDist(1,0.5,ov)-(Math.hypot(0.5,0.5)-0.5))>1e-9)
    throw new Error("coin d'un oblong : "+padDist(1,0.5,ov));
  if(padDist(1,0.5,sh)!==0)throw new Error("le coin d'un rectangle droit est du cuivre");
  /* tournée d'un quart de tour, la même pastille se mesure dans l'autre sens */
  const t={x:0,y:0,w:2,h:1,shape:"sharp",rot:Math.PI/2};
  if(Math.abs(padDist(0,1,t))>1e-9)throw new Error("tournée de 90°, elle atteint y=1");
  if(Math.abs(padDist(1,0,t)-0.5)>1e-9)throw new Error("et ne va plus qu'à x=0,5");
});
T("rotation d'une pastille : cumulée à l'empreinte, inversée par le miroir",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();touch();
  const fp=mkFp("J1","","",2);
  fp.x=20;fp.y=20;S.fps.push(fp);touch();
  fpSetPad(fp,0,"rot",30);
  if(padsOf(fp)[0].rot!==30)throw new Error("rotation en degrés sur la pastille");
  if(Math.abs(padsWorld(fp)[0].rot-30*Math.PI/180)>1e-9)
    throw new Error("padsWorld donne des radians : "+padsWorld(fp)[0].rot);
  fp.rot=90;
  if(Math.abs(padsWorld(fp)[0].rot-120*Math.PI/180)>1e-9)
    throw new Error("les deux rotations s'ajoutent : "+padsWorld(fp)[0].rot);
  fp.side=1;
  if(Math.abs(padsWorld(fp)[0].rot-60*Math.PI/180)>1e-9)
    throw new Error("retournée, la rotation propre s'inverse : "+padsWorld(fp)[0].rot);
  /* angle ramené dans [0, 360[ : -90° et 270° sont la même pastille */
  fpSetPad(fp,0,"rot",-90);
  if(padsOf(fp)[0].rot!==270)throw new Error("angle attendu 270, obtenu "+padsOf(fp)[0].rot);
  /* l'encombrement d'une pastille tournée est la boîte droite qui la contient */
  const h0=padHalf({w:4,h:1,rot:0}), h90=padHalf({w:4,h:1,rot:90});
  if(Math.abs(h0.x-2)>1e-9||Math.abs(h0.y-0.5)>1e-9)
    throw new Error("sans rotation, c'est w/2 et h/2 : "+JSON.stringify(h0));
  if(Math.abs(h90.x-0.5)>1e-9||Math.abs(h90.y-2)>1e-9)
    throw new Error("tournée de 90°, les deux s'échangent : "+JSON.stringify(h90));
  /* et le contour de sérigraphie suit cet encombrement */
  const plat=mkFp("J2","","",1);
  S.fps.push(plat);
  fpSetPad(plat,0,"w",4);fpSetPad(plat,0,"h",1);fpSetPad(plat,0,"shape","sharp");
  const large=fpAutoBody(plat);
  if(large.x2-large.x1<large.y2-large.y1)throw new Error("contour couché attendu");
  fpSetPad(plat,0,"rot",90);
  const haut=fpAutoBody(plat);
  if(haut.y2-haut.y1<haut.x2-haut.x1)
    throw new Error("pastille debout : contour debout : "+JSON.stringify(haut));
  if(Math.abs((haut.y2-haut.y1)-(large.x2-large.x1)-0.2)>1e-6)
    throw new Error("le contour garde ses marges : 0,35 en haut et en bas, "+
      "0,25 à gauche et à droite : "+JSON.stringify(haut));
});
T("bus : la résistance série du libellé passe par simParseResistance (4k7, 1M, repère seul)",()=>{
  const lit=s=>SIM_PCB.busNetFlight("NET_A + NET_B ("+s+")");
  const cas=[["R1 4k7",4700],["R1 4,7k",4700],["R1 1M",1e6],["R1 560Ω",560],["33Ω",33],["22R",22]];
  for(const [txt,ohms] of cas)
    if(lit(txt).rOhms!==ohms)
      throw new Error("("+txt+") → "+lit(txt).rOhms+" Ω au lieu de "+ohms);
  /* un repère seul n'est pas une valeur : « R12 » se lisait 12 Ω */
  const seul=lit("R12");
  if(seul.rOhms!==22||seul.rComp!=="R12")
    throw new Error("(R12) → "+seul.rOhms+" Ω, repère "+JSON.stringify(seul.rComp));
});
T("fichier reçu : texte vidé absent du Gerber, nom de couche mécanique échappé",()=>{
  const avant=serialize();
  try{
    loadDoc({cu:2,mecaNoms:{mec1:"<img src onerror=x>"},
             drawings:[{id:1,shape:"text",layer:"silkT",text:"",x1:10,y1:10,size:1.5}]});
    if(/D01\*/.test(gerberSilk(0)))throw new Error("un texte vide grave quelque chose dans le .GTO");
    buildLayers();
    if(/<img/.test($("layers").innerHTML))throw new Error("nom de couche mécanique non échappé");
  }finally{loadDoc(JSON.parse(avant));}
});
T("ouvertures Gerber : rond, rectangle, oblong, et leurs rotations",()=>{
  const ap=q=>{const A=apSet();apForPad(A,q,0);return A.defs.join(" ")+" "+A.macros.join(" ");};
  if(!/ADD10C,1\.5/.test(ap({x:0,y:0,w:1.5,h:1.5,shape:"circ",rot:0})))
    throw new Error("le rond est une ouverture C : "+ap({x:0,y:0,w:1.5,h:1.5,shape:"circ",rot:0}));
  if(!/ADD10R,2\.0*X1\.0*/.test(ap({x:0,y:0,w:2,h:1,shape:"sharp",rot:0})))
    throw new Error("le rectangle est une ouverture R : "+ap({x:0,y:0,w:2,h:1,shape:"sharp",rot:0}));
  /* tourné d'un quart de tour, un rectangle échange ses côtés : pas de macro */
  const r90=ap({x:0,y:0,w:2,h:1,shape:"sharp",rot:Math.PI/2});
  if(!/ADD10R,1\.0*X2\.0*/.test(r90))throw new Error("R tournée : "+r90);
  /* l'oblong a son ouverture O, et une macro dès qu'il est de biais */
  const o=ap({x:0,y:0,w:2,h:1,shape:"oval",rot:0});
  if(!/ADD10O,2\.0*X1\.0*/.test(o))throw new Error("l'oblong est une ouverture O : "+o);
  const ov=ap({x:0,y:0,w:1,h:2,shape:"oval",rot:0});
  if(!/ADD10O,1\.0*X2\.0*/.test(ov))
    throw new Error("oblong vertical : le grand axe reste le grand axe : "+ov);
  const ob=ap({x:0,y:0,w:2,h:1,shape:"oval",rot:Math.PI/6});
  if(!/AMOBR/.test(ob)||!/ADD10OBR,/.test(ob))
    throw new Error("oblong de biais : macro attendue : "+ob);
  /* le rectangle central fait (longueur − largeur) : entier, il noyait les deux disques
     et la pastille sortait en rectangle à coins vifs */
  if(!/21,1,\$1-\$2,\$2,0,0,\$5\*/.test(ob))throw new Error("macro OBR : rectangle central faux : "+ob);
  /* un angle quelconque sur un rectangle garde la macro de rectangle tourné */
  if(!/AMRRECT/.test(ap({x:0,y:0,w:2,h:1,shape:"sharp",rot:Math.PI/6})))
    throw new Error("rectangle de biais : macro RRECT attendue");
});
/* UNE CARTE VENUE D'AILLEURS NE DOIT RIEN PERDRE EN ROUTE. normFp() ramenait
   tout angle hors des huitièmes de tour à 0°, et dPads() oubliait les sommets
   d'un polygone, le chanfrein et les branches thermiques. Le chargement d'un
   fichier, la reprise de session ET chaque Ctrl+Z passent par là : un
   composant à 30° revenait droit, une pastille polygonale sans sommets. */
T("aller-retour : angle quelconque, polygone, chanfrein, thermique, nom de broche",()=>{
  carteVide();
  const d=JSON.parse(serialize());
  d.fps=[{id:1,ref:"U9",x:10,y:10,rot:-327.5,pins:3,style:"chip",nets:{1:"A",2:"B",3:"C"},
    pads:[{n:1,x:0,y:0,w:1,h:1,shape:"poly",nom:"A1",
           pts:[{x:-0.5,y:-0.5},{x:0.5,y:-0.5},[0,0.6]]},
          {n:2,x:2,y:0,w:1,h:1,shape:"chamfer",chamfer:0.2,chamferCorners:[1,0,0,1],
           thermalSpokes:2,thermalAngle:45,thermalWidth:0.25,thermalGap:0.3,nom:"K"},
          {n:3,x:4,y:0,w:1,h:1,shape:"poly",pts:[{x:0,y:0},{x:1,y:0}]}]}];
  loadDoc(d,true);
  const f=S.fps[0];
  if(f.rot!==32.5)throw new Error("angle ramené dans [0,360[ attendu 32.5 : "+f.rot);
  const [p1,p2,p3]=f.pads;
  if(!p1.pts||p1.pts.length!==3||p1.pts[2].y!==0.6)
    throw new Error("sommets du polygone perdus : "+JSON.stringify(p1));
  if(p1.nom!=="A1"||p2.nom!=="K")throw new Error("noms de broche perdus");
  if(p2.chamfer!==0.2||JSON.stringify(p2.chamferCorners)!=="[true,false,false,true]")
    throw new Error("chanfrein perdu : "+JSON.stringify(p2));
  if(p2.thermalSpokes!==2||p2.thermalAngle!==45||p2.thermalWidth!==0.25||p2.thermalGap!==0.3)
    throw new Error("branches thermiques perdues : "+JSON.stringify(p2));
  if(p3.shape!=="sharp"||p3.pts)
    throw new Error("polygone à deux sommets : rectangle attendu : "+JSON.stringify(p3));
  if(Math.abs(padsWorld(f)[0].rot-32.5*Math.PI/180)>1e-9)
    throw new Error("la rotation de l'empreinte n'atteint pas ses pastilles");
  /* et l'aller-retour est neutre : ce qui sort se relit à l'identique */
  const a=serialize();
  loadDoc(JSON.parse(a),true);
  if(serialize()!==a)throw new Error("le second aller-retour change le document");
  /* un Ctrl+Z rend la même chose */
  push();S.fps[0].x=50;touch();undo();
  if(S.fps[0].rot!==32.5||!S.fps[0].pads[0].pts)
    throw new Error("Ctrl+Z : la carte revient amputée");
  /* la liste des angles montre l'angle réel, pas « 0° » */
  if(rotChoix([32.5]).indexOf(32.5)<0||rotChoix([90]).length!==8)
    throw new Error("liste des angles : "+rotChoix([32.5]));
  carteVide();
});
/* padsWorld() ne passait ni les sommets d'un polygone ni le chanfrein : sur la
   carte, une pastille « poly » se dessinait, se contrôlait et partait au Gerber
   comme un rectangle w × h. Dessous, les sommets passent au miroir. */
T("pastille polygonale : sa forme atteint la carte, miroir compris",()=>{
  carteVide();
  const d=JSON.parse(serialize());
  const tri=[{x:0,y:0},{x:1,y:0},{x:0,y:0.5}];
  d.fps=[{id:1,ref:"Q1",x:10,y:10,rot:0,side:0,pins:1,
          pads:[{n:1,x:0,y:0,w:1,h:0.5,shape:"poly",pts:tri}]},
         {id:2,ref:"Q2",x:20,y:10,rot:0,side:1,pins:1,
          pads:[{n:1,x:0,y:0,w:1,h:0.5,shape:"poly",pts:tri}]}];
  loadDoc(d,true);
  const dessus=padWorldPts(padsWorld(S.fps[0])[0],0);
  if(dessus.length!==3||dessus[1].x!==11||dessus[2].y!==10.5)
    throw new Error("dessus : "+JSON.stringify(dessus));
  const dessous=padWorldPts(padsWorld(S.fps[1])[0],0);
  if(dessous.length!==3||dessous[1].x!==19||dessous[2].y!==10.5)
    throw new Error("dessous, au miroir : "+JSON.stringify(dessous));
  const ch=padsWorld({id:3,x:0,y:0,rot:0,side:0,nets:{},pins:1,
    pads:[{n:1,x:0,y:0,w:1,h:1,shape:"chamfer",chamfer:0.3}]})[0];
  if(ch.chamfer!==0.3)throw new Error("le chanfrein se perdait en route");
  carteVide();
});
/* DÉCOUPES INTÉRIEURES DE CARTE : un trou fraisé dans le substrat. Le cuivre
   s'en tient à la marge de bord comme du contour, le fraisage les suit, et le
   document les garde. */
T("découpe intérieure : lue, hors carte, cuivre rogné, fraisée au Gerber",()=>{
  const garde=JSON.parse(JSON.stringify(S.board));
  try{
  carteVide();
  const d=JSON.parse(serialize());
  d.board={x:0,y:0,w:60,h:40,pts:null,
           cutouts:[[{x:20,y:10},{x:40,y:10},{x:40,y:30},{x:20,y:30}],[{x:1,y:1},{x:2,y:2}]]};
  d.zones=[{id:1,l:0,net:"GND",pts:[{x:0,y:0},{x:60,y:0},{x:60,y:40},{x:0,y:40}]}];
  d.vias=[{x:30,y:20,d:0.8,drill:0.4,a:0,b:1,net:"GND"}];
  loadDoc(d,true);
  if(boardCutouts().length!==1)throw new Error("une découpe valable sur deux : "+boardCutouts().length);
  if(inBoard(30,20,0))throw new Error("le milieu de la découpe n'est pas dans la carte");
  if(inBoard(19.8,20,0.4))throw new Error("trop près du bord de la découpe");
  if(!inBoard(10,20,0.4))throw new Error("le reste de la carte en fait partie");
  if(realCanvas){
    const M=zoneMask(0,"GND");
    if(!M)throw new Error("masque non calculé");
    if(maskAt(M,30,20))throw new Error("la zone ne se remplit pas dans la découpe");
    if(maskAt(M,19.9,20))throw new Error("ni dans sa marge");
    if(!maskAt(M,10,20))throw new Error("elle se remplit ailleurs");
  }
  if(!runDrc().some(e=>/Via hors du contour/.test(e.msg)))throw new Error("un via dans la découpe est signalé");
  /* le cuivre du Gerber : la découpe y est effacée (une région de plus) */
  const gc=gerberCopper(0);
  if(!/LPC[\s\S]*X20000000Y30000000D01\*/.test(gc.replace(/Y-/g,"Y")))
    throw new Error("la découpe n'est pas effacée du cuivre");
  const g=gerberOutline();
  if((g.match(/D01\*/g)||[]).length!==8)throw new Error("le fraisage suit contour et découpe : "+(g.match(/D01\*/g)||[]).length);
  const a=serialize();loadDoc(JSON.parse(a),true);
  if(serialize()!==a)throw new Error("aller-retour non neutre");
  setBoardSize(120,80);
  if(boardCutouts()[0][2].x!==80||boardCutouts()[0][2].y!==60)
    throw new Error("la découpe suit la mise à l'échelle : "+JSON.stringify(boardCutouts()[0][2]));
  /* une carte sans découpe n'écrit pas la clé */
  carteVide();S.board={x:0,y:0,w:100,h:80,pts:null};
  if(/cutouts/.test(serialize()))throw new Error("clé écrite sans découpe");
  }finally{ S.board=garde; carteVide(); }
});
/* SÉRIGRAPHIE AUTOMATIQUE COUPÉE : une carte importée apporte la sienne dans
   les dessins. L'empreinte n'imprime alors ni contour ni repère — sans quoi
   chaque composant sortait en double au Gerber. */
T("sérigraphie automatique coupée : seule celle des dessins s'imprime",()=>{
  carteVide();
  const d=JSON.parse(serialize());
  d.fps=[{id:1,ref:"R7",x:10,y:10,pins:2,style:"chip",silk:false},
         {id:2,ref:"R8",x:30,y:10,pins:2,style:"chip"}];
  d.drawings=[{id:3,shape:"text",layer:"silkT",text:"R7",x1:10,y1:7,size:1,rot:-90,width:0.15}];
  loadDoc(d,true);
  if(S.fps[0].silk!==false||S.fps[1].silk!==undefined)throw new Error("drapeau relu");
  const a=serialize();loadDoc(JSON.parse(a),true);
  if(serialize()!==a)throw new Error("aller-retour non neutre");
  if(S.drawings[0].rot!==-90)throw new Error("angle du texte : "+S.drawings[0].rot);
  const avec=gerberSilk(0);
  S.fps[0].silk=undefined;delete S.fps[0].silk;
  const tout=gerberSilk(0);
  const n=g=>(g.match(/D01\*/g)||[]).length;
  if(!(n(tout)>n(avec)))throw new Error("R7 ne devait rien imprimer d'office : "+n(avec)+" / "+n(tout));
  carteVide();
});
/* DESSINS D'EMPREINTE (fp.dessins) : repère local, ils suivent le composant
   comme ses pastilles ; dessous, miroir et faces échangées. Seule la
   sérigraphie part au Gerber. */
T("dessins d'empreinte : normalisés, suivent le composant, faces échangées dessous",()=>{
  carteVide();
  const d=JSON.parse(serialize());
  d.fps=[{id:1,ref:"U1",value:"10k",x:10,y:20,rot:90,pins:2,style:"chip",silk:false,dessins:[
    {layer:"silkT",shape:"line",x1:-1,y1:3,x2:1,y2:3,width:0.12},
    {layer:"crtT",shape:"rect",x1:-1,y1:-0.5,x2:1,y2:0.5,width:0.05},
    {layer:"fabT",shape:"text",text:"${REFERENCE}",x1:0,y1:1,size:0.5,rot:0},
    {layer:"Zorg",shape:"line",x1:0,y1:0,x2:1,y2:1},null,
    {layer:"dwgs",shape:"poly",pts:[{x:0,y:0},{x:1,y:0},{x:1,y:1}]},
    {layer:"silkT",shape:"line",x1:"a",y1:0,x2:1e9,y2:0}]}];
  loadDoc(d,true);
  const f=S.fps[0], prox=(a,b)=>Math.abs(a-b)<1e-6;
  if(f.dessins.length!==5||f.dessins.some(x=>x.id!=null))throw new Error("couche inconnue écartée, sans id : "+JSON.stringify(f.dessins));
  if(f.dessins[4].x1!==0||Math.abs(f.dessins[4].x2)>1e5)throw new Error("coordonnées bornées");
  f.dessins.pop();
  const a=serialize();loadDoc(JSON.parse(a),true);
  if(serialize()!==a)throw new Error("aller-retour non neutre");
  const g=S.fps[0], trait=W=>W.find(x=>x.shape==="line"&&/^silk/.test(x.layer));
  let W=fpDessinsMonde(g), t=trait(W);
  // rot 90 : (x,y) → (10−y, 20+x)
  if(t.layer!=="silkT"||!prox(t.x1,7)||!prox(t.y1,19)||!prox(t.x2,7)||!prox(t.y2,21))throw new Error("dessus tourné : "+JSON.stringify(t));
  if(W.filter(x=>x.layer==="crtT").length!==4)throw new Error("cadre tourné en quatre traits");
  const tx=W.find(x=>x.shape==="text");
  if(tx.text!=="U1"||tx.layer!=="fabT"||tx.rot!==90||!prox(tx.x1,9))throw new Error("texte : "+JSON.stringify(tx));
  if(dessinsMonde().length!==S.drawings.length+W.length)throw new Error("dessinsMonde");
  // dessous, déplacé : miroir de x local puis rotation (x,y) → (30−y, 20−x)
  S.sel.fps=new Set([g.id]);flipSel();g.x=30;g.y=20;g.rot=90;
  W=fpDessinsMonde(g);t=trait(W);
  if(g.side!==1||t.layer!=="silkB"||!prox(t.x1,27)||!prox(t.y1,21)||!prox(t.x2,27)||!prox(t.y2,19))throw new Error("dessous : "+JSON.stringify(t));
  if(!W.some(x=>x.layer==="crtB")||!W.some(x=>x.layer==="fabB")||!W.some(x=>x.layer==="dwgs"))throw new Error("faces échangées, couche sans face gardée");
  if(g.dessins[0].layer!=="silkT")throw new Error("le repère local ne change pas au retournement");
  const segs=silkTraits(1).filter(s=>s.k==="seg");
  if(segs.length!==1||!prox(segs[0].x1,27)||silkTraits(0).some(s=>s.k==="seg"&&prox(s.x1,27)))throw new Error("Gerber : sérigraphie seule, sur sa face : "+JSON.stringify(segs));
  /* « lines » d'une empreinte de LIB : sérigraphie de l'empreinte */
  const def=normFpDef({name:"X",style:"chip",pins:2,lines:[{x1:0,y1:2,x2:1,y2:2,width:0.1},{x1:"z"}]});
  if(!def.dessins||def.dessins.length!==1||def.dessins[0].layer!=="silkT"||def.dessins[0].shape!=="line")throw new Error("lines de LIB : "+JSON.stringify(def.dessins));
  carteVide();
});
/* UN TRAIT EN ARC DANS UNE EMPREINTE (fp_arc de KiCad) : fpDessinsMonde garde
   son angle balayé, retourné au miroir ; le Gerber de sérigraphie et
   l'IPC-2581, qui passent par lui, le sortent en arc et non en corde. */
T("dessins d'empreinte : un trait en arc reste un arc au monde, au Gerber et à l'IPC-2581",()=>{
  carteVide();
  const d=JSON.parse(serialize());
  d.fps=[{id:1,ref:"U1",value:"",x:10,y:20,rot:30,pins:1,style:"chip",silk:false,
          pads:[{n:1,x:0,y:0,w:1,h:1,shape:"rect",drill:0}],
          dessins:[{layer:"silkT",shape:"line",x1:2,y1:0,x2:0,y2:2,width:0.12,ca:Math.PI/2}]}];
  loadDoc(d,true);
  const f=S.fps[0], prox=(a,b)=>Math.abs(a-b)<1e-3;
  if(!(Math.abs(f.dessins[0].ca-Math.PI/2)<1e-3))throw new Error("normalisé : l'angle balayé gardé "+JSON.stringify(f.dessins));
  const surCercle=P=>P.length>8&&P.every(p=>prox(Math.hypot(p.x-f.x,p.y-f.y),2));
  for(const side of [0,1]){
    if(side){S.sel.fps=new Set([f.id]);flipSel();f.x=10;f.y=20;f.rot=30;}
    const w=fpDessinsMonde(f).filter(x=>/^silk/.test(x.layer));
    if(w.length!==1||!(Math.abs(w[0].ca-(side?-1:1)*Math.PI/2)<1e-3))throw new Error("fpDessinsMonde, face "+side+" : "+JSON.stringify(w));
    if(!surCercle(drwPoints(w[0])))throw new Error("l'arc au monde passe par le cercle d'origine, face "+side);
    const segs=silkTraits(side).filter(s=>s.k==="seg");
    // le repère et le point de broche 1 sortent aussi : seuls comptent les morceaux de l'arc
    const surC=(x,y)=>prox(Math.hypot(x-f.x,y-f.y),2), sur=segs.filter(s=>surC(s.x1,s.y1)&&surC(s.x2,s.y2));
    if(sur.length<8)throw new Error("Gerber : l'arc en cordes fines sur le cercle, face "+side+" ("+segs.length+" segments)");
  }
  const ipc=ipc2581Fichier().text, avec=(ipc.match(/<PolyStepSegment/g)||[]).length;
  S.fps[0].dessins=S.fps[0].dessins.map(({ca,...o})=>o);touch();   // un nouveau tableau : fpDessinsMonde garde le sien en cache
  const sans=(ipc2581Fichier().text.match(/<PolyStepSegment/g)||[]).length;
  if(!(avec>sans+5))throw new Error("IPC-2581 : l'arc en cordes, pas une seule droite ("+avec+" / "+sans+")");
  carteVide();
});
/* ISOLEMENT PROPRE D'UNE PASTILLE (q.clr, « clearance » de KiCad) : le plus
   grand des deux, le sien ou celui de la classe, pour le contrôle et pour le
   dégagement des zones ; padClone et l'enregistrement le gardent. */
T("pastille : isolement propre, le plus grand avec la classe, au contrôle et aux zones",()=>{
  carteVide();
  const d=JSON.parse(serialize());
  d.fps=[{id:1,ref:"J1",value:"",x:10,y:10,rot:0,pins:1,style:"chip",silk:false,nets:{1:"A"},
          pads:[{n:1,x:0,y:0,w:1,h:1,shape:"rect",drill:0,clr:0.9}]}];
  d.tracks=[{l:0,net:"B",w:0.3,x1:5,y1:11.05,x2:15,y2:11.05}];   // 0,4 mm du bord de la pastille
  loadDoc(d,true);
  const q=S.fps[0].pads[0];
  if(q.clr!==0.9||padClone(q).clr!==0.9||padsWorld(S.fps[0])[0].clr!==0.9)throw new Error("gardé : "+JSON.stringify(q));
  const a=serialize();loadDoc(JSON.parse(a),true);
  if(serialize()!==a)throw new Error("aller-retour non neutre");
  const iso=()=>runDrc().filter(e=>/Isolation piste\/pastille J1/.test(e.msg));
  if(classOf("A").clr>=0.4||classOf("B").clr>=0.4)throw new Error("le décor veut une classe sous 0,4 mm");
  let e=iso();
  if(e.length!==1||!/exige 0[.,]900/.test(e[0].msg))throw new Error("0,9 mm propre : la piste à 0,4 mm en défaut "+JSON.stringify(e));
  fpSetPad(S.fps[0],0,"clr",0.3);touch();
  if(iso().length)throw new Error("0,3 mm propre, sous l'écart : plus de défaut");
  fpSetPad(S.fps[0],0,"clr","");touch();
  if(S.fps[0].pads[0].clr!=null||iso().length)throw new Error("vide : la règle de la classe");
  // zones : le dégagement autour de la pastille prend le plus grand
  fpSetPad(S.fps[0],0,"clr",0.9);touch();
  const z={id:9,l:0,net:"B",pts:[{x:0,y:0},{x:20,y:0},{x:20,y:20},{x:0,y:20}]};
  const p=padsWorld(S.fps[0])[0];
  if(clrZone(z,p.net,"cu","smd",p)!==0.9||!(clrZone(z,p.net,"cu","smd")<0.9))throw new Error("zone : isolement de la pastille "+clrZone(z,p.net,"cu","smd",p));
  carteVide();
});
T("pastille : l'isolement propre vaut aussi pour ses bras thermiques et contre ses voisines d'empreinte",()=>{
  carteVide();
  const d=JSON.parse(serialize());
  // bras : J1 (GND) dans une zone GND, J2 (B) à 0,7 mm à droite du bout du bras droit
  d.fps=[{id:1,ref:"J1",value:"",x:10,y:10,rot:0,pins:1,style:"chip",silk:false,nets:{1:"GND"},
          pads:[{n:1,x:0,y:0,w:1,h:1,shape:"rect",drill:0}]},
         {id:2,ref:"J2",value:"",x:12.6,y:10,rot:0,pins:1,style:"chip",silk:false,nets:{1:"B"},
          pads:[{n:1,x:0,y:0,w:1,h:1,shape:"rect",drill:0}]},
         // voisines d'empreinte : 0,3 mm entre les bords
         {id:3,ref:"U1",value:"",x:30,y:10,rot:0,pins:2,style:"chip",silk:false,nets:{1:"A",2:"B"},
          pads:[{n:1,x:0,y:0,w:1,h:1,shape:"rect",drill:0},{n:2,x:1.3,y:0,w:1,h:1,shape:"rect",drill:0}]}];
  d.zones=[{id:9,l:0,net:"GND",pts:[{x:5,y:5},{x:11.5,y:5},{x:11.5,y:15},{x:5,y:15}]}];
  loadDoc(d,true);
  const bras=()=>padBras(padsWorld(S.fps[0])[0],0).bras.filter(b=>b.gene).map(b=>b.gene);
  if(bras().length)throw new Error("sans isolement propre, aucun bras gêné : "+bras());
  fpSetPad(S.fps[0],0,"clr",1.2);touch();
  if(!bras().some(g=>/J2\.1/.test(g)))throw new Error("1,2 mm propre à la pastille : le bras droit doit buter sur J2 "+bras());
  fpSetPad(S.fps[0],0,"clr","");fpSetPad(S.fps[1],0,"clr",1.2);touch();
  if(!bras().some(g=>/J2\.1/.test(g)))throw new Error("1,2 mm propre à la voisine : le bras droit doit buter sur J2 "+bras());
  const pp=()=>runDrc().filter(e=>/Pastilles trop proches : U1/.test(e.msg));
  if(pp().length)throw new Error("même empreinte, sans isolement propre : rien à dire "+pp().map(e=>e.msg));
  fpSetPad(S.fps[2],1,"clr",0.5);touch();
  const e=pp();
  if(e.length!==1||!/U1\.1 \/ U1\.2/.test(e[0].msg)||!/exige 0[.,]500/.test(e[0].msg))throw new Error("0,5 mm propre : U1.1/U1.2 à 0,3 mm en défaut "+JSON.stringify(e));
  carteVide();
});
T("pastille sans numéro : désignée par sa place, pas par son n interne",()=>{
  carteVide();
  const d=JSON.parse(serialize());
  d.fps=[{id:1,ref:"J1",value:"",x:10,y:10,rot:0,pins:2,style:"chip",silk:false,nets:{1:"A",2:"B"},
          pads:[{n:1,x:0,y:0,w:1,h:1,shape:"rect",drill:0},{n:2,x:0.5,y:3,w:1,h:1,shape:"rect",drill:0,nom:""}]}];
  d.tracks=[{l:0,net:"A",w:0.3,x1:5,y1:13.7,x2:15,y2:13.7}];   // 0,05 mm du bord de la pastille sans numéro
  loadDoc(d,true);
  const P=padsWorld(S.fps[0]);
  if(padDesig(S.fps[0],P[0])!=="J1.1")throw new Error("numérotée : "+padDesig(S.fps[0],P[0]));
  if(padDesig(S.fps[0],P[1])!=="J1 (pastille sans numéro à 10.50;13.00 mm)")throw new Error("sans numéro : "+padDesig(S.fps[0],P[1]));
  const e=runDrc().filter(x=>/Isolation piste\/pastille J1/.test(x.msg));
  if(e.length!==1||!/J1 \(pastille sans numéro à 10[.,]50;13[.,]00 mm\)/.test(e[0].msg))throw new Error("message : "+JSON.stringify(e));
  carteVide();
});
/* PASTILLE SANS NUMÉRO (KiCad « pad "" ») : le nom vide survit, sans marqueur,
   et aucune broche de netlist ne la vise. */
T("pastille sans numéro : nom vide gardé, la netlist ne la relie pas",()=>{
  carteVide();
  const d=JSON.parse(serialize());
  d.fps=[{id:1,ref:"J1",value:"",x:10,y:10,rot:0,pins:3,style:"chip",silk:false,nets:{},
          pads:[{n:1,x:0,y:0,w:1,h:1,shape:"rect",drill:0},{n:2,x:3,y:0,w:1,h:1,shape:"rect",drill:0,nom:""},
                {n:3,x:6,y:0,w:1,h:1,shape:"rect",drill:0,nom:""}]}];
  loadDoc(d,true);
  const f=S.fps[0];
  if(f.pads[1].nom!==""||padClone(f.pads[2]).nom!==""||padsOf(f)[1].nom!=="")throw new Error("nom vide perdu : "+JSON.stringify(f.pads));
  const a=serialize();loadDoc(JSON.parse(a),true);
  if(serialize()!==a)throw new Error("aller-retour non neutre");
  const r=brochesResoudre(S.fps[0],[1,2,3]);
  if(r.get(1)!==1||r.has(2)||r.has(3)||S.fps[0].pads.length!==3)throw new Error("broches : "+JSON.stringify([...r]));
  fpSetPad(S.fps[0],1,"n",7);
  if("nom" in S.fps[0].pads[1])throw new Error("un numéro saisi la numérote");
  carteVide();
});
/* JUSQU'À 32 COUCHES, nombre impair compris : un document les garde, et
   l'empilage d'usine reste fabricable (pas 31 cœurs de 1,48 mm, ni 30 µm
   d'isolant pour tenir dans 1,6 mm). */
T("32 couches : lues, empilées, et l'épaisseur reste fabricable",()=>{
  const garde=JSON.parse(serialize());
  try{
    if(CU_MAX!==32)throw new Error("plafond : "+CU_MAX);
    const d=JSON.parse(serialize());
    d.cu=13;d.cuL=[];d.stack=null;
    d.tracks=[{l:12,net:"A",w:0.3,x1:1,y1:1,x2:5,y2:1}];
    d.vias=[{x:5,y:1,d:0.8,drill:0.4,a:3,b:12,net:"A"}];
    loadDoc(d,true);
    if(S.cu!==13||S.cuL.length!==13||S.stack.di.length!==12)throw new Error("13 couches : "+S.cu);
    if(S.tracks[0].l!==12||S.vias[0].b!==12)throw new Error("la 13e couche porte son cuivre");
    d.cu=40;loadDoc(d,true);
    if(S.cu!==32)throw new Error("au-delà de 32, ramené à 32 : "+S.cu);
    const st=stackDefaults(32);
    let t=0;for(const c of st.cu)t+=c.t;for(const x of st.di)t+=x.t;
    if(Math.abs(t-3.6)>0.01||st.di.some(x=>x.t<0.06))throw new Error("empilage 32 couches : "+t);
    if(st.di[0].k!=="prepreg"||st.di[1].k!=="core")throw new Error("prepreg et cœurs alternés");
    setCuCount(2,true);setCuCount(32,true);
    if(stackTotal()<3)throw new Error("1,6 mm ne tient plus 32 couches : "+stackTotal());
  }finally{ loadDoc(garde,true); }
});
/* ZONE AU CUIVRE DU FICHIER : remplie avec les trous du fabricant tant que
   son contour ne bouge pas ; recalculée comme une autre dès qu'il bouge. */
T("zone importée : cuivre du fichier, puis recalcul dès qu'on la modifie",()=>{
  carteVide();
  const d=JSON.parse(serialize());
  d.zones=[{id:1,l:0,net:"GND",pts:[{x:0,y:0},{x:40,y:0},{x:40,y:30},{x:0,y:30}],fichier:true,
            trous:[[{x:10,y:10},{x:14,y:10},{x:14,y:14},{x:10,y:14}],[{x:1,y:1},{x:2,y:2}]]}];
  loadDoc(d,true);
  const z=S.zones[0];
  if(!z.fichier||z.trous.length!==1||!z.sig||!zoneFichier(z))throw new Error("lue : "+JSON.stringify(z));
  const a=serialize();loadDoc(JSON.parse(a),true);
  if(serialize()!==a)throw new Error("aller-retour non neutre");
  const g=gerberCopper(0);
  if(!/LPC[\s\S]*X14000000Y\d+D01\*[\s\S]*X10000000/.test(g))throw new Error("le trou du fichier n'est pas dans le cuivre");
  S.zones[0].pts[2].x=45;touch();
  if(zoneFichier(S.zones[0]))throw new Error("contour modifié : la zone doit se recalculer");
  if(/X14000000Y\d+D01/.test(gerberCopper(0)))throw new Error("le trou ne doit plus sortir");
  carteVide();
});
/* PRIORITÉ DE ZONE : la zone d'un autre net plus prioritaire se retire de la
   moins prioritaire, isolement compris ; à priorité égale ou même net, rien ne change. */
T("zones : priorité, la plus prioritaire d'un autre net recoupe l'autre avec l'isolement",()=>{
  carteVide();
  const d=JSON.parse(serialize()), R=(x1,y1,x2,y2)=>[{x:x1,y:y1},{x:x2,y:y1},{x:x2,y:y2},{x:x1,y:y2}];
  d.zones=[{id:1,l:0,net:"GND",pts:R(2,2,40,30)},{id:2,l:0,net:"VCC",pts:R(10,10,20,20),priorite:1},
           {id:3,l:0,net:"VCC",pts:R(50,2,60,10),priorite:-4}];
  loadDoc(d,true);
  const a=serialize();loadDoc(JSON.parse(a),true);
  if(serialize()!==a)throw new Error("aller-retour non neutre");
  const [g,v,w]=S.zones;
  if(v.priorite!==1||"priorite" in g||"priorite" in w)throw new Error("normZone : "+JSON.stringify(S.zones.map(z=>z.priorite)));
  const il=zoneDecoupee(g), clr=clrK("GND","VCC","cu","cu");
  if(!il||il.length!==1||il[0].t.length!==1||zoneDecoupee(v)!==null)throw new Error("découpe : "+JSON.stringify(il));
  const hb=polyBBox(il[0].t[0]);
  if(Math.abs(hb.x1-(10-clr))>0.02||Math.abs(hb.y2-(20+clr))>0.02)throw new Error("trou ≠ VCC + isolement "+clr+" : "+JSON.stringify(hb));
  if(zoneAt(0,15,15)!==v||zoneAt(0,5,5)!==g)throw new Error("zoneAt suit la priorité");
  const gb=gerberCopper(0), c=gb.indexOf("%LPC*%"), vcc=gb.indexOf("X10000000Y70000000D02");   // Y du Gerber vers le haut
  if(c<0||vcc<c||gb.indexOf("%LPD*%",c)>vcc)throw new Error("Gerber : le trou de GND s'efface avant que VCC ne s'y peigne");
  const r=ipcRemplir(g);
  if(r.approx||r.ilots.length!==1||r.ilots[0].t.length!==1)throw new Error("IPC-2581 : "+JSON.stringify(r));
  S.zones[1].priorite=0;touch();
  if(zoneDecoupee(S.zones[0])!==null||zoneAt(0,15,15)!==S.zones[1])throw new Error("priorité égale : comme avant");
  const ge=gerberCopper(0);
  if(ge.slice(0,ge.indexOf("%LPC*%")).includes("X9"))throw new Error("priorité égale : pas de trou");
  S.zones[1].priorite=1;S.zones[1].net="GND";touch();
  if(zoneDecoupee(S.zones[0])!==null)throw new Error("même net : les zones se fondent");
  carteVide();
});
/* EMPREINTE SANS CUIVRE (trou de fixation, logo, mire) : `pads: []` dit qu'elle
   n'a aucune pastille ; rien n'en est inventé, et chaque consommateur s'en accommode. */
T("empreinte sans cuivre : aucune pastille inventée, gardée par le document et ses consommateurs",()=>{
  carteVide();
  importNetlist(NET,false);
  const d=JSON.parse(serialize());
  d.fps.push({id:900,ref:"H1",value:"MountingHole",pkg:"MountingHole_3.2mm_M3",pins:4,style:"chip",x:5,y:5,rot:30,side:0,nets:{},pads:[],holes:[{x:0,y:0,d:3.2}]},
             {id:901,ref:"LOGO1",value:"Logo",pkg:"Logo",style:"sop",x:30,y:5,side:1,nets:{},pads:[],body:{x1:-2,y1:-1,x2:2,y2:1}});
  loadDoc(d,true);
  const a=serialize();loadDoc(JSON.parse(a),true);
  if(serialize()!==a)throw new Error("aller-retour non neutre");
  const h=S.fps.find(f=>f.ref==="H1"), lg=S.fps.find(f=>f.ref==="LOGO1");
  if(h.pads.length||lg.pads.length||h.pins!==0||lg.pins!==0||padsOf(h).length||padsWorld(lg).length||h.holes.length!==1)
    throw new Error("pastilles inventées : "+JSON.stringify(h));
  const b=fpBBox(h);
  if(!(b.x2-b.x1>=3.2&&b.x2-b.x1<5.5))throw new Error("le corps couvre le trou : "+JSON.stringify(b));
  draw();conn();runDrc();
  if(S.drc.some(e=>/H1|LOGO1/.test(e.msg)))throw new Error("DRC : "+S.drc.map(e=>e.msg).join(" ; "));
  const np=buildFabFiles().files.find(f=>/NPTH/.test(f.name));
  if(!np||!/T1C3\.200/.test(np.text))throw new Error("le trou de H1 manque au perçage");
  if(/H1|LOGO1/.test(positionsCsvText()+bomPcbCsvText()+jlcBomCsvText()+jlcCplLignes().join()))throw new Error("rien à poser ni à acheter");
  if(!/refDes="H1"[^>]*mountType="OTHER"/.test(ipc2581Fichier().text))throw new Error("IPC-2581 : composant sans broche");
  if(anim3dDonnees(true).composants.some(c=>/H1|LOGO1/.test(c.ref)))throw new Error("3D : pas de boîtier à dresser");
  /* ECO : présente des deux côtés, aucune disparité ; absente du schéma (logo), rien à supprimer */
  const comps=new Map(), pinNet=new Map();
  for(const f of S.fps)if(f.ref!=="LOGO1"){
    comps.set(f.ref,{value:f.value,pkg:f.pkg,pins:f.pins});
    for(const [n,net] of Object.entries(f.nets))pinNet.set(f.ref+"."+n,net);
  }
  const eco=pcbDetecterDisparitesEco({disponible:true,comps,pinNet,sourceNom:"essai"});
  if(eco.total!==0)throw new Error("ECO : "+JSON.stringify(eco.items.map(i=>i.id)));
  autoPlace();
  if(!S.fps.every(f=>Number.isFinite(f.x)&&Number.isFinite(f.y)))throw new Error("placement : position perdue");
  fpSetPins(h,1);
  if(h.pads.length!==1||h.pads[0].x!==0||h.pins!==1)throw new Error("première pastille ajoutée : "+JSON.stringify(h.pads));
  carteVide();
});
/* UNE PASTILLE TELLE QUE LE FICHIER LA DONNE : forme par couche (couronne
   interne plus petite, ou retirée), ouverture de masque et de pâte propres,
   pastille recouverte de vernis. */
T("pastille : forme par couche, masque et pâte propres",()=>{
  carteVide();
  const d=JSON.parse(serialize());
  d.cu=4;d.cuL=[];d.stack=null;
  d.fps=[{id:1,ref:"J1",x:10,y:10,pins:2,pads:[
    {n:1,x:0,y:0,w:1.6,h:1.6,shape:"circ",drill:0.8,mask:0.05,
     parCouche:{"1":{shape:"circ",w:1.2,h:1.2},"2":{shape:"aucune"},"40":{shape:"circ",w:2,h:2}}},
    {n:2,x:3,y:0,w:1,h:0.5,shape:"sharp",drill:0,noMask:true,paste:0.07}]}];
  loadDoc(d,true);
  const q=S.fps[0].pads[0];
  if(Object.keys(q.parCouche).join()!=="1,2")throw new Error("couches hors carte écartées : "+JSON.stringify(q.parCouche));
  const a=serialize();loadDoc(JSON.parse(a),true);
  if(serialize()!==a)throw new Error("aller-retour non neutre");
  const w=padsWorld(S.fps[0]);
  if(padSurCouche(w[0],1).w!==1.2||padSurCouche(w[0],2)!==null||padSurCouche(w[0],0).w!==1.6)
    throw new Error("forme par couche");
  const cu=i=>gerberCopper(i);
  if(!/ADD\d+C,1\.6/.test(cu(0))||!/ADD\d+C,1\.2/.test(cu(1))||/ADD\d+C,1\.[26]/.test(cu(2)))
    throw new Error("Gerber : 1,6 dessus, 1,2 sur L2, rien sur L3");
  const mo=maskOpenings(0);
  if(mo.length!==1||mo[0].grow!==0.05)throw new Error("masque : la pastille 2 est sous le vernis, la 1 a sa marge : "+JSON.stringify(mo.map(o=>o.grow)));
  const po=pasteOpenings(0);
  if(po.length!==1||po[0].grow!==-0.07)throw new Error("pâte réduite de 0,07 : "+JSON.stringify(po.map(o=>o.grow)));
  carteVide();
});
/* BROCHES NOMMÉES : « U1.A1 » était ignoré sans un mot. Il se résout par le
   nom de la pastille, par la grille d'un BGA calculé, ou reçoit un numéro
   libre — et le nom reste sur la pastille. */
T("netlist : broches nommées (BGA, diode) reconnues",()=>{
  carteVide();
  const d=JSON.parse(serialize());
  d.fps=[{id:1,ref:"U1",x:10,y:10,pins:3,pads:[
    {n:1,x:0,y:0,w:0.4,h:0.4,shape:"circ",nom:"A1"},{n:2,x:1,y:0,w:0.4,h:0.4,shape:"circ",nom:"A2"},
    {n:3,x:0,y:1,w:0.4,h:0.4,shape:"circ",nom:"B1"}]}];
  loadDoc(d,true);
  const {nets}=parseNetlist('NET "VCC"\n  U1.A2\n  U2.B3\n  D1.K\nNET "GND"\n  U1.B1\n  D1.A\n  R1.2,');
  const vcc=nets.get("VCC").map(n=>n.ref+"."+n.pin).join(" ");
  if(vcc!=="U1.A2 U2.B3 D1.K")throw new Error("lecture : "+vcc);
  if(nets.get("GND")[2].pin!==2)throw new Error("numéro suivi d'une virgule");
  const txt='=== Composants ===\nU1 MCU BGA\nU2 FPGA BGA-16\nD1 1N4148 SOD-123\nR1 10k 0603\n'+
            'NET "VCC"\n  U1.A2\n  U2.B3\n  D1.K\nNET "GND"\n  U1.B1\n  D1.A\n  R1.2\n';
  const r=applyNetlist(txt,false);
  if(r.err)throw new Error(r.err);
  const u1=S.fps.find(f=>f.ref==="U1"), u2=S.fps.find(f=>f.ref==="U2"), d1=S.fps.find(f=>f.ref==="D1");
  if(u1.nets[2]!=="VCC"||u1.nets[3]!=="GND")throw new Error("U1 par le nom des pastilles : "+JSON.stringify(u1.nets));
  /* U2 : BGA calculé de 16 broches, grille 4 × 4 : B3 = rangée 1, colonne 2 → 7 */
  if(u2.style==="bga"&&!u2.pads){
    if(u2.nets[7]!=="VCC")throw new Error("U2.B3 sur la grille : "+JSON.stringify(u2.nets));
  }else if(!Object.values(u2.nets).includes("VCC"))throw new Error("U2.B3 perdu");
  const kd=padsOf(d1).find(q=>q.nom==="K"), an=padsOf(d1).find(q=>q.nom==="A");
  if(!kd||!an||d1.nets[kd.n]!=="VCC"||d1.nets[an.n]!=="GND")
    throw new Error("D1 : K et A reçoivent un numéro et gardent leur nom : "+JSON.stringify(d1.nets));
  /* une seconde importation retrouve les mêmes numéros par le nom */
  const avant=JSON.stringify(d1.nets);
  applyNetlist(txt,false);
  if(JSON.stringify(S.fps.find(f=>f.ref==="D1").nets)!==avant)throw new Error("réimport instable");
  carteVide();
});
/* L'OUTIL DÉCOUPE DE CARTE (Maj+E) : deux coins puis Entrée font un
   rectangle, trois clics ou plus un polygone ; une découpe qui sort du contour
   est refusée ; elle se sélectionne, et Suppr la retire. */
T("outil découpe de carte : rectangle, polygone, refus hors carte, suppression",()=>{
  const garde=JSON.parse(JSON.stringify(S.board));
  try{
    carteVide();S.board={x:0,y:0,w:60,h:40,pts:null};
    setMode("decoupe");
    edgeClick(10,10,true);edgeClick(20,18,true);closeEdge();
    let D=boardCutouts();
    if(D.length!==1||D[0].length!==4||D[0][2].x!==20||D[0][2].y!==18)throw new Error("rectangle : "+JSON.stringify(D));
    if(!S.sel.decoupes.has(D[0]))throw new Error("la découpe posée est sélectionnée");
    setMode("decoupe");
    edgeClick(30,10,true);edgeClick(40,10,true);edgeClick(35,20,true);closeEdge();
    if(boardCutouts().length!==2||boardCutouts()[1].length!==3)throw new Error("polygone");
    setMode("decoupe");
    edgeClick(50,30,true);edgeClick(70,35,true);closeEdge();
    if(boardCutouts().length!==2)throw new Error("une découpe hors carte est refusée");
    setMode("select");clearSel();
    const h=hitTest(15,14,null);
    if(!h||h.decoupe!==boardCutouts()[0])throw new Error("clic dans la découpe : "+JSON.stringify(h));
    selectHit(h,false);deleteSel();
    if(boardCutouts().length!==1||boardCutouts()[0].length!==3)throw new Error("Suppr retire la découpe choisie");
    undo();
    if(boardCutouts().length!==2)throw new Error("Ctrl+Z la rend");
  }finally{ S.board=garde; carteVide(); setMode("select"); }
});
/* L'APLAT DE SÉRIGRAPHIE : dans l'outil Sérigraphie, un polygone plein ;
   deux coins puis Entrée donnent un rectangle plein. */
T("outil aplat de sérigraphie : rectangle et polygone pleins, au Gerber",()=>{
  carteVide();S.drawings=[];
  S.silkShape="aplat";setMode("silk");
  aplatClick(10,10);aplatClick(16,13);closeAplat();
  aplatClick(30,10);aplatClick(36,10);aplatClick(33,15);aplatClick(30,10);
  const ap=S.drawings.filter(d=>d.shape==="poly");
  if(ap.length!==2||ap[0].pts.length!==4||ap[0].pts[2].x!==16||ap[1].pts.length!==3)
    throw new Error("aplats : "+JSON.stringify(ap.map(d=>d.pts)));
  if(ap[0].layer!=="silkT")throw new Error("face : "+ap[0].layer);
  const g=gerberSilk(0);
  if((g.match(/G36\*/g)||[]).length!==2)throw new Error("deux régions pleines au Gerber de sérigraphie");
  undo();
  if(S.drawings.filter(d=>d.shape==="poly").length!==1)throw new Error("Ctrl+Z retire le dernier aplat");
  S.drawings=[];S.silkShape="line";setMode("select");carteVide();
});
/* FORME PAR COUCHE, JUGÉE COUCHE PAR COUCHE : une couronne interne plus
   petite laisse passer une piste que la couronne extérieure gênerait ; là où
   la pastille est retirée, le trou seul compte, et rien ne s'y raccorde. */
T("forme par couche : DRC, routeur et connectivité jugent la vraie forme",()=>{
  carteVide();
  const d=JSON.parse(serialize());
  d.cu=4;d.cuL=[];d.stack=null;
  d.fps=[{id:1,ref:"J1",x:20,y:20,pins:1,nets:{1:"A"},pads:[
    {n:1,x:0,y:0,w:2,h:2,shape:"circ",drill:1,
     parCouche:{"1":{shape:"circ",w:1.4,h:1.4},"2":{shape:"aucune"}}}]}];
  loadDoc(d,true);
  const clr=classOf("B").clr;
  const ligne=(l,y)=>({l,net:"B",w:0.3,x1:10,y1:y,x2:30,y2:y});
  const iso=()=>runDrc().filter(e=>/Isolation piste\/pastille/.test(e.msg));
  /* à 0,3 mm de la couronne de 1,4 mm, mais au ras de celle de 2 mm */
  const y=20+0.7+clr+0.05+0.15;
  S.tracks=[ligne(1,y)];touch();
  if(iso().length)throw new Error("couche 2 : la couronne réduite laisse passer : "+iso()[0].msg);
  S.tracks=[ligne(0,y)];touch();
  if(!iso().length)throw new Error("dessus : la couronne pleine doit gêner");
  /* couche 3 : pas de pastille, le trou seul — loin, rien ; près, un défaut nommé */
  S.tracks=[ligne(2,y)];touch();
  if(iso().length)throw new Error("couche 3 loin du trou : rien");
  S.tracks=[ligne(2,20+0.5+0.1+0.15)];touch();
  const e=iso();
  if(!e.length||!/trou/.test(e[0].msg))throw new Error("couche 3 près du trou : "+JSON.stringify(e.map(o=>o.msg)));
  /* les items du routeur : trois groupes de couches */
  const its=pnsItemsPad(S.fps[0],padsWorld(S.fps[0])[0]);
  if(its.length!==4||its[1].q.w!==1.4||!its[2].trouSeul||its[3].l0!==3)
    throw new Error("items : "+its.map(i=>i.l0+"-"+i.l1+":"+i.q.w).join(" "));
  /* connectivité : du cuivre sur les couches 1, 2 et 4, pas sur la 3 */
  if(padCuLayers(S.fps[0],padsWorld(S.fps[0])[0]).join()!=="0,1,3")throw new Error("couches de cuivre");
  if(!netAtPoint(20,20,1)||netAtPoint(20,20,2))throw new Error("rien ne se raccorde sur la couche sans pastille");
  carteVide();
});
/* LA FENÊTRE D'EMPREINTE règle masque, pâte et forme par couche. */
T("fpSetPad : masque, pâte et forme par couche se règlent",()=>{
  carteVide();
  const fp=mkFp("J5","","",2);fp.x=10;fp.y=10;S.fps.push(fp);
  fpSetPad(fp,0,"drill",0.8);fpSetPad(fp,0,"w",1.6);fpSetPad(fp,0,"h",1.6);
  fpSetPad(fp,0,"mask",0.1);
  fpSetPad(fp,1,"noMask",true);fpSetPad(fp,1,"paste",0.05);
  fpSetPad(fp,0,"parCouche",{l:1,o:{shape:"circ",w:1.2,h:1.2}});
  const q0=fp.pads[0], q1=fp.pads[1];
  if(q0.mask!==0.1||!q1.noMask||q1.paste!==0.05||q0.parCouche[1].w!==1.2)
    throw new Error("réglages : "+JSON.stringify([q0,q1]));
  fpSetPad(fp,1,"noMask",false);fpSetPad(fp,0,"mask",null);fpSetPad(fp,0,"parCouche",{l:1,o:null});
  if(fp.pads[1].noMask||fp.pads[0].mask!=null||fp.pads[0].parCouche)throw new Error("retour à la règle");
  fpSetPad(fp,0,"parCouche",{l:1,o:{shape:"aucune"}});
  if(fp.pads[0].parCouche[1].shape!=="aucune")throw new Error("pastille retirée d'une couche");
  carteVide();
});
/* UNE EMPREINTE DE BIBLIOTHÈQUE ignore le nombre de couches de la carte :
   « int » vaut pour toutes les couches internes, « bas » pour le dessous ;
   une couche nommée l'emporte. */
T("forme par couche de bibliothèque : couches internes et dessous",()=>{
  carteVide();
  const d=JSON.parse(serialize());
  d.cu=6;d.cuL=[];d.stack=null;
  d.fps=[{id:1,ref:"J2",x:20,y:20,pins:1,nets:{1:"A"},pads:[
    {n:1,x:0,y:0,w:2,h:2,shape:"circ",drill:1,
     parCouche:{int:{shape:"circ",w:1.3,h:1.3},bas:{shape:"sharp",w:2.2,h:2.2},"2":{shape:"aucune"}}}]}];
  loadDoc(d,true);
  const q=padsWorld(S.fps[0])[0];
  const f=l=>{const c=padSurCouche(q,l);return c?c.shape+c.w:"-";};
  const vu=[0,1,2,3,4,5].map(f).join(" ");
  if(vu!=="circ2 circ1.3 - circ1.3 circ1.3 sharp2.2")throw new Error("couche par couche : "+vu);
  const a=serialize();loadDoc(JSON.parse(a),true);
  if(serialize()!==a)throw new Error("aller-retour non neutre");
  if(pnsItemsPad(S.fps[0],padsWorld(S.fps[0])[0]).length!==5)throw new Error("items du routeur");
  carteVide();
});
T("ouverture Gerber : un angle non entier n'est pas arrondi au degré",()=>{
  const A=apSet();
  apForPad(A,{x:0,y:0,w:2,h:1,shape:"sharp",rot:12.5*Math.PI/180},0);
  // 12,5° horaire à l'écran = 347,5° trigonométrique dans le Gerber (y vers le haut)
  if(!/RRECT,2\.0*X1\.0*X347\.5\b/.test(A.defs.join(" ")))
    throw new Error("angle de flash : "+A.defs.join(" "));
});
T("ouverture Gerber : les coins flashés sont ceux dessinés, y retourné",()=>{
  const q={x:0,y:0,w:2,h:1,shape:"sharp",rot:30*Math.PI/180};
  const A=apSet();apForPad(A,q,0);
  const a=+A.defs[0].match(/X([\d.]+)\*%$/)[1]*Math.PI/180;
  const k=p=>p.map(([x,y])=>x.toFixed(3)+","+y.toFixed(3)).sort().join(" ");
  const dessin=k(padWorldPts(q,0).map(p=>[p.x,-p.y]));
  const macro=k([[-1,-.5],[1,-.5],[1,.5],[-1,.5]].map(([x,y])=>[x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)]));
  if(dessin!==macro)throw new Error("coins : dessin "+dessin+" / Gerber "+macro);
  // oblong dressé : les disques de la macro sur le grand axe dessiné
  const o={x:0,y:0,w:1,h:3,shape:"oval",rot:30*Math.PI/180}, B=apSet();apForPad(B,o,0);
  const v=B.defs[0].match(/OBR,[^X]+X[^X]+X([-\d.]+)X([-\d.]+)X/);
  const P=padWorldPts(o,0), bout=P.reduce((m,p)=>Math.hypot(p.x,p.y)>Math.hypot(m.x,m.y)?p:m);
  if(!v||Math.abs(bout.x*+v[2]-(-bout.y)*+v[1])>1e-3)throw new Error("oblong : "+B.defs[0]+" bout "+bout.x+","+bout.y);
});
T("pastille oblongue dressée : un vrai contour de gélule",()=>{
  const q={x:0,y:0,w:1,h:3,shape:"oval",rot:0};
  const aire=Math.abs(signedArea(padWorldPts(q,0)));
  if(Math.abs(aire-(3-(4-Math.PI)*0.25))>0.02)throw new Error("aire "+aire.toFixed(3)+" pour ≈ 2,785");
  // piste qui entre par le bout bas et ressort par le flanc droit, bouts dehors
  const d=segPadDist({x1:0.1,y1:-1.7,x2:0.8,y2:0.4,w:0.1},q);
  if(d>-0.049)throw new Error("la piste traverse la pastille : écart "+d);
});
T("DRC : pistes, vias et pastilles tiennent la marge au bord",()=>{
  carteVide();
  const edge=S.rule.edge, bd=S.board;S.rule.edge=0.4;
  S.board={x:0,y:0,w:50,h:50,pts:null};
  S.tracks.push({l:0,net:"A",w:0.2,x1:0.3,y1:10,x2:10,y2:10},{l:0,net:"A",w:0.2,x1:5,y1:15,x2:10,y2:15});
  S.vias.push({x:0.6,y:20,d:0.8,drill:0.4,a:0,b:1,net:"A"});
  const fp=mkFp("R9","1k","0603",1);fp.x=10;fp.y=30;
  fp.pads=[{n:1,x:-9.1,y:0,w:2,h:1,shape:"sharp"},
           {n:2,x:-8.75,y:3,w:2,h:1,shape:"sharp"}];S.fps.push(fp);   // 2 : à 0,25 mm du bord, comme une embase SMA
  touch();
  const m=runDrc().map(e=>e.msg).filter(t=>/contour/.test(t));
  S.rule.edge=edge;S.board=bd;carteVide();
  if(m.filter(t=>/^Piste hors du contour/.test(t)).length!==1)throw new Error("piste à 0,2 mm du bord : "+m.join(" | "));
  if(!m.some(t=>/^Via hors du contour/.test(t)))throw new Error("via à 0,2 mm du bord : "+m.join(" | "));
  if(!m.some(t=>/^Pastille R9\.1 hors du contour/.test(t)))throw new Error("pastille qui déborde : "+m.join(" | "));
  if(m.some(t=>/^Pastille R9\.2/.test(t)))throw new Error("pastille au ras du bord, dans la carte : "+m.join(" | "));
});
T("pastille chanfreinée sous la carte : le coin suit le miroir",()=>{
  carteVide();
  const d=JSON.parse(serialize());
  const pad={n:1,x:0,y:0,w:2,h:1,shape:"chamfer",chamfer:0.3,chamferCorners:"pin1"};
  d.fps=[{id:1,ref:"J1",x:10,y:10,pins:1,pads:[pad]},{id:2,ref:"J2",x:30,y:10,pins:1,side:1,pads:[pad]}];
  loadDoc(d,true);
  const k=(fp,sx)=>padWorldPts(padsWorld(fp)[0]).map(p=>((p.x-fp.x)*sx).toFixed(3)+","+(p.y-fp.y).toFixed(3)).sort().join(" ");
  const [h,b]=S.fps;
  carteVide();
  if(!b.side)throw new Error("J2 devait être dessous");
  if(k(h,1)!==k(b,-1))throw new Error("dessus "+k(h,1)+" / dessous retourné "+k(b,-1));
});
T("positions.csv : rotation anti-horaire, comme le CPL",()=>{
  carteVide();
  for(const [i,r] of [[1,90],[2,0],[3,-90]]){const f=mkFp("R"+i,"1k","0603",2);f.x=5*i;f.y=5;f.rot=r;S.fps.push(f);}
  touch();
  const rot=positionsCsvText().trim().split(/\r?\n/).slice(1).map(l=>l.split(",")[5]).join(" ");
  carteVide();
  if(rot!=="270 0 90")throw new Error("rotations : "+rot);
});
T("IPC-D-356 : deux nets ne partagent jamais un nom tronqué",()=>{
  carteVide();
  ["/ALIM/VBUS_PROT","/ALIM/VBUS_PROT2","Vcc","VCC"].forEach((n,i)=>S.vias.push({x:5+5*i,y:5,d:0.8,drill:0.4,a:0,b:1,net:n}));
  touch();
  const t=ipcNetlist(), noms=t.split("\n").filter(l=>/^3[12]7/.test(l)).map(l=>l.slice(3,17));
  const t2=ipcNetlist();
  carteVide();
  if(new Set(noms).size!==4)throw new Error("noms : "+noms.join("|"));
  if(noms.some(n=>n.trim().length>14))throw new Error("plus de 14 caractères");
  if(t.split("\n").slice(2).join("\n")!==t2.split("\n").slice(2).join("\n"))throw new Error("deux exports différents");
});
T("historique : borné en mémoire autant qu'en nombre",()=>{
  const gros="x".repeat(Math.ceil(UNDO_BUDGET/4));
  const pile=[];
  for(let i=0;i<10;i++)pile.push(gros+i);
  histBorner(pile);
  if(pile.length>4||pile[pile.length-1]!==gros+9)
    throw new Error("les plus récents qui tiennent attendus : "+pile.length);
  const enorme=["x".repeat(UNDO_BUDGET+10)];
  histBorner(enorme);
  if(enorme.length!==1)throw new Error("le dernier instantané se garde toujours");
  const petits=[];
  for(let i=0;i<UNDO_MAX+5;i++)petits.push("{}");
  histBorner(petits);
  if(petits.length!==UNDO_MAX)throw new Error("plafond en nombre : "+petits.length);
});
T("historique : un flot de lots de Claude se fond, les étapes de l'utilisateur restent",()=>{
  const pile=[];
  for(let i=0;i<30;i++){pile.push('{"u":'+i+'}');histBorner(pile);}
  for(let i=0;i<200;i++){pile.push('{"c":'+i+'} ');histBorner(pile);}
  if(pile.length!==UNDO_MAX)throw new Error("plafond : "+pile.length);
  if(pile.slice(0,30).some((t,i)=>t!=='{"u":'+i+'}'))throw new Error("une étape de l'utilisateur est partie");
  if(pile[UNDO_MAX-1]!=='{"c":199} ')throw new Error("le dernier lot de Claude doit rester à part");
  // pile de l'utilisateur seul : les plus anciennes partent, comme avant
  const seul=[];
  for(let i=0;i<UNDO_MAX+3;i++){seul.push('{"u":'+i+'}');histBorner(seul);}
  if(seul[0]!=='{"u":3}')throw new Error("plus ancienne gardée : "+seul[0]);
  // l'étape poussée par un lot est marquée, et se relit ; le document des essais suivants revient
  const garde={doc:serialize(),undo:S.undo.slice(),redo:S.redo.slice(),dirty:S.dirty};
  try{
    loadDoc(exemple1());
    S.undo.length=0;
    const doc=serialize();
    ECRITURE_CAO.pousser();
    if(S.undo[0]!==doc+" ")throw new Error("instantané de Claude non marqué");
    S.fps[0].x+=3;
    undo();
    if(serialize()!==doc)throw new Error("Ctrl+Z ne relit pas l'instantané marqué");
  }finally{
    loadDoc(JSON.parse(garde.doc),true);
    S.undo=garde.undo;S.redo=garde.redo;S.dirty=garde.dirty;
  }
});
T("document : formes, rotations et origine déplacée se relisent",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();touch();
  const fp=mkFp("J1","","",4);
  fp.x=20;fp.y=15;fp.nets={1:"GND"};S.fps.push(fp);
  fpFreeze(fp);
  fpSetPad(fp,0,"shape","oval");fpSetPad(fp,0,"rot",45);
  fpSetPad(fp,1,"shape","sharp");
  fpSetPad(fp,2,"shape","circ");
  for(const q of fp.pads)q.x=r4(q.x-1.27);   // origine écartée du centre, comme un fichier de la LIB
  touch();
  const doc=docObj();
  const d=firstDiff(JSON.parse(JSON.stringify(doc)),
                    normDoc(JSON.parse(JSON.stringify(doc))),"doc");
  if(d)throw new Error("la relecture a changé le document : "+d);
  const relu=normDoc(JSON.parse(JSON.stringify(doc))).fps[0];
  if(relu.pads[0].shape!=="oval"||relu.pads[0].rot!==45)
    throw new Error("forme ou rotation perdue : "+JSON.stringify(relu.pads[0]));
  if(relu.pads[1].shape!=="sharp")throw new Error("angles droits perdus");
  /* un fichier retouché : forme inventée, angle absurde */
  const b=normDoc({fps:[{ref:"U9",pins:1,
    pads:[{n:1,x:0,y:0,w:1,h:1,shape:"losange",rot:"beaucoup"},
          {n:2,x:2,y:0,w:1,h:1,shape:"oval",rot:-450}]}]}).fps[0];
  if(b.pads[0].shape!=="rect"||b.pads[0].rot!==0)
    throw new Error("forme et angle illisibles : valeurs sûres attendues : "+
      JSON.stringify(b.pads[0]));
  if(b.pads[1].rot!==270)throw new Error("-450° vaut 270° : "+b.pads[1].rot);
});

/* =============================================================================
   Repère de broche 1
   ============================================================================= */
T("repère de broche 1 : d'office là où il sert, pas sur un passif",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();touch();
  const mk=(ref,pkg,pins)=>{const f=mkFp(ref,"",pkg,pins||0);f.x=40;f.y=30;
    S.fps.push(f);return f;};
  const u1=mk("U1","SOIC-8",8), r1=mk("R1","0603"), c1=mk("C1","0603");
  const l1=mk("L1","0805"), d1=mk("D1","SOD-123"), ce=mk("C2","TO-92",2);
  touch();
  if(!fpMark(u1))throw new Error("un circuit intégré a besoin de son repère");
  if(fpMark(r1))throw new Error("une résistance n'a pas de sens de pose");
  if(fpMark(l1))throw new Error("une inductance non plus");
  if(fpMark(c1))throw new Error("un condensateur CMS non polarisé non plus");
  if(!fpMark(d1))throw new Error("une diode est polarisée : le repère reste");
  if(!fpMark(ce))throw new Error("un condensateur non-CMS peut être polarisé : "+
    "le repère vaut mieux qu'un doute");
  /* la place d'usine est dehors, du côté de la broche 1 */
  const m=fpMark(u1), p1=padsOf(u1)[0];
  if(Math.hypot(m.x-p1.x,m.y-p1.y)<Math.max(p1.w,p1.h)/2)
    throw new Error("le point ne doit pas être posé sur le cuivre");
  if(Math.abs(m.x)<Math.abs(p1.x))throw new Error("il est plus dehors que la pastille");
  if(m.d!==MARK_D)throw new Error("diamètre d'usine attendu : "+m.d);
});
T("repère de broche 1 : montré, déplacé, retiré, et le document s'en souvient",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();touch();
  const fp=mkFp("R1","10k","0603",2);
  fp.x=30;fp.y=20;S.fps.push(fp);touch();
  if(fpMark(fp))throw new Error("une résistance n'en a pas d'office");
  /* on en veut un quand même : il est écrit, et la règle ne décide plus */
  fpSetMark(fp,true);
  const m=fpMark(fp);
  if(!m)throw new Error("la case cochée devait poser un point");
  if(!fpMoveMark(fp,1.5,-1.2))throw new Error("le déplacement devait aboutir");
  if(fpMoveMark(fp,1.5,-1.2))throw new Error("reposer au même endroit ne change rien");
  fpSetMarkD(fp,0.8);
  const m2=fpMark(fp);
  if(m2.x!==1.5||m2.y!==-1.2||m2.d!==0.8)throw new Error("point mal réglé : "+JSON.stringify(m2));
  /* retiré à la main : la règle automatique ne doit pas le faire revenir */
  fpSetMark(fp,false);
  if(fpMark(fp))throw new Error("retiré, il reste retiré");
  const u=mkFp("U1","","SOIC-8",8);
  u.x=50;u.y=20;fpSetMark(u,false);S.fps.push(u);touch();
  if(fpMark(u))throw new Error("retiré sur un CI aussi");
  /* aller-retour par le document, dans les deux états */
  const doc=docObj();
  const d=firstDiff(JSON.parse(JSON.stringify(doc)),
                    normDoc(JSON.parse(JSON.stringify(doc))),"doc");
  if(d)throw new Error("la relecture a changé le document : "+d);
  const relu=normDoc(JSON.parse(JSON.stringify(doc)));
  if(fpMark(relu.fps.find(f=>f.ref==="U1")))
    throw new Error("le retrait devait survivre à la relecture");
  /* un fichier retouché : ni point illisible, ni diamètre absurde */
  const b=normDoc({fps:[{ref:"U9",pins:2,mark:{x:"ici",y:0}},
                        {ref:"U8",pins:2,mark:{x:1,y:1,d:900}},
                        {ref:"U7",pins:2,mark:"oui"}]}).fps;
  if(b[0].mark)throw new Error("un point sans coordonnées est écarté");
  if(b[1].mark.d>10)throw new Error("diamètre borné : "+b[1].mark.d);
  if(b[2].mark)throw new Error("un point qui n'est pas un point est écarté");
});
T("Propriétés : point de broche 1, contour imprimé et retour au calcul ont leurs champs, Ctrl+Z compris",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();touch();
  try{
    let fp=mkFp("R1","10k","0603",2);
    fp.x=30;fp.y=20;S.fps.push(fp);touch();
    clearSel();S.sel.fps.add(fp.id);refreshPanels();
    const h=()=>$("props").innerHTML;
    if(/id="pMark" checked/.test(h())||/id="pMarkX"/.test(h()))throw new Error("une résistance n'a pas de point d'office");
    S.undo.length=0;
    $("pMark").checked=true;$("pMark").onchange({target:$("pMark")});
    if(!fpMark(fp)||S.undo.length!==1)throw new Error("la case devait poser le point, en une étape");
    if(!/id="pMarkX"/.test(h()))throw new Error("le point posé, ses champs paraissent");
    $("pMarkX").value="1.5";$("pMarkX").onchange();
    $("pMarkD").value="0.8";$("pMarkD").onchange();
    const m=fpMark(fp);
    if(m.x!==1.5||m.d!==0.8)throw new Error("point mal réglé : "+JSON.stringify(m));
    undo();
    fp=S.fps.find(f=>f.ref==="R1");             // l'historique relit le document : un nouvel objet
    if(fpMark(fp).d!==MARK_D)throw new Error("Ctrl+Z devait rendre le diamètre");
    // contour : un coin saisi, puis « Contour automatique »
    clearSel();S.sel.fps.add(fp.id);refreshPanels();
    const auto=JSON.stringify(bodyOf(fp));
    $("pBx1").value="-3";$("pBx1").onchange();
    if(bodyOf(fp).x1!==-3)throw new Error("le coin X1 devait être pris : "+JSON.stringify(bodyOf(fp)));
    if(!/id="pBodyAuto"/.test(h()))throw new Error("contour imposé : le bouton « automatique » paraît");
    $("pBodyAuto").onclick();
    if(fp.body||JSON.stringify(bodyOf(fp))!==auto)throw new Error("le contour devait revenir au calcul");
    // empreinte dessinée à la main : le bouton la rend au boîtier
    const u=mkFp("U1","","SOIC-8",8);
    u.x=50;u.y=20;S.fps.push(u);touch();
    const attendu=JSON.stringify(padsOf(u));
    fpSetPad(u,0,"x",-9);fpSetPad(u,0,"y",-9);touch();
    clearSel();S.sel.fps.add(u.id);refreshPanels();
    if(!/id="pFpGeneric"/.test(h()))throw new Error("le bouton de retour au calcul manque");
    $("pFpGeneric").onclick({preventDefault(){}});
    if(fpFree(u)||JSON.stringify(padsOf(u))!==attendu)throw new Error("le SOIC-8 devait être reposé");
    if(/pFpGeneric/.test(pkgNote(u)))throw new Error("calculée, plus de bouton");
  }finally{S.fps=[];touch();clearSel();}
});
T("sérigraphie : le point sort sur le film, et seulement s'il existe",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();touch();
  const u=mkFp("U1","","SOIC-8",8);
  u.x=30;u.y=25;S.fps.push(u);touch();
  const film=gerberSilk(0);
  if(!/%ADD\d+C,0\.4000\*%/.test(film))
    throw new Error("le point de repère devait donner une ouverture C,0.4");
  /* le diamètre réglé est celui du film */
  fpSetMark(u,true);fpSetMarkD(u,0.9);touch();
  if(!/%ADD\d+C,0\.9000\*%/.test(gerberSilk(0)))
    throw new Error("le diamètre réglé devait sortir tel quel");
  /* retiré : plus rien */
  fpSetMark(u,false);touch();
  if(/%ADD\d+C,0\.[49]000\*%/.test(gerberSilk(0)))
    throw new Error("point retiré : rien ne doit sortir");
  /* une résistance n'en a pas, et le film s'en passe aussi */
  S.fps=[];
  const r=mkFp("R1","","0603",2);
  r.x=30;r.y=25;S.fps.push(r);touch();
  if(/%ADD\d+C,0\.4000\*%/.test(gerberSilk(0)))
    throw new Error("pas de repère sur un passif, film compris");
});

if(require.main===module)require("./commun.js").fin();
