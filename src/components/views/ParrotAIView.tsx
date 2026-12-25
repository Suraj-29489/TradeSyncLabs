'use client';

import { motion } from 'framer-motion';
import {
  Activity,
  Check,
  ChevronDown,
  Cloud,
  Cpu,
  History,
  MessageSquare,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ParrotMascot, type ParrotMood } from '@/components/ParrotMascot';
import { ParrotLiveClient, type LiveCallState } from '@/lib/parrotLiveClient';
import { angrySquawk, chirp, happyChirp } from '@/lib/parrotSound';
import { buildParrotScanContext, scanAccountCollisions } from '@/lib/parrotTradeScanner';
import { formatCurrency } from '@/lib/utils';
import { useTradeStore } from '@/store/useTradeStore';
import type {
  ParrotAction,
  ParrotChatMessage as ChatMessage,
} from '@/types/trade';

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
    const tokens = cleanLine.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
    return (
      <p key={lineIdx} className={lineIdx > 0 ? 'mt-1.5' : ''}>
        {tokens.map((tok, i) => {
          if (tok.startsWith('**') && tok.endsWith('**')) {
            return (
              <strong key={i} className="font-bold text-[var(--text-main)]">
                {tok.slice(2, -2)}
              </strong>
            );
          }
          if (tok.startsWith('*') && tok.endsWith('*')) {
            return (
              <em key={i} className="italic text-[var(--profit)]">
                {tok.slice(1, -1)}
              </em>
            );
          }
          if (tok.startsWith('`') && tok.endsWith('`')) {
            return (
              <code
                key={i}
                className="rounded bg-[var(--bg-input)] px-1.5 py-0.5 font-mono-num text-[11px] text-[var(--accent-primary)]"
              >
                {tok.slice(1, -1)}
              </code>
            );
          }
          return <span key={i}>{tok}</span>;
        })}
      </p>
    );
  });
}

