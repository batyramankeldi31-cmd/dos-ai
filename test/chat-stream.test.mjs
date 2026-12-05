import test from 'node:test';
import assert from 'node:assert/strict';
import chatStream from '../netlify/functions/chat-stream.mjs';

const validImage = { mimeType: 'image/png', data: 'aGVsbG8=' };
const originalKey = process.env.GEMINI_API_KEY;
const originalModel = process.env.GEMINI_MODEL;

test.beforeEach(() => {
  process.env.GEMINI_API_KEY = 'test-key';
  delete process.env.GEMINI_MODEL;
});
test.after(() => {
  if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = originalKey;
  if (originalModel === undefined) delete process.env.GEMINI_MODEL;
  else process.env.GEMINI_MODEL = originalModel;
});

test('rejects unsupported image MIME types and data URLs before upstream request', async () => {
  const response = await chatStream(new Request('https://dos.test/api/chat-stream', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'What is in this?', image: { mimeType: 'image/gif', data: 'aGVsbG8=' } }),
  }));
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /JPEG, PNG, or WebP/);

  const dataUrlResponse = await chatStream(new Request('https://dos.test/api/chat-stream', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'Read this', image: { mimeType: 'image/png', data: 'data:image/png;base64,aGVsbG8=' } }),
  }));
  assert.equal(dataUrlResponse.status, 400);
});

test('adds inlineData with Gemini camelCase MIME field to the final user turn and streams response', async t => {
  let captured;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    captured = { url, body: JSON.parse(options.body) };
    return new Response('data: {"candidates":[{"content":{"parts":[{"text":"Visible text says 42."}]}}]}\n\n', {
      headers: { 'Content-Type': 'text/event-stream' },
    });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const response = await chatStream(new Request('https://dos.test/api/chat-stream', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: 'What does the image say?',
      language: 'en',
      history: [{ role: 'user', content: 'What does the image say?' }],
      image: validImage,
    }),
  }));

  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/event-stream/);
  assert.match(await response.text(), /Visible text says 42/);
  assert.match(captured.url, /gemini-2\.5-flash:streamGenerateContent\?alt=sse$/);
  const lastParts = captured.body.contents.at(-1).parts;
  assert.deepEqual(lastParts, [
    { text: 'What does the image say?' },
    { inlineData: { mimeType: 'image/png', data: 'aGVsbG8=' } },
  ]);
  assert.equal(captured.body.generationConfig.maxOutputTokens, 1200);
});

test('supports image-only message and attaches image to generated prompt', async t => {
  let captured;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, options) => {
    captured = JSON.parse(options.body);
    return new Response('data: {"candidates":[{"content":{"parts":[{"text":"A cat."}]}}]}\n\n');
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const response = await chatStream(new Request('https://dos.test/api/chat-stream', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: '', image: validImage, language: 'kk' }),
  }));
  assert.equal(response.status, 200);
  assert.equal(captured.contents.at(-1).parts[0].text, 'Please describe the attached image.');
  assert.equal(captured.contents.at(-1).parts[1].inlineData.mimeType, 'image/png');
});

test('keeps stream request valid for ordinary text chat', async t => {
  let captured;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, options) => {
    captured = JSON.parse(options.body);
    return new Response('data: {"candidates":[{"content":{"parts":[{"text":"Hello."}]}}]}\n\n');
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const response = await chatStream(new Request('https://dos.test/api/chat-stream', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'Hello', history: [{ role: 'user', content: 'Hello' }], language: 'en' }),
  }));
  assert.equal(response.status, 200);
  assert.equal(captured.contents.at(-1).parts.length, 1);
  assert.equal(captured.contents.at(-1).parts[0].text, 'Hello');
});
