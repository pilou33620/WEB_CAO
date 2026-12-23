"use strict";
/* ==========================================================================
   Éditeur PCB — panneaux
   Onglets de couches, liste des couches, règles, propriétés, listes.
   ========================================================================== */
/* ==========================================================================
   Panneaux
   ========================================================================== */
function buildTabs(){
  const box=$("tabs");
  const zn=new Array(S.cu).fill(0);
  for(const z of S.zones)if(!z.larme&&z.l<S.cu)zn[z.l]++;
  let h="";
  for(let i=0;i<S.cu;i++){
    const L=S.cuL[i];
    const r=layerRole(i);
    const plBadge=r==="gnd"?"GND":(r==="pwr"?"PWR":"PLAN");
    h+='<div class="tab'+(i===S.active?" on":"")+(L.vis?"":" hid")+'" data-i="'+i+'">'+
       '<i class="dot" style="background:'+esc(L.color)+'"></i>'+
       '<span>'+esc(L.name)+'</span>'+
       (L.plane?'<span class="pl">'+plBadge+(L.net&&L.net!==plBadge?' '+esc(L.net):"")+'</span>':
        (zn[i]?'<span class="pl">'+zn[i]+' ZONE'+(zn[i]>1?"S":"")+'</span>':""))+
       '<span class="num">'+cuId(i,S.cu)+' · '+(i+1)+'</span></div>';
  }
  h+='<span class="tabinfo">'+S.cu+' couches · '+S.tracks.length+' segments · '+
     S.vias.length+' vias · '+S.zones.filter(z=>!z.larme).length+' zones</span>';
  box.innerHTML=h;
  box.querySelectorAll(".tab").forEach(el=>{
    el.onclick=()=>{routeToLayer(+el.dataset.i);draw();};
  });
  /* au-delà d'une dizaine de couches, la barre défile : l'onglet actif reste
     en vue */
  const on=box.querySelector(".tab.on");
  if(on&&typeof on.scrollIntoView==="function")
    try{on.scrollIntoView({block:"nearest",inline:"nearest"});}catch(_){}
}
function buildLayers(){
  const box=$("layers");
  const cnt=new Array(S.cu).fill(0), zn=new Array(S.cu).fill(0);
  for(const t of S.tracks)if(t.l<S.cu)cnt[t.l]++;
  for(const z of S.zones)if(!z.larme&&z.l<S.cu)zn[z.l]++;
  let h="";
  for(let i=0;i<S.cu;i++){
    const L=S.cuL[i];
    const r=layerRole(i);
    const plBadge=r==="gnd"?"GND":(r==="pwr"?"PWR":"PLAN");
    h+='<div class="lay'+(i===S.active?" on":"")+(L.vis?"":" off")+'" data-i="'+i+'">'+
       '<i class="sw" style="background:'+esc(L.color)+'"></i>'+
       '<span class="nm">'+esc(L.name)+'</span>'+
       (L.plane||zn[i]
         ? '<span class="pl" data-zone="'+i+'" title="Sélectionner le cuivre plein de cette couche">'+
           (L.plane?plBadge:zn[i])+'</span>'
         : "")+
       '<span class="tp">'+cuId(i,S.cu)+' · '+cnt[i]+'</span>'+
       '<span class="eye" data-eye="'+i+'">'+(L.vis?"◉":"○")+'</span></div>';
  }
  h+='<div class="cat">Couches techniques</div>';
  const tech=DRW_COUCHES.map(c=>c.slice(0,3)).concat([
              ["maskT","Masque dessus","F.Mask"],["maskB","Masque dessous","B.Mask"],
              ["pasteT","Pâte dessus","F.Paste"],["pasteB","Pâte dessous","B.Paste"],
              ["ptst","Points de test","PTST"],
              ["edge","Contour de carte","Board Outline"],["plane","Zones de cuivre","Zones"],
              ["rats","Chevelu","Ratsnest"],["drc","Erreurs DRC","DRC"]]);
  for(const [k,n,id] of tech)
    h+='<div class="lay'+(S.show[k]?"":" off")+'" data-show="'+k+'">'+
       '<i class="sw" style="background:'+
       (DRW_COUL[k]||{maskT:C_MASK,maskB:C_MASK,
         pasteT:C_PASTE,pasteB:C_PASTE,ptst:C_PTST,edge:C_EDGE,plane:"#3a6b58",
         rats:C_RATS,drc:C_ERR}[k])+'"></i>'+
       '<span class="nm">'+esc(n)+'</span><span class="tp">'+esc(id)+'</span>'+
       '<span class="eye">'+(S.show[k]?"◉":"○")+'</span></div>';
  h+='<div class="cat">Couche active</div><div id="actLay"></div>';
  box.innerHTML=h;
  box.querySelectorAll(".lay[data-i]").forEach(el=>{
    el.onclick=ev=>{
      const i=+el.dataset.i;
      if(ev.target.dataset.eye!==undefined){
        S.cuL[i].vis=!S.cuL[i].vis;touch();buildLayers();buildTabs();draw();
      }else if(ev.target.dataset.zone!==undefined){
        // le pastillon « PLAN » est la poignée du plan : au milieu de la carte
        // il n'y a aucun bord à viser, ici il y en a un
        selectLayerZones(i);
      }else{routeToLayer(i);draw();}
    };
  });
  box.querySelectorAll(".lay[data-show]").forEach(el=>{
    el.onclick=()=>{
      S.show[el.dataset.show]=!S.show[el.dataset.show];
      if(el.dataset.show==="rats")$("bRats").classList.toggle("on",S.show.rats);
      buildLayers();draw();
    };
  });
  buildActiveLayer();
}
/* Boutons Tout / Rien / Cuivre seul du panneau Couches, comme la visionneuse
   IPC-2581. Cuivre seul garde les zones et le contour de carte comme repère. */
function couchesToutes(v,cuivreSeul){
  for(const L of S.cuL)L.vis=cuivreSeul||v;
  for(const k of DRW_COUCHES.map(c=>c[0]).concat(["maskT","maskB","pasteT","pasteB","edge","plane","rats","drc"]))
    S.show[k]=cuivreSeul?(k==="edge"||k==="plane"):v;
  $("bRats").classList.toggle("on",S.show.rats);
  touch();buildLayers();buildTabs();draw();
}
/* Jeux de couches (barre de vue > Affichage) : un clic pour ne voir que le dessus,
   le dessous, les plans ou les signaux. « seule » est le contraste couche seule (H). */
function couchesJeu(nom){
  if(nom==="seule"){setContrast(2);hint("Couche active seule : H fait tourner les contrastes.");return;}
  const voit=i=>{const plan=rolePlane(layerRole(i));
    return nom==="tout"||nom==="dessus"&&i===0||nom==="dessous"&&i===S.cu-1||nom==="plans"&&plan||nom==="signaux"&&!plan;};
  const vis=S.cuL.map((_,i)=>voit(i));
  if(!vis.some(Boolean)){hint(nom==="plans"?"Aucune couche plan (rôle GND, PWR ou blindage) sur cette carte.":"Aucune couche à montrer.");return;}
  S.cuL.forEach((L,i)=>L.vis=vis[i]);
  const face=k=>/^(silk|fab|crt|mask|paste)[TB]$/.test(k)?(k.endsWith("B")?"B":"T"):"";
  for(const k of Object.keys(S.show)){
    const f=face(k);if(!f)continue;
    if(nom==="tout")S.show[k]=/^silk/.test(k)||S.show[k];
    else if(nom==="dessus"||nom==="dessous")S.show[k]=(f==="T")===(nom==="dessus")&&(/^silk/.test(k)||S.show[k]);
  }
  if(S.contrast===2)setContrast(1);
  if(!vis[S.active])S.active=vis.indexOf(true);
  touch();buildLayers();buildTabs();buildActiveLayer();draw();
}
function buildActiveLayer(){
  const box=$("actLay");
  if(!box)return;
  const L=S.cuL[S.active];
  const n=S.zones.filter(z=>!z.larme&&z.l===S.active).length;
  const role=layerRole(S.active);
  const nets=netTable();
  box.innerHTML=
    '<div class="prop"><label>Nom de la couche</label>'+
      '<input id="laName" value="'+esc(L.name)+'"></div>'+
    '<div class="prop two"><div><label>Couleur</label>'+
      '<input id="laCol" type="color" value="'+esc(L.color)+'" style="padding:2px;height:30px"></div>'+
      '<div><label>Rôle de la couche</label><select id="laRole">'+
        Object.keys(CU_ROLES).map(k=>'<option value="'+k+'"'+(k===role?" selected":"")+'>'+
          esc(CU_ROLES[k])+'</option>').join("")+'</select></div></div>'+
    (rolePlane(role)
      ? '<div class="prop two"><div><label>Net du plan</label><select id="laNet">'+
          '<option value="">— aucun —</option>'+
          nets.map(x=>'<option'+(x.name===L.net?" selected":"")+'>'+esc(x.name)+'</option>').join("")+
          '</select></div><div><label>Zones posées</label><input value="'+n+'" disabled></div></div>'
      : '<div class="prop"><label>Zones posées</label><input value="'+n+'" disabled></div>');
  const nm=$("laName");
  // nom et couleur font partie du document : une étape d'historique, la carte marquée modifiée
  if(nm)nm.onchange=()=>{push();L.name=nm.value.trim()||cuLabel(S.active,S.cu);L.custom=true;
    touch();buildLayers();buildTabs();};
  const col=$("laCol");
  let colGeste=false;                  // une étape par geste dans le sélecteur, pas une par teinte
  if(col)col.oninput=()=>{if(!colGeste){push();colGeste=true;}L.color=col.value;L.custom=true;touch();buildLayers();buildTabs();draw();};
  if(col)col.onchange=()=>{colGeste=false;};
  const rl=$("laRole");
  if(rl)rl.onchange=()=>{
    const r=rl.value;
    push();
    if(!setLayerRole(S.active,r))return;
    buildLayers();buildTabs();refreshPanels();draw();
    hint(rolePlane(r)
      ? CU_ROLES[r]+" sur "+cuId(S.active,S.cu)+" ("+(L.net||"aucun net")+
        ") : la zone pleine carte suit le contour."
      : "Couche repassée en « "+CU_ROLES[r].toLowerCase()+
        " » : son plan pleine carte est retiré.");
  };
  const nt=$("laNet");
  if(nt)nt.onchange=()=>{
    push();setLayerRole(S.active,layerRole(S.active),nt.value);
    buildLayers();buildTabs();refreshPanels();draw();
  };
  zoneMenuSync();
}
/* ==========================================================================
   Menu du bouton « Zone cuivre »
   Tout ce qui fabrique du cuivre plein sur la couche active vit ici : le rôle
   de la couche, le net de son plan et les deux façons de poser une zone.
   L'empilage, lui, ne décrit que les couches.
   ========================================================================== */
function zoneMenuBuild(){
  let m=$("zoneMenu");
  if(!m){m=document.createElement("div");m.id="zoneMenu";document.body.appendChild(m);}
  const L=S.cuL[S.active], nets=netTable(), role=layerRole(S.active);
  m.innerHTML=
    '<div class="mtitle">Couche active · '+cuId(S.active,S.cu)+' · '+esc(L.name)+'</div>'+
    '<div class="prop"><label>Rôle de la couche</label><select id="zmRole">'+
      Object.keys(CU_ROLES).map(k=>'<option value="'+k+'"'+(k===role?" selected":"")+
        '>'+esc(CU_ROLES[k])+'</option>').join("")+'</select></div>'+
    (rolePlane(role)?'<div class="prop"><label>Net du plan</label><select id="zmNet">'+
      '<option value="">— aucun —</option>'+
      nets.map(x=>'<option'+(x.name===L.net?" selected":"")+'>'+esc(x.name)+'</option>').join("")+
      '</select></div>':"")+
    '<div class="prop"><div class="row">'+
      '<button class="tb" id="zmZone">Zone à main levée <kbd>Z</kbd></button></div>'+
      '<div class="row"><button class="tb" id="zmFull">Zone pleine carte (libre)</button></div>'+
      (rolePlane(role)?'<div class="row"><button class="tb" id="zmDivise" title="Donner une partie du plan à un autre net">Plan divisé (autre net)</button></div>'+
        '<div class="row"><label title="Écrire cette couche plan en polarité négative au Gerber, comme un Internal Plane d\'Altium"><input type="checkbox" id="zmNeg"'+(L.negatif?" checked":"")+'> Plan négatif au Gerber</label></div>':"")+
      (S.zones.some(z=>!z.larme&&z.l===S.active)
        ? '<div class="row"><button class="tb" id="zmSel">Sélectionner le cuivre de la couche</button></div>'
        : "")+'</div>';
  const rl=$("zmRole");
  if(rl)rl.onchange=()=>{
    const r=rl.value;
    push();
    if(!setLayerRole(S.active,r))return;
    buildLayers();buildTabs();refreshPanels();draw();
    hint(rolePlane(r)
      ? CU_ROLES[r]+" sur "+cuId(S.active,S.cu)+" ("+(L.net||"aucun net")+
        ") : la zone pleine carte suit le contour. Déformer ses sommets la rend libre."
      : "Couche repassée en « "+CU_ROLES[r].toLowerCase()+
        " » : son plan pleine carte est retiré.");
  };
  const nt=$("zmNet");
  if(nt)nt.onchange=()=>{push();setLayerRole(S.active,layerRole(S.active),nt.value);
    buildLayers();buildTabs();refreshPanels();draw();};
  const z=$("zmZone");
  if(z)z.onclick=()=>{setMode("zone");zoneMenuClose();};
  const f=$("zmFull");
  if(f)f.onclick=()=>{zoneMenuClose();fullBoardZone();};
  const ng=$("zmNeg");
  if(ng)ng.onchange=()=>{planNegatif(S.active,ng.checked);};
  const dv=$("zmDivise");
  if(dv)dv.onclick=()=>{zoneMenuClose();zoneOutil({divise:true});};
  const sl=$("zmSel");
  if(sl)sl.onclick=()=>{zoneMenuClose();selectLayerZones(S.active);};
  return m;
}
function zoneMenuOpen(){
  const m=zoneMenuBuild(), b=$("mZone"), r=b.getBoundingClientRect?b.getBoundingClientRect():null;
  m.classList.add("on");
  if(!r)return;
  const w=m.offsetWidth||250, hg=m.offsetHeight||220;
  m.style.left=Math.max(6,Math.min(innerWidth-w-6,r.left))+"px";
  m.style.top=Math.max(6,Math.min(innerHeight-hg-6,r.bottom+5))+"px";
}
function zoneMenuClose(){
  const m=$("zoneMenu");if(m)m.classList.remove("on");
}
function zoneMenuToggle(){
  const m=$("zoneMenu");
  if(m&&m.classList.contains("on"))zoneMenuClose();else zoneMenuOpen();
}
/* Le menu reste vivant : couche active, nets et rôle changent sous lui. */
function zoneMenuSync(){
  const m=$("zoneMenu");
  if(m&&m.classList.contains("on"))zoneMenuBuild().classList.add("on");
}
/* `val` vient souvent du document chargé : un fichier trafiqué pourrait y
   glisser autre chose qu'un nombre, d'où l'échappement. */
function numProp(id,label,val,step,min,off){
  return '<div><label>'+esc(label)+'</label><input id="'+esc(id)+'" type="number" step="'+
    (step||0.05)+'" min="'+(min==null?0:min)+'" value="'+esc(val)+'"'+
    (off?" disabled":"")+'></div>';
}
/* Les règles de conception ne vivent plus dans une colonne du dock : la
   fenêtre « Règles et contraintes » (`15-regles.js`) les tient toutes, avec
   leurs figures cotées. `numProp` reste ici — c'est le gabarit de champ commun
   à tous les panneaux, et cette fenêtre s'en sert aussi. */
/* Recale le routage déjà posé sur les règles des classes. C'est explicite :
   changer une largeur ne doit pas remuer la carte sans qu'on l'ait demandé. */
function applyClasses(){
  push();
  let nt=0,nv=0;
  for(const t of S.tracks){
    if(t.texte||!t.net)continue;      // ni les traits d'un texte cuivre, ni le cuivre sans net
    const w=classWidth(t.net,t.l);
    if(Math.abs(t.w-w)>1e-6){t.w=w;nt++;}
  }
  for(const v of S.vias){
    const cl=classOf(v.net);
    if(Math.abs(v.d-cl.via)>1e-6||Math.abs(v.drill-cl.drill)>1e-6){
      v.d=cl.via;v.drill=Math.min(cl.drill,cl.via-0.1);nv++;
    }
  }
  touch();zoneCache.clear();refreshPanels();draw();
  hint(nt+" piste(s) et "+nv+" via(s) alignés sur leur classe.");
}
/* ==========================================================================
   Panneau « Empilage physique »
   Le panneau « Empilage » dit quelles couches de cuivre existent ; celui-ci dit
   quelle carte le fabricant doit presser. La coupe se lit en tableau, du dessus
   vers le dessous, avec le vocabulaire des fabricants : nom, matière, rôle,
   poids du cuivre, épaisseur, Dk, Df. La ligne choisie s'édite juste en
   dessous — même principe que « Couche active » dans l'empilage logique.
   ========================================================================== */
let _stkSel={kind:"cu",i:0};        // ligne de la coupe en cours d'édition

/* Choisir une ligne de la coupe. Le clic passe par ici, et le banc d'essai
   aussi : son DOM minimal ne construit pas les lignes qu'on cliquerait. */
