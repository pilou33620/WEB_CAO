/* =============================================================================
   editeur-schematique — 07-connectivite.js
   Découpe automatique des fils + extraction des nets
   ============================================================================= */
"use strict";
/* ==========================================================================
   Découpe automatique
   Une extrémité de fil déposée au milieu d'un autre segment le scinde en deux.
   Sans cela, la jonction n'est qu'un point rouge : le segment traversé reste
   d'un seul tenant et on ne peut ni le sélectionner ni le déplacer par moitié.
   ========================================================================== */
function endpointList(wires){
  const seen=new Set(), pts=[];
  for(const w of wires){
    for(const p of [[w.x1,w.y1],[w.x2,w.y2]]){
      const k=key(p[0],p[1]);
      if(!seen.has(k)){seen.add(k);pts.push({x:p[0],y:p[1]});}
    }
  }
  return pts;
}
// point strictement à l'intérieur du segment, extrémités exclues
function insideSeg(p,w){
  if((p.x===w.x1&&p.y===w.y1)||(p.x===w.x2&&p.y===w.y2))return false;
  const dx=w.x2-w.x1, dy=w.y2-w.y1;
  if((p.x-w.x1)*dy-(p.y-w.y1)*dx!==0)return false;      // pas aligné
  const t=(p.x-w.x1)*dx+(p.y-w.y1)*dy;
  return t>0 && t<dx*dx+dy*dy;
}
/* Scinde en place tous les segments du tableau traversés par une extrémité.
   onSplit(ancien, moitiéA, moitiéB) permet à l'appelant de suivre le
   remplacement — la sélection notamment. Renvoie vrai si quelque chose a bougé. */
function splitWireArray(wires,onSplit){
  const pts=endpointList(wires);
  if(pts.length<3)return false;
  // index par abscisse et ordonnée : les fils sont presque toujours orthogonaux
  const byX=new Map(), byY=new Map();
  for(const p of pts){
    if(!byX.has(p.x))byX.set(p.x,[]);
    byX.get(p.x).push(p);
    if(!byY.has(p.y))byY.set(p.y,[]);
    byY.get(p.y).push(p);
  }
  let splits=0;
  for(let i=0;i<wires.length;i++){
    const w=wires[i];
    const cand=(w.x1===w.x2)?(byX.get(w.x1)||[])
              :(w.y1===w.y2)?(byY.get(w.y1)||[])
              :pts;                                      // segment oblique : balayage complet
    let hit=null;
    for(const p of cand) if(insideSeg(p,w)){hit=p;break;}
    if(!hit)continue;
    const a={x1:w.x1,y1:w.y1,x2:hit.x,y2:hit.y};
    const b={x1:hit.x,y1:hit.y,x2:w.x2,y2:w.y2};
    if(w.bus){a.bus=true;b.bus=true;}
    if(w.net){a.net=w.net;b.net=w.net;}   // le label survit à la scission
    // les réglages d'affichage de l'étiquette aussi : masquage et déplacement
    // sont rangés sur les fils du net, ils doivent suivre les deux moitiés
    if(w.lblHide){a.lblHide=1;b.lblHide=1;}
    if(w.lblOff){a.lblOff=w.lblOff.slice();b.lblOff=w.lblOff.slice();}
    wires.splice(i,1,a,b);
    if(onSplit)onSplit(w,a,b);
    splits++;
    i--;            // le premier tronçon peut être traversé une seconde fois
  }
  return splits>0;
}
function resolveSplits(){
  const done=splitWireArray(S.wires,(w,a,b)=>{
    if(S.selW.delete(w)){S.selW.add(a);S.selW.add(b);}  // la sélection suit les moitiés
  });
  if(done)touchWires();
  return done;
}

/* ==========================================================================
   Nets — extraction de la connectivité
   Un net = un ensemble de points électriquement communs. Le regroupement se
   fait par union-find sur les coordonnées de grille :
     · les deux extrémités d'un fil sont dans le même net ;
     · une broche posée sur un point de fil rejoint ce net (y compris en plein
       milieu d'un segment, comme dans les outils du métier) ;
     · deux fils qui se croisent SANS extrémité commune restent indépendants —
       c'est exactement ce que montre le point de jonction rouge.
   Le nom vient d'un symbole d'alimentation, d'une étiquette de net ou d'un
   label posé sur un fil ; deux nets qui portent le même nom fusionnent, même
   sans fil entre eux (comportement des labels globaux).
   ========================================================================== */
