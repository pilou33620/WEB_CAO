# WEB_CAO

**Suite de CAO électronique en HTML5 / JavaScript, 100 % locale, sans compilation ni dépendance côté navigateur.**

Du schéma au dossier de fabrication : saisie multi-feuilles, routage *Push & Shove*, bibliothèque de composants, inspection de fichiers IPC-2581 et simulation d'intégrité du signal et de l'alimentation (SI / PI / RF). Claude Code, par le serveur MCP de web_suite, lit vos datasheets et propose les réglages de simulation, valeur par valeur.

Les éditeurs s'ouvrent par simple double-clic dans le navigateur, sans `npm install` ni serveur. Ce qui passe par le serveur (simulations, LIB, visionneuse IPC-2581, recherche de composants) demande la page ouverte à l'adresse qu'affiche `web_cao` : il n'admet que sa propre origine, une page en `file://` ne peut pas l'appeler.

<p align="center">
  <img src="screen/schematique-carte-usb.svg" width="800" alt="Animation : saisie du schéma d'une carte USB dans l'Éditeur Schématique, puis envoi de la netlist à l'Éditeur PCB">
</p>
<p align="center">
  <img src="screen/pcb-4-couches.svg" width="800" alt="Animation : la même carte USB routée en 4 couches dans l'Éditeur PCB, paire USB 90 Ω appariée, DRC sans erreur">
</p>
<p align="center"><sub>Une carte USB du schéma au PCB 4 couches · versions GIF : <a href="screen/schematique-carte-usb.gif">schéma</a>, <a href="screen/pcb-4-couches.gif">PCB</a></sub></p>

---

## ⚡ Démarrage rapide

**Sans rien installer** : ouvrez `index.html` dans un navigateur récent. Schéma, routage et exports de fabrication fonctionnent tels quels. Chaque outil s'ouvre dans un nouvel onglet : l'accueil reste ouvert.

