"use strict";
/* =============================================================================
   visionneuse IPC-2581 — 06-demarrage.js
   Ouvrir un fichier, câbler les boutons, retrouver ses réglages, et remettre
   la carte en place au retour d'un autre outil.

   Trois façons d'ouvrir, et une seule route derrière : le bouton, le
   glisser-déposer, et la reprise de session. C'est charger() qui les rejoint.
   ============================================================================= */

/* ==========================================================================
   Réglages de l'utilisateur
   Ils appartiennent à la personne, pas au navigateur : commun/profils.js les
   range dans profils/<nom>.json dès qu'un serveur est là. Ce qu'on garde, ce
   sont des préférences d'affichage — jamais la carte elle-même.
   ========================================================================== */
const PREF="ipc2581";
const PREF_FICHIERS=100;                       // cartes Gerber dont on garde l'empilage saisi

function prefEcrire(){
  if(typeof profEcrire!=="function")return;
  const cachees=[], montrees=[], cal=V.modele&&V.modele.calques||{};
  for(const c of V.couches)if(!c.visible)cachees.push(c.nom);else if(cal[c.nom]&&cal[c.nom].cache)montrees.push(c.nom);
  /* Toutes les cartes lues en Gerber ont les mêmes noms de couche (TOP, L2…) : leurs
     saisies d'empilage se rangent par fichier, et celles des autres restent */
  const p=prefLire()||{}, parF=Object.assign({},p.surFichier);
  let sur=V.sur;
  if(V.modele&&V.modele.origine){
    const {sim,...ici}=V.sur||{};
    sur=Object.assign({},p.sur);
    if(sim)sur.sim=sim;else delete sur.sim;
    delete parF[V.fichier];
    if(Object.values(ici).some(t=>Object.keys(t).length))parF[V.fichier]=ici;   // en dernier : le plus récent
    for(const k of Object.keys(parF).slice(0,-PREF_FICHIERS))delete parF[k];
  }
  profEcrire(PREF,{aff:V.aff,flip:V.vue.flip,cachees,montrees,sur,surFichier:parF});
}
function prefLire(){
  if(typeof profLire!=="function")return null;
  const p=profLire(PREF);
  return (p&&typeof p==="object")?p:null;
}
/* Les réglages s'appliquent à la carte qui vient d'arriver : les couches se
   désignent par leur nom, le seul repère qui survive d'un fichier à l'autre. */
function prefAppliquer(){
  const p=prefLire();
  if(!p)return;
  if(p.aff)for(const k in V.aff)if(k in p.aff)V.aff[k]=!!p.aff[k];
  V.vue.flip=!!p.flip;
  if(Array.isArray(p.cachees)){
    const cachees=new Set(p.cachees);
    for(const c of V.couches)if(cachees.has(c.nom))c.visible=false;
    if(Array.isArray(p.montrees))for(const c of V.couches)if(p.montrees.includes(c.nom))c.visible=true;
  }
  boutonsEtat();
}
/* Les valeurs d'empilage saisies faute de les trouver dans le fichier. Elles
   se relisent AVANT que le modèle ne soit dressé — c'est ltPreparer() qui s'en
   sert —, d'où un chargement à part de celui des réglages d'affichage. */
function prefSurcharges(modele,nom){
  V.sur={cu:{},gap_t:{},gap_er:{},role:{}};
  const p=prefLire();
  if(!p)return;
  const s=(modele&&modele.origine?(p.surFichier||{})[nom||modele.fichier]:p.sur)||{};
  for(const quoi of ["cu","gap_t","gap_er"]){
    const t=s[quoi];
    if(!t||typeof t!=="object")continue;
    for(const cle in t){
      const v=+t[cle];
      if(isFinite(v)&&v>=LT_BORNES[quoi][0]&&v<=LT_BORNES[quoi][1])V.sur[quoi][cle]=v;
    }
  }
  if(s.role&&typeof s.role==="object"){
    for(const cle in s.role){
      const r=String(s.role[cle]||"").toLowerCase();
      if(r==="plan"||r==="signal"||r==="gnd"||r==="pwr")V.sur.role[cle]=r;
    }
  }
  /* Les options de modèle, fichier par fichier (07-simulation.js,
     `simModelesIpc`) : relues par leur norme, ce qui n'en est pas tombe. */
  if(p.sur&&typeof simModelesIpcRelire==="function"){
    const sim=simModelesIpcRelire(p.sur.sim);
    if(sim)V.sur.sim=sim;
  }
}
/* Les autres cartes Gerber dont l'empilage saisi va à celle-ci : mêmes couches, mêmes
   intervalles. Un fichier renommé, ou une nouvelle version, le reprend d'un clic (05-panneaux.js) */
