/* =============================================================================
   commun/simulation-em.js
   Simulation électromagnétique : le panneau, le transport, la carte de chaleur.

   CE FICHIER EST LE SOCLE, ET IL N'EST PLUS SEUL. Le panneau est découpé par
   famille en scripts globaux, sans module ni bundler : ils partagent la même
   portée et se chargent dans CET ORDRE (balises <script> des pages, bancs
   Node, monofichier) :
     simulation-em.js            le socle : ligne de transmission, dessin, voile,
                                 cartes de chaleur, serveur, courbe S, fiche
     simulation-em-si.js         SI : section, masse, plages, couture, retour,
                                 Z différentielle, profil, bus synchrone
     simulation-em-crosstalk.js  SI : « Crosstalk », le scan normalisé
     simulation-em-pi.js         PI : chute DC, PDN Z(ω), découplage, ΔI
     simulation-em-rf.js         RF : le S₂₁ entre deux ports
     simulation-em-oeil.js       SI : le diagramme de l'œil
     simulation-em-audit.js      l'audit de la carte
     simulation-em-panneau.js    le registre, les onglets, le lancement,
                                 `simInit` — EN DERNIER : le registre nomme au
                                 chargement les fonctions de toutes les familles
   Ce que la suite de cet en-tête dit « plus bas » se trouve par son titre de
   section dans l'un de ces fichiers.

   TROIS FAMILLES. Le panneau se range en **SI** — intégrité du
   signal, ce qu'un front devient en parcourant le cuivre —, **PI** —
   intégrité de l'alimentation, ce que le réseau de distribution laisse passer
   — et **RF** — le S₂₁ d'une chaîne d'adaptation entre deux ports.
   SI porte « Impédance », « Z différentielle », « Crosstalk » et
   « Current Return Path » ; PI porte « Chute DC ».

   TROIS DES QUATRE DE SI LISENT LA MÊME RÉPONSE DU SERVEUR, et c'est voulu :
   changer d'onglet ne relance rien, et les trois fiches parlent
   nécessairement du même cuivre. Elles ne posent pas la même question —
   l'impédance est une propriété de la SECTION DROITE, le chemin de retour une
   propriété de la LIAISON VERTICALE, la Z différentielle une propriété de DEUX
   sections côte à côte. Une piste parfaitement à 50 Ω peut avoir un retour
   catastrophique : des défauts distincts, que les empiler dans une fiche
   unique rendait invisibles.

   LA QUATRIÈME EST À PART, ET C'EST ASSUMÉ. « Crosstalk » a sa propre route
   (`/api/crosstalk`), son propre calcul et son propre résultat, parce qu'elle
   ne répond pas à la même question avec les mêmes données : les trois autres
   lisent une SECTION DROITE, elle lit [C] et [L] bloc par bloc le long du
   parcours. C'est le NIVEAU 2, le scan normalisé : le pic de bruit relatif
   — k_total, NEXT et FEXT en pour-cent de l'agresseur et en dB, chacun vert,
   orange ou rouge — sous un échelon unitaire et un front t_r, pour la piste
   sélectionnée ou pour toute la carte ; et OÙ, le long du parcours, le NEXT
   se fabrique. Voir « CROSSTALK », plus bas.

   ELLE A REMPLACÉ UN ONGLET « DIAPHONIE », ET LE REMPLACEMENT EST TOTAL. Celui-
   ci résolvait UNE section droite et rendait UN coefficient par longement : il
   disait combien, jamais où, et sa carte de chaleur ATTRIBUAIT le bruit aux
   tronçons au prorata du couplage local au lieu de le mesurer le long de la
   piste. Tout ce qu'il chiffrait — NEXT, FEXT — se lit désormais sous
   « Crosstalk », avec une abscisse en plus. Garder les deux aurait laissé deux verdicts concurrents sur le même
   cuivre, obtenus par deux physiques différentes : c'est exactement le genre
   de désaccord qu'on ne sait pas arbitrer devant un client.

   Le registre est `SIM_FAMILLES` / `SIM_ANALYSES`, plus bas : une analyse y
   déclare son nom, ses commandes, son branchement, sa sortie, et si elle peint
   la carte. En ajouter une, c'est ajouter une entrée — l'onglet apparaît seul.

   CE QUE FAIT « IMPÉDANCE » : le serveur résout la section droite de chaque
   tronçon par méthode des moments (`rust/ligne_mom`), rend son impédance
   caractéristique à la fréquence centrale, et les paramètres S de la liaison
   entière par mise en cascade. La page peint le résultat SUR la piste et
   l'écrit à côté.

   CE QUE FAIT « Z DIFFÉRENTIELLE » : la même section, à N conducteurs
   (`ligne_mom.solve_multiline`) — toutes les voisines d'une même piste y
   entrent, parce qu'une piste et ses deux voisines font UN problème à trois et
   non deux problèmes à deux. La matrice de capacité de Maxwell [C], puis
   [L] = μ₀ε₀[C₀]⁻¹ ; les modes pair et impair en sortent, donc Z différentielle
   et Z commune. L'autre moitié d'une paire n'étant pas toujours dans la
   sélection, chaque outil joint au problème le `voisinage` : le cuivre qui
   passe à portée. C'est le serveur qui apparie.

   LA SÉLECTION EST L'AGRESSEUR SOUS « CROSSTALK », et c'est le sens de lecture
   de tout l'onglet. On clique le net qu'on sait bruyant — l'horloge, le nœud
   de découpage, le bus qui commute — et la fiche dit CE QU'IL INFLIGE à chaque
   piste qui le longe.

   TROIS RÈGLES EN DÉCOULENT, qu'aucune ne se devine en lisant le tableau :

     · UN PARTENAIRE DIFFÉRENTIEL DÉCLARÉ N'EST PAS UNE VICTIME. Une paire est
       serrée par construction, et son couplage EST son mode impair — celui que
       le récepteur différentiel rejette. C'est l'onglet Z différentielle qui la
       juge, en ohms. Une voisine simplement proche, elle, compte ;
     · RIEN NE SE TOTALISE. Une VICTIME additionne ses agresseurs — trois à 3 %
       lui font 9 % —, un AGRESSEUR non : ses victimes sont des nets différents,
       chacun avec son budget. Chaque ligne se juge donc seule ;
     · CHAQUE VICTIME SE JUGE SUR LE PIRE DE SES DEUX BOUTS. Le NEXT s'observe
       à son bout proche, le FEXT à son bout lointain : jamais au même point,
       donc jamais additionnés, ni en pour-cent ni en volts.

   CE QUE CE BOUT-LÀ DE LA LUNETTE NE MONTRE PAS : les AUTRES agresseurs de
   chaque victime. Le chiffre annoncé est ce qu'elle prend à la sélection, pas
   son bruit total — c'est un minorant, et la fiche le dit.

   ET CE QUE LA SECTION DROITE NE SAIT PAS DÉCRIRE DU TOUT : les pistes
   SUPERPOSÉES. Elle n'a qu'un plan de conducteurs et les pose tous à la même
   hauteur ; les voisines d'une AUTRE couche étaient donc écartées côté serveur
   avant tout calcul, et disparaissaient sans un mot — ce qui se lit comme un
   couplage nul, alors que deux pistes superposées couplent souvent PLUS que
   les mêmes côte à côte. Elles sont désormais CHERCHÉES et rendues
   (`superposes`, affiché par `simCoupleSuperposes`) : la longueur en regard,
   le décalage de cuivre à cuivre et le diélectrique qui sépare les deux
   faces. Le couplage n'est toujours pas chiffré — il faudrait une section à
   conducteurs empilés —, mais il n'est plus invisible, et la fiche annonce
   alors ses chiffres comme un PLANCHER. Les longements qu'un plan de référence
   sépare sont comptés et tus : le plan est un écran, et c'est la raison d'être
   de l'empilage.

   Le solveur est un exécutable natif (Rust) : un navigateur ne peut pas l'exécuter,
   et c'est la seule raison pour laquelle ce fichier parle à un serveur — le
   chemin est exactement celui de la visionneuse IPC-2581.

   CE QUE LE MODÈLE COUVRE, ET CE QU'IL NE COUVRE PAS. La méthode est vérifiée
   à 0,4 % près contre Hammerstad-Jensen (microruban) et à 0,3 % contre la
   solution exacte en intégrales elliptiques (triplaque) — ce n'est pas une
   formule ajustée, c'est un calcul de champ sur la section, et il traite des
   cas que les formules ne savent pas traiter, à commencer par la triplaque
   décentrée. Mais il ne voit qu'une suite de sections uniformes : les coudes,
   les moignons, les transitions de via et le rayonnement n'y sont pas. Le
   serveur joint cet avertissement à chaque réponse, et le panneau l'affiche.

   Deux outils l'utilisent, et ils n'ont pas le même document :

     · **l'éditeur PCB** connaît son empilage physique au micron près, et sa
       sélection porte les trois gestes — clic, Maj+clic, Maj+clic à nouveau ;
     · **la visionneuse IPC-2581** lit une carte livrée, dont l'empilage est
       parfois muet ; l'utilisateur l'a alors complété à la main.

   Ce fichier ne connaît ni l'un ni l'autre. Tout ce qui diffère passe par un
   adaptateur remis à `simInit()`, comme `commun/reperage.js` et son `RP_ED` :

     outil            -> "editeur-pcb" | "visionneuse-ipc2581"
     carte()          -> texte           nom du document
     refCandidats()   -> [{net, defaut, quoi}]   les nets qui pourraient être
                                         la masse de référence, le meilleur
                                         d'abord ; `defaut` dit lesquels sont
                                         proposés d'office
     probleme(opts)   -> {doc, objets, portee, notes, couture, voisins}
                         ou {erreur, conseil}
     bout(pt, obj)    -> texte           ce qu'il y a au point `pt` [x,y] sur
                                         la couche de `obj` (l'objet du
                                         document d'échange) : « pastille
                                         J1.1 », « via », ou "" si l'outil ne
                                         sait pas. Sert à NOMMER les deux
                                         ports. Facultatif
     redessiner()                        redessine le canevas de l'outil
     astuce(txt)                         la ligne de pied de page

   Et le document que rend `probleme()` porte, pour les deux analyses de
   couplage, deux champs de plus — un outil qui ne les met pas voit les deux
   onglets le dire plutôt que d'afficher une page vide :

     voisinage  [{type,start,end,width,layer,net,copper_thickness}]
                le cuivre qui passe à portée de la sélection, au même format
                que la géométrie. L'AGRESSEUR N'EST JAMAIS DANS LA SÉLECTION,
                et l'autre moitié d'une paire différentielle non plus. Un
                tronçon dont le net est une MASSE DE RÉFÉRENCE y devient une
                piste de garde — dans la section, à zéro volt, sans port
     paires     [[netP, netN], ...]   les paires déclarées par l'outil, quand
                il en tient. À défaut, le serveur lit les suffixes

   Et pour l'analyse « Chute DC », deux méthodes FACULTATIVES — un outil qui
   ne les déclare pas voit l'onglet dire pourquoi il ne calcule pas :

     cuivreDC()   -> {polygones, vias, sources, references, pas}
                     ou {erreur, conseil}    le problème résistif, en mm
     peindreDC(r)                        peint la carte de potentiel

   Et pour l'analyse « Crosstalk », UNE méthode FACULTATIVE — un outil qui ne
   la déclare pas voit l'onglet dire ce qui lui manque, plutôt qu'une page
   vide :

     problemeCrosstalk(opts) -> {doc, objets, portee, notes}
                     ou {erreur, conseil}
                     Le document « cao-crosstalk-1 ». Il porte la géométrie et
                     le voisinage comme celui de la simulation, mais AVEC LES
                     COUCHES ADJACENTES — deux pistes superposées couplent, et
                     les écarter d'office ferait lire un couplage nul là où il
                     est maximal — et trois champs que rien d'autre ne demande :

                       couture    {positions:[{s, cote}]}   les vias de couture
                                  projetés sur l'ABSCISSE du parcours, en mm.
                                  Sans eux on ne connaît que le pire trou par
                                  tronçon, et la zone à risque est alors le
                                  tronçon entier
                       fentes     [{s, longueur, plans, quoi,
                                    d1, d2, largeur, borne, retour, x, y}]
                                  les discontinuités du plan de référence
                                  sous le parcours. Ne pas envoyer le champ
                                  DU TOUT quand on n'a pas su sonder : une
                                  liste vide se lit « rien à signaler », ce
                                  qui est le contraire. d1 / d2 : les détours
                                  du retour à gauche (+1, comme la couture) et
                                  à droite du sens de marche, en mm ; retour :
                                  les plans qui ferment encore le retour sous
                                  la fente (vide : tous coupés). C'est avec eux
                                  que le serveur chiffre l'impédance commune
                                  d'une fente franchie par les deux pistes
                       vias_masse [{x, y, a, b}]            de quoi juger les
                                  changements de couche

   Et pour la « Vérification de la carte », UNE méthode FACULTATIVE :

     carteEntiere() -> {doc:{unite_mm, pistes, arcs, pastilles, …}, parDefaut}
                     ou {erreur, conseil}
                     Toute la carte, dans les unités de l'outil (`unite_mm`
                     dit combien de millimètres fait une unité) : les pistes
                     {c, n, w, p:[x,y,…]} et les arcs {c, n, w, s, e, m, h}
                     des SEULES couches de cuivre, et les pastilles déjà
                     PLACÉES {x, y, r (rayon inscrit), c, n} — un via ou un
                     trou sans `c` vaut pour toutes les couches. Puis, pour
                     les règles électriques : plans [{c, n, o, t}] (le cuivre
                     des surfaces, un contour et ses trous par entrée),
                     contour {o, t} (le bord de la carte), percages [{x, y,
                     d, n, de, a}] (trous métallisés, portée par noms de
                     couche, absente : traversant), composants [{ref, c,
                     broches:[{x, y, n, pin}]}], stackup, vias, natures,
                     bruyants, paires, reference_nets. `c` et `n` sont des
                     NOMS : le rapport les écrit tels quels. `parDefaut`
                     nomme les nets de signal classés Lent faute d'indice.

   `doc` est le document d'échange, `objets` la liste des objets de l'outil
   ALIGNÉE sur `doc.geometry.objects` : c'est par cet alignement que le
   résultat du serveur retrouve la piste à peindre. `opts` porte ce que
   l'utilisateur a saisi : {f1, f2, points, fc, z0} — hertz et ohms.

   QUI EST LA MASSE ? C'est une question que le cuivre ne répond pas tout seul,
   et elle commande tout le calcul coplanaire. Le panneau la pose ici, une fois,
   et les deux outils lisent la réponse par `simRefSet()` — l'un la déduit du
   rôle de ses couches, l'autre la devine sur le cuivre livré, mais aucun des
   deux ne décide seul : l'utilisateur voit la proposition et peut la corriger.
   Avant, tout cuivre d'un autre net comptait comme masse ; un îlot d'un autre
   signal aussi, donc, et il n'y avait rien pour le dire.
   ============================================================================= */