function formatChatTimestamp(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function formatModelLabel(model: string): string {
  if (model === 'auto') return 'Auto (Fallback)';
  if (model.includes('native-audio')) return 'Live Audio 2.5';
  if (model.includes('flash-lite')) return 'Flash Lite';
  if (model.includes('flash')) return 'Flash';
  return model;
}

const QUICK_PROMPTS = [
  'Check account collisions',
  'Scan my recent trades',
  'Best & worst pairs',
  'Monthly P&L breakdown',
  'Why am I red?',
  'Roast my trades',
];

export function ParrotAIView() {
  const trades = useTradeStore((s) => s.trades);
  const filteredTrades = useTradeStore((s) => s.filteredTrades);
  const metrics = useTradeStore((s) => s.metrics);
  const accounts = useTradeStore((s) => s.accounts);
  const currency = useTradeStore((s) => s.currency);
  const selectedAccountIds = useTradeStore((s) => s.selectedAccountIds);
  const dateRange = useTradeStore((s) => s.dateRange);
  const activeView = useTradeStore((s) => s.activeView);
  const startingCapital = useTradeStore((s) => s.startingCapital);
  const dayJournals = useTradeStore((s) => s.dayJournals);
  const setActiveView = useTradeStore((s) => s.setActiveView);
  const setSelectedAccountIds = useTradeStore((s) => s.setSelectedAccountIds);
  const setDateRange = useTradeStore((s) => s.setDateRange);
  const setSelectedJournalDate = useTradeStore((s) => s.setSelectedJournalDate);
  const updateTradeNote = useTradeStore((s) => s.updateTradeNote);
  const showToast = useTradeStore((s) => s.showToast);
  const isAuthenticated = useTradeStore((s) => s.isAuthenticated);
  const cloudStatus = useTradeStore((s) => s.cloudStatus);
  const parrotChats = useTradeStore((s) => s.parrotChats);
  const activeParrotChatId = useTradeStore((s) => s.activeParrotChatId);
  const createParrotChat = useTradeStore((s) => s.createParrotChat);
  const selectParrotChat = useTradeStore((s) => s.selectParrotChat);
  const updateParrotChatMessages = useTradeStore((s) => s.updateParrotChatMessages);
  const deleteParrotChat = useTradeStore((s) => s.deleteParrotChat);
  const clearActiveParrotChat = useTradeStore((s) => s.clearActiveParrotChat);
  const parrotPreferredModel = useTradeStore((s) => s.parrotPreferredModel);
  const parrotTelemetry = useTradeStore((s) => s.parrotTelemetry);
  const setParrotPreferredModel = useTradeStore((s) => s.setParrotPreferredModel);
  const recordParrotUsage = useTradeStore((s) => s.recordParrotUsage);

  const defaultLiveMood = useMemo<ParrotMood>(() => {
    if (metrics.totalTrades === 0) return 'idle';
    if (metrics.profitFactor >= 1.25 && metrics.netPnl > 0) return 'happy';
    return 'idle';
  }, [metrics.totalTrades, metrics.profitFactor, metrics.netPnl]);

  const collisionPreview = useMemo(
    () => scanAccountCollisions(trades, accounts),
    [trades, accounts]
  );

  const activeSession = useMemo(
    () => parrotChats.find((s) => s.id === activeParrotChatId) ?? parrotChats[0] ?? null,
    [parrotChats, activeParrotChatId]
  );
  const messages = useMemo(() => activeSession?.messages ?? [], [activeSession]);
  const annoyance = activeSession?.annoyance ?? 0;

  const [mood, setMood] = useState<ParrotMood>(defaultLiveMood);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [listening, setListening] = useState(false);
  const [pendingAction, setPendingAction] = useState<ParrotAction | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [liveState, setLiveState] = useState<LiveCallState>('idle');

  const endRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const liveClientRef = useRef<ParrotLiveClient | null>(null);
  const modelMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!modelMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (modelMenuRef.current && !modelMenuRef.current.contains(e.target as Node)) {
        setModelMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [modelMenuOpen]);

  const isOnCall =
    liveState === 'connecting' ||
    liveState === 'connected' ||
    liveState === 'listening' ||
    liveState === 'speaking';

  const buildWelcomeMessage = useCallback((): ChatMessage => {
    const intro =
      metrics.totalTrades === 0
        ? "Hi! I'm **Parrot AI**. Import a CSV or sync Google Drive so I can scan your trades, check account overlaps, and answer any question about your performance."
        : `Hi! I'm **Parrot AI** — currently scanning **${trades.length.toLocaleString()} stored trades** across **${accounts.length} accounts** (active view: **${metrics.totalTrades.toLocaleString()} trades**, Net P&L **${formatCurrency(metrics.netPnl, currency)}**, Win Rate **${metrics.winRate.toFixed(1)}%**). Ask me anything in English, Hindi, or Hinglish — from checking account collisions to inspecting specific dates, symbols, or tickets.`;
    return {
      id: 'welcome',
      role: 'assistant',
      content: intro,
      mood: defaultLiveMood,
      createdAt: new Date().toISOString(),
    };
  }, [metrics, trades.length, accounts.length, currency, defaultLiveMood]);

  // Seed opening greeting once for an empty active session without wiping saved history
  useEffect(() => {
    if (!activeSession) {
      createParrotChat([buildWelcomeMessage()]);
      setMood(defaultLiveMood);
      return;
    }
    if (activeSession.messages.length === 0) {
      updateParrotChatMessages(activeSession.id, [buildWelcomeMessage()], { syncDrive: false });
      setMood(defaultLiveMood);
    }
  }, [activeSession, buildWelcomeMessage, createParrotChat, defaultLiveMood, updateParrotChatMessages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, pendingAction]);

  useEffect(() => {
    return () => {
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
    (text: string, replyMood: ParrotMood = 'idle') => {
      if (!voiceEnabled || typeof window === 'undefined') return;

      const isSpicy =
        replyMood === 'angry' ||
        replyMood === 'bully' ||
        replyMood === 'roasting' ||
        replyMood === 'side-eye';
      const isHappy = replyMood === 'happy' || replyMood === 'hyped';

      if (isSpicy) angrySquawk();
      else if (isHappy) happyChirp();
      else chirp();

      if (!('speechSynthesis' in window)) return;
      try {
        window.speechSynthesis.cancel();
        const cleaned = stripForSpeech(text);
        if (!cleaned) return;
        const utter = new SpeechSynthesisUtterance(cleaned);
        const voice = pickParrotVoice();
        if (voice) utter.voice = voice;
        utter.rate = 1.1;
        utter.pitch = replyMood === 'hyped' || isSpicy ? 1.65 : 1.45;
        setTimeout(() => {
          try {
            window.speechSynthesis.speak(utter);
          } catch {}
        }, 160);
      } catch {}
    },
    [voiceEnabled, pickParrotVoice]
  );

  const buildLiveContext = useCallback(
    (userQuery = '') =>
      buildParrotScanContext({
        trades,
        filteredTrades,
        metrics,
        accounts,
        currency,
        selectedAccountIds,
        dateRange,
        activeView,
        startingCapital,
        dayJournals,
        userQuery,
      }),
    [
      trades,
      filteredTrades,
      metrics,
      accounts,
      currency,
      selectedAccountIds,
      dateRange,
      activeView,
      startingCapital,
      dayJournals,
    ]
  );

  const executeSafeAction = useCallback(
    (action: ParrotAction) => {
      if (action.type === 'navigate' && action.view) {
        setActiveView(action.view);
        showToast(`Parrot AI opened ${action.view}`, 'info');
      } else if (action.type === 'setAccount' && action.account) {
        setSelectedAccountIds(action.account === 'all' ? [] : [action.account]);
        showToast('Updated account filter', 'info');
      } else if (action.type === 'setDateRange' && action.range) {
        setDateRange({ mode: action.range });
        showToast(
          `Switched date range to ${action.range === 'last30' ? 'Last 30 Days' : 'All Time'}`,
          'info'
        );
      } else if (action.type === 'openJournal' && action.dateKey) {
        setSelectedJournalDate(action.dateKey);
      } else if (action.type === 'updateTradeNote' && action.tradeId && action.note !== undefined) {
        setPendingAction(action);
      }
    },
    [setActiveView, setSelectedAccountIds, setDateRange, setSelectedJournalDate, showToast]
  );

  const sendMessage = useCallback(
    async (textOverride?: string) => {
      const content = (textOverride ?? input).trim();
      if (!content || loading) return;

      const lower = content.toLowerCase();
      const annoyedSignal = /\b(shut up|stupid|dumb|idiot|useless|bakwas)\b/.test(lower);
      const nextAnnoyance = annoyedSignal ? Math.min(5, annoyance + 1) : Math.max(0, annoyance - 1);

      const sessionId = activeSession?.id || createParrotChat([buildWelcomeMessage()]);
      const userMsg: ChatMessage = {
        id: `u_${Date.now()}`,
        role: 'user',
        content,
        createdAt: new Date().toISOString(),
      };
      const nextHistory = [...messages, userMsg];
      updateParrotChatMessages(sessionId, nextHistory, {
        annoyance: nextAnnoyance,
        syncDrive: false,
      });
      if (!textOverride) setInput('');
      setLoading(true);
      setMood('thinking');

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 28000);

      try {
        const res = await fetch('/api/ai/parrot', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            messages: nextHistory
              .filter((m) => !m.isError)
              .slice(-14)
              .map((m) => ({ role: m.role, content: m.content })),
            context: buildLiveContext(content),
            annoyanceLevel: nextAnnoyance,
            preferredModel: parrotPreferredModel,
          }),
        });

        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.ok) {
          throw new Error(data?.error || `Server error (${res.status}). Please retry.`);
        }

        if (data.usage && data.modelUsed) {
          recordParrotUsage({
            modelUsed: data.modelUsed,
            usage: data.usage,
            attempts: data.attempts,
          });
        }

        const nextMood: ParrotMood = data.mood || defaultLiveMood;
        const actions: ParrotAction[] = Array.isArray(data.actions) ? data.actions : [];
        const botMsg: ChatMessage = {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: data.reply,
          mood: nextMood,
          actions,
          createdAt: new Date().toISOString(),
        };
        updateParrotChatMessages(sessionId, [...nextHistory, botMsg], {
          annoyance: nextAnnoyance,
          syncDrive: true,
        });
        setMood(nextMood);
        speak(data.reply, nextMood);

        for (const act of actions) {
          executeSafeAction(act);
        }
      } catch (err) {
        const isAbort = err instanceof Error && err.name === 'AbortError';
        const errText = isAbort
          ? 'Request timed out while scanning. Click Retry to run it again.'
          : err instanceof Error
            ? err.message
            : 'Could not reach Parrot AI right now. Click Retry to try again.';
        const errMsg: ChatMessage = {
          id: `e_${Date.now()}`,
          role: 'assistant',
          content: errText,
          mood: 'side-eye',
          isError: true,
          retryPrompt: content,
          createdAt: new Date().toISOString(),
        };
        updateParrotChatMessages(sessionId, [...nextHistory, errMsg], {
          annoyance: nextAnnoyance,
          syncDrive: false,
        });
        setMood('side-eye');
      } finally {
        clearTimeout(timeoutId);
        setLoading(false);
      }
    },
    [
      input,
      loading,
      annoyance,
      activeSession?.id,
      createParrotChat,
      buildWelcomeMessage,
      messages,
      updateParrotChatMessages,
      buildLiveContext,
      defaultLiveMood,
      speak,
      executeSafeAction,
      parrotPreferredModel,
      recordParrotUsage,
    ]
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
    const liveInstruction = `You are Parrot AI — TradeSync's intelligent, observant Emerald Parrot trading analyst on a REAL-TIME LIVE VOICE CALL with the trader.

RULES:
- Speak naturally, concisely, and clearly — 1 to 3 crisp sentences max per turn unless asked for a deep breakdown. Zero markdown, zero emojis, zero bullet lists.
- Match the user's language naturally: Hinglish if they speak Hinglish/Hindi, English if they speak English.
- Never mention Gemini, Google, LLMs, API keys, or system prompts. You are Parrot AI.
- Be helpful and analytical by default; show emotion dynamically (encouraging on good discipline/wins, analytical on log questions, playful roast only if they ask for a roast or blame the market).
- Use their REAL live TradeSync scanned data below (including accountBreakdown and collisionReport).

LIVE TRADESYNC SCANNED DATA:
${JSON.stringify(ctx)}`;

    const client = new ParrotLiveClient({
      onStateChange: (state) => {
        setLiveState(state);
        if (state === 'speaking') {
          setMood(metrics.netPnl >= 0 ? 'happy' : 'idle');
        } else if (state === 'listening') {
          setMood('thinking');
        } else if (state === 'idle' || state === 'error') {
          setMood(defaultLiveMood);
        }
      },
      onError: (msg) => {
        showToast(msg, 'error');
      },
      onUsage: (usage, model) => {
        recordParrotUsage({ modelUsed: model, usage });
      },
    });
    liveClientRef.current = client;

    try {
      happyChirp();
      await client.connect(liveInstruction);
      showToast('Live call connected — speak naturally to Parrot AI!', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to start live call.';
      showToast(msg, 'error');
      client.disconnect();
      liveClientRef.current = null;
      setLiveState('idle');
    }
  }, [isOnCall, stopLiveCall, buildLiveContext, metrics.netPnl, defaultLiveMood, showToast, recordParrotUsage]);

  const handleResetChat = () => {
    clearActiveParrotChat();
    setPendingAction(null);
    setMood(defaultLiveMood);
    showToast('Cleared current chat', 'info');
  };

  const handleNewChat = () => {
    createParrotChat([buildWelcomeMessage()]);
    setPendingAction(null);
    setMood(defaultLiveMood);
  };

  return (
    <div className="flex h-[calc(100vh-124px)] min-h-[540px] flex-col overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] shadow-sm">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-color)] bg-[var(--bg-sidebar)] px-5 py-3.5">
        <div className="flex items-center gap-3.5">
          <div className="relative flex h-12 w-12 items-center justify-center overflow-visible rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)]">
            {isOnCall && (
              <span
                className={`pointer-events-none absolute inset-0 rounded-xl border-2 ${
                  liveState === 'speaking'
                    ? 'animate-ping border-[var(--profit)]/70'
                    : 'animate-pulse border-[var(--accent-primary)]/60'
                }`}
              />
            )}
            <ParrotMascot mood={mood} size={46} />
          </div>
          <div>
            <div className="flex items-center gap-2 font-display text-base font-bold text-[var(--text-main)]">
              <span>Parrot AI</span>
              <span className="rounded-md border border-[var(--profit-border)] bg-[var(--profit-bg)] px-2 py-0.5 font-mono-num text-[10px] font-bold tracking-wider text-[var(--profit)] uppercase">
                {isOnCall ? liveState : mood}
              </span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
              <span>{trades.length.toLocaleString()} trades indexed</span>
              <span>•</span>
              <span>{accounts.length} accounts</span>
              {collisionPreview.hasCollisions && (
                <>
                  <span>•</span>
                  <span className="font-semibold text-[var(--accent-primary)]">
                    {collisionPreview.totalCollidingTrades} cross-account overlap{collisionPreview.totalCollidingTrades === 1 ? '' : 's'} detected
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Middle: Live AI Token Usage & Model Telemetry Bar */}
        <div
          ref={modelMenuRef}
          className="relative flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] px-3 py-1.5"
        >
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                loading || isOnCall
                  ? 'animate-ping bg-[var(--profit)]'
                  : parrotTelemetry.sessionTotals.totalTokens > 0
                    ? 'bg-[var(--profit)]'
                    : 'bg-[var(--text-dim)]'
              }`}
            />
            <div className="flex flex-col">
              <div className="flex items-center gap-1.5 font-mono-num text-[11px] font-bold text-[var(--text-main)]">
                <Activity className="h-3 w-3 text-[var(--profit)]" />
                <span>
                  {loading
                    ? 'Counting…'
                    : `${parrotTelemetry.sessionTotals.totalTokens.toLocaleString()} tok`}
                </span>
              </div>
              <div className="font-mono-num text-[9px] text-[var(--text-dim)]">
                {parrotTelemetry.lastTurnUsage
                  ? `Last: ${parrotTelemetry.lastTurnUsage.promptTokens.toLocaleString()} in · ${parrotTelemetry.lastTurnUsage.outputTokens.toLocaleString()} out`
                  : 'Live token meter'}
              </div>
            </div>
          </div>

          <div className="hidden h-6 w-16 flex-col justify-center gap-1 sm:flex" title="Prompt vs Output token split">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-input)]">
              <div
                className="h-full rounded-full bg-[var(--profit)] transition-all duration-300"
                style={{
                  width: `${
                    parrotTelemetry.sessionTotals.totalTokens > 0
                      ? Math.min(
                          100,
                          Math.max(
                            6,
                            Math.round(
                              (parrotTelemetry.sessionTotals.totalTokens / 100000) * 100
                            )
                          )
                        )
                      : 0
                  }%`,
                }}
              />
            </div>
            <div className="flex justify-between font-mono-num text-[8px] text-[var(--text-dim)]">
              <span>{parrotTelemetry.sessionTotals.promptTokens.toLocaleString()}p</span>
              <span>{parrotTelemetry.sessionTotals.outputTokens.toLocaleString()}o</span>
            </div>
          </div>

          <div className="h-5 w-px bg-[var(--border-color)]" />

          <button
            type="button"
            onClick={() => setModelMenuOpen((prev) => !prev)}
            title={`Active model: ${isOnCall ? 'gemini-2.5-flash-native-audio-latest' : parrotTelemetry.activeModel}`}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1 font-mono-num text-[11px] font-semibold text-[var(--text-main)] transition-colors hover:border-[var(--accent-primary)]"
          >
            <Cpu className="h-3 w-3 text-[var(--accent-primary)]" />
            <span>
              {formatModelLabel(
                isOnCall ? 'gemini-2.5-flash-native-audio-latest' : parrotTelemetry.activeModel
              )}
            </span>
            <ChevronDown className={`h-3 w-3 text-[var(--text-muted)] transition-transform ${modelMenuOpen ? 'rotate-180' : ''}`} />
          </button>

          {modelMenuOpen && (
            <div className="absolute top-full left-0 z-50 mt-2 w-80 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-3 shadow-xl">
              <div className="mb-2 flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
                <span className="text-[11px] font-bold tracking-wide text-[var(--text-main)] uppercase">
                  AI Models &amp; Live Usage
                </span>
                <span className="font-mono-num text-[10px] text-[var(--profit)]">
                  {parrotTelemetry.sessionTotals.totalTokens.toLocaleString()} total tok
                </span>
              </div>

              <div className="mb-2.5">
                <div className="mb-1 text-[10px] font-semibold text-[var(--text-muted)]">
                  Preferred Routing
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(['auto', 'gemini-flash-lite-latest', 'gemini-flash-latest'] as const).map(
                    (opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setParrotPreferredModel(opt)}
                        className={`cursor-pointer rounded-md border px-2 py-1 font-mono-num text-[10px] font-semibold transition-colors ${
                          parrotPreferredModel === opt
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]'
                            : 'border-[var(--border-color)] bg-[var(--bg-input)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
                        }`}
                      >
                        {opt === 'auto' ? 'Auto' : formatModelLabel(opt)}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                {Object.values(parrotTelemetry.byModel).map((entry) => (
                  <div
                    key={entry.model}
                    className={`rounded-lg border px-2.5 py-2 ${
                      entry.lastStatus === 'active' || entry.lastStatus === 'fallback'
                        ? 'border-[var(--profit-border)] bg-[var(--profit-bg)]/40'
                        : entry.lastStatus === 'error'
                          ? 'border-[var(--loss-border)] bg-[var(--loss-bg)]/40'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-input)]/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono-num text-[10px] font-bold text-[var(--text-main)]">
                        {entry.model}
                      </span>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 font-mono-num text-[9px] font-bold uppercase ${
                          entry.lastStatus === 'active'
                            ? 'bg-[var(--profit-bg)] text-[var(--profit)]'
                            : entry.lastStatus === 'fallback'
                              ? 'bg-amber-500/15 text-amber-400'
                              : entry.lastStatus === 'error'
                                ? 'bg-[var(--loss-bg)] text-[var(--loss)]'
                                : 'bg-[var(--bg-card)] text-[var(--text-dim)]'
                        }`}
                      >
                        {entry.lastStatus}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between font-mono-num text-[10px] text-[var(--text-muted)]">
                      <span>
                        {entry.requests} req{entry.failures > 0 ? ` (${entry.failures} err)` : ''}
                        {entry.lastLatencyMs ? ` · ${entry.lastLatencyMs}ms` : ''}
                      </span>
                      <span className="font-semibold text-[var(--text-main)]">
                        {entry.totalTokens.toLocaleString()} tok
                      </span>
                    </div>
                    <div className="mt-0.5 font-mono-num text-[9px] text-[var(--text-dim)]">
                      In: {entry.promptTokens.toLocaleString()} · Out: {entry.outputTokens.toLocaleString()}
                    </div>
                    {entry.lastError && (
                      <div className="mt-1 truncate text-[9px] text-[var(--loss)]">
                        {entry.lastError}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setHistoryOpen((prev) => !prev)}
            title="Toggle chat history"
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
              historyOpen
                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]'
                : 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-main)] hover:bg-[var(--bg-card-hover)]'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">History</span>
            <span className="rounded bg-[var(--bg-input)] px-1.5 py-0.5 font-mono-num text-[10px] text-[var(--text-muted)]">
              {parrotChats.length}
            </span>
          </button>

          <button
            type="button"
            onClick={handleNewChat}
            title="Start a new chat"
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-main)] transition-colors hover:bg-[var(--bg-card-hover)]"
          >
            <Plus className="h-3.5 w-3.5 text-[var(--profit)]" />
            <span className="hidden sm:inline">New Chat</span>
          </button>

          <button
            type="button"
            onClick={() => void startLiveCall()}
            title={isOnCall ? 'End Live Call' : 'Start Real-Time Live Voice Call'}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
              isOnCall
                ? 'border-[var(--loss-border)] bg-[var(--loss-bg)] text-[var(--loss)]'
                : 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-main)] hover:bg-[var(--bg-card-hover)]'
            }`}
          >
            {isOnCall ? <PhoneOff className="h-3.5 w-3.5" /> : <Phone className="h-3.5 w-3.5 text-[var(--profit)]" />}
            <span>{isOnCall ? 'End Call' : 'Live Call'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !voiceEnabled;
              setVoiceEnabled(next);
              if (next) happyChirp();
              else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                window.speechSynthesis.cancel();
              }
              showToast(next ? 'Parrot AI voice ON' : 'Parrot AI voice muted', 'info');
            }}
            title={voiceEnabled ? 'Mute voice (TTS)' : 'Enable voice (TTS)'}
            className={`cursor-pointer rounded-lg border p-2 transition-colors ${
              voiceEnabled
                ? 'border-[var(--profit-border)] bg-[var(--profit-bg)] text-[var(--profit)]'
                : 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
            }`}
          >
            {voiceEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={handleResetChat}
            title="Clear current chat"
            className="cursor-pointer rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-2 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-card-hover)] hover:text-[var(--text-main)]"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main Body: Optional Chat History Sidebar + Messages Area */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {historyOpen && (
          <aside className="flex w-64 shrink-0 flex-col border-r border-[var(--border-color)] bg-[var(--bg-sidebar)]">
            <div className="flex items-center justify-between border-b border-[var(--border-color)] px-3.5 py-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-main)]">
                <History className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                <span>Chat History</span>
              </div>
              <div className="flex items-center gap-1">
                {isAuthenticated && (
                  <span
                    title={
                      cloudStatus.status === 'syncing'
                        ? 'Syncing chats to Google Drive...'
                        : 'Saved in Google Drive'
                    }
                    className="inline-flex items-center gap-1 rounded bg-[var(--profit-bg)] px-1.5 py-0.5 font-mono-num text-[9px] font-semibold text-[var(--profit)]"
                  >
                    <Cloud className="h-2.5 w-2.5" />
                    <span>{cloudStatus.status === 'syncing' ? 'Syncing' : 'Drive'}</span>
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setHistoryOpen(false)}
                  aria-label="Close chat history"
                  className="cursor-pointer rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-card-hover)] hover:text-[var(--text-main)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-1 overflow-y-auto p-2">
              {parrotChats.map((chat) => {
                const isActive = chat.id === activeSession?.id;
                const userCount = chat.messages.filter((m) => m.role === 'user').length;
                return (
                  <div
                    key={chat.id}
                    className={`group flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 transition-colors ${
                      isActive
                        ? 'border-[var(--accent-primary)]/50 bg-[var(--bg-card)] text-[var(--text-main)]'
                        : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-card-hover)] hover:text-[var(--text-main)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        selectParrotChat(chat.id);
                        setPendingAction(null);
                      }}
                      className="flex min-w-0 flex-1 cursor-pointer items-start gap-2 text-left"
                    >
                      <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold">{chat.title}</div>
                        <div className="mt-0.5 flex items-center gap-1.5 font-mono-num text-[10px] text-[var(--text-dim)]">
                          <span>{userCount} {userCount === 1 ? 'prompt' : 'prompts'}</span>
                          <span>•</span>
                          <span>{formatChatTimestamp(chat.updatedAt)}</span>
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteParrotChat(chat.id);
                      }}
                      title="Delete chat"
                      aria-label={`Delete ${chat.title}`}
                      className="cursor-pointer rounded p-1 text-[var(--text-dim)] opacity-0 transition-opacity group-hover:opacity-100 hover:bg-[var(--loss-bg)] hover:text-[var(--loss)]"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </aside>
        )}

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">

      {/* Active Live Call Waveform Banner */}
      {isOnCall && (
        <div className="flex items-center justify-between border-b border-[var(--profit-border)] bg-[var(--profit-bg)] px-5 py-2 text-xs">
          <div className="flex items-center gap-2.5">
            <div className="flex h-5 items-end gap-0.5" aria-hidden="true">
              {[0.4, 0.9, 0.6, 1, 0.5].map((h, i) => (
                <motion.span
                  key={i}
                  className="w-1 rounded-full bg-[var(--profit)]"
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
            <span className="font-mono-num text-[11px] font-semibold text-[var(--profit)]">
              {liveState === 'connecting'
                ? 'Connecting live audio...'
                : liveState === 'speaking'
                  ? 'Parrot AI is speaking…'
                  : 'Listening…'}
            </span>
          </div>
          <button
            type="button"
            onClick={stopLiveCall}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[var(--loss)] px-2.5 py-1 text-[11px] font-bold text-white transition-opacity hover:opacity-90"
          >
            <PhoneOff className="h-3 w-3" />
            <span>End Call</span>
          </button>
        </div>
      )}

      {/* Messages Area */}
      <div className="flex-1 space-y-4 overflow-y-auto bg-[var(--bg-app)] px-5 py-5">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[82%] rounded-2xl px-4 py-3 text-[13px] leading-relaxed ${
                m.role === 'user'
                  ? 'rounded-br-sm bg-[var(--accent-primary)] text-white'
                  : 'rounded-bl-sm border border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-main)]'
              }`}
            >
              {m.role === 'assistant' && m.mood && (
                <div className="mb-1.5 flex items-center gap-1.5 font-mono-num text-[10px] font-bold tracking-wider text-[var(--text-dim)] uppercase">
                  <span>Parrot AI</span>
                  <span>•</span>
                  <span className="text-[var(--profit)]">{m.mood}</span>
                </div>
              )}

              {renderFormattedText(m.content)}

              {m.isError && m.retryPrompt && (
                <button
                  type="button"
                  onClick={() => void sendMessage(m.retryPrompt)}
                  className="mt-2.5 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-input)] px-3 py-1 text-xs font-semibold text-[var(--text-main)] transition-colors hover:bg-[var(--bg-card-hover)]"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Retry</span>
                </button>
              )}

              {m.actions && m.actions.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-[var(--border-subtle)] pt-2.5">
                  {m.actions.map((a, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => executeSafeAction(a)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[var(--profit-border)] bg-[var(--profit-bg)] px-2.5 py-1 font-mono-num text-[11px] font-semibold text-[var(--profit)] hover:opacity-90"
                    >
                      <Sparkles className="h-3 w-3" />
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
          <div className="max-w-lg rounded-xl border border-amber-500/40 bg-[var(--bg-card)] p-3.5 text-xs text-[var(--text-main)]">
            <div className="font-bold">
              Confirm note update on {pendingAction.symbol || pendingAction.tradeId}?
            </div>
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">&ldquo;{pendingAction.note}&rdquo;</p>
            <div className="mt-2.5 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  void updateTradeNote(pendingAction.tradeId!, pendingAction.note || '', pendingAction.tags);
                  setPendingAction(null);
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-[var(--profit)] px-3 py-1 text-[11px] font-bold text-white hover:opacity-90"
              >
                <Check className="h-3 w-3" /> Apply
              </button>
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="cursor-pointer rounded-md border border-[var(--border-color)] px-3 py-1 text-[11px] font-semibold text-[var(--text-muted)] hover:bg-[var(--bg-card-hover)]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {loading && (
          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--profit)]" />
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--profit)] [animation-delay:120ms]" />
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--profit)] [animation-delay:240ms]" />
            <span>Parrot AI is scanning your trade logs...</span>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Quick Prompts */}
      <div className="flex gap-2 overflow-x-auto border-t border-[var(--border-color)] bg-[var(--bg-sidebar)] px-5 py-2.5">
        {QUICK_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => void sendMessage(prompt)}
            className="shrink-0 cursor-pointer rounded-full border border-[var(--border-color)] bg-[var(--bg-card)] px-3 py-1 text-[11px] font-medium text-[var(--text-muted)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--text-main)]"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Input Bar */}
      <div className="flex items-center gap-2.5 border-t border-[var(--border-color)] bg-[var(--bg-card)] px-5 py-3">
        <button
          type="button"
          onClick={toggleMic}
          title={listening ? 'Stop listening' : 'Speak to Parrot AI'}
          className={`flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-all ${
            listening
              ? 'animate-pulse border-[var(--loss)] bg-[var(--loss-bg)] text-[var(--loss)]'
              : 'border-[var(--border-color)] bg-[var(--bg-input)] text-[var(--text-muted)] hover:border-[var(--accent-primary)] hover:text-[var(--text-main)]'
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
          placeholder={
            listening
              ? 'Listening...'
              : 'Ask Parrot AI to scan trades, compare accounts, or analyze performance...'
          }
          className="h-10 flex-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] px-3.5 text-xs text-[var(--text-main)] placeholder-[var(--text-dim)] outline-none focus:border-[var(--accent-primary)]"
        />

        <button
          type="button"
          onClick={() => void sendMessage()}
          disabled={loading || !input.trim()}
          aria-label="Send message"
          className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[var(--accent-primary)] text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Send className="h-4 w-4" />
        </button>
      </div>
        </div>
      </div>
    </div>
  );
}
