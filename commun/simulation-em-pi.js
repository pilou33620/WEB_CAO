/* =============================================================================
   commun/simulation-em-pi.js
   Simulation EM, famille PI — intégrité de l'alimentation : ce que les
   données d'un composant disent de son alimentation, la chute DC et ses
   rails, l'impédance du PDN Z(ω), le découplage et l'assistant ΔI.

   Découpé de commun/simulation-em.js, dont l'en-tête donne la liste des
   fichiers et leur ordre de chargement : scripts globaux, même portée.
   ============================================================================= */
"use strict";

/* ==========================================================================
   CE QUE LES DONNÉES D'UN COMPOSANT DISENT DE SON ALIMENTATION
   --------------------------------------------------------------------------
   Tension, courant, résistance, rôle de source ou de charge : lus dans ses
   caractéristiques (schéma pour l'éditeur PCB, nomenclature IPC-2581 pour la
   visionneuse) puis dans le catalogue `window.CSV_LIB`. Partagé par les deux
   outils pour la chute DC et sa cascade de rails.
   ========================================================================== */
function pcbParseVolt(val){
  if(val==null)return null;
  const s=String(val);
  /* « 3V3 », « 5V0 » : le V tient lieu de virgule. Pas collé à un autre mot,
     pour ne pas lire une tension au milieu d'une référence. */
  let m=s.match(/(?:^|[^A-Za-z0-9.,])(\d+)V(\d+)(?![A-Za-z0-9])/i);
  if(m)return parseFloat(m[1]+"."+m[2]);
  m=s.match(/(\d+(?:[.,]\d+)?)\s*V(?:DC|AC)?\b/i);        // « 5VDC » compris
  return m?parseFloat(m[1].replace(",",".")):null;
}

function pcbParseCourant(val){
  if(val==null)return null;
  const m=String(val).match(/(\d+(?:[.,]\d+)?)\s*(µA|uA|mA|A)\b/i);
  if(!m)return null;
  const n=parseFloat(m[1].replace(",","."));
  const u=m[2].toLowerCase();
  if(/[uµμ]/.test(u))return n*1e-6;      // µ (U+00B5) et μ grec : « 500 μA » valait 500 A
  if(u.includes("m"))return n*1e-3;
  return n;
}

function pcbParsePuissance(val){
  if(val==null)return null;
  const s=String(val).trim();
  const frac=s.match(/(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)\s*(mW|W)\b/i);
  if(frac){
    const num=parseFloat(frac[1].replace(",","."));
    const den=parseFloat(frac[2].replace(",","."));
    const factor=frac[3].toLowerCase()==="mw"?1e-3:1.0;
    return den!==0?(num/den)*factor:null;
  }
  const m=s.match(/(\d+(?:[.,]\d+)?)\s*(mW|W)\b/i);
  if(!m)return null;
  const n=parseFloat(m[1].replace(",","."));
  return m[2].toLowerCase()==="mw"?n*1e-3:n;
}


function pcbParseFrequence(val){
  if(val==null)return null;
  const m=String(val).match(/(\d+(?:[.,]\d+)?)\s*(kHz|MHz|GHz|Hz)\b/i);
  if(!m)return null;
  const n=parseFloat(m[1].replace(",","."));
  const u=m[2].toLowerCase();
  if(u==="ghz")return n*1e9;
  if(u==="mhz")return n*1e6;
  if(u==="khz")return n*1e3;
  return n;
}

function pcbSpecsComposant(c){
  if(!c)return null;
  const sp=c.specs||{};
  let voltOut=null, voltIn=null, curr=null, power=null, res=null, freq=null;
  let prov=c.specsProvenance || null;
  
  for(const [k,v] of Object.entries(sp)){
    if(v==null || v==="" || v==="xx" || v==="-") continue;
    const kl=k.toLowerCase();
    if((kl.includes("output")||kl.includes("out"))&&kl.includes("volt"))voltOut=voltOut||pcbParseVolt(v);
    else if((kl.includes("supply")||kl.includes("operating")||kl.includes("input")||kl.includes("forward")||kl.includes("rating")||kl.includes("rated")||kl.includes("nom")||kl.includes("tension"))&&kl.includes("volt"))voltIn=voltIn||pcbParseVolt(v);
    else if(kl.includes("resistance"))res=res||simParseResistance(v);
    else if((kl.includes("current")||kl.includes("courant"))&&(kl.includes("supply")||kl.includes("operating")||kl.includes("max")||kl.includes("output")||kl.includes("forward")||kl.includes("rating")||kl.includes("rated")||kl.includes("consommation")||kl.includes("load")||kl.includes("charge")||kl.includes("nom")))curr=curr||pcbParseCourant(v);
    else if(kl.includes("power")||kl.includes("watt")||kl.includes("puissance"))power=power||pcbParsePuissance(v);
    else if(kl.includes("freq")||kl.includes("speed")||kl.includes("clock"))freq=freq||pcbParseFrequence(v);
  }

  if(!prov && (curr!=null || voltOut!=null || voltIn!=null)){
    prov = (sp["Current Rating"]||sp["Voltage Rating"]||sp["current Rating"]||sp["voltage rating"]) ? "catalogue" : "schema";
  }

  // Repli direct sur le catalogue CSV en mémoire si présent
  if((curr==null || (voltOut==null && voltIn==null)) && typeof window!=="undefined" && Array.isArray(window.CSV_LIB)){
    const targetPart=(c.csvPartName||c.mpn||c.value||"").toLowerCase().trim();
    const targetMpn=(c.mpn||c.csvMpn||"").toLowerCase().trim();
    if(targetPart || targetMpn){
      const entry=window.CSV_LIB.find(it=>{
        const p=(it["Part Name"]||"").toLowerCase().trim();
        const pn=(it["Part Number"]||it["Part Number "]||it["MPN"]||"").toLowerCase().trim();
        return (targetPart && p===targetPart) || (targetMpn && pn===targetMpn) || (targetPart && pn===targetPart);
      });
      if(entry){
        const vRating=entry["Voltage Rating"]||entry["voltage rating"]||entry["Voltage"]||"";
        const cRating=entry["current Rating"]||entry["Current Rating"]||entry["current rating"]||"";
        const wRating=entry["wattage"]||entry["Wattage"]||"";
        const fRating=entry["fréquency"]||entry["frequency"]||entry["Frequency"]||"";
        
        if(voltOut==null && voltIn==null && vRating && vRating!=="xx" && vRating!=="-"){
          const parsedV=pcbParseVolt(vRating);
          if(parsedV!=null){
            if(c.type==="regulator"||/^(VR|REG)/i.test(c.ref)) voltOut=parsedV;
            else voltIn=parsedV;
            prov="catalogue";
          }
        }
        if(curr==null && cRating && cRating!=="xx" && cRating!=="-"){
          const parsedI=pcbParseCourant(cRating);
          if(parsedI!=null){
            curr=parsedI;
            prov="catalogue";
          }
        }
        if(power==null && wRating && wRating!=="xx" && wRating!=="-"){
          power=pcbParsePuissance(wRating);
        }
        if(freq==null && fRating && fRating!=="xx" && fRating!=="-"){
          freq=pcbParseFrequence(fRating);
        }
      }
    }
  }
  
  if(voltOut==null&&(c.type==="regulator"||/^(VR|REG|U_REG)/i.test(c.ref))){
    voltOut=pcbParseVolt(c.value)||pcbParseVolt(c.mpn);
    if(voltOut!=null && !prov) prov="schema";
  }
  if(voltIn==null){
    voltIn=pcbParseVolt(c.value);
    if(voltIn!=null && !prov) prov="schema";
  }
  if(res==null&&(c.type==="resistor"||/^R/i.test(c.ref))){
    res=simParseResistance(c.value);
  }
  
  const estSource=(c.type==="vcc"||c.type==="regulator"||
                   /^(VR|REG|PWR|BAT|J|CON|U_REG)/i.test(c.ref)||
                   (voltOut!=null&&voltOut>0));
  const estCharge=!estSource&&(c.type==="ic"||c.type==="led"||c.type==="diode"||/^(U|IC|MCU|D|LED)/i.test(c.ref));
  
  let courantConsomme=curr;
  if(courantConsomme==null&&power!=null&&(voltIn||voltOut||3.3)>0){
    courantConsomme=power/(voltIn||voltOut||3.3);
    if(courantConsomme!=null && !prov) prov="schema";
  }

  /* Surcharge issue de l'analyse des motifs de circuits du schéma */
  try {
    const rawDc = typeof sessionStorage !== "undefined" && sessionStorage.getItem("web_cao_courants_dc");
    if (rawDc) {
      const listDc = JSON.parse(rawDc);
      if (Array.isArray(listDc)) {
        const match = listDc.find(x => (x.composant === c.ref || x.source === c.ref));
        if (match) {
          if (courantConsomme == null && match.courant_ma != null) {
            if (estCharge || match.role === "charge") {
              courantConsomme = match.courant_ma / 1000.0;
              prov="motif";
            }
          }
          if (match.tension_v != null) {
            if (estSource) { voltOut = match.tension_v; prov="motif"; }
            else if (voltIn == null) { voltIn = match.tension_v; prov="motif"; }
          }
        }
      }
    }
  } catch (_) {}

  if(courantConsomme==null&&estCharge){
    if(c.type==="led"||/^D/i.test(c.ref))courantConsomme=0.015;
    else courantConsomme=0.030;
    prov="defaut";
  } else if(!prov) {
    prov="defaut";
  }
  
  const par = typeof pcbParasitesComposant === "function" ? pcbParasitesComposant(c) : null;
  if (par) {
    if (par.dcr != null && res == null && (c.type === "inductor" || /^(L|FB|BEAD|SELF)/i.test(c.ref))) {
      res = par.dcr;
      if (!prov || prov === "defaut") prov = par.provenance;
    }
  }

  return {
    ref:c.ref,
    type:c.type,
    value:c.value,
    mpn:c.mpn||"",
    manufacturer:c.manufacturer||"",
    voltOut:voltOut,
    voltIn:voltIn,
    tension:voltOut||voltIn||3.3,
    courant:courantConsomme,
    courantSortie:estSource?(curr||1.0):null,
    resistance:res,
    dcr: par ? par.dcr : null,
    isat: par ? par.isat : null,
    esr: par ? par.esr : null,
    esl: par ? par.esl : null,
    inductance: par ? par.l : null,
    capacite: par ? par.c : null,
    puissance:power,
    frequence:freq,
    estSource:estSource,
    estCharge:estCharge,
    specs:sp,
    provenance:prov,
    pinNames:c.pinNames||{}
  };
}

/* La tension écrite dans un nom de net : +3V3, 1V8, 5V, VCC_3.3V, V3P3.
   LE MODULE, PAS LE SIGNE : « -12V » rend 12, exprès. Tout ce qui s'en sert
   compte en valeur absolue — `simDCRoleRegulateur` compare à un Vout de
   catalogue lu sans signe (un 7905 sur « -5V » deviendrait une entrée), la
   cascade divise par Vin (un Vin négatif donne un courant négatif, pris pour
   « aucun consommateur »), et la chute comme son pourcentage se rapportent à
   la consigne (négative, tout serait « dans le budget »). Sur un rail négatif,
   la chute en mV et en % de 12 V est la même qu'à +12 V. */
function simDCTensionNet(n){
  const s=String(n||"");
  let m=s.match(/(\d+)[Vv](\d+)/);
  if(m)return parseFloat(m[1]+"."+m[2]);
  m=s.match(/(?:^|[^A-Za-z])[Vv](\d+)[Pp](\d+)(?!\d)/);        // « V3P3 », « V1P8_AUX »
  if(m)return parseFloat(m[1]+"."+m[2]);
  m=s.match(/(\d+)[Pp](\d+)\s*[Vv](?![A-Za-z])/);          // « 3P3V », « 1P8V »
  if(m)return parseFloat(m[1]+"."+m[2]);
  m=s.match(/(\d+(?:[.,]\d+)?)\s*[Vv](?![A-Za-z])/);
  return m?parseFloat(m[1].replace(",",".")):null;
}

/* Une broche de régulateur est-elle son entrée ou sa sortie ? Le nom de
   broche d'abord, puis la tension lue dans le nom du net face à Vout.
   ponytail: heuristique de noms ; sans nom de broche ni tension lisible, la
   broche reste une sortie, comme avant. */
function simDCRoleRegulateur(fp,c,sp,pinNom,net){
  if(!sp||!sp.estSource||c.type==="vcc"||/^(J|CON|BAT|PWR)/i.test(fp.ref))return "sortie";
  if(/^(P?VIN|IN\b|VI\b|VCC|VBAT|VDD|VS\b|VSUP)/i.test(pinNom||""))return "entree";
  if(/^(VOUT|OUT|VO\b|SW|LX)/i.test(pinNom||""))return "sortie";
  const v=simDCTensionNet(net), vo=sp.voltOut;
  if(v!=null&&vo!=null)return Math.abs(v-vo)<=0.1*vo?"sortie":"entree";
  return "sortie";
}

const SIM_DC_SERIE_DEFAUT={ferrite:0.05, fusible:0.1};

/* Familles de régulateurs linéaires. Les voisins de nom à découpage restent
   dehors : LTC78xx, TPS61085, LT1765, ADP1613. */
const SIM_DC_LINEAIRES=new RegExp(["LDO","(?<!LTC|\\d)7[89][LMT]?\\d\\d","(?<!\\d)1(?:117|08[4-6])",
  "LM[1-3]17","LM337","LM29[34]","LP29","LP38[5-7]","LP39[89]","LP59","TLV7","TPS7[0-9A]","TC1[0-2]\\d\\d",
  "AP21","AP7","MCP1[78]","MIC(?:29|39|52|55)","XC62","ME62","HT7[1-5]","RT9[01]","SPX3819","SGM20","STLQ",
  "LD[23]9","LD[KL]\\d","NC[PV][1357]\\d\\d(?!\\d)","LT176[1-4]","LT196[1-5]","LT30",
  "ADP(?:12|15|16\\d(?!\\d)|17|33|71)"].join("|"),"i");

/* Le rendement d'un régulateur : 1 pour un linéaire (Iin = Iout), 0,85 pour
   un découpage. ponytail: reconnu au nom ; un champ par régulateur si ça ne
   suffit pas. */
function simDCRendement(c){
  const s=[c.mpn,c.value,c.ref,c.type].join(" ");
  return SIM_DC_LINEAIRES.test(s)
    ? 1 : 0.85;
}

function simParseResistance(val){
  if(val==null) return null;
  const pkgCodes = ["0402", "0603", "0805", "1206", "1210", "1812", "2010", "2512", "0201", "01005"];
  /* Le code boîtier sort AVANT la lecture, où qu'il soit : « 0402 10k »
     se lisait 402 Ω. */
  const s=String(val).trim().split(/\s+/).filter(t=>!pkgCodes.includes(t)).join(" ");
  if(!s) return null;

  // 1. Valeur numérique pure (ex: "560", "22", "1000", "4.7")
  if(/^\d+(?:[.,]\d+)?$/.test(s)){
    return parseFloat(s.replace(",", "."));
  }

  // 1b. Nombre décimal, multiplicateur et unité facultatifs : 4.7k, 2,2M,
  //     10 kohm, 4.7 Ω, 47R. Testé AVANT les codes 4K7 / 22R ci-dessous : leur
  //     \b accrochait après la virgule décimale, et « 4.7k » devenait « 7k »
  //     (7000 Ω), « 2.2M » 2 MΩ, « 10 kohm » 10 Ω.
  //     « m » minuscule vaut milli, comme en SPICE : un shunt « 10m » ou
  //     « 10 mΩ » fait 0,01 Ω ; le méga s'écrit « M » ou « meg ».
  //     La valeur s'arrête au premier blanc : « 4.7k 1% » est 4,7 kΩ, sa
  //     tolérance ne la fait pas retomber sur les codes ci-dessous (7000 Ω).
  const mDec = s.match(/^(\d+(?:[.,]\d+)?)\s*(k|K|MEG|Meg|meg|M|m)?\s*(?:ohms?|Ohms?|OHMS?|Ω|R|E)?(?=\s|$)/);
  if(mDec){
    const u = mDec[2] || "";
    const mult = (u === "k" || u === "K") ? 1e3 : (u === "m" ? 1e-3 : (u ? 1e6 : 1));
    return parseFloat(mDec[1].replace(",", ".")) * mult;
  }

  // 2. Format R standard : 4R7 -> 4.7, 22R -> 22, 0R5 -> 0.5, 22R0 -> 22.0
  //    « E » majuscule vaut « R » (330E, 4E7) ; « e » reste hors lecture.
  const mCode = s.match(/\b(\d+)[rRE](\d*)\b/);
  if(mCode){
    const dec = mCode[2] ? ("." + mCode[2]) : "";
    return parseFloat(mCode[1] + dec);
  }

  // 3. Format K standard : 4K7 -> 4700, 10K -> 10000, 10K5 -> 10500
  const mCodeK = s.match(/\b(\d+)[kK](\d*)\b/);
  if(mCodeK){
    const dec = mCodeK[2] ? ("." + mCodeK[2]) : "";
    return parseFloat(mCodeK[1] + dec) * 1000;
  }

  // 4. Format M standard : 1M -> 1e6, 2M2 -> 2.2e6 ; « m » minuscule =
  //    milli (4m7 -> 0,0047 Ω), comme en SPICE
  const mCodeM = s.match(/\b(\d+)([mM])(\d*)\b/);
  if(mCodeM && !/ohm/i.test(s)){
    const dec = mCodeM[3] ? ("." + mCodeM[3]) : "";
    return parseFloat(mCodeM[1] + dec) * (mCodeM[2] === "m" ? 1e-3 : 1e6);
  }

  // 5. Format R préfixe : R10 -> 0.10, R050 -> 0.050
  const mPreR = s.match(/\b[rR](\d+(?:[.,]\d+)?)\b/);
  if(mPreR){
    return parseFloat("0." + mPreR[1].replace(",", ""));
  }

  // 6. Format avec unité explicite : "560 ohm", "22 Ω", "4.7 kohm", "10k"
  const mUnit = s.match(/(\d+(?:[.,]\d+)?)\s*(k|meg|m|r|ohm|Ω)/i);
  if(mUnit){
    const n = parseFloat(mUnit[1].replace(",", "."));
    const u = mUnit[2];
    if(u === "k" || u === "K") return n * 1000;
    if(/^meg$/i.test(u) || u === "M") return n * 1e6;
    if(u === "m") return n * 1e-3;             // mΩ, mohm : milli
    return n;
  }

  // 7. Nombre isolé ne correspondant pas à un code boîtier (0402, 0603, etc.)
  const allNums = s.match(/\b\d+(?:[.,]\d+)?\b/g);
  if(allNums){
    for(const numStr of allNums){
      if(["0402", "0603", "0805", "1206", "1210", "1812", "2010", "2512", "0201", "01005"].includes(numStr)) continue;
      const n = parseFloat(numStr.replace(",", "."));
      if(n >= 0) return n;
    }
  }

  return null;
}

/* ===========================================================================
   L'ANALYSE « CHUTE DC » (IR drop), famille PI

   CE QUE C'EST. Pas de l'électromagnétisme : un problème résistif sur les
   formes de cuivre, sans fréquence — `rust/dc_solver`, un réseau de
   résistances sur une trame carrée et un gradient conjugué. Vérifié contre
   ρL/(Wt), qui se pose à la main : 16 cas dans `rust/dc_solver/tests/banc_dc.rs`.

   LE VOCABULAIRE, ET IL EST CELUI DU SCHÉMA. Deux sortes de bornes, et elles
   ne se règlent pas avec la même grandeur :

     · une SOURCE est une alimentation — un régulateur, une arrivée de
       connecteur. On lui règle sa TENSION, en volts.
     · une CHARGE est un consommateur. On lui règle le COURANT qu'il tire, en
       ampères.

   Autant de l'une et de l'autre qu'on veut. Le calcul rend alors CE QUI ARRIVE
   à chaque charge — « il reste 3,29 V à U5.1 » —, ce qui est la question qu'on
   se pose vraiment devant une carte.

   D'OÙ VIENNENT LES COURANTS. Pas du PCB, et pas encore du schéma : de
   l'utilisateur. Attendre que le schéma porte la consommation de chaque
   composant, c'était n'avoir aucune analyse DC du tout.

   POURQUOI PAS LE MOTEUR MoM, puisqu'il est là. Parce qu'il ne répond pas à
   cette question : MoM résout la SECTION d'une ligne pour son impédance, à une
   fréquence donnée. La chute continue n'a pas de fréquence — c'est un problème
   résistif sur des surfaces, et le résoudre par un réseau de résistances est
   exact, pas approché : un barreau y redonne ρL/(Wt) à 0,000 %.

   LE CHANGEMENT DE COUCHE N'EST PAS UNE OPTION. Le net des deux pastilles
   décide du cuivre envoyé : ses pistes, ses zones, ses pastilles et SES VIAS,
   sur toutes les couches. Dès qu'un via du net existe, le courant peut le
   prendre, et c'est le solveur qui dit quelle part le prend vraiment. Le
   panneau rend ensuite CE QUE CHAQUE VIA A PORTÉ — c'est le seul chiffre qui
   permette de décider d'en doubler un.

   L'ÉCHAUFFEMENT NE VIENT PLUS D'UNE CHARTE. IPC-2221 ne connaît que la
   section du conducteur : elle ignore le stratifié et les plans, c'est-à-dire
   les deux seuls chemins par lesquels la chaleur part vraiment, et elle rend
   une couche interne 4,83 fois plus chaude qu'une externe — ce que la campagne
   IPC-2152 a mesuré faux. Le solveur résout donc l'ÉTALEMENT dans la carte,
   et il lui faut pour cela trois cotes que l'empilage porte des deux côtés :
   la conductivité du laminé, l'épaisseur de stratifié, et le cuivre qui étale
   effectivement. C'est l'adaptateur qui les fournit (`thermique`), et le champ
   « Stratifié » du panneau qui l'emporte pour λ — aucun fichier de CAO ne le
   porte. LA CHARTE RESTE CALCULÉE ET RENDUE À CÔTÉ : quand les deux s'écartent,
   c'est que la carte évacue, et c'est ce qu'on veut savoir. Voir
   `simDCThermique` et `rust/dc_solver`.

   L'ADAPTATEUR :

     dcBornes()        -> {source, reference}, chacune {nom, x, y, couche, net}
                          ou null. Relues à chaque affichage : une pastille
                          effacée doit disparaître du panneau.
     dcChoisir(role)   -> arme la désignation ; le clic suivant sur la carte
                          choisit la pastille et rappelle simDCBorneChoisie()
     dcOublier(role)   -> efface une borne, ou les deux si role est absent
     cuivreDC(opts)    -> {polygones, vias, sources, references, net, bornes,
                          thermique?, notes?} ou {erreur, conseil}
     dcCoucheProposee()-> le rang de cuivre que CET outil propose de peindre :
                          sa couche active, ou celle de la charge. Ce n'est
                          qu'une proposition — la fiche peut en choisir une
                          autre, voir `simDCCouchePeinte`.
     dcNomCouche(rang) -> son nom, pour la liste de la fiche. Facultatif : à
                          défaut, le rang.

   avec, EN MILLIMÈTRES comme tout le reste du document d'échange :

     polygones   [{vertices:[[x,y],…], couche, net, epaisseur, trou?}]
     vias        [{x, y, couche_a, couche_b, percage, placage, hauteur, net,
                   repere}]
     sources     [{couche, net, courant, x, y | boite:[x0,y0,x1,y1]}]
     references  [{couche, net, tension, x, y | boite:[x0,y0,x1,y1]}]
     thermique   {k_stratifie (W/(m·K)), epaisseur_stratifie, cuivre_etaleur}
     notes       ce que l'outil sait du modèle et que le serveur ne peut pas
                 deviner : empilage incomplet, portées de perçage supposées

   `trou` retire du cuivre au lieu d'en poser : c'est une découpe de plan.
   ========================================================================== */

/* La chute par net, telle que le solveur la rend. `SIM.resDC` porte aussi
   `cartes`, une carte de chaleur par couche, que l'outil peut peindre s'il
   déclare `peindreDC()`. */
function simCorpsDC(){
  return ''+
  '<div class="pnl-bar">'+
    '<span class="pnl-lbl">Ajouter</span>'+
    '<button class="tb mini" id="simDCAddSrc" '+
            'title="Une SOURCE est une alimentation — un régulateur, une '+
            'arrivée de connecteur. On lui règle sa TENSION, en volts. '+
            'Cliquez ici, puis la pastille sur la carte.">'+
            '+ source (V)</button>'+
    '<button class="tb mini" id="simDCAddRef" '+
            'title="Une CHARGE est un consommateur. On lui règle le COURANT '+
            'qu\'il tire, en ampères. Cliquez ici, puis la pastille sur la '+
            'carte. Un rail qui nourrit dix composants en porte dix.">'+
            '+ charge (A)</button>'+
    '<button class="tb mini" id="simDCImportSch" '+
            'title="Importer automatiquement les sources et charges depuis les composants du schéma pour le net sélectionné">⚡ Du schéma</button>'+
    '<button class="tb mini" id="simDCRaz" '+
            'title="Oublier toutes les bornes">Effacer</button>'+
    simXtCase("simDCMasse","masse",
      "Calculer aussi le RETOUR par la masse : chaque charge rend son courant "+
      "par les broches de masse de son composant, la masse des sources est à "+
      "0 V. On lit alors la tension que voit vraiment le composant, rail moins "+
      "masse. Le cuivre de masse entre dans le calcul, qui s'alourdit.")+
  '</div>'+
  '<div id="simDCListe"></div>'+
  /* LA RANGÉE QUI PORTE « Calculer » RESTE quand les réglages se replient :
     c'est ici que le bouton vit, au milieu de la trame, et le replier
     laisserait un panneau qu'on ne peut plus lancer. */
  /* LE STRATIFIÉ EST UNE ENTRÉE DU CALCUL, pas un réglage d'affichage : c'est
     lui qui décide de la température. Il est donc dans la même rangée que la
     trame, à côté du bouton qui lance. */
  '<div class="pnl-bar">'+
    '<span class="pnl-lbl">Stratifié</span>'+
    simChamp("simDCLambda","La conductivité thermique du stratifié, DANS LE "+
                           "PLAN — c'est elle qui décide de l'échauffement, "+
                           "parce que c'est latéralement que la chaleur s'en "+
                           "va. LAISSEZ VIDE pour 0,8 W/(m·K), le FR-4 "+
                           "courant. Un Rogers en vaut 0,3 à 0,6, un "+
                           "substrat céramique ou à âme métallique dix à "+
                           "cent fois plus — et la température s'en trouve "+
                           "divisée d'autant.")+
    '<span class="simU">W/(m·K)</span>'+
  '</div>'+
  /* LA RANGÉE QUI PORTE « Calculer » RESTE quand les réglages se replient :
     c'est ici que le bouton vit, au milieu de la trame, et le replier
     laisserait un panneau qu'on ne peut plus lancer. */
  '<div class="pnl-bar simBarFixe">'+
    '<span class="pnl-lbl">Trame</span>'+
    simChamp("simDCPas","Le côté du carreau de maillage, en millimètres — la "+
                        "finesse du calcul. LAISSEZ VIDE : elle est choisie "+
                        "pour que la forme la plus étroite du cuivre reçoive "+
                        "au moins "+SIM_DC_CARREAUX_MINI+" carreaux dans sa largeur, ce qui est "+
                        "ce qu'il faut pour qu'une résistance veuille dire "+
                        "quelque chose. N'y touchez que pour raffiner un "+
                        "rétrécissement, ou pour alléger un calcul trop lourd.")+
    '<span class="simU">mm</span>'+
    '<button class="tb mini on" id="simDCGo" '+
            'title="Calculer la chute de tension continue">▶ Calculer</button>'+
    '<button class="tb mini" id="simDCTous" '+
            'title="Chaque rail du schéma, l\'un après l\'autre : sources, '+
            'charges, composants en série et entrées de régulateur importées, '+
            'puis une ligne par rail avec son verdict. Vos bornes sont rendues '+
            'à la fin.">▶ Tous les rails</button>'+
    /* L'EXPORT : le .csv pour joindre à un dossier, le .json pour rejouer.
       Les deux vivent sur la rangée qui RESTE quand les réglages se replient :
       on exporte le résultat qu'on regarde, pas celui d'avant. */
    '<button class="tb mini" id="simDCCsv" '+
            'title="Les tableaux du résultat, à joindre à un dossier de '+
            'fabrication ou à ouvrir dans un tableur : les bornes, les nets, '+
            'le pire point et le détail via par via, avec les réglages qui '+
            'les ont produits.">.csv</button>'+
    '<button class="tb mini" id="simDCJson" '+
            'title="Le problème ET le résultat, en un seul fichier : les '+
            'réglages, le cuivre envoyé, et ce que le solveur a rendu. Il se '+
            'rejoue et il se compare : c’est ce qu’on garde quand on change '+
            'une piste et qu’on veut savoir ce que ça a changé.">'+
            '.json</button>'+
  '</div>'+
  /* LES BUDGETS. Ils ne changent aucun calcul : ils donnent son sens au
     verdict. Sans eux, la fiche répète des chiffres sans jamais dire si la
     carte tient — et c'est pourtant la seule question qu'on lui pose. */
  '<div class="pnl-bar">'+
    '<span class="pnl-lbl">Budget</span>'+
    simChamp("simDCMaxChute","La chute admise à la charge la plus mal servie, "+
                             "en pour-cent de la tension de source. Cinq "+
                             "pour cent est l'usage sur un rail logique ; un "+
                             "régulateur à faible marge en demande moins.")+
    '<span class="simU">%</span>'+
    simChamp("simDCMaxDT","L'échauffement admis, en degrés au-dessus de "+
                          "l'ambiante. Dix degrés est l'usage. Un écart de "+
                          "température vaut autant en kelvins qu'en degrés "+
                          "Celsius : c'est le même nombre.")+
    '<span class="simU">°C</span>'+
  '</div>'+
  /* LA TENUE DES VIAS ET LA DENSITÉ ADMISE, comme les « propriétés de carte »
     du Power Analyzer d'Altium. Vide : chaque via est jugé sur SON tube
     (IPC-2221, couche interne, au budget d'échauffement), et la densité ne
     l'est pas — son pic dépend de la trame. */
  '<div class="pnl-bar">'+
    '<span class="pnl-lbl">Tenue</span>'+
    simChamp("simDCMaxVia","Le courant admis par via, en ampères. LAISSEZ "+
                           "VIDE : chaque via est jugé sur la section de son "+
                           "tube (perçage et placage), par IPC-2221 en couche "+
                           "interne, au budget d'échauffement ci-dessus.")+
    '<span class="simU">A/via</span>'+
    simChamp("simDCMaxJ","La densité de courant admise, en A/mm². Vide : non "+
                         "jugée. Le pic de densité croît quand on affine la "+
                         "trame (angle vif) : un dépassement est une alerte "+
                         "sur l'endroit, pas un verdict.")+
    '<span class="simU">A/mm²</span>'+
  '</div>'+
  /* L'AMBIANTE NE CHANGE AUCUN CALCUL — l'échauffement est un ÉCART, et il ne
     dépend pas de la température de départ tant que la conductivité du cuivre
     est prise à 20 °C. Elle sert à écrire le point chaud en ABSOLU, seul
     chiffre qu'on puisse mettre en face d'un Tg ou d'une cote de boîtier. */
  '<div class="pnl-bar">'+
    '<span class="pnl-lbl">Ambiante</span>'+
    simChamp("simDCAmbiante","La température autour de la carte, en degrés "+
                             "Celsius. Elle ne change RIEN au calcul — "+
                             "l'échauffement est un écart — et sert à écrire "+
                             "le point le plus chaud en absolu : c'est lui "+
                             "qu'on compare au Tg du stratifié ou à la cote "+
                             "d'un boîtier. Dans un coffret fermé, ce n'est "+
                             "pas la température de la pièce.")+
    '<span class="simU">°C</span>'+
  '</div>'+
  '<div class="pnl-bar">'+
    '<span class="pnl-lbl">Carte</span>'+
    simCarteDCListe()+
    /* LE VOILE, AVEC SON INTERRUPTEUR. Il s'allumait dès qu'une carte
       existait et le seul moyen d'en sortir était de changer d'onglet. Ici il
       est ÉTEINT d'office : la carte de chute ne peint qu'un net sur une
       couche, et voiler la carte entière autour d'un fil enlève le contexte
       qui sert à lire le résultat. Voir `simVoileActif`. */
    simXtCase("simDCVoile","estomper le reste",
      "Estomper tout le cuivre qui n'est PAS dans ce calcul, pour que la "+
      "carte de chaleur ressorte. Éteint d'office ici : la chute ne se peint "+
      "que sur un net et sur une seule couche, et le reste de la carte — les "+
      "autres couches du même net, le connecteur, le composant alimenté — "+
      "est ce qui sert à lire le résultat.")+
  '</div>';
}

/* CE QUE LA CARTE MONTRE, en liste. Les trois grandeurs arrivent ensemble du
   serveur : en changer ne relance rien, cela ne coûte qu'une image. */
function simCarteDCListe(){
  let h='<select class="simU simUSel" id="simDCQuoi" title="La grandeur '+
        'peinte sur le cuivre analysé.">';
  for(const g of SIM_DC_GRANDEURS)
    h+='<option value="'+g.cle+'">'+esc(g.nom)+'</option>';
  return h+"</select>";
}

function simBrancherDC(){
  const btn=simEl("simDCGo");
  if(btn)btn.onclick=simDCLancer;
  const tous=simEl("simDCTous");
  if(tous){
    if(!(SIM_ED&&typeof SIM_ED.dcRails==="function"))tous.style.display="none";
    else tous.onclick=simDCTousLesRails;
  }
  const q=simEl("simDCQuoi");
  if(q){
    q.value=SIM.dcQuoi;
    q.onchange=()=>{
      simDCRepeindre(q.value);
      simRendre();
    };
  }
  /* LES BUDGETS ET LE STRATIFIÉ. Les deux premiers ne relancent rien — ils ne
     changent que le verdict, donc un rendu suffit. Le troisième est une ENTRÉE
     du calcul : le changer sans relancer laisserait un λ affiché qui n'est pas
     celui du chiffre, ce qui est la pire des deux moitiés. On le dit dans la
     fiche plutôt que de relancer dans le dos de l'utilisateur. */
  const nb=(id,cle)=>{
    const e=simEl(id);
    if(!e)return;
    e.value=simNbLibre(SIM.dcBudget[cle]);
    e.onchange=()=>{
      const v=simLireNb(e.value);
      if(v>0)SIM.dcBudget[cle]=v;
      e.value=simNbLibre(SIM.dcBudget[cle]);
      simRendre();
    };
  };
  const csv=simEl("simDCCsv");
  if(csv)csv.onclick=simDCExportCsv;
  const js=simEl("simDCJson");
  if(js)js.onclick=simDCExportJson;
  nb("simDCMaxChute","chute");
  nb("simDCMaxDT","dt");
  /* VIDE VEUT DIRE « PAS DE VALEUR IMPOSÉE », donc pas par `nb`, qui garde
     l'ancienne valeur quand on efface le champ. */
  for(const [id,cle] of [["simDCMaxVia","via"],["simDCMaxJ","densite"]]){
    const e=simEl(id);
    if(!e)continue;
    e.placeholder=(cle==="via")?"auto":"—";
    e.value=SIM.dcBudget[cle]>0?simNb(SIM.dcBudget[cle],2):"";
    e.onchange=()=>{
      const v=simLireNb(e.value);
      SIM.dcBudget[cle]=(v>0)?v:null;
      e.value=SIM.dcBudget[cle]?simNb(SIM.dcBudget[cle],2):"";
      simRendre();
    };
  }
  /* L'AMBIANTE PEUT ÊTRE NÉGATIVE — une carte dans un coffret extérieur —,
     donc elle ne passe pas par `nb`, qui refuse ce qui n'est pas positif. */
  const amb=simEl("simDCAmbiante");
  if(amb){
    amb.value=simNbLibre(SIM.dcAmbiante);
    amb.onchange=()=>{
      const v=simLireNb(amb.value);
      if(isFinite(v))SIM.dcAmbiante=v;
      amb.value=simNbLibre(SIM.dcAmbiante);
      simRendre();
    };
  }
  const lam=simEl("simDCLambda");
  if(lam){
    lam.placeholder="0,8";
    lam.value=SIM.dcLambda||"";
    lam.onchange=()=>{SIM.dcLambda=lam.value||"";simRendre();};
  }
  simBrancherVoile("simDCVoile","dc");
  const as=simEl("simDCAddSrc");
  if(as)as.onclick=()=>simDCArmer("source");
  const ar=simEl("simDCAddRef");
  if(ar)ar.onclick=()=>simDCArmer("charge");
  const bis=simEl("simDCImportSch");
  if(bis){
    if(!SIM_ED||typeof SIM_ED.dcImporterSchema!=="function"){
      bis.style.display="none";
    }else{
      if(SIM_ED.dcImporterNom)bis.textContent=SIM_ED.dcImporterNom;
      bis.onclick=async ()=>{
        const r=await SIM_ED.dcImporterSchema();
        if(r&&r.erreur){
          SIM.erreurDC=r.erreur;
        }else if(r&&r.message){
          if(typeof SIM_ED.astuce==="function")SIM_ED.astuce(r.message);
          SIM.erreurDC="";
        }
        simRendre();
      };
    }
  }
  const masse=simEl("simDCMasse");
  if(masse){
    const lab=masse.parentNode;
    if(!(SIM_ED&&typeof SIM_ED.dcMasse==="function")){
      if(lab)lab.style.display="none";
    }else{
      masse.checked=!!SIM_ED.dcMasse();
      masse.onchange=()=>{SIM_ED.dcMasse(masse.checked);simRendre();};
    }
  }
  const raz=simEl("simDCRaz");
  if(raz)raz.onclick=()=>{
    if(SIM_ED&&SIM_ED.dcOublier)SIM_ED.dcOublier();
    simDCOublier();
    SIM.erreurDC="";
    simRendre();
  };
  /* PAS DE VALEUR D'USINE : le champ vide veut dire « choisis-la ». Y écrire
     0,2 mm d'office, c'était imposer une finesse qui ne convient ni à une
     piste de 0,15 mm — deux carreaux, une résistance qui ne veut rien dire —
     ni à un plan de cinquante millimètres, qu'elle fait payer cher pour rien. */
  const pas=simEl("simDCPas");
  if(pas)pas.placeholder="auto";
  simRendre();
}

/* Armer la désignation d'une borne. Le panneau ne fait que le demander : c'est
   la carte qui reçoit le clic, parce que c'est elle qui sait ce qu'il y a
   dessous. */
function simDCArmer(role){
  if(!(SIM_ED&&SIM_ED.dcChoisir))return;
  SIM_ED.dcChoisir(role);
  simRendre();
}

/* Rappelée par l'outil quand une borne vient d'être choisie. */
function simDCBorneChoisie(){
  simRendre();
}

/* ===========================================================================
   LA LISTE DES BORNES

   POURQUOI UNE LISTE, ET PAS DEUX CHAMPS. La première version n'acceptait
   qu'une source et une référence, ce qui décrit un cas et un seul : un
   régulateur, un consommateur. Un net d'alimentation en nourrit dix, et la
   chute que chacun voit dépend de ce que TIRENT LES AUTRES — c'est même tout
   l'intérêt du calcul. Deux champs obligeaient à dix calculs séparés, dont
   aucun n'aurait été juste.

   PLUSIEURS RÉFÉRENCES ONT AUSSI UN SENS : deux régulateurs en parallèle, ou
   un connecteur d'alimentation à deux broches. Le solveur les tient toutes à
   leur tension et répartit le courant entre elles.
   ========================================================================== */
/* ==========================================================================
   L'UNITÉ D'UNE BORNE, ET POURQUOI ELLE SE CHOISIT
   --------------------------------------------------------------------------
   « 0,00025 A » NE S'ÉCRIT PAS, ET NE SE RELIT PAS. Les deux champs étaient en
   volts et en ampères, fermes : un rail de 1,8 V dont on veut vérifier une
   chute de quelques millivolts se règle en volts sans dommage, mais un
   consommateur en veille tire 250 µA, et il fallait taper 0,00025 puis le
   relire à l'écran pour compter les zéros. C'est exactement la faute qui ne
   se voit pas : ni refus, ni champ vide, seulement un facteur dix.

   LA VALEUR STOCKÉE RESTE EN VOLTS ET EN AMPÈRES, toujours : c'est ce que
   `cuivreDC()` met dans le document, et le solveur ne connaît que le SI.
   L'unité ne vit que dans l'affichage — et sur la borne, pour qu'elle survive
   à un re-clic.

   EN CHANGER GARDE LE NOMBRE ÉCRIT : 250 passé de A en mA vaut 250 mA. C'est
   la règle des unités de fréquence du panneau (`simChampUnite`), et deux
   règles opposées dans le même panneau feraient de chaque changement d'unité
   un pari.
   ========================================================================== */
const SIM_DC_UNITES_V=[{cle:"V", f:1}, {cle:"mV", f:1e-3}];
const SIM_DC_UNITES_A=[{cle:"A", f:1}, {cle:"mA", f:1e-3}, {cle:"µA", f:1e-6}];
function simDCUnites(b){
  return (b&&b.role==="source")?SIM_DC_UNITES_V:SIM_DC_UNITES_A;
}
function simDCUnite(b){
  const liste=simDCUnites(b);
  return liste.find(u=>u.cle===(b&&b.unite))||liste[0];
}

function simRendreBornes(){
  const el=simEl("simDCListe");
  if(!el)return;
  const bornes=(SIM_ED&&SIM_ED.dcBornes)?SIM_ED.dcBornes():[];
  if(!bornes.length){
    el.innerHTML='<p class="simNote">Aucune borne.<br>'+
      '<b>Source</b> = l\'alimentation, on lui règle sa <b>tension</b> (V).<br>'+
      '<b>Charge</b> = un consommateur, on lui règle le <b>courant</b> qu\'il '+
      'tire (A).<br>Il en faut au moins une de chaque.</p>';
    return;
  }
  let h='';
  bornes.forEach((b,k)=>{
    const src=b.role==="source";
    const prov = b.provenance || "defaut";
    let bTxt = "Défaut", bSty = "background:#374151; color:#9ca3af; border:1px solid #4b5563;";
    if(prov === "catalogue" || prov === "lib"){
      bTxt = "LIB";
      bSty = "background:rgba(56,189,248,0.15); color:#38bdf8; border:1px solid #0284c7;";
    } else if(prov === "recherche" || prov === "api"){
      bTxt = "API";
      bSty = "background:rgba(192,132,252,0.15); color:#c084fc; border:1px solid #9333ea;";
    } else if(prov === "motif"){
      bTxt = "Motif";
      bSty = "background:rgba(96,165,250,0.15); color:#60a5fa; border:1px solid #2563eb;";
    } else if(prov === "manuel"){
      bTxt = "Manuel";
      bSty = "background:rgba(251,191,36,0.15); color:#fbbf24; border:1px solid #d97706;";
    } else if(prov === "datasheet"){
      bTxt = "DS";
      bSty = "background:rgba(236,72,153,0.15); color:#f472b6; border:1px solid #db2777;";
    }
    const bTip = "Origine : " + prov + (b.nbBroches > 1 ? (" (Partagé sur " + b.nbBroches + " broches)") : "");

    h+='<div class="pnl-bar">'+
       '<span class="pnl-lbl" title="'+(src
          ? "Alimentation : sa tension est imposée"
          : "Consommateur : son courant est imposé")+'">'+
       (src?"source":"charge")+'</span>'+
       '<span class="simBadge" style="font-size:9.5px; font-weight:700; padding:1px 5px; border-radius:3px; margin-right:4px; line-height:1; cursor:default; '+bSty+'" title="'+esc(bTip)+'">'+bTxt+'</span>'+
       /* LE REPERE SE RENOMME, ET C'EST TOUT L'INTERET. « pastille 32.1 ;
          72.34 » est ce que le fichier sait dire ; ce n'est pas ce que la
          carte veut dire. Sur cinq bornes, deux couples de coordonnees ne se
          distinguent plus a l'oeil, et le tableau du resultat les reprend
          telles quelles : la charge la plus mal servie s'appelait « pastille
          32.1 ; 72.34 » au lieu de « U7 VDD ».

          C'EST UN CHAMP, PAS UNE ETIQUETTE, et le nom voyage jusqu'au
          document (`repere`) donc jusqu'au resultat et a l'export. */
       simChampTexte("simDCNom"+k,b.nom,
          "Le nom de cette borne, tel qu'il apparaitra dans le tableau du "+
          "resultat et dans l'export. Renommez-la : « U7 VDD » se lit, "+
          "« pastille 32.1 ; 72.34 » se compte. Videz le champ pour "+
          "retrouver le nom que la carte propose.",
          "net "+(b.net||"aucun")+", couche "+(b.couche+1))+
       /* LE MÊME CHAMP QUE PARTOUT AILLEURS DANS LE PANNEAU, par la même
          fonction : il portait son `<input>` à la main, donc sans la classe
          `simChamp`, donc sans la monospace ni la largeur du reste. */
       simChamp("simDCV"+k,(src
          ? "La TENSION que cette alimentation impose."
          : "Le COURANT que ce composant tire."))+
       simDCListeUnite("simDCU"+k,b)+
       '<button class="tb mini" id="simDCDel'+k+'" '+
       'title="Retirer cette borne">×</button>'+
       '</div>';
  });
  el.innerHTML=h;
  bornes.forEach((b,k)=>{
    const u=simDCUnite(b);
    /* LE NOM. Vide, on retombe sur celui que la carte propose — c'est la
       sortie de secours d'un nom qu'on a raté, et elle doit exister : sans
       elle, un champ effacé laisserait une borne sans identité dans le
       tableau et dans l'export. */
    const nm=simEl("simDCNom"+k);
    if(nm){
      nm.value=b.nom||"";
      nm.onchange=()=>{
        const v=String(nm.value||"").trim();
        if(v){b.nom=v;b.renomme=true;}
        else{b.renomme=false;}
        simRendre();
      };
    }
    const ch=simEl("simDCV"+k);
    if(ch){
      ch.value=simNbLibre(b.valeur/u.f);
      ch.onchange=()=>{
        const v=simLireNb(ch.value);
        b.provenance = "manuel";
        if(SIM_ED.dcValeur)
          SIM_ED.dcValeur(k,isFinite(v)?v*simDCUnite(b).f:0);
        simRendre();
      };
    }
    const su=simEl("simDCU"+k);
    if(su){
      /* L'UNITÉ COURANTE POSÉE EN JS, comme la grandeur de la carte
         (`simBrancherDC`) et comme le champ juste au-dessus. L'attribut
         `selected` de la chaîne HTML suffirait dans un navigateur ; le poser
         ici est ce qui rend l'état LISIBLE — et vérifiable — depuis le
         panneau, quel que soit le DOM sous lequel il tourne. */
      su.value=u.cle;
      su.onchange=()=>{
        /* LE NOMBRE ÉCRIT RESTE, l'unité change : 250 passé de mA en µA
           vaut 250 µA. C'est le champ qu'on relit, comme une saisie. */
        b.unite=su.value;
        if(ch&&ch.onchange)ch.onchange();
        else simRendre();
      };
    }
    const del=simEl("simDCDel"+k);
    if(del)del.onclick=()=>{
      if(SIM_ED.dcOublier)SIM_ED.dcOublier(k);
      simDCOublier();
      SIM.erreurDC="";
      simRendre();
    };
  });
}

/* La liste d'unités d'une borne : des volts pour une source, des ampères pour
   une charge. Elle a l'allure des autres listes d'unités du panneau
   (`simChampUnite`) et le même contrat — en changer garde le nombre écrit. */
function simDCListeUnite(id,b){
  const liste=simDCUnites(b), courante=simDCUnite(b).cle;
  const quoi=(b.role==="source")?"la tension imposée":"le courant tiré";
  let h='<select class="simU simUSel" id="'+id+'" title="'+
        esc("Unité de "+quoi+". En changer garde le nombre écrit : "+
               "250 passé de A en mA vaut 250 mA.")+'">';
  for(const u of liste)
    h+='<option value="'+u.cle+'"'+(u.cle===courante?" selected":"")+">"+
       u.cle+"</option>";
  return h+"</select>";
}


/* ===========================================================================
   LA FINESSE DE LA TRAME, CHOISIE TOUTE SEULE

   CE QUE LA TRAME EST. Le solveur découpe le cuivre en carreaux carrés et
   relie les voisins par une conductance. Le pas est le côté du carreau.

   POURQUOI ELLE NE DOIT PAS ÊTRE UN RÉGLAGE. Trop grossière, la forme la plus
   étroite ne reçoit qu'un ou deux carreaux : sa résistance sort de la position
   de deux points, pas de sa géométrie, et le solveur refuse carrément en
   dessous de quatre. Trop fine, le nombre de nœuds va comme 1/pas² et le
   calcul rampe pour une précision dont personne n'a besoin sur un plan.
   Entre les deux, la bonne valeur se DÉDUIT du cuivre — il n'y a rien à
   deviner.

   LA RÈGLE : HUIT carreaux dans la largeur de la forme la plus étroite.

   POURQUOI HUIT ET NON QUATRE, qui est le seuil du mailleur. Parce que la
   largeur que le solveur VOIT est quantifiée par la trame : selon la phase du
   cuivre sur la grille, une piste tombe sur n ou n+1 carreaux. À quatre, c'est
   ±12 % sur la largeur — et l'échauffement va en A^(−0,725/0,44), donc ±19 %
   sur la température. Mesuré : la même piste de 0,5 mm rendait 0,60 mm de
   section au pas de 0,15 et 0,50 mm au pas de 0,125, soit 15,45 K contre
   20,87 — un rapport de 0,740, exactement (0,5/0,6)^1,6477. À huit carreaux
   l'écart tombe de moitié, pour quatre fois plus de nœuds ; c'est le prix
   d'un chiffre qu'on peut lire.

   IL EN RESTE UNE INCERTITUDE, et il faut la connaître : ±6 % sur la largeur
   vue, donc une dizaine de pour cent sur la température de la forme la plus
   fine. Les formes plus larges, elles, sont bien mieux résolues.

   LE GARDE-FOU : si cette finesse-là demande plus de nœuds que le solveur n'en
   accepte, on l'élargit — et on le DIT, parce qu'à partir de là les
   rétrécissements les plus fins ne sont plus décrits.
   ========================================================================== */
const SIM_DC_CARREAUX_MINI=8;      // dans la largeur de la forme la plus fine
const SIM_DC_NOEUDS_CIBLE=250000;  // MAX_NOEUDS de dc_solver est à 400 000
/* ===========================================================================
   DEUX BUDGETS, ET LE SECOND MANQUAIT — CE QUI RENDAIT LE CALCUL IMPOSSIBLE
   ---------------------------------------------------------------------------
   `mailler()` refuse SUR DEUX CRITÈRES, et cette fonction n'en connaissait
   qu'un :

     · le nombre de NŒUDS, c'est-à-dire de carreaux DE CUIVRE
       (`len(cases) > MAX_NOEUDS`, 400 000) — c'est le coût réel du calcul, et
       c'est ce que `SIM_DC_NOEUDS_CIBLE` borne avec de la marge ;
     · la taille de la GRILLE, `nx * ny * couches > MAX_NOEUDS * 4`
       (1 600 000) — un refus sec, sur la BOÎTE ENGLOBANTE de tout le cuivre
       envoyé, cuivre ou pas.

   LES DEUX QUANTITÉS N'ONT RIEN À VOIR, et c'est ce qui piégeait. Un rail
   d'alimentation sur une vraie carte couvre une grande boîte avec peu de
   cuivre : une piste fine d'un bout à l'autre, deux plages, des pastilles. La
   forme la plus étroite fait 0,3 mm, donc le pas tombait à 0,04 mm ; l'aire de
   cuivre, elle, ne fait que quelques dizaines de mm², donc le premier budget
   était tenu haut la main — 30 000 nœuds sur 250 000 — et la page laissait
   passer. La grille, elle, faisait 875 × 1177 sur 4 couches, soit
   4,1 MILLIONS de carreaux, et le serveur refusait :

       « Trame trop fine : 875 x 1177 carreaux sur 4 couche(s). »

   Un refus que l'utilisateur ne pouvait pas corriger en connaissance de cause,
   puisque le pas qui l'a produit avait été choisi par l'outil.

   LES DEUX BUDGETS S'APPLIQUENT DONC, et on retient le pas le PLUS GRAND des
   deux. La marge de 0,8 sur le plafond de grille couvre le `ceil()` et le
   « + 1 » par axe que `mailler` ajoute.
   =========================================================================== */
const SIM_DC_CARREAUX_MAX=1600000;   // MAX_NOEUDS * 4 de dc_solver
const SIM_DC_MARGE_GRILLE=0.8;       // le ceil() et le +1 par axe de mailler

/* La largeur d'une forme : sa plus petite étendue, mesurée en travers de
   chacune de ses arêtes. Le petit côté de la boîte n'est la bonne largeur que
   pour une piste droite : à 45°, une piste de 0,2 mm sur 10 passait pour 7 mm
   et la trame la coupait en morceaux.
   shortcut: au-delà de 64 sommets (pastille ronde, plan), le petit côté de la
   boîte, à revoir si un long polygone oblique à nombreux sommets passe par ici. */
function simDCLargeur(v,boite){
  if(v.length>64)return boite;
  let mini=boite;
  for(let i=0,j=v.length-1;i<v.length;j=i++){
    const dx=v[i][0]-v[j][0], dy=v[i][1]-v[j][1], l=Math.hypot(dx,dy);
    if(!(l>1e-9))continue;
    let bas=Infinity,haut=-Infinity;
    for(const p of v){ const t=(p[0]*dy-p[1]*dx)/l; if(t<bas)bas=t; if(t>haut)haut=t; }
    if(haut-bas>1e-6&&haut-bas<mini)mini=haut-bas;
  }
  return mini;
}
function simDCFinesse(polygones){
  const pleins=(polygones||[]).filter(g=>!g.trou&&g.vertices&&
                                          g.vertices.length>=3);
  if(!pleins.length)return null;
  let mini=Infinity, aireCuivre=0;
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  const couches=new Set();
  for(const g of pleins){
    couches.add(g.couche);
    let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity;
    for(const v of g.vertices){
      if(v[0]<a)a=v[0]; if(v[0]>c)c=v[0];
      if(v[1]<b)b=v[1]; if(v[1]>d)d=v[1];
    }
    /* L'AIRE RÉELLE DE LA FORME, par la formule du lacet. C'est elle qui dit
       combien de carreaux le maillage coûtera — la boîte englobante de tout le
       cuivre, elle, compte le vide entre deux pistes éloignées et ferait
       élargir la trame pour rien. Des formes qui se recouvrent sont comptées
       deux fois : l'estimation penche du côté prudent, ce qui est le bon
       côté pour un budget. */
    let lacet=0;
    for(let i=0,j=g.vertices.length-1;i<g.vertices.length;j=i++)
      lacet+=(g.vertices[j][0]*g.vertices[i][1]
              -g.vertices[i][0]*g.vertices[j][1]);
    aireCuivre+=Math.abs(lacet)/2;
    /* LE PETIT CÔTÉ de la forme, dans SON orientation, est sa largeur : pour le
       quadrilatère d'un tronçon de piste c'est sa largeur de cuivre, pour une
       pastille son plus petit diamètre, pour un plan c'est grand — et c'est
       juste, un plan n'impose aucune finesse. */
    const court=simDCLargeur(g.vertices,Math.min(c-a,d-b));
    if(court>1e-6&&court<mini)mini=court;
    if(a<x0)x0=a; if(c>x1)x1=c;
    if(b<y0)y0=b; if(d>y1)y1=d;
  }
  if(!isFinite(mini))return null;

  const fine=mini/SIM_DC_CARREAUX_MINI;
  const nc=Math.max(couches.size,1);
  /* Le cuivre EFFECTIF, borné par la boîte : deux quadrilatères qui se
     recouvrent ne font pas plus de cuivre que la surface qu'ils occupent. */
  const boite=Math.max((x1-x0)*(y1-y0),1e-9)*nc;
  const aire=Math.max(Math.min(aireCuivre,boite),1e-9);
  /* LE PAS QUE CHAQUE BUDGET IMPOSE. Voir le bloc au-dessus des constantes :
     le premier compte les carreaux DE CUIVRE, le second ceux de la GRILLE, et
     les deux n'ont rien à voir sur une carte réelle. */
  const parNoeuds=Math.sqrt(aire/SIM_DC_NOEUDS_CIBLE);
  const parGrille=Math.sqrt(boite/(SIM_DC_CARREAUX_MAX*SIM_DC_MARGE_GRILLE));
  const pas=Math.max(fine,parNoeuds,parGrille);
  let note="";
  if(pas>fine){
    /* QUI A ÉLARGI, ET POURQUOI. « Trame élargie » sans le motif ne se
       conteste pas : sur une grande carte peu remplie c'est la GRILLE qui
       borne, et la réponse est de restreindre la portée ; sur un plan dense
       c'est le nombre de nœuds, et la réponse est de découper le calcul. Deux
       causes, deux gestes. */
    const cause=(parGrille>=parNoeuds)
      ? "la boîte englobante du cuivre envoyé ("+simNb(x1-x0,1)+" × "+
        simNb(y1-y0,1)+" mm sur "+nc+" couche(s)) demanderait plus de "+
        "carreaux de grille que le solveur n'en accepte"
      : "le cuivre analysé demanderait plus de nœuds que le solveur n'en "+
        "accepte";
    note="Trame élargie à "+simNb(pas,3)+" mm pour tenir le calcul : "+cause+
         ". La forme la plus étroite ("+simNb(mini,3)+" mm) n'y reçoit que "+
         simNb(mini/pas,1)+" carreau(x), et les rétrécissements plus fins "+
         "qu'elle ne sont pas décrits.";
  }
  return {pas:pas, mini:mini, couches:nc, formes:pleins.length,
          fine:fine, parNoeuds:parNoeuds, parGrille:parGrille,
          trous:(polygones||[]).length-pleins.length, note:note};
}

/* ===========================================================================
   LA CARTE DE POTENTIEL

   CE QU'ON PEINT, ET CE QU'ON REFUSE DE PEINDRE. Le serveur rend aussi
   `cartes` — une grille régulière de 120 × 120 par couche, interpolée AU PLUS
   PROCHE. On ne s'en sert pas : cette grille couvre la BOÎTE ENGLOBANTE du
   cuivre, et hors du cuivre elle porte le potentiel du nœud le plus proche.
   La peindre telle quelle étalerait de la couleur sur du vide — une chute
   affichée là où il n'y a pas de conducteur. On peint donc les NŒUDS, un
   carreau de trame chacun : exactement le cuivre qui a été calculé, et rien
   d'autre.

   UNE IMAGE PRÉ-CALCULÉE, PAS DES MILLIERS DE RECTANGLES. Un maillage courant
   porte des dizaines de milliers de nœuds ; les redessiner à chaque
   rafraîchissement rendrait la vue inutilisable. On construit donc UNE image
   par couche, à la résolution de la trame — un pixel par carreau —, et le
   canevas ne fait plus que l'étirer.

   LA TEINTE ÉVITE LE ROUGE, ET C'EST DÉLIBÉRÉ. `SIM_Z_ROUGE` vaut exactement
   la couleur d'erreur du DRC, et la carte d'impédance s'y confond déjà (voir
   docs/HISTORIQUE_DEVELOPPEMENT.md). Celle-ci va du CYAN (au potentiel de référence) au VIOLET puis
   à l'AMBRE (le plus loin) : trois teintes qu'aucun autre calque n'emploie,
   donc lisibles par-dessus un DRC allumé.
   ========================================================================== */

/* LES TROIS GRANDEURS QU'ON PEUT PEINDRE, et ce qu'elles disent.

   LA CHUTE NE DIT PAS TOUT, et c'est la raison d'être des deux autres. Une
   piste peut tenir sa chute et fondre quand même : c'est la SECTION qui
   chauffe, pas la longueur. Un rétrécissement de deux millimètres ne pèse
   presque rien sur la tension — mesuré : +6 % — et il multiplie la
   température par TROIS. Aucun contrôle géométrique ne le voit non plus, parce
   que la piste y respecte sa largeur minimale.

   `cle` est le tableau que le serveur rend, un nombre par nœud ; `unite` et
   `facteur` disent comment l'écrire. */
/* ==========================================================================
   L'ÉCHAUFFEMENT S'ÉCRIT EN DEGRÉS CELSIUS, ET C'EST L'UNITÉ DE LA NORME
   --------------------------------------------------------------------------
   UN ÉCART DE TEMPÉRATURE VAUT AUTANT EN KELVINS QU'EN DEGRÉS CELSIUS : les
   deux échelles ont le même pas, seule leur origine diffère. « +6 K » et
   « +6 °C » sont donc le MÊME nombre et la MÊME grandeur, et le choix entre
   les deux n'est qu'une question de lecture.

   IPC-2221 ET IPC-2152 ÉCRIVENT TOUTES DEUX LEURS CHARTES EN °C — « temperature
   rise in °C » —, et c'est en degrés Celsius que se lisent les cotes contre
   lesquelles on compare : le Tg d'un stratifié, la température maximale d'un
   boîtier, le déclassement d'un condensateur. Écrire des kelvins obligeait à
   convertir de tête un nombre qui ne change pas, ce qui est le pire des
   frottements : inutile et quand même fatigant.

   ET LE POINT CHAUD EST DONNÉ EN ABSOLU. Un écart ne se compare à rien tout
   seul : « +6 °C » ne dit pas si la piste tient. L'ambiante se saisit dans le
   panneau (20 °C d'office), et la fiche écrit la température du point le plus
   chaud à côté de son écart. C'est ce chiffre-là qu'on met en face d'un Tg.
   ========================================================================== */
const SIM_DC_GRANDEURS=[
  {cle:"echauffement", nom:"Échauffement (étalement)", unite:"°C", facteur:1, dec:2,
   aide:"La montée en température au-dessus de l'ambiante, par ÉTALEMENT "+
        "dans la carte : la conduction du stratifié et des plans de cuivre, "+
        "que la campagne IPC-2152 a mesurée. C'est le modèle physique principal "+
        "(chiffre indépendant de la finesse du maillage). C'est un ÉCART, et un écart vaut "+
        "autant en kelvins qu'en degrés Celsius — les deux normes l'écrivent "+
        "en °C."},
  {cle:"densite", nom:"Densité", unite:"A/mm²", facteur:1, dec:1,
   aide:"Le courant par unité de section. Elle montre OÙ le courant se "+
        "presse ; à un angle vif elle est singulière, donc son maximum "+
        "dépend du maillage — c'est un repère, pas un chiffre."},
  {cle:"potentiel", nom:"Potentiel", unite:"mV", facteur:1e3, dec:2,
   aide:"La tension en chaque point du cuivre. L'écart d'un bout à l'autre "+
        "est la chute."},
  /* LA CHARTE, PEINTE À CÔTÉ. Elle n'est pas là par nostalgie : c'est la
     comparaison qui apprend quelque chose. Là où les deux cartes se
     ressemblent, la carte n'évacue rien et le stratifié ne sert à rien ; là
     où elles s'écartent, c'est un plan qui travaille — et ce sont ces
     endroits-là qu'on ne peut pas deviner de la géométrie. */
  {cle:"echauffement_ipc2221", nom:"Réf. IPC-2221", unite:"°C",
   facteur:1, dec:2,
   aide:"La même montée, lue sur la charte historique IPC-2221 : un "+
        "conducteur ISOLÉ à l'air calme, sans stratifié ni plan. Elle "+
        "ignore donc tout ce qui refroidit la carte, et sert de référence comparative "+
        "empirique normative. À comparer avec l'étalement, pas à lire comme équivalent."}
];
function simDCGrandeur(cle){
  return SIM_DC_GRANDEURS.find(g=>g.cle===(cle||SIM.dcQuoi))
         ||SIM_DC_GRANDEURS[0];
}

/* La rampe, en trois arrêts. `t` va de 0 (au potentiel de référence) à 1 (le
   point le plus éloigné électriquement). */
const SIM_DC_RAMPE=[[ 34,197,213],    // cyan   : on est à la référence
                    [124, 92,214],    // violet : à mi-chemin
                    [240,166, 46]];   // ambre  : le pire point du net
function simDCCouleur(t){
  const u=Math.max(0,Math.min(1,t))*(SIM_DC_RAMPE.length-1);
  const k=Math.min(SIM_DC_RAMPE.length-2,Math.floor(u)), f=u-k;
  const a=SIM_DC_RAMPE[k], b=SIM_DC_RAMPE[k+1];
  return [Math.round(a[0]+(b[0]-a[0])*f),
          Math.round(a[1]+(b[1]-a[1])*f),
          Math.round(a[2]+(b[2]-a[2])*f)];
}

/* Peint-on ? Il faut l'onglet DC ouvert ET un résultat. La carte d'impédance
   et celle-ci ne s'affichent jamais ensemble : elles répondent à deux
   questions, et superposées on ne saurait plus laquelle. */
function simDCActif(){
  return SIM.ouvert&&SIM.analyse==="dc"&&!!SIM.resDC&&!!SIM.dcImages;
}

/* Les images, une par couche, construites une fois pour toutes à l'arrivée du
   résultat. Rend {images:Map(couche -> {canvas,x0,y0,pas,nx,ny}), vmin, vmax}
   ou null. `fabrique` crée un canevas hors écran — le DOM du banc d'essai n'en
   fournit pas toujours, et l'absence doit se traduire par « on ne peint pas »,
   pas par une pile d'appels. */
function simDCConstruireImages(res,fabrique,quoi){
  if(!res||!res.noeuds||!res.noeuds.length)return null;
  const g=simDCGrandeur(quoi);
  const v=res[g.cle]||[], pas=res.pas||0.2;
  if(v.length!==res.noeuds.length)return null;
  let vmin=Infinity,vmax=-Infinity;
  for(const x of v){if(x<vmin)vmin=x;if(x>vmax)vmax=x;}
  if(!(isFinite(vmin)&&isFinite(vmax)))return null;
  const etendue=(vmax-vmin)||1;

  /* Un groupe par couche : peindre deux potentiels l'un sur l'autre les
     mélangerait sans le dire. */
  const par=new Map();
  res.noeuds.forEach((n,i)=>{
    const c=n[2];
    if(!par.has(c))par.set(c,{x0:Infinity,y0:Infinity,x1:-Infinity,y1:-Infinity,
                             idx:[]});
    const g=par.get(c);
    g.idx.push(i);
    if(n[0]<g.x0)g.x0=n[0]; if(n[0]>g.x1)g.x1=n[0];
    if(n[1]<g.y0)g.y0=n[1]; if(n[1]>g.y1)g.y1=n[1];
  });

  const images=new Map();
  for(const [c,g] of par){
    const nx=Math.round((g.x1-g.x0)/pas)+1, ny=Math.round((g.y1-g.y0)/pas)+1;
    if(!(nx>0&&ny>0)||nx*ny>4e6)continue;
    const cv=fabrique(nx,ny);
    if(!cv)return null;
    const ctx=cv.getContext("2d");
    if(!ctx)return null;
    const img=ctx.createImageData(nx,ny);
    const d=img.data;
    for(const i of g.idx){
      const n=res.noeuds[i];
      const ix=Math.round((n[0]-g.x0)/pas);
      /* PAS DE MIROIR ICI, et c'est le contrat de `drawImage` qui le dit :
         `drawImage(img, x0, y0, w, h)` pose la LIGNE 0 de l'image au y
         MINIMUM de la destination, et la dernière ligne au maximum. La ligne 0
         porte donc le monde en y0, comme la colonne 0 porte le monde en x0.

         La première version retournait l'image « parce que l'écran a son y
         vers le bas ». C'est vrai de l'ÉCRAN, pas de la destination : on
         dessine en coordonnées MONDE, et la transformation du canevas s'occupe
         du reste — d'autant qu'elle n'est pas la même dans les deux outils,
         `setTransform(s,0,0,s,…)` côté éditeur et `(s,0,0,-s,…)` côté
         visionneuse. Retourner ici, c'était retourner DEUX fois là où le
         canevas retourne déjà, et zéro fois là où il ne retourne pas : la
         carte sortait en miroir des deux côtés, et un défaut d'alimentation se
         lisait à l'opposé de là où il est. */
      const iy=Math.round((n[1]-g.y0)/pas);
      if(ix<0||iy<0||ix>=nx||iy>=ny)continue;
      const rgb=simDCCouleur((v[i]-vmin)/etendue);
      const o=(iy*nx+ix)*4;
      d[o]=rgb[0]; d[o+1]=rgb[1]; d[o+2]=rgb[2]; d[o+3]=255;
    }
    ctx.putImageData(img,0,0);
    images.set(c,{canvas:cv, x0:g.x0-pas/2, y0:g.y0-pas/2,
                  w:nx*pas, h:ny*pas});
  }
  return images.size?{images:images, vmin:vmin, vmax:vmax, quoi:g.cle}:null;
}

/* Reconstruire pour une autre grandeur. Le calcul n'est pas refait : les
   tableaux arrivent ensemble, changer de carte ne coûte qu'une image. */
function simDCRepeindre(quoi){
  SIM.dcQuoi=simDCGrandeur(quoi).cle;
  SIM.dcImages=(SIM.resDC&&SIM_ED&&SIM_ED.canevasHorsEcran)
    ? simDCConstruireImages(SIM.resDC,SIM_ED.canevasHorsEcran,SIM.dcQuoi)
    : null;
  if(SIM_ED&&SIM_ED.redessiner)SIM_ED.redessiner();
}

/* TOUT CE QU'UN RÉSULTAT DC TRAÎNE DERRIÈRE LUI, oublié en un seul endroit.
   Il était recopié à quatre endroits, et la copie du bouton « Effacer » avait
   déjà pris du retard sur les autres : un champ qui s'ajoute à l'état est un
   champ qu'on oublie dans trois des quatre lignes, et il survit alors à son
   résultat — une couche peinte qui n'existe plus dans le suivant, par
   exemple.

   `erreurDC` N'EN FAIT PAS PARTIE, et c'est voulu : les trois appels de
   `simDCLancer` posent un refus PUIS jettent le résultat, et l'effacer ici
   emporterait la phrase qui vient d'être écrite. C'est au bouton « Effacer »,
   qui n'a rien à dire, de la retirer aussi. */
function simDCOublier(){
  SIM.resDC=null;
  SIM.dcImages=null; SIM.dcFinesse=null; SIM.dcIndex=null; SIM.dcSonde=null;
  SIM.dcCouche=null; SIM.dcNotes=[];
}

/* ==========================================================================
   QUELLE COUCHE SE PEINT, ET QUI LE DÉCIDE
   --------------------------------------------------------------------------
   IL EN FAUT UNE, ET UNE SEULE : superposer deux potentiels les mélangerait
   sans le dire — deux nets à 3,3 V et à 1,2 V se peindraient l'un sur l'autre
   dans la même échelle de couleurs, et le résultat aurait l'air d'une carte.

   CE QUI NE MARCHAIT PAS. L'outil la choisissait seul, et il n'avait pas le
   même à dire : l'éditeur PCB peint sa couche ACTIVE, ce qui est juste puisque
   c'est celle qu'on route ; la visionneuse, qui affiche toutes les couches à
   la fois et n'en a pas d'active, prenait celle de la PREMIÈRE CHARGE POSÉE.
   Sur un rail qui traverse la carte — et c'est le cas ordinaire d'un calcul de
   chute —, on ne pouvait donc jamais voir la couche où ça chauffe : il fallait
   effacer les bornes et les reposer dans un autre ordre pour changer de
   couche, ce qui relance le calcul pour rien.

   CE QUI LA REMPLACE : l'outil PROPOSE, l'utilisateur DISPOSE. `SIM.dcCouche`
   à `null` veut dire « celle que l'outil propose » ; une valeur veut dire
   « celle-là », et elle n'est retenue que si le résultat porte effectivement
   une image pour elle — sans quoi un changement de sélection laisserait le
   panneau désigner une couche absente, donc ne rien peindre du tout.
   ========================================================================== */
function simDCCouchePeinte(defaut){
  const im=SIM.dcImages&&SIM.dcImages.images;
  if(!im)return defaut;
  if(SIM.dcCouche!=null&&im.has(SIM.dcCouche))return SIM.dcCouche;
  return defaut;
}

/* Les couches que le résultat porte, dans l'ordre de l'empilage. C'est la
   liste que le sélecteur propose : les couches du MAILLAGE et non celles de la
   carte — une couche sans cuivre du net n'a rien à montrer. */
function simDCCouchesPeintes(){
  const im=SIM.dcImages&&SIM.dcImages.images;
  return im?[...im.keys()].sort((a,b)=>a-b):[];
}

/* Le tracé, appelé par le canevas des deux outils. `couche` est le rang de
   cuivre à montrer — celui que l'outil affiche. */
function simDCTrace(c,couche){
  if(!simDCActif())return;
  const e=SIM.dcImages.images.get(couche);
  if(!e)return;
  c.save();
  c.globalAlpha=0.85;
  /* PAS DE LISSAGE : un carreau de trame est un carreau, et l'interpoler
     inventerait un dégradé entre deux nœuds qui n'ont rien entre eux. */
  c.imageSmoothingEnabled=false;
  /* EN COORDONNÉES MONDE, et rien d'autre. Le rectangle va de (x0, y0) à
     (x0+w, y0+h) du monde ; la transformation du canevas — qui n'est pas la
     même dans les deux outils — le pose ensuite où il faut à l'écran. */
  try{c.drawImage(e.canvas,e.x0,e.y0,e.w,e.h);}catch(_){}
  c.restore();
}


/* ===========================================================================
   LA SONDE : LA VALEUR SOUS LE CURSEUR

   POURQUOI ELLE MANQUAIT. Une carte de chaleur montre OÙ, jamais COMBIEN : on
   voit que ça chauffe là, sans savoir si c'est deux degrés ou quarante. Le
   tableau donne le pire point de chaque net, et c'est tout — pour tout le
   reste il fallait deviner à la couleur. Or ce qu'on veut savoir devant une
   carte, c'est « et ICI, ça fait combien ».

   ELLE NE LIT PAS L'IMAGE, ELLE LIT LE RÉSULTAT. Repasser par le pixel peint
   ferait relire une couleur pour en redéduire un nombre — deux conversions,
   deux arrondis, et une valeur qui ne serait plus celle du solveur. On va
   chercher le NŒUD, et on rend SA valeur.

   HORS DU CUIVRE, RIEN. Pas de zéro, pas de valeur du voisin le plus proche :
   il n'y a pas de conducteur là, donc il n'y a pas de valeur. Inventer la plus
   proche, c'est ce que fait la grille interpolée du serveur, et c'est
   précisément ce qu'on a refusé de peindre.
   ========================================================================== */

/* La table du carreau vers le nœud. Les nœuds sont posés sur une grille de pas
   `res.pas` ancrée au coin du maillage : on indexe donc par le rang du carreau
   et non par la coordonnée, qui ne se compare pas au flottant près. */
function simDCIndexer(res){
  if(!res||!res.noeuds||!res.noeuds.length)return null;
  const pas=res.pas||0.2;
  let xmin=Infinity, ymin=Infinity;
  for(const n of res.noeuds){
    if(n[0]<xmin)xmin=n[0];
    if(n[1]<ymin)ymin=n[1];
  }
  const table=new Map();
  res.noeuds.forEach((n,i)=>{
    table.set(n[2]+"|"+Math.round((n[0]-xmin)/pas)+"|"+
              Math.round((n[1]-ymin)/pas), i);
  });
  return {table:table, xmin:xmin, ymin:ymin, pas:pas};
}

/* Le nœud sous un point du monde, ou -1. */
function simDCNoeudEn(x,y,couche){
  const ix=SIM.dcIndex;
  if(!ix)return -1;
  const k=couche+"|"+Math.round((x-ix.xmin)/ix.pas)+"|"+
          Math.round((y-ix.ymin)/ix.pas);
  const i=ix.table.get(k);
  return (i===undefined)?-1:i;
}

/* ==========================================================================
   LE VIA SOUS LE CURSEUR — CE QU'IL A PORTÉ
   --------------------------------------------------------------------------
   POURQUOI IL FALLAIT L'AJOUTER. La sonde lisait le CARREAU DE TRAME : la
   densité, l'échauffement ou le potentiel du cuivre à cet endroit, sur la
   couche peinte. Or au droit d'un via, ce n'est pas la question qu'on se pose.
   La question est « celui-là, il en a pris combien ? » — et la réponse était
   dans le tableau du panneau, à retrouver parmi quinze lignes nommées « T7 »,
   sans savoir laquelle est le via qu'on a sous le curseur.

   C'est précisément le chiffre qui décide d'en doubler un, et le seul qui ne
   se devine pas de la géométrie : il dépend de tout le reste du cuivre.

   ON REND TOUTES LES LIAISONS À CET ENDROIT, pas une. Un tube traversant
   1→4 est monté en CHAÎNE — 1→2, 2→3, 3→4 —, chaque intervalle avec sa propre
   hauteur donc sa propre résistance ; le tableau en montre trois lignes, et la
   sonde doit en montrer trois aussi. Elles portent le même courant l'une après
   l'autre, mais pas la même chute.

   LE DISQUE EST CELUI DU PERÇAGE, que le résultat porte désormais
   (`percage`, en millimètres). Un carreau de trame de tolérance autour :
   au zoom arrière un via de 0,3 mm fait deux pixels, et viser au pixel n'est
   pas une lecture.
   ========================================================================== */
function simDCViasEn(x,y,couche){
  const res=SIM.resDC;
  if(!res||!res.vias||!res.vias.length)return [];
  const marge=(res.pas||0.2);
  const out=[];
  for(const v of res.vias){
    /* LA COUCHE PEINTE DOIT ÊTRE DANS LA PORTÉE de la liaison : un via
       enterré 3→4 n'est pas sous le curseur quand on regarde la couche 1, et
       le rendre là ferait croire qu'on peut le toucher d'en haut. `couche` à
       -1 — aucune couche peinte — ne filtre rien. */
    if(couche>=0){
      const lo=Math.min(v.couche_a,v.couche_b), hi=Math.max(v.couche_a,v.couche_b);
      if(couche<lo||couche>hi)continue;
    }
    const r=Math.max((v.percage||0)/2,0)+marge;
    const dx=v.x-x, dy=v.y-y;
    if(dx*dx+dy*dy<=r*r)out.push(v);
  }
  /* LE PLUS CHARGÉ EN TÊTE, comme dans le tableau : c'est celui qu'on cherche,
     et c'est le seul ordre qui ne demande pas de tout relire. */
  out.sort((a,b)=>Math.abs(b.courant)-Math.abs(a.courant));
  return out;
}

/* La ligne d'un via, telle que la sonde l'écrit. Le courant en milliampères
   sous l'ampère : « 0,043 A » se lit mal, et c'est précisément dans cette
   plage que se tiennent les vias qui ne travaillent pas. */
const SIM_DC_SONDE_VIAS=3;
function simDCTexteVia(v){
  const tete=(v.repere||"via")+" "+(v.couche_a+1)+"→"+(v.couche_b+1);
  if(!v.relie)
    return tete+" hors calcul";
  const i=Math.abs(v.courant);
  return tete+"  "+((i>=1)?simNb(i,3)+" A":simNb(i*1e3,1)+" mA")+
         "  "+simNb(v.chute*1e3,3)+" mV"+
         "  "+simNb(v.resistance*1e3,3)+" mΩ"+
         /* LE PERÇAGE SUPPOSÉ EST DIT ICI AUSSI : la sonde est le seul endroit
            où l'on regarde UN via, et c'est donc là qu'il faut savoir si son
            ohm repose sur une cote ou sur une déduction. */
         (v.percage_suppose?"  (perçage supposé)":"");
}

/* Ce que la sonde affiche. Rend null quand il n'y a NI cuivre NI via ici.

   UN VIA SEUL SUFFIT À PARLER, et c'est voulu : au droit d'un via, la couche
   peinte peut n'avoir aucun cuivre du net — un anti-pad l'a évidée, ou le via
   ne débouche que plus bas. Se taire là serait se taire pile à l'endroit où
   l'on a le plus à dire. */
function simDCLireEn(x,y,couche){
  if(!SIM.resDC)return null;
  const vias=simDCViasEn(x,y,couche);
  const i=SIM.dcIndex?simDCNoeudEn(x,y,couche):-1;
  const g=simDCGrandeur(SIM.dcQuoi);
  const v=(i>=0)?(SIM.resDC[g.cle]||[])[i]:undefined;
  if(v===undefined&&!vias.length)return null;
  const lignes=[];
  if(v!==undefined)lignes.push(simNb(v*g.facteur,g.dec)+" "+g.unite);
  for(const w of vias.slice(0,SIM_DC_SONDE_VIAS))
    lignes.push(simDCTexteVia(w));
  if(vias.length>SIM_DC_SONDE_VIAS)
    lignes.push("… "+(vias.length-SIM_DC_SONDE_VIAS)+" liaison(s) de plus");
  return {
    rang:i,
    valeur:(v===undefined)?null:v,
    vias:vias,
    /* `texte` RESTE UNE SEULE LIGNE : c'est le contrat que les deux outils et
       le banc d'essai lisent depuis toujours. `lignes` est ce que l'étiquette
       dessine, et la première y est la même. */
    texte:lignes[0]||"",
    lignes:lignes,
    /* L'ÉTIQUETTE SE POSE SUR LE VIA quand il y en a un : c'est de lui qu'on
       parle, et l'accrocher au centre du carreau de trame la ferait sauter
       d'un demi-pas à côté de ce qu'on désigne. */
    x:vias.length?vias[0].x:(i>=0?SIM.resDC.noeuds[i][0]:x),
    y:vias.length?vias[0].y:(i>=0?SIM.resDC.noeuds[i][1]:y)
  };
}

/* Le survol, appelé par l'outil. Rend VRAI quand l'affichage a changé — c'est
   ce qui évite de redessiner toute la carte à chaque pixel parcouru. */
function simDCSurvol(x,y,couche){
  if(!simDCActif()){
    if(!SIM.dcSonde)return false;
    SIM.dcSonde=null;
    return true;
  }
  const lu=simDCLireEn(x,y,couche);
  const avant=SIM.dcSonde;
  if(!lu){
    if(!avant)return false;
    SIM.dcSonde=null;
    return true;
  }
  /* ON NE REDESSINE QUE SI CE QUI EST ÉCRIT CHANGE : bouger de trois pixels
     dans le même carreau ne change rien.

     LE CARREAU NE SUFFIT PLUS À LE DIRE. Deux vias voisins peuvent tomber dans
     le même carreau de trame — sur une couture, c'est le cas ordinaire —, et
     comparer les seuls rangs de nœud laissait l'étiquette du premier affichée
     au-dessus du second. On compare donc ce qui est ÉCRIT, ce qui est
     exactement la bonne question. */
  if(avant&&avant.rang===lu.rang&&
     (avant.lignes||[]).join("|")===lu.lignes.join("|"))return false;
  SIM.dcSonde=lu;
  return true;
}

/* L'étiquette, en pixels d'écran et non en millimètres : un texte qui grandit
   au zoom devient illisible de près et minuscule de loin. `w2s` est celle de
   l'outil — c'est lui qui sait où le monde tombe sur son canevas. */
function simDCTraceSonde(c,dpr,w2s){
  const s=SIM.dcSonde;
  if(!s||!simDCActif()||typeof w2s!=="function")return;
  const p=w2s(s.x,s.y);
  if(!p||!isFinite(p.x)||!isFinite(p.y))return;
  /* PLUSIEURS LIGNES QUAND IL Y A PLUSIEURS CHOSES À DIRE : la valeur du
     carreau, puis ce que chaque liaison de via a porté. Une seule ligne ne
     pouvait pas rendre « ce via-là en a pris 412 mA », qui est justement le
     chiffre qui décide d'en doubler un. */
  const lignes=(s.lignes&&s.lignes.length)?s.lignes:[s.texte];
  c.save();
  c.setTransform(dpr||1,0,0,dpr||1,0,0);
  c.font="12px ui-monospace, Menlo, Consolas, monospace";
  const ligne=15, m=6;
  let l=0;
  for(const t of lignes)l=Math.max(l,c.measureText(t).width);
  const h=Math.max(18,lignes.length*ligne+3);
  /* L'étiquette se pose EN HAUT À DROITE du curseur, et bascule quand elle
     sortirait du canevas : une bulle coupée au bord ne se lit pas. */
  let x=p.x+12, y=p.y-h-8;
  const W=(c.canvas.width||0)/(dpr||1), H=(c.canvas.height||0)/(dpr||1);
  if(W&&x+l+2*m>W)x=p.x-12-l-2*m;
  if(y<2)y=p.y+12;
  if(H&&y+h>H)y=Math.max(2,H-h-2);
  c.fillStyle="rgba(18,20,24,0.92)";
  c.strokeStyle="rgba("+simDCCouleur(0.5).join(",")+",0.9)";
  c.lineWidth=1;
  if(c.roundRect){c.beginPath();c.roundRect(x,y,l+2*m,h,4);c.fill();c.stroke();}
  else{c.fillRect(x,y,l+2*m,h);c.strokeRect(x,y,l+2*m,h);}
  c.textAlign="left"; c.textBaseline="middle";
  lignes.forEach((t,k)=>{
    /* LA PREMIÈRE LIGNE EST LA GRANDEUR PEINTE, les suivantes les vias : deux
       lectures différentes, donc deux tons. Le via en plus pâle — c'est un
       détail qu'on est venu chercher, pas la valeur de la carte. */
    c.fillStyle=(k===0)?"#e6e8ec":"#a8b0bc";
    c.fillText(t,x+m,y+(h-lignes.length*ligne)/2+k*ligne+ligne/2);
  });
  /* Un point sur le carreau lu : sans lui, on ne sait pas de QUEL carreau
     l'étiquette parle quand le curseur est entre deux. */
  c.beginPath();
  c.arc(p.x,p.y,2.5,0,2*Math.PI);
  c.fillStyle="rgba("+simDCCouleur(1).join(",")+",1)";
  c.fill();
  c.restore();
}

/* ==========================================================================
   LA LÉGENDE DE LA CARTE, ET LA COUCHE QU'ELLE MONTRE
   --------------------------------------------------------------------------
   MÊME FORME QUE CELLE DES IMPÉDANCES (`simZLegende`), et pour la même raison :
   une teinte sans son échelle ne se lit pas, et une échelle écrite en phrase
   ne se lit pas d'un coup d'œil. Trois pastilles de couleur, trois bornes, et
   la grandeur nommée devant.
   ========================================================================== */
function simDCLegende(){
  if(!SIM.dcImages)return '';
  const g=simDCGrandeur(SIM.dcImages.quoi);
  const bas=SIM.dcImages.vmin*g.facteur, haut=SIM.dcImages.vmax*g.facteur;
  const mil=(bas+haut)/2;
  const puce=(t,txt)=>'<span><i style="background:rgb('+
    simDCCouleur(t).join(",")+')"></i>'+txt+"</span>";
  return '<div class="simLegZ simLegDC">'+
    "<span><b>"+esc(g.nom)+"</b></span>"+
    puce(0,simNb(bas,g.dec)+" "+g.unite)+
    puce(0.5,simNb(mil,g.dec)+" "+g.unite)+
    puce(1,simNb(haut,g.dec)+" "+g.unite)+
    "</div>";
}

/* Le nom d'une couche de cuivre, tel que l'outil l'appelle. À défaut de
   `dcNomCouche` chez l'adaptateur, son rang — c'est moins parlant, mais un
   rang juste vaut mieux qu'un nom inventé. */
function simDCNomCouche(rang){
  if(SIM_ED&&typeof SIM_ED.dcNomCouche==="function"){
    const n=SIM_ED.dcNomCouche(rang);
    if(n)return String(n);
  }
  return "couche "+(rang+1);
}

/* La couche que l'outil PROPOSE : sa couche active, ou celle de la charge. */
function simDCCoucheProposee(){
  return (SIM_ED&&typeof SIM_ED.dcCoucheProposee==="function")
    ? SIM_ED.dcCoucheProposee() : -1;
}

/* CELLE QUI SE PEINT VRAIMENT, et le seul endroit qui le décide. Les deux
   canevas, les deux survols et la liste de la fiche passent par ici : sans
   cela, la sonde rendrait la valeur d'une couche que personne ne voit. */
/* CE QUE « AUTO » DEVRAIT MONTRER, ET CE QU'IL MONTRAIT.

   IL SUIVAIT LA PREMIÈRE BORNE POSÉE — `dcCoucheProposee` —, ce qui a deux
   défauts et le second coûte cher. D'abord ce n'est pas la couche qu'on veut
   voir : sur un rail à plusieurs charges, celle qu'on regarde est la plus mal
   servie, celle que le verdict nomme. Ensuite, et surtout, cette couche
   CHANGEAIT TOUTE SEULE dès qu'on réordonnait la liste des bornes — et la
   charge restée sur l'autre couche cessait d'être peinte, sans que rien ne le
   dise. Du cuivre non coloré autour d'une charge se lit « cette charge ne
   donne rien », alors que la vérité est « tu regardes une autre couche ».

   « AUTO » SUIT DONC LA CHARGE LA PLUS MAL SERVIE quand il y en a une. Le
   choix explicite de la liste l'emporte toujours ; à défaut de résultat, on
   retombe sur ce que l'outil propose. */
function simDCCoucheInteressante(){
  /* LA MÊME RÈGLE QUE LE VERDICT (simDCMesures) : la chute en proportion de la
     consigne du rail, hors bornes de masse. En volts bruts, deux rails
     faisaient nommer U4 par le verdict et peindre la couche de U3. */
  const res=SIM.resDC, masses=simDCNetsMasse(res);
  const toutes=((res&&res.bornes)||[]).filter(b=>b.role==="courant");
  const rails=toutes.filter(b=>!masses.has(b.net));
  const charges=rails.length?rails:toutes;
  const poids=b=>{const r=simDCConsigne(res,b.net);return r>0?b.chute/r:b.chute;};
  if(charges.length){
    const pire=charges.reduce((a,b)=>(poids(b)>poids(a)?b:a));
    if(pire&&pire.couche>=0)return pire.couche;
  }
  return simDCCoucheProposee();
}

function simDCCoucheVoulue(){
  return simDCCouchePeinte(simDCCoucheInteressante());
}

/* ==========================================================================
   LE CHOIX DE LA COUCHE PEINTE, DANS LA FICHE
   --------------------------------------------------------------------------
   POURQUOI IL EST DANS LA FICHE ET NON DANS LE PANNEAU. La liste des couches
   dépend du RÉSULTAT — celles où le net porte du cuivre, et pas les autres —,
   et le corps du panneau s'écrit une fois pour toutes quand on ouvre l'onglet,
   avant tout calcul. Un sélecteur là-haut aurait été vide, ou faux.

   IL NE PARAÎT QU'À PARTIR DE DEUX COUCHES : sur un calcul mono-couche il n'y
   a rien à choisir, et une liste à un seul élément est un contrôle qui ment
   sur ce qu'il permet.
   ========================================================================== */
function simDCCoucheBar(){
  const cs=simDCCouchesPeintes();
  if(cs.length<2)return '';
  const propose=simDCCoucheInteressante();
  let h='<div class="simDCBar"><span>Couche peinte</span>'+
    '<select class="simU simUSel" id="simDCCoucheSel" title="'+
    esc("La carte ne peint qu'UNE couche : superposer deux potentiels les "+
           "mélangerait sans le dire. « Auto » suit ce que l'outil propose — "+
           "la couche de la charge la plus mal servie (celle que le "+
           "verdict nomme), à défaut de résultat celle que l'outil propose.")+'">';
  h+='<option value="auto"'+(SIM.dcCouche==null?" selected":"")+">auto"+
     (cs.indexOf(propose)>=0?" — "+esc(simDCNomCouche(propose)):"")+
     "</option>";
  for(const c of cs)
    h+='<option value="'+c+'"'+(SIM.dcCouche===c?" selected":"")+">"+
       esc(simDCNomCouche(c))+"</option>";
  h+="</select>";
  /* CE QUI EST PEINT EN CE MOMENT, écrit à côté : « auto » ne dit pas de quoi
     il s'agit, et sur une carte où l'on cherche un point chaud, savoir quelle
     couche on regarde est la moitié de la lecture. */
  const vue=simDCCoucheVoulue();
  h+='<span class="simFaible">'+
     (cs.indexOf(vue)>=0
        ? esc(simDCNomCouche(vue))+" — "+cs.length+" couche(s) calculée(s)"
        : "aucune couche peinte")+"</span>";
  return h+"</div>";
}

/* Branché à CHAQUE rendu : la fiche est réécrite entière, donc ses
   gestionnaires partent avec l'ancien DOM. C'est le crochet `apres` du
   registre, comme pour les boutons de la fiche du crosstalk. */
function simDCBrancherFiche(){
  if(typeof document!=="undefined")
    for(const tr of document.querySelectorAll(".simDCRail"))
      tr.onclick=()=>simDCOuvrirRail(+tr.getAttribute("data-k"));
  const sel=simEl("simDCCoucheSel");
  if(!sel)return;
  sel.onchange=()=>{
    const v=sel.value;
    SIM.dcCouche=(v==="auto")?null:parseInt(v,10);
    /* AUCUN RECALCUL : les images sont déjà là, une par couche. Changer de
       couche ne coûte qu'un redessin — et un rendu, pour que la ligne « ce qui
       est peint » suive. */
    if(SIM_ED&&SIM_ED.redessiner)SIM_ED.redessiner();
    simRendre();
  };
}

/* CE QUE L'ONGLET DIT QUAND IL N'A RIEN À CALCULER. Trois états distincts, et
   les confondre serait mentir sur l'un des trois :
     · l'outil ne sait pas fournir le cuivre — c'est un manque de l'outil ;
     · le serveur n'a pas le solveur — c'est un manque d'installation ;
     · l'utilisateur n'a rien désigné — c'est à lui de jouer.

   ELLE REND UNE CHAÎNE, comme toutes les analyses du registre : c'est
   `simRendre` qui la pose dans la zone de sortie. Cette fonction-ci écrivait
   dans un `<div>` à elle et ne rendait RIEN — donc `simRendre` posait
   `undefined` dans la zone de sortie, et le mot s'affichait sous le panneau.
   Les essais ne l'ont pas vu : ils appelaient `simRendreDC` directement, où
   la valeur de retour ne gêne personne. C'est le CONTRAT du registre qui
   n'était pas tenu, et c'est lui qu'un cas vérifie désormais. */
function simRendreDC(){
  const btn=simEl("simDCGo");

  if(!(SIM_ED&&typeof SIM_ED.cuivreDC==="function")){
    if(btn)btn.disabled=true;
    for(const id of ["simDCAddSrc","simDCAddRef","simDCRaz"]){
      const b=simEl(id);
      if(b)b.disabled=true;
    }
    const l=simEl("simDCListe");
    if(l)l.innerHTML="";
    return '<p class="simEtat">Le solveur de chute continue existe et '+
      'est vérifié (<code>rust/dc_solver</code>), mais '+
      (SIM_ED&&SIM_ED.outil?'<b>'+SIM_ED.outil+'</b>':'cet outil')+
      ' ne sait pas encore lui livrer le cuivre à analyser.</p>';
  }
  if(btn)btn.disabled=false;

  /* LES BORNES, RELUES À CHAQUE FOIS. Le panneau n'en garde pas de copie :
     une pastille effacée entre deux calculs doit disparaître d'ici, pas y
     rester comme un souvenir. */
  simRendreBornes();
  const bornes=(SIM_ED.dcBornes?SIM_ED.dcBornes():[])||[];
  const nSrc=bornes.filter(b=>b.role==="source").length;
  const nCharge=bornes.filter(b=>b.role==="charge").length;

  const rails=simTableauRails();
  if(SIM.occupeDC)
    return simProgres("Un réseau résistif sur tout le cuivre du net, puis un "+
      "gradient conjugué, puis la densité et l'échauffement.")+rails;
  if(SIM.erreurDC)
    return '<p class="simErr">'+esc(SIM.erreurDC)+'</p>'+rails;
  if(!SIM.resDC){
    return rails+'<p class="simEtat">'+
      (nSrc&&nCharge
        ? 'Pas encore de calcul.'
        : (!nSrc?'Il manque une <b>source</b> — l\'alimentation, dont on '+
                 'règle la tension.'
                :'Il manque une <b>charge</b> — un consommateur, dont on '+
                 'règle le courant.')+
          '<br>Tout le cuivre de leur net part au solveur : pistes, plans, '+
          'pastilles et vias, sur toutes les couches.')+'</p>';
  }

  /* LA FICHE, DANS L'ORDRE DE LA FICHE D'IMPÉDANCE, et ce n'est pas une
     coquetterie : les deux répondent à une question sur le même cuivre, et
     deux mises en page différentes obligeaient à réapprendre où regarder en
     changeant d'onglet. Le verdict d'abord — la réponse —, la ligne de
     contexte, la légende de la carte, puis les tableaux, puis les réserves.
     Voir `simFiche`. */
  const res=SIM.resDC;
  let html=rails+simVerdictDC(res);
  html+=simMetaDC(res);
  html+=simDCLegende();
  html+=simDCCoucheBar();
  html+=simTableauBornes(res);
  html+=simTableauNetsDC(res);
  html+=simTableauPire(res);
  html+=simTableauVias(res);
  html+=simDCCuivrePris(res);
  (res.avertissements||[]).forEach(a=>{
    /* UN EMBALLEMENT THERMIQUE N'EST PAS UNE RÉSERVE, c'est un défaut : le
       modèle n'a plus de solution et le chiffre rendu est un plancher. Il
       prend donc le rouge de `simAlerte`, comme la note du plan de référence
       dans la fiche d'impédance — la seule autre qui FLATTE le résultat. */
    const grave=/EMBALLEMENT/.test(a);
    html+='<p class="simNote'+(grave?" simAlerte":"")+'">· '+esc(a)+'</p>';
  });
  return html;
}


/* ===========================================================================
   LE VERDICT — LA RÉPONSE À LA QUESTION POSÉE, EN UNE LIGNE

   POURQUOI IL MANQUAIT, ET CE QUE ÇA COÛTAIT. La fiche ouvrait sur le tableau
   des bornes : quatre colonnes de chiffres justes, et rien qui dise si la
   carte TIENT. Or c'est la seule question qu'on pose à ce calcul — « est-ce
   que ce rail passe ? » —, et y répondre demandait de comparer soi-même deux
   chiffres à deux budgets qu'on garde en tête. La fiche d'impédance, à côté,
   ouvre sur son verdict depuis toujours.

   DEUX BUDGETS, ET ILS NE SE COMPENSENT PAS. Une chute tenue avec une piste
   qui chauffe de quarante degrés n'est pas un bon résultat, et l'inverse non
   plus : le verdict est dehors dès que L'UN des deux sort. Les deux sont dans
   la barre du panneau, avec leurs valeurs d'usage — 5 % et 10 °C.

   LA CHUTE SE JUGE EN POUR-CENT, pas en millivolts : 100 mV sur du 1,2 V et
   sur du 24 V ne sont pas le même défaut. Sans source déclarée, le pour-cent
   n'existe pas — on le dit, et on ne juge que la température.
   ========================================================================== */
/* LA CONSIGNE DU RAIL D'UN NET : la plus haute source de CE net — c'est à elle
   que le serveur rapporte la chute (`consigne_du_net`, rust/dc_solver).
   Un net sans source à lui retombe sur la plus haute de la carte. Rapporter
   200 mV perdus sur un 3,3 V au 5 V d'à côté donnait 4 % au lieu de 6. */
function simDCConsigne(res,net){
  const alims=((res&&res.bornes)||[]).filter(b=>b.role==="tension");
  const duNet=net?alims.filter(b=>b.net===net):[];
  const l=(duNet.length?duNet:alims).map(b=>b.consigne);
  return l.length?Math.max.apply(null,l):0;
}
function simDCMesures(res){
  const bornes=(res&&res.bornes)||[];
  const charges=bornes.filter(b=>b.role==="courant");
  const masses=simDCNetsMasse(res);
  const parComp=simDCParComposant(res);
  /* LE PIRE EST LE PIRE EN PROPORTION DE SON RAIL : c'est le pourcentage que
     le budget juge. Sans aucune source (ref 0), la chute en volts départage. */
  const poids=x=>x.ref>0?x.chute/x.ref:x.chute;
  let pire=null;
  for(const b of charges){
    if(masses.has(b.net))continue;
    const x={repere:b.repere, chute:b.chute, ref:simDCConsigne(res,b.net)};
    if(!pire||poids(x)>poids(pire))pire=x;
  }
  /* AVEC LA MASSE, LA PIRE CHARGE EST CELLE QUI VOIT LE MOINS ENTRE SES DEUX
     BROCHES : la chute du rail plus la remontée de sa masse. */
  for(const c of parComp){
    const x={repere:c.composant+" (rail + masse)", chute:c.perdu, ref:c.ref};
    if(!pire||poids(x)>poids(pire))pire=x;
  }
  const ref=pire?pire.ref:simDCConsigne(res,"");
  let dt=0, dtNet="", dtCharte=0;
  for(const net of Object.keys(res&&res.pire_par_net||{})){
    const p=res.pire_par_net[net];
    if(p.echauffement>dt){
      dt=p.echauffement; dtNet=net;
      dtCharte=p.echauffement_ipc2221||0;
    }
  }
  const bud=SIM.dcBudget;
  const viasKO=((res&&res.vias)||[]).filter(v=>v.relie&&
                 Math.abs(v.courant)>simDCTenueVia(v));
  const densKO=bud.densite>0
    ? Object.keys((res&&res.pire_par_net)||{})
        .filter(n=>res.pire_par_net[n].densite>bud.densite) : [];
  return {ref:ref, pire:pire, dt:dt, dtNet:dtNet, dtCharte:dtCharte,
          pct:(pire&&ref>0)?100*pire.chute/ref:null,
          viasKO:viasKO, densKO:densKO};
}

/* LES NETS DE MASSE DU CALCUL : ceux qu'une source tient à 0 V. */
function simDCNetsMasse(res){
  return new Set(((res&&res.bornes)||[])
    .filter(b=>b.role==="tension"&&b.consigne===0&&b.net).map(b=>b.net));
}

/* CE QUE VOIT CHAQUE COMPOSANT, ENTRE SA BROCHE D'ALIMENTATION ET SA MASSE.
   C'est la question du retour par la masse : un rail qui perd 40 mV et une
   masse qui remonte de 30 mV laissent 70 mV de moins au composant, pas 40.
   La pire broche de chaque côté : un boîtier à plusieurs broches d'un même
   rail est aussi mal servi que la plus mal servie. */
function simDCParComposant(res){
  const masses=simDCNetsMasse(res);
  if(!masses.size)return [];
  const comps=new Map();
  for(const b of (res.bornes||[])){
    if(b.role!=="courant"||!b.composant)continue;
    if(!comps.has(b.composant))comps.set(b.composant,{rail:null, masse:null});
    const c=comps.get(b.composant);
    if(masses.has(b.net)){
      if(c.masse==null||b.tension>c.masse)c.masse=b.tension;
    }else if(c.rail==null||b.tension<c.rail){c.rail=b.tension;c.net=b.net;}
  }
  const out=[];
  for(const [nom,c] of comps)
    if(c.rail!=null&&c.masse!=null){
      const ref=simDCConsigne(res,c.net);      // la consigne de SON rail
      out.push({composant:nom, rail:c.rail, masse:c.masse, vu:c.rail-c.masse, ref:ref,
                perdu:ref-(c.rail-c.masse), chuteRail:ref-c.rail, remontee:c.masse});
    }
  return out.sort((a,b)=>b.perdu-a.perdu);
}

/* CE QU'UN VIA TIENT, en ampères. Le champ « Tenue » s'il est rempli ; sinon
   IPC-2221 sur la section du TUBE, en couche interne (le tube est enfoui dans
   la carte), au budget d'échauffement : 0,3 mm percé, 25 µm de placage,
   +10 °C donnent 0,95 A. Le perçage et le placage viennent du solveur. */
function simDCTenueVia(v){
  if(SIM.dcBudget.via>0)return SIM.dcBudget.via;
  const d=(v&&v.percage)||0.3, p=(v&&v.placage)||0.025;
  const mm2=Math.PI*((d/2+p)*(d/2+p)-(d/2)*(d/2));
  return 0.024*Math.pow(SIM.dcBudget.dt,0.44)*
         Math.pow(mm2/(0.0254*0.0254),0.725);
}

/* LA ZONE LIMITE : à quatre-vingts pour cent d'un budget, on ne l'a pas
   dépassé et il n'y a plus de marge. LA DENSITÉ NE PASSE JAMAIS « HORS
   BUDGET » : son pic dépend de la trame, elle met en ambre et dit où
   regarder. */
function simDCClasse(m){
  const bud=SIM.dcBudget;
  if((m.pct!=null&&m.pct>bud.chute)||m.dt>bud.dt||m.viasKO.length)return "dehors";
  if((m.pct!=null&&m.pct>0.8*bud.chute)||m.dt>0.8*bud.dt||m.densKO.length)
    return "limite";
  return "dedans";
}

function simVerdictDC(res){
  const m=simDCMesures(res);
  const bud=SIM.dcBudget;
  const chuteDehors=(m.pct!=null&&m.pct>bud.chute);
  const dtDehors=(m.dt>bud.dt);
  const viasDehors=m.viasKO.length>0;
  const cls=simDCClasse(m);

  const sortis=[];
  if(chuteDehors)sortis.push("la chute");
  if(dtDehors)sortis.push("l'échauffement");
  if(viasDehors)sortis.push(m.viasKO.length+" via(s)");
  let tete;
  if(sortis.length)
    tete="Hors budget : "+sortis.join(" et ");
  else if(cls==="limite")
    tete="Dans le budget, sans marge";
  else
    tete="Dans le budget";

  /* CE QUI EST MESURÉ, ET OÙ. Le nom de la charge et celui du net portent la
     moitié de l'information : « 132 mV » ne se corrige pas, « 132 mV à U5.1 »
     si. */
  const bouts=[];
  if(m.pire)
    bouts.push(simNb(m.pire.chute*1e3,1)+" mV à "+(m.pire.repere||"—")+
               (m.pct!=null?" ("+simNb(m.pct,2)+" % de "+
                  simNb(m.ref,2)+" V, budget "+simNbLibre(bud.chute)+" %)"
                : " (aucune source déclarée : la chute ne se rapporte à rien)"));
  if(m.dt>0)
    /* L'ÉCART ET L'ABSOLU DANS LA MÊME PHRASE : « +1,6 °C » dit ce que le
       cuivre ajoute, « 21,6 °C » dit où la piste en est — et c'est le second
       qu'on met en face d'un Tg. */
    bouts.push("+"+simNb(m.dt,1)+" °C sur "+(m.dtNet||"?")+
               " → "+simNb(SIM.dcAmbiante+m.dt,1)+" °C"+
               " (budget "+simNbLibre(bud.dt)+" °C"+
               (m.dtCharte>0?", IPC-2221 en annoncerait "+
                  simNb(m.dtCharte,1)+" °C":"")+")");
  if(viasDehors){
    const v=m.viasKO[0];
    bouts.push(m.viasKO.length+" via(s) au-delà de leur tenue, dont "+
               (v.repere||"?")+" à "+simNb(Math.abs(v.courant),2)+" A pour "+
               simNb(simDCTenueVia(v),2)+" A");
  }
  if(m.densKO.length)
    bouts.push("densité de pointe au-delà de "+simNb(bud.densite,0)+
               " A/mm² sur "+m.densKO.join(", "));
  return '<p class="simVerdict '+cls+'">'+esc(tete)+
         " <span>"+esc(bouts.join(" · ")||"rien à mesurer")+"</span></p>";
}

/* LA LIGNE DE CONTEXTE, comme celle de la fiche d'impédance : sur quoi le
   chiffre a été obtenu, en une rangée qu'on lit sans la lire. Elle ne remplace
   pas « Cuivre analysé », plus bas, qui dit la MÊME chose en phrases et
   ajoute la provenance de la trame — celle-ci se lit d'un coup d'œil, celle-là
   se conteste. */
function simMetaDC(res){
  const nets=Object.keys(res.chute_par_net||{});
  const cour=res.courant_par_net||{};
  /* UN SENS, PAS LES DEUX : avec la masse, le même ampère sort du rail et
     rentre dans la masse, et la somme des valeurs absolues le compterait deux
     fois. */
  let tire=0, rendu=0;
  for(const n of Object.keys(cour)){
    if(cour[n]<0)tire-=cour[n]; else rendu+=cour[n];
  }
  const total=Math.max(tire,rendu);
  const couches=(res.couches||[]).length;
  return '<div class="simMeta"><span>'+
    esc(nets.join(", ")||SIM.portee||"—")+"</span>"+
    "<span>"+couches+" couche"+(couches>1?"s":"")+"</span>"+
    "<span>"+simNb(total,3)+" A</span>"+
    "<span>"+simNb(res.pas,3)+" mm de trame</span>"+
    "<span>"+res.n_noeuds+" nœuds</span>"+
    "<span>"+res.n_vias+" trou"+(res.n_vias>1?"s":"")+"</span></div>";
}

/* LE TABLEAU PAR NET. Il était dans le corps de `simRendreDC` ; il en sort
   pour la même raison que les autres — une fonction par tableau, éprouvable
   seule. */
function simTableauNetsDC(res){
  const ch=res.chute_par_net||{};
  const noms=Object.keys(ch).sort();
  if(!noms.length)return '';
  const cour=res.courant_par_net||{};
  const refs=res.reference_nets||[];
  let html='<table class="simTab simTabDC"><tr><th>Net</th>'+
           "<th>Courant</th><th>Chute</th></tr>";
  for(const net of noms){
    /* LE SIGNE DU COURANT EST UNE CONVENTION DU SOLVEUR : une charge TIRE,
       donc son courant sort du cuivre et ressort négatif. On l'écrit en
       valeur absolue, comme le tableau des bornes — « 3 A » se lit,
       « −3 A » fait douter de la lecture. */
    const i=Math.abs(cour[net]||0);
    /* Un net de RÉFÉRENCE est tenu à sa tension : sa « chute » est celle du
       cuivre entre ses points d'ancrage, ce qui n'est pas la même grandeur
       que la chute d'un net alimenté. On le marque plutôt que de laisser
       lire les deux dans la même colonne. */
    const ref=refs.indexOf(net)>=0
      ? ' <i class="simFaible">(réf.)</i>' : '';
    html+="<tr><td>"+esc(net)+ref+"</td>"+
          "<td>"+(i?simNb(i,3)+" A":"—")+"</td>"+
          "<td>"+simNb(ch[net]*1e3,2)+" mV</td></tr>";
  }
  html+="</table>";
  /* LES COMPOSANTS EN SÉRIE : ce qui passe d'un net à l'autre, et ce que ça
     coûte. */
  for(const l of (res.liaisons||[]))
    html+='<p class="simNote">· <b>'+esc(l.repere)+'</b> en série : '+
          simNb(Math.abs(l.courant),3)+' A, '+simNb(l.chute*1e3,2)+' mV ('+
          simNb(l.resistance*1e3,1)+' mΩ).</p>';
  return html;
}


/* ===========================================================================
   CE QUI A ÉTÉ ANALYSÉ, ET AVEC QUELLE FINESSE

   POURQUOI LE DIRE. Le panneau prend tout le cuivre du net des bornes — ses
   pistes, ses pastilles, SES PLANS, sur TOUTES les couches, plus les vias et
   les tubes qui les relient. C'est ce qu'on veut, mais rien à l'écran ne le
   montrait : on ne pouvait pas savoir si le plan de masse était dedans ou si
   seule la piste avait été prise. Un chiffre dont on ignore l'assiette ne se
   vérifie pas.

   ET LA TRAME AVEC. Elle n'est plus un réglage : elle se déduit de la forme la
   plus étroite. Le dire, c'est permettre de la contester — « 0,037 mm parce
   que ta piste la plus fine fait 0,15 » se discute, « trame 0,2 » ne se
   discute pas.
   ========================================================================== */
function simDCCuivrePris(res){
  const f=SIM.dcFinesse;
  let h='';
  if(f)
    h+='<p class="simNote">· <b>Cuivre analysé</b> : '+f.formes+
       ' forme(s) sur '+f.couches+' couche(s)'+
       (f.trous?', '+f.trous+' découpe(s) retirée(s)':'')+
       ', tout le cuivre du net — pistes, pastilles et plans compris.</p>';
  /* D'OÙ VIENT LA TRAME, ET RIEN D'AUTRE. Elle annonçait « choisie pour que
     la forme la plus étroite reçoive N carreaux » MÊME QUAND un budget l'avait
     élargie : la fiche se contredisait deux lignes plus bas, où la note disait
     l'avoir élargie pour tenir le calcul. Trois cas, trois phrases. */
  let d="";
  if(f&&f.impose)d=", que vous avez imposée";
  else if(f&&f.note)d=", élargie pour tenir le calcul (voir ci-dessous)";
  else if(f)d=", choisie pour que la forme la plus étroite ("+
              simNb(f.mini,3)+" mm) reçoive "+simNb(f.mini/res.pas,1)+
              " carreaux";
  h+='<p class="simNote">· <b>Trame</b> : '+simNb(res.pas,4)+' mm'+d+
     ' — '+res.n_noeuds+' nœuds, '+res.n_aretes+' liaisons, '+res.n_vias+
     ' trou(s) métallisé(s) relié(s).</p>';
  if(f&&f.note)h+='<p class="simNote">· '+esc(f.note)+'</p>';
  /* SOUS QUATRE CARREAUX, UNE FORME N'EST PLUS MAILLÉE : ELLE EST
     ÉCHANTILLONNÉE. Sa résistance sort de la position de deux ou trois points,
     pas de sa géométrie — et l'écart peut atteindre des dizaines de pour cent
     sur ELLE (le reste du cuivre, plus large, reste bien résolu). La note
     d'élargissement disait « les rétrécissements plus fins qu'elle ne sont pas
     décrits », ce qui laissait croire qu'ELLE l'était. */
  if(f&&f.mini>0&&f.mini/res.pas<4)
    h+='<p class="simNote simAlerte">· La forme la plus étroite ('+
       simNb(f.mini,3)+' mm) ne reçoit que '+simNb(f.mini/res.pas,1)+
       ' carreaux : elle n\'est pas maillée, elle est ÉCHANTILLONNÉE — sa '+
       'résistance sort de la position de deux ou trois points, pas de sa '+
       'géométrie. Le cuivre plus large reste bien résolu ; c\'est sur CETTE '+
       'forme que le chiffre est douteux. Restreignez la portée du calcul pour '+
       'lui rendre de la finesse.</p>';
  /* CE QUE L'OUTIL SAIT DU MODÈLE ET QUE LE SERVEUR NE PEUT PAS DEVINER :
     l'empilage incomplet, les portées de perçage supposées, les tubes déduits
     d'une pastille. La fiche d'impédance les affiche depuis toujours
     (`SIM.notes`) ; celle-ci les laissait tomber, si bien qu'un document où
     tous les trous étaient supposés traversants ne le disait nulle part. */
  for(const n of (SIM.dcNotes||[]))
    h+='<p class="simNote">· '+esc(n)+'</p>';
  return h;
}


/* ===========================================================================
   CE QUI ARRIVE À CHAQUE BORNE

   C'EST LE TABLEAU QU'ON VIENT LIRE, et il passe donc en premier. La question
   posée à ce calcul n'est pas « quelle est la chute du net » — elle n'a de
   sens qu'avec un seul consommateur — mais « j'ai 3,3 V au régulateur, combien
   en reste-t-il à CE composant-là ». Dès qu'un rail en nourrit plusieurs, ce
   que chacun voit dépend de ce que tirent les autres, et seul un tableau par
   borne le dit.

   LE SIGNE DU COURANT. Une charge TIRE : son courant sort du cuivre, donc il
   est négatif dans la convention du solveur. On l'écrit en valeur absolue —
   « 1,5 A » se lit, « −1,5 A » fait douter.
   ========================================================================== */
function simTableauBornes(res){
  const bornes=(res&&res.bornes)||[];
  if(!bornes.length)return '';
  const alims=bornes.filter(b=>b.role==="tension");
  const charges=bornes.filter(b=>b.role==="courant");
  /* LA COLONNE « Perdu » PORTE LE VERDICT DE LA BORNE, et les couleurs de la
     carte : bleu quand la charge tient son budget, rouge quand elle en sort.
     C'est la même graduation que la colonne « Écart » de la fiche
     d'impédance — un lecteur qui vient d'y apprendre que le rouge est le
     dépassement ne doit pas la réapprendre ici. */
  const bud=SIM.dcBudget.chute;
  /* LA COUCHE DE CHAQUE BORNE, ET C'EST CE QUI MANQUAIT. La carte ne peint
     qu'UNE couche ; une charge posée ailleurs n'y apparaît pas, et son cuivre
     resté noir se lit « cette charge ne donne rien » au lieu de « elle est sur
     une autre couche ». La colonne le dit, et les bornes de la couche peinte
     se distinguent des autres. */
  const vue=simDCCoucheVoulue();
  let html='<table class="simTab simTabDC"><tr><th>Borne</th><th>Couche</th>'+
           "<th>Réglage</th><th>Tension</th><th>Perdu</th></tr>";
  const masses=simDCNetsMasse(res);
  const ligne=(b,src)=>{
    let perdu="—", cls="";
    /* UNE BROCHE DE MASSE NE PERD PAS, ELLE REMONTE : sa tension se lit
       au-dessus de ses 0 V. Le verdict, lui, est dans le tableau par
       composant, qui ajoute les deux. */
    if(!src&&masses.has(b.net)){
      perdu="+"+simNb(b.tension*1e3,2)+" mV<small>remontée</small>";
    }else if(!src){
      const refNet=simDCConsigne(res,b.net);
      const pct=(refNet>0)?100*b.chute/refNet:null;
      perdu="−"+simNb(b.chute*1e3,2)+" mV";
      if(pct!=null){
        perdu+="<small>"+simNb(pct,2)+" %</small>";
        cls=(pct>bud)?"z0ko":((pct>0.8*bud)?"z0limite":"z0ok");
      }
    }
    /* PEINTE OU NON : une borne sur la couche qu'on regarde est en clair, les
       autres en gris. C'est la réponse d'un coup d'œil à « pourquoi ne vois-je
       rien autour de celle-là ». */
    const ici=(b.couche===vue);
    html+="<tr><td>"+esc(b.repere||"—")+
          ' <i class="simFaible">'+(src?"source":"charge")+"</i></td>"+
          "<td"+(ici?"":' class="simFaible"')+' title="'+
          esc(ici?"sur la couche peinte"
                    :"PAS sur la couche peinte : le cuivre autour de cette "+
                     "borne n'est pas coloré ici, ce qui ne veut pas dire "+
                     "qu'elle ne porte rien")+'">'+
          esc(simDCNomCouche(b.couche))+"</td>"+
          "<td>"+(src?simNb(b.consigne,3)+" V"
                     :simNb(Math.abs(b.consigne),3)+" A"+
                      (masses.has(b.net)?"<small>rendus</small>":""))+"</td>"+
          "<td>"+simNb(b.tension,4)+" V</td>"+
          "<td"+(cls?' class="'+cls+'"':"")+">"+perdu+"</td></tr>";
  };
  alims.forEach(b=>ligne(b,true));
  charges.forEach(b=>ligne(b,false));
  html+="</table>";
  html+=simTableauParComposant(res,bud);
  /* CE QUE LA CARTE NE MONTRE PAS. Une borne hors de la couche peinte n'a
     aucune couleur autour d'elle, et c'est le piège : on lit un défaut là où
     il n'y a qu'un changement de point de vue. */
  const ailleurs=bornes.filter(b=>b.couche!==vue);
  if(ailleurs.length)
    html+='<p class="simNote">· '+ailleurs.length+' borne(s) ne sont PAS sur '+
      'la couche peinte ('+esc(simDCNomCouche(vue))+') : '+
      ailleurs.map(b=>esc(b.repere||"—")).join(", ")+
      ". Le cuivre autour d'elles n'est pas coloré ici — cela ne veut pas "+
      "dire qu'elles ne portent rien : changez de couche peinte pour les "+
      "voir. Les chiffres du tableau, eux, sont ceux de tout le calcul.</p>";
  if(charges.length>1){
    /* LA PIRE CHARGE, dite en une phrase — mais seulement s'il y en a
       PLUSIEURS. Avec une seule, le verdict d'en-tête l'a déjà nommée trois
       lignes plus haut, et la répéter apprend à sauter les notes. */
    const part=b=>{const r=simDCConsigne(res,b.net);return r>0?b.chute/r:b.chute;};
    const pire=charges.reduce((a,b)=>(part(b)>part(a)?b:a));
    const ref=simDCConsigne(res,pire.net);
    html+='<p class="simNote">· La charge la plus mal servie est <b>'+
          esc(pire.repere||"—")+"</b> : il lui arrive "+
          simNb(pire.tension,4)+" V, soit "+simNb(pire.chute*1e3,2)+
          " mV de moins qu'à la source"+
          (ref?" ("+simNb(100*pire.chute/ref,2)+" %)":"")+".</p>";
  }
  return html;
}

/* Ce que voit chaque composant quand la masse est dans le calcul. */
function simTableauParComposant(res,bud){
  const comps=simDCParComposant(res);
  if(!comps.length)return '';
  let h='<table class="simTab simTabDC"><tr><th>Composant</th><th>Rail</th>'+
        "<th>Masse</th><th>Vu</th><th>Perdu</th></tr>";
  for(const c of comps){
    const pct=c.ref>0?100*c.perdu/c.ref:null;
    const cls=pct==null?"":((pct>bud)?"z0ko":((pct>0.8*bud)?"z0limite":"z0ok"));
    h+="<tr><td>"+esc(c.composant)+"</td>"+
       "<td>−"+simNb(c.chuteRail*1e3,2)+" mV</td>"+
       "<td>+"+simNb(c.remontee*1e3,2)+" mV</td>"+
       "<td>"+simNb(c.vu,4)+" V</td>"+
       '<td'+(cls?' class="'+cls+'"':"")+">−"+simNb(c.perdu*1e3,2)+" mV"+
       (pct!=null?"<small>"+simNb(pct,2)+" %</small>":"")+"</td></tr>";
  }
  h+="</table>";
  const p=comps[0];
  if(p.perdu>0)
    h+='<p class="simNote">· Entre ses broches, <b>'+esc(p.composant)+'</b> voit '+
       simNb(p.vu,4)+' V : la masse compte pour '+
       simNb(100*p.remontee/p.perdu,0)+' % de ce qu’il perd.</p>';
  return h;
}

/* ===========================================================================
   LE PIRE POINT DE CHAQUE NET

   POURQUOI CE TABLEAU EST LE PLUS UTILE DES TROIS. La chute dit ce qu'on perd,
   et c'est ce qu'on vient chercher. Mais une piste peut tenir sa chute et
   fondre quand même — c'est la SECTION qui chauffe, pas la longueur —, et
   c'est ici qu'on le voit : sur un rétrécissement de deux millimètres, mesuré,
   la chute monte de 6 % et la température TRIPLE.

   LES DEUX CHIFFRES NE SE LISENT PAS PAREIL, et le tableau doit le dire.
   L'ÉCHAUFFEMENT est un chiffre : il vient d'un flux à travers une coupe, il
   ne bouge pas quand on raffine la trame. La DENSITÉ de pointe, elle, est
   singulière à un angle vif — son maximum croît sans borne au raffinement
   (93,7 puis 104,4 puis 129,3 A/mm² aux pas 0,2 / 0,1 / 0,05 sur la même
   géométrie). Elle dit OÙ regarder, jamais COMBIEN.
   ========================================================================== */
function simTableauPire(res){
  const pires=res&&res.pire_par_net;
  if(!pires||!Object.keys(pires).length)return '';
  const bud=SIM.dcBudget.dt;
  /* LES DEUX MODÈLES CÔTE À CÔTE, et c'est le seul moyen de les lire. Le
     chiffre qui décide est l'ÉTALEMENT — celui qui tient compte du stratifié
     et des plans, ce que la campagne IPC-2152 a mesuré. La charte IPC-2221 est
     à côté, en gris : là où les deux se ressemblent, la carte n'évacue rien ;
     là où elles s'écartent, c'est un plan qui travaille. */
  let html='<table class="simTab simTabDC"><tr><th>Net</th>'+
           "<th>Échauffement (étalement)</th><th>Réf. IPC-2221</th><th>Écart</th><th>Section</th>"+
           "<th>Densité de pointe</th></tr>";
  for(const net of Object.keys(pires).sort()){
    const p=pires[net];
    const ou=p.echauffement_en
      ? " en "+simNb(p.echauffement_en[0],2)+" ; "+
        simNb(p.echauffement_en[1],2)+" mm, couche "+(p.echauffement_en[2]+1)
      : "";
    const cls=(p.echauffement>bud)?"z0ko"
             :((p.echauffement>0.8*bud)?"z0limite":"z0ok");
    const charte=p.echauffement_ipc2221;
    const ecart=(p.ecart_modeles_degres!==undefined)
      ? p.ecart_modeles_degres
      : (charte>0 ? Math.abs(p.echauffement - charte) : null);
    const ecartTxt=(ecart!==null) ? simNb(ecart,2)+" °C" : "—";
    /* L'ÉCART EN GRAND, L'ABSOLU EN PETIT DESSOUS. L'écart est ce sur quoi on
       élargit une piste ; l'absolu est ce qu'on compare au Tg du stratifié ou
       à la cote d'un boîtier. Les deux se lisent, et ni l'un ni l'autre ne
       remplace l'autre. */
    html+="<tr><td>"+esc(net)+"</td>"+
          '<td class="'+cls+'" title="'+
          esc("Échauffement physique par étalement thermique"+ou+". Ambiante "+
                 simNbLibre(SIM.dcAmbiante)+" °C.")+'">+'+
          simNb(p.echauffement,2)+" °C<small>"+
          simNb(SIM.dcAmbiante+p.echauffement,1)+" °C</small></td>"+
          '<td class="simFaible" title="'+
          esc("Référence normative comparative IPC-2221, au MÊME point (conducteur isolé dans l'air calme).")+'">'+
          (charte>0?"+"+simNb(charte,2)+" °C":"—")+"</td>"+
          '<td class="simFaible" title="'+
          esc("Écart absolu entre le modèle d'étalement physique et la référence IPC-2221.")+'">'+
          ecartTxt+"</td>"+
          "<td>"+simNb(p.largeur_chaude,2)+" mm</td>"+
          '<td title="'+esc("Maximum ponctuel : il dit où regarder, pas "+
            "combien. À un angle vif il croît quand on affine la trame.")+
          '">'+simNb(p.densite,1)+" A/mm²</td></tr>";
  }
  html+="</table>";
  html+=simThermiqueDC(res);
  return html;
}

/* ===========================================================================
   D'OÙ VIENT LA TEMPÉRATURE, ET SUR QUELLES COTES

   MÊME RÔLE QUE « LA SECTION RÉSOLUE » DANS LA FICHE D'IMPÉDANCE : quand un
   chiffre ne tombe pas sur la carte réelle, ce sont ses ENTRÉES qui diffèrent,
   et les faire remonter est le seul moyen de retrouver la cause sans inverser
   le résultat. Ici les entrées sont trois : la conductivité du laminé,
   l'épaisseur de stratifié, et le cuivre qui étale.

   LA PROVENANCE COMPTE AUTANT QUE LA VALEUR. « 6 K sur un λ de 0,8 déclaré »
   et « 6 K sur un λ de 0,8 supposé » ne se défendent pas pareil devant un
   fabricant, et le solveur rend justement la liste de ce qu'il a supposé.
   ========================================================================== */
function simThermiqueDC(res){
  let h='';
  const th=res.thermique;
  if(th){
    /* LES COTES D'ABORD, LA PROSE ENSUITE. C'est la page qui les écrit, et
       elle seule : le solveur les rend dans `thermique` mais s'abstient de les
       mettre dans sa phrase, sinon la même fiche afficherait « 0.80 » puis
       « 0,80 » à deux lignes d'écart.

       LE CUIVRE ÉTALEUR EST LE TERME QUI DÉCIDE, et c'est le moins évident :
       35 µm de cuivre pleine carte étalent dix fois mieux que 1,6 mm de FR-4.
       Zéro veut dire « aucun plan » — donc la carte la plus chaude que ce
       modèle sache décrire, et il faut le lire comme tel. */
    h+='<p class="simNote">· <b>Étalement</b> : '+
       simNb(th.longueur_etalement,1)+' mm de portée thermique, sur '+
       simNb(th.epaisseur_stratifie,2)+' mm de stratifié à λ = '+
       simNb(th.k_stratifie,2)+' W/(m·K) et '+
       simNb(th.cuivre_etaleur*1e3,0)+' µm de cuivre étaleur'+
       (th.cuivre_etaleur>0
          ? ''
          : ' — <b>aucun plan</b> : c\'est la carte la plus chaude que ce '+
            'modèle décrive')+
       ', échange '+simNb(th.h_surface,0)+' W/(m²·K) par face.</p>';
    if(SIM.dcLambda&&simLireNb(SIM.dcLambda)>0){
      const saisi=simLireNb(SIM.dcLambda);
      if(Math.abs(saisi-th.k_stratifie)>1e-9)
        h+='<p class="simNote simAlerte">· Le λ saisi ('+simNb(saisi,2)+
           ') n\'est pas celui de ce résultat ('+simNb(th.k_stratifie,2)+
           ') : relancez le calcul.</p>';
    }
  }
  if(res.modele_thermique)
    h+='<p class="simNote">· '+esc(res.modele_thermique)+'</p>';
  h+='<p class="simNote">· Couche(s) prise(s) pour extérieure(s) : '+
     ((res.couches_externes||[]).map(c=>c+1).join(", ")||"aucune")+
     '. Une extérieure perd en plus par sa face nue ; la charte, elle, en '+
     'fait un facteur 4,83.</p>';
  /* L'AMBIANTE, DITE UNE FOIS. Elle n'entre dans aucun calcul — l'échauffement
     est un écart —, et c'est précisément pour cela qu'il faut l'écrire : le
     chiffre absolu du tableau en dépend entièrement, et personne ne devine
     d'où il sort. */
  h+='<p class="simNote">· <b>Ambiante</b> : '+simNbLibre(SIM.dcAmbiante)+
     ' °C. Elle n\'entre dans aucun calcul — l\'échauffement est un ÉCART, et '+
     'un écart vaut autant en kelvins qu\'en degrés Celsius — mais c\'est '+
     'elle qui donne la température ABSOLUE du point chaud, la seule qu\'on '+
     'puisse comparer au Tg du stratifié ou à la cote d\'un boîtier.</p>';
  return h;
}

/* ===========================================================================
   CE QUE CHAQUE VIA A PORTÉ

   POURQUOI CE TABLEAU EXISTE, ET PAS SEULEMENT UN COMPTE. « 12 vias » ne dit
   rien : ce qu'on veut savoir, c'est si l'UN d'eux prend la moitié du courant
   pendant que les onze autres se reposent. C'est ce chiffre-là, et lui seul,
   qui décide d'en ajouter un — et il ne se devine pas de la géométrie, parce
   qu'il dépend de tout le reste du cuivre.

   LES PLUS CHARGÉS EN TÊTE : le serveur les rend déjà triés, et c'est le seul
   ordre qui ne demande pas de relire tout le tableau. Au-delà de quinze on
   s'arrête, en disant combien restent : une liste de deux cents lignes dans un
   panneau latéral n'est pas une lecture, c'est un déversement.

   UN VIA NON RELIÉ EST MONTRÉ QUAND MÊME, et marqué. Il est dans la carte, il
   n'est pas dans le calcul : le passer sous silence laisserait croire que le
   résultat porte sur la carte entière.
   ========================================================================== */
const SIM_DC_VIAS_MAX=15;
function simTableauVias(res){
  const vias=(res&&res.vias)||[];
  if(!vias.length)
    return '<p class="simNote">· Aucun via sur ce net : tout le courant reste '+
           'sur une seule couche.</p>';

  const relies=vias.filter(v=>v.relie);
  /* UNE MARQUE NE VAUT QUE SI ELLE SÉPARE. Quand le fichier ne déclare AUCUNE
     portée — le cas le plus courant —, un « ? » sur chacune des quinze lignes
     ne distingue plus rien : il devient du bruit qu'on apprend à ne plus voir,
     et il emporte avec lui les cas où la marque compte vraiment. On ne marque
     donc que si le tableau est MÊLÉ ; sinon, la note en dessous le dit une
     fois pour toutes. Même règle pour le perçage supposé. */
  const melangePortee=vias.some(v=>v.portee_supposee)&&
                      vias.some(v=>!v.portee_supposee);
  const melangePercage=vias.some(v=>v.percage_suppose)&&
                       vias.some(v=>!v.percage_suppose);
  let html='<table class="simTab simTabDC"><tr><th>Via</th><th>Couches</th>'+
           "<th>Courant</th><th>Tenue</th><th>Chute</th><th>R</th></tr>";
  vias.slice(0,SIM_DC_VIAS_MAX).forEach(v=>{
    if(!v.relie){
      html+="<tr><td>"+esc(v.repere||"—")+"</td>"+
            "<td>"+(v.couche_a+1)+"→"+(v.couche_b+1)+"</td>"+
            '<td colspan="4" class="z0ko">hors calcul<small>'+
            esc(v.motif||"non relié")+"</small></td></tr>";
      return;
    }
    /* Le courant en MILLIAMPÈRES sous l'ampère : « 0,043 A » se lit mal, et
       c'est précisément dans cette plage que se tiennent les vias qui ne
       travaillent pas. */
    const i=Math.abs(v.courant);
    const ia=(i>=1)?simNb(i,3)+" A":simNb(i*1e3,1)+" mA";
    /* LA RÉSISTANCE D'UN PERÇAGE SUPPOSÉ EST MARQUÉE, et il fallait le faire :
       R va comme 1/A, donc un diamètre deviné à cinquante pour cent près se
       paie DOUBLE sur l'ohm. Sans marque, « 0,076 mΩ » déduit d'une pastille
       et « 0,295 mΩ » lu dans le fichier se lisaient avec le même aplomb, et
       rien dans le tableau ne disait lequel repose sur un trou inventé. */
    const sup=v.percage_suppose&&melangePercage;
    const por=v.portee_supposee&&melangePortee;
    /* DEUX HYPOTHÈSES, DEUX MARQUES, ET ELLES NE COÛTENT PAS LA MÊME CHOSE.
       Un PERÇAGE supposé fausse la résistance de la liaison — le chemin existe,
       son ohm est incertain. Une PORTÉE supposée met en cause la LIAISON
       ELLE-MÊME : si le trou est borgne, elle n'existe pas, et le courant
       qu'elle porte n'existe pas non plus. La seconde est un ordre de gravité
       au-dessus, donc elle se marque sur les COUCHES, là où on la lit. */
    html+='<tr><td title="'+esc("en "+simNb(v.x,3)+" ; "+simNb(v.y,3)+
          " mm"+(sup?" — perçage SUPPOSÉ, déduit de la pastille":""))+'">'+
          esc(v.repere||"—")+(sup?' <i class="simFaible">?</i>':"")+"</td>"+
          "<td"+(por?' class="z0limite" title="'+
            esc("PORTÉE SUPPOSÉE : le fichier ne déclare pas entre quelles "+
                   "couches ce perçage court, il est pris TRAVERSANT. Si le "+
                   "trou est borgne ou enterré, cette liaison N'EXISTE PAS — "+
                   "et le courant qui la traverse non plus.")+'"':"")+">"+
          (v.couche_a+1)+"→"+(v.couche_b+1)+(por?" ?":"")+"</td>"+
          "<td>"+ia+"</td>"+
          simDCCelluleTenue(v,i)+
          "<td>"+simNb(v.chute*1e3,3)+" mV</td>"+
          '<td'+(sup?' class="simFaible" title="'+
            esc("Perçage SUPPOSÉ (déduit de la pastille) : la résistance "+
                   "va comme 1/section, donc un diamètre deviné à cinquante "+
                   "pour cent près se paie double ici.")+'"':"")+">"+
          simNb(v.resistance*1e3,3)+" mΩ</td></tr>";
  });
  html+="</table>";
  if(vias.length>SIM_DC_VIAS_MAX)
    html+='<p class="simNote">· '+(vias.length-SIM_DC_VIAS_MAX)+
          " via(s) de plus, moins chargés que ceux-ci.</p>";
  /* LE RÉSUMÉ DES VIAS EN DÉFAUT, tous : un via fin peut être au-delà de sa
     tenue sans être dans les quinze plus chargés. */
  const ko=relies.filter(v=>Math.abs(v.courant)>simDCTenueVia(v));
  if(ko.length)
    html+='<p class="simNote simAlerte">· '+ko.length+' via(s) au-delà de '+
          'leur tenue ('+(SIM.dcBudget.via>0
            ? simNb(SIM.dcBudget.via,2)+' A imposés'
            : 'IPC-2221 sur le tube, +'+simNbLibre(SIM.dcBudget.dt)+' °C')+
          ') : '+ko.slice(0,8).map(v=>esc(v.repere||"?")+" ("+
            simNb(Math.abs(v.courant),2)+" / "+simNb(simDCTenueVia(v),2)+
            " A)").join(", ")+(ko.length>8?"…":"")+
          '. Doublez-les, ou élargissez leur perçage.</p>';
  /* CE QUE LES MARQUES NE DISENT PLUS PARCE QU'ELLES SERAIENT PARTOUT. */
  if(!melangePortee&&vias.length&&vias.every(v=>v.portee_supposee))
    html+='<p class="simNote">· <b>Aucune</b> de ces portées n\'est déclarée '+
          'par le fichier : elles sont TOUTES supposées traversantes, et les '+
          'lignes ne sont donc pas marquées une à une.</p>';
  if(!melangePercage&&vias.length&&vias.every(v=>v.percage_suppose))
    html+='<p class="simNote">· <b>Aucun</b> de ces perçages n\'est déclaré '+
          'par le fichier : ils sont TOUS déduits d\'une pastille, et les '+
          'résistances ci-dessus en héritent.</p>';

  html+=simDesequilibreVias(relies);
  html+=simPorteesSupposees(relies);
  html+=simCulsDeSac(res);
  return html;
}

/* ==========================================================================
   LES CULS-DE-SAC, ET LA LOI QU'ILS VÉRIFIENT
   --------------------------------------------------------------------------
   C'EST LA RÉPONSE À « POURQUOI CE VIA PORTE-T-IL DU COURANT VERS UNE PASTILLE
   OÙ JE N'AI RÉGLÉ AUCUNE CHARGE ? », et c'est une objection juste : un
   morceau de cuivre relié au reste par UN SEUL chemin, et qui ne porte ni
   source ni charge, ne peut porter AUCUN courant. Ce qui entre doit sortir, et
   il n'y a pas d'autre porte.

   Il n'y a donc que deux réponses possibles, et il fallait pouvoir dire
   laquelle :

     · le cuivre CONTINUE au-delà de cette pastille — une piste en part, ou
       elle est posée sur un plan — et le courant ne fait que passer. La
       pastille n'est pas un terminus, c'est un point de passage ;
     · le cuivre s'arrête là, et alors un courant non nul serait un BUG.

   LE SOLVEUR TRANCHE MAINTENANT LUI-MÊME (`_culs_de_sac`) : il trouve les
   morceaux sans issue et vérifie que les vias qui les alimentent portent zéro.
   Cette note le rend visible — et c'est ce qui permet de conclure sur SA
   carte : les culs-de-sac portent zéro, donc un via qui porte du courant n'en
   est pas un.
   ========================================================================== */
function simCulsDeSac(res){
  const c=res&&res.culs_de_sac;
  if(!c||!c.morceaux)return '';
  const i=c.pire_courant||0;
  /* AU-DELÀ DU BRUIT DU SOLVEUR, C'EST UN DÉFAUT — et le solveur l'a déjà mis
     dans ses avertissements, qui passent en rouge. Ici on ne répète pas : on
     ne parle que du cas normal, celui qui INSTRUIT. */
  if(i>1e-6)return '';
  /* « EXACTEMENT ZERO » SERAIT UN MENSONGE : le gradient conjugué s'arrête
     sur un résidu, pas sur un zéro. Et « moins de 0,000 µA » est pire — une
     fausse précision qui se lit quand même comme zéro. Le seuil est donc
     celui de l'ÉCRITURE : au-dessus du millième de microampère on donne le
     chiffre, en dessous on dit ce que c'est vraiment — un zéro numérique. */
  const ecrit=(i>=1e-9)?("moins de "+simNb(i*1e6,3)+" µA")
                       :"zéro à la précision du calcul";
  return '<p class="simNote">· '+c.morceaux+
    ' morceau(x) de cuivre SANS ISSUE ('+c.noeuds+
    ' nœuds) : ni source, ni charge, ni autre liaison verticale. Les vias qui '+
    'les alimentent portent '+ecrit+
    ' — vérifié, et c\'est la loi : ce qui entre dans un cul-de-sac doit en '+
    'sortir, et il n\'y a pas d\'autre porte. Un via qui porte du courant '+
    'n\'est donc PAS un cul-de-sac : le cuivre continue au-delà de sa '+
    'pastille, et le courant ne fait que passer.</p>';
}

/* ==========================================================================
   COMBIEN DE COURANT REPOSE SUR UNE PORTÉE SUPPOSÉE
   --------------------------------------------------------------------------
   C'EST LA SEULE FAÇON DONT CE CALCUL PEUT INVENTER DU COURANT, et il fallait
   pouvoir la chiffrer. Un perçage dont le fichier ne déclare pas les couches
   est pris TRAVERSANT — l'hypothèse qui ne perd aucun chemin, donc la bonne
   par défaut. Mais si le trou est en réalité borgne, la liaison verticale
   n'existe pas : le solveur y fait passer du courant, et ce courant-là n'est
   dans aucun cuivre réel.

   « 21 trous pris pour traversants » ne dit pas si ça compte. Un via supposé
   qui porte 0,01 mA ne change rien ; le même qui porte le tiers du rail change
   tout, et il faut alors aller vérifier CE trou dans le fichier de perçage.
   C'est donc une PART DU COURANT qu'on rend, pas un compte de trous.
   ========================================================================== */
function simPorteesSupposees(relies){
  let total=0, suppose=0, n=0, pire=null;
  for(const v of relies){
    const i=Math.abs(v.courant);
    total+=i;
    if(!v.portee_supposee)continue;
    suppose+=i; n++;
    if(!pire||i>Math.abs(pire.courant))pire=v;
  }
  if(!n||!(total>0))return '';
  const part=100*suppose/total;
  const ma=x=>(x>=1)?simNb(x,3)+" A":simNb(x*1e3,1)+" mA";
  /* UNE PART, ET SURTOUT PAS UNE SOMME D'AMPÈRES. `suppose` est une somme de
     VALEURS ABSOLUES sur des liaisons : le même ampère y est compté une fois
     en descendant et une fois en remontant, et une chaîne de trois liaisons le
     compte trois fois. Écrire « 5,643 A » à côté d'un rail de 2 A rouvrirait
     exactement la confusion que le reste de cette fiche sert à fermer. Le
     RAPPORT, lui, est juste : les deux sommes se comptent de la même façon,
     et le double comptage s'annule. Le seul ampère qu'on écrit est celui du
     via le plus chargé — celui-là est un vrai courant. */
  if(part<1)
    return '<p class="simNote">· '+n+' via(s) sur une portée SUPPOSÉE '+
           'traversante ne portent, ensemble, que '+simNb(part,2)+
           ' % du passage vertical : l\'hypothèse ne pèse rien sur ce '+
           'résultat.</p>';
  return '<p class="simNote simAlerte">· '+n+
    ' via(s) sont montés sur une portée SUPPOSÉE traversante, et ils portent '+
    '<b>'+simNb(part,1)+' %</b> du passage vertical'+
    (pire?" — le plus chargé est "+esc(pire.repere||"?")+", à "+
      ma(Math.abs(pire.courant)):"")+
    '. Le fichier ne déclare pas entre quelles couches ces perçages courent : '+
    's\'ils sont borgnes ou enterrés, ces liaisons N\'EXISTENT PAS et ce '+
    'courant passe ailleurs. C\'est la part de ce résultat qui repose sur une '+
    'hypothèse, et le seul moyen de la lever est le fichier de perçage.</p>';
}

/* LE DÉSÉQUILIBRE, dit en une phrase — mais dit JUSTE.

   LE PIÈGE, ET IL EST GROS. Sommer le courant de tous les vias pour en tirer
   une part ne vaut QUE si les vias sont en PARALLÈLE. Or ils ne le sont pas
   tous : le tube d'une pastille traversante est une CHAÎNE de liaisons entre
   couches voisines, qui portent toutes le même courant l'une après l'autre.
   La première version les sommait quand même et annonçait « le plus chargé
   porte 25 % » là où un seul chemin portait la totalité — un chiffre
   rassurant, et faux.

   Ce qu'on compare, ce sont donc les vias qui relient LE MÊME COUPLE DE
   COUCHES : ceux-là sont bien en parallèle, et c'est exactement la question
   qu'on se pose — « mes quatre vias de retour travaillent-ils autant ? ». */
/* CE QUI COMPTE COMME « SUR LE CHEMIN ». Un via qui porte un centième de ce
   que porte le groupe ne partage rien : il relie du cuivre qui ne demande pas
   de courant. Le seuil sert à SÉPARER DEUX PHRASES qui ne disent pas la même
   chose, pas à cacher un chiffre. */
const SIM_DC_VIA_ACTIF=0.01;      // 1 % du passage du groupe

function simDesequilibreVias(relies){
  const groupes=new Map();
  for(const v of relies){
    const a=Math.min(v.couche_a,v.couche_b), b=Math.max(v.couche_a,v.couche_b);
    const cle=a+"-"+b;
    if(!groupes.has(cle))groupes.set(cle,[]);
    groupes.get(cle).push(Math.abs(v.courant));
  }
  let pire=null;
  for(const [cle,cs] of groupes){
    if(cs.length<2)continue;
    const tot=cs.reduce((x,y)=>x+y,0);
    if(!(tot>0))continue;
    const max=Math.max.apply(null,cs);
    /* COMBIEN SONT VRAIMENT SUR LE CHEMIN. C'est la question que la phrase
       d'avant escamotait : elle divisait par le nombre de vias du COUPLE DE
       COUCHES, sans regarder si ces vias portent quelque chose. */
    const actifs=cs.filter(c=>c>=SIM_DC_ACTIF_SEUIL(tot)).length;
    const part=100*max/tot;
    if(!pire||part>pire.part)
      pire={cle:cle, part:part, n:cs.length, actifs:actifs, tot:tot};
  }
  if(!pire)return '';
  const c=pire.cle.split("-"), a=(+c[0]+1), b=(+c[1]+1);
  const ma=(pire.tot>=1)?simNb(pire.tot,3)+" A"
                        :simNb(pire.tot*1e3,1)+" mA";
  /* DEUX SITUATIONS, DEUX PHRASES. La première n'est PAS un défaut : sur un
     plan cousu, la plupart des vias d'un couple de couches ne sont sur aucun
     chemin — ils relient du cuivre qui ne demande pas de courant. Les compter
     comme des parallèles inactifs faisait annoncer « le plus chargé en prend
     100 % contre 4,8 % à parts égales », ce qui se lit comme une alarme et
     envoie corriger ce qui n'est pas en cause. */
  if(pire.actifs<=1)
    return '<p class="simNote">· Entre les couches '+a+' et '+b+', '+pire.n+
           " via(s) relient les deux, et UN SEUL porte le passage ("+ma+
           ") : les autres joignent du cuivre qui ne demande pas de courant — "+
           "des coutures, ou une plage sans consommateur au bout. Ce n'est pas "+
           "un déséquilibre, c'est un chemin unique. Doubler CE via-là est le "+
           "seul geste qui change quelque chose.</p>";
  return '<p class="simNote">· Entre les couches '+a+' et '+b+', '+pire.actifs+
         " via(s) sur "+pire.n+" portent le passage ("+ma+
         ") : le plus chargé en prend "+simNb(pire.part,1)+
         " %, contre "+simNb(100/pire.actifs,1)+
         " % s'ils travaillaient à parts égales. Les "+
         (pire.n-pire.actifs)+" autres ne sont sur aucun chemin.</p>";
}
/* La tenue d'un via et sa teinte : rouge au-delà, ambre à 80 %, comme
   « Perdu ». */
function simDCCelluleTenue(v,i){
  const t=simDCTenueVia(v);
  const cls=(i>t)?"z0ko":((i>0.8*t)?"z0limite":"z0ok");
  return '<td class="'+cls+'" title="'+esc(SIM.dcBudget.via>0
           ? "Tenue imposée dans le champ « Tenue »."
           : "IPC-2221 sur la section du tube ("+simNb(v.percage||0.3,2)+
             " mm percé, "+simNb((v.placage||0.025)*1e3,0)+" µm de placage), "+
             "couche interne, +"+simNbLibre(SIM.dcBudget.dt)+" °C.")+'">'+
         simNb(t,2)+" A<small>"+simNb(100*i/t,0)+" %</small></td>";
}
/* Le seuil en ampères, tiré du passage du groupe. Une fonction plutôt qu'une
   multiplication en ligne : le seuil se lit une fois, et il se conteste. */
function SIM_DC_ACTIF_SEUIL(total){return SIM_DC_VIA_ACTIF*total;}

/* ==========================================================================
   CE QUE LA CARTE EMPORTE DE CHALEUR — LE BLOC `thermique` DU DOCUMENT
   --------------------------------------------------------------------------
   L'ÉCHAUFFEMENT NE SE LIT PLUS SUR UNE CHARTE. IPC-2221 ne connaît que la
   section du conducteur : elle ignore le stratifié et les plans, c'est-à-dire
   les deux seuls chemins par lesquels la chaleur part vraiment. Le solveur
   résout maintenant l'ÉTALEMENT dans la carte — ce que la campagne IPC-2152 a
   mesuré —, et il lui faut pour cela trois cotes que l'empilage porte déjà :

     · `k_stratifie`       la conductivité du laminé DANS LE PLAN, W/(m·K) ;
     · `epaisseur_stratifie`  l'épaisseur de diélectrique, en mm ;
     · `cuivre_etaleur`    l'épaisseur de cuivre qui étale EFFECTIVEMENT, en
                           mm — un plan compte pour son épaisseur, une couche
                           de signal pour sa part de remplissage.

   C'EST L'ADAPTATEUR QUI LES FOURNIT, parce que c'est lui qui a l'empilage :
   `cuivreDC()` rend un champ `thermique`. Ce qui se décide ICI est ce qui
   vient du PANNEAU — le λ saisi, qui l'emporte sur celui de l'outil — et
   rien d'autre. Absent des deux, le solveur pose ses replis ET LES DIT.

   POURQUOI LE λ SAISI L'EMPORTE : aucun fichier de CAO ne porte la
   conductivité thermique de son laminé. L'outil ne peut au mieux que la
   deviner de son nom de matériau ; l'utilisateur, lui, a la fiche du
   fabricant.
   ========================================================================== */
function simDCThermique(probleme){
  const th=Object.assign({}, (probleme&&probleme.thermique)||{});
  const saisi=simLireNb(SIM.dcLambda);
  if(saisi>0)th.k_stratifie=saisi;
  /* PAS DE SÉLECTEUR DE MODÈLE, et ce n'est pas un oubli : le solveur rend les
     DEUX tableaux dans le même résultat, la fiche affiche les deux chiffres et
     la liste des cartes propose les deux peintures. Un commutateur ne ferait
     que cacher l'un des deux — c'est-à-dire retirer la comparaison, qui est
     précisément ce qui apprend quelque chose. */
  return th;
}

/* ==========================================================================
   EXPORTER LE RÉSULTAT DE LA CHUTE DC
   --------------------------------------------------------------------------
   POURQUOI IL FAUT LES DEUX, ET CE QUE CHACUN PORTE.

   LE .csv EST UNE PIÈCE. Il va dans un dossier de fabrication, dans un
   tableur, dans un courriel : quatre tableaux à plat — les bornes, les nets,
   le pire point de chacun, et le détail via par via — précédés des RÉGLAGES
   qui les ont produits. Un tableau de chiffres sans son λ, son ambiante et sa
   trame ne se vérifie pas six mois plus tard.

   LE .json SE REJOUE ET SE COMPARE. Il porte le problème ENTIER — le cuivre
   envoyé, les bornes, les cotes thermiques — et le résultat à côté. C'est ce
   qu'on garde avant de changer une piste, pour savoir ensuite ce que le
   changement a coûté ; et c'est ce qu'on joint à un rapport de bug, parce
   qu'il suffit à rejouer le calcul sans la carte.

   LES DEUX PARTENT DE `SIM.resDC`, jamais d'un recalcul : on exporte ce qui
   est AFFICHÉ. Réinterroger l'adaptateur rendrait un fichier qui ne
   correspond à aucune fiche — le défaut que `simExportJson` documente déjà de
   son côté.
   ========================================================================== */
function simDCNomFichier(ext){
  const nets=Object.keys((SIM.resDC&&SIM.resDC.chute_par_net)||{});
  const net=(nets[0]||"dc").replace(/[^A-Za-z0-9_+-]+/g,"_").slice(0,32);
  return "chute-"+net+ext;
}

/* Une cellule de .csv : le point-virgule sépare, donc il se protège. La
   VIRGULE DÉCIMALE est celle d'un tableur français — `simNb` l'écrit déjà, et
   c'est pour cela que le séparateur de colonnes est le point-virgule. */
function simCsvCell(v){
  const t=String(v==null?"":v);
  return /[";\n]/.test(t)?'"'+t.replace(/"/g,'""')+'"':t;
}
function simCsvLigne(cs){return cs.map(simCsvCell).join(";");}

function simDCCsvTexte(){
  const res=SIM.resDC;
  if(!res)return "";
  const th=res.thermique||{};
  const L=[];
  const bloc=(titre,entetes,lignes)=>{
    L.push("");
    L.push(simCsvLigne([titre]));
    L.push(simCsvLigne(entetes));
    for(const l of lignes)L.push(simCsvLigne(l));
  };
  /* LES RÉGLAGES D'ABORD : c'est l'assiette du chiffre, et sans elle le reste
     du fichier ne se vérifie pas. */
  L.push(simCsvLigne(["Chute de tension continue (IR drop)"]));
  L.push(simCsvLigne(["modèle thermique",res.modele_thermique||""]));
  L.push(simCsvLigne(["lambda stratifié (W/(m·K))",simNb(th.k_stratifie,2)]));
  L.push(simCsvLigne(["épaisseur de stratifié (mm)",
                      simNb(th.epaisseur_stratifie,3)]));
  L.push(simCsvLigne(["cuivre étaleur (mm)",simNb(th.cuivre_etaleur,4)]));
  L.push(simCsvLigne(["échange en surface (W/(m²·K))",
                      simNb(th.h_surface,1)]));
  L.push(simCsvLigne(["portée thermique (mm)",
                      simNb(th.longueur_etalement,2)]));
  L.push(simCsvLigne(["supposé faute de mieux",(th.replis||[]).join(", ")]));
  L.push(simCsvLigne(["ambiante (°C)",simNb(SIM.dcAmbiante,1)]));
  L.push(simCsvLigne(["budget de chute (%)",simNb(SIM.dcBudget.chute,1)]));
  L.push(simCsvLigne(["budget d'échauffement (°C)",simNb(SIM.dcBudget.dt,1)]));
  L.push(simCsvLigne(["tenue par via (A)",SIM.dcBudget.via>0
    ?simNb(SIM.dcBudget.via,3):"IPC-2221 sur le tube"]));
  L.push(simCsvLigne(["densité admise (A/mm²)",SIM.dcBudget.densite>0
    ?simNb(SIM.dcBudget.densite,1):"non jugée"]));
  L.push(simCsvLigne(["trame (mm)",simNb(res.pas,4)]));
  L.push(simCsvLigne(["nœuds",res.n_noeuds]));
  L.push(simCsvLigne(["liaisons",res.n_aretes]));
  L.push(simCsvLigne(["trous métallisés reliés",res.n_vias]));
  L.push(simCsvLigne(["couches calculées",
                      (res.couches||[]).map(c=>c+1).join(" ")]));
  L.push(simCsvLigne(["couches extérieures",
                      (res.couches_externes||[]).map(c=>c+1).join(" ")]));

  bloc("Bornes",["borne","rôle","couche","réglage","unité","tension (V)",
                 "perdu (mV)"],
    (res.bornes||[]).map(b=>{
      const src=b.role==="tension";
      return [b.repere||"", src?"source":"charge", b.couche+1,
              simNb(src?b.consigne:Math.abs(b.consigne),4), src?"V":"A",
              simNb(b.tension,5), src?"":simNb(b.chute*1e3,3)];
    }));

  const ch=res.chute_par_net||{}, cour=res.courant_par_net||{};
  bloc("Nets",["net","référence","courant (A)","chute (mV)"],
    Object.keys(ch).sort().map(n=>[
      n, (res.reference_nets||[]).indexOf(n)>=0?"oui":"non",
      simNb(Math.abs(cour[n]||0),4), simNb(ch[n]*1e3,3)]));

  bloc("Pire point par net",
    ["net","échauffement (°C)","absolu (°C)","IPC-2221 (°C)","section (mm)",
     "densité de pointe (A/mm²)","x (mm)","y (mm)","couche"],
    Object.keys(res.pire_par_net||{}).sort().map(n=>{
      const p=res.pire_par_net[n], o=p.echauffement_en||[0,0,0];
      return [n, simNb(p.echauffement,3),
              simNb(SIM.dcAmbiante+p.echauffement,2),
              simNb(p.echauffement_ipc2221||0,3), simNb(p.largeur_chaude,3),
              simNb(p.densite,2), simNb(o[0],3), simNb(o[1],3), o[2]+1];
    }));

  bloc("Vias",["via","couches","courant (mA)","tenue (mA)","chute (mV)","R (mOhm)",
               "perçage (mm)","perçage supposé","x (mm)","y (mm)","état"],
    (res.vias||[]).map(v=>[
      v.repere||"", (v.couche_a+1)+" -> "+(v.couche_b+1),
      simNb(Math.abs(v.courant)*1e3,3), simNb(simDCTenueVia(v)*1e3,1),
      simNb(v.chute*1e3,4),
      simNb(v.resistance*1e3,4), simNb(v.percage||0,3),
      v.percage_suppose?"oui":"non", simNb(v.x,3), simNb(v.y,3),
      v.relie?"relié":("hors calcul : "+(v.motif||""))]));

  /* LES RÉSERVES PARTENT AVEC LES CHIFFRES. Un .csv se détache de la page où
     il a été produit ; sans elles, il ne reste qu'un tableau dont on ne sait
     plus ce qu'il suppose. */
  const notes=(SIM.dcNotes||[]).concat(res.avertissements||[]);
  if(notes.length)bloc("Réserves",["ce que le résultat suppose"],
                       notes.map(t=>[t]));
  return L.join("\r\n");
}
/* LE TEXTE ET LE TÉLÉCHARGEMENT SONT DEUX CHOSES, et c'est ce qui rend
   l'export éprouvable : `simDCCsvTexte` est PURE — elle lit l'état et rend une
   chaîne —, et c'est elle que le banc d'essai vérifie. Un export qu'on ne peut
   contrôler qu'en cliquant dans un navigateur n'est pas contrôlé. */
function simDCExportCsv(){
  const t=simDCCsvTexte();
  if(t)simTelecharger(t,simDCNomFichier("-dc.csv"),"text/csv;charset=utf-8");
}

function simDCJsonTexte(){
  const res=SIM.resDC;
  if(!res)return "";
  /* LE PROBLÈME TEL QU'IL EST PARTI, redemandé à l'adaptateur : le cuivre n'a
     pas bougé depuis le calcul, et le garder en mémoire doublerait le poids de
     l'état pour un bouton qu'on clique une fois. Si la sélection a changé
     entre-temps, l'adaptateur refuse et on n'écrit que le résultat : mieux
     vaut un fichier honnêtement incomplet qu'un problème qui ne correspond
     pas à sa réponse. */
  let probleme=null;
  try{
    const p=(SIM_ED&&SIM_ED.cuivreDC)?SIM_ED.cuivreDC():null;
    if(p&&!p.erreur)probleme=p;
  }catch(_){probleme=null;}
  const bornes=(SIM_ED&&SIM_ED.dcBornes)?SIM_ED.dcBornes():[];
  return JSON.stringify({
    format:"cao-sim-dc-export-1",
    outil:(SIM_ED&&SIM_ED.outil)||"",
    date:new Date().toISOString(),
    reglages:{
      lambda_saisi:SIM.dcLambda||null,
      ambiante:SIM.dcAmbiante,
      budget:{chute_pct:SIM.dcBudget.chute, echauffement_c:SIM.dcBudget.dt,
              tenue_via_a:SIM.dcBudget.via, densite_a_mm2:SIM.dcBudget.densite},
      trame:SIM.dcFinesse||null,
      grandeur_peinte:SIM.dcQuoi,
      couche_peinte:SIM.dcCouche
    },
    bornes:bornes.map(b=>({nom:b.nom, role:b.role, couche:b.couche,
                           net:b.net, valeur:b.valeur,
                           unite:simDCUnite(b).cle, x:b.x, y:b.y})),
    notes:(SIM.dcNotes||[]).slice(),
    probleme:probleme?{
      polygones:probleme.polygones, vias:probleme.vias,
      sources:probleme.sources, references:probleme.references,
      couches_externes:probleme.couches_externes,
      thermique:simDCThermique(probleme), pas:res.pas
    }:null,
    /* LE POTENTIEL PAR NŒUD N'Y EST PAS, et c'est délibéré : soixante mille
       nombres pèsent plus que tout le reste du fichier et ne se lisent pas.
       Ce qui se lit est déjà là — les bornes, les nets, le pire point, les
       vias — et le `probleme` suffit à refaire le calcul si on veut la carte. */
    resultat:{
      format:res.format, duree:res.duree,
      chute_par_net:res.chute_par_net, courant_par_net:res.courant_par_net,
      reference_nets:res.reference_nets, bornes:res.bornes,
      pire_par_net:res.pire_par_net, vias:res.vias,
      thermique:res.thermique, modele_thermique:res.modele_thermique,
      couches:res.couches, couches_externes:res.couches_externes,
      pas:res.pas, n_noeuds:res.n_noeuds, n_aretes:res.n_aretes,
      n_vias:res.n_vias, avertissements:res.avertissements
    }
  },null,1);
}
function simDCExportJson(){
  const t=simDCJsonTexte();
  if(t)simTelecharger(t,simDCNomFichier("-dc.json"),"application/json");
}

async function simDCLancer(){
  if(SIM.occupeDC)return;
  const btn=simEl("simDCGo");
  SIM.occupeDC=true;
  simProgresDemarrer();
  SIM.erreurDC="";
  if(btn)btn.disabled=true;
  try{
    /* CHAQUE BORNE PORTE SA VALEUR : le panneau la lui a posée, l'adaptateur
       la garde avec la pastille. Il ne reste ici qu'à vérifier qu'une charge
       tire bien quelque chose — sans courant, tout le cuivre est à la tension
       de la source et la chute est nulle par construction, ce qui se lirait
       comme une bonne nouvelle.

       CE BLOC ETAIT RESTE SUR LES DEUX CHAMPS D'ORIGINE, `simDCI` et
       `simDCU`, disparus du panneau quand les bornes sont devenues une liste.
       `parseFloat(undefined)` rend NaN, donc le bouton « Calculer » refusait
       TOUJOURS — et aucun essai ne l'a vu, parce qu'aucun n'exerçait cette
       fonction. C'est pour cela que le contrôle de câblage la lit désormais
       elle aussi. */
    const bornes=(SIM_ED.dcBornes?SIM_ED.dcBornes():[])||[];
    const total=bornes.filter(b=>b.role==="charge")
                      .reduce((x,b)=>x+Math.abs(+b.valeur||0),0);
    if(!(total>0)){
      SIM.erreurDC="Aucune charge ne tire de courant.\nPosez l'ampérage que "+
                   "consomme chaque charge : sans courant, tout le cuivre est "+
                   "à la tension de la source, et la chute est nulle par "+
                   "construction. C'est juste, et ça ne dit rien.";
      simDCOublier();
      return;
    }
    const probleme=SIM_ED.cuivreDC();
    if(!probleme||probleme.erreur){
      SIM.erreurDC=((probleme&&probleme.erreur)||"Rien à analyser.")+
                   (probleme&&probleme.conseil?"\n"+probleme.conseil:"");
      simDCOublier();
      return;
    }
    const d=simDCDocument(probleme);
    SIM.dcFinesse=d.finesse;
    /* LES NOTES DE L'OUTIL, retenues AVANT l'aller-retour : elles décrivent le
       document envoyé, pas la réponse, et une requête qui échoue ne doit pas
       les faire disparaître de la fiche — c'est justement quand le solveur
       refuse qu'un « tous les trous sont supposés traversants » explique le
       refus. */
    SIM.dcNotes=(probleme.notes||[]).slice();
    const rev=simRevision();
    SIM.resDC=await simDCCalculer(d.doc).catch(e=>{
      throw new Error(simDCCauseTrame((e&&e.message)||String(e),probleme,d.finesse));
    });
    /* LES IMAGES SE CONSTRUISENT ICI, une fois — pas à chaque redessin. Le
       canevas hors écran vient de l'outil : c'est lui qui sait comment en
       fabriquer un (un navigateur, un banc d'essai, ce n'est pas le même). */
    SIM.dcImages=(SIM_ED.canevasHorsEcran)
      ? simDCConstruireImages(SIM.resDC,SIM_ED.canevasHorsEcran,SIM.dcQuoi)
      : null;
    SIM.dcIndex=simDCIndexer(SIM.resDC);
    SIM.dcRev=rev;
    SIM.dcSonde=null;
    if(SIM_ED.peindreDC)SIM_ED.peindreDC(SIM.resDC);
    if(SIM_ED.redessiner)SIM_ED.redessiner();
  }catch(e){
    simDCOublier();
    SIM.erreurDC=(e&&e.message)||String(e);
  }finally{
    SIM.occupeDC=false;
    simOublierPerimes();   // la carte a changé pendant le calcul : ce résultat est celui d'une autre carte
    simProgresFini();
    if(btn)btn.disabled=false;
    simRendre();
  }
}

/* LA MASSE, ROGNÉE AU RAIL. Toute la masse de la carte élargissait la trame
   au point de détacher les pastilles fines du rail ; or le retour passe sous
   le rail et autour de lui. On garde le cuivre de masse (et ses vias) dans la
   boîte du cuivre du rail élargie de `marge` mm — Sutherland–Hodgman sur le
   rectangle, juste pour un polygone concave à la rastérisation près.
   ponytail: une boîte, pas un couloir le long du rail ; un rail qui traverse
   la carte garde presque toute sa masse. */
const SIM_DC_MARGE_MASSE=5;
function simDCRognerMasse(polygones,vias,estMasse,marge){
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const g of polygones)
    if(!g.trou&&!estMasse(g.net))
      for(const v of g.vertices){
        if(v[0]<x0)x0=v[0]; if(v[0]>x1)x1=v[0];
        if(v[1]<y0)y0=v[1]; if(v[1]>y1)y1=v[1];
      }
  if(!isFinite(x0))return {polygones:polygones, vias:vias, rognes:0};
  x0-=marge; y0-=marge; x1+=marge; y1+=marge;
  const bords=[[p=>p[0]>=x0,(a,b)=>[x0,a[1]+(b[1]-a[1])*(x0-a[0])/(b[0]-a[0])]],
               [p=>p[0]<=x1,(a,b)=>[x1,a[1]+(b[1]-a[1])*(x1-a[0])/(b[0]-a[0])]],
               [p=>p[1]>=y0,(a,b)=>[a[0]+(b[0]-a[0])*(y0-a[1])/(b[1]-a[1]),y0]],
               [p=>p[1]<=y1,(a,b)=>[a[0]+(b[0]-a[0])*(y1-a[1])/(b[1]-a[1]),y1]]];
  let rognes=0;
  const out=[];
  for(const g of polygones){
    if(!estMasse(g.net)){out.push(g);continue;}
    let pts=g.vertices;
    for(const [dedans,coupe] of bords){
      const r=[];
      for(let i=0;i<pts.length;i++){
        const a=pts[i], b=pts[(i+1)%pts.length], da=dedans(a);
        if(da)r.push(a);
        if(da!==dedans(b))r.push(coupe(a,b));
      }
      pts=r;
      if(pts.length<3)break;
    }
    if(pts.length>=3)out.push(pts===g.vertices?g:Object.assign({},g,{vertices:pts}));
    if(pts!==g.vertices)rognes++;
  }
  const dans=v=>v.x>=x0&&v.x<=x1&&v.y>=y0&&v.y<=y1;
  return {polygones:out, vias:vias.filter(v=>!estMasse(v.net)||dans(v)), rognes:rognes};
}

/* UN REFUS DE NŒUDS FLOTTANTS QUI VIENT DE LA TRAME. Avec la masse, tout son
   cuivre entre dans le maillage et le budget de nœuds élargit la trame : les
   pastilles fines du rail s'en détachent. Le solveur ne voit que des nœuds
   flottants ; on dit la cause à la suite de son message. */
function simDCCauseTrame(message,probleme,finesse){
  if(!/aucune référence/.test(message||"")||!finesse||finesse.impose)return message;
  if(!(SIM_ED&&SIM_ED.dcMasse&&SIM_ED.dcMasse()))return message;
  const rail=simDCFinesse((probleme.polygones||[]).filter(g=>!simPDNEstMasse(g.net)));
  if(!rail||!(finesse.choisi>1.5*rail.pas))return message;
  return message+"\nAvec la masse, tout son cuivre entre dans le maillage : la "+
    "trame passe de "+simNb(rail.pas,3)+" à "+simNb(finesse.choisi,3)+" mm, "+
    "trop grossière pour les pastilles fines du rail, qui s'en détachent. "+
    "Décochez « masse » pour ce rail, ou calculez un rail plus local.";
}

/* LE DOCUMENT ENVOYÉ, tiré du problème de l'outil. La finesse : celle qu'on
   a écrite, sinon celle que le cuivre impose. */
function simDCDocument(probleme){
  const fin=simDCFinesse(probleme.polygones);
  const saisi=simLireNb((simEl("simDCPas")||{}).value);
  const pas=(saisi>0)?saisi:(fin?fin.pas:0);
  return {
    finesse:fin?Object.assign({},fin,{choisi:pas, impose:(saisi>0)}):null,
    doc:{
      format:SIM_DC_FORMAT,
      polygones:probleme.polygones||[],
      vias:probleme.vias||[],
      sources:probleme.sources||[],
      references:probleme.references||[],
      liaisons:probleme.liaisons||[],
      couches_externes:probleme.couches_externes,
      thermique:simDCThermique(probleme),
      pas:(pas>0?pas:(probleme.pas||undefined))
    }
  };
}

/* ==========================================================================
   TOUS LES RAILS D'UN COUP, comme le Power Analyzer d'Altium
   --------------------------------------------------------------------------
   Chaque rail que l'outil sait nommer (`dcRails`) est importé du schéma,
   calculé, et résumé en une ligne : sa pire charge, son échauffement, ses
   vias. Les bornes de l'utilisateur sont gardées et rendues à la fin. Cliquer
   une ligne relance ce rail seul, avec toute sa fiche.
   ========================================================================== */
async function simDCTousLesRails(){
  if(SIM.occupeDC||!(SIM_ED&&SIM_ED.dcRails))return;
  const rails=await SIM_ED.dcRails();
  SIM.erreurDC="";
  if(!rails.length){
    SIM.erreurDC="Aucun rail avec une source et une charge.\nLe schéma doit "+
                 "dire qui alimente et qui consomme : « ⚡ Du schéma » sur un "+
                 "rail montre ce qu'il trouve.";
    simRendre();
    return;
  }
  const garde=SIM_ED.dcEtat?SIM_ED.dcEtat():null;
  SIM.occupeDC=true;
  SIM.dcRails={lignes:[], total:rails.length, encours:null};
  simProgresDemarrer();
  try{
    for(const r of rails){
      SIM.dcRails.encours=r.net;
      simRendre();
      const l={net:r.net, nets:r.nets};
      try{
        const imp=await SIM_ED.dcImporterSchema(r.net);
        if(imp&&imp.erreur)throw new Error(imp.erreur);
        const p=SIM_ED.cuivreDC();
        if(!p||p.erreur)throw new Error((p&&p.erreur)||"Rien à analyser.");
        const d=simDCDocument(p);
        const res=await simDCCalculer(d.doc).catch(e=>{
          throw new Error(simDCCauseTrame((e&&e.message)||String(e),p,d.finesse));
        });
        const m=simDCMesures(res);
        Object.assign(l,{mesures:m, classe:simDCClasse(m),
                         courant:simDCCourantTire(res)});
      }catch(e){
        l.erreur=(e&&e.message)||String(e);
      }
      SIM.dcRails.lignes.push(l);
    }
  }finally{
    if(SIM_ED.dcRestaurer)SIM_ED.dcRestaurer(garde);
    SIM.dcRails.encours=null;
    SIM.occupeDC=false;
    simProgresFini();
    simRendre();
  }
}

/* Le courant tiré : un sens, pas les deux — avec la masse, le même ampère
   sort du rail et rentre dans la masse. */
function simDCCourantTire(res){
  const cour=(res&&res.courant_par_net)||{};
  let tire=0, rendu=0;
  for(const n of Object.keys(cour)){
    if(cour[n]<0)tire-=cour[n]; else rendu+=cour[n];
  }
  return Math.max(tire,rendu);
}

function simTableauRails(){
  const R=SIM.dcRails;
  if(!R||!R.lignes.length)return '';
  const bud=SIM.dcBudget;
  const teinte=(v,b)=>(v>b)?"z0ko":((v>0.8*b)?"z0limite":"z0ok");
  let h='<p class="simNote">· <b>Tous les rails</b> : '+R.lignes.length+' sur '+
        R.total+(R.encours?' (calcul de '+esc(R.encours)+'…)':'')+
        '. Cliquez une ligne pour sa fiche complète.</p>'+
        '<table class="simTab simTabDC"><tr><th>Rail</th><th>Courant</th>'+
        "<th>Pire charge</th><th>Perdu</th><th>Échauf.</th><th>Vias</th></tr>";
  R.lignes.forEach((l,k)=>{
    const nom=esc(l.nets.join(" → "));
    const tr='<tr class="simDCRail" data-k="'+k+'" style="cursor:pointer">';
    if(l.erreur){
      h+=tr+'<td>'+nom+'</td><td colspan="5" class="z0ko">non calculé<small>'+
         esc(l.erreur)+"</small></td></tr>";
      return;
    }
    const m=l.mesures;
    h+=tr+'<td class="'+({dehors:"z0ko",limite:"z0limite"}[l.classe]||"z0ok")+'">'+
       nom+"</td><td>"+simNb(l.courant,3)+" A</td>"+
       "<td>"+esc((m.pire&&m.pire.repere)||"—")+"</td>"+
       '<td class="'+(m.pct==null?"":teinte(m.pct,bud.chute))+'">'+
       (m.pire?"−"+simNb(m.pire.chute*1e3,1)+" mV":"—")+
       (m.pct!=null?"<small>"+simNb(m.pct,2)+" %</small>":"")+"</td>"+
       '<td class="'+teinte(m.dt,bud.dt)+'">+'+simNb(m.dt,1)+" °C</td>"+
       '<td class="'+(m.viasKO.length?"z0ko":"z0ok")+'">'+
       (m.viasKO.length?m.viasKO.length+" en défaut":"ok")+"</td></tr>";
  });
  return h+"</table>";
}

/* Une ligne cliquée : ce rail seul, avec sa fiche. */
async function simDCOuvrirRail(k){
  const l=SIM.dcRails&&SIM.dcRails.lignes[k];
  if(!l||SIM.occupeDC)return;
  const imp=await SIM_ED.dcImporterSchema(l.net);
  if(imp&&imp.erreur){SIM.erreurDC=imp.erreur;simRendre();return;}
  await simDCLancer();
}

/* Le transport. Même forme que `simLancerCalcul` : le refus du serveur arrive
   en JSON sous « detail », et c'est CE texte qu'il faut montrer — il dit le
   motif et ce qu'il faut changer. Rendre le corps brut afficherait une page
   d'erreur HTTP à la place de la phrase utile. */
async function simDCCalculer(doc){
  await simConnecter();     // comme les autres analyses : le serveur trouvé, ou son refus expliqué
  const rep=await fetch((SIM_BASE||"")+SIM_DC_ROUTE,{
    method:"POST",
    headers:Object.assign({"Content-Type":"application/json"},ENTETE_WEB),
    body:JSON.stringify(doc)
  });
  let corps=null;
  try{corps=await rep.json();}catch(e){corps=null;}
  if(!rep.ok)
    throw new Error((corps&&corps.detail)||("Le serveur a refusé le calcul ("+
                    rep.status+")."));
  // un 200 sans résultat (proxy, corps vide) donnait « Dans le budget » et des rails « ok » en vert
  if(!corps||!Array.isArray(corps.bornes))throw new Error("Le serveur a répondu sans résultat lisible.");
  return corps;
}

/* LES PAGES ANNONCAIENT ENCORE « -1 » PENDANT QUE LE SERVEUR EN ETAIT A
   « -2 » : le serveur acceptait les deux, donc rien ne se voyait, et la
   version envoyee ne disait plus ce que le document contenait. Remis
   d'aplomb avec le passage a « -3 », qui ajoute la liste `vias`. */
const SIM_FORMAT="cao-sim-em-3";

let SIM_ED=null;                       // l'adaptateur de l'outil courant
let SIM_BASE=null;                     // racine retenue, "" = même origine
let SIM_ETAT=null;                     // réponse de la sonde : {dispo, limites…}

/* L'état du panneau.

   `objets` est la liste des objets de l'outil, dans l'ordre où ils ont été
   envoyés : `res.segments[i]` décrit `objets[i]`. C'est ce qui permet au
   canevas de peindre, et c'est pour cela que les deux listes ne sont jamais
   remplacées séparément.

   `suivre` NE S'ARME QUE PAR SA CASE. Il s'armait tout seul au premier
   calcul réussi, et c'était un piège : on calcule une piste, on clique sur
   une autre pour lire sa longueur, et le solveur repart — à chaque clic, sous
   n'importe quel onglet. Cliquer sur la carte est un geste de LECTURE ; seul
   celui qui a coché « suivre » a demandé qu'il devienne un ordre de calcul. */
const SIM={
  ouvert:false, occupe:false, suivre:false,
  /* Le moteur de calcul actif : 2D quasi-TEM (section droite). */
  moteur:"2d",
  res:null, objets:[], doc:null, err:"", portee:"", notes:[],
  modeDiffS:"sdd",
  /* LES LOTS : une sélection éparse, un résultat par morceau. `res`, `objets`,
     `portee`, `notes`, `couture` et `voisins` ci-dessus ne cessent pas
     d'exister pour autant — ils REFLÈTENT le lot actif (`lotActif`), et c'est
     ce qui permet à toute la fiche, aux exports et aux deux canevas de ne rien
     savoir des lots. Une sélection d'un seul morceau donne un lot, et le
     panneau se comporte exactement comme avant. Voir « LES LOTS », plus bas. */
  lots:[], lotActif:0, lotsAttendus:0,
  /* L'analyse DC a son propre etat : elle ne partage ni sa selection, ni son
     document, ni son verrou avec l'impedance. Les melanger ferait qu'un calcul
     de section en cours bloquerait un calcul de chute, et l'inverse. */
  resDC:null, occupeDC:false, erreurDC:"",
  /* Le balayage de tous les rails : une ligne par rail, voir `simDCTousLesRails`. */
  dcRails:null,
  /* Ce que le cuivre a imposé comme finesse de trame, et ce qu'il porte. */
  dcFinesse:null,
  /* CE QUE L'OUTIL SAIT DU MODÈLE et que le serveur ne peut pas deviner :
     l'empilage incomplet, les portées de perçage supposées, les tubes déduits
     d'une pastille. `cuivreDC()` les rendait déjà sous `notes` — rien ne les
     affichait, et un document dont tous les trous étaient supposés traversants
     ne le disait nulle part. C'est le pendant de `SIM.notes` pour l'impédance. */
  dcNotes:[],
  /* Les images de la carte, une par couche, construites a l'arrivee du
     resultat et non a chaque rafraichissement. `dcQuoi` dit LAQUELLE des
     grandeurs elles portent, et `dcCouche` LAQUELLE des couches se peint --
     `null` veut dire « celle que l'outil propose », voir `simDCCouchePeinte`.
     Superposer deux potentiels les melangerait sans le dire, donc il en faut
     une et une seule ; mais la CHOISIR est a l'utilisateur, pas au hasard de
     la premiere borne posee. */
  dcImages:null, dcQuoi:"echauffement", dcCouche:null,
  /* Les budgets : ce au-dela de quoi le resultat n'est plus acceptable. Ils ne
     changent aucun calcul -- ils donnent son sens au VERDICT, qui sans eux ne
     serait qu'un chiffre repete. `dt` est en DEGRES CELSIUS, comme tout ce qui
     est thermique dans ce panneau : un ecart de temperature vaut autant en
     kelvins qu'en degres Celsius, et les deux normes l'ecrivent en °C. */
  dcBudget:{chute:5, dt:10, via:null, densite:null},
  /* L'ambiante, en °C. Elle ne change aucun calcul -- l'echauffement est un
     ECART -- et sert a ecrire le point chaud en ABSOLU. */
  dcAmbiante:20,
  /* DEPUIS QUAND CA TOURNE, en millisecondes. Un bouton grise ne distingue pas
     « ca travaille » de « c'est bloque » ; un compteur qui avance, si. Voir
     `simProgres`. */
  depuis:0, taille:"",
  /* LE VOILE : ce qui n'est pas dans la simulation s'estompe. Deux valeurs
     d'usine, et la raison est dans `simVoileActif` -- la carte des impedances
     peint tout le cuivre selectionne, celle de la chute DC un seul net sur une
     seule couche. Voiler la carte entiere autour d'un fil enleve le contexte
     qui sert justement a lire le resultat. */
  voile:{z:true, dc:false},
  /* La conductivite du stratifie, saisie. Vide = le repli du solveur. */
  dcLambda:"",
  /* LA SONDE : le carreau sous le curseur, et sa valeur. `dcIndex` est la
     table qui va du carreau au rang du noeud -- bâtie une fois à l'arrivée du
     résultat, parce qu'un survol ne peut pas se permettre de parcourir dix
     mille nœuds à chaque pixel. */
  dcIndex:null, dcSonde:null,
  /* La masse de référence : l'ensemble des nets qui comptent comme plan de
     retour. `refAuto` dit qu'on suit encore la proposition de l'outil — dès
     qu'on décoche une case, non, et le choix tient. `refCle` est la liste des
     candidats pour laquelle la proposition a été faite : elle change quand on
     ouvre une autre carte, et c'est ce qui remet la proposition en vigueur. */
  ref:null, refAuto:true, refCle:null,
  /* Ce que l'outil a mesuré de la COUTURE de vias et du cuivre voisin qui
     n'est pas de la masse. Ni l'un ni l'autre n'entre dans le calcul ; les deux
     disent si le calcul veut dire quelque chose. */
  couture:null, voisins:[],
  /* Où l'on se trouve dans le panneau : la famille, et l'analyse dedans. On
     démarre sur ce qui existe — SI, impédance —, parce qu'ouvrir un panneau
     sur une famille vide n'apprendrait rien à qui vient de cliquer. */
  famille:"si", analyse:"impedance",
  /* LES RÉGLAGES SE REPLIENT. Sur le crosstalk ils occupent une pleine hauteur
     d'écran, et l'on passe son temps à faire défiler entre la réglette et les
     courbes qu'elle commande. Une fois l'analyse lancée on n'y touche plus :
     c'est le RÉSULTAT qu'on lit. Deux rangées ne se replient jamais — celle
     des boutons, sans quoi on ne pourrait plus relancer, et celle des
     avertissements de bande, qui dit que le calcul ne portera pas sur ce qu'on
     croit. Elles se marquent `simBarFixe` là où elles s'écrivent. L'état est
     GLOBAL au panneau et non par analyse : c'est un geste de mise en page, et
     le retrouver déplié en changeant d'onglet se lirait comme un défaut. */
  plie:false,
  /* Les fréquences vivent EN HERTZ ici et jusqu'au serveur ; `unite` ne dit
     que dans quoi on les écrit et les relit à l'écran. Séparer les deux est
     tout l'objet de la liste déroulante : saisir 868 en croyant écrire des
     mégahertz alors que le champ attendait des gigahertz donnait une bande
     ramenée de force, des pertes fausses d'un facteur trois, et rien à
     l'écran pour le voir avant le calcul. */
  saisie:{f1:1e8, f2:5e9, points:21, fc:1e9, z0:50, z02:0 /* port 2 ; 0 : comme le port 1 */, cible:50, tolPct:10, maille25d:null,
          /* LE COUPLAGE A SES PROPRES REGLAGES, et aucun ne change le calcul
             de la ligne seule. `cibleDiff`/`tolDiffPct` colorent le verdict de
             Z differentielle -- 100 ohms est la cible de l'USB et de
             l'Ethernet. `tr` est le TEMPS DE MONTEE, et c'est le seul des
             quatre qui parte au serveur : sous « Crosstalk » il fixe le genou
             du front, donc le seuil de pas de couture et la lecture des
             decibels sous la bande du signal. Zero veut dire « deduis-le de
             la bande », ce que le serveur fait par la regle du genou.
             `swing`, l'amplitude du signal, se saisit sous « Current Return
             Path » : elle fixe le rayonnement de la boucle de retour. */
          /* `tr` est en SECONDES et `swing` en VOLTS — comme les fréquences
             vivent en hertz. `uniteTr` et `uniteV` ne disent que dans quoi on
             les écrit. Un `tr` à zéro n'est pas un front instantané : c'est
             « déduis-le de la bande », ce que le serveur fait par la règle du
             genou. */
          /* LE NET DE L'AUTRE MOITIE DE LA PAIRE, quand on ne veut pas
             de la detection automatique. Vide veut dire « trouve-la » : les
             suffixes _P/_N, ou les paires que l'editeur declare. Rempli, il
             part dans `doc.paires` et le serveur ne fait plus de difference
             entre cette paire-la et une paire declaree — c'est ce qui permet
             de nommer une paire que rien dans les noms ne trahit. */
          paireN:"",
          diffPiste1:"", diffPiste2:"",
          cibleDiff:100, tolDiffPct:10, tr:0, uniteTr:"ps",
          swing:3.3, uniteV:"V",
          /* TROIS UNITÉS. `unite` écrit f₀ ; `uniteBande1` et `uniteBande2` écrivent
             les deux bouts de la bande S. Elles étaient autrefois confondues,
             puis il y en a eu deux, et maintenant trois pour permettre "10 kHz -> 1 GHz".
             Tout circule en hertz de bout en bout. */
          unite:"GHz", uniteBande1:"GHz", uniteBande2:"GHz"}
};

/* Les unités offertes, du hertz au gigahertz. Elles ne changent RIEN au
   calcul : elles multiplient ce qu'on tape et divisent ce qu'on relit. */
const SIM_UNITES=[
  {cle:"Hz",  f:1},
  {cle:"kHz", f:1e3},
  {cle:"MHz", f:1e6},
  {cle:"GHz", f:1e9}
];
function simUnite(){
  return SIM_UNITES.find(u=>u.cle===SIM.saisie.unite)||SIM_UNITES[3];
}
/* LES DEUX AUTRES GRANDEURS QUI SE SAISISSENT, ET LEURS UNITÉS.

   MÊME RÈGLE QUE POUR LES FRÉQUENCES, ET POUR LA MÊME RAISON : la valeur vit
   en SECONDES et en VOLTS d'un bout à l'autre — dans l'état, dans le document,
   jusqu'au solveur —, et l'unité ne dit que dans quoi on l'écrit à l'écran.
   Écrire 2 dans un champ qui attend des picosecondes en croyant écrire des
   nanosecondes est une faute qu'on ne voit pas : elle ne produit ni refus ni
   champ vide, seulement un bruit avant mille fois trop grand. Une liste ne se
   trompe pas de la même façon.

   Un front se saisit en picosecondes ou en nanosecondes selon la technologie —
   30 ps pour du SerDes, 5 ns pour du CMOS lent —, et une amplitude en volts ou
   en millivolts selon qu'on parle de LVCMOS ou de LVDS. */
const SIM_UNITES_TR=[
  {cle:"ps", f:1e-12},
  {cle:"ns", f:1e-9},
  {cle:"µs", f:1e-6}
];
const SIM_UNITES_V=[
  {cle:"mV", f:1e-3},
  {cle:"V",  f:1}
];
function simUniteTr(){
  return SIM_UNITES_TR.find(u=>u.cle===SIM.saisie.uniteTr)||SIM_UNITES_TR[0];
}
function simUniteV(){
  return SIM_UNITES_V.find(u=>u.cle===SIM.saisie.uniteV)||SIM_UNITES_V[1];
}
/* Les unités de la bande S. LE REPLI SE FAIT EN CASCADE :
   un état d'avant la séparation en trois porte `uniteBande`, on retombe
   dessus, puis sur `unite`. */
function simUniteBande1(){
  const cle=SIM.saisie.uniteBande1||SIM.saisie.uniteBande||SIM.saisie.unite;
  return SIM_UNITES.find(u=>u.cle===cle)||simUnite();
}
function simUniteBande2(){
  const cle=SIM.saisie.uniteBande2||SIM.saisie.uniteBande||SIM.saisie.unite;
  return SIM_UNITES.find(u=>u.cle===cle)||simUnite();
}

function simEl(id){return document.getElementById(id);}
/* Un nombre SAISI : « 1 500 » (espace de milliers, normale, insécable ou fine)
   se lisait 1, et la virgule décimale vaut le point. Illisible -> NaN, comme
   parseFloat : chaque appelant garde son repli. Une fonction, pas un const :
   le bundle peut l'appeler avant l'exécution de ce fichier. */
function simLireNb(t){
  return parseFloat(String(t==null?"":t).replace(/[\s\u00a0\u202f]/g,"").replace(",","."));
}
/* Virgule décimale, comme partout ailleurs dans les deux outils. */
function simNb(v,dec){
  /* null et "" sont FINIS pour isFinite (ils valent 0) : une grandeur que le
     serveur a rendue null (non finie chez lui) s'écrivait « 0,00 ». */
  if(v==null||v===""||!isFinite(v))return "—";
  return Number(v).toFixed(dec==null?2:dec).replace(".",",");
}

/* UNE COORDONNÉE N'EST PAS UN NOMBRE À LIRE, et la confondre avec un nombre à
   lire coûte le dessin entier. `simNb` écrit la virgule décimale française —
   c'est ce qu'il faut dans une fiche, et c'est exactement ce qu'un SVG ne sait
   pas lire : `x="123,45"` est un attribut invalide, que le navigateur ramène à
   zéro sans rien signaler, et `points="12,3 45,6"` se relit comme QUATRE
   nombres au lieu de deux paires — d'où un éventail de traits partant tous du
   même point, qui ressemble à un défaut de calcul et n'en est pas un.

   Toute géométrie SVG passe donc par ici, et par nulle part ailleurs. La
   courbe des paramètres S s'en tire depuis toujours parce qu'elle emploie
   `toFixed` directement ; c'est la même règle, écrite une fois. */
function simXY(v){
  return isFinite(v)?Number(v).toFixed(2):"0";
}
/* Une fréquence se lit en GHz au-dessus du gigahertz, en MHz en dessous : une
   bande 100 MHz – 5 GHz écrite tout en hertz est illisible. */
function simFreq(hz){
  if(hz>=1e9)return simNb(hz/1e9,3)+" GHz";
  if(hz>=1e6)return simNb(hz/1e6,1)+" MHz";
  return simNb(hz/1e3,1)+" kHz";
}
/* Un retard se compte en picosecondes sur une carte, en nanosecondes sur une
   longue liaison. */
function simRetard(s){
  const ps=s*1e12;
  return ps>=1000?simNb(ps/1000,3)+" ns":simNb(ps,1)+" ps";
}
function simDb(c){
  const m=Math.hypot(c[0],c[1]);
  return m>1e-15?20*Math.log10(m):SIM_PLANCHER;
}
const SIM_PLANCHER=-300;

/* ==========================================================================
   ANALYSE D'INTÉGRITÉ D'ALIMENTATION : IMPÉDANCE DU PDN Z(ω)
   Calcul et tracé de l'impédance fréquentielle complexe du réseau d'alimentation
   (10 kHz à 1 GHz) avec injection des modèles réels Murata (ESR/ESL),
   impédance cible Z_target, régulateur (VRM) et cavité de plans PWR/GND.
   ========================================================================== */

/* Base des parasites réels des composants Murata (extraits des sous-circuits
   SPICE .sub/.mod). C'est la copie qui voyage avec la page : dans le
   navigateur, `require` n'existe pas et parasites-murata.json n'est pas lu.
   Elle vivait dans l'éditeur PCB seul, si bien que la visionneuse ne trouvait
   jamais un MPN Murata et retombait sur les valeurs génériques. */
const SIM_PARASITES_MURATA_DEFAUT = {"GCM0335C1E120FA16":{"c":1.2e-11,"esl":2.65e-10,"esr":0.39},"GCM0335C1E1R8CA16":{"c":1.8e-12,"esl":2.21e-10,"esr":1.37},"GCM0335C1E220JA16":{"c":2.2e-11,"esl":2.46e-10,"esr":0.289},"GCM0335C1E3R3CA16":{"c":3.3e-12,"esl":2.39e-10,"esr":0.686},"GCM0335C1E470FA16":{"c":4.7e-11,"esl":2.43e-10,"esr":0.212},"GCM0335C1E6R8CA16":{"c":6.8e-12,"esl":2.49e-10,"esr":0.454},"GCM033R71E102KA03":{"c":1e-09,"esl":2.81e-10,"esr":0.27},"GCM1555C1H100JA16":{"c":1e-11,"esl":3.31e-10,"esr":0.409},"GCM1555C1H101JA16":{"c":1e-10,"esl":3.74e-10,"esr":0.161},"GCM1555C1H120JA16":{"c":1.2e-11,"esl":3.74e-10,"esr":0.376},"GCM1555C1H121JA16":{"c":1.2e-10,"esl":3.48e-10,"esr":0.163},"GCM1555C1H150JA16":{"c":1.5e-11,"esl":4.03e-10,"esr":0.351},"GCM1555C1H181JA16":{"c":1.8e-10,"esl":3.61e-10,"esr":0.135},"GCM1555C1H1R5BA16":{"c":1.5e-12,"esl":4.02e-10,"esr":1.0},"GCM1555C1H1R8CA16":{"c":1.8e-12,"esl":3.65e-10,"esr":0.758},"GCM1555C1H220JA16":{"c":2.2e-11,"esl":4e-10,"esr":0.278},"GCM1555C1H221JA16":{"c":2.2e-10,"esl":4.11e-10,"esr":0.128},"GCM1555C1H2R0CA16":{"c":2e-12,"esl":3.48e-10,"esr":0.621},"GCM1555C1H330JA16":{"c":3.3e-11,"esl":3.88e-10,"esr":0.245},"GCM1555C1H331JA16":{"c":3.3e-10,"esl":3.91e-10,"esr":0.113},"GCM1555C1H390JA16":{"c":3.9e-11,"esl":3.82e-10,"esr":0.226},"GCM1555C1H3R0BA16":{"c":3e-12,"esl":3.26e-10,"esr":0.543},"GCM1555C1H3R3CA16":{"c":3.3e-12,"esl":3.26e-10,"esr":0.542},"GCM1555C1H3R9BA16":{"c":3.9e-12,"esl":3.3e-10,"esr":0.547},"GCM1555C1H470JA16":{"c":4.7e-11,"esl":3.83e-10,"esr":0.195},"GCM1555C1H471JA16":{"c":4.7e-10,"esl":3.55e-10,"esr":0.108},"GCM1555C1H4R0BA16":{"c":4e-12,"esl":3.42e-10,"esr":0.534},"GCM1555C1H4R7CA16":{"c":4.7e-12,"esl":3.34e-10,"esr":0.486},"GCM1555C1H560JA16":{"c":5.6e-11,"esl":3.64e-10,"esr":0.182},"GCM1555C1H5R0CA16":{"c":5e-12,"esl":3.38e-10,"esr":0.472},"GCM1555C1H5R6DA16":{"c":5.6e-12,"esl":3.34e-10,"esr":0.467},"GCM1555C1H680JA16":{"c":6.8e-11,"esl":4.15e-10,"esr":0.231},"GCM1555C1H6R0DA16":{"c":6e-12,"esl":3.39e-10,"esr":0.462},"GCM1555C1H6R8BA16":{"c":6.8e-12,"esl":3.44e-10,"esr":0.455},"GCM1555C1H6R8DA16":{"c":6.8e-12,"esl":3.44e-10,"esr":0.455},"GCM1555C1H8R2DA16":{"c":8.2e-12,"esl":3.44e-10,"esr":0.436},"GCM1555C1H9R0DA16":{"c":9e-12,"esl":3.55e-10,"esr":0.434},"GCM155R71C104KA55":{"c":1.02e-07,"esl":3.86e-10,"esr":0.0195},"GCM155R71H102KA37":{"c":1.01e-09,"esl":3.56e-10,"esr":0.279},"GCM155R71H103KA55":{"c":9.97e-09,"esl":3.26e-10,"esr":0.0555},"GCM155R71H104KE02":{"c":9.43e-08,"esl":3.49e-10,"esr":0.0219},"GCM155R71H152KA37":{"c":1.51e-09,"esl":3.41e-10,"esr":0.227},"GCM155R71H222KA37":{"c":2.2e-09,"esl":3.6e-10,"esr":0.192},"GCM155R71H223KA55":{"c":2.13e-08,"esl":3.41e-10,"esr":0.0426},"GCM1885C1H331JA16":{"c":3.3e-10,"esl":5.6e-10,"esr":0.0991},"GCM1885C1H332JA16":{"c":3.31e-09,"esl":5.1e-10,"esr":0.036},"GCM188R71E105KA64":{"c":6.98e-07,"esl":5.88e-10,"esr":0.0106},"GCM188R71E474KA49":{"c":3.76e-07,"esl":5.15e-10,"esr":0.0124},"GCM188R71H102KA37":{"c":1.05e-09,"esl":6.1e-10,"esr":0.317},"GCM188R71H104KA57":{"c":9.82e-08,"esl":4.92e-10,"esr":0.0192},"GCM188R71H224KA64":{"c":2.18e-07,"esl":5.5e-10,"esr":0.0126},"GCM188R71H682KA37":{"c":6.82e-09,"esl":5.8e-10,"esr":0.107},"GCM21BR71C475KA73":{"c":2.95e-06,"esl":6.73e-10,"esr":0.00607},"GCM21BR71E105KA56":{"c":9.89e-07,"esl":6.54e-10,"esr":0.00783},"GCM32ER71E106KA57":{"c":9.74e-06,"esl":9.58e-10,"esr":0.00265},"GRM011R60G104ME01":{"c":8.39e-08,"esl":1.44e-10,"esr":0.0335},"GRM022R60G105ME01":{"c":6.18e-07,"esl":2.24e-10,"esr":0.0114},"GRM0335C1E180JA01":{"c":1.8e-11,"esl":2.47e-10,"esr":0.302},"GRM0335C1E1R0WA01":{"c":1e-12,"esl":3.16e-10,"esr":0.842},"GRM0335C1H1R5CA01":{"c":1.5e-12,"esl":2.59e-10,"esr":1.19},"GRM0335C1H1R6CA01":{"c":1.6e-12,"esl":2.59e-10,"esr":1.15},"GRM0335C1H2R9CA01":{"c":2.9e-12,"esl":2.79e-10,"esr":0.721},"GRM0335C1H5R9BA01":{"c":5.9e-12,"esl":2.72e-10,"esr":0.463},"GRM1555C1H180GA01":{"c":1.8e-11,"esl":3.81e-10,"esr":0.321},"GRM1555C1H1R0WA01":{"c":1e-12,"esl":4.51e-10,"esr":0.994},"GRM1555C1H240JA01":{"c":2.4e-11,"esl":3.74e-10,"esr":0.284},"GRM1555C1H2R1BA01":{"c":2.1e-12,"esl":3.5e-10,"esr":0.75},"GRM1555C1H2R4BA01":{"c":2.4e-12,"esl":3.45e-10,"esr":0.721},"GRM1555C1H3R6BA01":{"c":3.6e-12,"esl":3.35e-10,"esr":0.619},"GRM1555C1H750JA01":{"c":7.5e-11,"esl":4.02e-10,"esr":0.188},"GRM1555C1H7R5DA01":{"c":7.5e-12,"esl":3.1e-10,"esr":0.457},"GRM1555C1H910JA01":{"c":9.1e-11,"esl":3.78e-10,"esr":0.177},"GRM1555C1HR70WA01":{"c":7e-13,"esl":4.56e-10,"esr":1.15},"GRM155R61A474KE15":{"c":4.44e-07,"esl":4.19e-10,"esr":0.0143},"GRM155R61E225KE11":{"c":1.73e-06,"esl":4.48e-10,"esr":0.00814},"GRM155R71E473KA88":{"c":4.64e-08,"esl":3.63e-10,"esr":0.0288},"GRM188R61A106MAAL":{"c":7.91e-06,"esl":6.81e-10,"esr":0.00452},"GRM188R61C105KA12":{"c":9.32e-07,"esl":5.91e-10,"esr":0.00848},"GRM188R61C475KE11":{"c":3.68e-06,"esl":6.04e-10,"esr":0.00532},"GRM2165C1H471JA01":{"c":4.7e-10,"esl":5.25e-10,"esr":0.0772},"GRM2165C2A221JA01":{"c":2.2e-10,"esl":4.63e-10,"esr":0.0953},"GRM21BR61A226ME44":{"c":1.7e-05,"esl":7.82e-10,"esr":0.0031},"GRM21BR61A476ME15":{"c":3.8e-05,"esl":8.64e-10,"esr":0.00307},"GRM21BR71H474KA88":{"c":4.74e-07,"esl":6.32e-10,"esr":0.0094},"LQW15AN10NG00":{"dcr":0.12,"l":1.2e-08},"LQW15AN11NG00":{"dcr":0.1,"l":1.26e-08},"LQW15AN12NG00":{"dcr":0.1,"l":1.4e-08},"LQW15AN15NH00":{"dcr":0.11,"l":1.72e-08},"LQW15AN16NG80":{"dcr":0.105,"l":1.69e-08},"LQW15AN18NG80":{"dcr":0.108,"l":1.94e-08},"LQW15AN22NJ00":{"dcr":0.21,"l":2.57e-08},"LQW15AN2N4B00":{"dcr":0.03,"l":2.49e-09},"LQW15AN2N5C00":{"dcr":0.03,"l":3.12e-09},"LQW15AN2N6C00":{"dcr":0.03,"l":2.31e-09},"LQW15AN2N7B00":{"dcr":0.03,"l":3.08e-09},"LQW15AN2N7C00":{"dcr":0.03,"l":3.08e-09},"LQW15AN33NG00":{"dcr":0.45,"l":3.87e-08},"LQW15AN39NH00":{"dcr":0.5,"l":4.5e-08},"LQW15AN3N0B00":{"dcr":0.05,"l":2.77e-09},"LQW15AN3N3C10":{"dcr":0.028,"l":3.37e-09},"LQW15AN3N6C80":{"dcr":0.025,"l":3.5e-09},"LQW15AN3N9B00":{"dcr":0.05,"l":4.39e-09},"LQW15AN47NH00":{"dcr":0.77,"l":5.51e-08},"LQW15AN4N2B80":{"dcr":0.036,"l":4.11e-09},"LQW15AN4N7C00":{"dcr":0.05,"l":5.58e-09},"LQW15AN5N6C10":{"dcr":0.0368,"l":5.72e-09},"LQW15AN7N5G00":{"dcr":0.09,"l":8.73e-09},"LQW15AN8N2G00":{"dcr":0.1,"l":8.91e-09},"LQW15AN9N1H00":{"dcr":0.1,"l":9.53e-09},"LQW15AN9N5J80":{"dcr":0.067,"l":9.93e-09}};
var SIM_PARASITES_MURATA = (typeof window !== "undefined" && window.SIM_PARASITES_MURATA) || (typeof global !== "undefined" && global.SIM_PARASITES_MURATA) || null;
if (!SIM_PARASITES_MURATA && typeof require === "function") {
  try {
    const fs = require("fs");
    const path = require("path");
    const cands = [
      path.join(__dirname, "parasites-murata.json"),
      path.join(__dirname, "..", "commun", "parasites-murata.json"),
      path.join(__dirname, "..", "..", "commun", "parasites-murata.json"),
      path.join(process.cwd(), "commun", "parasites-murata.json")
    ];
    for (const c of cands) {
      if (fs.existsSync(c)) {
        SIM_PARASITES_MURATA = JSON.parse(fs.readFileSync(c, "utf8"));
        break;
      }
    }
  } catch (_) {}
}
if (!SIM_PARASITES_MURATA) SIM_PARASITES_MURATA = SIM_PARASITES_MURATA_DEFAUT;
if (typeof window !== "undefined" && SIM_PARASITES_MURATA) {
  window.SIM_PARASITES_MURATA = SIM_PARASITES_MURATA;
}
if (typeof global !== "undefined" && SIM_PARASITES_MURATA) {
  global.SIM_PARASITES_MURATA = SIM_PARASITES_MURATA;
}
/* Servie par web_cao, la table est relue dans les .sub de lib_simulation :
   un modèle ajouté à la bibliothèque compte sans rien régénérer. Elle complète
   l'objet en place — les deux noms (variable et window) le voient. Hors
   serveur (monofichier ouvert en double-clic), la copie ci-dessus reste. */
if (typeof location !== "undefined" && /^https?:$/.test(location.protocol) &&
    typeof fetch === "function" && SIM_PARASITES_MURATA) {
  fetch("/api/lib/parasites")
    .then(r => r.ok ? r.json() : null)
    .then(j => { if (j && typeof j === "object") Object.assign(SIM_PARASITES_MURATA, j); })
    .catch(() => {});
}
/* « lib/simulation/X.sub », tel que l'écrit le catalogue, se cherche « X » :
   sans ce rognage, seule la référence exacte trouvait la table, et une
   référence à suffixe d'emballage (…A16D) retombait sur les valeurs génériques. */
function simCleModele(k) {
  return String(k || "").replace(/^.*[\\\/]/, "").replace(/\.(sub|mod)$/i, "").trim().toUpperCase();
}

const SIM_PDN = {
  rail: "",
  vdd: 3.3,
  ripplePct: 5.0,
  deltaIA: 1.0,
  zTarget: 0.165,
  rVrmMOhm: 2.0,
  fVrmKhz: 100.0,
  planActif: true,
  /* Surface de cuivre en regard, en cm². null : toute la boîte a × b. Elle
     peut être plus petite que la boîte (plan partiel), jamais plus grande. */
  planSurfaceCm2: null,
  planDimXmm: 50.0,
  planDimYmm: 50.0,
  planEpaisseurUm: 100.0,
  planEr: 4.3,
  planTanD: 0.02,
  caviteModesActif: true,
  caviteModeSel: "TM10",
  /* Position du port d'observation, c'est-à-dire du composant alimenté dont on
     regarde l'impédance. Par défaut un coin : c'est un ventre pour TOUS les
     modes, donc le cas le plus défavorable. Ces coordonnées sont dans le repère
     de la carte, le même que celui des condensateurs. */
  portXmm: 0.0,
  portYmm: 0.0,
  /* Ouverture effective d'un port, en mm : l'écartement de la paire de vias qui
     traverse les deux plans, antipads compris. Ce n'est pas un détail cosmétique.
     L'auto-impédance d'un port PONCTUEL diverge — la somme modale de Z_ii croît
     sans limite avec l'ordre de troncature — et c'est la taille finie du port qui
     la fait converger, en filtrant les modes plus courts que le port lui-même. */
  portTailleMm: 1.5,
  /* Composant retenu comme point observé par la détection (vide : coin). */
  portRef: "",
  /* L'origine de la cavité, exprimée dans le repère de la carte que l'outil
     affiche (origine utilisateur de l'éditeur, coordonnées du fichier dans la
     visionneuse). portXmm / portYmm sont saisis dans CE repère-là : le solveur
     les ramène à la cavité en retranchant cette origine. */
  caviteX0Carte: 0,
  caviteY0Carte: 0,
  /* L'assistant ΔI : les appels de courant (null : pas encore construits) et
     ce que l'outil sait de la charge ({ref, courantA, freqHz}). */
  evenements: null,
  chargeInfo: null,
  // La fiche de la charge (valeurs de datasheet), relue du profil par pièce.
  fiche: null,
  /* ΔI est celui de l'assistant (le plus gros appel de courant) tant que
     l'utilisateur ne le saisit pas lui-même. */
  deltaIManuel: false,
  /* L'assistant ΔI est une OPTION : décoché, le panneau reste simple (ΔI
     saisi, une cible). null : pas encore lu dans le profil. */
  assistantActif: null,
  /* Ce que la détection a conclu de la cavité : la paire de plans retenue, ou
     pourquoi il n'y en a pas. Affiché tel quel dans le panneau. */
  caviteNote: "",
  caviteTrouvee: null,
  fMin: 1e4,
  fMax: 1e9,
  /* Haut de la bande jugée : au-delà, c'est la capacité de la puce et du
     boîtier qui alimente la charge, la carte n'y peut plus rien. La courbe,
     elle, reste tracée jusqu'à fMax. */
  fJugeMax: 1e8,
  nbPoints: 200,
  condensateurs: [],
  /* Le rail dont Vdd a été lu, et ce qu'il faut en dire quand son nom ne le donne pas. */
  railVdd: null,
  vddNote: "",
  // L'instantané de la dernière détection, et la révision de la carte calculée.
  detecte: null,
  rev: undefined,
  result: null,
  erreur: null,
  occupe: false
};

function simPDNFormatFreq(f) {
  if (f >= 1e9) return (f / 1e9).toFixed(1) + " GHz";
  if (f >= 1e6) return (f / 1e6).toFixed(1) + " MHz";
  if (f >= 1e3) return (f / 1e3).toFixed(1) + " kHz";
  return f.toFixed(0) + " Hz";
}

function simPDNFormatZ(z) {
  if (z == null || isNaN(z)) return "—";
  if (z < 0.001) return (z * 1e6).toFixed(1) + " µΩ";
  if (z < 1.0) return (z * 1e3).toFixed(1) + " mΩ";
  if (z < 1e3) return z.toFixed(2) + " Ω";
  if (z < 1e6) return (z / 1e3).toFixed(2) + " kΩ";
  return (z / 1e6).toFixed(2) + " MΩ";
}

/* La valeur d'un condensateur en FARADS, lue dans le champ valeur. UNE
   lecture pour l'éditeur, la visionneuse et le PDN : il y en avait trois, qui
   lisaient « 4.7uF/16V » 0 ici et 4,7 µF là, et « 10k » (une résistance)
   10 000 F — une résistance devenait un découplage parfait entre deux plans.
   On prend le premier mot qui est une capacité (« 10V 1uF » → 1 µF), notation
   « 4n7 » comprise. Sans préfixe, « 100 » n'est pas cent farads : c'est une
   valeur qu'on ne sait pas lire, et le serveur a son repli annoncé.
   « 10 µF » (un blanc avant l'unité, F exigé pour ne pas coller « 10 m »),
   « 10μF » (le mu GREC, U+03BC, que /i confond avec le micro U+00B5) et
   « 10uF,X7R » se lisent aussi : ils rendaient 0 ou NaN, et le découplage
   retombait en silence sur 100 nF. */
function simValeurFarads(txt){
  const mult = {p:1e-12, n:1e-9, u:1e-6, "µ":1e-6, "μ":1e-6, m:1e-3};
  const colle = String(txt || "").trim().replace(/(\d)\s+(?=[pnuµμm]F(?![A-Za-z0-9]))/gi, "$1");
  for(const mot of colle.split(/[\s\/;_()±]+/)){
    const m = mot.match(/^(\d+(?:[.,]\d+)?)(p|n|u|µ|μ|m)(\d*)(F?)(?![A-Za-z0-9])/i);
    // « 3M 100nF » : un m sans F est une marque ou un mégaohm, pas des millifarads.
    if(!m || (/m/i.test(m[2]) && !m[4])) continue;
    const ent = m[1].replace(",", ".");
    const v = parseFloat(m[3] && ent.indexOf(".") < 0 ? ent + "." + m[3] : ent);
    if(isFinite(v) && v > 0) return v * mult[m[2].toLowerCase()];
  }
  return 0;
}

/* ==========================================================================
   CE QUE LES ADAPTATEURS PARTAGENT
   L'éditeur PCB et la visionneuse IPC-2581 lisent chacun leur modèle, mais
   décident de la même façon ce qui est un condensateur, ce qu'il vaut, comment
   il est monté et entre quels plans il découple. Deux copies de ces règles,
   ce sont deux réponses différentes pour la même carte.
   ========================================================================== */

const SIM_PDN_MASSE_RE = /^(gnd|0v|vss|ground|earth|mass|masse|[adp]?gnd.*)$/i;
function simPDNEstMasse(n) {
  return SIM_PDN_MASSE_RE.test(String(n == null ? "" : n).trim());
}

/* EST-CE UN CONDENSATEUR ? Le test historique `/^[cC]/` sur la référence
   prenait CN1, CONN2 ou CR1 pour des condensateurs : un connecteur relié entre
   le rail et la masse entrait dans la liste de découplage comme un 100 nF. Et
   dans l'éditeur, un type absent valait « capacitor » par défaut : tout circuit
   intégré alimenté y passait aussi.
   Ordre des preuves : le type déclaré s'il dit quelque chose, puis la
   référence (C suivi d'un chiffre), puis la valeur en farads — à condition que
   la référence ne désigne pas une autre famille. Plus de quatre broches, ce
   n'est pas un condensateur de découplage (un traversant en a trois ou quatre). */
const SIM_PDN_REF_AUTRE = /^(CN|CON|CR|CP|CT|CB|CLK|CPU|U|IC|J|P|X|Y|R|RN|L|FB|D|LED|Q|T|K|SW|S|TP|F|BT|M|H|MH|FID)/i;
const SIM_PDN_TYPE_AUTRE = /resist|induct|connect|diode|transist|crystal|oscil|ferrite|bead|led|switch|fuse|relay|test|^ic$|^u$|integrated/i;
function simPDNEstCondensateur(o) {
  o = o || {};
  const type = String(o.type || "").trim();
  if (/cap/i.test(type)) return true;
  if (type && SIM_PDN_TYPE_AUTRE.test(type)) return false;
  if (typeof o.nbBroches === "number" && o.nbBroches > 4) return false;
  const ref = String(o.ref || "").trim();
  if (/^C[_-]?\d/i.test(ref)) return true;
  if (SIM_PDN_REF_AUTRE.test(ref)) return false;
  return /^\s*\d+(?:[.,]\d+)?\s*[pnuµm]?F\b/i.test(String(o.val || ""));
}

/* PARASITES D'UN CONDENSATEUR. La base Murata d'abord (clé : modèle SPICE, MPN
   ou nom de pièce), puis des valeurs typiques par boîtier et par capacité. */
function simPDNParasitesDefaut(texteBoitier, cap, texteDielectrique) {
  const t = String(texteBoitier || "");
  let esl = 1.0e-9;
  if (/0201/.test(t)) esl = 0.20e-9;
  else if (/0402/.test(t)) esl = 0.45e-9;
  else if (/0603/.test(t)) esl = 0.70e-9;
  else if (/0805/.test(t)) esl = 0.90e-9;
  else if (/1206/.test(t)) esl = 1.20e-9;
  /* Seuils avec une marge relative : « 10uF » se lit 10 × 1e-6, qui vaut
     9,999…e-6 en flottant et tomberait sinon dans la tranche du dessous. */
  const c = (cap || 0) * (1 + 1e-9);
  let esr = 0.03;
  if (/C0G|NP0/i.test(String(texteDielectrique || ""))) esr = 0.025;
  else if (c >= 10e-6) esr = 0.008;
  else if (c >= 1e-6) esr = 0.015;
  else if (c >= 100e-9) esr = 0.028;
  return { esl: esl, esr: esr };
}
function simPDNParasitesCapa(o) {
  o = o || {};
  const cles = [o.spice, o.mpn, o.partName].map(simCleModele).filter(Boolean);
  const dict = SIM_PARASITES_MURATA || null;
  let hit = null;
  if (dict) for (const k of cles) { if (dict[k]) { hit = dict[k]; break; } }
  const valeur = simValeurFarads(o.val);
  const cap = (hit && hit.c) || o.cap || valeur || 100e-9;
  const texte = [o.pkg, o.ref, o.partName].join(" ");
  const d = simPDNParasitesDefaut(texte, cap, cles.join(" "));
  return {
    cap: cap,
    esr: (hit && hit.esr != null) ? hit.esr : (o.esr != null ? o.esr : d.esr),
    esl: (hit && hit.esl != null) ? hit.esl : (o.esl != null ? o.esl : d.esl),
    prov: hit ? "spice" : (o.prov || "defaut")
  };
}

/* INDUCTANCE DE MONTAGE. La table par boîtier suppose le plan à
   SIM_PDN_H_REF_MM sous la face du composant — un 4 couches ordinaire. Quand la
   cavité est connue, on corrige par la longueur réelle de la paire de vias entre
   la pastille et le premier plan de la cavité : un condensateur au-dessus d'un
   plan en couche 7 ne voit pas la même boucle qu'au-dessus de la couche 2.
   Paire de vias : L/h = (μ₀/π)·ln(s/r), s = 1 mm, r = 0,15 mm → 0,76 nH/mm.
   Sous la cavité, c'est l'épandage qui prend le relais. */
const SIM_PDN_L_MOUNT_BOITIER = [
  [/0201/, 0.35e-9], [/0402/, 0.50e-9], [/0603/, 0.75e-9],
  [/0805/, 1.00e-9], [/1206/, 1.30e-9], [/radial|elec|tant/i, 2.50e-9]
];
const SIM_PDN_L_MOUNT_DEFAUT = 0.8e-9;
const SIM_PDN_H_REF_MM = 0.2;
const SIM_PDN_L_VIA_PAR_MM = 0.76e-9;
function simPDNInductanceMontage(pkg, hMm) {
  const t = String(pkg || "");
  let l = SIM_PDN_L_MOUNT_DEFAUT;
  for (const [re, v] of SIM_PDN_L_MOUNT_BOITIER) if (re.test(t)) { l = v; break; }
  if (typeof hMm === "number" && isFinite(hMm) && hMm >= 0) {
    l = Math.max(0.1e-9, l + SIM_PDN_L_VIA_PAR_MM * (hMm - SIM_PDN_H_REF_MM));
  }
  return l;
}

/* LA CAVITÉ DU RAIL. Une paire de plans n'existe que si le rail a un versement
   de cuivre en regard d'un versement de masse. On la cherchait jadis dans le
   premier diélectrique de l'empilage, et on la supposait partout : une carte
   deux couches recevait une fausse cavité de 100 µm sur toute sa surface.

   `desc` décrit la carte dans le repère de l'outil, en mm :
     epCu  : épaisseur de chaque conducteur, dans l'ordre physique (dessus d'abord)
     gaps  : [{t, er, df}] entre les conducteurs i et i+1 (t = 0 : inconnu)
     zones : [{rang, net, aireMm2, x1, y1, x2, y2}] — versements de cuivre
     noms  : nom de chaque conducteur, pour le message
     estMasse : (facultatif) le test de masse de l'outil, sinon simPDNEstMasse

   On garde, par couche, le plus grand versement du rail et le plus grand
   versement de masse, et parmi les couples qui se font face on retient le plus
   rapproché : c'est lui qui porte l'essentiel de la capacité et le moins
   d'inductance. La surface de la cavité est celle qui est commune aux deux
   versements, approchée par la plus petite des trois : aire du rail, aire de la
   masse, recouvrement de leurs boîtes. */
const SIM_PDN_AIRE_MIN_MM2 = 100;
const SIM_PDN_EP_REPLI_MM = 0.1;
function simPDNChoisirCavite(desc) {
  desc = desc || {};
  const rail = String(desc.rail || "").trim().toLowerCase();
  const epCu = desc.epCu || [];
  const gaps = desc.gaps || [];
  const noms = desc.noms || [];
  const nomCouche = r => noms[r] || ("L" + (r + 1));
  const plusGrandes = filtre => {
    const m = new Map();
    for (const z of (desc.zones || [])) {
      if (!z || !filtre(z.net) || !(z.aireMm2 >= SIM_PDN_AIRE_MIN_MM2)) continue;
      const deja = m.get(z.rang);
      if (!deja || z.aireMm2 > deja.aireMm2) m.set(z.rang, z);
    }
    return m;
  };
  const zRail = plusGrandes(n => String(n || "").trim().toLowerCase() === rail);
  // Un outil qui classe ses nets (la visionneuse) peut dire lui-même qui est la masse.
  const zGnd = plusGrandes(typeof desc.estMasse === "function" ? desc.estMasse : simPDNEstMasse);
  if (!rail || !zRail.size) {
    return { trouve: false, raison: "Le rail « " + (desc.rail || "?") + " » n'a aucun versement de cuivre " +
             "d'au moins " + (SIM_PDN_AIRE_MIN_MM2 / 100) + " cm² : pas de plan d'alimentation, donc pas de " +
             "cavité. Chaque condensateur est relié à la charge par sa piste (colonne « Piste »)." };
  }
  if (!zGnd.size) {
    return { trouve: false, raison: "Aucun plan de masse d'au moins " + (SIM_PDN_AIRE_MIN_MM2 / 100) +
             " cm² sur la carte : le plan du rail n'a rien en regard, pas de cavité." };
  }
  let meilleur = null, paires = 0;
  for (const [rr, zr] of zRail) {
    for (const [rg, zg] of zGnd) {
      if (rr === rg) continue;
      const x1 = Math.max(zr.x1, zg.x1), y1 = Math.max(zr.y1, zg.y1);
      const x2 = Math.min(zr.x2, zg.x2), y2 = Math.min(zr.y2, zg.y2);
      if (!(x2 > x1 && y2 > y1)) continue;
      const surf = Math.min(zr.aireMm2, zg.aireMm2, (x2 - x1) * (y2 - y1));
      if (surf < SIM_PDN_AIRE_MIN_MM2) continue;
      paires++;
      let t = 0, ser = 0, sdf = 0, suppose = false;
      for (let i = Math.min(rr, rg); i < Math.max(rr, rg); i++) {
        const g = gaps[i] || {};
        const gt = g.t > 0 ? g.t : (suppose = true, SIM_PDN_EP_REPLI_MM);
        t += gt; ser += gt * (g.er > 0 ? g.er : 4.3); sdf += gt * (g.df > 0 ? g.df : 0.02);
      }
      const c = { rr, rg, x1, y1, x2, y2, surf, t, er: ser / t, df: sdf / t, suppose };
      if (!meilleur || t < meilleur.t - 1e-9 || (Math.abs(t - meilleur.t) <= 1e-9 && surf > meilleur.surf)) {
        meilleur = c;
      }
    }
  }
  if (!meilleur) {
    return { trouve: false, raison: "Le plan du rail « " + desc.rail + " » ne fait face à aucun plan de " +
             "masse (couches ou emprises disjointes) : pas de cavité." };
  }
  const haut = Math.min(meilleur.rr, meilleur.rg), bas = Math.max(meilleur.rr, meilleur.rg);
  let hHaut = 0, hBas = 0;
  for (let i = 0; i < haut; i++) hHaut += (epCu[i] || 0) + ((gaps[i] && gaps[i].t) || SIM_PDN_EP_REPLI_MM);
  for (let i = bas; i + 1 < epCu.length; i++) hBas += ((gaps[i] && gaps[i].t) || SIM_PDN_EP_REPLI_MM) + (epCu[i + 1] || 0);
  const r3 = v => Math.round(v * 1000) / 1000;
  return {
    trouve: true,
    rangRail: meilleur.rr, rangGnd: meilleur.rg,
    raison: "Cavité " + nomCouche(meilleur.rr) + " (" + desc.rail + ") ↔ " + nomCouche(meilleur.rg) +
            " (masse), " + (meilleur.t * 1000).toFixed(0) + " µm" + (meilleur.suppose ? " (épaisseur supposée)" : "") +
            ", " + (meilleur.surf / 100).toFixed(1) + " cm² en regard" +
            (paires > 1 ? ". Seule la plus rapprochée des " + paires + " paires de plans du rail est comptée" : ""),
    epaisseurUm: r3(meilleur.t * 1000),
    epaisseurSupposee: meilleur.suppose,
    er: Math.round(meilleur.er * 100) / 100,
    tanD: Math.round(meilleur.df * 10000) / 10000,
    surfaceCm2: Math.round(meilleur.surf) / 100,
    dimXmm: r3(meilleur.x2 - meilleur.x1), dimYmm: r3(meilleur.y2 - meilleur.y1),
    x0Mm: r3(meilleur.x1), y0Mm: r3(meilleur.y1),
    hHautMm: r3(hHaut), hBasMm: r3(hBas)
  };
}

/* Applique à SIM_PDN ce qu'un adaptateur a trouvé. Sans cavité, le plan est
   décoché et la raison est gardée pour le panneau : le calcul reste possible,
   mais il dit sur quoi il repose. Un adaptateur ancien, qui ne rend pas
   `trouve`, garde le comportement d'avant. */
function simPDNAppliquerCavite(cp) {
  if (!cp) return;
  if (cp.dimXmm) SIM_PDN.planDimXmm = cp.dimXmm;
  if (cp.dimYmm) SIM_PDN.planDimYmm = cp.dimYmm;
  if (cp.surfaceCm2) SIM_PDN.planSurfaceCm2 = cp.surfaceCm2;
  if (cp.epaisseurUm) SIM_PDN.planEpaisseurUm = cp.epaisseurUm;
  if (cp.er) SIM_PDN.planEr = cp.er;
  if (cp.tanD) SIM_PDN.planTanD = cp.tanD;
  SIM_PDN.caviteX0Carte = (typeof cp.x0Carte === "number" && isFinite(cp.x0Carte)) ? cp.x0Carte : 0;
  SIM_PDN.caviteY0Carte = (typeof cp.y0Carte === "number" && isFinite(cp.y0Carte)) ? cp.y0Carte : 0;
  if (cp.trouve === true) {
    SIM_PDN.planActif = true;
    SIM_PDN.caviteNote = cp.raison || "";
    SIM_PDN.caviteTrouvee = true;
  } else if (cp.trouve === false) {
    SIM_PDN.planActif = false;
    SIM_PDN.caviteNote = cp.raison || "Pas de paire de plans pour ce rail.";
    SIM_PDN.caviteTrouvee = false;
  }
}

/* LA HAUTEUR DU RETOUR, couche par couche : la distance (diélectriques
   seuls) jusqu'à la couche la plus proche qui porte un versement de masse d'au
   moins 1 cm², autre qu'elle-même. C'est la hauteur de la boucle que forme une
   piste avec son retour, donc ce qui fixe son inductance. Sans plan de masse
   ailleurs, on prend l'épaisseur totale du stratifié — le retour passe alors
   par où il peut — et on le signale. `desc` : même forme que pour la cavité. */
function simPDNHauteursRetour(desc) {
  desc = desc || {};
  const epCu = desc.epCu || [], gaps = desc.gaps || [];
  const estMasse = typeof desc.estMasse === "function" ? desc.estMasse : simPDNEstMasse;
  const n = epCu.length;
  const aMasse = new Array(n).fill(false);
  for (const z of (desc.zones || [])) {
    if (z && z.rang >= 0 && z.rang < n && estMasse(z.net) && z.aireMm2 >= SIM_PDN_AIRE_MIN_MM2) aMasse[z.rang] = true;
  }
  const ep = i => { const g = gaps[i] || {}; return g.t > 0 ? g.t : SIM_PDN_EP_REPLI_MM; };
  let total = 0;
  for (let i = 0; i + 1 < n; i++) total += ep(i);
  const h = [], supposee = [];
  for (let l = 0; l < n; l++) {
    let best = Infinity;
    for (let j = 0; j < n; j++) {
      if (j === l || !aMasse[j]) continue;
      let t = 0;
      for (let i = Math.min(l, j); i < Math.max(l, j); i++) t += ep(i);
      if (t < best) best = t;
    }
    supposee.push(!isFinite(best));
    h.push(isFinite(best) ? best : Math.max(total, SIM_PDN_EP_REPLI_MM));
  }
  return { h: h, supposee: supposee };
}

/* INDUCTANCE LINÉIQUE D'UNE PISTE au-dessus de son plan de retour, en H/mm.
   L' = Z₀(air) / c : l'inductance ne dépend pas du diélectrique, et Z₀ dans
   l'air se lit sur les formules de Hammerstad du microruban. Une piste de
   0,5 mm à 1,5 mm de son plan (deux couches, 1,6 mm) : 0,64 nH/mm. */
function simPDNInductanceLineique(wMm, hMm) {
  const w = Math.max(0.01, wMm || 0.25), h = Math.max(0.01, hMm || 1.5);
  const u = w / h;
  const z0Air = (u <= 1)
    ? 60 * Math.log(8 / u + u / 4)
    : 120 * Math.PI / (u + 1.393 + 0.667 * Math.log(u + 1.444));
  return z0Air / 2.99792458e8 * 1e-3;
}

/* LE CHEMIN DE CUIVRE entre la charge et chaque condensateur, quand il n'y a
   pas de cavité. Sans lui, le modèle localisé posait tous les condensateurs AU
   PIED de la charge : un 1 µF à trois centimètres au bout d'une piste — une
   vingtaine de nanohenrys sur une carte deux couches — comptait comme s'il
   était soudé sur la broche, et deux condensateurs sans rien entre eux
   formaient une anti-résonance à peine amortie.

   Le réseau est vu en plan, couches confondues : les nœuds sont les extrémités
   de segments, reliés quand leurs cuivres se touchent, et une extrémité posée
   au milieu d'un autre segment le coupe (jonction en T). Une pastille est
   reliée à tout nœud qui tombe dessus. Le plus court chemin (Dijkstra, sur la
   longueur) donne la longueur, et on cumule le long de ce chemin l'inductance
   (Hammerstad, hauteur de retour de la couche) et la résistance DC du cuivre.

     reseau  : { segs: [{x1, y1, x2, y2, w, h, t}],
                 zones: [{pts: [{x, y}], trous: [[{x, y}]], h, t}] } — mm ;
               h hauteur de retour, t épaisseur de cuivre
     depart  : [{x, y, r}] — les pastilles de la charge sur le rail
     cibles  : Map clé → [{x, y, r}] — les pastilles de chaque condensateur
   Rend Map clé → {longueurMm, lH, rOhm, source: "piste" | "estimee"}. Une cible
   hors d'atteinte reçoit une estimation à vol d'oiseau, largeur 0,3 mm. */
const SIM_PDN_RHO_CU = 1.72e-8;
function simPDNCheminsPiste(reseau, depart, cibles) {
  const segs = ((reseau && reseau.segs) || []).filter(s => s && isFinite(s.x1) && isFinite(s.y1) &&
    isFinite(s.x2) && isFinite(s.y2)).slice(0, 4000);
  const out = new Map();
  depart = (depart || []).filter(p => p && isFinite(p.x) && isFinite(p.y));

  // Nœuds : les extrémités, puis les coupures en T.
  const nx = [], ny = [], nr = [], adj = [];
  // nr : le rayon de cuivre du nœud (demi-largeur de piste, rayon de pastille).
  const noeud = (x, y, r) => { nx.push(x); ny.push(y); nr.push(r || 0); adj.push([]); return nx.length - 1; };
  const lien = (a, b, len, lH, rOhm) => { adj[a].push([b, len, lH, rOhm]); adj[b].push([a, len, lH, rOhm]); };
  const bouts = [];                                   // [nœud, segment]
  const coupures = segs.map(() => []);                // [u, nœud] par segment
  segs.forEach((s, k) => {
    const a = noeud(s.x1, s.y1, s.w / 2), b = noeud(s.x2, s.y2, s.w / 2);
    s._a = a; s._b = b;
    bouts.push([a, k], [b, k]);
  });
  // Extrémités qui se touchent : cuivre contre cuivre.
  for (let i = 0; i < bouts.length; i++) {
    for (let j = i + 1; j < bouts.length; j++) {
      const [a, ka] = bouts[i], [b, kb] = bouts[j];
      if (ka === kb) continue;
      const tol = Math.max(0.005, (segs[ka].w + segs[kb].w) / 4);
      if (Math.hypot(nx[a] - nx[b], ny[a] - ny[b]) <= tol) lien(a, b, 0, 0, 0);
    }
  }
  // Jonctions en T : une extrémité sur le corps d'un autre segment.
  for (const [a, ka] of bouts) {
    for (let k = 0; k < segs.length; k++) {
      if (k === ka) continue;
      const s = segs[k], dx = s.x2 - s.x1, dy = s.y2 - s.y1, l2 = dx * dx + dy * dy;
      if (!(l2 > 0)) continue;
      const u = ((nx[a] - s.x1) * dx + (ny[a] - s.y1) * dy) / l2;
      if (u <= 1e-6 || u >= 1 - 1e-6) continue;
      const px = s.x1 + u * dx, py = s.y1 + u * dy;
      if (Math.hypot(nx[a] - px, ny[a] - py) <= Math.max(0.005, s.w / 2)) {
        const m = noeud(px, py, s.w / 2);
        coupures[k].push([u, m]);
        lien(a, m, 0, 0, 0);
      }
    }
  }
  /* Une pastille traversée par une piste : le segment est coupé à son pied, sinon
     ses deux bouts tombent hors de la pastille et le chemin s'arrête là. */
  for (const p of depart.concat(...(cibles || new Map()).values())) {
    if (!p || !isFinite(p.x) || !isFinite(p.y)) continue;
    segs.forEach((s, k) => {
      const dx = s.x2 - s.x1, dy = s.y2 - s.y1, l2 = dx * dx + dy * dy;
      const u = l2 > 0 ? ((p.x - s.x1) * dx + (p.y - s.y1) * dy) / l2 : 0;
      if (u <= 1e-6 || u >= 1 - 1e-6) return;
      const px = s.x1 + u * dx, py = s.y1 + u * dy;
      if (Math.hypot(p.x - px, p.y - py) <= Math.max(0.05, p.r || 0.3)) coupures[k].push([u, noeud(px, py, s.w / 2)]);
    });
  }
  // Les segments eux-mêmes, découpés à leurs jonctions.
  segs.forEach((s, k) => {
    const pts = [[0, s._a]].concat(coupures[k].sort((p, q) => p[0] - q[0]), [[1, s._b]]);
    const lp = simPDNInductanceLineique(s.w, s.h);
    const rp = SIM_PDN_RHO_CU * 1e3 / (Math.max(0.01, s.w) * Math.max(0.005, s.t || 0.035));   // Ω/mm
    const L = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
    for (let i = 0; i + 1 < pts.length; i++) {
      const len = (pts[i + 1][0] - pts[i][0]) * L;
      lien(pts[i][1], pts[i + 1][1], len, len * lp, len * rp);
    }
  });
  // Les pastilles : un nœud chacune, relié à tout ce qui tombe dessus.
  const nBase = nx.length;
  const poser = p => {
    const r = Math.max(0.05, p.r || 0.3);
    const m = noeud(p.x, p.y, r);
    for (let i = 0; i < nBase; i++) if (Math.hypot(nx[i] - p.x, ny[i] - p.y) <= r) lien(m, i, 0, 0, 0);
    return m;
  };
  const sources = depart.map(poser);
  const noeudsCibles = new Map();
  for (const [cle, pads] of (cibles || new Map())) {
    const ms = (pads || []).filter(p => p && isFinite(p.x) && isFinite(p.y)).map(poser);
    noeudsCibles.set(cle, ms);
    // Une pastille de condensateur posée sur celle de la charge : aucun chemin.
    for (const p of (pads || [])) for (const q of depart) {
      if (Math.hypot(p.x - q.x, p.y - q.y) <= Math.max(0.05, (p.r || 0.3) + (q.r || 0.3))) {
        for (const m of ms) for (const s of sources) lien(m, s, 0, 0, 0);
      }
    }
  }

  /* LES VERSEMENTS DU RAIL : un polygone de cuivre est un conducteur comme
     une piste. Un export réel dessine volontiers une piste épaisse comme un
     polygone (son contour), et sans ce passage le chemin s'arrêtait à son
     bord. Chaque polygone est tramé ; les nœuds qui tombent dedans sont reliés
     deux à deux par le plus court chemin DANS le cuivre (Dijkstra sur la
     trame, 8 voisins), avec une largeur équivalente aire / plus longue
     traversée : une piste épaisse garde sa largeur, un grand plan devient
     très large, donc peu inductif. */
  for (const z of ((reseau && reseau.zones) || [])) {
    const P = (z && z.pts) || [];
    if (P.length < 3) continue;
    const anneaux = [P].concat(((z && z.trous) || []).filter(t => t && t.length >= 3));
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity, aire = 0;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      x1 = Math.min(x1, P[i].x); x2 = Math.max(x2, P[i].x);
      y1 = Math.min(y1, P[i].y); y2 = Math.max(y2, P[i].y);
      aire += P[j].x * P[i].y - P[i].x * P[j].y;
    }
    aire = Math.abs(aire) / 2;
    for (const t of anneaux.slice(1)) {
      let at = 0;
      for (let i = 0, j = t.length - 1; i < t.length; j = i++) at += t[j].x * t[i].y - t[i].x * t[j].y;
      aire -= Math.abs(at) / 2;
    }
    if (!(aire > 0)) continue;
    const pas = Math.max(0.05, Math.sqrt((x2 - x1) * (y2 - y1) / 60000));
    const NX = Math.max(1, Math.ceil((x2 - x1) / pas)), NY = Math.max(1, Math.ceil((y2 - y1) / pas));
    const plein = new Uint8Array(NX * NY);
    for (let j = 0; j < NY; j++) {
      const y = y1 + (j + 0.5) * pas;
      // Intersections de la ligne avec les arêtes : remplissage pair-impair.
      const xs = [];
      for (const A of anneaux) for (let a = 0, b = A.length - 1; a < A.length; b = a++) {
        const ya = A[a].y, yb = A[b].y;
        if ((ya > y) !== (yb > y)) xs.push(A[a].x + (y - ya) * (A[b].x - A[a].x) / (yb - ya));
      }
      xs.sort((u, v) => u - v);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = Math.max(0, Math.ceil((xs[k] - x1) / pas - 0.5));
        const i1 = Math.min(NX - 1, Math.floor((xs[k + 1] - x1) / pas - 0.5));
        for (let i = i0; i <= i1; i++) plein[j * NX + i] = 1;
      }
    }
    // Les nœuds posés dans le versement : la case pleine la plus proche, dans leur rayon.
    const dedans = [];
    for (let n = 0; n < nx.length; n++) {
      const r = Math.max(pas, nr[n]);
      if (nx[n] < x1 - r || nx[n] > x2 + r || ny[n] < y1 - r || ny[n] > y2 + r) continue;
      const ci = Math.floor((nx[n] - x1) / pas), cj = Math.floor((ny[n] - y1) / pas);
      const rc = Math.ceil(r / pas);
      let best = -1, bd = Infinity;
      for (let dj = -rc; dj <= rc; dj++) for (let di = -rc; di <= rc; di++) {
        const i = ci + di, j = cj + dj;
        if (i < 0 || j < 0 || i >= NX || j >= NY || !plein[j * NX + i]) continue;
        const d = Math.hypot(x1 + (i + 0.5) * pas - nx[n], y1 + (j + 0.5) * pas - ny[n]);
        if (d <= r + pas && d < bd) { bd = d; best = j * NX + i; }
      }
      if (best >= 0) dedans.push([n, best]);
    }
    if (dedans.length < 2) continue;
    // Plus courts chemins sur la trame, depuis chaque nœud du versement.
    const D = new Float64Array(NX * NY);
    const tas = [];
    const pousse = (d, c) => { tas.push([d, c]); let i = tas.length - 1;
      while (i > 0) { const p = (i - 1) >> 1; if (tas[p][0] <= tas[i][0]) break; [tas[p], tas[i]] = [tas[i], tas[p]]; i = p; } };
    const tire = () => { const t = tas[0], der = tas.pop(); if (tas.length) { tas[0] = der; let i = 0;
      for (;;) { const a = 2 * i + 1, b = a + 1; let m = i;
        if (a < tas.length && tas[a][0] < tas[m][0]) m = a; if (b < tas.length && tas[b][0] < tas[m][0]) m = b;
        if (m === i) break; [tas[m], tas[i]] = [tas[i], tas[m]]; i = m; } } return t; };
    const VOIS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
    const geo = [];
    let maxGeo = 0;
    for (let s = 0; s < dedans.length; s++) {
      D.fill(Infinity); tas.length = 0;
      D[dedans[s][1]] = 0; pousse(0, dedans[s][1]);
      while (tas.length) {
        const [d, c] = tire();
        if (d > D[c]) continue;
        const ci = c % NX, cj = (c - ci) / NX;
        for (const [di, dj, w] of VOIS) {
          const i = ci + di, j = cj + dj;
          if (i < 0 || j < 0 || i >= NX || j >= NY) continue;
          const v = j * NX + i;
          if (!plein[v]) continue;
          const nd = d + w * pas;
          if (nd < D[v]) { D[v] = nd; pousse(nd, v); }
        }
      }
      for (let t = s + 1; t < dedans.length; t++) {
        const g = D[dedans[t][1]];
        if (!isFinite(g)) continue;
        // La trame à 8 voisins surestime un peu ; jamais moins que la ligne droite.
        const e = Math.hypot(nx[dedans[s][0]] - nx[dedans[t][0]], ny[dedans[s][0]] - ny[dedans[t][0]]);
        const len = Math.max(e, g);
        geo.push([dedans[s][0], dedans[t][0], len]);
        if (len > maxGeo) maxGeo = len;
      }
    }
    const wEq = Math.min(1e4, Math.max(0.1, maxGeo > 0 ? aire / maxGeo : 1));
    const lp = simPDNInductanceLineique(wEq, z.h), rp = SIM_PDN_RHO_CU * 1e3 / (wEq * Math.max(0.005, z.t || 0.035));
    for (const [a, b, len] of geo) lien(a, b, len, len * lp, len * rp);
  }

  // Dijkstra multi-source sur la longueur, avec l'inductance et la résistance
  // cumulées le long du chemin retenu.
  const N = nx.length;
  const dist = new Float64Array(N).fill(Infinity), cumL = new Float64Array(N), cumR = new Float64Array(N);
  const fait = new Uint8Array(N);
  for (const s of sources) dist[s] = 0;
  for (;;) {
    let u = -1, best = Infinity;
    for (let i = 0; i < N; i++) if (!fait[i] && dist[i] < best) { best = dist[i]; u = i; }
    if (u < 0) break;
    fait[u] = 1;
    for (const [v, len, lH, rOhm] of adj[u]) {
      if (dist[u] + len < dist[v] - 1e-12) {
        dist[v] = dist[u] + len; cumL[v] = cumL[u] + lH; cumR[v] = cumR[u] + rOhm;
      }
    }
  }

  const lRepli = simPDNInductanceLineique(0.3, (segs[0] && segs[0].h) || 1.5);
  const rRepli = SIM_PDN_RHO_CU * 1e3 / (0.3 * 0.035);
  for (const [cle, ms] of noeudsCibles) {
    let m = -1;
    for (const k of ms) if (m < 0 || dist[k] < dist[m]) m = k;
    if (m >= 0 && isFinite(dist[m])) {
      out.set(cle, { longueurMm: dist[m], lH: cumL[m], rOhm: cumR[m], source: "piste" });
    } else {
      // Hors d'atteinte : la distance à vol d'oiseau, faute de mieux.
      let d = Infinity;
      for (const k of ms) for (const s of sources) d = Math.min(d, Math.hypot(nx[k] - nx[s], ny[k] - ny[s]));
      if (!isFinite(d)) d = 0;
      out.set(cle, { longueurMm: d, lH: d * lRepli, rOhm: d * rRepli, source: "estimee" });
    }
  }
  return out;
}

/* ==========================================================================
   L'ASSISTANT ΔI : LES APPELS DE COURANT DE LA CARTE
   « Combien de courant d'un coup ? » est la question que personne ne sait
   remplir, et un ΔI unique appliqué à toutes les fréquences est à la fois
   trop sévère et muet. On décrit donc les appels comme des ÉVÉNEMENTS, chacun
   avec deux grandeurs qu'on sait trouver :
     - combien : un courant lu dans la datasheet, ou C·V/t pour des sorties ;
     - à quelle vitesse : la durée de son front, qui dit jusqu'où il monte sur
       la courbe — f ≈ 0,35 / t (la bande d'un front de durée t).
   Lire Z à cette seule fréquence ne suffit pas : le front réveille aussi les
   anti-résonances situées dessous. Chaque front est donc vérifié par la
   réponse temporelle du réseau, comparée à la tolérance Vdd × ondulation.
   ========================================================================== */
const SIM_PDN_EV_TYPES = {
  reveil:  { nom: "Réveil (veille → actif)",
             aide: "Le MCU passe de la veille au mode actif : son courant actif, établi en une microseconde environ." },
  horloge: { nom: "Horloge",
             aide: "Chaque front d'horloge appelle une impulsion de courant : de l'ordre du courant actif, à la fréquence d'horloge." },
  gpio:    { nom: "Sorties qui basculent ensemble",
             aide: "Un port qui écrit un octet : chaque sortie charge sa piste et l'entrée d'en face (≈ 10 à 30 pF) en un front de quelques ns. ΔI = N × C × Vdd / t." },
  charge:  { nom: "Charge commutée",
             aide: "LED, relais, buzzer, module radio… : son courant, et la durée de son allumage (un GPIO : ≈ 10 ns ; un transistor lent : ≈ 1 µs)." }
};

/* LA FICHE DE LA CHARGE : ce que sa datasheet dit, une fois pour toutes.
   L'utilisateur ne décrit plus des événements, il recopie des valeurs de
   datasheet ; l'outil en déduit le réveil, l'horloge et les sorties. Chaque
   champ dit où le trouver. `defaut` est la valeur prudente posée quand la
   fiche est vide — marquée « à vérifier » tant qu'elle n'est pas saisie. */
const SIM_PDN_FICHE = [
  { cle: "fClkMHz",    lib: "Fréquence d'horloge", unite: "MHz", defaut: 16, obligatoire: true,
    ou: "Ton firmware (fréquence choisie), ou la datasheet : « Operating frequency » / fCLK max." },
  { cle: "iActifMa",   lib: "Consommation max en fonctionnement", unite: "mA", defaut: 10, obligatoire: true,
    ou: "Datasheet, tableau « Supply current » (IDD) en mode RUN / Normal, à ta fréquence d'horloge, valeur max." },
  { cle: "iVeilleUa",  lib: "Consommation en veille", unite: "µA", defaut: 0,
    ou: "Datasheet, IDD en mode STOP / HALT / Sleep. Le réveil fait passer de ce courant au courant actif." },
  { cle: "tReveilUs",  lib: "Montée du courant au réveil", unite: "µs", defaut: 1,
    ou: "Datasheet : temps de sortie de veille (« wake-up time », « STOP release time »). À défaut, 1 µs est prudent." },
  { cle: "nSorties",   lib: "Sorties qui basculent ensemble", unite: "", defaut: 8, obligatoire: true,
    ou: "Ton firmware : combien de GPIO peuvent changer au même instant (un port qui écrit un octet : 8)." },
  { cle: "tMonteeNs",  lib: "Temps de montée des sorties", unite: "ns", defaut: 5,
    ou: "Datasheet, caractéristiques AC des ports : « Output rise time » tr (souvent 2 à 10 ns selon le réglage de vitesse)." },
  { cle: "cSortiePf",  lib: "Charge par sortie", unite: "pF", defaut: 20,
    ou: "Piste + entrée d'en face : ≈ 10 pF de piste et 5 à 10 pF par entrée CMOS. 20 pF est une valeur courante." },
  { cle: "iSortieMaxMa", lib: "Courant max par sortie", unite: "mA", defaut: 0,
    ou: "Datasheet : IOH / IOL max par broche. Borne le courant d'un front. 0 : pas de borne." },
  { cle: "vddMinV",    lib: "Tension min de fonctionnement", unite: "V", defaut: 0,
    ou: "Datasheet, « Operating voltage » VDD min. Sert à situer ta marge d'ondulation. 0 : non renseignée." }
];

function simPDNFicheDefaut(info) {
  info = info || {};
  const f = { suppose: {} };
  for (const c of SIM_PDN_FICHE) { f[c.cle] = c.defaut; if (c.obligatoire) f.suppose[c.cle] = true; }
  if (info.courantA > 0) { f.iActifMa = +(info.courantA * 1e3).toPrecision(4); delete f.suppose.iActifMa; f.source = "bibliothèque"; }
  if (info.freqHz > 0) { f.fClkMHz = +(info.freqHz / 1e6).toPrecision(4); delete f.suppose.fClkMHz; f.source = "bibliothèque"; }
  return f;
}

/* La fiche enregistrée pour cette pièce dans le profil (section « pdnFiches »,
   clé : MPN, valeur ou référence), par-dessus ce que dit la bibliothèque. */
function simPDNFicheCharger(info) {
  info = info || {};
  const f = simPDNFicheDefaut(info);
  const cle = String(info.cle || info.ref || "").trim().toUpperCase();
  const tout = (typeof profLire === "function") ? (profLire("pdnFiches") || {}) : {};
  const s = cle && tout[cle];
  if (s && typeof s === "object") {
    for (const c of SIM_PDN_FICHE) {
      const v = parseFloat(s[c.cle]);
      if (isFinite(v) && v >= 0) { f[c.cle] = v; delete f.suppose[c.cle]; }
    }
    f.source = "profil";
  }
  f.cle = cle;
  return f;
}
function simPDNFicheSauver(f) {
  if (!f || !f.cle || typeof profEcrire !== "function") return false;
  const tout = (typeof profLire === "function") ? (profLire("pdnFiches") || {}) : {};
  const s = {};
  for (const c of SIM_PDN_FICHE) if (!f.suppose[c.cle]) s[c.cle] = f[c.cle];
  tout[f.cle] = s;
  return profEcrire("pdnFiches", tout);
}

/* Les trois événements que la fiche implique. `avant` : la liste en cours,
   dont on garde les cases cochées et les charges ajoutées à la main. */
function simPDNEvenementsDepuisFiche(f, ref, avant) {
  f = f || simPDNFicheDefaut();
  const de = ref ? " de " + ref : "";
  const iA = Math.max(0, f.iActifMa) * 1e-3;
  const deriv = [
    { id: 1, type: "reveil", nom: "Réveil" + de, iA: Math.max(0, iA - Math.max(0, f.iVeilleUa) * 1e-6),
      frontNs: Math.max(0.1, f.tReveilUs * 1e3), iSuppose: !!f.suppose.iActifMa, depuisFiche: true },
    { id: 2, type: "horloge", nom: "Horloge" + de, iA: iA, fHz: Math.max(1e3, f.fClkMHz * 1e6),
      iSuppose: !!f.suppose.iActifMa, fSupposee: !!f.suppose.fClkMHz, depuisFiche: true },
    { id: 3, type: "gpio", nom: "Sorties qui basculent ensemble", n: Math.max(0, Math.round(f.nSorties)),
      cPf: Math.max(0, f.cSortiePf), frontNs: Math.max(0.1, f.tMonteeNs),
      iMaxA: Math.max(0, f.iSortieMaxMa) * 1e-3, nSuppose: !!f.suppose.nSorties, depuisFiche: true }
  ];
  const anciens = new Map((avant || []).map(e => [e.id, e]));
  for (const e of deriv) { const a = anciens.get(e.id); e.actif = a ? a.actif !== false : true; }
  return deriv.concat((avant || []).filter(e => e.type === "charge"));
}

/* ΔI et fréquence d'un événement. */
function simPDNEvaluerEvenement(ev, vdd) {
  if (!ev) return null;
  const front = Math.max(0.1, parseFloat(ev.frontNs) || 5) * 1e-9;
  if (ev.type === "horloge") {
    return { dI: Math.max(0, parseFloat(ev.iA) || 0), f: Math.max(1, parseFloat(ev.fHz) || 16e6) };
  }
  if (ev.type === "gpio") {
    const n = Math.max(0, parseFloat(ev.n) || 0), c = Math.max(0, parseFloat(ev.cPf) || 0) * 1e-12;
    // Le courant d'un front, C·V/t, borné par ce que la broche sait débiter.
    const libre = c * (parseFloat(vdd) || 3.3) / front;
    let parSortie = libre;
    if (ev.iMaxA > 0) parSortie = Math.min(parSortie, ev.iMaxA);
    // Une impulsion : la charge C·V à fournir est la même, bornée elle dure plus longtemps.
    return { dI: n * parSortie, f: 0.35 / front, front: front, tenue: parSortie > 0 ? front * (libre / parSortie - 1) : 0 };
  }
  return { dI: Math.max(0, parseFloat(ev.iA) || 0), f: 0.35 / front, front: front, tenue: null };
}

/* |Z| lu sur la courbe calculée, interpolé en log-log ; borné à la bande. */
function simPDNZa(res, f) {
  if (!res || !res.freqs || !res.freqs.length) return null;
  const F = res.freqs, Z = res.zPdn;
  if (f <= F[0]) return Z[0];
  if (f >= F[F.length - 1]) return Z[Z.length - 1];
  let i = 1;
  while (i < F.length && F[i] < f) i++;
  const t = Math.log(f / F[i - 1]) / Math.log(F[i] / F[i - 1]);
  return Math.exp(Math.log(Z[i - 1]) + t * (Math.log(Z[i]) - Math.log(Z[i - 1])));
}

/* L'impédance que voit un événement, en Ω : sa crête de tension rapportée à ΔI.
   Un front : la réponse temporelle. Une horloge : le pire de ses harmoniques,
   en 1/k comme ceux d'un créneau. Sans réponse temporelle (courbe seule), Z(f). */
function simPDNZEvenement(res, e) {
  if (!res || !res.freqs || !res.freqs.length) return null;
  if (e.front && res.temporel) return simPDNCrete(res.temporel, e.front, e.tenue);
  let z = simPDNZa(res, e.f);
  if (!e.front) for (let k = 2; k <= 100 && k * e.f <= res.freqs[res.freqs.length - 1]; k++) z = Math.max(z, simPDNZa(res, k * e.f) / k);
  return z;
}

/* Le bilan : pour chaque événement actif, ΔI, f, la cible qui lui revient,
   l'impédance qu'il voit et la chute de tension. */
function simPDNBilanEvenements(res) {
  const evs = SIM_PDN.evenements || [];
  const vdd = Math.max(0.1, parseFloat(SIM_PDN.vdd) || 3.3);
  const tol = vdd * Math.max(0.1, parseFloat(SIM_PDN.ripplePct) || 5) / 100;
  const lignes = [];
  let dImax = 0;
  for (const ev of evs) {
    const e = simPDNEvaluerEvenement(ev, vdd);
    if (!e) continue;
    const zCarte = simPDNZEvenement(res, e);
    const l = { ev: ev, dI: e.dI, f: e.f, zCible: e.dI > 0 ? tol / e.dI : Infinity,
                zCarte: zCarte, dV: zCarte != null ? e.dI * zCarte : null };
    l.ok = l.dV != null ? l.dV <= tol : null;
    l.horsBande = res && res.freqs && !(e.front && res.temporel) && (e.f < res.freqs[0] || e.f > res.freqs[res.freqs.length - 1]);
    lignes.push(l);
    if (ev.actif !== false && e.dI > dImax) dImax = e.dI;
  }
  return { lignes: lignes, tolV: tol, dImax: dImax,
           nbOk: lignes.filter(l => l.ev.actif !== false && l.ok).length,
           nbActifs: lignes.filter(l => l.ev.actif !== false).length };
}

/* LE POINT OBSERVÉ PAR DÉFAUT : le composant que le rail alimente. Parmi ceux
   qui touchent le rail et la masse, on écarte les passifs et les connecteurs et
   on garde celui qui a le plus de broches — un microcontrôleur l'emporte sur son
   régulateur. `comps` : [{ref, x, y, nbBroches, estCapa}]. */
const SIM_PDN_REF_PASSIF = /^(C|R|RN|L|FB|D|LED|J|P|CN|CON|X|TP|F|K|SW|BT|H|MH|FID)[_-]?\d/i;
function simPDNChoisirCharge(comps) {
  let best = null;
  for (const c of (comps || [])) {
    if (!c || c.estCapa || SIM_PDN_REF_PASSIF.test(String(c.ref || ""))) continue;
    if (!(typeof c.x === "number" && isFinite(c.x) && typeof c.y === "number" && isFinite(c.y))) continue;
    if (!best || (c.nbBroches || 0) > (best.nbBroches || 0)) best = c;
  }
  return best ? { ref: best.ref, x: best.x, y: best.y, xCarte: best.xCarte, yCarte: best.yCarte } : null;
}

function simPDNCalculerModesCavite(aMm, bMm, dUm, er, tanD, fMax) {
  const c0 = 2.99792458e8; // Vitesse de la lumière en m/s
  const mu0 = 4 * Math.PI * 1e-7;
  const sigmaCu = 5.8e7; // Conductivité du cuivre en S/m
  const a = Math.max(0.005, (parseFloat(aMm) || 50.0) * 1e-3); // mm -> m
  const b = Math.max(0.005, (parseFloat(bMm) || 50.0) * 1e-3); // mm -> m
  const d = Math.max(1e-6, (parseFloat(dUm) || 100.0) * 1e-6); // µm -> m
  const epsR = Math.max(1.0, parseFloat(er) || 4.3);
  const tD = Math.max(0, parseFloat(tanD) || 0.02);
  const vPhase = c0 / Math.sqrt(epsR);

  const maxFreq = Math.max(1.5 * (fMax || 1e9), 2.5e9);
  const modes = [];

  /* L'ORDRE DÉPEND DE LA CARTE, PAS D'UNE CONSTANTE. La liste était bornée à
     m, n ≤ 4 : sur une carte de 400 mm, TM50 résonne vers 900 MHz, et il était
     traité comme une inductance pure — son pic disparaissait de la courbe. Le
     mode (m, 0) résonne à m·v/(2a) : on va jusqu'au dernier qui tombe sous
     maxFreq. La borne haute ne protège que d'une saisie absurde. */
  const mMax = Math.min(64, Math.max(1, Math.floor(2 * a * maxFreq / vPhase)));
  const nMax = Math.min(64, Math.max(1, Math.floor(2 * b * maxFreq / vPhase)));

  for (let m = 0; m <= mMax; m++) {
    for (let n = 0; n <= nMax; n++) {
      if (m === 0 && n === 0) continue; // (0,0) est la capacité statique
      const kx = m / a;
      const ky = n / b;
      const f_mn = (vPhase / 2) * Math.sqrt(kx * kx + ky * ky);

      if (f_mn <= maxFreq) {
        // Effet de peau dans les plans de cuivre
        const deltaS = 1 / Math.sqrt(Math.PI * f_mn * mu0 * sigmaCu);
        // Facteur de qualité : 1/Q = tanD + deltaS/d
        const invQ = tD + (deltaS / d);
        const q_mn = invQ > 0 ? (1 / invQ) : 100;
        const deltaF = f_mn / q_mn;

        let type = "Mixte 2D";
        let ventresDesc = "4 coins + damier";
        if (m === 0) {
          type = "Transversal Y";
          ventresDesc = "Bords haut et bas (y=0, y=b)";
        } else if (n === 0) {
          type = "Longitudinal X";
          ventresDesc = "Bords gauche et droite (x=0, x=a)";
        } else if (m === 1 && n === 1) {
          type = "Fondamental 2D";
          ventresDesc = "4 coins (0,0), (a,0), (0,b), (a,b)";
        }

        const eps0 = 8.854187817e-12;
        const cPlane = (eps0 * epsR * a * b) / d;
        const cm = m === 0 ? 1 : Math.SQRT2;
        const cn = n === 0 ? 1 : Math.SQRT2;
        const cm2cn2 = (cm * cm) * (cn * cn);
        const omega_mn = 2 * Math.PI * f_mn;
        const zPeak = (q_mn * cm2cn2) / (omega_mn * cPlane);

        modes.push({
          m: m,
          n: n,
          // TM1,10 et TM11,0 s'écriraient tous deux « TM110 » sans séparateur.
          modeStr: (m > 9 || n > 9) ? "TM" + m + "," + n : "TM" + m + n,
          f: f_mn,
          q: q_mn,
          deltaF: deltaF,
          zPeak: zPeak,
          type: type,
          ventres: ventresDesc,
          cm2cn2: cm2cn2
        });
      }
    }
  }

  modes.sort((m1, m2) => m1.f - m2.f);
  return modes;
}

/* Coefficient de couplage d'un port à un mode : la forme propre
   cos(mπx/a)·cos(nπy/b) évaluée là où le port perce les plans. Vaut ±1 aux
   quatre coins, qui sont des ventres pour tous les modes, et 0 sur une ligne
   nodale : un condensateur posé là n'amortit pas ce mode. Le signe compte, il
   porte la phase relative des deux ports. */
function simPDNCouplagePort(cm, xMm, yMm, aMm, bMm, tailleMm) {
  let k = Math.cos(cm.m * Math.PI * (xMm / aMm)) * Math.cos(cm.n * Math.PI * (yMm / bMm));
  if (tailleMm > 0) k *= simPDNSinc(cm.m * Math.PI * tailleMm / (2 * aMm)) *
                        simPDNSinc(cm.n * Math.PI * tailleMm / (2 * bMm));
  return k;
}

function simPDNSinc(u) {
  return (u === 0) ? 1 : (Math.sin(u) / u);
}

/* INDUCTANCE D'ÉPANDAGE : la queue de la somme modale.

   Sous sa première résonance, un mode ne résonne plus, il inducte : quand
   ω ≪ ω_mn, son terme tend vers jω·K_mn/ω²_mn, une inductance pure et
   indépendante de la fréquence. Or ce sont les modes d'ordre élevé, très
   au-dessus de la bande tracée, qui portent l'essentiel de l'inductance locale :
   les tronquer, comme le faisait le solveur, sous-estime l'épandage d'un facteur
   deux et rend le résultat dépendant de l'ordre de troncature au lieu de la
   physique. On somme donc analytiquement tout ce que la liste des modes
   résonants ne couvre pas :

       L_ij = μ₀ d / (π² a b) · Σ  c²_m c²_n · κ_i,mn · κ_j,mn / ((m/a)² + (n/b)²)

   ε_r disparaît, comme il se doit pour une inductance. La somme ne converge que
   grâce au facteur d'ouverture sinc porté par κ : l'ordre est donc choisi d'après
   la taille du port, là où ce facteur a éteint les termes. Elle ne dépend pas de
   la fréquence : on la calcule une fois, pas à chaque point de la courbe. */
function simPDNInductancesEpandage(ports, modesDyn, aMm, bMm, dUm, tailleMm) {
  const nP = ports.length;
  const L = new Float64Array(nP * nP);
  const a = aMm * 1e-3, b = bMm * 1e-3, d = Math.max(1e-6, dUm * 1e-6);
  const mu0 = 4 * Math.PI * 1e-7;
  const w = Math.max(0.05, tailleMm || 1.5);

  // Les modes déjà traités dynamiquement ne doivent pas être comptés deux fois.
  const dejaVus = new Set();
  for (let k = 0; k < modesDyn.length; k++) dejaVus.add(modesDyn[k].m + "," + modesDyn[k].n);

  /* Ordre de troncature. Le facteur sinc s'éteint au-delà de m ≈ 2a/(πw) ; il
     faut environ 2,5 fois cela pour que la somme se stabilise au pourcent. */
  const ordreX = Math.min(256, Math.max(8, Math.ceil(1.6 * aMm / w)));
  const ordreY = Math.min(256, Math.max(8, Math.ceil(1.6 * bMm / w)));

  const fx = new Float64Array(nP);
  for (let m = 0; m <= ordreX; m++) {
    const sincX = simPDNSinc(m * Math.PI * w / (2 * aMm));
    for (let n = 0; n <= ordreY; n++) {
      if (m === 0 && n === 0) continue;
      if (dejaVus.has(m + "," + n)) continue;
      const k2 = (m / a) * (m / a) + (n / b) * (n / b);
      if (!(k2 > 0)) continue;
      const cm2 = (m === 0) ? 1 : 2;
      const cn2 = (n === 0) ? 1 : 2;
      const base = mu0 * d * cm2 * cn2 / (Math.PI * Math.PI * a * b * k2);
      const sincY = simPDNSinc(n * Math.PI * w / (2 * bMm));
      const amp = sincX * sincY;
      if (amp === 0) continue;
      for (let i = 0; i < nP; i++) {
        fx[i] = Math.cos(m * Math.PI * (ports[i].x / aMm)) *
                Math.cos(n * Math.PI * (ports[i].y / bMm)) * amp;
      }
      for (let i = 0; i < nP; i++) {
        const bi = base * fx[i];
        if (bi === 0) continue;
        for (let j = i; j < nP; j++) {
          const v = bi * fx[j];
          L[i * nP + j] += v;
          if (j !== i) L[j * nP + i] += v;
        }
      }
    }
  }
  return L;
}

/* Résolution de A·x = b en complexe, pivot partiel sur le module. A est un
   tableau plat de 2·n² réels (partie réelle et partie imaginaire entrelacées,
   A[2·(i·n+j)]), b un tableau plat de 2·n. A et b sont consommés sur place.
   Rend x, ou null si la matrice est numériquement singulière.

   La matrice est mal conditionnée par nature : sous le premier mode, tous les
   termes de couplage valent 1/(ωC) — des kilo-ohms — tandis que la diagonale
   porte en plus l'ESR des condensateurs, quelques milliohms. Le rapport atteint
   10^8, d'où le pivot partiel, indispensable ici. */
function simPDNResoudreComplexe(A, b, n) {
  for (let col = 0; col < n; col++) {
    let meilleur = col;
    let normeMax = -1;
    for (let r = col; r < n; r++) {
      const re = A[2 * (r * n + col)];
      const im = A[2 * (r * n + col) + 1];
      const norme = re * re + im * im;
      if (norme > normeMax) { normeMax = norme; meilleur = r; }
    }
    if (!(normeMax > 0) || !isFinite(normeMax)) return null;
    if (meilleur !== col) {
      for (let c = 0; c < n; c++) {
        const i1 = 2 * (col * n + c), i2 = 2 * (meilleur * n + c);
        let t = A[i1]; A[i1] = A[i2]; A[i2] = t;
        t = A[i1 + 1]; A[i1 + 1] = A[i2 + 1]; A[i2 + 1] = t;
      }
      let t = b[2 * col]; b[2 * col] = b[2 * meilleur]; b[2 * meilleur] = t;
      t = b[2 * col + 1]; b[2 * col + 1] = b[2 * meilleur + 1]; b[2 * meilleur + 1] = t;
    }
    const pRe = A[2 * (col * n + col)];
    const pIm = A[2 * (col * n + col) + 1];
    const pNorme = pRe * pRe + pIm * pIm;
    for (let r = col + 1; r < n; r++) {
      const aRe = A[2 * (r * n + col)];
      const aIm = A[2 * (r * n + col) + 1];
      // facteur = A[r][col] / A[col][col]
      const fRe = (aRe * pRe + aIm * pIm) / pNorme;
      const fIm = (aIm * pRe - aRe * pIm) / pNorme;
      if (fRe === 0 && fIm === 0) continue;
      for (let c = col; c < n; c++) {
        const iC = 2 * (col * n + c), iR = 2 * (r * n + c);
        const cRe = A[iC], cIm = A[iC + 1];
        A[iR] -= fRe * cRe - fIm * cIm;
        A[iR + 1] -= fRe * cIm + fIm * cRe;
      }
      const bRe = b[2 * col], bIm = b[2 * col + 1];
      b[2 * r] -= fRe * bRe - fIm * bIm;
      b[2 * r + 1] -= fRe * bIm + fIm * bRe;
    }
  }
  const x = new Float64Array(2 * n);
  for (let r = n - 1; r >= 0; r--) {
    let sRe = b[2 * r], sIm = b[2 * r + 1];
    for (let c = r + 1; c < n; c++) {
      const iA = 2 * (r * n + c);
      sRe -= A[iA] * x[2 * c] - A[iA + 1] * x[2 * c + 1];
      sIm -= A[iA] * x[2 * c + 1] + A[iA + 1] * x[2 * c];
    }
    const dRe = A[2 * (r * n + r)];
    const dIm = A[2 * (r * n + r) + 1];
    const dN = dRe * dRe + dIm * dIm;
    if (!(dN > 0) || !isFinite(dN)) return null;
    x[2 * r] = (sRe * dRe + sIm * dIm) / dN;
    x[2 * r + 1] = (sIm * dRe - sRe * dIm) / dN;
  }
  for (let i = 0; i < 2 * n; i++) if (!isFinite(x[i])) return null;
  return x;
}

/* Le composant est-il posé ? L'adaptateur le dit (case « non monté » de la
   fiche composant) ; la liste de condensateurs du PDN est gardée d'un calcul à
   l'autre, d'où ce second filtre au moment du calcul. */
function simEstMonte(ref) {
  return !ref || !SIM_ED || typeof SIM_ED.estMonte !== "function" || SIM_ED.estMonte(ref) !== false;
}

/* Tout ce que la carte dit du rail : condensateurs, paire de plans, point
   observé, appels de courant, et la tension quand le rail vient de changer. Un
   rail sans condensateur passe par le même chemin : il gardait la cavité du
   rail précédent. Les champs du panneau suivent, sinon « Calculer » relirait
   ceux de l'ancien rail. */
function simPDNActualiserComposants(force) {
  if (typeof SIM_ED !== "undefined" && SIM_ED && typeof SIM_ED.pdnCondensateurs === "function") {
    /* Aucun condensateur : une liste vide, pas le jeu de référence. Cinq condensateurs
       fictifs donnaient un verdict chiffré sur un rail qui n'en porte aucun. */
    const caps = SIM_ED.pdnCondensateurs(SIM_PDN.rail);
    SIM_PDN.condensateurs = Array.isArray(caps) ? caps : [];
    /* Les parasites relevés dans une datasheet (par MPN, dans le profil)
       reprennent le pas sur les valeurs typiques du boîtier. */
    if (typeof simDsReappliquerCapas === "function") simDsReappliquerCapas(SIM_PDN.condensateurs);
    if (typeof SIM_ED.pdnCavitePlans === "function") {
      simPDNAppliquerCavite(SIM_ED.pdnCavitePlans(SIM_PDN.rail));
    }
    /* Le point observé suit le rail : c'est le composant qu'il alimente. Sans
       candidat, on garde le coin, le cas le plus défavorable. */
    if (typeof SIM_ED.pdnPointObserve === "function") {
      const po = SIM_ED.pdnPointObserve(SIM_PDN.rail);
      if (po) {
        SIM_PDN.portXmm = (po.xCarte != null) ? po.xCarte : po.x + SIM_PDN.caviteX0Carte;
        SIM_PDN.portYmm = (po.yCarte != null) ? po.yCarte : po.y + SIM_PDN.caviteY0Carte;
        SIM_PDN.portRef = po.ref || "";
      } else {
        // Le coin de la cavité, dit dans le repère de la carte.
        SIM_PDN.portXmm = SIM_PDN.caviteX0Carte; SIM_PDN.portYmm = SIM_PDN.caviteY0Carte; SIM_PDN.portRef = "";
      }
    }
    if (SIM_PDN.rail !== SIM_PDN.railVdd) {
      const v = simDCTensionNet(SIM_PDN.rail);
      SIM_PDN.vdd = v > 0 ? v : 3.3;
      SIM_PDN.vddNote = v > 0 ? "" : "Aucune tension lisible dans le nom « " + SIM_PDN.rail + " » : 3,3 V supposés, à vérifier dans le champ Vdd.";
      SIM_PDN.railVdd = SIM_PDN.rail;
      if (simPDNAssistantActif()) SIM_PDN.deltaIManuel = false;
    }
    /* Ce que la fiche de la charge dit de son courant et de son horloge :
       c'est le point de départ de l'assistant ΔI. */
    const info = (typeof SIM_ED.pdnInfosCharge === "function")
      ? (SIM_ED.pdnInfosCharge(SIM_PDN.rail) || {}) : {};
    if (!info.ref) info.ref = SIM_PDN.portRef || "";
    simPDNPreparerEvenements(info);
    simPDNMemoriserDetection();
    simPDNEcrireChamps();
    return;
  }
  // Jeu de référence réaliste par défaut avec composants Murata et coordonnées spatiales
  // (C3-C5 : base Murata relue sur l'échelle complète -- ESL = somme des selfs ; f0 = 1/2π√((ESL+L_mount)·C))
  if (!SIM_PDN.condensateurs || !SIM_PDN.condensateurs.length || force) {
    SIM_PDN.condensateurs = [
      { id: 1, ref: "C1", val: "10µF", cap: 10e-6, esr: 0.008, esl: 0.9e-9, lMount: 1.0e-9, pkg: "0805", prov: "catalogue", f0: 3.65, x: 8.0, y: 12.0, actif: true },
      { id: 2, ref: "C2", val: "1µF", cap: 1e-6, esr: 0.015, esl: 0.45e-9, lMount: 0.75e-9, pkg: "0603", prov: "catalogue", f0: 14.5, x: 18.0, y: 22.0, actif: true },
      { id: 3, ref: "C3", val: "100nF", cap: 100e-9, esr: 0.0195, esl: 0.386e-9, lMount: 0.50e-9, pkg: "0402", mpn: "GCM155R71C104KA55", prov: "spice", f0: 16.9, x: 25.0, y: 25.0, actif: true },
      { id: 4, ref: "C4", val: "10nF", cap: 10e-9, esr: 0.0555, esl: 0.326e-9, lMount: 0.50e-9, pkg: "0402", mpn: "GCM155R71H103KA55", prov: "spice", f0: 55.4, x: 38.0, y: 30.0, actif: true },
      { id: 5, ref: "C5", val: "1nF", cap: 1e-9, esr: 0.279, esl: 0.356e-9, lMount: 0.35e-9, pkg: "0201", mpn: "GCM155R71H102KA37", prov: "spice", f0: 189.4, x: 46.0, y: 44.0, actif: true }
    ];
  }
}

/* AFFINER CHAQUE MAXIMUM DE |Z|. Un pic à fort Q passe entre deux points de la
   grille : le maximum lu dépendait alors de la grille, jusqu'à un facteur 4.
   Près d'un pic |Y|² est une parabole en f, son sommet se trouve en quelques
   pas ; un pas hors de l'encadrement est remplacé par une section dorée. Douze
   évaluations au plus par pic, puis quelques points à ses flancs pour que
   l'aire du pic (la réponse temporelle) soit juste elle aussi.
   `pts` est complété et trié sur place ; rend les pics [{f, z}]. */
function simPDNAffinerPics(pts, zA) {
  // Im Z passe de + à − : un pic est caché là, même si aucun des deux points ne le montre.
  const caches = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    if (a.im > 0 && b.im < 0) caches.push(zA(a.f + (b.f - a.f) * a.b / (a.b - b.b)));
  }
  const trier = () => pts.sort((u, v) => u.f - v.f);
  pts.push(...caches);
  trier();
  const pics = [], ajouts = [];
  for (let i = 1; i + 1 < pts.length; i++) {
    let a = pts[i - 1], m = pts[i], b = pts[i + 1];
    if (!(m.y2 < a.y2 && m.y2 <= b.y2)) continue;
    const f0 = a.f, f1 = b.f;
    let voisin = a.y2 < b.y2 ? a : b;
    for (let k = 0; k < 12; k++) {
      const p = (m.f - a.f) * (m.y2 - b.y2), q = (m.f - b.f) * (m.y2 - a.y2);
      let f = m.f - 0.5 * ((m.f - a.f) * p - (m.f - b.f) * q) / (p - q);
      if (!(f > a.f && f < b.f)) f = (b.f - m.f > m.f - a.f) ? m.f + 0.382 * (b.f - m.f) : m.f - 0.382 * (m.f - a.f);
      if (Math.abs(f - m.f) < 1e-7 * m.f) break;
      const n = zA(f);
      ajouts.push(n);
      if (n.y2 < m.y2) { voisin = m; if (f > m.f) a = m; else b = m; m = n; }
      else { voisin = n; if (f > m.f) b = n; else a = n; }
    }
    pics.push({ f: m.f, z: m.zMod });
    // Demi-largeur du pic, d'après la courbure de |Y|² en son sommet.
    const demi = Math.abs(voisin.f - m.f) * Math.sqrt(m.y2 / Math.max(1e-30, voisin.y2 - m.y2));
    if (demi > 0) for (let d = 0.3 * demi; d < f1 - f0; d *= 1.8) {
      if (m.f - d > f0) ajouts.push(zA(m.f - d));
      if (m.f + d < f1) ajouts.push(zA(m.f + d));
    }
  }
  pts.push(...ajouts);
  trier();
  return pics;
}

/* LA RÉPONSE TEMPORELLE DU RÉSEAU. Un front de courant n'est pas une sinusoïde
   à 0,35/t : il réveille tout ce qui est en dessous, et le creux de tension
   vient souvent de l'anti-résonance entre le régulateur et les condensateurs,
   loin de cette fréquence. On passe donc de Z(ω) au temps : pour un réseau
   passif, la partie réelle suffit. Une rampe de 1 A établie en t_r donne

     v(t) = R₀·i(t) + (2/π·t_r)·∫ (Re Z − R₀)/ω² · [cos ω(t−t_r) − cos ωt] dω
            + L∞/t_r pendant la rampe

   (R₀ : résistance continue ; L∞ : inductance limite en haut de bande). */
function simPDNPreparerTemporel(pts, pics, r0) {
  const der = pts[pts.length - 1];
  const w = [0], s = [];
  const poser = (f, re) => { const om = 2 * Math.PI * f; w.push(om); s.push((re - r0) / (om * om)); };
  pts.forEach((p, i) => {
    /* Entre deux points éloignés, trois points intermédiaires sans calcul de réseau
       de plus. Près d'un pic c'est 1/Z qui est une droite, près d'un creux c'est Z :
       on prend celle des deux que le point précédent annonçait le mieux. */
    const a = pts[i - 1], o = pts[i - 2];
    if (o && Math.abs(p.re - a.re) > 0.01 * Math.max(p.re, a.re)) {
      const t = (p.f - a.f) / (a.f - o.f), ecart = (x, y, z) => Math.abs(z - y - (y - x) * t);
      const g = q => q.re * q.y2;
      const eZ = Math.hypot(ecart(o.re, a.re, p.re), ecart(o.im, a.im, p.im)) / p.zMod;
      const eY = Math.hypot(ecart(g(o), g(a), g(p)), ecart(o.b, a.b, p.b)) * p.zMod;
      for (let k = 1; k < 4; k++) {
        const l = (x, y) => x + (y - x) * k / 4, gk = l(g(a), g(p)), bk = l(a.b, p.b);
        poser(l(a.f, p.f), eY < eZ ? gk / (gk * gk + bk * bk) : l(a.re, p.re));
      }
    }
    poser(p.f, p.re);
  });
  s.unshift(s[0]);
  return { r0: r0, lInf: Math.max(0, der.im / w[w.length - 1]), w: w, s: s, pics: pics, memo: {} };
}

/* ∫ s(ω)·cos ωτ dω, s linéaire par morceaux, chaque morceau intégré exactement. */
function simPDNIntegraleCos(T, tau) {
  let somme = 0;
  for (let i = 0; i + 1 < T.w.length; i++) {
    const h = (T.w[i + 1] - T.w[i]) / 2, x = h * tau, m = (T.w[i] + h) * tau;
    const moy = (T.s[i] + T.s[i + 1]) / 2, dif = (T.s[i + 1] - T.s[i]) / 2;
    const sx = Math.sin(x);
    const sinc = x < 1e-4 ? 1 : sx / x;
    const j1 = x < 1e-2 ? x / 3 : (sinc - Math.cos(x)) / x;
    somme += 2 * h * (moy * Math.cos(m) * sinc - dif * Math.sin(m) * j1);
  }
  return somme;
}

/* La crête de tension par ampère (en Ω) d'un appel de courant : montée en
   `front` s. `tenue` null : le courant reste établi (réveil, charge) ; sinon il
   dure `tenue` s puis redescend en `front` s (sorties qui chargent leur piste). */
function simPDNCrete(T, front, tenue) {
  const cle = front + "/" + tenue;
  if (T.memo[cle] != null) return T.memo[cle];
  const c0 = simPDNIntegraleCos(T, 0), k = 2 / (Math.PI * front);
  const rampe = t => t <= 0 ? 0 : T.r0 * Math.min(1, t / front) +
    k * ((t > front ? simPDNIntegraleCos(T, t - front) : c0) - simPDNIntegraleCos(T, t)) +
    (t <= front ? T.lInf / front : 0);
  const fin = tenue == null ? null : front + tenue;
  const v = t => Math.abs(fin == null ? rampe(t) : rampe(t) - rampe(t - fin));
  /* Les instants : la rampe, puis chaque pic à 1/16 de période (les plus gros,
     réduits de ce que le front leur laisse). Ensuite, on cale l'instant
     retenu sur la crête de chaque pic, du plus lent au plus rapide.
     shortcut: 8 pics suivis, à augmenter si un réseau en montre plus de comparables. */
  const poids = p => p.z * Math.min(1, 1 / (Math.PI * p.f * front));
  const pics = T.pics.slice().sort((a, b) => poids(b) - poids(a)).slice(0, 8).sort((a, b) => a.f - b.f);
  const lent = pics.length ? 1 / pics[0].f : front;
  const ts = [];
  for (let i = 1; i <= 12; i++) ts.push(front * i / 12);
  for (let t = front * 1.3; t < 3 * (front + lent); t *= 1.3) ts.push(t);
  for (const p of pics) for (let i = 1; i <= 24; i++) {
    ts.push(i / 16 / p.f);
    if (front > 1 / p.f) ts.push(front + (i - 8) / 16 / p.f);
  }
  if (fin != null) for (const t of ts.slice()) ts.push(t + fin);
  let tm = 0, vm = 0;
  const essayer = t => { const u = t > 0 ? v(t) : 0; if (u > vm) { vm = u; tm = t; } };
  ts.forEach(essayer);
  for (const p of pics) { const t0 = tm; for (let i = -8; i <= 8; i++) essayer(t0 + i / 16 / p.f); }
  return (T.memo[cle] = vm);
}

/* L'instantané de la dernière détection : ce qui en diffère a été saisi à la main. */
const SIM_PDN_DETECTES = ["planActif", "planDimXmm", "planDimYmm", "planSurfaceCm2", "planEpaisseurUm",
                          "planEr", "planTanD", "portXmm", "portYmm"];
function simPDNMemoriserDetection() {
  // La surface vide (toute la boîte) est écrite telle que le panneau la relira.
  if (!(SIM_PDN.planSurfaceCm2 > 0)) SIM_PDN.planSurfaceCm2 = parseFloat((SIM_PDN.planDimXmm * SIM_PDN.planDimYmm / 100).toFixed(2));
  const d = { rev: typeof simRevision === "function" ? simRevision() : undefined, rail: SIM_PDN.rail, capas: SIM_PDN.condensateurs };
  for (const c of SIM_PDN_DETECTES) d[c] = SIM_PDN[c];
  SIM_PDN.detecte = d;
}

/* La carte a changé depuis la détection (condensateur supprimé, plan
   redessiné) : on la relit, en gardant ce que l'utilisateur a saisi, champ par
   champ et condensateur par condensateur. */
function simPDNRelireCarte() {
  const d = SIM_PDN.detecte;
  if (!d || d.capas !== SIM_PDN.condensateurs || d.rail !== SIM_PDN.rail || typeof simRevision !== "function" || d.rev === simRevision()) return;
  const saisis = SIM_PDN_DETECTES.filter(c => SIM_PDN[c] !== d[c]).map(c => [c, SIM_PDN[c]]);
  const avant = new Map(d.capas.map(c => [c.ref, c]));
  simPDNActualiserComposants();
  for (const [c, v] of saisis) SIM_PDN[c] = v;
  if (saisis.some(([c]) => c === "portXmm" || c === "portYmm")) SIM_PDN.portRef = "";
  for (const c of SIM_PDN.condensateurs) {
    const a = avant.get(c.ref);
    if (!a) continue;
    c.actif = a.actif;
    if (a.prov === "datasheet" && a.val === c.val && a.mpn === c.mpn) {
      c.cap = a.cap; c.esr = a.esr; c.esl = a.esl; c.prov = a.prov; c.f0 = a.f0;
    }
  }
  simPDNEcrireChamps();
}

function simCalculerPDN() {
  SIM_PDN.erreur = null;
  simPDNRelireCarte();
  SIM_PDN.rev = typeof simRevision === "function" ? simRevision() : undefined;
  const vdd = Math.max(0.1, parseFloat(SIM_PDN.vdd) || 3.3);
  const ripple = Math.max(0.1, parseFloat(SIM_PDN.ripplePct) || 5.0);
  const deltaI = Math.max(0.01, parseFloat(SIM_PDN.deltaIA) || 1.0);
  SIM_PDN.zTarget = (vdd * (ripple / 100)) / deltaI;

  const rVrm = (Math.max(0.01, parseFloat(SIM_PDN.rVrmMOhm) || 2.0)) * 1e-3; // Ohm
  const fVrm = (Math.max(1, parseFloat(SIM_PDN.fVrmKhz) || 100.0)) * 1e3; // Hz
  const lVrm = rVrm / (2 * Math.PI * fVrm); // L = R / (2*pi*fc)

  const planActif = !!SIM_PDN.planActif;
  const aMm = Math.max(1, parseFloat(SIM_PDN.planDimXmm) || 50.0);
  const bMm = Math.max(1, parseFloat(SIM_PDN.planDimYmm) || 50.0);
  /* LA SURFACE EN REGARD, PAS LA BOÎTE. a × b est l'emprise qui fixe les
     fréquences des modes ; la capacité, elle, ne voit que le cuivre réellement
     en regard — un plan d'alimentation partiel, un versement découpé. On prend
     donc la surface saisie ou détectée, bornée par la boîte. C'est une
     approximation : le développement modal suppose un rectangle plein, et on
     l'applique à un rectangle de même emprise dont la capacité est réduite. */
  const boiteM2 = (aMm * 1e-3) * (bMm * 1e-3);
  const surfSaisieM2 = (parseFloat(SIM_PDN.planSurfaceCm2) || 0) * 1e-4;
  const areaM2 = (surfSaisieM2 > 0) ? Math.min(boiteM2, surfSaisieM2) : boiteM2;
  const distM = (Math.max(1, parseFloat(SIM_PDN.planEpaisseurUm) || 100.0)) * 1e-6; // µm -> m
  const er = Math.max(1, parseFloat(SIM_PDN.planEr) || 4.3);
  const tanD = Math.max(0, parseFloat(SIM_PDN.planTanD) || 0.02);
  const eps0 = 8.854187817e-12;
  const cPlane = (planActif && distM > 0) ? (eps0 * er * areaM2 / distM) : 0; // F

  const fMin = SIM_PDN.fMin || 1e4;
  const fMax = SIM_PDN.fMax || 1e9;
  const fJuge = Math.min(fMax, Math.max(fMin, parseFloat(SIM_PDN.fJugeMax) || 1e8));

  const caviteModes = (planActif && SIM_PDN.caviteModesActif)
    ? simPDNCalculerModesCavite(aMm, bMm, SIM_PDN.planEpaisseurUm, er, tanD, fMax)
    : [];

  const capas = (SIM_PDN.condensateurs || []).filter(c => c.actif !== false && c.cap > 0 && simEstMonte(c.ref));

  /* LES PORTS DE LA CAVITÉ. Une paire de plans n'est pas un nœud unique : c'est
     un réseau à (1 + n) ports, le point observé et un port par condensateur, aux
     positions réelles des composants. Un condensateur ne parle au point observé
     qu'à travers l'impédance de transfert de la cavité : c'est elle qui porte
     l'inductance d'épandage, et c'est pour cela que la position compte.
     Un condensateur dont on ignore les coordonnées est posé SUR le port observé,
     ce qui le remet exactement en parallèle : on ne lui invente pas de distance. */
  /* Le point observé est saisi dans le repère de la carte ; la cavité a le
     sien, dont l'origine est un coin du versement retenu. */
  const portXCarte = parseFloat(SIM_PDN.portXmm) || 0;
  const portYCarte = parseFloat(SIM_PDN.portYmm) || 0;
  const portXmm = Math.min(aMm, Math.max(0, portXCarte - (parseFloat(SIM_PDN.caviteX0Carte) || 0)));
  const portYmm = Math.min(bMm, Math.max(0, portYCarte - (parseFloat(SIM_PDN.caviteY0Carte) || 0)));
  const portTailleMm = Math.max(0.05, parseFloat(SIM_PDN.portTailleMm) || 1.5);
  const nMode = caviteModes.length;
  const nPort = capas.length + 1;              // port 0 = point observé
  /* CONVENTION : `cp.x` / `cp.y` sont attendus dans le repère de la CAVITÉ,
     origine au coin du plan, bornés par aMm × bMm. C'est à l'adaptateur de
     chaque outil (`SIM_ED.pdnCondensateurs`) de retrancher l'origine du
     document, qui n'a aucune raison d'être zéro. */
  const ports = [{ x: portXmm, y: portYmm }];
  for (let k = 0; k < capas.length; k++) {
    const cp = capas[k];
    ports.push({
      x: (typeof cp.x === "number" && isFinite(cp.x)) ? Math.min(aMm, Math.max(0, cp.x)) : portXmm,
      y: (typeof cp.y === "number" && isFinite(cp.y)) ? Math.min(bMm, Math.max(0, cp.y)) : portYmm
    });
  }
  const kap = new Float64Array(nPort * (nMode || 1));
  for (let i = 0; i < nPort; i++) {
    for (let km = 0; km < nMode; km++) {
      kap[i * nMode + km] = simPDNCouplagePort(caviteModes[km], ports[i].x, ports[i].y,
                                               aMm, bMm, portTailleMm);
    }
  }
  const multiport = planActif && cPlane > 0;
  /* La case « Modes 2D » commande TOUT le caractere distribue de la cavite : les
     resonances comme l'epandage. Decochee, il ne reste que la capacite
     inter-plans, identique entre tous les ports -- la cavite redevient un noeud
     unique et le solveur retombe exactement sur le modele localise. */
  const distribue = multiport && SIM_PDN.caviteModesActif;
  const lEpand = distribue
    ? simPDNInductancesEpandage(ports, caviteModes, aMm, bMm,
                                Math.max(1, parseFloat(SIM_PDN.planEpaisseurUm) || 100.0),
                                portTailleMm)
    : new Float64Array(nPort * nPort);
  const modeRe = new Float64Array(nMode || 1);
  const modeIm = new Float64Array(nMode || 1);
  const matA = multiport ? new Float64Array(2 * capas.length * capas.length) : null;
  const vecB = multiport ? new Float64Array(2 * capas.length) : null;
  const z0LRe = multiport ? new Float64Array(capas.length) : null;
  const z0LIm = multiport ? new Float64Array(capas.length) : null;
  let reductionRatee = 0;

  const N = SIM_PDN.nbPoints || 200;
  const logMin = Math.log10(fMin);
  const logMax = Math.log10(fMax);

  /* Grille logarithmique, plus un échantillon forcé sur chaque mode, sur ses
     deux flancs à -3 dB et sur la résonance série de chaque condensateur : à
     Q ≈ 30 un pic modal est plus étroit que le pas de la grille (40 points par
     décade). Les maxima sont ensuite affinés un par un.
     La réponse temporelle (assistant ΔI) a besoin de la courbe entière : la
     grille déborde de la bande, de 100 Hz à 1 THz, sans que ces points soient
     tracés ni jugés. */
  const F_BAS = 100, F_HAUT = 1e12;
  const grille = [fJuge];
  for (let i = 0; i < N; i++) {
    grille.push(Math.pow(10, logMin + (i / (N - 1)) * (logMax - logMin)));
  }
  for (let f = F_BAS; f < fMin; f *= 1.2) grille.push(f);
  for (let f = fMax * 1.25; f < F_HAUT; f *= 1.25) grille.push(f);
  for (const cm of caviteModes) grille.push(cm.f, cm.f * (1 - 0.5 / cm.q), cm.f * (1 + 0.5 / cm.q));
  for (const cp of capas) {
    const lSerie = (cp.esl || 0.2e-9) + (cp.lMount || 0.8e-9) + (multiport ? 0 : (cp.lPiste || 0));
    grille.push(1 / (2 * Math.PI * Math.sqrt(lSerie * cp.cap)));
  }

  /* L'impédance du réseau à la fréquence f. */
  const zA = f => {
    const omega = 2 * Math.PI * f;

    // 1. Branche VRM : Y_vrm = 1 / (R_vrm + j*omega*L_vrm)
    const zVrmDenom = rVrm * rVrm + (omega * lVrm) * (omega * lVrm);
    let gTot = rVrm / zVrmDenom;
    let bTot = -(omega * lVrm) / zVrmDenom;
    let zPlane = null;

    // 2. Impédance série propre de chaque condensateur
    const zCapRe = [];
    const zCapIm = [];
    for (let k = 0; k < capas.length; k++) {
      const cp = capas[k];
      /* Sans cavité, la piste qui mène du condensateur à la charge est en
         série avec lui. Avec une cavité, c'est l'épandage qui porte ce trajet :
         on ne le compte pas deux fois. */
      const lPiste = multiport ? 0 : (cp.lPiste || 0);
      const rPiste = multiport ? 0 : (cp.rPiste || 0);
      zCapRe.push(Math.max(1e-4, (cp.esr || 0.02) + rPiste));
      zCapIm.push(omega * ((cp.esl || 0.2e-9) + (cp.lMount || 0.8e-9) + lPiste) - 1 / (omega * cp.cap));
    }

    if (!multiport) {
      /* 3a. Pas de paire de plans : rien ne sépare les composants, ils restent
         tous en parallèle sur le même nœud. C'est le modèle localisé classique. */
      for (let k = 0; k < capas.length; k++) {
        const zK2 = zCapRe[k] * zCapRe[k] + zCapIm[k] * zCapIm[k];
        gTot += zCapRe[k] / zK2;
        bTot -= zCapIm[k] / zK2;
      }
    } else {
      /* 3b. Cavité multi-port. Le développement modal d'Okoshi / Novak donne
         l'impédance entre deux ports comme une somme d'IMPÉDANCES :

             Z_ij(ω) = 1/(jωC) + Σ_mn  jω·K_mn·κ_i,mn·κ_j,mn
                                       / (ω²_mn − ω² + jωω_mn/Q_mn)

         Le terme statique 1/(jωC) est le mode (0,0) : il vaut autant pour tous
         les couples de ports, et c'est lui qui domine sous la première
         résonance — la cavité y est équipotentielle et le réseau dégénère
         exactement en la mise en parallèle d'avant. Les modes d'ordre supérieur
         désappairent ensuite les ports : c'est là que la position se paie. */
      for (let km = 0; km < nMode; km++) {
        const cm = caviteModes[km];
        const wMn = 2 * Math.PI * cm.f;
        const kMn = cm.cm2cn2 / cPlane;
        const dRe = (wMn * wMn - omega * omega);
        const dIm = (omega * wMn) / cm.q;
        const denom2 = dRe * dRe + dIm * dIm;
        if (denom2 > 1e-18) {
          modeRe[km] = (omega * kMn * dIm) / denom2;
          modeIm[km] = (omega * kMn * dRe) / denom2;
        } else {
          modeRe[km] = 0;
          modeIm[km] = 0;
        }
      }
      const yCg = omega * cPlane * tanD;
      const yCb = omega * cPlane;
      const yC2 = yCg * yCg + yCb * yCb;
      const zcRe = yCg / yC2;
      const zcIm = -yCb / yC2;

      // Auto-impédance du point observé, cavité nue
      let z00Re = zcRe, z00Im = zcIm + omega * lEpand[0];
      for (let km = 0; km < nMode; km++) {
        const k2 = kap[km] * kap[km];
        z00Re += modeRe[km] * k2;
        z00Im += modeIm[km] * k2;
      }
      const n = capas.length;
      let zInRe = z00Re, zInIm = z00Im;

      if (n > 0) {
        // Impédances de transfert port observé <-> condensateurs
        for (let i = 0; i < n; i++) {
          let re = zcRe, im = zcIm + omega * lEpand[i + 1];
          for (let km = 0; km < nMode; km++) {
            const kk = kap[km] * kap[(i + 1) * nMode + km];
            re += modeRe[km] * kk;
            im += modeIm[km] * kk;
          }
          z0LRe[i] = re;
          z0LIm[i] = im;
        }
        /* Les condensateurs terminent leurs ports : on réduit le (1+n)-port à
           un 1-port par élimination, Z_in = Z_00 − Z_0L·(Z_LL + diag(Z_cap))⁻¹·Z_L0.
           La cavité est réciproque, donc Z_L0 = Z_0L et un seul vecteur suffit. */
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < n; j++) {
            let re = zcRe, im = zcIm + omega * lEpand[(i + 1) * nPort + (j + 1)];
            for (let km = 0; km < nMode; km++) {
              const kk = kap[(i + 1) * nMode + km] * kap[(j + 1) * nMode + km];
              re += modeRe[km] * kk;
              im += modeIm[km] * kk;
            }
            if (i === j) { re += zCapRe[i]; im += zCapIm[i]; }
            matA[2 * (i * n + j)] = re;
            matA[2 * (i * n + j) + 1] = im;
          }
          vecB[2 * i] = z0LRe[i];
          vecB[2 * i + 1] = z0LIm[i];
        }
        const v = simPDNResoudreComplexe(matA, vecB, n);
        if (v) {
          for (let i = 0; i < n; i++) {
            zInRe -= z0LRe[i] * v[2 * i] - z0LIm[i] * v[2 * i + 1];
            zInIm -= z0LRe[i] * v[2 * i + 1] + z0LIm[i] * v[2 * i];
          }
          /* Garde-fou : un réseau passif ne peut pas rendre une résistance
             négative. Si l'élimination a perdu trop de chiffres, on retombe sur
             la mise en parallèle plutôt que de tracer une absurdité. */
          if (!(zInRe > -1e-9) || !isFinite(zInRe) || !isFinite(zInIm)) {
            reductionRatee++;
            zInRe = z00Re; zInIm = z00Im;
            let yg = 0, yb = 0;
            const z0N = z00Re * z00Re + z00Im * z00Im;
            yg = z00Re / z0N; yb = -z00Im / z0N;
            for (let k = 0; k < n; k++) {
              const zK2 = zCapRe[k] * zCapRe[k] + zCapIm[k] * zCapIm[k];
              yg += zCapRe[k] / zK2;
              yb -= zCapIm[k] / zK2;
            }
            const yN = yg * yg + yb * yb;
            zInRe = yg / yN; zInIm = -yb / yN;
          }
        } else {
          reductionRatee++;
          for (let k = 0; k < n; k++) {
            const zK2 = zCapRe[k] * zCapRe[k] + zCapIm[k] * zCapIm[k];
            gTot += zCapRe[k] / zK2;
            bTot -= zCapIm[k] / zK2;
          }
        }
      }

      const zIn2 = zInRe * zInRe + zInIm * zInIm;
      if (zIn2 > 1e-24) {
        gTot += zInRe / zIn2;
        bTot += -zInIm / zIn2;
      }
      zPlane = Math.sqrt(z00Re * z00Re + z00Im * z00Im);
    }

    // 4. Impédance globale résultante : |Z| = 1 / sqrt(G_tot^2 + B_tot^2)
    const yMod2 = gTot * gTot + bTot * bTot;
    return { f: f, y2: yMod2, b: bTot, re: gTot / yMod2, im: -bTot / yMod2,
             zMod: 1 / Math.sqrt(yMod2), zVrm: Math.sqrt(zVrmDenom), zPlane: zPlane };
  };

  const pts = grille.sort((u, v) => u - v)
    .filter((f, i) => f >= F_BAS && (i === 0 || f > grille[i - 1] * (1 + 1e-9))).map(zA);
  const pics = simPDNAffinerPics(pts, zA);
  const freqs = [];
  const zPdn = [];
  const zVrmVals = [];
  const zPlaneVals = [];
  let zMax = 0;
  let fZMax = fMin;
  let zMaxCourbe = 0;
  for (const p of pts) {
    if (p.f < fMin || p.f > fMax) continue;
    freqs.push(p.f);
    zPdn.push(p.zMod);
    zVrmVals.push(p.zVrm);
    zPlaneVals.push(p.zPlane);
    if (p.zMod > zMaxCourbe) zMaxCourbe = p.zMod;
    if (p.f <= fJuge && p.zMod > zMax) { zMax = p.zMod; fZMax = p.f; }
  }

  // Détection des anti-résonances (maxima locaux)
  const antiresonances = [];
  for (let i = 1; i < freqs.length - 1; i++) {
    if (zPdn[i] > zPdn[i - 1] && zPdn[i] > zPdn[i + 1]) {
      antiresonances.push({
        f: freqs[i],
        z: zPdn[i],
        depassement: zPdn[i] > SIM_PDN.zTarget
      });
    }
  }

  const conforme = zMax <= SIM_PDN.zTarget;
  /* Un maximum au bord de la bande jugée n'est pas une anti-résonance : la
     courbe y monte encore, c'est l'inductance jusqu'aux condensateurs. */
  const auBord = !antiresonances.some(a => a.f === fZMax);

  SIM_PDN.result = {
    freqs: freqs,
    zPdn: zPdn,
    zVrm: zVrmVals,
    zPlane: zPlaneVals,
    zTarget: SIM_PDN.zTarget,
    zMax: zMax,
    fZMax: fZMax,
    zMaxCourbe: zMaxCourbe,
    fJuge: fJuge,
    auBord: auBord,
    conforme: conforme,
    antiresonances: antiresonances,
    temporel: simPDNPreparerTemporel(pts, pics, rVrm),
    capasCount: capas.length,
    cPlaneTotalPf: cPlane * 1e12,
    surfaceCm2: planActif ? areaM2 * 1e4 : null,
    caviteNote: SIM_PDN.caviteNote || "",
    caviteTrouvee: SIM_PDN.caviteTrouvee,
    portRef: SIM_PDN.portRef || "",
    caviteModes: caviteModes,
    multiport: multiport,
    portXmm: portXmm,
    portYmm: portYmm,
    portXCarte: portXCarte,
    portYCarte: portYCarte,
    pistesComptees: !multiport && capas.some(c => c.lPiste > 0),
    portTailleMm: portTailleMm,
    lEpandPortNh: lEpand ? lEpand[0] * 1e9 : null,
    reductionRatee: reductionRatee,
    aMm: aMm,
    bMm: bMm,
    er: er,
    tanD: tanD,
    dUm: Math.max(1, parseFloat(SIM_PDN.planEpaisseurUm) || 100.0)
  };
  simRendre();
}

function simCourbePDN(res, W, H) {
  if (!res || !res.freqs || !res.freqs.length) return "";
  W = W || 560;
  H = H || 250;
  const mg = { g: 58, d: 24, h: 24, b: 32 };

  const logF0 = 4; // 10 kHz
  const logF1 = 9; // 1 GHz
  const X = f => mg.g + (W - mg.g - mg.d) * (Math.log10(Math.max(f, 1e3)) - logF0) / (logF1 - logF0);

  let logZMin = -3; // 1 mΩ
  let logZMax = 2;  // 100 Ω
  const zHaut = res.zMaxCourbe || res.zMax;
  if (zHaut > 100) logZMax = Math.ceil(Math.log10(zHaut));
  if (res.zTarget > 100) logZMax = Math.max(logZMax, Math.ceil(Math.log10(res.zTarget)));
  const minZObs = Math.min(...res.zPdn);
  if (minZObs < 1e-3) logZMin = Math.floor(Math.log10(minZObs));

  const Y = z => mg.h + (H - mg.h - mg.b) * (1 - (Math.log10(Math.max(z, 1e-6)) - logZMin) / (logZMax - logZMin));

  let svg = '<svg class="simCourbe" viewBox="0 0 ' + W + ' ' + H + '" ' +
            'preserveAspectRatio="xMidYMid meet" role="img" ' +
            'aria-label="Impédance PDN Z(ω) en fonction de la fréquence">';

  // Grille verticale (décades de fréquence)
  const decF = [
    { f: 1e4, l: "10 kHz" },
    { f: 1e5, l: "100 kHz" },
    { f: 1e6, l: "1 MHz" },
    { f: 1e7, l: "10 MHz" },
    { f: 1e8, l: "100 MHz" },
    { f: 1e9, l: "1 GHz" }
  ];
  for (const d of decF) {
    const x = X(d.f);
    svg += '<line class="simGrille" x1="' + x.toFixed(1) + '" y1="' + mg.h + '" x2="' + x.toFixed(1) + '" y2="' + (H - mg.b) + '"/>' +
           '<text class="simCote" x="' + x.toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle">' + d.l + '</text>';
  }

  // Grille horizontale (décades d'impédance)
  for (let exp = logZMin; exp <= logZMax; exp++) {
    const val = Math.pow(10, exp);
    const y = Y(val);
    let lbl = "";
    if (exp === -3) lbl = "1 mΩ";
    else if (exp === -2) lbl = "10 mΩ";
    else if (exp === -1) lbl = "100 mΩ";
    else if (exp === 0) lbl = "1 Ω";
    else if (exp === 1) lbl = "10 Ω";
    else if (exp === 2) lbl = "100 Ω";
    else if (exp === 3) lbl = "1 kΩ";
    else lbl = val >= 1 ? val.toFixed(0) + " Ω" : (val * 1e3).toFixed(0) + " mΩ";

    svg += '<line class="simGrille" x1="' + mg.g + '" y1="' + y.toFixed(1) + '" x2="' + (W - mg.d) + '" y2="' + y.toFixed(1) + '"/>' +
           '<text class="simCote" x="' + (mg.g - 6) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end">' + lbl + '</text>';
  }

  // Ligne de seuil Z_target
  const yTarget = Y(res.zTarget);
  if (yTarget >= mg.h && yTarget <= H - mg.b) {
    svg += '<line x1="' + mg.g + '" y1="' + yTarget.toFixed(1) + '" x2="' + (W - mg.d) + '" y2="' + yTarget.toFixed(1) + '" stroke="#ef4444" stroke-width="1.8" stroke-dasharray="5 3"/>' +
           '<text x="' + (W - mg.d - 4) + '" y="' + (yTarget - 4).toFixed(1) + '" text-anchor="end" fill="#ef4444" font-family="var(--mono)" font-size="9.5px" font-weight="600">Z_target = ' + simPDNFormatZ(res.zTarget) + '</text>';
  }

  // Le haut de la bande jugée : à droite de ce trait, la courbe n'est qu'informative.
  if (res.fJuge && res.fJuge < res.freqs[res.freqs.length - 1]) {
    const xJ = X(res.fJuge);
    svg += '<line id="simPDNLimiteJugee" x1="' + xJ.toFixed(1) + '" y1="' + mg.h + '" x2="' + xJ.toFixed(1) + '" y2="' + (H - mg.b) + '" stroke="#ef4444" stroke-width="1.2" stroke-dasharray="2 4" opacity="0.7"/>' +
           '<text x="' + (xJ + 4).toFixed(1) + '" y="' + (H - mg.b - 5) + '" fill="var(--txt-dim)" font-family="var(--mono)" font-size="8.5px">non jugé</text>';
  }

  /* Les appels de courant de l'assistant : un repère par événement actif, à
     la fréquence de son front et à la hauteur de SA cible (marge / ΔI). Vert ou
     orange : le verdict vient de la réponse temporelle, pas de la courbe lue là. */
  if (simPDNAssistantActif() && SIM_PDN.evenements && SIM_PDN.evenements.length) {
    const bil = simPDNBilanEvenements(res);
    bil.lignes.forEach((l, k) => {
      if (l.ev.actif === false || !(l.dI > 0) || l.horsBande) return;
      const x = X(l.f), y = Y(l.zCible);
      if (x < mg.g || x > W - mg.d || y < mg.h || y > H - mg.b) return;
      const coul = l.ok ? "#22c55e" : "#f97316";
      svg += '<line x1="' + (x - 9).toFixed(1) + '" y1="' + y.toFixed(1) + '" x2="' + (x + 9).toFixed(1) + '" y2="' + y.toFixed(1) + '" stroke="' + coul + '" stroke-width="2.6"/>' +
             '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="6.5" fill="var(--panel)" stroke="' + coul + '" stroke-width="1.6"/>' +
             '<text x="' + x.toFixed(1) + '" y="' + (y + 3.2).toFixed(1) + '" text-anchor="middle" fill="' + coul + '" font-family="var(--mono)" font-size="8.5px" font-weight="700">' + (k + 1) + '</text>';
    });
  }

  // Repères verticaux des modes de résonance 2D de la cavité
  if (res.caviteModes && res.caviteModes.length) {
    /* Une grande carte a des dizaines de modes dans la bande : les traits
       restent tous, mais une étiquette n'est posée que si elle ne chevauche pas
       la précédente. */
    let xEtiq = -1e9;
    for (const cm of res.caviteModes) {
      if (cm.f >= res.freqs[0] && cm.f <= res.freqs[res.freqs.length - 1]) {
        const xMode = X(cm.f);
        if (xMode >= mg.g && xMode <= W - mg.d) {
          svg += '<line x1="' + xMode.toFixed(1) + '" y1="' + mg.h + '" x2="' + xMode.toFixed(1) + '" y2="' + (H - mg.b) + '" stroke="#a855f7" stroke-width="1.2" stroke-dasharray="3 2" opacity="0.6"/>';
          if (xMode - xEtiq >= 26) {
            svg += '<text x="' + xMode.toFixed(1) + '" y="' + (mg.h + 10) + '" text-anchor="middle" fill="#c084fc" font-family="var(--mono)" font-size="8.5px" font-weight="600">' + cm.modeStr + '</text>';
            xEtiq = xMode;
          }
        }
      }
    }
  }

  // Courbe VRM (pointillés orange)
  if (res.zVrm && res.zVrm.length) {
    let dVrm = "";
    for (let k = 0; k < res.freqs.length; k++) {
      const yVal = Y(res.zVrm[k]);
      if (yVal >= mg.h - 10 && yVal <= H - mg.b + 10) {
        dVrm += (dVrm ? "L" : "M") + X(res.freqs[k]).toFixed(1) + " " + Math.max(mg.h, Math.min(H - mg.b, yVal)).toFixed(1);
      }
    }
    if (dVrm) svg += '<path d="' + dVrm + '" stroke="#f59e0b" stroke-width="1.2" stroke-dasharray="3 3" fill="none" opacity="0.6"/>';
  }

  // Courbe Cavité Plans (pointillés violet)
  if (res.zPlane && res.zPlane.length) {
    let dPl = "";
    for (let k = 0; k < res.freqs.length; k++) {
      if (res.zPlane[k] != null) {
        const yVal = Y(res.zPlane[k]);
        if (yVal >= mg.h - 10 && yVal <= H - mg.b + 10) {
          dPl += (dPl ? "L" : "M") + X(res.freqs[k]).toFixed(1) + " " + Math.max(mg.h, Math.min(H - mg.b, yVal)).toFixed(1);
        }
      }
    }
    if (dPl) svg += '<path d="' + dPl + '" stroke="#a855f7" stroke-width="1.2" stroke-dasharray="3 3" fill="none" opacity="0.6"/>';
  }

  // Courbe principale |Z_pdn(ω)| en cyan électrique
  let dPdn = "";
  for (let k = 0; k < res.freqs.length; k++) {
    const yVal = Y(res.zPdn[k]);
    dPdn += (k ? "L" : "M") + X(res.freqs[k]).toFixed(1) + " " + Math.max(mg.h, Math.min(H - mg.b, yVal)).toFixed(1);
  }
  svg += '<path class="simTrace" d="' + dPdn + '" stroke="#00d2ff" stroke-width="2.4" fill="none"/>';

  // Repère du point pic d'impédance max
  if (res.fZMax && res.zMax) {
    const xPic = X(res.fZMax);
    const yPic = Y(res.zMax);
    if (xPic >= mg.g && xPic <= W - mg.d && yPic >= mg.h && yPic <= H - mg.b) {
      svg += '<circle cx="' + xPic.toFixed(1) + '" cy="' + yPic.toFixed(1) + '" r="4.5" fill="' + (res.conforme ? "#22c55e" : "#ef4444") + '" stroke="var(--panel)" stroke-width="1.5"/>';
    }
  }

  // Curseur dynamique de mesure au survol
  svg += '<g id="simPDNCurseur" style="display:none">' +
         '<line id="simPDNCurTraitX" class="simCurTrait" y1="' + mg.h + '" y2="' + (H - mg.b) + '"/>' +
         '<circle id="simPDNCurPt" class="simCurPt" r="4.5" fill="#00d2ff" stroke="var(--panel)" stroke-width="1.5"/>' +
         '</g>' +
         '<rect id="simPDNCurZone" x="' + mg.g + '" y="' + mg.h + '" width="' + (W - mg.g - mg.d) + '" height="' + (H - mg.h - mg.b) + '" fill="transparent" style="cursor:crosshair"/>' +
         '</svg>';

  // Légende & Ligne de lecture
  let leg = '<div class="simLeg">' +
            '<span><i style="background:#00d2ff;width:12px"></i>|Z_pdn(ω)| Total</span>' +
            '<span><i style="background:#ef4444;width:12px;height:2px;border-top:1px dashed #ef4444"></i>Z_target (' + simPDNFormatZ(res.zTarget) + ')</span>' +
            '<span><i style="background:#f59e0b;width:10px"></i>VRM</span>' +
            '<span><i style="background:#a855f7;width:10px"></i>Plan (' + (res.cPlaneTotalPf ? res.cPlaneTotalPf.toFixed(0) + " pF" : "0 pF") + ')</span>' +
            '<span><i style="background:#a855f7;width:12px;height:2px;border-top:1px dashed #a855f7"></i>Modes 2D</span>' +
            '<span class="simLecture" id="simPDNLecture">survolez la courbe pour mesurer f, |Z| et marge vs Z_target</span>' +
            '</div>';

  return svg + leg;
}

function simPDNGenererHeatmapCavite(r, modeStr, W, H) {
  W = W || 560;
  H = H || 260;
  const mg = { g: 50, d: 24, h: 22, b: 32 };
  const modes = (r && r.caviteModes) || [];
  const activeMode = modes.find(m => m.modeStr === modeStr) || modes[0];
  if (!activeMode) return '<div class="simEtat">Aucun mode 2D calculé.</div>';

  const m = activeMode.m;
  const n = activeMode.n;
  const aMm = Math.max(1, parseFloat((r && r.aMm) || SIM_PDN.planDimXmm) || 50.0);
  const bMm = Math.max(1, parseFloat((r && r.bMm) || SIM_PDN.planDimYmm) || 50.0);

  const plotW = W - mg.g - mg.d;
  const plotH = H - mg.h - mg.b;

  let svg = '<svg class="simCourbe" id="simPDNCaviteSvg" viewBox="0 0 ' + W + ' ' + H + '" ' +
            'preserveAspectRatio="xMidYMid meet" role="img" ' +
            'aria-label="Distribution spatiale 2D du mode ' + activeMode.modeStr + '">';

  svg += '<defs>' +
         '<filter id="hotGlow" x="-50%" y="-50%" width="200%" height="200%">' +
           '<feGaussianBlur stdDeviation="3" result="blur"/>' +
           '<feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>' +
         '</filter>' +
         '</defs>';

  const Nx = 32;
  const Ny = 20;
  const cw = plotW / Nx;
  const ch = plotH / Ny;

  const rgbColor = v => {
    let rVal = 15, gVal = 23, bVal = 42;
    if (v < 0.3) {
      const t = v / 0.3;
      rVal = Math.round(15 + t * (6 - 15));
      gVal = Math.round(23 + t * (182 - 23));
      bVal = Math.round(42 + t * (212 - 42));
    } else if (v < 0.65) {
      const t = (v - 0.3) / 0.35;
      rVal = Math.round(6 + t * (16 - 6));
      gVal = Math.round(182 + t * (185 - 182));
      bVal = Math.round(212 + t * (129 - 212));
    } else if (v < 0.85) {
      const t = (v - 0.65) / 0.2;
      rVal = Math.round(16 + t * (245 - 16));
      gVal = Math.round(185 + t * (158 - 185));
      bVal = Math.round(129 + t * (11 - 129));
    } else {
      const t = (v - 0.85) / 0.15;
      rVal = Math.round(245 + t * (239 - 245));
      gVal = Math.round(158 + t * (68 - 158));
      bVal = Math.round(11 + t * (68 - 11));
    }
    return 'rgb(' + rVal + ',' + gVal + ',' + bVal + ')';
  };

  for (let ix = 0; ix < Nx; ix++) {
    const xFrac = (ix + 0.5) / Nx;
    for (let iy = 0; iy < Ny; iy++) {
      const yFrac = (iy + 0.5) / Ny;
      const vVal = Math.cos(m * Math.PI * xFrac) * Math.cos(n * Math.PI * yFrac);
      const vAbs = Math.abs(vVal);
      const cellX = mg.g + ix * cw;
      const cellY = mg.h + iy * ch;
      svg += '<rect x="' + cellX.toFixed(1) + '" y="' + cellY.toFixed(1) + '" width="' + (cw + 0.4).toFixed(1) + '" height="' + (ch + 0.4).toFixed(1) + '" fill="' + rgbColor(vAbs) + '"/>';
    }
  }

  // Contour du plan
  svg += '<rect x="' + mg.g + '" y="' + mg.h + '" width="' + plotW + '" height="' + plotH + '" fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="1.5"/>';

  // Lignes nodales (V = 0)
  if (m > 0) {
    for (let k = 0; k < m; k++) {
      const xNodFrac = (2 * k + 1) / (2 * m);
      const xPix = mg.g + xNodFrac * plotW;
      svg += '<line x1="' + xPix.toFixed(1) + '" y1="' + mg.h + '" x2="' + xPix.toFixed(1) + '" y2="' + (H - mg.b) + '" stroke="#00f2fe" stroke-width="1.2" stroke-dasharray="3 3" opacity="0.85"/>';
    }
  }
  if (n > 0) {
    for (let l = 0; l < n; l++) {
      const yNodFrac = (2 * l + 1) / (2 * n);
      const yPix = mg.h + yNodFrac * plotH;
      svg += '<line x1="' + mg.g + '" y1="' + yPix.toFixed(1) + '" x2="' + (W - mg.d) + '" y2="' + yPix.toFixed(1) + '" stroke="#00f2fe" stroke-width="1.2" stroke-dasharray="3 3" opacity="0.85"/>';
    }
  }

  // Coins (points chauds)
  const coins = [
    { x: mg.g, y: mg.h },
    { x: W - mg.d, y: mg.h },
    { x: mg.g, y: H - mg.b },
    { x: W - mg.d, y: H - mg.b }
  ];
  for (const c of coins) {
    svg += '<circle cx="' + c.x.toFixed(1) + '" cy="' + c.y.toFixed(1) + '" r="5" fill="#ef4444" stroke="#ffffff" stroke-width="1.5" filter="url(#hotGlow)"/>';
  }

  // Condensateurs réels
  const capas = (SIM_PDN.condensateurs || []).filter(c => c.actif !== false && simEstMonte(c.ref));
  for (const cp of capas) {
    let posX = cp.x != null ? cp.x : (cp.id === 1 ? aMm * 0.15 : (cp.id === 2 ? aMm * 0.4 : (cp.id === 3 ? aMm * 0.5 : (cp.id === 4 ? aMm * 0.75 : aMm * 0.9))));
    let posY = cp.y != null ? cp.y : (cp.id === 1 ? bMm * 0.2 : (cp.id === 2 ? bMm * 0.45 : (cp.id === 3 ? bMm * 0.5 : (cp.id === 4 ? bMm * 0.6 : bMm * 0.85))));
    posX = Math.max(0, Math.min(aMm, posX));
    posY = Math.max(0, Math.min(bMm, posY));

    const xPix = mg.g + (posX / aMm) * plotW;
    const yPix = mg.h + (posY / bMm) * plotH;
    const kappa = Math.abs(Math.cos(m * Math.PI * (posX / aMm)) * Math.cos(n * Math.PI * (posY / bMm)));

    const isGood = kappa >= 0.5;
    const dotCol = isGood ? "#22c55e" : (kappa < 0.2 ? "#f59e0b" : "#38bdf8");
    const effPct = (kappa * 100).toFixed(0);

    svg += '<g class="simPDNCapMarker" data-ref="' + esc(cp.ref) + '" data-eff="' + effPct + '" data-x="' + posX.toFixed(1) + '" data-y="' + posY.toFixed(1) + '" style="cursor:pointer">' +
           '<circle cx="' + xPix.toFixed(1) + '" cy="' + yPix.toFixed(1) + '" r="5.5" fill="' + dotCol + '" stroke="#0f172a" stroke-width="1.5"/>' +
           '<text x="' + (xPix + 7).toFixed(1) + '" y="' + (yPix + 3.5).toFixed(1) + '" fill="#ffffff" font-family="var(--mono)" font-size="9px" font-weight="600">' + esc(cp.ref) + '</text>' +
           '</g>';
  }

  /* Le point observé. C'est lui qui donne son sens à la carte : l'efficacité
     d'un condensateur ne se lit pas dans l'absolu, mais par rapport au composant
     qu'il découple. */
  {
    const pX = Math.max(0, Math.min(aMm, parseFloat((r && r.portXmm) != null ? r.portXmm : SIM_PDN.portXmm - SIM_PDN.caviteX0Carte) || 0));
    const pY = Math.max(0, Math.min(bMm, parseFloat((r && r.portYmm) != null ? r.portYmm : SIM_PDN.portYmm - SIM_PDN.caviteY0Carte) || 0));
    const pxPix = mg.g + (pX / aMm) * plotW;
    const pyPix = mg.h + (pY / bMm) * plotH;
    svg += '<g id="simPDNPortMarker" data-x="' + pX.toFixed(1) + '" data-y="' + pY.toFixed(1) + '">' +
           '<circle cx="' + pxPix.toFixed(1) + '" cy="' + pyPix.toFixed(1) + '" r="8" fill="none" stroke="#ffffff" stroke-width="2"/>' +
           '<line x1="' + (pxPix - 12).toFixed(1) + '" y1="' + pyPix.toFixed(1) + '" x2="' + (pxPix + 12).toFixed(1) + '" y2="' + pyPix.toFixed(1) + '" stroke="#ffffff" stroke-width="1.5"/>' +
           '<line x1="' + pxPix.toFixed(1) + '" y1="' + (pyPix - 12).toFixed(1) + '" x2="' + pxPix.toFixed(1) + '" y2="' + (pyPix + 12).toFixed(1) + '" stroke="#ffffff" stroke-width="1.5"/>' +
           '<text x="' + (pxPix + 13).toFixed(1) + '" y="' + (pyPix - 9).toFixed(1) + '" fill="#ffffff" font-family="var(--mono)" font-size="9px" font-weight="700">Z(ω)</text>' +
           '</g>';
  }

  // Graduations
  svg += '<text class="simCote" x="' + mg.g + '" y="' + (H - 12) + '" text-anchor="middle">0 mm</text>' +
         '<text class="simCote" x="' + (mg.g + plotW / 2).toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle">Largeur X = ' + aMm.toFixed(0) + ' mm</text>' +
         '<text class="simCote" x="' + (W - mg.d) + '" y="' + (H - 12) + '" text-anchor="middle">' + aMm.toFixed(0) + ' mm</text>' +
         '<text class="simCote" x="' + (mg.g - 6) + '" y="' + (mg.h + 4) + '" text-anchor="end">0</text>' +
         '<text class="simCote" x="' + (mg.g - 6) + '" y="' + (H - mg.b) + '" text-anchor="end">' + bMm.toFixed(0) + ' mm</text>';

  // Curseur dynamique
  svg += '<g id="simPDNCaviteCurseur" style="display:none">' +
         '<line id="simPDNCavTraitX" stroke="rgba(255,255,255,0.7)" stroke-width="1" stroke-dasharray="2 2" y1="' + mg.h + '" y2="' + (H - mg.b) + '"/>' +
         '<line id="simPDNCavTraitY" stroke="rgba(255,255,255,0.7)" stroke-width="1" stroke-dasharray="2 2" x1="' + mg.g + '" x2="' + (W - mg.d) + '"/>' +
         '<circle id="simPDNCavPt" r="4.5" fill="#ffffff" stroke="#ef4444" stroke-width="1.5"/>' +
         '</g>' +
         '<rect id="simPDNCaviteZone" x="' + mg.g + '" y="' + mg.h + '" width="' + plotW + '" height="' + plotH + '" fill="transparent" style="cursor:crosshair"/>' +
         '</svg>';

  let leg = '<div class="simLeg">' +
            '<span><i style="background:#ef4444;width:10px"></i>Points chauds (|V|=1)</span>' +
            '<span><i style="background:#00f2fe;width:10px;height:2px;border-top:1px dashed #00f2fe"></i>Lignes nodales (V=0)</span>' +
            '<span><i style="background:#22c55e;width:8px;height:8px;border-radius:50%"></i>Condo efficace (&gt;50%)</span>' +
            '<span><i style="background:#f59e0b;width:8px;height:8px;border-radius:50%"></i>Condo zone nodale (&lt;20%)</span>' +
            '<span><i style="background:#ffffff;width:9px;height:9px;border-radius:50%"></i>Point observé Z(ω)</span>' +
            '<span class="simLecture" id="simPDNCaviteLecture">survolez le plan pour sonder la tension modale V(x,y)</span>' +
            '</div>';

  return svg + leg;
}

function simCorpsPDN() {
  let rails = [];
  if (SIM_ED && typeof SIM_ED.pdnRails === "function") {
    rails = SIM_ED.pdnRails() || [];
  }
  if (!rails.length) rails = ["+3V3", "+5V", "VCC", "VDD"];

  let tousNets = [];
  if (SIM_ED && typeof SIM_ED.pdnTousNets === "function") {
    tousNets = SIM_ED.pdnTousNets() || [];
  }

  // Net actuellement sélectionné sur la carte (s'il existe et n'est pas GND)
  if (SIM_ED && typeof SIM_ED.netsSelectionnes === "function") {
    const sels = SIM_ED.netsSelectionnes();
    if (sels && sels.length) {
      const nomSel = sels[0];
      const isGnd = /^(gnd|0v|vss|ground|earth|mass|masse|[adp]?gnd.*)$/i.test(String(nomSel).trim());
      if (!isGnd) {
        if (!rails.includes(nomSel)) rails.unshift(nomSel);
        if (!SIM_PDN.rail || SIM_PDN.rail === "+3V3" || SIM_PDN.rail === "VCC" || SIM_PDN.rail === "+5V" || SIM_PDN.rail === "VDD") {
          SIM_PDN.rail = nomSel;
          simPDNActualiserComposants(true);
        }
      }
    }
  }

  // Si SIM_PDN.rail était resté sur un faux défaut ("+3V3", etc.) alors que la carte a ses propres rails
  const estFauxDefaut = (SIM_PDN.rail === "+3V3" || SIM_PDN.rail === "VCC" || SIM_PDN.rail === "+5V" || SIM_PDN.rail === "VDD");
  if (estFauxDefaut && rails.length > 0 && !rails.includes(SIM_PDN.rail)) {
    SIM_PDN.rail = rails[0];
    simPDNActualiserComposants(true);
  } else if (!SIM_PDN.rail && rails.length > 0) {
    SIM_PDN.rail = rails[0];
    simPDNActualiserComposants(true);
  } else if (SIM_PDN.rail && !rails.includes(SIM_PDN.rail)) {
    rails.unshift(SIM_PDN.rail);
  }

  if (!SIM_PDN.result) {
    simCalculerPDN();
  }

  let optRails = "";
  const autresNets = (tousNets || []).filter(n => !rails.includes(n));
  if (autresNets.length > 0) {
    optRails += '<optgroup label="⚡ Rails d\'alimentation détectés">';
    for (const r of rails) {
      optRails += '<option value="' + esc(r) + '"' + (r === SIM_PDN.rail ? " selected" : "") + '>' + esc(r) + '</option>';
    }
    optRails += '</optgroup>';
    optRails += '<optgroup label="Tous les autres nets de la carte">';
    for (const r of autresNets) {
      optRails += '<option value="' + esc(r) + '"' + (r === SIM_PDN.rail ? " selected" : "") + '>' + esc(r) + '</option>';
    }
    optRails += '</optgroup>';
  } else {
    for (const r of rails) {
      optRails += '<option value="' + esc(r) + '"' + (r === SIM_PDN.rail ? " selected" : "") + '>' + esc(r) + '</option>';
    }
  }

  const zT = SIM_PDN.zTarget || 0.165;
  const zTBadge = "Z_target = " + simPDNFormatZ(zT);

  return '' +
    '<div class="pnl-bar">' +
      '<span class="pnl-lbl">Rail PDN</span>' +
      '<select id="simPDNRail" class="simChamp" style="min-width:130px;font-family:var(--mono);padding:2px 6px">' + optRails + '</select>' +
      '<button class="tb mini" id="simPDNActu" title="Rescanner le schéma/carte pour charger tous les condensateurs connectés à ce rail">⚡ Détecter</button>' +
    '</div>' +
    '<div class="pnl-bar">' +
      '<span class="pnl-lbl">Cible Z</span>' +
      '<span style="font-size:10px;color:var(--txt-dim)">Vdd</span>' +
      simChamp("simPDNVdd", "Tension d'alimentation nominale du rail (en volts)") +
      '<span class="simU">V</span>' +
      '<span style="font-size:10px;color:var(--txt-dim);margin-left:4px">Ondulation admise</span>' +
      simChamp("simPDNRipple", "Ce que la tension a le DROIT de faire, en % de Vdd : une tolérance que tu fixes (5 % en logique courante, moins pour un ADC ou une référence). L'ondulation que la carte FAIT réellement est calculée par l'assistant ΔI, sous la courbe.") +
      '<span class="simU">%</span>' +
      '<span style="font-size:10px;color:var(--txt-dim);margin-left:4px">ΔI</span>' +
      simChamp("simPDNDeltaI", "Saut de courant transitoire maximal, en ampères. Repris automatiquement du plus gros appel de courant de l'assistant ΔI ; le taper ici le fixe à la main.") +
      '<span class="simU">A</span>' +
      '<label style="font-size:10px;color:var(--txt-dim);margin-left:6px;cursor:pointer;display:inline-flex;align-items:center;gap:3px" ' +
        'title="Calculer ΔI à partir de la fiche de la charge (valeurs de datasheet) et vérifier chaque appel de courant par la réponse temporelle du réseau. Décoché : ΔI se saisit à la main, une seule cible.">' +
        '<input type="checkbox" id="simPDNAssistantActif"' + (simPDNAssistantActif() ? ' checked' : '') + '/> Calculer ΔI (assistant)</label>' +
      '<span id="simPDNDeltaIMode" style="font-size:9.5px;margin-left:4px"></span>' +
      '<span style="font-size:10px;color:var(--txt-dim);margin-left:6px">Jugé jusqu\'à</span>' +
      simChamp("simPDNFJuge", "Haut de la bande où |Z| est comparé à la cible, en MHz (100 par défaut). Au-delà, c'est la capacité de la puce et de son boîtier qui fournit le courant : aucun condensateur de la carte n'y descend, et presque toute carte y dépasserait la cible. La courbe reste tracée jusqu'à 1 GHz.") +
      '<span class="simU">MHz</span>' +
      '<span class="push" id="simPDNZTargetBadge" style="font-family:var(--mono);font-size:10.5px;color:#38bdf8;font-weight:600">' + zTBadge + '</span>' +
    '</div>' +
    '<div class="pnl-bar">' +
      '<span class="pnl-lbl">VRM & Plan</span>' +
      '<span style="font-size:10px;color:var(--txt-dim)">R_vrm</span>' +
      simChamp("simPDNRvrm", "Résistance de régulation DC du VRM en mΩ (typiquement 1 à 10 mΩ)") +
      '<span class="simU">mΩ</span>' +
      '<span style="font-size:10px;color:var(--txt-dim);margin-left:4px">f_vrm</span>' +
      simChamp("simPDNFvrm", "Bande passante de la boucle de régulation du VRM en kHz (typiquement 50 à 200 kHz)") +
      '<span class="simU">kHz</span>' +
      '<span style="font-size:10px;color:var(--txt-dim);margin-left:4px">Cavité</span>' +
      simChamp("simPDNPlaneArea", "Surface du plan de cuivre de la cavité en cm²") +
      '<span class="simU">cm²</span>' +
      simChamp("simPDNPlaneD", "Distance diélectrique au plan de référence adjacent en µm") +
      '<span class="simU">µm</span>' +
      '<label style="font-size:10px;color:var(--txt-dim);margin-left:4px;cursor:pointer;display:inline-flex;align-items:center;gap:3px">' +
        '<input type="checkbox" id="simPDNPlaneActif"' + (SIM_PDN.planActif ? " checked" : "") + '/> Plan' +
      '</label>' +
    '</div>' +
    '<div class="pnl-bar">' +
      '<span class="pnl-lbl">Cavité 2D</span>' +
      '<span style="font-size:10px;color:var(--txt-dim)">Dim X (a)</span>' +
      simChamp("simPDNPlaneDimX", "Largeur du plan / carte selon l'axe X (en mm)") +
      '<span class="simU">mm</span>' +
      '<span style="font-size:10px;color:var(--txt-dim);margin-left:4px">Dim Y (b)</span>' +
      simChamp("simPDNPlaneDimY", "Longueur du plan / carte selon l'axe Y (en mm)") +
      '<span class="simU">mm</span>' +
      '<span style="font-size:10px;color:var(--txt-dim);margin-left:4px">ε_r</span>' +
      simChamp("simPDNPlaneEr", "Permittivité diélectrique relative du substrat (ex: 4.3 pour FR4)") +
      '<span style="font-size:10px;color:var(--txt-dim);margin-left:4px">tanδ</span>' +
      simChamp("simPDNPlaneTanD", "Facteur de pertes diélectriques (loss tangent, ex: 0.02)") +
      '<label style="font-size:10px;color:var(--txt-dim);margin-left:6px;cursor:pointer;display:inline-flex;align-items:center;gap:3px" title="Modélisation spatiale 2D des modes stationnaires de cavité">' +
        '<input type="checkbox" id="simPDNCaviteModesActif"' + (SIM_PDN.caviteModesActif ? " checked" : "") + '/> Modes 2D' +
      '</label>' +
    '</div>' +
    '<div class="pnl-bar">' +
      '<span class="pnl-lbl">Point observé</span>' +
      '<span style="font-size:10px;color:var(--txt-dim)">X</span>' +
      simChamp("simPDNPortX", "Abscisse du composant alimenté dont on mesure Z(ω), en mm, dans le repère de la carte (celui qu'affiche l'outil). Détecté : le composant qui a le plus de broches sur le rail. Sert à la cavité de plans ; sans plan, les longueurs de piste sont comptées depuis le composant détecté.") +
      '<span class="simU">mm</span>' +
      '<span style="font-size:10px;color:var(--txt-dim);margin-left:4px">Y</span>' +
      simChamp("simPDNPortY", "Ordonnée du composant alimenté, en mm, dans le repère de la carte (celui qu'affiche l'outil).") +
      '<span class="simU">mm</span>' +
      '<span style="font-size:10px;color:var(--txt-dim);margin-left:4px">Ouverture</span>' +
      simChamp("simPDNPortTaille", "Écartement effectif de la paire de vias qui traverse les deux plans, antipads compris (en mm). Il fixe la convergence de l'inductance d'épandage : un port ponctuel aurait une auto-inductance infinie.") +
      '<span class="simU">mm</span>' +
    '</div>' +
    '<div class="pnl-bar simBarFixe">' +
      '<button class="tb mini on" id="simPDNGo" title="Calculer l\'impédance fréquentielle Z(ω) du PDN">▶ Calculer Z(ω)</button>' +
      '<button class="tb mini" id="simPDNCsv" title="Exporter les résultats en format CSV">.csv</button>' +
      '<button class="tb mini" id="simPDNJson" title="Exporter les résultats en format JSON">.json</button>' +
    '</div>';
}

function simPDNLireChamps() {
  const getNum = (id, def) => {
    const el = simEl(id);
    if (!el) return def;
    const v = simLireNb(el.value);
    return isNaN(v) ? def : v;
  };

  /* Zéro ou moins n'a pas de sens pour ces trois grandeurs (Z cible =
     Vdd·ondulation/ΔI) : la dernière valeur valable est gardée ET réécrite dans
     le champ dès qu'on le quitte — le calcul la remplaçait en silence, le champ
     et le .csv affichant toujours 0. */
  const getPos = (id, def) => {
    const v = getNum(id, def);
    if (v > 0) return v;
    const el = simEl(id);
    if (el && document.activeElement !== el) el.value = simNbLibre(def);
    return def;
  };
  const fJ = getPos("simPDNFJuge", (SIM_PDN.fJugeMax || 1e8) / 1e6);
  SIM_PDN.fJugeMax = Math.min(1e9, Math.max(1e4, fJ * 1e6));
  SIM_PDN.vdd = getPos("simPDNVdd", SIM_PDN.vdd > 0 ? SIM_PDN.vdd : 3.3);
  SIM_PDN.ripplePct = getPos("simPDNRipple", SIM_PDN.ripplePct > 0 ? SIM_PDN.ripplePct : 5.0);
  SIM_PDN.deltaIA = getPos("simPDNDeltaI", SIM_PDN.deltaIA > 0 ? SIM_PDN.deltaIA : 1.0);
  SIM_PDN.rVrmMOhm = getNum("simPDNRvrm", SIM_PDN.rVrmMOhm || 2.0);
  SIM_PDN.fVrmKhz = getNum("simPDNFvrm", SIM_PDN.fVrmKhz || 100.0);
  SIM_PDN.planEpaisseurUm = getNum("simPDNPlaneD", SIM_PDN.planEpaisseurUm || 100.0);
  SIM_PDN.planEr = getNum("simPDNPlaneEr", SIM_PDN.planEr || 4.3);
  SIM_PDN.planTanD = getNum("simPDNPlaneTanD", SIM_PDN.planTanD || 0.02);

  /* Surface et emprise ne sont plus liées : un plan partiel a moins de cuivre
     que sa boîte. Taper une surface plus grande que la boîte agrandit la boîte
     (même rapport) ; réduire la boîte sous la surface ramène la surface. */
  const elArea = simEl("simPDNPlaneArea");
  const boiteCm2 = () => (SIM_PDN.planDimXmm * SIM_PDN.planDimYmm) / 100;
  if (elArea && document.activeElement === elArea) {
    SIM_PDN.planSurfaceCm2 = getNum("simPDNPlaneArea", SIM_PDN.planSurfaceCm2 || boiteCm2());
    if (SIM_PDN.planSurfaceCm2 > boiteCm2()) {
      const ratio = (SIM_PDN.planDimXmm || 50) / (SIM_PDN.planDimYmm || 50);
      const newY = Math.sqrt((SIM_PDN.planSurfaceCm2 * 100) / ratio);
      SIM_PDN.planDimXmm = parseFloat((newY * ratio).toFixed(1));
      SIM_PDN.planDimYmm = parseFloat(newY.toFixed(1));
      const elX = simEl("simPDNPlaneDimX");
      const elY = simEl("simPDNPlaneDimY");
      if (elX) elX.value = SIM_PDN.planDimXmm;
      if (elY) elY.value = SIM_PDN.planDimYmm;
    }
  } else {
    SIM_PDN.planDimXmm = getNum("simPDNPlaneDimX", SIM_PDN.planDimXmm || 50.0);
    SIM_PDN.planDimYmm = getNum("simPDNPlaneDimY", SIM_PDN.planDimYmm || 50.0);
    if (!(SIM_PDN.planSurfaceCm2 > 0) || SIM_PDN.planSurfaceCm2 > boiteCm2()) {
      SIM_PDN.planSurfaceCm2 = parseFloat(boiteCm2().toFixed(2));
      if (elArea) elArea.value = SIM_PDN.planSurfaceCm2.toFixed(1);
    }
  }

  const portX = getNum("simPDNPortX", SIM_PDN.portXmm || 0);
  const portY = getNum("simPDNPortY", SIM_PDN.portYmm || 0);
  // Un point déplacé à la main n'est plus le composant détecté.
  if (portX !== SIM_PDN.portXmm || portY !== SIM_PDN.portYmm) SIM_PDN.portRef = "";
  SIM_PDN.portXmm = portX;
  SIM_PDN.portYmm = portY;
  SIM_PDN.portTailleMm = getNum("simPDNPortTaille", SIM_PDN.portTailleMm || 1.5);

  const chk = simEl("simPDNPlaneActif");
  if (chk) SIM_PDN.planActif = chk.checked;
  const chkCav = simEl("simPDNCaviteModesActif");
  if (chkCav) SIM_PDN.caviteModesActif = chkCav.checked;
}

function simPDNActualiserBadgeTarget() {
  const vdd = Math.max(0.1, parseFloat(SIM_PDN.vdd) || 3.3);
  const ripple = Math.max(0.1, parseFloat(SIM_PDN.ripplePct) || 5.0);
  const deltaI = Math.max(0.01, parseFloat(SIM_PDN.deltaIA) || 1.0);
  const zT = (vdd * (ripple / 100)) / deltaI;
  SIM_PDN.zTarget = zT;
  const badge = simEl("simPDNZTargetBadge");
  if (badge) {
    badge.textContent = "Z_target = " + simPDNFormatZ(zT);
  }
}

// L'état écrit dans les champs du panneau (à l'ouverture, et après chaque détection).
function simPDNEcrireChamps() {
  if (typeof document === "undefined") return;
  const setVal = (id, val) => {
    const el = simEl(id);
    if (el) el.value = val;
  };
  setVal("simPDNVdd", SIM_PDN.vdd);
  setVal("simPDNFJuge", (SIM_PDN.fJugeMax || 1e8) / 1e6);
  setVal("simPDNRipple", SIM_PDN.ripplePct);
  setVal("simPDNDeltaI", SIM_PDN.deltaIA);
  setVal("simPDNRvrm", SIM_PDN.rVrmMOhm);
  setVal("simPDNFvrm", SIM_PDN.fVrmKhz);
  setVal("simPDNPlaneArea", (SIM_PDN.planSurfaceCm2 > 0)
    ? SIM_PDN.planSurfaceCm2
    : parseFloat(((SIM_PDN.planDimXmm * SIM_PDN.planDimYmm) / 100).toFixed(2)));
  setVal("simPDNPlaneD", SIM_PDN.planEpaisseurUm);
  setVal("simPDNPlaneDimX", SIM_PDN.planDimXmm);
  setVal("simPDNPlaneDimY", SIM_PDN.planDimYmm);
  setVal("simPDNPlaneEr", SIM_PDN.planEr);
  setVal("simPDNPlaneTanD", SIM_PDN.planTanD);
  setVal("simPDNPortX", SIM_PDN.portXmm);
  setVal("simPDNPortY", SIM_PDN.portYmm);
  setVal("simPDNPortTaille", SIM_PDN.portTailleMm);
  for (const [id, v] of [["simPDNPlaneActif", SIM_PDN.planActif], ["simPDNCaviteModesActif", SIM_PDN.caviteModesActif]]) {
    const el = simEl(id);
    if (el) el.checked = !!v;
  }
  simPDNActualiserBadgeTarget();
}

function simBrancherPDN() {
  const pose = (id, event, fn) => {
    const el = simEl(id);
    if (el) el[event] = fn;
  };

  simPDNEcrireChamps();

  // Sélecteur de rail
  const selRail = simEl("simPDNRail");
  if (selRail) {
    selRail.onchange = function() {
      SIM_PDN.rail = this.value;
      simPDNActualiserComposants();
      simCalculerPDN();
    };
  }

  // Bouton Actualiser / Détecter
  pose("simPDNActu", "onclick", function() {
    if (SIM_ED && typeof SIM_ED.netsSelectionnes === "function") {
      const sels = SIM_ED.netsSelectionnes();
      if (sels && sels.length) {
        const isGnd = /^(gnd|0v|vss|ground|earth|mass|masse|[adp]?gnd.*)$/i.test(String(sels[0]).trim());
        if (!isGnd) SIM_PDN.rail = sels[0];
      }
    }
    simPDNActualiserComposants(true);
    simCalculerPDN();
    const ctl = simEl("simCtl");
    if (ctl && simCalculable() && simAnalyse() && simAnalyse().corps) {
      ctl.innerHTML = simAnalyse().corps();
      if (simAnalyse().brancher) simAnalyse().brancher();
    }
    simRendre();
  });

  // Calculer
  pose("simPDNGo", "onclick", function() {
    simPDNLireChamps();
    simCalculerPDN();
  });

  // Exports
  pose("simPDNCsv", "onclick", simPDNExportCsv);
  pose("simPDNJson", "onclick", simPDNExportJson);

  // Mises à jour en direct des champs
  for (const id of ["simPDNVdd", "simPDNRipple", "simPDNDeltaI"]) {
    pose(id, "oninput", function() {
      // Taper ΔI le fixe à la main : il ne suit plus l'assistant.
      if (id === "simPDNDeltaI") { SIM_PDN.deltaIManuel = true; simPDNModeDeltaI(); }
      if (id === "simPDNVdd") SIM_PDN.vddNote = "";
      simPDNLireChamps();
      simPDNActualiserBadgeTarget();
    });
  }
  simPDNModeDeltaI();
  const cbAssist = simEl("simPDNAssistantActif");
  if (cbAssist) cbAssist.onchange = function() { simPDNBasculerAssistant(this.checked); simCalculerPDN(); };

  for (const id of ["simPDNFJuge", "simPDNRvrm", "simPDNFvrm", "simPDNPlaneArea", "simPDNPlaneD", "simPDNPlaneDimX", "simPDNPlaneDimY", "simPDNPlaneEr", "simPDNPlaneTanD", "simPDNPortX", "simPDNPortY", "simPDNPortTaille"]) {
    pose(id, "oninput", function() {
      simPDNLireChamps();
    });
  }

  const chkPlan = simEl("simPDNPlaneActif");
  if (chkPlan) {
    chkPlan.onchange = function() {
      SIM_PDN.planActif = this.checked;
      simCalculerPDN();
    };
  }

  const chkCav = simEl("simPDNCaviteModesActif");
  if (chkCav) {
    chkCav.onchange = function() {
      SIM_PDN.caviteModesActif = this.checked;
      simCalculerPDN();
    };
  }
}

function simRendrePDN() {
  if (SIM_PDN.erreur) {
    return '<p class="simErr">' + esc(SIM_PDN.erreur) + '</p>';
  }
  const r = SIM_PDN.result;
  if (!r) {
    return '<p class="simEtat">Sélectionnez un rail d\'alimentation et cliquez sur <b>▶ Calculer Z(ω)</b> pour générer le profil fréquentiel du PDN.</p>';
  }

  let html = '';

  /* LE VERDICT PRINCIPAL : L'ONDULATION ESTIMÉE. Chaque appel de courant donne
     sa crête de tension ; la plus grosse, c'est ce que la tension fera, à comparer à
     ce qu'elle a le droit de faire. La cible unique (ΔI max partout) vient
     ensuite, comme la vérification la plus sévère. */
  const assistant = simPDNAssistantActif();
  if (assistant && !SIM_PDN.evenements) {
    const info = SIM_PDN.chargeInfo || { ref: SIM_PDN.portRef };
    if (!SIM_PDN.fiche) SIM_PDN.fiche = simPDNFicheCharger(info);
    SIM_PDN.evenements = simPDNEvenementsDepuisFiche(SIM_PDN.fiche, info.ref, null);
  }
  const bil = assistant ? simPDNBilanEvenements(r) : { lignes: [] };
  const actives = bil.lignes.filter(l => l.ev.actif !== false && l.dV != null);
  if (actives.length) {
    const pire = actives.reduce((a, l) => (l.dV > a.dV ? l : a), actives[0]);
    const vddE = Math.max(0.1, parseFloat(SIM_PDN.vdd) || 3.3);
    const mV = v => (v * 1e3).toFixed(v < 0.01 ? 1 : 0) + " mV";
    const pct = v => (v / vddE * 100).toFixed(v / vddE < 0.01 ? 2 : 1) + " %";
    const ok = bil.nbOk === bil.nbActifs;
    const fautifs = actives.filter(l => !l.ok).map(l => "« " + l.ev.nom + " »");
    html += '<div style="background:' + (ok ? 'rgba(34,197,94,0.12)' : 'rgba(239,68,68,0.12)') + ';border:1px solid ' + (ok ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.3)') + ';border-radius:5px;padding:8px 12px;margin-bottom:6px;display:flex;align-items:center;gap:8px" id="simPDNVerdictOndulation">' +
      '<span style="font-size:15px;color:' + (ok ? '#22c55e' : '#ef4444') + '">' + (ok ? '✓' : '⚠') + '</span>' +
      '<div style="font-size:11px;color:var(--txt)">' +
        '<b style="color:' + (ok ? '#22c55e' : '#ef4444') + '">ONDULATION ESTIMÉE : ' + mV(pire.dV) + ' (' + pct(pire.dV) + ')</b> pour ' +
        mV(bil.tolV) + ' admis (' + SIM_PDN.ripplePct + ' %). ' +
        (ok ? 'Les ' + bil.nbActifs + ' appels de courant de l\'assistant tiennent ; le plus exigeant est « ' + esc(pire.ev.nom) + ' ».'
            : 'Dépassement par ' + esc(fautifs.join(", ")) + ' : renforcer le découplage là où la courbe culmine sous la fréquence de cet appel.') +
      '</div>' +
    '</div>';
    html += '<p class="simNote" style="margin:0 0 8px">· Vérification la plus sévère (ΔI max ' + +(SIM_PDN.deltaIA * 1e3).toPrecision(3) +
      ' mA jusqu\'à ' + simPDNFormatFreq(r.fJuge || 1e9) + ', Z_target = ' + simPDNFormatZ(r.zTarget) + ') : ' +
      (r.conforme ? 'tenue' : 'Z culmine à ' + simPDNFormatZ(r.zMax) + ' à ' + simPDNFormatFreq(r.fZMax)) + '.</p>';
  } else if (r.conforme) {
    html += '<div style="background:rgba(34,197,94,0.12);border:1px solid rgba(34,197,94,0.3);border-radius:5px;padding:8px 12px;margin-bottom:10px;display:flex;align-items:center;gap:8px">' +
      '<span style="font-size:15px;color:#22c55e">✓</span>' +
      '<div style="font-size:11px;color:var(--txt)">' +
        '<b style="color:#22c55e">PDN CONFORME</b> : Impédance max <b>' + simPDNFormatZ(r.zMax) + '</b> ≤ Cible <b>' + simPDNFormatZ(r.zTarget) + '</b> de 10 kHz à ' + simPDNFormatFreq(r.fJuge || 1e9) + '. ' +
        'Le réseau de découplage maintient la tension dans le gabarit d\'ondulation de ' + SIM_PDN.ripplePct + '%.' +
      '</div>' +
    '</div>';
  } else {
    const depassementPct = (((r.zMax - r.zTarget) / r.zTarget) * 100).toFixed(0);
    html += '<div style="background:rgba(239,68,68,0.12);border:1px solid rgba(239,68,68,0.3);border-radius:5px;padding:8px 12px;margin-bottom:10px;display:flex;align-items:center;gap:8px">' +
      '<span style="font-size:15px;color:#ef4444">⚠</span>' +
      '<div style="font-size:11px;color:var(--txt)">' +
        '<b style="color:#ef4444">DÉPASSEMENT DE L\'IMPÉDANCE CIBLE (+' + depassementPct + '%)</b> : ' +
        (r.auBord
          ? '<b>' + simPDNFormatZ(r.zMax) + '</b> (cible ' + simPDNFormatZ(r.zTarget) + ') au bord de la bande jugée, à <b>' + simPDNFormatFreq(r.fZMax) + '</b>. ' +
            (r.fZMax < 1e5 ? 'C\'est le régulateur qui domine : sa résistance R_vrm dépasse la cible.'
                           : 'Ce n\'est pas une anti-résonance : la courbe monte encore, par l\'inductance jusqu\'aux condensateurs (ESL, vias, pistes).')
          : 'Pic d\'anti-résonance culminant à <b>' + simPDNFormatZ(r.zMax) + '</b> (cible ' + simPDNFormatZ(r.zTarget) + ') à <b>' + simPDNFormatFreq(r.fZMax) + '</b>. ' +
            'Risque d\'ondulation excessive lors des transitoires de courant rapides.') +
      '</div>' +
    '</div>';
  }

  /* Sur quoi repose le calcul : la paire de plans retenue, ou pourquoi il n'y
     en a pas. Sans cette ligne, une courbe calculée sans cavité ressemble à
     une courbe calculée avec. */
  if (r.caviteNote) {
    const sansCavite = r.caviteTrouvee === false;
    html += '<p class="simNote' + (sansCavite ? ' simAlerte' : '') + '" id="simPDNCaviteNote">· ' +
      esc(r.caviteNote) +
      (sansCavite && r.multiport ? ' Le plan a été recoché à la main : la cavité est celle des champs ci-dessus, pas celle de la carte.' : '') +
      '</p>';
  }

  if (SIM_PDN.vddNote) html += '<p class="simNote simAlerte" id="simPDNVddNote">· ' + esc(SIM_PDN.vddNote) + '</p>';
  /* La capacité nominale n'est pas celle qui travaille : dite, jamais corrigée d'office. */
  const nominales = (SIM_PDN.condensateurs || []).filter(c => c.actif !== false && c.prov !== "datasheet" && simEstMonte(c.ref) &&
    !/C0G|NP0|\bG[A-Z]{2}\d{3}5C/i.test([c.mpn, c.val, c.pkg].join(" ")));
  if (nominales.length) html += '<p class="simNote" id="simPDNDcBias">· <b>Capacité sous tension</b> : ' + nominales.length +
    ' condensateur(s) comptés à leur valeur nominale. Un X5R ou un X7R en perd une part sous la tension du rail, parfois plus de la moitié : ' +
    'saisissez la capacité effective de la datasheet dans la colonne C.</p>';

  // Summary row
  html += '<div style="font-size:10.5px;color:var(--txt-dim);display:flex;gap:14px;flex-wrap:wrap;margin-bottom:6px">' +
    '<span>Rail : <b>' + esc(SIM_PDN.rail || "VCC") + '</b></span>' +
    '<span>Impédance cible : <b style="color:#38bdf8">' + simPDNFormatZ(r.zTarget) + '</b></span>' +
    '<span>Impédance max : <b style="color:' + (r.conforme ? '#22c55e' : '#ef4444') + '">' + simPDNFormatZ(r.zMax) + '</b></span>' +
    '<span>' + (r.auBord ? 'Au bord de bande' : 'Fréquence pic') + ' : <b>' + simPDNFormatFreq(r.fZMax) + '</b></span>' +
    '<span>Condensateurs actifs : <b>' + r.capasCount + '</b></span>' +
    (r.cPlaneTotalPf ? '<span>Capacité plan : <b>' + r.cPlaneTotalPf.toFixed(0) + ' pF</b></span>' : '') +
    (r.multiport ? '<span>Point observé : <b>' + (r.portRef ? esc(r.portRef) + ' ' : '') + '(' + r.portXCarte.toFixed(1) + ', ' + r.portYCarte.toFixed(1) + ') mm</b></span>' : '') +
    (r.pistesComptees ? '<span title="Sans plan, chaque condensateur est relié à la charge par sa piste : son inductance et sa résistance sont en série avec lui">Charge : <b>' + esc(r.portRef || "?") + '</b>, pistes comptées</span>' : '') +
    (r.surfaceCm2 ? '<span>Surface en regard : <b>' + r.surfaceCm2.toFixed(1) + ' cm²</b></span>' : '') +
    (r.multiport && r.lEpandPortNh != null ? '<span title="Inductance d\'épandage propre au point observé, somme des modes hors résonance">Épandage : <b>' + r.lEpandPortNh.toFixed(3) + ' nH</b></span>' : '') +
    (r.caviteModes && r.caviteModes.length ? '<span>Mode fond. : <b style="color:#c084fc">' + r.caviteModes[0].modeStr + ' (' + simPDNFormatFreq(r.caviteModes[0].f) + ')</b></span>' : '') +
  '</div>';

  // SVG Chart
  html += simCourbePDN(r);

  // L'assistant ΔI : les appels de courant, chacun vérifié
  html += assistant ? simPDNRendreEvenements(r)
    : '<div id="simPDNEvBloc" style="margin-top:10px;opacity:0.55;border:1px dashed var(--border2);border-radius:4px;padding:6px 10px;font-size:10.5px;color:var(--txt-dim)">' +
        '<b>Assistant ΔI</b> (désactivé) — ΔI est la valeur saisie en haut. Coche <b>« Calculer ΔI (assistant) »</b> pour le ' +
        'déduire de la datasheet de la charge (horloge, consommation, sorties) et vérifier chaque appel de courant.' +
      '</div>';

  // Capacitors Table
  const capas = (SIM_PDN.condensateurs || []).filter(c => simEstMonte(c.ref));
  html += '<div style="margin-top:12px">' +
    '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">' +
      '<span style="font-size:11px;font-weight:600;color:var(--txt)">Condensateurs de découplage du rail (' + capas.length + ')</span>' +
      '<span style="font-size:10px;color:var(--txt-dim)">Cochez/décochez pour simuler l\'effet direct sur Z(ω)</span>' +
    '</div>' +
    '<div style="max-height:260px;overflow-y:auto;border:1px solid var(--border2);border-radius:4px">' +
      '<table class="simTab" style="width:100%">' +
        '<thead><tr>' +
          '<th style="width:28px;text-align:center">Actif</th>' +
          '<th style="text-align:left">Réf</th>' +
          '<th style="text-align:left">Valeur</th>' +
          '<th style="text-align:left">Boîtier</th>' +
          '<th style="text-align:right">C (nF)</th>' +
          '<th style="text-align:right">ESR (mΩ)</th>' +
          '<th style="text-align:right">ESL (nH)</th>' +
          '<th style="text-align:right">L_mount</th>' +
          '<th style="text-align:right" title="Piste entre le condensateur et la charge : longueur et inductance. Comptée seulement sans plan : avec une cavité, c’est l’épandage qui porte ce trajet.">Piste</th>' +
          '<th style="text-align:right">f₀ (SRF)</th>' +
          '<th style="text-align:center">Modèle / Provenance</th>' +
        '</tr></thead><tbody>';

  for (const cp of capas) {
    let provBadge = '<span class="simBadge" style="background:rgba(148,163,184,0.15);color:#94a3b8">Générique</span>';
    if (cp.prov === "spice") {
      provBadge = '<span class="simBadge" style="background:rgba(34,197,94,0.18);color:#4ade80;font-weight:600" title="Modèle réel Murata extrait du sous-circuit SPICE .sub / parasites-murata.json">Murata SPICE</span>';
    } else if (cp.prov === "catalogue") {
      provBadge = '<span class="simBadge" style="background:rgba(59,130,246,0.18);color:#60a5fa" title="Caractéristiques extraites du catalogue de composants">Catalogue</span>';
    } else if (cp.prov === "datasheet") {
      provBadge = '<span class="simBadge" style="background:rgba(236,72,153,0.16);color:#f472b6" title="Parasites relevés dans la datasheet, validés à la main (commun/simulation-datasheet.js)' + (String(cp.mpn || "").trim() ? '' : ' Sans MPN : valable pour cette session seulement.') + '">Datasheet</span>';
    }

    // C, ESR, ESL : modifiables, dans l'unité et les bornes du catalogue (une valeur tapée passe la ligne en « Datasheet »)
    const capChamp = d => '<td class="n"><input class="simChamp simPDNCapChamp" type="text" inputmode="decimal" spellcheck="false" data-id="' + cp.id + '" data-cle="' + d.cle + '"' +
      ' value="' + simDsTexte((cp[d.prop] || 0) / d.f) + '" style="width:52px"' +
      ' title="' + esc(simDsTitre(d) + (String(cp.mpn || "").trim() ? " Vaut pour tous les condensateurs de ce MPN, et revient à chaque détection." : " Sans MPN : valable pour cette session seulement.")) + '"/></td>';
    const lMountTxt = ((cp.lMount || 0) * 1e9).toFixed(2) + " nH";
    const f0Txt = (cp.f0 >= 1000 ? (cp.f0 / 1000).toFixed(2) + " GHz" : (cp.f0 || 0).toFixed(1) + " MHz");

    html += '<tr style="' + (cp.actif === false ? 'opacity:0.4;background:rgba(0,0,0,0.1)' : '') + '">' +
      '<td style="text-align:center"><input type="checkbox" class="simPDNCapToggle" data-id="' + cp.id + '"' + (cp.actif !== false ? ' checked' : '') + ' style="cursor:pointer" /></td>' +
      '<td style="font-weight:600;color:var(--txt)">' + esc(cp.ref) + '</td>' +
      '<td>' + esc(cp.val) + '</td>' +
      '<td style="color:var(--txt-dim)">' + esc(cp.pkg) + '</td>' +
      ["cap_nf", "esr_mohm", "esl_nh"].map(k => capChamp(SIM_DS_CHAMPS_CAPA.find(d => d.cle === k))).join("") +
      '<td class="n" style="color:var(--txt-dim)">' + lMountTxt + '</td>' +
      '<td class="n" style="color:' + (r.multiport ? 'var(--txt-dim);opacity:0.5' : 'var(--txt)') + '"' +
        (cp.pisteSource === "estimee" ? ' title="Pas de chemin de cuivre trouvé jusqu’à la charge : distance à vol d’oiseau"' : '') + '>' +
        (cp.longueurPisteMm != null
          ? cp.longueurPisteMm.toFixed(1) + ' mm · ' + ((cp.lPiste || 0) * 1e9).toFixed(1) + ' nH' + (cp.pisteSource === "estimee" ? ' ≈' : '')
          : '—') + '</td>' +
      '<td class="n" style="color:#38bdf8">' + f0Txt + '</td>' +
      '<td style="text-align:center">' + provBadge + '</td>' +
    '</tr>';
  }

  html += '</tbody></table></div>';
  if (SIM_PDN.capaRefus) html += '<p class="simNote simAlerte" id="simPDNCapRefus">· Rien n\'est changé : ' + esc(SIM_PDN.capaRefus) + '</p>';
  html += simPDNTableParasites();

  // SECTION : RÉSONANCES SPATIALES 2D DE CAVITÉ
  if (r.caviteModes && r.caviteModes.length) {
    const selMode = SIM_PDN.caviteModeSel || (r.caviteModes[0] && r.caviteModes[0].modeStr) || "TM10";
    const curModeObj = r.caviteModes.find(m => m.modeStr === selMode) || r.caviteModes[0];

    html += '<div style="margin-top:16px;border-top:1px solid var(--border2);padding-top:12px">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;flex-wrap:wrap;gap:8px">' +
        '<div>' +
          '<span style="font-size:12px;font-weight:700;color:var(--txt)">Résonances spatiales 2D de cavité (Plans PWR/GND)</span>' +
          '<span style="font-size:10.5px;color:var(--txt-dim);margin-left:8px">Dimensions : <b>' + r.aMm.toFixed(1) + ' × ' + r.bMm.toFixed(1) + ' mm</b> (ε_r = ' + r.er + ', d = ' + r.dUm + ' µm)</span>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap">';

    // Boutons de sélection des modes
    for (const cm of r.caviteModes.slice(0, 8)) {
      const isSel = cm.modeStr === selMode;
      html += '<button class="tb mini simPDNModeBtn' + (isSel ? ' on' : '') + '" data-mode="' + cm.modeStr + '" style="font-family:var(--mono);font-size:10px;padding:2px 6px" title="Mode ' + cm.modeStr + ' à ' + simPDNFormatFreq(cm.f) + ' (Q=' + cm.q.toFixed(1) + ')">' +
        cm.modeStr + ' (' + simPDNFormatFreq(cm.f) + ')' +
      '</button>';
    }

    html += '</div></div>';

    // Fiche résumé du mode sélectionné
    html += '<div style="background:rgba(168,85,247,0.08);border:1px solid rgba(168,85,247,0.25);border-radius:4px;padding:6px 10px;margin-bottom:8px;font-size:10.5px;display:flex;gap:14px;flex-wrap:wrap;align-items:center">' +
      '<span>Mode actif : <b style="color:#c084fc">' + curModeObj.modeStr + '</b></span>' +
      '<span>Fréquence propre : <b>' + simPDNFormatFreq(curModeObj.f) + '</b></span>' +
      '<span>Facteur Q : <b>' + curModeObj.q.toFixed(1) + '</b></span>' +
      '<span>Bande passante : <b>' + simPDNFormatFreq(curModeObj.deltaF) + '</b></span>' +
      '<span>Impédance crête : <b>' + simPDNFormatZ(curModeObj.zPeak) + '</b></span>' +
      '<span>Type : <b>' + esc(curModeObj.type) + '</b></span>' +
      '<span>Ventres : <b>' + esc(curModeObj.ventres) + '</b></span>' +
    '</div>';

    // Cartographie 2D SVG (Heatmap)
    html += simPDNGenererHeatmapCavite(r, selMode);

    // Tableau synthétique de tous les modes calculés
    html += '<div style="margin-top:10px;max-height:180px;overflow-y:auto;border:1px solid var(--border2);border-radius:4px">' +
      '<table class="simTab" style="width:100%">' +
        '<thead><tr>' +
          '<th style="text-align:left">Mode</th>' +
          '<th style="text-align:right">Fréquence f_mn</th>' +
          '<th style="text-align:right">Facteur Q</th>' +
          '<th style="text-align:right">Bande Δf</th>' +
          '<th style="text-align:right">|Z| crête</th>' +
          '<th style="text-align:left">Nature de l\'onde</th>' +
          '<th style="text-align:left">Ventres de tension (Points chauds HF)</th>' +
        '</tr></thead><tbody>';

    for (const cm of r.caviteModes) {
      const isSel = cm.modeStr === selMode;
      html += '<tr style="' + (isSel ? 'background:rgba(168,85,247,0.15);font-weight:600' : '') + '">' +
        '<td style="font-family:var(--mono);color:' + (isSel ? '#c084fc' : 'var(--txt)') + '">' + cm.modeStr + '</td>' +
        '<td class="n" style="font-family:var(--mono)">' + simPDNFormatFreq(cm.f) + '</td>' +
        '<td class="n">' + cm.q.toFixed(1) + '</td>' +
        '<td class="n">' + simPDNFormatFreq(cm.deltaF) + '</td>' +
        '<td class="n" style="color:#ef4444">' + simPDNFormatZ(cm.zPeak) + '</td>' +
        '<td>' + esc(cm.type) + '</td>' +
        '<td style="color:var(--txt-dim);font-size:10px">' + esc(cm.ventres) + '</td>' +
      '</tr>';
    }
    html += '</tbody></table></div>';

    // Guide de conception CEM & PDN pour cavités de plans
    html += '<p class="simNote" style="margin-top:8px">' +
      '· <b>Points chauds aux coins (|V|=100%)</b> : Les modes de cavité possèdent systématiquement des ventres de tension aux 4 coins du plan (cos=1). Pour bloquer le rayonnement électromagnétique de bord de carte (EMI), implanter impérativement des condensateurs HF ou un via stitching périphérique espacé de moins de λ/20.<br>' +
      '· <b>Lignes nodales (V=0)</b> : Tout condensateur situé exactement sur une ligne nodale présente une efficacité d\'amortissement nulle sur ce mode. Une bonne stratégie de découplage panache les emplacements.<br>' +
      '· <b>Règle des 20-H</b> : Réduire le plan d\'alimentation de 20 fois l\'épaisseur diélectrique (20·d) par rapport au plan de masse de référence abaisse le couplage de bord et atténue les modes de cavité élevés.' +
    '</p>';

    html += '</div>';
  }

  // Educational notes
  html += '<p class="simNote" style="margin-top:10px">' +
    '· <b>Impédance cible Z_target</b> : <code>Z_target = (V_dd · Ripple%) / ΔI</code>. En deçà de ce seuil, les appels de courant transitoires ne provoquent pas d\'ondulation hors tolérance.<br>' +
    '· <b>Modèles Murata réels</b> : Les condensateurs utilisent les grandeurs équivalentes réelles extraites des modèles SPICE Murata (séries GCM/GRM). L\'inductance de montage (vias + pastilles) s\'ajoute en série avec l\'ESL intrinsèque.<br>' +
    '· <b>Anti-résonances</b> : Les pics d\'impédance résultent de la résonance parallèle entre l\'inductance résiduelle d\'une capacité de forte valeur et la capacité d\'une valeur plus petite voisine. Pour les atténuer, rapprocher les valeurs nominales (ratio ≤ 5) ou réduire l\'inductance des vias de raccordement.' +
  '</p>';

  html += '</div>';
  return html;
}

/* L'ASSISTANT ΔI, rendu. En haut, la FICHE DE LA CHARGE : des valeurs de
   datasheet, chacune avec l'endroit où la trouver. En dessous, les appels de
   courant que l'outil en déduit, chacun vérifié ; seules les
   charges ajoutées à la main (LED, relais…) se renseignent ligne par ligne.
   Les champs portent `data-cle` (fiche) ou `data-id` / `data-champ`
   (charges) ; simPDNApres les branche. */
/* La table des parasites (/api/lib/parasites, complétée en place dans SIM_PARASITES_MURATA), en lecture seule. */
function simPDNTableParasites() {
  const t = SIM_PARASITES_MURATA || {};
  const nb = (v, k, u) => v == null ? "—" : simDsTexte(Number((v * k).toPrecision(4))) + " " + u;
  const lignes = Object.keys(t).sort().map(k => '<tr><td style="font-family:var(--mono)">' + esc(k) + '</td>' +
    (t[k].l != null ? '<td class="n" colspan="3">L ' + nb(t[k].l, 1e9, "nH") + ', DCR ' + nb(t[k].dcr, 1e3, "mΩ") + '</td>'
                    : '<td class="n">' + nb(t[k].c, 1e9, "nF") + '</td><td class="n">' + nb(t[k].esr, 1e3, "mΩ") + '</td><td class="n">' + nb(t[k].esl, 1e9, "nH") + '</td>') + '</tr>').join("");
  return '<details class="simCarteAPart" id="simPDNParasites"' + (SIM_PDN.parasitesOuvert ? ' open' : '') + '><summary>Parasites par boîtier · ' + Object.keys(t).length + ' références</summary>' +
    '<div style="max-height:260px;overflow-y:auto"><table class="simTab" style="width:100%"><thead><tr><th style="text-align:left">Référence</th>' +
    '<th style="text-align:right">C</th><th style="text-align:right">ESR</th><th style="text-align:right">ESL</th></tr></thead><tbody>' + lignes + '</tbody></table></div></details>';
}

function simPDNRendreEvenements(r) {
  const info = SIM_PDN.chargeInfo || { ref: SIM_PDN.portRef };
  if (!SIM_PDN.fiche) SIM_PDN.fiche = simPDNFicheCharger(info);
  if (!SIM_PDN.evenements) SIM_PDN.evenements = simPDNEvenementsDepuisFiche(SIM_PDN.fiche, info.ref, null);
  const fiche = SIM_PDN.fiche;
  const b = simPDNBilanEvenements(r);
  const fmtI = a => a >= 1 ? a.toFixed(2) + " A" : (a * 1e3).toFixed(a < 0.01 ? 2 : 1) + " mA";
  const fmtV = v => v >= 1 ? v.toFixed(2) + " V" : (v * 1e3).toFixed(v < 0.01 ? 2 : 0) + " mV";
  const champ = (ev, nom, val, larg, titre) =>
    '<input class="simChamp simPDNEv" data-id="' + ev.id + '" data-champ="' + nom + '" value="' +
    esc(String(val)) + '" style="width:' + (larg || 48) + 'px" title="' + esc(titre || "") + '"/>';
  const aVerifier = '<span class="simBadge" style="background:rgba(234,179,8,0.18);color:#facc15" ' +
    'title="Valeur par défaut : à lire dans la datasheet et à saisir.">à vérifier</span>';

  // 1. La fiche de la charge
  const vdd = Math.max(0.1, parseFloat(SIM_PDN.vdd) || 3.3);
  const provenance = fiche.source === "profil" ? "fiche enregistrée dans ton profil"
                   : fiche.source === "bibliothèque" ? "en partie lue dans la bibliothèque" : "valeurs par défaut";
  let h = '<div style="margin-top:12px" id="simPDNEvBloc">' +
    '<div style="font-size:11px;font-weight:600;color:var(--txt);margin-bottom:4px">Fiche de la charge ' +
      '<b style="color:#38bdf8">' + esc(info.ref || "?") + '</b>' +
      (fiche.cle && fiche.cle !== String(info.ref || "").toUpperCase() ? ' <span style="font-weight:400;color:var(--txt-dim)">(' + esc(fiche.cle) + ')</span>' : '') +
      ' <span style="font-weight:400;color:var(--txt-dim)">— ' + provenance +
      '. Recopie les valeurs de sa datasheet : l\'outil en déduit les appels de courant.</span></div>' +
    '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:4px 14px;margin-bottom:8px">';
  for (const c of SIM_PDN_FICHE) {
    h += '<label style="display:flex;align-items:center;gap:5px;font-size:10.5px;color:var(--txt-dim)" title="' + esc(c.ou) + '">' +
      '<span style="flex:1">' + esc(c.lib) + ' <span style="cursor:help;color:#60a5fa">ⓘ</span></span>' +
      '<input class="simChamp simPDNFiche" data-cle="' + c.cle + '" value="' + esc(String(fiche[c.cle])) + '" style="width:58px"/>' +
      '<span class="simU" style="min-width:22px">' + c.unite + '</span>' +
      (fiche.suppose[c.cle] ? aVerifier : '') +
    '</label>';
  }
  h += '</div>';
  if (fiche.vddMinV > 0) {
    const tolComp = (vdd - fiche.vddMinV) / vdd * 100;
    h += '<p class="simNote">· Ta charge fonctionne jusqu\'à <b>' + fiche.vddMinV + ' V</b> : elle tolère une chute de <b>' +
      tolComp.toFixed(0) + ' %</b> sous ' + vdd + ' V. Ta marge est réglée à <b>' + SIM_PDN.ripplePct + ' %</b>' +
      (tolComp > SIM_PDN.ripplePct ? ' : c\'est plus strict que nécessaire pour le fonctionnement, mais un ADC, une référence ' +
        'de tension ou une horloge précise demandent souvent d\'en rester là.' : ' : attention, c\'est plus que ce que la charge supporte.') + '</p>';
  }

  // 2. Les appels de courant qui en découlent
  h += '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;margin:4px 0 6px">' +
      '<span style="font-size:11px;font-weight:600;color:var(--txt)">Appels de courant sur le rail' +
        (b.nbActifs ? ' <span style="font-weight:400;color:' + (b.nbOk === b.nbActifs ? '#22c55e' : '#f97316') + '">(' +
          b.nbOk + ' / ' + b.nbActifs + ' tenus, marge ' + fmtV(b.tolV) + ')</span>' : '') + '</span>' +
      '<span style="display:flex;gap:4px">' +
        '<button class="tb mini" id="simPDNEvAjout" title="Ajouter une charge qui s\'allume d\'un coup : LED, relais, module radio…">+ Charge</button>' +
        (SIM_PDN.deltaIManuel
          ? '<button class="tb mini" id="simPDNEvDeltaI" title="ΔI a été tapé à la main en haut : le remplacer par le plus gros appel de courant calculé ici">ΔI du haut ← ' + fmtI(b.dImax) + '</button>'
          : '<span style="font-size:10px;color:var(--txt-dim)" title="Le champ ΔI du haut reprend automatiquement le plus gros appel de courant">ΔI max ' + fmtI(b.dImax) + ' → reporté en haut</span>') +
      '</span>' +
    '</div>' +
    '<div style="overflow-x:auto;border:1px solid var(--border2);border-radius:4px">' +
    '<table class="simTab" style="width:100%"><thead><tr>' +
      '<th style="width:22px"></th><th style="text-align:left">#</th><th style="text-align:left">Événement</th>' +
      '<th style="text-align:left">Comment il est calculé</th>' +
      '<th style="text-align:right" title="Combien de courant d\'un coup">ΔI</th>' +
      '<th style="text-align:right" title="Jusqu\'où l\'événement monte sur la courbe : f ≈ 0,35 / durée du front, ou la fréquence d\'horloge">Fréquence</th>' +
      '<th style="text-align:right" title="Crête de tension rapportée à ΔI. Un front : réponse temporelle de tout le réseau, anti-résonances comprises. Une horloge : |Z| à sa fréquence, ou à l\'harmonique k divisé par k s\'il est pire.">Z vue</th>' +
      '<th style="text-align:right" title="Crête de la variation de tension : ΔI × Z vue">ΔV crête</th>' +
      '<th style="text-align:center">Verdict</th>' +
    '</tr></thead><tbody>';

  b.lignes.forEach((l, k) => {
    const ev = l.ev, actif = ev.actif !== false;
    let calc = "";
    if (ev.type === "reveil") {
      calc = 'conso actif − veille, établie en ' + (ev.frontNs / 1e3).toPrecision(3) + ' µs' + (ev.iSuppose ? ' ' + aVerifier : '');
    } else if (ev.type === "horloge") {
      calc = 'conso actif, à ' + (ev.fHz / 1e6).toPrecision(4) + ' MHz' + ((ev.iSuppose || ev.fSupposee) ? ' ' + aVerifier : '');
    } else if (ev.type === "gpio") {
      const parFront = ev.cPf * 1e-12 * vdd / (ev.frontNs * 1e-9);
      const borne = ev.iMaxA > 0 && ev.iMaxA < parFront;
      calc = ev.n + ' × ' + ev.cPf + ' pF × ' + vdd + ' V / ' + ev.frontNs + ' ns' +
             (borne ? ' (borné à ' + fmtI(ev.iMaxA) + ' par sortie)' : '') + (ev.nSuppose ? ' ' + aVerifier : '');
    } else {
      calc = champ(ev, "nom", ev.nom, 90, "Nom de la charge") + ' ' +
             champ(ev, "iA_mA", +(ev.iA * 1e3).toPrecision(4), 48, "Courant de la charge une fois allumée, en mA") + ' mA · front ' +
             champ(ev, "frontNs", ev.frontNs, 44, "Durée de l'allumage, en ns (piloté par un GPIO : ≈ 10 ns ; transistor lent : ≈ 1000 ns)") + ' ns' +
             ' <button class="tb mini simPDNEvSuppr" data-id="' + ev.id + '" title="Retirer cette charge">✕</button>';
    }
    const verdict = !actif ? '<span style="color:var(--txt-dim)">—</span>'
      : l.ok ? '<span style="color:#22c55e;font-weight:600">✓ tient</span>'
             : '<span style="color:#ef4444;font-weight:600">✗ ' + (l.dV / b.tolV).toFixed(1) + ' × la marge</span>';
    h += '<tr style="' + (actif ? '' : 'opacity:0.45') + '" title="' + esc(SIM_PDN_EV_TYPES[ev.type] ? SIM_PDN_EV_TYPES[ev.type].aide : "") + '">' +
      '<td style="text-align:center"><input type="checkbox" class="simPDNEvActif" data-id="' + ev.id + '"' + (actif ? ' checked' : '') + '/></td>' +
      '<td style="font-family:var(--mono);color:' + (l.ok ? '#22c55e' : '#f97316') + '">' + (k + 1) + '</td>' +
      '<td style="font-weight:600;color:var(--txt)">' + esc(ev.type === "charge" ? SIM_PDN_EV_TYPES.charge.nom : ev.nom) + '</td>' +
      '<td style="white-space:nowrap;color:var(--txt-dim)">' + calc + '</td>' +
      '<td class="n">' + fmtI(l.dI) + '</td>' +
      '<td class="n">' + simPDNFormatFreq(l.f) + (l.horsBande ? ' <span title="Hors de la bande tracée : Z lue au bord">⚠</span>' : '') + '</td>' +
      '<td class="n">' + simPDNFormatZ(l.zCarte) + '</td>' +
      '<td class="n" style="color:' + (l.ok ? 'var(--txt)' : '#ef4444') + '">' + (l.dV != null ? fmtV(l.dV) : '—') + '</td>' +
      '<td style="text-align:center">' + verdict + '</td>' +
    '</tr>';
  });
  h += '</tbody></table></div>' +
    '<p class="simNote" style="margin-top:6px">· <b>Comment lire</b> : chaque front de courant est appliqué au réseau et sa ' +
    'réponse calculée dans le temps ; la crête ΔV doit rester sous la marge (Vdd × ondulation = ' + fmtV(b.tolV) + '). Un seul ' +
    'appel à la fois : une répétition calée sur une anti-résonance peut faire plus. Les numéros sont reportés sur la courbe. Un appel lent (réveil) se joue ' +
    'sur le régulateur et les gros condensateurs ; un appel rapide (sorties) sur les petits condensateurs au pied du composant.</p>' +
    '</div>';
  return h;
}

/* Lecture d'un champ d'une charge ajoutée, dans son unité d'affichage. */
function simPDNEvLireChamp(ev, champ, texte) {
  if (champ === "nom") { ev.nom = String(texte || "").slice(0, 40) || "Charge"; return; }
  const v = simLireNb(texte);
  if (!isFinite(v) || v < 0) return;
  if (champ === "iA_mA") { ev.iA = v * 1e-3; ev.iSuppose = false; }
  else if (champ === "front_us") ev.frontNs = Math.max(0.1, v * 1e3);
  else if (champ === "f_MHz") { ev.fHz = Math.max(1e3, v * 1e6); ev.fSupposee = false; }
  else if (champ === "frontNs") ev.frontNs = Math.max(0.1, v);
  else if (champ === "n") ev.n = Math.round(v);
  else if (champ === "cPf") ev.cPf = v;
}

/* Un champ de la fiche a changé : on l'enregistre dans le profil (sous la
   référence de la pièce, pour toutes les cartes qui la portent) et on
   redéduit les événements, en gardant cases cochées et charges ajoutées. */
function simPDNFicheModifier(cle, texte) {
  const f = SIM_PDN.fiche;
  if (!f || !SIM_PDN_FICHE.some(c => c.cle === cle)) return false;
  const v = simLireNb(texte);
  if (!isFinite(v) || v < 0) return false;
  f[cle] = v;
  delete f.suppose[cle];
  simPDNFicheSauver(f);
  const info = SIM_PDN.chargeInfo || { ref: SIM_PDN.portRef };
  SIM_PDN.evenements = simPDNEvenementsDepuisFiche(f, info.ref, SIM_PDN.evenements);
  simPDNSynchroDeltaI();
  return true;
}

/* ΔI DU HAUT = LE PLUS GROS APPEL DE COURANT DE L'ASSISTANT. Deux saisies du
   même ΔI — une en haut, une dans l'assistant — se contredisaient : celle du
   haut n'est plus qu'un reflet, sauf si l'utilisateur la tape lui-même. */
/* L'assistant est-il en service ? Le choix est gardé dans le profil
   (section « pdnOptions »), décoché tant que l'utilisateur ne l'a pas coché. */
function simPDNAssistantActif() {
  if (SIM_PDN.assistantActif == null) {
    const o = (typeof profLire === "function") ? profLire("pdnOptions") : null;
    SIM_PDN.assistantActif = !!(o && o.assistant);
  }
  return SIM_PDN.assistantActif;
}
function simPDNBasculerAssistant(actif) {
  SIM_PDN.assistantActif = !!actif;
  if (typeof profEcrire === "function") {
    const o = (typeof profLire === "function" ? profLire("pdnOptions") : null) || {};
    o.assistant = SIM_PDN.assistantActif;
    profEcrire("pdnOptions", o);
  }
  // En le cochant, ΔI repart de l'assistant ; décoché, ΔI redevient une saisie.
  if (SIM_PDN.assistantActif) { SIM_PDN.deltaIManuel = false; simPDNSynchroDeltaI(); }
  simPDNModeDeltaI();
  const cb = (typeof document !== "undefined") ? simEl("simPDNAssistantActif") : null;
  if (cb) cb.checked = SIM_PDN.assistantActif;
}

function simPDNSynchroDeltaI() {
  if (!simPDNAssistantActif() || SIM_PDN.deltaIManuel || !SIM_PDN.evenements) return false;
  const b = simPDNBilanEvenements(null);
  if (!(b.dImax > 0)) return false;
  SIM_PDN.deltaIA = parseFloat(b.dImax.toPrecision(3));
  const vdd = Math.max(0.1, parseFloat(SIM_PDN.vdd) || 3.3);
  const ripple = Math.max(0.1, parseFloat(SIM_PDN.ripplePct) || 5.0);
  SIM_PDN.zTarget = (vdd * (ripple / 100)) / Math.max(0.001, SIM_PDN.deltaIA);
  if (typeof document !== "undefined") {
    const el = simEl("simPDNDeltaI");
    if (el && document.activeElement !== el) el.value = SIM_PDN.deltaIA;
    const badge = simEl("simPDNZTargetBadge");
    if (badge) badge.textContent = "Z_target = " + simPDNFormatZ(SIM_PDN.zTarget);
  }
  simPDNModeDeltaI();
  return true;
}
// L'étiquette qui dit d'où vient ΔI, à côté du champ.
function simPDNModeDeltaI() {
  if (typeof document === "undefined") return;
  const m = simEl("simPDNDeltaIMode");
  if (!m) return;
  if (!simPDNAssistantActif()) { m.innerHTML = ""; return; }
  m.innerHTML = SIM_PDN.deltaIManuel
    ? '<a href="#" id="simPDNDeltaIAuto" style="color:#facc15" title="Reprendre le plus gros appel de courant calculé par l\'assistant">manuel · ↺ assistant</a>'
    : '<span style="color:#22c55e" title="Le plus gros appel de courant de l\'assistant ΔI (sous la courbe)">assistant</span>';
  const a = simEl("simPDNDeltaIAuto");
  if (a) a.onclick = function(e) { e.preventDefault(); SIM_PDN.deltaIManuel = false; simPDNSynchroDeltaI(); simCalculerPDN(); };
}

/* Quand la charge change (autre rail, autre composant), la fiche est relue
   pour cette pièce et la liste repart d'elle ; sinon on garde tout. */
function simPDNPreparerEvenements(info) {
  info = info || {};
  const cleDe = o => String((o && (o.cle || o.ref)) || "").toUpperCase();
  const avant = SIM_PDN.chargeInfo ? cleDe(SIM_PDN.chargeInfo) : null;
  SIM_PDN.chargeInfo = info;
  if (!SIM_PDN.evenements || !SIM_PDN.fiche || cleDe(info) !== avant) {
    SIM_PDN.fiche = simPDNFicheCharger(info);
    SIM_PDN.evenements = simPDNEvenementsDepuisFiche(SIM_PDN.fiche, info.ref, null);
  }
  simPDNSynchroDeltaI();
}

function simPDNApres() {
  // 1. Branchement des cases à cocher des condensateurs
  const box = simEl("simSortie");
  if (box) {
    // L'assistant ΔI : Z ne change pas, seul le bilan est à redessiner.
    const evDe = el => (SIM_PDN.evenements || []).find(e => e.id === parseInt(el.getAttribute("data-id")));
    box.querySelectorAll(".simPDNEv").forEach(inp => {
      inp.onchange = function() {
        const ev = evDe(this);
        if (ev) { simPDNEvLireChamp(ev, this.getAttribute("data-champ"), this.value); simPDNSynchroDeltaI(); simCalculerPDN(); }
      };
    });
    box.querySelectorAll(".simPDNFiche").forEach(inp => {
      inp.onchange = function() {
        if (simPDNFicheModifier(this.getAttribute("data-cle"), this.value)) simCalculerPDN();
      };
    });
    box.querySelectorAll(".simPDNEvActif").forEach(cb => {
      cb.onchange = function() { const ev = evDe(this); if (ev) { ev.actif = this.checked; simPDNSynchroDeltaI(); simCalculerPDN(); } };
    });
    box.querySelectorAll(".simPDNEvSuppr").forEach(bt => {
      bt.onclick = function() {
        const id = parseInt(this.getAttribute("data-id"));
        SIM_PDN.evenements = (SIM_PDN.evenements || []).filter(e => e.id !== id);
        simPDNSynchroDeltaI(); simCalculerPDN();
      };
    });
    const ajout = simEl("simPDNEvAjout");
    if (ajout) ajout.onclick = function() {
      const evs = SIM_PDN.evenements || (SIM_PDN.evenements = []);
      const id = evs.reduce((m, e) => Math.max(m, e.id), 0) + 1;
      evs.push({ id: id, type: "charge", nom: "LED", actif: true, iA: 0.01, frontNs: 10 });
      simPDNSynchroDeltaI(); simCalculerPDN();
    };
    const report = simEl("simPDNEvDeltaI");
    if (report) report.onclick = function() {
      SIM_PDN.deltaIManuel = false;
      simPDNSynchroDeltaI();
      simCalculerPDN();
    };
    box.querySelectorAll(".simPDNCapChamp").forEach(inp => {
      inp.onchange = function() {
        const r = simDsCapaSaisir(parseInt(this.getAttribute("data-id")), this.getAttribute("data-cle"), this.value);
        SIM_PDN.capaRefus = r.ok ? "" : r.motif;
        simRendre();                                  // un refus : la valeur d'avant revient, le motif s'affiche
      };
    });
    const parasites = simEl("simPDNParasites");
    if (parasites) parasites.ontoggle = function() { SIM_PDN.parasitesOuvert = this.open; };
    box.querySelectorAll(".simPDNCapToggle").forEach(cb => {
      cb.onchange = function() {
        const id = parseInt(this.getAttribute("data-id"));
        const cap = (SIM_PDN.condensateurs || []).find(it => it.id === id);
        if (cap) {
          cap.actif = this.checked;
          simCalculerPDN();
        }
      };
    });
  }

  // 2. Curseur dynamique de mesure sur le graphe SVG
  const zone = simEl("simPDNCurZone");
  const cur = simEl("simPDNCurseur");
  const traitX = simEl("simPDNCurTraitX");
  const pt = simEl("simPDNCurPt");
  const lect = simEl("simPDNLecture");

  if (zone && cur && SIM_PDN.result && SIM_PDN.result.freqs && SIM_PDN.result.freqs.length) {
    const freqs = SIM_PDN.result.freqs;
    const zVals = SIM_PDN.result.zPdn;
    const W = 560, H = 250;
    const mg = { g: 58, d: 24, h: 24, b: 32 };
    const logF0 = 4, logF1 = 9;

    let logZMin = -3, logZMax = 2;
    const zHaut = SIM_PDN.result.zMaxCourbe || SIM_PDN.result.zMax;
    if (zHaut > 100) logZMax = Math.ceil(Math.log10(zHaut));
    if (SIM_PDN.result.zTarget > 100) logZMax = Math.max(logZMax, Math.ceil(Math.log10(SIM_PDN.result.zTarget)));
    const minZObs = Math.min(...zVals);
    if (minZObs < 1e-3) logZMin = Math.floor(Math.log10(minZObs));

    const Y = z => mg.h + (H - mg.h - mg.b) * (1 - (Math.log10(Math.max(z, 1e-6)) - logZMin) / (logZMax - logZMin));

    zone.onmousemove = function(e) {
      const rect = zone.getBoundingClientRect();
      const xPixel = e.clientX - rect.left;
      const frac = Math.max(0, Math.min(1, xPixel / rect.width));
      const logF = logF0 + frac * (logF1 - logF0);

      let idx = 0, bestDist = Infinity;
      for (let k = 0; k < freqs.length; k++) {
        const d = Math.abs(Math.log10(freqs[k]) - logF);
        if (d < bestDist) { bestDist = d; idx = k; }
      }
      const fCur = freqs[idx];
      const zCur = zVals[idx];
      const xCoord = mg.g + frac * (W - mg.g - mg.d);
      const yCoord = Y(zCur);

      cur.style.display = "";
      if (traitX) {
        traitX.setAttribute("x1", xCoord.toFixed(1));
        traitX.setAttribute("x2", xCoord.toFixed(1));
      }
      if (pt) {
        pt.setAttribute("cx", xCoord.toFixed(1));
        pt.setAttribute("cy", yCoord.toFixed(1));
      }
      if (lect) {
        lect.classList.add("on");
        const ecart = ((zCur - SIM_PDN.result.zTarget) / SIM_PDN.result.zTarget) * 100;
        const margeHtml = ecart <= 0
          ? '<span style="color:#4ade80">marge +' + Math.abs(ecart).toFixed(1) + '%</span>'
          : '<span style="color:#ef4444">dépassement +' + ecart.toFixed(1) + '%</span>';
        lect.innerHTML = '<b>f = ' + simPDNFormatFreq(fCur) + '</b> · <b>|Z| = ' + simPDNFormatZ(zCur) + '</b> (' + margeHtml + ')';
      }
    };

    zone.onmouseleave = function() {
      cur.style.display = "none";
      if (lect) {
        lect.classList.remove("on");
        lect.textContent = "survolez la courbe pour mesurer f, |Z| et marge vs Z_target";
      }
    };
  }

  // 3. Survol dynamique sur la carte de cavité 2D
  const cavZone = simEl("simPDNCaviteZone");
  const cavCur = simEl("simPDNCaviteCurseur");
  const cavTraitX = simEl("simPDNCavTraitX");
  const cavTraitY = simEl("simPDNCavTraitY");
  const cavPt = simEl("simPDNCavPt");
  const cavLect = simEl("simPDNCaviteLecture");

  if (cavZone && cavCur && SIM_PDN.result && SIM_PDN.result.caviteModes && SIM_PDN.result.caviteModes.length) {
    const W = 560, H = 260;
    const mg = { g: 50, d: 24, h: 22, b: 32 };
    const plotW = W - mg.g - mg.d;
    const plotH = H - mg.h - mg.b;
    const aMm = Math.max(1, parseFloat(SIM_PDN.planDimXmm) || 50.0);
    const bMm = Math.max(1, parseFloat(SIM_PDN.planDimYmm) || 50.0);

    const activeModeStr = SIM_PDN.caviteModeSel || SIM_PDN.result.caviteModes[0].modeStr;
    const activeMode = SIM_PDN.result.caviteModes.find(m => m.modeStr === activeModeStr) || SIM_PDN.result.caviteModes[0];
    const m = activeMode ? activeMode.m : 1;
    const n = activeMode ? activeMode.n : 0;

    cavZone.onmousemove = function(e) {
      const rect = cavZone.getBoundingClientRect();
      const xPixel = e.clientX - rect.left;
      const yPixel = e.clientY - rect.top;
      const xFrac = Math.max(0, Math.min(1, xPixel / rect.width));
      const yFrac = Math.max(0, Math.min(1, yPixel / rect.height));

      const xMm = xFrac * aMm;
      const yMm = yFrac * bMm;
      const vVal = Math.cos(m * Math.PI * xFrac) * Math.cos(n * Math.PI * yFrac);
      const vAbs = Math.abs(vVal);
      const vPct = (vAbs * 100).toFixed(0);

      const xCoord = mg.g + xFrac * plotW;
      const yCoord = mg.h + yFrac * plotH;

      cavCur.style.display = "";
      if (cavTraitX) {
        cavTraitX.setAttribute("x1", xCoord.toFixed(1));
        cavTraitX.setAttribute("x2", xCoord.toFixed(1));
      }
      if (cavTraitY) {
        cavTraitY.setAttribute("y1", yCoord.toFixed(1));
        cavTraitY.setAttribute("y2", yCoord.toFixed(1));
      }
      if (cavPt) {
        cavPt.setAttribute("cx", xCoord.toFixed(1));
        cavPt.setAttribute("cy", yCoord.toFixed(1));
      }
      if (cavLect) {
        cavLect.classList.add("on");
        let qualif = vAbs >= 0.8 ? '<b style="color:#ef4444">Point chaud HF</b>' : (vAbs <= 0.15 ? '<span style="color:#38bdf8">Ligne nodale (V≈0)</span>' : 'Zone intermédiaire');
        cavLect.innerHTML = '<b>X = ' + xMm.toFixed(1) + ' mm, Y = ' + yMm.toFixed(1) + ' mm</b> · |V| = <b>' + vPct + '%</b> (' + qualif + ')';
      }
    };

    cavZone.onmouseleave = function() {
      cavCur.style.display = "none";
      if (cavLect) {
        cavLect.classList.remove("on");
        cavLect.textContent = "survolez le plan pour sonder la tension modale V(x,y)";
      }
    };
  }

  // 4. Boutons de sélection de mode pour la cavité
  if (box) {
    box.querySelectorAll(".simPDNModeBtn").forEach(btn => {
      btn.onclick = function() {
        const mode = this.getAttribute("data-mode");
        if (mode) {
          SIM_PDN.caviteModeSel = mode;
          simRendre();
        }
      };
    });
  }
}

function simPDNOublier() {
  return false;
}

function simPDNCsvTexte() {
  if (!SIM_PDN.result) return null;
  const r = SIM_PDN.result;
  const n = v => (v != null ? String(v).replace(".", ",") : "");
  const lines = [
    "pdn_rail;" + simCsvCell(SIM_PDN.rail || "VCC") + ";vdd_V;" + n(SIM_PDN.vdd) + ";ripple_pct;" + n(SIM_PDN.ripplePct) + ";delta_i_A;" + n(SIM_PDN.deltaIA) + ";z_target_ohm;" + n(r.zTarget) + ";conforme;" + (r.conforme ? "OUI" : "NON") + ";juge_jusqu_a_Hz;" + n(r.fJuge),
    "frequence_Hz;z_pdn_ohm;z_target_ohm;z_vrm_ohm;z_plane_ohm"
  ];
  for (let i = 0; i < r.freqs.length; i++) {
    lines.push([
      n(r.freqs[i].toFixed(1)),
      n(r.zPdn[i].toFixed(6)),
      n(r.zTarget.toFixed(6)),
      n(r.zVrm[i] ? r.zVrm[i].toFixed(6) : ""),
      n(r.zPlane[i] ? r.zPlane[i].toFixed(6) : "")
    ].join(";"));
  }
  lines.push("");
  lines.push("id;ref;valeur;boitier;capacite_F;esr_ohm;esl_H;l_mount_H;f0_MHz;x_mm;y_mm;provenance;actif");
  for (const c of SIM_PDN.condensateurs || []) {
    lines.push([
      c.id, c.ref, c.val, c.pkg, n(c.cap), n(c.esr), n(c.esl), n(c.lMount), n(c.f0), n(c.x), n(c.y), c.prov, c.actif ? 1 : 0
    ].map(simCsvCell).join(";"));   // « 100n;X7R » décalait les colonnes
  }
  if (r.caviteModes && r.caviteModes.length) {
    lines.push("");
    lines.push("cavite_dim_x_mm;" + n(SIM_PDN.planDimXmm) + ";cavite_dim_y_mm;" + n(SIM_PDN.planDimYmm) + ";er;" + n(SIM_PDN.planEr) + ";tand;" + n(SIM_PDN.planTanD) + ";d_um;" + n(SIM_PDN.planEpaisseurUm));
    lines.push("port_x_mm;" + n(r.portXmm) + ";port_y_mm;" + n(r.portYmm) + ";port_ouverture_mm;" + n(r.portTailleMm) + ";epandage_port_nH;" + n(r.lEpandPortNh != null ? r.lEpandPortNh.toFixed(4) : null));
    lines.push("mode_cavite;frequence_MHz;facteur_q;bande_passante_MHz;z_peak_ohm;type_onde;ventres_tension");
    for (const cm of r.caviteModes) {
      lines.push([
        cm.modeStr,
        n((cm.f * 1e-6).toFixed(2)),
        n(cm.q.toFixed(1)),
        n((cm.deltaF * 1e-6).toFixed(2)),
        n(cm.zPeak.toFixed(3)),
        cm.type,
        cm.ventres
      ].join(";"));
    }
  }
  return lines.join("\r\n");
}

function simPDNExportCsv() {
  const t = simPDNCsvTexte();
  if (!t) {
    SIM_PDN.erreur = "Aucun calcul à exporter : lancez d'abord le calcul Z(ω).";
    simRendre();
    return;
  }
  const nom = "pdn-" + (SIM_PDN.rail || "rail").toLowerCase().replace(/[^a-z0-9_-]+/g, "_") + "-z_omega.csv";
  simTelecharger(t, nom, "text/csv;charset=utf-8");
}

function simPDNJsonTexte() {
  if (!SIM_PDN.result) return null;
  const obj = {
    rail: SIM_PDN.rail,
    config: {
      vdd: SIM_PDN.vdd,
      ripplePct: SIM_PDN.ripplePct,
      deltaIA: SIM_PDN.deltaIA,
      zTarget: SIM_PDN.zTarget,
      rVrmMOhm: SIM_PDN.rVrmMOhm,
      fVrmKhz: SIM_PDN.fVrmKhz,
      planSurfaceCm2: SIM_PDN.planSurfaceCm2,
      planDimXmm: SIM_PDN.planDimXmm,
      planDimYmm: SIM_PDN.planDimYmm,
      portXmm: SIM_PDN.portXmm,
      portYmm: SIM_PDN.portYmm,
      portTailleMm: SIM_PDN.portTailleMm,
      planEpaisseurUm: SIM_PDN.planEpaisseurUm,
      planEr: SIM_PDN.planEr,
      planTanD: SIM_PDN.planTanD,
      planActif: SIM_PDN.planActif,
      caviteModesActif: SIM_PDN.caviteModesActif,
      evenements: SIM_PDN.evenements,
      ficheCharge: SIM_PDN.fiche
    },
    condensateurs: SIM_PDN.condensateurs,
    result: {
      conforme: SIM_PDN.result.conforme,
      zTarget: SIM_PDN.result.zTarget,
      zMax: SIM_PDN.result.zMax,
      fJuge: SIM_PDN.result.fJuge,
      fZMax: SIM_PDN.result.fZMax,
      antiresonances: SIM_PDN.result.antiresonances,
      freqs: SIM_PDN.result.freqs,
      zPdn: SIM_PDN.result.zPdn,
      zVrm: SIM_PDN.result.zVrm,
      zPlane: SIM_PDN.result.zPlane,
      caviteModes: SIM_PDN.result.caviteModes,
      aMm: SIM_PDN.result.aMm,
      bMm: SIM_PDN.result.bMm,
      er: SIM_PDN.result.er,
      tanD: SIM_PDN.result.tanD,
      dUm: SIM_PDN.result.dUm
    }
  };
  return JSON.stringify(obj, null, 2);
}

function simPDNExportJson() {
  const t = simPDNJsonTexte();
  if (!t) {
    SIM_PDN.erreur = "Aucun calcul à exporter : lancez d'abord le calcul Z(ω).";
    simRendre();
    return;
  }
  const nom = "pdn-" + (SIM_PDN.rail || "rail").toLowerCase().replace(/[^a-z0-9_-]+/g, "_") + "-z_omega.json";
  simTelecharger(t, nom, "application/json");
}
