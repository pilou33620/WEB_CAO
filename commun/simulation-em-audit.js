/* =============================================================================
   commun/simulation-em-audit.js
   Simulation EM — « Audit de la carte » : toute la carte, tous les nets.

   Découpé de commun/simulation-em.js, dont l'en-tête donne la liste des
   fichiers et leur ordre de chargement : scripts globaux, même portée.
   ============================================================================= */
"use strict";

/* ==========================================================================
   VÉRIFICATION DE LA CARTE (famille « Audit de la carte »)
   --------------------------------------------------------------------------
   Toute la carte, tous les nets, sans sélection, jugée par le serveur
   (rust/analyse_carte, route /api/analyse-carte) : les angles des
   pistes, les bouts orphelins et les courts-circuits, l'empilage, puis l'impédance de chaque net,
   le chemin de retour de chaque via, les fentes des plans de référence, les
   vias de couture, la diaphonie, les paires différentielles, le découplage
   et le bord de carte. Les règles électriques se jugent à LA CADENCE de la
   classe du net, avec son front effectif — min(front de sa classe, 10 % de la
   période) —, au genou 0,35 / t_r. Un constat de CARTE (l'empilage) n'a ni
   net ni position : `n` et `x` valent null.

   L'outil décrit sa carte par `carteEntiere()` — ses pistes, ses arcs, SES
   pastilles déjà placées et ses seules couches de cuivre — et le serveur rend
   des constats {regle, severite, x, y, c, n, msg} dans les unités de l'outil.

   Le rapport se lit par règle, puis par net. Deux choses sont rangées à part,
   repliées : le cuivre SANS NET (texte, logos, repères de couche dessinés en
   cuivre : vrai cuivre, mais pas un signal), et les nets classés « Lent » PAR
   DÉFAUT, qu'aucun indice n'a permis de classer — un net rapide mal nommé s'y
   cache, et les règles à venir le jugeraient comme lent sans le dire.
   ========================================================================== */
const SIM_CARTE_ROUTE="/api/analyse-carte";
const SIM_CARTE_FORMAT="cao-analyse-carte-1";   // FORMAT de rust/analyse_carte
const SIM_CARTE={res:null,err:"",occupe:false,actif:-1,unite:1,parDefaut:[],natures:{},
  tout:false,           // tous les constats peints sur la carte, pas seulement le choisi
  /* Les réglages : cadences en Hz, fronts en s (comme `SIM.saisie`), Ω, %.
     Mêmes défauts que le serveur (CADENCES, Z0, BUDGET, TR_CLASSES).
     `unites` ne dit que dans quoi chaque champ s'écrit à l'écran. */
  reglages:{z0:50, zdiff:100,
            /* LA DIAPHONIE, NIVEAU 2 : un front GLOBAL pour toute la carte
               (1 ns) et les seuils DRC en % de l'agresseur — vert, orange,
               rouge. Les mêmes que le panneau Crosstalk. `xt_pertes` : R et
               G au genou du front (n'ôtent que du bruit, coupés d'office) ;
               `xt_somme` : les agresseurs d'une victime en phase (« pire »)
               ou en somme quadratique (« rss »). */
            xt_tr:1e-9, xt_orange:3, xt_rouge:7, xt_pertes:false, xt_somme:"pire",
            tr:{Horloge:2e-9,Rapide:1e-9,RF:1e-10,Analogique:1e-7,Lent:1e-8,"Découpage":5e-9},
            /* La cadence maximale de la classe : sa colonne du rapport s'y
               juge, et son front est borné par 10 % de sa période. */
            cadences:{Horloge:5e7,Rapide:1e8,RF:1e9,Analogique:1e6,Lent:1e7,"Découpage":2e6},
            /* La porteuse des nets RF, en Hz ; 0 : jugés au front RF. */
            porteuse:0,
            /* Z₀ visée par classe, en Ω ; 0 : celle de la carte. Une classe
               qui en reçoit une se juge face à elle (z0_classes). */
            z0c:{Horloge:0,Rapide:0,RF:0,Analogique:0},
            /* Z_diff visée par classe d'interface, en Ω : celle de sa norme.
               Seule une valeur changée part (zdiff_classes) ; sinon le
               serveur prend la même, dans sa table. */
            zdc:{},
            /* Du TEXTE, tel que saisi : « NFC=13,56 MHz ; LORA=868 MHz »,
               « VCC=0,5 ; 3V3=1,2 A ». Lu à l'envoi par simCarteParNet. */
            porteuses:"", courants:""},
  unites:{xt_tr:"ns",
          tr:{Horloge:"ns",Rapide:"ns",RF:"ps",Analogique:"ns",Lent:"ns","Découpage":"ns"},
          cadences:{Horloge:"MHz",Rapide:"MHz",RF:"GHz",Analogique:"MHz",Lent:"MHz","Découpage":"MHz"},
          porteuse:"MHz"}};
/* LES CLASSES D'INTERFACE (commun/classes-interface.js) : une ligne chacune,
   à son front, sa cadence et la Z_diff de sa norme ; Z₀ vide, la norme n'en
   fixe pas. Le serveur ne retient que celles qu'un net de la carte porte. */
for(const k in CLASSES_INTERFACE){
  const i=CLASSES_INTERFACE[k], r=SIM_CARTE.reglages, u=SIM_CARTE.unites;
  r.tr[k]=i.tr; r.cadences[k]=i.cadence; r.z0c[k]=0; r.zdc[k]=i.zdiff;
  u.tr[k]=i.tr<1e-9?"ps":"ns"; u.cadences[k]="MHz";
}
/* L'id d'un champ de classe : « USB HS » porte une espace. */
function simCarteIdClasse(k){return k.replace(/\s/g,"_");}
/* Dans l'ordre du rapport à gravité égale. `unite` : la valeur jugée à
   la cadence de la classe est un rapport à cette longueur (sinon, un pourcentage). */
