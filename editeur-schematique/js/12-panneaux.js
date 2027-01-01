/* =============================================================================
   editeur-schematique — 12-panneaux.js
   Panneau Propriétés, nomenclature et liste des nets
   ============================================================================= */
"use strict";
/* ==========================================================================
   Propriétés + nomenclature
   ========================================================================== */
/* Bloc « net » du panneau : nom modifiable, liste des nœuds, sélection du net.
   Le nom est stocké comme label sur un segment (w.net) — comme une étiquette
   posée sur le fil dans un outil du métier. Un symbole d'alimentation ou une
   étiquette de net l'emporte : le champ est alors en lecture seule. */
function netBlock(net){
  if(!net)return "";
  const imposed = net.src>=2;
  const srcTxt = net.global?"symbole global (alimentation ou étiquette globale)"
                          :"étiquette de net";
  const nodes = net.nodes.slice()
    .sort((a,b)=>triFr(String(a.ref),String(b.ref)))
    .map(n=>n.ref+"."+(n.pad==null?n.pin:n.pad)+(n.label?" ("+n.label+")":""));
  const aw=net.anchorWire||null;
  const hidden=!!(aw&&aw.lblHide), moved=!!(aw&&aw.lblOff);
  let h='<div class="prop"><label>Net</label>'+
    '<input id="pNet" value="'+esc(net.named?net.name:"")+'" '+
    'placeholder="'+esc(net.name)+(net.named?"":" (auto)")+'" '+
    (imposed?'disabled ':'')+'>'+
    '<div class="row"><button class="tb" id="pNetSel">Sélectionner le net</button></div>'+
    '<div class="row"><button class="tb'+(hidden?" on":"")+'" id="pNetHide">'+
      (hidden?"Étiquette masquée":"Masquer l'étiquette")+'</button>'+
      (moved?'<button class="tb" id="pNetHome">Replacer l\'étiquette</button>':"")+
    '</div></div>'+
    (net.named?'<div class="prop"><label>Classe du net</label>'+netClassSelect(nomNetlistDuNet(net))+'</div>'+
      /* les contraintes que le PCB tiendra (27-contraintes.js) */
      '<div class="prop"><label>Contraintes pour le PCB</label>'+
        '<div class="pinnote" id="pNetCm">'+(typeof schCmResumeNet==="function"&&schCmResumeNet(nomNetlistDuNet(net))
          ?esc(schCmResumeNet(nomNetlistDuNet(net))):"aucune")+'</div>'+
        '<div class="row"><button class="tb" id="pNetCmBtn">Contraintes du net…</button></div></div>':"");
  const g=docGroupOf(net);
  h+='<div class="pinnote">'+
     (net.global
       ? "<b>Net global</b> : présent sur "+(g?sheetList(g.pages):"cette feuille")+
         " — le même nom relie les feuilles.<br>"
       : "Net local à cette feuille. Pour le faire communiquer avec une autre "+
         "feuille, posez une <b>étiquette globale</b>.<br>")+
     (imposed?"Nom fourni par le "+srcTxt+" : modifiez la valeur du symbole pour le renommer.<br>"
             :"Saisir un nom pose une étiquette sur le fil ; vider le champ rend le net anonyme.<br>")+
     (net.conflict?'<span class="warn">Conflit de noms : '+esc(net.names.join(" / "))+'</span><br>':"")+
     '<b>'+nodes.length+(nodes.length>1?" nœuds":" nœud")+'</b>'+
     (nodes.length?" : "+esc(nodes.join(" · ")):"")+
     (net.powers.length?"<br>"+net.powers.length+" symbole(s) d'alimentation / étiquette(s).":"")+
     '</div>';
  return h;
}
/* Le détail d'une sélection mêlée : qui est dedans, pas seulement combien. */
function selResume(els,wires,drawings){
  const bloc=(titre,ls)=>ls.length?'<div class="pinnote"><b>'+titre+' · '+ls.length+'</b><br>'+
    ls.slice(0,30).map(esc).join("<br>")+(ls.length>30?"<br>… +"+(ls.length-30):"")+'</div>':"";
  const N=nets(), parNet=new Map();
  for(const w of wires){
    const n=N.byWire.get(w), nom=n?n.name:"sans net", r=parNet.get(nom)||{n:0,l:0};
    r.n++;r.l+=(Math.abs(w.x2-w.x1)+Math.abs(w.y2-w.y1))/G;
    parNet.set(nom,r);
  }
  return bloc("Composants",els.map(el=>{
      const def=defOf(el.type);
      return [def.noRef?"":el.ref,el.value,def.n].filter(Boolean).join(" · ");
    }))+
    bloc("Nets",[...parNet].map(([nom,r])=>nom+" · "+r.n+(r.n>1?" fils":" fil")+" · "+(Math.round(r.l*10)/10)+" pas"))+
    bloc("Dessins",drawings.map(d=>{
      const w=Math.abs(d.x2-d.x1)/G, h=Math.abs(d.y2-d.y1)/G;
      return (d.shape==="rect"?"Rectangle "+w.toFixed(1)+" × "+h.toFixed(1):"Trait "+Math.hypot(w,h).toFixed(1))+" mm"+
        (d.label?" · "+d.label:"");
    }));
}
function wireInfo(wires){
  const isBus=wires.some(w=>w.bus);
  const total=wires.reduce((s,w)=>s+Math.abs(w.x2-w.x1)+Math.abs(w.y2-w.y1),0)/G;
  const len=(Math.round(total*10)/10)+" pas";
  const N=nets(), own=new Set();
  for(const w of wires){const n=N.byWire.get(w);if(n)own.add(n);}
  const netHtml = own.size===1 ? netBlock([...own][0])
    : own.size>1 ? '<div class="prop"><label>Nets</label><input value="'+own.size+' nets" disabled></div>'
    : "";
  if(wires.length>1){
    return '<div class="prop"><label>Sélection</label>'+
      '<input value="'+wires.length+(isBus?' segments de bus':' fils')+'" disabled></div>'+
      netHtml+
      '<div class="prop"><label>Longueur cumulée</label><input value="'+len+'" disabled>'+
      '<div class="row"><button class="tb" id="pDel">Supprimer</button></div></div>'+
      '<div class="pinnote">Glisser un '+(isBus?'bus':'fil')+' le déplace ; les segments raccordés à ses '+
      'extrémités s\'étirent pour rester connectés. Ctrl+clic ajoute ou retire un '+
      'élément de la sélection.</div>'+
      (own.size>1?selResume([],wires,[]):"");
  }
  const w=wires[0];
  const kind=w.bus?"Bus":"Fil";
  const dir=(w.x1===w.x2)?kind+" vertical":(w.y1===w.y2)?kind+" horizontal":kind+" oblique";
  const pt=(x,y)=>Math.round(x/G)+" , "+Math.round(y/G);

  let extraSection = "";
  if(w.bus){
    const signaux = (typeof schDevelopperSignauxBus === "function") ? schDevelopperSignauxBus(w.net) : [];
    const occupes = (typeof schSignauxOccupesSurBus === "function") ? schSignauxOccupesSurBus(w) : new Set();
    const chips = signaux.map(s => {
      const isOcc = occupes.has(s);
      return '<span style="display:inline-block; font-family:var(--mono); font-size:10px; padding:2px 6px; border-radius:3px; margin:2px; '+
        (isOcc ? 'background:#09242b; border:1px solid #00c4df; color:#8af0ff;' : 'background:#1f242d; border:1px solid #374151; color:#9ca3af;') +
        '">' + esc(s) + (isOcc ? ' ✓' : '') + '</span>';
    }).join("");

    extraSection = '<div class="prop"><label>Faisceau de bus ('+signaux.length+' signaux)</label>' +
      '<div style="background:var(--bg); border:1px solid var(--border2); border-radius:4px; padding:6px; max-height:80px; overflow-y:auto;">' +
      (chips || '<span style="color:var(--txt-dim); font-size:11px;">Aucun signal déduit (nommez le bus ex: D[0..7])</span>') +
      '</div></div>' +
      '<div class="prop"><div class="row"><button class="tb on" id="pBusTap" style="background:#00c4df; color:#0b0d11; font-weight:bold;">⚡ Piquer un signal</button>' +
      '<button class="tb" id="pBusAlias" title="Alias de bus du document : un nom (MEM) pour une liste de membres (A[0..7], D[0..7], WR)">Alias de bus…</button></div></div>';
  } else {
    const piq = (typeof schPiquageSurFil === "function") ? schPiquageSurFil(w) : null;
    if(piq){
      const signaux = (typeof schDevelopperSignauxBus === "function") ? schDevelopperSignauxBus(piq.busName) : [];
      let opts = '<option value="">— personnalisé / autre —</option>';
      for(const s of signaux){
        opts += '<option value="'+esc(s)+'"'+(w.net === s ? ' selected' : '')+'>'+esc(s)+'</option>';
      }
      extraSection = '<div class="prop"><label>Piquage du bus « '+esc(piq.busName)+' »</label>' +
        '<select id="pPiqSelect" style="margin-top:4px;">' + opts + '</select>' +
        '</div>';
    }
  }

  return '<div class="prop"><label>Sélection</label><input value="'+dir+'" disabled></div>'+
    netHtml+
    extraSection+
    '<div class="prop"><label>Départ (pas de grille)</label><input value="'+esc(pt(w.x1,w.y1))+'" disabled></div>'+
    '<div class="prop"><label>Arrivée</label><input value="'+esc(pt(w.x2,w.y2))+'" disabled></div>'+
    '<div class="prop"><label>Longueur</label><input value="'+len+'" disabled>'+
    '<div class="row"><button class="tb" id="pDel">Supprimer</button></div></div>'+
    '<div class="pinnote">Étiquette de '+(w.bus?'bus (ex: D[0..7])':'net')+
    ' : la glisser la déplace, un double-clic '+
    'la remet en place.<br>Saisir une poignée d\'extrémité étire le segment ; '+
    'saisir le milieu déplace le '+(w.bus?'bus':'fil')+' entier. Alt+glisser détache le fil de ses voisins.</div>';
}
/* Sélecteur de boîtier en deux temps : la base (SOIC, SOT-23, 0603…) puis le
   brochage. Bases conseillées pour le type de symbole en tête de liste, et ✓
   sur celles qui existent dans le brochage du symbole. */
