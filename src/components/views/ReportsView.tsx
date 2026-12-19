'use client';

import { useMemo, useState } from 'react';
import { Download, FileText, Printer } from 'lucide-react';
import { computeMetrics } from '@/lib/analytics';
import { formatCurrency, formatDateShort } from '@/lib/utils';
import { useTradeStore } from '@/store/useTradeStore';

type PeriodPreset = 'all' | 'last30' | 'last90' | 'custom';

export function ReportsView() {
  const filteredTrades = useTradeStore((s) => s.filteredTrades);
  const currency = useTradeStore((s) => s.currency);
  const startingCapital = useTradeStore((s) => s.startingCapital);

  const [instrument, setInstrument] = useState<string>('all');
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('all');
  const [startDateInput, setStartDateInput] = useState<string>('');
  const [endDateInput, setEndDateInput] = useState<string>('');
  const [appliedStartDate, setAppliedStartDate] = useState<string>('');
  const [appliedEndDate, setAppliedEndDate] = useState<string>('');

  const symbols = useMemo(
    () => Array.from(new Set(filteredTrades.map((t) => t.symbol))).sort(),
    [filteredTrades]
  );

  const handlePresetChange = (preset: PeriodPreset) => {
    setPeriodPreset(preset);
    if (preset === 'all') {
      setStartDateInput('');
      setEndDateInput('');
      setAppliedStartDate('');
      setAppliedEndDate('');
    } else if (preset === 'last30' || preset === 'last90') {
      const days = preset === 'last30' ? 30 : 90;
      const now = new Date();
      const from = new Date(now.getTime() - days * 86400000);
      const startStr = from.toISOString().slice(0, 10);
      const endStr = now.toISOString().slice(0, 10);
      setStartDateInput(startStr);
      setEndDateInput(endStr);
      setAppliedStartDate(startStr);
      setAppliedEndDate(endStr);
    }
  };

  const handleApplyDateRange = () => {
    setPeriodPreset('custom');
    setAppliedStartDate(startDateInput);
    setAppliedEndDate(endDateInput);
  };

  const scopedTrades = useMemo(() => {
    return filteredTrades.filter((t) => {
      if (instrument !== 'all' && t.symbol !== instrument) return false;

      const timeStr = t.closeTime || t.openTime;
      if ((appliedStartDate || appliedEndDate) && timeStr) {
        const tradeDate = new Date(timeStr);
        if (!Number.isNaN(tradeDate.getTime())) {
          if (appliedStartDate) {
            const startMs = new Date(`${appliedStartDate}T00:00:00`).getTime();
            if (tradeDate.getTime() < startMs) return false;
          }
          if (appliedEndDate) {
            const endMs = new Date(`${appliedEndDate}T23:59:59.999`).getTime();
            if (tradeDate.getTime() > endMs) return false;
          }
        }
      }
      return true;
    });
  }, [filteredTrades, instrument, appliedStartDate, appliedEndDate]);

  const rep = useMemo(() => computeMetrics(scopedTrades), [scopedTrades]);

  const totalLots = useMemo(
    () => scopedTrades.reduce((sum, t) => sum + (Number(t.lots) || 0), 0),
    [scopedTrades]
  );

  const dailyList = useMemo(
    () => Object.values(rep.dailyMap).sort((a, b) => a.dateKey.localeCompare(b.dateKey)),
    [rep.dailyMap]
  );
  const half = Math.ceil(dailyList.length / 2);
  const leftDays = dailyList.slice(0, half);
  const rightDays = dailyList.slice(half);

  const periodText = useMemo(() => {
    if (appliedStartDate && appliedEndDate) {
      return `${formatDateShort(appliedStartDate)} — ${formatDateShort(appliedEndDate)}`;
    }
    if (dailyList.length > 0) {
      return `${formatDateShort(dailyList[0].dateKey)} — ${formatDateShort(dailyList[dailyList.length - 1].dateKey)}`;
    }
    return 'All Available Trades';
  }, [appliedStartDate, appliedEndDate, dailyList]);

  const verdictProfit = rep.netPnl > 0;
  const endEquity =
    startingCapital && startingCapital > 0 ? startingCapital + rep.netPnl : null;
  const roiPct =
    startingCapital && startingCapital > 0 ? (rep.netPnl / startingCapital) * 100 : null;

  return (
    <div className="space-y-4">
      {/* Report Controls Banner */}
      <div className="no-print flex flex-col gap-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2 font-display text-sm font-bold text-[var(--text-main)]">
            <FileText className="h-4 w-4 text-[var(--accent-primary)]" />
            <span>Trading Journal Report</span>
          </div>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Publication-grade statement ledger &amp; performance audit
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          {/* Period Preset */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="reportRangePresetSelect"
              className="text-[10px] font-bold tracking-wider text-[var(--text-dim)] uppercase"
            >
              Period
            </label>
            <select
              id="reportRangePresetSelect"
              value={periodPreset}
              onChange={(e) => handlePresetChange(e.target.value as PeriodPreset)}
              className="cursor-pointer rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs font-semibold text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
            >
              <option value="all">All Available Trades</option>
              <option value="last30">Last 30 Days</option>
              <option value="last90">Last 90 Days</option>
              <option value="custom">Custom Date Range</option>
            </select>
          </div>

          {/* Custom Date Range Pickers */}
          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-bold tracking-wider text-[var(--text-dim)] uppercase">
              Date Range
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="date"
                aria-label="Report Start Date"
                value={startDateInput}
                onChange={(e) => {
                  setStartDateInput(e.target.value);
                  setPeriodPreset('custom');
                }}
                className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-2.5 py-1.5 font-mono-num text-xs text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
              />
              <span className="text-xs text-[var(--text-dim)]">&rarr;</span>
              <input
                type="date"
                aria-label="Report End Date"
                value={endDateInput}
                onChange={(e) => {
                  setEndDateInput(e.target.value);
                  setPeriodPreset('custom');
                }}
                className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-2.5 py-1.5 font-mono-num text-xs text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
              />
              <button
                type="button"
                onClick={handleApplyDateRange}
                className="cursor-pointer rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-main)] transition-colors hover:border-[var(--border-strong)]"
              >
                Apply
              </button>
            </div>
          </div>

          {/* Instrument Filter */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="reportInstrumentSelect"
              className="text-[10px] font-bold tracking-wider text-[var(--text-dim)] uppercase"
            >
              Instrument
            </label>
            <select
              id="reportInstrumentSelect"
              value={instrument}
              onChange={(e) => setInstrument(e.target.value)}
              className="cursor-pointer rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs font-semibold text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
            >
              <option value="all">All Instruments</option>
              {symbols.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-on-primary)]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-lowest)] px-3 py-1.5 text-xs font-semibold text-[var(--text-main)] hover:bg-[var(--bg-card-hover)]"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print</span>
            </button>
          </div>
        </div>
      </div>

      {/* Printable Statement Sheet */}
      <div className="mx-auto max-w-5xl rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6 shadow-sm sm:p-8">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-[var(--border-color)] pb-4">
          <div>
            <div className="font-display text-lg font-extrabold tracking-wider text-[var(--accent-primary)]">
              TRADESYNC
            </div>
            <div className="font-mono-num text-[10px] tracking-[0.14em] text-[var(--text-muted)] uppercase">
              Trading Journal
            </div>
          </div>
          <div className="text-right">
            <span className="inline-block border-b-2 border-[var(--border-strong)] pb-0.5 font-mono-num text-base font-bold text-[var(--text-main)]">
              {instrument === 'all' ? 'ALL INSTRUMENTS' : instrument}
            </span>
          </div>
        </div>

        <div className="mt-4 border-b-2 border-double border-[var(--border-strong)] pb-2 text-center">
          <h2 className="font-display text-base font-extrabold tracking-[0.14em] text-[var(--text-main)] uppercase">
            Trading Report
          </h2>
        </div>

        {/* Row 1: Specs & Account Summary */}
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-lowest)] p-4">
            <h3 className="mb-3 border-b border-[var(--border-subtle)] pb-2 font-display text-[11px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
              Report Specifications
            </h3>
            <div className="space-y-2 text-xs">
              {[
                ['Trading Period', periodText],
                ['Instrument', instrument === 'all' ? 'ALL' : instrument],
                ['Total Lot Size', `${totalLots.toFixed(2)} LOT`],
                ['Total Trades', String(rep.totalTrades)],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">{k}</span>
                  <span className="font-mono-num font-bold text-[var(--text-main)] tabular-nums">
                    {v}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-lowest)] p-4">
            <h3 className="mb-3 border-b border-[var(--border-subtle)] pb-2 font-display text-[11px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
              Account Summary
            </h3>
            <div className="space-y-2 text-xs">
              {[
                {
                  k: 'Starting Capital',
                  v: startingCapital ? formatCurrency(startingCapital, currency, { signed: false }) : 'Not set',
                  cls: 'text-[var(--text-main)]',
                },
                {
                  k: 'Net P&L',
                  v: formatCurrency(rep.netPnl, currency),
                  cls: rep.netPnl >= 0 ? 'text-[var(--profit)]' : 'text-[var(--loss)]',
                },
                {
                  k: 'Ending Equity',
                  v: endEquity !== null ? formatCurrency(endEquity, currency, { signed: false }) : 'Not set',
                  cls: 'text-[var(--text-main)]',
                },
                {
                  k: 'Return %',
                  v: roiPct !== null ? `${roiPct >= 0 ? '+' : ''}${roiPct.toFixed(2)}%` : '—',
                  cls:
                    roiPct === null
                      ? 'text-[var(--text-main)]'
                      : roiPct >= 0
                        ? 'text-[var(--profit)]'
                        : 'text-[var(--loss)]',
                },
              ].map((row) => (
                <div key={row.k} className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">{row.k}</span>
                  <span className={`font-mono-num font-bold tabular-nums ${row.cls}`}>
                    {row.v}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Row 2: Performance Summary | Trading Day Performance | Key Metrics */}
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-lowest)] p-4">
            <h3 className="mb-3 border-b border-[var(--border-subtle)] pb-2 font-display text-[11px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
              Performance Summary
            </h3>
            <div className="space-y-2 text-xs">
              {[
                {
                  k: 'Gross Profit',
                  v: formatCurrency(rep.grossProfit, currency, { signed: false }),
                  cls: 'text-[var(--profit)]',
                },
                {
                  k: 'Gross Loss',
                  v: formatCurrency(-rep.grossLoss, currency),
                  cls: 'text-[var(--loss)]',
                },
                {
                  k: 'Profit Factor',
                  v: Number.isFinite(rep.profitFactor) ? rep.profitFactor.toFixed(2) : '∞',
                  cls: rep.profitFactor >= 1 ? 'text-[var(--profit)]' : 'text-[var(--loss)]',
                },
                {
                  k: 'Win Rate',
                  v: `${rep.winRate.toFixed(1)}%`,
                  cls: 'text-[var(--text-main)]',
                },
                {
                  k: 'Expectancy / Trade',
                  v: formatCurrency(rep.expectancy, currency),
                  cls: rep.expectancy >= 0 ? 'text-[var(--profit)]' : 'text-[var(--loss)]',
                },
              ].map((row) => (
                <div key={row.k} className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">{row.k}</span>
                  <span className={`font-mono-num font-bold tabular-nums ${row.cls}`}>
                    {row.v}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-lowest)] p-4">
            <h3 className="mb-3 border-b border-[var(--border-subtle)] pb-2 font-display text-[11px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
              Trading Day Performance
            </h3>
            <div className="space-y-2 text-xs">
              {[
                { k: 'Active Days', v: String(rep.activeDays), cls: 'text-[var(--text-main)]' },
                { k: 'Green Days', v: String(rep.greenDays), cls: 'text-[var(--profit)]' },
                { k: 'Red Days', v: String(rep.redDays), cls: 'text-[var(--loss)]' },
                { k: 'Day Win %', v: `${rep.dayWinRate.toFixed(1)}%`, cls: 'text-[var(--text-main)]' },
                {
                  k: 'Best Day',
                  v: rep.bestDay ? formatCurrency(rep.bestDay.pnl, currency) : '—',
                  cls: !rep.bestDay
                    ? 'text-[var(--text-main)]'
                    : rep.bestDay.pnl >= 0
                      ? 'text-[var(--profit)]'
                      : 'text-[var(--loss)]',
                },
              ].map((row) => (
                <div key={row.k} className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">{row.k}</span>
                  <span className={`font-mono-num font-bold tabular-nums ${row.cls}`}>
                    {row.v}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-lowest)] p-4">
            <h3 className="mb-3 border-b border-[var(--border-subtle)] pb-2 font-display text-[11px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
              Key Metrics
            </h3>
            <div className="space-y-2 text-xs">
              {[
                { k: 'Avg Win', v: formatCurrency(rep.avgWin, currency), cls: 'text-[var(--profit)]' },
                { k: 'Avg Loss', v: formatCurrency(rep.avgLoss, currency), cls: 'text-[var(--loss)]' },
                { k: 'Largest Win', v: formatCurrency(rep.largestWin, currency), cls: 'text-[var(--profit)]' },
                { k: 'Largest Loss', v: formatCurrency(rep.largestLoss, currency), cls: 'text-[var(--loss)]' },
                { k: 'Max Drawdown', v: formatCurrency(-rep.maxDrawdown, currency), cls: 'text-[var(--loss)]' },
              ].map((row) => (
                <div key={row.k} className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">{row.k}</span>
                  <span className={`font-mono-num font-bold tabular-nums ${row.cls}`}>
                    {row.v}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Final Verdict */}
        <div
          className={`mt-4 rounded-lg border p-4 ${
            rep.totalTrades === 0
              ? 'border-[var(--border-color)] bg-[var(--bg-lowest)]'
              : verdictProfit
                ? 'border-[var(--profit-border)] bg-[var(--profit-bg)]'
                : 'border-[var(--loss-border)] bg-[var(--loss-bg)]'
          }`}
        >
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
            {rep.totalTrades} trades across {rep.activeDays} active trading days ({rep.wins}W / {rep.losses}L)
            with a net result of {formatCurrency(rep.netPnl, currency)}.
          </p>
        </div>

        {/* Side-by-Side Daily Results */}
        <div className="mt-5">
          <h3 className="mb-3 font-display text-xs font-bold tracking-wider text-[var(--text-main)] uppercase">
            Daily Results ({dailyList.length} Days)
          </h3>
          {dailyList.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[var(--border-color)] p-6 text-center text-xs text-[var(--text-muted)]">
              No daily results for the selected period / instrument.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {[leftDays, rightDays].map((slice, idx) => (
                <div key={idx} className="overflow-hidden rounded-lg border border-[var(--border-color)]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--border-color)] bg-[var(--bg-lowest)] text-[10px] font-bold tracking-wider text-[var(--text-dim)] uppercase">
                      <tr>
                        <th className="px-3 py-2">Date</th>
                        <th className="px-3 py-2 text-right">Trades</th>
                        <th className="px-3 py-2 text-right">Net P&amp;L</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {slice.map((d) => (
                        <tr key={d.dateKey} className="hover:bg-[var(--bg-card-hover)]/60">
                          <td className="px-3 py-1.5 font-mono-num text-[var(--text-main)]">
                            {formatDateShort(d.dateKey)}
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono-num text-[var(--text-muted)]">
                            {d.trades}
                          </td>
                          <td
                            className={`px-3 py-1.5 text-right font-mono-num font-bold ${
                              d.netPnl >= 0 ? 'text-[var(--profit)]' : 'text-[var(--loss)]'
                            }`}
                          >
                            {formatCurrency(d.netPnl, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
