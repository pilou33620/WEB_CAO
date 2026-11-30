"use strict";
/* ==========================================================================
   Éditeur PCB — noyau
   État, couches, repères, empreintes génériques, nets et classes, contour.
   ========================================================================== */
/* ==========================================================================
   Éditeur PCB — reprend le style et les conventions de l'éditeur schématique.
   Unité monde : le millimètre. S.scale = pixels par millimètre.
   ========================================================================== */
const C_BG      = "#141416";
const C_GRID    = "#232529";
const C_GRIDMAJ = "#32353c";
/* La grille se reprend sur la carte : le substrat y est plus clair que le
   fond, ses lignes le sont donc d'autant, sinon elle s'y efface. */
const C_GRID_S  = "#26302d";
const C_GRIDMAJ_S = "#35423e";
const C_SUB     = "#182120";        // substrat de la carte
const C_EDGE    = "#e6e8ec";        // contour de carte
const C_SILK_T  = "#eef1f5";
const C_SILK_B  = "#7e8794";
/* Couches de dessin : [clé, nom, couche KiCad, couleur]. Seule la sérigraphie
   part au Gerber ; Fab, Courtyard et les couches utilisateur documentent,
   comme chez KiCad qui ne les trace pas d'office. Suffixe T/B = face. */
const DRW_COUCHES=[["silkT","Sérigraphie dessus","F.SilkS",C_SILK_T],["silkB","Sérigraphie dessous","B.SilkS",C_SILK_B],
  ["fabT","Fab dessus","F.Fab","#c8b06a"],["fabB","Fab dessous","B.Fab","#8c7a48"],
  ["crtT","Courtyard dessus","F.CrtYd","#e46ad6"],["crtB","Courtyard dessous","B.CrtYd","#9c4a92"],
  ["dwgs","Dessins utilisateur","Dwgs.User","#b4bcc8"],["cmts","Commentaires","Cmts.User","#6fa8e0"],
  ["user","Utilisateur","User.1","#9ccf86"],
  /* couches mécaniques libres (50-couches.js) : leur nom se change, elles partent
     au Gerber (.GM2 à .GM9) quand elles portent un dessin */
  ["mec1","Mécanique 1","User.2","#d9a066"],["mec2","Mécanique 2","User.3","#66c2d9"],
  ["mec3","Mécanique 3","User.4","#c58fd9"],["mec4","Mécanique 4","User.5","#a3d966"],
  ["mec5","Mécanique 5","User.6","#d96680"],["mec6","Mécanique 6","User.7","#66d9a6"],
  ["mec7","Mécanique 7","User.8","#d9cf66"],["mec8","Mécanique 8","User.9","#8fa3d9"]];
const DRW_COUL=Object.fromEntries(DRW_COUCHES.map(c=>[c[0],c[3]]));
const drwFace=l=>/^(silk|fab|crt)[TB]$/.test(l)?(l.endsWith("B")?1:0):-1;   // -1 : sans face
const drwAutreFace=l=>drwFace(l)<0?l:l.slice(0,-1)+(drwFace(l)?"T":"B");
const C_THRU    = "#f2c744";        // pastille traversante : toutes couches
const C_DRILL   = "#0c0d0f";
const C_SEL     = "#8af0ff";
const C_RATS    = "#5d6773";
const C_ERR     = "#e8443a";
const INNER_PAL = ["#5bd6a0","#c98cf0","#f2a03d","#b5d334","#f070b0","#8fa0ff",
                   "#4fc3c8","#e0c050","#a07cf0","#7fd36b","#ff8a65","#64b5f6"];
/* Jusqu'à 32 couches de cuivre, nombre impair compris : c'est ce que
   produisent les fabricants de cartes HDI et de fonds de panier, et c'est ce
   qu'une carte IPC-2581 peut déclarer. */
const CU_MAX = 32;

const PWR_RE = /^(gnd|agnd|dgnd|pgnd|masse|0v|vcc|vdd|vee|vss|\+?\d+v\d*|v\+|v-)$/i;

/* ---------- helpers courts ---------- */
const $ = id => document.getElementById(id);
const clamp = (v,a,b) => v<a?a:(v>b?b:v);
const r1 = v => Math.round(v*10)/10;
const r2 = v => Math.round(v*100)/100;
const r3 = v => Math.round(v*1000)/1000;
/* le cuivre se compte en dizaines de micromètres : trois décimales de
   millimètre ne suffisent pas à écrire 17,5 µm sans le déformer */
const r4 = v => Math.round(v*10000)/10000;
const fmt = (v,n) => Number(v).toFixed(n==null?2:n);
/* UNITÉ D'AFFICHAGE : le modèle reste en millimètres ; seuls la barre d'état,
   la mesure et la saisie de coordonnées parlent en mil quand on bascule (Q). */
const MIL = 0.0254;
const uAff = v => S.unite==="mil"?v/MIL:v;
const uLue = v => S.unite==="mil"?v*MIL:v;
const uNom = () => S.unite==="mil"?"mil":"mm";
const fmtU = v => S.unite==="mil"?fmt(v/MIL,1):fmt(v,2);
function dist(x1,y1,x2,y2){return Math.hypot(x2-x1,y2-y1);}
/* ---------- les huit sens du tracé ----------
   Un segment qui ne tombe pas sur un multiple de 45° est un **angle bâtard**
   (*off-angle track*) : il casse l'optimisation des Gerber, et certains
   fabricants le refusent au contrôle d'entrée. `angleOff` en donne l'écart au
   plus proche des huit sens, en radians ; la tolérance est serrée, l'arrondi au
   micron d'un vrai 45° restant mille fois en dessous. Un trajet nul n'a pas
   d'angle : son écart est nul. */
const ANG_TOL=0.1*Math.PI/180;                 // 0,1°
const DIR8=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]]
  .map(d=>{const n=Math.hypot(d[0],d[1]);return {x:d[0]/n,y:d[1]/n};});
function angleOff(dx,dy){
  if(Math.abs(dx)<1e-12&&Math.abs(dy)<1e-12)return 0;
  const a=Math.atan2(dy,dx), q=Math.PI/4;
  return Math.abs(a-Math.round(a/q)*q);
}
function angleOk(dx,dy){return angleOff(dx,dy)<=ANG_TOL;}
/* l'angle du segment tel qu'on le lit, entre 0 et 180° */
function angleDeg(dx,dy){
  let a=Math.atan2(dy,dx)*180/Math.PI;
  if(a<0)a+=180;
  return a>=180-1e-9?0:a;
}
/* distance d'un point au segment [a,b] */
function segDist(px,py,x1,y1,x2,y2){
  const dx=x2-x1, dy=y2-y1, l2=dx*dx+dy*dy;
  if(l2<1e-12)return dist(px,py,x1,y1);
  let t=((px-x1)*dx+(py-y1)*dy)/l2;
  t=clamp(t,0,1);
  return dist(px,py,x1+t*dx,y1+t*dy);
}

/* ==========================================================================
   Pistes circulaires
   --------------------------------------------------------------------------
   Une piste droite porte deux bouts ; une piste courbe porte les mêmes deux
   bouts, plus l'angle qu'elle balaie entre eux — `t.ca`, en radians, signé.
   Absent ou nul, la piste est droite et rien ne change : tout ce qui suit
   retombe alors exactement sur `dist`, `segDist` et un `lineTo`.

   Pourquoi l'angle balayé plutôt qu'un centre et un rayon enregistrés à part :
   les bouts restent les bouts. La connectivité les compare au micron, un coude
   tiré à la souris les réécrit, le .json les relit — aucun de ces codes n'a à
   savoir que la piste est courbe. Un centre rangé à côté, lui, aurait dérivé
   au premier sommet déplacé, et l'arc ne serait plus passé par ses propres
   bouts : du cuivre qui ne touche plus ce qu'il relie.

   Le signe suit le sens des angles du canevas, où l'axe Y descend : positif,
   l'arc tourne dans le sens des aiguilles d'une montre à l'écran ; négatif,
   dans l'autre. Un tour complet n'a pas de corde — deux bouts confondus ne
   sont plus une piste — : `normTrack` borne l'angle juste en deçà, et une
   boucle fermée s'écrit en deux demi-tours, comme partout ailleurs.

   Ce que ça sert : une antenne NFC ronde, une boucle d'accord, un coude
   adouci. C'est toujours la même chose — quelques arcs bout à bout, chacun
   rangé comme une piste de plus, avec sa couche, sa largeur et son net. Le
   routeur ne trace que du 45° ; en règle d'angle « arrondi », il pose au dépôt
   un arc tangent à chaque coude (`mitreAt`). Les autres arcs arrivent d'un
   fichier, et l'éditeur doit savoir les montrer, les mesurer, les contrôler
   et les sortir en Gerber sans les redresser au passage. */
const ARC_MIN=1e-4;              // en deçà, l'arc ne se distingue plus de sa corde
const ARC_MAX=r4(2*Math.PI-1e-3);// un tour complet n'a pas de corde ; arrondi
                                 // comme l'angle enregistré, pour qu'un angle
                                 // borné reste sous sa propre borne
const ARC_SAG=0.005;             // flèche tolérée d'une corde de découpe, en mm
function isArc(t){return !!(t&&Number.isFinite(t.ca)&&Math.abs(t.ca)>ARC_MIN);}
/* Centre, rayon et angles de l'arc, ou null si la piste est droite. Tout se
   déduit de la corde et de l'angle : le centre est sur la médiatrice, à la
   distance que donne la moitié de l'angle — un demi-tour l'amène pile au
   milieu de la corde, un angle rasant l'envoie au loin. */
function arcOf(t){
  if(!isArc(t))return null;
  const dx=t.x2-t.x1, dy=t.y2-t.y1, d=Math.hypot(dx,dy);
  if(d<1e-9)return null;
  const h=t.ca/2, s=Math.sin(h);
  if(Math.abs(s)<1e-9)return null;
  const r=Math.abs(d/(2*s)), k=(d/2)/Math.tan(h);
  const cx=(t.x1+t.x2)/2-(dy/d)*k, cy=(t.y1+t.y2)/2+(dx/d)*k;
  const a1=Math.atan2(t.y1-cy,t.x1-cx);
  return {cx,cy,r,a1,a2:a1+t.ca,ca:t.ca};
}
/* L'angle `a`, vu du centre, ramené à ce qu'il a parcouru du balayage depuis
   le premier bout : 0 au départ, |ca| à l'arrivée, davantage s'il tombe dans
   le secteur que l'arc ne couvre pas. */
function arcSweep(A,a){
  const d=(a-A.a1)*(A.ca<0?-1:1);
  return ((d%(2*Math.PI))+2*Math.PI)%(2*Math.PI);
}
function arcOn(A,a){return arcSweep(A,a)<=Math.abs(A.ca);}
/* UN TRAIT DE DESSIN peut être un arc, comme une piste : même corde, même
   angle balayé `ca` (`arcOf` le lit). `drwTrait` le met dans le chemin d'un
   canevas, `drwPoints` le rend en cordes de 3° au plus pour le Gerber, le DRC
   et la sélection, `drwBBox` en donne la boîte, renflement compris. */
const drwArc=d=>!!d&&d.shape!=="rect"&&d.shape!=="text"&&d.shape!=="poly"&&isArc(d);
function drwTrait(c,d){
  c.moveTo(d.x1,d.y1);
  const A=drwArc(d)?arcOf(d):null;
  if(A)c.arc(A.cx,A.cy,A.r,A.a1,A.a2,A.ca<0);else c.lineTo(d.x2,d.y2);
}
function drwPoints(d){
  const A=drwArc(d)?arcOf(d):null;
  if(!A)return [{x:d.x1,y:d.y1},{x:d.x2,y:d.y2}];
  const n=Math.max(2,Math.ceil(Math.abs(A.ca)/(Math.PI/60))), out=[];
  for(let k=0;k<=n;k++){const a=A.a1+A.ca*k/n;out.push({x:A.cx+A.r*Math.cos(a),y:A.cy+A.r*Math.sin(a)});}
  out[0]={x:d.x1,y:d.y1};out[n]={x:d.x2,y:d.y2};
  return out;
}
function drwBBox(d){
  if(!drwArc(d))return {x1:Math.min(d.x1,d.x2),y1:Math.min(d.y1,d.y2),x2:Math.max(d.x1,d.x2),y2:Math.max(d.y1,d.y2)};
  return polyBBox(drwPoints(d));
}
/* Longueur de cuivre : la corde pour une droite, le rayon fois l'angle pour un
   arc. C'est cette longueur-là que réclament la ligne de transmission et le
   tableau des nets — mesurer la corde raccourcirait un demi-tour d'un tiers. */
function trkLen(t){
  const A=arcOf(t);
  return A?A.r*Math.abs(A.ca):dist(t.x1,t.y1,t.x2,t.y2);
}
/* Le point à la fraction `u` du parcours, sur l'axe de la piste. */
function trkAt(t,u){
  const A=arcOf(t);
  if(!A)return {x:t.x1+(t.x2-t.x1)*u, y:t.y1+(t.y2-t.y1)*u};
  const a=A.a1+A.ca*u;
  return {x:A.cx+A.r*Math.cos(a), y:A.cy+A.r*Math.sin(a)};
}
/* Le milieu — celui qui pointe un défaut, celui qui interroge la zone sous la
   piste. Pris sur l'axe et non sur la corde : le milieu d'un demi-tour est au
   sommet du ventre, pas au centre du cercle, où il n'y a pas de cuivre. */
function trkMid(t){return trkAt(t,0.5);}
/* Distance d'un point à l'axe de la piste. Hors du balayage, c'est le bout le
   plus proche qui compte : le cuivre s'arrête là, il ne fait pas le tour. */
function trkDist(px_,py_,t){
  const A=arcOf(t);
  if(!A)return segDist(px_,py_,t.x1,t.y1,t.x2,t.y2);
  if(arcOn(A,Math.atan2(py_-A.cy,px_-A.cx)))
    return Math.abs(Math.hypot(px_-A.cx,py_-A.cy)-A.r);
  return Math.min(dist(px_,py_,t.x1,t.y1),dist(px_,py_,t.x2,t.y2));
}
/* Boîte de l'axe. Le ventre de l'arc sort de la boîte de sa corde : les points
   cardinaux qui tombent dans le balayage la repoussent. Sans eux, l'index
   spatial rangerait la piste dans des cases qu'elle ne traverse pas — et le
   contrôle d'isolation manquerait ce qu'elle frôle. */
function trkBBox(t){
  const b={x1:Math.min(t.x1,t.x2), y1:Math.min(t.y1,t.y2),
           x2:Math.max(t.x1,t.x2), y2:Math.max(t.y1,t.y2)};
  const A=arcOf(t);
  if(!A)return b;
  for(let q=0;q<4;q++){
    const a=q*Math.PI/2;
    if(!arcOn(A,a))continue;
    const x=A.cx+A.r*Math.cos(a), y=A.cy+A.r*Math.sin(a);
    b.x1=Math.min(b.x1,x);b.y1=Math.min(b.y1,y);
    b.x2=Math.max(b.x2,x);b.y2=Math.max(b.y2,y);
  }
  return b;
}
/* L'arc en cordes, pour tout ce qui ne sait mesurer que des segments : le
   modèle du monde du routeur, donc le contrôle d'isolation avec lui. Le pas
   est celui qui garde la corde à moins d'une flèche de l'arc — au-delà, le
   contrôle jugerait un cuivre qui n'est pas là. Une piste droite rend son
   unique segment : les appelants n'ont pas deux chemins à tenir. */
function trkSegs(t,sag){
  const A=arcOf(t);
  if(!A)return [{x1:t.x1,y1:t.y1,x2:t.x2,y2:t.y2}];
  const f=Math.min(A.r,sag>0?sag:ARC_SAG);
  const step=2*Math.acos(clamp(1-f/A.r,-1,1));
  const n=clamp(Math.ceil(Math.abs(A.ca)/Math.max(step,1e-3)),1,512);
  const out=[];
  let ax=t.x1, ay=t.y1;
  for(let i=1;i<=n;i++){
    const p=i===n?{x:t.x2,y:t.y2}:trkAt(t,i/n);
    out.push({x1:ax,y1:ay,x2:p.x,y2:p.y});
    ax=p.x;ay=p.y;
  }
  return out;
}
/* L'axe de la piste posé dans le chemin courant, arc compris. Le drapeau du
   canevas se lit à l'envers du signe : ses angles croissent dans le sens des
   aiguilles d'une montre, l'axe Y descendant. */
function trkPath(c,t){
  const A=arcOf(t);
  c.moveTo(t.x1,t.y1);
  if(A)c.arc(A.cx,A.cy,A.r,A.a1,A.a2,t.ca<0);
  else c.lineTo(t.x2,t.y2);
}

/* ==========================================================================
   Couches
   ========================================================================== */
function cuId(i,n){return i===0?"L1_Top":(i===n-1?"L"+n+"_Bottom":"L"+(i+1)+"_Inner");}
function cuLabel(i,n){return i===0?"Top":(i===n-1?"Bottom":"Inner "+i);}
function cuColor(i,n){
  if(i===0)return "#e8443a";
  if(i===n-1)return "#3fa0ea";
  return INNER_PAL[(i-1)%INNER_PAL.length];
}

/* ==========================================================================
   Rôle d'une couche de cuivre
   `plane` reste la vérité pour tout ce qui fabrique du cuivre — zone pleine
   carte, DRC, Gerber. Le rôle en est la lecture humaine, et il en dit plus :
   un plan de masse et un plan d'alimentation se ressemblent pour le graveur,
   pas pour celui qui lit l'empilage. setLayerRole() garde les deux d'accord ;
   c'est par là que passent le panneau d'empilage et le menu « Zone cuivre ».
   ========================================================================== */
const CU_ROLES={signal:"Signal",mixed:"Mixte (signal + cuivre)",
                gnd:"GND (Plan de masse)",pwr:"PWR (Plan d'alimentation)",shield:"Blindage"};
const CU_ROLE_SHORT={signal:"Signal",mixed:"Mixte",gnd:"GND",
                     pwr:"PWR",shield:"Blindage"};
const GND_RE=/^(gnd|agnd|dgnd|pgnd|masse|0v|vss|vee)$/i;
/* les trois rôles qui entretiennent une zone pleine carte */
function rolePlane(r){return r==="gnd"||r==="pwr"||r==="shield";}
/* rôle déduit de l'ancien couple (plane, net) : c'est ce que voient les
   fichiers écrits avant que le rôle existe */
function roleFromPlane(plane,net){
  if(!plane)return "signal";
  return GND_RE.test(String(net||"").replace(/\s/g,""))?"gnd":"pwr";
}
/* Un rôle qui contredit le cuivre réellement posé ne veut rien dire : `plane`
   tranche, comme partout ailleurs. Cette règle sert à l'affichage, à la
   reconstruction de l'empilage et à la lecture d'un document. */
function coherentRole(role,plane,net){
  const r=CU_ROLES[role]?role:null;
  return (r&&rolePlane(r)===!!plane)?r:roleFromPlane(!!plane,net);
}
function layerRole(i){
  const L=S.cuL[i];
  return L?coherentRole(L.role,L.plane,L.net):"signal";
}
function roleLabel(i){
  const r=layerRole(i), L=S.cuL[i]||{};
  return CU_ROLE_SHORT[r]+(rolePlane(r)&&L.net?" "+L.net:"");
}
/* net proposé d'office à un plan : la masse pour un plan de masse ou un
   blindage, la première alimentation trouvée sinon */
function roleNet(role){
  const nets=netTable();
  if(role==="pwr"){
    const p=nets.find(n=>isPower(n.name)&&!GND_RE.test(n.name));
    return p?p.name:"";
  }
  const g=nets.find(n=>GND_RE.test(n.name));
  return g?g.name:"GND";
}
function setLayerRole(i,role,net){
  const L=S.cuL[i];
  if(!L||!CU_ROLES[role])return false;
  L.role=role;
  L.plane=rolePlane(role);
  if(L.plane){
    if(net!==undefined)L.net=net||"";
    if(!L.net)L.net=roleNet(role);
  }else L.net="";
  syncAutoZones();
  return true;
}

/* ==========================================================================
   Ce que la pile impose au perçage
   Un trou métallisé doit être plaqué sur toute sa longueur : le rapport entre
   cette longueur et son diamètre décide de la faisabilité. Et un via qui ne
   traverse pas la carte doit tomber dans ce qu'un pressage sait faire.
   ========================================================================== */
/* Les deux seuils du rapport d'aspect, en usage courant : au-delà de 8 : 1 la
   métallisation du trou se paie, au-delà de 10 : 1 peu de fabricants suivent.
   Ce sont des VALEURS D'USINE et non des vérités : un fabricant qui annonce du
   12 : 1 existe, et une série bon marché peut vouloir se tenir à 6 : 1. D'où
   les deux réglages du document, qui prennent le pas quand ils sont écrits. */
const ASPECT_WARN=8, ASPECT_MAX=10;
function aspWarn(){
  const v=+S.rule.aspWarn;
  return Number.isFinite(v)&&v>0?v:ASPECT_WARN;
}
function aspMax(){
  const v=+S.rule.aspMax;
  return Number.isFinite(v)&&v>0?Math.max(v,aspWarn()):ASPECT_MAX;
}
function aspectOf(len,d){return d>0?len/d:0;}
/* Une carte pressée en une seule fois ne sait percer, hors traversant, que :
     - un via enterré dans une âme, percé et métallisé avant pressage ;
     - un via borgne qui ne franchit que le diélectrique extérieur, au laser.
   Tout le reste suppose un laminage séquentiel : c'est faisable, mais c'est un
   autre prix et il faut le dire plutôt que de le découvrir sur le devis. */
function viaBuild(a,b){
  if(b<a){const k=a;a=b;b=k;}
  const n=S.cu;
  if(a<=0&&b>=n-1)return {kind:"through",ok:true,why:"traversant"};
  const P=pressList();
  if(P.length)return viaBuildSeq(a,b,P);
  if(a===0||b===n-1){
    const outer=(a===0)?0:n-2;            // diélectrique extérieur franchi
    const depth=(a===0)?b:(n-1-a);
    const k=diAt(outer).k;
    if(depth>1)
      return {kind:"blind",ok:false,
              why:"borgne sur "+depth+" diélectriques : il faut un laminage séquentiel"};
    if(k==="core")
      return {kind:"blind",ok:false,
              why:"borgne à travers une âme : perçage à profondeur contrôlée, "+
                  "pas de micro-via laser"};
    return {kind:"blind",ok:true,
            why:"borgne dans le "+DI_KIND[k].toLowerCase()+" extérieur, au laser"};
  }
  if(b===a+1&&diAt(a).k==="core")
    return {kind:"buried",ok:true,
            why:"enterré dans le diélectrique "+(a+1)+", percé avant pressage"};
  if(b===a+1)
    return {kind:"buried",ok:false,
            why:"enterré de part et d'autre d'un "+DI_KIND[diAt(a).k].toLowerCase()+
                " : sans âme entre les deux couches, il faut un laminage séquentiel"};
  return {kind:"buried",ok:false,
          why:"enterré sur "+(b-a)+" diélectriques : un seul pressage n'y suffit pas"};
}
/* ---------- laminage séquentiel ----------
   `S.stack.press` = [{a,b}, …], facultatif : les plages de cuivres (indices,
   bornes comprises) pressées ensemble avant la suite, de l'intérieur vers
   l'extérieur. Chaque âme est un sous-ensemble déjà pressé et la carte entière
   le dernier pressage : ni l'une ni l'autre ne s'écrit. Le bord d'une plage ne
   coupe pas une âme, et deux plages s'emboîtent ou s'ignorent, jamais ne se
   croisent. Absente, `viaBuild` garde la règle d'un pressage unique. */
function pressNorm(src,cu,di){
  const out=[], core=i=>!!(di&&di[i]&&di[i].k==="core");
  const num=v=>(typeof v==="number"||(typeof v==="string"&&v!==""))?+v:NaN;
  for(const o of (Array.isArray(src)?src:[]).slice(0,32)){
    if(!o||typeof o!=="object")continue;
    const a=num(o.a), b=num(o.b);
    if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b>cu-1||a>=b)continue;
    if(a===0&&b===cu-1)continue;                       // la carte entière : implicite
    if((a>0&&core(a-1))||(b<cu-1&&core(b)))continue;   // couperait une âme
    if(b===a+1&&core(a))continue;                      // une âme seule : déjà pressée, pas un pressage de plus
    const croise=p=>p.a<=b&&a<=p.b&&!(p.a<=a&&b<=p.b)&&!(a<=p.a&&p.b<=b);
    if(out.some(p=>(p.a===a&&p.b===b)||croise(p)))continue;
    out.push({a,b});
  }
  return out.sort((p,q)=>(p.b-p.a)-(q.b-q.a)||p.a-q.a);
}
/* les pressages déclarés, relus contre l'empilage du moment : une âme posée
   depuis peut en avoir rendu un impossible */
/* ---------- micro-vias empilés ----------
   Un micro-via ne franchit qu'un diélectrique, au laser (jamais une âme). Pour
   descendre plus bas on les EMPILE au même point (chacun rempli de cuivre et
   bouché, l'autre se pose dessus) ou on les DÉCALE en escalier. Deux vias du
   même net qui se touchent par une seule couche, l'un au moins micro-via,
   forment un empilement s'ils sont au même point. Le fabricant dit s'il les
   accepte (`S.stack.microEmpile` : "oui", "non", absent = à confirmer). */
const MICRO_EMPILE_MAX=3;      // niveaux empilés au-delà desquels la fiabilité baisse (IPC-6012, HDI)
function viaMicro(v){
  const a=Math.min(v.a,v.b), b=Math.max(v.a,v.b);
  return b===a+1&&diAt(a).k!=="core";
}
function viaEmpilable(u,v){
  const ua=Math.min(u.a,u.b), ub=Math.max(u.a,u.b), va=Math.min(v.a,v.b), vb=Math.max(v.a,v.b);
  return !!u.net&&u.net===v.net&&(ub===va||vb===ua)&&(viaMicro(u)||viaMicro(v));
}
/* Les empilements de la carte : listes de vias au même point, de haut en bas. */
function viaEmpilements(){
  const vus=new Set(), out=[];
  for(const v of S.vias){
    if(vus.has(v))continue;
    const pile=[v], file=[v];vus.add(v);
    while(file.length){
      const u=file.pop();
      for(const w of S.vias)
        if(!vus.has(w)&&dist(u.x,u.y,w.x,w.y)<=1e-6&&viaEmpilable(u,w)){vus.add(w);pile.push(w);file.push(w);}
    }
    if(pile.length>1)out.push(pile.sort((p,q)=>Math.min(p.a,p.b)-Math.min(q.a,q.b)));
  }
  return out;
}
function pressList(){return S.stack?pressNorm(S.stack.press,S.cu,S.stack.di):[];}
function pressNom(p){return "L"+(p.a+1)+"–L"+(p.b+1);}
/* « L2–L5, puis la carte entière » */
function pressTxt(P){return P.map(pressNom).concat(["puis la carte entière"]).join(", ");}
/* La séquence décrite : perçage mécanique d'un sous-ensemble une fois pressé
   (âme, plage déclarée, carte), ou micro-via laser qui ne franchit qu'un
   prépreg ou un film depuis la surface d'un sous-ensemble. */
