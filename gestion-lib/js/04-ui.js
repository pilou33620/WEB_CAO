"use strict";
/* =============================================================================
   Gestion LIB — 04-ui.js
   Contrôleur d'interface utilisateur, gestion des événements et liaisons
   ============================================================================= */

let pcbRendererMain = null;
let schRendererMain = null;

function initApp() {
  // Instanciation des moteurs de rendu de l'inspecteur
  const cvPcb = document.getElementById("canvasPcbInsp");
  const cvSch = document.getElementById("canvasSchInsp");
  if (cvPcb) pcbRendererMain = new PcbRenderer(cvPcb);
  if (cvSch) schRendererMain = new SymboleRenderer(cvSch);

  // Écouteurs de la barre de recherche & filtres
  const inpSearch = document.getElementById("searchComp");
  if (inpSearch) {
    inpSearch.addEventListener("input", () => {
      LIB_STATE.filtres.recherche = inpSearch.value;
      rafraichirTable();
    });
  }

  const selPrefix = document.getElementById("filterPrefix");
  if (selPrefix) {
    selPrefix.addEventListener("change", () => {
      LIB_STATE.filtres.prefix = selPrefix.value;
      rafraichirTable();
    });
  }

  const selStatut = document.getElementById("filterStatut");
  if (selStatut) {
    selStatut.addEventListener("change", () => {
      LIB_STATE.filtres.statut = selStatut.value;
      rafraichirTable();
    });
  }

  // Écouteurs de recherche pour les galeries
  const inpSearchPcb = document.getElementById("searchPcb");
  if (inpSearchPcb) {
    inpSearchPcb.addEventListener("input", () => {
      LIB_GAL_STATE.pcb.query = inpSearchPcb.value;
      LIB_GAL_STATE.pcb.page = 1;
      rafraichirGaleriePcb();
    });
  }

  const inpSearchSch = document.getElementById("searchSch");
  if (inpSearchSch) {
    inpSearchSch.addEventListener("input", () => {
      LIB_GAL_STATE.sch.query = inpSearchSch.value;
      LIB_GAL_STATE.sch.page = 1;
      rafraichirGalerieSch();
    });
  }

  const inpSearchSim = document.getElementById("searchSim");
  if (inpSearchSim) {
    inpSearchSim.addEventListener("input", () => {
      LIB_GAL_STATE.sim.query = inpSearchSim.value;
      LIB_GAL_STATE.sim.page = 1;
      rafraichirGalerieSim();
    });
  }

  // Onglets
  document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const tab = btn.getAttribute("data-tab");
      basculerOnglet(tab);
    });
  });

  // Boutons d'action principaux
  const bSave = document.getElementById("bSave");
  if (bSave) bSave.addEventListener("click", actionEnregistrer);

  const bAuto = document.getElementById("bAutoAssoc");
  if (bAuto) bAuto.addEventListener("click", actionAutoAssocier);

  const bRetour = document.getElementById("bRetourListe");
  if (bRetour) bRetour.addEventListener("click", () => document.body.classList.remove("lib-fiche"));

  const bExport = document.getElementById("bExportCsv");
  if (bExport) bExport.addEventListener("click", () => telechargerCsv());

  /* Lancé par WEB_SUITE, « Enregistrer » écrit dans PROJETS/LIB_CAO puis
     envoie sur GitHub (01-donnees.js, libSuiteNoter) : c'est la seule
     sauvegarde, le téléchargement du CSV disparaît. */
  if (typeof projdSuiteDispo === "function") projdSuiteDispo().then(suite => {
    if (!suite) return;
    if (bExport) bExport.style.display = "none";
    if (bSave) {
      bSave.textContent = LIB_STATE.sale ? "💾 Enregistrer (LIB + GitHub) *" : "💾 Enregistré (LIB + GitHub)";
      bSave.title = "Lancé par WEB_SUITE, seule sauvegarde : écrit le catalogue dans PROJETS/LIB_CAO, puis l'envoie sur GitHub (Ctrl+S)";
    }
  });

  /* Ctrl+S : l'éditeur d'empreinte ou de symbole s'il est ouvert, le
     catalogue sinon (la roulette tactile passe aussi par là). */
  // catalogue modifié et pas enregistré : le navigateur demande avant de quitter
  window.addEventListener("beforeunload", e => {
    if (LIB_STATE.sale) { e.preventDefault(); e.returnValue = ""; }
  });
  window.addEventListener("keydown", e => {
    if (!((e.ctrlKey || e.metaKey) && !e.altKey && String(e.key).toLowerCase() === "s")) return;
    e.preventDefault();
    if (typeof EDITEUR_LIB !== "undefined" && EDITEUR_LIB.actif && typeof editeurEnregistrer === "function")
      editeurEnregistrer();
    else
      actionEnregistrer();
  });

  const bNouveau = document.getElementById("bNewComp");
  if (bNouveau) bNouveau.addEventListener("click", ouvrirModaleNouveauComposant);

  const bNewPcb = document.getElementById("bNewPcb");
  if (bNewPcb) bNewPcb.addEventListener("click", () => creerNouvelleEmpreintePcb());

  const bNewSch = document.getElementById("bNewSch");
  if (bNewSch) bNewSch.addEventListener("click", () => creerNouveauSymboleSch());

  const bCols = document.getElementById("bReglerColonnes");
  if (bCols) bCols.addEventListener("click", () => ouvrirModaleColonnes());

  // Double-clic sur les aperçus de l'inspecteur pour ouvrir l'éditeur
  if (cvPcb && cvPcb.parentElement) {
    cvPcb.parentElement.style.cursor = "pointer";
    cvPcb.parentElement.title = "Double-cliquez pour éditer l'empreinte PCB";
    cvPcb.parentElement.addEventListener("dblclick", () => {
      const nom = document.getElementById("inspPcbName")?.textContent?.trim();
      if (nom && nom !== "Non associée" && nom !== "—") {
        ouvrirEditeurPcb(nom);
      }
    });
  }
  if (cvSch && cvSch.parentElement) {
    cvSch.parentElement.style.cursor = "pointer";
    cvSch.parentElement.title = "Double-cliquez pour éditer le symbole schématique";
    cvSch.parentElement.addEventListener("dblclick", () => {
      const nom = document.getElementById("inspSchName")?.textContent?.trim();
      if (nom && nom !== "Non associé" && nom !== "—") {
        ouvrirEditeurSch(nom);
      }
    });
  }

  // Fermeture des modales avec la touche Echap
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      fermerModaleNouveauComposant();
      fermerModaleColonnes();
      // L'éditeur annule d'abord le trait en cours, puis la sélection (05-editeur-lib.js) ; ensuite seulement Échap le ferme.
      const ed = window.EDITEUR_LIB;
      if (!(ed && ed.actif && (ed.ligneEnCours || ed.selectionIndex >= 0))) fermerEditeurLib();
    }
  });

  // Chargement initial des données
  afficherToast("Chargement de la bibliothèque...", "info");
  chargerDonneesBibliotheque().then(res => {
    if (LIB_STATE.lectureSeule) afficherToast(`${res.total} composants lus en secours (le serveur n'a pas répondu) : lecture seule, rechargez la page pour modifier`, "error");
    else afficherToast(`${res.total} composants chargés avec succès`, "success");
    remplirFiltresPrefixes();
    rafraichirTout();
    // Gestion des paramètres d'URL (liaison directe depuis Schématique ou PCB)
    try {
      const params = new URLSearchParams(window.location.search);
      const paramComp = params.get("comp");
      const paramTab = params.get("tab");
      const paramNom = params.get("nom");
      if (paramComp) {
        LIB_STATE.filtres.recherche = paramComp;
        const sInput = document.getElementById("searchComp");
        if (sInput) sInput.value = paramComp;
        rafraichirTable();
        const found = LIB_STATE.composants.find(c =>
          (c["Part Name"] || "").toLowerCase() === paramComp.toLowerCase() ||
          (c["Part Number "] || c["Part Number"] || "").toLowerCase() === paramComp.toLowerCase()
        );
        if (found) {
          selectionnerComposant(found._id);
        } else if (LIB_STATE.composants.length > 0) {
          selectionnerComposant(LIB_STATE.composants[0]._id);
        }
      } else if (paramTab) {
        basculerOnglet(paramTab);
        if (paramNom) {
          if (paramTab === "pcb" && typeof ouvrirEditeurPcb === "function") {
            ouvrirEditeurPcb(paramNom);
          } else if (paramTab === "schematique" && typeof ouvrirEditeurSch === "function") {
            ouvrirEditeurSch(paramNom);
          }
        }
      } else if (LIB_STATE.composants.length > 0) {
        selectionnerComposant(LIB_STATE.composants[0]._id);
      }
    } catch (_) {
      if (LIB_STATE.composants.length > 0) {
        selectionnerComposant(LIB_STATE.composants[0]._id);
      }
    }
    // ?importer_lcsc= : après le chargement, sinon l'import vérifiait les doublons sur un catalogue vide
    if (typeof verifierUrlImportJlc === "function") verifierUrlImportJlc();
  }).catch(err => {
    afficherToast("Erreur de chargement : " + err.message, "error");
  });
}

