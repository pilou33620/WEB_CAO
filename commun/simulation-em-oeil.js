/* =============================================================================
   commun/simulation-em-oeil.js
   Simulation EM, famille SI — le diagramme de l'œil.

   Découpé de commun/simulation-em.js, dont l'en-tête donne la liste des
   fichiers et leur ordre de chargement : scripts globaux, même portée.
   ============================================================================= */
"use strict";

/* ==========================================================================
   DIAGRAMME DE L'ŒIL
   --------------------------------------------------------------------------
   La liaison vue par le récepteur, bit après bit, et le gabarit du protocole.
   Le calcul est au serveur (`/api/oeil`, `rust/oeil`) : la sélection part
   EXACTEMENT comme sous « Impédance » — ou comme sous « Z différentielle » pour
   une paire —, le serveur la cascade sur une grille fine, la ferme sur
   l'émetteur et le récepteur, et rend l'œil PRBS, l'œil pire cas et le
   contrôle du gabarit. Ce panneau ne fait que saisir et dessiner.

   LES GABARITS VIENNENT DU SERVEUR (GET /api/oeil) et ne sont pas recopiés
   ici : un gabarit corrigé dans `oeil` l'est dans les deux outils. Chacun
   porte sa FIABILITÉ — les normes sont payantes, et une valeur qui n'a pas pu
   être recoupée le dit à l'écran, à côté du verdict.
   ========================================================================== */
const SIM_OEIL_ROUTE="/api/oeil";
const SIM_OEIL={
  gabarits:null, gabErr:"", charge:false,
  gab:"",
  /* TOUT EN UNITÉS SI, comme le reste du panneau : bit/s, secondes, volts,
     ohms, farads. `u` ne dit que dans quoi on les écrit. `rl` à 0 veut dire
     « haute impédance ». */
  saisie:{mode:"simple", debit:100e6, tr:1e-9, vh:3.3, vb:0, rs:40, rl:0,
          cl:5e-12, motif:"prbs7", egaliseur:true, ffe:"", dfe:0,
          setup:0, hold:0,
          /* LA GIGUE, LE BRUIT, LA DIAPHONIE : à zéro, rien ne part et l'œil
             est celui d'avant. rj en s rms, dj en s crête à crête, bruit en
             V rms. */
          rj:0, dj:0, bruit:0, ber:1e-12, xt:false, xtSens:"inconnu",
          /* LE BOÎTIER ET LA PAIRE (œil 2.1.0) : le boîtier IBIS compté
             (par défaut), le retard du brin inverse en s (0 : celui de
             [Diff Pin]), l'impédance de mode commun du récepteur (0 :
             flottante), et le réglage de l'égaliseur d'après le .ami. */
          boitier:true, decN:0, rmc:0, amiRegler:false,
          /* LES CONDENSATEURS DE LIAISON (œil 2.3.0) : C par brin en F (0 :
             aucun, rien ne part), boîtier CMS (son ESL par défaut), ESL en
             H (−1 : celle du boîtier), ESR en Ω, côté émetteur ou
             récepteur. */
          acC:0, acBoitier:"", acEsl:-1, acEsr:0, acPos:"emetteur"},
  /* LES FICHIERS IBIS, lus dans la page et envoyés EN TEXTE avec la
     requête : le serveur ne garde rien. {fichier, texte, modeles, modele,
     coin, broches, paires, broche, amiAttendu, ami {fichier, texte}}, ou
     null. */
  ibis:{em:null, rx:null},
  u:{debit:"Mb/s", tr:"ns"},
  res:null, err:"", occupe:false, doc:null, notes:[]
};
const SIM_OEIL_BERS=[1e-6,1e-9,1e-12,1e-15];
const SIM_OEIL_SENS=[
  {cle:"inconnu", nom:"sens inconnu (le pire)"},
  {cle:"meme", nom:"même sens (FEXT)"},
  {cle:"oppose", nom:"sens opposé (NEXT)"}];
const SIM_OEIL_UNITES_DEBIT=[{cle:"Mb/s",f:1e6},{cle:"Gb/s",f:1e9}];
/* Les boîtiers CMS des condensateurs de liaison : le serveur connaît leur
   ESL montée (`oeil.ESL_BOITIERS`) ; ici seulement la liste. */
const SIM_OEIL_BOITIERS_AC=["0201","0402","0603","0805","1206"];
const SIM_OEIL_POS_AC=[
  {cle:"emetteur", nom:"côté émetteur"},
  {cle:"recepteur", nom:"côté récepteur"}];
const SIM_OEIL_FIAB={
  norme:{nom:"lu dans la norme", cls:"simBadgeOk"},
  corrobore:{nom:"recoupé", cls:"simBadgeOk"},
  a_verifier:{nom:"à vérifier", cls:"simBadgeAlerte"},
  derive:{nom:"dérivé", cls:"simBadgeDerive"}
};

function simOeilGabarit(){
  return (SIM_OEIL.gabarits||[]).find(g=>g.id===SIM_OEIL.gab)||null;
}
function simOeilMode(){
  return SIM_OEIL.saisie.mode==="diff"?"diff":"simple";
}
function simOeilUDebit(){
  return SIM_OEIL_UNITES_DEBIT.find(u=>u.cle===SIM_OEIL.u.debit)||SIM_OEIL_UNITES_DEBIT[0];
}
function simOeilUTr(){
  return SIM_UNITES_TR.find(u=>u.cle===SIM_OEIL.u.tr)||SIM_UNITES_TR[1];
}

/* La liste des gabarits, une fois par serveur. Un serveur d'avant l'œil
   répond 404 : on le dit, plutôt que de laisser une liste vide. */
async function simOeilCharger(){
  if(SIM_OEIL.gabarits||SIM_OEIL.charge)return;
  SIM_OEIL.charge=true; SIM_OEIL.gabErr="";
  try{
    await simConnecter();
    const rep=await fetch(SIM_BASE+SIM_OEIL_ROUTE,{headers:{Accept:"application/json"}});
    if(rep.status===404)
      throw new Error("Ce serveur ne connaît pas le diagramme de l'œil : "+
        "relancez « demarrer_WEB_CAO » depuis une version à jour du dépôt.");
    const j=await rep.json();
    if(!j||!j.dispo)throw new Error((j&&j.detail)||"Diagramme de l'œil indisponible.");
    SIM_OEIL.gabarits=j.gabarits||[];
  }catch(e){
    SIM_OEIL.gabErr=e.message||String(e);
  }finally{
    SIM_OEIL.charge=false;
    if(SIM.analyse==="oeil")simPoser();
  }
}

/* CHOISIR UN GABARIT REMPLIT LES RÉGLAGES : débit, front, émetteur,
   récepteur, égaliseur et fenêtre setup/hold du protocole. Ils restent
   modifiables — c'est un point de départ, pas un verrou. */
function simOeilAppliquerGabarit(id){
  SIM_OEIL.gab=id||"";
  SIM_OEIL.res=null; SIM_OEIL.err="";
  const g=simOeilGabarit();
  if(!g)return;
  const s=SIM_OEIL.saisie, em=g.emetteur||{}, rc=g.recepteur||{};
  s.mode=g.mode==="diff"?"diff":"simple";
  s.debit=g.debit; s.tr=em.tr||0;
  s.vh=em.v_haut; s.vb=em.v_bas; s.rs=em.r_source;
  s.rl=rc.r_charge||0; s.cl=rc.c_charge||0;
  s.ffe=(em.ffe&&em.ffe.length>1)?em.ffe.map(c=>simNbLibre(c)).join("  "):"";
  s.dfe=((g.egaliseur||{}).dfe||{}).prises||0;
  s.egaliseur=true;
  s.setup=g.setup||0; s.hold=g.hold||0;
  s.ber=g.ber||1e-12;
  SIM_OEIL.u.debit=g.debit>=1e9?"Gb/s":"Mb/s";
  SIM_OEIL.u.tr=(em.tr||0)<1e-9?"ps":"ns";
}

function simOeilSelectGabarit(){
  let h='<select id="simOeilGab" class="simUSel" title="Le protocole : il fixe le gabarit et pré-remplit les réglages">'+
        '<option value="">Aucun gabarit — œil libre</option>';
  const fams=[];
  for(const g of (SIM_OEIL.gabarits||[]))if(fams.indexOf(g.famille)<0)fams.push(g.famille);
  for(const f of fams){
    h+='<optgroup label="'+esc(f)+'">';
    for(const g of SIM_OEIL.gabarits.filter(x=>x.famille===f))
      h+='<option value="'+esc(g.id)+'"'+(g.id===SIM_OEIL.gab?" selected":"")+">"+
         esc(g.nom)+"</option>";
    h+="</optgroup>";
  }
  return h+"</select>";
}
function simOeilBadge(fiab){
  const f=SIM_OEIL_FIAB[fiab];
  return f?'<span class="simBadge '+f.cls+'">'+esc(f.nom)+"</span>":"";
}
function simOeilChampU(id,liste,cle,quoi){
  let h='<select class="simU simUSel" id="'+id+'" title="Unité '+esc(quoi)+'">';
  for(const u of liste)
    h+='<option value="'+u.cle+'"'+(u.cle===cle?" selected":"")+">"+u.cle+"</option>";
  return h+"</select>";
}