function pkgField(el){
  const cur=el.pkg||"";
  const known=pkgKnown(cur);
  const custom=!!cur&&!known;
  const parsed=known?pkgBaseOf(cur):null;
  const base=parsed?parsed.base:null;
  const n=pinCount(el);

  let h='<div class="prop"><label>Boîtier</label><select id="pPkgB">'+
    '<option value=""'+(cur?"":" selected")+'>— aucun —</option>';
  for(const g of pkgBaseList(el)){
    h+='<optgroup label="'+esc(g.fam)+'">';
    for(const x of g.bases)
      h+='<option value="'+esc(x.base.b)+'"'+(base===x.base?" selected":"")+'>'+
         esc(x.base.b)+(x.fit?" ✓":"")+
         (x.base.note?" — "+esc(x.base.note):"")+'</option>';
    h+='</optgroup>';
  }
  h+='<option value="__custom"'+(custom?" selected":"")+'>Personnalisé…</option></select>';

  // deuxième menu : brochage de la base retenue
  const pins=pkgPinsFor(base,el);
  const show=pins.length>0;
  h+='<select id="pPkgN" style="margin-top:6px'+(show?"":";display:none")+'">';
  if(show){
    if(base.free&&parsed&&parsed.pins&&!pins.includes(parsed.pins))
      h+='<option value="'+parsed.pins+'" selected>'+parsed.pins+' broches</option>';
    for(const v of pins)
      h+='<option value="'+v+'"'+((parsed&&parsed.pins===v)?" selected":"")+'>'+
         v+' broches'+(v===n?" ✓":"")+'</option>';
    if(base.free)h+='<option value="__free">autre nombre…</option>';
  }
  h+='</select>';
  h+='<input id="pPkgFree" type="number" min="1" max="4000" placeholder="nombre de billes"'+
     ' style="margin-top:6px;display:none">';
  h+='<input id="pPkgTxt" placeholder="ex. SOD-123, TO-3" value="'+esc(custom?cur:"")+'"'+
     ' style="margin-top:6px'+(custom?"":";display:none")+'">';
  h+='</div>';

  const expPins = base ? (base.pinCount || (base.flat ? 2 : null)) : null;
  if(base&&base.flat&&expPins!==null&&n!==expPins)
    h+='<div class="pinnote"><span class="warn">'+esc(base.b)+' est un boîtier à '+
       expPins+' borne'+(expPins>1?'s':'')+', le symbole en a '+n+'.</span></div>';
  else if(parsed&&parsed.pins&&n&&parsed.pins!==n)
    h+='<div class="pinnote"><span class="warn">'+esc(cur)+' a '+parsed.pins+
       ' broches, le symbole en a '+n+'.</span> Volontaire ? sinon prenez un '+
       'brochage marqué ✓.</div>';
  else if(cur&&!known)
    h+='<div class="pinnote">Boîtier hors bibliothèque : conservé tel quel dans la '+
       'nomenclature et la netlist.</div>';
  return h;
}
function bindPkgField(el){
  const bs=document.getElementById("pPkgB");
  if(!bs)return;
  const ns=document.getElementById("pPkgN"),
        fr=document.getElementById("pPkgFree"),
        tx=document.getElementById("pPkgTxt");
  const set=v=>{
    const n=v?String(v).slice(0,PKG_MAX):"";
    if(n!==(el.pkg||"")&&PROP_FRAPPE!==el){push();PROP_FRAPPE=el;}   // une étape, comme repère et valeur
    if(n)el.pkg=n;else delete el.pkg;
    buildList();
  };
  const baseOf=()=>PKG_BASES.find(b=>b.b===bs.value)||null;
  bs.onchange=()=>{
    tx.style.display="none";fr.style.display="none";
    if(bs.value==="__custom"){
      ns.style.display="none";
      if(!tx.value)tx.value=el.pkg||"";   // part du boîtier en place, sans l'effacer
      tx.style.display="";tx.focus();
      return;
    }
    const b=baseOf();
    if(!b){ns.style.display="none";set("");refreshPanels();return;}
    // brochage retenu : celui du symbole s'il existe, sinon le premier proposé
    const pins=pkgPinsFor(b,el);
    const n=pinCount(el);
    const pick=pins.includes(n)?n:pins[0];
    set(pkgName(b,pick));
    refreshPanels();          // le second menu se reconstruit pour la nouvelle base
  };
  if(ns)ns.onchange=()=>{
    const b=baseOf();
    if(!b)return;
    if(ns.value==="__free"){
      fr.style.display="";fr.value=pinCount(el)||"";fr.focus();
      if(fr.value)set(pkgName(b,+fr.value));
      return;
    }
    fr.style.display="none";
    set(pkgName(b,+ns.value));
    refreshPanels();
  };
  if(fr)fr.oninput=()=>{
    const b=baseOf();
    const v=Math.max(1,Math.min(4000,Math.round(+fr.value||0)));
    if(b&&v)set(pkgName(b,v));
  };
  if(tx)tx.oninput=()=>set(tx.value);
}
/* Le panneau se reconstruit entièrement à chaque rafraîchissement. Sans
   précaution, saisir le nom d'une étiquette de net revenait à taper une lettre,
   perdre le champ — donc le focus — et voir les lettres suivantes prises pour
   des raccourcis : « V » repassait en sélection, « W » en tracé de fil. On note
   donc le champ actif et la position du curseur avant, on les rend après. */
function propsFocus(){
  const box=document.getElementById("props"), a=document.activeElement;
  if(!box||!a||!a.id||!box.contains(a))return null;
  const f={id:a.id};
  try{f.s=a.selectionStart;f.e=a.selectionEnd;}catch(_){}
  return f;
}
function propsRefocus(f){
  if(!f)return;
  const el=document.getElementById(f.id);
  if(!el||typeof el.focus!=="function")return;
  el.focus();
  if(f.s!=null&&typeof el.setSelectionRange==="function")
    try{el.setSelectionRange(f.s,f.e);}catch(_){}
}
/* Un champ validé (Tab, Entrée, clic ailleurs) referme l'étape de saisie : sans cela,
   repère puis valeur — ou boîtier — du même composant ne faisaient qu'une étape, et
   Ctrl+Z après la seconde saisie défaisait aussi la première. */