function basculerOnglet(tabName) {
  document.querySelectorAll(".tab-btn").forEach(b => {
    b.classList.toggle("active", b.getAttribute("data-tab") === tabName);
  });

  document.getElementById("viewComposants").hidden = (tabName !== "composants");
  document.getElementById("viewPcb").hidden = (tabName !== "pcb");
  document.getElementById("viewSch").hidden = (tabName !== "schematique");
  document.getElementById("viewSim").hidden = (tabName !== "simulation");

  // Masquer l'inspecteur latéral dans les onglets galeries pour donner plus d'espace
  const insp = document.getElementById("inspectorPanel");
  if (insp) {
    insp.classList.toggle("collapsed", tabName !== "composants");
  }

  if (tabName === "composants") rafraichirTable();
  else if (tabName === "pcb") rafraichirGaleriePcb();
  else if (tabName === "schematique") rafraichirGalerieSch();
  else if (tabName === "simulation") rafraichirGalerieSim();
}

function remplirFiltresPrefixes() {
  const sel = document.getElementById("filterPrefix");
  if (!sel) return;
  const prefixes = new Set();
  for (const c of LIB_STATE.composants) {
    const p = (c["Reference designator Prefix"] || "").trim().toUpperCase();
    if (p) prefixes.add(p);
  }
  const tries = Array.from(prefixes).sort();
  sel.innerHTML = '<option value="TOUS">Tous les préfixes (R, C, U...)</option>';
  for (const p of tries) {
    const opt = document.createElement("option");
    opt.value = p;
    opt.textContent = `${p} (${LIB_STATE.composants.filter(c => (c["Reference designator Prefix"]||"").trim().toUpperCase() === p).length})`;
    sel.appendChild(opt);
  }
  // Reconstruire la liste ne doit pas faire oublier le filtre en cours : sans
  // cela, l'affichage revenait à « Tous » alors que la table restait filtrée.
  const actuel = LIB_STATE.filtres.prefix;
  if (actuel !== "TOUS" && !tries.includes(actuel)) LIB_STATE.filtres.prefix = "TOUS";
  sel.value = LIB_STATE.filtres.prefix;
}

function rafraichirStats() {
  const s = calculerStats();
  document.getElementById("statTotalComps").textContent = s.total;
  document.getElementById("statPcbAssoc").textContent = `${s.avecPcb} (${s.tauxPcb} %)`;
  document.getElementById("statSchAssoc").textContent = `${s.avecSch} (${s.tauxSch} %)`;
  document.getElementById("statSimAssoc").textContent = `${s.avecSim} (${s.tauxSim} %)`;

  // Badges des onglets
  document.getElementById("badgeComps").textContent = s.total;
  document.getElementById("badgePcb").textContent = s.totalPcbDispo;
  document.getElementById("badgeSch").textContent = s.totalSchDispo;
  document.getElementById("badgeSim").textContent = s.totalSimDispo;

  // État du bouton Enregistrer
  const bSave = document.getElementById("bSave");
  if (bSave) {
    bSave.classList.toggle("on", LIB_STATE.sale);
    // lancé par WEB_SUITE, le bouton dit aussi où part l'enregistrement
    const git = (typeof projdSuite === "function" && projdSuite()) ? " (LIB + GitHub)" : "";
    bSave.textContent = LIB_STATE.sale ? "💾 Enregistrer" + git + " *" : "💾 Enregistré" + git;
  }
}

function rafraichirTout() {
  rafraichirStats();
  rafraichirTable();
}

/* ---------- Rendu de la table de composants ---------- */

