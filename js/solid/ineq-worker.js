// 空間の断面 P2b：不等式で表す立体の S(t) のグラフの点と体積を、画面とは別の流れ（Worker）で計算する（画面を止めないように）。
//   受け取る：{ id, src, box, c, ts:[t…] }。返す：{ id, kind:'sample', k, value, lo, hi } を点ごと、最後に { id, kind:'volume', value, lo, hi, status, touches }
//   何も保存しない
import * as IQ from './ineq.js';
export const FILE_VERSION = '0.49.0';

self.onmessage = (e) => {
  const { id, src, box, c, ts } = e.data;
  const sol = IQ.parseSolid(src);
  if (!sol.ok) { self.postMessage({ id, kind: 'error', error: sol.error }); return; }
  ts.forEach((t, k) => {
    const r = IQ.sectionArea(sol, c, t, { box });
    self.postMessage({ id, kind: 'sample', k, value: r.value, lo: r.lo, hi: r.hi, touches: r.touches });
  });
  const v = IQ.volume(sol, c, { box });
  self.postMessage({ id, kind: 'volume', value: v.value, lo: v.lo, hi: v.hi, status: v.status, touches: v.touches });
};