"use strict";

const SIM_ROUTE="/api/simulation";
const SIM_DC_ROUTE="/api/simulation-dc";
const SIM_DC_FORMAT="cao-sim-dc-1";   // FORMAT de rust/dc_solver

/* ===========================================================================
   LIGNE DE TRANSMISSION, FORMULE LÉGÈRE
   `g` : {kind:"strip"|autre (microruban), er, h, b, t}, en mm.
   =========================================================================== */
/* L'ÉPAISSEUR DU CUIVRE, RAMENÉE À UNE LARGEUR.

   Hammerstad-Jensen traite un ruban d'épaisseur nulle. Un ruban épais porte de
   la charge sur ses flancs : il se comporte comme un ruban mince un peu plus
   large. Sans cette correction, la fiche lisait systématiquement HAUT — 51,0 Ω
   là où le solveur de section donne 48,0 —, et l'écart passait pour le prix de
   la formule légère alors que c'était un terme manquant.

   LES FLANCS SONT DANS L'AIR (constat 30, rust/ligne_mom 2.12.0) : le
   ruban élargi n'a pas la même largeur avec et sans diélectrique. Hammerstad
   et Jensen (IEEE MTT-S Digest 1980, éq. 6-7) élargissent de
       Δw1 = (t/π) ln(1 + 4e h / (t coth² √(6,517 w/h)))      dans l'air,
       Δwr = Δw1 (1 + 1/cosh √(εr − 1)) / 2                   avec le stratifié,
   puis  εeff = ε(wr) [Z_air(w1) / Z_air(wr)]²  et  Z0 = Z_air(w1) / √εeff.
   La même largeur des deux côtés — ce que faisait cette page, copie de
   l'ancien `_largeur_effective()` — comptait les flancs dans le stratifié :
   εeff MONTAIT avec l'épaisseur au lieu de baisser.

   `ltWeff` rend la largeur DANS L'AIR (celle de `_largeur_effective()` du
   solveur, même formule), `ltWeffDiel` celle avec le stratifié (sa
   `_part_des_flancs()` pour un microruban nu : la formule légère ne connaît ni
   vernis ni couverture). Les ε(w) et Z_air(w) restent les formes fermées de
   la page (Hammerstad 1975), pas celles, ajustées, de 1980. */
function ltWeff(g,w){
  const t=g.t||0, h=Math.max(g.h,1e-4);
  if(!(t>0)||!(w>0))return w;
  const cth=1/Math.tanh(Math.sqrt(6.517*w/h));
  return w+(t/Math.PI)*Math.log(1+4*Math.E*h/(t*cth*cth));
}
function ltWeffDiel(g,w){
  return w+(ltWeff(g,w)-w)*0.5*(1+1/Math.cosh(Math.sqrt(Math.max(g.er-1,0))));
}
/* Z0 dans l'air d'un ruban mince de largeur réduite u = w/h (Hammerstad, deux
   branches selon que la piste est plus étroite ou plus large que h). */
function ltZair(u){
  return u<=1 ? 60*Math.log(8/u+u/4)
              : 120*Math.PI/(u+1.393+0.667*Math.log(u+1.444));
}
/* Permittivité effective (Hammerstad). Le microruban a de l'air d'un côté :
   il voit une moyenne entre l'air et le stratifié, et d'autant plus de
   stratifié que la piste est large devant la hauteur du diélectrique. La
   triplaque, noyée, ne voit que le stratifié. Cuivre épais : voir `ltWeff`. */
function ltEeff(g,w){
  if(g.kind==="strip")return g.er;
  const h=Math.max(g.h,1e-4), x1=Math.max(ltWeff(g,w),1e-4),
        xr=Math.max(ltWeffDiel(g,w),1e-4);
  const e=(g.er+1)/2+(g.er-1)/2/Math.sqrt(1+12*h/xr);
  return xr===x1 ? e : e*Math.pow(ltZair(x1/h)/ltZair(xr/h),2);
}
/* Impédance caractéristique. Microruban : Hammerstad-Jensen, en deux branches
   selon que la piste est plus étroite ou plus large que la hauteur du
   diélectrique — c'est la même courbe, mais aucune des deux expressions ne la
   suit sur toute sa longueur. Triplaque : Wheeler 1978, celle du solveur.

   UNE SEULE FORMULE LÉGÈRE pour l'éditeur PCB et la visionneuse (et `dpZ0()`
   des paires différentielles) : deux copies avaient divergé — arrondi d'ε_eff
   avant le calcul de Z₀ d'un côté, refus d'une hauteur nulle de l'autre. Pas
   d'arrondi ici : il fait des paliers dans les recherches de largeur par
   dichotomie ; l'affichage arrondit.

   CE QUE CETTE FORMULE EST, ET CE QU'ELLE N'EST PAS. C'est l'aperçu : elle
   répond au clic, sans serveur, et elle vaut mieux que le pour cent
   sur un microruban courant. Elle ne voit pas ce que voit le panneau
   « Simulation EM » — une triplaque décentrée, une piste interne couverte, une
   section qui sort de son domaine d'ajustement. Les deux ne se remplacent pas
   l'un l'autre ; ils se recoupent, et c'est le recoupement qui informe. */
function ltZ0(g,w){
  if(!(w>0))return 0;
  if(g.kind==="strip"){
    /* Wheeler 1978 (Wadell 3.5.1), mot pour mot `_z_air_triplaque()` de
       rust/ligne_mom, divisée par √εr. L'IPC-2141A ne vaut que sous
       w/b ≈ 0,35 et rendait 0 dès que son logarithme passait sous 1 — une
       piste large sur un stratifié mince. b est l'écart entre les plans. */
    const b=Math.max(g.b,1e-4), t=g.t||0, x=t/b;
    if(!(t<b))return 0;
    let wp=w/b;
    if(x>0){
      const m=2/(1+(2/3)*x/(1-x));
      wp=w/(b-t)+(x/(Math.PI*(1-x)))*(1-0.5*Math.log(
        Math.pow(x/(2-x),2)+Math.pow(0.0796*x/(w/b+1.1*x),m)));
    }
    if(!(wp>0))return 0;
    const a=4/(Math.PI*wp);
    return 376.730313668/(4*Math.PI)/Math.sqrt(g.er)
      *Math.log(1+a*(2*a+Math.sqrt(4*a*a+6.27)));
  }
  if(!(g.h>0))return 0;
  return ltZair(ltWeff(g,w)/g.h)/Math.sqrt(ltEeff(g,w));
}

/* ===========================================================================
   OUTILS DE DESSIN ET DE LECTURE COMMUNS À L'ÉDITEUR PCB ET À LA VISIONNEUSE
   Indépendants du repère et de l'unité de la page (chacune passe les siens).
   =========================================================================== */
/* ==========================================================================
   LE VOILE — CE QUI N'EST PAS DANS LA SIMULATION S'ESTOMPE
   --------------------------------------------------------------------------
   Posé par `paint()` JUSTE AVANT les cartes de chaleur. Voir `simVoileActif`
   (commun/simulation-em.js) : tout ce qui a été dessiné avant s'efface d'un
   cran, tout ce qui se peint après reste plein — le cuivre qui n'entre dans
   aucun calcul cesse de se confondre avec celui qui porte une couleur de
   chaleur, et une couleur de COUCHE cesse de se lire comme une couleur de
   BRUIT.

   IL SE POSE EN PIXELS ÉCRAN, à la transformation d'identité : c'est la toile
   entière qu'il couvre, pas une région du monde.
   ========================================================================== */
function simVoile(c,w,h,fond){
  if(typeof simVoileActif!=="function"||!simVoileActif())return;
  c.save();
  c.setTransform(1,0,0,1,0,0);
  c.globalAlpha=SIM_VOILE_ALPHA;
  c.fillStyle=fond;
  c.fillRect(0,0,w,h);
  c.restore();
}
/* Les cartouches déjà posés dans l'image (pixels écran) : le suivant qui en
   chevauche un se décale, au lieu de le recouvrir. `var` : dans le bundle d'un
   seul script, paint() peut passer ici avant que ce fichier ne s'exécute. */
var SIM_Z_CARTOUCHES=[];
function simZPlaceLibre(x,y,w,h){
  const chevauche=(px,py)=>SIM_Z_CARTOUCHES.some(r=>
    Math.abs(r.x-px)<(r.w+w)/2+2&&Math.abs(r.y-py)<(r.h+h)/2+2);
  let py=y;
  for(let k=1;k<8&&chevauche(x,py);k++)py=y+(k%2?1:-1)*Math.ceil(k/2)*(h+3);
  SIM_Z_CARTOUCHES.push({x,y:py,w,h});
  return py;
}

/* ==========================================================================
   LA CARTE D'IMPÉDANCE PEINTE SUR LE CUIVRE — Z₀ ou Z_diff tronçon par
   tronçon, un seul peintre pour les deux pages. Ce qui diffère tient dans
   `SIM_ED.z`, l'adaptateur de la page :
     · `monde(c, dpr)` pose le repère du monde et rend un pixel écran dans
       l'unité du monde ;
     · `trait(obj)` rend le morceau de cuivre d'un objet envoyé — sa largeur,
       son net, `tracer(c)` qui le peint, son `milieu` et son `debut` en
       coordonnées du monde —, ou null ;
     · `partenaires(trait, net)` les morceaux de la piste partenaire couplés à
       ce trait (Z différentielle) ;
     · `proche(trait, net, lotPartenaire)` le point le plus proche de la piste
       partenaire, à moins de 4 mm du milieu du trait, ou null ;
     · `avantTraits(c, traits)`, s'il existe, peint avant le cuivre.
   ========================================================================== */
/* `var` : dans le bundle d'un seul script, paint() peut passer ici avant que
   ce fichier ne s'exécute. */
var simZDrawnLabels=new Set();
function simZTrace(c,dpr){
  /* paint() passe ici avant que le panneau ne soit branché (simInit). */
  if(!SIM_ED||!SIM_ED.z)return;
  if(typeof simCarteActive!=="function"||!simCarteActive())return;
  simZDrawnLabels.clear();
  SIM_Z_CARTOUCHES.length=0;
  /* Le cuivre de TOUS les lots d'abord, les étiquettes ensuite : peintes lot
     par lot, celles d'une paire différentielle passaient sous la piste
     partenaire, peinte après elles. Chaque passe dans simPourChaqueLot : c'est
     lui qui met SIM.objets / SIM.res du lot en place, et les remet en sortant. */
  if(typeof simPourChaqueLot!=="function"){
    const t=simZTraceLot(c,dpr,null);simZValeurs(c,dpr,t,null);simZNumeroLot(c,dpr,null,t);return;
  }
  const traits=[];
  simPourChaqueLot(function(lot){traits.push(simZTraceLot(c,dpr,lot));});
  let i=0;
  simPourChaqueLot(function(lot){const t=traits[i++];simZValeurs(c,dpr,t,lot);simZNumeroLot(c,dpr,lot,t);});
}

