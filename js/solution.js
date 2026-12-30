// 解説の表示の組み立て（DOM を使わない純粋な関数。tools/solution_stats.mjs からも読む）
export const FILE_VERSION = '0.70.17';

// 解説を読みやすく：文の終わりで改行し、∫・Σ・lim を大きく表示する
export function bigOps(html) {
  return html.replace(/\$([^$]+)\$/g, (m, body) => /\\(int|iint|sum|prod|lim)\b/.test(body) && !/\\displaystyle/.test(body) ? `$\\displaystyle ${body}$` : m);
}
export function formatSolution(html) {
  if (!html) return '';
  const keep = [];
  // 数式とタグを退避してから、文末の「．」「。」の後で改行
  let t = html.replace(/\$[^$]*\$|\\\[[\s\S]*?\\\]|<[^>]+>/g, (m) => { keep.push(m); return `\u0000${keep.length - 1}\u0000`; });
  t = t.replace(/([．。])(?=\s*[^\s<\u0000)）」』．。,，、]|\s*\u0000\d+\u0000\s*[^<\s])/g, '$1<br>');
  t = t.replace(/\u0000(\d+)\u0000/g, (_, k) => keep[+k]);
  // 数式の直後の句読点だけが次の行に送られないようにする
  t = t.replace(/\$([^$]+)\$([．。，、])/g, (m, body, p) => `$${body}\\text{${p}}$`);
  t = t.replace(/(<br>\s*){2,}/g, '<br>').replace(/<br>\s*(<\/?(div|ol|ul|li|table)\b)/g, '$1').replace(/<br>\s*$/, '');
  return bigOps(t);
}

