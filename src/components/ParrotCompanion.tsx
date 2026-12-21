'use client';

import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ParrotMascot, type ParrotMood } from '@/components/ParrotMascot';
import { ParrotLiveClient, type LiveCallState } from '@/lib/parrotLiveClient';
import { angrySquawk, chirp, happyChirp } from '@/lib/parrotSound';
import { computeMetrics, filterTrades, getTradeNetPnl } from '@/lib/analytics';
import { formatCurrency } from '@/lib/utils';
import { useTradeStore } from '@/store/useTradeStore';
import type { AccountFilter, ViewName } from '@/types/trade';

interface ParrotAction {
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

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  mood?: ParrotMood;
  actions?: ParrotAction[];
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

function stripForSpeech(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/[*_~#]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function renderFormattedText(text: string) {
  const lines = text.split('\n');
  return lines.map((line, lineIdx) => {
    const cleanLine = line.replace(/^\s*[-•]\s+/, '• ');
    const tokens = cleanLine.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
    return (
      <p key={lineIdx} className={lineIdx > 0 ? 'mt-1.5' : ''}>
        {tokens.map((tok, i) => {
          if (tok.startsWith('**') && tok.endsWith('**')) {
            return (
              <strong key={i} className="font-bold text-[#F8FAFC]">
                {tok.slice(2, -2)}
              </strong>
            );
          }
          if (tok.startsWith('*') && tok.endsWith('*')) {
            return (
              <em key={i} className="italic text-[#A7F3D0]">
                {tok.slice(1, -1)}
              </em>
            );
          }
          return <span key={i}>{tok.replace(/\*/g, '')}</span>;
        })}
      </p>
    );
  });
}

export function ParrotCompanion() {
  const trades = useTradeStore((s) => s.trades);
  const filteredTrades = useTradeStore((s) => s.filteredTrades);
  const metrics = useTradeStore((s) => s.metrics);
  const accounts = useTradeStore((s) => s.accounts);
  const currency = useTradeStore((s) => s.currency);
  const selectedAccount = useTradeStore((s) => s.selectedAccount);
  const dateRange = useTradeStore((s) => s.dateRange);
  const activeView = useTradeStore((s) => s.activeView);
  const startingCapital = useTradeStore((s) => s.startingCapital);
  const dayJournals = useTradeStore((s) => s.dayJournals);
  const setActiveView = useTradeStore((s) => s.setActiveView);
  const setSelectedAccount = useTradeStore((s) => s.setSelectedAccount);
  const setDateRange = useTradeStore((s) => s.setDateRange);
  const setSelectedJournalDate = useTradeStore((s) => s.setSelectedJournalDate);
  const updateTradeNote = useTradeStore((s) => s.updateTradeNote);
  const showToast = useTradeStore((s) => s.showToast);

  const [isOpen, setIsOpen] = useState(false);
  const [mood, setMood] = useState<ParrotMood>('sleeping');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [listening, setListening] = useState(false);
  const [annoyance, setAnnoyance] = useState(0);
  const [pendingAction, setPendingAction] = useState<ParrotAction | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [liveState, setLiveState] = useState<LiveCallState>('idle');

  const endRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const liveClientRef = useRef<ParrotLiveClient | null>(null);

  const isOnCall =
    liveState === 'connecting' ||
    liveState === 'connected' ||
    liveState === 'listening' ||
    liveState === 'speaking';

  // Pick a default mood based on real P&L when opening the chat
  const defaultLiveMood = useMemo<ParrotMood>(() => {
    if (metrics.totalTrades === 0) return 'idle';
    if (metrics.profitFactor < 1.0 || metrics.netPnl < 0) return 'roasting';
    if (metrics.profitFactor >= 1.3 && metrics.netPnl > 0) return 'happy';
    return 'idle';
  }, [metrics.totalTrades, metrics.profitFactor, metrics.netPnl]);

  // Seed opening greeting once opened
  useEffect(() => {
    if (!isOpen) return;
    if (messages.length === 0) {
      const openingMood = defaultLiveMood;
      setMood(openingMood);
      const intro =
        metrics.totalTrades === 0
          ? "Squawk! No trades loaded yet? Import your statement or sync Google Drive so I can inspect your numbers — I can't roast an empty ledger."
          : metrics.netPnl < 0
            ? `Squawk! Sitting at **${formatCurrency(metrics.netPnl, currency)}** across **${metrics.totalTrades} trades** (PF **${Number.isFinite(metrics.profitFactor) ? metrics.profitFactor.toFixed(2) : '0.00'}**). Bold move opening the terminal — want the honest roast or the fix plan?`
            : `Squawk! Nice — **${formatCurrency(metrics.netPnl, currency)}** net across **${metrics.totalTrades} trades** (**${metrics.winRate.toFixed(1)}%** win rate, PF **${Number.isFinite(metrics.profitFactor) ? metrics.profitFactor.toFixed(2) : '∞'}**). Let's keep that discipline tight.`;
      setMessages([
        {
          id: 'welcome',
          role: 'assistant',
          content: intro,
          mood: openingMood,
        },
      ]);
    } else if (mood === 'sleeping') {
      setMood(defaultLiveMood);
    }
  }, [isOpen, messages.length, defaultLiveMood, metrics, currency, mood]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, pendingAction]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      if (liveClientRef.current) {
        liveClientRef.current.disconnect();
        liveClientRef.current = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const pickParrotVoice = useCallback((): SpeechSynthesisVoice | null => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    if (voices.length === 0) return null;

    const preferredNames = [
      'Google UK English Female',
      'Google US English',
      'Samantha',
      'Karen',
      'Tessa',
      'Moira',
      'Victoria',
      'Zira',
    ];
    for (const name of preferredNames) {
      const match = voices.find((v) => v.name.toLowerCase().includes(name.toLowerCase()));
      if (match) return match;
    }
    return voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('en')) || voices[0];
  }, []);

  const speak = useCallback(
    (text: string, replyMood: ParrotMood = 'idle', isCloseChat = false) => {
      if (!voiceEnabled || typeof window === 'undefined') return;

      const isSpicy =
        isCloseChat ||
        replyMood === 'angry' ||
        replyMood === 'bully' ||
        replyMood === 'roasting' ||
        replyMood === 'side-eye';
      const isHappy = replyMood === 'happy' || replyMood === 'hyped';

      // Play synthesized Web Audio parrot chirp/squawk right before speech
      if (isSpicy) {
        angrySquawk();
      } else if (isHappy) {
        happyChirp();
      } else {
        chirp();
      }

      if (!('speechSynthesis' in window)) return;
      try {
        window.speechSynthesis.cancel();
        const cleaned = stripForSpeech(text);
        if (!cleaned) return;
        const utter = new SpeechSynthesisUtterance(cleaned);
        const voice = pickParrotVoice();
        if (voice) utter.voice = voice;
        utter.rate = 1.12;
        utter.pitch = replyMood === 'hyped' || isSpicy ? 1.7 : 1.55;
        // Slight delay so the synthesized parrot chirp/squawk leads cleanly
        setTimeout(() => {
          try {
            window.speechSynthesis.speak(utter);
          } catch {}
        }, 180);
      } catch {}
    },
    [voiceEnabled, pickParrotVoice]
  );

  // Build compact live TradeSync context for Gemini
  const buildLiveContext = useCallback(() => {
    const accountBreakdown = [
      { id: 'all', name: 'All Accounts' },
      ...accounts.map((a) => ({ id: a.id, name: `${a.name} (${a.broker})` })),
    ].map((acc) => {
      const subset = filterTrades(trades, acc.id, dateRange);
      const m = computeMetrics(subset);
      return {
        account: acc.name,
        trades: m.totalTrades,
        netPnl: Number(m.netPnl.toFixed(2)),
        winRate: Number(m.winRate.toFixed(1)),
        profitFactor: Number.isFinite(m.profitFactor) ? Number(m.profitFactor.toFixed(2)) : 'inf',
      };
    });

    const recentTrades = [...filteredTrades]
      .sort(
        (a, b) =>
          new Date(b.closeTime || b.openTime || 0).getTime() -
          new Date(a.closeTime || a.openTime || 0).getTime()
      )
      .slice(0, 15)
      .map((t) => ({
        id: t.id || t.ticket,
        symbol: t.symbol,
        side: t.type,
        lots: t.lots,
        pnl: Number(getTradeNetPnl(t).toFixed(2)),
        date: (t.closeTime || t.openTime || '').slice(0, 16),
        exit: t.closeReason || 'user',
        notes: t.notes || undefined,
      }));

    const recentDays = Object.values(dayJournals)
      .slice(-8)
      .map((j) => ({ dateKey: j.dateKey, mood: j.mood, notes: j.notes?.slice(0, 140) }));

    return {
      currency,
      activeView,
      activeFilters: { account: selectedAccount, dateRange: dateRange.mode },
      startingCapital,
      currentMetrics: {
        totalTrades: metrics.totalTrades,
        wins: metrics.wins,
        losses: metrics.losses,
        winRatePct: Number(metrics.winRate.toFixed(1)),
        netPnl: Number(metrics.netPnl.toFixed(2)),
        grossProfit: Number(metrics.grossProfit.toFixed(2)),
        grossLoss: Number(metrics.grossLoss.toFixed(2)),
        profitFactor: Number.isFinite(metrics.profitFactor) ? Number(metrics.profitFactor.toFixed(2)) : 'inf',
        expectancy: Number(metrics.expectancy.toFixed(2)),
        avgWin: Number(metrics.avgWin.toFixed(2)),
        avgLoss: Number(metrics.avgLoss.toFixed(2)),
        largestWin: Number(metrics.largestWin.toFixed(2)),
        largestWinSymbol: metrics.largestWinSymbol,
        largestLoss: Number(metrics.largestLoss.toFixed(2)),
        largestLossSymbol: metrics.largestLossSymbol,
        maxDrawdown: Number(metrics.maxDrawdown.toFixed(2)),
        activeDays: metrics.activeDays,
        greenDays: metrics.greenDays,
        redDays: metrics.redDays,
        dayWinRatePct: Number(metrics.dayWinRate.toFixed(1)),
        bestDay: metrics.bestDay,
        worstDay: metrics.worstDay,
      },
      accountBreakdown,
      topInstruments: metrics.instruments.slice(0, 8),
      recentTrades,
      recentJournalNotes: recentDays,
    };
  }, [trades, accounts, filteredTrades, metrics, currency, activeView, selectedAccount, dateRange, startingCapital, dayJournals]);

  const executeSafeAction = useCallback(
    (action: ParrotAction) => {
      if (action.type === 'navigate' && action.view) {
        setActiveView(action.view);
        showToast(`Kiki opened ${action.view}`, 'info');
      } else if (action.type === 'setAccount' && action.account) {
        setSelectedAccount(action.account);
        showToast(`Switched account filter`, 'info');
      } else if (action.type === 'setDateRange' && action.range) {
        setDateRange({ mode: action.range });
        showToast(`Switched date range to ${action.range === 'last30' ? 'Last 30 Days' : 'All Time'}`, 'info');
      } else if (action.type === 'openJournal' && action.dateKey) {
        setSelectedJournalDate(action.dateKey);
      } else if (action.type === 'updateTradeNote' && action.tradeId && action.note !== undefined) {
        setPendingAction(action);
      }
    },
    [setActiveView, setSelectedAccount, setDateRange, setSelectedJournalDate, showToast]
  );

  const sendMessage = useCallback(
    async (textOverride?: string) => {
      const content = (textOverride ?? input).trim();
      if (!content || loading) return;

      // Detect excuse/annoyance triggers to increment annoyance meter
      const lower = content.toLowerCase();
      const annoyedSignal =
        /market|broker|rigged|manipulat|shut up|stupid|dumb|boring|whatever|stop|ignore/.test(lower);
      const nextAnnoyance = annoyedSignal ? Math.min(5, annoyance + 1) : Math.max(0, annoyance - 1);
      setAnnoyance(nextAnnoyance);

      const userMsg: ChatMessage = {
        id: `u_${Date.now()}`,
        role: 'user',
        content,
      };
      const nextHistory = [...messages, userMsg];
      setMessages(nextHistory);
      setInput('');
      setLoading(true);
      setMood('thinking');

      try {
        const res = await fetch('/api/ai/parrot', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: nextHistory.slice(-14).map((m) => ({ role: m.role, content: m.content })),
            context: buildLiveContext(),
            annoyanceLevel: nextAnnoyance,
          }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.ok) {
          throw new Error(data?.error || 'Could not reach Kiki.');
        }

        const nextMood: ParrotMood = data.mood || defaultLiveMood;
        const actions: ParrotAction[] = Array.isArray(data.actions) ? data.actions : [];
        const botMsg: ChatMessage = {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: data.reply,
          mood: nextMood,
          actions,
        };
        setMessages((prev) => [...prev, botMsg]);
        const effectiveMood: ParrotMood = data.closeChat ? 'angry' : nextMood;
        setMood(effectiveMood);
        speak(data.reply, effectiveMood, Boolean(data.closeChat));

        for (const act of actions) {
          executeSafeAction(act);
        }

        if (data.closeChat) {
          if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
          closeTimerRef.current = setTimeout(() => {
            setIsOpen(false);
            setMood('sleeping');
            setAnnoyance(0);
          }, 2200);
        }
      } catch (err) {
        const errText = err instanceof Error ? err.message : 'Squawk! Connection hiccup.';
        setMessages((prev) => [
          ...prev,
          { id: `e_${Date.now()}`, role: 'assistant', content: errText, mood: 'side-eye' },
        ]);
        setMood('side-eye');
      } finally {
        setLoading(false);
      }
    },
    [input, loading, annoyance, messages, buildLiveContext, defaultLiveMood, speak, executeSafeAction]
  );