/* Le net partenaire d'un trait en Z différentielle : celui que le serveur a
   nommé, sinon celui de l'autre lot, sinon celui que le panneau désigne. */
function simZNetPartenaire(t,lot){
  let net=(t.chaleur&&t.chaleur.z_diff_net)||"", alt=null;
  if(typeof SIM!=="undefined"&&SIM.lots&&SIM.lots.length>=2){
    const cur=(lot&&lot.net)||(SIM.res&&SIM.res.net)||t.net||"";
    alt=SIM.lots.find(l=>l&&l!==lot&&l.net&&l.net!==cur)||null;
    if(!net&&alt)net=alt.net;
  }
  if(!net&&typeof simCarteDiffPartenaire==="function")
    net=(simCarteDiffPartenaire()||{}).net||"";
  return {net:net, lot:alt};
}

function simZTraceLot(c,dpr,lot){
  const Z=SIM_ED.z;
  const px=Z.monde(c,dpr);                   // un pixel écran, en unités monde
  const quoi=typeof simCarteQuoi==="function"?simCarteQuoi():"";
  c.save();
  c.lineCap="round"; c.lineJoin="round";

  const traits=[];
  for(let i=0;i<SIM.objets.length;i++){
    const s=simCarteSegment(i);
    const t=s&&s.obj&&Z.trait(s.obj);
    if(!t)continue;
    traits.push(Object.assign(t,{valeur:s.valeur, texte:s.texte, couleur:s.couleur,
                                 obj:s.obj, seg:s.seg, chaleur:s.chaleur}));
  }

  // En mode Z différentielle, on repère aussi les tronçons de la piste partenaire
  const passesDiff=[];
  if(quoi==="zdiff")
    for(const t of traits){
      const net=simZNetPartenaire(t,lot).net;
      if(!net)continue;
      for(const p of Z.partenaires(t,net))passesDiff.push(Object.assign(p,{couleur:t.couleur}));
    }

  if(Z.avantTraits)Z.avantTraits(c,traits);

  const passe=(alpha,largeur)=>{
    for(const t of traits){
      c.strokeStyle=t.couleur(alpha); c.lineWidth=largeur(t.w); t.tracer(c);
    }
    // Surbrillance synchronisée de la piste partenaire couplée
    for(const pd of passesDiff){
      c.strokeStyle=pd.couleur(alpha); c.lineWidth=largeur(pd.w); pd.tracer(c);
    }
  };
  passe(0.30, w=>w+px*7);
  passe(0.95, w=>Math.max(w,px*2.5));
  passe(1.00, ()=>px*2);

  c.restore();
  return traits;
}

/* LE NUMÉRO DU LOT, POSÉ SUR SON CUIVRE. Le tableau du panneau parle de
   « lot 3 » ; sans ce jeton, rien sur la carte ne dit lequel c'est, et il
   faudrait déplier les quatre fiches pour retrouver le morceau qui sort de la
   bande. Il ne paraît que s'il y a plus d'un lot, et au DÉBUT du parcours : le
   milieu porte déjà l'étiquette d'impédance, et deux cartouches au même endroit
   se recouvrent. */
function simZNumeroLot(c,dpr,lot,traits){
  if(!lot||!lot.rang||!traits||!traits.length)return;
  if(typeof simLotsMultiples!=="function"||!simLotsMultiples())return;
  if(typeof simLotsSontPaireDiff==="function"&&simLotsSontPaireDiff())return; // Deux moitiés d'une même paire : ne pas polluer avec (1) et (2)
  const p=traits[0].debut, e=w2s(p.x,p.y);
  c.save();
  c.setTransform(1,0,0,1,0,0);
  c.scale(dpr,dpr);
  c.font="700 10px "+
    "\"JetBrains Mono\",\"SF Mono\",Consolas,\"Roboto Mono\",monospace";
  c.textAlign="center"; c.textBaseline="middle";
  c.beginPath();
  c.arc(e.x,e.y,9,0,2*Math.PI);
  c.fillStyle="rgba(15,16,18,0.9)"; c.fill();
  c.strokeStyle=traits[0].couleur(1); c.lineWidth=1.4; c.stroke();
  c.fillStyle="#e6e8ec";
  c.fillText(String(lot.rang),e.x,e.y+0.5);
  c.restore();
}

/* Les valeurs écrites sur la piste.
   Une étiquette par IMPÉDANCE DISTINCTE, et non par tronçon : une piste de
   cinquante segments de même largeur sur la même couche a une seule impédance,
   et cinquante fois « 48,0 Ω » empilés au même endroit ne se lisent pas. On
   pose donc l'étiquette au milieu du plus long tronçon de chaque valeur.

   Le texte est tracé en pixels écran, pas en unités monde : une étiquette qui
   grossit avec le zoom finit par couvrir la carte, et elle doit rester lisible
   quand on dézoome pour voir la liaison entière. */
function simZValeurs(c,dpr,traits,lot){
  const quoi=typeof simCarteQuoi==="function"?simCarteQuoi():"";
  const parValeur=new Map();
  for(const t of traits){
    if(!t.texte)continue;
    /* UNE ÉTIQUETTE PAR VALEUR AFFICHÉE, et non par tronçon : c'est le TEXTE
       qui groupe, si bien que la règle vaut pour les ohms comme pour les
       pourcentages, sans que ce fichier ait à savoir lequel des deux il pose. */
    const lg=(t.seg&&t.seg.longueur)||0;
    const p=parValeur.get(t.texte);
    if(!p||lg>p.lg)
      parValeur.set(t.texte,{lg:lg, valeur:t.valeur, texte:t.texte,
                             couleur:t.couleur, obj:t.obj, chaleur:t.chaleur, trait:t});
  }
  if(!parValeur.size)return;
  const retenues=simCarteRetenir(parValeur);

  c.save();
  c.setTransform(1,0,0,1,0,0);
  c.scale(dpr,dpr);
  c.font="600 11px "+
    "\"JetBrains Mono\",\"SF Mono\",Consolas,\"Roboto Mono\",monospace";
  c.textAlign="center"; c.textBaseline="middle";
  for(const v of retenues){
    /* Le milieu de la PLAGE, et non de la piste : une piste découpée en trois
       plages porte trois étiquettes, et chacune doit tomber sur le morceau
       qu'elle chiffre. */
    const m1=v.trait.milieu;
    const e1=w2s(m1.x,m1.y);
    let e2=null;
    let e=e1;

    if(quoi==="zdiff"){
      const pt=simZNetPartenaire(v.trait,lot);
      // Le point perpendiculaire le plus proche sur la piste partenaire
      const q=SIM_ED.z.proche(v.trait,pt.net,pt.lot);
      if(q){
        e2=w2s(q.x,q.y);
        e={x:(e1.x+e2.x)/2, y:(e1.y+e2.y)/2};
      }
    }

    // Déduplication : si deux lots calculent la même étiquette de paire, on ne la dessine qu'une fois
    const isDiffPair=typeof simLotsSontPaireDiff==="function"&&simLotsSontPaireDiff();
    const labelKey=isDiffPair
      ? ("diff_"+v.texte)
      : (v.texte+"_"+Math.round(e.x/8)+"_"+Math.round(e.y/8));
    if(simZDrawnLabels.has(labelKey))continue;
    simZDrawnLabels.add(labelKey);

    const txt=v.texte;
    const w=c.measureText(txt).width+14;
    const h=19;

    // Repère de couplage / accolade entre les deux pistes
    if(e2){
      const dx=e2.x-e1.x, dy=e2.y-e1.y;
      const d=Math.hypot(dx,dy);
      if(d>1){
        const tx=-dy/d, ty=dx/d;
        const tk=4.5;

        c.save();
        c.strokeStyle=v.couleur(0.7);
        c.lineWidth=1.2;

        // 1. Ligne de liaison entre les 2 pistes (en pointillés discrets)
        c.beginPath();
        c.setLineDash([2,2]);
        c.moveTo(e1.x,e1.y);
        c.lineTo(e2.x,e2.y);
        c.stroke();
        c.setLineDash([]);

        // 2. Ticks perpendiculaires sur chaque piste
        c.beginPath();
        c.moveTo(e1.x-tx*tk, e1.y-ty*tk);
        c.lineTo(e1.x+tx*tk, e1.y+ty*tk);
        c.moveTo(e2.x-tx*tk, e2.y-ty*tk);
        c.lineTo(e2.x+tx*tk, e2.y+ty*tk);
        c.stroke();

        // 3. Petits points de contact sur le cuivre
        c.fillStyle=v.couleur(1);
        c.beginPath();
        c.arc(e1.x,e1.y,2.2,0,2*Math.PI);
        c.arc(e2.x,e2.y,2.2,0,2*Math.PI);
        c.fill();

        c.restore();
      }
    }

    /* Décalé s'il en chevauche un autre, relié alors à son point par un trait */
    const yLibre=simZPlaceLibre(e.x,e.y,w,h);
    if(yLibre!==e.y){
      c.strokeStyle=v.couleur(0.8);c.lineWidth=1;
      c.beginPath();c.moveTo(e.x,e.y);c.lineTo(e.x,yLibre+(yLibre>e.y?-h/2:h/2));c.stroke();
      e={x:e.x,y:yLibre};
    }
    /* Un cartouche sombre sous le texte */
    c.fillStyle="rgba(15,16,18,0.88)";
    c.beginPath();
    if(c.roundRect)c.roundRect(e.x-w/2,e.y-h/2,w,h,4);
    else c.rect(e.x-w/2,e.y-h/2,w,h);
    c.fill();
    c.strokeStyle=v.couleur(1); c.lineWidth=1.3;
    c.stroke();
    c.fillStyle="#e6e8ec";
    c.fillText(txt,e.x,e.y+0.5);
  }
  c.restore();
}
/* Le paramètre t ∈ [0 ; 1] du point où la corde (x1,y1)→(x2,y2) coupe l'arête
   `a` (le format de `simXtAretes`), ou -1 si elle ne la coupe pas. */
function simXtCoupe(x1,y1,x2,y2,a){
  if(Math.max(x1,x2)<a[4]||Math.min(x1,x2)>a[6]||
     Math.max(y1,y2)<a[5]||Math.min(y1,y2)>a[7])return -1;
  const dx=x2-x1, dy=y2-y1, ex=a[2]-a[0], ey=a[3]-a[1];
  const den=dx*ey-dy*ex;
  if(Math.abs(den)<1e-12)return -1;
  const fx=a[0]-x1, fy=a[1]-y1;
  const t=(fx*ey-fy*ex)/den, u=(fx*dy-fy*dx)/den;
  if(t<-1e-9||t>1+1e-9||u<-1e-9||u>1+1e-9)return -1;
  return Math.max(0,Math.min(1,t));
}

/* ==========================================================================
   LES FENTES DU PLAN DE RÉFÉRENCE SOUS UN PARCOURS — un seul algorithme pour
   les deux pages. Ce qui diffère tient dans `SIM_ED.xt`, l'adaptateur de la
   page : `k` (millimètres par unité de la page — 1 dans l'éditeur, l'unité du
   fichier dans la visionneuse), `pret`, `troncon` (les sondes à pas d'un
   tronçon, dans le sens de marche), `aretes`, `nus`, `nom` et `image` (les
   plans d'une couche, lus sur le modèle de la page).

   Les abscisses `s`, les largeurs et les détours sont en MILLIMÈTRES ; les
   points `x`, `y` dans l'unité de la page, et rendus en millimètres.
   ========================================================================== */
const SIM_XT_PAS=0.5;           /* mm — le pas de sonde du plan de référence */
const SIM_XT_SONDES_MAX=2000;   /* au-delà, on grossit le pas plutôt que d'inonder */
const SIM_XT_EPS=0.002;         /* mm — la sonde posée de part et d'autre d'une arête */
const SIM_XT_FENTE_MIN=0.1;     /* mm — une fente mesurée sur ses bords vaut au moins ça */

/* LES DÉTOURS DU COURANT DE RETOUR AUTOUR D'UNE FENTE — ce que le serveur ne
   peut pas mesurer, et dont son terme d'impédance commune (Ott, `crosstalk`
   4.5.0) a besoin. Au milieu de la fente, on avance le long de la NORMALE à
   la piste, par pas de sonde, jusqu'à ce que le plan se referme sur la ligne
   de la piste — c'est-à-dire qu'aucun plan ne manque plus sur toute la
   largeur de la fente : c'est le chemin que le retour doit faire. Même
   mesure que celle du RF (`fentes.push({… d1, d2 …})`), au pas du crosstalk.

   d1 EST À GAUCHE DU SENS DE MARCHE, d2 à droite — le côté +1 de la couture,
   et c'est la convention que le serveur lit pour savoir de quel côté passe
   la victime. 30 mm au plus, et `borne` le dit : un plan coupé de bord à
   bord n'a pas de détour, le retour y passe par des condensateurs ou des
   coutures que ce calcul ne voit pas. `retour` nomme les plans qui FERMENT
   encore le retour sous la fente ; vide, tous sont coupés, et c'est la
   condition du modèle — un plan qui reste dessous (fente sur L2 seule, L3
   intact) n'a pas de terme, le serveur le dit. */
