/* =============================================================================
   editeur-pcb/test/essais-sim-rf.js
   Banc d'essai de l'éditeur PCB — simulation RF entre deux ports, variantes de
   montage.
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-sim-rf.js
   (ou node editeur-pcb/test/harness.js sim-rf).
   ============================================================================= */
"use strict";
const {fs,path,fire,sc,T,TA,fpLibRaz,carteVide,carteVariantes}=require("./commun.js");

/* ==========================================================================
   Simulation RF : le réseau entre deux ports (simRfProblemePcb)
   Une puce, une self série, une capacité à la masse au bout d'un T, un
   connecteur : ce que la page envoie au serveur doit suivre le cuivre.
   ========================================================================== */
function carteRf(){
  carteVide();
  setCuCount(2,true);
  setLayerRole(1,"gnd","GND");
  const pose=(ref,val,x,y,nets)=>{
    const f=mkFp(ref,val,"0603",2);f.x=x;f.y=y;f.nets=nets;S.fps.push(f);return f;};
  const u1=pose("U1","RADIO",10,20,{1:"GND",2:"RF_OUT"});
  const l1=pose("L1","3.3nH",20,20,{1:"RF_OUT",2:"RF_MID"});
  const c1=pose("C1","1.5pF",28,26,{1:"RF_MID",2:"GND"});
  const j1=pose("J1","UFL",38,20,{1:"RF_MID",2:"GND"});
  touch();
  const P=(f,n)=>padsWorld(f).find(q=>String(q.n)===String(n));
  const piste=(a,b,net)=>S.tracks.push({l:0,net:net,w:0.3,x1:a.x,y1:a.y,x2:b.x,y2:b.y});
  const t0={x:28,y:20};
  piste(P(u1,2),P(l1,1),"RF_OUT");
  piste(P(l1,2),t0,"RF_MID");
  piste(t0,P(j1,1),"RF_MID");
  piste(t0,P(c1,1),"RF_MID");
  const g=P(c1,2);
  S.vias.push({x:g.x,y:g.y,d:0.6,drill:0.3,a:0,b:1,net:"GND"});
  S.rf={};
  touch();
  SIM_RF_ATTENTE.port=0; simRfClic(P(u1,2).x,P(u1,2).y);
  SIM_RF_ATTENTE.port=1; simRfClic(P(j1,1).x,P(j1,1).y);
  simRfZ(0,14,8);
  return {u1,l1,c1,j1,P};
}
const RF_ANALYSE={f_debut:2e9,f_fin:3e9,points:11,f_centre:2.44e9};
TA("simulation : la réponse d'une sélection quittée pendant le calcul est jetée",async()=>{
  const avantFetch=global.fetch, avantPb=SIM_PCB.problemeCrosstalk;
  const avant={ouvert:SIM.ouvert, analyse:SIM.analyse, suivre:SIM.suivre};
  let lacher;
  const attente=new Promise(r=>{lacher=r;});
  const rep=o=>({ok:true,status:200,json:()=>Promise.resolve(o),
                 text:()=>Promise.resolve(JSON.stringify(o))});
  global.fetch=url=>String(url).indexOf(SIM_XT_ROUTE)>=0
    ? attente.then(()=>rep({etape0:{ancienne:true}}))
    : Promise.resolve(rep({dispo:true}));
  SIM_PCB.problemeCrosstalk=()=>({doc:{}});
  try{
    SIM.ouvert=true; SIM.analyse="crosstalk"; SIM.suivre=false;
    SIM_XT.occupe=false; SIM_XT.res=null; SIM_XT.err="";
    const calcul=simXtGo();
    await new Promise(r=>setTimeout(r,0));
    simRafraichir(true);          // la sélection change pendant que le serveur calcule
    lacher();
    await calcul;
    if(SIM_XT.res)throw new Error("la réponse de l'ancienne sélection s'est posée sur la nouvelle");
  }finally{
    global.fetch=avantFetch; SIM_PCB.problemeCrosstalk=avantPb;
    Object.assign(SIM,avant); SIM_XT.res=null; SIM_XT.err=""; SIM_XT.occupe=false;
  }
});
TA("simulation RF : le réseau suit le cuivre, de la puce au connecteur",async ()=>{
  carteRf();
  const r=await simRfProbleme({analyse:RF_ANALYSE});
  if(r.erreur)throw new Error("refus : "+r.erreur);
  const d=r.doc;
  if(d.ports[0].noeud!=="P:U1.2"||d.ports[1].noeud!=="P:J1.1")
    throw new Error("ports : "+JSON.stringify(d.ports));
  if(d.ports[0].z[0]!==14||d.ports[0].z[1]!==8)throw new Error("Z du port 1 perdue");
  const refs=d.composants.map(c=>c.ref).sort().join(",");
  if(refs!=="C1,L1")throw new Error("composants : "+refs+" (les ports n'en sont pas)");
  const L1=d.composants.find(c=>c.ref==="L1"), C1=d.composants.find(c=>c.ref==="C1");
  if(L1.modele.genre!=="L"||Math.abs(L1.modele.valeur-3.3e-9)>1e-15)
    throw new Error("L1 : "+JSON.stringify(L1.modele));
  if(C1.modele.genre!=="C"||Math.abs(C1.modele.valeur-1.5e-12)>1e-18)
    throw new Error("C1 : "+JSON.stringify(C1.modele));
  if(C1.noeuds[0]!=="P:C1.1"||C1.noeuds[1]!=="G:C1.2")
    throw new Error("C1 doit aller de sa pastille à sa masse : "+C1.noeuds);
  if(d.masses.length!==1||d.masses[0].vias.length!==1||d.masses[0].vias[0].couche_plan!==2)
    throw new Error("le via de masse de C1 : "+JSON.stringify(d.masses));
  /* Un T : quatre branches, dont trois partagent le nœud de dérivation. */
  if(d.branches.length!==4)throw new Error(d.branches.length+" branches au lieu de 4");
  const compte={};
  for(const b of d.branches)for(const n of [b.a,b.b])compte[n]=(compte[n]||0)+1;
  const t=Object.keys(compte).filter(n=>/^N:RF_MID/.test(n));
  if(t.length!==1||compte[t[0]]!==3)throw new Error("dérivation : "+JSON.stringify(compte));
  /* Chaque branche part de son nœud `a` : son premier tronçon commence là. */
  const {P}={P:(f,n)=>padsWorld(S.fps.find(x=>x.ref===f)).find(q=>String(q.n)===n)};
  for(const b of d.branches){
    const m=/^P:(\w+)\.(\w+)$/.exec(b.a);
    if(!m)continue;
    const q=P(m[1],m[2]), s0=b.objets[0].start;
    if(Math.hypot(s0[0]-q.x,s0[1]-q.y)>0.05)
      throw new Error("la branche "+b.a+" → "+b.b+" ne part pas de "+b.a);
  }
});
TA("simulation RF : exclure, et un composant sans modèle est refusé avec la liste",async ()=>{
  carteRf();
  simRfExclure("C1",true);
  let r=await simRfProbleme({analyse:RF_ANALYSE});
  if(r.erreur||r.doc.composants.some(c=>c.ref==="C1"))throw new Error("C1 exclu reste");
  if(!r.composants.some(c=>c.ref==="C1"&&c.exclu))throw new Error("l'exclu doit rester listé");
  simRfExclure("C1",false);
  const u2=mkFp("U2","LNA","SOIC-8",8);u2.x=30;u2.y=40;u2.nets={1:"RF_MID"};
  S.fps.push(u2);
  const q2=padsWorld(u2).find(q=>String(q.n)==="1");
  S.tracks.push({l:0,net:"RF_MID",w:0.3,x1:28,y1:20,x2:q2.x,y2:q2.y});touch();
  r=await simRfProbleme({analyse:RF_ANALYSE});
  if(!r.erreur||!/U2/.test(r.erreur))throw new Error("U2 sans modèle doit être refusé : "+r.erreur);
  if(!r.composants.some(c=>c.ref==="U2"&&c.erreur))throw new Error("U2 doit être listé avec son manque");
  S.fps.pop();S.tracks.pop();touch();
  r=await simRfProbleme({analyse:RF_ANALYSE,surcharges:{L1:4.7e-9}});
  const L1=r.doc.composants.find(c=>c.ref==="L1");
  if(L1.modele.valeur!==4.7e-9)throw new Error("la valeur « et si » n'est pas prise");
});
TA("simulation RF : ports et modèles importés suivent le document, pas l'historique",async ()=>{
  carteRf();
  const texte="# GHZ S RI R 50\n1 0 0 1 0 1 0 0 0\n9 0 0 1 0 1 0 0 0\n";
  simRfImporter("C1","c1.s2p",texte);
  const r=await simRfProbleme({analyse:RF_ANALYSE});
  const C1=r.doc.composants.find(c=>c.ref==="C1");
  if(C1.modele.type!=="snp"||C1.modele.texte!==texte)throw new Error("modèle importé non envoyé");
  const inst=JSON.parse(serialize());
  if(inst.rf.modeles.C1.texte!==undefined||!inst.rf.modeles.C1.cle)
    throw new Error("l'instantané d'historique recopie le texte du modèle");
  const fichier=JSON.parse(JSON.stringify(docObj()));
  if(fichier.rf.modeles.C1.texte!==texte)throw new Error("le fichier doit porter le texte");
  simRfOublierModele("C1");
  loadDoc(inst,true);                          // un Ctrl+Z
  if(!S.rf.modeles.C1||S.rf.modeles.C1.texte!==texte)
    throw new Error("l'annulation doit rendre le modèle de l'instantané");
  if(S.rf.ports[0].re!==14||S.rf.ports[1].ref!=="J1")throw new Error("ports perdus");
  loadDoc({format:"pcbedit-1",cu:2},true);    // une autre carte
  if(Object.keys(S.rf.modeles).length||S.rf.ports[0])
    throw new Error("une autre carte hérite des modèles de la précédente");
  carteVide();S.rf={};
});

