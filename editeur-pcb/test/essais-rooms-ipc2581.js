/* =============================================================================
   editeur-pcb/test/essais-rooms-ipc2581.js
   Banc d'essai de l'éditeur PCB — rooms et export IPC-2581.
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-rooms-ipc2581.js
   (ou node editeur-pcb/test/harness.js rooms-ipc2581).
   ============================================================================= */
"use strict";
const {fs,path,firstDiff,T}=require("./commun.js");

/* ==========================================================================
   Rooms : les blocs du schéma encadrés sur la carte (32-rooms.js)
   ========================================================================== */
function roomsDocEssai(){
  return {format:"schemedit-2",pages:[{name:"Hiérarchie",comps:[],drawings:[]},
    {name:"F1",comps:[{ref:"U1",x:50,y:50},{ref:"C3",x:60,y:40},{ref:"U2",x:500,y:50},{ref:"J1",x:900,y:900}],
     drawings:[{id:1,shape:"rect",label:"Clignoteur · astable 1,5 Hz",color:"#60a5fa",x1:0,y1:0,x2:200,y2:200},
               {id:2,shape:"rect",label:"Étage 1",color:"javascript:alert(1)",x1:400,y1:0,x2:600,y2:200},
               {id:3,shape:"line",label:"pas une zone",x1:0,y1:0,x2:10,y2:10},
               {id:4,shape:"rect",label:"Vide",x1:2000,y1:2000,x2:2100,y2:2100}]}]};
}
T("rooms : lues dans le document du schéma, composant par son centre",()=>{
  const z=roomsDepuisDoc(roomsDocEssai());
  if(z.length!==3)throw new Error("trois rectangles étiquetés attendus : "+z.map(x=>x.label).join(" | "));
  if(z[0].refs.join()!=="U1,C3"||z[1].refs.join()!=="U2"||z[2].refs.length)throw new Error(JSON.stringify(z.map(x=>x.refs)));
  if(roomNomCourt("Clignoteur TLC555 · D1 témoin")!=="Clignoteur TLC555")throw new Error("nom court");
  if(roomCouleur("javascript:alert(1)")!=="#f59e0b"||roomCouleur("#60A5FA")!=="#60A5FA")throw new Error("couleur non filtrée");
  // un rectangle de note décoché (« Zone fonctionnelle » : isZone false) n'est pas un bloc ; coché, si
  const doc=roomsDocEssai(), d=doc.pages[1].drawings;
  d.push({id:5,shape:"rect",label:"Note : LED côté bouchon",isZone:false,x1:0,y1:0,x2:200,y2:200},
         {id:6,shape:"rect",label:"",isZone:true,category:"Puissance",x1:0,y1:0,x2:200,y2:200});
  const n=roomsDepuisDoc(doc).map(x=>x.id);
  if(n.includes("sch:1:5")||!n.includes("sch:1:6"))throw new Error("note décochée ou zone cochée : "+n.join(", "));
});
T("rooms : une région autour des empreintes du bloc, qui suit le placement",()=>{
  exCharger(1);
  const avant=S.schDoc;
  S.schDoc=roomsDocEssai();touch();
  try{
    const L=roomsListe();
    if(L.length!==2)throw new Error("une room par bloc qui a des empreintes sur la carte (le bloc vide n'en a pas) : "+L.length);
    const r=L[0], u1=S.fps.find(f=>f.ref==="U1"), b=fpBBox(u1);
    if(r.nom!=="Clignoteur"||r.fps.length!==2)throw new Error(r.nom+" "+r.fps.length);
    if(!(r.x1<=b.x1&&r.y1<=b.y1&&r.x2>=b.x2&&r.y2>=b.y2))throw new Error("la room doit contenir U1");
    if(L[1].couleur!=="#f59e0b")throw new Error("couleur douteuse : repli");
    const x0=r.x1;
    u1.x-=200;touch();
    if(!(roomsListe()[0].x1<x0-100))throw new Error("la room suit le boîtier déplacé");
    u1.x+=200;touch();
    /* masquées : rien ne se peint, l'étiquette ne prend rien */
    roomsBasculer(false);
    if(roomsVisibles()||profilEtat().rooms!==false)throw new Error("masquer, et le profil le retient");
    const e=roomEtiquette(ctx,roomsListe()[0]);
    if(roomAuLabel((e.x1+e.x2)/2,(e.y1+e.y2)/2))throw new Error("masquées, les étiquettes ne se cliquent pas");
    roomsBasculer(true);
    const e2=roomEtiquette(ctx,roomsListe()[0]);
    const R=roomAuLabel((e2.x1+e2.x2)/2,(e2.y1+e2.y2)/2);
    if(!R||R.nom!=="Clignoteur")throw new Error("clic sur l'étiquette");
    roomsPeindreFond(ctx);roomsPeindre(ctx);
  }finally{S.schDoc=avant;touch();}
});
T("rooms : sans schéma, les zones de l'analyse « Motifs & Blocs » ; sans rien, aucune",()=>{
  exCharger(1);
  const avant=S.schDoc;
  S.schDoc={format:"schemedit-2",pages:[]};touch();
  try{
    const z=BLOC_PLACEMENT.getZones();
    const L=roomsListe();
    if(!z.length&&L.length)throw new Error("ni schéma ni analyse : aucune room");
  }finally{S.schDoc=avant;touch();}
});
T("empilage : rugosité et options de modèle — lecture bornée, aller-retour, couches",()=>{
  setCuCount(4);applyPreset(presetsFor(4)[0]);
  for(let i=0;i<S.cu;i++)setCuRug(i,null);
  delete S.stack.sim;touch();
  /* un document qui n'en parle pas n'en écrit rien, et se relit à l'identique */
  const vide=serialize();
  if(/"rug"|"sim"/.test(vide))throw new Error("un empilage lisse écrit une rugosité");
  loadDoc(JSON.parse(vide),true);
  if(serialize()!==vide)throw new Error("aller-retour lisse : "+firstDiff(JSON.parse(vide),JSON.parse(serialize()),""));
  /* lecture bornée */
  if(rugNorm({rms:0})!==null||rugNorm({rms:-1})!==null||rugNorm({m:"huray",a:1})!==null||rugNorm("x")!==null)
    throw new Error("une rugosité nulle ou incomplète doit disparaître");
  if(rugNorm({rms:99}).rms!==50||rugNorm({m:"?",rms:1}).m!=="hammerstad")throw new Error("bornes");
  if(JSON.stringify(rugNorm({m:"huray",a:0.5,sr:1.5,rms:3}))!=='{"m":"huray","a":0.5,"sr":1.5}')
    throw new Error("Huray garde ses deux paramètres et rien d'autre");
  if(simModelesNorm({causal:false,fref:1e9,via:SIM_VIA_DEFAUT})!==null)throw new Error("défauts écrits");
  if(JSON.stringify(simModelesNorm({causal:true,fref:2e9,via:"pi"}))!=='{"causal":true,"fref":2000000000,"via":"pi"}')
    throw new Error(JSON.stringify(simModelesNorm({causal:true,fref:2e9,via:"pi"})));
  if(simModelesNorm({causal:"oui",fref:-3,via:"bof"})!==null)throw new Error("options illisibles acceptées");
  /* saisies, puis aller-retour */
  setCuRug(0,{m:"hammerstad",rms:2});
  setCuRug(3,{m:"huray",a:0.5,sr:1.5});
  setSimModeles({causal:true,fref:2e9,via:"ligne"});
  touch();
  const a=serialize();
  loadDoc(JSON.parse(a),true);
  if(serialize()!==a)throw new Error("aller-retour : "+firstDiff(JSON.parse(a),JSON.parse(serialize()),""));
  if(cuRug(0).rms!==2||cuRug(3).m!=="huray"||cuRug(1)!==null)throw new Error("rugosités perdues");
  const m=simModeles();
  if(!m.causal||m.fref!==2e9||m.via!=="ligne")throw new Error(JSON.stringify(m));
  /* un document trafiqué se relit borné */
  const t=JSON.parse(a);
  t.stack.cu[1].rug={m:"huray",a:"x",sr:2};t.stack.sim={via:"rien",fref:"vite"};
  loadDoc(t,true);
  if(cuRug(1)!==null||S.stack.sim)throw new Error("lecture non bornée : "+JSON.stringify(S.stack.sim));
  loadDoc(JSON.parse(a),true);
  /* un modèle d'usine garde la rugosité, un autre compte de couches les faces */
  applyPreset(presetsFor(4)[0]);
  if(!cuRug(0)||!cuRug(3))throw new Error("le modèle d'usine efface la rugosité");
  setCuCount(6);
  if(!cuRug(0)||cuRug(5).m!=="huray"||!simModeles().causal)throw new Error("perdu au changement de couches");
  setCuCount(4);
});
T("empilage : la rugosité et les options partent au serveur, et se saisissent au panneau",()=>{
  setCuCount(4);applyPreset(presetsFor(4)[0]);
  for(let i=0;i<S.cu;i++)setCuRug(i,null);
  delete S.stack.sim;touch();
  /* lisse et par défaut : l'empilage envoyé est celui d'avant */
  let st=simStackup();
  if(st.layers.some(c=>"rugosite_rms_um" in c||"modele_rugosite" in c)||
     "dielectrique_causal" in st||"modele_via" in st)
    throw new Error("défauts envoyés : "+JSON.stringify(st).slice(0,200));
  /* la saisie au panneau : le cuivre du dessus, un réglage usuel */
  stkPick("cu",0);
  const h=$("stk").innerHTML;
  if(!/Rugosité du cuivre/.test(h)||!/skRugP/.test(h)||!/Modèles de simulation/.test(h)||!/skCausal/.test(h))
    throw new Error("panneau d'empilage sans rugosité ni options");
  $("skRugP").value="vlp";$("skRugP").onchange();
  if(!cuRug(0)||cuRug(0).rms!==0.6)throw new Error("réglage usuel non repris : "+JSON.stringify(cuRug(0)));
  undo();
  if(cuRug(0))throw new Error("l'annulation garde la rugosité");
  buildStackup();
  $("skRugRms").value="1.25";$("skRugRms").onchange();
  if(cuRug(0).rms!==1.25)throw new Error("Rq non repris");
  buildStackup();
  $("skRugM").value="huray";$("skRugM").onchange();
  if(cuRug(0).m!=="huray"||!(cuRug(0).a>0))throw new Error("passage à Huray");
  buildStackup();
  $("skRugSR").value="2";$("skRugSR").onchange();
  if(cuRug(0).sr!==2||!(cuRug(0).a>0))throw new Error("SR non repris");
  buildStackup();
  $("skCausal").checked=true;$("skCausal").onchange();
  if(!simModeles().causal)throw new Error("case causale");
  buildStackup();
  $("skFref").value="2.5";$("skFref").onchange();
  $("skViaM").value="pi";$("skViaM").onchange();
  if(simModeles().fref!==2.5e9||simModeles().via!=="pi")throw new Error(JSON.stringify(simModeles()));
  /* ce qui part au serveur, dans les unités qu'il lit */
  setCuRug(2,{m:"hammerstad",rms:0.3});
  st=simStackup();
  const c0=st.layers[simCuIndex(0)], c2=st.layers[simCuIndex(2)], c1=st.layers[simCuIndex(1)];
  if(c0.modele_rugosite!=="huray"||c0.rayon_nodule_um!==cuRug(0).a||c0.rapport_surface!==2||"rugosite_rms_um" in c0)
    throw new Error("Huray envoyé : "+JSON.stringify(c0));
  if(c2.modele_rugosite!=="hammerstad"||c2.rugosite_rms_um!==0.3)throw new Error("Rq envoyé : "+JSON.stringify(c2));
  if("modele_rugosite" in c1)throw new Error("un cuivre lisse envoie une rugosité");
  if(st.dielectrique_causal!==true||st.f_ref_dielectrique!==2.5e9||st.modele_via!=="pi")
    throw new Error("options envoyées : "+JSON.stringify(st).slice(-120));
  /* et c'est bien cet empilage que porte le document de simulation */
  S.tracks.push({l:0,net:"RUG",w:0.3,x1:2,y1:2,x2:12,y2:2});touch();
  const p=simDocPcb([S.tracks[S.tracks.length-1]],{z0:50,f1:1e8,f2:5e9,points:11,fc:1e9,tr:0});
  if(!p.doc||JSON.stringify(p.doc.stackup)!==JSON.stringify(st))
    throw new Error("document de simulation : "+(p.erreur||JSON.stringify(p.doc&&p.doc.stackup).slice(0,160)));
  S.tracks.pop();
  for(let i=0;i<S.cu;i++)setCuRug(i,null);
  delete S.stack.sim;touch();
});

