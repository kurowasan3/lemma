// 空間の断面：不等式で表す立体の S(t) のグラフの点と体積を、画面とは別の流れ（Worker）で計算する（画面を止めないように）。
//   受け取る：{ id, src, params, box, c, ts:[t…] }（params は文字の定数の値。v0.55.0）。返す：{ id, kind:'sample', k, value, lo, hi } を点ごと、
//   最後に { id, kind:'volume', value, lo, hi, status, reason, touches }
//   時間の上限（v0.52.0）：1つの仕事は始めてから JOB_MS まで。過ぎたら、残りの点は方法 B の範囲だけ（value null）にし、
//   体積は残りの時間で計算する（無ければすぐに範囲だけ。reason 'budget'）。とても細い断面ばかりの立体で終わらないことがあったため
//   何も保存しない
import * as IQ from './ineq.js';
export const FILE_VERSION = '0.55.0';
export const JOB_MS = 120000;

self.onmessage = (e) => {
  const { id, src, params, box, c, ts } = e.data;
  const sol = IQ.parseSolid(src, params || null);
  if (!sol.ok) { self.postMessage({ id, kind: 'error', error: sol.error }); return; }
  const deadline = performance.now() + (e.data.jobMs || JOB_MS);
  ts.forEach((t, k) => {
    if (performance.now() > deadline) {
      const b = IQ.areaBounds(sol, c, [t, t], { box, depth: 8 });
      self.postMessage({ id, kind: 'sample', k, value: null, lo: b.lo, hi: b.hi, touches: b.touches });
      return;
    }
    const r = IQ.sectionArea(sol, c, t, { box, deadline });   // v0.53.0：1点の計算の途中でも上限を見る
    self.postMessage({ id, kind: 'sample', k, value: r.value, lo: r.lo, hi: r.hi, touches: r.touches });
  });
  const v = IQ.volume(sol, c, { box, deadline });
  self.postMessage({ id, kind: 'volume', value: v.value, lo: v.lo, hi: v.hi, status: v.status, reason: v.reason || null, touches: v.touches });
};
