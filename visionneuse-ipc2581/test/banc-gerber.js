"use strict";
/* =============================================================================
   visionneuse-ipc2581/test/banc-gerber.js
   Ouvrir des Gerber, un ODB++ (js/14-gerber.js), comparer deux cartes
   (js/15-comparaison.js) et mesurer bord à bord (js/04-interaction.js), sans
   navigateur. Les cas écrits à la main ont leur réponse calculée à la main ;
   le dernier relit les Gerber que l'éditeur PCB vient d'écrire et les confronte
   à la carte dont ils sortent.

       cargo run -p outils --bin build-monofichier -- editeur-pcb
       node visionneuse-ipc2581/test/banc-gerber.js
   ============================================================================= */
const fs=require("fs"), path=require("path"), vm=require("vm"), zlib=require("zlib");
const RACINE=path.join(__dirname,"..","..");
let n=0;
function verifier(c,m){ n++; if(!c){ console.error("ÉCHEC : "+m); process.exit(1); } }
const pres=(a,b,e)=>Math.abs(a-b)<=(e||1e-6);

/* --- la page, sans page : tout élément est le même objet muet --- */
const muet=new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>"":k==="files"?[]:muet,set:()=>true,apply:()=>muet});
const bac={console,TextDecoder,TextEncoder,Blob,DecompressionStream,Response,Path2D:class{moveTo(){}lineTo(){}arc(){}arcTo(){}rect(){}closePath(){}addPath(){}},
  localStorage:{getItem(){return null;},setItem(){},removeItem(){}},
  document:{getElementById:()=>muet,addEventListener(){},createElement:()=>muet,body:muet},
  requestAnimationFrame(){},hint(){},devicePixelRatio:1,addEventListener(){}};
bac.window=bac;
vm.createContext(bac);
for(const f of ["commun/echappe.js","commun/classes-interface.js","commun/zip.js","commun/composants-lib.js","commun/kicad.js",
  "commun/vendor/visualgerber.js","editeur-pcb/js/35-ipc2581-export.js",
  ...["01-api","02-modele","03-rendu","04-interaction"].map(k=>"visionneuse-ipc2581/js/"+k+".js")])
  vm.runInContext(fs.readFileSync(path.join(RACINE,f),"utf8"),bac,{filename:f});
vm.runInContext("const clamp=(v,a,b)=>v<a?a:(v>b?b:v);",bac);   // 08-dossier-meca.js, dans la page
for(const f of ["14-gerber","15-comparaison"])
  vm.runInContext(fs.readFileSync(path.join(RACINE,"visionneuse-ipc2581/js/"+f+".js"),"utf8"),bac,{filename:f});
const js=x=>vm.runInContext(x,bac);
const charger=(m,nom)=>{bac.M=m;js("mdlCharger(M,"+JSON.stringify(nom||"essai")+")");return m;};
/* y a-t-il du cuivre plein (plan) en ce point ? */
const plan=(m,c,x,y)=>{bac.A=[m,c,x,y];return js("A[0].plans.some(g=>g.c===A[1]&&mdlPlanContient(g,A[2],A[3]))");};

/* --- 1. Gerber écrits à la main : X2, polarité négative, macro, fente --- */
const tete="%FSLAX46Y46*%\n%MOMM*%\nG01*\nG75*\n", mm=v=>Math.round(v*1e6), xy=(x,y,d)=>"X"+mm(x)+"Y"+mm(y)+"D0"+d+"*\n";
const rect=(x1,y1,x2,y2)=>"G36*\n"+xy(x1,y1,2)+xy(x2,y1,1)+xy(x2,y2,1)+xy(x1,y2,1)+xy(x1,y1,1)+"G37*\n";
const haut="%TF.FileFunction,Copper,L1,Top*%\n"+tete+
  "%AMMAC*21,1,$1-$2x2,$2,0,0,0*20,1,$2,0,0,$1/2,0,0*%\n%ADD10C,0.2*%\n%ADD11C,1.0*%\n%ADD12MAC,3X0.5*%\n%ADD13C,2X1*%\n"+
  "%TO.N,GND*%\n"+rect(0,0,20,10)+
  "%LPC*%\nD11*\n"+xy(5,5,3)+xy(5.6,5,3)+                 // deux effacements qui se recouvrent
  "D10*\n"+xy(10,0,2)+xy(10,10,1)+                       // une coupure de part en part
  "%LPD*%\n%TO.N,SIG*%\n%TO.P,U1,3*%\nD12*\n"+xy(15,5,3)+"%TD*%\n%TO.N,SIG*%\nD10*\n"+xy(5,5,2)+xy(5.6,5,1)+"D13*\n"+xy(18,8,3)+
  "%LPC*%\nD11*\n"+xy(1,9,3)+"M02*\n";                    // un dernier effacement, loin de la piste
const bord="%TF.FileFunction,Profile,NP*%\n"+tete+"%ADD10C,0.1*%\nD10*\n"+xy(0,0,2)+xy(20,0,1)+xy(20,10,1)+xy(0,10,1)+xy(0,0,1)+
  xy(1,1,2)+xy(2,1,1)+xy(2,2,1)+xy(1,2,1)+xy(1,1,1)+"M02*\n";
const perc="M48\n; #@! TF.FileFunction,Plated,1,2,PTH\nMETRIC,TZ\nT1C0.3\nT2C1.0\n%\nG90\nG05\nT1\nX5.0Y5.0\nT2\nX8.0Y2.0G85X10.0Y2.0\nT0\nM30\n";
const jeu=()=>[{name:"c.gtl",text:haut},{name:"c.gbl",text:haut.replace("L1,Top","L2,Bot")},{name:"c.gko",text:bord},{name:"c.drl",text:perc}];
bac.F=jeu();
let m=charger(js("grbModele(F,'c.zip')"));
verifier(m.couches.join()==="TOP,BOTTOM,CONTOUR"&&m.empilage.length===2,"couches : "+m.couches);
verifier(m.contour.o.length===8&&m.contour.t.length===1,"contour 20 × 10 et sa découpe");
verifier(m.nets.join()==="GND,SIG","nets X2 : "+m.nets);
verifier(plan(m,0,2.5,5)&&plan(m,0,15,9),"le plan est plein loin des effacements");
verifier(!plan(m,0,5,5)&&!plan(m,0,5.6,5)&&!plan(m,0,5.3,5),"deux effacements qui se recouvrent restent vides, leur lentille comprise");
verifier(!plan(m,0,10,5)&&m.plans.filter(g=>g.c===0)[0].g.length===2,"la coupure sépare le plan en deux îlots");
verifier(m.pistes.filter(p=>p.c===0).length===1&&m.pistes[0].n===1,"la piste posée APRÈS l'effacement reste entière");
const u1=m.composants.find(c=>c.ref==="U1");
verifier(u1&&u1.pads.length===1&&u1.pads[0].pin==="3"&&m.padstacks[u1.pads[0].ps].pads.length===2,"U1 broche 3, une pastille sur deux couches");
verifier(pres(m.padstacks[u1.pads[0].ps].pad,2.5),"macro : 3-0,5×2 = 2 de large (−1 à 1), prolongée par un trait jusqu'à 3/2 → 2,5 ; lue "+m.padstacks[u1.pads[0].ps].pad);
const creuse=Object.values(m.formesuser).find(f=>f.plans[0].t.length);
verifier(creuse,"l'ouverture C 2 X 1 a son trou");
verifier(m.percages.length===2&&m.percages.every(t=>t.p==="PLATED"),"deux perçages métallisés");
verifier(pres(m.percages[1].l,3)&&pres(m.percages[1].x,9),"la fente : 2 mm d'axe + 1 mm de foret, centrée en 9");
verifier(!m.avertissements.length,"rien à redire : "+m.avertissements.join(" ; "));

