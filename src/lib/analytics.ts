import type {
  AccountFilter,
  DateRangeFilter,
  DurationBucket,
  EquityPoint,
  ExitStat,
  InstrumentStat,
  LotStat,
  Trade,
  TradeMetrics,
  WeeklyBucket,
} from '@/types/trade';

const NON_TRADE_PATTERN =
  /\b(balance|deposit|withdrawal|withdraw|credit|bonus|correction|rebate|funding|transfer|initial\s+balance|starting\s+balance|total)\b/i;

export function isRealTrade(t: Partial<Trade>): boolean {
  if (!t || typeof t !== 'object') return false;
  const symbol = String(t.symbol || '').trim();
  const type = String(t.type || '').trim();
  const reason = String(t.closeReason || '').trim();
  const notes = String(t.notes || '').trim();
  const ticket = String(t.ticket || t.id || '').trim();

  if (!symbol || !ticket) return false;
  if (NON_TRADE_PATTERN.test(symbol)) return false;
  if (NON_TRADE_PATTERN.test(type)) return false;
  if (
    (Number(t.lots) || 0) <= 0 &&
    (NON_TRADE_PATTERN.test(reason) || NON_TRADE_PATTERN.test(notes))
  ) {
    return false;
  }
  if (/^(initial\s+)?deposit$|^balance$|^withdrawal$|^credit$/i.test(reason)) return false;
  return true;
}

export function getTradeNetPnl(t: Trade): number {
  if (typeof t.netPnl === 'number' && Number.isFinite(t.netPnl)) return t.netPnl;
  const p = Number(t.profit || 0);
  const c = Number(t.commission || 0);
  const s = Number(t.swap || 0);
  return p + c + s;
}