const SIM_CARTE_REGLES={
  aigu:{titre:"Angles aigus",
        pourquoi:"Le fond du V retient le bain de gravure (acid trap) : cuivre "+
                 "rongé ou résidus au coin."},
  angle_droit:{titre:"Angles droits",
        pourquoi:"Un coude à 90° : les fabricants le tiennent, mais le coin "+
                 "extérieur se grave en arrondi et le coin intérieur garde "+
                 "un peu de bain. Un chanfrein à 45° règle les deux."},
  orphelin:{titre:"Bouts de piste orphelins",
        pourquoi:"Du cuivre qui ne mène nulle part : une piste reliée à rien, "+
                 "un bout libre au départ d'une pastille (antenne), un via d'où "+
                 "rien ne repart, un moignon ou un dépassement après un coin. Sur un net de signal, jugé "+
                 "aussi à sa cadence : son aller-retour 2T_d en % du "+
                 "front."},
  court_circuit:{titre:"Courts-circuits",
        pourquoi:"Une piste qui touche une piste ou une pastille d'un AUTRE "+
                 "net sur la même couche : le cuivre les relie, quoi qu'en dise "+
                 "le schéma. Un pont de nets voulu (NT1, « net tie ») n'est pas "+
                 "un défaut. Le contact d'une piste avec le plan d'un autre net "+
                 "n'est pas contrôlé ici, ni les nets restés non routés."},
  jonction:{titre:"Jonctions",
        pourquoi:"Un T ou une étoile hors pastille : des coins intérieurs à "+
                 "la gravure, et une impédance qui chute au branchement."},
  hors_45:{titre:"Segments hors 45°",
        pourquoi:"Rien d'interdit : souvent la trace d'un sommet tiré à la "+
                 "main ou d'un export. Une ligne par piste."},
  empilage:{titre:"Empilage",
        pourquoi:"L'empilage lui-même : une couche de signal sans plan collé "+
                 "contre elle, deux couches de signal face à face, une "+
                 "alimentation loin de sa masse, un empilage dissymétrique qui "+
                 "voile la carte. Des constats de carte, sans position."},
  retour:{titre:"Chemins de retour",
        pourquoi:"Un via qui change de plan de référence emmène son courant "+
                 "de retour : il lui faut un via de masse (même net) ou un "+
                 "découplage (masse → alimentation) tout près. Jugé par la "+
                 "réflexion |Γ| sur la ligne et par la taille de la boucle "+
                 "face à λ/20, au genou du front, même moteur que l'onglet "+
                 "Current Return Path."},
  fente:{titre:"Fentes et vides des plans",
        pourquoi:"Sous la piste, le plan de référence manque : le retour "+
                 "contourne le vide par ses deux bouts, une self en série "+
                 "(Ott) que le moteur RF chiffre. Jugé par la réflexion |Γ| au "+
                 "genou du front, comme un via ; le dégagement du propre via "+
                 "du net ne compte pas."},
  couture:{titre:"Vias de couture", unite:"λ/20",
        pourquoi:"Deux couches qui portent la même masse forment une cavité ; "+
                 "entre deux vias de couture elle résonne quand l'écart "+
                 "approche λ/2. Le plus grand trou sans via, en pas "+
                 "équivalent, face à λ/20 au genou du front le plus rapide de "+
                 "la carte."},
  impedance:{titre:"Impédance des nets",
        pourquoi:"Chaque section (couche, largeur) résolue par la méthode des "+
                 "moments : Z₀, retard, R, L, C du net. Un tronçon qui "+
                 "s'écarte de la référence — la cible Z₀ pour Horloge, Rapide "+
                 "et RF, l'impédance dominante du net sinon — réfléchit |Γ|, "+
                 "pondéré par 2T_d / t_r quand il est court."},
  diaphonie:{titre:"Diaphonie",
        pourquoi:"Deux pistes voisines de nets différents, au NIVEAU 2 : un "+
                 "échelon unitaire sous le t_r GLOBAL, des lignes adaptées — "+
                 "k_total, NEXT et FEXT en % de l'agresseur, chacun vert, "+
                 "orange ou rouge (3 % et 7 % par défaut). Sur la même couche, section "+
                 "résolue par la méthode des moments à l'écart réel, arcs "+
                 "compris ; entre deux couches voisines sans plan, pistes "+
                 "superposées, par la méthode des images. Et la somme des "+
                 "agresseurs d'une victime, au pire en phase. La victime est "+
                 "le net de la ligne, l'agresseur est nommé."},
  paire:{titre:"Paires différentielles",
        pourquoi:"Z_diff résolue à l'écart réel le long de la paire, masse "+
                 "coplanaire comprise, les morceaux découplés comptés pour "+
                 "2 Z₀, face à la cible — la Z_diff de la norme pour une "+
                 "classe d'interface (USB 90 Ω, Ethernet 100 Ω), celle de la "+
                 "carte sinon ; l'écart de longueur et le plan de "+
                 "référence présent sous une seule moitié, en temps face au "+
                 "front (ils font du mode commun) ; des vias en nombre "+
                 "différent sur P et N."},
  decouplage:{titre:"Découplage", unite:"λ/40",
        pourquoi:"Chaque broche d'alimentation d'un circuit intégré doit "+
                 "trouver un condensateur vers la masse à moins de λ/40, par le "+
                 "CHEMIN RÉEL — les pistes du rail, vias compris —, au genou du "+
                 "front le plus rapide de ses signaux. La boucle (pistes, vias, "+
                 "boîtier) et la valeur du condensateur fixent sa résonance : "+
                 "plus d'une décade sous le genou, il ne découple plus ce "+
                 "circuit."},
  bord:{titre:"Bord de carte", unite:"λ/20",
        pourquoi:"Fabrication : le détourage met à nu le cuivre trop proche du "+
                 "bord. CEM : une piste qui court près du bord y déborde du plan "+
                 "de référence et rayonne, jugée par la longueur exposée face à "+
                 "λ/20 ; une cavité de masse s'y ouvre, et sa clôture de vias se "+
                 "juge au même λ/20. Tout le cuivre y passe : pistes, vias, "+
                 "pastilles, plans, et ce qui est hors du contour. Et la règle des 20 H pour un plan "+
                 "d'alimentation."},
  moignon_via:{titre:"Moignons de vias", unite:"λ/20",
        pourquoi:"Un via percé plus loin que les couches que le signal "+
                 "emprunte laisse pendre un bout ouvert, qui résonne au quart "+
                 "d'onde. Sa longueur face à λ/20 au genou : il résonne alors "+
                 "cinq fois plus haut. Rétroperçage, via borgne ou couches "+
                 "extrêmes y remédient."},
  branche:{titre:"Branches en T",
        pourquoi:"Un net qui se ramifie hors pastille vers une deuxième "+
                 "charge : la dérivation pend comme un moignon, jusqu'à sa charge "+
                 "la plus lointaine, vias traversés compris ; son aller-retour "+
                 "2T_d en % du front. Routez en chaîne, ou terminez."},
  quartz:{titre:"Quartz",
        pourquoi:"Un circuit à gain élevé et à très haute impédance : pistes "+
                 "courtes vers l'oscillateur (10 mm), et rien que la masse "+
                 "dessous et autour."},
  esd:{titre:"Protection ESD des connecteurs",
        pourquoi:"Chaque signal qui sort par un connecteur doit trouver une "+
                 "protection vers la masse (diode, TVS, réseau ESD) à moins de "+
                 "10 mm de la broche ; une LED n'en est pas une. Un connecteur dont aucun signal n'est "+
                 "protégé est sans doute interne : info."},
  courant:{titre:"Courant et largeur des rails",
        pourquoi:"Ce que la piste la plus étroite d'un rail tient à +10 °C "+
                 "(IPC-2221, plus prudente que l'étalement de l'onglet Chute "+
                 "DC). Avec un courant donné, le verdict ; sans, les "+
                 "étranglements. Une dérivation ne porte pas tout le courant du "+
                 "rail : quand le tracé ne dit pas sa part, le constat le dit. La "+
                 "largeur des versements n'est pas jugée."}
};

/* ---------- Ce qui dure d'une vérification à l'autre, dans ce navigateur :
   les réglages et les dérogations d'une carte, et la révision de référence.
   Rien d'autre ne s'y garde, et tout se relit sans : un navigateur privé
   repart de zéro. */
let SIM_CARTE_TRI=null;                  // le tri du rapport, voir simCarteTri
function simCarteStock(cle,val){
  try{
    if(val===undefined)return JSON.parse(localStorage.getItem(cle)||"null");
    if(val===null)localStorage.removeItem(cle);
    else localStorage.setItem(cle,JSON.stringify(val));
  }catch(e){}
  return null;
}
function simCarteNomCarte(){return (SIM_ED&&SIM_ED.carte?SIM_ED.carte():"")||"carte";}
/* LA CLÉ D'UN CONSTAT : règle, net, couche, position au demi-millimètre. Pas
   le message — ses chiffres bougent avec les réglages —, et pas plus fin que
   0,5 mm : d'une révision à l'autre, un constat qui n'a pas bougé doit se
   reconnaître. */
function simCarteCle(k){
  const u=SIM_CARTE.unite||1, q=v=>v==null?"":Math.round(v*u/0.5);
  return [k.regle,k.n==null?"":k.n,k.c,q(k.x),q(k.y)].join("|");
}
const SIM_CARTE_DEROG="cao.carte.derogations.v1.";
const SIM_CARTE_REF="cao.carte.reference.v1";
function simCarteDerogations(){
  const d=simCarteStock(SIM_CARTE_DEROG+simCarteNomCarte());
  return d&&typeof d==="object"?d:{};
}
function simCarteReference(){
  const r=simCarteStock(SIM_CARTE_REF);
  return r&&r.cles&&typeof r.cles==="object"?r:null;
}
/* LES RÉGLAGES D'UNE CARTE, gardés sous son nom : une carte LoRa garde ses
   868 MHz, la carte NFC ouverte ensuite ne les hérite pas. Une carte jamais
   réglée repart des défauts. Fusion clé par clé, au type près : un réglage
   ajouté plus tard prend son défaut sur une carte enregistrée avant lui, et
   une valeur abîmée dans le stockage est ignorée. L'objet `reglages` reste le
   même : seules ses clés changent. */
