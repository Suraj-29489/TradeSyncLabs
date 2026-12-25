'use client';

import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Check, ChevronLeft, ChevronRight, Edit3 } from 'lucide-react';
import { getTradeNetPnl } from '@/lib/analytics';
import { formatCurrency, formatDateShort, getCurrencySymbol } from '@/lib/utils';
import { useTradeStore } from '@/store/useTradeStore';
import type { EquityChartMode } from '@/types/trade';

export function DashboardView() {
  const metrics = useTradeStore((s) => s.metrics);
  const trades = useTradeStore((s) => s.trades);
  const filteredTrades = useTradeStore((s) => s.filteredTrades);
  const accounts = useTradeStore((s) => s.accounts);
  const selectedAccountIds = useTradeStore((s) => s.selectedAccountIds);
  const toggleAccountFilter = useTradeStore((s) => s.toggleAccountFilter);
  const setSelectedAccountIds = useTradeStore((s) => s.setSelectedAccountIds);
  const currency = useTradeStore((s) => s.currency);
  const startingCapital = useTradeStore((s) => s.startingCapital);
  const setStartingCapital = useTradeStore((s) => s.setStartingCapital);
  const setSelectedJournalDate = useTradeStore((s) => s.setSelectedJournalDate);
  const dayJournals = useTradeStore((s) => s.dayJournals);
  const showToast = useTradeStore((s) => s.showToast);

  const [chartMode, setChartMode] = useState<EquityChartMode>('cumulative');
  const [editingCapital, setEditingCapital] = useState(false);
  const [capitalInput, setCapitalInput] = useState(startingCapital ? String(startingCapital) : '');
  const [calUnit, setCalUnit] = useState<'currency' | 'percent'>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('tradefourge_calendar_display_mode');
        if (saved === 'percent' || saved === 'currency') return saved;
      } catch {}
    }
    return 'currency';
  });

  const handleSetCalUnit = (unit: 'currency' | 'percent') => {
    setCalUnit(unit);
    try {
      localStorage.setItem('tradefourge_calendar_display_mode', unit);
    } catch {}
    if (unit === 'percent' && (!startingCapital || startingCapital <= 0)) {
      showToast('Set Starting Capital in the Net Return Tool or Settings to show calendar % returns', 'info');
    }
  };

  // Default calendar month to most recent trade month or current month
  const defaultMonth = useMemo(() => {
    const keys = Object.keys(metrics.dailyMap).sort();
    if (keys.length > 0) {
      const last = keys[keys.length - 1];
      return new Date(`${last.slice(0, 7)}-01T12:00:00Z`);
    }
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  }, [metrics.dailyMap]);

  const [calMonth, setCalMonth] = useState<Date | null>(null);
  const activeCalMonth = calMonth || defaultMonth;

  const equityData = useMemo(() => {
    if (chartMode === 'daily') return metrics.dailySeries;
    if (chartMode === 'weekly') return metrics.weeklySeries;
    if (chartMode === 'monthly') return metrics.monthlySeries;
    return metrics.equityCurve;
  }, [chartMode, metrics]);

  const zeroOffset = useMemo(() => {
    if (equityData.length === 0) return 1;
    const key = chartMode === 'cumulative' ? 'cumulative' : 'pnl';
    let dataMax = -Infinity;
    let dataMin = Infinity;
    for (const item of equityData) {
      const val = Number((item as unknown as Record<string, unknown>)[key] ?? 0);
      if (val > dataMax) dataMax = val;
      if (val < dataMin) dataMin = val;
    }
    if (dataMax <= 0) return 0;
    if (dataMin >= 0) return 1;
    return dataMax / (dataMax - dataMin);
  }, [equityData, chartMode]);

  const tradeDonutData = useMemo(
    () => [
      { name: 'Winners', value: metrics.wins, color: 'var(--profit)' },
      { name: 'Break-even', value: metrics.breakEven, color: 'var(--text-dim)' },
      { name: 'Losers', value: metrics.losses, color: 'var(--loss)' },
    ],
    [metrics.wins, metrics.breakEven, metrics.losses]
  );

  const dayDonutData = useMemo(
    () => [
      { name: 'Green Days', value: metrics.greenDays, color: 'var(--profit)' },
      { name: 'Flat Days', value: metrics.flatDays, color: 'var(--text-dim)' },
      { name: 'Red Days', value: metrics.redDays, color: 'var(--loss)' },
    ],
    [metrics.greenDays, metrics.flatDays, metrics.redDays]
  );

  const roiPct =
    startingCapital && startingCapital > 0 ? (metrics.netPnl / startingCapital) * 100 : null;
  const endEquity =
    startingCapital && startingCapital > 0 ? startingCapital + metrics.netPnl : null;

  const recentTrades = useMemo(
    () =>
      [...filteredTrades]
        .sort(
          (a, b) =>
            new Date(b.closeTime || b.openTime || 0).getTime() -
            new Date(a.closeTime || a.openTime || 0).getTime()
        )
        .slice(0, 8),
    [filteredTrades]
  );

  // Build calendar cells for activeCalMonth
  const calendarGrid = useMemo(() => {
    const year = activeCalMonth.getUTCFullYear();
    const month = activeCalMonth.getUTCMonth();
    const firstDay = new Date(Date.UTC(year, month, 1));
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const startOffset = (firstDay.getUTCDay() + 6) % 7; // Mon=0..Sun=6

    const cells: Array<{
      dateKey: string;
      dayNum: number;
      inMonth: boolean;
      pnl: number;
      trades: number;
    }> = [];

    for (let i = 0; i < startOffset; i++) {
      cells.push({ dateKey: `pad-${i}`, dayNum: 0, inMonth: false, pnl: 0, trades: 0 });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(month + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      const key = `${year}-${mm}-${dd}`;
      const info = metrics.dailyMap[key];
      cells.push({
        dateKey: key,
        dayNum: d,
        inMonth: true,
        pnl: info?.netPnl || 0,
        trades: info?.trades || 0,
      });
    }
    return cells;
  }, [activeCalMonth, metrics.dailyMap]);

  const monthLabel = activeCalMonth.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

  const monthSummary = useMemo(() => {
    let netPnl = 0;
    let tradingDays = 0;
    let totalTrades = 0;
    for (const cell of calendarGrid) {
      if (!cell.inMonth || cell.trades <= 0) continue;
      netPnl += cell.pnl;
      tradingDays += 1;
      totalTrades += cell.trades;
    }
    const pct =
      startingCapital && startingCapital > 0 ? (netPnl / startingCapital) * 100 : null;
    return { netPnl, tradingDays, totalTrades, pct };
  }, [calendarGrid, startingCapital]);

  const sym = getCurrencySymbol(currency);

  const handleSaveCapital = () => {
    const parsed = parseFloat(capitalInput);
    if (Number.isFinite(parsed) && parsed > 0) {
      setStartingCapital(parsed);
    }
    setEditingCapital(false);
  };

  return (
    <div className="space-y-4">
      {/* Multi-Account Select Pill Bar */}
      {accounts.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] px-3.5 py-2.5">
          <span className="mr-1 font-mono-num text-[10px] font-bold tracking-wider text-[var(--text-dim)] uppercase">
            Accounts:
          </span>
          <button
            type="button"
            onClick={() => setSelectedAccountIds([])}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
              selectedAccountIds.length === 0
                ? 'border-[var(--accent-primary)] bg-[var(--bg-nav-selected)] text-[var(--text-main)]'
                : 'border-[var(--border-color)] bg-[var(--bg-lowest)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-main)]'
            }`}
          >
            {selectedAccountIds.length === 0 && <Check className="h-3 w-3 text-[var(--accent-primary)]" />}
            <span>All Accounts</span>
            <span className="font-mono-num text-[10px] text-[var(--text-dim)]">{trades.length}</span>
          </button>

          {accounts.map((acc) => {
            const isSelected = selectedAccountIds.length === 0 || selectedAccountIds.includes(acc.id);
            const accCount = trades.filter((t) => (t.accountId || 'exness_standard') === acc.id).length;
            return (
              <button
                key={acc.id}
                type="button"
                onClick={() => toggleAccountFilter(acc.id)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  isSelected
                    ? 'border-[var(--accent-primary)] bg-[var(--bg-nav-selected)] text-[var(--text-main)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-lowest)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-main)]'
                }`}
              >
                {isSelected && <Check className="h-3 w-3 text-[var(--accent-primary)]" />}
                <span>{acc.name}</span>
                <span className="font-mono-num text-[10px] text-[var(--text-dim)]">{accCount}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Row 1: 4 Hero KPI Cards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: 'TOTAL NET P&L',
            tag: `${metrics.totalTrades} TRADES`,
            value: formatCurrency(metrics.netPnl, currency),
            valClass: metrics.netPnl >= 0 ? 'text-[var(--profit)]' : 'text-[var(--loss)]',
            accentBorder: true,
            footer: (
              <div className="flex items-center gap-2 text-[11px] font-semibold">
                <span className="rounded bg-[var(--profit-bg)] px-2 py-0.5 font-mono-num text-[var(--profit)]">
                  {metrics.wins} Wins
                </span>
                <span className="rounded bg-[var(--loss-bg)] px-2 py-0.5 font-mono-num text-[var(--loss)]">
                  {metrics.losses} Losses
                </span>
              </div>
            ),
          },
          {
            label: 'PROFIT FACTOR',
            tag: metrics.profitFactor >= 1 ? 'POSITIVE' : 'SUB-1.0',
            value: Number.isFinite(metrics.profitFactor) ? metrics.profitFactor.toFixed(2) : '∞',
            valClass:
              metrics.profitFactor >= 1 ? 'text-[var(--profit)]' : 'text-[var(--loss)]',
            footer: (
              <div className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
                <span>
                  GP <strong className="font-mono-num text-[var(--profit)]">{formatCurrency(metrics.grossProfit, currency, { signed: false })}</strong>
                </span>
                <span>
                  GL <strong className="font-mono-num text-[var(--loss)]">{formatCurrency(metrics.grossLoss, currency, { signed: false })}</strong>
                </span>
              </div>
            ),
          },
          {
            label: 'TRADE WIN %',
            tag: 'WIN RATE',
            value: `${metrics.winRate.toFixed(1)}%`,
            valClass: 'text-[var(--text-main)]',
            footer: (
              <div className="flex items-center gap-1.5 font-mono-num text-[11px] font-semibold">
                <span className="rounded bg-[var(--profit-bg)] px-2 py-0.5 text-[var(--profit)]">
                  {metrics.wins} W
                </span>
                <span className="rounded border border-[var(--border-color)] px-2 py-0.5 text-[var(--text-muted)]">
                  {metrics.breakEven} BE
                </span>
                <span className="rounded bg-[var(--loss-bg)] px-2 py-0.5 text-[var(--loss)]">
                  {metrics.losses} L
                </span>
              </div>
            ),
          },
          {
            label: 'EXPECTANCY / TRADE',
            tag: 'AVG / TRADE',
            value: formatCurrency(metrics.expectancy, currency),
            valClass: metrics.expectancy >= 0 ? 'text-[var(--profit)]' : 'text-[var(--loss)]',
            footer: (
              <span className="text-xs text-[var(--text-muted)]">
                Average return per closed execution
              </span>
            ),
          },
        ].map((card, i) => (
          <motion.div
            key={card.label}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: i * 0.04 }}
            className={`flex flex-col justify-between rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4.5 shadow-sm transition-colors hover:border-[var(--border-strong)] ${
              card.accentBorder ? 'border-l-2 border-l-[var(--accent-primary)]' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-[11px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
                {card.label}
              </span>
              <span className="rounded border border-[var(--border-color)] bg-[var(--bg-lowest)] px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-[var(--text-dim)]">
                {card.tag}
              </span>
            </div>
            <div className={`my-2.5 font-mono-num text-2xl font-bold tracking-tight ${card.valClass}`}>
              {card.value}
            </div>
            <div>{card.footer}</div>
          </motion.div>
        ))}
      </div>

      {/* Row 2: 2/3 Equity Performance Curve + 1/3 Stacked Donuts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="flex flex-col rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-color)] px-5 py-3.5">
            <div>
              <h2 className="font-display text-xs font-bold tracking-wider text-[var(--text-main)] uppercase">
                Equity Performance Curve
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Realized cumulative &amp; periodic P&amp;L trajectory
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-lowest)] p-1">
              {(['cumulative', 'daily', 'weekly', 'monthly'] as EquityChartMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setChartMode(m)}
                  className={`relative cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold capitalize transition-colors ${
                    chartMode === m
                      ? 'text-[var(--text-main)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                  }`}
                >
                  {chartMode === m && (
                    <motion.span
                      layoutId="equityChartTab"
                      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                      className="absolute inset-0 rounded-md bg-[var(--bg-elevated)]"
                    />
                  )}
                  <span className="relative z-10">{m}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="h-[340px] flex-1 p-4">
            {equityData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[var(--text-dim)]">
                Import trades to visualize your equity curve.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={equityData}>
                  <defs>
                    <linearGradient id="eqStrokeGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset={0} stopColor="var(--profit)" />
                      <stop offset={zeroOffset} stopColor="var(--profit)" />
                      <stop offset={zeroOffset} stopColor="var(--loss)" />
                      <stop offset={1} stopColor="var(--loss)" />
                    </linearGradient>
                    <linearGradient id="eqFillGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset={0} stopColor="var(--profit)" stopOpacity={0.28} />
                      <stop offset={zeroOffset} stopColor="var(--profit)" stopOpacity={0.04} />
                      <stop offset={zeroOffset} stopColor="var(--loss)" stopOpacity={0.04} />
                      <stop offset={1} stopColor="var(--loss)" stopOpacity={0.28} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: 'var(--chart-tick)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: 'var(--chart-tick)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${sym}${v}`}
                  />
                  <Tooltip
                    cursor={{ stroke: 'var(--border-strong)', strokeWidth: 1, strokeDasharray: '3 3' }}
                    contentStyle={{
                      backgroundColor: 'var(--bg-elevated)',
                      border: '1px solid var(--border-strong)',
                      borderRadius: '10px',
                      fontSize: '12px',
                      color: 'var(--text-main)',
                      boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
                    }}
                    itemStyle={{ color: 'var(--text-main)' }}
                    labelStyle={{ color: 'var(--text-muted)', fontWeight: 600, marginBottom: '2px' }}
                    formatter={(val: unknown) => [
                      formatCurrency(Number(val), currency),
                      chartMode === 'cumulative' ? 'Cumulative P&L' : 'Period P&L',
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey={chartMode === 'cumulative' ? 'cumulative' : 'pnl'}
                    baseValue={0}
                    stroke="url(#eqStrokeGrad)"
                    strokeWidth={2}
                    fill="url(#eqFillGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Stacked Donuts */}
        <div className="flex flex-col gap-4">
          {[
            {
              title: 'WIN % BY TRADES',
              badge: `${metrics.totalTrades} Trades`,
              pct: `${metrics.winRate.toFixed(1)}%`,
              data: tradeDonutData,
              rows: [
                { label: 'Winners', val: metrics.wins, cls: 'text-[var(--profit)]' },
                { label: 'Break-even', val: metrics.breakEven, cls: 'text-[var(--text-muted)]' },
                { label: 'Losers', val: metrics.losses, cls: 'text-[var(--loss)]' },
              ],
            },
            {
              title: 'WINNING % BY DAYS',
              badge: `${metrics.activeDays} Days`,
              pct: `${metrics.dayWinRate.toFixed(1)}%`,
              data: dayDonutData,
              rows: [
                { label: 'Green Days', val: metrics.greenDays, cls: 'text-[var(--profit)]' },
                { label: 'Flat Days', val: metrics.flatDays, cls: 'text-[var(--text-muted)]' },
                { label: 'Red Days', val: metrics.redDays, cls: 'text-[var(--loss)]' },
              ],
            },
          ].map((donut) => (
            <div
              key={donut.title}
              className="flex flex-1 flex-col justify-between rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4"
            >
              <div className="flex items-center justify-between">
                <span className="font-display text-xs font-bold tracking-wider text-[var(--text-main)] uppercase">
                  {donut.title}
                </span>
                <span className="rounded-full border border-[var(--border-color)] px-2 py-0.5 font-mono-num text-[10px] text-[var(--text-muted)]">
                  {donut.badge}
                </span>
              </div>
              <div className="mt-2 flex items-center gap-4">
                <div className="relative h-24 w-24 shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={donut.data.some((d) => d.value > 0) ? donut.data : [{ name: 'Empty', value: 1, color: 'var(--border-color)' }]}
                        dataKey="value"
                        innerRadius={28}
                        outerRadius={40}
                        strokeWidth={0}
                      >
                        {(donut.data.some((d) => d.value > 0)
                          ? donut.data
                          : [{ name: 'Empty', value: 1, color: 'var(--border-color)' }]
                        ).map((entry, idx) => (
                          <Cell key={idx} fill={entry.color} />
                        ))}
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center font-mono-num text-xs font-bold text-[var(--text-main)]">
                    {donut.pct}
                  </div>
                </div>
                <div className="flex-1 space-y-1.5 text-xs">
                  {donut.rows.map((r) => (
                    <div key={r.label} className="flex items-center justify-between">
                      <span className="text-[var(--text-muted)]">{r.label}</span>
                      <span className={`font-mono-num font-bold ${r.cls}`}>{r.val}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Row 3: Unified Secondary Stats Strip */}
      <div className="overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)]">
        <div className="grid grid-cols-2 divide-x divide-y divide-[var(--border-color)] lg:grid-cols-4">
          <div className="p-4">
            <div className="text-[11px] font-bold text-[var(--text-dim)] uppercase">AVG WIN</div>
            <div className="mt-1 font-mono-num text-lg font-bold text-[var(--profit)]">
              {formatCurrency(metrics.avgWin, currency)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">{metrics.wins} winning trades</div>
          </div>
          <div className="p-4">
            <div className="text-[11px] font-bold text-[var(--text-dim)] uppercase">AVG LOSS</div>
            <div className="mt-1 font-mono-num text-lg font-bold text-[var(--loss)]">
              {formatCurrency(metrics.avgLoss, currency)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">{metrics.losses} losing trades</div>
          </div>
          <div className="p-4">
            <div className="text-[11px] font-bold text-[var(--text-dim)] uppercase">LARGEST WIN</div>
            <div className="mt-1 font-mono-num text-lg font-bold text-[var(--profit)]">
              {formatCurrency(metrics.largestWin, currency)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">{metrics.largestWinSymbol || '--'}</div>
          </div>
          <div className="p-4">
            <div className="text-[11px] font-bold text-[var(--text-dim)] uppercase">LARGEST LOSS</div>
            <div className="mt-1 font-mono-num text-lg font-bold text-[var(--loss)]">
              {formatCurrency(metrics.largestLoss, currency)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">{metrics.largestLossSymbol || '--'}</div>
          </div>
          <div className="p-4">
            <div className="text-[11px] font-bold text-[var(--text-dim)] uppercase">BEST SESSION DAY</div>
            <div className="mt-1 font-mono-num text-lg font-bold text-[var(--profit)]">
              {metrics.bestDay ? formatCurrency(metrics.bestDay.pnl, currency) : '--'}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              {metrics.bestDay ? formatDateShort(metrics.bestDay.dateKey) : 'No trades'}
            </div>
          </div>
          <div className="p-4">
            <div className="text-[11px] font-bold text-[var(--text-dim)] uppercase">WORST SESSION DAY</div>
            <div className="mt-1 font-mono-num text-lg font-bold text-[var(--loss)]">
              {metrics.worstDay ? formatCurrency(metrics.worstDay.pnl, currency) : '--'}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              {metrics.worstDay ? formatDateShort(metrics.worstDay.dateKey) : 'No trades'}
            </div>
          </div>
          <div className="p-4">
            <div className="text-[11px] font-bold text-[var(--text-dim)] uppercase">MAX DRAWDOWN</div>
            <div className="mt-1 font-mono-num text-lg font-bold text-[var(--loss)]">
              {formatCurrency(-metrics.maxDrawdown, currency)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">Realized equity decline</div>
          </div>
          <div className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[var(--text-dim)] uppercase">NET RETURN TOOL</span>
              <button
                type="button"
                onClick={() => {
                  setCapitalInput(startingCapital ? String(startingCapital) : '');
                  setEditingCapital(!editingCapital);
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded border border-[var(--border-color)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-muted)] hover:text-[var(--text-main)]"
              >
                <Edit3 className="h-2.5 w-2.5" /> Edit
              </button>
            </div>
            {editingCapital ? (
              <div className="mt-2 flex gap-1.5">
                <input
                  type="number"
                  value={capitalInput}
                  onChange={(e) => setCapitalInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSaveCapital()}
                  placeholder="Start balance"
                  className="w-full rounded border border-[var(--border-strong)] bg-[var(--bg-input)] px-2 py-1 font-mono-num text-xs text-[var(--text-main)] outline-none"
                />
                <button
                  type="button"
                  onClick={handleSaveCapital}
                  className="cursor-pointer rounded bg-[var(--accent-primary)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-on-primary)]"
                >
                  Apply
                </button>
              </div>
            ) : (
              <>
                <div
                  className={`mt-1 font-mono-num text-lg font-bold ${
                    roiPct === null
                      ? 'text-[var(--text-main)]'
                      : roiPct >= 0
                        ? 'text-[var(--profit)]'
                        : 'text-[var(--loss)]'
                  }`}
                >
                  {roiPct === null ? '--' : `${roiPct >= 0 ? '+' : ''}${roiPct.toFixed(2)}%`}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Start: {startingCapital ? formatCurrency(startingCapital, currency, { signed: false }) : 'Not set'} &bull; End:{' '}
                  {endEquity !== null ? formatCurrency(endEquity, currency, { signed: false }) : '--'}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Row 4: 50/50 Instrument & Exit Breakdown */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="font-display text-xs font-bold tracking-wider text-[var(--text-main)] uppercase">
                Profit Source by Instrument
              </h3>
              <p className="text-xs text-[var(--text-muted)]">P&amp;L attribution by symbol</p>
            </div>
            <span className="rounded-full border border-[var(--border-color)] px-2.5 py-0.5 font-mono-num text-[11px] text-[var(--text-muted)]">
              {metrics.instruments.length} pairs
            </span>
          </div>
          <div className="space-y-3">
            {metrics.instruments.slice(0, 6).map((inst) => (
              <div key={inst.symbol} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--text-main)]">{inst.symbol}</span>
                  <div className="flex items-center gap-3 font-mono-num">
                    <span className={inst.netPnl >= 0 ? 'font-bold text-[var(--profit)]' : 'font-bold text-[var(--loss)]'}>
                      {formatCurrency(inst.netPnl, currency)}
                    </span>
                    <span className="w-10 text-right text-[11px] text-[var(--text-dim)]">
                      {inst.sharePct.toFixed(0)}%
                    </span>
                  </div>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
                  <div
                    className={`h-full rounded-full ${inst.netPnl >= 0 ? 'bg-[var(--profit)]' : 'bg-[var(--loss)]'}`}
                    style={{ width: `${Math.min(100, inst.sharePct)}%` }}
                  />
                </div>
              </div>
            ))}
            {metrics.instruments.length === 0 && (
              <div className="py-6 text-center text-xs text-[var(--text-dim)]">No instrument data yet.</div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="font-display text-xs font-bold tracking-wider text-[var(--text-main)] uppercase">
                Execution Exit Breakdown
              </h3>
              <p className="text-xs text-[var(--text-muted)]">Distribution by close reason (TP / SL / Manual)</p>
            </div>
            <span className="rounded-full border border-[var(--border-color)] px-2.5 py-0.5 font-mono-num text-[11px] text-[var(--text-muted)]">
              {metrics.totalTrades} exits
            </span>
          </div>
          <div className="space-y-3">
            {metrics.exits.map((ex) => (
              <div key={ex.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[var(--text-main)]">{ex.label}</span>
                    <span className="rounded-full border border-[var(--border-color)] px-2 py-0.5 font-mono-num text-[10px] font-bold text-[var(--text-muted)]">
                      {ex.badge}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 font-mono-num">
                    <span className="text-[var(--text-muted)]">{ex.count}</span>
                    <span className="w-10 text-right text-[11px] text-[var(--text-dim)]">
                      {ex.pct.toFixed(0)}%
                    </span>
                  </div>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
                  <div
                    className={`h-full rounded-full ${
                      ex.key === 'tp'
                        ? 'bg-[var(--profit)]'
                        : ex.key === 'sl'
                          ? 'bg-[var(--loss)]'
                          : 'bg-[var(--accent-primary)]'
                    }`}
                    style={{ width: `${Math.min(100, ex.pct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Row 5: Weekly Performance + Recent Trade Executions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
          <h3 className="font-display text-xs font-bold tracking-wider text-[var(--text-main)] uppercase">
            Weekly Performance
          </h3>
          <p className="mb-4 text-xs text-[var(--text-muted)]">P&amp;L distribution by day of week</p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.weekdayBuckets}>
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="shortName" tick={{ fill: 'var(--chart-tick)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: 'var(--chart-tick)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                  contentStyle={{
                    backgroundColor: 'var(--bg-elevated)',
                    border: '1px solid var(--border-strong)',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: 'var(--text-main)',
                    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
                  }}
                  itemStyle={{ color: 'var(--text-main)' }}
                  labelStyle={{ color: 'var(--text-muted)', fontWeight: 600, marginBottom: '2px' }}
                  formatter={(v: unknown) => [formatCurrency(Number(v), currency), 'Net P&L']}
                />
                <Bar dataKey="netPnl" radius={[5, 5, 0, 0]} maxBarSize={32}>
                  {metrics.weekdayBuckets.map((entry, idx) => (
                    <Cell key={idx} fill={entry.netPnl >= 0 ? 'var(--profit)' : 'var(--loss)'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
          <h3 className="font-display text-xs font-bold tracking-wider text-[var(--text-main)] uppercase">
            Recent Trade Executions
          </h3>
          <p className="mb-3 text-xs text-[var(--text-muted)]">Latest closed positions</p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-color)] text-[10px] font-bold tracking-wider text-[var(--text-dim)] uppercase">
                  <th className="py-2">Symbol</th>
                  <th className="py-2">Side</th>
                  <th className="py-2">Lots</th>
                  <th className="py-2 text-right">Net P&amp;L ({sym})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {recentTrades.map((t) => {
                  const pnl = getTradeNetPnl(t);
                  return (
                    <tr
                      key={t.id}
                      onClick={() => setSelectedJournalDate((t.closeTime || t.openTime || '').slice(0, 10))}
                      className="cursor-pointer transition-colors hover:bg-[var(--bg-card-hover)]"
                    >
                      <td className="py-2.5 font-mono-num font-bold text-[var(--text-main)]">{t.symbol}</td>
                      <td className="py-2.5">
                        <span
                          className={`rounded border px-1.5 py-0.5 font-mono-num text-[10px] font-bold uppercase ${
                            t.type === 'buy'
                              ? 'border-[var(--profit-border)] text-[var(--profit)]'
                              : 'border-[var(--loss-border)] text-[var(--loss)]'
                          }`}
                        >
                          {t.type}
                        </span>
                      </td>
                      <td className="py-2.5 font-mono-num text-[var(--text-muted)]">{t.lots.toFixed(2)}</td>
                      <td
                        className={`py-2.5 text-right font-mono-num font-bold ${
                          pnl >= 0 ? 'text-[var(--profit)]' : 'text-[var(--loss)]'
                        }`}
                      >
                        {formatCurrency(pnl, currency)}
                      </td>
                    </tr>
                  );
                })}
                {recentTrades.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-[var(--text-dim)]">
                      No executions found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Row 6: Interactive Monthly Trading Calendar (Click any day -> Candlebook Journal Drawer) */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-bold text-[var(--text-main)]">{monthLabel}</h3>
            <p className="text-xs text-[var(--text-muted)]">
              Click any day cell to inspect executions &amp; write a Candlebook reflection
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* Monthly Total P&L Summary */}
            <div className="flex items-center gap-1.5">
              <span
                title={
                  startingCapital && startingCapital > 0 && monthSummary.pct !== null
                    ? `Net P&L: ${formatCurrency(monthSummary.netPnl, currency)} | Return: ${monthSummary.pct >= 0 ? '+' : ''}${monthSummary.pct.toFixed(2)}%`
                    : `Monthly Total P&L: ${formatCurrency(monthSummary.netPnl, currency)}`
                }
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono-num text-xs font-bold ${
                  monthSummary.netPnl > 0.005
                    ? 'border-[var(--profit-border)] bg-[var(--profit-bg)] text-[var(--profit)]'
                    : monthSummary.netPnl < -0.005
                      ? 'border-[var(--loss-border)] bg-[var(--loss-bg)] text-[var(--loss)]'
                      : 'border-[var(--border-color)] bg-[var(--bg-lowest)] text-[var(--text-main)]'
                }`}
              >
                <span className="text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                  Total P&amp;L
                </span>
                <span>
                  {calUnit === 'percent'
                    ? monthSummary.pct !== null
                      ? `${monthSummary.pct >= 0 ? '+' : ''}${monthSummary.pct.toFixed(2)}%`
                      : '—%'
                    : formatCurrency(monthSummary.netPnl, currency)}
                </span>
              </span>
              {monthSummary.pct !== null && (
                <span
                  className={`hidden rounded-lg border px-2 py-1 font-mono-num text-xs font-semibold sm:inline-flex ${
                    monthSummary.netPnl > 0.005
                      ? 'border-[var(--profit-border)] bg-[var(--profit-bg)] text-[var(--profit)]'
                      : monthSummary.netPnl < -0.005
                        ? 'border-[var(--loss-border)] bg-[var(--loss-bg)] text-[var(--loss)]'
                        : 'border-[var(--border-color)] bg-[var(--bg-lowest)] text-[var(--text-muted)]'
                  }`}
                >
                  {calUnit === 'percent'
                    ? formatCurrency(monthSummary.netPnl, currency)
                    : `${monthSummary.pct >= 0 ? '+' : ''}${monthSummary.pct.toFixed(2)}%`}
                </span>
              )}
              <span className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-lowest)] px-2 py-1 font-mono-num text-xs font-semibold text-[var(--text-muted)]">
                {monthSummary.tradingDays} {monthSummary.tradingDays === 1 ? 'day' : 'days'}
              </span>
            </div>

            <div className="flex rounded-lg border border-[var(--border-color)] bg-[var(--bg-lowest)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => handleSetCalUnit('currency')}
                aria-label="Show calendar P&L in currency"
                className={`cursor-pointer rounded px-2 py-1 font-mono-num font-semibold transition-colors ${
                  calUnit === 'currency'
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-main)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
              >
                {sym}
              </button>
              <button
                type="button"
                onClick={() => handleSetCalUnit('percent')}
                aria-label="Show calendar P&L in percentage"
                title={
                  startingCapital && startingCapital > 0
                    ? 'Display daily & monthly P&L as % of starting capital'
                    : 'Set Starting Capital in Net Return Tool to compute %'
                }
                className={`cursor-pointer rounded px-2 py-1 font-mono-num font-semibold transition-colors ${
                  calUnit === 'percent'
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-main)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
              >
                %
              </button>
            </div>
            <button
              type="button"
              onClick={() =>
                setCalMonth(new Date(Date.UTC(activeCalMonth.getUTCFullYear(), activeCalMonth.getUTCMonth() - 1, 1)))
              }
              className="cursor-pointer rounded-lg border border-[var(--border-color)] p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-card-hover)] hover:text-[var(--text-main)]"
              aria-label="Previous month"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() =>
                setCalMonth(new Date(Date.UTC(activeCalMonth.getUTCFullYear(), activeCalMonth.getUTCMonth() + 1, 1)))
              }
              className="cursor-pointer rounded-lg border border-[var(--border-color)] p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-card-hover)] hover:text-[var(--text-main)]"
              aria-label="Next month"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-2 text-center text-[10px] font-bold tracking-wider text-[var(--text-dim)] uppercase md:grid-cols-8">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
            <div key={d} className="py-1">
              {d}
            </div>
          ))}
          <div className="hidden py-1 text-[var(--accent-primary)] md:block">Week</div>
        </div>
        <div className="mt-1 space-y-2">
          {Array.from({ length: Math.ceil(calendarGrid.length / 7) }).map((_, weekIdx) => {
            const slice = calendarGrid.slice(weekIdx * 7, weekIdx * 7 + 7);
            let weekPnl = 0;
            let weekTrades = 0;
            for (const c of slice) {
              if (c.inMonth && c.trades > 0) {
                weekPnl += c.pnl;
                weekTrades += c.trades;
              }
            }
            const weekWin = weekPnl > 0.005;
            const weekLoss = weekPnl < -0.005;
            const weekPct =
              startingCapital && startingCapital > 0 ? (weekPnl / startingCapital) * 100 : null;

            return (
              <div key={weekIdx} className="grid grid-cols-7 gap-2 md:grid-cols-8">
                {slice.map((cell) => {
                  if (!cell.inMonth) {
                    return <div key={cell.dateKey} className="h-20 rounded-lg bg-[var(--bg-lowest)]/30" />;
                  }
                  const hasTrades = cell.trades > 0;
                  const hasJournal = Boolean(dayJournals[cell.dateKey]?.notes);
                  const isWin = cell.pnl > 0.005;
                  const isLoss = cell.pnl < -0.005;
                  const pctVal =
                    startingCapital && startingCapital > 0 ? (cell.pnl / startingCapital) * 100 : null;

                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      onClick={() => setSelectedJournalDate(cell.dateKey)}
                      className={`flex h-20 cursor-pointer flex-col justify-between rounded-lg border p-2 text-left transition-all hover:scale-[1.01] ${
                        hasTrades && isWin
                          ? 'border-[var(--profit-border)] bg-[var(--profit-bg)]'
                          : hasTrades && isLoss
                            ? 'border-[var(--loss-border)] bg-[var(--loss-bg)]'
                            : 'border-[var(--border-color)] bg-[var(--bg-lowest)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono-num text-[11px] font-semibold text-[var(--text-muted)]">
                          {cell.dayNum}
                        </span>
                        {hasJournal && (
                          <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-primary)]" title="Has reflection" />
                        )}
                      </div>
                      {hasTrades ? (
                        <div>
                          <div
                            className={`truncate font-mono-num text-xs font-bold ${
                              isWin ? 'text-[var(--profit)]' : isLoss ? 'text-[var(--loss)]' : 'text-[var(--text-main)]'
                            }`}
                          >
                            {calUnit === 'percent'
                              ? pctVal !== null
                                ? `${pctVal >= 0 ? '+' : ''}${pctVal.toFixed(2)}%`
                                : '—%'
                              : formatCurrency(cell.pnl, currency, { compact: true })}
                          </div>
                          <div className="text-[10px] text-[var(--text-muted)]">
                            {cell.trades} trade{cell.trades === 1 ? '' : 's'}
                          </div>
                        </div>
                      ) : (
                        <span className="text-[10px] text-[var(--text-dim)]">--</span>
                      )}
                    </button>
                  );
                })}

                {/* Weekly Summary Column */}
                <div
                  className={`hidden h-20 flex-col justify-between rounded-lg border p-2 md:flex ${
                    weekTrades > 0 && weekWin
                      ? 'border-[var(--profit-border)] bg-[var(--profit-bg)]'
                      : weekTrades > 0 && weekLoss
                        ? 'border-[var(--loss-border)] bg-[var(--loss-bg)]'
                        : 'border-[var(--border-color)] bg-[var(--bg-lowest)]'
                  }`}
                >
                  <span className="font-mono-num text-[10px] font-bold tracking-wider text-[var(--text-dim)] uppercase">
                    W{weekIdx + 1}
                  </span>
                  {weekTrades > 0 ? (
                    <div>
                      <div
                        className={`truncate font-mono-num text-xs font-bold ${
                          weekWin ? 'text-[var(--profit)]' : weekLoss ? 'text-[var(--loss)]' : 'text-[var(--text-main)]'
                        }`}
                      >
                        {calUnit === 'percent'
                          ? weekPct !== null
                            ? `${weekPct >= 0 ? '+' : ''}${weekPct.toFixed(2)}%`
                            : '—%'
                          : formatCurrency(weekPnl, currency, { compact: true })}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">
                        {weekTrades} trade{weekTrades === 1 ? '' : 's'}
                      </div>
                    </div>
                  ) : (
                    <span className="text-[10px] text-[var(--text-dim)]">--</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
