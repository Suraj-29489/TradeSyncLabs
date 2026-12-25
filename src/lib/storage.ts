import { isRealTrade } from '@/lib/analytics';
import type {
  AuthUser,
  CurrencyCode,
  DayJournalEntry,
  ParrotChatMessage,
  ParrotChatSession,
  ParrotChatState,
  ThemeId,
  Trade,
  TradingAccount,
} from '@/types/trade';

const KEYS = {
  TRADES: 'tradefourge_trades',
  ACCOUNTS: 'tradefourge_accounts',
  DELETED_ACCOUNTS: 'tradesync_deleted_account_ids',
  CACHED_USER: 'tradesync_cached_user',
  DRIVE_FOLDER_IDS: 'tradesync_drive_folder_ids',
  THEME: 'tradefourge_theme',
  SETTINGS: 'tradefourge_settings',
  CURRENCY: 'tradefourge_currency',
  STARTING_CAPITAL: 'tradefourge_starting_capital',
  DAY_JOURNALS: 'tradesync_day_journals',
  PARROT_CHATS: 'tradesync_parrot_chats',
  DELETED_UIDS: 'tradefourge_deleted_uids',
  LAST_ACCOUNT_ID: 'tradesync_last_account_id',
  LAST_ACCOUNT_IDS: 'tradesync_last_account_ids',
};

function hashSub(sub: string): string {
  let h = 2166136261;
  for (let i = 0; i < sub.length; i++) {
    h ^= sub.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function getScopedKey(baseKey: string, userSub?: string | null): string {
  if (!userSub) return baseKey;
  return `tradefourge_acct_${hashSub(userSub)}_${baseKey.replace(/^tradefourge_/, '')}`;
}

export function buildTradeUid(t: Trade): string {
  const accountId = String(t.accountId || 'exness_standard').trim().toLowerCase();
  const ticket = String(t.ticket || '').replace(/^#/, '').trim();
  if (ticket) {
    // Strict deduplication by unique ticket ID per accountId
    return `${accountId}::${ticket}`;
  }
  if (t.uid) return t.uid;
  const sym = String(t.symbol || '').trim().toUpperCase();
  const close = String(t.closeTime || '').replace(/\.000Z$/, 'Z').trim();
  const pnl = Number(t.netPnl ?? t.profit ?? 0).toFixed(2);
  return `${accountId}::${sym}|${close}|${pnl}`;
}

export function mergeTradesDeduplicated(existing: Trade[], incoming: Trade[]): { merged: Trade[]; addedCount: number } {
  const map = new Map<string, Trade>();
  for (const t of existing) {
    if (!isRealTrade(t)) continue;
    const uid = buildTradeUid(t);
    map.set(uid, { ...t, uid });
  }
  let addedCount = 0;
  for (const t of incoming) {
    if (!isRealTrade(t)) continue;
    const uid = buildTradeUid(t);
    if (!map.has(uid)) {
      addedCount++;
      map.set(uid, { ...t, uid });
    } else {
      const prev = map.get(uid)!;
      map.set(uid, {
        ...prev,
        ...t,
        uid,
        notes: t.notes || prev.notes,
        tags: t.tags?.length ? t.tags : prev.tags,
        strategy: t.strategy || prev.strategy,
      });
    }
  }
  return { merged: Array.from(map.values()), addedCount };
}

export function loadTradesFromStorage(userSub?: string | null): Trade[] {
  if (typeof window === 'undefined') return [];
  try {
    const key = getScopedKey(KEYS.TRADES, userSub);
    const raw = localStorage.getItem(key) || localStorage.getItem(KEYS.TRADES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const cleaned = parsed.filter((t) => isRealTrade(t));
    if (cleaned.length !== parsed.length) {
      localStorage.setItem(key, JSON.stringify(cleaned));
    }
    return cleaned;
  } catch {
    return [];
  }
}

export function saveTradesToStorage(trades: Trade[], userSub?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const key = getScopedKey(KEYS.TRADES, userSub);
    localStorage.setItem(key, JSON.stringify(trades));
  } catch {
    // ignore quota errors
  }
}

export function normalizeThemeId(raw?: string | null): ThemeId {
  const cleaned = String(raw || '').trim().toLowerCase();
  if (cleaned === 'candlebook' || cleaned === 'teddy') return 'teddy';
  if (cleaned === 'midnight') return 'midnight';
  if (cleaned === 'light') return 'light';
  return 'classic';
}

export function loadThemePreference(): ThemeId {
  if (typeof window === 'undefined') return 'classic';
  try {
    const direct = localStorage.getItem(KEYS.THEME) || localStorage.getItem('tradeforge_theme');
    if (direct) return normalizeThemeId(direct);
    const rawSettings = localStorage.getItem(KEYS.SETTINGS);
    if (rawSettings) {
      const parsed = JSON.parse(rawSettings);
      if (parsed?.theme) return normalizeThemeId(parsed.theme);
    }
  } catch {}
  return 'classic';
}

export function saveThemePreference(theme: ThemeId): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(KEYS.THEME, theme);
    const raw = localStorage.getItem(KEYS.SETTINGS);
    const existing = raw ? JSON.parse(raw) : {};
    localStorage.setItem(
      KEYS.SETTINGS,
      JSON.stringify({ ...(existing && typeof existing === 'object' ? existing : {}), theme, updatedAt: new Date().toISOString() })
    );
  } catch {}
}

export function loadCurrencyPreference(userSub?: string | null): CurrencyCode {
  if (typeof window === 'undefined') return 'USD';
  try {
    const v = localStorage.getItem(getScopedKey(KEYS.CURRENCY, userSub)) || localStorage.getItem(KEYS.CURRENCY);
    return v === 'INR' ? 'INR' : 'USD';
  } catch {
    return 'USD';
  }
}

export function saveCurrencyPreference(currency: CurrencyCode, userSub?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getScopedKey(KEYS.CURRENCY, userSub), currency);
  } catch {}
}