const SIM_CARTE_REGLAGES="cao.carte.reglages.v1.";
const SIM_CARTE_DEFAUTS=JSON.stringify({reglages:SIM_CARTE.reglages,unites:SIM_CARTE.unites});
function simCarteReglagesCharger(){
  const nom=simCarteNomCarte();
  if(SIM_CARTE.carteReglee===nom)return;
  /* UNE AUTRE CARTE : le rapport de la précédente part avec ses réglages —
     ses constats peints sur la nouvelle carte tomberaient n'importe où. */
  if(SIM_CARTE.carteReglee!==undefined)
    Object.assign(SIM_CARTE,{res:null,err:"",actif:-1,parDefaut:[],natures:{}});
  SIM_CARTE.carteReglee=nom;
  const d=JSON.parse(SIM_CARTE_DEFAUTS), m=simCarteStock(SIM_CARTE_REGLAGES+nom)||{};
  for(const q of ["reglages","unites"])
    for(const k in d[q]){
      const v=(m[q]||{})[k], def=d[q][k];
      if(v!=null&&typeof v===typeof def)
        d[q][k]=typeof def==="object"?Object.assign(def,v):v;
      SIM_CARTE[q][k]=d[q][k];
    }
}
function simCarteReglagesGarder(){
  simCarteStock(SIM_CARTE_REGLAGES+simCarteNomCarte(),
                {reglages:SIM_CARTE.reglages,unites:SIM_CARTE.unites});
}
function simCarteResume(k){
  return ((SIM_CARTE_REGLES[k.regle]||{}).titre||k.regle)+" · "+
         simCarteNomNet(k.n==null?SIM_CARTE_CARTE:String(k.n))+" · "+k.c+" · "+k.msg;
}
/* « NET=valeur ; NET=valeur » -> {NET: valeur dans l'unité de base}. Le
   DERNIER « = » sépare (un nom de net peut en porter), le point-virgule ou la
   fin de ligne séparent les entrées, la virgule reste décimale. L'unité, si
   elle est écrite, se lit dans `unites` ({cle, f}) ; sinon `defaut`. Une
   entrée illisible ou nulle est ignorée, pas refusée : le champ est libre. */
function simCarteParNet(txt,unites,defaut){
  const out={};
  for(const m of String(txt||"").split(/[;\n]/)){
    const i=m.lastIndexOf("="), n=m.slice(0,i).trim();
    const v=/^\s*([0-9]*[.,]?[0-9]+(?:e[-+]?[0-9]+)?)\s*([a-zµ]*)\s*$/i.exec(m.slice(i+1).replace(/(\d)[\s\u00a0\u202f]+(?=\d)/g,"$1"));   // « 1 500 mm » : espaces de milliers
    if(i<1||!n||!v)continue;
    const u=unites.find(x=>x.cle.toLowerCase()===(v[2]||defaut).toLowerCase());
    const x=parseFloat(v[1].replace(",","."));
    if(u&&x>0)out[n]=x*u.f;
  }
  return out;
}
const SIM_CARTE_UNITES_A=[{cle:"A",f:1},{cle:"mA",f:1e-3}];
/* Les courants par rail saisis, en A : le champ `courants` du document. */
function simCarteCourants(){
  return simCarteParNet(SIM_CARTE.reglages.courants,SIM_CARTE_UNITES_A,"A");
}
/* LES COURANTS DE L'ONGLET CHUTE DC, rail par rail : la somme des CHARGES de
   chaque net (une source impose une tension, pas un courant). Ils
   remplacent la saisie de ces rails-là, sans effacer un rail que l'onglet ne
   connaît pas. Rend le nombre de rails repris. */
function simCarteCourantsDC(){
  const somme=simCarteCourants(), vus={};
  for(const b of (SIM_ED&&SIM_ED.dcBornes?SIM_ED.dcBornes():[])||[])
    if(b.role==="charge"&&b.net&&+b.valeur>0){
      if(!vus[b.net]){vus[b.net]=1;somme[b.net]=0;}
      somme[b.net]+=+b.valeur;
    }
  SIM_CARTE.reglages.courants=Object.keys(somme).map(n=>
    n+"="+String(+somme[n].toPrecision(4)).replace(".",",")+" A").join(" ; ");
  return Object.keys(vus).length;
}
/* Les réglages tels que le serveur les lit : hertz, secondes, fractions.
   Les cibles par classe et les porteuses par net ne partent que remplies :
   sans elles, le document est celui d'avant, et le rapport aussi. */
function simCarteReglagesDoc(){
  const r=SIM_CARTE.reglages, d={z0:r.z0,
    xt_tr:r.xt_tr>0?r.xt_tr:1e-9,
    xt_orange:(r.xt_orange>0?r.xt_orange:3)/100,
    xt_rouge:(r.xt_rouge>0?r.xt_rouge:7)/100,
    xt_pertes:!!r.xt_pertes, xt_somme:r.xt_somme==="rss"?"rss":"pire",
    zdiff:r.zdiff, tr:Object.assign({},r.tr),
    cadences:Object.assign({},r.cadences), porteuse_rf:r.porteuse};
  const z0c={};
  for(const k in r.z0c)if(r.z0c[k]>0)z0c[k]=r.z0c[k];
  const p=simCarteParNet(r.porteuses,SIM_UNITES,"MHz");
  if(Object.keys(z0c).length)d.z0_classes=z0c;
  const zdc={};
  for(const k in r.zdc)if(r.zdc[k]>0&&r.zdc[k]!==(CLASSES_INTERFACE[k]||{}).zdiff)zdc[k]=r.zdc[k];
  if(Object.keys(zdc).length)d.zdiff_classes=zdc;
  if(Object.keys(p).length)d.porteuses=p;
  return d;
}
/* Cinq chiffres significatifs, zéros de fin retirés : à une décimale, 13,56 MHz
   s'affichait « 13,6 MHz » et un quartz de 32,768 kHz « 32,8 kHz ». */
function simCarteF(f){
  if(f==null||!isFinite(f))return "—";
  const [k,u]=f>=1e9?[1e9," GHz"]:f>=1e6?[1e6," MHz"]:[1e3," kHz"];
  return simNbLibre(Number((f/k).toPrecision(5)))+u;
}
const SIM_CARTE_SEV={critique:"CRITIQUE",vigilance:"VIGILANCE",info:"INFO"};
/* Les noms que les logiciels de CAO donnent au cuivre sans net. */
const SIM_CARTE_SANS_NET=/^(|non[-_ ]?net|no[-_ ]?net|\(sans net\))$/i;

/* Un constat de carte (n null) n'est pas un marquage. */
function simCarteSansNet(k){return k.n!=null&&SIM_CARTE_SANS_NET.test(String(k.n));}
const SIM_CARTE_CARTE="\u0000carte";            // la clé de net d'un constat de carte
/* La classe affichée à côté d'un net ; aucune pour le cuivre sans net. */
function simCarteClasse(net){
  return SIM_CARTE_SANS_NET.test(String(net))?"":(SIM_CARTE.natures[net]||"");
}
function simCarteNomNet(net){
  return net===SIM_CARTE_CARTE?"toute la carte":(net||"sans net");
}

/* UN FRONT QUI NE TIENT PAS À SA CADENCE. La cadence de la classe fixe une
   période T : un front plus long que T/2 n'atteint jamais son niveau, c'est
   presque toujours une faute d'unité (100 ns au lieu de 100 ps). Le serveur ne
   refuse rien — il borne le front à 10 % de T — : on le dit ici, sans bloquer.
   Sous 10 ps, aucune carte ne suit : faute d'unité aussi. Rend des phrases. */