const SIM_XT_FENTE_MAX=30;      /* mm — plafond du détour, celui du RF (SIM_RF_FENTE_MAX) */
function simXtDetours(t,pas,refs){
  const P=SIM_ED.xt, k=P.k();
  /* LA SONDE LA PLUS PROCHE DU MILIEU DE LA FENTE — pas celle du milieu de la
     liste : les sondes d'arête s'y pressent à 2 µm des bords. */
  const mil=(t.debut+t.fin)/2;
  let m=t.ech[0];
  for(const q of t.ech)if(Math.abs(q.s-mil)<Math.abs(m.s-mil))m=q;
  /* La largeur est EXACTE quand les deux arêtes la bornent ; sinon, un pas
     de sonde en plus, comme la mesure du RF. */
  const largeur=(t.debutExact&&t.finExacte)?t.fin-t.debut:t.fin-t.debut+pas;   // mm
  const demi=(largeur/2+m.w*k/2)/k;                // unité de la page
  const nq=Math.max(2,Math.ceil(2*demi*k/SIM_XT_PAS));
  const ouvert=(cx,cy)=>{
    for(let q=0;q<=nq;q++){
      const d=-demi+2*demi*q/nq;
      if(P.nus(m.cotes,cx+d*m.tx,cy+d*m.ty,refs).length)return true;
    }
    return false;
  };
  const detour=sg=>{
    for(let d=SIM_XT_PAS;d<=SIM_XT_FENTE_MAX;d+=SIM_XT_PAS){
      const du=d/k;
      if(!ouvert(m.x-sg*du*m.ty,m.y+sg*du*m.tx))return {d:d,borne:false};
    }
    return {d:SIM_XT_FENTE_MAX,borne:true};
  };
  const a=detour(1), b=detour(-1);
  const retour=[];
  P.nus(m.cotes,m.x,m.y,refs,retour);
  const r3=x=>Math.round(x*1000)/1000;
  return {d1:r3(a.d), d2:r3(b.d), largeur:r3(largeur), borne:a.borne||b.borne,
          retour:retour.map(P.nom).filter(Boolean),
          x:r3(m.x*k), y:r3(m.y*k), maillage:P.image(m,a.d,b.d,refs)};
}

/* Les discontinuités du plan sous le parcours, en intervalles d'abscisse.

   REND `null` QUAND ON N'A PAS SU SONDER, et c'est la moitié de l'intérêt : un
   plan de référence qui ne porte aucun cuivre n'est pas un plan sans fente,
   c'est un plan qu'on ne voit pas. Rendre une liste vide ferait écrire
   « aucune zone de vigilance » sous un contrôle qui n'a jamais eu lieu.

   LES FENTES FINES SONT VUES PAR LEURS BORDS, et c'est le correctif de la
   carte d'essai du banc crosstalk. La sonde avançait par pas de 0,5 mm et
   jetait tout trou plus court que 1,5 pas, pris pour un dégagement d'antipad :
   une fente de 0,75 mm passait inaperçue, et celle du cas 4 a dû être portée à
   2 mm pour être vue. On garde les sondes à pas — elles disent où le plan
   MANQUE sur une longue découpe —, et l'on y ajoute, pour chaque corde du
   parcours, une sonde DE CHAQUE CÔTÉ de chaque arête de plan qu'elle coupe
   (SIM_XT_EPS). Une fente est alors bornée par ses deux arêtes, à sa largeur
   et à sa position exactes, quelle que soit sa finesse ; le filtre « deux
   pas » ne s'applique plus qu'aux trous qu'aucune arête ne borne. */
function simXtFentes(par,refs){
  const P=SIM_ED.xt;
  if(!par.total||!P.pret())return null;
  const pas=Math.max(SIM_XT_PAS,par.total/SIM_XT_SONDES_MAX);
  /* L'epsilon est en millimètres ; les cordes sont dans l'unité de la page. */
  const k=P.k();
  const epsU=SIM_XT_EPS/(k>0?k:1);
  let sondable=false;
  const trous=[];
  let courant=null;
  const aretesDe=new Map();
  const aretes=c=>{
    if(!aretesDe.has(c))aretesDe.set(c,P.aretes(c));
    return aretesDe.get(c);
  };
  /* TOUTES LES ABSCISSES D'ARÊTE COUPÉES (mm), pour recaler les bouts d'un
     trou qu'une sonde à pas aurait ouvert ou fermé PILE sur l'arête — le point
     sur le bord d'un polygone est « dedans » ou « dehors » au hasard du lancer
     de rayon, et c'est l'arête qui a raison. */
  const bords=[];
  for(const e of par.liste){
    /* TOUS LES PLANS DE RÉFÉRENCE, ET PLUS SEULEMENT CELUI DU DESSOUS — c'est
       `troncon` qui les lit. Une triplaque en a deux, et le courant de retour
       se partage entre eux : une fente dans l'un ouvre la boucle même si
       l'autre est intact.
       UNE COUCHE SANS PLAN N'A PAS DE FENTE À AVOIR (`troncon` rend null) :
       c'est un défaut d'un autre ordre, que l'onglet Impédance signale déjà.
       On passe, sans compter ce tronçon comme sondé. */
    const n=Math.max(1,Math.round(e.longueur/pas));
    const tr=P.troncon(e,n,refs);
    if(!tr)continue;
    sondable=true;
    const cotes=tr.cotes, w=tr.w, pts=tr.pts;
    /* CHAQUE SONDE GARDE SA TANGENTE DANS LE SENS DE MARCHE : c'est au milieu
       de la fente que les détours se mesurent (`simXtDetours`), le long de la
       normale. Une sonde à pas la lit sur la piste ; une sonde d'arête prend
       la direction de sa corde, déjà rangée dans le sens du parcours. */
    const sondes=pts.map(q=>({s:q.s, x:q.x, y:q.y, bord:null, tx:q.tx, ty:q.ty}));
    /* PUIS LES ARÊTES : sur chaque corde, chaque bord de plan coupé reçoit une
       sonde juste avant et une juste après. `bord` porte l'abscisse exacte de
       l'arête, c'est elle qui bornera la fente. Toutes les couches de plan des
       deux côtés sont lues : une fente sur le plan de repli compte aussi. */
    for(let j=0;j+1<pts.length;j++){
      const A=pts[j], B=pts[j+1], ds=B.s-A.s;
      if(!(ds>0))continue;
      const dx=B.x-A.x, dy=B.y-A.y, lc=Math.hypot(dx,dy)||1e-12;
      const ex=dx/lc*epsU, ey=dy/lc*epsU;
      const ts=[];
      for(const c of tr.couches)
        for(const ar of aretes(c)){
          const t=simXtCoupe(A.x,A.y,B.x,B.y,ar);
          if(t>=0)ts.push(t);
        }
      ts.sort((p,q)=>p-q);
      let prec=-1;
      for(const t of ts){
        if(prec>=0&&t-prec<1e-6)continue;
        prec=t;
        const s=A.s+t*ds, x=A.x+dx*t, y=A.y+dy*t;
        bords.push(s);
        sondes.push({s:s-SIM_XT_EPS, x:x-ex, y:y-ey, bord:s, tx:dx/lc, ty:dy/lc});
        sondes.push({s:s+SIM_XT_EPS, x:x+ex, y:y+ey, bord:s, tx:dx/lc, ty:dy/lc});
      }
    }
    sondes.sort((p,q)=>p.s-q.s);
    for(const q of sondes){
      /* UN SEUL PLAN PERCÉ SUFFIT À OUVRIR LA BOUCLE. On note lequel : « le
         plan du dessus » et « le plan du dessous » ne demandent pas le même
         geste, et sur une triplaque la fiche doit pouvoir le dire. */
      const nus=P.nus(cotes,q.x,q.y,refs);
      const s=q.s;
      /* La sonde d'APRÈS une arête ouvre une fente exactement sur l'arête ;
         celle d'AVANT la referme exactement dessus. */
      const apres=q.bord!=null&&q.s>q.bord, avant=q.bord!=null&&q.s<q.bord;
      /* LA SONDE GARDE SON POINT ET SA TANGENTE : c'est au milieu de la
         fente que les détours se mesurent (`simXtDetours`). */
      const ech={s:s, x:q.x, y:q.y, tx:q.tx, ty:q.ty, w:w, cotes:cotes};
      if(!nus.length){
        if(courant){trous.push(courant);courant=null;}
      }else if(courant&&s-courant.fin<=pas*1.5){
        courant.fin=avant?q.bord:s;
        courant.finExacte=avant;
        courant.ech.push(ech);
        for(const c of nus)if(courant.plans.indexOf(c)<0)courant.plans.push(c);
      }else{
        if(courant)trous.push(courant);
        courant={debut:apres?q.bord:s, fin:avant?q.bord:s, plans:nus.slice(),
                 debutExact:apres, finExacte:avant, ech:[ech]};
      }
    }
  }
  if(courant)trous.push(courant);
  if(!sondable)return null;
  /* UN BOUT DE TROU À MOINS DE DEUX EPSILON D'UNE ARÊTE EST SUR L'ARÊTE. */
  const recaler=v=>{
    for(const b of bords)if(Math.abs(b-v)<=2*SIM_XT_EPS+1e-9)return b;
    return null;
  };
  for(const t of trous){
    let b;
    if(!t.debutExact&&(b=recaler(t.debut))!=null){t.debut=b;t.debutExact=true;}
    if(!t.finExacte&&(b=recaler(t.fin))!=null){t.fin=b;t.finExacte=true;}
  }
  /* UN SEUL POINT SANS CUIVRE N'EST PAS UNE FENTE quand rien ne le borne :
     c'est le pas de sonde qui tombe dans un dégagement. On garde ce qui dure
     au moins un pas et demi (`pas*1.5`) — en deçà, on inonderait la carte de
     marques que rien ne justifie. UNE FENTE BORNÉE PAR SES DEUX ARÊTES, elle, est gardée dès
     SIM_XT_FENTE_MIN : sa largeur est mesurée, pas devinée. */
  const r3=x=>Math.round(x*1000)/1000;
  /* `plans` PART À CÔTÉ DE `quoi`, et ce n'est pas un doublon : `quoi` est une
     phrase, faite pour être lue, et le serveur ne doit pas avoir à l'analyser
     pour savoir DE QUEL PLAN on parle. Il en a besoin — c'est le nom de couche
     qu'il retire de l'empilage sur les blocs concernés, pour que la section y
     soit résolue sans une référence qui n'y est pas. `nom` rend celui que
     l'empilage envoie, donc celui que `section_de_couche` compare. */
  /* ET LES DÉTOURS d1 / d2, la largeur, les plans qui ferment encore le
     retour : ce que le terme d'impédance commune du serveur demande. */
  return trous.filter(t=>(t.debutExact&&t.finExacte)
                         ? t.fin-t.debut>=SIM_XT_FENTE_MIN
                         : t.fin-t.debut>=pas*1.5)
    .map(t=>Object.assign({s:r3(t.debut), longueur:r3(t.fin-t.debut),
              plans:t.plans.map(P.nom).filter(Boolean),
              quoi:(t.plans.length>1
                      ? "les plans de référence "+t.plans.map(P.nom).join(" / ")+
                        " n'ont pas de cuivre de retour"
                      : "le plan de référence "+P.nom(t.plans[0])+
                        " n'a pas de cuivre de retour")+
                   " sous le parcours sur "+r3(t.fin-t.debut)+" mm"},
              simXtDetours(t,pas,refs)));
}
/* Un cercle en polygone. Vingt-quatre côtés : à 0,4 mm de diamètre, l'écart au
   cercle vrai est de trois micromètres — très en dessous de la trame la plus
   fine que le solveur accepte. */
function simDCCercle(x,y,r,n){
  const pts=[]; n=n||24;
  for(let i=0;i<n;i++){
    const a=2*Math.PI*i/n;
    pts.push([x+r*Math.cos(a), y+r*Math.sin(a)]);
  }
  return pts;
}
/* Vérifie si l'empreinte PCB correspond à une résistance */
function simEstResistance(ref, val, type){
  if(type && /resistor/i.test(String(type))) return true;
  const r = String(ref || "").trim();
  if(/^(R|RN|RP|RA|RES|RS)[0-9_]/i.test(r)) return true;
  if(/^(R|RN|RP|RA|RES|RS)$/i.test(r)) return true;
  if(/^R[A-Z0-9_-]*$/i.test(r)) return true;
  const v = String(val || "").trim();
  if(/(?:ohm|Ω|\b\d+[rR]\d*\b|\b\d+[kK]\d*\b)/i.test(v)) return true;
  return false;
}
/* ==========================================================================
   La carte de chaleur : trois couleurs, et ce qu'elles veulent dire
   --------------------------------------------------------------------------
     · BLEU   — dans la tolérance. C'est la cible, et la seule couleur qui ne
                dit rien à corriger ;
     · ROUGE  — au-dessus. La piste est trop étroite, ou trop loin de son plan ;
     · VERT   — en dessous. La piste est trop large, ou trop près de son plan.

   Le vert ne veut donc PAS dire « bon » ici : il veut dire « trop bas ». C'est
   contraire à l'habitude, et c'est assumé — sur une carte de chaleur ce sont
   les deux sens de l'écart qu'il faut distinguer d'un coup d'œil, pas le bien
   du mal. La légende du panneau le redit en toutes lettres, parce qu'un
   lecteur qui n'a pas lu ce commentaire lira « vert = correct ».

   La CLARTÉ porte l'écart : pâle en bord de bande, pleine une tolérance plus
   loin. La TEINTE, elle, ne bouge pas — une piste hors bande est rouge, plus
   ou moins soutenu, jamais autre chose. Interpoler depuis le bleu, comme on
   l'a d'abord fait, donnait du mauve d'un côté et du turquoise de l'autre :
   deux teintes qui ne se lisent ni comme du rouge, ni comme du vert.
   ========================================================================== */