TA("simulation RF : une dérivation au milieu d'une piste est coupée, pas refusée",async ()=>{
  const {c1,P}=carteRf();
  /* La branche vers C1 part maintenant du MILIEU de la piste L1 → J1 : plus
     de nœud en bout de piste au point de dérivation. */
  S.tracks=S.tracks.filter(t=>!(t.net==="RF_MID"));
  const l2=P(S.fps.find(f=>f.ref==="L1"),2), j=P(S.fps.find(f=>f.ref==="J1"),1);
  S.tracks.push({l:0,net:"RF_MID",w:0.3,x1:l2.x,y1:l2.y,x2:j.x,y2:j.y});
  S.tracks.push({l:0,net:"RF_MID",w:0.3,x1:28,y1:20,x2:P(c1,1).x,y2:P(c1,1).y});
  touch();
  const r=await simRfProbleme({analyse:RF_ANALYSE});
  if(r.erreur)throw new Error("refus : "+r.erreur);
  const mid=r.doc.branches.filter(b=>b.net==="RF_MID");
  if(mid.length!==3)throw new Error(mid.length+" branches RF_MID au lieu de 3");
  if(S.tracks.length!==3)throw new Error("la carte ne doit pas être touchée");
});
TA("simulation RF : pastilles comptées, zone du net en nœud, broche annexe saisie",async ()=>{
  const {u1,P}=carteRf();
  let r=await simRfProbleme({analyse:RF_ANALYSE});
  const pc=r.doc.pastilles.find(p=>p.noeud==="P:L1.1");
  if(!pc||!(pc.largeur>0)||!pc.recouvrements.length)
    throw new Error("pastille de L1 : "+JSON.stringify(pc));
  if(!r.doc.pastilles.some(p=>p.noeud==="P:U1.2"))
    throw new Error("la pastille du port compte aussi");
  /* U1.1 passe sur RF_MID par une piste : c'est une broche annexe. */
  u1.nets[1]="RF_MID";
  S.tracks.push({l:0,net:"RF_MID",w:0.3,x1:P(u1,1).x,y1:P(u1,1).y,x2:P(u1,1).x,y2:P(u1,1).y+4});
  touch();
  r=await simRfProbleme({analyse:RF_ANALYSE});
  if(r.erreur)throw new Error("refus : "+r.erreur);
  const an=r.composants.find(c=>c.broche&&c.ref==="U1.1");
  if(!an||an.z)throw new Error("U1.1 doit être listée, ouverte : "+JSON.stringify(an));
  if(r.doc.composants.some(c=>c.ref==="U1.1"))throw new Error("ouverte : pas d'élément");
  simRfBroche("U1.1",{re:50,im:-10});
  r=await simRfProbleme({analyse:RF_ANALYSE});
  const el=r.doc.composants.find(c=>c.ref==="U1.1");
  if(!el||el.modele.type!=="z"||el.modele.im!==-10)throw new Error("Z de U1.1 : "+JSON.stringify(el));
  /* Une zone de cuivre RF_MID sous le point de dérivation : un nœud. */
  S.zones.push({id:S.nextId++,l:0,net:"RF_MID",pts:[{x:27,y:19},{x:29,y:19},{x:29,y:21},{x:27,y:21}]});
  touch();
  r=await simRfProbleme({analyse:RF_ANALYSE});
  if(r.erreur)throw new Error("refus avec zone : "+r.erreur);
  const z=r.doc.zones[0];
  if(!z||Math.abs(z.aire-4)>1e-9||z.pts.length!==8||
     !r.doc.branches.some(b=>z.acces.some(a=>a.noeud===b.a||a.noeud===b.b)))
    throw new Error("zone : "+JSON.stringify(z));
  if(!z.acces.length||z.acces.some(a=>!a.emprise||a.emprise.largeur!==0.3||a.emprise.forme!=="rond"))
    throw new Error("une piste entre dans la zone par sa largeur : "+JSON.stringify(z.acces));
  if(simRfValeurSI("4k7","R")!==4700||Math.abs(simRfValeurSI("1,5pF","C")-1.5e-12)>1e-24||
     Math.abs(simRfValeurSI("2n2","L")-2.2e-9)>1e-21||simRfValeurSI("100","C")!==-1)
    throw new Error("lecture des valeurs");
  // self illisible -> refusée (-1), pas un court-circuit ; 0 explicite conservé
  if(simRfValeurSI("10","L")!==-1||simRfValeurSI("abc","L")!==-1||
     simRfValeurSI("0 nH","L")!==0||simRfValeurSI("0","L")!==0||simRfValeurSI("10 nH","L")!==1e-8)
    throw new Error("self illisible");
  carteVide();S.rf={};
});

