"use strict";
/* =============================================================================
   test/banc-innerhtml.js — garde contre l'oubli d'échappement avant innerHTML.
   node test/banc-innerhtml.js            → vert si tout HTML injecté est sûr ou listé
   node test/banc-innerhtml.js --generer  → la liste des sites à justifier, au format
                                            de test/banc-innerhtml-liste.txt

   L'application lit des fichiers tiers (KiCad, IPC-2581, données JLCPCB/LCSC) et le
   serveur local a des routes d'écriture : une chaîne d'un fichier importée telle
   quelle dans innerHTML est un XSS sur l'origine de web_cao. Le banc relit les
   sources (pas les tests ni dist/) et repère chaque affectation innerHTML /
   outerHTML (= ou +=) et chaque insertAdjacentHTML dont l'expression assemble du
   texte (concaténation « + » ou interpolation ${…}). Un tel site passe si chaque
   morceau est sûr : un littéral, un nombre, esc(…) (commun/echappe.js) ou un autre
   échappement complet, un .toFixed(…)/.length, un ternaire ou un .map(x=>…).join("")
   dont les branches sont sûres. Sinon il doit être justifié : marqueur
   « // html-sûr : raison » sur sa ligne ou celle du dessus, ou ligne dans
   test/banc-innerhtml-liste.txt (fichier | texte de la ligne).
   shortcut: une variable assemblée plus haut (h += …; el.innerHTML = h) passe sans
   contrôle ; seule l'expression affectée est relue — une analyse de flux viendrait
   si des oublis passent par là.

   Second garde-fou, la CSP du serveur (script-src 'self', rust/serveur/src/poste.rs) :
   aucun attribut gestionnaire en ligne (onclick="…", onchange=…) dans une page servie
   ni dans une chaîne HTML d'un .js, aucun <script> sans src dans une page servie, ni eval. Le
   navigateur les refuserait en silence : un bouton mort. Le bouton dit son action par
   data-act (ou un id) et le script le branche (addEventListener, el.onclick = f).
   ============================================================================= */
const fs = require("fs"), path = require("path");
const RACINE = path.join(__dirname, "..");
const LISTE = path.join(__dirname, "banc-innerhtml-liste.txt");
/* échappements complets (les cinq caractères ou leur contexte) acceptés comme esc */
const ECHAPPEMENTS = ["esc", "histoEchap", "ipcEsc"];

/* ---------- le texte du code, chaînes, gabarits, commentaires et regex blanchis ----------
   Même longueur, mêmes sauts de ligne : un index du masque est un index de la source.
   Les guillemets et les ${ } d'un gabarit restent : l'intérieur de ${ } est du code. */
