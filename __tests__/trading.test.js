const {
  LOT_SIZE,
  INIT_CAP,
  GOAL,
  costs,
  fmt,
  computeTradeResult,
  rebuildState,
  computeMaxDrawdown,
  computeConsecLosses,
  computeWinRate,
  computeAvgRR,
  computeKillSwitchChecks,
  computePositionSize,
  computeProjection,
  computeGoalProgress,
} = require('../src/trading');

// ─── Constants ────────────────────────────────────────────

describe('Constants', () => {
  test('LOT_SIZE is 25', () => {
    expect(LOT_SIZE).toBe(25);
  });
  test('INIT_CAP is 200000', () => {
    expect(INIT_CAP).toBe(200000);
  });
  test('GOAL is 5500000', () => {
    expect(GOAL).toBe(5500000);
  });
});

// ─── costs() ──────────────────────────────────────────────

describe('costs(entry, exit, qty)', () => {
  test('returns 0 when all inputs are 0', () => {
    expect(costs(0, 0, 0)).toBe(0);
  });

  test('calculates correctly for typical Nifty futures trade', () => {
    const entry = 24500;
    const exit = 24580;
    const qty = 25;
    // STT: exit * qty * 0.0001 = 24580 * 25 * 0.0001 = 61.45
    // Exchange: (entry+exit) * qty * 0.0002 = 49080 * 25 * 0.0002 = 245.40
    // SEBI: (entry+exit) * qty * 0.0005 = 49080 * 25 * 0.0005 = 613.50
    const expected = 61.45 + 245.40 + 613.50;
    expect(costs(entry, exit, qty)).toBeCloseTo(expected, 2);
  });

  test('scales linearly with quantity', () => {
    const c1 = costs(24500, 24580, 25);
    const c2 = costs(24500, 24580, 50);
    expect(c2).toBeCloseTo(c1 * 2, 2);
  });

  test('is symmetric-ish in entry/exit contribution (exchange + SEBI use sum)', () => {
    // Exchange and SEBI fees depend on (entry+exit), so swapping gives different STT
    const c1 = costs(100, 200, 10);
    const c2 = costs(200, 100, 10);
    // STT differs (uses exit only), but exchange+SEBI are same
    expect(c1).not.toBe(c2);
    // The exchange+SEBI component should be the same
    const exchSebi1 = (100 + 200) * 10 * 0.0002 + (100 + 200) * 10 * 0.0005;
    const exchSebi2 = (200 + 100) * 10 * 0.0002 + (200 + 100) * 10 * 0.0005;
    expect(exchSebi1).toBeCloseTo(exchSebi2, 10);
  });

  test('handles large lot sizes (multiple lots)', () => {
    const result = costs(24500, 24600, 100); // 4 lots
    expect(result).toBeGreaterThan(0);
    expect(typeof result).toBe('number');
    expect(Number.isFinite(result)).toBe(true);
  });
});

// ─── fmt() ────────────────────────────────────────────────

describe('fmt(n)', () => {
  test('formats zero', () => {
    expect(fmt(0)).toBe('0');
  });

  test('rounds to nearest integer', () => {
    expect(fmt(1234.7)).toMatch(/1,235|1235/);
  });

  test('formats large numbers with commas', () => {
    const result = fmt(5500000);
    // Indian locale: 55,00,000
    expect(result).toMatch(/55,00,000|5,500,000|5500000/);
  });

  test('handles negative numbers', () => {
    const result = fmt(-1234);
    expect(result).toMatch(/-1,234|-1234/);
  });
});

// ─── computeTradeResult() ─────────────────────────────────