/* Sources de nom, par priorité décroissante. « global » signifie que le nom
   porte au-delà de la feuille : deux nets qui portent ce nom sur des feuilles
   différentes sont le même net. Une étiquette locale (port) reste, elle,
   cantonnée à sa feuille — c'est la convention des outils du métier. */
const NAME_SRC={
  gnd  :{prio:3,def:"GND",global:true},
  vcc  :{prio:3,def:"VCC",global:true},
  gport:{prio:3,def:"NET",global:true},
  port :{prio:2,def:"NET"}
};
const NET_AUTO=/^N\$\d+$/i;            // nom attribué d'office : pas un vrai label
function segLen(w){return Math.abs(w.x2-w.x1)+Math.abs(w.y2-w.y1);}
function netColor(net){
  if(!net.named)return "#8b919c";
  if(/^(gnd|agnd|dgnd|0\s*v|masse)$/i.test(net.name))return "#e8746a";
  let h=0;
  for(let i=0;i<net.name.length;i++)h=(h*31+net.name.charCodeAt(i))|0;
  return "hsl("+(((h%360)+360)%360)+",66%,66%)";
}

/* =============================================================================
   Analyse syntaxique et expansion des bus et faisceaux (D[0..7], SPI{...}, etc.)
   ============================================================================= */

/**
 * Développe l'expression d'un bus ou d'un faisceau en liste ordonnée de signaux individuels.
 * Exemples supportés :
 * - D[0..7] ou D[0:7] -> ["D0", "D1", ..., "D7"]
 * - D[7..0] -> ["D7", "D6", ..., "D0"]
 * - SPI{MOSI,MISO,SCK,CS} -> ["SPI_MOSI", "SPI_MISO", "SPI_SCK", "SPI_CS"]
 * - I2C{SDA,SCL} -> ["I2C_SDA", "I2C_SCL"]
 * - UART{TX,RX} -> ["UART_TX", "UART_RX"]
 * - {TX,RX,RTS,CTS} -> ["TX", "RX", "RTS", "CTS"]
 * - CLK,DATA,EN -> ["CLK", "DATA", "EN"]
 * - Noms protocolaires simples : "SPI", "I2C", "UART", "CAN", "USB"
 * - Alias du document (S.busAlias, comme les bus aliases de KiCad) : MEM ou
 *   {MEM} → ses membres ; un membre peut être un vecteur ou un autre alias.
 */
