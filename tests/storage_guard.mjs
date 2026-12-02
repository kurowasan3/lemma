// 保存先の書き込みの見張り（S2a 実装計画 v3 §12.3 の U2・e2e）。工程5の tests/e2e_solid.mjs（D1〜D4）でも使う。
//   installGuard(context)：ページの読み込みの前に Storage.prototype.setItem・removeItem・clear を包み、呼び出しを window.__storageLog に残す
//     （キー・値の長さ・localStorage か sessionStorage か・その時点の location.hash・テストが立てた区間の印）
//   mark(page, name)：区間の印を立てる（null で閉じる）
//   snapshot(page)：localStorage と sessionStorage の全キーと値（文字列）
//   callsIn(page, name)：その区間の中の呼び出し
//   sameSnapshot(a, b)：全キーと値が完全に同じか（違うキーの一覧）
export async function installGuard(context) {
  await context.addInitScript(() => {
    if (window.__storageLog) return;
    window.__storageLog = []; window.__storageMark = null;
    const P = Storage.prototype, rec = (st, op, k, v) => {
      let which = '?';
      try { which = st === window.localStorage ? 'local' : st === window.sessionStorage ? 'session' : '?'; } catch { /* 読めない環境 */ }
      window.__storageLog.push({ op, store: which, key: k, len: v == null ? null : String(v).length, hash: location.hash, mark: window.__storageMark });
    };
    const set = P.setItem, rm = P.removeItem, cl = P.clear;
    P.setItem = function (k, v) { rec(this, 'set', k, v); return set.call(this, k, v); };
    P.removeItem = function (k) { rec(this, 'remove', k); return rm.call(this, k); };
    P.clear = function () { rec(this, 'clear', null); return cl.call(this); };
  });
}
export const mark = (page, name) => page.evaluate((n) => { window.__storageMark = n; }, name);
export const snapshot = (page) => page.evaluate(() => {
  const all = (st) => { const o = {}; for (let i = 0; i < st.length; i++) { const k = st.key(i); o[k] = st.getItem(k); } return o; };
  return { local: all(localStorage), session: all(sessionStorage) };
});
export const callsIn = (page, name) => page.evaluate((n) => window.__storageLog.filter(x => x.mark === n), name);
export function sameSnapshot(a, b) {
  const diff = [];
  for (const which of ['local', 'session']) {
    const ka = Object.keys(a[which]), kb = Object.keys(b[which]);
    for (const k of new Set([...ka, ...kb])) if (a[which][k] !== b[which][k]) diff.push(`${which}:${k}`);
  }
  return diff;
}