function stkPick(kind,i){_stkSel={kind:kind,i:i};buildStackup();}
/* titre de l'éditeur : la ligne, nommée comme on la désigne à l'oral */
function stkName(r){
  if(r.kind==="silk")return "Sérigraphie · "+(r.i?"dessous":"dessus");
  if(r.kind==="mask")return "Masque · "+(r.i?"dessous":"dessus");
  if(r.kind==="cu")
    return (S.cuL[r.i]?S.cuL[r.i].name:cuLabel(r.i,S.cu))+" · "+cuId(r.i,S.cu);
  const d=diAt(r.i);
  return "Diélectrique "+(r.i+1)+" · "+DI_KIND[d.k];
}
function stkColor(r){
  if(r.kind==="silk")return r.i?C_SILK_B:C_SILK_T;
  if(r.kind==="mask")return C_MASK;
  if(r.kind==="cu")return layerColor(r.i);
  const k=diAt(r.i).k;
  return k==="core"?"#4a6f57":(k==="prepreg"?"#5d8a6d":"#6b7280");
}
/* habillage d'une ligne de cuivre : son rôle se voit à la teinte */
function roleCls(i){
  const r=layerRole(i);
  return "cu"+(r==="signal"||r==="mixed"?"":" "+r);
}
/* Une ligne du tableau, colonne par colonne. */
function stkCells(r){
  const st=S.stack, tr="—";
  if(r.kind==="silk")
    return {cls:"tech",num:"",name:"Sérigraphie "+(r.i?"dessous":"dessus"),
            mat:"Encre "+st.silkColor,type:"Sérigraphie",
            w:tr,th:tr,dk:tr,df:tr};
  if(r.kind==="mask")
    return {cls:"tech",num:"",name:"Masque "+(r.i?"dessous":"dessus"),
            mat:"Vernis "+st.maskColor,type:"Épargne",
            w:tr,th:fmt(st.maskT,3),dk:fmt(st.maskEr,2),df:tr};
  if(r.kind==="cu"){
    const L=S.cuL[r.i]||{}, t=cuT(r.i), rc=roleCheck(r.i);
    return {cls:roleCls(r.i)+(rc?" douteux":""),num:String(r.i+1),
            name:L.name||cuLabel(r.i,S.cu),mat:"Cuivre",
            type:roleLabel(r.i)+(rc?" ⚠":""),warn:rc?rc.msg+" — "+rc.hint:"",
            w:ozLabel(t),th:fmt(t,3),dk:tr,df:tr};
  }
  const d=diAt(r.i);
  return {cls:"di",num:"",name:"Diélectrique "+(r.i+1),mat:d.mat,
          type:DI_KIND[d.k],w:tr,th:fmt(d.t,3),dk:fmt(d.er,2),df:fmt(d.df,3)};
}
function buildStackup(){
  const box=$("stk");
  if(!box)return;
  const st=S.stack, rows=stackRows();

  /* ---------- la coupe ---------- */
  let h='<div class="stkwrap"><table class="stk"><thead><tr>'+
    '<th class="n">#</th><th>Nom</th><th>Matière</th><th>Rôle</th>'+
    '<th class="r">Poids</th><th class="r">Épaiss.</th>'+
    '<th class="r">Dk</th><th class="r">Df</th></tr></thead><tbody>';
  rows.forEach((r,k)=>{
    const c=stkCells(r), on=(r.kind===_stkSel.kind&&r.i===_stkSel.i);
    h+='<tr class="'+c.cls+(on?" on":"")+'" data-r="'+k+'" style="--sw:'+
       esc(stkColor(r))+'">'+
       '<td class="n">'+esc(c.num)+'</td>'+
       '<td class="nm">'+esc(c.name)+'</td>'+
       '<td class="mat">'+esc(c.mat)+'</td>'+
       '<td class="ty"'+(c.warn?' title="'+esc(c.warn)+'"':"")+'>'+
         esc(c.type)+'</td>'+
       '<td class="r">'+esc(c.w)+'</td>'+
       '<td class="r">'+esc(c.th)+'</td>'+
       '<td class="r">'+esc(c.dk)+'</td>'+
       '<td class="r">'+esc(c.df)+'</td></tr>';
  });
  h+='</tbody><tfoot><tr class="tot"><td class="n"></td>'+
     '<td colspan="4">Épaisseur totale · visée '+fmt(st.target,3)+' mm</td>'+
     '<td class="r">'+fmt(stackTotal(),3)+'</td>'+
     '<td class="r"></td><td class="r"></td></tr></tfoot></table></div>';

  /* ---------- la ligne choisie ---------- */
  const sel=rows.find(r=>r.kind===_stkSel.kind&&r.i===_stkSel.i)||rows[0];
  _stkSel={kind:sel.kind,i:sel.i};
  h+='<div class="cat">'+esc(stkName(sel))+'</div>';
  if(sel.kind==="cu"){
    /* le cuivre se commande au poids : on propose les épaisseurs courantes, et
       l'épaisseur en place si elle n'en est pas une */
    const t=cuT(sel.i), um=r3(t*1000), role=layerRole(sel.i), L=S.cuL[sel.i]||{};
    const list=CU_UM.indexOf(um)>=0?CU_UM:CU_UM.concat([um]).sort((a,b)=>a-b);
    h+='<div class="prop two"><div><label>Rôle de la couche</label><select id="skRole">'+
       Object.keys(CU_ROLES).map(k=>'<option value="'+k+'"'+(k===role?" selected":"")+'>'+
         esc(CU_ROLES[k])+'</option>').join("")+'</select></div>'+
       '<div><label>Cuivre</label><select id="skT">'+
       list.map(u=>'<option value="'+u+'"'+(u===um?" selected":"")+'>'+u+' µm · '+
         esc(ozLabel(u/1000))+'</option>').join("")+
       '<option value="autre">autre…</option></select></div></div>';
    if(rolePlane(role)){
      h+='<div class="prop"><label>Net du plan</label><select id="skNet">'+
         '<option value="">— aucun —</option>'+
         netTable().map(n=>'<option'+(n.name===L.net?" selected":"")+'>'+esc(n.name)+
           '</option>').join("")+'</select></div>'+
         '<div class="stkinfo">Ce rôle entretient une zone de cuivre pleine carte '+
         'sur la couche : elle suit le contour, relie les pastilles de son net et '+
         'sert de plan de référence aux couches voisines.</div>';
    }else{
      h+='<div class="stkinfo">'+
         (role==="mixed"
          ? "Couche de signal qui porte aussi du cuivre posé à la main : les zones "+
            "dessinées avec l'outil « Zone cuivre » y restent, sans plan pleine carte."
          : "Couche de signal. Choisir « Plan de masse » ou « Plan d'alimentation » "+
            "y pose une zone pleine carte et en fait un plan de référence.")+
         '</div>';
    }
    const rc=roleCheck(sel.i);
    if(rc)
      h+='<div class="stkinfo"><b class="warn">Rôle douteux</b> : '+esc(rc.msg)+
         '.<br>'+esc(rc.hint)+'</div>';
    h+=stkHtmlRugosite(sel.i);
  }else if(sel.kind==="di"){
    const d=diAt(sel.i);
    h+='<div class="prop two"><div><label>Type</label><select id="skK">'+
       Object.keys(DI_KIND).map(k=>'<option value="'+k+'"'+(k===d.k?" selected":"")+'>'+
         esc(DI_KIND[k])+'</option>').join("")+'</select></div>'+
       numProp("skDT","Épaisseur (mm)",fmt(d.t,3),0.005,0.005)+'</div>'+
       '<div class="prop two">'+numProp("skEr","Dk (εr)",fmt(d.er,2),0.1,1)+
       numProp("skDf","Df (tan δ)",fmt(d.df,3),0.001,0)+'</div>'+
       '<div class="prop"><label>Matière</label>'+
       '<input id="skMat" value="'+esc(d.mat)+'"></div>';
  }else if(sel.kind==="mask"){
    h+='<div class="prop two">'+numProp("skMT","Épaisseur (mm/face)",fmt(st.maskT,3),0.005,0)+
       numProp("skMEr","Dk du vernis",fmt(st.maskEr,2),0.1,1)+'</div>'+
       '<div class="prop"><label>Couleur</label><select id="skMC">'+
       MASK_COLORS.map(c=>'<option'+(c===st.maskColor?" selected":"")+'>'+esc(c)+
         '</option>').join("")+'</select></div>'+
       '<div class="stkinfo">Les deux faces portent le même vernis : le modifier '+
       'ici vaut pour le dessus comme pour le dessous.</div>';
  }else{
    h+='<div class="prop"><label>Couleur de l\'encre</label><select id="skSC">'+
       SILK_COLORS.map(c=>'<option'+(c===st.silkColor?" selected":"")+'>'+esc(c)+
         '</option>').join("")+'</select></div>'+
       '<div class="stkinfo">La sérigraphie ne compte pas dans l\'épaisseur : '+
       'quelques micromètres d\'encre que personne ne facture en épaisseur.</div>';
  }

  /* ---------- synthèse ----------
     Trois chiffres et deux boutons, avec ce qu'ils veulent dire : c'est cette
     section qu'on relit avant de commander. */
  const tot=stackTotal(), ecart=r3(tot-st.target), asp=worstAspect();
  const asym=stackAsym(), sym=!asym.length, hors=Math.abs(ecart)>0.02;
  const vc=viaCensus(), P=pressList();
  h+='<div class="cat">Synthèse — bon pour commande ?</div>'+
     '<div class="prop two">'+numProp("skTarget","Épaisseur visée",fmt(st.target,3),0.05,0.05)+
       '<div><label>Obtenue</label><input value="'+fmt(tot,3)+' mm" disabled></div></div>'+
     '<div class="prop two"><div><label>Stratifié nu</label>'+
       '<input value="'+fmt(stackLam(),3)+' mm" disabled></div>'+
       '<div><label>Cuivre total</label><input value="'+fmt(stackCuT(),3)+
       ' mm" disabled></div></div>'+
     '<div class="stkinfo">'+
       'Écart à la cible <b class="'+(hors?"warn":"ok")+'">'+
       (ecart>0?"+":"")+fmt(ecart,3)+' mm</b> — '+
       (hors?'« Répartir » met les diélectriques à l\'échelle pour tomber juste, '+
             'sans toucher au cuivre.'
           :'l\'empilage tient l\'épaisseur commandée.')+'<br>'+
       'Symétrie <b class="'+(sym?"ok":"warn")+'">'+
       (sym?'empilage symétrique</b> — rien à corriger.'
          :'asymétrique</b> — une carte dissymétrique se voile à la cuisson ; '+
           '« Symétriser » égalise les couches deux à deux.<br>'+
           asym.map(x=>'&nbsp;&nbsp;· '+esc(asymLabel(x))).join('<br>'))+'<br>'+
       'Rapport d\'aspect '+
       (asp?'<b class="'+(asp.ratio>8?"warn":"ok")+'">'+fmt(asp.ratio,1)+' : 1</b> — '+
            fmt(asp.len,2)+' mm à percer pour '+fmt(asp.drill,2)+' mm de diamètre'+
            (asp.ratio>8?', au-delà de 8 : 1 la métallisation du trou se paie.':'.')
          :'<b>—</b> — il apparaîtra dès qu\'un via ou une pastille traversante '+
           'sera posé : c\'est la longueur percée divisée par le diamètre du '+
           'perçage.')+
       (S.vias.length?'<br>Vias <b>'+vc.through+'</b> traversant(s), <b>'+vc.blind+
          '</b> borgne(s), <b>'+vc.buried+'</b> enterré(s)'+
          (vc.seq?' — dont <b class="warn">'+vc.seq+'</b> '+
                  (P.length?'qu\'aucun pressage déclaré ne permet':'hors d\'un pressage unique')+
                  ' : le contrôle DRC dit lesquels et pourquoi.':'.')
        :'')+
     '</div>'+
     stkHtmlPressages(P)+
     '<div class="prop"><div class="row">'+
       '<button class="tb" id="skFit"'+(hors?"":" disabled")+' title="'+
         (hors?"Met les diélectriques à l\'échelle pour atteindre l\'épaisseur visée."
             :"L\'épaisseur obtenue est déjà celle visée.")+'">Répartir sur la cible</button>'+
       '<button class="tb" id="skSym"'+(sym?" disabled":"")+' title="'+
         (sym?"L\'empilage est déjà symétrique."
            :"Donne à chaque couche la moyenne de sa jumelle, de part et d\'autre du milieu.")+
         '">Symétriser</button></div>'+
       '<div class="row"><button class="tb" id="skReport" title="Enregistre la coupe, '+
       'les matières et les rôles dans un fichier texte, à joindre à une '+
       'commande. Il est déjà dans l\'archive de fabrication sous EMPILAGE.txt.">'+
       'Exporter la feuille .txt</button></div></div>'+
     '<div class="cat">Finition</div>'+
     '<div class="prop"><label>Finition du cuivre</label><select id="skFin">'+
       FINISHES.map(f=>'<option'+(f===st.finish?" selected":"")+'>'+esc(f)+
         '</option>').join("")+'</select></div>'+
     '<div class="prop"><label>Traitement des vias</label><select id="skVia">'+
       Object.keys(VIA_FINISH).map(k=>'<option value="'+k+'"'+
         (k===S.rule.viaFinish?" selected":"")+'>'+esc(VIA_FINISH[k])+
         '</option>').join("")+'</select></div>'+
     '<div class="stkinfo">'+
       (S.rule.viaFinish==="open"
        ? 'Vias laissés nus : le masque s\'ouvre dessus. À éviter sous un '+
          'composant, la soudure part dans le trou.'
        : (S.rule.viaFinish==="filled"
           ? 'Bouchés puis plaqués : c\'est ce qui permet de poser une pastille '+
             'sur le via, sous un BGA par exemple. C\'est aussi le plus cher.'
           : 'Le masque ne s\'ouvre pas sur les vias.'))+
     '</div>'+
     stkHtmlModeles()+
     cpHtmlEmpilage();

  box.innerHTML=h;

  /* ---------- modèles d'usine ---------- */
  const pre=$("stkPreset");
  if(pre){
    const list=presetsFor(S.cu);
    pre.innerHTML='<option value="">— choisir —</option>'+
      list.map((p,i)=>'<option value="'+i+'">'+esc(p.name)+'</option>').join("");
    pre.value="";
    pre.onchange=()=>{
      const p=list[+pre.value];
      pre.value="";
      if(!p)return;
      push();applyPreset(p);touch();buildStackup();
      hint("Empilage physique : modèle « "+p.name+" » appliqué.");
    };
  }

  /* ---------- écouteurs ---------- */
  box.querySelectorAll("tr[data-r]").forEach(el=>{
    el.onclick=()=>{
      const r=rows[+el.dataset.r];
      if(r)stkPick(r.kind,r.i);
    };
  });
  /* le document change : on passe par push() pour rester annulable */
  const bind=(id,fn)=>{
    const el=$(id);
    if(el)el.onchange=()=>{
      const v=parseFloat(el.value);
      if(!Number.isFinite(v)){buildStackup();return;}
      push();fn(v);touch();buildStackup();
    };
  };
  const pick=(id,fn)=>{
    const el=$(id);
    if(el)el.onchange=()=>{push();fn(el.value);touch();buildStackup();};
  };
  /* changer le rôle d'une couche pose ou retire du cuivre : tout l'écran suit */
  const roleDone=msg=>{
    touch();buildLayers();buildTabs();refreshPanels();draw();
    if(msg)hint(msg);
  };
  if(_stkSel.kind==="cu"){
    const el=$("skT");
    if(el)el.onchange=()=>{
      const v=parseFloat(el.value==="autre"
        ? prompt("Épaisseur du cuivre, en micromètres :",fmt(cuT(_stkSel.i)*1000,1))
        : el.value);
      if(!Number.isFinite(v)){buildStackup();return;}
      push();st.cu[_stkSel.i].t=r4(clamp(v,1,2000)/1000);touch();buildStackup();
    };
    const rl=$("skRole");
    if(rl)rl.onchange=()=>{
      const i=_stkSel.i, r=rl.value;
      push();
      if(!setLayerRole(i,r)){buildStackup();return;}
      roleDone(cuId(i,S.cu)+" : "+CU_ROLES[r]+
        (rolePlane(r)?" sur "+(S.cuL[i].net||"aucun net")+
          ". La zone pleine carte suit le contour.":"."));
    };
    const nt=$("skNet");
    if(nt)nt.onchange=()=>{
      const i=_stkSel.i;
      push();setLayerRole(i,layerRole(i),nt.value);
      roleDone(cuId(i,S.cu)+" : plan sur "+(S.cuL[i].net||"aucun net")+".");
    };
  }
  if(_stkSel.kind==="di"){
    const d=st.di[_stkSel.i];
    bind("skDT",v=>{d.t=r4(clamp(v,0.005,20));});
    bind("skEr",v=>{d.er=clamp(v,1,30);});
    bind("skDf",v=>{d.df=clamp(v,0,1);});
    pick("skK",v=>{d.k=DI_KIND[v]?v:d.k;});
    const mt=$("skMat");
    if(mt)mt.onchange=()=>{
      push();d.mat=mt.value.slice(0,40).trim()||"FR-4";touch();buildStackup();
    };
  }
  if(_stkSel.kind==="mask"){
    bind("skMT",v=>{st.maskT=r4(clamp(v,0,1));});
    bind("skMEr",v=>{st.maskEr=clamp(v,1,20);});
  }
  stkBindRugosite(bind,pick);
  stkBindModeles(bind,pick);
  stkBindPressages(P);
  bind("skTarget",v=>{st.target=clamp(v,0.05,50);});
  pick("skFin",v=>{if(FINISHES.indexOf(v)>=0)st.finish=v;});
  /* le traitement des vias change le masque : il faut redessiner */
  const vfs=$("skVia");
  if(vfs)vfs.onchange=()=>{
    const v=vfs.value;
    if(!VIA_FINISH[v]){buildStackup();return;}
    push();S.rule.viaFinish=v;touch();buildStackup();draw();
    hint("Vias : "+VIA_FINISH[v].toLowerCase()+".");
  };
  pick("skMC",v=>{if(MASK_COLORS.indexOf(v)>=0)st.maskColor=v;});
  pick("skSC",v=>{if(SILK_COLORS.indexOf(v)>=0)st.silkColor=v;});
  const fit=$("skFit");
  if(fit&&hors)fit.onclick=()=>{
    push();
    const done=stackFit();
    touch();buildStackup();
    hint(done?"Diélectriques répartis : la carte tombe sur "+fmt(stackTotal(),3)+" mm."
             :"Cible inatteignable : le cuivre et le masque en occupent déjà autant.");
  };
  const symb=$("skSym");
  if(symb&&!sym)symb.onclick=()=>{
    push();stackMirror();touch();buildStackup();
    hint("Empilage symétrisé : chaque couche prend la moyenne de sa jumelle.");
  };
  const rep=$("skReport");
  if(rep)rep.onclick=()=>{
    dl(new Blob([stackReport()],{type:"text/plain"}),"empilage.txt");
    hint("Feuille d'empilage enregistrée dans empilage.txt.");
  };
  cpBrancherEmpilage();
}
/* ---------- laminage séquentiel ----------
   La séquence de pressages (01-core.js, `pressNorm`) : on en ajoute une,
   cuivre de / à, ou on en retire une ; une plage qui couperait une âme ou en
   croiserait une autre est refusée plutôt que corrigée. */
function stkHtmlPressages(P){
  if(S.cu<3)return "";
  const opt=d=>S.cuL.map((L,i)=>'<option value="'+i+'"'+(i===d?" selected":"")+'>'+
    esc(cuId(i,S.cu))+'</option>').join("");
  let h='<div class="cat">Pressages — laminage séquentiel</div>';
  P.forEach((p,i)=>{
    h+='<div class="prop"><div class="row">Pressage '+(i+1)+' : '+esc(pressNom(p))+
       ' <button class="tb" id="skPrX'+i+'">Retirer</button></div></div>';
  });
  h+='<div class="prop two"><div><label>Du cuivre</label><select id="skPrA">'+opt(1)+
     '</select></div><div><label>Au cuivre</label><select id="skPrB">'+opt(S.cu-2)+
     '</select></div></div>'+
     '<div class="prop"><div class="row"><button class="tb" id="skPrAdd">'+
     'Ajouter un pressage</button></div></div>'+
     '<div class="stkinfo">'+(P.length
       ? '<b>'+(P.length+1)+'</b> pressages : '+esc(pressTxt(P))+'. Chaque âme est '+
         'pressée d\'avance. Un via qu\'aucun pressage ne permet est une erreur au DRC.'
       : 'Séquence non décrite : un seul pressage est supposé, et les vias qui en '+
         'demandent plus restent des remarques au DRC. Décrire les pressages, de '+
         'l\'intérieur vers l\'extérieur, en fait des erreurs.')+'</div>';
  const me=S.stack.microEmpile||"";
  h+='<div class="prop"><label title="Micro-vias empilés au même point : chacun rempli de cuivre et bouché. '+
     'Sans réponse du fabricant, le DRC le rappelle en remarque.">Micro-vias empilés</label><select id="skMicro">'+
     [["","à confirmer"],["oui","acceptés"],["non","refusés (escalier seulement)"]].map(([k,t])=>
       '<option value="'+k+'"'+(k===me?" selected":"")+'>'+t+'</option>').join("")+'</select></div>';
  return h;
}
function stkBindPressages(P){
  const fini=L=>{if(L.length)S.stack.press=L;else delete S.stack.press;touch();buildStackup();};
  P.forEach((p,i)=>{
    const x=$("skPrX"+i);
    if(x)x.onclick=()=>{push();fini(P.filter((q,k)=>k!==i));
      hint("Pressage "+pressNom(p)+" retiré.");};
  });
  const mi=$("skMicro");
  if(mi)mi.onchange=()=>{push();if(mi.value)S.stack.microEmpile=mi.value;else delete S.stack.microEmpile;touch();buildStackup();};
  const add=$("skPrAdd");
  if(add)add.onclick=()=>{
    const a=+$("skPrA").value, b=+$("skPrB").value;
    const L=pressNorm(P.concat([{a:Math.min(a,b),b:Math.max(a,b)}]),S.cu,S.stack.di);
    if(L.length===P.length){
      hint("Pressage refusé : la carte entière, une plage déjà là, une âme coupée "+
           "ou un autre pressage croisé.");
      return;
    }
    push();fini(L);
    hint("Pressage "+pressNom({a:Math.min(a,b),b:Math.max(a,b)})+" ajouté.");
  };
}
/* ---------- rugosité du cuivre et modèles de simulation ----------
   La rugosité se saisit sur la ligne de cuivre, comme son épaisseur : c'est
   le feuillard qu'on commande. Le modèle (01-core.js, `rugNorm`) n'écrit rien
   tant qu'elle est nulle. Les options de modèle valent pour toute la carte :
   elles vivent sous la synthèse. */
function stkHtmlRugosite(i){
  const r=cuRug(i), m=r?r.m:"hammerstad";
  const pre=RUG_PRESETS.find(p=>{
    if(!r)return p.rms===0&&p.m==="hammerstad"&&!p.decl;
    /* le plan lisse DÉCLARÉ a son réglage à lui (01-core.js) */
    if(r.decl)return p.decl===true;
    return !p.decl&&p.m===r.m&&(r.m==="huray"?(p.a===r.a&&p.sr===r.sr):p.rms===r.rms);
  });
  let h='<div class="prop"><label>Rugosité du cuivre</label><select id="skRugP">'+
    RUG_PRESETS.map(p=>'<option value="'+esc(p.id)+'"'+(pre===p?" selected":"")+'>'+
      esc(p.n)+'</option>').join("")+
    (pre?"":'<option value="" selected>Saisie : '+esc(rugLabel(r))+'</option>')+
    '</select></div>'+
    '<div class="prop two"><div><label>Modèle</label><select id="skRugM">'+
    Object.keys(RUG_MODELES).map(k=>'<option value="'+k+'"'+(k===m?" selected":"")+'>'+
      esc(RUG_MODELES[k])+'</option>').join("")+'</select></div>';
  if(m==="huray")
    h+=numProp("skRugA","Rayon des nodules (µm)",r?fmt(r.a,2):"0",0.05,0)+'</div>'+
       '<div class="prop two">'+numProp("skRugSR","Rapport de surface SR",r?fmt(r.sr,2):"0",0.1,0)+
       '<div></div></div>';
  else
    h+=numProp("skRugRms","Rugosité RMS Rq (µm)",r?fmt(r.rms,2):"0",0.05,0)+'</div>';
  h+='<div class="stkinfo">'+
     (r&&r.decl?'Lisse déclaré : ce cuivre est compté lisse même quand il sert de '+
        'plan de référence à une piste rugueuse (sans déclaration, le plan '+
        'prend la rugosité de la piste). Le document envoie Rq = 0.'
      :r?'Comptée dans les pertes du cuivre de cette couche (simulation, RF, '+
        'œil, diaphonie) : facteur '+
        (m==="huray"?'de Huray, borné par 1 + 3/2 · SR.'
                    :'de Hammerstad-Groiss, qui sature à 2 quand Rq dépasse '+
                     'la profondeur de peau (0,66 µm à 10 GHz).')
       :'Lisse : les pertes du cuivre sont celles d\'une surface plane. Un '+
        'feuillard standard (Rq ≈ 2 µm) double presque la perte du cuivre '+
        'à 10 GHz. Sous une piste rugueuse, un plan qui ne déclare rien '+
        'prend la rugosité de la piste : choisissez « Lisse déclaré » pour '+
        'qu\'il reste lisse.')+'</div>';
  return h;
}
function stkHtmlModeles(){
  const m=simModeles();
  return '<div class="cat">Modèles de simulation</div>'+
    '<div class="prop"><label><input type="checkbox" id="skCausal"'+
      (m.causal?" checked":"")+'> Diélectrique causal (Djordjevic-Sarkar)</label></div>'+
    '<div class="prop two">'+
      numProp("skFref","Fréquence de la fiche (GHz)",fmt(m.fref/1e9,3),0.1,0.001,!m.causal)+
      '<div><label>Modèle de via</label><select id="skViaM">'+
      Object.keys(SIM_MODELES_VIA).map(k=>'<option value="'+k+'"'+(k===m.via?" selected":"")+'>'+
        esc(SIM_MODELES_VIA[k])+'</option>').join("")+'</select></div></div>'+
    '<div class="stkinfo">'+
      (m.causal?'Dk et Df sont lus comme les valeurs de la fiche à '+fmt(m.fref/1e9,3)+
                ' GHz et prolongés de façon causale : Dk décroît avec la fréquence, '+
                'et la vitesse de phase comme les pertes le suivent.'
               :'Dk et Df constants sur toute la bande : simple, mais non causal — '+
                'une réponse impulsionnelle (œil) en part légèrement de travers.')+
      '<br>Via « auto » : réseau en π tant que le via est court devant la '+
      'longueur d\'onde, ligne répartie au-delà ; les deux ont le même L et le même C.'+
    '</div>';
}
function stkBindRugosite(bind,pick){
  if(_stkSel.kind!=="cu")return;
  const i=_stkSel.i;
  pick("skRugP",v=>{
    const p=RUG_PRESETS.find(q=>q.id===v);
    if(p)setCuRug(i,p);
  });
  pick("skRugM",v=>{
    const r=cuRug(i)||{};
    /* changer de modèle repart d'un réglage usuel : un Rq ne se convertit
       pas en nodules */
    if(v==="huray"&&r.m!=="huray")setCuRug(i,RUG_PRESETS.find(p=>p.id==="hu-std"));
    else if(v==="hammerstad"&&r.m!=="hammerstad")setCuRug(i,RUG_PRESETS.find(p=>p.id==="std"));
  });
  const r=()=>cuRug(i)||{};
  bind("skRugRms",v=>{setCuRug(i,{m:"hammerstad",rms:v});});
  bind("skRugA",v=>{setCuRug(i,{m:"huray",a:v,sr:r().sr||0});});
  bind("skRugSR",v=>{setCuRug(i,{m:"huray",a:r().a||0,sr:v});});
}
function stkBindModeles(bind,pick){
  const c=$("skCausal");
  if(c)c.onchange=()=>{push();setSimModeles({causal:!!c.checked});touch();buildStackup();};
  bind("skFref",v=>{if(v>0)setSimModeles({fref:clamp(v,0.001,1000)*1e9});});
  pick("skViaM",v=>{if(SIM_MODELES_VIA[v])setSimModeles({via:v});});
}
/* ---------- contre-perçage (back-drill) ----------
   Les règles se saisissent ici, avec l'empilage qu'elles percent ; elles
   s'appliquent ensuite à un via (panneau Propriétés), à un net ou à une
   classe (gestionnaire de contraintes, onglet « Topologie et moignons »).
   Le modèle est dans 01-core.js (`cpVia`). */
function cpAjouter(o){
  o=o||{};
  if(!S.stack.cp)S.stack.cp=[];
  let k=1;while(S.stack.cp.some(r=>r.id==="cp"+k))k++;
  const r=cpNormRegles([Object.assign({id:"cp"+k,cote:"dessous",garde:-1},o)],S.cu)[0];
  r.id="cp"+k;
  S.stack.cp.push(r);
  touch();
  return r;
}
function cpModifier(id,cle,val){
  const L=S.stack.cp||[], i=L.findIndex(r=>r.id===id);
  if(i<0)return null;
  const o=Object.assign({},L[i]);
  o[cle]=val;
  /* changer de face : la couche à garder d'une face ne vaut rien pour l'autre */
  if(cle==="cote"&&val!==L[i].cote)o.garde=-1;
  L[i]=cpNormRegles([o],S.cu)[0];
  L[i].id=id;
  touch();
  return L[i];
}
/* Une règle retirée ne laisse personne la viser : vias, nets et classes qui
   la nommaient reviennent à l'héritage. */
