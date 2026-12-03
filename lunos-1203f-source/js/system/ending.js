/* 結末のあとの演出（11月16日）
   ① 結末の一枚絵：左上に結末名、右側にクレジットが下から上へ流れる
   ② 一枚絵が暗くなり「Thank you for playing!」→ クリックでタイトルへ
   （11月16日：「あなたの選択」は没入感を保つため外した）
   11月20日：①のあいだは、キー・ホイールを受けつけない（早送りもメニューも開かない）。
   11月26日：①のあいだにクリックすると「スキップ」のボタンが出て、押すと②へ進む。
   ②の「クリックでタイトルへ」だけ、クリック（または Enter・スペース）で進む
   11月21日：②でクリックしたら暗転してから、タイトル画面が浮かび上がる */
(function () {
  'use strict';

  /* ---------------- 調整用の数値 ---------------- */
  const TUNE_END = {
    ART_W: 80, // 結末の一枚絵を見せる幅（画面の幅の何％か）。左に寄せて、右のクレジットと重なりにくくする（11月21日：100→80）
    ART_EDGE_W: 20, // 一枚絵の右はし（クレジットと重なる所）を、だんだん透かして、うしろのぼかした絵になじませる幅（画面の幅の何％か）
    ART_EDGE_BY_END: { e1: 8, e5: 5 }, // 結末ごとに ART_EDGE_W を変える（書いていない結末は ART_EDGE_W）。12月3日：①は右寄りのフラメトが透けないよう 20→8。②（e5）も右はしのフラメトが透けないよう 20→5
    ART_SHIFT_BY_END: { e5: 4 }, // 結末ごとに、一枚絵を左へずらす量（画面の幅の何％か。左はしが切れる）。12月3日：②は、フラメトをクレジットから離すため 4（左はしの鍋が少し切れる）
    ART_DOWN: 4, // 一枚絵を下へずらす量（画面の高さの何％か）。左上の結末名・説明と、絵の間にすき間をあける
    ART_FADE_MS: 1800, // 暗転から一枚絵が浮かび上がるまでの時間（ミリ秒）
    NAME_DELAY_MS: 1200, // 一枚絵が出てから、左上の結末名が出るまでの時間（ミリ秒）
    CREDIT_DELAY_MS: 2000, // 一枚絵が出てから、クレジットが流れ始めるまでの時間（ミリ秒）
    CREDIT_SEC: 30, // クレジットが下から上へ流れきるまでの時間（秒）（11月23日：クレジットが増えたので 22→30。流れる速さはほぼ同じ）
    AFTER_CREDIT_MS: 1200, // クレジットが流れきってから、画面が切り替わるまでの時間（ミリ秒）
    SWITCH_MS: 1200, // 一枚絵が暗くなる時間（ミリ秒）
    THANKS_FADE_MS: 1400, // 「Thank you for playing!」が浮かび上がる時間（ミリ秒）
    OUT_MS: 1000, // 「Thank you for playing!」でクリックしたあと、暗転するまでの時間（ミリ秒）
    BLACK_HOLD_MS: 1800, // 暗転したまま待つ時間（ミリ秒）。11月24日：暗転をもう少し長く
    IN_MS: 1600, // 暗転のあと、タイトル画面が浮かび上がるまでの時間（ミリ秒）。11月24日：800→1600
    BGM_OUT_SEC: 1.5, // 暗転するときに、結末の曲を消していく秒数
    BGM_IN_SEC: 3, // タイトルの曲を、無音からだんだん大きくする秒数（フェードイン）
    MATE_H: 34, // 「Thank you for playing!」の両側のキャラクターの高さ（画面の高さの何％か）（11月24日）
    MATE_BLUR: 1.5, // 同じく、ぼかす強さ（ピクセル）
    MATE_SATURATE: 55, // 同じく、色の鮮やかさ（％。100＝元のまま。小さいほど色が弱い）
    MATE_OPACITY: 100, // 同じく、濃さ（％。100＝はっきり）。11月24日：「Thank you for playing!」の文字と同じ濃さに（75→100）
    THANKS_TEXT: 'Thank you for playing!',
    PRESENTED_TEXT: 'presented by TECH CAMP Employment Transition Support School', // 「Thank you for playing!」の下に出す（11月26日）
    SKIP_TEXT: 'スキップ ▶▶', // クレジットが流れている間に一度クリックすると出るボタン（押すと「Thank you for playing!」へ）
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
  // 「Thank you for playing!」の両側のキャラクター：3体（assets/ending_chars）から、毎回ランダムに2体を選ぶ
  function pickMates() {
    const all = Object.values(window.ENDING_CHAR_URLS || {});
    for (let i = all.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [all[i], all[j]] = [all[j], all[i]];
    }
    return all.slice(0, 2);
  }
  function mate(url, side) {
    return url ? '<img class="ed-mate ' + side + '" src="' + url + '" alt="">' : '';
  }
  function artUrl(id) {
    const B = window.NOVEL_BG_URLS || {};
    return B['end_' + id] || '';
  }

  /* 演出を出して、最後にクリックされたら終わる
     d = { id, label（左上の小さい文字）, name, note, credits } */
  function play(run, d) {
    const mates = pickMates();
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
      '<div class="ed-thanks"><div class="ed-ty-row">' +
      mate(mates[0], 'l') +
      '<div class="ed-ty">' +
      esc(TUNE_END.THANKS_TEXT) +
      '</div>' +
      mate(mates[1], 'r') +
      '</div><div class="ed-by">' +
      esc(TUNE_END.PRESENTED_TEXT) +
      '</div><p>' +
      esc(TUNE_END.BACK_TEXT) +
      '</p></div>' +
      '<button type="button" class="ed-skip" hidden>' +
      esc(TUNE_END.SKIP_TEXT) +
      '</button>';
    document.body.appendChild(root);
    root.style.setProperty('--ed-art-w', TUNE_END.ART_W + '%');
    root.style.setProperty('--ed-mate-h', TUNE_END.MATE_H + 'vh');
    root.style.setProperty(
      '--ed-mate-filter',
      'blur(' + TUNE_END.MATE_BLUR + 'px) saturate(' + TUNE_END.MATE_SATURATE + '%)'
    );
    root.style.setProperty('--ed-mate-op', TUNE_END.MATE_OPACITY / 100);
    const edge = TUNE_END.ART_EDGE_BY_END[d.id];
    root.style.setProperty('--ed-art-edge', (edge != null ? edge : TUNE_END.ART_EDGE_W) + 'vw');
    root.style.setProperty('--ed-art-shift', (TUNE_END.ART_SHIFT_BY_END[d.id] || 0) + 'vw');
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
      const roll = root.querySelector('.ed-roll-in'),
        skipBtn = root.querySelector('.ed-skip');
      skipBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (phase === 1) phase2(); // クレジットを飛ばして「Thank you for playing!」へ
      });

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
        skipBtn.hidden = true;
        root.classList.add('p1', 'p1-name', 'p2');
      }
      // ①のあいだに一度クリックすると、スキップのボタンを出す（11月26日）。②からは、クリックでタイトルへ
      function next() {
        if (phase === 1) {
          skipBtn.hidden = false;
          return;
        }
        if (phase !== 2) return;
        // ③ 暗転してからタイトルへ
        phase = 3;
        root.style.setProperty('--ed-out-ms', TUNE_END.OUT_MS + 'ms');
        root.classList.add('p3');
        if (window.Sound && window.Sound.stopBgm) window.Sound.stopBgm(TUNE_END.BGM_OUT_SEC); // 暗転と一緒に曲も消す
        later(TUNE_END.OUT_MS + TUNE_END.BLACK_HOLD_MS, () => finish(true));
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
