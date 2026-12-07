// Block -> ores. Pure and deterministic: the same block and the same 30-block window always give the same result.
(function (root) {
  const BV = root.BV = root.BV || {};
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // Normalise a mempool.space block object to the fields the game uses.
  BV.slim = function (b) {
    const x = b.extras || {};
    return {
      id: b.id, height: b.height, timestamp: b.timestamp, prev: b.previousblockhash,
      tx_count: b.tx_count, weight: b.weight, bits: b.bits, difficulty: b.difficulty,
      fees: x.totalFees || 0,
      pool: x.pool ? { slug: x.pool.slug, name: x.pool.name } : { slug: 'unknown', name: 'Unknown' }
    };
  };

  BV.target = function (bits) {
    const exp = bits >>> 24, mant = BigInt(bits & 0x007fffff);
    return exp <= 3 ? mant >> BigInt(8 * (3 - exp)) : mant << BigInt(8 * (exp - 3));
  };

  BV.isLucky = function (id, bits, divisor) {
    return BigInt('0x' + id) < BV.target(bits) / BigInt(divisor);
  };

  // history: slim blocks keyed by height. Uses the window of blocks that ends at this block.
  BV.assay = function (block, history, bal) {
    const a = bal.assay, h = block.height;
    let n = 0, tx = 0, fees = 0;
    for (let i = h - a.avgWindow + 1; i <= h; i++) {
      const b = i === h ? block : history[i];
      if (!b) continue;
      n++; tx += b.tx_count; fees += b.fees;
    }
    const avg = { tx_count: tx / n || 1, fees: fees / n || 1, blocks: n };
    const prev = history[h - 1];
    // miners' clocks can be off: clamp to 0..maxGapMinutes
    const gap = prev ? clamp(block.timestamp - prev.timestamp, 0, a.maxGapMinutes * 60) : null;

    const ores = {}, rows = [];
    const add = (ore, count, label, value) => {
      if (!count) return;
      ores[ore] = (ores[ore] || 0) + count;
      rows.push({ label, value, ore, n: count });
    };
    const num = (v) => v.toLocaleString('en-US');
    const empty = block.tx_count <= 1;
    if (empty) {
      add('coal', a.coalWhenEmpty, 'Empty block', num(block.tx_count) + ' tx');
    } else {
      add('copper', clamp(Math.round(a.copper.base * block.tx_count / avg.tx_count), a.copper.min, a.copper.max), 'Transactions', num(block.tx_count));
      add('iron', Math.max(a.iron.min, Math.round(a.iron.base * block.weight / a.maxWeight)), 'Weight', (block.weight / 1e6).toFixed(2) + ' MWU');
      add('gold', clamp(Math.round(a.gold.base * block.fees / avg.fees), a.gold.min, a.gold.max), 'Fees', (block.fees / 1e8).toFixed(3) + ' BTC');
    }
    const mins = gap === null ? null : gap / 60;
    if (mins !== null && mins < a.silver.fastMinutes) add('silver', a.silver.amount, 'Fast block', fmtGap(gap));
    const deep = mins !== null && mins > a.deepVeinMinutes;
    if (deep) rows.push({ label: 'Slow block', value: fmtGap(gap), deep: true });
    const pg = bal.poolGems[block.pool.slug] || bal.poolGems._other;
    add(pg.gem, pg.n, 'Mined by', block.pool.name);
    if (h % a.milestoneEvery === 0) add('milestone', 1, 'Milestone', '#' + h);
    if (h % a.epochEvery === 0) add('epoch', 1, 'New epoch', '#' + h);
    if (h % a.halvingEvery === 0) add('halving', 1, 'Halving', '#' + h);
    const lucky = BV.isLucky(block.id, block.bits, a.luckyDivisor);
    if (lucky) add('diamond', 1, 'Lucky hash', 'yes');
    return { ores, rows, deep, lucky, empty, gap, avg };
  };

  function fmtGap(s) { return Math.floor(s / 60) + ' min ' + String(s % 60).padStart(2, '0') + ' s'; }
})(typeof window !== 'undefined' ? window : globalThis);
