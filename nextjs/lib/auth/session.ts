// Cookies remain HTTP-only and same-site; no JWT is exposed to client JavaScript.
import 'server-only';
import { cookies } from 'next/headers';
import { verifyOrganizerAccessToken } from './tokens';

export const accessCookieName = 'webinar_organizer_access';
export const refreshCookieName = 'webinar_organizer_refresh';
export const stateCookieName = 'webinar_oauth_state';
export const verifierCookieName = 'webinar_oauth_verifier';

// Secure cookies are required outside local HTTP development.
export function cookieBase(origin: string) {
  return { httpOnly: true as const, sameSite: 'lax' as const,
    secure: new URL(origin).protocol === 'https:', path: '/' };
}

// Avoid logging raw access/refresh tokens when validation fails.
export async function organizerSession() {
  const store = await cookies();
  const token = store.get(accessCookieName)?.value;
  if (!token) return null;
  try { return await verifyOrganizerAccessToken(token); }
  catch { return null; }
}

export async function hasRefreshCookie() {
  return Boolean((await cookies()).get(refreshCookieName)?.value);
}