function prefReprises(){
  if(!V.modele||!V.modele.origine)return [];
  const ici=new Set([...LT.cu.map(e=>e.nom),...LT.gap.filter(Boolean).map(g=>g.cle)]);
  return Object.entries((prefLire()||{}).surFichier||{}).filter(([nom,s])=>nom!==V.fichier&&s
    &&Object.values(s).every(t=>Object.keys(t||{}).every(k=>ici.has(k)))).map(e=>e[0]).reverse();
}
function boutonsEtat(){
  const bt=function(id,on){
    const b=document.getElementById(id);
    if(b)b.classList.toggle("on",!!on);
  };
  bt("bRefs",V.aff.refs); bt("bTrous",V.aff.trous); bt("bPlans",V.aff.plans);
  bt("bFlip",V.vue.flip);
  const t=document.getElementById("bFlipTxt");
  if(t)t.textContent=V.vue.flip?"Dessus":"Dessous";
}

/* ==========================================================================
   Ouverture
   ========================================================================== */
function attente(on,titre,detail){
  const el=document.getElementById("attente");
  if(!el)return;
  el.hidden=!on;
  if(titre)document.getElementById("attenteTitre").textContent=titre;
  document.getElementById("attenteDetail").textContent=detail||"";
}
function erreur(msg){
  const el=document.getElementById("depotErr");
  if(el)el.textContent=msg||"";
  if(!msg)return;
  /* L'écran d'accueil s'efface dès qu'une carte est ouverte : le message
     n'aurait alors personne pour le lire. Il passe par le pied de page, où la
     première ligne suffit à dire ce qui a manqué. */
  hint(V.modele?("Échec : "+String(msg).split(/\r?\n/)[0]):"Échec de l'ouverture.");
}

async function charger(fichiers){
  const fichier=fichiers&&fichiers[0];
  if(!fichier)return;
  erreur("");
  /* Le fichier est envoyé au serveur et parsé là-bas : quelques secondes sur
     une carte de fabrication, et un écran muet passerait pour un plantage. */
  attente(true,"Lecture de "+fichier.name+"…",
          /\.json$/i.test(fichier.name)
            ? "relecture d'un modèle déjà traduit"
            : /\.(xml|cvg|ipc|ipc2581)$/i.test(fichier.name)
              ? "le parseur travaille sur le serveur"
              : fichiers.length+" fichier(s) à lire");
  hint("Lecture de "+fichier.name+"…");
  try{
    const modele=await apiCharger(fichiers);
    poser(modele,modele.origine?modele.fichier:fichier.name);
    let dit="« "+V.fichier+" » ouvert : "+mdlEntier(modele.stats.composants)
      +" composant(s), "+mdlEntier(modele.stats.pistes)+" piste(s).";
    /* Ce qui manque à l'empilage se dit ici, à l'ouverture : c'est le moment
       où l'on peut encore le compléter avant de lire une impédance en croyant
       qu'elle vient du fichier. Le panneau « La carte » porte les cases. */
    const man=ltManques();
    if(man.total||man.aucunPlan)
      dit+=" Empilage incomplet ("+(man.total||"aucun plan de référence")
        +(man.total?" valeur(s) absente(s)":"")
        +") : complétez-le dans « La carte » pour l'impédance.";
    const av=(modele.avertissements||[]).length;
    if(av)dit+=" "+av+" remarque(s) de lecture dans « La carte ».";
    hint(dit);
    resize(); fit();          // un message sur deux lignes rétrécit la vue : la carte s'y recadre
    if(typeof profNoterDocument==="function")profNoterDocument(PREF,fichier.name);
    if(V.modele&&V.modele.nets&&V.modele.nets.length>0&&typeof ouvrirModalNets==="function"){
      ouvrirModalNets();
    }
  }catch(e){
    erreur(e.message||String(e));
    document.getElementById("accueil").hidden=!!V.modele;
  }finally{
    attente(false);
  }
}

