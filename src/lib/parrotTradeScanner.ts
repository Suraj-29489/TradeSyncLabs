import { computeMetrics, filterTrades, getTradeNetPnl, isRealTrade } from '@/lib/analytics';
import type {
  CurrencyCode,
  DateRangeFilter,
  DayJournalEntry,
  Trade,
  TradeMetrics,
  TradingAccount,
  ViewName,
} from '@/types/trade';

export interface AccountCollisionPair {
  accountA: string;
  accountB: string;
  ticketMatches: number;
  fingerprintMatches: number;
  overlappingPnl: number;
}

export interface CollisionSample {
  matchType: 'same_ticket' | 'same_execution';
  ticket?: string;
  symbol: string;
  side: string;
  lots: number;
  closeTime: string;
  profit: number;
  accountA: string;
  accountB: string;
}

export interface CollisionReport {
  hasCollisions: boolean;
  totalCollidingTrades: number;
  pairSummaries: AccountCollisionPair[];
  sampleCollisions: CollisionSample[];
  note: string;
}

function normalizeTicket(t: Trade): string {
  return String(t.ticket || '')
    .trim()
    .toLowerCase();
}

function executionKey(t: Trade): string {
  const sym = String(t.symbol || '').trim().toUpperCase();
  const side = String(t.type || '').trim().toLowerCase();
  const lots = Number(t.lots || 0).toFixed(2);
  const closeSec = t.closeTime ? Math.floor(new Date(t.closeTime).getTime() / 1000) : 0;
  const pnl = getTradeNetPnl(t).toFixed(2);
  return `${sym}|${side}|${lots}|${closeSec}|${pnl}`;
}

export function scanAccountCollisions(
  trades: Trade[],
  accounts: TradingAccount[]
): CollisionReport {
  const realTrades = trades.filter(isRealTrade);
  const accountNameById = new Map(accounts.map((a) => [a.id, `${a.name} (${a.broker})`]));

  // Group trades by accountId
  const byAccount = new Map<string, Trade[]>();
  for (const t of realTrades) {
    const accId = t.accountId || 'unassigned';
    const list = byAccount.get(accId);
    if (list) list.push(t);
    else byAccount.set(accId, [t]);
  }

  const accIds = Array.from(byAccount.keys());
  const pairSummaries: AccountCollisionPair[] = [];
  const sampleCollisions: CollisionSample[] = [];
  let totalCollidingTrades = 0;

  for (let i = 0; i < accIds.length; i++) {
    for (let j = i + 1; j < accIds.length; j++) {
      const idA = accIds[i];
      const idB = accIds[j];
      const listA = byAccount.get(idA) || [];
      const listB = byAccount.get(idB) || [];
      const nameA = accountNameById.get(idA) || idA;
      const nameB = accountNameById.get(idB) || idB;

      const ticketMapB = new Map<string, Trade>();
      const execMapB = new Map<string, Trade>();
      for (const tb of listB) {
        const tk = normalizeTicket(tb);
        if (tk) ticketMapB.set(tk, tb);
        execMapB.set(executionKey(tb), tb);
      }

      let ticketMatches = 0;
      let fingerprintMatches = 0;
      let overlappingPnl = 0;

      for (const ta of listA) {
        const tk = normalizeTicket(ta);
        const ticketHit = tk ? ticketMapB.get(tk) : undefined;
        const execHit = execMapB.get(executionKey(ta));

        if (ticketHit || execHit) {
          const pnl = getTradeNetPnl(ta);
          overlappingPnl += pnl;
          totalCollidingTrades += 1;
          if (ticketHit) ticketMatches += 1;
          else fingerprintMatches += 1;

          if (sampleCollisions.length < 15) {
            sampleCollisions.push({
              matchType: ticketHit ? 'same_ticket' : 'same_execution',
              ticket: ta.ticket || (ticketHit || execHit)?.ticket,
              symbol: ta.symbol,
              side: ta.type,
              lots: ta.lots,
              closeTime: (ta.closeTime || ta.openTime || '').slice(0, 19),
              profit: Number(pnl.toFixed(2)),
              accountA: nameA,
              accountB: nameB,
            });
          }
        }
      }

      if (ticketMatches > 0 || fingerprintMatches > 0) {
        pairSummaries.push({
          accountA: nameA,
          accountB: nameB,
          ticketMatches,
          fingerprintMatches,
          overlappingPnl: Number(overlappingPnl.toFixed(2)),
        });
      }
    }
  }

  return {
    hasCollisions: pairSummaries.length > 0,
    totalCollidingTrades,
    pairSummaries,
    sampleCollisions,
    note:
      pairSummaries.length > 0
        ? 'Combined All Accounts view automatically deduplicates these overlapping trades when calculating combined totals, while each individual account keeps its own records.'
        : 'No duplicate tickets or identical trade executions were found across different accounts.',
  };
}

