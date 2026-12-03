/* 結末のあとの演出（ending.js）を本物の画面で確かめる：
   一枚絵＋左上の結末名＋右のクレジット（このあいだは操作できない）→ Thank you for playing! → クリックでタイトルへ */
const T = require('./lib');
const results = [];
const ok = (name, cond, info) =>
  results.push((cond ? 'OK ' : 'NG ') + name + (info && !cond ? '  ' + info : ''));
(async () => {
  const b = await T.launch();
  const { pg, errs } = await T.openGame(b);
  await pg.click('#btn-new');
  await pg.waitForTimeout(500);
  const easy = await pg.$('[data-diff="easy"]');
  if (easy) {
    await easy.click();
    await pg.waitForTimeout(200);
  }
  await pg.evaluate(() => {
    window.Ending.TUNE_END.CREDIT_SEC = 6; // テストを早く終えるため、クレジットを短くする
    window.__G.jumpTo(9);
  });
  for (let i = 0; i < 400; i++) {
    if (await pg.$('#ending')) break;
    const ch =
      (await pg.$('#choices .ch[data-id="altar_leave"]:not([aria-disabled="true"])')) ||
      (await pg.$('#choices .ch:not([aria-disabled="true"])'));
    if (ch) {
      await ch.click();
      await pg.waitForTimeout(60);
      continue;
    }
    if (await pg.evaluate(() => window.UI.waiting())) await pg.keyboard.press('Enter');
    await pg.waitForTimeout(60);
  }
  ok('結末のあとの演出が出る', !!(await pg.$('#ending')));
  await pg.waitForTimeout(3500);
  const p1 = await pg.evaluate(() => {
    const e = document.getElementById('ending');
    const vis = (s) => getComputedStyle(e.querySelector(s)).opacity;
    return {
      name: e.querySelector('.ed-nm').textContent,
      mk: e.querySelector('.ed-mk').textContent,
      nameVis: vis('.ed-name'),
      art: getComputedStyle(e.querySelector('.ed-art')).backgroundImage.slice(0, 30),
      credits: e.querySelector('.ed-roll').innerText,
      cls: e.className
    };
  });
  ok(
    '左上に結末の番号と結末名',
    /^ENDING /.test(p1.mk) && p1.name.length > 0 && +p1.nameVis > 0.9,
    JSON.stringify(p1)
  );
  ok('一枚絵が出ている', /url\(/.test(p1.art), p1.art);
  ok(
    '右にクレジットが流れる',
    /かまたまご/.test(p1.credits) && /kopacurve/.test(p1.credits) && /p1-roll/.test(p1.cls),
    p1.cls
  );
  // クレジットのあいだは、クリック・キー・ホイールを受けつけない
  await pg.mouse.click(300, 300);
  await pg.keyboard.press('Enter');
  await pg.keyboard.press('Escape');
  await pg.keyboard.press('l');
  await pg.mouse.wheel(0, -300);
  await pg.waitForTimeout(500);
  const lock = await pg.evaluate(() => ({
    cls: document.getElementById('ending').className,
    veil: document.getElementById('veil').hidden,
    log: !!document.querySelector('.logv:not([hidden])')
  }));
  ok(
    'クレジットのあいだは操作できない（早送り・メニュー・ログが開かない）',
    !/p2/.test(lock.cls) && lock.veil && !lock.log,
    JSON.stringify(lock)
  );
  // 11月26日：クレジットのあいだに一度クリックすると「スキップ」が出て、押すと Thank you for playing! へ
  const skipShown = await pg.evaluate(() => !document.querySelector('#ending .ed-skip').hidden);
  ok('クリックすると、スキップのボタンが出る', skipShown);
  if (process.env.ED_SHOT) await pg.screenshot({ path: process.env.ED_SHOT + '/ed_skip.png' });
  await pg.click('#ending .ed-skip');
  await pg.waitForTimeout(300);
  ok('スキップを押すと Thank you for playing! へ進む', await pg.evaluate(() => /p2/.test(document.getElementById('ending').className)));
  await pg.waitForFunction(() => /p2/.test(document.getElementById('ending').className), null, {
    timeout: 20000
  });
  ok(
    'Thank you for playing! の下に presented by …',
    await pg.evaluate(() => /presented by TECH CAMP Employment Transition Support School/.test(document.querySelector('#ending .ed-by').textContent))
  );
  await pg.waitForTimeout(2000);
  if (process.env.ED_SHOT) await pg.screenshot({ path: process.env.ED_SHOT + '/ed_thanks.png' });
  const p3 = await pg.evaluate(() => {
    const e = document.getElementById('ending');
    return {
      t: e.querySelector('.ed-thanks').innerText,
      op: getComputedStyle(e.querySelector('.ed-thanks')).opacity,
      recap: !!e.querySelector('.ed-recap'),
      roll: getComputedStyle(e.querySelector('.ed-roll')).opacity
    };
  });
  ok(
    'クレジットのあと Thank you for playing!（あなたの選択は出さない）',
    +p3.op > 0.9 && !p3.recap && +p3.roll < 0.1 && /Thank you for playing!/.test(p3.t),
    JSON.stringify(p3)
  );
  await pg.mouse.click(300, 300);
  // 11月21日：クリックしたら暗転してからタイトルへ（OUT_MS のあいだは、まだ結末の画面）
  await pg.waitForTimeout(300);
  const dark = await pg.evaluate(() => ({
    p3: !!document.querySelector('.ending.p3'),
    title: !document.getElementById('scr-play').hidden
  }));
  ok('クリックすると暗転する（すぐにはタイトルにならない）', dark.p3 && dark.title, JSON.stringify(dark));
  const TE = await pg.evaluate(() => window.Ending.TUNE_END);
  await pg.waitForTimeout(TE.OUT_MS + TE.BLACK_HOLD_MS + TE.IN_MS + 400); // 暗転したまま待つ時間（BLACK_HOLD_MS）も足す
  const p4 = await pg.evaluate(() => ({
    gone: !document.getElementById('ending'),
    title: document.getElementById('scr-play').hidden
  }));
  ok('クリックでタイトルへ戻る', p4.gone && p4.title, JSON.stringify(p4));
  ok('ページのエラーなし', !errs.length, errs.join('|'));
  console.log(results.join('\n'));
  await b.close();
  if (results.some((r) => r.startsWith('NG'))) process.exit(1);
})();