document.getElementById("props").onchange=()=>{PROP_FRAPPE=null;};
function refreshPanels(){
  const _focus=propsFocus();
  pruneSel();
  const box=document.getElementById("props");
  const els=selEls(), wires=selWires(), drawings=selDrawings();
  if(drawings.length===1&&!els.length&&!wires.length){
    const d=drawings[0];
    const isRect=d.shape==="rect";
    const dx=Math.abs(d.x2-d.x1)/G, dy=Math.abs(d.y2-d.y1)/G;
    const len=Math.round(Math.hypot((d.x2-d.x1)/G,(d.y2-d.y1)/G)*10)/10;
    const inclus = isRect && typeof schComposantsDansZone === "function" ? schComposantsDansZone(d) : [];

    box.innerHTML=
      '<div class="prop"><label>Forme</label>'+
      '<select id="pDShape">'+
      '<option value="line"'+(!isRect?" selected":"")+'>Trait (segment)</option>'+
      '<option value="rect"'+(isRect?" selected":"")+'>Rectangle (cadre)</option>'+
      '</select></div>'+
      (isRect ? (
        '<div class="prop"><label style="display:flex;align-items:center;gap:8px;cursor:pointer;-webkit-user-select:none;user-select:none;font-weight:600;color:var(--txt);">'+
        '<input type="checkbox" id="pDIsZone"'+(d.isZone||d.category||(d.label&&d.isZone===undefined)?' checked':'')+' style="width:16px;height:16px;accent-color:var(--yellow);"> '+
        'Zone fonctionnelle (Room)</label></div>'+
        '<div class="prop"><label>Catégorie</label>'+
        '<select id="pDCategory">'+
        '<option value="Alimentation"'+((d.category||"Alimentation")==="Alimentation"?' selected':'')+'>Alimentation / Régulation</option>'+
        '<option value="Microcontrôleur"'+(d.category==="Microcontrôleur"?' selected':'')+'>Microcontrôleur / Numérique</option>'+
        '<option value="Analogique"'+(d.category==="Analogique"?' selected':'')+'>Analogique / Capteurs / Audio</option>'+
        '<option value="Puissance"'+(d.category==="Puissance"?' selected':'')+'>Étage de puissance / Moteurs</option>'+
        '<option value="Communication"'+(d.category==="Communication"?' selected':'')+'>Bus / Communication (I2C, SPI...)</option>'+
        '<option value="Filtrage"'+(d.category==="Filtrage"?' selected':'')+'>Filtrage / Protections ESD</option>'+
        '</select></div>'+
        '<div class="prop"><label>Composants capturés ('+inclus.length+')</label>'+
        '<div style="font-family:var(--mono);font-size:11px;color:'+(inclus.length?'var(--yellow)':'var(--txt-dim)')+';background:var(--bg);padding:5px 8px;border-radius:4px;border:1px solid var(--border2);max-height:60px;overflow-y:auto;">'+
        (inclus.length ? esc(inclus.join(', ')) : 'Aucun (déposez des composants dans le cadre)')+
        '</div></div>'
      ) : '')+
      '<div class="prop"><label>Style de trait</label>'+
      '<select id="pDStyle">'+
      '<option value="dashed"'+(d.style==="dashed"?" selected":"")+'>Tirets (délimitation)</option>'+
      '<option value="solid"'+(d.style==="solid"?" selected":"")+'>Continu (plein)</option>'+
      '<option value="dotted"'+(d.style==="dotted"?" selected":"")+'>Pointillés</option>'+
      '</select></div>'+
      '<div class="prop"><label>Épaisseur</label>'+
      '<select id="pDWidth">'+
      '<option value="1.5"'+(d.width===1.5?" selected":"")+'>Fine (1,5 px)</option>'+
      '<option value="2"'+(d.width===2||!d.width?" selected":"")+'>Standard (2 px)</option>'+
      '<option value="3"'+(d.width===3?" selected":"")+'>Épaisse (3 px)</option>'+
      '<option value="4"'+(d.width===4?" selected":"")+'>Très épaisse (4 px)</option>'+
      '</select></div>'+
      '<div class="prop"><label>Couleur</label>'+
      '<select id="pDColor">'+
      '<option value="#f59e0b"'+(d.color==="#f59e0b"?" selected":"")+'>Ambre / Alim (#f59e0b)</option>'+
      '<option value="#2f86cc"'+(d.color==="#2f86cc"?" selected":"")+'>Bleu MCU (#2f86cc)</option>'+
      '<option value="#10b981"'+(d.color==="#10b981"?" selected":"")+'>Vert Analogique (#10b981)</option>'+
      '<option value="#ef4444"'+(d.color==="#ef4444"?" selected":"")+'>Rouge Puissance (#ef4444)</option>'+
      '<option value="#a855f7"'+(d.color==="#a855f7"?" selected":"")+'>Violet Bus (#a855f7)</option>'+
      '<option value="#6b7280"'+(d.color==="#6b7280"||!d.color?" selected":"")+'>Gris délimitation (#6b7280)</option>'+
      '</select></div>'+
      '<div class="prop"><label>Nom / Libellé de zone</label>'+
      '<input id="pDLabel" placeholder="Ex: ALIMENTATION 5V, MCU..." value="'+esc(d.label||"")+'"></div>'+
      '<div class="prop"><label>Dimensions</label>'+
      '<div style="font-family:var(--mono);font-size:11px;color:var(--txt-dim);padding:4px 0">'+
      'X1: '+(d.x1/G).toFixed(1)+' · Y1: '+(d.y1/G).toFixed(1)+' mm<br>'+
      'X2: '+(d.x2/G).toFixed(1)+' · Y2: '+(d.y2/G).toFixed(1)+' mm<br>'+
      (isRect ? ('Largeur : '+dx.toFixed(1)+' · Hauteur : '+dy.toFixed(1)+' mm') : ('Longueur : '+len+' mm'))+
      '</div></div>'+
      '<div class="row"><button class="tb" id="pDDel">Supprimer le '+(isRect?"rectangle":"trait")+'</button></div>';

    const sShape=document.getElementById("pDShape");
    if(sShape) sShape.onchange=e=>{push();d.shape=e.target.value;d.type=d.shape;
      if(d.shape!=="rect"){delete d.isZone;delete d.category;}   // un trait n'est pas une zone (la case disparaît)
      refreshPanels();draw();};
    const cIsZone=document.getElementById("pDIsZone");
    if(cIsZone) cIsZone.onchange=e=>{
      push();
      d.isZone = e.target.checked;
      if(!d.isZone) delete d.category;      // décochée, elle ne revient pas par sa catégorie
      if(d.isZone){
        if(!d.category) d.category="Alimentation";
        if(!d.color||d.color==="#6b7280") d.color="#f59e0b";
        if(!d.label) d.label="ALIMENTATION";
      }
      refreshPanels();draw();
      if(typeof SCHEMA_PATTERNS!=="undefined"&&SCHEMA_PATTERNS.analyser) SCHEMA_PATTERNS.analyser(150);
    };
    const sCat=document.getElementById("pDCategory");
    if(sCat) sCat.onchange=e=>{
      push();
      d.category=e.target.value;
      d.isZone=true;
      if(d.category==="Alimentation") d.color="#f59e0b";
      else if(d.category==="Microcontrôleur") d.color="#2f86cc";
      else if(d.category==="Analogique") d.color="#10b981";
      else if(d.category==="Puissance") d.color="#ef4444";
      else if(d.category==="Communication") d.color="#a855f7";
      refreshPanels();draw();
      if(typeof SCHEMA_PATTERNS!=="undefined"&&SCHEMA_PATTERNS.analyser) SCHEMA_PATTERNS.analyser(150);
    };
    const sStyle=document.getElementById("pDStyle");
    if(sStyle) sStyle.onchange=e=>{push();d.style=e.target.value;draw();};
    const sWidth=document.getElementById("pDWidth");
    if(sWidth) sWidth.onchange=e=>{push();d.width=+e.target.value;draw();};
    const sColor=document.getElementById("pDColor");
    if(sColor) sColor.onchange=e=>{
      push();d.color=e.target.value;draw();
      if(typeof SCHEMA_PATTERNS!=="undefined"&&SCHEMA_PATTERNS.analyser) SCHEMA_PATTERNS.analyser(150);
    };
    const iLabel=document.getElementById("pDLabel");
    /* l'étape se prend avant la première frappe : prise à la validation, elle gardait
       le nouveau libellé et Ctrl+Z ne rendait rien */
    const etapeLbl=()=>{if(PROP_FRAPPE!==d){push();PROP_FRAPPE=d;}};
    if(iLabel) iLabel.oninput=e=>{etapeLbl();d.label=e.target.value;draw();};
    if(iLabel) iLabel.onchange=e=>{
      etapeLbl();d.label=e.target.value;PROP_FRAPPE=null;draw();
      if(typeof SCHEMA_PATTERNS!=="undefined"&&SCHEMA_PATTERNS.analyser) SCHEMA_PATTERNS.analyser(150);
    };
    const bDel=document.getElementById("pDDel");
    if(bDel) bDel.onclick=delSel;
    propsRefocus(_focus);
    return;
  }
  if(S.selBlock!==null&&!els.length&&!wires.length&&!drawings.length){
    const b=sheetBlocks().find(x=>x.key===S.selBlock), racine=S.pages[0];
    if(b&&racine){
      const c=synComposants().get(b.key), titres=racine.synTitres||{};
      box.innerHTML=
        '<div class="prop"><label>Bloc du synoptique</label><input value="'+esc(b.key)+' · '+esc(synSousTitre(c.el))+'" disabled></div>'+
        '<div class="prop"><label>Titre</label><input id="pBlockTitre" value="'+esc(titres[b.key]||"")+'" placeholder="'+esc(synTitreAuto(c.el))+'" title="Vide : titre deviné d\'après le type et la référence du composant"></div>'+
        '<div class="prop"><label>Feuille</label><input value="'+esc(S.pages[b.sheetIndex].name)+'" disabled></div>'+
        '<div class="prop"><div class="row"><button class="tb on" id="pBlockOpen">Ouvrir sa feuille ➔</button></div></div>'+
        '<div class="pinnote">Double-cliquez sur le bloc pour ouvrir sa feuille, le composant sélectionné.</div>';
      document.getElementById("pBlockTitre").onchange=e=>{
        push();
        if(!racine.synTitres||typeof racine.synTitres!=="object")racine.synTitres={};
        const v=e.target.value.trim().slice(0,40);
        if(v&&b.key!=="__proto__")racine.synTitres[b.key]=v;else delete racine.synTitres[b.key];
        draw();
      };
      document.getElementById("pBlockOpen").onclick=()=>{
        gotoPage(b.sheetIndex);
        for(const el of S.comps)if(el.ref===b.key)S.sel.add(el.id);
        refreshPanels();draw();
      };
      return;
    }
  }
  const blocPris=S.selBlock!==null&&sheetBlocks().some(x=>x.key===S.selBlock);
  if(wires.length&&!els.length&&!drawings.length&&!blocPris){
    box.innerHTML=wireInfo(wires);
    document.getElementById("pDel").onclick=delSel;
    bindNetBlock(wires);
  }else if(els.length!==1||wires.length||drawings.length||blocPris){
    const parts=[];
    if(blocPris)parts.push("le bloc "+S.selBlock);
    if(els.length)parts.push(els.length+(els.length>1?" composants":" composant"));
    if(wires.length)parts.push(wires.length+(wires.length>1?" fils":" fil"));
    if(drawings.length)parts.push(drawings.length+(drawings.length>1?" traits":" trait"));
    box.innerHTML='<div class="empty">'+(parts.length?esc(parts.join(" et "))+" sélectionnés.":"Aucune sélection.")+
      '<br><br>Raccourcis : <b>R</b> pivoter · <b>M</b> miroir · <b>D</b> dupliquer · '+
      '<b>Ctrl+C</b>/<b>Ctrl+V</b> copier-coller · <b>Suppr</b> supprimer · '+
      '<b>U</b> n\'effacer que les fils.</div>'+
      selResume(els,wires,drawings)+
      (wires.length
        ? '<div class="prop"><div class="row"><button class="tb" id="pDelW">'+
          'Supprimer les '+wires.length+' fil'+(wires.length>1?'s':'')+' <kbd>U</kbd>'+
          '</button></div>'+
          '<div class="pinnote" style="padding:8px 0 0">Les composants restent en '+
          'place et sélectionnés : de quoi recâbler autrement sans les redésigner.'+
          '</div></div>'
        : "")+
      (els.length&&typeof schVarMultiHtml==="function"?schVarMultiHtml(els):"");
    const pdw=document.getElementById("pDelW");
    if(pdw)pdw.onclick=delWiresSel;
    if(els.length&&typeof schVarMultiBind==="function")schVarMultiBind(els);
  }else{
    const el=els[0], def=defOf(el.type);
    let html=
      '<div class="prop"><label>Type</label><input value="'+esc(def.n)+'" disabled></div>'+
      (def.noRef?"":'<div class="prop"><label>Référence</label><input id="pRef" value="'+esc(el.ref||"")+'"></div>')+
      '<div class="prop"><label>'+esc(def.propLabel||(el.type==="port"?"Nom du net":el.type==="vcc"?"Tension du rail":"Valeur"))+'</label>'+
      '<input id="pVal" value="'+esc(el.value||"")+'">';
      
    let csvHtml = "";
    let enrichHtml = "";
    if (!def.noRef) {
      const hasEnrich = !!(el.mpn || el.manufacturer || el.specs || el.datasheet_local || el.datasheet_url);
      enrichHtml =
        '<div style="margin-top:10px; border-top:1px solid var(--border); padding-top:10px;">' +
          '<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">' +
            '<label style="color:#5cdbd3; font-weight:bold; font-size:10px; text-transform:uppercase; letter-spacing:0.1em;">Recherche en ligne</label>' +
            (hasEnrich ? '<button class="pnl-btn" id="pEnrichClear" title="Effacer les données enrichies" style="font-size:10px;">✕</button>' : '') +
          '</div>' +
          '<button class="tb" id="pEnrichBtn" style="width:100%; margin-bottom:8px; border-color:#5cdbd3; color:#5cdbd3; font-weight:600;">' +
            (hasEnrich ? '⌕ Modifier / Ré-enrichir' : '⌕ Rechercher & Enrichir') +
          '</button>' +
          (hasEnrich ? (
            '<div style="background:var(--panel2); border:1px solid var(--border); border-radius:6px; padding:8px; font-size:11px; margin-bottom:8px;">' +
              (el.mpn ? '<div style="margin-bottom:3px;"><span style="color:var(--txt-dim)">MPN :</span> <b style="color:var(--txt)">' + esc(el.mpn) + '</b></div>' : '') +
              (el.manufacturer ? '<div style="margin-bottom:3px;"><span style="color:var(--txt-dim)">Fabricant :</span> <b>' + esc(el.manufacturer) + '</b></div>' : '') +
              ((el.pinout && el.pinout.length) || (el.pinNames && el.pinNames.some(x=>x)) ? (
                '<div style="margin-top:8px; padding-top:6px; border-top:1px dashed var(--border); font-size:10.5px;">' +
                  '<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">' +
                    '<span style="color:#52c41a; font-weight:bold;">⚡ Brochage validé</span>' +
                    '<span style="color:var(--txt-dim); font-size:10px;">' + ((el.pinout && el.pinout.length) || (el.pinNames && el.pinNames.length) || 0) + ' broches</span>' +
                  '</div>' +
                  '<div style="max-height:85px; overflow-y:auto; font-family:var(--mono); font-size:10px; background:rgba(0,0,0,0.25); border-radius:4px; padding:4px 6px; line-height:1.4;">' +
                    ((el.pinout && el.pinout.length)
                      ? el.pinout.map(p => '<div><span style="color:#f0abfc;font-weight:bold">#' + esc(p.number) + '</span> ' + esc(p.name) + '</div>').join('')
                      : (el.pinNames || []).map((nm, idx) => nm ? '<div><span style="color:#f0abfc;font-weight:bold">#' + (idx+1) + '</span> ' + esc(nm) + '</div>' : '').join('')) +
                  '</div>' +
                '</div>'
              ) : '') +
              (el.datasheet_local || el.datasheet_url ? (
                '<div style="margin-top:8px; padding-top:6px; border-top:1px dashed var(--border);">' +
                  '<button class="tb mini" id="pOpenDs" style="width:100%; border-color:var(--blue); color:var(--blue); text-align:center;">' +
                    '📄 Ouvrir la Datasheet' + (el.datasheet_local ? ' (locale)' : ' ↗') +
                  '</button>' +
                '</div>'
              ) : '') +
            '</div>'
          ) : '') +
          specsHtml(el) +
        '</div>';

      const isLoaded = window.CSV_LIB && window.CSV_LIB.length > 0;
      const alerteMaj = (typeof schComposantAlerteLib === "function" && schComposantAlerteLib(el)) ?
        ('<div style="background:rgba(245,158,11,0.15); border:1px solid #f59e0b; border-radius:4px; padding:6px 8px; margin-top:6px; font-size:11px;">' +
          '<div style="color:#f59e0b; font-weight:bold; margin-bottom:2px;">⚠️ Version LIB plus récente</div>' +
          '<div style="color:var(--txt-dim); margin-bottom:6px;">Ce composant ou son symbole a été modifié dans Gestion LIB.</div>' +
          '<button class="tb mini on" id="pUpdateFromLib" style="width:100%; border-color:#f59e0b; color:#f59e0b; font-weight:600;">🔄 Mettre à jour depuis la LIB</button>' +
        '</div>') : '';

      csvHtml = '<div style="margin-top:10px; border-top:1px solid var(--border); padding-top:10px;">' +
                '<label style="color:var(--blue)">Catalogue LIB ' + (isLoaded ? "("+window.CSV_LIB.length+" réf)" : "(Non chargé)") + '</label>' +
                (!isLoaded ? '<button class="tb" style="margin-top:5px; margin-bottom:10px; width:100%; border-color:var(--blue); color:var(--blue);" id="pCsvCharger">Charger le CSV manuellement</button>' : '') +
                '<input id="pCsvSearch" placeholder="Rechercher (ex: 10k, A4984...)" value="'+esc(el.csvPartName||"")+'" ' + (isLoaded?"":"disabled") + ' style="margin-bottom:5px;">' +
                '<select id="pCsvList" size="4" style="width:100%; font-size:11px; background:var(--bg); color:var(--txt); border:1px solid var(--border); margin-bottom:6px;" ' + (isLoaded?"":"disabled") + '></select>' +
                (isLoaded && typeof brCandidats === "function" && brCandidats(el).length
                  ? '<label class="br-toutes"><input type="checkbox" id="pCsvToutes"> toutes les références « ' + esc(def.p || "") + ' », pas seulement celles du symbole ' + esc(def.n) + '</label>'
                  : '') +
                '<div style="background:var(--panel2); border:1px solid var(--border2); border-radius:4px; padding:6px 8px; font-size:11px; line-height:1.5;">' +
                  '<div><span style="color:var(--txt-dim)">Part Name :</span> <b style="color:var(--yellow)">' + esc(el.csvPartName || "Non associé") + '</b></div>' +
                  '<div><span style="color:var(--txt-dim)">Symbole :</span> <b style="color:var(--blue)">' + esc(el.symSch || def.n || el.type) + '</b></div>' +
                  '<div><span style="color:var(--txt-dim)">Empreinte PCB :</span> <b style="color:#a78bfa">' + esc(el.fpPcb || el.pkg || "Non définie") + '</b></div>' +
                  (el.simModel ? '<div><span style="color:var(--txt-dim)">Modèle Simu :</span> <b style="color:#4ade80">' + esc(el.simModel) + '</b></div>' : '') +
                  ((el.manufacturer || el.csvMpn) ? '<div><span style="color:var(--txt-dim)">MPN / Mfr :</span> <span style="color:var(--txt)">' + esc((el.manufacturer ? el.manufacturer + " " : "") + (el.csvMpn || "")) + '</span></div>' : '') +
                '</div>' +
                alerteMaj +
                '<button class="tb" id="pOpenLib" style="width:100%; margin-top:6px; border-color:var(--yellow); color:var(--yellow); font-weight:600;" title="Ouvrir ce composant dans Gestion LIB">📚 Ouvrir dans Gestion LIB ↗</button>' +
                '</div>';
    }
    
    html += enrichHtml + csvHtml +
      ((typeof brPanneauHtml==="function")?brPanneauHtml(el):"")+
      (def.noRef?"":pkgField(el))+
      (typeof schVarPropsHtml==="function"?schVarPropsHtml(el):"")+
      '<div class="row"><button class="tb" id="pRot">Pivoter</button><button class="tb" id="pMir">Miroir</button></div>'+
      '<div class="row"><button class="tb" id="pCompEd" style="width:100%; border-color:var(--blue); color:var(--blue); font-weight:600;">✎ Détails du composant…</button></div>'+
      ((el.refOff||el.valOff)
        ? '<div class="row"><button class="tb" id="pTxt">Replacer les textes</button></div>'
        : "")+
      (el.type==="port"||el.type==="gport"
        ? '<div class="row"><button class="tb" id="pGlob">'+
          (el.type==="port"?"Étendre à tout le document":"Restreindre à cette feuille")+
          '</button></div>'
        : "")+
      '<div class="row"><button class="tb" id="pDel">Supprimer</button></div></div>'+
      (el.type==="port"
        ? '<div class="pinnote">Étiquette locale : elle ne relie que cette feuille.</div>'
        : el.type==="gport"
        ? '<div class="pinnote">Étiquette globale : toutes les étiquettes de même nom, '+
          'sur n\'importe quelle feuille, forment un seul net.</div>'
        : "");
    html+=connList(el);
    box.innerHTML=html;
    bindNetCells(box);
    const r=document.getElementById("pRef"), v=document.getElementById("pVal");
    const etape=()=>{if(PROP_FRAPPE!==el){push();PROP_FRAPPE=el;}};
    if(r)r.oninput=()=>{etape();el.ref=r.value.trim().slice(0,32);draw();buildList();};
    /* Vide pendant la frappe, oui ; vide une fois validé, non : la netlist sortait des
       nœuds « ?.1 » et la BOM une ligne sans repère. On rend le repère d'avant. */
    let refAvant=el.ref;
    if(r&&refAvant)r.onchange=()=>{
      if(r.value.trim()){
        // son bloc du synoptique garde place et titre, sauf si une autre partie porte encore l'ancien repère
        if(el.ref!==refAvant&&!usedRefs().has(refAvant))synRenommer(new Map([[refAvant,el.ref]]));
        refAvant=el.ref;
        return;
      }
      el.ref=r.value=refAvant;draw();buildList();
      const h=document.getElementById("fHint");
      if(h)h.textContent="Un repère ne peut pas être vide : « "+refAvant+" » est rendu.";
    };
    // la valeur d'un symbole d'alimentation ou d'une étiquette renomme le net :
    // le panneau des connexions doit suivre la frappe
    /* La valeur d'un symbole d'alimentation ou d'une étiquette renomme le net :
       le panneau des connexions doit suivre la frappe. Sur un CI, elle décide
       aussi de la largeur du corps : les broches s'écartent, et reshapeComp
       emmène les fils qui y sont accrochés plutôt que de les décrocher. */
    v.oninput=()=>{
      etape();
      if(typeof def.pins==="function")reshapeComp(el,()=>{el.value=v.value.slice(0,240);});
      else el.value=v.value.slice(0,240);
      draw();
      if(NAME_SRC[el.type])refreshPanels();else buildList();
    };
    bindPkgField(el);
    if(typeof brPanneauBrancher==="function")brPanneauBrancher(el);
    if(typeof schVarPropsBind==="function")schVarPropsBind(el);
    const pg2=document.getElementById("pGlob");
    if(pg2)pg2.onclick=()=>{
      push();
      el.type=(el.type==="port")?"gport":"port";
      touchWires();refreshPanels();draw();
    };
    const ptx=document.getElementById("pTxt");
    if(ptx)ptx.onclick=()=>{push();resetTexts([el]);refreshPanels();draw();};
    document.getElementById("pRot").onclick=rotateSel;
    document.getElementById("pMir").onclick=mirrorSel;
    document.getElementById("pDel").onclick=delSel;
    const pce=document.getElementById("pCompEd");
    if(pce)pce.onclick=()=>{if(typeof ceOpen==="function")ceOpen(el);};
    const pcc=document.getElementById("pCsvCharger");
    if(pcc)pcc.onclick=()=>document.getElementById("csvIn").click();
    
    // -- Logique de recherche CSV --
    const searchInp = document.getElementById("pCsvSearch");
    const listSel = document.getElementById("pCsvList");
    if (searchInp && listSel) {
        /* Un symbole générique (AOP, transistor, régulateur…) propose d'abord
           les références de la LIB qui l'utilisent : ce sont elles qui
           apportent boîtier et brochage. La case élargit à tout le préfixe. */
        const cands = (typeof brCandidats === "function") ? brCandidats(el) : [];
        const cbToutes = document.getElementById("pCsvToutes");
        const updateList = () => {
            const q = searchInp.value.toLowerCase();
            let matches = [];
            const restreint = cands.length && !(cbToutes && cbToutes.checked);
            for(const item of (restreint ? cands : window.CSV_LIB)) {
                if (restreint) {
                    if (matches.length > 100) break;
                    const t = (item["Part Name"] + " " + item["Description"] + " " + item["Value"] + " " + item["Part Number"]).toLowerCase();
                    if (t.includes(q)) matches.push(item);
                    continue;
                }
                if (matches.length > 100) break; // limite d'affichage
                
                // Filtre strict sur le type de composant avec mapping étendu
                if (def.p) {
                    const refPrefix = (item["Reference designator Prefix"] || "").trim().toUpperCase();
                    
                    // Table de correspondance (schéma -> CSV)
                    const prefixMap = {
                        "R": ["R"],
                        "RV": ["R", "RV"],
                        "C": ["C"],
                        "L": ["L"],
                        "T": ["T", "L"],
                        "Y": ["Y"],
                        "F": ["F"],
                        "D": ["D", "LED", "ESD"],
                        "V": ["V"], // Varistance
                        "Q": ["Q"],
                        "U": ["U", "IC"],
                        "BT": ["BATT", "HLC", "BT"],
                        "SW": ["SW"],
                        "K": ["K"],
                        "M": ["M"], // Mire / Moteur
                        "MECA": ["MECA", "LOC"], // Trous / Mécanique
                        "ST": ["ST"], // Strap
                        "FLT": ["FLT"], // Filtre
                        "BZ": ["BZ"],
                        "LA": ["LA"],
                        "E": ["A", "E", "ANT"],
                        "J": ["J", "JP", "HRS"],
                        "TP": ["PTST", "TP"]
                    };
                    
                    const allowed = prefixMap[def.p.toUpperCase()] || [def.p.toUpperCase()];
                    if (!allowed.includes(refPrefix)) {
                        continue;
                    }
                }
                
                const txt = (item["Part Name"] + " " + item["Description"] + " " + item["Value"] + " " + item["Part Number"]).toLowerCase();
                if (txt.includes(q)) matches.push(item);
            }
            listSel.innerHTML = "";
            for(const m of matches) {
                const opt = document.createElement("option");
                opt.value = m["Part Name"];
                opt.textContent = m["Part Name"] + " | " + (m["Value"] || "") + " | " + (m["Empreinte PCB"] || m["Package type"] || "").replace(/^.*[\\\/]/, "").replace(/\.json$/i, "") +
                    ((typeof brColonne === "function" && brColonne(m)) ? " | brochage ✓" : "");
                opt.dataset.val = m["Value"] || "";
                opt.dataset.pkg = m["Package type"] || "";
                opt.dataset.fp = m["Empreinte PCB"] || "";
                opt.dataset.sch = m["Empreinte Schématique"] || m["Empreinte Schematique"] || "";
                opt.dataset.sim = m["Modèle Simulation"] || m["Modele Simulation"] || "";
                opt.dataset.mpn = m["Part Number"] || m["Part Number "] || "";
                opt.dataset.mfr = m["Manufacturer"] || "";
                opt.dataset.lcsc = /^C\d+$/i.test(String(m["vendor reference"] || "").trim()) ? String(m["vendor reference"]).trim().toUpperCase() : "";
                listSel.appendChild(opt);
            }
        };
        updateList();
        searchInp.oninput = updateList;
        if (cbToutes) cbToutes.onchange = updateList;
        listSel.onchange = () => {
            const opt = listSel.options[listSel.selectedIndex];
            if (!opt) return;
            push();
            el.csvPartName = opt.value;
            el.csvMpn = opt.dataset.mpn;
            if (opt.dataset.mfr) el.manufacturer = opt.dataset.mfr;
            if (opt.dataset.lcsc) el.lcsc = opt.dataset.lcsc; else delete el.lcsc;   // pas le code de la pièce d'avant
            if (opt.dataset.val) icRetouche(el, () => { el.value = opt.dataset.val; });
            if (opt.dataset.sch) el.symSch = opt.dataset.sch;
            if (opt.dataset.fp) {
                el.fpPcb = opt.dataset.fp;
                const cleanPkg = opt.dataset.fp.replace(/^.*[\\\/]/, "").replace(/\.json$/i, "");
                if (cleanPkg) el.pkg = cleanPkg;
            } else if (opt.dataset.pkg && opt.dataset.pkg !== "xx") {
                el.pkg = opt.dataset.pkg;
            }
            if (opt.dataset.sim) el.simModel = opt.dataset.sim;

            // Spécifications électriques issues du catalogue LIB CSV
            if (window.CSV_LIB && Array.isArray(window.CSV_LIB)) {
                const item = window.CSV_LIB.find(it => (it["Part Name"] || "") === opt.value);
                // broche du symbole → patte de l'empreinte, selon la référence
                if (typeof brDepuisLib === "function") brDepuisLib(el, item, true);
                if (item) {
                    const specs = el.specs ? { ...el.specs } : {};
                    const vRating = item["Voltage Rating"] || item["voltage rating"] || item["Voltage"] || "";
                    const cRating = item["current Rating"] || item["Current Rating"] || item["current rating"] || "";
                    const wRating = item["wattage"] || item["Wattage"] || "";
                    const fRating = item["fréquency"] || item["frequency"] || item["Frequency"] || "";

                    const isSrc = el.type === "vcc" || el.type === "regulator" || /^(VR|REG|PWR|BAT|J|CON)/i.test(el.ref || "");
                    let aDesSpecs = false;

                    if (vRating && vRating !== "xx" && vRating !== "-") {
                        specs[isSrc ? "Output Voltage" : "Operating Voltage"] = vRating;
                        specs["Voltage Rating"] = vRating;
                        aDesSpecs = true;
                    }
                    if (cRating && cRating !== "xx" && cRating !== "-") {
                        specs[isSrc ? "Max Current" : "Supply Current"] = cRating;
                        specs["Current Rating"] = cRating;
                        aDesSpecs = true;
                    }
                    if (wRating && wRating !== "xx" && wRating !== "-") {
                        specs["Power Rating"] = wRating;
                        aDesSpecs = true;
                    }
                    if (fRating && fRating !== "xx" && fRating !== "-") {
                        specs["Frequency"] = fRating;
                        aDesSpecs = true;
                    }

                    if (aDesSpecs) {
                        el.specs = specs;
                        if (!el.specsProvenance || el.specsProvenance === "defaut") {
                            el.specsProvenance = "catalogue";
                        }
                    }
                }
            }

            refreshPanels(); 
            draw();
        };
    }
    const bOpenLib = document.getElementById("pOpenLib");
    if (bOpenLib) {
        bOpenLib.onclick = () => {
            const nom = el.csvPartName || el.value || "";
            window.open("../gestion-lib/gestion-lib.html?comp=" + encodeURIComponent(nom), "_blank");
        };
    }
    const bUpdateFromLib = document.getElementById("pUpdateFromLib");
    if (bUpdateFromLib) {
        bUpdateFromLib.onclick = () => {
            if (typeof schAppliquerMajLibComposant === "function") {
                schAppliquerMajLibComposant(el);
            }
        };
    }
    // ---------------------------------
    const bEnrich = document.getElementById("pEnrichBtn");
    if (bEnrich) bEnrich.onclick = () => { if (typeof crOuvrir === "function") crOuvrir(el); };

    specsBrancher(el);

    const bClearEnrich = document.getElementById("pEnrichClear");
    if (bClearEnrich) bClearEnrich.onclick = () => {
      push();
      delete el.mpn;
      delete el.manufacturer;
      delete el.specs;
      delete el.datasheet_local;
      delete el.datasheet_url;
      delete el.datasheet_web;
      delete el.lcsc;
      delete el.mouser_part;
      delete el.digikey_part;
      delete el.distributeurs;
      refreshPanels();
      draw();
    };

    const bOpenDs = document.getElementById("pOpenDs");
    if (bOpenDs) bOpenDs.onclick = () => {
      if (el.datasheet_url && (el.datasheet_url.startsWith("/api/datasheet/ouvrir") || el.datasheet_url.startsWith("http://") || el.datasheet_url.startsWith("https://"))) {
        window.open(el.datasheet_url, "_blank");
      } else if (el.datasheet_local) {
        /* le chemin du dossier d'abord : un projet rangé en sous-dossier ou
           sous une autre racine n'est pas retrouvé par son seul nom */
        const nomP = (typeof projdChemin === "function" ? projdChemin() : "") ||
                     (typeof projNom === "function" ? projNom() : "") || "";
        window.open(RACINE_OUTIL+"/api/datasheet/ouvrir?projet=" + encodeURIComponent(nomP) + "&fichier=" + encodeURIComponent(el.datasheet_local), "_blank");
      } else if (el.datasheet_web && (el.datasheet_web.startsWith("http://") || el.datasheet_web.startsWith("https://"))) {
        window.open(el.datasheet_web, "_blank");
      }
    };
  }
  propsRefocus(_focus);
  buildList();
}
/* Broche par broche : à quel net chaque patte du composant est raccordée. */
function connList(el){
  const ps=allPins(el);
  if(!ps.length)return "";
  let h='<div class="panel-head">Connexions &amp; Broches</div><div class="pins">';
  ps.forEach((p,i)=>{
    const n=netAt(p.x,p.y);
    const live=isRealNet(n);
    const pName=(el.pinNames&&el.pinNames[i])||"";
    h+='<div class="pinrow"><span class="pn">'+(i+1)+'</span>'+
       '<input class="pin-name-inp" data-pin-idx="'+i+'" value="'+esc(pName)+'" placeholder="nom broche" style="width:72px;margin:0 4px;padding:1px 4px;font-size:11px;background:var(--bg);border:1px solid var(--border);border-radius:3px;color:var(--txt);" title="Nom de la broche">'+
       (live
         ? '<span class="netcell" data-net="'+esc(n.id)+'" style="color:'+netColor(n)+'"'+
           ' title="Cliquer pour sélectionner le net">'+esc(n.name)+'</span>'
         : '<span class="netcell none">non connecté</span>')+
       '</div>';
  });
  return h+'</div>';
}
function netById(id){return nets().list.find(n=>n.id===id)||null;}
function bindNetCells(box){
  box.querySelectorAll(".netcell[data-net]").forEach(cell=>{
    cell.onclick=()=>selectNet(netById(cell.dataset.net));
  });
  box.querySelectorAll(".pin-name-inp").forEach(inp=>{
    inp.oninput=()=>{
      const idx=+inp.dataset.pinIdx;
      const el=S.comps.find(c=>S.sel.has(c.id));
      if(!el)return;
      if(PROP_FRAPPE!==el){push();PROP_FRAPPE=el;}      // une étape, comme repère et valeur
      if(!Array.isArray(el.pinNames))el.pinNames=[];
      icRetouche(el,()=>{
        while(el.pinNames.length<=idx)el.pinNames.push("");
        el.pinNames[idx]=inp.value.trim().slice(0,32);
      });
      draw();
    };
  });
}
function bindNetBlock(wires){
  const inp=document.getElementById("pNet");
  const btn=document.getElementById("pNetSel");
  const hide=document.getElementById("pNetHide");
  const home=document.getElementById("pNetHome");
  if(!inp&&!btn&&!hide)return;
  const N=nets(), own=new Set();
  for(const w of wires){const n=N.byWire.get(w);if(n)own.add(n);}
  if(own.size!==1)return;
  const net=[...own][0];
  if(btn)btn.onclick=()=>selectNet(net);
  const cmb=document.getElementById("pNetCmBtn");
  if(cmb&&net.named&&typeof schCmOuvrir==="function")cmb.onclick=()=>schCmOuvrir(nomNetlistDuNet(net));
  const box=document.getElementById("props");
  if(box)bindNetClassSelects(box);
  /* Masquage et déplacement de l'étiquette sont rangés sur tous les fils du
     net : le fil qui la porte — le plus long — peut changer à la prochaine
     scission, le réglage ne doit pas disparaître avec lui. */
  if(hide)hide.onclick=()=>{
    push();
    const off=!(net.anchorWire&&net.anchorWire.lblHide);
    for(const w of net.wires){if(off)w.lblHide=1;else delete w.lblHide;}
    refreshPanels();draw();
  };
  if(home)home.onclick=()=>{
    push();
    for(const w of net.wires)delete w.lblOff;
    refreshPanels();draw();
  };
  // onchange (et non oninput) : une frappe ne doit pas remplir l'historique
  if(inp&&!inp.disabled)inp.onchange=()=>{
    setNetName(net,inp.value);
    refreshPanels();draw();
  };

  const bBusTap = document.getElementById("pBusTap");
  if(bBusTap){
    bBusTap.onclick = () => {
      if(!wires.length || typeof schOuvrirPiquageModal !== "function") return;
      /* il faut un fil qui touche ce bus : c'est lui qui reçoit le nom du signal */
      const piq = schTousLesPiquages().find(p => p.bus === wires[0] && !String(p.wire.net || "").trim()) ||
                  schTousLesPiquages().find(p => p.bus === wires[0]);
      if(!piq){
        const h = document.getElementById("fHint");
        if(h) h.textContent = "Piquer un signal : tracez d'abord un fil qui part de ce bus (mode Fil, depuis le bus).";
        return;
      }
      schOuvrirPiquageModal(wires[0], piq.wire, {x: piq.x, y: piq.y});
    };
  }
  const bBusAlias = document.getElementById("pBusAlias");
  if(bBusAlias) bBusAlias.onclick = schBusAliasOuvrir;
  const pPiqSelect = document.getElementById("pPiqSelect");
  if(pPiqSelect && wires.length){
    pPiqSelect.onchange = e => {
      const v = e.target.value;
      if(v){
        push();
        wires[0].net = v;
        touchWires();
        refreshPanels();
        draw();
      }
    };
  }
}
/* ---------- classe d'un net ----------
   Le menu « Auto » suit l'analyse du serveur (motifs, broches, composants
   reliés) ou, sans elle, les noms de masse et d'alimentation ; un autre choix
   est une correction gardée dans le document (S.netClasses). La liste est
   celle de l'éditeur PCB et de la visionneuse IPC-2581. */
