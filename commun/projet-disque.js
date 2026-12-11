/* =============================================================================
   commun/projet-disque.js
   Ou vit un projet : un dossier, et dedans un fichier principal.

       D:\projets\carte PIR\
           projet.cao.json          <- le nom, la revision, les liens
           carte PIR-SCH.json
           carte PIR-PCB.json
           carte PIR-IPC.json       <- la carte du fabricant, telle que lue

   Repartition avec commun/projet.js : celui-la tient l'identite du projet (son
   nom, la liste des recents, les accesseurs synchrones dont tout le monde se
   sert) ; celui-ci tient l'acces au disque. Deux fichiers parce que ce sont
   deux metiers : le nom se lit mille fois par seconde et sans attendre, un
   fichier se lit une fois et de facon asynchrone.

   Deux voies vers le disque, parce qu'un navigateur ne peut pas ouvrir un
   chemin qu'on lui tape :
     - « serveur »  : web_cao tient le disque (routes /api/projet*). C'est la
                      seule voie qui accepte un chemin ecrit a la main, et elle
                      marche dans tous les navigateurs.
     - « dossier »  : le selecteur de dossier du navigateur (File System Access).
                      Aucun serveur requis, mais Chrome/Edge seulement, et il
                      faut passer par la boite de dialogue. L'autorisation est
                      gardee d'une fois sur l'autre (IndexedDB).

   Rien ici ne s'execute au chargement dans un contexte sans navigateur : le
   banc d'essai evalue ce fichier comme les autres.
   ============================================================================= */
"use strict";

const PROJD_CLE = "cao.projet.dossier.v1";
const PROJD_DEST = "cao.projet.destination.v1";   // ou ranger les nouveaux projets
const PROJD_FICHIER = "projet.cao.json";
const PROJD_FORMAT = "cao-projet-1";
/* Un document par outil. La visionneuse IPC-2581 y a sa place bien qu'elle
   ne modifie rien : ce qu'elle range la est le modele traduit d'une carte
   recue, et c'est une piece du projet -- la carte telle que le fabricant l'a
   livree, a cote du schema et du circuit imprime. Absent, il n'a rien de
   fautif : projdDocuments() dit « present » ou « absent », sans exiger. */
const PROJD_SUFFIXE = {schema:"-SCH.json", pcb:"-PCB.json", ipc2581:"-IPC.json"};
const PROJD_BD = "cao-projet";           // base IndexedDB du dossier retenu
const PROJD_BD_CLE = "dossier";

/* Miroir en memoire. Les accesseurs synchrones lisent ici, jamais le disque :
   c'est ce qui permet a projDoc(), fabBase() et le reste de rester synchrones
   alors que lire un fichier ne l'est pas. */
let PROJD = {mode:"", chemin:"", fichier:null, documents:null};
let PROJD_HANDLE = null;                 // FileSystemDirectoryHandle, si mode "dossier"
let PROJD_ATTENTE = null;                // dossier retrouve, mais pas encore autorise
let PROJD_SRV;                           // undefined = pas encore teste
const PROJD_VU = {};                     // outil -> date (ms) du fichier lu ou ecrit par cette page
/* PROJD_VU survit a l'aller-retour entre outils (sessionStorage, par page) : le
   document revenu de la session d'onglet garde la date de sa lecture, et le
   serveur peut encore refuser d'ecraser une version plus recente (409). */
const PROJD_VU_CLE = "cao.projet.vu.v1.";
function projdVuCle(){
  try{ return PROJD_VU_CLE + location.pathname; }catch(_){ return PROJD_VU_CLE; }
}
function projdVuGarder(){
  try{
    sessionStorage.setItem(projdVuCle(),
      JSON.stringify({mode:PROJD.mode, chemin:PROJD.chemin, vu:PROJD_VU}));
  }catch(_){}
}
const PROJD_BROU = {};                   // outil -> {txt: dernier brouillon ecrit, p: ecriture en cours}

/* ==========================================================================
   Etat, lecture synchrone
   ========================================================================== */
function projdEtat(){
  return {mode:PROJD.mode, chemin:PROJD.chemin, fichier:PROJD.fichier,
          documents:PROJD.documents};
}
/* Ce que le dossier contient deja : le schema, la carte, les deux, ou rien.
   Releve une fois a l'ouverture, parce que c'est ce qu'on veut afficher tout de
   suite (« schema present, carte absente ») sans relire le disque a chaque
   peinture. Toujours les deux outils, toujours les memes champs : l'appelant
   n'a pas a se demander si la clef existe. */
function projdDocuments(){
  const d = PROJD.documents;
  const out = {};
  for(const outil in PROJD_SUFFIXE){
    const e = d && d[outil];
    out[outil] = {fichier:(e && e.fichier) || projdNomDoc(outil),
                  present:!!(e && e.present), modifie:(e && e.modifie) || 0};
  }
  return out;
}
/* Heure (ms) de la derniere sauvegarde d'un document du projet, 0 si aucune. */
function projdDerniereSauvegarde(){
  const d = PROJD.documents || {};
  let t = 0;
  for(const outil in d) if(d[outil] && d[outil].present) t = Math.max(t, d[outil].modifie || 0);
  return t;
}
/* « aujourd'hui à 14:32 », « hier à 09:10 », « 7 oct. à 14:32 ». */
function projdQuand(t){
  if(!t) return "";
  const d = new Date(t), now = new Date();
  const hm = d.toLocaleTimeString("fr-FR", {hour:"2-digit", minute:"2-digit"});
  const jour = function(x){ return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); };
  const ecart = Math.round((jour(now) - jour(d)) / 864e5);
  if(ecart === 0) return "aujourd'hui à " + hm;
  if(ecart === 1) return "hier à " + hm;
  const o = {day:"numeric", month:"short"};
  if(d.getFullYear() !== now.getFullYear()) o.year = "numeric";
  return d.toLocaleDateString("fr-FR", o) + " à " + hm;
}
/* Vrai si un dossier est rattache : les editeurs y lisent et y ecrivent au
   lieu de passer par le telechargement. */
function projdLie(){ return !!PROJD.mode; }
function projdChemin(){ return PROJD.chemin || ""; }
/* La revision vient du fichier projet. C'est elle qui alimente le cartouche du
   master drawing, jusqu'ici fige a « A » faute de source. */
function projdRevision(){
  const r = PROJD.fichier && PROJD.fichier.revision;
  return (typeof r === "string" && r.trim()) ? r.trim() : "A";
}
function projdAuteur(){
  const a = PROJD.fichier && PROJD.fichier.auteur;
  return (typeof a === "string" && a.trim()) ? a.trim() : "";
}
/* Le nom de fichier d'un document, tel que declare par le fichier projet, ou
   deduit du nom du projet a defaut. */
function projdNomDoc(outil){ return projdNomDocDe(PROJD.fichier, outil); }
/* Meme deduction, sur un fichier projet quelconque : on en a besoin avant
   l'adoption, pour savoir quoi chercher dans le dossier qu'on vient d'ouvrir. */