T("empilage : un plan lisse DÉCLARÉ part comme Rq = 0 sous une piste rugueuse",()=>{
  /* Sans déclaration, le serveur prête au plan la rugosité de la piste
     (simulation_em `_rugosite_section`). Le réglage « Lisse déclaré » écrit
     {m:"hammerstad", rms:0, decl:true} dans le document et envoie
     rugosite_rms_um: 0 — la déclaration que le serveur lit. Une rugosité
     nulle non déclarée reste invisible, comme avant. */
  setCuCount(4);applyPreset(presetsFor(4)[0]);
  for(let i=0;i<S.cu;i++)setCuRug(i,null);
  delete S.stack.sim;touch();
  const decl=RUG_PRESETS.find(p=>p.id==="lisse-decl");
  if(!decl||decl.rms!==0||decl.decl!==true)throw new Error("réglage « lisse déclaré » absent");
  if(rugNorm({m:"hammerstad",rms:0})!==null)throw new Error("une rugosité nulle non déclarée doit disparaître");
  if(JSON.stringify(rugNorm(decl))!=='{"m":"hammerstad","rms":0,"decl":true}')
    throw new Error("lisse déclaré mal normalisé : "+JSON.stringify(rugNorm(decl)));
  if(rugNorm({m:"hammerstad",rms:0.5,decl:true}).decl)throw new Error("une rugosité non nulle n'est pas « déclarée lisse »");
  if(rugLabel(rugNorm(decl))!=="lisse (déclaré)")throw new Error(rugLabel(rugNorm(decl)));
  /* piste rugueuse sur le dessus, plan déclaré lisse dessous */
  setCuRug(0,{m:"hammerstad",rms:2});
  setCuRug(1,decl);
  touch();
  const st=simStackup();
  const c0=st.layers[simCuIndex(0)], c1=st.layers[simCuIndex(1)], c2=st.layers[simCuIndex(2)];
  if(c0.rugosite_rms_um!==2)throw new Error("piste : "+JSON.stringify(c0));
  if(c1.modele_rugosite!=="hammerstad"||c1.rugosite_rms_um!==0)throw new Error("plan déclaré lisse : "+JSON.stringify(c1));
  if("rugosite_rms_um" in c2||"modele_rugosite" in c2)throw new Error("un plan muet envoie une rugosité : "+JSON.stringify(c2));
  /* aller-retour du document, et le panneau le montre */
  const a=serialize();
  loadDoc(JSON.parse(a),true);
  if(serialize()!==a)throw new Error("aller-retour : "+firstDiff(JSON.parse(a),JSON.parse(serialize()),""));
  if(!cuRug(1)||cuRug(1).decl!==true||cuRug(1).rms!==0)throw new Error("déclaration perdue : "+JSON.stringify(cuRug(1)));
  stkPick("cu",1);
  const h=$("stk").innerHTML;
  if(!/Lisse déclaré/.test(h)||!/<option value="lisse-decl" selected/.test(h))throw new Error("panneau sans « Lisse déclaré » choisi");
  stkPick("cu",2);
  if(!/<option value="lisse" selected/.test($("stk").innerHTML))throw new Error("un plan muet doit se lire « Lisse »");
  /* le choix au panneau */
  $("skRugP").value="lisse-decl";$("skRugP").onchange();
  if(!cuRug(2)||cuRug(2).decl!==true)throw new Error("choix au panneau non repris : "+JSON.stringify(cuRug(2)));
  undo();
  if(cuRug(2))throw new Error("l'annulation garde la déclaration");
  for(let i=0;i<S.cu;i++)setCuRug(i,null);
  touch();
});

