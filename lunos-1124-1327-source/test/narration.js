/* 地の文（ルノの語り）：名前の札と顔を出さずに、語りの色で出る。カルマの段階で文が変わる。会話ログにも残る */
const T = require('./lib');
const results = [];
const ok = (name, cond, info) =>
  results.push((cond ? 'OK ' : 'NG ') + name + (info && !cond ? '  ' + info : ''));
const lineNow = (pg) =>
  pg.evaluate(() => ({
    cls: document.getElementById('mtext').className,
    t: document.getElementById('mtext').textContent,
    np: document.getElementById('np').hidden,
    face: document.getElementById('face').hidden,
    color: getComputedStyle(document.getElementById('mtext')).color
  }));
// 台詞を送りながら、地の文が出るまで待つ（want に合う文が出たら返す）
async function waitNar(pg, want, max = 300) {
  for (let i = 0; i < max; i++) {
    const l = await lineNow(pg);
    if (/\bnar\b/.test(l.cls) && want.test(l.t)) {
      await pg.waitForTimeout(400);
      return lineNow(pg);
    }
    const ch = await pg.$('#choices .ch:not([aria-disabled="true"])');
    if (ch) await ch.click();
    else {
      // 送る前に、いま出ている文をもう一度確かめる（見たあとに次の文が出て、確かめずに送ってしまうのを防ぐ。11月23日）
      const w = await pg.evaluate(() => ({
        wait: window.UI.waiting(),
        cls: document.getElementById('mtext').className,
        t: document.getElementById('mtext').textContent
      }));
      if (/\bnar\b/.test(w.cls) && want.test(w.t)) continue;
      if (w.wait) await pg.keyboard.press('Enter');
    }
    await pg.waitForTimeout(60);
  }
  return null;
}
(async () => {
  const b = await T.launch();
  const { pg, errs } = await T.openGame(b, { noGuard: true }); // ダイアログの押しまちがいよけの間はなくす（この確認では使わない）
  await pg.click('#btn-new');
  // 難易度の画面が出るのを待ってから押す（決まった時間だけ待つと、出る前に探して押しそこねることがあった。11月23日）
  await pg.waitForSelector('[data-diff="easy"]', { timeout: 30000 });
  await pg.click('[data-diff="easy"]');
  const l1 = await waitNar(pg, /村はずれの小さな牧場/);
  ok('序章のはじめに地の文が出る', !!l1);
  if (l1) {
    ok('地の文は名前の札を出さない', l1.np === true);
    ok('地の文は顔を出さない', l1.face === true);
    await pg.screenshot({ path: __dirname + '/shots/narration.png' });
  }
  // カルマの段階で文が変わる（離れている：水晶洞）
  await pg.evaluate(() => {
    window.__G.S.K = 999;
    window.__G.jumpTo(4);
  });
  for (let i = 0; i < 50 && (await pg.evaluate(() => window.__G.S.sec)) !== 4; i++)
    await pg.waitForTimeout(100); // 水晶洞に入るまで待つ（序章の地の文にも「フラメト」がある）
  const l2 = await waitNar(pg, /^フラメト(は|との)/);
  ok('カルマが高いと、水晶洞の地の文が「離れている」の文になる', !!l2 && /届かない/.test(l2.t), l2 && l2.t);
  const log = await pg.evaluate(() => (window.__G.S.talk || []).filter((e) => e.w === 'nar').length);
  ok('地の文が会話ログに残る', log >= 2, String(log));
  ok('エラーが出ない', errs.length === 0, errs.join(' / '));
  console.log(results.join('\n'));
  await b.close();
})();