export function loadStartingCapital(userSub?: string | null): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw =
      localStorage.getItem(getScopedKey(KEYS.STARTING_CAPITAL, userSub)) ||
      localStorage.getItem(KEYS.STARTING_CAPITAL);
    if (!raw) return null;
    const n = parseFloat(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

export function saveStartingCapital(amount: number | null, userSub?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const key = getScopedKey(KEYS.STARTING_CAPITAL, userSub);
    if (amount === null || !Number.isFinite(amount) || amount <= 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, String(amount));
    }
  } catch {}
}

export function loadDayJournals(userSub?: string | null): Record<string, DayJournalEntry> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(getScopedKey(KEYS.DAY_JOURNALS, userSub));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveDayJournals(journals: Record<string, DayJournalEntry>, userSub?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getScopedKey(KEYS.DAY_JOURNALS, userSub), JSON.stringify(journals));
  } catch {}
}

export const DEFAULT_ACCOUNTS: TradingAccount[] = [
  {
    id: 'exness_standard',
    name: 'Exness Account',
    broker: 'Exness',
    currency: 'INR',
    startingBalance: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'exness_cents',
    name: 'Cents Account',
    broker: 'Exness',
    currency: 'USD',
    startingBalance: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

const TEST_ACCOUNT_PATTERN = /^(ger|sfgs|asdf|qwerty|test\d*|xxx+|aaa+)$/i;

function isTestOrFragmentAccount(name: string, id: string): boolean {
  if (id === 'exness_standard' || id === 'exness_cents') return false;
  const trimmed = name.trim();
  if (trimmed.length < 2) return true;
  if (TEST_ACCOUNT_PATTERN.test(trimmed)) return true;
  return false;
}

export function normalizeAccounts(raw: unknown): TradingAccount[] {
  if (!Array.isArray(raw) || raw.length === 0) return DEFAULT_ACCOUNTS;
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const out: TradingAccount[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<TradingAccount>;
    const id = String(obj.id || '').trim();
    const name = String(obj.name || id).trim();
    if (!id || seenIds.has(id)) continue;
    if (isTestOrFragmentAccount(name, id)) continue;
    const nameKey = name.toLowerCase();
    if (seenNames.has(nameKey)) continue;
    seenIds.add(id);
    seenNames.add(nameKey);
    out.push({
      id,
      name,
      broker: String(obj.broker || 'Exness').trim(),
      currency: obj.currency === 'USD' || obj.currency === 'INR' ? obj.currency : 'INR',
      startingBalance: Number.isFinite(Number(obj.startingBalance)) ? Math.max(0, Number(obj.startingBalance)) : 0,
      createdAt: typeof obj.createdAt === 'string' && obj.createdAt ? obj.createdAt : new Date().toISOString(),
    });
  }
  return out.length > 0 ? out : DEFAULT_ACCOUNTS;
}

export function loadAccountsFromStorage(userSub?: string | null): TradingAccount[] {
  if (typeof window === 'undefined') return DEFAULT_ACCOUNTS;
  try {
    const scopedKey = getScopedKey(KEYS.ACCOUNTS, userSub);
    const raw = localStorage.getItem(scopedKey) || localStorage.getItem(KEYS.ACCOUNTS);
    if (!raw) return DEFAULT_ACCOUNTS;
    const parsed = JSON.parse(raw);
    const cleaned = normalizeAccounts(parsed);
    // Persist cleanup back to localStorage if any test/duplicate entries were stripped
    if (Array.isArray(parsed) && cleaned.length !== parsed.length) {
      localStorage.setItem(scopedKey, JSON.stringify(cleaned));
    }
    return cleaned;
  } catch {
    return DEFAULT_ACCOUNTS;
  }
}

export function saveAccountsToStorage(accounts: TradingAccount[], userSub?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getScopedKey(KEYS.ACCOUNTS, userSub), JSON.stringify(accounts));
  } catch {}
}

