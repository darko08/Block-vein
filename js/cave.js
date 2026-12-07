// The cave for a block: same hash, same cave, for everyone. Player progress lives elsewhere.
(function (root) {
  const BV = root.BV = root.BV || {};

  BV.mulberry32 = function (seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  BV.cave = function (block, assay, bal) {
    const c = bal.cave, cols = c.cols, per = c.rowsPerLayer;
    const layers = c.layers.slice();
    if (block.height >= c.halvingUnlockHeight) layers.push(c.halvingLayer);
    const halvingIndex = layers.length > c.layers.length ? layers.length : 0;
    if (assay.deep) layers.push(Object.assign({}, layers[layers.length - 1], { name: 'Deep vein' }));
    const rows = layers.length * per;
    // The LAST 8 hex characters: every Bitcoin hash begins with zeros.
    const rnd = BV.mulberry32(parseInt(block.id.slice(-8), 16));
    const tiles = [];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const layer = Math.floor(y / per);
        tiles.push({ x, y, layer, tier: layers[layer].tier, hp: layers[layer].hp, ore: null, look: Math.floor(rnd() * 4) });
      }
    }

    // pick a free tile in one layer (1-based); rowFrom/rowTo limit the rows inside it
    const free = (layer, rowFrom, rowTo) => {
      const list = [];
      for (let y = (layer - 1) * per + (rowFrom || 0); y < (layer - 1) * per + (rowTo || per); y++) {
        for (let x = 0; x < cols; x++) { const t = tiles[y * cols + x]; if (!t.ore) list.push(t); }
      }
      return list.length ? list[Math.floor(rnd() * list.length)] : null;
    };
    const weighted = (weights) => {
      const keys = Object.keys(weights).filter((k) => k <= layers.length);
      let r = rnd() * keys.reduce((s, k) => s + weights[k], 0);
      for (const k of keys) { r -= weights[k]; if (r <= 0) return +k; }
      return +keys[keys.length - 1];
    };
    const place = (ore, tile) => { if (tile) tile.ore = ore; return tile; };

    const ores = assay.ores, bottom = layers.length;
    // rarest first, so they always find room
    for (const ore of ['halving', 'epoch', 'milestone']) {
      for (let i = 0; i < (ores[ore] || 0); i++) place(ore, free(bottom, per - 4));
    }
    // The diamond sits in a soft pocket at the top of deep rock, so the drill can open it
    // (otherwise the diamond bit would need a diamond only the diamond bit can reach).
    for (let i = 0; i < (ores.diamond || 0); i++) {
      const t = place('diamond', free(c.diamondPocket.layer, 0, 1));
      if (t) t.tier = c.diamondPocket.tier;
    }
    for (const ore of Object.keys(ores)) {
      if (!bal.ores[ore].gem) continue;
      for (let i = 0; i < ores[ore]; i++) {
        // one gem crops out in stone, so the first drill can be built
        place(ore, free(i < c.gemOutcrop.count ? c.gemOutcrop.layer : weighted(c.gemLayers)));
      }
    }
    for (const ore of ['gold', 'silver', 'iron', 'coal', 'copper']) {
      for (let i = 0; i < (ores[ore] || 0); i++) {
        const layer = weighted(c.placement[ore]);
        place(ore, free(layer) || free(1) || free(2) || free(3));
      }
    }
    if (halvingIndex) for (let i = 0; i < c.satoshitePerCave; i++) place('satoshite', free(halvingIndex));

    return { id: block.id, height: block.height, cols, rows, per, layers, tiles };
  };
})(typeof window !== 'undefined' ? window : globalThis);
