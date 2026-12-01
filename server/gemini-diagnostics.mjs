export function normalizeModelId(value, fallback = 'gemini-2.5-flash') {
  const model = typeof value === 'string' ? value.trim().replace(/^['"]|['"]$/g, '') : '';
  return (model || fallback).replace(/^models\//, '');
}

/**
 * The Gemini models resource lists generation capabilities such as
 * generateContent. Streaming is the streaming variant of that capability and
 * is not consistently listed as a separate supportedGenerationMethods entry.
 */
export function inspectModelResource(resource) {
  const methods = Array.isArray(resource?.supportedGenerationMethods)
    ? resource.supportedGenerationMethods.filter(method => typeof method === 'string')
    : [];
  const supportsGenerateContent = methods.includes('generateContent');
  return {
    available: supportsGenerateContent,
    supportedMethods: methods,
    streaming: supportsGenerateContent,
    reason: supportsGenerateContent ? null : 'MODEL_DOES_NOT_SUPPORT_GENERATE_CONTENT',
  };
}

const GEMINI_FAILURE_MESSAGES = {
  INVALID_API_KEY: 'Gemini rejected the configured API key. Check the server-side GEMINI_API_KEY setting.',
  GEMINI_PERMISSION_DENIED: 'Gemini denied access. Check that the Generative Language API is enabled and the key has access to this model.',
  GEMINI_MODEL_UNAVAILABLE: 'The configured Gemini model is unavailable to this API key. Verify the model ID and access.',
  GEMINI_QUOTA_EXCEEDED: 'Gemini quota or rate limit exceeded. Check Google AI Studio usage and billing, then retry later.',
  GEMINI_INVALID_REQUEST: 'Gemini rejected the request format. Check the request payload and model capabilities.',
  GEMINI_UPSTREAM_ERROR: 'Gemini is temporarily unavailable. Try again shortly.',
  GEMINI_REQUEST_FAILED: 'Gemini request failed. Check sanitized server logs for the upstream status.',
};

/**
 * Return a safe, user-facing payload for Gemini upstream failures.
 * It intentionally excludes raw upstream messages, credentials, and stack traces.
 */
function failure(code, status) {
  return { code, status, error: GEMINI_FAILURE_MESSAGES[code] };
}

export function classifyGeminiError(status, reason = '') {
  const message = String(reason).toUpperCase();
  if (status === 401 || message.includes('API_KEY_INVALID') || message.includes('INVALID_API_KEY')) return failure('INVALID_API_KEY', 503);
  if (status === 403 || message.includes('PERMISSION_DENIED') || message.includes('API_KEY_SERVICE_BLOCKED')) return failure('GEMINI_PERMISSION_DENIED', 503);
  if (status === 404 || message.includes('MODEL_NOT_FOUND') || message.includes('NOT_FOUND')) return failure('GEMINI_MODEL_UNAVAILABLE', 503);
  if (status === 429 || message.includes('RESOURCE_EXHAUSTED') || message.includes('QUOTA_EXCEEDED')) return failure('GEMINI_QUOTA_EXCEEDED', 429);
  if (status === 400 || message.includes('INVALID_ARGUMENT')) return failure('GEMINI_INVALID_REQUEST', 502);
  if (status >= 500) return failure('GEMINI_UPSTREAM_ERROR', 502);
  return failure('GEMINI_REQUEST_FAILED', 502);
}

export function sanitizeGeminiReason(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]')
    .replace(/[\r\n\t]+/g, ' ')
    .slice(0, 320);
}

// server.mjs calls sanitizedReason(response) on Gemini error responses but the
// original import only exposed sanitizeGeminiReason(string). Keep the existing
// call sites functional while sanitizing the nested upstream message correctly.
export function sanitizedReason(response) {
  return sanitizeGeminiReason(response?.error?.message);
}

// Compatibility binding for the legacy server call sites. Node's global
// environment record makes this available as the unqualified identifier used
// there; avoid replacing a host-provided implementation if one already exists.
if (typeof globalThis.sanitizedReason !== 'function') {
  globalThis.sanitizedReason = sanitizedReason;
}
