
/**
 * Webinar Platform — DynamoDB Read Verification
 *
 * Verifies that the shared DynamoDB client and webinar
 * repository can retrieve a synthetic development record
 * from an actual AWS DynamoDB table.
 */


import assert from "node:assert/strict"; // Import Node.js assertions for automated verification.

// Import webinar repository read operation.
import { getWebinarById } from "../../../aws/shared/repositories/webinar-repository.mjs";

const webinarId = "webinar-demo-001";  // Define identifier of synthetic development webinar.

// Execute the live DynamoDB integration verification.
const verifyWebinarRead = async () => {

  
    console.log("===== DYNAMODB WEBINAR READ VERIFICATION =====");  // Display operation being performed.
    console.log("Table:", process.env.WEBINARS_TABLE_NAME);         // Display configured development table.
    console.log("Webinar ID:", webinarId);                          // Display identifier being retrieved.

    const webinar = await getWebinarById(webinarId); // Retrieve webinar through repository.

    // Confirm that requested webinar exists.
    assert.ok(webinar, "The expected webinar record was not found.");

    assert.equal(webinar.webinarId, webinarId);  // Verify unique webinar identifier.

    assert.equal(webinar.title, "Introduction to AWS Serverless Development"); // Verify expected webinar title.

    assert.equal(webinar.capacity, 50);     // Verify configured webinar capacity.
    assert.equal(webinar.activeSeats, 0);   // Verify current occupied seat count.
    assert.equal(webinar.status, "DRAFT");  // Verify expected webinar lifecycle status.
    assert.equal(webinar.revision, 1);      // Verify current webinar revision.

   
    assert.equal(webinar.timezone, "America/New_York");  // Verify configured scheduling timezone.

    assert.equal(webinar.startsAtUtc, "2027-02-15T18:00:00.000Z"); // Verify scheduled UTC starting time.

    assert.equal(webinar.providerRef, "demo-provider-001");  // Verify synthetic meeting provider reference.

    console.log(JSON.stringify(webinar, null, 4)); // Display retrieved native JavaScript object.

     // Report successful verification after all assertions pass.
    console.log("PASS: Webinar record retrieved and verified successfully.");
};

// Execute verification and handle unexpected failures.
verifyWebinarRead().catch((error) => {
    console.error("FAIL: DynamoDB verification failed."); // Display verification failure.
    console.error(error);   // Display underlying error for troubleshooting.
    process.exitCode = 1;   // Set a nonzero exit code to indicate unsuccessful verification.
});
