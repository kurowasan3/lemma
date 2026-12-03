// 立体の切断（S2a）の描く物の一覧（S2a 実装計画 v3 §9）。DOM・canvas を使わない。描く順と線の種類だけを決め、描くのは render.js（工程3）。
//   buildDisplayList(solid, sec, w) → { ok:true, list:[{ layer, kind, key, style, … }], faces } または { ok:false, code }
//   solid：geom.js の validate で作った立体、sec：geom.js の section の結果、w：画面の奥向きの視線（float の3成分）
// 層（奥から順。§9.1）：2 隠れた辺（破線）・3 断面の塗り・4 破線の輪郭と見えない点の印・6 見える辺（実線）・7 実線の輪郭と見える点の印・8 頂点の名前
//   0（消去）・1（裏の面の塗り・平面そのもの。A6）・5（手前の面の塗り）は予約で、S2a では出さない
// 面の向き（§9.3）：前面 n_f·w < 0、背面 > 0、真横 = 0（geom.js の dotSign で厳密に）
// 辺の線の種類（隣り合う2面の組）：前面を含む → 実線、背面と背面・背面と真横 → 破線、真横と真横 → 描かない（承認 A5、style 'none'）
// 種類 B の輪郭（元の辺と一致）は、元の辺の規則で層4か7に入れ、同じ辺を層2・6には入れない（二重に描かない。§9.2）
import { dotSign, DOMAIN } from './geom.js';
export const FILE_VERSION = '0.47.0';

export const LAYER = Object.freeze({ AXIS: 1, HIDDEN_EDGE: 2, FILL: 3, DASHED: 4, VISIBLE_EDGE: 6, SOLID: 7, LABEL: 8 });

// 面の向き：'front' | 'back' | 'side'。視線が定義域の外なら null（dotSign が console.error を出す）
export function faceSides(solid, w) {
  const out = [];
  for (const nf of solid.normals) {
    const s = dotSign(nf, w);
    if (s === null) return null;
    out.push(s < 0 ? 'front' : s > 0 ? 'back' : 'side');
  }
  return out;
}
// 隣り合う2面の向きから辺の線の種類：'solid' | 'dashed' | 'none'
export function edgeStyle(a, b) {
  if (a === 'front' || b === 'front') return 'solid';
  if (a === 'side' && b === 'side') return 'none';
  return 'dashed';
}