function cpSupprimer(id){
  const L=S.stack.cp||[];
  if(!L.some(r=>r.id===id))return false;
  S.stack.cp=L.filter(r=>r.id!==id);
  if(!S.stack.cp.length)delete S.stack.cp;
  for(const v of S.vias)if(v.cp===id)delete v.cp;
  const C=S.contraintes||{};
  for(const t of [C.classes,C.nets])
    for(const nom in (t||{}))
      if(t[nom].cp===id){delete t[nom].cp;if(!Object.keys(t[nom]).length)delete t[nom];}
  touch();
  return true;
}
/* les couches qu'une règle peut garder : pas la face d'où l'on repasse */
function cpGardesPossibles(cote){
  const out=[];
  for(let i=0;i<S.cu;i++)if(cote==="dessous"?i<S.cu-1:i>0)out.push(i);
  return out;
}
function cpHtmlEmpilage(){
  if(S.cu<2)return "";
  const L=cpRegles(), perces=cpViasPerces();
  let h='<div class="cat">Contre-perçage (back-drill)</div>';
  L.forEach((r,i)=>{
    const ces=perces.filter(c=>c.regle.id===r.id), f=ces.filter(c=>c.faute).length;
    h+='<div class="prop two"><div><label>'+esc(r.id)+' · face percée</label><select id="skCpC'+i+'">'+
       Object.keys(CP_COTES).map(k=>'<option value="'+k+'"'+(k===r.cote?" selected":"")+'>'+
         esc(CP_COTES[k])+'</option>').join("")+'</select></div>'+
       '<div><label>Couche à ne pas couper</label><select id="skCpG'+i+'">'+
       '<option value="-1"'+(r.garde<0?" selected":"")+'>auto — la dernière empruntée</option>'+
       cpGardesPossibles(r.cote).map(l=>'<option value="'+l+'"'+(l===r.garde?" selected":"")+'>'+
         esc(cpNomCouche(l)+" "+((S.cuL[l]&&S.cuL[l].name)||cuLabel(l,S.cu)))+'</option>').join("")+
       '</select></div></div>'+
       '<div class="prop two">'+numProp("skCpS"+i,"Surperçage (mm)",fmt(r.sur,2),0.05,0)+
       numProp("skCpR"+i,"Moignon résiduel admis (mm)",fmt(r.res,2),0.05,0)+'</div>'+
       '<div class="stkinfo">'+(ces.length
         ? '<b>'+ces.length+'</b> via(s) contre-percé(s), foret Ø perçage + '+fmt(r.sur,2)+' mm'+
           (f?' — dont <b class="warn">'+f+'</b> impossible(s) : le DRC dit pourquoi.':'.')
         : 'Aucun via ne la prend encore : choisissez-la sur un via, un net ou une classe.')+
       ' <button class="tb" id="skCpX'+i+'">Supprimer '+esc(r.id)+'</button></div>';
  });
  h+='<div class="prop"><div class="row"><button class="tb" id="skCpAdd" title="Une règle de '+
     'contre-perçage : la face d\'où l\'on repasse, la couche à garder, le surperçage et le moignon '+
     'résiduel admis.">Nouvelle règle de contre-perçage</button></div></div>'+
     '<div class="stkinfo">Le contre-perçage repasse un foret plus gros dans un via métallisé, '+
     'depuis une face, et s\'arrête avant la couche à ne pas couper : le moignon du via tombe au '+
     'moignon résiduel (0,1 à 0,25 mm d\'usage). Une règle vaut pour un via (Propriétés), un net ou '+
     'une classe (Contraintes → Topologie et moignons). Les moignons, la simulation et la '+
     'vérification de la carte en tiennent compte ; un fichier de perçage par paire de couches '+
     '(…-BACKDRILL-B-In2.DRL) part dans l\'archive de fabrication, et le plan de fabrication les cote.</div>';
  return h;
}
function cpBrancherEmpilage(){
  const fini=msg=>{refreshPanels();draw();if(msg)hint(msg);};
  cpRegles().forEach((r,i)=>{
    const id=r.id;
    const sur=(k,cle,lire)=>{const el=$(k+i);if(el)el.onchange=()=>{
      const v=lire(el.value);
      if(v==null){buildStackup();return;}
      push();cpModifier(id,cle,v);fini();
    };};
    sur("skCpC","cote",v=>CP_COTES[v]?v:null);
    sur("skCpG","garde",v=>Number.isFinite(+v)?+v:null);
    const n=v=>{const x=parseFloat(String(v).replace(",","."));return Number.isFinite(x)&&x>=0?x:null;};
    sur("skCpS","sur",n);
    sur("skCpR","res",n);
    const x=$("skCpX"+i);
    if(x)x.onclick=()=>{push();cpSupprimer(id);fini("Règle de contre-perçage "+id+" retirée.");};
  });
  const add=$("skCpAdd");
  if(add)add.onclick=()=>{
    push();const r=cpAjouter();
    fini("Règle "+r.id+" : "+cpLibelle(r)+". Choisissez-la sur un via, un net ou une classe.");
  };
}
/* buildStackup() suit le mouvement : les rôles de couche et les zones changent
   sous lui, et la coupe les montre. */
function refreshPanels(){
  buildProps();buildList();buildTabs();buildStackup();
  if(typeof buildDiffPairs==="function")buildDiffPairs();
  /* Le panneau de simulation suit la même horloge que les autres : entre deux
     regards, on a routé, et surtout on a changé de sélection — c'est elle que
     la simulation d'impédance mesure. L'argument vrai lui dit de ne PAS
     redemander un dessin : `refreshPanels()` est presque toujours suivi d'un
     `draw()`, qui lira la nouvelle liste de segments de toute façon. Gardé par
     un `typeof` comme les autres appels vers un fichier chargé plus tard. */
  if(typeof simRafraichir==="function")simRafraichir(true);
}

function buildProps(){
  const box=$("props");
  const fps=[...S.sel.fps].map(fpById).filter(Boolean);
  const tr=[...S.sel.tracks], vi=[...S.sel.vias], zo=[...S.sel.zones];
  /* Les découpes comptent dans le total : sans cela une découpe prise avec une
     empreinte laissait croire que l'empreinte était seule sélectionnée. */
  const ct=[...S.sel.cuts];
  const dr=selDrawingsPcb();
  const hl=selHolesPcb();
  const dc=selDecoupes(), zi=typeof selInterdits==="function"?selInterdits():[];   // 38-interdits.js se charge après init()
  const only=n=>fps.length+tr.length+vi.length+zo.length+ct.length+dr.length+hl.length+
    dc.length+zi.length+(S.sel.edge?1:0)===n;
  if(S.selRef!=null&&only(0)&&fpById(S.selRef))return propsRefText(box,fpById(S.selRef));
  if(fps.length===1&&only(1)&&S.selPad&&S.selPad.id===fps[0].id&&padsOf(fps[0])[S.selPad.k])
    return propsPad(box,fps[0],S.selPad.k);
  if(fps.length===1&&only(1))return propsFp(box,fps[0]);
  if(tr.length===1&&only(1))return propsTrack(box,tr[0]);
  if(vi.length===1&&only(1))return propsVia(box,vi[0]);
  if(hl.length===1&&only(1))return propsHole(box,hl[0]);
  if(S.sel.edge&&only(1))return propsBoard(box);
  if(dc.length===1&&only(1))return propsDecoupe(box,dc[0]);
  if(zi.length===1&&only(1))return propsInterdit(box,zi[0]);
  if(zo.length===1&&only(1))return propsZone(box,zo[0]);
  if(dr.length===1&&only(1))return propsDrawing(box,dr[0]);
  /* Une piste prise entière — Maj+clic, ou Maj+double-clic qui la suit d'une
     couche à l'autre — arrive ici avec ses vias : c'est un seul objet, et le
     panneau la traite comme telle plutôt que de la compter comme un lasso. */
  if(tr.length&&only(tr.length+vi.length))return propsTracks(box,tr,vi);
  /* Tout le reste — cinq vias au lasso, dix empreintes, un mélange — passe par
     le panneau de groupes : une ligne par jeu de cotes identiques, et les
     champs commandent le groupe entier. */
  if(!only(0))return propsMulti(box,fps,tr,vi,zo,ct,dr,hl,dc,zi);
  const c=conn();
  box.innerHTML='<div class="empty">Rien de sélectionné.<br><br>'+
    S.fps.length+' empreinte(s) · '+c.unrouted+' liaison(s) restant à router.'+
    (c.approx?'<br><span style="color:var(--txt-dim)">Îlots de cuivre en cours d\'analyse…</span>':"")+
    '</div>'+
    '<div class="prop"><div class="row">'+
    '<button class="tb" id="pAuto">Placement auto</button>'+
    '<button class="tb" id="pAutoSat" title="Seulement les satellites : chaque découplage et composant série va contre sa broche, le reste ne bouge pas">Satellites</button>'+
    '<button class="tb" id="pArr">Ranger à côté</button></div></div>';
  const satDit=r=>{
    const sat=[];
    if(r.decouplage)sat.push(r.decouplage+" découplage(s)");
    if(r.serie)sat.push(r.serie+" composant(s) série");
    if(r.chaine)sat.push(r.chaine+" en chaîne");
    return (sat.length?" — contre leur broche : "+sat.join(", "):"")+
      (r.sansPlace&&r.sansPlace.length?" — sans place : "+r.sansPlace.join(", "):"");
  };
  const a=$("pAuto");
  if(a)a.onclick=()=>{
    const r=autoPlace(150)||{};
    refreshPanels();draw();
    hint("Placement dégrossi"+satDit(r)+placementBilan()+". Points de test laissés à la main. Ajustez, rien n'est figé.");
  };
  const as=$("pAutoSat");
  if(as)as.onclick=()=>{
    const avant=serialize(), r=placerSatellites();
    // rien n'a bougé : pas d'étape Ctrl+Z pour rien
    if(serialize()!==avant){pushSnap(avant);touch();refreshPanels();draw();}
    hint("Satellites"+(satDit(r)||" : rien à placer")+placementBilan()+". Ajustez, rien n'est figé.");
  };
  const b=$("pArr");
  if(b)b.onclick=()=>{
    push();arrange(S.fps.slice());placementDegage();touch();draw();
    const reste=placementBilan();
    if(reste)hint("Rangement"+reste+".");
  };
}
function propsHole(box, h){
  box.innerHTML=
    '<div class="prop"><label>Trou NPTH</label>'+
    '<div class="cihint" style="color:var(--txt-dim);font-size:11px;margin-bottom:6px;">Trou mécanique non métallisé autonome hors empreinte</div></div>'+
    '<div class="prop"><label>Diamètre de perçage (mm)</label>'+
    '<input id="pHoleD" type="number" step="0.1" min="0.4" max="30" value="'+fmt(h.d,2)+'">'+
    '<div style="margin-top:4px;display:flex;gap:4px;flex-wrap:wrap;">'+
    '<button class="tb" style="padding:2px 6px;font-size:10px" id="pHoleM2">M2 (2,2 mm)</button>'+
    '<button class="tb" style="padding:2px 6px;font-size:10px" id="pHoleM25">M2.5 (2,7 mm)</button>'+
    '<button class="tb" style="padding:2px 6px;font-size:10px" id="pHoleM3">M3 (3,2 mm)</button>'+
    '<button class="tb" style="padding:2px 6px;font-size:10px" id="pHoleM4">M4 (4,2 mm)</button>'+
    '</div></div>'+
    '<div class="prop two"><div><label title="Longueur hors tout d\'une fente ; 0, ou pas plus que le Ø : trou rond">Longueur (mm)</label>'+
    '<input id="pHoleL" type="number" step="0.1" min="0" max="60" value="'+(h.w>h.d?fmt(h.w,2):0)+'"></div>'+
    '<div><label title="Angle de la longueur, en degrés">Angle (°)</label><input id="pHoleR" type="number" step="15" value="'+fmt(h.rot||0,1)+'"></div></div>'+
    '<div class="prop two"><div><label>X (mm)</label><input id="pHoleX" type="number" step="0.1" value="'+fmt(ux(h.x),3)+'"></div>'+
    '<div><label>Y (mm)</label><input id="pHoleY" type="number" step="0.1" value="'+fmt(uy(h.y),3)+'"></div></div>'+
    '<div class="prop"><label><input id="pHoleLock" type="checkbox"'+(h.locked?' checked':'')+'> Verrouiller la position</label></div>'+
    '<div class="prop"><div class="row"><button class="tb" id="pHoleDel">Supprimer le trou NPTH</button></div></div>'+
    '<div class="pinnote">Perçage non plaqué sans cuivre, traversant toutes les couches. '+
    'Exporté dans le fichier d\'outils Excellon *-NPTH.TXT.</div>';

  const inD=$("pHoleD");
  if(inD)inD.onchange=e=>{
    const v=+e.target.value.replace(",",".");
    if(Number.isFinite(v)&&v>=0.4&&v<=30){
      push();h.d=r4(v);S.curHoleD=h.d;touch();buildProps();draw();
    }
  };
  const setPreset=d=>{push();h.d=d;S.curHoleD=d;touch();buildProps();draw();};
  if($("pHoleM2"))$("pHoleM2").onclick=()=>setPreset(2.2);
  if($("pHoleM25"))$("pHoleM25").onclick=()=>setPreset(2.7);
  if($("pHoleM3"))$("pHoleM3").onclick=()=>setPreset(3.2);
  if($("pHoleM4"))$("pHoleM4").onclick=()=>setPreset(4.2);

  /* fente : longueur au-delà du Ø, sinon le trou redevient rond (sans clé) */
  const inL=$("pHoleL");
  if(inL)inL.onchange=e=>{
    const v=+String(e.target.value).replace(",",".");
    if(!Number.isFinite(v))return;
    push();
    if(v>h.d){h.w=r4(Math.min(60,v));}else{delete h.w;delete h.rot;}
    touch();buildProps();draw();
  };
  const inR=$("pHoleR");
  if(inR)inR.onchange=e=>{
    const v=+String(e.target.value).replace(",",".");
    if(!Number.isFinite(v)||!(h.w>h.d))return;
    push();const r=padRot(v);if(r)h.rot=r;else delete h.rot;touch();buildProps();draw();
  };
  const inX=$("pHoleX");
  if(inX)inX.onchange=e=>{
    const v=numSaisi(e.target.value);
    if(h.locked){buildProps();hint("Trou verrouillé : déverrouillez-le pour le déplacer.");return;}
    if(Number.isFinite(v)){push();h.x=r4(wxu(v));touch();buildProps();draw();}   // saisi depuis l'origine, comme une empreinte
  };
  const inY=$("pHoleY");
  if(inY)inY.onchange=e=>{
    const v=numSaisi(e.target.value);
    if(h.locked){buildProps();hint("Trou verrouillé : déverrouillez-le pour le déplacer.");return;}
    if(Number.isFinite(v)){push();h.y=r4(wyu(v));touch();buildProps();draw();}
  };
  const inLock=$("pHoleLock");
  if(inLock)inLock.onchange=e=>{
    push();h.locked=!!e.target.checked;touch();buildProps();draw();
  };
  const bDel=$("pHoleDel");
  if(bDel)bDel.onclick=deleteSel;
}
const drwCouchesOptions=l=>DRW_COUCHES.map(c=>'<option value="'+c[0]+'"'+(l===c[0]?" selected":"")+'>'+esc(c[2]+" ("+c[1]+")")+"</option>").join("");
function propsDrawing(box, d){
  /* aplat de sérigraphie : sa face, sa taille, et le retirer */
  if(d.shape==="poly"){
    const b=polyBBox(d.pts);
    box.innerHTML=
      '<div class="cat">Aplat de sérigraphie</div>'+
      '<div class="prop"><label>Couche</label><select id="pDrwLayer">'+
      drwCouchesOptions(d.layer)+
      '</select></div>'+
      '<div class="prop two"><div><label>Largeur (mm)</label><input value="'+fmt(b.x2-b.x1,2)+'" disabled></div>'+
      '<div><label>Hauteur (mm)</label><input value="'+fmt(b.y2-b.y1,2)+'" disabled></div></div>'+
      '<div class="prop two"><div><label>Sommets</label><input value="'+d.pts.length+'" disabled></div>'+
      '<div><label>Trous</label><input value="'+((d.trous||[]).length)+'" disabled></div></div>'+
      '<div class="prop"><div class="row"><button class="tb" id="pDrwDel">Supprimer l\'aplat</button></div></div>'+
      '<div class="pinnote">Encre pleine, exportée en région dans les Gerber .GTO / .GBO. '+
      'Se déplace avec la sélection, tourne avec R.</div>';
    $("pDrwLayer").onchange=e=>{push();d.layer=e.target.value;S.show[d.layer]=true;buildLayers();touch();draw();};
    $("pDrwDel").onclick=()=>{push();S.drawings=S.drawings.filter(o=>o!==d);clearSel();touch();refreshPanels();draw();};
    return;
  }
  const isText = d.shape === "text";
  const isRect = d.shape === "rect";
  if(isText){
    box.innerHTML=
      '<div class="prop"><label>Forme</label>'+
      '<select id="pDrwShape">'+
      '<option value="text" selected>Texte libre</option>'+
      '<option value="line">Trait (segment)</option>'+
      '<option value="rect">Rectangle (cadre)</option>'+
      '</select></div>'+
      '<div class="prop"><label>Texte de sérigraphie</label>'+
      '<input id="pDrwTxt" type="text" value="'+esc(d.text||"")+'"></div>'+
      '<div class="prop"><label>Couche</label>'+
      '<select id="pDrwLayer">'+
      drwCouchesOptions(d.layer)+
      '</select></div>'+
      '<div class="prop"><label>Hauteur de police (mm)</label>'+
      '<input id="pDrwSize" type="number" step="0.1" min="0.5" max="25" value="'+fmt(d.size||d.height||1.5,2)+'"></div>'+
      '<div class="prop"><label>Épaisseur de trait (mm)</label>'+
      '<input id="pDrwWidth" type="number" step="0.05" min="0.05" max="5" value="'+fmt(d.width||0.15,2)+'"></div>'+
      '<div class="prop"><label>Orientation / Rotation</label>'+
      '<select id="pDrwRot">'+
      '<option value="0"'+(((d.rot||0)%360===0)?' selected':'')+'>0° (Horizontal)</option>'+
      '<option value="90"'+(((d.rot||0)%360===90)?' selected':'')+'>90° (Vertical)</option>'+
      '<option value="180"'+(((d.rot||0)%360===180)?' selected':'')+'>180°</option>'+
      '<option value="270"'+(((d.rot||0)%360===270)?' selected':'')+'>270°</option>'+
      '</select></div>'+
      '<div class="prop two"><div><label>X (mm)</label><input id="pDrwX" value="'+fmt(ux(d.x1),3)+'"></div>'+
      '<div><label>Y (mm)</label><input id="pDrwY" value="'+fmt(uy(d.y1),3)+'"></div></div>'+
      '<div class="prop"><div class="row"><button class="tb" id="pDrwDel">Supprimer le texte</button></div></div>'+
      '<div class="pinnote">Texte vectoriel tracé sur la sérigraphie. Exporté dans les fichiers Gerber .GTO et .GBO.</div>';

    const inTxt=$("pDrwTxt");
    let saisie=false;   // un seul instantané par saisie, pas un par frappe (la pile en garde 80)
    if(inTxt)inTxt.oninput=inTxt.onchange=e=>{
      if(e.target.value!==d.text){
        if(!saisie){push();saisie=true;}
        d.text=e.target.value;touch();draw();
      }
      if(e.type==="change")saisie=false;
    };
    const sShape=$("pDrwShape");
    if(sShape)sShape.onchange=e=>{
      push();d.shape=e.target.value;d.type=d.shape;touch();buildProps();draw();
    };
    const sLayer=$("pDrwLayer");
    if(sLayer)sLayer.onchange=e=>{
      push();d.layer=e.target.value;S.show[d.layer]=true;buildLayers();touch();draw();
    };
    const inSize=$("pDrwSize");
    if(inSize)inSize.onchange=e=>{
      const v=+e.target.value.replace(",",".");
      if(Number.isFinite(v)&&v>=0.5&&v<=25){
        push();d.size=r4(v);d.height=d.size;touch();draw();
      }
    };
    const inWidth=$("pDrwWidth");
    if(inWidth)inWidth.onchange=e=>{
      const v=+e.target.value.replace(",",".");
      if(Number.isFinite(v)&&v>=0.05&&v<=5){
        push();d.width=r4(v);touch();draw();
      }
    };
    const sRot=$("pDrwRot");
    if(sRot)sRot.onchange=e=>{
      push();d.rot=+e.target.value;touch();draw();
    };
    const inX=$("pDrwX");
    if(inX)inX.onchange=e=>{
      const v=numSaisi(e.target.value);
      if(Number.isFinite(v)){push();d.x1=r4(wxu(v));d.x2=d.x1;touch();buildProps();draw();}
    };
    const inY=$("pDrwY");
    if(inY)inY.onchange=e=>{
      const v=numSaisi(e.target.value);
      if(Number.isFinite(v)){push();d.y1=r4(wyu(v));d.y2=d.y1;touch();buildProps();draw();}
    };
    const bDel=$("pDrwDel");
    if(bDel)bDel.onclick=deleteSel;
    return;
  }
  const dx = Math.abs(d.x2 - d.x1), dy = Math.abs(d.y2 - d.y1);
  const len = Math.round(Math.hypot(d.x2 - d.x1, d.y2 - d.y1) * 1000) / 1000;
  box.innerHTML =
    '<div class="prop"><label>Forme</label>' +
    '<select id="pDrwShape">' +
    '<option value="line"' + (!isRect ? " selected" : "") + '>' + (drwArc(d) ? "Arc" : "Trait (segment)") + '</option>' +
    '<option value="rect"' + (isRect ? " selected" : "") + '>Rectangle (cadre)</option>' +
    '<option value="text">Texte libre</option>' +
    '</select></div>' +
    '<div class="prop"><label>Couche</label>' +
    '<select id="pDrwLayer">' +
    drwCouchesOptions(d.layer)+
    '</select></div>' +
    '<div class="prop"><label>Épaisseur de trait</label>' +
    '<select id="pDrwWidth">' +
    '<option value="0.1"' + (Math.abs(d.width - 0.1) < 1e-4 ? " selected" : "") + '>0,10 mm (Fine)</option>' +
    '<option value="0.15"' + (Math.abs(d.width - 0.15) < 1e-4 || !d.width ? " selected" : "") + '>0,15 mm (Standard KiCad)</option>' +
    '<option value="0.2"' + (Math.abs(d.width - 0.2) < 1e-4 ? " selected" : "") + '>0,20 mm</option>' +
    '<option value="0.25"' + (Math.abs(d.width - 0.25) < 1e-4 ? " selected" : "") + '>0,25 mm</option>' +
    '<option value="0.3"' + (Math.abs(d.width - 0.3) < 1e-4 ? " selected" : "") + '>0,30 mm (Épaisse)</option>' +
    '<option value="0.5"' + (Math.abs(d.width - 0.5) < 1e-4 ? " selected" : "") + '>0,50 mm</option>' +
    '</select></div>' +
    '<div class="prop two"><div><label>X1 (mm)</label><input id="pDrwX1" value="' + fmt(ux(d.x1), 3) + '"></div>' +
    '<div><label>Y1 (mm)</label><input id="pDrwY1" value="' + fmt(uy(d.y1), 3) + '"></div></div>' +
    '<div class="prop two"><div><label>X2 (mm)</label><input id="pDrwX2" value="' + fmt(ux(d.x2), 3) + '"></div>' +
    '<div><label>Y2 (mm)</label><input id="pDrwY2" value="' + fmt(uy(d.y2), 3) + '"></div></div>' +
    (isRect ? "" : '<div class="prop"><label>Angle de l\'arc (°, 0 = droit)</label><input id="pDrwCa" type="number" step="15" value="' +
      (drwArc(d) ? r1(-d.ca * 180 / Math.PI) : 0) + '" title="Positif : sens trigonométrique à l\'écran ; négatif : l\'autre sens"></div>') +
    '<div class="prop"><label>Dimensions</label><input value="' + (isRect ? ("L: " + fmt(dx, 3) + " mm · H: " + fmt(dy, 3) + " mm") : (fmt(len, 3) + " mm" + (drwArc(d) ? " de corde · rayon " + fmt(arcOf(d).r, 3) + " mm" : ""))) + '" disabled></div>' +
    '<div class="prop"><div class="row"><button class="tb" id="pDrwDel">Supprimer le ' + (isRect ? "rectangle" : "trait") + '</button></div></div>' +
    '<div class="pinnote">Tracé sur les couches de sérigraphie F.SilkS / B.SilkS. ' +
    'Exporté dans les fichiers Gerber .GTO et .GBO. Glissez les coins pour ajuster les cotes.</div>';

  const sShape = $("pDrwShape");
  if(sShape) sShape.onchange = e => { push(); d.shape = e.target.value; d.type = d.shape; touch(); buildProps(); draw(); };
  const sLayer = $("pDrwLayer");
  if(sLayer) sLayer.onchange = e => { push(); d.layer = e.target.value; S.show[d.layer] = true; buildLayers(); touch(); draw(); };
  const sWidth = $("pDrwWidth");
  if(sWidth) sWidth.onchange = e => { push(); d.width = +e.target.value; touch(); draw(); };
  const bindCoord = (id, key) => {
    const inp = $(id);
    if(inp) inp.onchange = e => {
      // vidé : rien (numSaisi rend NaN) ; saisi depuis l'origine, comme les empreintes
      const v = numSaisi(e.target.value);
      if(Number.isFinite(v)) { push(); d[key] = r3(key[0] === "x" ? wxu(v) : wyu(v)); touch(); buildProps(); draw(); }
    };
  };
  bindCoord("pDrwX1", "x1"); bindCoord("pDrwY1", "y1");
  bindCoord("pDrwX2", "x2"); bindCoord("pDrwY2", "y2");
  // l'arc : l'angle balayé, en degrés à l'écran (ca est compté dans l'autre sens, y vers le bas)
  const iCa = $("pDrwCa");
  if(iCa) iCa.onchange = e => {
    const v = parseFloat(String(e.target.value).replace(",", "."));
    if(!Number.isFinite(v)) return;
    push();
    const ca = clamp(-v * Math.PI / 180, -ARC_MAX, ARC_MAX);
    if(Math.abs(ca) > ARC_MIN) d.ca = r4(ca); else delete d.ca;
    touch(); buildProps(); draw();
  };
  const bDel = $("pDrwDel");
  if(bDel) bDel.onclick = deleteSel;
}
/* ---------- menu déroulant du bouton Sérigraphie ---------- */
function silkMenuBuild(){
  let m=$("silkMenu");
  if(!m){
    m=document.createElement("div");
    m.id="silkMenu";
    document.body.appendChild(m);
  }
  const isLine=!S.silkShape||S.silkShape==="line";
  const isRect=S.silkShape==="rect";
  const isText=S.silkShape==="text";
  const isAplat=S.silkShape==="aplat";
  m.innerHTML=
    '<div class="mtitle">Sérigraphie <kbd title="Entre en Sérigraphie, puis passe à la forme suivante : trait, rectangle, aplat, texte">Maj+S</kbd></div>'+
    '<div class="prop"><div class="row">'+
    '<button class="tb'+(isLine?' sel':'')+'" id="smLine">─ Trait (segment)</button>'+
    '</div><div class="row">'+
    '<button class="tb'+(isRect?' sel':'')+'" id="smRect">▢ Rectangle (cadre)</button>'+
    '</div><div class="row">'+
    '<button class="tb'+(isAplat?' sel':'')+'" id="smAplat" title="Polygone plein : un clic par sommet, ou deux coins puis Entrée">▰ Aplat plein (logo, bandeau)</button>'+
    '</div><div class="row">'+
    '<button class="tb'+(isText?' sel':'')+'" id="smText">T Texte libre</button>'+
    '</div></div>';
  const bLine=$("smLine");
  if(bLine)bLine.onclick=()=>{S.silkShape="line";setMode("silk");silkMenuClose();};
  const bRect=$("smRect");
  if(bRect)bRect.onclick=()=>{S.silkShape="rect";setMode("silk");silkMenuClose();};
  const bAplat=$("smAplat");
  if(bAplat)bAplat.onclick=()=>{S.silkShape="aplat";setMode("silk");silkMenuClose();};
  const bText=$("smText");
  if(bText)bText.onclick=()=>{S.silkShape="text";setMode("silk");silkMenuClose();};
  return m;
}
function silkMenuOpen(){
  const m=silkMenuBuild(), b=$("mSilk"), r=b&&b.getBoundingClientRect?b.getBoundingClientRect():null;
  m.classList.add("on");
  if(!r)return;
  const w=m.offsetWidth||240, hg=m.offsetHeight||120;
  m.style.left=Math.max(6,Math.min(innerWidth-w-6,r.left))+"px";
  m.style.top=Math.max(6,Math.min(innerHeight-hg-6,r.bottom+5))+"px";
}
function silkMenuClose(){
  const m=$("silkMenu");if(m)m.classList.remove("on");
}
function silkMenuToggle(){
  const m=$("silkMenu");
  if(m&&m.classList.contains("on"))silkMenuClose();else silkMenuOpen();
}