function summarizeTrade(t: Trade, accountNameById: Map<string, string>) {
  return {
    id: t.id,
    ticket: t.ticket || undefined,
    account: accountNameById.get(t.accountId || '') || t.accountId || 'Unassigned',
    symbol: t.symbol,
    side: t.type,
    lots: t.lots,
    pnl: Number(getTradeNetPnl(t).toFixed(2)),
    openTime: (t.openTime || '').slice(0, 16),
    closeTime: (t.closeTime || '').slice(0, 16),
    exit: t.closeReason || 'user',
    notes: t.notes || undefined,
  };
}

function extractQueryMatchedTrades(
  trades: Trade[],
  accounts: TradingAccount[],
  accountNameById: Map<string, string>,
  userQuery: string
) {
  const realTrades = trades.filter(isRealTrade);
  const q = userQuery.toLowerCase().trim();
  if (!q || realTrades.length === 0) return [];

  // Match account mentions
  const matchedAccountIds = new Set<string>();
  for (const acc of accounts) {
    const tokens = `${acc.name} ${acc.broker}`.toLowerCase().split(/\s+/).filter((w) => w.length >= 3);
    if (tokens.some((tok) => q.includes(tok))) {
      matchedAccountIds.add(acc.id);
    }
  }

  // Match symbol mentions
  const allSymbols = Array.from(new Set(realTrades.map((t) => String(t.symbol || '').toUpperCase()).filter(Boolean)));
  const matchedSymbols = new Set(
    allSymbols.filter((sym) => {
      const base = sym.replace(/c$/i, '').toLowerCase();
      return q.includes(sym.toLowerCase()) || (base.length >= 3 && q.includes(base));
    })
  );

  // Match explicit YYYY-MM-DD or YYYY-MM dates or ticket numbers
  const dateMatches = q.match(/\b\d{4}-\d{2}(?:-\d{2})?\b/g) || [];
  const ticketMatches = q.match(/\b\d{4,10}\b/g) || [];

  let pool = realTrades;
  if (matchedAccountIds.size > 0) {
    pool = pool.filter((t) => matchedAccountIds.has(t.accountId || ''));
  }
  if (matchedSymbols.size > 0) {
    pool = pool.filter((t) => matchedSymbols.has(String(t.symbol || '').toUpperCase()));
  }
  if (dateMatches.length > 0) {
    pool = pool.filter((t) => dateMatches.some((d) => (t.closeTime || t.openTime || '').startsWith(d)));
  }
  if (ticketMatches.length > 0) {
    const ticketHit = pool.filter((t) => ticketMatches.some((tk) => String(t.ticket || '').includes(tk)));
    if (ticketHit.length > 0) pool = ticketHit;
  }

  // Sort by user intent
  const sorted = [...pool];
  if (/(worst|biggest loss|lost most|lose|losing|bad trade|red|loss)/.test(q)) {
    sorted.sort((a, b) => getTradeNetPnl(a) - getTradeNetPnl(b));
  } else if (/(best|biggest win|top win|profit|green|won)/.test(q)) {
    sorted.sort((a, b) => getTradeNetPnl(b) - getTradeNetPnl(a));
  } else if (/(lot|size|volume|big|heavy)/.test(q)) {
    sorted.sort((a, b) => (b.lots || 0) - (a.lots || 0));
  } else {
    sorted.sort(
      (a, b) =>
        new Date(b.closeTime || b.openTime || 0).getTime() -
        new Date(a.closeTime || a.openTime || 0).getTime()
    );
  }

  return sorted.slice(0, 30).map((t) => summarizeTrade(t, accountNameById));
}

export interface BuildParrotContextInput {
  trades: Trade[];
  filteredTrades: Trade[];
  metrics: TradeMetrics;
  accounts: TradingAccount[];
  currency: CurrencyCode;
  selectedAccountIds: string[];
  dateRange: DateRangeFilter;
  activeView: ViewName;
  startingCapital: number | null;
  dayJournals: Record<string, DayJournalEntry>;
  userQuery?: string;
}

