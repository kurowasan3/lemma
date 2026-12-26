// 解説の表示の組み立て（DOM を使わない純粋な関数。tools/solution_stats.mjs からも読む）
export const FILE_VERSION = '0.70.15';

// 解説を読みやすく：文の終わりで改行し、∫・Σ・lim を大きく表示する
export function bigOps(html) {
  return html.replace(/\$([^$]+)\$/g, (m, body) => /\\(int|iint|sum|prod|lim)\b/.test(body) && !/\\displaystyle/.test(body) ? `$\\displaystyle ${body}$` : m);
}
// 場合分けの書き方（ozl.jp の解説に倣う）：
//   ・場合の番号 (i)(ii)…・(ア)(イ)…・[1][2]… が文の途中（「，」「：」の後）で始まるときは，そこで改行して行の頭に置く
//     （「(i) より」「(ii) の」のように前の場合を指すときは改行しない）
//   ・場合の行の「…のとき，」「…の場合，」で改行し，条件を1行，その場合の計算を次の行に置く
//   ・番号の無い「…のとき，」も，同じ段落に2つ以上並ぶとき（場合分け）だけ同じように改行する
// 文章（データ）は変えない。表示のときの改行だけ。
const CASE_LABEL = String.raw`(?:\((?:i{1,3}|iv|vi{0,3}|ix|x)\)|\([アイウエオ]\)|（[アイウエオ]）|\[\d\]|［\d］)`;
const REF_AFTER = '(?:[よのはをでにとがやも・，、）)〜～~\\-]|または|かつ)';
function caseLines(t, keep) {
  const isLineTag = (k) => /^<(br|\/?li|\/?ul|\/?ol|\/?div|\/?p)\b/i.test(keep[+k]);
  const isPara = (k) => /^<br\b[^>]*class="p"|^<\/?(ul|ol|div|p)\b/i.test(keep[+k]);
  // 1) 文の途中の場合の番号の前で改行
  t = t.replace(new RegExp(String.raw`([，、：:])\s*(${CASE_LABEL})(?=\s*(?:\u0000\d+\u0000|[^\s\u0000]))(?!\s*${REF_AFTER})`, 'g'), '$1<br>$2');
  // 2) 行ごとに「…のとき，」「…の場合，」の後で改行
  const parts = t.split(/(<br>|\u0000\d+\u0000)/);
  // 行の頭か：直前の区切りが <br>・行を作るタグ・文字列の頭
  const out = []; let atStart = true, para = [];
  const flush = () => {
    const unl = para.filter(x => !x.lab);
    for (const x of para) if (x.lab || unl.length >= 2) out[x.at] = out[x.at].replace(x.cut, x.cut + '<br>');
    para = [];
  };
  const CLAUSE = new RegExp(String.raw`^(\s*)(${CASE_LABEL}\s*)?((?:\u0000\d+\u0000|[^，、。．<\u0000]){1,40}?)(のとき|とき|の場合|場合)([，、])`);
  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i];
    if (seg === '<br>') { out.push(seg); atStart = true; continue; }
    const m = seg.match(/^\u0000(\d+)\u0000$/);
    if (m) {
      out.push(seg);
      if (isPara(m[1])) flush();
      if (isLineTag(m[1])) atStart = true;
      continue;
    }
    out.push(seg);
    if (!atStart || !seg.trim()) { if (seg.trim()) atStart = false; continue; }
    // 行の頭の断片：数式の置き場所をまたぐので，次の区切り（<br>・行を作るタグ）までをつなげて調べる
    let j = i, line = '';
    while (j < parts.length && parts[j] !== '<br>' && !(parts[j].match(/^\u0000(\d+)\u0000$/) && isLineTag(parts[j].slice(1, -1)))) { line += parts[j]; j++; }
    const c = line.match(CLAUSE);
    // 改行の後が「(3) より」のような小問の番号なら改行しない（小問の見出しと取り違えるため）
    if (c && !/^(この|その|あの|どの|こ|そ)$/.test(c[3].trim()) && !/^\s*[（(]\d+[)）]/.test(line.slice(c[0].length))) {
      // 改行は「，」の直後。その「，」がこの断片 seg の中にあるときだけ（数式の後の断片なら，その断片に付ける）
      const cut = c[0];
      let acc = '', k = i;
      for (; k < j; k++) { if ((acc + parts[k]).length >= cut.length) break; acc += parts[k]; }
      const local = cut.slice(acc.length);
      // out は parts と同じ並びなので，断片の番号 k がそのまま out の番号（段落の終わりで付けるときには out に入っている）
      para.push({ lab: !!c[2], at: k, cut: local });
    }
    atStart = false;
  }
  flush();
  return out.join('');
}

export function formatSolution(html) {
  if (!html) return '';
  const keep = [];
  // 数式とタグを退避してから、文末の「．」「。」の後で改行
  let t = html.replace(/\$[^$]*\$|\\\[[\s\S]*?\\\]|<[^>]+>/g, (m) => { keep.push(m); return `\u0000${keep.length - 1}\u0000`; });
  t = t.replace(/([．。])(?=\s*[^\s<\u0000)）」』．。,，、]|\s*\u0000\d+\u0000\s*[^<\s])/g, '$1<br>');
  t = caseLines(t, keep);
  t = t.replace(/\u0000(\d+)\u0000/g, (_, k) => keep[+k]);
  // 「以上より，」「以上から，」が行の頭にあるときは，それだけで1行にする（まとめの前で区切る）
  t = t.replace(/(^|<br\b[^>]*>|<li>)(\s*以上(?:より|から)[，、])\s*(?!$)/g, '$1$2<br>');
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