function simCarteFrontsAvert(r){
  const out=[];
  for(const k in r.tr){
    const tr=r.tr[k], f=r.cadences[k];
    if(!(tr>0)||!(f>0))continue;
    if(k==="RF"&&r.porteuse>0)continue;           // jugés à la porteuse, pas au front
    if(tr>0.5/f)
      out.push(k+" : front de "+simDureeXt(tr)+", plus long que la demi-période à "+
               simCarteF(f)+" ("+simDureeXt(0.5/f)+") — le signal n'atteint jamais "+
               "son niveau. Unité du front, ou de la cadence ? Le calcul le "+
               "ramènera à "+simDureeXt(0.1/f)+".");
    else if(tr<1e-11)
      out.push(k+" : front de "+simDureeXt(tr)+", sous 10 ps — aucune techno de "+
               "carte ne monte aussi vite. Unité du front ?");
  }
  return out;
}
function simCarteAvertEcrire(){
  const e=simEl("simCarteAvert");
  if(!e)return;
  const L=simCarteFrontsAvert(SIM_CARTE.reglages);
  e.innerHTML="<span>"+L.map(m=>"⚠ "+esc(m)).join("<br>")+"</span>";
  e.style.display=L.length?"":"none";
}

function simCorpsCarte(){
  simCarteReglagesCharger();             // les réglages de CETTE carte
  /* `lbl` : le libellé entre DANS le groupe — il ne reste jamais seul en fin
     de ligne quand la barre passe à la ligne. */
  const gr=lbl=>'<span class="simGr">'+(lbl?'<span class="pnl-lbl">'+lbl+'</span>':'');
  const champ=(id,titre,u,lbl)=>gr(lbl)+simChamp(id,titre)+
    '<span class="simU">'+u+'</span></span>';
  const champU=(id,titre,quoi,liste,lbl)=>gr(lbl)+simChamp(id,titre)+
    simChampUnite(id+"U",quoi,liste)+'</span>';
  /* UN TABLEAU, UNE LIGNE PAR CLASSE : front, cadence et Z₀ visée se lisent
     côte à côte. Trois rangées qui répétaient chacune les six noms de classe
     ne disaient pas qu'il s'agissait des mêmes nets. La cadence remplace les
     trois fréquences communes de la carte : celle d'un net est une propriété
     de sa classe (un I2C ne monte pas à 100 MHz, une horloge si). */
  const r=SIM_CARTE.reglages;
  /* Ce qu'on range dans chaque classe : l'aide de la dernière colonne. */
  const EX={Horloge:"oscillateur, CLK, MCLK, XIN/XOUT d'un quartz",
            Rapide:"DDR, HDMI, SDIO ; USB, Ethernet et LVDS ont leur classe d'interface",
            RF:"antenne LoRa 868 MHz, Wi-Fi/BLE 2,4 GHz, vers un SMA",
            Analogique:"entrée d'ADC, capteur, référence, audio",
            Lent:"GPIO, LED, bouton, reset, I2C, UART ; tout net non classé",
            "Découpage":"nœud SW d'un buck ou d'un boost (détecté seul)"};
  let classes="";
  for(const k in r.tr){
    const id=simCarteIdClasse(k), itf=CLASSES_INTERFACE[k];
    const vide=itf?"aucune — sa norme ne fixe que la Z_diff, et un brin ne se "+
                   "compare qu'à lui-même":
               "le Z₀ de la carte"+(k==="Analogique"?" — et un net Analogique sans "+
                                     "cible ne se compare qu'à lui-même":"");
    classes+='<tr><td'+(itf?' title="'+esc(itf.nom)+'"':'')+'>'+esc(k)+'</td><td>'+
      champU("simCarteTr"+id,"Le front de montée d'un net de classe « "+k+
             " » : celui de la techno qui le pilote, borné par 10 % de la "+
             "période de sa cadence.","ce front",
             SIM_UNITES_TR)+'</td><td>'+
      champU("simCarteCad"+id,"La cadence maximale d'un net de classe « "+k+
             " » (une horloge à 50 MHz, un I2C sous 1 MHz) : ses règles s'y "+
             "jugent, et son front n'est jamais plus long que 10 % de sa "+
             "période.","cette cadence")+'</td><td>'+
      (k in r.z0c?champ("simCarteZ0c"+id,"La Z₀ visée pour un net de classe « "+k+
            " » : son impédance se juge face à elle, la réflexion de ses vias "+
            "et de ses fentes aussi. Vide : "+vide+".","Ω"):'<span class="simU">—</span>')+'</td><td>'+
      (k in r.zdc?champ("simCarteZdc"+id,"La Z_diff visée pour une paire de "+
            "classe « "+k+" », celle de sa norme : la règle des paires "+
            "différentielles la juge face à elle, et non face à la Z_diff de "+
            "la carte.","Ω"):'<span class="simU">—</span>')+'</td>'+
      '<td class="simEx">'+esc(itf?itf.nom:EX[k]||"")+'</td></tr>';
  }
  return '<div class="pnl-bar simBarFixe">'+
    '<button class="tb mini on" id="simCarteGo" title="Juger toutes les '+
      'pistes de la carte, tous nets confondus">▶ Vérifier la carte</button>'+
    '<button class="tb mini" id="simCarteExport" title="Le rapport en texte '+
      'brut : il se colle dans un courriel et se compare d\'une version à '+
      'l\'autre">Rapport ↗</button>'+
    '<button class="tb mini" id="simCarteRef" title="Garder cette vérification '+
      'comme RÉFÉRENCE : les suivantes — de cette carte ou d\'une autre révision '+
      '— marquent ce qui est nouveau et listent ce qui a été résolu">📌 Référence</button>'+
    '<button class="tb mini'+(SIM_CARTE.tout?" on":"")+'" id="simCarteTout" '+
      'title="Peindre tous les constats sur la carte à la fois, à la couleur '+
      'de leur sévérité">◎ Tout peindre</button>'+
  '</div>'+
  '<div class="pnl-bar">'+
    champ("simCarteZ0","L'impédance de ligne supposée pour juger la réflexion "+
      "d'un via, quand la classe n'a pas sa propre cible.","Ω","Z₀ des lignes")+
    champ("simCarteZdiff","L'impédance différentielle visée pour les paires "+
      "(100 Ω ; USB 90 Ω).","Ω","Z diff des paires")+
    champU("simCarteXtTr","Le temps de montée de référence de la DIAPHONIE, "+
      "le même pour toutes les paires de la carte (niveau 2) : 1 ns par "+
      "défaut. Le même que « toute la carte » du panneau Crosstalk.",
      "ce front",SIM_UNITES_TR,"t_r diaphonie")+
    champ("simCarteXtOrange","Diaphonie : au-dessus, ORANGE (vigilance) ; en "+
      "dessous, VERT. En % de l'agresseur, 3 % par défaut.","%","orange dès")+
    champ("simCarteXtRouge","Diaphonie : au-delà, ROUGE (critique). En % de "+
      "l'agresseur, 7 % par défaut.","%","rouge au-delà de")+
    simXtCtrlPertesSomme("simCarteXt")+
  '</div>'+
  '<div class="pnl-bar"><table class="simTab simTabClasses"><tr>'+
    '<th>Classe de net</th>'+
    '<th title="Le temps de montée de la techno qui pilote la classe">Front de montée</th>'+
    '<th title="La cadence que la classe ne dépasse jamais : ses règles s\'y jugent">Cadence max</th>'+
    '<th title="L\'impédance visée ; vide : le Z₀ des lignes">Z₀ visée</th>'+
    '<th title="La Z_diff visée par une paire d\'interface ; — : la Z_diff de la carte">Z_diff visée</th>'+
    '<th>Exemples de nets</th>'+
  '</tr>'+classes+'</table></div>'+
  '<div class="pnl-bar simCarteAvert" id="simCarteAvert" style="display:none"></div>'+
  /* Les deux porteuses ensemble : celle de tous les nets RF, celle d'un net. */
  '<div class="pnl-bar">'+
    champU("simCartePorteuse",
      "La fréquence de la radio (868 MHz pour du LoRa). Remplie, les nets RF "+
      "se jugent à cette porteuse, au lieu de leur front et de leur cadence. "+
      "Vide : front RF.","la porteuse",null,"porteuse des nets RF")+
    '<span class="simGr simGrLarge"><span class="pnl-lbl">porteuse d\'un net</span>'+
    simChampTexte("simCartePorteuses",r.porteuses,
      "Une porteuse propre à un net, devant celle des nets RF : une carte "+
      "LoRa + NFC se juge à 868 MHz sur l'une et à 13,56 MHz sur l'autre. "+
      "« NET=valeur unité », séparés par des points-virgules ; sans unité, "+
      "des MHz.","NFC_ANT=13,56 MHz ; LORA_RF=868 MHz",
      "ex. NFC_ANT=13,56 MHz ; LORA_RF=868 MHz")+'</span>'+
  '</div>'+
  '<div class="pnl-bar"><span class="pnl-lbl">courant d\'un rail</span>'+
    simChampTexte("simCarteCourants",r.courants,
      "Le courant que tire chaque rail, pour la règle de courant (IPC-2221) : "+
      "sans lui, seuls les étranglements sortent, en info. « NET=valeur », "+
      "en A (ou mA), séparés par des points-virgules.","VCC=0,5 ; 3V3=1,2 A",
      "ex. VCC=0,5 A ; 3V3=1,2 A")+
    '<button class="tb mini" id="simCarteCourantsDC" title="Reprendre les '+
      'courants des charges posées dans l\'onglet Chute DC, additionnés par '+
      'rail">← Chute DC</button>'+
  '</div>';
}
function simBrancherCarte(){
  simCarteReglagesCharger();
  const go=simEl("simCarteGo"), ex=simEl("simCarteExport"), r=SIM_CARTE.reglages;
  if(go)go.onclick=simCarteGo;
  if(ex){ex.onclick=simCarteExporter;ex.disabled=!SIM_CARTE.res;}
  const rf=simEl("simCarteRef"), tt=simEl("simCarteTout");
  if(rf){
    rf.disabled=!SIM_CARTE.res;
    rf.onclick=function(){
      const res=SIM_CARTE.res;
      if(!res)return;
      const cles={};
      for(const k of res.constats)if(!simCarteSansNet(k))cles[simCarteCle(k)]=simCarteResume(k);
      simCarteStock(SIM_CARTE_REF,{carte:simCarteNomCarte(),
                                   date:new Date().toISOString().slice(0,16).replace("T"," "),
                                   cles});
      simRendre();
    };
  }
  if(tt)tt.onclick=function(){
    SIM_CARTE.tout=!SIM_CARTE.tout;
    this.classList.toggle("on",SIM_CARTE.tout);
    if(SIM_ED&&SIM_ED.redessiner)SIM_ED.redessiner();
  };
  /* `vide` : un champ vide vaut 0 (« sans limite ») et s'affiche vide, avec
     ce texte grisé. */
  const lie=(id,lire,ecrire,vide)=>{
    const e=simEl(id);
    if(!e)return;
    e.value=vide&&!lire()?"":simNbLibre(lire());
    if(vide)e.placeholder=vide;
    e.oninput=function(){
      const v=simLireNb(this.value);
      if(v>0)ecrire(v);
      else if(vide&&!String(this.value).trim())ecrire(0);
      simCarteAvertEcrire();
      simCarteReglagesGarder();
    };
  };
  /* Un champ à unité : la valeur vit en Hz ou en s. En changer GARDE le
     nombre écrit et le relit dans la nouvelle unité, comme partout. */
  const lieU=(id,liste,lireU,ecrireU,lire,ecrire,vide)=>{
    const sel=simEl(id+"U"), fac=()=>(liste.find(u=>u.cle===lireU())||liste[0]).f;
    lie(id,()=>lire()/fac(),v=>ecrire(v*fac()),vide);
    if(!sel)return;
    sel.value=lireU();
    sel.onchange=function(){
      ecrireU(this.value);
      const e=simEl(id);
      if(e&&e.oninput)e.oninput.call(e);
    };
  };
  const u=SIM_CARTE.unites;
  lie("simCarteZ0",()=>r.z0,v=>{r.z0=v;});
  lieU("simCarteXtTr",SIM_UNITES_TR,()=>u.xt_tr,c=>{u.xt_tr=c;},
       ()=>r.xt_tr,v=>{r.xt_tr=v;});
  lie("simCarteXtOrange",()=>r.xt_orange,v=>{r.xt_orange=v;});
  lie("simCarteXtRouge",()=>r.xt_rouge,v=>{r.xt_rouge=v;});
  simXtCtrlPertesSommeBrancher("simCarteXt",function(){
    simCarteReglagesGarder();
  });
  lie("simCarteZdiff",()=>r.zdiff,v=>{r.zdiff=v;});
  for(const k in r.tr)lieU("simCarteTr"+simCarteIdClasse(k),SIM_UNITES_TR,()=>u.tr[k],c=>{u.tr[k]=c;},
                          ()=>r.tr[k],v=>{r.tr[k]=v;});
  for(const k in r.cadences)lieU("simCarteCad"+simCarteIdClasse(k),SIM_UNITES,()=>u.cadences[k],
                          c=>{u.cadences[k]=c;},()=>r.cadences[k],v=>{r.cadences[k]=v;});
  lieU("simCartePorteuse",SIM_UNITES,()=>u.porteuse,c=>{u.porteuse=c;},
       ()=>r.porteuse,v=>{r.porteuse=v;},"aucune");
  for(const k in r.z0c)lie("simCarteZ0c"+simCarteIdClasse(k),()=>r.z0c[k],v=>{r.z0c[k]=v;},"Z₀");
  /* vidé, le champ revient à la Z_diff de la norme */
  for(const k in r.zdc)lie("simCarteZdc"+simCarteIdClasse(k),()=>r.zdc[k],
                           v=>{r.zdc[k]=v||CLASSES_INTERFACE[k].zdiff;},"norme");
  simCarteAvertEcrire();
  for(const [id,cle] of [["simCartePorteuses","porteuses"],["simCarteCourants","courants"]]){
    const e=simEl(id);
    if(e)e.oninput=function(){r[cle]=String(this.value);simCarteReglagesGarder();};
  }
  const dc=simEl("simCarteCourantsDC");
  if(dc)dc.onclick=function(){
    const n=simCarteCourantsDC(), e=simEl("simCarteCourants");
    if(e)e.value=r.courants;
    simCarteReglagesGarder();
    this.title=n?n+" rail(s) repris de l'onglet Chute DC":
      "Aucune charge dans l'onglet Chute DC : posez-y les consommateurs et leur courant.";
  };
}