const BUS_ALIAS_NOM=/^[A-Za-z_][\w]{0,31}$/;
/* Membres d'un alias, ou null. Clés en capitales : « __proto__ » n'en est pas une. */
function busAliasDe(nom){
  // la casse d'origine est gardée (KiCad la distingue) ; la recherche, elle, l'ignore
  const a=(typeof S!=="undefined"&&S.busAlias)||{}, k=String(nom||"").trim().toUpperCase();
  if(!BUS_ALIAS_NOM.test(k))return null;
  const cle=Object.keys(a).find(x=>x.toUpperCase()===k);
  return cle?a[cle]:null;
}
const BUS_ALIAS_INTERDITS=new Set(["__PROTO__","CONSTRUCTOR","PROTOTYPE"]);
/* Membres d'une ligne d'alias : coupés aux virgules hors accolades ({A,B} reste un membre). */
function busAliasMembres(t){
  const out=[];let prof=0,cur="";
  for(const ch of String(t)){
    if(ch==="{")prof++;else if(ch==="}")prof=Math.max(0,prof-1);
    if(ch===","&&!prof){out.push(cur.trim());cur="";}else cur+=ch;
  }
  out.push(cur.trim());
  return out.filter(Boolean);
}
/* Lecture d'un fichier : noms valides, membres en texte court, bornés. */
function busAliasNorm(o){
  const r={};
  if(!o||typeof o!=="object"||Array.isArray(o))return r;
  const vus=new Set();
  for(const [k,v] of Object.entries(o).slice(0,200)){
    const nom=String(k).trim(), K=nom.toUpperCase();
    if(!BUS_ALIAS_NOM.test(nom)||BUS_ALIAS_INTERDITS.has(K)||vus.has(K)||!Array.isArray(v))continue;
    const m=v.filter(x=>typeof x==="string").map(x=>x.trim().slice(0,64)).filter(Boolean).slice(0,256);
    if(m.length){r[nom]=m;vus.add(K);}
  }
  return r;
}
/* Texte de la fenêtre : « NOM = A[0..7], WR » par ligne, et retour. */
function busAliasTexte(a){
  return Object.entries(a||{}).map(([k,v])=>k+" = "+v.join(", ")).join("\n");
}
function busAliasLire(txt){
  const o=Object.create(null), ecarts=[];
  String(txt||"").split(/\r?\n/).forEach((l,i)=>{
    if(!l.trim())return;
    const m=l.match(/^\s*([^=]+?)\s*=\s*(.+)$/);
    if(!m||!BUS_ALIAS_NOM.test(m[1])){ecarts.push("ligne "+(i+1)+" : « NOM = membre, membre… » attendu");return;}
    o[m[1]]=busAliasMembres(m[2]);
  });
  return {alias:busAliasNorm(o),ecarts};
}
function schDevelopperSignauxBus(nomBus,prof){
  if(!nomBus) return [];
  const raw = String(nomBus).trim();
  if(!raw) return [];
  prof=prof||0;
  // un membre qui est lui-même un vecteur ou un alias se développe (alias en boucle : arrêt à 4 niveaux)
  const membre = it => (prof<4 && (busAliasDe(it.replace(/^\{|\}$/g,"")) || /\[/.test(it))) ? schDevelopperSignauxBus(it,prof+1) : [it];

  // 0. Alias du document : NOM ou {NOM} ; 4096 signaux au plus, alias imbriqués compris
  const al = busAliasDe(raw.replace(/^\{\s*|\s*\}$/g,""));
  if(al && prof<4) return al.flatMap(membre).slice(0, 4096);

  // 1. Détection des protocoles standards sans suffixe
  const STANDARDS = {
    "SPI":  ["SPI_MOSI", "SPI_MISO", "SPI_SCK", "SPI_CS"],
    "I2C":  ["I2C_SDA", "I2C_SCL"],
    "UART": ["UART_TX", "UART_RX"],
    "CAN":  ["CAN_H", "CAN_L"],
    "USB":  ["USB_DP", "USB_DM", "VBUS", "GND"]
  };
  const up = raw.toUpperCase();
  if(STANDARDS[up]) return STANDARDS[up].slice();

  // 2. Faisceaux avec accolades : PREFIX{SIG1,SIG2,...} ou {SIG1,SIG2}
  const mBundle = raw.match(/^([A-Za-z_][\w]*)\s*\{\s*([^}]+)\s*\}$/);
  if(mBundle){
    const prefix = mBundle[1];
    const items = mBundle[2].split(",").map(s=>s.trim()).filter(Boolean).flatMap(membre);
    return items.map(it => {
      if(prefix && !it.toUpperCase().startsWith(prefix.toUpperCase()+"_")){
        return prefix + "_" + it;
      }
      return it;
    });
  }
  const mBareBundle = raw.match(/^\{\s*([^}]+)\s*\}$/);
  if(mBareBundle){
    return mBareBundle[1].split(",").map(s=>s.trim()).filter(Boolean).flatMap(membre);
  }

  // 3. Vecteurs avec crochets : PREFIX[START..END] ou PREFIX[START:END]
  const mVec = raw.match(/^([A-Za-z_][\w]*)\s*\[\s*(\d+)\s*(?:\.\.|\:)\s*(\d+)\s*\]$/);
  if(mVec){
    const prefix = mVec[1];
    const start = parseInt(mVec[2], 10);
    const end = parseInt(mVec[3], 10);
    const signals = [];
    if(Math.abs(end - start) > 1023) return [raw];   // D[0..9999999] gelait l'onglet : un bus réel n'a pas mille signaux
    if(start <= end){
      for(let i = start; i <= end; i++) signals.push(prefix + i);
    } else {
      for(let i = start; i >= end; i--) signals.push(prefix + i);
    }
    return signals;
  }

  // 4. Liste séparée par des virgules : CLK,DATA,EN
  if(raw.includes(",")){
    const list = raw.split(",").map(s=>s.trim()).filter(Boolean);
    if(list.length > 1) return list.flatMap(membre);
  }

  // 5. Cas générique : renvoie le nom brut
  return [raw];
}