function simCorpsOeil(){
  /* PENDANT LE CHARGEMENT DES GABARITS, LE PANNEAU EST COMPLET : on peut
     calculer un œil libre sans attendre la liste, et la rangée qui lance doit
     survivre au repli comme sous les autres onglets. */
  const g=simOeilGabarit();
  const seuils=g&&g.masque&&g.masque.type==="seuils";
  const aEg=g&&g.egaliseur;
  let h='<div class="pnl-bar simRefBar" id="simRefBar"></div>';
  if(SIM_OEIL.gabErr)
    h+='<div class="pnl-bar"><span class="simErr">'+esc(SIM_OEIL.gabErr)+"</span></div>";
  else if(!SIM_OEIL.gabarits)
    h+='<div class="pnl-bar"><span class="simNote">Chargement des gabarits depuis le serveur…</span></div>';
  h+='<div class="pnl-bar">'+
       '<span class="pnl-lbl">Protocole</span>'+simOeilSelectGabarit()+
       (g?" "+simOeilBadge(g.fiabilite):"")+
     "</div>";
  if(g)
    h+='<div class="pnl-bar"><span class="simNote">· '+esc(g.lieu)+
       (g.note?"<br>· "+esc(g.note):"")+"</span></div>";
  h+='<div class="pnl-bar">'+
       '<span class="pnl-lbl">Mode</span>'+
       '<select id="simOeilMode" class="simUSel" title="Simple : une piste contre la masse. Différentiel : les deux pistes d\'une paire.">'+
         '<option value="simple"'+(simOeilMode()==="simple"?" selected":"")+">simple</option>"+
         '<option value="diff"'+(simOeilMode()==="diff"?" selected":"")+">différentiel</option>"+
       "</select>"+
       '<span class="pnl-lbl">Motif</span>'+
       '<select id="simOeilMotif" class="simUSel" title="Séquence pseudo-aléatoire émise. PRBS7 (127 bits) suffit pour la plupart des liaisons ; PRBS15 fait apparaître les longues suites de bits identiques.">'+
         ["prbs7","prbs9","prbs15"].map(m=>'<option value="'+m+'"'+(SIM_OEIL.saisie.motif===m?" selected":"")+">"+m.toUpperCase()+"</option>").join("")+
       "</select>"+
     "</div>";
  if(simOeilMode()==="diff")h+=simDiffPistesHtml();
  h+='<div class="pnl-bar simBarF">'+
       '<span class="pnl-lbl">Débit</span>'+
       simChamp("simOeilDebit","Débit de la liaison, par fil (par paire en différentiel)")+
       simOeilChampU("simOeilDebitU",SIM_OEIL_UNITES_DEBIT,SIM_OEIL.u.debit,"du débit")+
       '<span class="pnl-lbl">Front</span>'+
       simChamp("simOeilTr","Temps de montée 10–90 % à la sortie de l'émetteur. Vide : 30 % de l'UI.")+
       simOeilChampU("simOeilTrU",SIM_UNITES_TR,SIM_OEIL.u.tr,"du temps de montée")+
     "</div>"+
     '<div class="pnl-bar simBarF">'+
       '<span class="pnl-lbl">Émetteur</span>'+
       simChamp("simOeilVh","Niveau haut À VIDE du générateur (V). En différentiel : la tension différentielle à vide d'un « 1 ».")+
       '<span class="simU">V</span><span class="simSep">/</span>'+
       simChamp("simOeilVb","Niveau bas À VIDE du générateur (V)")+
       '<span class="simU">V</span>'+
       '<span class="pnl-lbl">R<sub>s</sub></span>'+
       simChamp("simOeilRs","Résistance de sortie de l'émetteur (différentielle en mode différentiel)")+
       '<span class="simU">Ω</span>'+
       '<span class="simU" id="simOeilAmpl">—</span>'+
     "</div>"+
     '<div class="pnl-bar simBarF">'+
       '<span class="pnl-lbl">Récepteur</span>'+
       '<span class="pnl-lbl">R<sub>L</sub></span>'+
       simChamp("simOeilRl","Terminaison du récepteur. Vide ou 0 : haute impédance (entrée CMOS).")+
       '<span class="simU">Ω</span>'+
       '<span class="pnl-lbl">C<sub>L</sub></span>'+
       simChamp("simOeilCl","Capacité de la broche d'entrée")+
       '<span class="simU">pF</span>'+
     "</div>"+
     '<div class="pnl-bar simBarF">'+
       '<span class="pnl-lbl">FFE</span>'+
       '<input id="simOeilFfe" type="text" spellcheck="false" class="simChamp simTxt" placeholder="aucune" title="Pré-accentuation de l\'émetteur : les coefficients dans l\'ordre (pré-curseur, principal, post-curseurs), séparés par des espaces. Ex. « 0,834 -0,166 » pour −3,5 dB de désaccentuation. Le principal est le plus grand en valeur absolue.">'+
       '<span class="pnl-lbl">DFE</span>'+
       simChamp("simOeilDfe","Nombre de prises du DFE du récepteur (0 à 8)")+
       '<span class="simU">prise(s)</span>'+
       (aEg?simXtCase("simOeilEg","égaliseur de référence",
          "Applique le CTLE (et le DFE) de référence du protocole : c'est après lui que le gabarit officiel se juge."):"")+
     "</div>";
  if(seuils)
    h+='<div class="pnl-bar simBarF">'+
         '<span class="pnl-lbl">Setup</span>'+
         simChamp("simOeilSetup","Temps de setup du récepteur, avant l'échantillonnage (fiche du composant)")+
         '<span class="simU">ns</span>'+
         '<span class="pnl-lbl">Hold</span>'+
         simChamp("simOeilHold","Temps de hold du récepteur, après l'échantillonnage")+
         '<span class="simU">ns</span>'+
       "</div>";
  h+=simOeilCorpsStat()+simOeilCorpsAc()+simOeilCorpsIbis();
  h+='<div class="pnl-bar simBarFixe">'+
       '<button class="tb mini on" id="simOeilGo" title="Calculer l\'œil de la sélection">▶ Calculer</button>'+
       '<button class="tb mini" id="simOeilCsv" title="Les mesures, l\'œil pire cas et la réponse à un bit">.csv</button>'+
     "</div>";
  return h;
}

/* LA GIGUE, LE BRUIT ET LA DIAPHONIE. Tout à zéro, rien ne part : l'œil
   reste celui de la superposition et du pire cas. Dès qu'une valeur est
   saisie, le serveur ajoute l'œil STATISTIQUE — contours de taux d'erreur
   et baignoire —, et c'est sur le contour du taux visé que le gabarit se
   juge aussi. */
function simOeilCorpsStat(){
  const s=SIM_OEIL.saisie;
  return '<div class="pnl-bar simBarF">'+
      '<span class="pnl-lbl">Gigue</span>'+
      '<span class="pnl-lbl">RJ</span>'+
      simChamp("simOeilRj","Gigue aléatoire de l'émetteur, écart-type (ps rms). Gaussienne : c'est elle qui ferme l'œil à mesure que le taux d'erreur visé descend.")+
      '<span class="simU">ps rms</span>'+
      '<span class="pnl-lbl">DJ</span>'+
      simChamp("simOeilDj","Gigue déterministe, crête à crête (ps), en double Dirac : la gigue bornée de l'émetteur (DCD, gigue périodique) que l'interférence entre bits ne compte pas déjà.")+
      '<span class="simU">ps c-c</span>'+
      '<span class="pnl-lbl">Bruit</span>'+
      simChamp("simOeilBruit","Bruit gaussien du récepteur, ramené à l'échantillonneur (mV rms).")+
      '<span class="simU">mV rms</span>'+
      '<span class="pnl-lbl">BER</span>'+
      '<select id="simOeilBer" class="simUSel" title="Taux d\'erreur visé : le contour sur lequel le gabarit se juge (10⁻¹² pour PCIe et SATA).">'+
        SIM_OEIL_BERS.map(b=>'<option value="'+b+'"'+(Math.abs(Math.log10(b)-Math.log10(s.ber))<0.01?" selected":"")+">"+simOeilBer(b)+"</option>").join("")+
      "</select>"+
    "</div>"+
    '<div class="pnl-bar simBarF">'+
      '<span class="pnl-lbl">Diaphonie</span>'+
      simXtCase("simOeilXt","voisines de la sélection",
        "Chaque voisine qui longe la piste sur sa couche devient un agresseur borné : son NEXT ou son FEXT (niveau 2 de l'onglet Crosstalk) fois l'excursion de la victime, ajouté au pire cas et à l'œil statistique.")+
      '<select id="simOeilXtSens" class="simUSel" title="Le sens dans lequel les voisines émettent : même sens que la victime, c\'est leur FEXT qui arrive au récepteur ; sens opposé, leur NEXT.">'+
        SIM_OEIL_SENS.map(x=>'<option value="'+x.cle+'"'+(s.xtSens===x.cle?" selected":"")+">"+esc(x.nom)+"</option>").join("")+
      "</select>"+
    "</div>";
}
/* LES CONDENSATEURS DE LIAISON (couplage AC). Vide, rien ne part et l'œil
   est celui d'avant. Saisis, le serveur pose un condensateur en série sur
   chaque brin (ESR, ESL du boîtier, C) côté émetteur ou récepteur : coupure
   basse, et droop sur les longues suites de bits — que le pire cas compte
   sur toute sa mémoire. */
function simOeilCorpsAc(){
  const s=SIM_OEIL.saisie;
  return '<div class="pnl-bar simBarF">'+
      '<span class="pnl-lbl">Liaison</span>'+
      '<span class="pnl-lbl">C</span>'+
      simChamp("simOeilAcC","Condensateur de liaison en série sur chaque brin (nF). Vide : aucun — l'émetteur attaque la piste en continu.")+
      '<span class="simU">nF</span>'+
      '<select id="simOeilAcBoitier" class="simUSel" title="Boîtier CMS du condensateur : fixe son inductance série (ESL) par défaut, de 0,25 nH (0201) à 1 nH (1206).">'+
        '<option value=""'+(s.acBoitier?"":" selected")+'>boîtier…</option>'+
        SIM_OEIL_BOITIERS_AC.map(b=>'<option value="'+b+'"'+(s.acBoitier===b?" selected":"")+">"+b+"</option>").join("")+
      "</select>"+
      '<span class="pnl-lbl">ESL</span>'+
      simChamp("simOeilAcEsl","Inductance série du condensateur monté (nH). Vide : celle du boîtier choisi, 0 sans boîtier.")+
      '<span class="simU">nH</span>'+
      '<span class="pnl-lbl">ESR</span>'+
      simChamp("simOeilAcEsr","Résistance série du condensateur (Ω). Vide : 0.")+
      '<span class="simU">Ω</span>'+
      '<select id="simOeilAcPos" class="simUSel" title="Où les condensateurs sont posés : entre l\'émetteur (et son boîtier) et la piste, ou entre la piste et le récepteur.">'+
        SIM_OEIL_POS_AC.map(x=>'<option value="'+x.cle+'"'+(s.acPos===x.cle?" selected":"")+">"+esc(x.nom)+"</option>").join("")+
      "</select>"+
    "</div>";
}
/* 10⁻¹² plutôt que 1e-12 : c'est ainsi qu'une norme l'écrit. */
function simOeilBer(b){
  if(!(b>0))return "—";
  const e=Math.round(Math.log10(b)), sup="⁰¹²³⁴⁵⁶⁷⁸⁹";
  const ch=String(Math.abs(e)).split("").map(c=>sup[+c]).join("");
  return "10"+(e<0?"⁻":"")+ch;
}

/* LES MODÈLES IBIS. Le fichier est lu ICI (FileReader), sa liste de [Model]
   tirée d'une lecture légère pour le menu, et le texte entier part avec la
   requête : c'est le serveur (`rust/ibis`) qui le lit pour de bon et
   qui refuse, avec la ligne fautive, ce qu'il ne comprend pas. */
