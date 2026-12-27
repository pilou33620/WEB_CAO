"use strict";
/* ==========================================================================
   Éditeur PCB — fichiers et démarrage
   Enregistrement, import, exports, câblage de l'interface, initialisation.
   ========================================================================== */
/* Ouvert par la visionneuse IPC-2581 dans une iframe cachée, pour son seul DRC
   (45-drc-gestion.js) : la carte reçue n'est pas celle de l'utilisateur, elle
   ne doit aller ni en session, ni en brouillon, ni écraser celle du projet. */
const DRC_EXTERNE=typeof location!=="undefined"&&/[?&]drc-externe\b/.test(location.search);
/* ==========================================================================
   Fichiers
   ========================================================================== */
function dl(blob,name){
  const a=document.createElement("a");
  a.href=URL.createObjectURL(blob);a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
/* Les noms de fichiers viennent de pcbFile() (04-fabrication.js) : une seule
   source pour l'archive de fabrication comme pour les exports d'ici.
   Avec un dossier de projet rattaché, enregistrer écrit dans ce dossier ; sans
   dossier, on télécharge comme avant. Le repli n'est pas un luxe : en
   double-clic sur le monofichier, aucun accès disque n'est possible.
   Lancé par WEB_SUITE, c'est autre chose : on n'enregistre que dans un projet
   de PROJETS, jamais en téléchargement, et sans rien envoyer sur GitHub --
   c'est saveProjetGithub() qui envoie (commun/projet-disque.js).
   Rend une promesse : vrai si la carte est dans le dossier du projet. */
function saveJson(){
  const doc=docObj();
  if(typeof projdSuiteDispo!=="function")return saveJsonClassique(doc);
  return projdSuiteDispo().then(function(suite){
    if(!suite)return saveJsonClassique(doc);
    return projdEnregistrerLocal(function(){return saveJsonProjet(doc,false);},hint,"la carte");
  });
}
/* « Sauvegarder le projet » (lancé par WEB_SUITE) : la carte est enregistrée
   comme ci-dessus, puis tout le projet part sur GitHub en un seul commit. */
function saveProjetGithub(){
  const doc=docObj();
  if(typeof projdSuiteDispo!=="function")return saveJsonClassique(doc);
  return projdSuiteDispo().then(function(suite){
    if(!suite)return saveJsonClassique(doc);
    return projdEnregistrerGithub(function(){return saveJsonProjet(doc,false);},
      function(){const p=(typeof projNom==="function"&&projNom())||"";
        return "Projet "+(p?p+" ":"")+new Date().toLocaleString("fr-FR");},hint,"la carte");
  });
}
function saveJsonClassique(doc){
  if(typeof projdLie==="function" && projdLie())return saveJsonProjet(doc,true);
  saveJsonTelecharger(doc);
  if(typeof projdAvis==="function")
    projdAvis("info","Carte téléchargée","Aucun projet ouvert : le fichier .json est téléchargé, il n'est rangé dans aucun dossier de projet.");
  return Promise.resolve(false);
}
/* Écrit dans le dossier du projet. `repli` : en cas d'échec, télécharger à la
   place (jamais en mode WEB_SUITE, où rien ne s'enregistre hors du projet). */
function saveJsonProjet(doc,repli){
  /* propre AVANT l'écriture : une modification faite pendant qu'elle part
     remet S.dirty à vrai, et le succès ne doit pas l'effacer */
  S.dirty=false;
  return projdDocEcrire("pcb",doc).then(function(nom){
    if(!S.dirty&&typeof projdBrouillonEffacer==="function")projdBrouillonEffacer("pcb");   // modifiée pendant l'écriture : le brouillon reste
    if(typeof profNoterDocument==="function")profNoterDocument("pcb",nom);
    hint("Carte enregistrée dans le dossier du projet ("+nom+").");
    if(typeof projdAvis==="function")
      projdAvis("ok","Carte enregistrée dans le projet",nom+" · "+projdQuand(Date.now()));
    return true;
  }).catch(function(e){
    S.dirty=true;
    if(e.annule){hint(e.message); return false;}
    /* On ne fait pas semblant : si l'écriture échoue, le travail n'est pas
       sauvé, et on le dit avant de proposer le téléchargement s'il est permis. */
    if(!repli&&projdInjoignable(e)){
      hint("Serveur injoignable : rien n'est enregistré.");
      projdAvisInjoignable();
      return false;
    }
    if(!repli){
      hint("Écriture refusée : "+e.message+" — rien n'est enregistré.");
      if(typeof projdAvis==="function")
        projdAvis("erreur","Carte pas enregistrée dans le projet",e.message+" — votre travail reste dans l'éditeur, réessayez.");
      return false;
    }
    hint("Écriture refusée : "+e.message+" — enregistrement en téléchargement.");
    if(typeof projdAvis==="function")
      projdAvis("erreur","Carte pas enregistrée dans le projet",e.message+" — le fichier est téléchargé à la place.");
    saveJsonTelecharger(doc);
    return false;
  });
}
function saveJsonTelecharger(doc){
  const nom=pcbFile(".json","carte.json");
  dl(new Blob([JSON.stringify(doc||docObj(),null,1)],{type:"application/json"}),nom);
  S.dirty=false;
  if(typeof profNoterDocument==="function")profNoterDocument("pcb",nom);
  hint("Carte enregistrée dans "+nom+".");
}
/* Serveur arrêté (projdAvisInjoignable) : la carte du moment, sans la marquer
   enregistrée, puisque le projet n'est pas à jour. */
function projdCopieDeSecours(){
  const nom=pcbFile(".json","carte.json");
  dl(new Blob([JSON.stringify(docObj(),null,1)],{type:"application/json"}),nom);
  hint("Copie téléchargée ("+nom+") : le projet n'est pas à jour tant que le serveur est arrêté.");
}
/* LE NOM DE LA CARTE OUVERTE HORS PROJET : celui du fichier, ou le titre de
   l'exemple. Sans lui, toutes les cartes sans projet s'appelaient « carte »,
   et l'audit leur donnait les mêmes réglages et les mêmes dérogations. Le
   projet, quand il y en a un, passe devant (SIM_PCB.carte). Gardé dans la
   session de l'onglet. */
let PCB_FICHIER="";
/* Annuler l'ouverture d'un fichier rend aussi le nom d'avant (et rétablir, celui du fichier) :
   l'instantané d'où l'on vient → le nom qu'il portait. */
const PCB_NOMS=new Map();
function pcbNomRendre(rendu,quitte){
  if(!PCB_NOMS.has(rendu))return;
  const n=PCB_NOMS.get(rendu);
  PCB_NOMS.set(quitte,PCB_FICHIER);
  PCB_FICHIER=n;
}
function openFile(f){
  const r=new FileReader();
  r.onload=()=>{
    const txt=String(r.result);
    if(/^\s*\{/.test(txt)){
      try{
        const d=JSON.parse(txt);
        if(d.format==="schemedit-2" || (Array.isArray(d.pages) && !d.fps)){
          if(typeof pcbOuvrirFenetreEco === "function"){
            pcbOuvrirFenetreEco(d);
            hint("Schéma chargé pour synchronisation ECO.");
            return;
          }
          hint("Ce fichier est un schéma. Exportez sa netlist (.txt) puis importez-la ici.");
          alert("Ce fichier est un schéma (.json).\n\nDans l'éditeur schématique, cliquez sur « Netlist .txt », puis importez ce fichier ici.");
          return;
        }
        push();PCB_NOMS.set(S.undo[S.undo.length-1],PCB_FICHIER);loadDoc(d);
        S.dirty=false;                 // tout juste ouvert : rien à enregistrer
        PCB_FICHIER=String(f.name).replace(/\.[^.]*$/,"");
        if(typeof profNoterDocument==="function")profNoterDocument("pcb",f.name);
        hint("Carte "+f.name+" chargée.");
        setTimeout(() => { if (typeof pcbVerifierEtNotifierEco === "function") pcbVerifierEtNotifierEco(true); }, 200);
      }catch(err){alert("Fichier illisible : "+err.message);}
    }else{
      importNetlist(txt,false);
    }
  };
  r.readAsText(f);
}
function importNetlist(txt,dropMissing){
  const res=applyNetlist(txt,dropMissing);
  if(res.err){alert(res.err);return res;}
  zoneCache.clear();
  buildLayers();refreshPanels();
  if(!S.tracks.length)fit();else draw();
  const nbConf=(res.conflicts&&res.conflicts.length)||0;
  hint("Netlist importée : "+res.added+" empreinte(s) créée(s), "+res.kept+" mise(s) à jour, "+
       res.nets+" net(s)"+(res.renamed?", "+res.renamed+" repère(s) renommé(s)":"")+(res.removed?", "+res.removed+" supprimée(s)":"")+
       (res.repkg?", "+res.repkg+" empreinte(s) refaite(s) sur un nouveau boîtier":"")+
       (res.lib?", "+res.lib+" empreinte(s) de la LIB appliquée(s)":"")+
       (nbConf?", ⚠️ "+nbConf+" pastille(s) routée(s) en conflit":"")+
       ". Les nouvelles empreintes attendent à droite de la carte — « Placement auto » les fait entrer.");
  if(nbConf>0&&typeof openNetlistConflictDialog==="function"){
    openNetlistConflictDialog(res.conflicts);
  }
  /* LIB pas encore chargée (import juste après l'ouverture) : chaque boîtier
     resté générique va chercher son fichier lib_empreinte_pcb/<boîtier>.json.
     Une fois la LIB lue, ce qu'elle n'a pas, elle ne l'a pas : on ne la
     redemande pas. */
  if(typeof FPLIB_SRV!=="undefined"&&!FPLIB_SRV&&typeof pcbAppliquerEmpreinteLib==="function"&&
     typeof location!=="undefined"&&/^https?:$/.test(location.protocol))
    for(const fp of res.sansLib||[]){
      if(!fp.pkg||fpFree(fp))continue;
      const r=pcbAppliquerEmpreinteLib(fp,fp.pkg);
      if(r&&typeof r.then==="function")r.then(ok=>{if(ok){zoneCache.clear();touch();refreshPanels();draw();}});
    }
  setTimeout(() => {
    if (typeof pcbVerifierEtNotifierPinout === "function") pcbVerifierEtNotifierPinout(false);
    if (typeof pcbVerifierEtNotifierEco === "function") pcbVerifierEtNotifierEco(true);
  }, 150);
  return res;
}

/* Boîte de dialogue interactive pour nettoyer les pistes de cuivre en conflit après mise à jour de la netlist */
function openNetlistConflictDialog(conflicts){
  if(!conflicts||!conflicts.length||typeof document==="undefined")return;
  const m=document.createElement("div");
  m.className="modal";
  let itemsHtml="";
  for(const c of conflicts){
    const nTrk=(c.tracks&&c.tracks.length)||1;
    itemsHtml+='<li style="margin-bottom:8px;line-height:1.4">'+
      'Pastille <b>'+esc(c.ref||"?")+'.'+esc(c.pin)+'</b> : '+
      'était sur <span style="color:#f87171;font-weight:bold">'+esc(c.oldNet||"?")+'</span>, '+
      'devient <span style="color:#4ade80;font-weight:bold">'+esc(c.newNet||"?")+'</span> '+
      '<span style="color:var(--txt-dim);font-size:11.5px">('+nTrk+' piste(s) connectée(s))</span>'+
      '</li>';
  }
  m.innerHTML='<div class="box" style="max-width:540px">'+
    '<h3 style="color:#fbbf24;display:flex;align-items:center;gap:8px">'+
    '⚠️ Changement de brochage sur pistes routées</h3>'+
    '<p style="color:var(--txt-dim);font-size:12.5px;line-height:1.45;margin-bottom:10px">'+
    'La netlist met à jour des pastilles qui possèdent déjà des pistes de cuivre dessinées. '+
    'Pour éviter des courts-circuits, vous pouvez détacher ou supprimer automatiquement ces segments obsolètes :</p>'+
    '<ul style="margin:10px 0 14px 20px;font-size:12.5px;color:var(--txt)">'+itemsHtml+'</ul>'+
    '<div class="row" style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px">'+
    '<button class="tb" id="nlConfKeep">Conserver les pistes (ignorer)</button>'+
    '<button class="tb on" id="nlConfClean" style="background:#ef4444;border-color:#ef4444;color:#fff">'+
    '✂ Supprimer les pistes en conflit</button>'+
    '</div></div>';
  document.body.appendChild(m);
  const close=()=>m.remove();
  m.onclick=e=>{if(e.target===m)close();};
  const bKeep=document.getElementById("nlConfKeep");
  if(bKeep)bKeep.onclick=close;
  const bClean=document.getElementById("nlConfClean");
  if(bClean)bClean.onclick=()=>{
    close();
    const nb=pcbNettoyerPistesConflits(conflicts);
    hint("✂ "+nb+" piste(s) en conflit supprimée(s). Les pastilles sont prêtes pour le nouveau chevelu.");
  };
}

/* ==========================================================================
   VÉRIFICATION & INSPECTION DU PINOUT PCB (Distance pins, Boîtier, Brochage)
   ========================================================================== */

function pcbVerifierEtNotifierPinout(autoOuvrirSiErreur) {
  if (typeof pcbVerifierPinout !== "function") return null;
  const res = pcbVerifierPinout();
  const btn = document.getElementById("bCheckPinout");

  if (btn) {
    if (res.nbComposants === 0) {
      btn.innerHTML = "⚡ Pinout : en attente";
      btn.className = "tb";
      btn.title = "Aucun composant avec schéma ou netlist rattaché";
    } else if (res.conforme) {
      btn.innerHTML = "⚡ Pinout : Conforme ✓";
      btn.className = "tb on pcb-btn-pinout-ok";
      btn.title = res.resume + " — Cliquez pour inspecter le détail";
    } else {
      btn.innerHTML = "⚠️ Pinout : " + res.nbAnomalies + " anomalie(s)";
      btn.className = "tb on pcb-btn-pinout-warn";
      btn.title = res.resume + " — Cliquez pour inspecter et corriger";
    }
    btn.onclick = () => pcbOuvrirDialoguePinout(pcbVerifierPinout());
  }

  if (res.nbComposants > 0) {
    if (res.conforme) {
      hint("✓ Pinout vérifié : " + res.resume);
      pcbAfficherToastPinout(res);
    } else {
      hint("⚠️ Alerte Pinout PCB : " + res.resume);
      pcbAfficherToastPinout(res);
      if (autoOuvrirSiErreur) {
        pcbOuvrirDialoguePinout(res);
      }
    }
  }
  return res;
}

function pcbAfficherToastPinout(res) {
  if (!res || !res.nbComposants || typeof document === "undefined") return;
  let toast = document.getElementById("pcbPinoutToast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "pcbPinoutToast";
  }
  if (!document.body.contains(toast)) {
    document.body.appendChild(toast);
  }
  toast.className = "pcb-pinout-toast " + (res.conforme ? "ok" : "warn");

  const icon = res.conforme ? "✓" : "⚠️";
  const titre = res.conforme ? "Brochage, Pas & Dimensions validés" : "Incohérence Pinout / Boîtier détectée";
  
  toast.innerHTML = 
    '<div class="pcb-toast-icon">' + icon + '</div>' +
    '<div class="pcb-toast-content">' +
      '<div class="pcb-toast-title">' + titre + '</div>' +
      '<div class="pcb-toast-desc">' + esc(res.resume) + '</div>' +
    '</div>' +
    '<div class="pcb-toast-actions">' +
      '<button class="tb mini ' + (res.conforme ? '' : 'on') + '" id="pcbToastInspect">' + (res.conforme ? 'Détails' : 'Corriger / Inspecter') + '</button>' +
      '<button class="pnl-btn" id="pcbToastClose" title="Fermer">✕</button>' +
    '</div>';

  document.body.appendChild(toast);

  const close = () => toast.remove();
  const bClose = document.getElementById("pcbToastClose");
  if (bClose) bClose.onclick = close;

  const bInsp = document.getElementById("pcbToastInspect");
  if (bInsp) bInsp.onclick = () => {
    close();
    pcbOuvrirDialoguePinout(pcbVerifierPinout());
  };

  // Fermeture automatique après 7 secondes si conforme
  if (res.conforme) {
    setTimeout(() => {
      if (document.body.contains(toast)) toast.remove();
    }, 7000);
  }
}

/* Les composants du contrôle, rangés : fautifs, non placés, conformes. */
function pcbPinoutGroupes(res) {
  const L = (res && res.composants) || [];
  return {
    fautifs: L.filter(c => !c.conforme && c.statut !== "NON_PLACE" && !c.acquitte),
    acquittes: L.filter(c => c.acquitte),
    nonPlaces: L.filter(c => c.statut === "NON_PLACE"),
    conformes: L.filter(c => c.conforme)
  };
}
/* Le rapport texte des composants à corriger : ce qu'on colle dans un mail,
   un ticket ou une revue. Seuls les contrôles en échec et les broches
   critiques y figurent. */
function pcbRapportPinout(res) {
  const g = pcbPinoutGroupes(res);
  const out = ["RAPPORT PINOUT / BOÎTIER — " + (typeof pcbFile === "function" ? pcbFile("", "carte") : "carte"),
               new Date().toLocaleString("fr-FR"),
               g.fautifs.length + " composant(s) à corriger, " + g.nonPlaces.length + " non placé(s), " +
               g.conformes.length + " conforme(s)", ""];
  for (const c of g.fautifs) {
    out.push(c.ref + "  " + (c.value || "") + (c.pkg ? "  (" + c.pkg + ")" : "") + (c.mpn ? "  MPN " + c.mpn : ""));
    for (const [nom, k] of [["Pas", c.pitchCheck], ["Boîtier", c.spanCheck], ["Pastilles", c.pinCountCheck]])
      if (k && !k.ok) out.push("  - " + nom + " : " + k.msg);
    for (const p of (c.pins || []).filter(p => p.statut === "critique"))
      out.push("  - Broche " + p.pin + " (" + (p.schName || "—") + " / " + (p.pcbNet || "—") + ") : " + p.detail);
    out.push("");
  }
  if (g.nonPlaces.length) out.push("Non placés : " + g.nonPlaces.map(c => c.ref).join(", "));
  return out.join("\n").trim() + "\n";
}
/* Presse-papiers, avec le repli de l'ancien execCommand (page servie en http
   sur le réseau local : l'API moderne y est refusée). */
function pcbCopierTexte(txt, msg) {
  const repli = () => {
    const t = document.createElement("textarea");
    t.value = txt; t.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(t); t.select();
    try { document.execCommand("copy"); hint(msg); } catch (e) { hint("Copie impossible : " + e.message); }
    t.remove();
  };
  if (navigator.clipboard && window.isSecureContext)
    navigator.clipboard.writeText(txt).then(() => hint(msg), repli);
  else repli();
}
function pcbOuvrirDialoguePinout(res) {
  if (!res) res = (typeof pcbVerifierPinout === "function") ? pcbVerifierPinout() : null;
  if (!res || typeof document === "undefined") return;

  const oldModal = document.getElementById("pcbPinoutModal");
  if (oldModal) oldModal.remove();

  const m = document.createElement("div");
  m.id = "pcbPinoutModal";
  m.className = "modal";

  let cardsHtml = "";
  const carte = c => {
      const isOk = c.conforme;
      const isMissing = c.statut === "NON_PLACE";
      const badgeCls = isOk ? "ok" : (isMissing || c.acquitte ? "dim" : "warn");
      const badgeTxt = isOk ? "✓ Conforme" : (isMissing ? "⏳ Non placé" : c.acquitte ? "☑ Acquittée" : "⚠️ Incohérence");

      let pinsRows = "";
      if (c.pins && c.pins.length) {
        c.pins.forEach(p => {
          let stBadge = '<span class="pcb-pin-pill ok">✓ OK</span>';
          if (p.statut === "critique") {
            stBadge = '<span class="pcb-pin-pill crit">⚠️ ' + esc(p.detail) + '</span>';
          } else if (p.statut === "info") {
            stBadge = '<span class="pcb-pin-pill dim">Non raccordée</span>';
          }
          pinsRows +=
            '<tr>' +
              '<td style="text-align:center;font-weight:bold;color:#f0abfc">#' + esc(p.pin) + '</td>' +
              '<td style="font-family:var(--mono);font-weight:bold">' + esc(p.schName || "—") + '</td>' +
              '<td style="color:#60a5fa;font-family:var(--mono)">' + esc(p.pcbNet || "—") + '</td>' +
              '<td>' + stBadge + '</td>' +
            '</tr>';
        });
      }

      return '<div class="pcb-comp-card ' + (isOk ? 'ok' : 'warn') + '">' +
          '<div class="pcb-comp-head">' +
            '<div>' +
              '<span class="pcb-comp-ref">' + esc(c.ref) + '</span> ' +
              '<span class="pcb-comp-val">' + esc(c.value || "") + '</span> ' +
              (c.pkg ? '<span class="pcb-comp-pkg">(' + esc(c.pkg) + ')</span>' : '') +
              (c.mpn ? '<span class="pcb-comp-mpn">MPN: ' + esc(c.mpn) + '</span>' : '') +
            '</div>' +
            '<span class="pcb-comp-badge ' + badgeCls + '">' + badgeTxt + '</span>' +
          '</div>' +
          '<div class="pcb-comp-body">' +
            '<div class="pcb-geom-checks">' +
              // 1. Distance entre les pins (pitch)
              '<div class="pcb-geom-chip ' + (c.pitchCheck && c.pitchCheck.ok ? 'ok' : 'err') + '">' +
                '<span class="pcb-chip-icon">' + (c.pitchCheck && c.pitchCheck.ok ? '✓' : '❌') + '</span> ' +
                '<b>Distance pins (pitch) :</b> ' + esc(c.pitchCheck ? c.pitchCheck.msg : "—") +
              '</div>' +
              // 2. Taille du boîtier / écartement (span)
              '<div class="pcb-geom-chip ' + (c.spanCheck && c.spanCheck.ok ? 'ok' : 'err') + '">' +
                '<span class="pcb-chip-icon">' + (c.spanCheck && c.spanCheck.ok ? '✓' : '❌') + '</span> ' +
                '<b>Taille boîtier (span) :</b> ' + esc(c.spanCheck ? c.spanCheck.msg : "—") +
              '</div>' +
              // 3. Nombre de pastilles
              '<div class="pcb-geom-chip ' + (c.pinCountCheck && c.pinCountCheck.ok ? 'ok' : 'err') + '">' +
                '<span class="pcb-chip-icon">' + (c.pinCountCheck && c.pinCountCheck.ok ? '✓' : '❌') + '</span> ' +
                '<b>Nombre de pastilles :</b> ' + esc(c.pinCountCheck ? c.pinCountCheck.msg : "—") +
              '</div>' +
            '</div>' +
            (!isOk && !isMissing ? (
              '<div style="margin:8px 0 4px">' +
                '<button class="tb pcb-acquit-btn" data-acquit-ref="' + esc(c.ref) + '" data-acquit="' + (c.acquitte ? "0" : "1") + '" style="font-size:11px" ' +
                  'title="' + (c.acquitte ? 'Remettre ces anomalies dans l\'alerte' : 'Faux positif reconnu : ces anomalies sortent de l\'alerte, et reviennent si elles changent') + '">' +
                  (c.acquitte ? '↩ Ne plus acquitter' : '☑ Acquitter (faux positif)') +
                '</button>' +
              '</div>'
            ) : '') +
            (c.peutReposer ? (
              '<div style="margin:10px 0 6px">' +
                '<button class="tb on pcb-repose-btn" data-repose-ref="' + esc(c.ref) + '" style="background:#2563eb;border-color:#3b82f6;color:#fff;font-size:11px">' +
                  '🔧 Reposer l\'empreinte sur les cotes du boîtier (' + esc(c.pkg) + ')' +
                '</button>' +
              '</div>'
            ) : '') +
            (pinsRows ? (
              '<details style="margin-top:8px" ' + (isOk ? '' : 'open') + '>' +
                '<summary style="cursor:pointer;font-size:11px;color:var(--txt-dim);margin-bottom:6px">Détail des broches et raccordements (' + (c.pins ? c.pins.length : 0) + ' pastilles)</summary>' +
                '<table class="pcb-pin-table">' +
                  '<thead><tr><th style="width:36px;text-align:center">Pastille</th><th>Nom schéma</th><th>Net PCB</th><th>Diagnostic</th></tr></thead>' +
                  '<tbody>' + pinsRows + '</tbody>' +
                '</table>' +
              '</details>'
            ) : '') +
          '</div>' +
        '</div>';
  };
  if (!res.composants || !res.composants.length) {
    cardsHtml = '<div class="empty" style="padding:20px;text-align:center">Aucun composant à afficher. Importez une netlist ou chargez un schéma.</div>';
  } else {
    /* Trois groupes : ce qui est à corriger d'abord, ouvert ; les conformes
       repliés en bas, pour ne pas noyer les 14 fautifs sous 300 cartes vertes. */
    const g = pcbPinoutGroupes(res);
    const groupe = (titre, couleur, liste, ouvert) => liste.length ?
      '<details class="pcb-pinout-groupe"' + (ouvert ? ' open' : '') + ' style="margin-bottom:10px">' +
        '<summary style="cursor:pointer;font-weight:600;color:' + couleur + ';margin-bottom:8px">' +
          titre + ' (' + liste.length + ')</summary>' +
        liste.map(carte).join("") +
      '</details>' : '';
    cardsHtml =
      groupe("⚠️ À corriger", "#fbbf24", g.fautifs, true) +
      groupe("☑ Acquittées", "#9aa3b0", g.acquittes, false) +
      groupe("⏳ Non placés", "#9aa3b0", g.nonPlaces, !g.fautifs.length) +
      groupe("✓ Conformes", "#52c41a", g.conformes, false);
  }

  m.innerHTML =
    '<div class="box" style="max-width:760px;max-height:85vh;display:flex;flex-direction:column">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--border);padding-bottom:10px;margin-bottom:12px">' +
        '<div>' +
          '<h3 style="margin:0;display:flex;align-items:center;gap:8px;color:#67e8f9">' +
            '⚡ Inspection & Conformité du Pinout (Schéma ➔ PCB)' +
          '</h3>' +
          '<div style="color:var(--txt-dim);font-size:11.5px;margin-top:3px">' +
            'Contrôle automatique de la distance entre les pins (pitch), des dimensions du boîtier (span) et de l\'adéquation des pastilles.' +
          '</div>' +
        '</div>' +
        '<button class="pnl-btn" id="pcbModalClose">✕</button>' +
      '</div>' +
      '<div class="scroll" style="flex:1;overflow-y:auto;padding-right:4px">' +
        cardsHtml +
      '</div>' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:14px;border-top:1px solid var(--border);padding-top:10px">' +
        '<div style="font-size:11px;color:var(--txt-dim)">' +
          (res.conforme ? '<span style="color:#52c41a">✓ Tous les composants vérifiés sont conformes</span>' : '<span style="color:#fbbf24">⚠️ Corrigez les empreintes signalées pour garantir l\'assemblage</span>') +
        '</div>' +
        '<div style="display:flex;gap:6px">' +
          (res.conforme ? '' : '<button class="tb" id="pcbModalCopier" title="Copier dans le presse-papiers le rapport des composants à corriger">📋 Copier le rapport</button>') +
          '<button class="tb" id="pcbModalCloseBtn">Fermer</button>' +
        '</div>' +
      '</div>' +
    '</div>';

  document.body.appendChild(m);

  const close = () => m.remove();
  m.onclick = e => { if (e.target === m) close(); };
  const bX = document.getElementById("pcbModalClose");
  if (bX) bX.onclick = close;
  const bF = document.getElementById("pcbModalCloseBtn");
  if (bF) bF.onclick = close;
  const bC = document.getElementById("pcbModalCopier");
  if (bC) bC.onclick = () => pcbCopierTexte(pcbRapportPinout(res), "Rapport pinout copié (" + res.nbAnomalies + " composant(s) à corriger).");

  m.querySelectorAll(".pcb-acquit-btn").forEach(btn => {
    btn.onclick = () => {
      const ref = btn.getAttribute("data-acquit-ref"), oui = btn.getAttribute("data-acquit") === "1";
      if (!pcbAcquitterPinout(ref, oui)) return;
      hint(oui ? "Anomalies de " + ref + " acquittées : elles reviennent si elles changent." : "Anomalies de " + ref + " remises dans l'alerte.");
      pcbOuvrirDialoguePinout(pcbVerifierPinout());
      pcbVerifierEtNotifierPinout(false);
    };
  });
  // Câbler les boutons pour reposer l'empreinte automatique
  m.querySelectorAll(".pcb-repose-btn").forEach(btn => {
    btn.onclick = () => {
      const ref = btn.getAttribute("data-repose-ref");
      const fp = S.fps && S.fps.find(f => f.ref === ref);
      if (fp && typeof applyPkgGeom === "function") {
        push();
        applyPkgGeom(fp);
        touch();
        refreshPanels();
        draw();
        hint("Empreinte " + ref + " reposée sur son boîtier " + fp.pkg + " (Pas et dimensions ajustés).");
        // Re-vérifier et rafraîchir la boîte de dialogue
        const newRes = pcbVerifierPinout();
        pcbOuvrirDialoguePinout(newRes);
        if (typeof pcbVerifierEtNotifierPinout === "function") {
          pcbVerifierEtNotifierPinout(false);
        }
      }
    };
  });
}
function exportPng(){
  const save={scale:S.scale,ox:S.ox,oy:S.oy};
  const b=pcbCartouchePage()||S.board, pad=6, res=12;   // avec un cartouche : toute la page
  const W=Math.round((b.w+pad*2)*res), H=Math.round((b.h+pad*2)*res);
  const o=document.createElement("canvas");o.width=W;o.height=H;
  const c=o.getContext("2d");
  /* le miroir de la vue « dessous » tourne autour du centre de la carte :
     l'intervalle occupé à l'écran ne change pas, le cadrage non plus */
  S.scale=res;S.ox=(pad-b.x)*res;S.oy=(pad-b.y)*res;
  paint(c,1,W,H,true);
  S.scale=save.scale;S.ox=save.ox;S.oy=save.oy;
  o.toBlob(bl=>{
    if(!bl){alert("Export impossible : image trop grande.");return;}
    dl(bl,pcbFile(".png","carte.png"));
  });
  draw();
  hint("Vue exportée dans "+pcbFile(".png","carte.png")+
       " (couches visibles, orientation courante).");
}
function newDoc(){
  if((S.fps.length||S.tracks.length||S.vias.length||S.zones.length||S.drawings.length)&&!confirm("Repartir d'une carte vide ? Le travail en cours sera perdu."))return;
  push();
  S.zones.forEach(detachAuto);       // sinon les couches restaient « plan » sans zone, et la relecture recréait du cuivre plein
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.holes=[];S.drawings=[];S.drc=[];S.drcRun=false;S.drcExclus=[];S.drcExclues=[];S.drcGravites={};S.drcIgnores=0;S.hlNet=null;
  S.cuts=[];S.interdits=[];S.rf=normRf(null);   // découpes de zone, keep-out, ports RF : ceux de la carte d'avant
  S.pinoutAcquits={};S.pilotes={};S.anim3dEtiq=null;S.cartoucheInfo={};   // acquits, étiquettes 3D et cartouche : ceux d'une autre carte
  S.zoneDraft=S.edgeDraft=S.cutDraft=S.aplatDraft=S.silkDraft=S.meanderDraft=S.dessinDraft=S.bus=S.marquee=null;
  S.dpPairs=[];S.dp=null;   // les règles restent : elles décrivent un métier, pas une carte
  /* contraintes : celles des classes et la matrice restent (un métier),
     celles des nets et les groupes d'appariement partent avec la carte */
  S.contraintes=cmNorm({classes:S.contraintes&&S.contraintes.classes,
                        matrice:S.contraintes&&S.contraintes.matrice});   // schéma compris : il sera relu
  S.variantes={liste:[],active:""};
  if(typeof dfOublierCarte==="function")dfOublierCarte();   // cotes et détails des plans : la carte d'avant
  PCB_FICHIER="";
  clearSel();zoneCache.clear();touch();
  refreshPanels();draw();
  hint("Carte vide. Importez une netlist pour commencer.");
}
/* ---------- boîte d'import ---------- */
function openImport(){
  const m=document.createElement("div");
  m.className="modal";
  m.innerHTML='<div class="box"><h3>Importer une netlist</h3>'+
    '<p>Synchronisez directement la netlist depuis le schéma ouvert, collez le contenu du fichier <b>netlist.txt</b>, ou choisissez-le sur le disque. Les empreintes déjà posées gardent leur position ; les nouvelles sont créées à partir du catalogue d\'empreintes LIB.</p>'+
    '<div style="margin-bottom:12px;">'+
      '<button class="tb" id="nlSyncSch" style="width:100%;border-color:var(--yellow);color:var(--yellow);font-weight:600;padding:8px 12px;font-size:12.5px;">'+
        '🔄 Synchroniser directement depuis le schéma ouvert'+
      '</button>'+
    '</div>'+
    '<textarea id="nlTxt" placeholder="=== Composants ===&#10;    R1      10k        0603&#10;&#10;=== Feuille 1 — Principale ===&#10;NET &quot;+5V&quot;&#10;    U1.8&#10;    C1.1"></textarea>'+
    '<label style="display:flex;align-items:center;gap:7px;margin-top:9px;font-size:12px;color:var(--txt-dim)">'+
    '<input type="checkbox" id="nlDrop" style="accent-color:var(--blue)"> supprimer les empreintes absentes de la netlist</label>'+
    '<div class="row"><button class="tb" id="nlFile">Choisir un fichier…</button>'+
    '<button class="tb" id="nlCancel">Annuler</button>'+
    '<button class="tb on" id="nlOk">Importer</button></div></div>';
  document.body.appendChild(m);
  const close=()=>m.remove();
  m.onclick=e=>{if(e.target===m)close();};
  $("nlCancel").onclick=close;
  $("nlFile").onclick=()=>$("netIn").click();
  $("netIn").onchange=()=>{
    const f=$("netIn").files[0];
    if(!f)return;
    const r=new FileReader();
    r.onload=()=>{const t=$("nlTxt");if(t)t.value=String(r.result);};
    r.readAsText(f);
    $("netIn").value="";
  };
  const bSync=$("nlSyncSch");
  if(bSync){
    bSync.onclick=()=>{
      const schSess=(typeof sessLire==="function"?sessLire("schema"):null);
      let txt=(schSess&&schSess.etat&&schSess.etat.netlist)||"";
      if(!txt&&typeof S!=="undefined"&&S.schDoc&&typeof netlistText==="function"){
        try{txt=netlistText();}catch(_){}
      }
      if(!txt){
        alert("Aucune netlist trouvée dans la session active du schéma.\n\nOuvrez d'abord le schéma dans cet onglet ou ce projet pour exporter sa netlist.");
        return;
      }
      const t=$("nlTxt");
      if(t)t.value=txt;
      const drop=$("nlDrop")?$("nlDrop").checked:false;
      close();
      importNetlist(txt,drop);
      hint("Netlist synchronisée depuis le schéma ouvert avec succès.");
    };
  }
  $("nlOk").onclick=()=>{
    const txt=$("nlTxt").value;
    if(!txt.trim()){alert("Collez d'abord une netlist ou synchronisez depuis le schéma.");return;}
    const drop=$("nlDrop").checked;
    close();
    importNetlist(txt,drop);
  };
  $("nlTxt").focus();
}

/* ==========================================================================
   Câblage de l'interface
   ========================================================================== */
$("mSelect").onclick=()=>setMode("select");
$("mTrack").onclick=()=>setMode("track");
$("mVia").onclick=()=>setMode("via");
$("bCheminAuto").onclick=()=>cheminGeste();
$("bLarmes").onclick=()=>larmesPoser();
$("bLarmesRetirer").onclick=()=>larmesRetirer();
if($("mHole")) $("mHole").onclick=()=>setMode("hole");
$("mDiff").onclick=()=>setMode("dpair");
if($("mMeander")) $("mMeander").onclick=e=>{
  e.stopPropagation();
  setMode("meander");
  if(typeof meanderMenuToggle==="function")meanderMenuToggle();
};
/* Le bouton passe en mode zone et déplie ses options :
   rôle de la couche active, net du plan, deux façons de poser du cuivre. */
$("mZone").onclick=e=>{e.stopPropagation();setMode("zone");zoneMenuToggle();};
if($("mSilk")) $("mSilk").onclick=e=>{e.stopPropagation();setMode("silk");silkMenuToggle();};
$("mEdge").onclick=()=>setMode("edge");
$("mDecoupe").onclick=()=>setMode("decoupe");
$("mInterdit").onclick=()=>{setMode("interdit");S.interditKo=false;};
$("mOrigin").onclick=()=>setMode("origin");
$("mErase").onclick=()=>setMode("cut");
$("mMiter").onclick=()=>setMode("miter");
$("miterR").onchange=e=>{const v=parseFloat(e.target.value);miterR=Number.isFinite(v)?clamp(v,-100,100):1;e.target.value=miterR;};
if($("bAddFp")) $("bAddFp").onclick=()=>pcbOuvrirExplorateurLib();
if($("bFootprint")) $("bFootprint").onclick=()=>pcbOuvrirExplorateurLib();
$("bRot").onclick=rotateSel;
$("bFlip").onclick=flipSel;
$("bUnroute").onclick=unrouteSel;
$("bUnrouteTout").onclick=unrouteTout;
$("bUnrouteComp").onclick=unrouteComposant;
$("mDeroute").onclick=()=>setMode("deroute");
$("bCoudeArc").onclick=()=>setMode("miter");
$("bSatSel").onclick=()=>{
  const sel=new Set([...S.sel.fps].map(fpById).filter(f=>f&&padsOf(f).length===2));
  if(!sel.size){hint("Sélectionnez une ou plusieurs capas ou résistances (deux pattes), puis À côté de son circuit.");return;}
  const avant=serialize(), r=placerSatellites(sel);
  if(serialize()!==avant){pushSnap(avant);touch();refreshPanels();draw();}
  const n=r.decouplage+r.serie+r.chaine;
  hint(n?n+" composant(s) placé(s) contre la broche de leur circuit"+(r.sansPlace.length?" · sans place : "+r.sansPlace.join(", "):"")+". Ctrl+Z annule."
        :"Aucun circuit trouvé pour "+[...sel].map(f=>f.ref).join(", ")+" : il faut un circuit de 3 pattes ou plus sur le même net (alimentation pour une capa de découplage).");
};
function styletBouton(){
  let off=false;try{off=localStorage.getItem("cao.pcb.styletDoigt")==="0";}catch(_){}
  const b=$("bStylet");if(!b)return;
  b.classList.toggle("on",!off);
  b.textContent="Stylet : "+(off?"doigt = outils":"doigt = vue")+(STYLET_VU?" (stylet détecté)":"");
}
$("bStylet").onclick=()=>{
  let off=false;try{off=localStorage.getItem("cao.pcb.styletDoigt")==="0";localStorage.setItem("cao.pcb.styletDoigt",off?"1":"0");}catch(_){}
  styletBouton();
  hint(off?"Avec un stylet, le doigt déplace la vue.":"Le doigt garde tous les outils, même avec un stylet.");
};
styletBouton();
$("bDel").onclick=deleteSel;
$("bUndo").onclick=undo;
$("bUndoVue").onclick=undo;
$("bRedoVue").onclick=redo;
$("bRedo").onclick=redo;
$("bCopy").onclick=copySelPcb;
$("bPaste").onclick=pasteClipPcb;
$("bGrid").onclick=()=>setGrid(!S.showGrid);
$("selGrid").onchange=e=>setGridStep(e.target.value);
$("selJeu").onchange=e=>{const v=e.target.value;e.target.value="";if(v)couchesJeu(v);};
buildGridMenu();
$("bAvoid").onclick=()=>{
  S.avoid=!S.avoid;
  $("bAvoid").classList.toggle("on",S.avoid);
  if(typeof profilNoter==="function")profilNoter();
  if(S.route)updateRoute(S.mouse.x,S.mouse.y);
  draw();
  hint(S.avoid?"Anti-collision actif : le tracé se tient à la distance d'isolation.":
       "Anti-collision coupé : plus rien ne retient le tracé.");
};
$("bRats").onclick=()=>{S.show.rats=!S.show.rats;$("bRats").classList.toggle("on",S.show.rats);buildLayers();draw();};
$("bCartouche").onclick=()=>pcbCartoucheDialogue();
$("bView").onclick=()=>setFlip(!S.flip);
$("bContrast").onclick=()=>setContrast((S.contrast+1)%4);
$("bFaceOpp").onclick=()=>setFaceOpp((S.faceOpp+1)%3);
$("bFit").onclick=fit;
$("bImport").onclick=openImport;
if($("bEcoSync")) $("bEcoSync").onclick=()=>{ if(typeof pcbOuvrirFenetreEco==="function") pcbOuvrirFenetreEco(); };
$("bReglesCtl").onclick=()=>pcbReglesOuvrir();
$("bConnClasses").onclick=()=>pcbConnexionsOuvrir();
$("bDrc").onclick=()=>{
  const e=runDrc();
  S.listTab="drc";
  for(const [id,t] of [["tabNets","nets"],["tabComps","comps"],["tabDrc","drc"]])
    $(id).classList.toggle("on",t==="drc");
  buildList();draw();
  drcFenetre();             // 45-drc-gestion.js se charge après ce fichier
  const hard=e.filter(x=>!x.info).length;
  if(typeof reIsOpen==="function"&&reIsOpen())reSync();
  hint(hard?hard+" erreur(s) de règles détectée(s) : la fenêtre DRC les liste, ◀ ▶ pour les parcourir.":"Contrôle DRC : aucune erreur de règles.");
};
/* La fenêtre des règles. Elle a remplacé les panneaux « Règles de tracé » et
   « Paires différentielles » du dock : c'est désormais le seul endroit où une
   règle de conception s'écrit, et ce bouton est sa porte. */
$("bRules").onclick=()=>reOpen();
if($("bMfgCaps")) $("bMfgCaps").onclick=()=>reOpen("mfg");
$("bSave").onclick=saveJson;
/* Lancé par WEB_SUITE, « Enregistrer » écrit en local dans le projet et
   « Sauvegarder le projet » apparaît : c'est lui qui envoie sur GitHub
   (commun/projet-disque.js). */
if(typeof projdGithubBouton==="function")projdGithubBouton("bSaveGit",saveProjetGithub,"bSave");
$("bOpen").onclick=()=>$("fileIn").click();
$("fileIn").onchange=()=>{const f=$("fileIn").files[0];if(f)openFile(f);$("fileIn").value="";};
$("bPng").onclick=exportPng;
$("bFab").onclick=fabChoisir;
$("bJlc").onclick=exportJlcpcb;
$("bVerifBom").onclick=()=>vbFenetre();   // 43-verif-bom.js se charge après ce fichier
$("bStep").onclick=()=>stepChoisir();     // 44-export-step.js aussi
$("bStepImport").onclick=()=>stepImporterChoisir();
$("bAnim3d").onclick=()=>anim3dChoisir();   // 41-animation-3d.js se charge après ce fichier
$("bEclatee").onclick=()=>eclateeChoisir();
$("bVariantes").onclick=()=>pcbVarOuvrir();   // 26-variantes.js se charge après ce fichier
$("bNew").onclick=newDoc;
$("cuCount").onchange=()=>{
  // une couche qui disparaît : interne, ou le dessous quand on passe à une seule couche
  if(S.route)commitRoute();                // le tracé en cours compte dans la question
  if(S.dp)dpCommit();
  const n=+$("cuCount").value, old=S.cu, part=o=>n===1?o.l>=1:(o.l>Math.max(0,n-2)&&o.l<old-1);
  /* une couche interne qui disparaît rabat son cuivre sur une autre : courts-circuits ;
     à une seule couche, aucun via ne relie plus rien (normDoc les retire aussi) */
  const viasPerdus=n<2?S.vias.length:0;
  if(n<old&&(S.tracks.some(part)||S.zones.some(part)||viasPerdus)&&
     !confirm((S.tracks.some(part)||S.zones.some(part)?"Des pistes ou des plans sont sur une couche qui disparaît : ils seront rabattus sur une autre couche (courts-circuits possibles). ":"")+
              (viasPerdus?viasPerdus+" via(s) seront supprimés (une seule couche). ":"")+"Continuer ?")){
    $("cuCount").value=old;return;
  }
  push();if(n<2){S.vias=[];S.sel.vias.clear();}setCuCount(n);zoneCache.clear();   // avant setCuCount : il redessine
  hint("Empilage : "+n+" couche(s) de cuivre.");
};
$("bCouTout").onclick=()=>couchesToutes(true);
$("bCouRien").onclick=()=>couchesToutes(false);
$("bCouCuivre").onclick=()=>couchesToutes(false,true);
for(const [id,t] of [["tabNets","nets"],["tabComps","comps"],["tabDrc","drc"]])
  $(id).onclick=()=>{
    S.listTab=t;
    for(const [i2,t2] of [["tabNets","nets"],["tabComps","comps"],["tabDrc","drc"]])
      $(i2).classList.toggle("on",t2===t);
    if(typeof profilNoter==="function")profilNoter();
    buildList();
  };
$("onlyUnrouted").onchange=()=>{
  S.onlyUnrouted=$("onlyUnrouted").checked;
  if(typeof profilNoter==="function")profilNoter();
  buildList();
};

$("ciAbs").onclick=()=>coordMode("abs");
$("ciRel").onclick=()=>coordMode("rel");
$("ciPol").onclick=()=>coordMode("pol");
$("ciOk").onclick=coordApply;
for(const id of ["ciA","ciB"])
  $(id).addEventListener("keydown",e=>{
    if(e.key==="Enter"){e.preventDefault();coordApply();}
    else if(e.key==="Escape"){e.preventDefault();coordClose();draw();}
    else if(e.key==="Tab"&&id==="ciB"&&!e.shiftKey){e.preventDefault();$("ciA").focus();$("ciA").select();}
  });

/* glisser-déposer d'un fichier sur la carte */
["dragover","drop"].forEach(t=>
  document.addEventListener(t,e=>{
    e.preventDefault();
    if(t==="drop"&&e.dataTransfer.files[0])openFile(e.dataTransfer.files[0]);
  }));
document.addEventListener("pointerdown",e=>{
  const m=$("zoneMenu");
  if(m&&m.classList.contains("on")&&!m.contains(e.target)&&!$("mZone").contains(e.target))
    zoneMenuClose();
  const sm=$("silkMenu");
  if(sm&&sm.classList.contains("on")&&!sm.contains(e.target)&&!($("mSilk")&&$("mSilk").contains(e.target)))
    silkMenuClose();
  const mm=$("meanderMenu");
  if(mm&&mm.classList.contains("on")&&!mm.contains(e.target)&&!($("mMeander")&&$("mMeander").contains(e.target)))
    if(typeof meanderMenuClose==="function")meanderMenuClose();
});
document.addEventListener("keydown",e=>{
  if(e.key!=="Escape")return;
  const m=$("zoneMenu");
  if(m&&m.classList.contains("on")){zoneMenuClose();e.stopPropagation();}
  const sm=$("silkMenu");
  if(sm&&sm.classList.contains("on")){silkMenuClose();e.stopPropagation();}
  const mm=$("meanderMenu");
  if(mm&&mm.classList.contains("on")){if(typeof meanderMenuClose==="function")meanderMenuClose();e.stopPropagation();}
  const bsm=$("busSkewModal");
  if(bsm&&!bsm.hidden){if(typeof busSkewClose==="function")busSkewClose();e.stopPropagation();}
},true);
window.addEventListener("resize",()=>{
  zoneMenuClose();silkMenuClose();
  if(typeof meanderMenuClose==="function")meanderMenuClose();
  resize();
});
window.addEventListener("beforeunload",e=>{
  /* Changer d'outil met la carte en session : il n'y a rien à perdre, la
     question ne se pose plus. Elle reste posée pour une vraie fermeture. */
  if(sessQuitte())return;
  if(S.dirty){e.preventDefault();e.returnValue="";}
});
/* Sauvegarde automatique : un brouillon à côté de la carte du projet toutes
   les 30 s, tant qu'elle est modifiée (commun/projet-disque.js). Pas à la
   fermeture : une requête partie de pagehide est bornée à 64 Ko. */
if(typeof projdBrouillonTic==="function"&&!DRC_EXTERNE)
  setInterval(function(){projdBrouillonTic("pcb",S.dirty,docObj);},30000);

/* ==========================================================================
   Session d'onglet : le travail suit l'utilisateur d'un outil à l'autre
   Aller vérifier une valeur sur le schéma, ou chercher une référence, ne doit
   plus coûter le routage en cours. Le document, la vue et l'état « modifié »
   partent en session (commun/session.js) et reviennent tels quels ; l'état
   « modifié » compte autant que le reste, sans lui la garde de sortie
   laisserait fermer l'onglet sans un mot sur une carte jamais enregistrée.
   ========================================================================== */
/* Vrai quand la session d'onglet a rétabli la vue : 16-profil.js ne la
   contredit pas avec la vue enregistrée dans le profil, plus ancienne. */
/* Cross-probing vers le schéma : ce que « voir sur le schéma » doit y chercher.
   Une seule empreinte sélectionnée d'abord -- c'est le cas net, « ce R1
   précisément » --, et à défaut le net mis en évidence (S.hlNet), qui lui
   n'exige pas de sélection : cliquer une piste ou une ligne du panneau Nets
   suffit. Rien de sélectionné -> rien à sonder, et le clic sur « Éditeur
   schématique » reste la navigation simple d'avant. */
function pcbSonde(cible){
  if(cible!=="schema")return null;
  if(S.sel.fps.size===1){
    const fp=fpById([...S.sel.fps][0]);
    if(fp&&fp.ref)return {quoi:"ref",valeur:fp.ref};
  }
  if(S.hlNet)return {quoi:"net",valeur:S.hlNet};
  return null;
}
let PCB_REPRISE=false;
function sessionPcb(){
  const curProj=(typeof projNom==="function"?projNom():"");
  const repris=sessBrancher("pcb",()=>({
    doc:docObj(),
    sale:S.dirty,
    fichier:PCB_FICHIER,
    projet:(typeof projNom==="function"?projNom():""),
    vue:{scale:S.scale,ox:S.ox,oy:S.oy,flip:S.flip}
  }),pcbSonde);
  if(!repris)return false;
  /* Comme au schéma : une carte d'un autre projet ne revient pas, et, projet
     ouvert, une carte sans travail non enregistré laisse la place au fichier
     du dossier — sinon une carte vide mise de côté le masquerait. */
  const e=repris.etat||{};
  if(e.projet!==undefined&&e.projet!==curProj)return false;
  if(curProj&&!e.sale)return false;
  try{
    loadDoc(repris.etat.doc,true);       // normDoc() se charge de tout vérifier
  }catch(_){
    sessEffacer("pcb");
    hint("Reprise impossible : la carte mise de côté était illisible.");
    return false;
  }
  PCB_FICHIER=String(repris.etat.fichier||"");
  const v=repris.etat.vue||{};
  if(typeof v.flip==="boolean")setFlip(v.flip);   // le profil, appliqué avant, ne l'impose plus
  const cadree=Number.isFinite(+v.scale)&&+v.scale>0;
  if(cadree){
    S.scale=+v.scale;S.ox=+v.ox||0;S.oy=+v.oy||0;
  }
  setFlip(!!v.flip);
  S.dirty=!!repris.etat.sale;
  /* une carte déposée dans la session sans cadrage (par un autre outil)
     arrive sans vue : on la montre en entier plutôt que le coin de l'ancienne vue */
  if(cadree)draw();else fit();
  hint("Carte reprise dans l'état où vous l'aviez laissée en changeant d'outil"+
       (repris.etat.sale?" — pensez à l'enregistrer avant de fermer l'onglet.":"."));
  return true;
}

/* ==========================================================================
   Démarrage
   ========================================================================== */
function init(){
  if(typeof pcbChargerCatalogueEmpreintes === "function") pcbChargerCatalogueEmpreintes();
  setCuCount(2,true);
  $("cuCount").value="2";
  /* Pas de `reSync()` ici : la fenêtre des règles vit dans un fichier chargé
     APRÈS celui-ci, et son état (`RE`) n'existe pas encore quand `init()`
     s'exécute en pages séparées. Elle est fermée au démarrage, il n'y a donc
     rien à rafraîchir — `reOpen()` la remplira le jour où on l'ouvre. */
  buildLayers();buildTabs();
  setMode("select");setGrid(true);setContrast(1);setFlip(false);
  $("bRats").classList.add("on");
  $("bAvoid").classList.toggle("on",S.avoid);
  refreshPanels();
  resize();fit();
  /* En dernier : reprend la carte laissée dans l'onglet. Différé à « load » :
     loadDoc() s'appuie sur des fichiers chargés après celui-ci (groupes,
     liens…), absents à cet instant en pages séparées — la reprise levait et
     la session était effacée à chaque aller-retour avec le schéma. */
  if(DRC_EXTERNE)return;
  sessCibleAuChargement(function(){ PCB_REPRISE=sessionPcb(); pcbChargerProjet(); });
  setTimeout(() => {
    if (typeof pcbSyncSchema === "function") {
      pcbSyncSchema().then(() => {
        if (typeof pcbVerifierEtNotifierPinout === "function") pcbVerifierEtNotifierPinout(false);
        if (typeof pcbVerifierEtNotifierEco === "function") pcbVerifierEtNotifierEco(true);
      }).catch(() => {
        if (typeof pcbVerifierEtNotifierPinout === "function") pcbVerifierEtNotifierPinout(false);
        if (typeof pcbVerifierEtNotifierEco === "function") pcbVerifierEtNotifierEco(true);
      });
    } else {
      if (typeof pcbVerifierEtNotifierPinout === "function") pcbVerifierEtNotifierPinout(false);
      if (typeof pcbVerifierEtNotifierEco === "function") pcbVerifierEtNotifierEco(true);
    }
  }, 350);
}

/* Charge la carte depuis le dossier du projet, quand il y en a un.
   Trois précautions, et chacune répare un dégât possible :
     - la session d'onglet passe devant : elle porte le travail en cours, plus
       récent que le fichier ;
     - on ne remplace jamais un travail non enregistré ;
     - une seule fois, sinon chaque signal de changement de projet rechargerait
       la carte sous les doigts.
   Le rattachement du dossier est asynchrone (projet-disque.js le reprend au
   chargement) : d'où l'abonnement, en plus de l'appel depuis init(). */
let PCB_PROJET_LU=false;
let PCB_PROJET_P=null;     // la lecture en cours, pour qui doit l'attendre (export du schéma)
function pcbChargerProjet(){
  if(DRC_EXTERNE||PCB_PROJET_LU||PCB_REPRISE||S.dirty)return;
  if(typeof projdLie!=="function")return;
  /* Dossier retrouvé mais autorisation perdue : une demande sans geste de
     l'utilisateur échoue, et il n'y a pas de geste à offrir ici. On le dit. */
  if(!projdLie()){
    const a=(typeof projdAReconnecter==="function")?projdAReconnecter():"";
    if(a)hint("Dossier « "+a+" » à rouvrir : passez par l'accueil, la carte "
      +"en cours reste dans l'onglet.");
    return;
  }
  PCB_PROJET_LU=true;
  PCB_PROJET_P=projdDocLire("pcb").then(function(d){
    /* un brouillon plus récent que la carte (sauvegarde automatique d'une
       session fermée sans enregistrer) se propose, même sans carte */
    return projdBrouillonProposer("pcb","de la carte",function(){return S.dirty;}).then(function(b){return {d:d,b:b};});
  }).then(function(r){
    const d=r.b||r.d;
    if(!d)return;              // dossier sans carte : il n'y a rien à reprendre
    if(S.dirty)return;         // travail commencé pendant la lecture : on n'écrase pas
    loadDoc(d);
    if(r.b)S.dirty=true;       // un brouillon repris n'est pas enregistré
    draw();
    hint(r.b?"Brouillon repris : enregistrez pour le garder.":"Carte chargée depuis le dossier du projet.");
    /* La cible du cross-probing n'a pu être reprise au démarrage (18-reperage.js,
       juste après cette page) que si la session d'onglet avait déjà une carte :
       une carte lue APRÈS coup, comme ici, doit retenter une fois chargée. */
    if(typeof sessCibleAuChargement==="function")
      sessCibleAuChargement(pcbSonderCible);
    setTimeout(() => {
      if (typeof pcbSyncSchema === "function") {
        pcbSyncSchema().then(() => {
          if (typeof pcbVerifierEtNotifierPinout === "function") pcbVerifierEtNotifierPinout(false);
        }).catch(() => {
          if (typeof pcbVerifierEtNotifierPinout === "function") pcbVerifierEtNotifierPinout(false);
        });
      } else if (typeof pcbVerifierEtNotifierPinout === "function") {
        pcbVerifierEtNotifierPinout(false);
      }
    }, 350);
  }).catch(function(e){
    PCB_PROJET_LU=false;       // un échec ne doit pas condamner les essais suivants
    hint("Carte du projet illisible : "+e.message);
  });
}
try{ projSurChangement(pcbChargerProjet); }catch(_){}

// Écoute des mises à jour de pinout issues de l'éditeur schématique
try {
  if (typeof BroadcastChannel === "function") {
    const bcPinout = new BroadcastChannel("cao.probe.v1");
    bcPinout.addEventListener("message", ev => {
      const m = ev && ev.data;
      if (m && m.type === "pinout_update") {
        if (typeof S !== "undefined" && S.schDoc) {
          const sch = S.schDoc;
          const pages = Array.isArray(sch.pages) ? sch.pages : [sch];
          pages.forEach(p => {
            const comps = Array.isArray(p.comps) ? p.comps : (Array.isArray(p.components) ? p.components : []);
            for (const c of comps) {
              if (c && c.ref === m.ref) {
                c.pinout = m.pinout;
                c.pinoutVerified = true;
                if (m.mpn) c.mpn = m.mpn;
                if (m.pkg) c.pkg = m.pkg;
              }
            }
          });
        }
        if (typeof pcbVerifierEtNotifierPinout === "function") {
          pcbVerifierEtNotifierPinout(false);
        }
      }
    });
  }
} catch (_) {}

/* Le boîtier d'une ligne du catalogue, sous le nom de son fichier d'empreinte.
   L'EMPREINTE ASSOCIÉE D'ABORD (« lib/empreinte/0402.json » → « 0402 ») :
   c'est elle que Gestion LIB a choisie. Le « Package type » ne vient qu'à
   défaut — il porte des variantes de catalogue (« 0402C », « SOT23-3 ») qui ne
   désignent aucun fichier, et un 0402 lu par lui devenait une puce générique
   au pas de 2,4 mm. « None », « xx » ou « - » ne désignent rien non plus. */
function pcbPkgDepuisCatalogue(item) {
  if (!item) return "";
  for (const col of ["Empreinte PCB", "Fichier", "Nom", "Package type"]) {
    const nom = String(item[col] || "").trim()
      .replace(/^.*[\\\/]/, "").replace(/\.json$/i, "").trim();
    if (nom && !/^(none|xx|n\/?a|-+)$/i.test(nom)) return nom;
  }
  return "";
}

function pcbPlacerEmpreinteDepuisLib(item) {
  if (!item) return;
  const p = String(item["Reference designator Prefix"] || "U").trim().toUpperCase() || "U";
  const val = String(item["Value"] || "").trim();
  const cleanPkg = pcbPkgDepuisCatalogue(item) || "SOIC-8";
  const pkg = cleanPkg;

  // Trouver un repère libre U1, U2, etc.
  const used = new Set(S.fps.map(f => f.ref));
  const newRef = freeFpRef(p + "1", used);

  // Estimer le nombre de broches
  /* les puces et SOT d'abord ; ensuite seul le nombre après un tiret compte (« SOIC-8 ») :
     « 0402 » donnait 402 pastilles, « TO-220 » 220 */
  let pins = 8;
  // le dernier « -n » entier (« SOT-23-5 » : 5 ; « QFN-32-1EP » : 32), puces non ancrées (« 0402C », « R_0603_… »)
  const mPins = cleanPkg.match(/-(\d+)(?![0-9A-Za-z])(?!.*-\d+(?![0-9A-Za-z]))/);
  if (/(^|[^0-9])(0201|0402|0603|0805|1206|1210|2010|2512)(?!\d)/.test(cleanPkg)) {
    pins = 2;
  } else if (/SOT-?23(?!-\d)/i.test(cleanPkg)) {
    pins = 3;
  } else if (/(^|[^A-Z])TO-?(220|92|126|247|263|252)(?!\d)/i.test(cleanPkg)) {
    pins = 3;
  } else if (mPins && +mPins[1] > 0 && +mPins[1] <= 1024) {
    pins = +mPins[1];
  }

  // Créer l'empreinte avec le moteur géométrique
  const fp = mkFp(newRef, val, cleanPkg, pins);

  // Appliquer la définition réelle depuis la bibliothèque ou le cache
  if (typeof pcbAppliquerEmpreinteLib === "function") {
    const res = pcbAppliquerEmpreinteLib(fp, cleanPkg);
    if (res && typeof res.then === "function") {
      res.then(() => { touch(); refreshPanels(); draw(); });
    }
  } else if (typeof fpLibGet === "function") {
    const def = fpLibGet(cleanPkg) || fpLibGet(pkg);
    if (def) fpApplyDef(fp, def);
  }

  // Stocker les métadonnées de composant réel si disponibles
  if (item["MPN"] || item["Part Number"]) fp.mpn = item["MPN"] || item["Part Number"];
  if (item["Description"]) fp.description = item["Description"];
  if (item["Modèle Simulation"] || item["SPICE"]) fp.spice = item["Modèle Simulation"] || item["SPICE"];
  if (item["Manufacturer"] || item["Fabricant"]) fp.manufacturer = item["Manufacturer"] || item["Fabricant"];

  // Positionner au centre de la vue ou de la carte, ou sous la souris si active
  let posX = snapX(S.mouse && S.mouse.x ? S.mouse.x : 0);
  let posY = snapY(S.mouse && S.mouse.y ? S.mouse.y : 0);

  if (!posX && !posY) {
    if (S.board && Array.isArray(S.board.pts) && S.board.pts.length > 0) {
      let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
      for (const pt of S.board.pts) {
        minX = Math.min(minX, pt.x); maxX = Math.max(maxX, pt.x);
        minY = Math.min(minY, pt.y); maxY = Math.max(maxY, pt.y);
      }
      posX = snapX((minX + maxX) / 2);
      posY = snapY((minY + maxY) / 2);
    } else {
      posX = 50; posY = 40;
    }
  }

  fp.x = posX;
  fp.y = posY;
  const libre = fpPlaceLibre([fp]);
  if (!libre) {
    hint("Empreinte " + fp.ref + " non posée : aucune place libre sur la carte. Faites de la place, ou coupez l'anti-collision pour forcer.");
    return;
  }
  fp.x = r3(fp.x + libre.dx);
  fp.y = r3(fp.y + libre.dy);

  push();
  S.fps.push(fp);
  clearSel();
  S.sel.fps.add(fp.id);
  touch();
  refreshPanels();
  draw();

  hint("Empreinte " + fp.ref + " (" + (fp.pkg || cleanPkg) + ") posée sur la carte · R pour pivoter, glissez pour déplacer.");
}

function pcbChangerEmpreinteSelectionnee(fp) {
  if (!fp && typeof S !== "undefined" && S.sel && S.sel.fps && S.sel.fps.size === 1) {
    const id = Array.from(S.sel.fps)[0];
    fp = S.fps.find(f => f.id === id);
  }
  if (!fp) {
    hint("Veuillez d'abord sélectionner une empreinte sur la carte.");
    return;
  }
  const fnOuvrir = (typeof window !== "undefined" && typeof window.explorateurLibOuvrir === "function") ? window.explorateurLibOuvrir : (typeof explorateurLibOuvrir === "function" ? explorateurLibOuvrir : null);
  if (!fnOuvrir) return;
  fnOuvrir({
    mode: "pcb",
    title: "Réaffecter l'empreinte de " + fp.ref,
    subtitle: "Sélectionnez une nouvelle empreinte réelle pour " + fp.ref + " (" + (fp.pkg || "") + ")",
    actionLabel: "✔ Affecter à " + fp.ref,
    onSelect: async (item) => {
      const cleanPkg = pcbPkgDepuisCatalogue(item);
      if (!cleanPkg) return;
      push();
      fp.pkg = cleanPkg;
      if (item["MPN"] || item["Part Number"]) fp.mpn = item["MPN"] || item["Part Number"];
      if (item["Description"]) fp.description = item["Description"];
      if (item["Modèle Simulation"] || item["SPICE"]) fp.spice = item["Modèle Simulation"] || item["SPICE"];
      if (typeof pcbAppliquerEmpreinteLib === "function") {
        const res = pcbAppliquerEmpreinteLib(fp, cleanPkg);
        if (res && typeof res.then === "function") await res;
      } else {
        applyPkgGeom(fp);
      }
      touch();
      refreshPanels();
      draw();
      hint("Empreinte de " + fp.ref + " mise à jour sur " + cleanPkg + ".");
    }
  });
}

function pcbOuvrirExplorateurLib() {
  if (typeof explorateurLibOuvrir !== "function") return;
  explorateurLibOuvrir({
    mode: "pcb",
    onSelect: (item) => {
      pcbPlacerEmpreinteDepuisLib(item);
    }
  });
}

if (typeof window !== "undefined") {
  window.pcbChangerEmpreinteSelectionnee = pcbChangerEmpreinteSelectionnee;
}

init();
