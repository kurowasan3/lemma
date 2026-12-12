// 空間の断面：不等式で表す立体の S(t) のグラフの点と体積を、画面とは別の流れ（Worker）で計算する（画面を止めないように）。
//   受け取る：{ id, src, params, box, c, ts:[t…], tilt, volC }（params は文字の定数の値。v0.55.0）。返す：{ id, kind:'sample', k, value, lo, hi } を点ごと、
//   最後に { id, kind:'volume', value, lo, hi, status, reason, touches }（volC が null なら体積は計算せず { id, kind:'done' }）
//   斜めの平面（v0.57.0・P4b-1）：tilt（法線の整数 3 つ）があれば、S(t) の点は ineq.js の tiltSolid（c = 2）で計算する。
//     体積は向きによらないので、軸 volC（x・y・z）の向きで計算する。体積を先に（数値の答えなので）、そのあと点を、それぞれ JOB_MS まで
//   { id, kind:'point', src, params, box, c, t, tilt }：今の t の断面積だけ（斜めの平面の、スライダーを動かしたとき。POINT_MS まで）。
//     返す：{ id, kind:'point', t, value, est, lo, hi, status, reason, touches }
//   時間の上限（v0.52.0）：1つの仕事は始めてから JOB_MS まで。過ぎたら、残りの点は方法 B の範囲だけ（value null）にし、
//   体積は残りの時間で計算する（無ければすぐに範囲だけ。reason 'budget'）。とても細い断面ばかりの立体で終わらないことがあったため
//   読み込みが終わったら { kind:'ready' } を送る（v0.58.1。画面はそのあとにだけ頼む・やめる）
//   何も保存しない
import * as IQ from './ineq.js';
export const FILE_VERSION = '0.70.16';
export const JOB_MS = 120000;
export const POINT_MS = 20000;

self.onmessage = (e) => {
  const d = e.data, { id, src, params, box, c } = d;
  const sol0 = IQ.parseSolid(src, params || null);
  if (!sol0.ok) { self.postMessage({ id, kind: 'error', error: sol0.error }); return; }
  const tilt = d.tilt ? IQ.tiltSolid(sol0, d.tilt, box) : null;
  if (d.tilt && !tilt) { self.postMessage({ id, kind: 'error', error: '法線を読めません' }); return; }
  const sol = tilt || sol0, cc = tilt ? 2 : c, bx = tilt ? tilt.tilt.box : box;
  if (d.kind === 'point') {
    const r = IQ.sectionArea(sol, cc, d.t, { box: bx, deadline: performance.now() + (d.pointMs || POINT_MS) });
    self.postMessage({ id, kind: 'point', t: d.t, value: r.value, est: r.est, lo: r.lo, hi: r.hi, status: r.status, reason: r.reason || null, touches: r.touches });
    return;
  }
  const volC = d.volC === undefined ? c : d.volC;
  const vol = () => {
    if (volC === null) { self.postMessage({ id, kind: 'done' }); return; }
    const v = IQ.volume(sol0, volC, { box, deadline: tilt ? performance.now() + (d.jobMs || JOB_MS) : deadline });
    self.postMessage({ id, kind: 'volume', value: v.value, lo: v.lo, hi: v.hi, status: v.status, reason: v.reason || null, touches: v.touches });
  };
  // 斜めの平面：体積（軸の向き）を先に
  let deadline = performance.now() + (d.jobMs || JOB_MS);
  if (tilt) { vol(); deadline = performance.now() + (d.jobMs || JOB_MS); }
  d.ts.forEach((t, k) => {
    if (performance.now() > deadline) {
      const b = IQ.areaBounds(sol, cc, [t, t], { box: bx, depth: 8 });
      self.postMessage({ id, kind: 'sample', k, value: null, lo: b.lo, hi: b.hi, touches: b.touches });
      return;
    }
    const r = IQ.sectionArea(sol, cc, t, { box: bx, deadline });   // v0.53.0：1点の計算の途中でも上限を見る
    self.postMessage({ id, kind: 'sample', k, value: r.value, lo: r.lo, hi: r.hi, touches: r.touches });
  });
  if (tilt) self.postMessage({ id, kind: 'done' }); else vol();
};
// 読み込みが終わった知らせ（v0.58.1）：画面はこのあとにだけ計算を頼み、やめる（読み込みの途中でやめると WebKit がエラーを出すため）
self.postMessage({ kind: 'ready' });