const SIM_Z_BLEU =[ 63,160,234];
const SIM_Z_ROUGE=[232, 68, 58];
const SIM_Z_VERT =[ 76,195,138];
const SIM_Z_ROUGE_PALE=[244,166,161];
const SIM_Z_VERT_PALE =[168,225,199];

/* La tolérance en ohms. Un plancher d'un dixième d'ohm : une tolérance nulle
   peindrait toute la carte, y compris le tronçon qui tombe pile. */
function simZTolAbs(){
  return Math.max(0.1, SIM.saisie.cible*SIM.saisie.tolPct/100);
}
/* -1 trop bas, 0 dans la bande, +1 trop haut. */
function simZVerdict(z0){
  const t=simZTolAbs(), d=z0-SIM.saisie.cible;
  return d>t?1:(d<-t?-1:0);
}
/* LA RAMPE, POUR UNE CIBLE ET UNE TOLERANCE QUELCONQUES. Elle etait ecrite
   dans `simZCouleur` et ne savait donc lire que la cible d'impedance simple ;
   la carte de Z DIFFERENTIELLE a la meme question et une autre cible, et deux
   rampes ecrites separement auraient fini par ne plus se ressembler. */
function simCouleurBande(v,cible,tol,alpha){
  const a=(alpha==null)?1:alpha;
  if(!(v>0))return "rgba(139,145,156,"+a+")";       // pas de valeur : gris
  const t=Math.max(0.1,tol), d=v-cible;
  if(Math.abs(d)<=t)return "rgba("+SIM_Z_BLEU.join(",")+","+a+")";
  const pale=d>0?SIM_Z_ROUGE_PALE:SIM_Z_VERT_PALE;
  const plein=d>0?SIM_Z_ROUGE:SIM_Z_VERT;
  const k=Math.min(1,(Math.abs(d)-t)/t);
  const c=pale.map((p,i)=>Math.round(p+(plein[i]-p)*k));
  return "rgba("+c.join(",")+","+a+")";
}
function simZCouleur(z0,alpha){
  return simCouleurBande(z0,SIM.saisie.cible,simZTolAbs(),alpha);
}

/* LA CIBLE DIFFERENTIELLE A SA PROPRE TOLERANCE, et le meme plancher d'un
   dixieme d'ohm : une tolerance nulle peindrait toute la paire. */
function simZDiffTolAbs(){
  return Math.max(0.1,SIM.saisie.cibleDiff*SIM.saisie.tolDiffPct/100);
}
function simZDiffVerdict(z){
  const t=simZDiffTolAbs(), d=z-SIM.saisie.cibleDiff;
  return d>t?1:(d<-t?-1:0);
}
function simZDiffCouleur(z,alpha){
  return simCouleurBande(z,SIM.saisie.cibleDiff,simZDiffTolAbs(),alpha);
}

/* Le canevas des deux outils demande d'abord s'il y a quelque chose à peindre.
   Il faut un résultat ET les objets qui vont avec : peindre un résultat sur
   une sélection qui a changé montrerait la couleur d'une piste sur une autre.

   Il faut aussi que l'ANALYSE AFFICHÉE soit celle qui peint. La carte de
   chaleur d'impédance n'a rien à faire sur la carte pendant qu'on regarde
   l'onglet PI : elle répondrait à une question qui n'est plus posée. Le
   résultat n'est pas effacé pour autant — revenir sur l'onglet le retrouve. */
function simZActif(){
  const a=simAnalyse();
  if(!SIM.ouvert||!(a&&a.peint))return false;
  /* AVEC DES LOTS, IL SUFFIT QU'UN SEUL SOIT PEIGNABLE. Déplier la fiche d'un
     lot que le solveur a refusé ne doit pas éteindre les couleurs des trois
     autres : le reflet est nul, la carte ne l'est pas. */
  if(SIM.lots.length)return simLotsPeints().length>0;
  return !!SIM.res&&SIM.objets.length>0
         &&SIM.res.segments.length===SIM.objets.length;
}
/* Le tronçon i : son objet, son impédance, sa couleur. Un seul endroit fait
   l'appariement — le canevas et le tableau ne peuvent pas diverger. */
function simZSegment(i){
  if(!simZActif())return null;
  const s=SIM.res.segments[i];
  return s?{obj:SIM.objets[i], z0:s.z0, seg:s}:null;
}

/* ==========================================================================
   TROIS CARTES DE CHALEUR, UN SEUL CANEVAS
   --------------------------------------------------------------------------
   Les deux outils peignent le cuivre sélectionné en lisant `simZSegment` : un
   objet, une impédance, une couleur. Deux analyses de plus veulent peindre le
   MÊME cuivre avec une AUTRE grandeur — la Z différentielle par tronçon, et le
   bruit attribué à chaque tronçon —, et l'on ne va pas écrire trois fois le
   même parcours de canevas dans chacun des deux outils.

   `simCarteSegment(i)` rend donc, pour l'analyse affichée, ce qu'il faut pour
   peindre : l'objet, la valeur, une fonction de couleur et le texte de
   l'étiquette. Les outils ne savent plus ce qu'ils peignent, et c'est très
   bien : c'est ici que ça se décide, en un seul endroit.

   `simZSegment` reste, inchangé — le tableau des tronçons et les bancs
   d'essai lisent des impédances, pas des couleurs.
   ========================================================================== */
function simCarteQuoi(){
  const a=simAnalyse();
  return (a&&a.carte)||"";
}
/* La carte de chaleur du couplage, telle que le serveur la rend : un
   enregistrement par tronçon envoyé, `null` quand ce tronçon ne longe rien. */
function simChaleurRes(res){
  const c=res&&res.couplage&&res.couplage.chaleur;
  return Array.isArray(c)?c:null;
}
/* Y a-t-il une carte de chaleur à peindre, et de quoi la peindre ? */
function simCarteActive(){
  const quoi=simCarteQuoi();
  if(!SIM.ouvert||!quoi)return false;
  /* MÊME EXIGENCE D'APPARIEMENT QUE LES Z₀, et elle est déjà écrite : un lot
     dont le serveur n'a pas rendu autant de tronçons qu'on lui en a envoyé
     appareillerait des couleurs avec le cuivre du voisin. */
  const lots=simLotsPeints();
  if(!lots.length)return false;
  if(quoi==="z")return true;
  /* LA CARTE DE Z DIFFÉRENTIELLE EXIGE LA CHALEUR. Un serveur plus ancien
     rend un résultat complet SANS elle, et peindre du gris partout se lirait
     comme « rien ne couple » là où il faut lire « je n'en sais rien ». */
  return lots.some(l=>(simChaleurRes(l.res)||[]).length>0);
}

/* ==========================================================================
   LE VOILE : CE QUI N'EST PAS DANS LA SIMULATION S'EFFACE
   --------------------------------------------------------------------------
   CE QU'IL CORRIGE. Une carte de chaleur est posee sur le dessin ORDINAIRE de
   la carte, ou tout le cuivre est peint de la couleur de sa couche. Sur une
   carte dense, la couleur d'une couche ressemble a une couleur de chaleur :
   du rouge de couche a cote d'un troncon rouge de bruit, et l'oeil ne sait
   plus lequel des deux repond a la question posee. Pire : une piste QUI N'EST
   PAS DANS LA SIMULATION reste aussi vive que celles qui le sont, et rien ne
   dit qu'elle n'a pas ete regardee.

   ON POSE DONC UN VOILE DE LA COULEUR DU FOND, juste avant les cartes de
   chaleur : tout ce qui a ete dessine avant s'estompe, tout ce qui se peint
   apres — le cuivre simule, ses etiquettes, les chevelus — reste plein. La
   carte garde son contexte, lisible mais en retrait, et ce qui est chiffre se
   detache seul.

   IL NE VAUT QUE POUR LES CARTES DE CHALEUR, et il disparait avec elles : hors
   simulation la carte se lit comme avant, et rien n'est cache.
   ========================================================================== */
const SIM_VOILE_ALPHA=0.62;
/* ==========================================================================
   LE VOILE SE COUPE, ET IL NE VAUT PAS LA MÊME CHOSE DES DEUX CÔTÉS
   --------------------------------------------------------------------------
   CE QUI N'ALLAIT PAS, ET C'ÉTAIT UNE IMPASSE. Le voile s'allumait dès qu'une
   carte de chaleur existait, sans interrupteur : sur l'onglet Chute DC, toute
   la carte passait au sombre et le seul moyen de retrouver des couleurs
   normales était de CHANGER D'ONGLET. Un affichage dont on ne peut pas sortir
   n'est pas un affichage, c'est un piège.

   ET LES DEUX CARTES NE COUVRENT PAS LA MÊME SURFACE. La carte des impédances
   peint TOUT le cuivre sélectionné, tronçon par tronçon : ce qui reste sous le
   voile est du cuivre étranger, et l'estomper est exactement ce qu'on veut.
   La carte de chute DC, elle, ne peint qu'UN net, sur UNE couche — un fil dans
   une carte entière. Le voile y estompe donc tout le contexte qui sert à LIRE
   le résultat : les autres couches du même net, le connecteur d'arrivée, le
   composant alimenté. D'où deux valeurs d'usine différentes, et pas deux
   comportements différents : la case existe des deux côtés.
   ========================================================================== */
/* La case du voile, branchee de la meme facon des deux cotes. Rien a
   recalculer : seulement a redessiner. */
function simBrancherVoile(id,cle){
  const e=simEl(id);
  if(!e)return;
  e.checked=!!SIM.voile[cle];
  e.onchange=()=>{
    SIM.voile[cle]=!!e.checked;
    if(SIM_ED&&SIM_ED.redessiner)SIM_ED.redessiner();
  };
}
function simVoileActif(){
  if(typeof simCarteActive==="function"&&simCarteActive())
    return SIM.voile.z;
  if(typeof simDCActif==="function"&&simDCActif())
    return SIM.voile.dc;
  return false;
}

/* ==========================================================================
   LE CUIVRE VOISIN, ET CE QU'IL SUBIT
   --------------------------------------------------------------------------
   UNE RÈGLE, DEUX CUIVRES : toute piste peinte montre CE QU'ELLE SUBIT. La
   sélection porte ce qu'elle prend à ses voisines — c'est ce que le verdict
   juge — et chaque voisine porte ce que la sélection lui inflige.

   C'EST CETTE SECONDE CARTE QU'ON REGARDE EN ROUTANT. La question qu'on se
   pose en tirant une piste rapide n'est pas « que va-t-elle prendre » mais
   « QUI est-ce que je dérange, et OÙ sur sa piste ». La fiche répondait déjà
   « combien » — la colonne « émis » —, mais sur quelle piste et à quel endroit
   restait à deviner en regardant le routage.

   LA GÉOMÉTRIE VIENT DU DOCUMENT, PAS DE L'OUTIL. `voisinage` est une liste de
   tronçons en MILLIMÈTRES — deux points et une largeur —, la même que celle
   qui est partie au serveur ; les arcs y sont déjà en cordes. Les deux outils
   n'ont donc qu'à tracer des segments, chacun dans son monde à lui : c'est le
   seul dessin du panneau qui ne passe par aucun objet de l'outil.
   ========================================================================== */


/* Ce qu'il faut pour peindre le tronçon i : l'objet de l'outil, la valeur, sa
   couleur à l'opacité demandée, et le texte de l'étiquette. `null` quand il n'y
   a rien à peindre là. */