function projdNomDocDe(fichier, outil){
  const suf = PROJD_SUFFIXE[outil];
  if(!suf) return "";
  const f = fichier && fichier.fichiers;
  const declare = f && typeof f[outil] === "string" ? f[outil].trim() : "";
  if(declare && declare.indexOf("/") < 0 && declare.indexOf("\\") < 0)
    return declare;
  const nom = (fichier && fichier.nom) || projNom();
  return nom ? nom + suf : "";
}
/* Les noms de fichiers d'un projet neuf, deduits de la table elle-meme :
   ajouter un outil ne doit pas demander de repasser ici. */
function projdFichiersDe(nom){
  const out = {};
  for(const outil in PROJD_SUFFIXE) out[outil] = nom + PROJD_SUFFIXE[outil];
  return out;
}
/* Un fichier projet neuf. Le nom est la seule chose qu'on exige. */
function projdNeuf(nom){
  const t = new Date().toISOString();
  return {format:PROJD_FORMAT, nom:nom, revision:"A", auteur:"",
          cree:t, modifie:t,
          fichiers:projdFichiersDe(nom),
          notes:""};
}

/* ==========================================================================
   Voie serveur
   ========================================================================== */
function projdApi(methode, route, params, corps){
  let url = route;
  if(params){
    const q = [];
    for(const k in params)
      if(params[k] !== undefined && params[k] !== "")
        q.push(encodeURIComponent(k)+"="+encodeURIComponent(params[k]));
    if(q.length) url += "?"+q.join("&");
  }
  const opt = {method:methode, headers:Object.assign({}, ENTETE_WEB)};
  if(corps !== undefined){
    opt.headers["Content-Type"] = "application/json";
    opt.body = JSON.stringify(corps);
  }
  return fetch(url, opt).then(function(rep){
    return rep.text().then(function(txt){
      let obj = null;
      try{ obj = JSON.parse(txt); }catch(_){}
      if(!rep.ok){
        /* Le serveur explique ses refus (hors racine, ecoute reseau, format) :
           on fait remonter son message plutot qu'un « erreur 403 » muet. */
        const e = new Error((obj && obj.detail) || ("Erreur "+rep.status));
        e.code = rep.status;
        throw e;
      }
      /* Une reponse 2xx tronquee ou illisible n'est pas « rien » : rendre {}
         ouvrait un document vide, que l'enregistrement suivant ecrasait. */
      if(!obj || typeof obj !== "object"){
        const e = new Error("Reponse illisible du serveur ("+route+")");
        e.code = rep.status;
        throw e;
      }
      return obj;
    });
  });
}
/* Le serveur est-il la, et la route ouverte ? Teste une fois, retenu ensuite.
   Un 403 compte comme « pas disponible » : la route existe mais refuse (ecoute
   reseau), et il n'y a rien a en tirer. */
function projdServeurDispo(){
  if(PROJD_SRV !== undefined) return Promise.resolve(PROJD_SRV);
  if(typeof fetch !== "function"){ PROJD_SRV = false; return Promise.resolve(false); }
  return projdApi("GET","/api/projets").then(function(){
    PROJD_SRV = true; return true;
  }).catch(function(){ PROJD_SRV = false; return false; });
}
function projdListerServeur(){
  return projdApi("GET","/api/projets").then(function(r){
    return {racines:r.racines||[], projets:r.projets||[]};
  });
}
/* La destination retenue pour le prochain projet : une racine declaree, et un
   sous-dossier facultatif ("clients/acme"). Gardee d'une fois sur l'autre,
   parce qu'on range en general plusieurs projets au meme endroit. */
function projdDestination(){
  try{
    const d = JSON.parse(localStorage.getItem(PROJD_DEST)||"null");
    if(d && typeof d === "object")
      return {racine:d.racine||"", sous:d.sous||""};
  }catch(_){}
  return {racine:"", sous:""};
}
function projdDestinationPoser(racine, sous){
  try{
    localStorage.setItem(PROJD_DEST, JSON.stringify({racine:racine||"", sous:sous||""}));
  }catch(_){}
}

/* ==========================================================================
   Voie selecteur de dossier (File System Access)
   ========================================================================== */
function projdSelecteurDispo(){
  try{ return typeof window.showDirectoryPicker === "function"; }
  catch(_){ return false; }
}
/* Le handle de dossier survit au rechargement, mais seul IndexedDB sait le
   garder : ce n'est pas une valeur qu'on peut mettre en JSON. */
function projdBd(){
  return new Promise(function(res, rej){
    let d;
    try{ d = indexedDB.open(PROJD_BD, 1); }catch(e){ rej(e); return; }
    d.onupgradeneeded = function(){ d.result.createObjectStore("h"); };
    d.onsuccess = function(){ res(d.result); };
    d.onerror = function(){ rej(d.error); };
  });
}
/* Rangé aussi sous son chemin : la base est commune aux onglets, et un onglet
   qui recharge doit retrouver SON projet, pas le dernier ouvert ailleurs. */
function projdHandleGarder(h, chemin){
  return projdBd().then(function(bd){
    return new Promise(function(res, rej){
      const t = bd.transaction("h","readwrite");
      t.objectStore("h").put(h, PROJD_BD_CLE);
      if(chemin) t.objectStore("h").put(h, PROJD_BD_CLE + ":" + chemin);
      t.oncomplete = function(){ res(true); };
      t.onerror = function(){ rej(t.error); };
    });
  }).catch(function(){ return false; });
}
function projdHandleRelire(chemin){
  const lire = function(bd, cle){
    return new Promise(function(res){
      const q = bd.transaction("h","readonly").objectStore("h").get(cle);
      q.onsuccess = function(){ res(q.result||null); };
      q.onerror = function(){ res(null); };
    });
  };
  return projdBd().then(function(bd){
    if(!chemin) return lire(bd, PROJD_BD_CLE);
    return lire(bd, PROJD_BD_CLE + ":" + chemin).then(function(h){
      if(h) return h;
      /* rangé avant les clés par chemin : le dernier dossier, s'il porte ce nom */
      return lire(bd, PROJD_BD_CLE).then(function(g){
        return g && g.name === String(chemin).split("/").pop() ? g : null;
      });
    });
  }).catch(function(){ return null; });
}
/* L'autorisation d'ecrire n'est pas acquise pour toujours : au retour sur la
   page, elle se redemande. Sans geste de l'utilisateur, la demande echoue --
   d'ou `interroger` : au demarrage on se contente de constater. */
function projdHandleAutorise(h, interroger){
  const opt = {mode:"readwrite"};
  return Promise.resolve()
    .then(function(){ return h.queryPermission(opt); })
    .then(function(etat){
      if(etat === "granted") return true;
      if(!interroger) return false;
      return h.requestPermission(opt).then(function(e){ return e === "granted"; });
    })
    .catch(function(){ return false; });
}
function projdLireFichierHandle(h, nom, quand){
  return h.getFileHandle(nom).then(function(fh){
    return fh.getFile();
  }).then(function(f){
    if(quand) quand(f.lastModified);
    return f.text();
  }).then(function(txt){
    try{ return JSON.parse(txt); }
    catch(_){ throw new Error(nom+" : ce n'est pas du JSON"); }
  });
}
function projdEcrireFichierHandle(h, nom, obj){
  return h.getFileHandle(nom,{create:true}).then(function(fh){
    return fh.createWritable();
  }).then(function(w){
    return w.write(JSON.stringify(obj,null,1)).then(function(){ return w.close(); });
  }).then(function(){ return true; });
}
function projdFichierLa(h, nom){
  if(!nom) return Promise.resolve(false);
  return h.getFileHandle(nom).then(function(){ return true; })
                             .catch(function(){ return false; });
}
/* Les noms de fichiers du dossier. Sert au repli ci-dessous, et seulement a
   cela : lister coute un aller-retour, on ne le fait pas pour rien. */
