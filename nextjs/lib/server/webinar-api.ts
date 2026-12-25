import 'server-only';
import { cookies } from 'next/headers';
import { connection, NextResponse } from 'next/server';
import { accessCookieName } from '@/lib/auth/session';
import { verifyOrganizerAccessToken } from '@/lib/auth/tokens';

// All upstream requests are authenticated server-side; never send the access token to the browser.
const noStore = { 'Cache-Control': 'no-store' };

export async function forwardWebinarRequest(method: 'GET' | 'POST' | 'PATCH', suffix = '', body?: unknown) {
  await connection();
  const token = (await cookies()).get(accessCookieName)?.value;
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: noStore });
  try {
    await verifyOrganizerAccessToken(token);
  }
  catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: noStore });
  }

  // Preserve the already-established development API allowlist.
  const base = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '');
  if (!base || !/^https:\/\/[a-z0-9-]+\.execute-api\.[a-z0-9-]+\.amazonaws\.com\/dev$/.test(base)) {
    return NextResponse.json({ error: 'Webinar API not configured' }, { status: 503, headers: noStore });
  }

  try {
    const upstream = await fetch(`${base}/organizer/webinars${suffix}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(method !== 'GET' ? { body: JSON.stringify(body) } : {}),
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });

    // Parse only JSON. Avoid returning raw upstream HTML or internal infrastructure errors.
    const contentType = upstream.headers.get('content-type') ?? '';
    if (!contentType.toLowerCase().includes('application/json')) {
      return NextResponse.json({ error: 'Unexpected backend response' }, { status: 502, headers: noStore });
    }
    const data: unknown = await upstream.json();
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return NextResponse.json({ error: 'Unexpected backend response' }, { status: 502, headers: noStore });
    }
    if (upstream.ok) return NextResponse.json(data, { status: upstream.status, headers: noStore });

    const errorText = 'error' in data && typeof data.error === 'string' ? data.error : 'Request failed';
    const allowed = [400, 401, 403, 404, 405, 409, 422];
    return NextResponse.json(
      { error: allowed.includes(upstream.status) ? errorText : 'Backend unavailable' },
      { status: allowed.includes(upstream.status) ? upstream.status : 502, headers: noStore },
    );
  }
  catch {
    return NextResponse.json({ error: 'Backend unavailable' }, { status: 502, headers: noStore });
  }
}

// Same-origin protection for cookie-authenticated mutations.
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) {
    return false;
  }
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  }
  catch {
    return false;
  }
}

export async function jsonBody(request: Request): Promise<{ ok: true; value: Record<string, unknown> } | { ok: false }> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return { ok: false };
  }
  try {
    const raw = await request.text();
    if (raw.length > 20000) {
      return { ok: false };
    }
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return { ok: false };
    }
    return { ok: true, value: value as Record<string, unknown> };
  }
  catch {
    return { ok: false };
  }
}
