"use strict";
/* Le démarrage d'une page, sans <script> en ligne (la CSP « script-src 'self' » du serveur
   les refuse) : la balise dit quoi lancer par ses attributs, lus sur document.currentScript.
   data-tactile="pcb" → tactileInitialiser({outil:"pcb"}) ; data-pilote-cao="pcb" → piloteCao("pcb").
   Une balise à attributs garde son bloc à elle dans le monofichier (build-monofichier) : ce
   démarrage reste hors du bundle que les bancs chargent, comme l'ancien script en ligne. */
(function (d) {
  if (d.tactile && typeof tactileInitialiser === "function") tactileInitialiser({ outil: d.tactile, roulette: true });
  if (d.piloteCao) piloteCao(d.piloteCao);
})(document.currentScript.dataset);
