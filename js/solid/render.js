// 空間の断面の3次元の図。判定はしない（境界の線は ineq.js の contours が出したもの）。
//   drawIneqScene(ctx, data, proj, theme)
//     proj：{ u, v（画面の横・縦の向き）, c:[x,y,z]（画面の中心に来る点）, scale（1 あたりの CSS px）, width, height（CSS px）, dpr }
//     theme：{ text, text3, primary, primarySoft, bg, font }（CSS の変数の値。明るい・暗いの両方に従う）
//   大きさが 0 の canvas には何もしない（隠れている間・配置の前）
export const FILE_VERSION = '0.57.0';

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
  // 外接する箱
  ctx.save(); ctx.strokeStyle = theme.text3; ctx.globalAlpha = 0.4; ctx.lineWidth = 1; ctx.setLineDash([3, 4]);
  const corner = (i, j, k) => P([bb[0][i], bb[1][j], bb[2][k]]);
  for (const [a, b] of [[[0, 0, 0], [1, 0, 0]], [[0, 1, 0], [1, 1, 0]], [[0, 0, 1], [1, 0, 1]], [[0, 1, 1], [1, 1, 1]], [[0, 0, 0], [0, 1, 0]], [[1, 0, 0], [1, 1, 0]], [[0, 0, 1], [0, 1, 1]], [[1, 0, 1], [1, 1, 1]], [[0, 0, 0], [0, 0, 1]], [[1, 0, 0], [1, 0, 1]], [[0, 1, 0], [0, 1, 1]], [[1, 1, 0], [1, 1, 1]]]) {
    const A = corner(...a), B = corner(...b); ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
  }
  ctx.restore();
  // 座標軸（原点を通り、箱より少し長く）
  if (data.axes !== false) {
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