/* --- 1 bis. Excellon : relatif, motif répété, fraisage courbe --- */
{
  const lire=corps=>{bac.T="M48\nMETRIC,TZ\nT1C0.5\n%\nT1\n"+corps+"\nM30\n";
    return JSON.parse(js("JSON.stringify(VISUAL_GERBER.parseExcellon(T,'t.drl').holes)"));};
  const ou=H=>H.map(h=>h.x.toFixed(2)+","+h.y.toFixed(2)).join(" ");
  verifier(ou(lire("X1.0Y1.0\nICI,ON\nX2.0\nY3.0\nG90\nX9.0Y9.0"))==="1.00,1.00 3.00,1.00 3.00,4.00 9.00,9.00","cotes relatives, puis retour à l'absolu");
  verifier(ou(lire("G93X10.0Y20.0\nX1.0Y1.0"))==="11.00,21.00","origine déplacée (G93)");
  verifier(ou(lire("X50.0Y50.0\nM25\nX0.0Y0.0\nX1.0Y0.0\nM01\nM02X10.0\nR2M02Y5.0\nM08\nX9.0Y9.0"))===
    "50.00,50.00 0.00,0.00 1.00,0.00 10.00,0.00 11.00,0.00 10.00,5.00 11.00,5.00 10.00,10.00 11.00,10.00 9.00,9.00","motif répété, chaque fois un cran plus loin");
  /* le programme d'exemple du manuel Excellon : un L, reposé 7 fois, tourné et retourné ; les 8 s'emboîtent */
  {
    bac.T="M48\nINCH,LZ\nT4C.03\n%\nT4\nM25\nX01Y018\nR8Y-001\nR4X001\nM01\nM02X002Y002M70\nM02X043M90M70\nM02X002Y-002M80\nM02X-002Y038M80M90M70\nM02X002Y002M80M90\nM02X-047M90\nM02X002Y-002M80M70\nM02\nM08\nM30\n";
    const H=JSON.parse(js("JSON.stringify(VISUAL_GERBER.parseExcellon(T,'t.drl').holes)")).map(h=>[h.x/25.4,h.y/25.4]);
    const coins=[0,1,2,3,4,5,6,7].map(k=>[0,8,12].map(i=>H[k*13+i].map(v=>v.toFixed(1)).join()).join(" "));
    verifier(H.length===104&&coins.join(" | ")==="1.0,1.8 1.0,1.0 1.4,1.0 | 2.0,1.2 1.2,1.2 1.2,1.6 | 2.7,1.2 3.5,1.2 3.5,1.6 | 3.7,1.8 3.7,1.0 3.3,1.0 | "+
      "2.7,2.8 3.5,2.8 3.5,2.4 | 3.7,2.2 3.7,3.0 3.3,3.0 | 1.0,2.2 1.0,3.0 1.4,3.0 | 2.0,2.8 1.2,2.8 1.2,2.4","les 104 coups de l'exemple d'Excellon : "+coins.join(" | "));
  }
  const rond=c=>lire(c).map(h=>[h.x,h.y,h.d,h.x2]+"").join(" ");
  verifier(rond("X9.0Y46.0G84X5.0\nX1.0Y1.0")==="9,46,5, 1,1,0.5,","cercle G84 : un trou de 5, puis le foret reprend");
  verifier(rond("G00X0.0Y0.0\nG32X4.0Y4.0A2.5\nG33X8.0Y4.0")==="4,4,5, 8,4,5,","cercles G32 et G33, le rayon gardé");
  verifier(rond("G93X10.0Y0.0\nM25\nX1.0Y2.0G85X3.0Y2.0\nM01\nM02X0.0Y0.0M80\nM08")==="11,2,0.5,13 9,2,0.5,7","miroir autour de l'origine de travail, fente comprise");
  /* boîtiers, motifs enregistrés, format 1 ; l'outil T0 et l'unité dite après les outils (vus dans de vrais fichiers) */
  const brut=(t,motifs)=>{bac.T=t;bac.M=motifs||{};return JSON.parse(js("JSON.stringify(VISUAL_GERBER.parseExcellon(T,'t.drl',n=>M[n]))"));};
  const tri=H=>H.map(h=>+h.x.toFixed(2)+","+ +h.y.toFixed(2)).sort().join(" ");
  verifier(lire("G82\nX0.0Y0.0\nX10.16Y7.62").length===10,"G82 : deux rangées de cinq, au pas d'office");
  verifier(tri(lire("G82X1.0Y3.0\nX0.0Y0.0\nX3.0Y2.0"))==="0,0 0,1 0,2 3,0 3,1 3,2","G82 : l'écart des rangées dit leur sens");
  verifier(tri(lire("G83X0.0Y0.0X4.0Y0.0"))==="0,0 0.59,-1.41 0.59,1.41 2,-2 2,2 3.41,-1.41 3.41,1.41 4,0","G83 : huit broches en rond");
  verifier(tri(lire("G82X1.0Y3.0\nX0.0Y0.0\nX1.0Y3.0\nP2X10.0\nX9.0Y9.0"))==="0,0 0,3 1,0 1,3 10,0 10,3 11,0 11,3 20,0 20,3 21,0 21,3 9,9","P : le boîtier, deux fois de plus");
  const appel="M48\nMETRIC,TZ\nT1C0.5\n%\nT1\nX1.0Y1.0\nM99,dix.pat\nX5.0Y6.0\nP1X10.0\nX2.0Y2.0\nM30\n";
  let q=brut(appel,{"dix.pat":"X0.0Y0.0\nX1.0Y0.0"});
  verifier(tri(q.holes)==="1,1 15,6 16,6 2,2 5,6 6,6"&&!q.manques.length,"M99 : le motif lu dans son fichier, puis répété");
  q=brut(appel);
  verifier(tri(q.holes)==="1,1 2,2"&&/dix\.pat/.test(q.manques.join()),"M99 sans son fichier : dit, et rien d'inventé");
  q=brut("M48\nMETRIC,TZ\nT1C0.5\n%\nT1\nM97,REV A\nX5.0Y5.0\nX1.0Y1.0\nM30\n");
  verifier(tri(q.holes)==="1,1"&&/M97/.test(q.manques.join()),"M97 : un texte percé est annoncé, sa place n'est pas un trou");
  q=brut("M48\nMETRIC,TZ\nT1C0.5\n%\nT1\nM25\nX1.0Y2.0\nM24\nM26X10.0Y0.0M21\nM27\nG81\nX3.0Y3.0\nM30\n");
  verifier(tri(q.holes)==="1,2 3,3 9,2","format 1 : motif répété en miroir (M26, M21) : "+tri(q.holes));
  q=brut("T0C0.02\nT1C0.04\nM71\n%\nT0\nX1.0Y1.0\nT1\nX2.0Y2.0\nM30\n");
  verifier(q.holes.map(h=>h.d).join()==="0.02,0.04","outil T0, et l'unité donnée après les outils : "+JSON.stringify(q.holes));
  bac.F=[...jeu().slice(0,3),{name:"c.drl",text:appel.replace("M30","G00X8.0Y1.0\nM15\nX9.0Y1.0\nX9.0Y2.0\nM16\nG05\nM30")},{name:"DIX.PAT",text:"X0.0Y0.0\nX1.0Y0.0"}];
  q=js("grbModele(F,'x')");
  verifier(q.percages.length===8&&q.stats.percages===7&&!q.avertissements.some(a=>/perçage/.test(a)),"le motif part avec son perçage ; un trajet de fraise compte pour un : "+JSON.stringify([q.percages.length,q.stats.percages,q.avertissements]));
  /* de (10 ; 0) à (0 ; 10), centre à l'origine : quart de tour direct par A comme par I J ; l'autre centre en horaire */
  for(const [ligne,cx,cy] of [["G03X0.0Y10.0A10.0",0,0],["G03X0.0Y10.0I-10.0J0.0",0,0],["G02X0.0Y10.0A10.0",10,10],["A10.0\nG03X0.0Y10.0",0,0],["G03X0.0Y10.0I10.0J0.0",0,0]]){
    const H=lire("G00X10.0Y0.0\nM15\n"+ligne+"\nM16\nG05"), z=H[H.length-1];
    const long=H.reduce((s,h)=>s+Math.hypot(h.x2-h.x,h.y2-h.y),0);
    verifier(H.every(h=>pres(Math.hypot(h.x-cx,h.y-cy),10,1e-6))&&pres(z.x2,0,1e-6)&&pres(z.y2,10,1e-6)&&pres(long,5*Math.PI,0.01),"fraisage courbe "+ligne+" : "+long);
  }
}