/* Ce que fait un modèle une fois arrivé : il devient la carte affichée. Le
   même chemin sert à l'ouverture d'un fichier et à la reprise de session. */
function poser(modele,nom,vue){
  if(typeof cmpFermer==="function")cmpFermer();   // une autre carte : la comparaison ne tient plus
  /* Les valeurs d'empilage saisies d'abord : mdlCharger() dresse l'empilage de
     calcul en s'en servant. */
  prefSurcharges(modele,nom);
  mdlCharger(modele,nom);
  prefAppliquer();
  pnlTout();
  document.getElementById("accueil").hidden=true;
  if(vue&&vue.scale>0){ V.vue.scale=vue.scale; V.vue.ox=vue.ox; V.vue.oy=vue.oy;
                        V.vue.flip=!!vue.flip; boutonsEtat(); dessiner(); }
  else fit();

  // Synchroniser la simulation PDN et les références SI avec les classes de nets de la carte chargée
  if(typeof simAppliquerPrereglagesClassesNets==="function"){
    simAppliquerPrereglagesClassesNets();
  }
  if(typeof simRafraichir==="function"){
    simRafraichir(true);
  }
}

/* ==========================================================================
   Exports
   ========================================================================== */
function telecharger(blob,nom){
  const url=URL.createObjectURL(blob);
  const a=document.createElement("a");
  a.href=url; a.download=nom;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function(){URL.revokeObjectURL(url);},4000);
}
function nomBase(){
  const repli=(V.fichier||"carte").replace(/\.[^.]+$/,"")||"carte";
  /* Avec un projet ouvert, les exports portent son nom — « carte PIR-IPC.json »
     comme le schéma porte « carte PIR-SCH.json ». Sans projet, le nom du
     fichier ouvert, exactement comme avant. */
  return (typeof projBase==="function")?projBase(PREF,repli):repli;
}
/* Avec un dossier de projet rattaché, la carte lue s'y range à côté du schéma
   et du circuit imprimé ; sans dossier, elle se télécharge comme avant. Le
   repli n'est pas un luxe : sur un .json rouvert en double-clic, aucun accès
   disque n'est possible.

   Un modèle traduit pèse lourd — 8 Mo pour une 4 couches de taille moyenne —
   et la voie serveur plafonne à 16 Mo (MAX_PROJET, web_cao). Au-delà,
   l'écriture est refusée et le téléchargement prend le relais, en le disant. */
function exportJson(){
  if(!V.modele){ hint("Aucune carte ouverte : rien à enregistrer."); return Promise.resolve(false); }
  if(typeof projdSuiteDispo!=="function")return exportJsonClassique();
  /* Lancé par WEB_SUITE : la seule sauvegarde est le projet de PROJETS puis
     GitHub (commun/projet-disque.js), jamais un téléchargement. */
  return projdSuiteDispo().then(function(suite){
    if(!suite)return exportJsonClassique();
    return projdEnregistrerGithub(function(){return exportJsonProjet(false);},
      function(){const p=(typeof projNom==="function"&&projNom())||"";
        return "Carte IPC-2581 "+(p?p+" ":"")+new Date().toLocaleString("fr-FR");},
      hint,"la carte IPC-2581");
  });
}
function exportJsonClassique(){
  if(typeof projdLie==="function"&&projdLie())return exportJsonProjet(true);
  exportJsonTelecharger();
  return Promise.resolve(false);
}
/* Range le modèle dans le dossier du projet. `repli` : en cas d'échec,
   télécharger à la place (jamais en mode WEB_SUITE). */
