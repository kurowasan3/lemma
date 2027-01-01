// はじめの設定（オンボーディング）：既習範囲・学力の目安（自己申告）・学習開始地点の提案・使い方の案内（v0.71.0）
//   前半（データと提案）は画面に触らない純関数（Node でテストする：tests/onboarding.test.mjs）。
//   後半（renderOnboarding・ツアー）は app.js から ctx を受け取って画面を作る。
//   方針：
//     ・回答は state.onboarding に置き、学習記録（log・problems・pstat・cards）とは別に持つ。客観的な定着度としては使わない
//     ・単元は問題データの分野ID（content/taxonomy.json の key。例 I-01）で持つ。名前は持たない（分類が変わっても回答を残す）
//     ・未回答は「未習」とみなさない。「覚えていない」も未習と別に残す
//     ・学力の目安は自己申告。出題を制限しない。提案の目安にだけ使う
//     ・既存の利用者（記録がある・ログインしている）には自動では出さない。設定から開く
import { LEVELS } from './catalog.js';

export const FILE_VERSION = '0.71.0';
export const OB_VERSION = 1;

// 既習範囲の5つの状態。「一通り学習済み」と「得意」は別（学んだことと、解けることは違う）
export const RANGE_STATES = [
  { id: 'none', label: '未習', short: '未習', desc: 'まだ学んでいない' },
  { id: 'learning', label: '学習中', short: '学習中', desc: '今、授業や自習で学んでいるところ' },
  { id: 'done', label: '一通り学習済み', short: '学習済', desc: 'ひととおり学んだ（身についたかどうかは別）' },
  { id: 'strong', label: '得意', short: '得意', desc: '学んだうえで、問題を解く自信がある' },
  { id: 'unsure', label: '覚えていない・判断できない', short: '不明', desc: '学んだかどうか覚えていない、または判断できない' },
];
export const RANGE_IDS = RANGE_STATES.map(s => s.id);
export const rangeLabel = (id) => (RANGE_STATES.find(s => s.id === id) || {}).label || '未回答';

// 学力の目安（自己申告）。問題の難易度・内容の性質で説明する（大学名・偏差値は使わない）
export const SELF_LEVELS = [
  { id: 'basic', label: '基礎', desc: '基本的な定義・公式・計算方法を理解し、標準的な例題を解くことを目指す段階' },
  { id: 'standard', label: '標準', desc: '典型問題を自力で解き、複数の基本事項を組み合わせられる段階' },
  { id: 'applied', label: '応用', desc: '典型問題から一歩進んだ問題や、複数の分野にまたがる問題に取り組める段階' },
  { id: 'advanced', label: '発展', desc: '難しい入試問題や、複雑な論証・発想を必要とする問題に取り組む段階' },
  { id: 'explore', label: '数学探究', desc: '大学数学につながる内容や、定理の証明・数学的な構造・発展的な考察にも関心がある段階' },
  { id: 'unknown', label: 'わからない', desc: '今の自分の段階を判断できない' },
];
export const SELF_IDS = SELF_LEVELS.map(s => s.id);
export const selfLabel = (id) => (SELF_LEVELS.find(s => s.id === id) || {}).label || '未回答';
// 自己申告の目安 → 問題の難易度の中心（LEVELS の 0〜5 の間の位置）。わからない・未回答は「基礎〜入試基礎」
const SELF_CENTER = { basic: 0.5, standard: 1.5, applied: 2.5, advanced: 3.5, explore: 4.5 };

// 進む順（中断したらこの段から再開する）
export const STEPS = ['intro', 'range', 'level', 'suggest', 'tour', 'first', 'done'];
export const STEP_NAMES = { intro: 'はじめに', range: '学んだ範囲', level: '学力の目安', suggest: '始める所', tour: '使い方', first: '最初の問題', done: '完了' };

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const fin = (v) => typeof v === 'number' && Number.isFinite(v);

export function emptyOnboarding(now = Date.now()) {
  return { v: OB_VERSION, status: 'active', step: 'intro', startedAt: now, updatedAt: now, doneAt: null, range: {}, level: null, suggestion: null, tour: { i: 0, done: false } };
}

// 読み込んだ値を正しい形にそろえる（壊れた項目は捨て、残せるものは残す）。版が新しすぎる値は形を変えずに返す
export function normalizeOnboarding(ob) {
  if (!isObj(ob)) return null;
  const v = Number.isInteger(ob.v) ? ob.v : 1;
  if (v > OB_VERSION) return { ...ob, newer: true };
  const out = emptyOnboarding(fin(ob.startedAt) ? ob.startedAt : 0);
  out.status = ['active', 'done', 'dismissed'].includes(ob.status) ? ob.status : 'active';
  out.step = STEPS.includes(ob.step) ? ob.step : 'intro';
  out.updatedAt = fin(ob.updatedAt) ? ob.updatedAt : out.startedAt;
  out.doneAt = fin(ob.doneAt) ? ob.doneAt : null;
  // 既習範囲：分野IDごとに { s, t }。分野IDが今の分類に無くても消さない（分類が戻ったとき・別の版のために残す）
  if (isObj(ob.range)) for (const [k, r] of Object.entries(ob.range)) {
    if (typeof k === 'string' && k && isObj(r) && RANGE_IDS.includes(r.s)) out.range[k] = { s: r.s, t: fin(r.t) ? r.t : out.updatedAt };
  }
  if (isObj(ob.level) && SELF_IDS.includes(ob.level.v)) out.level = { v: ob.level.v, t: fin(ob.level.t) ? ob.level.t : out.updatedAt };
  if (isObj(ob.suggestion) && (ob.suggestion.field === null || typeof ob.suggestion.field === 'string') && Array.isArray(ob.suggestion.levels)) {
    const lv = ob.suggestion.levels.filter(x => Number.isInteger(x) && x >= 0 && x <= 5);
    if (lv.length) out.suggestion = { field: ob.suggestion.field, levels: lv, at: fin(ob.suggestion.at) ? ob.suggestion.at : out.updatedAt, accepted: !!ob.suggestion.accepted };
  }
  if (isObj(ob.tour)) out.tour = { i: Number.isInteger(ob.tour.i) && ob.tour.i >= 0 ? ob.tour.i : 0, done: !!ob.tour.done };
  return out;
}