function viaBuildSeq(a,b,P){
  const n=S.cu, kind=(a===0||b===n-1)?"blind":"buried", k=diAt(a).k;
  if(b===a+1&&k==="core")
    return {kind,ok:true,why:"enterré dans le diélectrique "+(a+1)+", percé avant pressage"};
  if(P.some(p=>p.a===a&&p.b===b))
    return {kind,ok:true,why:"percé après le pressage "+pressNom({a,b})+", avant le suivant"};
  if(b===a+1&&k!=="core"){
    const p=P.concat([{a:0,b:n-1}]).find(p=>p.a===a||p.b===b);
    if(p)return {kind,ok:true,why:"micro-via laser dans le "+DI_KIND[k].toLowerCase()+
                 (p.a===0&&p.b===n-1?" extérieur":", depuis la surface du pressage "+pressNom(p))};
  }
  return {kind,ok:false,why:"aucun des pressages déclarés ("+pressTxt(P)+") ne laisse "+
          "L"+(a+1)+" et L"+(b+1)+" à percer d'un même coup"};
}
/* ---------- la nature d'un via, telle qu'on la choisit ----------
   `viaBuild` dit ce qu'une portée VAUT une fois la carte pressée ; ce qui suit
   est l'autre sens — on nomme la nature voulue, la portée s'en déduit. Quatre
   entrées et non trois : « borgne » ne dit pas de quel côté, et c'est justement
   ce qu'on veut désigner d'un geste.

   Ce n'est qu'un raccourci : les deux listes de couches restent la commande
   fine, un borgne qui descend de trois couches se règle là. La nature choisie
   garde d'ailleurs la profondeur en place quand elle a un sens — un borgne
   dessus qui reste borgne dessus ne remonte pas à une couche. */
const VIA_KINDS=[["through","Traversant"],["blindTop","Borgne dessus"],
                 ["blindBot","Borgne dessous"],["buried","Enterré"]];
function viaKindOf(v){
  const k=viaBuild(v.a,v.b).kind;
  return k!=="blind"?k:(Math.min(v.a,v.b)===0?"blindTop":"blindBot");
}
function viaKindTxt(k){
  const e=VIA_KINDS.find(x=>x[0]===k);
  return e?e[1]:k;
}
/* Ce que l'empilage permet : sans couche interne, un via ne peut être que
   traversant, et il en faut deux pour un enterré. Proposer le reste offrirait
   un choix qui se corrigerait tout seul au premier clic. */
function viaKindsAvail(){
  const n=S.cu;
  return VIA_KINDS.filter(([k])=>k==="through"?true:(k==="buried"?n>=4:n>=3));
}
function viaSetKind(v,kind){
  const n=S.cu;
  let a=Math.min(v.a,v.b), b=Math.max(v.a,v.b);
  if(kind==="through"){a=0;b=n-1;}
  else if(kind==="blindTop"){b=(a===0&&b<n-1)?b:1;a=0;}
  else if(kind==="blindBot"){a=(b===n-1&&a>0)?a:n-2;b=n-1;}
  else if(kind==="buried"&&!(a>0&&b<n-1)){a=1;b=2;}
  v.a=clamp(a,0,n-1);v.b=clamp(b,0,n-1);
  /* un via qui ne relie qu'une couche à elle-même n'est pas un via */
  if(v.a===v.b)v.b=Math.min(n-1,v.a+1);
  if(v.a===v.b)v.a=Math.max(0,v.b-1);
  return v;
}
/* comptage des vias par nature, et ceux qui demandent plus d'un pressage */
function viaCensus(){
  const out={through:0,blind:0,buried:0,seq:0};
  for(const v of S.vias){
    const b=viaBuild(v.a,v.b);
    out[b.kind]++;
    if(!b.ok)out.seq++;
  }
  return out;
}

/* ==========================================================================
   Traitement des vias — IPC-4761
   Le masque n'ouvre que sur un via laissé nu ; les trois autres traitements le
   ferment, mais ne coûtent pas la même chose et ne servent pas à la même
   chose : le bouchage plaqué est ce qui permet une pastille sur le via.
   ========================================================================== */
const VIA_FINISH={
  open   :"Ouverts au masque",
  tented :"Recouverts de vernis (type II)",
  plugged:"Bouchés résine (type V)",
  filled :"Bouchés et plaqués — via-in-pad (type VII)"
};
function viaTented(){return S.rule.viaFinish!=="open";}

/* ==========================================================================
   Cohérence du rôle annoncé
   Un rôle qui ne ressemble pas au cuivre posé est pire qu'un rôle absent : on
   le lit sur la feuille d'empilage et on le croit.
   ========================================================================== */
function roleCheck(i){
  const r=layerRole(i);
  let tr=0;
  for(const t of S.tracks)if(t.l===i)tr++;
  const A=Math.abs(S.board.w*S.board.h);
  let any=0, big=0;
  for(const z of S.zones){
    if(z.l!==i)continue;
    any++;
    if(A>0&&Math.abs(signedArea(z.pts))>=0.6*A)big++;
  }
  if(rolePlane(r)&&tr)
    return {msg:"plan qui porte "+tr+" segment"+(tr>1?"s":"")+" de piste",
            hint:"« Mixte » décrirait mieux cette couche."};
  if(r==="signal"&&big)
    return {msg:"couche de signal qui porte une zone pleine carte",
            hint:"« Mixte », ou un rôle de plan, serait plus juste."};
  if(r==="mixed"&&!any)
    return {msg:"couche annoncée mixte sans aucune zone de cuivre",
            hint:"« Signal » suffirait."};
  return null;
}

/* ==========================================================================
   Empilage physique
   S.cuL décrit l'empilage logique : combien de couches de cuivre, comment
   elles s'appellent, laquelle porte un plan. S.stack décrit la même carte
   telle que le fabricant la presse — épaisseur de chaque cuivre, diélectrique
   entre deux cuivres, masque, finition. C'est de là que sortent l'épaisseur
   totale et le rapport d'aspect des perçages.

   Toutes les épaisseurs sont en millimètres, le cuivre compris. L'interface le
   montre en micromètres parce que c'est ainsi qu'il se commande, mais rien ici
   ne change d'unité en chemin.

   Deux tableaux et rien d'autre :
     stack.cu[i]  épaisseur du cuivre de la couche i        (S.cu entrées)
     stack.di[i]  diélectrique entre les cuivres i et i+1   (S.cu-1 entrées)
   Une carte simple face n'a aucun intervalle entre deux cuivres : son unique
   entrée de diélectrique décrit alors l'âme qui la porte, d'où le max(1, …).
   ========================================================================== */
const OZ=0.0348;                      // 1 oz/pi² de cuivre ≈ 34,8 µm
const CU_UM=[12,17.5,35,70,105];      // épaisseurs de cuivre courantes, en µm
const DI_KIND={core:"Âme (core)",prepreg:"Prépreg",film:"Film adhésif"};
const MASK_COLORS=["vert","rouge","bleu","noir","blanc","jaune","violet","ambre"];
const SILK_COLORS=["blanc","noir","jaune"];
const FINISHES=["ENIG (or chimique)","HASL étain-plomb","HASL sans plomb",
                "OSP","Argent chimique","Or dur (contacts)"];
/* Modèles d'usine : cuivre en µm, diélectriques en mm sous la forme
   [rôle, épaisseur, εr, tan δ, matière]. Chacun tombe sur l'épaisseur qu'il
   annonce, masque compris — c'est ce que vérifie le banc d'essai. */
const STACK_PRESETS=[
  {n:1,th:1.6,name:"1 couche · FR-4 1,6 mm",
   cu:[35],di:[["core",1.54,4.5,0.02,"FR-4"]]},
  {n:2,th:1.6,name:"2 couches · FR-4 1,6 mm · cuivre 35 µm",
   cu:[35,35],di:[["core",1.48,4.5,0.02,"FR-4"]]},
  {n:2,th:1.6,name:"2 couches · FR-4 1,6 mm · cuivre 70 µm",
   cu:[70,70],di:[["core",1.41,4.5,0.02,"FR-4"]]},
  {n:2,th:0.8,name:"2 couches · FR-4 0,8 mm",
   cu:[35,35],di:[["core",0.68,4.5,0.02,"FR-4"]]},
  {n:2,th:0.21,name:"2 couches · polyimide souple 0,21 mm",
   cu:[18,18],di:[["core",0.125,3.4,0.005,"Polyimide"]]},
  {n:4,th:1.6,name:"4 couches · FR-4 1,6 mm",
   cu:[35,17.5,17.5,35],
   di:[["prepreg",0.21,4.3,0.02,"FR-4 1080 x2"],["core",1.025,4.5,0.02,"FR-4"],
       ["prepreg",0.21,4.3,0.02,"FR-4 1080 x2"]]},
  {n:4,th:1,name:"4 couches · FR-4 1,0 mm",
   cu:[35,17.5,17.5,35],
   di:[["prepreg",0.2,4.3,0.02,"FR-4 1080 x2"],["core",0.445,4.5,0.02,"FR-4"],
       ["prepreg",0.2,4.3,0.02,"FR-4 1080 x2"]]},
  {n:6,th:1.6,name:"6 couches · FR-4 1,6 mm",
   cu:[35,17.5,17.5,17.5,17.5,35],
   di:[["prepreg",0.24,4.3,0.02,"FR-4"],["core",0.345,4.5,0.02,"FR-4"],
       ["prepreg",0.24,4.3,0.02,"FR-4"],["core",0.345,4.5,0.02,"FR-4"],
       ["prepreg",0.24,4.3,0.02,"FR-4"]]},
  {n:8,th:1.6,name:"8 couches · FR-4 1,6 mm",
   cu:[35,17.5,17.5,17.5,17.5,17.5,17.5,35],
   di:[["prepreg",0.145,4.3,0.02,"FR-4"],["core",0.265,4.5,0.02,"FR-4"],
       ["prepreg",0.145,4.3,0.02,"FR-4"],["core",0.265,4.5,0.02,"FR-4"],
       ["prepreg",0.145,4.3,0.02,"FR-4"],["core",0.265,4.5,0.02,"FR-4"],
       ["prepreg",0.145,4.3,0.02,"FR-4"]]}
];
function diCount(n){return Math.max(1,n-1);}
/* Au-delà des modèles d'usine (et pour un nombre impair), un empilage
   plausible plutôt que n − 1 cœurs de 1,48 mm — 32 couches en auraient fait
   46 mm. L'épaisseur totale suit l'usage des fabricants ; cuivres extérieurs
   35 µm, intérieurs 17,5 µm ; diélectriques alternés prepreg / cœur, de même
   épaisseur, qui se partagent le reste. */
function stackGenerique(n){
  const th=n<=2?1.6:n<=10?1.6:n<=14?2.0:n<=20?2.4:n<=26?3.2:3.6;
  const cu=[];
  for(let i=0;i<n;i++)cu.push((i===0||i===n-1)?35:17.5);
  const reste=th-cu.reduce((a,b)=>a+b,0)/1000, nd=diCount(n);
  const t=r3(Math.max(0.05,reste/nd)), di=[];
  for(let i=0;i<nd;i++)
    di.push(n<=2?["core",t,4.5,0.02,"FR-4"]
                :(i%2===0?["prepreg",t,4.3,0.02,"FR-4"]:["core",t,4.5,0.02,"FR-4"]));
  return {n:n,th:th,name:n+" couches · FR-4 "+String(th).replace(".",",")+" mm",cu:cu,di:di};
}
function presetsFor(n){
  const p=STACK_PRESETS.filter(p=>p.n===n);
  return p.length?p:[stackGenerique(n)];
}
function diFrom(a){
  return {k:DI_KIND[a[0]]?a[0]:"core",t:a[1],er:a[2],
          df:a[3]==null?0.02:a[3],mat:a[4]||"FR-4"};
}
/* empilage d'usine pour n couches : le premier modèle qui correspond */
function stackDefaults(n){
  const p=presetsFor(n)[0]||null, cu=[], di=[];
  for(let i=0;i<n;i++)cu.push({t:r4(((p&&p.cu[i])||35)/1000)});
  for(let i=0;i<diCount(n);i++)
    di.push(diFrom((p&&p.di[i])||["core",1.48,4.5,0.02,"FR-4"]));
  return {target:p?p.th:1.6,finish:FINISHES[0],
          maskT:0.025,maskEr:3.8,maskColor:"vert",silkColor:"blanc",
          cu:cu,di:di};
}
/* Lectures tolérantes : le panneau et les fichiers de fabrication passent tous
   par là, et rien ne garantit que S.stack ait la longueur de S.cuL au moment
   précis où l'un d'eux s'exécute. */
function cuT(i){
  const c=S.stack&&S.stack.cu[i];
  return c?c.t:0.035;
}
function diAt(i){
  const d=S.stack&&S.stack.di[i];
  return d||{k:"core",t:0,er:4.5,df:0.02,mat:"FR-4"};
}
function maskFaces(){return S.cu>1?2:1;}
function stackCuT(){let s=0;for(let i=0;i<S.cu;i++)s+=cuT(i);return r4(s);}
function stackDiT(){let s=0;for(let i=0;i<diCount(S.cu);i++)s+=diAt(i).t;return r4(s);}
/* épaisseur du stratifié nu, puis épaisseur totale masque compris */
function stackLam(){return r4(stackCuT()+stackDiT());}
function stackTotal(){return r4(stackLam()+maskFaces()*S.stack.maskT);}
/* Longueur du perçage qui relie les cuivres a et b : c'est elle qui donne le
   rapport d'aspect, et elle est plus courte qu'une carte entière dès qu'un via
   est borgne ou enterré. */
function stackSpan(a,b){
  if(b<a){const k=a;a=b;b=k;}
  a=clamp(a,0,S.cu-1);b=clamp(b,0,S.cu-1);
  let s=0;
  for(let i=a;i<=b;i++)s+=cuT(i);
  for(let i=a;i<b;i++)s+=diAt(i).t;
  return r4(s);
}
/* Rapport d'aspect le plus défavorable de la carte : au-delà de 8 pour 1, la
   métallisation d'un trou devient délicate et se paie. */
function worstAspect(){
  let out=null;
  const add=(len,d)=>{
    if(!(d>0)||!(len>0))return;
    const r=len/d;
    if(!out||r>out.ratio)out={ratio:r,drill:d,len:len};
  };
  for(const v of S.vias)add(stackSpan(v.a,v.b),v.drill);
  for(const fp of S.fps)
    for(const q of padsOf(fp))
      if(q.drill>0)add(stackLam(),q.drill);
  return out;
}
/* Ajuste les diélectriques pour tomber sur l'épaisseur visée. Le cuivre et le
   masque ne bougent pas : on ne choisit pas une épaisseur de cuivre pour faire
   tomber juste une épaisseur de carte. */
function stackFit(){
  const fixed=stackCuT()+maskFaces()*S.stack.maskT;
  const want=S.stack.target-fixed, have=stackDiT();
  if(!(want>0.02)||!(have>0))return false;
  const k=want/have;
  for(const d of S.stack.di)d.t=Math.max(0.005,r4(d.t*k));
  return true;
}
/* Un empilage asymétrique se voile à la cuisson : le fabricant le refuse ou le
   compense. Plutôt qu'un verdict, la liste des paires qui ne se répondent pas —
   c'est elle qui dit quoi corriger. Symétriser, c'est faire la moyenne des
   couches deux à deux. */
function stackAsym(){
  const cu=S.stack.cu, di=S.stack.di, e=1e-4, out=[];
  for(let i=0,j=cu.length-1;i<j;i++,j--)
    if(Math.abs(cu[i].t-cu[j].t)>e)
      out.push({what:"cu",i:i,j:j,a:umLabel(cu[i].t),b:umLabel(cu[j].t)});
  for(let i=0,j=di.length-1;i<j;i++,j--){
    if(Math.abs(di[i].t-di[j].t)>e)
      out.push({what:"di",i:i,j:j,a:fmt(di[i].t,3)+" mm",b:fmt(di[j].t,3)+" mm"});
    else if(di[i].k!==di[j].k)
      out.push({what:"di",i:i,j:j,a:DI_KIND[di[i].k],b:DI_KIND[di[j].k]});
    else if(Math.abs(di[i].er-di[j].er)>e)
      out.push({what:"di",i:i,j:j,a:"Dk "+fmt(di[i].er,2),b:"Dk "+fmt(di[j].er,2)});
  }
  return out;
}
/* « Diélectrique 1 (0.210 mm) contre le 3 (0.500 mm) » */
function asymLabel(x){
  const nm=x.what==="cu"?"Cuivre ":"Diélectrique ";
  return nm+(x.i+1)+" ("+x.a+") contre le "+(x.j+1)+" ("+x.b+")";
}
function stackMirror(){
  const cu=S.stack.cu, di=S.stack.di;
  for(let i=0,j=cu.length-1;i<j;i++,j--){
    const t=r4((cu[i].t+cu[j].t)/2);cu[i].t=t;cu[j].t=t;
  }
  for(let i=0,j=di.length-1;i<j;i++,j--){
    const t=r4((di[i].t+di[j].t)/2);
    di[i].t=t;di[j].t=t;
    di[j].k=di[i].k;di[j].er=di[i].er;di[j].df=di[i].df;di[j].mat=di[i].mat;
  }
}
/* Le nombre de couches vient de changer : les diélectriques d'un 4 couches ne
   veulent plus rien dire sur un 6 couches. On reprend donc le modèle d'usine
   du nouveau compte en gardant ce qui n'en dépend pas — épaisseur visée,
   masque, finition, cuivres extérieurs, qui sont des choix de commande — puis
   on répartit les diélectriques sur l'épaisseur visée. */
function stackResize(n){
  const old=S.stack||stackDefaults(n), d=stackDefaults(n);
  /* L'épaisseur visée se garde — sauf si elle ne laisse plus de place aux
     isolants : 1,6 mm pour 32 couches, c'est 30 µm de diélectrique entre
     chaque cuivre, ce qu'aucun fabricant ne presse. Sous 60 µm par isolant,
     l'épaisseur d'usine de ce nombre de couches reprend la main. */
  let cuT=0;for(const c of d.cu)cuT+=c.t;
  if(old.target-cuT>=0.06*diCount(n))d.target=old.target;
  d.finish=old.finish;
  d.maskT=old.maskT;d.maskEr=old.maskEr;
  d.maskColor=old.maskColor;d.silkColor=old.silkColor;
  if(old.cu.length){
    d.cu[0].t=old.cu[0].t;
    d.cu[d.cu.length-1].t=old.cu[old.cu.length-1].t;
  }
  /* les règles de contre-perçage restent, leur couche à garder ramenée dans
     la nouvelle pile */
  if(old.cp&&old.cp.length)d.cp=cpNormRegles(old.cp,n);
  /* la rugosité suit le cuivre comme son épaisseur — dessus et dessous ; les
     options de simulation sont celles de la carte, elles restent */
  if(old.cu.length){
    if(old.cu[0].rug)d.cu[0].rug=Object.assign({},old.cu[0].rug);
    const k=old.cu.length-1;
    if(old.cu[k].rug)d.cu[d.cu.length-1].rug=Object.assign({},old.cu[k].rug);
  }
  if(old.sim)d.sim=Object.assign({},old.sim);
  /* les pressages qui tiennent encore dans la nouvelle pile restent */
  const press=pressNorm(old.press,n,d.di);
  if(press.length)d.press=press;
  S.stack=d;
  stackFit();
}
function applyPreset(p){
  if(!p||p.n!==S.cu)return false;
  const st=S.stack;
  st.target=p.th;
  /* un modèle d'usine fixe les épaisseurs ; la rugosité, traitement du
     feuillard, n'en dépend pas et reste */
  for(let i=0;i<S.cu;i++){
    const rug=st.cu[i]&&st.cu[i].rug;
    st.cu[i]={t:r4((p.cu[i]||35)/1000)};
    if(rug)st.cu[i].rug=rug;
  }
  for(let i=0;i<diCount(S.cu);i++)st.di[i]=diFrom(p.di[i]||p.di[p.di.length-1]);
  return true;
}

/* La coupe complète, du dessus vers le dessous : sérigraphie, masque, puis
   cuivres et diélectriques en alternance. La sérigraphie y figure parce qu'un
   empilage se lit ainsi chez le fabricant, mais elle ne pèse rien — quelques
   micromètres d'encre que personne ne facture en épaisseur. */
function stackRows(){
  const rows=[{kind:"silk",i:0},{kind:"mask",i:0}];
  for(let i=0;i<S.cu;i++){
    rows.push({kind:"cu",i:i});
    if(i<diCount(S.cu))rows.push({kind:"di",i:i});
  }
  if(S.cu>1)rows.push({kind:"mask",i:1},{kind:"silk",i:1});
  return rows;
}
function rowT(r){
  if(r.kind==="cu")return cuT(r.i);
  if(r.kind==="di")return diAt(r.i).t;
  return r.kind==="mask"?S.stack.maskT:0;
}
function umLabel(t){return fmt(t*1000,(t*1000)<100?1:0)+" µm";}
function ozLabel(t){
  const o=t/OZ, r=Math.round(o*2)/2;
  return (Math.abs(o-r)<0.06?fmt(r,r%1?1:0):fmt(o,2))+" oz";
}

/* ==========================================================================
   Rugosité du cuivre et modèles de simulation
   Le feuillard électrodéposé est rugueux : ses dents — un à deux micromètres
   sur un cuivre standard — sont de l'ordre de la profondeur de peau dès le
   gigahertz (2,1 µm à 1 GHz, 0,66 µm à 10 GHz), le courant suit le relief et
   la perte du conducteur monte, jusqu'à doubler. Le solveur sait la compter
   (`ligne_mom.facteur_rugosite`) ; il lui faut la rugosité de chaque cuivre.

   `S.stack.cu[i].rug` = {m, rms, a, sr} : le modèle (« hammerstad » lit la
   rugosité RMS Rq, « huray » le rayon des nodules et leur rapport de
   surface), les longueurs EN MICROMÈTRES comme sur les fiches de cuivre.
   Absente, rien ne change : K = 1, et le document ne l'écrit pas.

   LE PLAN LISSE DÉCLARÉ : {m:"hammerstad", rms:0, decl:true}. Un cuivre qui
   n'écrit rien est lisse pour SES pistes, mais quand il sert de plan de
   référence à une piste rugueuse, le serveur lui prête la rugosité de la
   piste (`simulation_em._rugosite_section` : « un plan qui ne déclare rien
   prend celle de la piste »). Déclarer le plan lisse envoie
   `rugosite_rms_um: 0`, et le plan est compté lisse sous la piste rugueuse
   — simulation, RF, diaphonie et paire (œil) compris.

   `S.stack.sim` = {causal, fref, via} : les choix de modèle de la carte, qui
   voyagent avec l'empilage jusqu'à la simulation, la RF et l'œil. Absent,
   le défaut : Dk et Df constants, via « auto » (π tant qu'il est court).
   ========================================================================== */
const RUG_MODELES={hammerstad:"Hammerstad-Groiss (Rq)",huray:"Huray (nodules)"};
/* Les ordres de grandeur des fiches de feuillard (Rq ≈ Rz / 4 à 6) : standard
   ED 1,5–2,5 µm, traité inversé ~1 µm, VLP 0,4–0,8, HVLP 0,1–0,4. Les deux
   Huray suivent la méthode « cannonball » de Simonovich (Polar AP8195, 2017) :
   a = Rz / 16,73 et SR = 14π/9 = 4,887 quel que soit le feuillard. Rz de
   5 µm (JX JTCS-P1 35 µm, ED standard) et 1,5 µm (Taiwan Copper Foil
   HS1-VSP, HVLP) : K = 2,30 et 1,21 à 10 GHz. Décidé le 22/10/2026 ; avant,
   a 0,5 / SR 1,5 et a 0,3 / SR 0,6, calés sur K à 10 GHz. */
const RUG_PRESETS=[
  {id:"lisse",n:"Lisse — aucune rugosité",m:"hammerstad",rms:0},
  {id:"lisse-decl",n:"Lisse déclaré — plan lisse sous une piste rugueuse",m:"hammerstad",rms:0,decl:true},
  {id:"std",n:"ED standard (STD) — Rq 2 µm",m:"hammerstad",rms:2},
  {id:"rtf",n:"Traité inversé (RTF) — Rq 1 µm",m:"hammerstad",rms:1},
  {id:"vlp",n:"VLP — Rq 0,6 µm",m:"hammerstad",rms:0.6},
  {id:"hvlp",n:"HVLP — Rq 0,3 µm",m:"hammerstad",rms:0.3},
  {id:"hu-std",n:"Huray · ED standard, Rz 5 µm — a 0,299 µm, SR 4,887",m:"huray",a:0.299,sr:4.887},
  {id:"hu-hvlp",n:"Huray · HVLP, Rz 1,5 µm — a 0,09 µm, SR 4,887",m:"huray",a:0.09,sr:4.887}
];
const SIM_MODELES_VIA={pi:"π (C/2 – L – C/2)",ligne:"Ligne (barreau réparti)",
                       auto:"Auto (ligne si le via est long devant λ)"};
const SIM_FREF_DEFAUT=1e9;          // Hz : la fréquence des fiches de FR-4
/* « auto », comme le serveur (`MODELE_VIA_DEFAUT`) : le π tant que le via est
   court devant λ, au bit près, la ligne au-delà. */
const SIM_VIA_DEFAUT="auto";
/* Une rugosité lisible, ou null quand elle ne compte pas : c'est cette
   fonction qui décide de ce qui s'écrit dans le document. */
function rugNorm(o){
  if(!o||typeof o!=="object")return null;
  const n=(v,a,b)=>{const x=+v;return Number.isFinite(x)?clamp(x,a,b):0;};
  const m=RUG_MODELES[o.m]?o.m:"hammerstad";
  if(m==="huray"){
    const a=n(o.a,0,50), sr=n(o.sr,0,20);
    return (a>0&&sr>0)?{m:"huray",a:r4(a),sr:r4(sr)}:null;
  }
  const rms=n(o.rms,0,50);
  if(rms>0)return {m:"hammerstad",rms:r4(rms)};
  /* nulle : rien — sauf déclarée telle (plan lisse sous une piste rugueuse) */
  return o.decl===true?{m:"hammerstad",rms:0,decl:true}:null;
}
function cuRug(i){
  const c=S.stack&&S.stack.cu[i];
  return c&&c.rug?rugNorm(c.rug):null;
}
/* poser (ou retirer, avec null) la rugosité d'un cuivre */
function setCuRug(i,o){
  const c=S.stack&&S.stack.cu[i];
  if(!c)return;
  const r=rugNorm(o);
  if(r)c.rug=r;else delete c.rug;
}
function rugLabel(r){
  if(!r)return "lisse";
  if(r.decl)return "lisse (déclaré)";
  return r.m==="huray"?"Huray a "+fmt(r.a,2)+" µm · SR "+fmt(r.sr,2)
                      :"Rq "+fmt(r.rms,2)+" µm";
}
/* Les options de modèle, défauts compris. */
function simModeles(){
  const s=(S.stack&&S.stack.sim)||{};
  return {causal:s.causal===true,
          fref:(+s.fref>0)?+s.fref:SIM_FREF_DEFAUT,
          via:SIM_MODELES_VIA[s.via]?s.via:SIM_VIA_DEFAUT};
}
/* Ce qui s'écrit : seulement ce qui s'écarte du défaut. */
function simModelesNorm(o){
  if(!o||typeof o!=="object")return null;
  const out={};
  if(o.causal===true)out.causal=true;
  const f=+o.fref;
  if(Number.isFinite(f)&&f>=1e6&&f<=1e12&&f!==SIM_FREF_DEFAUT)out.fref=f;
  if(SIM_MODELES_VIA[o.via]&&o.via!==SIM_VIA_DEFAUT)out.via=o.via;
  return Object.keys(out).length?out:null;
}
function setSimModeles(o){
  const r=simModelesNorm(Object.assign({},simModeles(),o||{}));
  if(r)S.stack.sim=r;else delete S.stack.sim;
}

/* ==========================================================================
   Contre-perçage (back-drill)
   Un via traversant dont le signal n'emprunte que L1 → L3 laisse pendre le
   fût de L3 jusqu'au dessous : un moignon, qui charge la ligne et résonne au
   quart d'onde. Le contre-perçage le retire une fois le trou métallisé : un
   foret un peu plus gros repasse depuis une face, à profondeur contrôlée, et
   s'arrête juste avant la couche à ne pas couper (« must-not-cut layer ») —
   il ne reste qu'un moignon résiduel, de 0,1 à 0,25 mm selon la tolérance de
   profondeur du fabricant.

   Les règles vivent dans l'empilage (`S.stack.cp`), parce que c'est le
   fabricant qui perce : de quelle face on repasse, la couche à garder (ou
   « auto » : la dernière couche où le signal entre, via par via), de combien
   le foret dépasse le perçage du via (surperçage) et le moignon résiduel
   admis. Une règle s'applique à un via, à un net ou à une classe : le via
   d'abord (panneau Propriétés, `v.cp`), puis le net, puis sa classe (champ
   `cp` du gestionnaire de contraintes) ; « non » arrête l'héritage.

     {id:"cp1", cote:"dessous"|"dessus", garde:k (0 … n−1) ou −1 (auto),
      sur:0,25 (mm), res:0,15 (mm)}

   Sans règle, rien ne change : `cpVia` rend null, et chaque calcul de
   moignon — topologie, DRC, simulation, vérification de la carte — rend ce
   qu'il rendait.
   ========================================================================== */
