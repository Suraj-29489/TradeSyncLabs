'use client';

import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCurrency, formatDuration } from '@/lib/utils';
import { useTradeStore } from '@/store/useTradeStore';

export function AnalyticsView() {
  const metrics = useTradeStore((s) => s.metrics);
  const currency = useTradeStore((s) => s.currency);

  const [lotChartMode, setLotChartMode] = useState<'pnl' | 'trades'>('pnl');
  const [pairSort, setPairSort] = useState<'pnl' | 'winRate'>('pnl');

  const sortedPairs = [...metrics.instruments].sort((a, b) =>
    pairSort === 'winRate' ? b.winRate - a.winRate : b.netPnl - a.netPnl
  );

  const outcomeBars = [
    { name: 'Winners', seconds: Math.round(metrics.holdTime.winAvgSeconds), color: 'var(--profit)' },
    { name: 'Losers', seconds: Math.round(metrics.holdTime.lossAvgSeconds), color: 'var(--loss)' },
  ];

  return (
    <div className="space-y-6">
      {/* Hold Time & Duration Telemetry */}
      <section className="space-y-4">
        <div>
          <h2 className="font-display text-sm font-bold tracking-wider text-[var(--text-main)] uppercase">
            Hold Time &amp; Duration Telemetry
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Calculated from exact trade entry and exit timestamps
          </p>
        </div>

        {/* Unified 4-stat strip */}
        <div className="grid grid-cols-2 divide-x divide-y divide-[var(--border-color)] overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] lg:grid-cols-4 lg:divide-y-0">
          {[
            { label: 'AVERAGE HOLD TIME', tag: 'MEAN', val: formatDuration(metrics.holdTime.avgSeconds) },
            { label: 'MEDIAN HOLD TIME', tag: 'TYPICAL', val: formatDuration(metrics.holdTime.medianSeconds) },
            { label: 'SHORTEST TRADE', tag: 'FASTEST', val: formatDuration(metrics.holdTime.shortestSeconds) },
            { label: 'LONGEST TRADE', tag: 'MAX HOLD', val: formatDuration(metrics.holdTime.longestSeconds) },
          ].map((s) => (
            <div key={s.label} className="p-4">
              <div className="flex items-center justify-between text-[10px] font-bold tracking-wider text-[var(--text-dim)] uppercase">
                <span>{s.label}</span>
                <span>{s.tag}</span>
              </div>
              <div className="mt-1.5 font-mono-num text-xl font-bold text-[var(--text-main)]">{s.val}</div>
            </div>
          ))}
        </div>

        {/* 50/50 Duration Charts */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
            <h3 className="font-display text-xs font-bold tracking-wider text-[var(--text-main)] uppercase">
              Hold Duration by Outcome
            </h3>
            <p className="mb-3 text-xs text-[var(--text-muted)]">Winning vs losing position hold times</p>
            <div className="mb-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-lowest)] px-3 py-2 text-xs text-[var(--text-muted)]">
              {metrics.holdTime.ratio > 0
                ? `Holding losers ${metrics.holdTime.ratio.toFixed(1)}x ${
                    metrics.holdTime.ratio >= 1 ? 'longer' : 'shorter'
                  } than winners`
                : 'Insufficient data for outcome comparison'}
            </div>
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={outcomeBars}>
                  <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: 'var(--chart-tick)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fill: 'var(--chart-tick)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => formatDuration(Number(v))}
                  />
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
                    formatter={(v: unknown) => [formatDuration(Number(v)), 'Avg Hold']}
                  />
                  <Bar dataKey="seconds" radius={[6, 6, 0, 0]} maxBarSize={48}>
                    {outcomeBars.map((b, i) => (
                      <Cell key={i} fill={b.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
            <h3 className="font-display text-xs font-bold tracking-wider text-[var(--text-main)] uppercase">
              Trade Duration Distribution
            </h3>
            <p className="mb-4 text-xs text-[var(--text-muted)]">Number of trades across hold-time buckets</p>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.holdTime.buckets}>
                  <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: 'var(--chart-tick)', fontSize: 11 }} axisLine={false} tickLine={false} />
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
                  />
                  <Bar dataKey="count" fill="var(--accent-primary)" radius={[5, 5, 0, 0]} maxBarSize={32} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </section>

      {/* Position Sizing & Lot Exposure */}
      <section className="space-y-4">
        <div>
          <h2 className="font-display text-sm font-bold tracking-wider text-[var(--text-main)] uppercase">
            Position Sizing &amp; Lot Exposure
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Volume statistics and performance breakdown by lot size
          </p>
        </div>

        {/* Unified 5-stat strip */}
        <div className="grid grid-cols-2 divide-x divide-y divide-[var(--border-color)] overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] lg:grid-cols-5 lg:divide-y-0">
          {[
            { label: 'AVERAGE LOT', tag: 'MEAN', val: metrics.lotStats.avgLot.toFixed(2) },
            { label: 'MEDIAN LOT', tag: 'TYPICAL', val: metrics.lotStats.medianLot.toFixed(2) },
            { label: 'SMALLEST LOT', tag: 'MIN', val: metrics.lotStats.smallestLot.toFixed(2) },
            { label: 'LARGEST LOT', tag: 'MAX', val: metrics.lotStats.largestLot.toFixed(2) },
            { label: 'TOTAL VOLUME', tag: 'LOTS', val: metrics.lotStats.totalVolume.toFixed(2) },
          ].map((s) => (
            <div key={s.label} className="p-4">
              <div className="flex items-center justify-between text-[10px] font-bold tracking-wider text-[var(--text-dim)] uppercase">
                <span>{s.label}</span>
                <span>{s.tag}</span>
              </div>
              <div className="mt-1.5 font-mono-num text-xl font-bold text-[var(--text-main)]">{s.val}</div>
            </div>
          ))}
        </div>

        {/* 50/50 Lot Chart & Pair Win Rate */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="font-display text-xs font-bold tracking-wider text-[var(--text-main)] uppercase">
                  P&amp;L &amp; Volume by Lot Size
                </h3>
                <p className="text-xs text-[var(--text-muted)]">Net profit and trade frequency per lot size</p>
              </div>
              <div className="flex rounded-lg border border-[var(--border-color)] bg-[var(--bg-lowest)] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setLotChartMode('pnl')}
                  className={`cursor-pointer rounded px-2.5 py-1 font-semibold ${
                    lotChartMode === 'pnl' ? 'bg-[var(--bg-elevated)] text-[var(--text-main)]' : 'text-[var(--text-muted)]'
                  }`}
                >
                  Net P&amp;L
                </button>
                <button
                  type="button"
                  onClick={() => setLotChartMode('trades')}
                  className={`cursor-pointer rounded px-2.5 py-1 font-semibold ${
                    lotChartMode === 'trades' ? 'bg-[var(--bg-elevated)] text-[var(--text-main)]' : 'text-[var(--text-muted)]'
                  }`}
                >
                  Trades
                </button>
              </div>
            </div>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.lotStats.byLot}>
                  <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: 'var(--chart-tick)', fontSize: 10 }} axisLine={false} tickLine={false} />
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
                    formatter={(v: unknown) => [
                      lotChartMode === 'pnl' ? formatCurrency(Number(v), currency) : `${v} trades`,
                      lotChartMode === 'pnl' ? 'Net P&L' : 'Trades',
                    ]}
                  />
                  <Bar
                    dataKey={lotChartMode === 'pnl' ? 'netPnl' : 'trades'}
                    radius={[5, 5, 0, 0]}
                    maxBarSize={28}
                  >
                    {metrics.lotStats.byLot.map((entry, idx) => (
                      <Cell
                        key={idx}
                        fill={
                          lotChartMode === 'trades'
                            ? 'var(--accent-primary)'
                            : entry.netPnl >= 0
                              ? 'var(--profit)'
                              : 'var(--loss)'
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-xs font-bold tracking-wider text-[var(--text-main)] uppercase">
                  Pair Win Rate &amp; Till-Date P&amp;L
                </h3>
                <p className="text-xs text-[var(--text-muted)]">Win rate and net P&amp;L by instrument</p>
              </div>
              <div className="flex rounded-lg border border-[var(--border-color)] bg-[var(--bg-lowest)] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setPairSort('pnl')}
                  className={`cursor-pointer rounded px-2 py-1 font-semibold ${
                    pairSort === 'pnl' ? 'bg-[var(--bg-elevated)] text-[var(--text-main)]' : 'text-[var(--text-muted)]'
                  }`}
                >
                  Net P&amp;L
                </button>
                <button
                  type="button"
                  onClick={() => setPairSort('winRate')}
                  className={`cursor-pointer rounded px-2 py-1 font-semibold ${
                    pairSort === 'winRate' ? 'bg-[var(--bg-elevated)] text-[var(--text-main)]' : 'text-[var(--text-muted)]'
                  }`}
                >
                  Win %
                </button>
              </div>
            </div>
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {sortedPairs.map((pair) => {
                const pct = Math.max(0, Math.min(100, pair.winRate));
                const radius = 16;
                const circumference = 2 * Math.PI * radius;
                const strokeDashoffset = circumference * (1 - pct / 100);
                const ringColor = pct >= 50 ? 'var(--profit)' : 'var(--loss)';
                return (
                  <div
                    key={pair.symbol}
                    className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-lowest)] px-3 py-2.5"
                  >
                    <div className="flex items-center gap-3">
                      <div className="relative flex h-10 w-10 shrink-0 items-center justify-center">
                        <svg className="h-10 w-10 -rotate-90" viewBox="0 0 40 40" aria-hidden="true">
                          <circle
                            cx="20"
                            cy="20"
                            r={radius}
                            fill="none"
                            stroke="var(--border-color)"
                            strokeWidth="3"
                          />
                          <circle
                            cx="20"
                            cy="20"
                            r={radius}
                            fill="none"
                            stroke={ringColor}
                            strokeWidth="3"
                            strokeLinecap="round"
                            strokeDasharray={circumference}
                            strokeDashoffset={strokeDashoffset}
                          />
                        </svg>
                        <span className="absolute font-mono-num text-[10px] font-bold text-[var(--text-main)]">
                          {pct.toFixed(0)}%
                        </span>
                      </div>
                      <div>
                        <div className="font-mono-num text-xs font-bold text-[var(--text-main)]">{pair.symbol}</div>
                        <div className="text-[11px] text-[var(--text-dim)]">
                          {pair.trades} trades &bull; {pair.wins}W / {pair.losses}L
                        </div>
                      </div>
                    </div>
                    <div
                      className={`font-mono-num text-xs font-bold ${
                        pair.netPnl >= 0 ? 'text-[var(--profit)]' : 'text-[var(--loss)]'
                      }`}
                    >
                      {formatCurrency(pair.netPnl, currency)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Full-Width Scrollable Performance by Position Size Table */}
        <div className="overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)]">
          <div className="border-b border-[var(--border-color)] px-5 py-3.5">
            <h3 className="font-display text-xs font-bold tracking-wider text-[var(--text-main)] uppercase">
              Performance by Position Size
            </h3>
            <p className="text-xs text-[var(--text-muted)]">Win rate and expectancy grouped by lot size</p>
          </div>
          <div className="max-h-[420px] overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 z-10 bg-[var(--bg-lowest)]">
                <tr className="border-b border-[var(--border-strong)] text-[10px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
                  <th className="px-5 py-3">Lot Size</th>
                  <th className="px-5 py-3">Trades</th>
                  <th className="px-5 py-3">Win Rate</th>
                  <th className="px-5 py-3">Net P&amp;L</th>
                  <th className="px-5 py-3 text-right">Avg P&amp;L / Trade</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {metrics.lotStats.byLot.map((l) => (
                  <tr key={l.label} className="transition-colors hover:bg-[var(--bg-card-hover)]">
                    <td className="px-5 py-2.5 font-mono-num font-bold text-[var(--text-main)]">{l.label} lots</td>
                    <td className="px-5 py-2.5 font-mono-num text-[var(--text-muted)]">{l.trades}</td>
                    <td className="px-5 py-2.5 font-mono-num text-[var(--text-main)]">{l.winRate.toFixed(1)}%</td>
                    <td
                      className={`px-5 py-2.5 font-mono-num font-bold ${
                        l.netPnl >= 0 ? 'text-[var(--profit)]' : 'text-[var(--loss)]'
                      }`}
                    >
                      {formatCurrency(l.netPnl, currency)}
                    </td>
                    <td
                      className={`px-5 py-2.5 text-right font-mono-num font-semibold ${
                        l.avgPnl >= 0 ? 'text-[var(--profit)]' : 'text-[var(--loss)]'
                      }`}
                    >
                      {formatCurrency(l.avgPnl, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