export function loadLastAccountId(userSub?: string | null): string {
  if (typeof window === 'undefined') return 'all';
  try {
    return (
      localStorage.getItem(getScopedKey(KEYS.LAST_ACCOUNT_ID, userSub)) ||
      localStorage.getItem(KEYS.LAST_ACCOUNT_ID) ||
      'all'
    );
  } catch {
    return 'all';
  }
}

export function saveLastAccountId(accountId: string, userSub?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const val = accountId || 'all';
    localStorage.setItem(getScopedKey(KEYS.LAST_ACCOUNT_ID, userSub), val);
    localStorage.setItem(KEYS.LAST_ACCOUNT_ID, val);
  } catch {}
}

export function loadSelectedAccountIds(userSub?: string | null): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw =
      localStorage.getItem(getScopedKey(KEYS.LAST_ACCOUNT_IDS, userSub)) ||
      localStorage.getItem(KEYS.LAST_ACCOUNT_IDS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
    }
    const single = loadLastAccountId(userSub);
    return single && single !== 'all' ? [single] : [];
  } catch {
    return [];
  }
}

export function saveSelectedAccountIds(ids: string[], userSub?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = Array.from(new Set(ids.filter((id) => id && id !== 'all')));
    localStorage.setItem(getScopedKey(KEYS.LAST_ACCOUNT_IDS, userSub), JSON.stringify(clean));
    localStorage.setItem(KEYS.LAST_ACCOUNT_IDS, JSON.stringify(clean));
    saveLastAccountId(clean.length === 1 ? clean[0] : 'all', userSub);
  } catch {}
}

export function loadDeletedAccountIds(userSub?: string | null): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw =
      localStorage.getItem(getScopedKey(KEYS.DELETED_ACCOUNTS, userSub)) ||
      localStorage.getItem(KEYS.DELETED_ACCOUNTS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export function saveDeletedAccountIds(ids: string[], userSub?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const unique = Array.from(new Set(ids.filter(Boolean)));
    localStorage.setItem(getScopedKey(KEYS.DELETED_ACCOUNTS, userSub), JSON.stringify(unique));
    localStorage.setItem(KEYS.DELETED_ACCOUNTS, JSON.stringify(unique));
  } catch {}
}

export function loadCachedUser(): AuthUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(KEYS.CACHED_USER);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && parsed.sub ? (parsed as AuthUser) : null;
  } catch {
    return null;
  }
}

export function saveCachedUser(user: AuthUser | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!user) {
      localStorage.removeItem(KEYS.CACHED_USER);
    } else {
      localStorage.setItem(KEYS.CACHED_USER, JSON.stringify(user));
    }
  } catch {}
}

export function loadCachedDriveFolderIds(userSub?: string | null): Record<string, string> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(getScopedKey(KEYS.DRIVE_FOLDER_IDS, userSub));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveCachedDriveFolderIds(folderIds: Record<string, string> | null | undefined, userSub?: string | null): void {
  if (typeof window === 'undefined' || !folderIds) return;
  try {
    localStorage.setItem(getScopedKey(KEYS.DRIVE_FOLDER_IDS, userSub), JSON.stringify(folderIds));
  } catch {}
}

const MAX_PARROT_SESSIONS = 50;
const MAX_PARROT_MESSAGES_PER_SESSION = 200;