/* ---------- menu déroulant du bouton Serpentin ---------- */
function meanderMenuBuild(){
  let m=$("meanderMenu");
  if(!m){
    m=document.createElement("div");
    m.id="meanderMenu";
    document.body.appendChild(m);
  }
  const opts=S.meanderOpts=S.meanderOpts||{amplitude:1.5,pitch:1.2,side:0,targetDelta:0};
  m.innerHTML=
    '<div class="mtitle">Réglages du Serpentin</div>'+
    '<div class="prop">'+
      numProp("mmAmp","Amplitude max (mm)",opts.amplitude||1.5,0.1,0.5)+
      numProp("mmPitch","Pas / Pitch (mm)",opts.pitch||1.2,0.1,0.3)+
    '</div>'+
    '<div class="prop">'+
      numProp("mmDelta","Allongement forcé ΔL (mm)",opts.targetDelta||0,0.1,0)+
      '<div class="cihint" style="margin-top:4px;font-size:10px;color:var(--txt-dim)">0 = étirement libre à la souris</div>'+
    '</div>'+
    '<div class="prop"><div class="row">'+
      '<button class="tb" id="mmBusSkew">⚡ Simuler appariement de bus (Skew)…</button>'+
    '</div></div>';

  const inAmp=$("mmAmp"), inPitch=$("mmPitch"), inDelta=$("mmDelta");
  if(inAmp)inAmp.onchange=()=>{opts.amplitude=Math.max(0.5,parseFloat(inAmp.value)||1.5);};
  if(inPitch)inPitch.onchange=()=>{opts.pitch=Math.max(0.3,parseFloat(inPitch.value)||1.2);};
  if(inDelta)inDelta.onchange=()=>{opts.targetDelta=Math.max(0,parseFloat(inDelta.value)||0);};
  const bSim=$("mmBusSkew");
  if(bSim)bSim.onclick=()=>{meanderMenuClose();busSkewOpen();};
  return m;
}
function meanderMenuOpen(){
  const m=meanderMenuBuild(), b=$("mMeander"), r=b&&b.getBoundingClientRect?b.getBoundingClientRect():null;
  m.classList.add("on");
  if(!r)return;
  const w=m.offsetWidth||270, hg=m.offsetHeight||220;
  m.style.left=Math.max(6,Math.min(innerWidth-w-6,r.left))+"px";
  m.style.top=Math.max(6,Math.min(innerHeight-hg-6,r.bottom+5))+"px";
}
function meanderMenuClose(){
  const m=$("meanderMenu");if(m)m.classList.remove("on");
}
function meanderMenuToggle(){
  const m=$("meanderMenu");
  if(m&&m.classList.contains("on"))meanderMenuClose();else meanderMenuOpen();
}

/* ==========================================================================
   Modale d'analyse d'appariement de bus synchrone (Timing: Setup & Hold)
   ========================================================================== */
let _bsState={
  open:false,
  busNom:"Bus synchrone",
  presetId:"qspi100",
  spi:true,          // bus SPI/QSPI : une ligne MISO se calcule en aller-retour
  freqMhz:100,
  tsu:1.5,
  th:0.8,
  tcoMin:1.2,
  tcoMax:3.5,
  clkNet:null,
  selectedNets:[]
};

function busSkewBuild(){
  let d=$("busSkewModal");
  if(!d){
    d=document.createElement("div");
    d.id="busSkewModal";
    d.className="modal";
    d.hidden=true;
    document.body.appendChild(d);
  }
  return d;
}

function busSkewOpen(netsPreselected){
  const d=busSkewBuild();
  d.hidden=false;
  _bsState.open=true;

  let nets=[];
  if(netsPreselected&&netsPreselected.length){
    nets=[...new Set(netsPreselected)];
  } else if(S.sel&&S.sel.tracks&&S.sel.tracks.size){
    nets=[...new Set([...S.sel.tracks].map(t=>t.net).filter(Boolean))];
  }
  if(!nets.length){
    const all=netTable().map(x=>x.name).filter(n=>n&&n!=="GND"&&n!=="VCC"&&n!=="+3V3"&&n!=="+5V");
    nets=all.slice(0,8);
  }
  _bsState.selectedNets=nets;

  if(!_bsState.clkNet||!nets.includes(_bsState.clkNet)){
    const clkGuess=nets.find(n=>SIM_RE_HORLOGE.test(n))||nets[0]||"";
    _bsState.clkNet=clkGuess;
  }

  busSkewSync();
}

function busSkewClose(){
  const d=$("busSkewModal");
  if(d)d.hidden=true;
  _bsState.open=false;
}

function busSkewSync(){
  const d=$("busSkewModal");
  if(!d||!_bsState.open)return;

  const res=(typeof busSkewAnalyze==="function")
    ? busSkewAnalyze(_bsState.selectedNets, _bsState.clkNet, {
        freqMhz:_bsState.freqMhz,
        tsu:_bsState.tsu,
        th:_bsState.th,
        tcoMin:_bsState.tcoMin,
        tcoMax:_bsState.tcoMax,
        spi:_bsState.spi, ddr:_bsState.ddr
      })
    : {clk:{net:_bsState.clkNet,len:0,tflight:0},signals:[],summary:{pass:true,worstHoldSlack:0,worstSetupSlack:0,worstSkewPs:0}};

  const presets=(typeof BUS_PRESETS!=="undefined")?BUS_PRESETS:[];

  let h='<div class="box">'+
    '<div class="bs-head">'+
      '<h3>⚡ Analyse de Bus Synchrone (Timing Closure: Setup & Hold)</h3>'+
      '<button class="rpx" id="bsClose" title="Fermer">&#10005;</button>'+
    '</div>'+
    '<p>Vérifie les marges d\'établissement (Setup) et de maintien (Hold) relatives à l\'horloge. '+
    'Une violation de Hold (donnée trop rapide) exige un serpentin d\'allongement pour éviter d\'écraser la donnée précédente.</p>'+

    '<div class="prop four" style="display:flex;gap:8px;margin-bottom:8px;flex-wrap:wrap">'+
      '<div><label>Nom du bus</label><input type="text" id="bsNom" value="'+esc(_bsState.busNom||"Bus synchrone")+'" style="background:var(--panel2);border:1px solid var(--border);color:var(--txt);padding:3px 6px;border-radius:3px;font-size:11px;width:130px"></div>'+
      '<div><label>Protocole / Préréglage</label><select id="bsPresetSelect">'+
        presets.map(p=>'<option value="'+p.id+'"'+(p.id===_bsState.presetId?' selected':'')+'>'+esc(p.name)+'</option>').join('')+
      '</select></div>'+
      numProp("bsFreq","Fréquence (MHz)",_bsState.freqMhz,10,0.001)+
      numProp("bsTsu","Setup t_su (ns)",_bsState.tsu,0.1,0)+
      numProp("bsTh","Hold t_h (ns)",_bsState.th,0.1,0)+
      numProp("bsTcoMin","T_co min (ns)",_bsState.tcoMin,0.1,0)+
      numProp("bsTcoMax","T_co max (ns)",_bsState.tcoMax,0.1,0)+
    '</div>'+

    '<div style="margin:10px 0;max-height:360px;overflow-y:auto;border:1px solid var(--border);border-radius:6px">'+
      '<table class="bs-table">'+
        '<thead><tr>'+
          '<th>Rôle</th>'+
          '<th>Net</th>'+
          '<th style="text-align:right">Longueur</th>'+
          '<th style="text-align:right">Temps de vol</th>'+
          '<th style="text-align:right">Skew Δt</th>'+
          '<th style="text-align:right">Hold Slack</th>'+
          '<th style="text-align:right">Setup Slack</th>'+
          '<th style="text-align:center">Statut</th>'+
          '<th>Action</th>'+
        '</tr></thead><tbody>';

  // Ligne de l'horloge
  h+='<tr style="background:rgba(30,58,138,0.15)">'+
    '<td><span class="bs-badge clk">HORLOGE</span></td>'+
    '<td><b>'+esc(res.clk.net||"—")+'</b></td>'+
    '<td class="n">'+fmt(res.clk.len,2)+' mm</td>'+
    '<td class="n">'+fmt(res.clk.tflight,1)+' ps</td>'+
    '<td class="n" style="color:var(--txt-dim)">réf.</td>'+
    '<td class="n" style="color:var(--txt-dim)">—</td>'+
    '<td class="n" style="color:var(--txt-dim)">—</td>'+
    '<td style="text-align:center"><span class="bs-badge clk">RÉF CLK</span></td>'+
    '<td>—</td>'+
  '</tr>';

  // Lignes des signaux de données
  for(const sig of res.signals){
    let badgeHtml="";
    let actionHtml="—";
    if(sig.status==="hold_violation"){
      badgeHtml='<span class="bs-badge hold">VIOLATION HOLD (-'+fmt(Math.abs(sig.slackHPs),0)+' ps)</span>';
      actionHtml='<button class="bs-btn-meander" data-net="'+esc(sig.net)+'" data-add="'+sig.meanderOptMm+'" title="Armer l\'outil serpentin pour ce net">Régler serpentin (+'+fmt(sig.meanderOptMm,2)+' mm)</button>';
    } else if(sig.status==="setup_violation"){
      badgeHtml='<span class="bs-badge setup">VIOLATION SETUP (-'+fmt(Math.abs(sig.slackSuPs),0)+' ps)</span>';
      actionHtml='<span style="font-size:10px;color:var(--yellow)">Piste trop longue</span>';
    } else {
      badgeHtml='<span class="bs-badge ok">CONFORME (+'+fmt(sig.slackHPs,0)+' ps)</span>';
      if(sig.meanderOptMm>0.3){
        actionHtml='<button class="bs-btn-meander" style="background:var(--panel2);border:1px solid var(--border);color:var(--txt)" data-net="'+esc(sig.net)+'" data-add="'+sig.meanderOptMm+'" title="Centrer dans la fenêtre valide">Centrer (+'+fmt(sig.meanderOptMm,2)+' mm)</button>';
      }
    }

    h+='<tr>'+
      '<td><label style="cursor:pointer;font-size:10.5px"><input type="radio" name="bsClkPick" value="'+esc(sig.net)+'"'+(sig.net===_bsState.clkNet?' checked':'')+'> CLK</label></td>'+
      '<td>'+esc(sig.net)+(sig.isReturn?' <small title="Ligne de retour (esclave vers maître) : marges en aller-retour">↩ retour</small>':'')+'</td>'+
      '<td class="n">'+fmt(sig.len,2)+' mm</td>'+
      '<td class="n">'+fmt(sig.tflight,1)+' ps</td>'+
      '<td class="n" style="color:'+(sig.skewPs>=0?'var(--txt)':'var(--yellow)')+'">'+(sig.skewPs>0?'+':'')+fmt(sig.skewPs,1)+' ps</td>'+
      '<td class="n" style="color:'+(sig.slackHPs>=0?'#6ee7b7':'#fca5a5')+'">'+(sig.slackHPs>0?'+':'')+fmt(sig.slackHPs,0)+' ps</td>'+
      '<td class="n" style="color:'+(sig.slackSuPs>=0?'#6ee7b7':'#fde68a')+'">'+(sig.slackSuPs>0?'+':'')+fmt(sig.slackSuPs,0)+' ps</td>'+
      '<td style="text-align:center">'+badgeHtml+'</td>'+
      '<td>'+actionHtml+'</td>'+
    '</tr>';
  }

  h+='</tbody></table></div>';

  let summaryClass=res.summary.pass?"ok":"hold";
  let summaryText=res.summary.pass
    ? "✔ Toutes les contraintes de Setup et Hold sont respectées (Worst Hold : +"+fmt(res.summary.worstHoldSlack,0)+" ps, Worst Setup : +"+fmt(res.summary.worstSetupSlack,0)+" ps)."
    : "⚠ Violation de maintien (Hold) détectée : les données arrivent trop tôt. Cliquez sur « Régler serpentin » pour retarder le signal en lui ajoutant un méandre.";

  h+='<div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px">'+
    '<div class="bs-badge '+summaryClass+'" style="font-size:11px;padding:5px 10px">'+summaryText+'</div>'+
    '<div><button class="tb" id="bsBtnOuvrirSim" style="margin-right:6px">Ouvrir dans Simulation EM ↗</button>'+
    '<button class="tb" id="bsBtnFermer">Fermer</button></div>'+
  '</div></div>';

  d.innerHTML=h;

  const bClose=$("bsClose"), bFermer=$("bsBtnFermer"), bOuvrirSim=$("bsBtnOuvrirSim");
  if(bClose)bClose.onclick=busSkewClose;
  if(bFermer)bFermer.onclick=busSkewClose;
  if(bOuvrirSim)bOuvrirSim.onclick=()=>{
    busSkewClose();
    if(typeof simOuvrir==="function")simOuvrir();
    if(typeof simAllerAnalyse==="function")simAllerAnalyse("bus");
  };

  const inNom=$("bsNom");
  if(inNom)inNom.oninput=()=>{_bsState.busNom=inNom.value;};

  const selPreset=$("bsPresetSelect");
  if(selPreset)selPreset.onchange=()=>{
    const p=presets.find(x=>x.id===selPreset.value);
    if(p){
      _bsState.presetId=p.id;
      _bsState.spi=/spi/.test(p.id); _bsState.ddr=/rgmii|ddr/.test(p.id);
      _bsState.freqMhz=p.freq;
      _bsState.tsu=p.tsu;
      _bsState.th=p.th;
      _bsState.tcoMin=p.tcoMin;
      _bsState.tcoMax=p.tcoMax;
      busSkewSync();
    }
  };

  const inFreq=$("bsFreq"), inTsu=$("bsTsu"), inTh=$("bsTh"), inTcoMin=$("bsTcoMin"), inTcoMax=$("bsTcoMax");
  /* 0 ns est une valeur courante (t_h d'un SPI) : seule une saisie illisible garde la
     valeur en place, et la fréquence doit être positive */
  const bsLire=(el,k,pos)=>{
    const v=parseFloat(el.value), essai=Object.assign({},_bsState,{[k]:v});
    // T_co min au-delà de T_co max rendait les deux marges optimistes : refusé
    if(Number.isFinite(v)&&(!pos||v>0)&&!(essai.tcoMin>essai.tcoMax)){_bsState[k]=v;_bsState.presetId="custom";}else el.value=_bsState[k];
    busSkewSync();
  };
  if(inFreq)inFreq.onchange=()=>bsLire(inFreq,"freqMhz",true);
  if(inTsu)inTsu.onchange=()=>bsLire(inTsu,"tsu");
  if(inTh)inTh.onchange=()=>bsLire(inTh,"th");
  if(inTcoMin)inTcoMin.onchange=()=>bsLire(inTcoMin,"tcoMin");
  if(inTcoMax)inTcoMax.onchange=()=>bsLire(inTcoMax,"tcoMax");

  d.querySelectorAll('input[name="bsClkPick"]').forEach(r=>{
    r.onchange=()=>{
      _bsState.clkNet=r.value;
      busSkewSync();
    };
  });

  d.querySelectorAll('.bs-btn-meander').forEach(btn=>{
    btn.onclick=()=>{
      const net=btn.dataset.net;
      const addMm=parseFloat(btn.dataset.add)||0;
      busSkewArmMeander(net, addMm);
    };
  });
}

function busSkewArmMeander(netName, addMm){
  busSkewClose();
  if(!netName)return;
  if(!S.meanderOpts)S.meanderOpts={};
  S.meanderOpts.targetDelta=r2(addMm);
  if(typeof selectNetRouting==="function")selectNetRouting(netName);
  if(typeof setMode==="function")setMode("meander");
  if(typeof hint==="function"){
    hint("Serpentin armé (+"+fmt(addMm,2)+" mm) pour le net "+netName+" · Cliquez sur une portion droite pour poser l'accordéon.");
  }
}
/* Ce que le nom du boîtier a décidé — ou pourquoi il n'a rien décidé. Le
   schématique laisse saisir n'importe quel nom : autant dire lequel est
   compris, et laisser reposer l'empreinte d'un clic quand les cotes ont été
   retouchées puis regrettées. */
