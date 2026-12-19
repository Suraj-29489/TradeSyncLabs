import type { NextRequest } from 'next/server';
import { runVercelHandler } from '@/lib/server/vercel-adapter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const driveHandler = require('../../../../../api/drive.js');

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ route: string }> }
) {
  const { route } = await context.params;
  return runVercelHandler(request, route, driveHandler);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ route: string }> }
) {
  const { route } = await context.params;
  return runVercelHandler(request, route, driveHandler);
}

export async function OPTIONS(
  request: NextRequest,
  context: { params: Promise<{ route: string }> }
) {
  const { route } = await context.params;
  return runVercelHandler(request, route, driveHandler);
}