// 座標軸（補助の線。座標平面の拡張）：層1 に、立体の外の部分だけ。隠れた線の判定はしない（承認済み）。
//   軸 c の直線 t·e_c と立体（凸）の共通部分 [t0, t1] は、各面の N·x ≤ h（N は外向きの整数の法線、h = N·頂点）から N_c·t ≤ h で決まる。
//   その外側 [tmin, t0]・[t1, tmax] を描く（立方体では軸の中の部分が辺 AB・AD・AE と重なるので、二重に描かない）
export function axisSpans(solid) {
  const V = solid.V, ext = Math.max(...[0, 1, 2].map(c => Math.max(...V.map(p => p[c])) - Math.min(...V.map(p => p[c])))) || 1;
  return [0, 1, 2].map(c => {
    let t0 = -Infinity, t1 = Infinity;
    solid.F.forEach((f, fi) => {
      const N = solid.normals[fi], h = dot3(N, V[f[0]]), a = N[c];
      if (a > 0) t1 = Math.min(t1, h / a);
      else if (a < 0) t0 = Math.max(t0, h / a);
      else if (h < 0) { t0 = Infinity; t1 = -Infinity; }   // 0 ≤ h が成り立たない：軸は立体を通らない
    });
    const vmax = Math.max(0, ...V.map(p => p[c])), vmin = Math.min(0, ...V.map(p => p[c]));
    const tmin = Math.min(vmin, t0 > t1 ? 0 : t0) - 0.35 * ext, tmax = Math.max(vmax, t0 > t1 ? 0 : t1) + 0.45 * ext;
    const spans = t0 > t1 ? [[tmin, tmax]] : [[tmin, t0], [t1, tmax]].filter(([a, b]) => b > a);
    return { axis: c, spans, tip: tmax };
  });
}
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function buildDisplayList(solid, sec, w, opts = {}) {
  const faces = faceSides(solid, w);
  if (!faces) return { ok: false, code: 'E_VIEW_DOMAIN' };
  const list = [], usedEdges = new Set();
  const styleOfEdge = (a, b) => { const e = solid.edges[solid.edgeIndex.get(`${a}-${b}`)]; return edgeStyle(faces[e.faces[0]], faces[e.faces[1]]); };
  const outlineLayer = (style) => (style === 'solid' ? LAYER.SOLID : LAYER.DASHED);
  const st = sec.state;
  if (st === 'polygon' || st === 'segment' || st === 'face') {
    for (const sg of sec.segs) {
      if (sg.type === 'B') {
        const [a, b] = sg.edge;
        usedEdges.add(`${a}-${b}`);
        const style = styleOfEdge(a, b);
        list.push({ layer: outlineLayer(style), kind: 'outline', type: 'B', key: `${a}-${b}`, ids: sg.ids.slice(), style });
      } else {
        const style = faces[sg.faces[0]] === 'front' ? 'solid' : 'dashed';   // 背面・真横の面の弦は遮られる（§9.3）
        list.push({ layer: outlineLayer(style), kind: 'outline', type: 'A', key: sg.ids.join('|'), ids: sg.ids.slice(), face: sg.faces[0], style });
      }
    }
    if (st === 'polygon' || st === 'face') list.push({ layer: LAYER.FILL, kind: 'fill', key: st === 'face' ? `face:${sec.face}` : 'polygon', ids: sec.ids.slice(), style: 'fill' });
  } else if (st === 'point') {
    const v = Number(sec.ids[0].slice(2));
    const vis = solid.F.some((f, fi) => f.includes(v) && faces[fi] === 'front');
    list.push({ layer: vis ? LAYER.SOLID : LAYER.DASHED, kind: 'marker', key: `v:${v}`, style: vis ? 'filled' : 'hollow' });
  }
  // empty・undetermined：断面の物は描かない（undetermined は不正な多角形を描かない。§10.1）
  for (const e of solid.edges) {
    const k = `${e.a}-${e.b}`;
    if (usedEdges.has(k)) continue;
    const style = edgeStyle(faces[e.faces[0]], faces[e.faces[1]]);
    list.push({ layer: style === 'solid' ? LAYER.VISIBLE_EDGE : LAYER.HIDDEN_EDGE, kind: 'edge', key: k, style });
  }
  for (let i = 0; i < solid.V.length; i++) list.push({ layer: LAYER.LABEL, kind: 'label', key: `v:${i}`, style: 'text' });
  if (opts.axes) {
    for (const a of axisSpans(solid)) list.push({ layer: LAYER.AXIS, kind: 'axis', key: 'xyz'[a.axis], axis: a.axis, spans: a.spans.map(x => x.slice()), tip: a.tip, style: 'aux' });
    list.push({ layer: LAYER.LABEL, kind: 'origin', key: 'O', style: 'text' });
  }
  // 層の順（同じ層の中は種類・鍵の順で決まった並びに）
  const kindOrder = { axis: 0, fill: 0, edge: 1, outline: 2, marker: 3, label: 4, origin: 5 };
  list.sort((x, y) => x.layer - y.layer || kindOrder[x.kind] - kindOrder[y.kind] || (x.key < y.key ? -1 : x.key > y.key ? 1 : 0));
  return { ok: true, list, faces };
}

