// Logout is POST-only so third-party links cannot silently log a user out.
import { NextRequest, NextResponse } from 'next/server';
import { authConfig } from '@/lib/auth/config';
import { accessCookieName, refreshCookieName, stateCookieName,
  verifierCookieName } from '@/lib/auth/session';


export async function POST(request: NextRequest) {
  const cfg = authConfig();
  // Reject cross-origin form posts to prevent logout CSRF.
  if (request.headers.get('origin') !== cfg.origin) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const url = new URL('/logout', cfg.domain);
  url.search = new URLSearchParams({ client_id: cfg.clientId,
    logout_uri: cfg.logoutUri }).toString();
  const response = NextResponse.redirect(url, { status: 303 });
  for (const name of [accessCookieName, refreshCookieName, stateCookieName, verifierCookieName]) {
    response.cookies.delete(name);
  }
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
