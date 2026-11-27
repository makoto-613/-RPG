// 戦闘：攻めて戦うと、ボスを倒す（defeat）道に行けるか（画面なし）。11月26日に追加
// 「近づいて杖、届かなければ石弾。不安が50以上なら落ち着く」で戦い、結果の種類を数える
'use strict';
global.window = { RULES: null };
require('../js/data/rules.js');
require('../js/battle/battle_rules.js');
const assert = require('node:assert/strict');
const R = window.BattleRules.Rules;
function play(kind, diff, seed, adv = true) {
  let s = seed;
  const rng = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const B = R.newBattle({ kind, diff, luHP: 25, flHP: 35, A: 20, K: 20, rng, stones: 3, flamAdvance: adv });
  for (let i = 0; i < 40 && !B.over; i++) {
    const tbl = R.bfs(B, B.luno.x, B.luno.y, B.moveLeft);
    let adj = null,
      rng2 = null,
      near = null,
      nd = 99;
    for (const k in tbl) {
      const [x, y] = k.split(',').map(Number);
      const d = Math.abs(x - B.en.x) + Math.abs(y - B.en.y);
      if (d === 1 && !adj) adj = [x, y];
      if (d >= 2 && d <= 4 && !rng2 && R.los(B, { x, y }, B.en)) rng2 = [x, y];
      if (d < nd) {
        nd = d;
        near = [x, y];
      }
    }
    const go = (c) => {
      if (c && !(c[0] === B.luno.x && c[1] === B.luno.y)) R.doMove(B, c[0], c[1]);
    };
    if (B.A >= 50 && !R.why.calm(B)) R.doCalm(B);
    else if (adj) {
      go(adj);
      if (!R.why.staff(B)) R.doStaff(B);
    } else if (rng2 && B.stones > 0) {
      go(rng2);
      if (!R.why.stone(B)) R.doStone(B);
    } else {
      go(near);
      if (!R.why.staff(B)) R.doStaff(B);
      else if (!R.why.stone(B)) R.doStone(B);
      else R.doGuard(B);
    }
    R.endTurn(B);
  }
  return B.over ? B.over.type : 'none';
}
const out = {};
for (const diff of ['easy', 'normal', 'hard']) {
  const c = {};
  for (const adv of [true, false])
    for (let sd = 1; sd <= 100; sd++) {
      const t = play('boss', diff, sd, adv);
      c[t] = (c[t] || 0) + 1;
    }
  out[diff] = c;
}
console.log(JSON.stringify(out));
// かんたんでは、攻めて戦えばボスを倒せる（「なんとか勝てた」の場面に行ける）
assert((out.easy.defeat || 0) > 0, 'かんたんで、ボスを倒す道に行けない');
// ふつうでも、うまく戦えば倒せる（11月26日にボスのHPを調整）
assert((out.normal.defeat || 0) > 0, 'ふつうで、ボスを倒す道に行けない');
// むずかしいは、倒すより「しのぐ」戦い（倒せないままでよい）。守りに徹すると時間切れになる道は残す
// どの難易度でも、決着がつかないまま終わることはない
for (const d in out) assert(!out[d].none, d + 'で、戦闘が終わらない');
console.log('PASS boss defeat path is reachable on easy and normal');
