/* Le script de l'accueil (index.html), sorti de la page : la CSP du serveur (script-src 'self') refuse les scripts en ligne. */
"use strict";
/* ==========================================================================
   La liste des utilisateurs
   Le module commun (commun/profils.js) sait déjà lire, écrire et synchroniser
   un profil ; il ne connaît de l'accueil que ceci : c'est ici qu'on choisit
   qui travaille, qu'on ajoute quelqu'un et qu'on efface ses préférences. Les
   éditeurs, eux, n'ont qu'un bouton pour en changer.
   ========================================================================== */
function uQuand(t){
  if(!t) return "";
  try{ return new Date(t).toLocaleDateString("fr-FR"); }catch(_){ return ""; }
}
function uRendreListe(){
  const box = document.getElementById("uList"), courant = profNom();
  box.innerHTML = profListe().map(n =>
    '<button data-nom="' + esc(n) + '"' + (n === courant ? ' class="on"' : '') + '>' +
    '<span class="ck">' + (n === courant ? "✓" : "") + '</span>' + esc(n) +
    '</button>').join("");
  box.querySelectorAll("[data-nom]").forEach(function(b){
    b.onclick = function(){ profChoisir(b.dataset.nom); uRendre(); };
  });
}
function uRendreInfo(){
  const etat = profEtat();
  let txt = "Panneaux, réglages d'affichage et derniers documents de <b>" +
            esc(etat.nom) + "</b> — ";
  if(etat.serveur === true)
    txt += "enregistrés dans <code>" + esc(etat.fichier) + "</code>.";
  else if(etat.enLigne)
    txt += "en attente du serveur ; pour l'instant dans ce navigateur seulement.";
  else
    txt += "gardés dans ce navigateur : ouverte en double-clic, une page ne peut " +
           "rien écrire sur le disque. Lancez <code>demarrer_WEB_CAO</code> " +
           "pour que le fichier suive.";
  document.getElementById("uInfo").innerHTML = txt;
}
function uRendreRecents(){
  const outils = [["schema", "Schéma"], ["pcb", "PCB"]];
  let h = "";
  for(const [cle, titre] of outils){
    const r = profRecents(cle);
    if(!r.length) continue;
    h += "<div><em>" + titre + "</em> " + r.slice(0, 4).map(function(e){
      const q = uQuand(e.t);
      return "<b>" + esc(e.nom) + "</b>" + (q ? " (" + q + ")" : "");
    }).join(" · ") + "</div>";
  }
  document.getElementById("uRec").innerHTML = h;
}
function uRendre(){ uRendreListe(); uRendreInfo(); uRendreRecents(); }

/* ==========================================================================
   Le projet en cours
   Un projet, c'est un nom — « carte PIR » — et les deux éditeurs en dérivent
   le leur : « carte PIR-SCH » pour le schéma, « carte PIR-PCB » pour la
   carte. Le nom vit dans localStorage (commun/projet.js) et non dans la
   session : un projet ne meurt pas à la fermeture de l'onglet.
   ========================================================================== */
/* ==========================================================================
   Refonte Gestion de Projet : Nouveau projet & Ouvrir un projet existant
   ========================================================================== */
let PROJ_PARENT_HANDLE = null; // DirectoryHandle sélectionné pour un nouveau projet
/* Lancé par WEB_SUITE : la racine des projets (PROJETS/CAO), seul endroit
   où l'on crée et ouvre un projet -- c'est le dossier envoyé sur GitHub. */
let PROJ_SUITE_RACINE = "";
let PROJ_RACINE_SERVEUR = "";        // première racine de /api/projets, pour l'aperçu

// Gestion des onglets : Nouveau Projet vs Ouvrir un projet
const tabNouveau = document.getElementById("pTabNouveau");
const tabOuvrir = document.getElementById("pTabOuvrir");
const panelNouveau = document.getElementById("pPanelNouveau");
const panelOuvrir = document.getElementById("pPanelOuvrir");

function pBasculerOnglet(nouveau) {
  if(nouveau) {
    tabNouveau.classList.add("active");
    tabOuvrir.classList.remove("active");
    panelNouveau.hidden = false;
    panelOuvrir.hidden = true;
  } else {
    tabOuvrir.classList.add("active");
    tabNouveau.classList.remove("active");
    panelOuvrir.hidden = false;
    panelNouveau.hidden = true;
  }
}
tabNouveau.onclick = function() { pBasculerOnglet(true); };
tabOuvrir.onclick = function() { pBasculerOnglet(false); };

// Aperçu dynamique pour la création d'un nouveau projet
const inNomNouveau = document.getElementById("pNomNouveau");
const inChemNouveau = document.getElementById("pCheminNouveau");
const elPrevDossier = document.getElementById("pPrevDossier");
const elPrevSch = document.getElementById("pPrevSch");
const elPrevPcb = document.getElementById("pPrevPcb");

