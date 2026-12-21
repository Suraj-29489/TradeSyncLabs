'use client';

import { create } from 'zustand';
import { computeMetrics, filterTrades } from '@/lib/analytics';
import {
  DEFAULT_ACCOUNTS,
  loadAccountsFromStorage,
  loadCurrencyPreference,
  loadDayJournals,
  loadLastAccountId,
  loadStartingCapital,
  loadThemePreference,
  loadTradesFromStorage,
  mergeTradesDeduplicated,
  normalizeAccounts,
  saveAccountsToStorage,
  saveCurrencyPreference,
  saveDayJournals,
  saveLastAccountId,
  saveStartingCapital,
  saveThemePreference,
  saveTradesToStorage,
} from '@/lib/storage';
import type {
  AccountFilter,
  AuthUser,
  BackupEntry,
  CloudStatus,
  CurrencyCode,
  DateRangeFilter,
  DayJournalEntry,
  ThemeId,
  Trade,
  TradeMetrics,
  TradingAccount,
  ViewName,
} from '@/types/trade';

const GATEWAY_APP_KEY = 'tradesync_active_app';
export const CANDLEBOOK_URL = 'https://candlebook-rho.vercel.app/';

interface TradeStoreState {
  // Boot & Auth
  initialized: boolean;
  authLoading: boolean;
  isAuthenticated: boolean;
  user: AuthUser | null;
  gatewayOpen: boolean;

  // Navigation & UI
  activeView: ViewName;
  sidebarCollapsed: boolean;
  commandPaletteOpen: boolean;
  importModalOpen: boolean;
  pendingImportFile: File | null;
  selectedJournalDate: string | null;
  toast: { message: string; type: 'success' | 'error' | 'info' } | null;

  // Theme & Preferences
  theme: ThemeId;
  currency: CurrencyCode;
  startingCapital: number | null;

  // Filters & Data
  accounts: TradingAccount[];
  selectedAccount: AccountFilter;
  selectedAccountId: AccountFilter;
  dateRange: DateRangeFilter;
  trades: Trade[];
  filteredTrades: Trade[];
  metrics: TradeMetrics;
  dayJournals: Record<string, DayJournalEntry>;

  // Cloud Sync
  cloudStatus: CloudStatus;
  backups: BackupEntry[];

  // Actions
  boot: () => Promise<void>;
  signInWithGoogle: () => void;
  signOut: () => Promise<void>;
  enterTradeSync: () => void;
  openGatewayHub: () => void;
  openCandlebook: () => void;

  setActiveView: (view: ViewName) => void;
  toggleSidebar: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setImportModalOpen: (open: boolean) => void;
  setPendingImportFile: (file: File | null) => void;
  setSelectedJournalDate: (dateKey: string | null) => void;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;

  setTheme: (theme: ThemeId) => void;
  setCurrency: (currency: CurrencyCode) => void;
  setStartingCapital: (capital: number | null) => void;
  setSelectedAccount: (account: AccountFilter) => void;
  setSelectedAccountId: (accountId: AccountFilter) => void;
  setDateRange: (range: DateRangeFilter) => void;

  addAccount: (input: {
    name: string;
    broker: string;
    currency: CurrencyCode;
    startingBalance: number;
  }) => Promise<TradingAccount>;
  updateAccount: (
    accountId: string,
    patch: Partial<Pick<TradingAccount, 'name' | 'broker' | 'currency' | 'startingBalance'>>
  ) => Promise<void>;
  deleteAccount: (
    accountId: string,
    mode: 'purge' | { reassignTo: string }
  ) => Promise<void>;

  importTrades: (incoming: Trade[], sourceLabel?: string) => Promise<number>;
  addTrade: (trade: Trade) => Promise<void>;
  updateTradeNote: (tradeId: string, note: string, tags?: string[]) => Promise<void>;
  deleteTrade: (id: string) => Promise<void>;
  clearAllTrades: () => Promise<void>;
  saveDayJournal: (entry: DayJournalEntry) => void;

  syncWithDrive: () => Promise<void>;
  pushSnapshotToDrive: () => Promise<void>;
  fetchBackups: () => Promise<void>;
  createBackup: () => Promise<void>;
  restoreBackup: (fileId: string) => Promise<void>;
}