async function simCarteGo(){
  if(SIM_CARTE.occupe)return;
  simCarteReglagesCharger();
  const go=simEl("simCarteGo");
  SIM_CARTE.occupe=true; SIM_CARTE.err="";
  if(go)go.disabled=true;
  simProgresDemarrer();
  simRendre();
  try{
    /* Laisser le navigateur peindre la barre de progression : carteEntiere()
       est synchrone et gèle la page, le clic semblait sans effet. Un délai,
       pas requestAnimationFrame : un onglet caché n'en rend jamais. */
    await new Promise(r=>setTimeout(r,50));
    if(!SIM_ED||typeof SIM_ED.carteEntiere!=="function")
      throw new Error("Cet outil ne sait pas encore décrire sa carte entière.");
    const c=SIM_ED.carteEntiere();
    if(!c||c.erreur)
      throw new Error(((c&&c.erreur)||"Rien à analyser.")+
                      (c&&c.conseil?"\n"+c.conseil:""));
    const envoi=await simCorpsJson(Object.assign({format:SIM_CARTE_FORMAT},c.doc,
                                        {reglages:simCarteReglagesDoc()},
        /* Les courants saisis passent devant ceux que l'outil enverrait. */
        Object.keys(simCarteCourants()).length?
          {courants:Object.assign({},c.doc.courants||{},simCarteCourants())}:{}));
    await simConnecter();
    const rev=simRevision();
    const rep=await fetch((SIM_BASE||"")+SIM_CARTE_ROUTE,{
      method:"POST", headers:envoi.headers, body:envoi.body
    });
    let corps=null;
    try{corps=await rep.json();}catch(e){corps=null;}
    if(!rep.ok)
      throw new Error((corps&&corps.detail)||
                      ("Le serveur a refusé l'analyse ("+rep.status+")."));
    /* 200 SANS RAPPORT (autre service sur le port, réponse tronquée) : le
       dire. Pris tel quel, il cassait le rendu du panneau, ou rien du tout
       ne s'affichait. */
    if(!corps||!Array.isArray(corps.constats))
      throw new Error("Le serveur a répondu sans rapport lisible.");
    SIM_CARTE.res=corps; SIM_CARTE.rev=rev;
    SIM_CARTE.unite=+c.doc.unite_mm||1;
    SIM_CARTE.parDefaut=(c.parDefaut||[]).slice().sort();
    SIM_CARTE.natures=c.doc.natures||{};
    SIM_CARTE.actif=-1;
  }catch(e){
    SIM_CARTE.res=null;
    SIM_CARTE.err=(e&&e.message)||String(e);
  }finally{
    SIM_CARTE.occupe=false;
    simOublierPerimes();   // la carte a changé pendant le calcul : ce résultat est celui d'une autre carte
    if(go)go.disabled=false;
    simProgresFini();
    simRendre();
    if(SIM_ED&&SIM_ED.redessiner)SIM_ED.redessiner();
  }
}