function pMajApercuNouveau() {
  const nom = (inNomNouveau && inNomNouveau.value.trim()) || "NouveauProjet";
  // la racine du serveur, pas un « D:\projets » inventé (faux sous Linux, faux ailleurs)
  let chem = PROJ_SUITE_RACINE || (inChemNouveau && inChemNouveau.value.trim()) || PROJ_RACINE_SERVEUR;
  if(chem && !chem.endsWith("\\") && !chem.endsWith("/")) {
    chem += (chem.includes("\\") ? "\\" : "/");
  }
  if(elPrevDossier) elPrevDossier.textContent = chem + nom + (chem.includes("\\") ? "\\" : "/");
  if(elPrevSch) elPrevSch.textContent = nom + "-SCH.json";
  if(elPrevPcb) elPrevPcb.textContent = nom + "-PCB.json";
}
if(inNomNouveau) inNomNouveau.addEventListener("input", pMajApercuNouveau);
if(inChemNouveau) inChemNouveau.addEventListener("input", function() {
  PROJ_PARENT_HANDLE = null; // Saisie manuelle invalide le handle parent précédent
  pMajApercuNouveau();
});

// Bouton Parcourir le support pour nouveau projet
const bParcourirNouveau = document.getElementById("pBtnParcourirNouveau");
if(bParcourirNouveau) {
  bParcourirNouveau.onclick = async function() {
    if(projdSelecteurDispo()) {
      try {
        const handle = await window.showDirectoryPicker({ mode: "readwrite", id: "cao-projet-parent" });
        if(handle && handle.name) {
          PROJ_PARENT_HANDLE = handle;
          if(inChemNouveau) inChemNouveau.value = handle.name;
          pMajApercuNouveau();
          pDosMsg("Dossier parent « <b>" + esc(handle.name) + "</b> » sélectionné sur le support.");
        }
      } catch(err) {
        if(err.name !== "AbortError") pDosMsg(esc(err.message), true);
      }
    } else {
      if(inChemNouveau) inChemNouveau.focus();
      pDosMsg("Ce navigateur n'a pas de sélecteur de dossier natif. Saisissez le chemin du dossier parent ci-dessus.", true);
    }
  };
}

// Clics sur suggestions d'emplacements
document.querySelectorAll(".btn-sugg").forEach(function(b) {
  b.onclick = function() {
    if(inChemNouveau) inChemNouveau.value = b.dataset.chemin;
    PROJ_PARENT_HANDLE = null;
    pMajApercuNouveau();
  };
});

// Créer le nouveau projet
const bCreerNouveau = document.getElementById("pBtnCreerNouveau");
if(bCreerNouveau) {
  bCreerNouveau.onclick = function() {
    const brutNom = inNomNouveau ? inNomNouveau.value.trim() : "";
    if(!brutNom) {
      if(inNomNouveau) inNomNouveau.focus();
      return;
    }
    const nom = projNomValide(brutNom);
    if(!nom) {
      alert("Nom de projet refusé :\n\n" +
            "Évitez les caractères \\ / : * ? \" < > | et les points en début ou fin de nom (max 60 caractères).");
      if(inNomNouveau) inNomNouveau.focus();
      return;
    }

    pDosMsg("Création du projet « " + esc(nom) + " »…");
    pCreer(nom)
      .then(function(etat) {
        if(etat === null) { pDosRendre(); return; }
        if(inNomNouveau) inNomNouveau.value = "";
        if(etat === "virtuel") {
          // Aucun moyen d'accès disque
          projOuvrir(nom);
          pRendre();
          pDosMsg("Projet virtuel « <b>" + esc(nom) + "</b> » créé en mémoire (aucun dossier rattaché).", true);
          return;
        }
        pDosFait(etat);
      })
      .catch(function(e) { pDosMsg(esc(e.message), true); });
  };
}
/* Crée le projet par le premier moyen d'accès disponible. Rend l'état du projet,
   null si l'utilisateur renonce au sélecteur, "virtuel" s'il n'y a aucun accès disque. */
function pCreer(nom) {
  // Lancé par WEB_SUITE : toujours dans PROJETS, jamais ailleurs
  if(typeof projdSuite === "function" && projdSuite())
    return projdCreerServeur(nom, { chemin: nom });
  // Si on a un dossier parent sélectionné via File System Access
  if(PROJ_PARENT_HANDLE && typeof projdCreerDansParent === "function")
    return projdCreerDansParent(PROJ_PARENT_HANDLE, nom);
  return projdServeurDispo().then(function(dispo) {
    // Sinon si serveur disponible
    if(dispo) {
      const chemBrut = inChemNouveau ? inChemNouveau.value.trim() : "";
      const destChemin = chemBrut ? (chemBrut.replace(/[\\/]+$/, "") + "/" + nom) : nom;
      return projdCreerServeur(nom, { chemin: destChemin });
    }
    // Sinon via sélecteur direct
    if(projdSelecteurDispo())
      return projdChoisirDossier(true, nom).catch(function(e) {
        if(e && e.name === "AbortError") return null;
        throw e;
      });
    return "virtuel";
  });
}
if(inNomNouveau) {
  inNomNouveau.addEventListener("keydown", function(e) {
    if(e.key === "Enter") {
      const b = document.getElementById("pBtnCreerNouveau");
      if(b) b.click();
    }
  });
}