function rafraichirTable() {
  rafraichirStats();
  const tbody = document.getElementById("tableBodyComps");
  const thead = document.getElementById("tableHeadComps");
  if (!tbody) return;

  if (!Array.isArray(LIB_STATE.colonnesVisibles) || LIB_STATE.colonnesVisibles.length === 0) {
    initialiserColonnesVisibles();
  }

  // Mettre à jour le compteur du bouton Colonnes
  const countBadge = document.getElementById("countColVisibles");
  if (countBadge) countBadge.textContent = LIB_STATE.colonnesVisibles.length;

  const colPcb = "Empreinte PCB";
  const colSch = LIB_STATE.colonnes.includes("Empreinte Schématique") ? "Empreinte Schématique" : "Empreinte Schematique";
  const colSim = LIB_STATE.colonnes.includes("Modèle Simulation") ? "Modèle Simulation" : "Modele Simulation";

  // 1. Rendu dynamique des en-têtes
  if (thead) {
    let thsHtml = "";
    LIB_STATE.colonnesVisibles.forEach(col => {
      const isTri = LIB_STATE.tri.colonne === col;
      const fleche = isTri ? (LIB_STATE.tri.asc ? " ▲" : " ▼") : "";
      let styleCol = "cursor:pointer; -webkit-user-select:none;user-select:none; white-space:nowrap;";
      if (col === colPcb || col === colSch) {
        styleCol += " color:var(--blue); min-width:160px;";
      } else if (col === colSim) {
        styleCol += " color:var(--yellow); min-width:160px;";
      } else if (col === "Part Name") {
        styleCol += " min-width:140px;";
      } else if (col === "Reference designator Prefix") {
        styleCol += " width:65px;";
      } else if (col === "Description") {
        styleCol += " min-width:220px;";
      }
      thsHtml += `<th style="${styleCol}" data-col="${esc(col)}" title="Cliquer pour trier par ${esc(col)}">${esc(col)}${fleche}</th>`;
    });
    thead.innerHTML = `<tr>${thsHtml}</tr>`;
    // tri branché ici : un nom de colonne à apostrophe cassait l'onclick en ligne
    thead.querySelectorAll("th[data-col]").forEach(th => {
      th.addEventListener("click", () => trierParColonne(th.getAttribute("data-col")));
    });
  }

  const liste = obtenirComposantsFiltres();
  document.getElementById("compListCount").textContent = `${liste.length} affiché(s) sur ${LIB_STATE.composants.length}`;

  /* Sélecteurs : chacun ne porte que sa valeur, la LIB entière n'y entre qu'à l'ouverture.
     250 lignes × trois listes × toute la LIB faisaient des millions d'options (~890 Mo au
     chargement sur le Pi). */
  const listes = {
    [colPcb]: ["-- Aucune --", LIB_STATE.fichiers.pcb],
    [colSch]: ["-- Aucun --", LIB_STATE.fichiers.schematique],
    [colSim]: ["-- Aucun --", LIB_STATE.fichiers.simulation]
  };
  const connus = {};
  for (const k in listes) connus[k] = new Set(listes[k][1]);
  // La case garde son texte ; seule la sélection affichée compare le nom nu (« lib/empreinte/X.json » ou « X »)
  const selAssoc = (field, val, id) => {
    const nu = nomFichierSim(val);
    const nom = [nu, nu + ".json"].find(n => connus[field].has(n));
    return `
          <td>
            <select class="sel-assoc ${val ? 'has-val' : 'empty'}" data-field="${field}" data-id="${id}">
              <option value="">${listes[field][0]}</option>${nom ? `<option value="${esc(nom)}" selected>${esc(nom)}</option>` : ""}
            </select>
          </td>
        `;
  };

  let html = "";
  const maxRows = Math.min(250, liste.length);
  for (let i = 0; i < maxRows; i++) {
    const c = liste[i];
    const isSelected = LIB_STATE.selection && LIB_STATE.selection._id === c._id;
    const pcbVal = c[colPcb] || "";
    const schVal = c[colSch] || "";
    const simVal = c[colSim] || "";

    html += `<tr data-id="${esc(c._id)}" class="${isSelected ? 'selected' : ''}">`;

    LIB_STATE.colonnesVisibles.forEach(col => {
      const val = c[col] !== undefined ? c[col] : "";

      if (col === colPcb) {
        html += selAssoc(colPcb, pcbVal, c._id);
      } else if (col === colSch) {
        html += selAssoc(colSch, schVal, c._id);
      } else if (col === colSim && simVal.includes("|")) {
        // plusieurs modèles (états d'un commutateur) : la liste n'en tiendrait qu'un, l'inspecteur les gère
        html += `<td><span class="tag-pkg" title="${esc(simVal)}">${simVal.split("|").length} modèles</span></td>`;
      } else if (col === colSim) {
        html += selAssoc(colSim, simVal, c._id);
      } else if (col === "Reference designator Prefix") {
        html += `<td><span class="tag-prefix">${esc(val || "—")}</span></td>`;
      } else if (col === "Package type") {
        html += `<td><span class="tag-pkg">${esc(val || "—")}</span></td>`;
      } else if (col === "Part Name") {
        html += `<td><b>${esc(val || "")}</b></td>`;
      } else {
        html += `<td><span title="${esc(val)}" style="max-width:240px; display:inline-block; overflow:hidden; text-overflow:ellipsis; vertical-align:middle;">${esc(val || "—")}</span></td>`;
      }
    });

    html += `</tr>`;
  }

  tbody.innerHTML = html;

  // Événements sur les lignes
  tbody.querySelectorAll("tr").forEach(tr => {
    tr.addEventListener("click", e => {
      if (e.target.tagName === "SELECT") return;
      const id = parseInt(tr.getAttribute("data-id"), 10);
      selectionnerComposant(id);
      document.body.classList.add("lib-fiche"); // téléphone en portrait : la fiche passe devant la liste
    });

    // Double-clic sur la ligne : ouvrir l'éditeur PCB si disponible, sinon schéma
    tr.addEventListener("dblclick", e => {
      const id = parseInt(tr.getAttribute("data-id"), 10);
      const c = LIB_STATE.composants.find(comp => comp._id === id);
      if (!c) return;
      if (c[colPcb] && typeof ouvrirEditeurPcb === "function") {
        ouvrirEditeurPcb(c[colPcb]);
      } else if (c[colSch] && typeof ouvrirEditeurSch === "function") {
        ouvrirEditeurSch(c[colSch]);
      }
    });
  });

  // Événements sur les sélecteurs
  tbody.querySelectorAll("select.sel-assoc").forEach(sel => {
    const remplir = () => {
      if (sel.dataset.plein) return;
      sel.dataset.plein = "1";
      const [vide, liste] = listes[sel.getAttribute("data-field")];
      const v = sel.value;
      sel.innerHTML = `<option value="">${vide}</option>` + liste.map(f => `<option value="${esc(f)}">${esc(f)}</option>`).join("");
      sel.value = v;
    };
    sel.addEventListener("mousedown", remplir);
    sel.addEventListener("focus", remplir);
    sel.addEventListener("change", e => {
      const id = parseInt(sel.getAttribute("data-id"), 10);
      const field = sel.getAttribute("data-field");
      const val = sel.value;
      modifierComposant(id, field, val);
      sel.className = `sel-assoc ${val ? 'has-val' : 'empty'}`;
      rafraichirStats();
      if (LIB_STATE.selection && LIB_STATE.selection._id === id) {
        selectionnerComposant(id);
      }
    });
  });
}

function trierParColonne(col) {
  if (LIB_STATE.tri.colonne === col) {
    LIB_STATE.tri.asc = !LIB_STATE.tri.asc;
  } else {
    LIB_STATE.tri.colonne = col;
    LIB_STATE.tri.asc = true;
  }
  rafraichirTable();
}

/* ---------- Sélection et inspecteur de composant ---------- */

async function selectionnerComposant(id) {
  const comp = LIB_STATE.composants.find(c => c._id === id);
  if (!comp) return;
  LIB_STATE.selection = comp;

  // Mise à jour de la classe selected sur la table
  document.querySelectorAll("#tableBodyComps tr").forEach(tr => {
    tr.classList.toggle("selected", parseInt(tr.getAttribute("data-id"), 10) === id);
  });

  // Titre inspecteur
  document.getElementById("inspPartName").textContent = comp["Part Name"] || "(sans nom)";
  document.getElementById("inspDesc").textContent = comp["Description"] || "Aucune description";
  document.getElementById("inspPkg").textContent = comp["Package type"] || "—";
  document.getElementById("inspMfr").textContent = comp["Manufacturer"] || "—";
  document.getElementById("inspMpn").textContent = comp["manufacturer part Number"] || comp["Part Number "] || "—";
  document.getElementById("inspVal").textContent = comp["Value"] || "—";

  inspColonnesAfficher(comp);
  inspBrochageAfficher(comp);

  const colPcb = "Empreinte PCB";
  const colSch = LIB_STATE.colonnes.includes("Empreinte Schématique") ? "Empreinte Schématique" : "Empreinte Schematique";

  const nomPcb = comp[colPcb];
  const nomSch = comp[colSch];

  document.getElementById("inspPcbName").textContent = nomPcb || "Non associée";
  document.getElementById("inspSchName").textContent = nomSch || "Non associé";

  /* Fichier introuvable : l'aperçu se vide (il gardait le dessin de la référence d'avant).
     Une autre référence choisie pendant la lecture : cette réponse n'est plus la bonne. */
  if (pcbRendererMain) {
    const pcbData = nomPcb ? await obtenirFichierLib("pcb", nomPcb) : null;
    if (LIB_STATE.selection !== comp) return;
    pcbRendererMain.setFootprint(pcbData || null);
  }
  if (schRendererMain) {
    const schData = nomSch ? await obtenirFichierLib("schematique", nomSch) : null;
    if (LIB_STATE.selection !== comp) return;
    schRendererMain.setSymbol(schData || null);
  }

  inspSimAfficher(comp);
}

/* ---------- Colonnes de la référence ----------
   Toutes les cases de la ligne se corrigent ici ; « Enregistrer ces colonnes » écrit celles qui
   ont changé (route « modifier » : cette ligne seule, refus si une case a changé ailleurs).
   Part Name désigne la ligne ; associations, modèles et brochage ont leurs propres contrôles. */