async function projdNomsDossier(h){
  const noms = [];
  try{ for await (const nom of h.keys()) noms.push(nom); }catch(_){}
  return noms;
}
/* Qu'y a-t-il dans ce dossier ? Le nom declare par le fichier projet d'abord,
   puis, s'il ne designe rien, le premier fichier qui porte le suffixe de
   l'outil : un dossier prepare a la main, ou dont on a renomme le projet,
   reste ainsi ouvrable au lieu de paraitre vide. */
async function projdSonderDossier(h, fichier){
  const docs = {};
  let noms = null;
  for(const outil in PROJD_SUFFIXE){
    const attendu = projdNomDocDe(fichier, outil);
    let trouve = (await projdFichierLa(h, attendu)) ? attendu : "";
    if(!trouve){
      if(!noms) noms = await projdNomsDossier(h);
      const suf = PROJD_SUFFIXE[outil].toLowerCase();
      trouve = noms.find(function(n){ return n.toLowerCase().endsWith(suf); }) || "";
    }
    let modifie = 0;
    if(trouve){
      try{ modifie = (await (await h.getFileHandle(trouve)).getFile()).lastModified || 0; }catch(_){}
    }
    docs[outil] = {fichier:trouve || attendu, present:!!trouve, modifie:modifie};
  }
  return docs;
}

/* ==========================================================================
   Ouvrir, creer, detacher
   --------------------------------------------------------------------------
   Dans tous les cas, c'est le fichier projet qui donne le nom : on le lit, puis
   on le passe a projOuvrir() pour que projDoc() et tout ce qui en depend
   continuent de repondre sans attendre.
   ========================================================================== */
function projdAdopter(mode, chemin, fichier, documents){
  PROJD = {mode:mode, chemin:chemin||"", fichier:fichier||null,
           documents:documents||null};
  for(const k in PROJD_VU) delete PROJD_VU[k];   // dates de l'ancien projet
  let garde = null;
  try{ garde = JSON.parse(sessionStorage.getItem(projdVuCle())||"null"); }catch(_){}
  if(garde && garde.vu && PROJD.chemin && garde.chemin === PROJD.chemin && garde.mode === mode)
    for(const k in garde.vu) if(typeof garde.vu[k] === "number") PROJD_VU[k] = garde.vu[k];
  projdVuGarder();
  for(const k in PROJD_BROU) delete PROJD_BROU[k];
  const nom = fichier && fichier.nom;
  if(nom){
    if(typeof projOuvrir === "function") projOuvrir(nom);
  }
  try{
    try{ sessionStorage.setItem(PROJD_CLE, JSON.stringify({mode:mode, chemin:PROJD.chemin})); }catch(_){}   // le dossier de cet onglet (voir projOnglet)
    localStorage.setItem(PROJD_CLE, JSON.stringify({mode:mode, chemin:PROJD.chemin}));
  }catch(_){}
  try{ projSignaler(); }catch(_){}
  return projdEtat();
}
/* Ouvre un dossier deja rempli, par le serveur. `ou` est un nom de projet ou un
   chemin complet ; le serveur tranche, et refuse ce qui sort de sa racine. */
function projdOuvrirServeur(ou, racine){
  return projdApi("GET","/api/projet",{chemin:ou, racine:racine||""})
    .then(function(r){
      /* Le serveur dit du meme coup ce que le dossier contient : inutile de le
         lui redemander document par document pour l'afficher. */
      return projdAdopter("serveur", r.dossier||ou, r.projet, r.documents);
    });
}
/* Relit ce que contient le dossier rattache (heures de sauvegarde comprises) :
   l'accueil le fait quand on y revient, un editeur ayant pu enregistrer entre-temps. */
function projdRafraichir(){
  if(PROJD.mode === "serveur")
    return projdApi("GET","/api/projet",{chemin:PROJD.chemin}).then(function(r){
      if(r && r.documents){ PROJD.documents = r.documents; try{ projSignaler(); }catch(_){} }
      return projdEtat();
    });
  if(PROJD.mode === "dossier" && PROJD_HANDLE)
    return projdSonderDossier(PROJD_HANDLE, PROJD.fichier).then(function(docs){
      PROJD.documents = docs; try{ projSignaler(); }catch(_){}
      return projdEtat();
    });
  return Promise.resolve(projdEtat());
}
/* Cree le dossier et son fichier projet. Le nom du projet fait le nom du
   dossier : un dossier « carte PIR » qui contiendrait un projet appele
   autrement serait un piege a relire plus tard.
   `dest` dit ou le ranger : {racine, sous, chemin}. La racine doit etre declaree au
   demarrage du serveur ; le sous-dossier, lui, est libre ("clients/acme").
   Sans destination, c'est la premiere racine, a la racine. */
function projdCreerServeur(nom, dest){
  const v = projNomValide(nom);
  if(!v) return Promise.reject(new Error("Nom de projet invalide"));
  const d = dest || projdDestination();
  let chemin = "";
  if(d && d.chemin && typeof d.chemin === "string" && d.chemin.trim()){
    chemin = d.chemin.trim();
  } else {
    const sous = String((d && d.sous) || "").replace(/[\\/]+$/,"").replace(/^[\\/]+/,"");
    chemin = sous ? sous + "/" + v : v;
  }
  const f = projdNeuf(v);
  /* creer : le serveur refuse (409) un dossier qui a deja son projet.cao.json,
     au lieu de l'ecraser ; l'appelant affiche son message. */
  return projdApi("PUT","/api/projet",
                  {chemin:chemin, racine:(d && d.racine) || "", creer:1}, f)
    .then(function(r){
      if(d && d.sous) projdDestinationPoser((d && d.racine) || "", d.sous);
      /* Un projet qui vient de naitre n'a ni schema ni carte : on le dit, plutot
         que de laisser croire a un releve manquant. */
      const vide = {schema:{fichier:projdNomDocDe(f,"schema"), present:false},
                    pcb:{fichier:projdNomDocDe(f,"pcb"), present:false}};
      const etat = projdAdopter("serveur", r.dossier||chemin, f, vide);
      etat.neuf = true;
      return etat;
    });
}
/* Le dossier ressources/ d'un projet neuf (datasheets, captures, notes, que Claude lit
   par le MCP) ; .gitkeep : git ne garde pas un dossier vide. Au mieux : un refus
   n'empeche pas la creation du projet. Le serveur fait de meme (projets.rs). */
function projdRessources(h){
  if(!h || typeof h.getDirectoryHandle !== "function") return Promise.resolve();
  return h.getDirectoryHandle("ressources", {create: true})
    .then(function(r){ return r.getFileHandle(".gitkeep", {create: true}); })
    .catch(function(){});
}
/* Cree un projet au sein d'un dossier parent via File System Access.
   Cree le sous-dossier nom/ et y depose projet.cao.json. */
