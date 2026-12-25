'use client';

import { create } from 'zustand';
import { computeMetrics, filterTrades } from '@/lib/analytics';
import {
  DEFAULT_ACCOUNTS,
  loadAccountsFromStorage,
  loadCachedDriveFolderIds,
  loadCachedUser,
  loadCurrencyPreference,
  loadDayJournals,
  loadDeletedAccountIds,
  loadLastAccountId,
  loadParrotChats,
  loadSelectedAccountIds,
  loadStartingCapital,
  loadThemePreference,
  loadTradesFromStorage,
  mergeParrotChatStates,
  mergeTradesDeduplicated,
  normalizeAccounts,
  normalizeParrotChatState,
  saveAccountsToStorage,
  saveCachedDriveFolderIds,
  saveCachedUser,
  saveCurrencyPreference,
  saveDayJournals,
  saveDeletedAccountIds,
  saveLastAccountId,
  saveParrotChats,
  saveSelectedAccountIds,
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
  ParrotChatMessage,
  ParrotChatSession,
  ParrotTelemetryState,
  ParrotTokenUsage,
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
  deletedAccountIds: string[];
  selectedAccount: AccountFilter;
  selectedAccountId: AccountFilter;
  selectedAccountIds: string[];
  dateRange: DateRangeFilter;
  trades: Trade[];
  filteredTrades: Trade[];
  metrics: TradeMetrics;
  dayJournals: Record<string, DayJournalEntry>;
  parrotChats: ParrotChatSession[];
  activeParrotChatId: string | null;
  parrotPreferredModel: string;
  parrotTelemetry: ParrotTelemetryState;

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
  setSelectedAccountIds: (ids: string[]) => void;
  toggleAccountFilter: (accountId: string) => void;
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

  createParrotChat: (initialMessages?: ParrotChatMessage[]) => string;
  selectParrotChat: (sessionId: string) => void;
  updateParrotChatMessages: (
    sessionId: string,
    messages: ParrotChatMessage[],
    opts?: { title?: string; annoyance?: number; syncDrive?: boolean }
  ) => void;
  deleteParrotChat: (sessionId: string) => void;
  clearActiveParrotChat: () => void;
  setParrotPreferredModel: (model: string) => void;
  recordParrotUsage: (payload: {
    modelUsed: string;
    usage: ParrotTokenUsage;
    attempts?: Array<{ model: string; status: 'success' | 'failed'; latencyMs: number; error?: string }>;
  }) => void;

  syncWithDrive: () => Promise<void>;
  pushSnapshotToDrive: (opts?: { allowEmptyOverwrite?: boolean }) => Promise<void>;
  fetchBackups: () => Promise<void>;
  createBackup: () => Promise<void>;
  restoreBackup: (fileId: string) => Promise<void>;
  deleteBackup: (fileId: string) => Promise<void>;
}

const emptyMetrics = computeMetrics([]);

function recompute(
  trades: Trade[],
  account: AccountFilter | string[],
  dateRange: DateRangeFilter
) {
  const filtered = filterTrades(trades, account, dateRange);
  return {
    filteredTrades: filtered,
    metrics: computeMetrics(filtered),
  };
}

