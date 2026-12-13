/* =============================================================================
   editeur-pcb/test/essais-sim-dc-carte.js
   Banc d'essai de l'éditeur PCB — chute continue : la carte de potentiel, le
   verdict, la couche peinte, la sonde.
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-sim-dc-carte.js
   (ou node editeur-pcb/test/harness.js sim-dc-carte).
   ============================================================================= */
"use strict";
const {T,dcCarte,dcBorne,dcResFiche,dcResSonde,dcSondeArmer}=require("./commun.js");

/* --------------------------------------------------------------------------
   UNE CHARGE QUI « NE DONNE PLUS RIEN » EST UNE CHARGE D'UNE AUTRE COUCHE
   --------------------------------------------------------------------------
   La carte ne peint qu'UNE couche. « Auto » suivait la PREMIERE borne posee :
   elle changeait donc toute seule des qu'on reordonnait la liste, et la charge
   restee sur l'autre couche cessait d'etre peinte. Rien ne le disait -- du
   cuivre non colore autour d'une charge se lit « cette charge ne donne rien »
   au lieu de « tu regardes une autre couche ».
   -------------------------------------------------------------------------- */
function dcResDeuxCouches(){
  return Object.assign(dcResFiche(),{
    couches:[0,3],
    bornes:[
      {repere:"Vout", role:"tension", couche:0, consigne:3.3,
       tension:3.3, chute:0},
      /* la MOINS mal servie est en couche 3, la PIRE en couche 0 */
      {repere:"Vin ldo", role:"courant", couche:3, consigne:-1,
       tension:3.2861, chute:0.01394},
      {repere:"Vin nbiot", role:"courant", couche:0, consigne:-1,
       tension:3.2823, chute:0.01771}
    ]
  });
}

T("carte DC : « auto » suit la charge la plus MAL SERVIE, pas la premiere posee",()=>{
  const g=[SIM.resDC,SIM.dcImages,SIM.dcCouche,SIM.ouvert,SIM.analyse];
  try{
    SIM.resDC=dcResDeuxCouches();
    SIM.dcCouche=null;
    SIM.dcImages={images:new Map([[0,{}],[3,{}]]), vmin:0, vmax:1,
                  quoi:"echauffement"};
    SIM.ouvert=true; SIM.analyse="dc";
    /* La pire charge est « Vin nbiot », en couche 0 : c'est elle que le
       verdict nomme, donc c'est SA couche qu'on veut regarder. La premiere
       borne posee, elle, est la source en couche 0 aussi -- on prend donc une
       geometrie ou les deux different pour que le cas morde. */
    SIM.resDC.bornes[1].couche=0;      // la moins mal servie passe en 0
    SIM.resDC.bornes[2].couche=3;      // la PIRE passe en 3
    if(simDCCoucheInteressante()!==3)
      throw new Error("« auto » ne suit pas la pire charge : "+
                      simDCCoucheInteressante());
    /* LE CHOIX EXPLICITE L'EMPORTE TOUJOURS : « auto » n'est qu'un defaut. */
    SIM.dcCouche=0;
    if(simDCCoucheVoulue()!==0)
      throw new Error("le choix de la fiche est ignore");
    /* SANS RESULTAT, on retombe sur ce que l'outil propose. */
    SIM.dcCouche=null; SIM.resDC=null;
    if(simDCCoucheInteressante()!==simDCCoucheProposee())
      throw new Error("sans resultat, la proposition de l'outil n'est pas "+
                      "reprise");
  }finally{[SIM.resDC,SIM.dcImages,SIM.dcCouche,SIM.ouvert,SIM.analyse]=g;}
});