function projdCreerDansParent(parentHandle, nom){
  const v = projNomValide(nom);
  if(!v) return Promise.reject(new Error("Nom de projet invalide"));
  if(!parentHandle || typeof parentHandle.getDirectoryHandle !== "function")
    return Promise.reject(new Error("Dossier parent invalide"));
  return projdHandleAutorise(parentHandle, true).then(function(ok){
    if(!ok) throw new Error("Acces au dossier parent refuse");
    return parentHandle.getDirectoryHandle(v, {create: true});
  }).then(function(childHandle){
    const f = projdNeuf(v);
    return projdEcrireFichierHandle(childHandle, PROJD_FICHIER, f).then(function(){
      return projdRessources(childHandle);
    }).then(function(){
      PROJD_HANDLE = childHandle;
      PROJD_ATTENTE = null;
      const nomChemin = (parentHandle.name ? parentHandle.name + "/" : "") + childHandle.name;
      projdHandleGarder(childHandle, nomChemin);
      return projdSonderDossier(childHandle, f).then(function(docs){
        const etat = projdAdopter("dossier", nomChemin, f, docs);
        etat.neuf = true;
        return etat;
      });
    });
  });
}
/* Voie selecteur : on demande le dossier, puis on lit son fichier projet. S'il
   n'en a pas et que `creer` est vrai, on l'ecrit -- c'est ainsi qu'on prend un
   dossier vide pour un projet neuf. */
function projdChoisirDossier(creer, nomImpose){
  if(!projdSelecteurDispo())
    return Promise.reject(new Error("Ce navigateur n'a pas de selecteur de"
      + " dossier. Lancez demarrer_WEB_CAO --local, ou utilisez Chrome ou Edge."));
  /* `id` fait revenir la boite de dialogue la ou on l'a laissee la derniere
     fois : on range en general ses projets au meme endroit. */
  return window.showDirectoryPicker({mode:"readwrite", id:"cao-projet"})
    .then(function(h){
      return projdAdopterHandle(h, creer === undefined ? true : creer, nomImpose);
    });
}
/* Un dossier retenu devient le projet courant. Le fichier projet fait foi ;
   s'il manque et qu'on a le droit de creer, on l'ecrit -- c'est ainsi qu'un
   dossier vide, ou un dossier qu'on vient de faire dans la boite de dialogue,
   devient un projet neuf. L'etat renvoye porte `neuf` : l'appelant a le droit
   de dire lequel des deux gestes vient d'avoir lieu. */
function projdAdopterHandle(h, creer, nomImpose){
  let neuf = false;
  return projdHandleAutorise(h,true).then(function(ok){
    if(!ok) throw new Error("Acces au dossier refuse");
    return projdLireFichierHandle(h,PROJD_FICHIER).catch(function(e){
      return projdVeutCreer(creer,h).then(function(oui){
        if(!oui) throw new Error("Ce dossier n'a pas de "+PROJD_FICHIER
          + " : ce n'est pas un projet. (" + e.message + ")");
        neuf = true;
        const nom = projNomValide(nomImpose) || projNomValide(h.name) || "projet";
        const f = projdNeuf(nom);
        return projdEcrireFichierHandle(h,PROJD_FICHIER,f).then(function(){ return projdRessources(h); }).then(function(){ return f; });
      });
    });
  }).then(function(f){
    PROJD_HANDLE = h;
    PROJD_ATTENTE = null;
    projdHandleGarder(h, h.name);
    return projdSonderDossier(h,f).then(function(docs){
      const etat = projdAdopter("dossier", h.name, f, docs);
      etat.neuf = neuf;
      return etat;
    });
  });
}
/* Faire d'un dossier un projet, c'est y ecrire. Un dossier vide -- celui qu'on
   vient de creer dans la boite de dialogue -- ne merite pas qu'on demande ;
   un dossier deja rempli, si : on peut s'etre trompe de dossier. D'ou `creer`
   qui accepte une fonction, appelee avec ce qu'on sait du dossier, et a qui il
   revient de poser la question. Le module, lui, n'affiche rien.
   `true` cree sans demander, `false` refuse : c'est ce qu'il faut pour rouvrir
   un projet dont on exige qu'il existe deja. */
function projdVeutCreer(creer, h){
  if(typeof creer !== "function") return Promise.resolve(!!creer);
  return projdNomsDossier(h).then(function(noms){
    return !!creer({nom:h.name, noms:noms, vide:noms.length === 0});
  });
}
/* Le dossier de la derniere fois est retrouve, mais le navigateur veut qu'on
   redemande l'autorisation, et une demande sans geste de l'utilisateur echoue.
   D'ou ces deux-la : l'accueil constate (projdAReconnecter) et propose un
   bouton qui, lui, est bien un geste (projdReconnecter). */
function projdAReconnecter(){
  return PROJD_ATTENTE ? (PROJD_ATTENTE.name || "le dossier") : "";
}
function projdReconnecter(){
  if(!PROJD_ATTENTE)
    return Promise.reject(new Error("Aucun dossier a rouvrir"));
  return projdAdopterHandle(PROJD_ATTENTE, false);
}

/* ==========================================================================
   Documents
   ========================================================================== */
function projdDocLire(outil){
  /* Le nom releve a l'ouverture passe devant le nom deduit : c'est celui d'un
     fichier dont on sait qu'il existe. */
  const vu = PROJD.documents && PROJD.documents[outil];
  const nom = (vu && vu.present && vu.fichier) || projdNomDoc(outil);
  if(!projdLie() || !nom) return Promise.resolve(null);
  if(PROJD.mode === "serveur")
    return projdApi("GET","/api/projet/doc",{chemin:PROJD.chemin, doc:outil})
      .then(function(r){ PROJD_VU[outil] = r.modifie || 0; projdVuGarder(); return r.document||null; })
      .catch(function(e){
        if(e.code === 404) return null;
        delete PROJD_VU[outil]; projdVuGarder();   // pas lu : la date gardée d'avant ne vaut plus accord pour écraser
        throw e;
      });
  if(!PROJD_HANDLE) return Promise.resolve(null);
  /* Seul un fichier absent vaut « rien » : un fichier tronque ou plein de
     marqueurs de conflit git ouvert vide serait ensuite ecrase. */
  /* la date du fichier lu tient lieu du 409 du serveur (voir projdDocEcrire) */
  return projdLireFichierHandle(PROJD_HANDLE,nom,function(t){ PROJD_VU[outil] = t; projdVuGarder(); }).catch(function(e){
    if(e && e.name === "NotFoundError") return null;
    delete PROJD_VU[outil]; projdVuGarder();
    throw e;
  });
}
/* Écraser un document que cette page n'a pas lu, ou qui a changé depuis : on demande.
   Refus : une erreur `annule` (choix de l'utilisateur, pas de repli en téléchargement). */
