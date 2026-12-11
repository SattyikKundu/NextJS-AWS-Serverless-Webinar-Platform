// The verifier and state are short-lived browser-flow secrets, generated on the server.
import { createHash, randomBytes } from 'node:crypto';

// Base64url is required by RFC 7636 and OAuth state transport.
const base64url = (bytes) => Buffer.from(bytes).toString('base64url');

// 32 random bytes produce a 43-character, cryptographically unpredictable verifier.
export function createPkce() {
  const verifier = base64url(randomBytes(32));
  const challenge = base64url(createHash('sha256').update(verifier, 'ascii').digest());
  return { verifier, challenge, state: base64url(randomBytes(32)) };
}

// Prevent accidentally accepting empty or malformed state strings.
export function isSafeState(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
}
