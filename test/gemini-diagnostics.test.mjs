import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyGeminiError, inspectModelResource, normalizeModelId, sanitizeGeminiReason, sanitizedReason } from '../server/gemini-diagnostics.mjs';

test('model metadata accepts generateContent without requiring a separately listed streaming method', () => {
  const result = inspectModelResource({ supportedGenerationMethods: ['generateContent', 'countTokens'] });
  assert.equal(result.available, true);
  assert.equal(result.streaming, true);
  assert.equal(result.reason, null);
});

test('model metadata rejects resources without generateContent and preserves listed methods', () => {
  const result = inspectModelResource({ supportedGenerationMethods: ['embedContent'] });
  assert.equal(result.available, false);
  assert.equal(result.reason, 'MODEL_DOES_NOT_SUPPORT_GENERATE_CONTENT');
  assert.deepEqual(result.supportedMethods, ['embedContent']);
});

test('model IDs trim Render whitespace/quotes and remove the API resource prefix', () => {
  assert.equal(normalizeModelId('  "models/gemini-3.8-flash"  '), 'gemini-3.8-flash');
  assert.equal(normalizeModelId('', 'gemini-2.5-flash'), 'gemini-2.5-flash');
});

test('Gemini error statuses map to actionable categories', () => {
  assert.equal(classifyGeminiError(401).code, 'INVALID_API_KEY');
  assert.equal(classifyGeminiError(403).code, 'GEMINI_PERMISSION_DENIED');
  assert.equal(classifyGeminiError(404).code, 'GEMINI_MODEL_UNAVAILABLE');
  assert.equal(classifyGeminiError(429).code, 'GEMINI_QUOTA_EXCEEDED');
  assert.equal(classifyGeminiError(400).code, 'GEMINI_INVALID_REQUEST');
});

test('Render chat-stream upstream Gemini failures serialize a clear safe error field', () => {
  const credential = `AIza${'C'.repeat(35)}`;
  const upstreamMessage = `Permission denied for ${credential}\n at internal stack frame`;
  // /api/chat-stream serializes this classifier result directly as its JSON body.
  const failure = classifyGeminiError(403, upstreamMessage);
  assert.deepEqual(failure, {
    code: 'GEMINI_PERMISSION_DENIED',
    status: 503,
    error: 'Gemini denied access. Check that the Generative Language API is enabled and the key has access to this model.',
  });
  assert.equal(failure.error.includes(credential), false);
  assert.equal(failure.error.includes('internal stack frame'), false);
});

test('sanitized Gemini reasons redact credential-shaped strings and bound output size', () => {
  const reason = sanitizeGeminiReason(`bad key AIza${'A'.repeat(35)}\n${'x'.repeat(400)}`);
  assert.equal(reason.includes(`AIza${'A'.repeat(35)}`), false);
  assert.equal(reason.length, 320);
  assert.equal(reason.includes('\n'), false);
});

test('stream failure handler helper is defined and sanitizes Gemini error response messages', () => {
  const credential = `AIza${'B'.repeat(35)}`;
  assert.equal(sanitizedReason({ error: { message: `bad key ${credential}\ninvalid` } }), 'bad key [REDACTED_KEY] invalid');
  assert.equal(globalThis.sanitizedReason({ error: { message: 'invalid model' } }), 'invalid model');
  assert.equal(sanitizedReason({}), '');
});
