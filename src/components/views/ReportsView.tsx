'use client';

import { useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import { computeMetrics } from '@/lib/analytics';
import { formatCurrency, formatDateShort } from '@/lib/utils';
import { useTradeStore } from '@/store/useTradeStore';

export function ReportsView() {
  const filteredTrades = useTradeStore((s) => s.filteredTrades);
  const currency = useTradeStore((s) => s.currency);
  const startingCapital = useTradeStore((s) => s.startingCapital);

  const [instrument, setInstrument] = useState<string>('all');

  const symbols = useMemo(
    () => Array.from(new Set(filteredTrades.map((t) => t.symbol))).sort(),
    [filteredTrades]
  );

  const scopedTrades = useMemo(
    () =>
      instrument === 'all'
        ? filteredTrades
        : filteredTrades.filter((t) => t.symbol === instrument),
    [filteredTrades, instrument]
  );

  const rep = useMemo(() => computeMetrics(scopedTrades), [scopedTrades]);

  const dailyList = useMemo(
    () => Object.values(rep.dailyMap).sort((a, b) => a.dateKey.localeCompare(b.dateKey)),
    [rep.dailyMap]
  );
  const half = Math.ceil(dailyList.length / 2);
  const leftDays = dailyList.slice(0, half);
  const rightDays = dailyList.slice(half);

  const verdictProfit = rep.netPnl > 0;

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4">
        <div className="flex items-center gap-3">
          <label className="text-xs font-semibold text-[var(--text-muted)]">Instrument:</label>
          <select
            value={instrument}
            onChange={(e) => setInstrument(e.target.value)}
            className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-main)] outline-none"
          >
            <option value="all">All Instruments</option>
            {symbols.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-on-primary)]"
        >
          <Printer className="h-3.5 w-3.5" />
          <span>Print / Save PDF</span>
        </button>
      </div>

      {/* Statement Sheet */}
      <div className="mx-auto max-w-5xl rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6 shadow-sm sm:p-8">
        <div className="flex items-start justify-between border-b border-[var(--border-color)] pb-4">
          <div>
            <div className="font-display text-lg font-extrabold tracking-wider text-[var(--accent-primary)]">
              TRADESYNC
            </div>
            <div className="font-mono-num text-[10px] tracking-[0.14em] text-[var(--text-muted)] uppercase">
              Trading Performance Statement
            </div>
          </div>
          <div className="text-right">
            <div className="border-b-2 border-[var(--border-strong)] pb-0.5 font-mono-num text-base font-bold text-[var(--text-main)]">
              {instrument === 'all' ? 'ALL PAIRS' : instrument}
            </div>
          </div>
        </div>

        {/* 2-Column Summary */}
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-lowest)] p-4">
            <h3 className="mb-3 border-b border-[var(--border-subtle)] pb-2 font-display text-[11px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
              Account &amp; Performance Summary
            </h3>
            <div className="space-y-2 text-xs">
              {[
                ['Total Trades', String(rep.totalTrades)],
                ['Net P&L', formatCurrency(rep.netPnl, currency)],
                ['Gross Profit', formatCurrency(rep.grossProfit, currency, { signed: false })],
                ['Gross Loss', formatCurrency(-rep.grossLoss, currency)],
                ['Profit Factor', Number.isFinite(rep.profitFactor) ? rep.profitFactor.toFixed(2) : '∞'],
                ['Win Rate', `${rep.winRate.toFixed(1)}%`],
                ['Expectancy / Trade', formatCurrency(rep.expectancy, currency)],
                [
                  'Starting Capital',
                  startingCapital ? formatCurrency(startingCapital, currency, { signed: false }) : 'Not set',
                ],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between">
                  <span className="text-[var(--text-muted)]">{k}</span>
                  <span className="font-mono-num font-bold text-[var(--text-main)]">{v}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-lowest)] p-4">
            <h3 className="mb-3 border-b border-[var(--border-subtle)] pb-2 font-display text-[11px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
              Trading Day Performance &amp; Extremes
            </h3>
            <div className="space-y-2 text-xs">
              {[
                ['Active Days', String(rep.activeDays)],
                ['Green Days / Red Days', `${rep.greenDays} / ${rep.redDays}`],
                ['Day Win %', `${rep.dayWinRate.toFixed(1)}%`],
                ['Avg Win', formatCurrency(rep.avgWin, currency)],
                ['Avg Loss', formatCurrency(rep.avgLoss, currency)],
                ['Largest Win', formatCurrency(rep.largestWin, currency)],
                ['Largest Loss', formatCurrency(rep.largestLoss, currency)],
                ['Max Drawdown', formatCurrency(-rep.maxDrawdown, currency)],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between">
                  <span className="text-[var(--text-muted)]">{k}</span>
                  <span className="font-mono-num font-bold text-[var(--text-main)]">{v}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Final Verdict */}
        <div className="mt-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-lowest)] p-4">
          <div className="text-[10px] font-bold tracking-wider text-[var(--text-dim)] uppercase">
            Final Verdict
          </div>
          <div
            className={`mt-1 font-display text-lg font-extrabold uppercase ${
              rep.totalTrades === 0
                ? 'text-[var(--text-muted)]'
                : verdictProfit
                  ? 'text-[var(--profit)]'
                  : 'text-[var(--loss)]'
            }`}
          >
            {rep.totalTrades === 0
              ? 'NO DATA'
              : verdictProfit
                ? 'PROFITABLE PERIOD'
                : 'LOSING PERIOD'}
          </div>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            {rep.totalTrades} executions across {rep.activeDays} active trading days.
          </p>
        </div>

        {/* Split Daily Results */}
        {dailyList.length > 0 && (
          <div className="mt-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-lowest)] p-4">
            <h3 className="mb-3 font-display text-[11px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
              Daily Results Breakdown
            </h3>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {[leftDays, rightDays].map((col, ci) => (
                <table key={ci} className="w-full text-left font-mono-num text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-color)] text-[10px] text-[var(--text-dim)] uppercase">
                      <th className="py-1.5">Date</th>
                      <th className="py-1.5 text-center">Trades</th>
                      <th className="py-1.5 text-right">Net P&amp;L</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {col.map((d) => (
                      <tr key={d.dateKey} className="hover:bg-[var(--bg-card-hover)]">
                        <td className="py-1.5 text-[var(--text-main)]">{formatDateShort(d.dateKey)}</td>
                        <td className="py-1.5 text-center text-[var(--text-muted)]">{d.trades}</td>
                        <td
                          className={`py-1.5 text-right font-bold ${
                            d.netPnl >= 0 ? 'text-[var(--profit)]' : 'text-[var(--loss)]'
                          }`}
                        >
                          {formatCurrency(d.netPnl, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
