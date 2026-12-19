'use client';

import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { AnimatePresence, motion } from 'framer-motion';
import { BookOpen, Check, Plus, X } from 'lucide-react';
import { getTradeNetPnl } from '@/lib/analytics';
import { formatCurrency, formatDateShort } from '@/lib/utils';
import { useTradeStore } from '@/store/useTradeStore';
import type { DayJournalEntry } from '@/types/trade';

const MOODS: Array<{ id: DayJournalEntry['mood']; label: string; emoji: string }> = [
  { id: 'focused', label: 'Focused', emoji: '🎯' },
  { id: 'disciplined', label: 'Disciplined', emoji: '🛡️' },
  { id: 'neutral', label: 'Neutral', emoji: '⚖️' },
  { id: 'anxious', label: 'Anxious', emoji: '⚡' },
  { id: 'overtraded', label: 'Overtraded', emoji: '🔥' },
];

const QUICK_TAGS = ['A+ Setup', 'Followed Plan', 'FOMO', 'Early Exit', 'News Volatility', 'Patience'];

export function CalendarJournalDrawer() {
  const dateKey = useTradeStore((s) => s.selectedJournalDate);
  const setDateKey = useTradeStore((s) => s.setSelectedJournalDate);
  const metrics = useTradeStore((s) => s.metrics);
  const currency = useTradeStore((s) => s.currency);
  const dayJournals = useTradeStore((s) => s.dayJournals);
  const saveDayJournal = useTradeStore((s) => s.saveDayJournal);

  const dayData = dateKey ? metrics.dailyMap[dateKey] : undefined;
  const existingJournal = dateKey ? dayJournals[dateKey] : undefined;

  const [mood, setMood] = useState<DayJournalEntry['mood']>('focused');
  const [tags, setTags] = useState<string[]>([]);
  const [customTag, setCustomTag] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!dateKey) return;
    setMood(existingJournal?.mood || 'focused');
    setTags(existingJournal?.tags || []);
    setNotes(existingJournal?.notes || '');
    setCustomTag('');
  }, [dateKey, existingJournal]);

  const toggleTag = (tag: string) => {
    setTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  };

  const handleAddCustomTag = () => {
    const cleaned = customTag.trim();
    if (!cleaned) return;
    if (!tags.includes(cleaned)) setTags((prev) => [...prev, cleaned]);
    setCustomTag('');
  };

  const handleSave = () => {
    if (!dateKey) return;
    saveDayJournal({
      dateKey,
      mood,
      tags,
      notes,
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <Dialog.Root open={Boolean(dateKey)} onOpenChange={(open) => !open && setDateKey(null)}>
      <AnimatePresence>
        {dateKey && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs"
              />
            </Dialog.Overlay>
            <Dialog.Content asChild>
              <motion.aside
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%' }}
                transition={{ type: 'spring', damping: 30, stiffness: 320 }}
                className="fixed top-0 right-0 bottom-0 z-50 flex w-full max-w-md flex-col border-l border-[var(--border-strong)] bg-[var(--bg-card)] shadow-2xl"
              >
                {/* Header */}
                <div className="flex items-start justify-between border-b border-[var(--border-color)] px-5 py-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-[var(--accent-primary)] uppercase">
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>Session Reflection &amp; Trades</span>
                    </div>
                    <Dialog.Title className="mt-1 font-display text-lg font-bold text-[var(--text-main)]">
                      {formatDateShort(dateKey)}
                    </Dialog.Title>
                  </div>
                  <Dialog.Close asChild>
                    <button
                      type="button"
                      className="cursor-pointer rounded-lg p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-card-hover)] hover:text-[var(--text-main)]"
                      aria-label="Close drawer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </Dialog.Close>
                </div>

                {/* Scrollable Body */}
                <div className="flex-1 space-y-5 overflow-y-auto p-5">
                  {/* Day Summary Strip */}
                  <div className="grid grid-cols-3 divide-x divide-[var(--border-color)] rounded-xl border border-[var(--border-color)] bg-[var(--bg-lowest)]">
                    <div className="p-3">
                      <div className="text-[10px] font-semibold text-[var(--text-dim)] uppercase">
                        Net P&amp;L
                      </div>
                      <div
                        className={`mt-1 font-mono-num text-sm font-bold ${
                          (dayData?.netPnl || 0) >= 0 ? 'text-[var(--profit)]' : 'text-[var(--loss)]'
                        }`}
                      >
                        {dayData ? formatCurrency(dayData.netPnl, currency) : formatCurrency(0, currency)}
                      </div>
                    </div>
                    <div className="p-3">
                      <div className="text-[10px] font-semibold text-[var(--text-dim)] uppercase">
                        Trades
                      </div>
                      <div className="mt-1 font-mono-num text-sm font-bold text-[var(--text-main)]">
                        {dayData?.trades || 0}
                      </div>
                    </div>
                    <div className="p-3">
                      <div className="text-[10px] font-semibold text-[var(--text-dim)] uppercase">
                        W / L
                      </div>
                      <div className="mt-1 font-mono-num text-sm font-bold text-[var(--text-main)]">
                        {dayData?.wins || 0} / {dayData?.losses || 0}
                      </div>
                    </div>
                  </div>

                  {/* Candlebook-Style Mood & Tags */}
                  <div className="space-y-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-lowest)] p-4">
                    <div>
                      <div className="mb-2 text-xs font-semibold text-[var(--text-main)]">
                        Session Mindset
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {MOODS.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setMood(m.id)}
                            className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                              mood === m.id
                                ? 'border-[var(--accent-primary)] bg-[var(--bg-nav-selected)] text-[var(--text-main)]'
                                : 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
                            }`}
                          >
                            {m.emoji} {m.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="mb-2 text-xs font-semibold text-[var(--text-main)]">
                        Execution Tags
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {Array.from(new Set([...QUICK_TAGS, ...tags])).map((t) => {
                          const active = tags.includes(t);
                          return (
                            <button
                              key={t}
                              type="button"
                              onClick={() => toggleTag(t)}
                              className={`cursor-pointer rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                                active
                                  ? 'border-[var(--profit-border)] bg-[var(--profit-bg)] text-[var(--profit)]'
                                  : 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
                              }`}
                            >
                              {t}
                            </button>
                          );
                        })}
                      </div>
                      <div className="mt-2 flex gap-1.5">
                        <input
                          value={customTag}
                          onChange={(e) => setCustomTag(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleAddCustomTag()}
                          placeholder="Add custom tag..."
                          className="flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-2.5 py-1 text-xs text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
                        />
                        <button
                          type="button"
                          onClick={handleAddCustomTag}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] px-2.5 py-1 text-xs font-medium text-[var(--text-main)] hover:bg-[var(--bg-card-hover)]"
                        >
                          <Plus className="h-3 w-3" /> Add
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="mb-1.5 text-xs font-semibold text-[var(--text-main)]">
                        Daily Reflection
                      </div>
                      <textarea
                        rows={4}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="What worked today? Any rule deviations or market observations..."
                        className="w-full resize-none rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] p-3 text-xs leading-relaxed text-[var(--text-main)] outline-none focus:border-[var(--accent-primary)]"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={handleSave}
                      className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-2 text-xs font-semibold text-[var(--accent-on-primary)] transition-opacity hover:opacity-90"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Save Reflection</span>
                    </button>
                  </div>

                  {/* Trades List for Selected Date */}
                  <div>
                    <div className="mb-2 text-xs font-bold tracking-wider text-[var(--text-muted)] uppercase">
                      Executions ({dayData?.tradeList.length || 0})
                    </div>
                    {!dayData || dayData.tradeList.length === 0 ? (
                      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-lowest)] p-6 text-center text-xs text-[var(--text-dim)]">
                        No trades recorded on this date.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {dayData.tradeList.map((t) => {
                          const pnl = getTradeNetPnl(t);
                          return (
                            <div
                              key={t.id}
                              className="flex items-center justify-between rounded-xl border border-[var(--border-color)] bg-[var(--bg-lowest)] px-3.5 py-2.5 text-xs"
                            >
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-mono-num font-bold text-[var(--text-main)]">
                                    {t.symbol}
                                  </span>
                                  <span
                                    className={`rounded border px-1.5 py-0.5 font-mono-num text-[10px] font-bold uppercase ${
                                      t.type === 'buy'
                                        ? 'border-[var(--profit-border)] text-[var(--profit)]'
                                        : 'border-[var(--loss-border)] text-[var(--loss)]'
                                    }`}
                                  >
                                    {t.type}
                                  </span>
                                  <span className="font-mono-num text-[var(--text-dim)]">
                                    {t.lots.toFixed(2)} lots
                                  </span>
                                </div>
                              </div>
                              <div
                                className={`font-mono-num font-bold ${
                                  pnl >= 0 ? 'text-[var(--profit)]' : 'text-[var(--loss)]'
                                }`}
                              >
                                {formatCurrency(pnl, currency)}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </motion.aside>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}