const CP_SUR=0.25, CP_RES=0.15;     // mm : surperçage et moignon résiduel d'usage
const CP_COTES={dessous:"depuis le dessous",dessus:"depuis le dessus"};
function cpNormRegles(src,cu){
  const out=[], ids=new Set();
  const num=(v,d,a,b)=>{const x=+v;return v!=null&&v!==""&&Number.isFinite(x)?clamp(x,a,b):d;};
  for(const o of (Array.isArray(src)?src:[]).slice(0,64)){
    if(!o||typeof o!=="object")continue;
    let id=String(o.id==null?"":o.id).trim();
    if(!/^[A-Za-z0-9_-]{1,24}$/.test(id)||id==="non"||ids.has(id)){
      let k=1;while(ids.has("cp"+k))k++;id="cp"+k;
    }
    ids.add(id);
    const cote=o.cote==="dessus"?"dessus":"dessous";
    let g=Math.round(+o.garde);
    /* la couche à garder ne peut pas être la face d'où l'on repasse */
    if(o.garde==null||o.garde===""||!Number.isFinite(g)||g<0)g=-1;
    else g=cote==="dessous"?clamp(g,0,Math.max(0,cu-2)):clamp(g,Math.min(1,cu-1),cu-1);
    out.push({id,cote,garde:g,sur:r3(num(o.sur,CP_SUR,0,2)),res:r3(num(o.res,CP_RES,0,1))});
  }
  return out;
}
function cpRegles(){return (S.stack&&S.stack.cp)||[];}
function cpRegle(id){return cpRegles().find(r=>r.id===id)||null;}
function cpNomCouche(i){return "L"+(i+1);}
/* la couche dans le nom d'un fichier, comme KiCad : F, B, In1, In2… */
function cpCoucheFichier(i){return i===0?"F":(i===S.cu-1?"B":"In"+i);}
function cpLibelle(r){
  return r.id+" · "+CP_COTES[r.cote]+", "+(r.garde<0?"garde la dernière couche empruntée":
    "garde "+cpNomCouche(r.garde))+" · Ø +"+fmt(r.sur,2)+" · moignon "+fmt(r.res,2)+" mm";
}
/* La règle qui vaut pour un via, et d'où elle vient. */
function cpRegleVia(v){
  if(!v||!cpRegles().length||v.cp==="non")return null;
  if(v.cp){const r=cpRegle(v.cp);if(r)return {r,src:"via"};}
  if(!v.net)return null;
  const C=S.contraintes||{}, cl=classOf(v.net).name;
  const de=(t,src)=>t&&t.cp?{x:t.cp,src}:null;
  const p=de((C.nets||{})[v.net],"net")||de(((C.schema||{}).nets||{})[v.net],"schéma")||
          de((C.classes||{})[cl],"classe");
  if(!p||p.x==="non")return null;
  const r=cpRegle(p.x);
  return r?{r,src:p.src}:null;
}
/* Les couches où le signal entre dans le via : celles des pistes que
   `linkSync` (25-liens.js) accroche au via, celle d'une pastille CMS du net
   posée dessus, et celles où une zone du net touche le fût — cuivre plein
   autour du perçage, liaison directe ou thermique, comme la connectivité
   (02-connectivity.js, `viaZones`) relie un via à une zone. Une zone qui ne
   fait que passer, le via pris dans un dégagement ou une découpe, ne compte
   pas. Une passe pour toute la carte, gardée tant qu'elle ne change pas — ni
   la carte, ni le remplissage des zones, qu'une grande carte n'affine
   qu'après coup. */
let cpCache={ver:-1,m:null,c:null,z:null};
function cpCouchesEmpruntees(v){
  const C=typeof conn==="function"&&S.zones.length?conn():null;
  if(cpCache.ver!==S.ver||!cpCache.m||cpCache.c!==C){
    if(typeof linkSync==="function")linkSync();
    const m=new Map(), z=new Map();
    const add=(id,l)=>{let s=m.get(id);if(!s)m.set(id,s=new Set());s.add(l);};
    for(const t of S.tracks)
      for(const e of [1,2]){const k=t["a"+e];if(k&&k.v!=null)add(k.v,t.l);}
    const parNet=new Map();
    for(const fp of S.fps)
      for(const q of padsWorld(fp)){
        if(q.drill>0||!q.net)continue;
        if(!parNet.has(q.net))parNet.set(q.net,[]);
        parNet.get(q.net).push({fp,q});
      }
    for(const w of S.vias){
      if(!w.net||w.id==null)continue;
      for(const p of parNet.get(w.net)||[]){
        const l=padLayers(p.fp,p.q)[0];
        if(l<Math.min(w.a,w.b)||l>Math.max(w.a,w.b))continue;
        if(typeof padHolds==="function"?padHolds(p.fp,p.q,l,w.x,w.y)
                                       :dist(w.x,w.y,p.q.x,p.q.y)<Math.min(p.q.w,p.q.h)/2)
          add(w.id,l);
      }
    }
    if(C&&C.viaZones)
      for(const [w,ls] of C.viaZones){
        if(w.id==null)continue;
        for(const l of ls){
          add(w.id,l);
          let s=z.get(w.id);if(!s)z.set(w.id,s=new Set());s.add(l);
        }
      }
    cpCache={ver:S.ver,m,c:C,z};
  }
  return cpCache.m.get(v.id)||new Set();
}
/* Parmi elles, celles qu'une zone apporte : le message de faute les nomme. */
function cpCouchesZones(v){
  cpCouchesEmpruntees(v);
  return (cpCache.z&&cpCache.z.get(v.id))||new Set();
}
/* Le contre-perçage d'un via : null s'il n'en a pas, sinon de quel côté,
   jusqu'où et ce qu'il laisse. Les cotes se comptent depuis le dessus du
   stratifié nu, comme `stackSpan` ; le moignon, comme dans 31-topologie.js,
   du dessous (ou du dessus) du cuivre emprunté jusqu'au bout du fût.
     garde    la couche à ne pas couper (résolue quand la règle dit « auto »)
     diam     diamètre du foret : perçage du via + surperçage
     prof     profondeur depuis la face percée
     coupees  les couches que le foret traverse
     moignon0 le moignon de ce côté sans contre-perçage ; moignon, ce qu'il en reste
     faute    pourquoi ce perçage ne peut pas se faire tel quel ("" sinon) —
              les calculs de moignon gardent alors le moignon entier */
function cpVia(v){
  const R=cpRegleVia(v);
  if(!R)return null;
  const r=R.r, n=S.cu, a=Math.min(v.a,v.b), b=Math.max(v.a,v.b), bas=r.cote==="dessous";
  if(bas?b!==n-1:a!==0)return null;          // le via n'atteint pas la face d'où l'on repasse
  const used=[...cpCouchesEmpruntees(v)].filter(l=>l>=a&&l<=b);
  let g=r.garde;
  if(g<0){
    if(!used.length)return null;             // via de couture ou en l'air : rien à garder
    g=bas?Math.max(...used):Math.min(...used);
  }
  g=clamp(g,a,b);
  if(bas?g>=b:g<=a)return null;              // le signal sort sur la face même : pas de moignon
  const zh=i=>stackSpan(0,i)-cuT(i), zb=i=>stackSpan(0,i);     // dessus, dessous du cuivre i
  const pointe=bas?zb(g)+r.res:zh(g)-r.res;
  const o={v,regle:r,src:R.src,cote:r.cote,garde:g,auto:r.garde<0,
           diam:r3(v.drill+r.sur),res:r.res,
           prof:r4(bas?stackLam()-pointe:pointe),coupees:[],faute:""};
  for(let i=bas?g+1:a;i<=(bas?b:g-1);i++)o.coupees.push(i);
  const u=used.length?(bas?Math.max(...used):Math.min(...used)):g;
  o.moignon0=r4(Math.max(0,bas?stackSpan(u,b)-cuT(u):stackSpan(a,u)-cuT(u)));
  o.moignon=r4(Math.min(o.moignon0,Math.max(0,bas?pointe-zb(u):zh(u)-pointe)));
  const tranche=used.filter(l=>bas?l>g:l<g);
  const di=diAt(bas?g:g-1).t;
  const parZone=cpCouchesZones(v);
  if(tranche.length)
    o.faute="le foret couperait "+tranche.map(l=>cpNomCouche(l)+(parZone.has(l)?" (zone "+v.net+")":""))
      .join(", ")+", où le signal entre";
  else if(r.res>=di)
    o.faute="moignon résiduel de "+fmt(r.res,2)+" mm pour "+fmt(di,3)+" mm de diélectrique "+
      (bas?"sous ":"sur ")+cpNomCouche(g)+" : "+cpNomCouche(bas?g+1:g-1)+" resterait reliée au fût";
  else if(!(o.prof>0))o.faute="profondeur nulle";
  return o;
}
/* Tous les vias contre-percés de la carte, fautifs compris. */
function cpViasPerces(){
  if(!cpRegles().length)return [];
  const out=[];
  for(const v of S.vias){const c=cpVia(v);if(c)out.push(c);}
  return out;
}
/* Les passes de fabrication : une par face et par couche à garder, comme
   KiCad et Altium sortent leurs fichiers ; dans chacune, un outil par
   diamètre et par profondeur. Les vias fautifs n'y vont pas. */
function cpPaires(){
  const g=new Map();
  for(const c of cpViasPerces()){
    if(c.faute)continue;
    const k=c.cote+"|"+c.garde;
    let e=g.get(k);
    if(!e)g.set(k,e={cote:c.cote,garde:c.garde,outils:new Map(),n:0,res:0});
    const ko=fmt(c.diam,3)+"|"+fmt(c.prof,3);
    if(!e.outils.has(ko))e.outils.set(ko,{diam:c.diam,prof:c.prof,res:c.res,pts:[]});
    e.outils.get(ko).pts.push({x:c.v.x,y:c.v.y});
    e.n++;e.res=Math.max(e.res,c.res);
  }
  return [...g.values()].sort((p,q)=>(p.cote<q.cote?-1:p.cote>q.cote?1:0)||(p.garde-q.garde));
}

/* ==========================================================================
   État
   ========================================================================== */
const S = {
  cu:2,                       // nombre de couches cuivre
  cuL:[],                     // {name,color,vis,plane,net}
  stack:stackDefaults(2),     // empilage physique : épaisseurs, matières, finition
  active:0,                   // couche cuivre active (indice)
  pair:[0,1],                 // paire de couches pour le changement rapide
  show:{silkT:true,silkB:true,edge:true,rats:true,plane:true,drc:true,
        maskT:false,maskB:false,pasteT:false,pasteB:false,ptst:false,
        fabT:false,fabB:false,crtT:false,crtB:false,dwgs:true,cmts:true,user:true,
        mec1:true,mec2:true,mec3:true,mec4:true,mec5:true,mec6:true,mec7:true,mec8:true},
  board:{x:0,y:0,w:100,h:80,pts:null},   // pts = contour libre, sinon rectangle
  fps:[], tracks:[], vias:[], zones:[], cuts:[], holes:[], drawings:[], interdits:[],
  /* `corner` : l'angle imposé aux pistes tracées — « 45 » par défaut, c'est la
     règle de l'art ; « 90 » pour un tracé orthogonal strict, « free » pour un
     angle quelconque. */
  /* `route` : ce que le routeur fait d'un obstacle — « shove » le pousse,
     « walk » le contourne, « mark » le signale et s'arrête. Le défaut est le
     même que celui de KiCad : on pousse. */
  /* `mat` : la matrice des natures de cuivre — une case par couple
     piste/pastille/via/cuivre, en minimum qui s'ajoute à la classe de net.
     Vide d'usine : la classe décide seule tant qu'on n'a rien écrit.
     `short` : autoriser deux nets à se toucher. Faux, évidemment — mais joindre
     deux masses en un point précis est une pratique, et le contrôle n'a alors
     pas à la condamner quinze fois.
     `aspWarn`/`aspMax` : les seuils du rapport d'aspect, que le fabricant
     annonce et qui ne sont donc pas les mêmes partout. */
  rule:{edge:0.4,thermal:0.5,cuMin:0.2,hDessus:null,hDessous:null,dTMax:40,mask:0.05,paste:0.0,viaFinish:"tented",corner:"45",smartPads:true,boucles:true,capaVia:false,
        route:"shove",hole:0.25,mat:{},short:false,
        aspWarn:ASPECT_WARN,aspMax:ASPECT_MAX,mfgProfile:"jlcpcb"},
  classes:[{name:"Défaut",      w:0.3, clr:0.25, via:0.8, drill:0.4},
           {name:"Alimentation",w:0.6, clr:0.25, via:0.9, drill:0.45}],
  netClass:{},                // net → nom de classe ; absent = classe par défaut
  netClassAuto:{},            // net → classe posée d'après le schéma (voir autoClass)
  dpPairs:[],                 // paires différentielles : {id,name,p,n}
  dpSchema:[],                // paires déjà proposées par le schéma, "p|n" (voir autoPairs)
  netBruyants:[],             // nœuds de découpage venus du schéma (voir autoClass)
  variantes:{liste:[],active:""},   // variantes de montage, copiées du schéma (26-variantes.js)
  groupes:[],                       // blocs composants + vias déplacés d'une pièce (27-groupes.js)
  dessin:null,                      // réglages des plans : format, feuilles, cartouche (29-draftsman.js)
  voirRooms:true,                   // affichage des rooms (32-rooms.js) — réglage du profil, pas du document
  contraintes:{classes:{},nets:{},matrice:{},groupes:[],schema:{nets:{},groupes:[]}},  // gestionnaire de contraintes (30-contraintes.js)
  dpRules:[],                 // règles de paire ; vide = la règle d'usine
  scale:5, ox:0, oy:0,
  pousse:false,                       // pousser les boîtiers (57-pousse.js)
  snap:{pad:true,bout:true,milieu:true,axe:true,portee:9}, guides:[],   // accrochage aux objets (56-accrochage.js)
  grid:0.5, showGrid:true, flip:false, contrast:1, faceOpp:1,   // pas d'accrochage au démarrage
  origin:{x:0,y:0}, fabOrigin:false,   // origine utilisateur ; repère des fichiers
  coord:{open:false,mode:"abs"},       // saisie de coordonnées au clavier
  avoid:true,                          // le tracé se tient à distance des obstacles
  mode:"select",
  unite:"mm",                 // affichage seulement : « mm » ou « mil » (Q)
  filtre:{},                  // filtre de sélection : type → false s'il est exclu (46-edition.js)
  sel:{fps:new Set(),tracks:new Set(),vias:new Set(),zones:new Set(),cuts:new Set(),holes:new Set(),drawings:new Set(),interdits:new Set(),edge:false},
  route:null,                 // tracé de piste en cours
  dp:null,                    // tracé de paire différentielle en cours
  zoneDraft:null,             // zone en cours de saisie
  cutDraft:null,              // découpe de zone en cours
  silkDraft:null, silkShape:"line",   // tracé de sérigraphie en cours et forme active (line|rect|aplat|text)
  aplatDraft:null,                     // aplat de sérigraphie en cours de saisie
  meanderDraft:null, meanderOpts:{amplitude:1.5,pitch:1.2,side:0,targetDelta:0}, // accordéons de retard
  hlNet:null,                 // net mis en avant
  hlText:null,                // texte de composant en cours de déplacement
  selRef:null, selPad:null,   // repère cliqué seul (id d'empreinte) ; pastille cliquée {id, k : rang dans padsOf}
  drc:[], drcRun:false, drcSel:null,
  listTab:"nets", onlyUnrouted:false,
  mouse:{x:0,y:0},
  ver:0, nextId:1,
  undo:[], redo:[], dirty:false
};
function touch(){S.ver++;if(typeof histoPlanifier==="function")histoPlanifier();}   // la frise de l'historique suit (58-historique.js)

/* Construit / reconstruit l'empilage en conservant ce qui peut l'être.
   Les pistes des couches supprimées sont ramenées vers la couche voisine :
   perdre du cuivre sans prévenir serait pire que de le déplacer. */
function setCuCount(n,silent){
  const old=S.cu, oldL=S.cuL;
  const L=[];
  for(let i=0;i<n;i++){
    // report des réglages : dessus→dessus, dessous→dessous, internes par rang
    let src=null;
    if(oldL.length){
      if(i===0)src=oldL[0];
      else if(i===n-1)src=oldL[old-1];
      else src=i<=old-2?oldL[i]:null;      // une couche interne nouvelle part des réglages d'usine
    }
    L.push({
      name:(src&&src.custom)?src.name:cuLabel(i,n),
      custom:!!(src&&src.custom),
      color:(src&&src.color&&src.custom)?src.color:cuColor(i,n),
      vis:src?src.vis!==false:true,
      plane:!!(src&&src.plane),
      net:(src&&src.net)||"GND",
      role:coherentRole(src&&src.role,src&&src.plane,(src&&src.net)||""),
      negatif:!!(src&&src.negatif)       // plan écrit en négatif au Gerber (50-couches.js)
    });
  }
  const map=i=>{
    if(i===0)return 0;
    if(i===old-1)return n-1;
    return Math.min(i,n-2)>0?Math.min(i,n-2):0;
  };
  for(const t of S.tracks) t.l=clamp(map(t.l),0,n-1);
  for(const z of S.zones) z.l=clamp(map(z.l),0,n-1);
  for(const c of S.cuts) c.l=clamp(map(c.l),0,n-1);                   // la découpe suit sa zone
  for(const z of S.interdits||[]) if(z.ko&&z.ko.l>=0) z.ko.l=clamp(map(z.ko.l),0,n-1);
  /* les réglages par couche suivent leur couche comme le cuivre : dessus et
     dessous d'abord, les internes par rang ; une couche qui disparaît
     emporte le sien */
  if(old!==n){
    const ordre=k=>k===0||k===old-1?0:1;
    // clés numériques = indices de couche ; les autres (« int », « bas » de parCouche) restent
    const remap=o=>{
      const neuf={};
      for(const k of Object.keys(o))if(!/^\d+$/.test(k))neuf[k]=o[k];
      for(const k of Object.keys(o).filter(k=>/^\d+$/.test(k)).map(Number).filter(k=>k<old).sort((a,b)=>ordre(a)-ordre(b)||a-b)){
        const j=k===0?0:(k===old-1?n-1:(k<n-1?k:-1));
        if(j>=0&&neuf[j]==null)neuf[j]=o[k];
      }
      return neuf;
    };
    for(const c of S.classes){
      if(!c.wL)continue;
      const neuf=remap(c.wL);
      if(Object.keys(neuf).length)c.wL=neuf;else delete c.wL;
    }
    for(const r of S.dpRules)if(r.layers)r.layers=remap(r.layers);
    for(const fp of S.fps)for(const q of fp.pads||[])if(q.parCouche){
      const neuf=remap(q.parCouche);
      if(Object.keys(neuf).length)q.parCouche=neuf;else delete q.parCouche;
    }
    const C=S.contraintes;
    if(C)for(const tab of [C.classes,C.nets])
      for(const k of Object.keys(tab||{})){
        const r=tab[k];
        if(!r||!Array.isArray(r.couches))continue;
        const c=[...new Set(r.couches.filter(i=>i<old).map(i=>i===0?0:(i===old-1?n-1:(i<n-1?i:-1))).filter(i=>i>=0))].sort((a,b)=>a-b);
        if(c.length)r.couches=c;else delete r.couches;
      }
  }
  for(const v of S.vias){
    v.a=clamp(map(v.a),0,n-1); v.b=clamp(map(v.b),0,n-1);
    if(v.a>v.b){const k=v.a;v.a=v.b;v.b=k;}
    if(v.a===v.b){v.a=0;v.b=n-1;}
  }
  S.cu=n; S.cuL=L;
  if(old!==n){
    // les pressages suivent leurs cuivres comme les vias (dessous → dessous) ; stackResize relit ceux qui tiennent
    if(S.stack&&Array.isArray(S.stack.press))
      S.stack.press=S.stack.press.map(p=>p&&typeof p==="object"?{a:map(p.a),b:map(p.b)}:p);
    stackResize(n);                    // l'empilage physique suit le compte
  }
  syncAutoZones();
  S.active=clamp(S.active,0,n-1);
  S.pair=[0,n-1];
  touch();
  if(!silent){buildLayers();buildTabs();refreshPanels();draw();}
}
function layerColor(i){return (S.cuL[i]&&S.cuL[i].color)||cuColor(i,S.cu);}
function activeColor(){return layerColor(S.active);}

/* ==========================================================================
   Repère écran / monde  (la vue « dessous » est un miroir autour du centre
   de la carte : les coordonnées stockées, elles, ne bougent jamais)
   ========================================================================== */
function bcx(){return S.board.x+S.board.w/2;}
function mirX(x){return S.flip?(2*bcx()-x):x;}
function w2s(x,y){return {x:mirX(x)*S.scale+S.ox, y:y*S.scale+S.oy};}
/* zoom maximal, en pixels par millimètre (×20 pour le pourcentage affiché : 8000 %) */
const ZOOM_MAX=400;
function s2w(px,py){
  const X=(px-S.ox)/S.scale;
  return {x:mirX(X), y:(py-S.oy)/S.scale};
}
function setWorld(c,dpr){
  const s=S.scale*dpr;
  if(S.flip)c.setTransform(-s,0,0,s, dpr*(2*bcx()*S.scale+S.ox), dpr*S.oy);
  else c.setTransform(s,0,0,s, dpr*S.ox, dpr*S.oy);
}
/* La grille s'accroche à l'origine utilisateur : la déplacer redresse toute la
   saisie sur un repère choisi, ce qui est tout l'intérêt de la poser. */
function snapTo(v,o){return S.grid>0?r3(Math.round((v-o)/S.grid)*S.grid+o):r3(v);}
function snapX(v){return snapTo(v,S.origin.x);}
function snapY(v){return snapTo(v,S.origin.y);}
function snap(v){return snapX(v);}
/* Accrochage relatif à une ancre hors grille. Les centres de pastilles tombent
   rarement sur le quadrillage : un DIP au pas de 2,54 mm pose ses colonnes à
   3,81 mm de son axe, ce qu'une grille au demi-millimètre ignore. Accrocher la
   suite du tracé au seul quadrillage décalerait la piste de 0,23 mm par rapport
   au centre de la pastille — plus que la largeur de la piste elle-même. Quand
   la case visée est celle de l'ancre, on garde donc l'axe de l'ancre : c'est ce
   que la main visait, et la piste sort droit du centre. */
function snapNear(v,anchor,o){
  if(anchor==null||!(S.grid>0))return snapTo(v,o);
  // l'ancre tient une case à elle, centrée sur son axe : viser cet axe suffit,
  // et les nœuds voisins restent atteignables de part et d'autre
  return Math.abs(v-anchor)<S.grid/2?r3(anchor):snapTo(v,o);
}
function snapXn(v,anchor){return snapNear(v,anchor,S.origin.x);}
function snapYn(v,anchor){return snapNear(v,anchor,S.origin.y);}
/* coordonnées telles que l'utilisateur les lit et les saisit */
function ux(x){return r3(x-S.origin.x);}
function uy(y){return r3(y-S.origin.y);}
function wxu(u){return r3(u+S.origin.x);}
function wyu(u){return r3(u+S.origin.y);}
function px(n){return n/S.scale;}          // n pixels écran, exprimés en mm

/* ==========================================================================
   Empreintes génériques
   La bibliothèque de boîtiers n'est pas dessinée au centième : chaque
   composant reçoit une empreinte paramétrique (puce, rangée, DIP, SOIC,
   quatre côtés, grille de billes). Le nom du boîtier choisi côté schématique
   en fixe le style et les cotes ; à défaut, elles se déduisent du nombre de
   broches. Tout reste modifiable dans le panneau Propriétés.
   ========================================================================== */
const STYLES={
  chip:{n:"Puce 2 pastilles (CMS)", thru:false},
  row :{n:"1 rangée (traversant)",  thru:true },
  dip :{n:"2 rangées DIP (traversant)", thru:true },
  sop :{n:"2 rangées SOIC (CMS)",   thru:false},
  quad:{n:"4 côtés (QFP, QFN)",     thru:false},
  bga :{n:"Grille de billes (BGA)", thru:false}
};
function defaultStyle(pins){
  if(pins<=2)return "chip";
  if(pins<=4)return "row";
  return "dip";
}
function defaultGeom(style){
  if(style==="chip")return {pitch:2.4, span:2.4};
  if(style==="row") return {pitch:2.54,span:2.54};
  if(style==="dip") return {pitch:2.54,span:7.62};
  if(style==="quad")return {pitch:0.5, span:11.1};
  if(style==="bga") return {pitch:0.8, span:0.8};
  return {pitch:1.27,span:5.2};
}
/* --------------------------------------------------------------------------
   Boîtiers nommés
   Le schématique enregistre un boîtier sur chaque composant et le recopie
   dans la netlist : c'est ce nom qui doit décider de l'empreinte à l'import,
   sinon un SOIC-8 arriverait en DIP traversant. La table donne, par famille,
   le style et les cotes ; `pins` fixe le brochage quand le nom ne le porte
   pas (une puce CMS a deux bornes, toujours), `pitch` et `span` acceptent une
   fonction du brochage, et `lead` sert aux boîtiers à quatre côtés, dont
   l'écartement des rangées dépend du nombre de pastilles.
   Les cotes sont celles du pas et de l'écartement des rangées, au dixième de
   millimètre : de quoi router juste, pas de quoi remplacer la fiche du
   fabricant. Les boîtiers de puissance à languette (DPAK, SOT-223…) sont
   ramenés à deux rangées : leurs pastilles y sont, la languette reste à
   ajouter à la main.
   -------------------------------------------------------------------------- */