function projdDemanderEcraser(jamaisLu){
  const ok = typeof confirm === "function" && confirm(jamaisLu
    ? "Ce document existe déjà dans le dossier du projet, mais cette page ne l'a pas lu "+
      "(créé ailleurs, ou lecture en échec).\n\nLe remplacer par la version de cette page ?"
    : "Ce document a été modifié ailleurs (autre onglet, autre appareil ou export) "+
      "depuis que vous l'avez ouvert.\n\nÉcraser quand même avec la version de cette page ?");
  if(ok) return;
  const n = new Error(jamaisLu ? "Enregistrement annulé : le document du projet n'a pas été lu"
                               : "Enregistrement annulé : le document a été modifié ailleurs");
  n.annule = true;
  throw n;
}
function projdDocEcrire(outil, obj){
  const nom = projdNomDoc(outil);
  if(!projdLie() || !nom)
    return Promise.reject(new Error("Aucun dossier de projet rattache"));
  /* Ce qui vient d'etre ecrit est desormais la : le releve doit le dire, sinon
     l'accueil continuerait d'annoncer un dossier sans schema. */
  function note(f, quand){
    if(!PROJD.documents) PROJD.documents = {};
    PROJD.documents[outil] = {fichier:f||nom, present:true, modifie:quand||Date.now()};
    try{ projSignaler(); }catch(_){}
    return f||nom;
  }
  if(PROJD.mode === "serveur"){
    const ecrire = function(vu){
      return projdApi("PUT","/api/projet/doc",{chemin:PROJD.chemin, doc:outil, modifie:vu}, obj)
        .then(function(r){ PROJD_VU[outil] = r.modifie || 0; projdVuGarder(); return note(r.fichier, r.modifie); });
    };
    /* Document present sur le disque mais jamais lu par cette page (lecture en
       echec) : sans date, le serveur ecrirait sans controle. On demande d'abord. */
    const surDisque = PROJD.documents && PROJD.documents[outil];
    let force = false;
    if(!PROJD_VU[outil] && surDisque && surDisque.present){
      try{ projdDemanderEcraser(true); }catch(n){ return Promise.reject(n); }
      force = true;
    }
    /* 409 : le fichier a change depuis que cette page l'a lu ou ecrit (autre
       onglet, tablette, export vers le PCB). On demande avant d'ecraser.
       Jamais lu : 0, et non rien -- sans date le serveur ecrirait sans controle,
       et un fichier cree entre-temps par un autre onglet serait ecrase. */
    return ecrire(force ? undefined : (PROJD_VU[outil] || 0)).catch(function(e){
      if(e.code !== 409) throw e;
      projdDemanderEcraser(!PROJD_VU[outil]);
      return ecrire(undefined);
    });
  }
  if(!PROJD_HANDLE) return Promise.reject(new Error("Dossier plus accessible"));
  const fichier = function(){ return PROJD_HANDLE.getFileHandle(nom).then(function(fh){ return fh.getFile(); }); };
  return projdHandleAutorise(PROJD_HANDLE,true).then(function(ok){
    if(!ok) throw new Error("Acces au dossier refuse");
    /* pas de serveur pour dire 409 : la date relevee a la lecture en tient lieu */
    return fichier().then(function(f){ return f.lastModified; },
      function(e){ if(e && e.name === "NotFoundError") return null; throw e; });
  }).then(function(surDisque){
    if(surDisque !== null && surDisque !== PROJD_VU[outil]) projdDemanderEcraser(!PROJD_VU[outil]);
    return projdEcrireFichierHandle(PROJD_HANDLE,nom,obj);
  }).then(fichier).then(function(f){
    PROJD_VU[outil] = f.lastModified; projdVuGarder();
    return note(nom, f.lastModified);
  });
}
/* ==========================================================================
   Brouillon : la sauvegarde automatique, a cote du document
   --------------------------------------------------------------------------
   Toutes les 30 s, tant que le travail est modifie et qu'il a change depuis
   le dernier brouillon, l'editeur l'ecrit dans <nom>-SCH.brouillon.json (ou
   -PCB) : un fichier du projet, ignore par git (.gitignore de PROJETS), que
   l'enregistrement efface. Rien dans le navigateur : le disque fait foi.
   Le nom ne finit pas par le suffixe de l'outil : ni le releve des documents
   ni le repli « premier fichier au suffixe » ne le prennent pour le document.
   shortcut: sans projet ouvert (telechargement), pas de brouillon, ajouter un
   brouillon hors projet si on perd du travail ainsi.
   ========================================================================== */
function projdNomBrouillon(outil){
  const nom = projdNomDoc(outil);
  // sans .json final, le remplacement rendrait le document lui-meme : pas de brouillon
  return /\.json$/i.test(nom) ? nom.replace(/\.json$/i, ".brouillon.json") : "";
}
function projdBrouillonEcrire(outil, obj){
  const nom = projdNomBrouillon(outil);
  if(!projdLie() || !nom) return Promise.reject(new Error("Aucun dossier de projet rattache"));
  if(PROJD.mode === "serveur")
    return projdApi("PUT","/api/projet/doc",{chemin:PROJD.chemin, doc:outil, brouillon:1}, obj);
  if(!PROJD_HANDLE) return Promise.reject(new Error("Dossier plus accessible"));
  // sans geste de l'utilisateur, on ne redemande pas l'autorisation : on constate
  return projdHandleAutorise(PROJD_HANDLE,false).then(function(ok){
    if(!ok) throw new Error("Acces au dossier refuse");
    return projdEcrireFichierHandle(PROJD_HANDLE,nom,obj);
  });
}
/* {document, modifie} ou null s'il n'y en a pas. */
function projdBrouillonLire(outil){
  const nom = projdNomBrouillon(outil);
  if(!projdLie() || !nom) return Promise.resolve(null);
  if(PROJD.mode === "serveur")
    return projdApi("GET","/api/projet/doc",{chemin:PROJD.chemin, doc:outil, brouillon:1})
      .then(function(r){ return r.document ? {document:r.document, modifie:r.modifie||0} : null; })
      .catch(function(e){ if(e.code === 404) return null; throw e; });
  if(!PROJD_HANDLE) return Promise.resolve(null);
  return PROJD_HANDLE.getFileHandle(nom).then(function(fh){ return fh.getFile(); })
    .then(function(f){
      return f.text().then(function(txt){ return {document:JSON.parse(txt), modifie:f.lastModified||0}; });
    }).catch(function(){ return null; });
}
/* Apres l'ecriture en cours, s'il y en a une : sinon elle reposerait un
   brouillon perime juste apres l'enregistrement. */
function projdBrouillonEffacer(outil){
  const e = PROJD_BROU[outil];
  delete PROJD_BROU[outil];
  const nom = projdNomBrouillon(outil);
  if(!projdLie() || !nom) return Promise.resolve(false);
  return Promise.resolve(e && e.p).catch(function(){}).then(function(){
    if(PROJD.mode === "serveur")
      return projdApi("DELETE","/api/projet/doc",{chemin:PROJD.chemin, doc:outil, brouillon:1});
    if(!PROJD_HANDLE) return false;
    return PROJD_HANDLE.removeEntry(nom).catch(function(){});
  }).then(function(){ return true; }, function(){ return false; });
}
/* Un tour de minuterie. `sale` : le travail est-il modifie ; `doc` : la
   fonction qui le rend. Rend vrai si un brouillon a ete ecrit. */