// 既習範囲を書く。s が null なら未回答に戻す。keys は分野IDの配列（一括指定）
export function setRange(ob, keys, s, now = Date.now()) {
  if (s !== null && !RANGE_IDS.includes(s)) throw new Error(`既習範囲の状態 ${s} は使えません`);
  const range = { ...ob.range };
  for (const k of keys) { if (s === null) delete range[k]; else range[k] = { s, t: now }; }
  return { ...ob, range, updatedAt: now };
}
export function setLevel(ob, v, now = Date.now()) {
  if (v !== null && !SELF_IDS.includes(v)) throw new Error(`学力の目安 ${v} は使えません`);
  return { ...ob, level: v === null ? null : { v, t: now }, updatedAt: now };
}
export function setStep(ob, step, now = Date.now()) {
  if (!STEPS.includes(step)) throw new Error(`段 ${step} はありません`);
  return { ...ob, step, status: ob.status === 'dismissed' ? 'active' : ob.status, updatedAt: now };
}
// 最初からやり直す（回答は残す。各画面で変えられる）
export const restart = (ob, now = Date.now()) => ({ ...ob, status: 'active', step: 'intro', tour: { i: 0, done: false }, updatedAt: now });
export const finish = (ob, now = Date.now()) => ({ ...ob, status: 'done', step: 'done', doneAt: ob.doneAt || now, updatedAt: now });
export const dismiss = (ob, now = Date.now()) => ({ ...ob, status: ob.status === 'done' ? 'done' : 'dismissed', updatedAt: now });

// 回答の集計。fields は [{ key, subject, name }]（融合などの対象外の分野は渡さない）
export function rangeSummary(ob, fields) {
  const out = { none: [], learning: [], done: [], strong: [], unsure: [], unanswered: [] };
  for (const f of fields) {
    const r = ob && ob.range && ob.range[f.key];
    (r ? out[r.s] : out.unanswered).push(f);
  }
  return out;
}

// 既習範囲の対象にする分野：問題データの分野のうち、教科（数I〜数C）に属するもの。融合は対象外
export const rangeFields = (fields) => fields.filter(f => f.subject !== '融合');