function netClassSelect(nom){
  const P=(typeof SCHEMA_PATTERNS!=="undefined"&&SCHEMA_PATTERNS.classeAuto)?SCHEMA_PATTERNS:null;
  const auto=P?P.classeAuto(nom):{classe:"Lent",raison:""};
  const man=(S.netClasses||{})[nom]||"";
  const tip=man?"Corrigé à la main (auto : "+auto.classe+")":auto.raison;
  return '<select class="netcls'+(man?" man":"")+'" data-netcls="'+esc(nom)+'" title="'+esc(tip)+'"'+
    ' aria-label="Classe du net '+esc(nom)+'">'+
    '<option value="">Auto · '+esc(auto.classe)+'</option>'+
    NET_CLASSES.map(c=>'<option'+(man===c?" selected":"")+titreClasse(c)+'>'+c+'</option>').join("")+
    '</select>';
}
function setNetClassSch(nom,classe){
  if(typeof SCHEMA_PATTERNS!=="undefined"&&SCHEMA_PATTERNS.poserClasse)
    SCHEMA_PATTERNS.poserClasse(nom,classe);
  else{
    push();
    if(NET_CLASSES.includes(classe))S.netClasses[nom]=classe;else delete S.netClasses[nom];
  }
  const h=document.getElementById("fHint");
  if(h)h.textContent="Net "+nom+(S.netClasses[nom]?" classé « "+S.netClasses[nom]+" »":" rendu à la classe automatique")+
    " — l'éditeur PCB l'applique à la synchronisation.";
}
function bindNetClassSelects(box){
  box.querySelectorAll("select[data-netcls]").forEach(sel=>{
    sel.onclick=ev=>ev.stopPropagation();
    sel.onchange=()=>{setNetClassSch(sel.dataset.netcls,sel.value);refreshPanels();};
  });
}
/* ---------- panneau : nomenclature ou liste des nets ---------- */
function setListTab(t){
  S.listTab=t;
  document.getElementById("tabBom").classList.toggle("on",t==="bom");
  document.getElementById("tabNets").classList.toggle("on",t==="nets");
  document.getElementById("bomAllWrap").style.display=(t==="bom")?"":"none";
  const bv=document.getElementById("bomVarWrap");
  if(bv)bv.style.display=(t==="bom")?"":"none";
  document.getElementById("netAllWrap").style.display=(t==="nets")?"":"none";
  if(typeof profilNoter==="function")profilNoter();
  buildList();
}
function buildList(){
  if(S.listTab==="nets")buildNets();else buildBom();
}
/* Vue document : une ligne par net, les nets globaux fusionnés entre feuilles. */
function buildNetsDoc(box){
  const D=docNets();
  if(!D.groups.length){
    box.innerHTML='<div class="empty">Aucun net dans le document.</div>';
    return;
  }
  let html='<table class="bom"><thead><tr><th>Net</th><th>Classe</th>'+
           '<th style="text-align:right">Nœuds</th></tr></thead><tbody>';
  for(const g of D.groups){
    const col=netColor({named:true,name:g.name});
    const named=g.members.some(m=>m.net&&m.net.named);
    html+='<tr data-g="'+esc(g.name)+'" data-page="'+g.pages[0]+'" '+
      'title="'+esc(g.global?("Net global — "+sheetList(g.pages)):"Net local à la feuille "+(g.pages[0]+1))+'">'+
      '<td class="net'+(g.conflict?" warn":"")+'">'+
        '<span class="dot" style="background:'+(g.global?col:"#8b919c")+'"></span>'+
        (g.global?"⇄ ":"")+esc(g.name)+(g.conflict?" ⚠":"")+
        '<span class="pkgcell">'+esc(sheetList(g.pages))+'</span></td>'+
      '<td>'+(named?netClassSelect(nomNetlist(g,D)):'<span class="netcls-none">—</span>')+'</td>'+
      '<td class="n">'+g.nodes.length+'</td></tr>';
  }
  html+='</tbody></table>';
  const multi=D.groups.filter(g=>g.pages.length>1);
  html+='<div class="pinnote" style="padding-top:10px">'+
    D.groups.length+' net(s) dans le document, '+multi.length+' à cheval sur plusieurs feuilles.'+
    '<br>⇄ = net global (masse, alimentation, étiquette globale) : le nom suffit à relier les feuilles.'+
    '<br>Clic sur une ligne : ouvre la feuille et sélectionne le net.'+
    '<br>Classe : celle que le PCB et la simulation appliqueront au net.'+
    '</div>';
  box.innerHTML=html;
  bindNetClassSelects(box);
  box.querySelectorAll("tr[data-g]").forEach(tr=>{
    tr.onclick=()=>{
      const pg=+tr.dataset.page;
      if(pg!==S.page)gotoPage(pg);
      const n=nets().list.find(x=>x.name===tr.dataset.g);
      if(n)selectNet(n);else draw();
    };
  });
}
function buildNets(){
  const box=document.getElementById("bom");
  if(S.netAll)return buildNetsDoc(box);
  const N=nets();
  if(!N.list.length){
    box.innerHTML='<div class="empty">Aucun net sur cette feuille. Reliez des '+
      'composants avec l\'outil Fil (<b>W</b>) : les nets se construisent tout seuls.</div>';
    return;
  }
  // nets nommés d'abord, puis les anonymes dans l'ordre de numérotation
  const list=N.list.slice().sort((a,b)=>
    (a.named!==b.named) ? (a.named?-1:1)
    : triFr(String(a.name),String(b.name)));
  let html='<table class="bom"><thead><tr><th>Net</th><th>Classe</th>'+
           '<th style="text-align:right">Nœuds</th></tr></thead><tbody>';
  for(const n of list){
    const src=n.global?"globale":n.src===2?"étiq.":n.src===1?"label":"auto";
    const g=docGroupOf(n);
    const tip=n.conflict?("Conflit : "+n.names.join(" / "))
      :g?("Net global — "+sheetList(g.pages)):n.name;
    html+='<tr data-net="'+esc(n.id)+'" title="'+esc(tip)+'">'+
      '<td class="net'+(n.conflict?" warn":"")+'">'+
        '<span class="dot" style="background:'+netColor(n)+'"></span>'+
        (n.global?"⇄ ":"")+esc(n.name)+(n.conflict?" ⚠":"")+
        '<span class="pkgcell">'+src+
          (g&&g.pages.length>1?' · '+esc(sheetList(g.pages)):"")+'</span></td>'+
      '<td>'+(n.named?netClassSelect(nomNetlistDuNet(n)):'<span class="netcls-none" title="Nommez le net pour le classer">—</span>')+'</td>'+
      '<td class="n">'+n.nodes.length+'</td></tr>';
  }
  html+='</tbody></table>';
  const dangling=N.loose.reduce((a,n)=>a+n.nodes.length,0);
  const conflicts=N.list.filter(n=>n.conflict).length;
  html+='<div class="pinnote" style="padding-top:10px">'+
    N.list.length+' net(s) sur la feuille.'+
    (dangling?'<br><span class="warn">'+dangling+' broche(s) en l\'air.</span>':"")+
    (conflicts?'<br><span class="warn">'+conflicts+' net(s) à noms multiples.</span>':"")+
    '<br>Clic sur une ligne : sélectionne les fils du net. Survol : halo sur la feuille.'+
    '<br>Classe : celle que le PCB et la simulation appliqueront au net (un net sans nom ne se classe pas).'+
    '</div>';
  box.innerHTML=html;
  bindNetClassSelects(box);
  box.querySelectorAll("tr[data-net]").forEach(tr=>{
    const n=netById(tr.dataset.net);
    tr.onclick=()=>selectNet(n);
    tr.onmouseenter=()=>{S.hoverNet=n;draw();};
    tr.onmouseleave=()=>{if(S.hoverNet===n){S.hoverNet=null;draw();}};
  });
}
function buildBom(){
  const box=document.getElementById("bom");
  const list=[];
  if(S.bomAll){
    S.pages.forEach((p,i)=>{
      const src=(i===S.page)?S.comps:(p.comps||[]);
      for(const c of src) if(!defOf(c.type).noRef) list.push({c,page:i});
    });
  }else{
    for(const c of S.comps) if(!defOf(c.type).noRef) list.push({c,page:S.page});
  }
  if(typeof schVarMajSelecteur==="function")schVarMajSelecteur();
  if(!list.length){
    box.innerHTML='<div class="empty">La nomenclature se remplit à mesure que vous posez des composants.</div>';
    return;
  }
  /* variante de montage active : ses non-montés restent listés, barrés */
  const vid=(S.variantes&&S.variantes.active)||"";
  const nNm=vid?list.filter(x=>!varEstMonte(x.c,vid)).length:0;
  // String() : un fichier importé peut porter un repère absent, localeCompare planterait
  list.sort((a,b)=>triFr(String(a.c.ref||""),String(b.c.ref||"")));
  let html=(vid?'<div class="var-resume">Variante « '+esc(varNom(S.variantes,vid))+' » : '+
             (list.length-nNm)+' monté(s), <b>'+nNm+' non monté(s)</b></div>':'')+
           '<table class="bom"><thead><tr><th>Rep.</th><th>Composant</th>'+
           '<th style="text-align:right">Valeur</th></tr></thead><tbody>';
  for(const {c,page} of list){
    const sheet=S.bomAll?' <span style="font-family:var(--mono);font-size:9px;opacity:.55">f'+(page+1)+'</span>':"";
    // une ligne par symbole, pour le retrouver d'un clic : U3A et U3B
    const nm=vid&&!varEstMonte(c,vid);
    html+='<tr data-id="'+esc(c.id)+'" data-page="'+page+'"'+(nm?' class="nm" title="Non monté dans cette variante"':'')+'><td class="r">'+esc(schRepereAffiche(c)||"—")+sheet+'</td>'+
          '<td>'+(nm?'<span class="var-badge">NM</span>':'')+esc(defOf(c.type).n)+
            (c.pkg?'<span class="pkgcell">'+esc(c.pkg)+'</span>':"")+
          '</td><td class="v">'+esc(c.value||"")+'</td></tr>';
  }
  box.innerHTML=html+"</tbody></table>";
  box.querySelectorAll("tr[data-id]").forEach(tr=>{
    tr.onclick=()=>{
      const pg=+tr.dataset.page;
      if(pg!==S.page)gotoPage(pg);
      clearSel();S.sel.add(+tr.dataset.id);
      refreshPanels();draw();
    };
  });
}