function pkgNote(fp){
  /* Empreinte dessinée à la main : les cotes ne commandent plus, et le nom du
     boîtier n'est plus qu'une étiquette de nomenclature. Le dire ici évite de
     chercher pourquoi « pas 1,27 » ne déplace rien. */
  if(fpFree(fp)){
    const g=fp.pkg?pkgGeom(fp.pkg,fpWiredPins(fp)):null;
    if(g&&g.pads){
      return '<div class="empty" style="padding:4px 12px 8px">'+esc(fp.pkg)+' : '+
        'empreinte de la bibliothèque ('+padsOf(fp).length+' pastille).</div>';
    }
    return '<div class="empty" style="padding:4px 12px 8px">Empreinte dessinée '+
      'à la main : '+padsOf(fp).length+' pastille(s) placées une à une. '+
      (fp.pkg?esc(fp.pkg)+' ne sert plus qu&rsquo;à la nomenclature. ':"")+
      'Les cotes ci-dessous ne commandent plus rien.'+
      (fp.lib?"":'<div class="row"><button class="tb" id="pFpGeneric" title="Le dessin fait à la main est '+
        'perdu (Ctrl+Z le rattrape) : le boîtier, ou les cotes en place, redessinent les pastilles">'+
        'Revenir à l&rsquo;empreinte calculée</button></div>')+'</div>';
  }
  if(!fp.pkg)
    return '<div class="empty" style="padding:4px 12px 8px">Sans boîtier, '+
      'l&rsquo;empreinte se déduit du nombre de broches.</div>';
  const g=pkgGeom(fp.pkg,fpWiredPins(fp));
  if(!g)
    return '<div class="empty" style="padding:4px 12px 8px">Boîtier hors table : '+
      'l&rsquo;empreinte reste celle réglée ici.</div>';
  /* Un boîtier à pastilles données (SOT-23-5…) n'est jamais « le même » qu'une
     empreinte encore calculée : c'est le cas d'une carte dessinée avant que
     ses pastilles ne soient corrigées, et le bouton les remet en place. */
  const same=!g.pads&&fp.style===g.style&&fp.pins===g.pins&&
             Math.abs(fp.pitch-g.pitch)<1e-6&&Math.abs(fp.span-g.span)<1e-6;
  /* Le bouton ne paraît que si les cotes en place ne sont plus celles du
     boîtier : il n'y a rien à reposer autrement. Un bouton, et non un lien —
     le bleu du navigateur ne se lisait pas sur ce fond, et cliquer là fait
     bien quelque chose à la carte. */
  return '<div class="empty" style="padding:4px 12px 8px">'+esc(fp.pkg)+' : '+
    esc(STYLES[g.style].n)+', '+g.pins+' broches, pas '+fmt(g.pitch,2)+' mm'+
    (g.style==="bga"?"":", écartement "+fmt(g.span,2)+" mm")+'.'+
    (same?"":'<br>Les cotes en place ne sont plus celles-là.'+
      '<div class="row"><button class="tb" id="pPkgApply">'+
      'Reposer l&rsquo;empreinte sur le boîtier</button></div>')+
    '</div>';
}
function propsFp(box,fp){
  const ps=padsOf(fp);
  const free=!!fpFree(fp), dis=free?" disabled":"";
  const mk=fpMark(fp), bd=bodyOf(fp);

  let schComp = null;
  if (typeof pcbComposantsSchema === "function") {
    const schMap = pcbComposantsSchema();
    schComp = schMap.get(fp.ref) || null;
  }
  let diag = null;
  if (typeof pcbVerifierPinoutComposant === "function") {
    diag = pcbVerifierPinoutComposant(schComp || { ref: fp.ref, value: fp.value, pkg: fp.pkg }, fp);
  }

  const hasDs = !!(schComp && (schComp.datasheet_local || schComp.datasheet_url));

  let h='<div class="prop"><label>Repère</label><input id="pRef" value="'+esc(fp.ref)+'"></div>'+
    '<div class="prop two"><div><label>Valeur</label><input id="pVal" value="'+esc(fp.value||"")+'"></div>'+
    '<div><label>Boîtier</label><input id="pPkg" value="'+esc(fp.pkg||"")+'"></div></div>'+
    pkgNote(fp)+
    (diag ? (
      '<div class="pcb-fp-pinout-box ' + (diag.conforme ? 'ok' : 'warn') + '">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">' +
          '<b style="color:' + (diag.conforme ? '#4ade80' : '#fbbf24') + ';font-size:11px">' +
            (diag.conforme ? '✓ Pinout & Boîtier conformes' : '⚠️ Anomalie Pinout / Géométrie') +
          '</b>' +
          '<button class="tb" id="pFpInspectPinout" style="padding:1px 6px;font-size:10px">Inspecter…</button>' +
        '</div>' +
        '<div style="font-size:10.5px;line-height:1.4;color:var(--txt-dim)">' +
          '<div>• <b>Pas (pitch) :</b> ' + (diag.pitchCheck ? esc(diag.pitchCheck.msg) : "—") + '</div>' +
          '<div>• <b>Taille boîtier :</b> ' + (diag.spanCheck ? esc(diag.spanCheck.msg) : "—") + '</div>' +
          '<div>• <b>Pastilles :</b> ' + (diag.pinCountCheck ? esc(diag.pinCountCheck.msg) : "—") + '</div>' +
        '</div>' +
      '</div>'
    ) : '') +
    (hasDs ? (
      '<div style="margin:4px 0 6px 0">' +
        '<button class="tb mini" id="pFpOpenDs" style="width:100%;border-color:var(--blue);color:var(--blue);font-size:11px;padding:3px 6px;text-align:center">' +
          '📄 Ouvrir la Datasheet' + (schComp.datasheet_local ? ' (locale)' : ' ↗') +
        '</button>' +
      '</div>'
    ) : '') +
    '<div class="prop"><label>Empreinte générique</label><select id="pStyle"'+dis+'>'+
    Object.keys(STYLES).map(k=>'<option value="'+esc(k)+'"'+(fp.style===k?" selected":"")+'>'+
      esc(STYLES[k].n)+'</option>').join("")+'</select></div>'+
    '<div class="prop"><label>Empreinte Catalogue LIB</label>' +
    '<div style="display:flex;gap:4px;align-items:center;">' +
      '<select id="pFpLibSel" style="flex:1;font-size:11px;">' +
        (typeof PCB_LIB_LIST !== "undefined" ? PCB_LIB_LIST.map(n =>
          '<option value="' + esc(n) + '"' + ((fp.pkg && pkgKey(fp.pkg) === pkgKey(n)) ? " selected" : "") + '>' + esc(n) + '</option>'
        ).join("") : "") +
      '</select>' +
      '<button class="tb" id="pFpApplyLib" style="padding:3px 8px;font-size:11px;" title="Appliquer cette empreinte de la bibliothèque">Appliquer</button>' +
      '<button class="tb" id="pFpBrowseLib" style="padding:3px 8px;font-size:11px;" title="Parcourir visuellement la bibliothèque d\'empreintes…">🔍</button>' +
    '</div>' +
    ((typeof pcbEmpreinteAlerteLib === "function" && pcbEmpreinteAlerteLib(fp)) ?
      ('<div style="background:rgba(245,158,11,0.15);border:1px solid #f59e0b;border-radius:4px;padding:6px 8px;margin-top:6px;font-size:11px;">' +
        '<div style="color:#f59e0b;font-weight:bold;margin-bottom:2px;">⚠️ Version LIB plus récente</div>' +
        '<div style="color:var(--txt-dim);margin-bottom:6px;">La géométrie de cette empreinte a été mise à jour dans Gestion LIB.</div>' +
        '<button class="tb mini on" id="pFpUpdateFromLib" style="width:100%;border-color:#f59e0b;color:#f59e0b;font-weight:600;">🔄 Recharger depuis la LIB</button>' +
      '</div>') : '') +
    '<button class="tb" id="pFpOpenLib" style="width:100%;margin-top:6px;border-color:var(--yellow);color:var(--yellow);font-weight:600;" title="Ouvrir cette empreinte dans Gestion LIB">📐 Ouvrir dans Gestion LIB ↗</button>' +
    '</div>'+
    '<div class="prop two">'+numProp("pPins","Broches",fp.pins,1,1)+
      numProp("pPitch","Pas (mm)",fp.pitch,0.01,0.2,free)+'</div>'+
    '<div class="prop two">'+numProp("pSpan","Écartement",fp.span,0.01,0.2,free)+
      '<div><label>Face</label><select id="pSide">'+
      '<option value="0"'+(fp.side?"":" selected")+'>Dessus</option>'+
      '<option value="1"'+(fp.side?" selected":"")+'>Dessous</option></select></div></div>'+
    '<div class="prop two">'+numProp("pX","X (mm)",ux(fp.x),0.1,-1e4)+
      numProp("pY","Y (mm)",uy(fp.y),0.1,-1e4)+'</div>'+
    '<div class="prop"><label>Rotation</label><div style="display:flex;align-items:center;gap:4px;"><select id="pRot" style="flex:1;">'+
      rotChoix([fp.rot||0]).map(a=>'<option value="'+a+'"'+
        ((fp.rot||0)===a?" selected":"")+'>'+a+'°</option>').join("")+'</select>'+
      '<button id="bOptRot" class="tb" style="padding:2px 6px;font-size:11px;" title="Trouver et appliquer l\'orientation optimale pour minimiser les croisements de chevelu">✨ Auto</button></div></div>'+
    '<div class="prop"><label>Rotation du repère (sérigraphie)</label><select id="pRefRot">'+
      rotChoix([fp.refRot||0]).map(a=>'<option value="'+a+'"'+
        ((fp.refRot||0)===a?" selected":"")+'>'+a+'°</option>').join("")+'</select></div>'+
    '<div class="prop"><label>Hauteur du repère (mm) — vide = automatique</label>'+
      '<input id="pRefSize" type="number" step="0.1" min="0.5" max="25" placeholder="auto" value="'+(fp.refSize>0?fmt(fp.refSize,2):"")+'"></div>'+
    '<div class="prop"><label style="display:flex;align-items:center;gap:6px;cursor:pointer" '+
      'title="Contour du boîtier, point de broche 1 et repère imprimés d\'office. Coupée quand '+
      'la sérigraphie de l\'empreinte est dessinée à part, dans les dessins.">'+
      '<input type="checkbox" id="pSilk"'+(fp.silk===false?"":" checked")+'> Sérigraphie automatique</label></div>'+
    '<div class="prop"><label style="display:flex;align-items:center;gap:6px;cursor:pointer" '+
      'title="Pont de nets (net-tie) : l\'empreinte réunit volontairement les nets de ses pastilles (shunt Kelvin, liaison AGND/DGND). '+
      'Le DRC accepte que ses pastilles se touchent ; repris de et vers KiCad.">'+
      '<input type="checkbox" id="pNetTie"'+(fp.netTie?" checked":"")+'> Pont de nets (net-tie)</label>'+
      (fp.netTie?'<input id="pNetTieG" placeholder="toutes les pastilles ; ou 1,2 ; 3,4" title="Groupes de pastilles réunies, séparés par « ; » : seules les pastilles d\'un même groupe peuvent se toucher. Vide : toute l\'empreinte." value="'+esc(netTieTexte(fp.netTie))+'">':"")+'</div>'+
    /* point de broche 1 et contour imprimé, en repère local (fpSetMark, fpSetBody) */
    '<div class="prop"><label style="display:flex;align-items:center;gap:6px;cursor:pointer" '+
      'title="Point de sérigraphie qui dit dans quel sens poser la pièce. Coché ou décoché à la main, '+
      'la règle automatique (rien sur une résistance) ne décide plus.">'+
      '<input type="checkbox" id="pMark"'+(mk?" checked":"")+'> Point de broche 1</label></div>'+
    (mk?'<div class="prop two">'+numProp("pMarkX","Point X (mm)",fmt(mk.x,3),0.05,-1e4)+
      numProp("pMarkY","Point Y (mm)",fmt(mk.y,3),0.05,-1e4)+'</div>'+
      '<div class="prop two">'+numProp("pMarkD","Diamètre du point (mm)",fmt(mk.d,2),0.05,0.1)+'<div></div></div>':"")+
    '<div class="prop two" title="Rectangle de sérigraphie, en coordonnées de l\'empreinte (origine au point d\'accrochage)">'+
      numProp("pBx1","Contour X1 (mm)",fmt(bd.x1,3),0.05,-1e4)+numProp("pBy1","Contour Y1 (mm)",fmt(bd.y1,3),0.05,-1e4)+'</div>'+
    '<div class="prop two">'+numProp("pBx2","Contour X2 (mm)",fmt(bd.x2,3),0.05,-1e4)+numProp("pBy2","Contour Y2 (mm)",fmt(bd.y2,3),0.05,-1e4)+'</div>'+
    (fp.body?'<div class="prop"><div class="row"><button class="tb" id="pBodyAuto" title="Le contour reprend la taille calculée d\'après les pastilles">Contour automatique</button></div></div>':"")+
    '<div class="prop"><label style="display:flex;align-items:center;gap:6px;cursor:pointer" title="Le nom seul : décoché, il n\'est plus imprimé, le contour et la broche 1 restent. Les plans d\'assemblage PDF le gardent.">'+
      '<input type="checkbox" id="pRefShow"'+(fp.refHide||fp.silk===false?"":" checked")+(fp.silk===false?" disabled":"")+'> Nom imprimé ('+esc(fp.ref)+')</label></div>'+
    '<div class="prop"><label style="display:flex;align-items:center;gap:6px;cursor:pointer" '+
      'title="La pièce est absente de la carte : toutes les simulations l\'ignorent. Ses pastilles '+
      'restent, c\'est du cuivre. Ne change ni bom.csv ni positions.csv : pour la fabrication, ce sont les variantes.">'+
      '<input type="checkbox" id="pSimNM"'+(fp.simNonMonte?" checked":"")+'> Non monté (ignoré par les simulations)</label></div>'+
    (typeof thermiquePropsHtml==="function"?thermiquePropsHtml(fp):"")+
    '<div class="cat">Broches et nets</div><table class="bom"><tbody>';
  for(const [k,q] of ps.entries()){
    let pinSchName = "";
    if (schComp && q.nom !== "") {      // sans numéro : la broche de personne
      const pinObj = Array.isArray(schComp.pinout) ? schComp.pinout.find(x => String(x.number) === String(q.n)) : null;
      pinSchName = (pinObj && pinObj.name) || (Array.isArray(schComp.pinNames) && schComp.pinNames[q.n - 1]) || "";
    }
    h+='<tr data-net="'+esc(q.net||"")+'"'+(q.net&&S.hlNet===q.net?' class="on"':"")+
       '><td class="r" style="width:28px"'+(q.nom?' title="Broche « '+esc(q.nom)+' » à l\'origine"':"")+
       '>'+(q.nom===""?'':'#'+esc(q.n))+(q.nom?'<br><span style="color:var(--txt-dim);font-size:10px">'+esc(q.nom)+'</span>':"")+'</td>'+
       (pinSchName ? '<td style="font-family:var(--mono);font-size:11px;color:#f0abfc;font-weight:600;width:75px;overflow:hidden;text-overflow:ellipsis" title="Broche schéma : '+esc(pinSchName)+'">'+esc(pinSchName)+'</td>' : '<td style="width:30px;color:var(--txt-dim);font-size:10px">—</td>')+
       '<td class="net">'+(q.net?'<span class="dot" style="background:'+netColor(q.net)+
       '"></span>'+esc(q.net):'<span style="color:var(--txt-dim)">non connectée</span>')+'</td>'+
       '<td style="width:74px">'+(q.net?'<select class="pLiaison" data-k="'+k+'" style="width:100%;font-size:10px" '+
         'title="Liaison à la zone de son net : celle de la zone, ou imposée">'+
         [["","zone"],["thermique","bras"],["directe","directe"],["aucune","aucune"]].map(([v,t])=>'<option value="'+v+'"'+((q.connexion||"")===v?" selected":"")+'>'+t+'</option>').join("")+
         '</select>':"")+'</td></tr>';
  }
  h+='</tbody></table>';
  /* les bras thermiques des pastilles de ce composant (la règle de la carte sinon) */
  const bras=ps.find(q=>q.thermalWidth>0||q.thermalSpokes>0)||{};
  h+='<div class="prop two" title="Vide : la règle de la carte (Règles de tracé), quatre bras">'+
     numProp("pThW","Bras thermiques (mm)",bras.thermalWidth>0?bras.thermalWidth:"",0.05,0.05)+
     numProp("pThN","Nombre de bras",bras.thermalSpokes>0?bras.thermalSpokes:"",1,1)+'</div>';
  if(typeof groupesPropsHtml==="function")h+=groupesPropsHtml(fp);   // son groupe (27-groupes.js)
  box.innerHTML=h;
  if(typeof groupesPropsBind==="function")groupesPropsBind(fp);
  if(typeof thermiquePropsBind==="function")thermiquePropsBind(fp);
  const upd=(id,fn,num)=>{
    const el=$(id);
    if(!el)return;
    el.onchange=()=>{
      // nombre vidé ou illisible : rien ne change (0 envoyait le bord du corps à l'origine), sauf « vide = auto »
      const v=num?numSaisi(el.value):el.value;
      if(num&&!Number.isFinite(v)&&num!=="vide"){refreshPanels();return;}
      push();fn(v);touch();refreshPanels();draw();
    };
  };
  // un repère déjà porté par un autre composant est refusé : la réimportation de la netlist les confondrait
  const refLibre=v=>!S.fps.some(o=>o!==fp&&o.ref===v);
  upd("pRef",v=>{v=v.trim();if(!v)return;if(refLibre(v))fp.ref=v;else hint("Repère « "+v+" » déjà porté par un autre composant : refusé.");});
  upd("pVal",v=>fp.value=v);
  /* le boîtier nommé commande l'empreinte, ici comme à l'import de la netlist :
     saisir « SOIC-8 » repose les pastilles, un nom hors table ne touche à rien */
  upd("pPkg",v=>{fp.pkg=v.trim();applyPkgGeom(fp);});
  // les pastilles refaites : les pistes suivent leur numéro (`fpReshape`)
  const fpForme=fn=>v=>fpReshape(fp,()=>fn(v));
  upd("pStyle",fpForme(v=>{fp.style=v;const g=defaultGeom(v);fp.pitch=g.pitch;fp.span=g.span;}));
  upd("pPins",fpForme(v=>fpSetPins(fp,v)),true);
  upd("pPitch",fpForme(v=>fp.pitch=clamp(v,0.2,200)),true);
  upd("pSpan",fpForme(v=>fp.span=clamp(v,0.2,200)),true);
  // position, face, rotation : le cuivre accroché suit (`transformFps`)
  // refusé : ni étape Ctrl+Z, et le panneau reprend la valeur en vigueur
  const updPose=(id,fn)=>{
    const el=$(id);
    if(!el)return;
    const enVigueur=el.value;
    el.onchange=()=>{
      const v=numSaisi(el.value);
      if(!Number.isFinite(v)||Math.abs(v)>COORD){el.value=enVigueur;return;}   // vidé ou démesuré : l'objet ne saute pas
      if(fp.locked){el.value=enVigueur;hint(fp.ref+" est verrouillé : déverrouillez-le pour le déplacer ou le tourner.");return;}
      const gene=fpEssai(()=>fn(v));
      if(gene){el.value=enVigueur;fpRefus(gene);return;}
      push();transformFps([fp.id],()=>fn(v));touch();refreshPanels();draw();
    };
  };
  updPose("pSide",v=>fp.side=+v);
  updPose("pX",v=>fp.x=wxu(v));
  updPose("pY",v=>fp.y=wyu(v));
  updPose("pRot",v=>fp.rot=+v);
  upd("pRefSize",v=>{if(v>=0.5&&v<=25)fp.refSize=r4(v);else delete fp.refSize;},"vide");
  upd("pRefRot",v=>{if(+v)fp.refRot=+v;else delete fp.refRot;},true);
  if($("pRefShow"))$("pRefShow").onchange=e=>{push();if(e.target.checked)delete fp.refHide;else fp.refHide=true;
    touch();refreshPanels();draw();};
  if($("pSilk"))$("pSilk").onchange=e=>{push();if(e.target.checked)delete fp.silk;else fp.silk=false;
    touch();refreshPanels();draw();};
  if($("pNetTie"))$("pNetTie").onchange=e=>{push();if(e.target.checked)fp.netTie=true;else delete fp.netTie;
    touch();refreshPanels();draw();};
  if($("pNetTieG"))$("pNetTieG").onchange=e=>{push();fp.netTie=netTieLire(e.target.value);touch();refreshPanels();draw();};
  if($("pMark"))$("pMark").onchange=e=>{push();fpSetMark(fp,e.target.checked);touch();refreshPanels();draw();};
  upd("pMarkX",v=>fpMoveMark(fp,v,fpMark(fp).y),true);
  upd("pMarkY",v=>fpMoveMark(fp,fpMark(fp).x,v),true);
  upd("pMarkD",v=>fpSetMarkD(fp,v),true);
  for(const k of ["x1","y1","x2","y2"])upd("pB"+k,v=>{const b=bodyOf(fp);b[k]=v;fpSetBody(fp,b);},true);
  if($("pBodyAuto"))$("pBodyAuto").onclick=()=>{push();fpSetBody(fp,null);touch();refreshPanels();draw();};
  if($("pFpGeneric"))$("pFpGeneric").onclick=e=>{
    e.preventDefault();
    push();fpGeneric(fp);touch();refreshPanels();draw();
    hint("Empreinte "+fp.ref+" rendue au calcul"+(fp.pkg?" du boîtier "+fp.pkg:"")+".");
  };
  if($("pSimNM"))$("pSimNM").onchange=e=>{push();if(e.target.checked)fp.simNonMonte=true;else delete fp.simNonMonte;
    touch();refreshPanels();draw();};
  const ap=$("pPkgApply");
  if(ap)ap.onclick=e=>{
    e.preventDefault();
    push();applyPkgGeom(fp);touch();refreshPanels();draw();
    hint("Empreinte reposée sur le boîtier "+fp.pkg+".");
  };
  const bOpt=$("bOptRot");
  if(bOpt){
    bOpt.onclick=e=>{
      e.preventDefault();
      if(typeof PLACEMENT_SCORE!=="undefined"&&PLACEMENT_SCORE.optimiserEtAppliquerRotation){
        PLACEMENT_SCORE.optimiserEtAppliquerRotation(fp.ref);
      }
    };
  }
  const bPinout=$("pFpInspectPinout");
  if(bPinout&&typeof pcbOuvrirDialoguePinout==="function"){
    bPinout.onclick=()=>pcbOuvrirDialoguePinout();
  }
  const bOpenDs=$("pFpOpenDs");
  if(bOpenDs&&schComp){
    bOpenDs.onclick=()=>{
      if(schComp.datasheet_url&&(schComp.datasheet_url.startsWith("/api/datasheet/ouvrir")||schComp.datasheet_url.startsWith("http://")||schComp.datasheet_url.startsWith("https://"))){
        window.open(schComp.datasheet_url,"_blank");
      }else if(schComp.datasheet_local){
        /* le chemin du dossier d'abord : un projet rangé en sous-dossier ou
           sous une autre racine n'est pas retrouvé par son seul nom */
        const nomP=(typeof projdChemin==="function"?projdChemin():"")||(typeof projNom==="function"?projNom():"")||(typeof pcbProjNom==="function"?pcbProjNom():"")||"";
        window.open(RACINE_OUTIL+"/api/datasheet/ouvrir?projet="+encodeURIComponent(nomP)+"&fichier="+encodeURIComponent(schComp.datasheet_local),"_blank");
      }else if(schComp.datasheet_web&&(schComp.datasheet_web.startsWith("http://")||schComp.datasheet_web.startsWith("https://"))){
        window.open(schComp.datasheet_web,"_blank");
      }
    };
  }
  const bFpApplyLib=$("pFpApplyLib");
  if(bFpApplyLib){
    bFpApplyLib.onclick=async (e)=>{
      e.preventDefault();
      const selVal=$("pFpLibSel")?$("pFpLibSel").value:"";
      if(!selVal)return;
      const retablir=S.redo.slice();    // push vide « rétablir » : un Appliquer raté le rend
      push();
      const pkgAvant=fp.pkg;
      fp.pkg=selVal;
      const inpPkg=$("pPkg");
      if(inpPkg)inpPkg.value=selVal;
      let ok=true;
      if(typeof pcbAppliquerEmpreinteLib==="function"){
        ok=await pcbAppliquerEmpreinteLib(fp,selVal);
      }else{
        applyPkgGeom(fp);
      }
      // définition introuvable : le boîtier ne change pas de nom sans ses pastilles
      if(ok===false){fp.pkg=pkgAvant;S.undo.pop();S.redo.push(...retablir);refreshPanels();hint("Empreinte « "+selVal+" » introuvable dans la bibliothèque : "+fp.ref+" garde la sienne.");return;}
      touch();refreshPanels();draw();
      hint("Empreinte "+fp.ref+" mise à jour sur "+selVal+".");
    };
  }
  const bFpBrowseLib=$("pFpBrowseLib");
  if(bFpBrowseLib){
    bFpBrowseLib.onclick=(e)=>{
      e.preventDefault();
      if(typeof pcbChangerEmpreinteSelectionnee==="function"){
        pcbChangerEmpreinteSelectionnee(fp);
      }
    };
  }
  const bFpOpenLib=$("pFpOpenLib");
  if(bFpOpenLib){
    bFpOpenLib.onclick=(e)=>{
      e.preventDefault();
      const nom=fp.pkg?(fp.pkg.endsWith(".json")?fp.pkg:(fp.pkg+".json")):"";
      window.open("../gestion-lib/gestion-lib.html?tab=pcb&nom="+encodeURIComponent(nom),"_blank");
    };
  }
  const bFpUpLib=$("pFpUpdateFromLib");
  if(bFpUpLib){
    bFpUpLib.onclick=async (e)=>{
      e.preventDefault();
      if(typeof pcbAppliquerMajLib==="function"){
        await pcbAppliquerMajLib(fp.lib||fp.pkg);   // le fichier LIB d'où viennent les pastilles
      }
    };
  }
  box.querySelectorAll("tr[data-net]").forEach(tr=>{
    tr.onclick=()=>{
      const n=tr.dataset.net;
      S.hlNet=(n&&S.hlNet!==n)?n:null;
      buildProps();buildList();revealNet(S.hlNet);draw();
    };
  });
  // fpSetPad fige une empreinte calculée en pastilles explicites : l'ordre de padsOf est gardé
  box.querySelectorAll("select.pLiaison").forEach(s=>{
    s.onclick=e=>e.stopPropagation();
    s.onchange=()=>{push();fpSetPad(fp,+s.dataset.k,"connexion",s.value);touch();refreshPanels();draw();};
  });
  for(const [id,k] of [["pThW","thermalWidth"],["pThN","thermalSpokes"]]){
    const el=$(id);
    if(el)el.onchange=()=>{
      push();fpFreeze(fp);
      const v=parseFloat(el.value);
      for(const q of fp.pads){if(v>0)fpSetPad(fp,fp.pads.indexOf(q),k,v);else delete q[k];}
      touch();refreshPanels();draw();
    };
  }
}
/* Une découpe de carte : sa taille, ses sommets, et les gestes qui la
   modifient. */
function propsDecoupe(box,D){
  const b=polyBBox(D);
  box.innerHTML=
    '<div class="cat">Découpe de carte</div>'+
    '<div class="prop two"><div><label>Largeur (mm)</label><input value="'+fmt(b.x2-b.x1,2)+'" disabled></div>'+
      '<div><label>Hauteur (mm)</label><input value="'+fmt(b.y2-b.y1,2)+'" disabled></div></div>'+
    '<div class="prop two"><div><label>Sommets</label><input value="'+D.length+'" disabled></div>'+
      '<div><label>Coin (X ; Y)</label><input value="'+fmt(ux(b.x1),2)+' ; '+fmt(uy(b.y1),2)+'" disabled></div></div>'+
    '<div class="empty" style="padding:6px 12px">Glissez un sommet pour le déplacer · Alt+clic sur une arête '+
      'ajoute un sommet · Suppr retire la découpe. Fraisée avec le contour ; le cuivre s\'en tient à '+
      'la marge de bord.</div>'+
    '<div class="prop"><div class="row"><button class="tb" id="bdDel">Supprimer la découpe</button></div></div>';
  $("bdDel").onclick=()=>{deleteSel();};
}
/* Le repère d'un composant cliqué seul : son texte et sa place sur la sérigraphie. */
/* Tailles prêtes du repère : jamais sous le minimum du fabricant actif ; le
   trait suit la hauteur (1/6, l'usage en sérigraphie), lui aussi borné. */
