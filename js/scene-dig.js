// The cave: side view, 9 columns, fog, tap to walk and dig.
(function () {
  const BV = window.BV, UI = BV.UI;
  const T = 80;           // tile size
  const GRID = 305;       // y of the first row; the surface picture is above it
  const HUD = 176, FOOT = 150;

  BV.DigScene = class extends Phaser.Scene {
    constructor() { super('Dig'); }

    create() {
      const app = BV.app, cur = app.current;
      if (!cur) { app.go('Assay'); return; }
      BV.sound.ambience(false);
      this.cave = cur.cave;
      this.prog = app.state.progress(this.cave);
      this.target = null;
      this.busy = false;
      const { cols, rows, per, layers } = this.cave;
      const height = GRID + rows * T;

      this.add.image(0, GRID + 4, 'surface').setOrigin(0, 1);
      this.add.rectangle(360, -200, 720, 400, 0x1c2c56).setDepth(-1);
      layers.forEach((l, i) => {
        const rock = 'rock' + Math.min(4, i + 1);
        const band = this.add.tileSprite(0, GRID + i * per * T, 720, per * T, rock).setOrigin(0, 0);
        band.tileScaleX = band.tileScaleY = 0.75;
        if (i >= 4) band.setTint(l.name === 'Halving depth' ? 0x7fe0d0 : 0x9a8ad0);
        this.add.rectangle(0, GRID + i * per * T, 720, 5, 0x120a06, 0.8).setOrigin(0, 0.5).setDepth(3);
        if (i) UI.text(this, 712, GRID + i * per * T + 14, l.name.toUpperCase(), 18, '#f3dfb4', { ox: 1 }).setDepth(9);
      });
      this.add.rectangle(0, height, 720, 400, 0x0a0605).setOrigin(0, 0);

      this.holes = this.add.graphics().setDepth(1);
      this.cracks = this.add.graphics().setDepth(3);
      this.ores = {};
      this.cave.tiles.forEach((t, i) => {
        const x = t.x * T + T / 2, y = GRID + t.y * T + T / 2;
        if (t.ore) this.ores[i] = this.add.image(x, y, 'ore_' + t.ore).setDisplaySize(58, 58).setDepth(2).setVisible(false);
      });
      // fog: one small picture (4 px per tile) stretched over the cave, so its edges are soft
      if (this.textures.exists('fogmap')) this.textures.remove('fogmap');
      this.fogmap = this.textures.createCanvas('fogmap', (cols + 2) * 4, rows * 4);
      this.fogmap.setFilter(Phaser.Textures.FilterMode.LINEAR);
      this.add.image(-T, GRID, 'fogmap').setOrigin(0, 0).setScale(T / 4).setDepth(5);
      this.mark = this.add.rectangle(0, 0, T - 6, T - 6).setStrokeStyle(5, 0xffd24a).setDepth(6).setVisible(false);
      this.tweens.add({ targets: this.mark, alpha: 0.35, duration: 420, yoyo: true, repeat: -1 });

      this.miner = this.add.image(0, 0, 'miner_idle').setOrigin(0.5, 218 / 220).setScale(0.56).setDepth(7);
      this.place(this.prog.miner);
      this.crewSprites = [];

      this.cameras.main.setBounds(0, -HUD, 720, height + HUD + FOOT + 170);
      this.cameras.main.startFollow(this.miner, true, 0.12, 0.12, 0, 40);
      this.cameras.main.centerOn(360, this.miner.y);
      this.following = true;

      this.hud();
      this.meter = new BV.Meter(this, 1060, () => this.swing());
      this.input.on('pointerdown', (p, over) => { this.drag = over.length ? null : { x: p.x, y: p.y, scroll: this.cameras.main.scrollY, moved: false }; });
      this.input.on('pointermove', (p) => {
        if (!this.drag || !p.isDown) return;
        if (!this.drag.moved && Math.abs(p.y - this.drag.y) < 24) return;
        this.drag.moved = true;
        this.cameras.main.stopFollow();
        this.following = false;
        this.cameras.main.scrollY = this.drag.scroll - (p.y - this.drag.y);
      });
      this.input.on('pointerup', (p) => {
        if (this.drag && !this.drag.moved) this.tapWorld(p.worldX, p.worldY, p.y);
        this.drag = null;
      });
      this.input.on('wheel', (p, over, dx, dy) => { this.cameras.main.stopFollow(); this.following = false; this.cameras.main.scrollY += dy * 0.8; });

      app.listen(this, 'crew', (d) => this.crewDug(d));
      app.listen(this, 'block', () => app.go('Assay'));
      this.time.addEvent({ delay: 500, loop: true, callback: () => this.refreshHud() });
      this.refresh();
    }

    // ---------- HUD ----------
    hud() {
      const fix = (o) => o.setScrollFactor(0).setDepth(50);
      fix(UI.panel(this, 360, 52, 700, 96, 'wood'));
      this.title = fix(UI.text(this, 360, 34, '', 30));
      fix(this.add.rectangle(360, 74, 640, 22, 0x1c1410).setStrokeStyle(2, 0xc9a04a));
      this.bar = fix(this.add.rectangle(42, 74, 0, 16, 0xffb52e).setOrigin(0, 0.5));
      fix(UI.panel(this, 360, 135, 700, 66, 'wood'));
      const ores = Object.keys(BV.app.current.assay.ores);
      const total = {};
      this.cave.tiles.forEach((t) => { if (t.ore) total[t.ore] = (total[t.ore] || 0) + 1; });
      const step = Math.min(118, 664 / ores.length);
      this.counters = ores.map((ore, i) => {
        const x = 360 + (i - (ores.length - 1) / 2) * step;
        fix(UI.icon(this, x - step * 0.26, 135, 'ore_' + ore, Math.min(42, step * 0.4)));
        return { ore, total: total[ore] || 0, x: x - step * 0.26, text: fix(UI.text(this, x - step * 0.04, 135, '', Math.min(23, step * 0.22), '#fff', { ox: 0 })) };
      });

      this.foot = [
        fix(UI.button(this, 100, 1212, 180, 108, 'Camp', () => BV.app.go('Camp'), { skin: 'wood', size: 34 })),
        fix(UI.button(this, 620, 1212, 180, 108, 'Miner', () => this.follow(), { skin: 'slate', size: 34 }))
      ];
      this.toolBtn = fix(UI.button(this, 360, 1212, 320, 108, '', () => { BV.app.state.cycleTool(); this.refreshHud(); this.retitle(); }, { skin: 'slate', size: 26 }));
      this.toolIcon = this.add.image(-116, 0, 'item_pick_basic').setDisplaySize(72, 72);
      this.toolBtn.add(this.toolIcon);
      this.openText = fix(UI.text(this, 360, 1140, '', 22, '#e9d6ad'));
      this.refreshHud();
    }
    refreshHud() {
      const app = BV.app, cur = app.current, dug = Object.keys(this.prog.dug);
      const pct = Math.floor((dug.length / this.cave.tiles.length) * 100);
      this.title.setText('Block #' + this.cave.height + ' vein · ' + pct + '% dug');
      this.bar.width = 636 * (dug.length / this.cave.tiles.length);
      const got = {};
      dug.forEach((i) => { const o = this.cave.tiles[i].ore; if (o) got[o] = (got[o] || 0) + 1; });
      this.counters.forEach((c) => c.text.setText((got[c.ore] || 0) + '/' + c.total));
      const tool = app.state.tool();
      this.toolBtn.setLabel('      ' + tool.name.replace('Gold-edged drill', 'Gold drill') + '\n      ' + (tool.id === 'basic' ? 'never wears out' : tool.dur + ' / ' + tool.max));
      this.toolIcon.setTexture(tool.icon);
      this.openText.setText('vein open ' + UI.time((Date.now() - cur.openedAt) / 1000) + (cur.sim ? ' · SIMULATED' : ''));
      this.openText.setVisible(!this.meter || !this.meter.open);
    }

    // ---------- grid helpers ----------
    idx(x, y) { return y * this.cave.cols + x; }
    walkable(x, y) {
      if (x < 0 || x >= this.cave.cols || y >= this.cave.rows) return false;
      return y === -1 || (y >= 0 && !!this.prog.dug[this.idx(x, y)]);
    }
    pos(cell) { return { x: cell[0] * T + T / 2, y: GRID + (cell[1] + 1) * T - 6 }; }
    place(cell) { const p = this.pos(cell); this.miner.setPosition(p.x, p.y); }
    // shortest walk through tunnels from the miner to a cell next to the target
    path(tx, ty) {
      const start = this.prog.miner, key = (x, y) => x + ',' + y;
      const from = { [key(start[0], start[1])]: null };
      const queue = [start];
      while (queue.length) {
        const [x, y] = queue.shift();
        if (Math.abs(x - tx) + Math.abs(y - ty) === 1) {
          const out = [];
          for (let c = [x, y]; c; c = from[key(c[0], c[1])]) out.unshift(c);
          return out;
        }
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
          if (from[key(nx, ny)] === undefined && this.walkable(nx, ny)) { from[key(nx, ny)] = [x, y]; queue.push([nx, ny]); }
        }
      }
      return null;
    }

    // ---------- input ----------
    tapWorld(wx, wy, screenY) {
      if (screenY < HUD || screenY > 1150) return;
      const x = Math.floor(wx / T), y = Math.floor((wy - GRID) / T);
      const onGrid = x >= 0 && x < this.cave.cols && y >= 0 && y < this.cave.rows;
      if (this.target && onGrid && x === this.target[0] && y === this.target[1]) { this.swing(); return; }
      if (this.busy || !onGrid) { if (this.target) this.swing(); return; }
      if (this.prog.dug[this.idx(x, y)]) { this.walkTo(x, y); return; }
      const route = this.path(x, y);
      if (!route) {
        if (this.target) this.swing(); else BV.app.toast('Dig a tunnel to that rock first');
        return;
      }
      const tile = this.cave.tiles[this.idx(x, y)], state = BV.app.state;
      if (tile.tier > state.tool().tier) {
        // a better tool in the bag? take it out
        const better = state.usable().find((id) => BV.app.bal.tools[id].tier >= tile.tier);
        if (better) { state.data.equipped = better; state.save(); BV.app.toast('Using the ' + BV.app.bal.tools[better].name); this.refreshHud(); }
        else {
          const need = Object.values(BV.app.bal.tools).find((t) => t.tier >= tile.tier);
          BV.app.toast(this.cave.layers[tile.layer].name + ' needs the ' + need.name);
          this.lock(x, y);
          return;
        }
      }
      this.stopDigging();
      this.walk(route, () => this.aim(x, y));
    }
    lock(x, y) {
      const img = this.add.image(x * T + T / 2, GRID + y * T + T / 2, 'item_lock').setDisplaySize(52, 52).setDepth(8);
      this.tweens.add({ targets: img, alpha: 0, y: img.y - 30, duration: 900, delay: 300, onComplete: () => img.destroy() });
    }
    walkTo(x, y) {
      const start = this.prog.miner;
      if (start[0] === x && start[1] === y) return;
      // any neighbour route to a dug cell, then one step in
      const route = this.path(x, y);
      if (!route) return;
      this.stopDigging();
      this.walk(route.concat([[x, y]]), null);
    }
    walk(route, then) {
      this.follow();
      const steps = route.slice(1);
      const next = () => {
        const cell = steps.shift();
        if (!cell) { this.busy = false; BV.app.state.save(); if (then) then(); return; }
        const p = this.pos(cell);
        if (p.x !== this.miner.x) this.miner.setFlipX(p.x < this.miner.x);
        this.prog.miner = cell;
        this.tweens.add({ targets: this.miner, x: p.x, y: p.y, duration: 120, onComplete: next });
      };
      this.busy = true;
      next();
    }
    follow() {
      if (this.following) return;
      this.cameras.main.startFollow(this.miner, true, 0.12, 0.12, 0, 40);
      this.following = true;
    }

    // ---------- digging ----------
    aim(x, y) {
      this.target = [x, y];
      if (x !== this.prog.miner[0]) this.miner.setFlipX(x < this.prog.miner[0]);
      this.mark.setPosition(x * T + T / 2, GRID + y * T + T / 2).setVisible(true);
      const tile = this.cave.tiles[this.idx(x, y)];
      this.meter.show('', BV.app.bal.swing.periodMs[Math.min(tile.layer, 4)]);
      this.retitle();
      this.openText.setVisible(false);
    }
    retitle() {
      if (!this.target) return;
      const i = this.idx(this.target[0], this.target[1]), tile = this.cave.tiles[i];
      const left = this.prog.hp[i] === undefined ? tile.hp : this.prog.hp[i];
      this.meter.setTitle(this.cave.layers[tile.layer].name + ' · ' + '◆'.repeat(left) + '◇'.repeat(tile.hp - left) + ' · tap in the gold');
    }
    stopDigging() {
      this.target = null;
      this.mark.setVisible(false);
      if (this.meter) this.meter.hide();
      this.openText.setVisible(true);
      this.miner.setTexture('miner_idle');
    }
    swing() {
      if (!this.target || this.busy) return;
      const [x, y] = this.target, i = this.idx(x, y), tile = this.cave.tiles[i], app = BV.app;
      if (this.prog.dug[i]) { this.stopDigging(); return; }
      if (tile.tier > app.state.tool().tier) { this.stopDigging(); app.toast('Your tool is too weak for this rock now'); return; }
      const hit = this.meter.swing();
      if (!hit) return;
      this.miner.setTexture('miner_up');
      this.time.delayedCall(90, () => this.miner.setTexture('miner_hit'));
      this.time.delayedCall(330, () => { if (this.miner.texture.key === 'miner_hit') this.miner.setTexture('miner_idle'); });
      this.time.delayedCall(110, () => this.land(x, y, i, hit.strong));
    }
    land(x, y, i, strong) {
      const app = BV.app, cx = x * T + T / 2, cy = GRID + y * T + T / 2;
      if (this.prog.dug[i]) return;
      const broke = app.state.wear();
      const res = app.state.damage(this.cave, i, strong ? 99 : 1);
      app.state.save();
      BV.sound.hit(strong);
      this.chips(cx, cy, strong ? 0xffd24a : 0xb89a78, strong ? 18 : 7);
      this.cameras.main.shake(90, strong ? 0.007 : 0.003);
      if (strong) this.float(cx, cy - 30, 'STRONG!', '#ffd24a');
      app.tutorial(strong ? 'strong' : 'hit');
      broke.forEach((name) => app.toast('Your ' + name + ' broke. Repair it at the Forge.'));
      if (res.broken) {
        BV.sound.crumble();
        this.chips(cx, cy, 0x8a6a4a, 16);
        if (res.ore) this.gain(res.ore, cx, cy);
        this.stopDigging();
        this.refresh();
        // step into the new space if it is below or beside
        if (y >= this.prog.miner[1]) this.walk([this.prog.miner, [x, y]], null);
      } else {
        this.refresh();
        this.retitle();
      }
      this.refreshHud();
    }
    gain(ore, cx, cy) {
      BV.sound.ore();
      const c = this.counters.find((n) => n.ore === ore), cam = this.cameras.main;
      const fly = this.add.image(cx - cam.scrollX, cy - cam.scrollY, 'ore_' + ore).setDisplaySize(86, 86).setDepth(70).setScrollFactor(0);
      this.tweens.add({ targets: fly, x: c ? c.x : 360, y: 135, displayWidth: 38, displayHeight: 38, duration: 650, delay: 220, ease: 'Cubic.in', onComplete: () => fly.destroy() });
      this.float(cx, cy - 55, '+1 ' + BV.app.bal.ores[ore].name, BV.app.bal.ores[ore].color);
    }
    float(x, y, str, color) {
      const t = UI.text(this, Phaser.Math.Clamp(x, 100, 620), y, str, 26, color).setDepth(40);
      this.tweens.add({ targets: t, y: y - 60, alpha: 0, duration: 900, ease: 'Quad.in', onComplete: () => t.destroy() });
    }
    chips(x, y, tint, n) {
      const e = this.add.particles(x, y, 'dot', {
        speed: { min: 80, max: 300 }, lifespan: 520, scale: { start: 0.9, end: 0 }, gravityY: 900, tint, emitting: false
      }).setDepth(8);
      e.explode(n);
      this.time.delayedCall(700, () => e.destroy());
    }

    // ---------- drawing the state ----------
    refresh() {
      const { cols, rows, tiles } = this.cave, dug = this.prog.dug, radius = BV.app.state.lampRadius();
      const lit = new Uint8Array(tiles.length);
      const light = (x, y) => {
        for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
          if (Math.abs(dx) + Math.abs(dy) > radius) continue;
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && nx < cols && ny >= 0 && ny < rows) lit[ny * cols + nx] = 1;
        }
      };
      for (let x = 0; x < cols; x++) light(x, -1);
      Object.keys(dug).forEach((i) => light(tiles[i].x, tiles[i].y));

      const f = this.fogmap.getContext();
      f.clearRect(0, 0, this.fogmap.width, this.fogmap.height);
      f.fillStyle = 'rgba(12,7,5,0.93)';
      for (let y = 0; y < rows; y++) for (let x = -1; x <= cols; x++) {
        const near = Math.max(0, Math.min(cols - 1, x));
        if (!lit[y * cols + near]) f.fillRect((x + 1) * 4, y * 4, 4, 4);
      }
      this.fogmap.refresh();

      const g = this.holes.clear();
      this.cracks.clear();
      tiles.forEach((t, i) => {
        const x = t.x * T, y = GRID + t.y * T;
        if (this.ores[i]) this.ores[i].setVisible(!!lit[i] && !dug[i]);
        if (dug[i]) {
          const open = (dx, dy) => this.walkable(t.x + dx, t.y + dy);
          const up = open(0, -1), down = open(0, 1), left = open(-1, 0), right = open(1, 0);
          const r = (a, b) => (a || b ? 0 : 24);
          g.fillStyle(0x1b0e08, 0.9).fillRoundedRect(x, y, T, T, { tl: r(up, left), tr: r(up, right), bl: r(down, left), br: r(down, right) });
          g.fillStyle(0x000000, 0.4);
          if (!up) g.fillRect(x + 6, y, T - 12, 9);
          if (!down) g.fillStyle(0x8a5a30, 0.75).fillRect(x + 4, y + T - 7, T - 8, 7);
        } else if (this.prog.hp[i] !== undefined) {
          const c = this.cracks.lineStyle(4, 0x140a05, 0.85), mx = x + T / 2, my = y + T / 2;
          const damage = t.hp - this.prog.hp[i];
          for (let k = 0; k < damage * 3; k++) {
            const a = k * 2.3 + i, len = 22 + ((k * 7 + i) % 14);
            c.lineBetween(mx, my, mx + Math.cos(a) * len * 0.6, my + Math.sin(a) * len * 0.6);
            c.lineBetween(mx + Math.cos(a) * len * 0.6, my + Math.sin(a) * len * 0.6, mx + Math.cos(a + 0.4) * len, my + Math.sin(a + 0.4) * len);
          }
        }
      });
    }

    // a crew miner finished a tile
    crewDug(d) {
      this.refresh();
      this.refreshHud();
      const t = this.cave.tiles[d.i], x = t.x * T + T / 2, y = GRID + (t.y + 1) * T - 6;
      let s = this.crewSprites[d.member];
      if (!s) s = this.crewSprites[d.member] = this.add.image(x, y, 'crew').setOrigin(0.5, 218 / 220).setScale(0.5).setDepth(6);
      s.setPosition(x - 8 + d.member * 8, y);
      this.chips(x, y - 30, 0xb89a78, 10);
      if (d.ore) this.float(x, y - 70, 'Crew: +1 ' + BV.app.bal.ores[d.ore].name, BV.app.bal.ores[d.ore].color);
      if (this.target && this.prog.dug[this.idx(this.target[0], this.target[1])]) this.stopDigging();
    }

    update(time, delta) { if (this.meter) this.meter.update(delta); }
  };
})();
