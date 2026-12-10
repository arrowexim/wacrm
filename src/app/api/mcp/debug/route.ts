// GET /api/mcp/debug — admin-only view of recent connector events.
import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { recentTrace } from '@/lib/mcp/trace';

export async function GET() {
  try {
    await requireRole('admin');
    return NextResponse.json({ events: recentTrace() }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return toErrorResponse(err);
  }
}