const emptyMetrics = computeMetrics([]);

function recompute(trades: Trade[], account: AccountFilter, dateRange: DateRangeFilter) {
  const filtered = filterTrades(trades, account, dateRange);
  return {
    filteredTrades: filtered,
    metrics: computeMetrics(filtered),
  };
}

export const useTradeStore = create<TradeStoreState>((set, get) => ({
  initialized: false,
  authLoading: true,
  isAuthenticated: false,
  user: null,
  gatewayOpen: false,

  activeView: 'dashboard',
  sidebarCollapsed: false,
  commandPaletteOpen: false,
  importModalOpen: false,
  pendingImportFile: null,
  selectedJournalDate: null,
  toast: null,

  theme: 'classic',
  currency: 'USD',
  startingCapital: null,

  accounts: DEFAULT_ACCOUNTS,
  selectedAccount: 'all',
  selectedAccountId: 'all',
  dateRange: { mode: 'all' },
  trades: [],
  filteredTrades: [],
  metrics: emptyMetrics,
  dayJournals: {},

  cloudStatus: { isCloudActive: false, status: 'local' },
  backups: [],

  showToast(message, type = 'info') {
    set({ toast: { message, type } });
    setTimeout(() => {
      if (get().toast?.message === message) {
        set({ toast: null });
      }
    }, 3500);
  },

  async boot() {
    if (get().initialized) return;

    const theme = loadThemePreference();
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', theme);
    }

    let sidebarCollapsed = false;
    try {
      sidebarCollapsed = localStorage.getItem('tradefourge_sidebar_collapsed') === 'true';
    } catch {}

    set({ theme, sidebarCollapsed, initialized: true, authLoading: true });

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 6000) : null;

    try {
      const res = await fetch('/api/auth/session', {
        cache: 'no-store',
        signal: controller?.signal,
      });
      const data = await res.json();
      if (res.ok && data?.authenticated && data?.user) {
        const user: AuthUser = data.user;
        const localTrades = loadTradesFromStorage(user.sub);
        const accounts = loadAccountsFromStorage(user.sub);
        const currency = loadCurrencyPreference(user.sub);
        const dayJournals = loadDayJournals(user.sub);

        const savedAccId = loadLastAccountId(user.sub);
        const resolvedAccId =
          savedAccId === 'all' || accounts.some((a) => a.id === savedAccId)
            ? savedAccId
            : 'all';
        if (resolvedAccId !== savedAccId) {
          saveLastAccountId(resolvedAccId, user.sub);
        }

        const accObj = resolvedAccId !== 'all' ? accounts.find((a) => a.id === resolvedAccId) : null;
        const sumCap = accounts.reduce((s, a) => s + (a.startingBalance > 0 ? a.startingBalance : 0), 0);
        const startingCapital =
          accObj
            ? accObj.startingBalance > 0
              ? accObj.startingBalance
              : null
            : sumCap > 0
              ? sumCap
              : loadStartingCapital(user.sub);

        const { filteredTrades, metrics } = recompute(localTrades, resolvedAccId, get().dateRange);

        let activeApp: string | null = null;
        try {
          activeApp = sessionStorage.getItem(GATEWAY_APP_KEY);
        } catch {}

        set({
          authLoading: false,
          isAuthenticated: true,
          user,
          gatewayOpen: activeApp !== 'tradesync',
          accounts,
          selectedAccount: resolvedAccId,
          selectedAccountId: resolvedAccId,
          trades: localTrades,
          filteredTrades,
          metrics,
          currency,
          startingCapital,
          dayJournals,
          cloudStatus: { isCloudActive: true, status: 'syncing' },
        });

        // Background single-fetch hydration from Google Drive
        void get().syncWithDrive();
        void get().fetchBackups();
        return;
      }
    } catch {
      // Fall through to unauthenticated login gate
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }

    // Unauthenticated state: still load local fallback for offline preview if needed
    try {
      const anonTrades = loadTradesFromStorage(null);
      const anonAccounts = loadAccountsFromStorage(null);
      const savedAccId = loadLastAccountId(null);
      const resolvedAccId =
        savedAccId === 'all' || anonAccounts.some((a) => a.id === savedAccId)
          ? savedAccId
          : 'all';
      const { filteredTrades, metrics } = recompute(anonTrades, resolvedAccId, get().dateRange);
      set({
        authLoading: false,
        isAuthenticated: false,
        user: null,
        gatewayOpen: false,
        accounts: anonAccounts,
        selectedAccount: resolvedAccId,
        selectedAccountId: resolvedAccId,
        trades: anonTrades,
        filteredTrades,
        metrics,
        currency: loadCurrencyPreference(null),
        startingCapital: loadStartingCapital(null),
        dayJournals: loadDayJournals(null),
      });
    } catch {
      set({
        authLoading: false,
        isAuthenticated: false,
        user: null,
        gatewayOpen: false,
      });
    }
  },

  signInWithGoogle() {
    try {
      sessionStorage.removeItem(GATEWAY_APP_KEY);
    } catch {}
    if (typeof window !== 'undefined') {
      window.location.href = '/api/auth/google?remember=1';
    }
  },

  async signOut() {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {}
    try {
      sessionStorage.removeItem(GATEWAY_APP_KEY);
    } catch {}
    set({
      isAuthenticated: false,
      user: null,
      gatewayOpen: false,
      cloudStatus: { isCloudActive: false, status: 'local' },
    });
  },

  enterTradeSync() {
    try {
      sessionStorage.setItem(GATEWAY_APP_KEY, 'tradesync');
    } catch {}
    set({ gatewayOpen: false, activeView: 'dashboard' });
  },

  openGatewayHub() {
    try {
      sessionStorage.removeItem(GATEWAY_APP_KEY);
    } catch {}
    set({ gatewayOpen: true });
  },

  openCandlebook() {
    let url = CANDLEBOOK_URL;
    try {
      const u = new URL(CANDLEBOOK_URL);
      u.searchParams.set('source', 'tradesync_labs');
      const email = get().user?.email;
      if (email) u.searchParams.set('login_hint', email);
      url = u.toString();
    } catch {}
    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  },

  setActiveView(view) {
    set({ activeView: view });
  },

  toggleSidebar() {
    const next = !get().sidebarCollapsed;
    set({ sidebarCollapsed: next });
    try {
      localStorage.setItem('tradefourge_sidebar_collapsed', String(next));
    } catch {}
  },

  setCommandPaletteOpen(open) {
    set({ commandPaletteOpen: open });
  },

  setImportModalOpen(open) {
    set({ importModalOpen: open });
  },

  setPendingImportFile(file) {
    set({ pendingImportFile: file });
  },

  setSelectedJournalDate(dateKey) {
    set({ selectedJournalDate: dateKey });
  },

  setTheme(theme) {
    saveThemePreference(theme);
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', theme);
    }
    set({ theme });
  },

  setCurrency(currency) {
    saveCurrencyPreference(currency, get().user?.sub);
    set({ currency });
  },

  setStartingCapital(capital) {
    const sub = get().user?.sub;
    const selected = get().selectedAccount;
    const safeVal = capital !== null && Number.isFinite(capital) && capital > 0 ? capital : 0;

    if (selected && selected !== 'all') {
      const nextAccounts = get().accounts.map((a) =>
        a.id === selected ? { ...a, startingBalance: safeVal } : a
      );
      saveAccountsToStorage(nextAccounts, sub);
      set({ accounts: nextAccounts, startingCapital: safeVal > 0 ? safeVal : null });
      if (get().isAuthenticated) {
        void get().pushSnapshotToDrive();
      }
      return;
    }

    saveStartingCapital(capital, sub);
    set({ startingCapital: capital });
  },

  setSelectedAccount(account) {
    const { filteredTrades, metrics } = recompute(get().trades, account, get().dateRange);
    const sub = get().user?.sub;
    saveLastAccountId(account, sub);
    const accounts = get().accounts;
    let nextCapital: number | null = null;
    if (account && account !== 'all') {
      const acc = accounts.find((a) => a.id === account);
      nextCapital = acc && acc.startingBalance > 0 ? acc.startingBalance : null;
    } else {
      const sum = accounts.reduce((s, a) => s + (a.startingBalance > 0 ? a.startingBalance : 0), 0);
      nextCapital = sum > 0 ? sum : loadStartingCapital(sub);
    }
    set({
      selectedAccount: account,
      selectedAccountId: account,
      filteredTrades,
      metrics,
      startingCapital: nextCapital,
    });
  },

  setSelectedAccountId(accountId) {
    get().setSelectedAccount(accountId);
  },

  setDateRange(range) {
    const { filteredTrades, metrics } = recompute(get().trades, get().selectedAccount, range);
    set({ dateRange: range, filteredTrades, metrics });
  },

  async addAccount(input) {
    const sub = get().user?.sub;
    const slug = input.name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'account';
    const newAccount: TradingAccount = {
      id: `${slug}_${Date.now().toString(36)}`,
      name: input.name.trim(),
      broker: input.broker.trim() || 'Exness',
      currency: input.currency,
      startingBalance: Number.isFinite(input.startingBalance) ? Math.max(0, input.startingBalance) : 0,
      createdAt: new Date().toISOString(),
    };
    const nextAccounts = [...get().accounts, newAccount];
    saveAccountsToStorage(nextAccounts, sub);
    set({ accounts: nextAccounts });
    get().showToast(`Added account "${newAccount.name}"`, 'success');
    if (get().isAuthenticated) {
      // Non-blocking background sync so UI modals dismiss immediately
      void get().pushSnapshotToDrive();
    }
    return newAccount;
  },

  async updateAccount(accountId, patch) {
    const sub = get().user?.sub;
    const nextAccounts = get().accounts.map((a) => {
      if (a.id !== accountId) return a;
      return {
        ...a,
        ...(patch.name !== undefined ? { name: patch.name.trim() || a.name } : {}),
        ...(patch.broker !== undefined ? { broker: patch.broker.trim() || a.broker } : {}),
        ...(patch.currency !== undefined ? { currency: patch.currency } : {}),
        ...(patch.startingBalance !== undefined
          ? {
              startingBalance: Number.isFinite(patch.startingBalance)
                ? Math.max(0, patch.startingBalance)
                : a.startingBalance,
            }
          : {}),
      };
    });
    saveAccountsToStorage(nextAccounts, sub);

    const selected = get().selectedAccount;
    let nextCapital = get().startingCapital;
    if (selected === accountId) {
      const updated = nextAccounts.find((a) => a.id === accountId);
      nextCapital = updated && updated.startingBalance > 0 ? updated.startingBalance : null;
    } else if (selected === 'all') {
      const sum = nextAccounts.reduce((s, a) => s + (a.startingBalance > 0 ? a.startingBalance : 0), 0);
      nextCapital = sum > 0 ? sum : loadStartingCapital(sub);
    }

    set({ accounts: nextAccounts, startingCapital: nextCapital });
    get().showToast('Account settings updated', 'success');
    if (get().isAuthenticated) {
      void get().pushSnapshotToDrive();
    }
  },

  async deleteAccount(accountId, mode) {
    const sub = get().user?.sub;
    const nextAccounts = get().accounts.filter((a) => a.id !== accountId);
    const nextTrades =
      mode === 'purge'
        ? get().trades.filter((t) => (t.accountId || 'exness_standard') !== accountId)
        : get().trades.map((t) =>
            (t.accountId || 'exness_standard') === accountId
              ? { ...t, accountId: mode.reassignTo }
              : t
          );

    const nextSelected = get().selectedAccount === accountId ? 'all' : get().selectedAccount;
    if (nextSelected !== get().selectedAccount) {
      saveLastAccountId(nextSelected, sub);
    }
    saveAccountsToStorage(nextAccounts, sub);
    saveTradesToStorage(nextTrades, sub);
    const { filteredTrades, metrics } = recompute(nextTrades, nextSelected, get().dateRange);
    set({
      accounts: nextAccounts,
      trades: nextTrades,
      selectedAccount: nextSelected,
      selectedAccountId: nextSelected,
      filteredTrades,
      metrics,
    });
    get().showToast(
      mode === 'purge' ? 'Account and its trades deleted' : 'Account deleted and trades reassigned',
      'info'
    );
    if (get().isAuthenticated) {
      // Non-blocking background sync so UI modals dismiss immediately
      void get().pushSnapshotToDrive();
    }
  },

  async importTrades(incoming, sourceLabel = 'CSV') {
    const { merged, addedCount } = mergeTradesDeduplicated(get().trades, incoming);
    const sub = get().user?.sub;
    saveTradesToStorage(merged, sub);
    const { filteredTrades, metrics } = recompute(merged, get().selectedAccount, get().dateRange);
    set({ trades: merged, filteredTrades, metrics });
    get().showToast(`Imported ${addedCount} new trade${addedCount === 1 ? '' : 's'} from ${sourceLabel}`, 'success');
    if (get().isAuthenticated) {
      await get().pushSnapshotToDrive();
    }
    return addedCount;
  },

  async addTrade(trade) {
    const next = [trade, ...get().trades];
    saveTradesToStorage(next, get().user?.sub);
    const { filteredTrades, metrics } = recompute(next, get().selectedAccount, get().dateRange);
    set({ trades: next, filteredTrades, metrics });
    get().showToast(`Added ${trade.symbol} trade`, 'success');
    if (get().isAuthenticated) {
      await get().syncWithDrive();
    }
  },

  async updateTradeNote(tradeId, note, tags) {
    const next = get().trades.map((t) => {
      if (t.id !== tradeId && t.uid !== tradeId && t.ticket !== tradeId) return t;
      return {
        ...t,
        notes: note,
        ...(Array.isArray(tags) ? { tags } : {}),
      };
    });
    saveTradesToStorage(next, get().user?.sub);
    const { filteredTrades, metrics } = recompute(next, get().selectedAccount, get().dateRange);
    set({ trades: next, filteredTrades, metrics });
    get().showToast('Updated trade note', 'success');
    if (get().isAuthenticated) {
      await get().syncWithDrive();
    }
  },

  async deleteTrade(id) {
    const next = get().trades.filter((t) => t.id !== id && t.uid !== id);
    saveTradesToStorage(next, get().user?.sub);
    const { filteredTrades, metrics } = recompute(next, get().selectedAccount, get().dateRange);
    set({ trades: next, filteredTrades, metrics });
    get().showToast('Trade removed', 'info');
    if (get().isAuthenticated) {
      await get().syncWithDrive();
    }
  },

  async clearAllTrades() {
    saveTradesToStorage([], get().user?.sub);
    const { filteredTrades, metrics } = recompute([], get().selectedAccount, get().dateRange);
    set({ trades: [], filteredTrades, metrics });
    get().showToast('Cleared all local trade data', 'info');
  },

  saveDayJournal(entry) {
    const next = { ...get().dayJournals, [entry.dateKey]: entry };
    saveDayJournals(next, get().user?.sub);
    set({ dayJournals: next });
    get().showToast(`Saved reflection for ${entry.dateKey}`, 'success');
  },

  async syncWithDrive() {
    if (!get().isAuthenticated) return;
    set({ cloudStatus: { ...get().cloudStatus, isCloudActive: true, status: 'syncing' } });
    try {
      const res = await fetch('/api/drive/sync?mode=full', { cache: 'no-store' });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.ok) {
        const msg = data?.message || data?.code || `HTTP ${res.status}`;
        console.error('[TradeSync Drive Sync] Failed:', { status: res.status, code: data?.code, message: msg, data });
        set({
          cloudStatus: {
            isCloudActive: true,
            status: res.status === 401 || res.status === 403 ? 'offline' : 'error',
            lastError: msg,
          },
        });
        get().showToast(`Drive sync failed: ${msg}`, 'error');
        return;
      }

      // Extract trades from API response (supports both data.trades[] and data.trades.trades[])
      const remoteTrades: Trade[] = Array.isArray(data.trades)
        ? data.trades
        : Array.isArray(data.trades?.trades)
          ? data.trades.trades
          : Array.isArray(data.data?.trades)
            ? data.data.trades
            : [];

      if (data.folderExists === false) {
        console.warn('[TradeSync Drive Sync] No TradeFourge folder found in Google Drive yet.', data);
      } else if (remoteTrades.length === 0) {
        console.warn('[TradeSync Drive Sync] Folder exists but 0 trades returned from Drive.', {
          folderExists: data.folderExists,
          rootName: data.rootName,
          legacySource: data.legacySource,
          tradesType: typeof data.trades,
        });
      }

      const remoteAccountsRaw =
        data.accountsJson?.accounts || data.settings?.tradingAccounts || data.accounts;
      const remoteAccounts = Array.isArray(remoteAccountsRaw) && remoteAccountsRaw.length > 0
        ? normalizeAccounts(remoteAccountsRaw)
        : [];
      const localAccounts = get().accounts;
      // Union merge accounts so locally created accounts (e.g. demo inr) are never lost and sync to Drive
      const accountMap = new Map(remoteAccounts.map((a) => [a.id, a]));
      for (const localAcc of localAccounts) {
        if (!accountMap.has(localAcc.id)) {
          accountMap.set(localAcc.id, localAcc);
        } else {
          const rAcc = accountMap.get(localAcc.id)!;
          if ((localAcc.startingBalance || 0) > 0 && !(rAcc.startingBalance > 0)) {
            accountMap.set(localAcc.id, localAcc);
          }
        }
      }
      const mergedAccounts = normalizeAccounts(Array.from(accountMap.values()));
      saveAccountsToStorage(mergedAccounts, get().user?.sub);

      const { merged } = mergeTradesDeduplicated(get().trades, remoteTrades);
      saveTradesToStorage(merged, get().user?.sub);

      // Preserve saved selectedAccountId if it still exists in mergedAccounts
      const currentSelected = get().selectedAccount;
      const resolvedSelected =
        currentSelected === 'all' || mergedAccounts.some((a) => a.id === currentSelected)
          ? currentSelected
          : 'all';
      if (resolvedSelected !== currentSelected) {
        saveLastAccountId(resolvedSelected, get().user?.sub);
      }

      const { filteredTrades, metrics } = recompute(merged, resolvedSelected, get().dateRange);

      set({
        accounts: mergedAccounts,
        selectedAccount: resolvedSelected,
        selectedAccountId: resolvedSelected,
        trades: merged,
        filteredTrades,
        metrics,
        cloudStatus: {
          isCloudActive: true,
          status: 'synced',
          lastSyncedAt: new Date().toISOString(),
        },
      });

      // Push back if local had extra trades/accounts (e.g. demo inr) or if we just migrated to TradeSync Labs
      const needsPushBack =
        merged.length > remoteTrades.length ||
        mergedAccounts.length > remoteAccounts.length ||
        Boolean(data.migratedToTradeSyncLabs);
      if (needsPushBack) {
        void get().pushSnapshotToDrive();
      }
      if (data.migratedToTradeSyncLabs || (data.migratedBackupsCount && data.migratedBackupsCount > 0)) {
        void get().fetchBackups();
      }
    } catch (err) {
      console.error('[TradeSync Drive Sync] Network or parse error:', err);
      set({
        cloudStatus: {
          isCloudActive: true,
          status: 'offline',
          lastError: err instanceof Error ? err.message : 'Network error',
        },
      });
      get().showToast('Drive sync failed: network error', 'error');
    }
  },

  async pushSnapshotToDrive() {
    if (!get().isAuthenticated) return;
    set({ cloudStatus: { ...get().cloudStatus, isCloudActive: true, status: 'syncing' } });
    try {
      const res = await fetch('/api/drive/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'push',
          snapshot: {
            schemaVersion: 2,
            updatedAt: new Date().toISOString(),
            selectedAccountId: get().selectedAccountId,
            theme: get().theme,
            dateRangeFilter: get().dateRange,
            trades: get().trades,
            accounts: get().accounts,
            journal: get().dayJournals,
            settings: {
              currency: get().currency,
              startingCapital: get().startingCapital,
              theme: get().theme,
              selectedAccountId: get().selectedAccountId,
              dateRangeFilter: get().dateRange,
            },
          },
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        const msg = data?.message || data?.code || `HTTP ${res.status}`;
        console.error('[TradeSync Drive Push] Failed:', { status: res.status, data });
        set({
          cloudStatus: { isCloudActive: true, status: 'error', lastError: msg },
        });
        return;
      }
      set({
        cloudStatus: {
          isCloudActive: true,
          status: 'synced',
          lastSyncedAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      console.error('[TradeSync Drive Push] Network error:', err);
      set({
        cloudStatus: {
          isCloudActive: true,
          status: 'offline',
          lastError: err instanceof Error ? err.message : 'Network error',
        },
      });
    }
  },

  async fetchBackups() {
    if (!get().isAuthenticated) return;
    try {
      const res = await fetch('/api/drive/backups', { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        console.error('[TradeSync Drive Backups] List failed:', {
          status: res.status,
          code: data?.code,
          message: data?.message,
        });
        return;
      }
      if (Array.isArray(data.backups)) {
        if (data.backups.length === 0) {
          console.warn('[TradeSync Drive Backups] 0 backups returned from Drive.', { folderIds: data.folderIds });
        }
        set({ backups: data.backups });
      }
    } catch (err) {
      console.error('[TradeSync Drive Backups] Network or parse error:', err);
    }
  },

  async createBackup() {
    if (!get().isAuthenticated) return;
    try {
      const res = await fetch('/api/drive/backups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          reason: 'manual',
          snapshot: {
            schemaVersion: 2,
            updatedAt: new Date().toISOString(),
            selectedAccountId: get().selectedAccountId,
            theme: get().theme,
            dateRangeFilter: get().dateRange,
            trades: get().trades,
            accounts: get().accounts,
            journal: get().dayJournals,
            settings: {
              currency: get().currency,
              startingCapital: get().startingCapital,
              theme: get().theme,
              selectedAccountId: get().selectedAccountId,
              dateRangeFilter: get().dateRange,
            },
          },
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        get().showToast('Saved snapshot to My Drive / TradeSync Labs / Backups', 'success');
        await get().fetchBackups();
      } else {
        const msg = data?.message || data?.code || `HTTP ${res.status}`;
        console.error('[TradeSync Drive Backup Create] Failed:', { status: res.status, data });
        get().showToast(`Backup failed: ${msg}`, 'error');
      }
    } catch (err) {
      console.error('[TradeSync Drive Backup Create] Network error:', err);
      get().showToast('Backup failed', 'error');
    }
  },

  async restoreBackup(fileId) {
    if (!get().isAuthenticated) return;
    try {
      const res = await fetch('/api/drive/backups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'restore', fileId }),
      });
      const data = await res.json().catch(() => null);
      const restoredTrades: Trade[] = Array.isArray(data?.restoredSnapshot?.trades)
        ? data.restoredSnapshot.trades
        : Array.isArray(data?.trades)
          ? data.trades
          : [];
      if (res.ok && data?.ok && restoredTrades.length >= 0 && (data.restoredSnapshot || Array.isArray(data.trades))) {
        const restoredAccounts = Array.isArray(data?.restoredSnapshot?.accounts)
          ? normalizeAccounts(data.restoredSnapshot.accounts)
          : get().accounts;
        saveAccountsToStorage(restoredAccounts, get().user?.sub);
        saveTradesToStorage(restoredTrades, get().user?.sub);
        const { filteredTrades, metrics } = recompute(restoredTrades, get().selectedAccount, get().dateRange);
        set({
          accounts: restoredAccounts,
          trades: restoredTrades,
          filteredTrades,
          metrics,
          cloudStatus: {
            isCloudActive: true,
            status: 'synced',
            lastSyncedAt: new Date().toISOString(),
          },
        });
        get().showToast(`Restored ${restoredTrades.length} trades from backup`, 'success');
        await get().fetchBackups();
      } else {
        const msg = data?.message || data?.code || `HTTP ${res.status}`;
        console.error('[TradeSync Drive Restore] Failed:', { status: res.status, data });
        get().showToast(`Restore failed: ${msg}`, 'error');
      }
    } catch (err) {
      console.error('[TradeSync Drive Restore] Network error:', err);
      get().showToast('Restore failed', 'error');
    }
  },
}));
