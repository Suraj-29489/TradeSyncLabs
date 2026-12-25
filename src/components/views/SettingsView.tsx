'use client';

import { useEffect, useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Check, Cloud, Download, Pencil, Plus, RefreshCw, Trash2, Wallet, X } from 'lucide-react';
import { computeMetrics, filterTrades } from '@/lib/analytics';
import { formatCurrency, formatDateShort } from '@/lib/utils';
import { useTradeStore } from '@/store/useTradeStore';
import type { CurrencyCode, ThemeId, TradingAccount } from '@/types/trade';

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
  const deleteBackup = useTradeStore((s) => s.deleteBackup);
  const trades = useTradeStore((s) => s.trades);
  const accounts = useTradeStore((s) => s.accounts);
  const addAccount = useTradeStore((s) => s.addAccount);
  const updateAccount = useTradeStore((s) => s.updateAccount);
  const deleteAccount = useTradeStore((s) => s.deleteAccount);
  const clearAllTrades = useTradeStore((s) => s.clearAllTrades);
  const signOut = useTradeStore((s) => s.signOut);

  const [capInput, setCapInput] = useState(startingCapital ? String(startingCapital) : '');
  const [addAccountOpen, setAddAccountOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newBroker, setNewBroker] = useState('Exness');
  const [newCurrency, setNewCurrency] = useState<CurrencyCode>('USD');
  const [newBalance, setNewBalance] = useState('');

  const [editTarget, setEditTarget] = useState<TradingAccount | null>(null);
  const [editName, setEditName] = useState('');
  const [editBroker, setEditBroker] = useState('');
  const [editCurrency, setEditCurrency] = useState<CurrencyCode>('USD');
  const [editBalance, setEditBalance] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<TradingAccount | null>(null);
  const [deleteMode, setDeleteMode] = useState<'reassign' | 'purge'>('reassign');
  const [reassignToId, setReassignToId] = useState<string>('');

  // Keep Starting Account Equity input synced when switching/editing accounts
  useEffect(() => {
    setCapInput(startingCapital ? String(startingCapital) : '');
  }, [startingCapital]);

  const openEditModal = (acc: TradingAccount) => {
    setEditTarget(acc);
    setEditName(acc.name);
    setEditBroker(acc.broker);
    setEditCurrency(acc.currency);
    setEditBalance(acc.startingBalance > 0 ? String(acc.startingBalance) : '');
  };

  const handleSaveEdit = async () => {
    if (!editTarget || !editName.trim()) return;
    const id = editTarget.id;
    const patch = {
      name: editName.trim(),
      broker: editBroker.trim() || 'Exness',
      currency: editCurrency,
      startingBalance: parseFloat(editBalance) || 0,
    };
    setEditTarget(null);
    try {
      await updateAccount(id, patch);
    } catch {
      // toast handled in store
    }
  };

  const accountSummaries = useMemo(() => {
    return accounts.map((acc) => {
      const accTrades = filterTrades(trades, acc.id, { mode: 'all' });
      const m = computeMetrics(accTrades);
      return { account: acc, metrics: m };
    });
  }, [accounts, trades]);

  const handleCreateAccount = async () => {
    const trimmedName = newName.trim();
    if (!trimmedName) return;
    const payload = {
      name: trimmedName,
      broker: newBroker.trim() || 'Exness',
      currency: newCurrency,
      startingBalance: parseFloat(newBalance) || 0,
    };
    setAddAccountOpen(false);
    setNewName('');
    setNewBroker('Exness');
    setNewCurrency('USD');
    setNewBalance('');
    try {
      await addAccount(payload);
    } catch {
      // toast already handled in store
    }
  };

  const openDeleteModal = (acc: TradingAccount) => {
    const others = accounts.filter((a) => a.id !== acc.id);
    setDeleteTarget(acc);
    if (others.length > 0) {
      setDeleteMode('reassign');
      setReassignToId(others[0].id);
    } else {
      setDeleteMode('purge');
      setReassignToId('');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const targetId = deleteTarget.id;
    const mode = deleteMode === 'reassign' && reassignToId ? { reassignTo: reassignToId } : 'purge';
    setDeleteTarget(null);
    try {
      await deleteAccount(targetId, mode);
    } catch {
      // toast already handled in store
    }
  };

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

          {/* Accounts Sub-section */}
          <div className="pt-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-main)]">
                  <Wallet className="h-4 w-4 text-[var(--accent-primary)]" />
                  <span>Accounts ({accounts.length})</span>
                </div>
                <div className="text-xs text-[var(--text-muted)]">
                  Manage trading accounts, brokers, and per-account trade attribution
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAddAccountOpen(true)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-on-primary)] transition-opacity hover:opacity-90"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Account</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {accountSummaries.map(({ account, metrics: m }) => (
                <div
                  key={account.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-lowest)] p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-display text-sm font-bold text-[var(--text-main)]">
                          {account.name}
                        </span>
                        <span className="rounded border border-[var(--border-color)] bg-[var(--bg-card)] px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-[var(--text-muted)]">
                          {account.currency}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--text-dim)]">
                        {account.broker} &bull; Start:{' '}
                        {formatCurrency(account.startingBalance, account.currency, { signed: false })}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(account)}
                        aria-label={`Edit ${account.name}`}
                        title="Edit account settings"
                        className="cursor-pointer rounded-lg p-1.5 text-[var(--text-dim)] transition-colors hover:bg-[var(--bg-card-hover)] hover:text-[var(--text-main)]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {accounts.length > 1 && (
                        <button
                          type="button"
                          onClick={() => openDeleteModal(account)}
                          aria-label={`Delete ${account.name}`}
                          title="Delete account"
                          className="cursor-pointer rounded-lg p-1.5 text-[var(--text-dim)] transition-colors hover:bg-[var(--loss-bg)] hover:text-[var(--loss)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 border-t border-[var(--border-subtle)] pt-2.5 text-xs">
                    <div>
                      <div className="text-[10px] text-[var(--text-dim)] uppercase">Trades</div>
                      <div className="font-mono-num font-bold text-[var(--text-main)]">{m.totalTrades}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--text-dim)] uppercase">Win %</div>
                      <div className="font-mono-num font-bold text-[var(--text-main)]">
                        {m.winRate.toFixed(1)}%
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-[var(--text-dim)] uppercase">Net P&amp;L</div>
                      <div
                        className={`font-mono-num font-bold ${
                          m.netPnl >= 0 ? 'text-[var(--profit)]' : 'text-[var(--loss)]'
                        }`}
                      >
                        {formatCurrency(m.netPnl, account.currency)}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Add Account Modal */}
      <Dialog.Root open={addAccountOpen} onOpenChange={setAddAccountOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-card)] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--border-color)] px-5 py-4">
              <Dialog.Title className="font-display text-sm font-bold tracking-wider text-[var(--text-main)] uppercase">
                Add Trading Account
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="cursor-pointer rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-card-hover)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>
            <div className="space-y-3.5 p-5 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-[var(--text-muted)]">Account Name</label>
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Exness Raw Spread"
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-[var(--text-muted)]">Broker</label>
                  <input
                    value={newBroker}
                    onChange={(e) => setNewBroker(e.target.value)}
                    placeholder="Exness"
                    className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[var(--text-muted)]">Currency</label>
                  <select
                    value={newCurrency}
                    onChange={(e) => setNewCurrency(e.target.value as CurrencyCode)}
                    className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
                  >
                    <option value="USD">USD ($)</option>
                    <option value="INR">INR (₹)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[var(--text-muted)]">Starting Balance</label>
                <input
                  type="number"
                  value={newBalance}
                  onChange={(e) => setNewBalance(e.target.value)}
                  placeholder="e.g. 10000"
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 font-mono-num text-xs text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddAccountOpen(false)}
                  className="cursor-pointer rounded-lg border border-[var(--border-color)] px-3.5 py-2 font-semibold text-[var(--text-muted)] hover:text-[var(--text-main)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleCreateAccount()}
                  disabled={!newName.trim()}
                  className="cursor-pointer rounded-lg bg-[var(--accent-primary)] px-4 py-2 font-semibold text-[var(--accent-on-primary)] disabled:opacity-40"
                >
                  Create Account
                </button>
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Edit Account Modal */}
      <Dialog.Root open={Boolean(editTarget)} onOpenChange={(o) => !o && setEditTarget(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-card)] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--border-color)] px-5 py-4">
              <Dialog.Title className="font-display text-sm font-bold tracking-wider text-[var(--text-main)] uppercase">
                Edit Account Settings
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="cursor-pointer rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-card-hover)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>
            <div className="space-y-3.5 p-5 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-[var(--text-muted)]">Account Name</label>
                <input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Account name"
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-[var(--text-muted)]">Broker</label>
                  <input
                    value={editBroker}
                    onChange={(e) => setEditBroker(e.target.value)}
                    placeholder="Exness"
                    className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[var(--text-muted)]">Currency</label>
                  <select
                    value={editCurrency}
                    onChange={(e) => setEditCurrency(e.target.value as CurrencyCode)}
                    className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
                  >
                    <option value="USD">USD ($)</option>
                    <option value="INR">INR (₹)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[var(--text-muted)]">Starting Balance</label>
                <input
                  type="number"
                  value={editBalance}
                  onChange={(e) => setEditBalance(e.target.value)}
                  placeholder="e.g. 10000"
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 font-mono-num text-xs text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="cursor-pointer rounded-lg border border-[var(--border-color)] px-3.5 py-2 font-semibold text-[var(--text-muted)] hover:text-[var(--text-main)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveEdit()}
                  disabled={!editName.trim()}
                  className="cursor-pointer rounded-lg bg-[var(--accent-primary)] px-4 py-2 font-semibold text-[var(--accent-on-primary)] disabled:opacity-40"
                >
                  Save Changes
                </button>
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Delete Account Confirmation Modal */}
      <Dialog.Root open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-card)] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--border-color)] px-5 py-4">
              <Dialog.Title className="font-display text-sm font-bold tracking-wider text-[var(--loss)] uppercase">
                Delete Account
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="cursor-pointer rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-card-hover)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>
            <div className="space-y-4 p-5 text-xs">
              <p className="text-[var(--text-muted)]">
                Delete <strong className="text-[var(--text-main)]">{deleteTarget?.name}</strong>? Choose what to do
                with trades linked to this account:
              </p>

              <div className="space-y-2">
                {accounts.filter((a) => a.id !== deleteTarget?.id).length > 0 && (
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-lowest)] p-3">
                    <input
                      type="radio"
                      name="deleteMode"
                      checked={deleteMode === 'reassign'}
                      onChange={() => setDeleteMode('reassign')}
                      className="mt-0.5"
                    />
                    <div className="flex-1">
                      <div className="font-semibold text-[var(--text-main)]">Reassign trades to another account</div>
                      {deleteMode === 'reassign' && (
                        <select
                          value={reassignToId}
                          onChange={(e) => setReassignToId(e.target.value)}
                          className="mt-2 w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-2.5 py-1.5 text-xs text-[var(--text-main)] outline-none"
                        >
                          {accounts
                            .filter((a) => a.id !== deleteTarget?.id)
                            .map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name} ({a.broker})
                              </option>
                            ))}
                        </select>
                      )}
                    </div>
                  </label>
                )}

                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--loss-border)] bg-[var(--loss-bg)] p-3">
                  <input
                    type="radio"
                    name="deleteMode"
                    checked={deleteMode === 'purge'}
                    onChange={() => setDeleteMode('purge')}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-semibold text-[var(--loss)]">Delete all trades in this account</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Permanently remove all trades in this account.
                    </div>
                  </div>
                </label>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="cursor-pointer rounded-lg border border-[var(--border-color)] px-3.5 py-2 font-semibold text-[var(--text-muted)] hover:text-[var(--text-main)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmDelete()}
                  className="cursor-pointer rounded-lg bg-[var(--loss)] px-4 py-2 font-bold text-white"
                >
                  Confirm Delete
                </button>
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Google Drive Cloud Storage & Backups */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xs font-bold tracking-wider text-[var(--text-main)] uppercase">
              Google Account &amp; Google Drive Cloud Storage
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Per-user cloud storage in <code>My Drive / TradeSync Labs /</code> (isolated by Google account)
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono-num text-[10px] font-bold uppercase ${
              cloudStatus.status === 'syncing'
                ? 'border-[var(--accent-primary)]/40 bg-[var(--bg-nav-selected)] text-[var(--accent-primary)]'
                : cloudStatus.status === 'error' || cloudStatus.status === 'offline'
                  ? 'border-[var(--loss-border)] bg-[var(--loss-bg)] text-[var(--loss)]'
                  : 'border-[var(--profit-border)] bg-[var(--profit-bg)] text-[var(--profit)]'
            }`}
          >
            {cloudStatus.status === 'syncing' && <RefreshCw className="h-3 w-3 animate-spin" />}
            <span>{isAuthenticated ? (cloudStatus.status === 'syncing' ? 'SYNCING' : cloudStatus.status) : 'LOCAL ONLY'}</span>
          </span>
        </div>

        <div className="divide-y divide-[var(--border-subtle)]">
          <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div>
              <div className="text-sm font-semibold text-[var(--text-main)]">
                {user?.email || 'Not signed in'}
              </div>
              <div className="text-xs text-[var(--text-muted)]">
                Folder path: <code>My Drive / TradeSync Labs / User Data/</code>, <code>Backups/</code>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5 font-mono-num text-[10px] font-semibold">
                <span className="rounded-md border border-[var(--profit-border)] bg-[var(--profit-bg)] px-2 py-0.5 text-[var(--profit)]">
                  trades.json &bull; {trades.length}
                </span>
                <span className="rounded-md border border-[var(--border-color)] bg-[var(--bg-lowest)] px-2 py-0.5 text-[var(--text-main)]">
                  accounts.json &bull; {accounts.length}
                </span>
                <span className="rounded-md border border-[var(--border-color)] bg-[var(--bg-lowest)] px-2 py-0.5 text-[var(--text-muted)]">
                  account_settings.json &bull; {accounts.length}
                </span>
                <span className="rounded-md border border-[var(--border-color)] bg-[var(--bg-lowest)] px-2 py-0.5 text-[var(--text-muted)]">
                  app_settings.json
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {isAuthenticated && (
                <>
                  <button
                    type="button"
                    disabled={cloudStatus.status === 'syncing'}
                    onClick={() => void syncWithDrive().then(() => useTradeStore.getState().fetchBackups())}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-main)] disabled:opacity-60"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${cloudStatus.status === 'syncing' ? 'animate-spin text-[var(--accent-primary)]' : ''}`} />
                    <span>{cloudStatus.status === 'syncing' ? 'Syncing…' : 'Sync Now'}</span>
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
                    No backup snapshots found in My Drive / TradeSync Labs / Backups.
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
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void restoreBackup(b.id)}
                          className="cursor-pointer rounded border border-[var(--border-color)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-main)] hover:bg-[var(--bg-elevated)]"
                        >
                          Restore
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`Delete backup "${b.name}" from Google Drive?`)) {
                              void deleteBackup(b.id);
                            }
                          }}
                          aria-label={`Delete ${b.name}`}
                          className="cursor-pointer rounded border border-[var(--loss-border)] bg-[var(--loss-bg)] p-1 text-[var(--loss)] hover:opacity-85"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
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
              <div className="text-sm font-bold text-[var(--loss)]">Delete All Local Trades</div>
              <div className="text-xs text-[var(--text-muted)]">
                Permanently remove all locally stored trades from this browser
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (window.confirm('Delete all locally stored trades?')) {
                  void clearAllTrades();
                }
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--loss)] px-3 py-1.5 text-xs font-bold text-white"
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete Data
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