function simCarteSegment(i){
  if(!simCarteActive())return null;
  const quoi=simCarteQuoi();
  if(quoi==="z"){
    const s=simZSegment(i);
    return s?{obj:s.obj, seg:s.seg, valeur:s.z0, chaleur:null,
              couleur:a=>simZCouleur(s.z0,a),
              texte:s.z0>0?simNb(s.z0,1)+" Ω":""}:null;
  }
  const obj=SIM.objets[i];
  if(!obj)return null;
  const seg=(SIM.res.segments||[])[i]||null;
  const ch=(simChaleurRes(SIM.res)||[])[i]||null;
  if(quoi==="zdiff"){
    const z=ch&&ch.z_diff;
    return {obj:obj, seg:seg, valeur:z, chaleur:ch,
            couleur:a=>simZDiffCouleur(z,a),
            texte:(z>0)?simNb(z,1)+" Ω":""};
  }
  /* UNE CARTE QU'ON NE SAIT PAS PEINDRE NE SE PEINT PAS. Le registre est la
     seule source de `carte`, et une valeur qu'on n'aurait pas traitée ici
     donnerait du cuivre colorié au hasard plutôt qu'une absence visible. */
  return null;
}
/* CE QUI VAUT UNE ÉTIQUETTE, ET COMBIEN AU PLUS. Les impédances se répètent —
   une piste de cinquante tronçons de même largeur n'a qu'une valeur —, mais la
   Z différentielle change à chaque tronçon : cinquante cartouches posés sur
   cinquante millimètres de cuivre ne se lisent pas. On garde donc les plus
   PARLANTS, c'est-à-dire les plus éloignés de ce qu'on visait. */
const SIM_CARTE_MAX_ETIQ=8;
function simCarteRetenir(parValeur){
  const v=[...parValeur.values()];
  if(v.length<=SIM_CARTE_MAX_ETIQ)return v;
  const quoi=simCarteQuoi();
  const fort=quoi==="z" ? x=>Math.abs((x.valeur||0)-SIM.saisie.cible)
                        : x=>Math.abs((x.valeur||0)-SIM.saisie.cibleDiff);
  return v.sort((a,b)=>fort(b)-fort(a)).slice(0,SIM_CARTE_MAX_ETIQ);
}

/* ==========================================================================
   Trouver le serveur
   L'origine qui sert la page, et elle seule : web_cao refuse toute autre
   origine (une page en file:// ne peut pas l'appeler). La sonde ne se fait
   qu'une fois par session.
   ========================================================================== */
function simCandidats(){return [""];}
/* Le serveur répond {"detail": "…"}, et le détail porte parfois deux lignes —
   le refus, puis ce qu'il faut changer. */
async function simErreur(rep){
  let detail="";
  try{
    const j=await rep.json();
    detail=(j&&(j.detail||j.message))||"";
    if(typeof detail!=="string")detail=JSON.stringify(detail);
  }catch(e){}
  return detail||("HTTP "+rep.status);
}

async function simConnecter(){
  if(SIM_ETAT)return SIM_ETAT;
  const essais=[];
  for(const base of simCandidats()){
    try{
      const rep=await fetch(base+SIM_ROUTE,{headers:{Accept:"application/json"}});
      if(!rep.ok){essais.push((base||"cette page")+" : "+await simErreur(rep));continue;}
      const j=await rep.json();
      if(!j||!j.dispo){
        essais.push((base||"cette page")+" : "+
          ((j&&j.detail)||"solveur absent")+((j&&j.conseil)?"\n  "+j.conseil:""));
        continue;
      }
      SIM_BASE=base; SIM_ETAT=j;
      return SIM_ETAT;
    }catch(e){
      essais.push((base||"cette page")+" : "+(e.message||"injoignable"));
    }
  }
  throw new Error("Aucun serveur pour calculer.\n\n"+
    "Les solveurs tournent sur le serveur : lancez « demarrer_WEB_CAO » depuis le dossier "+
    "du dépôt, puis ouvrez cette page par l'adresse qu'il affiche.\n\n"+
    "Tentatives :\n  "+essais.join("\n  "));
}
/* LE CORPS D'UN ENVOI : le document en JSON, la grille de chaque cavité une
   seule fois, et compressé en gzip au-delà de 256 Ko.

   · LA GRILLE DU RECOUVREMENT est la même pour tous les vias d'une cavité
     (P01x291 : 81 vias, 0,49 Mo de grilles pour 10 Ko utiles). Elle part dans
     une table `cavites_grilles` au niveau du document, chaque via n'en garde
     que la clé ; le serveur la déplie à la lecture (`_deplier_grilles`).
   · GZIP : 5,5 → 1,5 Mo en 215 ms sur la même carte, par le
     `CompressionStream` du navigateur ; le serveur décompresse quand
     `Content-Encoding: gzip` est annoncé. Sans `CompressionStream` (vieux
     navigateur), le corps part tel quel — rien ne casse.
   Rend {body, headers}. */
async function simCorpsJson(doc){
  const table = {}, ids = new Map();
  const texte = JSON.stringify(doc, (k, v) => {
    if(k !== "cavite_grille" || !v || typeof v !== "object") return v;
    if(!ids.has(v)){ ids.set(v, "g" + ids.size); table["g" + (ids.size - 1)] = v; }
    return ids.get(v);
  });
  const corps = ids.size && texte[0] === "{"
    ? '{"cavites_grilles":' + JSON.stringify(table) + (texte.length > 2 ? "," : "") + texte.slice(1)
    : texte;
  const headers = Object.assign({"Content-Type": "application/json"}, ENTETE_WEB);
  if(corps.length < 262144 || typeof CompressionStream !== "function")
    return {body: corps, headers: headers};
  try{
    const flux = new Blob([corps]).stream().pipeThrough(new CompressionStream("gzip"));
    const gz = await new Response(flux).arrayBuffer();
    headers["Content-Encoding"] = "gzip";
    return {body: gz, headers: headers};
  }catch(e){
    return {body: corps, headers: Object.assign({"Content-Type": "application/json"}, ENTETE_WEB)};
  }
}

/* Envoie le document et rend le résultat. Le corps est le JSON (compressé
   s'il est gros, `simCorpsJson`) : la route ne lit pas de fichier et n'écrit
   rien sur le disque. */
async function simLancer(doc){
  await simConnecter();
  const envoi=await simCorpsJson(doc);
  const rep=await fetch(SIM_BASE+SIM_ROUTE,{
    method:"POST", headers:envoi.headers, body:envoi.body
  });
  if(!rep.ok)throw new Error(await simErreur(rep));
  const res=await rep.json();
  if(!res||!Array.isArray(res.segments))
    throw new Error("Réponse inattendue du serveur.");
  return res;
}

/* ==========================================================================
   Enregistrer
   ========================================================================== */
function simTelecharger(texte,nom,type){
  const b=new Blob([texte],{type:type||"application/json"});
  const u=URL.createObjectURL(b), a=document.createElement("a");
  a.href=u; a.download=nom; document.body.appendChild(a); a.click();
  document.body.removeChild(a);
  setTimeout(()=>URL.revokeObjectURL(u),1000);
}
/* Un nom de fichier qui tient sur tous les systèmes : le net s'y retrouve, mais
   « D+ » et « VCC/3V3 » n'ont rien à faire dans un nom de fichier. */
function simNomFichier(ext){
  const net=(SIM.res&&SIM.res.net)||(SIM.doc&&SIM.doc.net)||"";
  /* LE LOT ENTRE DANS LE NOM quand il y en a plusieurs : deux morceaux d'une
     même ligne portent souvent le même net dans le fichier, et deux
     enregistrements se seraient écrasés l'un l'autre sans qu'on le voie. */
  const lot=(SIM.lots.length>1)?"-lot"+(SIM.lotActif+1):"";
  const carte=(SIM.res&&SIM.res.carte)||
              (SIM_ED&&SIM_ED.carte?SIM_ED.carte():"")||"carte";
  const propre=s=>String(s).replace(/[^\w.-]+/g,"_").replace(/^_+|_+$/g,"");
  return (propre(carte)||"carte")+(net?"-"+propre(net):"")+lot+ext;
}

/* ==========================================================================
   La courbe des paramètres S
   Un SVG écrit à la main plutôt qu'un canevas : il se redimensionne avec le
   panneau sans qu'on ait à écouter quoi que ce soit. Trois traces, et le
   repère de la fréquence centrale, qui est l'endroit où l'impédance a été lue.

   DEUX TRACES, ET DEUX SEULEMENT. S₁₂ n'est pas tracé parce que le modèle est
   réciproque : S₁₂ vaut S₂₁ exactement, et une courbe qui en recouvre une
   autre n'apprend rien. S₂₂ l'a été un temps, au motif qu'une cascade de
   sections différentes ne se voit pas pareil des deux bouts — c'était vrai en
   théorie et nuisible en pratique : sur une piste de largeur constante, le cas
   ordinaire, S₂₂ égale S₁₁ au bit près et vient donc se peindre PAR-DESSUS,
   masquant la trace qu'on était venu lire. Une courbe qui cache l'information
   dans le cas courant pour la donner dans le cas rare est un mauvais échange.

   Quand la liaison est dissymétrique, l'écart S₂₂ − S₁₁ est signalé sous la
   courbe (`simDissymetrie`) : le fait est dit, sans coûter une trace. */
const SIM_TRACES=[
  {i:0, j:0, nom:"S11", couleur:"var(--yellow)"},
  {i:1, j:0, nom:"S21", couleur:"var(--blue)"}
];
function simTerme(res,k,i,j){
  const m=res.s[k], p=i*2+j;
  return (m&&m[p])?m[p]:[0,0];
}
/* Le repère du dernier tracé, gardé pour la lecture au survol : sans lui il
   faudrait redériver l'échelle à chaque mouvement de souris. */
let SIM_REPERE=null;

/* LA LARGEUR DU TRACÉ SUIT CELLE DU PANNEAU, et c'est un vrai défaut corrigé,
   pas un raffinement. Le SVG avait un viewBox fixe de 520 unités et un
   `preserveAspectRatio` : dans un panneau étroit il tenait bien, mais agrandi
   en plein écran il s'étirait tout entier — texte compris. Les cotes de 10 px
   devenaient des 30 px, « 100,0 MHz » barrait le bas de la fenêtre, et plus le
   panneau était grand moins la courbe était lisible. On dessine donc à la
   largeur réelle : les cotes gardent leur taille, la courbe gagne en détail.
   La hauteur, elle, ne bouge pas — une courbe de paramètres S n'a rien à
   gagner à être haute, et la fiche au-dessus a besoin de la place. */
function simLargeurTrace(){
  const box=simEl("simSortie");
  const w=box?box.clientWidth:0;
  return Math.round(Math.max(420,Math.min(1400,(w||540)-22)));
}

/* LE REFUS DE CASCADER, ÉCRIT À LA PLACE DE LA COURBE.

   POURQUOI IL PREND LA PLACE ET NE S'AJOUTE PAS À CÔTÉ. La version précédente
   rendait les paramètres S dans TOUS les cas, assortis d'une note disant
   qu'ils ne voulaient rien dire sur un net ramifié. C'est le pire des deux :
   la courbe s'affiche, elle a l'air d'un résultat, on l'exporte en .s2p — et
   le .s2p, lui, ne porte aucune note. Un chiffre faux qui voyage est pire
   qu'un chiffre absent.

   ON DIT AUSSI OÙ, quand le serveur le sait. « La liaison se ramifie » est un
   verdict ; « elle se ramifie en trois points, dont un en 12,40 ; 8,15 » est
   quelque chose qu'on peut aller regarder. */
function simCascadeRefusee(res){
  const d=(res.topologie&&res.topologie.derivations)||[];
  let h='<div class="simRefus"><p class="simRefusTitre">'+
        "Paramètres S non calculés</p>"+
        '<p class="simRefusQuoi">'+esc(res.cascade_refusee)+"</p>";
  if(d.length){
    const n=Math.min(d.length,4);
    h+='<p class="simRefusOu">'+(d.length>1?"Points de dérivation":
       "Point de dérivation")+" : ";
    const l=[];
    for(let i=0;i<n;i++)
      l.push(simNb(d[i].x,3)+" ; "+simNb(d[i].y,3)+
             " ("+d[i].branches+" branches)");
    h+=esc(l.join(" · "))+(d.length>n?" … et "+(d.length-n)+" autre"+
       (d.length-n>1?"s":""):"")+"</p>";
  }
  /* CE QUI RESTE VALABLE, dit tout de suite. Sans cette phrase le refus se
     lit comme « le calcul a échoué », alors que l'essentiel de la fiche —
     l'impédance de chaque tronçon, la carte de chaleur, les sections — est
     intact et ne dépend d'aucun ordre. */
  h+='<p class="simRefusReste">Les impédances par tronçon, la carte de '+
     "chaleur et les sections résolues ci-dessus ne dépendent pas de l'ordre "+
     "des tronçons : elles restent valables.</p></div>";
  return h;
}

