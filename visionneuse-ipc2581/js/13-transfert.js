"use strict";
/* ==========================================================================
   Visionneuse IPC-2581 — envoyer la carte ouverte vers un autre outil de
   WEB·SUITE (commun/transfert.js porte le geste)
   --------------------------------------------------------------------------
   Vers WEB_ANTENNA : le modèle traduit (.json), que WEB_ANTENNA relit sans
     repasser par le lecteur : il en descend, le format est le même.
   Vers WEB_3D : la carte en STEP, composants compris (08-dossier-meca.js),
     insérée en référence dans la conception : le boîtier se dessine autour.
   La visionneuse ne reçoit rien : on lui ouvre un fichier.
   ========================================================================== */
function ipcEnvoyer(cible){
  WebSuiteTransfert.envoyer(cible,function(){
    if(!V.modele){hint("Aucune carte ouverte : rien à envoyer.");return null;}
    if(cible!=="3d")
      return {nom:nomBase()+".json",contenu:modeleTexte(),type:"application/json",role:"carte"};
    if(mecaSansContour("rien à envoyer vers WEB_3D"))return null;
    hint("Vers WEB_3D : chargement des modèles 3D de la LIB…");
    return mecaIpcLib().then(()=>stepFabriquer(stepSceneIpc(),{carte:true,dessus:true,dessous:true})).then(function(r){
      if(!r){hint("Rien à envoyer : ni contour ni composant.");return null;}
      return {nom:mecaIpcBase()+"-3D.step",contenu:r.texte,type:"model/step",role:"carte"};
    });
  },hint);
}
if(typeof document!=="undefined"&&typeof WebSuiteTransfert!=="undefined"){
  document.getElementById("bEnvAntenne").onclick=function(){ipcEnvoyer("antenna");};
  document.getElementById("bEnvAntenneClient").onclick=function(){ipcEnvoyer("antenna-client");};
  document.getElementById("bEnv3d").onclick=function(){ipcEnvoyer("3d");};
}
