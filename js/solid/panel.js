// 空間の断面 P1：断面図（断面の平面の2つの座標）と S(t) のグラフを canvas に描く。判定はしない（値は profile.js が厳密に出したもの）
//   drawSectionView(ctx, sd, opts, theme)：sd は exactSection の結果。opts：{ width, height, dpr, box:[[umin,umax],[vmin,vmax]], names:[u名, v名], labels:[点の名前…] }
//   drawProfile(ctx, prof, t, opts, theme)：prof は axisProfile の結果、t は今の座標（number）。opts：{ width, height, dpr, range:[t0, t1], name }
//   大きさが 0 の canvas には何もしない
export const FILE_VERSION = '0.49.0';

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

export function drawSectionView(ctx, sd, o, theme) {
  if (!begin(ctx, o)) return false;
  const { X, Y } = frame2d(ctx, o, theme);
  // 断面
  const P = sd.uv.map(([u, v]) => [X(u.toNumber()), Y(v.toNumber())]);
  if (P.length >= 3) {
    ctx.beginPath(); P.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath();
    ctx.globalAlpha = 0.85; ctx.fillStyle = theme.primarySoft; ctx.fill(); ctx.globalAlpha = 1;
    ctx.lineWidth = 2.4; ctx.strokeStyle = theme.primary; ctx.stroke();
  } else if (P.length === 2) {
    ctx.lineWidth = 3; ctx.strokeStyle = theme.primary; ctx.beginPath(); ctx.moveTo(P[0][0], P[0][1]); ctx.lineTo(P[1][0], P[1][1]); ctx.stroke();
  }
  ctx.fillStyle = theme.primary;
  for (const p of P) { ctx.beginPath(); ctx.arc(p[0], p[1], 3.5, 0, 2 * Math.PI); ctx.fill(); }
  // 頂点の名前（頂点のときだけ）
  ctx.font = `600 13px ${theme.font}`; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
  P.forEach((p, i) => { const l = o.labels[i]; if (!l) return; ctx.lineWidth = 4; ctx.strokeStyle = theme.bg; ctx.strokeText(l, p[0] + 5, p[1] - 3); ctx.fillStyle = theme.text; ctx.fillText(l, p[0] + 5, p[1] - 3); });
  if (!P.length) { ctx.font = `600 14px ${theme.font}`; ctx.fillStyle = theme.text3; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('断面なし', o.width / 2, o.height / 2); }
  return true;
}

export function drawProfile(ctx, prof, t, o, theme) {
  if (!begin(ctx, o)) return false;
  const pad = { l: 34, r: 12, t: 14, b: 26 };
  const [t0, t1] = o.range;
  const smax = Math.max(1e-9, ...prof.pieces.flatMap(pc => [0, 0.25, 0.5, 0.75, 1].map(f => val(pc, pc.a + (pc.b - pc.a) * f))));
  const X = (x) => pad.l + (x - t0) / (t1 - t0) * (o.width - pad.l - pad.r);
  const Y = (s) => o.height - pad.b - s / (smax * 1.12) * (o.height - pad.t - pad.b);
  // 軸
  ctx.strokeStyle = theme.text3; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(X(t0), Y(0)); ctx.lineTo(X(t1), Y(0)); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(pad.l, Y(0)); ctx.lineTo(pad.l, pad.t); ctx.stroke();
  ctx.font = `12px ${theme.font}`; ctx.fillStyle = theme.text3;
  const st = stepFor(t1 - t0, o.width);
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (let x = Math.ceil(t0 / st) * st; x <= t1 + 1e-9; x += st) { ctx.fillText(String(+x.toFixed(6)), X(x), Y(0) + 4); ctx.beginPath(); ctx.moveTo(X(x), Y(0)); ctx.lineTo(X(x), Y(0) + 3); ctx.stroke(); }
  const ss = stepFor(smax, o.height);
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (let s = ss; s <= smax * 1.12; s += ss) ctx.fillText(String(+s.toFixed(6)), pad.l - 4, Y(s));
  ctx.font = `italic 600 13px ${theme.font}`; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText('S', pad.l + 4, pad.t - 10);
  ctx.textAlign = 'right'; ctx.textBaseline = 'bottom'; ctx.fillText(o.name, X(t1), Y(0) - 2);
  // ∫ の部分（最小から t まで）
  const lo = prof.pieces.length ? prof.pieces[0].a : 0;
  const curve = (from, to) => { const pts = []; for (const pc of prof.pieces) { const a = Math.max(pc.a, from), b = Math.min(pc.b, to); if (b <= a) continue; for (let k = 0; k <= 40; k++) { const x = a + (b - a) * k / 40; pts.push([x, val(pc, x)]); } } return pts; };
  const fillPts = curve(lo, Math.min(t, t1));
  if (fillPts.length) {
    ctx.beginPath(); ctx.moveTo(X(fillPts[0][0]), Y(0)); for (const [x, s] of fillPts) ctx.lineTo(X(x), Y(s)); ctx.lineTo(X(fillPts[fillPts.length - 1][0]), Y(0)); ctx.closePath();
    ctx.globalAlpha = 0.85; ctx.fillStyle = theme.primarySoft; ctx.fill(); ctx.globalAlpha = 1;
  }
  // S(t) のグラフ（区間の外は 0。区間の端では縦に結ばない：凸多面体の S は区間の中で連続、端の外では 0）
  ctx.strokeStyle = theme.text; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.moveTo(X(t0), Y(0)); ctx.lineTo(X(lo), Y(0)); ctx.stroke();
  const all = curve(-Infinity, Infinity);
  if (all.length) { ctx.beginPath(); all.forEach(([x, s], i) => (i ? ctx.lineTo(X(x), Y(s)) : ctx.moveTo(X(x), Y(s)))); ctx.stroke(); }
  const hi = prof.pieces.length ? prof.pieces[prof.pieces.length - 1].b : 0;
  ctx.beginPath(); ctx.moveTo(X(hi), Y(0)); ctx.lineTo(X(t1), Y(0)); ctx.stroke();
  // 端で 0 と結ぶ破線（値が飛ぶ所）
  ctx.setLineDash([3, 3]); ctx.lineWidth = 1;
  for (const [x, s] of [[lo, all.length ? all[0][1] : 0], [hi, all.length ? all[all.length - 1][1] : 0]]) if (s > 0) { ctx.beginPath(); ctx.moveTo(X(x), Y(0)); ctx.lineTo(X(x), Y(s)); ctx.stroke(); }
  ctx.setLineDash([]);
  // 今の t
  const sNow = prof.pieces.reduce((acc, pc) => (t >= pc.a && t <= pc.b ? val(pc, t) : acc), 0);
  ctx.strokeStyle = theme.primary; ctx.lineWidth = 1.2; ctx.setLineDash([4, 3]);
  ctx.beginPath(); ctx.moveTo(X(t), Y(0)); ctx.lineTo(X(t), pad.t); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = theme.primary; ctx.beginPath(); ctx.arc(X(t), Y(sNow), 4.5, 0, 2 * Math.PI); ctx.fill();
  return true;
}
const val = (pc, x) => { const [a, b, c] = pc.coef.map(f => f.toNumber()); return a * x * x + b * x + c; };

// ---------------------------------------------------------------------------------------------
// 不等式で表す立体（P2b）：断面図（境界の線と塗り）と、S(t) の数値のグラフ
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