/* ==========================================================================
   Export IPC-2581 (35-ipc2581-export.js)
   Les deux cartes d'exemple, et la seconde chargée de ce que les exemples
   n'ont pas — contre-perçage, rugosité, composants dessous à angle
   quelconque, pastilles chanfreinée, polygonale et oblongue, arc, découpe de
   carte, trous NPTH, variante de montage. Chaque export est écrit dans
   dist/essai-ipc2581/ avec ce que l'éditeur en attend ; c'est
   rust/outils/tests/banc_ipc2581_export.rs qui les relit par la chaîne de la visionneuse
   (ipc2581_parser → ipc2581_json) et les valide contre le XSD.
   ========================================================================== */
const IPC_DATE="2026-10-10T12:00:00Z";
/* ce que l'éditeur attend de la relecture, dans le repère du fichier */
function ipcAttendu(){
  const o=gOrigin(), X=x=>r4(x-o.x), Y=y=>r4(o.y-y), n=S.cu;
  const nomCu=i=>S.cuL[i].name;
  const nets=new Set();
  for(const t of S.tracks)if(t.net)nets.add(t.net);
  for(const v of S.vias)if(v.net)nets.add(v.net);
  for(const z of S.zones)if(z.net)nets.add(z.net);
  const haut=new Map(mecaDossier().composants.map(c=>[c.ref,c.hauteur]));
  const comps=S.fps.map(fp=>({ref:fp.ref,x:X(fp.x),y:Y(fp.y),r:r4((360-(fp.rot||0))%360),m:fp.side?1:0,
    h:haut.get(fp.ref)==null?null:haut.get(fp.ref),
    couche:nomCu(fp.side?n-1:0),val:fp.value||"",mpn:fp.csvMpn||"",pose:varEstMonte(fp,S.variantes.active||""),
    pins:padsWorld(fp).map(q=>{if(q.net)nets.add(q.net);return {num:String(q.n),x:X(q.x),y:Y(q.y)};})}));
  const pistes={}, arcs=[];
  for(const t of S.tracks){
    if(arcOf(t)){const m=trkMid(t);arcs.push({couche:nomCu(t.l),mid:[X(m.x),Y(m.y)],len:r4(trkLen(t))});}
    else pistes[nomCu(t.l)]=(pistes[nomCu(t.l)]||0)+1;
  }
  const empilage=[{nom:"MASQUE_DESSUS",ep:S.stack.maskT,dk:S.stack.maskEr,type:"SOLDERMASK"}];
  for(let i=0;i<n;i++){
    empilage.push({nom:nomCu(i),ep:cuT(i),type:ipcFonctionCuivre(i)});
    if(i<diCount(n)){const d=diAt(i);empilage.push({nom:"DIELECTRIQUE_"+(i+1),ep:d.t,dk:d.er,df:d.df,mat:d.mat});}
  }
  if(n>1)empilage.push({nom:"MASQUE_DESSOUS",ep:S.stack.maskT,dk:S.stack.maskEr,type:"SOLDERMASK"});
  const rug={}, huray={};
  for(let i=0;i<n;i++){
    const r=cuRug(i);
    if(r&&r.m==="hammerstad")rug[nomCu(i)]=r.rms;
    if(r&&r.m==="huray")huray[nomCu(i)]={a:r.a,sr:r.sr};
  }
  /* les règles que le fichier doit rendre : la classe de chaque net — par
     son <LogicalNet>, ou nommé dans sa classe s'il n'a pas de broche —, les
     règles de toutes les classes, les contraintes propres aux nets, les
     paires, les groupes et la matrice — les couches par leur nom, les cotes
     en mm. `avec_broche` : les nets qui ont un <LogicalNet>, donc un
     netClass de la norme. */
  const C=S.contraintes||{classes:{},nets:{},matrice:{},groupes:[],schema:{nets:{}}};
  const avecBroche=new Set();
  for(const fp of S.fps)for(const q of padsWorld(fp))if(q.net)avecBroche.add(q.net);
  const regleNoms=r=>{const o=Object.assign({},r);if(o.couches)o.couches=o.couches.map(nomCu);return o;};
  const regles={classes:{},regles_classes:{},contraintes:{},paires:[],groupes:[],matrice:Object.assign({},C.matrice||{})};
  for(const nm of nets)regles.classes[nm]=className(nm);
  regles.avec_broche=[...avecBroche].sort();
  for(const c of S.classes){
    const r=regleNoms((C.classes||{})[c.name]||{});
    const o=Object.assign({w:c.w,clr:c.clr,via:c.via,drill:viaDrill(c)},r);
    if(c.wL){o.wL={};for(const l of Object.keys(c.wL))if(+l<n&&c.wL[l]>0)o.wL[nomCu(+l)]=c.wL[l];}
    if(o.z&&o.zTol==null)o.zTol=10;
    regles.regles_classes[c.name]=o;
  }
  for(const nm of nets){
    const r=Object.assign({},((C.schema||{}).nets||{})[nm]||{},(C.nets||{})[nm]||{});
    if(!Object.keys(r).length)continue;
    const o=regleNoms(r);
    if(o.z&&o.zTol==null)o.zTol=10;
    regles.contraintes[nm]=o;
  }
  for(const p of S.dpPairs){
    if(!nets.has(p.p)&&!nets.has(p.n))continue;
    const rule=dpRuleFor(p), prof=rule.useImp?dpProfile(rule.imp):null;
    regles.paires.push({nom:p.name,p:p.p,n:p.n,zdiff:prof?prof.z:null});
  }
  for(const g of cmTousGroupes())
    if(g.nets.some(x=>nets.has(x)))regles.groupes.push({nom:g.nom,mode:g.mode,tol:g.tol,ref:g.ref||"",nets:g.nets.slice()});
  /* les points témoins du remplissage : le centre de tout via et de toute
     pastille d'un autre net est hors du cuivre de la zone, celui d'un via du
     net est dedans */
  const zones=[];
  for(const z of S.zones){
    const dedans=[], dehors=[], dans=p=>inPoly(p.x,p.y,z.pts)&&inPoly(p.x,p.y,boardPoly());
    for(const v of S.vias)
      if(z.l>=v.a&&z.l<=v.b&&dans(v))((v.net||"")===(z.net||"")?dedans:dehors).push([X(v.x),Y(v.y)]);
    for(const fp of S.fps)for(const q of padsWorld(fp))
      if(padLayers(fp,q).includes(z.l)&&dans(q)&&(q.net||"")!==(z.net||""))dehors.push([X(q.x),Y(q.y)]);
    zones.push({couche:nomCu(z.l),net:z.net,dedans,dehors});
  }
  /* les fentes, parties en <SlotCavity>, se relisent comme des trous */
  const trous={VIA:S.vias.length,PLATED:0,NONPLATED:trousMonde().filter(h=>h.d>0).length};
  for(const fp of S.fps)for(const q of padsOf(fp))if(q.drill>0)trous.PLATED++;
  const textes=S.fps.filter(fp=>fp.silk!==false&&(!fp.side||n>1)).length+
    (S.drawings||[]).filter(d=>d.shape==="text"&&(d.layer!=="silkB"||n>1)).length;
  return {cuivres:S.cuL.map(L=>L.name),nets:[...nets].sort(),composants:comps,pistes,arcs,
    vias:S.vias.length,trous,
    /* les sommets de l'éditeur, et les arcs que ctrSegments y reconnaît :
       un arc passe par les sommets, il ne s'écarte des cordes que de leur
       flèche */
    contour:{aire:r4(Math.abs(signedArea(boardPoly()))-boardCutouts().reduce((a,D)=>a+Math.abs(signedArea(D)),0)),
             decoupes:boardCutouts().length,
             bords:[boardPoly()].concat(boardCutouts()).map(P=>P.map(p=>[X(p.x),Y(p.y)])),
             arcs:[boardPoly()].concat(boardCutouts()).reduce((a,P)=>
               a+ctrSegments(P.map(p=>({x:X(p.x),y:Y(p.y)}))).filter(s=>s.t==="a").length,0)},
    empilage,epaisseur:stackTotal(),rugosite:rug,rugosite_huray:huray,regles,zones,textes,
    masque:[maskOpenings(0).length,n>1?maskOpenings(1).length:0],
    pate:[pasteOpenings(0).length,n>1?pasteOpenings(1).length:0],
    contre_percage:cpViasPerces().filter(c=>!c.faute).map(c=>({x:X(c.v.x),y:Y(c.v.y),cote:c.cote,
      garde:nomCu(c.garde),res:c.res,diam:c.diam,prof:c.prof}))};
}
/* la seconde carte, chargée de ce qui manque aux exemples */
/* la première carte aux coins arrondis, percée d'une découpe ronde : des
   cordes de 5° et de 10°, que l'export rend en arcs */