// 学習開始地点の提案（簡易的な目安。学力の判定ではない）
//   count(fieldKey | null, levels) → その条件で出せる問題の数（0 なら別の条件にする）
//   戻り値：{ field: 分野ID | null（分野を混ぜる）, levels: [..], reasons: [文], basis }
export function suggestStart(ob, fields, count = () => 1) {
  const fs = rangeFields(fields);
  const sum = rangeSummary(ob, fs);
  const self = ob && ob.level ? ob.level.v : null;
  const center = SELF_CENTER[self];
  const reasons = [];
  const lvName = (lv) => lv.map(k => LEVELS[k]).join('・');
  // 難易度の幅：中心から下に1つ上に1つ（0〜5 に収める）。中心が無ければ 基礎〜入試基礎
  const around = (c) => {
    if (c === undefined) return [0, 1, 2];
    const lo = Math.max(0, Math.min(4, Math.floor(c)));
    return [lo, lo + 1];
  };
  let field = null, basis, c = center;
  if (sum.learning.length) {
    field = sum.learning[0]; basis = 'learning';
    c = center === undefined ? undefined : Math.max(0.5, center - 1);
    reasons.push(`「${field.name}」を学習中と答えたので、いま学んでいる分野の演習から始めます。`);
    if (center !== undefined) reasons.push(`学習中の分野なので、選んだ目安（${selfLabel(self)}）より1段やさしい難易度にしています。`);
  } else if (sum.done.length) {
    field = sum.done[0]; basis = 'done';
    if (c === undefined) c = 1.5;   // 標準・入試基礎：学んだ内容の確認
    reasons.push(`「${field.name}」を一通り学習済みと答えたので、この分野で${center === undefined ? '標準的な問題による確認' : '選んだ目安に合う難易度の問題'}から始めます。`);
    if (sum.done.length > 1) reasons.push(`一通り学習済みの分野は ${sum.done.length} あります。ほかの分野はホームの「分野から選ぶ」から選べます。`);
  } else if (sum.strong.length) {
    field = sum.strong[0]; basis = 'strong';
    c = Math.min(4.5, (center === undefined ? 1.5 : center) + 1);
    reasons.push(`「${field.name}」を得意と答えたので、1段難しい問題への挑戦を提案します。`);
  } else if (sum.none.length) {
    field = sum.none[0]; basis = 'none';
    c = 0.5;
    reasons.push(`答えた分野はどれも未習なので、教科書の順で最初の「${field.name}」を基礎の問題から始めます。`);
  } else {
    basis = 'nothing';
    reasons.push(sum.unsure.length ? '学んだかどうか判断できない分野だけなので、分野を混ぜた問題で様子を見ます。' : '学んだ範囲の回答がないので、分野を混ぜた問題から始めます。');
  }
  let levels = around(c);
  if (self === 'explore') reasons.push('数学探究を選んだので、大学数学につながる「数学探究」の問題もあります。難易度を「数学探究」にすれば、その問題だけを解けます。');
  if (self === 'unknown' || self === null) reasons.push(`学力の目安は${self === null ? '未回答' : '「わからない」'}なので、難易度は ${lvName(levels)} にしています。解いてみて、易しすぎる・難しすぎると感じたら変えてください。`);
  else if (basis !== 'learning' && basis !== 'strong' && basis !== 'none') reasons.push(`学力の目安（自己申告）は「${selfLabel(self)}」なので、難易度は ${lvName(levels)} にしています。`);
  // 出せる問題がなければ広げる（分野だけ → 難易度を全部 → 分野を混ぜる）
  const key = field ? field.key : null;
  if (!count(key, levels)) {
    const wide = [...new Set([Math.max(0, levels[0] - 1), ...levels, Math.min(5, levels[levels.length - 1] + 1)])];
    if (count(key, wide)) levels = wide;
    else if (count(key, [0, 1, 2, 3, 4, 5])) levels = [0, 1, 2, 3, 4, 5];
    else { field = null; }
  }
  reasons.push('これは回答をもとにした最初の目安です。実際に解いた結果で、出題の難易度や分野はいつでも変えられます。');
  return { field: field ? field.key : null, levels, reasons, basis };
}

// 新しい利用者か（オンボーディングを自動で出してよいか）。記録・ブックマーク・計算の記録・中断中の演習・ログインのどれかがあれば既存の利用者
export function isNewUser(state, { loggedIn = false, hasSession = false } = {}) {
  if (loggedIn || hasSession) return false;
  if (!state) return true;
  const n = (o) => (isObj(o) ? Object.keys(o).length : 0);
  if ((state.log || []).length || n(state.problems) || n(state.pstat) || n(state.cards) || n(state.bookmarks) || n(state.explains)) return false;
  if (isObj(state.drill) && ((state.drill.log || []).length || n(state.drill.best))) return false;
  // 設定を変えた・グラフを書いた・連続日数がある：使ったことのある人
  if (state.settingsAt || state.resetAt || (state.streak && state.streak.last)) return false;
  if (['graphExprs', 'graph3Exprs', 'graphCExprs', 'graphVExprs'].some(k => state[k] != null)) return false;
  return true;
}
// 起動時に自動で開くか：まだ一度も始めていない新しい利用者、または途中でアプリを閉じた人
export function shouldAutoOpen(state, opts = {}) {
  const ob = state && normalizeOnboarding(state.onboarding);
  // 途中で閉じた人：まだ問題を解いていなければ続きから出す（解き始めていたら、ホームの「続ける」の案内だけにする）
  if (ob) return ob.status === 'active' && !ob.newer && !((state.log || []).length) && !opts.hasSession;
  return isNewUser(state, opts);
}