function refTaillesPretes(){
  const sk=(typeof pcbGetMfgProfile==="function"&&pcbGetMfgProfile().silkscreen)||{};
  const hMin=sk.minTextHeight||1.0, wMin=sk.minLineWidth||0.15;
  const hs=[...new Set([hMin,1.0,1.2,1.5,2.0,2.5].filter(h=>h>=hMin))].sort((a,b)=>a-b);
  return {hMin,wMin,liste:hs.map(h=>({h,w:Math.max(wMin,Math.round(h/6*100)/100)}))};
}
function propsRefText(box,fp){
  const tr=fpTextPos(fp).ref, P=refTaillesPretes();
  box.innerHTML=
    '<div class="cat">Repère sérigraphie — '+esc(fp.ref)+'</div>'+
    '<div class="prop"><label>Texte (repère du composant)</label><input id="rtRef" type="text" value="'+esc(fp.ref)+'"></div>'+
    '<div class="prop two"><div><label>Couche</label><input value="'+(fp.side?"B.SilkS (dessous)":"F.SilkS (dessus)")+'" disabled></div>'+
      '<div><label>Hauteur (mm)</label><input id="rtSize" type="number" step="0.1" min="0.5" max="25" placeholder="auto '+fmt(tr.size,2)+'" value="'+(fp.refSize>0?fmt(fp.refSize,2):"")+'"></div></div>'+
    '<div class="prop"><label>Taille prête (fabricant : ≥ '+fmt(P.hMin,2)+' mm, trait ≥ '+fmt(P.wMin,2)+' mm)</label><select id="rtPreset">'+
      '<option value="">— choisir —</option>'+
      P.liste.map((o,i)=>'<option value="'+i+'"'+(fp.refSize===o.h&&fp.refWidth===o.w?" selected":"")+'>'+
        fmt(o.h,1)+' mm · trait '+fmt(o.w,2)+' mm</option>').join("")+'</select></div>'+
    '<div class="prop two"><div><label>Rotation</label><select id="rtRot">'+
      rotChoix([fp.refRot||0]).map(a=>'<option value="'+a+'"'+((fp.refRot||0)===a?" selected":"")+'>'+a+'°</option>').join("")+'</select></div>'+
      '<div><label>Trait (mm)</label><input id="rtW" type="number" step="0.01" min="0.05" max="5" placeholder="0.15" value="'+(fp.refWidth>0?fmt(fp.refWidth,3):"")+'"></div></div>'+
    '<div class="prop two">'+numProp("rtDx","Décalage X (mm)",fmt(fp.refOffX||0,3),0.1,-1e4)+
      numProp("rtDy","Décalage Y (mm)",fmt(fp.refOffY||0,3),0.1,-1e4)+'</div>'+
    '<div class="prop"><label style="display:flex;align-items:center;gap:6px;cursor:pointer">'+
      '<input type="checkbox" id="rtShow"'+(tr.imprime?" checked":"")+(fp.silk===false?" disabled":"")+'> Nom imprimé</label></div>'+
    '<div class="prop"><div class="row"><button class="tb" id="rtAll">Cette taille à tous les repères ('+S.fps.length+')</button></div>'+
      '<div class="row"><button class="tb" id="rtHome">Remettre en place</button>'+
      '<button class="tb" id="rtFp">Composant '+esc(fp.ref)+' →</button></div></div>'+
    '<div class="pinnote">Une seule fonte de traits : celle des Gerber .GTO/.GBO. Hauteur vide = taille automatique, d\'après le boîtier ; trait vide = 0,15 mm.'+
      (tr.size<P.hMin-1e-6||tr.w<P.wMin-1e-6?' <span class="warn">Sous le minimum du fabricant : choisissez une taille prête.</span>':'')+
      (fp.silk===false?' <b>Sérigraphie automatique coupée sur ce composant : le repère n\'est pas imprimé.</b>':'')+'</div>';
  const set=(id,fn)=>{$(id).onchange=e=>{push();fn(e.target.value);touch();refreshPanels();draw();};};
  set("rtRef",v=>{v=v.trim();if(!v)return;if(!S.fps.some(o=>o!==fp&&o.ref===v))fp.ref=v;else hint("Repère « "+v+" » déjà porté par un autre composant : refusé.");});
  set("rtSize",v=>{v=parseFloat(v);if(v>=0.5&&v<=25)fp.refSize=r4(v);else delete fp.refSize;});
  set("rtPreset",v=>{const o=P.liste[+v];if(v!==""&&o){fp.refSize=o.h;fp.refWidth=o.w;}});
  $("rtAll").onclick=()=>{push();
    for(const f of S.fps){for(const k of ["refSize","refWidth"])if(fp[k]>0)f[k]=fp[k];else delete f[k];}
    touch();refreshPanels();draw();};
  $("rtShow").onchange=e=>{push();if(e.target.checked)delete fp.refHide;else fp.refHide=true;touch();refreshPanels();draw();};
  set("rtW",v=>{v=parseFloat(v);if(v>=0.05&&v<=5)fp.refWidth=r4(v);else delete fp.refWidth;});
  set("rtRot",v=>{if(+v)fp.refRot=+v;else delete fp.refRot;});
  for(const [id,k] of [["rtDx","refOffX"],["rtDy","refOffY"]])
    set(id,v=>{v=parseFloat(v);if(Number.isFinite(v)&&v)fp[k]=r3(v);else delete fp[k];});
  $("rtHome").onclick=()=>{push();delete fp.refOffX;delete fp.refOffY;delete fp.refRot;delete fp.refSize;delete fp.refWidth;touch();refreshPanels();draw();};
  $("rtFp").onclick=()=>{clearSel();S.sel.fps.add(fp.id);refreshPanels();draw();};
}
/* Une pastille cliquée : ses cotes, son perçage, sa liaison, son masque. fpSetPad
   fige l'empreinte en pastilles explicites, comme le fait déjà la liaison du panneau. */
function propsPad(box,fp,k){
  const q=padsOf(fp)[k], w=padsWorld(fp)[k]||q;
  const shapes=Object.keys(PAD_SHAPES).filter(s=>s!=="poly"||q.shape==="poly");
  box.innerHTML=
    // sans numéro (nom vide, KiCad) : le numéro s'affiche vide ; en saisir un la numérote
    '<div class="cat">Pastille '+esc(fp.ref)+(q.nom===""?'':'.'+esc(q.n)+(q.nom?' — '+esc(q.nom):''))+'</div>'+
    '<div class="prop two">'+numProp("ppN","Numéro de broche",q.nom===""?"":q.n,1,1)+
      '<div><label>Net</label><input value="'+esc(q.net||"non connectée")+'" disabled></div></div>'+
    '<div class="prop"><label>Forme</label><select id="ppShape">'+
      shapes.map(s=>'<option value="'+s+'"'+(padShape(q.shape)===s?" selected":"")+'>'+esc(PAD_SHAPES[s])+'</option>').join("")+'</select></div>'+
    '<div class="prop two">'+numProp("ppW","Largeur (mm)",fmt(q.w,3),0.05,0.05)+numProp("ppH","Hauteur (mm)",fmt(q.h,3),0.05,0.05)+'</div>'+
    '<div class="prop two">'+numProp("ppDrill","Perçage (mm), 0 = CMS",fmt(q.drill||0,3),0.05,0)+
      '<div><label>Rotation</label><select id="ppRot">'+
      rotChoix([q.rot||0]).map(a=>'<option value="'+a+'"'+((q.rot||0)===a?" selected":"")+'>'+a+'°</option>').join("")+'</select></div></div>'+
    '<div class="prop two">'+numProp("ppX","X dans l\'empreinte",fmt(q.x,3),0.05,-1e4)+numProp("ppY","Y dans l\'empreinte",fmt(q.y,3),0.05,-1e4)+'</div>'+
    '<div class="prop"><label>Position sur la carte (X ; Y)</label><input value="'+fmt(ux(w.x),3)+' ; '+fmt(uy(w.y),3)+'" disabled></div>'+
    '<div class="prop"><label>Liaison à la zone</label><select id="ppConn">'+
      [["","celle de la zone"],["thermique","bras thermiques"],["directe","directe"],["aucune","aucune"]].map(([v,t])=>'<option value="'+v+'"'+((q.connexion||"")===v?" selected":"")+'>'+t+'</option>').join("")+'</select></div>'+
    '<div class="prop two"><div><label>Masque (mm)</label><input id="ppMask" type="number" step="0.01" min="-5" max="5" placeholder="règle" value="'+(q.mask!=null?q.mask:"")+'"></div>'+
      '<div><label>Pâte (mm)</label><input id="ppPaste" type="number" step="0.01" min="-5" max="5" placeholder="règle" value="'+(q.paste!=null?q.paste:"")+'"></div></div>'+
    '<div class="prop" title="Isolement propre à la pastille ; le plus grand des deux, le sien ou celui de la classe, s\'applique (contrôle, routeur, zones)">'+
      '<label>Isolement propre (mm)</label><input id="ppClr" type="number" step="0.01" min="0" max="50" placeholder="celui de la classe ('+fmt(classOf(q.net).clr,2)+')" value="'+(q.clr>0?q.clr:"")+'"></div>'+
    '<div class="prop"><div class="row"><button class="tb" id="ppFp">Composant '+esc(fp.ref)+' →</button></div></div>'+
    '<div class="pinnote">Modifier une pastille fige l\'empreinte : ses cotes génériques (pas, écartement) ne la commandent plus. Ctrl+Z annule. Masque et pâte vides = règle de la carte ; isolement vide = règle de la classe.</div>';
  for(const [id,key] of [["ppN","n"],["ppShape","shape"],["ppW","w"],["ppH","h"],["ppDrill","drill"],["ppRot","rot"],
                         ["ppX","x"],["ppY","y"],["ppConn","connexion"],["ppMask","mask"],["ppPaste","paste"],["ppClr","clr"]])
    $(id).onchange=e=>{
      let v=e.target.value;
      if(key!=="shape"&&key!=="connexion"&&!(v===""&&(key==="mask"||key==="paste"||key==="clr"))){v=parseFloat(v);if(!Number.isFinite(v))return refreshPanels();}
      push();fpSetPad(fp,k,key,v);touch();refreshPanels();draw();
    };
  $("ppFp").onclick=()=>{S.selPad=null;refreshPanels();draw();};
}
function propsBoard(box){
  const P=boardPoly(), out=S.fps.filter(f=>!inBoard(f.x,f.y,0));
  box.innerHTML=
    '<div class="prop two">'+numProp("bpW","Largeur (mm)",fmt(S.board.w,2),0.5,5)+
      numProp("bpH","Hauteur (mm)",fmt(S.board.h,2),0.5,5)+'</div>'+
    '<div class="prop two" title="Hauteur des composants (dossier mécanique ou LIB) au-delà de laquelle le DRC le signale ; vide : pas de limite">'+
      numProp("bpHD","Hauteur max dessus (mm)",S.rule.hDessus||"",0.5,0)+
      numProp("bpHB","Hauteur max dessous (mm)",S.rule.hDessous||"",0.5,0)+'</div>'+
    '<div class="prop two" title="Au-delà, le DRC signale l\'échauffement estimé d\'un composant (propriétés du composant : puissance dissipée)">'+
      numProp("bpDT","Échauffement max (K)",S.rule.dTMax||40,1,1)+'<div></div></div>'+
    '<div class="prop two">'+
      '<div><label>Contour</label><input value="'+(S.board.pts?"libre":"rectangle")+
      '" disabled></div>'+
      '<div><label>Sommets</label><input value="'+P.length+'" disabled></div></div>'+
    '<div class="empty" style="padding:6px 12px">'+
      (S.board.pts
        ? "Glissez les poignées pour déformer · Ctrl+clic sur une arête ajoute un sommet · redimensionner met le contour à l\'échelle."
        : "Contour rectangulaire. Le mode Contour (E) permet d\'en dessiner un librement.")+
      (out.length?'<br><span class="warn">'+out.length+' empreinte(s) hors du contour.</span>':"")+
      (boardCutouts().length?'<br>'+boardCutouts().length+' découpe(s) intérieure(s) : '+
        'fraisées avec le contour, le cuivre s\'en tient à la marge de bord.':"")+
      '</div>'+
    '<div class="prop"><div class="row">'+
      '<button class="tb" id="bpDraw">Redessiner <kbd>E</kbd></button>'+
      (S.board.pts?'<button class="tb" id="bpRect">Revenir au rectangle</button>':"")+
      '<button class="tb" id="bpDisque" title="Disque inscrit dans la largeur et la hauteur actuelles, '+
        'écrit en arcs dans le Gerber, le STEP et l\'IPC-2581">Disque</button>'+
      (boardCutouts().length?'<button class="tb" id="bpCutOff">Retirer les découpes</button>':"")+
      '</div></div>';
  if($("bpCutOff"))$("bpCutOff").onclick=()=>{push();delete S.board.cutouts;boardChanged();
    reSync();refreshPanels();draw();hint("Découpes intérieures retirées.");};
  $("bpW").onchange=()=>{push();contourChanger(()=>setBoardSize(parseFloat($("bpW").value)||S.board.w,S.board.h));
    reSync();refreshPanels();draw();};
  $("bpH").onchange=()=>{push();contourChanger(()=>setBoardSize(S.board.w,parseFloat($("bpH").value)||S.board.h));
    reSync();refreshPanels();draw();};
  $("bpDraw").onclick=()=>setMode("edge");
  $("bpDT").onchange=()=>{push();const v=parseFloat($("bpDT").value);S.rule.dTMax=v>=1?Math.min(v,500):40;touch();refreshPanels();};
  for(const [id,k] of [["bpHD","hDessus"],["bpHB","hDessous"]])
    $(id).onchange=()=>{push();const v=parseFloat($(id).value);S.rule[k]=v>0?r3(Math.min(v,100)):null;touch();refreshPanels();draw();};
  $("bpDisque").onclick=()=>{const b=S.board;push();
    contourChanger(()=>setBoardDisque(b.x+b.w/2,b.y+b.h/2,Math.min(b.w,b.h)/2));reSync();refreshPanels();draw();
    hint("Contour en disque de "+fmt(Math.min(b.w,b.h),2)+" mm de diamètre.");};
  const r=$("bpRect");
  if(r)r.onclick=()=>{push();contourChanger(setBoardRect);reSync();refreshPanels();draw();
    hint("Contour ramené au rectangle englobant.");};
}
function propsZone(box,z){
  const b=polyBBox(z.pts);
  const info=conn().nets.get(z.net);
  box.innerHTML=
    '<div class="prop"><label>Couche</label><select id="zL">'+
      S.cuL.map((L,i)=>'<option value="'+i+'"'+(z.l===i?" selected":"")+'>'+
        esc(L.name)+' — '+cuId(i,S.cu)+'</option>').join("")+'</select></div>'+
    '<div class="prop"><label>Net rattaché</label><select id="zN">'+
      '<option value="">— aucun (cuivre isolé) —</option>'+
      netTable().map(n=>'<option'+(n.name===z.net?" selected":"")+'>'+esc(n.name)+'</option>').join("")+
      '</select></div>'+
    '<div class="prop"><label>Liaison des pastilles du net</label><select id="zC" '+
      'title="Une pastille peut imposer la sienne (propriétés du composant)">'+
      [["thermique","Bras thermiques"],["cms-directe","Directe pour les CMS, bras pour les traversantes"],
       ["directe","Directe pour toutes"],["aucune","Aucune (pastilles dégagées, non reliées)"]].map(([v,t])=>'<option value="'+v+'"'+((z.connexion||"thermique")===v?" selected":"")+'>'+t+'</option>').join("")+
      '</select></div>'+
    '<div class="prop"><label>Priorité</label><input id="zP" type="number" min="0" max="2147483647" step="1" value="'+zonePrio(z)+'" '+
      'title="Sur la couche, une zone d\'un autre net plus prioritaire est retirée de celle-ci, isolement compris"></div>'+
    '<div class="prop two">'+
      '<div><label>Sommets</label><input value="'+z.pts.length+'" disabled></div>'+
      '<div><label>Emprise</label><input value="'+fmt(b.x2-b.x1,1)+" × "+fmt(b.y2-b.y1,1)+
      ' mm" disabled></div></div>'+
    '<div class="empty" style="padding:6px 12px">'+
      (z.net?"Les pastilles "+esc(z.net)+" de cette couche prises dans le contour sont reliées "+
        ({directe:"directement, sans bras",["cms-directe"]:"directement pour les CMS, par des bras pour les traversantes",
          aucune:"— non : dégagées comme un autre net"}[z.connexion]||"par des bras thermiques")+
        (info?" ("+info.pads.length+" pastille(s) sur ce net)":"")+"."
           :"Sans net, la zone est du cuivre isolé : elle dégage tout ce qu'elle rencontre.")+
      '<br>Glissez les poignées pour déformer · Ctrl+clic sur une arête ajoute un sommet.'+
      '<br>Se reprend par un clic dans son cuivre, au lasso, ou par le pastillon de la couche.'+
      (z.auto?'<br><span style="color:var(--yellow)">Plan de couche : il suit le contour de la carte tant qu\'on ne le déforme pas.</span>':"")+'</div>'+
    '<div class="prop"><div class="row">'+
      '<button class="tb" id="zFull">Étendre à la carte</button>'+
      '<button class="tb" id="zDel">Supprimer</button></div></div>';
  $("zL").onchange=()=>{push();detachAuto(z);z.l=+$("zL").value;touch();
    buildLayers();buildTabs();refreshPanels();draw();};
  $("zN").onchange=()=>{
    push();z.net=$("zN").value;
    if(z.auto&&S.cuL[z.l])S.cuL[z.l].net=z.net;
    touch();buildLayers();buildTabs();refreshPanels();draw();
  };
  $("zC").onchange=()=>{push();const v=$("zC").value;if(v==="thermique")delete z.connexion;else z.connexion=v;
    touch();refreshPanels();draw();};
  $("zP").onchange=()=>{push();const v=Math.min(2147483647,Math.max(0,Math.round(+$("zP").value)||0));
    if(v)z.priorite=v;else delete z.priorite;
    touch();refreshPanels();draw();};
  $("zFull").onclick=()=>{push();z.pts=boardZonePts();touch();refreshPanels();draw();};
  zoneReglagesProps(box,z);       // isolement, bras, hachures, région pleine, îlots (47-zones.js)
  $("zDel").onclick=()=>{push();detachAuto(z);S.zones=S.zones.filter(o=>o!==z);clearSel();
    touch();buildLayers();buildTabs();refreshPanels();draw();};
}
/* ==========================================================================
   Ligne de transmission : ce que la sélection vaut électriquement
   --------------------------------------------------------------------------
   Le même bloc sert au segment seul et à la piste entière — un segment n'est
   qu'une ligne à un tronçon. Il paraît dès qu'il y a du cuivre sélectionné :
   les cotes de l'empilage physique sont toujours renseignées, il n'y a jamais
   rien à demander avant d'afficher un chiffre.
   ========================================================================== */
const LT_KIND={micro:"Microruban",strip:"Triplaque"};
/* Secondes, farads, henrys → l'unité dans laquelle on en parle. Une piste de
   carte se compte en picosecondes et en picofarads ; les valeurs mille fois
   plus grandes existent quand même, sur une longue liaison ou un plan entier. */
function ltT(t){
  const ps=t*1e12;
  return ps>=1000?fmt(ps/1000,3)+" ns":fmt(ps,1)+" ps";
}
function ltC(c){
  const p=c*1e12;
  return p>=1000?fmt(p/1000,3)+" nF":fmt(p,3)+" pF";
}
function ltL(l){
  const n=l*1e9;
  return n>=1000?fmt(n/1000,3)+" µH":fmt(n,3)+" nH";
}
/* « 4,30 » si tous les tronçons s'accordent, « 4,30 … 4,50 » sinon : une
   sélection qui change de couche n'a pas une valeur unique à montrer. */
function ltRange(gs,pick,dec,unit){
  let lo=null,hi=null;
  for(const g of gs){
    const v=pick(g);
    if(v==null||!isFinite(v))continue;
    lo=lo==null?v:Math.min(lo,v);hi=hi==null?v:Math.max(hi,v);
  }
  if(lo==null)return "—";
  const s=(hi-lo)<Math.pow(10,-dec)?fmt(lo,dec):fmt(lo,dec)+" … "+fmt(hi,dec);
  return unit?s+" "+unit:s;
}
function ltRO(label,val,tip){
  return '<div><label>'+esc(label)+'</label><input value="'+esc(val)+'" disabled'+
    (tip?' title="'+esc(tip)+'"':"")+'></div>';
}
/* Le détail par tronçon, dès que l'impédance n'est plus uniforme : c'est à
   chacune de ces frontières qu'une part du front repart en arrière. */