/**
 * Recherche le segment de bus le plus proche du point (x, y).
 */
function schBusDuPoint(x, y, wires, tol){
  if(!wires) wires = (typeof S !== "undefined" && S.wires) ? S.wires : [];
  const t = tol != null ? tol : (typeof S !== "undefined" && S.scale ? 10/S.scale : 10);
  const t2 = t * t;
  for(let i = wires.length - 1; i >= 0; i--){
    const w = wires[i];
    if(!w.bus) continue;
    const dx = w.x2 - w.x1, dy = w.y2 - w.y1, len2 = dx*dx + dy*dy || 1;
    let u = ((x - w.x1)*dx + (y - w.y1)*dy) / len2;
    u = Math.max(0, Math.min(1, u));
    const px = w.x1 + u*dx, py = w.y1 + u*dy;
    if((px - x)**2 + (py - y)**2 <= t2){
      return { bus: w, index: i, px, py };
    }
  }
  return null;
}

/**
 * Détecte si un fil ordinaire est un piquage sur un bus (une de ses extrémités touche un bus).
 */
function schPiquageSurFil(wire, wires){
  if(!wire || wire.bus) return null;
  if(!wires) wires = (typeof S !== "undefined" && S.wires) ? S.wires : [];
  for(const p of [{x: wire.x1, y: wire.y1, end: 1}, {x: wire.x2, y: wire.y2, end: 2}]){
    const b = schBusDuPoint(p.x, p.y, wires, 2);
    if(b && b.bus !== wire){
      return {
        wire: wire,
        bus: b.bus,
        busName: b.bus.net || "BUS",
        x: p.x,
        y: p.y,
        end: p.end
      };
    }
  }
  return null;
}

/**
 * Liste tous les points de piquage (raccordements fil ordinaire <-> bus) sur la feuille.
 */
function schTousLesPiquages(wires){
  if(!wires) wires = (typeof S !== "undefined" && S.wires) ? S.wires : [];
  const res = [];
  for(const w of wires){
    if(w.bus) continue;
    const piq = schPiquageSurFil(w, wires);
    if(piq) res.push(piq);
  }
  return res;
}

const SCH_PIQUAGE_MEMOIRE = new Map();     // bus → dernier signal piqué ; une Map : « constructor » n'y est pas

/**
 * Retourne l'ensemble des noms de signaux actuellement piqués sur le bus.
 */
function schSignauxOccupesSurBus(busWire, wires){
  if(!wires) wires = (typeof S !== "undefined" && S.wires) ? S.wires : [];
  const occupes = new Set();
  const piqs = schTousLesPiquages(wires);
  const busNet = (busWire && busWire.net) ? busWire.net.toUpperCase() : "";
  for(const p of piqs){
    if(p.wire && p.wire.net){
      if(!busNet || (p.bus && p.bus.net && p.bus.net.toUpperCase() === busNet)){
        occupes.add(p.wire.net);
      }
    }
  }
  return occupes;
}

/**
 * Déduit et suggère automatiquement le prochain signal à dériver lors d'un piquage.
 * Implémente l'auto-incrémentation : si le dernier piquage était D0, suggère D1, puis D2...
 */
function schSuggererProchainSignal(busNom){
  const signaux = schDevelopperSignauxBus(busNom);
  if(!signaux.length) return "SIG0";
  const dernier = SCH_PIQUAGE_MEMOIRE.get(busNom);
  if(!dernier) return signaux[0];

  const idx = signaux.indexOf(dernier);
  if(idx >= 0 && idx + 1 < signaux.length){
    return signaux[idx + 1];
  }
  // Si le dernier se termine par un chiffre (ex: D0, DATA1)
  const mNum = dernier.match(/^(.*?)(\d+)$/);
  if(mNum){
    const prefix = mNum[1];
    const num = parseInt(mNum[2], 10) + 1;
    const candidat = prefix + num;
    if(signaux.includes(candidat)) return candidat;
  }
  return signaux[0];
}