const COLONNES_HORS_FICHE = ["Part Name", "Empreinte PCB", "Empreinte Schématique", "Empreinte Schematique",
                             "Modèle Simulation", "Modele Simulation", "Brochage"];
const caseNue = v => String(v == null ? "" : v).replace(/\r\n?/g, "\n").trim();
function inspColonnesAfficher(comp) {
  const box = document.getElementById("inspColonnes");
  if (!box) return;
  box.innerHTML = LIB_STATE.colonnes.filter(c => c && !COLONNES_HORS_FICHE.includes(c)).map(col => {
    const v = caseNue(comp[col]);
    const id = "inspCol-" + col.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-");
    const attrs = 'id="' + id + '" data-col="' + esc(col) + '" autocomplete="off" spellcheck="false"';
    // un <input> perdrait les retours à la ligne, et la case passerait pour modifiée
    return '<label for="' + id + '">' + esc(col) + "</label>" + (col === "Description" || v.includes("\n")
      ? "<textarea " + attrs + ' rows="2">' + esc(v) + "</textarea>" : "<input " + attrs + ' value="' + esc(v) + '">');
  }).join("");
  document.getElementById("inspColonnesMessage").textContent = "";
  document.getElementById("bColonnesEnregistrer").onclick = () => inspColonnesEnregistrer(comp);
}
function inspColonnesChangees(comp) {
  const champs = {};
  document.getElementById("inspColonnes").querySelectorAll("[data-col]").forEach(el => {
    const v = caseNue(el.value);
    if (v !== caseNue(comp[el.dataset.col])) champs[el.dataset.col] = v;
  });
  return champs;
}
async function inspColonnesEnregistrer(comp) {
  const msg = document.getElementById("inspColonnesMessage"), bouton = document.getElementById("bColonnesEnregistrer");
  const champs = inspColonnesChangees(comp), cles = Object.keys(champs);
  if (!cles.length) { msg.textContent = "Aucune colonne modifiée."; return; }
  const refus = cles.map(k => COMPOSANTS_LIB.verifierCase(k, champs[k])).filter(Boolean);
  if (refus.length) { msg.textContent = "⛔ " + refus.join("\n⛔ "); return; }
  bouton.disabled = true;
  try {
    await modifierCasesCatalogue(comp, champs);
  } catch (e) {
    msg.textContent = "⛔ Rien n'est écrit. " + (e.status === 404 && LIB_STATE.sale
      ? "Cette référence n'est pas encore au catalogue : clique d'abord « 💾 Enregistrer »."
      : e.status === 409 ? e.message + " Recharge la page pour reprendre la ligne à jour." : e.message);
    return;
  } finally {
    bouton.disabled = false;
  }
  remplirFiltresPrefixes();
  rafraichirTout();
  selectionnerComposant(comp._id);
  msg.textContent = cles.length + " colonne(s) enregistrée(s) : " + cles.join(", ");
  afficherToast("Colonnes de " + (comp["Part Name"] || "la référence") + " enregistrées", "success");
}

/* ---------- Modèles de simulation de la référence ----------
   La colonne « Modèle Simulation » peut en lier plusieurs, séparés par « | » (les
   états d'un commutateur) : la simulation RF prend le premier et propose les autres.
   « Lier un fichier » le range dans lib_simulation et l'ajoute à la colonne ; un
   Touchstone y reçoit d'abord la patte de chaque port et de la masse
   (COMPOSANTS_LIB.brancherTouchstone), que la simulation RF lit. */
const nomFichierSim = c => String(c).replace(/^.*[\\\/]/, "");
function inspSimListe(comp) {
  return String(comp[colSimDe()] || "").split("|").map(x => x.trim())
    .filter(x => x && x !== "-" && x.toLowerCase() !== "xx");
}
function colSimDe() {
  return LIB_STATE.colonnes.includes("Modèle Simulation") ? "Modèle Simulation" : "Modele Simulation";
}
function inspSimModifier(comp, liste, message) {
  if (!LIB_STATE.colonnes.includes(colSimDe())) LIB_STATE.colonnes.push(colSimDe());
  if (modifierComposant(comp._id, colSimDe(), liste.join(" | "))) {
    rafraichirStats();
    afficherToast(message + " — à enregistrer", "info");
  }
  inspSimAfficher(comp);
}
async function inspSimVoir(nom) {
  const pre = document.getElementById("inspSimCode");
  if (!pre) return;
  const texte = nom ? await obtenirFichierLib("simulation", nom) : null;
  pre.textContent = texte == null ? (nom ? "(fichier introuvable dans la LIB : " + nomFichierSim(nom) + ")" : "")
    : String(texte).split("\n").slice(0, 60).join("\n");
  pre.hidden = !nom;
}
function inspSimAfficher(comp) {
  const box = document.getElementById("inspSimListe");
  if (!box) return;
  const liste = inspSimListe(comp);
  document.getElementById("inspSimForm").hidden = true;
  document.getElementById("simModeleMessage").textContent = "";
  document.getElementById("bSimModeleEcrire").onclick = () => inspSimEcrire(comp);
  box.innerHTML = liste.length ? liste.map((nom, i) =>
    '<div class="insp-sim-ligne"><button class="nom" data-voir="' + i + '" title="' + esc(nom) + '">' +
    esc(nomFichierSim(nom)) + "</button>" + (i === 0 && liste.length > 1 ? "<span>par défaut</span>" : "") +
    '<button class="delier" data-delier="' + i + '" title="Délier (le fichier reste dans la LIB)">✕</button></div>').join("")
    : '<div class="insp-sim-vide">Aucun modèle lié.</div>';
  box.querySelectorAll("[data-voir]").forEach(b => b.onclick = () => inspSimVoir(liste[+b.dataset.voir]));
  box.querySelectorAll("[data-delier]").forEach(b => b.onclick = () => {
    const nom = liste[+b.dataset.delier];
    inspSimModifier(comp, liste.filter((_, i) => i !== +b.dataset.delier), nomFichierSim(nom) + " délié");
  });
  inspSimVoir(liste[0]);
  const fic = document.getElementById("inspSimFichier");
  document.getElementById("inspSimLier").onclick = () => fic.click();
  fic.onchange = () => {
    const f = fic.files && fic.files[0];
    fic.value = "";
    if (!f) return;
    const lr = new FileReader();
    lr.onload = () => inspSimPreparer(comp, f.name, String(lr.result || ""));
    lr.readAsText(f);
  };
}
/* Le modèle collé dans la page : mêmes extensions que le sélecteur de fichier, même suite que
   « Lier », mais un nom déjà pris est un refus. */