function ltTable(e){
  let h='<table class="bom"><thead><tr><th>Tronçon</th><th>Largeur</th>'+
        '<th>Longueur</th><th>Z₀</th><th>Retard</th></tr></thead><tbody>';
  for(const g of e.groups)
    h+='<tr><td class="net">'+esc(cuId(g.l,S.cu))+'<span class="pkgcell">'+
       esc(LT_KIND[g.kind]||g.kind)+
       (g.kind==="strip"?' · b '+fmt(g.b,3):' · h '+fmt(g.h,3))+' mm</span></td>'+
       '<td class="n">'+fmt(g.w,3)+'</td>'+
       '<td class="n">'+fmt(g.len,2)+'</td>'+
       '<td class="n">'+(g.z0>0?fmt(g.z0,1):"—")+'</td>'+
       '<td class="n">'+fmt(g.tpd*1e12,1)+'</td></tr>';
  return h+'</tbody></table>';
}
function ltSection(tracks,vias){
  const e=ltLine(tracks,vias);
  if(!e.n)return "";
  const vi=e.vias.n>0;
  const topo=e.kinds.length>1
    ? "Mixte — "+e.kinds.map(k=>(LT_KIND[k]||k).toLowerCase()).join(" et ")
    : (LT_KIND[e.kinds[0]]||"—");
  let h='<div class="cat">Ligne de transmission</div>'+
    '<div class="prop two">'+
      ltRO("Topologie",topo,
           "Microruban : un seul plan de référence, la piste voit l'air de l'autre "+
           "côté. Triplaque : un plan de part et d'autre.")+
      ltRO("Hauteur au plan",e.noRef&&e.groups.every(g=>!g.ref)
             ?"— aucun plan —":ltRange(e.groups,g=>g.h,3,"mm"),
           "Distance au plan de référence le plus proche. En triplaque, c'est "+
           "l'écart entre les deux plans qui commande l'impédance : le tableau "+
           "des tronçons le donne.")+
    '</div>'+
    '<div class="prop two">'+
      ltRO("εr stratifié",ltRange(e.groups,g=>g.er,2))+
      ltRO("εr effective",ltRange(e.groups,g=>g.eeff,2),
           "Ce que la ligne voit vraiment : le stratifié, et l'air pour un microruban.")+
    '</div>'+
    '<div class="prop two">'+
      ltRO("Impédance Z₀",ltRange(e.groups,g=>g.z0>0?g.z0:null,1,"Ω"))+
      ltRO("Longueur cuivre",fmt(e.len,2)+" mm")+
    '</div>'+
    '<div class="prop two">'+
      ltRO(vi?"Retard total":"Retard t_pd",ltT(e.tpdAll),
           vi?"Traversée des vias comprise.":"")+
      ltRO("Retard par mm",e.psmm?fmt(e.psmm,3)+" ps/mm":"—")+
    '</div>'+
    '<div class="prop two">'+
      ltRO("Capacité totale",ltC(e.cAll))+
      ltRO("Inductance totale",ltL(e.indAll))+
    '</div>';
  if(vi)
    h+='<div class="prop two">'+
        ltRO("Vias franchis",e.vias.n+" · "+fmt(e.vias.h,3)+" mm percés")+
        ltRO("Retard des vias",ltT(e.vias.tpd))+
      '</div>'+
      '<div class="prop two">'+
        ltRO("Self des vias",ltL(e.vias.ind),
             "Formule de Johnson sur la longueur percée et le diamètre de perçage.")+
        ltRO("Capacité des vias",ltC(e.vias.cap),
             "Pastille contre le dégagement du plan, déduit de l'isolation de classe.")+
      '</div>';
  if(!e.uniform)
    h+='<div class="prop two">'+
        ltRO("Z₀ équivalente",e.z0eq?fmt(e.z0eq,1)+" Ω":"—",
             "√(L/C) sur la ligne entière : ce que voit un front qui la parcourt.")+
        ltRO("Tronçons",e.groups.length+" · "+e.n+" segment"+(e.n>1?"s":""))+
      '</div>'+ltTable(e);
  h+='<div class="empty" style="padding:6px 12px">'+
    (e.noRef?'<span class="warn">Aucun plan de référence dans l\'empilage sous '+
      'cette couche : les cotes sont prises sur le diélectrique voisin, '+
      'l\'impédance n\'a pas de sens tant qu\'un plan ne lui répond pas.</span><br>':"")+
    (e.uniform?"":'Z₀ n\'est pas uniforme : chaque changement de largeur ou de '+
      'couche renvoie une part du front en arrière.<br>')+
    'Hammerstad pour εr effective, Wheeler pour le microruban, IPC-2141A pour '+
    'la triplaque : ±5 % au mieux, l\'épaisseur du cuivre non comptée. De quoi '+
    'dégrossir un tracé, pas de quoi signer une commande — le fabricant, lui, '+
    'tranchera au calcul de champ.</div>';
  return h;
}
function propsTrack(box,t){
  const len=trkLen(t), cl=classOf(t.net);
  const g=netTracks(t.net);
  box.innerHTML=
    '<div class="prop"><label>Couche</label><select id="tL">'+
      S.cuL.map((L,i)=>'<option value="'+i+'"'+(t.l===i?" selected":"")+'>'+
        esc(L.name)+' — '+cuId(i,S.cu)+'</option>').join("")+'</select></div>'+
    '<div class="prop two">'+numProp("tW","Largeur (mm)",t.w,0.05,0.05)+
      '<div><label>Longueur</label><input value="'+fmt(len,2)+' mm" disabled></div></div>'+
    /* Une piste circulaire le dit : sans cela, la longueur affichée — celle de
       l'arc — n'aurait aucun rapport visible avec les deux bouts, et l'on
       aurait cru à une erreur. Le rayon vient avec, c'est la cote qu'on
       vérifie sur une antenne. */
    (arcOf(t)
      ? '<div class="prop two"><div><label>Arc</label><input value="'+
          fmt(Math.abs(t.ca)*180/Math.PI,1)+'°" disabled></div>'+
        '<div><label>Rayon</label><input value="'+fmt(arcOf(t).r,3)+
          ' mm" disabled></div></div>'
      : '')+
    '<div class="prop two">'+numProp("tX1","X1 (mm)",ux(t.x1),0.1,-1e4)+numProp("tY1","Y1 (mm)",uy(t.y1),0.1,-1e4)+'</div>'+
    '<div class="prop two">'+numProp("tX2","X2 (mm)",ux(t.x2),0.1,-1e4)+numProp("tY2","Y2 (mm)",uy(t.y2),0.1,-1e4)+'</div>'+
    '<div class="prop"><label>Net</label><select id="tN"><option value="">— libre —</option>'+
      netTable().map(n=>'<option'+(n.name===t.net?" selected":"")+'>'+esc(n.name)+'</option>').join("")+
      '</select></div>'+
    '<div class="prop"><label>Classe du net</label><select id="tC">'+
      classOptionsHtml(cl.name)+'</select></div>'+
    '<div class="empty" style="padding:6px 12px">Classe '+esc(cl.name)+' : '+fmt(classWidth(t.net,t.l),2)+
      ' mm'+(cl.wL&&cl.wL[t.l]>0?' sur '+esc(cuId(t.l,S.cu)):'')+', isolation '+fmt(cl.clr,2)+' mm.<br>'+
      'Tirez une extrémité pour la déplacer · Alt+glisser la détache du coude · '+
      'Alt+clic sur le segment y insère un point.</div>'+
    '<div class="prop"><div class="row">'+
      '<button class="tb" id="tMit">Angle droit → 45° (D)</button></div>'+
      '<div class="row">'+
      '<button class="tb" id="tAll">Largeur au net</button>'+
      '<button class="tb" id="tCls">Largeur de classe</button></div>'+
      '<div class="row"><button class="tb" id="tSel">Sélectionner le net ('+g.tracks.length+')</button>'+
      '<button class="tb" id="tDel">Dérouter le net</button></div></div>'+
    ltSection([t],[]);
  $("tMit").onclick=mitreSel;
  $("tL").onchange=()=>{push();t.l=+$("tL").value;touch();refreshPanels();draw();};
  $("tW").onchange=()=>{push();t.w=clamp(parseFloat($("tW").value)||cl.w,0.05,20);   // 50000 saisi par mégarde gelait l'onglet
    touch();refreshPanels();draw();};
  $("tN").onchange=()=>{push();t.net=$("tN").value;touch();refreshPanels();draw();};
  // un bout déplacé emmène les segments et vias qui s'y rejoignent
  for(const e of [1,2])for(const ax of ["X","Y"])$("t"+ax+e).onchange=ev=>{
    const v=parseFloat(ev.target.value), x=t["x"+e], y=t["y"+e];
    if(!Number.isFinite(v)||Math.abs(v)>COORD)return refreshPanels();
    push();pointDeplacer(x,y,t.l,t.l,ax==="X"?wxu(v):x,ax==="Y"?wyu(v):y);touch();refreshPanels();draw();
  };
  $("tC").onchange=()=>{
    if(!t.net){alert("Cette piste n'est rattachée à aucun net : la classe ne s'applique pas.");
      buildProps();return;}
    push();poserClasseNet(t.net,$("tC").value);touch();zoneCache.clear();
    reSync();refreshPanels();draw();
  };
  $("tAll").onclick=()=>{
    if(!t.net)return;
    push();
    for(const o of S.tracks)if(o.net===t.net)o.w=t.w;
    touch();refreshPanels();draw();
  };
  $("tCls").onclick=()=>{
    if(!t.net)return;                 // sans net, « tout le cuivre sans net » y passait
    push();
    for(const o of S.tracks)if(o.net===t.net)o.w=classWidth(t.net,o.l);
    touch();refreshPanels();draw();
  };
  $("tSel").onclick=()=>selectNetRouting(t.net);
  $("tDel").onclick=()=>{
    if(!t.net)return;
    if(confirm("Supprimer tout le routage du net "+t.net+" ?"))deleteNetRouting(t.net);
  };
}
function propsTracks(box,list,vias){
  const nets=[...new Set(list.map(t=>t.net||"—"))].filter(n=>n&&n!=="—");
  const vi=vias||[];
  mpNeuf();
  box.innerHTML=
    '<div class="empty">'+list.length+' segment'+(list.length>1?"s":"")+
      (vi.length?' et '+vi.length+' via'+(vi.length>1?'s':""):"")+
      ' sélectionné'+(list.length+vi.length>1?"s":"")+' · net'+(nets.length>1?"s":"")+
      ' '+esc(nets.join(", "))+'</div>'+
    (nets.length>=2
      ? '<div class="prop"><div class="row">'+
          '<button class="tb" id="msBusSkew" style="width:100%;color:var(--yellow);font-weight:600">⚡ Simuler l\'appariement du bus ('+nets.length+' nets)…</button></div></div>'
      : '')+
    '<div class="prop"><label>Couche</label><select id="msL">'+
      '<option value="">— inchangée —</option>'+
      S.cuL.map((L,i)=>'<option value="'+i+'">'+esc(L.name)+' — '+cuId(i,S.cu)+'</option>').join("")+
      '</select></div>'+
    /* Une piste qui change de largeur en route ne montre pas celle du premier
       tronçon : le champ dit « mixte », et le renseigner les aligne tous. */
    '<div class="prop two">'+mpNum("msW","Largeur (mm)",list,t=>t.w,2,0.05,0.05)+
      '<div><label>Longueur totale</label><input value="'+
      fmt(list.reduce((a,t)=>a+trkLen(t),0),1)+' mm" disabled></div></div>'+
    '<div class="prop"><div class="row">'+
      '<button class="tb" id="msMit">Angle droit → 45° (D)</button></div>'+
      '<div class="row">'+
      '<button class="tb" id="msCls">Largeur de classe</button>'+
      '<button class="tb" id="msDel">Supprimer</button></div></div>'+
    /* Les vias de passage sont de la sélection : autant pouvoir en changer le
       diamètre ici, groupés par cotes, plutôt qu'un par un au clic. */
    mpSection("vias",vi)+
    ltSection(list,vi);
  $("msMit").onclick=mitreSel;
  if($("msBusSkew")) $("msBusSkew").onclick=()=>busSkewOpen(nets);
  $("msL").onchange=()=>{
    const v=$("msL").value;
    if(v==="")return;
    push();list.forEach(t=>t.l=+v);touch();refreshPanels();draw();
  };
  mpBranche("msW",list,(t,v)=>{t.w=clamp(v,0.05,20);},1);
  $("msCls").onclick=()=>{
    push();list.forEach(t=>t.w=classWidth(t.net,t.l));touch();refreshPanels();draw();
  };
  $("msDel").onclick=deleteSel;
  mpBrancher(box);
}
function propsVia(box,v){
  const lt=ltVia(v), bd=viaBuild(v.a,v.b);
  box.innerHTML=
    '<div class="prop two">'+numProp("vX","X (mm)",ux(v.x),0.1,-1e4)+numProp("vY","Y (mm)",uy(v.y),0.1,-1e4)+'</div>'+
    '<div class="prop two">'+numProp("vD","Diamètre",v.d,0.05,0.2)+
      numProp("vDr","Perçage",v.drill,0.05,0.1)+'</div>'+
    /* La nature d'abord, les couches ensuite : on veut « borgne dessus » plus
       souvent qu'on ne veut « de L1 à L2 », et l'un pose l'autre. */
    '<div class="prop"><label>Type de via</label><select id="vK">'+
      viaKindsAvail().map(([k,t])=>'<option value="'+k+'"'+
        (viaKindOf(v)===k?" selected":"")+'>'+esc(t)+'</option>').join("")+
      '</select></div>'+
    '<div class="prop two"><div><label>De la couche</label><select id="vA">'+
      S.cuL.map((L,i)=>'<option value="'+i+'"'+(v.a===i?" selected":"")+'>'+cuId(i,S.cu)+'</option>').join("")+
      '</select></div><div><label>À la couche</label><select id="vB">'+
      S.cuL.map((L,i)=>'<option value="'+i+'"'+(v.b===i?" selected":"")+'>'+cuId(i,S.cu)+'</option>').join("")+
      '</select></div></div>'+
    '<div class="prop"><label>Net</label><select id="vN"><option value="">— libre —</option>'+
      netTable().map(n=>'<option'+(n.name===v.net?" selected":"")+'>'+esc(n.name)+'</option>').join("")+
      '</select></div>'+
    /* via de sortie : suit-il un boîtier qu'on déplace ? (`25-liens.js`) */
    (()=>{
      const auto=viaLieAuto(v), rel=viaBoitiersRelies(v);
      const cur=v.lie==null?"auto":String(v.lie);
      const opt=(val,txt)=>'<option value="'+val+'"'+(cur===val?" selected":"")+'>'+esc(txt)+'</option>';
      return '<div class="prop"><label>Suit un boîtier déplacé</label><select id="vLie">'+
        opt("auto","automatique — "+(auto?auto.ref:"aucun")+" (piste ≤ "+FANOUT_MAX+" mm)")+
        rel.map(f=>opt(String(f.id),"toujours "+f.ref)).join("")+
        opt("0","jamais (via libre)")+'</select></div>';
    })()+
    cpHtmlVia(v)+
    /* l'empilage physique donne la longueur réellement percée : un via borgne
       s'arrête en route, et c'est elle qui décide du rapport d'aspect */
    '<div class="empty" style="padding:6px 12px">'+
      esc(cuId(v.a,S.cu))+" → "+esc(cuId(v.b,S.cu))+" : "+esc(bd.why)+"."+
      /* `viaBuild` sait ce qu'un seul pressage permet ; le dire ici évite de
         découvrir le laminage séquentiel sur le devis. */
      (bd.ok?"":pressList().length?' <span class="warn">Aucun pressage déclaré '+
        'ne le permet : erreur au DRC.</span>':' <span class="warn">Un seul pressage '+
        'n\'y suffit pas : à valider avec le fabricant.</span>')+
      " Perçage de "+fmt(stackSpan(v.a,v.b),3)+" mm de long, rapport d'aspect "+
      fmt(stackSpan(v.a,v.b)/Math.max(0.01,v.drill),1)+" : 1"+
      (stackSpan(v.a,v.b)/Math.max(0.01,v.drill)>8
        ? " — au-delà de 8 : 1, à valider avec le fabricant." : ".")+
      /* Ce que le tube ajoute à la ligne qui le franchit : le panneau de la
         piste entière les compte, autant les lire aussi sur le via seul. */
      '<br>Il ajoute à la piste qui le franchit '+ltL(lt.ind)+' de self et '+
      ltC(lt.cap)+' de capacité.</div>';
  /* La nature a son propre gestionnaire : `f` relit les deux listes de couches,
     et celles-ci portent encore l'ancienne portée au moment du changement. */
  $("vK").onchange=()=>{
    push();viaSetKind(v,$("vK").value);touch();refreshPanels();draw();
  };
  const f=()=>{
    push();
    const cl=classOf(v.net);
    v.d=clamp(parseFloat($("vD").value)||cl.via,0.2,20);
    v.drill=Math.min(v.d-0.1,Math.max(0.1,parseFloat($("vDr").value)||cl.drill));
    v.a=+$("vA").value;v.b=+$("vB").value;
    if(v.a>v.b){const k=v.a;v.a=v.b;v.b=k;}
    if(v.a===v.b)v.b=Math.min(S.cu-1,v.a+1);
    if(v.a===v.b)v.a=Math.max(0,v.b-1);       // sur la dernière couche : on descend d'une
    v.net=$("vN").value;
    touch();refreshPanels();draw();
  };
  ["vD","vDr","vA","vB","vN"].forEach(id=>$(id).onchange=f);
  // le via emmène les bouts de pistes accrochés sur ses couches
  for(const ax of ["X","Y"])$("v"+ax).onchange=ev=>{
    const n=parseFloat(ev.target.value);
    if(!Number.isFinite(n)||Math.abs(n)>COORD)return refreshPanels();
    push();pointDeplacer(v.x,v.y,v.a,v.b,ax==="X"?wxu(n):v.x,ax==="Y"?wyu(n):v.y);touch();refreshPanels();draw();
  };
  $("vLie").onchange=()=>{
    push();
    const x=$("vLie").value;
    if(x==="auto")delete v.lie;else v.lie=+x;
    touch();refreshPanels();draw();
  };
  if($("vCp"))$("vCp").onchange=()=>{
    push();
    const x=$("vCp").value;
    if(x)v.cp=x;else delete v.cp;
    touch();refreshPanels();draw();
  };
}
/* Le contre-perçage d'un via : la règle qu'il prend (la sienne, sinon celle
   de son net ou de sa classe), et ce qu'elle fait de son moignon. Rien tant
   que l'empilage n'a pas de règle. */
function cpHtmlVia(v){
  const L=cpRegles();
  if(!L.length)return "";
  const h=cpRegleVia(Object.assign({},v,{cp:undefined}));
  const cur=v.cp||"";
  const opt=(val,txt)=>'<option value="'+esc(val)+'"'+(cur===val?" selected":"")+'>'+esc(txt)+'</option>';
  const c=cpVia(v);
  return '<div class="prop"><label>Contre-perçage</label><select id="vCp">'+
    opt("","hérité — "+(h?h.r.id+" ("+h.src+")":"aucun"))+
    L.map(r=>opt(r.id,cpLibelle(r))).join("")+
    opt("non","aucun, même si le net ou la classe en demande un")+'</select></div>'+
    (c?'<div class="empty" style="padding:6px 12px">'+
       (c.faute?'<span class="warn">Contre-perçage impossible : '+esc(c.faute)+'.</span>'
        :esc("Contre-percé "+CP_COTES[c.cote]+" jusque "+(c.cote==="dessous"?"sous ":"sur ")+
             cpNomCouche(c.garde)+" : foret Ø "+fmt(c.diam,2)+" mm, "+fmt(c.prof,3)+
             " mm de profondeur, moignon "+fmt(c.moignon,3)+" mm au lieu de "+fmt(c.moignon0,3)+" mm."))+
       '</div>':"");
}

/* ==========================================================================
   Sélection multiple : une ligne par groupe, modifiable d'un coup
   --------------------------------------------------------------------------
   Cinq vias pris au lasso, ce n'est pas cinq panneaux à faire défiler. Ceux
   qui portent les mêmes cotes tiennent sur une seule ligne, avec leur compte :
   « ×3 · Ø 0.80 · GND ». On clique la ligne, on change le diamètre, et les
   trois vias suivent — un seul coup d'annulation pour les trois.

   La ligne « tous » vient en tête dès qu'il y a plus d'un groupe : c'est là
   qu'on ramène toute la sélection à une même valeur. Les champs qui diffèrent
   d'un objet à l'autre y portent « mixte » et ne changent rien tant qu'on ne
   les renseigne pas — sans quoi ouvrir le panneau alignerait la sélection sur
   le premier venu, ce que personne n'a demandé.

   Ce qui n'est PAS modifiable en groupe : le repère d'une empreinte et sa
   position. Deux boîtiers ne partagent ni l'un ni l'autre — les empiler au
   même X serait la seule chose que le champ saurait faire.
   ========================================================================== */
const MP_MIX=" mixte";   /* valeur de l'option « — mixte — » : aucun net ne la porte */
const mpOuvert={};            /* par type : l'objet dont le groupe est déplié, ou "tous" */
const mpIdx={};               /* lignes de la dernière construction, pour les clics */
/* Vidé sur place plutôt que remplacé : le banc d'essai en garde la référence. */
function mpNeuf(){for(const k in mpIdx)delete mpIdx[k];}

/* Toutes les valeurs de la liste sont-elles la même ? Les cotes sont des
   flottants venus du fichier : on les compare à la tolérance du micromètre. */
function mpMeme(list,pick){
  const a=pick(list[0]);
  for(const o of list){
    const b=pick(o);
    if(typeof a==="number"&&typeof b==="number"){if(Math.abs(a-b)>1e-6)return false;}
    else if(b!==a)return false;
  }
  return true;
}
/* La valeur commune mise en forme, ou « mixte » : sert aux lignes du tableau. */
function mpDit(list,pick,fn){
  if(!mpMeme(list,pick))return "mixte";
  const v=pick(list[0]);
  return fn?fn(v):String(v==null||v===""?"—":v);
}
function mpNum(id,label,list,pick,dec,step,min,off){
  const m=mpMeme(list,pick);
  return '<div><label>'+esc(label)+'</label><input id="'+esc(id)+'" type="number" step="'+
    (step||0.05)+'" min="'+(min==null?0:min)+'"'+
    (m?' value="'+esc(fmt(pick(list[0]),dec==null?2:dec))+'"':' placeholder="mixte"')+
    (off?" disabled":"")+'></div>';
}
function mpTexte(id,label,list,pick,off){
  const m=mpMeme(list,pick);
  return '<div><label>'+esc(label)+'</label><input id="'+esc(id)+'"'+
    (m?' value="'+esc(pick(list[0])||"")+'"':' placeholder="mixte"')+
    (off?" disabled":"")+'></div>';
}
/* Les angles proposés pour une empreinte : les huitièmes de tour, plus ceux
   que portent déjà les empreintes affichées. Sans eux, un composant importé à
   30° montrerait « 0° » dans la liste — et la liste mentirait. */
function rotChoix(cur){
  const a=[0,45,90,135,180,225,270,315];
  for(const v of cur)if(a.indexOf(v)<0)a.push(v);
  return a.sort((x,y)=>x-y);
}
/* `opts` : [valeur, texte]. La valeur est comparée en texte — une couche et
   une face sont des indices, un net est un nom. */
function mpChoix(id,label,list,pick,opts,off){
  const m=mpMeme(list,pick);
  const v=m?String(pick(list[0])==null?"":pick(list[0])):null;
  return '<div><label>'+esc(label)+'</label><select id="'+esc(id)+'"'+(off?" disabled":"")+'>'+
    (m?"":'<option value="'+esc(MP_MIX)+'">— mixte —</option>')+
    opts.map(o=>'<option value="'+esc(o[0])+'"'+(m&&v===String(o[0])?" selected":"")+'>'+
      esc(o[1])+'</option>').join("")+'</select></div>';
}
function mpCouches(){return S.cuL.map((L,i)=>[i,L.name+" — "+cuId(i,S.cu)]);}
function mpNets(vide){
  return [["",vide||"— libre —"]].concat(netTable().map(n=>[n.name,n.name]));
}
/* Un champ qui commande tout un groupe. Le « mixte » laissé tel quel ne touche
   à rien : c'est ce qui permet de ne changer QUE le diamètre sur une sélection
   qui diffère aussi par le net et par les couches. */
/* Nombre saisi dans un champ : vide ou illisible donne NaN, pas 0 (+"" vaut 0 :
   un X vidé envoyait l'objet à l'origine). La virgule vaut un point. */
function numSaisi(t){
  const s=String(t==null?"":t).trim().replace(",",".");
  return s===""?NaN:+s;
}
function mpBranche(id,list,fn,num,apres){
  const el=$(id);
  if(!el)return;
  el.onchange=()=>{
    const s=el.value;
    if(s===MP_MIX)return;
    let v=s;
    if(num){
      v=parseFloat(s);
      if(!isFinite(v))return;
    }else if(s===""&&el.placeholder)return;
    push();
    for(const o of list)fn(o,v);
    if(apres)apres();
    touch();refreshPanels();draw();
  };
}
/* Un via reste percé du plus petit au plus grand, sur deux couches distinctes,
   et son perçage tient dans sa pastille : changer une cote sur tout un groupe
   ne doit pas produire de tube impossible. */
function mpViaFix(v){
  if(v.a>v.b){const k=v.a;v.a=v.b;v.b=k;}
  if(v.a===v.b)v.b=Math.min(S.cu-1,v.a+1);
  if(v.a===v.b)v.a=Math.max(0,v.b-1);
  v.d=Math.max(0.2,v.d);
  v.drill=Math.max(0.1,Math.min(v.drill,v.d-0.1));
}
const mpDrwQuoi=d=>d.shape==="text"?"Texte":d.shape==="rect"?"Rectangle":d.shape==="poly"?"Aplat":"Trait";
const mpDecoupeDim=D=>{const b=polyBBox(D);return fmt(b.x2-b.x1,2)+" × "+fmt(b.y2-b.y1,2)+" mm";};
const mpExtrait=(noms,n)=>noms.slice(0,n).join(", ")+(noms.length>n?" … +"+(noms.length-n):"");
/* Les familles d'objets qu'un lasso ramène. Chacune dit comment grouper
   (`sig`), ce qu'une ligne montre (`cell`), et quels champs commandent le
   groupe (`form` / `wire`). */