/* la carte chargée, plus une pastille à fente et un trou NPTH oblong : ce
   que le XSD doit accepter en <SlotCavity> (calque ROUT) */
function ipcCarteFentes(){
  ipcCarteChargee();
  const fp=mkFp("J9","USB-C","FENTE",1);fp.x=30;fp.y=12;S.fps.push(fp);
  fpApplyDef(fp,{name:"FENTE",pins:1,style:"row",pads:[{n:1,x:0,y:0,w:2.4,h:1.2,shape:"oval",drill:0.6,slot:1.8}]});
  S.holes.push(normHole({x:12,y:12,d:1,w:3,rot:90},0));
  S.holes.push(normHole({x:18,y:8,d:1,w:3,rot:30},0));   // fente oblique : piège à erreur de signe d'angle
  touch();
}
function ipcCarteArrondie(){
  exCharger(0);
  const b=S.board, r=4, P=[];
  for(const [cx,cy,a0] of [[b.x+b.w-r,b.y+b.h-r,0],[b.x+r,b.y+b.h-r,90],[b.x+r,b.y+r,180],[b.x+b.w-r,b.y+r,270]])
    for(let k=0;k<=18;k++){const a=(a0+5*k)*Math.PI/180;P.push({x:r4(cx+r*Math.cos(a)),y:r4(cy+r*Math.sin(a))});}
  b.pts=P;
  b.cutouts=[Array.from({length:36},(_,k)=>({x:r4(35+1.5*Math.cos(k*Math.PI/18)),y:r4(27+1.5*Math.sin(k*Math.PI/18))}))];
  boardChanged();
}
function ipcCarteChargee(){
  exCharger(1);
  const r=cpAjouter({cote:"dessous",garde:1,res:0.15});
  cmPoser("nets","GND","cp",r.id);
  setCuRug(0,{m:"hammerstad",rms:2});
  setCuRug(3,{m:"huray",a:0.5,sr:1.5});
  setCuRug(1,{m:"hammerstad",rms:0,decl:true});     // plan déclaré lisse : « rug »: 0 à la relecture
  const R=mkFp("R99","4k7","0603",2);
  Object.assign(R,{x:62,y:27,rot:30,side:1,nets:{1:"SPI_CS",2:"GND"},csvMpn:"RC0603FR-074K7L",manufacturer:"Yageo"});
  const U=mkFp("U98","PROTO","",3);
  Object.assign(U,{x:10,y:36,rot:45,side:1,nets:{1:"SWDIO",2:"GND",3:"SWCLK"},
    pads:[{n:1,x:-1.5,y:0,w:1,h:0.8,shape:"chamfer",chamfer:0.25,drill:0,rot:0},
          {n:2,x:0,y:0.2,w:1,h:1,shape:"poly",pts:[{x:-0.4,y:-0.5},{x:0.5,y:-0.3},{x:0.3,y:0.5},{x:-0.5,y:0.4}],drill:0,rot:0},
          {n:3,x:1.6,y:0,w:1.2,h:0.7,shape:"oval",drill:0,rot:90}]});
  S.fps.push(R,U);
  S.tracks.push({l:3,net:"SWDIO",w:0.25,x1:12,y1:40,x2:18,y2:40,ca:-1.4});
  /* un net sans broche, rangé dans une classe : pas de <LogicalNet>, la
     classe le nomme */
  S.tracks.push({l:3,net:"FIL_SANS_BROCHE",w:0.25,x1:12,y1:43,x2:18,y2:43});
  setNetClass("FIL_SANS_BROCHE","Rapide");
  S.board.cutouts=[[{x:61,y:35},{x:64,y:35},{x:64,y:39},{x:61,y:39}]];
  S.holes.push(mkHole(3,3,2.5),mkHole(63,3,2.5));
  S.cuts.push({id:S.nextId++,l:1,pts:[{x:60,y:5},{x:64,y:5},{x:64,y:9},{x:60,y:9}]});
  S.drawings.push({id:S.nextId++,shape:"text",type:"text",layer:"silkT",text:"WEB_CAO",x1:50,y1:5,x2:50,y2:5,
                   size:1.5,height:1.5,rot:0,width:0.15});
  S.variantes={liste:[{id:"v1",nom:"Lite"}],active:"v1"};
  S.fps.find(f=>f.ref==="C5").nonMonte=["v1"];
  /* les règles du gestionnaire de contraintes : une impédance cible de
     classe, une longueur max de classe, des contraintes propres à un net
     (longueur, vias, couches permises), un groupe d'appariement, une case
     de la matrice d'isolation — la paire USB vient de l'exemple */
  cmPoser("classes","Impédance 50Ω","z","50");
  cmPoser("classes","Horloge","lMax","40");
  cmPoser("nets","SPI_CS","lMax","60");
  cmPoser("nets","SPI_CS","viasMax","2");
  cmPoser("nets","SPI_CS","couches","1, 4");
  cmNouveauGroupe("SPI",["SPI_MOSI","SPI_MISO"],"mm",0.5);
  cmPoserMatrice("Alimentation","Rapide","0,5");
  /* hauteurs du dossier méca : deux empreintes de même géométrie, deux
     hauteurs — deux <Package> */
  const parPkg={};
  for(const fp of S.fps)(parPkg[fp.pkg]=parPkg[fp.pkg]||[]).push(fp);
  const deux=Object.values(parPkg).find(l=>l.length>=2);
  mecaRegler(deux[0].id,"h",0.5);mecaRegler(deux[1].id,"h",0.8);
  touch();
}
T("IPC-2581 : les cartes d'exemple écrites pour le banc Rust, contenu compté",()=>{
  const avant=serialize();
  const dir=path.join(__dirname,"..","dist","essai-ipc2581");
  fs.mkdirSync(dir,{recursive:true});
  try{
    for(const [nom,prep] of [["exemple-0",()=>exCharger(0)],["exemple-1",()=>exCharger(1)],
                             ["exemple-1-charge",ipcCarteChargee],["exemple-0-arrondi",ipcCarteArrondie],
                             ["exemple-1-fentes",ipcCarteFentes]]){
      prep();
      const d=ipc2581Document({date:IPC_DATE}), s=d.stats;
      const plats=S.tracks.filter(t=>!arcOf(t)).length;
      if(s.composants!==S.fps.length||s.vias!==S.vias.length||s.pistes!==plats||s.arcs!==S.tracks.length-plats)
        throw new Error(nom+" : "+JSON.stringify(s));
      if(s.approx)throw new Error(nom+" : "+s.approx+" zone(s) au remplissage approché");
      if(s.ilots<S.zones.length)throw new Error(nom+" : une zone sans cuivre");
      if(d.xml.indexOf('<IPC-2581 revision="C" xmlns="http://webstds.ipc.org/2581">')<0)throw new Error("en-tête");
      /* le même document, au même instant, donne le même fichier — et
         l'export ne touche pas à la carte */
      const doc=serialize();
      if(ipc2581Document({date:IPC_DATE}).xml!==d.xml)throw new Error(nom+" : deux exports différents");
      if(serialize()!==doc)throw new Error(nom+" : l'export a modifié la carte");
      fs.writeFileSync(path.join(dir,nom+".xml"),d.xml);
      fs.writeFileSync(path.join(dir,nom+".attendu.json"),JSON.stringify(ipcAttendu(),null,1));
      /* le dossier méca de l'éditeur, que la visionneuse doit retrouver
         (visionneuse-ipc2581/test/harness-sim.js) */
      fs.writeFileSync(path.join(dir,nom+".meca.json"),JSON.stringify(mecaDossier()));
    }
    /* ce que la carte chargée doit avoir écrit */
    const x=fs.readFileSync(path.join(dir,"exemple-1-charge.xml"),"utf8");
    for(const m of ['<Backdrill type="START_LAYER">','<Property layerOrGroupRef="Bottom"/>',
                    '<Backdrill type="MUST_NOT_CUT_LAYER">','<Property layerOrGroupRef="Inner 1"/>',
                    '<Property value="0.15" unit="MM"/>','<SpecRef id="BD_B_In1_150UM"/>',
                    '<Conductor type="SURFACE_ROUGHNESS_UPFACING"','<Property value="2" unit="MICRON"/>',
                    'name="HURAY_NODULE_RADIUS" value="0.5" unit="MICRON"','<Xform rotation="330" mirror="true"/>',
                    '<RefDes name="C5" packageRef="0402" populate="false"','name="NOT_MOUNTED_IN" type="STRING" value="Lite"',
                    '<Arc ','clockwise="false"','<Cutout>','platingStatus="NONPLATED"','<SurfaceFinish type="ENIG-N"',
                    '<Span fromLayer="Top" toLayer="Bottom"/>','<Text textString="WEB_CAO"'])
      if(x.indexOf(m)<0)throw new Error("absent de l'export : "+m);
    /* dossier méca : la hauteur de chaque boîtier, un <Package> par hauteur */
    for(const h of ["0.5","0.8"])
      if(!new RegExp('<Package [^>]*height="'+h+'"').test(x))throw new Error("<Package height=\""+h+"\"> absent");
    if((x.match(/<SpecRef id="BD_B_In1_150UM"\/>/g)||[]).length!==17)
      throw new Error("16 trous de via et leur calque de contre-perçage pointent la spec");
    /* les coins arrondis et la découpe ronde : quatre quarts de cercle et
       deux demi-cercles, au profil comme au calque du contour ; plus, depuis
       le 22/10/2026, les deux dégagements ronds de la zone du dessous (deux
       demi-cercles chacun) */
    const y=fs.readFileSync(path.join(dir,"exemple-0-arrondi.xml"),"utf8");
    const prof=y.slice(y.indexOf("<Profile>"),y.indexOf("</Profile>"));
    if((prof.match(/<PolyStepCurve /g)||[]).length!==6||(y.match(/<PolyStepCurve /g)||[]).length!==16)
      throw new Error("arcs du contour : "+(prof.match(/<PolyStepCurve /g)||[]).length);
  }finally{loadDoc(JSON.parse(avant),true);}
});
/* Une zone ronde n'est qu'une suite de cordes égales dans le modèle : elle part
   en arcs au Gerber cuivre (G02/G03 dans la région G36) et à l'IPC-2581
   (<PolyStepCurve>), comme le contour de carte ; une découpe de cuivre de même. */