function simCourbe(res){
  /* LE REFUS PASSE AVANT TOUT, y compris avant le test sur `freqs` : le
     serveur rend l'axe qu'il aurait balayé même quand il ne cascade pas, et
     sans ce garde-fou la fiche tracerait une courbe plate à 0 dB — la valeur
     que `simTerme` rend faute de matrice. Une courbe plate à 0 dB se lit
     comme « aucune perte, aucune réflexion » : exactement le contraire de
     « je n'ai pas calculé ». */
  if(res&&res.cascade_refusee)return simCascadeRefusee(res);
  if(!res||!res.freqs||res.freqs.length<2){SIM_REPERE=null;return "";}
  const W=simLargeurTrace(), H=170, mg={g:44,d:10,h:12,b:26};
  let hi=-1e9, lo=1e9;
  for(const t of SIM_TRACES)for(let k=0;k<res.freqs.length;k++){
    const v=simDb(simTerme(res,k,t.i,t.j));
    if(v>hi)hi=v; if(v<lo)lo=v;
  }
  if(!isFinite(hi)||!isFinite(lo)){hi=0;lo=-60;}
  if(hi-lo<6){hi+=3;lo-=3;}
  if(hi-lo>120)lo=hi-120;
  const f0=res.freqs[0], f1=res.freqs[res.freqs.length-1];
  const X=f=>mg.g+(W-mg.g-mg.d)*((f1>f0)?(f-f0)/(f1-f0):0.5);
  const Y=v=>mg.h+(H-mg.h-mg.b)*(1-(Math.max(lo,Math.min(hi,v))-lo)/(hi-lo));

  /* La quadrature de la bande est-elle assez fine pour la ligne qu'on regarde ?
     Une liaison résonne tous les 1/(2·retard) : sous une dizaine de points par
     période, la courbe rate ses creux et les relie à la règle — c'est
     exactement ce qui donne l'aspect anguleux, et le creux affiché est alors
     plus haut que le vrai. On le dit sous la courbe, avec le nombre à saisir. */
  SIM_REPERE={res:res, W:W, H:H, mg:mg, f0:f0, f1:f1, lo:lo, hi:hi};

  let svg='<svg class="simCourbe" viewBox="0 0 '+W+' '+H+'" '+
          'preserveAspectRatio="xMidYMid meet" role="img" '+
          'aria-label="Paramètres S en fonction de la fréquence">';
  for(let i=0;i<=3;i++){
    const v=lo+(hi-lo)*i/3, y=Y(v);
    svg+='<line class="simGrille" x1="'+mg.g+'" y1="'+y.toFixed(1)+
         '" x2="'+(W-mg.d)+'" y2="'+y.toFixed(1)+'"/>'+
         '<text class="simCote" x="'+(mg.g-6)+'" y="'+(y+3.5).toFixed(1)+
         '" text-anchor="end">'+simNb(v,0)+"</text>";
  }
  /* Le repère de la fréquence centrale : c'est là qu'a été lue l'impédance
     peinte sur la carte, et sans ce trait la courbe et la carte auraient l'air
     de parler de deux choses. */
  if(res.f_centre>=f0&&res.f_centre<=f1){
    const x=X(res.f_centre);
    svg+='<line class="simFc" x1="'+x.toFixed(1)+'" y1="'+mg.h+
         '" x2="'+x.toFixed(1)+'" y2="'+(H-mg.b)+'"/>'+
         '<text class="simCote simFcTxt" x="'+(x+4).toFixed(1)+'" y="'+
         (mg.h+9)+'">f₀</text>';
  }
  svg+='<text class="simCote" x="'+mg.g+'" y="'+(H-8)+'">'+simFreq(f0)+"</text>"+
       '<text class="simCote" x="'+(W-mg.d)+'" y="'+(H-8)+
       '" text-anchor="end">'+simFreq(f1)+"</text>"+
       '<text class="simCote simUnite" x="4" y="'+(mg.h+4)+'">dB</text>';
  for(const t of SIM_TRACES){
    let d="";
    for(let k=0;k<res.freqs.length;k++)
      d+=(k?"L":"M")+X(res.freqs[k]).toFixed(1)+" "+
         Y(simDb(simTerme(res,k,t.i,t.j))).toFixed(1);
    svg+='<path class="simTrace" d="'+d+'" stroke="'+t.couleur+'"/>';
  }
  /* Le curseur de lecture : un trait, un point par trace. Il est posé caché et
     ne bouge qu'au survol — le construire à la volée coûterait une
     manipulation du DOM par pixel parcouru. */
  svg+='<g id="simCurseur" style="display:none">'+
       '<line class="simCurTrait" y1="'+mg.h+'" y2="'+(H-mg.b)+'"/>';
  for(const t of SIM_TRACES)
    svg+='<circle class="simCurPt" r="3.2" fill="'+t.couleur+'"/>';
  svg+="</g>"+
       '<rect id="simCurZone" x="'+mg.g+'" y="'+mg.h+'" width="'+
       (W-mg.g-mg.d)+'" height="'+(H-mg.h-mg.b)+'" fill="transparent"/>';
  svg+="</svg>";

  let leg='<div class="simLeg">';
  for(const t of SIM_TRACES)
    leg+='<span><i style="background:'+t.couleur+'"></i>'+t.nom+"</span>";
  leg+='<span class="simLecture" id="simLecture">'+
       "survolez la courbe pour lire une fréquence</span>";
  leg+="</div>";
  return svg+leg+simEchantillonnage(res);
}

/* Ce que la bande vaut comme échantillonnage.

   UNE LIAISON RÉSONNE TOUS LES 1/(2τ), τ étant son retard : c'est là que S₁₁
   plonge, la ligne devenant transparente à la demi-onde. Ce creux est ÉTROIT.
   Si le pas de la bande ne le vise pas, aucun point calculé ne tombe dedans,
   la courbe passe à côté sans rien signaler, et l'on repart avec une
   adaptation qu'on croit meilleure qu'elle n'est.

   LE SEUIL EST À VINGT POINTS PAR PÉRIODE, et il est mesuré, pas choisi. Sur
   une piste de 28,7 mm à 61 Ω, dont le creux vrai est à −39,5 dB :
       21 points -> 12,0 par période -> creux RATÉ, minimum affiché −33,3 dB
                                        et trouvé au bord de bande ;
       51 points -> 29,9 par période -> −39,5 dB à 2,942 GHz, juste.
   Douze points par période paraissent confortables et ne le sont pas : c'est
   pourquoi ce test existe plutôt qu'une confiance dans le nombre par défaut.

   On vise trente, et non vingt tout juste : le nombre proposé doit tenir même
   si l'utilisateur élargit un peu sa bande ensuite. */
function simEchantillonnage(res){
  const L=res.ligne, n=res.freqs.length;
  if(!L||!(L.retard>0)||n<2)return "";
  const periode=1/(2*L.retard);
  const largeur=res.freqs[n-1]-res.freqs[0];
  const parPeriode=periode/(largeur/(n-1));
  if(parPeriode>=20)return "";
  const vise=Math.min(MAX_POINTS_S,
                      Math.ceil(largeur/(periode/30))+1);
  return '<p class="simNote simNoteBas">· Bande trop peu échantillonnée : '+
    simNb(parPeriode,1)+" point(s) par période de résonance ("+
    simFreq(periode)+", soit "+simFreq(periode/2)+" pour le premier pic). "+
    "Les creux de S₁₁ tombent entre deux points calculés : la courbe les "+
    "relie à la règle et les montre <b>moins profonds qu'ils ne sont</b> — "+
    "l'aspect anguleux vient de là. Passez à <b>"+vise+" points</b>.</p>";
}
const MAX_POINTS_S=401;                 // le plafond du serveur (MAX_POINTS)

/* La liaison se voit-elle pareil des deux bouts ? Elle le fait dès que tous
   les tronçons ont la même section — le cas courant —, et alors S₂₂ = S₁₁ et
   il n'y a rien à dire. Sinon on le dit, plutôt que de tracer une seconde
   courbe qui, le reste du temps, viendrait masquer la première. */
function simDissymetrie(res){
  if(!res.s||!res.s.length)return "";
  let pire=0, kPire=0;
  for(let k=0;k<res.s.length;k++){
    const d=Math.abs(simDb(simTerme(res,k,0,0))-simDb(simTerme(res,k,1,1)));
    if(d>pire){pire=d;kPire=k;}
  }
  if(!(pire>0.5))return "";
  return '<p class="simNote">· Liaison dissymétrique : vue du port 2, la '+
    "réflexion diffère de "+simNb(pire,1)+" dB de celle du port 1 (au plus "+
    "fort, à "+simFreq(res.freqs[kPire])+"). Seul S₁₁ est tracé ; S₂₂ est dans "+
    "le fichier <code>.s2p</code>.</p>";
}

/* ==========================================================================
   La lecture au survol
   --------------------------------------------------------------------------
   Une courbe de paramètres S sans lecture chiffrée oblige à compter les
   carreaux. On donne donc, au point survolé : la fréquence, les deux modules
   en décibels, le rapport d'ondes stationnaires, et surtout L'IMPÉDANCE VUE
   PAR LE PORT — celle qu'un circuit d'attaque trouverait devant lui à cette
   fréquence-là.

       Z_in = Z_réf (1 + S₁₁) / (1 - S₁₁)

   Elle est COMPLEXE, et c'est tout l'intérêt : au quart d'onde une piste de
   61 Ω vue à travers 50 Ω ne présente pas 61 Ω mais 41 Ω, et la partie
   imaginaire dit de quel côté on se trouve. La donner en module seul ferait
   perdre exactement ce qu'on est venu chercher.

   On se cale sur le point CALCULÉ le plus proche, jamais sur une interpolation :
   la courbe est un segment de droite entre deux points, mais la réalité entre
   ces deux points n'a pas été calculée, et afficher une valeur intermédiaire
   inventerait un chiffre.
   ========================================================================== */
function simLire(k){
  const R=SIM_REPERE;
  if(!R)return null;
  const res=R.res, f=res.freqs[k];
  const s11=simTerme(res,k,0,0), s21=simTerme(res,k,1,0);
  const m=Math.hypot(s11[0],s11[1]);
  const ros=m<1?(1+m)/(1-m):Infinity;
  /* Z = Zréf (1+S11)/(1-S11), en complexe. */
  const zr=res.impedance_reference||50;
  const ar=1+s11[0], ai=s11[1], br=1-s11[0], bi=-s11[1];
  const d=br*br+bi*bi;
  const zre=d>1e-15?zr*(ar*br+ai*bi)/d:Infinity;
  const zim=d>1e-15?zr*(ai*br-ar*bi)/d:0;
  return {f:f, s11:simDb(s11), s21:simDb(s21), ros:ros, zre:zre, zim:zim};
}
function simLectureTexte(k){
  const v=simLire(k);
  if(!v)return "";
  const signe=v.zim>=0?"+ j":"− j";
  return simFreq(v.f)+"  ·  S₁₁ "+simNb(v.s11,1)+" dB  ·  S₂₁ "+
    simNb(v.s21,2)+" dB  ·  ROS "+(isFinite(v.ros)?simNb(v.ros,2):"∞")+
    "  ·  Z "+simNb(v.zre,1)+" "+signe+simNb(Math.abs(v.zim),1)+" Ω";
}
/* Branché après chaque pose de la fiche : le SVG vient d'être réécrit, les
   anciens gestionnaires sont partis avec. */
function simBrancherCourbe(){
  const R=SIM_REPERE;
  const zone=simEl("simCurZone"), grp=simEl("simCurseur"),
        txt=simEl("simLecture");
  if(!R||!zone||!grp||!txt)return;
  const svg=zone.ownerSVGElement||zone.closest("svg");
  const pts=grp.querySelectorAll(".simCurPt");
  const trait=grp.querySelector(".simCurTrait");
  const repos=txt.textContent;

  const bouger=function(ev){
    const r=svg.getBoundingClientRect();
    if(!r.width)return;
    /* De la fenêtre au repère du SVG : il est étiré par `preserveAspectRatio`,
       le rapport des largeurs suffit à revenir en arrière. */
    const x=(ev.clientX-r.left)*R.W/r.width;
    const u=(x-R.mg.g)/(R.W-R.mg.g-R.mg.d);
    const n=R.res.freqs.length;
    const k=Math.max(0,Math.min(n-1,Math.round(u*(n-1))));
    const X=R.mg.g+(R.W-R.mg.g-R.mg.d)*
            ((R.f1>R.f0)?(R.res.freqs[k]-R.f0)/(R.f1-R.f0):0.5);
    const Y=v=>R.mg.h+(R.H-R.mg.h-R.mg.b)*
              (1-(Math.max(R.lo,Math.min(R.hi,v))-R.lo)/(R.hi-R.lo));
    trait.setAttribute("x1",X.toFixed(1));
    trait.setAttribute("x2",X.toFixed(1));
    SIM_TRACES.forEach((t,i)=>{
      if(!pts[i])return;
      pts[i].setAttribute("cx",X.toFixed(1));
      pts[i].setAttribute("cy",Y(simDb(simTerme(R.res,k,t.i,t.j))).toFixed(1));
    });
    grp.style.display="";
    txt.textContent=simLectureTexte(k);
    txt.classList.add("on");
  };
  zone.onmousemove=bouger;
  zone.onmouseleave=function(){
    grp.style.display="none";
    txt.textContent=repos;
    txt.classList.remove("on");
  };
}

/* ==========================================================================
   La fiche
   ========================================================================== */
