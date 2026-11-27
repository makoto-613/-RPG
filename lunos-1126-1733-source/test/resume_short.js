// 展示モードで「つづきから」をしたとき、残り2分以下なら近道に入るか（画面なし）。11月26日に追加
'use strict';
const fs = require('fs'),
  vm = require('vm'),
  assert = require('node:assert/strict');
const source = fs.readFileSync('js/system/game.js', 'utf8');
const a = source.indexOf('  function continueGame() {'),
  b = source.indexOf('  // 難易度を選ぶ', a);
assert(a >= 0 && b > a, 'continueGame が見つからない');
const fn = source.slice(a, b);

function run({ rem, sec, short = false, progress = null, mode = 'expo' }) {
  const calls = { short: 0, begin: [], timer: null };
  const st = { mode, diff: 'easy', sec, K: 20, A: 20, lh: 25, fh: 35, flags: { short }, log: [], talk: [] };
  const d = { v: 2, S: st, entry: JSON.parse(JSON.stringify(st)), progress, rem };
  const env = {
    S: null,
    resumePending: null,
    resumeSnapshot: null,
    resumeChoices: [],
    RULES: { SHORT_AT: 120 },
    CHOICES: {},
    validSave: () => d,
    closeAll: () => {},
    renderTitle: () => {},
    hud: () => {},
    cloneState: (v) => JSON.parse(JSON.stringify(v)),
    newFlags: () => ({ short: false }),
    UI: { toast: () => {}, screen: () => {}, timer: () => {} },
    window: { Sound: { ac: () => {} } },
    timerStart: (r) => {
      calls.timer = r;
    },
    timerStop: () => {},
    shortRoute: () => {
      calls.short++;
    },
    begin: (x) => {
      calls.begin.push(x);
    }
  };
  vm.runInNewContext(fn + '; continueGame(); this.out = { S, resumePending };', env);
  return Object.assign(calls, { S: env.out.S, pending: env.out.resumePending });
}

// 残り20秒・区画5：近道に入る（以前は入らずに時間切れになっていた）
let r = run({ rem: 20, sec: 5 });
assert.equal(r.short, 1);
assert.equal(r.begin.length, 0);
// 残り100秒・区画6：すぐ近道
r = run({ rem: 100, sec: 6 });
assert.equal(r.short, 1);
// 謎解きの途中（区画4）でも、盤面を打ち切って近道
r = run({ rem: 60, sec: 4, progress: { kind: 'puzzle', sec: 4, sid: 's4', puzzleS: {} } });
assert.equal(r.short, 1);
assert.equal(r.pending, null);
// 残り200秒：今までどおり、その区画から再開
r = run({ rem: 200, sec: 5 });
assert.equal(r.short, 0);
assert.equal(JSON.stringify(r.begin), JSON.stringify([{ go: 5 }]));
// 残り0秒：近道せず、時間切れはタイマーにまかせる
r = run({ rem: 0, sec: 5 });
assert.equal(r.short, 0);
assert.equal(JSON.stringify(r.begin), JSON.stringify([{ go: 5 }]));
// すでに近道ずみ：そのまま再開
r = run({ rem: 50, sec: 9, short: true });
assert.equal(r.short, 0);
assert.equal(JSON.stringify(r.begin), JSON.stringify([{ go: 9 }]));
// 祭壇で残り50秒・まだ近道でない：近道あつかいにして祭壇から（①は選べない）
r = run({ rem: 50, sec: 9 });
assert.equal(r.short, 0);
assert.equal(JSON.stringify(r.begin), JSON.stringify([{ go: 9 }]));
assert.equal(r.S.flags.short, true);
// 区画10：そのまま再開
r = run({ rem: 50, sec: 10 });
assert.equal(r.short, 0);
assert.equal(JSON.stringify(r.begin), JSON.stringify([{ go: 10 }]));
// 時間制限なしのモード：関係なし
r = run({ rem: null, sec: 5, mode: 'free' });
assert.equal(r.short, 0);
assert.equal(JSON.stringify(r.begin), JSON.stringify([{ go: 5 }]));
console.log('PASS resume with little time left goes to the shortcut: 9 cases');