T("simulation RF : la valeur ne se colle ni à la tolérance, ni à la tension, ni au boîtier",()=>{
  const cas=[["1k 5%","R",1e3],["10p 50V","C",1e-11],["0402 10pF","C",1e-11],["22 5%","R",22],["22R 1%","R",22],
             ["0 5%","R",0],["4.7k 1%","R",4700],["100nF 16V X7R","C",1e-7],["10uF6V3","C",1e-5],["10nF-50V","C",1e-8],
             ["10 nH ±5%","L",1e-8],["1,5 pF +/-0,1pF","C",1.5e-12],["10uH 2.5A 30mΩ","L",1e-5],["10k 1/16W 0402","R",1e4],
             ["10 k","R",1e4],["10 kΩ","R",1e4],["4k7Ω","R",4700],["2R2","R",2.2],["100 pF / 25 V","C",1e-10],["1 meg","R",1e6],
             // ambigu ou sans unité : refusé, pas deviné
             ["0402 100","R",-1],["1 500 pF","C",-1],["10pF 12pF","C",-1],["3R3","L",-1],["600R@100MHz","L",-1],["0402","C",-1],["1e-9","C",-1]];
  for(const [t,g,att] of cas){
    const v=simRfValeurSI(t,g);
    if(Math.abs(v-att)>Math.abs(att)*1e-12)throw new Error("« "+t+" » ("+g+") : "+v+" au lieu de "+att);
  }
});
T("simulation RF : une broche purement réactive se saisit ; les modèles idéaux se disent",()=>{
  const avant={qsa:document.querySelectorAll, comp:SIM_RF.composants, occupe:SIM_RF.occupe};
  carteRf();
  try{
    SIM_RF.occupe=true;                               // simRfGo ne part pas
    SIM_RF.composants=[{ref:"U1.1",broche:true,valeur:""}];
    const champs={re:{value:"",dataset:{rfbr:"0"}},im:{value:"-25",dataset:{rfbr:"0"}}};
    document.querySelectorAll=sel=>{
      const m=/data-p="(re|im)"/.exec(sel);
      return m?[champs[m[1]]]:sel==="[data-rfbr]"?[champs.re,champs.im]:[];
    };
    simRfApres();
    for(const [re,im,att] of [["","-25",{re:0,im:-25}],["0","-25",{re:0,im:-25}],["50","",{re:50,im:0}],["","",undefined],["0","0",undefined]]){
      champs.re.value=re; champs.im.value=im; champs.im.onchange();
      const z=simRfEtat().broches["U1.1"];
      if(JSON.stringify(z)!==JSON.stringify(att))throw new Error("« "+re+" » + j « "+im+" » : "+JSON.stringify(z));
    }
    SIM_RF.composants=[{ref:"C1",source:"idéal",nom:"idéal",genre:"C",valeurSI:1e-12},{ref:"L1",source:"bibliothèque",nom:"l.sub",genre:"L"}];
    const note=/sans Q, ESR ni résonance propre : ([^.]*)\./.exec(simRfTableComposants());
    if(!note||note[1]!=="C1")throw new Error("note des modèles idéaux : "+(note&&note[1]));
  }finally{
    document.querySelectorAll=avant.qsa; SIM_RF.composants=avant.comp; SIM_RF.occupe=avant.occupe;
    carteVide();S.rf={};
  }
});