function simZLegende(){
  const c=SIM.saisie.cible, t=simZTolAbs();
  return '<div class="simLegZ">'+
    '<span><i style="background:'+simZCouleur(c-2*t)+'"></i>trop faible '+
      "(&lt; "+simNb(c-t,1)+" Ω)</span>"+
    '<span><i style="background:'+simZCouleur(c)+'"></i>dans la tolérance</span>'+
    '<span><i style="background:'+simZCouleur(c+2*t)+'"></i>trop élevé '+
      "(&gt; "+simNb(c+t,1)+" Ω)</span>"+
    "</div>";
}

function simFiche(){
  const res=SIM.res;
  if(!res||!res.ligne)return "";
  const L=res.ligne;
  let h="";

  /* Le verdict d'ensemble d'abord : c'est la réponse à la question posée. Le
     détail est en dessous, pour qui veut savoir QUEL tronçon sort.

     ON COMPTE COMME LE TABLEAU COMPTE, c'est-à-dire en sections regroupées et
     non en tronçons envoyés. Un arc part en une vingtaine de cordes : compter
     les tronçons annonçait « 17 hors tolérance » sous un tableau qui affichait
     une seule ligne, et les deux chiffres ne parlaient pas de la même chose.
     La LONGUEUR hors tolérance est jointe, parce que c'est elle qui dit si ça
     compte — trois millimètres et trente millimètres ne se corrigent pas de la
     même façon. */
  const gr=simGrouper(res.segments);
  const sortis=gr.filter(g=>g.seg.z0>0&&simZVerdict(g.seg.z0)!==0);
  const dehors=sortis.length;
  const mmDehors=sortis.reduce((a,g)=>a+g.longueur,0);
  h+='<p class="simVerdict '+(dehors?"dehors":"dedans")+'">'+
     (dehors
       ? dehors+" section"+(dehors>1?"s":"")+" hors tolérance, "+
         simNb(mmDehors,2)+" mm"
       : (SIM.lots.length>1
            ? "Ce lot est entièrement dans la tolérance"
            : "Toute la sélection est dans la tolérance"))+
     " <span>"+simNb(L.z0_min,1)+" – "+simNb(L.z0_max,1)+
     " Ω, moyenne pondérée "+simNb(L.z0_moyen,1)+" Ω à "+
     simFreq(res.f_centre)+"</span></p>";

  /* L'impédance de RÉFÉRENCE des ports est ici, et pas seulement dans le champ
     de saisie : c'est sur elle que la courbe S est normalisée, et une courbe
     de réflexion ne se lit pas sans savoir contre quoi elle réfléchit. */
  /* `cumuls_valides` est absent des résultats d'avant le format
     « cao-sim-em-resultat-5 » : `!==false` les tient pour valables, ce qu'ils
     étaient — la question ne se posait pas encore. */
  const cumuls=L.cumuls_valides!==false;
  h+='<div class="simMeta"><span>'+esc(SIM.portee||res.net||"—")+"</span>"+
     "<span>"+L.troncons+" tronçon"+(L.troncons>1?"s":"")+"</span>"+
     "<span>"+simNb(L.longueur,2)+" mm</span>"+
     /* LE RETARD ET LES PERTES SONT DES CUMULS LE LONG D'UN PARCOURS. Sur
        une sélection ramifiée ils additionnent des branches parallèles : la
        somme des longueurs d'un T n'est le trajet de personne. Le chiffre
        reste affiché — il répond à « combien de cuivre » — mais barré, et
        avec la raison au survol. Le taire ferait croire à un calcul
        incomplet ; le laisser nu le ferait lire comme un retard de liaison. */
     "<span"+(cumuls?(L.retard_discontinuites>0?' title="'+esc("dont "+
       simRetard(L.retard_discontinuites)+" de vias et de coudes")+'"':""):' class="simDouteux" title="'+
       esc("Somme sur toute la sélection : sur une liaison qui n'est pas "+
              "une chaîne, ce n'est le trajet d'aucun front.")+'"')+">"+
     simRetard(L.retard)+"</span>"+
     "<span"+(cumuls?"":' class="simDouteux" title="'+
       esc("Somme sur toute la sélection, et non le long d'un parcours.")+
       '"')+">"+simNb(L.pertes_db,2)+" dB</span>"+
     "<span>réf. "+simNb(res.impedance_reference||SIM.saisie.z0,0)+
       (res.impedance_port2&&res.impedance_port2!==res.impedance_reference?" / "+simNb(res.impedance_port2,0):"")+" Ω</span>"+
     "<span>"+simNb(res.duree,2)+" s</span></div>";

  h+=simZLegende();
  h+=simZProfilFiche();

  /* LA SECTION RÉSOLUE, avant tout le reste. Ce n'est pas une réserve, c'est le
     problème lui-même : la hauteur au plan, la permittivité, la couche de
     référence. Quand un chiffre ne tombe pas sur la carte réelle, c'est là que
     la cause se lit — et il faut pouvoir la lire sans dérouler la fiche. */
  h+=simSection(res);

  /* Ce que l'outil sait du modèle et que le serveur ne peut pas deviner, puis
     ce que le serveur sait des limites du calcul. */
  for(const n of SIM.notes)h+='<p class="simNote">· '+esc(n)+"</p>";
  for(const a of (res.avertissements||[]))
    h+='<p class="simNote">· '+esc(a)+"</p>";
  if(L.ecartes)
    h+='<p class="simNote">· '+L.ecartes+" tronçon(s) écarté(s) : pas de "+
       "plan de référence en face, ou couche absente de l'empilage.</p>";

  /* Ce que la dispersion a fait au chiffre peint sur la carte. Le calcul de
     section est quasi-statique et Getsinger le monte en fréquence — c'est dit
     plus haut, mais dire « c'est un modèle » sans montrer de combien il a
     bougé le résultat ne permet à personne de juger. On ne l'écrit que si
     l'écart se voit : sous le pour cent, il n'y a rien à signaler. */
  const disp=simDispersion(res.segments);
  if(disp)
    h+='<p class="simNote">· '+disp+"</p>";

  /* OÙ SONT LES PORTS. Personne ne les a placés : ils se déduisent, et c'est
     précisément pour cela qu'il faut les écrire. Sans cette ligne, S₁₁ est un
     chiffre dont on ne sait pas de quel bout il est vu. */
  h+=simCoplanaire(res);
  /* Les deux contrôles qui ne changent pas le chiffre mais disent s'il veut
     dire quelque chose : la couture qui fait du cuivre latéral une vraie masse,
     et le cuivre voisin qui n'en est pas une. Ils viennent juste après la note
     coplanaire — c'est la même question, prise par ses deux bouts. */
  h+=simCouture(res);
  h+=simVoisins();
  h+=simFicheSchemaAdaptation(res);
  h+=simPorts(res);
  h+=simDissymetrie(res);

  /* Le tableau : une ligne par tronçon, dans l'ordre du tracé. Les tronçons
     identiques qui se suivent sont regroupés — une piste de cinquante segments
     de même largeur sur la même couche donnerait cinquante lignes identiques,
     et on ne lirait plus rien. */
  h+='<table class="simTab simTabZ"><tr><th>Tronçon</th><th>l (mm)</th>'+
     "<th>Larg.</th><th>Topo.</th><th>Z₀ Ω</th><th>Écart</th></tr>";
  for(const g of gr.slice(0,60)){
    const s=g.seg, v=s.z0>0?simZVerdict(s.z0):null;
    const d=s.z0>0?s.z0-SIM.saisie.cible:0;
    /* L'écart porte la MÊME couleur que la carte : rouge au-dessus, vert en
       dessous. Il était jaune dans les deux sens, ce qui contredisait la
       légende qui venait d'être lue trois lignes plus haut. */
    const cls=v===null?"":(v===0?"z0ok":(v>0?"z0haut":"z0bas"));
    h+='<tr><td><i class="simPuce" style="background:'+simZCouleur(s.z0)+
       '"></i>'+(g.n>1?g.n+" × ":"")+esc(g.couche)+"</td>"+
       "<td>"+simNb(g.longueur,2)+"</td>"+
       "<td>"+simNb(s.largeur,3)+"</td>"+
       "<td>"+esc(simTopo(s))+"</td>"+
       "<td>"+(s.z0>0?simNb(s.z0,1):"—")+"</td>"+
       '<td class="'+cls+'">'+
       (s.z0>0?(d>=0?"+":"−")+simNb(Math.abs(d),1):"—")+"</td></tr>";
  }
  if(gr.length>60)
    h+='<tr><td colspan="6">… et '+(gr.length-60)+" autres</td></tr>";
  h+="</table>";

  /* CE QUI EST ENTRE LES TRONCONS, et que la courbe S porte deja. Le serveur
     cascade les coudes et les vias depuis le lot 3b ; la fiche ne les montrait
     pas, si bien qu'un |S21| qui plonge ne pouvait pas etre attribue. */
  h+=simDiscontinuites(res);

  h+=simCourbe(res);
  return h;
}

/* ==========================================================================
   Le panneau
   ========================================================================== */
/* Les champs de nombres sont des champs TEXTE, avec `inputmode="decimal"` :
   ce panneau écrit ses valeurs avec la virgule décimale d'ici, et un
   `<input type="number">` refuse la virgule dès que le navigateur n'est pas en
   français — le champ se vide alors tout seul, en silence, et une bande
   0,1 GHz démarre à blanc. La lecture, elle, accepte les deux. C'est la règle
   du panneau d'empilage de la visionneuse (`pnlChamp`, 05-panneaux.js). */
/* UN CHAMP DE SAISIE DU PANNEAU, ET LE SEUL ENDROIT QUI EN FABRIQUE.

   `simChamp` PORTE SA CLASSE, et c'est ce qui manquait. La feuille de style
   nommait les sept champs de l'onglet Impédance un par un ; tous ceux ajoutés
   depuis — Crosstalk, Chute DC — sortaient de cette même fonction sans être
   dans aucune liste, donc sans style : police sans empattement au lieu de la
   monospace du panneau, et largeur élastique, donc un champ qui mange toute la
   rangée. Le panneau PI avait ainsi l'air d'un autre outil que le panneau SI.
   Une classe posée ici vaut pour tous, y compris ceux de demain. */
function simChamp(id,titre,large){
  return '<input id="'+id+'" type="text" inputmode="decimal" spellcheck="false"'+
         ' class="simChamp'+(large?" large":"")+'" title="'+esc(titre)+'">';
}
/* UN CHAMP DE TEXTE, et non de nombre : pas de `inputmode="decimal"`, qui
   ferait sortir un pave numerique sur une tablette pour ecrire « U7 VDD ». Il
   porte la meme classe que les autres — c'est le meme panneau — plus `simTxt`,
   qui lui donne sa largeur : un nom est plus long qu'un nombre. `sous` est
   l'infobulle de ce qui NE se renomme pas : le net et la couche. `ph` : le
   texte grisé du champ vide. */
function simChampTexte(id,valeur,titre,sous,ph){
  return '<input id="'+id+'" type="text" spellcheck="false"'+
         (ph?' placeholder="'+esc(ph)+'"':'')+
         ' class="simChamp simTxt" value="'+esc(valeur||"")+'"'+
         ' title="'+esc(titre+(sous?" — "+sous:""))+'">';
}
/* L'UNITÉ DES FRÉQUENCES, EN LISTE PLUTÔT QU'EN ÉTIQUETTE. Le champ portait
   « GHz » écrit à côté, et écrire 868 dans un champ qui attend des gigahertz
   est une faute qu'on ne voit pas : elle ne produit ni refus ni champ vide,
   seulement une bande de trois cents fois trop haut que le serveur ramène au
   bord — avec des pertes fausses d'un facteur trois et le repère f₀ posé
   ailleurs qu'où on croit. Une liste ne se trompe pas de la même façon : on y
   choisit MHz, et 868 veut alors dire ce qu'on voulait dire.

   UNE SEULE LISTE POUR LES TROIS CHAMPS — f₀, début et fin de bande. Trois
   listes séparées permettraient d'écrire une bande en mégahertz et sa
   fréquence centrale en gigahertz, ce qui est précisément l'erreur qu'on
   cherche à rendre impossible. */
/* LE MÊME SÉLECTEUR SERT LES DEUX, et il en faut deux : f₀ et la bande ne se
   lisent pas dans la même unité dès qu'une carte travaille à 250 MHz sur une
   bande qui monte au gigahertz. `quoi` ne change que l'infobulle — le reste est
   identique, et c'est bien pour cela qu'une seule fonction les pose. */
/* `liste` par défaut est celle des fréquences : les trois champs qui
   l'utilisaient n'ont pas changé d'une ligne. Le temps de montée et
   l'amplitude passent la leur, et la mécanique — garder le nombre écrit et
   le relire dans la nouvelle unité — est la MÊME pour les trois. */
function simChampUnite(id,quoi,liste){
  let h='<select class="simU simUSel" id="'+id+'" title="Unité de '+quoi+
        ". En changer garde le nombre écrit : 868 passé de MHz en GHz "+
        'vaut 868 GHz.">';
  for(const u of (liste||SIM_UNITES))
    h+='<option value="'+u.cle+'">'+u.cle+"</option>";
  return h+"</select>";
}
