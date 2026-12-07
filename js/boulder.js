// Every block gets its own boulder. No picture per block: six painted rocks (closed and split open)
// and painted ore deposits are combined, and the block's data and hash decide how.
(function (root) {
  const BV = root.BV = root.BV || {};
  const SIZE = 640;
  const RARE = ['diamond', 'milestone', 'epoch', 'halving'];

  // What the boulder looks like, as plain data (same block, same plan)
  BV.boulderPlan = function (block, assay) {
    const rnd = BV.mulberry32(parseInt(block.id.slice(-16, -8), 16));
    const weight = Math.min(1, block.weight / 4000000);
    const deposits = [];
    for (const [ore, n] of Object.entries(assay.ores)) {
      const size = RARE.includes(ore) ? 200 : 118 + 82 * Math.min(1, Math.sqrt(n / 30));
      deposits.push({ ore, size });
      // a rich block shows the same ore twice
      if (n >= 22) deposits.push({ ore, size: size * 0.68 });
    }
    return {
      shape: 1 + Math.floor(rnd() * 6),
      mirror: rnd() < 0.5,
      tilt: (rnd() - 0.5) * 0.12,
      size: 0.82 + 0.18 * weight,
      empty: assay.empty,
      deep: assay.deep,
      lucky: assay.lucky,
      // the light in the split: gold normally
      glow: assay.empty ? [255, 70, 20] : assay.lucky ? [150, 225, 255] : assay.deep ? [190, 110, 255] : null,
      deposits: deposits.sort((a, b) => b.size - a.size),
      rnd
    };
  };

  const canvas = () => { const c = document.createElement('canvas'); c.width = c.height = SIZE; return c; };

  // Returns { closed, open } canvases of SIZE x SIZE
  BV.drawBoulder = function (scene, block, assay) {
    const plan = BV.boulderPlan(block, assay), rnd = plan.rnd;
    const img = (key) => scene.textures.get(key).getSourceImage();

    const rock = (key) => {
      const source = img(key), c = canvas(), g = c.getContext('2d', { willReadFrequently: true });
      const scale = Math.min((SIZE * 0.96) / source.width, (SIZE * 0.92) / source.height) * plan.size;
      const w = source.width * scale, h = source.height * scale;
      g.translate(SIZE / 2, SIZE - 22 - h / 2);
      g.rotate(plan.tilt);
      if (plan.mirror) g.scale(-1, 1);
      g.drawImage(source, -w / 2, -h / 2, w, h);
      g.setTransform(1, 0, 0, 1, 0, 0);
      if (plan.empty || plan.deep) {
        g.globalCompositeOperation = 'source-atop';
        g.fillStyle = plan.empty ? 'rgba(0,0,0,0.42)' : 'rgba(20,24,86,0.32)';
        g.fillRect(0, 0, SIZE, SIZE);
        g.globalCompositeOperation = 'source-over';
      }
      return { c, g, w, h };
    };
    const closed = rock('boulder' + plan.shape).c;
    const split = rock('cracked' + plan.shape);

    // find the glowing split: keep deposits off it, and recolour it for special blocks
    const data = split.g.getImageData(0, 0, SIZE, SIZE), px = data.data;
    const hot = new Uint8Array(SIZE * SIZE);
    for (let i = 0; i < SIZE * SIZE; i++) {
      const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
      if (r > 205 && g > 105 && b < 150 && r - b > 100) {
        hot[i] = 1;
        if (plan.glow) {
          const light = (r + g + b) / 520;
          for (let k = 0; k < 3; k++) px[i * 4 + k] = Math.min(255, plan.glow[k] * light + (light > 0.9 ? 60 : 0));
        }
      }
    }
    if (plan.glow) split.g.putImageData(data, 0, 0);

    const solid = (x, y) => x >= 0 && y >= 0 && x < SIZE && y < SIZE && px[((y | 0) * SIZE + (x | 0)) * 4 + 3] > 200;
    // share of a circle that is off the rock or on the split
    const bad = (x, y, r) => {
      let off = 0, lit = 0, n = 0;
      for (let ring = 0.35; ring <= 1; ring += 0.32) for (let a = 0; a < 6.28; a += 0.52) {
        const sx = x + Math.cos(a) * r * ring, sy = y + Math.sin(a) * r * ring;
        n++;
        if (!solid(sx, sy)) off++;
        else if (hot[(sy | 0) * SIZE + (sx | 0)]) lit++;
      }
      return { off: off / n, lit: lit / n };
    };

    const open = canvas(), o = open.getContext('2d');
    if (plan.lucky || plan.deep) {
      const cy = SIZE - 22 - split.h / 2;
      const halo = o.createRadialGradient(SIZE / 2, cy, 60, SIZE / 2, cy, SIZE / 2);
      halo.addColorStop(0, 'rgba(' + plan.glow.join(',') + ',0.7)');
      halo.addColorStop(1, 'rgba(' + plan.glow.join(',') + ',0)');
      o.fillStyle = halo;
      o.fillRect(0, 0, SIZE, SIZE);
    }
    o.drawImage(split.c, 0, 0);

    const placed = [];
    for (const d of plan.deposits) {
      let size = d.size * (0.9 + 0.1 * plan.size), pick = null;
      // shrink until it finds room
      for (let attempt = 0; attempt < 5 && !pick; attempt++, size *= 0.86) {
        let best = -1e9;
        for (let k = 0; k < 220; k++) {
          const x = SIZE / 2 + (rnd() - 0.5) * split.w, y = SIZE - 22 - rnd() * split.h;
          const r = size * 0.42, b = bad(x, y, r);
          if (b.off > 0.04) continue;
          const gap = placed.reduce((m, p) => Math.min(m, Math.hypot(p.x - x, p.y - y) - (p.r + r) * 0.86), 90);
          if (gap < -8 && attempt < 4) continue;
          const score = gap - b.lit * 260;
          if (score > best) { best = score; pick = { x, y, r, size }; }
        }
      }
      if (!pick) continue;
      placed.push(pick);
      o.save();
      o.translate(pick.x, pick.y);
      o.rotate((rnd() - 0.5) * 0.5);
      if (rnd() < 0.5) o.scale(-1, 1);
      o.shadowColor = 'rgba(15,6,2,0.75)';
      o.shadowBlur = 16;
      o.shadowOffsetY = 7;
      const s = pick.size, key = 'vein_' + d.ore;
      o.drawImage(img(scene.textures.exists(key) ? key : 'ore_' + d.ore), -s / 2, -s / 2, s, s);
      o.restore();
    }
    return { closed, open, plan };
  };
})(typeof window !== 'undefined' ? window : globalThis);
