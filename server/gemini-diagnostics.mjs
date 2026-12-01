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

export function classifyGeminiError(status, reason = '') {
  const message = String(reason).toUpperCase();
  if (status === 401 || message.includes('API_KEY_INVALID') || message.includes('INVALID_API_KEY')) return { code: 'INVALID_API_KEY', status: 503 };
  if (status === 403 || message.includes('PERMISSION_DENIED') || message.includes('API_KEY_SERVICE_BLOCKED')) return { code: 'GEMINI_PERMISSION_DENIED', status: 503 };
  if (status === 404 || message.includes('MODEL_NOT_FOUND') || message.includes('NOT_FOUND')) return { code: 'GEMINI_MODEL_UNAVAILABLE', status: 503 };
  if (status === 429 || message.includes('RESOURCE_EXHAUSTED') || message.includes('QUOTA_EXCEEDED')) return { code: 'GEMINI_QUOTA_EXCEEDED', status: 429 };
  if (status === 400 || message.includes('INVALID_ARGUMENT')) return { code: 'GEMINI_INVALID_REQUEST', status: 502 };
  if (status >= 500) return { code: 'GEMINI_UPSTREAM_ERROR', status: 502 };
  return { code: 'GEMINI_REQUEST_FAILED', status: 502 };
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
