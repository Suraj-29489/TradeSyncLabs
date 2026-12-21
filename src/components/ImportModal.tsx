'use client';

import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { CheckCircle2, FileSpreadsheet, Loader2, Upload, Wallet, X } from 'lucide-react';
import { parseTradeFile } from '@/lib/parser';
import { useTradeStore } from '@/store/useTradeStore';

export function ImportModal() {
  const open = useTradeStore((s) => s.importModalOpen);
  const setOpen = useTradeStore((s) => s.setImportModalOpen);
  const pendingFile = useTradeStore((s) => s.pendingImportFile);
  const setPendingFile = useTradeStore((s) => s.setPendingImportFile);
  const accounts = useTradeStore((s) => s.accounts);
  const selectedAccountId = useTradeStore((s) => s.selectedAccountId);
  const importTrades = useTradeStore((s) => s.importTrades);
  const showToast = useTradeStore((s) => s.showToast);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [targetAccountId, setTargetAccountId] = useState<string>('');

  // Pre-select the currently active account when modal opens with a file
  useEffect(() => {
    if (!open) {
      setPendingFile(null);
      setTargetAccountId('');
      setLoading(false);
      setDragging(false);
      if (inputRef.current) {
        inputRef.current.value = '';
      }
      return;
    }
    if (selectedAccountId && selectedAccountId !== 'all' && accounts.some((a) => a.id === selectedAccountId)) {
      setTargetAccountId(selectedAccountId);
    } else if (accounts.length > 0 && !targetAccountId) {
      setTargetAccountId('');
    }
  }, [open, selectedAccountId, accounts, setPendingFile]);

  const handleFilePicked = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setPendingFile(files[0]);
    if (selectedAccountId && selectedAccountId !== 'all' && accounts.some((a) => a.id === selectedAccountId)) {
      setTargetAccountId(selectedAccountId);
    } else {
      setTargetAccountId('');
    }
  };

  const handleCancel = () => {
    if (loading) return;
    setPendingFile(null);
    setTargetAccountId('');
    if (inputRef.current) {
      inputRef.current.value = '';
    }
    setOpen(false);
  };

  const handleConfirmImport = async () => {
    if (!pendingFile || !targetAccountId) return;
    const targetAccount = accounts.find((a) => a.id === targetAccountId);
    if (!targetAccount) {
      showToast('Please select a valid target account.', 'error');
      return;
    }

    setLoading(true);
    try {
      const { trades, format } = await parseTradeFile(pendingFile);
      if (trades.length === 0) {
        showToast('No closed trades found in this file.', 'error');
        setPendingFile(null);
        setTargetAccountId('');
        if (inputRef.current) inputRef.current.value = '';
        return;
      }

      const taggedTrades = trades.map((t) => ({
        ...t,
        accountId: targetAccountId,
        broker: targetAccount.broker || t.broker,
      }));

      await importTrades(taggedTrades, `${format.toUpperCase()} → ${targetAccount.name}`);
      setPendingFile(null);
      setTargetAccountId('');
      setOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to parse trade file.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const selectedAccountObj = accounts.find((a) => a.id === targetAccountId) || null;

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          handleCancel();
        } else {
          setOpen(true);
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-card)] shadow-2xl">
          <div className="flex items-center justify-between border-b border-[var(--border-color)] px-5 py-4">
            <Dialog.Title className="font-display text-sm font-bold tracking-wider text-[var(--text-main)] uppercase">
              {pendingFile ? 'Select Target Account' : 'Import Trading History'}
            </Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                disabled={loading}
                className="cursor-pointer rounded-lg p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-card-hover)] hover:text-[var(--text-main)] disabled:opacity-40"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </Dialog.Close>
          </div>

          {!pendingFile ? (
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
                  handleFilePicked(e.dataTransfer.files);
                }}
                onClick={() => inputRef.current?.click()}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
                  dragging
                    ? 'border-[var(--accent-primary)] bg-[var(--bg-nav-selected)]'
                    : 'border-[var(--border-strong)] bg-[var(--bg-lowest)] hover:border-[var(--accent-primary)]'
                }`}
              >
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--accent-primary)]">
                  <Upload className="h-6 w-6" />
                </div>
                <p className="text-sm font-semibold text-[var(--text-main)]">
                  Drop CSV, MT5 XLSX, or JSON here
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  You&apos;ll choose the target trading account on the next step
                </p>
                <input
                  ref={inputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls,.json"
                  className="hidden"
                  onChange={(e) => handleFilePicked(e.target.files)}
                />
              </div>
            </div>
          ) : (
            <div className="space-y-4 p-5 text-xs">
              {/* Pending File Summary */}
              <div className="flex items-center gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-lowest)] p-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-elevated)] text-[var(--accent-primary)]">
                  <FileSpreadsheet className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold text-[var(--text-main)]">
                    {pendingFile.name}
                  </div>
                  <div className="font-mono-num text-[11px] text-[var(--text-dim)]">
                    {(pendingFile.size / 1024).toFixed(1)} KB &bull; Ready to import
                  </div>
                </div>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setPendingFile(null);
                    setTargetAccountId('');
                    if (inputRef.current) inputRef.current.value = '';
                  }}
                  className="cursor-pointer rounded-md border border-[var(--border-color)] px-2 py-1 text-[11px] font-semibold text-[var(--text-muted)] hover:text-[var(--text-main)] disabled:opacity-40"
                >
                  Change
                </button>
              </div>

              {/* Required Account Selector */}
              <div>
                <label
                  htmlFor="importTargetAccount"
                  className="mb-1.5 flex items-center gap-1.5 font-semibold text-[var(--text-muted)]"
                >
                  <Wallet className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  <span>Assign trades to account</span>
                  <span className="text-[var(--loss)]">*</span>
                </label>
                <select
                  id="importTargetAccount"
                  value={targetAccountId}
                  disabled={loading}
                  onChange={(e) => setTargetAccountId(e.target.value)}
                  className="w-full cursor-pointer rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2.5 text-xs font-semibold text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)] disabled:opacity-50"
                >
                  <option value="">-- Select target account --</option>
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({acc.broker} &bull; {acc.currency})
                    </option>
                  ))}
                </select>
                {selectedAccountObj && (
                  <p className="mt-1.5 flex items-center gap-1 text-[11px] text-[var(--profit)]">
                    <CheckCircle2 className="h-3 w-3 shrink-0" />
                    <span>
                      All parsed trades will be saved under <strong>{selectedAccountObj.name}</strong> (
                      {selectedAccountObj.broker}).
                    </span>
                  </p>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleCancel}
                  className="cursor-pointer rounded-lg border border-[var(--border-color)] px-3.5 py-2 font-semibold text-[var(--text-muted)] hover:text-[var(--text-main)] disabled:opacity-40"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!targetAccountId || loading}
                  onClick={() => void handleConfirmImport()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 font-semibold text-[var(--accent-on-primary)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Importing…</span>
                    </>
                  ) : (
                    <span>Confirm Import</span>
                  )}
                </button>
              </div>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