/* --- 2. les noms de fichiers seuls, l'échelle déduite, un rôle inconnu --- */
const nu=t=>t.replace(/%TF[^\n]*\n/g,"");
bac.F=[{name:"x.GTL",text:nu(haut)},{name:"x.GBL",text:nu(haut)},{name:"x.G2",text:nu(haut)},{name:"x.G1",text:nu(haut)},{name:"x.GKO",text:nu(bord)},
  {name:"bizarre.gbr",text:nu(bord)},{name:"x.drl",text:"M48\nMETRIC,TZ\nT1C0.3\n%\nT1\nX50000Y50000\nX150000Y80000\nM30\n"},
  {name:"pose.csv",text:"Designator,Mid X,Mid Y,Layer,Rotation,Comment,Footprint\nR1,5mm,5mm,Top,90,10k,0805\nR2,8mm,4mm,Bottom,0,1k,0603\n"}];
let g=charger(js("grbModele(F,'x')"));
verifier(g.couches.join()==="TOP,L2,L3,BOTTOM,CONTOUR,bizarre.gbr","couches d'après les noms : "+g.couches);
verifier(g.avertissements.some(a=>/couches internes.*x\.G1, x\.G2/.test(a))&&g.avertissements.some(a=>/rôle inconnu.*bizarre/.test(a)),"ce qui est deviné est dit");
verifier(js("V.couches[5].visible===false&&V.couches[0].visible"),"la couche inconnue est masquée");
verifier(pres(g.percages[0].x,5)&&pres(g.percages[1].y,8),"échelle du perçage déduite de la carte : "+JSON.stringify(g.percages));
verifier(g.composants.length>=2&&g.composants.find(c=>c.ref==="R2").m===true&&g.composants.find(c=>c.ref==="R1").val==="10k","fichier de pose");
const b1=js("V.parRef.get('R1').boite");
verifier(pres(b1.x2-b1.x1,1.25)&&pres(b1.y2-b1.y1,2)&&js("V.parRef.get('R1').corpsPl")===null,"R1 0805 à 90° : cadre estimé, en tirets");
bac.F=[{name:"lisezmoi.txt",text:"bonjour"}];
verifier(js("grbModele(F,'x')")===null,"aucun Gerber : null");

/* un bord resté ouvert, et un seul trou de fixation fermé : ce trou n'est pas la carte */
bac.F=[{name:"c.gtl",text:haut},{name:"c.gko",text:bord.replace(xy(0,10,1),"")
  .replace(xy(20,10,1),"")}];
g=charger(js("grbModele(F,'x')"));
verifier(!g.contour&&g.avertissements.some(a=>/contour mal fermé/.test(a)),"un trou n'est pas pris pour la carte : "+JSON.stringify(g.contour));

/* un bord dont un coin est tracé deux fois (à 2,5 µm près) et dont deux traits s'arrêtent à 0,2 mm,
   avec un trou en deux demi-cercles : mêmes bouts, et pourtant pas un doublon */
const mal=j=>tete+"%ADD10C,0.1*%\nD10*\n"+xy(0,0,2)+xy(19,0,1)+xy(20,1,1)+xy(19.0025,0,2)+xy(20,1.0025,1)+xy(20,1,2)+xy(20,10,1)+xy(0,10,1)+xy(0,j,1)+
  xy(4,5,2)+"G03X"+mm(2)+"Y"+mm(5)+"I"+mm(-1)+"J0D01*\nX"+mm(4)+"Y"+mm(5)+"I"+mm(1)+"J0D01*\nM02*\n";
const ferme=j=>{bac.F=[{name:"c.gtl",text:haut},{name:"c.gko",text:mal(j)}];return charger(js("grbModele(F,'x')"));};
g=ferme(0.2);
verifier(g.contour&&g.contour.t.length===1&&g.avertissements.some(a=>/refermé : 1 jour/.test(a)),"coin doublé et jour de 0,2 mm : le bord se ferme, et c'est dit : "+JSON.stringify(g.contour&&g.contour.o)+g.avertissements);
g=ferme(3);
verifier(!g.contour,"un jour de 3 mm n'est pas comblé");

/* repères accrochés au bord, dehors et dedans, dessinés AVANT lui et en plusieurs traits ; une ligne
   en travers de la carte ; un trou relié au bord par un trait : le contour reste la carte et son trou */
const L2=(...p)=>xy(p[0],p[1],2)+p.slice(2).reduce((t,_,i,q)=>i%2?t:t+xy(q[i],q[i+1],1),"");
const repere=tete+"%ADD10C,0.1*%\nD10*\n"+L2(8,0,8,-1,8,-2)+L2(8,0,8,1)+L2(20,4,22,4,23,5,23,3)+L2(12,0,12,10)+L2(0,6,3,6)+
  L2(0,0,8,0)+L2(8,0,12,0,20,0,20,4)+L2(20,4,20,10,12,10,0,10,0,6,0,0)+L2(3,6,4,6,4,7,3,7,3,6)+"M02*\n";
bac.F=[{name:"c.gtl",text:haut},{name:"c.gko",text:repere}];
g=charger(js("grbModele(F,'x')"));
const aire=o=>{let a=0;for(let i=0,j=o.length-2;i<o.length;j=i,i+=2)a+=o[j]*o[i+1]-o[i]*o[j+1];return Math.abs(a/2);};
verifier(g.contour&&pres(aire(g.contour.o),200)&&g.contour.t.length===1&&pres(aire(g.contour.t[0]),1)&&!g.avertissements.some(a=>/contour/.test(a)),
  "repères et ligne en travers : la carte 20 × 10 et son trou 1 × 1, "+JSON.stringify(g.contour)+g.avertissements);

/* un repère au coin même où un trait s'arrête trop court */
bac.F=[{name:"c.gtl",text:haut},{name:"c.gko",text:tete+"%ADD10C,0.1*%\nD10*\n"+L2(0,0,19.8,0)+L2(20,0,20,10,0,10,0,0)+L2(20,0,22,-2)+"M02*\n"}];
g=charger(js("grbModele(F,'x')"));
verifier(g.contour&&pres(aire(g.contour.o),200)&&g.avertissements.some(a=>/refermé : 1 jour/.test(a)),"jour et repère au même coin : "+JSON.stringify(g.contour));