const PKG_LIB={
  /* puces CMS : le nom code les dimensions en centièmes de pouce */
  "01005":{style:"chip",pins:2,span:0.35},
  "0201":{style:"chip",pins:2,span:0.55},
  "0402":{style:"chip",pins:2,span:0.95},
  "0603":{style:"chip",pins:2,span:1.5},
  "0805":{style:"chip",pins:2,span:1.9},
  "1206":{style:"chip",pins:2,span:3.1},
  "1210":{style:"chip",pins:2,span:3.1},
  "2512":{style:"chip",pins:2,span:6.2},
  /* diodes CMS moulées et cylindriques */
  "SMA":{style:"chip",pins:2,span:5},
  "SMB":{style:"chip",pins:2,span:5.2},
  "SMC":{style:"chip",pins:2,span:7},
  "MELF":{style:"chip",pins:2,span:5},
  "MiniMELF":{style:"chip",pins:2,span:3.2},
  "SOD-123":{style:"chip",pins:2,span:3.6},
  "SOD-323":{style:"chip",pins:2,span:2.4},
  /* SOT-23 : les pattes tombent sur une grille de trois places au pas de
     0,95 mm. Le SOT-23 a ses broches 1 et 2 aux deux extrémités (1,9 mm
     d'écart) et la 3 au milieu d'en face ; le SOT-23-5 a ses broches 1 à 3 à
     gauche, la 4 en face de la 3 et la 5 en face de la 1 — pas de patte au
     milieu à droite. Le calcul à deux rangées ne sait dire ni l'un ni l'autre
     (il resserrait les pattes au pas et recentrait la rangée courte) : les
     pastilles sont donc données, aux cotes du motif TI DBV/DBZ (1,1 × 0,6 mm,
     rangées à 2,6 mm). */
  "SOT-23":{style:"sop",pins:3,pitch:0.95,span:2.6,
    pads:[{n:1,x:-1.3,y:-0.95,w:1.1,h:0.6,shape:"rect",drill:0},
          {n:2,x:-1.3,y:0.95,w:1.1,h:0.6,shape:"rect",drill:0},
          {n:3,x:1.3,y:0,w:1.1,h:0.6,shape:"rect",drill:0}],
    body:{x1:-0.4,y1:-1.65,x2:0.4,y2:1.65}},
  "SOT-23-5":{style:"sop",pins:5,pitch:0.95,span:2.6,
    pads:[{n:1,x:-1.3,y:-0.95,w:1.1,h:0.6,shape:"rect",drill:0},
          {n:2,x:-1.3,y:0,w:1.1,h:0.6,shape:"rect",drill:0},
          {n:3,x:-1.3,y:0.95,w:1.1,h:0.6,shape:"rect",drill:0},
          {n:4,x:1.3,y:0.95,w:1.1,h:0.6,shape:"rect",drill:0},
          {n:5,x:1.3,y:-0.95,w:1.1,h:0.6,shape:"rect",drill:0}],
    body:{x1:-0.4,y1:-1.65,x2:0.4,y2:1.65}},
  /* autres petits boîtiers CMS : deux rangées, la rangée impaire recentrée */
  "SOT-89":{style:"sop",pins:3,pitch:1.5,span:3},
  "SOT-223":{style:"sop",pins:4,pitch:2.3,span:6.3},
  /* puissance : la languette n'est pas dessinée */
  "TO-252":{style:"sop",pins:3,pitch:2.3,span:6.5},
  "TO-263":{style:"sop",pins:3,pitch:2.54,span:8.6},
  "TO-92":{style:"row",pins:3,pitch:2.54},
  "TO-220":{style:"row",pins:3,pitch:2.54},
  "TO-247":{style:"row",pins:3,pitch:5.45},
  /* CI à deux rangées : au delà de 16 broches, le SOIC passe en large */
  "SOIC":{style:"sop",pitch:1.27,span:n=>n>16?9.4:5.4},
  "SOP":{style:"sop",pitch:1.27,span:n=>n>16?9.4:5.4},
  "SSOP":{style:"sop",pitch:0.65,span:5.7},
  "TSSOP":{style:"sop",pitch:0.65,span:5.9},
  "MSOP":{style:"sop",pitch:n=>n>=10?0.5:0.65,span:4.4},   // MSOP-8 : 0,65 ; MSOP-10 et plus : 0,5
  "DFN":{style:"sop",pitch:0.5,span:2.6},
  "DIP":{style:"dip",pitch:2.54,span:n=>n>=32?15.24:7.62},
  /* quatre côtés : à pattes (QFP) ou sans pattes (QFN, PLCC) */
  "LQFP":{style:"quad",pitch:n=>n<=44?0.8:0.5,lead:3.6},
  "TQFP":{style:"quad",pitch:n=>n<=44?0.8:0.5,lead:3.6},
  "QFP":{style:"quad",pitch:n=>n<=44?0.8:0.5,lead:3.6},
  "PQFP":{style:"quad",pitch:n=>n<=44?0.8:0.5,lead:3.6},
  "QFN":{style:"quad",pitch:n=>n<=32?0.5:0.4,lead:1.1},
  "PLCC":{style:"quad",pitch:1.27,lead:3},
  "LCC":{style:"quad",pitch:1.27,lead:2},
  /* billes : le pas fait tout, la grille se remplit en lignes */
  "BGA":{style:"bga",pitch:0.8},
  "WLCSP":{style:"bga",pitch:0.4},
  "CSP":{style:"bga",pitch:0.5},
  /* points de test et perçages métallisés */
  "Trou metalise diam. trou 1.2mm - dim. plated 2.54mmx1.6mm":{
    style:"row", pins:1, pitch:2.54, span:2.54,
    pads:[{n:1, x:0, y:0, w:2.54, h:1.6, shape:"oval", drill:1.2}]
  },
  "Trou metalise":{
    style:"row", pins:1, pitch:2.54, span:2.54,
    pads:[{n:1, x:0, y:0, w:2.54, h:1.6, shape:"oval", drill:1.2}]
  },
  "TP-PTH":{
    style:"row", pins:1, pitch:2.54, span:2.54,
    pads:[{n:1, x:0, y:0, w:2.54, h:1.6, shape:"oval", drill:1.2}]
  },
  /* Barrettes 2,54 mm */
  "HEADER-2.54":{style:"row",pitch:2.54,span:2.54},
  "HEADER-2.54-1X2":{style:"row",pins:2,pitch:2.54,span:2.54},
  "HEADER-2.54-1X3":{style:"row",pins:3,pitch:2.54,span:2.54},
  "HEADER-2.54-1X4":{style:"row",pins:4,pitch:2.54,span:2.54},
  "HEADER-2.54-1X6":{style:"row",pins:6,pitch:2.54,span:2.54},
  "HEADER-2.54-1X8":{style:"row",pins:8,pitch:2.54,span:2.54},
  "HEADER-2.54-2X":{style:"dip",pitch:2.54,span:2.54},
  "HEADER-2.54-2X5":{style:"dip",pins:10,pitch:2.54,span:2.54},
  /* Barrettes 1,27 mm */
  "HEADER-1.27":{style:"row",pitch:1.27,span:1.27},
  "HEADER-1.27-1X2":{style:"row",pins:2,pitch:1.27,span:1.27},
  "HEADER-1.27-1X3":{style:"row",pins:3,pitch:1.27,span:1.27},
  "HEADER-1.27-1X4":{style:"row",pins:4,pitch:1.27,span:1.27},
  "HEADER-1.27-1X6":{style:"row",pins:6,pitch:1.27,span:1.27},
  "HEADER-1.27-1X8":{style:"row",pins:8,pitch:1.27,span:1.27},
  "HEADER-1.27-2X":{style:"dip",pitch:1.27,span:1.27},
  "HEADER-1.27-2X5":{style:"dip",pins:10,pitch:1.27,span:1.27},
  /* Diodes CMS */
  "SOD-523":{style:"chip",pins:2,span:1.6},
  "SOT-23-6":{style:"sop",pins:6,pitch:0.95,span:2.6},
  /* Connecteurs USB */
  "USB-C-6P":{
    style:"row", pins:5, pitch:0.5, span:3.0,
    pads:[
      {n:1, x:-1.25, y:-2.5, w:0.6, h:1.2, shape:"rect", drill:0},
      {n:1, x:1.25,  y:-2.5, w:0.6, h:1.2, shape:"rect", drill:0},
      {n:2, x:-2.75, y:-2.5, w:0.8, h:1.2, shape:"rect", drill:0},
      {n:2, x:2.75,  y:-2.5, w:0.8, h:1.2, shape:"rect", drill:0},
      {n:3, x:-0.5,  y:-2.5, w:0.4, h:1.2, shape:"rect", drill:0},
      {n:4, x:0.5,   y:-2.5, w:0.4, h:1.2, shape:"rect", drill:0},
      {n:5, x:-4.3,  y:-2.0, w:1.6, h:2.0, shape:"oval", drill:0.9},
      {n:5, x:4.3,   y:-2.0, w:1.6, h:2.0, shape:"oval", drill:0.9},
      {n:5, x:-4.3,  y:2.2,  w:1.6, h:2.0, shape:"oval", drill:0.9},
      {n:5, x:4.3,   y:2.2,  w:1.6, h:2.0, shape:"oval", drill:0.9}
    ],
    body:{x1:-4.5, y1:-3.5, x2:4.5, y2:3.5}
  },
  "USB-C-16P":{
    style:"row", pins:8, pitch:0.5, span:3.0,
    pads:[
      {n:2, x:-2.75, y:-2.5, w:0.6,  h:1.2, shape:"rect", drill:0},
      {n:7, x:-2.25, y:-2.5, w:0.35, h:1.2, shape:"rect", drill:0},
      {n:1, x:-1.75, y:-2.5, w:0.5,  h:1.2, shape:"rect", drill:0},
      {n:5, x:-1.25, y:-2.5, w:0.35, h:1.2, shape:"rect", drill:0},
      {n:4, x:-0.75, y:-2.5, w:0.35, h:1.2, shape:"rect", drill:0},
      {n:3, x:-0.25, y:-2.5, w:0.35, h:1.2, shape:"rect", drill:0},
      {n:4, x:0.25,  y:-2.5, w:0.35, h:1.2, shape:"rect", drill:0},
      {n:3, x:0.75,  y:-2.5, w:0.35, h:1.2, shape:"rect", drill:0},
      {n:6, x:1.25,  y:-2.5, w:0.35, h:1.2, shape:"rect", drill:0},
      {n:1, x:1.75,  y:-2.5, w:0.5,  h:1.2, shape:"rect", drill:0},
      {n:7, x:2.25,  y:-2.5, w:0.35, h:1.2, shape:"rect", drill:0},
      {n:2, x:2.75,  y:-2.5, w:0.6,  h:1.2, shape:"rect", drill:0},
      {n:8, x:-4.3,  y:-2.0, w:1.6,  h:2.0, shape:"oval", drill:0.9},
      {n:8, x:4.3,   y:-2.0, w:1.6,  h:2.0, shape:"oval", drill:0.9},
      {n:8, x:-4.3,  y:2.2,  w:1.6,  h:2.0, shape:"oval", drill:0.9},
      {n:8, x:4.3,   y:2.2,  w:1.6,  h:2.0, shape:"oval", drill:0.9}
    ],
    body:{x1:-4.5, y1:-3.5, x2:4.5, y2:3.5}
  },
  "MICRO-USB-B":{
    style:"row", pins:6, pitch:0.65, span:2.6,
    pads:[
      {n:1, x:-1.3,  y:-2.0, w:0.4, h:1.35, shape:"rect", drill:0},
      {n:2, x:-0.65, y:-2.0, w:0.4, h:1.35, shape:"rect", drill:0},
      {n:3, x:0,     y:-2.0, w:0.4, h:1.35, shape:"rect", drill:0},
      {n:4, x:0.65,  y:-2.0, w:0.4, h:1.35, shape:"rect", drill:0},
      {n:5, x:1.3,   y:-2.0, w:0.4, h:1.35, shape:"rect", drill:0},
      {n:6, x:-3.5,  y:-1.5, w:1.6, h:1.8,  shape:"oval", drill:0.9},
      {n:6, x:3.5,   y:-1.5, w:1.6, h:1.8,  shape:"oval", drill:0.9},
      {n:6, x:-3.5,  y:2.0,  w:1.6, h:1.8,  shape:"oval", drill:0.9},
      {n:6, x:3.5,   y:2.0,  w:1.6, h:1.8,  shape:"oval", drill:0.9}
    ],
    body:{x1:-3.8, y1:-3.0, x2:3.8, y2:3.0}
  }
};
/* ==========================================================================
   Bibliothèque d'empreintes centralisée (LIB)
   ========================================================================== */
const PCB_LIB_CACHE = new Map();

// Liste par défaut des empreintes issues de LIB/lib_empreinte_pcb
const PCB_LIB_DEFAUT = [
  "01005", "0201", "0402", "0603", "0805", "1206", "1210", "1812", "2512",
  "SMA", "SMB", "SMC", "MELF", "MiniMELF", "SOD-123", "SOD-323", "SOD-523",
  "SOT-23", "SOT-23-5", "SOT-23-6", "SOT-89", "SOT-223", "SC-70", "SC-70-5", "SC-70-6",
  "DIP-4", "DIP-6", "DIP-8", "DIP-14", "DIP-16", "DIP-18", "DIP-20", "DIP-24", "DIP-28", "DIP-32", "DIP-40",
  "SOIC-8", "SOIC-14", "SOIC-16", "SOIC-20", "SOIC-24", "SOIC-28",
  "TSSOP-8", "TSSOP-14", "TSSOP-16", "TSSOP-20", "TSSOP-24", "TSSOP-28",
  "SSOP-14", "SSOP-16", "SSOP-20", "SSOP-28", "MSOP-8", "MSOP-10",
  "DFN-8", "DFN-10", "WSON-8",
  "QFN-16", "QFN-20", "QFN-24", "QFN-28", "QFN-32", "QFN-40", "QFN-48", "QFN-64",
  "TQFP-32", "TQFP-44", "LQFP-48", "LQFP-64", "LQFP-100",
  "BGA-16", "BGA-64", "BGA-100", "BGA-256",
  "TO-92", "TO-220", "TO-247", "TO-252", "TO-263",
  "HEADER-2.54-1x2", "HEADER-2.54-1x3", "HEADER-2.54-1x4", "HEADER-2.54-1x6", "HEADER-2.54-1x8", "HEADER-2.54-2x5",
  "HEADER-1.27-1x2", "HEADER-1.27-1x3", "HEADER-1.27-1x4", "HEADER-1.27-1x6", "HEADER-1.27-1x8", "HEADER-1.27-2x5",
  "USB-C-6P", "USB-C-16P", "MICRO-USB-B",
  "TP-PTH", "TP-SMD", "Trou-metalise-1.2mm"
];

let PCB_LIB_LIST = [...PCB_LIB_DEFAUT];

async function pcbChargerCatalogueEmpreintes(){
  try {
    const res = await fetch("/api/lib/fichiers");
    if(res.ok){
      const data = await res.json();
      if(Array.isArray(data.pcb) && data.pcb.length > 0){
        const list = data.pcb.map(f => f.replace(/\.json$/i, ""));
        PCB_LIB_LIST = Array.from(new Set([...list, ...PCB_LIB_DEFAUT])).sort((a,b)=>a.localeCompare(b,"fr",{numeric:true}));
      }
    }
  } catch(_) {}
}

function pcbObtenirEmpreinteLib(pkg){
  if(!pkg) return null;
  const cle = pkgKey(pkg);
  // une Map, lue par get : « constructor » ou « keys » n'y trouvent rien d'hérité
  const def = PCB_LIB_CACHE.get(cle) || PCB_LIB_CACHE.get(pkg);
  if(def) return def;

  // « SOT23-5 » sur la carte, « SOT-23-5.json » dans la LIB : le fichier de même clé
  const memeCle = PCB_LIB_LIST.find(n => pkgKey(n) === cle);
  const nomFichier = pkg.endsWith(".json") ? pkg : ((memeCle || pkg) + ".json");
  return fetch("/api/lib/fichier?type=pcb&nom=" + encodeURIComponent(nomFichier))
    .then(res => res.ok ? res.json() : null)
    .then(data => {
      if(!data) return null;
      const contenu = data.data !== undefined ? data.data : data.contenu;
      if(contenu && typeof contenu === "object"){
        PCB_LIB_CACHE.set(cle, contenu);
        return contenu;
      }
      return null;
    })
    .catch(() => null);
}

function pcbAppliquerDefEmpreinte(fp, pkgName, def){
  if(!fp || !pkgName || !def) return false;
  // l'empreinte de la LIB remplace les pastilles : les pistes suivent leur numéro
  if(typeof fpReshape==="function")
    return fpReshape(fp,()=>pcbAppliquerDefEmpreinteBrut(fp,pkgName,def));
  return pcbAppliquerDefEmpreinteBrut(fp,pkgName,def);
}
function pcbAppliquerDefEmpreinteBrut(fp, pkgName, def){
  // Conserver les associations de net existantes par numéro de broche
  const netMap = {};
  if(fp.nets && typeof fp.nets === "object"){
    for(const [n, net] of Object.entries(fp.nets)){
      if(net) netMap[n] = net;
    }
  }
  /* fp.nets seul fait foi : un q.net laissé sur une pastille n'est plus tenu à jour par
     l'ECO et rétablissait d'anciens nets. Les noms de broche (A, K…) que la LIB ne
     donne pas suivent leur numéro, sans quoi l'ECO décâblait la broche nommée. */
  const nomMap = {};
  if(Array.isArray(fp.pads)){
    for(const q of fp.pads){
      if(q.nom && q.n) nomMap[q.n] = q.nom;
    }
  }

  /* La définition est un fichier de la LIB : même lecture défensive que la pose
     par netliste (normFpDef, 08-empreinte.js). Prise brute, une pastille nulle
     ou un nombre de broches absurde laissait l'empreinte à moitié refaite, un
     corps aux bords inversés passait tel quel, et les traits de sérigraphie
     dessinés dans la Gestion LIB (« lines ») restaient dans le fichier. */
  const d = typeof def === "object" ? normFpDef(Object.assign({}, def, {name: def.name || pkgName})) : null;
  if(d && d.pads){
    fp.pkg = pkgName;
    fp.style = d.style;
    fp.pitch = d.pitch;
    fp.span = d.span;
    fp.pads = d.pads.map(padClone);
    for(const q of fp.pads){
      if(q.nom == null && nomMap[q.n]) q.nom = nomMap[q.n];
    }
    if(!fp.nets) fp.nets = {};
    for(const [n, net] of Object.entries(netMap)){
      fp.nets[n] = net;
    }
    if(d.body) fp.body = d.body;
    else delete fp.body;               // sans corps : celui des pastilles (bodyOf), pas celui de l'ancienne forme
    fpTrousDe(fp, d);
    fpDessinsDef(fp, d);
    fpSyncPins(fp);
    fp.lib = pkgName;                  // la source des pastilles a changé : le contrôle « différente de la LIB » compare à celle-ci
    return true;
  }
  fp.pkg = pkgName;
  return applyPkgGeom(fp);
}

function pcbAppliquerEmpreinteLib(fp, pkgName){
  if(!fp || !pkgName) return false;
  const def = pcbObtenirEmpreinteLib(pkgName);
  if(def && typeof def.then === "function"){
    return def.then(d => pcbAppliquerDefEmpreinte(fp, pkgName, d));
  }
  return pcbAppliquerDefEmpreinte(fp, pkgName, def);
}

/* Clé de comparaison : majuscules, surnom entre parenthèses écarté (le
   schématique propose « TO-252 (DPAK) »), séparateurs ignorés. « SOT-23-5 »,
   « SOT23-5 » et « sot 23 5 » désignent alors le même boîtier à cinq broches. */
function pkgKey(s){
  return String(s==null?"":s).toUpperCase()
    .replace(/\([^)]*\)/g," ").replace(/[^A-Z0-9]+/g,"");
}
function quadSide(pins){return Math.max(1,Math.ceil(pins/4));}
/* Nom de boîtier → empreinte, ou null si le nom est hors table : l'appelant
   retombe alors sur le style déduit du brochage. Le brochage porté par le nom
   (« SOIC-8 ») l'emporte sur celui de la table, et `pinsHint` — le plus grand
   numéro de broche vu dans la netlist — ne peut que l'augmenter : une broche
   câblée ne doit jamais se retrouver sans pastille. */
function pkgGeom(pkg,pinsHint){
  const key=pkgKey(pkg);
  if(!key)return null;

  // 1. Recherche dans le cache de la bibliothèque centralisée LIB
  // une définition LIB vient d'un fichier : relue comme les autres (normFpDef, 08-empreinte.js)
  const brut = PCB_LIB_CACHE.get(key) || PCB_LIB_CACHE.get(pkg);
  const libDef = brut && typeof brut === "object"
    ? (typeof normFpDef === "function" ? normFpDef({...brut, name: brut.name || pkg}) : brut) : null;
  if(libDef){
    const g={
        style:libDef.style||"chip",
        pitch:libDef.pitch||1.0,
        span:libDef.span||1.0,
        pins:Math.max(pinsHint|0,libDef.pins||(libDef.pads?libDef.pads.length:2)),
        pkg:libDef.name||pkg
      };
      if(Array.isArray(libDef.pads))g.pads=libDef.pads.map(padClone);
      if(libDef.body)g.body={...libDef.body};
      if(libDef.holes)g.holes=libDef.holes;
      return g;
  }

  let hit=null;
  for(const name of Object.keys(PKG_LIB)){
    const k=pkgKey(name);
    if(!key.startsWith(k))continue;
    const rest=key.slice(k.length);
    let extraPins=0;
    if(rest){
      if(/^\d+$/.test(rest))extraPins=+rest;
      else if(/^1X\d+$/.test(rest))extraPins=+rest.slice(2);
      else if(/^2X\d+$/.test(rest))extraPins=(+rest.slice(2))*2;
      else continue;
    }
    if(!hit||k.length>hit.k.length)hit={k:k,name:name,pins:extraPins};
  }
  if(!hit)return null;
  const d=PKG_LIB[hit.name];
  const basePins=(hit.name.endsWith("-2X")&&hit.pins)?hit.pins*2:(hit.pins||d.pins||0);
  const pins=clamp(Math.max(basePins,pinsHint|0)||2,1,4096);
  const pitch=Math.max(0.05,r3(typeof d.pitch==="function"?d.pitch(pins):
    (d.pitch!=null?d.pitch:(d.span||2.4))));
  let span=typeof d.span==="function"?d.span(pins,pitch):d.span;
  if(span==null)
    span=d.style==="quad"?(quadSide(pins)-1)*pitch+(d.lead||2):
         d.style==="bga" ?pitch:defaultGeom(d.style).span;
  const out={style:d.style,pitch:pitch,span:Math.max(0.05,r3(span)),pins:pins,pkg:hit.name};
  /* Pastilles données : elles ne valent que pour le brochage de la table. Un
     nom qui en annonce un autre (« SOT-23-8 »), ou une broche câblée au-delà,
     retombe sur le calcul — une broche câblée ne reste jamais sans pastille. */
  if(d.pads&&(!d.pins||pins===d.pins)){
    out.pads=d.pads.map(padClone);
    if(d.body)out.body={...d.body};
  }
  return out;
}
/* Style et cotes d'un composant : le boîtier nommé d'abord, le brochage
   ensuite. Point de passage unique entre « SOIC-8 » et des pastilles. */
function fpGeomFor(pkg,pins){
  const n=Math.max(1,pins|0);
  const g=pkgGeom(pkg,n);
  if(g)return g;
  const style=defaultStyle(n), d=defaultGeom(style);
  return {style:style,pitch:d.pitch,span:d.span,pins:n};
}
/* Plus haut numéro de broche câblé : le brochage peut se réduire quand le
   boîtier change, jamais en dessous de ce qui porte un net. */
function fpWiredPins(fp){
  let m=0;
  for(const k of Object.keys(fp.nets||{})){const n=+k;if(n>m&&fp.nets[k])m=n;}
  return m;
}
/* Repose une empreinte existante sur son boîtier. Boîtier hors table : rien ne
   bouge, le réglage fait à la main garde le dernier mot. */
/* Les pastilles refaites d'après le boîtier : les pistes accrochées suivent
   leur numéro de pastille (`fpReshape`, 25-liens.js). */
function applyPkgGeom(fp){
  return typeof fpReshape==="function"?fpReshape(fp,()=>applyPkgGeomBrut(fp)):applyPkgGeomBrut(fp);
}
function applyPkgGeomBrut(fp){
  const g=pkgGeom(fp.pkg,fpWiredPins(fp));
  if(!g)return false;
  if(fpFree(fp)&&!g.pads)return false;
  fp.style=g.style;fp.pitch=g.pitch;fp.span=g.span;fp.pins=g.pins;
  fpTrousDe(fp,g);
  if(g.pads){
    fp.pads=g.pads.map(padClone);
    if(g.body)fp.body={...g.body};
    fp.lib=g.pkg;
    fpSyncPins(fp);
  }else if(!fpFree(fp)){
    delete fp.pads;delete fp.body;
  }
  return true;
}
function mkFp(ref,value,pkg,pins){
  const g=fpGeomFor(pkg,pins);
  const fp={id:S.nextId++, ref:ref||("U"+S.nextId), value:value||"", pkg:pkg||"",
          pins:g.pins, style:g.style, pitch:g.pitch, span:g.span,
          x:0, y:0, rot:0, side:0, nets:{}};
  if(g.pads){
    fp.pads=g.pads.map(padClone);
    if(g.body)fp.body={...g.body};
    /* pastilles venues de la table, pas dessinées à la main : un changement
       de boîtier au schéma les refait (comme celles de la LIB) */
    fp.lib=g.pkg;
    fpSyncPins(fp);
  }
  if(g.holes)fpTrousDe(fp,g);
  return fp;
}
function mkHole(x,y,d){
  return {id:S.nextId++, x:r3(x||0), y:r3(y||0), d:r3(d||3.2), locked:false};
}
function holeBBox(h){
  const r=(h&&h.d?h.d:3.2)/2, a=h&&h.w>h.d?axePercage(h):{x1:h.x,y1:h.y,x2:h.x,y2:h.y};   // une fente : jusqu'à ses bouts
  return {x1:Math.min(a.x1,a.x2)-r, y1:Math.min(a.y1,a.y2)-r, x2:Math.max(a.x1,a.x2)+r, y2:Math.max(a.y1,a.y2)+r};
}
/* pastilles en coordonnées locales, dans l'ordre des numéros de broche */
/* --------------------------------------------------------------------------
   Empreintes dessinées à la main
   Une empreinte reste paramétrique aussi longtemps que ses trois cotes
   suffisent : style, pas, écartement. Dès qu'une pastille est déplacée,
   retaillée ou percée à part, la liste explicite `fp.pads` prend le relais et
   les cotes génériques ne commandent plus rien — c'est la disposition
   « libre » du brochage schématique, transposée au cuivre. `fp.body` fait de
   même pour le rectangle de sérigraphie.

   Une pastille libre porte exactement ce que padsOf() produit : numéro de
   broche, centre, dimensions, forme, perçage. Le numéro est l'identité de la
   patte — c'est lui qui porte le net — et non son rang dans la liste : on
   peut donc supprimer la pastille 3 sans renuméroter les suivantes.
   -------------------------------------------------------------------------- */
/* ---------- formes de pastille ----------
   Quatre formes, un seul paramètre : le rayon des coins. Le rectangle adouci
   est celui des empreintes calculées — c'est la forme des plages brasées d'un
   boîtier CMS réel, et elle reste la valeur par défaut. Les angles droits, le
   rond et l'oblong s'obtiennent en poussant ce rayon à 0, au maximum, ou à la
   moitié du petit côté. Un carré est un rectangle dont les deux côtés sont
   égaux : le bouton « Carré » de la fenêtre d'empreinte les recopie l'un sur
   l'autre, il n'y a pas de forme de plus pour cela. */
const PAD_SHAPES={
  rect   :"Rectangle (coins adoucis)",
  sharp  :"Rectangle (angles droits)",
  oval   :"Oblong (bouts ronds)",
  circ   :"Rond",
  chamfer:"Rectangle chanfreiné",
  poly   :"Polygone arbitraire"
};
/* Forme inconnue — fichier d'une autre version, .json retouché — : le
   rectangle adouci, celle qu'ont toujours eue les empreintes calculées. */
function padShape(s){return PAD_SHAPES[s]?s:"rect";}
function padRadius(shape,w,h){
  if(shape==="sharp"||shape==="chamfer"||shape==="poly")return 0;
  if(shape==="oval") return Math.min(w,h)/2;
  return Math.min(w,h)*0.22;
}
function padChamferVal(q){
  if(q&&q.chamfer!=null)return q.chamfer;
  return Math.min((q&&q.w)||1,(q&&q.h)||1)*0.25;
}
/* Calcule les sommets locaux d'un rectangle chanfreiné.
   corners: "pin1" pour chanfreiner uniquement le coin 0 (haut-gauche), ou [c0, c1, c2, c3],
   ou null/undefined pour les 4 coins. */