function projdBrouillonTic(outil, sale, doc){
  const e = PROJD_BROU[outil] || (PROJD_BROU[outil] = {txt:null, p:null});
  if(!sale || e.p || !projdLie() || !projdNomBrouillon(outil)) return Promise.resolve(false);
  const obj = doc(), txt = JSON.stringify(obj);
  if(txt === e.txt) return Promise.resolve(false);
  e.p = projdBrouillonEcrire(outil, obj).then(function(){ e.txt = txt; return true; },
                                              function(){ return false; })
    .then(function(ok){ e.p = null; return ok; });
  return e.p;
}
/* A la reouverture : un brouillon plus recent que le document se propose.
   Rend son document s'il est repris, null sinon. Refuse (ou boite fermee
   d'office par le navigateur, autre onglet sur le meme projet), comme plus
   ancien que le document, il reste ou il est : le prochain enregistrement
   l'effacera ; on n'efface pas sur un « Annuler ». `occupe()` vrai (travail
   commence pendant la lecture) : rien n'est propose. */
function projdBrouillonProposer(outil, quoi, occupe){
  return projdBrouillonLire(outil).then(function(b){
    if(!b) return null;
    const d = PROJD.documents && PROJD.documents[outil];
    const docT = PROJD_VU[outil] || (d && d.present && d.modifie) || 0;
    if(b.modifie <= docT || (occupe && occupe())) return null;
    const ok = typeof confirm === "function" && confirm(
      "Un brouillon " + (quoi || "de ce document") + " plus récent que le document enregistré a été trouvé "
      + "(sauvegarde automatique, " + projdQuand(b.modifie) + ").\n\n"
      + "Le reprendre ? (Annuler : il reste sur le disque jusqu'au prochain enregistrement.)");
    return ok ? b.document : null;
  }).catch(function(){ return null; });
}
/* ==========================================================================
   Enregistrer (local) et Sauvegarder le projet (GitHub) -- WEB_SUITE
   --------------------------------------------------------------------------
   Lance par WEB_SUITE, web_cao relaie au lanceur l'envoi de PROJETS sur
   GitHub (commit + pull + push, routes /api/github*). Deux gestes, alors :
     - Enregistrer (Ctrl+S, menu Fichier, roulette tactile) et l'export du
       schema vers le PCB ecrivent le document dans le dossier du projet
       (PROJETS/CAO/<projet>), et c'est tout : rien ne part sur GitHub. Une
       retouche de derniere minute ne fait pas un commit ;
     - « Sauvegarder le projet » (Ctrl+Maj+S) enregistre le document ouvert de
       la meme facon, puis envoie tout le projet sur GitHub en un seul commit
       (schema, carte et LIB ecrits depuis le dernier envoi).
   Que l'on soit sur le PC du lanceur ou sur une tablette reliee a un
   Raspberry Pi, le projet n'a ainsi qu'un seul endroit : le depot des projets.
   Jamais de telechargement en mode WEB_SUITE.
   Sans lanceur (double-clic, serveur seul), rien ne change : enregistrer
   ecrit dans le projet ouvert, ou telecharge le fichier.
   ========================================================================== */
let PROJD_GH;                            // undefined = pas encore teste ; sinon {suite, disponible, detail}
let PROJD_GH_TEST = null;                // la requete en cours, partagee
function projdGithubTester(){
  if(PROJD_GH !== undefined) return Promise.resolve(PROJD_GH);
  if(PROJD_GH_TEST) return PROJD_GH_TEST;
  const non = {suite:false, disponible:false, detail:""};
  if(typeof fetch !== "function" || typeof location === "undefined"
     || !/^https?:$/.test(location.protocol)){
    PROJD_GH = non; return Promise.resolve(PROJD_GH);
  }
  PROJD_GH_TEST = projdApi("GET","/api/github").then(function(r){
    PROJD_GH = {suite:!!(r && r.suite !== false), disponible:!!(r && r.disponible),
                detail:String((r && r.detail) || "")};
    return PROJD_GH;
  }).catch(function(){ PROJD_GH = non; return PROJD_GH; });
  return PROJD_GH_TEST;
}
/* L'outil a-t-il ete lance par WEB_SUITE ? (promesse, puis lecture synchrone) */
function projdSuiteDispo(){
  return projdGithubTester().then(function(e){ return e.suite; });
}
function projdSuite(){ return !!(PROJD_GH && PROJD_GH.suite); }
/* Envoie PROJETS sur GitHub. Poste neuf (git sans nom ni e-mail) : on les
   demande une fois, le lanceur les range dans la config du depot PROJETS. */
function projdGithubEnvoyer(message){
  const envoi = function(){
    return projdApi("POST","/api/github/envoyer",null,{message:message||""});
  };
  return envoi().then(function(r){
    if(!r.identite) return r;
    const nom = prompt("Premier envoi depuis ce serveur.\nVotre nom pour les commits git :");
    if(!nom) return {ok:false, message:"Envoi annulé : enregistré sur le serveur seulement."};
    const email = prompt("Votre adresse e-mail (celle de votre compte GitHub) :");
    if(!email) return {ok:false, message:"Envoi annulé : enregistré sur le serveur seulement."};
    return projdApi("POST","/api/github/identite",null,{nom:nom, email:email})
      .then(function(i){ return i.ok ? envoi() : i; });
  });
}
/* Un envoi a la fois. Un enregistrement fait pendant un envoi en cours n'y
   serait pas forcement : on en relance un seul apres, qui emporte tout ce qui
   a ete ecrit entre-temps (avec le message du dernier enregistrement). */
let PROJD_ENVOI = null, PROJD_ENVOI_SUIVANT = null, PROJD_ENVOI_MSG = "";
function projdGithubEnvoyerFile(message){
  PROJD_ENVOI_MSG = message;
  if(!PROJD_ENVOI){
    const fin = function(){ PROJD_ENVOI = null; };
    PROJD_ENVOI = projdGithubEnvoyer(message).then(function(r){ fin(); return r; },
                                                   function(e){ fin(); throw e; });
    return PROJD_ENVOI;
  }
  if(!PROJD_ENVOI_SUIVANT){
    PROJD_ENVOI_SUIVANT = PROJD_ENVOI.catch(function(){}).then(function(){
      PROJD_ENVOI_SUIVANT = null;
      return projdGithubEnvoyerFile(PROJD_ENVOI_MSG);
    });
  }
  return PROJD_ENVOI_SUIVANT;
}
/* En mode WEB_SUITE, rien ne s'enregistre hors d'un projet de PROJETS. Sans
   projet du serveur ouvert, on demande ou ranger le document : un projet
   existant (on l'ouvre) ou un nouveau (on le cree dans PROJETS/CAO). Rend
   vrai si un projet du serveur est ouvert a la sortie. */
