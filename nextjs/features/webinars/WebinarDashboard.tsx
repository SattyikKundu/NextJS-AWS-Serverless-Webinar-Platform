'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';

type Webinar = {
  webinarId: string;
  title: string;
  description?: string;
  startsAtUtc: string;
  timezone: string;
  capacity: number;
  activeSeats?: number;
  status: 'draft' | 'published' | 'canceled';
  revision: number;
};

type FormValues = {
  title: string;
  description: string;
  startsLocal: string;
  timezone: string;
  capacity: string;
};

const emptyForm: FormValues = {
  title: '', description: '', startsLocal: '', timezone: 'America/New_York', capacity: '50',
};

// Convert a stored UTC timestamp to the local date-time input's format.
function localInput(utc: string) {
  const date = new Date(utc);
  if (!Number.isFinite(date.getTime())) return '';
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

// Validate JSON API responses before accessing their properties.
async function readJson(response: Response): Promise<Record<string, unknown>> {
  const body: unknown = await response.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid server response');
  return body as Record<string, unknown>;
}

// Send requests to the local API proxy and surface failures to the dashboard.
async function apiRequest(url: string, options?: RequestInit) {
  const response = await fetch(url, { cache: 'no-store', ...options });
  const data = await readJson(response);
  if (!response.ok) {
    const message = typeof data.error === 'string' ? data.error : 'Request failed';
    // Stop on authentication failure rather than automatically repeating a write request.
    if (response.status === 401) {
      throw new Error('Session expired. Restore your session to continue.');
    }
    // A stale revision requires the organizer to reload before retrying an update.
    if (response.status === 409) {
      throw new Error('This webinar changed since it was loaded. Refresh the list before retrying.');
    }
    throw new Error(message);
  }
  return data;
}

export default function WebinarDashboard() {
  const [webinars, setWebinars] = useState<Webinar[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<Webinar | null>(null);
  const [form, setForm] = useState<FormValues>(emptyForm);
  const [showForm, setShowForm] = useState(false);

  // Reload webinars after a user refresh or successful change.
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest('/api/organizer/webinars');
      if (!Array.isArray(data.webinars)) throw new Error('Invalid webinar list response');
      setWebinars(data.webinars as Webinar[]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load webinars');
    } finally { setLoading(false); }
  }, []);

  // Fetch initial data asynchronously; do not synchronously set state inside an effect.
  useEffect(() => {
    let active = true;
    void apiRequest('/api/organizer/webinars')
      .then((data) => {
        if (!Array.isArray(data.webinars)) throw new Error('Invalid webinar list response');
        if (active) setWebinars(data.webinars as Webinar[]);
      })
      .catch((caught: unknown) => {
        if (active) setError(caught instanceof Error ? caught.message : 'Could not load webinars');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  // Reset the form to create a new draft.
  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setError(''); setNotice(''); setShowForm(true);
  }

  // Populate the form with the selected webinar and its revision.
  function openEdit(webinar: Webinar) {
    setEditing(webinar);
    setForm({
      title: webinar.title,
      description: webinar.description ?? '',
      startsLocal: localInput(webinar.startsAtUtc),
      timezone: webinar.timezone,
      capacity: String(webinar.capacity),
    });
    setError(''); setNotice(''); setShowForm(true);
  }

  // Validate input and send one create or update operation.
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError(''); setNotice('');
    const localDate = new Date(form.startsLocal);
    const capacity = Number(form.capacity);
    if (!form.title.trim() || form.title.length > 200 || !form.startsLocal || !Number.isFinite(localDate.getTime()) ||
        !Number.isSafeInteger(capacity) || capacity < 1 || !form.timezone.includes('/')) {
      setError('Enter a valid title, start date, IANA timezone, and positive capacity.');
      return;
    }
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: form.timezone });
    } catch { setError('Enter a valid IANA timezone such as America/New_York.'); return; }

    const fields = {
      title: form.title.trim(),
      description: form.description,
      startsAtUtc: localDate.toISOString(),
      timezone: form.timezone,
      capacity,
    };
    setBusy(true);
    try {
      await apiRequest(editing ? `/api/organizer/webinars/${encodeURIComponent(editing.webinarId)}` : '/api/organizer/webinars', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editing ? { expectedRevision: editing.revision, ...fields } : fields),
      });
      setShowForm(false); setEditing(null);
      setNotice(editing ? 'Webinar updated.' : 'Draft webinar created.');
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to save webinar');
    } finally { setBusy(false); }
  }

  // Publish or cancel a webinar, confirming irreversible cancellation first.
  async function changeStatus(webinar: Webinar, status: 'published' | 'canceled') {
    if (busy) return;
    if (status === 'canceled' && !window.confirm(`Cancel “${webinar.title}”? This cannot be undone.`)) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await apiRequest(`/api/organizer/webinars/${encodeURIComponent(webinar.webinarId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expectedRevision: webinar.revision, status }),
      });
      setNotice(status === 'published' ? 'Webinar published.' : 'Webinar canceled.');
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to change status');
    } finally { setBusy(false); }
  }

  // Only a 401 authentication error offers session recovery; other errors keep their normal display.
  const sessionExpired = error === 'Session expired. Restore your session to continue.';

  const inputClass = 'mt-1 w-full rounded-md border border-zinc-400 bg-transparent px-3 py-2 text-inherit';
  const buttonClass = 'rounded-md border border-zinc-400 px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50';

  return (
    <section aria-label="Manage webinars" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Your webinars</h2>
        <div className="flex gap-2">
          <button type="button" onClick={() => void load()} disabled={loading || busy} className={buttonClass}>Refresh</button>
          <button type="button" onClick={openCreate} disabled={busy} className={`${buttonClass} bg-zinc-900 text-white dark:bg-white dark:text-zinc-900`}>Create webinar</button>
        </div>
      </div>

      {error && (
        <div role="alert" className="space-y-2 rounded-md border border-red-500 p-3 text-red-600 dark:text-red-400">
          <p>{error}</p>
          {/* Recover via the existing server route; the browser never handles refresh tokens. */}
          {sessionExpired && (
            <a href="/auth/refresh" className="inline-block rounded-md border border-current px-3 py-2 font-medium underline">
              Restore session
            </a>
          )}
        </div>
      )}
      {notice && <div role="status" className="rounded-md border border-emerald-500 p-3">{notice}</div>}

      {showForm && (
        <form onSubmit={(event) => void submit(event)} className="space-y-4 rounded-lg border p-5" aria-label={editing ? 'Edit webinar' : 'Create webinar'}>
          <h3 className="text-lg font-semibold">{editing ? 'Edit webinar' : 'Create draft webinar'}</h3>
          <label className="block text-sm">Title *
            <input className={inputClass} required maxLength={200} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} />
          </label>
          <label className="block text-sm">Description
            <textarea className={inputClass} rows={3} maxLength={5000} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">Start date and time (your browser&apos;s local time) *
              <input className={inputClass} type="datetime-local" required value={form.startsLocal} onChange={e => setForm({ ...form, startsLocal: e.target.value })} />
            </label>
            <label className="block text-sm">Webinar timezone (IANA identifier) *
              <input className={inputClass} required value={form.timezone} onChange={e => setForm({ ...form, timezone: e.target.value })} placeholder="America/New_York" />
            </label>
          </div>
          <p className="text-xs text-zinc-500">The date/time is interpreted in your browser&apos;s local timezone and converted to UTC. The webinar timezone is stored separately for display and scheduling metadata.</p>
          <label className="block max-w-xs text-sm">Capacity *
            <input className={inputClass} type="number" min="1" step="1" required value={form.capacity} onChange={e => setForm({ ...form, capacity: e.target.value })} />
          </label>
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className={`${buttonClass} bg-zinc-900 text-white dark:bg-white dark:text-zinc-900`}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Create draft'}</button>
            <button type="button" disabled={busy} className={buttonClass} onClick={() => { setShowForm(false); setEditing(null); }}>Cancel</button>
          </div>
        </form>
      )}

      {loading ? <p role="status">Loading webinars…</p> : webinars.length === 0 ? (
        <p className="rounded-lg border p-5">No webinars yet. Create your first draft to get started.</p>
      ) : (
        <ul className="space-y-3">
          {webinars.map(webinar => (
            <li key={webinar.webinarId} className="rounded-lg border p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="text-lg font-semibold">{webinar.title}</h3>
                  <p className="text-sm">Status: <strong>{webinar.status}</strong> · Revision {webinar.revision}</p>
                  <p className="text-sm">Starts: {Number.isFinite(Date.parse(webinar.startsAtUtc)) ? new Date(webinar.startsAtUtc).toLocaleString() : webinar.startsAtUtc}</p>
                  <p className="text-sm">Timezone: {webinar.timezone} · Capacity: {webinar.capacity} · Active seats: {webinar.activeSeats ?? 0}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {webinar.status !== 'canceled' && <button type="button" disabled={busy} className={buttonClass} onClick={() => openEdit(webinar)}>Edit</button>}
                  {webinar.status === 'draft' && <button type="button" disabled={busy} className={buttonClass} onClick={() => void changeStatus(webinar, 'published')}>Publish</button>}
                  {webinar.status !== 'canceled' && <button type="button" disabled={busy} className={buttonClass} onClick={() => void changeStatus(webinar, 'canceled')}>Cancel webinar</button>}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