function masquer(s, comms) {                   // comms : reçoit les [début, fin) des commentaires
  const o = s.split(""), pile = [];
  let prof = 0, prec = "";
  const blanc = (a, b) => { for (let k = a; k < b; k++) if (o[k] !== "\n") o[k] = " "; };
  const regexPossible = i => {
    if (!prec || /[(,=:[!&|?{};+\-*%<>~^]/.test(prec)) return true;
    let j = i - 1; while (j >= 0 && /\s/.test(s[j])) j--;
    let k = j; while (k >= 0 && /\w/.test(s[k])) k--;
    return /^(return|typeof|case|in|of|void|delete|throw)$/.test(s.slice(k + 1, j + 1));
  };
  const gabarit = j => {                       // j : juste après ` ou après la } d'un ${ }
    for (; j < s.length; j++) {
      if (s[j] === "\\") { blanc(j, j + 2); j++; continue; }
      if (s[j] === "`") { prec = "`"; return j; }
      if (s[j] === "$" && s[j + 1] === "{") { pile.push(prof); prof++; prec = "{"; return j + 1; }
      blanc(j, j + 1);
    }
    return j;
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "/" && s[i + 1] === "/") { const j = s.indexOf("\n", i); const f = j < 0 ? s.length : j; blanc(i, f); if (comms) comms.push([i, f]); i = f - 1; continue; }
    if (c === "/" && s[i + 1] === "*") { const j = s.indexOf("*/", i + 2); const f = j < 0 ? s.length : j + 2; blanc(i, f); if (comms) comms.push([i, f]); i = f - 1; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1;
      for (; j < s.length && s[j] !== c && s[j] !== "\n"; j++) if (s[j] === "\\") j++;
      blanc(i + 1, j); i = j; prec = c; continue;
    }
    if (c === "`") { i = gabarit(i + 1); continue; }
    if (c === "/" && regexPossible(i)) {
      let j = i + 1, classe = false;
      for (; j < s.length && s[j] !== "\n"; j++) {
        if (s[j] === "\\") { j++; continue; }
        if (classe) { if (s[j] === "]") classe = false; continue; }
        if (s[j] === "[") classe = true; else if (s[j] === "/") break;
      }
      if (s[j] === "/") { blanc(i + 1, j); i = j; prec = "/"; continue; }
    }
    if (c === "{") prof++;
    else if (c === "}") { prof--; if (pile.length && pile[pile.length - 1] === prof) { pile.pop(); i = gabarit(i + 1); continue; } }
    if (!/\s/.test(c)) prec = c;
  }
  return o.join("");
}
/* une page HTML : seul le contenu de ses <script> est du code */
function scriptsDe(html) {
  let o = html.replace(/[^\n]/g, " ");
  const re = /(<script\b[^>]*>)([\s\S]*?)<\/script>/gi;
  let r;
  while ((r = re.exec(html))) {
    const a = r.index + r[1].length;
    o = o.slice(0, a) + r[2] + o.slice(a + r[2].length);
  }
  return o;
}

/* ---------- découpe au niveau 0 (hors parenthèses, crochets, accolades) ---------- */
function ferme(e, i) {                         // index de la fermante assortie à e[i]
  let p = 0;
  for (let j = i; j < e.length; j++) {
    if ("([{".includes(e[j])) p++;
    else if (")]}".includes(e[j]) && --p === 0) return j;
  }
  return -1;
}
function ouvre(e, i) {                         // index de l'ouvrante assortie à e[i]
  let p = 0;
  for (let j = i; j >= 0; j--) {
    if (")]}".includes(e[j])) p++;
    else if ("([{".includes(e[j]) && --p === 0) return j;
  }
  return -1;
}
function decoupe(e, estSep) {                  // morceaux séparés là où estSep(j) au niveau 0
  const parts = []; let p = 0, a = 0;
  for (let j = 0; j < e.length; j++) {
    const c = e[j];
    if ("([{".includes(c)) p++;
    else if (")]}".includes(c)) p--;
    else if (p === 0) { const n = estSep(j); if (n) { parts.push(e.slice(a, j)); a = j + n; j += n - 1; } }
  }
  parts.push(e.slice(a));
  return parts;
}
function finExpr(m, k) {                       // fin de l'expression affectée qui commence en k
  let p = 0;
  for (let j = k; j < m.length; j++) {
    const c = m[j];
    if ("([{".includes(c)) p++;
    else if (")]}".includes(c)) { if (p === 0) return j; p--; }
    else if (p === 0 && (c === ";" || c === ",")) return j;
    else if (p === 0 && c === "\n") {
      const avant = m.slice(k, j).trimEnd(), apres = m.slice(j).trimStart();
      if (avant && !/[+\-*?:=(,|&<>]$/.test(avant) && !/^[+\-*?:.|&]/.test(apres)) return j;
    }
  }
  return m.length;
}

/* ---------- un morceau de HTML est-il sûr ? (sur le texte masqué) ---------- */
function sur(e) {
  e = e.trim();
  if (!e) return true;
  if (e[0] === "(" && ferme(e, 0) === e.length - 1) return sur(e.slice(1, -1));
  /* ternaire : la condition ne s'écrit pas, les deux branches si */
  let p = 0, q = -1;
  for (let j = 0; j < e.length && q < 0; j++) {
    const c = e[j];
    if ("([{".includes(c)) p++; else if (")]}".includes(c)) p--;
    else if (p === 0 && c === "?" && e[j + 1] !== "." && e[j + 1] !== "?" && e[j - 1] !== "?") q = j;
  }
  if (q >= 0) {
    let n = 0; p = 0;
    for (let j = q + 1; j < e.length; j++) {
      const c = e[j];
      if ("([{".includes(c)) p++; else if (")]}".includes(c)) p--;
      else if (p === 0 && c === "?" && e[j + 1] !== "." && e[j + 1] !== "?" && e[j - 1] !== "?") n++;
      else if (p === 0 && c === ":") { if (n) n--; else return sur(e.slice(q + 1, j)) && sur(e.slice(j + 1)); }
    }
    return false;
  }
  for (const op of ["||", "??", "&&"]) {
    const parts = decoupe(e, j => e.startsWith(op, j) ? op.length : 0);
    if (parts.length > 1) return parts.every(sur);
  }
  const plus = decoupe(e, j => e[j] === "+" && e[j + 1] !== "+" && e[j - 1] !== "+" && e[j + 1] !== "="
    && /[\w)\]'"`\s]/.test(e[j - 1] || "") && e.slice(0, j).trim() !== "" ? 1 : 0);
  if (plus.length > 1) return plus.every(sur);
  /* les atomes */
  if (/^(['"])\s*\1$/.test(e)) return true;
  if (e[0] === "`" && e.indexOf("`", 1) === e.length - 1) {
    for (let j = e.indexOf("${"); j >= 0; j = e.indexOf("${", j + 1)) {
      const f = ferme(e, j + 1); if (f < 0 || !sur(e.slice(j + 2, f))) return false; j = f;
    }
    return true;
  }
  if (e[0] === "`") {                          // gabarit avec un ` dans un ${ } : pas lu
    return false;
  }
  if (/^[-+]?\d[\d_.]*(e[-+]?\d+)?$/i.test(e) || /^(true|false|null|undefined)$/.test(e)) return true;
  const appel = /^([\w.$]+)\s*\(/.exec(e);
  if (appel && ferme(e, appel[0].length - 1) === e.length - 1) {
    if (ECHAPPEMENTS.includes(appel[1])) return true;
    if (/^(Math\.\w+|Number|parseInt|parseFloat)$/.test(appel[1])) return true;
  }
  if (/\.(toFixed|toPrecision)\([^()]*\)$/.test(e) || /\.length$/.test(e)) return true;
  /* liste.map(x => morceau).join("") : le morceau doit être sûr */
  const join = /\.join\((\s*(['"])\s*\2\s*)?\)$/.exec(e);
  if (join) {
    const r = e.slice(0, join.index), o = r.endsWith(")") ? ouvre(r, r.length - 1) : -1;
    if (o > 0 && /\.(map|flatMap)\s*$/.test(r.slice(0, o))) {
      const arg = r.slice(o + 1, -1), fl = decoupe(arg, j => arg.startsWith("=>", j) ? 2 : 0);
      if (fl.length === 2 && fl[1].trim()[0] !== "{") return sur(fl[1]);
    }
  }
  return false;
}
/* l'expression assemble-t-elle du texte ? (un + binaire ou un ${ } quelque part) */
const assemble = e => /\$\{/.test(e) || /[\w)\]'"`]\s*\+(?![+=])/.test(e);

/* ---------- les sites ---------- */
function sites(rel) {
  const brut = fs.readFileSync(path.join(RACINE, rel), "utf8");
  const src = rel.endsWith(".html") ? scriptsDe(brut) : brut;
  const m = masquer(src), lignes = brut.split("\n"), out = [];
  const re = /\.(?:innerHTML|outerHTML)\s*\+?=(?!=)|\.insertAdjacentHTML\s*\(/g;
  let r;
  while ((r = re.exec(m))) {
    let a = r.index + r[0].length, b;
    if (r[0].endsWith("(")) {
      const f = ferme(m, a - 1), args = decoupe(m.slice(a, f), j => m[a + j] === "," ? 1 : 0);
      if (args.length < 2) continue;
      a += args[0].length + 1; b = f;
    } else b = finExpr(m, a);
    const e = m.slice(a, b);
    if (!assemble(e) || sur(e)) continue;
    const n = m.slice(0, r.index).split("\n").length;
    let texte = lignes[n - 1].trim();
    if (/[=(,]$/.test(texte) && n < lignes.length) texte += " " + lignes[n].trim();   // « x.innerHTML= » seul sur sa ligne
    texte = texte.replace(/\s+/g, " ");
    const marque = /\/\/\s*html-sûr\s*:/;
    if (marque.test(lignes[n - 1]) || (n > 1 && marque.test(lignes[n - 2]))) continue;
    out.push({ rel, n, texte, expr: src.slice(a, b).trim() });
  }
  return out;
}

const { execFileSync } = require("child_process");
const fichiers = execFileSync("git", ["ls-files", "*.js", "*.html", "*.mjs"], { cwd: RACINE, encoding: "utf8" })
  .split("\n").filter(f => f && !/(^|\/)(test|dist|node_modules)\//.test(f) && fs.existsSync(path.join(RACINE, f)));
const trouves = fichiers.flatMap(sites);

/* ---------- CSP : gestionnaires et scripts en ligne ---------- */
const GESTIONNAIRE = /<[a-z][^<>]*?\son[a-z]+\s*=/gi;          // <balise … onclick=
function horsCsp(rel, brut) {
  const out = [], ligne = i => brut.slice(0, i).split("\n").length;
  if (rel.endsWith(".html")) {
    let r;
    for (GESTIONNAIRE.lastIndex = 0; (r = GESTIONNAIRE.exec(brut));)
      out.push({ rel, n: ligne(r.index), quoi: "gestionnaire en ligne " + r[0].slice(r[0].search(/\son[a-z]+\s*=$/i)).trim() });
    const sc = /<script\b(?![^>]*\ssrc\s*=)[^>]*>/gi;
    while ((r = sc.exec(brut))) out.push({ rel, n: ligne(r.index), quoi: "<script> en ligne" });
    return out;
  }
  /* un .js : seulement l'intérieur d'une chaîne ou d'un gabarit (ni le code, ni les commentaires) */
  const comms = [], m = masquer(brut, comms);
  if (!rel.startsWith("bancs-mesure/"))                      // des scripts Node, pas des pages
    for (const e of m.matchAll(/\beval\b|\bnew\s+Function\b/g)) out.push({ rel, n: ligne(e.index), quoi: e[0] });
  let t = brut.split("");
  for (const [a, b] of comms) for (let k = a; k < b; k++) if (t[k] !== "\n") t[k] = " ";
  t = t.join("");
  let r;
  for (GESTIONNAIRE.lastIndex = 0; (r = GESTIONNAIRE.exec(t));) {
    const k = r.index + r[0].search(/on[a-z]+\s*=$/i);
    if (m[k] === " " && t[k] !== " ") out.push({ rel, n: ligne(k), quoi: "gestionnaire en ligne " + r[0].slice(k - r.index) });
  }
  return out;
}
const servis = fichiers.filter(f => !f.startsWith("rust/"));
const cspKo = servis.flatMap(f => horsCsp(f, fs.readFileSync(path.join(RACINE, f), "utf8")));

/* ---------- auto-contrôle du lecteur : quelques cas connus ---------- */
const AUTO = [
  ["'<b>'+esc(n)+'</b>'", true], ["'<b>'+n+'</b>'", false], ["`<i>${esc(a)}</i>${x.toFixed(2)}`", true],
  ["`<i>${a}</i>`", false], ["c?'<a>':'<b>'+esc(t)", true], ["c?'<a>'+t:''", false],
  ["l.map(x=>'<li>'+esc(x)+'</li>').join(\"\")", true], ["l.map(x=>'<li>'+x+'</li>').join(\"\")", false],
  ["'<p>'+(n||0).toFixed(1)+'</p>'", true], ["'<p>' + a.length + ' / ' + esc(a[0]) + '</p>'", true],
];
const autoKo = AUTO.filter(([x, att]) => sur(masquer(x)) !== att);
if (autoKo.length) { console.log("innerHTML : le lecteur se trompe sur " + autoKo.map(a => a[0]).join(" ; ")); process.exit(1); }
const AUTO_CSP = [
  ["a.js", "h='<b onclick=\"f()\">';", 1], ["a.js", "h=`<i class=x onchange='g()'>`;", 1], ["a.js", "b.onclick=f; // <b onclick=x>", 0],
  ["a.js", "/* <img onerror=x> */ if(a<b && onglets=1){}", 0], ["a.js", "h='<b data-act=\"x\">';", 0],
  ["a.js", "(0,eval)(s);new Function(s)", 2], ["a.js", "x.evalue();h='eval'; // eval(s)", 0],
  ["p.html", "<button onclick=\"f()\">", 1], ["p.html", "<script>x()</script><script src=\"a.js\"></script>", 1],
  ["p.html", "<script src=\"a.js\" data-outil=\"x\"></script><button data-act=\"y\">", 0],
];
const autoCsp = AUTO_CSP.filter(([f, x, n]) => horsCsp(f, x).length !== n);
if (autoCsp.length) { console.log("CSP : le lecteur se trompe sur " + autoCsp.map(a => a[1]).join(" ; ")); process.exit(1); }

if (process.argv.includes("--generer")) {
  for (const t of trouves) console.log(t.rel + " | " + t.texte);
  process.exit(0);
}
if (process.argv.includes("--detail")) {
  for (const t of trouves) console.log("=== " + t.rel + ":" + t.n + "\n" + t.expr + "\n");
  process.exit(0);
}

/* liste blanche : « fichier | texte de la ligne », # pour un commentaire */
const liste = new Map();
for (const l of fs.readFileSync(LISTE, "utf8").split("\n")) {
  const s = l.trim(); if (!s || s[0] === "#") continue;
  const k = s.indexOf(" | "); if (k < 0) continue;
  liste.set(s, false);
}
const oublis = [];
for (const t of trouves) {
  const cle = t.rel + " | " + t.texte;
  if (liste.has(cle)) liste.set(cle, true); else oublis.push(t);
}
const perimees = [...liste].filter(([, vu]) => !vu).map(([k]) => k);
for (const t of oublis)
  console.log("  KO  " + t.rel + ":" + t.n + " — HTML assemblé sans esc() : " + t.texte.slice(0, 160));
for (const k of perimees) console.log("  KO  entrée périmée de la liste blanche (site disparu ou changé) : " + k.slice(0, 160));
if (oublis.length)
  console.log("Échapper chaque donnée par esc() (commun/echappe.js) ; si le HTML est sûr (nombres, constantes, déjà échappé),\n"
    + "le dire par « // html-sûr : raison » sur la ligne ou ajouter la ligne à test/banc-innerhtml-liste.txt.");
console.log((oublis.length + perimees.length ? "innerHTML : ÉCHEC" : "innerHTML : ok") + " — " + trouves.length
  + " site(s) d'HTML assemblé hors esc(), " + (trouves.length - oublis.length) + " justifié(s) par la liste, "
  + fichiers.length + " fichiers relus");
for (const t of cspKo) console.log("  KO  " + t.rel + ":" + t.n + " — " + t.quoi + " : refusé par la CSP (script-src 'self')");
if (cspKo.length)
  console.log("Brancher le bouton depuis un script servi (data-act + écouteur, ou el.onclick = f) ; un <script> en ligne\n"
    + "va dans un .js servi, à la même place (commun/demarrage.js pour un démarrage à paramètres).");
console.log((cspKo.length ? "CSP : ÉCHEC" : "CSP : ok") + " — " + cspKo.length + " gestionnaire(s), <script> en ligne ou eval, "
  + servis.length + " fichiers servis relus");
process.exit(oublis.length + perimees.length + cspKo.length ? 1 : 0);
