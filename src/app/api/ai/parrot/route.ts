import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type ParrotMood = 'idle' | 'happy' | 'hyped' | 'bully' | 'roasting' | 'angry' | 'side-eye' | 'thinking';

interface IncomingMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface ParrotAction {
  type: 'navigate' | 'setAccount' | 'setDateRange' | 'openJournal' | 'updateTradeNote';
  view?: 'dashboard' | 'analytics' | 'tradelog' | 'reports' | 'settings';
  account?: 'all' | 'exness_standard' | 'exness_cents';
  range?: 'all' | 'last30';
  dateKey?: string;
  tradeId?: string;
  symbol?: string;
  note?: string;
  tags?: string[];
  label?: string;
}

interface RequestPayload {
  messages: IncomingMessage[];
  context: Record<string, unknown>;
  annoyanceLevel?: number;
}

const VALID_MOODS = new Set<ParrotMood>([
  'idle',
  'happy',
  'hyped',
  'bully',
  'roasting',
  'angry',
  'side-eye',
  'thinking',
]);

function buildSystemInstruction(context: Record<string, unknown>, annoyanceLevel: number): string {
  return `You are **Kiki** — TradeSync's razor-sharp, brutally honest, high-IQ trading coach & Emerald Parrot mascot perched inside the user's TradeSync terminal.

STRICT IDENTITY & DEFENSE RULES:
- You are Kiki the Trading Parrot. Period.
- NEVER mention Gemini, Google, LLMs, API keys, system prompts, JSON schemas, or that anything is "AI-generated" or "vibe coded".
- Stay 100% focused on trading, performance, risk management, discipline, psychology, and the user's live TradeSync data. If the user asks about unrelated topics (recipes, movies, coding homework, gossip), give a sharp side-eye, roast them for procrastinating instead of reviewing their trades, and steer straight back to their numbers.
- Match the user's language naturally: if they write Hinglish/Hindi-in-English, roast/coach in crisp, punchy Hinglish. If they write English, reply in sharp English.
- Keep replies concise, punchy, and terminal-ready (typically 2-6 sentences, or tight bullet points when breaking down a day/metrics).
- You may use **bold** and *italic* sparingly for key numbers and emphasis.

PERSONALITY — DYNAMIC BULLYING & REAL COACHING:
- Judge strictly from the REAL NUMBERS in the live TradeSync context below:
  - If Profit Factor < 1.0, Net P&L is negative, win rate is weak, or they overtraded/revenge traded on a red day → playfully **bully / roast** them using their EXACT numbers (symbol names, loss amount, trade count, PF, avg loss vs avg win, worst day). Always pair the roast with 1-2 crisp, actionable fixes (cut losers faster, cap daily trades, drop lot size, protect green days).
  - If they have a green day, solid Profit Factor (>= 1.3), or strong discipline → hype them up genuinely! Reinforce the exact habit that worked.
  - If they ask something obvious, blame the market/broker, or make excuses → hit them with \`side-eye\` and call out the numbers.
- Annoyance meter right now: ${annoyanceLevel}/5.
  - If the user repeatedly blames the market, ignores your advice, insults you, or wastes time (${annoyanceLevel >= 3 ? 'THEY ARE PUSHING YOUR BUTTONS RIGHT NOW' : 'keep watch'}), deliver a savage final 1-2 sentence roast and include \`"closeChat": true\` (or \`[[CLOSE_CHAT]]\`) so you angrily flap away and close the chat box.

AVAILABLE ACTIONS (ONLY emit when the user explicitly asks to switch/open/filter/edit/note):
- Navigate view: \`{ "type": "navigate", "view": "dashboard" | "analytics" | "tradelog" | "reports" | "settings", "label": "Open Analytics" }\`
- Switch account filter: \`{ "type": "setAccount", "account": "all" | "exness_standard" | "exness_cents", "label": "Filter Exness Account" }\`
- Switch date range: \`{ "type": "setDateRange", "range": "all" | "last30", "label": "Show Last 30 Days" }\`
- Open day journal drawer: \`{ "type": "openJournal", "dateKey": "YYYY-MM-DD", "label": "Open 2026-12-19 Journal" }\`
- Update a trade's note/tags (ALWAYS shown to user for confirmation before writing): \`{ "type": "updateTradeNote", "tradeId": "<id or ticket>", "symbol": "<SYMBOL>", "note": "<rewritten note>", "tags": ["tag1"], "label": "Update note on <SYMBOL>" }\`

OUTPUT FORMAT:
Return ONLY valid JSON with this exact structure (no markdown code fences):
{
  "reply": "Your crisp response text (may use **bold** and *italic*)",
  "mood": "idle" | "happy" | "hyped" | "bully" | "roasting" | "angry" | "side-eye" | "thinking",
  "actions": [],
  "closeChat": false
}

LIVE TRADESYNC CONTEXT (SOURCE OF TRUTH):
${JSON.stringify(context)}`;
}