/* ---------- Projet KiCad (commun/kicad.js) ----------
   L'import crée un projet puis y écrit le schéma et la carte convertis ; l'export
   lit les documents enregistrés et télécharge le dossier KiCad en .zip. Chaque
   écart de conversion est listé : rien ne se perd en silence. */
function pKicadRapport(titre, lignes) {
  pDosMsg(esc(titre) + (lignes.length
    ? "<details open style='margin-top:6px;'><summary>" + lignes.length + " écart(s) de conversion</summary><ul style='margin:4px 0 0 18px;'>" +
      lignes.map(function(l) { return "<li>" + esc(l) + "</li>"; }).join("") + "</ul></details>"
    : " : aucun écart."));
}
// jamais d'écrasement : un nom déjà dans la LIB garde sa définition (si_absent → 409)
async function pKicadVersLib(imp) {
  if(!(await projdServeurDispo())) return ["LIB : serveur absent, symboles et empreintes non ajoutés"];
  let neufs = 0, deja = 0;
  const ennuis = [];
  async function envoyer(type, nom, data) {
    try { await projdApi("PUT", "/api/lib/fichier", null, { type: type, nom: nom + ".json", data: data, si_absent: true }); neufs++; }
    catch(e) { if(e.code === 409) deja++; else ennuis.push("LIB : " + nom + " non ajouté (" + e.message + ")"); }
  }
  for(const e of imp.empreintes) await envoyer("pcb", e.name, e);
  for(const s of imp.symboles) await envoyer("schematique", s.id, s);
  return ["LIB : " + neufs + " ajouté(s), " + deja + " déjà présent(s) gardé(s) tels quels"].concat(ennuis);
}
async function pImporterKicad(fichier) {
  pDosMsg("Lecture de « " + esc(fichier.name) + " »…");
  try {
    if(fichier.size > 512 * 1024 * 1024) throw new Error("archive de plus de 512 Mo : refusée");
    const imp = await KICAD.importer(await fichier.arrayBuffer());
    const nom = projNomValide((inNomNouveau && inNomNouveau.value.trim()) || imp.nom);
    if(!nom) throw new Error("Nom de projet refusé (« " + imp.nom + " ») : donnez-en un au champ 1.");
    pDosMsg("Création du projet « " + esc(nom) + " »…");
    const etat = await pCreer(nom);
    if(etat === null) { pDosRendre(); return; }
    if(etat === "virtuel") throw new Error("Aucun dossier accessible pour enregistrer le projet importé.");
    // le sélecteur et le dossier parent peuvent tomber sur un projet existant : on ne remplace rien
    const d = projdDocuments();
    if((d.schema && d.schema.present) || (d.pcb && d.pcb.present)) {
      pDosFait(etat);
      throw new Error("Le dossier « " + projdChemin() + " » contient déjà un schéma ou une carte : import annulé, rien n'a été remplacé.");
    }
    try {
      if(imp.pcb) await projdDocEcrire("pcb", imp.pcb);
      if(imp.schema) await projdDocEcrire("schema", imp.schema);
    } catch(e) {
      pDosFait(etat);
      throw new Error("Projet « " + nom + " » créé dans « " + projdChemin() + " » mais incomplet (" + e.message + ") : supprimez-le ou réimportez sous un autre nom.");
    }
    const lib = document.getElementById("pKicadLib").checked ? await pKicadVersLib(imp) : [];
    if(inNomNouveau) inNomNouveau.value = "";
    pDosFait(etat);
    pKicadRapport("Projet KiCad importé dans « " + nom + " »", imp.rapport.concat(lib));
  } catch(e) {
    pDosMsg(esc(e.message), true);
  }
}
async function pExporterKicad() {
  pDosMsg("Export KiCad : lecture du projet…");
  try {
    const docs = await Promise.all([projdDocLire("schema"), projdDocLire("pcb")]);
    const ex = KICAD.exporter({ nom: projNom() || projdChemin().split(/[\\/]/).pop(), schema: docs[0], pcb: docs[1] });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(zipBlob(ex.fichiers));
    a.download = ex.nom + "-kicad.zip";
    a.click();
    setTimeout(function() { URL.revokeObjectURL(a.href); }, 10000);
    pKicadRapport("Projet exporté vers KiCad (" + ex.nom + "-kicad.zip, documents tels qu'enregistrés)",
      ex.rapport.concat(docs[1] ? ["dans KiCad : remplir les zones (touche B) puis lancer le DRC"] : []));
  } catch(e) {
    pDosMsg(esc(e.message), true);
  }
}
const inKicad = document.getElementById("pKicadFichier");
document.getElementById("pBtnKicadImport").onclick = function() { inKicad.value = ""; inKicad.click(); };
inKicad.onchange = function() { if(inKicad.files[0]) pImporterKicad(inKicad.files[0]); };
document.getElementById("pBtnKicadExport").onclick = pExporterKicad;