/**
 * Pique un signal précis sur un fil et enregistre l'historique d'incrémentation.
 */
function schPiquerSignal(signalWire, nomSignal, busNom){
  if(!signalWire) return false;
  const sig = String(nomSignal || "").trim();
  if(!sig) return false;
  if(typeof push === "function") push();

  signalWire.net = sig;
  if(busNom){
    SCH_PIQUAGE_MEMOIRE.set(busNom, sig);
  }
  if(typeof touchWires === "function") touchWires();
  if(typeof resolveSplits === "function") resolveSplits();
  if(typeof refreshPanels === "function") refreshPanels();
  if(typeof draw === "function") draw();

  const hint = (typeof document !== "undefined") ? document.getElementById("fHint") : null;
  if(hint){
    hint.textContent = "Signal " + sig + " raccordé au bus " + (busNom || "") + ".";
  }
  return true;
}

function computeNets(comps,wires){
  const parent=new Map();
  function add(k){if(!parent.has(k))parent.set(k,k);return k;}
  function find(k){
    add(k);
    let r=k;
    while(parent.get(r)!==r)r=parent.get(r);
    while(parent.get(k)!==r){const n=parent.get(k);parent.set(k,r);k=n;}
    return r;
  }
  function uni(a,b){a=find(a);b=find(b);if(a!==b)parent.set(a,b);}

  // Séparation stricte : les fils ordinaires s'unissent entre eux via key(x,y),
  // et les segments de bus s'unissent entre eux via "bus:" + key(x,y).
  // Ainsi, deux piquages distincts sur le même bus ne se court-circuitent JAMAIS.
  for(const w of wires){
    if(w.bus){
      uni("bus:" + key(w.x1,w.y1), "bus:" + key(w.x2,w.y2));
    } else {
      uni(key(w.x1,w.y1), key(w.x2,w.y2));
    }
  }

  // index par abscisse / ordonnée des fils ordinaires pour les broches
  const vert=new Map(), horiz=new Map(), obliques=[];
  for(const w of wires){
    if(w.bus) continue; // les broches de composants ne court-circuitent pas le tronc de bus
    if(w.x1===w.x2){if(!vert.has(w.x1))vert.set(w.x1,[]);vert.get(w.x1).push(w);}
    else if(w.y1===w.y2){if(!horiz.has(w.y1))horiz.set(w.y1,[]);horiz.get(w.y1).push(w);}
    else obliques.push(w);   // né d'une rotation (followWires) ou d'un import à 45°
  }
  const pinNodes=[];
  for(const el of comps){
    const def=defOf(el.type);
    allPins(el).forEach((p,i)=>{
      const k=add(key(p.x,p.y));
      pinNodes.push({el,def,i,x:p.x,y:p.y,k});
      const cand=(vert.get(p.x)||[]).concat(horiz.get(p.y)||[],obliques);
      for(const w of cand) if(insideSeg(p,w)) uni(k,key(w.x1,w.y1));
    });
  }

  // revendications de nom
  const claims=[];
  for(const n of pinNodes){
    const src=NAME_SRC[n.el.type];
    if(!src)continue;
    claims.push({k:n.k,name:String(n.el.value||"").trim()||src.def,
                 prio:src.prio,global:!!src.global,isBus:false});
  }
  for(const w of wires){
    const nm=String(w.net||"").trim();
    if(nm && !NET_AUTO.test(nm)){
      const kw = w.bus ? ("bus:" + key(w.x1,w.y1)) : key(w.x1,w.y1);
      claims.push({k:kw,name:nm,prio:1,isBus:!!w.bus});
    }
  }
  const first=new Map();
  for(const cl of claims){
    // clé isolée entre bus et signaux pour éviter qu'un bus nommé "D" et un fil nommé "D" fusionnent
    const kk=(cl.isBus ? "BUS:" : "SIG:") + cl.name.toUpperCase();
    if(first.has(kk))uni(cl.k,first.get(kk));
    else first.set(kk,cl.k);
  }

  // regroupement
  const groups=new Map();
  function net(k){
    const r=find(k);
    let n=groups.get(r);
    if(!n){n={id:r,name:"",names:[],globals:[],named:false,src:0,conflict:false,global:false,
              isBus:String(r).startsWith("bus:"),
              nodes:[],powers:[],wires:[],pts:[]};groups.set(r,n);}
    return n;
  }
  for(const w of wires){
    const kw = w.bus ? ("bus:" + key(w.x1,w.y1)) : key(w.x1,w.y1);
    const n=net(kw);
    n.wires.push(w);
    n.pts.push({x:w.x1,y:w.y1},{x:w.x2,y:w.y2});
  }
  for(const nd of pinNodes){
    const n=net(nd.k);
    n.pts.push({x:nd.x,y:nd.y});
    if(NAME_SRC[nd.el.type])n.powers.push(nd.el);
    else if(nd.def.nc)n.nc=(n.nc||0)+1;      // marqueur « non connecté » (31-erc.js)
    /* `pin` reste le numéro de la broche dans le symbole ; `pad` est la patte
       de l'empreinte où elle tombe (25-brochage.js) — c'est elle que la
       netlist écrit et que le PCB relie. Sans table, les deux coïncident.
       Une broche sur plusieurs pattes (languette « OUT=2/4 ») donne un nœud
       par patte : toutes rejoignent le net. */
    else if(!nd.def.noRef){
      const pads=(typeof brPattes==="function")?brPattes(nd.el,nd.i):[nd.i+1];
      const label=(typeof brNomBroche==="function")?brNomBroche(nd.el,nd.i)
           :((nd.el.pinNames&&nd.el.pinNames[nd.i])||"");
      for(const pad of pads)n.nodes.push({
        ref:nd.el.ref||"?", pin:nd.i+1, id:nd.el.id, pad:pad,
        label:label, x:nd.x, y:nd.y});
    }
  }
  for(const cl of claims){
    const n=net(cl.k);
    if(!n.names.some(x=>x.toUpperCase()===cl.name.toUpperCase()))n.names.push(cl.name);
    if(cl.global&&!n.globals.includes(cl.name.toUpperCase()))n.globals.push(cl.name.toUpperCase());
    if(cl.prio>n.src){n.src=cl.prio;n.name=cl.name;n.global=!!cl.global;}
  }

  // un point isolé (broche sans fil, sonde d'annotation) n'est pas un net
  const list=[], loose=[];
  for(const n of groups.values()){
    n.named=!!n.name;
    n.conflict=n.names.length>1;
    let mx=1e9,my=1e9;
    for(const p of n.pts){if(p.y<my||(p.y===my&&p.x<mx)){my=p.y;mx=p.x;}}
    n.min={x:mx,y:my};
    let best=null;
    for(const w of n.wires) if(!best||segLen(w)>segLen(best))best=w;
    // le fil le plus long porte l'étiquette : c'est aussi lui qui garde ses
    // réglages d'affichage (masquée, déplacée)
    n.anchorWire = best;
    n.anchor = best
      ? {x:(best.x1+best.x2)/2, y:(best.y1+best.y2)/2, vert:best.x1===best.x2}
      : (n.pts.length?{x:n.pts[0].x,y:n.pts[0].y,vert:false}:null);
    if(!n.wires.length && n.nodes.length+n.powers.length<2) loose.push(n);
    else list.push(n);
  }
  // numérotation stable : de haut en bas, puis de gauche à droite
  list.sort((a,b)=>(a.min.y-b.min.y)||(a.min.x-b.min.x));
  /* un nom automatique ne reprend jamais un nom posé (étiquette « N$1 » venue d'Eagle) :
     deux nets du même nom seraient fusionnés par la netlist et le PCB */
  const pris=new Set(list.filter(n=>n.named).map(n=>String(n.name).toUpperCase()));
  let auto=0;
  const suivant=pre=>{let nm;do nm=pre+(++auto);while(pris.has(nm.toUpperCase()));return nm;};
  for(const n of list) if(!n.named) n.name = suivant(n.isBus ? "BUS$" : "N$");

  const byWire=new Map(), byPoint=new Map();
  for(const n of list) for(const w of n.wires) byWire.set(w,n);
  for(const k of parent.keys()){
    const n=groups.get(find(k));
    if(n)byPoint.set(k,n);
  }
  return {list,loose,byWire,byPoint};
}

