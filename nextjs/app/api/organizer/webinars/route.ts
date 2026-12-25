import { NextResponse } from 'next/server';
import { forwardWebinarRequest, jsonBody, sameOrigin } from '@/lib/server/webinar-api';

export async function GET() {
  return forwardWebinarRequest('GET');
}

export async function POST(request: Request) {

  if (!sameOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
  }

  const parsed = await jsonBody(request);
  if (!parsed.ok) {
    return NextResponse.json({ error: 'Invalid JSON request' }, { status: 400 });
  }
  return forwardWebinarRequest('POST', '', parsed.value);
}