// Ouvrir un projet existant : Choisir le dossier sur le support
function pChoisirDossierExistant() {
  const rouvrir = projdAReconnecter();
  if(rouvrir) {
    pDosMsg("Réouverture de « " + esc(rouvrir) + " »…");
    projdReconnecter().then(pDosFait).catch(function(e) { pDosMsg(esc(e.message), true); });
    return;
  }

  if(!projdSelecteurDispo()) {
    const champ = document.getElementById("pCheminExistant");
    if(champ && champ.value.trim()) {
      pDosOuvrir(champ.value.trim());
    } else if(champ) {
      champ.focus();
      pDosMsg("Saisissez le chemin du dossier sur le support ci-dessous.", true);
    }
    return;
  }

  pDosMsg("En attente de la sélection du dossier…");
  projdChoisirDossier(function(d) {
    if(d.vide) return true;
    return confirm("« " + d.nom + " » ne contient pas de projet.cao.json, mais contient " + d.noms.length + " élément(s).\n\n" +
                   "Voulez-vous l'initialiser comme nouveau projet nommé « " + d.nom + " » ?");
  }).then(pDosFait).catch(function(e) {
    if(e && e.name === "AbortError") { pDosRendre(); return; }
    pDosMsg(esc(e.message), true);
  });
}

const bChoisirSupport = document.getElementById("pBtnChoisirSupport");
if(bChoisirSupport) bChoisirSupport.onclick = pChoisirDossierExistant;
const zDropDossier = document.getElementById("pZoneChoisirDossier");
if(zDropDossier) {
  zDropDossier.onclick = function(e) {
    if(e.target && e.target.id === "pBtnChoisirSupport") return;
    pChoisirDossierExistant();
  };
}

// Saisie directe d'un chemin de dossier existant
function pOuvrirCheminManuel() {
  const champ = document.getElementById("pCheminExistant");
  const val = champ ? champ.value.trim() : "";
  if(!val) {
    if(champ) champ.focus();
    return;
  }
  pDosOuvrir(val);
}
const bOuvrirChemin = document.getElementById("pBtnOuvrirChemin");
if(bOuvrirChemin) bOuvrirChemin.onclick = pOuvrirCheminManuel;
const inChemExistant = document.getElementById("pCheminExistant");
if(inChemExistant) {
  inChemExistant.addEventListener("keydown", function(e) {
    if(e.key === "Enter") pOuvrirCheminManuel();
  });
}

// Fermer le projet
const bFermer = document.getElementById("pBtnFermer");
if(bFermer) {
  bFermer.onclick = function() {
    const nom = projNom() || projdChemin();
    projFermer();
    projdDetacher();
    pRendre();
    pDosRendre();
    pDosMsg("Projet « " + esc(nom) + " » fermé. Vos fichiers restent intacts sur le support.");
  };
}

// Détacher le dossier
const bDetacher = document.getElementById("pBtnDetacher");
if(bDetacher) {
  bDetacher.onclick = function() {
    if(!confirm("Détacher le dossier du projet ?\n\n" +
                 "Rien n'est supprimé : les fichiers restent sur le disque, c'est le lien avec ce dossier qui se défait.\n\n" +
                 "Le projet sera aussi refermé : le travail non enregistré du schéma et du PCB dans cet onglet sera perdu. " +
                 "Enregistrez-le d'abord (Annuler, puis Ctrl+S dans chaque éditeur)."))
      return;
    // un projet sans dossier n'existe qu'en mémoire : on le referme, comme le fait la reprise au chargement
    projFermer();
    projdDetacher();
    pRendre();
    pDosRendre();
    pDosMsg("Dossier détaché, projet refermé. Vos fichiers restent intacts sur le support.");
  };
}

function pDosMsg(txt, ennui) {
  const el = document.getElementById("pDosEtat");
  if(!el) return;
  el.innerHTML = ennui ? "<i style='color:var(--red);'>" + txt + "</i>" : "<span style='color:var(--txt);'>" + txt + "</span>";
}

