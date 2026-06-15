/**
 * ORB Trader — Pure business logic extracted for testability.
 * All functions are side-effect-free (no DOM, no localStorage).
 */

const LOT_SIZE = 25;
const INIT_CAP = 200000;
const GOAL = 5500000;

/** Trading costs: STT + exchange + SEBI. */
function costs(entry, exit, qty) {
  return (exit * qty * 0.0001) + ((entry + exit) * qty * 0.0002) + ((entry + exit) * qty * 0.0005);
}

/** Format number in Indian locale. */
function fmt(n) {
  return Math.round(n).toLocaleString('en-IN');
}

/** Compute a single trade's P&L breakdown. */
function computeTradeResult(dir, entry, exit, sl, lots) {
  const qty   = lots * LOT_SIZE;
  const dm    = dir === 'LONG' ? 1 : -1;
  const gross = dm * (exit - entry) * qty;
  const c     = costs(entry, exit, qty);
  const net   = gross - c;
  const rPts  = Math.abs(entry - sl);
  const pts   = dm * (exit - entry);
  const rr    = rPts > 0 ? Math.abs(pts / rPts) : 0;
  return { qty, gross, costs: c, netPnL: net, pts, rr, win: net > 0 };
}

/** Rebuild capital, dailyMap, equity curve from a trade list. */
function rebuildState(trades, initCap) {
  let capital  = initCap;
  const dailyMap = {};
  const eqPts   = [initCap];
  const eqLabels = ['0'];
  trades.forEach(tr => {
    dailyMap[tr.date] = (dailyMap[tr.date] || 0) + tr.netPnL;
    capital += tr.netPnL;
    eqPts.push(Math.round(capital));
    eqLabels.push(tr.date.slice(5));
  });
  return { capital, dailyMap, eqPts, eqLabels };
}

/** Maximum drawdown as a percentage of initCap. */
function computeMaxDrawdown(eqPts, initCap) {
  let peak = initCap;
  let maxDD = 0;
  eqPts.forEach(v => {
    peak = Math.max(peak, v);
    maxDD = Math.max(maxDD, (peak - v) / initCap * 100);
  });
  return maxDD;
}

/** Count of consecutive losses from the most recent trade backwards. */
function computeConsecLosses(trades) {
  let cl = 0;
  for (let i = trades.length - 1; i >= 0; i--) {
    if (!trades[i].win) cl++;
    else break;
  }
  return cl;
}

/** Win rate as a percentage (0-100), or null if no trades. */
function computeWinRate(trades) {
  if (!trades.length) return null;
  const wins = trades.filter(t => t.win).length;
  return wins / trades.length * 100;
}

/** Average risk-reward ratio, or null if no trades. */
function computeAvgRR(trades) {
  if (!trades.length) return null;
  return trades.reduce((a, t) => a + t.rr, 0) / trades.length;
}

/** Kill-switch checks — returns array of {label, ok, value}. */
function computeKillSwitchChecks(todayPnL, capital, consecLosses, todayTrades, initCap) {
  return [
    { label: 'Daily loss < 2.5%',  ok: todayPnL >= -(capital * 0.025), value: (todayPnL / capital * 100).toFixed(2) + '%' },
    { label: 'Consecutive L <= 2', ok: consecLosses <= 2,              value: consecLosses + ' in row' },
    { label: 'Trades today <= 3',  ok: todayTrades <= 3,               value: todayTrades + ' trades' },
    { label: 'Capital health',     ok: capital >= initCap * 0.85,      value: fmt(capital) },
  ];
}

/** Position sizer: returns { lots, qty, riskAmt, targetPts, highVix }. */
function computePositionSize(cap, entry, sl, vix) {
  if (!entry || !sl) return null;
  const riskAmt = cap * 0.01;
  const rPts = Math.abs(entry - sl);
  if (!rPts) return null;

  let lots = Math.floor(riskAmt / (rPts * LOT_SIZE));
  const highVix = vix > 20;
  if (highVix) lots = Math.max(1, Math.floor(lots / 2));
  lots = Math.max(1, Math.min(lots, 4));

  return {
    lots,
    qty: lots * LOT_SIZE,
    riskAmt,
    targetPts: rPts * 2,
    highVix,
  };
}

/** Growth projection over N months. Returns { values, goalMonth }. */
function computeProjection(startCapital, monthlyReturnPct, monthlySip, goal, months) {
  let cur = startCapital;
  const values = [Math.round(cur)];
  let goalMonth = null;
  for (let m = 1; m <= months; m++) {
    cur = cur * (1 + monthlyReturnPct / 100) + monthlySip;
    values.push(Math.round(cur));
    if (!goalMonth && cur >= goal) goalMonth = m;
  }
  return { values, goalMonth };
}

/** Goal progress as a percentage. */
function computeGoalProgress(capital, goal) {
  return Math.min(100, capital / goal * 100);
}

// Export for Node.js / Jest; no-op in browser
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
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
  };
}