function inspSimEcrire(comp) {
  const msg = document.getElementById("simModeleMessage");
  const nom = document.getElementById("simModeleNom").value.trim();
  const permises = document.getElementById("inspSimFichier").accept.split(",");
  const ext = (nom.match(/\.[^.]+$/) || [""])[0].toLowerCase();
  if (!permises.includes(ext)) { msg.textContent = "⛔ Le nom doit finir par " + permises.join(" "); return; }
  const texte = document.getElementById("simModeleTexte").value;
  if (!texte.trim()) { msg.textContent = "⛔ Colle d'abord le texte du modèle."; return; }
  msg.textContent = "";
  inspSimPreparer(comp, nom, texte, true);
}
/* Un Touchstone demande ses pattes ; un autre modèle se range tel quel. */
function inspSimPreparer(comp, nomBrut, texte, sansEcraser) {
  const nom = nomBrut.replace(/[^A-Za-z0-9_.+-]/g, "_");
  const n = COMPOSANTS_LIB.portsTouchstone(nom);
  if (!n) { inspSimRanger(comp, nom, texte, sansEcraser); return; }
  const pins = parseInt(comp["Number Of pins"], 10);
  const deja = COMPOSANTS_LIB.lireBranchement(texte);
  const lu = typeof brochageLire === "function" ? brochageLire(comp["Brochage"]) : null;
  const broches = lu && !lu.erreurs.length ? lu.parties[0].broches : {};
  const gnd = Object.keys(broches).find(k => /^(GND|VSS|AGND|PGND|EP)$/.test(k) && !broches[k].includes("/"));
  const ports = deja ? deja.broches : (n === pins ? Array.from({ length: n }, (_, k) => String(k + 1)) : []);
  const masse = deja ? deja.masse || "" : (n < pins && gnd ? broches[gnd] : "");
  const form = document.getElementById("inspSimForm");
  form.innerHTML =
    "<div><b>" + esc(nom) + "</b> : " + n + " port" + (n > 1 ? "s" : "") +
    (pins ? ", la référence a " + pins + " pattes" : "") + ".</div>" +
    '<div class="aide">Pour chaque port du fichier, la patte de l\'empreinte : son numéro, ou le nom de la broche ' +
    "du brochage" + (Object.keys(broches).length ? " (" + esc(Object.keys(broches).join(", ")) + ")" : "") +
    ". La masse : la patte à laquelle les ports se rapportent (vide : la masse de la carte).</div>" +
    '<div class="ports">' + Array.from({ length: n }, (_, k) =>
      "<label>Port " + (k + 1) + '</label><input data-port="' + k + '" value="' + esc(ports[k] || "") + '">').join("") +
    '<label>Masse</label><input data-masse value="' + esc(masse) + '"></div>' +
    '<div class="err"></div>' +
    '<div class="actions"><button class="tb" data-annuler>Annuler</button>' +
    '<button class="tb success" data-ok>Ranger dans la LIB et lier</button></div>';
  form.hidden = false;
  form.oninput = () => { form.querySelector(".err").innerHTML = ""; };
  form.querySelector("[data-annuler]").onclick = () => { form.hidden = true; };
  form.querySelector("[data-ok]").onclick = () => {
    const r = COMPOSANTS_LIB.brancherTouchstone(texte, nom, {
      broches: [...form.querySelectorAll("[data-port]")].map(i => i.value),
      masse: form.querySelector("[data-masse]").value,
      brochage: comp["Brochage"], pins: Number.isInteger(pins) ? pins : 0 });
    form.querySelector(".err").innerHTML = r.erreurs.map(e => "⛔ " + esc(e)).join("<br>");
    if (r.texte) inspSimRanger(comp, nom, r.texte, sansEcraser);
  };
  const premier = form.querySelector("[data-port]");
  if (premier) premier.focus();
}
async function inspSimRanger(comp, nom, texte, sansEcraser) {
  const msg = document.getElementById("simModeleMessage");
  try {
    try {
      await sauvegarderFichierLib("simulation", nom, texte, { si_absent: true });
    } catch (e) {
      if (e.status !== 409) throw e;
      if (sansEcraser) { msg.textContent = "⛔ " + nom + " existe déjà dans la LIB : rien n'est écrit, choisis un autre nom."; return; }
      if (!confirm(nom + " existe déjà dans la LIB. Le remplacer ?")) return;
      await sauvegarderFichierLib("simulation", nom, texte);
    }
  } catch (e) {
    afficherToast("Impossible de ranger " + nom + " : " + e.message, "error");
    if (sansEcraser) msg.textContent = "⛔ Impossible de ranger " + nom + " : " + e.message;
    return;
  }
  const liste = inspSimListe(comp).filter(x => nomFichierSim(x) !== nom);
  inspSimModifier(comp, liste.concat("lib/simulation/" + nom), nom + " rangé dans la LIB et lié à " +
                  (comp["Part Name"] || "la référence"));
  if (sansEcraser) {
    document.getElementById("simModeleNom").value = document.getElementById("simModeleTexte").value = "";
    msg.textContent = nom + " rangé dans la LIB et lié : clique « 💾 Enregistrer » pour garder la liaison.";
  }
}

/* ---------- Brochage de la référence ----------
   Le symbole « AOP » sert au MCP6001 comme au LM358 ; c'est la référence qui
   sait où tombent ses broches. La saisie est vérifiée à la frappe, la valeur
   n'entre dans le catalogue que lisible — une erreur ici, et le schéma
   relierait les mauvaises pattes. */
function inspBrochageApercu(texte) {
  const lu = typeof brochageLire === "function" ? brochageLire(texte) : null;
  if (!lu) return { ok: true, html: texte.trim() ? "" : "Vide : la broche n du symbole va sur la patte n." };
  if (lu.erreurs.length)
    return { ok: false, html: lu.erreurs.map(e => '<div class="err">⛔ ' + esc(e) + "</div>").join("") };
  const html = lu.parties.map(p =>
    (p.nom ? "<b>" + esc(p.nom) + "</b>  " : "") +
    Object.entries(p.broches).map(([b, n]) => esc(b) + "→<b>" + esc(n) + "</b>").join("  ") +
    (p.nc.length ? "  NC→" + esc(p.nc.join("/")) : "")).join("<br>");
  return { ok: true, html: html };
}
/* Le brochage confronté au symbole et à l'empreinte de la référence : les écarts, en lignes de
   texte (ce qu'on n'a pas pu contrôler y est dit). Rien n'est écrit. */
async function inspBrochageEcarts(comp, texte) {
  const CL = COMPOSANTS_LIB, lignes = [];
  const nomSym = CL.nomDeChemin(comp[LIB_STATE.colonnes.includes("Empreinte Schématique") ? "Empreinte Schématique" : "Empreinte Schematique"]);
  const nomPcb = CL.nomDeChemin(comp["Empreinte PCB"]);
  const integre = Object.prototype.hasOwnProperty.call(CL.SYMBOLES, nomSym.toLowerCase());
  const symDef = nomSym && !integre ? await obtenirFichierLib("schematique", nomSym + ".json") : null;
  const empreinte = nomPcb ? await obtenirFichierLib("pcb", nomPcb + ".json") : null;
  if (!integre && !symDef) lignes.push("Symbole " + (nomSym ? "« " + nomSym + " » introuvable dans la LIB" : "non associé") + " : broches non contrôlées.");
  if (!empreinte) lignes.push("Empreinte " + (nomPcb ? "« " + nomPcb + " » introuvable dans la LIB" : "non associée") + " : pattes non contrôlées.");
  const r = CL.verifierBrochage(texte, empreinte, integre ? nomSym.toLowerCase() : nomSym, symDef);
  const erreurs = r.erreurs.filter(e => !/^symbole intégré inconnu/.test(e));
  lignes.push(...erreurs.map(e => "⛔ " + e), ...r.remarques.map(e => "ℹ️ " + e));
  if (!erreurs.length && !r.remarques.length && (integre || symDef) && empreinte) lignes.push("✓ Aucun écart avec le symbole et l'empreinte.");
  return lignes;
}
function inspBrochageAfficher(comp) {
  const inp = document.getElementById("inspBrochage");
  const ap = document.getElementById("inspBrochageApercu");
  if (!inp || !ap) return;
  inp.value = comp["Brochage"] || "";
  const ecarts = document.getElementById("inspBrochageEcarts");
  document.getElementById("bBrochageVerifier").onclick = async () => {
    ecarts.textContent = (await inspBrochageEcarts(comp, inp.value)).join("\n");
  };
  const montrer = () => {
    ecarts.textContent = "";
    const r = inspBrochageApercu(inp.value);
    ap.innerHTML = r.html;
    inp.classList.toggle("invalide", !r.ok);
    return r.ok;
  };
  montrer();
  inp.oninput = montrer;
  inp.onchange = () => {
    if (!montrer()) return;
    const val = inp.value.trim();
    /* la colonne n'existe pas encore dans un catalogue ancien : elle s'ajoute
       en fin de ligne à l'enregistrement */
    if (!LIB_STATE.colonnes.includes("Brochage")) LIB_STATE.colonnes.push("Brochage");
    if (modifierComposant(comp._id, "Brochage", val)) {
      rafraichirStats();
      if (typeof afficherToast === "function")
        afficherToast("Brochage de " + (comp["Part Name"] || "la référence") + " modifié — à enregistrer", "info");
    }
  };
}