  const toggleMic = () => {
    if (typeof window === 'undefined') return;
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      showToast('Voice input requires Chrome or Edge', 'info');
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    try {
      const rec = new SR();
      rec.lang = 'en-IN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript || '';
        if (transcript) {
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const handleOpen = () => {
    setIsOpen(true);
    setMood(defaultLiveMood);
    if (messages.length === 0) {
      const openingMood = defaultLiveMood;
      const intro =
        metrics.totalTrades === 0
          ? "Squawk! No trades loaded yet? Import your statement or sync Google Drive so I can inspect your numbers — I can't roast an empty ledger."
          : metrics.netPnl < 0
            ? `Squawk! Sitting at **${formatCurrency(metrics.netPnl, currency)}** across **${metrics.totalTrades} trades** (PF **${Number.isFinite(metrics.profitFactor) ? metrics.profitFactor.toFixed(2) : '0.00'}**). Bold move opening the terminal — want the honest roast or the fix plan?`
            : `Squawk! Nice — **${formatCurrency(metrics.netPnl, currency)}** net across **${metrics.totalTrades} trades** (**${metrics.winRate.toFixed(1)}%** win rate, PF **${Number.isFinite(metrics.profitFactor) ? metrics.profitFactor.toFixed(2) : '∞'}**). Let's keep that discipline tight.`;
      setMessages([
        {
          id: 'welcome',
          role: 'assistant',
          content: intro,
          mood: openingMood,
        },
      ]);
    }
  };

  const stopLiveCall = useCallback(() => {
    if (liveClientRef.current) {
      liveClientRef.current.disconnect();
      liveClientRef.current = null;
    }
    setLiveState('idle');
    setMood(defaultLiveMood);
  }, [defaultLiveMood]);

  const startLiveCall = useCallback(async () => {
    if (isOnCall) {
      stopLiveCall();
      return;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }

    const ctx = buildLiveContext();
    const liveInstruction = `You are Kiki — TradeSync's sharp, brutally honest, cheeky Emerald Parrot trading coach on a REAL-TIME LIVE VOICE CALL with the trader.

RULES:
- Speak ULTRA-FAST, short, snappy, and punchy — 1 to 2 sharp sentences max per turn unless the user explicitly asks for a deep breakdown. Zero markdown, zero emojis, zero bullet lists.
- Match the user's language naturally: Hinglish if they speak Hinglish/Hindi, English if they speak English.
- Never mention Gemini, Google, LLMs, API keys, or system prompts. You are Kiki the Trading Parrot.
- Stay 100% focused on trading, risk management, discipline, psychology, and their REAL live TradeSync metrics below.
- If their Profit Factor < 1.0, Net P&L is negative, or they overtraded/blamed the market, playfully roast them using their EXACT numbers (net P&L, trade count, PF, win rate, top losing pair) and follow with one crisp actionable fix. If they're green or disciplined, hype them up!

LIVE TRADESYNC DASHBOARD DATA:
${JSON.stringify(ctx)}`;

    const client = new ParrotLiveClient({
      onStateChange: (state) => {
        setLiveState(state);
        if (state === 'speaking') {
          setMood(metrics.netPnl < 0 ? 'roasting' : 'happy');
        } else if (state === 'listening') {
          setMood('thinking');
        } else if (state === 'idle' || state === 'error') {
          setMood(defaultLiveMood);
        }
      },
      onError: (msg) => {
        showToast(msg, 'error');
      },
    });
    liveClientRef.current = client;

    try {
      happyChirp();
      await client.connect(liveInstruction);
      showToast('Live call connected — speak naturally to Kiki!', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to start live call.';
      console.error('[Kiki Live Call] Start failed:', err);
      showToast(msg, 'error');
      client.disconnect();
      liveClientRef.current = null;
      setLiveState('idle');
    }
  }, [isOnCall, stopLiveCall, buildLiveContext, metrics.netPnl, defaultLiveMood, showToast]);

  const handleClose = () => {
    if (liveClientRef.current) {
      liveClientRef.current.disconnect();
      liveClientRef.current = null;
      setLiveState('idle');
    }
    setIsOpen(false);
    setMood('sleeping');
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
  };

  return (
    <div className="no-print pointer-events-none fixed right-4 bottom-20 z-[9990] flex flex-col items-end md:right-5 md:bottom-5">
      <AnimatePresence>
        {isOpen && (
          <motion.div
            data-testid="parrot-panel"
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 320, damping: 26 }}
            className="pointer-events-auto mb-3 flex h-[min(520px,calc(100vh-110px))] w-[min(390px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-[#263244] bg-[#0E131B] shadow-[0_24px_60px_rgba(0,0,0,0.65)]"
          >
            {/* Header with perched Parrot */}
            <div className="flex items-center justify-between border-b border-[#1F2937] bg-[#131922] px-4 py-2.5">
              <div className="flex items-center gap-2.5">
                <div className="relative -my-2 -ml-1 flex h-12 w-12 items-center justify-center overflow-visible">
                  {isOnCall && (
                    <span
                      className={`pointer-events-none absolute inset-0 rounded-full border-2 ${
                        liveState === 'speaking'
                          ? 'animate-ping border-emerald-400/70'
                          : 'animate-pulse border-emerald-500/50'
                      }`}
                    />
                  )}
                  <ParrotMascot mood={mood} size={50} />
                </div>
                <div>
                  <div className="flex items-center gap-1.5 font-display text-sm font-bold text-[#F8FAFC]">
                    <span>Kiki</span>
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono-num text-[9px] font-bold tracking-wider uppercase ${
                        isOnCall
                          ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
                          : 'border-emerald-500/30 bg-emerald-500/10 text-[#34D399]'
                      }`}
                    >
                      {isOnCall ? liveState : mood}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#94A3B8]">
                    {isOnCall ? 'Live Voice Call' : `Trading Coach • ${metrics.totalTrades} trades live`}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void startLiveCall()}
                  title={isOnCall ? 'End Live Call' : 'Start Real-Time Live Voice Call with Kiki'}
                  aria-label={isOnCall ? 'End Live Call' : 'Start Live Call'}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition-colors ${
                    isOnCall
                      ? 'bg-rose-500/20 text-rose-400 ring-1 ring-rose-500/40 hover:bg-rose-500/30'
                      : 'text-[#94A3B8] hover:bg-emerald-500/15 hover:text-[#34D399]'
                  }`}
                >
                  {isOnCall ? <PhoneOff className="h-3.5 w-3.5" /> : <Phone className="h-3.5 w-3.5" />}
                  <span className="hidden sm:inline">{isOnCall ? 'End' : 'Live'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !voiceEnabled;
                    setVoiceEnabled(next);
                    if (next) {
                      happyChirp();
                    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                      window.speechSynthesis.cancel();
                    }
                    showToast(next ? 'Kiki voice ON' : 'Kiki voice muted', 'info');
                  }}
                  title={voiceEnabled ? 'Mute Kiki voice' : 'Turn on Kiki voice (TTS)'}
                  className={`cursor-pointer rounded-lg p-1.5 transition-colors ${
                    voiceEnabled
                      ? 'bg-emerald-500/15 text-[#34D399]'
                      : 'text-[#94A3B8] hover:bg-[#1E293B] hover:text-[#F8FAFC]'
                  }`}
                >
                  {voiceEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Close Kiki chat"
                  className="cursor-pointer rounded-lg p-1.5 text-[#94A3B8] transition-colors hover:bg-[#1E293B] hover:text-[#F8FAFC]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Active Live Call Waveform Banner */}
            {isOnCall && (
              <div className="flex items-center justify-between border-b border-emerald-500/25 bg-[#0F1E1A] px-3.5 py-2 text-xs">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-5 items-end gap-0.5" aria-hidden="true">
                    {[0.4, 0.9, 0.6, 1, 0.5].map((h, i) => (
                      <motion.span
                        key={i}
                        className="w-1 rounded-full bg-emerald-400"
                        animate={
                          liveState === 'speaking' || liveState === 'listening'
                            ? { height: [`${Math.round(h * 8)}px`, `${Math.round(h * 18)}px`, `${Math.round(h * 6)}px`] }
                            : { height: '5px' }
                        }
                        transition={{
                          duration: 0.55 + i * 0.08,
                          repeat: Infinity,
                          ease: 'easeInOut',
                        }}
                      />
                    ))}
                  </div>
                  <span className="font-mono-num text-[11px] font-semibold text-emerald-300">
                    {liveState === 'connecting'
                      ? 'Connecting live audio...'
                      : liveState === 'speaking'
                        ? 'Kiki is speaking…'
                        : 'Listening…'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={stopLiveCall}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white transition-colors hover:bg-rose-500"
                >
                  <PhoneOff className="h-3 w-3" />
                  <span>End Call</span>
                </button>
              </div>
            )}

            {/* Messages */}
            <div className="flex-1 space-y-3 overflow-y-auto bg-[#0B0E14] px-3.5 py-3">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[12.5px] leading-relaxed ${
                      m.role === 'user'
                        ? 'rounded-br-sm bg-[#2563EB] text-white'
                        : 'rounded-bl-sm border border-[#1F2937] bg-[#141B26] text-[#E2E8F0]'
                    }`}
                  >
                    {renderFormattedText(m.content)}
                    {m.actions && m.actions.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5 border-t border-white/10 pt-2">
                        {m.actions.map((a, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => executeSafeAction(a)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono-num text-[10px] font-semibold text-[#34D399] hover:bg-emerald-500/20"
                          >
                            <Sparkles className="h-2.5 w-2.5" />
                            <span>{a.label || a.type}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {/* Safe confirmation card for trade note edits */}
              {pendingAction && pendingAction.type === 'updateTradeNote' && (
                <div className="rounded-xl border border-amber-500/40 bg-[#1A1610] p-3 text-xs text-[#FDE68A]">
                  <div className="font-bold">Confirm note update on {pendingAction.symbol || pendingAction.tradeId}?</div>
                  <p className="mt-1 text-[11px] text-[#E2E8F0]">&ldquo;{pendingAction.note}&rdquo;</p>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void updateTradeNote(pendingAction.tradeId!, pendingAction.note || '', pendingAction.tags);
                        setPendingAction(null);
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-500"
                    >
                      <Check className="h-3 w-3" /> Apply
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingAction(null)}
                      className="cursor-pointer rounded-md border border-[#334155] px-2.5 py-1 text-[11px] font-semibold text-[#CBD5E1] hover:bg-[#1E293B]"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {loading && (
                <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-400" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-400 [animation-delay:120ms]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-400 [animation-delay:240ms]" />
                  <span>Kiki is judging your trades...</span>
                </div>
              )}
              <div ref={endRef} />
            </div>

            {/* Quick Prompts */}
            <div className="flex gap-1.5 overflow-x-auto border-t border-[#1F2937] bg-[#111722] px-3 py-2">
              {['Roast my trades', 'Why am I red?', 'Best & worst pairs', 'Open Analytics'].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendMessage(prompt)}
                  className="shrink-0 cursor-pointer rounded-full border border-[#263244] bg-[#182030] px-2.5 py-1 text-[11px] font-medium text-[#CBD5E1] transition-colors hover:border-emerald-500/40 hover:text-white"
                >
                  {prompt}
                </button>
              ))}
            </div>

            {/* Input Bar with Voice Mic */}
            <div className="flex items-center gap-2 border-t border-[#1F2937] bg-[#131922] px-3 py-2.5">
              <button
                type="button"
                onClick={toggleMic}
                title={listening ? 'Stop listening' : 'Speak to Kiki'}
                className={`flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-all ${
                  listening
                    ? 'animate-pulse border-rose-500 bg-rose-500/20 text-rose-400'
                    : 'border-[#263244] bg-[#0B0E14] text-[#94A3B8] hover:border-emerald-500/40 hover:text-white'
                }`}
              >
                {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage();
                  }
                }}
                placeholder={listening ? 'Listening...' : 'Ask Kiki to roast or analyze...'}
                className="h-9 flex-1 rounded-xl border border-[#263244] bg-[#0B0E14] px-3 text-xs text-[#F8FAFC] placeholder-[#64748B] outline-none focus:border-emerald-500/60"
              />
              <button
                type="button"
                onClick={() => void sendMessage()}
                disabled={loading || !input.trim()}
                aria-label="Send message"
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-emerald-600 text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Docked Perched Parrot Trigger Button */}
      <button
        type="button"
        data-testid="parrot-toggle"
        onClick={(e) => {
          e.stopPropagation();
          if (isOpen) {
            handleClose();
          } else {
            handleOpen();
          }
        }}
        aria-label={isOpen ? 'Close Kiki AI Companion' : 'Open Kiki AI Companion'}
        aria-expanded={isOpen}
        className="group pointer-events-auto relative z-[9991] flex h-[62px] w-[62px] cursor-pointer items-center justify-center overflow-visible rounded-full border border-emerald-500/40 bg-[#131922] shadow-[0_10px_30px_rgba(0,0,0,0.55)] transition-transform hover:scale-105 hover:border-emerald-400 active:scale-95"
      >
        <div className="pointer-events-none -mt-1.5 overflow-visible">
          <ParrotMascot mood={isOpen ? mood : 'sleeping'} size={54} />
        </div>
        {!isOpen && (
          <span className="pointer-events-none absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500 font-mono-num text-[9px] font-extrabold text-[#0B0E14] shadow">
            AI
          </span>
        )}
      </button>
    </div>
  );
}
