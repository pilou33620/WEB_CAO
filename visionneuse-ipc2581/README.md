# Visionneuse IPC-2581 — organisation des fichiers

Quatrième outil du dépôt : ouvrir une carte au format **IPC-2581** et la
regarder — empilage, cuivre, plans, perçages, pastilles, composants et nets,
couche par couche.

IPC-2581 est le format d'échange qui décrit une carte entière dans un seul
fichier XML : c'est ce que livre un fabricant, et ce qu'on reçoit d'un bureau
d'études qui ne travaille pas sur le même outil. Cette page le lit et l'affiche.
Elle ne modifie rien — ce n'est pas un éditeur, et rien de ce qui s'y passe ne
touche le fichier.

Comme la recherche de composants, **cette page a besoin d'un serveur**, et pour
une raison précise : le parseur IPC-2581 est dans le serveur (caisse Rust `ipc2581` de web_suite),
un navigateur ne peut pas l'exécuter. La page envoie le fichier au serveur
`web_cao`, qui renvoie le modèle traduit en JSON — et à partir de là, tout
se passe dans le navigateur.

Ce modèle JSON s'exporte (« Exporter .json ») et se rouvre ici **sans serveur**,
en double-clic : de quoi archiver une carte lue à un instant donné, ou la
consulter sur une machine sans le serveur. La page ouverte ainsi fait tout ce qui
se passe dans le navigateur : dessin, fiches, exports, plans, dossier méca (sans
la LIB, et la fenêtre le dit). Elle annonce à l'ouverture qu'elle ne trouve pas
de serveur : ni lecture d'un XML ou d'un `.zip`, ni Simulation EM, dont le
solveur est lui aussi côté serveur.

```
visionneuse-ipc2581/
├── visionneuse-ipc2581.html      structure de la page + ordre de chargement
├── css/
│   └── visionneuse.css           thème « dashboard nocturne »
├── js/                           15 modules (00 à 15, sans 13), chargés dans l'ordre de la page (11 avant 09)
└── test/
    ├── carte-contre-percage.xml  carte d'essai du contre-perçage
    ├── harness-sim.js            banc d'essai de la simulation, sous Node
    ├── banc-drc.js               banc du DRC (traduction + runDrc de l'éditeur), sous Node
    └── banc-gerber.js            banc de la lecture Gerber / ODB++, de la comparaison et de la mesure
```

Côté serveur, le lecteur est la caisse Rust `ipc2581` du dépôt web_suite (dépendance git de `rust/serveur`) :

```
ipc2581/src/data.rs      le modèle : Point, Track, Pad, Component…
ipc2581/src/parser.rs    le parseur XML -> IPCDesign
ipc2581/src/json.rs      IPCDesign -> JSON compact pour cette page
```

et ceux du dossier partagé, identiques aux autres outils :

```
../commun/echappe.js              esc() : échappement HTML, chargé en premier
../commun/workspace.css           habillage de l'espace de travail
../commun/workspace.js            panneaux détachables, paramétré par WS_CONFIG
../commun/session.css             habillage des boutons de navigation
../commun/session.js              contexte conservé en changeant d'outil
../commun/profils.css, profils.js réglages d'affichage propres à l'utilisateur
../commun/projet.js               le nom du projet, d'où découlent les exports
../commun/projet-disque.js        le dossier du projet, où la carte se range
../commun/simulation-em.js        le panneau de simulation EM : saisie, envoi
                                  au serveur, courbe, exports. L'éditeur PCB
                                  charge exactement le même. C'est le socle :
                                  les familles suivent, dans cet ordre,
                                  simulation-em-si.js, -crosstalk.js, -pi.js,
                                  -rf.js, -oeil.js, -audit.js, et
                                  simulation-em-panneau.js en dernier
../commun/simulation-em.css       habillage de ce panneau
../commun/simulation-rapport.css, simulation-rapport.js
                                  le rapport d'une simulation (copier, imprimer, enregistrer)
../commun/simulation-datasheet.js réglages des simulations relevés dans une datasheet (MCP)
../commun/classes-interface.js    classes d'interface (USB, Ethernet…) pour la nature des nets
../commun/dossier-meca.js         calcul et feuille du dossier mécanique (commun avec l'éditeur PCB)
../commun/fiche-mesure.js         dessin et saisie de la fiche de mesure du technicien
../commun/zip.js                  archive du dossier mécanique
../commun/export-step.js          la carte en STEP (assemblage 3D), commune avec l'éditeur PCB
../commun/animation-3d.js         la vidéo d'assemblage 3D, avec vendor/three-source.js
../commun/vue-eclatee.js          la vue éclatée 3D, commune avec l'éditeur PCB
../commun/tactile.css, tactile.js mode tactile et roulette de commandes (contexte « Carte »)
../commun/telephone.css, telephone.js
                                  disposition sur un petit écran
../commun/tuto.css, tuto.js       mode tuto de la suite
../commun/lecture-cao.js          lectures de la page servies au canal de pilotage
../commun/pilote.css, pilote.js, pilote-cao.js
                                  canal de pilotage (MCP de web_suite)
../editeur-pcb/js/29-draftsman.js, 33-draftsman-export.js, 34-draftsman-vues.js, fontes/plans-sans.js
                                  feuilles et PDF du Draftsman, chargés tels quels
```

## Les modules