TA("simulation RF : un T sur un arc est coupé ; la masse passe par sa piste",async ()=>{
  const {c1,P}=carteRf();
  /* RF_MID devient UN arc de L1.2 à J1.1, et la branche de C1 part de son
     milieu. */
  S.tracks=S.tracks.filter(t=>t.net!=="RF_MID");
  const l2=P(S.fps.find(f=>f.ref==="L1"),2), j=P(S.fps.find(f=>f.ref==="J1"),1);
  const arc={l:0,net:"RF_MID",w:0.3,x1:l2.x,y1:l2.y,x2:j.x,y2:j.y,ca:0.6};
  S.tracks.push(arc);
  const m=trkAt(arc,0.5);
  S.tracks.push({l:0,net:"RF_MID",w:0.3,x1:m.x,y1:m.y,x2:P(c1,1).x,y2:P(c1,1).y});
  /* Le via de masse de C1 n'est plus sous la pastille : 2 mm de piste. */
  const g=P(c1,2);
  S.vias=[{x:g.x+2,y:g.y,d:0.6,drill:0.3,a:0,b:1,net:"GND"}];
  S.tracks.push({l:0,net:"GND",w:0.4,x1:g.x,y1:g.y,x2:g.x+1,y2:g.y});
  S.tracks.push({l:0,net:"GND",w:0.4,x1:g.x+1,y1:g.y,x2:g.x+2,y2:g.y});
  touch();
  const r=await simRfProbleme({analyse:RF_ANALYSE});
  if(r.erreur)throw new Error("refus : "+r.erreur);
  if(r.doc.branches.filter(b=>b.net==="RF_MID").length!==3)
    throw new Error("l'arc devait être coupé en deux");
  const v=r.doc.masses[0]&&r.doc.masses[0].vias[0];
  if(!v||!v.piste||Math.abs(v.piste.longueur-2)>1e-6||v.piste.largeur!==0.4)
    throw new Error("chemin de masse : "+JSON.stringify(r.doc.masses));
  carteVide();S.rf={};
});