/* ---------- menu déroulant du bouton Trait ---------- */
function drawMenuBuild(){
  let m=document.getElementById("drawMenu");
  if(!m){
    m=document.createElement("div");
    m.id="drawMenu";
    document.body.appendChild(m);
  }
  const isRect=S.drawShape==="rect";
  m.innerHTML=
    '<div class="mtitle">Forme du tracé</div>'+
    '<div class="prop"><div class="row">'+
    '<button class="tb'+(!isRect?' sel':'')+'" id="dmLine">─ Trait (segment) <kbd>T</kbd></button>'+
    '</div><div class="row">'+
    '<button class="tb'+(isRect&&!S.drawIsZone?' sel':'')+'" id="dmRect">▢ Rectangle (cadre) <kbd>Shift+T</kbd></button>'+
    '</div><div class="row">'+
    '<button class="tb'+(isRect&&S.drawIsZone?' sel':'')+'" id="dmZone">🔲 Zone fonctionnelle (Room) <kbd>Z</kbd></button>'+
    '</div></div>';
  const bLine=document.getElementById("dmLine");
  if(bLine)bLine.onclick=()=>{S.drawShape="line";S.drawIsZone=false;setMode("draw");drawMenuClose();};
  const bRect=document.getElementById("dmRect");
  if(bRect)bRect.onclick=()=>{S.drawShape="rect";S.drawIsZone=false;setMode("draw");drawMenuClose();};
  const bZone=document.getElementById("dmZone");
  if(bZone)bZone.onclick=()=>{S.drawShape="rect";S.drawIsZone=true;setMode("draw");drawMenuClose();};
  return m;
}
function drawMenuOpen(){
  const m=drawMenuBuild(), b=document.getElementById("mDraw");
  const r=b&&b.getBoundingClientRect?b.getBoundingClientRect():null;
  m.classList.add("on");
  if(!r)return;
  const w=m.offsetWidth||220, hg=m.offsetHeight||120;
  m.style.left=Math.max(6,Math.min(innerWidth-w-6,r.left))+"px";
  m.style.top=Math.max(6,Math.min(innerHeight-hg-6,r.bottom+5))+"px";
}
function drawMenuClose(){
  const m=document.getElementById("drawMenu");
  if(m)m.classList.remove("on");
}
function drawMenuToggle(){
  const m=document.getElementById("drawMenu");
  if(m&&m.classList.contains("on"))drawMenuClose();else drawMenuOpen();
}