export function buildParrotScanContext(input: BuildParrotContextInput) {
  const {
    trades,
    filteredTrades,
    metrics,
    accounts,
    currency,
    selectedAccountIds,
    dateRange,
    activeView,
    startingCapital,
    dayJournals,
    userQuery = '',
  } = input;

  const accountNameById = new Map(accounts.map((a) => [a.id, `${a.name} (${a.broker})`]));

  // Per-account full breakdown (always scanned across all uploaded trades)
  const accountBreakdown = [
    { id: 'all', name: 'All Accounts (Deduplicated Combined)', broker: 'combined', currency, startingBalance: startingCapital || 0 },
    ...accounts,
  ].map((acc) => {
    const subset = filterTrades(trades, acc.id, dateRange);
    const m = computeMetrics(subset);
    return {
      id: acc.id,
      account: acc.id === 'all' ? acc.name : `${acc.name} (${acc.broker})`,
      currency: acc.currency,
      startingBalance: acc.startingBalance,
      trades: m.totalTrades,
      wins: m.wins,
      losses: m.losses,
      netPnl: Number(m.netPnl.toFixed(2)),
      winRatePct: Number(m.winRate.toFixed(1)),
      profitFactor: Number.isFinite(m.profitFactor) ? Number(m.profitFactor.toFixed(2)) : 'inf',
      maxDrawdown: Number(m.maxDrawdown.toFixed(2)),
      topSymbols: m.instruments.slice(0, 4).map((i) => ({
        symbol: i.symbol,
        trades: i.trades,
        netPnl: Number(i.netPnl.toFixed(2)),
        winRatePct: Number(i.winRate.toFixed(1)),
      })),
    };
  });

  // Collision / duplicate scan across accounts
  const collisionReport = scanAccountCollisions(trades, accounts);

  // Monthly breakdown
  const monthlyMap = new Map<string, { trades: number; wins: number; netPnl: number }>();
  for (const t of filteredTrades) {
    const month = (t.closeTime || t.openTime || '').slice(0, 7) || 'unknown';
    const pnl = getTradeNetPnl(t);
    const cur = monthlyMap.get(month) || { trades: 0, wins: 0, netPnl: 0 };
    cur.trades += 1;
    if (pnl > 0) cur.wins += 1;
    cur.netPnl += pnl;
    monthlyMap.set(month, cur);
  }
  const monthlyBreakdown = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-12)
    .map(([month, s]) => ({
      month,
      trades: s.trades,
      winRatePct: s.trades > 0 ? Number(((s.wins / s.trades) * 100).toFixed(1)) : 0,
      netPnl: Number(s.netPnl.toFixed(2)),
    }));

  const recentTrades = [...filteredTrades]
    .sort(
      (a, b) =>
        new Date(b.closeTime || b.openTime || 0).getTime() -
        new Date(a.closeTime || a.openTime || 0).getTime()
    )
    .slice(0, 20)
    .map((t) => summarizeTrade(t, accountNameById));

  const queryMatchedTrades = extractQueryMatchedTrades(trades, accounts, accountNameById, userQuery);

  const recentJournalNotes = Object.values(dayJournals)
    .slice(-8)
    .map((j) => ({ dateKey: j.dateKey, mood: j.mood, notes: j.notes?.slice(0, 140) }));

  return {
    totalStoredTradesRaw: trades.filter(isRealTrade).length,
    currency,
    activeView,
    activeFilters: {
      selectedAccountIds: selectedAccountIds.length === 0 ? ['all'] : selectedAccountIds,
      dateRange: dateRange.mode,
    },
    startingCapital,
    currentMetrics: {
      totalTrades: metrics.totalTrades,
      wins: metrics.wins,
      losses: metrics.losses,
      winRatePct: Number(metrics.winRate.toFixed(1)),
      netPnl: Number(metrics.netPnl.toFixed(2)),
      grossProfit: Number(metrics.grossProfit.toFixed(2)),
      grossLoss: Number(metrics.grossLoss.toFixed(2)),
      profitFactor: Number.isFinite(metrics.profitFactor) ? Number(metrics.profitFactor.toFixed(2)) : 'inf',
      expectancy: Number(metrics.expectancy.toFixed(2)),
      avgWin: Number(metrics.avgWin.toFixed(2)),
      avgLoss: Number(metrics.avgLoss.toFixed(2)),
      largestWin: Number(metrics.largestWin.toFixed(2)),
      largestWinSymbol: metrics.largestWinSymbol,
      largestLoss: Number(metrics.largestLoss.toFixed(2)),
      largestLossSymbol: metrics.largestLossSymbol,
      maxDrawdown: Number(metrics.maxDrawdown.toFixed(2)),
      activeDays: metrics.activeDays,
      greenDays: metrics.greenDays,
      redDays: metrics.redDays,
      dayWinRatePct: Number(metrics.dayWinRate.toFixed(1)),
      bestDay: metrics.bestDay,
      worstDay: metrics.worstDay,
    },
    accountBreakdown,
    collisionReport,
    monthlyBreakdown,
    topInstruments: metrics.instruments.slice(0, 12),
    exitBreakdown: metrics.exitBreakdown,
    recentTrades,
    queryMatchedTrades,
    recentJournalNotes,
  };
}