| Fichier | Lignes | Rôle |
|---|---:|---|
| `js/00-espace-config.js` | 36 | `WS_CONFIG` : clé de stockage local et disposition d'usine des sept panneaux (Simulation EM et Résultats masqués) |
| `js/01-api.js` | 111 | Sonde du serveur (l'origine qui sert la page, et elle seule), envoi du fichier à `/api/ipc2581`, relecture d'un `.json` déjà traduit |
| `ipc2581/src/json.rs` (web_suite) | | Traduction `IPCDesign` → dictionnaire JSON : couches et nets deviennent des index, les polygones des tableaux plats. Ouvre aussi les archives `.zip` |
| `js/02-modele.js` | 1762 | Table des couches et couleurs, rangement par couche et par net, placement des pastilles, assemblage des `Path2D`, et la ligne de transmission (impédance, retard, capacité, self) |
| `js/03-rendu.js` | 525 | Canevas : repère écran/monde, ordre de dessin, couches, perçages, textes, mise en évidence, règle d'échelle |
| `js/04-interaction.js` | 646 | Déplacement, zoom, pincement à deux doigts, règle de mesure (`M`, accroche aux centres, aux bords et à la perpendiculaire), désignation (piste, pastille, perçage, plan, boîtier), clavier |
| `js/05-panneaux.js` | 1250 | Les panneaux couches, la carte, nets, composants, sélection — la fiche de ligne de transmission, l'empilage du calcul et la fenêtre de classification des nets |
| `js/06-demarrage.js` | 486 | Ouverture d'un fichier (bouton, dépôt, reprise de session et de projet), exports `.json` et `.png`, réglages de l'utilisateur |
| `js/07-simulation.js` | 6730 | Simulation EM : la portée désignée mise au format du solveur — masse coplanaire mesurée côté par côté, découpage en plages d'écart, couture de vias, **cuivre voisin joint au problème** —, la carte de chaleur d'impédance et les valeurs écrites sur les pistes ; et pour l'onglet **Crosstalk**, les trois mesures que le serveur ne peut pas deviner : positions de couture sur l'abscisse du parcours, fentes du plan sondées dessous, perçages de masse |
| `js/08-dossier-meca.js` | 248 | Dossier mécanique : entrée neutre tirée du modèle lu, fenêtre (hauteurs, ouvertures, aperçu) et `.zip` ; la scène de l'Export STEP (`stepSceneIpc`) |
| `js/09-fiche-mesure.js` | 52 | Fiche de mesure et retrofit : pastilles du modèle lu (les mesures vont dans `V.modele.mesures`, le retrofit dans `V.modele.retrofit`) ; la fenêtre est celle des plans |
| `js/11-animation-3d.js` | 180 | Animation 3D et vue éclatée : le modèle lu relevé dans la scène de `commun/animation-3d.js` (cuivre, pastilles, vias, plans en image, sérigraphie, composants présentés) |
| `js/10-plans.js` | 238 | Plans du Draftsman (fabrication, assemblage dessus / dessous) refaits sur le modèle lu, et la seule fenêtre des plans : cases des feuilles, volets fiche de mesure et retrofit, aperçu et PDF |
| `js/12-drc.js` | 248 | **DRC** : la carte traduite en document pcbedit-1, jugée par le `runDrc()` de l'éditeur PCB ouvert en iframe cachée (`?drc-externe`) — mêmes règles (isolations, bord, angles aigus, perçages…) ; liste des écarts et marques sur la carte |
| `js/14-gerber.js` | 622 | Gerber + perçages + pose, ou ODB++ → le même modèle que l'IPC-2581, dans le navigateur. Les fichiers sont lus par `commun/vendor/visualgerber.js` (extrait de [VisualGerber](https://github.com/WeSpeakEnglish/VisualGerber), MIT) ; ce module-ci reconnaît les couches, soustrait vraiment la polarité négative et range pastilles, nets et composants |
| `js/15-comparaison.js` | 513 | Comparaison de deux versions : recalage sur les perçages, image rouge / vert / gris, listes des écarts |
| `../rust/em/src/simulation_em` | | Pont vers `rust/ligne_mom` : empilage à plat → section droite, résolution par tronçon, **appariement des tronçons parallèles**, cascade ABCD → JSON |
| `test/harness-sim.js` | 7350 | Banc d'essai de la masse coplanaire, de la chute continue, du voisinage et des trois mesures du crosstalk, sous Node : `node test/harness-sim.js` |

## Démarrage

```bash
./demarrer_WEB_CAO.sh        # Windows : demarrer_WEB_CAO.cmd
```

puis, depuis la page d'accueil, « Visionneuse IPC-2581 ». Le fichier se choisit
au bouton ou se dépose n'importe où sur la page. Le serveur refuse un fichier de
plus de 192 Mo (`MAX_IPC`, `web_cao`) et l'annonce à la sonde de la page.

Formats acceptés : `.xml`, `.cvg`, `.ipc`, `.ipc2581`, l'archive `.zip` qui en
contient un — c'est souvent sous cette forme qu'arrive un dossier de
fabrication — et le `.json` exporté depuis cette page. Lus dans le navigateur,
donc sans serveur : les Gerber RS-274X et leurs perçages Excellon (en `.zip` ou
en vrac, avec le fichier de pose s'il y en a un), et l'ODB++ (`.tgz`, `.tar`,
`.zip`). Ce que ces formats ne disent pas et qu'il a fallu deviner est écrit
dans « La carte », sous « À savoir ».

## Ce qu'on voit, et comment

**Les couches** sont dans le panneau de gauche, dans l'ordre de l'empilage. Un
clic en montre ou en cache une. Le cuivre du dessus est rouge, celui du dessous
bleu, les internes prennent la suite de la palette ; sérigraphie, masque et
contour se reconnaissent à leur nom dans le fichier. En tête du panneau,
*Tout*, *Rien* et *Cuivre seul* les allument ou les éteignent d'un coup.

La rangée de boutons juste au-dessus commande ce qu'on dessine, non plus par
couche mais par **nature d'objet** : plans, pistes, pastilles, perçages, textes,
boîtiers, repères, contour. Un plan de masse couvre tout — c'est en le coupant
qu'on voit ce qu'il y a dessous.

**Chaque contour de plan est rempli séparément**, et ce n'est pas un détail
d'implémentation : `evenodd` — la règle qui fait d'un dégagement un trou — est
un **OU exclusif**, pas une union. Tous les contours d'une couche versés dans un
seul chemin, deux dégagements qui se recouvraient se rendaient mutuellement leur
cuivre (un croissant de cuivre entre deux broches serrées, là où le fondeur n'en
a pas laissé) et deux îlots de plan qui se recouvraient s'annulaient en un trou
noir ayant la forme de leur intersection. La bonne granularité est le contour :
dedans, `evenodd` fait le trou qu'il faut ; dehors, deux remplissages
successifs sont une union. Corrigé le 2026-09-03, deux cas de non-régression
dans [test/harness-sim.js](test/harness-sim.js).

**Se retourner** (`B`) regarde la carte par en dessous : la pile de couches
s'inverse et l'image est en miroir, comme quand on retourne la carte dans la
main.

**Désigner** — un clic sur une piste, un plan, une pastille ou un via met son
net en évidence et remplit le panneau « Sélection » ; un clic sur un boîtier
ouvre sa fiche, avec la liste de ses broches et le net de chacune. Les listes
« Nets » et « Composants » mènent au même endroit, avec un filtre. Ce qu'on
désigne est cherché dans le cuivre d'abord, de la couche du dessus vers celle
du dessous : masque et pâte se superposent au cuivre partout, et c'est la
piste qu'on vise, pas le vernis qui la couvre.

**`Ctrl`+clic en désigne plusieurs.** Une visionneuse ne déplace rien : si elle
sait sélectionner plusieurs morceaux, c'est pour les COMPARER. Chaque `Ctrl`+clic
ajoute une piste, un plan, un via ou un boîtier à ce qui est déjà pris — et le
retire s'il y était ; `Ctrl`+`Maj`+clic ajoute un net entier ; les listes
« Nets » et « Composants » suivent la même règle. Tout ce qui est retenu
s'allume ensemble, et le panneau « Sélection » en donne la liste numérotée, où
chaque ligne se retire seule. Les fiches, elles, continuent de décrire le
DERNIER morceau cliqué : elles répondent à « qu'est-ce que je viens de cliquer ».
`Échap` lâche tout. C'est en simulation que ce geste prend tout son sens — voir
« Plusieurs morceaux à la fois : les lots », plus bas.

**Un plan de masse ou d'alimentation se désigne comme le reste**, en cliquant
dessus. Sa fiche donne son net, sa couche, son aire de cuivre et le nombre de
ses découpes. Le vide au milieu d'un dégagement n'est pas du cuivre : y
cliquer ne désigne pas le plan, mais ce qu'il y a dessous.

**Et `Maj` décide jusqu'où va la mise en évidence.** Un net traverse la carte :
le montrer en entier répond à « où va ce signal », le montrer sur la seule
couche cliquée répond à « qu'est-ce qui court ici ». Les deux questions se
posent, et le geste choisit — le clic seul reste sur la couche visée, `Maj`
tenue suit le net partout où il passe.

Un via ne suit pas la même règle, parce qu'on ne lui pose pas la même
question : le clic seul ne montre que lui, `Maj`+clic montre **tous les vias du
même net et rien d'autre**. Y ajouter le cuivre reviendrait à recouvrir la
carte du plan de masse, et à ne plus voir aucun via — c'est pourtant ce qu'on
venait chercher. Viser un via, c'est en pratique viser sa pastille : une
pastille qui a un trou compte donc comme un via, ce qu'elle est.

La fiche du net dit toujours, en clair, ce qui est montré — « Conductor-1 seule
— Maj+clic : toutes les couches ». Un net qui ne s'allume que sur une couche
n'est alors plus un défaut d'affichage, mais la réponse à la question posée.

**Une piste sélectionnée est une ligne de transmission**, et sa fiche le dit à
la suite de la largeur et de la longueur : topologie (microruban ou triplaque),
plan de référence et hauteur au plan, permittivité du stratifié puis
permittivité effective, impédance Z₀, retard et retard par millimètre,
capacité et inductance (totales sur la longueur de la piste). Ce sont les chiffres et les formules de
l'éditeur PCB du dépôt — Hammerstad, Wheeler, IPC-2141A — pour que les deux
outils ne racontent pas deux histoires sur la même carte.

**Et `Maj` chiffre le net entier.** La portée commande la fiche comme elle
commande le dessin : le clic seul donne les valeurs du bout de piste cliqué —
sa largeur, sa longueur, son Z₀ —, `Maj`+clic donne celles du net d'un bout à
l'autre. Choisir un net dans la liste revient au même : c'est le net entier
qu'on regarde.

Un net n'est pas fait d'une piste mais de plusieurs, et le tableau le dit :
« Conductor-4 · 1,61 mm en 2 pistes ». C'est ce qui distingue cette fiche de
celle d'un clic simple, qui ne parle que de la piste cliquée — celle de 0,64 mm
qui, à elle seule, ne fait pas les 1,61 mm de sa couche. Le nombre en tête,
lui, est celui de la fiche du net juste au-dessus.

Ce qui s'additionne est additionné : longueur, retard, capacité au plan,
inductance série. **Z₀ ne s'additionne pas** — un net n'a pas une impédance, il
en a une par tronçon, et ce qui est rendu est l'étendue (de tant à tant) avec
la moyenne pondérée par la longueur. Un tableau la détaille par couche et par
largeur, dès qu'il y a plus d'un tronçon ; un net qui court à la même
impédance d'un bout à l'autre n'a rien à détailler et affiche une valeur, sans
tableau.

Le total dit aussi ce qu'il ne contient pas : la longueur qui court sur des
couches absentes de l'empilage, et les arcs — IPC-2581 les décrit à part des
pistes, et leur longueur n'entre nulle part ici.

La différence est dans la provenance : là-bas l'empilage est saisi, ici tout
vient du fichier. Ce qui manque est donc écrit sous le tableau, en jaune —
permittivité absente et remplacée par celle d'un FR-4, épaisseur de cuivre
absente, aucun plan de référence dans l'empilage, triplaque trop dissymétrique
pour la formule. Une valeur calculée sur une hypothèse n'est pas une valeur
lue, et la fiche ne laisse pas les confondre.

**Et ce qui manque se complète.** Le panneau « La carte » porte, sous
« Empilage du calcul », l'empilage tel que le calcul le voit : un conducteur,
le diélectrique qui le sépare du suivant, un conducteur… Chaque épaisseur et
chaque permittivité y est un champ. Ce que le fichier donne s'y lit tel quel ;
ce qu'il tait apparaît en jaune, avec entre parenthèses la valeur qui sera
prise à défaut. Une valeur écrite là vaut aussitôt pour toutes les pistes de la
couche, se distingue en bleu de ce qui vient du fichier, et **suit
l'utilisateur d'une ouverture à l'autre** — un empilage se saisit une fois. Le
pied de page annonce dès l'import ce qui manque, et un lien sous le tableau
oublie les valeurs saisies pour revenir à ce que dit le fichier.

### Le contre-perçage (back-drill)

Un via **contre-percé** porte, dans le fichier, la passe du foret qui retire
après métallisation le bout de fût que le signal n'emprunte pas. IPC-2581
(révision B et suivantes) la décrit par une `<Spec>` faite d'éléments
`<Backdrill>`, un par grandeur, que le trou désigne par un `<SpecRef>` —
c'est ce qu'écrit l'export IPC-2581 de KiCad :

```xml
<Spec name="BD_1A">
 <Backdrill type="START_LAYER"><Property layerOrGroupRef="BOTTOM"/></Backdrill>
 <Backdrill type="MUST_NOT_CUT_LAYER"><Property layerOrGroupRef="IN1"/></Backdrill>
 <Backdrill type="MAX_STUB_LENGTH"><Property value="0.1" unit="MM"/></Backdrill>
</Spec>
…
<Hole name="H1" diameter="0.3" platingStatus="VIA" x="10" y="10"><SpecRef id="BD_1A"/></Hole>
```

La face d'où le foret repasse, la couche à ne pas couper, le moignon résiduel
admis. Ni la profondeur ni le diamètre du foret n'y sont : la profondeur se
compte dans l'empilage (de la face jusqu'à la couche gardée, moins le moignon
résiduel), le diamètre n'est connu que si le foret a son propre trou. C'est
la seconde forme lue : un trou **non métallisé** sur un calque de perçage à
part, dont le `<Span>` va de la face à la dernière couche retirée et qui
porte la spec (sur le trou, son `<Set>` ou le calque) — ou un calque dont la
`layerFunction` contient `BACKDRILL`. Ce trou-là est le **foret**, pas un via :
il rejoint le via métallisé du même emplacement (son diamètre devient celui du
foret, la couche gardée, faute de `MUST_NOT_CUT_LAYER`, la suivante vers
l'intérieur) et n'entre pas dans les perçages de la carte — un trou nu posé
sur le via le ferait passer pour non relié. Un foret sans via est compté à
part.

Le parseur (`ipc2581_parser`, 1.76 et suivants) pose le résultat sur le perçage, et le
modèle le transporte dans `percages[i].cp` : `cote` (« dessous » / « dessus »),
`de` et `g` (rangs de la face et de la couche gardée), `res` (mm), `prof`
(mm), `d` (diamètre du foret), `spec`, `src`. Dans la page :

- **le dessin** : un cercle orange autour de chaque via contre-percé, au
  diamètre du foret quand le fichier le donne (bouton *Contre-perçage* de la
  rangée des natures d'objet) ;
- **la fiche** du perçage, ou de la pastille du via : face, couche à ne pas
  couper, moignon résiduel, profondeur, foret, provenance — et ce que le
  fichier tait (« non déclarée ») ; l'en-tête *La carte* compte les vias
  contre-percés et les forets sans via ;
- **le serveur** le reçoit comme de l'éditeur PCB : `contre_percage` dans la
  fiche du via pour la simulation SI/RF, **avec la portée percée** du fichier
  (`layer_from`, `layer_to`) dont le moignon se soustrait, et `cp` du perçage
  pour la vérification de la carte. Il ne part que complet — face, couche
  gardée, moignon résiduel, et pour la simulation la portée déclarée — : sinon
  la fiche dit pourquoi.

### Les modèles de simulation de la carte

Sous l'« Empilage du calcul » du panneau *La carte*, un bloc **Modèles de
simulation** reprend les options du panneau d'empilage de l'éditeur PCB, avec
les mêmes défauts et le même envoi (`stackup` du document, donc aussi la RF et
l'œil) :

| Option | Défaut | Ce qui part au serveur |
|---|---|---|
| Diélectrique causal (Djordjevic-Sarkar) | décoché | `dielectrique_causal` et `f_ref_dielectrique` |
| Fréquence de la fiche | 1 GHz | avec le causal seulement |
| Modèle de via : π, ligne, auto | auto | `modele_via` quand il n'est pas « auto » |
| Portée percée de tous les vias déclarés | **cochée** | `layer_from` / `layer_to` de chaque via dont le fichier déclare la portée |

Les trois premières à leur défaut, rien ne part : la requête reste celle
d'avant. Les choix sont **gardés par fichier** dans le profil, sous
`V.sur.sim[nom du fichier]` (`simModelesIpc`, `js/07-simulation.js`) :
rouvrir la même carte les retrouve, une autre carte ne les hérite pas, et
« Oublier les valeurs que j'ai saisies » de l'empilage ne les touche pas.

**La portée percée de tous les vias.** Le serveur ne chiffre le moignon d'un
via (`_moignons`) que s'il connaît sa portée percée : sans elle, un via
traversant et un via borgne bien ajusté se ressemblent, et le moignon reste
« inconnu ». Seuls les vias contre-percés l'envoyaient ; l'option l'envoie
pour **tout** via dont le fichier déclare la portée (`sa` / `sb` du perçage,
`simPorteeTrouIpc`), au raccord de la piste comme dans la liste des vias du
parcours, où elle remplace la portée supposée. Une portée que le fichier ne
déclare pas ne s'invente pas. **Elle est activée par défaut** depuis le
12/10/2026 (elle était décochée) : la portée déclarée est une donnée du
fichier, au même titre que celle du contre-perçage. Décochée, la fiche d'un
via sans contre-perçage redevient celle d'avant, à l'identique — l'essai du
banc (`harness-sim.js`, « contre-perçage : sans portée, sans couche gardée, ou
sans contre-perçage, rien ne change ») le tient, option décochée. Sur la carte d'essai
([test/carte-contre-percage.xml](test/carte-contre-percage.xml)), elle fait
chiffrer le moignon de V3 — traversant, emprunté de TOP à IN1 : 1,07 mm sous
IN1, 193 fF, quart d'onde à 33,8 GHz — que le serveur laissait inconnu ;
|S₂₁| de la ligne passe de −3,52 à −17,23 dB à 20 GHz, et de −1,22 à
−2,34 dB à 5 GHz.

| Geste | Effet |
|---|---|
| Glisser | Déplacer la carte |
| Molette, pincement | Zoomer sur le point visé |
| Clic | Désigner ce qu'il y a dessous, sur sa couche |
| `Maj`+clic | Suivre le net au-delà de la couche cliquée, et le chiffrer en entier |
| `Ctrl`+clic | Ajouter à la sélection, ou en retirer ce qui y était déjà |
| Double-clic | Désigner, comme un clic (ne recadre pas) |
| `F`, bouton *Ajuster* | Voir toute la carte |
| `+` / `-` | Zoom avant / arrière au centre de la vue |
| `M` | Armer la règle de mesure (un clic au départ, un à l'arrivée) |
| `Ctrl`+`S` | Exporter le modèle (`.json`) |
| `B` | Dessus / dessous |
| `R`, `D`, `P` | Repères, perçages, plans |
| `O` | Ouvrir un fichier |
| `Échap` | Ranger la règle si elle est armée, sinon ne plus rien sélectionner ; ferme les fenêtres méca et plans (la fiche de mesure en est un volet) |

### Les règles que le fichier porte (classes, paires)

Un IPC-2581 écrit par l'éditeur PCB de ce dépôt — ou par tout outil qui suit
la même forme : `<LogicalNet netClass netPair>`, `<NonstandardAttribute>`
`NET_CLASS` / `DIFF_PAIR`, `<SpecRef>` vers des `<Spec>` de règles — nomme la
**classe** de chaque net et ses **paires différentielles**. Le lecteur
(`caisse ipc2581 de web_suite` 1.80) les rend dans `regles`, et la page s'en
sert comme **classement initial** : la nature d'un net (Horloge, Rapide, RF,
Analogique, Antenne, Lent) vient d'abord de sa classe dans le fichier — les
mêmes motifs de nom que l'éditeur, « Impédance 50Ω » est RF, « Défaut » est
Lent —, et seulement ensuite de la détection du serveur. Un nom de masse ou de
tension passe devant la classe, comme dans l'éditeur (GND rangé dans
« Alimentation » reste une masse). La main garde le dernier mot : un choix
fait dans la fiche ou la modale de classification l'emporte, et il est
mémorisé par fichier comme avant.

La fiche d'un net dit sa **classe du fichier** et sa **paire** (nom, polarité
P ou N, partenaire cliquable, Z différentielle cible). Les paires du fichier
partent au serveur devant celles devinées sur les noms, et l'onglet « Z
différentielle » prend la partenaire déclarée avant toute devinette. La
rugosité de **Huray** d'un cuivre (`HURAY_NODULE_RADIUS`,
`HURAY_SURFACE_RATIO`) part aux pertes avec ses deux paramètres. Un cuivre
dont la `<Spec>` écrit une rugosité de **0** (le « Lisse déclaré » de
l'éditeur) est un plan **déclaré lisse**, plus confondu avec un cuivre qui ne
dit rien (lecteur 1.81, `ipc2581_json` 1.2.0 : `"rug": 0`) : il part avec
`rugosite_rms_um: 0`, et sous une piste rugueuse le serveur le compte lisse
au lieu de lui prêter la rugosité de la piste.

## Simuler : l'impédance, peinte sur la carte

Le panneau **« Simulation EM »** — bouton du même nom dans la barre d'outils —
envoie la section droite des pistes désignées au solveur du dépôt
(`../rust/ligne_mom`), qui la résout par méthode des moments
et rend leur impédance caractéristique. La carte se colore et la valeur s'écrit
dessus. C'est le même panneau que celui de l'éditeur PCB, au mot près : le code
est dans `../commun/simulation-em.js`, et seul l'adaptateur
`js/07-simulation.js` change — il décrit une carte lue là où l'autre décrit
une carte routée.

Le solveur est compilé dans `web_cao` : une fois le serveur lancé, ses routes
de solveurs ne répondent jamais « indisponible ».

```bash
./demarrer_WEB_CAO.sh        # Windows : demarrer_WEB_CAO.cmd
```

**L'empilage envoyé est celui du calcul**, `LT` — le même que celui de la fiche
de ligne de transmission, dressé par `ltPreparer()`. C'est délibéré : deux
empilages pour une même carte donneraient deux réponses à la même question, et
rien ne dirait laquelle croire. Ce que le fichier ne dit pas et que vous avez
saisi dans « La carte » sert donc ici aussi, et ce qui manque encore est écrit
sous le résultat plutôt que supposé en silence.

### Les onglets SI, dont trois sur une seule réponse du serveur

Le panneau se range en quatre familles — **SI** (intégrité du signal), **PI**
(intégrité de l'alimentation : chute continue, impédance du réseau), **RF** et
**AUDIT** (toute la carte) ; ces trois dernières, et l'onglet SI *Bus synchrone*, sont
décrites dans [le guide Simulation EM](../docs/simulation-em.md). SI porte
notamment :

| Onglet | Ce qu'il répond | Ce qu'il lit |
| --- | --- | --- |
| **Impédance** | Z₀ tronçon par tronçon, paramètres S de la liaison | la section droite d'UNE piste |
| **Z différentielle** | Z_diff et Z_commune des paires qui longent la sélection | la même section, à DEUX conducteurs |
| **Crosstalk** | le **niveau 2** : pour la piste sélectionnée ou pour toute la carte, le pic de bruit relatif de chaque victime — k_total, NEXT et FEXT en % et en dB, statut vert / orange / rouge (3 % / 7 %) — sous un échelon unitaire et un front t_r, et **OÙ** le NEXT se fabrique le long du parcours | [C] et [L] bloc par bloc (MoM 2D) le long du parcours, depuis le DESIGN |
| **Current Return Path** | par où revient le courant de chaque via | la liaison verticale |
| **Diagramme de l'œil** | si la liaison passe le gabarit de son protocole (USB, PCIe, HDMI, LVDS, MIPI, SATA, SGMII, SPI, QSPI, SD, eMMC), avec quelle marge — œil PRBS et œil pire cas | la même cascade que l'Impédance (ou la paire), passée en temporel par sa propre route, `/api/oeil` — voir [le guide Simulation EM](../docs/simulation-em.md) |

**Impédance, Z différentielle et Current Return Path lisent la MÊME réponse du serveur** : changer d'onglet ne
relance rien, et les trois fiches parlent nécessairement du même cuivre. Elles
ne posent pas la même question — une piste parfaitement à 50 Ω peut avoir un
retour catastrophique.

> **Un onglet *Diaphonie* a existé, et il a été retiré — puis l'analyse
> « électrique » qui l'avait remplacé.** *Crosstalk* ne fait plus que le
> **niveau 2**, le scan normalisé : le pic de bruit relatif que chaque victime
> subit, en pour-cent et en décibels de l'amplitude de l'agresseur, avec une
> abscisse en millimètres en plus.

Le bouton **« réglages »**, au bout de la rangée des onglets, **replie les
commandes** de l'analyse courante pour laisser toute la hauteur du panneau au
résultat. La rangée qui porte le bouton d'action ne se replie jamais — on
relance sans déplier.

**Crosstalk est à part**, avec sa route (`/api/crosstalk`), son calcul et son
résultat. C'est le **niveau 2** : un échelon d'agresseur unitaire, des lignes
adaptées et un front t_r — celui de l'agresseur désigné (saisi, ou déduit de la
classe de son net), ou un t_r **global** (1 ns) pour **toute la carte**. Par
paire : k_total, NEXT et FEXT en % et en dB, chacun vert, orange ou rouge (3 %
et 7 % par défaut, les mêmes seuils que la vérification de carte). Le seul
geste demandé est de **désigner l'agresseur** : les victimes se déduisent de la
géométrie, pistes superposées comprises. La **carte locale** dit où le NEXT se
fabrique le long du parcours, et les portions à reprendre sont peintes **sur
le cuivre** de chaque victime. Voir
[le guide Simulation EM](../docs/simulation-em.md#crosstalk--le-niveau-2-scan-normalisé).

#### Trois mesures que seule cette page peut faire, et une hypothèse à connaître

Le serveur ne voit que ce qu'on lui envoie, et les contrôles de plan de
référence ne diraient **rien** sans trois relevés que la simulation d'impédance
ne demandait pas : les **positions des vias de couture** projetées sur
l'abscisse curviligne du parcours, les **discontinuités du plan** sondées sous
la piste, et les **perçages de masse** aux changements de couche.

Deux différences avec l'éditeur PCB, qui tiennent au format et non à l'outil :

- **un perçage IPC-2581 ne déclare pas toujours sa portée.** Le format la porte
  sur le calque de perçage et non sur le trou (`<Span fromLayer toLayer>`, lu
  depuis le parseur 1.73, `sa` / `sb` du perçage), et un fichier peut la taire.
  Déclarée, elle sert (`simXtPortee`) ; sinon on suppose le perçage
  **traversant**, et la note du document compte ceux-là. Un via enterré compté
  comme traversant fait passer pour refermé un retour qui ne l'est pas : sur ces
  perçages, le contrôle des changements de couche est donc **optimiste**, et
  c'est le sens qu'il faut connaître avant de lire la carte ;
- **le plan est un contour, pas une grille de cases.** La mesure d'écart
  coplanaire range les *arêtes* du plan ; ici la question est « y a-t-il du
  cuivre de masse **sous** ce point », qui est une question d'appartenance. Le
  point est donc testé dans le contour, trous compris. Le cuivre d'un **autre
  net** posé sur la couche de plan compte comme une fente : le courant de retour
  n'y passe pas davantage que dans le vide.

Et quand le plan n'a pas pu être sondé — aucun contour de masse ne couvre le
parcours —, le champ **n'est pas envoyé**. Le serveur écrit alors « rien n'a pu
être examiné » au lieu de « aucune zone de vigilance » : une liste vide se lit
exactement à l'inverse de ce qu'elle veut dire.

### Z différentielle : la section à N conducteurs, lue en ohms

Le solveur résout la section à **N conducteurs** (`solve_multiline`,
`../rust/ligne_mom`) : la matrice de capacité de Maxwell **[C]**, puis
**[L] = μ₀ε₀[C₀]⁻¹** puisque le milieu n'est pas magnétique. De ces deux
matrices sortent, sans aucun solveur de plus, les modes **pair** et **impair**
— donc Z_diff = 2·Z_impair et Z_comm = Z_pair/2.

**L'autre moitié d'une paire n'est pas toujours dans la sélection** : on
désigne un net, pas deux. La page joint donc au problème le **voisinage** — le
cuivre qui passe à portée sur la même couche — et c'est le serveur qui apparie :
même couche, parallèle à 15° près, un recouvrement mesuré par projection, un
écart de cuivre à cuivre. Sélectionner UNE des deux pistes suffit.

Ici, **un couplage n'est pas un défaut** : c'est le mode impair d'une paire,
celui que le récepteur différentiel rejette. Ce qu'une voisine *prend* se lit
sous *Crosstalk*.

### Une piste, deux voisines : une seule section

**Une piste avec deux voisines n'est pas deux problèmes à deux conducteurs :
c'est un problème à trois.** Les résoudre séparément compterait deux fois le
même champ. Toutes les voisines d'une même piste entrent donc dans la même
matrice, chacune à sa distance réelle et **du bon côté** — la fiche affiche la
coupe résolue, de gauche à droite, avec les deux écarts au plan.

Z différentielle d'une paire prise dans un bus se lit alors par réduction
exacte : **les autres conducteurs tenus à la masse**. C'est une hypothèse — une
piste réellement terminée sur son impédance n'est pas une piste à la masse — et
la fiche l'écrit dès que la section porte plus de deux conducteurs.

### La masse coplanaire est dans le calcul

Sous ses deux formes, et sans rien mesurer de plus :

- **le plan qui borde le groupe.** Les deux outils sondent les *plans* sans
  voir les pistes : l'écart mesuré est déjà la distance de la sélection au plan,
  *même quand une voisine se trouve entre les deux*. Le plan borde donc le
  groupe, et l'écart du groupe est celui de la sélection moins le cuivre ajouté
  de ce côté-là ;
- **la piste de garde.** Une piste du **net de référence** qui longe n'est pas
  une voisine : c'est un conducteur **tenu à zéro volt** dans la section — elle
  occupe la place, elle prend du champ, elle n'a ni port ni impédance
  différentielle. Mesuré sur une garde entre deux signaux à 0,45 mm : le NEXT
  tombe de **3,15 % à 0,96 %**, et Z₀ des signaux de 57,6 à 50,7 Ω — ce qui est
  affiché, parce qu'on ne pose pas une garde sans revoir la largeur.

### Le temps de montée et l'amplitude

Ces fiches ne donnent plus de bruit « reçu » et « émis » : ils sont partis avec
l'ancienne analyse, et ce qu'une voisine prend se lit sous *Crosstalk*.

**Le temps de montée** et **l'amplitude** de *Current Return Path* ont chacun
leur unité — ps / ns / µs et mV / V —, choisie dans une liste comme celle des
fréquences : la valeur vit en secondes et en volts jusqu'au solveur, et en
changer *convertit* ce qui est écrit sans le réinterpréter. Le front ne change
ni [C] ni [L] et n'entre pas dans la Z différentielle : il fixe le genou
(0,35 / t_r), donc le seuil de couture et l'excitation de la cavité entre plans ;
l'amplitude fixe le rayonnement de la boucle de retour. Laissé vide, le front est
déduit du haut de la bande par la règle du genou (0,35 / f_max), et la fiche le
dit.

Sous *Crosstalk*, t_r a son propre champ, en nanosecondes : vide, il vient de la
classe du net de l'agresseur. C'est lui qui décide si le bruit arrière
**sature** — passé une certaine longueur de longement, il ne monte plus — et ce
que vaut le bruit avant, qui lui ne sature pas.

**Ce que ça ne couvre pas, et qui est écrit sous la fiche de Z différentielle** :
le couplage n'y est chiffré qu'entre pistes de la même couche. Les pistes
**superposées** sur deux couches sont cherchées et signalées (longueur en regard,
décalage, diélectrique) sans chiffre — *Crosstalk* les chiffre —, celles qu'un
plan sépare seulement comptées, et les **croisements** ne sont ni chiffrés ni
cherchés. Et quand aucun plan n'est trouvé à portée du groupe — la sonde va
jusqu'à trois millimètres —, le couplage est calculé sans lui, donc **majoré** ;
la fiche le dit alors, et seulement alors.

### Les gestes commandent l'étendue du calcul

| Geste | Ce qui est calculé et peint |
| --- | --- |
| Clic sur une piste | cette piste, sur sa couche |
| `Maj`+clic | tout le net, sur toutes les couches où il court |
| `Ctrl`+clic | **ajoute** un morceau à la sélection : chaque parcours continu est calculé séparément |

Il n'y a pas de troisième portée ici, contrairement à l'éditeur PCB : le
double-clic ne fait que désigner, comme un clic, et une visionneuse n'a pas de
« tronçon » à isoler, IPC-2581 décrivant une piste comme une polyligne
entière. Une polyligne porte une seule largeur et une seule couche — mais pas
forcément un seul écart au plan coplanaire : elle est donc découpée en **plages
d'écart constant**, une ligne de tableau par plage, chacune peinte à sa propre
couleur. La portée affichée est celle que la fiche annonce déjà (`pnlPortee()`),
reprise mot pour mot.

La case **« suivre »**, armée dès le premier calcul, relance à chaque
changement de désignation.

### Plusieurs morceaux à la fois : les lots

**Une ligne RF coupée par des composants n'est pas un net, mais quatre.** Trois
condensateurs de liaison, et le cuivre qui doit faire 50 Ω d'un bout à l'autre
arrive en quatre morceaux portant quatre noms de net. La question, elle, ne se
pose qu'une fois — « fait-elle 50 Ω partout ? » — et il fallait jusqu'ici la
poser quatre fois, cliquer quatre fois, relire quatre fiches et se souvenir des
chiffres entre-temps.

`Ctrl`+clic empile les morceaux ; `Ctrl`+`Maj`+clic ajoute un net entier. Le
panneau les découpe alors en **lots** — un lot = un parcours continu, du cuivre
qui se touche sur un seul net — et calcule chacun séparément :

* un **tableau de synthèse** en tête de la fiche, une ligne par lot : longueur,
  Z₀ minimale et maximale, moyenne, et le nombre de sections hors tolérance.
  Le verdict d'ensemble est au-dessus — « 4 morceaux, tous dans la tolérance » ;
* un **clic sur une ligne** déplie la fiche complète de ce lot : sections
  résolues, discontinuités, paramètres S, courbe ;
* la **carte peint tous les lots** à la fois, chacun marqué de son numéro : c'est
  là qu'on voit d'un coup d'œil où la ligne sort de la bande ;
* le **`.csv`** les exporte tous, avec une colonne `lot` ; le `.s2p` et le
  `.json` sont ceux du lot déplié, et leur nom porte son numéro.

**Pourquoi séparément et non bout à bout.** La mise en cascade suppose que la
sortie d'un tronçon soit l'entrée du suivant. Entre deux lots il y a un
condensateur, une résistance, un connecteur — dont ce panneau ne sait rien.
Les additionner rendrait un S₂₁ qui aurait l'air d'être celui de la ligne
entière en ignorant les composants ; les séparer rend quatre résultats justes
et laisse le jugement à qui sait ce que sont les boîtiers. La fiche le dit
sous le tableau plutôt que de le taire.

**Un seul morceau désigné rend un seul lot**, par le chemin exact d'avant : un
net de masse dont le cuivre est en cinquante îlots ne part pas en cinquante
requêtes parce qu'on l'a effleuré. Au-delà de seize lots, tout repart dans un
seul document — et la note dit que la comparaison n'a pas eu lieu.

### La carte de chaleur

On saisit une **cible**, une **tolérance** et une **fréquence centrale** —
c'est à celle-ci que l'impédance est donnée et la carte peinte :

- **bleu** — dans la tolérance ;
- **rouge** — trop élevé ;
- **vert** — trop faible.

**Le vert ne veut pas dire « bon »** mais « trop bas ». La légende du panneau
le redit en toutes lettres. La clarté porte l'écart — pâle au bord de la
bande, pleine une tolérance plus loin — et la valeur s'écrit dans un cartouche,
une étiquette par impédance distincte.

Le halo coloré est plus large que la piste : la mise en évidence du net peint
déjà le cuivre en blanc à 85 % (`peindreNet`), et un trait coloré à la seule
largeur du cuivre y disparaissait.

### Ce que ça vaut

Ce n'est pas la formule de la fiche de ligne, c'est un calcul de champ sur la
section — et il traite des cas que la formule ne traite pas, à commencer par
la **triplaque décentrée**, que la formule IPC-2141A suppose centrée (la fiche
de ligne lui demande alors Z₀, voir « Limites connues » plus bas). Vérifié contre étalons extérieurs
(`../rust/ligne_mom/tests/banc`) : **0,42 %** d'écart
au pire contre Hammerstad-Jensen sur le microruban, **0,30 %** contre la
solution exacte en intégrales elliptiques sur la triplaque. La géométrie qui
mesure la masse coplanaire sur le cuivre lu a son propre banc,
`test/harness-sim.js`, qui tourne sous Node sans navigateur — il
couvre aussi l'extraction du cuivre pour la CHUTE CONTINUE : les polygones
envoyés au solveur, les tubes métallisés qui font changer de couche, et
l'invariant qui compte, « aucune couche de cuivre sans chemin vertical » —
ainsi que la SÉLECTION À PLUSIEURS MORCEAUX et son découpage en lots : ce qui se
touche reste ensemble, ce qui ne se touche pas part séparément, la même piste
prise deux fois ne part qu'une fois, et un seul morceau désigné rend le
document exact d'avant.

Ce qu'il ne voit pas : une suite de sections uniformes, rien d'autre — ni les
coudes, ni les transitions de perçage, ni le rayonnement. Le calcul est
quasi-statique, la dispersion venant du modèle de Getsinger. Le panneau le dit
sous chaque résultat.

Le panneau donne aussi le bilan de la liaison, les **paramètres S** obtenus en
mettant les tronçons bout à bout, et trois exports : `.csv`, `.s2p` et `.json`.

### L'unité des fréquences se choisit dans une liste

Les trois champs de fréquence — `f₀`, début et fin de bande — partagent une
**liste déroulante** Hz / kHz / MHz / GHz. Elle n'existe pas par confort :
écrire `868` dans un champ étiqueté GHz est une faute qui ne se voit pas. Elle
ne produit ni refus ni champ vide, seulement une bande trois cents fois trop
haute que le serveur ramène au bord de la sienne — avec des **pertes fausses
d'un facteur trois** et le repère `f₀` posé ailleurs qu'où on le croit sur la
courbe S. L'impédance et le retard, eux, restent justes : ils ne dépendent
presque pas de la fréquence.

Deux règles, et ce sont elles qui font le travail :

- **changer d'unité convertit, ça ne réinterprète pas.** `868` en MHz devient
  `0,868` en GHz, jamais `868` GHz. La valeur physique ne bouge pas, donc aucun
  résultat déjà calculé n'est effacé au passage — on peut choisir son unité
  après avoir tapé ;
- **une seule liste pour les trois champs.** Trois listes séparées
  permettraient d'écrire la bande en mégahertz et sa fréquence centrale en
  gigahertz, ce qui est exactement l'erreur qu'on cherche à rendre impossible.

Et si `f₀` tombe malgré tout hors de la bande, le panneau le dit **pendant la
saisie**. Le serveur le signalait déjà, mais dans les avertissements du
résultat : après coup, sous un chiffre déjà lu.

### La section résolue est écrite sous la fiche

Une ligne, avant les notes, qui dit sur QUOI l'impédance a été obtenue :

```
Section Conductor-4 — microruban : plan Conductor-3, h 0,380 mm, εr 4,44,
tan δ 0,0200, cuivre 35 µm, piste 0,520 mm → ε_eff 3,080.
Cuivre, h, εr du fichier ; tan δ supposé (0,02 faute de Df dans le fichier).
Le masque de soudure n'est pas dans l'empilage : sur une couche extérieure
il fait baisser Z₀ de deux à trois pour cent, non comptés ici.
```

Elle n'y était pas, et c'était le trou : la fiche montrait un chiffre sans
montrer ses entrées. Or **c'est là que se trouve la cause** quand le calcul ne
tombe pas sur la carte réelle — le solveur, lui, est vérifié à 0,25 % contre la
transformation conforme. Retrouver la hauteur au plan demandait d'inverser le
résultat.

Une ligne **par section distincte**, pas par tronçon : une piste découpée en
trois plages d'écart a la même section verticale, seuls ses bords changent. La
provenance de chaque cote vient de l'outil, pas du serveur — lui seul sait si
une épaisseur a été lue, saisie ou remplacée par un repli. Les mêmes colonnes
sont dans le `.csv` : `plan_reference`, `h_mm`, `er`, `tan_delta`, `cuivre_mm`,
`couverture_mm`.

### Les deux ports se déduisent, et ils se nomment

Personne ne place de port, et c'est voulu : le modèle est une **chaîne** de
lignes uniformes, elle a exactement deux bouts, il n'y a rien à choisir. Le
port 1 est le départ du premier tronçon envoyé, le port 2 l'arrivée du
dernier, tous deux ramenés à l'impédance du champ *« Réf. »*.

La fiche les **nomme** quand l'outil sait ce qu'il y a là :

```
Ports déduits, non placés : 1 au départ du premier tronçon, sur la pastille
J1.1 (12,40 ; 8,15), 2 à l'arrivée du dernier, sur la pastille U3.7
(23,09 ; 8,15), tous deux sur 50 Ω.
```

Les coordonnées restent — elles départagent deux pastilles du même repère —
mais elles ne sont plus la seule chose écrite : *« port 1 sur J1.1 »* se
vérifie sans quitter la fiche, un couple de nombres oblige à aller regarder la
carte, et c'est cette vérification-là qu'on saute. L'adaptateur répond par
`bout(pt, obj)` ; celui qui ne sait pas répondre rend une chaîne vide, et on
retombe sur les coordonnées seules. On ne prend que la pastille **la plus
proche**, et rien du tout au-delà de son rayon : un nom faux serait pire qu'une
coordonnée nue.

Nommer la pastille et dire qu'elle n'est pas modélisée n'est pas une
contradiction, c'est le point entier — **le port est posé là où elle est, et
son cuivre à elle ne compte pas**. Ni pastille, ni via, ni connecteur, ni
longueur d'accès à retrancher : S₁₁ est la réflexion du cuivre nu, et il est
donc nécessairement meilleur qu'une mesure au VNA sur la vraie carte.

### La masse coplanaire : ce qu'il faut lui dire

Le cuivre qui borde une piste **sur sa propre couche** fait tomber son impédance
de vingt pour cent et davantage. Cet outil doit le MESURER — il lit une carte
livrée, il ne connaît pas la règle d'isolation qui a creusé le plan — et il a
donc trois questions à trancher que le fichier ne tranche pas.

**Quel net est la masse ?** Un fichier IPC-2581 ne le déclare pas. La barre
**« Masse »**, en tête du panneau, porte une pastille par net candidat, et la
proposition est *devinée* sur trois indices : le nom (`GND`, `AGND`, `VSS`…),
la part de la carte que son cuivre plein couvre, et son nombre de perçages.
Aucune masse nommée ? Le plus gros plan est proposé faute de mieux — un net qui
couvre 40 % de la carte est un plan, quel que soit son nom, et c'est déjà le
parti pris de `ltEstPlan()` pour l'empilage.

Deviner, c'est se tromper parfois : d'où les pastilles. Ce qu'on décoche cesse
de compter comme plan de retour, et ressort en **note de couplage** avec son
écart et la longueur sur laquelle il longe la piste — un îlot d'un autre signal
n'est pas une masse, mais le taire remplacerait une erreur par un silence.
Aucune masse retenue, et le panneau le dit : toute piste noyée dans un plan
arrosé ressortirait en microruban, soit vingt pour cent trop haut.

**De quel côté, et sur quelle longueur ?** L'axe est échantillonné tous les
quarts de millimètre, et les **deux côtés sont mesurés séparément** — le signe
du produit vectoriel de la tangente par le vecteur qui va au cuivre trouvé
donne le côté. Une piste qui longe une découpe d'un côté et du plan serré de
l'autre part donc avec un écart d'un côté et rien de l'autre. Puis les
échantillons se regroupent en plages homogènes, et chaque plage devient un
tronçon avec sa propre impédance.

Le cuivre qui se trouve **devant** la piste plutôt qu'à côté est écarté : c'est
ce qui referme le couloir du plan au bout d'une piste, et le compter donnait un
écart coplanaire fantôme à chaque extrémité.

**Ce cuivre est-il vraiment à la masse ?** Le solveur le tient à zéro volt ; sur
une carte, il ne l'est qu'autant que des vias le ramènent au plan d'en face. Le
panneau mesure le plus grand espacement entre deux coutures consécutives, par
côté, dans un couloir de 2 mm, et le compare à λ/20 et λ/10 dans le stratifié
**en haut de la bande analysée**. Trois verdicts — serrée, limite, trop lâche —
et un quatrième dit en toutes lettres quand aucun via de masse ne borde la
piste. Ce n'est pas une modélisation, c'est un contrôle : ses limites sont dans
`../docs/HISTORIQUE_DEVELOPPEMENT.md`, section *« Ce que la masse coplanaire suppose »*. La principale
ici : ce contrôle ne regarde pas la plage de couches d'un perçage, même déclarée,
donc un via borgne qui n'atteint pas le plan de référence compte quand même comme
une couture.

## Dossier mécanique

Le bouton **Dossier méca** ouvre le même dossier que l'éditeur PCB : le plan
mécanique en PDF, le JSON pour une IA et la carte en 3D avec ses composants
dessus et dessous en STEP (`<carte>-MECA.step`), dans
`<carte>-MECA.zip` (voir « Dossier mécanique » dans `editeur-pcb/README.md`).
La fenêtre montre la feuille et le tableau des composants : hauteur (saisie,
sinon celle du fichier, sinon celle de la LIB servie par `/api/lib/composants`)
et case d'ouverture. Les réglages vont dans le modèle (`meca`), donc dans
« Exporter .json ».

Ce que le fichier doit porter, et ce qui se passe sinon :

- **`<Package height>`** : la hauteur. Sans elle, la LIB ou la saisie ; hors
  serveur, la fenêtre le dit.
- **`<Package><Outline>`** : le corps. Sans lui, la boîte des pastilles, et le
  dossier le signale (un connecteur déborde souvent de ses pastilles).
- **Trous NON_PLATED** : les fixations ; ceux qui tombent dans le corps d'un
  composant sont à lui (plots de centrage).

Le calcul et la feuille sont `commun/dossier-meca.js` ; le PDF est celui
des plans de l'éditeur (`editeur-pcb/js/29`, `33`, `34` et la
fonte), chargés tels quels, avec `commun/zip.js` ; le STEP, celui de
`commun/export-step.js`.

## Export STEP

Le bouton **Export STEP…** de la barre, après **Dossier méca**, ouvre la même
fenêtre de cases que l'éditeur PCB (voir « Export STEP pour la mécanique »
dans `editeur-pcb/README.md`) et télécharge `<carte>-3D.step`. Les cases
**Cuivre extérieur** et **Sérigraphie** y sont grisées (« non disponible
ici »), comme **Trous des vias dans la carte** : restent la carte (contour,
découpes et trous) et les composants dessus / dessous. Le modèle 3D d'un composant est cherché dans la LIB par la
Part Name, puis par la référence fabricant ; sans modèle, le composant est sa
boîte extrudée à sa hauteur. La scène vient de `stepSceneIpc`
(`js/08-dossier-meca.js`).

## Animation 3D

Le bouton **🎬 Animation 3D…**, après **Export STEP…**, fait la même vidéo
que l'éditeur PCB (voir « Animation 3D » dans `editeur-pcb/README.md`) :
fenêtre des composants présentés (les 6 plus gros composants actifs cochés
d'office ; le choix vaut pour la séance et le fichier ouvert), puis
`<carte>-ASSEMBLAGE-3D.mp4` ou `.webm` et `<carte>-ASSEMBLAGE-3D.html`.
`js/11-animation-3d.js` relève la carte, en mm (`mdlK`), repère du fichier
comme le dossier méca : contour, trous et composants de `stepSceneIpc` ; le
cuivre des couches dessus et dessous (pistes, arcs coupés en morceaux de
0,5 mm, pastilles des formes de `mdlForme` en polygones, vias, plans en
image) ; la sérigraphie (couches de genre « serigraphie », face déclarée
par le fichier sinon par le nom : traits, contours, pastilles — pas les
textes, dont le fichier ne donne que la chaîne). Étiquettes : Part Name et
Description de la LIB (Part Name, référence fabricant, puis valeur), sinon
la Part Name et la `DESCRIPTION` du fichier ; nets des pastilles et broches.

## Vue éclatée

Le bouton **🧅 Vue éclatée** ouvre `commun/vue-eclatee.js` (voir « Vue éclatée »
dans `editeur-pcb/README.md`) sur la même scène que l'animation 3D, relevée avec
toutes les couches de cuivre et la portée des perçages (`ipcAnimDonnees(true)`).

## Plans, fiche de mesure, règle et classification des nets

- **Plans (Draftsman)** (`js/10-plans.js`) : une seule fenêtre, des cases pour
  les feuilles. Plan de fabrication (contour coté, tableau de perçage, empilage,
  notes types), assemblage face dessus et, s'il y a des composants dessous,
  face dessous, fiche de mesure et retrofit (ces deux-là cochés d'office dès
  qu'ils ont une ligne). Aperçu, puis `<carte>-PLANS.pdf` (texte cherchable, un
  signet par composant). Les composants non montés sont en tirets avec « NM ».
- **Fiche de mesure** (volet de la fenêtre Plans ; `js/09-fiche-mesure.js`,
  `commun/fiche-mesure.js`) : sonde + et sonde − (`U3.12`, `TP2` ou un net),
  type de mesure, valeur attendue, tolérance, échelle des détails, note ; 40
  mesures au plus, 4 par feuille.
- **Retrofit** (volet de la fenêtre Plans, `commun/fiche-mesure.js`) : les
  composants à reprendre (repères saisis, collés en liste ou cliqués), action,
  nouvelle valeur ou MPN, note ; 60 au plus, 6 détails par feuille ; chaque
  composant cerclé sur la carte et relié à sa vue de détail agrandie. Mesures et
  retrofit sont gardés dans le modèle, donc dans « Exporter .json ».
- **Mesurer** (`M`, `04-interaction.js`) : un clic au départ, un à l'arrivée,
  accroche au centre d'une pastille ou d'un perçage, ou au bord affiché le plus
  proche (`bordProche`), au pied de la perpendiculaire s'il est à portée ; la
  mesure n'est pas conservée.
- **Comparer** (`15-comparaison.js`) : une seconde version de la carte, en
  rouge ce qui a disparu, en vert ce qui est nouveau.
- **Classification des nets** (bouton *Nets (PWR/GND/Sig)*, ou *Classifier* du
  panneau Nets) : s'ouvre d'elle-même après l'ouverture d'une carte qui a des
  nets. Chaque choix GND / PWR / Signal (et la nature d'un signal) est pris en
  compte et mémorisé aussitôt, par nom de fichier, dans le navigateur ;
  *Valider* applique en plus les préréglages de simulation (plans de masse SI,
  rail PI, signaux). Le bouton *Passer* ne les applique pas, mais n'annule pas
  les choix déjà faits.
- **Composants non montés** : case de la fiche du composant ; toutes les
  simulations l'ignorent, ses pastilles restent du cuivre. La liste va dans
  `V.modele.nonMontes`, donc dans l'export `.json`.
- **Tactile** : pincement, glisser d'un doigt, et roulette « Carte » (Recadrer,
  Zoom +, Zoom −, Dessous). Pas d'équivalent à `Ctrl`+clic ni à `Maj`+clic.

## La carte dans le projet

Un projet est un dossier, et ce dossier porte le schéma, le circuit imprimé et
— depuis cet outil — la carte du fabricant :

```
carte PIR/
    projet.cao.json
    carte PIR-SCH.json
    carte PIR-PCB.json
    carte PIR-IPC.json     <- ce que cette page a lu
```

Ce troisième document n'a rien d'obligatoire : un projet sans lui est un projet
normal, et l'accueil l'annonce simplement absent. Mais quand un dossier est
rattaché, « Exporter .json » y range la carte au lieu de la télécharger, et la
page la rouvre en arrivant — comme les deux éditeurs rouvrent le leur. Ce qui
est déjà ouvert l'emporte : une carte reprise de la session n'est jamais
effacée par celle du disque.

Sans dossier de projet, rien ne change : le fichier se télécharge, sous le nom
du projet s'il y en a un (« carte PIR-IPC.json »), sous celui du fichier lu
sinon.

Un modèle traduit pèse lourd — 8 Mo pour une 4 couches de taille moyenne. La
voie serveur plafonne à 16 Mo (`MAX_PROJET`, `web_cao`) : au-delà,
l'écriture est refusée et le téléchargement prend le relais, en le disant.

## Banc d'essai

```bash
cargo test -p outils --test banc_essai      # la chaîne lue d'ici ; les essais du lecteur sont dans la caisse ipc2581 (web_suite)
node visionneuse-ipc2581/test/harness-sim.js
```

Les essais du lecteur ne sont pas en JavaScript, et pour la raison qui fait exister la
route `/api/ipc2581` : ce qui se teste là ne tourne pas dans le navigateur.
Ils portent sur le parseur et le modèle JSON — empilage et permittivités, contour,
largeurs de piste dans les deux écritures, pastilles, perçages, vias,
composants et boîtiers, index des couches et des nets, archive `.zip`, et les
refus (fichier vide, XML tronqué, archive illisible, archive sans IPC-2581).

Ils portent leur propre carte d'essai : deux couches, une
piste coudée de 20 + 10 mm, un via là où elle s'arrête, un Dk de 4,37 rangé
dans une `<Spec>`. Un IPC-2581 réel pèse une dizaine de mégaoctets et n'a pas
sa place dans l'historique ; une carte dont chaque valeur se vérifie à la main
prouve davantage. Le contre-perçage a la sienne, à côté du banc
([test/carte-contre-percage.xml](test/carte-contre-percage.xml), quatre
couches, un via à la manière de KiCad, un via repassé par un foret à part, un
foret sans via) : les essais du lecteur la lisent, et `harness-sim.js` vérifie ce qui
part au serveur. C'est la carte d'essai qui a montré que le lien composant → empreinte
suivait `part` au lieu de `packageRef` — sur la carte de référence, 282
composants sur 285 ressortaient sans empreinte, donc sans broches, et la fiche
d'un boîtier annonçait « 0 broche ».

## Limites connues

**Le contour d'un boîtier n'est dessiné que si le fichier le donne.** IPC-2581
décrit les broches d'une empreinte ; la silhouette (`<Package><Outline>`) est
facultative. Quand elle est là, l'écran la trace, et la boîte du composant
(cadrage, survol, sélection) la couvre. Sinon le cadre est celui de ses
pastilles, un peu élargi et **en tirets** : une estimation, qui se lit comme
telle — un connecteur dont toutes les broches sont sur une rangée apparaît alors
comme une bande.

**Hauteur des textes.** Un texte est dessiné à la hauteur de sa `<BoundingBox>`,
à défaut de son `fontSize` ; un fichier qui ne donne ni l'une ni l'autre reçoit
une hauteur de référence (1,2 mm). La police est celle de l'écran, pas celle du
fichier : la largeur d'un texte peut différer de sa boîte.

**Les couches d'une pastille sont celles de son padstack**, telles que le
fichier les nomme — le côté du composant n'est pas utilisé pour les deviner. Un
fichier qui décrit un boîtier du dessous avec un padstack ne mentionnant que
`TOP` verra donc ses pastilles sur le dessus. C'est ce que dit le fichier.

**Formes et placements venus d'autres outils (parseur 1.84).** Toutes les
formes standard de la révision C sont lues, et le `<Location>` / `<Xform>` d'un
`<Features>` place ce qu'il contient, comme le veut la norme. Trois lectures
restent à confirmer sur un fichier réel : l'`Octagon` (`length` lu d'un sommet
à l'opposé), un `Thermal` non rond (dessiné rond) et le pas des anneaux d'un
`Moire`. Le bout carré ou nu d'une piste (`lineEnd`) se voit à l'écran ; les
simulations le prennent rond. La polarité négative d'une couche
(`polarity="NEGATIVE"`) n'est pas lue.

**Une triplaque décentrée passe au solveur.** La formule IPC-2141A de la
triplaque ne connaît que l'écart entre les deux plans, pas la position de la
piste entre eux : sur un empilage 4 couches courant — âme épaisse d'un côté,
préimprégné mince de l'autre — elle sort nettement au-dessus de la réalité. Dès
que les deux hauteurs s'écartent de plus de 40 %, la fiche demande donc Z₀ au
solveur de section (`ligne_mom`, par `/api/simulation`, comme le panneau
« Simulation EM… ») avec sa permittivité effective, et les affiche à la place,
la formule entre parenthèses ; le retard, la capacité et l'inductance en sont
refaits (t_pd = ℓ·√εeff / c, C = t_pd / Z₀, L = t_pd·Z₀). Sans serveur, la
formule reste seule, avec sa note.

**Une couche est un conducteur si le fichier le déclare** (`layerFunction`), et
un plan de référence s'il annonce `PLANE`, `POWER` ou `GROUND`. À défaut, c'est
le cuivre réellement posé qui tranche : une zone pleine couvrant au moins 40 %
de la carte est tenue pour un plan. Un fichier sans `layerFunction` et sans
zone pleine n'a donc pas de plan, et la fiche affiche « aucun plan » plutôt
qu'une impédance inventée.

**La permittivité vient du fichier quand il la donne.** Elle ne vit jamais sur
la couche d'empilage elle-même : IPC-2581 la range dans une `<Spec>` que la
couche désigne par un `<SpecRef>`, sous `<Content>` ou sous
`<Ecad><CadHeader>`, et sous deux écritures — l'attribut direct, ou la forme
`type` + `<Property>` :

```xml
<Spec name="DielectricLayer-1-2_Dielectric">
 <Dielectric type="DIELECTRIC_CONSTANT">
  <Property value="4.37"/>
```

Le parseur lit les deux emplacements et les deux écritures depuis la version
1.70 — avant, un fichier parfaitement renseigné ressortait sans le moindre Dk.
Reste que tous les outils n'écrivent pas ces spécifications : c'est à cela que
sert la saisie du panneau « La carte ».

L'ancienne ligne de commande du parseur (qui listait l'empilage lu, couche par couche) n'a pas
d'équivalent : ce qu'un fichier donne se lit dans le panneau « La carte » de la page.

**Un plan de référence peut n'être déclaré nulle part.** Beaucoup de fichiers
annoncent toutes leurs couches de cuivre en `SIGNAL`, y compris celles qui
portent un plan de masse. C'est alors le cuivre posé qui tranche, et la fiche
d'une piste écrit le taux de couverture à côté du nom du plan — « Conductor-2
(80 % de cuivre) » — pour qu'on puisse juger de l'assimilation.

**Les plans d'une même couche sont remplis contour par contour** (règle du
pair-impair à l'intérieur de chacun), ce qui est exact pour un plan et ses
découpes. Deux plans qui se chevauchent sur la même couche — cas rare et déjà
douteux dans le fichier — s'additionnent : leur intersection reste du cuivre.

**Le contre-perçage n'est lu que sous deux formes**, celles décrites plus haut :
la `<Spec><Backdrill>` d'IPC-2581 (forme vérifiée sur le code de l'export de
KiCad, pas sur le texte de la norme, que nous n'avons pas pu consulter), et
le foret posé sur un calque de perçage à part. Un export qui n'écrirait la
passe que dans le nom d'un calque n'est pas lu — rien n'est deviné d'après
un nom. L'option « Portée percée de tous les vias déclarés » (voir *Les modèles
de simulation de la carte*) est **cochée par défaut** : elle envoie la portée de
tout via dont le fichier la déclare, et seulement alors. Décochée, seule la
simulation d'un via **déclaré** contre-percé reçoit sa portée percée ; les autres
vias partent sans elle, et leur moignon reste « inconnu » côté serveur.