function simRendreCarte(){
  if(SIM_CARTE.occupe)
    return simProgres("Toutes les pistes de la carte, tous les nets.");
  if(SIM_CARTE.err)return '<p class="simErr">'+esc(SIM_CARTE.err)+"</p>";
  if(SIM_CARTE.res)return simFicheCarte();
  return '<p class="simEtat">Vérifie toute la carte, sans sélection.<br>'+
    "<small>Les angles des pistes sur tous les nets — aigus, droits, "+
    "jonctions en T, segments hors 45° —, les bouts de piste orphelins, "+
    "les courts-circuits et l'empilage ; puis, à la cadence de chaque classe, l'impédance de chaque net, le "+
    "chemin de retour de chaque via qui change de couche, les fentes des plans "+
    "de référence, les vias de couture, la diaphonie, les paires "+
    "différentielles, le découplage, le bord de carte, les moignons de vias "+
    "et les branches en T ; et sans fréquence, les quartz, la protection ESD "+
    "des connecteurs et le courant des rails.</small></p>";
}

/* Les constats d'une liste d'indices, rangés par règle puis par net. */
function simCarteParRegle(ids){
  const res=SIM_CARTE.res, out=[];
  for(const regle of Object.keys(SIM_CARTE_REGLES)){
    const parNet=new Map();
    for(const i of ids){
      const k=res.constats[i];
      if(k.regle!==regle)continue;
      const n=k.n==null?SIM_CARTE_CARTE:String(k.n);
      if(!parNet.has(n))parNet.set(n,[]);
      parNet.get(n).push(i);
    }
    if(parNet.size)out.push({regle,parNet});
  }
  /* Le bloc le plus grave d'abord ; à gravité égale, l'ordre des règles. */
  const rangSev=g=>["critique","vigilance","info"].indexOf(simCartePire(g));
  return out.sort((a,b)=>rangSev(a)-rangSev(b));
}
function simCartePire(g){
  const sevs=[...g.parNet.values()].flat().map(i=>SIM_CARTE.res.constats[i].severite);
  return ["critique","vigilance","info"].find(s=>sevs.indexOf(s)>=0)||"info";
}
/* La valeur jugée : un pourcentage, ou un rapport à la longueur de la règle
   (λ/20, λ/40). */
function simCarteValeur(k,f){
  const u=(SIM_CARTE_REGLES[k.regle]||{}).unite;
  return u?simNb(f.valeur,2)+" × "+u:simNb(100*f.valeur,1)+" %";
}
/* Le verdict : la cadence de la classe (ou la porteuse), le niveau, et en
   infobulle le front effectif et le genou où l'on a jugé. */
function simCarteFreqs(k){
  if(!(k.frequences&&k.frequences.length))return "";
  return '<span class="simCarteFs">'+k.frequences.map(f=>
    '<span class="simCarteF '+f.verdict+'" title="'+
    (f.porteuse?"jugé à la porteuse RF "+simCarteF(f.porteuse)+" ; ":
     "jugé à la cadence de sa classe ; ")+"front "+simNb(f.tr*1e9,2)+
    " ns, genou "+simCarteF(f.f_eval)+
    (f.d_sur_lambda20!=null?", retour à "+simNb(f.d_sur_lambda20,2)+" × λ/20":"")+
    (f.skew!=null?", écart de longueur "+simNb(100*f.skew,1)+" % du front":"")+
    (f.plan_bancal?", plan sous une seule moitié "+simNb(100*f.plan_bancal,1)+" % du front":"")+
    (f.f_res?", résonance du condensateur "+simCarteF(f.f_res):"")+
    '">'+simCarteF(f.f)+" · "+simCarteValeur(k,f)+"</span>").join("")+"</span>";
}
function simCarteMm(v){return simNb(v*SIM_CARTE.unite,3);}
function simCartePos(k){
  return k.x==null?"":simCarteMm(k.x)+" ; "+simCarteMm(k.y)+" mm · ";
}
function simCarteLigne(i,ctx){
  const k=SIM_CARTE.res.constats[i], cle=simCarteCle(k);
  const neuf=ctx&&ctx.ref&&!ctx.ref.cles[cle];
  return '<button class="simCarteLigne '+k.severite+(i===SIM_CARTE.actif?" on":"")+
    '" data-carte-i="'+i+'" title="'+(k.x==null?"Un constat de carte, sans "+
    "position":"Amener la vue sur ce point")+'">'+
    (ctx&&ctx.derog?"":'<span class="simCarteOk" role="button" data-carte-ok="'+
      esc(cle)+'" title="Accepter ce constat (dérogation) : il ne reviendra '+
      'plus dans le rapport de cette carte">✓</span>')+
    (neuf?'<span class="simCarteNeuf" title="Absent de la référence">nouveau</span>':"")+
    esc(String(k.c))+" · "+simCartePos(k)+
    esc(k.msg)+simCarteFreqs(k)+"</button>";
}
function simCarteRegles(groupes,ouvrir,ctx){
  let h="";
  for(const g of groupes){
    const R=SIM_CARTE_REGLES[g.regle];
    const ids=[...g.parNet.values()].flat();
    const sev=simCartePire(g);
    h+='<details class="simCarteRegle"'+(ouvrir&&sev!=="info"?" open":"")+'>'+
       '<summary><span class="simCarteTag '+sev+'">'+SIM_CARTE_SEV[sev]+
       "</span> <b>"+R.titre+"</b> · "+ids.length+
       (g.parNet.size>1?" sur "+g.parNet.size+" nets":"")+"</summary>"+
       '<div class="simCartePourquoi">'+esc(R.pourquoi)+"</div>";
    for(const [net,lst] of g.parNet){
      const cl=simCarteClasse(net);
      h+='<div class="simCarteNet"><b>'+esc(simCarteNomNet(net))+"</b> "+
         (cl?'<span class="simCarteClasse" title="La classe fixe le front, donc '+
             'le verdict des règles électriques. Elle se corrige dans la liste '+
             'des nets.">'+esc(cl)+"</span> ":"")+lst.length+"</div>";
      for(const i of lst)h+=simCarteLigne(i,ctx);
    }
    h+="</details>";
  }
  return h;
}
/* Ce qui a été jugé, et sous quels réglages : sans eux, un rapport sorti de
   la page ne se vérifie plus. */