TA("simulation RF : masque de remplissage encodé, coulée de masse décrite",async ()=>{
  /* Le masque : 4 x 2 pixels, plages alternées vide / cuivre. */
  const m=simRfMasque({x:1,y:2,res:10,W:4,H:2,lab:[1,1,0,0, 0,1,1,0]});
  if(JSON.stringify(m.plages)!=="[0,2,3,2,1]"||m.pas!==0.1||m.nx!==4||m.ny!==2)
    throw new Error("masque : "+JSON.stringify(m));
  /* C1 dans une coulée de masse sur Top, son via à 1,5 mm dans la coulée. */
  const {c1,P}=carteRf();
  const g=P(c1,2);
  S.vias=[{x:g.x+1.5,y:g.y,d:0.6,drill:0.3,a:0,b:1,net:"GND"}];
  S.zones.push({id:S.nextId++,l:0,net:"GND",pts:[{x:g.x-3,y:g.y-3},
    {x:g.x+3,y:g.y-3},{x:g.x+3,y:g.y+3},{x:g.x-3,y:g.y+3}]});
  touch();
  const r=await simRfProbleme({analyse:RF_ANALYSE});
  if(r.erreur)throw new Error("refus : "+r.erreur);
  const ms=r.doc.masses[0];
  if(!ms||!ms.coulee||ms.coulee.vias.length!==1||!/^C:GND:0:/.test(ms.coulee.id)||
     ms.coulee.pts.length!==8)
    throw new Error("coulée : "+JSON.stringify(ms&&Object.assign({},ms.coulee,{masque:"…"})));
  /* L'emprise de la pastille, tournée avec le boîtier ; un contour libre n'en a pas. */
  const q=padsWorld(c1).find(q=>String(q.n)==="2"), e=ms.coulee.emprise;
  if(!e||e.largeur!==q.w||e.longueur!==q.h||e.rot!==q.rot)
    throw new Error("emprise : "+JSON.stringify(e)+" pour "+JSON.stringify([q.w,q.h,q.rot]));
  const rot0=c1.rot; c1.rot=30;
  const t=SIM_PCB.rfPlateau().composants.find(c=>c.ref==="C1").pads.find(p=>p.pin==="2");
  c1.rot=rot0;
  const bord=(u,v)=>Math.abs(t.dist(t.x+u*Math.cos(t.rot)-v*Math.sin(t.rot), t.y+u*Math.sin(t.rot)+v*Math.cos(t.rot)));
  if(bord(t.w/2,0)>2e-3||bord(0,t.h/2)>2e-3)
    throw new Error("`rot` ne tourne pas comme la pastille : "+t.rot);
  carteVide();S.rf={};
});

TA("simulation RF : piste voisine d'un autre net, self géométrique, fente du plan",async ()=>{
  const {P,l1}=carteRf();
  /* Un plan GND sur la couche 1, fendu en travers de RF_OUT (x = 15) sur
     ±3 mm ; une piste DATA le long de RF_OUT, une autre loin. */
  S.zones.push({id:S.nextId++,l:1,net:"GND",pts:[{x:0,y:0},{x:50,y:0},{x:50,y:50},{x:0,y:50}]});
  S.cuts.push({l:1,pts:[{x:14.8,y:17},{x:15.2,y:17},{x:15.2,y:23},{x:14.8,y:23}]});
  S.tracks.push({l:0,net:"DATA",w:0.2,x1:12,y1:20.6,x2:18,y2:20.6});
  S.tracks.push({l:0,net:"DATA2",w:0.2,x1:12,y1:35,x2:18,y2:35});
  touch();
  const r=await simRfProbleme({analyse:RF_ANALYSE});
  if(r.erreur)throw new Error("refus : "+r.erreur);
  const d=r.doc;
  if(d.voisines.length!==1||d.voisines[0].net!=="DATA"||!d.voisines[0].objets.length)
    throw new Error("voisines : "+JSON.stringify(d.voisines.map(v=>v.net)));
  const L1=d.composants.find(c=>c.ref==="L1"), q1=P(l1,1);
  if(L1.genre!=="L"||!L1.geo||Math.abs(L1.geo.x0-q1.x)>1e-9||L1.geo.couche!==0||!(L1.geo.largeur>0))
    throw new Error("géométrie de L1 : "+JSON.stringify(L1.geo));
  const out=d.branches.find(b=>b.net==="RF_OUT");
  const f=out&&out.fentes&&out.fentes[0];
  if(!f||Math.abs(f.x-15)>0.1||Math.abs(f.y-20)>0.1||Math.abs(f.d1-3)>0.15||Math.abs(f.d2-3)>0.15||
     Math.abs(f.g-0.4)>0.11||f.borne||!(f.plan>0))
    throw new Error("fente : "+JSON.stringify(out&&out.fentes));
  if(d.branches.some(b=>b.net!=="RF_OUT"&&b.fentes))
    throw new Error("une seule branche franchit la fente");
  carteVide();S.rf={};
});

/* L'import de netlist pose l'empreinte de la LIB quand le boîtier en a une :
   avant, seule la géométrie générique déduite du nom arrivait, et la LIB ne
   s'appliquait qu'à la main (« Réaffecter »). */
