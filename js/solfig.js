// 解説の図（solution_figures）を解説の節に差し込む（DOM を使わない純粋な関数。tools/solution_figures_check.mjs からも読む）
//   入力は solutionSections（js/solution.js）の出力。js/solution.js は変えない。
//   図が無い問題では、入力の文字列をそのまま返す（1バイトも変えない）。
//   設計：docs/solution-figures-design.md（Phase 2：DOM 接続）
export const FILE_VERSION = '0.70.15';

// 要素の中身に入れる文字（& < >）
export const text = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// 属性値に入れる文字（text の3つに加えて " '）。既存の esc（js/app.js）は " を置きかえないので、属性値にはこちらを使う
export const attr = (s) => text(s).replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// 1つの節の形（solutionSections の出力）。捕獲：1 種類、2 nohead、3 aria-label、4 見出しの div、5 見出し、6 本文
const SEC = /^(<section class="solsec( bekkai| cont)?( nohead)?"( aria-label="別解")?>(<div class="sh">([^<]*)<\/div>)?<div class="sb">)([\s\S]*)<\/div>$/;
const SUB = /^\(\d{1,2}\)$/;

// 構造の点検。合えば節の配列 [{ pre, kind, head, body }]、合わなければ null
//   pre＋body＋'</div></section>' が元の節の文字列になる
export function checkSections(sectionsHtml) {
  const html = String(sectionsHtml ?? '');
  const opens = (html.match(/<section\b/g) || []).length;
  const closes = (html.match(/<\/section>/g) || []).length;
  if (opens !== closes) return null;                                        // 1. 開始と終了の数
  const pieces = html.split('</section>');
  if (pieces.pop() !== '' || pieces.length !== opens) return null;           // 2. 1対1で順に並ぶ
  const out = [];
  for (const p of pieces) {
    const m = p.match(SEC);
    if (!m) return null;                                                     // 3. 節の形
    const [, pre, k, nohead, aria, sh, head, body] = m;
    const kind = k ? k.trim() : '';
    if (/<\/?section\b/.test(body)) return null;                             // 4. 入れ子が無い
    if (!!nohead === !!sh) return null;                                      // 5. nohead は見出しが無いときだけ
    if ((kind === 'bekkai') !== !!aria) return null;                         // 6. bekkai と aria-label は一緒
    if (kind === 'cont' && sh) return null;                                  // 7. 続きの節に見出しは無い
    if (kind === '' && sh && !SUB.test(head)) return null;                   // 8. ふつうの節の見出しは (数字)
    out.push({ pre, kind, head: sh ? head : '', body });
  }
  return out;
}

// 節ごとの置き場所の名前（part）。null は置き場所の対象外
//   (n) → "(n)"、最初の別解 → "別解"（2つ目以降は null）、
//   続きの節（cont）→ それより前の、別解でない最も近い節の part（前置きに戻れば null）、前置き → null
function partsOfSections(secs) {
  const parts = [];
  let bekkai = false;
  secs.forEach((s, i) => {
    if (s.kind === 'bekkai') { parts.push(bekkai ? null : '別解'); bekkai = true; return; }
    if (s.kind === 'cont') {
      let j = i - 1;
      while (j >= 0 && secs[j].kind === 'bekkai') j--;
      parts.push(j >= 0 ? parts[j] : null);
      return;
    }
    parts.push(s.head || null);
  });
  return parts;
}

export function sectionParts(sectionsHtml) {
  const secs = checkSections(sectionsHtml);
  return secs ? partsOfSections(secs) : null;
}

// 置ける part の集合（'' ＝全体を含む）。構造の点検に合わない解説では「全体」だけ
export function availableParts(sectionsHtml) {
  const set = new Set(['']);
  for (const p of sectionParts(sectionsHtml) || []) if (p) set.add(p);
  return set;
}

// 1つの図の枠。描画面（.sfig-plot）は mountSolutionFigures（js/app.js）が .sfig-body の中に足す
export function figureHTML(fig, pid = '') {
  const type = fig && fig.type === 'geom' ? 'geom' : 'plot';
  const cap = fig && fig.caption != null ? fig.caption : '';
  const fallback = fig && fig.fallback != null ? fig.fallback : cap;
  return `<figure class="sfig" data-sfig="${attr(`${pid}:${fig && fig.id != null ? fig.id : ''}`)}" data-type="${type}">`
    + (fig && fig.title ? `<div class="sfig-title">${text(fig.title)}</div>` : '')
    + `<div class="sfig-body" data-sf="${attr(encodeURIComponent(JSON.stringify(fig)))}"><p class="sfig-fallback">${text(fallback)}</p></div>`
    + (fig && Array.isArray(fig.steps) && fig.steps.length ? '<div class="sfig-steps" hidden></div>' : '')
    + `<figcaption class="sfig-cap">${text(cap)}</figcaption></figure>`;
}

// 図の枠を差し込む。figs が無いか空なら sectionsHtml をそのまま返す
//   opts.warn：警告の出し先（既定は console.warn。テストで差しかえる）
export function placeFigures(sectionsHtml, figs, { pid = '', warn = (...a) => console.warn(...a) } = {}) {
  if (!Array.isArray(figs) || !figs.length) return sectionsHtml;
  const html = String(sectionsHtml ?? '');
  const secs = checkSections(html);
  const top = { start: [], end: [] };
  if (!secs) {
    warn(`解説の図（${pid}）：解説の節の形が想定と違うため、図をすべて解説の末尾に置きます`);
    return html + figs.map(f => figureHTML(f, pid)).join('');
  }
  const parts = partsOfSections(secs);
  const at = secs.map(() => ({ start: [], end: [] }));
  for (const f of figs) {
    const part = f && f.place && typeof f.place.part === 'string' ? f.place.part : '';
    const where = f && f.place && f.place.at === 'start' ? 'start' : 'end';
    if (part === '') { top[where].push(f); continue; }
    const idx = parts.map((p, i) => (p === part ? i : -1)).filter(i => i >= 0);
    if (!idx.length) {
      warn(`解説の図（${pid}）：置き場所「${part}」が解説に無いため、図「${f && f.id}」を解説の末尾に置きます`);
      top.end.push(f);
      continue;
    }
    at[where === 'start' ? idx[0] : idx[idx.length - 1]][where].push(f);
  }
  const fig = (list) => list.map(f => figureHTML(f, pid)).join('');
  return fig(top.start) + secs.map((s, i) => {
    const t = at[i];
    if (!t.start.length && !t.end.length) return `${s.pre}${s.body}</div></section>`;
    const pre = s.pre.replace(/^(<section [^>]*)>/, `$1 data-part="${attr(parts[i])}">`);
    return `${pre}${fig(t.start)}${s.body}${fig(t.end)}</div></section>`;
  }).join('') + fig(top.end);
}
