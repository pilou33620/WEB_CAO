/* =============================================================================
   editeur-schematique — 15-import.js
   Import JSON défensif + sauvegarde automatique
   ============================================================================= */
"use strict";
/* --------------------------------------------------------------------------
   Import : rien de ce qui vient du fichier n'est cru sur parole.
   Une rotation de 45°, une abscisse absente ou un type inconnu suffisaient à
   produire un CS[undefined] et à figer tout le rendu.
   -------------------------------------------------------------------------- */
const ROT_OK={0:1,90:1,180:1,270:1};
function num(v,d){const n=+v;return Number.isFinite(n)?n:d;}
// coordonnées internes d'un symbole : quelques dizaines de pas, pas davantage
/* Un identifiant lu : entier de 1 à 1e9. Au-delà de 2^53, c.id++ ne change plus
   la valeur et la dédoublonnage de normPage tournait sans fin. */
function idLu(v,d){const n=Math.round(num(v,d));return n>=1&&n<=1e9?n:d;}
function clampIc(v){return Number.isFinite(v)?Math.max(-4000,Math.min(4000,v)):NaN;}
function normComp(c,i){
  if(!c||typeof c!=="object"||!hasType(c.type))return null;
  const def=LIB[c.type];
  const el={
    id:idLu(c.id,i+1),
    type:c.type,
    // pas d'accrochage ici : la grille est celle du profil, pas du document, et
    // les fils ne sont pas recalés — un composant déplacé quitterait ses fils
    x:Math.round(num(c.x,0)*1e4)/1e4, y:Math.round(num(c.y,0)*1e4)/1e4,
    rot:ROT_OK[num(c.rot,0)]?num(c.rot,0):0,
    mir:!!c.mir,
    ref:def.noRef?"":String(c.ref==null?"":c.ref).slice(0,32),
    value:String(c.value==null?(def.v||""):c.value).slice(0,240)
  };
  if(!def.noRef){
    const pk=String(c.pkg==null?"":c.pkg).trim().slice(0,PKG_MAX);
    if(pk)el.pkg=pk;
    if(c.csvMpn) el.csvMpn = String(c.csvMpn).slice(0, 100);
    if(c.csvPartName) el.csvPartName = String(c.csvPartName).slice(0, 100);
    if(c.mpn) el.mpn = String(c.mpn).slice(0, 100);
    if(c.manufacturer) el.manufacturer = String(c.manufacturer).slice(0, 100);
    if(c.specs && typeof c.specs === "object" && !Array.isArray(c.specs)){   // un tableau ou une valeur objet s'affichait « [object Object] »
      const sp = Object.fromEntries(Object.entries(c.specs).filter(([,v]) => typeof v === "string" || (typeof v === "number" && Number.isFinite(v))));
      if(Object.keys(sp).length) el.specs = sp;
    }
    if(c.specsProvenance) el.specsProvenance = String(c.specsProvenance).slice(0, 40);
    // ce que la LIB a posé (09-interaction.js, 24-lib-sync.js) : empreinte, symbole, modèle, description
    if(c.fpPcb) el.fpPcb = String(c.fpPcb).slice(0, 260);
    if(c.symSch) el.symSch = String(c.symSch).slice(0, 260);
    if(c.simModel) el.simModel = String(c.simModel).slice(0, 260);
    if(c.desc) el.desc = String(c.desc).slice(0, 500);
    if(c.datasheet_local) el.datasheet_local = String(c.datasheet_local).slice(0, 260);
    if(c.datasheet_url) el.datasheet_url = String(c.datasheet_url).slice(0, 500);
    if(c.datasheet_web) el.datasheet_web = String(c.datasheet_web).slice(0, 500);
    if(c.lcsc) el.lcsc = String(c.lcsc).slice(0, 50);
    if(c.mouser_part) el.mouser_part = String(c.mouser_part).slice(0, 50);
    if(c.digikey_part) el.digikey_part = String(c.digikey_part).slice(0, 50);
    if(c.distributeurs && typeof c.distributeurs === "object") el.distributeurs = c.distributeurs;
    if(Array.isArray(c.pinout)) el.pinout = c.pinout.filter(p=>p&&typeof p==="object").slice(0,1024)       // une entrée nulle faisait tomber l'ouverture
      .map(p=>({number:String(p.number||"").slice(0,32), name:String(p.name||"").slice(0,64)}));
    if(c.pinoutVerified) el.pinoutVerified = true;
    /* brochage par référence (25-brochage.js) : le texte de la LIB, la
       partie, et la table broche → patte, une patte courte par broche */
    if(c.brochage) el.brochage = String(c.brochage).slice(0, 600);
    if(c.part && /^[A-Za-z0-9]{1,4}$/.test(String(c.part))) el.part = String(c.part).toUpperCase();
    if(Array.isArray(c.pinMap) && c.pinMap.length <= 1024)         // autant que de broches d'un symbole schsym-1
      el.pinMap = c.pinMap.map(v => { const t = brochageListe(v).join("/"); return BROCHAGE_PATTES.test(t) ? t : ""; });
    if(el.pinMap && !el.pinMap.some(Boolean)) delete el.pinMap;
    if(el.pinMap && c.pinMapMain) el.pinMapMain = true;
    // types électriques saisis (31-erc.js) : un type connu ou "" (deviné)
    if(Array.isArray(c.pinTypes) && c.pinTypes.length <= 1024){
      const pt = c.pinTypes.map(v => ercTypeOk(v) ? v : "");
      if(pt.some(Boolean)) el.pinTypes = pt;
    }
    // variantes de montage où il n'est pas posé (réduites au modèle par loadDoc)
    const nm = varNormNonMonte(c.nonMonte);
    if(nm.length) el.nonMonte = nm;
  }
  /* Libellés déplacés à la main : deux nombres, bornés. Un décalage aberrant
     enverrait le repère à l'autre bout de la feuille, hors de toute prise. */
  for(const k of ["refOff","valOff"]){
    const d=c[k];
    if(!Array.isArray(d)||d.length!==2)continue;
    const x=clampIc(num(d[0],NaN)), y=clampIc(num(d[1],NaN));
    if(Number.isFinite(x)&&Number.isFinite(y)&&(x||y))el[k]=[Math.round(x),Math.round(y)];
  }
  const isIc = typeof def.pins === "function";
  const hasCustomPins = isIc || c.pinPos != null || c.pinNames != null || c.npins != null || c.icShape != null;
  if(hasCustomPins){
    if(c.icShape){
      el.icShape=(c.icShape==="quad")?"quad":(c.icShape==="libre")?"libre":"dip";
    }else if(isIc){
      el.icShape="dip";
    }
    const defaultN = isIc ? 8 : pinCount(el);
    const minN = el.icShape==="quad" ? IC_QUAD_MIN : (isIc ? 2 : 1);
    // un symbole à broches fixes (LIB, KiCad) en a jusqu'à 1024 : 64 tronquait les noms d'un MCU de 80 broches
    const fixes = !isIc && Array.isArray(def.pins) && c.pinPos == null;
    el.npins = Math.max(minN, Math.min(fixes ? Math.min(1024, def.pins.length) : 64, Math.round(num(c.npins, defaultN))));
    if(Array.isArray(c.pinNames)){
      el.pinNames = c.pinNames.slice(0, el.npins).map(v=>String(v==null?"":v).slice(0,32));
    }else if(isIc){
      el.pinNames = [];
    }
    // taille imposée au corps : sur la grille du symbole, et bornée
    const w=icStep(clampIc(num(c.icW,0))), hs=icStep(clampIc(num(c.icHs,0)));
    if(w>0)el.icW=w;
    if(hs>0)el.icHs=hs;
    /* Disposition libre : il faut exactement autant de couples que de broches,
       tous finis et sur la grille. À la moindre incohérence on retombe sur le
       rectangle — un symbole lisible vaut mieux qu'un symbole fidèle au
       fichier mais impossible à câbler. */
    if(el.icShape==="libre" || (Array.isArray(c.pinPos) && !isIc)){
      const src=Array.isArray(c.pinPos)?c.pinPos:null;
      const pos=(src&&src.length===el.npins)
        ? src.map(q=>Array.isArray(q)?[icStep(clampIc(num(q[0],NaN))),
                                       icStep(clampIc(num(q[1],NaN)))]:null)
        : null;
      if(pos&&pos.every(q=>q&&Number.isFinite(q[0])&&Number.isFinite(q[1]))){
        el.pinPos=pos;
      }else if(isIc){
        el.icShape="dip";
      }
    }
    const b=c.icBody;
    if(el.pinPos&&b&&typeof b==="object"){
      const r={x1:icStep(clampIc(num(b.x1,NaN))),y1:icStep(clampIc(num(b.y1,NaN))),
               x2:icStep(clampIc(num(b.x2,NaN))),y2:icStep(clampIc(num(b.y2,NaN)))};
      if(Object.values(r).every(Number.isFinite))el.icBody=r;
    }
  }
  return el;
}
function normWire(w){
  if(!w||typeof w!=="object")return null;
  const x1=+w.x1,y1=+w.y1,x2=+w.x2,y2=+w.y2;
  if(![x1,y1,x2,y2].every(Number.isFinite))return null;
  if(x1===x2&&y1===y2)return null;
  const o={x1,y1,x2,y2};
  if(w.bus)o.bus=true;
  const nm=String(w.net==null?"":w.net).trim().slice(0,255);   // même borne que les nets du PCB (dNet)
  if(nm)o.net=nm;
  // réglages d'affichage de l'étiquette du net portée par ce fil
  if(w.lblHide)o.lblHide=1;
  const d=w.lblOff;
  if(Array.isArray(d)&&d.length===2){
    const x=clampIc(+d[0]), y=clampIc(+d[1]);
    if(Number.isFinite(x)&&Number.isFinite(y)&&(x||y))o.lblOff=[Math.round(x),Math.round(y)];
  }
  return o;
}
const DRAWING_STYLES={dashed:1,solid:1,dotted:1};
function normDrawing(d,i){
  if(!d||typeof d!=="object")return null;
  const x1=snap(+d.x1),y1=snap(+d.y1),x2=snap(+d.x2),y2=snap(+d.y2);
  if(![x1,y1,x2,y2].every(Number.isFinite))return null;
  if(x1===x2&&y1===y2)return null;
  const shape=(d.shape==="rect"||d.type==="rect")?"rect":"line";
  const style=DRAWING_STYLES[d.style]?d.style:"dashed";
  const width=Math.max(1,Math.min(10,+d.width||2));
  const color=String(d.color||"#6b7280").slice(0,32);
  const label=String(d.label==null?"":d.label).slice(0,120);
  const id=idLu(d.id,i+1);
  const o={id,shape,type:shape,x1,y1,x2,y2,style,width,color,label};
  // zone fonctionnelle (room du PCB) : sans ces deux champs, un cadre de note décoché redevenait une zone à la réouverture
  if(typeof d.isZone==="boolean")o.isZone=d.isZone;
  if(d.category)o.category=String(d.category).slice(0,40);
  return o;
}
function normPage(p,i){
  const src=(p&&typeof p==="object")?p:{};
  const comps=(Array.isArray(src.comps)?src.comps:[]).map(normComp).filter(Boolean);
  // ids uniques garantis : un uid trop bas dans le fichier créerait des doublons
  const seen=new Set();
  let maxId=0;
  for(const c of comps){
    while(seen.has(c.id))c.id++;
    seen.add(c.id);
    if(c.id>maxId)maxId=c.id;
  }
  const rawD=Array.isArray(src.drawings)?src.drawings:[];
  const drawings=rawD.map(normDrawing).filter(Boolean);
  for(const d of drawings){
    while(seen.has(d.id))d.id++;
    seen.add(d.id);
    if(d.id>maxId)maxId=d.id;
  }
  const wires=(Array.isArray(src.wires)?src.wires:[]).map(normWire).filter(Boolean);
  splitWireArray(wires);          // un fichier importé arrive avec ses fils déjà scindés
  // le nom ne décide que pour un fichier d'avant le drapeau, et pour la première feuille
  // seule la première feuille peut être la racine : une autre marquée ainsi échapperait à l'ERC
  const isHier = i===0 && (typeof src.isHierarchy==="boolean" ? src.isHierarchy
    : (src.name==="Hiérarchie" || src.name==="Feuille hiérarchique"));
  const pObj = {
    name:String(src.name==null?(isHier?"Hiérarchie":("Feuille "+(i+1))):src.name).slice(0,60)||(isHier?"Hiérarchie":("Feuille "+(i+1))),
    isHierarchy: isHier,
    comps,
    wires,
    drawings,
    uid:Math.max(idLu(src.uid,1), maxId+1),
    scale:Math.max(.25,Math.min(4,num(src.scale,1))),
    ox:num(src.ox,0), oy:num(src.oy,0)
  };
  const rs=Math.round(num(src.refStart,0));
  if(rs>=1&&rs<=1e6)pObj.refStart=rs;         // au-delà, nextRef chercherait sans fin
  if(CARTOUCHE_FORMATS[src.format]){
    pObj.format=src.format;
    if(Number.isFinite(+src.pageX))pObj.pageX=+src.pageX;
    if(Number.isFinite(+src.pageY))pObj.pageY=+src.pageY;
  }
  // synoptique (feuille racine) : positions et titres saisis, par repère complet (une clé
  // tronquée ne retrouverait plus son composant) ; positions bornées à ±100 000
  const cleOk=k=>k!=="__proto__"&&k.length<=100;
  if(src.synPos && typeof src.synPos==="object"){
    const o={};
    for(const [k,v] of Object.entries(src.synPos).slice(0,2000))
      if(cleOk(k) && v && Math.abs(+v.x)<=1e5 && Math.abs(+v.y)<=1e5) o[k]={x:snap(+v.x),y:snap(+v.y)};
    pObj.synPos=o;
  }
  if(src.synTitres && typeof src.synTitres==="object"){
    const o={};
    for(const [k,v] of Object.entries(src.synTitres).slice(0,2000))
      if(cleOk(k) && typeof v==="string" && v.trim()) o[k]=v.trim().slice(0,40);
    pObj.synTitres=o;
  }
  return pObj;
}
function loadDoc(o, keepPage){
  let raw;
  if(Array.isArray(o.pages))raw=o.pages;
  else if(Array.isArray(o.comps)||Array.isArray(o.wires)||Array.isArray(o.drawings))raw=[{name:"Feuille 1",comps:o.comps,wires:o.wires,drawings:o.drawings,uid:o.uid}];
  else throw new Error("le fichier ne contient aucun schéma");
  if(!raw.length)throw new Error("le document ne contient aucune feuille");
  const symboles=schSymbolesDuDocument(o);   // ses symboles de la LIB : avant normPage, qui écarte les types inconnus
  const pages=raw.slice(0,200).map(normPage);
  let addedHier = false;
  if(!pages[0].isHierarchy){                 // normPage a déjà tranché, nom compris pour un vieux fichier
    pages.unshift(newHierPage("Hiérarchie"));
    addedHier = true;
  }
  const dropped=raw.reduce((n,p,i)=>
    n+((Array.isArray(p&&p.comps)?p.comps.length:0)-(pages[addedHier?i+1:i]?pages[addedHier?i+1:i].comps.length:0)),0);
  push();
  S.pages=pages;
  S.symboles=symboles;
  S.netClasses={};
  const nc=(o.netClasses&&typeof o.netClasses==="object")?o.netClasses:{};
  for(const k in nc)if(NET_CLASSES.includes(nc[k]))S.netClasses[k]=nc[k];
  /* variantes de montage : un composant ne garde que celles que le document
     déclare -- une variante supprimée à la main ne le laisse pas « non monté » */
  S.variantes=varNorm(o.variantes);
  S.cartoucheInfo=cartoucheInfoNorm(o.cartouche);
  /* contraintes de nets pour le PCB : les bornes de commun/contraintes.js */
  S.contraintes={nets:cmNormNets(o.contraintes&&o.contraintes.nets),
                 groupes:cmNormGroupes(o.contraintes&&o.contraintes.groupes)};
  S.ercMatrice=ercMatriceNorm(o.ercMatrice);
  S.busAlias=busAliasNorm(o.busAlias);
  for(const p of S.pages) for(const c of p.comps){
    if(!c.nonMonte)continue;
    const nm=varNormNonMonte(c.nonMonte,S.variantes);
    if(nm.length)c.nonMonte=nm;else delete c.nonMonte;
  }
  if(keepPage && o.page!==undefined){
    const reqP = Math.round(num(o.page, 0));
    const targetP = addedHier ? (reqP + 1) : reqP;
    loadPage(Math.max(0, Math.min(S.pages.length - 1, targetP)));
  }else{
    loadPage(0);   // à l'ouverture d'un projet, on s'ouvre sur la première page (feuille racine)
  }
  buildTabs();refreshPanels();fit();
  return dropped;
}
document.getElementById("fileIn").onchange=e=>{
  const f=e.target.files[0];
  e.target.value="";
  if(!f)return;
  if(f.size>25*1024*1024){alert("Fichier trop volumineux (limite 25 Mo).");return;}
  const rd=new FileReader();
  rd.onerror=()=>alert("Lecture impossible : le fichier n'a pas pu être lu.");
  rd.onload=()=>{
    try{
      const dropped=loadDoc(JSON.parse(rd.result));
      if(typeof profNoterDocument==="function")profNoterDocument("schema",f.name);
      document.getElementById("fHint").textContent = dropped
        ? dropped+" élément(s) ignoré(s) : type inconnu ou coordonnées invalides."
        : "Document importé.";
    }catch(err){
      alert("Lecture impossible : "+err.message);
    }
  };
  rd.readAsText(f);
};