function projdProjetSuite(libelle){
  if(PROJD.mode === "serveur") return Promise.resolve(true);
  return projdListerServeur().catch(function(e){
    if(projdInjoignable(e)) throw e;     // demander un nom ne servirait a rien
    return {projets:[]};
  }).then(function(r){
    const projets = (r && r.projets) || [];
    const ici = PROJD.mode ? "Le dossier ouvert n'est pas dans PROJETS (il ne serait pas envoyé sur GitHub).\n"
                           : "Aucun projet ouvert.\n";
    const liste = projets.length
      ? "\nProjets existants : " + projets.slice(0, 12).map(function(p){ return p.nom; }).join(", ") + "\n" : "";
    const brut = prompt(ici + "Lancé par WEB_SUITE, tout s'enregistre dans un projet de PROJETS, puis part sur GitHub."
      + liste + "\nNom du projet où ranger " + libelle + " (créé s'il n'existe pas) :", projNom() || "");
    if(brut === null) return false;
    const nom = projNomValide(brut);
    if(!nom){
      alert("Nom de projet refusé : évitez \\ / : * ? \" < > | et les points en début ou fin de nom (60 caractères au plus).");
      return false;
    }
    const bas = nom.toLowerCase();
    const existe = projets.find(function(p){
      return String(p.nom).toLowerCase() === bas
          || String(p.chemin).split(/[\\/]/).pop().toLowerCase() === bas;
    });
    if(existe){
      if(!confirm("Le projet « " + existe.nom + " » existe déjà.\n\nL'ouvrir et y enregistrer "
                  + libelle + " ? (celui du projet sera remplacé)")) return false;
      return projdOuvrirServeur(existe.chemin, existe.racine).then(function(){ return true; });
    }
    return projdCreerServeur(nom, {chemin:nom}).then(function(){ return true; });
  }).catch(function(e){
    if(projdInjoignable(e)) projdAvisInjoignable();
    else projdAvis("erreur", "Rien n'est enregistré", "Projet impossible à ouvrir ou créer : " + e.message);
    return null;                         // la raison est affichee : l'appelant ne la recouvre pas
  });
}
/* Enregistrer en mode WEB_SUITE : dans un projet de PROJETS, sur le disque du
   serveur, sans rien envoyer sur GitHub. `enregistrer` rend une promesse :
   vrai si le document est bien dans le dossier du projet (sinon l'editeur a
   deja dit pourquoi). `dire` affiche une ligne d'etat, `libelle` nomme le
   document (« le schéma », « la carte »). `envoi` : vrai quand
   projdEnregistrerGithub enchaine l'envoi, l'avis ne dit alors pas « pas
   encore sur GitHub ». Rend vrai si c'est enregistre. */
function projdEnregistrerLocal(enregistrer, dire, libelle, envoi){
  const quoi = libelle || "le document";
  dire = dire || function(){};
  return projdProjetSuite(quoi).then(function(ok){
    if(ok === null) return false;
    if(!ok){
      dire("Rien n'est enregistré : aucun projet choisi.");
      projdAvis("erreur", "Rien n'est enregistré",
        "Lancé par WEB_SUITE, on n'enregistre que dans un projet de PROJETS. Votre travail reste dans l'éditeur : enregistrez de nouveau en choisissant un projet.");
      return false;
    }
    return Promise.resolve(enregistrer()).then(function(dansProjet){
      if(!dansProjet) return false;          // l'editeur a deja dit pourquoi
      if(!envoi){
        const t = "Enregistré en local, pas encore sur GitHub : « Sauvegarder le projet » l'y envoie.";
        dire(t);
        projdAvis("ok", "Enregistré en local", projdQuand(Date.now())
          + " · pas encore sur GitHub : « ☁ Sauvegarder le projet » (Ctrl+Maj+S) l'y envoie");
      }
      return true;
    });
  });
}
/* Sauvegarder le projet : le document ouvert est enregistre comme ci-dessus,
   puis tout le projet part sur GitHub en un seul commit (le lanceur ajoute
   tout ce qui a change dans PROJETS, exports locaux compris). `defaut` est le
   message du commit (ou la fonction qui le donne). Rend vrai si c'est
   enregistre. */
function projdEnregistrerGithub(enregistrer, defaut, dire, libelle){
  return projdEnregistrerLocal(enregistrer, dire, libelle, true).then(function(ok){
    if(!ok) return false;
    // une fonction : le nom du projet n'est connu qu'une fois celui-ci choisi
    const message = (typeof defaut === "function" ? defaut() : defaut)
                    || ("WEB_CAO " + new Date().toLocaleString("fr-FR"));
    return projdEnvoyerSuite(message, dire, "Projet sauvegardé").then(function(){ return true; });
  });
}
/* Ce qui vient d'etre ecrit dans PROJETS (un document de projet, ou la LIB)
   part sur GitHub, et l'avis le dit. `titre` commence la phrase de l'avis
   (« Enregistré », « Bibliothèque enregistrée ») ; `accord` (« e ») accorde
   « envoyé » avec lui. Rend vrai si l'envoi a reussi ; ne rejette jamais :
   ce qui est ecrit l'est, seul l'envoi a pu echouer. */
function projdEnvoyerSuite(message, dire, titre, accord){
  const t0 = titre || "Enregistré";
  const env = "envoyé" + (accord || "");
  dire = dire || function(){};
  return projdGithubTester().then(function(etat){
    if(!etat.disponible){
      /* Lance par WEB_SUITE, mais cet appareil n'a pas le droit d'envoyer
         (jeton du lanceur absent) : c'est sur le serveur, on dit quoi faire
         pour que l'envoi passe la prochaine fois. */
      const t = etat.detail || "Envoi sur GitHub refusé à cet appareil.";
      dire(t);
      projdAvis("partiel", t0 + " sur le serveur, pas " + env + " sur GitHub", t);
      return false;
    }
    dire(t0 + ". Envoi sur GitHub…");
    projdAvis("encours", t0 + " · envoi sur GitHub…", projdQuand(Date.now()));
    return projdGithubEnvoyerFile(message).then(function(r){
      if(r.ok){
        projdNoterEnvoi();
        dire(t0 + " et " + env + " sur GitHub.");
        projdAvis("ok", t0 + " et " + env + " sur GitHub", projdQuand(Date.now()) + " · « " + message + " »");
        return true;
      }
      /* Un refus se lit en entier (il dit quoi faire) : la barre d'etat le
         couperait, surtout sur une tablette. */
      const t = r.message || "Envoi sur GitHub refusé.";
      dire(t);
      projdAvis("erreur", t0 + " sur le serveur, mais pas " + env + " sur GitHub", t);
      return false;
    }, function(e){
      const t = "Envoi sur GitHub impossible : " + e.message;
      dire(t);
      projdAvis("erreur", t0 + " sur le serveur, mais pas " + env + " sur GitHub", t);
      return false;
    });
  });
}
/* Dernier envoi reussi sur GitHub, par projet. Garde dans ce navigateur : un
   envoi fait depuis un autre appareil n'y figure pas. */
const PROJD_ENVOI_CLE = "cao.projet.envoiGithub";
function projdNoterEnvoi(){
  try{
    const m = JSON.parse(localStorage.getItem(PROJD_ENVOI_CLE) || "{}");
    m[PROJD.chemin || (typeof projNom === "function" ? projNom() : "") || "PROJETS"] = Date.now();
    localStorage.setItem(PROJD_ENVOI_CLE, JSON.stringify(m));
  }catch(_){}
}
function projdDernierEnvoi(){
  try{
    const m = JSON.parse(localStorage.getItem(PROJD_ENVOI_CLE) || "{}");
    return m[PROJD.chemin || projNom()] || 0;
  }catch(_){ return 0; }
}

