/* ==========================================================================
   puzzle.js ― 謎解き（序章 羊追い／区画1 トロッコと砂袋／区画4 鏡と水晶／区画7 灯火の回廊）の進行
   盤面のルールは core.js、絵は render.js、物語の側の反応は sections.js から渡される「hooks」が受け持ちます。
   謎の名前（s0・s1・s4・s7）は、物語の中の区画の番号（序章＝0）と同じです。
   ========================================================================== */
(function () {
  'use strict';

  /* ★ 調整用の数値（ここを書き換えると遊び心地が変わります） */
  const TUNE_P = {
    MOVE_SPEED: 6, // キャラクターが歩く速さ（マス／秒。11月11日に9→6）
    REPEAT_DELAY: 280, // 方向ボタンを押し続けたとき、連続移動が始まるまでの時間（ミリ秒）
    REPEAT_MS: 125, // 連続移動の間隔（ミリ秒）
    AUTO_MS: 170, // 「答えを自動で見る」の1手あたりの時間（ミリ秒）
    BUMP_MS: 170, // ぶつかったとき、体が揺れる長さ（ミリ秒）
    SWIPE_PX: 26, // 盤面をなぞって動かすとき、何ピクセル以上で一歩とみなすか
    FLAM_HINT_SEC: 45, // 11月26日：この秒数のあいだ、盤面で何もしないと、フラメトが吠えて次のヒントを教えてくれる（0 にすると出さない）。ヒントを使い切ったら出さない
    FLAM_BARK_MS: 1400, // そのとき、フラメトが吠える絵にしておく時間（ミリ秒）
    SETTLE_MAX_MS: 1500 // 着いた・解けたときの音は、ルノ・フラメト・羊・砂袋・トロッコが動き終わるのを待ってから鳴らす。待つのはこの時間まで（ミリ秒）
  };

  const $ = (id) => document.getElementById(id);
  const UI = window.UI,
    STORY = window.STORY,
    LEVELS = window.LEVELS,
    sfx = (n, v) => window.Sound.sfx(n, v); // LEVELS：{ easy, normal, hard }（難易度ごとの盤面）
  const core = makeCore(LEVELS.easy),
    MODS = core.MODS;
  const nowMs = () => performance.now();
  const sleep = UI.sleep,
    CANCEL = UI.CANCEL;

  const P = {
    sid: null,
    diff: 'easy',
    L: null,
    M: null,
    s: null,
    base: null,
    hist: [],
    moves: 0,
    vis: null,
    fx: [],
    flags: {},
    run: null,
    busy: false,
    shake: null,
    fade: null,
    active: false,
    hooks: null,
    done: false
  };
  let R = null,
    auto = null,
    last = 0;

  const mkEnt = (x, y, dir) => ({
    x,
    y,
    tx: x,
    ty: y,
    dir: dir || 'D',
    ph: 0,
    moving: false,
    pose: null,
    shk: 0,
    lift: 0,
    over: false
  });
  /* ---------------- 盤面の上の動き（人物・物をなめらかに動かす） ---------------- */
  function stepEnt(e, dt) {
    const dx = e.tx - e.x,
      dy = e.ty - e.y,
      d = Math.hypot(dx, dy);
    if (d < 1e-4) {
      e.x = e.tx;
      e.y = e.ty;
      e.moving = false;
      return;
    }
    const m = Math.min(d, TUNE_P.MOVE_SPEED * dt);
    e.x += (dx / d) * m;
    e.y += (dy / d) * m;
    e.ph += m;
    e.moving = true;
    e.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : dy > 0 ? 'D' : 'U';
  }
  function updVis(dt) {
    const V = P.vis;
    if (!V) return;
    stepEnt(V.luno, dt);
    stepEnt(V.flam, dt);
    if (V.sheep) V.sheep.forEach((e) => stepEnt(e, dt));
    if (V.sheep) V.sheep = V.sheep.filter((e) => !(e.pen && !e.moving && e.x === e.tx && e.y === e.ty)); // 小屋に入った羊は、入口まで歩いてから消える
    if (P.sid === 's1') {
      const tr = V.trolley,
        d = tr.tx - tr.x;
      tr.x =
        Math.abs(d) < 0.01
          ? tr.tx
          : tr.x + Math.sign(d) * Math.min(Math.abs(d), TUNE_P.MOVE_SPEED * 0.9 * dt);
      V.bags.forEach((b) => {
        const dx = b.tx - b.x,
          dy = b.ty - b.y,
          dd = Math.hypot(dx, dy);
        if (dd < 0.01) {
          b.x = b.tx;
          b.y = b.ty;
        } else {
          const m = Math.min(dd, TUNE_P.MOVE_SPEED * 0.9 * dt);
          b.x += (dx / dd) * m;
          b.y += (dy / dd) * m;
        }
      });
      V.bags = V.bags.filter((b) => !(b.absorb != null && b.x === b.tx && b.y === b.ty));
    }
  }
  function freeNeighbor(x, y) {
    const rows = P.L.rows;
    for (const d of ['D', 'L', 'R', 'U']) {
      const nx = x + core.DIRS[d][0],
        ny = y + core.DIRS[d][1];
      if (nx < 0 || ny < 0 || nx >= 11 || ny >= 9) continue;
      if ('#XoG'.indexOf(rows[ny][nx]) >= 0) continue;
      if (P.sid === 's7' && P.M.prep(P.L).pos[rows[ny][nx]]) continue; // 燭台の上には置かない
      return [nx, ny];
    }
    return [x, y];
  }
  // 論理の状態に合わせて見た目の目標を決める。snap が真なら即座に移す（戻す・やり直し・開始時）
  function syncVis(snap) {
    const V = P.vis,
      s = P.s,
      sid = P.sid;
    const put = (e, x, y) => {
      e.tx = x;
      e.ty = y;
      if (snap) {
        e.x = x;
        e.y = y;
        e.moving = false;
      }
    };
    put(V.luno, s.px, s.py);
    if (snap) {
      const f = freeNeighbor(s.px, s.py);
      put(V.flam, f[0], f[1]);
    }
    if (sid === 's0' && snap) V.sheep = s.sh.map((q) => mkEnt(q[0], q[1], 'L'));
    if (sid === 's1' && snap) {
      V.trolley.tx = V.trolley.x = s.tx;
      V.bags = s.bags.map((b) => ({ x: b[0], y: b[1], tx: b[0], ty: b[1] }));
    }
    if (snap) {
      V.luno.pose = null;
      V.flam.pose = null;
      V.luno.over = V.flam.over = false;
      V.luno.lift = V.flam.lift = 0;
    }
  }

  /* ---------------- 効果 ---------------- */
  const fxSpark = (x, y, n, c) => {
    for (let i = 0; i < n; i++)
      P.fx.push({
        k: 'spark',
        x,
        y,
        vx: (Math.random() - 0.5) * 1.5,
        vy: -Math.random() * 1.1,
        t0: nowMs(),
        life: 450 + Math.random() * 350,
        c: c || '#ffe9a8',
        r: 0.05 + Math.random() * 0.04
      });
  };
  const fxRing = (x, y, c) =>
    P.fx.push({ k: 'ring', x, y, t0: nowMs(), life: 650, c: c || '#fff3c0', r0: 0.1, r1: 0.62 });
  const shakeScreen = (ms, amp) => {
    P.shake = { until: nowMs() + ms, ms, amp };
  };
  const sys = (t) => UI.sys(t);
  // 謎解きの文。難易度ごとに違う文（story.js の puz.〇〇.diff）があれば、そちらを使う
  const PT = () => {
    const b = STORY.puz[P.sid];
    return Object.assign({}, b, (b.diff || {})[P.diff]);
  };
  const idle = () => UI.sys('目標：' + PT().goal);

  /* ---------------- 状態の表示（盤面の上の札） ---------------- */
  function updateChips() {
    if (!P.sid) return;
    const s = P.s,
      L = P.L,
      sid = P.sid,
      p = P.M.prep(L),
      out = [];
    const c = (t, cls) => out.push('<span class="chip ' + (cls || '') + '">' + t + '</span>');
    c('手数 ' + P.moves);
    c('<span class="key-dot key-move"></span>移動　<span class="key-dot key-use"></span>仕掛け　× 通行不可');
    const hn = Math.min(Math.max(0, P.flags.hintN || 0), (PT().hints || []).length);
    c('ヒント ' + hn + '／' + (PT().hints || []).length);
    if (sid === 's0') {
      const m = P.M.prep(L).sheep.length;
      c('小屋の羊 ' + s.inn + '／' + m, s.inn === m ? 'good' : '');
    } else if (sid === 's1') {
      const n = s.filled.filter(Boolean).length;
      c('足場 ' + n + '／' + s.filled.length, n === s.filled.length ? 'good' : '');
      c(s.locked ? 'トロッコ 固定' : 'トロッコ 未固定', s.locked ? 'good' : '');
      c(s.chock ? '車輪止め あり' : '車輪止め なし', s.chock ? '' : 'good');
    } else if (sid === 's7') {
      const on = p.ids.filter((id) => s.on[id]).length;
      c('灯っている火 ' + on);
      c(s.on.M ? '扉 開' : '扉 閉', s.on.M ? 'good' : '');
    } else if (sid === 's4') {
      const lc = P.M.litCount(L, s.ms);
      c('光った水晶 ' + lc.n + '／' + p.cry.length, s.open ? 'good' : '');
      c(s.open ? '通常の扉 開' : '通常の扉 閉', s.open ? 'good' : '');
      c(s.bonus ? '隠し部屋 開' : '隠し部屋 閉', s.bonus ? 'good' : '');
    }
    $('chips').innerHTML = out.join('');
    const hintBtn = $('btn-hint'),
      numHints = (PT().hints || []).length;
    if (hintBtn) {
      const progress = Math.min(numHints, Math.max(0, P.flags.hintN || 0));
      hintBtn.textContent = numHints
        ? 'ヒント ' + (progress < numHints ? progress + 1 + '/' + numHints : '再表示')
        : 'ヒント';
      hintBtn.setAttribute('aria-label', '現在の謎解きのヒントを表示');
    }
  }

  /* ---------------- 操作 ---------------- */
  function act(a) {
    if (P.busy || !P.active || !P.run || P.run.dead) return;
    P.lastTry = nowMs(); // 何か操作した（ぶつかっただけでも）：フラメトのヒントまでの時間を数えなおす
    const prev = P.s,
      V = P.vis;
    const r = P.M.step(P.L, P.s, a);
    const who = V.luno;
    if (a !== 'S') who.dir = a;
    if (!r.changed) {
      onBump(r, who);
      return;
    }
    P.hist.push({ s: prev, moves: P.moves });
    if (P.hist.length > 500) P.hist.shift();
    P.s = r.s;
    P.moves++;
    // 勝利直後は最後の操作をやり直せる直前の状態で保存する
    if (window.__autoSaveProgress) {
      const won = r.ev.some((e) => e.t === 'win');
      window.__autoSaveProgress('puzzle', {
        sid: P.sid,
        puzzleS: won ? prev : P.s,
        moves: won ? P.moves - 1 : P.moves,
        hist: won ? P.hist.slice(0, -1) : P.hist.slice(-80),
        flags: Object.assign({}, P.flags)
      });
    }
    V.luno.tx = r.s.px;
    V.luno.ty = r.s.py;
    if (r.moved) {
      V.flam.tx = prev.px;
      V.flam.ty = prev.py;
    }
    if (window.Tutor) window.Tutor.note((r.moved ? ['move'] : []).concat(r.ev.map((e) => e.t))); // 操作の練習に知らせる
    const tasks = [];
    handleEvents(r.ev, prev, r.s, tasks, a);
    updateChips();
    if (tasks.length) runTasks(tasks);
    else if (!r.ev.some((e) => e.t === 'win')) savePuzzle();
  }
  // 盤面の上の動くもの（ルノ・フラメト・羊・砂袋・トロッコ）が、すべて行き先に着いたか
  function settled() {
    const V = P.vis;
    if (!V) return true;
    const at = (e) => !e || (e.x === e.tx && e.y === e.ty);
    return (
      at(V.luno) &&
      at(V.flam) &&
      (V.sheep || []).every(at) &&
      (V.bags || []).every(at) &&
      (!V.trolley || V.trolley.x === V.trolley.tx)
    );
  }
  // 動き終わってから鳴らす・光らせる（音が動きより先にならないように）。謎解きを離れていたら何もしない
  function arrive(f) {
    const run = P.run;
    UI.until(run, settled, TUNE_P.SETTLE_MAX_MS)
      .then(() => {
        if (P.run === run && !run.dead) f();
      })
      .catch(() => {});
  }
  function onBump(r, who) {
    who.shk = nowMs() + TUNE_P.BUMP_MS;
    const ev = r.ev[0];
    if (!ev || ev.t !== 'bump') return;
    const fx = STORY.puz[P.sid].fx.bump[ev.k];
    sfx('bump');
    if (ev.k === 'sheep_stuck') sfx('baa'); // 動けない羊を押しても鳴く
    const t = typeof fx === 'function' ? fx(ev.ch) : fx;
    if (t) sys(t);
  }
  function runTasks(tasks) {
    const run = P.run;
    P.busy = true;
    (async () => {
      try {
        await UI.until(run, settled, TUNE_P.SETTLE_MAX_MS); // 解けた・扉が開いたあとの会話や音は、動き終わってから
        for (const t of tasks) {
          await t(run, api);
        }
      } catch (e) {
        if (e !== CANCEL) {
          console.error(e);
        }
      } finally {
        if (P.run === run && !run.dead) {
          P.busy = false;
          savePuzzle();
        }
      }
    })();
  }

  /* ---------------- 出来事（イベント）ごとの反応 ---------------- */
  function handleEvents(evs, prev, s, tasks, a) {
    const sid = P.sid,
      S = STORY.puz[sid],
      V = P.vis,
      p = P.M.prep(P.L),
      H = P.hooks || {};
    evs.forEach((e) => {
      if (sid === 's0') {
        const sh = V.sheep.find((q) => !q.pen && q.tx === e.from[0] && q.ty === e.from[1]);
        if (e.t === 'herd') {
          if (sh) {
            sh.tx = e.to[0];
            sh.ty = e.to[1];
          }
          sfx('baa'); // 羊を押したときは、引きずる音ではなく羊の鳴き声だけ
        } else if (e.t === 'pen') {
          if (sh) {
            sh.tx = e.to[0];
            sh.ty = e.to[1];
            sh.pen = true;
          }
          sfx('baa');
          arrive(() => {
            // 羊を小屋に入れたら、謎解きのクリア音（11月26日：犬の鳴き声から変えた）。最後の1匹は、すぐあとに全体のクリア音が鳴るので鳴らさない
            if (e.n < e.m) sfx('win');
            fxSpark(e.to[0], e.to[1] - 0.3, 10, '#ffe9a8');
            fxRing(e.to[0], e.to[1], '#fff3c0');
          });
          sys(S.fx.pen(e.n, e.m));
        } else if (e.t === 'win') {
          if (H.win) tasks.push(H.win);
        }
        return;
      }
      if (sid === 's1') {
        if (e.t === 'chock') {
          sfx('click');
          sys(S.fx.chock);
          fxSpark(p.chock[0], p.chock[1] - 0.2, 6, '#e9c98a');
        } else if (e.t === 'push' && e.k === 'trolley') {
          V.trolley.tx = e.to;
          sfx('push');
        } else if (e.t === 'push' && e.k === 'bag') {
          const b = V.bags.find((q) => q.tx === e.from[0] && q.ty === e.from[1]);
          if (b) {
            b.tx = e.to[0];
            b.ty = e.to[1];
          }
          sfx('push');
        } else if (e.t === 'slot') {
          const b = V.bags.find((q) => q.tx === e.from[0] && q.ty === e.from[1]);
          if (b) {
            b.tx = e.to[0];
            b.ty = e.to[1];
            b.absorb = e.i;
          }
          sfx('push');
          arrive(() => {
            sfx('plate');
            fxSpark(e.to[0], e.to[1] - 0.2, 8, '#ffe9a8');
          });
          sys(S.fx.slot(s.filled.filter(Boolean).length, s.filled.length));
        } else if (e.t === 'locked') {
          arrive(() => {
            sfx('plate');
            fxRing(p.goal[0], p.goal[1], '#ffe08a');
          });
          sys(S.fx.locked);
        } else if (e.t === 'ready') {
          if (H.ready) tasks.push(H.ready);
        }
      } else if (sid === 's4') {
        if (e.t === 'rot') {
          sfx('rot');
        } else if (e.t === 'lit') {
          if (P.flags.lastLit !== e.n) {
            sys(S.fx.lit(e.n, e.of));
            if (P.flags.lastLit != null && e.n > P.flags.lastLit) sfx('lit');
          }
          P.flags.lastLit = e.n;
        } else if (e.t === 'open') {
          V.doorPending = true; // 扉は、ルノたちが動き終わってから開く
          arrive(() => {
            V.doorPending = false;
            V.doorAt = performance.now();
            fxRing(p.exit[0], p.exit[1], '#ffe08a');
            p.cry.forEach((q) => fxSpark(q[0], q[1] - 0.4, 6, '#bfe9ff'));
            sfx('open');
          });
          if (H.open) tasks.push(H.open);
        } else if (e.t === 'close') {
          // 光が届かなくなって、扉が閉じた
          V.doorPending = false;
          V.doorAt = null;
          sfx('warn');
          sys(S.fx.close);
        } else if (e.t === 'bonus') {
          sfx('item', 'hidden');
          const q = p.bon[0];
          fxSpark(q[0], q[1] - 0.4, 12, '#a8ffd0');
          if (H.bonus) tasks.push(H.bonus);
        } else if (e.t === 'win') {
          if (H.win) tasks.push(H.win);
        }
      } else if (sid === 's7') {
        const pos = p.pos;
        if (e.t === 'light') {
          if (e.id !== 'M') sfx('lit'); // まんなかのランプは、扉が開く音（謎が解けたときと同じ音）を鳴らす
          const q = pos[e.id];
          fxRing(q[0], q[1] - 0.3, '#ffcf7a');
          fxSpark(q[0], q[1] - 0.6, 10, '#ffd98a');
          e.off.forEach((o) => {
            const r = pos[o];
            fxSpark(r[0], r[1] - 0.5, 6, '#9aa0c8');
          });
          sys(S.fx.light(e.id, e.off));
        } else if (e.t === 'open') {
          V.doorPending = true; // 扉は、ルノたちが動き終わってから開く
          arrive(() => {
            V.doorPending = false;
            V.doorAt = performance.now();
            sfx('win');
            fxRing(p.door[0], p.door[1], '#ffe08a');
          });
          sys(S.fx.open);
          if (H.open) tasks.push(H.open);
        } else if (e.t === 'close') {
          sfx('warn');
          sys(S.fx.close);
        } else if (e.t === 'win') {
          if (H.win) tasks.push(H.win);
        }
      }
    });
  }

  /* ---------------- 途中経過の保存 ---------------- */
  function savePuzzle() {
    if (window.__autoSaveProgress && P.active)
      window.__autoSaveProgress('puzzle', {
        sid: P.sid,
        puzzleS: P.s,
        moves: P.moves,
        hist: P.hist.slice(-80),
        flags: P.flags
      });
  }
  /* ---------------- 戻す・やり直し・ヒント・答え ---------------- */
  function undo() {
    if (P.busy || !P.active || !P.hist.length) return;
    const h = P.hist.pop();
    P.s = h.s;
    P.moves = h.moves;
    P.flags.lastLit = null;
    syncVis(true);
    updateChips();
    savePuzzle();
    sfx('click');
    sys('ひとつ戻した。');
    if (window.Tutor) window.Tutor.note(['undo']);
  }
  function reset() {
    if (P.busy || !P.active) return;
    P.s = core.cl(P.base);
    P.hist = [];
    P.moves = 0;
    P.flags.lastLit = null;
    syncVis(true);
    updateChips();
    savePuzzle();
    sfx('click');
    sys('やり直した。');
  }
  function hint(lead) {
    if (P.busy || !P.active) return;
    const hs = PT().hints || [];
    if (!hs.length) {
      sys('この仕掛けのヒントはありません。');
      return;
    }
    const n = Math.min(Math.max(0, P.flags.hintN || 0), hs.length - 1);
    P.flags.hintN = Math.min(hs.length, n + 1);
    updateChips();
    savePuzzle();
    sfx('click');
    sys((lead || '') + 'ヒント ' + (n + 1) + '／' + hs.length + '：' + hs[n]);
    P.lastTry = nowMs();
  }
  // 11月26日：しばらく何もしないと、フラメトが吠えて、次のヒントを教えてくれる（ヒントのボタンと同じ数え方。使い切ったら何もしない）
  function flamHint(now) {
    if (!TUNE_P.FLAM_HINT_SEC || P.busy || !P.active || auto || P.done || !P.vis) return;
    if (now - (P.lastTry || now) < TUNE_P.FLAM_HINT_SEC * 1000) return;
    if (UI.dlgOpen && UI.dlgOpen()) return; // メニューや説明を開いているあいだは出さない
    P.lastTry = now;
    const hs = PT().hints || [];
    if ((P.flags.hintN || 0) >= hs.length) return;
    const V = P.vis;
    V.flam.pose = 'flam_bark';
    sfx('bark');
    setTimeout(() => {
      if (P.vis === V && V.flam.pose === 'flam_bark') V.flam.pose = null;
    }, TUNE_P.FLAM_BARK_MS);
    hint('（フラメトが「ワンワン！」と何か教えてくれている）\n');
  }
  async function autoSolve() {
    if (P.busy || !P.active) return;
    const run = P.run,
      id = P.sid;
    UI.closeVeil();
    sys('答えを探しています……');
    await sleep(40);
    // 水晶洞（s4）は、三つの水晶に光が通って扉が開いたところで止める（出口までは自分で歩く。11月26日）
    const r =
      id === 's4' && !P.s.open
        ? core.bfs(id, P.L, P.s, (x) => x.open, { limit: 3000000 })
        : core.solve(id, P.L, P.s, { limit: id === 's0' ? 400000 : 3000000 });
    if (!r.path) {
      sys('この状態からは出口へ行けない。「やり直す」を押そう。');
      return;
    }
    if (auto) auto.dead = true;
    const me = (auto = { dead: false });
    sys('答えを自動で見せている。止めるには、どれかのキーやボタンを押そう。（' + r.path.length + '手）');
    for (const a of r.path) {
      while (P.busy && !me.dead && !run.dead) await sleep(80);
      if (me.dead || run.dead || !P.active) break;
      act(a);
      await sleep(TUNE_P.AUTO_MS);
    }
    if (auto === me) auto = null;
  }
  const stopAuto = () => {
    if (auto) {
      auto.dead = true;
      auto = null;
    }
  };

  /* ---------------- 入力（ゲーム全体のキー・タップから呼ばれる） ---------------- */
  let lastAct = 0;
  const KEYMAP = {
    ArrowUp: 'U',
    ArrowDown: 'D',
    ArrowLeft: 'L',
    ArrowRight: 'R',
    w: 'U',
    s: 'D',
    a: 'L',
    d: 'R',
    W: 'U',
    S: 'D',
    A: 'L',
    D: 'R'
  };
  function key(e) {
    if (!P.active) return false;
    const k = e.key;
    if (KEYMAP[k]) {
      e.preventDefault();
      stopAuto();
      if (e.repeat && nowMs() - lastAct < TUNE_P.REPEAT_MS) return true;
      lastAct = nowMs();
      act(KEYMAP[k]);
      return true;
    }
    if (k === 'z' || k === 'Z') {
      stopAuto();
      undo();
      return true;
    }
    if (k === 'r' || k === 'R') {
      stopAuto();
      reset();
      return true;
    }
    if (k === 'h' || k === 'H') {
      hint();
      return true;
    }
    return false;
  }
  function swipe(dx, dy) {
    stopAuto();
    act(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : dy > 0 ? 'D' : 'U');
  }
  // 着色された隣接マスをタップして1手実行。非隣接マスをタップしても移動しない。
  function tap(clientX, clientY) {
    if (!P.active || P.busy || !P.s) return false;
    const canvas = $('cv'),
      rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    const x = Math.floor(((clientX - rect.left) / rect.width) * 11);
    const y = Math.floor(((clientY - rect.top) / rect.height) * 9);
    const dx = x - P.s.px,
      dy = y - P.s.py;
    if (Math.abs(dx) + Math.abs(dy) !== 1) return false;
    const dir = dx === 1 ? 'R' : dx === -1 ? 'L' : dy === 1 ? 'D' : 'U';
    // 操作で変化するマスもstepがchangedを返す。元の判定を再利用する。
    const preview = P.M.step(P.L, P.s, dir);
    if (!preview.changed) return false;
    stopAuto();
    act(dir);
    return true;
  }

  function bindPad() {
    let timer = null,
      rep = null;
    const stop = (btn) => {
      clearTimeout(timer);
      clearInterval(rep);
      timer = rep = null;
      if (btn) btn.classList.remove('on');
    };
    document.querySelectorAll('.ar').forEach((btn) => {
      const a = btn.dataset.a;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        window.Sound.ac();
        stopAuto();
        if (UI.advance()) return;
        btn.classList.add('on');
        act(a);
        stop();
        timer = setTimeout(() => {
          rep = setInterval(() => act(a), TUNE_P.REPEAT_MS);
        }, TUNE_P.REPEAT_DELAY);
        try {
          btn.setPointerCapture(e.pointerId);
        } catch (x) {
          /* 無視 */
        }
      });
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) =>
        btn.addEventListener(ev, () => stop(btn))
      );
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    });
    $('btn-undo').onclick = () => {
      stopAuto();
      undo();
    };
    $('btn-reset').onclick = () => {
      stopAuto();
      reset();
    };
    $('btn-hint').onclick = () => hint();
  }

  /* ---------------- 謎解きを始める／終える ---------------- */
  /* run：進行の札。sid：'s0'|'s1'|'s4'|'s7'（区画の番号）。hooks：物語の側の反応 { ready, trigger, open, bonus, win }（それぞれ async (run, api)）
     戻り値：謎解きが終わる（hooks の中で api.finish() が呼ばれる）と解決する Promise */
  function start(run, sid, hooks, diff, initialFlags) {
    // diff：難易度（easy／normal／hard）。盤面と目標・ヒントの文が変わる
    stopAuto();
    P.diff = LEVELS[diff] ? diff : 'easy';
    P.run = run;
    P.sid = sid;
    P.L = LEVELS[P.diff][sid] || LEVELS.easy[sid]; // 序章の羊追いも、難易度ごとに盤面が変わる
    P.M = MODS[sid];
    P.hooks = hooks || {};
    P.s = P.M.init(P.L);
    P.base = core.cl(P.s);
    P.hist = [];
    P.moves = 0;
    P.lastTry = nowMs(); // フラメトのヒントまでの時間を、ここから数える
    P.t0 = nowMs(); // 謎解きを始めた時刻（羊追いの結果で、かかった時間を出す）
    P.fx = [];
    P.shake = null;
    P.fade = null;
    P.done = false;
    P.flags = Object.assign({ hintN: 0, lastLit: null }, initialFlags || {});
    const saved = window.__takeGameResume && window.__takeGameResume('puzzle', sid);
    if (saved && saved.puzzleS && Number.isInteger(saved.puzzleS.px) && Number.isInteger(saved.puzzleS.py)) {
      P.s = core.cl(saved.puzzleS);
      P.moves = Math.max(0, saved.moves || 0);
      P.hist = Array.isArray(saved.hist) ? saved.hist.slice(-80) : [];
      P.flags = Object.assign(P.flags, saved.flags || {});
      UI.banner('途中の謎解きから再開しました', 'good', 2600);
    }
    P.vis = { luno: mkEnt(0, 0, 'U'), flam: mkEnt(0, 0, 'U'), trolley: { x: 0, tx: 0 }, bags: [], sheep: [] };
    syncVis(true);
    updateChips();
    $('choices').innerHTML = '';
    P.busy = false;
    P.active = true;
    savePuzzle();
    idle();
    // 操作の練習：このプレイで、この謎解きがはじめてのときだけ（game.js が覚えている）
    if (window.Tutor && window.__tutorOnce && window.__tutorOnce(sid)) window.Tutor.start(sid);
    return new Promise((res) => {
      P.res = res;
      run.pend.push(res);
    }).then(() => UI.guard(run));
  }
  function finish() {
    P.active = false;
    P.busy = false;
    if (window.Tutor) window.Tutor.stop();
    const r = P.res;
    P.res = null;
    if (r) r();
  }
  function stop() {
    stopAuto();
    P.active = false;
    P.busy = false;
    if (window.Tutor) window.Tutor.stop();
  }

  /* ---------------- 毎フレームの描画 ---------------- */
  function draw(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (!P.active || !P.vis) return false;
    updVis(dt);
    flamHint(now);
    R.frame(P, now);
    return true;
  }

  const api = {
    P,
    MODS,
    core,
    syncVis,
    updateChips,
    freeNeighbor,
    fxSpark,
    fxRing,
    shakeScreen,
    finish,
    stop,
    sys,
    idle,
    mkEnt
  };

  function init(canvas) {
    R = window.Render.create(canvas);
    bindPad();
  }

  window.Puzzle = {
    init,
    start,
    finish,
    stop,
    draw,
    key,
    swipe,
    tap,
    autoSolve,
    P,
    TUNE_P,
    active: () => P.active,
    busy: () => P.busy
  };
})();
