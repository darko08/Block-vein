// The app: the current block, timers, tutorial, messages, debug panel.
(function () {
  const BV = window.BV, UI = BV.UI;
  const SCREENS = ['Assay', 'Dig', 'Camp', 'Workshop', 'Codex', 'Shaft'];
  const params = new URLSearchParams(location.search);

  const TUTORIAL = [
    { text: 'Tap a rock next to your miner to start digging.', on: ['hit', 'strong'], screen: ['Dig'] },
    { text: 'Tap while the white marker is in the gold zone: one strong hit breaks the rock.', on: ['strong'], screen: ['Dig'] },
    { text: 'Back at camp, open the Smelter: 3 ore make 1 bar.', on: ['smelt'], screen: ['Dig', 'Camp', 'Workshop'] },
    { text: 'Smelt 4 iron and 2 copper bars, then craft the Iron pick at the Forge.', on: ['craft_iron'], screen: ['Dig', 'Camp', 'Workshop'] }
  ];

  const app = BV.app = {
    bal: null, state: null, chain: null, game: null, current: null, screen: 'Assay', seenAssay: null,
    events: null, networkDown: false,

    async init() {
      this.bal = await (await fetch('balance.json', { cache: 'no-cache' })).json();
      let storage;
      try { localStorage.setItem('bv.t', '1'); localStorage.removeItem('bv.t'); storage = localStorage; }
      catch (e) { const mem = {}; storage = { getItem: (k) => mem[k] || null, setItem: (k, v) => { mem[k] = v; } }; }
      this.state = BV.State(this.bal, storage);
      this.events = new Phaser.Events.EventEmitter();
      this.chain = BV.Chain(this.bal, storage, {
        block: (b, info) => this.onBlock(b, info),
        status: (s) => { this.networkDown = s === 'waiting'; this.events.emit('status'); },
        season: () => this.events.emit('jobs')
      });
      try { await Promise.race([document.fonts.load('800 32px Nunito'), new Promise((r) => setTimeout(r, 2500))]); } catch (e) { /* system font */ }
      this.config();
    },

    config() {
      this.game = new Phaser.Game({
        type: Phaser.AUTO, parent: 'game', width: UI.W, height: UI.H, backgroundColor: '#0b0705',
        scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
        scene: [BV.BootScene, BV.AssayScene, BV.DigScene, BV.CampScene, BV.WorkshopScene, BV.CodexScene, BV.ShaftScene, BV.OverlayScene]
      });
    },

    ready() {
      this.booted = true;
      this.go('Assay');
      this.chain.start();
      setInterval(() => this.tick(), 1000);
      this.debug();
    },

    go(name, data) {
      if (!this.booted) return; // the pictures are still loading
      SCREENS.forEach((s) => { if (s !== name && (this.game.scene.isActive(s) || this.game.scene.isPaused(s))) this.game.scene.stop(s); });
      this.screen = name;
      if (this.game.scene.isActive(name)) this.game.scene.getScene(name).scene.restart(data || {});
      else this.game.scene.start(name, data || {});
      this.game.scene.bringToTop('Overlay');
      this.events.emit('screen');
    },
    // listeners that die with their scene
    listen(scene, event, fn) {
      this.events.on(event, fn);
      scene.events.once('shutdown', () => this.events.off(event, fn));
    },

    season() {
      return this.chain.tip ? this.state.syncSeason(this.chain.tip.height) : null;
    },

    open(block, extra) {
      const assay = BV.assay(block, this.chain.history, this.bal);
      this.current = Object.assign({ block, assay, cave: BV.cave(block, assay, this.bal) }, extra);
      this.state.progress(this.current.cave);
      this.state.save();
      this.crewAt = [];
    },

    onBlock(block, info) {
      const prev = this.current;
      this.state.syncSeason(block.height);
      // live arrivals start now; a block found at start-up has been open since its own timestamp
      const openedAt = info.live ? Date.now() : Math.min(Date.now(), block.timestamp * 1000);
      this.open(block, { openedAt, arrived: Date.now(), live: info.live });
      let missed = null;
      if (info.live && info.before) {
        const window = this.bal.missedVeinSeconds;
        const between = this.chain.history[block.height - 1];
        if (between && between.height > info.before.height && block.timestamp - between.timestamp < window) missed = between;
        else if (prev && !prev.sim && prev.live && Date.now() - prev.arrived < window * 1000 && prev.block.height < block.height) missed = prev.block;
      }
      this.events.emit('status');
      if (info.first || !prev) { if (this.screen === 'Assay') this.go('Assay'); return; }
      this.announce(block, missed, prev.block);
    },

    announce(block, missed, before) {
      // a reorg: another block at the height we were digging
      const replaced = !!before && before.height === block.height && before.id !== block.id;
      this.events.emit('banner', replaced
        ? 'Block #' + block.height + ' was replaced\nThe new vein has arrived'
        : 'Block #' + block.height + ' found\nA new vein has arrived');
      if (missed) this.events.emit('missed', missed, BV.assay(missed, this.chain.history, this.bal));
      this.go('Assay');
    },

    async simulate(height) {
      if (!this.chain.tip) { this.toast('Waiting for the network…'); return; }
      try {
        const block = await this.chain.simulate(height);
        this.open(block, { openedAt: Date.now(), arrived: Date.now(), sim: true });
        this.announce(block, null);
      } catch (e) { this.toast('Could not load a past block. Try again.'); }
    },

    tick() {
      const done = this.state.finishJobs();
      if (done.length) {
        const names = done.map((j) => UI.label(j.output));
        this.toast(names[0].charAt(0).toUpperCase() + names[0].slice(1) + (done.length > 1 ? ' and ' + (done.length - 1) + ' more' : '') + ' ready');
        BV.sound.ore();
        this.events.emit('jobs');
      }
      this.crewTick();
    },

    // crew miners dig the current cave only, only while the page is on screen: no catching up
    crewTick() {
      const cur = this.current, crew = this.state.crew();
      if (!cur || !crew || document.hidden) return;
      const now = Date.now(), step = this.bal.crew.secondsPerTile * 1000;
      for (let m = 0; m < crew; m++) {
        if (!this.crewAt[m]) { this.crewAt[m] = now + step + m * 3000; continue; }
        if (now < this.crewAt[m]) continue;
        this.crewAt[m] = now + step;
        const i = this.crewTarget(cur.cave);
        if (i < 0) continue;
        const res = this.state.damage(cur.cave, i, 99);
        this.state.save();
        this.events.emit('crew', { member: m, i, ore: res.ore });
      }
    },
    // a visible rock beside a tunnel, ore first, highest first
    crewTarget(cave) {
      const dug = this.state.progress(cave).dug, tier = this.state.bestTier();
      const open = (x, y) => y === -1 || (x >= 0 && x < cave.cols && y >= 0 && y < cave.rows && dug[y * cave.cols + x]);
      let best = -1, score = -1;
      cave.tiles.forEach((t, i) => {
        if (dug[i] || t.tier > tier) return;
        if (!(open(t.x, t.y - 1) || open(t.x - 1, t.y) || open(t.x + 1, t.y) || open(t.x, t.y + 1))) return;
        const s = (t.ore ? 1000 : 0) + (cave.rows - t.y);
        if (s > score) { score = s; best = i; }
      });
      return best;
    },

    toast(text) { this.events.emit('toast', text); },
    tutorialStep() { return TUTORIAL[this.state.data.tutorial] || null; },
    tutorial(what) {
      const step = this.tutorialStep();
      if (!step) return;
      // a later action also completes the earlier steps
      for (let i = TUTORIAL.length - 1; i >= this.state.data.tutorial; i--) {
        if (TUTORIAL[i].on.includes(what)) {
          if (i === 1 && this.state.data.tutorial === 0) this.state.data.tutorial = 1;
          this.state.data.tutorial = i + 1;
          this.state.save();
          this.events.emit('screen');
          return;
        }
      }
    },
    skipTutorial() { this.state.data.tutorial = TUTORIAL.length; this.state.save(); this.events.emit('screen'); },

    askName(old, then) {
      const box = document.getElementById('name'), input = box.querySelector('input'), ok = box.querySelector('button');
      box.hidden = false;
      input.value = old || '';
      input.focus();
      ok.onclick = () => { box.hidden = true; then(input.value.trim().slice(0, 18) || 'Unnamed miner'); };
    },

    // ---------- debug panel: D key, or ?dev=1 for a button ----------
    debug() {
      const box = document.getElementById('debug'), pre = box.querySelector('pre'), button = document.getElementById('devbtn');
      const fill = () => {
        const c = this.current;
        if (!c) { pre.textContent = 'No block yet'; return; }
        const target = BV.target(c.block.bits), limit = target / BigInt(this.bal.assay.luckyDivisor);
        const hex = (v) => v.toString(16).padStart(64, '0');
        pre.textContent = 'BLOCK\n' + JSON.stringify(c.block, null, 1) + '\n\nORES\n' + JSON.stringify(c.assay.ores) +
          '\ndeep vein: ' + c.assay.deep + '  gap s: ' + c.assay.gap + '\navg ' + JSON.stringify(c.assay.avg) +
          '\n\nLUCKY CHECK  hash < target / ' + this.bal.assay.luckyDivisor + ' ?\nhash  ' + c.block.id + '\nlimit ' + hex(limit) + '\n=> ' + c.assay.lucky +
          '\n\ndifficulty change: ' + this.chain.difficultyChange + '\nstatus: ' + this.chain.status;
      };
      const toggle = () => { box.hidden = !box.hidden; if (!box.hidden) fill(); };
      window.addEventListener('keydown', (e) => { if ((e.key === 'd' || e.key === 'D') && e.target.tagName !== 'INPUT') toggle(); });
      if (params.has('dev')) button.hidden = false;
      button.onclick = toggle;
      box.querySelector('.close').onclick = toggle;
      box.querySelector('.sim').onclick = async () => { await this.simulate(+box.querySelector('input').value || undefined); fill(); };
    }
  };

  // Always on top: messages, the new-block banner, the missed-vein card, the tutorial line
  BV.OverlayScene = class extends Phaser.Scene {
    constructor() { super('Overlay'); }
    create() {
      this.toasts = [];
      this.net = null;
      this.tip = null;
      app.events.on('toast', (t) => this.toast(t));
      app.events.on('banner', (t) => this.banner(t));
      app.events.on('missed', (b, a) => this.missed(b, a));
      app.events.on('status', () => this.status());
      app.events.on('screen', () => this.tutorial());
    }
    toast(text) {
      const label = UI.text(this, 0, 0, text, 25, '#fff3d6', { wrap: 620 });
      const box = this.add.container(360, 210, [UI.panel(this, 0, 0, 670, label.height + 34, 'slate'), label]);
      this.toasts.forEach((t) => { t.y += label.height + 46; });
      this.toasts.push(box);
      this.tweens.add({ targets: box, alpha: 0, delay: 2600, duration: 400, onComplete: () => { this.toasts.splice(this.toasts.indexOf(box), 1); box.destroy(); } });
    }
    banner(text) {
      const label = UI.text(this, 0, 0, text, 38, '#ffe7ad');
      const box = this.add.container(360, 520, [UI.panel(this, 0, 0, 660, 190, 'slate'), label]).setScale(0.6).setDepth(5);
      BV.sound.crumble();
      this.tweens.add({ targets: box, scale: 1, duration: 260, ease: 'Back.out' });
      this.tweens.add({ targets: box, alpha: 0, delay: 1900, duration: 400, onComplete: () => box.destroy() });
    }
    missed(block, assay) {
      const box = this.add.container(360, 1010).setDepth(6);
      box.add(UI.panel(this, 0, 0, 660, 190, 'parch'));
      box.add(UI.ink(this, 0, -62, 'Missed vein · block #' + block.height, 28));
      const list = Object.entries(assay.ores).slice(0, 7);
      list.forEach(([ore, n], i) => {
        const x = (i - (list.length - 1) / 2) * 86;
        box.add(UI.icon(this, x, -10, 'ore_' + ore, 50));
        box.add(UI.ink(this, x, 28, '×' + n, 24));
      });
      box.add(UI.ink(this, 0, 66, 'It passed too fast: nothing added. Tap to close.', 21, { weight: '700' }));
      box.setSize(660, 190).setInteractive();
      box.on('pointerup', () => box.destroy());
      this.time.delayedCall(12000, () => { if (box.active) box.destroy(); });
    }
    status() {
      if (this.net) { this.net.destroy(); this.net = null; }
      if (!app.networkDown) return;
      this.net = this.add.container(360, 158, [UI.panel(this, 0, 0, 440, 54, 'wood'), UI.text(this, 0, 0, 'Waiting for the network…', 24, '#ffd98a')]);
    }
    tutorial() {
      if (this.tip) { this.tip.destroy(); this.tip = null; }
      const step = app.tutorialStep();
      if (!step || !step.screen.includes(app.screen) || !app.current) return;
      const y = app.screen === 'Dig' ? 262 : app.screen === 'Camp' ? 163 : 150;
      const label = UI.ink(this, -50, 0, step.text, 24, { wrap: 520 });
      const skip = UI.ink(this, 280, 0, 'skip ✕', 22);
      skip.setInteractive(new Phaser.Geom.Rectangle(-30, -36, 140, 100), Phaser.Geom.Rectangle.Contains).on('pointerup', () => app.skipTutorial());
      this.tip = this.add.container(360, y, [UI.panel(this, 0, 0, 690, 92, 'parch'), label, skip]);
    }
  };

  window.addEventListener('load', () => app.init());
})();
