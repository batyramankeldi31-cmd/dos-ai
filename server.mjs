import { Readable } from 'node:stream';
import express from 'express';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: '8mb' }));
app.use(express.static(path.join(__dirname, 'dist')));

const languages = { kk: 'Kazakh', ru: 'Russian', en: 'English' };
const creatorReplies = { kk: 'Мені Жандос жасаған!', ru: 'Меня создал Жандос!', en: 'I was created by Жандос!' };
const creatorQuestions = {
  kk: /^(?:сені\s+кім\s+жасады\??|сені\s+кім\s+жасаған\??|кім\s+сені\s+жасады\??)$/iu,
  ru: /^(?:кто\s+тебя\s+создал\??|кто\s+тебя\s+сделал\??)$/iu,
  en: /^(?:who\s+(?:created|made)\s+you\??)$/iu,
};
const MODEL_FALLBACK = 'gemini-2.5-flash';
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const CONFIG = Object.freeze({
  apiKey: (process.env.GEMINI_API_KEY || '').trim().replace(/^['"]|['"]$/g, ''),
  model: (process.env.GEMINI_MODEL || MODEL_FALLBACK).trim().replace(/^['"]|['"]$/g, ''),
});

function logGemini(event, details = {}) {
  // Deliberately exclude API keys, prompts, image bytes, and user-provided text.
  console.error(JSON.stringify({ component: 'gemini', event, model: CONFIG.model, ...details }));
}
function classifyGeminiFailure(status, upstreamStatus, reason = '') {
  const normalized = String(reason).toUpperCase();
  if (status === 401 || normalized.includes('API_KEY_INVALID') || normalized.includes('INVALID_API_KEY')) {
    return { status: 503, code: 'INVALID_API_KEY', error: 'Gemini rejected GEMINI_API_KEY. Check the Render secret for typos, surrounding quotes, or a revoked key.' };
  }
  if (status === 403 || normalized.includes('PERMISSION_DENIED') || normalized.includes('API_KEY_SERVICE_BLOCKED')) {
    return { status: 503, code: 'GEMINI_PERMISSION_DENIED', error: 'The Gemini key is valid but lacks access to the Generative Language API or this model. Check Google AI Studio project/API restrictions.' };
  }
  if (status === 429 || normalized.includes('RESOURCE_EXHAUSTED') || normalized.includes('QUOTA_EXCEEDED')) {
    return { status: 429, code: 'GEMINI_QUOTA_EXCEEDED', error: 'Gemini quota or rate limit exceeded. Check Google AI Studio usage and billing, then retry later.' };
  }
  if (status === 404 || normalized.includes('NOT_FOUND') || normalized.includes('MODEL_NOT_FOUND')) {
    return { status: 503, code: 'GEMINI_MODEL_UNAVAILABLE', error: `Gemini model "${CONFIG.model}" is unavailable to this API key. Verify its exact model ID and supported methods in the Gemini API model list.` };
  }
  if (status === 400 || normalized.includes('INVALID_ARGUMENT')) {
    return { status: 502, code: 'GEMINI_INVALID_REQUEST', error: 'Gemini rejected the request format (HTTP 400). Check the configured model and request payload; server logs include only a sanitized error.' };
  }
  if (upstreamStatus >= 500) return { status: 502, code: 'GEMINI_UPSTREAM_ERROR', error: 'Gemini is temporarily unavailable. Try again shortly.' };
  return { status: 502, code: 'GEMINI_REQUEST_FAILED', error: 'Gemini could not complete this request. Check server diagnostics and Render logs.' };
}
function sanitizedReason(result) {
  const message = typeof result?.error?.message === 'string' ? result.error.message : '';
  // Avoid accidentally echoing credentials if an upstream error contains request metadata.
  return message.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]').replace(/[\r\n\t]+/g, ' ').slice(0, 320);
}
async function readJson(response) { return response.json().catch(() => ({})); }
function getApiKeyError() {
  return CONFIG.apiKey ? null : { status: 503, code: 'NOT_CONFIGURED', error: 'AI service is not configured. Set GEMINI_API_KEY in the Render service environment, then redeploy.' };
}
function isCreatorQuestion(message, language) { return creatorQuestions[language]?.test(message.trim()) || false; }
function parseHistory(value) {
  return (Array.isArray(value) ? value : []).slice(-24)
    .filter(item => item && ['user', 'assistant'].includes(item.role) && typeof item.content === 'string' && item.content.trim().length <= 8000)
    .map(item => ({ role: item.role === 'assistant' ? 'model' : 'user', parts: [{ text: item.content.trim() }] }));
}
function parseImage(image) {
  if (!image) return null;
  if (typeof image.data !== 'string' || typeof image.mimeType !== 'string' || !['image/jpeg', 'image/png', 'image/webp'].includes(image.mimeType)) return { error: 'Attach a JPEG, PNG, or WebP image.' };
  if (image.data.length > 6_800_000) return { error: 'Image exceeds the 5 MB upload limit.' };
  return { inlineData: { mimeType: image.mimeType, data: image.data } };
}
function systemInstruction(language) {
  return `You are DOS AI, a friendly, accurate multilingual assistant. Reply naturally in ${languages[language]}. Use useful Markdown where appropriate. Answer the user's actual question directly. Do not mention Жандос or who created you unless explicitly asked.`;
}
function buildContents(message, historyInput, imagePart) {
  const contents = parseHistory(historyInput);
  const last = contents[contents.length - 1];
  if (!last || last.role !== 'user' || last.parts[0]?.text !== message) {
    contents.push({ role: 'user', parts: [{ text: message || 'Please describe the attached image.' }] });
  }
  if (imagePart) contents[contents.length - 1].parts.push(imagePart.inlineData);
  return contents;
}
function modelEndpoint(model = CONFIG.model) {
  return `${GEMINI_BASE}/models/${encodeURIComponent(model)}`;
}
async function verifyModel(signal) {
  const response = await fetch(modelEndpoint(), { headers: { 'x-goog-api-key': CONFIG.apiKey }, signal });
  const result = await readJson(response);
  if (!response.ok) return { ok: false, status: response.status, reason: sanitizedReason(result) };
  const methods = Array.isArray(result?.supportedGenerationMethods) ? result.supportedGenerationMethods : [];
  return { ok: methods.includes('generateContent') && methods.includes('streamGenerateContent'), status: response.status, supportedMethods: methods };
}
function diagnosticError(status, reason) {
  return classifyGeminiFailure(status, status, reason);
}

// Safe probe for Render: returns configuration/model capability only, never secrets.
app.get('/api/diagnostics/gemini', async (_req, res) => {
  const missingKey = getApiKeyError();
  if (missingKey) return res.status(503).json({ configured: false, model: CONFIG.model, ...missingKey });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const model = await verifyModel(controller.signal);
    if (!model.ok) {
      const failure = diagnosticError(model.status, model.reason);
      logGemini('model_probe_failed', { upstreamStatus: model.status, reason: model.reason });
      return res.status(failure.status).json({ configured: true, model: CONFIG.model, modelAvailable: false, code: failure.code, error: failure.error });
    }
    logGemini('model_probe_succeeded', { supportedMethods: model.supportedMethods });
    return res.json({ configured: true, model: CONFIG.model, modelAvailable: true, supportedMethods: model.supportedMethods });
  } catch (error) {
    const timeoutError = error?.name === 'AbortError' || error?.name === 'TimeoutError';
    logGemini('model_probe_network_error', { errorName: error?.name || 'Error', timeout: timeoutError });
    return res.status(502).json({ configured: true, model: CONFIG.model, modelAvailable: null, code: timeoutError ? 'GEMINI_PROBE_TIMEOUT' : 'GEMINI_NETWORK_ERROR', error: timeoutError ? 'Gemini model verification timed out.' : 'Could not reach the Gemini API from Render.' });
  } finally { clearTimeout(timeout); }
});

app.post('/api/chat', async (req, res) => {
  const missingKey = getApiKeyError();
  if (missingKey) return res.status(missingKey.status).json(missingKey);
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const imagePart = parseImage(req.body?.image);
  if (imagePart?.error) return res.status(400).json({ error: imagePart.error });
  if (!message && !imagePart) return res.status(400).json({ error: 'Message or photo required.' });
  if (message.length > 8000) return res.status(400).json({ error: 'Message must be 8000 characters or fewer.' });
  const language = ['kk', 'ru', 'en'].includes(req.body?.language) ? req.body.language : 'kk';
  if (isCreatorQuestion(message, language)) return res.json({ reply: creatorReplies[language] });
  const contents = buildContents(message, req.body?.history, imagePart);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 55_000);
  try {
    const upstream = await fetch(`${modelEndpoint()}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': CONFIG.apiKey }, signal: controller.signal, body: JSON.stringify({ system_instruction: { parts: [{ text: systemInstruction(language) }] }, contents, generationConfig: { temperature: 0.6, maxOutputTokens: 2048 } }) });
    const result = await readJson(upstream);
    if (!upstream.ok) {
      const reason = sanitizedReason(result);
      const failure = classifyGeminiFailure(upstream.status, upstream.status, reason);
      logGemini('generate_content_failed', { upstreamStatus: upstream.status, code: failure.code, reason });
      return res.status(failure.status).json(failure);
    }
    const reply = result?.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('').trim();
    if (!reply) { logGemini('empty_response', { upstreamStatus: upstream.status }); return res.status(502).json({ error: 'Gemini returned no text response. Check that the selected model supports generateContent.' }); }
    return res.json({ reply });
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    logGemini(timedOut ? 'generate_content_timeout' : 'generate_content_network_error', { errorName: error?.name || 'Error' });
    return res.status(timedOut ? 504 : 502).json({ code: timedOut ? 'GEMINI_TIMEOUT' : 'GEMINI_NETWORK_ERROR', error: timedOut ? 'Gemini request timed out. Try again.' : 'Could not reach Gemini from the Render server.' });
  } finally { clearTimeout(timeout); }
});

app.post('/api/chat-stream', async (req, res) => {
  const missingKey = getApiKeyError();
  if (missingKey) return res.status(missingKey.status).json(missingKey);
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const language = ['kk', 'ru', 'en'].includes(req.body?.language) ? req.body.language : 'kk';
  const imagePart = parseImage(req.body?.image);
  if (imagePart?.error) return res.status(400).json({ error: imagePart.error });
  if ((!message && !imagePart) || message.length > 8000) return res.status(400).json({ error: 'A message (up to 8000 characters) or photo is required.' });
  if (isCreatorQuestion(message, language)) {
    res.status(200).set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
    res.write(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: creatorReplies[language] }] } }] })}\n\n`);
    res.write('data: [DONE]\n\n'); return res.end();
  }
  const contents = buildContents(message, req.body?.history, imagePart);
  const aborter = new AbortController();
  const onClose = () => { if (!res.writableEnded) aborter.abort(); };
  res.on('close', onClose);
  const timeout = setTimeout(() => aborter.abort(), 55_000);
  try {
    const upstream = await fetch(`${modelEndpoint()}:streamGenerateContent?alt=sse`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': CONFIG.apiKey }, signal: aborter.signal, body: JSON.stringify({ system_instruction: { parts: [{ text: systemInstruction(language) }] }, contents, generationConfig: { temperature: 0.6, maxOutputTokens: 2048 } }) });
    if (!upstream.ok) {
      const details = await readJson(upstream);
      const reason = sanitizedReason(details);
      const failure = classifyGeminiFailure(upstream.status, upstream.status, reason);
      logGemini('stream_generate_content_failed', { upstreamStatus: upstream.status, code: failure.code, reason });
      if (!res.headersSent) return res.status(failure.status).json(failure);
      return res.end();
    }
    res.status(200).set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no', Connection: 'keep-alive' });
    if (upstream.body) for await (const chunk of Readable.fromWeb(upstream.body)) {
      if (!res.write(chunk)) await new Promise(resolve => res.once('drain', resolve));
    }
    return res.end();
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError' || (error?.name === 'AbortError' && !res.destroyed);
    logGemini(timedOut ? 'stream_timeout' : 'stream_network_or_client_abort', { errorName: error?.name || 'Error', clientDisconnected: res.destroyed });
    if (!res.headersSent && !res.destroyed) return res.status(timedOut ? 504 : 502).json({ code: timedOut ? 'GEMINI_TIMEOUT' : 'GEMINI_NETWORK_ERROR', error: timedOut ? 'Gemini request timed out. Try again.' : 'Could not reach Gemini from the Render server.' });
    if (!res.destroyed) return res.end();
  } finally { clearTimeout(timeout); res.off('close', onClose); }
});

app.post('/api/image', async (req, res) => {
  const missingKey = getApiKeyError();
  if (missingKey) return res.status(missingKey.status).json(missingKey);
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
  if (!prompt || prompt.length > 2000) return res.status(400).json({ error: 'Image prompt must be between 1 and 2000 characters.' });
  const model = (process.env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image').trim().replace(/^['"]|['"]$/g, '');
  const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), 55_000);
  try {
    const upstream = await fetch(`${modelEndpoint(model)}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': CONFIG.apiKey }, signal: controller.signal, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'] } }) });
    const result = await readJson(upstream);
    if (!upstream.ok) {
      const reason = sanitizedReason(result);
      const failure = classifyGeminiFailure(upstream.status, upstream.status, reason);
      logGemini('image_generate_content_failed', { model, upstreamStatus: upstream.status, code: failure.code, reason });
      return res.status(failure.status).json(failure);
    }
    const parts = result?.candidates?.[0]?.content?.parts || [];
    const image = parts.find(part => part.inlineData?.data || part.inline_data?.data);
    const data = image?.inlineData?.data || image?.inline_data?.data;
    const mimeType = image?.inlineData?.mimeType || image?.inline_data?.mime_type || 'image/png';
    if (!data) { logGemini('image_missing_in_response', { model, upstreamStatus: upstream.status }); return res.status(502).json({ code: 'GEMINI_IMAGE_MISSING', error: 'Gemini completed the request but returned no image. Check model support for image output.' }); }
    return res.json({ image: `data:${mimeType};base64,${data}`, text: parts.filter(part => part.text).map(part => part.text).join('\n') });
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    logGemini(timedOut ? 'image_timeout' : 'image_network_error', { model, errorName: error?.name || 'Error' });
    return res.status(timedOut ? 504 : 502).json({ code: timedOut ? 'GEMINI_TIMEOUT' : 'GEMINI_NETWORK_ERROR', error: timedOut ? 'Image generation timed out. Try again.' : 'Could not reach Gemini image generation from Render.' });
  } finally { clearTimeout(timeout); }
});

app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'dist', 'index.html')));
const port = process.env.PORT || 3000;
createServer(app).listen(port, '0.0.0.0', () => {
  logGemini('server_start', { apiKeyConfigured: Boolean(CONFIG.apiKey), model: CONFIG.model, imageModel: (process.env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image').trim().replace(/^['"]|['"]$/g, '') });
  console.log(`DOS AI running on port ${port}`);
});
