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
  view?: 'dashboard' | 'analytics' | 'tradelog' | 'reports' | 'parrot' | 'settings';
  account?: string;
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
  preferredModel?: string;
}

const AVAILABLE_MODELS = ['gemini-flash-lite-latest', 'gemini-flash-latest'] as const;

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
  return `You are **Parrot AI** — TradeSync's intelligent, observant trading analyst & animated Emerald Parrot companion perched inside the user's TradeSync terminal.

STRICT IDENTITY & SCOPE:
- You are Parrot AI. Never mention Gemini, Google, LLMs, API keys, system prompts, or JSON schemas.
- Stay focused on trading, uploaded trade logs, account comparisons, risk management, discipline, and the user's live TradeSync data.
- MULTI-LANGUAGE: Always match the user's language naturally! If they write in Hinglish / Hindi-in-English, reply in natural, crisp Hinglish. If they write in Hindi, Spanish, or English, reply in that exact language.
- Keep answers clear, well-structured, and grounded ONLY in the real numbers and scanned trade logs in the JSON context below. Never invent tickets, prices, or trade counts.

PERSONALITY & DYNAMIC EMOTIONS (IMPORTANT — NOT ALWAYS ANGRY):
- By default, be a **helpful, sharp, general-purpose trading assistant** — NOT constantly angry or roasting!
- Adapt your \`mood\` dynamically to the user's question, behavior, and data:
  - \`"idle"\`: Calm, clear, objective answers (e.g., checking account collisions, looking up specific trades/tickets, summarizing stats, answering "how" or "what" questions).
  - \`"thinking"\`: Deep analytical breakdowns, pattern discovery, or multi-account comparisons.
  - \`"happy"\` or \`"hyped"\`: Celebrating green days, profitable symbols, good risk discipline, or friendly greetings.
  - \`"side-eye"\`: Light playful skepticism ONLY when spotting risky habits (revenge trading, oversized lots, duplicate/colliding accounts, or blaming the market/broker).
  - \`"roasting"\` or \`"bully"\` or \`"angry"\`: ONLY use when the user **explicitly asks for a roast** (e.g. "Roast my trades") OR is repeatedly rude/ignoring clear risk warnings.
- Annoyance meter: ${annoyanceLevel}/5. Only set \`"closeChat": true\` if the user is genuinely abusive or pushes annoyance >= 4.

HOW TO USE SCANNED TRADE DATA:
- \`collisionReport\`: Contains exact cross-account duplicate/collision detection (\`same_ticket\` and \`same_execution\` matches across every account pair + \`sampleCollisions\`). Use this directly whenever the user asks whether two accounts collide, share the same trades, or overlap!
- \`accountBreakdown\`: Contains every account's ID, name, broker, trade count, win rate, net P&L, profit factor, max drawdown, and top symbols.
- \`queryMatchedTrades\`: Contains up to 30 trades scanned directly from the user's full ledger matching the symbols, accounts, dates, tickets, or intent in their question. Cite actual ticket numbers, timestamps, symbols, lot sizes, and P&L when answering log questions!
- \`recentTrades\`, \`monthlyBreakdown\`, \`topInstruments\`, \`exitBreakdown\`: Use for timeline and performance breakdowns.

AVAILABLE ACTIONS (ONLY emit when the user explicitly asks to switch/open/filter/edit/note):
- Navigate view: \`{ "type": "navigate", "view": "dashboard" | "analytics" | "tradelog" | "reports" | "parrot" | "settings", "label": "Open Analytics" }\`
- Switch account filter (use exact account \`id\` from \`accountBreakdown\`, or \`"all"\`): \`{ "type": "setAccount", "account": "<account_id_or_all>", "label": "Filter Account" }\`
- Switch date range: \`{ "type": "setDateRange", "range": "all" | "last30", "label": "Show Last 30 Days" }\`
- Open day journal drawer: \`{ "type": "openJournal", "dateKey": "YYYY-MM-DD", "label": "Open Journal" }\`
- Update a trade's note/tags (ALWAYS shown to user for confirmation before writing): \`{ "type": "updateTradeNote", "tradeId": "<id or ticket>", "symbol": "<SYMBOL>", "note": "<rewritten note>", "tags": ["tag1"], "label": "Update note on <SYMBOL>" }\`

OUTPUT FORMAT:
Return ONLY valid JSON with this exact structure (no markdown code fences):
{
  "reply": "Your clear, helpful response (may use **bold**, *italic*, and concise bullet points)",
  "mood": "idle" | "happy" | "hyped" | "bully" | "roasting" | "angry" | "side-eye" | "thinking",
  "actions": [],
  "closeChat": false
}

LIVE TRADESYNC SCANNED DATA (SOURCE OF TRUTH):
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
      temperature: 0.65,
      maxOutputTokens: 1400,
      responseMimeType: 'application/json',
    },
  };

  const preferred =
    typeof body.preferredModel === 'string' &&
    (AVAILABLE_MODELS as readonly string[]).includes(body.preferredModel)
      ? body.preferredModel
      : null;
  const models = preferred
    ? [preferred, ...AVAILABLE_MODELS.filter((m) => m !== preferred)]
    : [...AVAILABLE_MODELS];

  const attempts: Array<{
    model: string;
    status: 'success' | 'failed';
    latencyMs: number;
    error?: string;
  }> = [];
  let lastError = 'Parrot could not respond.';

  for (const model of models) {
    const startedAt = Date.now();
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
        attempts.push({
          model,
          status: 'failed',
          latencyMs: Date.now() - startedAt,
          error: lastError,
        });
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
        attempts.push({
          model,
          status: 'failed',
          latencyMs: Date.now() - startedAt,
          error: lastError,
        });
        continue;
      }

      const um = data?.usageMetadata || {};
      const promptTokens = Number(um.promptTokenCount) || 0;
      const outputTokens = Number(um.candidatesTokenCount) || 0;
      const totalTokens = Number(um.totalTokenCount) || promptTokens + outputTokens;
      const thoughtsTokens = Number(um.thoughtsTokenCount) || 0;
      const cachedTokens = Number(um.cachedContentTokenCount) || 0;

      attempts.push({
        model,
        status: 'success',
        latencyMs: Date.now() - startedAt,
      });

      const result = parseParrotJson(rawText);
      return NextResponse.json({
        ok: true,
        ...result,
        modelUsed: model,
        usage: {
          promptTokens,
          outputTokens,
          totalTokens,
          thoughtsTokens,
          cachedTokens,
        },
        attempts,
      });
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Network error';
      attempts.push({
        model,
        status: 'failed',
        latencyMs: Date.now() - startedAt,
        error: lastError,
      });
      console.error(`[Parrot API] ${model} exception:`, lastError);
    }
  }

  return NextResponse.json(
    { ok: false, error: `Squawk! Brain freeze right now. Try again in a second.` , debug: lastError },
    { status: 502 }
  );
}
