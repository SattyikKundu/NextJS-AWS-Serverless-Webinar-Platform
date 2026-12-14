// Domain validation for single-organizer, free webinar management (SR-ORG-003).
// Only these webinar properties can be supplied by clients.
const fields = ['title', 'description', 'startsAtUtc', 'timezone', 'capacity', 'reminderOffsetsMinutes'];

// Enumerate the lifecycle states permitted by the domain.
const allowedStatuses = new Set(['draft', 'published', 'canceled']); // allowed statuses

// Build and throw a validation error with HTTP 422 semantics.
const invalid = (message) => { // error handling for an error message
  const error = new Error(message); error.statusCode = 422; throw error;
};

// Validate a complete create request or a partial update.
export function validateWebinarInput(input, { partial = false } = {}) { // Webinar Input validation function

  if (!input || typeof input !== 'object' || Array.isArray(input)) { // False if input is not valid, object, or array
    invalid('Expected a webinar object');
  }

  for (const key of Object.keys(input)) { // Check each key to see if valid input
    if (!fields.includes(key)) { // Reject properties outside the allowed field list.
      invalid(`Unsupported field: ${key}`);
    }
  }

  if (!partial &&  // CHecks if all these input fields are provided
    (!Object.hasOwn(input, 'title') ||
     !Object.hasOwn(input, 'startsAtUtc') ||
     !Object.hasOwn(input, 'timezone') ||
     !Object.hasOwn(input, 'capacity'))) {
       invalid('title, startsAtUtc, timezone and capacity are required');
  }


  if (partial && Object.keys(input).length === 0) {  // ensures that all fields aren't empty
    invalid('At least one field is required');
  }

  // Checks if 'title' is valid
  if ('title' in input && (typeof input.title !== 'string' || !input.title.trim() || input.title.length > 200)) { // Require a nonblank title of at most 200 characters.
    invalid('Invalid title');
  }

  // Checks if 'description' is valid
  if ('description' in input && (typeof input.description !== 'string' || input.description.length > 5000)){ // Limit optional descriptions to 5,000 characters.
     invalid('Invalid description');
  }

  // Checks if 'capacity' is valid
  if ('capacity' in input && (!Number.isSafeInteger(input.capacity) || input.capacity < 1)){ // Require capacity to be a positive safe integer.
     invalid('Capacity must be a positive integer');
  }

  // Checks if 'startsAtUtc' is valid
  if ('startsAtUtc' in input &&
      (typeof input.startsAtUtc !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(input.startsAtUtc) ||
        !Number.isFinite(Date.parse(input.startsAtUtc)))){
           invalid('startsAtUtc must be a valid UTC ISO timestamp');
  }

  // Checks if 'timezone' is valid
  if ('timezone' in input) { // Validate the submitted time zone only when supplied.
    if (typeof input.timezone !== 'string' || !input.timezone.includes('/')){ // Require an IANA-style region/city identifier.
       invalid('Expected an IANA timezone');
    }
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: input.timezone });
    }
    catch {  // Convert invalid time-zone identifiers to HTTP 422 errors.
      invalid('Invalid IANA timezone');
    }
  }

  // Checks if 'reminderOffsetsMinutes' is valid
  if ('reminderOffsetsMinutes' in input &&
    (!Array.isArray(input.reminderOffsetsMinutes) ||
        input.reminderOffsetsMinutes.length > 10 ||
        !input.reminderOffsetsMinutes.every(n => Number.isSafeInteger(n) && n > 0)
      )
  ) {
      invalid('Invalid reminder offsets');
  }

  // lastly, returned input and trimmed title
  return { ...input, ...(typeof input.title === 'string' ? { title: input.title.trim() } : {}) }; // Return validated fields and normalize surrounding title whitespace.
}



// Enforce permitted webinar status transitions.
export function validateTransition(current, next) {

  if (!allowedStatuses.has(next)) invalid('Unknown webinar status'); // Reject status names outside the supported lifecycle.

  if (current === 'canceled' && next !== 'canceled') invalid('Canceled webinars cannot be reopened'); // Never reopen a canceled webinar.

  if (current === 'draft' && next === 'canceled') return; // Permit canceling a draft.

  if (current === 'draft' && next === 'published') return; // Permit publishing a draft.

  if (current === 'published' && next === 'canceled') return; // Permit canceling a published webinar.

  if (current !== next) invalid('Invalid webinar status transition'); // Reject any other change of status.
}