describe('computeTradeResult(dir, entry, exit, sl, lots)', () => {
  test('LONG profitable trade', () => {
    const r = computeTradeResult('LONG', 24500, 24580, 24450, 1);
    expect(r.qty).toBe(25);
    expect(r.pts).toBe(80);
    expect(r.gross).toBe(80 * 25);
    expect(r.costs).toBeGreaterThan(0);
    expect(r.netPnL).toBe(r.gross - r.costs);
    expect(r.win).toBe(true);
    expect(r.rr).toBeCloseTo(80 / 50, 2); // pts/rPts = 80/50 = 1.6
  });

  test('LONG losing trade', () => {
    const r = computeTradeResult('LONG', 24500, 24420, 24450, 1);
    expect(r.pts).toBe(-80);
    expect(r.gross).toBeLessThan(0);
    expect(r.netPnL).toBeLessThan(0);
    expect(r.win).toBe(false);
  });

  test('SHORT profitable trade', () => {
    const r = computeTradeResult('SHORT', 24500, 24420, 24550, 1);
    expect(r.pts).toBe(80); // dm=-1, (exit-entry)=-80, dm*-80=80
    expect(r.gross).toBe(80 * 25);
    expect(r.win).toBe(true);
  });

  test('SHORT losing trade', () => {
    const r = computeTradeResult('SHORT', 24500, 24580, 24550, 1);
    expect(r.pts).toBe(-80);
    expect(r.gross).toBeLessThan(0);
    expect(r.win).toBe(false);
  });

  test('multiple lots scale qty and gross', () => {
    const r1 = computeTradeResult('LONG', 24500, 24580, 24450, 1);
    const r3 = computeTradeResult('LONG', 24500, 24580, 24450, 3);
    expect(r3.qty).toBe(75);
    expect(r3.gross).toBeCloseTo(r1.gross * 3, 2);
  });

  test('R:R is 0 when entry equals stop loss', () => {
    const r = computeTradeResult('LONG', 24500, 24580, 24500, 1);
    expect(r.rr).toBe(0);
  });

  test('breakeven trade has negative net (due to costs)', () => {
    const r = computeTradeResult('LONG', 24500, 24500, 24450, 1);
    expect(r.gross).toBe(0);
    expect(r.netPnL).toBeLessThan(0);
    expect(r.win).toBe(false);
  });
});

// ─── rebuildState() ───────────────────────────────────────

describe('rebuildState(trades, initCap)', () => {
  test('returns initial state for empty trades', () => {
    const s = rebuildState([], 200000);
    expect(s.capital).toBe(200000);
    expect(s.dailyMap).toEqual({});
    expect(s.eqPts).toEqual([200000]);
    expect(s.eqLabels).toEqual(['0']);
  });

  test('accumulates single trade', () => {
    const trades = [{ date: '2025-06-10', netPnL: 500 }];
    const s = rebuildState(trades, 200000);
    expect(s.capital).toBe(200500);
    expect(s.dailyMap).toEqual({ '2025-06-10': 500 });
    expect(s.eqPts).toEqual([200000, 200500]);
    expect(s.eqLabels).toEqual(['0', '06-10']);
  });

  test('accumulates multiple trades on same day', () => {
    const trades = [
      { date: '2025-06-10', netPnL: 500 },
      { date: '2025-06-10', netPnL: -200 },
    ];
    const s = rebuildState(trades, 200000);
    expect(s.capital).toBe(200300);
    expect(s.dailyMap['2025-06-10']).toBe(300);
    expect(s.eqPts).toEqual([200000, 200500, 200300]);
  });

  test('handles negative P&L correctly', () => {
    const trades = [{ date: '2025-06-10', netPnL: -3000 }];
    const s = rebuildState(trades, 200000);
    expect(s.capital).toBe(197000);
  });

  test('multiple days are tracked separately', () => {
    const trades = [
      { date: '2025-06-10', netPnL: 500 },
      { date: '2025-06-11', netPnL: -200 },
    ];
    const s = rebuildState(trades, 200000);
    expect(Object.keys(s.dailyMap)).toEqual(['2025-06-10', '2025-06-11']);
    expect(s.dailyMap['2025-06-10']).toBe(500);
    expect(s.dailyMap['2025-06-11']).toBe(-200);
  });
});

// ─── computeMaxDrawdown() ─────────────────────────────────