/* ---------- Rendu des galeries d'empreintes, symboles et simulation avec pagination ---------- */

const LIB_GAL_STATE = {
  pcb: { page: 1, pageSize: 24, query: "" },
  sch: { page: 1, pageSize: 24, query: "" },
  sim: { page: 1, pageSize: 20, query: "" }
};

function rendrePaginationBar(barEl, current, total, onPageChange) {
  if (!barEl) return;
  if (total <= 1) {
    barEl.innerHTML = "";
    return;
  }
  let html = `<button class="page-btn" ${current <= 1 ? "disabled" : ""} data-p="${current - 1}" title="Page précédente">◀</button>`;

  let startP = Math.max(1, current - 2);
  let endP = Math.min(total, current + 2);
  if (startP > 1) {
    html += `<button class="page-btn" data-p="1">1</button>`;
    if (startP > 2) html += `<span class="page-info">…</span>`;
  }
  for (let p = startP; p <= endP; p++) {
    html += `<button class="page-btn ${p === current ? "active" : ""}" data-p="${p}">${p}</button>`;
  }
  if (endP < total) {
    if (endP < total - 1) html += `<span class="page-info">…</span>`;
    html += `<button class="page-btn" data-p="${total}">${total}</button>`;
  }

  html += `<button class="page-btn" ${current >= total ? "disabled" : ""} data-p="${current + 1}" title="Page suivante">▶</button>`;
  html += `<span class="page-info">${current}/${total}</span>`;
  barEl.innerHTML = html;

  barEl.querySelectorAll(".page-btn[data-p]").forEach(b => {
    b.onclick = (e) => {
      e.stopPropagation();
      const p = parseInt(b.getAttribute("data-p"), 10);
      if (p >= 1 && p <= total && p !== current) {
        onPageChange(p);
      }
    };
  });
}

function rafraichirGaleriePcb() {
  const container = document.getElementById("gridPcbCards");
  if (!container) return;
  const rawList = LIB_STATE.fichiers.pcb || [];
  const q = (LIB_GAL_STATE.pcb.query || "").toLowerCase().trim();
  const list = rawList.filter(f => !q || f.toLowerCase().includes(q));

  const countBadge = document.getElementById("countPcbBadge");
  if (countBadge) countBadge.textContent = `${list.length} empreinte${list.length > 1 ? "s" : ""}`;

  const pageSize = LIB_GAL_STATE.pcb.pageSize;
  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
  LIB_GAL_STATE.pcb.page = Math.max(1, Math.min(LIB_GAL_STATE.pcb.page, totalPages));
  const page = LIB_GAL_STATE.pcb.page;

  const pageBar = document.getElementById("pcbPaginationBar");
  rendrePaginationBar(pageBar, page, totalPages, (newPage) => {
    LIB_GAL_STATE.pcb.page = newPage;
    rafraichirGaleriePcb();
  });

  const slice = list.slice((page - 1) * pageSize, page * pageSize);

  if (slice.length === 0) {
    container.innerHTML = `<div style="grid-column:1/-1; padding:32px; text-align:center; color:var(--txt-dim);">Aucune empreinte ne correspond à votre recherche.</div>`;
    return;
  }

  let html = "";
  for (const f of slice) {
    const base = f.replace(/\.json$/i, "");
    html += `
      <div class="lib-card" data-nom="${esc(f)}" data-type="pcb" title="Double-cliquez pour éditer l'empreinte">
        <canvas class="lib-card-canvas" id="cv_pcb_${esc(base)}"></canvas>
        <div class="lib-card-info">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span class="lib-card-title">${esc(base)}</span>
            <button class="tb mini" style="padding:1px 6px; font-size:10px;" data-editer="1" title="Éditer">✏️</button>
          </div>
          <div class="lib-card-sub">
            <span>JSON</span>
            <span>Double-clic pour éditer</span>
          </div>
        </div>
      </div>
    `;
  }
  container.innerHTML = html;

  slice.forEach(async f => {
    const base = f.replace(/\.json$/i, "");
    const cv = document.getElementById(`cv_pcb_${base}`);
    if (cv) {
      const r = new PcbRenderer(cv);
      const data = await obtenirFichierLib("pcb", f);
      if (data) r.setFootprint(data);
    }
  });

  container.querySelectorAll(".lib-card").forEach(card => {
    const f = card.getAttribute("data-nom");
    card.addEventListener("dblclick", () => {
      if (typeof ouvrirEditeurPcb === "function") {
        ouvrirEditeurPcb(f);
      }
    });
    /* Bouton ✏️ branché ici et non en onclick="…('nom')" : une apostrophe
       dans le nom du fichier cassait le JavaScript de l'attribut. */
    const bEdit = card.querySelector("[data-editer]");
    if (bEdit) bEdit.addEventListener("click", e => {
      e.stopPropagation();
      if (typeof ouvrirEditeurPcb === "function") ouvrirEditeurPcb(f);
    });
  });
}

function rafraichirGalerieSch() {
  const container = document.getElementById("gridSchCards");
  if (!container) return;
  const rawList = LIB_STATE.fichiers.schematique || [];
  const q = (LIB_GAL_STATE.sch.query || "").toLowerCase().trim();
  const list = rawList.filter(f => !q || f.toLowerCase().includes(q));

  const countBadge = document.getElementById("countSchBadge");
  if (countBadge) countBadge.textContent = `${list.length} symbole${list.length > 1 ? "s" : ""}`;

  const pageSize = LIB_GAL_STATE.sch.pageSize;
  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
  LIB_GAL_STATE.sch.page = Math.max(1, Math.min(LIB_GAL_STATE.sch.page, totalPages));
  const page = LIB_GAL_STATE.sch.page;

  const pageBar = document.getElementById("schPaginationBar");
  rendrePaginationBar(pageBar, page, totalPages, (newPage) => {
    LIB_GAL_STATE.sch.page = newPage;
    rafraichirGalerieSch();
  });

  const slice = list.slice((page - 1) * pageSize, page * pageSize);

  if (slice.length === 0) {
    container.innerHTML = `<div style="grid-column:1/-1; padding:32px; text-align:center; color:var(--txt-dim);">Aucun symbole ne correspond à votre recherche.</div>`;
    return;
  }

  let html = "";
  for (const f of slice) {
    const base = f.replace(/\.json$/i, "");
    html += `
      <div class="lib-card" data-nom="${esc(f)}" data-type="schematique" title="Double-cliquez pour éditer le symbole">
        <canvas class="lib-card-canvas" id="cv_sch_${esc(base)}"></canvas>
        <div class="lib-card-info">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span class="lib-card-title">${esc(base)}</span>
            <button class="tb mini" style="padding:1px 6px; font-size:10px;" data-editer="1" title="Éditer">✏️</button>
          </div>
          <div class="lib-card-sub">
            <span>JSON</span>
            <span>Double-clic pour éditer</span>
          </div>
        </div>
      </div>
    `;
  }
  container.innerHTML = html;

  slice.forEach(async f => {
    const base = f.replace(/\.json$/i, "");
    const cv = document.getElementById(`cv_sch_${base}`);
    if (cv) {
      const r = new SymboleRenderer(cv);
      const data = await obtenirFichierLib("schematique", f);
      if (data) r.setSymbol(data);
    }
  });

  container.querySelectorAll(".lib-card").forEach(card => {
    const f = card.getAttribute("data-nom");
    card.addEventListener("dblclick", () => {
      if (typeof ouvrirEditeurSch === "function") {
        ouvrirEditeurSch(f);
      }
    });
    // même raison que pour la galerie PCB : pas de nom de fichier dans du JS en ligne
    const bEdit = card.querySelector("[data-editer]");
    if (bEdit) bEdit.addEventListener("click", e => {
      e.stopPropagation();
      if (typeof ouvrirEditeurSch === "function") ouvrirEditeurSch(f);
    });
  });
}

