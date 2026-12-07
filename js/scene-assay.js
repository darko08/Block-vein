// Loading, and the assay screen: this block's own boulder drops, cracks open, and the card lists what it holds.
(function () {
  const BV = window.BV, UI = BV.UI;

  const IMAGES = [
    'bg_pit', 'bg_camp', 'bg_smelter', 'bg_codex', 'surface', 'rock1', 'rock2', 'rock3', 'rock4',
    'boulder1', 'boulder2', 'boulder3', 'boulder4', 'boulder5', 'boulder6',
    'cracked1', 'cracked2', 'cracked3', 'cracked4', 'cracked5', 'cracked6',
    'vein_copper', 'vein_iron', 'vein_gold', 'vein_silver', 'vein_coal', 'vein_topaz', 'vein_jade', 'vein_amber',
    'vein_garnet', 'vein_onyx', 'vein_amethyst', 'vein_sapphire', 'vein_quartz', 'vein_milestone', 'vein_epoch', 'vein_diamond',
    'miner_idle', 'miner_up', 'miner_hit', 'crew',
    'ore_copper', 'ore_iron', 'ore_gold', 'ore_silver', 'ore_coal', 'ore_topaz', 'ore_jade', 'ore_amber', 'ore_garnet',
    'ore_onyx', 'ore_amethyst', 'ore_sapphire', 'ore_quartz', 'ore_diamond', 'ore_milestone', 'ore_epoch',
    'ore_halving', 'ore_genesis', 'ore_satoshite', 'bar_copper', 'bar_iron', 'bar_gold', 'bar_silver',
    'item_pick_basic', 'item_pick_iron', 'item_drill_gold', 'item_drill_diamond', 'item_lamp', 'item_lamp_two',
    'item_cart', 'item_anvil', 'item_lock'
  ];

  BV.BootScene = class extends Phaser.Scene {
    constructor() { super('Boot'); }
    preload() {
      const t = UI.text(this, 360, 640, 'Loading…', 40);
      this.load.on('progress', (p) => t.setText('Loading… ' + Math.round(p * 100) + '%'));
      IMAGES.forEach((k) => this.load.image(k, 'assets/img/' + k + '.webp'));
      BV.sound.files.forEach((k) => this.load.audio(k, 'assets/sound/' + k + '.mp3'));
    }
    create() {
      // small helper textures
      const dot = this.make.graphics({ add: false });
      dot.fillStyle(0xffffff).fillCircle(6, 6, 6);
      dot.generateTexture('dot', 12, 12);
      dot.destroy();
      BV.sound.init(this.sound, BV.app.state.data.muted);
      this.scene.launch('Overlay');
      BV.app.ready(this.game);
    }
  };

  BV.AssayScene = class extends Phaser.Scene {
    constructor() { super('Assay'); }
    create() {
      const app = BV.app, cur = app.current;
      this.add.image(360, 640, 'bg_pit');
      BV.sound.ambience(true);
      app.listen(this, 'block', () => this.scene.restart());
      if (!cur) {
        UI.banner(this, 90, 'Waiting for the network…', 34);
        UI.button(this, 360, 1170, 420, 110, 'Go to camp', () => app.go('Camp'));
        return;
      }
      const { block, assay } = cur;
      UI.banner(this, 74, 'NEW BLOCK · #' + block.height, 42);
      const season = app.season();
      const sub = UI.text(this, 360, 138, '', 24, '#e9d6ad');
      const tick = () => sub.setText('vein open ' + UI.time((Date.now() - cur.openedAt) / 1000) +
        (season ? '  ·  epoch ends in ' + season.left + ' blocks' : '') + (cur.sim ? '  ·  SIMULATED' : ''));
      tick();
      this.time.addEvent({ delay: 1000, loop: true, callback: tick });

      const fresh = app.seenAssay !== block.id;
      app.seenAssay = block.id;
      this.boulder(block, assay, fresh);
      this.card(block, assay, fresh);

      UI.button(this, 112, 1186, 184, 112, 'Camp', () => app.go('Camp'), { skin: 'wood', size: 34 });
      UI.button(this, 462, 1186, 476, 128, 'START DIGGING', () => app.go('Dig'), { size: 40, icon: 'item_pick_iron' });
    }

    boulder(block, assay, fresh) {
      for (const k of ['boulder_closed', 'boulder_open']) if (this.textures.exists(k)) this.textures.remove(k);
      const drawn = BV.drawBoulder(this, block, assay);
      this.textures.addCanvas('boulder_closed', drawn.closed);
      this.textures.addCanvas('boulder_open', drawn.open);
      const y = 868;
      const shadow = this.add.ellipse(360, y + 230, 400 * drawn.plan.size, 70, 0x000000, 0.45);
      const open = this.add.image(360, y, 'boulder_open').setDisplaySize(540, 540);
      if (!fresh) return;
      open.setAlpha(0);
      shadow.setScale(0.3);
      const closed = this.add.image(360, -260, 'boulder_closed').setDisplaySize(540, 540);
      this.tweens.add({ targets: shadow, scale: 1, duration: 620, ease: 'Quad.in' });
      this.tweens.add({
        targets: closed, y, duration: 620, ease: 'Quad.in',
        onComplete: () => {
          this.cameras.main.shake(260, 0.012);
          BV.sound.crumble();
          this.burst(360, y + 220, 0x9c8266, 26);
          this.tweens.add({ targets: closed, x: 368, duration: 60, yoyo: true, repeat: 6, delay: 250 });
          this.time.delayedCall(780, () => {
            BV.sound.hit(true);
            this.cameras.main.flash(180, 255, 220, 150);
            this.burst(360, y, 0xffd27a, 34);
            open.setAlpha(1);
            closed.destroy();
          });
        }
      });
    }

    burst(x, y, tint, n) {
      const e = this.add.particles(x, y, 'dot', {
        speed: { min: 120, max: 460 }, lifespan: 700, scale: { start: 1.3, end: 0 }, gravityY: 600, tint, emitting: false
      });
      e.explode(n);
      this.time.delayedCall(900, () => e.destroy());
    }

    card(block, assay, fresh) {
      const rows = assay.rows, rowH = rows.length > 7 ? 46 : 54;
      const h = 96 + rows.length * rowH, top = 170, mid = top + h / 2;
      UI.panel(this, 360, mid, 664, h, 'slate');
      UI.text(this, 360, top + 34, 'Assay Card', 34);
      UI.panel(this, 360, top + 62 + (rows.length * rowH) / 2 + 2, 636, rows.length * rowH + 16, 'parch', 10);
      rows.forEach((r, i) => {
        const y = top + 62 + i * rowH + rowH / 2 + 2;
        const parts = [UI.ink(this, 62, y, r.label, 26, { ox: 0 }), UI.ink(this, 245, y, r.value, 24, { ox: 0, weight: '700' })];
        if (r.deep) parts.push(UI.ink(this, 655, y, 'Deep vein: +1 layer', 24, { ox: 1 }));
        else {
          parts.push(UI.ink(this, 438, y, '→', 28));
          parts.push(UI.icon(this, 478, y, 'ore_' + r.ore, rowH - 4));
          const name = r.ore === 'diamond' ? 'Diamond' : r.ore === 'milestone' ? 'Crystal' : BV.app.bal.ores[r.ore].name.split(' ').pop();
          parts.push(UI.ink(this, 505, y, name + ' ×' + r.n, 26, { ox: 0 }));
        }
        if (i) this.add.rectangle(360, y - rowH / 2, 600, 2, 0x7a5527, 0.35);
        if (fresh) {
          parts.forEach((p) => p.setAlpha(0));
          this.tweens.add({ targets: parts, alpha: 1, duration: 220, delay: 1500 + i * 170 });
        }
      });
      const link = UI.text(this, 360, top + h + 30, 'Check this block on mempool.space ›', 22, '#ffd98a');
      link.setInteractive(new Phaser.Geom.Rectangle(-40, -30, link.width + 80, link.height + 60), Phaser.Geom.Rectangle.Contains);
      link.on('pointerup', () => window.open('https://mempool.space/block/' + block.id, '_blank', 'noopener'));
    }
  };
})();