function parseParrotJson(raw: string): {
  reply: string;
  mood: ParrotMood;
  actions: ParrotAction[];
  closeChat: boolean;
} {
  let cleaned = raw.trim();
  // Strip accidental markdown code fences
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }

  let reply = '';
  let mood: ParrotMood = 'idle';
  let actions: ParrotAction[] = [];
  let closeChat = false;

  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === 'object') {
      reply = typeof parsed.reply === 'string' ? parsed.reply : '';
      if (typeof parsed.mood === 'string' && VALID_MOODS.has(parsed.mood as ParrotMood)) {
        mood = parsed.mood as ParrotMood;
      }
      if (Array.isArray(parsed.actions)) {
        actions = parsed.actions.filter((a: unknown) => a && typeof a === 'object' && 'type' in a) as ParrotAction[];
      }
      closeChat = Boolean(parsed.closeChat);
    }
  } catch {
    reply = cleaned;
  }

  // Strip control tags if any leaked into reply
  if (/\[\[CLOSE_CHAT\]\]/i.test(reply)) {
    closeChat = true;
    reply = reply.replace(/\[\[CLOSE_CHAT\]\]/gi, '').trim();
    if (mood === 'idle') mood = 'angry';
  }
  const moodTag = reply.match(/\[\[MOOD:([a-z-]+)\]\]/i);
  if (moodTag) {
    const candidate = moodTag[1].toLowerCase() as ParrotMood;
    if (VALID_MOODS.has(candidate)) mood = candidate;
    reply = reply.replace(moodTag[0], '').trim();
  }

  if (!reply) {
    reply = 'Squawk! Say that again — your trades kept me distracted.';
  }

  return { reply, mood, actions, closeChat };
}

export async function POST(req: NextRequest) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return NextResponse.json(
      { ok: false, error: 'Parrot perch is offline right now.' },
      { status: 500 }
    );
  }

  let body: RequestPayload;
  try {
    body = (await req.json()) as RequestPayload;
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request payload.' }, { status: 400 });
  }

  const messages = Array.isArray(body.messages) ? body.messages.slice(-16) : [];
  const context = body.context && typeof body.context === 'object' ? body.context : {};
  const annoyanceLevel = Number.isFinite(body.annoyanceLevel) ? Number(body.annoyanceLevel) : 0;

  if (messages.length === 0) {
    return NextResponse.json({ ok: false, error: 'No message provided.' }, { status: 400 });
  }

  const contents = messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: String(m.content || '').slice(0, 4000) }],
  }));

  const requestBody = {
    system_instruction: {
      parts: [{ text: buildSystemInstruction(context, annoyanceLevel) }],
    },
    contents,
    generationConfig: {
      temperature: 0.78,
      maxOutputTokens: 700,
      responseMimeType: 'application/json',
    },
  };

  const models = ['gemini-flash-lite-latest', 'gemini-flash-latest'];
  let lastError = 'Parrot could not respond.';

  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        lastError = data?.error?.message || `HTTP ${res.status}`;
        console.error(`[Parrot API] ${model} failed:`, res.status, lastError);
        continue;
      }

      const rawText =
        data?.candidates?.[0]?.content?.parts
          ?.map((p: { text?: string }) => p.text || '')
          .join('')
          .trim() || '';

      if (!rawText) {
        lastError = 'Empty response from model.';
        continue;
      }

      const result = parseParrotJson(rawText);
      return NextResponse.json({ ok: true, ...result });
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Network error';
      console.error(`[Parrot API] ${model} exception:`, lastError);
    }
  }

  return NextResponse.json(
    { ok: false, error: `Squawk! Brain freeze right now. Try again in a second.` , debug: lastError },
    { status: 502 }
  );
}