/* ---------- Les specs d'un composant, à la main ----------
   Changer une valeur, ajouter une clé, retirer une ligne : une étape Ctrl+Z par changement.
   Une clé déjà là (recherche en ligne, catalogue) reste modifiable même hors bornes : seul l'ajout les contrôle. */
const SPECS_MAX=30;
/* val null : retire la ligne. Rend le motif d'un refus, "" sinon (rien n'est poussé si rien ne change). */
function specEcrire(el,cle,val){
  const t=el.specs||{}, existe=Object.prototype.hasOwnProperty.call(t,cle);
  if(!existe&&val!==null){
    if(!/^[^\x00-\x1f]{1,60}$/.test(cle)||!cle.trim()||DESSIN_RESERVES.has(cle.trim().toLowerCase()))return "clé : texte d'une ligne, 60 caractères au plus";
    if(Object.keys(t).length>=SPECS_MAX)return SPECS_MAX+" clés au plus";
  }
  if(val!==null&&!/^[^\x00-\x1f\x7f]{0,200}$/.test(val))return "valeur : texte d'une ligne, 200 caractères au plus";
  if(val===null?!existe:(existe&&String(t[cle])===val))return "";
  push();
  el.specs=Object.assign({},t);
  if(val===null)delete el.specs[cle];else el.specs[cle]=val;
  if(!Object.keys(el.specs).length)delete el.specs;
  return "";
}
function specsHtml(el){
  const td='padding:2px 4px; border-bottom:1px solid rgba(255,255,255,0.05);';
  const lignes=Object.keys(el.specs||{}).map((k,i)=>'<tr><td style="color:var(--txt-dim);'+td+'">'+esc(k)+'</td>'+
    '<td style="'+td+'"><input id="pSpecV'+i+'" value="'+esc(el.specs[k])+'" maxlength="200" title="Valeur de « '+esc(k)+' » : 200 caractères au plus" style="width:100%"></td>'+
    '<td style="'+td+'"><button class="pnl-btn" id="pSpecX'+i+'" title="Retirer la ligne « '+esc(k)+' »">✕</button></td></tr>').join("");
  return '<div class="prop" id="pSpecs"><label>Specs</label>'+
    '<table style="width:100%; font-size:10.5px; border-collapse:collapse;">'+lignes+'</table>'+
    '<div class="row"><input id="pSpecCle" placeholder="Clé" maxlength="60" title="Nom de la spec à ajouter : 60 caractères au plus, '+SPECS_MAX+' clés au plus" style="flex:1;min-width:0">'+
    '<input id="pSpecNouv" placeholder="Valeur" maxlength="200" title="Sa valeur : 200 caractères au plus" style="flex:1;min-width:0">'+
    '<button class="tb mini" id="pSpecAjout" title="Ajouter cette spec au composant">＋</button></div></div>';
}
function specsBrancher(el){
  const fin=m=>{
    refreshPanels();draw();
    if(m)document.getElementById("fHint").textContent="Specs : "+m;
  };
  Object.keys(el.specs||{}).forEach((k,i)=>{
    const v=document.getElementById("pSpecV"+i), x=document.getElementById("pSpecX"+i);
    if(v)v.onchange=()=>fin(specEcrire(el,k,v.value));
    if(x)x.onclick=()=>fin(specEcrire(el,k,null));
  });
  const a=document.getElementById("pSpecAjout");
  if(a)a.onclick=()=>{
    const k=document.getElementById("pSpecCle").value.trim();
    fin(el.specs&&Object.prototype.hasOwnProperty.call(el.specs,k)?"« "+k+" » existe déjà : changez sa valeur dans sa ligne"
                                                                  :specEcrire(el,k,document.getElementById("pSpecNouv").value));
  };
}

