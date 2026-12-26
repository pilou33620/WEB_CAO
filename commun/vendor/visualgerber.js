"use strict";
/* Lecteurs Gerber RS-274X/X2, Excellon, pick-and-place et ODB++ tirés de VisualGerber
   (https://github.com/WeSpeakEnglish/VisualGerber), Copyright (c) 2026 Aleksei Tertychnyi,
   licence MIT : voir LICENSE-visualgerber.txt.

   Extrait : seules les fonctions de lecture, sans l'affichage ni l'interface.
   MODIFIÉ ici : evalExpr est réécrit (l'original passait par Function(), que la
   Content-Security-Policy du serveur interdit : chaque cote calculée d'une macro
   devenait 0 sans un mot) ; les répétitions (%SR, %AB, Rn d'un Excellon, celle-ci
   ajoutée) sont bornées par OBJETS_MAX ; une taille négative ne fait plus tourner
   sans fin la lecture d'un .tar ; la virgule décimale d'un fichier de pose est lue ; l'extension .gtl, .gko…
   et « F_Cu » l'emportent sur un mot du nom de la carte (« spinner » contient « inner ») ;
   Excellon : cotes relatives (ICI, G91), origine (G93), motifs (M25…M08, miroirs M80 M90, axes échangés M70), arcs (G02, G03), cercles (G84, G32, G33), boîtiers (G82, G83), motifs enregistrés (M99, P), format 1 (M26…), outil T0, unité donnée après les outils ;
   ODB++ : trous oblongs, la portée des perçages borgnes, anneaux rectangulaires arrondis ; messages en français ; convertOdb rend `warn`, la liste
   de ses avertissements, à la place d'un message unique.

   Tout sort en millimètres, Y vers le haut. L'appelant est
   visionneuse-ipc2581/js/14-gerber.js. */