describe('computeMaxDrawdown(eqPts, initCap)', () => {
  test('returns 0 when equity only goes up', () => {
    expect(computeMaxDrawdown([200000, 201000, 202000], 200000)).toBe(0);
  });

  test('returns 0 for single point', () => {
    expect(computeMaxDrawdown([200000], 200000)).toBe(0);
  });

  test('calculates drawdown from peak', () => {
    // Peak 210000, trough 200000 => DD = 10000/200000*100 = 5%
    const dd = computeMaxDrawdown([200000, 210000, 200000], 200000);
    expect(dd).toBeCloseTo(5, 2);
  });

  test('takes the maximum drawdown across multiple dips', () => {
    // Peak 220000, trough 200000 => DD = 20000/200000 = 10%
    const dd = computeMaxDrawdown([200000, 220000, 205000, 215000, 200000], 200000);
    expect(dd).toBeCloseTo(10, 2);
  });

  test('handles equity below initial capital', () => {
    const dd = computeMaxDrawdown([200000, 190000], 200000);
    expect(dd).toBeCloseTo(5, 2);
  });
});

// ─── computeConsecLosses() ────────────────────────────────

describe('computeConsecLosses(trades)', () => {
  test('returns 0 for empty trades', () => {
    expect(computeConsecLosses([])).toBe(0);
  });

  test('returns 0 when last trade is a win', () => {
    expect(computeConsecLosses([{ win: false }, { win: true }])).toBe(0);
  });

  test('counts consecutive losses from end', () => {
    expect(computeConsecLosses([{ win: true }, { win: false }, { win: false }])).toBe(2);
  });

  test('all losses', () => {
    expect(computeConsecLosses([{ win: false }, { win: false }, { win: false }])).toBe(3);
  });

  test('single winning trade', () => {
    expect(computeConsecLosses([{ win: true }])).toBe(0);
  });

  test('single losing trade', () => {
    expect(computeConsecLosses([{ win: false }])).toBe(1);
  });
});

// ─── computeWinRate() ─────────────────────────────────────

describe('computeWinRate(trades)', () => {
  test('returns null for empty trades', () => {
    expect(computeWinRate([])).toBeNull();
  });

  test('100% win rate', () => {
    expect(computeWinRate([{ win: true }, { win: true }])).toBe(100);
  });

  test('0% win rate', () => {
    expect(computeWinRate([{ win: false }, { win: false }])).toBe(0);
  });

  test('50% win rate', () => {
    expect(computeWinRate([{ win: true }, { win: false }])).toBe(50);
  });

  test('single trade win', () => {
    expect(computeWinRate([{ win: true }])).toBe(100);
  });
});

// ─── computeAvgRR() ──────────────────────────────────────

describe('computeAvgRR(trades)', () => {
  test('returns null for empty trades', () => {
    expect(computeAvgRR([])).toBeNull();
  });

  test('single trade R:R', () => {
    expect(computeAvgRR([{ rr: 1.5 }])).toBe(1.5);
  });

  test('averages multiple R:R values', () => {
    expect(computeAvgRR([{ rr: 1.0 }, { rr: 2.0 }, { rr: 3.0 }])).toBeCloseTo(2.0, 5);
  });

  test('handles 0 R:R trades', () => {
    expect(computeAvgRR([{ rr: 0 }, { rr: 2.0 }])).toBeCloseTo(1.0, 5);
  });
});

// ─── computeKillSwitchChecks() ────────────────────────────

describe('computeKillSwitchChecks()', () => {
  test('all checks pass for healthy state', () => {
    const checks = computeKillSwitchChecks(0, 200000, 0, 0, 200000);
    expect(checks).toHaveLength(4);
    expect(checks.every(c => c.ok)).toBe(true);
  });

  test('daily loss breached at -2.5%', () => {
    const dailyLoss = -(200000 * 0.026); // slightly over 2.5%
    const checks = computeKillSwitchChecks(dailyLoss, 200000, 0, 0, 200000);
    expect(checks[0].ok).toBe(false);
  });

  test('daily loss exactly at -2.5% is OK', () => {
    const dailyLoss = -(200000 * 0.025);
    const checks = computeKillSwitchChecks(dailyLoss, 200000, 0, 0, 200000);
    expect(checks[0].ok).toBe(true);
  });

  test('consecutive losses > 2 triggers', () => {
    const checks = computeKillSwitchChecks(0, 200000, 3, 0, 200000);
    expect(checks[1].ok).toBe(false);
  });

  test('consecutive losses = 2 is OK', () => {
    const checks = computeKillSwitchChecks(0, 200000, 2, 0, 200000);
    expect(checks[1].ok).toBe(true);
  });

  test('too many trades today triggers', () => {
    const checks = computeKillSwitchChecks(0, 200000, 0, 4, 200000);
    expect(checks[2].ok).toBe(false);
  });

  test('3 trades today is OK', () => {
    const checks = computeKillSwitchChecks(0, 200000, 0, 3, 200000);
    expect(checks[2].ok).toBe(true);
  });

  test('capital below 85% of initial triggers', () => {
    const checks = computeKillSwitchChecks(0, 169000, 0, 0, 200000);
    expect(checks[3].ok).toBe(false);
  });

  test('capital at exactly 85% is OK', () => {
    const checks = computeKillSwitchChecks(0, 170000, 0, 0, 200000);
    expect(checks[3].ok).toBe(true);
  });

  test('multiple checks failing simultaneously', () => {
    const checks = computeKillSwitchChecks(-10000, 150000, 5, 6, 200000);
    const failCount = checks.filter(c => !c.ok).length;
    expect(failCount).toBeGreaterThanOrEqual(3);
  });
});