/* ---------- alias de bus (07-connectivite.js) ----------
   Une ligne par alias : « MEM = A[0..7], D[0..7], WR ». Un bus nommé MEM ou
   {MEM} prend ces membres ; gardés dans le document. */
function schBusAliasOuvrir(){
  let d=document.getElementById("busAliasEd");
  if(!d){
    d=document.createElement("div");
    d.id="busAliasEd";d.className="modal";d.hidden=true;
    d.setAttribute("role","dialog");d.setAttribute("aria-modal","true");d.setAttribute("aria-labelledby","busAliasTitre");
    d.innerHTML='<div class="modal-box" style="width:min(560px,94vw)">'+
      '<header class="modal-head"><span class="modal-title" id="busAliasTitre">Alias de bus</span>'+
      '<button class="pnl-btn" id="busAliasFermer" title="Fermer" type="button">✕</button></header>'+
      '<div style="padding:10px 14px">'+
      '<div style="color:var(--txt-dim);margin-bottom:6px">Une ligne par alias : <code>MEM = A[0..7], D[0..7], WR</code>. Un bus nommé <code>MEM</code> ou <code>{MEM}</code> prend ces membres.</div>'+
      '<textarea id="busAliasTxt" rows="8" spellcheck="false" style="width:100%;font-family:var(--mono);font-size:12px"></textarea>'+
      '<div id="busAliasEcarts" style="color:#e8443a;min-height:1em"></div>'+
      '<div class="row" style="justify-content:flex-end"><button class="tb" id="busAliasOk" type="button">Enregistrer</button></div></div></div>';
    document.body.appendChild(d);
    const fermer=()=>{d.hidden=true;};
    document.getElementById("busAliasFermer").onclick=fermer;
    d.addEventListener("keydown",e=>{if(e.key==="Escape")fermer();});
    document.getElementById("busAliasOk").onclick=()=>{
      const r=busAliasLire(document.getElementById("busAliasTxt").value);
      document.getElementById("busAliasEcarts").textContent=r.ecarts.join(" · ");
      if(r.ecarts.length)return;
      push();S.busAlias=r.alias;fermer();refreshPanels();draw();
    };
  }
  document.getElementById("busAliasTxt").value=busAliasTexte(S.busAlias);
  document.getElementById("busAliasEcarts").textContent="";
  d.hidden=false;
}