function simOeilIbisModeles(txt){
  const out=[];
  let cour=null;
  for(const brute of String(txt||"").split(/\r?\n/)){
    const l=brute.replace(/\|.*$/,"").trim();
    const m=/^\[model\]\s+(\S+)/i.exec(l);
    if(m){cour={nom:m[1], type:""}; out.push(cour); continue;}
    if(/^\[/.test(l)&&!/^\[(pullup|pulldown|gnd clamp|power clamp|ramp|rising waveform|falling waveform|voltage range|pullup reference|pulldown reference|power clamp reference|gnd clamp reference)/i.test(l))
      cour=null;
    const t=/^model_type\s+(\S+)/i.exec(l);
    if(t&&cour)cour.type=t[1];
  }
  return out;
}
/* LES BROCHES ET LES PAIRES, pour les menus : [Pin] (nom, signal, modèle) et
   [Diff Pin] (broche, inverse, vdiff, tdelay typ), et si un [Model] renvoie
   à un modèle AMI. Lecture légère, comme celle des [Model] : le serveur
   relit tout, boîtier compris. */
function simOeilIbisBroches(txt){
  const broches=[], paires=[];
  let sec="", ami=false;
  const amiLibs=[];
  for(const brute of String(txt||"").split(/\r?\n/)){
    const l=brute.replace(/\|.*$/,"").trim();
    if(!l)continue;
    const k=/^\[([^\]]+)\]/.exec(l);
    if(k){
      sec=k[1].toLowerCase().replace(/[\s_]+/g," ").trim();
      if(sec==="algorithmic model")ami=true;
      continue;
    }
    const c=l.split(/\s+/);
    if(sec==="pin"&&c.length>=3)broches.push({nom:c[0], signal:c[1], modele:c[2]});
    else if(sec==="diff pin"&&c.length>=2)
      paires.push({broche:c[0], inverse:c[1], vdiff:c[2]||"", tdelay:c[3]||""});
    /* « Executable <plateforme> <bibliothèque> <.ami> » : le nom de la
       bibliothèque, pour aider à la désigner (œil 2.3.0) */
    else if(sec==="algorithmic model"&&/^executable$/i.test(c[0])&&c.length>=4)
      amiLibs.push({plateforme:c[1], bibliotheque:c[2], ami:c[3]});
  }
  return {broches, paires, ami, amiLibs};
}
/* Les broches qui ont un tampon : ni alimentation ni broche libre. */
function simOeilBrochesSignal(f){
  return ((f&&f.broches)||[]).filter(b=>!/^(POWER|GND|NC|NA)$/i.test(b.modele));
}
/* La broche choisie, si elle vaut pour le mode : en différentiel, celle d'une
   paire de [Diff Pin] ; sinon, une broche de signal. */
function simOeilBrocheValide(f){
  if(!f||!f.broche)return "";
  if(simOeilMode()==="diff")
    return ((f.paires||[]).some(p=>p.broche===f.broche))?f.broche:"";
  return simOeilBrochesSignal(f).some(b=>b.nom===f.broche)?f.broche:"";
}
function simOeilAmiCharge(){
  return !!((SIM_OEIL.ibis.em&&SIM_OEIL.ibis.em.ami)||(SIM_OEIL.ibis.rx&&SIM_OEIL.ibis.rx.ami));
}
function simOeilCorpsIbis(){
  const ligne=(cle,role)=>{
    const f=SIM_OEIL.ibis[cle], enDiff=simOeilMode()==="diff";
    let h='<span class="pnl-lbl">'+role+'</span>';
    if(!f)
      return h+'<button class="tb mini" id="simOeilIbis_'+cle+'" title="Charger un fichier .ibs : le tampon '+
        (cle==="em"?"émetteur remplace le générateur de Thévenin":"récepteur apporte sa capacité C_comp et ses diodes")+
        '">fichier .ibs…</button>';
    h+='<span class="simU" title="'+esc(f.fichier)+'">'+esc(f.fichier)+"</span>"+
       '<select id="simOeilIbisMod_'+cle+'" class="simUSel" title="Le [Model] du fichier">'+
       f.modeles.map(m=>'<option value="'+esc(m.nom)+'"'+(m.nom===f.modele?" selected":"")+">"+
         esc(m.nom)+(m.type?" ("+esc(m.type)+")":"")+"</option>").join("")+
       "</select>"+
       '<select id="simOeilIbisCoin_'+cle+'" class="simUSel" title="Le coin du modèle : typ, min (faible, lent), max (fort, rapide). Le C_comp du coin lent est le plus grand des deux écrits.">'+
       ["typ","min","max"].map(c=>'<option value="'+c+'"'+(c===f.coin?" selected":"")+">"+c+"</option>").join("")+
       "</select>";
    /* LE BRIN INVERSE (œil 2.2.0) : son modèle et son coin, quand ils ne
       sont pas ceux du brin direct. « = P » ne part pas : le serveur prend
       alors ceux du brin direct — ou, avec une paire de [Diff Pin], le
       modèle de la broche inverse. */
    if(enDiff)
      h+='<select id="simOeilIbisModN_'+cle+'" class="simUSel" title="Le [Model] du brin inverse (N). « = P » : celui du brin direct, ou celui de la broche inverse d\'une paire de [Diff Pin] — un modèle choisi ici ne la remplace que dans son [Model Selector].">'+
         '<option value=""'+(f.modeleN?"":" selected")+">N : = P</option>"+
         f.modeles.map(m=>'<option value="'+esc(m.nom)+'"'+(m.nom===f.modeleN?" selected":"")+">N : "+
           esc(m.nom)+"</option>").join("")+
         "</select>"+
         '<select id="simOeilIbisCoinN_'+cle+'" class="simUSel" title="Le coin du brin inverse (N) : un brin rapide contre un brin lent fait du mode commun. « = P » : celui du brin direct.">'+
         '<option value=""'+(f.coinN?"":" selected")+">coin N : = P</option>"+
         ["typ","min","max"].map(c=>'<option value="'+c+'"'+(c===f.coinN?" selected":"")+">coin N : "+c+"</option>").join("")+
         "</select>";
    h+='<button class="simBtnClear" id="simOeilIbisX_'+cle+'" title="Retirer le modèle IBIS">✕</button>';
    /* LA BROCHE : son modèle et son boîtier ([Pin]) ; en différentiel, la
       paire de [Diff Pin], chaque brin avec sa broche et le tdelay. */
    const diff=simOeilMode()==="diff", choix=simOeilBrocheValide(f);
    const opts=diff?(f.paires||[]).map(p=>({v:p.broche, t:p.broche+"/"+p.inverse+
                                            (p.tdelay&&!/^NA$/i.test(p.tdelay)?" (tdelay "+p.tdelay+")":"")})):
                    simOeilBrochesSignal(f).map(b=>({v:b.nom, t:b.nom+" "+b.signal+" ("+b.modele+")"}));
    if(opts.length)
      h+='<select id="simOeilIbisBroche_'+cle+'" class="simUSel" title="'+
         (diff?"La paire de [Diff Pin] : chaque brin prend le modèle et le boîtier de sa broche, le brin direct est retardé de tdelay sur le brin inverse (colonne du coin), comme le veut la norme IBIS. « boîtier moyen » : les deux brins du modèle choisi, sans décalage.":
               "La broche ([Pin]) : son modèle et son boîtier R/L/C_pin. « boîtier moyen » : le [Package] du composant.")+'">'+
         '<option value=""'+(choix?"":" selected")+">"+(diff?"paire…":"broche…")+" (boîtier moyen)</option>"+
         opts.map(o=>'<option value="'+esc(o.v)+'"'+(o.v===choix?" selected":"")+">"+esc(o.t)+"</option>").join("")+
         "</select>";
    /* L'AMI : le .ami se lit et se montre ; la bibliothèque (œil 2.3.0)
       s'exécute seulement si l'on la DÉSIGNE, par son chemin dans la LIB ou
       le projet du serveur — jamais depuis le navigateur ni une URL. */
    if(f.ami){
      const libs=(f.amiLibs||[]).map(x=>x.plateforme+" : "+x.bibliotheque).join(" ; ");
      h+='<span class="simU" title="Fichier .ami lu (paramètres)">AMI '+esc(f.ami.fichier)+"</span>"+
         '<button class="simBtnClear" id="simOeilAmiX_'+cle+'" title="Retirer le fichier .ami">✕</button>'+
         '<input id="simOeilAmiLib_'+cle+'" type="text" spellcheck="false" class="simChamp simTxt" placeholder="bibliothèque .so/.dll (chemin dans la LIB)" value="'+esc(f.ami.bibliotheque||"")+'" title="Pour EXÉCUTER le modèle AMI : le chemin de sa bibliothèque (.so sous Linux, .dll sous Windows), relatif à la LIB ou à un dossier de projets du serveur. Vide : le modèle n\'est pas exécuté, l\'égaliseur de référence sert. La bibliothèque tourne dans un processus à part, mais avec les droits du serveur (fichiers, réseau) : n\'en désignez que de source sûre.'+(libs?" Le .ibs déclare : "+esc(libs):"")+'">'+
         '<input id="simOeilAmiPar_'+cle+'" type="text" spellcheck="false" class="simChamp simTxt" placeholder="paramètres : nom=valeur …" value="'+esc(f.ami.parametres||"")+'" title="Surcharges des paramètres In/InOut passés au modèle (AMI_parameters_in), « nom=valeur » séparés par des espaces, le nom étant celui de la feuille ou son chemin (TX_FFE/Tap/-1=-0.1). Vide : les valeurs par défaut du .ami.">';
    }
    else if(f.amiAttendu)
      h+='<button class="tb mini" id="simOeilAmi_'+cle+'" title="Le modèle déclare un [Algorithmic Model] : chargez son fichier .ami pour en lire les paramètres (FFE, DFE, CTLE, gigue), puis désignez sa bibliothèque pour l\'exécuter.">fichier .ami…</button>';
    return h;
  };
  const s=SIM_OEIL.saisie, diff=simOeilMode()==="diff";
  const unFichier=!!(SIM_OEIL.ibis.em||SIM_OEIL.ibis.rx);
  let h='<div class="pnl-bar simBarF">'+
      '<span class="pnl-lbl">IBIS</span>'+ligne("em","émetteur")+ligne("rx","récepteur")+
    "</div>";
  if(unFichier||diff){
    h+='<div class="pnl-bar simBarF">';
    if(unFichier)
      h+=simXtCase("simOeilBoitier","boîtier",
           "Compte le boîtier IBIS de chaque bout : R_pkg et L_pkg en série, C_pkg à la broche ([Package], [Pin] par broche, ou un [Package Model] : sa diagonale, ses sections en lignes, et en différentiel les mutuelles entre les deux broches de la paire).")+
         simXtCase("simOeilVoisins","voisines",
           "Compte aussi les mutuelles du [Package Model] vers les broches VOISINES : au repos, fermées sur 50 Ω aux deux bouts (alimentations et masses en court-circuit, NC ouvertes), puis éliminées du réseau. Décochée : seules les mutuelles de la paire comptent, comme avant.");
    if(diff)
      h+='<span class="pnl-lbl">Décalage N</span>'+
         simChamp("simOeilDecN","Retard du brin inverse sur le brin direct (ps). Négatif : en avance. Vide : l'opposé du tdelay de [Diff Pin], qui est, lui, le retard du brin direct sur l'inverse. Les deux brins sont alors simulés chacun avec son tampon, et le mode commun qui en sort est rendu.")+
         '<span class="simU">ps</span>'+
         '<span class="pnl-lbl">Z<sub>MC</sub></span>'+
         simChamp("simOeilRmc","Impédance de mode commun de la terminaison du récepteur (prise médiane), V_cm / I_cm. Vide : flottante.")+
         '<span class="simU">Ω</span>';
    if(simOeilAmiCharge())
      h+=simXtCase("simOeilAmiRegler","régler l'égaliseur d'après l'AMI",
           "Applique à l'égaliseur de référence (FFE, DFE, CTLE) et à la gigue ce que les paramètres lisibles du .ami proposent. Le modèle AMI lui-même ne s'exécute que si vous désignez sa bibliothèque.");
    h+="</div>";
  }
  return h+
    '<input type="file" id="simOeilIbisFichier" style="display:none" accept=".ibs,.ibis,.txt">'+
    '<input type="file" id="simOeilAmiFichier" style="display:none" accept=".ami,.txt">';
}

function simOeilEcrire(){
  const s=SIM_OEIL.saisie, pose=(id,v)=>{const e=simEl(id);if(e)e.value=v;};
  pose("simOeilDebit",simNbLibre(s.debit/simOeilUDebit().f));
  pose("simOeilTr",s.tr>0?simNbLibre(s.tr/simOeilUTr().f):"");
  pose("simOeilVh",simNbLibre(s.vh));
  pose("simOeilVb",simNbLibre(s.vb));
  pose("simOeilRs",simNbLibre(s.rs));
  pose("simOeilRl",s.rl>0?simNbLibre(s.rl):"");
  pose("simOeilCl",simNbLibre(s.cl*1e12));
  pose("simOeilFfe",s.ffe||"");
  pose("simOeilDfe",String(s.dfe||0));
  pose("simOeilSetup",simNbLibre(s.setup*1e9));
  pose("simOeilHold",simNbLibre(s.hold*1e9));
  pose("simOeilRj",s.rj>0?simNbLibre(s.rj*1e12):"");
  pose("simOeilDj",s.dj>0?simNbLibre(s.dj*1e12):"");
  pose("simOeilBruit",s.bruit>0?simNbLibre(s.bruit*1e3):"");
  const xt=simEl("simOeilXt");
  if(xt)xt.checked=!!s.xt;
  const eg=simEl("simOeilEg");
  if(eg)eg.checked=!!s.egaliseur;
  pose("simOeilDecN",s.decN?simNbLibre(s.decN*1e12):"");
  pose("simOeilRmc",s.rmc>0?simNbLibre(s.rmc):"");
  pose("simOeilAcC",s.acC>0?simNbLibre(s.acC*1e9):"");
  pose("simOeilAcEsl",s.acEsl>=0?simNbLibre(s.acEsl*1e9):"");
  pose("simOeilAcEsr",s.acEsr>0?simNbLibre(s.acEsr):"");
  const bt=simEl("simOeilBoitier");
  if(bt)bt.checked=s.boitier!==false;
  const bv=simEl("simOeilVoisins");
  if(bv)bv.checked=s.voisins!==false;
  const ar=simEl("simOeilAmiRegler");
  if(ar)ar.checked=!!s.amiRegler;
  simOeilAmplitude();
}
function simOeilLire(){
  const s=SIM_OEIL.saisie;
  const lu=(id,defaut,mini)=>{
    const el=simEl(id);
    if(!el)return defaut;
    const txt=String(el.value).trim();
    if(!txt)return null;
    const v=simLireNb(txt);
    return (isFinite(v)&&v>=(mini==null?-1e9:mini))?v:defaut;
  };
  const d=lu("simOeilDebit",s.debit/simOeilUDebit().f,0);
  if(d!=null)s.debit=d*simOeilUDebit().f;
  const tr=lu("simOeilTr",s.tr/simOeilUTr().f,0);
  s.tr=tr==null?0:tr*simOeilUTr().f;
  const vh=lu("simOeilVh",s.vh); if(vh!=null)s.vh=vh;
  const vb=lu("simOeilVb",s.vb); if(vb!=null)s.vb=vb;
  const rs=lu("simOeilRs",s.rs,0); if(rs!=null)s.rs=rs;
  const rl=lu("simOeilRl",s.rl,0); s.rl=rl==null?0:rl;
  const cl=lu("simOeilCl",s.cl*1e12,0); s.cl=cl==null?0:cl*1e-12;
  const ffe=simEl("simOeilFfe"); if(ffe)s.ffe=String(ffe.value).trim();
  const dfe=lu("simOeilDfe",s.dfe,0); s.dfe=dfe==null?0:Math.min(8,Math.round(dfe));
  const su=lu("simOeilSetup",s.setup*1e9,0); if(simEl("simOeilSetup"))s.setup=su==null?0:su*1e-9;
  const ho=lu("simOeilHold",s.hold*1e9,0); if(simEl("simOeilHold"))s.hold=ho==null?0:ho*1e-9;
  const eg=simEl("simOeilEg"); if(eg)s.egaliseur=!!eg.checked;
  const rj=lu("simOeilRj",s.rj*1e12,0); s.rj=rj==null?0:rj*1e-12;
  const dj=lu("simOeilDj",s.dj*1e12,0); s.dj=dj==null?0:dj*1e-12;
  const br=lu("simOeilBruit",s.bruit*1e3,0); s.bruit=br==null?0:br*1e-3;
  const ber=simEl("simOeilBer"); if(ber)s.ber=parseFloat(ber.value)||1e-12;
  const xt=simEl("simOeilXt"); if(xt)s.xt=!!xt.checked;
  const sens=simEl("simOeilXtSens"); if(sens)s.xtSens=sens.value;
  if(simEl("simOeilDecN")){const d=lu("simOeilDecN",s.decN*1e12); s.decN=d==null?0:d*1e-12;}
  const rm=lu("simOeilRmc",s.rmc,0); if(simEl("simOeilRmc"))s.rmc=rm==null?0:rm;
  /* les condensateurs de liaison : vide = aucun ; ESL vide = celle du boîtier */
  const ac=lu("simOeilAcC",s.acC*1e9,0); if(simEl("simOeilAcC"))s.acC=ac==null?0:ac*1e-9;
  const esl=lu("simOeilAcEsl",s.acEsl*1e9,0); if(simEl("simOeilAcEsl"))s.acEsl=esl==null?-1:esl*1e-9;
  const esr=lu("simOeilAcEsr",s.acEsr,0); if(simEl("simOeilAcEsr"))s.acEsr=esr==null?0:esr;
  const ab=simEl("simOeilAcBoitier"); if(ab)s.acBoitier=ab.value;
  const ap=simEl("simOeilAcPos"); if(ap)s.acPos=ap.value;
  const bt=simEl("simOeilBoitier"); if(bt)s.boitier=!!bt.checked;
  const bv=simEl("simOeilVoisins"); if(bv)s.voisins=!!bv.checked;
  const ar=simEl("simOeilAmiRegler"); if(ar)s.amiRegler=!!ar.checked;
  return s;
}
/* Ce qui arrive à la charge en continu : le pont diviseur Rs / RL. C'est le
   chiffre qu'on compare d'instinct à une fiche (« 400 mV sur 45 Ω »), et le
   générateur À VIDE n'en dit rien tant qu'on n'a pas fait la division. */
function simOeilAmplitude(){
  const e=simEl("simOeilAmpl");
  if(!e)return;
  const s=SIM_OEIL.saisie;
  const k=s.rl>0?s.rl/(s.rl+s.rs):1;
  e.textContent="≈ "+simNb(s.vb*k,3)+" … "+simNb(s.vh*k,3)+" V à la charge";
}

/* Les réglages tels qu'ils partent au serveur. UN SEUL ENDROIT LES TRADUIT. */
function simOeilReglages(){
  const s=SIM_OEIL.saisie, g=simOeilGabarit();
  const o={debit:s.debit, tr:s.tr||0, v_haut:s.vh, v_bas:s.vb,
           r_source:s.rs, r_charge:s.rl||0, c_charge:s.cl||0,
           mode:simOeilMode(), motif:s.motif, gabarit:g?g.id:"",
           egaliseur:!!s.egaliseur, dfe_prises:s.dfe||0};
  const c=String(s.ffe||"").trim();
  if(c)o.ffe=c.split(/[\s;]+/).filter(Boolean).map(x=>parseFloat(x.replace(",",".")));
  else o.ffe=[1];
  if(g&&g.masque&&g.masque.type==="seuils"){o.setup=s.setup; o.hold=s.hold;}
  /* LE FACULTATIF NE PART QUE S'IL EST SAISI : sans lui, la requête est
     celle d'avant, et la réponse aussi. */
  if(s.rj>0)o.rj=s.rj;
  if(s.dj>0)o.dj=s.dj;
  if(s.bruit>0)o.bruit_v=s.bruit;
  if(s.rj>0||s.dj>0||s.bruit>0||s.xt)o.ber_cible=s.ber;
  if(s.xt){o.agresseurs_auto=true; o.agresseurs_sens=s.xtSens;}
  /* LES CONDENSATEURS DE LIAISON (œil 2.3.0) : C saisi, et rien d'autre
     que ce qui l'est — le serveur prend l'ESL du boîtier et un ESR nul. */
  if(s.acC>0){
    o.couplage_ac={c:s.acC, position:s.acPos||"emetteur"};
    if(s.acBoitier)o.couplage_ac.boitier=s.acBoitier;
    if(s.acEsl>=0)o.couplage_ac.esl=s.acEsl;
    if(s.acEsr>0)o.couplage_ac.esr=s.acEsr;
  }
  for(const [cle,champ] of [["em","ibis_emetteur"],["rx","ibis_recepteur"]]){
    const f=SIM_OEIL.ibis[cle];
    if(!f)continue;
    o[champ]={texte:f.texte, fichier:f.fichier, modele:f.modele, coin:f.coin};
    const b=simOeilBrocheValide(f);
    if(b)o[champ].broche=b;
    /* Le modèle et le coin du brin inverse, en différentiel, et s'ils sont
       choisis : sinon le serveur prend ceux du brin direct. */
    if(o.mode==="diff"){
      if(f.modeleN&&f.modeles.some(m=>m.nom===f.modeleN))o[champ].modele_n=f.modeleN;
      if(f.coinN)o[champ].coin_n=f.coinN;
    }
    if(f.ami){
      o[champ].ami={texte:f.ami.texte, fichier:f.ami.fichier};
      /* L'EXÉCUTION (œil 2.3.0) : la bibliothèque désignée et les
         surcharges « nom=valeur », en objet ; rien de désigné, rien ne
         part et le modèle n'est pas exécuté. */
      if(f.ami.bibliotheque)o[champ].ami.bibliotheque=f.ami.bibliotheque;
      const par=simOeilAmiParametres_(f.ami.parametres);
      if(par)o[champ].ami.parametres=par;
    }
  }
  if(s.boitier===false&&(SIM_OEIL.ibis.em||SIM_OEIL.ibis.rx))o.boitier=false;
  if(s.voisins===false&&(SIM_OEIL.ibis.em||SIM_OEIL.ibis.rx))o.boitier_voisins=false;
  if(o.mode==="diff"){
    if(s.decN)o.decalage_n=s.decN;
    if(s.rmc>0)o.r_charge_mc=s.rmc;
  }
  if(s.amiRegler&&simOeilAmiCharge())o.ami_regler=true;
  return o;
}

function simBrancherOeil(){
  if(!SIM_OEIL.gabarits&&!SIM_OEIL.gabErr)simOeilCharger();
  simRefEcrire();
  simSaisieEcrire();
  simDiffNetlistEcrire();
  simOeilEcrire();
  const pose=(id,quoi,fn)=>{const e=simEl(id);if(e)e[quoi]=fn;};
  pose("simOeilGab","onchange",function(){
    simOeilLire();
    simOeilAppliquerGabarit(this.value);
    if(!this.value)SIM_OEIL.gab="";
    simPoser();
  });
  pose("simOeilMode","onchange",function(){
    simOeilLire();
    SIM_OEIL.saisie.mode=this.value;
    SIM_OEIL.res=null;
    simPoser();
  });
  pose("simOeilMotif","onchange",function(){SIM_OEIL.saisie.motif=this.value;});
  pose("simOeilDebitU","onchange",function(){
    simOeilLire(); SIM_OEIL.u.debit=this.value; simOeilEcrire();
  });
  pose("simOeilTrU","onchange",function(){
    simOeilLire(); SIM_OEIL.u.tr=this.value; simOeilEcrire();
  });
  for(const id of ["simOeilVh","simOeilVb","simOeilRs","simOeilRl"])
    pose(id,"oninput",function(){simOeilLire();simOeilAmplitude();});
  pose("simOeilGo","onclick",simOeilGo);
  pose("simOeilCsv","onclick",simOeilExportCsv);
  pose("simOeilBer","onchange",function(){SIM_OEIL.saisie.ber=parseFloat(this.value)||1e-12;});
  pose("simOeilXtSens","onchange",function(){SIM_OEIL.saisie.xtSens=this.value;});
  pose("simOeilXt","onchange",function(){SIM_OEIL.saisie.xt=!!this.checked;});
  pose("simOeilBoitier","onchange",function(){SIM_OEIL.saisie.boitier=!!this.checked;});
  pose("simOeilVoisins","onchange",function(){SIM_OEIL.saisie.voisins=!!this.checked;});
  pose("simOeilAmiRegler","onchange",function(){SIM_OEIL.saisie.amiRegler=!!this.checked;});
  pose("simOeilDecN","oninput",function(){simOeilLire();});
  pose("simOeilRmc","oninput",function(){simOeilLire();});
  for(const id of ["simOeilAcC","simOeilAcEsl","simOeilAcEsr"])
    pose(id,"oninput",function(){simOeilLire();});
  pose("simOeilAcBoitier","onchange",function(){simOeilLire();});
  pose("simOeilAcPos","onchange",function(){simOeilLire();});
  /* UN SEUL SÉLECTEUR DE FICHIER pour les deux bouts : `cible` dit lequel
     on charge. */
  let cible=null;
  for(const cle of ["em","rx"]){
    pose("simOeilIbis_"+cle,"onclick",function(){
      cible=cle;
      const fi=simEl("simOeilIbisFichier");
      if(fi)fi.click();
    });
    pose("simOeilIbisX_"+cle,"onclick",function(){
      simOeilLire(); SIM_OEIL.ibis[cle]=null; SIM_OEIL.res=null; simPoser();
    });
    pose("simOeilIbisMod_"+cle,"onchange",function(){
      const f=SIM_OEIL.ibis[cle]; if(f)f.modele=this.value;
    });
    pose("simOeilIbisCoin_"+cle,"onchange",function(){
      const f=SIM_OEIL.ibis[cle]; if(f)f.coin=this.value;
    });
    pose("simOeilIbisModN_"+cle,"onchange",function(){
      const f=SIM_OEIL.ibis[cle]; if(f)f.modeleN=this.value;
    });
    pose("simOeilIbisCoinN_"+cle,"onchange",function(){
      const f=SIM_OEIL.ibis[cle]; if(f)f.coinN=this.value;
    });
    /* La broche choisit aussi le modèle : celui de sa ligne [Pin]. */
    pose("simOeilIbisBroche_"+cle,"onchange",function(){
      const f=SIM_OEIL.ibis[cle];
      if(!f)return;
      simOeilLire();
      f.broche=this.value;
      const b=(f.broches||[]).find(x=>x.nom===f.broche);
      if(b&&f.modeles.some(m=>m.nom===b.modele))f.modele=b.modele;
      simPoser();
    });
    pose("simOeilAmi_"+cle,"onclick",function(){
      cible=cle;
      const fi=simEl("simOeilAmiFichier");
      if(fi)fi.click();
    });
    pose("simOeilAmiX_"+cle,"onclick",function(){
      const f=SIM_OEIL.ibis[cle];
      simOeilLire(); if(f)f.ami=null; simPoser();
    });
    /* la bibliothèque à exécuter et ses surcharges : du texte, gardé tel
       quel ; c'est le serveur qui juge le chemin et les paramètres */
    pose("simOeilAmiLib_"+cle,"oninput",function(){
      const f=SIM_OEIL.ibis[cle]; if(f&&f.ami)f.ami.bibliotheque=String(this.value).trim();
    });
    pose("simOeilAmiPar_"+cle,"oninput",function(){
      const f=SIM_OEIL.ibis[cle]; if(f&&f.ami)f.ami.parametres=String(this.value);
    });
  }
  pose("simOeilAmiFichier","onchange",function(){
    const fi=this.files&&this.files[0], cle=cible;
    this.value="";
    const f=cle&&SIM_OEIL.ibis[cle];
    if(!fi||!f)return;
    const lr=new FileReader();
    lr.onload=()=>{
      simOeilLire();
      f.ami={fichier:fi.name, texte:String(lr.result||"")};
      SIM_OEIL.res=null; SIM_OEIL.err="";
      simPoser();
    };
    lr.readAsText(fi);
  });
  pose("simOeilIbisFichier","onchange",function(){
    const f=this.files&&this.files[0], cle=cible;
    this.value="";
    if(!f||!cle)return;
    const lr=new FileReader();
    lr.onload=()=>{
      const txt=String(lr.result||"");
      const modeles=simOeilIbisModeles(txt);
      if(!modeles.length){
        SIM_OEIL.err="« "+f.name+" » n'a aucun [Model] : est-ce bien un fichier IBIS ?";
        simRendre();
        return;
      }
      /* Le modèle proposé : un émetteur pour l'émetteur, une entrée pour le
         récepteur, le premier sinon. */
      const voulu=modeles.find(m=>cle==="rx"?/^input/i.test(m.type):!/^input/i.test(m.type))||modeles[0];
      simOeilLire();
      const bp=simOeilIbisBroches(txt);
      SIM_OEIL.ibis[cle]={fichier:f.name, texte:txt, modeles, modele:voulu.nom, coin:"typ",
                          modeleN:"", coinN:"",
                          broches:bp.broches, paires:bp.paires, broche:"",
                          amiAttendu:bp.ami, amiLibs:bp.amiLibs||[], ami:null};
      SIM_OEIL.res=null; SIM_OEIL.err="";
      simPoser();
    };
    lr.readAsText(f);
  });
  if(simOeilMode()==="diff"){
    simDiffPistesBrancher(function(){simRendre();});
    simDiffSuivreSelection();
  }
}

async function simOeilGo(){
  if(SIM_OEIL.occupe)return;
  simOeilLire();
  SIM_OEIL.res=null; SIM_OEIL.err=""; SIM_OEIL.notes=[];
  simSaisie();
  const P=simProblemes();
  if(!P||!P.length){
    SIM_OEIL.err=SIM.err||"Rien à calculer : sélectionnez la liaison.";
    SIM.err="";
    simRendre();
    return;
  }
  SIM.err="";
  /* UN SEUL PARCOURS. L'outil peut couper la sélection en morceaux (une ligne
     interrompue par un composant) : l'œil porte sur le premier, et le dit.
     En différentiel, le second lot est la même paire vue de l'autre piste. */
  const p=P[0];
  if(simOeilMode()==="simple"&&P.length>1)
    SIM_OEIL.notes.push("La sélection est coupée en "+P.length+" morceaux : "+
      "l'œil porte sur le premier (« "+(p.titre||p.doc.net||"lot 1")+" »).");
  const doc=p.doc;
  doc.oeil=simOeilReglages();
  const gen=SIM_GEN;
  SIM_OEIL.occupe=true;
  simProgresDemarrer();
  simRendre();
  try{
    await simConnecter();
    const envoi=await simCorpsJson(doc);
    const rep=await fetch(SIM_BASE+SIM_OEIL_ROUTE,{
      method:"POST", headers:envoi.headers, body:envoi.body});
    if(!rep.ok)throw new Error(await simErreur(rep));
    const res=await rep.json();
    if(!res||!res.densite)throw new Error("Réponse inattendue du serveur.");
    if(gen!==SIM_GEN)return;               // sélection changée : réponse jetée (finally relance)
    SIM_OEIL.res=res; SIM_OEIL.doc=doc;
    if(SIM_ED&&SIM_ED.astuce){
      const m=res.mesures;
      SIM_ED.astuce("Œil : hauteur "+simOeilV(m.hauteur_prbs)+", largeur "+
                    simNb(m.largeur_prbs_ui,2)+" UI"+
                    (res.gabarit?(m.violations||m.hors_limites?" — gabarit violé":" — gabarit respecté"):"")+".");
    }
  }catch(e){
    if(gen===SIM_GEN)SIM_OEIL.err=e.message||String(e);
  }finally{
    SIM_OEIL.occupe=false;
    simProgresFini();
    simRendre();
    if(gen!==SIM_GEN)simApresPerime();
  }
}

/* Une tension se lit en millivolts sous le volt. */
function simOeilV(v){
  if(v==null||!isFinite(v))return "—";
  return Math.abs(v)<1?simNb(v*1e3,1)+" mV":simNb(v,3)+" V";
}
/* Trois chiffres significatifs, dans l'unité qui les porte. */
function simOeilT(s){
  if(s==null||!isFinite(s))return "—";
  const a=Math.abs(s);
  const ecrit=(v,u)=>simNb(v,Math.abs(v)>=100?0:Math.abs(v)>=10?1:2)+" "+u;
  if(a===0)return "0";
  if(a>=1e-6)return ecrit(s*1e6,"µs");
  if(a>=1e-9)return ecrit(s*1e9,"ns");
  return ecrit(s*1e12,"ps");
}

/* LE VERDICT, DANS L'ORDRE DE LA CONFIANCE. Le gabarit d'abord, s'il y en a
   un, et le pire cas avec lui : un œil PRBS qui passe et un pire cas qui
   touche, c'est une liaison qui échouera sur une séquence que le PRBS ne
   contient pas. */
function simOeilVerdict(r){
  const m=r.mesures, g=r.gabarit;
  if(g&&g.polygone&&g.polygone.length){
    const n=m.violations||0, hors=m.hors_limites||0;
    if(n||hors)
      return '<p class="simVerdict dehors">Gabarit violé'+
        ' <span>'+(n?n+" échantillon(s) dans le masque":"")+
        (n&&hors?", ":"")+(hors?hors+" hors des limites hautes et basses":"")+
        " · marge "+simNb(100*m.marge,0)+" %</span></p>";
    if(m.marge_ber!=null&&m.marge_ber<0)
      return '<p class="simVerdict limite">Gabarit respecté en PRBS, pas à '+
        simOeilBer(m.ber_cible)+' <span>marge PRBS '+simNb(100*m.marge,0)+
        " %, à "+simOeilBer(m.ber_cible)+" "+simNb(100*m.marge_ber,0)+" %</span></p>";
    if(m.marge_pire<0)
      return '<p class="simVerdict limite">Gabarit respecté en PRBS, pas au pire cas'+
        ' <span>marge PRBS '+simNb(100*m.marge,0)+" %, pire cas "+
        simNb(100*m.marge_pire,0)+" %</span></p>";
    return '<p class="simVerdict dedans">Gabarit respecté'+
      ' <span>marge '+simNb(100*m.marge,0)+" % (pire cas "+
      simNb(100*m.marge_pire,0)+" %)</span></p>";
  }
  if(m.hauteur_pire>0)
    return '<p class="simVerdict dedans">Œil ouvert <span>'+
      simOeilV(m.hauteur_prbs)+" × "+simNb(m.largeur_prbs_ui,2)+" UI</span></p>";
  if(m.hauteur_prbs>0)
    return '<p class="simVerdict limite">Œil ouvert en PRBS, fermé au pire cas <span>'+
      simOeilV(m.hauteur_prbs)+"</span></p>";
  return '<p class="simVerdict dehors">Œil fermé <span>'+
    simOeilV(m.hauteur_prbs)+"</span></p>";
}

/* LA DENSITÉ EN IMAGE, une fois. Douze mille rectangles SVG alourdiraient le
   DOM pour rien ; un canevas de nx × ny pixels, étiré dans la figure, dit la
   même chose. Échelle logarithmique : les traces rares — celles qui touchent
   le gabarit — restent visibles à côté des paliers où tout passe. Sans
   canevas (banc d'essai sous Node), la figure se dessine sans l'image. */
function simOeilImage(d){
  try{
    if(typeof document==="undefined"||!document.createElement)return "";
    const c=document.createElement("canvas");
    if(!c||!c.getContext)return "";
    c.width=d.nx; c.height=d.ny;
    const ctx=c.getContext("2d");
    if(!ctx||!ctx.createImageData)return "";
    const img=ctx.createImageData(d.nx,d.ny), px=img.data;
    const lmax=Math.log1p(Math.max(1,d.max));
    const rampe=[[52,84,170],[64,190,220],[250,214,90]];
    for(let i=0;i<d.nx*d.ny;i++){
      const n=d.comptes[i];
      if(!n)continue;
      const a=Math.log1p(n)/lmax, t=a*2, k=Math.min(1,Math.floor(t)), f=t-k;
      const c0=rampe[k], c1=rampe[Math.min(2,k+1)];
      px[4*i]=c0[0]+(c1[0]-c0[0])*f;
      px[4*i+1]=c0[1]+(c1[1]-c0[1])*f;
      px[4*i+2]=c0[2]+(c1[2]-c0[2])*f;
      px[4*i+3]=Math.round(255*(0.45+0.55*a));
    }
    ctx.putImageData(img,0,0);
    return c.toDataURL("image/png");
  }catch(e){
    return "";
  }
}

function simOeilFigure(r){
  const d=r.densite, W=simLargeurTrace(), H=300, mg={g:58,d:12,h:12,b:34};
  const lo=d.v_bas, hi=d.v_haut;
  const X=t=>mg.g+(W-mg.g-mg.d)*(t+1)/2;
  const Y=v=>mg.h+(H-mg.h-mg.b)*(hi-v)/(hi-lo);
  let svg='<svg class="simCourbe simOeil" viewBox="0 0 '+W+' '+H+'" '+
          'preserveAspectRatio="xMidYMid meet" role="img" '+
          'aria-label="Diagramme de l\'œil sur deux intervalles unitaires">';
  /* La grille des tensions : cinq crans ronds. */
  const pas=simOeilPas((hi-lo)/5);
  for(let v=Math.ceil(lo/pas)*pas;v<=hi+1e-12;v+=pas){
    const y=Y(v);
    svg+='<line class="simGrille" x1="'+mg.g+'" y1="'+simXY(y)+'" x2="'+(W-mg.d)+
         '" y2="'+simXY(y)+'"/>'+
         '<text class="simCote" x="'+(mg.g-6)+'" y="'+simXY(y+3.5)+
         '" text-anchor="end">'+simOeilVCourt(v,pas)+"</text>";
  }
  for(const t of [-1,-0.5,0,0.5,1]){
    const x=X(t);
    svg+='<line class="simGrille" x1="'+simXY(x)+'" y1="'+mg.h+'" x2="'+simXY(x)+
         '" y2="'+(H-mg.b)+'"/>'+
         '<text class="simCote" x="'+simXY(x)+'" y="'+(H-mg.b+13)+
         '" text-anchor="middle">'+(t===0?"0":simNb(t,1))+" UI</text>"+
         '<text class="simCote simUnite" x="'+simXY(x)+'" y="'+(H-mg.b+25)+
         '" text-anchor="middle">'+simOeilT(t*r.ui)+"</text>";
  }
  const img=simOeilImage(d);
  if(img)
    svg+='<image href="'+img+'" x="'+mg.g+'" y="'+mg.h+'" width="'+(W-mg.g-mg.d)+
         '" height="'+(H-mg.h-mg.b)+'" preserveAspectRatio="none"/>';
  /* Le seuil de décision. */
  svg+='<line class="simOeilSeuil" x1="'+mg.g+'" y1="'+simXY(Y(r.seuil))+'" x2="'+
       (W-mg.d)+'" y2="'+simXY(Y(r.seuil))+'"/>';
  /* L'œil pire cas : la frontière que AUCUNE séquence ne franchit. */
  const pc=r.pire_cas;
  for(const cle of ["haut","bas"]){
    let dd="", leve=true;
    for(let i=0;i<pc.tau.length;i++){
      const v=pc[cle][i];
      if(v==null||v<lo||v>hi){leve=true;continue;}
      dd+=(leve?"M":"L")+simXY(X(pc.tau[i]))+" "+simXY(Y(v));
      leve=false;
    }
    if(dd)svg+='<path class="simOeilPire" d="'+dd+'"/>';
  }
  /* LES CONTOURS DE TAUX D'ERREUR, du plus ouvert au plus fermé : là où
     l'œil statistique laisse 10⁻⁶, 10⁻⁹… erreurs par bit. */
  const st=r.statistique;
  if(st)st.contours.forEach((c,k)=>{
    for(const cle of ["haut","bas"]){
      let dd="", leve=true;
      for(let i=0;i<st.tau.length;i++){
        const v=c[cle][i];
        if(v==null||v<lo||v>hi){leve=true;continue;}
        dd+=(leve?"M":"L")+simXY(X(st.tau[i]))+" "+simXY(Y(v));
        leve=false;
      }
      if(dd)svg+='<path class="simOeilContour c'+Math.min(k,4)+'" d="'+dd+'"/>';
    }
  });
  /* Le gabarit, au centre, et ses limites hautes et basses. */
  const g=r.gabarit;
  if(g&&g.polygone&&g.polygone.length){
    const pts=g.polygone.map(p=>simXY(X(p[0]))+","+simXY(Y(p[1]))).join(" ");
    svg+='<polygon class="simOeilMasque" points="'+pts+'"/>';
  }
  if(g)for(const cle of ["v_max","v_min"])
    if(g[cle]!=null&&g[cle]>=lo&&g[cle]<=hi)
      svg+='<line class="simOeilLimite" x1="'+mg.g+'" y1="'+simXY(Y(g[cle]))+
           '" x2="'+(W-mg.d)+'" y2="'+simXY(Y(g[cle]))+'"/>';
  svg+='<text class="simCote simUnite" x="4" y="'+(mg.h+4)+'">V</text>';
  return svg+"</svg>"+
    '<p class="simLeg simNote">'+
      '<span class="simOeilLegD"></span> densité des traces (PRBS, échelle log) · '+
      '<span class="simOeilLegP"></span> œil pire cas · '+
      (st?'<span class="simOeilLegC"></span> contours '+st.contours.map(c=>simOeilBer(c.ber)).join(", ")+" · ":"")+
      (g&&g.polygone&&g.polygone.length?'<span class="simOeilLegM"></span> gabarit · ':"")+
      '<span class="simOeilLegS"></span> seuil</p>';
}
/* LA BAIGNOIRE : le taux d'erreur au seuil, phase par phase, en échelle
   logarithmique. Le fond de la cuve est la largeur d'œil à ce taux. */
function simOeilBaignoire(r){
  const st=r.statistique, b=st.baignoire;
  const W=simLargeurTrace(), H=170, mg={g:58,d:12,h:10,b:30};
  const lmin=-18, lmax=0;
  const X=t=>mg.g+(W-mg.g-mg.d)*(t+0.5);
  const Y=v=>{const l=Math.max(lmin,Math.min(lmax,Math.log10(Math.max(v,1e-40))));
              return mg.h+(H-mg.h-mg.b)*(lmax-l)/(lmax-lmin);};
  let svg='<svg class="simCourbe simOeil simOeilBain" viewBox="0 0 '+W+' '+H+'" '+
          'preserveAspectRatio="xMidYMid meet" role="img" '+
          'aria-label="Baignoire : taux d\'erreur en fonction de la phase">';
  for(let l=lmin;l<=lmax;l+=3){
    const y=Y(Math.pow(10,l));
    svg+='<line class="simGrille" x1="'+mg.g+'" y1="'+simXY(y)+'" x2="'+(W-mg.d)+'" y2="'+simXY(y)+'"/>'+
         '<text class="simCote" x="'+(mg.g-6)+'" y="'+simXY(y+3.5)+'" text-anchor="end">'+
         (l===0?"1":simOeilBer(Math.pow(10,l)))+"</text>";
  }
  for(const t of [-0.5,-0.25,0,0.25,0.5]){
    const x=X(t);
    svg+='<line class="simGrille" x1="'+simXY(x)+'" y1="'+mg.h+'" x2="'+simXY(x)+'" y2="'+(H-mg.b)+'"/>'+
         '<text class="simCote" x="'+simXY(x)+'" y="'+(H-mg.b+13)+'" text-anchor="middle">'+
         (t===0?"0":simNb(t,2))+" UI</text>";
  }
  const yc=Y(st.ber_cible);
  svg+='<line class="simOeilLimite" x1="'+mg.g+'" y1="'+simXY(yc)+'" x2="'+(W-mg.d)+'" y2="'+simXY(yc)+'"/>';
  let dd="";
  for(let i=0;i<b.tau.length;i++)
    dd+=(i?"L":"M")+simXY(X(b.tau[i]))+" "+simXY(Y(b.ber[i]));
  svg+='<path class="simOeilBaignoire" d="'+dd+'"/>';
  return svg+"</svg>"+
    '<p class="simLeg simNote">Baignoire : taux d\'erreur au seuil, phase par phase · '+
    '<span class="simOeilLegM"></span> taux visé '+simOeilBer(st.ber_cible)+
    " — largeur "+simNb(r.mesures.largeur_ber_ui,2)+" UI<br><small>"+
    esc((st.hypotheses||[]).join(" "))+"</small></p>";
}
function simOeilPas(brut){
  const p=Math.pow(10,Math.floor(Math.log10(Math.max(brut,1e-12))));
  const n=brut/p;
  return (n<=1?1:n<=2?2:n<=5?5:10)*p;
}
function simOeilVCourt(v,pas){
  if(Math.abs(v)<pas/1e3)v=0;
  return pas<0.1?simNb(v*1e3,pas<0.01?1:0)+"m":simNb(v,pas<1?1:0);
}

function simRendreOeil(){
  if(SIM_OEIL.occupe)
    return simProgres("Cascade de la liaison sur une grille fine, passage en "+
      "temporel, superposition des bits, puis contrôle du gabarit.");
  if(SIM_OEIL.err&&!SIM_OEIL.res)
    return '<p class="simErr">'+esc(SIM_OEIL.err)+"</p>";
  const r=SIM_OEIL.res;
  if(!r)
    return '<p class="simEtat">Sélectionnez la liaison — ou les deux pistes '+
      "de la paire en mode différentiel —, choisissez le protocole, puis "+
      "<b>▶ Calculer</b>.<br><small>La piste est calculée comme sous "+
      "« Impédance » (section droite, pertes, coudes, vias), fermée sur "+
      "l'émetteur et le récepteur, puis passée en temporel : l'œil "+
      "<b>PRBS</b> superpose les bits d'une séquence, l'œil <b>pire cas</b> "+
      "prend la pire combinaison de voisins, toutes séquences confondues. Le "+
      "gabarit du protocole dit si la liaison passe, et avec quelle marge."+
      "</small></p>";
  const m=r.mesures, g=r.gabarit, eg=r.egalisation||{};
  let h=simOeilVerdict(r);
  if(g){
    h+='<p class="simNote">· Gabarit <b>'+esc(g.nom)+"</b> "+
       simOeilBadge(g.fiabilite)+"<br><small>"+esc(g.fiabilite_texte)+
       (g.source?"<br>Source : "+esc(g.source):"")+"</small></p>";
  }
  for(const n of SIM_OEIL.notes)h+='<p class="simNote">· '+esc(n)+"</p>";
  h+=simOeilFigure(r);
  const ui=r.ui;
  const lignes=[
    ["Hauteur d'œil", simOeilV(m.hauteur_prbs), simOeilV(m.hauteur_pire)],
    ["Largeur d'œil", simNb(m.largeur_prbs_ui,2)+" UI ("+simOeilT(m.largeur_prbs_ui*ui)+")",
                      simNb(m.largeur_pire_ui,2)+" UI ("+simOeilT(m.largeur_pire_ui*ui)+")"]
  ];
  if(g&&g.polygone&&g.polygone.length)
    lignes.push(["Marge sur le gabarit", simNb(100*m.marge,0)+" %",
                 simNb(100*m.marge_pire,0)+" %"]);
  const st=r.statistique;
  if(st){
    lignes[0].push(simOeilV(m.hauteur_ber));
    lignes[1].push(simNb(m.largeur_ber_ui,2)+" UI ("+simOeilT(m.largeur_ber_ui*ui)+")");
    if(lignes[2])lignes[2].push(m.marge_ber!=null?simNb(100*m.marge_ber,0)+" %":"—");
  }
  h+='<table class="simTab"><tr><th></th><th>PRBS ('+esc(r.motif.toUpperCase())+
     ")</th><th>pire cas</th>"+(st?"<th>à "+simOeilBer(m.ber_cible)+"</th>":"")+"</tr>"+
     lignes.map(l=>"<tr>"+l.map((x,i)=>"<td>"+x+"</td>").join("")+"</tr>").join("")+
     "</table>";
  if(st)h+=simOeilBaignoire(r);
  const det=[
    ["Débit", simNb(r.debit/(r.debit>=1e9?1e9:1e6),3)+(r.debit>=1e9?" Gb/s":" Mb/s")+
              " — UI "+simOeilT(ui)],
    ["Niveaux échantillonnés", simOeilV(m.niveau_0)+" / "+simOeilV(m.niveau_1)],
    ["Excursion vue", simOeilV(m.v_min_vu)+" … "+simOeilV(m.v_max_vu)],
    ["Interférence entre bits (pire cas)", simOeilV(m.isi_pire)],
    ["Retard de la liaison", simOeilT(m.retard)]
  ];
  if(eg.ctle)det.push(["CTLE", eg.ctle.adc_db!=null?"gain continu "+simNb(eg.ctle.adc_db,0)+" dB":
                       "Adc "+simNb(eg.ctle.adc,3)+", zéro "+simFreq(eg.ctle.fz)]);
  if(eg.dfe_v&&eg.dfe_v.length)det.push(["DFE", eg.dfe_v.map(v=>simOeilV(v)).join(", ")]);
  if(eg.ffe&&eg.ffe.length>1)det.push(["FFE", eg.ffe.map(c=>simNb(c,3)).join("  ")]);
  if(r.ligne)det.push(["Ligne (Z₀ d'une piste seule)", "Z₀ "+simNb(r.ligne.z0_min,1)+"–"+simNb(r.ligne.z0_max,1)+
                       " Ω, "+simNb(r.ligne.longueur,1)+" mm"+
                       (r.partenaire?" — paire avec « "+esc(r.partenaire)+" »":"")]);
  if(st){
    const gg=[];
    if(st.rj_s>0)gg.push("RJ "+simOeilT(st.rj_s)+" rms ("+simNb(st.rj_ui,3)+" UI)");
    if(st.dj_s>0)gg.push("DJ "+simOeilT(st.dj_s)+" c-c");
    if(st.bruit_v>0)gg.push("bruit "+simOeilV(st.bruit_v)+" rms");
    det.push(["Œil statistique", (gg.length?gg.join(", "):"sans gigue ni bruit")+
              " — contours "+st.contours.map(c=>simOeilBer(c.ber)+" : "+simOeilV(c.hauteur)+
              " × "+simNb(c.largeur_ui,2)+" UI").join(" ; ")]);
  }
  const xt=r.diaphonie;
  if(xt)det.push(["Diaphonie (bornée)", xt.agresseurs.map(a=>esc(a.nom)+" "+simOeilV(a.crete_v)+
      (a.coef?" ("+simNb(100*a.coef,2)+" % de "+simOeilV(a.v)+")":"")).join(", ")+
      " — total "+simOeilV(xt.crete_totale_v)+(xt.gain_ctle&&xt.gain_ctle!==1?" après CTLE":"")]);
  const ib=r.ibis;
  if(ib){
    for(const [cle,nom] of [["emetteur","Émetteur IBIS"],["recepteur","Récepteur IBIS"]]){
      const x=ib[cle];
      if(!x)continue;
      det.push([nom, esc(x.modele)+(x.type?" ("+esc(x.type)+")":"")+", coin "+esc(x.coin)+
        (x.fichier?" — "+esc(x.fichier):"")+", C_comp "+simNb((x.c_comp||0)*1e12,2)+" pF"+
        (x.front_10_90?", front "+simOeilT(x.front_10_90)+" ("+esc(x.commande)+")":"")+
        (cle==="recepteur"?(x.diodes?", diodes comprises":", sans diode"):"")+
        simOeilBrocheTexte(x)]);
    }
    if(ib.pas_s)det.push(["Simulation non linéaire", "pas "+simOeilT(ib.pas_s)+", canal lissé par "+
      simOeilT(ib.lissage_s)+", niveaux "+simOeilV(ib.v_bas)+" / "+simOeilV(ib.v_haut)+
      ", écart montée/descente "+simNb(100*ib.asymetrie,1)+" %"+
      (ib.deux_brins?" — les deux brins de la paire":"")]);
  }
  if(m.vdiff!=null)det.push(["Seuil du récepteur (vdiff)", "±"+simOeilV(m.vdiff)+
    " — marge PRBS "+simOeilV(m.marge_vdiff_prbs)+", pire cas "+simOeilV(m.marge_vdiff_pire)]);
  const mc=r.mode_commun;
  if(mc)det.push(["Mode commun (récepteur)", "continu "+simOeilV(mc.continu)+", crête à crête "+
    simOeilV(mc.crete_crete)+(mc.conversion_db!=null?", conversion "+simNb(mc.conversion_db,1)+" dB":"")+
    " — à l'émetteur "+simOeilV(mc.emetteur.crete_crete)+" c-c"+
    (mc.asymetries&&mc.asymetries.length?"<br><small>"+esc(mc.asymetries.join(" ; "))+"</small>":
                                          "<br><small>brins identiques</small>")+
    (mc.hauteur_symetrique!=null?"<br><small>œil brut (sans égaliseur) "+simOeilV(mc.hauteur_brute)+
      " — paire symétrique "+simOeilV(mc.hauteur_symetrique)+"</small>":"")]);
  /* LES CONDENSATEURS DE LIAISON (œil 2.3.0) : coupure basse, constante de
     temps, droop par bit et sur la mémoire du pire cas. */
  const ac=r.couplage_ac;
  if(ac)det.push(["Couplage AC", simNb(ac.c*1e9,3)+" nF par brin, ESL "+simNb(ac.esl*1e9,2)+" nH, ESR "+
    simNb(ac.esr,2)+" Ω, "+(ac.position==="recepteur"?"côté récepteur":"côté émetteur")+
    (ac.f_c!=null?"<br><small>coupure basse "+simFreq(ac.f_c)+", τ = "+simOeilT(ac.tau)+
      " ; droop "+simNb(100*ac.droop_par_ui,2)+" % par bit, "+simNb(100*ac.droop_fenetre,1)+" % sur les "+
      ac.bits_memoire+" bits de mémoire du pire cas"+(ac.fenetre_couvre?"":" (fenêtre plus courte que la décharge)")+"</small>":
      "<br><small>sans terminaison : pont diviseur avec C<sub>L</sub>, pas de décharge</small>")]);
  const am=r.ami;
  if(am)det.push(["IBIS-AMI", simOeilAmiTexte(am)]);
  det.push(["Calcul", r.grille.points+" fréquences jusqu'à "+simFreq(r.grille.f_max)+
            ", fenêtre "+simOeilT(r.grille.fenetre)+", "+r.bits+" bits, "+
            simNb(r.duree,1)+" s"]);
  h+='<table class="simTab">'+det.map(l=>"<tr><td>"+l[0]+"</td><td>"+l[1]+"</td></tr>").join("")+"</table>";
  if(mc&&mc.courbe&&mc.courbe.v&&mc.courbe.v.length>1)h+=simOeilModeCommun(mc);
  if(am)h+=simOeilAmiParametres(am);
  /* Ceux de l'œil, puis ceux de la LIGNE qui le porte (plan rompu, via sans
     retour…) : le serveur les rend à part, et ils n'étaient pas affichés. */
  h+=(r.avertissements||[]).concat(r.avertissements_ligne||[])
       .map(a=>'<p class="simNote">· '+esc(a)+"</p>").join("");
  if(SIM_OEIL.err)h+='<p class="simErr">'+esc(SIM_OEIL.err)+"</p>";
  return h;
}

/* La broche, la paire et le boîtier d'un bout IBIS, en une suite de mots. */
function simOeilBrocheTexte(x){
  const bt=b=>b?"R "+simNb(b.r,3)+" Ω, L "+simNb(b.l*1e9,2)+" nH, C "+simNb(b.c*1e12,2)+" pF ("+esc(b.source)+")"+
                 (b.sections?" en "+b.sections+" section"+(b.sections>1?"s":""):""):
                 "aucun";
  let t="";
  if(x.broche)t+="<br><small>broche "+esc(x.broche)+(x.inverse?" / inverse "+esc(x.inverse):"")+
    (x.tdelay!=null?", tdelay "+simOeilT(x.tdelay):"")+(x.vdiff!=null?", vdiff ±"+simOeilV(x.vdiff):"")+"</small>";
  if("boitier" in x)t+="<br><small>boîtier : "+bt(x.boitier)+
    ("boitier_n" in x?" — brin inverse : "+bt(x.boitier_n):"")+"</small>";
  /* LES MUTUELLES DE LA PAIRE (œil 2.2.0) : comptées entre les deux broches. */
  if(x.mutuelle)t+="<br><small>mutuelles de la paire : L<sub>m</sub> "+simNb(x.mutuelle.l*1e9,2)+
    " nH, C<sub>m</sub> "+simNb(x.mutuelle.c*1e12,2)+" pF (k<sub>L</sub> "+simNb(x.mutuelle.k_l,2)+
    ", k<sub>C</sub> "+simNb(x.mutuelle.k_c,2)+")</small>";
  if(x.modele_n&&(x.modele_n!==x.modele||x.coin_n!==x.coin))
    t+="<br><small>brin inverse : "+esc(x.modele_n)+", coin "+esc(x.coin_n)+"</small>";
  return t;
}
/* « c0=0.7 c1=-0.3 TX_FFE/Tap/-1=-0.1 » -> {c0:0.7, ...} ; les nombres en
   nombres, le reste en texte ; null si rien. */
function simOeilAmiParametres_(txt){
  const out={}; let n=0;
  for(const mot of String(txt||"").split(/[\s;,]+/)){
    const i=mot.indexOf("=");
    if(i<=0)continue;
    const k=mot.slice(0,i).trim(), v=mot.slice(i+1).trim();
    if(!k)continue;
    const x=parseFloat(v.replace(",","."));
    out[k]=(v!==""&&isFinite(x)&&/^[-+0-9.,eE]+$/.test(v))?x:v;
    n++;
  }
  return n?out:null;
}
/* L'AMI en une ligne : ce qui a été lu, ce qui est proposé, ce qui est
   appliqué — et s'il est exécuté (œil 2.3.0), ce que l'exécution a rendu. */
function simOeilAmiTexte(am){
  const lus=[am.emetteur,am.recepteur].filter(Boolean)
    .map(a=>esc(a.fichier||a.modele)+" ("+a.parametres.length+" paramètres)");
  const p=am.propositions||{};
  let t=lus.length?lus.join(", "):"aucun .ami chargé";
  if(am.renvois&&am.renvois.length)
    t+="<br><small>[Algorithmic Model] : "+am.renvois.map(x=>esc(x.bout+" "+x.modele+" → "+
      x.fichier_ami+", "+x.bibliotheque)).join(" ; ")+"</small>";
  if(p.notes&&p.notes.length)
    t+="<br><small>"+p.notes.map(esc).join("<br>")+"</small>";
  t+="<br><small>"+(am.applique&&am.applique.length?"appliqué : "+esc(am.applique.join(", ")):
                   "proposé, non appliqué (cochez « régler l'égaliseur d'après l'AMI »)")+"</small>";
  /* L'EXÉCUTION, bout par bout : chargée, AMI_Init, GetWave, le message du
     modèle, ses paramètres Out, et la raison d'un repli. */
  const ex=am.execution||{};
  for(const [cle,nom] of [["emetteur","émetteur"],["recepteur","récepteur"]]){
    const e=ex[cle];
    if(!e)continue;
    const outs=Object.keys(e.parametres_out||{}).map(k=>esc(k)+" = "+esc(String(e.parametres_out[k]))).join(", ");
    t+="<br><small>"+nom+" : "+esc(e.bibliotheque)+" — "+
       (!e.chargee?"non chargée":e.init===false?"AMI_Init en échec":e.init?"AMI_Init ok"+
         (e.init_returns_impulse===false?" (impulsion non modifiée)":"")+(e.getwave?", AMI_GetWave par blocs":", sans GetWave"):"non exécutée")+
       (e.message?" · « "+esc(e.message)+" »":"")+(e.note?" · "+esc(e.note):"")+
       (outs?"<br>paramètres Out : "+outs:"")+
       (e.surcharges_ignorees&&e.surcharges_ignorees.length?"<br>surcharges ignorées : "+esc(e.surcharges_ignorees.join(", ")):"")+
       "</small>";
  }
  if(am.horloges&&am.horloges.n)t+="<br><small>"+am.horloges.n+" instants d'horloge rendus par le récepteur"+
    (am.horloges.phase_ui!=null?", phase moyenne "+simNb(am.horloges.phase_ui,3)+" UI":"")+
    (am.horloges.imposee?" — imposés à l'échantillonnage de l'œil ("+simNb(am.horloges.decalage_ui,3)+
       " UI du centre que l'outil aurait pris, gigue "+simNb(am.horloges.gigue_rms_ui,3)+" UI rms)"
     :" — l'œil garde son propre instant d'échantillonnage")+"</small>";
  return t+"<br><small><b>"+esc(am.note)+"</b></small>";
}
/* Les paramètres lus du .ami, repliés : chemin, valeur, plage. */
function simOeilAmiParametres(am){
  let h="";
  for(const [cle,nom] of [["emetteur","émetteur"],["recepteur","récepteur"]]){
    const a=am[cle];
    if(!a)continue;
    const val=v=>v==null?"":Array.isArray(v)?v.map(x=>esc(String(x))).join(" "):esc(String(v));
    h+='<details class="simNote"><summary>Paramètres AMI de l\''+nom+" — "+esc(a.modele)+
       (a.description?" : "+esc(a.description):"")+"</summary>"+
       '<table class="simTab"><tr><th>paramètre</th><th>usage</th><th>valeur</th><th>plage / liste</th></tr>'+
       a.parametres.map(x=>"<tr><td>"+esc(x.chemin)+"</td><td>"+esc(x.usage||"")+" "+
         esc(x.type||"")+"</td><td>"+val(x.valeur)+"</td><td>"+
         (x.liste?val(x.liste):x.plage?val(x.plage[0])+" … "+val(x.plage[1]):"")+"</td></tr>").join("")+
       "</table>"+(a.tronque?"<small>(liste tronquée)</small>":"")+"</details>";
  }
  return h;
}
/* LE MODE COMMUN EN COURBE : les premiers bits du PRBS au récepteur, le mode
   commun (trait plein, échelle de gauche) sur la tension différentielle
   (pointillés, sa propre échelle) — ce qui part en mode commun se lit en face
   du front qui l'a produit. */
function simOeilModeCommun(mc){
  const c=mc.courbe, n=c.v.length;
  const W=simLargeurTrace(), H=150, mg={g:58,d:12,h:10,b:26};
  let lo=Math.min(...c.v), hi=Math.max(...c.v);
  const marge=Math.max((hi-lo)*0.15, 1e-3);
  lo-=marge; hi+=marge;
  const dlo=Math.min(...c.v_diff), dhi=Math.max(...c.v_diff)||1;
  const X=i=>mg.g+(W-mg.g-mg.d)*i/(n-1);
  const Y=v=>mg.h+(H-mg.h-mg.b)*(hi-v)/(hi-lo);
  const Yd=v=>mg.h+(H-mg.h-mg.b)*(dhi-v)/Math.max(dhi-dlo,1e-12);
  let svg='<svg class="simCourbe simOeil simOeilMc" viewBox="0 0 '+W+' '+H+'" '+
          'preserveAspectRatio="xMidYMid meet" role="img" '+
          'aria-label="Mode commun au récepteur sur les premiers bits du PRBS">';
  for(const v of [lo+marge, (lo+hi)/2, hi-marge]){
    const y=Y(v);
    svg+='<line class="simGrille" x1="'+mg.g+'" y1="'+simXY(y)+'" x2="'+(W-mg.d)+'" y2="'+simXY(y)+'"/>'+
         '<text class="simCote" x="'+(mg.g-6)+'" y="'+simXY(y+3.5)+'" text-anchor="end">'+
         esc(simOeilV(v))+"</text>";
  }
  const nbits=Math.round((n-1)*c.dt_ui);
  for(let b=0;b<=nbits;b+=Math.max(1,Math.round(nbits/8))){
    const x=X(b/c.dt_ui);
    svg+='<text class="simCote" x="'+simXY(x)+'" y="'+(H-mg.b+13)+'" text-anchor="middle">'+b+" UI</text>";
  }
  let dd="", dv="";
  for(let i=0;i<n;i++){
    dd+=(i?"L":"M")+simXY(X(i))+" "+simXY(Y(c.v[i]));
    dv+=(i?"L":"M")+simXY(X(i))+" "+simXY(Yd(c.v_diff[i]));
  }
  svg+='<path class="simOeilMcDiff" d="'+dv+'"/><path class="simOeilMcTrace" d="'+dd+'"/>';
  return svg+"</svg>"+
    '<p class="simLeg simNote"><span class="simOeilLegMc"></span> mode commun au récepteur '+
    "(échelle de gauche) · <span class=\"simOeilLegP\"></span> tension différentielle, "+
    "pour situer les fronts</p>";
}

function simOeilExportCsv(){
  const r=SIM_OEIL.res;
  if(!r){SIM_OEIL.err="Rien à enregistrer : calculez d'abord.";simRendre();return;}
  const n=v=>(v==null||!isFinite(v))?"":String(v).replace(".",",");
  const m=r.mesures;
  const l=["# Diagramme de l'oeil -- WEB_CAO",
           "net;"+(r.net||"")+(r.partenaire?" / "+r.partenaire:""),
           "mode;"+r.mode, "debit_bit_s;"+n(r.debit), "ui_s;"+n(r.ui),
           "tr_s;"+n(r.tr), "motif;"+r.motif,
           "gabarit;"+(r.gabarit?r.gabarit.nom+" ("+r.gabarit.fiabilite+")":"aucun"),
           ""];
  for(const k of Object.keys(m))l.push(k+";"+n(m[k]));
  l.push("","# oeil pire cas","tau_ui;haut_v;bas_v");
  const pc=r.pire_cas;
  for(let i=0;i<pc.tau.length;i++)l.push([n(pc.tau[i]),n(pc.haut[i]),n(pc.bas[i])].join(";"));
  const st=r.statistique;
  if(st){
    l.push("","# oeil statistique : baignoire au seuil","tau_ui;ber");
    st.baignoire.tau.forEach((t,i)=>l.push(n(t)+";"+String(st.baignoire.ber[i])));
    l.push("","# contours de taux d'erreur","tau_ui;"+st.contours.map(c=>"haut_"+c.ber+";bas_"+c.ber).join(";"));
    st.tau.forEach((t,i)=>l.push([n(t)].concat(...st.contours.map(c=>[n(c.haut[i]),n(c.bas[i])])).join(";")));
  }
  l.push("","# reponse a un bit (excursion pleine)","t_s;v");
  const rb=r.reponse_bit;
  rb.v.forEach((v,i)=>l.push(n(rb.t0+i*rb.dt)+";"+n(v)));
  const mc=r.mode_commun;
  if(mc&&mc.courbe){
    l.push("","# mode commun au recepteur (premiers bits du PRBS)","t_ui;v_mc;v_diff");
    mc.courbe.v.forEach((v,i)=>l.push(n(i*mc.courbe.dt_ui)+";"+n(v)+";"+n(mc.courbe.v_diff[i])));
  }
  simTelecharger(l.join("\r\n"),simNomFichier("-oeil.csv"),"text/csv");
}

function simOeilOublier(){
  const eu=!!SIM_OEIL.res;
  SIM_OEIL.res=null; SIM_OEIL.err=""; SIM_OEIL.notes=[];
  return eu;
}
