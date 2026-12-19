'use client';

import { useMemo, useState } from 'react';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
} from '@tanstack/react-table';
import { ArrowUpDown, ChevronLeft, ChevronRight, Plus, Search, Trash2 } from 'lucide-react';
import { getTradeNetPnl } from '@/lib/analytics';
import { formatCurrency, formatDateTime } from '@/lib/utils';
import { useTradeStore } from '@/store/useTradeStore';
import type { Trade } from '@/types/trade';

const columnHelper = createColumnHelper<Trade>();

export function TradeLogView() {
  const filteredTrades = useTradeStore((s) => s.filteredTrades);
  const currency = useTradeStore((s) => s.currency);
  const addTrade = useTradeStore((s) => s.addTrade);
  const deleteTrade = useTradeStore((s) => s.deleteTrade);
  const setSelectedJournalDate = useTradeStore((s) => s.setSelectedJournalDate);

  const [globalFilter, setGlobalFilter] = useState('');
  const [sideFilter, setSideFilter] = useState<'all' | 'buy' | 'sell'>('all');
  const [sorting, setSorting] = useState<SortingState>([{ id: 'closeTime', desc: true }]);
  const [showAdd, setShowAdd] = useState(false);

  const [newSymbol, setNewSymbol] = useState('XAUUSD');
  const [newSide, setNewSide] = useState<'buy' | 'sell'>('buy');
  const [newLots, setNewLots] = useState('0.10');
  const [newPnl, setNewPnl] = useState('50');

  const data = useMemo(() => {
    if (sideFilter === 'all') return filteredTrades;
    return filteredTrades.filter((t) => t.type === sideFilter);
  }, [filteredTrades, sideFilter]);

  const columns = useMemo(
    () => [
      columnHelper.accessor('symbol', {
        header: 'Symbol',
        cell: (info) => (
          <span className="font-mono-num font-bold text-[var(--text-main)]">{info.getValue()}</span>
        ),
      }),
      columnHelper.accessor('type', {
        header: 'Side',
        cell: (info) => {
          const val = info.getValue();
          return (
            <span
              className={`rounded border px-1.5 py-0.5 font-mono-num text-[10px] font-bold uppercase ${
                val === 'buy'
                  ? 'border-[var(--profit-border)] text-[var(--profit)]'
                  : 'border-[var(--loss-border)] text-[var(--loss)]'
              }`}
            >
              {val}
            </span>
          );
        },
      }),
      columnHelper.accessor('lots', {
        header: 'Lots',
        cell: (info) => (
          <span className="font-mono-num text-[var(--text-muted)]">{info.getValue().toFixed(2)}</span>
        ),
      }),
      columnHelper.accessor('closeTime', {
        header: 'Closed',
        cell: (info) => (
          <span className="font-mono-num text-[var(--text-muted)]">{formatDateTime(info.getValue())}</span>
        ),
      }),
      columnHelper.accessor('closeReason', {
        header: 'Exit',
        cell: (info) => (
          <span className="rounded border border-[var(--border-color)] px-1.5 py-0.5 font-mono-num text-[10px] text-[var(--text-muted)] uppercase">
            {info.getValue() || 'user'}
          </span>
        ),
      }),
      columnHelper.accessor((row) => getTradeNetPnl(row), {
        id: 'netPnl',
        header: 'Net P&L',
        cell: (info) => {
          const v = info.getValue();
          return (
            <span
              className={`font-mono-num font-bold ${
                v >= 0 ? 'text-[var(--profit)]' : 'text-[var(--loss)]'
              }`}
            >
              {formatCurrency(v, currency)}
            </span>
          );
        },
      }),
      columnHelper.display({
        id: 'actions',
        header: '',
        cell: (info) => (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void deleteTrade(info.row.original.id);
            }}
            className="cursor-pointer rounded p-1 text-[var(--text-dim)] transition-colors hover:bg-[var(--loss-bg)] hover:text-[var(--loss)]"
            aria-label="Delete trade"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        ),
      }),
    ],
    [currency, deleteTrade]
  );

  const table = useReactTable({
    data,
    columns,
    state: { sorting, globalFilter },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 25 } },
  });

  const handleAddTrade = async () => {
    const now = new Date().toISOString();
    const pnl = parseFloat(newPnl) || 0;
    const lots = parseFloat(newLots) || 0.01;
    await addTrade({
      id: `manual_${Date.now()}`,
      ticket: `${Date.now().toString().slice(-6)}`,
      symbol: newSymbol.trim().toUpperCase() || 'XAUUSD',
      type: newSide,
      lots,
      openTime: now,
      closeTime: now,
      profit: pnl,
      netPnl: pnl,
      closeReason: 'user',
      accountId: 'exness_standard',
      broker: 'manual',
    });
    setShowAdd(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1 max-w-sm">
            <Search className="absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-dim)]" />
            <input
              value={globalFilter}
              onChange={(e) => setGlobalFilter(e.target.value)}
              placeholder="Search symbol, ticket, exit..."
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] py-1.5 pr-3 pl-8 text-xs text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
            />
          </div>
          <div className="flex rounded-lg border border-[var(--border-color)] bg-[var(--bg-lowest)] p-0.5 text-xs">
            {(['all', 'buy', 'sell'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSideFilter(s)}
                className={`cursor-pointer rounded px-2.5 py-1 font-semibold uppercase ${
                  sideFilter === s ? 'bg-[var(--bg-elevated)] text-[var(--text-main)]' : 'text-[var(--text-muted)]'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowAdd(!showAdd)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-on-primary)]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add Trade</span>
        </button>
      </div>

      {showAdd && (
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] p-4 sm:grid-cols-5">
          <input
            value={newSymbol}
            onChange={(e) => setNewSymbol(e.target.value)}
            placeholder="Symbol"
            className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-main)]"
          />
          <select
            value={newSide}
            onChange={(e) => setNewSide(e.target.value as 'buy' | 'sell')}
            className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-main)]"
          >
            <option value="buy">BUY</option>
            <option value="sell">SELL</option>
          </select>
          <input
            type="number"
            step="0.01"
            value={newLots}
            onChange={(e) => setNewLots(e.target.value)}
            placeholder="Lots"
            className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-main)]"
          />
          <input
            type="number"
            step="0.01"
            value={newPnl}
            onChange={(e) => setNewPnl(e.target.value)}
            placeholder="Net P&L"
            className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-main)]"
          />
          <button
            type="button"
            onClick={() => void handleAddTrade()}
            className="cursor-pointer rounded-lg bg-[var(--profit)] px-3 py-1.5 text-xs font-bold text-white"
          >
            Save Trade
          </button>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id} className="border-b border-[var(--border-strong)] bg-[var(--bg-lowest)]">
                  {hg.headers.map((header) => (
                    <th
                      key={header.id}
                      onClick={header.column.getToggleSortingHandler()}
                      className="cursor-pointer px-4 py-3 text-[10px] font-bold tracking-wider text-[var(--text-muted)] uppercase select-none"
                    >
                      <span className="inline-flex items-center gap-1">
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        {header.column.getCanSort() && <ArrowUpDown className="h-3 w-3 opacity-50" />}
                      </span>
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {table.getRowModel().rows.map((row) => (
                <tr
                  key={row.id}
                  onClick={() =>
                    setSelectedJournalDate((row.original.closeTime || row.original.openTime || '').slice(0, 10))
                  }
                  className="cursor-pointer transition-colors hover:bg-[var(--bg-card-hover)]"
                >
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-4 py-2.5 whitespace-nowrap">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))}
              {table.getRowModel().rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-[var(--text-dim)]">
                    No trades match your current filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border-color)] bg-[var(--bg-lowest)] px-4 py-2.5 text-xs text-[var(--text-muted)]">
          <span className="font-mono-num">
            Page {table.getState().pagination.pageIndex + 1} of {Math.max(1, table.getPageCount())} ({data.length} trades)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
              className="cursor-pointer rounded border border-[var(--border-color)] p-1 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
              className="cursor-pointer rounded border border-[var(--border-color)] p-1 disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