/* --------------------------------------------------------------------------
   Annonce de la netlist au PCB + confirmation de sortie
   Plus de sauvegarde automatique dans le navigateur : une copie gardée là
   finissait par concurrencer, en plus vieille, le fichier du projet que git
   tient à jour. Le dossier du projet fait foi ; ne rien perdre en partant,
   c'est la confirmation de sortie qui s'en charge, et le brouillon que la
   sauvegarde automatique pose à côté du document du projet toutes les 30 s
   (commun/projet-disque.js, projdBrouillonTic).
   -------------------------------------------------------------------------- */
const BAK="schemedit.autosave";      // ancienne sauvegarde : effacée au démarrage
/* dernière netlist annoncée aux autres onglets : tant que le schéma reste
   « modifié », autosave() passe toutes les 4 s, et chaque annonce fait
   recalculer l'ECO complet côté PCB -- on n'annonce que ce qui a changé */
/* shortcut: la netlist est recalculée à chaque passage tant que S.dirty, même
   sans retouche (bomRows ne cherche plus qu'une fois par valeur au catalogue) ;
   poser un compteur de modifications si l'à-coup se voit encore sur iPad. */
let AUTOSAVE_NL_DIFFUSEE=null;
function autosave(){
  if(!S.dirty)return;
  try{
    const nl=(typeof netlistText==="function")?netlistText():null;
    // comparée sans son en-tête : la 2e ligne porte l'heure, toujours neuve
    const cle=nl?nl.split("\n").slice(2).join("\n"):nl;
    if(cle!==AUTOSAVE_NL_DIFFUSEE&&typeof sessDiffuserSchemaModif==="function"){
      sessDiffuserSchemaModif({netlist:nl});
      AUTOSAVE_NL_DIFFUSEE=cle;
    }
  }catch(_){/* contexte restreint : on continue sans */}
}
function clearBackup(){try{localStorage.removeItem(BAK);}catch(_){}}
setInterval(autosave,4000);
if(typeof projdBrouillonTic==="function")
  setInterval(function(){projdBrouillonTic("schema",S.dirty,function(){return schDocCourant(true);});},30000);
