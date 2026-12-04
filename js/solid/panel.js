// 空間の断面：断面図（断面の平面の2つの座標）と S(t) のグラフを canvas に描く。判定はしない（値は ineq.js が出したもの）
//   drawIneqSection(ctx, loops, opts, theme)：opts：{ width, height, dpr, box:[[umin,umax],[vmin,vmax]], names:[u名, v名], full }
//   drawIneqProfile(ctx, samples, t, opts, theme)：opts：{ width, height, dpr, range:[t0, t1], name, current }
//   大きさが 0 の canvas には何もしない
export const FILE_VERSION = '0.54.0';

function begin(ctx, o) {
  const cv = ctx.canvas;
  if (!cv || !cv.width || !cv.height || !(o.width > 0) || !(o.height > 0)) return false;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.setTransform(o.dpr || 1, 0, 0, o.dpr || 1, 0, 0);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  return true;
}
// 整数の目盛りの間隔（ほぼ 4〜8 本になるように）
const tickStep = (span) => { const raw = span / 6; const p = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 5, 10].map(k => k * p).find(s => s >= raw) || p * 10; };

// 断面図の枠（目盛り・軸・軸の名前）。返り値は座標 → canvas の関数
function frame2d(ctx, o, theme) {
  const pad = 26, [[u0, u1], [v0, v1]] = o.box;
  const sc = Math.min((o.width - 2 * pad) / (u1 - u0), (o.height - 2 * pad) / (v1 - v0));
  const ox = (o.width - sc * (u1 - u0)) / 2, oy = (o.height - sc * (v1 - v0)) / 2;
  const X = (u) => ox + (u - u0) * sc, Y = (v) => o.height - oy - (v - v0) * sc;
  // 目盛りと軸
  ctx.font = `12px ${theme.font}`; ctx.fillStyle = theme.text3; ctx.strokeStyle = theme.line || theme.text3;
  const st = stepFor(Math.max(u1 - u0, v1 - v0), Math.min(o.width, o.height));
  ctx.lineWidth = 0.6; ctx.globalAlpha = 0.45;
  for (let u = Math.ceil(u0 / st) * st; u <= u1 + 1e-9; u += st) { ctx.beginPath(); ctx.moveTo(X(u), Y(v0)); ctx.lineTo(X(u), Y(v1)); ctx.stroke(); }
  for (let v = Math.ceil(v0 / st) * st; v <= v1 + 1e-9; v += st) { ctx.beginPath(); ctx.moveTo(X(u0), Y(v)); ctx.lineTo(X(u1), Y(v)); ctx.stroke(); }
  ctx.globalAlpha = 1; ctx.lineWidth = 1.2; ctx.strokeStyle = theme.text3;
  if (u0 <= 0 && 0 <= u1) { ctx.beginPath(); ctx.moveTo(X(0), Y(v0)); ctx.lineTo(X(0), Y(v1)); ctx.stroke(); }
  if (v0 <= 0 && 0 <= v1) { ctx.beginPath(); ctx.moveTo(X(u0), Y(0)); ctx.lineTo(X(u1), Y(0)); ctx.stroke(); }
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (let u = Math.ceil(u0 / st) * st; u <= u1 + 1e-9; u += st) ctx.fillText(String(+u.toFixed(6)), X(u), Y(v0) + 4);
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (let v = Math.ceil(v0 / st) * st; v <= v1 + 1e-9; v += st) ctx.fillText(String(+v.toFixed(6)), X(u0) - 5, Y(v));
  ctx.font = `italic 600 14px ${theme.font}`; ctx.fillStyle = theme.text3;
  ctx.textAlign = 'right'; ctx.textBaseline = 'bottom'; ctx.fillText(o.names[0], X(u1), Y(v0) - 3);
  ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(o.names[1], X(u0) + 4, Y(v1));
  return { X, Y };
}
// 目盛りの間隔：小さな canvas では数を減らす（数字が詰まらないように）
const stepFor = (span, px) => { const s = tickStep(span); return px < 220 ? s * 2 : s; };