/* --- 2 bis. entrées tordues ou piégées --- */
const perce=(a,b)=>"M48\n; #@! TF.FileFunction,Plated,"+a+","+b+",Blind\nMETRIC,TZ\nT1C0.1\n%\nT1\nX5.0Y5.0\nM30\n";
bac.F=[...["gtl","g2","g3","gbl"].map(e=>({name:"c."+e,text:nu(haut)})),{name:"a.drl",text:perce(1,2)},{name:"b.drl",text:perce(2,3)},
  {name:"a/x.gbr",text:nu(bord)},{name:"b/x.gbr",text:nu(bord)}];
g=charger(js("grbModele(F,'x')"));
verifier(g.percages.map(t=>t.sa+"-"+t.sb).join()==="0-1,1-2","deux microvias empilés restent deux trous : "+JSON.stringify(g.percages));
verifier(new Set(g.couches).size===g.couches.length,"deux fichiers de même nom font deux couches : "+g.couches);
bac.F=[{name:"c.gtl",text:haut},{name:"r.drl",text:"M48\nMETRIC,TZ\nT1C0.3\n%\nT1\nX2.0Y2.0\nR3X1.5\nM30\n"},{name:"pose.csv",text:"Designator;Mid X;Mid Y;Layer;Rotation\nR1;5,5;6,1;Top;90,5\n"}];
g=charger(js("grbModele(F,'x')"));
verifier(g.percages.map(t=>t.x).join()==="2,3.5,5,6.5","répétition Rn d'un Excellon : "+g.percages.map(t=>t.x));
verifier(g.composants.some(c=>c.ref==="R1"&&c.x===5.5&&c.y===6.1&&c.r===90.5),"virgule décimale d'un fichier de pose");
let emboite=tete+"%ADD10C,0.2*%\n";
for(let i=20;i<30;i++)emboite+="%ABD"+i+"*%\nD"+(i===20?10:i-1)+"*\n"+Array.from({length:20},(_,j)=>xy(j,i,3)).join("")+"%AB*%\n";
for(const [quoi,F] of [["%SR",[{name:"c.gtl",text:tete+"%ADD10C,0.2*%\nD10*\n%SRX30000Y30000I1J1*%\n"+xy(1,1,3)+"%SR*%\nM02*"}]],
  ["%AB",[{name:"c.gtl",text:emboite+"D29*\n"+xy(1,1,3)+"M02*"}]],
  ["Rn",[{name:"c.gtl",text:haut},{name:"r.drl",text:"M48\nMETRIC,TZ\nT1C0.3\n%\nT1\nX2.0Y2.0\nR999999999X1\nM30\n"}]]]){
  bac.F=F;let dit="";
  try{js("grbModele(F,'x')");}catch(e){dit=e.message;}
  verifier(/2 millions/.test(dit),"une répétition piégée ("+quoi+") est refusée : "+dit);
}
{ /* un contour chargé : 20 000 traits en pointillés ne figent pas la page */
  let q=tete+"%ADD10C,0.1*%\nD10*\n";
  for(let i=0;i<20000;i++)q+=xy(i%200,i/200|0,2)+xy(i%200+0.8,i/200|0,1);
  bac.F=[{name:"c.gtl",text:haut},{name:"c.gko",text:q+"M02*\n"}];
  const t=Date.now();js("grbModele(F,'x')");
  verifier(Date.now()-t<5000,"contour de 20 000 traits : "+(Date.now()-t)+" ms");
  const e=Buffer.alloc(1024);e.write("x",0);e.write("-1000",124);e.write("ustar",257);
  bac.H=new Uint8Array(e);js("VISUAL_GERBER.odbUntar(H)");                // une taille négative tournait sans fin
}

/* le rôle vient du fichier, pas du dossier ni d'un mot du nom de la carte */
bac.F=["gtl","gbl"].map(e=>({name:"Outline_v2/inner/c."+e,text:nu(haut)})).concat({name:"PTH_NPTH/c-pth.drl",text:perce(1,2)});
g=charger(js("grbModele(F,'x')"));
verifier(g.couches.join()==="TOP,BOTTOM"&&g.percages[0].p==="PLATED","dossier au nom trompeur : "+g.couches+" "+g.percages[0].p);
bac.F=["spinner-F_Cu.gbr","spinner-In1_Cu.gbr","spinner2-B_Cu.gbr","outline-board.gtl"].map(n=>[n,nu(haut)]);
verifier(js("F.map(f=>VISUAL_GERBER.detectType(f[0],f[1]))").join()==="top-copper,inner,bottom-copper,top-copper","carte au nom trompeur");
bac.F=[{name:"c.gtl",text:tete+"%AMA*5,1,30000000,0,0,1,0*%\n%ADD10A*%\n%ADD11P,1X30000000*%\nD10*\n"+xy(1,1,3)+"D11*\n"+xy(3,1,3)+"M02*\n"}];
{const t=Date.now();js("grbModele(F,'x')");verifier(Date.now()-t<1000,"polygone de 30 millions de côtés : borné");}

/* les saisies d'empilage d'une carte Gerber restent à elle ; celles d'un IPC-2581 suivent le nom des couches */
{
  const src=fs.readFileSync(path.join(RACINE,"visionneuse-ipc2581/js/06-demarrage.js"),"utf8");
  vm.runInContext("let PROF=null;const LT_BORNES={cu:[0.001,1],gap_t:[0.005,20],gap_er:[1,100]};function profLire(){return PROF;}function profEcrire(_,v){PROF=JSON.parse(JSON.stringify(v));}\n"
    +src.slice(src.indexOf("const PREF="),src.indexOf("function boutonsEtat"))+"function boutonsEtat(){}",bac);
  const lire=(nom,origine)=>js("prefSurcharges({origine:"+JSON.stringify(origine)+"},'"+nom+"');V.modele.origine="+JSON.stringify(origine)+";V.fichier='"+nom+"';JSON.stringify(V.sur.gap_t)");
  const saisir=v=>js("V.sur.gap_t['TOP ↔ L2']="+v+";prefEcrire()");
  lire("i.xml","");saisir(0.5);
  verifier(lire("a.zip","Gerber")==="{}","une carte Gerber n'hérite pas des saisies d'une autre carte");
  saisir(1.2);
  verifier(lire("b.zip","Gerber")==="{}"&&/1\.2/.test(lire("a.zip","Gerber"))&&/0\.5/.test(lire("j.xml","")),"chaque carte retrouve ses saisies : "+js("JSON.stringify(PROF)"));
  bac.F=[{name:"a.gtl",text:nu(haut)},{name:"mystere.gbr",text:nu(bord)}];
  charger(js("grbModele(F,'x')"));
  js("V.couches.find(c=>c.nom==='mystere.gbr').visible=true;prefEcrire()");
  charger(js("grbModele(F,'x')"));js("prefAppliquer()");
  verifier(js("V.couches.every(c=>c.visible)"),"une couche au rôle inconnu, montrée, le reste");
}

/* une pastille de composant du dessous, tournée, revient où le Gerber la pose */
bac.F=[{name:"c.gbl",text:"%TF.FileFunction,Copper,L2,Bot*%\n"+tete+"%ADD10R,2X1*%\n%LR30*%\n%TO.P,U9,1*%\nD10*\n"+xy(7,3,3)+"M02*\n"},{name:"c.gtl",text:haut},
  {name:"p.csv",text:"Designator,Mid X,Mid Y,Layer,Rotation\nU9,5mm,5mm,Bottom,20\n"}];
g=charger(js("grbModele(F,'x')"));
const q=js("V.couches.find(c=>c.nom==='BOTTOM').pads.find(q=>q.hote&&q.hote.ref==='U9')");
verifier(pres(q.x,7,1e-5)&&pres(q.y,3,1e-5)&&pres(((q.rot%180)+180)%180,30,1e-5)&&!q.mir,"pastille dessous de U9 : "+[q.x,q.y,q.rot,q.mir]);

