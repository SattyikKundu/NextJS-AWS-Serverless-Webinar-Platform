import { connection } from 'next/server';
// Local authenticated identity endpoint for testing the frontend session boundary.
import { NextResponse } from 'next/server';
import { organizerSession } from '@/lib/auth/session';



export async function GET() {
  // Authentication must run during an actual request.
  await connection();
  const user = await organizerSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, {
    status: 401, headers: { 'Cache-Control': 'no-store' },
  });
  return NextResponse.json({ subject: user.subject, username: user.username }, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
