import type { NextRequest } from 'next/server';
import { runVercelHandler } from '@/lib/server/vercel-adapter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const authHandler = require('../../../../../api/auth.js');

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ route: string }> }
) {
  const { route } = await context.params;
  return runVercelHandler(request, route, authHandler);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ route: string }> }
) {
  const { route } = await context.params;
  return runVercelHandler(request, route, authHandler);
}

export async function OPTIONS(
  request: NextRequest,
  context: { params: Promise<{ route: string }> }
) {
  const { route } = await context.params;
  return runVercelHandler(request, route, authHandler);
}