function pDosDocs() {
  const d = projdDocuments();
  return [["schema", "Schéma"], ["pcb", "PCB"], ["ipc2581", "IPC-2581"]].map(function(x) {
    const e = d[x[0]];
    return "<span>" + x[1] + " : " + (e.present ? esc(e.fichier) : "<i>absent</i>") + "</span>";
  }).join("");
}

function pDosFait(etat) {
  pRendre();
  pDosRendre();
  const nom = projNom() || projdChemin();
  if(etat && etat.neuf) {
    pDosMsg("Nouveau projet <b>" + esc(nom) + "</b> initialisé avec succès dans <b>" + esc(projdChemin()) + "</b>.");
    return;
  }
  const d = projdDocuments();
  const quoi = [];
  if(d.schema && d.schema.present) quoi.push("le schéma");
  if(d.pcb && d.pcb.present) quoi.push("la carte PCB");
  if(d.ipc2581 && d.ipc2581.present) quoi.push("le modèle IPC-2581");
  pDosMsg("Projet <b>" + esc(nom) + "</b> ouvert depuis <b>" + esc(projdChemin()) + "</b>" +
          (quoi.length ? " (" + quoi.join(", ") + " chargés)" : ""));
}

function pDosOuvrir(ou, racine) {
  pDosMsg("Ouverture de " + esc(ou) + "…");
  projdOuvrirServeur(ou, racine).then(pDosFait).catch(function(e) {
    pDosMsg(esc(e.message), true);
  });
}

function pRendre() {
  const nom = projNom();
  const etat = projdEtat();
  const d = projdDocuments();
  const actif = !!(nom || etat.chemin);

  const cardActif = document.getElementById("pProjetActifCard");
  const msgAucun = document.getElementById("pAucunProjet");
  const badgeActif = document.getElementById("pBadgeActif");

  if(cardActif && msgAucun) {
    cardActif.hidden = !actif;
    msgAucun.hidden = actif;
  }

  if(badgeActif) {
    badgeActif.innerHTML = actif
      ? '<span class="badge-lib badge-local" style="font-size:11px;">🟢 ' + esc(nom || etat.chemin) + '</span>'
      : '<span class="badge-lib" style="background:#1c1e22; border:1px solid #3a3e46; color:var(--txt-dim); font-size:11px;">⚪ Aucun projet</span>';
  }

  if(actif) {
    const elNom = document.getElementById("pActifNom");
    const elRev = document.getElementById("pActifRev");
    const elChem = document.getElementById("pActifChemin");
    if(elNom) elNom.textContent = nom || (etat.chemin ? etat.chemin.split(/[\\/]/).pop() : "Projet");
    if(elRev) elRev.textContent = "REV " + projdRevision();
    if(elChem) elChem.textContent = etat.chemin || (nom ? "[Mémoire locale : " + nom + "]" : "Non rattaché");

    const elDocSch = document.getElementById("pDocSch");
    const elDocPcb = document.getElementById("pDocPcb");
    const elDocIpc = document.getElementById("pDocIpc");

    // chaque document : son fichier, puis l'heure de sa dernière sauvegarde
    const doc = function(e, vide){
      if(!(e && e.present)) return '<span style="color:var(--txt-dim); font-style:italic;">' + vide + '</span>';
      return '<span style="color:var(--green);">✓ ' + esc(e.fichier) + '</span>' +
        (e.modifie ? '<div class="p-doc-quand">enregistré ' + esc(projdQuand(e.modifie)) + '</div>' : '');
    };
    if(elDocSch) elDocSch.innerHTML = doc(d.schema, "non créé");
    if(elDocPcb) elDocPcb.innerHTML = doc(d.pcb, "non créé");
    if(elDocIpc) elDocIpc.innerHTML = doc(d.ipc2581, "absent");

    const elSauve = document.getElementById("pActifSauve");
    if(elSauve) {
      const t = projdDerniereSauvegarde(), g = projdDernierEnvoi();
      elSauve.innerHTML =
        '<span>💾 Dernière sauvegarde : <b>' + (t ? esc(projdQuand(t)) : "aucune") + '</b></span>' +
        (g ? '<span title="Envoi fait depuis ce navigateur">☁ Envoyé sur GitHub : <b>' + esc(projdQuand(g)) + '</b></span>' : '');
    }
  }
}