function exportJsonProjet(repli){
  return projdDocEcrire(PREF,JSON.parse(modeleTexte())).then(function(nom){
    if(typeof profNoterDocument==="function")profNoterDocument(PREF,nom);
    hint("Carte rangée dans le dossier du projet ("+nom+").");
    if(typeof projdAvis==="function")
      projdAvis("ok","Carte IPC-2581 rangée dans le projet",nom+" · "+projdQuand(Date.now()));
    return true;
  }).catch(function(e){
    if(!repli){
      hint("Écriture refusée : "+e.message+" — rien n'est enregistré.");
      if(typeof projdAvis==="function")
        projdAvis("erreur","Carte IPC-2581 pas enregistrée dans le projet",e.message);
      return false;
    }
    hint("Écriture refusée : "+e.message+" — export en téléchargement.");
    exportJsonTelecharger();
    return false;
  });
}
function exportJsonTelecharger(){
  telecharger(new Blob([modeleTexte()],{type:"application/json"}),nomBase()+".json");
  hint("Modèle exporté : il se rouvre ici sans serveur.");
}
function exportPng(){
  if(!V.modele)return;
  const k=2, W=cv.clientWidth, H=cv.clientHeight;
  const o=document.createElement("canvas");
  o.width=Math.round(W*k); o.height=Math.round(H*k);
  peindre(o.getContext("2d"),k,o.width,o.height);
  o.toBlob(function(b){
    if(b)telecharger(b,nomBase()+".png");
    hint("Image exportée.");
  },"image/png");
}

/* ==========================================================================
   Câblage
   ========================================================================== */