const VISUAL_GERBER = (() => {
const OBJETS_MAX = 2e6;                      // par fichier : au-delà, une répétition piégée épuiserait la mémoire
const COTES_MAX = 360;                       // côtés d'un polygone, anneaux d'un moiré (la norme s'arrête à 12)
const borner = (n) => { if (!(n <= OBJETS_MAX)) throw new Error("Fichier de plus de 2 millions d'objets une fois ses répétitions posées : refusé."); };
/* Expression de macro : + - x / et parenthèses, sur des nombres et des $n. */
function evalExpr(e, vars) {
  const t = String(e).replace(/\s+/g, "").match(/\$\d+|\d*\.?\d+|[-+xX*/()]/g) || [];
  let i = 0;
  const facteur = () => {
    const c = t[i++];
    if (c === "-") return -facteur();
    if (c === "+") return facteur();
    if (c === "(") { const v = somme(); i++; return v; }
    return c === undefined ? NaN : c[0] === "$" ? +(vars[c.slice(1)] ?? 0) : +c;
  };
  const produit = () => {
    let v = facteur();
    while (/^[xX*/]$/.test(t[i] || "")) v = t[i++] === "/" ? v / facteur() : v * facteur();
    return v;
  };
  const somme = () => {
    let v = produit();
    while (t[i] === "+" || t[i] === "-") v = t[i++] === "-" ? v - produit() : v + produit();
    return v;
  };
  const v = somme();
  return Number.isFinite(v) ? v : 0;
}
var TAU = Math.PI * 2;
function parseMacro(stmts) {
  const out = [];
  for (let st of stmts) {
    st = st.trim();
    if (!st) continue;
    if (/^0(\s|$)/.test(st)) continue;
    const va = st.match(/^\$(\d+)=(.+)$/);
    if (va) {
      out.push({ var: +va[1], expr: va[2] });
      continue;
    }
    const parts = st.split(",");
    out.push({ code: parseInt(parts[0], 10), args: parts.slice(1) });
  }
  return out;
}
function rot2(x, y, deg) {
  if (!deg) return [x, y];
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [x * c - y * s, x * s + y * c];
}
function instMacro(body, params) {
  const v = {};
  params.forEach((p, i) => v[i + 1] = p);
  const prims = [];
  for (const st of body) {
    if (st.var) {
      v[st.var] = evalExpr(st.expr, v);
      continue;
    }
    const a = st.args.map((x) => evalExpr(x, v));
    switch (st.code) {
      case 1: {
        const [exp, d, cx, cy, rot = 0] = a;
        const [x, y] = rot2(cx, cy, rot);
        prims.push({ exp, k: "c", x, y, r: d / 2 });
        break;
      }
      case 2:
      case 20: {
        const [exp, w, x1, y1, x2, y2, rot = 0] = a;
        const dx = x2 - x1, dy = y2 - y1, L2 = Math.hypot(dx, dy) || 1, nx = -dy / L2 * w / 2, ny = dx / L2 * w / 2;
        const pts = [[x1 + nx, y1 + ny], [x2 + nx, y2 + ny], [x2 - nx, y2 - ny], [x1 - nx, y1 - ny]].map((p) => rot2(p[0], p[1], rot));
        prims.push({ exp, k: "p", pts });
        break;
      }
      case 21: {
        const [exp, w, h, cx, cy, rot = 0] = a;
        const pts = [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]].map((p) => rot2(p[0], p[1], rot));
        prims.push({ exp, k: "p", pts });
        break;
      }
      case 22: {
        const [exp, w, h, x, y, rot = 0] = a;
        const pts = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map((p) => rot2(p[0], p[1], rot));
        prims.push({ exp, k: "p", pts });
        break;
      }
      case 4: {
        const exp = a[0], n = Math.min(a[1] | 0, a.length), pts = [];
        for (let i = 0; i <= n; i++) pts.push([a[2 + i * 2], a[3 + i * 2]]);
        const rot = a[2 + (n + 1) * 2] || 0;
        prims.push({ exp, k: "p", pts: pts.map((p) => rot2(p[0], p[1], rot)) });
        break;
      }
      case 5: {
        const [exp, n, cx, cy, d, rot = 0] = a, pts = [];
        const nc = Math.min(n, COTES_MAX);
        for (let i = 0; i < nc; i++) {
          const t = i / nc * TAU;
          pts.push(rot2(cx + Math.cos(t) * d / 2, cy + Math.sin(t) * d / 2, rot));
        }
        prims.push({ exp, k: "p", pts });
        break;
      }
      case 6: {
        const [cx, cy, od, th, gap, n, cw, cl, rot = 0] = a;
        const [x, y] = rot2(cx, cy, rot);
        let d = od;
        for (let i = 0; i < Math.min(n, COTES_MAX) && d > 0; i++) {
          prims.push({ exp: 1, k: "c", x, y, r: d / 2 });
          prims.push({ exp: 0, k: "c", x, y, r: d / 2 - th });
          d -= 2 * (th + gap);
        }
        for (const ang of [0, 90]) {
          const pts = [[-cl / 2, -cw / 2], [cl / 2, -cw / 2], [cl / 2, cw / 2], [-cl / 2, cw / 2]].map((p) => {
            const q = rot2(p[0], p[1], ang);
            return rot2(q[0] + cx, q[1] + cy, rot);
          });
          prims.push({ exp: 1, k: "p", pts });
        }
        break;
      }
      case 7: {
        const [cx, cy, od, id, gap, rot = 0] = a;
        prims.push({ exp: 1, k: "t", cx, cy, od, id, gap, rot });
        break;
      }
      default:
        break;
    }
  }
  let bb = [Infinity, Infinity, -Infinity, -Infinity];
  const add = (x, y) => {
    bb[0] = Math.min(bb[0], x);
    bb[1] = Math.min(bb[1], y);
    bb[2] = Math.max(bb[2], x);
    bb[3] = Math.max(bb[3], y);
  };
  for (const p of prims) {
    if (p.k === "c") {
      add(p.x - p.r, p.y - p.r);
      add(p.x + p.r, p.y + p.r);
    } else if (p.k === "p") p.pts.forEach((q) => add(q[0], q[1]));
    else {
      const [x, y] = rot2(p.cx, p.cy, p.rot);
      add(x - p.od / 2, y - p.od / 2);
      add(x + p.od / 2, y + p.od / 2);
    }
  }
  if (!isFinite(bb[0])) bb = [0, 0, 0, 0];
  const simple = prims.every((p) => p.exp !== 0 && p.k !== "t");
  return { prims, bb, simple };
}
function parseGerber(text) {
  const st = {
    xi: 3,
    xd: 6,
    yi: 3,
    yd: 6,
    zero: "L",
    unit: 1,
    aps: {},
    macros: {},
    cur: null,
    x: 0,
    y: 0,
    interp: 1,
    quad: "multi",
    region: false,
    contours: null,
    contour: null,
    dark: true,
    ops: [],
    sr: null,
    attrs: {},
    lastD: 1,
    warn: /* @__PURE__ */ new Set(),
    lm: "N",
    lr: 0,
    ls: 1,
    m: null,
    abStack: [],
    oa: {}
    // current X2 object attributes: N = net, C = component, P = pad (refdes, pin)
  };
  const num = (s, axis) => {
    if (s.includes(".")) return parseFloat(s) * st.unit;
    let neg = false;
    if (s[0] === "-" || s[0] === "+") {
      neg = s[0] === "-";
      s = s.slice(1);
    }
    const ii = axis === "y" ? st.yi : st.xi, dd = axis === "y" ? st.yd : st.xd;
    if (st.zero === "T") s = s.padEnd(ii + dd, "0");
    const v = parseInt(s, 10) / Math.pow(10, dd);
    return (neg ? -v : v) * st.unit;
  };
  function endSR() {
    const sr = st.sr;
    st.sr = null;
    if (!sr || sr.nx <= 1 && sr.ny <= 1) return;
    const block = st.ops.slice(sr.start);
    borner(st.ops.length + sr.nx * sr.ny * Math.max(1, block.length));
    for (let ix = 0; ix < sr.nx; ix++) for (let iy = 0; iy < sr.ny; iy++) {
      if (!ix && !iy) continue;
      for (const op of block) st.ops.push(shiftOp(op, ix * sr.i, iy * sr.j));
    }
  }
  function ext(block) {
    const stmts = block.split("*").map((s) => s.replace(/[\r\n]/g, "").trim()).filter(Boolean);
    if (!stmts.length) return;
    if (stmts[0].startsWith("AM")) {
      st.macros[stmts[0].slice(2)] = parseMacro(stmts.slice(1));
      return;
    }
    for (const s of stmts) {
      const c = s.slice(0, 2);
      if (c === "FS") {
        const m = s.match(/FS([LT])?([AI])?.*?X(\d)(\d)Y(\d)(\d)/);
        if (m) {
          st.zero = m[1] || "L";
          st.xi = +m[3];
          st.xd = +m[4];
          st.yi = +m[5];
          st.yd = +m[6];
        }
      } else if (c === "MO") st.unit = s.includes("IN") ? 25.4 : 1;
      else if (c === "AD") {
        const m = s.match(/^ADD(\d+)([^,]+)(?:,(.*))?$/);
        if (!m) continue;
        const code = +m[1], tpl = m[2], p = m[3] ? m[3].split("X").map(Number) : [], u = st.unit;
        let ap;
        if (tpl === "C") ap = { t: "C", d: p[0] * u, hd: (p[1] || 0) * u };
        else if (tpl === "R") ap = { t: "R", w: p[0] * u, h: p[1] * u, hd: (p[2] || 0) * u };
        else if (tpl === "O") ap = { t: "O", w: p[0] * u, h: p[1] * u, hd: (p[2] || 0) * u };
        else if (tpl === "P") ap = { t: "P", d: p[0] * u, n: Math.min(p[1] | 0, COTES_MAX), rot: p[2] || 0, hd: (p[3] || 0) * u };
        else if (st.macros[tpl]) {
          const mi = instMacro(st.macros[tpl], p);
          ap = { t: "M", u, ...mi };
        } else {
          st.warn.add("ouverture inconnue « " + tpl + " », dessinée en point de 0,1 mm");
          ap = { t: "C", d: 0.1, hd: 0 };
        }
        st.aps[code] = ap;
      } else if (c === "LP") st.dark = s[2] !== "C";
      else if (c === "SR") {
        endSR();
        const g = (k) => {
          const m = s.match(new RegExp(k + "([-\\d.]+)"));
          return m ? parseFloat(m[1]) : null;
        };
        const nx = g("X"), ny = g("Y");
        if (nx != null || ny != null) st.sr = { nx: nx || 1, ny: ny || 1, i: (g("I") || 0) * st.unit, j: (g("J") || 0) * st.unit, start: st.ops.length };
      } else if (c === "TF") {
        const m = s.match(/^TF\.?([^,]+),(.*)$/);
        if (m) st.attrs[m[1]] = m[2];
      } else if (c === "TO") {
        const m = s.match(/^TO\.([A-Za-z]+),?(.*)$/);
        if (m) {
          const k = m[1].toUpperCase();
          if (k === "N" || k === "C" || k === "P") st.oa = { ...st.oa, [k]: m[2] };
        }
      } else if (c === "TD") {
        const k = s.slice(2).replace(/^\./, "").toUpperCase();
        if (!k) st.oa = {};
        else if (st.oa[k] != null) {
          const o = { ...st.oa };
          delete o[k];
          st.oa = o;
        }
      } else if (c === "LM") {
        st.lm = s.slice(2) || "N";
        st.m = loadMatrix(st);
      } else if (c === "LR") {
        st.lr = parseFloat(s.slice(2)) || 0;
        st.m = loadMatrix(st);
      } else if (c === "LS") {
        st.ls = parseFloat(s.slice(2)) || 1;
        st.m = loadMatrix(st);
      } else if (c === "AB") {
        const m = s.match(/^ABD(\d+)/);
        if (m) {
          st.abStack.push({ code: +m[1], ops: st.ops, dark: st.dark, sr: st.sr });
          st.ops = [];
          st.dark = true;
          st.sr = null;
        } else if (st.abStack.length) {
          endSR();
          const f = st.abStack.pop(), b = opsBounds(st.ops);
          const ext2 = isFinite(b[0]) ? 2 * Math.max(...b.map(Math.abs)) : 0;
          st.aps[f.code] = { t: "B", ops: st.ops, size: ext2 };
          st.ops = f.ops;
          st.dark = f.dark;
          st.sr = f.sr;
        }
      }
    }
  }
  function arcGeom(x1, y1, x2, y2, i2, j, ccw) {
    if (st.quad === "multi") {
      const cx = x1 + i2, cy = y1 + j, r = Math.hypot(i2, j);
      let a0 = Math.atan2(y1 - cy, x1 - cx), a1 = Math.atan2(y2 - cy, x2 - cx);
      if (ccw) {
        while (a1 <= a0 + 1e-9) a1 += TAU;
      } else {
        while (a1 >= a0 - 1e-9) a1 -= TAU;
      }
      return { cx, cy, r, a0, a1 };
    }
    let best = null;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const cx = x1 + sx * Math.abs(i2), cy = y1 + sy * Math.abs(j);
      const r1 = Math.hypot(x1 - cx, y1 - cy), r2 = Math.hypot(x2 - cx, y2 - cy);
      let a0 = Math.atan2(y1 - cy, x1 - cx), a1 = Math.atan2(y2 - cy, x2 - cx);
      if (ccw) {
        while (a1 < a0) a1 += TAU;
      } else {
        while (a1 > a0) a1 -= TAU;
      }
      if (Math.abs(a1 - a0) > Math.PI / 2 + 1e-3) continue;
      const err = Math.abs(r1 - r2);
      if (!best || err < best.err) best = { cx, cy, r: r1, a0, a1, err };
    }
    return best || { cx: x1, cy: y1, r: 0, a0: 0, a1: 0 };
  }
  function word(w) {
    if (!w) return;
    if (/^G0?4/.test(w)) return;
    if (/^M0?[02]/.test(w)) return;
    const toks = w.match(/[A-Z][+-]?[\d.]*/g) || [];
    let X = null, Y = null, I = 0, J = 0, D = null;
    for (const t of toks) {
      const L2 = t[0], v = t.slice(1);
      if (L2 === "G") {
        const g = parseInt(v, 10);
        if (g === 1) st.interp = 1;
        else if (g === 2) st.interp = 2;
        else if (g === 3) st.interp = 3;
        else if (g === 36) {
          st.region = true;
          st.contours = [];
          st.contour = null;
        } else if (g === 37) {
          if (st.contour && st.contour.length > 1) st.contours.push(st.contour);
          if (st.contours.length) st.ops.push({ t: "region", contours: st.contours, dark: st.dark, oa: st.oa });
          st.region = false;
          st.contours = null;
          st.contour = null;
        } else if (g === 74) st.quad = "single";
        else if (g === 75) st.quad = "multi";
        else if (g === 70) st.unit = 25.4;
        else if (g === 71) st.unit = 1;
      } else if (L2 === "X") X = num(v, "x");
      else if (L2 === "Y") Y = num(v, "y");
      else if (L2 === "I") I = num(v, "x");
      else if (L2 === "J") J = num(v, "y");
      else if (L2 === "D") D = parseInt(v, 10);
    }
    if (D != null && D >= 10) {
      st.cur = D;
      return;
    }
    const hasXY = X != null || Y != null;
    if (D == null) {
      if (!hasXY) return;
      D = st.lastD;
    }
    if (D === 3 && st.region) {
      // D03 is not allowed inside a region (G36..G37). Older RS-274-D style
      // generators leave D03 modal from the preceding flashes, so the first
      // bare coordinate of a contour would flash the current aperture over
      // the region. Treat it as D02 (move / start contour), like CAM350 does.
      st.warn.add("D03 dans une région, lu comme D02");
      D = 2;
    }
    st.lastD = D;
    const nx = X ?? st.x, ny = Y ?? st.y;
    const ap = st.aps[st.cur];
    if (D === 1) {
      if (st.region) {
        if (!st.contour) st.contour = [{ t: "M", x: st.x, y: st.y }];
        if (st.interp === 1) st.contour.push({ t: "L", x: nx, y: ny });
        else {
          const a = arcGeom(st.x, st.y, nx, ny, I, J, st.interp === 3);
          st.contour.push({ t: "A", x: nx, y: ny, ...a });
        }
      } else if (ap) {
        if (st.interp === 1) st.ops.push({ t: "line", ap, x1: st.x, y1: st.y, x2: nx, y2: ny, dark: st.dark, m: st.m, oa: st.oa });
        else {
          const a = arcGeom(st.x, st.y, nx, ny, I, J, st.interp === 3);
          st.ops.push({ t: "arc", ap, x1: st.x, y1: st.y, x2: nx, y2: ny, ...a, dark: st.dark, m: st.m, oa: st.oa });
        }
      }
    } else if (D === 2) {
      if (st.region && st.contour) {
        if (st.contour.length > 1) st.contours.push(st.contour);
        st.contour = null;
      }
    } else if (D === 3) {
      if (ap && ap.t === "B") {
        borner(st.ops.length + ap.ops.length);
        for (const op of ap.ops) st.ops.push(xformOp(op, nx, ny, st.m, st.dark));
      }
      else if (ap) st.ops.push({ t: "flash", ap, x: nx, y: ny, dark: st.dark, m: st.m, oa: st.oa });
    }
    st.x = nx;
    st.y = ny;
  }
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (c === "%") {
      const j = text.indexOf("%", i + 1);
      if (j < 0) break;
      ext(text.slice(i + 1, j));
      i = j + 1;
    } else if (c <= " ") i++;
    else {
      const j = text.indexOf("*", i);
      if (j < 0) break;
      word(text.slice(i, j).replace(/\s+/g, ""));
      i = j + 1;
    }
  }
  endSR();
  if (st.region && st.contours) {
    if (st.contour && st.contour.length > 1) st.contours.push(st.contour);
    st.ops.push({ t: "region", contours: st.contours, dark: st.dark });
  }
  return { ops: st.ops, attrs: st.attrs, warnings: [...st.warn] };
}
function loadMatrix(st) {
  const mx = st.lm.includes("X") ? -1 : 1, my = st.lm.includes("Y") ? -1 : 1;
  const t = st.lr * Math.PI / 180, c = Math.cos(t), sn = Math.sin(t), k = st.ls;
  if (mx === 1 && my === 1 && !st.lr && k === 1) return null;
  return [k * c * mx, -k * sn * my, k * sn * mx, k * c * my];
}
var mmul = (A, B) => [A[0] * B[0] + A[1] * B[2], A[0] * B[1] + A[1] * B[3], A[2] * B[0] + A[3] * B[2], A[2] * B[1] + A[3] * B[3]];
var mdet = (m) => m ? m[0] * m[3] - m[1] * m[2] : 1;
var opScale = (o) => o.m ? Math.sqrt(Math.abs(mdet(o.m))) : 1;
function xformOp(op, tx, ty, M, dark) {
  const P = (x, y) => M ? [M[0] * x + M[1] * y + tx, M[2] * x + M[3] * y + ty] : [x + tx, y + ty];
  const det = mdet(M), k = Math.sqrt(Math.abs(det)), flip = det < 0;
  const arcX = (a) => {
    const [cx, cy] = P(a.cx, a.cy), [sx, sy] = P(a.cx + a.r * Math.cos(a.a0), a.cy + a.r * Math.sin(a.a0));
    const a0 = Math.atan2(sy - cy, sx - cx);
    return { cx, cy, r: a.r * k, a0, a1: a0 + (a.a1 - a.a0) * (flip ? -1 : 1) };
  };
  const o = { ...op, dark: dark ? op.dark : !op.dark };
  if (M) o.m = op.m ? mmul(M, op.m) : M;
  if (o.t === "flash") [o.x, o.y] = P(op.x, op.y);
  else if (o.t === "line" || o.t === "arc") {
    [o.x1, o.y1] = P(op.x1, op.y1);
    [o.x2, o.y2] = P(op.x2, op.y2);
    if (o.t === "arc") Object.assign(o, arcX(op));
  } else if (o.t === "region") {
    o.contours = op.contours.map((c) => c.map((sg) => {
      const [x, y] = P(sg.x, sg.y);
      return sg.t === "A" ? { ...sg, x, y, ...arcX(sg) } : { ...sg, x, y };
    }));
  }
  return o;
}
function shiftOp(op, dx, dy) {
  const o = { ...op };
  if (o.t === "flash") {
    o.x += dx;
    o.y += dy;
  } else if (o.t === "line" || o.t === "arc") {
    o.x1 += dx;
    o.y1 += dy;
    o.x2 += dx;
    o.y2 += dy;
    if (o.t === "arc") {
      o.cx += dx;
      o.cy += dy;
    }
  } else if (o.t === "region") o.contours = o.contours.map((c) => c.map((s) => {
    const q = { ...s, x: s.x + dx, y: s.y + dy };
    if (s.t === "A") {
      q.cx += dx;
      q.cy += dy;
    }
    return q;
  }));
  return o;
}
function apSize(ap) {
  if (!ap) return 0;
  if (ap.t === "C" || ap.t === "P") return ap.d;
  if (ap.t === "R" || ap.t === "O") return Math.max(ap.w, ap.h);
  if (ap.t === "M") return Math.max(ap.bb[2] - ap.bb[0], ap.bb[3] - ap.bb[1]) * ap.u;
  if (ap.t === "B") return ap.size;
  return 0;
}
function opsBounds(ops) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  const add = (x, y, r = 0) => {
    b[0] = Math.min(b[0], x - r);
    b[1] = Math.min(b[1], y - r);
    b[2] = Math.max(b[2], x + r);
    b[3] = Math.max(b[3], y + r);
  };
  for (const o of ops) {
    if (o.t === "flash") add(o.x, o.y, apSize(o.ap) * opScale(o) / 2);
    else if (o.t === "line") {
      const r = apSize(o.ap) * opScale(o) / 2;
      add(o.x1, o.y1, r);
      add(o.x2, o.y2, r);
    } else if (o.t === "arc") {
      const pts = arcPoints(o.cx, o.cy, o.r, o.a0, o.a1);
      const r = apSize(o.ap) * opScale(o) / 2;
      pts.forEach((p) => add(p[0], p[1], r));
    } else if (o.t === "region") o.contours.forEach((c) => c.forEach((s) => {
      if (s.t === "A") arcPoints(s.cx, s.cy, s.r, s.a0, s.a1).forEach((p) => add(p[0], p[1]));
      else add(s.x, s.y);
    }));
  }
  return b;
}
function arcPoints(cx, cy, r, a0, a1, segLen = 0.15) {
  const sweep = a1 - a0;
  const n = Math.max(2, Math.min(720, Math.ceil(Math.abs(sweep) * r / segLen)), Math.ceil(Math.abs(sweep) / (TAU / 96)));
  const pts = [];
  for (let k = 0; k <= n; k++) {
    const t = a0 + sweep * k / n;
    pts.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r]);
  }
  return pts;
}
function parseExcellon(text, name, lireMotif) {
  /* Le vieux format 1 : ses codes deviennent ceux du format 2, seul lu plus bas (table d'équivalence du manuel) */
  const un = /^FMAT\s*,?\s*1/im.test(text) || /^(R\d+)?M26(?=[XY])/im.test(text) && !/^FMAT/im.test(text);
  const deux = /^FMAT\s*,?\s*2/im.test(text);
  const F2 = { G81: "G05", M00: "M09", M01: "M06", M02: "M00", M21: "M80", M22: "M90", M23: "M70", M24: "M01", M26: "M02", M27: "M08", M70: "M72" };
  if (un) text = text.replace(/^(?!;|M9[789],).*$/gm, (l) => l.toUpperCase().replace(/[GM]\d\d(?!\d)/g, (c) => F2[c] || c));
  /* les outils peuvent précéder l'unité (en-tête, puis M71) : la première dite vaut dès le début */
  const metrique = /^(M71|METRIC)/i.test((text.match(/^(METRIC|INCH|M7[12])/im) || [""])[0]);
  let unit = metrique ? 1 : 25.4, zeros = "LZ", fi = metrique ? 3 : 2, fd = metrique ? 3 : 4, fmtSet = false, zerosSet = false, plated = /npth|non.?plated|unplated/i.test(name) ? false : true;
  const tools = {}, toolPlated = {};
  let cur = null, x = 0, y = 0, route = false, down = false, inHeader = false;
  let inc = false, zx = 0, zy = 0, debut = 0, motif = [], mx = 0, my = 0, sens = 0, ray = 0, ij = null;   // relatif, origine G93, motif M25 et son décalage, dernier G01/02/03, dernier A, dernier I J
  let coins = null, boitier = [], attente = null, temp = null, taille = false;   // G82 ou G83 en attente de ses deux coins, dernier motif enregistré, M99 ou M97 dont la place suit, M99 en cours
  const manques = new Set();
  const holes = [];
  const pnum = (s) => {
    if (s.includes(".")) return parseFloat(s) * unit;
    let neg = false;
    if (s[0] === "-" || s[0] === "+") {
      neg = s[0] === "-";
      s = s.slice(1);
    }
    if (zeros === "LZ") s = s.padEnd(fi + fd, "0");
    const v = parseInt(s, 10) / Math.pow(10, fd);
    return (neg ? -v : v) * unit;
  };
  const cote = (s, c) => {
    const m = s.match(new RegExp(c + "([+-]?[\\d.]+)"));
    return m ? pnum(m[1]) : null;
  };
  const xy = (s) => {
    const a = cote(s, "X"), b = cote(s, "Y");
    return [a == null ? x : a + (inc ? x : zx), b == null ? y : b + (inc ? y : zy)];
  };
  if (!/^\s*(INCH|METRIC|M71|M72)[^\n]*(LZ|TZ)/im.test(text) && !/FILE_FORMAT/i.test(text)) {
    const ints = (text.match(/[XY][+-]?\d+(?=[XY\s]|$)/gm) || []).map((t) => t.replace(/^[XY][+-]?/, ""));
    if (ints.length && ints.some((t) => t.length > 1 && t.endsWith("0"))) zeros = "TZ";
  }
  const poser = (hx, hy) => {
    if (tools[cur]) holes.push({ x: hx, y: hy, d: tools[cur], plated: toolPlated[cur] ?? plated });
  };
  let lignes = text.split(/\r?\n/);
  for (let no = 0; no < lignes.length; no++) {
    if (temp && no === temp.fin) {             // fin d'un motif M99 : l'origine et la place d'avant
      boitier = holes.slice(temp.debut);
      ({ zx, zy, x, y } = temp);
      temp = null;
    }
    const line = lignes[no].trim().toUpperCase();
    if (!line) continue;
    if (line.startsWith(";")) {
      const m = line.match(/FILE_FORMAT\s*=\s*(\d+):(\d+)/);
      if (m) {
        fi = +m[1];
        fd = +m[2];
        fmtSet = true;
      }
      if (/TYPE=NON_PLATED|NPTH/.test(line)) plated = false;
      else if (/TYPE=PLATED|(^|[^N])PTH\b/.test(line)) plated = true;
      continue;
    }
    if (/^(METRIC|M71)/.test(line)) {
      unit = 1;
      if (!fmtSet) {
        fi = 3;
        fd = 3;
      }
      const f = line.match(/(0+)\.(0+)/);
      if (f) {
        fi = f[1].length;
        fd = f[2].length;
        fmtSet = true;
      }
      if (line.includes("TZ")) {
        zeros = "TZ";
        zerosSet = true;
      } else if (line.includes("LZ")) {
        zeros = "LZ";
        zerosSet = true;
      }
      continue;
    }
    if (/^(INCH|M72)/.test(line)) {
      unit = 25.4;
      if (!fmtSet) {
        fi = 2;
        fd = 4;
      }
      const f = line.match(/(0+)\.(0+)/);
      if (f) {
        fi = f[1].length;
        fd = f[2].length;
        fmtSet = true;
      }
      if (line.includes("TZ")) {
        zeros = "TZ";
        zerosSet = true;
      } else if (line.includes("LZ")) {
        zeros = "LZ";
        zerosSet = true;
      }
      continue;
    }
    const td = line.match(/^T(\d+)(?:[FSBHZ][\d.]*)*C([\d.]+)/);
    if (td) {
      tools[+td[1]] = parseFloat(td[2]) * unit;
      toolPlated[+td[1]] = plated;
      if (!inHeader) cur = +td[1];
      if (/[XY]/.test(line.slice(td[0].length))) {
      } else continue;
    }
    const ts = line.match(/^T(\d+)$/);
    if (ts) {
      cur = +ts[1];                            // T0 repose l'outil, sauf si le fichier le définit
      continue;
    }
    if (/^(G90|G91|ICI)/.test(line)) inc = /^G91|^ICI,?ON/.test(line);
    if (line.startsWith("G93")) {
      zx = cote(line, "X") || 0;
      zy = cote(line, "Y") || 0;
      continue;
    }
    if (/^M9[78]\b/.test(line)) {
      manques.add("texte percé (M97, M98)");
      attente = {};                            // la place qui suit est celle du texte, pas un trou
      continue;
    }
    const m99 = lignes[no].trim().match(/^M99,\s*([^\s,]+)(.*)$/i);
    if (m99 && !temp) attente = { nom: m99[1] };   // pas de M99 dans un M99
    if (attente && /[XY][+-]?[\d.]/.test(m99 ? m99[2] : line)) {
      const { nom } = attente, t = nom && lireMotif && lireMotif(nom);
      [x, y] = xy(m99 ? m99[2].toUpperCase() : line);
      attente = null;
      if (nom) boitier = [];
      if (t != null) {                         // ses lignes prennent place ici, autour d'une origine provisoire
        const L = t.split(/\r?\n/);
        borner(lignes.length + L.length);
        lignes = [...lignes.slice(0, no + 1), ...L, ...lignes.slice(no + 1)];
        temp = { fin: no + 1 + L.length, debut: holes.length, zx, zy, x, y };
        [zx, zy] = [x, y];
      } else if (nom) manques.add("motif enregistré « " + nom + " » (M99), à ouvrir avec le perçage");
      continue;
    }
    if (m99) continue;
    if (line === "M25" || line === "%") debut = holes.length;
    if (line === "M01") {
      motif = holes.slice(debut);
      mx = my = 0;
    }
    const pas = line.match(/^(?:R(\d+))?M02(?=[XY])/);
    if (pas) {                                 // le motif, reposé n fois, chaque fois un cran plus loin
      const n = +(pas[1] || 1), [ech, mirX, mirY] = ["M70", "M80", "M90"].map((c) => line.includes(c));
      /* autour de l'origine de travail, le miroir d'abord, l'échange des axes ensuite : l'ordre du
         programme d'exemple d'Excellon */
      const image = (a, b) => {
        a = mirX ? zx - a : a - zx;
        b = mirY ? zy - b : b - zy;
        return ech ? [zx + b + mx, zy + a + my] : [zx + a + mx, zy + b + my];
      };
      borner(holes.length + n * motif.length);
      if (motif.length) {
        for (let k = 0; k < n; k++) {
          mx += cote(line, "X") || 0;
          my += cote(line, "Y") || 0;
          for (const h of motif) {
            const [hx, hy] = image(h.x, h.y);
            holes.push({ ...h, x: hx, y: hy });
            if (h.x2 != null) [holes[holes.length - 1].x2, holes[holes.length - 1].y2] = image(h.x2, h.y2);
          }
        }
        if (inc) [x, y] = [zx, zy];            // la suite, en relatif, repart de l'origine
      }
      continue;
    }
    if (/^(M48|M95|%|G90|G91|G05|M30|M00|FMAT|ICI|M47|G93|VER|DETECT|ATC|OFF)/.test(line) && !/[XY][+-]?\d/.test(line)) {
      if (line.startsWith("M48")) inHeader = true;
      else if (line.startsWith("%") || line.startsWith("M95")) inHeader = false;
      if (line.startsWith("G05")) route = false;
      continue;
    }
    if (line.startsWith("G05")) route = false;
    const rep99 = line.match(/^P(\d+)(?=[XY])/);
    if (rep99) {                               // le dernier motif enregistré, n fois de plus
      const dx = cote(line, "X") || 0, dy = cote(line, "Y") || 0, n = +rep99[1];
      borner(holes.length + n * boitier.length);
      for (let k = 1; k <= n; k++) for (const h of boitier) holes.push({ ...h, x: h.x + k * dx, y: h.y + k * dy, ...(h.x2 == null ? {} : { x2: h.x2 + k * dx, y2: h.y2 + k * dy }) });
      x += n * dx;
      y += n * dy;
      continue;
    }
    if (line === "G81" && !deux) {            // format non dit : le G81 du format 1, retour au perçage
      route = false;
      continue;
    }
    const g8 = line.match(/^G8([123])(.*)$/);
    if (g8) coins = { rond: g8[1] === "3", pas: g8[1] !== "3" && cote(g8[2], "X") || 2.54, rangs: g8[1] !== "3" && cote(g8[2], "Y") || 7.62, p: [] };
    if (coins) {
      for (const c of (g8 ? coins.rond ? g8[2] : "" : line).match(/X[^XY]*(Y[^XY]*)?|Y[^XY]*/g) || []) {
        [x, y] = xy(c);
        coins.p.push([x, y]);
      }
      if (coins.p.length > 1) {
        const [[x1, y1], [x2, y2]] = coins.p, lx = x2 - x1, ly = y2 - y1, avant = holes.length;
        if (coins.rond) for (let k = 0; k < 8; k++) {   // huit broches sur le cercle dont on a deux trous opposés
          const c = Math.cos(k * TAU / 8), s = Math.sin(k * TAU / 8);
          poser((x1 + x2 - lx * c + ly * s) / 2, (y1 + y2 - ly * c - lx * s) / 2);
        } else {                               // deux rangées : l'écart entre elles dit dans quel sens elles vont
          const enX = Math.abs(Math.abs(ly) - coins.rangs) <= Math.abs(Math.abs(lx) - coins.rangs);
          const n = Math.round(Math.abs(enX ? lx : ly) / coins.pas);
          borner(holes.length + 2 * n);
          if (Math.abs(Math.abs(lx) - Math.abs(ly)) < 0.01) manques.add("boîtier carré (G82), dont le sens des rangées est supposé");
          for (let k = 0; k <= n; k++) for (const r of [0, 1]) {
            const q = n ? k / n : 0;
            enX ? poser(x1 + lx * q, y1 + ly * r) : poser(x1 + lx * r, y1 + ly * q);
          }
        }
        boitier = holes.slice(avant);
        coins = null;
      }
      continue;
    }
    if (/^G0?[0-3](?!\d)|^G3[23]|^[XYAIJ]/.test(line)) {   // le rayon et le centre valent jusqu'aux suivants
      const a = cote(line, "A"), i = cote(line, "I"), j = cote(line, "J");
      if (a != null) [ray, ij] = [Math.abs(a), null];
      if (i != null || j != null) ij = [i || 0, j || 0];
    }
    const cercle = line.match(/^(.*)G84(.*)$/);
    if (cercle || /^G3[23](?=[XY])/.test(line)) {   // un grand trou, à sa cote finie : G84 X diamètre (0,125 pouce d'office), G32 et G33 A rayon
      [x, y] = xy(cercle ? cercle[1] : line);
      const d = cercle ? cote(cercle[2], "X") || 3.175 : 2 * ray;
      if (cur != null && d > 0) holes.push({ x, y, d, plated: toolPlated[cur] ?? plated });
      continue;
    }
    if (/G8[57]/.test(line)) {
      const [a, b] = line.split(/G8[57]/);
      const [x1, y1] = xy(a);
      x = x1;
      y = y1;
      const [x2, y2] = xy(b);
      x = x2;
      y = y2;
      if (tools[cur]) holes.push({ x: x1, y: y1, x2, y2, d: tools[cur], plated: toolPlated[cur] ?? plated });
      continue;
    }
    if (line.startsWith("G00")) {
      route = true;
      down = false;
      [x, y] = xy(line);
      continue;
    }
    if (line.includes("M15")) {
      down = true;
      taille = false;                          // une nouvelle passe ; ses segments suivants ont `suite`
    }
    if (line.includes("M16") || line.includes("M17")) {
      down = false;
      continue;
    }
    const rep = line.match(/^R(\d+)(?=[XY])/);
    if (rep) {                                 // n trous de plus, à pas constant
      const dx = cote(line, "X") || 0, dy = cote(line, "Y") || 0;
      borner(holes.length + +rep[1]);
      for (let k = +rep[1]; k > 0; k--) {
        x += dx;
        y += dy;
        poser(x, y);
      }
      continue;
    }
    const g = line.match(/^G0?([123])(?!\d)/);
    if (g) sens = +g[1];
    if (/[XY][+-]?[\d.]/.test(line)) {
      const px2 = x, py2 = y;
      [x, y] = xy(line);
      if (!tools[cur]) continue;
      if (route && down && sens > 1 && (ray || ij)) {                             // des cordes ; A : le rayon, au plus un demi-tour ; I, J : le centre
        const horaire = sens === 2, dx = x - px2, dy = y - py2, l = Math.hypot(dx, dy);
        if (!ij && l < 1e-6) continue;
        let cx, cy;
        if (ij) {                              // Excellon les compte depuis le centre, le G-code vers le centre : celui d'où l'arrivée est à portée
          const ecart = (s) => Math.abs(Math.hypot(dx - s * ij[0], dy - s * ij[1]) - Math.hypot(...ij));
          const s = ecart(-1) < ecart(1) - 1e-3 ? -1 : 1;
          cx = px2 + s * ij[0];
          cy = py2 + s * ij[1];
        } else {
          const r = Math.max(ray, l / 2), h = Math.sqrt(r * r - l * l / 4) * (horaire ? 1 : -1) / (l || 1);
          cx = (px2 + x) / 2 + dy * h;
          cy = (py2 + y) / 2 - dx * h;
        }
        const a0 = Math.atan2(py2 - cy, px2 - cx);
        let a1 = Math.atan2(y - cy, x - cx);
        if (horaire) while (a1 >= a0 - 1e-9) a1 -= TAU;
        else while (a1 <= a0 + 1e-9) a1 += TAU;
        const P = arcPoints(cx, cy, Math.hypot(px2 - cx, py2 - cy), a0, a1);
        for (let k = 1; k < P.length; k++) holes.push({ x: P[k - 1][0], y: P[k - 1][1], x2: P[k][0], y2: P[k][1], d: tools[cur], plated: toolPlated[cur] ?? plated, suite: taille || k > 1 });
        taille = true;
      } else if (route) {
        if (down && (line.startsWith("G01") || /^[XY]/.test(line))) {
          holes.push({ x: px2, y: py2, x2: x, y2: y, d: tools[cur], plated: toolPlated[cur] ?? plated, suite: taille });
          taille = true;
        }
      } else poser(x, y);
    }
  }
  return { holes, manques: [...manques], scaleGuess: !fmtSet && !/[XY][+-]?\d*\.\d/.test(text) };
}
function pnpNum(s, unit) {
  const m = String(s ?? "").trim().replace(/^"|"$/g, "").replace(/^([-+]?\d*),(\d)/, "$1.$2").match(/^([-+]?\d*\.?\d+(?:e[-+]?\d+)?)\s*(mm|mils?|inch|in|")?$/i);
  if (!m) return NaN;
  const u = m[2] ? /^mm$/i.test(m[2]) ? 1 : /^mil/i.test(m[2]) ? 0.0254 : 25.4 : unit;
  return parseFloat(m[1]) * u;
}
function splitRow(line, delim) {
  if (delim === "ws") return line.trim().split(/\s+/);
  const out = [];
  let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}
function mapPnPCols(toks) {
  const k = toks.map((t) => t.toLowerCase().replace(/[^a-z]/g, ""));
  const score = (t, ax) => {
    if (new RegExp("^(mid|center|centre)" + ax).test(t)) return 4;
    if (new RegExp("^(pos|loc|location)?" + ax + "(mm|mil|mils|in|inch|coord|position)?$").test(t)) return 3;
    if (new RegExp("^ref" + ax).test(t)) return 2;
    if (new RegExp("^pad" + ax).test(t)) return 1;
    return 0;
  };
  const best = (ax) => {
    let bi = -1, bs = 0;
    k.forEach((t, i) => {
      const s = score(t, ax);
      if (s > bs) {
        bs = s;
        bi = i;
      }
    });
    return bi;
  };
  const find = (re) => k.findIndex((t) => re.test(t));
  const c = {
    ref: find(/^(designator|ref|refdes|reference|refdesignator|part|partname|component|name)$/),
    x: best("x"),
    y: best("y"),
    rot: find(/^(rot|rotation|angle|rotate)/),
    side: find(/^(layer|side|tb|placement)$/),
    pkg: find(/^(footprint|package|pattern|pkg|case|packagename)/),
    val: find(/^(value|val|comment|partvalue)$/),
    len: find(/^(length|bodylength|sizex)$/),
    wid: find(/^(width|bodywidth|sizey)$/),
    hgt: find(/^(height|bodyheight|sizez)$/)
  };
  if (c.ref < 0 || c.x < 0 || c.y < 0 || c.x === c.y) return null;
  const hx = toks[c.x].toLowerCase();
  c.ux = /mil/.test(hx) ? 0.0254 : /mm/.test(hx) ? 1 : /\(in/.test(hx) ? 25.4 : null;
  return c;
}
function parsePnP(text, name) {
  const lines = text.split(/\r?\n/);
  const ext = name.toLowerCase().split(".").pop() || "";
  let unit = 1, unitExplicit = false;
  const um = text.slice(0, 3e3).match(/units?(?:\s+used)?\s*[:=]?\s*(mm|millimet\w*|mils?|inch\w*|in)\b/i);
  if (um) {
    unit = /^(mm|milli)/i.test(um[1]) ? 1 : /^mil/i.test(um[1]) ? 0.0254 : 25.4;
    unitExplicit = true;
  }
  let hdr = -1, cols = null, delim = "ws";
  for (let i = 0; i < Math.min(lines.length, 60); i++) {
    let raw = lines[i].replace(/^\s*#+/, "").trim();
    if (!raw) continue;
    const d = raw.includes("	") ? "	" : raw.includes(",") ? "," : raw.includes(";") ? ";" : "ws";
    if (d === "ws") raw = raw.replace(/\b(mid|ref|pad|center|centre)\s+([xy])\b/gi, "$1$2");
    const c = mapPnPCols(splitRow(raw, d));
    if (c) {
      hdr = i;
      cols = c;
      delim = d;
      break;
    }
  }
  const comps = [];
  if (cols) {
    const ux = cols.ux ?? unit;
    if (cols.ux) unitExplicit = true;
    for (let i = hdr + 1; i < lines.length; i++) {
      const raw = lines[i];
      if (!raw.trim() || /^\s*#/.test(raw)) continue;
      const t = splitRow(raw, delim);
      const x = pnpNum(t[cols.x], ux), y = pnpNum(t[cols.y], ux);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      if (/[a-z"]\s*$/i.test(t[cols.x] || "")) unitExplicit = true;
      const sideS = cols.side >= 0 ? t[cols.side] || "" : "";
      comps.push({
        ref: (t[cols.ref] || "").replace(/"/g, ""),
        x,
        y,
        rot: cols.rot >= 0 ? parseFloat(String(t[cols.rot]).replace(",", ".").replace(/[^\d.+-]/g, "")) || 0 : 0,
        bottom: /^\s*b/i.test(sideS),
        pkg: cols.pkg >= 0 ? t[cols.pkg] || "" : "",
        val: cols.val >= 0 ? t[cols.val] || "" : "",
        dims: cols.len >= 0 && cols.wid >= 0 && parseFloat(t[cols.len]) > 0 && parseFloat(t[cols.wid]) > 0 ? [parseFloat(t[cols.len]), parseFloat(t[cols.wid]), cols.hgt >= 0 ? parseFloat(t[cols.hgt]) || 0 : 0] : null
      });
    }
    if (cols.side < 0 && /(bot|bottom|back)/i.test(name)) comps.forEach((c) => c.bottom = true);
  } else if (ext === "mnt" || ext === "mnb") {
    for (const raw of lines) {
      const t = raw.trim().split(/\s+/);
      if (t.length < 4) continue;
      const x = parseFloat(t[1]), y = parseFloat(t[2]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      comps.push({ ref: t[0], x, y, rot: parseFloat(t[3]) || 0, bottom: ext === "mnb", val: t[4] || "", pkg: t[5] || "" });
    }
    unitExplicit = true;
  }
  return { comps, unitExplicit };
}
function looksPnP(name, text) {
  if (!/\.(csv|txt|pos|mnt|mnb|xy|cpl|tsv|dat)$/i.test(name) && !/pick|place|pos|centroid|cpl|xy/i.test(name)) return false;
  try {
    return parsePnP(text, name).comps.length > 0;
  } catch {
    return false;
  }
}
function pkgSize(pkg = "", ref = "") {
  const p = String(pkg).toUpperCase(), r = String(ref).toUpperCase();
  const CHIP = {
    "01005": [0.4, 0.2, 0.15],
    "0201": [0.6, 0.3, 0.25],
    "0402": [1, 0.5, 0.35],
    "0603": [1.6, 0.8, 0.45],
    "0805": [2, 1.25, 0.5],
    "1206": [3.2, 1.6, 0.55],
    "1210": [3.2, 2.5, 0.6],
    "1812": [4.5, 3.2, 0.7],
    "2010": [5, 2.5, 0.6],
    "2512": [6.3, 3.2, 0.6]
  };
  const chip = p.match(/(?:^|[^0-9])(01005|0201|0402|0603|0805|1206|1210|1812|2010|2512)(?![0-9])/);
  if (chip) return CHIP[chip[1]];
  if (/SOT-?223/.test(p)) return [6.5, 3.5, 1.6];
  if (/SOT-?89/.test(p)) return [4.5, 2.5, 1.5];
  if (/SOT-?(323|363)|SC-?70|SC-?88/.test(p)) return [2, 1.25, 0.95];
  if (/SOT-?23|SC-?59|SOT-?346/.test(p)) return [2.9, 1.6, 1];
  if (/SOD-?123/.test(p)) return [2.7, 1.6, 1.1];
  if (/SOD-?323/.test(p)) return [1.7, 1.25, 0.9];
  if (/SOD-?523/.test(p)) return [1.2, 0.8, 0.6];
  if (/MINIMELF|SOD-?80/.test(p)) return [3.5, 1.5, 1.5];
  if (/DO-?214AB|(^|[^A-Z])SMC([^A-Z]|$)/.test(p)) return [6.9, 5.9, 2.1];
  if (/DO-?214AA|(^|[^A-Z])SMB([^A-Z]|$)/.test(p)) return [4.3, 3.6, 2.1];
  if (/DO-?214AC|(^|[^A-Z])SMA([^A-Z]|$)/.test(p)) return [4.3, 2.6, 2.1];
  if (/TO-?263|D2PAK/.test(p)) return [10.2, 9.1, 4.4];
  if (/TO-?252|DPAK/.test(p)) return [6.5, 6.1, 2.3];
  if (/TO-?220/.test(p)) return [10.2, 4.6, 9];
  const hdr = p.match(/(\d+)X(\d+).*?P(\d+(?:\.\d+)?)/);
  if (hdr && /HEADER|CONN|SOCKET|PIN/.test(p)) return [+hdr[2] * +hdr[3], +hdr[1] * +hdr[3], 2.5];
  const lw = p.match(/L(\d+(?:\.\d+)?)(?:MM)?[_ -]?W(\d+(?:\.\d+)?)/);
  if (lw) return [+lw[1], +lw[2], 1];
  const sz = p.match(/(\d+(?:\.\d+)?)\s*[X×]\s*(\d+(?:\.\d+)?)(?:\s*[X×]\s*(\d+(?:\.\d+)?))?/);
  const pinsM = p.match(/(?:SOIC|SOP|TSSOP|MSOP|SSOP|QFN|DFN|QFP|LQFP|TQFP|DIP|PDIP|BGA|SO)[-_]?(\d+)/);
  const n = pinsM ? +pinsM[1] : 0;
  if (/QFN|DFN|SON|MLF|LGA|BGA|QFP|CSP/.test(p) && sz && +sz[1] < 60) return [+sz[1], +sz[2], sz[3] ? +sz[3] : /BGA/.test(p) ? 1.2 : /QFP/.test(p) ? 1.4 : 0.9];
  if (/MSOP/.test(p)) return [3, 3, 1];
  if (/TSSOP|SSOP/.test(p)) return [Math.max(3, (n || 14) / 2 * 0.65 + 0.6), 4.4, 1.1];
  if (/SOIC|SOP|(^|[^A-Z])SO-?\d/.test(p)) return [n ? n / 2 * 1.27 - 0.2 : 4.9, /W|WIDE|7\.5/.test(p.replace(/SOIC|SOP/, "")) ? 7.5 : 3.9, 1.5];
  if (/DIP/.test(p)) return [(n || 8) / 2 * 2.54, 6.4, 3.3];
  if (/QFP/.test(p)) {
    const s = { 32: 7, 44: 10, 48: 7, 52: 10, 64: 10, 80: 12, 100: 14, 128: 14, 144: 20, 176: 24, 208: 28 }[n] || 10;
    return [s, s, 1.4];
  }
  if (/QFN|DFN|MLF/.test(p)) {
    const s = n <= 8 ? 2 : n <= 16 ? 3 : n <= 24 ? 4 : n <= 32 ? 5 : n <= 48 ? 7 : 9;
    return [s, s, 0.9];
  }
  if (sz && +sz[1] > 0.3 && +sz[1] < 60 && +sz[2] > 0.3 && +sz[2] < 60) return [+sz[1], +sz[2], sz[3] ? +sz[3] : 1];
  const pre = (r.match(/^[A-Z]+/) || [""])[0];
  if (["R", "C", "L", "FB", "RN"].includes(pre)) return [1.6, 0.8, 0.45];
  if (["D", "LED"].includes(pre)) return [2, 1.25, 0.8];
  if (pre === "Q") return [2.9, 1.6, 1];
  if (["U", "IC"].includes(pre)) return [5, 4, 1.4];
  if (["Y", "X"].includes(pre)) return [3.2, 2.5, 0.8];
  if (["J", "P", "CN", "CON"].includes(pre)) return [6, 3, 4];
  if (["SW", "S"].includes(pre)) return [6, 3.5, 3];
  return [2, 2, 1];
}
function fitComps(comps, b, unitExplicit) {
  if (!comps.length) return { comps, note: "" };
  const notes = [], m = 1;
  const frac = (list, fx) => {
    let n = 0;
    for (const c of list) {
      const [x, y] = fx(c);
      if (x >= b[0] - m && x <= b[2] + m && y >= b[1] - m && y <= b[3] + m) n++;
    }
    return n / list.length;
  };
  if (!unitExplicit) {
    let best = 1, bf = frac(comps, (c) => [c.x, c.y]);
    for (const k of [0.0254, 25.4]) {
      const f = frac(comps, (c) => [c.x * k, c.y * k]);
      if (f > bf + 0.2) {
        bf = f;
        best = k;
      }
    }
    if (best !== 1) {
      comps.forEach((c) => {
        c.x *= best;
        c.y *= best;
      });
      notes.push(best < 1 ? "positions lues en mils" : "positions lues en pouces");
    }
  }
  const bots = comps.filter((c) => c.bottom);
  if (bots.length && frac(bots, (c) => [-c.x, c.y]) > frac(bots, (c) => [c.x, c.y]) + 0.2) {
    bots.forEach((c) => c.x = -c.x);
    notes.push("X des composants du dessous remis à l'endroit");
  }
  if (frac(comps, (c) => [c.x, c.y]) < 0.5) {
    const bb = [Infinity, Infinity, -Infinity, -Infinity];
    for (const c of comps) {
      bb[0] = Math.min(bb[0], c.x);
      bb[1] = Math.min(bb[1], c.y);
      bb[2] = Math.max(bb[2], c.x);
      bb[3] = Math.max(bb[3], c.y);
    }
    if (bb[2] - bb[0] <= (b[2] - b[0]) * 1.05 + 2 && bb[3] - bb[1] <= (b[3] - b[1]) * 1.05 + 2) {
      const dx = (b[0] + b[2]) / 2 - (bb[0] + bb[2]) / 2, dy = (b[1] + b[3]) / 2 - (bb[1] + bb[3]) / 2;
      comps.forEach((c) => {
        c.x += dx;
        c.y += dy;
      });
      notes.push("origine différente : composants recentrés sur la carte, position approchée");
    } else notes.push("beaucoup de composants tombent hors de la carte");
  }
  return { comps, note: notes.join(", ") };
}
function detectType(name, text) {
  const n = name.toLowerCase();
  const head = text.slice(0, 4e3);
  const isExcellon = /^\s*(;[^\n]*\n\s*)*M48/m.test(head) || /^\s*(METRIC|INCH)/m.test(head) && /^T\d+.*C[\d.]+/m.test(head) || !/%FS|%MO|G04|%AD|%LP|%IP/.test(head) && /^\s*T\d+(?:[FSBHZ][\d.]*)*C\d*\.?\d+/m.test(head) && /^\s*X[+-]?[\d.]+\s*Y[+-]?[\d.]+\s*$/m.test(head);
  if (isExcellon) return /npth|non.?plated|unplated/i.test(n) || /TYPE=NON_PLATED/i.test(head) && !/TYPE=PLATED/i.test(head) ? "drill-npth" : "drill";
  const isGerber = /%FS|%MO|G04|%AD/.test(head);
  if (!isGerber) return looksPnP(name, text) ? "pnp" : "ignore";
  const ff = head.match(/%TF\.FileFunction,([^*%]+)/);
  if (ff) {
    const f = ff[1].toLowerCase().split(",");
    const side = f[f.length - 1] === "top" || f[1] === "top" ? "top" : f.includes("bot") || f[1] === "bot" ? "bottom" : null;
    if (f[0] === "copper") {
      const s = (f[2] || "").toLowerCase();
      return s.startsWith("top") ? "top-copper" : s.startsWith("bot") ? "bottom-copper" : "inner";
    }
    if (f[0] === "soldermask" && side) return side + "-mask";
    if (f[0] === "legend" && side) return side + "-silk";
    if (f[0] === "paste" && side) return side + "-paste";
    if (f[0] === "profile") return "outline";
    if (f[0] === "plated" || f[0] === "nonplated") return "drill-gerber";
    if (f[0] === "drillmap") return "ignore";
  }
  const has = (re) => re.test(n), protel = n.match(/\.(g[tb][lsop]|gko)$/);
  if (protel) return bareLayerType(protel[1]);
  if (has(/edge[._ -]?cuts|outline|profile|border|dimension|board[._ -]?shape|\.(gko|gm|gm1|gml|dim|oln|bdr|mill)$/)) return "outline";
  if (has(/f[._]mask|top[._ -]?(solder)?[._ -]?mask|(solder)?mask[._ -]?top|\.(gts|stc|smt|tsm)$/)) return "top-mask";
  if (has(/b[._]mask|bot(tom)?[._ -]?(solder)?[._ -]?mask|(solder)?mask[._ -]?bot|\.(gbs|sts|smb|bsm)$/)) return "bottom-mask";
  if (has(/f[._]silk|top[._ -]?silk|silk[a-z]*[._ -]?top|top[._ -]?legend|\.(gto|plc|sst|tsk)$/)) return "top-silk";
  if (has(/b[._]silk|bot(tom)?[._ -]?silk|silk[a-z]*[._ -]?bot|bot(tom)?[._ -]?legend|\.(gbo|pls|ssb|bsk)$/)) return "bottom-silk";
  if (has(/f[._]paste|top[._ -]?paste|paste[._ -]?top|\.(gtp|crc|spt|tsp)$/)) return "top-paste";
  if (has(/b[._]paste|bot(tom)?[._ -]?paste|paste[._ -]?bot|\.(gbp|crs|spb|bsp)$/)) return "bottom-paste";
  if (!has(/(^|[^a-z0-9])[fb][._]cu/) && has(/in\d+[._]cu|(^|[^a-z])inner|inner(layer|\d)|\.g\d+$|\.gp\d+$|\.ly\d+$/)) return "inner";
  if (has(/f[._]cu|top[._ -]?(copper|layer)|copper[._ -]?top|\.(gtl|cmp|top|tcu)$/)) return "top-copper";
  if (has(/b[._]cu|bot(tom)?[._ -]?(copper|layer)|copper[._ -]?bot|\.(gbl|sol|bot|bcu)$/)) return "bottom-copper";
  if (has(/drill[._ -]?(drawing|map|guide|symbol)|\.gdd$|\.gg\d+$/)) return "ignore";
  if (has(/drill|\.(drl|xln|drd)$/)) return "drill-gerber";
  const base = n.replace(/^.*[\/\\]/, ""), ln = head.match(/%LN([^*%]+)\*/);
  const tail = base.includes(".") ? base.replace(/\.[^.]*$/, "").split(/[._ -]/).pop() : "";
  for (const k of [base.includes(".") ? "" : base, ln ? ln[1].trim().toLowerCase() : "", tail]) if (k) {
    const t = bareLayerType(k);
    if (t) return t;
  }
  return "ignore";
}
function bareLayerType(k) {
  if (/^(gtl|cmp|tcu|top|toplayer|top[._ -]?copper)$/.test(k)) return "top-copper";
  if (/^(gbl|sol|bcu|bot|bottom|bottomlayer|bot(tom)?[._ -]?copper)$/.test(k)) return "bottom-copper";
  if (/^(gts|stc|smt|tsm|smtop|soldermasktop)$/.test(k)) return "top-mask";
  if (/^(gbs|sts|smb|bsm|smbot|soldermaskbottom)$/.test(k)) return "bottom-mask";
  if (/^(gto|plc|sst|tsk|sstop|silktop|silkscreentop)$/.test(k)) return "top-silk";
  if (/^(gbo|pls|ssb|bsk|ssbot|silkbot|silkscreenbottom)$/.test(k)) return "bottom-silk";
  if (/^(gtp|crc|spt|tsp|sptop|pastetop)$/.test(k)) return "top-paste";
  if (/^(gbp|crs|spb|bsp|spbot|pastebottom)$/.test(k)) return "bottom-paste";
  if (/^(g|gp|in|inner|l)\d+$/.test(k) && !/^l(1|0)$/.test(k)) return "inner";
  if (/^(gko|gm|gm1|gml|rout|route|routing|outline|profile|dim|oln|bdr|mill|milling)$/.test(k)) return "outline";
  if (/^(drl|drill|ncdrill|nc|thruhole|pth|npth|plated|nonplated)[._ -]?\d*$/.test(k)) return "drill-gerber";
  return null;
}
function outlineSegments(ops) {
  const segs = [];
  const pen = (o) => {
    try {
      const w = apSize(o.ap) * opScale(o);
      return Number.isFinite(w) ? w : 0;
    } catch {
      return 0;
    }
  };
  for (const o of ops) {
    if (o.t === "line") {
      if (Math.hypot(o.x2 - o.x1, o.y2 - o.y1) > 1e-6) {
        const sg = [[o.x1, o.y1], [o.x2, o.y2]];
        sg.w = pen(o);
        segs.push(sg);
      }
    } else if (o.t === "arc") {
      const sg = arcPoints(o.cx, o.cy, o.r, o.a0, o.a1);
      sg.w = pen(o);
      segs.push(sg);
    }
    else if (o.t === "region") for (const c of o.contours) {
      const pts = [];
      for (const s of c) {
        if (s.t === "A") pts.push(...arcPoints(s.cx, s.cy, s.r, s.a0, s.a1).slice(1));
        else pts.push([s.x, s.y]);
      }
      pts.push(pts[0]);
      segs.push(pts);
    }
  }
  return segs;
}
function polyArea(p) {
  let a = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]);
  return a / 2;
}
function pip(pt, poly) {
  let ins = false;
  const [x, y] = pt;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}
function gerberDrillNP(f, copperOps) {
  const fn = f.parsed?.attrs?.FileFunction || "";
  if (/non.?plated|npth/i.test(fn) || /npth|non.?plated|unplated/i.test(f.name)) return true;
  if (/plated/i.test(fn) || /(^|[^n])pth/i.test(f.name)) return false;
  if (!copperOps || !copperOps.length) return false;
  const grid = /* @__PURE__ */ new Map(), key = (x, y) => Math.round(x * 4) + "," + Math.round(y * 4);
  for (const o of copperOps) if (o.t === "flash") {
    const k = key(o.x, o.y);
    (grid.get(k) || grid.set(k, []).get(k)).push(o);
  }
  let clear = 0, pad = 0, none = 0;
  for (const o of f.parsed.ops) {
    if (o.t !== "flash" || !o.dark) continue;
    const d = apSize(o.ap) * opScale(o);
    let c = false, p = false;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of grid.get(Math.round(o.x * 4) + i + "," + (Math.round(o.y * 4) + j)) || []) {
      if (Math.hypot(q.x - o.x, q.y - o.y) > 0.05) continue;
      const s = apSize(q.ap) * opScale(q);
      if (!q.dark && s >= d - 0.02) c = true;
      else if (q.dark && s > d + 0.05) p = true;
    }
    if (c) clear++;
    else if (p) pad++;
    else none++;
  }
  const n = clear + pad + none;
  return n > 0 && clear * 2 >= n || pad === 0 && clear > 0;
}
function odbUntar(u8) {
  const out = [], dec = new TextDecoder("latin1");
  let off = 0, longName = null, paxPath = null;
  const str = (o, n) => {
    let s = dec.decode(u8.subarray(o, o + n));
    const z = s.indexOf("\0");
    return z >= 0 ? s.slice(0, z) : s;
  };
  while (off + 512 <= u8.length) {
    if (u8[off] === 0 && u8[off + 1] === 0) break;
    let name = str(off, 100);
    const size = Math.max(0, parseInt(str(off + 124, 12).trim() || "0", 8) || 0), type = String.fromCharCode(u8[off + 156] || 48);
    const prefix = str(off + 257, 6) === "ustar" ? str(off + 345, 155) : "";
    if (prefix) name = prefix + "/" + name;
    const body = u8.subarray(off + 512, off + 512 + size);
    off += 512 + Math.ceil(size / 512) * 512;
    if (type === "L") {
      longName = str(off - Math.ceil(size / 512) * 512, size);
      continue;
    }
    if (type === "x") {
      const m = dec.decode(body).match(/\d+ path=([^\n]*)\n/);
      if (m) paxPath = m[1];
      continue;
    }
    if (type === "g") continue;
    if (longName) {
      name = longName;
      longName = null;
    }
    if (paxPath) {
      name = paxPath;
      paxPath = null;
    }
    if (type === "0" || type === "\0" || type === "7") out.push({ path: name.replace(/^\.\//, ""), data: body });
  }
  return out;
}
function odbUncompressZ(u8) {
  if (u8[0] !== 31 || u8[1] !== 157) return u8;
  const maxBits = u8[2] & 31, block = !!(u8[2] & 128);
  const out = [];
  let bitPos = 3 * 8, nBits = 9, maxCode = (1 << nBits) - 1, free = block ? 257 : 256;
  const prefix = new Int32Array(1 << maxBits), suffix = new Uint8Array(1 << maxBits), stack = new Uint8Array(1 << maxBits);
  for (let i = 0; i < 256; i++) suffix[i] = i;
  let old = -1, fin = 0;
  const total = u8.length * 8;
  const readCode = () => {
    if (bitPos + nBits > total) return -1;
    let code = 0;
    for (let i = 0; i < nBits; i++, bitPos++) if (u8[bitPos >> 3] & 1 << (bitPos & 7)) code |= 1 << i;
    return code;
  };
  let groupStart = bitPos;
  for (; ; ) {
    const code = readCode();
    if (code < 0) break;
    if (code === 256 && block) {
      const g = nBits * 8;
      bitPos = groupStart + Math.ceil((bitPos - groupStart) / g) * g;
      nBits = 9;
      maxCode = 511;
      free = 256;
      old = -1;
      groupStart = bitPos;
      continue;
    }
    if (old === -1) {
      out.push(code);
      old = code;
      fin = code;
      continue;
    }
    let c = code, sp = 0;
    if (c >= free) {
      stack[sp++] = fin;
      c = old;
    }
    while (c >= 256) {
      stack[sp++] = suffix[c];
      c = prefix[c];
    }
    fin = c;
    stack[sp++] = c;
    while (sp) out.push(stack[--sp]);
    if (free < 1 << maxBits) {
      prefix[free] = old;
      suffix[free] = fin;
      free++;
    }
    old = code;
    if (free > maxCode && nBits < maxBits) {
      const g = nBits * 8;
      bitPos = groupStart + Math.ceil((bitPos - groupStart) / g) * g;
      groupStart = bitPos;
      nBits++;
      maxCode = (1 << nBits) - 1;
    }
  }
  return Uint8Array.from(out);
}
var odbText = (u8) => new TextDecoder("utf-8").decode(odbUncompressZ(u8));
function odbRoot(paths) {
  for (const p of paths) {
    const m = p.match(/^(.*?)(?:^|\/)matrix\/matrix(?:\.z)?$/i);
    if (m) return m[1] ? m[1] + "/" : "";
  }
  return null;
}
function odbBlocks(text) {
  const out = [];
  let cur = null;
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim();
    if (!l || l[0] === "#") continue;
    let m = l.match(/^(\w+)\s*\{$/);
    if (m) {
      cur = { _: m[1].toUpperCase() };
      continue;
    }
    if (l === "}") {
      if (cur) out.push(cur);
      cur = null;
      continue;
    }
    m = l.match(/^([\w.]+)\s*=\s*(.*)$/);
    if (m && cur) cur[m[1].toUpperCase()] = m[2].trim();
  }
  return out;
}
function odbKV(text) {
  const o = {};
  for (const l of text.split(/\r?\n/)) {
    const m = l.match(/^\s*([\w.]+)\s*=\s*(.*?)\s*$/);
    if (m) o[m[1].toUpperCase()] = m[2];
  }
  return o;
}
function odbUnitScale(text, dflt) {
  const m = text.match(/^\s*U(?:NITS)?\s*[= ]\s*(MM|INCH)/im);
  const u = m ? m[1].toUpperCase() : dflt;
  return u === "MM" ? 1 : 25.4;
}
function odbParseFeatures(text, dfltUnit) {
  const k = odbUnitScale(text, dfltUnit);
  const symK = k === 1 ? 1e-3 : 0.0254;
  const syms = [], attrNames = [], attrTexts = [], feats = [];
  let surf = null, contour = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line[0] === "#") continue;
    const semi = line.indexOf(";"), body = semi >= 0 ? line.slice(0, semi).trim() : line, attrS = semi >= 0 ? line.slice(semi + 1) : "";
    const t = body.split(/\s+/), c = t[0];
    if (c[0] === "$") {
      syms[+c.slice(1)] = { name: t[1], unitK: t[2] === "I" ? 0.0254 : t[2] === "M" ? 1e-3 : symK };
      continue;
    }
    if (c[0] === "@") {
      attrNames[+c.slice(1)] = t[1];
      continue;
    }
    if (c[0] === "&") {
      attrTexts[+c.slice(1)] = body.slice(c.length).trim();
      continue;
    }
    const attrs = {};
    if (attrS) for (const kv of attrS.split(",")) {
      const [a, v] = kv.split("=");
      if (/^\d+$/.test(a)) attrs[attrNames[+a] || a] = v ?? true;
    }
    const n = (i) => parseFloat(t[i]) * k;
    if (surf) {
      if (c === "OB") {
        contour = { hole: t[3] === "H", segs: [{ t: "M", x: n(1), y: n(2) }] };
        continue;
      }
      if (c === "OS") {
        contour?.segs.push({ t: "L", x: n(1), y: n(2) });
        continue;
      }
      if (c === "OC") {
        contour?.segs.push({ t: "A", x: n(1), y: n(2), cx: n(3), cy: n(4), cw: /^Y/i.test(t[5]) });
        continue;
      }
      if (c === "OE") {
        if (contour) surf.contours.push(contour);
        contour = null;
        continue;
      }
      if (c === "SE") {
        feats.push(surf);
        surf = null;
        continue;
      }
    }
    switch (c) {
      case "L":
        feats.push({ t: "L", xs: n(1), ys: n(2), xe: n(3), ye: n(4), sym: +t[5], neg: t[6] === "N", attrs });
        break;
      case "P": {
        const o = +t[6] || 0;
        let rot = 0, mir = false;
        if (o >= 8) {
          rot = parseFloat(t[7]) || 0;
          mir = o === 9;
        } else {
          rot = o % 4 * 90;
          mir = o >= 4;
        }
        feats.push({ t: "P", x: n(1), y: n(2), sym: +t[3], neg: t[4] === "N", rot, mir, attrs });
        break;
      }
      case "A":
        feats.push({ t: "A", xs: n(1), ys: n(2), xe: n(3), ye: n(4), cx: n(5), cy: n(6), sym: +t[7], neg: t[8] === "N", cw: /^Y/i.test(t[10]), attrs });
        break;
      case "S":
        surf = { t: "S", neg: t[1] === "N", contours: [], attrs };
        break;
      case "T": {
        const m = body.match(/^T\s+(\S+)\s+(\S+)\s+(\S+)\s+([PN])\s+(\d)\s+(.*)$/);
        if (!m) {
          feats.push({ t: "X" });
          break;
        }
        const o = +m[5];
        let rest = m[6].trim(), rot = o % 4 * 90, mir = o >= 4;
        if (o >= 8) {
          const r = rest.match(/^(\S+)\s+(.*)$/);
          rot = parseFloat(r[1]) || 0;
          mir = o === 9;
          rest = r[2];
        }
        const r2 = rest.match(/^(\S+)\s+(\S+)\s+(\S+)\s+'(.*)'\s*(\S*)$/);
        if (!r2) {
          feats.push({ t: "X" });
          break;
        }
        feats.push({
          t: "T",
          x: parseFloat(m[1]) * k,
          y: parseFloat(m[2]) * k,
          neg: m[4] === "N",
          rot,
          mir,
          xs: parseFloat(r2[1]) * k,
          ys: parseFloat(r2[2]) * k,
          wf: parseFloat(r2[3]) || 1,
          str: r2[4],
          ver: r2[5],
          attrs
        });
        break;
      }
      case "B":
        feats.push({ t: "X", kind: "barcode" });
        break;
      default:
        break;
    }
  }
  return { syms, feats, attrNames, attrTexts };
}
function odbSymbolShape(name, k) {
  const N = (s) => parseFloat(s) * k, f = (v) => (+v).toFixed(6).replace(/\.?0+$/, "") || "0";
  let m;
  // une cote de plus d'un mètre n'est pas du cuivre : KiCad 9 écrit une largeur de -1 en r18446744073709551.615
  if ((name.match(/[\d.]+/g) || []).some((v) => N(v) > 1e3) && /^[a-z_]+[\d.]+(x|$)/.test(name)) return { skip: true, enorme: true };
  if (m = name.match(/^r([\d.]+)$/)) return { std: `C,${f(N(m[1]))}`, round: N(m[1]) };
  if (m = name.match(/^s([\d.]+)$/)) return { std: `R,${f(N(m[1]))}X${f(N(m[1]))}`, rect: [N(m[1]), N(m[1])] };
  if (m = name.match(/^rect([\d.]+)x([\d.]+)$/)) return { std: `R,${f(N(m[1]))}X${f(N(m[2]))}`, rect: [N(m[1]), N(m[2])] };
  if (m = name.match(/^rect([\d.]+)x([\d.]+)xr([\d.]+)(?:x(\d+))?$/)) {
    const w = N(m[1]), h = N(m[2]), r = Math.min(N(m[3]), w / 2, h / 2), corners = m[4] || "1234";
    const P = ["21,1," + f(w) + "," + f(h - 2 * r) + ",0,0,0", "21,1," + f(w - 2 * r) + "," + f(h) + ",0,0,0"];
    const C = { 1: [w / 2 - r, h / 2 - r], 2: [-w / 2 + r, h / 2 - r], 3: [-w / 2 + r, -h / 2 + r], 4: [w / 2 - r, -h / 2 + r] };
    for (const q of "1234") {
      if (corners.includes(q)) P.push(`1,1,${f(2 * r)},${f(C[q][0])},${f(C[q][1])}`);
      else P.push(`21,1,${f(r)},${f(r)},${f(C[q][0] + Math.sign(C[q][0]) * r / 2)},${f(C[q][1] + Math.sign(C[q][1]) * r / 2)},0`);
    }
    return { macro: P };
  }
  if (m = name.match(/^rect([\d.]+)x([\d.]+)xc([\d.]+)(?:x(\d+))?$/)) {
    const w = N(m[1]), h = N(m[2]), c = Math.min(N(m[3]), w / 2, h / 2), corners = m[4] || "1234", pts = [];
    const add = (q, a, b) => {
      if (corners.includes(q)) pts.push(...a);
      else pts.push(b);
    };
    add("1", [[w / 2 - c, h / 2], [w / 2, h / 2 - c]], [w / 2, h / 2]);
    add("4", [[w / 2, -h / 2 + c], [w / 2 - c, -h / 2]], [w / 2, -h / 2]);
    add("3", [[-w / 2 + c, -h / 2], [-w / 2, -h / 2 + c]], [-w / 2, -h / 2]);
    add("2", [[-w / 2, h / 2 - c], [-w / 2 + c, h / 2]], [-w / 2, h / 2]);
    return { macro: [odbOutline(pts, f)] };
  }
  if (m = name.match(/^oval([\d.]+)x([\d.]+)$/)) return { std: `O,${f(N(m[1]))}X${f(N(m[2]))}`, rect: [N(m[1]), N(m[2])] };
  if (m = name.match(/^di([\d.]+)x([\d.]+)$/)) {
    const w = N(m[1]) / 2, h = N(m[2]) / 2;
    return { macro: [odbOutline([[0, h], [w, 0], [0, -h], [-w, 0]], f)] };
  }
  if (m = name.match(/^oct([\d.]+)x([\d.]+)x([\d.]+)$/)) {
    const w = N(m[1]) / 2, h = N(m[2]) / 2, c = N(m[3]);
    return { macro: [odbOutline([[-w + c, h], [w - c, h], [w, h - c], [w, -h + c], [w - c, -h], [-w + c, -h], [-w, -h + c], [-w, h - c]], f)] };
  }
  if (m = name.match(/^donut_r([\d.]+)x-/)) return { std: `C,${f(N(m[1]))}`, round: N(m[1]) };   // trou négatif : un disque plein
  if (m = name.match(/^donut_r([\d.]+)x([\d.]+)$/)) return { std: `C,${f(N(m[1]))}X${f(N(m[2]))}` };
  if (m = name.match(/^donut_s([\d.]+)x([\d.]+)$/)) return { macro: [`21,1,${f(N(m[1]))},${f(N(m[1]))},0,0,0`, `21,0,${f(N(m[2]))},${f(N(m[2]))},0,0,0`] };
  if (m = name.match(/^donut_rc([\d.]+)x([\d.]+)x([\d.]+)xr([\d.]+)$/)) {
    const [w, h, l, r] = [1, 2, 3, 4].map((i) => +m[i]), trou = (a, b) => a > 0 && b > 0 ? odbSymbolShape(r > l ? `rect${a}x${b}xr${r - l}` : `rect${a}x${b}`, k) : { macro: [] };
    const t = trou(+(w - 2 * l).toFixed(6), +(h - 2 * l).toFixed(6));
    return { macro: [...odbSymbolShape(`rect${w}x${h}xr${r}`, k).macro, ...(t.macro || [`21,1,${f(t.rect[0])},${f(t.rect[1])},0,0,0`]).map((p) => p.replace(/^(\d+),1/, "$1,0"))] };
  }
  if (m = name.match(/^donut_rc([\d.]+)x([\d.]+)x([\d.]+)/)) return { macro: [`21,1,${f(N(m[1]))},${f(N(m[2]))},0,0,0`, `21,0,${f(N(m[1]) - 2 * N(m[3]))},${f(N(m[2]) - 2 * N(m[3]))},0,0,0`] };
  if (m = name.match(/^hex_l([\d.]+)x([\d.]+)x([\d.]+)$/)) {
    const w = N(m[1]) / 2, h = N(m[2]) / 2, c = N(m[3]);
    return { macro: [odbOutline([[-w + c, h], [w - c, h], [w, 0], [w - c, -h], [-w + c, -h], [-w, 0]], f)] };
  }
  if (m = name.match(/^hex_s([\d.]+)x([\d.]+)x([\d.]+)$/)) {
    const w = N(m[1]) / 2, h = N(m[2]) / 2, c = N(m[3]);
    return { macro: [odbOutline([[0, h], [w, h - c], [w, -h + c], [0, -h], [-w, -h + c], [-w, h - c]], f)] };
  }
  if (m = name.match(/^tri([\d.]+)x([\d.]+)$/)) {
    const b = N(m[1]) / 2, h = N(m[2]) / 2;
    return { macro: [odbOutline([[-b, -h], [b, -h], [0, h]], f)] };
  }
  if (m = name.match(/^el([\d.]+)x([\d.]+)$/)) {
    const a = N(m[1]) / 2, b = N(m[2]) / 2, pts = [];
    for (let i = 0; i < 36; i++) pts.push([a * Math.cos(i / 36 * 2 * Math.PI), b * Math.sin(i / 36 * 2 * Math.PI)]);
    return { macro: [odbOutline(pts, f)] };
  }
  if (m = name.match(/^thr([\d.]+)x([\d.]+)x([\d.]+)x(\d+)x([\d.]+)$/)) {
    const od = N(m[1]), id = N(m[2]), ang = parseFloat(m[3]), n = +m[4], gap = N(m[5]);
    if (n === 4) return { macro: [`7,0,0,${f(od)},${f(id)},${f(gap)},${f(ang)}`] };
    return { std: `C,${f(od)}X${f(id)}` };
  }
  if (m = name.match(/^(?:ths|s_ths|s_tho|sr_ths|rc_ths|rc_tho|o_ths)([\d.]+)x([\d.]+)/)) return { macro: [`21,1,${f(N(m[1]))},${f(N(m[1]))},0,0,0`, `21,0,${f(N(m[2]))},${f(N(m[2]))},0,0,0`] };
  if (m = name.match(/^moire/)) return { std: "C,0.001" };
  if (/^(null|hole)/.test(name)) return { skip: true };
  return null;
}
function odbOutline(pts, f) {
  const P = [...pts, pts[0]];
  return `4,1,${pts.length},` + P.map((p) => f(p[0]) + "," + f(p[1])).join(",") + ",0";
}
function odbFeaturesToGerber(parsed, ctx, invert) {
  const out = [], f = (v) => Math.round(v * 1e6);
  const XY = (x, y) => `X${f(x)}Y${f(y)}`;
  let lastNet = "";
  const setNet2 = (fi) => {
    const a = ctx.net ? ctx.net(fi) : null, key = a ? a.N + "|" + (a.P || "") : "";
    if (key === lastNet) return;
    if (lastNet) out.push("%TD*%");
    if (a) {
      out.push(`%TO.N,${a.N}*%`);
      if (a.P) out.push(`%TO.P,${a.P}*%`);
    }
    lastNet = key;
  };
  const symAp = (sym) => {
    const s = parsed.syms[sym];
    if (!s) return null;
    const key = s.name + "@" + s.unitK;
    return ctx.ap(key, () => {
      const sh = odbSymbolShape(s.name, s.unitK);
      if (/^donut_r\d/.test(s.name)) ctx.notes.anneaux.add(s.name);
      if (sh && sh.enorme) ctx.notes.enormes.add(s.name);
      if (sh) return sh;
      const u = ctx.userSym(s.name);
      if (u) return u;
      ctx.notes.unknown.add(s.name);
      return { std: "C,0.1" };
    });
  };
  parsed.feats.forEach((ft, fi) => {
    if (ft.t === "X") {
      ctx.notes.skipped++;
      return;
    }
    setNet2(fi);
    const dark = !ft.neg !== !!invert;
    if (ft.t === "L" || ft.t === "A") {
      const a = symAp(ft.sym);
      if (!a || a.skip) return;
      ctx.pol(dark, out);
      if (ft.t === "L" && a.shape?.rect) {
        ctx.trans(0, false, out);
        odbRectSweep(ft, a.shape.rect, out, XY);
        return;
      }
      ctx.trans(0, false, out);
      out.push(`D${a.d}*`);
      out.push(XY(ft.xs, ft.ys) + "D02*");
      if (ft.t === "L") out.push(XY(ft.xe, ft.ye) + "D01*");
      else out.push((ft.cw ? "G02" : "G03") + XY(ft.xe, ft.ye) + `I${f(ft.cx - ft.xs)}J${f(ft.cy - ft.ys)}D01*`, "G01*");
    } else if (ft.t === "P") {
      const a = symAp(ft.sym);
      if (!a || a.skip) return;
      ctx.pol(dark, out);
      ctx.trans(a.shape?.round ? 0 : ft.rot, a.shape?.round ? false : ft.mir, out);
      out.push(`D${a.d}*`, XY(ft.x, ft.y) + "D03*");
    } else if (ft.t === "S") {
      ctx.pol(dark, out);
      ctx.trans(0, false, out);
      odbSurface(ft, out, XY, f);
    } else if (ft.t === "T") {
      if (!ctx.font) {
        ctx.notes.text++;
        return;
      }
      ctx.pol(dark, out);
      ctx.trans(0, false, out);
      odbDrawText(ft, ctx, out, XY);
    }
  });
  if (lastNet) out.push("%TD*%");
  return out;
}
function odbRectSweep(ft, [w, h], out, XY) {
  const c = (x, y) => [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]];
  const pts = [...c(ft.xs, ft.ys), ...c(ft.xe, ft.ye)].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  for (const p of pts) {
    while (lo.length > 1 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop();
    lo.push(p);
  }
  for (const p of pts.slice().reverse()) {
    while (hi.length > 1 && cross(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop();
    hi.push(p);
  }
  const hull2 = [...lo.slice(0, -1), ...hi.slice(0, -1)];
  out.push("G36*", XY(...hull2[0]) + "D02*", ...hull2.slice(1).map((p) => XY(...p) + "D01*"), XY(...hull2[0]) + "D01*", "G37*");
}
function odbSurface(ft, out, XY, f) {
  const area2 = (segs) => {
    let a = 0, px2 = segs[0].x, py2 = segs[0].y;
    const acc = (x, y) => {
      a += px2 * y - x * py2;
      px2 = x;
      py2 = y;
    };
    for (const s of segs.slice(1)) {
      if (s.t === "A") {
        const a0 = Math.atan2(py2 - s.cy, px2 - s.cx);
        let a1 = Math.atan2(s.y - s.cy, s.x - s.cx), r = Math.hypot(px2 - s.cx, py2 - s.cy);
        let d = a1 - a0;
        if (s.cw) {
          if (d >= 0) d -= 2 * Math.PI;
        } else if (d <= 0) d += 2 * Math.PI;
        for (let i = 1; i < 8; i++) acc(s.cx + r * Math.cos(a0 + d * i / 8), s.cy + r * Math.sin(a0 + d * i / 8));
      }
      acc(s.x, s.y);
    }
    return a / 2;
  };
  const reverse = (segs) => {
    const r = [{ t: "M", x: segs[segs.length - 1].x, y: segs[segs.length - 1].y }];
    for (let i = segs.length - 1; i > 0; i--) {
      const s = segs[i], p = segs[i - 1];
      r.push(s.t === "A" ? { t: "A", x: p.x, y: p.y, cx: s.cx, cy: s.cy, cw: !s.cw } : { t: "L", x: p.x, y: p.y });
    }
    return r;
  };
  const emit = (segs, first) => {
    let px2 = segs[0].x, py2 = segs[0].y;
    out.push(XY(px2, py2) + (first ? "D02*" : "D01*"));
    for (const s of segs.slice(1)) {
      if (s.t === "A") out.push((s.cw ? "G02" : "G03") + XY(s.x, s.y) + `I${f(s.cx - px2)}J${f(s.cy - py2)}D01*`, "G01*");
      else out.push(XY(s.x, s.y) + "D01*");
      px2 = s.x;
      py2 = s.y;
    }
  };
  const groups = [];
  // ODB++ does not require a hole to follow its own island: Altium writes all
  // islands of a text string first and all holes after them. Attach each hole
  // to the smallest island that actually contains it.
  const flat = (segs) => {
    const pts = [[segs[0].x, segs[0].y]];
    let px2 = segs[0].x, py2 = segs[0].y;
    for (const s of segs.slice(1)) {
      if (s.t === "A") {
        const a0 = Math.atan2(py2 - s.cy, px2 - s.cx), r = Math.hypot(px2 - s.cx, py2 - s.cy);
        let d = Math.atan2(s.y - s.cy, s.x - s.cx) - a0;
        if (s.cw) { if (d >= 0) d -= 2 * Math.PI; } else if (d <= 0) d += 2 * Math.PI;
        for (let i = 1; i < 8; i++) pts.push([s.cx + r * Math.cos(a0 + d * i / 8), s.cy + r * Math.sin(a0 + d * i / 8)]);
      }
      pts.push([s.x, s.y]);
      px2 = s.x;
      py2 = s.y;
    }
    return pts;
  };
  const inside = (x, y, poly) => {
    let ins = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if (yi > y !== yj > y && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins;
    }
    return ins;
  };
  const pendingHoles = [];
  for (const c of ft.contours) {
    if (c.segs.length < 2) continue;
    if (!c.hole) {
      const poly = flat(c.segs);
      groups.push({ island: c.segs, holes: [], poly, area: Math.abs(area2(c.segs)) });
    } else pendingHoles.push({ segs: c.segs, after: groups.length - 1 });
  }
  for (const h of pendingHoles) {
    const hp = flat(h.segs);
    let best = null;
    for (const g of groups) {
      if (best && g.area >= best.area) continue;
      if (hp.every(([x, y]) => inside(x, y, g.poly)) || inside(hp[0][0], hp[0][1], g.poly) && hp.filter(([x, y]) => inside(x, y, g.poly)).length * 2 > hp.length) best = g;
    }
    if (!best && h.after >= 0) best = groups[h.after];
    if (best) best.holes.push(h.segs);
  }
  if (!groups.length) return;
  out.push("G36*");
  for (const g of groups) {
    const sIsl = Math.sign(area2(g.island));
    emit(g.island, true);
    const start = g.island[0];
    for (let h of g.holes) {
      if (Math.sign(area2(h)) === sIsl) h = reverse(h);
      emit(h, false);
      out.push(XY(start.x, start.y) + "D01*");
    }
  }
  out.push("G37*");
}
function odbDrawText(ft, ctx, out, XY) {
  const F = ctx.font, sx = ft.xs / F.xsize, sy = ft.ys / F.ysize, w = Math.max(0.01, ft.wf * 0.3048);
  const th = -ft.rot * Math.PI / 180, cs = Math.cos(th), sn = Math.sin(th), mx = ft.mir ? -1 : 1;
  const P = (lx, ly) => {
    const x = lx * mx, y = ly;
    return [ft.x + x * cs - y * sn, ft.y + x * sn + y * cs];
  };
  const d = ctx.ap("textpen" + w.toFixed(4), () => ({ std: `C,${w.toFixed(4)}`, round: w })).d;
  out.push(`D${d}*`);
  [...ft.str].forEach((ch, i) => {
    const g = F.chars[ch];
    if (!g) return;
    const ox = i * ft.xs + ft.xs / 2;
    for (const [x1, y1, x2, y2] of g) {
      const a = P(ox + x1 * sx, (y1 - F.base) * sy), b = P(ox + x2 * sx, (y2 - F.base) * sy);
      out.push(XY(...a) + "D02*", XY(...b) + "D01*");
    }
  });
}
function odbParseFont(text) {
  const kv = odbKV(text), chars = {};
  let cur = null, minY = Infinity;
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim();
    let m;
    if (m = l.match(/^CHAR\s(.)/)) {
      cur = chars[m[1]] = [];
      continue;
    }
    if (l === "ECHAR") {
      cur = null;
      continue;
    }
    if (cur && (m = l.match(/^LINE\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)/))) {
      const v = m.slice(1, 5).map(Number);
      cur.push(v);
      minY = Math.min(minY, v[1], v[3]);
    }
  }
  return { xsize: parseFloat(kv.XSIZE) || 0.302, ysize: parseFloat(kv.YSIZE) || 0.302, base: Number.isFinite(minY) ? Math.min(minY, -0.1) : -0.1, chars };
}
function convertOdb(entries, archiveName) {
  const root = odbRoot(entries.map((e) => e.path));
  if (root == null) return null;
  const byPath = /* @__PURE__ */ new Map();
  for (const e of entries) if (e.path.toLowerCase().startsWith(root.toLowerCase())) byPath.set(e.path.slice(root.length).toLowerCase().replace(/\.z$/, ""), e.text);
  const get = (p) => byPath.get(p.toLowerCase());
  const info = odbKV(get("misc/info") || ""), dfltUnit = (info.UNITS || "INCH").toUpperCase();
  const blocks = odbBlocks(get("matrix/matrix") || "");
  const steps = blocks.filter((b) => b._ === "STEP").map((b) => b.NAME.toLowerCase());
  const layers = blocks.filter((b) => b._ === "LAYER").map((b) => ({ row: +b.ROW, ctx: (b.CONTEXT || "").toUpperCase(), type: (b.TYPE || "").toUpperCase(), name: (b.NAME || "").toLowerCase(), pol: (b.POLARITY || "POSITIVE").toUpperCase(), start: (b.START_NAME || "").toLowerCase(), end: (b.END_NAME || "").toLowerCase() })).sort((a, b) => a.row - b.row);
  const stepScore = (s) => {
    const hdr = get(`steps/${s}/stephdr`) || "";
    let n = 0;
    for (const p of byPath.keys()) if (p.startsWith(`steps/${s}/layers/`)) n++;
    return (/STEP-REPEAT|^\s*STEP\s*=/im.test(hdr) ? -1e6 : 0) + (/^(pcb|board|edit|cad|orig)/.test(s) ? 1e3 : 0) + n;
  };
  const step = steps.length ? steps.slice().sort((a, b) => stepScore(b) - stepScore(a))[0] : [...byPath.keys()].map((p) => p.match(/^steps\/([^/]+)\//)?.[1]).find(Boolean);
  if (!step) return { files: [], warn: ["projet ODB++ sans « step » : rien à dessiner"] };
  const L2 = (n) => get(`steps/${step}/layers/${n}/features`);
  const job = (info.JOB_NAME && info.JOB_NAME !== "job" ? info.JOB_NAME : archiveName.replace(/\.(tgz|tar\.gz|tar|zip|gz)$/i, "")).replace(/[^\w.-]+/g, "_");
  const notes = { unknown: /* @__PURE__ */ new Set(), enormes: /* @__PURE__ */ new Set(), skipped: 0, text: 0, anneaux: /* @__PURE__ */ new Set() }, warn = [];
  const font = get("fonts/standard") ? odbParseFont(get("fonts/standard")) : null;
  const netOf = /* @__PURE__ */ new Map();
  const eda = get(`steps/${step}/eda/data`) || "";
  const compsBySide = { T: odbComponents(get(`steps/${step}/layers/comp_+_top/components`) || "", dfltUnit), B: odbComponents(get(`steps/${step}/layers/comp_+_bot/components`) || "", dfltUnit) };
  if (eda) {
    let lyr = [], net = null, pin = null;
    const esc = (s) => String(s).replace(/[,*%\\]/g, "_");
    for (const raw of eda.split(/\r?\n/)) {
      const t = raw.trim().split(/\s+/);
      if (!t[0]) continue;
      if (t[0] === "LYR") lyr = t.slice(1).map((s) => s.toLowerCase());
      else if (t[0] === "NET") {
        const nm = t[1] || "";
        net = /^\$NONE\$$|^\$NONE|^N\/C$/i.test(nm) ? null : esc(nm);
        pin = null;
      } else if (t[0] === "SNT") {
        pin = null;
        if (t[1] === "TOP" && net) {
          const c = compsBySide[t[2]]?.list[+t[3]], tp = c?.pins[+t[4]];
          if (c && tp != null) pin = esc(c.ref) + "," + esc(tp);
        }
      } else if (t[0] === "FID" && net && t[1] === "C") {
        const ln = lyr[+t[2]];
        if (!ln) continue;
        (netOf.get(ln) || netOf.set(ln, /* @__PURE__ */ new Map()).get(ln)).set(+t[3], { N: net, P: pin });
      }
    }
  }
  const files = [], userBlocks = /* @__PURE__ */ new Map(), building = /* @__PURE__ */ new Set();
  const makeWriter = (layerName) => {
    const aps = /* @__PURE__ */ new Map(), defs = [], macros = [];
    let next = 10, curPol = true, curT = "0|false";
    const w = {
      ap(key, mk) {
        if (aps.has(key)) return aps.get(key);
        const shape = mk();
        const d = next++;
        if (shape.block) {
          defs.push(`%ABD${d}*%`, ...shape.block, "%AB*%");
        } else if (shape.macro) {
          macros.push(`%AMM${d}*`, ...shape.macro.map((p) => p + "*"), "%");
          defs.push(`%ADD${d}M${d}*%`);
        } else if (!shape.skip) defs.push(`%ADD${d}${shape.std}*%`);
        const r = { d, shape, skip: shape.skip };
        aps.set(key, r);
        return r;
      },
      pol(dark, out) {
        if (dark !== curPol) {
          out.push(dark ? "%LPD*%" : "%LPC*%");
          curPol = dark;
        }
      },
      trans(rot, mir, out) {
        const key = (rot % 360 + 360) % 360 + "|" + !!mir;
        if (key === curT) return;
        out.push(`%LM${mir ? "X" : "N"}*%`, `%LR${(-rot).toFixed(3)}*%`);
        curT = key;
      },
      userSym(name) {
        const txt = get(`symbols/${name}/features`);
        if (!txt || building.has(name)) return null;
        if (!userBlocks.has(name)) userBlocks.set(name, odbParseFeatures(txt, dfltUnit));
        let bp = true, bt = "0|false";
        building.add(name);
        const bctx = {
          ...w.ctx,
          net: null,
          pol(dark, out) {
            if (dark !== bp) {
              out.push(dark ? "%LPD*%" : "%LPC*%");
              bp = dark;
            }
          },
          trans(rot, mir, out) {
            const key = (rot % 360 + 360) % 360 + "|" + !!mir;
            if (key === bt) return;
            out.push(`%LM${mir ? "X" : "N"}*%`, `%LR${(-rot).toFixed(3)}*%`);
            bt = key;
          }
        };
        const body = odbFeaturesToGerber(userBlocks.get(name), bctx, false);
        building.delete(name);
        if (!bp) body.push("%LPD*%");
        if (bt !== "0|false") body.push("%LMN*%", "%LR0*%");
        return { block: body };
      },
      head: () => [...macros, ...defs],
      tail: () => (curPol ? [] : ["%LPD*%"]).concat(curT !== "0|false" ? ["%LMN*%", "%LR0*%"] : [])
    };
    w.ctx = { ap: w.ap, pol: w.pol, trans: w.trans, userSym: w.userSym, font, notes, net: layerName && netOf.get(layerName) ? (fi) => netOf.get(layerName).get(fi) : null };
    return w;
  };
  const writeGerber = (lay, fileFunction, ext, extra = "") => {
    const txt = L2(lay.name);
    if (txt == null) return false;
    const parsed = odbParseFeatures(txt, dfltUnit);
    const w = makeWriter(lay.name), neg = lay.pol === "NEGATIVE";
    const pre = [];
    if (neg && boardBox) {
      pre.push(
        "G36*",
        `X${Math.round(boardBox[0] * 1e6)}Y${Math.round(boardBox[1] * 1e6)}D02*`,
        `X${Math.round(boardBox[2] * 1e6)}Y${Math.round(boardBox[1] * 1e6)}D01*`,
        `X${Math.round(boardBox[2] * 1e6)}Y${Math.round(boardBox[3] * 1e6)}D01*`,
        `X${Math.round(boardBox[0] * 1e6)}Y${Math.round(boardBox[3] * 1e6)}D01*`,
        "G37*"
      );
    }
    const body = odbFeaturesToGerber(parsed, w.ctx, neg);
    const text = [
      `G04 ${job} ${lay.name} \u2014 converted from ODB++ (${info.ODB_SOURCE || info.SAVE_APP || "unknown source"})*`,
      `%TF.GenerationSoftware,Gerber3DViewer,ODB++ import*%`,
      `%TF.FileFunction,${fileFunction}*%`,
      "%FSLAX46Y46*%",
      "%MOMM*%",
      "%LPD*%",
      "G75*",
      "G01*",
      ...w.head(),
      ...pre,
      ...body,
      ...w.tail(),
      "M02*"
    ].join("\n") + "\n";
    files.push({ name: `${job}-${lay.name}.${ext}`, text, legacy: "from ODB++" + extra });
    return true;
  };
  let boardBox = null;
  const prof = get(`steps/${step}/profile`);
  if (prof) {
    const p = odbParseFeatures(prof, dfltUnit), out = [], f = (v) => Math.round(v * 1e6);
    let bb = [Infinity, Infinity, -Infinity, -Infinity];
    for (const s of p.feats.filter((x) => x.t === "S")) for (const c of s.contours) {
      let px2 = c.segs[0].x, py2 = c.segs[0].y;
      out.push(`X${f(px2)}Y${f(py2)}D02*`);
      for (const g of c.segs) {
        bb = [Math.min(bb[0], g.x), Math.min(bb[1], g.y), Math.max(bb[2], g.x), Math.max(bb[3], g.y)];
        if (g.t === "M") continue;
        if (g.t === "A") {
          const r = Math.hypot(px2 - g.cx, py2 - g.cy);
          bb = [Math.min(bb[0], g.cx - r), Math.min(bb[1], g.cy - r), Math.max(bb[2], g.cx + r), Math.max(bb[3], g.cy + r)];
          out.push((g.cw ? "G02" : "G03") + `X${f(g.x)}Y${f(g.y)}I${f(g.cx - px2)}J${f(g.cy - py2)}D01*`, "G01*");
        } else out.push(`X${f(g.x)}Y${f(g.y)}D01*`);
        px2 = g.x;
        py2 = g.y;
      }
    }
    if (out.length) {
      boardBox = bb;
      files.push({ name: `${job}-profile.GKO`, legacy: "board outline from the ODB++ profile", text: [`G04 ${job} profile from ODB++*`, "%TF.FileFunction,Profile,NP*%", "%FSLAX46Y46*%", "%MOMM*%", "G75*", "G01*", "%ADD10C,0.100000*%", "D10*", ...out, "M02*"].join("\n") + "\n" });
    }
  }
  const board2 = layers.filter((l) => l.ctx === "BOARD");
  const cu = board2.filter((l) => /^(SIGNAL|POWER_GROUND|MIXED)$/.test(l.type));
  const topRow = cu[0]?.row ?? 0, botRow = cu[cu.length - 1]?.row ?? 1e9;
  const side = (l) => l.row <= topRow ? "Top" : l.row >= botRow ? "Bot" : null;
  const used = /* @__PURE__ */ new Set(), docSilk = [];
  cu.forEach((l, i) => {
    const n = i + 1, top = i === 0, bot = i === cu.length - 1 && cu.length > 1;
    if (writeGerber(l, `Copper,L${n},${top ? "Top" : bot ? "Bot" : "Inr"}${l.pol === "NEGATIVE" ? ",Plane" : ""}`, top ? "GTL" : bot ? "GBL" : "G" + i, l.pol === "NEGATIVE" ? " (negative plane layer)" : "")) used.add(l);
  });
  for (const l of board2) {
    const s = side(l);
    if (!s) continue;
    const T = s === "Top";
    if (l.type === "SOLDER_MASK" && writeGerber(l, `Soldermask,${s}`, T ? "GTS" : "GBS")) used.add(l);
    if (l.type === "SILK_SCREEN" && writeGerber(l, `Legend,${s}`, T ? "GTO" : "GBO")) used.add(l);
    if (l.type === "SOLDER_PASTE" && writeGerber(l, `Paste,${s}`, T ? "GTP" : "GBP")) used.add(l);
  }
  for (const sd of ["Top", "Bot"]) {
    if (board2.some((l2) => l2.type === "SILK_SCREEN" && side(l2) === sd)) continue;
    const re = sd === "Top" ? /^(?!.*bot).*(top.?(overlay|silk|legend|lgd)|(overlay|silk|legend|lgd).?top)/ : /^(?!.*top).*(bot(tom)?.?(overlay|silk|legend|lgd)|(overlay|silk|legend|lgd).?bot)/;
    const l = layers.find((x) => x.ctx !== "BOARD" && re.test(x.name) && L2(x.name));
    if (l && writeGerber(l, `Legend,${sd}`, sd === "Top" ? "GTO" : "GBO", " (document layer used as silkscreen)")) {
      used.add(l);
      docSilk.push(l.name.toUpperCase());
    }
  }
  const holes = /* @__PURE__ */ new Map();       // « P|1|4 » : métallisé, de L1 à L4
  for (const l of board2.filter((x) => x.type === "DRILL")) {
    const txt = L2(l.name);
    if (txt == null) continue;
    used.add(l);
    const p = odbParseFeatures(txt, dfltUnit), nonPlatedLayer = /non.?plated|npth|unplated/.test(l.name);
    const rang = (n, defaut) => cu.findIndex((c) => c.name === n) + 1 || defaut;
    const portee = [rang(l.start, 1), rang(l.end, cu.length)].sort((a, b) => a - b).join("|");
    for (const ft of p.feats) {
      const s = p.syms[ft.sym];
      if (!s) continue;
      const m = s.name.match(/^r([\d.]+)$/), o = s.name.match(/^oval([\d.]+)x([\d.]+)$/);
      if (!m && !o) continue;
      const [w, h2] = (m ? [m[1], m[1]] : [o[1], o[2]]).map((v) => parseFloat(v) * s.unitK), d = Math.min(w, h2), drillAttr = ft.attrs[".drill"];
      const np = nonPlatedLayer || drillAttr === "1" || /non/i.test(String(drillAttr));
      const h = ft.t === "L" ? { x: ft.xs, y: ft.ys, x2: ft.xe, y2: ft.ye, d } : ft.t === "P" ? { x: ft.x, y: ft.y, d } : null;
      if (h && o && ft.t === "P") {             // un trou oblong : ses deux bouts ; l'angle tourne dans le sens horaire
        const a = -ft.rot * Math.PI / 180 + (h2 > w ? Math.PI / 2 : 0), l2 = Math.abs(w - h2) / 2, dx = l2 * Math.cos(a), dy = l2 * Math.sin(a);
        Object.assign(h, { x: ft.x - dx, y: ft.y - dy, x2: ft.x + dx, y2: ft.y + dy });
      }
      const cle = (np ? "N|" : "P|") + portee;
      if (h) (holes.get(cle) || holes.set(cle, []).get(cle)).push(h);
    }
  }
  for (const [cle, hs] of holes) {
    const [k, de, a] = cle.split("|"), sfx = k === "N" ? "NPTH" : "PTH";
    const sizes = [...new Set(hs.map((h) => h.d.toFixed(3)))].sort((a, b) => a - b);
    const out = ["M48", `; ${sfx} drill from ODB++ ${job}`, `; TF.FileFunction,${k === "N" ? "NonPlated" : "Plated"},${de},${a}`, "METRIC,TZ", ...sizes.map((s, i) => `T${String(i + 1).padStart(2, "0")}C${s}`), "%", "G90", "G05"];
    sizes.forEach((s, i) => {
      out.push(`T${String(i + 1).padStart(2, "0")}`);
      for (const h of hs.filter((h2) => h2.d.toFixed(3) === s)) out.push(h.x2 == null ? `X${h.x.toFixed(4)}Y${h.y.toFixed(4)}` : `X${h.x.toFixed(4)}Y${h.y.toFixed(4)}G85X${h.x2.toFixed(4)}Y${h.y2.toFixed(4)}`);
    });
    out.push("M30");
    files.push({ name: `${job}-${sfx}-L${de}-L${a}.DRL`, text: out.join("\n") + "\n", legacy: "from ODB++" + (sfx === "NPTH" ? " (non-plated)" : "") });
  }
  const pkgs = odbPackages(eda, dfltUnit);
  const rows = [];
  let skippedComps = 0;
  for (const [sd, set] of Object.entries(compsBySide)) for (const c of set.list) {
    if (/^UNNAMED\d*$/i.test(c.ref) || c.mount === "other" && c.pins.length <= 1) {
      skippedComps++;
      continue;
    }
    const pk = pkgs[c.pkg] || {}, val = c.props.VALUE || c.props.Value || c.props.COMMENT || c.props.Comment || c.part;
    const q = (v) => '"' + String(v ?? "").replace(/"/g, "'") + '"';
    rows.push([
      q(c.ref),
      c.x.toFixed(4),
      c.y.toFixed(4),
      sd === "B" ? "Bottom" : "Top",
      (-c.rot % 360 + 360) % 360,
      q(val),
      q(pk.name || c.part),
      pk.w ? pk.w.toFixed(3) : "",
      pk.h ? pk.h.toFixed(3) : "",
      c.height > 0 ? c.height.toFixed(3) : ""
    ].join(","));
  }
  if (rows.length) files.push({ name: `${job}-pick-place.csv`, legacy: "components from ODB++", text: ["# Units: mm", "Designator,Mid X,Mid Y,Layer,Rotation,Comment,Footprint,Length,Width,Height", ...rows].join("\n") + "\n" });
  const notDrawn = layers.filter((l) => !used.has(l) && l.type !== "COMPONENT" && l.type !== "DIELECTRIC" && L2(l.name) != null);
  if (notDrawn.length) files.push({ name: `${job} (${notDrawn.length} ODB++ layers not drawn)`, ignore: true, hint: "couches de documentation non dessinées : " + notDrawn.map((l) => l.name.toUpperCase()).join(", ") });
  if (notes.unknown.size) warn.push("symboles inconnus dessinés en points de 0,1 mm : " + [...notes.unknown].slice(0, 5).join(", "));
  if (notes.enormes.size) warn.push("traits ou pastilles de plus d'un mètre, laissés de côté : " + [...notes.enormes].slice(0, 5).join(", "));
  if (notes.text) warn.push(`${notes.text} texte(s) non dessiné(s) (police absente)`);
  if (notes.skipped) warn.push(`${notes.skipped} code(s)-barres ou enregistrement(s) illisible(s) ignoré(s)`);
  /* KiCad jusqu'à 10.0.5 : le trou d'un cercle est trop grand d'une demi-largeur de trait (corrigé dans la
     branche 10.0). Dessiné tel qu'écrit, puisque c'est ce qui se fabriquerait ; la comparaison le sait */
  const v = (info.SAVE_APP || "").match(/^KiCad EDA (\d+)\.(\d+)\.(\d+)/);
  const kicad = !!v && notes.anneaux.size > 0 && (+v[1] < 10 || +v[1] === 10 && +v[2] === 0 && +v[3] <= 5);
  if (kicad) warn.push("KiCad " + v[1] + "." + v[2] + "." + v[3] + " écrit les cercles en ODB++ avec un trait trop fin d'un quart : dessinés tels qu'écrits");
  return { files, warn, kicad };
}
function odbComponents(text, dfltUnit) {
  const k = odbUnitScale(text, dfltUnit), list = [], attrNames = [], attrTexts = [];
  let cur = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line[0] === "#") continue;
    const semi = line.indexOf(";"), body = semi >= 0 ? line.slice(0, semi).trim() : line, attrS = semi >= 0 ? line.slice(semi + 1) : "";
    const t = body.split(/\s+/);
    if (t[0][0] === "@") {
      attrNames[+t[0].slice(1)] = t[1];
      continue;
    }
    if (t[0][0] === "&") {
      attrTexts[+t[0].slice(1)] = body.slice(t[0].length).trim();
      continue;
    }
    if (t[0] === "CMP") {
      const attrs = {};
      for (const kv of attrS.split(",")) {
        const [a, v] = kv.split("=");
        if (/^\d+$/.test(a)) attrs[attrNames[+a] || a] = v ?? true;
      }
      const mt = attrs[".comp_mount_type"];
      cur = {
        pkg: +t[1],
        x: parseFloat(t[2]) * k,
        y: parseFloat(t[3]) * k,
        rot: parseFloat(t[4]) || 0,
        mirror: t[5] === "M",
        ref: t[6],
        part: t[7] || "",
        props: {},
        pins: [],
        mount: mt === "0" ? "other" : mt === "1" ? "smt" : mt === "2" ? "tht" : mt ? "other2" : "",
        height: parseFloat(attrs[".comp_height"]) * k || 0
      };
      list.push(cur);
    } else if (t[0] === "PRP" && cur) {
      const m = body.match(/^PRP\s+(\S+)\s+'(.*)'/);
      if (m) cur.props[m[1]] = m[2];
    } else if (t[0] === "TOP" && cur) cur.pins.push(t[t.length - 1]);
  }
  return { list };
}
function odbPackages(eda, dfltUnit) {
  const k = odbUnitScale(eda, dfltUnit), pk = [];
  let cur = null, inPin = false;
  for (const raw of eda.split(/\r?\n/)) {
    const t = raw.trim().replace(/;.*$/, "").split(/\s+/);
    if (!t[0]) continue;
    if (t[0] === "PKG") {
      cur = { name: t[1], bb: [t[3], t[4], t[5], t[6]].map((v) => parseFloat(v) * k), ol: null };
      pk.push(cur);
      inPin = false;
      continue;
    }
    if (!cur) continue;
    if (t[0] === "PIN") {
      inPin = true;
      continue;
    }
    if (inPin || cur.ol) continue;
    if (t[0] === "RC") {
      const [x, y, w, h] = t.slice(1, 5).map((v) => parseFloat(v) * k);
      cur.ol = [w, h];
    } else if (t[0] === "CR") {
      const r = parseFloat(t[3]) * k;
      cur.ol = [2 * r, 2 * r];
    } else if (t[0] === "SQ") {
      const s = parseFloat(t[3]) * k * 2;
      cur.ol = [s, s];
    } else if (t[0] === "OB" || t[0] === "OS") {
      cur._pts || (cur._pts = []);
      cur._pts.push([parseFloat(t[1]) * k, parseFloat(t[2]) * k]);
    } else if (t[0] === "OE" && cur._pts) {
      const xs = cur._pts.map((p) => p[0]), ys = cur._pts.map((p) => p[1]);
      cur.ol = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
    }
  }
  return pk.map((p) => {
    const [w, h] = p.ol || [p.bb[2] - p.bb[0], p.bb[3] - p.bb[1]];
    return { name: p.name, w: w > 0 ? w : 0, h: h > 0 ? h : 0 };
  });
}
return { parseGerber, parseExcellon, parsePnP, fitComps, pkgSize, detectType, apSize, opScale, opsBounds, arcPoints,
         outlineSegments, polyArea, pip, gerberDrillNP, odbUntar, odbText, odbRoot, convertOdb };
})();