window.addEventListener("beforeunload",e=>{
  autosave();
  /* Changer d'outil met le schéma en session (commun/session.js) : rien à
     perdre, donc rien à demander. La question reste posée pour une vraie
     fermeture d'onglet, elle, sans retour. */
  if(sessQuitte())return;
  if(!S.dirty)return;
  e.preventDefault();e.returnValue="";
});

/* --------------------------------------------------------------------------
   Session d'onglet : le schéma attend le retour de l'utilisateur
   Passer au routage puis revenir vérifier une valeur ne doit rien coûter. Le
   document, la feuille courante, le cadrage et l'état « modifié » partent en
   session et reviennent tels quels. C'est plus fin que la sauvegarde
   automatique ci-dessus, qui elle vise le plantage et demande confirmation :
   ici, l'utilisateur n'a rien perdu, il n'y a donc rien à lui demander.
   -------------------------------------------------------------------------- */
/* Cross-probing vers le PCB : ce que « voir sur le PCB » doit y chercher.
   Un seul composant sélectionné d'abord -- « ce R1 précisément » --, et à
   défaut le net du premier fil sélectionné : cliquer un fil suffit, pas
   besoin de connaitre son nom. Rien de sélectionné -> rien à sonder, le clic
   sur « Éditeur PCB » reste la navigation simple d'avant. */