/* --- 3. les archives, et l'ODB++ --- */
const tar=L=>Buffer.concat(L.flatMap(([nom,t])=>{
  const h=Buffer.alloc(512), d=Buffer.from(t);
  h.write(nom,0);h.write(d.length.toString(8).padStart(11,"0")+"\0",124);h.write("0",156);h.write("ustar",257);
  return [h,d,Buffer.alloc((512-d.length%512)%512)];
}).concat(Buffer.alloc(1024)));
const fichier=(name,data)=>({name,size:data.length,arrayBuffer:async()=>new Uint8Array(data).buffer});
const carre=(a,b,c,d)=>`OB ${a} ${b} I\nOS ${c} ${b}\nOS ${c} ${d}\nOS ${a} ${d}\nOS ${a} ${b}\nOE\n`;
const odb=tar([
  ["job/misc/info","UNITS=MM\nJOB_NAME=essai\n"],
  ["job/matrix/matrix","STEP {\n COL=1\n NAME=PCB\n}\n"+[["TOP","SIGNAL"],["L2","SIGNAL"],["BOT","SIGNAL"],["DRL","DRILL"],["BORGNE","DRILL"," START_NAME=TOP\n END_NAME=L2\n"]].map(([a,t,p],i)=>`LAYER {\n ROW=${i+1}\n CONTEXT=BOARD\n TYPE=${t}\n NAME=${a}\n${p||""} POLARITY=POSITIVE\n}\n`).join("")],
  ["job/steps/pcb/profile","UNITS=MM\nS P 0\n"+carre(0,0,30,20)+"SE\n"],
  ["job/steps/pcb/layers/top/features","UNITS=MM\n$0 r1000\n$1 rect2000x1000\n$2 r200\nP 5 5 0 P 0 0\nP 12 8 1 P 0 1\nL 5 5 12 8 2 P 0\nS P 0\n"+carre(20,2,28,18)+carre(22,4,24,6).replace(" I\n"," H\n")+"SE\n"],
  ["job/steps/pcb/layers/bot/features","UNITS=MM\n$0 r1000\nP 5 5 0 P 0 0\n"],
  ["job/steps/pcb/layers/drl/features","UNITS=MM\n$0 r300\n$1 oval3000x1000\nP 5 5 0 P 0 0\nP 15 10 1 P 0 1\n"],
  ["job/steps/pcb/layers/borgne/features","UNITS=MM\n$0 r100\nP 7 7 0 P 0 0\n"],
  ["job/steps/pcb/layers/l2/features","UNITS=MM\n$0 r1000\n$1 r18446744073709551.615\nP 7 7 0 P 0 0\nL 1 1 9 9 1 P 0\n"],
  ["job/steps/pcb/layers/comp_+_top/components","UNITS=MM\nCMP 0 12 8 0 N R7 10K ;\nPRP VALUE '10k'\nTOP 0 12 8 0 N 0 0 1\n"],
  ["job/steps/pcb/eda/data","HDR x\nUNITS=MM\nLYR top bot drl\nNET VCC ;\nSNT TOP T 0 0\nFID C 0 1\nFID C 0 2\nPKG R0805 1 -1 -0.5 1 0.5 ;\n"]]);
