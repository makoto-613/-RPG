/* 謎解きの盤面が、どの難易度でも解けるかを確かめる（画面なし）。手数と「考えどころの数」も出す
   考えどころ：区画1＝砂袋・トロッコを押す回数／区画4＝鏡を回す回数／区画7＝火を灯す回数 */
const makeCore = require('../js/puzzle/core.js'), LV = require('../js/data/levels.js');
const KEY = { s0: (e) => e.t === 'herd' || e.t === 'pen', s1: (e) => e.t === 'push' || e.t === 'slot', s4: (e) => e.t === 'rot', s7: (e) => e.t === 'light' };
let bad = 0; const rows = [];
for (const d of ['easy', 'normal', 'hard']) {
  const C = makeCore(LV[d]);
  for (const sid of d === 'hard' ? ['s0', 's1', 's4', 's7'] : ['s0', 's1', 's4']) { // 灯火の回廊（s7）は、むずかしいだけ
    const L = LV[d][sid], M = C.MODS[sid], s0 = M.init(L);
    // 羊追いは羊が多いと幅優先探索では大きすぎるので、目安の距離で探す（最短とは限らない）。入口の真下2マスが空いているかも確かめる
    const r = sid === 's0' ? C.solve('s0', L, s0) : C.bfs(sid, L, s0, (s) => M.solved(L, s), { limit: 3000000 });
    if (sid === 's0') { const g = M.prep(L).gate; if (L.rows[g[1] + 1][g[0]] !== '.' || L.rows[g[1] + 2][g[0]] !== '.') { bad++; rows.push(`NG ${d} s0 入口の真下がふさがっている`); } }
    if (!r.path) { bad++; rows.push(`NG ${d} ${sid} 解けない`); continue; }
    let s = s0, n = 0; for (const a of r.path) { const o = M.step(L, s, a); if (o.ev.some(KEY[sid])) n++; s = o.s; }
    let extra = '';
    if (sid === 's1') {   // 「二人で登る」で崩れたあとも、積み直せるか
      const rl = C.bfs(sid, L, s0, (x) => x.locked, { limit: 3000000 }); let t = s0; for (const a of rl.path) t = M.step(L, t, a).s;
      const rc = C.bfs(sid, L, M.collapse(L, t), (x) => M.solved(L, x), { limit: 3000000 }); if (!rc.path) { bad++; extra = ' 積み直しNG'; } else extra = ' 積み直し' + rc.path.length + '手';
    }
    if (sid === 's4') { const rb = C.bfs(sid, L, s0, (x) => x.bonus && M.solved(L, x), { limit: 3000000 }); if (!rb.path) { bad++; extra = ' 隠し部屋NG'; } else extra = ' 隠し部屋も開けて' + rb.path.length + '手'; }
    rows.push(`OK ${d.padEnd(6)} ${sid} 最短${String(r.path.length).padStart(3)}手 考えどころ${String(n).padStart(3)} 調べた状態${String(r.states).padStart(8)}${extra}`);
  }
}
// 羊は前がふさがっていると動かない（横へよけない）。左の壁ぎわの羊を、さらに左へ押してみる
{
  const C = makeCore(LV.easy), M = C.MODS.s0;
  const L = { rows: ['###########', '#t..BBB..y#', '#...BBB...#', '#...BgB...#', '#.........#', '#h.P......#', '#.........#', '#.........#', '###########'] };
  let s = M.init(L); s = M.step(L, s, 'L').s; // ルノを羊の右へ
  const o = M.step(L, s, 'L');
  if (o.changed || !o.ev.some((e) => e.k === 'sheep_stuck')) { bad++; rows.push('NG 羊が壁ぎわから横へよけた'); } else rows.push('OK 壁ぎわの羊は、押しても動かない');
}
console.log(rows.join('\n'));
if (bad) { console.log('解けない盤面があります'); process.exitCode = 1; }
