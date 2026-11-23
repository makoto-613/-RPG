/* 結末のあとの演出（11月16日）
   ① 結末の一枚絵：左上に結末名、右側にクレジットが下から上へ流れる
   ② 一枚絵が暗くなり「Thank you for playing!」→ クリックでタイトルへ
   （11月16日：「あなたの選択」は没入感を保つため外した）
   11月20日：①のあいだは、クリック・キー・ホイールを受けつけない（早送りもメニューも開かない）。
   ②の「クリックでタイトルへ」だけ、クリック（または Enter・スペース）で進む
   11月21日：②でクリックしたら暗転してから、タイトル画面が浮かび上がる */
(function () {
  'use strict';

  /* ---------------- 調整用の数値 ---------------- */
  const TUNE_END = {
    ART_W: 80, // 結末の一枚絵を見せる幅（画面の幅の何％か）。左に寄せて、右のクレジットと重なりにくくする（11月21日：100→80）
    ART_EDGE_W: 20, // 一枚絵の右はし（クレジットと重なる所）を、だんだん透かして、うしろのぼかした絵になじませる幅（画面の幅の何％か）
    ART_DOWN: 4, // 一枚絵を下へずらす量（画面の高さの何％か）。左上の結末名・説明と、絵の間にすき間をあける
    ART_FADE_MS: 1800, // 暗転から一枚絵が浮かび上がるまでの時間（ミリ秒）
    NAME_DELAY_MS: 1200, // 一枚絵が出てから、左上の結末名が出るまでの時間（ミリ秒）
    CREDIT_DELAY_MS: 2000, // 一枚絵が出てから、クレジットが流れ始めるまでの時間（ミリ秒）
    CREDIT_SEC: 30, // クレジットが下から上へ流れきるまでの時間（秒）（11月23日：クレジットが増えたので 22→30。流れる速さはほぼ同じ）
    AFTER_CREDIT_MS: 1200, // クレジットが流れきってから、画面が切り替わるまでの時間（ミリ秒）
    SWITCH_MS: 1200, // 一枚絵が暗くなる時間（ミリ秒）
    THANKS_FADE_MS: 1400, // 「Thank you for playing!」が浮かび上がる時間（ミリ秒）
    OUT_MS: 1000, // 「Thank you for playing!」でクリックしたあと、暗転するまでの時間（ミリ秒）
    IN_MS: 800, // 暗転のあと、タイトル画面が浮かび上がるまでの時間（ミリ秒）
    THANKS_TEXT: 'Thank you for playing!',
    BACK_TEXT: 'クリックでタイトルへ'
  };

  // 結末の一枚絵：assets/novel_bg の「end_結末のid.webp」（11月20日：6枚とも入れた）
  //   end_e1＝①  end_e5＝②  end_e2＝③  end_e3＝④  end_e6＝⑤  end_e_quit＝中断

  function esc(s) {
    return String(s).replace(
      /[&<>"]/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]
    );
  }
  function artUrl(id) {
    const B = window.NOVEL_BG_URLS || {};
    return B['end_' + id] || '';
  }

  /* 演出を出して、最後にクリックされたら終わる
     d = { id, label（左上の小さい文字）, name, note, credits } */
  function play(run, d) {
    const root = document.createElement('div');
    root.id = 'ending';
    root.className = 'ending';
    root.innerHTML =
      '<div class="ed-art" style="background-image:url(' +
      artUrl(d.id) +
      ')"></div>' +
      '<div class="ed-name"><div class="ed-mk">' +
      esc(d.label) +
      '</div><div class="ed-nm">' +
      esc(d.name) +
      '</div><div class="ed-nt">' +
      esc(d.note) +
      '</div></div>' +
      '<div class="ed-shade"></div>' +
      '<div class="ed-roll"><div class="ed-roll-in">' +
      (d.credits || [])
        .map((c) =>
          c.title
            ? '<div class="ed-title">' +
              esc(c.title) +
              (c.sub ? '<span>' + esc(c.sub) + '</span>' : '') +
              '</div>'
            : '<div class="ed-cr"><div class="ed-role">' +
              esc(c.role) +
              '</div>' +
              c.names
                .map(
                  (n) => '<div class="ed-who' + (n.startsWith('（') ? ' sm' : '') + '">' + esc(n) + '</div>'
                )
                .join('') + // 「（」で始まる行は小さい字の補足
              '</div>'
        )
        .join('') +
      '</div></div>' +
      '<div class="ed-thanks"><div>' +
      esc(TUNE_END.THANKS_TEXT) +
      '</div><p>' +
      esc(TUNE_END.BACK_TEXT) +
      '</p></div>';
    document.body.appendChild(root);
    root.style.setProperty('--ed-art-w', TUNE_END.ART_W + '%');
    root.style.setProperty('--ed-art-edge', TUNE_END.ART_EDGE_W + 'vw');
    root.style.setProperty('--ed-art-down', TUNE_END.ART_DOWN + 'vh');
    root.style.setProperty('--ed-art-ms', TUNE_END.ART_FADE_MS + 'ms');
    root.style.setProperty('--ed-switch-ms', TUNE_END.SWITCH_MS + 'ms');
    root.style.setProperty('--ed-thanks-ms', TUNE_END.THANKS_FADE_MS + 'ms');

    return new Promise((done) => {
      const timers = [];
      let phase = 0,
        finished = false;
      const later = (ms, f) => timers.push(setTimeout(f, ms));
      const clear = () => {
        timers.forEach(clearTimeout);
        timers.length = 0;
      };
      // fadeIn：真なら、黒い画面のまま先にタイトルへ切り替え（done）、そのあと黒をゆっくり消す
      const finish = (fadeIn) => {
        if (finished) return;
        finished = true;
        clear();
        window.removeEventListener('keydown', onKey, true);
        window.removeEventListener('wheel', onWheel, { capture: true });
        if (fadeIn === true) {
          done();
          root.style.setProperty('--ed-in-ms', TUNE_END.IN_MS + 'ms');
          root.classList.add('p4');
          setTimeout(() => root.remove(), TUNE_END.IN_MS + 50);
        } else {
          root.remove();
          done();
        }
      };
      run.pend.push(finish);
      const roll = root.querySelector('.ed-roll-in');

      // ① 一枚絵・結末名・クレジット
      function phase1() {
        phase = 1;
        requestAnimationFrame(() => root.classList.add('p1'));
        later(TUNE_END.NAME_DELAY_MS, () => root.classList.add('p1-name'));
        later(TUNE_END.CREDIT_DELAY_MS, () => {
          roll.style.animationDuration = TUNE_END.CREDIT_SEC + 's';
          root.classList.add('p1-roll');
          later(TUNE_END.CREDIT_SEC * 1000 + TUNE_END.AFTER_CREDIT_MS, phase2);
        });
      }
      // ② Thank you for playing!
      function phase2() {
        clear();
        phase = 2;
        root.classList.add('p1', 'p1-name', 'p2');
      }
      // ②になるまでは何もしない（エンディング中は操作できない）
      function next() {
        if (phase !== 2) return;
        // ③ 暗転してからタイトルへ
        phase = 3;
        root.style.setProperty('--ed-out-ms', TUNE_END.OUT_MS + 'ms');
        root.classList.add('p3');
        later(TUNE_END.OUT_MS, () => finish(true));
      }
      // キーはすべてここで止める（Esc でメニュー、L でログなどが開かないように）
      function onKey(e) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Enter' || e.key === ' ') next();
      }
      // ホイールも止める（上に回すと会話ログが開くため）
      function onWheel(e) {
        e.stopPropagation();
      }
      root.addEventListener('click', next);
      window.addEventListener('keydown', onKey, true);
      window.addEventListener('wheel', onWheel, { capture: true });
      phase1();
    });
  }

  window.Ending = { play, TUNE_END };
})();
