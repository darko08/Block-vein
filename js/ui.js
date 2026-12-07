// Shared look: slate panels with gold trim, parchment cards, big orange buttons. Design size 720 x 1280.
// Touch targets are at least 96 design px (48 px on a 360 px wide phone).
(function () {
  const BV = window.BV;
  const UI = BV.UI = {};
  UI.W = 720; UI.H = 1280;
  UI.font = 'Nunito, "Segoe UI", sans-serif';

  UI.text = (scene, x, y, str, size, color, opts) => {
    const o = opts || {};
    const t = scene.add.text(x, y, str, {
      fontFamily: UI.font, fontSize: size + 'px', fontStyle: o.weight || '800', color: color || '#f4e6c8',
      align: o.align || 'center', wordWrap: o.wrap ? { width: o.wrap } : undefined, lineSpacing: 2,
      stroke: o.stroke === false ? undefined : '#1a0f08', strokeThickness: o.stroke === false ? 0 : Math.max(2, size * 0.13)
    });
    t.setOrigin(o.ox === undefined ? 0.5 : o.ox, o.oy === undefined ? 0.5 : o.oy);
    return t;
  };
  UI.ink = (scene, x, y, str, size, opts) => UI.text(scene, x, y, str, size, '#3a2414', Object.assign({ stroke: false }, opts));

  const SKINS = {
    slate: { top: 0x3b4356, bottom: 0x222836, edge: 0xc9a04a, inner: 0x151922 },
    parch: { top: 0xf6e6bd, bottom: 0xdcc18a, edge: 0x7a5527, inner: 0xfff3d2 },
    wood: { top: 0x6b4326, bottom: 0x442814, edge: 0xc9a04a, inner: 0x2a170b },
    orange: { top: 0xffc243, bottom: 0xe8701a, edge: 0x6e3510, inner: 0xffe08a },
    green: { top: 0x8fd13f, bottom: 0x468c1e, edge: 0x22450e, inner: 0xc8f08a },
    off: { top: 0x77736c, bottom: 0x4c4944, edge: 0x2a2824, inner: 0x95918a }
  };

  // centred panel, drawn once into a Graphics
  UI.panel = (scene, x, y, w, h, skin, radius) => {
    const s = SKINS[skin || 'slate'], r = radius === undefined ? 18 : radius;
    const g = scene.add.graphics({ x, y });
    g.fillStyle(0x000000, 0.4).fillRoundedRect(-w / 2 + 2, -h / 2 + 7, w, h, r);
    g.fillStyle(s.edge).fillRoundedRect(-w / 2, -h / 2, w, h, r);
    g.fillStyle(0x24150a).fillRoundedRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8, Math.max(2, r - 4));
    g.fillGradientStyle(s.top, s.top, s.bottom, s.bottom, 1);
    g.fillRect(-w / 2 + 8, -h / 2 + 8, w - 16, h - 16);
    g.lineStyle(2, s.inner, 0.8).strokeRect(-w / 2 + 8, -h / 2 + 8, w - 16, h - 16);
    return g;
  };

  // returns a container with .setLabel() and .setEnabled()
  UI.button = (scene, x, y, w, h, label, onTap, opts) => {
    const o = opts || {};
    const c = scene.add.container(x, y);
    let skin = o.skin || 'orange', enabled = true, bg = null;
    const text = UI.text(scene, o.icon ? h * 0.38 : 0, -2, label, o.size || Math.round(h * 0.36), '#fff8e6');
    const paint = () => {
      if (bg) bg.destroy();
      bg = UI.panel(scene, 0, 0, w, h, enabled ? skin : 'off', 16);
      c.addAt(bg, 0);
    };
    c.add(text);
    if (o.icon) c.add(scene.add.image(-w / 2 + h * 0.55, 0, o.icon).setDisplaySize(h * 0.7, h * 0.7));
    paint();
    c.setSize(w, h).setInteractive({ useHandCursor: true });
    c.on('pointerdown', () => c.setScale(0.96));
    c.on('pointerout', () => c.setScale(1));
    c.on('pointerup', (p, lx, ly, ev) => {
      if (c.scale === 1) return;
      c.setScale(1);
      if (ev) ev.stopPropagation();
      BV.sound.tap();
      onTap();
    });
    c.setLabel = (s) => { if (text.text !== s) text.setText(s); return c; };
    c.setEnabled = (v) => { if (v !== enabled) { enabled = v; paint(); } return c; };
    return c;
  };

  // gold-framed title banner
  UI.banner = (scene, y, str, size) => {
    const t = UI.text(scene, 360, y, str, size || 40, '#fbeec9');
    const w = Math.min(690, Math.max(360, t.width + 90));
    const p = UI.panel(scene, 360, y, w, 82, 'slate', 14);
    const d = scene.add.graphics();
    for (const x of [360 - w / 2, 360 + w / 2]) {
      d.fillStyle(0xc9a04a).fillPoints([{ x, y: y - 22 }, { x: x + 18, y }, { x, y: y + 22 }, { x: x - 18, y }], true);
      d.fillStyle(0x2a3040).fillPoints([{ x, y: y - 11 }, { x: x + 9, y }, { x, y: y + 11 }, { x: x - 9, y }], true);
    }
    t.setDepth(1); p.setDepth(0);
    scene.children.bringToTop(t);
    return t;
  };

  UI.icon = (scene, x, y, key, size) => scene.add.image(x, y, key).setDisplaySize(size, size);
  // texture key of a stash key: ore_iron, bar_iron, cut_jade
  UI.key = (stashKey) => {
    if (stashKey === 'cut_any') return 'ore_sapphire';
    const k = stashKey.split('|')[0];
    return k.startsWith('cut_') ? 'ore_' + k.slice(4) : k === 'bar_satoshite' ? 'ore_satoshite' : k;
  };
  UI.label = (stashKey) => {
    const ores = BV.app.bal.ores;
    return stashKey.split('|').map((k) => {
      if (k === 'cut_any') return 'cut gem';
      const [kind, ore] = k.split('_');
      return (kind === 'cut' ? 'cut ' : '') + ores[ore].name.toLowerCase() + (kind === 'bar' ? ' bar' : '');
    }).join(' or ');
  };

  // bottom navigation, shared by the camp screens
  UI.nav = (scene, here) => {
    const items = [['Assay', 'Assay'], ['Dig', 'DIG'], ['Camp', 'Camp'], ['Codex', 'Codex']];
    items.forEach(([key, label], i) => {
      UI.button(scene, 92 + i * 179, 1218, 170, 100, label, () => { if (key !== here) BV.app.go(key); },
        { skin: key === here ? 'orange' : 'wood', size: 32 });
    });
  };

  UI.time = (seconds) => {
    const s = Math.max(0, Math.floor(seconds));
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  };
})();