// ---------------------------------------------------------------- 使い方の案内（ツアー）
// 1画面に1つの機能。実際の画面を開き、その部品を枠で示す（sel が無い・見つからないときは説明だけ）。
// 書いてあるのは、このアプリに実際にある機能だけ（PDF の書き出しなど、無い機能は書かない）。
export const TOUR = [
  { hash: '#today', sel: '#todaygo', title: '今日の演習', text: '「今日の演習を始める」を押すと、新しい問題と復習の時期が来た問題を、分野を混ぜて出します。どの解法を使うかを見抜く練習になります。' },
  { hash: '#today', sel: '#lvq', title: '難易度を選ぶ', text: '基礎〜数学探究の6段階のボタンで、出す問題の難易度を選びます。1回押すとその難易度だけ、もう一度押すとすべてに戻ります。右端のボタンで問題数や、複数の難易度の組み合わせを選べます。' },
  { hash: '#today', sel: '.field-cell', title: '分野から探す', text: '「分野から選ぶ」で分野を押すと、その分野の問題をすぐに解き始めます。数字は「解いた問題 / 選んでいる難易度の問題の数」です。' },
  { hash: '#today', sel: '#sform', title: '問題を探す', text: '言葉（例：漸化式）や問題番号で探せます。検索の画面では、分野や難易度で絞り込めます。問題を押すとその問題を解けます。' },
  { hash: '#today', sel: null, title: '問題の解き方', text: '問題は紙と鉛筆で解きます。答えを入力する問題は入力して「判定」、証明などは自己採点です。答え合わせの前に「自信」を選びます。そのあと正解・不正解と、解説を確かめて次の問題へ進みます。答えの形式（記述式・選択式・自己採点）は設定で変えられます。' },
  { hash: '#today', sel: null, title: 'ヒントと解説', text: '詰まったら「ヒント」で考え方だけを見られます（答えは出しません）。まず自力で考え、それでも解けなかったら解説を読み、どこで止まったかを確かめてから、後で解き直すのがおすすめです。' },
  { hash: '#today', sel: '#techlink', title: '解法カード', text: '問題の解き方の型（解法）を1枚ずつのカードにまとめています。「解法から選ぶ」でカードを開くと、その解法を使う問題を解けます。解いた結果から、解法ごとの身につき具合を記録します。' },
  { hash: '#today', sel: null, title: '復習', text: '解けなかった問題や自信のなかった問題は早めに、解けた問題は間をあけて、解き直す時期を決めます。時期が来るとホームに「復習待ち」が出て、押すとその問題だけを解けます。' },
  { hash: '#map', sel: 'main h1', title: '定着度（学習記録）', text: '下のメニューの「定着度」で、分野ごとの身につき具合、日ごとに解いた数、問題ごとの最後の結果を見られます。自信と結果のずれもここで確かめられます。' },
  { hash: '#graph', sel: '.gmode', title: 'グラフ', text: '下のメニューの「グラフ」で、平面・空間・複素数平面のグラフをかけます。「空間の断面」では立体を平面で切った様子を見られます。問題によっては、演習中のメニューから問題の図やグラフを開けます。' },
  { hash: '#drill', sel: null, title: '計算トレーニング', text: '下のメニューの「計算」で、微分・積分などの計算問題をその場で作って、自動で採点します。' },
  { hash: '#settings', sel: '#onbset', title: '設定', text: '答えの形式・画面のテーマ・学習記録の書き出しはここで変えます。「はじめの設定」から、学んだ範囲・学力の目安の変更や、この案内のやり直しができます。' },
];

// ---------------------------------------------------------------- 画面
// ctx：{ state, save, esc, toast, math, FIELDS, subjectsWithFields, subjLabel, pool, cur, pickPractice, startSession, levelsLabel, route, view }
export function getOb(ctx) {
  const ob = normalizeOnboarding(ctx.state.onboarding);
  return ob || emptyOnboarding();
}
export function putOb(ctx, ob) { ctx.state.onboarding = ob; ctx.save(); }