function sanitizeParrotMessage(raw: unknown): ParrotChatMessage | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<ParrotChatMessage>;
  if (!obj.id || (obj.role !== 'user' && obj.role !== 'assistant') || typeof obj.content !== 'string') {
    return null;
  }
  return {
    id: String(obj.id),
    role: obj.role,
    content: obj.content,
    ...(obj.mood ? { mood: obj.mood } : {}),
    ...(Array.isArray(obj.actions) && obj.actions.length > 0 ? { actions: obj.actions } : {}),
    ...(obj.isError ? { isError: true } : {}),
    ...(obj.retryPrompt ? { retryPrompt: String(obj.retryPrompt) } : {}),
    ...(obj.createdAt ? { createdAt: String(obj.createdAt) } : {}),
  };
}

export function normalizeParrotChatState(raw: unknown): ParrotChatState {
  if (!raw || typeof raw !== 'object') {
    return { sessions: [], activeSessionId: null };
  }
  const obj = raw as Partial<ParrotChatState>;
  const rawSessions = Array.isArray(obj.sessions) ? obj.sessions : [];
  const seen = new Set<string>();
  const sessions: ParrotChatSession[] = [];

  for (const item of rawSessions) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Partial<ParrotChatSession>;
    const id = String(s.id || '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);

    const messages = Array.isArray(s.messages)
      ? s.messages
          .map(sanitizeParrotMessage)
          .filter((m): m is ParrotChatMessage => m !== null)
          .slice(-MAX_PARROT_MESSAGES_PER_SESSION)
      : [];

    const nowIso = new Date().toISOString();
    sessions.push({
      id,
      title: String(s.title || 'New Chat').trim() || 'New Chat',
      createdAt: typeof s.createdAt === 'string' && s.createdAt ? s.createdAt : nowIso,
      updatedAt: typeof s.updatedAt === 'string' && s.updatedAt ? s.updatedAt : nowIso,
      annoyance: typeof s.annoyance === 'number' && Number.isFinite(s.annoyance) ? s.annoyance : 0,
      messages,
    });
  }

  sessions.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  const capped = sessions.slice(0, MAX_PARROT_SESSIONS);
  const activeId =
    typeof obj.activeSessionId === 'string' && capped.some((s) => s.id === obj.activeSessionId)
      ? obj.activeSessionId
      : capped[0]?.id ?? null;

  return { sessions: capped, activeSessionId: activeId };
}

export function mergeParrotChatStates(local: ParrotChatState, remote: ParrotChatState): ParrotChatState {
  const map = new Map<string, ParrotChatSession>();
  for (const s of remote.sessions) {
    map.set(s.id, s);
  }
  for (const s of local.sessions) {
    const existing = map.get(s.id);
    if (!existing) {
      map.set(s.id, s);
    } else {
      const localTs = Date.parse(s.updatedAt) || 0;
      const remoteTs = Date.parse(existing.updatedAt) || 0;
      if (localTs > remoteTs || (localTs === remoteTs && s.messages.length >= existing.messages.length)) {
        map.set(s.id, s);
      }
    }
  }
  const mergedSessions = Array.from(map.values())
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, MAX_PARROT_SESSIONS);

  const preferredActive =
    (local.activeSessionId && mergedSessions.some((s) => s.id === local.activeSessionId)
      ? local.activeSessionId
      : null) ||
    (remote.activeSessionId && mergedSessions.some((s) => s.id === remote.activeSessionId)
      ? remote.activeSessionId
      : null) ||
    mergedSessions[0]?.id ||
    null;

  return { sessions: mergedSessions, activeSessionId: preferredActive };
}

export function loadParrotChats(userSub?: string | null): ParrotChatState {
  if (typeof window === 'undefined') return { sessions: [], activeSessionId: null };
  try {
    const raw =
      localStorage.getItem(getScopedKey(KEYS.PARROT_CHATS, userSub)) ||
      localStorage.getItem(KEYS.PARROT_CHATS);
    if (!raw) return { sessions: [], activeSessionId: null };
    return normalizeParrotChatState(JSON.parse(raw));
  } catch {
    return { sessions: [], activeSessionId: null };
  }
}

export function saveParrotChats(state: ParrotChatState, userSub?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const normalized = normalizeParrotChatState(state);
    localStorage.setItem(getScopedKey(KEYS.PARROT_CHATS, userSub), JSON.stringify(normalized));
  } catch {}
}