/* ==========================================================================
   Avis de sauvegarde
   --------------------------------------------------------------------------
   La barre d'etat des editeurs est coupee sur une tablette : une sauvegarde
   reussie ou ratee y passait inapercue. L'avis s'affiche en haut de l'ecran.
   `etat` : "ok" (vert), "partiel" (orange : enregistre mais pas tout), "info",
   "encours", "erreur" (rouge, reste jusqu'a ce qu'on le touche).
   ========================================================================== */
function projdAvis(etat, titre, detail, action){
  if(typeof document === "undefined" || !document.body || !document.createElement) return;
  let a = document.getElementById("projdAvis");
  if(!a){
    a = document.createElement("div");
    a.id = "projdAvis";
    a.setAttribute("role", "status");
    a.setAttribute("aria-live", "polite");
    a.onclick = function(){ a.classList.remove("on"); };
    document.body.appendChild(a);
  }
  const ico = {ok:"✓", partiel:"!", info:"i", encours:"…", erreur:"✕"}[etat] || "i";
  a.className = "on " + (etat || "info");
  a.innerHTML = '<span class="pa-ico">' + ico + '</span><span class="pa-txt"><b></b><small></small></span>';
  a.querySelector("b").textContent = titre || "";
  a.querySelector("small").textContent = detail || "";
  if(action){
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pa-action";
    b.textContent = action.libelle;
    b.onclick = action.faire;
    a.querySelector(".pa-txt").appendChild(b);
  }
  clearTimeout(projdAvis.minuterie);
  if(etat !== "erreur" && etat !== "encours")
    projdAvis.minuterie = setTimeout(function(){ a.classList.remove("on"); }, etat === "partiel" ? 9000 : 5000);
}
/* fetch rejette par un TypeError quand le serveur ne repond pas ; ses refus,
   eux, portent un code (projdApi). */
function projdInjoignable(e){ return e instanceof TypeError; }
/* Serveur arrete : le travail n'existe plus que dans la page. C'est la seule
   exception au « jamais en telechargement » de WEB_SUITE : la copie ne compte
   pas comme enregistree, le document reste « modifie ». Chaque editeur fournit
   sa projdCopieDeSecours. */
function projdAvisInjoignable(){
  projdAvis("erreur", "Serveur injoignable : rien n'est enregistré",
    "Votre travail reste dans cette page, ne la rechargez pas. Téléchargez une copie, ou relancez le serveur et enregistrez de nouveau.",
    typeof projdCopieDeSecours === "function" ? {libelle:"Télécharger une copie", faire:projdCopieDeSecours} : null);
}
/* Les boutons d'enregistrement. « Enregistrer » (`idSave`) reste toujours :
   lance par WEB_SUITE, il ecrit en local dans le projet, et son titre le dit.
   « Sauvegarder le projet » (`id`, qui appelle `action`) n'apparait que lance
   par WEB_SUITE : c'est lui qui envoie sur GitHub. */
function projdGithubBouton(id, action, idSave){
  const b = document.getElementById(id);
  if(!b) return;
  b.onclick = action;
  const s = idSave ? document.getElementById(idSave) : null;
  const titreSave = s ? s.title : "";
  const peindre = function(){
    const suite = projdSuite();
    b.style.display = suite ? "" : "none";
    if(s) s.title = suite
      ? "Écrit dans le dossier du projet (PROJETS), sans envoyer sur GitHub — « Sauvegarder le projet » s'en charge"
      : titreSave;
  };
  peindre();
  projdSuiteDispo().then(peindre);
}

/* Detache sans rien effacer sur le disque : les fichiers restent, c'est le lien
   qui se defait. */
function projdDetacher(){
  PROJD = {mode:"", chemin:"", fichier:null, documents:null};
  PROJD_HANDLE = null;
  PROJD_ATTENTE = null;
  try{ sessionStorage.removeItem(PROJD_CLE); }catch(_){}
  try{ localStorage.removeItem(PROJD_CLE); }catch(_){}
  try{ projSignaler(); }catch(_){}
}

/* ==========================================================================
   Reprise au chargement
   --------------------------------------------------------------------------
   On retrouve le dossier de la derniere fois. En mode « dossier », si
   l'autorisation n'est plus acquise, on ne la redemande pas ici : une demande
   sans geste de l'utilisateur echoue de toute facon. L'accueil affichera alors
   le dossier comme a reconnecter.
   ========================================================================== */
function projdReprendre(){
  let garde = null;
  try{ garde = JSON.parse(sessionStorage.getItem(PROJD_CLE)||"null"); }catch(_){}
  if(!garde) try{ garde = JSON.parse(localStorage.getItem(PROJD_CLE)||"null"); }catch(_){}
  if(!garde || !garde.mode) return Promise.resolve(null);
  if(garde.mode === "serveur")
    /* Une panne passagère du serveur (500, coupure, corps illisible) n'est pas un projet disparu :
       rendre null le refermait pour tous les onglets, et Ctrl+S téléchargeait alors « carte.json ». */
    return projdOuvrirServeur(garde.chemin).catch(function(e){
      return (e instanceof TypeError || !e || !e.code || e.code >= 500) ? undefined : null;
    });
  return projdHandleRelire(garde.chemin).then(function(h){
    if(!h) return null;
    return projdHandleAutorise(h,false).then(function(ok){
      if(!ok){
        /* Le dossier est retrouve mais l'autorisation s'est perdue : on le met
           de cote plutot que de l'oublier, et l'accueil proposera de le rouvrir
           d'un clic -- un clic, c'est ce qui manquait. */
        PROJD_ATTENTE = h;
        try{ projSignaler(); }catch(_){}
        return null;
      }
      PROJD_HANDLE = h;
      return projdLireFichierHandle(h,PROJD_FICHIER).then(function(f){
        return projdSonderDossier(h,f).then(function(docs){
          return projdAdopter("dossier", garde.chemin || h.name, f, docs);
        });
      }).catch(function(){ return null; });
    });
  }).catch(function(){ return null; });
}
/* Un projet sans dossier n'existe que dans la mémoire du navigateur, et
   c'est ainsi que renaissent les mauvaises versions : on le referme. Seul
   le disque fait foi. Un dossier en attente d'autorisation, lui, est bien
   un dossier : on le garde, l'accueil propose de le rouvrir. */
function projdReprendreOuFermer(){
  return projdReprendre().then(function(r){
    if(r === null && !PROJD_ATTENTE && typeof projNom === "function" && projNom()
       && typeof projFermer === "function") projFermer();
    return r;
  });
}
/* La reprise, pour qui doit l'attendre : l'export du schema vers le PCB ne
   touche a la carte qu'une fois le dossier du projet rattache. */
let PROJD_REPRISE_P = null;
function projdPret(){ return PROJD_REPRISE_P || Promise.resolve(null); }
try{
  if(typeof window !== "undefined" && typeof document !== "undefined"){
    if(document.readyState === "loading")
      PROJD_REPRISE_P = new Promise(function(fin){
        document.addEventListener("DOMContentLoaded", function(){ fin(projdReprendreOuFermer()); });
      });
    else PROJD_REPRISE_P = projdReprendreOuFermer();
  }
}catch(_){}