function padChamferPts(w,h,chamfer,corners){
  const c=Math.max(0,Math.min(chamfer!=null?chamfer:Math.min(w,h)*0.25,w/2,h/2));
  if(c<=1e-6){
    return [{x:-w/2,y:-h/2},{x:w/2,y:-h/2},{x:w/2,y:h/2},{x:-w/2,y:h/2}];
  }
  let c0=true,c1=true,c2=true,c3=true;
  if(corners==="pin1"){c1=c2=c3=false;}
  else if(Array.isArray(corners)){
    c0=!!corners[0];c1=!!corners[1];c2=!!corners[2];c3=!!corners[3];
  }
  const pts=[];
  if(c0)pts.push({x:-w/2+c,y:-h/2});
  else pts.push({x:-w/2,y:-h/2});

  if(c1){
    pts.push({x:w/2-c,y:-h/2});
    pts.push({x:w/2,y:-h/2+c});
  }else pts.push({x:w/2,y:-h/2});

  if(c2){
    pts.push({x:w/2,y:h/2-c});
    pts.push({x:w/2-c,y:h/2});
  }else pts.push({x:w/2,y:h/2});

  if(c3){
    pts.push({x:-w/2+c,y:h/2});
    pts.push({x:-w/2,y:h/2-c});
  }else pts.push({x:-w/2,y:h/2});

  if(c0)pts.push({x:-w/2,y:-h/2+c});
  return pts;
}
/* Décalage / dilatation d'un polygone de 'g' unités vers l'extérieur (ou intérieur si g < 0) */
function polyOffset(pts,g){
  if(!pts||pts.length<3||Math.abs(g)<1e-6)return pts?pts.map(p=>({x:p.x,y:p.y})):[];
  let area=0;
  for(let i=0,j=pts.length-1;i<pts.length;j=i++){
    area+=(pts[j].x*pts[i].y-pts[i].x*pts[j].y);
  }
  const sign=area>0?1:-1;
  const out=[], N=pts.length;
  for(let i=0;i<N;i++){
    const prev=pts[(i-1+N)%N], curr=pts[i], next=pts[(i+1)%N];
    const dx1=curr.x-prev.x, dy1=curr.y-prev.y;
    const l1=Math.hypot(dx1,dy1)||1e-6;
    const n1x=dy1/l1*sign, n1y=-dx1/l1*sign;
    const dx2=next.x-curr.x, dy2=next.y-curr.y;
    const l2=Math.hypot(dx2,dy2)||1e-6;
    const n2x=dy2/l2*sign, n2y=-dx2/l2*sign;
    const bnx=n1x+n2x, bny=n1y+n2y;
    const bl=Math.hypot(bnx,bny);
    if(bl<1e-6){
      out.push({x:curr.x+n1x*g,y:curr.y+n1y*g});
    }else{
      const cosHalf=(n1x*(bnx/bl)+n1y*(bny/bl));
      const miterDist=g/(cosHalf>0.1?cosHalf:0.1);
      const clampedDist=Math.max(-3*Math.abs(g),Math.min(3*Math.abs(g),miterDist));
      out.push({x:curr.x+(bnx/bl)*clampedDist,y:curr.y+(bny/bl)*clampedDist});
    }
  }
  return out;
}
/* Distance signée d'un point à un polygone : négative à l'intérieur, positive à l'extérieur */
function ptPolyDist(px,py,pts){
  if(!pts||pts.length<3)return 0;
  let minDist=Infinity;
  for(let i=0,j=pts.length-1;i<pts.length;j=i++){
    const d=segDist(px,py,pts[j].x,pts[j].y,pts[i].x,pts[i].y);
    if(d<minDist)minDist=d;
  }
  let inside=false;
  for(let i=0,j=pts.length-1;i<pts.length;j=i++){
    const xi=pts[i].x, yi=pts[i].y;
    const xj=pts[j].x, yj=pts[j].y;
    const intersect=((yi>py)!==(yj>py))&&(px<(xj-xi)*(py-yi)/(yj-yi+1e-12)+xi);
    if(intersect)inside=!inside;
  }
  return inside?-minDist:minDist;
}
/* Retourne les sommets d'une pastille en coordonnées carte (monde), dilatée de grow */
function padWorldPts(q,grow){
  const g=grow||0;
  let localPts;
  if(q.shape==="poly"&&Array.isArray(q.pts)&&q.pts.length>=3){
    localPts=polyOffset(q.pts,g);
  }else if(q.shape==="chamfer"){
    // l'arête du chanfrein recule de g sur sa normale : le chanfrein grandit de g·(2−√2), pas de g
    const ch=(q.chamfer!=null?q.chamfer:padChamferVal(q))+g*(2-Math.SQRT2);
    localPts=padChamferPts(q.w+2*g,q.h+2*g,ch,q.chamferCorners);
  }else if(q.shape==="circ"){
    const r=Math.max(q.w,q.h)/2+g;
    localPts=[];
    for(let i=0;i<24;i++){
      const a=i*Math.PI*2/24;
      localPts.push({x:r*Math.cos(a),y:r*Math.sin(a)});
    }
  }else if(q.shape==="oval"){
    /* couchée (grand axe en x), puis dressée d'un quart de tour si h>w */
    const w=q.w+2*g, h=q.h+2*g, r=Math.min(w,h)/2, d=Math.max(w,h)/2-r;
    localPts=[];
    for(let i=0;i<=12;i++){
      const a=-Math.PI/2+Math.PI*i/12;
      localPts.push({x:d+r*Math.cos(a),y:r*Math.sin(a)});
    }
    for(let i=0;i<=12;i++){
      const a=Math.PI/2+Math.PI*i/12;
      localPts.push({x:-d+r*Math.cos(a),y:r*Math.sin(a)});
    }
    if(h>w)localPts=localPts.map(p=>({x:-p.y,y:p.x}));
  }else{
    const w=q.w+2*g, h=q.h+2*g;
    localPts=[{x:-w/2,y:-h/2},{x:w/2,y:-h/2},{x:w/2,y:h/2},{x:-w/2,y:h/2}];
  }
  const ca=Math.cos(q.rot||0), sa=Math.sin(q.rot||0);
  return localPts.map(p=>({x:q.x+p.x*ca-p.y*sa, y:q.y+p.x*sa+p.y*ca}));
}
/* Les pastilles dessinées de l'empreinte, ou null si elle est calculée. Une
   liste vide est une empreinte SANS CUIVRE (trou de fixation, logo, mire) :
   aucune pastille, rien n'en est inventé. */
function fpFree(fp){
  return (fp&&Array.isArray(fp.pads))?fp.pads:null;
}
function fpSansCuivre(fp){const f=fpFree(fp);return !!f&&!f.length;}
/* Copie normalisée d'une pastille. */
function padClone(q){
  const out={n:Math.max(1,Math.round(q.n)||1), x:r4(q.x), y:r4(q.y),
             w:Math.max(0.05,r4(q.w)), h:Math.max(0.05,r4(q.h)),
             shape:padShape(q.shape), drill:Math.max(0,r4(q.drill||0)),
             rot:padRot(q.rot)};
  if(q.shape==="poly"&&Array.isArray(q.pts)){
    out.pts=q.pts.map(p=>({x:r4(p.x!=null?p.x:p[0]||0), y:r4(p.y!=null?p.y:p[1]||0)}));
  }
  if(q.shape==="chamfer"||q.chamfer!=null){
    out.chamfer=q.chamfer!=null?r4(q.chamfer):r4(Math.min(out.w,out.h)*0.25);
    if(q.chamferCorners)out.chamferCorners=Array.isArray(q.chamferCorners)?[...q.chamferCorners]:q.chamferCorners;
  }
  if(q.thermalSpokes!=null)out.thermalSpokes=clamp(Math.round(q.thermalSpokes),1,8);
  if(q.thermalAngle!=null)out.thermalAngle=padRot(q.thermalAngle);
  if(q.thermalWidth!=null)out.thermalWidth=Math.max(0.05,r4(q.thermalWidth));
  if(q.thermalGap!=null)out.thermalGap=Math.max(0,r4(q.thermalGap));
  if(LIAISONS_PASTILLE.includes(q.connexion))out.connexion=q.connexion;
  const nom=padNom(q.nom);
  if(nom||typeof q.nom==="string")out.nom=nom;   // nom vide : pastille sans numéro (KiCad), gardée telle
  if(q.slot>out.drill&&out.drill>0)out.slot=r4(q.slot);
  if(q.clr>0)out.clr=r4(Math.min(q.clr,50));     // isolement propre (mm) : le plus grand avec celui de la classe s'applique
  /* masque et pâte propres à la pastille (carte importée) */
  if(q.mask!=null&&isFinite(q.mask))out.mask=r4(q.mask);
  if(q.noMask)out.noMask=true;
  if(q.paste!=null&&isFinite(q.paste))out.paste=r4(q.paste);
  if(q.noPaste)out.noPaste=true;
  if(q.parCouche&&typeof q.parCouche==="object"){
    const pc={};
    for(const k in q.parCouche){
      const o=q.parCouche[k];
      if(!o)continue;
      const e={shape:o.shape==="aucune"?"aucune":padShape(o.shape)};
      if(e.shape!=="aucune"){
        e.w=Math.max(0.05,r4(o.w||q.w));e.h=Math.max(0.05,r4(o.h||q.h));
        if(e.shape==="poly"&&Array.isArray(o.pts))e.pts=o.pts.map(p=>({x:r4(p.x),y:r4(p.y)}));
        if(o.chamfer!=null)e.chamfer=r4(o.chamfer);
      }
      pc[k]=e;
    }
    if(Object.keys(pc).length)out.parCouche=pc;
  }
  return out;
}
/* LA PASTILLE TELLE QU'ELLE EST SUR LA COUCHE `l`. Une pastille traversante
   n'a pas forcément la même forme partout : le fichier d'un fabricant donne
   souvent une couronne plus petite sur les couches internes, ou l'en retire
   (pastille non fonctionnelle). `parCouche` le dit, couche par couche ; null
   veut dire « pas de cuivre ici ». Le Gerber cuivre et le remplissage des
   zones s'en servent ; le DRC et le routeur gardent la forme principale. */
/* Liaison d'une pastille à la zone de son net, sur la couche l : « thermique »
   (bras, l'usage pour le brasage) ou « directe » (le cuivre de la zone touche
   la pastille : plot thermique d'une LED, d'un QFN, d'un régulateur). La
   pastille peut l'imposer (`q.connexion`) ; sinon la zone décide
   (`z.connexion` : thermique, directe, ou cms-directe = directe pour les CMS,
   thermique pour les traversantes). « aucune » : la pastille est dégagée de la
   zone comme un autre net, sans bras — elle n'y est pas reliée. */
const LIAISONS_PASTILLE=["thermique","directe","aucune"];
function padLiaison(q,l,z){
  if(LIAISONS_PASTILLE.includes(q.connexion))return q.connexion;
  if(!z)z=S.zones.find(o=>o.l===l&&o.net===q.net&&zoneContient(o,q.x,q.y));
  const m=z&&z.connexion;
  return m==="directe"||(m==="cms-directe"&&!(q.drill>0))?"directe":m==="aucune"?"aucune":"thermique";
}
function padSurCouche(q,l){
  /* une couche nommée l'emporte ; sinon « int » vaut pour toutes les couches
     internes et « bas » pour le dessous — c'est ainsi qu'une empreinte de
     bibliothèque, qui ignore le nombre de couches de la carte, le décrit */
  const pc=q.parCouche;
  const o=pc&&(pc[l]||(l>0&&l===S.cu-1?pc.bas:(l>0&&l<S.cu-1?pc.int:null)));
  if(!o)return q;
  if(o.shape==="aucune")return null;
  const r=Object.assign({},q,{shape:o.shape,w:o.w,h:o.h});
  delete r.pts;delete r.chamfer;
  if(o.pts)r.pts=(q.fp&&q.fp.side)?o.pts.map(p=>({x:-p.x,y:p.y})):o.pts;
  if(o.chamfer!=null)r.chamfer=o.chamfer;
  return r;
}
/* Nom d'origine d'une broche — « A1 » sur un BGA, « K » sur une diode —
   quand il n'est pas son numéro. Le numéro `n` reste l'entier qui porte le
   net partout (netlist, DRC, ECO) ; le nom l'accompagne pour qu'une carte
   importée d'ailleurs, renumérotée, ne perde pas la correspondance. */
/* Un nom VIDE (`""`) est une pastille sans numéro, comme KiCad en a : son `n`
   lui est propre et aucune broche de netlist ne la vise (brocheNum,
   02-connectivity.js). */
function padNom(v){
  if(v==null)return "";
  return String(v).replace(/[\u0000-\u001f]/g,"").trim().slice(0,16);
}
/* Une pastille dans un message : « J1.5 » ; sans numéro, son `n` interne ne
   dit rien à l'utilisateur, on la situe (q en coordonnées carte, padsWorld). */
function padDesig(fp,q){
  return q.nom===""?fp.ref+" (pastille sans numéro à "+fmt(q.x,2)+";"+fmt(q.y,2)+" mm)":fp.ref+"."+q.n;
}
/* Rotation d'une pastille, en degrés, dans le repère de l'empreinte — comme
   `fp.rot` pour l'empreinte entière. Ramenée dans [0, 360[ : deux pastilles
   tournées de -90° et de 270° sont la même, et le document ne doit pas en
   garder deux écritures. */
function padRot(v){
  const a=+v;
  if(!Number.isFinite(a))return 0;
  return r3(((a%360)+360)%360);
}
function padsOf(fp){
  const out=[], n=fp.pins, p=fp.pitch, sp=fp.span;
  const free=fpFree(fp);
  if(free){
    for(const q of free)out.push(padClone(q));
  }else if(fp.style==="chip"){
    /* les plus petites puces (0201, 01005) ont des bornes plus fines que le
       plancher d'un connecteur : les pastilles suivent l'écartement. Les
       grandes (1206 et plus, entraxe de 3 mm et plus) gardent une pastille
       de 1,2 mm de long, comme l'IPC-7351B (1,165 pour une 1206, 1,265 pour
       une 2512) : à 0,55 × l'entraxe, la 2512 sortait à 9,6 mm hors tout.
       La largeur suit l'entraxe faute de connaître le composant : la LIB
       (générateur IPC) la donne juste, et c'est elle que la pose prend. */
    const w=sp>=3?1.2:Math.max(0.4,sp*0.55), h=Math.max(0.45,sp*0.62);
    for(let i=0;i<n;i++)
      out.push({n:i+1, x:(i-(n-1)/2)*sp, y:0, w, h, shape:"rect", drill:0});
  }else if(fp.style==="row"){
    for(let i=0;i<n;i++)
      out.push({n:i+1, x:(i-(n-1)/2)*p, y:0, w:p*0.68, h:p*0.68,
                shape:i===0?"rect":"circ", drill:Math.min(1.0,p*0.34)});
  }else if(fp.style==="quad"){
    /* Quatre côtés, broche 1 en haut à gauche, numérotation dans le sens
       trigonométrique : côté gauche de haut en bas, côté bas de gauche à
       droite, côté droit de bas en haut, côté haut de droite à gauche. Un
       brochage non multiple de quatre remplit les premiers côtés d'abord. */
    const b=Math.floor(n/4), rr=n%4;
    const per=[b+(rr>0?1:0), b+(rr>1?1:0), b+(rr>2?1:0), b];
    const lg=Math.max(0.6,p*1.8), br=Math.max(0.22,p*0.55);
    let k=1;
    for(let s=0;s<4;s++)
      for(let i=0;i<per[s];i++){
        const t=(i-(per[s]-1)/2)*p;
        if(s===0)     out.push({n:k++, x:-sp/2, y:t,     w:lg, h:br, shape:"rect", drill:0});
        else if(s===1)out.push({n:k++, x:t,     y:sp/2,  w:br, h:lg, shape:"rect", drill:0});
        else if(s===2)out.push({n:k++, x:sp/2,  y:-t,    w:lg, h:br, shape:"rect", drill:0});
        else          out.push({n:k++, x:-t,    y:-sp/2, w:br, h:lg, shape:"rect", drill:0});
      }
  }else if(fp.style==="bga"){
    /* grille au pas donné, remplie en lignes : le brochage réel d'un BGA se
       lit sur sa fiche, mais le compte, le pas et l'encombrement y sont */
    const cols=Math.max(1,Math.ceil(Math.sqrt(n))), rows=Math.ceil(n/cols);
    const d=Math.max(0.2,p*0.5);
    for(let i=0;i<n;i++)
      out.push({n:i+1, x:((i%cols)-(cols-1)/2)*p, y:(Math.floor(i/cols)-(rows-1)/2)*p,
                w:d, h:d, shape:"circ", drill:0});
  }else{
    /* deux rangées. Un brochage impair (SOT-23, DPAK) met une pastille de
       moins à droite : cette rangée est recentrée, comme sur le boîtier. */
    const h=Math.ceil(n/2), rg=n-h, smd=fp.style==="sop";
    const pw=smd?Math.max(0.9,sp*0.30):p*0.68, ph=smd?p*0.55:p*0.68;
    for(let i=0;i<h;i++)                       // colonne gauche : 1 → h
      out.push({n:i+1, x:-sp/2, y:(i-(h-1)/2)*p, w:pw, h:ph,
                shape:(smd||i===0)?"rect":"circ", drill:smd?0:Math.min(1.0,p*0.34)});
    for(let i=h;i<n;i++){                      // colonne droite : h+1 → n, de bas en haut
      const k=n-1-i;
      out.push({n:i+1, x:sp/2, y:(k-(rg-1)/2)*p, w:pw, h:ph,
                shape:smd?"rect":"circ", drill:smd?0:Math.min(1.0,p*0.34)});
    }
  }
  /* `rot` est en DEGRÉS ici, comme sur la pastille enregistrée : c'est
     padsWorld() qui le convertit en radians et y ajoute la rotation de
     l'empreinte. Les empreintes calculées ne tournent pas leurs pastilles —
     un côté vertical de QFP échange largeur et hauteur, il ne pivote pas. */
  for(const q of out){q.rot=padRot(q.rot);q.net=(fp.nets?fp.nets[q.n]:"")||q.net||"";}
  return out;
}
/* enveloppe du corps (sérigraphie) en coordonnées locales */
/* Demi-encombrement d'une pastille tournée : la boîte droite qui la contient.
   Une pastille non tournée retrouve exactement w/2 et h/2. */
function padHalf(q){
  if(q.shape==="poly"&&Array.isArray(q.pts)&&q.pts.length>=3){
    const a=(q.rot||0)*Math.PI/180, c=Math.cos(a), s=Math.sin(a);
    let maxX=0, maxY=0;
    for(const p of q.pts){
      const rx=Math.abs(p.x*c-p.y*s), ry=Math.abs(p.x*s+p.y*c);
      if(rx>maxX)maxX=rx;
      if(ry>maxY)maxY=ry;
    }
    return {x:maxX, y:maxY};
  }
  const a=(q.rot||0)*Math.PI/180, ca=Math.abs(Math.cos(a)), sa=Math.abs(Math.sin(a));
  return {x:(q.w*ca+q.h*sa)/2, y:(q.w*sa+q.h*ca)/2};
}
function fpAutoBody(fp){
  const ps=padsOf(fp);
  let x1=1e9,y1=1e9,x2=-1e9,y2=-1e9;
  for(const q of ps){
    const hf=padHalf(q);
    x1=Math.min(x1,q.x-hf.x);x2=Math.max(x2,q.x+hf.x);
    y1=Math.min(y1,q.y-hf.y);y2=Math.max(y2,q.y+hf.y);
  }
  if(!ps.length)for(const h of fp.holes||[]){        // sans cuivre : le corps couvre ses trous
    const r=Math.max(h.d,h.w||0)/2;
    x1=Math.min(x1,h.x-r);x2=Math.max(x2,h.x+r);y1=Math.min(y1,h.y-r);y2=Math.max(y2,h.y+r);
  }
  if(x1>x2)return {x1:-1,y1:-1,x2:1,y2:1};
  /* Le contour s'arrondit comme les pastilles dont il se déduit : figer une
     empreinte recopie ce rectangle, et deux arrondis différents feraient
     bouger la sérigraphie d'un dixième de micromètre à ce moment-là. */
  if(!fpFree(fp)&&(fp.style==="dip"||fp.style==="sop")){
    const in1=fp.span/2-(fp.style==="dip"?1.3:0.9);
    return {x1:r4(-in1), y1:r4(y1-0.4), x2:r4(in1), y2:r4(y2+0.4)};
  }
  return {x1:r4(x1-0.25),y1:r4(y1-0.35),x2:r4(x2+0.25),y2:r4(y2+0.35)};
}
function bodyOf(fp){
  const b=fp.body;
  if(b&&Number.isFinite(b.x1)&&Number.isFinite(b.y1)&&
        Number.isFinite(b.x2)&&Number.isFinite(b.y2))
    return {x1:Math.min(b.x1,b.x2), y1:Math.min(b.y1,b.y2),
            x2:Math.max(b.x1,b.x2), y2:Math.max(b.y1,b.y2)};
  return fpAutoBody(fp);
}
/* ---------- modifications d'une empreinte ----------
   Ces fonctions sont le seul endroit qui touche aux pastilles : la fenêtre
   d'édition et le panneau Propriétés passent par elles. L'historique reste à
   l'appelant, comme partout ailleurs (push() avant, touch() après). */

/* Le brochage d'une empreinte libre est le plus grand numéro de pastille :
   c'est lui que lit l'import de netlist pour rattacher les nets, et le
   panneau pour lister les broches. */
function fpSyncPins(fp){
  const free=fpFree(fp);
  if(!free)return;
  let m=1;
  for(const q of free)m=Math.max(m,Math.round(q.n)||1);
  fp.pins=free.length?clamp(m,1,4096):0;
}
/* Passage en liste explicite. Rien ne bouge à l'écran : les pastilles
   calculées sont figées telles quelles, contour compris. Ce qui change, c'est
   que chacune devient modifiable à part. */
function fpFreeze(fp){
  if(fpFree(fp))return false;
  const b=fpAutoBody(fp);
  fp.pads=padsOf(fp).map(padClone);
  fp.body={x1:r4(b.x1),y1:r4(b.y1),x2:r4(b.x2),y2:r4(b.y2)};
  fpSyncPins(fp);
  return true;
}
/* Retour au calcul automatique : le boîtier reprend la main s'il est connu,
   sinon le style et les cotes en place. Le dessin fait à la main est perdu —
   c'est un geste explicite, et Ctrl+Z le rattrape. */
function fpGeneric(fp){
  if(!fpFree(fp)&&!fp.body)return false;
  const brut=()=>{
    delete fp.pads;delete fp.body;delete fp.holes;
    if(!applyPkgGeomBrut(fp)){
      const g=fpGeomFor(fp.pkg,fp.pins);
      fp.style=g.style;fp.pitch=g.pitch;fp.span=g.span;
    }
  };
  if(typeof fpReshape==="function")fpReshape(fp,brut);else brut();
  return true;
}
/* Retouche d'une pastille : numéro, dimensions, forme, perçage. Un perçage
   non nul fait la pastille traversante — elle apparaît alors sur toutes les
   couches, padLayers() s'en occupe — et reste plus étroit que la pastille,
   sans quoi il n'en resterait pas de cuivre. */
function fpSetPad(fp,i,k,v){
  fpFreeze(fp);
  const q=fp.pads[i];
  if(!q)return false;
  if(k==="shape"){q.shape=padShape(v);}
  else if(k==="rot"){q.rot=padRot(v);}
  else if(k==="n"){q.n=clamp(Math.round(+v)||1,1,4096);if(q.nom==="")delete q.nom;fpSyncPins(fp);}
  else if(k==="clr"){if(+v>0)q.clr=clamp(r4(+v),0,50);else delete q.clr;}   // vide ou 0 : la règle de la classe
  else if(k==="x"||k==="y"){
    if(!Number.isFinite(+v))return false;
    q[k]=clamp(r4(+v),-COORD,COORD);
  }else if(k==="w"||k==="h"){
    q[k]=clamp(r4(+v||0),0.05,200);
  }else if(k==="drill"){
    q.drill=clamp(r4(+v||0),0,200);
  }else if(k==="chamfer"){
    q.chamfer=clamp(r4(+v||0),0,Math.min(q.w,q.h)/2);
  }else if(k==="chamferCorners"){
    q.chamferCorners=v;
  }else if(k==="pts"){
    if(Array.isArray(v))q.pts=v.map(p=>({x:r4(p.x!=null?p.x:p[0]||0), y:r4(p.y!=null?p.y:p[1]||0)}));
  }else if(k==="thermalSpokes"){
    q.thermalSpokes=clamp(Math.round(+v||4),1,8);
  }else if(k==="thermalAngle"){
    q.thermalAngle=padRot(v);
  }else if(k==="thermalWidth"){
    q.thermalWidth=clamp(r4(+v||0),0,200);
  }else if(k==="thermalGap"){
    q.thermalGap=clamp(r4(+v||0),0,200);
  }else if(k==="connexion"){
    if(LIAISONS_PASTILLE.includes(v))q.connexion=v;else delete q.connexion;
  /* masque et pâte propres à la pastille : null rend la règle de la carte */
  }else if(k==="mask"){
    if(v==null||v===""){delete q.mask;}else{q.mask=clamp(r4(+v||0),-5,5);delete q.noMask;}
  }else if(k==="noMask"){
    if(v){q.noMask=true;delete q.mask;}else delete q.noMask;
  }else if(k==="paste"){
    if(v==null||v===""){delete q.paste;}else{q.paste=clamp(r4(+v||0),-5,5);delete q.noPaste;}
  }else if(k==="noPaste"){
    if(v){q.noPaste=true;delete q.paste;}else delete q.noPaste;
  /* forme sur une couche : v = {l, o} ; o null rend la forme principale,
     {shape:"aucune"} retire la pastille de cette couche */
  }else if(k==="parCouche"){
    const l=Math.round(+(v&&v.l));
    if(!Number.isInteger(l)||l<0||l>=CU_MAX)return false;
    const pc=Object.assign({},q.parCouche||{});
    const o=v.o;
    if(!o)delete pc[l];
    else if(o.shape==="aucune")pc[l]={shape:"aucune"};
    else{
      const e={shape:padShape(o.shape),w:clamp(r4(+o.w||q.w),0.05,200),h:clamp(r4(+o.h||q.h),0.05,200)};
      if(e.shape==="poly")e.shape="sharp";      // le polygone par couche n'a pas d'éditeur
      pc[l]=e;
    }
    if(Object.keys(pc).length)q.parCouche=pc;else delete q.parCouche;
  }else return false;
  /* le perçage se recale après coup : retailler la pastille au-dessous de son
     trou ne doit pas laisser un anneau négatif */
  const lim=r4(Math.min(q.w,q.h)-0.05);
  if(q.drill>0&&q.drill>lim)q.drill=Math.max(0.05,lim);
  return true;
}
/* Nouvelle pastille : numérotée à la suite, posée à droite du nuage — visible,
   hors de tout ce qui existe, prête à être placée. */
function fpAddPad(fp){
  fpFreeze(fp);
  const ps=fp.pads;
  let mx=-1e9, my=0, mn=0;
  for(const q of ps){
    if(q.x+q.w/2>mx){mx=q.x+q.w/2;my=q.y;}
    mn=Math.max(mn,q.n);
  }
  const ref=ps[ps.length-1]||{w:1,h:1,shape:"rect",drill:0};
  ps.push(padClone({n:mn+1, x:ps.length?mx+Math.max(0.6,ref.w):0, y:my,
                    w:ref.w, h:ref.h, shape:ref.shape, drill:ref.drill}));
  fpSyncPins(fp);
  return ps.length-1;
}
/* Nombre de pastilles. Empreinte calculée : c'est `pins`, et tout se
   redessine. Empreinte libre : les pastilles déjà placées ne bougent pas, on
   ajoute à la suite ou on retire par la fin. */
