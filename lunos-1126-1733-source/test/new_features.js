/* 11月26日に足したもの：みんなの記録（タイトル）・謎解きで迷うとフラメトがヒント・区画10の呼びかけにフラメトが答える（本物の画面で） */
const T = require('./lib');
const makeCore = require('../js/puzzle/core.js'),
  LVS = require('../js/data/levels.js');
const C = makeCore(LVS.easy);
const KEYS = { U: 'ArrowUp', D: 'ArrowDown', L: 'ArrowLeft', R: 'ArrowRight' };
const { ok, lines } = T.checker();
const press = async (pg, a) => {
  for (let k = 0; k < 200 && (await pg.evaluate(() => window.Puzzle.busy())); k++)
    await pg.waitForTimeout(20);
  await pg.keyboard.press(KEYS[a]);
  await pg.waitForTimeout(25);
};
(async () => {
  const b = await T.launch();
  // ① タイトルの「みんなの記録」：保存されている数が出る
  {
    const { pg, errs } = await T.openGame(b, {
      init: () => {
        localStorage.clear();
        localStorage.setItem(
          'lunos_adventure_stats_v1',
          JSON.stringify({ plays: 3, ends: { e1: 2, e3: 1 } })
        );
      }
    });
    const t = await pg.evaluate(() => {
      const e = document.getElementById('t-stats');
      return e.hidden ? '' : e.innerText;
    });
    ok('タイトルに遊んだ人の数', /遊んだ人：3人/.test(t), t.replace(/\n/g, ' '));
    ok('結末ごとの人数', /① 2人/.test(t) && /④ 1人/.test(t));
    ok('エラーなし（タイトル）', !errs.length, errs.join(' / '));
    await pg.close();
  }
  // ② 何も記録がないときは出さない ＋ 羊追いで45秒何もしないと、フラメトが吠えてヒント ＋ 廃坑へ向かうと遊んだ人が1人増える
  const { pg, errs } = await T.openGame(b, {
    viewport: { width: 1280, height: 800 },
    init: T.clearStorage,
    noGuard: true
  });
  ok('記録がなければ出さない', await pg.evaluate(() => document.getElementById('t-stats').hidden));
  await pg.click('#btn-new');
  await pg.waitForTimeout(400);
  await pg.click('[data-diff="easy"]');
  let inPz = false;
  for (let i = 0; i < 1200 && !inPz; i++) {
    inPz = await pg.evaluate(() => window.Puzzle.active() && window.Puzzle.P.sid === 's0');
    if (!inPz && (await pg.evaluate(() => window.UI.waiting()))) await pg.keyboard.press('Enter');
    await pg.waitForTimeout(30);
  }
  ok('羊追いが始まる', inPz);
  await pg.evaluate(() => {
    const t = document.getElementById('tut');
    if (t) t.hidden = true;
  });
  const h0 = await pg.evaluate(() => window.Puzzle.P.flags.hintN || 0);
  await pg.waitForTimeout(30000);
  ok('30秒ではまだ出ない', (await pg.evaluate(() => window.Puzzle.P.flags.hintN || 0)) === h0);
  let saw = null;
  for (let i = 0; i < 40 && !saw; i++) {
    await pg.waitForTimeout(500);
    saw = await pg.evaluate(() =>
      window.Puzzle.P.vis.flam.pose === 'flam_bark' ? document.getElementById('mtext').innerText : null
    );
  }
  ok('45秒でフラメトが吠える絵になる', !!saw);
  ok('ヒントが1つ進む', (await pg.evaluate(() => window.Puzzle.P.flags.hintN || 0)) === h0 + 1);
  ok(
    '台詞の枠にフラメトとヒント',
    !!saw && /フラメト/.test(saw) && /ヒント 1／/.test(saw),
    (saw || '').replace(/\n/g, ' ')
  );
  await pg.waitForTimeout(1800);
  ok('吠える絵は元に戻る', await pg.evaluate(() => window.Puzzle.P.vis.flam.pose !== 'flam_bark'));
  // 羊追いを解いて、廃坑へ向かう
  const s = await pg.evaluate(() => JSON.parse(JSON.stringify(window.Puzzle.P.s)));
  for (const a of C.solve('s0', LVS.easy.s0, s).path) {
    if (!(await pg.evaluate(() => window.Puzzle.active()))) break;
    await press(pg, a);
  }
  let started = false;
  for (let i = 0; i < 1500 && !started; i++) {
    started = await pg.evaluate(() => window.__G.S && window.__G.S.flags.started);
    if (started) break;
    const go = await pg.$('.dlg-b [data-a="go"]');
    if (go && (await go.isVisible())) {
      await pg.waitForTimeout(400);
      await go.click();
      continue;
    }
    const ch = await pg.$('#choices .ch:not([aria-disabled="true"])');
    if (ch) {
      await ch.click();
      await pg.waitForTimeout(60);
      continue;
    }
    if (await pg.evaluate(() => window.UI.waiting())) await pg.keyboard.press('Enter');
    await pg.waitForTimeout(30);
  }
  ok('廃坑へ向かった', started);
  const st = await pg.evaluate(() => JSON.parse(localStorage.getItem('lunos_adventure_stats_v1') || 'null'));
  ok('遊んだ人が1人と数えられる', st && st.plays === 1, JSON.stringify(st));
  // ③ 区画10：呼びかけるたびに、フラメトが答える（カルマ ふつう）
  await pg.evaluate(() => {
    window.__G.S.K = 20;
    window.__G.jumpTo(10);
  });
  const flamLines = [];
  let calls = 0;
  for (let i = 0; i < 2000 && calls < 3; i++) {
    const ids = await pg.evaluate(() =>
      [...document.querySelectorAll('#choices .ch:not([aria-disabled="true"])')].map((x) => x.dataset.id)
    );
    if (ids.includes('call')) {
      await pg.click('#choices .ch[data-id="call"]');
      calls++;
      await pg.waitForTimeout(80);
      continue;
    }
    if (await pg.evaluate(() => window.UI.waiting())) await pg.keyboard.press('Enter');
    await pg.waitForTimeout(25);
  }
  for (let i = 0; i < 200; i++) {
    if (await pg.evaluate(() => window.UI.waiting())) await pg.keyboard.press('Enter');
    await pg.waitForTimeout(25);
  }
  const talk = await pg.evaluate(() => window.__G.S.talk.filter((e) => e.w === 'flam').map((e) => e.t));
  ok('呼びかけを3回', calls === 3);
  ok('1回目の答え', talk.includes('……クゥン'), talk.slice(-6).join(' | '));
  ok('2回目の答え', talk.includes('クゥーン……'));
  ok('3回目の答え', talk.includes('……ワン。'));
  ok('エラーなし', !errs.length, errs.join(' / '));
  await b.close();
  console.log(lines.join('\n'));
  console.log(process.exitCode ? '失敗あり' : 'PASS new features: stats, Flamet hint, call replies');
})();
