import * as XLSX from 'xlsx';
import type { Trade, TradeSide } from '@/types/trade';

function cleanNum(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (val === undefined || val === null) return 0;
  const str = String(val).replace(/[\s,$₹€£]/g, '').replace(/,/g, '');
  const n = parseFloat(str);
  return Number.isFinite(n) ? n : 0;
}

function normalizeTimestamp(raw: unknown): string {
  if (!raw) return '';
  const s = String(raw).trim();
  if (!s) return '';
  // Exness / MT5 format: "2026.12.14 14:32:00" or "2026-12-14T14:32:00.000Z"
  const dotMatch = s.match(/^(\d{4})\.(\d{2})\.(\d{2})[T\s](\d{2}:\d{2}(?::\d{2})?)/);
  if (dotMatch) {
    const time = dotMatch[4].length === 5 ? `${dotMatch[4]}:00` : dotMatch[4];
    return `${dotMatch[1]}-${dotMatch[2]}-${dotMatch[3]}T${time}Z`;
  }
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}:\d{2}(?::\d{2})?)/);
  if (isoMatch) {
    const time = isoMatch[4].length === 5 ? `${isoMatch[4]}:00` : isoMatch[4];
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}T${time}Z`;
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toISOString();
}

function normalizeSide(raw: unknown): TradeSide {
  const s = String(raw || '').toLowerCase();
  return s.includes('sell') || s === 'short' ? 'sell' : 'buy';
}

function parseCsvRows(text: string): string[][] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];
  const sample = lines[0];
  const delim = sample.includes('\t') ? '\t' : sample.includes(';') && !sample.includes(',') ? ';' : ',';
  return lines.map((line) => {
    const cols: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delim && !inQuotes) {
        cols.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cols.push(cur.trim());
    return cols;
  });
}

function detectAccountFromSymbol(symbol: string, fileName = ''): string {
  const fn = fileName.toLowerCase();
  if (fn.includes('cent') || /c$/i.test(symbol.trim())) return 'exness_cents';
  return 'exness_standard';
}

export function parseCsvTrades(text: string, fileName = ''): { trades: Trade[]; broker: string } {
  const rows = parseCsvRows(text);
  if (rows.length < 2) return { trades: [], broker: 'unknown' };

  const headers = rows[0].map((h) => h.toLowerCase().trim());
  const findCol = (patterns: string[]) =>
    headers.findIndex((h) => patterns.some((p) => h.includes(p)));

  const idxTicket = findCol(['ticket', 'position', 'deal', 'order', 'id']);
  const idxSymbol = findCol(['symbol', 'instrument', 'pair', 'asset']);
  const idxType = findCol(['type', 'side', 'direction', 'action']);
  const idxLots = findCol(['lots', 'volume', 'size', 'qty', 'quantity']);
  const idxOpenTime = findCol(['open_time', 'open time', 'opening_time', 'entry time', 'time']);
  const idxCloseTime = findCol(['close_time', 'close time', 'closing_time', 'exit time']);
  const idxOpenPrice = findCol(['open_price', 'open price', 'entry', 'opening price']);
  const idxClosePrice = findCol(['close_price', 'close price', 'exit', 'closing price']);
  const idxSl = findCol(['stop_loss', 'sl', 's/l']);
  const idxTp = findCol(['take_profit', 'tp', 't/p']);
  const idxCommission = findCol(['commission', 'fee']);
  const idxSwap = findCol(['swap']);
  const idxProfit = findCol(['profit', 'pnl', 'net_pnl', 'net pnl', 'profit_usd']);
  const idxReason = findCol(['close_reason', 'reason', 'comment']);

  const isExness = headers.some((h) => h.includes('opening_time_utc') || h.includes('closing_time_utc') || h.includes('profit_usd'));
  const broker = isExness ? 'exness' : 'csv';

  const trades: Trade[] = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.length < 3) continue;

    const symbol = idxSymbol >= 0 ? row[idxSymbol] : '';
    const typeRaw = idxType >= 0 ? row[idxType] : '';
    if (!symbol || /^(balance|credit|deposit|withdrawal|total)/i.test(symbol) || /^(balance|credit)/i.test(typeRaw)) {
      continue;
    }

    const ticket = idxTicket >= 0 ? row[idxTicket].replace(/^#/, '') : `${r}`;
    const openTime = normalizeTimestamp(idxOpenTime >= 0 ? row[idxOpenTime] : '');
    const closeTime = normalizeTimestamp(idxCloseTime >= 0 ? row[idxCloseTime] : openTime);
    const lots = cleanNum(idxLots >= 0 ? row[idxLots] : 0);
    const profit = cleanNum(idxProfit >= 0 ? row[idxProfit] : 0);
    const commission = cleanNum(idxCommission >= 0 ? row[idxCommission] : 0);
    const swap = cleanNum(idxSwap >= 0 ? row[idxSwap] : 0);
    const netPnl = profit + commission + swap;

    trades.push({
      id: `${ticket}_${closeTime}_${r}`,
      ticket,
      symbol: symbol.trim(),
      type: normalizeSide(typeRaw),
      lots,
      openTime,
      closeTime,
      openPrice: idxOpenPrice >= 0 ? cleanNum(row[idxOpenPrice]) : undefined,
      closePrice: idxClosePrice >= 0 ? cleanNum(row[idxClosePrice]) : undefined,
      sl: idxSl >= 0 && row[idxSl] ? cleanNum(row[idxSl]) : null,
      tp: idxTp >= 0 && row[idxTp] ? cleanNum(row[idxTp]) : null,
      commission,
      swap,
      profit,
      netPnl,
      closeReason: idxReason >= 0 ? row[idxReason].toLowerCase() : 'unknown',
      accountId: detectAccountFromSymbol(symbol, fileName),
      broker,
    });
  }

  return { trades, broker };
}

export function parseMt5Xlsx(buffer: ArrayBuffer, fileName = ''): { trades: Trade[]; broker: string } {
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) return { trades: [], broker: 'mt5_xlsx' };

  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1 });
  let headerIdx = -1;
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const r = rows[i];
    if (!Array.isArray(r)) continue;
    const joined = r.map((c) => String(c || '').toLowerCase()).join('|');
    if (joined.includes('symbol') && (joined.includes('profit') || joined.includes('position'))) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) return { trades: [], broker: 'mt5_xlsx' };

  const csvText = rows
    .slice(headerIdx)
    .filter((r): r is unknown[] => Array.isArray(r) && r.length > 3)
    .map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');

  const parsed = parseCsvTrades(csvText, fileName);
  return { trades: parsed.trades, broker: 'mt5_xlsx' };
}

export async function parseTradeFile(file: File): Promise<{ trades: Trade[]; format: string }> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
    const buf = await file.arrayBuffer();
    const res = parseMt5Xlsx(buf, file.name);
    return { trades: res.trades, format: 'mt5_xlsx' };
  }
  const text = await file.text();
  if (name.endsWith('.json')) {
    const parsed = JSON.parse(text);
    const list: Trade[] = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.trades) ? parsed.trades : [];
    return { trades: list, format: 'json' };
  }
  const res = parseCsvTrades(text, file.name);
  return { trades: res.trades, format: res.broker };
}
