// 立体の切断（S2a）の描画。scene.js の描く物の一覧（層の順に並んだもの）を canvas に描くだけで、判定はしない（S2a 実装計画 v3 §9）。
//   drawScene(ctx, list, geo, proj, theme)
//     list：buildDisplayList の list（層の順）
//     geo：{ V:[[x,y,z]…]（頂点）, names:'ABCD…', pts: Map(識別子 → [x,y,z])（断面の点） }
//     proj：{ u, v（画面の横・縦の向き）, c:[x,y,z]（画面の中心に来る点）, scale（1 あたりの CSS px）, width, height（CSS px）, dpr }
//     theme：{ text, text3, primary, primarySoft, bg, font }（CSS の変数の値。明るい・暗いの両方に従う）
//   大きさが 0 の canvas には何もしない（隠れている間・配置の前）
export const FILE_VERSION = '0.43.0';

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

export function drawScene(ctx, list, geo, proj, theme) {
  const cv = ctx.canvas;
  if (!cv || !cv.width || !cv.height || !(proj.width > 0) || !(proj.height > 0)) return false;
  const P = projector(proj);
  const dpr = proj.dpr || 1;
  const ptOf = (id) => (id[0] === 'v' ? geo.V[Number(id.slice(2))] : geo.pts.get(id));
  // 層0：消去
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // 頂点の名前を置く向き：画面での立体の中心から外へ
  const sc = geo.V.map(P);
  const mid = sc.reduce((s, p) => [s[0] + p[0] / sc.length, s[1] + p[1] / sc.length], [0, 0]);
  const line = (a, b, color, width, dashed) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dashed ? [5, 4] : []);
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  };
  for (const it of list) {
    ctx.save();
    if (it.kind === 'edge') {
      // 層2（隠れた辺：破線）・層6（見える辺：実線）。style 'none'（真横と真横、承認 A5）は描かない
      if (it.style !== 'none') {
        const [a, b] = it.key.split('-').map(Number);
        if (it.style === 'solid') line(sc[a], sc[b], theme.text, 1.6, false);
        else line(sc[a], sc[b], theme.text3, 1.2, true);
      }
    } else if (it.kind === 'fill') {
      // 層3：断面の塗り
      const pts = it.ids.map(id => P(ptOf(id)));
      ctx.globalAlpha = 0.85; ctx.fillStyle = theme.primarySoft;
      ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.fill();
    } else if (it.kind === 'outline') {
      // 層4（破線の輪郭）・層7（実線の輪郭）
      const [a, b] = it.ids.map(id => P(ptOf(id)));
      line(a, b, theme.primary, it.style === 'solid' ? 2.6 : 1.8, it.style !== 'solid');
    } else if (it.kind === 'marker') {
      // 層4（見えない点：中が空の印）・層7（見える点：塗った印）
      const p = sc[Number(it.key.slice(2))];
      ctx.beginPath(); ctx.arc(p[0], p[1], 5, 0, 2 * Math.PI);
      ctx.lineWidth = 2; ctx.strokeStyle = theme.primary; ctx.setLineDash([]);
      ctx.fillStyle = it.style === 'filled' ? theme.primary : theme.bg;
      ctx.fill(); ctx.stroke();
    } else if (it.kind === 'label') {
      // 層8：頂点の名前
      const i = Number(it.key.slice(2)), p = sc[i];
      let dx = p[0] - mid[0], dy = p[1] - mid[1];
      const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
      ctx.font = `600 14px ${theme.font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      // 地の色の縁取り（断面の線と重なっても読めるように）
      const t = geo.names[i] || String(i), x = p[0] + dx * 13, y = p[1] + dy * 13;
      ctx.lineWidth = 4; ctx.strokeStyle = theme.bg; ctx.setLineDash([]); ctx.strokeText(t, x, y);
      ctx.fillStyle = theme.text; ctx.fillText(t, x, y);
    }
    ctx.restore();
  }
  return true;
}