// Les projets que le serveur trouve dans ses racines : un clic les ouvre.
function pRendreServeur(projets) {
  const bloc = document.getElementById("pBlocServeur");
  const box = document.getElementById("pListeServeur");
  if(!bloc || !box) return;
  bloc.hidden = !projets.length;
  box.innerHTML = projets.map(function(p, i) {
    return '<div class="p-recent-item" data-i="' + i + '">' +
      '<div class="p-rec-info">' +
        '<div style="font-weight:600; font-size:13px; color:var(--txt);">📁 ' + esc(p.nom) + '</div>' +
        '<div style="font-size:11px; font-family:var(--mono); color:var(--txt-dim);" class="truncate">' + esc(p.chemin) + '</div>' +
      '</div>' +
      '<div class="p-rec-actions">' +
        '<span style="font-size:11px; color:var(--txt-dim); font-family:var(--mono);" title="Dernière sauvegarde">' + (p.t ? "💾 " + esc(projdQuand(p.t)) : "") + '</span>' +
        '<button type="button" class="btn-sm" style="color:var(--blue); font-weight:600;">Ouvrir →</button>' +
      '</div>' +
    '</div>';
  }).join("");
  box.querySelectorAll(".p-recent-item").forEach(function(el) {
    const p = projets[+el.dataset.i];
    el.onclick = function() { pDosOuvrir(p.chemin, p.racine); };
  });
}

function pDosRendre() {
  const e = projdEtat();
  const rouvrir = projdAReconnecter();

  // Mettre à jour les suggestions d'emplacements selon le serveur
  const elSugg = document.getElementById("pSuggEmplacements");
  projdServeurDispo().then(function(dispo) {
    if(!dispo) return;
    projdListerServeur().then(function(r) {
      pRendreServeur(r && r.projets || []);
      if(!elSugg || !r || !r.racines) return;
      let html = '<span style="font-size:11px; color:var(--txt-dim);">Emplacements rapides :</span>';
      r.racines.forEach(function(rac) {
        const nomCourt = rac.split(/[\\/]/).filter(Boolean).pop() || rac;
        html += '<button type="button" class="btn-sugg" data-chemin="' + esc(rac) + '">📁 ' + esc(nomCourt) + '</button>';
      });
      elSugg.innerHTML = html;
      elSugg.querySelectorAll(".btn-sugg").forEach(function(b) {
        b.onclick = function() {
          if(inChemNouveau) inChemNouveau.value = b.dataset.chemin;
          PROJ_PARENT_HANDLE = null;
          pMajApercuNouveau();
        };
      });
    }).catch(function(_) {});
  });

  pRendre();
}

/* Un autre onglet peut changer de projet : on suit sans recharger. */
projSurChangement(function(){ pRendre(); pDosRendre(); });
/* De retour sur l'accueil après une sauvegarde dans un éditeur : on relit le
   dossier, pour que l'heure de la dernière sauvegarde soit la bonne. */
document.addEventListener("visibilitychange", function(){
  if(document.visibilityState !== "visible") return;
  if(projdLie()) projdRafraichir().catch(function(){});
  else pDosRendre();
});
/* Lancé par WEB_SUITE : seuls les projets de PROJETS (téléchargé depuis
   GitHub par le lanceur) s'ouvrent et se créent ici. Les dossiers choisis
   dans le navigateur ou tapés à la main disparaissent : ce qui y serait
   enregistré ne partirait jamais sur GitHub. */
function pAppliquerSuite() {
  if(typeof projdSuiteDispo !== "function") return;
  projdSuiteDispo().then(function(suite) {
    if(!suite) return;
    const info = document.getElementById("pSuiteInfo");
    if(info) info.hidden = false;
    const det = document.getElementById("pSuiteDetail");
    if(det && PROJD_GH && !PROJD_GH.disponible && PROJD_GH.detail) {
      det.textContent = PROJD_GH.detail;
      det.hidden = false;
    }
    ["pBlocCheminNouveau", "pZoneChoisirDossier", "pBlocCheminExistant"].forEach(function(id) {
      const el = document.getElementById(id);
      if(el) el.style.display = "none";
    });
    const intro = document.getElementById("pOuvrirIntro");
    if(intro) intro.textContent = "Projets du dossier PROJETS (synchronisé avec GitHub par WEB·SUITE) :";
    PROJ_PARENT_HANDLE = null;
    /* Un dossier du navigateur repris de la dernière fois n'est pas dans
       PROJETS : on le détache (rien n'est effacé). */
    const horsProjets = function() {
      if(projdEtat().mode !== "dossier") return;
      projdDetacher();
      pDosMsg("Lancé par WEB·SUITE : le dossier ouvert la dernière fois n'est pas dans PROJETS, il a été détaché (rien n'est effacé).", true);
    };
    horsProjets();
    projSurChangement(horsProjets);   // la reprise du dossier peut finir après
    projdListerServeur().then(function(r) {
      PROJ_SUITE_RACINE = (r && r.racines && r.racines[0]) || "";
      pMajApercuNouveau();
      // aucun projet ouvert : on montre d'abord les projets en cours
      if(!projNom() && r && r.projets && r.projets.length) pBasculerOnglet(false);
    }).catch(function(_) {});
  });
}

pMajApercuNouveau();
if(typeof projdListerServeur === "function" && location.protocol !== "file:")
  projdListerServeur().then(function(r) {
    PROJ_RACINE_SERVEUR = (r && r.racines && r.racines[0]) || "";
    pMajApercuNouveau();
  }).catch(function(_) {});
