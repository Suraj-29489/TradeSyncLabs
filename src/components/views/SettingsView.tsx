'use client';

import { useEffect, useState } from 'react';
import { Check, Cloud, Download, RefreshCw, Trash2 } from 'lucide-react';
import { formatDateShort } from '@/lib/utils';
import { useTradeStore } from '@/store/useTradeStore';
import type { ThemeId } from '@/types/trade';

const THEME_CARDS: Array<{
  id: ThemeId;
  name: string;
  desc: string;
  badge: string;
  swatches: [string, string, string];
}> = [
  {
    id: 'classic',
    name: 'Obsidian',
    desc: 'Logo-matched deep matte obsidian canvas, charcoal-slate panels & electric blue accents.',
    badge: 'Default Dark Terminal',
    swatches: ['#0B0E14', '#131922', '#3B82F6'],
  },
  {
    id: 'midnight',
    name: 'Midnight',
    desc: 'Deep navy gradients, charcoal panels, cyan borders & electric blue CTAs.',
    badge: 'Auth Terminal Aesthetic',
    swatches: ['#0B1218', '#141D24', '#60A5FA'],
  },
  {
    id: 'light',
    name: 'Light',
    desc: 'Clean off-white canvas, pure white elevated cards & accessible daylight tones.',
    badge: 'Clean Daylight Workspace',
    swatches: ['#F1F5F9', '#FFFFFF', '#2563EB'],
  },
  {
    id: 'teddy',
    name: 'Teddy',
    desc: 'Warm cream parchment, soft ivory cards & cozy espresso tones.',
    badge: 'Cozy Editorial Journal',
    swatches: ['#E6D5C1', '#EFE3D2', '#4A3222'],
  },
];