/* Cache : la signature couvre tout ce qui peut changer la connectivité — fils,
   position/orientation des composants, et valeurs des symboles nommants. */
/* Empreinte d'un composant : tout ce qui peut déplacer une broche ou renommer
   un net. Les positions libres sont résumées par un condensé — les recopier
   entièrement à chaque image coûterait plus cher que le calcul qu'elles
   évitent. */
function posHash(pp){
  let h=0;
  if(Array.isArray(pp))for(const p of pp)h=(h*31+((+p[0])|0)*7+((+p[1])|0)*13)|0;
  return h;
}
function compSig(c){
  return c.type+","+c.x+","+c.y+","+(c.rot|0)+(c.mir?"m":"")+(c.npins||0)+
    (c.icShape==="quad"?"q":c.icShape==="libre"?("f"+posHash(c.pinPos)):"")+
    ((c.icW||c.icHs)?("w"+(c.icW||0)+"/"+(c.icHs||0)):"")+
    (NAME_SRC[c.type]||typeof defOf(c.type).pins==="function"?(","+c.value):"")+   // la valeur d'un CI écarte ses broches
    /* repère, noms et pattes partent dans les nœuds : les changer doit
       refaire les nets, sinon la netlist garderait l'ancien brochage */
    ","+(c.ref||"")+(c.pinMap?",p"+c.pinMap.join("."):"")+
    (c.pinNames?",n"+c.pinNames.join("."):"");
}
let _netCache=null, _netSig="";
function netSig(){
  let s=S.wireVer+"|"+S.wires.length+"|"+S.page+"|"+S.comps.length;
  for(const c of S.comps) s+="|"+compSig(c);
  for(const w of S.wires) if(w.net) s+="|@"+w.x1+","+w.y1+","+w.net;
  return s;
}
function nets(){
  const sig=netSig();
  if(_netCache && _netSig===sig)return _netCache;
  _netCache=computeNets(S.comps,S.wires);
  _netSig=sig;
  return _netCache;
}
/* ---------- vue document : les nets globaux traversent les feuilles ----------
   Le regroupement intra-feuille ne change pas ; seule l'identité change : deux
   nets portant le même nom global, sur deux feuilles, ne font qu'un. */