function simCarteMeta(res){
  const L=[res.pistes+" pistes, angles à ±"+simNb(res.tolerance_deg,1)+"°"];
  const b=res.bilan||{}, r=res.reglages;
  if(b.retour)L.push(b.retour.vias+" vias de signal, dont "+b.retour.plan_change+
                     " changent de plan de référence");
  if(b.diaphonie)L.push(b.diaphonie.couples+" couples voisins, "+
                        b.diaphonie.sections+" sections résolues");
  if(b.impedance)L.push(b.impedance.nets+" nets chiffrés en impédance");
  if(b.fente)L.push(b.fente.franchissements+" vides de plan sous les pistes");
  if(b.couture)L.push(b.couture.cavites+" cavités de masse à coudre");
  if(b.paire)L.push(b.paire.paires+" paires différentielles");
  if(b.decouplage)L.push(b.decouplage.circuits+" circuits, "+b.decouplage.broches+
                         " broches d'alimentation");
  if(b.orphelin)L.push(b.orphelin.bouts+" bouts de piste libres");
  if(b.diaphonie&&b.diaphonie.couples_larges_faces)
    L.push(b.diaphonie.couples_larges_faces+" couples entre couches voisines");
  if(b.decouplage&&b.decouplage.chemins_routes!=null)
    L.push(b.decouplage.chemins_routes+" chemins de découplage routés");
  if(b.moignon_via)L.push(b.moignon_via.vias+" vias de signal jugés en moignon");
  if(b.branche)L.push(b.branche.embranchements+" embranchements hors pastille");
  if(b.quartz)L.push(b.quartz.quartz+" quartz");
  if(b.esd)L.push(b.esd.connecteurs+" connecteurs");
  if(b.courant)L.push(b.courant.rails+" rails");
  if(r)L.push("Z₀ "+simNbLibre(r.z0)+" Ω, diaphonie t_r "+simDureeXt(r.xt_tr)+
              ", orange "+simNbLibre(100*r.xt_orange)+" %, rouge "+
              simNbLibre(100*r.xt_rouge)+" %"+
              (r.zdiff?", Z diff "+simNbLibre(r.zdiff)+" Ω":""));
  const cad=Object.entries((r&&r.cadences)||{});
  if(cad.length)L.push("cadence par classe : "+
                       cad.map(([c,f])=>c+" "+simCarteF(f)).join(", "));
  if(r&&r.porteuse_rf)L.push("nets RF jugés à leur porteuse, "+simCarteF(r.porteuse_rf));
  const zc=Object.entries((r&&r.z0_classes)||{});
  if(zc.length)L.push("Z₀ par classe : "+zc.map(([c,z])=>c+" "+simNbLibre(z)+" Ω").join(", "));
  const pn=Object.entries((r&&r.porteuses)||{});
  if(pn.length)L.push("porteuses par net : "+pn.map(([n,f])=>n+" "+simCarteF(f)).join(", "));
  if(b.courant&&b.courant.courants_donnes)
    L.push("courant donné pour "+b.courant.courants_donnes+" rail(s)");
  return L;
}
/* Les constats d'un rapport, rangés : sur les nets, acceptés (dérogations),
   marquages sans net. Et la comparaison à la référence. */
/* Gardé tant que le rapport, la carte et le stockage (dérogations, référence)
   ne bougent pas : la peinture le redemandait à chaque redessin — relire le
   stockage, une clé par constat —, 130 ms par image à 5 000 constats sur le
   Pi, pendant le zoom et le déplacement. */
function simCarteTri(){
  const nom=simCarteNomCarte(), res=SIM_CARTE.res;
  // le stockage brut fait partie de la clé : un autre onglet peut y écrire
  const brut=[SIM_CARTE_DEROG+nom,SIM_CARTE_REF].map(k=>{
    try{return localStorage.getItem(k)||"";}catch(e){return "";}
  }).join("\u0000");
  const n=res&&res.constats?res.constats.length:0;
  const c=SIM_CARTE_TRI;
  if(c&&c.res===res&&c.n===n&&c.nom===nom&&c.brut===brut&&c.unite===SIM_CARTE.unite)return c.T;
  const T=simCarteTriCalcul();
  SIM_CARTE_TRI={res,n,nom,brut,unite:SIM_CARTE.unite,T};
  return T;
}
function simCarteTriCalcul(){
  const res=SIM_CARTE.res, derog=simCarteDerogations(), ref=simCarteReference();
  const signal=[], acceptes=[], marquages=[], vus=new Set();
  res.constats.forEach((k,i)=>{
    const cle=simCarteCle(k);
    vus.add(cle);
    if(simCarteSansNet(k))marquages.push(i);
    else if(derog[cle])acceptes.push(i);
    else signal.push(i);
  });
  const resolus=ref?Object.keys(ref.cles).filter(c=>!vus.has(c)):[];
  const nouveaux=ref?signal.filter(i=>!ref.cles[simCarteCle(res.constats[i])]).length:0;
  return {signal,acceptes,marquages,derog,ref,resolus,nouveaux};
}
function simFicheCarte(){
  const res=SIM_CARTE.res, T=simCarteTri(), signal=T.signal, marquages=T.marquages;
  const cpt={critique:0,vigilance:0,info:0};
  for(const i of signal)cpt[res.constats[i].severite]++;
  let h='<div class="simCarteWrap"><div class="simCarteTete">'+
    '<div class="simCarteBadges">'+
      '<span class="simBadge simBadgeCritique">'+cpt.critique+" critique"+
        (cpt.critique>1?"s":"")+"</span>"+
      '<span class="simBadge simBadgeAlerte">'+cpt.vigilance+" vigilance</span>"+
      '<span class="simBadge">'+cpt.info+" info</span></div>"+
    '<div class="simCarteMeta">'+esc(simCarteMeta(res).join(" · "))+"</div>"+
    (res.notes||[]).map(n=>'<p class="simNote simAlerte">· '+esc(n)+"</p>").join("")+
    (T.ref?'<p class="simNote">Comparé à la référence <b>'+esc(T.ref.carte)+"</b> ("+
      esc(T.ref.date||"")+") : <b>"+T.nouveaux+"</b> nouveau"+(T.nouveaux>1?"x":"")+
      ", <b>"+T.resolus.length+"</b> résolu"+(T.resolus.length>1?"s":"")+
      ' <span class="simCarteLien" role="button" data-carte-oublier="1" '+
      'title="Ne plus comparer à cette référence">oublier</span></p>':"")+
    "</div>";
  const ctx={ref:T.ref};
  h+=signal.length?simCarteRegles(simCarteParRegle(signal),true,ctx):
     '<p class="simEtat">Aucun défaut sur les pistes des nets.</p>';
  if(T.resolus.length)
    h+='<details class="simCarteAPart"><summary>Résolus depuis la référence · '+
       T.resolus.length+"</summary>"+'<div class="simCarteNoms">'+
       T.resolus.map(c=>esc(T.ref.cles[c])).join("<br>")+"</div></details>";
  if(T.acceptes.length)
    h+='<details class="simCarteAPart"><summary>Dérogations acceptées · '+
       T.acceptes.length+"</summary>"+
       '<div class="simCartePourquoi">Des constats acceptés pour cette carte : ils '+
       "ne comptent plus. Gardés dans ce navigateur. "+
       '<span class="simCarteLien" role="button" data-carte-retablir="*">Tout rétablir</span>'+
       "</div>"+simCarteRegles(simCarteParRegle(T.acceptes),false,{derog:true})+"</details>";
  if(marquages.length)
    h+='<details class="simCarteAPart"><summary>Marquages : cuivre sans net · '+
       marquages.length+"</summary>"+
       '<div class="simCartePourquoi">Texte, logos, repères de couche dessinés '+
       "en cuivre : jugés comme le reste, rangés à part parce qu'ils ne "+
       "portent pas de signal.</div>"+
       simCarteRegles(simCarteParRegle(marquages),false)+"</details>";
  if(SIM_CARTE.parDefaut.length)
    h+='<details class="simCarteAPart"><summary>Nets classés Lent par '+
       "défaut, non vérifiés · "+SIM_CARTE.parDefaut.length+"</summary>"+
       '<div class="simCartePourquoi">Aucun indice — nom, motif, composant '+
       "relié — ne les a classés : ils sont traités comme lents. Un net "+
       "rapide au nom automatique s'y cache ; corrigez sa nature dans la "+
       "liste des nets.</div>"+
       '<div class="simCarteNoms">'+esc(SIM_CARTE.parDefaut.join(", "))+
       "</div></details>";
  return h+"</div>";
}