**Avec le serveur local** (recommandé ; un exécutable, `web_cao`, sans rien d'autre à installer) : il ajoute la recherche de composants en ligne, le parseur IPC-2581, les solveurs de simulation, les dossiers de projet sur disque et la bibliothèque centrale.

```bash
./demarrer_WEB_CAO.sh        # Windows : demarrer_WEB_CAO.cmd
```

Le navigateur s'ouvre à la bonne adresse. Sous Windows, un double-clic sur `demarrer_WEB_CAO.cmd` suffit. Le lanceur met l'exécutable dans `bin/` : compilé sur place si `cargo` est installé, téléchargé sinon depuis la publication « binaires » du dépôt GitHub. Au démarrage, le serveur se met à jour depuis GitHub quand `git` est présent et que le dossier est un dépôt (mise à jour `--ff-only` ; hors ligne, il démarre quand même ; `--sans-maj` pour s'en passer).

## 📦 Installation

Ouvrir `index.html` sans serveur ne demande rien. Le serveur est un exécutable (`bin/web_cao`), que `demarrer_WEB_CAO` télécharge ou compile (`cargo`, s'il est installé) ; `git` et `openssl` sont facultatifs (mises à jour, HTTPS).

| Système | Installer | Lancer |
| :--- | :--- | :--- |
| **Raspberry Pi, Debian** | `sudo apt install git curl` puis `git clone https://github.com/pilou33620/WEB_CAO.git` | `./demarrer_WEB_CAO.sh` |
| **Windows** | Git, puis `git clone https://github.com/pilou33620/WEB_CAO.git` | double-clic sur `demarrer_WEB_CAO.cmd` (mode local) ; `bin\web_cao.exe` dans un terminal pour le réseau |

**Sans git ni cargo** : l'archive de production `web_cao-prod-<système>` (`.tar.gz` ; `.zip` sous Windows) de la [publication « binaires »](https://github.com/pilou33620/WEB_CAO/releases/tag/binaires) contient l'exécutable, les scripts de démarrage et les pages (outils, manuel, règles des fabricants), sans les sources. Décompressez-la, puis lancez `demarrer_WEB_CAO` comme ci-dessus. Elle ne se met pas à jour seule : pour changer de version, reprenez l'archive (en gardant vos dossiers `projets/`, `LIB/` et `profils/`).

## 💻 Sur quels appareils ?

WEB_CAO tourne dans n'importe quel navigateur récent ; seul le serveur demande un poste où tourne l'exécutable `web_cao` (Linux, Raspberry Pi, macOS, Windows).

| Appareil | Comment l'utiliser |
| :--- | :--- |
| **Ordinateur** (Windows, macOS, Linux) | Navigateur seul, ou serveur local sur la même machine : c'est le mode complet. |
| **Tablette, téléphone, écran tactile** | Ouvrir l'adresse affichée par un serveur lancé ailleurs sur le réseau. L'iPad et l'iPhone restent des clients : ils ouvrent l'adresse d'un serveur. Activez le **mode tactile** depuis l'accueil. |
| **Raspberry Pi, serveur sans écran** | Le serveur reconnaît le Raspberry Pi (ou un Linux sans affichage) et n'ouvre pas de navigateur ; on s'y connecte depuis un autre appareil du réseau (`--navigateur` force l'ouverture). |

**Mode tactile** : pincement pour zoomer, deux doigts pour se déplacer, stylet reconnu (la paume est ignorée). Un appui long ouvre une **roulette de commandes** adaptée à ce qui est touché (composant, piste, vide…), personnalisable et gardée dans le profil ; le bouton **Roulette**, à côté de **Tactile**, l'ouvre aussi sans appui long, même à la souris.

## 📱 Utiliser depuis un autre appareil

Lancez le serveur depuis un terminal, sans `--local` : il affiche l'adresse Réseau du poste (ligne `adresse`, et ligne `tailscale` si Tailscale est actif). Ouvrez-la dans le navigateur de l'autre appareil, sur le même réseau.

Depuis un autre appareil, la page demande une fois un **code d'appairage** à 6 chiffres, affiché dans la console du serveur (ou dans les logs de WEB_CAO, dans WEB·SUITE). L'appareil s'en souvient ensuite, pour tous les web tools de ce poste (caisse `web_tools_commun` de web_suite, commune aux web tools) ; la machine elle-même n'en a jamais besoin.

En mode réseau, la connexion est **chiffrée (HTTPS)** quand la commande `openssl` est présente sur le poste (Raspberry Pi, Linux, macOS ; sous Windows, celle de Git) : une autorité propre au poste, créée une fois dans `~/.web_tools/tls/`, signe le certificat du serveur. Chaque appareil l'installe une fois, depuis le lien de la page du code (`/appairage/ca.pem`) ; sur iPad : Réglages › Profil téléchargé › Installer, puis Général › Informations › Réglages des certificats › activer. Comparer son empreinte SHA-256 avec celle du terminal. Sans `openssl` (ou avec `WEB_TOOLS_HTTP=1`), tout reste en HTTP et le terminal le dit.

> [!NOTE]
> Lancé **depuis un terminal**, le serveur écoute sur tout le réseau. Par prudence (pas de mot de passe), les dossiers de projet y sont alors refusés et la bibliothèque passe en lecture seule, sauf avec `--projets-reseau` sur un réseau de confiance. Lancé par double-clic ou avec `--local`, il n'écoute que la machine elle-même et tout est permis.

> [!WARNING]
> **Derrière un relais** (Web Launcher de WEB·SUITE, Caddy, Tailscale Funnel…), le relais se connecte par la boucle locale : pour WEB_CAO, chacun de ses visiteurs est « ce poste », sans code d'appairage et avec les droits du poste. **C'est au relais d'authentifier chaque visiteur avant de transmettre** ; WEB_CAO ne lit pas `X-Forwarded-For`. Ne placez jamais WEB_CAO derrière un relais ouvert sans connexion. Lancé avec `--local`, il n'est joignable que par le relais.

---

## 🛠️ Les outils

| Outil | Rôle | Serveur | Guide |
| :--- | :--- | :---: | :--- |
| **Éditeur Schématique** | Multi-feuilles, bus et hiérarchie, netlist et BOM enrichies, variantes de montage (composants non montés), reconnaissance de motifs (LDO, buck, I2C/SPI/UART…), contraintes de nets pour le PCB | Non | [Guide](editeur-schematique/README.md) |
| **Éditeur PCB** | Routage *Push & Shove*, paires différentielles, vias borgnes/enterrés, DRC temps réel, profils fabricants, placement assisté, synchro schéma → PCB, gestionnaire de contraintes, plans de fabrication et d'assemblage (Draftsman) | Non¹ | [Guide](editeur-pcb/README.md) |
| **Gestion LIB** | Catalogue `LIB_composants.csv`, éditeurs d'empreintes et de symboles, modèles SPICE et Touchstone (« 📎 Lier un fichier » dans la fiche d'une référence), import JLCPCB / LCSC | Oui | — |
| **Recherche de composants** | Stocks et prix JLCPCB via [pcbparts.dev](https://pcbparts.dev/), équivalences, empreintes KiCad, datasheets | Oui | [Guide](recherche-composants/README.md) |
| **Visionneuse IPC-2581** | Carte livrée par le fabricant : couches, empilage, nets, mesures et simulation SI/PI | Oui | [Guide](visionneuse-ipc2581/README.md) |

¹ La simulation, elle, passe par le serveur.

**Dossier de fabrication** (`fabrication.zip`) : Gerber RS-274X, Excellon par portée de perçage, IPC-D-356, BOM, positions, Master Drawing PDF et plans PDF ; le bouton « PCBA JLCPCB .zip » produit à part l'archive Gerber, la BOM et le CPL au format JLCPCB.

**Gestionnaire de contraintes** (Outils) : net par net, ce qui est exigé et ce qui est mesuré, en tableur — classe, impédance cible (et la largeur qui la donne sur chaque couche), longueur min / max, vias, couches permises, groupes d'appariement en longueur ou en délai, topologie (point à point, chaîne, étoile, fly-by) et longueurs de moignon (dérivations, points de test, vias), isolation entre classes. Les contraintes de nets et les groupes se saisissent aussi dans le schéma et suivent la carte (export ⇉ PCB, ECO). Les écarts partent au DRC, l'isolation entre classes au routeur, et le serpentin prend sa cible dans les groupes ([guide](editeur-pcb/README.md#gestionnaire-de-contraintes)).

**Plans (Draftsman)** : plan de fabrication coté (carte et tableau de perçage, coupe d'empilage, notes), plans d'assemblage dessus / dessous, nomenclature et, en option, une feuille par couche de cuivre, la fiche de mesure du technicien et le **retrofit** (composants à reprendre, cerclés sur la carte et reliés à leur vue de détail), chacune avec cadre et cartouche. Le PDF **se cherche** : repères, valeurs, références fabricant et noms de nets y sont du vrai texte, posé à l'endroit du composant ou de la broche, avec un signet par composant. La fenêtre de l'éditeur cherche et surligne de la même façon ([guide](editeur-pcb/README.md#plans-de-fabrication-et-dassemblage-draftsman)).

**Entre les outils** : un projet commun sur disque (`projet.cao.json`, documents, `datasheets/`), cross-probing schéma ↔ PCB (touche `L` entre deux onglets), travail en cours qui suit d'un outil à l'autre, profils utilisateur (panneaux, grille, préférences), recherche `Ctrl+F` et mesure `K`.

**Bibliothèque centrale** : un dossier local, réseau ou synchronisé (`--lib` ou page d'accueil). Par défaut `LIB/` à côté de l'outil, sinon `../PROJETS/LIB_CAO` ([WEB_SUITE_PROJETS](https://github.com/pilou33620/WEB_SUITE_PROJETS), dépôt privé : le poste doit être connecté au compte GitHub, voir WEB·SUITE).

---

## 📡 Simulation SI / PI

Le bouton **« Simulation EM… »** de l'Éditeur PCB et de la Visionneuse ouvre un panneau unique ; les résultats sont peints sur la carte.

| Famille | Analyses |
| :--- | :--- |
| **Signal (SI)** | Impédance Z₀ (méthode des moments 2D), Z différentielle et paramètres S, crosstalk niveau 2 (k_total, NEXT/FEXT normalisés, statut vert/orange/rouge, par piste ou sur toute la carte), chemin de retour, *setup & hold* d'un bus synchrone, **diagramme de l'œil** (PRBS et pire cas) avec les gabarits USB, PCIe, HDMI, LVDS, MIPI, SATA, SGMII, SPI, QSPI, SD et eMMC |
| **Alimentation (PI)** | Chute DC et échauffement, impédance du PDN Z(ω) avec condensateurs réels et résonances de cavité |
| **RF** | S₂₁ d'un réseau d'adaptation entre ports d'impédance complexe, abaque de Smith, « et si » par composant |
| **Audit** | Vérification de toute la carte, tous les nets, règle par règle ([mode d'emploi](docs/verification-carte.md)) |

Physique, équations et étalons de validation : [Guide Simulation EM](docs/simulation-em.md).

## 🤖 Claude, par le MCP de web_suite

L'ancien assistant IA intégré est retiré. **Claude Code** pilote les pages ouvertes par le serveur MCP de [web_suite](https://github.com/pilou33620/web_suite) : il lit le schéma, la carte, les simulations et la bibliothèque, lance les calculs, et ne fait que ce que vous pouvez faire à l'interface : chaque geste (clic, saisie, touche, souris) ou lot de routage et de dessin du schéma est une **carte** du panneau « Claude ». Rien ne change avant votre clic, sauf si vous allumez l'interrupteur « Appliquer directement » de l'onglet, utile pour enchaîner. Un lot appliqué est une seule étape `Ctrl+Z`. Mode d'emploi et liste des outils : `docs/manuel/11-claude-mcp.md` ; installation du serveur MCP : `lanceur/docs/DETAILS.md` de web_suite.

**Lui écrire depuis la page**, sur n'importe quel appareil (iPad compris) : le panneau « Claude » a une zone « Demander à Claude ». Si l'outil a été lancé par WEB·SUITE, la demande part à Claude Code du poste qui fait tourner les outils (Pi ou PC), limité au MCP web_suite ; sa réponse s'affiche dans le panneau. On peut y joindre images, captures, PDF et fichiers texte (« Joindre », coller, glisser-déposer, « Vue »), choisir le modèle (Opus, Sonnet, Haiku), et une ligne d'état dit à l'ouverture si Claude Code est prêt. Il suffit que Claude Code y soit installé et connecté une fois (`lanceur/docs/SPEC-claude-pages.md` de web_suite).

---

## 🖥️ Options du serveur

<details>
<summary><code>demarrer_WEB_CAO [options]</code></summary>

| Option | Effet |
| :--- | :--- |
| `--port N` | Port d'écoute (défaut 8000, repli automatique sur les 20 ports suivants, puis choix du système ; `0` = au choix du système) |
| `--local` | N'écoute que la machine elle-même : projets et écriture de la LIB autorisés |
| `--host ADR` | Adresse d'écoute explicite |
| `--navigateur` / `--sans-navigateur` | Force l'ouverture ou non du navigateur |
| `--sans-pause` | Rend la main sans attendre Entrée (Windows) |
| `--sans-maj` | Pas de mise à jour depuis GitHub |
| `--projets DIR` | Racine(s) des dossiers de projet, répétable (défaut : `projets/` à côté de `index.html`) ; hors WEB·SUITE et en écoute locale, un chemin complet saisi à la main reste accepté |
| `--projets-reseau` | En écoute réseau, ouvre quand même les projets et l'écriture dans la LIB (réseau de confiance uniquement) |
| `--lib DIR` | Dossier de la bibliothèque centrale, pour ce lancement seulement (le choix fait depuis l'accueil, lui, est mémorisé dans `config_lib.json`) |

Lancé par [WEB·SUITE](https://github.com/pilou33620/WEB_SUITE), WEB_CAO n'enregistre que dans le dossier du projet, sous `PROJETS/CAO`, et sépare deux gestes :

- **Enregistrer** (`Ctrl+S`, menu Fichier ou roulette tactile) et **Exporter vers le PCB** (bouton **⇉ PCB** du schéma) écrivent **en local**, sans rien envoyer sur GitHub. L'export écrit le schéma, ouvre l'Éditeur PCB, y applique la netlist (empreintes nouvelles, boîtiers changés, valeurs, nets ; placement et routage gardés) et écrit la carte : de quoi faire une retouche de dernière minute sans commit ;
- **☁ Sauvegarder le projet → GitHub** (`Ctrl+Maj+S`, menu Fichier) enregistre le document ouvert puis le lanceur envoie tout le projet sur GitHub en un seul commit (commit + push).

La visionneuse IPC-2581 enregistre sa carte puis l'envoie directement. La Gestion LIB fait de même avec `PROJETS/LIB_CAO` : chaque enregistrement (catalogue, empreinte, symbole) part sur GitHub, et la LIB ne se déplace plus depuis l'accueil. Pas de téléchargement, ni de dossier pris ailleurs : sans projet ouvert, l'éditeur demande dans quel projet ranger le document (existant ou nouveau). Cela vaut sur le PC du lanceur comme depuis une tablette reliée à un Raspberry Pi (voir le README de WEB·SUITE pour le jeton du mode réseau).

</details>

## 🔄 Mises à jour

Au démarrage, quand `git` est présent et que le dossier est un dépôt, `web_cao` interroge GitHub (`git fetch`, 10 s au plus). S'il y a du nouveau, il applique `git pull --ff-only` puis redémarre seul avec les mêmes options ; un historique réécrit ou divergent est refusé, jamais fusionné. Des fichiers suivis modifiés sur le poste passent par `git stash` le temps du pull, puis reviennent ; en cas de conflit, ils restent dans la réserve et le terminal le dit. Hors ligne ou sur un échec, l'outil démarre avec sa version actuelle. `--sans-maj` coupe cette vérification : le lanceur WEB·SUITE, qui cherche lui-même les mises à jour, la passe aux outils déjà vérifiés.

## 🗄️ Où vivent les données

| Données | Emplacement |
| :--- | :--- |
| **Projets** | `projets/` à côté de `index.html`, ou les racines de `--projets` ; lancé par WEB·SUITE, `PROJETS/CAO`. Un dossier par projet : `projet.cao.json`, documents (`-SCH.json`, `-PCB.json`, `-IPC.json`), brouillons de la sauvegarde automatique, `datasheets/` |
| **Bibliothèque** | `LIB/` à côté de l'outil, sinon `../PROJETS/LIB_CAO`, ou le dossier de `--lib` ; le choix fait depuis l'accueil est gardé dans `config_lib.json` |
| **Profils** | `profils/<nom>.json`, avec une copie dans le stockage local du navigateur ([détails](profils/LISEZ-MOI.md)) |
| **Appairage et HTTPS** | `~/.web_tools/` (`jeton-reseau.txt`, `tls/`), communs aux web tools du poste |

`LIB/`, `config_lib.json` et `profils/*.json` sont ignorés par git : une mise à jour ne les touche pas.

## 📂 Organisation du dépôt

```
index.html               Accueil : outils, projet, bibliothèque, profil, mode tactile
demarrer_WEB_CAO.sh/.cmd Lance le serveur local (exécutable bin/web_cao, obtenu par scripts/binaires.sh/.cmd)
rust/                    Le serveur (rust/serveur, exécutable web_cao), les solveurs (MoM, diaphonie, DC, RF, œil, vérification de carte), les outils de construction, et leurs bancs d'essai
Cargo.toml               L'espace de travail Rust
editeur-schematique/     editeur-pcb/     gestion-lib/
recherche-composants/    visionneuse-ipc2581/
commun/                  Code partagé : panneaux, projets, profils, tactile, variantes de montage, canal de pilotage, simulation
outils/                  Scripts Node de la LIB (maillages 3D, extraction initiale)
test/                    Banc des maillages 3D
bancs-mesure/            Cartes d'essai à fabriquer et comparaison simulation / mesure (crosstalk)
profils/                 Profils utilisateurs et fabricants
docs/                    Manuel, guides de simulation et historique de développement
screen/                  Captures et animations
```

## 🧪 Tests

Côté navigateur, JavaScript standard, sans dépendance. Côté serveur, Rust (`cargo test --workspace`). Les bancs tournent en CI (`.github/workflows/ci.yml`), sauf `banc_synoptique`, `banc_ruban` et `banc_anim3d_images` de `rust/outils/tests/` (Chromium ; essais marqués « ignored »), `rust/serveur/src/plateforme.rs`, `rust/em/tests/banc/usimmics.rs`, à lancer à la main. Faute de `kicad-cli` sur la machine d'intégration, la relecture des exports KiCad par KiCad lui-même y est sautée (les bancs le disent). `appairage.py` et `pilote.py` se vérifient en les exécutant ; la CI de web_suite passe ces vérifications sur ses originaux et compare les copies.

<details>
<summary>Lancer les bancs en local</summary>

```bash
cargo run -p outils --bin build-monofichier -- editeur-pcb && node editeur-pcb/test/harness.js
node editeur-pcb/test/harness.js paires   # une seule famille d'essais (editeur-pcb/test/essais-*.js)
cargo run -p outils --bin build-monofichier -- editeur-schematique && node editeur-schematique/test/harness.js
cargo test -p outils --test banc_ruban -- --ignored --nocapture   # le ruban des deux éditeurs, dans Chromium s'il est installé
node visionneuse-ipc2581/test/harness-sim.js
node gestion-lib/test/banc-catalogue.js
cargo test --workspace      # solveurs, serveur, outils ; `cargo test -p ligne_mom` pour un seul
cargo test -p outils --test banc_synoptique -- --ignored --nocapture   # (SYNOPTIQUE_CAPTURES=1 : captures) synoptique de chaque schématique de PROJETS/CAO (Chromium)
```

Les bancs lisent la LIB à son emplacement par défaut (`../PROJETS/LIB_CAO`). WEB_SUITE_PROJETS étant privé, l'intégration continue ne l'a pas : sans elle, `rust/serveur/tests/bancs/lib_routes.rs`, `rust/rf_reseau/tests/banc` et `gestion-lib/test/banc-catalogue.js` tournent sur le jeu synthétique versionné `test/fixtures/lib` (composants fabriqués, avec leurs propres valeurs attendues ; avertissement dans le journal). Les valeurs propres aux vrais composants Murata ne s'éprouvent que sur un poste qui a la LIB (clone fait avec votre compte GitHub, ou `WEB_CAO_LIB=<dossier>`), ou avec un secret `PROJETS_TOKEN` (token en lecture seule sur WEB_SUITE_PROJETS) dans l'intégration continue.

</details>

> [!IMPORTANT]
> `dist/` n'est pas versionné. Après une modification de `js/`, régénérez le monofichier de l'éditeur (`cargo run -p outils --bin build-monofichier -- editeur-pcb`, idem pour le schématique) : c'est lui que lisent les bancs `harness.js`, et c'est le fichier autonome qu'on ouvre en double-clic ou qu'on envoie par courriel. `index.html`, lui, ouvre les pages non assemblées, qui chargent `js/` directement.

## 🗺️ Feuille de route

Backlog dans [A-FAIRE.md](docs/A-FAIRE.md) ; limites connues dans chaque guide d'outil.

## 📄 Licence

MIT, voir [LICENSE](LICENSE).
