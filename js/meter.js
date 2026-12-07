// The swing meter: a marker runs back and forth; a tap inside the gold zone is a strong hit.
(function () {
  const BV = window.BV, UI = BV.UI;

  BV.Meter = class {
    constructor(scene, y, onTap) {
      this.scene = scene;
      this.w = 560;
      this.box = scene.add.container(360, y).setDepth(60).setScrollFactor(0).setVisible(false);
      const bg = UI.panel(scene, 0, 0, 640, 148, 'slate');
      this.title = UI.text(scene, 0, -44, '', 28);
      const track = scene.add.rectangle(0, 18, this.w, 50, 0x120c08).setStrokeStyle(3, 0x7a5527);
      this.zone = scene.add.rectangle(0, 18, 90, 46, 0xffc531).setStrokeStyle(3, 0xfff3b0);
      this.mark = scene.add.rectangle(0, 18, 12, 66, 0xffffff).setStrokeStyle(3, 0x1a0f08);
      this.box.add([bg, this.title, track, this.zone, this.mark]);
      // the whole panel is the hit button
      const hit = scene.add.rectangle(360, y, 640, 148, 0, 0).setScrollFactor(0).setDepth(61).setInteractive().setVisible(false);
      hit.on('pointerdown', onTap);
      this.pad = hit;
      this.period = 1200;
      this.t = 0;
      this.readyAt = 0;
    }
    get open() { return this.box.visible; }
    show(title, period) {
      this.period = period;
      this.title.setText(title);
      this.box.setVisible(true);
      this.pad.setVisible(true);
      this.moveZone();
      this.readyAt = this.scene.time.now + 250;
    }
    setTitle(title) { this.title.setText(title); }
    hide() { this.box.setVisible(false); this.pad.setVisible(false); }
    moveZone() {
      const zw = this.w * BV.app.bal.swing.goldZone;
      this.zone.width = zw;
      this.zone.displayWidth = zw;
      // a new place every swing, so a fixed rhythm does not work
      this.zone.x = (Math.random() - 0.5) * (this.w - zw - 40);
    }
    update(delta) {
      if (!this.open) return;
      this.t = (this.t + delta / this.period) % 2;
      const p = this.t < 1 ? this.t : 2 - this.t;
      this.mark.x = -this.w / 2 + p * this.w;
    }
    // null while the last swing is still landing
    swing() {
      if (!this.open || this.scene.time.now < this.readyAt) return null;
      this.readyAt = this.scene.time.now + 380;
      const strong = Math.abs(this.mark.x - this.zone.x) <= this.zone.displayWidth / 2 + 6;
      this.scene.time.delayedCall(360, () => this.moveZone());
      return { strong };
    }
  };
})();