T("fiche DC : le tableau des bornes porte leur COUCHE, et dit lesquelles sont peintes",()=>{
  /* C'EST LA REPONSE D'UN COUP D'OEIL A « pourquoi cette charge ne donne plus
     rien » : elle est sur une autre couche, son cuivre n'est pas colore, et
     ses chiffres sont pourtant justes. */
  const g=[SIM.resDC,SIM.dcImages,SIM.dcCouche,SIM.ouvert,SIM.analyse];
  try{
    SIM.resDC=dcResDeuxCouches();
    SIM.dcCouche=null;
    SIM.dcImages={images:new Map([[0,{}],[3,{}]]), vmin:0, vmax:1,
                  quoi:"echauffement"};
    SIM.ouvert=true; SIM.analyse="dc";
    const h=simTableauBornes(SIM.resDC);
    if(!/<th>Couche<\/th>/.test(h))
      throw new Error("le tableau n'a pas de colonne Couche : "+h);
    /* La pire charge est « Vin nbiot » en couche 0 : c'est donc la couche
       peinte, et « Vin ldo » (couche 3) est ailleurs. */
    if(!/ne sont PAS sur la couche peinte/.test(h))
      throw new Error("les bornes d'ailleurs ne sont pas signalees : "+h);
    if(!/Vin ldo/.test(h.split("ne sont PAS")[1]||""))
      throw new Error("la note ne nomme pas la borne concernee : "+h);
    if(!/ne veut pas dire/.test(h))
      throw new Error("la note laisse croire a un defaut : "+h);
    /* ET LA LIGNE DE LA BORNE PEINTE N'EST PAS GRISEE, celle d'ailleurs si. */
    const lignes=h.split("<tr>");
    const nbiot=lignes.find(t=>/Vin nbiot/.test(t))||"";
    const ldo=lignes.find(t=>/Vin ldo/.test(t))||"";
    if(/<td class="simFaible" title="PAS sur/.test(nbiot))
      throw new Error("la borne de la couche peinte est grisee : "+nbiot);
    if(!/<td class="simFaible" title="PAS sur/.test(ldo))
      throw new Error("la borne d'ailleurs n'est pas grisee : "+ldo);
    /* TOUTES SUR LA MEME COUCHE : pas de note, sinon elle s'affiche toujours
       et on apprend a la sauter. */
    for(const b of SIM.resDC.bornes)b.couche=0;
    if(/ne sont PAS sur la couche peinte/.test(simTableauBornes(SIM.resDC)))
      throw new Error("une note alors que tout est sur la couche peinte");
  }finally{[SIM.resDC,SIM.dcImages,SIM.dcCouche,SIM.ouvert,SIM.analyse]=g;}
});

T("vias DC : une marque qui serait PARTOUT ne se met pas",()=>{
  /* UNE MARQUE NE VAUT QUE SI ELLE SEPARE. Quand le fichier ne declare AUCUNE
     portee -- le cas le plus courant --, un « ? » sur chacune des quinze
     lignes ne distingue plus rien : il devient du bruit qu'on apprend a ne
     plus voir, et il emporte avec lui les cas ou la marque compte vraiment. */
  const tout={vias:[
    {x:1,y:1,couche_a:0,couche_b:1,repere:"T1",percage:0.3,resistance:3e-4,
     courant:0.5,chute:1.5e-4,relie:true,portee_supposee:true,
     percage_suppose:true},
    {x:2,y:2,couche_a:0,couche_b:1,repere:"T2",percage:0.3,resistance:3e-4,
     courant:0.2,chute:6e-5,relie:true,portee_supposee:true,
     percage_suppose:true}
  ]};
  const h=simTableauVias(tout);
  if(/1→2 \?/.test(h))
    throw new Error("la marque est mise alors qu'elle serait partout : "+h);
  /* MAIS ELLE EST DITE UNE FOIS, sous le tableau : se taire tout a fait
     reviendrait a cacher l'hypothese. */
  if(!/<b>Aucune<\/b> de ces portées/.test(h))
    throw new Error("l'hypothese n'est plus dite du tout : "+h);
  if(!/<b>Aucun<\/b> de ces perçages/.test(h))
    throw new Error("le percage suppose n'est plus dit : "+h);
  /* MELANGE : la marque reprend tout son sens, et elle est mise. */
  const melange={vias:[tout.vias[0],
    {x:3,y:3,couche_a:0,couche_b:1,repere:"T3",percage:0.3,resistance:3e-4,
     courant:0.1,chute:3e-5,relie:true}]};
  const m=simTableauVias(melange);
  if(!/1→2 \?/.test(m))
    throw new Error("un tableau mele ne marque rien : "+m);
  if(/<b>Aucune<\/b>/.test(m))
    throw new Error("« aucune » annonce alors que l'une est declaree");
});

T("vias DC : la note des portees supposees ne somme PAS des amperes",()=>{
  /* `suppose` est une somme de VALEURS ABSOLUES sur des liaisons : le meme
     ampere y est compte une fois en descendant et une fois en remontant, et
     une chaine de trois liaisons le compte trois fois. Ecrire « 5,643 A » a
     cote d'un rail de 2 A rouvre exactement la confusion que le reste de cette
     fiche sert a fermer. Le RAPPORT, lui, est juste : les deux sommes se
     comptent de la meme facon. */
  const v=[{couche_a:0,couche_b:1,courant:1.0,relie:true,
            portee_supposee:true,repere:"T1"},
           {couche_a:0,couche_b:1,courant:1.0,relie:true,
            portee_supposee:true,repere:"T2"},
           {couche_a:0,couche_b:1,courant:1.0,relie:true,
            portee_supposee:true,repere:"T3"}];
  const h=simPorteesSupposees(v);
  if(!/100,0 %/.test(h))throw new Error("la part manque : "+h);
  if(!/passage vertical/.test(h))
    throw new Error("la part ne dit pas de quoi elle est la part : "+h);
  /* LE SEUL AMPERE ECRIT EST CELUI DU VIA LE PLUS CHARGE : celui-la est un
     vrai courant. La SOMME, elle, ne doit pas paraitre. */
  if(/3,000 A/.test(h))
    throw new Error("la somme des |I| est ecrite comme un courant : "+h);
  if(!/1,000 A/.test(h))
    throw new Error("le via le plus charge n'est pas chiffre : "+h);
});

T("panneau : aucune classe MORTE dans le panneau, des deux cotes",()=>{
  /* CE QUE CE CAS FERME, ET C'ETAIT LA MOITIE DU DEFAUT. `pnl-u` et
     `pnl-note` n'existent dans AUCUNE feuille de style du depot -- ni dans
     celles des deux outils, ni dans `commun/simulation-em.css`. Tout le
     panneau SI ecrit `simU` et `simNote` ; seul l'onglet PI ecrivait les deux
     autres, et ses unites -- « mm », « °C », « W/(m·K) » -- sortaient donc a
     la police et a la taille du NAVIGATEUR, au milieu d'un panneau en
     monospace de dix pixels. C'est ce qui donnait a PI l'air d'un autre
     outil.

     Le controle est statique et grossier -- il lit le texte des fonctions --
     et c'est ce qui le rend possible sans navigateur ni feuille de style. */
  const MORTES=["pnl-u","pnl-note","pnl-tab"];
  const fns=[simCorpsDC,simBrancherDC,simRendreDC,simRendreBornes,
             simTableauBornes,simTableauNetsDC,simTableauPire,simTableauVias,
             simThermiqueDC,simDCCuivrePris,simDesequilibreVias,
             simVerdictDC,simMetaDC,simDCLegende,simDCCoucheBar,
             simCorpsImpedance,simCorpsDiff,simCorpsCrosstalk,simCorpsRetour];
  for(const f of fns){
    const src=f.toString();
    for(const cls of MORTES)
      if(src.indexOf('class="'+cls)>=0||src.indexOf(cls+'">')>=0)
        throw new Error(f.name+" ecrit encore la classe morte « "+cls+
                        " » : elle n'a de regle dans aucune feuille de style, "+
                        "donc c'est le style du navigateur qui s'applique");
  }
});

/* --------------------------------------------------------------------------
   LA CARTE DE POTENTIEL
   -------------------------------------------------------------------------- */
/* Un canevas hors ecran minimal : le DOM du banc n'en fournit pas de vrai, et
   ce qu'on verifie ici n'est pas le rendu mais CE QUI EST ECRIT DEDANS. */
function dcToile(){
  return (w,h)=>{
    const px=new Uint8ClampedArray(w*h*4);
    return {width:w, height:h, _px:px,
            getContext:()=>({
              createImageData:(a,b)=>({width:a,height:b,
                                       data:new Uint8ClampedArray(a*b*4)}),
              putImageData:img=>{px.set(img.data);}
            })};
  };
}
/* Le pixel (ix,iy) d'une image construite. */
function dcPixel(e,ix,iy){
  const px=e.canvas._px, nx=e.canvas.width, o=(iy*nx+ix)*4;
  return [px[o],px[o+1],px[o+2],px[o+3]];
}

T("carte DC : la rampe part du cyan et finit a l'ambre, sans rouge d'erreur",()=>{
  const bas=simDCCouleur(0), haut=simDCCouleur(1);
  if(bas.join()!==SIM_DC_RAMPE[0].join())throw new Error("bas : "+bas);
  if(haut.join()!==SIM_DC_RAMPE[SIM_DC_RAMPE.length-1].join())
    throw new Error("haut : "+haut);
  /* LE ROUGE DU DRC EST #e8443a = 232,68,58. La carte d'impedance s'y confond
     deja (voir docs/HISTORIQUE_DEVELOPPEMENT.md) ; celle-ci ne doit pas s'y ajouter. */
  for(let k=0;k<=20;k++){
    const c=simDCCouleur(k/20);
    if(Math.abs(c[0]-232)<24&&Math.abs(c[1]-68)<24&&Math.abs(c[2]-58)<24)
      throw new Error("la rampe passe par le rouge du DRC en t="+(k/20)+
                      " : "+c);
  }
  /* Et elle doit etre MONOTONE en clair/fonce percu, sinon deux potentiels
     differents se peignent pareil. */
  let prec=-Infinity;
  for(let k=0;k<=20;k++){
    const c=simDCCouleur(k/20);
    const cle=c[0]-c[2];                 // du cyan (negatif) vers l'ambre
    if(cle<=prec)throw new Error("rampe non monotone en t="+(k/20));
    prec=cle;
  }
});

T("carte DC : un noeud, un pixel — et rien hors du cuivre",()=>{
  /* CE QUE CE CAS GARDE. Le serveur rend aussi une grille interpolee au plus
     proche, qui couvre la BOITE ENGLOBANTE : hors du cuivre elle porte le
     potentiel du noeud le plus proche. La peindre etalerait de la couleur sur
     du vide -- une chute affichee la ou il n'y a pas de conducteur. On peint
     donc les NOEUDS, et ce cas verifie qu'un carreau sans noeud reste
     TRANSPARENT. */
  const res={pas:1, potentiel:[0, 1, 2],
             noeuds:[[0,0,0],[2,0,0],[2,2,0]]};   // un L : (1,1) est vide
  const im=simDCConstruireImages(res,dcToile(),"potentiel");
  if(!im)throw new Error("aucune image construite");
  const e=im.images.get(0);
  if(!e)throw new Error("pas d'image pour la couche 0");
  if(e.canvas.width!==3||e.canvas.height!==3)
    throw new Error("taille "+e.canvas.width+"x"+e.canvas.height+
                    " au lieu de 3x3");
  /* L'ORIENTATION, ET C'EST LE CONTRAT DE `drawImage` QUI LA FIXE :
     `drawImage(img, x0, y0, w, h)` pose la LIGNE 0 de l'image au y MINIMUM de
     la destination. La ligne 0 porte donc le monde en y0, exactement comme la
     colonne 0 porte le monde en x0 — aucun miroir, dans aucun des deux sens. */
  if(dcPixel(e,0,0)[3]!==255)throw new Error("le noeud (0,0) n'est pas peint");
  if(dcPixel(e,2,0)[3]!==255)throw new Error("le noeud (2,0) n'est pas peint");
  if(dcPixel(e,2,2)[3]!==255)throw new Error("le noeud (2,2) n'est pas peint");
  if(dcPixel(e,1,1)[3]!==0)
    throw new Error("un carreau SANS cuivre a ete peint : la carte invente "+
                    "une chute la ou il n'y a pas de conducteur");
});

T("carte DC : la carte n'est PAS en miroir — ni en y, ni en x",()=>{
  /* LE DEFAUT QUE CE CAS GARDE, et il s'est vu a l'ecran avant de se voir
     ici. La premiere version retournait l'image « parce que l'ecran a son y
     vers le bas ». C'est vrai de l'ECRAN, pas de la DESTINATION : on dessine
     en coordonnees MONDE, et la transformation du canevas s'occupe du reste.

     Retourner ici, c'etait retourner DEUX fois cote visionneuse -- dont la
     transformation est `setTransform(s,0,0,-s,...)`, y inverse -- et ZERO fois
     cote editeur, dont la transformation est `(s,0,0,s,...)`. La carte sortait
     en miroir des deux cotes, et un defaut d'alimentation se lisait a l'oppose
     de la ou il est.

     L'epreuve est ASYMETRIQUE dans les deux axes : un motif symetrique
     passerait un miroir sans broncher, et c'est precisement ce qui avait
     laisse ce defaut vivre. */
  const res={pas:1, potentiel:[0, 1, 2, 3],
             noeuds:[[0,0,0],[1,0,0],[2,0,0],   // une rangee en bas
                     [0,1,0]]};                  // un seul carreau au-dessus, a GAUCHE
  const e=simDCConstruireImages(res,dcToile(),"potentiel").images.get(0);
  if(e.canvas.width!==3||e.canvas.height!==2)
    throw new Error("taille "+e.canvas.width+"x"+e.canvas.height);
  /* La rangee du monde en y = 0 doit etre la LIGNE 0 de l'image. */
  for(let ix=0;ix<3;ix++)
    if(dcPixel(e,ix,0)[3]!==255)
      throw new Error("la rangee du monde en y=0 n'est pas la ligne 0 : "+
                      "la carte est en miroir vertical");
  /* Et le carreau isole du monde en (0,1) doit etre en HAUT A GAUCHE de
     l'image -- (0,1) --, pas en haut a droite ni en bas. */
  if(dcPixel(e,0,1)[3]!==255)
    throw new Error("le carreau du monde en (0,1) n'est pas a l'image en (0,1)");
  if(dcPixel(e,2,1)[3]!==0)
    throw new Error("un carreau est peint en (2,1) : miroir horizontal");
  /* LES COINS DU RECTANGLE DE DESTINATION suivent la meme regle : x0 et y0
     sont les MINIMUMS du monde, decales d'un demi-carreau puisque le noeud est
     au CENTRE du sien. */
  if(Math.abs(e.x0-(-0.5))>1e-9||Math.abs(e.y0-(-0.5))>1e-9)
    throw new Error("origine du rectangle : "+e.x0+" ; "+e.y0);
  if(Math.abs(e.w-3)>1e-9||Math.abs(e.h-2)>1e-9)
    throw new Error("taille du rectangle : "+e.w+" x "+e.h);
});

T("carte DC : la couleur suit le potentiel, pas le rang du noeud",()=>{
  const res={pas:1, potentiel:[0, 0.5, 1],
             noeuds:[[0,0,0],[1,0,0],[2,0,0]]};
  const e=simDCConstruireImages(res,dcToile(),"potentiel").images.get(0);
  const a=dcPixel(e,0,0), b=dcPixel(e,1,0), c=dcPixel(e,2,0);
  const bas=simDCCouleur(0), mid=simDCCouleur(0.5), haut=simDCCouleur(1);
  if(a.slice(0,3).join()!==bas.join())throw new Error("min : "+a);
  if(b.slice(0,3).join()!==mid.join())throw new Error("milieu : "+b);
  if(c.slice(0,3).join()!==haut.join())throw new Error("max : "+c);
});

T("carte DC : chaque couche a son image, jamais melangees",()=>{
  const res={pas:1, potentiel:[0, 1],
             noeuds:[[0,0,0],[0,0,3]]};
  const im=simDCConstruireImages(res,dcToile(),"potentiel");
  if(im.images.size!==2)
    throw new Error(im.images.size+" image(s) pour deux couches : deux "+
                    "potentiels peints l'un sur l'autre");
  if(!im.images.get(0)||!im.images.get(3))
    throw new Error("les couches ne sont pas celles du resultat");
});

T("carte DC : l'echelle NORMALISE sur tout le resultat, pas par couche",()=>{
  /* Deux couches a des potentiels tres differents doivent se comparer d'un
     coup d'oeil. Normaliser couche par couche donnerait a chacune toute la
     rampe, et la couche tranquille aurait l'air aussi chargee que l'autre. */
  const res={pas:1, potentiel:[0, 0.01, 0, 1],
             noeuds:[[0,0,0],[1,0,0],[0,0,3],[1,0,3]]};
  const im=simDCConstruireImages(res,dcToile(),"potentiel");
  const c0=dcPixel(im.images.get(0),1,0).slice(0,3);
  const c3=dcPixel(im.images.get(3),1,0).slice(0,3);
  if(c0.join()===c3.join())
    throw new Error("0,01 V et 1 V peints de la meme couleur");
  if(c0.join()!==simDCCouleur(0.01).join())
    throw new Error("la couche tranquille n'est pas a sa place sur la rampe");
});

T("carte DC : sans canevas, on ne peint pas — on ne casse pas",()=>{
  const res={pas:1, potentiel:[0,1], noeuds:[[0,0,0],[1,0,0]]};
  if(simDCConstruireImages(res,()=>null,"potentiel")!==null)
    throw new Error("une image a ete rendue sans canevas");
  if(simDCConstruireImages(null,dcToile(),"potentiel")!==null)
    throw new Error("une image a ete rendue sans resultat");
  if(simDCConstruireImages({pas:1,potentiel:[0],noeuds:[]},dcToile(),
                            "potentiel")!==null)
    throw new Error("une image a ete rendue sans noeud");
  /* Un potentiel qui ne correspond pas aux noeuds est une incoherence : on
     refuse plutot que de peindre un decalage. */
  if(simDCConstruireImages({pas:1,potentiel:[0],
                            noeuds:[[0,0,0],[1,0,0]]},dcToile(),
                           "potentiel")!==null)
    throw new Error("un potentiel plus court que les noeuds a ete peint");
});

T("carte DC : les quatre grandeurs se peignent, et la liste les propose",()=>{
  /* LA CHUTE NE DIT PAS TOUT : une piste peut tenir sa chute et fondre quand
     meme. Les grandeurs arrivent ensemble du serveur, et en changer ne doit
     rien relancer -- seulement refaire une image.

     LA QUATRIEME EST LA CHARTE IPC-2221, peinte a cote de l'echauffement par
     etalement. Elle n'est pas la par nostalgie : la comparaison des deux
     cartes dit OU un plan travaille, ce qui ne se devine pas de la geometrie.
     La retirer, c'est retirer la comparaison. */
  const cles=SIM_DC_GRANDEURS.map(g=>g.cle).sort().join(",");
  if(cles!=="densite,echauffement,echauffement_ipc2221,potentiel")
    throw new Error("grandeurs : "+cles);
  const html=simCarteDCListe();
  for(const g of SIM_DC_GRANDEURS)
    if(html.indexOf('value="'+g.cle+'"')<0)
      throw new Error(g.cle+" n'est pas dans la liste");
  const res={pas:1, noeuds:[[0,0,0],[1,0,0]],
             potentiel:[0,1], densite:[5,50], echauffement:[2,40],
             echauffement_ipc2221:[3,120]};
  for(const g of SIM_DC_GRANDEURS){
    const im=simDCConstruireImages(res,dcToile(),g.cle);
    if(!im)throw new Error("aucune image pour "+g.cle);
    if(im.quoi!==g.cle)throw new Error("image marquee "+im.quoi);
    if(im.vmin!==res[g.cle][0]||im.vmax!==res[g.cle][1])
      throw new Error(g.cle+" : echelle "+im.vmin+".."+im.vmax);
  }
  /* CHACUNE A SA PROPRE ECHELLE, et il faut que ce soit vrai : peindre la
     charte sur l'echelle de l'etalement ferait paraitre toute la carte au
     maximum -- 120 K contre 40 --, ce qui ressemblerait a une alerte. */
  const a=simDCConstruireImages(res,dcToile(),"echauffement");
  const b=simDCConstruireImages(res,dcToile(),"echauffement_ipc2221");
  if(a.vmax===b.vmax)throw new Error("les deux cartes partagent leur echelle");
});

T("carte DC : l'echauffement est la grandeur peinte d'office",()=>{
  /* C'EST LE CHIFFRE QUI DECIDE. La densite de pointe est singuliere a un
     angle vif -- elle dit ou regarder, pas combien --, et le potentiel se lit
     deja dans le tableau des nets. Celui qu'on veut voir sur la carte, c'est
     celui sur lequel on elargit une piste. */
  if(simDCGrandeur().cle!=="echauffement")
    throw new Error("grandeur d'office : "+simDCGrandeur().cle);
  if(SIM_DC_GRANDEURS[0].cle!=="echauffement")
    throw new Error("la liste ne commence pas par l'echauffement");
});

T("carte DC : chaque grandeur porte son unite et son avertissement",()=>{
  /* Un nombre sans unite ne se lit pas, et « 129 A/mm2 » sans savoir que le
     pic est singulier se lit comme un fait. */
  for(const g of SIM_DC_GRANDEURS){
    if(!g.unite)throw new Error(g.cle+" n'a pas d'unite");
    if(!g.aide||g.aide.length<40)throw new Error(g.cle+" n'a pas d'aide");
  }
  const d=SIM_DC_GRANDEURS.find(g=>g.cle==="densite");
  if(!/maillage|singuli/.test(d.aide))
    throw new Error("la densite ne previent pas de sa singularite : "+d.aide);
});


T("carte DC : le tableau du pire point rend les DEUX modeles thermiques",()=>{
  /* LES DEUX COTE A COTE, ET C'EST LE SEUL MOYEN DE LES LIRE. Le chiffre qui
     decide est l'etalement ; la charte est a cote, et l'ecart des deux dit si
     la carte evacue. N'en montrer qu'un, c'est retirer la comparaison. */
  const res=dcResFiche();
  const h=simTableauPire(res);
  /* EN DEGRES CELSIUS, comme les deux normes ecrivent leurs chartes
     (« temperature rise in °C ») : un ECART de temperature vaut autant en
     kelvins qu'en degres Celsius, et c'est en °C que se lisent les cotes
     contre lesquelles on compare -- Tg du stratifie, cote d'un boitier. */
  if(!/6,06 °C/.test(h))throw new Error("l'echauffement manque : "+h);
  if(!/5,34 °C/.test(h))throw new Error("la charte IPC-2221 manque : "+h);
  if(/ K</.test(h))throw new Error("il reste des kelvins : "+h);
  /* ET LA TEMPERATURE ABSOLUE AVEC, sous l'ecart : 20 + 6,06 = 26,1 °C. Un
     ecart seul ne se compare a rien, et c'est l'absolu qu'on met en face d'un
     Tg. Il depend de l'ambiante et de rien d'autre. */
  if(!/26,1 °C/.test(h))
    throw new Error("la temperature absolue manque : "+h);
  const garde=SIM.dcAmbiante;
  try{
    SIM.dcAmbiante=85;
    const chaud=simTableauPire(res);
    if(!/91,1 °C/.test(chaud))
      throw new Error("l'ambiante ne deplace pas l'absolu : "+chaud);
    if(!/6,06 °C/.test(chaud))
      throw new Error("l'ambiante a bouge l'ECART, qui n'en depend pas");
  }finally{SIM.dcAmbiante=garde;}
  if(!/42,9 A\/mm²/.test(h))throw new Error("la densite manque");
  if(!/IPC-2221/.test(h))throw new Error("le modele thermique n'est pas nomme");
  if(!/couche/i.test(h))throw new Error("les couches exterieures ne sont pas dites");
  /* Rien a dire quand il n'y a rien : un tableau vide vaut mieux qu'un
     tableau d'en-tetes. */
  if(simTableauPire({})!=="")throw new Error("un tableau sans donnee");
});

T("carte DC : la thermique dit ses cotes ET ce qu'elle a suppose",()=>{
  /* « 6 K sur un lambda declare » et « 6 K sur un lambda suppose » ne se
     defendent pas pareil devant un fabricant. Le solveur rend la liste de ce
     qu'il a suppose ; la fiche doit la montrer, sinon l'aveu s'arrete au
     serveur. */
  const h=simThermiqueDC(dcResFiche());
  if(!/7,3 mm/.test(h))throw new Error("la portee thermique manque : "+h);
  if(!/0,80/.test(h))throw new Error("le lambda n'est pas dit : "+h);
  if(!/aucun plan/.test(h))
    throw new Error("un cuivre etaleur nul ne se dit pas : "+h);
  /* AVEC UN PLAN, la phrase change : elle ne doit plus annoncer la carte la
     plus chaude. */
  const avec=simThermiqueDC(dcResFiche({
    thermique:Object.assign({},dcResFiche().thermique,
                            {cuivre_etaleur:0.035, longueur_etalement:24.9})}));
  if(/aucun plan/.test(avec))
    throw new Error("un plan declare est encore annonce absent : "+avec);
  if(!/35 µm/.test(avec))
    throw new Error("le cuivre etaleur n'est pas dit : "+avec);
});

T("carte DC : un lambda saisi qui n'est pas celui du resultat est signale",()=>{
  /* LE PIEGE : on corrige le stratifie dans le panneau, on relit la fiche, et
     on croit lire le nouveau chiffre. Le champ ne relance PAS le calcul --
     relancer dans le dos de quelqu'un est pire --, donc la fiche doit dire que
     ce qu'elle affiche n'est plus ce qui est saisi. */
  const garde=SIM.dcLambda;
  try{
    SIM.dcLambda="";
    if(/relancez/.test(simThermiqueDC(dcResFiche())))
      throw new Error("un ecart annonce sans rien de saisi");
    SIM.dcLambda="0,8";
    if(/relancez/.test(simThermiqueDC(dcResFiche())))
      throw new Error("un ecart annonce alors que la valeur est la meme");
    SIM.dcLambda="20";
    const h=simThermiqueDC(dcResFiche());
    if(!/relancez/.test(h))throw new Error("l'ecart n'est pas signale : "+h);
    if(!/simAlerte/.test(h))
      throw new Error("l'ecart ne passe pas en alerte : "+h);
  }finally{SIM.dcLambda=garde;}
});

/* --------------------------------------------------------------------------
   LE VERDICT DE LA FICHE DC
   --------------------------------------------------------------------------
   POURQUOI IL COMPTE. La fiche ouvrait sur un tableau de chiffres justes et
   ne disait jamais si la carte TIENT -- alors que c'est la seule question
   qu'on pose a ce calcul. La fiche d'impedance, a cote, ouvre sur son verdict
   depuis toujours, et c'est cet ecart de forme que ces cas ferment.
   -------------------------------------------------------------------------- */
T("fiche DC : le verdict compare aux DEUX budgets, et l'un suffit a sortir",()=>{
  const garde=Object.assign({},SIM.dcBudget);
  try{
    SIM.dcBudget={chute:5, dt:10};
    /* 0,95 % de chute et 6,06 K : les deux tiennent largement. */
    let h=simVerdictDC(dcResFiche());
    if(!/simVerdict dedans/.test(h))throw new Error("verdict : "+h);
    if(!/U5\.1/.test(h))throw new Error("la charge n'est pas nommee : "+h);
    if(!/IPC-2221 en annoncerait/.test(h))
      throw new Error("la charte n'est pas rappelee : "+h);

    /* LA TEMPERATURE SEULE SUFFIT A SORTIR : la chute, elle, ne bouge pas. */
    SIM.dcBudget={chute:5, dt:5};
    h=simVerdictDC(dcResFiche());
    if(!/simVerdict dehors/.test(h))throw new Error("verdict : "+h);
    if(!/l&#39;échauffement/.test(h))                 // l'apostrophe est échappée (esc)
      throw new Error("le verdict ne dit pas CE qui sort : "+h);
    if(/la chute et/.test(h))
      throw new Error("la chute est accusee alors qu'elle tient : "+h);

    /* LA CHUTE SEULE AUSSI. */
    SIM.dcBudget={chute:0.5, dt:10};
    h=simVerdictDC(dcResFiche());
    if(!/simVerdict dehors/.test(h))throw new Error("verdict : "+h);
    if(!/la chute/.test(h))throw new Error("la chute n'est pas accusee : "+h);

    /* LA ZONE LIMITE : dans le budget, sans marge. */
    SIM.dcBudget={chute:5, dt:7};
    h=simVerdictDC(dcResFiche());
    if(!/simVerdict limite/.test(h))throw new Error("verdict : "+h);
    if(!/sans marge/.test(h))throw new Error("la marge n'est pas dite : "+h);
  }finally{SIM.dcBudget=garde;}
});

T("fiche DC : sans source declaree, la chute ne se juge pas, et c'est dit",()=>{
  /* 100 mV sur du 1,2 V et sur du 24 V ne sont pas le meme defaut : sans
     tension de source, le pour-cent n'existe pas. Le fabriquer -- en prenant
     zero, ou la premiere valeur venue -- rendrait un verdict au hasard. */
  const garde=Object.assign({},SIM.dcBudget);
  try{
    SIM.dcBudget={chute:0.1, dt:100};
    const res=dcResFiche({bornes:[{repere:"U5.1", role:"courant", couche:0,
                                   consigne:-3.0, tension:-0.0312,
                                   chute:0.0312}]});
    const m=simDCMesures(res);
    if(m.pct!==null)throw new Error("un pour-cent a ete fabrique : "+m.pct);
    const h=simVerdictDC(res);
    if(/dehors/.test(h))
      throw new Error("un verdict rendu sans reference : "+h);
    if(!/aucune source/.test(h))
      throw new Error("l'absence de reference n'est pas dite : "+h);
  }finally{SIM.dcBudget=garde;}
});

T("fiche DC : la ligne de contexte porte l'assiette du calcul",()=>{
  const h=simMetaDC(dcResFiche());
  for(const attendu of [/VDD/, /2 couches/, /3,000 A/, /mm de trame/,
                        /12000 nœuds/, /2 trous/])
    if(!attendu.test(h))throw new Error(attendu+" manque : "+h);
});

T("fiche DC : les notes de l'outil arrivent jusqu'a la fiche",()=>{
  /* `cuivreDC()` les rendait deja sous `notes` -- RIEN ne les affichait. Un
     document ou tous les trous sont supposes traversants ne le disait donc
     nulle part, et c'est exactement la reserve qu'il faut lire. */
  const garde=SIM.dcNotes;
  try{
    SIM.dcNotes=["3 trou(s) pris pour TRAVERSANTS"];
    const h=simDCCuivrePris(dcResFiche());
    if(!/TRAVERSANTS/.test(h))throw new Error("la note est perdue : "+h);
    if(!/simNote/.test(h))throw new Error("la note n'a pas la forme SI : "+h);
  }finally{SIM.dcNotes=garde;}
});

T("fiche DC : la fiche est ecrite dans le langage visuel de SI",()=>{
  /* CE QUE CE CAS TIENT. L'onglet DC portait les classes GENERIQUES du panneau
     de l'outil (`pnl-tab`, `pnl-note`) la ou SI porte les siennes
     (`simVerdict`, `simMeta`, `simTab`, `simNote`). Le resultat n'etait pas
     laid, il etait ETRANGER : deux polices, pas de verdict, pas de pastille de
     couleur, et il fallait reapprendre ou regarder en changeant d'onglet. */
  const garde=SIM.resDC, gardeIm=SIM.dcImages;
  try{
    SIM.resDC=dcResFiche();
    SIM.dcImages=null;                      // la legende ne s'ecrit pas sans
    const h=simRendreDC();
    for(const cls of ["simVerdict","simMeta","simTab","simNote"])
      if(h.indexOf(cls)<0)throw new Error(cls+" absent de la fiche");
    if(/pnl-tab|pnl-note/.test(h))
      throw new Error("la fiche porte encore les classes du panneau : "+
                      h.match(/pnl-[a-z]+/g).join(", "));
  }finally{SIM.resDC=garde;SIM.dcImages=gardeIm;}
});

/* --------------------------------------------------------------------------
   QUELLE COUCHE SE PEINT
   --------------------------------------------------------------------------
   IL EN FAUT UNE, ET UNE SEULE : superposer deux potentiels les melangerait
   sans le dire. Mais la CHOISIR appartenait a l'outil, et la visionneuse
   prenait celle de la premiere charge posee -- donc, sur un rail qui traverse
   la carte, jamais celle ou ca chauffe.
   -------------------------------------------------------------------------- */
function dcImagesDeuxCouches(){
  return {images:new Map([[0,{}],[2,{}]]), vmin:0, vmax:1,
          quoi:"echauffement"};
}

T("carte DC : la couche peinte suit le choix, sinon la proposition de l'outil",()=>{
  const garde=SIM.dcImages, gardeC=SIM.dcCouche;
  try{
    SIM.dcImages=dcImagesDeuxCouches();
    SIM.dcCouche=null;
    if(simDCCouchePeinte(2)!==2)
      throw new Error("la proposition de l'outil n'est pas suivie");
    SIM.dcCouche=0;
    if(simDCCouchePeinte(2)!==0)
      throw new Error("le choix de la fiche n'est pas suivi");
    /* UNE COUCHE QUE LE RESULTAT NE PORTE PAS EST IGNOREE : sans cela, un
       changement de selection laisserait le panneau designer une couche
       absente, donc ne rien peindre du tout. */
    SIM.dcCouche=7;
    if(simDCCouchePeinte(2)!==2)
      throw new Error("une couche absente du resultat a ete retenue");
    if(simDCCouchesPeintes().join()!=="0,2")
      throw new Error("les couches peintes : "+simDCCouchesPeintes().join());
    /* SANS IMAGE, on rend ce que l'outil propose et rien d'autre : `simDCTrace`
       ne trouvera aucune image et ne peindra rien, ce qui est juste. */
    SIM.dcImages=null;
    if(simDCCouchePeinte(5)!==5)throw new Error("sans image, la proposition");
  }finally{SIM.dcImages=garde;SIM.dcCouche=gardeC;}
});

T("carte DC : la liste des couches n'apparait qu'a partir de deux",()=>{
  const garde=SIM.dcImages, gardeC=SIM.dcCouche;
  try{
    SIM.dcCouche=null;
    SIM.dcImages={images:new Map([[0,{}]]), vmin:0, vmax:1,
                  quoi:"echauffement"};
    if(simDCCoucheBar()!=="")
      throw new Error("une liste a un seul element : elle mentirait sur ce "+
                      "qu'elle permet");
    SIM.dcImages=dcImagesDeuxCouches();
    const h=simDCCoucheBar();
    if(!/simDCCoucheSel/.test(h))throw new Error("pas de liste : "+h);
    if(!/value="auto"/.test(h))throw new Error("pas de choix « auto » : "+h);
    for(const c of [0,2])
      if(h.indexOf('value="'+c+'"')<0)
        throw new Error("la couche "+c+" n'est pas proposee");
    /* LE NOM DE LA COUCHE, ET NON SON RANG : l'adaptateur le sait, et « Top »
       se reconnait la ou « couche 1 » se compte. */
    if(!/Top/.test(h))throw new Error("les couches ne sont pas nommees : "+h);
  }finally{SIM.dcImages=garde;SIM.dcCouche=gardeC;}
});

T("carte DC : oublier un resultat oublie AUSSI la couche choisie",()=>{
  /* L'ETAT ETAIT RECOPIE A QUATRE ENDROITS, et la copie du bouton « Effacer »
     avait deja pris du retard. Une couche choisie qui survit a son resultat
     designe une couche du suivant qui n'a rien a voir. */
  SIM.resDC=dcResFiche();
  SIM.dcCouche=3; SIM.dcNotes=["une note"]; SIM.dcSonde={rang:1};
  SIM.dcImages=dcImagesDeuxCouches(); SIM.dcFinesse={pas:1}; SIM.dcIndex={};
  simDCOublier();
  for(const cle of ["resDC","dcImages","dcFinesse","dcIndex","dcSonde",
                    "dcCouche"])
    if(SIM[cle]!==null)throw new Error(cle+" survit : "+SIM[cle]);
  if(SIM.dcNotes.length)throw new Error("les notes survivent");
});

/* --------------------------------------------------------------------------
   LA SONDE : LA VALEUR SOUS LE CURSEUR
   -------------------------------------------------------------------------- */

T("sonde : elle lit le RESULTAT, pas la couleur du pixel",()=>{
  /* Repasser par l'image ferait relire une couleur pour en rededuire un
     nombre -- deux conversions, deux arrondis, et une valeur qui ne serait
     plus celle du solveur. On va chercher le NOEUD. */
  const garde=[SIM.resDC,SIM.dcIndex,SIM.dcImages,SIM.dcQuoi,SIM.ouvert,
               SIM.analyse,SIM.dcSonde];
  try{
    dcSondeArmer("densite");
    const lu=simDCLireEn(11,10,0);
    if(!lu)throw new Error("rien lu sur un carreau qui existe");
    if(lu.valeur!==20)throw new Error("valeur "+lu.valeur+" au lieu de 20");
    if(!/20,0 A\/mm²/.test(lu.texte))throw new Error("texte : "+lu.texte);
    /* Et la position rendue est celle du NOEUD, pas celle du curseur : c'est
       elle qui place le point sous l'etiquette. */
    if(lu.x!==11||lu.y!==10)throw new Error("position : "+lu.x+" ; "+lu.y);
  }finally{[SIM.resDC,SIM.dcIndex,SIM.dcImages,SIM.dcQuoi,SIM.ouvert,
            SIM.analyse,SIM.dcSonde]=garde;}
});

T("sonde : hors du cuivre elle ne rend RIEN, pas un zero",()=>{
  /* Un zero se lirait comme une mesure. Et rendre la valeur du voisin le plus
     proche, c'est exactement ce qu'on a refuse de peindre. */
  const garde=[SIM.resDC,SIM.dcIndex,SIM.dcImages,SIM.ouvert,SIM.analyse,
               SIM.dcSonde];
  try{
    dcSondeArmer();
    if(simDCLireEn(11,11,0)!==null)
      throw new Error("une valeur rendue sur un carreau VIDE du L");
    if(simDCLireEn(40,40,0)!==null)
      throw new Error("une valeur rendue loin de tout cuivre");
  }finally{[SIM.resDC,SIM.dcIndex,SIM.dcImages,SIM.ouvert,SIM.analyse,
            SIM.dcSonde]=garde;}
});

T("sonde : elle ne confond pas deux couches au meme endroit",()=>{
  /* (10,10) porte du cuivre sur la couche 0 ET sur la couche 3, a des
     potentiels differents. Les melanger ferait lire la mauvaise. */
  const garde=[SIM.resDC,SIM.dcIndex,SIM.dcImages,SIM.dcQuoi,SIM.ouvert,
               SIM.analyse,SIM.dcSonde];
  try{
    dcSondeArmer("potentiel");
    const a=simDCLireEn(10,10,0), b=simDCLireEn(10,10,3);
    if(!a||!b)throw new Error("une des deux couches ne rend rien");
    if(a.valeur===b.valeur)
      throw new Error("les deux couches rendent la meme valeur");
    if(a.valeur!==3.3||b.valeur!==2.9)
      throw new Error("valeurs : "+a.valeur+" et "+b.valeur);
    if(simDCLireEn(10,10,1)!==null)
      throw new Error("une couche sans cuivre rend une valeur");
  }finally{[SIM.resDC,SIM.dcIndex,SIM.dcImages,SIM.dcQuoi,SIM.ouvert,
            SIM.analyse,SIM.dcSonde]=garde;}
});

T("sonde : elle suit la grandeur choisie sur la carte",()=>{
  const garde=[SIM.resDC,SIM.dcIndex,SIM.dcImages,SIM.dcQuoi,SIM.ouvert,
               SIM.analyse,SIM.dcSonde];
  try{
    for(const [quoi,attendu,unite] of [["echauffement",3,"°C"],
                                       ["densite",30,"A/mm²"],
                                       ["potentiel",3.1,"mV"]]){
      dcSondeArmer(quoi);
      const lu=simDCLireEn(12,10,0);
      if(lu.valeur!==attendu)
        throw new Error(quoi+" : "+lu.valeur+" au lieu de "+attendu);
      if(lu.texte.indexOf(unite)<0)
        throw new Error(quoi+" : « "+lu.texte+" » n'est pas en "+unite);
    }
    /* Le potentiel s'ecrit en MILLIVOLTS : 3,1 V doit donner 3100 mV, pas
       « 3,10 ». Le facteur de la grandeur doit etre applique. */
    dcSondeArmer("potentiel");
    if(!/3100,00 mV/.test(simDCLireEn(12,10,0).texte))
      throw new Error("le facteur d'unite n'est pas applique : "+
                      simDCLireEn(12,10,0).texte);
  }finally{[SIM.resDC,SIM.dcIndex,SIM.dcImages,SIM.dcQuoi,SIM.ouvert,
            SIM.analyse,SIM.dcSonde]=garde;}
});

T("sonde : elle ne redessine QUE si l'on change de carreau",()=>{
  /* Un survol qui redessine a chaque pixel rend la carte inutilisable sur une
     grande selection. `simDCSurvol` rend donc vrai UNIQUEMENT quand ce qui
     est affiche a change. */
  const garde=[SIM.resDC,SIM.dcIndex,SIM.dcImages,SIM.ouvert,SIM.analyse,
               SIM.dcSonde];
  try{
    dcSondeArmer();
    if(!simDCSurvol(10,10,0))throw new Error("le premier survol ne dit rien");
    if(simDCSurvol(10.2,10.1,0))
      throw new Error("bouger DANS le meme carreau demande un redessin");
    if(!simDCSurvol(11,10,0))
      throw new Error("changer de carreau ne demande pas de redessin");
    if(!simDCSurvol(40,40,0))
      throw new Error("sortir du cuivre doit effacer l'etiquette");
    if(SIM.dcSonde)throw new Error("l'etiquette survit hors du cuivre");
    if(simDCSurvol(41,41,0))
      throw new Error("rester hors du cuivre demande un redessin");
  }finally{[SIM.resDC,SIM.dcIndex,SIM.dcImages,SIM.ouvert,SIM.analyse,
            SIM.dcSonde]=garde;}
});

/* --------------------------------------------------------------------------
   LA SONDE SUR UN VIA — CE QU'IL A PORTE
   --------------------------------------------------------------------------
   POURQUOI IL FALLAIT L'AJOUTER. La sonde lisait le CARREAU DE TRAME. Or au
   droit d'un via, ce n'est pas la question qu'on se pose : la question est
   « celui-la, il en a pris combien ? », et la reponse etait dans le tableau du
   panneau, a retrouver parmi quinze lignes nommees « T7 » sans savoir laquelle
   est le via sous le curseur. C'est precisement le chiffre qui decide d'en
   doubler un, et le seul qui ne se devine pas de la geometrie.
   -------------------------------------------------------------------------- */
function dcSondeVias(){
  /* Deux liaisons au MEME endroit -- la chaine d'un tube traversant 1->2->3 --
     et une troisieme ailleurs. Les valeurs sont choisies pour se reconnaitre. */
  return [
    {x:11, y:10, couche_a:0, couche_b:1, net:"VDD", repere:"T1",
     percage:0.4, resistance:5e-4, courant:0.412, chute:2.06e-4, relie:true},
    {x:11, y:10, couche_a:1, couche_b:2, net:"VDD", repere:"T1 2→3",
     percage:0.4, resistance:9e-4, courant:0.412, chute:3.71e-4, relie:true},
    {x:30, y:30, couche_a:0, couche_b:1, net:"VDD", repere:"T9",
     percage:0.4, resistance:5e-4, courant:0.011, chute:5.5e-6, relie:true}
  ];
}

T("sonde : un via survole rend CE QU'IL A PORTE, courant, chute et R",()=>{
  const garde=[SIM.resDC,SIM.dcIndex,SIM.dcImages,SIM.dcQuoi,SIM.ouvert,
               SIM.analyse,SIM.dcSonde];
  try{
    dcSondeArmer("echauffement");
    SIM.resDC.vias=dcSondeVias();
    /* LE DISQUE EST CELUI DU PERCAGE, plus un carreau de tolerance : au zoom
       arriere un via de 0,4 mm fait deux pixels, et viser au pixel n'est pas
       une lecture. */
    const sur=simDCLireEn(11,10,0);
    if(!sur||!sur.vias.length)throw new Error("aucun via sous le curseur");
    const t=sur.lignes.join(" | ");
    if(!/412,0 mA/.test(t))throw new Error("le courant manque : "+t);
    if(!/0,206 mV/.test(t))throw new Error("la chute manque : "+t);
    if(!/0,500 mΩ/.test(t))throw new Error("la resistance manque : "+t);
    if(!/T1 1→2/.test(t))throw new Error("le repere et les couches : "+t);
    /* LA VALEUR DU CARREAU RESTE LA PREMIERE LIGNE : c'est le contrat que les
       deux outils lisent depuis toujours, et c'est la grandeur peinte. */
    if(!/2,00 °C/.test(sur.lignes[0]))
      throw new Error("la premiere ligne n'est plus le carreau : "+
                      sur.lignes[0]);
    if(sur.texte!==sur.lignes[0])
      throw new Error("`texte` n'est plus la premiere ligne");
    /* L'ETIQUETTE SE POSE SUR LE VIA, pas au centre du carreau de trame :
       sinon elle saute d'un demi-pas a cote de ce qu'elle designe. */
    if(sur.x!==11||sur.y!==10)
      throw new Error("l'etiquette n'est pas sur le via : "+sur.x+";"+sur.y);
    /* UN VIA LOIN DU CURSEUR N'EST PAS SOUS LE CURSEUR. */
    if(/T9/.test(t))throw new Error("un via a 20 mm est rendu : "+t);
  }finally{[SIM.resDC,SIM.dcIndex,SIM.dcImages,SIM.dcQuoi,SIM.ouvert,
            SIM.analyse,SIM.dcSonde]=garde;}
});

T("sonde : un tube en chaine rend TOUTES ses liaisons, pas une",()=>{
  /* Un tube traversant est monte en CHAINE -- 1→2, 2→3 --, chaque intervalle
     avec sa propre hauteur donc sa propre resistance. Le tableau en montre
     deux lignes ; la sonde doit en montrer deux aussi. Elles portent le meme
     courant l'une apres l'autre, mais PAS la meme chute. */
  const garde=[SIM.resDC,SIM.dcIndex,SIM.dcImages,SIM.dcQuoi,SIM.ouvert,
               SIM.analyse,SIM.dcSonde];
  try{
    dcSondeArmer("echauffement");
    SIM.resDC.vias=dcSondeVias();
    /* SUR LA COUCHE 1, les deux liaisons du tube sont dans sa portee. */
    const deux=simDCViasEn(11,10,1);
    if(deux.length!==2)
      throw new Error(deux.length+" liaison(s) au lieu de deux sur la couche 1");
    if(Math.abs(deux[0].chute-deux[1].chute)<1e-9)
      throw new Error("les deux liaisons rendent la meme chute : elles n'ont "+
                      "pas la meme hauteur");
    /* SUR LA COUCHE 0, seule la premiere est a portee : la seconde relie 2 et
       3, et la rendre la ferait croire qu'on peut la toucher d'en haut. */
    const une=simDCViasEn(11,10,0);
    if(une.length!==1)
      throw new Error(une.length+" liaison(s) au lieu d'une sur la couche 0");
    if(une[0].couche_b!==1)throw new Error("mauvaise liaison retenue");
  }finally{[SIM.resDC,SIM.dcIndex,SIM.dcImages,SIM.dcQuoi,SIM.ouvert,
            SIM.analyse,SIM.dcSonde]=garde;}
});

T("sonde : un via parle meme sans cuivre peint sous lui",()=>{
  /* AU DROIT D'UN VIA, la couche peinte peut n'avoir aucun cuivre du net : un
     anti-pad l'a evidee, ou le via ne debouche que plus bas. Se taire la
     serait se taire pile a l'endroit ou l'on a le plus a dire. */
  const garde=[SIM.resDC,SIM.dcIndex,SIM.dcImages,SIM.dcQuoi,SIM.ouvert,
               SIM.analyse,SIM.dcSonde];
  try{
    dcSondeArmer("echauffement");
    SIM.resDC.vias=[{x:30, y:30, couche_a:0, couche_b:1, net:"VDD",
                     repere:"T9", percage:0.4, resistance:5e-4,
                     courant:1.5, chute:7.5e-4, relie:true}];
    /* En 30;30 il n'y a AUCUN noeud : le carreau est vide. */
    if(simDCNoeudEn(30,30,0)>=0)throw new Error("le carreau n'est pas vide");
    const lu=simDCLireEn(30,30,0);
    if(!lu)throw new Error("la sonde se tait sur un via sans cuivre peint");
    if(lu.valeur!==null)throw new Error("une valeur de carreau inventee");
    if(!/T9/.test(lu.lignes.join(" ")))throw new Error("le via manque");
    if(lu.rang!==-1)throw new Error("un rang de noeud invente : "+lu.rang);
    /* ET LE SURVOL DOIT REDESSINER : sans cela l'etiquette n'apparaitrait
       jamais la. */
    SIM.dcSonde=null;
    if(!simDCSurvol(30,30,0))throw new Error("le survol ne dit rien");
  }finally{[SIM.resDC,SIM.dcIndex,SIM.dcImages,SIM.dcQuoi,SIM.ouvert,
            SIM.analyse,SIM.dcSonde]=garde;}
});

T("sonde : deux vias dans le MEME carreau ne se confondent pas",()=>{
  /* LE CARREAU NE SUFFIT PLUS A DIRE SI L'AFFICHAGE A CHANGE. Sur une
     couture, deux vias voisins tombent dans le meme carreau de trame, et
     comparer les seuls rangs de noeud laissait l'etiquette du premier
     affichee au-dessus du second. On compare donc ce qui est ECRIT. */
  const garde=[SIM.resDC,SIM.dcIndex,SIM.dcImages,SIM.dcQuoi,SIM.ouvert,
               SIM.analyse,SIM.dcSonde];
  try{
    dcSondeArmer("echauffement");
    /* Deux vias a 0,3 mm l'un de l'autre : meme carreau (le pas vaut 1 mm),
       et des percages assez fins pour que les disques ne se recouvrent pas. */
    SIM.resDC.vias=[
      {x:10.85, y:10, couche_a:0, couche_b:1, net:"VDD", repere:"A",
       percage:0.1, resistance:5e-4, courant:1.0, chute:5e-4, relie:true},
      {x:11.15, y:10, couche_a:0, couche_b:1, net:"VDD", repere:"B",
       percage:0.1, resistance:5e-4, courant:0.2, chute:1e-4, relie:true}
    ];
    const marge=SIM.resDC.pas;
    if(!(marge>=0.3))throw new Error("le cas ne place pas les deux vias dans "+
                                     "le meme carreau");
    /* On regarde depuis un point plus proche de A, puis plus proche de B :
       les deux disques se chevauchent, mais l'ORDRE change -- le plus charge
       en tete -- donc ce qui est ECRIT change. */
    SIM.dcSonde=null;
    if(!simDCSurvol(10.85,10,0))throw new Error("le premier survol se tait");
    const avant=SIM.dcSonde.lignes.join("|");
    SIM.resDC.vias[1].courant=5.0;    // B devient le plus charge
    SIM.resDC.vias[1].chute=2.5e-3;
    if(!simDCSurvol(11.15,10,0))
      throw new Error("passer d'un via a l'autre ne redessine pas");
    if(SIM.dcSonde.lignes.join("|")===avant)
      throw new Error("l'etiquette n'a pas change");
  }finally{[SIM.resDC,SIM.dcIndex,SIM.dcImages,SIM.dcQuoi,SIM.ouvert,
            SIM.analyse,SIM.dcSonde]=garde;}
});

T("sonde : un via hors calcul le DIT au survol",()=>{
  /* Il est dans la carte, il n'est pas dans le calcul. Le passer sous silence
     laisserait croire que le resultat porte sur la carte entiere -- et c'est
     justement le via qu'on va chercher du curseur quand un chiffre surprend. */
  const garde=[SIM.resDC,SIM.dcIndex,SIM.dcImages,SIM.dcQuoi,SIM.ouvert,
               SIM.analyse,SIM.dcSonde];
  try{
    dcSondeArmer("echauffement");
    SIM.resDC.vias=[{x:11, y:10, couche_a:0, couche_b:1, net:"VDD",
                     repere:"T4", percage:0.4, resistance:0, courant:0,
                     chute:0, relie:false,
                     motif:"aucun cuivre du net sous le via"}];
    const t=simDCLireEn(11,10,0).lignes.join(" | ");
    if(!/hors calcul/.test(t))throw new Error("le via non relie se tait : "+t);
    if(/mA|mΩ/.test(t.split("T4")[1]||""))
      throw new Error("un via hors calcul annonce des chiffres : "+t);
  }finally{[SIM.resDC,SIM.dcIndex,SIM.dcImages,SIM.dcQuoi,SIM.ouvert,
            SIM.analyse,SIM.dcSonde]=garde;}
});

T("sonde : sans carte affichee, elle se tait",()=>{
  /* L'onglet Impedance ne doit pas voir passer d'etiquette de chute DC, et un
     panneau ferme non plus. */
  const garde=[SIM.resDC,SIM.dcIndex,SIM.dcImages,SIM.ouvert,SIM.analyse,
               SIM.dcSonde];
  try{
    dcSondeArmer();
    simDCSurvol(10,10,0);
    if(!SIM.dcSonde)throw new Error("rien sous le curseur");
    SIM.analyse="impedance";
    if(!simDCSurvol(11,10,0))
      throw new Error("passer sur un autre onglet doit effacer l'etiquette");
    if(SIM.dcSonde)throw new Error("l'etiquette survit a l'onglet Impedance");
  }finally{[SIM.resDC,SIM.dcIndex,SIM.dcImages,SIM.ouvert,SIM.analyse,
            SIM.dcSonde]=garde;}
});

T("sonde : l'index se bat une fois, et refuse ce qu'il ne peut pas indexer",()=>{
  if(simDCIndexer(null)!==null)throw new Error("un index sans resultat");
  if(simDCIndexer({noeuds:[]})!==null)throw new Error("un index sans noeud");
  const ix=simDCIndexer(dcResSonde());
  if(ix.table.size!==5)throw new Error("noeuds indexes : "+ix.table.size);
  if(ix.pas!==1)throw new Error("pas : "+ix.pas);
  /* L'ancre est le MINIMUM des noeuds, pas l'origine du monde : une selection
     loin de l'origine s'indexe comme une autre. */
  if(ix.xmin!==10||ix.ymin!==10)
    throw new Error("ancre : "+ix.xmin+" ; "+ix.ymin);
});

T("carte DC : rien n'est peint tant que l'onglet DC n'est pas ouvert",()=>{
  const ouvert=SIM.ouvert, analyse=SIM.analyse, res=SIM.resDC, im=SIM.dcImages;
  try{
    SIM.resDC={}; SIM.dcImages={images:new Map()};
    SIM.ouvert=true; SIM.analyse="impedance";
    if(simDCActif())throw new Error("la carte DC peint sous l'onglet Impedance");
    SIM.analyse="dc";
    if(!simDCActif())throw new Error("la carte DC ne peint pas sous son onglet");
    SIM.ouvert=false;
    if(simDCActif())throw new Error("la carte DC peint panneau ferme");
  }finally{
    SIM.ouvert=ouvert;SIM.analyse=analyse;SIM.resDC=res;SIM.dcImages=im;
  }
});

T("chute DC : une pastille effacee disparait du panneau",()=>{
  const c=dcCarte();
  const qa=padsWorld(c.a)[0];
  dcBorne("source",qa.x,qa.y);
  if(!SIM_PCB.dcBornes().length)throw new Error("borne non posee");
  S.fps=S.fps.filter(f=>f!==c.a);touch();
  if(SIM_PCB.dcBornes().length)
    throw new Error("la borne survit a la pastille qui la portait");
});

if(require.main===module)require("./commun.js").fin();
