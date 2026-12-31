/** Public attendee registration endpoint; no organizer authentication required. */
import { registerAttendee } from '../../shared/repositories/registration-writes.mjs';

// Return a privacy-safe JSON response with caching disabled.
function respond(statusCode, body) {
  return { statusCode, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) };
}

// Validate the request envelope and delegate the atomic registration to the repository.
export async function handler(event, { register = registerAttendee } = {}) {
  // Only the configured POST method is supported.
  if (event?.httpMethod !== 'POST') return respond(405, { error: 'Method not allowed' });
  // Reject oversized, missing, or encoded bodies before JSON parsing.
  if (event.isBase64Encoded || typeof event.body !== 'string' || Buffer.byteLength(event.body) > 8192) {
    return respond(422, { error: 'Invalid request body' });
  }
  let input;
  try {
    input = JSON.parse(event.body);
  } catch {
    // Malformed JSON is a client error; never log potentially sensitive request bodies.
    return respond(422, { error: 'Invalid JSON' });
  }
  try {
    await register(input);
    // Identical public responses prevent email/registration enumeration.
    return respond(202, { message: 'If registration is available, your request has been accepted.' });
  } catch (error) {
    // Return only expected validation/conflict errors; hide AWS and secret configuration details.
    // Forward only intentional client errors with known-safe messages.
    if ([409, 422].includes(error?.statusCode)) return respond(error.statusCode, { error: error.message });
    console.error('Registration failed', { name: error?.name ?? 'Error' });
    return respond(503, { error: 'Registration temporarily unavailable' });
  }
}
