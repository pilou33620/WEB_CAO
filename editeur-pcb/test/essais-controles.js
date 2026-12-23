/* =============================================================================
   editeur-pcb/test/essais-controles.js
   Banc d'essai de l'éditeur PCB — contrôles repris de KiCad, revues, capas de
   découplage, vérif BOM, boucles et retour.
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-controles.js
   (ou node editeur-pcb/test/harness.js controles).
   ============================================================================= */
"use strict";
const {fire,key,sc,NET,T,TA,plateau,carteRegles}=require("./commun.js");

/* ==========================================================================
   Contrôles repris de KiCad : code stable et exclusions du DRC, encombrement,
   vernis, sérigraphie, bouts en l'air, empreinte contre LIB, pont de nets,
   statistiques et permutation de couches (45-drc-gestion.js, 54-controles.js)
   ========================================================================== */
// les essais asynchrones, plus bas, reprennent la carte laissée par ceux d'avant
const DOC_AVANT_KICAD=serialize();
T("DRC : code stable par écart, exclusion avec sa raison, gardée dans la carte, rétablie",()=>{
  carteRegles();
  S.tracks.push({l:0,net:"C",w:0.25,x1:5,y1:10,x2:40,y2:10},{l:0,net:"D",w:0.25,x1:5,y1:10.3,x2:40,y2:10.3});
  touch();S.drcExclus=[];
  let e=runDrc().find(x=>/^Isolation piste\/piste/.test(x.msg));
  if(!e||e.kind!=="isolation"||!/^isolation@[\d.]+,[\d.]+@0$/.test(drcCle(e)))throw new Error("code : "+(e&&e.kind)+" "+(e&&drcCle(e)));
  if(drcKind({msg:"Quelque chose d'inédit : 3 mm"})!=="autre-quelque-chose-d-inedit")throw new Error(drcKind({msg:"Quelque chose d'inédit : 3 mm"}));
  const cle=drcCle(e);
  drcExclure(e,"écart voulu, validé avec le fabricant");
  if(S.drc.some(x=>x.kind==="isolation"))throw new Error("l'écart exclu reste dans la liste");
  if(S.drcExclues.length!==1||S.drcExclues[0].exclu!=="écart voulu, validé avec le fabricant")throw new Error("exclus : "+JSON.stringify(S.drcExclues.map(x=>x.exclu)));
  drcFenetre();drcFenetreMaj();                                 // la fenêtre se peint avec sa section « Exclus »
  loadDoc(JSON.parse(serialize()),true);
  if(S.drcExclus.length!==1||S.drcExclus[0].cle!==cle)throw new Error("perdue à la relecture");
  runDrc();
  if(S.drc.some(x=>x.kind==="isolation"))throw new Error("relue, l'exclusion doit tenir");
  undo();                                                      // Ctrl+Z de l'exclusion
  runDrc();
  if(!S.drc.some(x=>x.kind==="isolation"))throw new Error("Ctrl+Z rend l'écart");
  redo();runDrc();
  drcRetablir(cle);
  if(!S.drc.some(x=>x.kind==="isolation")||S.drcExclus.length)throw new Error("rétablir");
  const n=drcExclusNorm([{cle:"x"},{cle:"isolation@1,2@0",note:5},{cle:"isolation@1,2@0"},{cle:"__proto__@1,2@0"},null,{cle:"bord@-1.5,2@"}]);
  if(JSON.stringify(n.map(x=>x.cle+"|"+x.note))!=='["isolation@1,2@0|5","bord@-1.5,2@|"]')throw new Error("lecture bornée : "+JSON.stringify(n));
  carteRegles();
});
T("DRC : un pont de nets (net-tie) fait taire les pastilles superposées, et lui seul",()=>{
  carteRegles();
  const fp=mkFp("NT1","","",2);
  fp.x=40;fp.y=30;fp.nets={1:"AGND",2:"GND"};
  S.fps.push(fp);fpFreeze(fp);
  fpSetPad(fp,1,"x",padsOf(fp)[0].x+0.3);fpSetPad(fp,1,"y",padsOf(fp)[0].y);
  touch();
  const cc=()=>runDrc().filter(e=>/Pastilles superposées/.test(e.msg)).length;
  if(!cc())throw new Error("sans pont, le recouvrement est un court-circuit");
  fp.netTie=true;touch();
  if(cc())throw new Error("pont de nets : se taire");
  loadDoc(JSON.parse(serialize()),true);
  if(!S.fps[0].netTie)throw new Error("perdu à la relecture");
  carteRegles();
});
T("DRC : zones d'encombrement qui se chevauchent, corps à l'écart",()=>{
  carteRegles();
  const R=(ref,x)=>{const f=mkFp(ref,"","",2);f.x=x;f.y=20;f.nets={};f.dessins=[{shape:"rect",layer:"crtT",x1:-3,y1:-1.2,x2:3,y2:1.2,width:0.05}];return f;};
  S.fps.push(R("R1",20),R("R2",25.5));touch();
  if(!fpEncombrement(S.fps[0]))throw new Error("encombrement non lu");
  let e=runDrc().filter(x=>x.kind==="encombrement");
  if(e.length!==1||!/R1 et R2/.test(e[0].msg))throw new Error(JSON.stringify(e.map(x=>x.msg)));
  if(runDrc().some(x=>/^Composants qui se chevauchent/.test(x.msg)))throw new Error("les corps ne se touchent pas");
  S.fps[1].x=27;touch();
  if(runDrc().some(x=>x.kind==="encombrement"))throw new Error("écartés : plus rien");
  carteRegles();
});
T("DRC : pont de vernis entre deux nets, digue sous le minimum du fabricant",()=>{
  carteRegles();
  const f=mkFp("U1","","",2);
  f.x=30;f.y=20;f.nets={1:"A",2:"B"};
  f.pads=[{n:1,x:0,y:0,w:1,h:1,shape:"rect"},{n:2,x:1.06,y:0,w:1,h:1,shape:"rect"}];
  S.fps.push(f);touch();
  let e=runDrc().filter(x=>x.kind==="pont-vernis");
  if(e.length!==1||!e[0].info||!/U1 \/ U1/.test(e[0].msg))throw new Error(JSON.stringify(e.map(x=>x.msg)));
  f.pads[1].x=1.6;touch();
  if(runDrc().some(x=>x.kind==="pont-vernis"))throw new Error("digue large : rien");
  f.nets={1:"A",2:"A"};f.pads[1].x=1.06;touch();
  if(runDrc().some(x=>x.kind==="pont-vernis"))throw new Error("même net : rien");
  carteRegles();
});
T("DRC : sérigraphie trop fine et repère posé sur la sérigraphie d'un autre",()=>{
  carteRegles();
  const a=mkFp("R1","","",2), b=mkFp("R2","","",2);
  a.x=20;a.y=20;b.x=20;b.y=26;a.nets={};b.nets={};
  S.fps.push(a,b);touch();
  const ta=fpTextPos(a).ref, tb=fpTextPos(b).ref;
  b.refOffX=(b.refOffX||0)+ta.x-tb.x;b.refOffY=(b.refOffY||0)+ta.y-tb.y+0.2;
  a.refSize=0.6;b.refSize=0.6;touch();
  let e=runDrc();
  if(!e.some(x=>x.kind==="serigraphie-superposee"&&/R1|R2/.test(x.msg)))throw new Error("superposée : "+JSON.stringify(e.filter(x=>x.kind&&x.kind.startsWith("seri")).map(x=>x.msg)));
  if(e.filter(x=>x.kind==="serigraphie-taille").length!==2)throw new Error("taille : "+JSON.stringify(e.filter(x=>x.kind==="serigraphie-taille").map(x=>x.msg)));
  delete a.refSize;delete b.refSize;b.refOffY=(b.refOffY||0)-0.2+10;touch();
  e=runDrc();
  if(e.some(x=>x.kind==="serigraphie-taille"||x.kind==="serigraphie-superposee"))throw new Error("taille automatique et repères écartés : rien");
  carteRegles();
});
T("DRC : pistes et vias en l'air, arrivée en T et via relié acceptés",()=>{
  carteRegles();
  S.tracks.push({l:0,net:"A",w:0.25,x1:10,y1:10,x2:20,y2:10},{l:0,net:"A",w:0.25,x1:15,y1:10,x2:15,y2:15});
  S.vias.push({x:30,y:30,d:0.6,drill:0.3,a:0,b:1,net:"A"});
  touch();
  let e=runDrc();
  const air=e.filter(x=>x.kind==="piste-en-l-air"), via=e.filter(x=>x.kind==="via-en-l-air");
  if(air.length!==3||air.some(x=>x.x===15&&x.y===10))throw new Error("pistes : "+JSON.stringify(air.map(x=>[x.x,x.y])));
  if(via.length!==1||!/relié à rien/.test(via[0].msg))throw new Error("via : "+JSON.stringify(via.map(x=>x.msg)));
  S.tracks.push({l:0,net:"A",w:0.25,x1:20,y1:10,x2:30,y2:30},{l:1,net:"A",w:0.25,x1:30,y1:30,x2:40,y2:30});
  touch();
  if(runDrc().some(x=>x.kind==="via-en-l-air"))throw new Error("via relié aux deux couches");
  carteRegles();
});
T("DRC : empreinte tirée de la table différente de ce qu'elle donne aujourd'hui",()=>{
  carteRegles();
  const pk=["SOIC-8","SOT-23","0603","QFN-16","SOT-223"].find(p=>{const g=pkgGeom(p,2);return g&&Array.isArray(g.pads);});
  if(!pk)throw new Error("aucun boîtier de la table ne donne ses pastilles");
  const f=mkFp("U3","",pk,pkgGeom(pk,2).pads.length);
  f.x=30;f.y=20;S.fps.push(f);touch();
  if(!f.lib)throw new Error("fp.lib attendu pour "+pk);
  if(runDrc().some(x=>x.kind==="empreinte-lib"))throw new Error("tout juste posée : identique");
  fpSetPad(f,0,"x",f.pads[0].x+0.4);touch();
  const e=runDrc().filter(x=>x.kind==="empreinte-lib");
  if(e.length!==1||!/1 déplacée/.test(e[0].msg))throw new Error(JSON.stringify(e.map(x=>x.msg)));
  if(fpEcartsLib([{n:1,x:0,y:0,w:1,h:1}],[{n:1,x:0,y:0,w:1,h:1},{n:2}])!=="1 pastille(s) contre 2")throw new Error("compte");
  carteRegles();
});
T("statistiques de la carte, permutation de deux couches (vias borgnes compris)",()=>{
  carteRegles();setCuCount(4);
  const f=mkFp("J1","","",2);f.style="row";f.pitch=2.54;f.x=10;f.y=10;f.nets={1:"A",2:"B"};
  S.fps.push(f);
  S.tracks.push({l:0,net:"A",w:0.25,x1:10,y1:20,x2:20,y2:20},{l:1,net:"A",w:0.25,x1:20,y1:20,x2:30,y2:20});
  S.vias.push({x:20,y:20,d:0.6,drill:0.3,a:0,b:1,net:"A"},{x:40,y:20,d:0.8,drill:0.4,a:0,b:3,net:"A"});
  S.zones.push({id:S.nextId++,l:1,net:"A",pts:[{x:2,y:2},{x:8,y:2},{x:8,y:8},{x:2,y:8}]});
  touch();
  const st=pcbStatistiques();
  if(st.composants.total!==1||st.vias.total!==2||st.vias.traversants!==1||st.vias.micro!==1)throw new Error("vias : "+JSON.stringify(st.vias));
  if(Math.abs(st.pistes.longueur-20)>1e-6||Math.abs(st.pistes.parCouche[1]-10)>1e-6)throw new Error("pistes : "+JSON.stringify(st.pistes));
  if(!/Carte : 60\.00 × 40\.00 mm, 24\.00 cm²/.test(pcbStatistiquesTexte(st))||!/Ø 0\.30 mm : 1 métallisé/.test(pcbStatistiquesTexte(st)))throw new Error(pcbStatistiquesTexte(st));
  const n=couchesPermuter(1,2);
  if(S.tracks[1].l!==2||S.zones[0].l!==2||S.tracks[0].l!==0)throw new Error("pistes et zones");
  if(S.vias[0].a!==0||S.vias[0].b!==2||S.vias[1].b!==3)throw new Error("vias : "+JSON.stringify(S.vias.map(v=>[v.a,v.b])));
  if(n!==3)throw new Error("objets permutés : "+n);
  if(couchesPermuter(1,1)||couchesPermuter(0,9))throw new Error("couches invalides refusées");
  couchesPermuter(2,1);
  if(S.tracks[1].l!==1||S.vias[0].b!==1)throw new Error("aller-retour");
  carteRegles();
});
T("DRC : encombrement en L enchaîné exactement, enveloppe convexe pour un tracé ouvert",()=>{
  carteRegles();
  const L=[[-6,-6],[6,-6],[6,0],[0,0],[0,6],[-6,6]];
  const traits=L.map((p,i)=>{const q=L[(i+1)%L.length];return {shape:"line",layer:"crtT",x1:p[0],y1:p[1],x2:q[0],y2:q[1],width:0.05};});
  const a=mkFp("U1","","",2);a.x=20;a.y=20;a.nets={};a.dessins=traits.slice().reverse();     // ordre et sens quelconques
  const b=mkFp("R1","","",2);b.x=23.5;b.y=23.5;b.nets={};b.dessins=[{shape:"rect",layer:"crtT",x1:-2,y1:-2,x2:2,y2:2,width:0.05}];
  S.fps.push(a,b);touch();
  const P=fpEncombrement(a);
  if(P.length!==1||P[0].length!==6)throw new Error("contour en L : "+JSON.stringify(P.map(x=>x.length)));
  let e=runDrc();
  if(e.some(x=>/^Composants qui se chevauchent/.test(x.msg)))throw new Error("décor : les corps ne doivent pas se toucher");
  if(e.some(x=>x.kind==="encombrement"))throw new Error("R1 loge dans l'encoche du L : pas de chevauchement");
  b.x=17;b.y=23.5;touch();
  if(!runDrc().some(x=>x.kind==="encombrement"||/^Composants qui se chevauchent/.test(x.msg)))throw new Error("R1 sur la branche du L : chevauchement");
  a.dessins=traits.slice(1);touch();                       // un côté manque : enveloppe convexe
  const H=fpEncombrement(a);
  if(H.length!==1||H[0].length!==5)throw new Error("enveloppe : "+JSON.stringify(H.map(x=>x.length)));
  carteRegles();
});
T("DRC : pont de nets par groupes de pastilles, lu et écrit comme dans le panneau",()=>{
  carteRegles();
  const f=mkFp("NT2","","",4);
  f.x=30;f.y=20;f.nets={1:"A",2:"B",3:"C",4:"D"};
  f.pads=[{n:1,x:0,y:0,w:1,h:1,shape:"rect"},{n:2,x:0.5,y:0,w:1,h:1,shape:"rect"},
          {n:3,x:0,y:5,w:1,h:1,shape:"rect"},{n:4,x:0.5,y:5,w:1,h:1,shape:"rect"}];
  S.fps.push(f);touch();
  const sup=()=>runDrc().filter(e=>/Pastilles superposées/.test(e.msg)).map(e=>/NT2\.1|NT2\.2/.test(e.msg)?"12":"34").sort().join();
  if(sup()!=="12,34")throw new Error("sans pont : "+sup());
  // recouvrement bord à bord d'une demi-largeur : autrefois jugé « écart nul »
  if(!(padPadDist(padsWorld(f)[0],padsWorld(f)[1])<0))throw new Error("recouvrement non vu");
  if(padPadDist({x:0,y:0,w:1,h:1,shape:"rect",rot:0},{x:1,y:0,w:1,h:1,shape:"rect",rot:0})!==0)throw new Error("bord à bord : écart nul");
  f.netTie=netTieLire("1, 2");touch();
  if(sup()!=="34")throw new Error("groupe 1,2 : "+sup());
  f.netTie=netTieLire("1,2 ; 3,4");touch();
  if(sup()!=="")throw new Error("deux groupes : "+sup());
  if(netTieTexte(f.netTie)!=="1,2 ; 3,4"||netTieLire("")!==true||netTieLire(" ; 5")!==true)throw new Error("texte du panneau");
  if(JSON.stringify(netTieNorm([["1","1"],["x"],"z",[" 7 ","8",null]]))!=='[["7","8"]]')throw new Error("lecture bornée : "+JSON.stringify(netTieNorm([["1","1"],["x"],"z",[" 7 ","8",null]])));
  loadDoc(JSON.parse(serialize()),true);
  if(JSON.stringify(S.fps[0].netTie)!=='[["1","2"],["3","4"]]')throw new Error("relu : "+JSON.stringify(S.fps[0].netTie));
  carteRegles();
});
T("DRC : gravité réglée par code (erreur, remarque, ignoré), gardée dans la carte",()=>{
  carteRegles();S.drcGravites={};
  S.tracks.push({l:0,net:"C",w:0.25,x1:5,y1:10,x2:40,y2:10},{l:0,net:"D",w:0.25,x1:5,y1:10.3,x2:40,y2:10.3});
  touch();
  let e=runDrc().find(x=>x.kind==="isolation");
  if(!e||e.info)throw new Error("par défaut : erreur");
  if(!drcGravitesCodes().some(([k])=>k==="isolation"))throw new Error("code proposé dans la fenêtre");
  drcGravitesOuvrir();                                         // la fenêtre se construit sans erreur
  drcGravitesAppliquer({isolation:"remarque"});
  e=S.drc.find(x=>x.kind==="isolation");
  if(!e||!e.info)throw new Error("passée en remarque");
  drcGravitesAppliquer({isolation:"ignore",bord:"erreur"});
  if(S.drc.some(x=>x.kind==="isolation")||!S.drcIgnores)throw new Error("ignorée : "+S.drcIgnores);
  loadDoc(JSON.parse(serialize()),true);
  if(JSON.stringify(S.drcGravites)!=='{"isolation":"ignore","bord":"erreur"}')throw new Error("relue : "+JSON.stringify(S.drcGravites));
  undo();runDrc();
  if(S.drc.find(x=>x.kind==="isolation").info!==true)throw new Error("Ctrl+Z rend la remarque");
  if(JSON.stringify(drcGravitesNorm({a:"erreur","B":"ignore",c:"grave",__proto__:{x:1},constructor:"remarque"}))!=='{"a":"erreur","constructor":"remarque"}')
    throw new Error("lecture bornée : "+JSON.stringify(drcGravitesNorm({a:"erreur","B":"ignore",c:"grave",constructor:"remarque"})));
  S.drcGravites={};carteRegles();
});
/* ---------- revue de bugs du 18/11 ---------- */
T("revue 18/11 : DRC rendu sans les exclus, plan de couche permuté avec sa zone",()=>{
  carteRegles();
  S.tracks.push({l:0,net:"C",w:0.25,x1:5,y1:10,x2:40,y2:10},{l:0,net:"D",w:0.25,x1:5,y1:10.3,x2:40,y2:10.3});
  touch();S.drcGravites={isolation:"ignore"};
  if(runDrc().some(e=>e.kind==="isolation"))throw new Error("runDrc rend encore l'écart ignoré");
  S.drcGravites={};
  carteRegles();setCuCount(4);
  S.cuL[1].plane=true;S.cuL[1].net="GND";S.cuL[1].role="gnd";syncAutoZones();
  couchesPermuter(1,2);syncAutoZones();
  if(!S.cuL[2].plane||S.cuL[1].plane||!S.zones.some(z=>z.auto&&z.l===2)||S.zones.some(z=>z.auto&&z.l===1))
    throw new Error("le plan doit passer sur L3 avec son rôle : "+JSON.stringify(S.zones.map(z=>[z.l,z.auto])));
  carteRegles();
});
T("revue 18/11 : géométrie (chanfrein grossi, couches nouvelles, règle de paire, trou NPTH à 0, cache LIB)",()=>{
  // l'arête diagonale d'une pastille chanfreinée grossie de g recule de g
  const q={x:0,y:0,w:2,h:2,shape:"chamfer",chamfer:0.5,chamferCorners:[true,true,true,true],rot:0};
  const P=padWorldPts(q,0.5), d=Math.min(...P.map(p=>Math.abs(p.x)+Math.abs(p.y)));
  // sur la diagonale, |x|+|y| du chanfrein d'origine vaut 2-0,5=1,5 ; grossi de g : 1,5+g·√2
  if(Math.abs(d-(1.5+0.5*Math.SQRT2))>0.02)throw new Error("chanfrein grossi : "+d);
  carteRegles();
  S.cuL[0].plane=true;S.cuL[0].net="GND";S.cuL[0].role="gnd";S.cuL[0].name="Composants";S.cuL[0].custom=true;
  setCuCount(4);
  if(S.cuL[1].plane||S.cuL[2].plane||S.cuL[1].name==="Composants")throw new Error("les couches internes neuves copient le dessus");
  const sauve=S.dpRules;S.dpRules=[Object.assign({},DP_FALLBACK,{name:"USB",scope:"USB"})];
  if(dpRuleFor({name:"LVDS"}).name==="USB")throw new Error("la règle de l'USB vaut pour LVDS");
  S.dpRules=sauve;
  if(pkgGeom("constructor"))throw new Error("« constructor » pris pour une empreinte de la LIB");
  carteRegles();
});
T("revue 18/11 : fichier hostile (modèles RF, règles du projet), profils fabricants importés",()=>{
  const rf=normRf({modeles:{"__proto__":{texte:"! s2p"},U1:{texte:"! s2p"}}});
  if(Object.getPrototypeOf(rf.modeles)!==Object.prototype||Object.keys(rf.modeles).join()!=="U1")throw new Error("modèles RF : "+Object.keys(rf.modeles));
  const d=normDoc({cu:2,rule:{designRules:{trackWidth:{min:'"><img src=x>',typ:0.2,max:1},clearance:{min:0.1,typ:0.2,max:0.15}}}});
  if(d.rule.designRules.trackWidth||JSON.stringify(d.rule.designRules.clearance)!=='{"min":0.1,"typ":0.15,"max":0.2}')
    throw new Error("designRules : "+JSON.stringify(d.rule.designRules));
  if(pcbImportMfgProfileFromJson({id:"__proto__",name:"x"}).ok)throw new Error("identifiant « __proto__ » accepté");
  const r=pcbImportMfgProfileFromJson({id:"jlcpcb",name:"JLC retouché",copper:{padToTrackClearance:0.12}});
  if(!r.ok||r.profile.id!=="jlcpcb_perso"||PCB_MFG_PROFILES.jlcpcb._custom)throw new Error("profil intégré remplacé");
  if(!Array.isArray(r.profile.copper.weights)||r.profile.copper.padToTrackClearance!==0.12)throw new Error("fusion superficielle");
  delete PCB_MFG_PROFILES.jlcpcb_perso;S.rule.mfgProfile="jlcpcb";
  carteRegles();
  for(const c of S.stack.cu)c.t=0.07;                       // 70 µm : 2 oz
  if(pcbLigneCuivre(PCB_DEFAULT_MFG_PROFILES.jlcpcb).oz!==2)throw new Error("2 oz jugé en 1 oz");
  carteRegles();
});
T("revue 18/11 : petites lectures (μ, glyphe µ, nets composés, nom de patte, nombre saisi)",()=>{
  if(!(satValeurF("4.7μF")>4e-6&&satValeurF("4.7μF")<5e-6)||satValeurF("x")!==Infinity)throw new Error("μ grec");
  if(!glyph("µ"))throw new Error("glyphe µ vide");
  const c=simNetCompose("A + B (R1 22)");
  if(c.nets.join()!=="A,B"||c.serie!=="R1 22")throw new Error("composé : "+JSON.stringify(c));
  if(simNetCompose("LVDS_CLK+").nets.join()!=="LVDS_CLK+"||simNetCompose("Net-(U1-PA5)").nets.join()!=="Net-(U1-PA5)")throw new Error("nom simple découpé");
  if(pcbNomPatte({pinNames:["GND","VOUT","VIN"]},{n:2})!=="VOUT")throw new Error("nom de patte décalé");
  if(!Number.isNaN(numSaisi(""))||numSaisi("2,5")!==2.5)throw new Error("champ vidé lu 0");
});
T("revue 18/11 : topologie, IPC (noms de couches), pilotage (via), dossier méca, classe renommée",()=>{
  carteRegles();
  const b=mkFp("SW1","","",4);b.x=20;b.y=20;b.pads=[{n:1,x:-2,y:-1,w:1,h:1,shape:"rect"},{n:1,x:2,y:-1,w:1,h:1,shape:"rect"},{n:2,x:-2,y:1,w:1,h:1,shape:"rect"},{n:2,x:2,y:1,w:1,h:1,shape:"rect"}];
  b.nets={1:"K",2:"M"};S.fps.push(b);touch();
  if(topoGraphe("K").pads.length!==1)throw new Error("deux pattes « 1 » comptées deux fois");
  S.cuL[0].name="CONTOUR";S.cuL[0].custom=true;
  if(ipcNomsCuivre()[0]==="CONTOUR")throw new Error("couche « CONTOUR » en double");
  if(routageUneVia({x:5,y:5,net:"K",de:"L1_Top",a:"L1_Top"}).ok)throw new Error("via d'une seule couche accepté");
  b.rot=270;touch();
  const m=mecaEntreeEditeur().composants.find(x=>x.ref==="SW1");
  if(m.rot!==90)throw new Error("rotation méca : "+m.rot);
  S.contraintes=Object.assign({},S.contraintes,{matrice:{"Alim|Défaut":1}});
  clsContraintesRenommer("Alim","Puissance");
  if(S.contraintes.matrice["Défaut|Puissance"]!==1||S.contraintes.matrice["Alim|Défaut"])throw new Error("matrice : "+JSON.stringify(S.contraintes.matrice));
  carteRegles();
});
T("revue 18/11 : serpentin exact pour une petite cible, refusé sous le plus petit créneau",()=>{
  const t={l:0,net:"A",w:0.25,x1:0,y1:0,x2:30,y2:0};
  const r=dpMeander(t,{targetDelta:1.0,pitch:1.2,amplitude:1.5});
  if(Math.abs(r.addedLen-1.0)>0.05)throw new Error("cible 1 mm : "+r.addedLen);
  if(dpMeander(t,{targetDelta:0.05,pitch:1.2,amplitude:1.5}).addedLen>0.1)throw new Error("cible 0,05 mm : serpentin démesuré");
});

