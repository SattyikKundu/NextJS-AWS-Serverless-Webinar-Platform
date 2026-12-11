// Server-side proxy demonstrating the real API Gateway authorization boundary.
// The browser never receives the Cognito access token from our HTTP-only cookie.
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { connection } from 'next/server';
import { accessCookieName } from '@/lib/auth/session';
import { verifyOrganizerAccessToken } from '@/lib/auth/tokens';

export async function GET() {
  // Keep JWT validation and cookie access in the request lifecycle, never prerender.
  await connection();
  const accessToken = (await cookies()).get(accessCookieName)?.value;
  if (!accessToken) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    // Verify the access token before forwarding it to the AWS endpoint.
    await verifyOrganizerAccessToken(accessToken);
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const baseUrl = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '');
  if (!baseUrl || !/^https:\/\/[a-z0-9-]+\.execute-api\.[a-z0-9-]+\.amazonaws\.com\/dev$/.test(baseUrl)) {
    return NextResponse.json({ error: 'Backend identity endpoint not configured' }, { status: 503 });
  }
  try {
    // Send the token only over HTTPS to the explicitly configured AWS development API.
    const response = await fetch(`${baseUrl}/organizer/me`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      // Keep upstream responses generic; never echo raw vendor errors or tokens.
      return NextResponse.json({ error: response.status === 401 || response.status === 403 ? 'Forbidden' : 'Backend unavailable' },
        { status: response.status === 401 || response.status === 403 ? response.status : 502,
          headers: { 'Cache-Control': 'no-store' } });
    }
    const body: unknown = await response.json();
    if (!body || typeof body !== 'object' || !('role' in body) || body.role !== 'organizer') {
      return NextResponse.json({ error: 'Unexpected backend response' }, { status: 502 });
    }
    return NextResponse.json(body, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Backend unavailable' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
