"use strict";
/* ==========================================================================
   Éditeur PCB — outils
   Historique, sélection, tracé, zones, contour, saisie clavier, souris.
   ========================================================================== */

/* ==========================================================================
   Historique
   ========================================================================== */
function docObj(){
  linkSync();                  // les liens des pistes, à jour de la carte
  return {format:"pcbedit-1",cu:S.cu,cuL:S.cuL,stack:S.stack,show:S.show,
          board:S.board,rule:S.rule,
          classes:S.classes,netClass:S.netClass,netClassAuto:S.netClassAuto,
          dpPairs:S.dpPairs,dpRules:S.dpRules,dpSchema:S.dpSchema,netBruyants:S.netBruyants||[],
          origin:S.origin,fabOrigin:S.fabOrigin,
          fps:S.fps,tracks:S.tracks,vias:S.vias,zones:S.zones,cuts:S.cuts,
          holes:S.holes||[],
          drawings:S.drawings||[],
          interdits:interditsListe(),
          mecaNoms:S.mecaNoms||{},
          pinoutAcquits:S.pinoutAcquits||{},
          pilotes:S.pilotes||{},
          drcExclus:S.drcExclus||[],
          drcGravites:S.drcGravites||{},
          fabExclus:S.fabExclus||[],
          anim3dEtiq:Array.isArray(S.anim3dEtiq)?S.anim3dEtiq:null,
          cartouche:S.cartouche||"",
          cartoucheInfo:S.cartoucheInfo||{},
          variantes:S.variantes,
          groupes:groupesPropres(),
          dessin:S.dessin||null,
          contraintes:S.contraintes,
          rf:normRf(S.rf),
          active:S.active,nextId:S.nextId};
}
/* L'HISTORIQUE N'EMPORTE PAS LE TEXTE DES MODÈLES RF : un .s2p importé pèse
   des centaines de kilo-octets, et l'historique garde quatre-vingts
   instantanés. Chaque texte est rangé une fois dans `RF_TEXTES` et
   l'instantané n'en garde que la clé — un Ctrl+Z rend donc exactement les
   modèles de l'instantané, sans les recopier. */
function serialize(){
  const d=docObj();
  for(const m of Object.values(d.rf.modeles)){m.cle=rfTexteId(m.texte);delete m.texte;}
  return JSON.stringify(d);
}
/* en plein tracé (Suppr, U, ouverture…), le tracé est d'abord posé : son
   instantané d'avant le geste passe avant celui-ci, l'historique reste dans l'ordre */
function push(){if(S.route)commitRoute();if(S.dp)dpCommit();pushSnap(null);}
/* Un instantané choisi plutôt que l'instant présent. Le tracé s'en sert : le
   shove écarte du cuivre dès le premier clic, bien avant le dépôt, si bien que
   l'état à retenir pour un Ctrl+Z est celui d'AVANT le geste — pas celui d'un
   tracé à moitié fait, cuivre déjà poussé et pistes pas encore posées. */
/* Quatre-vingts instantanés, mais pas au-delà d'un budget de mémoire : sur
   une grosse carte (vingt mille pistes, trois mégaoctets de texte par
   instantané), quatre-vingts copies pèseraient près d'un demi-gigaoctet. On
   garde alors les plus récents qui tiennent dans le budget — toujours au moins
   le dernier, pour qu'un Ctrl+Z reste possible.
   Les lots de Claude (canal de pilotage) poussent un instantané marqué d'une espace
   finale, que JSON.parse ignore (ECRITURE_CAO.pousser). Pile pleine, deux lots de Claude
   d'affilée se fondent en un avant qu'une étape plus ancienne ne parte : un flot de cartes
   appliquées directement ne chasse pas les étapes de l'utilisateur. */
const UNDO_MAX=80, UNDO_BUDGET=48e6;       // en caractères (≈ 96 Mo en mémoire)
function histBorner(pile){
  let tot=0;
  for(const t of pile)tot+=t.length;
  while(pile.length>UNDO_MAX||(pile.length>1&&tot>UNDO_BUDGET)){
    const k=pile.findIndex((t,i)=>i>0&&t.endsWith(" ")&&pile[i-1].endsWith(" "));
    tot-=pile.splice(Math.max(k,0),1)[0].length;
  }
}
function pushSnap(snap){
  if(typeof fpGardeArmer==="function")fpGardeArmer();
  S.undo.push(snap||serialize());
  if(FP_GARDE&&FP_GARDE.snap==null)FP_GARDE.snap=S.undo[S.undo.length-1];
  histBorner(S.undo);
  S.redo.length=0;S.dirty=true;
}
/* ==========================================================================
   Lecture d'un document — rien de ce qui vient du fichier n'est cru sur parole
   Un .json peut venir d'une version antérieure, avoir été retouché à la main
   ou être franchement hostile. Chaque enregistrement est donc reconstruit
   champ par champ : types forcés, bornes appliquées, enregistrements
   inutilisables écartés. C'est le pendant de normComp() côté schématique.

   Les panneaux échappent déjà ce qu'ils affichent ; ce qu'on évite ici, c'est
   qu'une valeur absurde — couche inexistante, largeur négative, polygone à un
   sommet, couleur qui n'est pas une couleur — traverse le rendu, le DRC et
   les fichiers de fabrication.

   Contrainte forte : la normalisation doit être NEUTRE sur un document que
   l'éditeur a lui-même produit, parce que loadDoc() sert aussi à annuler et
   rétablir. Un essai du banc vérifie qu'un aller-retour ne change rien.
   ========================================================================== */
/* La simulation RF : deux ports, les modèles importés, les exclus. Un modèle
   porte son texte, ou — dans un instantané d'historique — la clé de ce texte
   dans `RF_TEXTES` (voir `serialize`). */
const RF_TEXTES=new Map(), RF_IDS=new Map();
function rfTexteId(t){
  let id=RF_IDS.get(t);
  if(!id){id="t"+(RF_IDS.size+1);RF_IDS.set(t,id);RF_TEXTES.set(id,t);}
  return id;
}
/* clés qu'un objet littéral prend pour son prototype : une clé « __proto__ » lue
   d'un fichier remplaçait celui de la table des modèles RF */
const CLES_HERITEES=new Set(["__proto__","constructor","prototype"]);
function normRf(src){
  if(!src||typeof src!=="object")return {ports:[null,null],modeles:{},exclus:[],broches:{},variantes:{}};
  const port=p=>(p&&typeof p==="object"&&p.ref!=null&&p.pin!=null)
    ? {ref:dStr(p.ref,64), pin:dStr(p.pin,16),
       re:dRange(p.re,50,1e-6,1e6), im:dRange(p.im,0,-1e6,1e6)}
    : null;
  const ports=Array.isArray(src.ports)?src.ports:[];
  const modeles={};
  if(src.modeles&&typeof src.modeles==="object")
    for(const [ref,m] of Object.entries(src.modeles)){
      const t=m&&(typeof m.texte==="string"?m.texte:RF_TEXTES.get(m.cle));
      if(typeof t==="string"&&t.length<=16e6&&!CLES_HERITEES.has(dStr(ref,64)))
        modeles[dStr(ref,64)]={nom:dStr(m.nom,128), texte:t};
    }
  const broches={};
  if(src.broches&&typeof src.broches==="object")
    for(const [cle,z] of Object.entries(src.broches))
      if(z&&typeof z==="object"&&!CLES_HERITEES.has(dStr(cle,80)))
        broches[dStr(cle,80)]={re:dRange(z.re,0,-1e9,1e9),
                               im:dRange(z.im,0,-1e9,1e9)};
  const variantes={};
  if(src.variantes&&typeof src.variantes==="object")
    for(const [ref,nom] of Object.entries(src.variantes))
      if(typeof nom==="string"&&!CLES_HERITEES.has(dStr(ref,64)))variantes[dStr(ref,64)]=dStr(nom,256);
  return {ports:[port(ports[0]),port(ports[1])], modeles:modeles,
          exclus:(Array.isArray(src.exclus)?src.exclus:[])
                   .slice(0,500).map(r=>dStr(r,64)),
          broches:broches, variantes:variantes};
}
function dNum(v,def){const n=+v;return Number.isFinite(n)?n:def;}
function dRange(v,def,min,max){return clamp(dNum(v,def),min,max);}
function dInt(v,def,min,max){return Math.round(dRange(v,def,min,max));}
function dStr(v,max){return String(v==null?"":v).slice(0,max);}
function dNet(v){return dStr(v,255).trim();}   // KiCad ne borne pas ses noms de nets
/* une couleur de couche finit dans un attribut style : on n'accepte que la
   notation produite par le sélecteur de couleur */
const HEX_COLOR=/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
function dColor(v,def){
  const s=String(v==null?"":v).trim();
  return HEX_COLOR.test(s)?s:def;
}
/* La matrice des natures de cuivre. Seules les cases que le modèle connaît
   survivent : une clé inventée n'entrerait nulle part dans le contrôle, mais
   elle traverserait l'aller-retour du document et fausserait la comparaison du
   banc d'essai. Une case à zéro ne se stocke pas — c'est l'état d'usine. */
function dMat(v){
  const src=(v&&typeof v==="object")?v:{};
  const out={};
  for(const a of DRC_ORDER)
    for(const b of DRC_ORDER){
      if(a==="hole"||b==="hole"||!matHas(a,b))continue;   // trou/trou vit dans `hole`
      const k=matKey(a,b);
      if(out[k]!==undefined)continue;
      const n=+src[k];
      if(Number.isFinite(n)&&n>0)out[k]=clamp(n,0,100);
    }
  return out;
}
/* Pastilles posées à la main. Une pastille sans centre exploitable est
   écartée ; si rien ne reste, l'empreinte redevient paramétrique — mieux vaut
   une empreinte calculée qu'une empreinte sans cuivre. Le champ produit est
   exactement celui de padClone(), sans quoi l'aller-retour d'un document ne
   serait plus neutre : les sommets d'un polygone, le chanfrein et les
   branches thermiques passent donc aussi. Ils manquaient — un Ctrl+Z, une
   reprise de session ou un rechargement rendaient un polygone sans sommets et
   un chanfrein aux valeurs d'usine. Un polygone de moins de trois sommets
   exploitables redevient un rectangle à angles droits de même encombrement. */
function dPads(a){
  if(!Array.isArray(a))return null;
  const out=[];
  for(const q of a){
    if(!q||typeof q!=="object")continue;
    const x=+q.x, y=+q.y;
    if(!Number.isFinite(x)||!Number.isFinite(y))continue;
    const o={n:dInt(q.n,out.length+1,1,4096),
             x:clamp(r4(x),-COORD,COORD), y:clamp(r4(y),-COORD,COORD),
             w:r4(dRange(q.w,1,0.05,200)), h:r4(dRange(q.h,1,0.05,200)),
             shape:padShape(q.shape), drill:r4(dRange(q.drill,0,0,200)),
             rot:padRot(q.rot)};
    if(o.shape==="poly"){
      const pts=dPts(Array.isArray(q.pts)?q.pts.map(p=>Array.isArray(p)?{x:p[0],y:p[1]}:p):null,3);
      if(pts)o.pts=pts.map(p=>({x:r4(clamp(p.x,-200,200)),y:r4(clamp(p.y,-200,200))}));
      else o.shape="sharp";
    }
    if(o.shape==="chamfer"||q.chamfer!=null){
      o.chamfer=r4(dRange(q.chamfer,Math.min(o.w,o.h)*0.25,0,100));
      const cc=q.chamferCorners;
      if(cc==="all"||cc==="pin1")o.chamferCorners=cc;
      else if(Array.isArray(cc))o.chamferCorners=[0,1,2,3].map(i=>!!cc[i]);
    }
    if(q.thermalSpokes!=null)o.thermalSpokes=dInt(q.thermalSpokes,4,1,8);
    if(q.thermalAngle!=null)o.thermalAngle=padRot(q.thermalAngle);
    if(q.thermalWidth!=null)o.thermalWidth=r4(dRange(q.thermalWidth,0.3,0.05,50));
    if(q.thermalGap!=null)o.thermalGap=r4(dRange(q.thermalGap,0.3,0,50));
    if(LIAISONS_PASTILLE.includes(q.connexion))o.connexion=q.connexion;
    /* nom d'origine de la broche (« A1 », « K ») : le numéro reste l'entier
       qui porte le net, le nom n'est qu'une étiquette qui l'accompagne */
    const nom=padNom(q.nom);
    if(nom||typeof q.nom==="string")o.nom=nom;   // vide : pastille sans numéro (padNom, 01-core.js)
    if(+q.clr>0)o.clr=r4(dRange(q.clr,0,0,50));   // isolement propre de la pastille
    /* perçage oblong : longueur hors tout, plus grande que la largeur (drill) */
    if(o.drill>0&&+q.slot>o.drill)o.slot=r4(dRange(q.slot,o.drill,o.drill,200));
    if(q.mask!=null&&isFinite(+q.mask))o.mask=r4(clamp(+q.mask,-5,5));
    if(q.noMask)o.noMask=true;
    if(q.paste!=null&&isFinite(+q.paste))o.paste=r4(clamp(+q.paste,-5,5));
    if(q.noPaste)o.noPaste=true;
    if(q.parCouche&&typeof q.parCouche==="object"){
      const pc={};
      for(const k in q.parCouche){
        const li=(k==="int"||k==="bas")?k:+k, e=q.parCouche[k];
        if(typeof li==="number"&&(!Number.isInteger(li)||li<0||li>=CU_MAX))continue;
        if(!e||typeof e!=="object")continue;
        if(e.shape==="aucune"){pc[li]={shape:"aucune"};continue;}
        const r={shape:padShape(e.shape),w:r4(dRange(e.w,o.w,0.05,200)),h:r4(dRange(e.h,o.h,0.05,200))};
        if(r.shape==="poly"){
          const pts=dPts(e.pts,3);
          if(pts)r.pts=pts.map(p=>({x:r4(clamp(p.x,-200,200)),y:r4(clamp(p.y,-200,200))}));
          else r.shape="sharp";
        }
        if(e.chamfer!=null)r.chamfer=r4(dRange(e.chamfer,0,0,100));
        pc[li]=r;
      }
      if(Object.keys(pc).length)o.parCouche=pc;
    }
    out.push(o);
  }
  if(!out.length)return null;
  for(const q of out){
    const lim=r4(Math.min(q.w,q.h)-0.05);
    if(q.drill>0&&q.drill>lim)q.drill=Math.max(0.05,lim);
  }
  return out;
}
/* trous NPTH d'une empreinte : mêmes bornes qu'un trou de carte (normHole),
   sans identifiant — un trou d'empreinte suit l'empreinte, il ne se
   sélectionne pas seul */
function dHoles(a){
  if(!Array.isArray(a))return null;
  const out=[];
  for(const h of a){
    if(!h||typeof h!=="object")continue;
    const x=+h.x, y=+h.y;
    if(!Number.isFinite(x)||!Number.isFinite(y))continue;
    const o={x:clamp(r4(x),-COORD,COORD), y:clamp(r4(y),-COORD,COORD), d:r4(dRange(h.d,3.2,0.4,30.0))};
    trouOblong(h,o);
    out.push(o);
  }
  return out.length?out:null;
}
/* Trou oblong : `w` longueur hors tout (plus grande que la largeur `d`),
   `rot` angle de la longueur en degrés. Sinon le trou reste rond, sans clé. */
function trouOblong(h,o){
  if(!(+h.w>o.d))return;
  o.w=r4(dRange(h.w,o.d,o.d,60));
  const r=padRot(h.rot);
  if(r)o.rot=r;
}
/* rectangle de sérigraphie imposé : quatre nombres, ordonnés, non dégénéré */
function dBody(b){
  if(!b||typeof b!=="object")return null;
  const v=[+b.x1,+b.y1,+b.x2,+b.y2];
  if(!v.every(Number.isFinite))return null;
  const o={x1:clamp(r4(Math.min(v[0],v[2])),-COORD,COORD),
           y1:clamp(r4(Math.min(v[1],v[3])),-COORD,COORD),
           x2:clamp(r4(Math.max(v[0],v[2])),-COORD,COORD),
           y2:clamp(r4(Math.max(v[1],v[3])),-COORD,COORD)};
  if(o.x2-o.x1<0.1)o.x2=r4(o.x1+0.1);
  if(o.y2-o.y1<0.1)o.y2=r4(o.y1+0.1);
  return o;
}
const COORD=5e3;                    // garde-fou de coordonnée, en mm : au-delà, les index spatiaux gèlent l'onglet
const TRK_MAX=2000;                 // étendue admise d'une piste lue d'un fichier, en mm
const FPD_MAX=5000;                  // dessins par empreinte (normFp)

/* polygone : les sommets exploitables, ou null s'il en reste moins de `min` */
function dPts(a,min){
  if(!Array.isArray(a))return null;
  const out=[];
  for(const p of a){
    if(!p||typeof p!=="object")continue;
    const x=+p.x, y=+p.y;
    if(!Number.isFinite(x)||!Number.isFinite(y))continue;
    out.push({x:clamp(x,-COORD,COORD),y:clamp(y,-COORD,COORD)});
  }
  return out.length>=min?out:null;
}
/* broche -> net : on garde les numéros de broche entiers positifs, même
   au-delà du nombre de broches courant — réduire `pins` puis l'augmenter
   à nouveau doit retrouver les nets. */
function dNets(o){
  const out={};
  if(!o||typeof o!=="object")return out;
  for(const k in o){
    const n=+k;
    if(!Number.isInteger(n)||n<1||n>4096)continue;
    const net=dNet(o[k]);
    if(net)out[n]=net;
  }
  return out;
}
function normLayer(L,i,n){
  const src=(L&&typeof L==="object")?L:{};
  const custom=!!src.custom;
  const out={
    name:dStr(src.name,40).trim()||cuLabel(i,n),
    custom:custom,
    color:dColor(src.color,cuColor(i,n)),
    vis:src.vis!==false
  };
  /* le rôle « plan » et son net font partie de la forme d'une couche
     (setCuCount les écrit toujours) : on les conserve tels quels, loadDoc()
     en fait son affaire ensuite. */
  out.plane=!!src.plane;
  out.net=dNet(src.net);
  /* le rôle est la lecture humaine de ce couple : signal, mixte, plan de masse,
     plan d'alimentation, blindage. Il ne peut pas contredire `plane`. */
  out.role=coherentRole(dStr(src.role,16),out.plane,out.net);
  out.negatif=!!src.negatif;      // plan écrit en négatif au Gerber (50-couches.js)
  return out;
}
/* Empilage physique. Les longueurs sont imposées par le nombre de couches,
   les listes fermées le sont vraiment — un `finish` inventé finirait dans la
   feuille d'empilage envoyée au fabricant — et le reste est borné. */
function normStack(s,cu){
  const def=stackDefaults(cu);
  const src=(s&&typeof s==="object")?s:{};
  const one=(v,list,d)=>{const x=dStr(v,48);return list.indexOf(x)>=0?x:d;};
  const out={
    target:dRange(src.target,def.target,0.05,50),
    finish:one(src.finish,FINISHES,def.finish),
    maskT:dRange(src.maskT,def.maskT,0,1),
    maskEr:dRange(src.maskEr,def.maskEr,1,20),
    maskColor:one(src.maskColor,MASK_COLORS,def.maskColor),
    silkColor:one(src.silkColor,SILK_COLORS,def.silkColor),
    cu:[],di:[]
  };
  const sc=Array.isArray(src.cu)?src.cu:[], sd=Array.isArray(src.di)?src.di:[];
  for(let i=0;i<cu;i++){
    const o=(sc[i]&&typeof sc[i]==="object")?sc[i]:{};
    const c={t:dRange(o.t,def.cu[i].t,0.001,2)};
    /* rugosité (01-core.js) : écrite seulement si elle compte */
    const rug=rugNorm(o.rug);
    if(rug)c.rug=rug;
    out.cu.push(c);
  }
  for(let i=0;i<diCount(cu);i++){
    const o=(sd[i]&&typeof sd[i]==="object")?sd[i]:{};
    const d=def.di[Math.min(i,def.di.length-1)];
    const k=dStr(o.k,16);
    out.di.push({k:Object.hasOwn(DI_KIND,k)?k:d.k,
                 t:dRange(o.t,d.t,0.005,20),
                 er:dRange(o.er,d.er,1,30),
                 df:dRange(o.df,d.df,0,1),
                 mat:dStr(o.mat,40).trim()||d.mat});
  }
  /* règles de contre-perçage (01-core.js) : écrites seulement s'il y en a,
     un document qui n'en parle pas se relit à l'identique */
  const cp=cpNormRegles(src.cp,cu);
  if(cp.length)out.cp=cp;
  /* options de modèle (diélectrique causal, modèle de via) : de même */
  const sim=simModelesNorm(src.sim);
  if(sim)out.sim=sim;
  /* séquence de pressages (01-core.js) : de même */
  const press=pressNorm(src.press,cu,out.di);
  if(press.length)out.press=press;
  // micro-vias empilés acceptés ou refusés par le fabricant ; muet = à confirmer
  if(src.microEmpile==="oui"||src.microEmpile==="non")out.microEmpile=src.microEmpile;
  return out;
}
function normClass(c,i){
  const src=(c&&typeof c==="object")?c:{};
  const via=dRange(src.via,0.8,0.2,20);
  const out={
    name:dStr(src.name,40).trim()||("Classe "+(i+1)),
    w:dRange(src.w,0.3,0.05,50),
    clr:dRange(src.clr,0.25,0.02,50),
    via:via,
    /* r3 sur la borne seulement : un perçage légitime garde sa précision,
       mais un perçage aberrant ne se replie pas sur 0.15000000000000002 */
    drill:dRange(src.drill,Math.min(0.4,via-0.1),0.05,r3(via-0.05))
  };
  /* largeurs par couche (classWidth) : présentes seulement si l'une vaut */
  if(src.wL&&typeof src.wL==="object"&&!Array.isArray(src.wL)){
    const wL={};
    for(const k of Object.keys(src.wL)){
      const l=+k, v=+src.wL[k];
      if(Number.isInteger(l)&&l>=0&&l<64&&Number.isFinite(v)&&v>=0.05&&v<=50)wL[l]=v;
    }
    if(Object.keys(wL).length)out.wL=wL;
  }
  return out;
}
/* ---------- paires différentielles et leurs règles ----------
   Une paire ne vaut que par ses deux nets : sans eux, ou s'ils sont les mêmes,
   l'enregistrement ne décrit rien et part à la poubelle. La règle, elle, se
   borne comme une classe de net — et son identifiant se recopie tel quel :
   c'est une étiquette, pas une valeur à recalculer. */
function normDpPair(d,i){
  if(!d||typeof d!=="object")return null;
  const p=dNet(d.p), n=dNet(d.n);
  if(!p||!n||p===n)return null;
  return {id:dInt(d.id,i+1,1,1e9),
          name:dStr(d.name,40).trim()||("PAIRE"+(i+1)),
          p:p,n:n};
}
function normDpRule(d,i,cu){
  const src=(d&&typeof d==="object")?d:{};
  const F=DP_FALLBACK;
  const num=(v,def)=>dRange(v,def,0.01,100);
  const out={
    name:dStr(src.name,40).trim()||("PairesDiff_"+(i+1)),
    comment:dStr(src.comment,120),
    uid:dStr(src.uid,16).replace(/[^A-Za-z0-9]/g,""),
    scope:dStr(src.scope,40).trim(),
    allLayers:src.allLayers===undefined?true:!!src.allLayers,
    minW:num(src.minW,F.minW), prefW:num(src.prefW,F.prefW),
    maxW:num(src.maxW,F.maxW),
    minGap:num(src.minGap,F.minGap), prefGap:num(src.prefGap,F.prefGap),
    maxGap:num(src.maxGap,F.maxGap),
    maxUncoupled:dRange(src.maxUncoupled,F.maxUncoupled,0,1e4),
    useImp:!!src.useImp,
    imp:dpProfile(dStr(src.imp,8))?dStr(src.imp,8):"",
    layers:{}
  };
  /* Les retouches couche par couche : seules celles qui visent une couche
     existante et qui portent au moins une valeur exploitable sont gardées. */
  const L=(src.layers&&typeof src.layers==="object")?src.layers:{};
  for(const k in L){
    const i2=Math.round(+k);
    if(!Number.isFinite(i2)||i2<0||i2>=cu)continue;
    const o=(L[k]&&typeof L[k]==="object")?L[k]:{};
    const row={};
    for(const key of DP_KEYS)
      if(Number.isFinite(+o[key]))row[key]=num(o[key],out[key]);
    if(Object.keys(row).length)out.layers[i2]=row;
  }
  return out;
}
/* Pont de nets (net-tie) : true réunit toutes les pastilles de l'empreinte ;
   une liste de groupes ([["1","2"],["3","4"]], numéros ou noms de pastilles,
   comme le net_tie_pad_groups de KiCad) ne réunit que celles d'un même groupe. */
function netTieNorm(v){
  if(v===true)return true;
  if(!Array.isArray(v))return null;
  const g=v.filter(Array.isArray).slice(0,64)
    .map(l=>[...new Set(l.map(x=>String(x==null?"":x).trim().slice(0,16)).filter(Boolean))].slice(0,256))
    .filter(l=>l.length>=2);
  return g.length?g:null;
}
function padNomTie(q){return q.nom!=null&&q.nom!==""?String(q.nom):String(q.n);}
function netTieRelie(fp,a,b){
  const t=fp&&fp.netTie;
  if(t===true)return true;
  return Array.isArray(t)&&t.some(g=>g.includes(padNomTie(a))&&g.includes(padNomTie(b)));
}
/* Texte du panneau : « 1,2 ; 3,4 », vide = toute l'empreinte ; et retour. */
function netTieTexte(t){return Array.isArray(t)?t.map(g=>g.join(",")).join(" ; "):"";}
function netTieLire(txt){
  const s=String(txt||"").trim();
  return s?netTieNorm(s.split(";").map(g=>g.split(",")))||true:true;
}
function normFp(f,i){
  if(!f||typeof f!=="object")return null;
  const style=Object.hasOwn(STYLES,f.style)?f.style:defaultStyle(dInt(f.pins,2,1,4096));
  const g=defaultGeom(style);
  const out={
    id:dInt(f.id,i+1,1,1e9),
    ref:dStr(f.ref,32).trim()||("U"+(i+1)),
    value:dStr(f.value,240),
    pkg:dStr(f.pkg,120),            // PKG_MAX du schéma : le boîtier relie les deux éditeurs
    pins:dInt(f.pins,2,1,4096),
    style:style,
    pitch:dRange(f.pitch,g.pitch,0.05,100),
    span:dRange(f.span,g.span,0.05,1000),
    x:dRange(f.x,0,-COORD,COORD),
    y:dRange(f.y,0,-COORD,COORD),
    /* angle quelconque, ramené dans [0, 360[ au millième de degré : tout le
       reste (padsWorld, DRC, Gerber, placement) calcule déjà en cosinus et
       sinus. Une carte importée garde ainsi ses composants à 30° ou à 12,5°. */
    rot:padRot(f.rot),
    side:f.side?1:0,
    nets:dNets(f.nets)
  };
  if(f.lcsc)out.lcsc=dStr(f.lcsc,50);
  if(f.refRot!=null&&padRot(f.refRot))out.refRot=padRot(f.refRot);
  if(+f.refSize>0)out.refSize=clamp(+f.refSize,0.5,25);
  if(+f.refWidth>0)out.refWidth=clamp(+f.refWidth,0.05,5);
  /* décalages du repère et de la valeur : présents seulement si déplacés */
  for(const k of ["refOffX","refOffY","valOffX","valOffY"])
    if(f[k]!=null&&Number.isFinite(+f[k]))out[k]=clamp(+f[k],-COORD,COORD);
  /* métadonnées de bibliothèque (LIB_composants.csv) */
  /* variantes de montage où l'empreinte n'est pas posée (réduites au modèle par normDoc) */
  const nm=varNormNonMonte(f.nonMonte);
  if(nm.length)out.nonMonte=nm;
  if(f.csvPartName)out.csvPartName=dStr(f.csvPartName,100);
  if(f.csvMpn)out.csvMpn=dStr(f.csvMpn,100);
  if(f.manufacturer)out.manufacturer=dStr(f.manufacturer,100);
  // posés depuis le catalogue (07-app.js) : perdus au premier Ctrl+Z ou rechargement
  for(const k of ["mpn","description","spice"])if(f[k])out[k]=dStr(f[k],240);
  /* empreinte dessinée à la main : la liste de pastilles l'emporte sur les
     cotes, et le brochage se relit dessus — un fichier retouché qui annonce
     deux broches pour huit pastilles ne doit pas perdre six nets */
  const pads=dPads(f.pads);
  if(pads){
    out.pads=pads;
    let m=1;
    for(const q of pads)m=Math.max(m,q.n);
    out.pins=clamp(m,1,4096);
  }else if(Array.isArray(f.pads)&&!f.pads.length){
    out.pads=[];out.pins=0;         // empreinte SANS CUIVRE (trou de fixation, logo) : rien n'en est inventé (fpFree)
  }
  const body=dBody(f.body);
  if(body)out.body=body;
  const holes=dHoles(f.holes);
  if(holes)out.holes=holes;
  /* pastilles venues de la LIB à l'import de netlist, et pas d'un dessin :
     un changement de boîtier au schéma peut les refaire (applyNetlist) */
  if(out.pads&&f.lib)out.lib=dStr(f.lib,80);
  /* Repère de broche 1 : `false` veut dire « retiré à la main », et c'est une
     décision qu'un document doit garder — sans quoi la règle automatique la
     déferait à la lecture. Tout le reste qu'un fichier pourrait porter là est
     ramené à un point exploitable, ou écarté. */
  /* sérigraphie automatique (contour, point, repère) coupée : une carte
     importée apporte la sienne. Absent = coupée jamais, comme avant. */
  if(f.silk===false)out.silk=false;
  /* dessins attachés (sérigraphie, Fab, Courtyard, utilisateur) : repère local,
     ils suivent le composant ; couche inconnue écartée, nombre borné */
  const des=(Array.isArray(f.dessins)?f.dessins:[]).slice(0,FPD_MAX)
    .filter(d=>d&&drwConnue(d.layer)).map(normDrawingPcb).filter(Boolean);
  if(des.length)out.dessins=des.map(o=>{delete o.id;return o;});
  if(f.refHide)out.refHide=true;
  if(f.simNonMonte===true)out.simNonMonte=true;   // ignorée par les simulations (19-simulation.js)
  if(+f.puissance>0)out.puissance=r3(dRange(f.puissance,0,0,100));   // dissipée en service, W (39-thermique.js)
  if(f.mark===false)out.mark=false;
  if(f.locked)out.locked=true;
  const nt=netTieNorm(f.netTie);if(nt)out.netTie=nt;   // pont de nets voulu : true ou groupes de pastilles
  if(f.libre)out.libre=true;                      // pastille libre, posée hors schéma (49-dessin.js)
  else if(f.mark&&typeof f.mark==="object"){
    const mx=+f.mark.x, my=+f.mark.y;
    if(Number.isFinite(mx)&&Number.isFinite(my))
      out.mark={x:clamp(r4(mx),-COORD,COORD), y:clamp(r4(my),-COORD,COORD),
                d:dRange(f.mark.d,MARK_D,0.1,10)};
  }
  return out;
}
function normTrack(t,cu){
  if(!t||typeof t!=="object")return null;
  const x1=+t.x1,y1=+t.y1,x2=+t.x2,y2=+t.y2;
  if(![x1,y1,x2,y2].every(Number.isFinite))return null;
  if(x1===x2&&y1===y2)return null;                 // segment nul : rien à tracer
  const out={l:dInt(t.l,0,0,cu-1),net:dNet(t.net),w:dRange(t.w,0.3,0.01,100),
             x1:clamp(x1,-COORD,COORD),y1:clamp(y1,-COORD,COORD),
             x2:clamp(x2,-COORD,COORD),y2:clamp(y2,-COORD,COORD)};
  /* Piste circulaire : l'angle balayé s'ajoute aux deux bouts, et rien de
     plus. Une piste droite n'écrit pas la clé — un document sans arc doit
     ressortir au caractère près comme avant, et le banc d'essai le vérifie.
     L'angle est borné juste en deçà du tour complet : au-delà, les deux bouts
     se rejoindraient et il n'y aurait plus de corde d'où déduire le centre. */
  const ca=+t.ca;
  if(Number.isFinite(ca)&&Math.abs(ca)>ARC_MIN)
    out.ca=r4(clamp(ca,-ARC_MAX,ARC_MAX));
  /* les liens de ses bouts (`25-liens.js`) : vérifiés avant usage, un lien
     faux ne coûte que d'être reconstruit */
  /* Une piste de plus de 2 m (ou un arc presque fermé, dont le rayon se compte
     en mètres) : l'index de connectivité prend une case par 5 mm de sa boîte,
     et l'onglet tombait à l'ouverture du fichier. */
  const bb=trkBBox(out);
  if(bb.x2-bb.x1>TRK_MAX||bb.y2-bb.y1>TRK_MAX)return null;
  const a1=linkNorm(t.a1), a2=linkNorm(t.a2);
  if(a1)out.a1=a1;
  if(a2)out.a2=a2;
  if(t.locked)out.locked=true;
  if(t.texte)out.texte=true;                       // trait d'un texte cuivre (49-dessin.js)
  return out;
}
function normVia(v,cu){
  if(!v||typeof v!=="object")return null;
  const x=+v.x,y=+v.y;
  if(!Number.isFinite(x)||!Number.isFinite(y))return null;
  const d=dRange(v.d,0.8,0.1,20);
  let a=dInt(v.a,0,0,cu-1), b=dInt(v.b,cu-1,0,cu-1);
  if(a>b){const s=a;a=b;b=s;}
  if(a===b){a=0;b=cu-1;}                           // un via doit relier deux couches
  const out={x:clamp(x,-COORD,COORD),y:clamp(y,-COORD,COORD),
             d:d,drill:dRange(v.drill,Math.min(0.4,d-0.1),0.05,r3(d-0.05)),
             a:a,b:b,net:dNet(v.net)};
  // l'identifiant que visent les liens des pistes ; absent, `viaIds` en donne un
  const id=+v.id;
  if(Number.isInteger(id)&&id>=1&&id<=1e9)out.id=id;
  // marqué à la main : 0 = libre, sinon le boîtier qu'il suit (`25-liens.js`)
  const lie=+v.lie;
  if(v.lie!=null&&Number.isInteger(lie)&&lie>=0&&lie<=Number.MAX_SAFE_INTEGER)out.lie=lie;
  // posé par les vias de masse auto : la capa qu'il sert (55-capa-vias.js), seul à pouvoir être replacé
  const capa=+v.capa;
  if(v.capa!=null&&Number.isInteger(capa)&&capa>=1&&capa<=1e9)out.capa=capa;
  // contre-perçage imposé au via : une règle de l'empilage, ou « non » (01-core.js)
  const cp=cmLireCp(v.cp);
  if(cp)out.cp=cp;
  if(v.locked)out.locked=true;
  if(v.couture)out.couture=true;                   // posé par la couture ou la clôture (48-vias.js)
  return out;
}
function normZone(z,cu,i){
  if(!z||typeof z!=="object")return null;
  const pts=dPts(z.pts,3);
  if(!pts)return null;                             // moins de 3 sommets : pas une zone
  const out={id:dInt(z.id,i+1,1,1e9),
             l:dInt(z.l,0,0,cu-1),net:dNet(z.net),pts:pts};
  if(z.auto)out.auto=true;
  if(z.larme)out.larme=true;
  if(["directe","cms-directe","aucune"].includes(z.connexion))out.connexion=z.connexion;
  const pr=dInt(z.priorite,0,0,2147483647);        // absente = 0 ; KiCad va au-delà de 30000 (zonePrio, 01-core.js)
  if(pr)out.priorite=pr;
  if(z.locked)out.locked=true;
  if(typeof zoneReglagesLire==="function")zoneReglagesLire(z,out);                         // isolement, bras, hachures, îlots (47-zones.js)
  /* cuivre du fichier : les trous et la signature du contour d'origine
     (posée à la première lecture si le fichier ne la porte pas) */
  if(z.fichier){
    out.fichier=true;
    out.trous=(Array.isArray(z.trous)?z.trous:[]).map(t=>dPts(t,3)).filter(Boolean).slice(0,20000);
    out.sig=typeof z.sig==="string"?z.sig.slice(0,40):zoneSig(out.pts);
  }
  return out;
}
function normCut(c,cu,i){
  if(!c||typeof c!=="object")return null;
  const pts=dPts(c.pts,3);
  if(!pts)return null;
  return {id:dInt(c.id,i+1,1,1e9),
          l:dInt(c.l,0,0,cu-1),pts:pts};
}
/* identifiants uniques : un fichier peut en porter deux fois le même, ce qui
   ferait pointer la sélection et fpById() sur le mauvais objet */
function uniqueIds(list){
  const seen=new Set();
  let max=0;
  for(const o of list){
    while(seen.has(o.id))o.id=Math.max(max,o.id)+1;   // pas o.id++ : ids bornés à 1e9 par dInt
    seen.add(o.id);
    if(o.id>max)max=o.id;
  }
  return max;
}
/* un dessin déplacé d'un bloc : ses deux points, et ses sommets s'il en a */
function drwDecaler(d,dx,dy){
  d.x1=r3(d.x1+dx);d.y1=r3(d.y1+dy);d.x2=r3(d.x2+dx);d.y2=r3(d.y2+dy);
  if(d.pts)d.pts=d.pts.map(p=>({x:r4(p.x+dx),y:r4(p.y+dy)}));
  if(d.trous)d.trous=d.trous.map(t=>t.map(p=>({x:r4(p.x+dx),y:r4(p.y+dy)})));
}
/* pendant un glisser : les sommets repartent de leur place d'origine */
function drwSuivre(o,dx,dy){
  if(o.pts)o.d.pts=o.pts.map(p=>({x:r4(p.x+dx),y:r4(p.y+dy)}));
  if(o.trous)o.d.trous=o.trous.map(t=>t.map(p=>({x:r4(p.x+dx),y:r4(p.y+dy)})));
}
const drwConnue=l=>DRW_COUCHES.some(c=>c[0]===l);
const drwCouche=l=>drwConnue(l)?l:"silkT";      // couche inconnue : la sérigraphie dessus, comme avant
function normDrawingPcb(d,i){
  if(!d||typeof d!=="object")return null;
  /* Aplat de sérigraphie : un polygone plein, avec ses trous (le logo, le
     bandeau d'une carte importée). x1…y2 en tiennent la boîte, pour la
     sélection au lasso et le presse-papier. */
  if(d.shape==="poly"){
    const pts=dPts(d.pts,3);
    if(!pts)return null;
    const P=pts.map(p=>({x:r4(p.x),y:r4(p.y)}));
    const b=polyBBox(P);
    const out={id:dInt(d.id,i+1,1,1e9),shape:"poly",type:"poly",
               layer:drwCouche(d.layer),pts:P,
               x1:r4(b.x1),y1:r4(b.y1),x2:r4(b.x2),y2:r4(b.y2)};
    const tr=(Array.isArray(d.trous)?d.trous:[]).map(t=>dPts(t,3)).filter(Boolean)
      .map(t=>t.map(p=>({x:r4(p.x),y:r4(p.y)})));
    if(tr.length)out.trous=tr.slice(0,5000);
    return out;
  }
  const isText=(d.shape==="text"||d.type==="text");
  let shape=isText?"text":((d.shape==="rect"||d.type==="rect")?"rect":"line");
  const layer=drwCouche(d.layer);
  const x1=dRange(d.x1,0,-COORD,COORD);
  const y1=dRange(d.y1,0,-COORD,COORD);
  if(shape==="text"){
    const txt=dStr(d.text!=null?d.text:"TEXT",200);
    const size=dRange(d.size||d.height,1.5,0.5,25);
    const rot=dRange(d.rot||0,0,-360,360);
    const width=dRange(d.width,0.15,0.05,5);
    return {
      id:dInt(d.id,i+1,1,1e9),
      shape:"text",
      type:"text",
      layer:layer,
      text:txt,
      x1:r4(x1),y1:r4(y1),
      x2:r4(x1),y2:r4(y1),
      size:r4(size),
      height:r4(size),
      rot:r4(rot),
      width:r4(width)
    };
  }
  const x2=dRange(d.x2,0,-COORD,COORD);
  const y2=dRange(d.y2,0,-COORD,COORD);
  if(Math.hypot(x2-x1,y2-y1)<1e-6)return null;
  // un cadre aplati (tiré à l'horizontale) est un trait : le garder tel, plutôt que le perdre au Ctrl+Z
  if(shape==="rect"&&(Math.abs(x2-x1)<1e-4||Math.abs(y2-y1)<1e-4))shape="line";
  const width=dRange(d.width,0.15,0.05,10);
  const out={
    id:dInt(d.id,i+1,1,1e9),
    shape:shape,
    type:shape,
    layer:layer,
    x1:r4(x1),y1:r4(y1),
    x2:r4(x2),y2:r4(y2),
    width:r4(width)
  };
  // un trait en arc : l'angle balayé, comme une piste (drwArc, 01-core.js)
  const ca=+d.ca;
  if(shape==="line"&&Number.isFinite(ca)&&Math.abs(ca)>ARC_MIN)out.ca=r4(clamp(ca,-ARC_MAX,ARC_MAX));
  return out;
}
function normHole(h,i){
  if(!h||typeof h!=="object")return null;
  const x=dRange(h.x,0,-COORD,COORD);
  const y=dRange(h.y,0,-COORD,COORD);
  const d=dRange(h.d,3.2,0.4,30.0);
  const out={
    id:dInt(h.id,i+1,1,1e9),
    x:r4(x),
    y:r4(y),
    d:r4(d)
  };
  trouOblong(h,out);
  if(h.locked)out.locked=true;
  return out;
}
function normDoc(d){
  const src=(d&&typeof d==="object")?d:{};
  const cu=dInt(src.cu,2,1,CU_MAX);
  const out={format:"pcbedit-1",cu:cu};

  /* --- empilage : toujours exactement `cu` couches --- */
  const srcL=Array.isArray(src.cuL)?src.cuL:[];
  out.cuL=[];
  for(let i=0;i<cu;i++)out.cuL.push(normLayer(srcL[i],i,cu));
  out.stack=normStack(src.stack,cu);

  /* --- calques affichés --- */
  const show=(src.show&&typeof src.show==="object")?src.show:{};
  out.show={};
  for(const k in S.show)
    out.show[k]=(show[k]===undefined)?S.show[k]:!!show[k];

  /* --- carte, origine, règles --- */
  const b=(src.board&&typeof src.board==="object")?src.board:{};
  out.board={x:dRange(b.x,0,-COORD,COORD),y:dRange(b.y,0,-COORD,COORD),
             w:dRange(b.w,100,1,COORD),h:dRange(b.h,80,1,COORD),
             pts:dPts(b.pts,3)};
  /* découpes intérieures : seulement celles qui ont trois sommets ou plus ;
     un document qui n'en a pas n'écrit pas la clé */
  const dec=(Array.isArray(b.cutouts)?b.cutouts:[]).map(p=>dPts(p,3)).filter(Boolean);
  if(dec.length)out.board.cutouts=dec.slice(0,500);
  const o=(src.origin&&typeof src.origin==="object")?src.origin:{};
  out.origin={x:dRange(o.x,0,-COORD,COORD),y:dRange(o.y,0,-COORD,COORD)};
  out.fabOrigin=!!src.fabOrigin;
  const r=(src.rule&&typeof src.rule==="object")?src.rule:{};
  /* `tented` n'avait que deux valeurs : les fichiers qui le portent encore
     deviennent « recouverts » ou « ouverts ». */
  const vf=dStr(r.viaFinish,16);
  // l'angle des pistes : liste fermée, 45° pour tout ce qui n'en dit rien —
  // les fichiers antérieurs à ce réglage ont été tracés ainsi
  const cm=dStr(r.corner,8);
  // idem pour la conduite face à un obstacle : les fichiers muets se poussent
  const rm=dStr(r.route,8);
  out.rule={edge:dRange(r.edge,0.4,0,100),thermal:dRange(r.thermal,0.5,0,100),
            cuMin:dRange(r.cuMin,0.2,0,5),   // cuivre de zone mini : les fichiers muets prennent 0,2 mm
            // hauteur maximale des composants par face (38-interdits.js) : null, pas de limite
            hDessus:+r.hDessus>0?dRange(r.hDessus,null,0.1,100):null,hDessous:+r.hDessous>0?dRange(r.hDessous,null,0.1,100):null,
            dTMax:dRange(r.dTMax,40,1,500),   // échauffement estimé au-delà duquel le DRC le signale (39-thermique.js)
            mask:dRange(r.mask,0.05,-100,100),paste:dRange(r.paste,0,-100,100),
            viaFinish:Object.hasOwn(VIA_FINISH,vf)?vf:(r.tented===false?"open":"tented"),
            corner:Object.hasOwn(CORNER_MODES,cm)?cm:"45",
            boucles:r.boucles!==false,       // suppression des boucles au dépôt : active d'usine
            smartPads:r.smartPads!==false,   // accrochage décalé : actif d'usine, il ne touche qu'aux tracés à venir
            capaVia:r.capaVia===true,         // vias de masse auto des capas de découplage (55-capa-vias.js) : coupé d'usine
            route:Object.hasOwn(ROUTE_MODES,rm)?rm:"shove",
            /* le trou à trou n'existait pas : les fichiers muets prennent le
               minimum de fabrication courant, qu'ils respectaient déjà */
            hole:dRange(r.hole,0.25,0,100),
            /* la matrice des natures : absente des fichiers antérieurs, et
               vide d'usine — dans les deux cas la classe de net décide seule,
               exactement comme avant qu'elle existe */
            mat:dMat(r.mat),
            /* le court-circuit toléré et les deux seuils de rapport d'aspect :
               absents des fichiers antérieurs, qui prenaient donc les valeurs
               d'usine — celles qu'ils appliquaient déjà */
            short:!!r.short,
            aspWarn:dRange(r.aspWarn,ASPECT_WARN,1,100),
            aspMax:dRange(r.aspMax,ASPECT_MAX,1,100),
            mfgProfile:dStr(r.mfgProfile,32)||"jlcpcb"};
  if(r.designRules!==undefined){
    /* règles min/typique/max du projet (24-pcb-capabilities.js) : neuf clés connues,
       trois nombres de 0 à 100 rangés ; le reste d'un fichier hostile part (une
       valeur finissait dans un value="…" de la fenêtre des règles) */
    const dr={};
    if(r.designRules&&typeof r.designRules==="object")
      for(const k of ["trackWidth","clearance","drill","viaDia","annularRing","edge","mask","paste","thermal"]){
        const e=r.designRules[k];
        if(!e||typeof e!=="object")continue;
        const v=[e.min,e.typ,e.max].map(Number);
        if(v.every(x=>Number.isFinite(x)&&x>=0&&x<=100)){v.sort((a,b)=>a-b);dr[k]={min:v[0],typ:v[1],max:v[2]};}
      }
    out.rule.designRules=Object.keys(dr).length?dr:null;
  }
  /* largeurs de la V1.0 : loadDoc() en tire deux classes quand `classes`
     manque, on les laisse donc passer */
  for(const k of ["w","clr","via","drill","wPwr"])
    if(r[k]!=null&&Number.isFinite(+r[k]))out.rule[k]=+r[k];

  /* --- classes de net : absentes = fichier V1.0, loadDoc() les reconstruit --- */
  if(Array.isArray(src.classes)&&src.classes.length){
    const seen=new Set();
    out.classes=[];
    src.classes.forEach((c,i)=>{
      const cl=normClass(c,i);
      let n=cl.name, k=2;
      while(seen.has(n))n=cl.name+" ("+(k++)+")";   // les noms doivent rester distincts
      cl.name=n;seen.add(n);
      out.classes.push(cl);
    });
    const names=new Set(out.classes.map(c=>c.name)), def=out.classes[0].name;
    out.netClass={};
    const nc=(src.netClass&&typeof src.netClass==="object")?src.netClass:{};
    for(const net in nc){
      const name=dStr(nc[net],40);
      // un rattachement orphelin ou vers la classe par défaut ne se stocke pas
      if(names.has(name)&&name!==def)out.netClass[dNet(net)]=name;
    }
    /* Classes posées d'après le schéma. Fichier qui ne le dit pas : tout ce
       qui est rattaché est réputé en venir, le schéma reste la référence.
       Une entrée vers une classe disparue est gardée : elle ne correspond
       plus au rattachement, donc ne compte pas, et la relecture reste neutre. */
    const na=(src.netClassAuto&&typeof src.netClassAuto==="object")?src.netClassAuto:null;
    out.netClassAuto={};
    if(!na)Object.assign(out.netClassAuto,out.netClass);
    else for(const net in na){
      const name=dStr(na[net],40);
      if(name)out.netClassAuto[dNet(net)]=name;
    }
  }

  /* --- paires différentielles ---
     Une paire dont un net a disparu de la carte n'est pas effacée pour autant :
     réimporter une netlist retouchée ne doit pas défaire des règles écrites à
     la main. C'est le panneau qui signale la paire orpheline, pas le lecteur. */
  {
    const seen=new Set();
    out.dpPairs=[];
    (Array.isArray(src.dpPairs)?src.dpPairs:[]).forEach((d,i)=>{
      const q=normDpPair(d,i);
      if(!q)return;
      let nm=q.name, k=2;
      while(seen.has(nm))nm=q.name+" ("+(k++)+")";
      q.name=nm;seen.add(nm);
      out.dpPairs.push(q);
    });
    const names=new Set(out.dpPairs.map(q=>q.name));
    out.dpRules=(Array.isArray(src.dpRules)?src.dpRules:[]).map((d,i)=>normDpRule(d,i,cu));
    // une règle qui vise une paire disparue garde sa portée (voir dpDelete) : vidée, elle
    // devenait générale et passait devant la vraie règle générale pour les autres paires
    // paires déjà proposées par le schéma (voir autoPairs) : de simples clés « p|n »
    out.dpSchema=(Array.isArray(src.dpSchema)?src.dpSchema:[])
      .filter(k=>typeof k==="string").map(k=>k.slice(0,200)).slice(0,5000);
    // nœuds de découpage venus du schéma : de simples noms de nets
    out.netBruyants=(Array.isArray(src.netBruyants)?src.netBruyants:[])
      .filter(k=>typeof k==="string").map(dNet).slice(0,5000);
  }

  /* --- contenu de la carte --- */
  const arr=v=>Array.isArray(v)?v:[];
  out.fps=arr(src.fps).map(normFp).filter(Boolean);
  out.tracks=arr(src.tracks).map(t=>normTrack(t,cu)).filter(Boolean);
  out.vias=arr(src.vias).map(v=>normVia(v,cu)).filter(Boolean);
  out.zones=arr(src.zones).map((z,i)=>normZone(z,cu,i)).filter(Boolean);
  out.cuts=arr(src.cuts).map((c,i)=>normCut(c,cu,i)).filter(Boolean);
  out.holes=arr(src.holes).map((h,i)=>normHole(h,i)).filter(Boolean);
  out.drawings=arr(src.drawings).map((d,i)=>{const o=normDrawingPcb(d,i);if(o&&d.locked)o.locked=true;return o;}).filter(Boolean);
  out.interdits=arr(src.interdits).map((z,i)=>normInterdit(z,i)).filter(Boolean);
  out.mecaNoms=typeof mecaNomsLire==="function"?mecaNomsLire(src.mecaNoms):{};          // noms des couches mécaniques (50-couches.js)
  /* anomalies de brochage acquittées : repère → leur texte exact, pour qu'un
     changement les fasse revenir (pcbVerifierPinout) */
  out.pinoutAcquits={};
  const pa=src.pinoutAcquits;
  if(pa&&typeof pa==="object"&&!Array.isArray(pa))
    for(const [k,v] of Object.entries(pa).slice(0,2000))
      if(typeof v==="string"&&/^[^\x00-\x1f]{1,40}$/.test(k)&&!["__proto__","constructor","prototype"].includes(k))out.pinoutAcquits[k]=v.slice(0,4000);
  /* le pilote choisi d'un net : net → « REF.n », pour le sens du courant
     dessiné sous Current Return Path (59-boucles.js) */
  out.pilotes={};
  const pl=src.pilotes;
  if(pl&&typeof pl==="object"&&!Array.isArray(pl))
    for(const [k,v] of Object.entries(pl).slice(0,5000))
      if(typeof v==="string"&&/^[^\x00-\x1f]{1,40}\.[^\x00-\x1f]{1,16}$/.test(v)&&/^[^\x00-\x1f]{1,200}$/.test(k)&&
         !["__proto__","constructor","prototype"].includes(k))out.pilotes[k]=v;
  out.fabExclus=arr(src.fabExclus).filter(k=>FAB_GROUPES.some(g=>g[0]===k));
  out.drcExclus=typeof drcExclusNorm==="function"?drcExclusNorm(src.drcExclus):[];   // écarts DRC exclus (45-drc-gestion.js)
  out.drcGravites=typeof drcGravitesNorm==="function"?drcGravitesNorm(src.drcGravites):{};   // gravité par code DRC
  /* les composants présentés par l'animation 3D (null : le choix d'office) */
  out.anim3dEtiq=Array.isArray(src.anim3dEtiq)?src.anim3dEtiq.filter(r=>typeof r==="string"&&/^[^\x00-\x1f]{1,40}$/.test(r)).slice(0,500):null;
  out.cartouche=Object.hasOwn(CARTOUCHE_FORMATS,src.cartouche)?src.cartouche:"";
  out.cartoucheInfo=cartoucheInfoNorm(src.cartoucheInfo);
  if(cu<2)out.vias=[];                    // une seule couche : aucun via ne relie rien

  const maxId=Math.max(uniqueIds(out.fps),uniqueIds(out.zones),uniqueIds(out.cuts),
                       uniqueIds(out.holes),uniqueIds(out.dpPairs),uniqueIds(out.drawings),uniqueIds(out.interdits),
                       uniqueIds(out.vias.filter(v=>v.id)));
  out.active=dInt(src.active,0,0,cu-1);
  out.nextId=Math.max(dInt(src.nextId,1,1,1e9),maxId+1);
  out.rf=normRf(src.rf);
  /* variantes de montage : une empreinte ne garde que celles que le document déclare */
  out.variantes=varNorm(src.variantes);
  /* groupes : seulement des membres qui existent (27-groupes.js) */
  out.groupes=normGroupes(src.groupes,out.fps,out.vias);
  /* réglages des plans : une copie de données pures ; 29-draftsman.js les
     borne à l'usage (dfCfg), il n'est pas encore chargé au démarrage */
  out.dessin=(src.dessin&&typeof src.dessin==="object"&&!Array.isArray(src.dessin))
    ?JSON.parse(JSON.stringify(src.dessin)):null;
  /* contraintes du gestionnaire : chaque champ borné (cmNorm, 01-core.js) */
  out.contraintes=cmNorm(src.contraintes);
  for(const fp of out.fps){
    if(!fp.nonMonte)continue;
    const nm=varNormNonMonte(fp.nonMonte,out.variantes);
    if(nm.length)fp.nonMonte=nm;else delete fp.nonMonte;
  }
  return out;
}

function loadDoc(d,keepView){
  d=normDoc(d);                     // au-delà d'ici, chaque champ est exploitable
  S.rf=d.rf;
  S.cu=d.cu;
  S.cuL=d.cuL;
  S.stack=d.stack;
  S.show=d.show;
  S.board=d.board;
  S.origin=d.origin;
  S.fabOrigin=d.fabOrigin;
  const r=d.rule;
  S.rule={edge:r.edge, thermal:r.thermal, cuMin:r.cuMin, hDessus:r.hDessus, hDessous:r.hDessous, dTMax:r.dTMax, mask:r.mask, paste:r.paste,
          viaFinish:r.viaFinish, corner:r.corner, smartPads:r.smartPads, boucles:r.boucles, capaVia:r.capaVia, route:r.route, hole:r.hole,
          mat:r.mat, short:r.short, aspWarn:r.aspWarn, aspMax:r.aspMax,
          mfgProfile:r.mfgProfile||"jlcpcb"};
  if(r.designRules!==undefined){
    S.rule.designRules=(r.designRules&&typeof r.designRules==="object")
      ? JSON.parse(JSON.stringify(r.designRules))
      : r.designRules;
  }
  if(d.classes){
    S.classes=d.classes;S.netClass=d.netClass;
  }else{
    /* fichiers antérieurs aux classes : les deux largeurs deviennent deux
       classes, et les nets d'alimentation sont rattachés comme avant */
    // bornées comme toute classe lue (normClass) : un vieux fichier n'impose pas w=-5 ni drill > via
    S.classes=[normClass({name:"Défaut",w:r.w||0.3,clr:r.clr||0.25,via:r.via||0.8,drill:r.drill||0.4},0),
               normClass({name:"Alimentation",w:r.wPwr||0.6,clr:r.clr||0.25,
                via:r.via||0.8,drill:r.drill||0.4},1)];
    S.netClass={};
  }
  S.netClassAuto=d.netClassAuto||{};
  S.dpPairs=d.dpPairs;S.dpRules=d.dpRules;S.dpSchema=d.dpSchema;
  S.netBruyants=d.netBruyants||[];
  S.variantes=d.variantes;
  S.groupes=d.groupes;S.groupesSt=null;
  S.dessin=d.dessin;
  S.contraintes=d.contraintes;
  // les nets cochés dans le gestionnaire de contraintes étaient ceux de l'ancienne carte
  if(typeof CM!=="undefined"){CM.sel.clear();CM.grpSel.clear();}
  S.fps=d.fps;S.tracks=d.tracks;S.vias=d.vias;
  S.zones=d.zones;S.cuts=d.cuts;S.holes=d.holes||[];S.drawings=d.drawings||[];S.pinoutAcquits=d.pinoutAcquits||{};S.pilotes=d.pilotes||{};S.interdits=d.interdits||[];
  S.mecaNoms=d.mecaNoms||{};if(typeof mecaNomsAppliquer==="function")mecaNomsAppliquer();
  S.fabExclus=d.fabExclus||[];
  S.drcExclus=d.drcExclus||[];S.drcExclues=[];S.drcGravites=d.drcGravites||{};S.drcIgnores=0;
  S.anim3dEtiq=d.anim3dEtiq||null;
  S.cartouche=d.cartouche||"";
  S.cartoucheInfo=d.cartoucheInfo||{};
  S.active=d.active;S.pair=[0,S.cu-1];
  S.nextId=d.nextId;
  /* Fichiers de la V1.0 : le rôle « plan » portait sur la couche entière, sans
     zone correspondante. On le convertit en zone rectangulaire, modifiable
     ensuite. Depuis, le rôle et sa zone auto coexistent — et loadDoc() sert
     aussi à annuler/rétablir : sans ce garde-fou, chaque Ctrl+Z dupliquait la
     zone et effaçait le rôle. */
  S.cuL.forEach((L,i)=>{
    if(!L.plane)return;
    if(S.zones.some(z=>z.auto&&z.l===i))return;      // rien à migrer
    S.zones.push({id:S.nextId++,l:i,net:L.net||"",pts:boardZonePts()});
    L.plane=false;L.net="";L.role="mixed";   // le cuivre reste, le rôle le dit
  });
  clearSel();S.route=null;S.dp=null;S.zoneDraft=null;S.edgeDraft=null;S.drc=[];S.hlNet=null;
  // toute esquisse en cours visait l'ancienne carte (loadDoc sert aussi à Ctrl+Z)
  S.cutDraft=S.aplatDraft=S.silkDraft=S.meanderDraft=S.dessinDraft=S.bus=S.marquee=null;
  if(typeof drag!=="undefined"&&drag&&drag.marquee)drag=null;   // lasso en cours : son cadre vient d'être effacé
  zoneCache.clear();touch();
  if(!d.classes)autoClass();
  $("cuCount").value=String(S.cu);
  buildLayers();buildTabs();
  if(typeof capaViaBouton==="function")capaViaBouton();
  /* La fenêtre des règles est dans un fichier chargé APRÈS celui de l'amorçage,
     et loadDoc() tourne dès le démarrage : c'est ainsi que revient la carte
     laissée dans l'onglet. L'appel doit donc survivre à une fenêtre qui
     n'existe pas encore — sans cette garde, la reprise échouait à tous les
     coups et la session était effacée. Fermée, reSync() ne fait rien de toute
     façon : la garde ne change rien à l'usage courant. */
  if(typeof reSync==="function")reSync();
  refreshPanels();
  if(!keepView)fit();else draw();
}
function brouillonRecul(){
  const B=S.bus;            // bus : les sommets du trajet, puis les pastilles de départ
  if(B&&(B.pts.length||B.pads.length)){(B.pts.length?B.pts:B.pads).pop();if(!B.pts.length&&!B.pads.length)S.bus=null;return true;}
  for(const k of ["zoneDraft","cutDraft","edgeDraft","aplatDraft","dessinDraft"]){
    const D=S[k];
    if(!D)continue;
    D.pts.pop();
    if(!D.pts.length)S[k]=null;
    return true;
  }
  return false;
}
function undo(){
  // en plein tracé, annuler rend la carte d'avant le geste (cuivre poussé compris), pas l'édition d'avant
  if(S.route){cancelRoute();return;}
  if(S.dp){dpCancel();return;}
  // polygone en cours (zone, découpe, contour, aplat) : on retire le dernier sommet, pas tout le tracé
  if(brouillonRecul()){draw();return;}
  /* Les étapes vides s'effacent : bien des boutons posent leur instantané avant de savoir
     si quelque chose changera, et Ctrl+Z semblait alors ne rien faire. */
  const ici=serialize();
  while(S.undo.length&&S.undo[S.undo.length-1].trimEnd()===ici)S.undo.pop();
  if(!S.undo.length)return;
  S.redo.push(ici);
  histBorner(S.redo);
  const rendu=S.undo.pop();
  loadDoc(JSON.parse(rendu),true);
  if(typeof pcbNomRendre==="function")pcbNomRendre(rendu,ici);
  S.dirty=true;
}
function redo(){
  if(!S.redo.length)return;
  // comme undo : un tracé en cours n'entre pas dans l'instantané à moitié fait
  if(S.route)cancelRoute();
  if(S.dp)dpCancel();
  const ici=serialize(), rendu=S.redo.pop();
  S.undo.push(ici);
  histBorner(S.undo);
  loadDoc(JSON.parse(rendu),true);
  if(typeof pcbNomRendre==="function")pcbNomRendre(rendu,ici);
  S.dirty=true;
}

/* ==========================================================================
   Sélection
   ========================================================================== */
function clearSel(){S.sel.fps.clear();S.sel.tracks.clear();S.sel.vias.clear();
  S.sel.zones.clear();S.sel.cuts.clear();if(S.sel.drawings)S.sel.drawings.clear();if(S.sel.holes)S.sel.holes.clear();S.sel.edge=false;
  if(S.sel.decoupes)S.sel.decoupes.clear();if(S.sel.interdits)S.sel.interdits.clear();S.selRef=S.selPad=null;}
function selCount(){return S.sel.fps.size+S.sel.tracks.size+S.sel.vias.size+S.sel.zones.size+S.sel.cuts.size+(S.sel.drawings?S.sel.drawings.size:0)+(S.sel.holes?S.sel.holes.size:0)+(S.sel.decoupes?S.sel.decoupes.size:0)+(S.sel.interdits?S.sel.interdits.size:0);}
/* découpes de carte sélectionnées : les polygones eux-mêmes (tableaux de
   sommets de S.board.cutouts), sans identifiant à garder */
function selDecoupes(){
  if(!S.sel.decoupes)S.sel.decoupes=new Set();
  return boardCutouts().filter(D=>S.sel.decoupes.has(D));
}
function selDrawingsPcb(){return (S.drawings||[]).filter(d=>S.sel.drawings&&S.sel.drawings.has(d.id));}
function selHolesPcb(){return (S.holes||[]).filter(h=>S.sel.holes&&S.sel.holes.has(h.id));}
/* Un via se prend dès qu'UNE de ses couches est visible : jugé sur sa seule
   couche haute, un via traversant ne se prenait plus dès que le Top était
   masqué (travail sur le Bottom), et le clic emportait le plan autour. */
function viaVisible(v){
  for(let l=v.a;l<=v.b;l++)if(layerAlpha(l)>0)return true;
  return false;
}
/* Une pastille se prend si son cuivre se voit : traversante, ou CMS sur une
   couche visible (comme `drawSmdPads`). Un boîtier, si une de ses pastilles se
   voit, si la sérigraphie de sa face est montrée, ou s'il est déjà pris : Top
   masqué, un CMS du dessus qu'on ne voit pas ne vole plus le clic. */
function padVisible(fp,q){return q.drill>0||layerAlpha(padLayers(fp,q)[0])>0;}
function fpVisible(fp){
  return S.sel.fps.has(fp.id)||!!((fp.side?S.show.silkB:S.show.silkT)&&faceAlpha(!fp.side))||
    padsWorld(fp).some(q=>padVisible(fp,q));
}
/* TOUT ce qui se trouve sous le point, du dessus vers le dessous. `hitTest` en
   rend le premier ; un second clic au même endroit passe au suivant (pointerup). */
function hitTest(x,y,e){return hitTous(x,y,e).next().value||null;}
function* hitTous(x,y,e){
  const tol=px(3);
  for(const v of S.vias)
    if(filtreOk("vias")&&viaVisible(v)&&dist(x,y,v.x,v.y)<=v.d/2+tol)yield {via:v};
  if(S.holes&&filtreOk("holes")){
    for(let i=S.holes.length-1;i>=0;i--){
      const h=S.holes[i], a=axePercage(h);
      if(segDist(x,y,a.x1,a.y1,a.x2,a.y2)<=h.d/2+tol)yield {hole:h};
    }
  }
  /* Le cuivre d'une pastille appartient à son boîtier : une piste qui y aboutit
     (ou son raccord au centre, dans une carte importée) ne la vole pas au clic. */
  let surPastille=null;
  const surUnePastille=()=>surPastille!==null?surPastille:(surPastille=S.fps.some(fp=>
    padsWorld(fp).some(q=>padCuLayers(fp,q).includes(S.active)&&padDist(x,y,q)<=0)));
  for(const t of S.tracks)
    if(filtreOk("tracks")&&t.l===S.active&&trkDist(x,y,t)<=t.w/2+tol&&!surUnePastille())yield {track:t};
  /* Les pastilles avant les repères : sur une carte importée, le repère est
     souvent posé sur le boîtier, et le clic prenait le texte au lieu du composant. */
  if(filtreOk("fps"))for(let i=S.fps.length-1;i>=0;i--)
    for(const q of padsWorld(S.fps[i]))
      if(padDist(x,y,q)<=tol&&padVisible(S.fps[i],q))yield {fp:S.fps[i],pad:q};
  /* Les pistes de toute couche visible avant le corps du boîtier : une piste qui
     passe sous un composant se prend d'un clic, le composant par ses pastilles
     ou son corps à côté. */
  for(const t of S.tracks)
    if(filtreOk("tracks")&&layerAlpha(t.l)>0&&trkDist(x,y,t)<=t.w/2+tol)yield {track:t};
  if(filtreOk("fps"))for(let i=S.fps.length-1;i>=0;i--){
    const fp=S.fps[i];
    if(!fpVisible(fp))continue;
    const tp = fpTextPos(fp);
    // textStrokes : 5/6 de la hauteur par caractère
    if(Math.abs(x-tp.ref.x)<=(fp.ref.length||0)*tp.ref.size*0.42 && Math.abs(y-tp.ref.y)<=tp.ref.size*0.6) yield {fpText:fp, kind:"ref"};
    const b=bodyOf(fp);
    const a=-(fp.rot||0)*Math.PI/180, ca=Math.cos(a), sa=Math.sin(a);
    let lx=(x-fp.x)*ca-(y-fp.y)*sa, ly=(x-fp.x)*sa+(y-fp.y)*ca;
    if(fp.side)lx=-lx;
    if(lx>=b.x1&&lx<=b.x2&&ly>=b.y1&&ly<=b.y2)yield {fp};
  }
  /* traits et textes de sérigraphie */
  if(S.drawings&&filtreOk("drawings")){
    for(let i=S.drawings.length-1;i>=0;i--){
      const d=S.drawings[i];
      if(!drwAlpha(d))continue;     // couche cachée, face opposée masquée : rien à prendre
      const tol=Math.max((d.width||0)/2,px(3.5));
      if(d.shape==="poly"){
        if(inPoly(x,y,d.pts)||polyEdgeDist(x,y,d.pts)<=tol)yield {drawing:d};
        continue;
      }
      if(d.shape==="rect"){
        if(segDist(x,y,d.x1,d.y1,d.x2,d.y1)<=tol||
           segDist(x,y,d.x2,d.y1,d.x2,d.y2)<=tol||
           segDist(x,y,d.x2,d.y2,d.x1,d.y2)<=tol||
           segDist(x,y,d.x1,d.y2,d.x1,d.y1)<=tol) yield {drawing:d};
      }else if(d.shape==="text"){
        const L=String(d.text!=null?d.text:"TEXT").length;
        const h=d.size||d.height||1.5;
        const hw=Math.max(0.5,(L*(5*(h/6)))/2);
        const hh=Math.max(0.5,h/2);
        const rad=-(d.rot||0)*Math.PI/180;
        const c=Math.cos(rad), s=Math.sin(rad);
        const dx=x-d.x1, dy=y-d.y1;
        const lx=dx*c-dy*s, ly=dx*s+dy*c;
        if(Math.abs(lx)<=hw+tol&&Math.abs(ly)<=hh+tol) yield {drawing:d};
      }else{
        const P=drwPoints(d);
        for(let k=0;k+1<P.length;k++)if(segDist(x,y,P[k].x,P[k].y,P[k+1].x,P[k+1].y)<=tol)yield {drawing:d};
      }
    }
  }
  /* une zone s'attrape par son contour, sauf si on maintient Ctrl/Shift pour l'attraper de l'intérieur */
  if(filtreOk("zones"))for(let i=S.zones.length-1;i>=0;i--){
    const z=S.zones[i];
    if(z.larme||layerAlpha(z.l)<=0||z.pts.length<2)continue;
    if(polyEdgeDist(x,y,z.pts)<=px(5))yield {zone:z};
    if(e&&(e.ctrlKey||e.shiftKey||e.metaKey||e.altKey)&&inPoly(x,y,z.pts))yield {zone:z};
  }
  if(filtreOk("zones"))for(let i=S.cuts.length-1;i>=0;i--){
    const c=S.cuts[i];
    if(layerAlpha(c.l)>0&&c.pts.length>1&&polyEdgeDist(x,y,c.pts)<=px(5))yield {cut:c};
  }
  /* une zone interdite se prend par son bord : son intérieur laisse passer le clic */
  if(filtreOk("autres"))for(const z of interditsListe())if(polyEdgeDist(x,y,z.pts)<=px(5))yield {interdit:z};
  /* une découpe de carte se prend par son bord ou par son vide */
  if(S.show.edge&&filtreOk("autres"))
    for(const D of boardCutouts())
      if(polyEdgeDist(x,y,D)<=px(5)||inPoly(x,y,D))yield {decoupe:D};
  if(S.show.edge&&filtreOk("autres")&&polyEdgeDist(x,y,boardPoly())<=px(5))yield {edge:true};
  /* Dernier recours : le plein d'une zone. Un plan de masse ou d'alimentation
     couvre toute la carte — son contour se confond avec celui de la carte et
     n'offre rien à viser. On le rend donc attrapable par son intérieur, mais
     seulement une fois tout le reste écarté, et marqué `inside` : l'appelant
     attend le relâchement pour trancher, sinon le moindre lasso tiré au-dessus
     d'un plan commencerait par emporter le plan. */
  if(S.show.plane&&filtreOk("zones")){
    const zi=zoneUnder(x,y);
    if(zi)yield {zone:zi,inside:true};
  }
}
/* Zone visible dont le plein contient le point. La couche active passe devant
   les autres — c'est celle sur laquelle on travaille — et une découpe rend son
   creux au reste : là il n'y a pas de cuivre, donc rien à prendre. */
function zoneUnder(x,y){
  let best=null;
  for(let i=S.zones.length-1;i>=0;i--){
    const z=S.zones[i];
    if(z.larme||layerAlpha(z.l)<=0||z.pts.length<3)continue;
    if(!inPoly(x,y,z.pts))continue;
    if(S.cuts.some(c=>c.l===z.l&&c.pts.length>2&&inPoly(x,y,c.pts)))continue;
    if(z.l===S.active)return z;
    if(!best)best=z;
  }
  return best;
}
/* Tout le cuivre plein d'une couche, pris d'un coup : c'est la poignée du plan
   de masse ou d'alimentation, qui n'a pas de bord commode à viser. */
function selectLayerZones(i){
  const zs=S.zones.filter(z=>!z.larme&&z.l===i);
  if(!zs.length){hint("Aucune zone de cuivre sur "+cuId(i,S.cu)+".");return;}
  if(S.cuL[i]&&!S.cuL[i].vis)S.cuL[i].vis=true;   // sélectionner ce qu'on ne voit pas n'apprend rien
  clearSel();
  for(const z of zs)S.sel.zones.add(z);
  S.active=i;
  buildLayers();refreshPanels();draw();
  hint(zs.length===1
    ? "Zone de "+cuId(i,S.cu)+" sélectionnée"+(zs[0].net?" — net "+zs[0].net:"")+"."
    : zs.length+" zones de "+cuId(i,S.cu)+" sélectionnées.");
}
function selectHit(h,add){
  if(!add)clearSel();
  if(!h)return;
  if(h.fp)S.sel.fps.add(h.fp.id);
  else if(h.track)S.sel.tracks.add(h.track);
  else if(h.via)S.sel.vias.add(h.via);
  else if(h.zone)S.sel.zones.add(h.zone);
  else if(h.cut)S.sel.cuts.add(h.cut);
  else if(h.hole){if(!S.sel.holes)S.sel.holes=new Set();S.sel.holes.add(h.hole.id);}
  else if(h.drawing){if(!S.sel.drawings)S.sel.drawings=new Set();S.sel.drawings.add(h.drawing.id);}
  else if(h.edge)S.sel.edge=true;
  else if(h.decoupe){if(!S.sel.decoupes)S.sel.decoupes=new Set();S.sel.decoupes.add(h.decoupe);}
  else if(h.interdit){if(!S.sel.interdits)S.sel.interdits=new Set();S.sel.interdits.add(h.interdit);}
}
/* L'élément touché fait-il déjà partie de la sélection ? */
function hitSelected(h){
  return !!h&&!!((h.fp&&S.sel.fps.has(h.fp.id))||(h.track&&S.sel.tracks.has(h.track))||
    (h.via&&S.sel.vias.has(h.via))||(h.zone&&S.sel.zones.has(h.zone))||
    (h.cut&&S.sel.cuts.has(h.cut))||
    (h.drawing&&S.sel.drawings&&S.sel.drawings.has(h.drawing.id))||
    (h.hole&&S.sel.holes&&S.sel.holes.has(h.hole.id))||(h.edge&&S.sel.edge)||
    (h.decoupe&&S.sel.decoupes&&S.sel.decoupes.has(h.decoupe))||
    (h.interdit&&S.sel.interdits&&S.sel.interdits.has(h.interdit)));
}
/* Ctrl+clic (ou Maj+clic) sur un élément : il entre dans la sélection, ou il en
   sort. Renvoie vrai s'il vient d'en sortir. Le clic sur le canevas ne l'appelle
   pour un retrait qu'au relâchement, et seulement si le geste n'a pas glissé. */
function toggleHit(h){
  if(!h)return false;
  const t=(set,v)=>{if(set.has(v)){set.delete(v);return true;}set.add(v);return false;};
  if(h.fp)return t(S.sel.fps,h.fp.id);
  if(h.track)return t(S.sel.tracks,h.track);
  if(h.via)return t(S.sel.vias,h.via);
  if(h.zone)return t(S.sel.zones,h.zone);
  if(h.cut)return t(S.sel.cuts,h.cut);
  if(h.hole){if(!S.sel.holes)S.sel.holes=new Set();return t(S.sel.holes,h.hole.id);}
  if(h.drawing){if(!S.sel.drawings)S.sel.drawings=new Set();return t(S.sel.drawings,h.drawing.id);}
  if(h.edge){S.sel.edge=!S.sel.edge;return !S.sel.edge;}
  if(h.decoupe){if(!S.sel.decoupes)S.sel.decoupes=new Set();return t(S.sel.decoupes,h.decoupe);}
  if(h.interdit){if(!S.sel.interdits)S.sel.interdits=new Set();return t(S.sel.interdits,h.interdit);}
  return false;
}
/* Points où Alt a un sens : extrémité ou corps d'une piste déjà sélectionnée,
   arête d'une zone ou du contour sélectionnés. Ailleurs, Alt déplace la vue —
   c'est ce qui permet de garder les deux usages sans se gêner. */
function altTarget(x,y){
  if(S.mode!=="select")return false;
  // Alt+clic sur une pastille : mise en avant de son net, pas la main
  if(S.fps.some(fp=>padsWorld(fp).some(q=>padDist(x,y,q)<=px(3))))return true;
  for(const t of S.sel.tracks){
    for(const en of [1,2]){
      const ex=en===1?t.x1:t.x2, ey=en===1?t.y1:t.y2;
      if(dist(x,y,ex,ey)<=px(6))return true;
    }
    if(segDist(x,y,t.x1,t.y1,t.x2,t.y2)<=t.w/2+px(4))return true;
  }
  if(S.sel.drawings)
    for(const d of selDrawingsPcb()){
      for(const en of [1,2]){
        const ex=en===1?d.x1:d.x2, ey=en===1?d.y1:d.y2;
        if(dist(x,y,ex,ey)<=px(6))return true;
      }
    }
  if(S.sel.edge&&S.board.pts&&polyEdgeDist(x,y,S.board.pts)<=px(6))return true;
  for(const D of selDecoupes())if(polyEdgeDist(x,y,D)<=px(6))return true;
  for(const z of S.sel.zones)
    if(polyEdgeDist(x,y,z.pts)<=px(6))return true;
  return false;
}
/* Toutes les extrémités (et le via éventuel) réunies en un même point : les
   déplacer ensemble évite de déchirer un coude en le tirant. */
function jointAt(x,y,l){
  const eps=0.002, ends=[], vias=[];
  const at=(a,b)=>Math.abs(a-x)<eps&&Math.abs(b-y)<eps;
  for(const t of S.tracks){
    if(t.l!==l)continue;
    if(at(t.x1,t.y1))ends.push({t,e:1});
    if(at(t.x2,t.y2))ends.push({t,e:2});
  }
  for(const v of S.vias)
    if(l>=v.a&&l<=v.b&&Math.abs(v.x-x)<eps&&Math.abs(v.y-y)<eps)vias.push(v);
  return {ends,vias};
}
/* Tout ce qui se rejoint en (x, y) sur les couches lo..hi part en (nx, ny) :
   les vias, puis les bouts de pistes des couches que ces vias traversent. Le
   panneau de propriétés déplace ainsi un bout sans déchirer le coude. */
function pointDeplacer(x,y,lo,hi,nx,ny){
  const at=(a,b)=>Math.abs(a-x)<EPS_J&&Math.abs(b-y)<EPS_J;
  for(const v of S.vias)
    if(at(v.x,v.y)&&v.b>=lo&&v.a<=hi){lo=Math.min(lo,v.a);hi=Math.max(hi,v.b);v.x=nx;v.y=ny;}
  for(const t of S.tracks){
    if(t.l<lo||t.l>hi)continue;
    if(at(t.x1,t.y1)){t.x1=nx;t.y1=ny;}
    if(at(t.x2,t.y2)){t.x2=nx;t.y2=ny;}
  }
}
/* ==========================================================================
   Déplacer une piste : les articulations
   --------------------------------------------------------------------------
   Une piste est une suite de segments. En tirer un ne doit ni décrocher ses
   voisins, ni leur imposer un angle quelconque. On raisonne donc par
   articulations : les points où ce qui bouge touche ce qui reste. Chacune sait
   ce qui y est rattaché — extrémités, via — et comment elle doit suivre.
   ========================================================================== */
const EPS_J=0.002;
function viaAt(l,x,y){
  for(const v of S.vias)
    if(l>=v.a&&l<=v.b&&Math.abs(v.x-x)<EPS_J&&Math.abs(v.y-y)<EPS_J)return v;
  return null;
}
function padAt(l,x,y){
  for(const fp of S.fps)
    for(const q of padsWorld(fp)){
      if(!padCuLayers(fp,q).includes(l))continue;
      if(padDist(x,y,padSurCouche(q,l))<=0)return q;
    }
  return null;
}
/* Clé d'un point de raccordement. Un via relie ses couches : les extrémités
   qu'il réunit partagent la même clé, sinon un changement de couche se
   déchirerait au premier glissement. */
function anchorKey(l,x,y){
  const v=viaAt(l,x,y);
  return v?"V|"+r3(v.x)+"|"+r3(v.y):l+"|"+r3(x)+"|"+r3(y);
}
/* Direction d'un segment vue depuis l'extrémité `e`, et son autre bout. La
   direction ne change pas pendant un glissement : c'est elle qui conserve les
   angles. */
function endDir(t,e){
  return e===1?{x:t.x1-t.x2,y:t.y1-t.y2}:{x:t.x2-t.x1,y:t.y2-t.y1};
}
function endFar(t,e){return e===1?{x:t.x2,y:t.y2}:{x:t.x1,y:t.y1};}
/* Axes à conserver pendant qu'on tire une articulation : ceux des points d'en
   face. Un segment tiré depuis le centre d'une pastille hors grille resterait
   sinon légèrement de biais — vertical à l'œil, mais dérivant d'une largeur de
   piste sur sa longueur. On retient l'axe le plus proche de la case visée :
   tirer le coude sous une pastille recentre ainsi la piste sur son centre. */
function tendAnchor(g,x,y){
  let ax=null,ay=null,bx=1e9,by=1e9;
  for(const o of g.ends){
    const f=endFar(o.t,o.e);
    const dx=Math.abs(f.x-x), dy=Math.abs(f.y-y);
    if(dx<bx){bx=dx;ax=f.x;}
    if(dy<by){by=dy;ay=f.y;}
  }
  return {x:ax,y:ay};
}
/* Poser une extrémité au centre d'une pastille ne recentre pas la piste : son
   autre bout reste sur la grille et le segment part de biais — vertical à
   l'œil, mais dérivant d'une largeur de piste sur sa longueur. Au relâchement,
   si ce bout est à moins d'un demi-pas de l'axe du point d'arrivée, on l'y
   ramène : le segment se redresse, et l'articulation emmène ses voisins. Un
   bout tenu par une pastille ou un via, lui, ne bouge pas. */
function straightenTend(g,to){
  if(!to||!(S.grid>0))return false;
  const tol=S.grid/2-1e-9;
  // on relève d'abord, puis on déplace : une articulation partagée par deux
  // segments tirés ne doit être redressée qu'une fois, et sur un seul axe
  const moves=[];
  for(const o of g.ends){
    const t=o.t, f=endFar(t,o.e);
    if(padAt(t.l,f.x,f.y)||viaAt(t.l,f.x,f.y))continue;
    if(moves.some(m=>m.l===t.l&&Math.abs(m.f.x-f.x)<EPS_J&&Math.abs(m.f.y-f.y)<EPS_J))continue;
    const dx=Math.abs(f.x-to.x), dy=Math.abs(f.y-to.y);
    let nx=f.x, ny=f.y;
    if(dx>1e-9&&dx<tol&&dy>=dx)nx=to.x;             // quasi vertical : même colonne
    else if(dy>1e-9&&dy<tol&&dx>=dy)ny=to.y;        // quasi horizontal : même ligne
    else continue;
    moves.push({l:t.l,f,x:r3(nx),y:r3(ny)});
  }
  for(const m of moves)
    for(const k of jointAt(m.f.x,m.f.y,m.l).ends){
      if(k.e===1){k.t.x1=m.x;k.t.y1=m.y;}
      else{k.t.x2=m.x;k.t.y2=m.y;}
    }
  return moves.length>0;
}
function crossN(a,b){
  const la=Math.hypot(a.x,a.y), lb=Math.hypot(b.x,b.y);
  return (!la||!lb)?0:(a.x*b.y-a.y*b.x)/(la*lb);   // sinus de l'angle entre eux
}
/* Portion droite dont un segment fait partie : la ligne entière, d'un coude à
   l'autre. Le routeur pose un segment par clic, et une ligne droite se trouve
   en plus coupée par tout ce qu'elle rencontre — pastille traversée, via,
   embranchement, changement de largeur. Il faut la prendre entière, et pas
   seulement jusqu'à la première de ces coupures : un morceau resté en arrière
   est parallèle à celui qu'on tire, donc aucune intersection ne peut lui rendre
   son angle — il basculerait de travers. On ne s'arrête donc qu'au vrai coude
   et au changement de net. Un via ne l'arrête pas non plus : une ligne droite
   qui change de couche reste une ligne droite, et la laisser derrière la
   coucherait de la même façon. `passe(v)` dit quels vias franchir : au
   glissement, seuls les vias tirés eux aussi — un via resté en place arrête
   la portion sur les autres couches. */
function collinearRun(t0,passe){
  /* Une courbe n'est colinéaire de rien : sa corde dit une direction que son
     cuivre ne suit pas. Elle reste seule, et le geste ne prend qu'elle. */
  if(isArc(t0))return new Set([t0]);
  const run=new Set([t0]), stack=[t0];
  while(stack.length){
    const t=stack.pop();
    for(const en of [1,2]){
      const x=en===1?t.x1:t.x2, y=en===1?t.y1:t.y2;
      let ends=jointAt(x,y,t.l).ends;
      const v=viaAt(t.l,x,y);
      if(v&&(!passe||passe(v)))for(let L=v.a;L<=v.b;L++)
        if(L!==t.l)ends=ends.concat(jointAt(x,y,L).ends);
      for(const o of ends){
        if(o.t===t||run.has(o.t)||o.t.net!==t.net||isArc(o.t))continue;
        if(Math.abs(crossN(endDir(t,en),endDir(o.t,o.e)))>1e-6)continue;
        run.add(o.t);stack.push(o.t);
      }
    }
  }
  return run;
}
/* Cuivre d'une couche que la pastille d'un via touche : l'extrémité posée
   dessus, mais aussi le segment qui ne fait que la traverser — rien n'oblige
   un via à tomber au bout d'une ligne. C'est le critère électrique, le même
   que celui de la connectivité : deux cuivres qui se recouvrent sont reliés.
   L'exiger au micron sur le centre du via, c'est arrêter la piste au premier
   changement de couche dont les bouts ne tombent pas pile sur l'axe. */
function viaTracks(v,L,net){
  const out=[];
  for(const t of S.tracks){
    if(t.l!==L||t.net!==net)continue;
    if(trkDist(v.x,v.y,t)<=v.d/2+t.w/2+EPS_J)out.push(t);
  }
  return out;
}
/* Piste entière : on part d'un segment et on suit de proche en proche les
   extrémités qui se touchent, tant qu'on reste sur le même net. Les
   embranchements sont pris eux aussi — « toute la piste » veut dire tout le
   cuivre d'un seul tenant, pas seulement la ligne posée sous le pointeur.

   `tousNiv` fait franchir les vias, autant de fois qu'il en faut : top, puis
   bottom, puis top à nouveau, la piste est prise en entier sur toutes les
   couches qu'elle traverse, vias compris — les laisser derrière déchirerait le
   changement de couche au premier glissement. Le franchissement se juge sur le
   segment entier et non sur ses seules extrémités : un via posé au milieu
   d'une ligne relie tout autant. Chaque via n'est ouvert qu'une fois, ce qui
   borne le balayage à ceux que la piste touche vraiment. */
function trackRun(t0,tousNiv){
  const tracks=new Set([t0]), vias=new Set(), stack=[t0];
  const prendre=t=>{
    if(tracks.has(t)||t.net!==t0.net)return;
    tracks.add(t);stack.push(t);
  };
  while(stack.length){
    const t=stack.pop();
    for(const en of [1,2]){
      const x=en===1?t.x1:t.x2, y=en===1?t.y1:t.y2;
      for(const o of jointAt(x,y,t.l).ends)prendre(o.t);
    }
    if(!tousNiv)continue;
    for(const v of S.vias){
      if(vias.has(v)||t.l<v.a||t.l>v.b)continue;
      // un via nommé autrement n'est pas de cette piste ; sans nom, il suit
      if(v.net&&t0.net&&v.net!==t0.net)continue;
      if(segDist(v.x,v.y,t.x1,t.y1,t.x2,t.y2)>v.d/2+t.w/2+EPS_J)continue;
      vias.add(v);
      for(let L=v.a;L<=v.b;L++)
        if(L!==t.l)for(const q of viaTracks(v,L,t.net))prendre(q);
    }
  }
  return {tracks,vias};
}
/* Maj+clic sur une piste : la sélection prend la piste entière, sur la couche
   où elle est. Un second Maj+clic au même endroit, aussitôt derrière, l'étend
   aux autres couches en franchissant les vias. Le doublé se reconnaît ici même
   et non sur `dblclick` : celui-ci arrive après les deux `pointerdown`, la
   sélection est déjà faite et le glissement déjà armé. On retient la piste
   prise au clic précédent — le second clic peut tomber sur un autre de ses
   segments, il compte quand même. */
const RUN_DBL=500;                     // ms entre les deux clics du doublé
let runClick=null;
function selectRun(t0,e){
  const now=Date.now();
  const twice=!!(runClick&&runClick.at&&now-runClick.at<=RUN_DBL&&runClick.set.has(t0));
  const r=trackRun(t0,twice);
  // Ctrl en plus de Maj : la piste entière s'ajoute à ce qui est déjà pris
  if(!(e&&(e.ctrlKey||e.metaKey)))clearSel();
  for(const t of r.tracks)S.sel.tracks.add(t);
  for(const v of r.vias)S.sel.vias.add(v);
  runClick={at:now,set:r.tracks};
  const n=r.tracks.size;
  hint(twice
    ? "Piste entière sur toutes les couches : "+n+" segment(s), "+r.vias.size+" via(s)."
    : "Piste entière : "+n+" segment(s). Un second Maj+clic ou double-clic la prend sur toutes les couches.");
  return r;
}
/* ==========================================================================
   Les murs d'une articulation
   --------------------------------------------------------------------------
   Le coude glisse le long de son voisin resté en place : ce voisin est le mur
   contre lequel l'articulation vient buter. Tirer plus loin que sa naissance
   n'a pas de sens — la ligne du mur y repart en arrière et la piste se replie
   en crochet, cette forme qu'on ne dessine jamais à la main.
   On relève donc, derrière le premier mur, ceux qui le suivent : la suite des
   segments non tirés, de coude en coude. Passé la naissance du premier, c'est
   le mur suivant qui prend le relais et le coude dépassé se replie sur
   l'articulation — il disparaîtra au relâchement. La piste se tend alors
   comme un fil, sans jamais revenir sur elle-même.
   La chaîne s'arrête à ce qui ne peut pas se replier : une pastille, un via,
   un embranchement, ou simplement un bout de piste libre.
   ========================================================================== */
const WALL_MAX=8;
function wallChain(f){
  const walls=[];
  let cur=f, near=null;
  while(walls.length<WALL_MAX){
    const A=endFar(cur.t,cur.e), d=endDir(cur.t,cur.e);
    walls.push({ax:A.x,ay:A.y,dx:d.x,dy:d.y,near});
    // un point tenu par du cuivre traversant ne se replie pas
    if(padAt(cur.t.l,A.x,A.y)||viaAt(cur.t.l,A.x,A.y))break;
    const at=jointAt(A.x,A.y,cur.t.l);
    // un embranchement non plus : replier l'un tirerait les autres de travers
    if(at.ends.length!==2||at.vias.length)break;
    const nx=at.ends.filter(o=>o.t!==cur.t&&!S.sel.tracks.has(o.t)&&o.t.net===cur.t.net);
    if(nx.length!==1||nx[0].t.locked)break;   // un voisin verrouillé ne se replie pas
    near=at.ends.map(o=>({t:o.t,e:o.e,x0:r3(A.x),y0:r3(A.y)}));
    cur=nx[0];
  }
  return walls;
}
/* Relevé des articulations de la sélection courante, avec les positions de
   départ : le déplacement s'applique ensuite en absolu, ce qui permet de le
   suspendre (Alt) puis de le reprendre sans décalage. */
function moveJoints(rigid){
  const anchors=new Set();
  for(const t of S.sel.tracks){
    anchors.add(anchorKey(t.l,t.x1,t.y1));
    anchors.add(anchorKey(t.l,t.x2,t.y2));
  }
  for(const v of S.sel.vias)anchors.add(anchorKey(v.a,v.x,v.y));
  const J=new Map();
  const at=(k,x,y)=>{
    if(!J.has(k))J.set(k,{x0:r3(x),y0:r3(y),ends:[],vias:[],slide:null});
    return J.get(k);
  };
  for(const t of S.tracks)
    for(const en of [1,2]){
      const x=en===1?t.x1:t.x2, y=en===1?t.y1:t.y2;
      const k=anchorKey(t.l,x,y);
      if(anchors.has(k))
        at(k,x,y).ends.push({t,e:en,x0:r3(x),y0:r3(y),f0:endFar(t,en),
                             sel:S.sel.tracks.has(t)});
    }
  for(const v of S.vias){
    const k=anchorKey(v.a,v.x,v.y);
    if(anchors.has(k))
      at(k,v.x,v.y).vias.push({v,x0:r3(v.x),y0:r3(v.y),sel:S.sel.vias.has(v)});
  }
  /* Le coude glisse le long du voisin resté en place jusqu'à retomber sur la
     ligne du segment tiré : chacun garde sa direction, donc son angle. Deux
     directions parallèles n'ont pas d'intersection — le point suit alors
     simplement le déplacement, comme avant.
     Un point tenu par une pastille ou un via qu'on déplace ne glisse pas : il
     suit son support, en bloc (`followMoved`). */
  for(const [k,j] of J){
    if(rigid&&rigid.has(k))continue;
    const fix=j.ends.filter(o=>!o.sel), sel=j.ends.filter(o=>o.sel);
    if(!fix.length||!sel.length)continue;
    for(const f of fix){
      const fd=endDir(f.t,f.e);
      for(const g of sel){
        const gd=endDir(g.t,g.e), G=endFar(g.t,g.e);
        if(Math.abs(crossN(fd,gd))<1e-4)continue;             // ~0,006 degre
        j.slide={gx:G.x,gy:G.y,gdx:gd.x,gdy:gd.y,walls:wallChain(f)};
        break;
      }
      if(j.slide)break;
    }
  }
  /* Un via qu'on n'a pas pris reste où il est : tirer la piste ne le déplace
     pas. Ses voisins non tirés restent avec lui, et un talon né de longueur
     nulle sur le via rattrape le segment tiré (`stubAt`) ; resté nul, il
     disparaît au relâchement (`pruneDeadTracks`). */
  for(const [k,j] of J){
    if(rigid&&rigid.has(k))continue;
    if(j.vias.some(a=>a.sel))continue;
    const sel=j.ends.filter(o=>o.sel);
    if(!sel.length)continue;
    // une pastille tient le bout comme un via : sans talon, glisser la piste l'en arrachait sans rien dire
    // ... et une voisine verrouillée aussi : elle ne se replie pas, le talon fait le lien
    if(!j.vias.length&&!padAt(sel[0].t.l,j.x0,j.y0)&&!j.ends.some(o=>!o.sel&&o.t.locked))continue;
    const V=j.vias.length?j.vias[0].v:{x:j.x0,y:j.y0}, x=r3(V.x), y=r3(V.y);
    j.vias=[];j.ends=sel.slice();j.slide=null;
    for(const l of new Set(sel.map(o=>o.t.l))){
      const s=sel.find(o=>o.t.l===l).t;
      const t={l,net:s.net,w:s.w,x1:x,y1:y,x2:x,y2:y};
      S.tracks.push(t);
      j.ends.push({t,e:2,x0:x,y0:y,f0:{x,y},sel:false});
    }
    j.stub={vx:V.x,vy:V.y,g:endFar(sel[0].t,sel[0].e),gd:endDir(sel[0].t,sel[0].e)};
  }
  return [...J.values()];
}
/* Où le talon parti du via fixe rejoint la ligne du segment tiré : à 45° de
   lui (droit en règle 90° ou libre), du côté de son autre bout — le segment
   raccourcit au lieu de dépasser le via. */
function stubAt(s,dx,dy){
  const L=Math.hypot(s.gd.x,s.gd.y)||1, ux=s.gd.x/L, uy=s.gd.y/L, c=Math.SQRT1_2;
  const m=cornerMode();
  const W=(m==="45"||m==="arc")?[{x:c*(ux-uy),y:c*(ux+uy)},{x:c*(ux+uy),y:c*(uy-ux)}]:[{x:-uy,y:ux}];
  const gx=s.g.x+dx-s.vx, gy=s.g.y+dy-s.vy;
  let best=null;
  for(const w of W){
    const k=(gx*uy-gy*ux)/(w.x*uy-w.y*ux);
    const p={x:s.vx+w.x*k,y:s.vy+w.y*k,eat:0};
    if(w.x*k*ux+w.y*k*uy<=1e-9)return p;      // gd regarde le via : du côté opposé
    if(!best)best=p;
  }
  return best;
}
/* Le mur retourné : sa direction renvoyée par la ligne du segment tiré. Un
   45° reste un 45°, un angle droit un angle droit — seul le côté change. C'est
   ce que fait la main quand le coude passe de l'autre bord de la pastille, et
   c'est la seule issue quand il n'y a plus de mur à replier derrière. */
function wallFlip(w,gdx,gdy){
  const L2=gdx*gdx+gdy*gdy;
  if(!L2)return {x:w.dx,y:w.dy};
  const k=(w.dx*gdx+w.dy*gdy)/L2;          // part du mur portée par le segment tiré
  return {x:2*k*gdx-w.dx,y:2*k*gdy-w.dy};  // l'autre part change de signe
}
/* Où l'articulation peut tomber, et combien de coudes elle a mangés pour y
   arriver — par ordre de préférence, car la première place n'est pas toujours
   tenable. `u` compte depuis la naissance du mur : 1 à l'articulation de
   départ, 0 à sa naissance. Négatif, le mur est consommé — au suivant.
   Trois places, dans cet ordre :
   1. l'appui franc du premier mur qui en offre un ;
   2. le retournement du dernier mur consommé, quand plus rien n'offre d'appui.
      Se contenter de translater l'articulation, comme avant, cassait son angle
      — le voisin partait alors de biais, ni droit ni à 45°, et la piste se
      mettait en travers de la grille. Le cas se présente dès qu'un mur
      parallèle au segment tiré suit le coude : un 45° pris entre deux droites
      de même sens ;
   3. l'appui du premier mur **au-delà de sa naissance** : le coude repart en
      arrière, ce qu'on évite tant qu'on peut, mais qui garde son angle sans
      renverser la portion tirée. C'est l'issue de secours quand le
      retournement, lui, la renverserait — voir `applyJoints`. */
function slideAt(s,dx,dy){
  const Gx=s.gx+dx, Gy=s.gy+dy, W=s.walls, out=[];
  let last=null, over=null;                           // dernier mur consommé, premier dépassé
  for(let k=0;k<W.length;k++){
    const w=W[k], den=w.dx*s.gdy-w.dy*s.gdx;
    if(Math.abs(den)<1e-12)continue;                  // mur parallèle : pas d'appui
    const u=((Gx-w.ax)*s.gdy-(Gy-w.ay)*s.gdx)/den;
    if(u>=0){out.push({x:w.ax+w.dx*u,y:w.ay+w.dy*u,eat:k});break;}
    if(!over)over={x:w.ax+w.dx*u,y:w.ay+w.dy*u,eat:k};
    last={w:w,u:u,k:k};                               // un mur derrière : il prend le relais
  }
  if(last){
    const d=wallFlip(last.w,s.gdx,s.gdy);
    out.push({x:last.w.ax-d.x*last.u,y:last.w.ay-d.y*last.u,eat:last.k});
  }
  if(over)out.push(over);
  return out;
}
/* La portion tirée repart-elle en arrière depuis cette articulation ? Ses deux
   bouts glissent chacun le long de son mur, et rien ne les empêche de se
   croiser : le segment prend alors une longueur négative, la piste se recroise
   au-dessus d'elle-même et dessine un **papillon** — l'auto-intersection que le
   Gerber refuse dans une région G36/G37, et qu'on ne trace jamais à la main.
   On compare la direction d'aujourd'hui à celle du départ : un produit scalaire
   négatif, c'est le segment retourné. */
function jointFlips(j){
  for(const o of j.ends){
    if(!o.sel)continue;
    const P=o.e===1?{x:o.t.x1,y:o.t.y1}:{x:o.t.x2,y:o.t.y2}, F=endFar(o.t,o.e);
    if((F.x-P.x)*(o.f0.x-o.x0)+(F.y-P.y)*(o.f0.y-o.y0)<-1e-9)return true;
  }
  return false;
}
function applyJoints(J,dx,dy,detach){
  if(!J)return;
  const put=(o,x,y)=>{if(o.e===1){o.t.x1=x;o.t.y1=y;}else{o.t.x2=x;o.t.y2=y;}};
  /* Poser une articulation à l'une de ses places : ses extrémités, ses vias, et
     les coudes mangés qui se replient sur elle. Les autres retournent d'où ils
     venaient — le glissement s'applique en absolu, revenir en arrière doit les
     rendre intacts. */
  const place=(j,c)=>{
    const W=j.slide?j.slide.walls:[];
    // sans appui, l'articulation suit simplement le déplacement
    const x=r3(c?c.x:j.x0+dx), y=r3(c?c.y:j.y0+dy), eat=c?c.eat:0;
    for(const o of j.ends)put(o,x,y);
    for(const a of j.vias){a.v.x=x;a.v.y=y;}
    for(let k=1;k<W.length;k++){
      const n=W[k].near;
      if(!n)continue;
      if(k<=eat)for(const o of n)put(o,x,y);
      else for(const o of n)put(o,o.x0,o.y0);
    }
  };
  for(const j of J){
    if(detach){                    // Alt : les voisins restent où ils sont
      const W=j.slide?j.slide.walls:[];
      for(const o of j.ends)if(!o.sel)put(o,o.x0,o.y0);
      for(const a of j.vias)if(!a.sel){a.v.x=a.x0;a.v.y=a.y0;}
      for(const w of W)if(w.near)for(const o of w.near)put(o,o.x0,o.y0);
      continue;
    }
    // intersection de la ligne du voisin (fixe) et de celle du segment tiré
    j.opt=j.stub?[stubAt(j.stub,dx,dy)]:j.slide?slideAt(j.slide,dx,dy):[];
    j.pick=0;
    place(j,j.opt[0]||null);
  }
  if(detach)return;
  /* Aucune portion tirée ne doit repartir en arrière sur elle-même : c'est le
     papillon. Une articulation qui renverse la sienne passe à la place
     suivante. Le voisin d'en face pouvant bouger à son tour, on repasse : deux
     tours suffisent, la liste des places étant courte. */
  for(let pass=0;pass<2;pass++){
    let stable=true;
    for(const j of J){
      while(j.pick<j.opt.length-1&&jointFlips(j)){
        place(j,j.opt[++j.pick]);stable=false;
      }
    }
    if(stable)break;
  }
}
/* ==========================================================================
   Le cuivre accroché à ce qu'on déplace
   --------------------------------------------------------------------------
   Déplacer un boîtier laissait ses pistes derrière lui, et déplacer un via
   étirait son dernier segment d'un seul trait, à l'angle que donnait le hasard
   — ce « V » qu'on ne dessine jamais à la main. Le cuivre suit désormais comme
   dans le glissement d'Altium ou de KiCad (`dragCornerInternal` du routeur
   PNS), en gardant ses 45° :
   - chaque piste qui arrive sur une pastille ou un via déplacé est suivie, de
     coude en coude, jusqu'à ce qui la tient : une pastille, un via, un
     embranchement ;
   - si ce bout-là bouge lui aussi (deux pastilles du même boîtier, le via et
     son boîtier), la piste part en bloc ;
   - sinon on garde la piste telle quelle jusqu'à un sommet, et de là on
     repart vers le point déplacé par un coude à 45° (ou 90°, selon la règle)
     dont la première jambe PROLONGE le segment d'origine : le coude glisse le
     long de son voisin. On prend le sommet le plus proche du point tiré qui
     s'y prête, et on recule d'un sommet quand le coude tournerait à
     rebrousse-poil, recroiserait la piste ou passerait sous l'isolation.
   Le tracé se recalcule à chaque mouvement depuis la forme de départ :
   revenir en arrière rend la piste intacte. En règle « libre », le bout
   s'étire simplement, comme avant.
   ========================================================================== */
const FOLLOW_MAX=64;
function followMoved(){
  const fps=[...S.sel.fps].map(fpById).filter(Boolean), vias=[...S.sel.vias];
  /* `p0fp` : le boîtier qui emporte chaque point tiré, `rigidOf` celui d'une
     piste qui part en bloc — `transformFps` en tire la rotation à appliquer */
  const out={chains:[],rubber:[],rigid:new Set(),keys:new Set(),own:new Set(),skip:null,
             fps,vias,mobile:[],base:null,p0fp:new Map(),rigidOf:new Map(),ripped:[],
             rigidVia:new Set()};
  // glisser, étirer ou arracher (`25-liens.js`) ; un via tiré seul glisse toujours
  const etch=fps.length?moveEtch():"glisser";
  if(!fps.length&&!vias.length)return out;
  const pads=[];
  for(const fp of fps)for(const q of padsWorld(fp))pads.push({q,L:padCuLayers(fp,q),fp});
  const user=S.sel.tracks;
  // l'emprise de ce qu'on déplace : sur une carte chargée, on n'examine pas
  // chaque bout de piste contre chaque pastille
  let bx1=1e9,by1=1e9,bx2=-1e9,by2=-1e9;
  for(const p of pads){
    const r=Math.hypot(p.q.w,p.q.h)/2;
    bx1=Math.min(bx1,p.q.x-r);bx2=Math.max(bx2,p.q.x+r);
    by1=Math.min(by1,p.q.y-r);by2=Math.max(by2,p.q.y+r);
  }
  for(const v of vias){
    bx1=Math.min(bx1,v.x);bx2=Math.max(bx2,v.x);by1=Math.min(by1,v.y);by2=Math.max(by2,v.y);
  }
  // un point porté par ce qu'on déplace : pastille d'un boîtier tiré, via tiré
  const held=(l,x,y)=>{
    if(x<bx1-EPS_J||x>bx2+EPS_J||y<by1-EPS_J||y>by2+EPS_J)return false;
    for(const v of vias)
      if(l>=v.a&&l<=v.b&&Math.abs(v.x-x)<EPS_J&&Math.abs(v.y-y)<EPS_J)return true;
    for(const p of pads)if(p.L.includes(l)&&padDist(x,y,p.q)<=EPS_J)return true;
    return false;
  };
  // le boîtier qui tient ce bout : son lien s'il en vient, sinon la pastille
  const fpIds=new Set(fps.map(f=>f.id));
  const holder=(t,e,x,y)=>{
    const a=t["a"+e];
    if(a&&a.f!=null&&fpIds.has(a.f))return a.f;
    // un via de sortie : le boîtier qui l'emporte
    if(drag&&drag.fanout)
      for(const [v,id] of drag.fanout)
        if(t.l>=v.a&&t.l<=v.b&&Math.abs(v.x-x)<EPS_J&&Math.abs(v.y-y)<EPS_J)return id;
    for(const p of pads)if(p.L.includes(t.l)&&padDist(x,y,p.q)<=EPS_J)return p.fp.id;
    return null;
  };
  for(const v of vias)out.keys.add(anchorKey(v.a,v.x,v.y));
  const mode=cornerMode(), seen=new Set(), verrous=new Set();
  for(const t of [...S.tracks]){
    for(const en of [1,2]){
      const x=en===1?t.x1:t.x2, y=en===1?t.y1:t.y2;
      if(!held(t.l,x,y))continue;
      out.keys.add(anchorKey(t.l,x,y));
      if(user.has(t)||seen.has(t))continue;
      // une piste verrouillée ne suit pas le boîtier : elle reste, la liaison est à refaire
      if(t.locked){verrous.add(t);continue;}
      seen.add(t);
      const P0={x,y}, hid=holder(t,en,x,y);
      out.p0fp.set(P0,hid);
      if(etch!=="arracher"&&(isArc(t)||mode==="free")){
        out.rubber.push({t,e:en,P0});out.own.add(t);continue;
      }
      /* « étirer » : seule la piste qui va vers ce qui reste s'étire ; celle
         tendue entre deux points qui bougent (deux membres d'un groupe, un
         composant et son via) part en bloc, comme dans les autres conduites */
      const etire=etch==="etirer";
      // de coude en coude jusqu'à ce qui tient la piste
      const list=[t];
      let cur=t, ce=en, end="fixe";
      for(let k=0;k<FOLLOW_MAX;k++){
        const F=endFar(cur,ce);
        if(held(cur.l,F.x,F.y)){end="bouge";break;}
        if(padAt(cur.l,F.x,F.y)||viaAt(cur.l,F.x,F.y))break;
        const j=jointAt(F.x,F.y,cur.l);
        if(j.ends.length!==2||j.vias.length)break;
        const nx=j.ends.find(o=>o.t!==cur);
        if(!nx||nx.t.net!==cur.net)break;
        // un morceau sélectionné bouge avec sa propre articulation : on s'arrête
        // avant lui, et seul le bout accroché s'étire
        if(user.has(nx.t)){end="sel";break;}
        if(isArc(nx.t)||nx.t.w!==cur.w||seen.has(nx.t)||nx.t.locked)break;   // ni repliée par sa voisine
        list.push(nx.t);seen.add(nx.t);
        cur=nx.t;ce=nx.e;
      }
      if(end==="bouge"){
        for(const o of list){out.rigid.add(o);out.own.add(o);out.rigidOf.set(o,hid);}
        // la piste qui mène au via de sortie : Alt la garde en place avec lui
        const Fz=endFar(cur,ce);
        if(drag&&drag.fanout)
          for(const v of drag.fanout.keys())
            if((Math.abs(v.x-x)<EPS_J&&Math.abs(v.y-y)<EPS_J)||(Math.abs(v.x-Fz.x)<EPS_J&&Math.abs(v.y-Fz.y)<EPS_J))
              for(const o of list)out.rigidVia.add(o);
        continue;
      }
      if(etire){
        for(let k=1;k<list.length;k++)seen.delete(list[k]);
        out.rubber.push({t,e:en,P0});out.own.add(t);continue;
      }
      if(etch==="arracher"){
        if(end==="sel")for(let k=1;k<list.length;k++)seen.delete(list[k]);
        out.ripped.push(...(end==="sel"?[t]:list));
        continue;
      }
      if(end==="sel"){
        for(let k=1;k<list.length;k++)seen.delete(list[k]);
        out.rubber.push({t,e:en,P0});out.own.add(t);continue;
      }
      // les sommets du bout tenu (V0) jusqu'au point tiré (Vn)
      const V=[{x:x,y:y}];
      for(const o of list){
        const e=o===t?en:(Math.abs(o.x1-V[V.length-1].x)<EPS_J&&Math.abs(o.y1-V[V.length-1].y)<EPS_J?1:2);
        const F=endFar(o,e);
        V.push({x:F.x,y:F.y});
      }
      V.reverse();
      const trk=list.slice().reverse();
      trk.forEach(o=>out.own.add(o));
      /* Une jambe de plus que la piste n'a de segments : c'est ce qu'il faut au
         pire pour plier le dernier en deux. Elle naît repliée sur le point tiré
         et disparaît au relâchement si le tracé n'en a pas eu besoin. */
      const spare=Object.assign({},t,{x1:x,y1:y,x2:x,y2:y});
      delete spare.ca;
      S.tracks.push(spare);
      trk.push(spare);out.own.add(spare);
      out.chains.push({V,trk,orig:trk.map(o=>({x1:o.x1,y1:o.y1,x2:o.x2,y2:o.y2})),
                       P0,l:t.l,net:t.net,w:t.w,mode});
    }
  }
  if(verrous.size)hint(verrous.size+" piste(s) verrouillée(s) laissée(s) en place : la liaison sera à refaire — Déverrouiller pour qu'elles suivent.");
  return out;
}
/* Sens d'un segment rangé parmi les huit du tracé : 0 = est, puis par
   quarts de tour de 45°. */
function dirIdx(a,b){
  return ((Math.round(Math.atan2(b.y-a.y,b.x-a.x)/(Math.PI/4))%8)+8)%8;
}
/* Écart entre deux des huit sens, en huitièmes de tour (0 à 4). */
function dirGap(a,b){const d=Math.abs(a-b)%8;return Math.min(d,8-d);}
/* Les deux coudes possibles de a vers b, en suites de sommets. */
function followLegs(a,b,mode){
  const out=[];
  for(const post of [false,true]){
    const segs=routeCorner(a,b,post,mode,0);
    const pts=[{x:a.x,y:a.y}];
    for(const s of segs)pts.push({x:r3(s.x2),y:r3(s.y2)});
    pts[pts.length-1]={x:b.x,y:b.y};
    if(!out.some(q=>q.length===pts.length&&q.every((p,i)=>p.x===pts[i].x&&p.y===pts[i].y)))
      out.push(pts);
  }
  return out;
}
function segsCross(a,b,c,d){
  const d1=b.x-a.x, d2=b.y-a.y, d3=d.x-c.x, d4=d.y-c.y;
  const den=d1*d4-d2*d3;
  if(Math.abs(den)<1e-12)return false;
  const ex=c.x-a.x, ey=c.y-a.y;
  const t=(ex*d4-ey*d3)/den, u=(ex*d2-ey*d1)/den;
  return t>1e-9&&t<1-1e-9&&u>1e-9&&u<1-1e-9;
}
/* Le nouveau tracé d'une piste qui suit : les sommets V0..Vi gardés, puis un
   coude jusqu'au point tiré P. Renvoie la suite complète des sommets.
   `N` est le monde tel qu'il est À CET INSTANT du geste (`followWorld`) : nul,
   l'isolation n'est pas jugée (anti-collision coupée, piste sans net).
   Quand aucun coude direct ne passe, la piste CONTOURNE l'obstacle comme au
   routage interactif (`pnsWalkaround`), puis l'optimiseur retend le détour. */
const FOLLOW_WALK=4;          // coudes candidats qu'on essaie de faire contourner
function followPath(c,P,N,only,walk){
  const V=c.V, n=V.length-1, mode=c.mode, cands=[];
  const turn=mode==="90"?2:1;
  for(let i=n-(n>1?2:1);i>=0;i--){
    const ds=dirIdx(V[i],V[i+1]);
    const dp=i>0?dirIdx(V[i-1],V[i]):null;
    const legs=followLegs(V[i],P,mode);
    // 1. la première jambe prolonge le segment d'origine : le coude glisse
    for(const pts of legs)
      if(pts.length<2||dirIdx(pts[0],pts[1])===ds)cands.push({i,pts});
    // 2. sinon, elle tourne franchement depuis le segment d'avant
    if(dp!=null)
      for(const pts of legs){
        if(pts.length<2)continue;
        const d0=dirIdx(pts[0],pts[1]), g=dirGap(dp,d0);
        if(d0!==ds&&(g===0||g===turn))cands.push({i,pts});
      }
  }
  // 3. en dernier recours, tout repart du bout tenu — le sens de la dernière
  //    jambe d'origine d'abord, comme KiCad
  const last=dirIdx(V[n-1],V[n]), legs0=followLegs(V[0],P,mode);
  if(mode!=="90"&&last%2===0)legs0.reverse();
  for(const pts of legs0)cands.push({i:0,pts,last:true});
  const poly=(i,pts)=>V.slice(0,i).concat(pts);
  // la piste ne doit pas se recroiser, ni repartir à rebrousse-poil au sommet gardé
  const ok=(i,pts)=>{
    const Q=poly(i,pts);
    for(let a=i;a<Q.length-1;a++)
      for(let b=0;b<a-1;b++)
        if(segsCross(Q[a],Q[a+1],Q[b],Q[b+1]))return false;
    if(i>0&&pts.length>1&&dirGap(dirIdx(V[i-1],V[i]),dirIdx(pts[0],pts[1]))>2)return false;
    return true;
  };
  const line=pts=>({l:c.l,net:c.net,w:c.w,pts});
  /* Ce qui tient les deux bouts n'est pas un obstacle : c'est là que la piste
     doit arriver, même quand la pastille n'a pas (encore) de net. */
  let skip=null;
  if(N){
    skip=new Set();
    for(const p of [V[0],P]){
      const j=N.jointAt(c.l,p.x,p.y);
      for(const it of j.pads)skip.add(it);
      for(const it of j.vias)skip.add(it);
    }
  }
  const clean=pts=>{
    if(!N)return true;
    const q=pnsSimplify(pts);
    return q.length<2||!N.firstObstacle(line(q),skip,only);
  };
  const valid=[];
  for(const k of cands){
    if(!k.last&&!ok(k.i,k.pts))continue;
    if(clean(k.pts))return poly(k.i,k.pts);
    valid.push(k);
  }
  /* Aucun coude direct ne passe : on contourne. Chaque candidat retenu part de
     son sommet gardé ; on garde le détour abouti le plus court. */
  if(N&&walk){
    let best=null;
    const vus=new Set();
    for(const k of valid){
      if(vus.size>=FOLLOW_WALK)break;
      const cle=k.i+"|"+k.pts.map(p=>p.x+","+p.y).join(";");
      if(vus.has(cle))continue;
      vus.add(cle);
      const w=pnsWalkaround(N,line(k.pts),skip,null,only);
      if(!w.ok||w.pts.length<2)continue;
      let pts=only?w.pts:pnsOptimize(N,line(w.pts),skip);
      if(pts.length<2||N.firstObstacle(line(pts),skip,only))pts=w.pts;
      pts=followSmooth(N,line(pts),skip,mode,only);
      // les deux bouts exacts : le sommet gardé et le point tiré
      pts=pts.map(p=>({x:p.x,y:p.y}));
      pts[0]={x:V[k.i].x,y:V[k.i].y};
      pts[pts.length-1]={x:P.x,y:P.y};
      if(!ok(k.i,pts))continue;
      const Q=poly(k.i,pts), L=pnsLen(Q);
      if(!best||L<best.L-1e-9)best={Q,L};
    }
    if(best)return best.Q;
  }
  const k=valid[0]||cands[cands.length-1];
  return poly(k.i,k.pts);
}
/* Retendre un détour sans le rallonger. L'optimiseur du routeur ne garde un
   raccourci que s'il est PLUS COURT ; or entre deux points, tous les chemins à
   45° qui ne reviennent pas en arrière ont la même longueur. Le tour d'une
   enveloppe laisse donc des marches — un crochet de quelques dixièmes au ras
   de la pastille — que rien ne retire. Ici, un coude direct qui remplace
   plusieurs sommets est gardé dès qu'il ne rallonge pas : moins de coudes, à
   longueur égale, c'est le tracé qu'on aurait posé à la main. */
function followSmooth(N,line,skip,mode,only){
  let pts=pnsSimplify(line.pts);
  for(let r=0;r<PNS_OPT_ROUNDS*2&&pts.length>2;r++){
    let gagne=null;
    const L0=pnsLen(pts);
    for(let n=pts.length-1;n>=2&&!gagne;n--)
      for(let i=0;i+n<pts.length&&!gagne;i++)
        for(const post of [false,true]){
          const legs=routeCorner(pts[i],pts[i+n],post,mode,0);
          if(!legs.length)continue;
          const cand=pnsSimplify(pts.slice(0,i+1)
                                    .concat(legs.map(s=>({x:s.x2,y:s.y2})),pts.slice(i+n+1)));
          if(cand.length>=pts.length||pnsLen(cand)>L0+1e-6)continue;
          if(!pnsIs45(cand,mode)||!pnsSurCarte(cand))continue;
          if(N.firstObstacle(Object.assign({},line,{pts:cand}),skip,only))continue;
          gagne=cand;break;
        }
    if(!gagne)break;
    pts=gagne;                     // un sommet de moins à chaque tour : ça termine
  }
  return pts;
}
/* Le monde de départ du geste : celui du document, moins tout ce que le geste
   emmène — pastilles des boîtiers tirés, vias tirés, cuivre qui bouge. Ils y
   reviendront à chaque mouvement, à leur place du moment (`followWorld`). */
function followBase(F){
  const W=pnsWorld(), B=W.branch();
  const fset=new Set(F.fps), vset=new Set(F.vias), mob=new Set(F.mobile);
  for(const it of W.all())
    if((it.fp&&fset.has(it.fp))||(it.v&&vset.has(it.v))||(it.src&&mob.has(it.src)))B.remove(it);
  return B;
}
/* Le monde à cet instant du geste. Les pastilles du boîtier tiré y sont des
   obstacles comme les autres : la piste d'une broche ne doit pas frôler la
   broche voisine, qui a bougé avec elle. */
function followWorld(F){
  const N=F.base.branch(), chain=new Set();
  for(const c of F.chains)for(const t of c.trk)chain.add(t);
  for(const fp of F.fps)for(const q of padsWorld(fp))for(const it of pnsItemsPad(fp,q))N.add(it);
  for(const fp of F.fps)for(const h of trousDe(fp))if(h.d>0)N.add(pnsItemTrou(h));   // ses trous la suivent
  for(const v of F.vias)N.add(pnsItemVia(v));
  for(const t of F.mobile)
    if(!chain.has(t)&&dist(t.x1,t.y1,t.x2,t.y2)>1e-9)
      for(const it of pnsItemsTrack(t))N.add(it);
  return N;
}
/* Une jambe de plus pour une piste qui suit : le détour en demande parfois
   davantage que la piste n'avait de segments. Elle naît repliée sur le point
   tiré, entre dans tout ce que le geste surveille, et part au relâchement si
   elle n'a plus servi. */
function followGrow(F,c,P0){
  const t=Object.assign({},c.trk[c.trk.length-1],{x1:P0.x,y1:P0.y,x2:P0.x,y2:P0.y});
  delete t.ca;
  S.tracks.push(t);
  c.trk.push(t);c.orig.push({x1:P0.x,y1:P0.y,x2:P0.x,y2:P0.y});
  F.own.add(t);
  if(F.skip)F.skip.add(t);
  if(drag&&drag.clear){drag.clear.list.push(t);drag.clear.skip.add(t);}
  if(drag&&drag.cross)drag.cross.list.push(t);
  if(drag&&drag.acute)drag.acute.list.push(t);
  return t;
}
/* Posé à chaque mouvement, après les articulations. `alt` : les voisins
   restent où ils sont — le cuivre qui suivait reprend sa forme de départ.
   La conduite face à l'obstacle est celle du routage (`S.rule.route`) :
     « shove » quand on tire un BOÎTIER, les pistes qui suivent ne contournent
               que les pastilles, et tout ce qui bouge — elles, les pastilles
               du boîtier, les vias tirés avec lui — POUSSE le cuivre voisin
               (`followShove`). Sans issue, on se rabat sur le contournement.
               Un via tiré seul, lui, bute toujours sur l'obstacle ;
     « walk »  elles contournent tout obstacle ;
     « mark »  elles prennent le coude direct le plus propre, sans détour. */
function applyFollow(F,dx,dy,alt){
  if(!F)return;
  // `F.map` : une rotation ou un retournement (`transformFps`) dit où va chaque point
  const at=F.map&&!alt?F.map:P0=>alt?{x:P0.x,y:P0.y}:{x:r3(P0.x+dx),y:r3(P0.y+dy)};
  for(const r of F.rubber){
    const P=at(r.P0);
    if(r.e===1){r.t.x1=P.x;r.t.y1=P.y;}else{r.t.x2=P.x;r.t.y2=P.y;}
  }
  const mode=F.base?routeMode():"mark";
  F.shove=null;
  // un via tiré seul bute, comme avant : seul un boîtier pousse le cuivre
  if(!alt&&F.base&&mode==="shove"&&F.fps.length){
    followChains(F,at,followWorld(F),"P",true);
    const r=followShove(F);
    if(r){F.shove=r;S.dragShove=r;return;}
  }
  S.dragShove=null;
  followChains(F,at,!alt&&F.base?followWorld(F):null,null,mode!=="mark");
}
function followChains(F,at,N,only,walk){
  for(const c of F.chains){
    const P=at(c.P0);
    // sur place (ou Alt) : la forme de départ, telle quelle
    const Q=(P.x===c.P0.x&&P.y===c.P0.y)?null:followPath(c,P,c.net?N:null,only,walk);
    c.cur=Q||c.V;
    if(!Q){
      c.trk.forEach((t,k)=>Object.assign(t,c.orig[k]));
    }else{
      while(c.trk.length<Q.length-1)followGrow(F,c,c.P0);
      // les segments gardés reprennent leur forme exacte, les autres portent le coude
      let k=0;
      for(;k<Q.length-1;k++){
        const t=c.trk[k], o=c.orig[k];
        const same=o&&k<c.V.length-1&&Q[k].x===c.V[k].x&&Q[k].y===c.V[k].y&&
                   Q[k+1].x===c.V[k+1].x&&Q[k+1].y===c.V[k+1].y;
        if(same){Object.assign(t,o);continue;}
        t.x1=Q[k].x;t.y1=Q[k].y;t.x2=Q[k+1].x;t.y2=Q[k+1].y;
      }
      for(;k<c.trk.length;k++){
        const t=c.trk[k];
        t.x1=P.x;t.y1=P.y;t.x2=P.x;t.y2=P.y;             // replié : parti au relâchement
      }
    }
    // la piste posée devient un obstacle pour celles des autres nets qui suivent
    if(N)for(const t of c.trk)
      if(dist(t.x1,t.y1,t.x2,t.y2)>1e-9)N.add(pnsItemTrack(t));
  }
}
/* ==========================================================================
   Le shove d'un boîtier qu'on déplace
   --------------------------------------------------------------------------
   Tout ce que le geste emmène devient une TÊTE du shove (`pnsShoveHeads`) :
   les pistes qui suivent, le cuivre sélectionné, et aussi les pastilles du
   boîtier et les vias tirés — des têtes-objets, qui poussent sans jamais se
   laisser pousser. Le reste du cuivre s'écarte de proche en proche, dans le
   monde de départ privé de ce qui bouge (`followBase`).
   Rien n'est écrit dans la carte pendant le geste : le résultat voyage dans
   `F.shove`, le rendu le montre en pointillé, et le relâchement le verse
   (`pnsApply`).
   Une garde : ce qui tient le cuivre qui bouge ne doit pas partir. Une piste
   poussée qui partait d'un point où arrive une piste qui suit doit y arriver
   encore, et un via poussé ne doit pas être celui où l'une d'elles s'accroche.
   Sinon on renonce, et le geste se rabat sur le contournement. */
/* Poser une ligne poussée au micron SANS casser ses 45°. Les sommets d'un tour
   d'enveloppe ne tombent pas sur la grille du micron ; arrondir chaque
   coordonnée à part décale un bout d'un micron et pas l'autre — sur un pan de
   deux dixièmes, c'est 0,12° : un angle bâtard. On repose donc chaque sommet
   le long de SA direction, d'une longueur ronde, puis le dernier coude à
   l'intersection des deux dernières directions, pour retomber pile sur le bout
   tenu. */
const DIR8V=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
function followRound45(pts){
  const q=pts.map(p=>({x:r3(p.x),y:r3(p.y)}));
  const n=pts.length;
  if(n<3||cornerMode()==="free")return q;
  const d=[];
  for(let i=0;i+1<n;i++)d.push(DIR8V[dirIdx(pts[i],pts[i+1])]);
  for(let i=1;i<n-1;i++){
    const a=q[i-1], v=d[i-1], L=r3(((pts[i].x-a.x)*v[0]+(pts[i].y-a.y)*v[1])/(v[0]*v[0]+v[1]*v[1]));
    q[i]={x:r3(a.x+v[0]*L),y:r3(a.y+v[1]*L)};
  }
  // le dernier coude : sur la direction d'avant, et sur celle qui mène au bout tenu
  const A=q[n-3], u=d[n-3], w=d[n-2], E=q[n-1];
  const den=u[0]*w[1]-u[1]*w[0];
  if(Math.abs(den)>1e-12){
    const s=((E.x-A.x)*w[1]-(E.y-A.y)*w[0])/den;
    q[n-2]={x:r3(A.x+u[0]*s),y:r3(A.y+u[1]*s)};
  }
  return q;
}
function followShove(F){
  const heads=[], own=new Set();
  for(const c of F.chains){
    for(const t of c.trk)own.add(t);
    const pts=pnsSimplify(c.cur||c.V);
    if(pts.length>=2)heads.push({l:c.l,net:c.net,w:c.w,pts});
  }
  for(const t of F.mobile){
    if(own.has(t)||dist(t.x1,t.y1,t.x2,t.y2)<1e-9)continue;
    for(const s of trkSegs(t))
      heads.push({l:t.l,net:t.net,w:t.w,pts:[{x:s.x1,y:s.y1},{x:s.x2,y:s.y2}]});
  }
  // un boîtier est UNE tête : ses pastilles poussent ensemble
  for(const fp of F.fps)heads.push({items:padsWorld(fp).flatMap(q=>pnsItemsPad(fp,q))
    .concat(trousDe(fp).filter(h=>h.d>0).map(pnsItemTrou)),group:true});
  for(const v of F.vias)heads.push({item:pnsItemVia(v)});
  const r=pnsShoveHeads(F.base,heads,null,Date.now(),{tendre:true});
  if(!r||!r.ok)return null;
  if(!(r.lignes&&r.lignes.length)&&!(r.vias&&r.vias.length))return null;   // rien à pousser
  /* Une paire différentielle ne se pousse pas brin par brin : l'écart de la
     paire et la règle propre à ses vias y seraient perdus. On la contourne. */
  for(const L of (r.lignes||[]))if(dpOfNet(L.net))return null;
  /* Le cuivre poussé longe l'enveloppe au plus près, marches comprises. On le
     retend, une ligne après l'autre, dans le monde que le shove a laissé — les
     têtes à leur place, les lignes déjà retendues à la leur. */
  const B=r.node;
  for(const L of (r.lignes||[])){
    const line=pts=>({l:L.l,net:L.net,w:L.w,pts});
    const cands=[];
    if(B)cands.push(followSmooth(B,line(pnsOptimize(B,line(L.pts),null)),null,cornerMode()));
    cands.push(L.pts);
    for(const c of cands){
      const q=followRound45(c);
      if(!pnsIs45(q))continue;
      if(B&&B.firstObstacle(line(q),null))continue;
      if(B&&L.items)L.items=pnsRelink(B,L,q);
      L.pts=q;
      break;
    }
  }
  for(const v of (r.vias||[]))if(v&&dpOfNet(v.orig.net))return null;
  // les points qui tiennent ce qui bouge
  const key=(l,x,y)=>l+"|"+r3(x)+"|"+r3(y), tient=new Set(), pts=new Set();
  const suit=[...F.mobile,...own];
  for(const t of suit){
    if(dist(t.x1,t.y1,t.x2,t.y2)<1e-9)continue;
    tient.add(key(t.l,t.x1,t.y1));tient.add(key(t.l,t.x2,t.y2));
    pts.add(r3(t.x1)+"|"+r3(t.y1));pts.add(r3(t.x2)+"|"+r3(t.y2));
  }
  for(const v of (r.vias||[]))
    if(v&&pts.has(r3(v.orig.x)+"|"+r3(v.orig.y)))return null;
  for(const L of (r.lignes||[]))
    for(const t of L.orig)
      for(const e of [[t.x1,t.y1],[t.x2,t.y2]]){
        if(!tient.has(key(t.l,e[0],e[1])))continue;
        if(!L.pts.some(p=>Math.abs(p.x-e[0])<5e-4&&Math.abs(p.y-e[1])<5e-4))return null;
      }
  return r;
}
/* Premier déplacement réel : la sélection s'étend aux portions droites, et on
   relève l'état de départ de tout ce qui va bouger. */
function beginMove(){
  // la sélection d'origine, pour rejouer le geste sous une autre conduite
  if(!drag.selSnap)drag.selSnap=dragSelSnap();
  for(const t of [...S.sel.tracks])
    for(const o of collinearRun(t,v=>S.sel.vias.has(v)))S.sel.tracks.add(o);
  verrousRetirer();                // les objets verrouillés restent où ils sont (46-edition.js)
  // les vias de sortie des boîtiers tirés partent avec eux (`25-liens.js`)
  drag.fanout=fanoutTake();
  // l'état des boîtiers au départ : une rotation en plein geste en part
  drag.avant=linkAvant([...S.sel.fps].map(fpById).filter(Boolean));

  const fol=followMoved();
  // conduite « arracher » : les pistes accrochées quittent la carte
  if(fol.ripped.length){
    const R=new Set(fol.ripped);
    S.tracks=S.tracks.filter(t=>!R.has(t));
    for(const t of R)S.sel.tracks.delete(t);
  }
  drag.follow=fol;
  drag.trk=[...S.sel.tracks].map(t=>({t,x1:t.x1,y1:t.y1,x2:t.x2,y2:t.y2}));
  // une piste tendue entre deux points qui bougent part en bloc, comme la sélection
  // (sa couche et celle des vias : un groupe retourné les passe en miroir, `27-groupes.js`)
  for(const t of fol.rigid)drag.trk.push({t,x1:t.x1,y1:t.y1,x2:t.x2,y2:t.y2,l:t.l,ca:t.ca});
  drag.via=[...S.sel.vias].map(v=>({v,x:v.x,y:v.y,a:v.a,b:v.b}));
  drag.joints=moveJoints(fol.keys);
  const fps=[...S.sel.fps].map(fpById).filter(Boolean);
  fol.skip=new Set([...movedTracks(),...S.sel.vias,...fps]);
  armClear([...movedTracks()],[...S.sel.vias],fps);
  // le monde que les pistes qui suivent doivent éviter, sans ce qui bouge
  if(S.avoid&&(fol.fps.length||fol.vias.length||(routeMode()==="shove"&&drag.trk.length))){fol.mobile=[...movedTracks()];fol.base=followBase(fol);}
  // les chanfreins présents AVANT le geste : ce sont eux qu'on rendra s'ils se replient.
  // Ceux d'une piste qui suit sont redessinés par elle : ils ne se « perdent » pas
  drag.diag=diagTracks([...movedTracks()].filter(t=>!fol.own.has(t)));
  drag.drw=selDrawingsPcb().map(d=>({d,x1:d.x1,y1:d.y1,x2:d.x2,y2:d.y2,
    pts:d.pts?d.pts.map(p=>({x:p.x,y:p.y})):null,
    trous:d.trous?d.trous.map(t=>t.map(p=>({x:p.x,y:p.y}))):null}));
  drag.holes=selHolesPcb().map(h=>({h,x:h.x,y:h.y}));
  // un boîtier emmène ses pastilles, une zone son contour : c'est un autre
  // problème que l'isolation d'une piste, on laisse alors le geste libre. Seul
  // l'angle aigu reste surveillé : la piste qui suit en règle « libre » s'étire
  // d'un trait, et passé le coude précédent elle repartirait en V.
  if(S.sel.fps.size||S.sel.zones.size||S.sel.cuts.size||(S.sel.holes&&S.sel.holes.size)){drag.clear=null;drag.cross=null;}
  armFpClear();
  if(fol.fps.length)
    hint("Pistes : « "+MOVE_ETCH[moveEtch()]+" » (Maj+Espace pour changer) · R ou Espace : "+
         "quart de tour · Alt : les pistes restent en place.");
}
/* L'anti-collision d'un boîtier : ses pastilles contre le cuivre des autres nets,
   à l'isolation (la mesure du DRC, `colliding`), et son corps contre celui d'un
   boîtier de la même face. Deux faces opposées se superposent légitimement, tant
   que les pastilles traversantes ne se gênent pas. Rend la gêne en clair, ou "". */
let FP_GENE_QUI="";                    // l'obstacle de la dernière gêne : son boîtier, ou son net
function fpGene(fp,skip,duresSeules){
  const N=pnsWorld();
  FP_GENE_QUI="";
  for(const q of padsWorld(fp))
    for(const probe of pnsItemsPad(fp,q))
      for(const o of N.colliding(probe,skip)){
        if(duresSeules&&o.k!=="P")continue;          // le cuivre qui s'écarte ne bute pas
        FP_GENE_QUI=o.k==="P"&&o.fp?"F"+o.fp.id:o.k+"|"+(o.net||"")+(o.npth?"|npth":"");
        return o.k==="V"?"un via"+(o.net?" de "+o.net:""):
               o.npth?"un trou NPTH":
               o.k==="P"?"la pastille "+padDesig(o.fp,o.src):
                         "une piste"+(o.net?" de "+o.net:"");
      }
  const A=fpCorps(fp), ab=polyBBox(A), I=fpCorpsIndex(), C=FP_CASE;
  for(let i=Math.floor(ab.x1/C);i<=Math.floor(ab.x2/C);i++)
    for(let j=Math.floor(ab.y1/C);j<=Math.floor(ab.y2/C);j++)
      for(const o of I.get(i+"|"+j)||[]){
        const g=o.f, bb=o.b;
        if(g===fp||skip.has(g)||!!g.side!==!!fp.side)continue;
        if(bb.x1>ab.x2||bb.x2<ab.x1||bb.y1>ab.y2||bb.y2<ab.y1)continue;
        if(polysTouchent(A,o.P)){FP_GENE_QUI="F"+g.id;return "le corps de "+g.ref;}
      }
  return "";
}
/* Les corps rangés par cases, refaits quand la carte change (`S.ver`), comme le
   monde du routeur. Ce qu'un geste déplace sans `touch()` est dans son `skip` :
   une case en retard ne le gêne donc pas. */
const FP_CASE=5;
let FP_INDEX=null, FP_INDEX_VER=-1;
function fpCorpsIndex(){
  if(FP_INDEX&&FP_INDEX_VER===S.ver)return FP_INDEX;
  const m=new Map(), C=FP_CASE;
  for(const f of S.fps){
    const P=fpCorps(f), b=polyBBox(P), o={f,P,b};
    for(let i=Math.floor(b.x1/C);i<=Math.floor(b.x2/C);i++)
      for(let j=Math.floor(b.y1/C);j<=Math.floor(b.y2/C);j++){
        const k=i+"|"+j;
        if(m.has(k))m.get(k).push(o);else m.set(k,[o]);
      }
  }
  FP_INDEX=m;FP_INDEX_VER=S.ver;
  return m;
}
/* Le corps posé sur la carte. Un micron de moins par côté : deux corps qui se
   touchent ne se chevauchent pas. */
function fpCorps(g){
  const T=fpXform(g), b=bodyOf(g), m=1e-3;
  return [T(b.x1+m,b.y1+m),T(b.x2-m,b.y1+m),T(b.x2-m,b.y2-m),T(b.x1+m,b.y2-m)];
}
/* Tous les couples de corps qui se chevauchent sur une même face : le DRC les
   signale, quel que soit le geste qui les a produits. */
function fpChevauchements(){
  const L=S.fps.map(f=>{const P=fpCorps(f);return {f,P,b:polyBBox(P)};}).sort((a,c)=>a.b.x1-c.b.x1);
  const out=[];
  for(let i=0;i<L.length;i++)
    for(let j=i+1;j<L.length&&L[j].b.x1<=L[i].b.x2;j++){
      const a=L[i], c=L[j];
      if(!!a.f.side!==!!c.f.side||c.b.y1>a.b.y2||c.b.y2<a.b.y1)continue;
      if(polysTouchent(a.P,c.P))out.push([a.f,c.f]);
    }
  return out;
}
/* Ce que laisse un placement automatique : l'accrochage à la grille vient après
   sa relaxation, et peut remettre deux boîtiers l'un sur l'autre. Chacun passe au
   vrai contrôle du geste (`fpGene`), le plus petit d'abord : c'est lui qui va au
   nœud libre le plus proche, le gros circuit reste. Ce qui est posé à la main ne
   bouge pas. */
function placementDegage(){
  const fixe=fp=>fp.locked||typeof placeManuelle==="function"&&placeManuelle(fp);
  const surface=f=>{const b=fpBBox(f);return (b.x2-b.x1)*(b.y2-b.y1);};
  touch();
  for(const f of S.fps.filter(o=>!fixe(o)).sort((a,c)=>surface(a)-surface(c))){
    if(!fpGene(f,new Set([f])))continue;
    const p=fpPlaceLibre([f],true);
    if(p&&(p.dx||p.dy)){f.x=r3(f.x+p.dx);f.y=r3(f.y+p.dy);touch();}
  }
}
/* Le reste à dire après un placement : ce que rien n'a pu séparer. */
function placementBilan(){
  const n=S.fps.filter(f=>fpGene(f,new Set([f]))).length;
  return n?" — "+n+" composant"+(n>1?"s":"")+" sans place libre, à reprendre à la main (DRC)":"";
}
/* Un geste d'un coup (R, F, Propriétés, coordonnées) : on l'essaie à blanc avant de
   le faire. `mutate` ne doit toucher qu'à la pose des boîtiers. Rend la gêne en
   clair, ou "" : rien n'a bougé dans tous les cas. */
function fpEssai(mutate){
  if(!S.avoid)return "";
  const avant=S.fps.map(f=>({f,x:f.x,y:f.y,rot:f.rot,side:f.side,r:f.refOffX,v:f.valOffX}));
  mutate();
  const bouges=avant.filter(a=>a.f.x!==a.x||a.f.y!==a.y||a.f.rot!==a.rot||a.f.side!==a.side).map(a=>a.f);
  const skip=new Set(bouges);
  /* leurs pistes et vias partent avec eux (transformFps) : laissés à l'ancienne place,
     un boîtier routé « butait » sur son propre cuivre et R/F étaient toujours refusés.
     La garde (fpGardeVerifier) juge ensuite la pose réelle, cuivre déplacé. */
  const nets=new Set();
  for(const f of bouges)for(const q of padsWorld(f))if(q.net)nets.add(q.net);
  for(const o of S.tracks.concat(S.vias))if(o.net&&nets.has(o.net))skip.add(o);
  const apres=bouges.map(f=>{const g=fpGene(f,skip);return {f,g,k:g?fpGeneTous(f,skip):null};});
  for(const a of avant){
    a.f.x=a.x;a.f.y=a.y;a.f.rot=a.rot;a.f.side=a.side;
    if(a.r!==undefined)a.f.refOffX=a.r;
    if(a.v!==undefined)a.f.valOffX=a.v;
  }
  for(const o of apres)
    if(o.g&&!fpTolere(o.k,fpGene(o.f,skip)?fpGeneTous(o.f,skip):null))return o.f.ref+" buterait sur "+o.g;
  return "";
}
/* ==========================================================================
   Le garde-fou des chevauchements
   --------------------------------------------------------------------------
   Chaque chemin qui pose un boîtier (glisser, R, F, Propriétés) fait son
   propre essai ; mais il y en a d'autres — aligner, tourner d'un angle,
   édition multiple, coller, importer, placements automatiques, mises à jour
   de bibliothèque — et il y en aura encore. Ce filet les prend tous : chaque
   action annulable (`pushSnap`) relève la pose des boîtiers, et à la fin de
   l'action (fin du geste pour un glissement) on juge ceux qui ont changé.
   - Un boîtier nouveau (collé, importé) qui gêne va à la place libre la plus
     proche (`fpPlaceLibre`).
   - Un boîtier existant qui gêne quelque chose qu'il ne gênait pas avant :
     l'action entière est annulée, avec la raison.
   Anti-collision coupée, rien n'est jugé : c'est le moyen de forcer.
   ========================================================================== */
let FP_GARDE=null, FP_GARDE_AUTO=true;
const fpPose=f=>({x:f.x,y:f.y,rot:f.rot,side:f.side});
function fpGardeArmer(){
  if(FP_GARDE&&FP_GARDE_AUTO)return;           // une action : la base est celle de son premier instantané
  const base=new Map();
  for(const f of S.fps)base.set(f.id,{j:JSON.stringify(f),pose:fpPose(f)});
  FP_GARDE={base,snap:null};
  if(FP_GARDE_AUTO)queueMicrotask(fpGardeVerifier);
}
/* Le banc d'essai est synchrone : il appelle `fpGardeVerifier` lui-même. */
function fpGardeAuto(on){FP_GARDE_AUTO=!!on;FP_GARDE=null;}
function fpGardeVerifier(){
  const g=FP_GARDE;
  if(!g)return "";
  // geste en cours : on jugera la pose finale
  if(FP_GARDE_AUTO&&(drag||S.route||S.dp)){setTimeout(fpGardeVerifier,40);return "";}
  FP_GARDE=null;
  const dit=typeof pousseAuDepot==="function"?pousseAuDepot.dit:"";
  if(dit)pousseAuDepot.dit="";                  // lue une fois, par la garde du geste qui l'a posée
  if(!S.avoid||g.snap==null||S.undo.indexOf(g.snap)<0)return "";   // annulé entre-temps
  const ch=S.fps.filter(f=>{const b=g.base.get(f.id);return !b||b.j!==JSON.stringify(f);});
  let refus="";
  const ecartes=[];                 // les nouveaux venus déplacés : ça se dit, sinon la copie « tombe ailleurs » sans raison
  for(const f of ch){
    const sk=new Set([f]);
    if(!fpGene(f,sk))continue;
    const b=g.base.get(f.id);
    if(!b){                                       // nouveau : à la place libre la plus proche
      const p=fpPlaceLibre([f]);
      // son cuivre suit (transformFps) : une copie collée garde ses pistes sur ses pastilles
      if(p){transformFps([f.id],()=>{f.x=r3(f.x+p.dx);f.y=r3(f.y+p.dy);});touch();if(p.dx||p.dy)ecartes.push(f.ref);continue;}
      refus=f.ref+" ne trouve aucune place libre";break;
    }
    const neuf=fpGeneTous(f,sk), now=fpPose(f);
    Object.assign(f,b.pose);touch();
    const avant=fpGene(f,sk)?fpGeneTous(f,sk):new Set();
    Object.assign(f,now);touch();
    // sans bouger (valeur, repère…), on ne lui reproche que ce qui est nouveau ;
    // s'il a bougé, plus aucun boîtier sous lui (`fpTolere`)
    const bouge=JSON.stringify(now)!==JSON.stringify(b.pose);
    if(bouge?fpTolere(neuf,avant):[...neuf].every(q=>avant.has(q)))continue;
    const k=[...neuf].find(q=>bouge?(q[0]==="F"||!avant.has(q)):!avant.has(q));
    const o=k[0]==="F"?fpById(+k.slice(1)):null;
    refus=f.ref+" chevaucherait "+(o?o.ref:"du cuivre d'un autre net");break;
  }
  if(!refus){
    if(ch.length)touch();
    if(ecartes.length){
      if(typeof draw==="function")draw();
      hint("Anti-collision : "+ecartes.join(", ")+" tombai"+(ecartes.length>1?"ent":"t")+" sur un autre boîtier et "+
           (ecartes.length>1?"ont été posés":"a été posé")+" à la place libre la plus proche. Écartez le pas, ou coupez l'anti-collision pour forcer.");
    }
    return "";
  }
  // on défait jusqu'à l'instantané de départ compris : l'action entière
  // dépilé à la main : undo() saute les instantanés égaux au présent et irait au-delà
  {let rendu=null;while(S.undo.length){rendu=S.undo.pop();if(rendu===g.snap)break;}
   if(rendu!=null){loadDoc(JSON.parse(rendu),true);S.dirty=true;}}
  if(typeof refreshPanels==="function")refreshPanels();
  if(typeof draw==="function")draw();
  // un voisin que la poussée a laissé en place : sa raison, sinon couverte par celle-ci (57-pousse.js)
  const pousse=dit?" ("+dit+")":"";
  hint("Action annulée : "+refus+pousse+". Faites-lui de la place, ou coupez l'anti-collision pour forcer.");
  return refus;
}
function fpRefus(gene){
  hint("Geste refusé : "+gene+". Faites-lui de la place, ou coupez l'anti-collision pour forcer.");
}
/* Où poser ce qui arrive (collage, bibliothèque) : le point visé s'il est libre,
   sinon le nœud libre le plus proche, sur la carte. Les boîtiers `fps` sont déjà à
   la place visée. Rend le décalage, ou null si toute la carte est prise : l'appelant
   refuse, plutôt que de poser une faute. Par anneaux, au pas de la grille autour du
   point, puis de quatre en quatre : sur une carte pleine, le pas fin ne finirait pas.
   `force` : cherche même anti-collision coupée (placement automatique).
   `accepte(dx,dy)` (facultatif) : un juge de plus, appelé sur les nœuds libres de
   l'anneau du plus proche au plus loin ; un nœud qu'il refuse (false) est sauté, null arrête la recherche. */
function fpPlaceLibre(fps,force,accepte){
  if((!S.avoid&&!force)||!fps.length)return {dx:0,dy:0};
  const skip=new Set(fps), s=Math.max(S.grid>0?S.grid:0.5,0.5), b=S.board;
  const essai=(dx,dy,carte)=>{
    for(const f of fps){f.x=r3(f.x+dx);f.y=r3(f.y+dy);}
    const ok=(!carte||fps.every(f=>padsWorld(f).every(q=>inBoard(q.x,q.y,0))))&&fps.every(f=>!fpGene(f,skip));
    for(const f of fps){f.x=r3(f.x-dx);f.y=r3(f.y-dy);}
    return ok;
  };
  if(essai(0,0,false))return {dx:0,dy:0};
  const f0=fps[0];
  const portee=Math.hypot(b.w,b.h)+dist(f0.x,f0.y,b.x+b.w/2,b.y+b.h/2);
  for(let r=1,st=1;r*s<=portee;r+=st){
    if(r===61){st=4;r=64;}
    const libres=[];let bd=Infinity;
    for(let i=-r;i<=r;i+=st)for(let j=-r;j<=r;j+=st){
      if(Math.max(Math.abs(i),Math.abs(j))!==r)continue;     // l'anneau seulement
      const d=Math.hypot(i,j);
      if((accepte||d<bd)&&essai(r3(i*s),r3(j*s),true)){libres.push({d,dx:r3(i*s),dy:r3(j*s)});if(!accepte)bd=d;}
    }
    libres.sort((a,c)=>a.d-c.d);                              // stable : à distance égale, l'ordre du balayage
    for(const c of libres){
      const ok=!accepte||accepte(c.dx,c.dy);
      if(ok===null)return null;                               // le juge renonce : plus la peine de chercher
      if(ok)return {dx:c.dx,dy:c.dy};
    }
  }
  return null;
}
/* Ce qui bouge ne se juge pas contre soi-même, et un boîtier déjà en faute avant
   le geste reste libre : une carte en faute doit rester réparable à la main. */
function fpClearSkip(){
  const fps=[...S.sel.fps].map(fpById).filter(Boolean);
  return {fps,skip:new Set([...fps,...movedTracks(),...S.sel.vias])};
}
function armFpClear(){
  drag.fpClear=null;
  if(!S.avoid||!S.sel.fps.size)return;
  const {fps,skip}=fpClearSkip(), was=new Map();
  for(const f of fps)if(fpGene(f,skip))was.set(f,fpGeneTous(f,skip));
  drag.fpClear={was,warned:false};
}
/* Ce qu'on tolère d'un boîtier déjà en faute : jamais un autre boîtier — il
   ne se pose sur aucun, il sort d'un chevauchement en sautant jusqu'au libre
   (`dragMoveVers`) —, mais le cuivre d'un autre net qui le gênait déjà : on
   le répare en déplaçant ce cuivre, ou en tournant le boîtier sur place. */
function fpTolere(apres,avant){
  return !!avant&&[...apres].every(k=>k[0]!=="F"&&avant.has(k));
}
function fpDejaGene(c,f){return fpTolere(fpGeneTous(f,fpClearSkip().skip),c.was.get(f));}
/* Tous les obstacles d'un boîtier : on les écarte un à un du monde jusqu'à
   ce que plus rien ne gêne. */
function fpGeneTous(f,skip){
  const out=new Set(), sk=new Set(skip);
  for(let n=0;n<32&&fpGene(f,sk);n++){
    if(out.has(FP_GENE_QUI))break;
    out.add(FP_GENE_QUI);
    const id=FP_GENE_QUI[0]==="F"?+FP_GENE_QUI.slice(1):null;
    if(id==null)break;                    // piste ou via : on n'en écarte qu'un par net, on s'arrête là
    const g=fpById(id);if(!g)break;
    sk.add(g);
  }
  return out;
}
function fpStop(){
  const c=drag&&drag.fpClear;
  if(!c||!S.avoid)return false;
  const {fps,skip}=fpClearSkip();
  for(const f of fps){
    const gene=fpGene(f,skip,drag.follow&&drag.follow.shove);
    if(!gene||fpDejaGene(c,f))continue;
    if(typeof pousseLaissePasser==="function"&&pousseLaissePasser(f,skip))continue;   // 57-pousse.js
    if(!c.warned){
      c.warned=true;
      hint(f.ref+" bute sur "+gene+". Tirez-le ailleurs, ou coupez l'anti-collision pour forcer.");
    }
    return true;
  }
  return false;
}
/* État de départ de l'anti-collision : ce que le geste emmène, et ce qui était
   déjà en faute avant qu'il ne commence. */
function armClear(tracks,vias,fps){
  const skip=new Set([...tracks,...vias,...fps]);
  drag.clear={list:tracks,vias:vias,skip,
              was:moveClearBad(tracks,null,skip),
              wasV:moveViaBad(vias,null,skip),warned:false};
  drag.cross={list:tracks,was:crossPairs(tracks),warned:false};
  drag.acute={list:tracks,was:acutePairs(tracks),warned:false};
}
/* Les articulations libres où deux segments du même net forment un angle
   aigu : le V refermé qu'un glissement laisse quand une portion ne trouve plus
   d'appui tenable et que son coude repart en arrière. Le repli complet (même
   direction) n'en est pas un : c'est un crochet, que `pruneHooks` défait au
   dépôt — mais le segment fusionné repart alors de l'autre bout, et c'est
   l'angle qu'il y fera qu'on juge.
   Rend, par paire de segments, le point et l'angle — le DRC les affiche.
   Le seuil laisse passer l'équerre un peu de biais qu'un bout tiré au centre
   d'une pastille hors grille dessine le temps du geste, avant que le
   relâchement ne la redresse. */
// ponytail: seuil fixe à 80°, en faire une règle réglable si un fabricant l'exige plus ouvert
const ACUTE_MAX=80;
const ACUTE_COS=Math.cos(ACUTE_MAX*Math.PI/180);
function acutePairs(list){
  const idx=new Map(S.tracks.map((t,i)=>[t,i])), set=new Map();
  // a, b : directions vers l'articulation (x, y), vues de l'autre bout de t et de o
  const juge=(t,o,x,y,a,b)=>{
    const la=Math.hypot(a.x,a.y), lb=Math.hypot(b.x,b.y);
    if(la<1e-6||lb<1e-6)return;                        // segment replié : disparaît au dépôt
    const cos=(a.x*b.x+a.y*b.y)/(la*lb);
    if(cos<=ACUTE_COS)return;                          // 80° et plus : rien à dire
    const i=idx.get(t), j=idx.get(o);
    set.set(Math.min(i,j)+"|"+Math.max(i,j),
            {x,y,l:t.l,net:t.net,deg:Math.acos(Math.min(1,cos))*180/Math.PI});
  };
  for(const t of list){
    if(isArc(t))continue;
    for(const e of [1,2]){
      const x=e===1?t.x1:t.x2, y=e===1?t.y1:t.y2;
      const ends=jointAt(x,y,t.l).ends;
      if(ends.length!==2)continue;
      const o=ends[0].t===t?ends[1]:ends[0];
      if(o.t===t||o.t.net!==t.net||isArc(o.t))continue;
      const a=endDir(t,e), b=endDir(o.t,o.e);
      if(Math.abs(crossN(a,b))>=1e-6){juge(t,o.t,x,y,a,b);continue;}
      // crochet : A gardera son autre bout P et rejoindra F, le bout lointain de
      // B. Le plus court des deux se retourne : l'angle change à ses deux bouts
      const h=hookAt(t,e);
      if(!h)continue;
      const P=endFar(h.A.t,h.A.e), F=endFar(h.B.t,h.B.e);
      for(const [Q,R,sans] of [[F,P,h.B.t],[P,F,h.A.t]]){
        const n=jointAt(Q.x,Q.y,t.l).ends.filter(q=>q.t!==sans);
        if(n.length!==1||n[0].t===h.A.t||n[0].t===h.B.t||n[0].t.net!==t.net||isArc(n[0].t))continue;
        juge(h.A.t,n[0].t,Q.x,Q.y,{x:Q.x-R.x,y:Q.y-R.y},endDir(n[0].t,n[0].e));
      }
    }
  }
  return set;
}
/* Un angle aigu que le geste vient de créer : on bute, comme pour le papillon.
   Un angle aigu déjà présent au départ ne bloque rien. */
function acuteStop(){
  const c=drag&&drag.acute;
  if(!c)return false;
  let neuf=false;
  for(const k of acutePairs(c.list).keys())if(!c.was.has(k)){neuf=true;break;}
  if(!neuf)return false;
  if(!c.warned){
    c.warned=true;
    hint("La piste repartirait en arrière en angle aigu : le geste bute. "+
         "Tirez moins loin, ou reprenez le coude voisin.");
  }
  return true;
}
/* En 45° ou 90°, un sommet tiré ne pose que des jambes d'aplomb : l'aimant
   angulaire l'y amène, et là où il n'y a pas de place (embranchement, deux bouts
   fixes sans intersection), le geste bute. Une arrivée accrochée à une pastille
   hors grille passe si le relâchement la redressera (`straightenTend`). En
   angle libre, rien n'est imposé : c'est un choix. */
function legOk(t){return isArc(t)||angleOk(t.x2-t.x1,t.y2-t.y1);}
function offAngleStop(g,landed){
  if(cornerMode()==="free")return false;
  const tol=S.grid>0?S.grid/2-1e-9:0;
  for(const o of g.ends){
    if(legOk(o.t)||(g.off0&&g.off0.has(o.t)))continue;
    if(landed){
      const f=endFar(o.t,o.e), dx=Math.abs(f.x-landed.x), dy=Math.abs(f.y-landed.y);
      if((dx<tol&&dy>=dx)||(dy<tol&&dx>=dy))continue;   // redressé au relâchement
    }
    if(!drag.offWarned){
      drag.offWarned=true;
      hint("Angle imposé "+CORNER_MODES[cornerMode()]+" : le sommet ne se pose que là où ses segments "+
           "restent d'aplomb. Ajoutez un coude (touche D), ou passez en angle libre.");
    }
    return true;
  }
  return false;
}
/* Les paires de segments qui se croisent vraiment : bout à bout ne compte pas,
   un embranchement en T non plus — seul un croisement franc, chacun au travers
   de l'autre, fait un papillon. */
function crossPairs(list){
  const set=new Set();
  for(let i=0;i<list.length;i++)
    for(let j=i+1;j<list.length;j++){
      const a=list[i], b=list[j];
      if(a.l!==b.l||isArc(a)||isArc(b))continue;     // la corde d'un arc n'est pas son cuivre
      const d1=a.x2-a.x1, d2=a.y2-a.y1, d3=b.x2-b.x1, d4=b.y2-b.y1;
      const den=d1*d4-d2*d3;
      if(Math.abs(den)<1e-12)continue;
      const ex=b.x1-a.x1, ey=b.y1-a.y1;
      const t=(ex*d4-ey*d3)/den, u=(ex*d2-ey*d1)/den;
      if(t>1e-9&&t<1-1e-9&&u>1e-9&&u<1-1e-9)set.add(i+"|"+j);
    }
  return set;
}
/* Le cuivre déplacé se recroise-t-il ? Les deux bouts d'une portion tirée
   glissent chacun le long de son mur ; passé le point où ces deux murs se
   rencontrent, ils repartent l'un par-dessus l'autre et la piste se recroise —
   le papillon. Aucun arrangement de coudes ne rattrape cela : la seule réponse
   juste est de buter, comme sur un obstacle d'isolation. Le geste reprend dès
   qu'on repart de l'autre côté.
   Un croisement déjà présent au départ ne bloque rien : une carte en faute doit
   rester réparable à la main. */
function crossStop(){
  const c=drag&&drag.cross;
  if(!c)return false;
  const now=crossPairs(c.list);
  let neuf=false;
  for(const k of now)if(!c.was.has(k)){neuf=true;break;}
  if(!neuf)return false;
  if(!c.warned){
    c.warned=true;
    hint("La piste se recroiserait sur elle-même : le geste bute. "+
         "Tirez de l'autre côté, ou reprenez le coude voisin.");
  }
  return true;
}
/* Le cuivre déplacé traverse-t-il ce qu'il ne devrait pas ? Si oui, on le dit
   une fois et on rend la main à l'appelant, qui remet le geste où il était. */
function clearStop(){
  const c=drag&&drag.clear;
  if(!c)return false;
  // le cuivre gênant s'écarte : ce qu'on emmène ne bute plus dessus
  if(drag.follow&&drag.follow.shove)return false;
  const bad=moveClearBad(c.list,c.was,c.skip);
  const badV=moveViaBad(c.vias||[],c.wasV,c.skip);
  if(!bad.size&&!badV.size)return false;
  if(!c.warned){
    c.warned=true;
    if(bad.size){
      const t=[...bad][0];
      hint("Isolation de "+fmt(classOf(t.net).clr,2)+" mm : la piste bute sur l'obstacle. "+
           "Contournez-le, ou coupez l'anti-collision pour forcer.");
    }else{
      hint("Le via bute : il passerait "+[...badV.values()][0]+". Posez-le ailleurs, "+
           "ou coupez l'anti-collision pour forcer.");
    }
  }
  return true;
}
/* ==========================================================================
   Adoucir un angle droit : le coude passe en 45°
   --------------------------------------------------------------------------
   On recule d'autant sur les deux portions droites qui se rejoignent, puis on
   pose la corde entre les deux points obtenus : deux longueurs égales sur deux
   directions perpendiculaires donnent exactement 45°. La longueur retenue est
   celle de la plus courte des deux portions — c'est le tracé qu'aurait posé le
   routeur s'il était passé par là.
   ========================================================================== */
/* Portion droite vue depuis un coude : ses segments du plus proche au plus
   loin, chacun avec l'extrémité tournée vers le coude, et sa longueur totale. */
function runFrom(t,e){
  const segs=[], seen=new Set();
  let cur=t, en=e, len=0;
  while(cur&&!seen.has(cur)){
    seen.add(cur);
    segs.push({t:cur,e:en});
    len+=dist(cur.x1,cur.y1,cur.x2,cur.y2);
    const F=endFar(cur,en);
    if(viaAt(cur.l,F.x,F.y)||padAt(cur.l,F.x,F.y))break;
    const j=jointAt(F.x,F.y,cur.l);
    if(j.ends.length!==2||j.vias.length)break;
    const nx=j.ends.find(o=>o.t!==cur);
    if(!nx||nx.t.w!==cur.w||nx.t.net!==cur.net)break;
    if(Math.abs(crossN(endDir(cur,en),endDir(nx.t,nx.e)))>1e-6)break;
    cur=nx.t;en=nx.e;
  }
  return {segs,len:r3(len)};
}
/* Raccourcit la portion de L millimètres depuis le coude : les segments
   entièrement consommés disparaissent, le premier qui dépasse est coupé.
   Renvoie le point atteint — c'est là que commencera la diagonale. */
function trimRun(run,L){
  let rest=L, pt=null;
  for(const o of run.segs){
    const len=dist(o.t.x1,o.t.y1,o.t.x2,o.t.y2);
    if(rest>=len-1e-3){      // run.len est arrondi au micron : à 1e-9, une diagonale laissait un segment nul
      rest=rest-len;
      pt=endFar(o.t,o.e);
      S.tracks=S.tracks.filter(x=>x!==o.t);
      S.sel.tracks.delete(o.t);
      continue;
    }
    const d=endDir(o.t,o.e), n=Math.hypot(d.x,d.y);
    const near=o.e===1?{x:o.t.x1,y:o.t.y1}:{x:o.t.x2,y:o.t.y2};
    pt={x:r3(near.x-d.x/n*rest),y:r3(near.y-d.y/n*rest)};
    if(o.e===1){o.t.x1=pt.x;o.t.y1=pt.y;}else{o.t.x2=pt.x;o.t.y2=pt.y;}
    break;
  }
  return pt;
}
/* `dry` : on se contente de dire si le coude s'y prête, sans rien changer —
   c'est ce qui évite de poser un pas d'annulation pour rien. */
/* Longueur du chanfrein posé d'office au dépôt, en largeurs de piste. Le seuil
   se prend sur la largeur comme tous les autres de ce fichier : il est ainsi
   juste pour une piste de 0,2 mm comme pour une de 1 mm, sans réglage.
   Pourquoi le borner : sans borne, le chanfrein vaut la jambe la plus courte du
   coude — sur un coude de 45 mm par 16, il remplace les DEUX jambes par une
   seule diagonale de 16 mm, et le coude se retrouve 16 mm avant l'endroit
   cliqué. Géométriquement c'est le tracé qu'aurait posé le routeur d'un seul
   clic ; à l'usage, c'est un clic qui disparaît. La touche D, elle, garde le
   chanfrein maximal : là, c'est un geste voulu. */
const MITRE_AUTO=4;
/* `cap` borne le chanfrein à `cap` largeurs de piste ; 0 ou absent = maximal.
   `arc` (règle « arrondi ») : même recul des deux côtés, mais les deux points
   se rejoignent par un arc tangent aux deux portions au lieu d'une corde. Le
   recul L et le rayon r se tiennent, L = r·tan(θ/2), θ l'angle dont la piste
   tourne : 90° pour un angle droit, 45° pour un coude du routeur — l'arc les
   prend tous deux, `cap` borne alors le rayon. Les deux bouts de l'arc sont
   ceux des portions reculées : la connexité n'y voit qu'une piste de plus. */
function mitreAt(l,x,y,dry,cap,arc){
  if(padAt(l,x,y)||viaAt(l,x,y))return false;
  const j=jointAt(x,y,l);
  if(j.ends.length!==2)return false;
  const A=j.ends[0], B=j.ends[1];
  if(A.t===B.t||A.t.w!==B.t.w||A.t.net!==B.t.net)return false;
  /* Couper un angle suppose deux droites. Là où l'une des jambes est un arc,
     le raccord est déjà courbe : il n'y a pas d'angle à casser. */
  if(isArc(A.t)||isArc(B.t))return false;
  const dA=endDir(A.t,A.e), dB=endDir(B.t,B.e), nA=Math.hypot(dA.x,dA.y), nB=Math.hypot(dB.x,dB.y);
  // angle droit seulement : ailleurs, couper en deux ne donnerait pas 45°
  if(!arc&&Math.abs(Math.abs(crossN(dA,dB))-1)>1e-3)return false;
  /* l'angle dont la piste tourne, signé comme `t.ca` : positif, elle tourne
     dans le sens des aiguilles d'une montre à l'écran (Y vers le bas) */
  const th=Math.acos(clamp(-(dA.x*dB.x+dA.y*dB.y)/(nA*nB||1),-1,1));
  if(arc&&(th<1e-3||th>Math.PI-0.1))return false;          // tout droit, ou demi-tour
  const tg=arc?Math.tan(th/2):1, ca=arc?r4(Math.sign(dB.x*dA.y-dB.y*dA.x)*th):0;
  const ra=runFrom(A.t,A.e), rb=runFrom(B.t,B.e);
  if(ra.segs.concat(rb.segs).some(o=>o.t.locked))return false;   // un segment verrouillé ne se raccourcit ni ne disparaît
  /* On recule d'autant des deux côtés — c'est ce qui fait le 45°. La portion la
     plus longue garde donc l'écart des deux longueurs : sous la largeur de
     piste, ce reste est une écharde, celle-là même que le tracé s'interdit
     maintenant de poser. On recule alors des deux côtés d'une largeur de plus,
     ce qui rend du cuivre aux deux restes au lieu d'en laisser un famélique.
     Un chanfrein plus court que la piste ne veut rien dire : on n'y touche pas. */
  const MIN=minJog(A.t.w);
  // le pas de recul : une largeur de chanfrein, ou une largeur de rayon pour l'arc
  const pas=r3(MIN*tg);
  if(!(pas>0))return false;  // coude presque droit : un pas nul ne raccourcirait jamais
  let L=Math.min(ra.len,rb.len);
  if(cap>0)L=Math.min(L,r3(cap*A.t.w*tg));
  /* Ce qui reste d'une jambe après le chanfrein : nul quand le chanfrein l'a
     mangée entière, sinon la différence. Un reste plus court que la piste est
     une écharde — celle-là même que le tracé s'interdit de poser. On recule
     alors d'un pas de plus, ce qui rend du cuivre aux DEUX restes. */
  const maigre=v=>v>1e-9&&v<MIN;
  /* La diagonale (ou l'arc, en cordes) coupe l'intérieur du coude : ce qui
     s'y trouve (une pastille prise dans le coude) peut tomber sous
     l'isolation. On recule d'un pas jusqu'à ce qu'elle passe. */
  const jambes=new Set(ra.segs.concat(rb.segs).map(o=>o.t));   // sans net, elles se gêneraient elles-mêmes
  const corde=L=>({x1:r3(x-dA.x/nA*L),y1:r3(y-dA.y/nA*L),x2:r3(x-dB.x/nB*L),y2:r3(y-dB.y/nB*L),ca});
  const gene=L=>{
    const c=corde(L);
    return pnsWorld().firstObstacle({l:A.t.l,net:A.t.net,w:A.t.w,
      pts:[{x:c.x1,y:c.y1}].concat(trkSegs(c).map(s=>({x:s.x2,y:s.y2})))},jambes);
  };
  while(L>=pas&&(maigre(r3(ra.len-L))||maigre(r3(rb.len-L))||gene(L)))L=r3(L-pas);
  if(L<pas)return false;     // un chanfrein, un rayon plus court que la piste : rien à adoucir
  if(dry)return true;
  const lay=A.t.l, net=A.t.net, w=A.t.w;
  const pa=trimRun(ra,L), pb=trimRun(rb,L);
  if(!pa||!pb)return false;
  const nt={l:lay,net,w,x1:pa.x,y1:pa.y,x2:pb.x,y2:pb.y};
  if(ca)nt.ca=ca;
  S.tracks.push(nt);S.sel.tracks.add(nt);
  return true;
}
/* Extrémités d'une portion droite : les points qu'un seul de ses segments
   touche. Ses coudes sont là — et nulle part ailleurs. */
function runEnds(run){
  const cnt=new Map(), pos=new Map();
  for(const t of run)
    for(const en of [1,2]){
      const x=en===1?t.x1:t.x2, y=en===1?t.y1:t.y2, k=anchorKey(t.l,x,y);
      cnt.set(k,(cnt.get(k)||0)+1);
      pos.set(k,{l:t.l,x,y});
    }
  return [...cnt.keys()].filter(k=>cnt.get(k)===1).map(k=>pos.get(k));
}
/* Adoucit les angles droits aux bouts des portions sélectionnées. Sélectionner
   n'importe quel morceau d'une portion droite suffit : c'est la portion qui
   porte le coude, pas le segment. */
function mitreSel(){
  verrousRetirer();
  if(!S.sel.tracks.size){
    hint("Sélectionnez d'abord la piste dont il faut adoucir l'angle.");
    return 0;
  }
  const seen=new Set(), pts=[];
  for(const t of S.sel.tracks)
    for(const p of runEnds(collinearRun(t))){
      const k=anchorKey(p.l,p.x,p.y);
      if(seen.has(k))continue;
      seen.add(k);pts.push(p);
    }
  const todo=pts.filter(p=>mitreAt(p.l,p.x,p.y,true));
  if(!todo.length){
    hint("Aucun angle droit à adoucir ici : il en faut un vrai, entre deux "+
         "portions de même largeur et d'au moins une largeur de piste, sans "+
         "via ni pastille au coude.");
    return 0;
  }
  push();
  let n=0;
  for(const p of todo)if(mitreAt(p.l,p.x,p.y,false))n++;
  touch();refreshPanels();draw();
  hint(n>1?n+" angles droits passés en 45°.":"Angle droit passé en 45°.");
  return n;
}
/* ==========================================================================
   Miter, l'outil de Fusion et d'Eagle
   --------------------------------------------------------------------------
   Un clic sur un coin l'arrondit au rayon choisi ; un rayon négatif le coupe
   d'une droite entre les mêmes points de tangence. Sur le contour et les
   découpes, l'arc devient des cordes égales, comme le disque
   (`boardDisquePts`) : les sorties les reconnaissent (`ctrSegments`) et les
   écrivent en arcs. Sur une piste, c'est l'arc tangent du mode « arrondi »
   (`mitreAt`).
   ========================================================================== */
let miterR=1;   // shortcut: rayon de la session, pas rangé avec le document ; le ranger si on le regrette d'une ouverture à l'autre
/* Les sommets qui remplacent P[i], et le plus grand rayon que le coin admet :
   les points de tangence reculent de L = r/tan(φ/2), φ l'angle du coin, et
   ne peuvent pas dépasser les sommets voisins. `pts` est nul s'il n'y a pas
   de coin (sommet sur une droite, pointe) ou si le rayon est trop grand. */
function miterCoin(P,i,r){
  const n=P.length, V=P[i], A=P[(i-1+n)%n], B=P[(i+1)%n];
  const la=dist(V.x,V.y,A.x,A.y), lb=dist(V.x,V.y,B.x,B.y);
  if(!(la>1e-9&&lb>1e-9&&r))return {pts:null,rMax:0};
  const ua={x:(A.x-V.x)/la,y:(A.y-V.y)/la}, ub={x:(B.x-V.x)/lb,y:(B.y-V.y)/lb};
  const phi=Math.acos(clamp(ua.x*ub.x+ua.y*ub.y,-1,1));
  if(phi<1e-3||phi>Math.PI-1e-3)return {pts:null,rMax:0};
  const tg=Math.tan(phi/2), rMax=r3(Math.min(la,lb)*tg), R=Math.abs(r), L=R/tg;
  if(L>Math.min(la,lb)+1e-6)return {pts:null,rMax};
  const T1={x:V.x+ua.x*L,y:V.y+ua.y*L}, T2={x:V.x+ub.x*L,y:V.y+ub.y*L};
  let pts;
  if(r<0)pts=[T1,T2];
  else{
    const bx=ua.x+ub.x, by=ua.y+ub.y, nb=Math.hypot(bx,by), k=R/Math.sin(phi/2);
    const C={x:V.x+bx/nb*k,y:V.y+by/nb*k};
    const a1=Math.atan2(T1.y-C.y,T1.x-C.x);
    let d=Math.atan2(T2.y-C.y,T2.x-C.x)-a1;
    if(d>Math.PI)d-=2*Math.PI;else if(d<-Math.PI)d+=2*Math.PI;
    // la flèche sous 5 µm comme le disque, 30° au plus par corde pour `ctrSegments`, et assez de cordes pour qu'il y voie un arc
    const nTour=Math.PI/Math.acos(Math.max(-1,1-0.005/R));
    const m=Math.max(4,Math.ceil(Math.abs(d)/(2*Math.PI)*nTour),Math.ceil(Math.abs(d)/(Math.PI/6)));
    pts=[];
    for(let j=0;j<=m;j++){const a=a1+d*j/m;pts.push({x:C.x+R*Math.cos(a),y:C.y+R*Math.sin(a)});}
  }
  pts=pts.map(p=>({x:r3(p.x),y:r3(p.y)}));
  // un point de tangence posé sur un voisin (le côté entier consommé) ne se double pas
  const pareil=(p,q)=>dist(p.x,p.y,q.x,q.y)<0.0015;
  if(pareil(pts[0],A))pts.shift();
  if(pts.length&&pareil(pts[pts.length-1],B))pts.pop();
  return {pts,rMax};
}
function miterClick(x,y,r=miterR){
  const tol=px(8);
  if(!r){hint("Rayon nul : rien à arrondir.");return false;}
  /* un coude de piste de la couche active passe devant le contour */
  let tr=null, bd=tol;
  for(const t of S.tracks){
    if(t.l!==S.active||t.locked)continue;     // un coude verrouillé reste tel quel
    for(const [ex,ey] of [[t.x1,t.y1],[t.x2,t.y2]]){
      const d=dist(x,y,ex,ey);
      if(d<bd){bd=d;tr={t,x:ex,y:ey};}
    }
  }
  if(tr){
    const cap=Math.abs(r)/tr.t.w;
    if(mitreAt(tr.t.l,tr.x,tr.y,true,cap,r>0)){
      push();mitreAt(tr.t.l,tr.x,tr.y,false,cap,r>0);
      touch();refreshPanels();draw();
      hint(r>0?"Coude de piste arrondi.":"Coude de piste chanfreiné.");
      return true;
    }
  }
  let co=null;bd=tol;
  /* le contour, ses découpes, et les polygones de la couche active : zones de
     cuivre (un plan qui suit la carte s'arrondit avec elle), découpes de zone,
     zones interdites */
  const polys=[{P:boardPoly(),bord:true}].concat(boardCutouts().map(P=>({P})),
    S.zones.filter(z=>z.l===S.active&&!z.auto&&!z.locked&&z.pts.length>=3).map(z=>({P:z.pts})),
    S.cuts.filter(c=>c.l===S.active&&c.pts.length>=3).map(c=>({P:c.pts})),
    (typeof interditsListe==="function"?interditsListe():[]).map(z=>({P:z.pts})));
  for(const o of polys)
    for(let i=0;i<o.P.length;i++){
      const d=dist(x,y,o.P[i].x,o.P[i].y);
      if(d<bd){bd=d;co={o,i};}
    }
  if(!co){
    hint(tr?"Ce coude de piste ne s'arrondit pas : il faut deux portions droites de même largeur et de même net, sans via ni pastille au coude."
           :"Cliquez sur un coin du contour, d'une découpe, d'une zone (cuivre, découpe de zone, interdite) ou d'un coude de piste de la couche active.");
    return false;
  }
  const res=miterCoin(co.o.P,co.i,r);
  if(!res.pts){
    hint(res.rMax>0?"Rayon trop grand pour ce coin : "+fmt(res.rMax,2)+" mm au plus."
                   :"Ce sommet n'est pas un coin : ses deux côtés sont alignés.");
    return false;
  }
  push();
  if(co.o.bord&&!S.board.pts)S.board.pts=co.o.P;   // le rectangle devient un contour libre
  co.o.P.splice(co.i,1,...res.pts);
  boardChanged();refreshPanels();draw();
  hint((r>0?"Coin arrondi":"Coin chanfreiné")+", rayon "+fmt(Math.abs(r),2)+" mm.");
  return true;
}
/* ==========================================================================
   Le crochet
   --------------------------------------------------------------------------
   Quand un coude est mangé, ses deux voisins se retrouvent bout à bout. S'ils
   repartent du même point dans le MÊME sens, la piste se replie sur elle-même :
   elle va jusqu'au bout de l'un, revient sur ses pas et repart au bout de
   l'autre — un V refermé, du cuivre posé deux fois, et une pointe en l'air qui
   ne mène nulle part. C'est la forme qu'on ne dessine jamais à la main.
   Au dépôt, le crochet se défait : les deux segments n'en font plus qu'un, d'un
   bout à l'autre. La liaison est conservée — le cuivre en trop, lui, s'en va.
   Un point tenu par une pastille, un via ou un embranchement ne se défait pas :
   il y a là une raison pour que la piste rebrousse chemin.
   ========================================================================== */
function hookAt(t,e){
  const x=e===1?t.x1:t.x2, y=e===1?t.y1:t.y2;
  if(padAt(t.l,x,y)||viaAt(t.l,x,y))return null;
  const j=jointAt(x,y,t.l);
  if(j.ends.length!==2||j.vias.length)return null;
  const [A,B]=j.ends;
  if(A.t===B.t||A.t.net!==B.t.net||A.t.w!==B.t.w)return null;
  if(isArc(A.t)||isArc(B.t))return null;   // deux arcs bout à bout ne font pas un crochet
  // direction depuis l'articulation : même sens = crochet
  const a=endDir(A.t,A.e), b=endDir(B.t,B.e);
  if(Math.abs(crossN(a,b))>1e-6||a.x*b.x+a.y*b.y<=0)return null;
  return {A,B};
}
function pruneHooks(list){
  let n=0;
  for(let pass=0;pass<16;pass++){
    let h=null;
    for(const t of list){
      if(S.tracks.indexOf(t)<0)continue;
      h=hookAt(t,1)||hookAt(t,2);
      if(h)break;
    }
    if(!h)break;
    const {A,B}=h, F=endFar(B.t,B.e);
    if(A.e===1){A.t.x1=F.x;A.t.y1=F.y;}else{A.t.x2=F.x;A.t.y2=F.y;}
    S.tracks=S.tracks.filter(x=>x!==B.t);
    S.sel.tracks.delete(B.t);
    n++;
  }
  if(n)touch();
  return n>0;
}
/* Un segment ramené sur lui-même n'a plus de cuivre à décrire : on l'efface au
   dépôt plutôt que de laisser un point invisible dans la netlist. */
function pruneDeadTracks(){
  const dead=S.tracks.filter(t=>dist(t.x1,t.y1,t.x2,t.y2)<1e-6);
  if(!dead.length)return false;
  S.tracks=S.tracks.filter(t=>dead.indexOf(t)<0);
  dead.forEach(t=>S.sel.tracks.delete(t));
  touch();
  return true;
}
/* Le ménage du dépôt, dans l'ordre. Les segments repliés partent d'abord :
   tant qu'un point mort traîne sur une articulation, elle compte quatre
   extrémités et le crochet passe inaperçu. Défaire un crochet peut à son tour
   annuler un segment — d'où le second passage. */
/* ==========================================================================
   L'aimant angulaire d'un bout tiré
   --------------------------------------------------------------------------
   Le routeur ne pose que du 45° ; le déplacement d'un sommet, lui, était libre.
   On tirait un coude de quelques dixièmes et les deux jambes partaient de
   biais — 32°, ni droit ni 45° : l'**angle bâtard** que les fabricants
   refusent parfois au contrôle d'entrée.
   En 45° ou 90°, l'appelant donne une portée infinie : le sommet ne se pose
   que là où ses jambes retombent d'aplomb, et `offAngleStop` fait buter le
   geste là où il n'y a aucune place. Une arrivée accrochée à une pastille
   passe devant l'aimant — le relâchement la redresse.
   Deux cas, selon ce que le sommet tiré a en face de lui :
     un seul point d'appui — un bout libre, une extrémité détachée — et le
       curseur se projette sur le rail le plus proche des huit ;
     deux points d'appui — un vrai coude — et les places d'aplomb sont les
       intersections des deux éventails de rails. Elles sont peu nombreuses :
       deux bouts fixes ne laissent pas le choix, c'est la géométrie qui le dit
       et non l'aimant. Pour aller ailleurs en gardant l'angle, il faut poser un
       segment de plus — ce que fait le chanfrein, touche D.
   Rien ne s'aimante si la grille pose déjà le sommet d'aplomb, ni en angle
   libre : c'est alors un choix. */
function tendMagnet(g,mx,my,nx,ny,tol){
  if(cornerMode()==="free")return null;
  const F=[];
  for(const o of g.ends){
    const f=endFar(o.t,o.e);
    if(!F.some(q=>Math.abs(q.x-f.x)<EPS_J&&Math.abs(q.y-f.y)<EPS_J))F.push(f);
  }
  if(!F.length||F.length>2)return null;
  if(F.every(f=>angleOk(nx-f.x,ny-f.y)))return null;   // déjà d'aplomb
  let best=null;
  const keep=(x,y)=>{
    for(const f of F)if(dist(x,y,f.x,f.y)<1e-9)return;  // jambe écrasée
    const d=dist(x,y,mx,my);
    if(d<=tol&&(!best||d<best.d))best={x:r3(x),y:r3(y),d};
  };
  if(F.length===1){
    for(const u of DIR8){
      const t=(mx-F[0].x)*u.x+(my-F[0].y)*u.y;          // projection sur le rail
      if(t>1e-9)keep(F[0].x+u.x*t,F[0].y+u.y*t);
    }
  }else{
    const ex=F[1].x-F[0].x, ey=F[1].y-F[0].y;
    for(const ua of DIR8)
      for(const ub of DIR8){
        const den=ua.x*ub.y-ua.y*ub.x;
        if(Math.abs(den)<1e-12)continue;                // rails parallèles
        const ta=(ex*ub.y-ey*ub.x)/den;
        if(ta<=1e-9)continue;                           // la jambe repartirait en arrière
        const x=F[0].x+ua.x*ta, y=F[0].y+ua.y*ta;
        if((x-F[1].x)*ub.x+(y-F[1].y)*ub.y<=1e-9)continue;
        keep(x,y);
      }
  }
  return best;
}
/* ==========================================================================
   Le ménage du relâchement
   --------------------------------------------------------------------------
   Tirer une piste raccourcit ses jambes. Passé un certain point, le chanfrein
   qu'elles portaient se replie sur l'articulation — c'est voulu, `wallChain`
   tend la piste comme un fil plutôt que de la laisser revenir sur elle-même —
   et le coude redevient FRANC. On voulait raccourcir, on récolte un angle
   droit, qu'il faudrait ensuite reprendre à la main.
   Le dépôt d'un tracé rattrape déjà cela (`chamferPosed`). Le glissement le
   rattrape ici, à la même borne et sur les seules articulations que le geste a
   touchées. Le `push()` du premier mouvement couvre l'ensemble : le chanfrein
   se défait avec le glissement, d'un seul Ctrl+Z.
   Au relâchement, et non pendant : le glissement s'applique en absolu depuis
   les positions relevées au départ (`drag.trk`, `drag.joints`). Créer ou
   supprimer du cuivre en cours de geste détacherait ces références, et la
   piste cesserait de suivre la souris.
   ========================================================================== */
function pruneAfterDrag(list){
  pruneDeadTracks();
  if(pruneHooks(list))pruneDeadTracks();
}
/* Les chanfreins que le geste emmène : les segments en diagonale du cuivre
   concerné. Si l'un d'eux a disparu au relâchement, c'est qu'il s'est replié
   sur son articulation — et le coude qu'il adoucissait est redevenu franc. */
function diagTracks(list){
  return list.filter(t=>!isArc(t)&&Math.abs(t.x1-t.x2)>1e-9&&Math.abs(t.y1-t.y2)>1e-9);
}
/* Rendre au coude le 45° que le glissement lui a pris. On ne touche QU'À cela :
   un coude déjà franc avant le geste le reste — le glissement n'est pas le
   moment de réécrire un tracé qu'on n'a pas demandé à réécrire. */
function mitreAfterDrag(list,avant){
  if(!avant||!avant.length)return false;
  if(!avant.some(t=>S.tracks.indexOf(t)<0))return false;   // aucun chanfrein perdu
  chamferPosed(list.filter(t=>S.tracks.indexOf(t)>=0));
  return true;
}
function projOnSeg(px_,py_,t){
  const A=arcOf(t);
  if(A){
    /* Sur un arc, le point le plus proche est celui du même angle, rabattu sur
       le rayon — hors du balayage, c'est le bout le plus proche. C'est là que
       le via se posera, et il doit tomber sur le cuivre, pas sur la corde. */
    const a=Math.atan2(py_-A.cy,px_-A.cx);
    if(!arcOn(A,a))
      return dist(px_,py_,t.x1,t.y1)<=dist(px_,py_,t.x2,t.y2)
        ? {x:r3(t.x1),y:r3(t.y1)} : {x:r3(t.x2),y:r3(t.y2)};
    return {x:r3(A.cx+A.r*Math.cos(a)), y:r3(A.cy+A.r*Math.sin(a))};
  }
  const dx=t.x2-t.x1, dy=t.y2-t.y1, l2=dx*dx+dy*dy;
  if(l2<1e-12)return {x:t.x1,y:t.y1};
  const u=clamp(((px_-t.x1)*dx+(py_-t.y1)*dy)/l2,0,1);
  return {x:r3(t.x1+dx*u),y:r3(t.y1+dy*u)};
}
/* Couper une piste en deux au point donné — un via posé en plein milieu. Sur un
   arc, les deux morceaux se partagent l'angle balayé : couper la corde en deux
   aurait donné deux arcs d'un autre rayon, et le cuivre aurait quitté le
   cercle qu'il suivait. */
function splitTrack(t,pt){
  const nt={l:t.l,net:t.net,w:t.w,x1:pt.x,y1:pt.y,x2:t.x2,y2:t.y2};
  const A=arcOf(t);
  if(A){
    const part=arcSweep(A,Math.atan2(pt.y-A.cy,pt.x-A.cx))*(t.ca<0?-1:1);
    t.ca=r4(part);
    nt.ca=r4(A.ca-part);
    if(!isArc(t))delete t.ca;
    if(!isArc(nt))delete nt.ca;
  }
  t.x2=pt.x;t.y2=pt.y;
  if(t.locked)nt.locked=true;      // la seconde moitié d'une piste verrouillée l'est aussi
  S.tracks.push(nt);
  return nt;
}
function netTracks(net){
  return {tracks:S.tracks.filter(t=>t.net===net),vias:S.vias.filter(v=>v.net===net)};
}
function selectNetRouting(net){
  if(!net)return;
  const g=netTracks(net);
  clearSel();
  g.tracks.forEach(t=>S.sel.tracks.add(t));
  g.vias.forEach(v=>S.sel.vias.add(v));
  S.hlNet=net;
  refreshPanels();draw();
  hint(g.tracks.length+" segment(s) et "+g.vias.length+" via(s) du net "+net+" sélectionnés.");
}
function deleteNetRouting(net){
  if(!net)return;
  push();
  S.tracks=S.tracks.filter(t=>t.net!==net||t.locked);   // le verrouillé reste
  S.vias=S.vias.filter(v=>v.net!==net||v.locked);
  clearSel();touch();refreshPanels();draw();
  hint("Routage du net "+net+" supprimé.");
}
/* Dérouter la sélection : le cuivre routé s'en va, le reste ne bouge pas.
   C'est la touche U de l'éditeur schématique (`delWiresSel`), portée sur la
   carte. Un lasso prend tout — empreintes, pistes, vias, zones ; jusqu'ici il
   fallait désigner les segments un à un pour ne pas emporter les boîtiers avec
   eux. `U` vide le routage de la sélection et laisse les empreintes en place,
   et sélectionnées, prêtes à être replacées avant de router autrement.
   Le routage, c'est le cuivre du chemin : les segments **et** les vias qui les
   font changer de couche. Un via resté seul au milieu de rien n'est pas du
   routage, c'est un trou dans la carte — on ne le laisse pas derrière.
   Les zones de cuivre, le contour et les découpes ne sont pas du routage : un
   plan de masse décrit la carte, il ne relie pas deux pastilles. `Suppr`
   reste là pour tout emporter.
   Sans piste ni via dans la sélection, rien n'est supprimé : le pied de page le
   dit plutôt que d'emporter les empreintes. */
function unrouteSel(){
  // des composants seuls : leur routage (Dérouter le composant)
  if(!S.sel.tracks.size&&!S.sel.vias.size&&S.sel.fps.size)return unrouteComposant();
  verrousRetirer();
  const tr=S.tracks.filter(t=>S.sel.tracks.has(t));
  const vi=S.vias.filter(v=>S.sel.vias.has(v));
  if(!tr.length&&!vi.length){
    hint(selCount()
      ? "Aucune piste ni via dans la sélection : U n'efface que le cuivre routé."
      : "Sélectionnez des pistes (Ctrl+clic pour en ajouter), puis U pour n'effacer "+
        "qu'elles — les empreintes restent en place.");
    return;
  }
  push();
  S.tracks=S.tracks.filter(t=>!S.sel.tracks.has(t));
  S.vias=S.vias.filter(v=>!S.sel.vias.has(v));
  S.sel.tracks.clear();S.sel.vias.clear();
  touch();
  const dit=[];
  if(tr.length)dit.push(tr.length+" segment"+(tr.length>1?"s":""));
  if(vi.length)dit.push(vi.length+" via"+(vi.length>1?"s":""));
  hint(dit.join(" et ")+(tr.length+vi.length>1?" supprimés":" supprimé")+
       (S.sel.fps.size?" · "+S.sel.fps.size+" empreinte(s) laissée(s) en place.":"."));
  refreshPanels();draw();
  return tr.length+vi.length;
}
/* Le cuivre d'une liaison, depuis des pistes de départ : on suit les bouts de
   piste et les vias jusqu'aux pastilles, sans les franchir, et on s'arrête à un
   embranchement (trois bouts ou plus), qui mène vers d'autres pastilles. Le
   verrouillé et les vias de couture restent, et arrêtent la marche. */
function cuivreLiaison(depart){
  const T=new Set(), V=new Set(), file=[];
  const prendre=t=>{if(t.locked||T.has(t))return;T.add(t);file.push([t.l,t.x1,t.y1],[t.l,t.x2,t.y2]);};
  const bouts=(lo,hi,x,y)=>{const r=[];for(let l=lo;l<=hi;l++)for(const o of jointAt(x,y,l).ends)r.push(o.t);return r;};
  depart.forEach(prendre);
  while(file.length){
    const [l,x,y]=file.pop();
    if(padAt(l,x,y))continue;                     // une pastille : la liaison s'arrête là
    const v=viaAt(l,x,y);
    if(v&&V.has(v))continue;
    const b=v?bouts(v.a,v.b,v.x,v.y):bouts(l,l,x,y);
    if(b.length>2)continue;                       // embranchement
    if(v){if(v.locked||v.couture)continue;V.add(v);}
    b.forEach(prendre);
  }
  return {T,V};
}
/* Le routage qui part des pastilles des composants : les pistes qui y finissent,
   les vias posés dedans, puis chaque liaison jusqu'à la pastille d'en face. */
function cuivreComposants(fps){
  const dep=[], V=new Set();
  for(const f of fps)for(const q of padsWorld(f))for(const l of padCuLayers(f,q)){
    for(const t of S.tracks)if(t.l===l&&(padHolds(f,q,l,t.x1,t.y1)||padHolds(f,q,l,t.x2,t.y2)))dep.push(t);
    for(const v of S.vias)if(!v.locked&&!v.couture&&l>=v.a&&l<=v.b&&padHolds(f,q,l,v.x,v.y))V.add(v);
  }
  for(const v of V)for(let l=v.a;l<=v.b;l++)for(const o of jointAt(v.x,v.y,l).ends)dep.push(o.t);
  const r=cuivreLiaison(dep);
  for(const v of V)r.V.add(v);
  return r;
}
function deroutage(T,V,qui){
  if(!T.size&&!V.size){hint("Rien à dérouter pour "+qui+" : aucune piste libre.");return 0;}
  push();
  S.tracks=S.tracks.filter(t=>!T.has(t));
  S.vias=S.vias.filter(v=>!V.has(v));
  for(const t of T)S.sel.tracks.delete(t);
  for(const v of V)S.sel.vias.delete(v);
  touch();refreshPanels();draw();
  hint(qui+" : "+T.size+" segment(s)"+(V.size?" et "+V.size+" via(s)":"")+" supprimé(s). Ctrl+Z annule.");
  return T.size+V.size;
}
/* Dérouter le composant : son routage part, lui reste en place et sélectionné. */
function unrouteComposant(){
  const fps=[...S.sel.fps].map(fpById).filter(Boolean);
  if(!fps.length){hint("Sélectionnez un ou plusieurs composants, puis Dérouter le composant.");return 0;}
  const {T,V}=cuivreComposants(fps);
  return deroutage(T,V,(fps.length===1?fps[0].ref:fps.length+" composants")+" dérouté"+(fps.length>1?"s":""));
}
/* Dérouter la liaison (mode « deroute ») : la piste touchée et son chemin
   jusqu'aux deux pastilles qu'elle relie ; le reste du net ne bouge pas. */
function unrouteLiaisonAt(x,y){
  let best=null, bd=Infinity;
  for(const t of S.tracks){
    if(!S.cuL[t.l]||!S.cuL[t.l].vis)continue;
    const d=trkDist(x,y,t)-t.w/2-(t.l===S.active?px(2):0);   // la couche active d'abord
    if(d<bd){bd=d;best=t;}
  }
  if(!best||bd>px(6)){hint("Touchez une piste : son chemin jusqu'aux deux pastilles qu'elle relie sera supprimé.");return 0;}
  if(best.locked){hint("Piste verrouillée : Déverrouiller pour la dérouter.");return 0;}
  const {T,V}=cuivreLiaison([best]);
  return deroutage(T,V,"Liaison "+(best.net||"sans net")+" déroutée");
}
/* Dérouter tout : toutes les pistes et les vias de routage. Le verrouillé reste,
   comme les vias de couture : ils tiennent le plan, ils ne relient pas deux pastilles. */
function unrouteTout(){
  const tr=S.tracks.filter(t=>!t.locked), vi=S.vias.filter(v=>!v.locked&&!v.couture);
  if(!tr.length&&!vi.length){hint("Rien à dérouter : aucune piste ni via de routage libre.");return 0;}
  push();
  S.tracks=S.tracks.filter(t=>t.locked);
  S.vias=S.vias.filter(v=>v.locked||v.couture);
  S.sel.tracks.clear();S.sel.vias.clear();
  touch();refreshPanels();draw();
  hint("Carte déroutée : "+tr.length+" segment(s) et "+vi.length+" via(s) supprimés. Ctrl+Z annule.");
  return tr.length+vi.length;
}
function deleteSel(){
  verrousRetirer();
  if(!selCount())return;
  push();
  S.fps=S.fps.filter(f=>!S.sel.fps.has(f.id));
  S.tracks=S.tracks.filter(t=>!S.sel.tracks.has(t));
  S.vias=S.vias.filter(v=>!S.sel.vias.has(v));
  for(const z of S.sel.zones)detachAuto(z);
  S.zones=S.zones.filter(z=>!S.sel.zones.has(z));
  S.cuts=S.cuts.filter(c=>!S.sel.cuts.has(c));
  if(S.drawings&&S.sel.drawings)
    S.drawings=S.drawings.filter(d=>!S.sel.drawings.has(d.id));
  if(S.holes&&S.sel.holes)
    S.holes=S.holes.filter(h=>!S.sel.holes.has(h.id));
  const dec=selDecoupes();
  if(dec.length){
    S.board.cutouts=boardCutouts().filter(D=>dec.indexOf(D)<0);
    if(!S.board.cutouts.length)delete S.board.cutouts;
    boardChanged();
  }
  const zi=selInterdits();
  if(zi.length)S.interdits=interditsListe().filter(z=>zi.indexOf(z)<0);
  clearSel();touch();refreshPanels();draw();
}
/* ==========================================================================
   Presse-papier
   Ce qui est sélectionné — empreintes, pistes, vias, zones, découpes — est
   rangé relativement à son coin haut-gauche, puis reposé sous le pointeur. La
   copie est doublée dans le stockage local : on peut coller après avoir rouvert
   l'éditeur. Ce qui en ressort repasse par les mêmes normalisations que la
   lecture d'un fichier — un presse-papier d'une autre version, ou trafiqué,
   n'est pas cru sur parole.

   Les nets des pastilles, des pistes et des vias sont conservés : dupliquer un
   condensateur de découplage avec son routage n'aurait pas de sens si la copie
   se retrouvait en l'air. Les repères, eux, sont refaits pour rester uniques.
   ========================================================================== */
const PCB_CLIP_KEY="pcbedit.clipboard";
let PCB_CLIP=null;
function pcbClipContent(){
  if(!selCount())return null;
  linkSync();
  // un groupe copié entier : son cuivre interne vient avec lui (`27-groupes.js`)
  const gc=groupesCopie();
  const fps=S.fps.filter(f=>S.sel.fps.has(f.id));
  const tracks=S.tracks.filter(t=>S.sel.tracks.has(t)||gc.tracks.has(t));
  const vias=S.vias.filter(v=>S.sel.vias.has(v)||gc.vias.has(v));
  const zones=S.zones.filter(z=>S.sel.zones.has(z));
  const cuts=S.cuts.filter(c=>S.sel.cuts.has(c));
  const interdits=selInterdits();
  const drawings=selDrawingsPcb();
  const holes=selHolesPcb();
  let x=1e9,y=1e9;
  for(const f of fps){x=Math.min(x,f.x);y=Math.min(y,f.y);}
  for(const t of tracks){x=Math.min(x,t.x1,t.x2);y=Math.min(y,t.y1,t.y2);}
  for(const v of vias){x=Math.min(x,v.x);y=Math.min(y,v.y);}
  for(const z of zones.concat(cuts,interdits))
    for(const q of z.pts){x=Math.min(x,q.x);y=Math.min(y,q.y);}
  for(const d of drawings){x=Math.min(x,d.x1,d.x2);y=Math.min(y,d.y1,d.y2);}
  for(const h of holes){x=Math.min(x,h.x);y=Math.min(y,h.y);}
  if(x>1e8)return null;
  const cp=o=>JSON.parse(JSON.stringify(o));
  const poly=o=>{
    const c=cp(o);
    c.pts=c.pts.map(q=>({x:r3(q.x-x),y:r3(q.y-y)}));
    delete c.id;delete c.auto;      // une copie est un tracé à la main
    return c;
  };
  /* les liens des bouts, et le boîtier d'un via marqué, en RANG dans la copie
     (`fi`, `vi`) : le collage les fait viser les copies ; ce qui n'est pas
     copié perd son lien, que la géométrie refera */
  const fi=new Map(fps.map((f,i)=>[f.id,i])), vi=new Map(vias.map((v,i)=>[v.id,i]));
  const lien=a=>!a?null:a.f!=null?(fi.has(a.f)?{fi:fi.get(a.f),p:a.p}:null)
                                 :(vi.has(a.v)?{vi:vi.get(a.v)}:null);
  return {
    ox:r3(x), oy:r3(y),            // le coin d'origine : le collage en réseau en repart (46-edition.js)
    fps:fps.map(f=>{const c=cp(f);c.x=r3(c.x-x);c.y=r3(c.y-y);delete c.id;return c;}),
    tracks:tracks.map(t=>{const c=cp(t);
      c.x1=r3(c.x1-x);c.y1=r3(c.y1-y);c.x2=r3(c.x2-x);c.y2=r3(c.y2-y);
      for(const k of ["a1","a2"]){const a=lien(t[k]);if(a)c[k]=a;else delete c[k];}
      return c;}),
    vias:vias.map(v=>{const c=cp(v);c.x=r3(c.x-x);c.y=r3(c.y-y);delete c.id;
      if(fi.has(v.lie)){c.lieI=fi.get(v.lie);delete c.lie;}
      return c;}),
    // les groupes copiés entiers, en rangs : ils renaissent au collage
    groupes:gc.gs.map(g=>({nom:g.nom,fps:g.fps.map(id=>fi.get(id)),
                           vias:g.vias.map(id=>vi.get(id)).filter(i=>i!=null)})),
    zones:zones.map(poly), cuts:cuts.map(poly), interdits:interdits.map(poly),
    holes:holes.map(h=>({d:h.d,w:h.w,rot:h.rot,x:r3(h.x-x),y:r3(h.y-y),locked:h.locked})),
    drawings:drawings.map(d=>({
      layer:d.layer,
      shape:d.shape,
      type:d.type,
      text:d.text,
      size:d.size,
      height:d.height,
      rot:d.rot,
      x1:r3(d.x1-x),y1:r3(d.y1-y),x2:r3(d.x2-x),y2:r3(d.y2-y),
      width:d.width,ca:d.ca,
      pts:d.pts?d.pts.map(p=>({x:r3(p.x-x),y:r3(p.y-y)})):undefined,
      trous:d.trous?d.trous.map(t=>t.map(p=>({x:r3(p.x-x),y:r3(p.y-y)}))):undefined
    }))
  };
}
function pcbSetClip(c){
  PCB_CLIP=c;
  try{localStorage.setItem(PCB_CLIP_KEY,JSON.stringify(c));}catch(_){/* quota, mode privé */}
}
function pcbGetClip(){
  if(PCB_CLIP)return PCB_CLIP;
  try{
    const raw=localStorage.getItem(PCB_CLIP_KEY);
    if(raw)PCB_CLIP=JSON.parse(raw);
  }catch(_){PCB_CLIP=null;}
  return PCB_CLIP;
}
// « R12 » → « R13 », « R14 »… le premier libre ; un repère sans chiffre reçoit
// un numéro
function freeFpRef(ref,used){
  const m=/^(.*?)(\d*)$/.exec(String(ref||"U"));
  const base=m[1]||"U";
  let n=m[2]?parseInt(m[2],10):1;
  let r=base+n;
  while(used.has(r))r=base+(++n);
  return r;
}
function copySelPcb(){
  const c=pcbClipContent();
  if(!c){hint("Rien à copier : sélectionnez d'abord des éléments (Ctrl+clic pour en ajouter).");return false;}
  pcbSetClip(c);
  hint(c.fps.length+" empreinte(s), "+c.tracks.length+" piste(s), "+c.vias.length+
       " via(s) copiés — Ctrl+V colle sous le pointeur.");
  return true;
}
function cutSelPcb(){
  verrousRetirer();
  // couper un groupe emporte aussi le cuivre interne que la copie a pris
  const gc=groupesCopie();
  if(!copySelPcb())return;
  gc.tracks.forEach(t=>S.sel.tracks.add(t));gc.vias.forEach(v=>S.sel.vias.add(v));
  deleteSel();
}
/* `opt` ({exact:true, x, y, clip, sansPush}) : le collage en réseau pose la copie
   au point dit, sans chercher de place libre (46-edition.js). Un clic sur le
   bouton passe l'événement : sans `exact`, c'est le collage sous le pointeur. */
function pasteClipPcb(opt){
  if(!(opt&&opt.exact))opt=null;
  const c=opt&&opt.clip?opt.clip:pcbGetClip();
  if(!c||typeof c!=="object"){hint("Presse-papier vide : copiez d'abord une sélection (Ctrl+C).");return;}
  const arr=v=>Array.isArray(v)?v:[];
  if(!arr(c.fps).length&&!arr(c.tracks).length&&!arr(c.vias).length&&
     !arr(c.zones).length&&!arr(c.cuts).length&&!arr(c.drawings).length&&!arr(c.holes).length&&!arr(c.interdits).length){hint("Presse-papier vide.");return;}
  let bx=opt?r3(opt.x):snapX(S.mouse.x), by=opt?r3(opt.y):snapY(S.mouse.y);
  // le curseur est souvent sur l'original : ce qu'on colle va au nœud libre le plus proche
  const libre=opt?{dx:0,dy:0}:fpPlaceLibre(arr(c.fps).map(s=>{
    const f=normFp(s,0);
    if(f){f.x=r3(f.x+bx);f.y=r3(f.y+by);}
    return f;
  }).filter(Boolean));
  if(!libre){hint("Collage refusé : aucune place libre sur la carte. Faites de la place, ou coupez l'anti-collision pour forcer.");return;}
  bx=r3(bx+libre.dx);by=r3(by+libre.dy);
  if(!(opt&&opt.sansPush))push();
  clearSel();
  let dropped=0;
  const used=new Set(S.fps.map(f=>f.ref));
  // les copies par rang dans le presse-papier : liens, marquages et groupes les visent
  const nf=[], nv=[];
  for(const [i,src] of arr(c.fps).entries()){
    const f=normFp(src,0);
    if(!f){dropped++;continue;}
    f.id=S.nextId++;
    f.x=r3(f.x+bx);f.y=r3(f.y+by);
    f.ref=freeFpRef(f.ref,used);used.add(f.ref);
    S.fps.push(f);S.sel.fps.add(f.id);nf[i]=f;
  }
  for(const [i,src] of arr(c.vias).entries()){
    const v=S.cu<2?null:normVia(src,S.cu);   // une seule couche : pas de via (comme normDoc)
    if(!v){dropped++;continue;}
    v.x=r3(v.x+bx);v.y=r3(v.y+by);
    v.id=S.nextId++;
    if(Number.isInteger(src.lieI)&&nf[src.lieI])v.lie=nf[src.lieI].id;
    S.vias.push(v);S.sel.vias.add(v);nv[i]=v;
  }
  for(const src of arr(c.tracks)){
    const t=normTrack(src,S.cu);
    if(!t){dropped++;continue;}
    t.x1=r3(t.x1+bx);t.y1=r3(t.y1+by);t.x2=r3(t.x2+bx);t.y2=r3(t.y2+by);
    for(const k of ["a1","a2"]){
      const a=src[k], n=!a?null:Number.isInteger(a.fi)&&nf[a.fi]?linkNorm({f:nf[a.fi].id,p:a.p})
                              :Number.isInteger(a.vi)&&nv[a.vi]?{v:nv[a.vi].id}:null;
      if(n)t[k]=n;
    }
    S.tracks.push(t);S.sel.tracks.add(t);
  }
  // les groupes copiés entiers : un nouveau groupe par groupe (`27-groupes.js`)
  const ng=groupesColler(c.groupes,nf,nv);
  for(const src of arr(c.zones)){
    const z=normZone(src,S.cu,0);
    if(!z){dropped++;continue;}
    z.id=S.nextId++;
    z.pts=z.pts.map(q=>({x:r3(q.x+bx),y:r3(q.y+by)}));
    S.zones.push(z);S.sel.zones.add(z);
  }
  for(const src of arr(c.cuts)){
    const ct=normCut(src,S.cu,0);
    if(!ct){dropped++;continue;}
    ct.id=S.nextId++;
    ct.pts=ct.pts.map(q=>({x:r3(q.x+bx),y:r3(q.y+by)}));
    S.cuts.push(ct);S.sel.cuts.add(ct);
  }
  for(const src of arr(c.interdits)){              // zones interdites (38-interdits.js)
    const z=normInterdit(src,interditsListe().length);
    if(!z){dropped++;continue;}
    z.id=S.nextId++;
    z.pts=z.pts.map(q=>({x:r3(q.x+bx),y:r3(q.y+by)}));
    if(!Array.isArray(S.interdits))S.interdits=[];
    S.interdits.push(z);if(!S.sel.interdits)S.sel.interdits=new Set();S.sel.interdits.add(z);
  }
  for(const src of arr(c.holes)){
    const h=normHole(src,0);
    if(!h){dropped++;continue;}
    h.id=S.nextId++;
    h.x=r3(h.x+bx);h.y=r3(h.y+by);
    S.holes.push(h);
    if(!S.sel.holes)S.sel.holes=new Set();
    S.sel.holes.add(h.id);
  }
  for(const src of arr(c.drawings)){
    const d=normDrawingPcb(src,0);
    if(!d){dropped++;continue;}
    d.id=S.nextId++;
    drwDecaler(d,bx,by);
    S.drawings.push(d);
    if(!S.sel.drawings)S.sel.drawings=new Set();
    S.sel.drawings.add(d.id);
  }
  zoneCache.clear();
  if(typeof capaViasAuto==="function")capaViasAuto([...S.sel.fps].map(fpById));   // vias de masse des capas (55-capa-vias.js)
  touch();refreshPanels();draw();
  hint(S.sel.fps.size+" empreinte(s), "+S.sel.tracks.size+" piste(s), "+
       S.sel.vias.size+" via(s) collés"+(ng?", en "+ng+" nouveau(x) groupe(s)":"")+"."+
       (dropped?" "+dropped+" élément(s) ignoré(s).":""));
}
function rotateSel(){
  verrousRetirer();
  const list=[...S.sel.fps];
  const drw=selDrawingsPcb();
  const hls=selHolesPcb();
  if(!list.length&&!drw.length&&!hls.length)return;
  /* Boîtiers, dessins et trous mêlés : un seul centre, celui de l'ensemble.
     Chaque famille tournait autour du sien et la sélection se disloquait. */
  let C=null;
  if((list.length?1:0)+(drw.length?1:0)+(hls.length?1:0)>1){
    let x1=1e9,y1=1e9,x2=-1e9,y2=-1e9;
    const bb=(a,b,c,d)=>{x1=Math.min(x1,a,c);y1=Math.min(y1,b,d);x2=Math.max(x2,a,c);y2=Math.max(y2,b,d);};
    for(const id of list){const f=fpById(id);if(f){const b=fpBBox(f);bb(b.x1,b.y1,b.x2,b.y2);}}
    for(const d of drw)bb(d.x1,d.y1,d.x2,d.y2);
    for(const h of hls)bb(h.x,h.y,h.x,h.y);
    C={x:(x1+x2)/2,y:(y1+y2)/2};
  }
  const gene=fpEssai(()=>fpsTourner(list,1,C));
  if(gene){fpRefus(gene);return;}
  push();
  // autour du centre de chaque boîtier, son cuivre avec lui
  // un boîtier autour de son centre, plusieurs ensemble (`fpsTourner`)
  transformFps(list,()=>fpsTourner(list,1,C));
  if(drw.length){
    let cx=0, cy=0;
    for(const d of drw){cx+=d.x1+d.x2; cy+=d.y1+d.y2;}
    cx/=(drw.length*2); cy/=(drw.length*2);
    if(C){cx=C.x;cy=C.y;}
    for(const d of drw){
      if(d.shape==="text"){
        d.rot=((d.rot||0)+90)%360;
        if(drw.length>1||C){
          const rx=-(d.y1-cy)+cx, ry=(d.x1-cx)+cy;
          d.x1=r3(rx); d.y1=r3(ry);
          d.x2=d.x1; d.y2=d.y1;
        }
      }else if(d.shape==="poly"){
        const tourne=p=>({x:r4(-(p.y-cy)+cx),y:r4((p.x-cx)+cy)});
        d.pts=d.pts.map(tourne);
        if(d.trous)d.trous=d.trous.map(t=>t.map(tourne));
        const b=polyBBox(d.pts);d.x1=b.x1;d.y1=b.y1;d.x2=b.x2;d.y2=b.y2;
      }else{
        const rx1=-(d.y1-cy)+cx, ry1=(d.x1-cx)+cy;
        const rx2=-(d.y2-cy)+cx, ry2=(d.x2-cx)+cy;
        d.x1=r3(rx1); d.y1=r3(ry1);
        d.x2=r3(rx2); d.y2=r3(ry2);
      }
    }
  }
  for(const h of hls)if(!h.locked&&h.w>h.d)h.rot=padRot((h.rot||0)+90);   // la fente tourne avec la sélection
  if(hls.length>1||C){
    let cx=0, cy=0;
    for(const h of hls){cx+=h.x; cy+=h.y;}
    cx/=hls.length; cy/=hls.length;
    if(C){cx=C.x;cy=C.y;}
    for(const h of hls){
      if(h.locked)continue;
      const rx=-(h.y-cy)+cx, ry=(h.x-cx)+cy;
      h.x=r3(rx); h.y=r3(ry);
    }
  }
  if(typeof capaViasAuto==="function")capaViasAuto([...S.sel.fps].map(fpById));   // vias de masse des capas (55-capa-vias.js)
  touch();refreshPanels();draw();
}
function flipSel(){
  verrousRetirer();
  const list=[...S.sel.fps];
  const drw=selDrawingsPcb();
  if(!list.length&&!drw.length)return;
  // en plein glissement, comme R : le geste continue (`27-groupes.js`)
  if(dragRetourner())return;
  const gene=fpEssai(()=>fpsRetourner(list));
  if(gene){fpRefus(gene);return;}
  push();
  /* chaque boîtier sur place ; un groupe entier en miroir autour de son axe,
     son cuivre interne sur la couche miroir (`fpsRetourner`, `groupeCouches`) */
  const mir={ids:null};
  transformFps(list,()=>{mir.ids=fpsRetourner(list);},{miroir:mir});
  for(const d of drw)d.layer=drwAutreFace(d.layer);
  if(typeof capaViasAuto==="function")capaViasAuto([...S.sel.fps].map(fpById));   // vias de masse des capas (55-capa-vias.js)
  touch();refreshPanels();draw();
}

/* ==========================================================================
   Tracé de pistes
   ========================================================================== */
/* Le chemin en L chanfreiné : une diagonale et une portion droite. La
   **posture** dit laquelle vient en premier — diagonale d'abord, ou droit
   d'abord. C'est le terme de KiCad, dont le routeur la bascule sur `/`.

   Les deux longueurs se prennent sur les valeurs absolues : `d` la projection
   de la diagonale, `s` ce qui reste de la portion droite. Écrite `|dx| - |dy|`,
   cette dernière devient négative dès que le trajet est plus haut que large :
   la portion droite repart alors en arrière par-dessus la diagonale, et le
   contour se recroise — le **papillon**, cette auto-intersection que la spec
   Gerber RS-274X refuse dans une région G36/G37. `Math.abs(adx-ady)` et
   `Math.min(adx,ady)` la rendent structurellement impossible : deux longueurs
   positives, toujours.
   Les cas dégénérés — trajet droit, trajet à 45° plein — ne posent qu'un seul
   segment : un point milieu confondu avec un bout laisserait un segment de
   longueur nulle dans le document, dans le .json et dans le Gerber.

   Reste la zone morte entre les deux : `s` positif mais minuscule. Le papillon
   est mort, l'écharde le remplace — un décrochement de trois centièmes, une
   languette de cuivre plus fine que la piste qu'elle prolonge, que la gravure
   sous-attaque. Le test d'égalité stricte ne l'attrape pas : avec un curseur
   libre, `s` ne vaut jamais exactement zéro, et une grille au dixième en fabrique
   à la chaîne sous une piste de trois dixièmes.
   D'où `minSeg`, le seuil d'écrasement : en deçà, on ne supprime pas le point
   milieu — ça laisserait un angle bâtard — on **déplace l'arrivée** pour forcer
   le 45° pur ou l'orthogonal pur : la piste colle aux huit rails, et le
   décrochement ne peut plus naître dans la zone morte. Sous le curseur,
   `routeDiagGrille` a déjà ramené la diagonale sur un nœud ; ce seuil reste pour
   les points imposés. `minSeg` absent ou nul rend la géométrie pure, sans aimant. */
function route45(a,b,posture,minSeg){
  const dx=b.x-a.x, dy=b.y-a.y;
  const adx=Math.abs(dx), ady=Math.abs(dy);
  const sx=Math.sign(dx), sy=Math.sign(dy);
  const d=Math.min(adx,ady);            // projection de la diagonale
  const s=Math.abs(adx-ady);            // portion droite : jamais négative
  const m=minSeg>0?minSeg:0;            // seuil d'écrasement ; 0 = géométrie pure
  if(d<1e-9&&s<1e-9)return [];          // sur place : rien à poser
  if(d<1e-9||s<1e-9)                    // un seul segment, pas de point milieu
    return [{x1:a.x,y1:a.y,x2:b.x,y2:b.y}];
  if(s<m){                              // décrochement trop court : diagonale pure
    // la demi-somme arrondie au micron : les deux axes bougent d'autant, l'angle
    // reste un 45° exact et non un 45° à un micron près
    const L=r3((adx+ady)/2);
    if(L<1e-9)return [];
    return [{x1:a.x,y1:a.y,x2:a.x+sx*L,y2:a.y+sy*L}];
  }
  if(d<m)                               // diagonale trop courte : H ou V pur
    return adx>ady?[{x1:a.x,y1:a.y,x2:b.x,y2:a.y}]
                  :[{x1:a.x,y1:a.y,x2:a.x,y2:b.y}];
  const mid=posture
    ? {x:a.x+sx*d, y:a.y+sy*d}                                  // diagonale d'abord
    : (adx>ady?{x:a.x+sx*s,y:a.y}:{x:a.x,y:a.y+sy*s});          // droit d'abord
  return [{x1:a.x,y1:a.y,x2:mid.x,y2:mid.y},
          {x1:mid.x,y1:mid.y,x2:b.x,y2:b.y}];
}
/* Direction d'un segment ramenée à l'un des huit sens du tracé. */
function dir8(s){
  return {x:Math.sign(s.x2-s.x1), y:Math.sign(s.y2-s.y1)};
}
/* ==========================================================================
   L'angle imposé aux pistes
   --------------------------------------------------------------------------
   Quatre règles, choisies dans le panneau *Règles de tracé* et rangées avec
   le document (`S.rule.corner`) :
     « 45 »   le L chanfreiné — la règle de l'art, et le défaut ;
     « 90 »   deux segments orthogonaux, l'angle droit franc ;
     « free » un seul segment, l'angle qu'on veut ;
     « arc »  le tracé du 45°, puis un arc tangent posé à chaque coude au dépôt
              (`chamferPosed`) — partout ailleurs, il se conduit comme le 45°.
   ========================================================================== */
const CORNER_MODES={"45":"45°","90":"90°","free":"libre","arc":"arrondi"};
function cornerMode(){
  const m=S.rule&&S.rule.corner;
  return Object.hasOwn(CORNER_MODES,m)?m:"45";
}
/* ==========================================================================
   Ce que le routeur fait d'un obstacle
   --------------------------------------------------------------------------
   Les trois conduites du routeur de KiCad, rangées avec le document
   (`S.rule.route`) :
     « shove » pousser  — le cuivre gênant s'écarte, de proche en proche ;
     « walk »  contourner — on se faufile, rien ne bouge ;
     « mark »  signaler — le trajet fautif s'affiche et refuse de se poser.
   Le défaut est « shove », comme dans KiCad. « mark » est l'ancienne conduite
   de cet éditeur : elle reste disponible pour qui veut poser lui-même chaque
   coude, et sert de dernier recours aux deux autres quand rien ne passe.
   ========================================================================== */
const ROUTE_MODES={shove:"pousser le cuivre",walk:"contourner",mark:"signaler"};
function routeMode(){
  const m=S.rule&&S.rule.route;
  return Object.hasOwn(ROUTE_MODES,m)?m:"shove";
}
function setRouteMode(m){
  if(!ROUTE_MODES[m]||m===routeMode())return;
  if(!S.route&&!S.dp)push();
  S.rule.route=m;
  touch();
  if(S.route)updateRoute(S.mouse.x,S.mouse.y);
  reSync();draw();
  hint("Face à un obstacle : "+ROUTE_MODES[m]+
       (m==="shove"?" — le cuivre voisin s'écarte pour laisser passer."
        :m==="walk"?" — la piste se faufile, rien d'autre ne bouge."
        :" — le trajet fautif est signalé, à vous de le contourner."));
}
/* Longueur en deçà de laquelle un décrochement n'est plus du cuivre utile. Le
   seuil se prend sur la largeur de la piste : un épaulement plus court que la
   piste n'est pas un coude, c'est une écharde de gravure. */
function minJog(w){
  const t=+w;
  return Number.isFinite(t)&&t>0?t:0.3;
}
/* Le coude d'un clic, selon la règle en vigueur. `route45` reste la géométrie
   du chanfrein ; les deux autres règles se posent à côté, sur le même contrat :
   des segments bout à bout, aucun de longueur nulle. `minSeg` est l'aimant
   angulaire — voir `route45` ; l'angle droit s'y range aussi, une marche de
   trois centièmes n'y est pas plus fabricable qu'ailleurs. */
function routeCorner(a,b,posture,mode,minSeg){
  const m=mode||cornerMode();
  const dx=b.x-a.x, dy=b.y-a.y;
  const adx=Math.abs(dx), ady=Math.abs(dy);
  if(adx<1e-9&&ady<1e-9)return [];               // sur place : rien à poser
  if(m==="free")return [{x1:a.x,y1:a.y,x2:b.x,y2:b.y}];
  if(m==="90"){
    if(adx<1e-9||ady<1e-9)return [{x1:a.x,y1:a.y,x2:b.x,y2:b.y}];
    if(minSeg>0&&Math.min(adx,ady)<minSeg)       // marche trop courte : tout droit
      return adx>ady?[{x1:a.x,y1:a.y,x2:b.x,y2:a.y}]
                    :[{x1:a.x,y1:a.y,x2:a.x,y2:b.y}];
    // posture : l'axe le plus long d'abord, ou l'autre
    const mid=posture!==(adx>ady)?{x:b.x,y:a.y}:{x:a.x,y:b.y};
    return [{x1:a.x,y1:a.y,x2:mid.x,y2:mid.y},
            {x1:mid.x,y1:mid.y,x2:b.x,y2:b.y}];
  }
  return route45(a,b,posture,minSeg);
}
/* Les deux départs possibles d'un coude : celui de la posture au repos — l'axe
   le plus avancé — et celui de la posture basculée, diagonale en 45°, axe
   restant en 90°. */
function cornerLegs(a,b,mode){
  const dx=b.x-a.x, dy=b.y-a.y;
  const sx=Math.sign(dx), sy=Math.sign(dy);
  const long=Math.abs(dx)>Math.abs(dy);
  return {droit:{x:long?sx:0, y:long?0:sy},
          autre:mode==="90"?{x:long?0:sx, y:long?sy:0}:{x:sx,y:sy}};
}
/* La posture ne se mémorise pas : elle se recalcule à chaque mouvement de la
   souris. La retenir dans la piste en cours la verrouille — une fois posé un
   segment droit, le chanfrein ne réapparaît plus, et la piste reste en angle
   droit quoi qu'on fasse.
   La règle : la piste **continue dans sa direction** puis tourne. Si le dernier
   segment posé part en diagonale et que la nouvelle diagonale suit le même
   sens, on remet la diagonale devant ; sinon la portion droite passe en
   premier. Deux clics dans le même axe ne font ainsi qu'un seul segment. */
function autoPosture(a,b,prev,mode){
  const m=mode||cornerMode();
  if(!prev||m==="free")return false;
  const dx=b.x-a.x, dy=b.y-a.y;
  const adx=Math.abs(dx), ady=Math.abs(dy);
  if(adx<1e-9||ady<1e-9)return false;                           // rien à départager
  if(m!=="90"&&Math.abs(adx-ady)<1e-9)return false;             // 45° plein : un seul segment
  const {droit,autre}=cornerLegs(a,b,m);
  /* Un départ à l'exact opposé du segment qu'on vient de poser repasse sur son
     cuivre : deux segments bout à bout en sens contraire se recouvrent, et ce
     recouvrement de surface nulle est ce qu'un Gerber ne sait pas rendre.
     L'autre arrangement, lui, quitte le point tout de suite. */
  if(prev.x===-droit.x&&prev.y===-droit.y)return true;
  if(prev.x===-autre.x&&prev.y===-autre.y)return false;
  return prev.x===autre.x&&prev.y===autre.y;                    // on continue la direction
}
/* Posture retenue pour le tracé en cours : celle que la géométrie appelle,
   inversée si l'utilisateur l'a basculée à la main (`/` ou Espace). La bascule
   ne vaut que pour le coude en cours — elle est rendue au dépôt du segment,
   comme le fait KiCad. */
function routePosture(R,b){
  const last=R.done.length?R.done[R.done.length-1]:null;
  return R.flip!==autoPosture(R.pt,b,last?dir8(last):null);
}
/* accroche : une pastille, une extrémité de piste ou un via sur la couche
   active attire le curseur — sans cela, un net « presque » relié est trop facile.
   Une pastille attire depuis son **cuivre**, et non depuis son seul centre : le
   centre d'une pastille de 2 mm est à plus d'un millimètre de son bord, si bien
   qu'arriver dessus ne l'accrochait qu'en visant le milieu. Manqué de peu, le
   point retombait sur le quadrillage — hors de l'axe de la pastille, et court
   d'un rien. C'est `padDist` qui mesure cette distance au cuivre, négative à
   l'intérieur : la portée s'ajoute au bord de la pastille, quelle que soit sa
   taille. Le point rendu reste le centre — c'est là que la piste doit entrer. */
function magnet(x,y,layer,skip){
  const R=typeof snapPortee==="function"?snapPortee():px(9), sn=S.snap||{};
  let best=null,bd=R;
  if(sn.pad!==false)for(const fp of S.fps)
    for(const q of padsWorld(fp)){
      if(!padCuLayers(fp,q).includes(layer))continue;
      const d=padDist(x,y,padSurCouche(q,layer));
      if(d<=0)return {x:q.x,y:q.y,net:q.net,pad:true,obj:q};
      if(d<bd){bd=d;best={x:q.x,y:q.y,net:q.net,pad:true,obj:q};}
    }
  if(sn.bout===false)return best;
  for(const v of S.vias){
    if(layer<v.a||layer>v.b)continue;
    const d=dist(x,y,v.x,v.y);
    if(d<bd){bd=d;best={x:v.x,y:v.y,net:v.net,via:true,obj:v};}
  }
  for(const t of S.tracks){
    if(t.l!==layer||(skip&&skip.has(t)))continue;
    for(const e of [[t.x1,t.y1],[t.x2,t.y2]]){
      const d=dist(x,y,e[0],e[1]);
      if(d<bd){bd=d;best={x:e[0],y:e[1],net:t.net,obj:t};}
    }
  }
  return best;
}
/* Le point d'accroche sur l'axe d'une piste, depuis le nœud de grille `g`. Comme
   `AlignToSegment` de KiCad : le plus proche de ceux que croisent les quatre
   directions issues du nœud. Sans croisement sur la piste, ou sur un arc, on
   projette : le point reste sur le cuivre quel que soit le pas. */
function trackAlign(t,g){
  const A=arcOf(t);
  if(A){
    const a=Math.atan2(g.y-A.cy,g.x-A.cx);
    if(arcOn(A,a))return {x:r3(A.cx+A.r*Math.cos(a)),y:r3(A.cy+A.r*Math.sin(a))};
    return dist(g.x,g.y,t.x1,t.y1)<dist(g.x,g.y,t.x2,t.y2)?{x:t.x1,y:t.y1}:{x:t.x2,y:t.y2};
  }
  const dx=t.x2-t.x1, dy=t.y2-t.y1;
  let best=null,bd=Infinity;
  for(const [u,v] of [[1,0],[0,1],[1,1],[1,-1]]){
    const c=dx*v-dy*u;
    if(Math.abs(c)<1e-9)continue;              // parallèle à la piste
    const k=((g.x-t.x1)*v-(g.y-t.y1)*u)/c;
    if(k<0||k>1)continue;
    const p={x:t.x1+dx*k,y:t.y1+dy*k}, d=dist(p.x,p.y,g.x,g.y);
    if(d<bd){bd=d;best=p;}
  }
  if(!best){
    const L=dx*dx+dy*dy, k=L>0?clamp(((g.x-t.x1)*dx+(g.y-t.y1)*dy)/L,0,1):0;
    best={x:t.x1+dx*k,y:t.y1+dy*k};
  }
  return {x:r3(best.x),y:r3(best.y)};
}
/* Le corps d'une piste. `magnet` n'en connaît que les bouts : un clic au milieu
   du cuivre partait sans net, et une arrivée y laissait le tracé ouvert. Seul le
   cuivre visé accroche, à quelques pixels près : avec la portée de l'aimant, une
   piste longeant son propre net se refermerait dessus sans qu'on le veuille. */
function trackBody(x,y,l,net,ancre,portee){
  let best=null,bd=Infinity;
  for(const t of S.tracks){
    if(t.l!==l||!t.net||(net&&t.net!==net))continue;
    const d=trkDist(x,y,t);
    if(d>t.w/2+(portee!=null?portee:px(4))||d>=bd)continue;
    if(ancre&&trkDist(ancre.x,ancre.y,t)<=t.w/2)continue;   // le cuivre d'où l'on repart n'est pas une arrivée
    best=t;bd=d;
  }
  if(!best)return null;
  let p=trackAlign(best,{x:snapXn(x,ancre?ancre.x:null),y:snapYn(y,ancre?ancre.y:null)}), quoi="piste";
  // le milieu du segment attire le point, à portée d'aimant
  if(S.snap&&S.snap.milieu&&!isArc(best)){
    const mx=r3((best.x1+best.x2)/2), my=r3((best.y1+best.y2)/2);
    if(dist(x,y,mx,my)<=snapPortee()){p={x:mx,y:my};quoi="milieu";}
  }
  return {x:p.x,y:p.y,net:best.net,obj:best,quoi};
}
/* Repousse un point hors des obstacles de sa couche : on cherche à chaque
   passe le manque d'isolation le plus criant et on s'en écarte, jusqu'à ce que
   plus rien ne dépasse. Quelques passes suffisent, même dans un couloir.
   Le balayage des trois listes est passé dans l'index (`11-pns-node.js`), et
   surtout : **on ne fuit plus que ce qui ne s'écarte pas**. En mode
   « pousser », une piste ou un via gênants vont s'effacer d'eux-mêmes ; en
   repoussant le curseur par-dessus, on ferait deux fois le même travail, l'un
   contre l'autre, et l'arrivée fuirait le cuivre que le shove vient justement
   de dégager. Une pastille, elle, ne bouge jamais, sous aucun mode. */
function pushClear(pt,l,net,w){
  if(!S.avoid||!net)return {x:pt.x,y:pt.y,pushed:false};
  const dur=routeMode()==="shove"?"P":"PSV";
  const N=pnsWorld();
  const libre=q=>{
    for(const o of N.colliding(pnsItemSeg(l,net,w,q.x,q.y,q.x,q.y,null)))if(dur.indexOf(o.k)>=0)return false;
    return true;
  };
  let p={x:pt.x,y:pt.y}, moved=false;
  for(let k=0;k<8;k++){
    const sonde=pnsItemSeg(l,net,w,p.x,p.y,p.x,p.y,null);
    let best=null;
    for(const o of N.colliding(sonde)){
      if(dur.indexOf(o.k)<0)continue;
      const e=pnsPointEscape(o,p,net,w);
      if(e&&(!best||e.def>best.def))best=e;
    }
    if(!best)break;
    p={x:r3(p.x+best.dx*(best.def+0.005)),y:r3(p.y+best.dy*(best.def+0.005))};
    moved=true;
  }
  /* Repoussé, le point retombe sur le nœud libre le plus proche. Sans nœud libre
     autour de lui, il reste où il est : passer vaut mieux que tomber juste. */
  if(moved&&S.grid>0){
    const nx=snapX(p.x), ny=snapY(p.y);
    let bd=Infinity,noeud=null;
    for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++){   // ±3 pas : en grille fine, ±1 ne sortait pas de l'isolation
      const q={x:r3(nx+i*S.grid),y:r3(ny+j*S.grid)}, d=dist(q.x,q.y,p.x,p.y);
      if(d<bd&&libre(q)){bd=d;noeud=q;}
    }
    if(noeud)p=noeud;
  }
  return {x:p.x,y:p.y,pushed:moved};
}
/* Le point repoussé ne garantit pas le segment : on vérifie le trajet complet.
   `skip` réunit ce qui bouge avec le segment examiné : deux morceaux emmenés par
   le même geste ne se gênent pas entre eux, ils gardent leur écart.
   Le balayage des trois listes est passé dans le modèle du monde
   (`11-pns-node.js`) : même mesure, même tolérance — celle du DRC, désormais,
   et non plus un dixième de micron plus large — mais interrogée par l'index
   spatial au lieu de la carte entière. Le glissement d'une piste sur une carte
   chargée ne balaie plus dix mille pastilles à chaque pixel.
   Le geste peut muter du cuivre sans passer par `touch()` : c'est sans danger
   ici, tout ce qu'il déplace étant justement dans `skip`. */
function segClearBad(s,l,net,w,ignoreObj,skip){
  const sk=new Set(skip||[]);
  if(ignoreObj)sk.add(ignoreObj);
  sk.add(s);                          // une piste ne se gêne jamais elle-même
  return pnsWorld().segBad(s,l,net,w,sk);
}
/* ==========================================================================
   L'anti-collision pendant un glissement
   --------------------------------------------------------------------------
   Le routeur refuse d'avancer sous l'isolation ; le glissement, lui, ne
   regardait rien : on traversait un boîtier entier sans qu'un seul avertissement
   ne se lève, et il ne restait que le DRC, après coup, pour le dire. Le cuivre
   tiré bute donc maintenant sur l'obstacle — le geste s'arrête là et reprend dès
   qu'on repart de l'autre côté.
   Deux précautions. On ne juge que ce qui était propre AVANT le geste : une
   carte déjà en faute doit rester réparable à la main, et non se figer. Et ce
   que le geste emmène ne se juge pas contre lui-même — sinon un coude collerait
   à son propre voisin dès le premier millimètre.
   ========================================================================== */
function moveClearBad(list,was,skip){
  const bad=new Set();
  if(!S.avoid)return bad;
  for(const t of list){
    if(!t.net||(was&&was.has(t)))continue;
    if(dist(t.x1,t.y1,t.x2,t.y2)<1e-9)continue;      // replié : plus de cuivre à juger
    /* Une piste circulaire se juge corde par corde, comme dans le modèle du
       monde : sa corde unique passerait à côté de tout ce que son ventre frôle. */
    let mauvais=false;
    for(const c of trkSegs(t)){
      c.src=t;
      if(segClearBad(c,t.l,t.net,t.w,null,skip)){mauvais=true;break;}
    }
    if(mauvais)bad.add(t);
  }
  return bad;
}
/* Le même verdict pour les VIAS que le geste emmène. Ils ne s'y trouvaient pas :
   `moveClearBad` ne parcourait que des pistes, et un via tiré à la main entrait
   donc dans le cuivre du voisin — ou dans un autre via — sans qu'un seul
   avertissement ne se lève. La pose, elle, refusait déjà ; le glissement
   contournait le contrôle par la porte de derrière, et c'est de loin le geste le
   plus courant pour placer un via de masse à l'endroit voulu.
   La raison est gardée avec le fautif : c'est elle que le bandeau montrera, et
   elle est déjà écrite en clair par `viaObstacle`. */
function moveViaBad(list,was,skip){
  const bad=new Map();
  if(!S.avoid)return bad;
  for(const v of list){
    if(was&&was.has(v))continue;
    const gene=viaObstacle(v,null,skip);
    if(gene)bad.set(v,gene);
  }
  return bad;
}
/* Tout le cuivre qu'un geste peut réécrire : la sélection étendue, les
   articulations et les coudes qu'elles replient. */
function movedTracks(){
  const set=new Set();
  for(const o of drag.trk||[])set.add(o.t);
  if(drag.follow)for(const t of drag.follow.own)set.add(t);
  for(const j of drag.joints||[]){
    for(const o of j.ends)set.add(o.t);
    for(const w of (j.slide?j.slide.walls:[]))
      if(w.near)for(const o of w.near)set.add(o.t);
  }
  return set;
}
function routeTarget(x,y){
  const l=S.route?S.route.layer:S.active;
  const net=S.route?S.route.net:"";
  const m=magnet(x,y,l);
  // une pastille du bon net est une arrivée légitime : on ne la repousse pas
  if(m&&(!net||!m.net||m.net===net)){
    const off=m.pad&&S.padOff?padOffPoint(m.obj,l,x,y,S.route?S.route.pt:null):null;
    if(off){S.hover=off;return Object.assign({},m,off,{off:true});}
    S.hover={x:m.x,y:m.y,quoi:m.pad?"centre":m.via?"via":"bout"};return m;
  }
  // le point de départ sert d'ancre : depuis un centre de pastille hors grille,
  // le quadrillage seul ferait sortir la piste de travers dès le premier segment
  const a=S.route?S.route.pt:null;
  const c=trackBody(x,y,l,net,a);
  if(c){S.hover={x:c.x,y:c.y,quoi:c.quoi};return c;}
  S.hover=null;
  // un via attendu au bout du curseur tient plus de place que la piste qui l'amène
  const w=S.route?(S.route.viaNext?(S.route.viaTaille?S.route.viaTaille.d:classOf(net).via):S.route.w):defaultWidth(net,l);
  // l'axe d'un objet voisin passe avant le nœud de grille (56-accrochage.js)
  const g=accrocheAxes({x:snapXn(x,a?a.x:null),y:snapYn(y,a?a.y:null)},x,y,l);
  const p=pushClear(g,l,net,w);
  return {x:p.x,y:p.y,net:null,pushed:p.pushed};
}
function startRoute(x,y,exact){
  const t=exact?{x:r3(x),y:r3(y),
                 net:(netAtPoint(x,y,S.active)||{}).net||""}:routeTarget(x,y);
  const net=t.net||"";
  /* `snap` : l'état de la carte avant le geste. Le shove déplace du cuivre dès
     le premier clic ; sans cet instantané, ni l'abandon ni le Ctrl+Z ne
     sauraient le remettre en place. */
  S.route={layer:S.active,net,w:defaultWidth(net,S.active),
           pt:{x:t.x,y:t.y},dep:{x:t.x,y:t.y,l:S.active},
           done:[],vias:[],preview:[],flip:false,bad:false,pushed:false,
           shove:null,shoved:false,snap:serialize()};
  if(net)buildList();
  /* Un départ qui n'accroche rien donne une piste SANS NET, et une piste sans
     net n'est reliée à personne : le chevelu la compte toujours comme non
     routée, l'anti-collision se tait — un net vide n'a pas d'isolation à
     défendre — et le DRC en fait trois défauts après coup. On visait la
     pastille et on l'a manquée de peu : l'aimant ne porte que sur quelques
     pixels d'écran, et le cuivre posé passe alors À CÔTÉ de la pastille au lieu
     d'entrer dedans. C'était silencieux ; ça se dit maintenant, au moment où
     c'est encore rattrapable d'un Échap. */
  if(!net){
    hint("Départ sur rien : cette piste n'aura aucun net, et ne reliera donc "+
         "rien. Échap pour reprendre — visez le cuivre de la pastille, du via "+
         "ou de la piste à prolonger.");
    return;
  }
  hint("Clic pour poser un coude · « / » bascule la posture du coude · V : un via au bout du "+
       "curseur, posé au clic · F finit le tracé · touches 1-9, 0, Page ↑/↓ : couche · Échap termine.");
}
/* L'aimant angulaire ne joue qu'en l'air. Une arrivée ancrée — pastille, via,
   bout de piste — se pose au point exact : déplacer l'arrivée de quelques
   centièmes pour effacer un décrochement raterait le centre visé, et la liaison
   avec elle. Le décrochement qui subsiste au pied d'une pastille hors grille,
   c'est le contrôle DRC qui le dit, après coup. */
function routeJog(R,t){
  return (t&&(t.obj||t.net))?0:jogGrille(R.w);
}
/* Sous le curseur, l'aimant angulaire ne dépasse jamais le pas de grille : en
   grille fine (0,1 mm sous une piste de 0,4), il avalait trois nœuds de part et
   d'autre de chaque rail et l'arrivée ne tombait plus sur le nœud visé. Tout
   nœud est maintenant atteignable ; seul le reliquat d'une ancre hors grille
   (centre de pastille), plus court qu'un pas, est encore écrasé. */
function jogGrille(w){
  return S.grid>0?Math.min(minJog(w),S.grid-1e-6):minJog(w);
}
/* ==========================================================================
   Le trajet d'un clic
   --------------------------------------------------------------------------
   Le coude à 45° du clic donne la route directe. Si elle est libre, c'est
   celle-là, et il n'y a rien à décider. Sinon la règle en vigueur
   (`S.rule.route`) dit quoi faire :

     « shove » on demande au cuivre gênant de s'écarter (`pnsShove`). En cas
               d'échec — un couloir sans issue, une pastille des deux côtés —
               on se rabat sur le contournement, puis sur le signalement ;
     « walk »  on se faufile seulement (`pnsWalkaround`) ;
     « mark »  on ne tente rien : le trajet fautif s'affiche et refuse de se
               poser. C'est l'ancienne conduite de l'éditeur.

   Le résultat du shove n'est pas appliqué ici : il voyage dans `R.shove`
   jusqu'au clic, et c'est `stepRoute` qui le verse. Tant que la souris bouge,
   ce n'est qu'un aperçu — que le rendu dessine, pour qu'on voie le cuivre
   s'écarter avant de s'engager.
   ========================================================================== */
/* L'arrivée entre dans l'axe de sa pastille. Le coude d'avant est tombé sur la
   grille, le centre de la pastille rarement : la piste longerait l'axe de quelques
   dixièmes, puis y rentrerait par un décrochement plus court qu'elle, au pied de
   la pastille. Le départ, lui, garde son axe (`snapNear`) : d'où un tracé qui
   dépend du sens. C'est le travail de `smartPadsSingle` dans KiCad ; ici il suffit
   de faire glisser ce coude sur sa propre direction jusqu'à l'axe. Rend le coude
   déplacé, ou null s'il n'y a rien à faire ou que ça ne passe pas. */
function routeRetouche(R,t){
  const m=cornerMode();
  if(m==="free"||!t||!(t.obj||t.net)||t.off||t.jog!=null||!R.done.length)return null;
  const a=R.pt, p=R.done[R.done.length-1];
  if(isArc(p)||p.l!==R.layer||viaAt(R.layer,a.x,a.y))return null;
  const dx=t.x-a.x, dy=t.y-a.y, adx=Math.abs(dx), ady=Math.abs(dy);
  const seuil=minJog(R.w), d=Math.min(adx,ady), s=Math.abs(adx-ady);
  let v=null;
  if(d>1e-9&&d<seuil)v=adx<ady?{x:0,y:Math.sign(dy)}:{x:Math.sign(dx),y:0};
  else if(m!=="90"&&s>1e-9&&s<seuil)v={x:Math.sign(dx),y:Math.sign(dy)};
  if(!v)return null;
  // le coude reste sur la droite du segment d'avant, et l'arrivée sur la droite `v`
  const u={x:p.x2-p.x1,y:p.y2-p.y1}, c=u.x*v.y-u.y*v.x;
  if(Math.abs(c)<1e-9)return null;                 // même direction : le coude n'y peut rien
  const k=((t.x-p.x1)*v.y-(t.y-p.y1)*v.x)/c;
  const q={x:r3(p.x1+u.x*k),y:r3(p.y1+u.y*k)};
  if(k<=0||dist(p.x1,p.y1,q.x,q.y)<seuil)return null;   // le segment d'avant y passerait entier
  if(dist(q.x,q.y,t.x,t.y)<1e-9||dist(q.x,q.y,a.x,a.y)>2*seuil)return null;
  if(S.avoid&&R.net){
    const skip=new Set();
    if(t.obj)skip.add(t.obj);
    const pts=[{x:p.x1,y:p.y1},q,{x:t.x,y:t.y}];
    if(pnsWorld().firstObstacle({l:R.layer,net:R.net,w:R.w,pts},skip))return null;
  }
  return q;
}
const ROUTE_DETOUR_MAX=2;       // rapport maximal d'un contournement au trajet direct, plus 2 mm
function routeSegsTo(R,t){
  const seg=s=>Object.assign({l:R.layer},s);
  // `jog` imposé : c'est la saisie au clavier qui décide, pas l'aimant angulaire
  const jog=(t&&t.jog!=null)?t.jog:routeJog(R,t);
  const ret=routeRetouche(R,t);
  const direct=routeCorner(ret||R.pt,{x:t.x,y:t.y},routePosture(R,t),null,jog);
  if(!direct.length)return {segs:[],bad:false};
  if(!S.avoid||!R.net)return {segs:direct.map(seg),bad:false,retouche:ret};
  // la marge de bord, à la cote et par la fonction du DRC : un trajet qui y entre ne se pose pas
  const bord=r=>{
    if(r.segs.some(s=>!axePisteAuBord(s,S.rule.edge+R.w/2,R.net,R.layer))){r.bad=r.bord=true;delete r.shove;}
    return r;
  };
  const N=pnsWorld();
  // l'arrivée accrochée est une destination, pas un obstacle
  const skip=new Set();
  if(t&&t.obj)skip.add(t.obj);
  const line={l:R.layer,net:R.net,w:R.w,pts:pnsPts(direct)};
  if(!N.firstObstacle(line,skip))return bord({segs:direct.map(seg),bad:false,retouche:ret});
  const mode=routeMode();
  if(mode==="shove"){
    // les coudes déjà cliqués ne sont pas encore sur la carte : figés ici, le cuivre poussé ne les traverse pas
    const B=N.branch();
    for(const s of R.done)B.add(pnsItemSeg(s.l,R.net,s.w!=null?s.w:R.w,s.x1,s.y1,s.x2,s.y2,{locked:true}));
    const r=pnsShove(B,line,skip,Date.now());
    if(r.ok)
      return bord({segs:pnsSegs(r.pts).map(seg),bad:false,
                   contourne:pnsLen(r.pts)>pnsLen(line.pts)+1e-6,shove:r});
  }
  if(mode!=="mark"){
    const tour=pnsWalkaround(N,line,skip);
    /* Un tour plus de deux fois plus long que le trajet visé n'est pas un contournement :
       c'est le tour d'une longue piste, aller et retour le long d'elle. Mieux vaut dire
       que ça ne passe pas — un coude de plus, un via — que de poser 135 mm pour 27. */
    if(tour.ok&&pnsLen(tour.pts)<=ROUTE_DETOUR_MAX*pnsLen(line.pts)+2)
      return bord({segs:pnsSegs(tour.pts).map(seg),bad:false,contourne:true});
  }
  return {segs:direct.map(seg),bad:true};
}
/* L'aimant angulaire déplace l'arrivée sur la diagonale, à mi-chemin entre les
   deux axes : un demi-pas hors grille, puis une piste qui en repart de travers.
   Sous le curseur, on prend donc d'abord le nœud de cette diagonale. */
function routeDiagGrille(R,t){
  if(t.obj||t.net||t.pushed||!(S.grid>0))return;
  const m=cornerMode();
  if(m!=="45"&&m!=="arc")return;
  const dx=t.x-R.pt.x, dy=t.y-R.pt.y, adx=Math.abs(dx), ady=Math.abs(dy), s=Math.abs(adx-ady);
  if(adx<1e-9||ady<1e-9||s<1e-9||s>=jogGrille(R.w))return;
  const sx=Math.sign(dx), sy=Math.sign(dy);
  const L=Math.abs(snapX(R.pt.x+sx*(adx+ady)/2)-R.pt.x);
  t.x=r3(R.pt.x+sx*L);t.y=r3(R.pt.y+sy*L);
}
/* `siChange` (le mouvement du pointeur) : même cible accrochée et même état que
   la dernière fois, l'aperçu est déjà le bon — on rend false sans rien
   recalculer. Les autres appelants (clavier, couche, largeur) recalculent
   toujours. */
function updateRoute(x,y,siChange){
  const R=S.route;
  if(!R)return;
  const t=routeTarget(x,y);
  const cle=[t.x,t.y,t.net,!!t.pad,!!t.via,!!t.off,!!t.pushed,S.ver,R.layer,R.w,R.pt.x,R.pt.y,R.done.length,
             R.flip,!!R.viaNext,S.avoid,routeMode(),cornerMode(),S.grid,S.rule.edge].join("|");
  if(siChange&&R.cle===cle&&R.cleObj===(t.obj||null))return false;
  R.cle=cle;R.cleObj=t.obj||null;
  routeDiagGrille(R,t);
  const r=routeSegsTo(R,t);
  R.preview=r.segs;
  R.retouche=r.retouche||null;
  R.end=t;R.pushed=!!t.pushed;R.contourne=!!r.contourne;R.shove=r.shove||null;
  const last=R.preview[R.preview.length-1];
  if(last){R.end.x=last.x2;R.end.y=last.y2;}     // l'aimant a pu déplacer l'arrivée
  R.bad=r.bad;R.bord=!!r.bord;
  R.viaGene=R.viaNext&&!R.end.net?viaObstacle(routeViaVise(R)):"";
  return true;
}
/* Le via tel qu'il serait posé au bout de l'aperçu. */
function routeViaVise(R){
  const o=routeAutreCouche(R), e=R.end||R.pt;
  return mkVia(e.x,e.y,R.net,Math.min(R.layer,o),Math.max(R.layer,o));
}
function routeAutreCouche(R){return R.layer===S.pair[0]?S.pair[1]:S.pair[0];}
/* La touche V. Curseur sur le dernier point : le via se pose là, tout de suite.
   Ailleurs il s'attache au curseur, et le clic le pose au bout du segment. */
function routeViaCurseur(){
  const R=S.route;
  if(!R||S.cu<2)return;
  if(!R.preview.length){routeVia();return;}
  R.viaNext=!R.viaNext;
  updateRoute(S.mouse.x,S.mouse.y);
  hint(R.viaNext?"Via au bout du curseur : le clic le pose et change de couche. V pour y renoncer."
                :"Via retiré du curseur.");
}
/* Les pastilles du net qui restent à relier à l'îlot d'où part le tracé. */
function routeCibles(R){
  if(!R.net)return [];
  const c=conn();
  if(R.cibleVer===S.ver)return R.cibles;
  const {x,y,l}=R.dep, n=c.nets.get(R.net);
  let ile=null;
  for(const p of n?n.pads:[])
    if(p.layers.includes(l)&&padDist(x,y,padSurCouche(p.q,l)||p.q)<=0){ile=c.find(p.k);break;}
  if(ile===null)
    S.tracks.forEach((t,i)=>{if(ile===null&&t.l===l&&t.net===R.net&&trkDist(x,y,t)<=t.w/2)ile=c.find("T"+i+"a");});
  if(ile===null)
    S.vias.forEach((v,i)=>{if(ile===null&&v.net===R.net&&l>=v.a&&l<=v.b&&dist(x,y,v.x,v.y)<=v.d/2)ile=c.find("V"+i);});
  R.cibles=(n?n.pads:[]).filter(p=>c.find(p.k)!==ile);
  R.cibleVer=S.ver;
  return R.cibles;
}
/* La plus proche : le chevelu de l'aperçu la montre, la touche F y va. */
/* La jauge du tracé, près du curseur : ce qu'on pose, la longueur du net une fois posé, ce
   qu'il reste à vol d'oiseau jusqu'à la cible, et la longueur imposée s'il y en a une
   (contrainte du net, 30-contraintes.js) — rouge dès que le maximum est dépassé. */
function routeJauge(R,long,cible){
  const out={txt:fmt(long,2)+" mm",faute:false};
  if(!R.net||typeof cmMesures!=="function")return out;
  let m=null,r=null;
  try{m=cmMesures().get(R.net);r=cmRegleDe(R.net);}catch(_){}
  const net=(m?m.len:0)+long, a=R.end||R.pt;
  const reste=cible?dist(a.x,a.y,cible.q.x,cible.q.y):0;
  if(m&&m.len>0)out.txt+=" · net "+fmt(net,2);
  if(reste>0.01)out.txt+=" · reste ≈ "+fmt(reste,1);
  const lMin=r&&r.lMin?r.lMin.v:null, lMax=r&&r.lMax?r.lMax.v:null;
  if(lMin!=null||lMax!=null){
    out.txt+=" · cible "+(lMin!=null?fmt(lMin,1):"")+(lMin!=null&&lMax!=null?"–":lMin!=null?" min":"")+(lMax!=null?fmt(lMax,1)+(lMin==null?" max":""):"");
    out.faute=lMax!=null&&net+reste>lMax+1e-6;
  }
  return out;
}
function routeCible(R){
  const a=R.end||R.pt;
  let best=null,bd=Infinity;
  for(const p of routeCibles(R)){
    const d=dist(a.x,a.y,p.q.x,p.q.y);
    if(d<bd){bd=d;best=p;}
  }
  return best;
}
/* La touche F : du dernier point à la cible, par le chercheur de chemin puis le
   routeur, en contournement. Tout ou rien : un échec rend le tracé tel quel. */
function finirTrace(){
  const R=S.route;
  if(!R)return;
  const cible=routeCible(R);
  if(!cible){hint("Finir le tracé : "+(R.net?"ce net n'a plus rien à relier.":"ce tracé n'a pas de net."));return;}
  const nom=cible.fp.ref+"."+cible.q.n;
  const avant={done:R.done.slice(),pt:R.pt,layer:R.layer,w:R.w,vias:R.vias.slice()};
  R.viaNext=false;
  const regle=S.rule.route;
  S.rule.route="walk";
  try{
    // parti du centre d'une pastille, on la nomme : en point nu, le chercheur prenait son cuivre pour un obstacle
    let dep={x:R.pt.x,y:R.pt.y,couche:LECTURE_CAO.aides.nomCouchePcb(R.layer)};
    for(const f of S.fps)for(const q of padsWorld(f))
      if(q.net===R.net&&dist(q.x,q.y,R.pt.x,R.pt.y)<1e-6&&padCuLayers(f,q).includes(R.layer))dep=f.ref+"."+q.n;
    const c=cheminCommande({liaisons:[{depart:dep,
                                       arrivee:nom,largeur:R.w}]});
    if(!c.routes.length)throw routageRefus(c.resultats[0].raison);
    const arr=routagePoint(nom);
    routageMarche(c.routes[0].points.map(routagePoint).concat([arr]),R.w,R.pt,arr,R.net);
    hint("Tracé fini jusqu'à "+padDesig(cible.fp,cible.q)+".");
  }catch(err){
    if(!(err instanceof RoutageRefus))throw err;
    if(S.route===R){                               // sinon il a touché son net en chemin : il est posé
      for(const v of R.vias)if(avant.vias.indexOf(v)<0){const i=S.vias.indexOf(v);if(i>=0)S.vias.splice(i,1);}
      Object.assign(R,avant);
      R.preview=[];R.bad=false;
      setActive(R.layer);touch();
      hint("Finir le tracé : rien n'est posé — "+routagePropre(err.message));
    }
  }finally{S.rule.route=regle;}
  draw();
}
/* même chose qu'updateRoute, mais vers un point imposé : c'est la saisie au
   clavier qui décide, pas le curseur */
function routeToPoint(pt){
  const R=S.route;
  if(!R)return;
  const at=netAtPoint(pt.x,pt.y,R.layer);
  const t={x:pt.x,y:pt.y,net:(at||{}).net||null,pad:false,jog:at?0:minJog(R.w)};
  const r=routeSegsTo(R,t);
  R.cle=null;                       // aperçu imposé : le prochain mouvement recalcule
  R.preview=r.segs;
  R.retouche=null;
  const last=R.preview[R.preview.length-1];
  R.end={x:last?last.x2:pt.x,y:last?last.y2:pt.y,net:t.net,pad:false};
  R.pushed=false;R.contourne=!!r.contourne;R.shove=r.shove||null;
  R.bad=r.bad;R.bord=!!r.bord;
}
function stepRoute(){
  const R=S.route;
  if(!R)return;
  if(!R.preview.length){
    if(R.viaNext&&routeVia())R.viaNext=false;      // revenu sur le dernier point : le via se pose là
    return;
  }
  if(R.viaNext&&R.viaGene){
    hint("Via refusé : il passerait "+R.viaGene+". Décalez-le, ou V pour y renoncer.");
    return;
  }
  if(R.bad){
    hint(R.bord?"Ce trajet passe à moins de "+fmt(S.rule.edge,2)+" mm du bord de carte : écartez-le, ou coupez l'anti-collision pour forcer."
         :"Ce trajet passe sous l'isolation de "+fmt(classOf(R.net).clr,2)+
         " mm : contournez l'obstacle, ou coupez l'anti-collision pour forcer.");
    return;
  }
  /* Le cuivre que le shove a écarté se pose ici, en même temps que le trajet
     qui l'a poussé : l'aperçu devient la carte. */
  /* L'optimiseur ne nettoie que ce que le ROUTEUR a produit — un tour
     d'enveloppe, une poussée. Un coude posé au doigt est une intention, pas un
     détour : le raccourcir serait manger le clic de l'utilisateur. */
  const auto=!!R.contourne||!!R.shove;
  if(R.retouche&&R.done.length){
    const p=R.done[R.done.length-1];
    p.x2=R.retouche.x;p.y2=R.retouche.y;
    R.pt={x:p.x2,y:p.y2};
    R.retouche=null;
  }
  if(R.shove&&pnsApply(R.shove)){R.shoved=true;R.shove=null;refreshPanels();}
  const ajout=R.preview.length;
  for(const s of R.preview)R.done.push(s.w!=null?s:Object.assign({w:R.w},s));
  const last=R.preview[R.preview.length-1];
  R.pt={x:last.x2,y:last.y2};
  R.preview=[];
  /* Le coude qu'on vient de figer repasse à l'optimiseur : un tour d'enveloppe
     laisse des sommets dont plus rien ne justifie l'existence une fois
     l'obstacle passé. C'est ce qui donne au tracé son allure finie. */
  if(auto)routeOptimizeTail(R,ajout);
  R.flip=false;                  // la bascule ne valait que pour ce coude
  if(R.end) {
    if (R.end.via && !R.end.net && R.net && R.end.obj) {
      R.end.obj.net = R.net;
      R.end.net = R.net;
    }
    if (R.end.net && (!R.net || R.end.net === R.net)) { if(!R.net)R.net=R.end.net; commitRoute(); }   // parti du vide : le net de l'arrivée
  }
  if(S.route===R&&R.viaNext){R.viaNext=false;routeVia();}
}
function routeVia(){
  const R=S.route;
  if(!R||S.cu<2)return false;
  const other=routeAutreCouche(R);
  /* Le via refusé ne fait pas changer de couche : sans ce garde-fou la piste
     repartait sur l'autre face sans rien pour l'y amener. */
  if(!placeVia(R.pt.x,R.pt.y,R.net,Math.min(R.layer,other),Math.max(R.layer,other),true))return false;
  R.layer=other;S.active=other;
  buildTabs();buildLayers();refreshPanels();
  // « Via au bout du curseur… » restait affiché après la pose, et même après la fin du tracé
  hint("Via posé : le tracé continue sur "+cuId(other,S.cu)+".");
  return true;
}
function routeToLayer(i){
  const R=S.route;
  if(!R){setActive(i);return;}
  if(i===R.layer)return;
  if(!placeVia(R.pt.x,R.pt.y,R.net,Math.min(R.layer,i),Math.max(R.layer,i),true))return;
  R.layer=i;setActive(i);
  /* la couche change, la largeur de la classe aussi (classWidth) : chaque
     tronçon garde celle de sa couche */
  R.w=defaultWidth(R.net,i);
}
/* Le via tel qu'il sera posé : diamètre et perçage de la classe du net, plage de
   couches ramenée à la carte entière quand elle est dégénérée. Séparé de la
   pose pour que l'anti-collision puisse le juger AVANT qu'il existe. */
function mkVia(x,y,net,a,b){
  const cl=classOf(net||"");
  const v={x:r3(x),y:r3(y),d:cl.via,drill:viaDrill(cl),
           a:a==null?0:a,b:b==null?S.cu-1:b,net:net||""};
  // Maj+V en plein tracé : la taille choisie remplace celle de la classe (46-edition.js)
  const vt=S.route&&S.route.viaTaille;
  if(vt){v.d=vt.d;v.drill=vt.drill;}
  if(v.a===v.b){v.a=0;v.b=S.cu-1;}
  return v;
}
/* ==========================================================================
   L'anti-collision, pour un via
   --------------------------------------------------------------------------
   Le trajet d'une piste ne dit rien de la rondelle qu'on pose au bout. Un via
   est plus large que la piste qui l'amène — 0,8 mm contre 0,3 — et il traverse
   TOUTES les couches de sa plage, où d'autre cuivre passe peut-être. Un passage
   libre pour la piste ne l'est donc pas pour son via, et jusqu'ici rien ne le
   disait : la touche V posait le cuivre par-dessus le voisin, et il fallait
   attendre le contrôle DRC pour l'apprendre.

   DEUX règles, et non une, car elles ne disent pas la même chose :

     · l'**isolation**, entre nets DIFFÉRENTS seulement — deux cuivres déjà
       reliés n'ont rien à tenir l'un vis-à-vis de l'autre. C'est ce que le
       monde du routeur mesure, avec `pnsPairGap`, exactement comme le DRC ;
     · le **trou à trou**, qui ne regarde AUCUN net. Deux perçages qui se
       rejoignent ne font pas deux vias : ils font un seul trou déchiré, que le
       foret casse. C'est vrai de deux vias de masse comme de deux nets
       étrangers, et c'est la règle qui manquait — l'isolation, en s'annulant
       d'office au sein d'un net, laissait passer deux vias l'un dans l'autre.

   Chacune rend sa gêne en clair, ou "" quand la place est libre.
   ========================================================================== */
function viaIsole(v,nets,skip){
  /* Une piste sans net ne se fait pas juger (`routePush`, `segClearBad`) : c'est
     du cuivre libre, dessiné exprès, et le programme n'a pas à en décider. Un
     via sans net, lui, n'est pas un dessin : c'est un via dont le net n'a pas
     été reconnu — l'outil « Via » cliqué à côté du cuivre en pose un à chaque
     fois. L'exempter revenait à laisser poser un via en plein milieu d'une
     piste étrangère sans un mot, ce qui n'est jamais ce qu'on voulait. Il se
     juge donc comme les autres, à l'isolation de la classe par défaut, que
     `clrK` rend déjà pour un net vide. */
  const probe=pnsItemVia(v);
  /* Les deux nets d'une paire différentielle ne se gênent pas l'un l'autre :
     leur écartement, c'est l'éventail qui le tient, et il le tient au plus
     juste. Sans cette réunion le second via de la paire se verrait refuser par
     le premier. */
  if(nets)probe.nets=nets;
  let pire=null;
  for(const it of pnsWorld().colliding(probe,skip)){
    const g=pnsPairGap(probe,it);
    if(!pire||g<pire.g)pire={it:it,g:g};
  }
  if(!pire)return "";
  const it=pire.it;
  if(it.zone)return "dans la "+it.src.nom+", ou sous son isolement";
  if(it.ko)return "dans le keep-out « "+it.src.nom+" »";       // 50-couches.js
  const quoi=it.k==="V"?("d'un via "+(it.net?"de "+it.net:"sans net")):
             it.npth?"d'un trou NPTH":
             it.k==="P"?("de la pastille "+padDesig(it.fp,it.src)):
                        ("de la piste "+(it.net||"sans net"));
  return "à "+fmt(Math.max(0,pire.g),3)+" mm "+quoi+", l'isolation en exige "+
         fmt(pnsClr(it,v.net,"via"),3)+" mm";
}
/* Le trou à trou. La fenêtre d'interrogation se prend sur le CUIVRE du via,
   élargi de la règle : la rondelle d'un objet enveloppe toujours son perçage,
   donc deux trous à portée ont forcément leurs rondelles à portée. Rien ne peut
   échapper à cette fenêtre, et elle reste petite. */
function viaTrou(v,skip){
  if(!(v.drill>0))return "";
  const h=holeClr(), r=v.d/2+h;
  let pire=null;
  for(const it of pnsWorld().query(v.a,v.b,v.x-r,v.y-r,v.x+r,v.y+r)){
    /* On interroge l'index en direct, sans passer par `colliding` : le tri de
       ce qu'un geste emmène est donc à refaire ici, à l'identique. */
    if(skip&&(skip.has(it)||(it.src&&skip.has(it.src))||(it.fp&&skip.has(it.fp))))continue;
    let d=0,cx=0,cy=0,qui="";
    // micro-vias empilés ou décalés (01-core.js, `viaEmpilable`) : seul le recouvrement partiel gêne, comme au DRC
    const pile=it.k==="V"&&viaEmpilable(v,it.v);
    if(it.k==="V"){d=it.v.drill;cx=it.v.x;cy=it.v.y;
      qui="d'un autre via"+(it.net?" ("+it.net+")":"");}
    else if(it.npth){d=it.src.d;qui="d'un trou NPTH";}
    else if(it.k==="P"&&it.q.drill>0){d=it.q.drill;cx=it.q.x;cy=it.q.y;
      qui="du perçage de "+padDesig(it.fp,it.src);}
    else continue;
    /* un trou NPTH (rond ou fente) se mesure sur son axe */
    const ax=it.npth?axePercage(it.src):null;
    const e=(ax?segDist(v.x,v.y,ax.x1,ax.y1,ax.x2,ax.y2):dist(v.x,v.y,cx,cy))-v.drill/2-d/2;
    if(e>=h-1e-6)continue;
    if(pile&&(dist(v.x,v.y,cx,cy)<=1e-6||e>=-1e-6))continue;
    if(!pire||e<pire.e)pire={e:e,qui:qui};
  }
  if(!pire)return "";
  return "à "+fmt(Math.max(0,pire.e),3)+" mm de trou à trou "+pire.qui+
         ", la règle en exige "+fmt(h,3)+" mm";
}
/* Les deux vias d'une même paire différentielle. `viaIsole` ne peut pas s'en
   charger : il mesure à `clrK`, qui rend entre deux nets appariés l'écart
   serré de la règle de paire — celui des PISTES. Sur deux vias c'est
   l'isolation ordinaire qui vaut, et `dpViaGap` dit pourquoi. Cette cote-là est
   aussi celle que le contrôle applique (`dpDrc`) : le geste et le contrôle ne
   peuvent pas juger différemment. */
function viaPaire(v,skip){
  const pair=v.net?dpOfNet(v.net):null;
  if(!pair)return "";
  const jumeau=pair.p===v.net?pair.n:pair.p;
  const g=dpViaGap(pair), r=v.d/2+g;
  let pire=null;
  for(const it of pnsWorld().query(v.a,v.b,v.x-r,v.y-r,v.x+r,v.y+r)){
    if(it.k!=="V"||it.net!==jumeau)continue;
    if(skip&&(skip.has(it)||(it.src&&skip.has(it.src))))continue;
    const e=dist(v.x,v.y,it.v.x,it.v.y)-v.d/2-it.v.d/2;
    if(e>=g-1e-6)continue;
    if(!pire||e<pire.e)pire={e:e};
  }
  if(!pire)return "";
  return "à "+fmt(Math.max(0,pire.e),3)+" mm du via de "+jumeau+
         ", l'isolation en exige "+fmt(g,3)+" mm";
}
function viaObstacle(v,nets,skip){
  if(!S.avoid)return "";
  // le bord de carte en dernier, à la cote du DRC et de `viaEssai` (48-vias.js)
  return viaIsole(v,nets,skip)||viaPaire(v,skip)||viaTrou(v,skip)||
         (inBoard(v.x,v.y,S.rule.edge+v.d/2)?"":"à moins de "+fmt(S.rule.edge,2)+" mm du bord de carte");
}
function placeVia(x,y,net,a,b,inRoute,nets){
  if(S.cu<2){hint("Une seule couche de cuivre : un via n'aurait rien à relier.");return null;}
  const v=mkVia(x,y,net,a,b);
  const gene=viaObstacle(v,nets);
  if(gene){
    hint("Via refusé : il passerait "+gene+". Décalez-le, ou coupez "+
         "l'anti-collision pour forcer.");
    return null;
  }
  if(!inRoute)push();
  S.vias.push(v);
  if(S.route)S.route.vias.push(v);
  touch();
  return v;
}
/* Deux segments bout à bout dans le même axe ne font qu'une ligne droite : la
   coupure ne veut rien dire. Le routeur pose pourtant un segment par clic — et
   route45 en pose deux, la portion droite puis la diagonale. Suivre une même
   direction sur trois clics laissait donc trois morceaux là où l'œil, le
   fichier et le DRC ne voient qu'un trait.
   `sameLine` reconnaît la suite d'une ligne : même couche, bout à bout, même
   direction — et rien au coude qui justifie de garder la césure. Un via en est
   une : il ancre le changement de couche, et on doit pouvoir le tirer. */
function sameLine(a,b){
  if(a.l!==b.l||isArc(a)||isArc(b))return false;
  if(Math.abs(a.x2-b.x1)>1e-9||Math.abs(a.y2-b.y1)>1e-9)return false;
  const u={x:a.x2-a.x1,y:a.y2-a.y1}, v={x:b.x2-b.x1,y:b.y2-b.y1};
  if(Math.abs(crossN(u,v))>1e-6)return false;       // pas le même axe
  if(u.x*v.x+u.y*v.y<=0)return false;               // repli sur soi : ce n'est pas une suite
  return !viaAt(a.l,a.x2,a.y2);
}
/* ==========================================================================
   L'accrochage décalé (« smart pads » de KiCad)
   --------------------------------------------------------------------------
   Le routeur mène la piste au centre de la pastille. Sur une pastille longue,
   abordée de biais, le dernier segment y entre déjà franchement, puis un petit
   coude va chercher le centre : du cuivre pour rien. Au dépôt, si un segment
   plus tôt entre dans la pastille d'arrivée assez pour que le bout rond de la
   piste y tienne entier (une demi-largeur de profondeur), la piste s'arrête là
   et les segments d'après tombent. Même chose au départ. On ne fait que
   retirer du cuivre déjà jugé par le routeur : aucune isolation ne peut s'en
   trouver plus courte. Une entrée droite vers le centre ne change pas.
   shortcut: appliqué au dépôt seulement, l'aperçu du tracé montre encore le
   coude ; le faire dans `updateRoute` si l'écart gêne à l'œil.
   ========================================================================== */
function smartPadsTrim(segs,net,w){
  if(!(S.rule&&S.rule.smartPads)||!net||segs.length<2)return segs;
  const prof=(f,q,l,x,y)=>{const s=padSurCouche(q,l);return s?-padDist(x,y,s):-1;};
  // L orienté vers la pastille : elle est au bout du dernier segment
  const bout=L=>{
    const der=L[L.length-1];
    if(isArc(der))return null;
    const l=der.l;
    let pad=null;
    for(const f of S.fps)for(const q of padsWorld(f))
      if(q.net===net&&dist(q.x,q.y,der.x2,der.y2)<=EPS_J&&padCuLayers(f,q).includes(l))pad={f,q};
    if(!pad)return null;
    let k0=L.length-1;
    while(k0>0&&L[k0-1].l===l&&!isArc(L[k0-1]))k0--;
    for(let i=k0;i<L.length-1;i++){              // il faut qu'au moins un segment tombe
      const s=L[i], len=dist(s.x1,s.y1,s.x2,s.y2), demi=(s.w!=null?s.w:w)/2;
      if(len<1e-9)continue;
      if(prof(pad.f,pad.q,l,s.x1,s.y1)>=0)return null;
      const n=Math.ceil(len/0.01);
      for(let j=1;j<=n;j++){
        const x=s.x1+(s.x2-s.x1)*j/n, y=s.y1+(s.y2-s.y1)*j/n;
        if(prof(pad.f,pad.q,l,x,y)>=demi-1e-6)
          return L.slice(0,i).concat([Object.assign({},s,{x2:r3(x),y2:r3(y)})]);
      }
    }
    return null;
  };
  const inv=L=>L.slice().reverse().map(s=>Object.assign({},s,{x1:s.x2,y1:s.y2,x2:s.x1,y2:s.y1}));
  let out=bout(segs)||segs;
  if(out.length>=2){const d=bout(inv(out));if(d)out=inv(d);}
  return out;
}
function commitRoute(){
  const R=S.route;
  S.route=null;S.guides=[];
  if(!R)return;
  // un via posé en plein tracé (touche V, puis Échap) est un geste : il lui faut son étape
  if(!R.done.length&&!R.shoved&&!(R.vias&&R.vias.length)){touch();draw();return;}
  pushSnap(R.snap);
  R.done=smartPadsTrim(R.done,R.net,R.w);
  let prev=null;
  const posed=[];
  for(const s of R.done){
    const t={l:s.l,net:R.net,w:s.w!=null?s.w:R.w,x1:r3(s.x1),y1:r3(s.y1),x2:r3(s.x2),y2:r3(s.y2)};
    // l'arrondi au micron peut avaler un segment : rien à poser, et un segment
    // de longueur nulle salit le .json comme le Gerber
    if(t.x1===t.x2&&t.y1===t.y2)continue;
    if(prev&&sameLine(prev,t)){prev.x2=t.x2;prev.y2=t.y2;continue;}
    // l'exact retour du segment d'avant (reclic sur le départ) : deux cuivres superposés, on retire les deux
    if(prev&&!isArc(prev)&&t.l===prev.l&&t.x1===prev.x2&&t.y1===prev.y2&&t.x2===prev.x1&&t.y2===prev.y1){
      S.tracks.pop();posed.pop();prev=posed[posed.length-1]||null;continue;
    }
    S.tracks.push(t);prev=t;posed.push(t);
  }
  const otes=bouclesRetirer(posed,R.net);
  chamferPosed(posed);
  touch();refreshPanels();draw();
  if(otes)hint("Ancien trajet retiré : "+otes+" segment(s) que le nouveau tracé remplace (boucle) — Ctrl+Z rend l'ancien, "+
               "la règle « Supprimer les boucles » se coupe dans Règles de tracé.");
}
/* ==========================================================================
   La suppression des boucles (Altium « Automatically remove loops », KiCad)
   --------------------------------------------------------------------------
   Retracer un chemin entre deux points d'un même cuivre laisse l'ancien en
   double. Au dépôt, si les deux bouts du tracé tombent sur du cuivre déjà posé
   du net, sur la même couche, on retire l'ancien chemin qui les joignait —
   pourvu qu'il ne tienne rien d'autre : ni pastille, ni via, ni embranchement
   entre les deux. Rend le nombre de segments retirés.
   shortcut: une seule couche, sans via dans le nouveau tracé ; à étendre si l'on
   retrace souvent à travers un changement de couche.
   ========================================================================== */
function bouclesRetirer(posed,net){
  if(!(S.rule&&S.rule.boucles)||!net||!posed.length)return 0;
  const l=posed[0].l, der=posed[posed.length-1];
  if(posed.some(t=>t.l!==l))return 0;
  const A={x:posed[0].x1,y:posed[0].y1}, B={x:der.x2,y:der.y2};
  if(dist(A.x,A.y,B.x,B.y)<1e-6)return 0;
  const neuf=new Set(posed);
  const vieux=()=>S.tracks.filter(t=>t.l===l&&t.net===net&&!neuf.has(t)&&!t.locked&&!t.texte);
  const touche=P=>vieux().some(t=>trkDist(P.x,P.y,t)<1e-6);
  if(!touche(A)||!touche(B))return 0;
  // un bout posé au milieu d'une vieille piste la coupe là : le chemin se lit de bout en bout
  for(const P of [A,B])
    for(const t of vieux()){
      if(isArc(t)||dist(P.x,P.y,t.x1,t.y1)<1e-6||dist(P.x,P.y,t.x2,t.y2)<1e-6)continue;
      if(segDist(P.x,P.y,t.x1,t.y1,t.x2,t.y2)<1e-6){splitTrack(t,{x:P.x,y:P.y});break;}
    }
  const cle=(x,y)=>r3(x)+"|"+r3(y), V=vieux(), adj=new Map();
  for(const t of V)for(const [x,y] of [[t.x1,t.y1],[t.x2,t.y2]]){
    const k=cle(x,y);if(!adj.has(k))adj.set(k,[]);adj.get(k).push(t);
  }
  const kA=cle(A.x,A.y), kB=cle(B.x,B.y);
  for(const t0 of adj.get(kA)||[]){
    const chaine=[t0];
    let cur=t0, k=kA;
    for(let g=0;g<V.length;g++){
      const k1=cle(cur.x1,cur.y1), kn=k1===k?cle(cur.x2,cur.y2):k1;      // l'autre bout
      if(kn===kB){
        /* Ce que les nœuds ne montrent pas : une branche verrouillée, un T, un via ou une
           pastille posés sur le corps d'un segment. L'ancien trajet les tient : il reste. */
        const tenu=(x,y,r)=>dist(x,y,A.x,A.y)>r&&dist(x,y,B.x,B.y)>r&&chaine.some(c=>trkDist(x,y,c)<=c.w/2);
        if(S.tracks.some(t=>t.l===l&&t.net===net&&!neuf.has(t)&&!chaine.includes(t)&&
                            (tenu(t.x1,t.y1,t.w/2)||tenu(t.x2,t.y2,t.w/2)))||
           S.vias.some(v=>l>=v.a&&l<=v.b&&tenu(v.x,v.y,v.d/2))||
           S.fps.some(f=>padsWorld(f).some(q=>{
             const s=padCuLayers(f,q).includes(l)&&padSurCouche(q,l);
             return s&&padDist(A.x,A.y,s)>0&&padDist(B.x,B.y,s)>0&&tenu(q.x,q.y,0);
           })))break;
        S.tracks=S.tracks.filter(t=>!chaine.includes(t));
        for(const t of chaine)S.sel.tracks.delete(t);
        return chaine.length;
      }
      const [x,y]=kn.split("|").map(Number), vois=adj.get(kn)||[];
      // rien d'autre ne doit tenir à ce point : ni embranchement, ni pastille, ni via
      if(vois.length!==2||padAt(l,x,y)||viaAt(l,x,y))break;
      cur=vois[0]===cur?vois[1]:vois[0];
      if(chaine.includes(cur))break;
      chaine.push(cur);k=kn;
    }
  }
  return 0;
}
/* ==========================================================================
   L'angle droit que le routeur laissait derrière lui
   --------------------------------------------------------------------------
   `routeCorner` ne connaît que sa propre jambe : celle du clic en cours. Un
   clic franchement horizontal ne pose qu'un segment, un clic franchement
   vertical de même — et les deux mis bout à bout font un angle droit franc, en
   plein dans la règle « 45 » qui dit le L chanfreiné. C'est l'angle que la
   touche D sert à rattraper à la main ; il n'y a pas de raison de le poser.
   On le rattrape au dépôt, sur les coudes que le trajet vient de former — y
   compris celui de son départ, là où il rejoint le cuivre déjà en place.
   `mitreAt` refuse de lui-même ce qui ne s'y prête pas : une pastille ou un via
   au coude, deux largeurs différentes, un chanfrein plus court que la piste. Le
   coude reste alors tel quel, et c'est au contrôle DRC de le dire.
   Le chanfrein posé ici est **borné** (`MITRE_AUTO`) : il casse l'angle sans
   déplacer le coude. Maximal, il aurait remplacé les deux jambes par la plus
   grande diagonale possible — et le clic qui avait posé ce coude aurait
   disparu. C'est la touche D qui donne le chanfrein maximal, sur demande.
   Le chanfrein coupe l'intérieur du coude, et ce qui s'y trouve peut en être
   approché : `mitreAt` le raccourcit jusqu'à ce que l'isolation tienne (essai
   du 21/10/2026 : U3.2 prise dans le coude de U3.1 → U3.3). La sélection, elle, n'a rien à voir avec un dépôt : on la remet comme on
   l'a trouvée, `mitreAt` ayant l'habitude d'y ranger ce qu'il chanfreine.
   Le glissement passe par la même porte, au relâchement — voir
   `pruneAfterDrag`. « Posé » s'y lit donc « ce que le geste vient d'écrire ».
   En règle « arrondi », la même porte pose un arc tangent à chaque coude, les
   45° du routeur compris, au même rayon borné (`MITRE_AUTO` largeurs). */
function chamferPosed(posed){
  const m=cornerMode();
  if((m!=="45"&&m!=="arc")||!posed.length)return;
  const keep=[...S.sel.tracks];
  const seen=new Set(), pts=[];
  for(const t of posed)
    for(const en of [1,2]){
      const x=en===1?t.x1:t.x2, y=en===1?t.y1:t.y2, k=anchorKey(t.l,x,y);
      if(seen.has(k))continue;
      seen.add(k);pts.push({l:t.l,x,y});
    }
  for(const p of pts)mitreAt(p.l,p.x,p.y,false,MITRE_AUTO,m==="arc");
  S.sel.tracks.clear();
  for(const t of keep)if(S.tracks.indexOf(t)>=0)S.sel.tracks.add(t);
}
function cancelRoute(){
  const R=S.route;
  if(!R)return;
  S.route=null;
  /* Le shove a déjà écarté du cuivre : abandonner le tracé doit le remettre où
     il était. On repart de l'instantané du départ — une poussée s'étant
     propagée de proche en proche, c'est le seul retour sûr. */
  if(R.shoved&&R.snap){loadDoc(JSON.parse(R.snap),true);return;}
  for(const v of R.vias){const i=S.vias.indexOf(v);if(i>=0)S.vias.splice(i,1);}
  touch();draw();
}
function backRoute(){
  const R=S.route;
  if(!R||!R.done.length)return;
  const s=R.done.pop();
  R.pt={x:s.x1,y:s.y1};
  if(R.layer!==s.l){
    // on repasse sous le changement de couche : son via repart avec lui, comme dans `dpBack`
    for(const v of R.vias.filter(v=>v.x===r3(s.x2)&&v.y===r3(s.y2))){
      R.vias.splice(R.vias.indexOf(v),1);
      const i=S.vias.indexOf(v);if(i>=0)S.vias.splice(i,1);
    }
    touch();
    R.layer=s.l;setActive(s.l);
  }
  if(s.w!=null)R.w=s.w;
  draw();
}

/* ==========================================================================
   Zones de cuivre : saisie point par point, fermeture sur le premier point
   ========================================================================== */
function zoneClick(x,y,exact){
  const Z=S.zoneDraft;
  const p=exact?{x:r3(x),y:r3(y)}:{x:snapX(x),y:snapY(y)};
  if(!Z){
    S.zoneDraft={l:S.active,pts:[p],cur:null};
    hint("Clic pour chaque sommet · retour sur le premier point (ou Entrée) pour fermer · Retour arrière annule le dernier · Échap abandonne.");
    return;
  }
  if(Z.pts.length>=3&&dist(p.x,p.y,Z.pts[0].x,Z.pts[0].y)<=px(9)){closeZone();return;}
  const last=Z.pts[Z.pts.length-1];
  if(dist(p.x,p.y,last.x,last.y)<1e-6)return;
  Z.pts.push(p);
}
function zoneMove(x,y,ortho){
  const Z=S.zoneDraft;
  if(!Z)return;
  let p={x:snapX(x),y:snapY(y)};
  if(ortho&&Z.pts.length){        // Maj : contrainte à 45°, comme pour les pistes
    const a=Z.pts[Z.pts.length-1];
    const dx=p.x-a.x, dy=p.y-a.y;
    if(Math.abs(Math.abs(dx)-Math.abs(dy))<Math.min(Math.abs(dx),Math.abs(dy)))
      p={x:a.x+Math.sign(dx)*Math.min(Math.abs(dx),Math.abs(dy)),
         y:a.y+Math.sign(dy)*Math.min(Math.abs(dx),Math.abs(dy))};
    else if(Math.abs(dx)>Math.abs(dy))p={x:p.x,y:a.y};
    else p={x:a.x,y:p.y};
  }
  const first=Z.pts[0];
  if(Z.pts.length>=3&&dist(p.x,p.y,first.x,first.y)<=px(9))p={x:first.x,y:first.y};
  Z.cur=p;
}
function askZoneNet(def, Z, isFullBoard){
  const d = document.createElement("dialog");
  d.style.cssText = "padding:20px; background:var(--bg-pnl,#1b1d24); color:var(--txt,#a9b2c3); border:1px solid var(--border,#2e323e); border-radius:4px; max-width:320px; font-family:sans-serif; font-size:13px; box-shadow: 0 4px 10px rgba(0,0,0,0.5);";
  
  const t = document.createElement("div");
  t.style.cssText = "margin-bottom:15px; font-weight:600; color:#fff;";
  t.textContent = isFullBoard ? "Net du plan pleine carte :" : "Net de la zone de cuivre :";
  d.appendChild(t);
  
  const sel = document.createElement("select");
  sel.style.cssText = "width:100%; margin-bottom:20px; padding:6px; background:var(--bg,#0f1115); color:#fff; border:1px solid var(--border,#2e323e); border-radius:2px;";
  
  const opt0 = document.createElement("option");
  opt0.value = ""; opt0.textContent = "— aucun (cuivre isolé) —";
  sel.appendChild(opt0);
  
  netTable().forEach(n=>{
    const opt = document.createElement("option");
    opt.value = n.name; opt.textContent = n.name;
    if(n.name === def) opt.selected = true;
    sel.appendChild(opt);
  });
  d.appendChild(sel);
  
  const row = document.createElement("div");
  row.style.cssText = "display:flex; justify-content:flex-end; gap:10px;";
  
  const btnC = document.createElement("button");
  btnC.className = "tb"; btnC.textContent = "Annuler";
  btnC.onclick = () => { d.close(); d.remove(); if(!isFullBoard){ S.zoneDraft=Z; draw(); } else S.zoneSuivante=null; };
  // Échap ferme un <dialog> tout seul : il doit annuler comme le bouton (polygone rendu, dialogue retiré)
  d.addEventListener("cancel", e => { e.preventDefault(); btnC.onclick(); });
  
  const btnO = document.createElement("button");
  btnO.className = "tb"; btnO.textContent = "Valider";
  btnO.onclick = () => {
    const val = sel.value;
    d.close(); d.remove();
    push();
    // fullBoardZone() n'a pas d'esquisse : le plan se pose sur la couche active
    const z = {id:S.nextId++, l:Z?Z.l:S.active, net:val,
               pts: isFullBoard ? boardZonePts() : Z.pts.map(p=>({x:r3(p.x),y:r3(p.y)}))};
    zoneNouvelle(z);                // région pleine, plan divisé : ce que l'outil a demandé (47-zones.js)
    S.zones.push(z);
    clearSel();S.sel.zones.add(z);
    touch();refreshPanels();draw();
    hint((z.plein?"Région pleine":z.priorite&&S.cuL[z.l]&&S.cuL[z.l].plane?"Plan divisé":isFullBoard?"Plan pleine carte":"Zone")+" sur "+cuId(z.l,S.cu)+(val?" rattaché au net "+val:"")+" — modifiable dans les Propriétés.");
  };
  
  row.appendChild(btnC); row.appendChild(btnO);
  d.appendChild(row);
  document.body.appendChild(d);
  d.showModal();
}

function closeZone(){
  const Z=S.zoneDraft;
  S.zoneDraft=null;
  // deux coins puis Entrée : un rectangle, comme la découpe et la zone interdite (le fill d'Altium)
  if(Z&&Z.pts.length===2){const [a,b]=Z.pts;
    if(Math.abs(a.x-b.x)>1e-6&&Math.abs(a.y-b.y)>1e-6)Z.pts=[a,{x:b.x,y:a.y},b,{x:a.x,y:b.y}];}
  if(!Z||Z.pts.length<3){S.zoneSuivante=null;draw();return;}
  const nets=netTable();
  let def=S.hlNet||(nets.find(n=>isPower(n.name))||{}).name||"";
  askZoneNet(def, Z, false);
}
function cutClick(x,y,exact){
  const C=S.cutDraft;
  const p=exact?{x:r3(x),y:r3(y)}:{x:snapX(x),y:snapY(y)};
  if(!C){
    S.cutDraft={l:S.active,pts:[p],cur:null};
    hint("Clic pour chaque sommet · retour sur le premier point (ou Entrée) pour fermer la découpe · Retour arrière annule le dernier · Échap abandonne.");
    return;
  }
  if(C.pts.length>=3&&dist(p.x,p.y,C.pts[0].x,C.pts[0].y)<=px(9)){closeCut();return;}
  const last=C.pts[C.pts.length-1];
  if(dist(p.x,p.y,last.x,last.y)<1e-6)return;
  C.pts.push(p);
}
function cutMove(x,y,ortho){
  const C=S.cutDraft;
  if(!C)return;
  let p={x:snapX(x),y:snapY(y)};
  if(ortho&&C.pts.length){
    const a=C.pts[C.pts.length-1];
    const dx=p.x-a.x, dy=p.y-a.y;
    if(Math.abs(Math.abs(dx)-Math.abs(dy))<Math.min(Math.abs(dx),Math.abs(dy)))
      p={x:a.x+Math.sign(dx)*Math.min(Math.abs(dx),Math.abs(dy)),
         y:a.y+Math.sign(dy)*Math.min(Math.abs(dx),Math.abs(dy))};
    else if(Math.abs(dx)>Math.abs(dy))p={x:p.x,y:a.y};
    else p={x:a.x,y:p.y};
  }
  const first=C.pts[0];
  if(C.pts.length>=3&&dist(p.x,p.y,first.x,first.y)<=px(9))p={x:first.x,y:first.y};
  C.cur=p;
}
function closeCut(){
  const C=S.cutDraft;
  S.cutDraft=null;
  if(!C||C.pts.length<3){draw();return;}
  push();
  const c={id:S.nextId++,l:C.l,pts:C.pts.map(p=>({x:r3(p.x),y:r3(p.y)}))};
  S.cuts.push(c);
  touch();refreshPanels();draw();
  hint("Découpe créée sur "+cuId(c.l,S.cu));
}
function fullBoardZone(){
  const nets=netTable();
  let def=S.hlNet||(nets.find(n=>isPower(n.name))||{}).name||"";
  askZoneNet(def, null, true);
}

/* ==========================================================================
   Contour de carte : même geste que les zones, point par point
   ========================================================================== */
function edgeClick(x,y,exact){
  const Z=S.edgeDraft;
  const p=exact?{x:r3(x),y:r3(y)}:{x:snapX(x),y:snapY(y)};
  if(!Z){
    const dec=S.mode==="decoupe", inter=S.mode==="interdit";
    S.edgeDraft={pts:[p],cur:null,decoupe:dec,interdit:inter};
    hint(dec||inter
      ? "Découpe : un clic par sommet · deux coins puis Entrée pour un rectangle · retour sur le premier point (ou Entrée) pour fermer · Maj pour 45°/90° · Échap abandonne."
      : "Clic pour chaque sommet du contour · retour sur le premier point (ou Entrée) pour fermer · Échap abandonne.");
    return;
  }
  if(Z.pts.length>=3&&dist(p.x,p.y,Z.pts[0].x,Z.pts[0].y)<=px(9)){closeEdge();return;}
  const last=Z.pts[Z.pts.length-1];
  if(dist(p.x,p.y,last.x,last.y)<1e-6)return;
  Z.pts.push(p);
}
function edgeMove(x,y,ortho){
  const Z=S.edgeDraft;
  if(!Z)return;
  let p={x:snapX(x),y:snapY(y)};
  if(ortho&&Z.pts.length){
    const a=Z.pts[Z.pts.length-1], dx=p.x-a.x, dy=p.y-a.y;
    if(Math.abs(Math.abs(dx)-Math.abs(dy))<Math.min(Math.abs(dx),Math.abs(dy)))
      p={x:a.x+Math.sign(dx)*Math.min(Math.abs(dx),Math.abs(dy)),
         y:a.y+Math.sign(dy)*Math.min(Math.abs(dx),Math.abs(dy))};
    else if(Math.abs(dx)>Math.abs(dy))p={x:p.x,y:a.y};
    else p={x:a.x,y:p.y};
  }
  const f=Z.pts[0];
  if(Z.pts.length>=3&&dist(p.x,p.y,f.x,f.y)<=px(9))p={x:f.x,y:f.y};
  Z.cur=p;
}
function closeEdge(){
  const Z=S.edgeDraft;
  S.edgeDraft=null;
  if(Z&&Z.decoupe){closeDecoupe(Z);return;}
  if(Z&&Z.interdit){closeInterdit(Z);return;}
  if(!Z||Z.pts.length<3){draw();return;}
  push();
  contourChanger(()=>{S.board.pts=Z.pts.map(p=>({x:r3(p.x),y:r3(p.y)}));boardChanged();});   // l'attente suit
  clearSel();S.sel.edge=true;
  refreshPanels();reSync();draw();
  const out=S.fps.filter(f=>!inBoard(f.x,f.y,0)).length;
  hint("Contour redéfini : "+S.board.pts.length+" sommets, "+
       fmt(S.board.w,1)+" × "+fmt(S.board.h,1)+" mm"+
       (out?" — "+out+" empreinte(s) se retrouvent dehors":"")+".");
}

/* APLAT DE SÉRIGRAPHIE : un polygone plein d'encre — logo, bandeau où écrire
   au feutre. Même geste que le contour et les zones ; deux coins puis Entrée
   donnent un rectangle plein. Dessus ou dessous selon la face regardée, comme
   les autres tracés de sérigraphie. */
function aplatClick(x,y){
  const p={x:snapX(x),y:snapY(y)};
  const Z=S.aplatDraft;
  if(!Z){S.aplatDraft={pts:[p],cur:null};return;}
  if(Z.pts.length>=3&&dist(p.x,p.y,Z.pts[0].x,Z.pts[0].y)<=px(9)){closeAplat();return;}
  const last=Z.pts[Z.pts.length-1];
  if(dist(p.x,p.y,last.x,last.y)<1e-6)return;
  Z.pts.push(p);
}
function aplatMove(x,y,ortho){
  const Z=S.aplatDraft;
  if(!Z)return;
  let p={x:snapX(x),y:snapY(y)};
  if(ortho&&Z.pts.length){
    const a=Z.pts[Z.pts.length-1], dx=p.x-a.x, dy=p.y-a.y;
    if(Math.abs(Math.abs(dx)-Math.abs(dy))<Math.min(Math.abs(dx),Math.abs(dy)))
      p={x:a.x+Math.sign(dx)*Math.min(Math.abs(dx),Math.abs(dy)),
         y:a.y+Math.sign(dy)*Math.min(Math.abs(dx),Math.abs(dy))};
    else if(Math.abs(dx)>Math.abs(dy))p={x:p.x,y:a.y};
    else p={x:a.x,y:p.y};
  }
  const f=Z.pts[0];
  if(Z.pts.length>=3&&dist(p.x,p.y,f.x,f.y)<=px(9))p={x:f.x,y:f.y};
  Z.cur=p;
}
function closeAplat(){
  const Z=S.aplatDraft;
  S.aplatDraft=null;
  if(!Z){draw();return;}
  let pts=Z.pts.map(p=>({x:r4(p.x),y:r4(p.y)}));
  if(pts.length===2){
    const [a,b]=pts;
    if(Math.abs(a.x-b.x)<0.05||Math.abs(a.y-b.y)<0.05){hint("Rectangle trop fin : aplat abandonné.");draw();return;}
    pts=[{x:a.x,y:a.y},{x:b.x,y:a.y},{x:b.x,y:b.y},{x:a.x,y:b.y}];
  }
  if(pts.length<3){draw();return;}
  push();
  const layer=(S.flip||S.active===S.cu-1)?"silkB":"silkT";
  const d=normDrawingPcb({shape:"poly",layer:layer,pts:pts},0);
  d.id=S.nextId++;
  S.drawings.push(d);
  clearSel();if(!S.sel.drawings)S.sel.drawings=new Set();S.sel.drawings.add(d.id);
  touch();refreshPanels();draw();
  hint("Aplat de sérigraphie posé ("+(layer==="silkB"?"dessous":"dessus")+", "+pts.length+" sommets).");
}

/* Découpe de carte : une fenêtre fraisée dans le substrat. Deux coins font un
   rectangle ; trois sommets ou plus, le polygone tracé. Elle doit tomber dans
   la carte — une découpe qui déborde du contour n'est plus une découpe, c'est
   le contour qu'il faut redessiner. */
function closeDecoupe(Z){
  let pts=Z.pts.map(p=>({x:r3(p.x),y:r3(p.y)}));
  if(pts.length===2){
    const [a,b]=pts;
    if(Math.abs(a.x-b.x)<0.05||Math.abs(a.y-b.y)<0.05){hint("Rectangle trop fin : découpe abandonnée.");draw();return;}
    pts=[{x:a.x,y:a.y},{x:b.x,y:a.y},{x:b.x,y:b.y},{x:a.x,y:b.y}];
  }
  if(pts.length<3){draw();return;}
  const P=boardPoly();
  if(pts.some(p=>!inPoly(p.x,p.y,P)&&polyEdgeDist(p.x,p.y,P)>1e-6)){
    hint("La découpe sort du contour de carte : elle n'est pas posée. Redessinez le contour (E) si la carte doit s'ouvrir sur le bord.");
    draw();return;
  }
  push();
  if(!Array.isArray(S.board.cutouts))S.board.cutouts=[];
  S.board.cutouts.push(pts);
  boardChanged();
  clearSel();if(!S.sel.decoupes)S.sel.decoupes=new Set();S.sel.decoupes.add(pts);
  refreshPanels();reSync();draw();
  const b=polyBBox(pts);
  hint("Découpe posée : "+pts.length+" sommets, "+fmt(b.x2-b.x1,2)+" × "+fmt(b.y2-b.y1,2)+
       " mm. Le cuivre s'en tient à la marge de bord ("+fmt(S.rule.edge,2)+" mm).");
}

/* ==========================================================================
   Saisie de coordonnées au clavier
   Trois repères : absolu depuis l'origine utilisateur, relatif au dernier
   point posé, ou polaire (longueur et angle) depuis ce même point.
   ========================================================================== */
function coordAnchor(){
  if(S.route)return S.route.pt;
  if(S.zoneDraft&&S.zoneDraft.pts.length)return S.zoneDraft.pts[S.zoneDraft.pts.length-1];
  if(S.edgeDraft&&S.edgeDraft.pts.length)return S.edgeDraft.pts[S.edgeDraft.pts.length-1];
  if(S.mode==="select"&&S.sel.fps.size===1){
    const f=fpById([...S.sel.fps][0]);
    if(f)return {x:f.x,y:f.y};
  }
  return null;
}
function coordUsable(){
  return S.mode==="track"||S.mode==="zone"||S.mode==="edge"||S.mode==="decoupe"||S.mode==="interdit"||
         (S.mode==="select"&&S.sel.fps.size===1);
}
function coordMode(m){
  S.coord.mode=m;
  for(const [id,k] of [["ciAbs","abs"],["ciRel","rel"],["ciPol","pol"]])
    $(id).classList.toggle("on",k===m);
  $("ciLa").textContent=m==="abs"?"X":(m==="rel"?"dX":"L");
  $("ciLb").textContent=m==="abs"?"Y":(m==="rel"?"dY":"∠°");
  coordFill();
}
function coordFill(){
  const m=S.coord.mode, a=coordAnchor(), c=S.mouse;
  if(m==="abs"){$("ciA").value=fmt(uAff(ux(c.x)),3);$("ciB").value=fmt(uAff(uy(c.y)),3);}
  else if(m==="rel"){
    $("ciA").value=a?fmt(uAff(c.x-a.x),3):"0";
    $("ciB").value=a?fmt(uAff(c.y-a.y),3):"0";
  }else{
    const dx=a?c.x-a.x:0, dy=a?c.y-a.y:0;
    $("ciA").value=fmt(uAff(Math.hypot(dx,dy)),3);
    $("ciB").value=fmt(Math.atan2(-dy,dx)*180/Math.PI,2);
  }
}
function coordOpen(){
  if(!coordUsable()){
    hint("La saisie de coordonnées s'ouvre en mode Piste, Zone, Contour, ou sur une empreinte sélectionnée.");
    return;
  }
  S.coord.open=true;
  $("coordBox").classList.add("on");
  coordMode(S.coord.mode);
  $("ciA").focus();$("ciA").select();
}
function coordClose(){
  S.coord.open=false;
  $("coordBox").classList.remove("on");
  cv.focus&&cv.focus();
}
function coordPoint(){
  const m=S.coord.mode, a=coordAnchor();
  const va=uLue(parseFloat(String($("ciA").value).replace(",",".")));
  let vb=parseFloat(String($("ciB").value).replace(",","."));
  if(!isFinite(va)||!isFinite(vb))return null;
  if(m!=="pol")vb=uLue(vb);                 // l'angle polaire reste en degrés
  const p=coordPointBrut(m,a,va,vb);
  return {x:Math.max(-COORD,Math.min(COORD,p.x)),y:Math.max(-COORD,Math.min(COORD,p.y))};
}
function coordPointBrut(m,a,va,vb){
  if(m==="abs")return {x:wxu(va),y:wyu(vb)};
  const base=a||{x:S.origin.x,y:S.origin.y};
  if(m==="rel")return {x:r3(base.x+va),y:r3(base.y+vb)};
  const ang=vb*Math.PI/180;                 // angle direct, comme on le lit à l'écran
  return {x:r3(base.x+va*Math.cos(ang)), y:r3(base.y-va*Math.sin(ang))};
}
function coordApply(){
  const pt=coordPoint();
  if(!pt){hint("Coordonnées illisibles.");return;}
  const an=coordAnchor();                   // même borne qu'une piste lue d'un fichier (normTrack)
  if(an&&(Math.abs(pt.x-an.x)>TRK_MAX||Math.abs(pt.y-an.y)>TRK_MAX)){hint("Point trop éloigné (plus de "+TRK_MAX+" mm).");return;}
  if(S.mode==="track"){
    if(!S.route)startRoute(pt.x,pt.y,true);
    else{routeToPoint(pt);stepRoute();}
  }else if(S.mode==="zone"){
    zoneClick(pt.x,pt.y,true);
  }else if(S.mode==="edge"||S.mode==="decoupe"||S.mode==="interdit"){
    edgeClick(pt.x,pt.y,true);
  }else if(S.mode==="select"&&S.sel.fps.size===1){
    const f=fpById([...S.sel.fps][0]);
    const gene=f?fpEssai(()=>{f.x=pt.x;f.y=pt.y;}):"";
    if(gene)fpRefus(gene);
    else if(f){push();transformFps([f.id],()=>{f.x=pt.x;f.y=pt.y;});if(typeof capaViasAuto==="function")capaViasAuto([f]);touch();refreshPanels();}
  }
  S.mouse={x:pt.x,y:pt.y};
  if(S.coord.mode!=="abs"){$("ciA").value="0";$("ciB").value="0";}
  else coordFill();
  $("ciA").focus();$("ciA").select();
  draw();
}
function placeOrigin(x,y){
  const m=magnet(x,y,S.active);
  push();
  S.origin={x:m?r3(m.x):r3(Math.round(x/S.grid)*S.grid),
            y:m?r3(m.y):r3(Math.round(y/S.grid)*S.grid)};
  touch();reSync();refreshPanels();draw();
  hint("Origine posée en "+fmt(S.origin.x,2)+" ; "+fmt(S.origin.y,2)+
       (m?" (sur une pastille)":"")+" — la grille et les coordonnées la suivent.");
}

/* ==========================================================================
   Souris
   ========================================================================== */
let drag=null;
const PTR_PCB=new Map();
let PINCH_PCB=null;
let LONGPRESS_TIMER=null;
let LONGPRESS_START=null;
function cancelLongpress(){
  if(LONGPRESS_TIMER){clearTimeout(LONGPRESS_TIMER);LONGPRESS_TIMER=null;}
  LONGPRESS_START=null;
}
/* Le rectangle du canevas, relu au plus quatre fois par seconde : le lire à
   chaque mouvement forçait une mise en page, le pied de page venant d'être
   réécrit. Un appui, un redimensionnement ou un défilement le périment.
   shortcut: un déplacement du canevas sans rien de tout cela est vu avec 250 ms de retard au plus, passer à un ResizeObserver si cela se voit. */
let CV_RECT=null, CV_RECT_T=0;
function cvRectPerime(){CV_RECT=null;}
function evPos(e){
  const t=performance.now();
  if(!CV_RECT||t-CV_RECT_T>250){CV_RECT=cv.getBoundingClientRect();CV_RECT_T=t;}
  return s2w(e.clientX-CV_RECT.left,e.clientY-CV_RECT.top);
}
if(typeof window!=="undefined"&&window.addEventListener){
  window.addEventListener("resize",cvRectPerime);
  window.addEventListener("scroll",cvRectPerime,true);
}
/* Au doigt, en mode de pose, on n'agit qu'au lever : au contact on ne sait pas encore si
   c'est un tap, un pincement ou un appui long — pincer posait un via, un trou, un coude. */
const POSE_PCB=new Set(["via","hole","track","dpair","zone","edge","decoupe","interdit","cut","origin"]);
let TAP_PCB=null, SEL_TACT=null;
/* Stylet : dès qu'il touche la carte, le doigt ne sert plus qu'à naviguer (glisser déplace la
   vue, pincer zoome) et le stylet fait tout le reste, comme la souris. Coupé dans Affichage. */
let STYLET_VU=false;
function styletDoigtVue(){
  try{if(localStorage.getItem("cao.pcb.styletDoigt")==="0")return false;}catch(_){}
  return STYLET_VU;
}
cv.addEventListener("pointerdown",e=>{
  cvRectPerime();
  if(e.pointerType==="pen"&&!STYLET_VU){
    STYLET_VU=true;
    if(styletDoigtVue())hint("Stylet détecté : le stylet dessine et sélectionne, le doigt déplace la vue (Affichage ▾ pour changer).");
    if(typeof styletBouton==="function")styletBouton();
  }
  PTR_PCB.set(e.pointerId,{x:e.clientX,y:e.clientY,type:e.pointerType});
  S.padOff=!!(e.ctrlKey||e.metaKey);       // Ctrl : bout posé hors du centre (`routeTarget`)
  if(e.pointerType!=="mouse"&&e.cancelable)e.preventDefault();

  // deux doigts : pincement pour zoomer et translater
  if(PTR_PCB.size===2){
    cancelLongpress();
    TAP_PCB=null;
    // le premier doigt d'un pincement, posé sur le vide, avait vidé la sélection : on la rend
    if(SEL_TACT){for(const k in SEL_TACT)if(S.sel[k]){S.sel[k].clear();for(const o of SEL_TACT[k])S.sel[k].add(o);}SEL_TACT=null;refreshPanels();draw();}
    if(drag)dragFinir();
    if(S.silkDraft)S.silkDraft=null;
    const [p1,p2]=[...PTR_PCB.values()];
    const d=Math.max(1,Math.hypot(p1.x-p2.x,p1.y-p2.y));
    const mx=(p1.x+p2.x)/2, my=(p1.y+p2.y)/2;
    PINCH_PCB={d:d,mx:mx,my:my,scale:S.scale,ox:S.ox,oy:S.oy};
    return;
  }
  if(PTR_PCB.size>2)return;

  // stylet en service : un seul doigt fait glisser la vue, rien d'autre
  if(e.pointerType==="touch"&&PTR_PCB.size===1&&styletDoigtVue()){
    try{cv.setPointerCapture(e.pointerId);}catch(_){}
    drag={pan:true,sx:e.clientX,sy:e.clientY,ox:S.ox,oy:S.oy};
    return;
  }
  // appui long (tactile) : comme le clic droit, annule le geste en cours ou désélectionne
  if(e.pointerType==="touch"&&e.button===0){
    cancelLongpress();
    SEL_TACT={};
    for(const k in S.sel)if(S.sel[k] instanceof Set)SEL_TACT[k]=[...S.sel[k]];
    LONGPRESS_START={x:e.clientX,y:e.clientY,id:e.pointerId};
    LONGPRESS_TIMER=setTimeout(()=>{
      LONGPRESS_TIMER=null;
      TAP_PCB=null;                    // un appui long n'est pas un tap : rien ne se pose au lever
      if(typeof document!=="undefined"&&document.body){
        const rip=document.createElement("div");
        rip.className="longpress-ripple";
        rip.style.left=e.clientX+"px";
        rip.style.top=e.clientY+"px";
        document.body.appendChild(rip);
        setTimeout(()=>{if(rip.parentNode)rip.parentNode.removeChild(rip);},500);
      }
      if(S.route){commitRoute();draw();}
      else if(S.silkDraft){S.silkDraft=null;draw();}
      else if(S.zoneDraft){closeZone();draw();}
      else if(S.edgeDraft){closeEdge();draw();}
      else{
        try{
          cv.dispatchEvent(new MouseEvent("contextmenu",{bubbles:true,cancelable:true,clientX:e.clientX,clientY:e.clientY,button:2}));
        }catch(_){}
      }
    },550);
  }

  // la capture échoue si le pointeur n'est plus actif : ce n'est pas une raison
  // pour abandonner le clic
  try{cv.setPointerCapture(e.pointerId);}catch(_){}
  /* Le canevas n'est pas un élément focusable : cliquer dessus ne retire pas le
     focus du champ qu'on vient de quitter. Or les raccourcis d'une seule touche
     se taisent dès qu'un champ a le focus — sans quoi taper « 0,3 » dans
     l'isolation basculerait de couche. Le focus restait donc sur le dernier
     réglage touché, et D, R, F, T, S ne répondaient plus du reste de la
     séance : la touche partait bien, le garde-fou la mangeait. On rend la main
     au plan de travail dès le clic — le champ quitté valide sa saisie au
     passage, comme il le ferait n'importe où ailleurs sur la page. */
  const af=document.activeElement;
  if(isField(af)&&af.blur)af.blur();
  if(e.pointerType==="touch"&&e.isTrusted&&POSE_PCB.has(S.mode)){TAP_PCB=e.pointerId;return;}
  const p=evPos(e);
  if(e.button===1||(e.button===0&&e.altKey&&!altTarget(p.x,p.y))){
    drag={pan:true,sx:e.clientX,sy:e.clientY,ox:S.ox,oy:S.oy};
    return;
  }
  if(e.button!==0)return;
  if(S.mode==="mesure"){rpMesClic(p.x,p.y);draw();return;}
  if(dessinClic(p.x,p.y,e)){draw();return;}          // arc, cercle, texte cuivre, pastille, cote (49-dessin.js)
  if(busClic(p.x,p.y)){draw();return;}               // plusieurs pistes à la fois (51-bus.js)
  if(S.mode==="meander"){
    const hit=hitTest(p.x,p.y);
    if(hit&&hit.track&&!isArc(hit.track)){
      const skewInfo=typeof dpSkewForTrack==="function"?dpSkewForTrack(hit.track):null;
      const mOpts=(typeof S!=="undefined"&&S.meanderOpts)?S.meanderOpts:{};
      /* la cible : l'écart de la paire, sinon ce qui manque au net pour
         rejoindre son groupe d'appariement (30-contraintes.js), sinon le
         réglage du serpentin */
      const manque=(!(skewInfo&&skewInfo.needed>0)&&typeof cmManqueLongueur==="function")
        ?cmManqueLongueur(hit.track.net):null;
      const targetDelta=(skewInfo&&skewInfo.needed>0)?skewInfo.needed:
        (manque>0?manque:(mOpts.targetDelta||null));
      const side=(mOpts.side!=null&&mOpts.side!==0)?mOpts.side:1;
      const amplitude=mOpts.amplitude||1.5;
      const pitch=mOpts.pitch||1.2;
      S.meanderDraft={
        track:hit.track,
        startP:{x:p.x,y:p.y},
        targetDelta:targetDelta,
        side:side,
        amplitude:amplitude,
        pitch:pitch,
        result:null
      };
      if(typeof dpMeander==="function"){
        S.meanderDraft.result=dpMeander(hit.track,{
          targetDelta:targetDelta,
          amplitude:amplitude,
          pitch:pitch,
          side:side
        });
      }
      draw();
      return;
    }
  }
  /* DÉSIGNER UNE BORNE DE CHUTE CONTINUE. Le panneau de simulation arme
     l'attente ; le clic suivant choisit la pastille et rend la main au mode
     « sélection ». Le test passe par `typeof` parce que 19-simulation.js est
     chargé APRÈS ce fichier — et parce qu'un banc d'essai peut ne pas le
     charger du tout. */
  if(typeof SIM_DCB!=="undefined"&&SIM_DCB&&SIM_DCB.attente){
    simDCClic(p.x,p.y);draw();return;
  }
  /* DÉSIGNER UN PORT RF : même mécanisme, attente armée par le panneau. */
  if(typeof SIM_RF_ATTENTE!=="undefined"&&SIM_RF_ATTENTE.port!=null){
    simRfClic(p.x,p.y);draw();return;
  }
  if(S.mode==="hole"){
    const sx=snapX(p.x), sy=snapY(p.y);
    push();
    const dVal=S.curHoleD||3.2;
    const h=mkHole(sx,sy,dVal);
    S.holes.push(h);
    clearSel();
    if(!S.sel.holes)S.sel.holes=new Set();
    S.sel.holes.add(h.id);
    touch();refreshPanels();draw();
    hint("Trou NPTH Ø"+h.d+" mm posé en ("+r3(h.x)+", "+r3(h.y)+").");
    return;
  }
  if(S.mode==="silk"){
    if(S.silkShape==="aplat"){aplatClick(p.x,p.y);draw();return;}
    if(S.silkShape==="text"){
      const sx=snapX(p.x), sy=snapY(p.y);
      let txt=(typeof prompt==="function")?prompt("Texte de sérigraphie :","TEXT"):"TEXT";
      if(typeof txt==="string")txt=txt.slice(0,200);     // la lecture d'un document n'en garde pas plus
      if(txt){
        push();
        const layer=(S.flip||S.active===S.cu-1)?"silkB":"silkT";
        const d={
          id:S.nextId++,
          shape:"text",
          type:"text",
          layer:layer,
          text:txt,
          x1:sx, y1:sy,
          x2:sx, y2:sy,
          size:1.5,
          height:1.5,
          rot:0,
          width:0.15
        };
        S.drawings.push(d);
        clearSel();
        if(!S.sel.drawings)S.sel.drawings=new Set();
        S.sel.drawings.add(d.id);
        touch();refreshPanels();draw();
      }
      return;
    }
    if(!S.silkDraft){
      const sx=snapX(p.x), sy=snapY(p.y);
      S.silkDraft={x1:sx,y1:sy,x2:sx,y2:sy,dragging:true};
    }else{
      const sx=snapX(p.x), sy=snapY(p.y);
      if(dist(S.silkDraft.x1,S.silkDraft.y1,sx,sy)>1e-4){
        push();
        const layer=(S.flip||S.active===S.cu-1)?"silkB":"silkT";
        const sh=S.silkShape||"line";
        const d={
          id:S.nextId++,
          shape:sh,
          type:sh,
          layer:layer,
          x1:S.silkDraft.x1, y1:S.silkDraft.y1,
          x2:sx, y2:sy,
          width:0.15
        };
        S.drawings.push(d);
        clearSel();
        if(!S.sel.drawings)S.sel.drawings=new Set();
        S.sel.drawings.add(d.id);
        S.silkDraft=null;
        touch();refreshPanels();draw();
      }
    }
    draw();return;
  }
  if(S.mode==="track"){
    if(!S.route)startRoute(p.x,p.y);
    else{updateRoute(p.x,p.y);stepRoute();}
    draw();return;
  }
  if(S.mode==="dpair"){
    if(!S.dp){if(dpStart(p.x,p.y))dpUpdate(p.x,p.y);}
    else{dpUpdate(p.x,p.y);dpStep();}
    draw();return;
  }
  if(S.mode==="zone"){
    zoneClick(p.x,p.y);draw();return;
  }
  if(S.mode==="edge"||S.mode==="decoupe"||S.mode==="interdit"){
    edgeClick(p.x,p.y);draw();return;
  }
  if(S.mode==="origin"){
    placeOrigin(p.x,p.y);setMode("select");return;
  }
  if(S.mode==="via"){
    /* un via traverse toutes les couches : une pastille sous le clic, quelle que soit sa
       couche, l'emporte (une CMS du dessous cliquée depuis Top) ; sinon l'accroche de la couche active,
       puis celle d'une autre couche */
    const couches=[S.active].concat(S.cuL.map((_,i)=>i).filter(i=>i!==S.active));
    const ms=couches.map(l=>({l,m:magnet(p.x,p.y,l)}));
    const sur=ms.find(({l,m})=>m&&m.pad&&padDist(p.x,p.y,padSurCouche(m.obj,l))<=0);
    // à défaut, le plein cuivre d'une piste sous le clic : le via prend son net au lieu d'être refusé
    const m=(sur?sur.m:ms[0].m||(ms.find(o=>o.m)||{}).m)||couches.map(l=>trackBody(p.x,p.y,l,"",null,0)).find(Boolean);
    const x=m?m.x:snapX(p.x), y=m?m.y:snapY(p.y);
    /* posé dans le plein d'une zone, loin de tout cuivre : le via prend le net
       de la zone (un via de masse dans le plan de masse), couche active d'abord */
    let zn="";
    if(!m)for(const l of [S.active].concat(S.cuL.map((_,i)=>i))){const z=zoneAt(l,x,y);if(z&&z.net){zn=z.net;break;}}
    placeVia(x,y,m?m.net:zn,0,S.cu-1,false);
    refreshPanels();draw();return;
  }
  if(S.mode==="cut"){
    cutClick(p.x,p.y);draw();return;
  }
  if(S.mode==="deroute"){unrouteLiaisonAt(p.x,p.y);return;}
  if(S.mode==="miter"){
    miterClick(p.x,p.y);return;
  }
  /* Au doigt, la commande « Multi » de la roulette tactile tient lieu de Ctrl : chaque
     toucher ajoute à la sélection ou en retire. */
  const multi=typeof tactileMultiActif==="function"&&tactileMultiActif();
  /* Une sélection qui contient des boîtiers se déplace en bloc : les bouts de
     piste, de trait et les sommets de zone tombent sur les pastilles, et les
     laisser passer devant étirerait une piste au lieu d'emmener le groupe. */
  const handles=!multi&&!S.sel.fps.size;
  /* sélection : les extrémités d'une piste ou d'un trait déjà sélectionné passent devant tout */
  if(handles&&!e.shiftKey&&S.sel.drawings)
    for(const d of selDrawingsPcb()){
      for(const en of [1,2]){
        const ex=en===1?d.x1:d.x2, ey=en===1?d.y1:d.y2;
        if(dist(p.x,p.y,ex,ey)<=px(6)){
          // un texte ou un aplat n'a pas de seconde extrémité : il se déplace en bloc
          if(d.shape!=="line"&&d.shape!=="rect")break;
          drag={drawingEnd:{d,e:en},moved:false,at:{x:ex,y:ey}};
          return;
        }
      }
    }
  if(handles&&!e.shiftKey)
  for(const t of S.sel.tracks){
    for(const en of [1,2]){
      const ex=en===1?t.x1:t.x2, ey=en===1?t.y1:t.y2;
      if(dist(p.x,p.y,ex,ey)<=px(6)){
        // Alt : on détache cette extrémité au lieu d'emmener tout le coude
        const g=e.altKey?{ends:[{t,e:en}],vias:[]}:jointAt(ex,ey,t.l);
        if(g.ends.some(o=>o.t.locked)||(g.vias||[]).some(v=>v.locked)){hint("Objet verrouillé : Déverrouiller pour le modifier.");return;}
        drag={tend:g,l:t.l,moved:false,at:{x:ex,y:ey}};
        return;
      }
    }
  }
  if(e.altKey)                       // Alt+clic sur une piste : on y insère un point
    for(const t of S.sel.tracks)
      if(segDist(p.x,p.y,t.x1,t.y1,t.x2,t.y2)<=t.w/2+px(4)){
        if(t.locked){hint("Objet verrouillé : Déverrouiller pour le modifier.");return;}
        push();
        const pt=projOnSeg(p.x,p.y,t), nt=splitTrack(t,pt);
        S.sel.tracks.add(nt);
        drag={tend:{ends:[{t,e:2},{t:nt,e:1}],vias:[]},l:t.l,moved:true,at:{x:pt.x,y:pt.y}};
        armClear([t,nt],[],[]);
        touch();refreshPanels();draw();
        return;
      }
  if(S.sel.edge&&S.board.pts){
    const P=S.board.pts;
    for(let i=0;i<P.length;i++)
      if(dist(p.x,p.y,P[i].x,P[i].y)<=px(6)){
        drag={vert:{z:S.board,i},board:true,moved:false};return;
      }
    if(e.altKey&&polyEdgeDist(p.x,p.y,P)<=px(6)){
      let bi=0,bd=1e9;
      for(let i=0,j=P.length-1;i<P.length;j=i++){
        const d=segDist(p.x,p.y,P[j].x,P[j].y,P[i].x,P[i].y);
        if(d<bd){bd=d;bi=i;}
      }
      push();
      P.splice(bi,0,{x:snapX(p.x),y:snapY(p.y)});
      boardChanged();
      drag={vert:{z:S.board,i:bi},board:true,moved:true};draw();return;
    }
  }
  /* sommets d'une zone interdite sélectionnée : même geste que le contour */
  for(const z of selInterdits())
    for(let i=0;i<z.pts.length;i++)
      if(dist(p.x,p.y,z.pts[i].x,z.pts[i].y)<=px(6)){if(z.locked){hint("Objet verrouillé : Déverrouiller pour le modifier.");return;}drag={vert:{z,i},moved:false};return;}
  /* sommets d'une découpe de carte sélectionnée : même geste que le contour */
  for(const D of selDecoupes()){
    for(let i=0;i<D.length;i++)
      if(dist(p.x,p.y,D[i].x,D[i].y)<=px(6)){
        drag={vert:{z:{pts:D},i},board:true,moved:false};return;
      }
    if(e.altKey&&polyEdgeDist(p.x,p.y,D)<=px(6)){
      let bi=0,bd=1e9;
      for(let i=0,j=D.length-1;i<D.length;j=i++){
        const d=segDist(p.x,p.y,D[j].x,D[j].y,D[i].x,D[i].y);
        if(d<bd){bd=d;bi=i;}
      }
      push();
      D.splice(bi,0,{x:snapX(p.x),y:snapY(p.y)});
      boardChanged();
      drag={vert:{z:{pts:D},i:bi},board:true,moved:true};draw();return;
    }
  }
  // les sommets d'une zone déjà sélectionnée passent aussi devant
  if(handles)
  for(const z of S.sel.zones){
    const prise=[...z.pts.keys()].some(i=>dist(p.x,p.y,z.pts[i].x,z.pts[i].y)<=px(6))||
                (e.altKey&&polyEdgeDist(p.x,p.y,z.pts)<=px(6));
    if(prise&&z.locked){hint("Objet verrouillé : Déverrouiller pour le modifier.");return;}
    for(let i=0;i<z.pts.length;i++)
      if(dist(p.x,p.y,z.pts[i].x,z.pts[i].y)<=px(6)){
        drag={vert:{z,i},moved:false};return;
      }
    if(e.altKey&&polyEdgeDist(p.x,p.y,z.pts)<=px(6)){
      // Alt+clic sur une arête : on y insère un sommet, prêt à être tiré
      let bi=0,bd=1e9;
      for(let i=0,j=z.pts.length-1;i<z.pts.length;j=i++){
        const d=segDist(p.x,p.y,z.pts[j].x,z.pts[j].y,z.pts[i].x,z.pts[i].y);
        if(d<bd){bd=d;bi=i;}
      }
      push();
      z.pts.splice(bi,0,{x:snapX(p.x),y:snapY(p.y)});
      touch();drag={vert:{z,i:bi},moved:true};draw();return;
    }
  }
  if(!e.shiftKey && !e.ctrlKey && !e.metaKey && typeof simRetourClicPcb === "function" && simRetourClicPcb(p.x, p.y)){
    draw(); return;
  }
  let h=hitTest(p.x,p.y,e);
  // au doigt, 3 px de tolérance ne suffisent pas : à défaut d'objet net, la piste ou le via à 12 px
  if(e.pointerType==="touch"&&(!h||h.inside))h=pcbPisteProche(p.x,p.y,px(12))||h;
  /* Maj+clic ou double-clic sur une piste : c'est la piste entière qui est prise, et le
     doublé l'étend à toutes les couches (`selectRun`). Ailleurs — empreinte,
     via, zone, vide — Maj garde son rôle d'ajout, comme Ctrl.
     Ctrl+Maj+clic ou Ctrl+double-clic ajoute la piste entière à la sélection. */
  const isDblTrack = !!(e && e.detail >= 2);
  if((e.shiftKey||isDblTrack)&&h&&h.track){
    selectRun(h.track,e);
    const tn=h.track.net||null;
    if(tn){S.hlNet=tn;revealNet(tn);}
    drag={move:true,x:p.x,y:p.y,moved:false,dx:0,dy:0,
          trk:null,via:null,joints:null};
    refreshPanels();draw();return;
  }
  // Ctrl et Maj font la même chose : ajouter à la sélection, ou en retirer
  const add=e.shiftKey||e.ctrlKey||e.metaKey||multi;
  /* L'ÉTIQUETTE D'UNE ROOM (32-rooms.js) : le bloc entier est pris, et le
     geste continue comme sur un boîtier de la sélection — il glisse d'une
     pièce. Ctrl ou Maj l'ajoute à ce qui est déjà pris. */
  if((!h||h.inside)&&typeof roomAuLabel==="function"){
    const salle=roomAuLabel(p.x,p.y);
    if(salle){
      if(!add){clearSel();S.hlNet=null;}
      for(const f of salle.fps)S.sel.fps.add(f.id);
      h={fp:salle.fps[0]};
      hint("Room « "+salle.nom+" » : "+salle.fps.length+" composant(s) pris — glissez pour déplacer le bloc, R pour le tourner.");
    }
  }
  /* Le repère d'un boîtier pris avec d'autres — ou touché avec Ctrl/Maj — vaut
     son boîtier : c'est le groupe qui part, pas le texte seul. Le texte ne se
     déplace à part que lorsque son boîtier est seul sélectionné, ou pas du tout. */
  if(h&&h.fpText&&(add||(S.sel.fps.has(h.fpText.id)&&selCount()>1)))h={fp:h.fpText};
  if(h && h.fpText) {
    if(!add) {clearSel();S.hlNet=null;}
    S.selRef = h.fpText.id;             // le panneau montre le repère (propsRefText)
    S.hlText = h;
    drag={moveText:h, x:snapX(p.x), y:snapY(p.y), moved:false};
    refreshPanels();draw();return;
  }
  /* Rien sous le curseur — ou seulement le plein d'une zone pas encore prise :
     dans les deux cas on arme le lasso. S'il ne s'ouvre pas, le relâchement le
     lit comme un clic et prend la zone. Un plan pleine carte se sélectionne
     ainsi d'un clic n'importe où, sans coûter le lasso qu'on tire par-dessus ;
     une fois pris, il se glisse comme n'importe quel autre objet. */
  if(!h||(h.inside&&!S.sel.zones.has(h.zone))){
    if(!add){clearSel();S.hlNet=null;}
    S.marquee={x1:p.x,y1:p.y,x2:p.x,y2:p.y};
    drag={marquee:true,add:add,zone:h?h.zone:null};
    refreshPanels();draw();return;
  }
  /* Avec Ctrl/Maj, un élément déjà pris n'en sort qu'au relâchement : si le
     geste glisse, c'est toute la sélection qui part, lui compris. Sans
     modificateur, saisir un élément de la sélection l'emmène avec les autres. */
  let toggleOff=null;
  const deja=!add&&selCount()===1&&hitSelected(h);   // reclic sur le seul objet pris : pointerup passe à celui du dessous
  if(add){
    if(hitSelected(h))toggleOff=h;
    else toggleHit(h);
  }else if(!hitSelected(h))selectHit(h,false);
  groupeEtendreSel();                       // un membre touché prend son groupe
  // la pastille cliquée d'un boîtier seul : le panneau la montre (propsPad), le geste déplace le boîtier
  S.selPad=(!add&&h.fp&&h.pad&&selCount()===1)?{id:h.fp.id,k:padsWorld(h.fp).indexOf(h.pad)}:null;
  /* Un clic sur une pastille prend le boîtier, rien d'autre : sur une carte
     routée, la mise en avant du net masquait le composant qu'on voulait
     déplacer. Alt+clic sur la pastille met son net en avant. */
  const pn=(e.altKey&&h.pad&&h.pad.net)||null;
  if(pn)S.hlNet=pn;
  else if(h.fp&&!add)S.hlNet=null;
  /* boîtier saisi (corps ou pastille) : c'est SON centre qui s'accroche à la
     grille, pas le déplacement. Sinon un boîtier posé hors grille (placement
     auto, import) gardait son décalage, et deux 0402 côte à côte ne
     s'alignaient jamais. Par identifiant : dragRestart recharge le document. */
  const anc=(h.fp&&S.sel.fps.has(h.fp.id))?h.fp.id:null;
  drag={move:true,x:p.x,y:p.y,moved:false,dx:0,dy:0,
        trk:null,via:null,joints:null,toggleOff,anc,dessous:deja};
  refreshPanels();
  // la mise en avant se voit sur le canevas : on la montre aussi dans la liste
  if(pn)revealNet(pn);
  draw();
});
/* Un pas de glissement de (dx, dy) : boîtiers, cuivre, zones et dessins de la
   sélection, puis les articulations et le cuivre qui suit. Sorti du
   gestionnaire de souris pour être rejoué : un changement de comportement en
   plein geste repart de l'état d'avant et refait le chemin parcouru
   (`dragRestart`). */
/* Le pas d'un boîtier tiré. Refusé, il vient au plus près sur sa ligne plutôt que
   de rester où il était : sans cela, plus la souris va vite, plus il s'arrête loin
   de l'obstacle. Il passe par-dessus dès que la souris est au-delà : seule la place
   où il finit compte, et une carte dense ne doit pas l'enfermer. */
function dragMoveVers(dx,dy,alt){
  dragMoveBy(dx,dy,alt);
  if(!drag.bute||!drag.fpClear)return;
  const fa=drag.anc!=null?fpById(drag.anc):null, g=S.grid>0?S.grid:0.05;
  // au pas de la grille sur le grand axe : ce que la souris lente aurait visité
  const n=Math.min(400,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))/g));
  const {fps,skip}=fpClearSkip(), c=drag.fpClear, dures=drag.follow&&drag.follow.shove;
  const cale=(v,x0,cal)=>fa?r3(cal(x0+v)-x0):r3(Math.round(v/g)*g);
  for(let k=n-1;k>=1;k--){
    const sx=cale(dx*k/n,fa?fa.x:0,snapX), sy=cale(dy*k/n,fa?fa.y:0,snapY);
    if(!sx&&!sy)continue;
    for(const f of fps){f.x=r3(f.x+sx);f.y=r3(f.y+sy);}
    const ok=fps.every(f=>{const g=fpGene(f,skip,dures);return !g||fpDejaGene(c,f);});
    for(const f of fps){f.x=r3(f.x-sx);f.y=r3(f.y-sy);}
    if(!ok)continue;
    dragMoveBy(sx,sy,alt);
    if(!drag.bute)return;
  }
}
function dragMoveBy(dx,dy,alt){
  drag.bute=false;
  const kx=drag.dx, ky=drag.dy;               // dernière position sans faute
  drag.dx=r3(drag.dx+dx);drag.dy=r3(drag.dy+dy);
  for(const id of S.sel.fps){const f=fpById(id);if(f){f.x=r3(f.x+dx);f.y=r3(f.y+dy);}}
  // pistes et vias en absolu : les articulations réécrivent leurs bouts,
  // un cumul relatif dériverait dès le deuxième mouvement
  for(const o of drag.trk){
    o.t.x1=r3(o.x1+drag.dx);o.t.y1=r3(o.y1+drag.dy);
    o.t.x2=r3(o.x2+drag.dx);o.t.y2=r3(o.y2+drag.dy);
  }
  for(const o of drag.via){o.v.x=r3(o.x+drag.dx);o.v.y=r3(o.y+drag.dy);}
  for(const z of S.sel.zones){
    if(detachAuto(z)){buildLayers();buildTabs();}
    for(const q of z.pts){q.x=r3(q.x+dx);q.y=r3(q.y+dy);}
  }
  for(const ct of S.sel.cuts){
    for(const q of ct.pts){q.x=r3(q.x+dx);q.y=r3(q.y+dy);}
  }
  if(S.sel.decoupes&&S.sel.decoupes.size){
    for(const D of selDecoupes())for(const q of D){q.x=r3(q.x+dx);q.y=r3(q.y+dy);}
    if(typeof zoneCache!=="undefined")zoneCache.clear();
  }
  for(const z of selInterdits())for(const q of z.pts){q.x=r3(q.x+dx);q.y=r3(q.y+dy);}
  if(drag.drw){
    for(const o of drag.drw){
      o.d.x1=r3(o.x1+drag.dx);o.d.y1=r3(o.y1+drag.dy);
      o.d.x2=r3(o.x2+drag.dx);o.d.y2=r3(o.y2+drag.dy);
      drwSuivre(o,drag.dx,drag.dy);
    }
  }
  if(drag.holes){
    for(const o of drag.holes){
      if(!o.h.locked){
        o.h.x=r3(o.x+drag.dx);
        o.h.y=r3(o.y+drag.dy);
      }
    }
  }
  drag.x+=dx;drag.y+=dy;
  // Alt enfoncé pendant le geste : les voisins restent où ils sont
  dragAltHold(alt);
  dragRotFix(alt);
  applyJoints(drag.joints,drag.dx,drag.dy,alt);
  applyFollow(drag.follow,drag.dx,drag.dy,alt);
  if(!alt&&typeof pousseGlisse==="function")pousseGlisse();     // une piste glissée écarte ses voisines (57-pousse.js)
  /* Le déplacement s'applique en absolu : revenir au décalage précédent
     suffit à replacer tout ce que le geste avait touché, coudes compris. */
  if(fpStop()||clearStop()||crossStop()||acuteStop()){
    drag.bute=true;
    drag.dx=kx;drag.dy=ky;drag.x-=dx;drag.y-=dy;
    // boîtiers, zones et découpes bougent en relatif : on défait ce pas
    for(const id of S.sel.fps){const f=fpById(id);if(f){f.x=r3(f.x-dx);f.y=r3(f.y-dy);}}
    for(const z of S.sel.zones)for(const q of z.pts){q.x=r3(q.x-dx);q.y=r3(q.y-dy);}
    for(const ct of S.sel.cuts)for(const q of ct.pts){q.x=r3(q.x-dx);q.y=r3(q.y-dy);}
    for(const D of selDecoupes())for(const q of D){q.x=r3(q.x-dx);q.y=r3(q.y-dy);}
    for(const z of selInterdits())for(const q of z.pts){q.x=r3(q.x-dx);q.y=r3(q.y-dy);}
    for(const o of drag.trk){
      o.t.x1=r3(o.x1+drag.dx);o.t.y1=r3(o.y1+drag.dy);
      o.t.x2=r3(o.x2+drag.dx);o.t.y2=r3(o.y2+drag.dy);
    }
    for(const o of drag.via){o.v.x=r3(o.x+drag.dx);o.v.y=r3(o.y+drag.dy);}
    if(drag.drw){
      for(const o of drag.drw){
        o.d.x1=r3(o.x1+drag.dx);o.d.y1=r3(o.y1+drag.dy);
        o.d.x2=r3(o.x2+drag.dx);o.d.y2=r3(o.y2+drag.dy);
        drwSuivre(o,drag.dx,drag.dy);
      }
    }
    if(drag.holes){
      for(const o of drag.holes){
        if(!o.h.locked){
          o.h.x=r3(o.x+drag.dx);
          o.h.y=r3(o.y+drag.dy);
        }
      }
    }
    dragAltHold(alt);
    dragRotFix(alt);
    applyJoints(drag.joints,drag.dx,drag.dy,alt);
    applyFollow(drag.follow,drag.dx,drag.dy,alt);
  }
}
cv.addEventListener("pointermove",e=>{
  S.padOff=!!(e.ctrlKey||e.metaKey);
  if(PTR_PCB.has(e.pointerId))PTR_PCB.set(e.pointerId,{x:e.clientX,y:e.clientY,type:e.pointerType});

  if(LONGPRESS_TIMER&&LONGPRESS_START){
    if(Math.hypot(e.clientX-LONGPRESS_START.x,e.clientY-LONGPRESS_START.y)>10){
      cancelLongpress();
    }
  }

  // deux doigts : pincement pour zoomer et déplacer la vue
  if(PINCH_PCB&&PTR_PCB.size>=2){
    const [a,b]=[...PTR_PCB.values()];
    const d=Math.max(1,Math.hypot(a.x-b.x,a.y-b.y));
    const r=cv.getBoundingClientRect();
    const k=Math.max(0.6/PINCH_PCB.scale,Math.min(ZOOM_MAX/PINCH_PCB.scale,d/PINCH_PCB.d));
    const mx=PINCH_PCB.mx-r.left, my=PINCH_PCB.my-r.top;
    S.scale=PINCH_PCB.scale*k;
    S.ox=mx-(mx-PINCH_PCB.ox)*k+((a.x+b.x)/2-PINCH_PCB.mx);
    S.oy=my-(my-PINCH_PCB.oy)*k+((a.y+b.y)/2-PINCH_PCB.my);
    drawVue();return;
  }

  const p=evPos(e);
  S.mouse=p;
  $("fX").textContent=fmtU(ux(p.x));
  $("fY").textContent=fmtU(uy(p.y));
  const at=padsFiges(()=>netAtPoint(p.x,p.y,S.active));
  $("fNet").textContent=at&&at.net?at.net:"—";
  if(drag&&drag.pan){
    S.ox=drag.ox+(e.clientX-drag.sx);
    S.oy=drag.oy+(e.clientY-drag.sy);
    drawVue();return;
  }
  if(drag&&drag.marquee){
    S.marquee.x2=p.x;S.marquee.y2=p.y;drawBientot();return;
  }
  if(drag&&drag.drawingEnd){
    const d=drag.drawingEnd.d, en=drag.drawingEnd.e;
    const nx=snapX(p.x), ny=snapY(p.y);
    if(nx!==drag.at.x||ny!==drag.at.y){
      if(!drag.moved){push();drag.moved=true;}
      if(en===1){d.x1=nx;d.y1=ny;}
      else{d.x2=nx;d.y2=ny;}
      drag.at={x:nx,y:ny};
      touch();drawBientot();
    }
    return;
  }
  if(drag&&drag.tend){
    if(!drag.moved){
      push();drag.moved=true;
      armClear(drag.tend.ends.map(o=>o.t),drag.tend.vias,[]);
      // les jambes déjà de biais au départ : une carte en faute reste réparable
      drag.tend.off0=new Set(drag.tend.ends.filter(o=>!legOk(o.t)).map(o=>o.t));
    }
    const skip=new Set(drag.tend.ends.map(o=>o.t));
    const m=magnet(p.x,p.y,drag.l,skip);
    const an=tendAnchor(drag.tend,p.x,p.y);
    let nx=m?m.x:snapXn(p.x,an.x), ny=m?m.y:snapYn(p.y,an.y);
    if(!m){                                   // l'aimant angulaire, à défaut de cuivre
      // en 45° ou 90°, l'aimant a une portée infinie : le sommet ne se pose
      // que là où ses jambes retombent d'aplomb
      const g8=tendMagnet(drag.tend,p.x,p.y,nx,ny,Infinity);
      if(g8){nx=g8.x;ny=g8.y;}
    }
    const put=(x,y)=>{
      for(const o of drag.tend.ends){
        if(o.e===1){o.t.x1=r3(x);o.t.y1=r3(y);}
        else{o.t.x2=r3(x);o.t.y2=r3(y);}
      }
      for(const v of drag.tend.vias){v.x=r3(x);v.y=r3(y);}
    };
    const landed=m?{x:nx,y:ny}:null;     // arrivée accrochée : à redresser au relâchement
    put(nx,ny);
    // le bout bute sur l'obstacle : il reste où il était, l'accroche avec lui
    if((clearStop()||crossStop()||acuteStop()||offAngleStop(drag.tend,landed))&&drag.at){put(drag.at.x,drag.at.y);}
    else{drag.at={x:nx,y:ny};drag.landed=landed;S.hover=m?{x:m.x,y:m.y}:null;}
    touch();drawBientot();return;
  }
  if(drag&&drag.vert){
    if(!drag.moved){
      push();drag.moved=true;
      if(detachAuto(drag.vert.z)){
        buildLayers();buildTabs();
        hint("Plan déformé à la main : la couche repasse en signal et la zone devient libre.");
      }
    }
    drag.vert.z.pts[drag.vert.i]={x:snapX(p.x),y:snapY(p.y)};
    if(drag.board)boardChanged();else touch();
    drawBientot();return;
  }
  if(drag&&drag.moveText){
    const dx=snapX(p.x)-snapX(drag.x), dy=snapY(p.y)-snapY(drag.y);
    if(dx||dy){
      if(!drag.moved){push();drag.moved=true;}
      const f = drag.moveText.fpText;
      if (drag.moveText.kind === "ref") {
        f.refOffX = r3((f.refOffX||0)+dx);
        f.refOffY = r3((f.refOffY||0)+dy);
      } else {
        f.valOffX = r3((f.valOffX||0)+dx);
        f.valOffY = r3((f.valOffY||0)+dy);
      }
      drag.x+=dx;drag.y+=dy;
      touch();drawBientot();
    }
    return;
  }
  if(drag&&drag.move){
    const fa=drag.anc!=null?fpById(drag.anc):null;
    // un clic qui tremble ne recale pas le boîtier : il faut vraiment tirer
    // … et un doigt tremble plus qu'une souris : la tolérance de l'appui long (14 px)
    if(fa&&!drag.moved&&Math.hypot(p.x-drag.x,p.y-drag.y)<px(e.pointerType==="touch"?14:3))return;
    let dx=fa?r3(snapX(fa.x+p.x-drag.x)-fa.x):snapX(p.x)-snapX(drag.x);
    let dy=fa?r3(snapY(fa.y+p.y-drag.y)-fa.y):snapY(p.y)-snapY(drag.y);
    if(fa&&S.snap.axe){                // le centre d'un boîtier voisin aligne celui qu'on tire (56-accrochage.js)
      const q=accrocheAxes({x:fa.x+dx,y:fa.y+dy},fa.x+p.x-drag.x,fa.y+p.y-drag.y,null,S.sel.fps);
      dx=r3(q.x-fa.x);dy=r3(q.y-fa.y);
    }
    if(dx||dy){
      if(!drag.moved){push();drag.moved=true;beginMove();}
      dragMoveVers(dx,dy,e.altKey);
      if(fa)S.guides=accrocheGuides({x:fa.x,y:fa.y},null,S.sel.fps);
      touch();drawBientot();
    }
    return;
  }
  if(S.aplatDraft){aplatMove(p.x,p.y,e.shiftKey);drawBientot();return;}
  if(S.silkDraft){
    let nx=snapX(p.x), ny=snapY(p.y);
    if(e.shiftKey){
      if(S.silkShape==="rect"){
        const s=Math.max(Math.abs(nx-S.silkDraft.x1),Math.abs(ny-S.silkDraft.y1));
        nx=snapX(S.silkDraft.x1+(nx>=S.silkDraft.x1?s:-s));
        ny=snapY(S.silkDraft.y1+(ny>=S.silkDraft.y1?s:-s));
      }else{
        const dx=nx-S.silkDraft.x1, dy=ny-S.silkDraft.y1;
        const a=Math.atan2(dy,dx);
        const a_snap=Math.round(a/(Math.PI/4))*(Math.PI/4);
        const len=Math.hypot(dx,dy);
        nx=snapX(S.silkDraft.x1+len*Math.cos(a_snap));
        ny=snapY(S.silkDraft.y1+len*Math.sin(a_snap));
      }
    }
    S.silkDraft.x2=nx;S.silkDraft.y2=ny;
    drawBientot();return;
  }
  if(S.mode==="mesure"){if(rpMesBouge(p.x,p.y))drawBientot();return;}
  if(dessinBouge(p.x,p.y,e)){drawBientot();return;}
  if(busBouge(p.x,p.y)){drawBientot();return;}
  if(S.mode==="meander"&&S.meanderDraft){
    const trk=S.meanderDraft.track;
    const L=Math.hypot(trk.x2-trk.x1,trk.y2-trk.y1);
    if(L>0.1){
      const ux=(trk.x2-trk.x1)/L, uy=(trk.y2-trk.y1)/L;
      const dx=p.x-S.meanderDraft.startP.x, dy=p.y-S.meanderDraft.startP.y;
      const dNorm=(-uy*dx+ux*dy);
      const side=dNorm>=0?1:-1;
      const amp=Math.max(0.5, Math.min(10, Math.abs(dNorm)+1.0));
      S.meanderDraft.side=side;
      S.meanderDraft.amplitude=amp;
      if(typeof dpMeander==="function"){
        S.meanderDraft.result=dpMeander(trk,{
          targetDelta:S.meanderDraft.targetDelta,
          amplitude:amp,
          pitch:S.meanderDraft.pitch||1.2,
          side:side
        });
      }
      drawBientot();
      return;
    }
  }
  /* LA SONDE DE LA CARTE DE CHALEUR. Elle passe AVANT les modes de tracé :
     lire une valeur ne doit pas demander de quitter ce qu'on faisait. Elle ne
     RETOURNE PAS, elle non plus — le mode en cours garde la main derrière.
     `simDCSurvol` ne rend vrai que si l'on a changé de carreau, sans quoi on
     redessinerait la carte à chaque pixel parcouru. */
  if(typeof simDCSurvol==="function"&&
     simDCSurvol(p.x,p.y,(typeof simDCCoucheVoulue==="function")
                           ?simDCCoucheVoulue():S.active))drawBientot();
  if(S.mode==="zone"&&S.zoneDraft){zoneMove(p.x,p.y,e.shiftKey);drawBientot();return;}
  if(S.mode==="cut"&&S.cutDraft){cutMove(p.x,p.y,e.shiftKey);drawBientot();return;}
  if((S.mode==="edge"||S.mode==="decoupe"||S.mode==="interdit")&&S.edgeDraft){edgeMove(p.x,p.y,e.shiftKey);drawBientot();return;}
  if(S.mode==="track"&&S.route){
    const change=padsFiges(()=>updateRoute(p.x,p.y,true));
    if(curseurPose(S.route.end||S.route.pt)||change)drawBientot(true);
    return;
  }
  if(S.mode==="dpair"&&S.dp){dpUpdate(p.x,p.y);curseurPose(S.dp.end||S.dp.pt);drawBientot(true);return;}
  if(S.mode==="dpair"){
    /* Sans tracé en cours, on montre où la paire s'accrocherait : le milieu du
       couple d'ancres, et non la pastille la plus proche — une paire part
       d'entre les deux. */
    const q=dpPairAt(p.x,p.y,S.active);
    const a=q?dpAccroche(q,p.x,p.y,S.active,Math.max(px(20),20)):null;
    const h=a?{x:r3((a.P.x+a.N.x)/2),y:r3((a.P.y+a.N.y)/2)}:null;
    const bouge=curseurPose(h||{x:snapX(p.x),y:snapY(p.y)});
    if((h&&!S.hover)||(!h&&S.hover)||(h&&S.hover&&(h.x!==S.hover.x||h.y!==S.hover.y))){
      S.hover=h;drawBientot(true);
    }else if(bouge)drawBientot(true);
    return;
  }
  if(S.mode==="track"||S.mode==="via"){
    const m=padsFiges(()=>magnet(p.x,p.y,S.active))||(S.mode==="track"?trackBody(p.x,p.y,S.active,""):null);
    const h=m?{x:m.x,y:m.y}:null;
    const bouge=curseurPose(h||{x:snapX(p.x),y:snapY(p.y)});
    if((h&&!S.hover)||(!h&&S.hover)||(h&&S.hover&&(h.x!==S.hover.x||h.y!==S.hover.y))){
      S.hover=h;drawBientot(true);
    }else if(bouge)drawBientot(true);
  }
});
let dessousT=-1e9;
/* Termine un glissement de bout de piste ou de boîtier comme au relâchement :
   le relâchement, mais aussi un second doigt ou un pointercancel, qui sans
   cela laissaient la poussée en l'air et des pistes de longueur nulle. */
function dragFinir(){
  S.guides=[];
  const pousse=drag&&drag.moved&&(drag.move||drag.tend);
  const tires=drag&&drag.move&&drag.moved?[...S.sel.fps]:[];
  dragFinirGeste();
  if(tires.length&&typeof pousseAuDepot==="function")pousseAuDepot(tires);   // 57-pousse.js
  // geste buté ou refusé : la carte n'a pas bougé, l'étape posée au premier mouvement n'aurait rien à annuler
  if(pousse&&S.undo.length&&S.undo[S.undo.length-1]===serialize())S.undo.pop();
}
function dragFinirGeste(){
  if(drag&&drag.tend){
    if(drag.moved&&straightenTend(drag.tend,drag.landed))
      hint("Piste redressée sur le centre de l'arrivée : le coude a suivi.");
    pruneAfterDrag(drag.moved?drag.tend.ends.map(o=>o.t):[]);
    S.hover=null;
  }else if(drag&&drag.move&&drag.moved){
    const sh=drag.follow&&drag.follow.shove;
    S.dragShove=null;
    if(sh&&pnsApply(sh)){
      const n=(sh.lignes||[]).length, v=(sh.vias||[]).length;
      hint("Le cuivre voisin s'est écarté : "+n+" piste(s)"+(v?", "+v+" via(s)":"")+" poussée(s).");
    }
    // la liaison restée en faute est marquée, pas refaite (`25-liens.js`)
    rerouteHint(followCheck(drag.follow));
    const bouge=[...movedTracks()], avant=drag.diag;
    pruneAfterDrag(bouge);
    if(typeof capaViasAuto==="function")capaViasAuto([...S.sel.fps].map(fpById));   // vias de masse des capas (55-capa-vias.js)

    if(mitreAfterDrag(bouge,avant))
      hint("Le coude a repris son 45° : le chanfrein s'était replié en "+
           "raccourcissant la piste.");
  }else if(drag){
    if(drag.follow)pruneDeadTracks();
    if(drag.marquee)S.marquee=null;
  }
  S.dragShove=null;
  fanoutRelease(drag);
  drag=null;refreshPanels();draw();
}
/* Deux doigts restent (un troisième s'est levé, une paume) : le pincement se recale sur eux,
   sans quoi le premier mouvement faisait sauter la vue. */
function pinceRecaler(){
  if(PTR_PCB.size<2){PINCH_PCB=null;return;}
  const [p1,p2]=[...PTR_PCB.values()];
  PINCH_PCB={d:Math.max(1,Math.hypot(p1.x-p2.x,p1.y-p2.y)),mx:(p1.x+p2.x)/2,my:(p1.y+p2.y)/2,scale:S.scale,ox:S.ox,oy:S.oy};
}
cv.addEventListener("pointerup",e=>{
  cancelLongpress();
  SEL_TACT=null;
  if(TAP_PCB===e.pointerId){
    TAP_PCB=null;
    // le tap : l'action du contact se joue ici, comme un clic (sauf roulette ouverte entre-temps)
    if(!(typeof TR!=="undefined"&&TR&&TR.roue))
      cv.dispatchEvent(new PointerEvent("pointerdown",{pointerId:e.pointerId,pointerType:"mouse",clientX:e.clientX,clientY:e.clientY,
                                                       button:0,buttons:1,bubbles:true,cancelable:true,isPrimary:true}));
  }
  PTR_PCB.delete(e.pointerId);
  pinceRecaler();
  if(S.hlText){S.hlText=null;draw();}
  if(S.mode==="meander"&&S.meanderDraft){
    const d=S.meanderDraft;
    if(d.result&&d.result.tracks&&d.result.tracks.length>1){
      push();
      const idx=S.tracks.indexOf(d.track);
      if(idx>=0){
        S.tracks.splice(idx,1,...d.result.tracks);
        // la piste remplacée ne reste pas sélectionnée : ses segments neufs prennent sa place
        if(S.sel.tracks.delete(d.track))for(const t of d.result.tracks)S.sel.tracks.add(t);
        touch();
        refreshPanels();
        hint("Serpentin appliqué : +"+fmt(d.result.addedLen,2)+" mm ajoutés au tracé.");
      }
    }
    S.meanderDraft=null;
    draw();
    return;
  }
  if(drag&&drag.drawingEnd){
    drag=null;refreshPanels();draw();return;
  }
  if(S.silkDraft&&S.silkDraft.dragging){
    if(dist(S.silkDraft.x1,S.silkDraft.y1,S.silkDraft.x2,S.silkDraft.y2)>px(4)){
      push();
      const layer=(S.flip||S.active===S.cu-1)?"silkB":"silkT";
      const sh=S.silkShape||"line";
      const d={
        id:S.nextId++,
        shape:sh,
        type:sh,
        layer:layer,
        x1:S.silkDraft.x1, y1:S.silkDraft.y1,
        x2:S.silkDraft.x2, y2:S.silkDraft.y2,
        width:0.15
      };
      S.drawings.push(d);
      clearSel();
      if(!S.sel.drawings)S.sel.drawings=new Set();
      S.sel.drawings.add(d.id);
      S.silkDraft=null;
      touch();refreshPanels();draw();
      return;
    }else{
      S.silkDraft.dragging=false;
    }
  }
  if(drag&&(drag.tend||(drag.move&&drag.moved))){dragFinir();return;}
  if(drag&&drag.marquee){
    const m=S.marquee;
    const x1=Math.min(m.x1,m.x2),x2=Math.max(m.x1,m.x2);
    const y1=Math.min(m.y1,m.y2),y2=Math.max(m.y1,m.y2);
    if(x2-x1>px(3)||y2-y1>px(3)){
      for(const fp of S.fps){
        const b=fpBBox(fp);
        if(b.x1>=x1&&b.x2<=x2&&b.y1>=y1&&b.y2<=y2)S.sel.fps.add(fp.id);
      }
      for(const t of S.tracks){
        if(layerAlpha(t.l)<=0)continue;
        const b=trkBBox(t);
        if(b.x1>=x1&&b.x2<=x2&&b.y1>=y1&&b.y2<=y2)S.sel.tracks.add(t);
      }
      for(const v of S.vias)
        if(v.x>=x1&&v.x<=x2&&v.y>=y1&&v.y<=y2)S.sel.vias.add(v);
      /* Le cuivre plein entre aussi dans le lasso : sans cela une zone ne
         s'attrapait qu'à la souris posée sur son bord. */
      for(const z of S.zones){
        if(layerAlpha(z.l)<=0||z.pts.length<2)continue;
        const b=polyBBox(z.pts);
        if(b.x1>=x1&&b.x2<=x2&&b.y1>=y1&&b.y2<=y2)S.sel.zones.add(z);
      }
      for(const ct of S.cuts){
        if(layerAlpha(ct.l)<=0||ct.pts.length<2)continue;
        const b=polyBBox(ct.pts);
        if(b.x1>=x1&&b.x2<=x2&&b.y1>=y1&&b.y2<=y2)S.sel.cuts.add(ct);
      }
      for(const z of interditsListe()){             // zones interdites (38-interdits.js)
        const b=polyBBox(z.pts);
        if(b.x1>=x1&&b.x2<=x2&&b.y1>=y1&&b.y2<=y2){if(!S.sel.interdits)S.sel.interdits=new Set();S.sel.interdits.add(z);}
      }
      if(S.drawings){
        for(const d of S.drawings){
          if(!drwAlpha(d))continue;
          const bb=drwBBox(d), minX=bb.x1, maxX=bb.x2, minY=bb.y1, maxY=bb.y2;
          if(minX>=x1&&maxX<=x2&&minY>=y1&&maxY<=y2){
            if(!S.sel.drawings)S.sel.drawings=new Set();
            S.sel.drawings.add(d.id);
          }
        }
      }
      if(S.holes){
        for(const h of S.holes){
          if(h.x>=x1&&h.x<=x2&&h.y>=y1&&h.y<=y2){
            if(!S.sel.holes)S.sel.holes=new Set();
            S.sel.holes.add(h.id);
          }
        }
      }
    }else if(drag.zone){
      // lasso resté fermé : c'était un clic dans le plein d'une zone
      if(drag.add)toggleHit({zone:drag.zone});
      else S.sel.zones.add(drag.zone);
      if(drag.zone.net){S.hlNet=drag.zone.net;revealNet(drag.zone.net);}
    }
    filtreAppliquer();
    groupeEtendreSel();
    S.marquee=null;refreshPanels();draw();
  }
  // Ctrl/Maj sur un élément déjà pris, sans glisser : c'était un retrait
  if(drag&&drag.move&&!drag.moved&&drag.toggleOff){
    toggleHit(drag.toggleOff);groupeRetirerSel(drag.toggleOff);refreshPanels();draw();
  }
  /* Reclic, sans glisser, sur le seul objet pris : la sélection passe à l'objet
     du dessous, puis au suivant, et revient au premier. Le plein d'une zone et
     les repères n'en sont pas : ils ont leur propre geste. */
  const doubleClic=e.timeStamp-dessousT<400;dessousT=e.timeStamp;   // un double-clic n'est pas un reclic
  if(drag&&drag.move&&!drag.moved&&drag.dessous&&!doubleClic){
    const vus=new Set(), L=[];
    for(const c of hitTous(drag.x,drag.y,null)){
      const o=!c.inside&&!c.fpText&&(c.fp||c.track||c.via||c.zone||c.cut||c.hole||c.drawing||c.decoupe||c.interdit||(c.edge&&"bord"));
      if(o&&!vus.has(o)){vus.add(o);L.push(c);}
    }
    const k=L.findIndex(hitSelected);
    if(k>=0&&L.length>1){
      selectHit(L[(k+1)%L.length],false);groupeEtendreSel();refreshPanels();draw();
      hint("Objet du dessous pris ("+((k+1)%L.length+1)+"/"+L.length+") — recliquez pour le suivant.");
    }
  }
  const gele=drag&&drag.moved;
  drag=null;
  if(gele)draw();              // les plans gelés pendant le geste (zoneCanvas) se recalculent
});
cv.addEventListener("pointercancel",e=>{
  cancelLongpress();
  if(TAP_PCB===e.pointerId)TAP_PCB=null;
  SEL_TACT=null;
  PTR_PCB.delete(e.pointerId);
  pinceRecaler();
  if(drag)dragFinir();       // geste interrompu par le navigateur : terminé comme au relâchement
});
cv.addEventListener("contextmenu",e=>{
  e.preventDefault();
  if(S.route)commitRoute();
  else if(S.zoneDraft)closeZone();
  else if(S.edgeDraft)closeEdge();
  else{
    const ctx=typeof tactileRouletteClicDroit==="function"?tactileRouletteClicDroit(e.clientX,e.clientY):null;
    if(!ctx||ctx==="vide"){clearSel();S.hlNet=null;refreshPanels();draw();}
  }
});
cv.addEventListener("dblclick",e=>{
  if(S.dp)dpCommit();
  else if(S.route)commitRoute();
  else if(S.zoneDraft)closeZone();
  else if(S.edgeDraft)closeEdge();
  else if(e&&typeof hitTest==="function"){
    const r=cv.getBoundingClientRect();
    const p=s2w(e.clientX-r.left,e.clientY-r.top);
    const h=hitTest(p.x,p.y,e);
    if(h&&h.track){
      selectRun(h.track,e);
      if(h.track.net){S.hlNet=h.track.net;revealNet(h.track.net);}
      refreshPanels();draw();
    }
  }
});
cv.addEventListener("auxclick",e=>{if(e.button===1)e.preventDefault();});
cv.addEventListener("wheel",e=>{
  e.preventDefault();
  const r=cv.getBoundingClientRect(), mx=e.clientX-r.left, my=e.clientY-r.top;
  const b=s2w(mx,my);
  S.scale=clamp(S.scale*(e.deltaY<0?1.12:1/1.12),0.6,ZOOM_MAX);
  const a=s2w(mx,my);
  S.ox+=(mirX(a.x)-mirX(b.x))*S.scale;
  S.oy+=(a.y-b.y)*S.scale;
  drawVue();
},{passive:false});

/* Roulette du mode tactile (commun/tactile.js). Un appui long au stylet
   l'ouvre ; cette fonction lui dit ce qu'il y a sous la pointe, et prend
   l'élément s'il ne l'était pas, pour que ses commandes agissent sur lui.
   Un tracé en cours (piste, paire, zone, contour) : « occupe », la roulette
   propose alors de le terminer par le double-clic ci-dessus. */
function pcbRouletteCible(clientX,clientY,type){
  if(S.dp||S.route||S.zoneDraft||S.edgeDraft)return {occupe:true};
  /* Ouverte par le bouton « Roulette » de l'entête, sans pointe : la roulette
     de ce qui est déjà sélectionné, sans rien prendre ni lâcher. */
  if(clientX==null){
    const n=selCount();
    if(!n)return {ctx:"vide", titre:"Carte"};
    const o=S.sel.fps.size?null:([...S.sel.tracks][0]||[...S.sel.vias][0]);
    if(o)return {ctx:"fil", titre:n>1?n+" sél.":(o.net||(S.sel.tracks.size?"piste":"via")),
      actions:o.net?{netEntier:()=>selectNetRouting(o.net)}:{}};
    const fp=n===1&&S.sel.fps.size?fpById([...S.sel.fps][0]):null;
    return {ctx:"comp", titre:fp?fp.ref:n+" sél.", actions:{}};
  }
  const r=cv.getBoundingClientRect(), p=s2w(clientX-r.left,clientY-r.top);
  let h=hitTest(p.x,p.y,null);
  // une piste fine se vise mal au doigt : rien de net dessous, on cherche plus large
  if(!h||h.inside)h=pcbPisteProche(p.x,p.y,px(type==="touch"?22:14))||h;
  /* l'élément touché entre dans la sélection ; elle n'est remplacée que s'il
     n'en faisait pas partie et que « Multi » n'est pas enclenché */
  const prendre=(set,v)=>{
    if(set.has(v))return false;
    if(!(typeof tactileMultiActif==="function"&&tactileMultiActif()))clearSel();
    set.add(v);return true;
  };
  const fp=h&&(h.fp||h.fpText);
  if(fp){
    if(prendre(S.sel.fps,fp.id)){refreshPanels();draw();}
    return {ctx:"comp", titre:selCount()>1?selCount()+" sél.":fp.ref, actions:{}};
  }
  if(h&&(h.track||h.via)){
    const o=h.track||h.via;
    if(prendre(h.track?S.sel.tracks:S.sel.vias,o)){if(o.net)S.hlNet=o.net;refreshPanels();draw();}
    return {ctx:"fil", titre:o.net||(h.track?"piste":"via"),
      actions:o.net?{netEntier:()=>selectNetRouting(o.net)}:{}};
  }
  return {ctx:"vide", titre:"Carte"};
}
function pcbPisteProche(x,y,tol){
  let best=null,bd=tol;
  for(const v of S.vias){
    if(!viaVisible(v))continue;
    const d=dist(x,y,v.x,v.y)-v.d/2;
    if(d<=bd){bd=d;best={via:v};}
  }
  for(const t of S.tracks){
    if(layerAlpha(t.l)<=0)continue;
    // à distance égale, la couche active passe devant
    const d=trkDist(x,y,t)-t.w/2-(t.l===S.active?px(2):0);
    if(d<=bd){bd=d;best={track:t};}
  }
  return best;
}

/* ==========================================================================
   Clavier
   ========================================================================== */
/* Un champ de saisie garde ses lettres pour lui. On regarde la cible de
   l'événement ET le champ qui a réellement le focus : les deux peuvent
   diverger selon la façon dont la frappe arrive. */
function isField(n){
  const tag=(n&&n.tagName||"").toLowerCase();
  return tag==="input"||tag==="textarea"||tag==="select"||!!(n&&n.isContentEditable);
}
document.addEventListener("keydown",e=>{
  if(isField(e.target)||isField(document.activeElement))return;
  const k=e.key.toLowerCase();
  /* Fenêtre des règles ouverte : Échap la ferme, annuler et rétablir la
     traversent — c'est là qu'on vient de se tromper de cote — et rien d'autre
     n'agit sur la carte, qu'on ne voit pas. */
  if(typeof reIsOpen==="function"&&reIsOpen()){
    if(k==="escape"){e.preventDefault();reClose();return;}
    if((e.ctrlKey||e.metaKey)&&(k==="z"||k==="y")){
      e.preventDefault();
      (k==="y"||e.shiftKey)?redo():undo();
      reSync();
      return;
    }
    return;
  }
  if(e.key==="Tab"){e.preventDefault();S.coord.open?coordClose():coordOpen();return;}
  if((e.ctrlKey||e.metaKey)&&k==="z"){e.preventDefault();e.shiftKey?redo():undo();return;}
  if((e.ctrlKey||e.metaKey)&&k==="y"){e.preventDefault();redo();return;}
  /* Ctrl+S enregistre en local ; Ctrl+Maj+S sauvegarde le projet sur GitHub
     (lancé par WEB_SUITE, sinon c'est l'enregistrement simple) */
  if((e.ctrlKey||e.metaKey)&&k==="s"){e.preventDefault();e.shiftKey?saveProjetGithub():saveJson();return;}
  /* Ctrl+G groupe la sélection, Ctrl+Maj+G dissout ses groupes (27-groupes.js) */
  if((e.ctrlKey||e.metaKey)&&k==="g"){e.preventDefault();e.shiftKey?groupeDissoudre():groupeCreer();return;}
  if((e.ctrlKey||e.metaKey)&&k==="a"){
    e.preventDefault();
    S.fps.forEach(f=>S.sel.fps.add(f.id));
    S.tracks.forEach(x=>S.sel.tracks.add(x));
    S.vias.forEach(v=>S.sel.vias.add(v));
    S.zones.forEach(z=>S.sel.zones.add(z));
    S.cuts.forEach(x=>S.sel.cuts.add(x));
    if(S.drawings&&S.sel.drawings)S.drawings.forEach(d=>S.sel.drawings.add(d.id));
    if(!S.sel.holes)S.sel.holes=new Set();
    if(S.holes)S.holes.forEach(h=>S.sel.holes.add(h.id));
    filtreAppliquer();
    refreshPanels();draw();return;
  }
  // Ctrl+C sur du texte sélectionné appartient au navigateur : on ne lui prend
  // le raccourci que lorsqu'il n'y a rien à copier à l'écran
  if((e.ctrlKey||e.metaKey)&&k==="c"){
    const sel=window.getSelection&&window.getSelection();
    if(sel&&!sel.isCollapsed)return;
    e.preventDefault();copySelPcb();return;
  }
  if((e.ctrlKey||e.metaKey)&&k==="x"){e.preventDefault();cutSelPcb();return;}
  if((e.ctrlKey||e.metaKey)&&k==="v"){e.preventDefault();pasteClipPcb();return;}
  /* Ctrl+F cherche dans la carte, pas dans la page : les repères et les nets
     ne sont pas du texte du document HTML, la recherche du navigateur ne les
     trouverait jamais. Le raccourci prenait déjà `f` au passage — il
     retournait la sélection avant que le navigateur n'ouvre sa barre. */
  if((e.ctrlKey||e.metaKey)&&k==="f"){e.preventDefault();rpQOuvrir();return;}
  /* Toute autre combinaison avec Ctrl/Cmd ou Alt appartient au navigateur :
     sans ce garde-fou, Ctrl+R faisait pivoter la sélection puis rechargeait la
     page. */
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  /* 1 à 9 puis 0 pour la dixième ; Page ↑ / Page ↓ passent à la couche
     voisine — la seule façon d'atteindre les couches au-delà de dix au
     clavier. */
  {
    let i=-1;
    if(e.key>="1"&&e.key<="9")i=+e.key-1;
    else if(e.key==="0")i=9;
    else if(e.key==="PageUp")i=Math.max(0,S.active-1);
    else if(e.key==="PageDown")i=Math.min(S.cu-1,S.active+1);
    if(i>=0){
      if(i<S.cu){
        e.preventDefault();
        if(S.dp)dpToLayer(i);else routeToLayer(i);
        draw();
      }
      return;
    }
  }
  if(busTouche(k)){e.preventDefault();return;}       // Entrée, Échap, Retour arrière du bus (51-bus.js)
  switch(k){
    case "s":
      if(e.shiftKey){
        const nextShape={line:"rect",rect:"aplat",aplat:"text",text:"line"}[S.silkShape]||"line";
        S.silkShape=nextShape;
        setMode("silk");
        draw();
      }
      else setMode("select");
      break;
    case "t":setMode("track");break;
    case "w":largeurSuivante(e.shiftKey?-1:1);break;      // largeur suivante en plein tracé (46-edition.js)
    case "q":uniteBasculer();break;                       // mm ↔ mil, comme Q dans Altium
    case "v":
      if(S.dp){dpVia();dpUpdate(S.mouse.x,S.mouse.y);draw();}
      else if(S.route&&e.shiftKey)viaSuivante(1);        // taille de via suivante (46-edition.js)
      else if(S.route){routeViaCurseur();draw();}
      else setMode("via");
      break;
    /* P comme paire : le tracé couplé. Le raccourci ne prend rien à personne —
       la piste seule est en T, le via en V. */
    case "p":setMode("dpair");break;
    /* M comme meander / serpentin d'appariement de longueur. */
    case "m":setMode("meander");break;
    case "z":setMode("zone");break;
    case "x":setMode("cut");break;
    case "e":setMode(e.shiftKey?"decoupe":"edge");break;
    case "o":setMode("origin");break;
    case "a":pcbOuvrirExplorateurLib();break;
    /* K comme « kote » — C est pris par le copier, M par rien mais se confond
       avec le miroir du schématique. */
    case "k":setMode("mesure");break;
    /* Montrer la sélection sur le schéma resté ouvert dans un autre onglet.
       Le geste vit dans js/18-reperage.js, chargé après celui-ci. */
    case "l":if(typeof pcbMontrerAilleurs==="function")pcbMontrerAilleurs();break;
    // en plein glissement, le boîtier tourne et le geste continue (`25-liens.js`)
    case "r":if(!dragRotate(e.shiftKey?-1:1))rotateSel();break;
    case "f":if(S.route)finirTrace();else flipSel();break;
    case "d":mitreSel();break;
    case "u":unrouteSel();break;
    case "g":if(e.shiftKey)gridRapide();else setGrid(!S.showGrid);break;
    case "n":S.show.rats=!S.show.rats;$("bRats").classList.toggle("on",S.show.rats);draw();break;
    case "y":setFlip(!S.flip);break;
    case "h":setContrast((S.contrast+1)%4);break;
    /* Bascule de posture : « / » comme le routeur de KiCad, Espace pour la
       main gauche. Elle inverse l'arrangement que la géométrie a choisi, le
       temps du coude en cours. */
    case "/":
    case " ":
      /* Espace en plein glissement d'un boîtier : un quart de tour, comme dans
         Altium ; Maj+Espace : la conduite des pistes qui suivent */
      if(k===" "&&!S.route&&!S.dp&&e.shiftKey){cycleMoveEtch();e.preventDefault();break;}
      if(k===" "&&dragRotate(1)){e.preventDefault();break;}
      if(S.dp){
        S.dp.flip=!S.dp.flip;
        dpUpdate(S.mouse.x,S.mouse.y);draw();e.preventDefault();
        hint("Posture de la paire : « / » pour l'autre arrangement du coude.");
        break;
      }
      if(S.route){
        S.route.flip=!S.route.flip;
        updateRoute(S.mouse.x,S.mouse.y);draw();e.preventDefault();
        hint("Posture : "+(S.route.preview.length<2?"trajet direct"
             :routePosture(S.route,S.route.end||S.mouse)?"diagonale d'abord"
             :"portion droite d'abord")+" — « / » pour l'autre arrangement.");
      }
      break;
    case "escape":
      if(typeof silkMenuClose==="function")silkMenuClose();
      // Échap termine ce qui est en cours puis rend la main à la sélection
      if(drag&&drag.moved&&(drag.move||drag.tend)){
        // en plein glissement : on rend la carte d'avant le geste, sans laisser de « rétablir »
        // l'instantané du geste lui-même : undo() le jetterait s'il égale l'état présent (glissement
        // revenu au départ) et défairait l'action d'avant
        drag=null;S.dragShove=null;S.hover=null;
        {const avant=S.undo.pop();if(avant!=null){loadDoc(JSON.parse(avant),true);S.dirty=true;}}
        hint("Glissement annulé.");break;
      }
      if(S.dp)dpCommit();
      else if(S.route)commitRoute();
      else if(dessinAnnuler()){}
      else if(S.meanderDraft){S.meanderDraft=null;hint("Serpentin annulé.");}
      else if(S.zoneDraft){S.zoneDraft=null;hint("Zone abandonnée.");}
      else if(S.cutDraft){S.cutDraft=null;hint("Découpe abandonnée.");}
      else if(S.edgeDraft){hint(S.edgeDraft.decoupe?"Découpe abandonnée.":S.edgeDraft.interdit?"Zone interdite abandonnée.":"Contour abandonné.");S.edgeDraft=null;}
      else if(S.silkDraft){S.silkDraft=null;hint("Tracé de sérigraphie annulé.");}
      else if(S.aplatDraft){S.aplatDraft=null;hint("Aplat abandonné.");}
      else if(S.mode==="mesure"&&rpMesEnCours()){rpMesRaz();rpMesDire();draw();break;}
      else{clearSel();S.hlNet=null;refreshPanels();}
      if(S.mode!=="select")setMode("select");
      draw();
      break;
    case "enter":
      if(S.dp)dpCommit();
      else if(S.route)commitRoute();
      else if(S.zoneDraft)closeZone();
      else if(S.cutDraft)closeCut();
      else if(S.edgeDraft)closeEdge();
      else if(S.aplatDraft)closeAplat();
      break;
    case "backspace":
      if(S.dp){dpBack();e.preventDefault();}
      else if(S.route){backRoute();e.preventDefault();}
      else if(brouillonRecul()){draw();e.preventDefault();}
      break;
    case "delete":deleteSel();break;
  }
});

/* ==========================================================================
   Barre d'outils et bascules
   ========================================================================== */
function hint(t){$("fHint").textContent=t;}
function setMode(m){
  if(S.route&&m!=="track")commitRoute();
  if(S.dp&&m!=="dpair")dpCommit();
  if(S.coord.open&&!coordUsable())coordClose();
  if(S.zoneDraft&&m!=="zone")S.zoneDraft=null;
  if(m!=="zone")S.zoneSuivante=null;     // région pleine, plan divisé : le temps de l'outil (47-zones.js)
  if(m!=="interdit")S.interditKo=false;  // keep-out cuivre : le temps de l'outil (50-couches.js)
  if(S.cutDraft&&m!=="cut")S.cutDraft=null;
  if(S.edgeDraft&&m!==(S.edgeDraft.decoupe?"decoupe":S.edgeDraft.interdit?"interdit":"edge"))S.edgeDraft=null;
  if(S.silkDraft&&m!=="silk")S.silkDraft=null;
  if(S.aplatDraft&&(m!=="silk"||S.silkShape!=="aplat"))S.aplatDraft=null;
  if(S.meanderDraft&&m!=="meander")S.meanderDraft=null;
  if(S.dessinDraft&&m!==S.mode)S.dessinDraft=null;   // arc, cote en cours (49-dessin.js)
  if(S.bus&&m!=="bus")S.bus=null;                     // bus en cours (51-bus.js)
  /* La cote appartient au mode : la garder affichee en revenant a la selection
     laisserait une annotation qu'aucun geste ne reprend. */
  if(m!=="mesure"&&typeof rpMesRaz==="function")rpMesRaz();
  S.mode=m;S.hover=null;S.curseur=null;S.guides=[];
  if(m!=="zone")zoneMenuClose();
  if(m!=="meander"&&typeof meanderMenuClose==="function")meanderMenuClose();
  for(const [id,md] of [["mSelect","select"],["mTrack","track"],["mVia","via"],["mHole","hole"],
                        ["mDiff","dpair"],["mMeander","meander"],
                        ["mZone","zone"],["mSilk","silk"],["mEdge","edge"],["mDecoupe","decoupe"],["mInterdit","interdit"],["mOrigin","origin"],
                        ["mErase","cut"],["mMiter","miter"],["mDeroute","deroute"],["mMesure","mesure"],
                        ["mArc","arc"],["mTexteCu","texteCu"],["mPastille","pastille"],["mCote","cote"],["mBus","bus"]]){
    const b=$(id);
    if(b)b.classList.toggle("on",m===md);
  }
  $("fMode").textContent={select:"Sélection",track:"Piste",via:"Via",hole:"Trou NPTH",
                          dpair:"Paire différentielle",meander:"Serpentin (Appariement)",
                          zone:"Zone de cuivre",silk:"Sérigraphie",edge:"Contour de carte",
                          decoupe:"Découpe de carte",interdit:"Zone interdite",
                          origin:"Origine",cut:"Découpe de zone",miter:"Miter",deroute:"Dérouter la liaison",
                          mesure:"Mesure",arc:"Arc / cercle",texteCu:"Texte sur cuivre",
                          pastille:"Pastille libre",cote:"Cote",bus:"Bus (multi-pistes)"}[m]||m;
  cv.style.cursor="crosshair";
  hint({
    select:"Ctrl+clic (ou Maj+clic) ajoute à la sélection · glisser une piste emmène "+
           "la portion droite entière, les coudes voisins glissent sans changer d'angle "+
           "(Alt pendant le glissement les laisse sur place) · "+
           "D passe un angle droit en 45° · U déroute la sélection sans toucher aux empreintes · R pivote · F retourne · Ctrl+C/Ctrl+V copie-colle · Alt+clic insère un point sur une piste sélectionnée.",
    track:"Clic sur une pastille pour partir · V pose un via · 1-9, 0, Page ↑/↓ changent de couche · Tab saisit les coordonnées · Échap termine.",
    via:"Clic pour poser un via traversant, accroché à la pastille ou à la piste la plus proche.",
    hole:"Cliquez pour poser un trou mécanique non métallisé autonome (NPTH) hors empreinte · Échap annule.",
    dpair:"Clic sur une pastille de la paire pour partir — l'autre net est trouvé tout seul · "+
          "V pose les deux vias en éventail · « / » bascule la posture · 1-9, 0, Page ↑/↓ changent de couche · "+
          "arrivée sur les pastilles d'en face pour terminer · Échap dépose ce qui est tracé.",
    meander:"Cliquez et étirez une piste droite pour générer un serpentin d'appariement de longueur (accordéon) · Échap annule.",
    zone:"Clic pour chaque sommet, retour sur le premier point pour fermer · Maj contraint à 45° · Entrée ferme, Échap abandonne.",
    silk:S.silkShape==="text"
      ? "Cliquez sur la carte pour poser un texte de sérigraphie · Échap annule."
      : S.silkShape==="aplat"
      ? "Aplat de sérigraphie : un clic par sommet · deux coins puis Entrée pour un rectangle plein · retour sur le premier point (ou Entrée) pour fermer · Maj pour 45°/90° · Échap abandonne."
      : "Cliquez et glissez (ou deux clics) pour tracer un trait de sérigraphie (F.SilkS/B.SilkS) · Maj contraint à l'horizontale/verticale/45° · Échap annule.",
    edge:"Dessinez le contour de la carte, sommet par sommet · retour sur le premier point pour fermer · Maj contraint à 45°.",
    interdit:"Zone interdite de la face regardée : un clic par sommet, ou deux coins puis Entrée · retour sur le premier point pour fermer · Échap abandonne.",
    origin:"Cliquez le point qui servira d'origine — une pastille proche l'attire.",
    cut:"Découpe de zone de cuivre : un clic par sommet, retour sur le premier point (ou Entrée) pour fermer · Maj contraint à 45° · Retour arrière annule le dernier · Échap abandonne.",
    deroute:"Touchez une piste : son chemin jusqu'aux deux pastilles qu'elle relie est supprimé, le reste du net reste · Ctrl+Z annule · Échap revient à la sélection.",
    miter:"Clic sur un coin du contour, d'une découpe ou d'un coude de piste de la couche active : il s'arrondit "+
          "au rayon réglé sous Carte > Forme de la carte (négatif : chanfrein droit) · Ctrl+Z annule · Échap revient à la sélection.",
    mesure:"Cliquez le premier point, puis le second : la cote se fige · les pastilles, "+
           "les vias et les sommets de piste de la couche active attirent le point · "+
           "un nouveau clic repart d'ailleurs · Échap efface."
  }[m]);
  draw();
}
function setGrid(v){
  S.showGrid=!!v;
  $("bGrid").classList.toggle("on",S.showGrid);
  if(typeof profilNoter==="function")profilNoter();
  draw();
}
/* Pas d'accrochage : une seule porte d'entrée pour le menu de la barre
   d'outils, celui du panneau Règles et le pied de page. */
/* Des millimètres ronds d'abord, plus les deux pas impériaux dont on ne peut
   pas se passer : 1,27 et 2,54 mm (0,05 et 0,1 pouce), l'écartement des
   broches de la plupart des boîtiers traversants. */
const GRID_STEPS=[0.05,0.1,0.25,0.5,1,1.27,2,2.54,5];
/* Le point où le clic posera vraiment, et ses coordonnées dans le pied de page :
   la croix du pointeur, elle, suit la souris entre les nœuds. Rend vrai s'il a bougé. */
function curseurPose(q){
  const a=S.curseur, bouge=!a||a.x!==q.x||a.y!==q.y;
  S.curseur={x:q.x,y:q.y};
  if(bouge)S.guides=accrocheGuides(q,S.route?S.route.layer:S.active);
  $("fX").textContent=fmtU(ux(q.x));
  $("fY").textContent=fmtU(uy(q.y));
  return bouge;
}
function setGridStep(v){
  const g=parseFloat(v);
  if(!Number.isFinite(g)||g<=0||g===S.grid)return;
  S.grid=g;
  updateGridInfo();
  if(typeof profilNoter==="function")profilNoter();
  hint("Grille d'accrochage : "+String(r3(g)).replace(".",",")+" mm.");
  if(S.route)updateRoute(S.mouse.x,S.mouse.y);
  if(S.dp)dpUpdate(S.mouse.x,S.mouse.y);
  draw();
}
/* Les pas rapides (Maj+G), comme les « fast grids » de KiCad : le pas de
   travail, et le pas fin pour sortir d'un boîtier serré sans passer par le menu. */
const GRID_RAPIDES=[0.1,0.5,1];
/* Maj+G : 0,1 → 0,5 → 1 → 0,1 mm, comme la touche G d'Altium ; depuis un autre pas, 0,5 mm. */
function gridRapide(){
  const i=GRID_RAPIDES.indexOf(S.grid);
  setGridStep(i<0?0.5:GRID_RAPIDES[(i+1)%GRID_RAPIDES.length]);
}
/* L'angle imposé aux pistes se range avec le document : il décrit la carte, au
   même titre que l'isolation ou la marge de bord, et se défait donc d'un
   Ctrl+Z. Le tracé en cours s'y remet aussitôt, sans qu'on ait à bouger la
   souris. Rien de ce qui est déjà posé ne bouge : la règle vaut pour la suite. */
function setCornerMode(m){
  if(!CORNER_MODES[m]||m===cornerMode())return;
  if(!S.route&&!S.dp)push();   // push dépose le tracé en cours : la règle changée en plein tracé part avec son étape
  S.rule.corner=m;
  touch();
  if(S.route){S.route.flip=false;updateRoute(S.mouse.x,S.mouse.y);}
  reSync();draw();
  hint("Angle des pistes : "+CORNER_MODES[m]+
       (m==="free"?" — le tracé ne contraint plus rien."
        :" — « / » bascule l'arrangement du coude."));
}
function buildGridMenu(){
  const sel=$("selGrid");
  if(!sel)return;
  sel.innerHTML=GRID_STEPS.map(g=>
    '<option value="'+g+'"'+(g===S.grid?" selected":"")+'>Grille '+
    String(g).replace(".",",")+' mm</option>').join("");
}
function setFlip(v){
  v=!!v;
  /* Retourner la carte, c'est aussi prendre en main la face qu'on regarde :
     une couche externe passe à l'autre, une couche interne reste. */
  if(v!==S.flip&&S.cu>1&&(S.active===0||S.active===S.cu-1))setActive(v?S.cu-1:0);
  S.flip=v;
  $("bView").innerHTML="Vue : "+(S.flip?"dessous":"dessus")+' <kbd>Y</kbd>';
  $("bView").classList.toggle("on",S.flip);
  if(typeof profilNoter==="function")profilNoter();
  draw();
}
function setFaceOpp(v){
  S.faceOpp=v;
  $("bFaceOpp").innerHTML="Face opposée : "+["normale","atténuée","masquée"][v];
  $("bFaceOpp").classList.toggle("on",v>0);
  if(typeof profilNoter==="function")profilNoter();
  draw();
}
function setContrast(v){
  S.contrast=v;
  const n=["complet","atténué","couche seule","cuivre final"][v];
  $("bContrast").innerHTML="Contraste : "+n+' <kbd>H</kbd>';
  $("bContrast").classList.toggle("on",v>0);
  if(typeof profilNoter==="function")profilNoter();
  draw();
}
function setActive(i){
  S.active=clamp(i,0,S.cu-1);
  if(!S.cuL[S.active].vis){S.cuL[S.active].vis=true;buildLayers();}
  buildTabs();buildLayers();buildActiveLayer();draw();
}