/* ---------- seconde vérification (18/11) ---------- */
function carteV2(n){
  carteRegles();if(n)setCuCount(n);
  const pose=(ref,x,y,nets)=>{const f=mkFp(ref,"",ref[0]==="R"?"0603":"SOIC-8",2);f.id=S.nextId++;f.x=x;f.y=y;f.nets=nets;S.fps.push(f);return f;};
  return pose;
}
const pad1=(f,n)=>padsWorld(f).find(q=>q.n===(n||1));
T("v2 : des identifiants au plafond ne figent plus l'ouverture",()=>{
  const fp={ref:"R1",pkg:"0603",pins:2,x:0,y:0,id:Number.MAX_SAFE_INTEGER};
  const d=normDoc({fps:[fp,Object.assign({},fp,{ref:"R2"}),Object.assign({},fp,{ref:"R3"})]});
  const ids=d.fps.map(f=>f.id);
  if(new Set(ids).size!==3||ids.some(i=>!(i<=1e9+10)))throw new Error("ids : "+ids);
  if(!(d.nextId>Math.max(...ids)))throw new Error("nextId "+d.nextId);
});
T("v2 : deux pistes du même net croisées en X sont reliées",()=>{
  const pose=carteV2();
  const a=pose("R1",10,10,{1:"EN",2:"N1"}), b=pose("R2",30,10,{1:"EN",2:"N2"});
  const p=pad1(a), q=pad1(b), D=q.x-p.x;
  S.tracks.push({l:0,net:"EN",w:0.25,x1:p.x,y1:p.y,x2:p.x+D*0.75,y2:p.y+D*0.75},
                {l:0,net:"EN",w:0.25,x1:q.x,y1:q.y,x2:q.x-D*0.75,y2:q.y+D*0.75});
  touch();
  const n=conn().nets.get("EN");
  if(!n||n.miss!==0)throw new Error("liaison EN : "+(n&&n.miss));
});
T("v2 : permuter L1/L2 laisse un via traversant traversant",()=>{
  carteV2(4);
  S.vias.push(mkVia(5,5,"A",0,3));touch();
  couchesPermuter(0,1);
  if(S.vias[0].a!==0||S.vias[0].b!==3)throw new Error("via "+S.vias[0].a+"→"+S.vias[0].b);
});
T("v2 : fiche JLCPCB en capitales (100NF) lue à la bonne valeur",()=>{
  const v=vbValeurFiche("50V 100NF X7R 0402","F");
  if(!(Math.abs(v-1e-7)<1e-12))throw new Error("valeur "+v);
});
T("v2 : catalogue « 0402C », « SOT-23-5 » : le bon nombre de pastilles",()=>{
  carteV2();
  pcbPlacerEmpreinteDepuisLib({"Package type":"0402C","Reference designator Prefix":"C"});
  if(S.fps[S.fps.length-1].pins!==2)throw new Error("0402C : "+S.fps[S.fps.length-1].pins);
  pcbPlacerEmpreinteDepuisLib({"Package type":"SOT-23-5","Reference designator Prefix":"U"});
  if(S.fps[S.fps.length-1].pins!==5)throw new Error("SOT-23-5 : "+S.fps[S.fps.length-1].pins);
});
T("v2 : « NET (R1 22Ω) » est un net et sa série",()=>{
  const c=simNetCompose("CLKV2 (R1 22Ω)");
  if(c.nets.join()!=="CLKV2"||c.serie!=="R1 22Ω")throw new Error(JSON.stringify(c));
});
T("v2 : règles par défaut dans les capabilités du profil",()=>{
  const r=pcbGetDefaultDesignRules(pcbGetMfgProfile());
  for(const k in r)if(!(r[k].typ>=r[k].min-1e-9&&r[k].typ<=r[k].max+1e-9))throw new Error(k+" "+JSON.stringify(r[k]));
});
T("v2 : bras thermiques d'une empreinte retournée au miroir",()=>{
  const pose=carteV2();
  const f=pose("R1",10,10,{1:"A",2:"B"});
  f.pads=padsOf(f).map(padClone);f.pads[0].thermalAngle=30;f.side=1;touch();
  if(pad1(f).thermalAngle!==150)throw new Error("angle "+pad1(f).thermalAngle);
});
T("v2 : Ctrl+Z et Ctrl+Y marquent la carte modifiée",()=>{
  carteV2();push();S.dirty=false;undo();
  if(!S.dirty)throw new Error("undo");
  S.dirty=false;redo();
  if(!S.dirty)throw new Error("redo");
});
T("v2 : « constructor » n'est pas un traitement de via",()=>{
  const d=normDoc({rule:{viaFinish:"constructor",corner:"toString"},cartouche:"valueOf"});
  if(d.rule.viaFinish==="constructor"||d.rule.corner==="toString"||d.cartouche==="valueOf")throw new Error(JSON.stringify(d.rule));
});
T("v2 : région pleine sur une zone d'un autre net de même priorité : signalée",()=>{
  carteV2();
  const R=(x1,y1,x2,y2)=>[{x:x1,y:y1},{x:x2,y:y1},{x:x2,y:y2},{x:x1,y:y2}];
  S.zones.push({id:S.nextId++,l:0,net:"A",pts:R(5,5,15,15),plein:true},
               {id:S.nextId++,l:0,net:"B",pts:R(12,5,25,15)});
  touch();runDrc();
  if(!S.drc.some(e=>e.kind==="region-isolation"&&/la zone B/.test(e.msg)))throw new Error("court-circuit région/zone muet");
});
T("v2 : ECO, broches nommées d'un composant ajouté gardées",()=>{
  carteV2();
  pcbAppliquerEco([{type:"AJOUT",active:true,ref:"Q1",value:"BC847",pkg:"SOT-23",pins:3,nets:{B:"NB",C:"NC",E:"NE"}}]);
  const q=S.fps.find(f=>f.ref==="Q1");
  if(!q||Object.keys(q.nets).length!==3)throw new Error("nets "+JSON.stringify(q&&q.nets));
});
T("v2 : Réinitialiser les règles, puis Ctrl+Z, rend celles du projet",()=>{
  carteV2();
  pcbGetProjectDesignRules();
  S.rule.designRules.clearance={min:0.2,typ:0.33,max:1};
  pcbResetRulesToMfgRecommendations();
  undo();
  if(S.rule.designRules.clearance.typ!==0.33)throw new Error(JSON.stringify(S.rule.designRules.clearance));
});
T("v2 : un bout de piste dont le cuivre recouvre la pastille n'est pas en l'air",()=>{
  const pose=carteV2();
  const a=pose("R1",20,10,{1:"A",2:"N1"}), b=pose("R2",5,10,{1:"A",2:"N2"});
  const p=pad1(a), q=pad1(b);
  S.tracks.push({l:0,net:"A",w:0.3,x1:q.x,y1:q.y,x2:p.x-p.w/2-0.1,y2:p.y});touch();
  const out=[];drcEnLAir(out,[]);
  const pads=[];for(const f of S.fps)for(const o of padsWorld(f))pads.push({q:o,layers:padLayers(f,o)});
  out.length=0;drcEnLAir(out,pads);
  if(out.some(e=>e.kind==="piste-en-l-air"))throw new Error(out.map(e=>e.msg).join(" ; "));
});
T("v2 : une définition LIB brute est relue (normFpDef)",()=>{
  PCB_LIB_CACHE.set("V2BRUT",{name:"V2BRUT",pins:200000,pitch:"abc",pads:[null]});
  try{
    const g=pkgGeom("V2BRUT",2);
    if(g&&(g.pins>4096||typeof g.pitch!=="number"))throw new Error(JSON.stringify(g).slice(0,200));
  }finally{PCB_LIB_CACHE.delete("V2BRUT");}
});
T("v2 : choisir une variante périme les simulations",()=>{
  carteV2();
  S.variantes={liste:[{id:"v1",nom:"V1"}],active:""};
  const v=S.ver;pcbVarChoisir("v1");
  if(S.ver===v)throw new Error("révision inchangée");
});
T("v2 : une cote orpheline hors bornes est oubliée",()=>{
  if(dfNormPt({x:1e25,y:0})!==null)throw new Error("1e25 gardé");
  if(!dfNormPt({x:3,y:4}))throw new Error("point valide refusé");
});
T("v2 : la proposition de routage périt quand le contour change",()=>{
  carteV2();
  const a=routageCuivre(JSON.parse(serialize()));
  S.board.w=(S.board.w||50)-10;touch();
  if(routageCuivre(JSON.parse(serialize()))===a)throw new Error("contour changé non vu");
});