// 不変条件（§9.2）を調べる：違反の一覧（空なら守られている）。テストと開発時の確認に使う
export function checkInvariants(solid, sec, res) {
  const bad = [];
  if (!res.ok) return [`一覧を作れない：${res.code}`];
  const L = res.list;
  // (3) 層の番号が奥から順
  for (let i = 1; i < L.length; i++) if (L[i].layer < L[i - 1].layer) bad.push(`層の順：${L[i - 1].layer} の後に ${L[i].layer}`);
  // (2) 同じ（種類, 鍵）が2回出ない
  const seen = new Set();
  for (const x of L) { const k = `${x.kind}:${x.type || ''}:${x.key}`; if (seen.has(k)) bad.push(`重複：${k}`); seen.add(k); }
  // (1) 立体の各辺は「元の辺」か「種類 B の輪郭」のどちらか一方としてちょうど1回
  for (const e of solid.edges) {
    const k = `${e.a}-${e.b}`;
    const n = L.filter(x => (x.kind === 'edge' && x.key === k) || (x.kind === 'outline' && x.type === 'B' && x.key === k)).length;
    if (n !== 1) bad.push(`辺 ${k} が ${n} 回`);
  }
  // 層と線の種類の対応
  for (const x of L) {
    if (x.kind === 'edge' && !((x.style === 'solid' && x.layer === LAYER.VISIBLE_EDGE) || (x.style !== 'solid' && x.layer === LAYER.HIDDEN_EDGE))) bad.push(`辺の層：${x.key}`);
    if (x.kind === 'outline' && !((x.style === 'solid' && x.layer === LAYER.SOLID) || (x.style !== 'solid' && x.layer === LAYER.DASHED))) bad.push(`輪郭の層：${x.key}`);
  }
  // 断面の種類ごとの物
  const fills = L.filter(x => x.kind === 'fill').length, outs = L.filter(x => x.kind === 'outline').length, marks = L.filter(x => x.kind === 'marker').length;
  const st = sec.state;
  const want = { polygon: [1, sec.vertexCount, 0], face: [1, sec.vertexCount, 0], segment: [0, 1, 0], point: [0, 0, 1], empty: [0, 0, 0], undetermined: [0, 0, 0] }[st];
  if (!want || fills !== want[0] || outs !== want[1] || marks !== want[2]) bad.push(`${st}：塗り ${fills}・輪郭 ${outs}・点の印 ${marks}`);
  if (L.filter(x => x.kind === 'label').length !== solid.V.length) bad.push('頂点の名前の数');
  // 座標軸：0 本か 3 本、層1 だけ、原点の名前は軸があるときだけ1つ。描く区間は立体の外（区間の中ほどの点が、ある面の外側にある）
  const ax = L.filter(x => x.kind === 'axis'), og = L.filter(x => x.kind === 'origin').length;
  if (!(ax.length === 0 || ax.length === 3) || og !== (ax.length ? 1 : 0)) bad.push(`座標軸 ${ax.length} 本・原点 ${og}`);
  for (const a of ax) {
    if (a.layer !== LAYER.AXIS) bad.push(`座標軸の層：${a.key}`);
    for (const [t0, t1] of a.spans) {
      const p = [0, 0, 0]; p[a.axis] = (t0 + t1) / 2;
      if (!solid.F.some((f, fi) => dot3(solid.normals[fi], p) > dot3(solid.normals[fi], solid.V[f[0]]))) bad.push(`座標軸 ${a.key} の区間 [${t0}, ${t1}] が立体の中`);
    }
  }
  return bad;
}

// ---------------------------------------------------------------------------
// 視点（承認 A4）：角度は 2⁻²⁰ ラジアン刻み、仰ぎ角（pitch）は ±89°。
//   yaw：鉛直の軸まわり、pitch：正で上から見下ろす。平行投影：画面の x = p·u、y = p·v（上向き）、w は画面の奥向き（u・v・w は正規直交）
//   w の成分のうち |w_c| < 2⁻²⁴ は 0 にする（dotSign の定義域：0 または 2⁻²⁴ 以上）。
//   〔制約〕刻みの角度は π/2 の倍数にちょうどは来ないので、cos の値は 0 にならず 2⁻²⁴ より小さくなることがある。その成分は 0 として扱う（真横の面）
export const ANGLE_STEP = 2 ** -20;
export const quantize = (a) => Math.round(a / ANGLE_STEP) * ANGLE_STEP;
export const PITCH_MAX = quantize(89 * Math.PI / 180);
const TWO_PI_Q = quantize(2 * Math.PI);
// yaw を [−π, π) 付近に戻す（刻みの整数のまま引くので、刻みの格子から外れない）
export function wrapYaw(y) {
  let q = quantize(y);
  while (q >= Math.PI) q -= TWO_PI_Q;
  while (q < -Math.PI) q += TWO_PI_Q;
  return q;
}
export function viewBasis(yaw, pitch) {
  const y = wrapYaw(yaw), p = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, quantize(pitch)));
  const sy = Math.sin(y), cy = Math.cos(y), sp = Math.sin(p), cp = Math.cos(p);
  const raw = [-sy * cp, cy * cp, -sp];
  const w = raw.map(x => (Math.abs(x) < DOMAIN.WMIN ? 0 : x));
  return { yaw: y, pitch: p, u: [cy, sy, 0], v: [-sy * sp, cy * sp, cp], w, raw };
}
// 向き n（長さは問わない）の平面を正面から見る視点：w = −n/|n|（n の側から見る）。pitch は ±89° に収める
export function faceOnView(n) {
  const L = Math.hypot(n[0], n[1], n[2]);
  const x = n[0] / L, y = n[1] / L, z = n[2] / L;
  const pitch = Math.asin(Math.max(-1, Math.min(1, z)));
  const yaw = Math.abs(x) < 1e-12 && Math.abs(y) < 1e-12 ? 0 : Math.atan2(x, -y);
  return { yaw: wrapYaw(yaw), pitch: Math.max(-PITCH_MAX, Math.min(PITCH_MAX, quantize(pitch))) };
}