pRendre();
pAppliquerSuite();
/* La reprise du dossier est asynchrone : projet-disque.js s'en occupe au
   chargement, et prévient par projSignaler() une fois le fichier lu. */
pDosRendre();

document.getElementById("uAdd").onclick = function(){
  const champ = document.getElementById("uNom");
  const nom = champ.value;
  if(!nom.trim()) { champ.focus(); return; }
  if(!profCreer(nom)){
    alert("Nom refusé : ce nom devient un nom de fichier.\n\n" +
          "Évitez \\ / : * ? \" < > | et le point en début ou en fin, " +
          "et tenez-vous en à 40 caractères.");
    return;
  }
  champ.value = "";
  uRendre();
};
document.getElementById("uNom").addEventListener("keydown", function(e){
  if(e.key === "Enter") document.getElementById("uAdd").click();
});
document.getElementById("uDel").onclick = function(){
  const nom = profNom();
  if(profListe().length < 2){
    alert("« " + nom + " » est le seul utilisateur : il en faut bien un.\n\n" +
          "Ajoutez-en un autre d'abord.");
    return;
  }
  if(!confirm("Effacer les préférences de « " + nom + " » ?\n\n" +
              "Panneaux, réglages d'affichage et derniers documents seront " +
              "perdus. Les schémas et les cartes, eux, sont des fichiers à " +
              "part : ils ne sont pas touchés."))
    return;
  profSupprimer(nom);
  uRendre();
};
/* Le fichier de profil arrive après coup, quand le serveur répond : la liste
   et le nom du fichier se remettent à jour tout seuls. */
profSurChangement(uRendre);
profSurListe(uRendre);
uRendre();

/* ==========================================================================
   Bibliothèque centrale (LIB)
   Permet d'indiquer le chemin du dossier de la LIB (local ou réseau)
   et de synchroniser les composants et empreintes.
   ========================================================================== */
let LIB_CONFIG = null;

function libMsg(txt, ennui){
  const el = document.getElementById("libMsg");
  if(!el) return;
  el.innerHTML = ennui ? "<i style='color:var(--red);'>" + esc(txt) + "</i>" : "<span style='color:var(--txt);'>" + txt + "</span>";
}

function libRendreEtat(cfg){
  LIB_CONFIG = cfg;
  const elCur = document.getElementById("libCur");
  const elBadge = document.getElementById("libBadge");
  if(!elCur) return;

  if(!cfg){
    elCur.innerHTML = "<i>Serveur non connecté. Lancez <code>demarrer_WEB_CAO</code> pour gérer la bibliothèque centrale.</i>";
    if(elBadge) elBadge.innerHTML = '<span class="badge-lib" style="background:#3a2020;color:#f87171;border:1px solid #7f1d1d;">Déconnecté</span>';
    return;
  }

  // Badge d'état
  if(elBadge){
    if(cfg.est_defaut){
      elBadge.innerHTML = '<span class="badge-lib badge-defaut">Dépôt (par défaut)</span>';
    } else {
      elBadge.innerHTML = '<span class="badge-lib badge-local">Dossier personnalisé</span>';
    }
  }

  // Statistiques du contenu
  const st = cfg.statistiques || {};
  const statsHtml = [
    '<span class="badge-stat"><b>' + (st.composants || 0) + '</b> composant(s)</span>',
    '<span class="badge-stat"><b>' + (st.pcb || 0) + '</b> empreinte(s) PCB</span>',
    '<span class="badge-stat"><b>' + (st.schematique || 0) + '</b> symbole(s)</span>',
    '<span class="badge-stat"><b>' + (st.simulation || 0) + '</b> modèle(s) SPICE</span>'
  ].join(" ");

  let detailChemin = "Dossier actif : <b>" + esc(cfg.chemin) + "</b>";
  if(cfg.est_defaut) detailChemin += " <i>(inclus dans le dépôt CAO)</i>";
  if(!cfg.existe) detailChemin += " <b style='color:var(--red);'>[Dossier introuvable]</b>";

  elCur.innerHTML = detailChemin + "<br><div style='margin-top:6px; display:flex; flex-wrap:wrap; gap:6px;'>" + statsHtml + "</div>";

  /* Écoute réseau : le serveur refuse de déplacer ou de modifier la
     bibliothèque (voir _lib_garde dans web_cao). On le dit d'avance plutôt
     que de laisser l'utilisateur buter sur un 403 après avoir tapé un chemin.
     `modifiable` absent (ancien serveur) : on laisse faire, comme avant. */
  const verrou = cfg.modifiable === false;
  ["libChem", "libAppliquer", "libParcourir", "libDefaut", "libInitVide"].forEach(function(id){
    const el = document.getElementById(id);
    if(el) el.disabled = verrou;
  });
  if(cfg.suite){
    /* Lancé par WEB_SUITE : la LIB est PROJETS/LIB_CAO, et chaque
       enregistrement de la Gestion LIB part sur GitHub avec les projets. */
    const ligne = document.getElementById("libChem");
    if(ligne && ligne.parentNode) ligne.parentNode.style.display = "none";
    const init = document.getElementById("libInitVide");
    if(init && init.closest) { const l = init.closest("div"); if(l) l.style.display = "none"; }
    libMsg("☁ Lancé par WEB·SUITE : la bibliothèque est celle de <b>PROJETS/LIB_CAO</b>. " +
           "Dans la Gestion LIB, chaque enregistrement (catalogue, empreinte, symbole) y est écrit puis envoyé sur GitHub.");
  } else if(verrou){
    libMsg("🔒 Bibliothèque en lecture seule : ce serveur écoute sur le réseau. " +
           "Relancez-le avec <code>--local</code> (ou par double-clic) pour changer de dossier ou modifier la bibliothèque.");
  }

  // Remplir le champ si vide et chemin personnalisé
  const champ = document.getElementById("libChem");
  if(champ && !champ.value.trim() && !cfg.est_defaut){
    champ.value = cfg.chemin;
  }
}