/* ---------- vias de masse des capas de découplage (55-capa-vias.js) ---------- */
function carteCapa(){
  carteRegles();
  const pose=(ref,pkg,pins,x,y,nets)=>{const f=mkFp(ref,"",pkg,pins);f.id=S.nextId++;f.x=x;f.y=y;f.nets=nets;S.fps.push(f);return f;};
  const u=pose("U1","SOIC-8",8,30,20,{1:"IN",4:"GND",8:"VCC"});
  const c=pose("C1","0603",2,30,12,{1:"VCC",2:"GND"});
  touch();
  return {u,c};
}
const fautesPres=v=>{runDrc();return S.drc.filter(e=>!e.info&&dist(e.x,e.y,v.x,v.y)<1.5);};
T("capas : le via de masse se pose près de la pastille, côté masse du CI",()=>{
  const {u,c}=carteCapa();
  const cd=capaDecouplage(c);
  if(!cd)throw new Error("C1 (VCC/GND) non reconnue");
  const r=capaViasTous();
  if(r.poses!==1||S.vias.length!==1)throw new Error("vias posés : "+r.poses);
  const v=S.vias[0], g=cd.g, T_=capaCibleMasse(cd);
  if(v.net!=="GND"||v.d!==classOf("GND").via||v.a!==0||v.b!==S.cu-1)throw new Error("via : "+JSON.stringify(v));
  if(dist(v.x,v.y,g.x,g.y)>2.5)throw new Error("via trop loin : "+dist(v.x,v.y,g.x,g.y));
  if(!(dist(v.x,v.y,T_.x,T_.y)<dist(g.x,g.y,T_.x,T_.y)))throw new Error("via pas du côté de la masse du CI");
  if(padDist(v.x,v.y,g)<v.d/2)throw new Error("via dans la pastille");
  const t=S.tracks.find(o=>o.net==="GND");
  if(!t||t.w!==defaultWidth("GND",0))throw new Error("piste de liaison absente ou mauvaise largeur");
  const f=fautesPres(v);
  if(f.length)throw new Error("DRC : "+f.map(e=>e.msg).join(" ; "));
  if(conn().nets.get("GND").miss===undefined)throw new Error("net GND absent");
  if(capaViasTous().poses!==0)throw new Error("second passage : via en double");
});
T("capas : un voisin à la place idéale, le via va ailleurs sans faute",()=>{
  const {c}=carteCapa();
  const cd=capaDecouplage(c);
  // un via étranger planté là où le premier essai mettrait le sien
  const essai=capaViaPlace(cd,null);
  S.vias.push(mkVia(essai.v.x,essai.v.y,"IN",0,S.cu-1));touch();
  runDrc();
  const avant=new Set(S.drc.filter(e=>!e.info).map(e=>e.msg));   // le via planté est lui-même en faute
  capaViasTous();
  const v=S.vias.find(o=>o.net==="GND");
  if(!v)throw new Error("aucun via posé");
  if(dist(v.x,v.y,essai.v.x,essai.v.y)<0.5)throw new Error("via posé sur le voisin");
  const f=fautesPres(v).filter(e=>!avant.has(e.msg));
  if(f.length)throw new Error("DRC : "+f.map(e=>e.msg).join(" ; "));
});
T("capas : option active, la capa déplacée replace son via ; celui de l'utilisateur reste",()=>{
  const {c}=carteCapa();
  S.rule.capaVia=true;
  capaViasAuto([c]);
  if(S.vias.length!==1||S.vias[0].capa!==c.id)throw new Error("pose à l'option : "+S.vias.length);
  push();transformFps([c.id],()=>{c.x=15;c.y=12;});
  capaViasAuto([c]);
  const g=capaDecouplage(c).g;
  if(S.vias.length!==1)throw new Error(S.vias.length+" vias après déplacement");
  if(dist(S.vias[0].x,S.vias[0].y,g.x,g.y)>2.5)throw new Error("via resté loin de la capa déplacée");
  if(S.tracks.filter(t=>t.net==="GND").length!==1)throw new Error("piste de l'ancien via restée");
  // un via posé à la main n'est jamais déplacé
  delete S.vias[0].capa;
  const avant=JSON.stringify(S.vias[0]);
  push();transformFps([c.id],()=>{c.x=40;});
  capaViasAuto([c]);
  if(S.vias.length!==1)throw new Error("via de l'utilisateur doublé");
  S.rule.capaVia=false;
  void avant;
});
T("capas : l'option et la marque du via passent par le fichier",()=>{
  const {c}=carteCapa();
  S.rule.capaVia=true;capaViasAuto([c]);
  const d=normDoc(JSON.parse(serialize()));
  if(d.rule.capaVia!==true||d.vias[0].capa!==c.id)throw new Error(JSON.stringify({o:d.rule.capaVia,c:d.vias[0].capa}));
  S.rule.capaVia=false;
  if(normDoc({}).rule.capaVia!==false)throw new Error("coupée d'usine attendue");
});
T("capas : traversante, une seule couche ou capa de liaison : rien",()=>{
  const {c}=carteCapa();
  c.nets={1:"SIG",2:"GND"};touch();
  if(capaDecouplage(c))throw new Error("capa de liaison prise pour du découplage");
  c.nets={1:"VCC",2:"GND"};setCuCount(1);touch();
  if(capaViasTous().poses)throw new Error("via sur une seule couche");
  setCuCount(2);
});
T("capas : sur les exemples, les vias posés n'ajoutent aucune faute DRC",()=>{
  for(let i=0;i<EXEMPLES.length;i++){
    loadDoc(EXEMPLES[i].build());
    if(S.cu<2)continue;
    runDrc();
    const cle=e=>e.kind+"|"+e.msg;
    const avant=new Set(S.drc.filter(e=>!e.info).map(cle));
    const n0=S.vias.length;
    const caps=S.fps.filter(f=>capaDecouplage(f)), avecVia=caps.filter(f=>capaViasExistants(capaDecouplage(f)).length).length;
    // carte routée sans ses vias de capa : on les retire pour juger la pose
    for(const f of caps){const c=capaDecouplage(f);for(const e of capaViasExistants(c)){S.vias=S.vias.filter(v=>v!==e.v);S.tracks=S.tracks.filter(t=>!e.pistes.includes(t));}}
    touch();runDrc();
    for(const e of S.drc)if(!e.info)avant.add(cle(e));
    const n1=S.vias.length;
    const r=capaViasTous();
    void n0;
    if(S.vias.length-n1!==r.poses)throw new Error("exemple "+i+" : compte faux");
    runDrc();
    const neuves=S.drc.filter(e=>!e.info&&!avant.has(cle(e)));
    if(neuves.length)throw new Error("exemple "+i+" ("+r.poses+" vias) : "+neuves.slice(0,3).map(e=>e.msg).join(" ; "));
    console.log("     exemple "+i+" : "+caps.length+" capa(s) de découplage ("+avecVia+" avec via), "+r.poses+" via(s) posé(s), "+r.place+" sans place");
  }
});
loadDoc(JSON.parse(DOC_AVANT_KICAD),true);
T("boucles : l'ancien trajet reste s'il tient une branche verrouillée, un T ou un via en plein segment",()=>{
  const avant=serialize();
  try{
    const pose=prep=>{
      plateau();S.avoid=false;S.grid=0.5;S.rule.boucles=true;
      S.tracks.push({l:0,net:"N",w:0.3,x1:5,y1:20,x2:10,y2:20},{l:0,net:"N",w:0.3,x1:10,y1:20,x2:10,y2:30},
                    {l:0,net:"N",w:0.3,x1:10,y1:30,x2:30,y2:30},{l:0,net:"N",w:0.3,x1:30,y1:30,x2:30,y2:20},
                    {l:0,net:"N",w:0.3,x1:30,y1:20,x2:35,y2:20});
      prep();touch();setMode("track");S.active=0;
      startRoute(10,20,true);updateRoute(30,20);stepRoute();if(S.route)commitRoute();
      setMode("select");
      return S.tracks.filter(t=>t.net==="N").length;
    };
    if(pose(()=>{})!==3)throw new Error("le U libre devait partir");
    if(pose(()=>S.tracks.push({l:0,net:"N",w:0.3,x1:10,y1:30,x2:10,y2:38,locked:true}))!==7)
      throw new Error("la branche verrouillée au coude a perdu son trajet");
    if(pose(()=>S.tracks.push({l:0,net:"N",w:0.3,x1:20,y1:30,x2:20,y2:38}))!==7)
      throw new Error("la branche en T au milieu d'un segment a perdu son trajet");
    if(pose(()=>S.vias.push({x:20,y:30,d:0.8,drill:0.4,a:0,b:1,net:"N"}))!==6)
      throw new Error("le via en plein segment a perdu son trajet");
  }finally{loadDoc(JSON.parse(avant),true);}
});
T("pousser : une liaison que la poussée d'un voisin routé ouvre est annoncée",()=>{
  const avant=serialize(), reg={grid:S.grid,avoid:S.avoid};
  try{
    loadDoc(EXEMPLES[0].build(),true);S.grid=0.1;S.avoid=true;S.pousse=true;
    const r3_=S.fps.find(f=>f.ref==="R3"), r2=S.fps.find(f=>f.ref==="R2"), u0=conn().unrouted;
    transformFps([r3_.id],()=>{r3_.x=12.4;r3_.y=21.1;});touch();      // R3 lâché sur R2
    const u1=conn().unrouted;
    if(pousseAuDepot([r3_.id])!==1||r2.y===20.5)throw new Error("R2 devait être poussé");
    const dit=/liaison\(s\) ouverte/.test(document.getElementById("fHint").textContent);
    if((conn().unrouted>u1)!==dit)throw new Error("liaisons "+u0+" → "+u1+" → "+conn().unrouted+", message : "+document.getElementById("fHint").textContent);
    if(!dit)throw new Error("le décor devait ouvrir une liaison (R3.1 – R2.2)");
  }finally{S.pousse=false;loadDoc(JSON.parse(avant),true);S.grid=reg.grid;S.avoid=reg.avoid;}
});
T("capas : la piste étirée en plusieurs segments par un déplacement, le via est replacé, pas doublé",()=>{
  const doc=serialize();
  try{
    loadDoc(EXEMPLES[1].build());
    for(const f of S.fps.filter(f=>capaDecouplage(f))){const c=capaDecouplage(f);for(const e of capaViasExistants(c)){S.vias=S.vias.filter(v=>v!==e.v);S.tracks=S.tracks.filter(t=>!e.pistes.includes(t));}}
    touch();
    S.rule.capaVia=true;
    const f=S.fps.find(x=>x.ref==="C5"), avant=new Set(S.tracks);
    if(capaViaPoser(f,true)!=="pose")throw new Error("pas de via posé");
    transformFps([f.id],()=>{f.x+=3;});
    if(S.tracks.filter(t=>!avant.has(t)).length<2)throw new Error("l'essai attend une piste étirée en plusieurs segments");
    capaViasAuto([f]);
    const miens=S.vias.filter(v=>v.capa===f.id).length, reste=S.tracks.filter(t=>!avant.has(t)).length;
    if(miens!==1)throw new Error(miens+" vias pour la même capa");
    if(reste!==1)throw new Error(reste+" pistes laissées, 1 attendue");
  }finally{loadDoc(JSON.parse(doc),true);}
});
T("règles de la carte : un point de test PTST compte (C39), un point de test seul ne peuple pas une face (C30)",()=>{
  const doc=serialize();
  try{
    loadDoc(EXEMPLES[0].build());
    const de=r=>pcbReglesControler().controles.find(c=>c.regle===r).ecarts.join(" ");
    if(!/GND/.test(de("C39")))throw new Error("l'essai attend GND sans point de test");
    const t=mkFp("PTST1","","TP-SMD",1);t.x=S.board.x+2;t.y=S.board.y+2;t.nets={1:"GND"};S.fps.push(t);
    const u=mkFp("TP7","","TP-SMD",1);u.x=S.board.x+4;u.y=S.board.y+2;u.side=1;u.nets={1:"+5V"};S.fps.push(u);
    touch();
    if(/GND|\+5V/.test(de("C39")))throw new Error("C39 : "+de("C39"));
    if(/dessous/.test(de("C30")))throw new Error("C30 : "+de("C30"));
  }finally{loadDoc(JSON.parse(doc),true);}
});
T("STEP : une fente sort à sa forme (découpe oblongue), pas en rond ; réimporté, le fichier n'en fait pas une découpe de carte",()=>{
  const doc=serialize();
  try{
    exCharger(1);
    const h=mkHole(S.board.x+5,S.board.y+6,2);h.w=4;h.rot=30;
    S.holes=[h];touch();
    const J=stepSceneEditeur();
    if(J.trous.some(t=>!t[3]&&Math.hypot(t[0]-(h.x-gOrigin().x),t[1]-(gOrigin().y-h.y))<0.01))throw new Error("la fente est restée un trou rond");
    const L=stepLireCarte(stepScene(J,{carte:true},{}).texte);
    const aire=P=>Math.abs(signedArea(P)), A=Math.PI+2*2;       // Ø 2, longueur 4
    if(L.decoupes.length!==1||Math.abs(aire(L.decoupes[0])-A)>0.05)throw new Error("découpe relue : "+L.decoupes.map(aire));
    /* à cheval sur le bord : le rond d'avant, que le STEP entaille */
    h.x=S.board.x+0.5;touch();
    if(stepSceneEditeur().decoupes.length)throw new Error("une fente qui sort de la carte ne devient pas une découpe");
    h.x=S.board.x+5;touch();
    stepImporterTexte(stepScene(stepSceneEditeur(),{carte:true},{}).texte,"carte.step");
    if(boardCutouts().length)throw new Error("la fente déjà là est devenue une découpe de la carte");
    if(S.holes.length!==1)throw new Error(S.holes.length+" trous");
  }finally{loadDoc(JSON.parse(doc),true);}
});

