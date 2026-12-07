// Camp hub, the four buildings, the codex and the season shaft.
(function () {
  const BV = window.BV, UI = BV.UI;

  // texture, count
  function stashStrip(scene, y) {
    const app = BV.app, bal = app.bal;
    const items = [];
    for (const k of Object.keys(bal.ores)) if (app.state.have('ore_' + k)) items.push(['ore_' + k, 'ore_' + k]);
    for (const k of Object.keys(bal.smelter.seconds)) if (app.state.have('bar_' + k)) items.push(['bar_' + k, UI.key('bar_' + k)]);
    for (const k of Object.keys(bal.ores)) if (app.state.have('cut_' + k)) items.push(['cut_' + k, 'ore_' + k]);
    const perRow = 7, rows = Math.max(1, Math.ceil(items.length / perRow)), h = 20 + rows * 66;
    UI.panel(scene, 360, y - h / 2, 700, h, 'slate');
    if (!items.length) UI.text(scene, 360, y - h / 2, 'Your stash is empty. Go and dig!', 28);
    items.forEach(([stash, tex], i) => {
      const cx = 66 + (i % perRow) * 98, cy = y - h + 43 + Math.floor(i / perRow) * 66;
      UI.icon(scene, cx - 18, cy, tex, 52);
      UI.text(scene, cx + 8, cy + 10, String(app.state.have(stash)), 25, '#fff', { ox: 0 });
      if (stash.startsWith('bar_') && stash === 'bar_satoshite') UI.text(scene, cx - 18, cy - 22, 'bar', 16);
      if (stash.startsWith('cut_')) UI.text(scene, cx - 18, cy + 24, 'cut', 17, '#9fe8ff');
    });
  }

  BV.CampScene = class extends Phaser.Scene {
    constructor() { super('Camp'); }
    create() {
      const app = BV.app, st = app.state;
      this.add.image(360, 640, 'bg_camp');
      BV.sound.ambience(true);
      UI.banner(this, 66, 'Your camp', 38);
      const season = app.season();
      if (season) UI.text(this, 360, 126, 'Epoch ends in ' + season.left + ' blocks', 22, '#e9d6ad');

      const spot = (x, y, name, sub, go) => {
        const zone = this.add.zone(x, y - 70, 230, 220).setInteractive({ useHandCursor: true });
        zone.on('pointerup', go);
        const b = UI.button(this, x, y + 40, 216, 96, name + '\n' + sub, go, { skin: 'slate', size: 24 });
        return b;
      };
      const lv = (k) => 'level ' + (st.data.buildings[k] + 1);
      spot(360, 222, 'Genesis shaft', season ? st.data.season.depth + ' / ' + st.shaftLevels(app.chain.difficultyChange) + ' m' : '…', () => app.go('Shaft'));
      spot(170, 520, 'Smelter', st.jobs('smelter').length ? st.jobs('smelter').length + ' smelting' : lv('smelter'), () => app.go('Workshop', { kind: 'smelter' }));
      spot(560, 520, 'Forge', lv('forge'), () => app.go('Workshop', { kind: 'forge' }));
      spot(170, 800, 'Gem cutter', st.jobs('cutter').length ? st.jobs('cutter').length + ' cutting' : lv('cutter'), () => app.go('Workshop', { kind: 'cutter' }));
      spot(560, 810, 'Bunks', st.crew() + ' crew', () => app.go('Workshop', { kind: 'bunks' }));

      UI.button(this, 650, 66, 96, 96, st.data.muted ? 'off' : '♪', () => {
        st.data.muted = !st.data.muted; st.save(); BV.sound.setMuted(st.data.muted); this.scene.restart();
      }, { skin: 'wood', size: 34 });
      stashStrip(this, 1156);
      UI.nav(this, 'Camp');
      app.listen(this, 'jobs', () => this.scene.restart());
    }
  };

  BV.WorkshopScene = class extends Phaser.Scene {
    constructor() { super('Workshop'); }
    init(data) { this.kind = data.kind || 'smelter'; }
    create() {
      const app = BV.app, kind = this.kind, b = app.bal.buildings[kind];
      this.add.image(360, 640, 'bg_smelter');
      this.add.rectangle(360, 640, 720, 1280, 0x0b0705, 0.35);
      BV.sound.ambience(true);
      UI.banner(this, 66, b.name + ' · level ' + (app.state.data.buildings[kind] + 1), 36);
      UI.button(this, 72, 66, 96, 96, '‹', () => app.go('Camp'), { skin: 'wood', size: 60 });
      this.live = [];
      this[kind]();
      this.upgradeRow();
      UI.nav(this, 'Camp');
      app.listen(this, 'jobs', () => this.scene.restart({ kind }));
      this.time.addEvent({ delay: 250, loop: true, callback: () => this.live.forEach((f) => f()) });
    }
    again() { this.scene.restart({ kind: this.kind }); }

    upgradeRow() {
      const app = BV.app, st = app.state, b = app.bal.buildings[this.kind], next = st.nextLevel(this.kind), y = 1086;
      UI.panel(this, 360, y, 700, 126, 'wood');
      UI.text(this, 32, y - 34, 'Now: ' + b.levels[st.data.buildings[this.kind]].text, 22, '#f4e6c8', { ox: 0 });
      if (!next) { UI.text(this, 360, y + 20, 'Fully upgraded', 28, '#ffd98a'); return; }
      UI.text(this, 32, y - 6, 'Next: ' + next.text, 22, '#ffd98a', { ox: 0 });
      this.costs(next.cost, 56, y + 34, 108, 36);
      UI.button(this, 604, y, 176, 100, 'UPGRADE', () => { if (st.upgrade(this.kind)) { BV.sound.hit(true); this.again(); } else app.toast('Not enough materials yet'); },
        { skin: st.canAfford(next.cost) ? 'green' : 'off', size: 27 });
    }
    // little "have/need" chips
    costs(cost, x, y, step, size) {
      Object.entries(cost).forEach(([key, need], i) => {
        const have = BV.app.state.haveFor(key);
        UI.icon(this, x + i * step, y, UI.key(key), size);
        UI.text(this, x + i * step + size * 0.5, y + 6, Math.min(have, 999) + '/' + need, 20, have >= need ? '#9dff8a' : '#ff9a8a', { ox: 0 });
      });
    }

    queue(y, building) {
      const st = BV.app.state, slots = st.slots(building), max = 4;
      UI.panel(this, 360, y, 700, 150, 'slate');
      UI.text(this, 360, y - 50, (building === 'smelter' ? 'SMELTING ' : 'CUTTING ') + st.jobs(building).length + '/' + slots, 25);
      for (let i = 0; i < max; i++) {
        const x = 126 + i * 156, job = st.jobs(building)[i];
        UI.panel(this, x, y + 16, 136, 90, 'wood', 10);
        if (i >= slots) { UI.icon(this, x, y + 14, 'item_lock', 50); continue; }
        if (!job) { UI.text(this, x, y + 16, 'empty', 22, '#a98f6a'); continue; }
        UI.icon(this, x, y + 2, UI.key(job.output), 54);
        this.add.rectangle(x - 56, y + 46, 112, 14, 0x120c08).setOrigin(0, 0.5);
        const bar = this.add.rectangle(x - 56, y + 46, 0, 14, 0x6fd23a).setOrigin(0, 0.5);
        const left = UI.text(this, x + 44, y - 6, '', 19);
        const update = () => {
          const ms = Math.max(0, job.doneAt - Date.now());
          bar.width = 112 * (1 - ms / job.ms);
          left.setText(UI.time(ms / 1000));
        };
        update();
        this.live.push(update);
      }
    }

    recipeRow(y, inKey, inNeed, outKey, title, sub, label, can, action) {
      UI.panel(this, 360, y, 700, 126, 'parch');
      const have = BV.app.state.have(inKey);
      UI.icon(this, 82, y - 10, UI.key(inKey), 76);
      UI.ink(this, 82, y + 40, have + ' / ' + inNeed, 22);
      UI.ink(this, 160, y - 8, '→', 44);
      UI.icon(this, 240, y - 8, UI.key(outKey), 76);
      UI.ink(this, 240, y + 40, 'have ' + BV.app.state.have(outKey), 20);
      UI.ink(this, 305, y - 18, title, 28, { ox: 0 });
      UI.ink(this, 305, y + 22, sub, 22, { ox: 0, weight: '700' });
      UI.button(this, 614, y, 156, 100, label, action, { skin: can ? 'green' : 'off', size: 28 });
    }

    smelter() {
      const app = BV.app, st = app.state, bal = app.bal;
      const list = Object.keys(bal.smelter.seconds).filter((o) => o !== 'satoshite' || st.have('ore_satoshite'));
      const speed = bal.buildings.smelter.levels[st.data.buildings.smelter].speed;
      list.forEach((ore, i) => {
        const can = st.have('ore_' + ore) >= bal.smelter.ratio && st.jobs('smelter').length < st.slots('smelter');
        this.recipeRow(200 + i * 132, 'ore_' + ore, bal.smelter.ratio, 'bar_' + ore, bal.ores[ore].name + ' bar',
          bal.smelter.ratio + ' ore · ' + UI.time(bal.smelter.seconds[ore] * speed), 'SMELT', can, () => {
            if (st.smelt(ore)) { BV.sound.smelt(); app.tutorial('smelt'); this.again(); }
            else app.toast(st.jobs('smelter').length >= st.slots('smelter') ? 'All furnaces are busy' : 'You need ' + bal.smelter.ratio + ' ' + bal.ores[ore].name.toLowerCase() + ' ore');
          });
      });
      this.queue(932, 'smelter');
    }

    cutter() {
      const app = BV.app, st = app.state, bal = app.bal;
      const gems = Object.keys(bal.ores).filter((o) => bal.ores[o].gem && (st.have('ore_' + o) || st.have('cut_' + o)))
        .sort((a, b) => st.have('ore_' + b) - st.have('ore_' + a)).slice(0, 5);
      if (!gems.length) {
        UI.panel(this, 360, 420, 640, 200, 'parch');
        UI.ink(this, 360, 420, 'No gems yet.\nEach block carries the gem of the pool\nthat mined it. Dig into stone to find one.', 28);
      }
      gems.forEach((g, i) => {
        const can = st.have('ore_' + g) >= 1 && st.jobs('cutter').length < st.slots('cutter');
        const speed = bal.buildings.cutter.levels[st.data.buildings.cutter].speed;
        this.recipeRow(200 + i * 132, 'ore_' + g, 1, 'cut_' + g, 'Cut ' + bal.ores[g].name.toLowerCase(), 'for lamps and drills · ' + UI.time(bal.cutter.seconds * speed), 'CUT', can, () => {
          if (st.cut(g)) { BV.sound.ore(); this.again(); } else app.toast(st.have('ore_' + g) ? 'The wheel is busy' : 'No raw stone left');
        });
      });
      this.queue(932, 'cutter');
    }

    forge() {
      const app = BV.app, st = app.state, bal = app.bal;
      ['iron', 'drill', 'diamond', 'lamp'].forEach((id, i) => {
        const def = id === 'lamp' ? bal.lamp : bal.tools[id], item = id === 'lamp' ? st.data.lamp : st.data.tools[id];
        const y = 232 + i * 196;
        UI.panel(this, 360, y, 700, 184, 'parch');
        UI.icon(this, 92, y - 8, def.icon, 108);
        UI.ink(this, 164, y - 62, def.name, 30, { ox: 0 });
        UI.ink(this, 164, y - 28, id === 'lamp' ? 'See 2 tiles through the dark' : 'Breaks ' + bal.cave.layers[def.tier - 1].name.toLowerCase(), 22, { ox: 0, weight: '700' });
        const cost = item ? st.half(def.recipe) : def.recipe;
        UI.panel(this, 316, y + 38, 340, 86, 'wood', 10);
        Object.entries(cost).forEach(([key, need], k) => {
          const x = 180 + k * 112, have = st.haveFor(key);
          UI.icon(this, x, y + 26, UI.key(key), 46);
          UI.text(this, x + 26, y + 30, have + '/' + need, 21, have >= need ? '#9dff8a' : '#ff9a8a', { ox: 0 });
          UI.text(this, x + 16, y + 64, UI.label(key).replace(' or cut ', '/'), 16, '#f4e6c8');
        });
        let label = 'CRAFT', can = st.canAfford(def.recipe), act = () => {
          if (st.craft(id)) { BV.sound.hit(true); app.toast(def.name + ' forged!'); app.tutorial('craft_' + id); this.again(); }
          else app.toast('Not enough materials yet');
        };
        if (item) {
          UI.ink(this, 616, y - 52, item.dur > 0 ? item.dur + ' / ' + item.max + ' hits' : 'BROKEN', 23);
          const full = item.dur >= item.max;
          label = full ? 'OWNED' : 'REPAIR';
          can = !full && st.canAfford(st.half(def.recipe));
          act = () => { if (full) return; if (st.repair(id)) { BV.sound.hit(true); this.again(); } else app.toast('Not enough materials to repair'); };
        }
        UI.button(this, 600, y + 24, 180, 100, label, act, { skin: can ? 'green' : 'off', size: 28 });
      });
    }

    bunks() {
      const st = BV.app.state, crew = st.crew();
      UI.panel(this, 360, 480, 640, 560, 'parch');
      UI.ink(this, 360, 250, crew ? 'Your crew' : 'The bunks are empty', 36);
      for (let i = 0; i < crew; i++) this.add.image(360 + (i - (crew - 1) / 2) * 180, 520, 'crew').setScale(1.1).setOrigin(0.5, 1);
      if (!crew) UI.icon(this, 360, 420, 'item_cart', 200);
      UI.ink(this, 360, 620, 'Each crew miner digs one visible rock\nevery ' + BV.app.bal.crew.secondsPerTile + ' seconds, in the current cave only,\nwhile the game is open.\nCrew can break what your best tool can.', 27, { weight: '700' });
    }
  };

  BV.CodexScene = class extends Phaser.Scene {
    constructor() { super('Codex'); }
    create() {
      const app = BV.app, bal = app.bal, codex = app.state.data.codex;
      this.add.image(360, 640, 'bg_codex');
      const ids = Object.keys(bal.ores), found = ids.filter((k) => codex[k]).length;
      UI.banner(this, 62, 'Ore codex · ' + found + '/' + ids.length + ' found', 36);
      ids.forEach((id, i) => {
        // four across the two pages, with the spine in the middle
        const col = i % 4, x = [140, 280, 442, 582][col], y = 262 + Math.floor(i / 4) * 178;
        const c = codex[id];
        this.add.graphics().fillStyle(0x4a2c14, c ? 0.92 : 0.78).fillRoundedRect(x - 58, y - 62, 116, 110, 18)
          .lineStyle(5, c ? 0xd9ab4e : 0x8a6a3e).strokeRoundedRect(x - 58, y - 62, 116, 110, 18);
        if (c) {
          this.add.ellipse(x, y - 8, 84, 76, Phaser.Display.Color.HexStringToColor(bal.ores[id].color).color, 0.32);
          UI.icon(this, x, y - 8, 'ore_' + id, 92);
        } else {
          UI.icon(this, x, y - 8, 'ore_' + id, 84).setTintFill(0x120a05);
          UI.text(this, x, y - 10, '?', 40, '#b9976a');
        }
        UI.ink(this, x, y + 66, c ? bal.ores[id].name : '???', 19, { wrap: 136 });
        UI.ink(this, x, y + 90, c ? '#' + c.height : 'tap for hint', 17, { weight: '700' });
        this.add.zone(x, y + 10, 134, 170).setInteractive({ useHandCursor: true }).on('pointerup', () => {
          app.toast(bal.ores[id].name + ': ' + bal.ores[id].hint + (c ? '. First in block #' + c.height + ', mined ' + c.count : ''));
        });
      });
      UI.nav(this, 'Codex');
    }
  };

  BV.ShaftScene = class extends Phaser.Scene {
    constructor() { super('Shaft'); }
    create() {
      const app = BV.app, st = app.state, bal = app.bal, season = app.season();
      this.add.image(360, 640, 'bg_pit');
      this.add.rectangle(360, 640, 720, 1280, 0x0b0705, 0.5);
      BV.sound.ambience(true);
      UI.banner(this, 66, 'Genesis shaft', 38);
      UI.button(this, 72, 66, 96, 96, '‹', () => app.go('Camp'), { skin: 'wood', size: 60 });
      UI.nav(this, 'Camp');
      if (!season) { UI.text(this, 360, 600, 'Waiting for the network…', 32); return; }
      const levels = st.shaftLevels(app.chain.difficultyChange), s = st.data.season;
      const change = app.chain.difficultyChange;
      UI.text(this, 360, 138, 'Season ' + season.id + ' · ends in ' + season.left + ' blocks' +
        (change === null ? '' : ' · difficulty ' + (change >= 0 ? '+' : '') + change.toFixed(2) + '%'), 22, '#e9d6ad');

      // the shaft
      UI.panel(this, 150, 520, 190, 680, 'wood');
      this.add.rectangle(150, 520, 110, 640, 0x120a06);
      const y = 205 + 600 * Math.min(1, s.depth / levels);
      this.add.rectangle(150, 205, 4, y - 205, 0xc9a04a).setOrigin(0.5, 0);
      this.miner = this.add.image(150, y + 40, 'miner_idle').setScale(0.55).setOrigin(0.5, 1);
      UI.icon(this, 150, 835, 'ore_genesis', 84);
      this.depthText = UI.text(this, 150, 900, s.depth + ' / ' + levels + ' m', 30);

      UI.panel(this, 480, 500, 430, 640, 'slate');
      UI.text(this, 480, 215, 'The Genesis Wall', 32, '#ffd98a');
      const wall = st.data.wall.slice(0, 9);
      if (!wall.length) UI.text(this, 480, 460, 'No names carved yet.\n\nBe the first to reach\nthe Genesis Vein.\n(This wall is kept on\nyour device for now.)', 26, '#f4e6c8', { weight: '700' });
      wall.forEach((w, i) => UI.text(this, 480, 280 + i * 52, w.name + ' · season ' + w.season, 25));

      const tool = st.tool();
      this.meter = new BV.Meter(this, 1060, () => this.swing());
      if (s.done) UI.text(this, 360, 1030, 'You reached the Genesis Vein this season.', 28, '#9dff8a');
      else if (st.bestTier() < bal.season.tier) {
        UI.panel(this, 360, 1040, 660, 150, 'parch');
        UI.icon(this, 90, 1040, 'item_lock', 80);
        UI.ink(this, 400, 1040, 'The shaft needs the Diamond bit.\nForge it with a lucky diamond.', 28);
      } else {
        if (tool.tier < bal.season.tier) { st.data.equipped = 'diamond'; st.save(); }
        this.left = st.data.season.hits || bal.season.hp;
        this.meter.show('Dig the shaft · tap in the gold', bal.swing.periodMs[4]);
      }
    }
    swing() {
      const app = BV.app, st = app.state, bal = app.bal, s = st.data.season;
      if (st.bestTier() < bal.season.tier || s.done) { this.scene.restart(); return; }
      const hit = this.meter.swing();
      if (!hit) return;
      st.wear().forEach((n) => app.toast('Your ' + n + ' broke. Repair it at the Forge.'));
      BV.sound.hit(hit.strong);
      this.cameras.main.shake(90, hit.strong ? 0.007 : 0.003);
      this.miner.setTexture('miner_hit');
      this.time.delayedCall(250, () => this.miner.setTexture('miner_idle'));
      this.left -= hit.strong ? 99 : 1;
      if (this.left <= 0) {
        const levels = st.shaftLevels(app.chain.difficultyChange);
        s.depth++;
        this.left = bal.season.hp;
        BV.sound.crumble();
        this.miner.y = 205 + 600 * Math.min(1, s.depth / levels) + 40;
        this.depthText.setText(s.depth + ' / ' + levels + ' m');
        if (s.depth >= levels) {
          s.done = true;
          st.collect('genesis', app.chain.tip.height);
          this.meter.hide();
          app.askName(st.data.name, (name) => { st.carve(name, app.chain.tip.height); this.scene.restart(); });
        }
      }
      s.hits = this.left;
      st.save();
    }
    update(time, delta) { if (this.meter) this.meter.update(delta); }
  };
})();
