'use client';

import { useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { FileSpreadsheet, Upload, X } from 'lucide-react';
import { parseTradeFile } from '@/lib/parser';
import { useTradeStore } from '@/store/useTradeStore';

export function ImportModal() {
  const open = useTradeStore((s) => s.importModalOpen);
  const setOpen = useTradeStore((s) => s.setImportModalOpen);
  const importTrades = useTradeStore((s) => s.importTrades);
  const showToast = useTradeStore((s) => s.showToast);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setLoading(true);
    try {
      const file = files[0];
      const { trades, format } = await parseTradeFile(file);
      if (trades.length === 0) {
        showToast('No closed trades found in this file.', 'error');
      } else {
        await importTrades(trades, format.toUpperCase());
        setOpen(false);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to parse trade file.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-card)] shadow-2xl">
          <div className="flex items-center justify-between border-b border-[var(--border-color)] px-5 py-4">
            <Dialog.Title className="font-display text-sm font-bold tracking-wider text-[var(--text-main)] uppercase">
              Import Trading History
            </Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                className="cursor-pointer rounded-lg p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-card-hover)] hover:text-[var(--text-main)]"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </Dialog.Close>
          </div>

          <div className="p-5">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                void handleFiles(e.dataTransfer.files);
              }}
              onClick={() => inputRef.current?.click()}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
                dragging
                  ? 'border-[var(--accent-primary)] bg-[var(--bg-nav-selected)]'
                  : 'border-[var(--border-strong)] bg-[var(--bg-lowest)] hover:border-[var(--accent-primary)]'
              }`}
            >
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--accent-primary)]">
                {loading ? <FileSpreadsheet className="h-6 w-6 animate-pulse" /> : <Upload className="h-6 w-6" />}
              </div>
              <p className="text-sm font-semibold text-[var(--text-main)]">
                {loading ? 'Parsing trades...' : 'Drop CSV, MT5 XLSX, or JSON here'}
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Supports Exness, Zuperior, MT4/MT5 exports &amp; TradeSync JSON backups
              </p>
              <input
                ref={inputRef}
                type="file"
                accept=".csv,.xlsx,.xls,.json"
                className="hidden"
                onChange={(e) => void handleFiles(e.target.files)}
              />
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