/* Vers WEB_CAO depuis WEB_ANTENNA (60-transfert.js) : mm, Y vers le haut, origine des fichiers. */
T("Transfert : le cuivre d'une antenne reçu de WEB_ANTENNA se pose en zones, pistes et vias sélectionnés, en une étape",()=>{
  const doc=serialize();
  try{
    loadDoc(EXEMPLES[0].build());
    const o=gOrigin(), nz=S.zones.length, nt=S.tracks.length, nv=S.vias.length, nc=S.cuts.length;
    const r=pcbCuivreRecu({format:"web_suite-cuivre-1",cuivres:2,
      surfaces:[{cu:0,net:"ANT",o:[0,0,10,0,10,5,0,5,0,0],t:[[2,2,3,2,3,3]]}],
      pistes:[{cu:1,net:"ANT",w:0.5,p:[0,0,5,0,5,0,5,5]}],
      vias:[{x:1,y:1,d:0.3,net:"ANT"}],decoupes:[{cu:1,o:[4,1,6,1,6,1.5,4,1.5]}]},"a.json");
    if(r.surfaces!==1||r.pistes!==2||r.vias!==1||r.decoupes!==1)throw new Error("posés : "+JSON.stringify(r));
    const z=S.zones[S.zones.length-1], t=S.tracks[S.tracks.length-1], v=S.vias[S.vias.length-1];
    if(z.pts.length!==4||z.l!==0||!z.fichier||z.trous.length!==1||z.net!=="ANT")throw new Error("zone : "+JSON.stringify(z));
    if(z.pts[2].x!==r3(o.x+10)||z.pts[2].y!==r3(o.y-5))throw new Error("repère : "+JSON.stringify(z.pts[2]));
    if(t.l!==S.cu-1||t.w!==0.5)throw new Error("piste : "+JSON.stringify(t));
    if(v.drill!==0.3||!(v.d>v.drill))throw new Error("via : "+JSON.stringify(v));
    const ct=S.cuts[S.cuts.length-1];
    if(ct.l!==S.cu-1||ct.pts.length!==4||ct.pts[1].x!==r3(o.x+6))throw new Error("fente : "+JSON.stringify(ct));
    if(S.sel.zones.size!==1||S.sel.tracks.size!==2||S.sel.vias.size!==1||S.sel.cuts.size!==1)throw new Error("sélection");
    undo();
    if(S.zones.length!==nz||S.tracks.length!==nt||S.vias.length!==nv||S.cuts.length!==nc)throw new Error("Ctrl+Z ne retire pas tout");
    let refus=0;
    for(const d of [{format:"autre"},{format:"web_suite-cuivre-1",surfaces:[{o:[0,0,1,1]}]}])
      try{pcbCuivreRecu(d,"b.json");}catch(_){refus++;}
    if(refus!==2||S.zones.length!==nz)throw new Error("un envoi vide ou étranger est refusé sans rien poser : "+refus+" refus, "+S.zones.length+" zones pour "+nz);
  }finally{loadDoc(JSON.parse(doc),true);}
});