function pageSig(comps,wires){
  let s=comps.length+"/"+wires.length, h=0;
  for(const c of comps) s+="|"+compSig(c);
  for(const w of wires){
    h=(h+w.x1*3+w.y1*5+w.x2*7+w.y2*11)|0;
    if(w.net)s+="|@"+w.x1+","+w.y1+","+w.net;
  }
  return s+"|"+h;
}
let _docCache=null,_docSig="";
function docNets(){
  const per=[];
  let sig=S.wireVer+"#"+S.page+"#"+S.pages.length;
  S.pages.forEach((p,i)=>{
    const comps=(i===S.page)?S.comps:(p.comps||[]);
    const wires=(i===S.page)?S.wires:(p.wires||[]);
    per.push({page:i,name:p.name,comps,wires});
    sig+="#"+pageSig(comps,wires);
  });
  if(_docCache&&_docSig===sig)return _docCache;
  const sheets=per.map(x=>({page:x.page,name:x.name,
    nets:(x.page===S.page)?nets():computeNets(x.comps,x.wires)}));
  const groups=[], byName=new Map();
  for(const sh of sheets){
    for(const n of sh.nets.list){
      /* tous les noms globaux du net le rattachent, pas seulement le gagnant :
         GND + étiquette globale AGND sur la feuille 1 et AGND seul sur la
         feuille 2 font un seul net. Deux groupes déjà formés qu'un net relie
         fusionnent. */
      const gks=n.globals&&n.globals.length?n.globals:(n.global?[n.name.toUpperCase()]:[]);
      let g=null;
      for(const k of gks){
        const h=byName.get(k);
        if(!h||h===g)continue;
        if(!g){g=h;continue;}
        g.members.push(...h.members);g.nodes.push(...h.nodes);
        for(const pg of h.pages)if(!g.pages.includes(pg))g.pages.push(pg);
        g.conflict=true;
        groups.splice(groups.indexOf(h),1);
        for(const [kk,vv] of byName)if(vv===h)byName.set(kk,g);
      }
      if(!g){
        g={name:n.name,global:gks.length>0,members:[],pages:[],nodes:[],conflict:false};
        groups.push(g);
      }else if(g.name.toUpperCase()!==n.name.toUpperCase())g.conflict=true;
      for(const k of gks)byName.set(k,g);
      g.members.push({page:sh.page,net:n});
      if(!g.pages.includes(sh.page))g.pages.push(sh.page);
      g.conflict=g.conflict||n.conflict;
      for(const nd of n.nodes)g.nodes.push(Object.assign({page:sh.page},nd));
    }
  }
  groups.sort((a,b)=>(a.global!==b.global?(a.global?-1:1)
    :triFr(String(a.name),String(b.name))));
  _docCache={sheets,groups};_docSig=sig;
  return _docCache;
}
/* Le nom qu'un net porte dans la netlist (netlistText), donc au PCB. Le PCB
   fusionne les sections NET de même nom : les noms automatiques (N$1…)
   repartent à 1 sur chaque feuille, et une étiquette locale peut porter le
   nom d'une autre feuille. Un nom local écrit plus d'une fois prend donc le
   numéro de sa feuille, sinon deux nets distincts deviennent un
   court-circuit sur la carte ; un net global garde son nom. Les « " »
   coupaient le nom à la lecture. Contraintes et classes s'y accrochent. */