T("import de netlist : l'empreinte de la LIB s'applique au boîtier",()=>{
  carteVide();fpLibRaz();
  FPLIB["SOT-23-5"]={name:"SOT-23-5",pkg:"SOT-23-5",pins:5,style:"sot",pitch:0.95,span:2.6,
    pads:[1,2,3,4,5].map((n,i)=>({n:n,x:i<3?-1.3:1.3,y:i<3?(i-1)*0.95:(i===3?0.95:-0.95),
      w:0.6,h:1.1,shape:"rect",drill:0,rot:0}))};
  FPLIB["Trou-metalise-1.2mm"]={name:"Trou-metalise-1.2mm",pkg:"Trou-metalise-1.2mm",pins:1,
    style:"row",pitch:2.54,span:2.54,pads:[{n:1,x:0,y:0,w:2.54,h:1.6,shape:"oval",drill:1.2,rot:0}]};
  const res=applyNetlist(`=== Composants ===
    U1      MCP6001           SOT23-5
    TP1     —                 lib/empreinte/Trou-metalise-1.2mm.json
    R1      10k               0603

=== Feuille 1 — Principale ===
NET "VOUT"
    U1.1
    TP1.1
    R1.1
`,false);
  const u=S.fps.find(f=>f.ref==="U1"), tp=S.fps.find(f=>f.ref==="TP1");
  if(res.lib!==2)throw new Error("deux empreintes LIB attendues : "+res.lib);
  if(!u.pads||u.pads.length!==5||Math.abs(u.pads[0].w-0.6)>1e-9)
    throw new Error("U1 devait recevoir les pastilles de la LIB : "+JSON.stringify(u.pads));
  if(u.pkg!=="SOT23-5")throw new Error("le nom du boîtier venu du schéma reste : "+u.pkg);
  if(!tp.pads||tp.pads[0].drill!==1.2)
    throw new Error("le point de test devait être percé (LIB) : "+JSON.stringify(tp.pads));
  if(u.nets[1]!=="VOUT"||tp.nets[1]!=="VOUT")throw new Error("les nets suivent l'empreinte LIB");
  if(S.fps.find(f=>f.ref==="R1").pads)throw new Error("R1 sans empreinte LIB reste calculée");
  /* boîtier changé au schéma : l'empreinte LIB n'est pas un dessin, elle se refait */
  const r1=applyNetlist(`=== Composants ===
    U1      MCP6001           SOIC-8

=== Feuille 1 — Principale ===
NET "VOUT"
    U1.1
`,false);
  const u2=S.fps.find(f=>f.ref==="U1");
  if(r1.repkg!==1||u2.pkg!=="SOIC-8"||u2.lib||u2.pins!==8||Math.abs(u2.pitch-1.27)>1e-9)
    throw new Error("U1 devait passer en SOIC-8 calculé : "+JSON.stringify({repkg:r1.repkg,pkg:u2.pkg,lib:u2.lib,pins:u2.pins,pads:u2.pads&&u2.pads.length}));
  /* le contrôle du brochage du schéma arrive en commentaire : rien à lire */
  carteVide();fpLibRaz();
  const r2=applyNetlist(`=== Composants ===
    U3      LM358             SOIC-8

=== Contrôle du brochage ===
  ; alerte U3 : partie U3B non posée : ses entrées restent en l'air au PCB.

=== Feuille 1 — Principale ===
NET "VCC"
    U3.8        V+
`,false);
  if(r2.added!==1||S.fps.length!==1||S.fps[0].nets[8]!=="VCC")
    throw new Error("section de contrôle mal lue : "+JSON.stringify(r2));
  /* une broche du schéma sur deux pattes (languette du SOT-223) : les deux
     pastilles prennent le net */
  carteVide();fpLibRaz();
  applyNetlist(`=== Composants ===
    U1      AMS1117           SOT-223-4

=== Feuille 1 — Principale ===
NET "3V3"
    U1.2        OUT
    U1.4        OUT
`,false);
  const reg=S.fps[0];
  if(reg.nets[2]!=="3V3"||reg.nets[4]!=="3V3")throw new Error("languette : "+JSON.stringify(reg.nets));
  /* nom de boîtier long : il arrive entier et le PCB le reconnaît (percé) */
  carteVide();fpLibRaz();
  applyNetlist(`=== Composants ===
    TP2     —                 Trou metalise diam. trou 1.2mm - dim. plated 2.54mmx1.6mm

=== Feuille 1 — Principale ===
NET "GND"
    TP2.1
`,false);
  const t2=S.fps.find(f=>f.ref==="TP2");
  if(!padsOf(t2).some(q=>q.drill>0))throw new Error("le point de test au nom long doit être percé");
  carteVide();
});
/* ---------- variantes de montage (BOM) ---------- */
T("variantes PCB : reprises du schéma, par repère",()=>{
  const sch=carteVariantes();
  try{
    if(!pcbVarDepuisSchema(sch))throw new Error("la reprise doit changer la carte");
    if(S.variantes.liste.length!==2||S.variantes.active!=="v1")throw new Error("modèle : "+JSON.stringify(S.variantes));
    const nm=r=>JSON.stringify(S.fps.find(f=>f.ref===r).nonMonte||null);
    if(nm("R2")!=='["v1"]'||nm("C1")!=='["v1"]'||nm("R1")!=="null"||nm("U1")!=='["v2"]')
      throw new Error("non-montés : R2 "+nm("R2")+" C1 "+nm("C1")+" R1 "+nm("R1")+" U1 "+nm("U1"));
    if(pcbVarDepuisSchema(sch))throw new Error("une seconde reprise identique ne change rien");
    // la variante choisie sur la carte est gardée
    pcbVarChoisir("v2");
    pcbVarDepuisSchema(sch);
    if(S.variantes.active!=="v2")throw new Error("la variante choisie sur la carte doit rester");
  }finally{carteVide();S.variantes=varVide();}
});
T("variantes PCB : bom.csv et positions.csv sans les non-montés",()=>{
  const sch=carteVariantes();
  try{
    pcbVarDepuisSchema(sch);
    const pos=positionsCsvText().trim().split(/\r?\n/);
    if(pos.length!==1+2)throw new Error("Lite : 2 empreintes à placer, "+(pos.length-1)+"\n"+pos.join("\n"));
    if(pos.some(l=>/^(R2|C1),/.test(l)))throw new Error("R2 et C1 ne se placent pas dans Lite");
    const bom=bomPcbCsvText();
    if(/\bR2\b|\bC1\b/.test(bom))throw new Error("R2 et C1 ne se commandent pas dans Lite :\n"+bom);
    if(!/\r\n1,10k,0603,R1\r\n/.test(bom))throw new Error("un seul 10k dans Lite :\n"+bom);
    const lis=fabReadme([],{files:[],tools:0,holes:0});
    if(lis.indexOf("Variante de montage : Lite")<0||lis.indexOf("C1 R2")<0)throw new Error("LISEZ-MOI : variante et DNP absents");
    // carte complète : tout revient
    pcbVarChoisir("");
    if(positionsCsvText().trim().split(/\r?\n/).length!==1+4)throw new Error("carte complète : 4 empreintes");
    if(bomPcbCsvText().indexOf("2,10k,0603,R1 R2")<0)throw new Error("carte complète : 2 × 10k");
  }finally{carteVide();S.variantes=varVide();}
});
T("variantes PCB : le document les garde, aller-retour neutre",()=>{
  const sch=carteVariantes();
  try{
    pcbVarDepuisSchema(sch);
    /* ce que les variantes mettent dans le document : modèle et non-montés */
    const vu=()=>JSON.stringify([S.variantes,S.fps.map(f=>[f.ref,f.nonMonte||null])]);
    const avant=vu();
    loadDoc(JSON.parse(serialize()),true);
    if(vu()!==avant)throw new Error("la relecture doit être neutre : "+avant+" ≠ "+vu());
    if(S.variantes.active!=="v1"||S.fps.find(f=>f.ref==="R2").nonMonte[0]!=="v1")throw new Error("variantes perdues");
    // annuler la reprise du schéma
    undo();
    if(S.fps.some(f=>f.nonMonte))throw new Error("Ctrl+Z doit défaire la reprise");
  }finally{carteVide();S.variantes=varVide();}
});
T("variantes PCB : la carte barre les non-montés, la liste les marque",()=>{
  const sch=carteVariantes();
  try{
    pcbVarDepuisSchema(sch);
    const n=[];
    const ctx={save(){},restore(){},fillRect(){},beginPath(){},stroke(){},fillText(t){n.push(t);},
      moveTo(){},lineTo(){},set fillStyle(_){},set strokeStyle(_){},set lineWidth(_){},set lineCap(_){},
      set font(_){},set textAlign(_){},set textBaseline(_){}};
    pcbVarDessiner(ctx);
    if(n.length!==2)throw new Error("deux empreintes à barrer dans Lite, "+n.length);
    const box={innerHTML:"",querySelectorAll(){return [];}};
    listComps(box);
    if((box.innerHTML.match(/var-badge/g)||[]).length!==2)throw new Error("liste : deux NM attendus");
    pcbVarOuvrir();pcbVarFermer();
  }finally{carteVide();S.variantes=varVide();}
});

