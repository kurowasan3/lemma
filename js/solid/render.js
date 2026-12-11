// 空間の断面の3次元の図。判定はしない（境界の線は ineq.js の contours が出したもの）。
//   drawIneqScene(ctx, data, proj, theme)
//     proj：{ u, v（画面の横・縦の向き）, c:[x,y,z]（画面の中心に来る点）, scale（1 あたりの CSS px）, width, height（CSS px）, dpr }
//     theme：{ text, text3, primary, primarySoft, bg, font }（CSS の変数の値。明るい・暗いの両方に従う）
//   大きさが 0 の canvas には何もしない（隠れている間・配置の前）
export const FILE_VERSION = '0.70.10';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// CSS の変数から色を読む（描くたびに読むので、明るい・暗いの切り替えにそのまま従う）
export function themeFrom(el) {
  const cs = getComputedStyle(el);
  const g = (n, fb) => cs.getPropertyValue(n).trim() || fb;
  return { text: g('--text', '#23344a'), text3: g('--text-3', '#5d6e83'), primary: g('--primary', '#1c6eca'), primarySoft: g('--primary-soft', '#ebf3fe'), bg: g('--surface', '#ffffff'), font: g('--sans', 'sans-serif') };
}

// 3次元の点 → canvas の CSS px
export function projector(proj) {
  const { u, v, c, scale, width, height } = proj;
  return (p) => {
    const q = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
    return [width / 2 + scale * dot(q, u), height / 2 - scale * dot(q, v)];
  };
}

