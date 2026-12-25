// 解く前に「主な解法」を選ぶ（mastery.js の pickOptions）の単体テストと、実データでの点検
import { readFileSync } from 'node:fs';
import { pickOptions, PICK_SIZE } from '../js/mastery.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };

// catalog.js の読み込みと同じ形（byId・byProblem・manual）を作る
function build(d) {
  const byId = new Map(), byProblem = new Map();
  for (const t of d.techniques) {
    byId.set(t.id, t);
    const ms = new Set(t.main || []);
    for (const id of t.ids || []) { if (!byProblem.has(id)) byProblem.set(id, []); byProblem.get(id).push({ id: t.id, main: ms.has(id) }); }
  }
  return { list: d.techniques, byId, byProblem, manual: new Set(d.manual || []) };
}

// 1. 架空のデータ：除外の規則
const card = (id, o = {}) => ({ id, group: 'g', kind: 'standard', rel: [], alt: [], ids: [], main: ['z'], ...o });
const D = {
  manual: ['p', 'auto-none', 'two'],
  techniques: [
    card('ans', { rel: ['r1', 'sup', 'alt1', 'gen'], alt: ['alt1'], ids: ['p', 'q', 'two'], main: ['p', 'q', 'two'] }),
    card('r1'),
    card('sup', { ids: ['p'], main: [] }),           // この問題の補助の解法
    card('alt1'),                                    // 正解の別解
    card('altback', { alt: ['ans'] }),               // 正解を別解に持つ
    card('gen', { kind: 'strategy' }),               // 方針（誤りと言い切れない）
    card('basic1', { kind: 'basic' }),
    card('nomain', { main: [] }),                    // 主な問題が無いカード
    card('g2'), card('g3'),
    card('other', { group: 'h' }),
    card('ans2', { ids: ['two'], main: ['two'] }),   // 主な解法が2つの問題
  ],
};
const TD = build(D);
const r = pickOptions(TD, 'p');
ok(r && r.answer.id === 'ans', '正解は主な解法');
ok(r && r.options.length === PICK_SIZE, `選択肢は ${PICK_SIZE} つ`);
const ids = r ? r.options.map(t => t.id) : [];
ok(new Set(ids).size === ids.length, '選択肢に重複が無い');
ok(ids.includes('ans') && ids.includes('r1'), '正解と rel を含む');
for (const bad of ['sup', 'alt1', 'altback', 'gen', 'basic1', 'nomain']) ok(!ids.includes(bad), `${bad} を誤りの選択肢にしない`);
ok(ids.includes('g2') && ids.includes('g3') && !ids.includes('other'), '足りない分は同じ分野から');
ok(JSON.stringify(pickOptions(TD, 'p').options.map(t => t.id)) === JSON.stringify(ids), '同じ問題なら同じ並び');
ok(pickOptions(TD, 'q') === null, '人が指定していない問題（自動の結びつき）では出さない');
ok(pickOptions(TD, 'auto-none') === null, '主な解法が無い問題では出さない');
ok(pickOptions(TD, 'two') === null, '主な解法が2つの問題では出さない');
ok(pickOptions(null, 'p') === null, '解法カードを読み込む前は出さない');

// 2. 実データ：出す問題すべてで、正解が1つ・誤りの選択肢がこの問題に結びつかない
const real = build(JSON.parse(readFileSync(new URL('../data/techniques.json', import.meta.url))));
let shown = 0;
const pos = [0, 0, 0, 0];
for (const pid of real.manual) {
  const q = pickOptions(real, pid);
  if (!q) continue;
  shown++;
  const linked = new Set((real.byProblem.get(pid) || []).map(x => x.id));
  const wrong = q.options.filter(t => t !== q.answer);
  ok(q.options.length === PICK_SIZE && wrong.length === PICK_SIZE - 1, `${pid}: 選択肢の数`);
  ok(wrong.every(t => !linked.has(t.id)), `${pid}: 誤りの選択肢がこの問題に結びつかない`);
  ok(wrong.every(t => !(q.answer.alt || []).includes(t.id) && !(t.alt || []).includes(q.answer.id)), `${pid}: 別解を誤りにしない`);
  ok(wrong.every(t => t.kind !== 'basic' && t.kind !== 'strategy'), `${pid}: 方針・基本の技法を誤りにしない`);
  pos[q.options.indexOf(q.answer)]++;
}
ok(shown >= 200, `実データで出せる問題が十分ある（${shown}問）`);
ok(Math.max(...pos) - Math.min(...pos) <= shown * 0.25, `正解の位置が偏らない（${pos.join('/')}）`);

console.log(`pick: ${pass} passed, ${fail} failed（実データで出せる問題 ${shown}問、正解の位置 ${pos.join('/')}）`);
if (fail) process.exit(1);