async function libChargerConfig(){
  try {
    const res = await fetch("/api/lib/config");
    if(res.ok){
      const data = await res.json();
      libRendreEtat(data);
    } else {
      libRendreEtat(null);
    }
  } catch(_) {
    libRendreEtat(null);
  }
}

async function libAppliquer(nouveauChemin, initialiser){
  libMsg("Configuration en cours…");
  try {
    const res = await fetch("/api/lib/config", {
      method: "POST",
      headers: Object.assign({ "Content-Type": "application/json" }, ENTETE_WEB),
      body: JSON.stringify({ chemin: nouveauChemin, initialiser: !!initialiser })
    });
    const data = await res.json();
    if(!res.ok){
      throw new Error(data.detail || ("Erreur " + res.status));
    }
    // la réponse du POST ne dit ni si le dossier existe ni ce qu'il contient : on relit l'état
    await libChargerConfig();
    libMsg("✓ " + esc(data.message || "Bibliothèque mise à jour avec succès."));
  } catch(err) {
    libMsg(err.message, true);
  }
}

async function libParcourir(){
  if(typeof window.showDirectoryPicker === "function"){
    try {
      const handle = await window.showDirectoryPicker();
      if(handle && handle.name){
        const champ = document.getElementById("libChem");
        if(champ){
          if(!champ.value || champ.value === handle.name){
            champ.value = handle.name;
          }
          libMsg("Dossier « " + esc(handle.name) + " » sélectionné. S'il s'agit d'un lecteur ou dossier local, vous pouvez aussi taper ou coller son chemin absolu (ex: D:\\CAO\\LIB), puis cliquer sur « Appliquer ».");
        }
      }
    } catch(err) {
      if(err.name !== "AbortError") libMsg(err.message, true);
    }
  } else {
    alert("Sélection par explorateur non supportée par ce navigateur. Vous pouvez saisir ou coller directement le chemin complet du dossier (ex: D:\\CAO\\LIB).");
  }
}

const bLibAppliquer = document.getElementById("libAppliquer");
if(bLibAppliquer){
  bLibAppliquer.onclick = function(){
    const champ = document.getElementById("libChem");
    const val = (champ && champ.value) ? champ.value.trim() : "";
    const initVide = document.getElementById("libInitVide") ? document.getElementById("libInitVide").checked : true;
    if(!val){
      if(champ) champ.focus();
      return;
    }
    libAppliquer(val, initVide);
  };
}

const bLibDefaut = document.getElementById("libDefaut");
if(bLibDefaut){
  bLibDefaut.onclick = function(){
    if(confirm("Revenir au dossier de bibliothèque par défaut inclus dans le dépôt CAO ?")){
      const champ = document.getElementById("libChem");
      if(champ) champ.value = "";
      libAppliquer("", false);
    }
  };
}

const bLibParcourir = document.getElementById("libParcourir");
if(bLibParcourir){
  bLibParcourir.onclick = libParcourir;
}

const inLibChem = document.getElementById("libChem");
if(inLibChem){
  inLibChem.addEventListener("keydown", function(e){
    if(e.key === "Enter") document.getElementById("libAppliquer").click();
  });
}

libChargerConfig();

/* ==========================================================================
   Mode tactile
   ========================================================================== */
const chkTactile = document.getElementById("chkModeTactile");
if(chkTactile){
  chkTactile.checked = tactileEstActif();
  chkTactile.onchange = function(){
    tactileDefinir(chkTactile.checked);
  };
}
tactileInitialiser({outil: "accueil", hud: false});