// 外接する箱（薄い破線）と座標軸（原点を通り、箱より少し長く。axes が false なら描かない）
function boxAndAxes(ctx, P, bb, axes, theme) {
  ctx.save(); ctx.strokeStyle = theme.text3; ctx.globalAlpha = 0.4; ctx.lineWidth = 1; ctx.setLineDash([3, 4]);
  const corner = (i, j, k) => P([bb[0][i], bb[1][j], bb[2][k]]);
  for (const [a, b] of [[[0, 0, 0], [1, 0, 0]], [[0, 1, 0], [1, 1, 0]], [[0, 0, 1], [1, 0, 1]], [[0, 1, 1], [1, 1, 1]], [[0, 0, 0], [0, 1, 0]], [[1, 0, 0], [1, 1, 0]], [[0, 0, 1], [0, 1, 1]], [[1, 0, 1], [1, 1, 1]], [[0, 0, 0], [0, 0, 1]], [[1, 0, 0], [1, 0, 1]], [[0, 1, 0], [0, 1, 1]], [[1, 1, 0], [1, 1, 1]]]) {
    const A = corner(...a), B = corner(...b); ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
  }
  ctx.restore();
  if (axes !== false) {
    ctx.save(); ctx.strokeStyle = theme.text3; ctx.fillStyle = theme.text3; ctx.lineWidth = 1.2;
    const ext = Math.max(...bb.map(([a, b]) => b - a));
    for (let k = 0; k < 3; k++) {
      const a = [0, 0, 0], b = [0, 0, 0]; a[k] = Math.min(0, bb[k][0]) - 0.15 * ext; b[k] = Math.max(0, bb[k][1]) + 0.25 * ext;
      const A = P(a), B = P(b); ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
      ctx.font = `italic 600 15px ${theme.font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 4; ctx.strokeStyle = theme.bg; ctx.strokeText('xyz'[k], B[0] + 8, B[1] - 8); ctx.fillText('xyz'[k], B[0] + 8, B[1] - 8);
      ctx.strokeStyle = theme.text3; ctx.lineWidth = 1.2;
    }
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------------------------
// 不等式で表す立体：囲む箱（薄い破線）・座標軸（axes が false なら描かない）・いくつかの t の断面の境界（今の t から遠いほど薄く）・
//   今の断面（塗りと線）。隠れた線の判定はしない（境界の線を重ねるだけ）
//   data：{ c（軸）, bb:[[x0,x1],[y0,y1],[z0,z1]], slices:[{ t, loops }], cur:{ t, loops }, tRange:[t0,t1], axes }
//     E（v0.57.0・斜めの平面）：[U, V, n̂]。あれば slices・cur の (u, v) と t は斜めの座標（c は使わない）。bb は元の座標の箱
export function drawIneqScene(ctx, data, proj, theme) {
  const cv = ctx.canvas;
  if (!cv || !cv.width || !cv.height || !(proj.width > 0) || !(proj.height > 0)) return false;
  const P = projector(proj);
  const dpr = proj.dpr || 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const { c, bb } = data, PA = [[1, 2], [0, 2], [0, 1]], [ui, vi] = PA[c];
  // 斜めの平面（v0.57.0）：data.E = [U, V, n̂]（tiltSolid の座標）があれば、(u, v, t) を元の座標 U·u + V·v + n̂·t へ
  const E = data.E || null;
  const P3 = E ? (u, v, t) => P([0, 1, 2].map(k => E[0][k] * u + E[1][k] * v + E[2][k] * t))
    : (u, v, t) => { const q = [0, 0, 0]; q[c] = t; q[ui] = u; q[vi] = v; return P(q); };
  boxAndAxes(ctx, P, bb, data.axes, theme);
  // いくつかの t の断面の境界（今の t から遠いほど薄く）
  const span = Math.max(1e-9, data.tRange[1] - data.tRange[0]);
  ctx.save(); ctx.strokeStyle = theme.text; ctx.lineWidth = 1;
  for (const s of data.slices) {
    ctx.globalAlpha = 0.15 + 0.5 * Math.max(0, 1 - Math.abs(s.t - data.cur.t) / span);
    ctx.beginPath(); for (const l of s.loops) l.forEach(([u, v], i) => { const q = P3(u, v, s.t); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.stroke();
  }
  ctx.restore();
  // 今の断面
  const cur = data.cur, closed = cur.loops.filter(l => l.length > 2 && l[0][0] === l[l.length - 1][0] && l[0][1] === l[l.length - 1][1]);
  ctx.save();
  if (closed.length) {
    ctx.beginPath(); for (const l of closed) l.forEach(([u, v], i) => { const q = P3(u, v, cur.t); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
    ctx.globalAlpha = 0.85; ctx.fillStyle = theme.primarySoft; ctx.fill('evenodd'); ctx.globalAlpha = 1;
  }
  ctx.strokeStyle = theme.primary; ctx.lineWidth = 2.4;
  for (const l of cur.loops) { ctx.beginPath(); l.forEach(([u, v], i) => { const q = P3(u, v, cur.t); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.stroke(); }
  ctx.restore();
  return true;
}

// ---------------------------------------------------------------------------------------------
// 曲面 z = F(x, y)（v0.58.0・P4d-1）：面（格子の四角形を奥から順に塗る。隠れた面の判定は画家のアルゴリズム）・今の平面（薄い塗り）・
//   切り口の曲線（太い線）・最小と最大の点。z = k の平面では等高線を高さ k に描く
//   data：{ mesh:{ N, x0, y0, hx, hy, z }（D の外は NaN）, bb:[[x0,x1],[y0,y1],[z0,z1]]（箱。面の z はこの中に収める）, c（0 x・1 y・2 z）, t,
//     curve:[[[x, y, z]…]…], segs:[[x1, y1, x2, y2]…]（c = 2 のとき）, marks:[[x, y, z]…], axes }
//   proj に w（画面の奥向き）が要る
export function drawSurfaceScene(ctx, data, proj, theme) {
  const cv = ctx.canvas;
  if (!cv || !cv.width || !cv.height || !(proj.width > 0) || !(proj.height > 0)) return false;
  const P = projector(proj), dpr = proj.dpr || 1, w = proj.w || [0, 0, 1];
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const { bb, mesh: M } = data, [z0, z1] = bb[2];
  boxAndAxes(ctx, P, bb, data.axes, theme);
  // 面：z を箱の中に収め、四角形を奥から順に（明るさは法線と光の向き。色は primary の濃さ）
  const quads = [];
  if (M) {
    const n1 = M.N + 1, cl = (z) => Math.max(z0, Math.min(z1, z));
    for (let j = 0; j < M.N; j++) for (let i = 0; i < M.N; i++) {
      const id = j * n1 + i, zs = [M.z[id], M.z[id + 1], M.z[id + n1 + 1], M.z[id + n1]];
      if (!zs.every(Number.isFinite)) continue;
      if (zs.every(z => z > z1) || zs.every(z => z < z0)) continue;
      const x = M.x0 + i * M.hx, y = M.y0 + j * M.hy;
      const Q = [[x, y, cl(zs[0])], [x + M.hx, y, cl(zs[1])], [x + M.hx, y + M.hy, cl(zs[2])], [x, y + M.hy, cl(zs[3])]];
      const d = Q.reduce((a, q) => a + dot(q, w), 0) / 4;
      const ux = M.hx, vy = M.hy, dzx = (zs[1] - zs[0] + zs[2] - zs[3]) / 2, dzy = (zs[3] - zs[0] + zs[2] - zs[1]) / 2;
      const nx = -dzx * vy, ny = -dzy * ux, nz = ux * vy, nl = Math.hypot(nx, ny, nz) || 1;
      quads.push({ Q, d, k: Math.abs((nx * 0.35 + ny * 0.45 + nz * 0.82) / nl) });
    }
    quads.sort((a, b) => b.d - a.d);
  }
  ctx.save(); ctx.lineWidth = 0.5;
  for (const q of quads) {
    const S = q.Q.map(P);
    ctx.beginPath(); ctx.moveTo(S[0][0], S[0][1]); for (let i = 1; i < 4; i++) ctx.lineTo(S[i][0], S[i][1]); ctx.closePath();
    ctx.globalAlpha = 1; ctx.fillStyle = theme.bg; ctx.fill();
    ctx.globalAlpha = 0.18 + 0.42 * q.k; ctx.fillStyle = theme.primary; ctx.fill();
    ctx.globalAlpha = 0.35; ctx.strokeStyle = theme.primary; ctx.stroke();
  }
  ctx.restore();
  // 今の平面（箱の断面の長方形を薄く）
  const { c, t } = data;
  const rect = c === 0 ? [[t, bb[1][0], z0], [t, bb[1][1], z0], [t, bb[1][1], z1], [t, bb[1][0], z1]]
    : c === 1 ? [[bb[0][0], t, z0], [bb[0][1], t, z0], [bb[0][1], t, z1], [bb[0][0], t, z1]]
    : [[bb[0][0], bb[1][0], t], [bb[0][1], bb[1][0], t], [bb[0][1], bb[1][1], t], [bb[0][0], bb[1][1], t]];
  ctx.save();
  const R = rect.map(P); ctx.beginPath(); ctx.moveTo(R[0][0], R[0][1]); for (let i = 1; i < 4; i++) ctx.lineTo(R[i][0], R[i][1]); ctx.closePath();
  ctx.globalAlpha = 0.16; ctx.fillStyle = theme.text3; ctx.fill(); ctx.globalAlpha = 0.6; ctx.strokeStyle = theme.text3; ctx.lineWidth = 1; ctx.stroke();
  ctx.restore();
  // 切り口の曲線・等高線（太い線。縁取りで面の上でも見えるように）
  ctx.save(); ctx.lineCap = 'round';
  const strokeTwice = (path) => { ctx.strokeStyle = theme.bg; ctx.lineWidth = 5; path(); ctx.stroke(); ctx.strokeStyle = theme.text; ctx.lineWidth = 2.6; path(); ctx.stroke(); };
  for (const l of data.curve || []) {
    if (l.length < 2) continue;
    strokeTwice(() => { ctx.beginPath(); l.forEach((p, i) => { const q = P([p[0], p[1], Math.max(z0, Math.min(z1, p[2]))]); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); });
  }
  if (data.segs && data.segs.length) strokeTwice(() => { ctx.beginPath(); for (const [x1, y1, x2, y2] of data.segs) { const A = P([x1, y1, t]), B = P([x2, y2, t]); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); } });
  for (const m of data.marks || []) { const q = P([m[0], m[1], Math.max(z0, Math.min(z1, m[2]))]); ctx.fillStyle = theme.bg; ctx.beginPath(); ctx.arc(q[0], q[1], 6, 0, 2 * Math.PI); ctx.fill(); ctx.fillStyle = theme.primary; ctx.beginPath(); ctx.arc(q[0], q[1], 4.5, 0, 2 * Math.PI); ctx.fill(); }
  ctx.restore();
  return true;
}