// 「答」の枠に入れるのは答えだけにする。太字（\boldsymbol）の答えを含む1文を，途中の計算（枠の上にふつうの文として出す）と
// 答え（枠の中）に分ける。
//   ・太字の数式より前に数式があれば，そこまでは計算として枠の外へ。前が短い言葉だけ（「よって最大値は」など）なら枠に残す
//   ・太字と同じ数式の中に計算があるとき（$a+b=\frac12+\frac13=\boldsymbol{\frac56}$ など）は，その数式を（太字をはずして）枠の外に出し，
//     枠には「左辺＝答え」（左辺が短い名前のときだけ）か答えだけを入れる
const ANSWER_BOLD = /\\boldsymbol/;
const MATH_SEG = /\$[^$]*\$|\\\[[\s\S]*?\\\]/g;
function stripBold(tex) {
  let out = '', i = 0;
  while (i < tex.length) {
    const k = tex.indexOf('\\boldsymbol', i);
    if (k < 0) { out += tex.slice(i); break; }
    out += tex.slice(i, k); let j = k + 11;
    while (tex[j] === ' ') j++;
    if (tex[j] !== '{') { i = j; continue; }
    let d = 0, e = j;
    for (; e < tex.length; e++) { if (tex[e] === '{') d++; else if (tex[e] === '}' && --d === 0) break; }
    out += tex.slice(j + 1, e); i = e + 1;
  }
  return out;
}
// 数式の中の，入れ子の外にある「=」で分ける
function topLevelEq(tex) {
  const parts = []; let d = 0, last = 0;
  for (let i = 0; i < tex.length; i++) {
    const c = tex[i];
    if (c === '{' || c === '(' || c === '[') d++;
    else if (c === '}' || c === ')' || c === ']') d--;
    else if (c === '=' && d === 0 && tex[i - 1] !== '\\') { parts.push(tex.slice(last, i)); last = i + 1; }
  }
  parts.push(tex.slice(last));
  return parts;
}
// 左辺が「名前」と言える短い式か（S，V(l)，P_n，f(0)+f(1)，\mathrm{MQ} など。分数・積分などの計算を含まない）
const simpleLHS = (t) => { const x = t.trim(); return !!x && x.length <= 24 && !/\\(d?frac|t?frac|int|sum|lim|cdot|times|log|sqrt|left|right|binom)\b/.test(x); };
// 入れ子の外の「\\」（別行立ての数式の改行）で行に分ける
function splitRows(tex) {
  const rows = []; let d = 0, last = 0;
  for (let i = 0; i < tex.length; i++) {
    const c = tex[i];
    if (c === '{') d++; else if (c === '}') d--;
    else if (c === '\\' && tex[i + 1] === '\\' && d === 0) {
      rows.push(tex.slice(last, i)); i++;
      const m = tex.slice(i + 1).match(/^\s*\[[^\]]*\]/); if (m) i += m[0].length;
      last = i + 1;
    }
  }
  rows.push(tex.slice(last));
  return rows.map(r => r.trim()).filter(Boolean);
}
const tidyEnd = (t) => t.replace(/(\\text\{[．。，、]\}|\\quad|\\qquad|[.,．，;\s])+$/, '');
// 1つの式（行）から枠に入れる答えを取り出す。太字がなければ null（計算の行）。calc は「この行に計算が含まれる」
function answerPiece(row) {
  const k = row.indexOf('\\boldsymbol');
  if (k < 0) return { piece: null, calc: true };
  let calc = false, piece = row;
  const before = row.slice(0, k);
  if (before.trim()) {
    const eq = topLevelEq(before);                         // 末尾が「=」なら最後は空
    const lhs = eq.length >= 2 && !eq[eq.length - 1].trim() ? eq[0] : null;
    if (!(lhs !== null && eq.length === 2 && simpleLHS(lhs))) {   // 同じ式の中に計算がある
      calc = true;
      piece = (lhs !== null && simpleLHS(lhs) ? lhs.trim() + '=' : '') + row.slice(k);
    }
  }
  piece = tidyEnd(piece);
  // 太字の中が「A=（計算）=答え」のときは，最初の左辺と最後の値だけを枠に（a=b=1 のような短い連なり・並べた答えはそのまま）
  piece = piece.replace(/\\boldsymbol\s*\{([\s\S]*)\}$/, (all, inner) => {
    const eqs = topLevelEq(inner);
    if (eqs.length < 3 || /\\q?quad|\\text|[,;]/.test(inner) || eqs.slice(1, -1).every(x => /^[A-Za-z0-9_'{}\\ ]{1,8}$/.test(x.trim()))) return all;
    calc = true;
    return `\\boldsymbol{${eqs[0].trim()}=${eqs[eqs.length - 1].trim()}}`;
  });
  return { piece: balanceLR(tidyEnd(piece)), calc };
}
// 途中で切った式の \left・\right の数をそろえる（相手のないものは外す）
function balanceLR(t) {
  const L = (t.match(/\\left\b/g) || []).length, R = (t.match(/\\right\b/g) || []).length;
  if (R > L) { let n = R - L; t = t.replace(/\\right\s*(\\[{}|]|\\[a-z]+|[)\]|.])/g, (m) => n-- > 0 ? '' : m); }
  if (L > R) { let n = L - R; t = t.replace(/\\left\s*(\\[{}|]|\\[a-z]+|[(\[|.])/g, (m) => n-- > 0 ? '' : m); }
  return t;
}
function splitAnswerLine(h) {
  if (/\\text\s*\{[^}]*\$/.test(h)) return { pre: '', ans: h };   // \text{$x$ …} のように数式が入れ子：分けずにこれまでどおり
  const segs = [...h.matchAll(MATH_SEG)];
  const pieces = []; let clean = true;
  for (const m of segs) {
    const display = m[0].startsWith('\\[');
    let body = display ? m[0].slice(2, -2) : m[0].slice(1, -1);
    if (!body.includes('\\boldsymbol')) { clean = false; continue; }   // 太字のない数式＝途中の計算
    if (display) {
      clean = false;                                       // 別行立ての数式は枠の外に残し，枠には答えだけを1行で
      body = body.replace(/\\(begin|end)\{(gathered|aligned|align\*?|gather\*?|split)\}/g, '');
      if (/\\begin\{/.test(body)) return { pre: '', ans: h };            // cases・array など：分けずにこれまでどおり
    }
    const rows = display ? splitRows(body) : [body];
    for (let row of rows) {
      row = row.replace(/&amp;|&(?!(?:lt|gt|amp|quot|#\d+);)/g, '').trim();
      const r = answerPiece(row);
      if (r.calc) clean = false;
      if (r.piece) pieces.push(r.piece);
    }
  }
  const text = h.replace(MATH_SEG, '').replace(/<[^>]+>/g, '').trim();
  if (text.length > 24) clean = false;                     // 長い説明の文も枠の外へ
  if (clean || !pieces.length) return { pre: '', ans: h };
  return { pre: h.replace(MATH_SEG, (m) => m.includes('\\boldsymbol') ? stripBold(m) : m), ans: pieces.map(x => `$${x}$`).join('，') };
}

// 解説を小問ごとの枠に分ける（見出しバー・別解の枠・点線の区切り・答の枠）。
// 区切るのは入れ子の外の改行だけで、数式とタグの中では区切らない。
const SUBQ_HEAD = /^(?:<b>\s*\((\d+)\)\s*<\/b>|\((\d+)\)|<b>\s*\((\d+)\)|（(\d+)）)\s*/;
const SUBQ = /^\s*(?:<b>\s*)?[(（]\d+[)）]/;
export function solutionSections(html) {
  if (!html) return '';
  const lines = []; let cur = '', depth = 0, sep = null;
  // 太字・斜体などの中で改行しているとき（<b>…<br>…</b>）は，行の終わりでいったん閉じ，次の行の頭で開き直す（行ごとにタグの開閉をそろえる）
  const inline = [];
  const re = /\$[^$]*\$|\\\[[\s\S]*?\\\]|<br\b[^>]*>|<\/?([a-zA-Z]+)\b[^>]*>|[^$<\\]+|[\s\S]/g;
  for (const m of html.matchAll(re)) {
    const tok = m[0];
    if (/^<br\b/i.test(tok) && depth === 0) {
      lines.push({ sep, html: cur + inline.map(x => `</${x.tag}>`).reverse().join('') });
      cur = inline.map(x => x.open).join(''); sep = /class="p"/.test(tok) ? 'p' : 'br'; continue;
    }
    const tag = m[1] && m[1].toLowerCase();
    if (tag && /^(div|ol|ul|li|table|tr|td|span|details|p)$/.test(tag) && !tok.endsWith('/>')) {
      depth += tok[1] === '/' ? -1 : 1;
      // 別行立ての数式などの枠（<div>…</div>）の直後に小問の番号が続くときは，そこで行を分ける（番号を行の頭にして見出しにする）
      if (tok[1] === '/' && depth === 0 && /^(div|ol|ul|table)$/.test(tag) && SUBQ.test(html.slice(m.index + tok.length))) {
        cur += tok;
        lines.push({ sep, html: cur + inline.map(x => `</${x.tag}>`).reverse().join('') });
        cur = inline.map(x => x.open).join(''); sep = 'br'; continue;
      }
    }
    else if (tag && depth === 0 && /^(b|strong|em|i|u)$/.test(tag)) {
      if (tok[1] !== '/') inline.push({ tag, open: tok });
      else { const k = inline.map(x => x.tag).lastIndexOf(tag); if (k >= 0) inline.splice(k, 1); }
    }
    cur += tok;
  }
  lines.push({ sep, html: cur });
  const secs = []; let sec = null, next = 1;
  for (const ln of lines) {
    const t = ln.html.replace(/^\s+/, '');
    // 小問の見出しは次の番号の (n) だけ（まとめの「(1)：…」などで区切らない）
    // 番号の形：(1)・<b>(1)</b>・<b>(1) …（太字は残す）・（1）
    let num = t.match(SUBQ_HEAD), keepB = false;
    if (num) { keepB = !!num[3]; num = { 0: num[0], 1: num[1] || num[2] || num[3] || num[4] }; }
    if (num && +num[1] !== next) num = null;
    const alt = t.match(/^<b>\s*(別解[^<]*)<\/b>\s*[：:．.]?\s*/) || t.match(/^（(別解\d*)[：:]\s*/);
    if (num || alt || !sec) {
      if (num) next++;
      const back = sec && sec.kind !== 'bekkai' ? sec : null;
      sec = { head: num ? `(${num[1]})` : alt ? alt[1].trim() : '', kind: alt ? 'bekkai' : '', paren: !!(alt && t.startsWith('（')), lines: [] };
      secs.push(sec);
      if (num || alt) { ln.html = (num && keepB ? '<b>' : '') + t.slice((num || alt)[0].length); ln.sep = null; }
    }
    if (ln.html.trim()) sec.lines.push(ln);
    // 「（別解：…）」は閉じ括弧で枠を終え、続きは元の小問に戻す
    if (sec.paren && /）\s*$/.test(ln.html)) {
      ln.html = ln.html.replace(/）\s*$/, '');
      sec.paren = false;
      const prev = secs.slice(0, -1).reverse().find(x => x.kind !== 'bekkai');
      sec = { head: '', kind: 'cont', lines: [], ofHead: prev ? prev.head : '' };
      secs.push(sec);
    }
  }
  const lineHTML = (h) => {
    // 「<b>答：…</b>」のように太字が答えまで続くときは，「答：」だけを外して太字は残す（タグの開閉をそろえる）
    const a = h.replace(/^\s*(<b>)?答[：:](<\/b>)?\s*/, (all, ob, cb) => ob && !cb ? '<b>' : '');
    const box = (x) => `<div class="ansrow"><span class="al">答</span><span class="aa">${x}</span></div>`;
    if (a !== h) return box(a);
    // 太字はふつう答えの印。ただし \boldsymbol u・\boldsymbol{v} のような1文字はベクトルの記号なので，それだけの文は答えにしない
    if (!/\\boldsymbol/.test(h) || !ANSWER_BOLD.test(h.replace(/\\boldsymbol\s*(\{\s*[A-Za-z]\s*\}|[A-Za-z](?![A-Za-z]))/g, ''))) return h;
    const { pre, ans } = splitAnswerLine(h);
    return pre ? `${pre}${box(ans)}` : box(ans);
  };
  return secs.filter(x => x.lines.length || (x.head && x.kind !== 'cont')).map(x => {
    let body = '';
    x.lines.forEach((ln, i) => {
      const h = lineHTML(ln.html), box = h.startsWith('<div class="ansrow">');
      if (i) body += ln.sep === 'p' ? '<hr class="sdash">' : box || body.endsWith('</div>') ? '' : '<br>';
      body += h;
    });
    return `<section class="solsec${x.kind ? ' ' + x.kind : ''}${x.head ? '' : ' nohead'}"${x.kind === 'bekkai' ? ' aria-label="別解"' : ''}>${x.head ? `<div class="sh">${x.head}</div>` : ''}<div class="sb">${body}</div></section>`;
  }).join('');
}

// ---------- 横にはみ出す等号の連なりを、表示するときに縦にそろえる（ozl.jp に倣う・データは変えない）
// 例：A=B=C=D は、画面に収まらないときだけ
//   案1  A &= B \\ &= C \\ &= D      （左辺の右に「= …」を縦にそろえる）
//   案2  &A \\ &\quad= B \\ &\quad= C  （左辺を1行目に置き、「= …」を字下げして並べる）
// のどちらかで描き直す。かっこ・{}・\left..\right の中の記号では分けない。
// 2つ以上の式を並べた物（\quad・カンマ・句読点）、文を含む物（\text）、⟺・⟹ でつないだ推論、すでに整列した物は分けない。
const CHAIN_RELS = [':=', '=:', '\\fallingdotseq', '\\leqq', '\\geqq', '\\equiv', '\\leq', '\\geq', '\\neq', '\\le', '\\ge', '\\ne', '\\lt', '\\gt', '=', '<', '>'];
const CHAIN_SKIP = /\\(?:quad|qquad|text|mbox|hbox|begin|end|tag|label|hspace|iff|implies|impliedby|Leftrightarrow|Longleftrightarrow|Rightarrow|Longrightarrow|Leftarrow|therefore|because|\\)|&|[，、。；;]/;   // ⟺・⟹ でつないだ推論の列も分けない
export function splitChain(tex) {
  let t = String(tex || '').trim(), tail = '', bold = false;
  // 終わりのカンマ（a=b=c, のように文の途中の式）は、最後の行の後ろに付け直す
  const cm = /(?:\s|\\[ ,;!])*([,，])\s*$/.exec(t);
  if (cm) { tail = cm[1]; t = t.slice(0, cm.index).trim(); }
  // 全体を太字にした答え \boldsymbol{A=B=C}. は、中を分けてから各辺を太字にする
  const bm = /^\\boldsymbol\{([\s\S]*)\}\s*([.．]?)$/.exec(t);
  if (bm && !tail && closesAtEnd(bm[1])) { t = bm[1].trim(); tail = bm[2]; bold = true; }
  if (!t || CHAIN_SKIP.test(t)) return null;
  const parts = []; let depth = 0, lr = 0, last = 0, i = 0;
  while (i < t.length) {
    const c = t[i];
    if (c === '\\') {
      if (t.startsWith('\\left', i) && !/[a-zA-Z]/.test(t[i + 5] || '')) { lr++; i += 5; continue; }
      if (t.startsWith('\\right', i) && !/[a-zA-Z]/.test(t[i + 6] || '')) { lr--; i += 6; continue; }
      // 集合の \{ \}・\langle \rangle・\lvert \rvert もかっことして数える（{x | x ≦ 1} の中で分けない）
      if (t[i + 1] === '{') { depth++; i += 2; continue; }
      if (t[i + 1] === '}') { depth--; i += 2; continue; }
      const open = /^\\(?:langle|lvert|lVert|lbrace|lfloor|lceil)(?![a-zA-Z])/.exec(t.slice(i));
      if (open) { depth++; i += open[0].length; continue; }
      const close = /^\\(?:rangle|rvert|rVert|rbrace|rfloor|rceil)(?![a-zA-Z])/.exec(t.slice(i));
      if (close) { depth--; i += close[0].length; continue; }
    }
    if (c === '{' || c === '(' || c === '[') depth++;
    else if (c === '}' || c === ')' || c === ']') depth--;
    else if (depth === 0 && lr === 0) {
      if (c === ',') return null;   // a=1, b=2 のように式を並べた物
      if (c === ':' && t[i + 1] !== '=') return null;   // 「1<t<2: S=…」のように条件と式を「:」で並べた物（:= は下で1つの記号）
      const r = CHAIN_RELS.find(r => t.startsWith(r, i) && !(r[0] === '\\' && /[a-zA-Z]/.test(t[i + r.length] || '')));
      if (r && !(c === '\\' && r.length === 1)) { parts.push([t.slice(last, i).trim(), r]); last = i + r.length; i += r.length; continue; }
    }
    if (c === '\\') { const m = /^\\[a-zA-Z]+/.exec(t.slice(i)); i += m ? m[0].length : 2; continue; }
    i++;
  }
  if (depth !== 0 || lr !== 0) return null;
  parts.push([t.slice(last).trim(), null]);
  if (parts.length < 3 || parts.some(([s]) => !s)) return null;   // 関係記号が2つ以上・どの辺も空でない
  const w = (x) => bold ? `\\boldsymbol{${x}}` : x;
  parts[parts.length - 1][0] = w(parts[parts.length - 1][0]) + tail;
  for (let k = 0; k < parts.length - 1; k++) { parts[k][0] = w(parts[k][0]); parts[k][1] = w(parts[k][1]); }
  const rest = parts.slice(1);
  const a = `\\begin{aligned}${parts[0][0]} &${parts[0][1]} ${rest.map(([s, r], k) => s + (r ? ` \\\\ &${r} ` : '')).join('')}\\end{aligned}`;
  const b = `\\begin{aligned}&${parts[0][0]} ${parts.slice(0, -1).map(([, r], k) => ` \\\\ &\\quad ${r} ${parts[k + 1][0]}`).join('')}\\end{aligned}`;
  return [a, b];
}
// \boldsymbol{ の { が、最後の } で閉じる（途中で閉じて別の式が続く \boldsymbol{a}=\boldsymbol{b} ではない）
function closesAtEnd(inner) {
  let d = 0;
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] === '\\') { i++; continue; }
    if (inner[i] === '{') d++; else if (inner[i] === '}' && --d < 0) return false;
  }
  return d === 0;
}

// root の中の別行の式で、横にはみ出す物だけを描き直す。katex は window.katex を渡す。
// 元の TeX は data-chain-tex に残し、幅が変わったら refitDisplayMath で元に戻してから測り直す。
export function fitDisplayMath(root, katex) {
  if (!root || !katex) return 0;
  let changed = 0;
  for (const kd of root.querySelectorAll('.katex-display')) {
    if (kd.dataset.chainChecked) continue;
    const box = kd.clientWidth;
    if (!box) continue;   // 隠れている：見えるようになってから測る
    kd.dataset.chainChecked = '1';
    const inner = kd.querySelector('.katex'); if (!inner || inner.scrollWidth <= box + 1) continue;
    const src = kd.dataset.chainTex || kd.querySelector('annotation[encoding="application/x-tex"]')?.textContent;
    const vs = splitChain(src); if (!vs) continue;
    let best = null;
    for (const v of vs) {
      const tmp = document.createElement('span');
      try { katex.render(v, tmp, { displayMode: true, throwOnError: true }); } catch { continue; }
      const nd = tmp.querySelector('.katex-display'); if (!nd) continue;
      let w = Infinity;
      kd.replaceWith(nd);
      try { w = nd.querySelector('.katex')?.scrollWidth ?? Infinity; } finally { nd.replaceWith(kd); }
      if (!best || w < best.w) best = { nd, w };
      if (w <= box + 1) break;   // 収まった案で決める（案1を先に試す）
    }
    if (best && best.w < inner.scrollWidth) {
      best.nd.dataset.chainTex = src; best.nd.dataset.chainChecked = '1';
      kd.replaceWith(best.nd); changed++;
    }
  }
  return changed;
}
// 画面の幅が変わったとき（回転など）：描き直した式を元の1行に戻し、もう一度測る
export function refitDisplayMath(root, katex) {
  if (!root || !katex) return;
  for (const nd of root.querySelectorAll('.katex-display[data-chain-tex]')) {
    const tmp = document.createElement('span');
    try { katex.render(nd.dataset.chainTex, tmp, { displayMode: true, throwOnError: false }); } catch { continue; }
    const kd = tmp.querySelector('.katex-display'); if (kd) nd.replaceWith(kd);
  }
  root.querySelectorAll('.katex-display[data-chain-checked]').forEach(e => { delete e.dataset.chainChecked; });
  fitDisplayMath(root, katex);
}

// 横にスクロールする式・答えの欄・表・計算の式は、キーボードでも動かせるように焦点を受けられるようにする（WCAG 2.1.1）
// Safari はスクロールする箱に自動では焦点を移さないので、はみ出しているあいだだけ tabindex=0 を付ける。
const SCROLLERS = '.katex-display, .aa, .qhtml .tbl, .tech-formula .formula, .drill .dq, .dans, .drows .dr-q';
export function markScrollable(root) {
  if (!root?.querySelectorAll) return;
  const list = [...root.querySelectorAll(SCROLLERS)]; if (root.matches?.(SCROLLERS)) list.unshift(root);
  for (const e of list) {
    if (!e.clientWidth) continue;   // 隠れている：測れない
    const over = e.scrollWidth > e.clientWidth + 1 && !e.querySelector('a[href],button,input,select,textarea');
    if (over && !e.hasAttribute('tabindex')) { e.tabIndex = 0; e.dataset.scrollFocus = '1'; }
    else if (!over && e.dataset.scrollFocus) { e.removeAttribute('tabindex'); delete e.dataset.scrollFocus; }
  }
}