function rafraichirGalerieSim() {
  const container = document.getElementById("gridSimCards");
  if (!container) return;
  const rawList = LIB_STATE.fichiers.simulation || [];
  const q = (LIB_GAL_STATE.sim.query || "").toLowerCase().trim();
  const list = rawList.filter(f => !q || f.toLowerCase().includes(q));

  const countBadge = document.getElementById("countSimBadge");
  if (countBadge) countBadge.textContent = `${list.length} modèle${list.length > 1 ? "s" : ""}`;

  const pageSize = LIB_GAL_STATE.sim.pageSize;
  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
  LIB_GAL_STATE.sim.page = Math.max(1, Math.min(LIB_GAL_STATE.sim.page, totalPages));
  const page = LIB_GAL_STATE.sim.page;

  const pageBar = document.getElementById("simPaginationBar");
  rendrePaginationBar(pageBar, page, totalPages, (newPage) => {
    LIB_GAL_STATE.sim.page = newPage;
    rafraichirGalerieSim();
  });

  const slice = list.slice((page - 1) * pageSize, page * pageSize);

  if (slice.length === 0) {
    container.innerHTML = `<div style="padding:32px; text-align:center; color:var(--txt-dim);">Aucun modèle de simulation ne correspond à votre recherche.</div>`;
    return;
  }

  let html = "";
  for (const f of slice) {
    html += `
      <div class="preview-card" style="margin-bottom:12px;">
        <div class="preview-card-head">
          <span>${esc(f)}</span>
          <span class="type-label">SPICE Subcircuit (.sub)</span>
        </div>
        <pre style="margin:0; padding:10px; background:#090a0c; font-family:var(--mono); font-size:11.5px; color:#93c5fd; overflow-x:auto;" id="sim_code_${esc(f.replace(/\./g, '_'))}">Chargement...</pre>
      </div>
    `;
  }
  container.innerHTML = html;

  slice.forEach(async f => {
    const el = document.getElementById(`sim_code_${f.replace(/\./g, '_')}`);
    if (el) {
      const data = await obtenirFichierLib("simulation", f);
      el.textContent = data == null ? "(fichier illisible : le serveur n'a pas répondu)" : data || "(Fichier vide)";
    }
  });
}

/* ---------- Actions utilisateur ---------- */

async function actionEnregistrer() {
  afficherToast("Enregistrement des modifications en cours...", "info");
  try {
    if (!LIB_STATE.sale) {
      afficherToast("Aucune modification du catalogue à enregistrer", "info");
      return;
    }
    const res = await enregistrerCatalogue();
    afficherToast("Modifications enregistrées avec succès dans LIB/LIB_composants.csv", "success");
    rafraichirStats();
  } catch (err) {
    afficherToast("Échec de l'enregistrement : " + err.message, "error");
  }
}

function actionAutoAssocier() {
  const n = autoAssocierCatalogue();
  if (n > 0) {
    afficherToast(`${n} association(s) automatique(s) générée(s)`, "success");
    rafraichirTout();
  } else {
    afficherToast("Tous les composants sont déjà associés", "info");
  }
}

function ouvrirModaleNouveauComposant() {
  const modale = document.getElementById("modalNouveauComp");
  if (modale) {
    modale.hidden = false;
    modale.style.display = "flex";
    const inp = document.getElementById("newPartName");
    if (inp) inp.focus();
  }
}

function fermerModaleNouveauComposant() {
  const modale = document.getElementById("modalNouveauComp");
  if (modale) {
    modale.hidden = true;
    modale.style.display = "none";
  }
}

function creerNouveauComposant() {
  const partName = document.getElementById("newPartName").value.trim();
  if (!partName) {
    alert("Le nom du composant (Part Name) est obligatoire.");
    return;
  }
  /* deux lignes de même Part Name : le serveur refuse ensuite toute modification de la référence */
  if (LIB_STATE.composants.some(c => String(c["Part Name"] || "").trim().toLowerCase() === partName.toLowerCase())) {
    alert("« " + partName + " » est déjà au catalogue.");
    return;
  }
  const prefix = document.getElementById("newPrefix").value.trim().toUpperCase() || "U";
  const pkg = document.getElementById("newPackage").value.trim();
  const val = document.getElementById("newVal").value.trim();
  const desc = document.getElementById("newDesc").value.trim();
  const mfr = document.getElementById("newMfr").value.trim();

  const colPcb = "Empreinte PCB";
  const colSch = LIB_STATE.colonnes.includes("Empreinte Schématique") ? "Empreinte Schématique" : "Empreinte Schematique";
  const colSim = LIB_STATE.colonnes.includes("Modèle Simulation") ? "Modèle Simulation" : "Modele Simulation";

  const newComp = {
    _id: LIB_STATE.composants.length,
    "Part Name": partName,
    "Reference designator Prefix": prefix,
    "Package type": pkg,
    "Value": val,
    "Description": desc,
    "Manufacturer": mfr,
    [colPcb]: "",
    [colSch]: "",
    [colSim]: ""
  };

  LIB_STATE.composants.unshift(newComp);
  // catalogue vide (première installation) : sans ses colonnes, la table ne montrait rien
  const vide = !LIB_STATE.colonnes.length;
  Object.keys(newComp).forEach(k => { if (k[0] !== "_" && !LIB_STATE.colonnes.includes(k)) LIB_STATE.colonnes.push(k); });
  if (vide) initialiserColonnesVisibles();
  LIB_STATE.sale = true;
  fermerModaleNouveauComposant();
  // Le nouveau composant seulement : l'appel sans argument réassociait tout le
  // catalogue en silence (et posait ic.json sur chaque ligne sans symbole).
  autoAssocierCatalogue([newComp]);
  remplirFiltresPrefixes();
  rafraichirTout();
  selectionnerComposant(newComp._id);
  afficherToast(`Composant ${partName} créé avec succès`, "success");
}

/* ---------- Notification Toast ---------- */

function afficherToast(msg, type = "info") {
  const container = document.getElementById("toastContainer");
  if (!container) return;
  const t = document.createElement("div");
  t.className = `toast ${type}`;
  t.textContent = msg;
  container.appendChild(t);
  setTimeout(() => {
    t.style.opacity = "0";
    t.style.transition = "opacity 0.3s";
    setTimeout(() => t.remove(), 300);
  }, 3500);
}

/* ---------- Modale de sélection des colonnes ---------- */

function ouvrirModaleColonnes() {
  const modal = document.getElementById("modalColonnes");
  if (!modal) return;
  modal.hidden = false;
  modal.style.display = "flex";
  remplirGrilleColonnesPicker();
}

function fermerModaleColonnes() {
  const modal = document.getElementById("modalColonnes");
  if (modal) {
    modal.hidden = true;
    modal.style.display = "none";
  }
}

