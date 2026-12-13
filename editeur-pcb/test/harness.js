/* =============================================================================
   editeur-pcb/test/harness.js
   Banc d'essai : le bundle dist/pcb.js est exécuté sur le DOM minimal partagé
   (commun/test/dom-stub.js), sans navigateur. Ce fichier lance, dans l'ordre,
   les familles d'essais (essais-<famille>.js) ; ce qu'elles partagent
   (chargement du bundle, T/TA, décors communs, bilan final) est dans commun.js.

       cargo run -p outils --bin build-monofichier -- editeur-pcb && node test/harness.js

   Une famille seule, ou quelques-unes (toujours dans l'ordre ci-dessous) ;
   « sim » prend toutes les familles sim-… :

       node test/harness.js paires
       node test/harness.js moteur paires
       node test/essais-paires.js

   L'ordre compte : des familles reprennent la carte laissée par les
   précédentes. Seule, une famille part de la page neuve, et un essai qui
   comptait sur l'état d'avant peut y échouer : le banc complet fait foi.
   Ainsi « fabrication » et « import » ont besoin de « base » devant elles :
   node test/harness.js base fabrication

   L'installation de « canvas » (npm i canvas) est facultative : sans elle, les
   essais qui rasterisent vraiment le cuivre sont ignorés, les autres tournent.
   ============================================================================= */
"use strict";
const FAMILLES=[
  "base","liens","coudes","fabrication","import","empilage","espace-selection",
  "empreintes","paires","session","moteur","regles","profils-arcs","projet",
  "sim-coplanaire","sim-dc","sim-dc-carte","sim-couplage","serigraphie",
  "sim-schema","verification","pinout","fabricants","sim-rf","plans",
  "step-fonte","contraintes","rooms-ipc2581","dossier-meca","pilotage-edition",
  "controles"];
const voulues=process.argv.slice(2);
const prise=f=>voulues.some(v=>f===v||f.startsWith(v+"-"));
const inconnues=voulues.filter(v=>!FAMILLES.some(f=>f===v||f.startsWith(v+"-")));
if(inconnues.length){
  console.error("famille inconnue : "+inconnues.join(", ")+"\nfamilles : "+FAMILLES.join(", "));
  process.exit(2);
}
const {fin}=require("./commun.js");
for(const f of FAMILLES)if(!voulues.length||prise(f))require("./essais-"+f+".js");
fin();