/* Un boîtier posé hors grille (placement auto, import) : le tirer pose SON
   centre sur la grille. Avant, le geste avançait d'un nombre entier de pas
   et gardait le décalage : deux 0402 identiques ne s'alignaient jamais. */
T("déplacer un boîtier hors grille pose son centre sur la grille",()=>{
  carteVide();
  const r1=mkFp("R1","10k","0402",2);r1.x=111;r1.y=5.3;
  const r2=mkFp("R2","100k","0402",2);r2.x=112.2;r2.y=3;
  S.fps.push(r1,r2);touch();
  const g0=S.grid;
  try{
    setGridStep(0.5);S.scale=20;S.ox=0;S.oy=0;S.origin.x=0;S.origin.y=0;
    setMode("select");
    for(const [f,x] of [[r1,120],[r2,120]]){
      clearSel();
      // saisi par son corps, un peu à côté du centre, puis tiré vers x = 120
      fire("pointerdown",sc(f.x+0.2,f.y));
      fire("pointermove",sc(x+0.27,f.y+0.04));
      fire("pointerup",sc(x+0.27,f.y+0.04));
    }
    if(r1.x!==120||r2.x!==120)throw new Error("les deux centres devaient tomber sur x = 120 : "+r1.x+" / "+r2.x);
    if(Math.abs(r1.y/0.5-Math.round(r1.y/0.5))>1e-9||Math.abs(r2.y/0.5-Math.round(r2.y/0.5))>1e-9)
      throw new Error("y sur la grille de 0,5 attendu : "+r1.y+" / "+r2.y);
    // un clic qui tremble de moins de 3 px ne recale rien
    const y0=r1.y;r1.x=130.3;touch();clearSel();
    fire("pointerdown",sc(130.3,y0));
    fire("pointermove",sc(130.3+1/S.scale,y0));
    fire("pointerup",sc(130.3+1/S.scale,y0));
    if(r1.x!==130.3)throw new Error("un simple clic ne doit pas déplacer le boîtier : "+r1.x);
  }finally{S.grid=g0;carteVide();}
});
/* L'ORIGINE DE LA FICHE EST GARDÉE (décision du 20/10/2026) : ces empreintes de
   la LIB suivent l'origine de leur fiche, pas le centre de leur encombrement.
   Les recentrer décalerait tout composant déjà posé à la prochaine mise à jour
   LIB. Toute autre empreinte doit être centrée. */