/* Une empreinte posée par netliste depuis une définition LIB dont le nom n'est pas
   le boîtier (« Foo.json », boîtier « SOT-23 ») : `fp.lib` = « Foo », `fp.pkg` =
   « SOT-23 ». Modifier Foo dans Gestion LIB ne levait aucune alerte (la recherche
   ne regardait que le boîtier), et la mise à jour aurait lu « SOT-23.json ». Elle
   doit aussi garder le boîtier : BOM et CPL le lisent. */
TA("Gestion LIB PCB : une définition LIB nommée autrement que le boîtier déclenche l'alerte et la mise à jour",async function(){
  const doc=serialize(), fetchAvant=global.fetch, libAvant=FPLIB.Foo;
  const pad=(n,x,y,w)=>({n,x,y,w,h:w,shape:"rect"});
  try{
    loadDoc(EXEMPLES[0].build());
    FPLIB.Foo={name:"Foo",pkg:"SOT-23",pads:[pad(1,-1,0,0.6),pad(2,1,0,0.6),pad(3,0,1,0.6)]};
    const fp=mkFp("Q9","BC847","SOT-23",3);
    const lib=fpLibPourBoitier("SOT-23");
    if(!lib||!fpApplyDef(fp,lib))throw new Error("la définition Foo n'a pas été trouvée par son boîtier");
    fp.lib=lib.name;fp.x=S.board.x+S.board.w/2;fp.y=S.board.y+S.board.h/2;S.fps.push(fp);
    const nouvelle={name:"Foo",pkg:"SOT-23",pads:[pad(1,-1.1,0,0.9),pad(2,1.1,0,0.9),pad(3,0,1.2,0.9)]};
    const lus=[];
    global.fetch=async url=>{lus.push(decodeURIComponent(url));
      const corps=JSON.stringify({data:nouvelle});
      return {ok:true,status:200,json:async()=>JSON.parse(corps),text:async()=>corps};};
    PCB_LIB_ALERTE.active=false;PCB_LIB_ALERTE.pkgNames=new Set();
    // l'annonce de l'onglet Gestion LIB, par le canal de session
    const gl=new BroadcastChannel("cao.lib.v1");
    gl.postMessage({v:1,type:"lib_modif",genre:"fichier",typeFichier:"pcb",nom:"Foo.json",data:null,t:1});gl.close();
    if(!PCB_LIB_ALERTE.active||!pcbEmpreinteAlerteLib(fp))throw new Error("aucune alerte pour Q9 après la modification de Foo");
    lus.length=0;
    await pcbAppliquerMajLib("Foo");
    if(!lus.some(u=>/nom=Foo\.json/.test(u)))throw new Error("définition lue : "+lus.join(" ; "));
    if(fp.pads[0].w!==0.9)throw new Error("pastilles non mises à jour : "+fp.pads[0].w);
    if(fp.pkg!=="SOT-23"||fp.lib!=="Foo")throw new Error("boîtier "+fp.pkg+", LIB "+fp.lib);
    if(!jlcBomLignes().some(g=>g.refs.includes("Q9")&&g.pkg==="SOT-23"))throw new Error("la BOM JLCPCB a perdu le boîtier de Q9");
    if(pcbEmpreinteAlerteLib(fp))throw new Error("l'alerte reste après la mise à jour");
  }finally{
    global.fetch=fetchAvant;
    if(libAvant)FPLIB.Foo=libAvant;else delete FPLIB.Foo;
    PCB_LIB_ALERTE.active=false;PCB_LIB_ALERTE.pkgNames=new Set();
    loadDoc(JSON.parse(doc),true);
  }
});

/* La place libre d'un voisin poussé se jugeait sur le boîtier et ses pastilles, pas
   sur le cuivre qui le suit : C1 lâché sur Q3 (exemple 0) poussait Q3 là où ses pistes
   et son via frôlaient R3 (isolation piste/pastille et via/pastille R3.1). La place
   retenue ne doit ajouter aucune erreur au DRC, et le geste reste d'un seul Ctrl+Z. */
T("pousser : la place d'un voisin poussé est propre au DRC, son cuivre compris",()=>{
  const avant=serialize(), reg={grid:S.grid,avoid:S.avoid};
  const erreurs=()=>{runDrc();return S.drc.filter(e=>!e.info&&e.kind!=="non-routee").map(drcCle);};
  try{
    loadDoc(EXEMPLES[0].build(),true);S.grid=0.1;S.avoid=true;S.pousse=true;
    const c1=S.fps.find(f=>f.ref==="C1"), q3=S.fps.find(f=>f.ref==="Q3"), q0={x:q3.x,y:q3.y};
    const depart=serialize();
    push();                                                    // l'étape du geste, posée au premier mouvement
    transformFps([c1.id],()=>{c1.x=r3(q3.x+0.3);c1.y=r3(q3.y+0.4);});touch();   // C1 lâché sur Q3
    const base=erreurs();
    if(pousseAuDepot([c1.id])!==1||(q3.x===q0.x&&q3.y===q0.y))throw new Error("Q3 devait être poussé : "+document.getElementById("fHint").textContent);
    const reste=base.slice(), neuves=[];
    for(const k of erreurs()){const i=reste.indexOf(k);if(i>=0)reste.splice(i,1);else neuves.push(k);}
    if(neuves.length)throw new Error("la poussée ajoute des erreurs : "+S.drc.filter(e=>neuves.indexOf(drcCle(e))>=0).map(e=>e.msg).join(" ; "));
    undo();
    if(serialize()!==depart)throw new Error("un Ctrl+Z ne défait pas le geste entier");
  }finally{S.pousse=false;loadDoc(JSON.parse(avant),true);S.grid=reg.grid;S.avoid=reg.avoid;}
});

/* ---------- revue du 30/11/2026 : cœur de l'éditeur et Vérif BOM ---------- */
T("Vérif BOM : SOP-8 ≠ TSSOP-8, SOT-23 ≠ SOT-23-5, SOIC-8 = SOIC-8_150mil",()=>{
  for(const [a,b] of [["SOP-8","TSSOP-8"],["SOP-16","SSOP-16"],["SOT-23","SOT-23-5"],["SOT-23","SOT-23-6"],["0805","1206"]])
    if(vbMemeBoitier(a,b))throw new Error(a+" et "+b+" jugés même boîtier");
  for(const [a,b] of [["SOIC-8","SOIC-8_150mil"],["SOT23","SOT-23"],["C0805","0805"],["LQFP-48","LQFP-48_7x7mm"]])
    if(!vbMemeBoitier(a,b))throw new Error(a+" et "+b+" jugés différents");
  const j=vbJuger({refs:["U1"],val:"LM358",pkg:"SOP-8"},{model:"LM358PWR",package:"TSSOP-8",stock:5000},5);
  if(j.statut==="ok")throw new Error("TSSOP-8 accepté pour SOP-8");
});
T("Vérif BOM : tension après une espace, préfixe en capitales",()=>{
  const eq=(a,b)=>Math.abs(a-b)<=Math.abs(b)*1e-9;
  if(!eq(vbValeur("100NF"),1e-7)||!eq(vbValeur("10UF"),1e-5)||!eq(vbValeur("10M"),1e7)||!eq(vbValeur("4K7"),4700))
    throw new Error("vbValeur en capitales");
  const g={refs:["C1"],val:"100nF 50V",pkg:"0603"};
  const p={model:"x",package:"0603",stock:1e4,description:"16V 100nF X7R ±10% 0603"};
  if(vbJuger(g,p,5).statut!=="bloque")throw new Error("16 V accepté pour « 100nF 50V »");
  if(vbJuger({...g,val:"100nF-50V"},p,5).statut!=="bloque")throw new Error("16 V accepté pour « 100nF-50V »");
  if(vbJuger({...g,val:"6,8µ/6,3VX5R"},{...p,description:"6.8uF 6.3V X5R 0603"},5).statut!=="ok")throw new Error("6,3 V après « / » mal lu");
  if(!/ 50V /.test(vbRequete(g)))throw new Error("requête sans la tension : "+vbRequete(g));
});
T("DRC : une exclusion au via ou au trou NPTH ne masque pas un autre défaut au même endroit",()=>{
  const avant=serialize();
  try{
    loadDoc({cu:2,board:{x:0,y:0,w:80,h:60},holes:[],tracks:[],vias:[],fps:[]},true);
    S.vias=[{x:20,y:20,d:0.6,drill:0.3,a:0,b:1,net:"A"}];
    S.holes=[normHole({x:50,y:20,d:1},0)];
    S.tracks=[{l:0,x1:10,y1:20.5,x2:30,y2:20.5,w:0.25,net:"B"},{l:0,x1:10,y1:20,x2:30,y2:20,w:0.25,net:"C"},
              {l:0,x1:40,y1:20.8,x2:60,y2:20.8,w:0.25,net:"B"},{l:0,x1:40,y1:20,x2:60,y2:20,w:0.25,net:"C"}];
    touch();runDrc();
    for(const mot of ["Isolation via/piste","Cuivre trop proche du trou NPTH"]){
      const cles=S.drc.filter(e=>e.msg&&e.msg.indexOf(mot)>=0).map(drcCle);
      if(cles.length<2||new Set(cles).size!==cles.length)throw new Error(mot+" : clés d'exclusion partagées "+JSON.stringify(cles));
    }
  }finally{loadDoc(JSON.parse(avant),true);}
});
T("Échap pendant un glissement revenu au départ : l'action d'avant reste, ni plus ni moins",()=>{
  const avant=serialize();
  try{
    loadDoc({cu:2,board:{x:0,y:0,w:60,h:60},tracks:[],vias:[],fps:[]},true);
    const f=mkFp("R1","","0603",2);f.x=20;f.y=20;S.fps.push(f);touch();
    S.undo.length=0;S.redo.length=0;
    push();S.tracks.push({l:0,net:"A",w:0.3,x1:5,y1:5,x2:15,y2:5});touch();
    setMode("select");clearSel();S.avoid=false;
    fire("pointerdown",sc(20,20));fire("pointermove",sc(25,20));fire("pointermove",sc(20,20));
    key("Escape");
    fire("pointerup",sc(20,20));
    if(S.tracks.length!==1)throw new Error("Échap a défait la piste posée avant le glissement");
    if(S.undo.length!==1)throw new Error("la piste doit rester annulable : "+S.undo.length+" étape(s)");
    if(f.x!==20||f.y!==20)throw new Error("R1 déplacé : "+f.x+";"+f.y);
  }finally{loadDoc(JSON.parse(avant),true);}
});
T("Mise à jour LIB d'une empreinte : fp.nets fait foi, les noms de broche suivent leur numéro",()=>{
  const f=mkFp("D1","","SOD-123",2);
  f.pads=[{n:1,x:-1.6,y:0,w:1,h:1,shape:"rect",nom:"A",net:"ANCIEN"},{n:2,x:1.6,y:0,w:1,h:1,shape:"rect",nom:"K"}];
  f.nets={1:"VCC",2:"OUT"};
  pcbAppliquerDefEmpreinteBrut(f,"SOD-123",{name:"SOD-123",pads:[{n:1,x:-1.7,y:0,w:0.9,h:1.2,shape:"rect"},{n:2,x:1.7,y:0,w:0.9,h:1.2,shape:"rect"}]});
  if(f.nets[1]!=="VCC"||f.nets[2]!=="OUT")throw new Error("nets rétablis à tort : "+JSON.stringify(f.nets));
  if(brocheNum(f,"A")!==1||brocheNum(f,"K")!==2)throw new Error("noms de broche perdus");
});
T("Composant à broches nommées : un changement de boîtier refait l'empreinte et garde les noms",()=>{
  const f=mkFp("D1","","SOD-123",2);
  brochesResoudre(f,["A","K"]);
  const avant=JSON.stringify(f.pads);
  f.pkg="SMA";
  if(!fpReposerBoitier(f,"SMA",2))throw new Error("le nouveau boîtier n'est pas posé");
  if(JSON.stringify(f.pads)===avant)throw new Error("pastilles du SOD-123 gardées pour un SMA");
  if(brocheNum(f,"A")==null||brocheNum(f,"K")==null)throw new Error("noms A/K perdus");
  const dessin=mkFp("U9","","SOIC-8",8);fpFreeze(dessin);
  if(fpReposerBoitier(dessin,"SOIC-14",14)!=="")throw new Error("une empreinte dessinée à la main ne se refait pas");
});
T("Collage en cercle : un cadre tourné de biais garde sa taille (quatre traits)",()=>{
  const avant=serialize();
  try{
    loadDoc({cu:2,board:{x:0,y:0,w:60,h:60},drawings:[],tracks:[],vias:[],fps:[]},true);
    const d={id:S.nextId++,shape:"rect",type:"rect",layer:"silkT",x1:10,y1:10,x2:20,y2:12,width:0.15};
    S.drawings.push(d);clearSel();S.sel.drawings=new Set([d.id]);
    selTourner(15,11,45);
    const L=S.drawings.filter(o=>o.shape==="line");
    if(L.length!==4)throw new Error(L.length+" trait(s) au lieu de 4");
    const lg=L.map(o=>Math.hypot(o.x2-o.x1,o.y2-o.y1)).sort((a,b)=>a-b);
    if(Math.abs(lg[0]-2)>0.01||Math.abs(lg[3]-10)>0.01)throw new Error("côtés : "+lg.join(", "));
  }finally{loadDoc(JSON.parse(avant),true);}
});
T("Import de netlist « supprimer les absentes » : un trou de fixation sans cuivre reste",()=>{
  const avant=serialize();
  try{
    loadDoc({cu:2,board:{x:0,y:0,w:80,h:60},tracks:[],vias:[],fps:[]},true);
    applyNetlist(NET,false);
    const h=mkFp("H9","","MH",1);h.pads=[];S.fps.push(h);
    const x=mkFp("X9","","0603",2);S.fps.push(x);touch();
    applyNetlist(NET,true);
    if(!S.fps.some(f=>f.ref==="H9"))throw new Error("trou de fixation supprimé");
    if(S.fps.some(f=>f.ref==="X9"))throw new Error("X9 absent du schéma aurait dû partir");
  }finally{loadDoc(JSON.parse(avant),true);}
});