function fpSetPins(fp,n){
  n=clamp(Math.round(n)||1,1,4096);
  if(!fpFree(fp)){fp.pins=n;return true;}
  while(fp.pads.length>n&&fp.pads.length>1)fp.pads.pop();
  while(fp.pads.length<n)fpAddPad(fp);
  fpSyncPins(fp);
  return true;
}
/* ---------- repère de la broche 1 ----------
   Un point de sérigraphie dit dans quel sens poser la pièce. Il n'a jamais été
   qu'un point sur le film — le gros anneau qu'affichait l'écran ne partait
   nulle part —, et c'est maintenant le même objet des deux côtés : un disque
   qu'on déplace où il est lisible, qu'on grossit, ou qu'on retire.

   `fp.mark` absent : la règle automatique décide. `fp.mark=false` : retiré à la
   main. `fp.mark={x,y,d}` : posé à la main, en coordonnées locales. La fenêtre
   d'empreinte écrit toujours l'un des deux derniers — dès qu'on y touche, le
   choix est explicite et ne dépend plus d'une règle.

   Sur un composant symétrique — résistance, inductance, ferrite, quartz,
   condensateur non polarisé — le repère ne dit rien : les deux pattes se
   valent, et la sérigraphie s'encombre pour rien. Il ne paraît donc pas
   d'office sur ces repères-là. Le condensateur est le cas délicat : une puce
   CMS n'est pas polarisée, un boîtier radial ou tantale l'est presque
   toujours — et un doute sur la polarité coûte plus cher qu'un point de trop.
   La case à cocher tranche dans les deux sens, composant par composant. */
const MARK_D=0.4;                       // diamètre d'usine, en millimètres
const PASSIF_REF=/^(R|RN|RV|L|FB|FL|Y|X)\d/i;
/* Nombre de pastilles sans les construire : le rendu passe ici à chaque
   image, pour chaque empreinte. */
function fpPadCount(fp){
  const free=fpFree(fp);
  return free?free.length:Math.max(1,fp.pins|0);
}
function fpMarkWanted(fp){
  if(fpPadCount(fp)!==2)return true;
  const ref=String(fp.ref||"");
  if(PASSIF_REF.test(ref))return false;
  if(/^C/i.test(ref))return fp.style!=="chip";
  return true;
}
/* Place d'usine : dehors, dans le prolongement du centre vers la broche 1 —
   là où un dessinateur le met, et où il ne recouvre pas de cuivre. */
function fpMarkAuto(fp){
  const ps=padsOf(fp);
  if(!ps.length)return null;
  const p1=ps[0], r=Math.max(p1.w,p1.h)/2+0.4;
  const a=(p1.x||p1.y)?Math.atan2(p1.y,p1.x):Math.PI;
  return {x:r4(p1.x+Math.cos(a)*r), y:r4(p1.y+Math.sin(a)*r), d:MARK_D};
}
function fpMark(fp){
  const m=fp.mark;
  if(m===false)return null;
  if(m&&typeof m==="object"&&Number.isFinite(+m.x)&&Number.isFinite(+m.y))
    return {x:r4(+m.x), y:r4(+m.y), d:clamp(r4(+m.d||MARK_D),0.1,10)};
  return fpMarkWanted(fp)?fpMarkAuto(fp):null;
}
/* Montrer ou retirer : les deux s'écrivent, pour que la règle automatique ne
   revienne pas décider à la place de l'utilisateur. */
function fpSetMark(fp,on){
  if(!on){fp.mark=false;return true;}
  const m=fpMark(fp)||fpMarkAuto(fp);
  fp.mark=m?{x:m.x,y:m.y,d:m.d}:{x:0,y:0,d:MARK_D};
  return true;
}
function fpMoveMark(fp,x,y){
  const m=fpMark(fp);
  if(!m)return false;
  const nx=r4(x), ny=r4(y);
  if(fp.mark&&typeof fp.mark==="object"&&fp.mark.x===nx&&fp.mark.y===ny)return false;
  fp.mark={x:nx,y:ny,d:m.d};
  return true;
}
function fpSetMarkD(fp,d){
  const m=fpMark(fp);
  if(!m)return false;
  fp.mark={x:m.x,y:m.y,d:clamp(r4(d),0.1,10)};
  return true;
}

/* ---------- origine de l'empreinte ----------
   L'origine du repère local, c'est le point d'accrochage : `fp.x`, `fp.y` sur
   la carte. C'est par lui que l'empreinte se déplace, autour de lui qu'elle
   pivote, et de lui que se place le repère sur la sérigraphie (fpTextPos). Une empreinte calculée l'a d'office en son centre ; un dessin
   fait à la main peut l'en écarter sans le vouloir, en déplaçant une pastille. */
function fpLocalBox(fp){
  const b=bodyOf(fp);
  let x1=b.x1,y1=b.y1,x2=b.x2,y2=b.y2;
  for(const q of padsOf(fp)){
    const hf=padHalf(q);
    x1=Math.min(x1,q.x-hf.x);x2=Math.max(x2,q.x+hf.x);
    y1=Math.min(y1,q.y-hf.y);y2=Math.max(y2,q.y+hf.y);
  }
  return {x1:x1,y1:y1,x2:x2,y2:y2};
}
/* Rectangle de sérigraphie imposé, en coordonnées locales. `null` rend la
   main au contour automatique. */
function fpSetBody(fp,b){
  if(!b){delete fp.body;return true;}
  const x1=+b.x1, y1=+b.y1, x2=+b.x2, y2=+b.y2;
  if(![x1,y1,x2,y2].every(Number.isFinite))return false;
  fp.body={x1:r4(Math.min(x1,x2)), y1:r4(Math.min(y1,y2)),
           x2:r4(Math.max(x1,x2)), y2:r4(Math.max(y1,y2))};
  if(fp.body.x2-fp.body.x1<0.1)fp.body.x2=r4(fp.body.x1+0.1);
  if(fp.body.y2-fp.body.y1<0.1)fp.body.y2=r4(fp.body.y1+0.1);
  return true;
}
/* transformation locale → monde */
function fpXform(fp){
  const a=(fp.rot||0)*Math.PI/180, ca=Math.cos(a), sa=Math.sin(a), m=fp.side?-1:1;
  return (x,y)=>({x:fp.x+(m*x)*ca-y*sa, y:fp.y+(m*x)*sa+y*ca});
}
/* Dessins de l'empreinte (fp.dessins : repère local, couches vues posé dessus)
   au monde, en enregistrements de S.drawings : dessous, miroir et face
   échangée comme les pastilles ; le cadre tourne, il part en quatre traits ;
   un trait en arc garde son angle balayé `ca`.
   Un texte sans face (couche utilisateur) d'un composant dessous garde son
   miroir dans `mir`. ${REFERENCE} et ${VALUE} suivent le composant (KiCad).
   Gardé par composant tant qu'il ne bouge pas : lecture seule. */
const FPD_CACHE=new WeakMap();
function fpDessinsMonde(fp){
  if(!fp.dessins||!fp.dessins.length)return [];
  const cle=[fp.x,fp.y,fp.rot,fp.side,fp.ref,fp.value].join("|"), c=FPD_CACHE.get(fp);
  if(c&&c.cle===cle&&c.src===fp.dessins)return c.out;
  const T=fpXform(fp), m=fp.side?-1:1, out=[];
  const P=p=>{const w=T(p.x,p.y);return {x:r4(w.x),y:r4(w.y)};};
  for(const d of fp.dessins){
    const layer=fp.side?drwAutreFace(d.layer):d.layer;
    if(d.shape==="poly"){
      const pts=d.pts.map(P), b=polyBBox(pts), o={shape:"poly",type:"poly",layer,pts,x1:b.x1,y1:b.y1,x2:b.x2,y2:b.y2,fp};
      if(d.trous)o.trous=d.trous.map(t=>t.map(P));
      out.push(o);
    }else if(d.shape==="text"){
      const w=P({x:d.x1,y:d.y1});
      const o={shape:"text",type:"text",layer,fp,x1:w.x,y1:w.y,x2:w.x,y2:w.y,size:d.size,height:d.size,width:d.width,
               text:String(d.text).replace(/\$\{REFERENCE\}/g,fp.ref).replace(/\$\{VALUE\}/g,fp.value||""),
               rot:r4((((fp.rot||0)+m*(d.rot||0))%360+360)%360)};
      if(fp.side&&drwFace(d.layer)<0)o.mir=true;
      out.push(o);
    }else{
      const Q=(d.shape==="rect"?[[d.x1,d.y1],[d.x2,d.y1],[d.x2,d.y2],[d.x1,d.y2],[d.x1,d.y1]]:[[d.x1,d.y1],[d.x2,d.y2]])
        .map(q=>P({x:q[0],y:q[1]}));
      for(let i=1;i<Q.length;i++)
        out.push({shape:"line",type:"line",layer,fp,x1:Q[i-1].x,y1:Q[i-1].y,x2:Q[i].x,y2:Q[i].y,width:d.width});
      if(drwArc(d))out[out.length-1].ca=m*d.ca;   // le miroir retourne le sens de l'arc, la rotation le garde
    }
  }
  FPD_CACHE.set(fp,{cle,src:fp.dessins,out});
  return out;
}
/* tous les dessins au monde : ceux de la carte puis ceux des empreintes */
function dessinsMonde(){
  // les chaînes spéciales (.Date, .Titre…) se lisent remplacées partout où l'on dessine (49-dessin.js)
  const out=(S.drawings||[]).map(d=>d.shape==="text"&&typeof d.text==="string"&&d.text.indexOf(".")>=0&&typeof texteSpecial==="function"
    ?Object.assign({},d,{text:texteSpecial(d.text)}):d);
  for(const fp of S.fps)for(const d of fpDessinsMonde(fp))out.push(d);
  return out;
}
const drwMiroir=d=>!!d.mir||drwFace(d.layer)===1;
/* Les traits d'un dessin (texte, cadre, trait ou arc) en polylignes : la même
   géométrie pour le Gerber, le DRC de sérigraphie et les couches de dessin.
   Un aplat n'en a pas, chacun le traite à part. */
function drwTraits(d){
  return d.shape==="text"?textStrokes(d.text!=null?d.text:"TEXT",d.x1,d.y1,d.size||d.height||1.5,drwMiroir(d),d.rot||0)
    :d.shape==="rect"?[[{x:d.x1,y:d.y1},{x:d.x2,y:d.y1},{x:d.x2,y:d.y2},{x:d.x1,y:d.y2},{x:d.x1,y:d.y1}]]
    :[drwPoints(d)];           // un arc en cordes fines
}
/* Pastilles en coordonnées monde. `rot` y est en RADIANS : c'est l'angle du
   dessin, empreinte et pastille cumulées, tel que l'attendent padPath(),
   padDist() et les ouvertures Gerber. Sur une empreinte retournée, la
   rotation propre d'une pastille s'inverse avec le miroir. */
/* La forme suit la pastille : sommets d'un polygone, chanfrein, branches
   thermiques. Sans eux, le dessin, le contrôle et le Gerber retombaient sur le
   rectangle w × h. Les sommets sont dans le repère de la pastille ; dessous,
   ils passent au miroir comme le reste de l'empreinte — la rotation, elle, est
   déjà retournée ci-dessus. */
/* Le temps d'une image (`paint`), les pastilles d'un boîtier ne bougent pas :
   calculées une fois, relues par chaque couche. Hors image, pas de cache. */
let PADS_IMAGE=null;
function padsWorld(fp){
  if(PADS_IMAGE){
    let r=PADS_IMAGE.get(fp);
    if(!r)PADS_IMAGE.set(fp,r=padsWorldCalc(fp));
    return r;
  }
  return padsWorldCalc(fp);
}
/* Entre deux retouches (`S.ver`), les pastilles ne bougent pas : le survol et
   l'aperçu d'un tracé, qui les relisent à chaque mouvement, passent par ici
   pour ne pas les recalculer. Jamais autour d'un code qui déplace un boîtier. */
let PADS_VER=null;
function padsFiges(f){
  if(PADS_IMAGE)return f();
  if(!PADS_VER||PADS_VER.ver!==S.ver)PADS_VER={ver:S.ver,m:new Map()};
  PADS_IMAGE=PADS_VER.m;
  try{return f();}finally{PADS_IMAGE=null;}
}
function padsWorldCalc(fp){
  const T=fpXform(fp), a=(fp.rot||0)*Math.PI/180, m=fp.side?-1:1;
  return padsOf(fp).map(q=>{
    const c=T(q.x,q.y);
    const o={n:q.n, x:r3(c.x), y:r3(c.y), w:q.w, h:q.h, shape:q.shape,
             drill:q.drill, net:q.net, rot:a+m*(q.rot||0)*Math.PI/180, fp};
    if(q.pts)o.pts=fp.side?q.pts.map(p=>({x:-p.x,y:p.y})):q.pts;
    /* poly : w/h couvrent au moins ses sommets — les boîtes d'index (routeur,
       DRC, bras) se lisent sur hypot(w,h)/2, et w/h peuvent avoir été retouchés seuls */
    if(q.shape==="poly"&&Array.isArray(q.pts)&&q.pts.length){
      let ax=0,ay=0;for(const p of q.pts){ax=Math.max(ax,Math.abs(+p.x||0));ay=Math.max(ay,Math.abs(+p.y||0));}
      o.w=Math.max(o.w||0,2*ax);o.h=Math.max(o.h||0,2*ay);
    }
    if(q.chamfer!=null)o.chamfer=q.chamfer;
    /* coins 0..3 = haut-gauche, haut-droit, bas-droit, bas-gauche : le miroir
       en x échange 0↔1 et 2↔3, comme l'IPC-2581 (empreinte + mirror) */
    const cc=q.chamferCorners;
    if(cc)o.chamferCorners=!fp.side?cc:cc==="pin1"?[false,true,false,false]
      :Array.isArray(cc)?[cc[1],cc[0],cc[3],cc[2]]:cc;
    if(q.slot)o.slot=q.slot;
    for(const k of ["thermalSpokes","thermalAngle","thermalWidth","thermalGap","connexion",
                    "mask","noMask","paste","noPaste","parCouche","clr","nom"])   // nom : padDesig
      if(q[k]!=null)o[k]=q[k];
    // l'angle des bras suit le miroir de la pastille (l'angle d'une zone, lui, reste absolu)
    // miroir x→−x : une direction θ devient 180°−θ (3 bras à 0° : {0,120,240} → {60,180,300})
    if(fp.side&&q.thermalAngle!=null)o.thermalAngle=((180-q.thermalAngle)%360+360)%360;
    return o;
  });
}
/* Les trous d'une définition (LIB, table, fichier) remplacent ceux de
   l'empreinte : ils font partie de sa forme, ils viennent et partent avec
   elle. Relus comme tout ce qui vient d'un fichier. */
function fpTrousDe(fp,def){
  const h=dHoles(def&&def.holes);
  if(h)fp.holes=h;else delete fp.holes;
}
/* Tous les trous NPTH de la carte, en coordonnées monde : ceux posés sur la
   carte (S.holes, les mêmes objets, d'abord et dans leur ordre — une carte
   sans trou d'empreinte sort donc exactement comme avant), puis ceux des
   empreintes, passés au monde comme leurs pastilles. Un trou d'empreinte
   garde son origine (fp, i) : il ne se sélectionne pas, il suit l'empreinte. */
function trousMonde(){
  const out=(S.holes||[]).slice();
  for(const fp of S.fps)out.push(...trousDe(fp));
  return out;
}
/* Les trous d'une seule empreinte, en coordonnées monde */
function trousDe(fp){
  if(!fp.holes||!fp.holes.length)return [];
  const T=fpXform(fp), a=fp.rot||0, m=fp.side?-1:1;
  return fp.holes.map((h,i)=>{
    const c=T(h.x,h.y), o={x:r3(c.x),y:r3(c.y),d:h.d,fp,i};
    if(h.w>h.d){o.w=h.w;o.rot=padRot(a+m*(h.rot||0));}   // l'angle tourne et passe au miroir comme une pastille
    return o;
  });
}
/* Contour d'un perçage oblong (axe de axePercage) : deux demi-cercles de
   douze pas reliés par les côtés, en coordonnées monde */
function contourOblong(ax){
  const r=ax.d/2, t=Math.atan2(ax.y2-ax.y1,ax.x2-ax.x1), P=[];
  for(let k=0;k<=12;k++){const a=t+Math.PI/2+Math.PI*k/12;P.push({x:ax.x1+r*Math.cos(a),y:ax.y1+r*Math.sin(a)});}
  for(let k=0;k<=12;k++){const a=t-Math.PI/2+Math.PI*k/12;P.push({x:ax.x2+r*Math.cos(a),y:ax.y2+r*Math.sin(a)});}
  return P;
}
/* Contour d'un perçage sur un canevas, élargi de `grow` : cercle pour un
   rond (le tracé d'avant), contour oblong pour une fente */
function cheminPercage(c,o,grow){
  const ax=axePercage(o), g=grow||0;
  if(ax.x1===ax.x2&&ax.y1===ax.y2){c.arc(o.x,o.y,ax.d/2+g,0,Math.PI*2);return;}
  const P=contourOblong({...ax,d:ax.d+2*g});
  c.moveTo(P[0].x,P[0].y);for(let k=1;k<P.length;k++)c.lineTo(P[k].x,P[k].y);c.closePath();
}
/* Axe d'un perçage, en coordonnées monde : ses deux bouts et sa largeur.
   Pastille de padsWorld (rot en radians, fente `slot` le long du grand côté)
   ou trou de trousMonde / S.holes (rot en degrés, longueur `w`). Un perçage
   rond rend deux bouts confondus : chaque lecteur garde alors son calcul.
   Pastille et trou se distinguent par `drill` : un via n'a rien à y faire. */
function axePercage(o){
  let d,L,ang;
  if(o.drill!=null){d=o.drill;L=o.slot||0;ang=(o.rot||0)+(o.h>o.w?Math.PI/2:0);}
  else{d=o.d;L=o.w||0;ang=(o.rot||0)*Math.PI/180;}
  const k=L>d?(L-d)/2:0, dx=k*Math.cos(ang), dy=k*Math.sin(ang);
  return {x1:o.x-dx,y1:o.y-dy,x2:o.x+dx,y2:o.y+dy,d};
}
function padLayers(fp,pad){
  if(pad.drill>0){const L=[];for(let i=0;i<S.cu;i++)L.push(i);return L;}
  return [fp.side?S.cu-1:0];
}
/* Les couches où la pastille porte du cuivre. `padLayers` dit où passe le
   trou (toutes les couches pour une traversante) : c'est lui que les zones
   dégagent. Une pastille retirée d'une couche interne (`parCouche`, « aucune »)
   n'y raccorde rien — la connectivité et les accroches du routeur passent par
   ici. */
function padCuLayers(fp,pad){
  const L=padLayers(fp,pad);
  return pad.parCouche?L.filter(l=>padSurCouche(pad,l)!==null):L;
}
function fpBBox(fp){
  const T=fpXform(fp), b=bodyOf(fp), ps=padsWorld(fp);
  let x1=1e9,y1=1e9,x2=-1e9,y2=-1e9;
  for(const c of [T(b.x1,b.y1),T(b.x2,b.y1),T(b.x2,b.y2),T(b.x1,b.y2)]){
    x1=Math.min(x1,c.x);x2=Math.max(x2,c.x);y1=Math.min(y1,c.y);y2=Math.max(y2,c.y);
  }
  for(const q of ps){
    const r=Math.max(q.w,q.h)/2;
    x1=Math.min(x1,q.x-r);x2=Math.max(x2,q.x+r);y1=Math.min(y1,q.y-r);y2=Math.max(y2,q.y+r);
    // une pastille tournée de 45° ou polygonale dépasse ce cercle inscrit : ses sommets comptent aussi
    for(const c of padWorldPts(q)){x1=Math.min(x1,c.x);x2=Math.max(x2,c.x);y1=Math.min(y1,c.y);y2=Math.max(y2,c.y);}
  }
  for(const h of trousDe(fp)){          // un plot de centrage peut dépasser du corps
    const b=holeBBox(h);
    x1=Math.min(x1,b.x1);x2=Math.max(x2,b.x2);y1=Math.min(y1,b.y1);y2=Math.max(y2,b.y2);
  }
  return {x1,y1,x2,y2};
}
/* Le repère tel qu'il est imprimé : l'écran, le Gerber et l'IPC-2581 le
   prennent tous ici (hauteur des traits de textStrokes, décalage compris). La
   valeur n'est pas imprimée : elle reste aux dessins d'assemblage. Il se pose
   au-dessus de l'ENCOMBREMENT, pastilles comprises (fpBBox) : mesuré sur le
   corps, dans le repère de l'empreinte, il tombait sur une pastille dès que
   le composant était tourné ou que ses pastilles dépassaient du corps (« D1 »
   sur l'anode de la LED de LED_UV). */
function fpTextPos(fp){
  const b=bodyOf(fp), bb=fpBBox(fp);
  const size=fp.refSize>0?fp.refSize:clamp((b.x2-b.x1)*0.34,0.8,1.6);
  return {
    ref: {x: fp.x+(fp.refOffX||0), y: bb.y1-size*0.9+(fp.refOffY||0), size: size, rot: fp.refRot||0, w: fp.refWidth>0?fp.refWidth:0.15, imprime: fp.silk!==false&&!fp.refHide}
  };
}
function fpById(id){return S.fps.find(f=>f.id===id)||null;}

/* ==========================================================================
   Zones de cuivre — polygones tracés à la main, rattachés à un net
   ========================================================================== */
