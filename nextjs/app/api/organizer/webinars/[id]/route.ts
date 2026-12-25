import { NextResponse } from 'next/server';
import { forwardWebinarRequest, jsonBody, sameOrigin } from '@/lib/server/webinar-api';

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {

  if (!sameOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
  }

  const { id } = await context.params;
  if (!/^[a-zA-Z0-9-]{1,100}$/.test(id)) {
    return NextResponse.json({ error: 'Invalid webinar ID' }, { status: 400 });
  }

  const parsed = await jsonBody(request);
  if (!parsed.ok) {
    return NextResponse.json({ error: 'Invalid JSON request' }, { status: 400 });
  }
  return forwardWebinarRequest('PATCH', `/${encodeURIComponent(id)}`, parsed.value);
}
