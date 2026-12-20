import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST() {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return NextResponse.json(
      { ok: false, error: 'Live voice service is not configured.' },
      { status: 500 }
    );
  }

  try {
    const expireTime = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const res = await fetch('https://generativelanguage.googleapis.com/v1alpha/auth_tokens', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        uses: 1,
        expireTime,
      }),
    });

    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.name) {
      const msg = data?.error?.message || `HTTP ${res.status}`;
      console.error('[Parrot Live Token] Failed:', res.status, msg);
      return NextResponse.json(
        { ok: false, error: 'Could not start live voice session.' },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      token: data.name,
      model: 'models/gemini-2.5-flash-native-audio-latest',
    });
  } catch (err) {
    console.error('[Parrot Live Token] Exception:', err);
    return NextResponse.json(
      { ok: false, error: 'Network error starting live voice session.' },
      { status: 500 }
    );
  }
}