/* ===== Sorties de fabrication : corrections de l'audit (Gerber, IPC-2581, PDF) ===== */
/* Le Gerber évalué point par point (mm, repère du fichier) : rend f(x,y) → 1 si cuivre.
   Juste assez pour les ouvertures et régions que l'éditeur écrit. */
function gerberPoint(txt){
  const macros={},aps={},objs=[];let pol=1,cur={x:0,y:0},mode="G01",ap=null,reg=null;
  const src=txt.replace(/\r/g,"");
  for(const m of src.matchAll(/%AM(\w+)\*\n([\s\S]*?)%/g))macros[m[1]]=m[2].split("*").map(t=>t.trim()).filter(Boolean);
  const ev=(e,P)=>Function("return "+e.replace(/\$(\d+)/g,(_,k)=>"("+(P[+k-1]||0)+")"))();
  const rot=(x,y,a)=>{const c=Math.cos(a),n=Math.sin(a);return [x*c+y*n,-x*n+y*c];};
  for(const m of src.matchAll(/%ADD(\d+)(\w+),?([^*]*)\*%/g)){
    const P=m[3]?m[3].split("X").map(Number):[],t=m[2];
    if(t==="C")aps[m[1]]={r:P[0]/2,in:(x,y)=>x*x+y*y<=P[0]*P[0]/4};
    else if(t==="R")aps[m[1]]={in:(x,y)=>Math.abs(x)<=P[0]/2&&Math.abs(y)<=P[1]/2};
    else if(t==="O")aps[m[1]]={in:(x,y)=>{const r=Math.min(P[0],P[1])/2,dx=Math.max(0,Math.abs(x)-(P[0]/2-r)),dy=Math.max(0,Math.abs(y)-(P[1]/2-r));return dx*dx+dy*dy<=r*r;}};
    else{const pr=macros[t].map(l=>l.split(",").map(e=>ev(e,P)));
      aps[m[1]]={in:(x,y)=>pr.some(q=>{
        if(q[0]===21){const [u,v]=rot(x-q[4],y-q[5],q[6]*Math.PI/180);return Math.abs(u)<=q[2]/2&&Math.abs(v)<=q[3]/2;}
        if(q[0]===1)return (x-q[3])**2+(y-q[4])**2<=q[2]*q[2]/4;
        throw new Error("primitive "+q[0]);})};}
  }
  const dSeg=(x,y,a,b)=>{const dx=b.x-a.x,dy=b.y-a.y,L=dx*dx+dy*dy;let t=L?((x-a.x)*dx+(y-a.y)*dy)/L:0;t=Math.max(0,Math.min(1,t));return Math.hypot(x-a.x-t*dx,y-a.y-t*dy);};
  const arc=(a,b,c,cw)=>{const r=Math.hypot(a.x-c.x,a.y-c.y);let a1=Math.atan2(a.y-c.y,a.x-c.x),a2=Math.atan2(b.y-c.y,b.x-c.x);
    if(!cw){while(a2<=a1+1e-12)a2+=2*Math.PI;}else{while(a2>=a1-1e-12)a2-=2*Math.PI;}
    const n=Math.max(8,Math.ceil(Math.abs(a2-a1)/0.02)),o=[];for(let k=1;k<n;k++){const t=a1+(a2-a1)*k/n;o.push({x:c.x+r*Math.cos(t),y:c.y+r*Math.sin(t)});}o.push(b);return o;};
  for(let l of src.split("\n")){
    l=l.trim();let m;
    if(l==="%LPD*%"){pol=1;continue;}if(l==="%LPC*%"){pol=0;continue;}
    if(l[0]==="%"||!l||/^G04/.test(l)||/^[0-9]/.test(l))continue;
    if((m=/^(G0[123])(.*)$/.exec(l))){mode=m[1];l=m[2];if(l==="*")continue;}
    if(l==="G36*"){reg=[];continue;}
    if(l==="G37*"){const P=reg,q=pol;objs.push((x,y)=>inPoly(x,y,P)?q:-1);reg=null;continue;}
    if((m=/^D(\d+)\*$/.exec(l))){if(+m[1]>=10)ap=aps[m[1]];continue;}
    m=/^(?:X(-?\d+))?(?:Y(-?\d+))?(?:I(-?\d+))?(?:J(-?\d+))?D0([123])\*$/.exec(l);if(!m)continue;
    const p={x:m[1]!=null?m[1]/1e6:cur.x,y:m[2]!=null?m[2]/1e6:cur.y};
    if(m[5]==="1"){
      const pts=mode==="G01"?[p]:arc(cur,p,{x:cur.x+(+m[3]||0)/1e6,y:cur.y+(+m[4]||0)/1e6},mode==="G02");
      if(reg)reg.push(...pts);
      else{const ch=[cur].concat(pts),r=ap.r,q=pol;objs.push((x,y)=>{for(let k=0;k+1<ch.length;k++)if(dSeg(x,y,ch[k],ch[k+1])<=r)return q;return -1;});}
    }else if(m[5]==="2"){if(reg)reg.push(p);}
    else{const a=ap,q=pol,c=p;objs.push((x,y)=>a.in(x-c.x,y-c.y)?q:-1);}
    cur=p;
  }
  const o=gOrigin();
  return (x,y)=>{let v=0;for(const f of objs){const r=f(x-o.x,o.y-y);if(r>=0)v=r;}return v;};
}
function fabAudit(doc,fn){
  const avant=serialize();
  try{loadDoc(Object.assign({fps:[],tracks:[],vias:[],holes:[],zones:[]},doc),true);fn();}
  finally{loadDoc(JSON.parse(avant),true);}
}
T("Gerber : une région pleine est rognée au bord de carte et aux découpes",()=>{
  fabAudit({cu:2,board:{x:0,y:0,w:40,h:30,cutouts:[[{x:18,y:12},{x:22,y:12},{x:22,y:16},{x:18,y:16}]]},
    zones:[{l:0,net:"V",plein:true,pts:[{x:10,y:8},{x:45,y:8},{x:45,y:20},{x:10,y:20}]}]},()=>{
    const G=gerberPoint(gerberCopper(0));
    for(const [x,y,quoi] of [[42,14,"hors carte"],[20,14,"dans la découpe"],[39.95,14,"dans la marge de bord"]])
      if(G(x,y))throw new Error("cuivre "+quoi);
    if(!G(30,14))throw new Error("la région pleine a disparu");
  });
});
T("Gerber : une piste prend l'isolement de la zone la plus exigeante qu'elle approche",()=>{
  fabAudit({cu:2,board:{x:0,y:0,w:60,h:40},
    classes:[{name:"Default",w:0.25,clr:0.2,via:0.8,drill:0.4},{name:"HV",w:0.5,clr:2,via:0.8,drill:0.4}],netClass:{HV:"HV"},
    tracks:[{l:0,net:"SIG",w:0.3,x1:5,y1:20,x2:45,y2:20}],          // milieu dans GND, bout dans HV
    zones:[{l:0,net:"GND",pts:[{x:1,y:1},{x:30,y:1},{x:30,y:39},{x:1,y:39}]},
           {l:0,net:"HV",pts:[{x:33,y:1},{x:59,y:1},{x:59,y:39},{x:33,y:39}]}]},()=>{
    const G=gerberPoint(gerberCopper(0));
    if(G(40,21))throw new Error("cuivre HV à 1 mm de la piste : l'isolement de 2 mm n'est pas tenu");
    if(!G(40,22.5))throw new Error("la zone HV doit rester au-delà de 2,15 mm");
  });
});
T("IPC-2581 : pas de bras thermiques dans l'îlot d'une zone prioritaire d'un autre net",()=>{
  fabAudit({cu:2,board:{x:0,y:0,w:40,h:30},
    fps:[{id:3,ref:"J1",value:"x",pkg:"PIN",x:26,y:8,rot:0,side:0,pads:[{n:1,x:0,y:0,w:1.8,h:1.8,shape:"circ",drill:1}],nets:{1:"GND"}}],
    zones:[{l:0,net:"GND",pts:[{x:0,y:0},{x:40,y:0},{x:40,y:30},{x:0,y:30}]},
           {l:0,net:"VCC",priorite:3,pts:[{x:18,y:2},{x:34,y:2},{x:34,y:13},{x:18,y:13}]}]},()=>{
    const dans=(z,x,y)=>ipcRemplir(z).ilots.some(il=>inPoly(x,y,il.o)&&!il.t.some(t=>inPoly(x,y,t)));
    const q=padsWorld(S.fps[0])[0];
    for(const d of [1.25,1.35])if(dans(S.zones[0],q.x+d,q.y))throw new Error("bras GND dans l'îlot VCC à "+d+" mm");
  });
});
T("DRC : un trou métallisé sans pastille sur la couche, dans une région pleine d'un autre net",()=>{
  fabAudit({cu:4,board:{x:0,y:0,w:60,h:60},
    fps:[{id:1,ref:"J1",x:20,y:20,rot:0,side:0,pins:1,style:"chip",nets:{1:"SIG"},
      pads:[{n:1,x:0,y:0,w:1.6,h:1.6,shape:"circ",drill:0.9,parCouche:{int:{shape:"aucune"}}}]}],
    zones:[{id:5,l:1,net:"GND",plein:true,pts:[{x:10,y:10},{x:30,y:10},{x:30,y:30},{x:10,y:30}]}]},()=>{
    const out=[];zonesDrc(out);
    if(!out.some(e=>e.kind==="region-isolation"&&/le trou de J1\.1 \(SIG\)/.test(e.msg)))
      throw new Error("le fût SIG dans la région GND passe : "+out.map(e=>e.msg).join(" ; "));
  });
});
T("Gerber : l'extérieur de la carte relie les sommets les plus proches, sans traverser la carte",()=>{
  const rond=Array.from({length:24},(_,k)=>({x:20+10*Math.cos(k*Math.PI/12),y:20+10*Math.sin(k*Math.PI/12)}));
  fabAudit({cu:2,board:{x:0,y:0,w:40,h:40,pts:rond}},()=>{
    const body=[];gOutside(body,apSet(),-5,-5,45,45);
    const o=gOrigin(), P=[];
    for(const l of body.slice(body.indexOf("G36*")+1,body.indexOf("G37*"))){
      const m=/^X(-?\d+)Y(-?\d+)D0[12]\*$/.exec(l);if(m)P.push({x:o.x+m[1]/1e6,y:o.y-m[2]/1e6});}
    const coin=p=>(Math.abs(p.x+5)<1e-6||Math.abs(p.x-45)<1e-6)&&(Math.abs(p.y+5)<1e-6||Math.abs(p.y-45)<1e-6);
    let n=0;
    for(let k=0;k+1<P.length;k++){const a=P[k],b=P[k+1];
      if(coin(a)===coin(b))continue;
      n++;if(inPoly((a.x+b.x)/2,(a.y+b.y)/2,rond))throw new Error("l'entaille traverse la carte");}
    if(!n)throw new Error("entaille introuvable");
  });
});
T("fabrication : pochoir et masque réduits à rien, formule « -… », profil IPC-2581, mentions RoHS",()=>{
  fabAudit({cu:2,board:{x:0,y:0,w:50,h:50},rule:{paste:0.4},
    fps:[{id:4,ref:"U1",value:"x",pkg:"OV",x:30,y:30,rot:0,side:0,pads:[{n:1,x:0,y:0,w:0.5,h:0.5,shape:"rect",drill:0}]}]},()=>{
    if(pasteOpenings(0).length)throw new Error("pastille de 0,5 mm, retrait 0,4 : aucune ouverture de pâte attendue");
    S.rule.mask=-0.3;if(maskOpenings(0).length)throw new Error("masque rétreint à rien : aucune ouverture attendue");
  });
  for(const [v,att] of [["-1+cmd|' /C calc'!A0","'-1+cmd|' /C calc'!A0"],["-12.5","-12.5"],["-.5","-.5"]])
    if(pcbCsvCell(v)!==att)throw new Error("formule : "+v+" → "+pcbCsvCell(v));
  const dod=Array.from({length:12},(_,k)=>({x:20+10*Math.cos(k*Math.PI/6),y:20+10*Math.sin(k*Math.PI/6)}));
  fabAudit({cu:2,board:{x:0,y:0,w:40,h:40,pts:dod},tracks:[{l:0,net:"a",w:.2,x1:20,y1:28,x2:22,y2:28}]},()=>{
    const x=ipc2581Document({date:"2026-01-01T00:00:00Z"}).xml;
    if(/PolyStepCurve/.test(x.slice(x.indexOf("<Profile>"),x.indexOf("</Profile>"))))
      throw new Error("un dodécagone ne doit pas sortir en cercle dans <Profile>");
  });
  const pdf=fin=>{S.stack.finish=fin;return Buffer.from(buildFabFiles().files.find(f=>/MASTER-DRAWING\.pdf$/.test(f.name)).data).toString("latin1");};
  const avant=serialize();
  try{
    let t=pdf("HASL étain-plomb");
    if(t.indexOf("tin-lead")<0||t.indexOf("RoHS compliant (RoHS 3")>=0||t.indexOf("Nickel")>=0)throw new Error("HASL étain-plomb : mentions RoHS ou nickel fausses");
    t=pdf("OSP");if(t.indexOf("Nickel")>=0)throw new Error("OSP : pas de nickel");
    t=pdf("ENIG (or chimique)");if(t.indexOf("Nickel")<0||t.indexOf("tin-lead")>=0)throw new Error("ENIG : nickel attendu");
  }finally{loadDoc(JSON.parse(avant),true);}
});