// #welcome（流れの今の段）・#welcome=<段>（その段を開く）・#welcome=<段>&edit（設定から開いた：終わったら設定に戻る）
export function renderOnboarding(ctx, arg = '') {
  const [stepArg, flag] = arg.split('&');
  const edit = flag === 'edit';
  let ob = getOb(ctx);
  if (ob.newer) { ctx.view.innerHTML = '<div class="fade-in"><h1>はじめの設定</h1><p>新しい版のアプリで作った設定です。アプリを更新してください。</p></div>'; return; }
  // 設定から開いた：まだ記録が無ければ「自分で閉じた」扱いで作る（起動時に自動で出さない）
  if (edit && !ctx.state.onboarding) { ob = { ...ob, status: 'dismissed' }; putOb(ctx, ob); }
  let step = STEPS.includes(stepArg) ? stepArg : ob.step;
  if (edit && (step === 'intro' || step === 'first' || step === 'done')) step = 'range';
  if (step === 'tour') return startTour(ctx, edit);
  if (!edit && (!ctx.state.onboarding || ob.step !== step)) { ob = setStep(ob, step); putOb(ctx, ob); }
  const E = ctx.esc;
  const flow = STEPS.filter(s => s !== 'done');
  const idx = flow.indexOf(step);
  const head = (title) => `
    <div class="ob-head">
      <div class="ob-progress" role="progressbar" aria-label="はじめの設定の進み具合" aria-valuemin="1" aria-valuemax="${flow.length}" aria-valuenow="${Math.max(1, idx + 1)}" aria-valuetext="${flow.length}段中 ${Math.max(1, idx + 1)}段目：${STEP_NAMES[step]}">
        ${flow.map((s, i) => `<span class="${i < idx ? 'done' : i === idx ? 'on' : ''}"></span>`).join('')}
      </div>
      <div class="kicker">${edit ? '設定' : `はじめの設定 ${Math.max(1, idx + 1)} / ${flow.length}`}</div>
      <h1 id="obh" tabindex="-1">${title}</h1>
    </div>`;
  const nav = ({ back = true, next = '次へ', skip = true, nextDisabled = false } = {}) => edit
    ? `<div class="ob-nav"><button class="btn primary" id="obdone">保存して設定に戻る</button></div>`
    : `<div class="ob-nav">
        ${back ? '<button class="btn ghost" id="obback">戻る</button>' : '<span></span>'}
        <button class="btn primary" id="obnext" ${nextDisabled ? 'disabled' : ''}>${next}</button>
      </div>
      ${skip ? '<button class="linkbtn ob-skip" id="obskip">はじめの設定をやめてホームへ（設定からいつでも再開できます）</button>' : ''}`;
  const goStep = (s) => { ob = setStep(getOb(ctx), s); putOb(ctx, ob); if (location.hash !== '#welcome') location.hash = '#welcome'; else renderOnboarding(ctx); };
  const backTo = () => { if (idx > 0) goStep(flow[idx - 1]); };
  const bindNav = (nextStep, beforeNext) => {
    ctx.$('#obback')?.addEventListener('click', backTo);
    ctx.$('#obnext')?.addEventListener('click', () => { if (beforeNext && beforeNext() === false) return; goStep(nextStep); });
    ctx.$('#obskip')?.addEventListener('click', () => { putOb(ctx, dismiss(getOb(ctx))); location.hash = '#today'; });
    ctx.$('#obdone')?.addEventListener('click', () => { if (beforeNext && beforeNext() === false) return; location.hash = '#settings'; });
    ctx.$('#obh')?.focus({ preventScroll: true });
  };
  const V = ctx.view;

  if (step === 'intro') {
    V.innerHTML = `<div class="fade-in ob">
      ${head('Lemma へようこそ')}
      <div class="panel ob-text">
        <p><b>Lemma は、高校数学（入試数学）の問題を解きながら、解き方の型を身につけるアプリです。</b></p>
        <p>はじめに、次のことを聞かせてください（3分ほど）。</p>
        <ul>
          <li><b>学んだことのある範囲</b>：分野ごとに「未習」「学習中」などを選びます。自分に合った始める所を探すのに使います。</li>
          <li><b>学力の目安</b>：今の自分の段階を、あなた自身の感覚で選びます。問題の難易度の目安にします。</li>
        </ul>
        <p>そのあと、アプリの主な使い方を案内し、最初の問題まで進みます。</p>
        <p class="muted">どの質問も答えなくて構いません。回答は成績の判定には使わず、あとから設定で変えられます。</p>
      </div>
      ${nav({ back: false, next: '始める' })}
    </div>`;
    return bindNav('range');
  }

  if (step === 'range') {
    const subs = ctx.subjectsWithFields().filter(s => s.name !== '融合');
    const fields = subs.flatMap(s => s.fields);
    let onlyBlank = false;
    const draw = () => {
      ob = getOb(ctx);
      const sum = rangeSummary(ob, fields);
      const answered = fields.length - sum.unanswered.length;
      const chip = (f, r) => RANGE_STATES.map(s => `<button type="button" class="tog ob-st st-${s.id} ${r && r.s === s.id ? 'on' : ''}" data-f="${E(f.key)}" data-s="${s.id}" aria-pressed="${!!(r && r.s === s.id)}" aria-label="${E(f.name)}：${s.label}">${s.short}</button>`).join('');
      V.innerHTML = `<div class="fade-in ob">
        ${head('学んだことのある範囲')}
        <p class="ob-lead">分野ごとに、いちばん近いものを選んでください。科目の行のボタンで、その科目の分野をまとめて選べます。同じボタンをもう一度押すと未回答に戻ります。<b>答えなくても先に進めます。</b></p>
        <details class="ob-legend"><summary>選択肢の意味</summary><dl>${RANGE_STATES.map(s => `<dt>${s.label}（${s.short}）</dt><dd>${s.desc}</dd>`).join('')}<dt>未回答</dt><dd>何も選んでいない状態。「未習」とは区別して扱います。</dd></dl></details>
        <div class="ob-count" aria-live="polite">回答 ${answered} / ${fields.length} 分野・未回答 ${sum.unanswered.length}
          <label class="ob-filter"><input type="checkbox" id="obblank" ${onlyBlank ? 'checked' : ''}> 未回答だけ表示</label></div>
        ${subs.map(sub => {
          const list = sub.fields.filter(f => !onlyBlank || !ob.range[f.key]);
          const done = sub.fields.filter(f => ob.range[f.key]).length;
          return `<details class="ob-subj" ${!onlyBlank || list.length ? 'open' : ''}>
            <summary><b>${E(ctx.subjLabel(sub.name))}</b><span class="muted small">${done} / ${sub.fields.length} 分野 回答済み</span></summary>
            <div class="ob-bulk" role="group" aria-label="${E(ctx.subjLabel(sub.name))}の分野をまとめて選ぶ"><span class="muted small">まとめて：</span>${RANGE_STATES.map(s => `<button type="button" class="tog ob-all" data-sub="${E(sub.name)}" data-s="${s.id}">${s.short}</button>`).join('')}<button type="button" class="tog ob-all" data-sub="${E(sub.name)}" data-s="">未回答</button></div>
            ${list.map(f => { const r = ob.range[f.key]; return `<div class="ob-field" role="group" aria-label="${E(f.name)}（今：${r ? rangeLabel(r.s) : '未回答'}）">
              <div class="ob-fname">${E(f.name)}<span class="ob-now ${r ? 'st-' + r.s : ''}">${r ? rangeLabel(r.s) : '未回答'}</span></div>
              <div class="ob-chips">${chip(f, r)}</div></div>`; }).join('') || '<p class="muted small">この科目は、すべて回答済みです。</p>'}
          </details>`;
        }).join('')}
        ${nav({ next: answered ? '次へ' : '答えずに次へ' })}
      </div>`;
      V.querySelectorAll('.ob-st').forEach(b => b.addEventListener('click', () => {
        const k = b.dataset.f, s = b.dataset.s;
        const cur = getOb(ctx).range[k];
        putOb(ctx, setRange(getOb(ctx), [k], cur && cur.s === s ? null : s));
        draw(); V.querySelector(`.ob-st[data-f="${CSS.escape(k)}"][data-s="${s}"]`)?.focus();
      }));
      V.querySelectorAll('.ob-all').forEach(b => b.addEventListener('click', () => {
        const sub = subs.find(x => x.name === b.dataset.sub);
        putOb(ctx, setRange(getOb(ctx), sub.fields.map(f => f.key), b.dataset.s || null));
        ctx.toast(`${ctx.subjLabel(sub.name)}を「${b.dataset.s ? rangeLabel(b.dataset.s) : '未回答'}」にしました`);
        draw(); V.querySelector(`.ob-all[data-sub="${CSS.escape(sub.name)}"][data-s="${b.dataset.s}"]`)?.focus();
      }));
      ctx.$('#obblank').addEventListener('change', (ev) => { onlyBlank = ev.target.checked; draw(); });
      bindNav('level');
    };
    return draw();
  }

  if (step === 'level') {
    const draw = () => {
      ob = getOb(ctx);
      const v = ob.level ? ob.level.v : null;
      V.innerHTML = `<div class="fade-in ob">
        ${head('学力の目安')}
        <p class="ob-lead">今の自分にいちばん近いものを、あなたの感覚で選んでください。<b>テストではなく自己申告</b>で、問題の難易度の目安にだけ使います。どの問題も、選んだものに関係なく解けます。</p>
        <div class="ob-levels" role="radiogroup" aria-label="学力の目安">
          ${SELF_LEVELS.map(s => `<button type="button" class="ob-level ${v === s.id ? 'on' : ''}" role="radio" aria-checked="${v === s.id}" data-v="${s.id}" tabindex="${v === s.id || (!v && s.id === 'basic') ? 0 : -1}">
            <b>${s.label}</b><span>${s.desc}</span>${v === s.id ? '<i class="ob-check" aria-hidden="true">✓</i>' : ''}</button>`).join('')}
        </div>
        ${v ? '<button class="linkbtn" id="obclear">選んだものを取り消す（未回答にする）</button>' : ''}
        ${nav({ next: v ? '次へ' : '答えずに次へ' })}
      </div>`;
      const btns = [...V.querySelectorAll('.ob-level')];
      btns.forEach((b, i) => {
        b.addEventListener('click', () => { putOb(ctx, setLevel(getOb(ctx), b.dataset.v)); draw(); V.querySelector(`.ob-level[data-v="${b.dataset.v}"]`)?.focus(); });
        b.addEventListener('keydown', (ev) => {
          const d = ev.key === 'ArrowDown' || ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowUp' || ev.key === 'ArrowLeft' ? -1 : 0;
          if (d) { ev.preventDefault(); btns[(i + d + btns.length) % btns.length].focus(); }
        });
      });
      ctx.$('#obclear')?.addEventListener('click', () => { putOb(ctx, setLevel(getOb(ctx), null)); draw(); });
      bindNav('suggest');
    };
    return draw();
  }

  if (step === 'suggest') {
    const fields = rangeFields(ctx.FIELDS);
    const count = (key, lv) => ctx.pool({ fields: key ? [key] : null, levels: lv }).length;
    let sug = suggestStart(getOb(ctx), fields, count);
    let pickField = sug.field, pickLevels = sug.levels.slice();
    const sum = rangeSummary(getOb(ctx), fields);
    const names = (list) => list.length ? list.map(f => E(f.name)).join('、') : 'なし';
    const draw = () => {
      const fname = pickField ? (ctx.FIELDS.find(f => f.key === pickField) || {}).name : '分野を混ぜる';
      const n = count(pickField, pickLevels);
      const changed = pickField !== sug.field || pickLevels.join() !== sug.levels.join();
      V.innerHTML = `<div class="fade-in ob">
        ${head('始める所の提案')}
        <section class="panel ob-sum" aria-label="回答のまとめ">
          <h2 class="ob-h2">回答のまとめ</h2>
          <dl>
            <dt>学習済み</dt><dd>${names([...sum.done, ...sum.strong])}${sum.strong.length ? `（うち得意：${names(sum.strong)}）` : ''}</dd>
            <dt>学習中</dt><dd>${names(sum.learning)}</dd>
            <dt>未習</dt><dd>${names(sum.none)}</dd>
            ${sum.unsure.length ? `<dt>判断できない</dt><dd>${names(sum.unsure)}</dd>` : ''}
            <dt>未回答</dt><dd>${sum.unanswered.length} 分野</dd>
            <dt>学力の目安</dt><dd>${E(selfLabel(getOb(ctx).level && getOb(ctx).level.v))}（自己申告）</dd>
          </dl>
        </section>
        <section class="panel ob-rec" aria-label="提案">
          <h2 class="ob-h2">最初に取り組む範囲</h2>
          <p class="ob-pick"><b>${E(fname)}</b>・難易度 <b>${E(ctx.levelsLabel(pickLevels))}</b><span class="muted small">（出せる問題 ${n}問）</span></p>
          ${changed ? '<p class="muted small">提案から変えています。</p>' : `<ul class="ob-why">${sug.reasons.map(r => `<li>${E(r)}</li>`).join('')}</ul>`}
          <details class="ob-change"><summary>分野を変える</summary>
            <div class="ob-fpick">${[['', '分野を混ぜる'], ...fields.map(f => [f.key, f.name])].map(([k, nm]) => `<button type="button" class="tog ob-fp ${(pickField || '') === k ? 'on' : ''}" data-k="${E(k)}" aria-pressed="${(pickField || '') === k}">${E(nm)}</button>`).join('')}</div></details>
          <details class="ob-change"><summary>難易度を変える</summary>
            <div class="ob-lpick">${Object.entries(LEVELS).map(([k, v]) => `<button type="button" class="tog ob-lp ${pickLevels.includes(+k) ? 'on' : ''}" data-l="${k}" aria-pressed="${pickLevels.includes(+k)}">${v}</button>`).join('')}</div>
            <p class="muted small">押すたびに入れる・外すが切り替わります（1つは残ります）。</p></details>
        </section>
        ${edit ? '' : '<p class="muted small ob-note">「この内容で進む」を選ぶと、ホームの出題の難易度もこの難易度にします（ホームのボタンでいつでも戻せます）。</p>'}
        ${edit ? `<div class="ob-nav"><button class="btn primary" id="obapply">この難易度をホームの出題にも使う</button></div><button class="linkbtn" id="obdone2">変えずに設定に戻る</button>` : nav({ next: 'この内容で進む' })}
        ${edit ? '' : '<button class="linkbtn" id="obnoset">提案を使わずに進む（ホームの出題の難易度は変えない）</button>'}
      </div>`;
      V.querySelectorAll('.ob-fp').forEach(b => b.addEventListener('click', () => { pickField = b.dataset.k || null; draw(); }));
      V.querySelectorAll('.ob-lp').forEach(b => b.addEventListener('click', () => {
        const k = +b.dataset.l;
        const s = pickLevels.includes(k) ? pickLevels.filter(x => x !== k) : [...pickLevels, k].sort();
        if (s.length) pickLevels = s; draw();
      }));
      const keep = (accepted) => {
        const o = getOb(ctx);
        putOb(ctx, { ...o, suggestion: { field: pickField, levels: pickLevels.slice(), at: Date.now(), accepted }, updatedAt: Date.now() });
        if (accepted) { ctx.state.practice.levels = pickLevels.slice(); ctx.save(); }
      };
      bindNav('tour', () => keep(true));
      ctx.$('#obnoset')?.addEventListener('click', () => { keep(false); goStep('tour'); });
      ctx.$('#obapply')?.addEventListener('click', () => { keep(true); ctx.toast('ホームの出題の難易度を変えました'); location.hash = '#settings'; });
      ctx.$('#obdone2')?.addEventListener('click', () => { location.hash = '#settings'; });
      ctx.$('#obh')?.focus({ preventScroll: true });
    };
    return draw();
  }

  if (step === 'first') {
    const o = getOb(ctx);
    const sg = o.suggestion || suggestStart(o, rangeFields(ctx.FIELDS), (k, lv) => ctx.pool({ fields: k ? [k] : null, levels: lv }).length);
    const cfg = { fields: sg.field ? [sg.field] : null, levels: sg.levels.slice(), size: 5 };
    const steps = ctx.pickPractice(ctx.cur(), cfg);
    const fname = sg.field ? (ctx.FIELDS.find(f => f.key === sg.field) || {}).name : '分野を混ぜる';
    V.innerHTML = `<div class="fade-in ob">
      ${head('最初の問題')}
      <p class="ob-lead">${E(fname)}・${E(ctx.levelsLabel(sg.levels))} から、まだ解いていない問題を選びました。紙と鉛筆を用意してください。</p>
      <div class="c-list ob-plist">${steps.map((s, i) => { const e = ctx.entry(s.pid); return `<button class="c-row ob-prob" data-i="${i}"><span class="c-row__body"><span class="c-row__title">${ctx.entryTitle(e)}</span><span class="c-row__desc">${E(ctx.entryDesc(e))}</span></span><span class="c-row__chev" aria-hidden="true">›</span></button>`; }).join('') || '<p class="muted">この条件の問題がありません。ホームから選んでください。</p>'}</div>
      <p class="muted small">問題を押すとその問題から、下のボタンでこの ${steps.length} 問を順に解きます。解いた結果は、ふだんの演習と同じように記録されます。</p>
      <div class="ob-nav">
        <button class="btn ghost" id="obback">戻る</button>
        <button class="btn primary" id="obstart" ${steps.length ? '' : 'disabled'}>この ${steps.length} 問を解く</button>
      </div>
      <button class="linkbtn ob-skip" id="obhome">今は解かずにホームへ（別の分野を選ぶ）</button>
    </div>`;
    const begin = (list) => { putOb(ctx, finish(getOb(ctx))); ctx.startSession(list.map(s => ({ ...s, why: 'はじめの設定で選んだ範囲' })), cfg); };
    ctx.$('#obback').addEventListener('click', () => { putOb(ctx, { ...setStep(getOb(ctx), 'tour'), tour: { i: TOUR.length - 1, done: false } }); location.hash = '#welcome'; renderOnboarding(ctx); });
    ctx.$('#obstart').addEventListener('click', () => begin(steps));
    V.querySelectorAll('.ob-prob').forEach(b => b.addEventListener('click', () => { const i = +b.dataset.i; begin([...steps.slice(i), ...steps.slice(0, i)]); }));
    ctx.$('#obhome').addEventListener('click', () => goStep('done'));
    ctx.$('#obh')?.focus({ preventScroll: true });
    return;
  }

  // done：完了
  ob = finish(getOb(ctx)); putOb(ctx, ob);
  V.innerHTML = `<div class="fade-in ob">
    ${head('はじめの設定が終わりました')}
    <div class="panel ob-text">
      <p>ホームの「今日の演習を始める」か「分野から選ぶ」から、いつでも問題を解き始められます。</p>
      <p>学んだ範囲・学力の目安の変更と、使い方の案内のやり直しは、<b>設定 → はじめの設定</b> からできます。</p>
    </div>
    <div class="ob-nav"><span></span><button class="btn primary" id="obend">ホームへ</button></div>
  </div>`;
  ctx.$('#obend').addEventListener('click', () => { location.hash = '#today'; });
  ctx.$('#obh')?.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- ツアー：実際の画面の上に、説明のカードと部品の枠を重ねる
let tourEl = null, tourOff = null;
export function tourActive() { return !!tourEl; }
export function endTourUI() {
  if (tourOff) tourOff();
  tourOff = null;
  tourEl?.remove(); tourEl = null;
  document.querySelectorAll('.ob-hl').forEach(e => e.classList.remove('ob-hl'));
  document.body.classList.remove('ob-touring');
}
function startTour(ctx, edit) {
  let ob = getOb(ctx);
  if (!edit && ob.step !== 'tour') { ob = setStep(ob, 'tour'); putOb(ctx, ob); }
  let i = Math.min(ob.tour.i || 0, TOUR.length - 1);
  if (edit) i = 0;
  const show = () => {
    const t = TOUR[i];
    if (!edit) putOb(ctx, { ...getOb(ctx), tour: { i, done: false }, updatedAt: Date.now() });
    // 実際の画面を開く（演習・記録には触らない。ハッシュを変えずに描く）
    endTourUI();
    ctx.renderTab(t.hash);
    document.body.classList.add('ob-touring');
    const target = t.sel ? document.querySelector(t.sel) : null;
    if (target) {
      // 説明のカードは画面の下に出るので、部品は画面の上の方に見えるようにする
      target.classList.add('ob-hl');
      const y = target.getBoundingClientRect().top + window.scrollY - 120;
      window.scrollTo({ top: Math.max(0, y), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
    tourEl = document.createElement('div');
    tourEl.className = 'ob-tour';
    tourEl.setAttribute('role', 'dialog');
    tourEl.setAttribute('aria-modal', 'false');
    tourEl.setAttribute('aria-labelledby', 'obtt');
    tourEl.innerHTML = `
      <div class="ob-tour__prog" aria-hidden="true">${TOUR.map((_, k) => `<span class="${k < i ? 'done' : k === i ? 'on' : ''}"></span>`).join('')}</div>
      <div class="kicker">使い方 ${i + 1} / ${TOUR.length}</div>
      <h2 id="obtt" tabindex="-1">${ctx.esc(t.title)}</h2>
      <p>${ctx.esc(t.text)}</p>
      ${target ? '<p class="muted small">枠で囲んだ所です。</p>' : ''}
      <div class="ob-nav">
        <button class="btn ghost" id="obtb" ${i === 0 && edit ? 'disabled' : ''}>戻る</button>
        <button class="btn primary" id="obtn">${i === TOUR.length - 1 ? (edit ? '案内を終える' : '最初の問題へ') : '次へ'}</button>
      </div>
      <button class="linkbtn" id="obts">${edit ? '案内を終える' : '使い方の案内をとばす'}</button>`;
    document.body.appendChild(tourEl);
    tourEl.querySelector('#obtt').focus({ preventScroll: true });
    const done = () => {
      endTourUI();
      if (edit) { location.hash = '#settings'; return; }
      putOb(ctx, { ...setStep(getOb(ctx), 'first'), tour: { i: TOUR.length - 1, done: true } });
      if (location.hash !== '#welcome') location.hash = '#welcome'; else renderOnboarding(ctx);
    };
    tourEl.querySelector('#obtn').addEventListener('click', () => { if (i < TOUR.length - 1) { i++; show(); } else done(); });
    tourEl.querySelector('#obtb').addEventListener('click', () => {
      if (i > 0) { i--; show(); return; }
      endTourUI(); putOb(ctx, setStep(getOb(ctx), 'suggest'));
      if (location.hash !== '#welcome') location.hash = '#welcome'; else renderOnboarding(ctx);
    });
    tourEl.querySelector('#obts').addEventListener('click', done);
    const onKey = (ev) => { if (ev.key === 'Escape') done(); };
    document.addEventListener('keydown', onKey);
    // 案内の途中で、ほかの画面に移った（タブを押した等）：案内を閉じる（進み具合は残るので、次は同じ所から）
    const onHash = () => endTourUI();
    window.addEventListener('hashchange', onHash);
    tourOff = () => { document.removeEventListener('keydown', onKey); window.removeEventListener('hashchange', onHash); };
  };
  show();
}