function resolveCapitalForSelection(
  accounts: TradingAccount[],
  selectedIds: string[],
  userSub?: string | null
): number | null {
  if (selectedIds.length > 0) {
    const selectedSet = new Set(selectedIds);
    const sum = accounts
      .filter((a) => selectedSet.has(a.id))
      .reduce((s, a) => s + (a.startingBalance > 0 ? a.startingBalance : 0), 0);
    return sum > 0 ? sum : null;
  }
  const sumAll = accounts.reduce((s, a) => s + (a.startingBalance > 0 ? a.startingBalance : 0), 0);
  return sumAll > 0 ? sumAll : loadStartingCapital(userSub);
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
  deletedAccountIds: [],
  selectedAccount: 'all',
  selectedAccountId: 'all',
  selectedAccountIds: [],
  dateRange: { mode: 'all' },
  trades: [],
  filteredTrades: [],
  metrics: emptyMetrics,
  dayJournals: {},
  parrotChats: [],
  activeParrotChatId: null,
  parrotPreferredModel: 'auto',
  parrotTelemetry: {
    activeModel: 'gemini-flash-lite-latest',
    lastTurnUsage: null,
    sessionTotals: { promptTokens: 0, outputTokens: 0, totalTokens: 0 },
    byModel: {
      'gemini-flash-lite-latest': {
        model: 'gemini-flash-lite-latest',
        requests: 0,
        failures: 0,
        promptTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        lastStatus: 'idle',
      },
      'gemini-flash-latest': {
        model: 'gemini-flash-latest',
        requests: 0,
        failures: 0,
        promptTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        lastStatus: 'idle',
      },
      'gemini-2.5-flash-native-audio-latest': {
        model: 'gemini-2.5-flash-native-audio-latest',
        requests: 0,
        failures: 0,
        promptTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        lastStatus: 'idle',
      },
    },
  },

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

    set({ theme, sidebarCollapsed, initialized: true });

    // Instant local-first hydration if user session was cached (zero loading spinner delay!)
    const cachedUser = loadCachedUser();
    if (cachedUser) {
      const localTrades = loadTradesFromStorage(cachedUser.sub);
      const deletedIds = loadDeletedAccountIds(cachedUser.sub);
      const deletedSet = new Set(deletedIds);
      const accounts = loadAccountsFromStorage(cachedUser.sub).filter((a) => !deletedSet.has(a.id));
      const currency = loadCurrencyPreference(cachedUser.sub);
      const dayJournals = loadDayJournals(cachedUser.sub);
      const parrotState = loadParrotChats(cachedUser.sub);
      const savedIds = loadSelectedAccountIds(cachedUser.sub).filter((id) =>
        accounts.some((a) => a.id === id)
      );
      const resolvedSingle = savedIds.length === 1 ? savedIds[0] : 'all';
      const startingCapital = resolveCapitalForSelection(accounts, savedIds, cachedUser.sub);
      const { filteredTrades, metrics } = recompute(localTrades, savedIds, get().dateRange);

      let activeApp: string | null = null;
      try {
        activeApp = sessionStorage.getItem(GATEWAY_APP_KEY);
      } catch {}

      set({
        authLoading: false,
        isAuthenticated: true,
        user: cachedUser,
        gatewayOpen: activeApp !== 'tradesync',
        accounts,
        deletedAccountIds: deletedIds,
        selectedAccount: resolvedSingle,
        selectedAccountId: resolvedSingle,
        selectedAccountIds: savedIds,
        trades: localTrades,
        filteredTrades,
        metrics,
        currency,
        startingCapital,
        dayJournals,
        parrotChats: parrotState.sessions,
        activeParrotChatId: parrotState.activeSessionId,
        cloudStatus: { isCloudActive: true, status: 'syncing' },
      });
    } else {
      set({ authLoading: true });
    }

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
        saveCachedUser(user);
        if (!cachedUser || cachedUser.sub !== user.sub) {
          const localTrades = loadTradesFromStorage(user.sub);
          const deletedIds = loadDeletedAccountIds(user.sub);
          const deletedSet = new Set(deletedIds);
          const accounts = loadAccountsFromStorage(user.sub).filter((a) => !deletedSet.has(a.id));
          const currency = loadCurrencyPreference(user.sub);
          const dayJournals = loadDayJournals(user.sub);
          const parrotState = loadParrotChats(user.sub);
          const savedIds = loadSelectedAccountIds(user.sub).filter((id) =>
            accounts.some((a) => a.id === id)
          );
          const resolvedSingle = savedIds.length === 1 ? savedIds[0] : 'all';
          const startingCapital = resolveCapitalForSelection(accounts, savedIds, user.sub);
          const { filteredTrades, metrics } = recompute(localTrades, savedIds, get().dateRange);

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
            deletedAccountIds: deletedIds,
            selectedAccount: resolvedSingle,
            selectedAccountId: resolvedSingle,
            selectedAccountIds: savedIds,
            trades: localTrades,
            filteredTrades,
            metrics,
            currency,
            startingCapital,
            dayJournals,
            parrotChats: parrotState.sessions,
            activeParrotChatId: parrotState.activeSessionId,
            cloudStatus: { isCloudActive: true, status: 'syncing' },
          });
        }

        // Single background sync from Google Drive (fetchBackups runs after sync to avoid double workspace scan)
        void get().syncWithDrive().then(() => get().fetchBackups());
        return;
      }
      saveCachedUser(null);
    } catch {
      if (cachedUser) return;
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
        ...(() => {
          const ps = loadParrotChats(null);
          return { parrotChats: ps.sessions, activeParrotChatId: ps.activeSessionId };
        })(),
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
    saveCachedUser(null);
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
    const ids = !account || account === 'all' ? [] : [account];
    get().setSelectedAccountIds(ids);
  },

  setSelectedAccountId(accountId) {
    get().setSelectedAccount(accountId);
  },

  setSelectedAccountIds(ids) {
    const sub = get().user?.sub;
    const accounts = get().accounts;
    const clean = Array.from(new Set(ids.filter((id) => accounts.some((a) => a.id === id))));
    // If every account is checked, normalize to [] ("All Accounts")
    const normalized = clean.length === accounts.length && accounts.length > 0 ? [] : clean;
    const single = normalized.length === 1 ? normalized[0] : 'all';
    saveSelectedAccountIds(normalized, sub);
    const nextCapital = resolveCapitalForSelection(accounts, normalized, sub);
    const { filteredTrades, metrics } = recompute(get().trades, normalized, get().dateRange);
    set({
      selectedAccount: single,
      selectedAccountId: single,
      selectedAccountIds: normalized,
      filteredTrades,
      metrics,
      startingCapital: nextCapital,
    });
  },

  toggleAccountFilter(accountId) {
    if (accountId === 'all') {
      get().setSelectedAccountIds([]);
      return;
    }
    const accounts = get().accounts;
    const current = get().selectedAccountIds;
    // When all accounts are currently checked ([]), clicking an account unchecks just that account
    if (current.length === 0) {
      const remaining = accounts.filter((a) => a.id !== accountId).map((a) => a.id);
      get().setSelectedAccountIds(remaining);
      return;
    }
    const exists = current.includes(accountId);
    const next = exists
      ? current.filter((id) => id !== accountId)
      : [...current, accountId];
    // If unselecting the last selected account, fall back to All Accounts ([])
    get().setSelectedAccountIds(next);
  },

  setDateRange(range) {
    const { filteredTrades, metrics } = recompute(get().trades, get().selectedAccountIds, range);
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
    const nextDeleted = Array.from(new Set([...get().deletedAccountIds, accountId]));
    const nextAccounts = get().accounts.filter((a) => a.id !== accountId);
    const nextTrades =
      mode === 'purge'
        ? get().trades.filter((t) => (t.accountId || 'exness_standard') !== accountId)
        : get().trades.map((t) =>
            (t.accountId || 'exness_standard') === accountId
              ? { ...t, accountId: mode.reassignTo }
              : t
          );

    const nextIds = get().selectedAccountIds.filter((id) => id !== accountId);
    const nextSelected = nextIds.length === 1 ? nextIds[0] : 'all';
    saveDeletedAccountIds(nextDeleted, sub);
    saveSelectedAccountIds(nextIds, sub);
    saveAccountsToStorage(nextAccounts, sub);
    saveTradesToStorage(nextTrades, sub);
    const nextCapital = resolveCapitalForSelection(nextAccounts, nextIds, sub);
    const { filteredTrades, metrics } = recompute(nextTrades, nextIds, get().dateRange);
    set({
      accounts: nextAccounts,
      deletedAccountIds: nextDeleted,
      trades: nextTrades,
      selectedAccount: nextSelected,
      selectedAccountId: nextSelected,
      selectedAccountIds: nextIds,
      startingCapital: nextCapital,
      filteredTrades,
      metrics,
    });
    get().showToast(
      mode === 'purge' ? 'Account and its trades deleted' : 'Account deleted and trades reassigned',
      'info'
    );
    if (get().isAuthenticated) {
      // Immediately push deletion + deletedAccountIds to Google Drive so it never resurrects
      void get().pushSnapshotToDrive({ allowEmptyOverwrite: nextTrades.length === 0 });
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

  createParrotChat(initialMessages = []) {
    const nowIso = new Date().toISOString();
    const id = `chat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const firstUserMsg = initialMessages.find((m) => m.role === 'user' && !m.isError);
    const title = firstUserMsg
      ? firstUserMsg.content.trim().slice(0, 44) + (firstUserMsg.content.trim().length > 44 ? '…' : '')
      : 'New Chat';
    const session: ParrotChatSession = {
      id,
      title,
      createdAt: nowIso,
      updatedAt: nowIso,
      annoyance: 0,
      messages: initialMessages,
    };
    const nextSessions = [session, ...get().parrotChats].slice(0, 50);
    saveParrotChats({ sessions: nextSessions, activeSessionId: id }, get().user?.sub);
    set({ parrotChats: nextSessions, activeParrotChatId: id });
    return id;
  },

  selectParrotChat(sessionId) {
    const exists = get().parrotChats.some((s) => s.id === sessionId);
    if (!exists) return;
    saveParrotChats({ sessions: get().parrotChats, activeSessionId: sessionId }, get().user?.sub);
    set({ activeParrotChatId: sessionId });
  },

  updateParrotChatMessages(sessionId, messages, opts) {
    const nowIso = new Date().toISOString();
    const existing = get().parrotChats;
    const found = existing.find((s) => s.id === sessionId);
    const firstUserMsg = messages.find((m) => m.role === 'user' && !m.isError);
    const autoTitle = firstUserMsg
      ? firstUserMsg.content.trim().slice(0, 44) + (firstUserMsg.content.trim().length > 44 ? '…' : '')
      : 'New Chat';

    let nextSessions: ParrotChatSession[];
    if (found) {
      const resolvedTitle =
        opts?.title ??
        (found.title === 'New Chat' && firstUserMsg ? autoTitle : found.title);
      const updated: ParrotChatSession = {
        ...found,
        title: resolvedTitle,
        updatedAt: nowIso,
        annoyance: opts?.annoyance !== undefined ? opts.annoyance : found.annoyance,
        messages,
      };
      nextSessions = [updated, ...existing.filter((s) => s.id !== sessionId)];
    } else {
      const created: ParrotChatSession = {
        id: sessionId,
        title: opts?.title || autoTitle,
        createdAt: nowIso,
        updatedAt: nowIso,
        annoyance: opts?.annoyance ?? 0,
        messages,
      };
      nextSessions = [created, ...existing].slice(0, 50);
    }

    saveParrotChats({ sessions: nextSessions, activeSessionId: sessionId }, get().user?.sub);
    set({ parrotChats: nextSessions, activeParrotChatId: sessionId });

    if (opts?.syncDrive && get().isAuthenticated) {
      void get().pushSnapshotToDrive();
    }
  },

  deleteParrotChat(sessionId) {
    const remaining = get().parrotChats.filter((s) => s.id !== sessionId);
    const nextActive =
      get().activeParrotChatId === sessionId
        ? remaining[0]?.id ?? null
        : get().activeParrotChatId;
    saveParrotChats({ sessions: remaining, activeSessionId: nextActive }, get().user?.sub);
    set({ parrotChats: remaining, activeParrotChatId: nextActive });
    if (get().isAuthenticated) {
      void get().pushSnapshotToDrive();
    }
  },

  setParrotPreferredModel(model) {
    set({ parrotPreferredModel: model || 'auto' });
  },

  recordParrotUsage({ modelUsed, usage, attempts }) {
    const prev = get().parrotTelemetry;
    const nowIso = new Date().toISOString();
    const nextByModel = { ...prev.byModel };

    // Mark any failed fallback attempts first
    if (Array.isArray(attempts)) {
      for (const att of attempts) {
        if (att.status === 'failed') {
          const cur = nextByModel[att.model] || {
            model: att.model,
            requests: 0,
            failures: 0,
            promptTokens: 0,
            outputTokens: 0,
            totalTokens: 0,
            lastStatus: 'error' as const,
          };
          nextByModel[att.model] = {
            ...cur,
            requests: cur.requests + 1,
            failures: cur.failures + 1,
            lastLatencyMs: att.latencyMs,
            lastStatus: 'error',
            lastError: att.error,
            lastUsedAt: nowIso,
          };
        }
      }
    }

    const usedExisting = nextByModel[modelUsed] || {
      model: modelUsed,
      requests: 0,
      failures: 0,
      promptTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      lastStatus: 'active' as const,
    };
    const successAttempt = attempts?.find((a) => a.model === modelUsed && a.status === 'success');
    const wasFallback = Boolean(attempts && attempts.some((a) => a.status === 'failed'));

    // Set other previously-active models back to idle (unless they errored in this turn)
    for (const key of Object.keys(nextByModel)) {
      if (key !== modelUsed && nextByModel[key].lastStatus === 'active') {
        nextByModel[key] = { ...nextByModel[key], lastStatus: 'idle' };
      }
    }

    nextByModel[modelUsed] = {
      ...usedExisting,
      requests: usedExisting.requests + 1,
      promptTokens: usedExisting.promptTokens + (usage.promptTokens || 0),
      outputTokens: usedExisting.outputTokens + (usage.outputTokens || 0),
      totalTokens: usedExisting.totalTokens + (usage.totalTokens || 0),
      lastLatencyMs: successAttempt?.latencyMs ?? usedExisting.lastLatencyMs,
      lastStatus: wasFallback ? 'fallback' : 'active',
      lastError: undefined,
      lastUsedAt: nowIso,
    };

    set({
      parrotTelemetry: {
        activeModel: modelUsed,
        lastTurnUsage: usage,
        sessionTotals: {
          promptTokens: prev.sessionTotals.promptTokens + (usage.promptTokens || 0),
          outputTokens: prev.sessionTotals.outputTokens + (usage.outputTokens || 0),
          totalTokens: prev.sessionTotals.totalTokens + (usage.totalTokens || 0),
          thoughtsTokens: (prev.sessionTotals.thoughtsTokens || 0) + (usage.thoughtsTokens || 0),
          cachedTokens: (prev.sessionTotals.cachedTokens || 0) + (usage.cachedTokens || 0),
        },
        byModel: nextByModel,
      },
    });
  },

  clearActiveParrotChat() {
    const activeId = get().activeParrotChatId;
    if (!activeId) return;
    const nowIso = new Date().toISOString();
    const nextSessions = get().parrotChats.map((s) =>
      s.id === activeId ? { ...s, title: 'New Chat', updatedAt: nowIso, annoyance: 0, messages: [] } : s
    );
    saveParrotChats({ sessions: nextSessions, activeSessionId: activeId }, get().user?.sub);
    set({ parrotChats: nextSessions });
    if (get().isAuthenticated) {
      void get().pushSnapshotToDrive();
    }
  },

  async syncWithDrive() {
    if (!get().isAuthenticated) return;
    set({ cloudStatus: { ...get().cloudStatus, isCloudActive: true, status: 'syncing' } });
    try {
      const cachedIds = loadCachedDriveFolderIds(get().user?.sub);
      const qs = new URLSearchParams({ mode: 'full' });
      if (cachedIds?.root) qs.set('rootId', cachedIds.root);
      if (cachedIds?.userData) qs.set('userDataId', cachedIds.userData);
      if (cachedIds?.backups) qs.set('backupsId', cachedIds.backups);
      if (cachedIds?.exports) qs.set('exportsId', cachedIds.exports);

      const res = await fetch(`/api/drive/sync?${qs.toString()}`, { cache: 'no-store' });
      const data = await res.json().catch(() => null);

      if (res.ok && data?.folderIds) {
        saveCachedDriveFolderIds(data.folderIds, get().user?.sub);
      }

      if (!res.ok || !data?.ok) {
        const msg = data?.message || data?.code || `HTTP ${res.status}`;
        console.error('[TradeSync Drive Sync] Failed:', { status: res.status, code: data?.code, message: msg, data });
        if (res.status === 401) {
          saveCachedUser(null);
          set({
            isAuthenticated: false,
            user: null,
            cloudStatus: { isCloudActive: false, status: 'offline', lastError: 'Session expired' },
          });
          get().showToast('Google session expired — please sign in again', 'info');
          return;
        }
        set({
          cloudStatus: {
            isCloudActive: true,
            status: res.status === 403 ? 'offline' : 'error',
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

      const remoteDeletedRaw =
        data.accountsJson?.deletedAccountIds ||
        data.appSettingsJson?.deletedAccountIds ||
        [];
      const mergedDeletedSet = new Set<string>([
        ...get().deletedAccountIds,
        ...(Array.isArray(remoteDeletedRaw) ? remoteDeletedRaw.map(String) : []),
      ]);
      const mergedDeletedIds = Array.from(mergedDeletedSet);
      saveDeletedAccountIds(mergedDeletedIds, get().user?.sub);

      const remoteAccountsRaw =
        data.accountsJson?.accounts || data.settings?.tradingAccounts || data.accounts;
      const remoteAccounts = Array.isArray(remoteAccountsRaw) && remoteAccountsRaw.length > 0
        ? normalizeAccounts(remoteAccountsRaw).filter((a) => !mergedDeletedSet.has(a.id))
        : [];
      const localAccounts = get().accounts.filter((a) => !mergedDeletedSet.has(a.id));
      // Union merge non-deleted accounts so locally created accounts sync to Drive without resurrecting deleted ones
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
      const mergedAccounts = normalizeAccounts(Array.from(accountMap.values())).filter(
        (a) => !mergedDeletedSet.has(a.id)
      );
      saveAccountsToStorage(mergedAccounts, get().user?.sub);

      const filteredRemoteTrades = remoteTrades.filter(
        (t) => !mergedDeletedSet.has(t.accountId || 'exness_standard')
      );
      const { merged } = mergeTradesDeduplicated(
        get().trades.filter((t) => !mergedDeletedSet.has(t.accountId || 'exness_standard')),
        filteredRemoteTrades
      );
      saveTradesToStorage(merged, get().user?.sub);

      const nextIds = get().selectedAccountIds.filter((id) =>
        mergedAccounts.some((a) => a.id === id)
      );
      const resolvedSelected = nextIds.length === 1 ? nextIds[0] : 'all';
      saveSelectedAccountIds(nextIds, get().user?.sub);
      const nextCapital = resolveCapitalForSelection(mergedAccounts, nextIds, get().user?.sub);

      const { filteredTrades, metrics } = recompute(merged, nextIds, get().dateRange);

      const localParrotState = {
        sessions: get().parrotChats,
        activeSessionId: get().activeParrotChatId,
      };
      const remoteParrotState = normalizeParrotChatState(data.parrotChatsJson);
      const mergedParrotState = mergeParrotChatStates(localParrotState, remoteParrotState);
      saveParrotChats(mergedParrotState, get().user?.sub);

      set({
        accounts: mergedAccounts,
        deletedAccountIds: mergedDeletedIds,
        selectedAccount: resolvedSelected,
        selectedAccountId: resolvedSelected,
        selectedAccountIds: nextIds,
        startingCapital: nextCapital,
        trades: merged,
        filteredTrades,
        metrics,
        parrotChats: mergedParrotState.sessions,
        activeParrotChatId: mergedParrotState.activeSessionId,
        cloudStatus: {
          isCloudActive: true,
          status: 'synced',
          lastSyncedAt: new Date().toISOString(),
        },
      });

      // Push back if local had extra trades/accounts/parrot chats or if we just migrated to TradeSync Labs
      const localHadExtraChats =
        mergedParrotState.sessions.length > remoteParrotState.sessions.length ||
        mergedParrotState.sessions.some((ls) => {
          const rs = remoteParrotState.sessions.find((r) => r.id === ls.id);
          return !rs || Date.parse(ls.updatedAt) > Date.parse(rs.updatedAt);
        });
      const needsPushBack =
        merged.length > remoteTrades.length ||
        mergedAccounts.length > remoteAccounts.length ||
        localHadExtraChats ||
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

  async pushSnapshotToDrive(opts) {
    if (!get().isAuthenticated) return;
    set({ cloudStatus: { ...get().cloudStatus, isCloudActive: true, status: 'syncing' } });
    try {
      const res = await fetch('/api/drive/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'push',
          forceAllDomains: true,
          allowEmptyOverwrite: Boolean(opts?.allowEmptyOverwrite),
          snapshot: {
            schemaVersion: 2,
            updatedAt: new Date().toISOString(),
            selectedAccountId: get().selectedAccountId,
            deletedAccountIds: get().deletedAccountIds,
            theme: get().theme,
            dateRangeFilter: get().dateRange,
            trades: get().trades,
            accounts: get().accounts,
            journal: get().dayJournals,
            parrotChats: {
              sessions: get().parrotChats,
              activeSessionId: get().activeParrotChatId,
            },
            settings: {
              currency: get().currency,
              startingCapital: get().startingCapital,
              theme: get().theme,
              selectedAccountId: get().selectedAccountId,
              deletedAccountIds: get().deletedAccountIds,
              dateRangeFilter: get().dateRange,
            },
          },
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.status === 401) {
        saveCachedUser(null);
        set({
          isAuthenticated: false,
          user: null,
          cloudStatus: { isCloudActive: false, status: 'offline', lastError: 'Session expired' },
        });
        get().showToast('Google session expired — please sign in again', 'info');
        return;
      }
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
      const cachedIds = loadCachedDriveFolderIds(get().user?.sub);
      const url = cachedIds?.backups
        ? `/api/drive/backups?backupsId=${encodeURIComponent(cachedIds.backups)}`
        : '/api/drive/backups';
      const res = await fetch(url, { cache: 'no-store' });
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
            parrotChats: {
              sessions: get().parrotChats,
              activeSessionId: get().activeParrotChatId,
            },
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

  async deleteBackup(fileId) {
    if (!get().isAuthenticated) return;
    const prev = get().backups;
    set({ backups: prev.filter((b) => b.id !== fileId) });
    try {
      const res = await fetch('/api/drive/backups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', fileId }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        get().showToast('Deleted backup from Google Drive', 'info');
        await get().fetchBackups();
      } else {
        set({ backups: prev });
        const msg = data?.message || data?.code || `HTTP ${res.status}`;
        get().showToast(`Delete failed: ${msg}`, 'error');
      }
    } catch {
      set({ backups: prev });
      get().showToast('Delete backup failed', 'error');
    }
  },
}));