const FP_ORIGINE_FICHE=new Set([
  "AVX-SCMR14-Plastique-Coude","Amphenol-10128798-005RLF","Amphenol-10129379-908002BLF",
  "CP-RADIAL-D8-P3.5-COUCHE","Cinch-142-0701-801","GCT-SIM7200-6-0-18-00-A",
  "Hirose-DF13C-3P-1.25V","Hirose-U.FL-R-SMT-1","MPD-BA2AAPC","MUP-C792",
  "MicroCrystal-MS1V-T1K","Molex-22-05-3051","Molex-22-05-3061","Molex-22-05-3081",
  "Molex-53261-0371","Molex-53398-0371","Molex-78646-3001","Pulse-JXT7-1140NL",
  "Quectel-L80","SMA-EDGE-142-0701-801","SMA-EDGE-142-0701-801-DOS",
  "Samtec-SSW-105-02-S-RA","Samtec-SSW-106-02-S-RA",
  "Samtec-SSW-108-02-S-RA","SiliconLabs-BGX220P","SiliconLabs-WT12","TE-2305018-2",
  "Wurth-68610614122","Wurth-693022010811",
  // refaites d'après KiCad (PROJETS 9c526363, 26/10/2026) : origine KiCad, gardée
  "SOT-89","SOT-223","TO-220","TO-247","TO-263","USB-C-6P","USB-C-16P"]);
T("empreintes : toutes centrées sur leur origine (LIB et boîtiers intégrés)",()=>{
  /* LA GÉOMÉTRIE DES FICHIERS DE LA LIB, et plus seulement celle que le nom
     calcule : chaque fichier est posé par fpApplyDef, comme dans la page. Sans
     la LIB (CI sans jeton), restent les boîtiers intégrés. */
  const noms=new Set(PCB_LIB_DEFAUT.filter(n=>typeof n==="string"));
  const dir=path.join(__dirname,"..","..","..","PROJETS","LIB_CAO","lib_empreinte_pcb");
  const fichiers=new Map();
  if(fs.existsSync(dir))for(const f of fs.readdirSync(dir))if(/\.json$/.test(f)){
    const n=f.replace(/\.json$/,"");noms.add(n);
    try{fichiers.set(n,normFpDef(JSON.parse(fs.readFileSync(path.join(dir,f),"utf8"))));}catch(_){}
  }
  const faux=[], recentrees=[];
  for(const n of noms){
    const d=fichiers.get(n), m=/(\d+)$/.exec(n);
    const fp=mkFp("X1","",n,(d&&d.pins)||(m?+m[1]:2));fp.x=0;fp.y=0;fp.rot=0;
    if(d&&!fpApplyDef(fp,d))throw new Error("fichier de LIB non appliqué : "+n);
    const b=fpBBox(fp);
    const decentree=Math.abs((b.x1+b.x2)/2)>0.01||Math.abs((b.y1+b.y2)/2)>0.01;
    if(decentree&&!FP_ORIGINE_FICHE.has(n))faux.push(n);
    if(!decentree&&FP_ORIGINE_FICHE.has(n)&&fichiers.has(n))recentrees.push(n);
  }
  if(faux.length)throw new Error("empreintes décentrées : "+faux.join(", "));
  if(recentrees.length)
    throw new Error("centrées maintenant, à retirer de FP_ORIGINE_FICHE : "+recentrees.join(", "));
});

if(require.main===module)require("./commun.js").fin();