function schSonde(cible){
  if(cible!=="pcb")return null;
  if(S.sel.size===1){
    const el=S.comps.find(c=>c.id===[...S.sel][0]);
    if(el&&el.ref)return {quoi:"ref",valeur:el.ref};
  }
  if(S.selW.size){
    const w=[...S.selW][0];
    const n=nets().byWire.get(w);
    if(n&&n.name)return {quoi:"net",valeur:n.name};
  }
  return null;
}
function sessionSchema(){
  const curProj=(typeof projNom==="function"?projNom():"");
  const repris=sessBrancher("schema",()=>({
    doc:JSON.parse(serialize()),
    netlist:(typeof netlistText==="function"?netlistText():null),
    sale:S.dirty,
    projet:curProj
  }),schSonde);
  if(!repris)return false;
  if(repris.etat && repris.etat.projet!==undefined && repris.etat.projet!==curProj){
    return false;
  }
  /* Projet ouvert et rien de non enregistré dans la session : le fichier du
     projet dit la même chose, ou mieux. La session ne passe devant lui que
     pour sauver un travail pas encore écrit — sinon un schéma mis de côté
     vide (outil ouvert avant que le projet soit lu, puis onglet quitté)
     masquerait pour toujours celui du dossier. */
  if(curProj && repris.etat && !repris.etat.sale)return false;
  try{
    loadDoc(repris.etat.doc, true);        // normPage() vérifie tout au passage
  }catch(_){
    sessEffacer("schema");
    return false;
  }
  S.hist.length=0;S.redo.length=0;   // l'historique de la démo n'a plus de sens
  const p=S.pages[S.page];
  if(p){                             // loadDoc() recadre : on reprend la vue
    S.scale=p.scale||1;S.ox=p.ox||0;S.oy=p.oy||0;p.viewed=true;
  }
  S.dirty=!!repris.etat.sale;
  draw();
  document.getElementById("fHint").textContent=
    "Schéma repris dans l'état où vous l'aviez laissé en changeant d'outil"+
    (S.dirty?" — pensez à l'enregistrer avant de fermer l'onglet.":".");
  return true;
}