(function(){
  const champ=document.getElementById("fichier");
  const ouvrir=function(){ champ.click(); };
  document.getElementById("bOuvrir").onclick=ouvrir;
  document.getElementById("bOuvrir2").onclick=ouvrir;
  /* La zone de dépôt entière ouvre le sélecteur : elle dit « cliquez pour le
     choisir », et viser le bouton n'est pas ce qu'on lit. */
  document.getElementById("depot").onclick=function(e){
    if(e.target.tagName!=="BUTTON")ouvrir();
  };
  champ.addEventListener("change",function(){
    const L=[...(champ.files||[])];       // copié : vider le champ vide aussi sa liste
    if(L.length)charger(L);
    champ.value="";                       // rouvrir le même fichier reste possible
  });

  /* Glisser-déposer sur toute la page : viser une zone de dépôt qu'on ne voit
     plus une fois la carte ouverte n'aurait pas de sens. */
  const depot=document.getElementById("depot");
  const survol=function(on){ if(depot)depot.classList.toggle("survol",on); };
  document.addEventListener("dragover",function(e){
    e.preventDefault(); e.dataTransfer.dropEffect="copy"; survol(true);
  });
  document.addEventListener("dragleave",function(e){
    if(e.relatedTarget===null)survol(false);
  });
  document.addEventListener("drop",function(e){
    e.preventDefault(); survol(false);
    const L=[...((e.dataTransfer&&e.dataTransfer.files)||[])];
    if(L.length)charger(L);
  });

  document.getElementById("bJson").onclick=exportJson;
  /* Lancé par WEB_SUITE, « Exporter .json » devient la sauvegarde du projet :
     écrite dans PROJETS, puis envoyée sur GitHub. */
  if(typeof projdSuiteDispo==="function")projdSuiteDispo().then(function(suite){
    if(!suite)return;
    const b=document.getElementById("bJson");
    b.innerHTML="☁ Enregistrer (projet + GitHub) <kbd>Ctrl+S</kbd>";
    b.title="Lancé par WEB_SUITE, seule sauvegarde : range la carte traduite dans le dossier du projet (PROJETS), puis l'envoie sur GitHub";
  });
  /* Ctrl+S enregistre la carte (la roulette tactile passe aussi par là). */
  document.addEventListener("keydown",function(e){
    if((e.ctrlKey||e.metaKey)&&!e.altKey&&String(e.key).toLowerCase()==="s"){
      e.preventDefault();
      exportJson();
    }
  });
  document.getElementById("bPng").onclick=exportPng;
  /* sans carte, Ajuster et Dessous ne font rien : on le dit, au lieu de laisser le message
     d'un autre bouton (« pas de plans ») au pied de page */
  const sansCarte=f=>function(){ if(!V.modele)hint("Aucune carte ouverte : ouvrez un fichier IPC-2581."); f(); };
  document.getElementById("bFit").onclick=sansCarte(fit);
  document.getElementById("bMesure").onclick=function(){mesurer();};
  document.getElementById("bFlip").onclick=sansCarte(basculerFace);
  document.getElementById("bRefs").onclick=function(){basculer("refs","bRefs");};
  document.getElementById("bTrous").onclick=function(){basculer("trous","bTrous");};
  document.getElementById("bPlans").onclick=function(){basculer("plans","bPlans");};

  document.getElementById("bCchTout").onclick=function(){pnlCouchesToutes(true);};
  document.getElementById("bCchRien").onclick=function(){pnlCouchesToutes(false);};
  document.getElementById("bCchCuivre").onclick=function(){pnlCouchesToutes(false,true);};
  document.getElementById("filtreNets").addEventListener("input",pnlNets);
  document.getElementById("filtreComps").addEventListener("input",pnlComps);
  document.getElementById("bNetRien").onclick=choisirRien;

  /* Modale et barre d'outils de classification des nets (PWR, GND, Signal) */
  const bClas=document.getElementById("bClasserNets");
  if(bClas)bClas.onclick=function(){if(typeof ouvrirModalNets==="function")ouvrirModalNets();};
  const bNetClas=document.getElementById("bNetClasser");
  if(bNetClas)bNetClas.onclick=function(){if(typeof ouvrirModalNets==="function")ouvrirModalNets();};

  const bModFerm=document.getElementById("bModaleNetsFermer");
  if(bModFerm)bModFerm.onclick=function(){if(typeof fermerModalNets==="function")fermerModalNets();};
  const bModAnn=document.getElementById("bModaleNetsAnnuler");
  if(bModAnn)bModAnn.onclick=function(){if(typeof fermerModalNets==="function")fermerModalNets();};
  const bModVal=document.getElementById("bModaleNetsValider");
  if(bModVal)bModVal.onclick=function(){if(typeof validerModalNets==="function")validerModalNets();};

  const bModAuto=document.getElementById("bModaleAutoDetect");
  if(bModAuto)bModAuto.onclick=function(){if(typeof reinitialiserAutoDetectionModaleNets==="function")reinitialiserAutoDetectionModaleNets();};
  const bModSig=document.getElementById("bModaleToutSignal");
  if(bModSig)bModSig.onclick=function(){if(typeof toutSignalModaleNets==="function")toutSignalModaleNets();};

  const inRechMod=document.getElementById("rechercheModaleNets");
  if(inRechMod){
    inRechMod.addEventListener("input",function(){
      MODALE_NETS_RECHERCHE=inRechMod.value;
      if(typeof rendreModalNets==="function")rendreModalNets();
    });
  }

  const grpF=document.getElementById("grpFiltreModale");
  if(grpF){
    grpF.querySelectorAll("[data-filtre]").forEach(function(b){
      b.onclick=function(){
        MODALE_NETS_FILTRE=b.dataset.filtre;
        if(typeof mettreAJourBoutonsFiltreModale==="function")mettreAJourBoutonsFiltreModale();
        if(typeof rendreModalNets==="function")rendreModalNets();
      };
    });
  }

  const kpiBox=document.getElementById("modaleNetsKpi");
  if(kpiBox){
    kpiBox.querySelectorAll(".kpi-chip").forEach(function(c){
      c.onclick=function(){
        if(c.dataset.filter){
          MODALE_NETS_FILTRE=c.dataset.filter;
          if(typeof mettreAJourBoutonsFiltreModale==="function")mettreAJourBoutonsFiltreModale();
          if(typeof rendreModalNets==="function")rendreModalNets();
        }
      };
    });
  }

  const barF=document.getElementById("barFiltreClassesNets");
  if(barF){
    barF.querySelectorAll("[data-filtre-classe]").forEach(function(b){
      b.onclick=function(){
        PNL_NETS_CLASSE_FILTRE=b.dataset.filtreClasse;
        if(typeof pnlNets==="function")pnlNets();
      };
    });
  }

  window.addEventListener("resize",resize);
})();

