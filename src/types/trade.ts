export type ThemeId = 'classic' | 'midnight' | 'light' | 'teddy';

export type CurrencyCode = 'USD' | 'INR';

export type ViewName = 'dashboard' | 'analytics' | 'tradelog' | 'reports' | 'parrot' | 'settings';

export type EquityChartMode = 'cumulative' | 'daily' | 'weekly' | 'monthly';

export type AccountFilter = 'all' | string;

export interface TradingAccount {
  id: string;
  name: string;
  broker: string;
  currency: CurrencyCode;
  startingBalance: number;
  createdAt: string;
}

export interface DateRangeFilter {
  mode: 'all' | 'last30' | 'custom';
  start?: string;
  end?: string;
}

export type TradeSide = 'buy' | 'sell';

export type CloseReason = 'tp' | 'sl' | 'user' | 'so' | 'unknown' | string;

export interface Trade {
  id: string;
  uid?: string;
  ticket?: string;
  symbol: string;
  type: TradeSide;
  lots: number;
  openTime: string;
  closeTime: string;
  openPrice?: number;
  closePrice?: number;
  sl?: number | null;
  tp?: number | null;
  commission?: number;
  swap?: number;
  profit: number;
  netPnl: number;
  closeReason?: CloseReason;
  accountId?: string;
  broker?: string;
  notes?: string;
  tags?: string[];
  strategy?: string;
}

export interface DaySummary {
  dateKey: string;
  trades: number;
  wins: number;
  losses: number;
  breakEven: number;
  netPnl: number;
  grossProfit: number;
  grossLoss: number;
  tradeList: Trade[];
}

export interface InstrumentStat {
  symbol: string;
  trades: number;
  wins: number;
  losses: number;
  winRate: number;
  netPnl: number;
  grossProfit: number;
  grossLoss: number;
  totalLots: number;
  sharePct: number;
}

export interface LotStat {
  lotSize: number;
  label: string;
  trades: number;
  wins: number;
  losses: number;
  winRate: number;
  netPnl: number;
  avgPnl: number;
}

export interface ExitStat {
  key: 'tp' | 'sl' | 'user' | 'so' | 'unknown';
  label: string;
  badge: string;
  count: number;
  netPnl: number;
  pct: number;
}

export interface DurationBucket {
  label: string;
  count: number;
  netPnl: number;
}

export interface EquityPoint {
  label: string;
  dateKey: string;
  pnl: number;
  cumulative: number;
  trades: number;
}

export interface WeeklyBucket {
  dayName: string;
  shortName: string;
  trades: number;
  wins: number;
  losses: number;
  breakEven: number;
  netPnl: number;
}

export interface TradeMetrics {
  totalTrades: number;
  wins: number;
  losses: number;
  breakEven: number;
  winRate: number;
  netPnl: number;
  grossProfit: number;
  grossLoss: number;
  profitFactor: number;
  expectancy: number;
  avgWin: number;
  avgLoss: number;
  largestWin: number;
  largestWinSymbol: string;
  largestLoss: number;
  largestLossSymbol: string;
  maxDrawdown: number;
  bestDay: { dateKey: string; pnl: number } | null;
  worstDay: { dateKey: string; pnl: number } | null;
  activeDays: number;
  greenDays: number;
  redDays: number;
  flatDays: number;
  dayWinRate: number;
  dailyMap: Record<string, DaySummary>;
  equityCurve: EquityPoint[];
  dailySeries: EquityPoint[];
  weeklySeries: EquityPoint[];
  monthlySeries: EquityPoint[];
  weekdayBuckets: WeeklyBucket[];
  instruments: InstrumentStat[];
  exits: ExitStat[];
  holdTime: {
    avgSeconds: number;
    medianSeconds: number;
    shortestSeconds: number;
    longestSeconds: number;
    winAvgSeconds: number;
    lossAvgSeconds: number;
    winCount: number;
    lossCount: number;
    ratio: number;
    buckets: DurationBucket[];
  };
  lotStats: {
    avgLot: number;
    medianLot: number;
    smallestLot: number;
    largestLot: number;
    totalVolume: number;
    byLot: LotStat[];
  };
}

export interface DayJournalEntry {
  dateKey: string;
  mood: 'focused' | 'disciplined' | 'neutral' | 'anxious' | 'overtraded';
  tags: string[];
  notes: string;
  updatedAt: string;
}

export interface AuthUser {
  sub: string;
  email: string;
  name?: string;
  given_name?: string;
  picture?: string;
}

export interface CloudStatus {
  isCloudActive: boolean;
  status: 'local' | 'syncing' | 'synced' | 'offline' | 'error';
  lastSyncedAt?: string;
  message?: string;
  lastError?: string;
}

export interface BackupEntry {
  id: string;
  name: string;
  createdTime?: string;
  size?: string;
}

export type ParrotMood =
  | 'idle'
  | 'happy'
  | 'thinking'
  | 'roasting'
  | 'angry'
  | 'bully'
  | 'hyped'
  | 'side-eye'
  | 'sleeping';

export interface ParrotAction {
  type: 'navigate' | 'setAccount' | 'setDateRange' | 'openJournal' | 'updateTradeNote';
  view?: ViewName;
  account?: AccountFilter;
  range?: 'all' | 'last30';
  dateKey?: string;
  tradeId?: string;
  symbol?: string;
  note?: string;
  tags?: string[];
  label?: string;
}

export interface ParrotChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  mood?: ParrotMood;
  actions?: ParrotAction[];
  isError?: boolean;
  retryPrompt?: string;
  createdAt?: string;
}

export interface ParrotChatSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  annoyance?: number;
  messages: ParrotChatMessage[];
}

export interface ParrotChatState {
  sessions: ParrotChatSession[];
  activeSessionId: string | null;
}

export interface ParrotTokenUsage {
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
  thoughtsTokens?: number;
  cachedTokens?: number;
}

export interface ParrotModelUsageEntry {
  model: string;
  requests: number;
  failures: number;
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
  lastLatencyMs?: number;
  lastStatus: 'idle' | 'active' | 'fallback' | 'error';
  lastError?: string;
  lastUsedAt?: string;
}

export interface ParrotTelemetryState {
  activeModel: string;
  lastTurnUsage: ParrotTokenUsage | null;
  sessionTotals: ParrotTokenUsage;
  byModel: Record<string, ParrotModelUsageEntry>;
}