function inPoly(x,y,pts){
  let inside=false;
  for(let i=0,j=pts.length-1;i<pts.length;j=i++){
    const a=pts[i], b=pts[j];
    if((a.y>y)!==(b.y>y) && x < (b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x) inside=!inside;
  }
  return inside;
}
function polyBBox(pts){
  let x1=1e9,y1=1e9,x2=-1e9,y2=-1e9;
  for(const p of pts){
    x1=Math.min(x1,p.x);x2=Math.max(x2,p.x);
    y1=Math.min(y1,p.y);y2=Math.max(y2,p.y);
  }
  return {x1,y1,x2,y2};
}
/* distance d'un point au contour du polygone (utile pour l'attraper au clic) */
function polyEdgeDist(x,y,pts){
  let d=1e9;
  for(let i=0,j=pts.length-1;i<pts.length;j=i++)
    d=Math.min(d,segDist(x,y,pts[j].x,pts[j].y,pts[i].x,pts[i].y));
  return d;
}
/* ZONE AU CUIVRE DU FICHIER. Une zone écrite par un autre outil peut porter
   le cuivre déjà calculé : son contour, et les trous de ce cuivre
   (`trous`) — dégagements, liaisons thermiques comprises. Tant que son contour
   n'a pas bougé, elle est remplie exactement ainsi : trous du fichier, pas de
   liaison thermique ajoutée. Les isolations autour du cuivre d'un autre net
   restent appliquées, ce qui ne change rien au cuivre d'origine (il les
   respecte déjà) mais protège ce qu'on ajoute ensuite. Dès que le contour
   change — sommet déplacé, zone déplacée —, la signature ne correspond plus
   et la zone redevient une zone ordinaire, recalculée. */
function zoneSig(pts){
  let s=0;
  for(let i=0;i<pts.length;i++)s+=(pts[i].x*31.7+pts[i].y*17.3)*(i%7+1);
  return pts.length+":"+s.toFixed(4);
}
/* Ce qu'on tire d'une zone (boîte, signature du fichier) vaut tant que le
   document n'a pas changé : sur une carte importée, des centaines de zones de
   milliers de sommets étaient relues à chaque test de point. */
let ZONE_CALC_VER=-1;
const ZONE_CALC=new Map();
function zoneCalc(z){
  if(ZONE_CALC_VER!==S.ver){ZONE_CALC.clear();ZONE_CALC_VER=S.ver;}
  let r=ZONE_CALC.get(z);
  if(!r||r.pts!==z.pts)ZONE_CALC.set(z,r={pts:z.pts,bb:polyBBox(z.pts)});
  return r;
}
/* Point dans un grand polygone : les arêtes rangées par bandes horizontales,
   seules celles de la bande du point sont lues. Même règle que `inPoly`. */
function bandesPoly(pts,bb){
  const n=pts.length, B=Math.max(1,Math.ceil(Math.sqrt(n))), h=(bb.y2-bb.y1)/B||1;
  const bandes=Array.from({length:B},()=>[]);
  for(let i=0,j=n-1;i<n;j=i++){
    const ya=Math.min(pts[i].y,pts[j].y), yb=Math.max(pts[i].y,pts[j].y);
    const k1=Math.max(0,Math.floor((ya-bb.y1)/h)), k2=Math.min(B-1,Math.floor((yb-bb.y1)/h));
    for(let k=k1;k<=k2;k++)bandes[k].push(i);
  }
  return {B,h,y1:bb.y1,bandes};
}
function inPolyBandes(x,y,pts,ix){
  const k=Math.floor((y-ix.y1)/ix.h);
  if(k<0||k>=ix.B)return false;
  let inside=false;
  for(const i of ix.bandes[k]){
    const a=pts[i], b=pts[i?i-1:pts.length-1];
    if((a.y>y)!==(b.y>y) && x < (b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x) inside=!inside;
  }
  return inside;
}
/* Le polygone `pts` (sa boîte `bb`, son index rangé dans `o[cle]`) contient-il le point ? */
function dansPolyIndexe(o,cle,pts,bb,x,y){
  if(x<bb.x1||x>bb.x2||y<bb.y1||y>bb.y2)return false;
  if(pts.length<64)return inPoly(x,y,pts);
  if(!o[cle])o[cle]=bandesPoly(pts,bb);
  return inPolyBandes(x,y,pts,o[cle]);
}
function zoneContient(z,x,y){
  const r=zoneCalc(z);
  return dansPolyIndexe(r,"ix",z.pts,r.bb,x,y);
}
/* Le point est-il dans l'un des trous du fichier de la zone ? */
function dansTrouZone(z,x,y){
  if(!zoneFichier(z)||!Array.isArray(z.trous))return false;
  const r=zoneCalc(z);
  if(!r.tb){r.tb=z.trous.map(t=>t&&t.length>=3?polyBBox(t):null);r.ti=[];}
  return z.trous.some((t,i)=>r.tb[i]&&dansPolyIndexe(r.ti,i,t,r.tb[i],x,y));
}
function zoneFichier(z){
  if(!(z&&z.fichier))return false;
  const r=zoneCalc(z);
  if(r.fic===undefined)r.fic=z.sig===zoneSig(z.pts);
  return r.fic;
}
/* PRIORITÉ DE ZONE, comme KiCad : sur une couche, une zone d'un autre net de
   priorité plus haute est retirée d'une zone plus basse, isolement compris.
   À priorité égale rien ne change : les zones se superposent dans l'ordre du
   document. Une zone au cuivre du fichier n'est pas recoupée : ce cuivre
   respecte déjà les priorités de l'outil qui l'a calculé. */
function zonePrio(z){return z.priorite|0;}
let ZONE_PRIO_VER=-1, ZONE_PRIO=false;
function zonesPrio(){
  if(ZONE_PRIO_VER!==S.ver){ZONE_PRIO_VER=S.ver;ZONE_PRIO=S.zones.some(z=>z.priorite>0);}
  return ZONE_PRIO;
}
/* Ce que les zones plus prioritaires retirent de z : chacune, et une gélule
   d'isolement par arête proche (35-ipc2581-export.js). null si rien. */
function zoneDessus(z){
  if(!zonesPrio()||zoneFichier(z)||typeof ipcGelule!=="function")return null;
  const p=zonePrio(z), bb=zoneCalc(z).bb, polys=[];
  let cle=zoneSig(z.pts);
  for(const h of S.zones){
    if(h.l!==z.l||zonePrio(h)<=p||(h.net||"")===(z.net||"")||h.pts.length<3)continue;
    const g=clrK(z.net,h.net,"cu","cu"), b=zoneCalc(h).bb;
    if(b.x1-g>bb.x2||b.x2+g<bb.x1||b.y1-g>bb.y2||b.y2+g<bb.y1)continue;
    cle+="|"+zoneSig(h.pts)+":"+g;
    polys.push(h.pts);
    for(let k=0,j=h.pts.length-1;k<h.pts.length;j=k++){
      const a=h.pts[j], c=h.pts[k];
      if(Math.max(a.x,c.x)+g<bb.x1||Math.min(a.x,c.x)-g>bb.x2||Math.max(a.y,c.y)+g<bb.y1||Math.min(a.y,c.y)-g>bb.y2)continue;
      polys.push(ipcGelule(a.x,a.y,c.x,c.y,g));
    }
  }
  return polys.length?{cle,polys}:null;
}
/* Le cuivre d'une zone recoupée par une plus prioritaire : ses îlots [{o, t}],
   gardés tant que les contours en jeu ne changent pas. null si rien ne la
   recoupe — ou si le calcul échoue : elle reste alors entière, comme avant. */
const ZONE_DECOUPE=new WeakMap();
function zoneDecoupee(z){
  const d=zoneDessus(z);
  if(!d)return null;
  const r=ZONE_DECOUPE.get(z);
  if(r&&r.cle===d.cle)return r.ilots;
  const dansMoins=ipcGrille(d.polys.map(P=>({P,b:ipcBoite(P)})));
  let ilots=null;
  try{ilots=ipcBooleen([z.pts].concat(d.polys),(x,y)=>zoneContient(z,x,y)&&!dansMoins(x,y));}catch(_){ilots=null;}
  ZONE_DECOUPE.set(z,{cle:d.cle,ilots});
  return ilots;
}
/* contour de la zone, puis ses trous du fichier : à remplir en « evenodd » */
function zonePath(c,z){
  const il=zoneDecoupee(z);
  if(il){
    for(const o of il)for(const P of [o.o].concat(o.t)){
      c.moveTo(P[0].x,P[0].y);
      for(let k=1;k<P.length;k++)c.lineTo(P[k].x,P[k].y);
      c.closePath();
    }
    return;
  }
  c.moveTo(z.pts[0].x,z.pts[0].y);
  for(let k=1;k<z.pts.length;k++)c.lineTo(z.pts[k].x,z.pts[k].y);
  c.closePath();
  if(zoneFichier(z)&&Array.isArray(z.trous))
    for(const t of z.trous){
      if(!t||t.length<3)continue;
      c.moveTo(t[0].x,t[0].y);
      for(let k=1;k<t.length;k++)c.lineTo(t[k].x,t[k].y);
      c.closePath();
    }
}
/* Remplit une zone (contour et trous du fichier, en « evenodd »). Le chemin
   est gardé tant que le contour (sa signature) et les trous ne changent pas :
   une zone importée compte des dizaines de milliers de sommets, et chaque
   plan les retraçait à chaque palier de zoom. */
const ZONE_PATH=new WeakMap();
function zoneFill(c,z){
  if(typeof Path2D!=="function"){c.beginPath();zonePath(c,z);c.fill("evenodd");return;}
  const sig=zoneSig(z.pts), fic=zoneFichier(z), il=zoneDecoupee(z);
  let r=ZONE_PATH.get(z);
  if(!r||r.sig!==sig||r.fic!==fic||r.trous!==z.trous||r.il!==il){
    const p=new Path2D();zonePath(p,z);
    ZONE_PATH.set(z,r={sig,fic,trous:z.trous,il,p});
  }
  c.fill(r.p,"evenodd");
}
/* La zone qui tient le point : la plus prioritaire, puis la dernière posée. */
function zoneAt(l,x,y){
  let best=null;
  for(let i=S.zones.length-1;i>=0;i--){
    const z=S.zones[i];
    if(z.larme||z.l!==l||(best&&zonePrio(z)<=zonePrio(best))||!zoneContient(z,x,y))continue;
    best=z;
    if(!zonesPrio())break;
  }
  return best;
}
/* Le rôle « plan de cuivre » d'une couche n'est qu'un raccourci : il entretient
   une zone pleine carte, marquée auto, qui suit le contour et le net choisis.
   Tout le reste du programme ne connaît donc que des zones. */
function syncAutoZones(){
  S.zones=S.zones.filter(z=>!z.auto||(S.cuL[z.l]&&S.cuL[z.l].plane));
  S.cuL.forEach((L,i)=>{
    if(!L.plane)return;
    let z=S.zones.find(o=>o.auto&&o.l===i);
    if(!z){z={id:S.nextId++,l:i,net:L.net||"",pts:[],auto:true};S.zones.push(z);}
    z.net=L.net||"";
    z.pts=boardZonePts();
  });
  touch();
}
/* Déformer un plan de couche à la main le détache de son rôle : à partir de là
   c'est une zone ordinaire, qui ne suivra plus les dimensions de la carte. */
function detachAuto(z){
  if(!z||!z.auto)return false;
  z.auto=false;
  if(S.cuL[z.l]){S.cuL[z.l].plane=false;S.cuL[z.l].role=coherentRole(S.cuL[z.l].role,false,S.cuL[z.l].net);}   // le rôle suit, comme à la relecture
  return true;
}
/* Contour de carte : rectangle par défaut, polygone dès qu'on en dessine un.
   Tout le reste du programme passe par boardPoly() et n'a pas à savoir lequel
   des deux est en vigueur. */
function boardPoly(){
  const b=S.board;
  if(b.pts&&b.pts.length>=3)return b.pts;
  return [{x:b.x,y:b.y},{x:b.x+b.w,y:b.y},{x:b.x+b.w,y:b.y+b.h},{x:b.x,y:b.y+b.h}];
}
/* Découpes intérieures de la carte : des fenêtres fraisées dans le substrat
   (passage de câble, dégagement d'un transformateur, carte en U). Chacune est
   un polygone d'au moins trois sommets, à l'intérieur du contour ; le cuivre
   s'en tient à la marge de bord, comme du contour extérieur. */
function boardCutouts(){
  const c=S.board&&S.board.cutouts;
  return Array.isArray(c)?c.filter(p=>Array.isArray(p)&&p.length>=3):[];
}
function signedArea(pts){
  let a=0;
  for(let i=0,j=pts.length-1;i<pts.length;j=i++)
    a+=(pts[j].x*pts[i].y-pts[i].x*pts[j].y);
  return a/2;
}
function orient(pts,ccw){
  return (signedArea(pts)>0)===!!ccw?pts.slice():pts.slice().reverse();
}
/* Le remplissage d'une zone est rogné au contour moins la marge de bord : la
   zone peut donc être tracée grossièrement, elle ne débordera pas. */
function boardZonePts(){return boardPoly().map(p=>({x:r3(p.x),y:r3(p.y)}));}
function boardChanged(){
  const P=S.board.pts;
  if(P&&P.length>=3){
    const b=polyBBox(P);
    S.board.x=r3(b.x1);S.board.y=r3(b.y1);
    S.board.w=Math.max(1,r3(b.x2-b.x1));S.board.h=Math.max(1,r3(b.y2-b.y1));
  }
  syncAutoZones();
  if(typeof zoneCache!=="undefined")zoneCache.clear();
  touch();
}
/* Redimensionner : un rectangle change de côtés, un contour libre se met à
   l'échelle — ses proportions changent, pas son dessin. */
function setBoardSize(w,h){
  const b=S.board;
  w=Math.max(5,w);h=Math.max(5,h);
  if(b.pts&&b.pts.length>=3){
    const sx=w/b.w, sy=h/b.h, ox=b.x, oy=b.y;
    for(const p of b.pts){p.x=r3(ox+(p.x-ox)*sx);p.y=r3(oy+(p.y-oy)*sy);}
  }
  /* les découpes suivent la carte : elles sont dedans, elles le restent */
  {
    const sx=w/b.w, sy=h/b.h, ox=b.x, oy=b.y;
    for(const P of boardCutouts())
      for(const p of P){p.x=r3(ox+(p.x-ox)*sx);p.y=r3(oy+(p.y-oy)*sy);}
  }
  b.w=w;b.h=h;
  boardChanged();
}
function setBoardRect(){
  S.board.pts=null;
  boardChanged();
}
/* Une carte ronde : des cordes égales, assez nombreuses pour que la flèche
   reste sous 5 µm. Le contour reste un polygone pour tout le programme ; les
   sorties (Gerber, STEP, IPC-2581) y reconnaissent le cercle (ctrSegments) et
   l'écrivent en arcs. */
function boardDisquePts(cx,cy,r){
  const n=Math.max(16,Math.min(720,Math.ceil(Math.PI/Math.acos(Math.max(-1,1-0.005/r)))));
  const P=[];
  for(let i=0;i<n;i++){const a=2*Math.PI*i/n;P.push({x:r3(cx+r*Math.cos(a)),y:r3(cy+r*Math.sin(a))});}
  return P;
}
function setBoardDisque(cx,cy,r){
  S.board.pts=boardDisquePts(cx,cy,r);
  boardChanged();
}

/* ==========================================================================
   Nets
   ========================================================================== */
function netColor(name){
  if(!name)return "#8b919c";
  if(/^(gnd|agnd|dgnd|pgnd|masse|0v)$/i.test(name))return "#e8746a";
  let h=0;
  for(let i=0;i<name.length;i++)h=(h*31+name.charCodeAt(i))|0;
  return "hsl("+(((h%360)+360)%360)+",64%,64%)";
}
function isPower(name){return PWR_RE.test(String(name||"").replace(/\s/g,""));}
/* ---------- classes de net ----------
   Une classe nomme un jeu de règles (largeur, isolation, via) et s'applique aux
   nets qu'on lui rattache. Tout net non rattaché suit la première, « Défaut ». */
const FALLBACK_CLASS={name:"Défaut",w:0.3,clr:0.25,via:0.8,drill:0.4};
function defClass(){return S.classes[0]||FALLBACK_CLASS;}
function classOf(net){
  const n=S.netClass[net];
  if(n){
    const c=S.classes.find(x=>x.name===n);
    if(c)return c;
  }
  return defClass();
}
function className(net){return classOf(net).name;}
function setNetClass(net,name){
  if(!net)return;
  if(!name||name===defClass().name)delete S.netClass[net];
  else S.netClass[net]=name;
}
/* LA LARGEUR D'UNE CLASSE SUR UNE COUCHE. Une classe a une largeur, `w`, et
   peut la préciser couche par couche dans `wL` ({ "0": 0.37, "3": 0.37 }) :
   une même impédance ne demande pas la même piste en microruban (dessus,
   dessous) et en triplaque (couches internes). Une couche absente de `wL`
   prend `w` — d'où, sans `wL`, exactement la largeur d'avant. `l` absent :
   la largeur générale. */
function classWidth(net,l){
  const cl=classOf(net);
  const v=(l!=null&&cl.wL)?+cl.wL[l]:NaN;
  return v>0?v:cl.w;
}
function defaultWidth(net,l){return classWidth(net,l);}
/* Le perçage réellement fait pour un via de cette classe : la cote demandée,
   sans jamais manger la rondelle au point de la faire disparaître. `mkVia` pose
   d'après cette formule ; tout ce qui a besoin de connaître le trou AVANT que le
   via existe la lit ici plutôt que de la recopier. */
function viaDrill(cl){return Math.min(cl.drill,cl.via-0.1);}
/* ---------- trou à trou ----------
   La bande de stratifié que le fabricant exige entre deux perçages. Elle ne
   dépend d'AUCUN net : c'est le foret qui la réclame, pas l'électricité. Deux
   vias de masse qui se rejoignent ne font pas deux trous, ils en font un seul,
   déchiré — le foret casse, et le fichier de perçage devient illisible. C'est
   pour cela qu'elle ne peut pas vivre dans les classes de net, où l'isolation,
   elle, s'annule d'office entre deux cuivres déjà reliés.
   0,25 mm est le minimum courant en fabrication standard. */
function holeClr(){
  const v=+S.rule.hole;
  return Number.isFinite(v)&&v>=0?v:0.25;
}
/* ---------- la matrice des natures de cuivre ----------
   La classe de net dit ce qu'un net exige de tout le monde. Elle ne sait pas
   dire qu'un via demande plus de place qu'une piste, ni qu'une pastille CMS
   supporte d'être serrée là où une pastille traversante ne le supporte pas —
   et c'est pourtant ainsi que les fabricants écrivent leurs règles, dans un
   tableau à double entrée que tout éditeur de CAO reprend.
   La matrice comble ce manque, et rien de plus : chaque case est un MINIMUM
   qui s'ajoute à la classe, jamais un remplacement. Une case à zéro — l'état
   d'usine, et celui de tous les documents écrits avant elle — laisse donc la
   classe seule maîtresse, et le contrôle rend exactement ce qu'il rendait.
   La case trou/trou est l'exception : il y avait déjà une règle pour elle
   (`S.rule.hole`), le foret n'attend pas de savoir ce qu'est un net, et elle
   se lit et s'écrit donc là où elle a toujours vécu. Le reste de la ligne
   « trou » n'existe pas : un perçage n'a d'isolation qu'avec un autre perçage,
   sa rondelle se charge du cuivre. */
const DRC_KINDS=[["trk","Piste"],["smd","Pastille CMS"],["th","Pastille TH"],
                 ["via","Via"],["cu","Cuivre"],["hole","Trou"]];
const DRC_ORDER=DRC_KINDS.map(k=>k[0]);
const DRC_KIND_NAME={};
for(const [k,n] of DRC_KINDS)DRC_KIND_NAME[k]=n;
/* Une case n'a qu'un nom, quel que soit le sens dans lequel on la demande :
   l'isolation piste/via est celle du via/piste. */
function matKey(a,b){
  const i=DRC_ORDER.indexOf(a), j=DRC_ORDER.indexOf(b);
  return i<=j?a+"|"+b:b+"|"+a;
}
/* Les cases que la matrice porte vraiment : tout sauf la ligne « trou », dont
   seule la diagonale existe et vit dans `S.rule.hole`. */
function matHas(a,b){
  if(DRC_ORDER.indexOf(a)<0||DRC_ORDER.indexOf(b)<0)return false;
  if(a==="hole"||b==="hole")return a===b;
  return true;
}
function matGet(a,b){
  if(a==="hole"&&b==="hole")return holeClr();
  if(!matHas(a,b))return 0;
  const m=S.rule.mat;
  const v=(m&&typeof m==="object")?+m[matKey(a,b)]:0;
  return Number.isFinite(v)&&v>0?v:0;
}
function matSet(a,b,v){
  if(a==="hole"&&b==="hole"){S.rule.hole=Math.max(0,+v||0);return;}
  if(!matHas(a,b))return;
  if(!S.rule.mat||typeof S.rule.mat!=="object")S.rule.mat={};
  const k=matKey(a,b), n=+v;
  if(Number.isFinite(n)&&n>0)S.rule.mat[k]=n;
  else delete S.rule.mat[k];
}
/* La plus grande case de la matrice, hors trou : elle entre dans la marge des
   fenêtres d'interrogation, comme l'isolation des classes. */
function matMax(){
  const m=S.rule.mat;
  if(!m||typeof m!=="object")return 0;
  let x=0;
  for(const k in m){
    if(k.indexOf("hole")>=0)continue;
    const v=+m[k];
    if(Number.isFinite(v)&&v>x)x=v;
  }
  return x;
}
/* L'exception de la paire différentielle, isolée pour que les deux mesures —
   celle des classes et celle de la matrice — la respectent à l'identique.
   Une paire tenue à 0,15 mm sous une classe qui exige 0,25 mm n'est pas une
   carte en faute : c'est le principe même de la paire, et sans cette exception
   le routeur refuserait de la poser, le DRC la condamnerait et les zones de
   cuivre l'écarteraient à tort. C'est aussi pour cela que la matrice ne peut
   pas la relever : une case piste/piste plus large la condamnerait de nouveau,
   par la porte de derrière. */
function dpGapPair(a,b){
  if(a&&b&&a!==b&&typeof dpOfNet==="function"){
    const d=dpOfNet(a);
    if(d&&(d.p===b||d.n===b))return dpMinGap(d);
  }
  return null;
}
/* ---------- les contraintes du gestionnaire (30-contraintes.js) ----------
   Le modèle vit ici, avec les classes qu'il complète, parce que `normDoc` le
   lit au démarrage et que l'isolation entre classes entre dans `clrK` : les
   deux tournent avant que le module du gestionnaire soit chargé.

   Une contrainte de net ou de classe : impédance cible et sa tolérance (%),
   longueur min / max (mm), nombre de vias max, couches permises. La matrice
   donne une isolation entre DEUX classes (« Alimentation | RF » : 0,5 mm) —
   un minimum qui s'ajoute aux classes, comme la matrice des natures : vide,
   le contrôle et le routeur rendent exactement ce qu'ils rendaient. Les
   groupes d'appariement égalisent des longueurs ou des délais. */
/* `cmNormRegle` et `cmNormGroupes` : commun/contraintes.js, partagés avec le
   schéma, qui saisit lui aussi des contraintes de net. */
function cmCle(a,b){a=String(a);b=String(b);return a<b?a+"|"+b:b+"|"+a;}
function cmNorm(src){
  const s=(src&&typeof src==="object"&&!Array.isArray(src))?src:{};
  const out={classes:cmNormNets(s.classes),nets:cmNormNets(s.nets),matrice:{},groupes:[]};
  const mx=s.matrice;
  if(mx&&typeof mx==="object"&&!Array.isArray(mx))
    for(const k of Object.keys(mx)){
      const p=String(k).split("|"), v=+mx[k];
      if(p.length===2&&p[0]&&p[1]&&Number.isFinite(v)&&v>0&&v<=50)out.matrice[cmCle(p[0],p[1])]=v;
    }
  out.groupes=cmNormGroupes(s.groupes);
  /* ce que le schéma a saisi : ses contraintes de net et ses groupes, gardés
     à part — le PCB les lit sans les recopier dans les siens, et un réglage
     fait dans le PCB passe devant (cmRegleDe, 30-contraintes.js) */
  const sc=(s.schema&&typeof s.schema==="object"&&!Array.isArray(s.schema))?s.schema:{};
  out.schema={nets:cmNormNets(sc.nets),groupes:cmNormGroupes(sc.groupes)};
  return out;
}
/* L'isolation que la matrice des classes impose entre les nets a et b ; 0 si
   la case est vide. Appelée par le contrôle et le routeur pour chaque paire
   d'objets voisins : une matrice vide sort tout de suite. */
function cmClrClasses(a,b){
  const m=S.contraintes&&S.contraintes.matrice;
  if(!m)return 0;
  for(const _ in m){
    const v=m[cmCle(classOf(a).name,classOf(b).name)];
    return v>0?v:0;
  }
  return 0;
}
function cmClrMax(){
  const m=S.contraintes&&S.contraintes.matrice;
  let x=0;
  if(m)for(const k in m){const v=+m[k];if(v>x)x=v;}
  return x;
}
/* L'ISOLEMENT D'UNE ZONE : celui des classes et de la matrice, au moins celui
   que la zone impose (`z.isol`). `z` : la zone, ou le seul nom de son net.
   `q`, la pastille dégagée s'il y en a une : son isolement propre (`q.clr`)
   compte aussi, comme dans KiCad. */
function clrZone(z,net,ka,kb,q){
  const o=z&&typeof z==="object"?z:null;
  return Math.max(clrK(o?(o.net||""):(z||""),net,ka,kb),o&&o.isol>0?o.isol:0,q&&q.clr>0?q.clr:0);
}
/* la zone du net de la pastille qui la recouvre sur la couche l */
function zoneDuPad(q,l){
  if(!q.net)return null;
  return S.zones.find(o=>o.l===l&&o.net===q.net&&!o.larme&&zoneContient(o,q.x,q.y))||null;
}
/* L'anneau autour d'une pastille reliée par bras : l'écart de la pastille,
   sinon celui de sa zone, sinon l'isolement de sa classe. */
function ecartThermique(q,l){
  if(q.thermalGap>0)return q.thermalGap;
  const z=zoneDuPad(q,l);
  return z&&z.brasEcart>0?z.brasEcart:classOf(q.net).clr;
}
/* Isolation entre deux nets : la plus exigeante des deux classes l'emporte, et
   la case de la matrice des classes si elle exige davantage. C'est celle-ci que
   le contrôle, le routeur et les zones de cuivre appliquent. `ka` et `kb` disent
   de quoi il s'agit — piste, pastille CMS, pastille traversante, via, cuivre
   plein ; sans eux, la matrice des natures ne compte pas. */
function clrK(a,b,ka,kb){
  const g=dpGapPair(a,b);
  if(g!=null)return g;
  return Math.max(classOf(a).clr,classOf(b).clr,matGet(ka,kb),cmClrClasses(a,b));
}
function maxClr(){
  let m=0;
  for(const c of S.classes)m=Math.max(m,c.clr);
  return Math.max(m||FALLBACK_CLASS.clr,matMax(),cmClrMax());
}
/* Classes que le schéma sait proposer, et les règles d'une classe créée pour
   l'occasion. « Lent » n'en a pas : c'est la classe par défaut. `re` retrouve
   une classe déjà là sous un autre nom (« Impédance 50Ω » pour RF). */
const SCH_CLASSES={
  Alimentation:{re:/aliment|power/i,       w:0.6, clr:0.25,via:0.9,drill:0.45},
  Masse:       {re:/masse|gnd|ground/i,    w:0.6, clr:0.25,via:0.9,drill:0.45},
  // isolation = 2 largeurs : la règle des 3W, d'axe à axe
  Horloge:     {re:/horloge|clock/i,       w:0.25,clr:0.5, via:0.8,drill:0.4},
  Rapide:      {re:/rapide|fast/i,         w:0.25,clr:0.25,via:0.8,drill:0.4},
  // largeur : 50 Ω sur la couche du dessus, d'après l'empilage
  RF:          {re:/^rf\b|imp[ée]dance/i,  w:0,   clr:0.5, via:0.8,drill:0.4},
  Analogique:  {re:/analog/i,              w:0.3, clr:0.35,via:0.8,drill:0.4},
  // une antenne rayonne : la vérification de la carte ne la juge qu'en fabrication
  Antenne:     {re:/antenn/i,              w:0.3, clr:0.5, via:0.8,drill:0.4}
};
/* LES CLASSES D'INTERFACE (commun/classes-interface.js) prennent les règles
   de leur famille — celles de la classe de la famille si la carte l'a (voir
   schClass), sinon celles-ci ; une famille Lent, celles de la classe par
   défaut (sans `w`) — et ne se retrouvent que sous leur nom exact. */
for(const k in CLASSES_INTERFACE){
  const f=SCH_CLASSES[CLASSES_INTERFACE[k].famille];
  SCH_CLASSES[k]=Object.assign({re:new RegExp("^"+k.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"$","i")},
    f&&{w:f.w,clr:f.clr,via:f.via,drill:f.drill});
}
function rfW50(){
  try{
    const g=dpStripGeom(0);
    let lo=0.05,hi=3;
    if(!(ltZ0(g,lo)>50&&ltZ0(g,hi)<50))return 0.3;
    for(let i=0;i<40;i++){const m=(lo+hi)/2;if(ltZ0(g,m)>50)lo=m;else hi=m;}
    return r3((lo+hi)/2);
  }catch(_){return 0.3;}
}
/* la classe de la carte qui répond à un nom de classe du schéma, créée au
   besoin ; null = classe par défaut */
function schClass(nom){
  const k=SCH_CLASSES[nom];
  if(!k)return null;
  const autres=S.classes.slice(1);
  const surCarte=(n,r)=>autres.find(x=>x.name.toLowerCase()===n.toLowerCase())||autres.find(x=>r.re.test(x.name));
  let c=surCarte(nom,k);
  if(!c){
    // une interface prend les règles de la classe de sa famille que la carte a réglée
    const fam=familleClasse(nom), kf=fam!==nom&&SCH_CLASSES[fam];
    const r=(kf&&surCarte(fam,kf))||("w" in k?k:defClass());
    c={name:nom,w:r.w||rfW50(),clr:r.clr,via:r.via,drill:r.drill};
    S.classes.push(c);
  }
  return c;
}
/* LES CLASSES QU'ON PEUT CHOISIR POUR UN NET : celles de la carte, puis celles
   que le schéma connaît et que la carte n'a pas encore (Horloge, RF, Antenne…).
   C'est la même liste que dans le schéma et la visionneuse IPC-2581 ; « Lent »
   n'y figure pas, c'est la classe par défaut. Une classe choisie dans la
   seconde liste est créée au premier rattachement, avec ses règles d'office. */
function classesAProposer(){
  const autres=S.classes.slice(1);
  return Object.keys(SCH_CLASSES).filter(k=>!autres.some(x=>
    x.name.toLowerCase()===k.toLowerCase()||SCH_CLASSES[k].re.test(x.name)));
}
function classOptionsHtml(courante){
  const neuves=classesAProposer();
  return S.classes.map(x=>'<option'+(x.name===courante?" selected":"")+titreClasse(x.name)+'>'+esc(x.name)+
      '</option>').join("")+
    (neuves.length?'<optgroup label="Nouvelle classe">'+
      neuves.map(k=>'<option value="'+esc(k)+'"'+titreClasse(k)+'>'+esc(k)+' +</option>').join("")+
      '</optgroup>':"");
}
/* Rattache un net à une classe donnée par son nom, en créant au besoin celle
   que le schéma connaît. Renvoie la classe effective. */
function poserClasseNet(net,nom){
  let c=S.classes.find(x=>x.name===nom)||null;
  if(!c&&SCH_CLASSES[nom])c=schClass(nom);
  setNetClass(net,c?c.name:undefined);
  return classOf(net);
}
/* CE QUE LE SCHÉMA A PUBLIÉ : classes, paires, nœuds bruyants. D'abord la
   session de l'onglet (le schéma ouvert avant, dans cet onglet), sinon la copie
   que le schéma garde par projet dans localStorage : le schéma et le PCB
   ouverts chacun dans son onglet depuis l'accueil n'ont pas la même session.
   `partiel` : le schéma n'a pas pu analyser (serveur absent), ses classes ne
   sont que les corrections et les évidences (masse, alimentations) ; un net
   qu'il ne cite pas garde alors celle qu'il a. */
function schemaPublie(){
  const lire=(st,k)=>{try{const r=st&&st.getItem(k);return r?JSON.parse(r):null;}catch(_){return null;}};
  const ss=typeof sessionStorage!=="undefined"?sessionStorage:null;
  const m=lire(ss,"web_cao_netclasses");
  const pub={classes:(m&&typeof m==="object")?m:null,paires:lire(ss,"web_cao_paires_diff"),
             bruyants:lire(ss,"web_cao_nets_bruyants"),partiel:lire(ss,"web_cao_netclasses_partiel")===1};
  if(!pub.classes){
    let projet="";
    try{projet=(typeof projNom==="function"&&projNom())||"";}catch(_){}
    const ls=projet&&typeof localStorage!=="undefined"?localStorage:null;
    const o=ls&&lire(ls,"web_cao_netclasses."+projet);
    if(o&&o.classes&&typeof o.classes==="object"){
      pub.classes=o.classes;pub.partiel=!!o.partiel;
      if(!pub.paires)pub.paires=o.paires||null;
      if(!pub.bruyants)pub.bruyants=o.bruyants||null;
    }
  }
  return pub;
}
/* Applique les classes venues du schéma (analyse + corrections faites là-bas)
   et, à défaut, rattache les nets d'alimentation à la classe du même nom.
   S.netClassAuto retient ce que cette fonction a posé : un net dont la classe
   y figure encore suit le schéma, même après coup ; un net rattaché à la main
   dans le PCB n'y figure plus, et le schéma n'y touche pas.
   Sans données du schéma (autre onglet, carte seule), on ne fait que compléter.
   Renvoie le nombre de nets changés. */
function autoClass(){
  const pub=schemaPublie();
  const map=pub.classes, partiel=pub.partiel;
  if(!S.netClassAuto)S.netClassAuto={};
  const pwr=S.classes.find(c=>/aliment/i.test(c.name));
  let n=0;
  for(const {name} of netTable()){
    const cur=S.netClass[name];
    if(cur&&S.netClassAuto[name]!==cur)continue;      // choix fait dans le PCB
    let cible;
    const cite=!!map&&Object.prototype.hasOwnProperty.call(map,name);
    if(!cite&&(!map||partiel)){
      if(cur||!(pwr&&isPower(name)))continue;
      cible=pwr;
    }else if(cite)cible=schClass(String(map[name]));
    else cible=(pwr&&isPower(name))?pwr:null;
    const nom=(cible&&cible!==defClass())?cible.name:undefined;
    if(nom!==cur){setNetClass(name,nom);n++;}
    if(nom)S.netClassAuto[name]=nom;else delete S.netClassAuto[name];
  }
  /* LES NŒUDS DE DÉCOUPAGE du schéma : la vérification de la carte les juge
     en agresseurs. Gardés dans le document, ils survivent au schéma fermé. */
  try{
    const b=pub.bruyants;
    if(Array.isArray(b)){
      const neuf=b.map(String).sort();
      if(JSON.stringify(neuf)!==JSON.stringify(S.netBruyants||[])){S.netBruyants=neuf;n++;}
    }
  }catch(_){}
  return n+autoPairs();
}
/* Les paires différentielles trouvées par le schéma — y compris par les noms
   de broches, sur des nets « $BN… » que la détection par nom ne voit pas —
   deviennent des paires de la carte. Seulement entre nets rapides (Rapide,
   Horloge, RF) ou d'une même interface (USB FS, CAN, RS-485 sont de famille
   Lent) : les entrées + et - d'un AOP ne se routent pas en paire 90 Ω.
   S.dpSchema retient les paires déjà proposées : une paire supprimée à la
   main ne revient pas à la synchro suivante. Renvoie le nombre de paires créées. */
function autoPairs(){
  const pub=schemaPublie();
  const paires=pub.paires, classes=pub.classes;
  if(!Array.isArray(paires)||!classes||typeof classes!=="object")return 0;
  if(!Array.isArray(S.dpSchema))S.dpSchema=[];
  const nets=new Set(netTable().map(x=>x.name)), vite=/^(Rapide|Horloge|RF)$/;
  const rapide=c=>vite.test(familleClasse(c||""));   // une interface : sa famille
  let k=0;
  for(const pr of paires){
    if(!Array.isArray(pr)||pr.length!==2)continue;
    const p=String(pr[0]),n=String(pr[1]),cle=p+"|"+n;
    if(S.dpSchema.indexOf(cle)>=0||!nets.has(p)||!nets.has(n))continue;
    const memeInterface=classes[p]===classes[n]&&Object.prototype.hasOwnProperty.call(CLASSES_INTERFACE,classes[p]);
    if(!memeInterface&&(!rapide(classes[p])||!rapide(classes[n])))continue;
    S.dpSchema.push(cle);
    if(dpOfNet(p)||dpOfNet(n))continue;          // déjà dans une paire
    const m=dpMatch(p,n);
    S.dpPairs.push({id:S.nextId++,name:dpFreeName(m?m.base:"PAIRE"),p:m?m.p:p,n:m?m.n:n});
    k++;
  }
  return k;
}

function pcbAppliquerClassesSuggerees(){
  const n=autoClass();
  if(typeof zoneCache!=="undefined")zoneCache.clear();
  if(typeof touch==="function")touch();
  if(typeof refreshPanels==="function")refreshPanels();
  if(typeof draw==="function")draw();
  return n;
}
/* Une correction de classe faite dans le schéma arrive ici en direct. */
try{
  if(typeof BroadcastChannel!=="undefined"){
    const bc=new BroadcastChannel("web_cao_patterns_sync");
    if(bc.unref)bc.unref();                 // Node : ne retient pas le banc d'essai
    bc.onmessage=ev=>{
      const d=ev.data;
      if(!d||d.type!=="netclasses_updated"||!d.classes||typeof d.classes!=="object")return;
      // le schéma d'un autre projet, ouvert à côté, ne touche pas cette carte
      const ici=(typeof projNom==="function"&&projNom())||"";
      if(d.projet&&ici&&d.projet!==ici)return;
      try{
        sessionStorage.setItem("web_cao_netclasses",JSON.stringify(d.classes));
        if(Array.isArray(d.paires))sessionStorage.setItem("web_cao_paires_diff",JSON.stringify(d.paires));
        if(Array.isArray(d.bruyants))sessionStorage.setItem("web_cao_nets_bruyants",JSON.stringify(d.bruyants));
        sessionStorage.setItem("web_cao_netclasses_partiel",d.partiel?"1":"0");
      }catch(_){}
      if(!S.fps.length)return;
      const avant=JSON.stringify(S.classes);
      const n=autoClass();
      if(!n&&avant===JSON.stringify(S.classes))return;
      if(typeof push==="function")push();       // une étape Ctrl+Z, comme toute écriture
      pcbAppliquerClassesSuggerees();
      if(typeof hint==="function")hint("Classes de nets et paires mises à jour depuis le schéma ("+n+" changement(s)).");
    };
  }
}catch(_){}
/* liste des nets présents, avec leurs nœuds */
function netTable(){
  const m=new Map();
  for(const fp of S.fps)
    for(const q of padsOf(fp)){
      if(!q.net)continue;
      if(!m.has(q.net))m.set(q.net,{name:q.net,nodes:[],color:netColor(q.net)});
      m.get(q.net).nodes.push({ref:fp.ref,pin:q.n,id:fp.id});
    }
  for(const t of S.tracks) if(t.net&&!m.has(t.net))
    m.set(t.net,{name:t.net,nodes:[],color:netColor(t.net)});
  return [...m.values()].sort((a,b)=>
    (isPower(b.name)?1:0)-(isPower(a.name)?1:0) ||
    String(a.name).localeCompare(String(b.name),"fr",{numeric:true}));
}

/* ==========================================================================
   Paires différentielles — le modèle
   --------------------------------------------------------------------------
   Une paire, c'est deux nets qu'on route ensemble : la piste P et la piste N,
   côte à côte, à écartement constant. Ce qui la définit tient en trois choses
   — le couple de nets, la largeur des pistes et l'écart entre elles — et c'est
   ce couple largeur/écart qui fixe l'impédance différentielle. Tout le reste
   du programme continue de ne voir que deux nets ordinaires : une paire ne
   crée aucun objet sur la carte, elle dit seulement comment les router et ce
   que le contrôle DRC doit vérifier.

   Les **règles** sont rangées à part, comme les classes de net : une règle
   nomme un jeu de contraintes (mini, préféré, maxi, pour la largeur comme pour
   l'écart) et s'applique aux paires qu'elle vise. La première règle qui vise
   la paire l'emporte — la priorité, c'est l'ordre de la liste, comme dans les
   règles de conception dont ce panneau reprend la disposition.
   ========================================================================== */
/* Les suffixes qui font une paire, du plus explicite au plus court. C'est la
   règle de KiCad (« les noms doivent se terminer par N/P ou +/- »), élargie
   aux notations qu'on rencontre sur les bus série : USB_DP/USB_DM, D+/D-,
   TXP/TXN. La détection ne propose une paire que si les DEUX nets existent :
   « VCCN » tout seul n'a jamais fait un net différentiel. */
const DP_SUF=[["dp","dm"],["dp","dn"],["d+","d-"],["tp","tn"],["rp","rn"],
              ["hsp","hsm"],["+","-"],["p","n"]];
const DP_SEP=/[_\-.]$/;
/* Découpe un nom de net en (base, séparateur, suffixe) pour chacun des
   arrangements possibles. Le suffixe le plus long est essayé d'abord : sans
   cela « USB_DP » se lirait « USB_D » + « P », et son complémentaire serait
   « USB_DN » au lieu de « USB_DM ». */
function dpSplit(net){
  const s=String(net||"");
  const out=[];
  for(const [a,b] of DP_SUF)
    for(const [suf,pol] of [[a,"p"],[b,"n"]]){
      if(s.length<=suf.length)continue;
      const tail=s.slice(s.length-suf.length);
      if(tail.toLowerCase()!==suf)continue;
      let base=s.slice(0,s.length-suf.length), sep="";
      if(DP_SEP.test(base)){sep=base.slice(-1);base=base.slice(0,-1);}
      if(!base)continue;
      out.push({base:base,sep:sep,pol:pol,suf:tail,mate:pol==="p"?b:a});
    }
  return out;
}
/* Le nom complémentaire, écrit comme l'original : suffixe en capitales si
   l'original l'était, en minuscules sinon. « USB_DP » donne « USB_DM », et
   « usb_dp » donne « usb_dm ». */
function dpMateName(sp){
  const up=sp.suf===sp.suf.toUpperCase();
  return sp.base+sp.sep+(up?sp.mate.toUpperCase():sp.mate);
}
/* La paire que forment deux nets, s'ils en forment une : {p,n,base}. L'ordre
   des arguments n'a pas d'importance, c'est le suffixe qui décide qui est P. */
function dpMatch(a,b){
  for(const sp of dpSplit(a))
    if(dpMateName(sp)===b)
      return sp.pol==="p"?{p:a,n:b,base:sp.base}:{p:b,n:a,base:sp.base};
  return null;
}
/* Les paires que la netlist contient sans qu'on ait rien déclaré. Sert au
   bouton « Détecter » du panneau : c'est le DpNetPair du routeur de KiCad,
   appliqué à toute la carte d'un coup plutôt qu'au net cliqué. */
function dpDetect(){
  const nets=netTable().map(n=>n.name), seen=new Set(), out=[];
  for(const a of nets){
    if(seen.has(a))continue;
    for(const sp of dpSplit(a)){
      const b=dpMateName(sp);
      if(b===a||nets.indexOf(b)<0||seen.has(b))continue;
      const m=dpMatch(a,b);
      if(!m)continue;
      seen.add(a);seen.add(b);
      out.push({name:m.base,p:m.p,n:m.n});
      break;
    }
  }
  return out;
}
/* ---------- accès aux paires ---------- */
function dpByName(name){return S.dpPairs.find(x=>x.name===name)||null;}
/* La paire à laquelle appartient un net, ou null. Un net n'est que dans une
   paire à la fois : la première trouvée est la bonne. */
function dpOfNet(net){
  if(!net)return null;
  return S.dpPairs.find(x=>x.p===net||x.n===net)||null;
}
/* Un nom de paire libre, dérivé de la base commune aux deux nets. */
function dpFreeName(base){
  const b=String(base||"PAIRE").replace(/[_\-.]+$/,"")||"PAIRE";
  if(!dpByName(b))return b;
  for(let k=2;k<999;k++)if(!dpByName(b+"_"+k))return b+"_"+k;
  return b+"_"+S.nextId;
}
/* ---------- les deux nets en attente, côté panneau ----------
   Ce que le panneau des paires retient entre deux reconstructions : les deux
   nets désignés dans ses listes, tant que « Créer la paire » n'a pas été
   cliqué. Rien n'en va dans le document — ce n'est pas de l'état de carte,
   c'est un geste en cours.

   Pourquoi ici et non dans `09-diffpair`, où vit le panneau : `init()` appelle
   `refreshPanels()`, donc `buildDiffPairs()`, avant que les déclarations de
   `09` se soient exécutées. En un seul fichier les fonctions y sont remontées,
   mais pas les `let` — un `let` de `09` lu à cet instant lève une erreur de
   zone morte. Déclarés dans `01-core`, qui ouvre la marche, ils sont prêts. */
let _dpNewP="", _dpNewN="";

/* ---------- règles ----------
   La règle d'usine sert tant qu'aucune n'a été écrite : mêmes valeurs que la
   classe par défaut pour la largeur, et un écart de 0,15 mm — de quoi tenir
   90 Ω sur un FR-4 de 1,6 mm en quatre couches. `defClass()` a le même rôle
   pour les classes de net, et le même garde-fou : une carte sans règle se
   route quand même. */
const DP_FALLBACK={name:"PairesDiff_1",comment:"",uid:"",scope:"",
                   allLayers:true,
                   minW:0.15,prefW:0.2,maxW:0.4,
                   minGap:0.13,prefGap:0.15,maxGap:0.4,
                   maxUncoupled:12.7,useImp:false,imp:"",layers:{}};
/* La règle qui vise une paire : la première de la liste qui la nomme, sinon la
   première qui ne restreint rien, sinon la règle d'usine. `scope` vide vise
   toutes les paires — c'est le « aucune paire visée » du panneau, qui laisse
   la règle s'appliquer partout. */
function dpRuleFor(pair){
  const nm=pair&&pair.name;
  for(const r of S.dpRules)if(r.scope&&nm&&r.scope===nm)return r;
  for(const r of S.dpRules)if(!r.scope)return r;
  return DP_FALLBACK;                   // la règle d'une autre paire ne vaut pas pour celle-ci
}
/* Les six contraintes, résolues pour une couche donnée. Une règle porte des
   valeurs générales et, si elle ne s'applique pas à toutes les couches, des
   retouches couche par couche : c'est le tableau du bas du panneau. */
const DP_KEYS=["minW","prefW","maxW","minGap","prefGap","maxGap"];
function dpValues(rule,layer){
  const r=rule||DP_FALLBACK, out={};
  for(const k of DP_KEYS)out[k]=r[k];
  if(!r.allLayers&&r.layers){
    const o=r.layers[layer];
    if(o)for(const k of DP_KEYS)if(Number.isFinite(+o[k]))out[k]=+o[k];
  }
  out.maxUncoupled=r.maxUncoupled;
  return out;
}
/* Le plus petit écart que la règle admette, toutes couches confondues : c'est
   la distance dont l'isolation ne doit jamais descendre entre les deux nets de
   la paire. `clrK` s'en sert, et il ne connaît pas la couche. */
function dpMinGap(pair){
  const r=dpRuleFor(pair);
  let m=r.minGap;
  if(!r.allLayers&&r.layers)
    for(const k in r.layers){
      const v=+r.layers[k].minGap;
      if(Number.isFinite(v)&&v<m)m=v;
    }
  return Math.max(0.02,m);
}
/* ---------- l'isolation entre les DEUX VIAS d'une paire ----------
   `clrK` rend, entre les deux nets d'une paire, l'écart de la règle de paire
   — 0,13 mm typiquement, bien en deçà de ce que la classe exigerait. C'est le
   principe même de la paire, et c'est juste POUR LES PISTES : l'écart tenu au
   centième sur toute la longueur, c'est ce qui fait l'impédance différentielle,
   et le refuser reviendrait à interdire la paire.

   Sur les VIAS, ce raisonnement ne tient plus. Là, le couplage est déjà rompu —
   c'est même ce que mesure la longueur découplée — et ce qui reste face à face,
   c'est du cuivre d'un net contre du cuivre d'un autre, que le graveur traite
   comme partout ailleurs. Les deux vias d'une paire se tenaient donc plus
   serrés que deux vias posés à la main, sans que rien ne le justifie : c'est
   visible à l'œil sur une carte qui mélange les deux.
   D'où cette cote à part : l'isolation ORDINAIRE des deux classes, et jamais
   moins que le minimum de la règle de paire — une paire plus large que sa
   classe reste une paire. */
function dpViaGap(pair){
  return Math.max(classOf(pair.p).clr, classOf(pair.n).clr, dpMinGap(pair));
}
/* Largeur et écart de tracé d'une paire sur une couche : les valeurs
   préférées, ramenées entre le mini et le maxi — une règle retouchée à la main
   peut se contredire, et le routeur ne doit pas poser du cuivre hors bornes. */
function dpGeom(pair,layer){
  const v=dpValues(dpRuleFor(pair),layer==null?S.active:layer);
  const w=clamp(v.prefW,Math.min(v.minW,v.maxW),Math.max(v.minW,v.maxW));
  const g=clamp(v.prefGap,Math.min(v.minGap,v.maxGap),Math.max(v.minGap,v.maxGap));
  return {w:Math.max(0.05,w),gap:Math.max(0.02,g),v:v};
}
/* Identifiant de règle : huit lettres, comme celui que les logiciels de CAO
   collent sur chaque règle. Il ne sert qu'à la désigner sans ambiguïté dans un
   échange — deux règles renommées pareil restent distinctes — et se range avec
   le document. */
function dpUid(){
  let s="";
  for(let i=0;i<8;i++)s+="ABCDEFGHIJKLMNOPQRSTUVWXYZ"[Math.floor(Math.random()*26)];
  return s;
}

/* ==========================================================================
   Impédance différentielle
   --------------------------------------------------------------------------
   L'empilage physique dit déjà tout ce qu'il faut : l'épaisseur qui sépare la
   piste de son plan de référence, la constante diélectrique du stratifié et
   l'épaisseur du cuivre. Reste à en tirer l'impédance, avec les formules
   approchées de l'IPC-2141 — celles que tout le monde emploie pour dégrossir,
   à ±10 % près. Le fabricant, lui, tranchera au calcul de champ : ce panneau
   sert à partir avec des cotes plausibles, pas à signer une commande.
   ========================================================================== */
/* Profils courants : ce que demandent les bus qu'on route en paire. */
const DP_PROFILES=[{id:"D90",z:90,n:"D90 — USB 2.0"},
                   {id:"D100",z:100,n:"D100 — Ethernet, LVDS"},
                   {id:"D85",z:85,n:"D85 — PCIe, USB 3"},
                   {id:"D120",z:120,n:"D120 — CAN, RS-485"}];
function dpProfile(id){return DP_PROFILES.find(p=>p.id===id)||null;}
/* Une couche porte un plan de référence si son rôle en est un, ou si une zone
   pleine carte y a été posée — même vérité que pour le DRC : le cuivre
   réellement en place, pas l'intention. */
function dpIsPlane(i){
  if(rolePlane(layerRole(i)))return true;
  return S.zones.some(z=>z.l===i&&z.auto);
}
/* Épaisseur de diélectrique entre deux couches de cuivre, et Dk moyen pondéré
   par l'épaisseur. */
function dpDiBetween(a,b){
  if(b<a){const k=a;a=b;b=k;}
  let t=0,s=0;
  for(let i=a;i<b;i++){const d=diAt(i);t+=d.t;s+=d.t*d.er;}
  return {t:r4(t),er:t>0?r4(s/t):4.5};
}
/* La géométrie vue par les formules : microruban quand la couche n'a de plan
   que d'un côté — les deux faces extérieures —, triplaque quand elle en a de
   part et d'autre. `h` est la distance au plan le plus proche ; pour la
   triplaque, `b` est la distance entre les deux plans. */
function dpStripGeom(layer){
  const i=clamp(layer==null?S.active:layer,0,S.cu-1);
  let up=null,dn=null;
  for(let k=i-1;k>=0;k--)if(dpIsPlane(k)){up=k;break;}
  for(let k=i+1;k<S.cu;k++)if(dpIsPlane(k)){dn=k;break;}
  const t=cuT(i);
  if(up!=null&&dn!=null){
    const a=dpDiBetween(up,i), c=dpDiBetween(i,dn);
    return {kind:"strip",h:Math.min(a.t,c.t),b:r4(a.t+c.t+t),
            er:r4((a.er*a.t+c.er*c.t)/Math.max(1e-6,a.t+c.t)),t:t,ref:2};
  }
  const near=up!=null?up:dn;
  if(near==null){                       // aucun plan : on se rabat sur le voisin
    const j=i===0?Math.min(1,S.cu-1):i-1;
    const d=dpDiBetween(i,j);
    return {kind:"micro",h:d.t||0.2,b:0,er:d.er,t:t,ref:0};
  }
  const d=dpDiBetween(i,near);
  return {kind:"micro",h:d.t||0.2,b:0,er:d.er,t:t,ref:1};
}
/* Impédance caractéristique d'une piste seule, puis impédance différentielle
   de la paire. `s` est l'écart entre bords de cuivre.

   UNE SEULE FORMULE LÉGÈRE POUR TOUT L'ÉDITEUR. Le microruban passait ici par
   la forme IPC-2141A — 87/√(εr+1,41)·ln(5,98h/(0,8w+t)) — pendant que la fiche
   « Ligne de transmission » passait par Hammerstad-Jensen : 45,9 Ω contre
   51,0 Ω sur la même piste, dans le même outil, sans rien pour trancher. C'est
   `ltZ0()` qui tranche, parce qu'elle est celle des deux qui se recoupe avec
   le solveur de section (48,0 Ω) une fois l'épaisseur du cuivre prise en
   compte. La forme IPC reste pour la triplaque, où les deux ne différaient
   pas. Le facteur de couplage `k` ci-dessous, lui, ne bouge pas. */
function dpZ0(g,w){
  return ltZ0(g,w);
}
function dpZdiff(w,s,layer){
  const g=dpStripGeom(layer), z0=dpZ0(g,w);
  if(!(z0>0))return 0;
  const k=g.kind==="strip"
    ? 1-0.347*Math.exp(-2.9*s/Math.max(g.b,1e-4))
    : 1-0.48 *Math.exp(-0.96*s/Math.max(g.h,1e-4));
  return r3(2*z0*Math.max(0.05,k));
}
/* La largeur qui tombe sur l'impédance visée, à écart fixé — par dichotomie,
   l'impédance étant décroissante en largeur. Rien de mieux à faire : ces
   formules ne s'inversent pas. */
function dpSolveW(target,s,layer){
  let lo=0.05,hi=2;
  if(dpZdiff(hi,s,layer)>target)return r3(hi);
  if(dpZdiff(lo,s,layer)<target)return r3(lo);
  for(let i=0;i<48;i++){
    const m=(lo+hi)/2;
    if(dpZdiff(m,s,layer)>target)lo=m;else hi=m;
  }
  return r3((lo+hi)/2);
}
/* Et l'écart qui tombe sur l'impédance visée, à largeur fixée : croissant,
   celui-là — écarter les pistes les découple et fait monter Zdiff. */
function dpSolveGap(target,w,layer){
  let lo=0.05,hi=3;
  if(dpZdiff(w,lo,layer)>target)return r3(lo);
  if(dpZdiff(w,hi,layer)<target)return r3(hi);
  for(let i=0;i<48;i++){
    const m=(lo+hi)/2;
    if(dpZdiff(w,m,layer)<target)lo=m;else hi=m;
  }
  return r3((lo+hi)/2);
}

/* ==========================================================================
   Ligne de transmission — ce qu'une piste vaut électriquement
   --------------------------------------------------------------------------
   Une piste n'est pas un fil : c'est une ligne, et l'empilage physique dit
   déjà tout ce qu'il faut pour la calculer — la hauteur de diélectrique qui la
   sépare de son plan de référence, la permittivité du stratifié, l'épaisseur
   du cuivre. `dpStripGeom()` a cherché ces plans pour la paire différentielle,
   on s'en sert tel quel : microruban quand la couche n'a de plan que d'un
   côté, triplaque quand elle en a des deux.

   Les formules sont analytiques et fermées — Hammerstad pour la permittivité
   effective, Wheeler pour l'impédance du microruban, IPC-2141A pour la
   triplaque. Elles tiennent en quelques multiplications : le panneau les
   recalcule à chaque changement de sélection sans qu'on ait à s'en soucier,
   là où un calcul de champ 2D demanderait un aller-retour au serveur.

   Les longueurs sont en millimètres comme partout ailleurs, et la vitesse de
   la lumière avec elles : les retards sortent alors en secondes, les capacités
   en farads et les inductances en henrys, sans facteur de conversion caché en
   chemin. C'est le panneau qui les remet en picosecondes et en picofarads.
   ========================================================================== */
const LT_C0=2.99792458e11;              // vitesse de la lumière, en mm/s

/* ltWeff, ltEeff et ltZ0 (la formule légère) : commun/simulation-em.js, partagés
   avec la visionneuse. */
/* Ce qu'un segment vaut : sa géométrie, son impédance, son retard, et les deux
   éléments répartis qui s'en déduisent — C = t/Z₀, L = t·Z₀. La géométrie de
   couche peut être fournie par l'appelant : elle ne dépend que de la couche,
   inutile de rechercher les plans de référence une fois par segment. */
function ltSeg(t,g){
  const geo=g||dpStripGeom(t.l), eeff=ltEeff(geo,t.w), z0=ltZ0(geo,t.w);
  const len=trkLen(t), tpd=len*Math.sqrt(eeff)/LT_C0;
  return {l:t.l,w:t.w,len:len,g:geo,eeff:eeff,z0:z0,tpd:tpd,
          c:z0>0?tpd/z0:0,ind:tpd*z0};
}
/* Un via n'est pas un fil non plus : c'est un tube inductif, et une pastille
   qui regarde les plans à travers leur dégagement. Les deux formules sont
   celles de Johnson (« High-Speed Digital Design »), écrites en pouces à
   l'origine — 5,08/25,4 donne le 0,2 de l'inductance, et la capacité ne
   dépend que de rapports sauf pour l'épaisseur traversée.

   L'épaisseur retenue est la longueur percée entière : un via traversant
   croise tous les plans, et la capacité qui en sort est un majorant. Le
   dégagement du plan n'est pas dessiné, il se déduit de l'isolation de classe
   du net — c'est bien ce que le rendu et le DRC dégagent autour d'un via. */
function ltVia(v){
  const h=Math.max(stackSpan(v.a,v.b),1e-3), d=Math.max(0.05,v.drill||0.2);
  const er=dpDiBetween(v.a,v.b).er;
  const d1=Math.max(d+0.05,v.d||d+0.2);                 // pastille
  const d2=d1+2*Math.max(0.05,classOf(v.net).clr);      // dégagement dans le plan
  return {h:h,er:er,
          ind:Math.max(0,0.2*h*(Math.log(4*h/d)+1))*1e-9,
          cap:Math.max(0,1.41*er*(h/25.4)*d1/Math.max(1e-3,d2-d1))*1e-12,
          tpd:h*Math.sqrt(er)/LT_C0};
}
/* La ligne entière. La sélection peut changer de largeur, changer de couche,
   franchir des vias : chaque segment se calcule seul, puis on somme ce qui se
   somme — les retards, les capacités, les inductances. L'impédance, elle, ne
   se somme pas. On en donne l'étendue, l'équivalent √(L/C) que voit un front
   parcourant la ligne entière, et le détail par tronçon dès qu'elle cesse
   d'être uniforme : c'est là que les réflexions naissent.

   Les tronçons regroupent les segments de même couche et même largeur — un
   coude à 45° en fait trois, ils n'ont qu'une ligne à eux tous. */
function ltLine(tracks,vias){
  const geos=new Map(), geoOf=l=>{
    if(!geos.has(l))geos.set(l,dpStripGeom(l));
    return geos.get(l);
  };
  const segs=(tracks||[]).map(t=>ltSeg(t,geoOf(t.l))).filter(s=>s.len>1e-9);
  const out={n:segs.length,len:0,tpd:0,c:0,ind:0,groups:[],kinds:[],
             z0min:null,z0max:null,noRef:false,
             vias:{n:0,h:0,ind:0,cap:0,tpd:0}};
  const key=new Map();
  for(const s of segs){
    out.len+=s.len;out.tpd+=s.tpd;out.c+=s.c;out.ind+=s.ind;
    if(!s.g.ref)out.noRef=true;
    if(out.kinds.indexOf(s.g.kind)<0)out.kinds.push(s.g.kind);
    if(s.z0>0){
      out.z0min=out.z0min==null?s.z0:Math.min(out.z0min,s.z0);
      out.z0max=out.z0max==null?s.z0:Math.max(out.z0max,s.z0);
    }
    const k=s.l+"|"+r3(s.w);
    let gr=key.get(k);
    if(!gr){
      gr={l:s.l,w:r3(s.w),n:0,len:0,tpd:0,c:0,ind:0,
          z0:s.z0,eeff:s.eeff,kind:s.g.kind,h:s.g.h,b:s.g.b,ref:s.g.ref,er:s.g.er};
      key.set(k,gr);out.groups.push(gr);
    }
    gr.n++;gr.len+=s.len;gr.tpd+=s.tpd;gr.c+=s.c;gr.ind+=s.ind;
  }
  for(const v of (vias||[])){
    const x=ltVia(v);
    out.vias.n++;out.vias.h+=x.h;out.vias.ind+=x.ind;
    out.vias.cap+=x.cap;out.vias.tpd+=x.tpd;
  }
  out.groups.sort((a,b)=>b.len-a.len||a.l-b.l);
  out.z0eq=out.c>0?r3(Math.sqrt(out.ind/out.c)):0;
  out.uniform=out.groups.length<2;
  /* totaux vias compris : le tube ajoute son retard, sa self et sa capacité */
  out.tpdAll=out.tpd+out.vias.tpd;
  out.cAll=out.c+out.vias.cap;
  out.indAll=out.ind+out.vias.ind;
  out.psmm=out.len>0?r3(out.tpd*1e12/out.len):0;   // retard par millimètre
  return out;
}