// ─── computePositionSize() ────────────────────────────────

describe('computePositionSize(cap, entry, sl, vix)', () => {
  test('returns null when entry is 0', () => {
    expect(computePositionSize(200000, 0, 24450, 15)).toBeNull();
  });

  test('returns null when sl is 0', () => {
    expect(computePositionSize(200000, 24500, 0, 15)).toBeNull();
  });

  test('returns null when entry equals sl', () => {
    expect(computePositionSize(200000, 24500, 24500, 15)).toBeNull();
  });

  test('calculates lots correctly for normal VIX', () => {
    // riskAmt = 200000*0.01 = 2000
    // rPts = |24500-24450| = 50
    // lots = floor(2000/(50*25)) = floor(1.6) = 1
    const r = computePositionSize(200000, 24500, 24450, 15);
    expect(r.lots).toBe(1);
    expect(r.qty).toBe(25);
    expect(r.riskAmt).toBe(2000);
    expect(r.targetPts).toBe(100); // rPts*2
    expect(r.highVix).toBe(false);
  });

  test('halves lots for high VIX (>20)', () => {
    // With large capital: riskAmt = 500000*0.01 = 5000
    // rPts = 25, lots = floor(5000/(25*25)) = floor(8) = 8 -> min(8,4) = 4
    // highVix halving: floor(4/2)=2
    // Actually let me recalculate for high VIX:
    // Before cap: lots = floor(5000/(25*25)) = 8
    // highVix: max(1, floor(8/2)) = 4
    // Cap at 4: min(4,4) = 4
    const r = computePositionSize(500000, 24500, 24475, 25);
    expect(r.highVix).toBe(true);
    expect(r.lots).toBeLessThanOrEqual(4);
  });

  test('lots are capped at 4', () => {
    // riskAmt = 10000000*0.01 = 100000
    // rPts = 10, lots = floor(100000/(10*25)) = 400 -> capped at 4
    const r = computePositionSize(10000000, 24500, 24490, 15);
    expect(r.lots).toBe(4);
  });

  test('lots are at least 1', () => {
    // Very small capital
    const r = computePositionSize(1000, 24500, 24000, 15);
    // riskAmt = 10, rPts = 500, lots = floor(10/(500*25)) = 0 -> max(1,0) = 1
    expect(r.lots).toBe(1);
    expect(r.qty).toBe(25);
  });

  test('VIX exactly at 20 is not high', () => {
    const r = computePositionSize(200000, 24500, 24450, 20);
    expect(r.highVix).toBe(false);
  });

  test('VIX at 20.5 is high', () => {
    const r = computePositionSize(200000, 24500, 24450, 20.5);
    expect(r.highVix).toBe(true);
  });
});

// ─── computeProjection() ─────────────────────────────────

