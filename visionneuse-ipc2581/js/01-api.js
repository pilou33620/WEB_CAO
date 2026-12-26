"use strict";
/* =============================================================================
   visionneuse IPC-2581 — 01-api.js
   Le fichier part au serveur, le modèle en revient.

   Pourquoi passer par un serveur alors que les deux éditeurs se passent de
   tout ? Parce que le parseur IPC-2581 est dans le serveur (caisse ipc2581 de web_suite)
   et qu'un navigateur ne peut pas l'exécuter. Le rendu, lui,
   est bien ici : une fois le modèle traduit en JSON, la page n'a plus besoin
   de personne — c'est aussi pourquoi « Exporter .json » existe, et pourquoi le
   .json exporté se rouvre en double-clic, serveur éteint.

   Le serveur est celui qui sert la page (web_cao) : il n'admet que sa
   propre origine, une page ouverte en file:// ne peut donc pas l'appeler.
   ============================================================================= */

const API_ROUTE="/api/ipc2581";

let API_BASE=null;                     // racine retenue, "" = même origine
let API_ETAT=null;                     // réponse de la sonde : {dispo, max, …}

/* racines à essayer, sans doublon */
function apiCandidats(){return [""];}                  // même origine, rien d'autre

/* message d'erreur lisible : le serveur répond {"detail": "..."} */
async function apiErreur(rep){
  let detail="";
  try{
    const j=await rep.json();
    detail=(j&&(j.detail||j.message))||"";
    if(typeof detail!=="string")detail=JSON.stringify(detail);
  }catch(e){}
  return detail||("HTTP "+rep.status);
}

/* Cherche un serveur capable de parser. Renvoie son état, ou lève.
   Le résultat est gardé : on ne sonde qu'une fois par session. */
async function apiConnecter(){
  if(API_ETAT)return API_ETAT;
  const essais=[];
  for(const base of apiCandidats()){
    try{
      const rep=await fetch(base+API_ROUTE,{headers:{Accept:"application/json"}});
      if(!rep.ok){essais.push((base||"cette page")+" : "+await apiErreur(rep));continue;}
      const j=await rep.json();
      if(!j||!j.dispo){
        essais.push((base||"cette page")+" : "+(j&&j.detail||"parseur absent"));
        continue;
      }
      API_BASE=base; API_ETAT=j;
      return API_ETAT;
    }catch(e){
      essais.push((base||"cette page")+" : "+(e.message||"injoignable"));
    }
  }
  throw new Error("Aucun serveur pour lire l'IPC-2581.\n\n"+
    "Le parseur tourne sur le serveur : lancez « demarrer_WEB_CAO » depuis le dossier "+
    "du dépôt, puis ouvrez cette page par l'adresse qu'il affiche.\n\n"+
    "Tentatives :\n  "+essais.join("\n  "));
}

/* Envoie le fichier et renvoie le modèle. Le corps est le fichier tel quel :
   pas de base64, pas de multipart — rien à emballer ni à défaire des deux
   côtés, et un fichier de cinquante mégaoctets ne gonfle pas d'un tiers. */
async function apiImporter(fichier){
  const etat=await apiConnecter();
  if(etat.max&&fichier.size>etat.max)
    throw new Error("Fichier trop grand : "+moPoids(fichier.size)+
                    " (maximum "+moPoids(etat.max)+").");
  const rep=await fetch(API_BASE+API_ROUTE+"?nom="+encodeURIComponent(fichier.name),{
    method:"POST",
    headers:Object.assign({"Content-Type":"application/octet-stream"},ENTETE_WEB),
    body:fichier
  });
  if(!rep.ok)throw new Error(await apiErreur(rep));
  const modele=await rep.json();
  if(!modele||typeof modele!=="object"||!Array.isArray(modele.couches))
    throw new Error("Réponse inattendue du serveur.");
  return modele;
}

/* Un .json déjà exporté : la page le relit elle-même, sans serveur. C'est ce
   qui rend la visionneuse utilisable en double-clic une fois la traduction
   faite — et ce qui permet d'archiver une carte lue à un instant donné. */
async function apiLireJson(fichier){
  let modele;
  try{ modele=JSON.parse(await fichier.text()); }
  catch(e){ throw new Error("Ce .json est illisible : "+e.message); }
  if(!modele||typeof modele!=="object"||!Array.isArray(modele.couches))
    throw new Error("Ce .json n'est pas un modèle de carte "+
                    "(exportez-le depuis cette page).");
  return modele;
}

function moPoids(n){
  if(!n)return "0";
  if(n<1024)return n+" o";
  if(n<1048576)return (n/1024).toFixed(0)+" ko";
  return (n/1048576).toFixed(1).replace(".",",")+" Mo";
}

/* Le geste complet : des fichiers choisis ou déposés -> un modèle. Un .json vient
   d'ici, un IPC-2581 part au parseur ; le reste — archives, Gerber en vrac,
   ODB++ — est regardé ici (14-gerber.js), qui rend null devant un IPC-2581 zippé. */
const apiEstIpc=f=>/\.(xml|cvg|ipc|ipc2581)$/i.test(f.name);
async function apiCharger(fichiers){
  const f=fichiers[0];
  if(fichiers.length===1&&/\.json$/i.test(f.name))return apiLireJson(f);
  if(fichiers.length===1&&apiEstIpc(f))return apiImporter(f);
  return (await grbOuvrir(fichiers))||apiImporter([...fichiers].find(apiEstIpc)||f);
}