function remplirGrilleColonnesPicker() {
  const grid = document.getElementById("gridColonnesPicker");
  if (!grid) return;
  const visibles = new Set(LIB_STATE.colonnesVisibles);

  let html = "";
  LIB_STATE.colonnes.forEach((col) => {
    const isChecked = visibles.has(col);
    html += `
      <label class="col-item ${isChecked ? 'checked' : ''}">
        <input type="checkbox" value="${esc(col)}" ${isChecked ? 'checked' : ''} data-act="cocherColonne">
        <span title="${esc(col)}">${esc(col)}</span>
      </label>
    `;
  });
  grid.innerHTML = html;
  majCompteurColsPicker();

  const inpSearch = document.getElementById("searchColonnes");
  if (inpSearch && !inpSearch._bound) {
    inpSearch._bound = true;
    /* la recherche masque les cases sans reconstruire la grille : reconstruite, elle oubliait
       les cases cochées, et « Appliquer » ne gardait que les colonnes affichées */
    inpSearch.addEventListener("input", () => {
      const q = inpSearch.value.toLowerCase().trim();
      grid.querySelectorAll("label").forEach(l => { l.style.display = q && !l.textContent.toLowerCase().includes(q) ? "none" : ""; });
    });
  }
  if (inpSearch) inpSearch.value = "";
}

function majCompteurColsPicker() {
  const countEl = document.getElementById("countSelectionCols");
  if (!countEl) return;
  const checks = document.querySelectorAll("#gridColonnesPicker input[type='checkbox']:checked");
  countEl.textContent = checks.length;
}

function cocherToutesColonnes(val) {
  document.querySelectorAll("#gridColonnesPicker input[type='checkbox']").forEach(cb => {
    if (cb.parentElement.style.display === "none") return;      // masquée par la recherche
    cb.checked = val;
    cb.parentElement.classList.toggle("checked", val);
  });
  majCompteurColsPicker();
}

function reinitialiserColonnesDefaut() {
  const defSet = new Set(COLONNES_DEFAUT);
  document.querySelectorAll("#gridColonnesPicker input[type='checkbox']").forEach(cb => {
    const isDef = defSet.has(cb.value);
    cb.checked = isDef;
    cb.parentElement.classList.toggle("checked", isDef);
  });
  majCompteurColsPicker();
}

function appliquerColonnesSelectionnees() {
  const choisies = [];
  document.querySelectorAll("#gridColonnesPicker input[type='checkbox']:checked").forEach(cb => {
    choisies.push(cb.value);
  });
  if (choisies.length === 0) {
    alert("Veuillez sélectionner au moins une colonne à afficher.");
    return;
  }
  enregistrerColonnesVisibles(choisies);
  fermerModaleColonnes();
  rafraichirTable();
  afficherToast(`${choisies.length} colonne(s) affichée(s) dans le catalogue`, "info");
}

/* Les boutons de la page et du HTML généré disent leur action par data-act (et data-arg) :
   un seul écouteur les sert. Plus d'onclick="…" en ligne : la CSP du serveur (script-src
   'self') les refuse. Un bouton suit « click », une case ou une liste « change » ;
   data-fond : seulement un clic sur l'élément lui-même (le fond d'une fenêtre modale). */
const ACTIONS_LIB = {
  ouvrirModalImportJlc: () => ouvrirModalImportJlc(),
  fermerModalImportJlc: () => fermerModalImportJlc(),
  lancerRechercheJlc: () => lancerRechercheJlc(),
  validerEtEnregistrerJlc: () => validerEtEnregistrerJlc(),
  auditOuvrir: () => auditOuvrir(),
  creerNouvelleEmpreintePcb: () => creerNouvelleEmpreintePcb(),
  creerNouveauSymboleSch: () => creerNouveauSymboleSch(),
  recadrerSch: () => { if (schRendererMain) schRendererMain.autoFit(); },
  recadrerPcb: () => { if (pcbRendererMain) pcbRendererMain.autoFit(); },
  fermerModaleNouveauComposant: () => fermerModaleNouveauComposant(),
  creerNouveauComposant: () => creerNouveauComposant(),
  fermerModaleColonnes: () => fermerModaleColonnes(),
  cocherToutesColonnes: b => cocherToutesColonnes(b.dataset.arg === "true"),
  reinitialiserColonnesDefaut: () => reinitialiserColonnesDefaut(),
  appliquerColonnesSelectionnees: () => appliquerColonnesSelectionnees(),
  cocherColonne: b => { b.parentElement.classList.toggle("checked", b.checked); majCompteurColsPicker(); },
  editeurUndo: () => editeurUndo(),
  editeurRedo: () => editeurRedo(),
  basculerVueEditeur: b => basculerVueEditeur(b.dataset.arg),
  editeurEnregistrer: () => editeurEnregistrer(),
  fermerEditeurLib: () => fermerEditeurLib(),
  editeurChangerOutil: b => editeurChangerOutil(b.dataset.arg),
  editeurChangerPasGrille: b => editeurChangerPasGrille(b.value),
  editeurRecadrer: () => { if (EDITEUR_LIB.renderer) EDITEUR_LIB.renderer.autoFit(); },
  editeurZoomAvant: () => { if (EDITEUR_LIB.renderer) { EDITEUR_LIB.renderer.zoom *= 1.25; EDITEUR_LIB.renderer.render(); } },
  editeurZoomArriere: () => { if (EDITEUR_LIB.renderer) { EDITEUR_LIB.renderer.zoom /= 1.25; EDITEUR_LIB.renderer.render(); } },
  basculerSousOngletEditeur: b => basculerSousOngletEditeur(b.dataset.arg),
  editeurKicadBasculer: () => editeurKicadBasculer(),
  editeurKicadFichier: b => editeurKicadFichier(b),
  editeurKicadConvertir: () => editeurKicadConvertir(),
  formaterJson: () => {
    const ta = document.getElementById("editeurCodeJson");
    try { ta.value = JSON.stringify(JSON.parse(ta.value), null, 2); } catch (_) {}
  },
  editeurAjusterCorpsAuto: () => editeurAjusterCorpsAuto(),
  editeurCourtyardAuto: () => editeurCourtyardAuto(),
  editeurCourtyardRetirer: () => editeurCourtyardRetirer(),
  editeurAjouterPad: () => editeurAjouterPad(),
  editeurSupprimerPad: b => editeurSupprimerPad(+b.dataset.arg),
  editeurSupprimerTrou: b => editeurSupprimerTrou(+b.dataset.arg),
  editeurAjouterPin: () => editeurAjouterPin(),
  editeurSupprimerPin: b => editeurSupprimerPin(+b.dataset.arg),
  editeurAjouterLigne: () => editeurAjouterLigne(),
  editeurSupprimerLigne: b => editeurSupprimerLigne(+b.dataset.arg),
  editeurIpcChamps: () => editeurIpcChamps(),
  editeurGenererIpc: () => editeurGenererIpc(),
  editeurGenererCiSch: () => editeurGenererCiSch(),
};
function actionLib(e) {
  const b = e.target.closest && e.target.closest("[data-act]");
  if (!b || (b.hasAttribute("data-fond") && e.target !== b)) return;
  if (e.type !== (b.matches("input, select") ? "change" : "click")) return;
  const f = ACTIONS_LIB[b.dataset.act];
  if (f) f(b);
}
document.addEventListener("click", actionLib);
document.addEventListener("change", actionLib);

// Export global
window.ouvrirModaleColonnes = ouvrirModaleColonnes;
window.fermerModaleColonnes = fermerModaleColonnes;
window.cocherToutesColonnes = cocherToutesColonnes;
window.reinitialiserColonnesDefaut = reinitialiserColonnesDefaut;
window.appliquerColonnesSelectionnees = appliquerColonnesSelectionnees;
window.trierParColonne = trierParColonne;

window.addEventListener("DOMContentLoaded", initApp);