T("zones et découpes rondes : arcs au Gerber cuivre et à l'IPC-2581, la zone rectangulaire reste en droites",()=>{
  const avant=serialize();
  try{
    S.fps=[];S.tracks=[];S.vias=[];S.holes=[];setBoardRect();
    const P=boardPoly(), xs=P.map(p=>p.x), ys=P.map(p=>p.y);
    const B={x1:Math.min(...xs),y1:Math.min(...ys),x2:Math.max(...xs),y2:Math.max(...ys)}, cx=r3((B.x1+B.x2)/2), cy=r3((B.y1+B.y2)/2), R=Math.min(B.x2-B.x1,B.y2-B.y1)/2-2;
    S.zones=[{id:S.nextId++,l:0,net:"GND",pts:boardDisquePts(cx,cy,R)}];
    S.cuts=[{id:S.nextId++,l:0,pts:boardDisquePts(cx,cy,R/3)}];
    touch();
    const o=gOrigin(), C=[(cx-o.x)*1e6,(o.y-cy)*1e6];
    /* relu dans le fichier : centre = point courant + (I, J), le rayon aux deux bouts, la région refermée */
    const regions=()=>gerberCopper(0).split("G36*").slice(1).map(r=>r.slice(0,r.indexOf("G37*")).split("\n"));
    const arcs=(L,r)=>{
      let cur=null, dep=null, n=0;
      for(const l of L){
        let m=l.match(/^X(-?\d+)Y(-?\d+)D0([12])/);
        if(m){cur=[+m[1],+m[2]];if(m[3]==="2")dep=cur;continue;}
        m=l.match(/^G0([23])X(-?\d+)Y(-?\d+)I(-?\d+)J(-?\d+)D01/);if(!m)continue;
        const c=[cur[0]+ +m[4],cur[1]+ +m[5]];
        if(Math.hypot(c[0]-C[0],c[1]-C[1])>2000||Math.abs(Math.hypot(+m[2]-c[0],+m[3]-c[1])-r*1e6)>5000)
          throw new Error("arc faux : centre "+c+" attendu "+C+" ; "+l);
        cur=[+m[2],+m[3]];n++;
      }
      if(cur+""!==dep+"")throw new Error("région non refermée : "+dep+" → "+cur);
      return n;
    };
    const G=regions();
    if(arcs(G[0],R)!==2||!G[0].includes("G75*"))throw new Error("zone ronde : deux demi-cercles attendus dans sa région");
    const dec=G.find((L,i)=>i>0&&L.some(l=>/^G0[23]/.test(l)));
    if(!dec||arcs(dec,R/3)!==2)throw new Error("découpe ronde : deux demi-cercles attendus");
    const x=ipc2581Document({}).xml;
    // carte rectangulaire, rien d'autre sur la carte : les arcs ne viennent que de la zone et de sa découpe
    const n=(x.match(/<PolyStepCurve /g)||[]).length;
    if(n<4)throw new Error("IPC-2581 : la zone et sa découpe en arcs, "+n+" <PolyStepCurve>");
    /* une zone rectangulaire, sans découpe : rien que des droites */
    S.zones[0].pts=[{x:B.x1+2,y:B.y1+2},{x:B.x2-2,y:B.y1+2},{x:B.x2-2,y:B.y2-2},{x:B.x1+2,y:B.y2-2}];S.cuts=[];touch();
    if(regions().some(L=>L.some(l=>/^G0[23]/.test(l))))throw new Error("zone rectangulaire : aucun arc attendu");
    const xr=ipc2581Document({}).xml;
    if(/<PolyStepCurve /.test(xr))throw new Error("IPC-2581 : zone rectangulaire sans arc");
  }finally{loadDoc(JSON.parse(avant),true);}
});
/* Un contour fait seulement d'arcs, concaves : le sens d'un arc ne suit pas
   celui du contour. Le départ est le bout du premier arc partagé avec le
   dernier élément ; partir de l'autre faisait arriver hors du cercle suivant. */
