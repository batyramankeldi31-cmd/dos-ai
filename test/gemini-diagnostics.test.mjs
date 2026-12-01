import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { classifyGeminiError, geminiFailureResponse, inspectModelResource, normalizeModelId, sanitizeGeminiReason, sanitizedReason } from '../server/gemini-diagnostics.mjs';
import { pipeGeminiStream } from '../server/gemini-stream.mjs';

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

test('Render chat-stream 403 Gemini failure returns a safe client JSON error', () => {
  const credential = `AIza${'C'.repeat(35)}`;
  const upstreamMessage = `Permission denied for ${credential}\n at internal stack frame`;
  const response = geminiFailureResponse(403, upstreamMessage);
  assert.equal(response.status, 503);
  assert.deepEqual(response.body, {
    code: 'GEMINI_PERMISSION_DENIED',
    error: 'Gemini denied access. Check that the Generative Language API is enabled and the key has access to this model.',
  });
  assert.equal(JSON.stringify(response.body).includes(credential), false);
  assert.equal(JSON.stringify(response.body).includes('internal stack frame'), false);
  assert.equal(Object.hasOwn(response.body, 'status'), false);
});

test('successful streaming response preserves upstream SSE chunks and ends the response', async () => {
  const encoder = new TextEncoder();
  const sourceChunks = ['data: {"candidates":[{"content":{"parts":[{"text":"hello"}]}}]}\n\n', 'data: [DONE]\n\n'];
  const body = new ReadableStream({
    start(controller) {
      for (const chunk of sourceChunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  const response = new EventEmitter();
  const received = [];
  let ended = false;
  response.write = chunk => { received.push(Buffer.from(chunk).toString()); return true; };
  response.end = () => { ended = true; return response; };

  await pipeGeminiStream(body, response);
  assert.deepEqual(received, sourceChunks);
  assert.equal(ended, true);
});

test('stream backpressure waits for drain before writing the next chunk', async () => {
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode('first'));
      controller.enqueue(encoder.encode('second'));
      controller.close();
    },
  });
  const response = new EventEmitter();
  const received = [];
  let writes = 0;
  response.write = chunk => {
    received.push(Buffer.from(chunk).toString());
    writes += 1;
    return writes !== 1;
  };
  response.end = () => response;
  const streaming = pipeGeminiStream(body, response);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(received, ['first']);
  response.emit('drain');
  await streaming;
  assert.deepEqual(received, ['first', 'second']);
});

test('sanitized Gemini reasons redact credential-shaped strings and bound output size', () => {
  const reason = sanitizeGeminiReason(`bad key AIza${'A'.repeat(35)}\n${'x'.repeat(400)}`);
  assert.equal(reason.includes(`AIza${'A'.repeat(35)}`), false);
  assert.equal(reason.length, 320);
  assert.equal(reason.includes('\n'), false);
});

test('stream failure handler helper sanitizes nested Gemini error messages', () => {
  const credential = `AIza${'B'.repeat(35)}`;
  assert.equal(sanitizedReason({ error: { message: `bad key ${credential}\ninvalid` } }), 'bad key [REDACTED_KEY] invalid');
  assert.equal(globalThis.sanitizedReason({ error: { message: 'invalid model' } }), 'invalid model');
  assert.equal(sanitizedReason({}), '');
});