export function SettingsView() {
  const theme = useTradeStore((s) => s.theme);
  const setTheme = useTradeStore((s) => s.setTheme);
  const currency = useTradeStore((s) => s.currency);
  const setCurrency = useTradeStore((s) => s.setCurrency);
  const startingCapital = useTradeStore((s) => s.startingCapital);
  const setStartingCapital = useTradeStore((s) => s.setStartingCapital);
  const user = useTradeStore((s) => s.user);
  const isAuthenticated = useTradeStore((s) => s.isAuthenticated);
  const cloudStatus = useTradeStore((s) => s.cloudStatus);
  const backups = useTradeStore((s) => s.backups);
  const syncWithDrive = useTradeStore((s) => s.syncWithDrive);
  const fetchBackups = useTradeStore((s) => s.fetchBackups);
  const createBackup = useTradeStore((s) => s.createBackup);
  const restoreBackup = useTradeStore((s) => s.restoreBackup);
  const trades = useTradeStore((s) => s.trades);
  const clearAllTrades = useTradeStore((s) => s.clearAllTrades);
  const signOut = useTradeStore((s) => s.signOut);

  const [capInput, setCapInput] = useState(startingCapital ? String(startingCapital) : '');

  useEffect(() => {
    if (isAuthenticated) {
      void fetchBackups();
    }
  }, [isAuthenticated, fetchBackups]);

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(trades, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tradesync_trades_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Appearance & Theme */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xs font-bold tracking-wider text-[var(--text-main)] uppercase">
              Appearance &amp; Theme
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Select your workspace visual theme across charts, calendar, reports &amp; terminal surfaces
            </p>
          </div>
          <span className="rounded-full border border-[var(--border-color)] bg-[var(--bg-nav-selected)] px-2.5 py-0.5 font-mono-num text-[11px] font-semibold text-[var(--text-main)]">
            {THEME_CARDS.find((t) => t.id === theme)?.name || 'Obsidian'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          {THEME_CARDS.map((card) => {
            const active = theme === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => setTheme(card.id)}
                className={`flex cursor-pointer flex-col justify-between gap-3 rounded-xl border p-3.5 text-left transition-all ${
                  active
                    ? 'border-[var(--accent-primary)] bg-[var(--bg-card-hover)] ring-1 ring-[var(--accent-primary)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-lowest)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    {card.swatches.map((hex) => (
                      <span
                        key={hex}
                        className="h-4 w-4 rounded-full border border-white/15"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                  {active && <Check className="h-4 w-4 text-[var(--accent-primary)]" />}
                </div>
                <div>
                  <div className="font-display text-sm font-bold text-[var(--text-main)]">{card.name}</div>
                  <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-muted)]">{card.desc}</p>
                </div>
                <span className="font-mono-num text-[10px] font-semibold tracking-wider text-[var(--text-dim)] uppercase">
                  {card.badge}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Account & Display Telemetry */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
        <h2 className="mb-3 font-display text-xs font-bold tracking-wider text-[var(--text-main)] uppercase">
          Account &amp; Display Telemetry
        </h2>
        <div className="divide-y divide-[var(--border-subtle)]">
          <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div>
              <div className="text-sm font-semibold text-[var(--text-main)]">Display Currency</div>
              <div className="text-xs text-[var(--text-muted)]">Switch formatted P&amp;L between USD ($) and INR (₹)</div>
            </div>
            <div className="flex rounded-lg border border-[var(--border-color)] bg-[var(--bg-lowest)] p-0.5 text-xs">
              {(['USD', 'INR'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCurrency(c)}
                  className={`cursor-pointer rounded px-3 py-1 font-mono-num font-bold ${
                    currency === c ? 'bg-[var(--accent-primary)] text-[var(--accent-on-primary)]' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div>
              <div className="text-sm font-semibold text-[var(--text-main)]">Starting Account Equity</div>
              <div className="text-xs text-[var(--text-muted)]">Used for Net Return % and calendar percentage mode</div>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                value={capInput}
                onChange={(e) => setCapInput(e.target.value)}
                placeholder="e.g. 10000"
                className="w-32 rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 font-mono-num text-xs text-[var(--text-main)] outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const n = parseFloat(capInput);
                  setStartingCapital(Number.isFinite(n) && n > 0 ? n : null);
                }}
                className="cursor-pointer rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-main)] hover:border-[var(--border-strong)]"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Google Drive Cloud Storage & Backups */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xs font-bold tracking-wider text-[var(--text-main)] uppercase">
              Google Account &amp; Google Drive Cloud Storage
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Per-user cloud storage in <code>My Drive / TradeFourge /</code> (isolated by Google account)
            </p>
          </div>
          <span className="rounded-full border border-[var(--profit-border)] bg-[var(--profit-bg)] px-2.5 py-0.5 font-mono-num text-[10px] font-bold text-[var(--profit)] uppercase">
            {isAuthenticated ? cloudStatus.status : 'LOCAL ONLY'}
          </span>
        </div>

        <div className="divide-y divide-[var(--border-subtle)]">
          <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div>
              <div className="text-sm font-semibold text-[var(--text-main)]">
                {user?.email || 'Not signed in'}
              </div>
              <div className="text-xs text-[var(--text-muted)]">
                Folder path: <code>My Drive / TradeFourge / User Data/</code>, <code>Backups/</code>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {isAuthenticated && (
                <>
                  <button
                    type="button"
                    onClick={() => void syncWithDrive()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-main)]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Sync Now
                  </button>
                  <button
                    type="button"
                    onClick={() => void createBackup()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-on-primary)]"
                  >
                    <Cloud className="h-3.5 w-3.5" /> Create Snapshot
                  </button>
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    className="cursor-pointer rounded-lg border border-[var(--border-color)] px-3 py-1.5 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-main)]"
                  >
                    Sign Out
                  </button>
                </>
              )}
            </div>
          </div>

          {isAuthenticated && (
            <div className="py-3.5">
              <div className="mb-2 text-xs font-semibold text-[var(--text-main)]">
                Google Drive Backups ({backups.length})
              </div>
              <div className="max-h-56 divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-lg border border-[var(--border-color)] bg-[var(--bg-lowest)] pr-1">
                {backups.length === 0 ? (
                  <div className="p-4 text-center text-xs text-[var(--text-dim)]">
                    No backup snapshots found in My Drive / TradeFourge / Backups.
                  </div>
                ) : (
                  backups.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-[var(--bg-card-hover)]"
                    >
                      <div>
                        <div className="font-mono-num font-semibold text-[var(--text-main)]">{b.name}</div>
                        <div className="text-[11px] text-[var(--text-dim)]">
                          {b.createdTime ? formatDateShort(b.createdTime) : 'Snapshot'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void restoreBackup(b.id)}
                        className="cursor-pointer rounded border border-[var(--border-color)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
                      >
                        Restore
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Local Ledger & Danger Zone */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
        <h2 className="mb-3 font-display text-xs font-bold tracking-wider text-[var(--text-main)] uppercase">
          Local Ledger Storage &amp; Legal
        </h2>
        <div className="divide-y divide-[var(--border-subtle)]">
          <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div>
              <div className="text-sm font-semibold text-[var(--text-main)]">Export Full Trade Ledger</div>
              <div className="text-xs text-[var(--text-muted)]">Download all {trades.length} trades as JSON</div>
            </div>
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-main)]"
            >
              <Download className="h-3.5 w-3.5" /> Export JSON
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div className="text-xs text-[var(--text-muted)]">
              Review how TradeSync handles Google Sign-In, <code>drive.file</code> Google Drive sync, and browser storage:
            </div>
            <div className="flex items-center gap-3 text-xs font-semibold text-[var(--accent-primary)]">
              <a href="https://tradesynclabs.vercel.app/privacy-policy">Privacy Policy</a>
              <a href="https://tradesynclabs.vercel.app/terms-of-service">Terms of Service</a>
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--loss-border)] bg-[var(--loss-bg)] p-4">
            <div>
              <div className="text-sm font-bold text-[var(--loss)]">Purge All Local Trades</div>
              <div className="text-xs text-[var(--text-muted)]">
                Permanently remove all locally cached trades from this browser
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (window.confirm('Clear all locally stored trades?')) {
                  void clearAllTrades();
                }
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--loss)] px-3 py-1.5 text-xs font-bold text-white"
            >
              <Trash2 className="h-3.5 w-3.5" /> Purge Data
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