// ---------------------------------------------------------------------------------------------
// 不等式で表す立体：断面図（境界の線と塗り）と、S(t) の数値のグラフ
//   loops：contours の結果。塗りは閉じた線を偶奇の規則で
export function drawIneqSection(ctx, loops, o, theme) {
  if (!begin(ctx, o)) return false;
  const { X, Y } = frame2d(ctx, o, theme);
  const closed = loops.filter(l => l.length > 2 && l[0][0] === l[l.length - 1][0] && l[0][1] === l[l.length - 1][1]);
  if (closed.length) {
    ctx.beginPath(); for (const l of closed) l.forEach(([u, v], i) => (i ? ctx.lineTo(X(u), Y(v)) : ctx.moveTo(X(u), Y(v))));
    ctx.globalAlpha = 0.85; ctx.fillStyle = theme.primarySoft; ctx.fill('evenodd'); ctx.globalAlpha = 1;
  }
  ctx.lineWidth = 2; ctx.strokeStyle = theme.primary;
  for (const l of loops) { ctx.beginPath(); l.forEach(([u, v], i) => (i ? ctx.lineTo(X(u), Y(v)) : ctx.moveTo(X(u), Y(v)))); ctx.stroke(); }
  if (!loops.length && !o.full) { ctx.font = `600 14px ${theme.font}`; ctx.fillStyle = theme.text3; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('断面なし', o.width / 2, o.height / 2); }
  return true;
}
//   samples：[{ t, value | null, lo, hi }]（t の順。値が無い所は範囲の帯だけ）。t は今の座標
export function drawIneqProfile(ctx, samples, t, o, theme) {
  if (!begin(ctx, o)) return false;
  const pad = { l: 34, r: 12, t: 14, b: 26 }, [t0, t1] = o.range;
  const smax = Math.max(1e-9, ...samples.map(q => (q.value === null ? q.hi : q.value)));
  const X = (x) => pad.l + (x - t0) / (t1 - t0) * (o.width - pad.l - pad.r);
  const Y = (v) => o.height - pad.b - v / (smax * 1.12) * (o.height - pad.t - pad.b);
  ctx.strokeStyle = theme.text3; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(X(t0), Y(0)); ctx.lineTo(X(t1), Y(0)); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(pad.l, Y(0)); ctx.lineTo(pad.l, pad.t); ctx.stroke();
  ctx.font = `12px ${theme.font}`; ctx.fillStyle = theme.text3;
  const st = stepFor(t1 - t0, o.width);
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (let x = Math.ceil(t0 / st) * st; x <= t1 + 1e-9; x += st) ctx.fillText(String(+x.toFixed(6)), X(x), Y(0) + 4);
  const ss = stepFor(smax, o.height);
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (let v = ss; v <= smax * 1.12; v += ss) ctx.fillText(String(+v.toFixed(6)), pad.l - 4, Y(v));
  ctx.font = `italic 600 13px ${theme.font}`; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText('S', pad.l + 4, pad.t - 10);
  ctx.textAlign = 'right'; ctx.textBaseline = 'bottom'; ctx.fillText(o.name, X(t1), Y(0) - 2);
  // 範囲（区間演算）の帯は、値が出せなかった所だけ
  ctx.globalAlpha = 0.5; ctx.fillStyle = theme.primarySoft;
  for (let k = 0; k + 1 < samples.length; k++) if (samples[k].value === null) ctx.fillRect(X(samples[k].t), Y(samples[k].hi), X(samples[k + 1].t) - X(samples[k].t), Y(samples[k].lo) - Y(samples[k].hi));
  ctx.globalAlpha = 1;
  ctx.strokeStyle = theme.text; ctx.lineWidth = 1.8; ctx.beginPath();
  let pen = false;
  for (const q of samples) { if (q.value === null) { pen = false; continue; } const x = X(q.t), y = Y(q.value); if (pen) ctx.lineTo(x, y); else ctx.moveTo(x, y); pen = true; }
  ctx.stroke();
  ctx.strokeStyle = theme.primary; ctx.lineWidth = 1.2; ctx.setLineDash([4, 3]);
  ctx.beginPath(); ctx.moveTo(X(t), Y(0)); ctx.lineTo(X(t), pad.t); ctx.stroke(); ctx.setLineDash([]);
  if (o.current && o.current.value !== null) { ctx.fillStyle = theme.primary; ctx.beginPath(); ctx.arc(X(t), Y(o.current.value), 4.5, 0, 2 * Math.PI); ctx.fill(); }
  return true;
}
