import { connection } from 'next/server';
// Refresh tokens only on the server; redirect to Cognito login if refresh is no longer valid.
import { NextRequest, NextResponse } from 'next/server';
import { authConfig } from '@/lib/auth/config';
import { accessCookieName, refreshCookieName, cookieBase } from '@/lib/auth/session';
import { verifyOrganizerAccessToken } from '@/lib/auth/tokens';


export async function GET(request: NextRequest) {
  // Authentication must run during an actual request.
  await connection();
  const cfg = authConfig();
  const refreshToken = request.cookies.get(refreshCookieName)?.value;
  const relogin = () => {
  const response = NextResponse.redirect(new URL('/auth/error?reason=session_expired', cfg.origin), { status: 303 });
    response.cookies.delete(accessCookieName);
    response.cookies.delete(refreshCookieName);
    return response;
  };
  if (!refreshToken) return relogin();
  try {
    const result = await fetch(`${cfg.domain}/oauth2/token`, {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(10000),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', client_id: cfg.clientId,
        refresh_token: refreshToken }),
    });
    if (!result.ok) return relogin();
    const tokens = await result.json() as { access_token?: string; expires_in?: number; refresh_token?: string };
    if (!tokens.access_token) return relogin();
    await verifyOrganizerAccessToken(tokens.access_token);
    const response = NextResponse.redirect(new URL('/dashboard', cfg.origin), { status: 303 });
    response.cookies.set(accessCookieName, tokens.access_token, {
      ...cookieBase(cfg.origin), maxAge: Math.min(tokens.expires_in ?? 900, 900),
    });
    if (tokens.refresh_token) {
      response.cookies.set(refreshCookieName, tokens.refresh_token, {
        ...cookieBase(cfg.origin), maxAge: 86400,
      });
    }
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch { return relogin(); }
}
