/* 進み具合で見た目が変わる物（廃坑の入口・机や祭壇や枕元の石）の状態を決める。画面に依存しない */
(function () {
  'use strict';
  const STATEFUL_SCENES = Object.freeze([
    'mine_gate',
    'crys_secret',
    'altar',
    'house_night_desk',
    'house_stone'
  ]);
  function snapshot(scene, flags, local) {
    flags = flags || {};
    local = local || {};
    return Object.freeze({
      scene,
      mineGateOpen: scene === 'mine_gate' && (local.gate === 'gate_unlocked' || !!flags.mineGateUnlocked),
      // 石を手に持つ絵が出ている間は、机・祭壇・枕元には石を置かない（石が2つに見えないように）
      houseDeskCleared: scene === 'house_night_desk' && (!!local.deskOff || !!local.stoneHeld),
      // 祭壇の石は、物語で取るまで祭壇の上にある
      altarStonePresent: !(
        scene === 'altar' &&
        (local.altarStoneTaken || !!flags.stone || !!local.stoneHeld)
      ),
      pillowStonePresent: scene === 'house_stone' && !!local.pillowStone && !local.stoneHeld
    });
  }
  window.VisualState = { STATEFUL_SCENES, snapshot };
})();
