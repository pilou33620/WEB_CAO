/* =============================================================================
   commun/tuto-simulation.js — les guides pas à pas des simulations et contrôles
   Un bouton « ? Guide » sur chaque onglet du panneau Simulation (éditeur PCB,
   visionneuse IPC-2581) et dans chaque fenêtre de contrôle (DRC, règles, ERC,
   placement, échauffement, bus) lance une courte visite : quelques bulles qui
   MONTRENT où régler, quoi lancer et comment lire le résultat. Elles ne touchent
   ni à la carte ni à la sélection.

   Le moteur est celui du mode tuto (commun/tuto.js, `tutoVisiter`) : une étape
   dont l'élément n'existe pas dans la page saute ; un élément présent mais
   caché (le panneau Résultats avant le premier calcul) donne une bulle centrée.
   Les boutons se posent tout seuls, par un observateur du DOM : les fenêtres et
   le panneau se reconstruisent à chaque ouverture, on n'a rien à brancher dans
   leur code.
   ============================================================================= */
(function tutoSimInit(){
  const SERVEUR="Il faut le serveur (<kbd>demarrer_WEB_CAO</kbd>).";
  const calculer=(sel,quoi)=>({sel,titre:"Lancer",texte:quoi});
  const sortie=texte=>({sel:"#simSortie",titre:"Lire le résultat",texte:texte+
    " <i>Le panneau Résultats paraît au premier calcul.</i>"});
  const masse={sel:"#simRefBar",titre:"La masse de référence",
    texte:"Les nets comptés comme plan de retour, proposés par la carte. Un clic sur un net l'ajoute ou l'enlève."};
  const suivre={sel:"#simAuto",titre:"Suivre la sélection",
    texte:"Cochée, l'analyse se relance à chaque changement de sélection, après un court repos."};
  const rapport={sel:"#simRapport",titre:"Le rapport",
    texte:"📋 Rapport : la piste, l'empilage, les réglages, les résultats et le diagnostic, à copier ou imprimer en PDF."};

  /* Les analyses du panneau Simulation, par clé de SIM_ANALYSES. */
  const SIM_GUIDES={
    impedance:[
      {titre:"Impédance : ce qu'on calcule",
       texte:"Le Z₀ de chaque tronçon de la piste sélectionnée (section droite résolue par méthode des moments), puis les paramètres S de toute la liaison, coudes et vias compris. "+
             "<b>Avant</b> : sélectionner la piste (<kbd>Maj</kbd>+clic la prend entière). "+SERVEUR},
      masse,
      {sel:"#simZCible",titre:"La cible",
       texte:"L'impédance visée et sa tolérance. Chaque tronçon est jugé contre elles."},
      {sel:"#simFc",titre:"Fréquence et bande",
       texte:"f₀ sert au Z₀ et aux pertes ; la <b>Bande S</b> (début → fin, points) aux courbes S₁₁ et S₂₁."},
      calculer("#simGo","<b>▶ Calculer</b> envoie la sélection au serveur."),
      suivre,
      sortie("Le tableau des tronçons (Z₀, retard, pertes) et les courbes S. Sur la carte : bleu dans la tolérance, rouge trop haut (piste trop étroite ou trop loin du plan), vert trop bas (trop large ou trop près) : le vert ne veut pas dire « bon »."),
      rapport],
    diff:[
      {titre:"Z différentielle : ce qu'on calcule",
       texte:"La Z différentielle d'une paire (2 × Z impair) et sa Z de mode commun, tronçon par tronçon, à l'écart réel des deux pistes. "+
             "<b>Avant</b> : sélectionner une piste de la paire, le partenaire est proposé. "+SERVEUR},
      {sel:"#simDiffPick1",titre:"Les deux brins",
       texte:"🎯 puis clic sur la carte pour désigner chaque brin, ou le nom de son net. ⇄ échange P et N."},
      {sel:"#simZDiffCible",titre:"La cible",
       texte:"100 Ω par défaut ; 90 Ω pour l'USB 2.0, 100 Ω pour l'Ethernet. La tolérance juge chaque tronçon."},
      {sel:"#simDiffModeSdd",titre:"Les modes",
       texte:"Sdd (différentiel), Scd (conversion de mode), Scc (mode commun) : les courbes S mixtes à tracer."},
      masse,
      calculer("#simGo","<b>▶ Calculer</b> résout la paire."),
      sortie("Zdiff et Zcommun par tronçon, courbes S mixtes ; la paire se colore sur la carte comme sous Impédance. Un longement non déclaré est un renseignement, pas une erreur."),
      rapport],
    crosstalk:[
      {titre:"Crosstalk : ce qu'on calcule",
       texte:"Ce que la piste sélectionnée (l'agresseur) injecte dans chaque voisine : NEXT au bout proche, FEXT au bout lointain, en % de son amplitude. "+
             "<b>Avant</b> : sélectionner l'agresseur, ou rien pour passer toute la carte. "+SERVEUR},
      {sel:"#simXtTr",titre:"Le temps de montée",
       texte:"Le FEXT varie comme 1/t<sub>r</sub>. Laissé vide, il vient de la classe du net."},
      {sel:"#simXtOrange",titre:"Les seuils",
       texte:"Vert sous 3 %, orange jusqu'à 7 %, rouge au-delà, par défaut ; chacun se règle."},
      calculer("#simXtGo","<b>▶ Analyser la piste</b> : l'agresseur sélectionné."),
      {sel:"#simXtCarteGo",titre:"Toute la carte",
       texte:"<b>▶ Toute la carte</b> : chaque net contre ses voisins, sans sélection."},
      sortie("Une ligne par victime, jugée sur le pire de ses deux bouts ; les statuts se peignent sur la carte. NEXT et FEXT ne s'additionnent pas : ils ne tombent pas au même point."),
      rapport],
    retour:[
      {titre:"Current Return Path : ce qu'on voit",
       texte:"Le courant de retour du net sélectionné, dans le plan juste dessous, animé sur la carte ; et pour chaque via qui change de couche, les vias de masse qui referment le retour et l'inductance de la boucle. "+
             "Le dessin et le bilan sont immédiats ; la fiche des vias, dans Résultats, demande le serveur."},
      {sel:"#bclCibleBox",titre:"Net ou composant",
       texte:"Tapez un net ou un repère, ou <b>Sélection</b> pour prendre ce qui est choisi sur la carte. Un signal montre son retour, un rail ses condensateurs, un composant les deux. Dessous : ce qui ne va pas et quoi faire. Le reste est dans <b>Avancé</b>."},
      {sel:"#simBoucles .pnl-bar",titre:"Avancé : le retour sur la carte",faire:()=>{const d=document.querySelector("#simCtl .simAvance");if(d)d.open=true;},
       texte:"<b>pistes</b> : le signal (jaune) et son retour (bleu) qui revient dessous en sens inverse ; la bande bleue tient 80 % du courant (±3h). En rouge, le plan manque : le retour fait le détour dessiné en orange, et la boucle qu'il ouvre est chiffrée. "+
             "<b>vias</b> : le retour de chaque via sélectionné vers ses vias de masse."},
      {sel:"#bclPiloteBox",titre:"Le pilote",
       texte:"Le courant part de la broche qui émet : devinée d'après le schéma (type de broche, ou nom : TX, SO, MOSI…), sinon à choisir ici. Le choix est gardé avec la carte."},
      {sel:"#simFc",titre:"Fréquence, front, amplitude",
       texte:"Ils décident de ce qui compte comme long et du rayonnement estimé, pas de l'inductance."},
      masse,
      calculer("#simGo","<b>▶ Calculer</b> cherche le retour de chaque via."),
      sortie("Via / Couches / Retour / L boucle / Vias de masse : un clic sur une ligne allume son chevelu de retour. « aucun » ou « plan→plan » en rouge appelle un via de masse ou une même référence des deux côtés."),
      rapport],
    decouplage:[
      {titre:"Boucles de découplage : ce qu'on voit",
       texte:"Chaque condensateur entre un rail et la masse, et sa boucle vers la broche d'alimentation de son CI : aire, inductance, résonance, animées sur la carte. Jaune : la couche du condensateur ; bleu : le plan ; un cercle par via emprunté. Elles suivent la carte quand on déplace un condensateur."},
      {sel:"#bclCibleBox",titre:"Net ou composant",
       texte:"Tapez un rail ou un repère pour ne voir que ses boucles ; vide, toute la carte. Dessous : le verdict et le conseil, chiffré quand un via de masse ferait gagner."},
      {sel:"#simCtl .simAvance",titre:"Avancé : animer, vérifier",faire:()=>{const d=document.querySelector("#simCtl .simAvance");if(d)d.open=true;},
       texte:"<b>animer</b> fait circuler le courant. <b>Vérifier au serveur</b> refait le calcul au serveur, puis l'audit de la carte : la règle Découplage remplit la colonne Verdict. "+SERVEUR},
      {sel:"#bclTable",titre:"Le tableau",
       texte:"L = géométrie de la boucle + ESL du condensateur (« LIB » quand sa fiche la donne, « typ. » sinon). La couleur juge la géométrie seule : vert sous 2 nH, rouge au-delà de 5 nH."},
      {sel:"#bclTable",titre:"Rien n'apparaît ?",
       texte:"Sous le tableau, le constat dit pourquoi : condensateur sans masse, rail au nom non reconnu, pas de CI sur le rail. <b>⚡ c'est un rail</b> rattache un net à la classe Alimentation : il compte alors ici et dans l'audit."},
      rapport],
    bus:[
      {titre:"Bus synchrone : ce qu'on calcule",
       texte:"La fermeture temporelle d'un bus (SPI, parallèle, I²C) : temps de vol de chaque signal, skew à l'horloge, marges de setup et de hold. Le calcul se fait dans la page, sans serveur."},
      {sel:"#simBusProtocole",titre:"Le protocole",
       texte:"Il donne les temps par défaut ; en I²C, le mode et la résistance de tirage."},
      {sel:"#simBusTsu",titre:"Les temps des composants",
       texte:"t<sub>su</sub>, t<sub>h</sub> du récepteur, t<sub>co</sub> min et max de l'émetteur : ceux des datasheets."},
      {sel:"#simBusAddClk",titre:"Les nets du bus",
       texte:"Les boutons de cette rangée ajoutent l'horloge et les données, ou reprennent la sélection."},
      calculer("#simBusGo","<b>▶ Simuler</b> calcule les marges."),
      sortie("Une ligne par signal : temps de vol, skew, marges. Une marge négative se corrige par un serpentin ou une résistance série."),
      rapport],
    oeil:[
      {titre:"Diagramme de l'œil : ce qu'on calcule",
       texte:"La liaison sélectionnée passée en temporel, fermée sur l'émetteur et le récepteur : œil PRBS, pire cas, statistique, jugé contre le gabarit du protocole. "+
             "<b>Avant</b> : sélectionner la liaison (les deux pistes en différentiel). "+SERVEUR},
      {sel:"#simOeilGab",titre:"Le protocole",
       texte:"USB, PCIe, HDMI, LVDS, MIPI… : il fixe le débit, les niveaux et le gabarit."},
      {sel:"#simOeilMode",titre:"Le mode et le motif",
       texte:"Simple ou différentiel ; séquence PRBS ou pire cas."},
      {sel:"#simOeilDebit",titre:"Débit, front, extrémités",
       texte:"Débit, t<sub>r</sub>, niveaux, puis l'émetteur (Rs) et le récepteur (RL, CL), ou leurs modèles IBIS."},
      {sel:"#simOeilRj",titre:"Gigue et bruit",
       texte:"Gigue aléatoire et déterministe, bruit : ils ne comptent que saisis. Le BER sert à l'œil statistique."},
      calculer("#simOeilGo","<b>▶</b> ouvre l'œil."),
      sortie("Hauteur et largeur d'œil, marge au gabarit, baignoire. Respecté en PRBS mais pas au pire cas : vigilance."),
      rapport],
    dc:[
      {titre:"Chute DC : ce qu'on calcule",
       texte:"La chute de tension et l'échauffement sur tout le cuivre d'un rail (pistes, plans, pastilles, vias), en continu. "+
             "<b>Avant</b> : poser au moins une source et une charge. "+SERVEUR},
      {sel:"#simDCAddSrc",titre:"Poser les bornes",
       texte:"<b>+ source (V)</b> puis clic sur une pastille ; <b>+ charge (A)</b> de même. « ⚡ Du schéma » les reprend de la netlist."},
      {sel:"#simDCListe",titre:"Les bornes posées",
       texte:"La tension de chaque source, le courant de chaque charge."},
      {sel:"#simDCMaxChute",titre:"Les budgets",
       texte:"Chute admise (5 % par défaut), échauffement (10 °C), densité de courant, courant par via."},
      calculer("#simDCGo","<b>▶ Calculer</b> : ce rail."),
      {sel:"#simDCTous",titre:"Tous les rails",
       texte:"<b>▶ Tous les rails</b> : chaque rail de la carte, l'un après l'autre."},
      sortie("Chute à chaque charge, échauffement au point chaud, courant par via ; carte de chaleur sur le cuivre. Au-delà de 80 % d'un budget, la marge est jugée insuffisante."),
      rapport],
    pdn:[
      {titre:"Z(ω) PDN : ce qu'on calcule",
       texte:"L'impédance du réseau d'alimentation vue par un composant, de 10 kHz à 1 GHz : régulateur, condensateurs avec leurs ESR et ESL (de la LIB quand elle les a), modes de cavité des plans. Le calcul se fait dans la page."},
      {sel:"#simPDNRail",titre:"Le rail",
       texte:"Le rail à étudier ; « ⚡ Détecter » retrouve son régulateur et ses condensateurs."},
      {sel:"#simPDNVdd",titre:"La cible",
       texte:"Z cible = V<sub>dd</sub> × ondulation admise / ΔI. L'assistant ΔI juge chaque appel de courant par la réponse temporelle du réseau."},
      {sel:"#simPDNRvrm",titre:"Régulateur et plans",
       texte:"Résistance et bande du régulateur ; la paire de plans et ses modes de cavité, vus au port choisi."},
      calculer("#simPDNGo","<b>▶ Calculer Z(ω)</b> trace la courbe."),
      sortie("Z(f) contre Z cible : une résonance au-dessus de la cible se corrige par un condensateur dont la résonance série tombe à cette fréquence."),
      rapport],
    s21:[
      {titre:"S21 : ce qu'on calcule",
       texte:"La transmission entre deux ports d'impédance complexe (une puce et son antenne ou son connecteur) : pistes par le solveur de section, composants par leurs modèles SPICE ou Touchstone. "+
             "<b>Avant</b> : désigner les deux ports. "+SERVEUR},
      {sel:"#simRfP0",titre:"Les ports",
       texte:"🎯 puis clic sur la pastille ; ± choisit la broche de retour. L'impédance de chaque port : R + jX, ou un fichier S."},
      {sel:"#simFc",titre:"Fréquence et bande",
       texte:"f₀, et la bande des courbes."},
      calculer("#simRfGo","<b>▶</b> assemble la chaîne et calcule."),
      sortie("S₂₁ et S₁₁ en courbes et sur l'abaque de Smith. Adapté si S₁₁ < −10 dB à f₀ ; bien adapté mais plus de 1 dB dissipé : ce sont les pertes qu'il faut regarder."),
      rapport],
    verif:[
      {titre:"Audit de la carte : ce qu'on vérifie",
       texte:"Toute la carte, sans sélection : impédances, diaphonie, chemins de retour, fentes, coutures, découplage, bords, paires… "+SERVEUR},
      {sel:"#simCarteZ0",titre:"Les cibles",
       texte:"Z₀ et Zdiff par défaut, seuils de diaphonie, porteuses RF, courants admis."},
      {sel:"table.simTabClasses",titre:"Les classes de nets",
       texte:"Une ligne par classe : front, cadence et impédance qui servent à juger ses nets."},
      calculer("#simCarteGo","<b>▶ Vérifier la carte</b> passe toutes les règles."),
      sortie("Une section par règle, constats en critique, vigilance ou info ; un clic sur un constat le montre sur la carte, et un constat accepté se met de côté."),
      rapport]
  };

  /* Les contrôles hors du panneau : où poser le bouton, et la visite. */
  const CONTROLES=[
    {cle:"drc",titre:"Contrôle DRC",ou:"#tabDrc",pose:"apres",etapes:[
      {sel:"#bDrc",titre:"Lancer le DRC",texte:"Isolations, largeurs, perçages, bord de carte, contre les règles et le profil fabricant."},
      {sel:"#tabDrc",titre:"La liste",texte:"L'onglet DRC liste chaque défaut ; un clic le montre sur la carte."},
      {sel:"#board",titre:"Sur la carte",texte:"Les défauts s'allument à leur place. Corrigez, puis relancez."}]},
    {cle:"drc-ipc",titre:"Contrôle DRC",ou:"#drcRelancer",pose:"avant",etapes:[
      {sel:"#drcInfos",titre:"Les remarques",texte:"Cochée, la liste montre aussi les remarques, pas seulement les défauts."},
      {sel:".drc-liste",titre:"La liste",texte:"Chaque défaut avec sa mesure et sa règle ; un clic le montre sur la carte."},
      {sel:"#drcRelancer",titre:"Relancer",texte:"Après une correction ou un changement de règle."}]},
    {cle:"regles",titre:"Contrôle des règles",ou:"#reglesCtlRelancer",pose:"avant",etapes:[
      {sel:"#reglesCtlResume",titre:"Le bilan",texte:"Combien de règles passent, lesquelles sont en défaut."},
      {sel:"#reglesCtlListe",titre:"Les règles",texte:"Chaque règle avec son verdict et ce qui la fait échouer ; 📏 ouvre leur explication."},
      {sel:"#reglesCtlRelancer",titre:"Relancer",texte:"Après une correction."}]},
    {cle:"erc",titre:"Contrôle ERC",ou:"#ercMatBtn",pose:"avant",etapes:[
      {sel:"#ercResume",titre:"Le bilan",texte:"Erreurs et avertissements électriques du schéma."},
      {sel:"#ercListe",titre:"La liste",texte:"Broches non connectées, sorties en conflit, alimentations non pilotées… un clic montre l'endroit."},
      {sel:"#ercMatBtn",titre:"La matrice",texte:"Quels types de broches peuvent se rejoindre : chaque case se règle."},
      {sel:"#ercRelancer",titre:"Relancer",texte:"Après une correction."}]},
    {cle:"placement",titre:"Qualité de placement",ou:'[data-pnl="placement"] .pnl-acts',pose:"debut",etapes:[
      {sel:'[data-pnl="placement"]',titre:"Le score",texte:"Longueur des liaisons, congestion, découplage, points chauds : une note et ce qui la tire vers le bas. "+SERVEUR},
      {sel:"#bPlacementRefresh",titre:"Recalculer",texte:"Après avoir déplacé des composants."},
      {sel:"#bCiblerHotspot",titre:"Le point chaud",texte:"📍 centre la vue sur la zone la plus encombrée."}]},
    {cle:"thermique",titre:"Échauffement du composant",ou:"#pThEst",pose:"apres",etapes:[
      {sel:"#pPuiss",titre:"La puissance",texte:"Ce que le composant dissipe en service, en watts."},
      {sel:"#pThEst",titre:"Estimer",texte:"L'élévation de température par étalement dans le cuivre relié, comme la chute DC. "+SERVEUR},
      {titre:"Lire",texte:"Un ordre de grandeur (de −15 à +40 %), donné avec la surface de cuivre reliée et la résistance thermique."}]},
    {cle:"busskew",titre:"Appariement de bus",ou:"#busSkewModal h3",pose:"fin",etapes:[
      {sel:"#bsNom",titre:"Le bus",texte:"Son nom, puis les nets à apparier."},
      {sel:"#bsPresetSelect",titre:"Le protocole",texte:"Il donne l'écart de longueur admis et les temps du bus."},
      {sel:"#bsBtnOuvrirSim",titre:"Simuler",texte:"Ouvre le bus dans Simulation → Bus synchrone pour chiffrer les marges de setup et de hold."}]}
  ];

  function lancer(titre,etapes){
    if(typeof tutoVisiter==="function")tutoVisiter(titre,etapes);
  }
  function bouton(cle,cls,txt){
    const b=document.createElement("button");
    b.type="button";b.className=cls;b.dataset.guide=cle;b.textContent=txt;
    b.title="Guide pas à pas : où régler, quoi lancer, comment lire le résultat";
    return b;
  }
  function poser(){
    if(typeof tutoVisiter!=="function")return;
    /* le panneau Simulation : au bout de la rangée des analyses */
    const ana=document.querySelector("#simOnglets .simAna");
    const cle=typeof SIM!=="undefined"&&SIM.analyse;
    if(ana&&cle&&SIM_GUIDES[cle]&&!ana.querySelector('[data-guide="sim:'+cle+'"]')){
      for(const v of ana.querySelectorAll("[data-guide]"))v.remove();
      const b=bouton("sim:"+cle,"simOnglet mini","? Guide");b.id="simGuide";
      const nom=typeof SIM_ANALYSES!=="undefined"&&SIM_ANALYSES[cle]?SIM_ANALYSES[cle].nom:cle;
      b.onclick=()=>lancer("Guide · "+nom,SIM_GUIDES[cle]);
      ana.appendChild(b);
    }
    for(const c of CONTROLES){
      const a=document.querySelector(c.ou);
      if(!a||document.querySelector('[data-guide="'+c.cle+'"]'))continue;
      const b=bouton(c.cle,"pnl-btn tuto-guide","?");
      b.onclick=ev=>{ev.stopPropagation();lancer("Guide · "+c.titre,c.etapes);};
      if(c.pose==="avant")a.before(b);
      else if(c.pose==="apres")a.after(b);
      else if(c.pose==="debut")a.prepend(b);
      else a.append(b);
    }
  }
  window.TUTO_SIM_GUIDES=SIM_GUIDES;window.TUTO_CONTROLES=CONTROLES;   // pour les bancs
  /* hors navigateur (bancs node), pas d'observateur : les guides suffisent */
  if(typeof MutationObserver==="undefined"||typeof document==="undefined")return;
  let prevu=false;
  const obs=new MutationObserver(()=>{
    if(prevu)return;
    prevu=true;
    requestAnimationFrame(()=>{prevu=false;poser();});
  });
  function demarrer(){obs.observe(document.body,{childList:true,subtree:true});poser();}
  if(document.body)demarrer();else addEventListener("DOMContentLoaded",demarrer);
})();
