// Keep the established request-time Cognito session gate and streaming shell.
import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { organizerSession, hasRefreshCookie } from '@/lib/auth/session';
import WebinarDashboard from '@/features/webinars/WebinarDashboard';

async function OrganizerDashboardContent() {
  await connection();
  const user = await organizerSession();
  if (!user) {
    redirect((await hasRefreshCookie()) ? '/auth/refresh' : '/auth/error?reason=session_missing');
  }
  return (
    <main className="mx-auto max-w-5xl px-5 py-10">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">Organizer dashboard</h1>
          <p className="mt-2 text-sm text-zinc-500">Signed in as {user.username}</p>
        </div>
        <form action="/auth/logout" method="post">
          <button type="submit" className="rounded-md border px-4 py-2 hover:bg-zinc-100 dark:hover:bg-zinc-800">Sign out</button>
        </form>
      </div>
      <WebinarDashboard />
    </main>
  );
}

export default function OrganizerDashboard() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-5xl p-10">Checking organizer session…</main>}>
      <OrganizerDashboardContent />
    </Suspense>
  );
}
