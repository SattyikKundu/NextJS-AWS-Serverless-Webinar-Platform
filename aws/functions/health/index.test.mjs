
/**
 * Webinar Platform — Health Check Unit Tests
 *
 * Tests the Lambda handler locally without requiring
 * AWS resources, Docker, or external testing libraries.
 */


import { test } from "node:test";        // Import Node.js's built-in test runner.
import assert from "node:assert/strict"; // Import Node.js's strict assertion utilities.
import { handler } from "./index.mjs";   // Import the Lambda handler under test.


test("returns HTTP status code 200", async () => { // Verify that the function returns HTTP 200.

    const response = await handler();       // Execute the Lambda handler directly.
    assert.equal(response.statusCode, 200); // Verify the expected HTTP status code.
});


test("returns the expected health response", async () => { // Verify the application health response.

    const response = await handler();         // Execute the Lambda handler.
    const body = JSON.parse(response.body);   // Deserialize the JSON response body.

    assert.equal(body.service, "webinar-platform-api"); // Verify the application service identifier.
    assert.equal(body.status, "healthy");               // Verify the reported health status.
    assert.equal(typeof body.environment, "string");    // Verify that an environment string is included.
});


test("returns a JSON content type", async () => { // Verify the response content type.

    const response = await handler();                                    // Execute the Lambda handler.
    assert.equal(response.headers["Content-Type"], "application/json");  // Verify the Content-Type header.
});


test("prevents caching of health responses", async () => { // Verify that stale health responses are not cached.

    const response = await handler(); // Execute the Lambda handler.
    assert.equal(response.headers["Cache-Control"], "no-store"); // Verify the Cache-Control header.
});


test("returns a valid ISO 8601 timestamp", async () => { // Verify the response timestamp.

    const response = await handler();               // Execute the Lambda handler.
    const body = JSON.parse(response.body);         // Parse the JSON response body.
    const timestamp = new Date(body.timestamp);     // Convert the timestamp into a Date object.
    assert.ok(!Number.isNaN(timestamp.getTime()));  // Verify that the timestamp represents a valid date.

    assert.equal(timestamp.toISOString(), body.timestamp); // Verify canonical UTC formatting.
});



test("returns the configured deployment environment", async () => { // Verify deployment environment configuration.

    const originalEnvironment = process.env.ENVIRONMENT_NAME; // Preserve the original environment variable.

    try {
        process.env.ENVIRONMENT_NAME = "dev";   // Simulate the AWS development environment.
        const response = await handler();       // Execute the Lambda handler.
        const body = JSON.parse(response.body); // Parse the JSON response body.
        assert.equal(body.environment, "dev");  // Verify the configured deployment environment.
    } 
    finally {
        if (originalEnvironment === undefined) { // Remove the variable if it did not previously exist.
            delete process.env.ENVIRONMENT_NAME;
        } 
        else {
            process.env.ENVIRONMENT_NAME = originalEnvironment;  // Otherwise, restore its original value.
        }
    }
});