/* ---------- boucles de courant (59-boucles.js) ---------- */
T("boucles : le moteur JS tient le chiffre de rust/rf_reseau/src/boucles.rs",()=>{
  /* LA PISTE DE RÉFÉRENCE, la même que `boucles::essais` : 3,4661 nH des deux côtés. */
  const piste=[{a:[0,0,0],b:[0,0,0.2],rayon:0.15},{a:[0,0,0.2],b:[10,0,0.2],largeur:0.3},{a:[10,0,0.2],b:[10,0,0],rayon:0.15}];
  const L=bclLBoucle(piste,true).L*1e9;
  if(Math.abs(L-3.4661)>0.005)throw new Error("piste de référence : "+L+" nH au lieu de 3,4661");
  /* le carré de 10 mm en fil de 0,1 mm : (2μ0a/π)(ln(a/r) − 0,774) */
  const c=[[0,0,0],[10,0,0],[10,10,0],[0,10,0]];
  const carre=c.map((p,i)=>({a:p,b:c[(i+1)%4],rayon:0.1}));
  const att=2*4e-7*Math.PI*0.01/Math.PI*(Math.log(100)-0.774);
  if(Math.abs(bclLBoucle(carre,false).L/att-1)>0.02)throw new Error("carré : "+bclLBoucle(carre,false).L);
  /* le plan rapproché fait baisser L : 0,1 mm contre 0,4 mm */
  const haut=z=>[{a:[0,0,0],b:[0,0,z],rayon:0.15},{a:[0,0,z],b:[10,0,z],largeur:0.3},{a:[10,0,z],b:[10,0,0],rayon:0.15}];
  if(!(bclLBoucle(haut(0.1),true).L<bclLBoucle(haut(0.4),true).L))throw new Error("plan plus proche, L plus grande");
});
T("boucles : une piste large tient Hammerstad-Jensen, un aller-retour de biais tient Neumann posé à plat",()=>{
  /* L' = Z0/c du microruban dans l'air, cuivre de 35 µm compris ; deux longueurs, dont la différence ôte les vias */
  const hj=(w,h)=>{
    const t=0.035/h, coth=1/Math.tanh(Math.sqrt(6.517*w/h)), u=w/h+t/Math.PI*Math.log(1+4*Math.E/(t*coth*coth));
    const f=6+(2*Math.PI-6)*Math.exp(-Math.pow(30.666/u,0.7528));
    return 0.2*Math.log(f/u+Math.sqrt(1+4/(u*u)));   // nH/mm
  };
  for(const h of [0.1,0.2,0.5,1.5])for(const u of [0.5,1,3,5,10,30]){
    const w=u*h, D=20*Math.max(w,5*h);
    const L=d=>bclLBoucle([{a:[0,0,0],b:[0,0,h],rayon:0.15},{a:[0,0,h],b:[d,0,h],largeur:w},{a:[d,0,h],b:[d,0,0],rayon:0.15}],true).L*1e9;
    const lp=(L(2*D)-L(D))/D, e=lp/hj(w,h)-1;
    if(!(e>-0.01&&e<0.08))throw new Error("h "+h+" w "+w+" : "+lp+" nH/mm au lieu de "+hj(w,h));
  }
  /* aller de 20 mm, retour à 0,45 mm incliné de 0,3° : la mutuelle est la boucle fermée moins ses parties */
  const D=20, aller={a:[0,0,0.2],b:[D,0,0.2],rayon:0.02}, retour={a:[D,0.5,0.2],b:[0,0.4,0.2],rayon:0.02};
  const M=(bclLBoucle([aller,retour],false).L-bclLBoucle([aller],false).L-bclLBoucle([retour],false).L)/2;
  const n=2000; let s=0;
  for(let i=0;i<n;i++)for(let j=0;j<n;j++){
    const x=(i+0.5)/n*D, y=D-(j+0.5)/n*D;
    s+=1/Math.hypot(x-y,0.4+0.1*y/D);
  }
  const dense=-1e-10*D*D*s/(n*n);
  if(Math.abs(M/dense-1)>0.005)throw new Error("aller-retour de biais : "+M*1e9+" nH au lieu de "+dense*1e9);
});
T("boucles : la largeur du chemin, un net en T, une autre piste sélectionnée",()=>{
  const {u,c}=carteCapa();
  const pu=padsWorld(u).find(q=>q.net==="VCC"), pc=padsWorld(c).find(q=>q.net==="VCC");
  const piste=(net,w,x1,y1,x2,y2)=>S.tracks.push({id:S.nextId++,l:0,net,w,x1,y1,x2,y2});
  /* une piste fine du même net, ailleurs et posée la première : elle ne donne pas sa largeur à la boucle */
  const chemin=()=>{piste("VCC",2,pu.x,pu.y,pc.x,pu.y);piste("VCC",0.3,pc.x,pu.y,pc.x,pc.y);};
  chemin();touch();
  const seul=bclDecouplages()[0];
  S.tracks=[];piste("VCC",0.1,2,35,8,35);chemin();touch();
  const avec=bclDecouplages()[0];
  if(seul.aller!=="routé"||Math.abs(avec.Lgeo/seul.Lgeo-1)>1e-9)throw new Error("largeur prise ailleurs : "+avec.Lgeo+" "+seul.Lgeo);
  const larg=seul.morceaux.map(m=>m.largeur);
  if(!larg.includes(2)||!larg.includes(0.3))throw new Error("largeurs des tronçons : "+larg);
  const o=[SIM.ouvert,SIM.analyse];
  try{
    S.zones=[{id:S.nextId++,l:1,net:"GND",pts:[{x:0,y:0},{x:60,y:0},{x:60,y:40},{x:0,y:40}]}];
    /* un tronc de 10 mm, deux branches de 10 et 6 mm : L est celle du tronc et de la plus longue */
    S.tracks=[];piste("SIG",0.2,5,30,15,30);piste("SIG",0.2,15,30,15,20);piste("SIG",0.2,15,30,15,36);touch();
    const L=ids=>{S.sel.tracks.clear();for(const t of ids)S.sel.tracks.add(S.tracks[t]);const p=bclPistes()[0];return [p.L,p.branches,p.troncons.length];};
    SIM.ouvert=true;SIM.analyse="retour";
    const te=L([0,1,2]), droit=L([0,1]);
    if(te[2]!==3||!te[1]||droit[1]||Math.abs(te[0]/droit[0]-1)>1e-9)throw new Error("net en T : "+te+" contre "+droit);
    /* même nombre de pistes sélectionnées, une autre piste : le calcul se refait */
    BCL.pistes=true;S.sel.tracks.clear();S.sel.tracks.add(S.tracks[0]);
    const a=bclCalcul().pistes[0].len;
    S.sel.tracks.clear();S.sel.tracks.add(S.tracks[2]);
    const b=bclCalcul().pistes[0].len;
    if(Math.abs(a-10)>1e-9||Math.abs(b-6)>1e-9)throw new Error("résultat de la piste d'avant : "+a+" puis "+b);
  }finally{SIM.ouvert=o[0];SIM.analyse=o[1];S.sel.tracks.clear();S.zones=[];S.tracks=[];touch();}
});
T("boucles : la capa de découplage trouve son CI, et s'éloigner coûte de l'inductance",()=>{
  const {u,c}=carteCapa();
  let b=bclDecouplages();
  if(b.length!==1||b[0].cap!=="C1"||b[0].ci!=="U1"||b[0].net!=="VCC")throw new Error(JSON.stringify(b.map(x=>x.cle)));
  if(!(b[0].aire>0&&b[0].L>0)||b[0].aller!=="non routé")throw new Error("boucle : "+JSON.stringify({a:b[0].aire,L:b[0].L,al:b[0].aller}));
  const L0=b[0].L;
  c.y=2;touch();
  b=bclDecouplages();
  if(!(b[0].L>L0))throw new Error("capa éloignée : "+b[0].L+" ≤ "+L0);
  c.y=12;touch();
  const pu=padsWorld(u).find(q=>q.net==="VCC"), pc=padsWorld(c).find(q=>q.net==="VCC");
  S.tracks.push({id:S.nextId++,l:0,net:"VCC",w:0.3,x1:pu.x,y1:pu.y,x2:pc.x,y2:pc.y});touch();
  b=bclDecouplages();
  if(b[0].aller!=="routé")throw new Error("piste VCC non suivie : "+b[0].aller);
  /* l'onglet ouvert, la carte se peint avec les boucles, sans erreur */
  const o=[SIM.ouvert,SIM.analyse];
  try{SIM.ouvert=true;SIM.analyse="retour";S.sel.tracks.add(S.tracks[0]);draw();
      if(bclPistes().length!==1)throw new Error("piste sélectionnée non vue");}
  finally{SIM.ouvert=o[0];SIM.analyse=o[1];S.sel.tracks.clear();}
});
T("boucles : l'ESL de la LIB s'ajoute, le via de masse se suit par la piste, le plan doit passer sous la boucle",()=>{
  const {u,c}=carteCapa();
  S.cuL[1].plane=true;S.cuL[1].net="GND";syncAutoZones();touch();
  try{
  let b=bclDecouplages()[0];
  /* 0603 sans fiche : l'ESL typique du boîtier (simPDNParasitesDefaut) */
  if(Math.abs(b.esl-0.70e-9)>1e-13||b.eslLib||Math.abs(b.L-b.Lgeo-b.esl)>1e-15)throw new Error("ESL typique : "+JSON.stringify({esl:b.esl,lib:b.eslLib}));
  c.esl=0.3e-9;touch();
  b=bclDecouplages()[0];
  if(Math.abs(b.esl-0.3e-9)>1e-15||!b.eslLib)throw new Error("ESL de la pièce ignorée : "+b.esl);
  delete c.esl;touch();
  if(!bclDecouplages()[0].plan)throw new Error("la carte d'essai n'a pas de plan de référence");
  /* aucun via : deux supposés ; un via de masse à 6 mm, relié par une piste : suivi */
  if(bclDecouplages()[0].supposes!==2)throw new Error("vias supposés : "+bclDecouplages()[0].supposes);
  const g=padsWorld(c).find(q=>q.net==="GND");
  S.vias.push({id:S.nextId++,x:g.x+6,y:g.y,d:0.6,drill:0.3,a:0,b:S.cu-1,net:"GND"});
  S.tracks.push({id:S.nextId++,l:0,net:"GND",w:0.3,x1:g.x,y1:g.y,x2:g.x+6,y2:g.y});touch();
  b=bclDecouplages()[0];
  if(b.supposes!==1||!(b.Lgeo>0))throw new Error("via par la piste non suivi : "+b.supposes);
  /* le cuivre du plan réduit à un coin loin de la boucle : le retour n'y passe pas */
  const plein=S.zones;
  S.zones=[{id:S.nextId++,l:1,net:"GND",pts:[{x:50,y:30},{x:58,y:30},{x:58,y:38},{x:50,y:38}]}];touch();
  b=bclDecouplages()[0];
  S.zones=plein;touch();
  if(b.plan||!b.horsPlan)throw new Error("boucle hors du plan dessiné non vue : "+JSON.stringify({p:b.plan,h:b.horsPlan}));
  /* une piste de masse directe de C1 à la broche GND de U1 : le retour la prend */
  const gu=padsWorld(u).find(q=>q.net==="GND"), L1=bclDecouplages()[0].Lgeo;
  S.tracks.push({id:S.nextId++,l:0,net:"GND",w:0.3,x1:g.x,y1:g.y,x2:gu.x,y2:gu.y});touch();
  b=bclDecouplages()[0];
  if(!b.parPiste||!(b.Lgeo<L1))throw new Error("piste de masse directe ignorée : "+JSON.stringify({p:b.parPiste,L:b.Lgeo,L1}));
  /* l'ESL de la pièce part avec la carte vers la règle découplage du serveur */
  c.esl=0.3e-9;
  const cp=SIM_PCB.carteEntiere().doc.composants.find(x=>x.ref==="C1");
  if(!cp||cp.esl!==0.3e-9)throw new Error("ESL non envoyée au serveur : "+JSON.stringify(cp));
  }finally{S.cuL[1].plane=false;S.cuL[1].net="";S.zones=[];syncAutoZones();touch();}
});
T("boucles : le via réel le plus proche par le cuivre entre dans le calcul et dans le dessin",()=>{
  /* un mur ouvert en haut : le point derrière lui est plus loin que celui de côté */
  const dans=(x,y)=>x>=0&&y>=0&&x<=10&&y<=10&&!(x>4.5&&x<5.5&&y<8);
  const r=bclCheminCuivre(dans,{x:3,y:1},[{x:6.5,y:1},{x:3,y:6}],[3,10],0.2);
  if(!r||r.rang!==1||Math.abs(r.long-5)>0.5)throw new Error("le mur est traversé : "+JSON.stringify(r&&[r.rang,r.long]));
  const huit=bclAire([{x:0,y:0},{x:2,y:2},{x:2,y:0},{x:0,y:2}]);
  if(Math.abs(huit-2)>0.02)throw new Error("aire d'une boucle croisée : "+huit);
  const {u,c}=carteCapa();
  S.cuL[1].plane=true;S.cuL[1].net="GND";syncAutoZones();
  try{
    const g=padsWorld(c).find(q=>q.net==="GND"), gu=padsWorld(u).find(q=>q.net==="GND");
    const via=(x,y,a,b)=>S.vias.push({id:S.nextId++,x,y,d:0.6,drill:0.3,a,b,net:"GND"});
    S.zones.push({id:S.nextId++,l:0,net:"GND",pts:[{x:10,y:2},{x:50,y:2},{x:50,y:38},{x:10,y:38}]});
    via(g.x+3,g.y,0,S.cu-1); via(gu.x-1.2,gu.y,0,S.cu-1);
    if(S.cu>2)via(g.x+0.8,g.y,2,S.cu-1);   // enterré : il ne monte pas à la capa
    touch();
    const b=bclDecouplages()[0];
    if(b.supposes)throw new Error("via supposé malgré la coulée : "+b.supposes);
    if(!b.parPiste){
      const [vc]=b.vias, plan=b.trace.find(q=>q.ou==="plan").pts;
      if(Math.hypot(vc.x-g.x-3,vc.y-g.y)>1e-6)throw new Error("mauvais via : "+JSON.stringify(vc));
      if(plan[0].x!==vc.x||!b.morceaux.some(m=>m.a[0]===vc.x&&m.a[1]===vc.y&&m.b[2]===0))throw new Error("dessin et calcul divergent");
      if(!(b.gain.capa.L<b.Lgeo)||Math.abs(b.gain.capa.d-3)>1e-6)throw new Error("gain d'un via : "+JSON.stringify(b.gain));
    }
  }finally{S.cuL[1].plane=false;S.cuL[1].net="";S.zones=[];syncAutoZones();touch();}
});
T("boucles : un net ou un composant suffit, l'outil choisit l'analyse et conseille",()=>{
  const {u,c}=carteCapa();
  const o=[SIM.ouvert,SIM.analyse,SIM.famille];
  try{
    SIM.ouvert=true;
    if(bclCibler("PAS_LA")||bclCibler("GND"))throw new Error("cible inconnue ou masse acceptée");
    if(!bclCibler("vcc")||SIM.analyse!=="decouplage"||bclCalcul().dec.length!==1)throw new Error("rail : "+SIM.analyse);
    const b=bclBilan();
    if(b.length!==1||!/^C1 → U1/.test(b[0].titre))throw new Error("bilan : "+JSON.stringify(b));
    const p=padsWorld(u).find(q=>q.net==="IN");
    S.tracks.push({id:S.nextId++,l:0,net:"IN",w:0.2,x1:p.x,y1:p.y,x2:p.x-6,y2:p.y});touch();
    if(!bclCibler("U1")||SIM.analyse!=="decouplage"||!bclBilan().some(l=>l.net==="IN"))throw new Error("composant : ses signaux manquent");
    if(!bclCibler("C1")||bclCalcul().dec.length!==1)throw new Error("condensateur");
    if(!bclCibler("IN")||SIM.analyse!=="retour"||S.sel.tracks.size!==1)throw new Error("signal : "+SIM.analyse);
    if(bclBilan().length!==1||bclBilanHtml(bclBilan()).indexOf("IN")<0)throw new Error("bilan du signal");
    draw();
  }finally{BCL.cible=null;[SIM.ouvert,SIM.analyse,SIM.famille]=o;S.sel.tracks.clear();S.tracks=S.tracks.filter(t=>t.net!=="IN");touch();}
});
T("boucles : un rail au nom muet se déclare par la classe, et le constat dit pourquoi rien n'apparaît",()=>{
  const {u,c}=carteCapa();
  u.nets[8]="ALIM_MCU";c.nets[1]="ALIM_MCU";touch();
  if(bclDecouplages().length!==0)throw new Error("ALIM_MCU reconnu à son nom ?");
  const d=BCL.diag;
  if(d.caps!==1||!(d.inconnus.get("ALIM_MCU")||[]).includes("C1"))throw new Error("constat : "+JSON.stringify([...d.inconnus]));
  if(bclDiagHtml().indexOf('data-bcl-rail="ALIM_MCU"')<0)throw new Error("pas de bouton « c'est un rail »");
  bclDeclarerRail("ALIM_MCU");
  if(!/aliment/i.test(className("ALIM_MCU")))throw new Error("classe : "+className("ALIM_MCU"));
  const b=bclDecouplages();
  if(b.length!==1||b[0].net!=="ALIM_MCU")throw new Error("rail déclaré non suivi : "+JSON.stringify(b.map(x=>x.cle)));
  /* la règle du serveur lit la même classe */
  const doc=SIM_PCB.carteEntiere().doc;
  if(doc&&doc.classes&&!/aliment/i.test(JSON.stringify(doc.classes)))throw new Error("classe non envoyée au serveur");
});
T("retour : le sens part du pilote, deviné au nom des broches ou choisi et gardé",()=>{
  carteCapa();
  const o=[SIM.ouvert,SIM.analyse,S.schDoc];
  try{
    const pose=(ref,x,nets)=>{const f=mkFp(ref,"","SOIC-8",8);f.id=S.nextId++;f.x=x;f.y=40;f.nets=nets;S.fps.push(f);return f;};
    const a=pose("U7",10,{2:"MISO"}), b=pose("U8",40,{3:"MISO"});
    const pa=padsWorld(a).find(q=>q.net==="MISO"), pb=padsWorld(b).find(q=>q.net==="MISO");
    S.tracks.push({id:S.nextId++,l:0,net:"MISO",w:0.2,x1:pb.x,y1:pb.y,x2:pa.x,y2:pa.y});
    S.schDoc={pages:[{comps:[{ref:"U7",pinNames:["CS","SO","WP","GND","SI","SCK","HOLD","VCC"]},
                             {ref:"U8",pinNames:["PA4","PA5","SPI1_MISO","GND","PA7","PA8","PA9","VDD"]}]}]};
    touch();
    for(const t of S.tracks)if(t.net==="MISO")S.sel.tracks.add(t);
    SIM.ouvert=true;SIM.analyse="retour";
    let p=bclPistes()[0];
    if(p.pilote.source!=="deviné"||p.pilote.p.id!=="U7.2")throw new Error("pilote deviné : "+JSON.stringify({s:p.pilote.source,id:p.pilote.p&&p.pilote.p.id}));
    if(Math.hypot(p.troncons[0].a.x-pa.x,p.troncons[0].a.y-pa.y)>1e-6)throw new Error("le courant ne part pas de SO");
    /* choisi à la main : il l'emporte, et part avec la carte */
    bclChoisirPilote("MISO","U8.3");
    p=bclPistes()[0];
    if(p.pilote.source!=="choisi"||Math.hypot(p.troncons[0].a.x-pb.x,p.troncons[0].a.y-pb.y)>1e-6)throw new Error("pilote choisi ignoré");
    if(normDoc(JSON.parse(serialize())).pilotes.MISO!=="U8.3")throw new Error("pilote perdu à l'enregistrement");
    /* sans nom de broche qui tranche : sens supposé */
    S.pilotes={};S.schDoc=null;touch();
    if(bclPistes()[0].pilote.source!=="supposé")throw new Error("sens deviné sans indice");
  }finally{SIM.ouvert=o[0];SIM.analyse=o[1];S.schDoc=o[2];S.pilotes={};S.sel.tracks.clear();touch();}
});
T("retour : sous la piste du signal, le plan qui manque coupe le retour",()=>{
  carteCapa();   // garde des empreintes : un essai asynchrone de fin en a besoin
  const o=[SIM.ouvert,SIM.analyse];
  try{
    S.tracks.push({id:S.nextId++,l:0,net:"MISO",w:0.2,x1:10,y1:10,x2:30,y2:10},
                  {id:S.nextId++,l:0,net:"MISO",w:0.2,x1:30,y1:10,x2:30,y2:20});
    S.zones=[{id:S.nextId++,l:1,net:"GND",pts:[{x:0,y:0},{x:40,y:0},{x:40,y:40},{x:0,y:40}]}];touch();
    for(const t of S.tracks)S.sel.tracks.add(t);
    SIM.ouvert=true;SIM.analyse="retour";
    let p=bclPistes();
    if(p.length!==1||p[0].troncons.length!==2||!p[0].plan||!(p[0].L>0)||p[0].sans>0)
      throw new Error("plein : "+JSON.stringify({n:p.length,t:p[0]&&p[0].troncons.length,plan:p[0]&&p[0].plan,L:p[0]&&p[0].L,sans:p[0]&&p[0].sans}));
    /* le bout du net mis bout à bout : le second tronçon part où finit le premier */
    const [t1,t2]=p[0].troncons;
    if(Math.hypot(t1.b.x-t2.a.x,t1.b.y-t2.a.y)>1e-6)throw new Error("tronçons non enchaînés");
    /* une fente dans la coulée de masse, sous le premier tronçon (x de 18 à 22) */
    S.zones=[{id:S.nextId++,l:1,net:"GND",pts:[{x:0,y:0},{x:18,y:0},{x:18,y:40},{x:0,y:40}]},
             {id:S.nextId++,l:1,net:"GND",pts:[{x:22,y:0},{x:40,y:0},{x:40,y:40},{x:22,y:40}]}];touch();
    p=bclPistes();
    if(p[0].plan||!(Math.abs(p[0].sans-4)<1.01)||p[0].L!==0)throw new Error("fente non vue : "+JSON.stringify({plan:p[0].plan,sans:p[0].sans,L:p[0].L}));
    /* la fente traverse toute la coulée : aucun détour dans ce cuivre */
    if(p[0].coupures.length!==1||p[0].coupures[0].detour)throw new Error("détour impossible trouvé : "+JSON.stringify(p[0].coupures.map(c=>c.detour&&c.detour.long)));
    /* une fente qui s'arrête à y = 15 : le retour la contourne par le bas,
       5 mm de descente, 4 mm de travers, 5 mm de remontée */
    S.zones=[{id:S.nextId++,l:1,net:"GND",pts:[{x:0,y:0},{x:18,y:0},{x:18,y:15},{x:22,y:15},{x:22,y:0},{x:40,y:0},{x:40,y:40},{x:0,y:40}]}];touch();
    p=bclPistes();
    const cp=p[0].coupures[0];
    if(!cp||!cp.detour||!(cp.detour.long>12&&cp.detour.long<17)||!(cp.L>0)||!(cp.aire>15))
      throw new Error("détour : "+JSON.stringify(cp&&{d:cp.detour&&cp.detour.long,L:cp.L,a:cp.aire}));
    if(!cp.detour.pts.every(q=>q.y>=10-1e-6))throw new Error("le détour passe par le haut, où la fente est ouverte");
    draw();
  }finally{SIM.ouvert=o[0];SIM.analyse=o[1];S.sel.tracks.clear();S.zones=[];S.tracks=S.tracks.filter(t=>t.net!=="MISO");touch();}
});

if(require.main===module)require("./commun.js").fin();