/* ==========================================================================
   La carte du projet
   --------------------------------------------------------------------------
   Un dossier de projet porte le schéma, le circuit imprimé, et — depuis que
   cet outil existe — la carte livrée par le fabricant : « carte PIR-IPC.json ».
   Rien n'oblige à en avoir une ; s'il y en a une, on la remet en place en
   arrivant, comme les deux éditeurs rouvrent la leur.

   Ce qui est déjà ouvert l'emporte : une carte reprise de la session ou un
   fichier déposé pendant la lecture ne doit pas être effacé par le disque.
   ========================================================================== */
let IPC_PROJET_LU=false;

function ipcChargerProjet(){
  if(IPC_PROJET_LU)return;
  if(typeof projdLie!=="function")return;
  /* Dossier retrouvé mais autorisation perdue : une demande sans geste de
     l'utilisateur échoue, et il n'y a pas de geste à offrir ici. On le dit. */
  if(!projdLie()){
    const a=(typeof projdAReconnecter==="function")?projdAReconnecter():"";
    if(a)hint("Dossier « "+a+" » à rouvrir : passez par l'accueil.");
    return;
  }
  IPC_PROJET_LU=true;
  projdDocLire(PREF).then(function(d){
    if(!d)return;                 // projet sans carte de fabricant : rien à faire
    if(V.modele)return;           // une carte est déjà là : on n'écrase pas
    if(!Array.isArray(d.couches))
      throw new Error("ce fichier n'est pas un modèle de carte");
    poser(d,(typeof projdNomDoc==="function")?projdNomDoc(PREF):"carte-IPC.json");
    hint("Carte du projet ouverte : « "+V.fichier+" ».");
  }).catch(function(e){
    IPC_PROJET_LU=false;          // un échec ne condamne pas les essais suivants
    hint("Carte du projet illisible : "+e.message);
  });
}
try{ projSurChangement(ipcChargerProjet); }catch(_){}

/* ==========================================================================
   Démarrage
   ========================================================================== */
(function(){
  boutonsEtat();
  pnlTout();
  resize();

  /* Le travail suit d'un outil à l'autre (commun/session.js). Une carte
     traduite pèse parfois plus que ne tient sessionStorage : on ne met de côté
     que ce qui passe, et on le dit plutôt que de faire semblant. */
  const repris=(typeof sessBrancher==="function")?sessBrancher(PREF,function(){
    if(!V.modele)return null;
    const etat={modele:V.modele,fichier:V.fichier,
                vue:{scale:V.vue.scale,ox:V.vue.ox,oy:V.vue.oy,flip:V.vue.flip}};
    /* trop gros : l'ancienne carte mise de côté reviendrait au retour */
    if(typeof sessTient==="function"&&!sessTient(etat)){sessEffacer(PREF);return null;}
    return etat;
  }):null;

  if(repris&&repris.etat&&repris.etat.modele){
    try{
      poser(repris.etat.modele,repris.etat.fichier,repris.etat.vue);
      hint("Carte reprise : « "+V.fichier+" ».");
    }catch(e){
      hint("La carte mise de côté n'a pas pu être relue : "+e.message);
    }
  }else{
    hint("Ouvrez un fichier IPC-2581 pour commencer.");
    /* Sonder le serveur tout de suite : mieux vaut apprendre qu'il manque
       avant d'avoir choisi un fichier de quarante mégaoctets. */
    if(typeof apiConnecter==="function")
      apiConnecter().catch(function(e){ erreur(e.message); });
  }

  ipcChargerProjet();

  /* Changer d'utilisateur change les réglages d'affichage, pas la carte. */
  if(typeof profSurChangement==="function")
    profSurChangement(function(){
      if(!V.modele)return;
      const cal=V.modele.calques||{};
      for(const c of V.couches)c.visible=!(cal[c.nom]&&cal[c.nom].cache);
      prefAppliquer(); pnlCouches(); dessiner();
    });
})();