T("arcs seuls, concaves : chaque arc part d'un point de son cercle, au Gerber et à l'IPC-2581",()=>{
  const avant=serialize();
  try{
    S.fps=[];S.tracks=[];S.vias=[];S.holes=[];S.cuts=[];setBoardRect();
    const P=boardPoly(), cx=r3(P.reduce((t,p)=>t+p.x,0)/P.length), cy=r3(P.reduce((t,p)=>t+p.y,0)/P.length);
    /* un carré de 20 mm, chaque côté creusé en arc de rayon 25, trente cordes (assez fines pour le cuivre) */
    const C=[[-10,-10],[10,-10],[10,10],[-10,10]].map(([x,y])=>({x:cx+x,y:cy+y})), pts=[];
    C.forEach((a,i)=>{
      const b=C[(i+1)%4], m={x:(a.x+b.x)/2,y:(a.y+b.y)/2}, h=Math.sqrt(625-100);
      const o={x:m.x+(m.x-cx)/10*h,y:m.y+(m.y-cy)/10*h};    // centre dehors : le côté se creuse
      const a0=Math.atan2(a.y-o.y,a.x-o.x), a1=Math.atan2(b.y-o.y,b.x-o.x);
      let d=a1-a0;if(d>Math.PI)d-=2*Math.PI;if(d<-Math.PI)d+=2*Math.PI;
      for(let k=0;k<30;k++)pts.push({x:r4(o.x+25*Math.cos(a0+d*k/30)),y:r4(o.y+25*Math.sin(a0+d*k/30))});
    });
    S.zones=[{id:S.nextId++,l:0,net:"GND",pts}];touch();
    const g=gerberCopper(0), R=g.slice(g.indexOf("G36*"),g.indexOf("G37*")).split("\n");
    let cur=null, n=0;
    for(const l of R){
      let m=l.match(/^X(-?\d+)Y(-?\d+)D0[12]/);
      if(m){cur=[+m[1],+m[2]];continue;}
      m=l.match(/^G0[23]X(-?\d+)Y(-?\d+)I(-?\d+)J(-?\d+)D01/);if(!m)continue;
      const c=[cur[0]+ +m[3],cur[1]+ +m[4]];
      if(Math.abs(Math.hypot(+m[1]-c[0],+m[2]-c[1])-25e6)>5000||Math.abs(Math.hypot(+m[3],+m[4])-25e6)>5000)
        throw new Error("Gerber : arc hors de son cercle depuis "+cur+" ; "+l);
      cur=[+m[1],+m[2]];n++;
    }
    if(n!==4)throw new Error("Gerber : quatre arcs attendus, "+n);
    const verifIpc=(x,quoi)=>{
      let cur=null, n=0;
      for(const m of x.matchAll(/<Poly(Begin|StepSegment|StepCurve) x="([-\d.]+)" y="([-\d.]+)"(?: centerX="([-\d.]+)" centerY="([-\d.]+)")?/g)){
        const p=[+m[2],+m[3]];
        if(m[1]==="StepCurve"){
          const c=[+m[4],+m[5]];
          if(Math.abs(Math.hypot(cur[0]-c[0],cur[1]-c[1])-Math.hypot(p[0]-c[0],p[1]-c[1]))>0.005)
            throw new Error(quoi+" : arc hors de son cercle depuis "+cur+" vers "+p);
          n++;
        }
        cur=p;
      }
      if(n!==4)throw new Error(quoi+" : quatre arcs attendus, "+n);
    };
    verifIpc(ipc2581Document({}).xml,"IPC-2581, zone");
    /* le contour de carte passe par le même chemin */
    S.zones=[];S.board.pts=pts;touch();
    const x=ipc2581Document({}).xml;
    verifIpc(x.slice(x.indexOf("<Profile>"),x.indexOf("</Profile>")),"IPC-2581, contour");
  }finally{loadDoc(JSON.parse(avant),true);}
});
T("IPC-2581 : classes, paires et contraintes écrites avec les éléments du XSD (netPair, SpecRef, Impedance)",()=>{
  const avant=serialize();
  try{
    ipcCarteChargee();
    const d=ipc2581Document({date:IPC_DATE}), x=d.xml, s=d.stats;
    if(s.classes!==S.classes.length||s.paires!==1||s.contraintes!==2||s.groupes!==1)
      throw new Error("stats : "+JSON.stringify(s));
    for(const m of [
      /* le net : la nature de la norme, la partenaire, la classe et la paire hors norme, ses règles */
      '<LogicalNet name="USB_DP" netClass="SIGNAL" netPair="USB_DM">',
      '<NonstandardAttribute name="NET_CLASS" type="STRING" value="Rapide"/>',
      '<NonstandardAttribute name="DIFF_PAIR" type="STRING" value="USB"/>',
      '<NonstandardAttribute name="DIFF_PAIR_POLARITY" type="STRING" value="P"/>',
      '<NonstandardAttribute name="DIFF_PAIR_POLARITY" type="STRING" value="N"/>',
      '<SpecRef id="CLASSE_Rapide"/>','<SpecRef id="PAIRE_USB"/>','<SpecRef id="CONTRAINTE_SPI_CS"/>',
      '<SpecRef id="APPARIEMENT_SPI"/>','<LogicalNet name="SPI_SCK" netClass="CLK">',
      /* le cuivre d'un net apparié nomme sa partenaire */
      '<Set net="USB_DP" netPair="USB_DM">',
      /* la classe : règles physiques, longueur max, impédance cible par couche de signal */
      '<Spec name="CLASSE_Impédance 50Ω">','<Property name="NET_CLASS" text="Impédance 50Ω"/>',
      '<Property name="TRACE_WIDTH" value="0.38" unit="MM"/>','<Property name="CLEARANCE" value="0.25" unit="MM"/>',
      '<Property name="VIA_DIAMETER" value="0.8" unit="MM"/>','<Property name="VIA_DRILL" value="0.4" unit="MM"/>',
      '<Impedance value="50" tolPlus="10" tolMinus="10" tolPercent="true" comment="Impedance cible de la classe Impédance 50Ω - couche Top">',
      '<SingleEnded structure="MICROSTRIP_MASK_COVERED">','<LineWidth value="0.38" unit="MM"/>','<RefPlane layerOrGroupRef="Inner 1"/>',
      '<Property name="MAX_LENGTH" value="40" unit="MM"/>',
      /* le net contraint */
      '<Spec name="CONTRAINTE_SPI_CS">','<Property name="NET" text="SPI_CS"/>','<Property name="MAX_LENGTH" value="60" unit="MM"/>',
      '<Property name="MAX_VIAS" value="2"/>','<Property name="ALLOWED_LAYER" layerOrGroupRef="Top"/>',
      '<Property name="ALLOWED_LAYER" layerOrGroupRef="Bottom"/>','<Property name="BACKDRILL_RULE" text="',
      /* la paire : ses bornes et son impédance différentielle couplée */
      '<Spec name="PAIRE_USB">','<Property name="NET_P" text="USB_DP"/>','<Property name="NET_N" text="USB_DM"/>',
      '<Property name="TRACE_WIDTH" value="0.25" unit="MM" tolPlus="0.1" tolMinus="0.05"/>',
      '<Property name="GAP" value="0.15" unit="MM" tolPlus="0.25" tolMinus="0.02"/>',
      '<Property name="MAX_UNCOUPLED_LENGTH" value="12.7" unit="MM"/>',
      '<Impedance value="90" tolPlus="10" tolMinus="10" tolPercent="true" comment="Impedance differentielle cible, profil D90 - couche Bottom">',
      '<EdgeCoupled structure="MICROSTRIP_MASK_COVERED">','<Spacing value="0.15" unit="MM"/>','<RefPlane layerOrGroupRef="Inner 2"/>',
      /* le groupe et la matrice */
      '<Spec name="APPARIEMENT_SPI">','<Property name="MATCH_MODE" text="LENGTH"/>','<Property name="MATCH_TOLERANCE" value="0.5" unit="MM"/>',
      '<Property name="MEMBER" text="SPI_MOSI"/>','<Property name="MEMBER" text="SPI_MISO"/>',
      '<Spec name="ISOLATION_CLASSES">','<Property name="CLEARANCE" text="Alimentation|Rapide" value="0.5" unit="MM"/>',
      /* Huray sous le type normalisé de la rugosité, en propriétés nommées */
      '<Conductor type="SURFACE_ROUGHNESS_UPFACING" comment="Modele de Huray',
      '<Property name="HURAY_NODULE_RADIUS" value="0.5" unit="MICRON"/>','<Property name="HURAY_SURFACE_RATIO" value="1.5"/>'])
      if(x.indexOf(m)<0)throw new Error("absent de l'export : "+m);
    if(x.indexOf('type="OTHER"')>=0)throw new Error("un type OTHER subsiste");
    /* un net sans paire n'écrit pas de netPair ; une classe sans Z n'écrit pas d'Impedance */
    if(/<LogicalNet name="GND"[^>]*netPair/.test(x))throw new Error("GND n'a pas de partenaire");
    const cl=x.slice(x.indexOf('<Spec name="CLASSE_Rapide">'),x.indexOf("</Spec>",x.indexOf('<Spec name="CLASSE_Rapide">')));
    if(cl.indexOf("<Impedance")>=0)throw new Error("Rapide n'a pas d'impédance cible");
    /* un net sans broche : pas de <LogicalNet>, sa classe le nomme, et elle seule */
    if(x.indexOf('<LogicalNet name="FIL_SANS_BROCHE"')>=0)throw new Error("<LogicalNet> sans <PinRef>");
    if(cl.indexOf('<Property name="MEMBER" text="FIL_SANS_BROCHE"/>')<0)
      throw new Error("la classe ne nomme pas son net sans broche");
    if((x.match(/<Property name="MEMBER" text="FIL_SANS_BROCHE"\/>/g)||[]).length!==1)
      throw new Error("le net sans broche nommé ailleurs que dans sa classe");
    if(/<Property name="MEMBER" text="SPI_CS"\/>/.test(x))throw new Error("un net à broche nommé dans sa classe");
  }finally{loadDoc(JSON.parse(avant),true);}
});
T("IPC-2581 : dans fabrication.zip, annoncé par le LISEZ-MOI et le master drawing",()=>{
  const avant=serialize();
  try{
    exCharger(0);
    const files=buildFabFiles().files;
    const f=files.find(g=>g.kind==="ipc2581");
    if(!f||f.name!=="carte.xml"||!/^<\?xml version="1\.0" encoding="UTF-8"\?>/.test(f.text))
      throw new Error("carte.xml absent : "+files.map(g=>g.name).join(" "));
    const md=files.find(g=>/MASTER-DRAWING\.pdf$/.test(g.name));
    if(files.indexOf(f)>files.indexOf(md)||Buffer.from(md.data).toString("latin1").indexOf("carte.xml")<0)
      throw new Error("le master drawing doit annoncer carte.xml");
    const lis=files.find(g=>g.name==="LISEZ-MOI.txt").text;
    if(!/carte\.xml : IPC-2581 revision C/.test(lis))throw new Error("LISEZ-MOI muet sur l'IPC-2581");
    /* le bouton du menu Fichier */
    const e=exportIpc2581();
    if(!e||e.name!=="carte.xml"||e.text.length<1000)throw new Error("bouton IPC-2581");
  }finally{loadDoc(JSON.parse(avant),true);}
});

if(require.main===module)require("./commun.js").fin();