const MP_KINDS={
  fps:{titre:"Empreintes",nom:["empreinte","empreintes"],
    sig:f=>[f.pkg||"",f.value||"",f.style,fmt(f.pitch,3),fmt(f.span,3),f.pins,
            f.side?1:0,f.rot||0,fpFree(f)?"L":"G"].join("|"),
    cell:list=>{
      const r=list.map(f=>String(f.ref)).sort((a,b)=>a.localeCompare(b,"fr",{numeric:true}));
      return esc(r.slice(0,6).join(", ")+(r.length>6?" … +"+(r.length-6):""))+
        '<span class="pkgcell">'+esc(mpDit(list,f=>f.value||""))+' · '+
        esc(mpDit(list,f=>f.pkg||""))+' · '+
        esc(mpDit(list,f=>(f.side?1:0),v=>v?"dessous":"dessus"))+' · '+
        esc(mpDit(list,f=>(f.rot||0),v=>v+"°"))+'</span>';
    },
    form:list=>{
      const libre=list.some(f=>fpFree(f)), off=libre?1:0;
      return '<div class="prop two">'+
          mpTexte("mpFpVal","Valeur",list,f=>f.value||"")+
          mpTexte("mpFpPkg","Boîtier",list,f=>f.pkg||"")+'</div>'+
        '<div class="prop">'+mpChoix("mpFpStyle","Empreinte générique",list,f=>f.style,
            Object.keys(STYLES).map(k=>[k,STYLES[k].n]),off)+'</div>'+
        '<div class="prop two">'+
          mpNum("mpFpPins","Broches",list,f=>f.pins,0,1,1)+
          mpNum("mpFpPitch","Pas (mm)",list,f=>f.pitch,2,0.01,0.2,off)+'</div>'+
        '<div class="prop two">'+
          mpNum("mpFpSpan","Écartement",list,f=>f.span,2,0.01,0.2,off)+
          mpChoix("mpFpSide","Face",list,f=>(f.side?1:0),[[0,"Dessus"],[1,"Dessous"]])+'</div>'+
        '<div class="prop">'+mpChoix("mpFpRot","Rotation",list,f=>(f.rot||0),
            rotChoix(list.map(f=>f.rot||0)).map(a=>[a,a+"°"]))+'</div>'+
        (libre?'<div class="empty" style="padding:2px 12px 8px">Empreinte dessinée '+
          'à la main dans la sélection : les cotes génériques ne commandent plus '+
          'rien pour elle, elles restent grisées.</div>':"");
    },
    wire:list=>{
      const geo=list.filter(f=>!fpFree(f));
      mpBranche("mpFpVal",list,(f,v)=>{f.value=v;});
      mpBranche("mpFpPkg",list,(f,v)=>{f.pkg=v.trim();applyPkgGeom(f);});
      mpBranche("mpFpStyle",geo,(f,v)=>{f.style=v;const g=defaultGeom(v);f.pitch=g.pitch;f.span=g.span;});
      mpBranche("mpFpPins",list,(f,v)=>fpSetPins(f,v),1);
      mpBranche("mpFpPitch",geo,(f,v)=>{f.pitch=Math.max(0.2,v);},1);
      mpBranche("mpFpSpan",geo,(f,v)=>{f.span=Math.max(0.2,v);},1);
      /* face et rotation : comme une seule empreinte (updPose), le cuivre accroché suit
         (transformFps) et un chevauchement refuse le geste (fpEssai) */
      const mpPose=(id,fn)=>{
        const el=$(id);
        if(!el)return;
        el.onchange=()=>{
          const v=parseFloat(el.value);
          if(el.value===MP_MIX||!isFinite(v))return;
          if(list.some(f=>f.locked)){hint("La sélection contient un composant verrouillé : rien ne bouge.");refreshPanels();return;}
          const tous=()=>list.forEach(f=>fn(f,v)), gene=fpEssai(tous);
          if(gene){fpRefus(gene);refreshPanels();return;}
          push();transformFps(list.map(f=>f.id),tous);touch();refreshPanels();draw();
        };
      };
      mpPose("mpFpSide",(f,v)=>{f.side=+v;});
      mpPose("mpFpRot",(f,v)=>{f.rot=+v;});
    }},
  tracks:{titre:"Segments",nom:["segment","segments"],
    sig:t=>t.l+"|"+fmt(t.w,3)+"|"+(t.net||""),
    cell:list=>esc(mpDit(list,t=>t.w,v=>fmt(v,2)+" mm"))+
      '<span class="pkgcell">'+esc(mpDit(list,t=>t.l,v=>cuId(v,S.cu)))+' · '+
      esc(mpDit(list,t=>t.net||"",v=>v||"libre"))+' · '+
      fmt(list.reduce((a,t)=>a+trkLen(t),0),1)+' mm</span>',
    form:list=>'<div class="prop">'+mpChoix("mpTrL","Couche",list,t=>t.l,mpCouches())+'</div>'+
      '<div class="prop two">'+mpNum("mpTrW","Largeur (mm)",list,t=>t.w,2,0.05,0.05)+
        '<div><label>Longueur cumulée</label><input value="'+
        fmt(list.reduce((a,t)=>a+trkLen(t),0),2)+' mm" disabled></div></div>'+
      '<div class="prop">'+mpChoix("mpTrN","Net",list,t=>t.net||"",mpNets())+'</div>',
    wire:list=>{
      mpBranche("mpTrL",list,(t,v)=>{t.l=+v;},1);
      mpBranche("mpTrW",list,(t,v)=>{t.w=Math.max(0.05,v);},1);
      mpBranche("mpTrN",list,(t,v)=>{t.net=v;});
    }},
  vias:{titre:"Vias",nom:["via","vias"],
    sig:v=>fmt(v.d,3)+"|"+fmt(v.drill,3)+"|"+v.a+"|"+v.b+"|"+(v.net||""),
    cell:list=>'Ø '+esc(mpDit(list,v=>v.d,x=>fmt(x,2)))+' · perçage '+
      esc(mpDit(list,v=>v.drill,x=>fmt(x,2)))+
      '<span class="pkgcell">'+esc(mpDit(list,v=>v.a,x=>cuId(x,S.cu)))+' → '+
      esc(mpDit(list,v=>v.b,x=>cuId(x,S.cu)))+' · '+
      esc(mpDit(list,v=>viaKindOf(v),k=>viaKindTxt(k).toLowerCase()))+' · '+
      esc(mpDit(list,v=>v.net||"",x=>x||"libre"))+'</span>',
    form:list=>'<div class="prop two">'+
        mpNum("mpViaD","Diamètre",list,v=>v.d,2,0.05,0.2)+
        mpNum("mpViaDr","Perçage",list,v=>v.drill,2,0.05,0.1)+'</div>'+
      /* Le geste qu'on vient chercher ici : cinq vias pris au Ctrl+clic passent
         tous en borgne dessus d'une seule liste. */
      '<div class="prop">'+mpChoix("mpViaK","Type de via",list,v=>viaKindOf(v),
        viaKindsAvail())+'</div>'+
      '<div class="prop two">'+
        mpChoix("mpViaA","De la couche",list,v=>v.a,S.cuL.map((L,i)=>[i,cuId(i,S.cu)]))+
        mpChoix("mpViaB","À la couche",list,v=>v.b,S.cuL.map((L,i)=>[i,cuId(i,S.cu)]))+'</div>'+
      '<div class="prop">'+mpChoix("mpViaN","Net",list,v=>v.net||"",mpNets())+'</div>',
    wire:list=>{
      mpBranche("mpViaK",list,(v,x)=>{viaSetKind(v,x);mpViaFix(v);});
      mpBranche("mpViaD",list,(v,x)=>{v.d=x;mpViaFix(v);},1);
      mpBranche("mpViaDr",list,(v,x)=>{v.drill=x;mpViaFix(v);},1);
      mpBranche("mpViaA",list,(v,x)=>{v.a=+x;mpViaFix(v);},1);
      mpBranche("mpViaB",list,(v,x)=>{v.b=+x;mpViaFix(v);},1);
      mpBranche("mpViaN",list,(v,x)=>{v.net=x;});
    }},
  zones:{titre:"Zones",nom:["zone","zones"],
    sig:z=>z.l+"|"+(z.net||""),
    cell:list=>esc(mpDit(list,z=>z.l,v=>cuId(v,S.cu)))+
      '<span class="pkgcell">'+esc(mpDit(list,z=>z.net||"",v=>v||"cuivre isolé"))+' · '+
      list.reduce((a,z)=>a+z.pts.length,0)+' sommets</span>',
    form:list=>'<div class="prop">'+mpChoix("mpZoL","Couche",list,z=>z.l,mpCouches())+'</div>'+
      '<div class="prop">'+mpChoix("mpZoN","Net rattaché",list,z=>z.net||"",
        mpNets("— aucun (cuivre isolé) —"))+'</div>',
    wire:list=>{
      /* déformer un plan de couche le détache déjà : le déplacer aussi */
      mpBranche("mpZoL",list,(z,v)=>{detachAuto(z);z.l=+v;},1,()=>{buildLayers();});
      mpBranche("mpZoN",list,(z,v)=>{
        z.net=v;
        if(z.auto&&S.cuL[z.l])S.cuL[z.l].net=v;
      },0,()=>{buildLayers();});
    }},
  cuts:{titre:"Découpes",nom:["découpe","découpes"],
    sig:c=>String(c.l),
    cell:list=>esc(mpDit(list,c=>c.l,v=>cuId(v,S.cu)))+
      '<span class="pkgcell">'+list.reduce((a,c)=>a+c.pts.length,0)+' sommets</span>',
    form:list=>'<div class="prop">'+mpChoix("mpCtL","Couche",list,c=>c.l,mpCouches())+'</div>',
    wire:list=>{mpBranche("mpCtL",list,(c,v)=>{c.l=+v;},1,()=>{buildLayers();});}},
  drawings:{titre:"Dessins et textes",nom:["dessin","dessins"],
    sig:d=>mpDrwQuoi(d)+"|"+d.layer+"|"+fmt(d.width||0,3),
    cell:list=>{
      const textes=list.filter(d=>d.shape==="text").map(d=>String(d.text!=null?d.text:""));
      return esc(mpDit(list,mpDrwQuoi)+(textes.length?" « "+mpExtrait(textes,4)+" »":""))+
        '<span class="pkgcell">'+esc(mpDit(list,d=>d.layer))+' · trait '+
        esc(mpDit(list,d=>d.width||0,v=>fmt(v,2)+" mm"))+'</span>';
    },
    form:list=>'<div class="prop">'+mpChoix("mpDrL","Couche",list,d=>d.layer,
      DRW_COUCHES.map(c=>[c[0],c[2]+" ("+c[1]+")"]))+'</div>',
    wire:list=>{mpBranche("mpDrL",list,(d,v)=>{d.layer=v;S.show[v]=true;},0,()=>{buildLayers();});}},
  holes:{titre:"Trous NPTH",nom:["trou","trous"],
    sig:h=>fmt(h.d,3)+"|"+(h.w>h.d?fmt(h.w,3):""),
    cell:list=>'Ø '+esc(mpDit(list,h=>h.d,v=>fmt(v,2)))+' mm'+
      '<span class="pkgcell">'+esc(mpDit(list,h=>h.w>h.d?h.w:0,v=>v?"fente "+fmt(v,2)+" mm":"rond"))+
      (list.length===1?' · '+fmt(ux(list[0].x),2)+' ; '+fmt(uy(list[0].y),2)+' mm':"")+'</span>',
    form:list=>'<div class="prop">'+mpNum("mpHlD","Diamètre de perçage (mm)",list,h=>h.d,2,0.1,0.4)+'</div>',
    wire:list=>{mpBranche("mpHlD",list,(h,v)=>{h.d=r4(Math.max(0.4,Math.min(30,v)));},1);}},
  interdits:{titre:"Zones interdites",nom:["zone interdite","zones interdites"],
    sig:z=>z.face+"|"+(z.hMax==null?"":fmt(z.hMax,3)),
    cell:list=>esc(mpExtrait(list.map(z=>z.nom),4))+
      '<span class="pkgcell">'+esc(mpDit(list,z=>z.face))+' · '+
      esc(mpDit(list,z=>z.hMax,v=>v==null?"aucun composant":"h ≤ "+fmt(v,2)+" mm"))+'</span>',
    form:list=>'<div class="prop two">'+
      mpChoix("mpZiF","Face",list,z=>z.face,[["dessus","Dessus"],["dessous","Dessous"]])+
      mpNum("mpZiH","Hauteur permise (0 : aucun)",list,z=>z.hMax||0,2,0.1,0)+'</div>',
    wire:list=>{
      mpBranche("mpZiF",list,(z,v)=>{z.face=v==="dessous"?"dessous":"dessus";});
      mpBranche("mpZiH",list,(z,v)=>{z.hMax=v>0?r3(Math.min(v,100)):null;},1);
    }},
  decoupes:{titre:"Découpes de carte",nom:["découpe de carte","découpes de carte"],
    sig:mpDecoupeDim,
    cell:list=>esc(mpDit(list,mpDecoupeDim))+
      '<span class="pkgcell">'+list.reduce((a,D)=>a+D.length,0)+' sommets</span>',
    form:()=>"",   // ses cotes se règlent aux sommets, sur le canevas
    wire:()=>{}}
};
/* Les groupes d'un type, du plus nombreux au plus rare, précédés de la ligne
   « tous » quand il y en a plusieurs. Le groupe déplié se retrouve par l'objet
   qui l'ancre et non par son rang : changer un diamètre refait les groupes, et
   la ligne qu'on avait ouverte doit rester ouverte. */
function mpRangs(k,list){
  const D=MP_KINDS[k], m=new Map();
  for(const o of list){
    const s=D.sig(o);
    if(!m.has(s))m.set(s,[]);
    m.get(s).push(o);
  }
  const gs=[...m.values()].sort((a,b)=>b.length-a.length);
  const rows=gs.map((g,i)=>({k:k,id:k+":"+i,list:g,ancre:g[0]}));
  if(gs.length>1)rows.unshift({k:k,id:k+":tous",list:list,ancre:"tous"});
  const a=mpOuvert[k];
  let cur=null;
  if(a==="tous")cur=rows.find(r=>r.ancre==="tous");
  else if(a)cur=rows.find(r=>r.ancre!=="tous"&&r.list.indexOf(a)>=0);
  if(!cur)cur=rows[0];
  cur.ouvert=true;
  mpOuvert[k]=cur.ancre;
  for(const r of rows)mpIdx[r.id]=r;
  return rows;
}
function mpSection(k,list){
  if(!list.length)return "";
  const D=MP_KINDS[k], rows=mpRangs(k,list), cur=rows.find(r=>r.ouvert);
  let h='<div class="cat">'+esc(D.titre)+' · '+list.length+'</div>';
  if(rows.length>1){
    h+='<table class="bom"><tbody>';
    for(const r of rows)
      h+='<tr data-mp="'+esc(r.id)+'"'+(r.ouvert?' class="on"':"")+'>'+
         '<td class="n">'+(r.ancre==="tous"?"tous":"×"+r.list.length)+'</td>'+
         '<td class="net">'+D.cell(r.list)+'</td></tr>';
    h+='</tbody></table>';
  }else h+='<div class="pinnote">'+D.cell(list)+'</div>';   // rien à choisir, mais on dit quoi
  h+=D.form(cur.list);
  if(list.length>1)
    h+='<div class="empty" style="padding:2px 12px 8px">'+
       (cur.ancre==="tous"
        ? "Toute la sélection. « mixte » marque ce qui diffère d'un "+esc(D.nom[0])+
          " à l'autre : le champ ne touche à rien tant qu'on ne le renseigne pas."
        : "Ligne choisie : "+cur.list.length+" "+
          esc(D.nom[cur.list.length>1?1:0])+" modifié"+(cur.list.length>1?"s":"")+
          " ensemble, en un seul coup d'annulation.")+'</div>';
  return h;
}
/* Les clics sur les lignes, puis les champs du groupe ouvert de chaque type. */
function mpBrancher(box){
  box.querySelectorAll("tr[data-mp]").forEach(tr=>{
    tr.onclick=()=>{
      const r=mpIdx[tr.dataset.mp];
      if(!r)return;
      mpOuvert[r.k]=r.ancre;
      buildProps();
    };
  });
  for(const id in mpIdx){
    const r=mpIdx[id];
    if(r.ouvert)MP_KINDS[r.k].wire(r.list);
  }
}
function propsMulti(box,fps,tr,vi,zo,ct,dr,hl,dc,zi){
  const cu=tr.length+vi.length;
  const dire=(n,s,p)=>n?n+" "+(n>1?p||s+"s":s):"";
  mpNeuf();
  box.innerHTML='<div class="empty">Sélection : '+
      [dire(fps.length,"empreinte"),dire(tr.length,"segment"),dire(vi.length,"via"),
       dire(zo.length,"zone"),dire(ct.length,"découpe"),dire(dr.length,"dessin"),
       dire(hl.length,"trou"),dire(dc.length,"découpe de carte","découpes de carte"),
       dire(zi.length,"zone interdite","zones interdites"),S.sel.edge?"contour de carte":""].filter(Boolean).join(" · ")+
      '.<br>R pivote · F retourne · Suppr supprime.</div>'+
    /* Le cuivre routé de la sélection se retire à part : c'est le geste qu'on
       fait avant de replacer un boîtier, et un lasso ne sait pas le distinguer.
       Le bouton ne paraît que s'il y a quelque chose à dérouter. */
    (cu?'<div class="prop"><div class="row"><button class="tb" id="pUnroute">'+
        'Dérouter '+(tr.length?tr.length+' segment'+(tr.length>1?'s':''):'')+
        (tr.length&&vi.length?' et ':'')+
        (vi.length?vi.length+' via'+(vi.length>1?'s':''):'')+' <kbd>U</kbd>'+
        '</button></div>'+
        '<div class="empty" style="padding:6px 12px">Les empreintes restent en '+
        'place et sélectionnées : de quoi les replacer avant de router autrement. '+
        'Les zones de cuivre ne sont pas du routage, elles ne partent pas.</div></div>'
      :"")+
    mpSection("fps",fps)+mpSection("tracks",tr)+mpSection("vias",vi)+
    mpSection("zones",zo)+mpSection("cuts",ct)+mpSection("drawings",dr)+
    mpSection("holes",hl)+mpSection("decoupes",dc)+mpSection("interdits",zi);
  const pu=$("pUnroute");
  if(pu)pu.onclick=unrouteSel;
  mpBrancher(box);
}

/* ---------- liste de droite ---------- */
function buildList(){
  const box=$("list");
  $("unroutedWrap").style.display=S.listTab==="nets"?"":"none";
  if(S.listTab==="comps")return listComps(box);
  if(S.listTab==="drc")return listDrc(box);
  listNets(box);
}
function listNets(box){
  const c=conn(), rows=netTable();
  let h='<table class="bom"><thead><tr><th>Net</th><th>Classe</th><th>État</th></tr></thead><tbody>';
  let n=0;
  for(const r of rows){
    const info=c.nets.get(r.name);
    const miss=info?info.miss:0;
    if(S.onlyUnrouted&&!miss&&r.name!==S.hlNet)continue;
    n++;
    const cl=classOf(r.name);
    h+='<tr data-net="'+esc(r.name)+'"'+(S.hlNet===r.name?' class="on"':"")+'>'+
       '<td class="net"><span class="dot" style="background:'+esc(r.color)+'"></span>'+esc(r.name)+
       '<span class="pkgcell">'+(info?info.pads.length:r.nodes.length)+' broches · '+
       fmt(cl.w,2)+' mm</span></td>'+
       '<td><select class="netcls" data-net="'+esc(r.name)+'" title="Classe du net '+
         esc(r.name)+'">'+classOptionsHtml(cl.name)+'</select></td>'+
       '<td class="v '+(miss?"warn":"ok")+'">'+(miss?miss+" à router":"routé")+'</td></tr>';
  }
  h+='</tbody></table>';
  box.innerHTML=n?h:'<div class="empty">Aucun net à afficher. Importez la netlist de l\'éditeur schématique.</div>';
  box.querySelectorAll("tr[data-net]").forEach(tr=>{
    tr.onclick=ev=>{
      if(ev.target.tagName==="SELECT")return;
      const nm=tr.dataset.net;
      S.hlNet=S.hlNet===nm?null:nm;
      buildList();draw();
    };
  });
  box.querySelectorAll("select.netcls").forEach(sel=>{
    sel.onchange=()=>{
      push();
      const neuve=!S.classes.some(x=>x.name===sel.value);
      const cl=poserClasseNet(sel.dataset.net,sel.value);
      touch();zoneCache.clear();reSync();buildList();draw();
      hint("Net "+sel.dataset.net+" rattaché à la classe "+cl.name+
           (neuve?" (créée : "+fmt(cl.w,2)+" mm, isolation "+fmt(cl.clr,2)+" mm, réglable dans Règles)":"")+
           " — « Appliquer au routage » recale les pistes déjà posées.");
    };
    sel.onclick=ev=>ev.stopPropagation();
  });
}
/* Amène un net sous les yeux dans le panneau « Nets & composants » : c'est le
   pendant du clic sur la liste, pour les clics venus du canevas ou de la table
   des broches. On repasse sur l'onglet Nets s'il avait été quitté, puis on fait
   défiler la ligne si elle est hors cadre — jamais autrement, pour ne pas
   secouer la liste sous la souris. */
function revealNet(net){
  if(!net)return;
  if(S.listTab!=="nets"){
    S.listTab="nets";
    for(const [id,t] of [["tabNets","nets"],["tabComps","comps"],["tabDrc","drc"]]){
      const b=$(id);
      if(b)b.classList.toggle("on",t==="nets");
    }
    buildList();
  }
  const box=$("list");
  if(!box)return;
  let row=null;
  box.querySelectorAll("tr[data-net]").forEach(tr=>{if(tr.dataset.net===net)row=tr;});
  if(!row)return;
  const r=row.getBoundingClientRect(), b=box.getBoundingClientRect();
  if(r.top<b.top||r.bottom>b.bottom)
    box.scrollTop+=(r.top-b.top)-(b.height-r.height)/2;
}
function listComps(box){
  if(!S.fps.length){box.innerHTML='<div class="empty">Aucune empreinte.</div>';return;}
  const rows=S.fps.slice().sort((a,b)=>
    String(a.ref).localeCompare(String(b.ref),"fr",{numeric:true}));
  let h='<table class="bom"><thead><tr><th>Repère</th><th>Composant</th><th>Br.</th></tr></thead><tbody>';
  const vid=(S.variantes&&S.variantes.active)||"";
  if(vid){
    const nm=rows.filter(fp=>!varEstMonte(fp,vid)).length;
    h='<div class="var-resume">Variante « '+esc(varNom(S.variantes,vid))+' » : '+(rows.length-nm)+
      ' montée(s), <b>'+nm+' non montée(s)</b></div>'+h;
  }
  for(const fp of rows){
    const nm=vid&&!varEstMonte(fp,vid);
    h+='<tr data-id="'+esc(fp.id)+'"'+((S.sel.fps.has(fp.id)||nm)?' class="'+(S.sel.fps.has(fp.id)?"on":"")+(nm?" nm":"")+'"':"")+
       (nm?' title="Non montée dans cette variante"':'')+'>'+
       '<td class="r">'+esc(fp.ref)+'</td><td>'+(nm?'<span class="var-badge">NM</span>':'')+esc(fp.value||"—")+
       (fp.pkg?'<span class="pkgcell">'+esc(fp.pkg)+'</span>':"")+'</td>'+
       '<td class="n">'+esc(fp.pins)+(fp.side?" ⤵":"")+'</td></tr>';
  }
  box.innerHTML=h+'</tbody></table>';
  box.querySelectorAll("tr[data-id]").forEach(tr=>{
    tr.onclick=()=>{
      clearSel();S.sel.fps.add(+tr.dataset.id);
      const fp=fpById(+tr.dataset.id);
      if(fp)center(fp.x,fp.y);
      refreshPanels();draw();
    };
  });
}
/* LA LISTE DES ERREURS EST COUPÉE, et c'est une affaire de réactivité, pas de
   place à l'écran. Ce panneau se reconstruit à CHAQUE `refreshPanels()` —
   donc à chaque clic, à chaque segment posé, à chaque changement de
   sélection. Une carte à demi routée sort couramment des milliers d'écarts :
   à seize mille, la reconstruction du tableau coûtait près d'une seconde par
   geste, et l'éditeur devenait inutilisable tant que l'onglet restait ouvert.
   Le nombre exact, lui, ne se perd pas : il est dans le pied de la liste, et
   surtout au bandeau du bouton « Contrôle DRC ». Au-delà de quelques
   centaines on ne lit plus une liste, on corrige la première ligne et on
   relance — c'est la même règle que les listes de la visionneuse. */
const DRC_MAX=400;
function listDrc(box){
  if(!S.drcRun){
    box.innerHTML='<div class="empty">Contrôle non lancé. Le bouton « Contrôle DRC » vérifie isolations, largeurs, débordements et liaisons manquantes.</div>';
    return;
  }
  if(!S.drc.length){box.innerHTML='<div class="empty ok">Aucune erreur détectée.</div>';return;}
  const vus=S.drc.slice(0,DRC_MAX);
  let h='<table class="bom"><tbody>';
  vus.forEach((e,i)=>{
    h+='<tr data-i="'+i+'"><td class="'+(e.info?"":"warn")+'">'+esc(e.msg)+
       '<span class="pkgcell">'+fmt(ux(e.x),1)+" ; "+fmt(uy(e.y),1)+" mm · "+cuId(e.l||0,S.cu)+'</span></td></tr>';
  });
  h+='</tbody></table>';
  if(S.drc.length>vus.length)
    h+='<div class="empty">… et '+(S.drc.length-vus.length)+' autre'+
       (S.drc.length-vus.length>1?"s":"")+' écart'+
       (S.drc.length-vus.length>1?"s":"")+' non listé'+
       (S.drc.length-vus.length>1?"s":"")+' : corrigez ceux-ci et relancez le '+
       'contrôle. Ils sont tous peints sur la carte.</div>';
  box.innerHTML=h;
  box.querySelectorAll("tr[data-i]").forEach(tr=>{
    tr.onclick=()=>{
      const e=S.drc[+tr.dataset.i];
      /* une erreur qui désigne un objet le donne à voir : le via se sélectionne,
         la couche fautive devient la couche active */
      if(e.via&&S.vias.indexOf(e.via)>=0){
        clearSel();S.sel.vias.add(e.via);buildProps();
      }else if(e.layer!=null)routeToLayer(e.layer);
      center(e.x,e.y);
    };
  });
}
function center(x,y){
  S.ox=cv.clientWidth/2-mirX(x)*S.scale;
  S.oy=cv.clientHeight/2-y*S.scale;
  draw();
}