(async()=>{
  const ouvrir=async L=>{bac.L=L;return charger(await js("grbOuvrir(L)"));};
  const o=await ouvrir([fichier("essai.tgz",zlib.gzipSync(odb))]);
  verifier(o.origine==="ODB++"&&o.couches.join()==="TOP,L2,BOTTOM,CONTOUR","ODB++ .tgz : "+o.couches);
  const [rond,oblong,borgne]=[0.3,1,0.1].map(d=>o.percages.find(t=>pres(t.d,d)));
  verifier(o.percages.length===3&&rond&&pres(o.contour.o.length,8),"ODB++ : perçage et contour");
  verifier(pres(oblong.x,15)&&pres(oblong.y,10)&&pres(oblong.l,3)&&pres(Math.abs(Math.sin(oblong.r*Math.PI/180)),1),"ODB++ : trou oblong 3 × 1 tourné de 90° : "+JSON.stringify(oblong));
  verifier(borgne.sa===0&&borgne.sb===1,"ODB++ : le borgne s'arrête en L2 : "+JSON.stringify(borgne));
  verifier(o.avertissements.some(a=>/plus d'un mètre/.test(a))&&!o.pistes.some(t=>t.c===1),"ODB++ : un trait plus large qu'un mètre est écarté, et c'est dit");
  verifier(plan(o,0,21,10)&&!plan(o,0,23,5),"ODB++ : la surface et son trou");
  const r7=o.composants.find(c=>c.ref==="R7");
  verifier(r7&&r7.val==="10k"&&r7.pads.length===1&&o.nets[r7.pads[0].n]==="VCC","ODB++ : R7, sa pastille et son net");
  bac.Z=jeu().map(f=>({name:"fab/"+f.name,text:f.text}));
  const zip=js("zipOctets(Z)");
  const z=await ouvrir([fichier("c.zip",zip)]);
  verifier(z.origine==="Gerber"&&z.pistes.length===m.pistes.length&&z.percages.length===2,"Gerber en .zip");
  const v=await ouvrir(jeu().map(f=>fichier(f.name,Buffer.from(f.text))));
  verifier(v.plans.length===m.plans.length,"Gerber en vrac");
  bac.Z=[{name:"carte.xml",text:'<?xml version="1.0"?><IPC-2581 revision="C"></IPC-2581>'},...jeu()];
  bac.L=[fichier("fab.zip",js("zipOctets(Z)"))];
  verifier(await js("grbOuvrir(L)")===null,"un .zip qui porte un IPC-2581 va au serveur");
  bac.L=[fichier("rien.zip",Buffer.from("PK\x03\x04coupé"))];
  verifier(/zip/i.test(await js("grbOuvrir(L)").then(()=>"",e=>e.message)),"un .zip abîmé est refusé, avec un mot");
  bac.L=[fichier("a.txt",Buffer.from("bonjour"))];
  verifier(/Aucun Gerber/.test(await js("grbOuvrir(L)").then(()=>"",e=>e.message)),"un fichier étranger est refusé");
  bac.L=[fichier("lisez.txt",Buffer.from("bonjour")),fichier("carte.xml",Buffer.from("<IPC-2581/>"))];
  js("apiImporter=f=>f.name");
  verifier(await js("apiCharger(L)")==="carte.xml","un IPC-2581 accompagné d'un LISEZMOI part au serveur");

  /* --- 4. comparer --- */
  const deux=(A,B)=>{bac.F=A;js("mdlCharger(grbModele(F,'a'),'a')");bac.F=B;return js("CMP=cmpFaire(grbModele(F,'b'),'b')");};
  const pose=l=>({name:"p.csv",text:"Designator,Mid X,Mid Y,Layer,Rotation,Comment\n"+l.join("\n")+"\n"});
  let c=deux(jeu(),jeu());
  verifier(!c.liste.length&&c.couches.every(k=>!k.plus&&!k.moins)&&!c.dx&&!c.taille,"une carte est égale à elle-même");
  verifier(js("V.fichier")==="a"&&js("V.modele.fichier")==="a"&&js("LT.cu.length")===2,"la carte ouverte n'a pas bougé");
  const grille=[...Array(6)].map((_,i)=>"X"+(3+i*2)+".0Y"+(3+i%3)+".0").join("\n");
  const trous=x=>({name:"c.drl",text:"M48\nMETRIC,TZ\nT1C0.3\nT2C0.5\n%\nT1\n"+grille+"\n"+x+"\nM30\n"});
  const A=[...jeu().slice(0,3),trous("X1.0Y9.0\nX17.0Y9.0\nT2\nX18.0Y2.0"),pose(["R1,5mm,5mm,Top,0,10k","R2,8mm,4mm,Top,0,1k","R3,9mm,4mm,Top,0,1k"])];
  const B=[...jeu().slice(0,3),trous("X1.5Y9.0\nT2\nX17.0Y9.0\nX19.0Y9.0\nX18.0Y2.0"),pose(["R1,5mm,5.2mm,Top,90,22k","R3,9mm,4mm,Top,0,1k","R4,2mm,2mm,Top,0,5k"])];
  B[0]={name:"c.gtl",text:haut.replace("M02*","%LPD*%\nD10*\n"+xy(1,1,2)+xy(1,2,1)+"M02*")};
  const dit=()=>c.liste.map(e=>e.msg).join("\n");
  c=deux(A,B);
  verifier(/déplacé de 0,5 mm : ⌀0,3/.test(dit())&&/changé : ⌀0,3 → ⌀0,5/.test(dit())&&/ajouté : ⌀0,5/.test(dit())&&c.liste.filter(e=>e.cat==="Perçages").length===3,"perçages :\n"+dit());
  verifier(/R1 déplacé de 0,2 mm, tourné de 90°, valeur 10k → 22k/.test(dit())&&/R2 retiré/.test(dit())&&/R4 ajouté/.test(dit())&&!/R3/.test(dit()),"composants :\n"+dit());
  const top=c.couches.find(k=>k.nom==="TOP");
  verifier(top.plus===1&&top.moins===0&&c.couches.filter(k=>k.plus||k.moins).length===1,"une piste de plus sur TOP, et rien ailleurs : "+JSON.stringify(c.couches));
  c=deux(A,A.slice(0,4).map(f=>({name:f.name,text:f.text.replace("%TO.P,U1,3*%\n","")})));
  verifier(!c.liste.length&&!c.comps,"un Gerber sans composant ne dit pas qu'ils ont été retirés");
  /* un composant connu par ses seules pastilles (X2, sans fichier de pose) : son déplacement se voit entre deux Gerber */
  c=deux(jeu(),jeu().map(f=>({name:f.name,text:f.text.replace(xy(15,5,3),xy(16,5,3))})));
  verifier(/U1 déplacé de 1 mm/.test(dit()),"U1 sans pose, déplacé : "+dit());
  c=deux(A,[A[0],A[1],{name:"c.gko",text:bord.replace("M02*",xy(5,1,2)+xy(6,1,1)+xy(6,2,1)+xy(5,2,1)+xy(5,1,1)+"M02*")},A[3],A[4]]);
  verifier(c.contour==="surface 199 → 198 mm², découpes 1 → 2","une découpe de plus : "+c.contour);
  /* la même carte, origine décalée de (10 ; -4) */
  const glisser=t=>t.replace(/X(-?[\d.]+)Y(-?[\d.]+)/g,(_,x,y)=>/\./.test(x)?"X"+(+x+10).toFixed(3)+"Y"+(+y-4).toFixed(3):"X"+(+x+10e6)+"Y"+(+y-4e6));
  const deca=A.slice(0,4).map(f=>({name:f.name,text:f.text.split("\n").map(l=>l[0]==="%"?l:glisser(l)).join("\n")}));
  c=deux(A.slice(0,4),deca);
  verifier(pres(c.dx,-10)&&pres(c.dy,4)&&!c.liste.length&&c.couches.every(k=>!k.plus&&!k.moins),"origine décalée : recalée, et tout est commun "+JSON.stringify([c.dx,c.dy,c.couches]));
  /* d'un format à l'autre : la tolérance suit l'arrondi du fichier, et ce qui est peint compte, pas l'écriture */
  {
    const bouge=e=>A.slice(0,4).map(f=>({name:f.name,text:f.text.split("\n").map(l=>l[0]==="%"?l:l.replace(/X(-?[\d.]+)Y/g,(_,x)=>/\./.test(x)?"X"+(+x+e).toFixed(4)+"Y":"X"+(+x+Math.round(e*1e6))+"Y")).join("\n")}));
    const autre=(X,Y)=>{bac.F=X;js("mdlCharger(grbModele(F,'a'),'a')");
      bac.F=Y;return js("(()=>{const B=grbModele(F,'b');B.origine='ODB++';return CMP=cmpFaire(B,'b');})()");};
    const change=()=>c.couches.reduce((n,k)=>n+k.plus+k.moins,0)+c.liste.length;
    const cuivre=(e,f)=>[...bouge(e).slice(0,3),bouge(f)[3]];
    c=autre(bouge(0.0037),bouge(0));
    verifier(c.pas===0.01&&!change()&&!c.contour&&!c.taille,"arrondi au centième, vu dans le fichier : rien n'a bougé "+JSON.stringify([c.pas,c.contour,c.taille,c.couches,dit()]));
    c=autre(bouge(0.0037),cuivre(0.0067,0.0037));
    verifier(c.pas===0&&!change(),"3 µm entre deux fichiers précis : rien "+JSON.stringify([c.pas,c.couches]));
    c=autre(bouge(0.0037),cuivre(0.0117,0.0037));
    verifier(c.couches.filter(k=>k.plus&&k.moins).length===2,"8 µm entre deux fichiers précis : le cuivre a bougé "+JSON.stringify(c.couches));
    /* le même rectangle : une surface, ou quatre traits et un remplissage ; un disque : une pastille, ou deux demi-arcs */
    const seri=t=>[...bouge(0.0037),{name:"c.gto",text:tete+"%ADD10C,0.2*%\n%ADD11C,1.2X0.8*%\n%ADD12C,0.1*%\n"+t+"M02*\n"}];
    const cadre="D10*\n"+xy(3,3,2)+xy(6,3,1)+xy(6,5,1)+xy(3,5,1)+xy(3,3,1), anneau="G75*\nD10*\n"+xy(9.5,4,2)+"G03*\nX8500000Y4000000I-500000J0D01*\nX9500000Y4000000I500000J0D01*\nG01*\n";
    const plein=cadre+rect(3,3,6,5), traits=cadre+rect(3,3,4.5,5)+rect(4.5,3,6,5);
    c=autre(seri(plein+"D11*\n"+xy(9,4,3)),seri(traits+anneau));
    const s=c.couches.find(k=>k.nom==="SERIGRAPHIE_DESSUS");
    verifier(!s.plus&&!s.moins,"le même dessin écrit autrement : "+JSON.stringify(s));
    c=autre(seri(plein),seri(cadre+rect(3,3,4.5,5)+rect(4.6,3,6,5)));
    verifier(c.couches.find(k=>k.nom==="SERIGRAPHIE_DESSUS").moins===1,"une fente de 0,1 mm laissée dans le remplissage se voit");
    /* un dégagement déplacé dans un plan, à surface égale */
    const troue=x=>[{name:"c.gtl",text:tete+"%ADD11C,1.0*%\n"+rect(0,0,20,10)+"%LPC*%\nD11*\n"+xy(x,5,3)+"M02*\n"},...bouge(0.0037).slice(2)];
    c=autre(troue(5),troue(5.3));
    verifier(c.couches.find(k=>k.nom==="TOP").moins===1,"un dégagement déplacé de 0,3 mm dans un plan : "+JSON.stringify(c.couches));
  }
  /* deux pastilles d'une même broche au même centre (via dans la pastille thermique) : aucune ne se perd */
  {
    bac.F=[{name:"c.gtl",text:"%TF.FileFunction,Copper,L1,Top*%\n"+tete+"%ADD10C,0.5*%\n%ADD11R,3.6X3.6*%\n%TO.P,U2,33*%\n%TO.N,GND*%\nD10*\n"+xy(5,5,3)+"D11*\n"+xy(5,5,3)+"M02*\n"},...jeu().slice(2)];
    js("mdlCharger(grbModele(F,'a'),'a')");
    verifier(js("V.couches[0].pads.map(p=>p.d).sort().join()")==="0.5,3.6","le via et sa pastille thermique : "+js("V.couches[0].pads.map(p=>p.d).join()"));
  }
  /* un arc et son complément ne sont pas le même */
  bac.A=[{pads:[],pistes:[],plans:[],textes:[],arcs:[{w:0.2,s:[1,0],e:[0,1],m:[0,0]}]},{pads:[],pistes:[],plans:[],textes:[],arcs:[{w:0.2,s:[1,0],e:[0,1],m:[0,0],h:1}]}];
  verifier(js("cmpCles(A[0],{},1,0,0)[0]!==cmpCles(A[1],{},1,0,0)[0]"),"un arc et son complément se distinguent");
  /* beaucoup de trous, un de plus en tête, et rien d'autre pour se repérer */
  {
    const T=Array.from({length:990},(_,i)=>({x:(i*7919%1000)/10,y:(i*104729%997)/10,d:0.3,l:0,pth:true,portee:""}));
    bac.A=[T,[{x:3,y:3,d:0.3},...T].map(t=>Object.assign({},t,{x:t.x+10,y:t.y+5})),{x1:0,y1:0},{x1:7,y1:5}];
    const q=js("cmpDecalage(...A)");
    verifier(pres(q.dx,-10)&&pres(q.dy,-5)&&q.communs>=990,"990 trous, un ajouté en tête, origine déplacée : "+JSON.stringify(q));
  }
  /* un texte changé, une portée de perçage changée, un microvia empilé retiré */
  {
    const carte=(t,P)=>({unites:"MILLIMETER",couches:["A","B","C","S"],empilage:["A","B","C"].map((nom,i)=>({nom,seq:i+1,type:"CONDUCTOR"})),calques:{S:{f:"SILKSCREEN"}},
      nets:[],arcs:[],plans:[],textes:[{c:3,x:1,y:1,t,h:1}],pistes:[],composants:[],pads:[],padstacks:{},formes:{},formesuser:{},
      percages:P.map(([x,sa,sb])=>({x,y:5,d:0.1,p:"PLATED",sa,sb})),contour:{o:[0,0,20,0,20,10,0,10]}});
    charger(carte("REV A",[[5,0,1],[5,1,2],[9,0,1]]));
    bac.M=carte("REV B",[[5,1,2],[9,0,2]]);
    const q=js("cmpFaire(M,'b')"), s=q.couches.find(k=>k.nom==="S");
    verifier(s.plus===1&&s.moins===1,"un texte changé se voit : "+JSON.stringify(q.couches));
    /* le même texte, en toutes lettres d'un côté, en traits de l'autre ; et ce qui n'est pas lui */
    const face=traits=>{const k=carte("X",[]);k.textes=[];k.origine="Gerber";k.pistes=traits.map(p=>({c:3,w:0.1,p}));bac.M=k;return js("cmpFaire(M,'b')").couches.find(k=>k.nom==="S");};
    let f=face([[1,1,2,2],[3,1,3,2]]);
    verifier(!f.plus&&!f.moins,"un texte en lettres, en face ses traits : "+JSON.stringify(f));
    f=face([[1,1,2,2],[15,5,16,6]]);
    verifier(f.plus===1&&!f.moins,"un trait loin du texte reste un ajout : "+JSON.stringify(f));
    f=face([[1,-9,1,19]]);
    verifier(f.plus===1&&f.moins===1,"un trait qui ne fait que passer n'est pas le texte : "+JSON.stringify(f));
    verifier(js("CMP=null,V.couches.filter(c=>c.textes.length).length")===1&&!js("mdlTexteTrace({pistes:[{p:[1,-9,1,1,1,19]}]},{t:'REV A',x:1,y:1,h:1})"),"ni pour l'affichage");
    /* l'IPC-2581 de KiCad : une pastille sans forme ne plante pas, C8_1 est C8, la valeur est dans un nom plus long */
    const kicad=(cs,o)=>Object.assign(carte("X",[]),{textes:[],formesuser:{},padstacks:{P:{trou:0,pad:0,pads:[{c:"A",d:0,f:"PERDUE",a:0}]}},composants:cs.map(([ref,val,m,r])=>({ref,val,pkg:"",x:5,y:5,r,m,pads:[]})),pads:[{x:5,y:5,ps:"P",n:0}]},o);
    charger(kicad([["C8_1","R1206_10K_1%",0,0],["R2","10uF",1,315]]));
    bac.M=kicad([["C8","10K",0,0],["R2","10uF",1,45]],{origine:"Gerber"});
    f=js("cmpFaire(M,'b')");
    verifier(!f.liste.length,"composants d'un IPC-2581 de KiCad : "+f.liste.map(e=>e.msg));
    verifier(q.liste.map(e=>e.msg).sort().join(" ; ")==="changé : ⌀0,1 L1-L2 → ⌀0,1 ; retiré : ⌀0,1 L1-L2","portées de perçage : "+q.liste.map(e=>e.msg));
  }
  deux(A.slice(0,4),deca);
  /* la vue de la seconde carte tombe sur la première, dessus comme dessous */
  for(const flip of [false,true]){
    js("V.vue={scale:30,ox:12,oy:400,flip:"+flip+"}");
    const [p,r]=js("(()=>{const p=w2s(5,3);let r;cmpVueB(()=>{r=w2s((5-CMP.dx)/CMP.k,(3-CMP.dy)/CMP.k);});return [p,r];})()");
    verifier(pres(p.x,r.x,1e-6)&&pres(p.y,r.y,1e-6),"recalage à l'écran, dessous="+flip);
  }

  /* --- 4 bis. reprendre l'empilage saisi pour un fichier renommé --- */
  bac.F=jeu();js("mdlCharger(Object.assign(grbModele(F,'v2.zip'),{origine:'Gerber'}),'v2.zip')");
  bac.S={"v1.zip":{gap_er:{[js("LT.gap[0].cle")]:4.2}},"autre.zip":{gap_er:{"TOP|L7":4.2}},"v2.zip":{gap_t:{}}};
  js("var profLire=()=>({surFichier:S})");
  const prefs=fs.readFileSync(path.join(RACINE,"visionneuse-ipc2581/js/06-demarrage.js"),"utf8");
  js(["prefLire","prefReprises"].map(f=>prefs.match(new RegExp("^function "+f+"\\([^]*?^}","m"))[0]).join("\n"));
  verifier(js("prefReprises().join()")==="v1.zip","seules les cartes aux mêmes couches se proposent : "+js("prefReprises().join()"));

  /* --- 5. mesurer bord à bord --- */
  js("CMP=null");
  charger({unites:"MILLIMETER",couches:["TOP"],empilage:[{nom:"TOP",seq:1,type:"CONDUCTOR"}],nets:[],arcs:[{c:0,n:-1,w:0.2,s:[22,0],e:[20,2],m:[20,0]}],plans:[],textes:[],
    pistes:[{c:0,n:-1,w:0.2,p:[0,0,10,0]},{c:0,n:-1,w:0.4,p:[0,1,10,1]}],composants:[],
    pads:[{x:5,y:5,ps:"R",r:90},{x:15,y:5,ps:"C"}],padstacks:{R:{pad:2,pads:[{c:"TOP",f:"R",d:2}]},C:{pad:1,pads:[{c:"TOP",f:"C",d:1}]}},
    formes:{R:{t:"RECTCENTER",w:2,h:1},C:{t:"CIRCLE",d:1}},formesuser:{},percages:[{x:15,y:5,d:0.4,p:"PLATED"}],contour:{o:[-5,-5,30,-5,30,10,-5,10]}});
  js("V.vue={scale:40,ox:0,oy:0,flip:false}");     // 8 px = 0,2 mm
  const point=(x,y,a)=>{bac.W={x,y};bac.D=a;return js("mesurePoint(W,D)");};
  const e1=point(4,0.13), e2=point(4.1,0.75,e1);
  verifier(pres(e1.y,0.1)&&e1.quoi==="bord","bord haut de la première piste : "+JSON.stringify(e1));
  verifier(pres(e2.y,0.8)&&pres(e2.x,4)&&e2.quoi==="⟂ bord","perpendiculaire au bord bas de la seconde : isolement 0,7 exact, "+JSON.stringify(e2));
  const e3=point(4.55,5.4);
  verifier(pres(e3.x,4.5)&&e3.quoi==="bord","flanc d'une pastille 2 × 1 tournée de 90° : "+JSON.stringify(e3));
  verifier(point(5.05,5.05).quoi==="centre"&&point(15,5.02).quoi==="centre","le centre reste le centre");
  const e4=point(15.42,5.05,{x:20,y:5});
  verifier(pres(e4.x,15.5)&&pres(e4.y,5)&&e4.quoi==="⟂ bord","point d'une pastille ronde le plus proche du départ : "+JSON.stringify(e4));
  const e5=point(21.5,1.6), e6=point(18,1);
  verifier(pres(Math.hypot(e5.x-20,e5.y),2.1)&&e6.quoi==="","l'arc accroche par son bord, et pas là où il n'existe pas : "+JSON.stringify([e5,e6]));
  verifier(point(12,7).quoi==="","dans le vide, le point reste libre");
  bac.F=jeu();charger(js("grbModele(F,'x')"));
  js("V.vue={scale:33,ox:0,oy:0,flip:false}");
  verifier(pres(point(-0.08,5).x,0)&&pres(point(20.08,5).x,20),"le bord de la carte, pas le flanc du trait qui le dessine");

  /* --- 6. les Gerber de l'éditeur PCB, contre la carte dont ils sortent --- */
  const bundle=path.join(RACINE,"editeur-pcb","dist","pcb.js");
  if(!fs.existsSync(bundle)){ console.log("dist/pcb.js absent : aller-retour avec l'éditeur non lancé."); fin(); }
  require(path.join(RACINE,"commun","test","dom-stub.js")).install({panels:{props:"Propriétés"},canvasId:"board"});
  global.BroadcastChannel=function(){};
  global.BroadcastChannel.prototype.postMessage=global.BroadcastChannel.prototype.close=function(){};
  (0,eval)(fs.readFileSync(bundle,"utf8").replace(/^"use strict";/,"")+"\nglobalThis.__pcb={loadDoc,EXEMPLES,buildFabFiles,gOrigin,ipcRemplir,inPoly,padsWorld,S:()=>S};");
  const P=__pcb;
  for(const i of [0,1]){
    P.loadDoc(P.EXEMPLES[i].build());
    const S=P.S(), o=P.gOrigin(), t0=Date.now();
    bac.F=P.buildFabFiles(null,k=>["cuivre","masque","pate","serigraphie","contour","percage"].includes(k)).files;
    const t1=Date.now(), k=charger(js("grbModele(F,'ex')")), nom="exemple "+i, t2=Date.now();
    verifier(k.empilage.length===S.cu,nom+" : "+S.cu+" cuivres, lus "+k.empilage.length);
    const manque=S.vias.filter(v=>!k.percages.some(h=>Math.hypot(h.x-(v.x-o.x),h.y-(o.y-v.y))<0.002&&pres(h.d,v.drill,0.002)));
    verifier(S.vias.length&&!manque.length,nom+" : "+manque.length+" via(s) sans perçage sur "+S.vias.length);
    const pads=S.fps.flatMap(f=>P.padsWorld(f)), sans=pads.filter(q=>!k.pads.some(h=>Math.hypot(h.x-(q.x-o.x),h.y-(o.y-q.y))<0.002)&&!k.plans.some(g=>{
      bac.A=[g,q.x-o.x,o.y-q.y];return js("mdlPlanContient(A[0],A[1],A[2])");}));
    verifier(pads.length&&!sans.length,nom+" : "+sans.length+" pastille(s) absente(s) sur "+pads.length);
    /* l'IPC-2581 de la même carte, tel que le serveur le lit (écrit par editeur-pcb/test/harness.js) */
    const ipc=path.join(RACINE,"editeur-pcb","dist","essai-ipc2581","exemple-"+i+".modele.json");
    if(fs.existsSync(ipc)){
      charger(JSON.parse(fs.readFileSync(ipc,"utf8")));
      k.origine="Gerber";bac.K=k;
      const d=js("CMP=cmpFaire(K,'gerber')"), autres=d.couches.filter(q=>(q.plus||q.moins)&&!P.S().zones.some(z=>k.empilage[z.l].nom===q.avec));
      verifier(!d.liste.length&&!d.contour&&!autres.length,nom+" : l'IPC-2581 et les Gerber d'une même carte ne diffèrent que par les plans : "+JSON.stringify([d.liste,d.contour,autres]));
      js("CMP=null");charger(k);
    }
    /* chaque zone : le remplissage relu du Gerber et celui de l'export IPC-2581,
       calculé sur la carte, couvrent les mêmes points */
    let points=0, faux=0, x=1;
    const alea=()=>(x=x*16807%2147483647)/2147483647;
    for(const z of S.zones){
      const R=P.ipcRemplir(z).ilots, X=z.pts.map(p=>p.x), Y=z.pts.map(p=>p.y);
      bac.G=k.plans.filter(g=>g.c===k.couches.indexOf(k.empilage[z.l].nom));
      for(let j=0;j<1500;j++){
        const a=Math.min(...X)+alea()*(Math.max(...X)-Math.min(...X)), b=Math.min(...Y)+alea()*(Math.max(...Y)-Math.min(...Y));
        const attendu=R.some(r=>P.inPoly(a,b,r.o)&&!r.t.some(t=>P.inPoly(a,b,t)));
        bac.A=[a-o.x,o.y-b];
        const lu=js("G.some(g=>mdlPlanContient(g,A[0],A[1]))");
        if(!P.inPoly(a,b,z.pts))continue;
        points++; if(attendu!==lu)faux++;
      }
    }
    verifier(!S.zones.length||(points>1000&&faux/points<0.01),nom+" : zones, "+faux+" point(s) sur "+points+" en désaccord");
    console.log(nom+" : "+S.vias.length+" vias, "+pads.length+" pastilles, "+S.zones.length+" zones, "+faux+"/"+points+" points en désaccord ; lecture "+(t2-t1)+" ms ; "+(k.avertissements.join(" ; ")||"aucune remarque"));
  }
  fin();
})().catch(e=>{console.error("ÉCHEC : "+(e&&e.stack||e));process.exit(1);});
function fin(){ console.log("banc-gerber : OK ("+n+" vérifications)"); process.exit(0); }   // les minuteries de l'éditeur garderaient Node en vie