function nlNom(n){return String(n==null?"":n).replace(/"/g,"_");}
function nlEstBus(g){return !!(g.isBus||(g.members[0]&&g.members[0].net.isBus));}
function nomNetlist(g,D){
  D=D||docNets();
  if(!D._nlOcc){
    D._nlOcc=new Map();
    for(const h of D.groups)if(!nlEstBus(h)){const k=nlNom(h.name);D._nlOcc.set(k,(D._nlOcc.get(k)||0)+1);}
  }
  const k=nlNom(g.name);
  return !g.global&&D._nlOcc.get(k)>1?k+"_f"+(g.pages[0]+1):k;
}
/* idem pour un net de la feuille courante */
function nomNetlistDuNet(net){
  const D=docNets(), g=D.groups.find(h=>h.members.some(m=>m.net===net));
  return g?nomNetlist(g,D):nlNom(net.name);
}
function docGroupOf(net){
  if(!net||!net.global)return null;
  return docNets().groups.find(g=>g.global&&(g.members.some(m=>m.net===net)||
    g.name.toUpperCase()===net.name.toUpperCase()))||null;
}
function sheetList(pages){return pages.map(i=>"f"+(i+1)).join(", ");}
function netAt(x,y){return nets().byPoint.get(key(x,y))||null;}
/* Un point isolé forme un « net » d'un seul nœud : électriquement, ce n'est rien.
   netAtLive ne renvoie que les nets réellement établis. */
function isRealNet(n){return !!n&&(n.wires.length>0||n.nodes.length+n.powers.length>1);}
function netAtLive(x,y){const n=netAt(x,y);return isRealNet(n)?n:null;}
/* Renommer un net = poser un label unique sur son plus long segment.
   Les anciens labels du même net sont retirés pour éviter deux noms rivaux. */
function setNetName(net,name){
  if(!net||!net.wires.length)return false;
  // un nom de bus porte sa liste (ADC{CH0,…,CH7}) : 255 comme à la lecture d'un fichier
  const nm=String(name||"").trim().slice(0,net.isBus?255:32);
  if(net.src>=2 && nm){                 // nom déjà imposé par un symbole
    return false;
  }
  push();
  for(const w of net.wires) delete w.net;
  if(nm && !NET_AUTO.test(nm)){
    let best=net.wires[0];
    for(const w of net.wires) if(segLen(w)>segLen(best))best=w;
    best.net=nm;
  }
  touchWires();
  return true;
}
function selectNet(net){
  if(!net)return;
  clearSel();
  for(const w of net.wires)S.selW.add(w);
  // net sans fil (contact broche à broche) : on sélectionne les composants,
  // sinon le clic n'aurait aucun effet visible
  if(!net.wires.length) for(const nd of net.nodes)S.sel.add(nd.id);
  S.hoverNet=net;                 // halo immédiat, sans attendre un survol
  refreshPanels();draw();
}