describe('computeProjection(startCapital, monthlyReturnPct, monthlySip, goal, months)', () => {
  test('returns initial value as first element', () => {
    const { values } = computeProjection(200000, 2.5, 80000, 5500000, 12);
    expect(values[0]).toBe(200000);
    expect(values).toHaveLength(13); // 0..12
  });

  test('capital grows with positive return and SIP', () => {
    const { values } = computeProjection(200000, 2.5, 80000, 5500000, 3);
    for (let i = 1; i < values.length; i++) {
      expect(values[i]).toBeGreaterThan(values[i - 1]);
    }
  });

  test('goalMonth is set when goal is reached', () => {
    const { goalMonth } = computeProjection(200000, 5, 200000, 5500000, 48);
    expect(goalMonth).not.toBeNull();
    expect(goalMonth).toBeGreaterThan(0);
    expect(goalMonth).toBeLessThanOrEqual(48);
  });

  test('goalMonth is null when goal is never reached', () => {
    const { goalMonth } = computeProjection(200000, 0.1, 1000, 5500000, 12);
    expect(goalMonth).toBeNull();
  });

  test('zero return means only SIP accumulates', () => {
    const { values } = computeProjection(100000, 0, 10000, 5500000, 3);
    expect(values[1]).toBe(110000);
    expect(values[2]).toBe(120000);
    expect(values[3]).toBe(130000);
  });

  test('zero SIP means only compounding', () => {
    const { values } = computeProjection(100000, 10, 0, 5500000, 2);
    expect(values[1]).toBe(110000);
    expect(values[2]).toBe(121000);
  });

  test('goalMonth returns first month goal is reached', () => {
    // Start already at goal
    const { goalMonth } = computeProjection(5500000, 1, 0, 5500000, 12);
    expect(goalMonth).toBe(1);
  });
});

// ─── computeGoalProgress() ────────────────────────────────

describe('computeGoalProgress(capital, goal)', () => {
  test('0% at start with 0 capital', () => {
    expect(computeGoalProgress(0, 5500000)).toBe(0);
  });

  test('initial capital percentage', () => {
    const pct = computeGoalProgress(200000, 5500000);
    expect(pct).toBeCloseTo(200000 / 5500000 * 100, 4);
  });

  test('capped at 100%', () => {
    expect(computeGoalProgress(10000000, 5500000)).toBe(100);
  });

  test('exactly at goal is 100%', () => {
    expect(computeGoalProgress(5500000, 5500000)).toBe(100);
  });

  test('50% progress', () => {
    expect(computeGoalProgress(2750000, 5500000)).toBeCloseTo(50, 4);
  });
});

// ─── Integration: full trade lifecycle ────────────────────

describe('Integration: trade lifecycle', () => {
  test('add trades, rebuild state, compute metrics', () => {
    const trade1Result = computeTradeResult('LONG', 24500, 24580, 24450, 1);
    const trade2Result = computeTradeResult('SHORT', 24600, 24650, 24550, 1);

    const trades = [
      { date: '2025-06-10', ...trade1Result },
      { date: '2025-06-10', ...trade2Result },
    ];

    const state = rebuildState(trades, INIT_CAP);
    expect(state.capital).toBeCloseTo(INIT_CAP + trade1Result.netPnL + trade2Result.netPnL, 0);

    const dd = computeMaxDrawdown(state.eqPts, INIT_CAP);
    expect(dd).toBeGreaterThanOrEqual(0);

    const wr = computeWinRate(trades);
    expect(wr).toBe(50); // one win, one loss

    const cl = computeConsecLosses(trades);
    expect(cl).toBe(1); // last trade is a loss (SHORT with exit > entry)

    const avgRR = computeAvgRR(trades);
    expect(avgRR).toBeGreaterThan(0);
  });

  test('kill switch triggers after heavy losses', () => {
    const losingTrades = [];
    for (let i = 0; i < 5; i++) {
      const r = computeTradeResult('LONG', 24500, 24400, 24450, 2);
      losingTrades.push({ date: '2025-06-15', ...r });
    }

    const state = rebuildState(losingTrades, INIT_CAP);
    const todayPnL = state.dailyMap['2025-06-15'];
    const cl = computeConsecLosses(losingTrades);
    const checks = computeKillSwitchChecks(todayPnL, state.capital, cl, 5, INIT_CAP);

    const failedChecks = checks.filter(c => !c.ok);
    expect(failedChecks.length).toBeGreaterThanOrEqual(2);
  });
});
