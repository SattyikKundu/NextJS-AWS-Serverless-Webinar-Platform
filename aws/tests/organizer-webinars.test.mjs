import test from 'node:test';
import assert from 'node:assert/strict';
import { handler } from '../functions/organizer-webinars/index.mjs';

// Mock trusted Cognito authorizer claims for an organizer.
const claims = {
  token_use: "access",
  client_id: "test-client",
  scope: "webinar-platform-api/organizer",
  "cognito:groups": "[organizers]",
  sub: "organizer-1",
};

// Build API Gateway-shaped events for handler tests.
const request = (httpMethod, body, id, authorized = true) => ({
  httpMethod,
  ...(body ? { body: JSON.stringify(body) } : {}),
  ...(id ? { pathParameters: { id } } : {}),
  requestContext: { authorizer: authorized ? { claims } : undefined },
});

// Require authentication before POST operations.
test("rejects unauthenticated writes", async () => {
  process.env.COGNITO_CLIENT_ID = "test-client"; // Match the handler's configured Cognito application client.
  const result = await handler(
    request("POST", { title: "Test" }, undefined, false),
  );
  assert.equal(result.statusCode, 401); // Check the handler denies missing authorizer claims.
});

// Verify the organizer identity reaches the write layer.
test("passes verified subject to draft creation", async () => {
  process.env.COGNITO_CLIENT_ID = "test-client"; // Match the handler's configured Cognito application client.
  const result = await handler(request("POST", { title: "Test" }), { // Invoke the Lambda handler directly with a test event.
    create: async (body, client, subject) => ({ // Inject a fake creator that exposes the forwarded subject.
      ...body,
      organizerSub: subject,
    }),
  });
  assert.equal(result.statusCode, 201); // Check successful creation returns HTTP 201.
  assert.equal(JSON.parse(result.body).organizerSub, "organizer-1"); // Check the created record carries the verified organizer ID.
});

// Prevent modifying webinars owned by another organizer.
test("prevents cross-organizer edits", async () => {
  process.env.COGNITO_CLIENT_ID = "test-client"; // Match the handler's configured Cognito application client.
  const result = await handler(
    request("PATCH", { expectedRevision: 1, title: "Other" }, "id1"),
    {
      get: async () => ({ organizerSub: "someone-else" }),
      update: async () => { // Fail the test if an unauthorized update is attempted.
        throw new Error("must not update");
      },
    },
  );
  assert.equal(result.statusCode, 404); // Hide another organizer's record behind a not-found response.
});

// Ensure invalid JSON receives HTTP 400.
test("returns bad request for malformed JSON", async () => {
  process.env.COGNITO_CLIENT_ID = "test-client"; // Match the handler's configured Cognito application client.
  const event = request("POST"); // Create a baseline authorized POST event.
  event.body = "{oops"; // Replace the payload with malformed JSON.
  const result = await handler(event); // Invoke the Lambda handler directly with a test event.
  assert.equal(result.statusCode, 400); // Check malformed payloads are rejected.
});