export function getTradeDateKey(t: Trade): string {
  // Always group by closing date (closing_time_utc) in consistent UTC
  const raw = t.closeTime || t.openTime || '';
  if (!raw) return '';
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const hasTz = /(Z|[+-]\d{2}:\d{2})$/i.test(s);
  const d = new Date(hasTz ? s : `${s}Z`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export function getTradeDurationSeconds(t: Trade): number {
  if (!t.openTime || !t.closeTime) return 0;
  const start = new Date(t.openTime).getTime();
  const end = new Date(t.closeTime).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return 0;
  return (end - start) / 1000;
}

export function deduplicateTradesAcrossAccounts(trades: Trade[]): Trade[] {
  const seen = new Set<string>();
  const out: Trade[] = [];
  for (const t of trades) {
    const ticket = String(t.ticket || '').replace(/^#/, '').trim();
    const sym = String(t.symbol || '').trim().toUpperCase();
    const close = String(t.closeTime || t.openTime || '').replace(/\.000Z$/, 'Z').trim();
    const pnl = getTradeNetPnl(t).toFixed(2);
    const key = ticket ? `${ticket}|${sym}|${close}|${pnl}` : `${sym}|${t.openTime || ''}|${close}|${pnl}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out;
}

export function filterTrades(
  trades: Trade[],
  selectedAccount: AccountFilter | string[] = 'all',
  dateRange: DateRangeFilter = { mode: 'all' }
): Trade[] {
  let list = trades.filter((t) => isRealTrade(t));
  let isSingleAccount = false;

  if (Array.isArray(selectedAccount)) {
    if (selectedAccount.length === 1) {
      isSingleAccount = true;
      list = list.filter((t) => (t.accountId || 'exness_standard') === selectedAccount[0]);
    } else if (selectedAccount.length > 1) {
      const allowed = new Set(selectedAccount);
      list = list.filter((t) => allowed.has(t.accountId || 'exness_standard'));
    }
  } else if (selectedAccount && selectedAccount !== 'all') {
    isSingleAccount = true;
    list = list.filter((t) => (t.accountId || 'exness_standard') === selectedAccount);
  }

  // When viewing combined accounts (All Accounts or 2+ selected), skip duplicate copies of the same trade
  if (!isSingleAccount) {
    list = deduplicateTradesAcrossAccounts(list);
  }

  if (dateRange && dateRange.mode !== 'all') {
    if (dateRange.mode === 'last30') {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - 30);
      const cutoffKey = cutoff.toISOString().slice(0, 10);
      list = list.filter((t) => getTradeDateKey(t) >= cutoffKey);
    } else if (dateRange.mode === 'custom') {
      const start = dateRange.start || '';
      const end = dateRange.end || '';
      list = list.filter((t) => {
        const key = getTradeDateKey(t);
        if (!key) return false;
        if (start && key < start) return false;
        if (end && key > end) return false;
        return true;
      });
    }
  }

  return list;
}

function normalizeExitReason(raw?: string): 'tp' | 'sl' | 'user' | 'so' | 'unknown' {
  const s = String(raw || '').toLowerCase().trim();
  if (!s) return 'unknown';
  if (s === 'tp' || s.includes('take profit')) return 'tp';
  if (s === 'sl' || s.includes('stop loss')) return 'sl';
  if (s === 'so' || s.includes('stop out') || s.includes('margin')) return 'so';
  if (s === 'user' || s.includes('manual') || s.includes('client')) return 'user';
  return 'unknown';
}

export function computeMetrics(trades: Trade[]): TradeMetrics {
  const sorted = trades
    .filter((t) => isRealTrade(t))
    .sort((a, b) => {
    const ta = new Date(a.closeTime || a.openTime || 0).getTime();
    const tb = new Date(b.closeTime || b.openTime || 0).getTime();
    return ta - tb;
  });

  let wins = 0;
  let losses = 0;
  let breakEven = 0;
  let netPnl = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let largestWin = 0;
  let largestWinSymbol = '';
  let largestLoss = 0;
  let largestLossSymbol = '';

  let peakEquity = 0;
  let runningEquity = 0;
  let maxDrawdown = 0;

  const dailyMap: TradeMetrics['dailyMap'] = {};
  const instrumentMap = new Map<string, InstrumentStat>();
  const lotMap = new Map<string, LotStat>();
  const exitMap = new Map<ExitStat['key'], { count: number; netPnl: number }>([
    ['tp', { count: 0, netPnl: 0 }],
    ['sl', { count: 0, netPnl: 0 }],
    ['user', { count: 0, netPnl: 0 }],
    ['so', { count: 0, netPnl: 0 }],
    ['unknown', { count: 0, netPnl: 0 }],
  ]);

  const durations: number[] = [];
  const winDurations: number[] = [];
  const lossDurations: number[] = [];
  const lotsArr: number[] = [];
  let totalVolume = 0;

  const bucketDefs = [
    { label: '<1m', min: 0, max: 60 },
    { label: '1-5m', min: 60, max: 300 },
    { label: '5-15m', min: 300, max: 900 },
    { label: '15-60m', min: 900, max: 3600 },
    { label: '1-4h', min: 3600, max: 14400 },
    { label: '4-24h', min: 14400, max: 86400 },
    { label: '>24h', min: 86400, max: Infinity },
  ];
  const bucketStats: DurationBucket[] = bucketDefs.map((b) => ({
    label: b.label,
    count: 0,
    netPnl: 0,
  }));

  const weekdayDefs = [
    { dayName: 'Monday', shortName: 'Mon' },
    { dayName: 'Tuesday', shortName: 'Tue' },
    { dayName: 'Wednesday', shortName: 'Wed' },
    { dayName: 'Thursday', shortName: 'Thu' },
    { dayName: 'Friday', shortName: 'Fri' },
    { dayName: 'Saturday', shortName: 'Sat' },
    { dayName: 'Sunday', shortName: 'Sun' },
  ];
  const weekdayBuckets: WeeklyBucket[] = weekdayDefs.map((d) => ({
    ...d,
    trades: 0,
    wins: 0,
    losses: 0,
    breakEven: 0,
    netPnl: 0,
  }));

  for (const t of sorted) {
    const pnl = getTradeNetPnl(t);
    netPnl += pnl;
    runningEquity += pnl;
    if (runningEquity > peakEquity) peakEquity = runningEquity;
    const dd = peakEquity - runningEquity;
    if (dd > maxDrawdown) maxDrawdown = dd;

    const isWin = pnl > 0.005;
    const isLoss = pnl < -0.005;
    if (isWin) {
      wins++;
      grossProfit += pnl;
      if (pnl > largestWin) {
        largestWin = pnl;
        largestWinSymbol = t.symbol;
      }
    } else if (isLoss) {
      losses++;
      grossLoss += Math.abs(pnl);
      if (pnl < largestLoss) {
        largestLoss = pnl;
        largestLossSymbol = t.symbol;
      }
    } else {
      breakEven++;
    }

    // Daily grouping
    const dateKey = getTradeDateKey(t);
    if (dateKey) {
      if (!dailyMap[dateKey]) {
        dailyMap[dateKey] = {
          dateKey,
          trades: 0,
          wins: 0,
          losses: 0,
          breakEven: 0,
          netPnl: 0,
          grossProfit: 0,
          grossLoss: 0,
          tradeList: [],
        };
      }
      const day = dailyMap[dateKey];
      day.trades++;
      day.netPnl += pnl;
      if (isWin) {
        day.wins++;
        day.grossProfit += pnl;
      } else if (isLoss) {
        day.losses++;
        day.grossLoss += Math.abs(pnl);
      } else {
        day.breakEven++;
      }
      day.tradeList.push(t);

      // Weekday bucket (Mon=0..Sun=6)
      const jsDay = new Date(`${dateKey}T12:00:00Z`).getUTCDay();
      const idx = jsDay === 0 ? 6 : jsDay - 1;
      const wb = weekdayBuckets[idx];
      if (wb) {
        wb.trades++;
        wb.netPnl += pnl;
        if (isWin) wb.wins++;
        else if (isLoss) wb.losses++;
        else wb.breakEven++;
      }
    }

    // Instrument
    const sym = (t.symbol || 'UNKNOWN').trim();
    const curInst = instrumentMap.get(sym) || {
      symbol: sym,
      trades: 0,
      wins: 0,
      losses: 0,
      winRate: 0,
      netPnl: 0,
      grossProfit: 0,
      grossLoss: 0,
      totalLots: 0,
      sharePct: 0,
    };
    curInst.trades++;
    curInst.netPnl += pnl;
    curInst.totalLots += Number(t.lots || 0);
    if (isWin) {
      curInst.wins++;
      curInst.grossProfit += pnl;
    } else if (isLoss) {
      curInst.losses++;
      curInst.grossLoss += Math.abs(pnl);
    }
    instrumentMap.set(sym, curInst);

    // Exit breakdown
    const exitKey = normalizeExitReason(t.closeReason);
    const curExit = exitMap.get(exitKey)!;
    curExit.count++;
    curExit.netPnl += pnl;

    // Lot sizing
    const lot = Number(t.lots || 0);
    if (Number.isFinite(lot) && lot > 0) {
      lotsArr.push(lot);
      totalVolume += lot;
      const lotKey = lot.toFixed(2);
      const curLot = lotMap.get(lotKey) || {
        lotSize: lot,
        label: `${lot.toFixed(2)}`,
        trades: 0,
        wins: 0,
        losses: 0,
        winRate: 0,
        netPnl: 0,
        avgPnl: 0,
      };
      curLot.trades++;
      curLot.netPnl += pnl;
      if (isWin) curLot.wins++;
      else if (isLoss) curLot.losses++;
      lotMap.set(lotKey, curLot);
    }

    // Hold duration
    const dur = getTradeDurationSeconds(t);
    if (dur >= 0 && t.openTime && t.closeTime) {
      durations.push(dur);
      if (isWin) winDurations.push(dur);
      else if (isLoss) lossDurations.push(dur);
      const bIdx = bucketDefs.findIndex((b) => dur >= b.min && dur < b.max);
      if (bIdx >= 0) {
        bucketStats[bIdx].count++;
        bucketStats[bIdx].netPnl += pnl;
      }
    }
  }

  const totalTrades = sorted.length;
  const winRate = totalTrades > 0 ? (wins / totalTrades) * 100 : 0;
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0;
  const expectancy = totalTrades > 0 ? netPnl / totalTrades : 0;
  const avgWin = wins > 0 ? grossProfit / wins : 0;
  const avgLoss = losses > 0 ? -(grossLoss / losses) : 0;

  // Daily / Weekly / Monthly series & Best/Worst days
  const sortedDays = Object.values(dailyMap).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  let bestDay: { dateKey: string; pnl: number } | null = null;
  let worstDay: { dateKey: string; pnl: number } | null = null;
  let greenDays = 0;
  let redDays = 0;
  let flatDays = 0;

  let cum = 0;
  const dailySeries: EquityPoint[] = [];
  const equityCurve: EquityPoint[] = [];

  for (const d of sortedDays) {
    cum += d.netPnl;
    dailySeries.push({
      label: d.dateKey.slice(5),
      dateKey: d.dateKey,
      pnl: d.netPnl,
      cumulative: cum,
      trades: d.trades,
    });
    equityCurve.push({
      label: d.dateKey.slice(5),
      dateKey: d.dateKey,
      pnl: d.netPnl,
      cumulative: cum,
      trades: d.trades,
    });

    if (d.netPnl > 0.005) greenDays++;
    else if (d.netPnl < -0.005) redDays++;
    else flatDays++;

    if (!bestDay || d.netPnl > bestDay.pnl) bestDay = { dateKey: d.dateKey, pnl: d.netPnl };
    if (!worstDay || d.netPnl < worstDay.pnl) worstDay = { dateKey: d.dateKey, pnl: d.netPnl };
  }

  // Weekly series (ISO week start Monday)
  const weeklyMap = new Map<string, { pnl: number; trades: number }>();
  for (const d of sortedDays) {
    const dt = new Date(`${d.dateKey}T12:00:00Z`);
    const day = dt.getUTCDay();
    const diff = day === 0 ? -6 : 1 - day;
    dt.setUTCDate(dt.getUTCDate() + diff);
    const wkKey = dt.toISOString().slice(0, 10);
    const cur = weeklyMap.get(wkKey) || { pnl: 0, trades: 0 };
    cur.pnl += d.netPnl;
    cur.trades += d.trades;
    weeklyMap.set(wkKey, cur);
  }
  let wkCum = 0;
  const weeklySeries: EquityPoint[] = Array.from(weeklyMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([k, v]) => {
      wkCum += v.pnl;
      return { label: k.slice(5), dateKey: k, pnl: v.pnl, cumulative: wkCum, trades: v.trades };
    });

  // Monthly series
  const monthlyMap = new Map<string, { pnl: number; trades: number }>();
  for (const d of sortedDays) {
    const mKey = d.dateKey.slice(0, 7);
    const cur = monthlyMap.get(mKey) || { pnl: 0, trades: 0 };
    cur.pnl += d.netPnl;
    cur.trades += d.trades;
    monthlyMap.set(mKey, cur);
  }
  let mCum = 0;
  const monthlySeries: EquityPoint[] = Array.from(monthlyMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([k, v]) => {
      mCum += v.pnl;
      return { label: k, dateKey: k, pnl: v.pnl, cumulative: mCum, trades: v.trades };
    });

  const activeDays = sortedDays.length;
  const dayWinRate = activeDays > 0 ? (greenDays / activeDays) * 100 : 0;

  // Instruments sorted by abs(netPnl)
  const totalAbsPnl = Array.from(instrumentMap.values()).reduce((acc, i) => acc + Math.abs(i.netPnl), 0);
  const instruments = Array.from(instrumentMap.values())
    .map((inst) => ({
      ...inst,
      winRate: inst.trades > 0 ? (inst.wins / inst.trades) * 100 : 0,
      sharePct: totalAbsPnl > 0 ? (Math.abs(inst.netPnl) / totalAbsPnl) * 100 : 0,
    }))
    .sort((a, b) => Math.abs(b.netPnl) - Math.abs(a.netPnl));

  // Exits
  const exitLabels: Record<ExitStat['key'], { label: string; badge: string }> = {
    tp: { label: 'Take Profit', badge: 'TP' },
    sl: { label: 'Stop Loss', badge: 'SL' },
    user: { label: 'Manual / Client', badge: 'USER' },
    so: { label: 'Margin Stop Out', badge: 'STOP OUT' },
    unknown: { label: 'Other / Unknown', badge: 'OTHER' },
  };
  const exits: ExitStat[] = Array.from(exitMap.entries())
    .filter(([, v]) => v.count > 0)
    .map(([key, v]) => ({
      key,
      label: exitLabels[key].label,
      badge: exitLabels[key].badge,
      count: v.count,
      netPnl: v.netPnl,
      pct: totalTrades > 0 ? (v.count / totalTrades) * 100 : 0,
    }))
    .sort((a, b) => b.count - a.count);

  // Hold durations
  const sortedDur = [...durations].sort((a, b) => a - b);
  const avgSeconds = durations.length > 0 ? durations.reduce((a, b) => a + b, 0) / durations.length : 0;
  const medianSeconds =
    sortedDur.length > 0
      ? sortedDur.length % 2 === 1
        ? sortedDur[Math.floor(sortedDur.length / 2)]
        : (sortedDur[sortedDur.length / 2 - 1] + sortedDur[sortedDur.length / 2]) / 2
      : 0;
  const shortestSeconds = sortedDur.length > 0 ? sortedDur[0] : 0;
  const longestSeconds = sortedDur.length > 0 ? sortedDur[sortedDur.length - 1] : 0;
  const winAvgSeconds =
    winDurations.length > 0 ? winDurations.reduce((a, b) => a + b, 0) / winDurations.length : 0;
  const lossAvgSeconds =
    lossDurations.length > 0 ? lossDurations.reduce((a, b) => a + b, 0) / lossDurations.length : 0;
  const ratio = winAvgSeconds > 0 ? lossAvgSeconds / winAvgSeconds : 0;

  // Lot stats
  const sortedLots = [...lotsArr].sort((a, b) => a - b);
  const avgLot = lotsArr.length > 0 ? totalVolume / lotsArr.length : 0;
  const medianLot =
    sortedLots.length > 0
      ? sortedLots.length % 2 === 1
        ? sortedLots[Math.floor(sortedLots.length / 2)]
        : (sortedLots[sortedLots.length / 2 - 1] + sortedLots[sortedLots.length / 2]) / 2
      : 0;
  const smallestLot = sortedLots.length > 0 ? sortedLots[0] : 0;
  const largestLot = sortedLots.length > 0 ? sortedLots[sortedLots.length - 1] : 0;
  const byLot = Array.from(lotMap.values())
    .map((l) => ({
      ...l,
      winRate: l.trades > 0 ? (l.wins / l.trades) * 100 : 0,
      avgPnl: l.trades > 0 ? l.netPnl / l.trades : 0,
    }))
    .sort((a, b) => a.lotSize - b.lotSize);

  return {
    totalTrades,
    wins,
    losses,
    breakEven,
    winRate,
    netPnl,
    grossProfit,
    grossLoss,
    profitFactor,
    expectancy,
    avgWin,
    avgLoss,
    largestWin,
    largestWinSymbol,
    largestLoss,
    largestLossSymbol,
    maxDrawdown,
    bestDay,
    worstDay,
    activeDays,
    greenDays,
    redDays,
    flatDays,
    dayWinRate,
    dailyMap,
    equityCurve,
    dailySeries,
    weeklySeries,
    monthlySeries,
    weekdayBuckets,
    instruments,
    exits,
    holdTime: {
      avgSeconds,
      medianSeconds,
      shortestSeconds,
      longestSeconds,
      winAvgSeconds,
      lossAvgSeconds,
      winCount: winDurations.length,
      lossCount: lossDurations.length,
      ratio,
      buckets: bucketStats,
    },
    lotStats: {
      avgLot,
      medianLot,
      smallestLot,
      largestLot,
      totalVolume,
      byLot,
    },
  };
}
