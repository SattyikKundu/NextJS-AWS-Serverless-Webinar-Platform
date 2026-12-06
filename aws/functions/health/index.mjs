
/**
 * Webinar Platform — Health Check Lambda Function
 *
 * Provides a lightweight HTTP response confirming that
 * the Webinar Platform API is operational.
 *
 * This function does not access databases, expose secrets,
 * or perform application-level business operations.
 */


export const handler = async () => { // Export the asynchronous handler invoked by AWS Lambda.

  
  const environment = process.env.ENVIRONMENT_NAME || "unknown"; // Read deployment environment from Lambda's configuration.

  // Construct the public health-check response payload.
  const responseBody = {
      service: "webinar-platform-api",     // Identify the application service.
      status: "healthy",                   // Indicate that the Lambda handler is responding successfully.
      environment,                         // Identify the configured deployment environment.
      timestamp: new Date().toISOString()  // Record the response time in UTC ISO 8601 format.
  };

  return { // Return an API Gateway-compatible HTTP response.

      statusCode: 200,  // HTTP 200 indicates successful request processing.

      // Define the HTTP response headers.
      headers: {
          "Content-Type": "application/json", // Identify the response body as JSON.
          "Cache-Control": "no-store"         // Prevent clients from caching stale health information.
      },
      
      body: JSON.stringify(responseBody)  // Serialize the response object into a JSON string.
  };
};
