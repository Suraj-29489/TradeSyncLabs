import * as XLSX from 'xlsx';
import { isRealTrade } from '@/lib/analytics';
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

  // Exness / MT5 dot format: "2026.12.14 14:32:00"
  const dotMatch = s.match(/^(\d{4})\.(\d{2})\.(\d{2})(?:[T\s](\d{2}:\d{2}(?::\d{2})?))?/);
  if (dotMatch) {
    const time = dotMatch[4] ? (dotMatch[4].length === 5 ? `${dotMatch[4]}:00` : dotMatch[4]) : '00:00:00';
    return `${dotMatch[1]}-${dotMatch[2]}-${dotMatch[3]}T${time}Z`;
  }

  // ISO-8601 format: "2026-12-21T06:02:52" or "2026-12-21 06:02:52" (force UTC Z if no offset)
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}:\d{2}(?::\d{2})?))?/);
  if (isoMatch) {
    const time = isoMatch[4] ? (isoMatch[4].length === 5 ? `${isoMatch[4]}:00` : isoMatch[4]) : '00:00:00';
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}T${time}Z`;
  }

  // Slash or dash DMY format: "21/12/2026 06:02:52" or "01/12/2026"
  const dmyMatch = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[T\s](\d{2}:\d{2}(?::\d{2})?))?/);
  if (dmyMatch) {
    const p1 = Number(dmyMatch[1]);
    const p2 = Number(dmyMatch[2]);
    // Default ambiguous dates to DD/MM/YYYY (standard broker export), only flip if p2 > 12
    const day = p2 > 12 ? p2 : p1;
    const month = p2 > 12 ? p1 : p2;
    const yyyy = dmyMatch[3];
    const mm = String(month).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    const time = dmyMatch[4] ? (dmyMatch[4].length === 5 ? `${dmyMatch[4]}:00` : dmyMatch[4]) : '00:00:00';
    return `${yyyy}-${mm}-${dd}T${time}Z`;
  }

  // Fallback: ensure UTC parsing if no timezone offset is present
  const hasTz = /(Z|[+-]\d{2}:\d{2})$/i.test(s);
  const d = new Date(hasTz ? s : `${s}Z`);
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
  const findCol = (exact: string[], fuzzy: string[] = [], exclude: string[] = []) => {
    const exactIdx = headers.findIndex((h) => exact.includes(h));
    if (exactIdx >= 0) return exactIdx;
    return headers.findIndex(
      (h) =>
        !exclude.some((ex) => h.includes(ex)) &&
        fuzzy.some((p) => h.includes(p))
    );
  };

  const idxTicket = findCol(
    ['ticket', 'position_id', 'position', 'deal', 'order', 'id'],
    ['ticket', 'position', 'deal', 'order'],
    ['size', 'time', 'price']
  );
  const idxSymbol = findCol(
    ['symbol', 'instrument', 'pair', 'asset'],
    ['symbol', 'instrument', 'pair', 'asset']
  );
  const idxType = findCol(
    ['type', 'side', 'direction', 'action'],
    ['type', 'side', 'direction', 'action'],
    ['reason', 'comment']
  );
  const idxLots = findCol(
    ['lots', 'volume', 'size', 'qty', 'quantity', 'original_position_size'],
    ['lots', 'volume', 'size', 'qty'],
    ['equity', 'margin']
  );
  const idxOpenTime = findCol(
    ['opening_time_utc', 'open_time_utc', 'opening_time', 'open_time', 'open time', 'opening time', 'entry_time', 'entry time', 'time'],
    ['open_time', 'opening_time', 'entry time'],
    ['close', 'closing', 'exit', 'price']
  );
  const idxCloseTime = findCol(
    ['closing_time_utc', 'close_time_utc', 'closing_time', 'close_time', 'close time', 'closing time', 'exit_time', 'exit time'],
    ['close_time', 'closing_time', 'exit time'],
    ['open', 'opening', 'entry', 'price', 'reason']
  );
  const idxOpenPrice = findCol(
    ['opening_price', 'open_price', 'open price', 'opening price', 'entry_price', 'entry price', 'entry'],
    ['opening_price', 'open_price', 'open price', 'entry price'],
    ['time', 'date', 'utc']
  );
  const idxClosePrice = findCol(
    ['closing_price', 'close_price', 'close price', 'closing price', 'exit_price', 'exit price', 'exit'],
    ['closing_price', 'close_price', 'close price', 'exit price'],
    ['time', 'date', 'utc', 'reason']
  );
  const idxSl = findCol(
    ['stop_loss', 'sl', 's/l', 'stop loss'],
    ['stop_loss', 'stop loss', 's/l'],
    ['take', 'profit']
  );
  const idxTp = findCol(
    ['take_profit', 'tp', 't/p', 'take profit'],
    ['take_profit', 'take profit', 't/p'],
    ['stop', 'loss']
  );
  const idxCommission = findCol(['commission', 'fee', 'comm'], ['commission', 'fee']);
  const idxSwap = findCol(['swap', 'rollover'], ['swap']);
  const idxProfit = findCol(
    ['profit', 'net_profit', 'net profit', 'net_pnl', 'net pnl', 'pnl', 'realized_pnl', 'profit_usd', 'profit_inr', 'profit/loss', 'p&l'],
    ['profit', 'pnl'],
    ['take_profit', 'take profit', 'stop_loss', 'stop loss', 'tp', 'sl']
  );
  const idxReason = findCol(
    ['close_reason', 'reason', 'comment', 'exit_reason'],
    ['close_reason', 'reason', 'comment'],
    ['price', 'time']
  );

  const isExness = headers.some((h) => h.includes('opening_time_utc') || h.includes('closing_time_utc') || h.includes('profit_usd'));
  const broker = isExness ? 'exness' : 'csv';

  const trades: Trade[] = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.length < 3) continue;

    const symbol = idxSymbol >= 0 ? row[idxSymbol] : '';
    const typeRaw = idxType >= 0 ? row[idxType] : '';
    const reasonRaw = idxReason >= 0 ? row[idxReason] : '';
    const lotsCheck = cleanNum(idxLots >= 0 ? row[idxLots] : 0);
    const nonTradeRe =
      /\b(balance|deposit|withdrawal|withdraw|credit|bonus|correction|rebate|funding|transfer|initial\s+balance|starting\s+balance|total)\b/i;
    if (
      !symbol ||
      nonTradeRe.test(symbol) ||
      nonTradeRe.test(typeRaw) ||
      (lotsCheck <= 0 && nonTradeRe.test(reasonRaw)) ||
      /^(initial\s+)?deposit$|^balance$|^withdrawal$|^credit$/i.test(reasonRaw.trim())
    ) {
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

    const parsedTrade: Trade = {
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
    };
    if (isRealTrade(parsedTrade)) {
      trades.push(parsedTrade);
    }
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
    const rawList: Trade[] = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.trades) ? parsed.trades : [];
    const list = rawList.filter((t) => isRealTrade(t));
    return { trades: list, format: 'json' };
  }
  const res = parseCsvTrades(text, file.name);
  return { trades: res.trades, format: res.broker };
}
