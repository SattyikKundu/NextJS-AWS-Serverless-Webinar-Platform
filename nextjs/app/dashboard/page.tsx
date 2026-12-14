// Render a static loading shell while user-specific cookies are checked on request.
import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { organizerSession, hasRefreshCookie } from '@/lib/auth/session';

// This component reads the request's verified Cognito session and must not be prerendered.
async function OrganizerDashboardContent() {
  // Authentication and token expiry must be evaluated for each request.
  await connection();
  const user = await organizerSession();
  if (!user) {
    // Refresh only when a refresh cookie exists.
    // Otherwise show an explicit authentication error instead of restarting login.
    redirect((await hasRefreshCookie()) ? '/auth/refresh' : '/auth/error?reason=session_missing');
  }

  return (
    <main className="mx-auto max-w-3xl p-10">
      <h1 className="text-3xl font-semibold">Organizer dashboard</h1>
      <p className="mt-3">Signed in with a verified Cognito organizer session.</p>
      <p className="mt-2 text-sm">Organizer: {user.username}</p>
      <p className="mt-6">Webinar management features will be added in later branches.</p>
      <form action="/auth/logout" method="post" className="mt-8">
        <button type="submit" className="rounded bg-zinc-900 px-5 py-3 text-white">Sign out</button>
      </form>
    </main>
  );
}

// Cache Components can prerender this public shell while streaming protected content per request.
export default function OrganizerDashboard() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-3xl p-10"><p>Checking organizer session…</p></main>}>
      <OrganizerDashboardContent />
    </Suspense>
  );
}