/* Un clic sur une ligne amène la vue sur le point et l'y marque. On ne
   re-rend pas la fiche : les sections dépliées à la main se replieraient. */
function simCarteApres(){
  const ex=simEl("simCarteExport"), rf=simEl("simCarteRef");
  if(ex)ex.disabled=!SIM_CARTE.res;
  if(rf)rf.disabled=!SIM_CARTE.res;
  const box=simEl("simSortie");
  if(!box||!SIM_CARTE.res)return;
  const cleDerog=SIM_CARTE_DEROG+simCarteNomCarte();
  box.querySelectorAll("[data-carte-ok]").forEach(function(b){
    b.onclick=function(ev){
      ev.stopPropagation();
      const d=simCarteDerogations();
      d[this.getAttribute("data-carte-ok")]=new Date().toISOString().slice(0,10);
      simCarteStock(cleDerog,d);
      simRendre();
      if(SIM_ED&&SIM_ED.redessiner)SIM_ED.redessiner();
    };
  });
  box.querySelectorAll("[data-carte-retablir]").forEach(function(b){
    b.onclick=function(ev){
      ev.stopPropagation();
      simCarteStock(cleDerog,null);
      simRendre();
      if(SIM_ED&&SIM_ED.redessiner)SIM_ED.redessiner();
    };
  });
  box.querySelectorAll("[data-carte-oublier]").forEach(function(b){
    b.onclick=function(){simCarteStock(SIM_CARTE_REF,null);simRendre();};
  });
  box.querySelectorAll("[data-carte-i]").forEach(function(b){
    b.onclick=function(){
      const i=+this.getAttribute("data-carte-i"), k=SIM_CARTE.res.constats[i];
      if(!k)return;
      SIM_CARTE.actif=i;
      box.querySelectorAll(".simCarteLigne.on")
         .forEach(e=>e.classList.remove("on"));
      this.classList.add("on");
      if(k.x!=null&&SIM_ED&&typeof SIM_ED.centrerSurVia==="function")
        SIM_ED.centrerSurVia(k.x*SIM_CARTE.unite,k.y*SIM_CARTE.unite);
      if(SIM_ED&&SIM_ED.redessiner)SIM_ED.redessiner();
    };
  });
}

/* La marque du constat choisi : un cercle et quatre traits, à la couleur de
   sa sévérité. Elle désigne un point, elle ne décrit pas le cuivre. */
const SIM_CARTE_COULEUR={critique:"#ef4444",vigilance:"#f59e0b",info:"#8af0ff"};
function simCarteTrace(c,dpr,w2s){
  if(typeof simXtCarteTrace==="function")simXtCarteTrace(c,dpr,w2s);
  const r=SIM_CARTE.res;
  if(!r||SIM.analyse!=="verif"||typeof w2s!=="function")return;
  /* TOUT PEINDRE : un anneau par constat — les dérogations et les marquages
     exceptés —, le plus grave par-dessus. */
  if(SIM_CARTE.tout){
    const T=simCarteTri();
    const rang={info:0,vigilance:1,critique:2};
    const ids=T.signal.slice().sort((a,b)=>
      (rang[r.constats[a].severite]||0)-(rang[r.constats[b].severite]||0));
    c.save();
    c.setTransform(dpr||1,0,0,dpr||1,0,0);
    c.lineWidth=2;
    for(const i of ids){
      const k=r.constats[i], q=k.x!=null&&w2s(k.x,k.y);
      if(!q||!isFinite(q.x)||!isFinite(q.y))continue;
      c.strokeStyle=SIM_CARTE_COULEUR[k.severite]||"#8af0ff";
      c.beginPath();c.arc(q.x,q.y,7,0,2*Math.PI);c.stroke();
    }
    c.restore();
  }
  if(SIM_CARTE.actif<0)return;
  const k=r.constats[SIM_CARTE.actif];
  const p=k&&k.x!=null&&w2s(k.x,k.y);
  if(!p||!isFinite(p.x)||!isFinite(p.y))return;
  c.save();
  c.setTransform(dpr||1,0,0,dpr||1,0,0);
  c.strokeStyle=SIM_CARTE_COULEUR[k.severite]||"#8af0ff";
  c.lineWidth=2;
  c.beginPath();
  c.arc(p.x,p.y,14,0,2*Math.PI);
  for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
    c.moveTo(p.x+16*dx,p.y+16*dy);
    c.lineTo(p.x+24*dx,p.y+24*dy);
  }
  c.stroke();
  c.restore();
}

/* Texte brut, comme le rapport du crosstalk : il se colle dans un courriel et
   se compare d'une version à l'autre. Les réglages y sont écrits. */
function simCarteTexte(){
  const res=SIM_CARTE.res;
  if(!res)return "";
  const carte=simCarteNomCarte();
  const T=simCarteTri(), signal=T.signal, marquages=T.marquages;
  const L=["VÉRIFICATION DE LA CARTE — "+carte].concat(simCarteMeta(res),
           (res.notes||[]).map(n=>"Réserve : "+n),
           T.ref?["Comparé à la référence "+T.ref.carte+" ("+(T.ref.date||"")+") : "+
                  T.nouveaux+" nouveau(x), "+T.resolus.length+" résolu(s)"]:[],[""]);
  const bloc=groupes=>{
    for(const g of groupes){
      const ids=[...g.parNet.values()].flat();
      L.push("== "+SIM_CARTE_REGLES[g.regle].titre.toUpperCase()+" ("+
             simCartePire(g)+") — "+ids.length+" ==");
      for(const [net,lst] of g.parNet){
        const cl=simCarteClasse(net);
        L.push(simCarteNomNet(net)+(cl?" ("+cl+")":""));
        for(const i of lst){
          const k=res.constats[i];
          L.push("  "+k.c+"  "+(k.x==null?"":"("+simCarteMm(k.x)+" ; "+
                 simCarteMm(k.y)+") mm  ")+"["+k.severite+"] "+k.msg);
          if(k.frequences&&k.frequences.length)
            L.push("      "+k.frequences.map(f=>simCarteF(f.f)+" (front "+
                   simNb(f.tr*1e9,2)+" ns"+(f.porteuse?", porteuse "+
                   simCarteF(f.porteuse):"")+") "+simCarteValeur(k,f)+" "+
                   f.verdict).join(" | "));
        }
      }
      L.push("");
    }
  };
  if(signal.length)bloc(simCarteParRegle(signal));
  else L.push("Aucun défaut sur les pistes des nets.","");
  if(marquages.length){
    L.push("#### MARQUAGES : CUIVRE SANS NET — "+marquages.length,"");
    bloc(simCarteParRegle(marquages));
  }
  if(T.resolus.length)
    L.push("#### RÉSOLUS DEPUIS LA RÉFÉRENCE — "+T.resolus.length,
           ...T.resolus.map(c=>"  "+T.ref.cles[c]),"");
  if(T.acceptes.length){
    L.push("#### DÉROGATIONS ACCEPTÉES — "+T.acceptes.length,"");
    bloc(simCarteParRegle(T.acceptes));
  }
  if(SIM_CARTE.parDefaut.length)
    L.push("#### NETS CLASSÉS LENT PAR DÉFAUT, NON VÉRIFIÉS — "+
           SIM_CARTE.parDefaut.length,SIM_CARTE.parDefaut.join(", "),"");
  return L.join("\n");
}
function simCarteExporter(){
  if(!SIM_CARTE.res)return;
  const carte=(SIM_ED&&SIM_ED.carte?SIM_ED.carte():"")||"carte";
  simTelecharger(simCarteTexte(),
                 (String(carte).replace(/[^\w.-]+/g,"_")||"carte")+
                 "-verification-carte.txt","text/plain;charset=utf-8");
}
