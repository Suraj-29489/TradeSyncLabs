'use client';

import { useEffect, useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { BarChart3, FileText, LayoutDashboard, ListOrdered, Search, Settings, Sparkles, Upload } from 'lucide-react';
import { formatCurrency, formatDateShort } from '@/lib/utils';
import { useTradeStore } from '@/store/useTradeStore';
import type { ViewName } from '@/types/trade';

const NAV_COMMANDS: Array<{ id: ViewName; label: string; hint: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Go to Dashboard', hint: 'KPIs, Equity Curve & Calendar', icon: LayoutDashboard },
  { id: 'analytics', label: 'Go to Analytics Workstation', hint: 'Hold time, lot sizing & pair win rates', icon: BarChart3 },
  { id: 'tradelog', label: 'Go to Trade Log', hint: 'Search & filter all executions', icon: ListOrdered },
  { id: 'reports', label: 'Go to Trading Report', hint: 'Monthly statement & PDF print', icon: FileText },
  { id: 'parrot', label: 'Go to Parrot AI', hint: 'Scan trades, detect collisions & ask questions', icon: Sparkles },
  { id: 'settings', label: 'Go to Settings', hint: 'Themes, Google Drive & backups', icon: Settings },
];

export function CommandPalette() {
  const open = useTradeStore((s) => s.commandPaletteOpen);
  const setOpen = useTradeStore((s) => s.setCommandPaletteOpen);
  const setActiveView = useTradeStore((s) => s.setActiveView);
  const setImportModalOpen = useTradeStore((s) => s.setImportModalOpen);
  const setSelectedJournalDate = useTradeStore((s) => s.setSelectedJournalDate);
  const trades = useTradeStore((s) => s.trades);
  const currency = useTradeStore((s) => s.currency);

  const [query, setQuery] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(!open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setOpen]);

  const q = query.trim().toLowerCase();

  const matchingViews = useMemo(() => {
    if (!q) return NAV_COMMANDS;
    return NAV_COMMANDS.filter(
      (v) => v.label.toLowerCase().includes(q) || v.hint.toLowerCase().includes(q)
    );
  }, [q]);

  const matchingTrades = useMemo(() => {
    if (!q) return trades.slice(0, 5);
    return trades
      .filter(
        (t) =>
          t.symbol.toLowerCase().includes(q) ||
          (t.ticket && t.ticket.toLowerCase().includes(q)) ||
          t.closeTime.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [q, trades]);

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery('');
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" />
        <Dialog.Content className="fixed top-[18%] left-1/2 z-50 w-[92vw] max-w-lg -translate-x-1/2 overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-card)] shadow-2xl">
          <Dialog.Title className="sr-only">Quick Command Palette</Dialog.Title>
          <div className="flex items-center gap-3 border-b border-[var(--border-color)] px-4 py-3.5">
            <Search className="h-4 w-4 text-[var(--text-muted)]" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search views, symbols, or tickets..."
              className="w-full bg-transparent text-sm text-[var(--text-main)] outline-none placeholder:text-[var(--text-dim)]"
            />
            <kbd className="rounded border border-[var(--border-color)] bg-[var(--bg-lowest)] px-1.5 py-0.5 font-mono-num text-[10px] text-[var(--text-dim)]">
              ESC
            </kbd>
          </div>

          <div className="max-h-[360px] overflow-y-auto p-2">
            {matchingViews.length > 0 && (
              <div className="mb-2">
                <div className="px-2.5 py-1 text-[10px] font-bold tracking-wider text-[var(--text-dim)] uppercase">
                  Navigation
                </div>
                {matchingViews.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveView(item.id);
                        setOpen(false);
                      }}
                      className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-[var(--bg-card-hover)]"
                    >
                      <span className="flex items-center gap-2.5 font-medium text-[var(--text-main)]">
                        <Icon className="h-4 w-4 text-[var(--accent-primary)]" />
                        {item.label}
                      </span>
                      <span className="text-xs text-[var(--text-dim)]">{item.hint}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setImportModalOpen(true);
              }}
              className="mb-2 flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-medium text-[var(--text-main)] transition-colors hover:bg-[var(--bg-card-hover)]"
            >
              <Upload className="h-4 w-4 text-[var(--profit)]" />
              <span>Import CSV / MT5 Excel Report</span>
            </button>

            {matchingTrades.length > 0 && (
              <div>
                <div className="px-2.5 py-1 text-[10px] font-bold tracking-wider text-[var(--text-dim)] uppercase">
                  {q ? 'Matching Trades' : 'Recent Executions'}
                </div>
                {matchingTrades.map((t) => {
                  const pnl = t.netPnl ?? t.profit;
                  const dateKey = (t.closeTime || t.openTime || '').slice(0, 10);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        if (dateKey) {
                          setSelectedJournalDate(dateKey);
                        } else {
                          setActiveView('tradelog');
                        }
                      }}
                      className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition-colors hover:bg-[var(--bg-card-hover)]"
                    >
                      <span className="flex items-center gap-2">
                        <span className="font-mono-num font-bold text-[var(--text-main)]">
                          {t.symbol}
                        </span>
                        <span className="uppercase text-[var(--text-muted)]">{t.type}</span>
                        <span className="text-[var(--text-dim)]">{formatDateShort(t.closeTime)}</span>
                      </span>
                      <span
                        className={`font-mono-num font-bold ${
                          pnl >= 0 ? 'text-[var(--profit)]' : 'text-[var(--loss)]'
                        }`}
                      >
                        {formatCurrency(pnl, currency)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
