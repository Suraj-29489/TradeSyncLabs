import type { CurrencyCode, DayJournalEntry, ThemeId, Trade } from '@/types/trade';

const KEYS = {
  TRADES: 'tradefourge_trades',
  THEME: 'tradefourge_theme',
  SETTINGS: 'tradefourge_settings',
  CURRENCY: 'tradefourge_currency',
  STARTING_CAPITAL: 'tradefourge_starting_capital',
  DAY_JOURNALS: 'tradesync_day_journals',
  DELETED_UIDS: 'tradefourge_deleted_uids',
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
  if (t.uid) return t.uid;
  const ticket = String(t.ticket || t.id || '').replace(/^#/, '').trim();
  const sym = String(t.symbol || '').trim().toUpperCase();
  const close = String(t.closeTime || '').replace(/\.000Z$/, 'Z').trim();
  const pnl = Number(t.netPnl ?? t.profit ?? 0).toFixed(2);
  return `${ticket}|${sym}|${close}|${pnl}`;
}

export function mergeTradesDeduplicated(existing: Trade[], incoming: Trade[]): { merged: Trade[]; addedCount: number } {
  const map = new Map<string, Trade>();
  for (const t of existing) {
    const uid = buildTradeUid(t);
    map.set(uid, { ...t, uid });
  }
  let addedCount = 0;
  for (const t of incoming) {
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
    return Array.isArray(parsed) ? parsed : [];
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
