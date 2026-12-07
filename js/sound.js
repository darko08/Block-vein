// Recorded sounds only. See README for sources.
(function () {
  const BV = window.BV;
  let mgr = null, camp = null, muted = false;
  const play = (key, volume, rate) => { if (mgr && !muted && !mgr.locked) mgr.play(key, { volume, rate: rate || 1 }); };

  BV.sound = {
    files: ['pick', 'stone', 'chime', 'smelter', 'camp'],
    init(manager, isMuted) { mgr = manager; muted = isMuted; mgr.mute = muted; },
    setMuted(v) { muted = v; if (mgr) mgr.mute = v; },
    hit(strong) { play('pick', strong ? 0.9 : 0.6, 0.92 + Math.random() * 0.16); },
    crumble() { play('stone', 0.6, 0.9 + Math.random() * 0.2); },
    ore() { play('chime', 0.5, 0.95 + Math.random() * 0.15); },
    smelt() { play('smelter', 0.55); },
    tap() { play('pick', 0.15, 1.7); },
    ambience(on) {
      if (!mgr) return;
      if (!camp) camp = mgr.add('camp', { loop: true, volume: 0.35 });
      if (on && !camp.isPlaying) {
        if (mgr.locked) mgr.once('unlocked', () => this.ambience(this.wantCamp));
        else camp.play();
      }
      if (!on && camp.isPlaying) camp.stop();
      this.wantCamp = on;
    }
  };
})();
