import { Readable } from 'node:stream';
import express from 'express';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyGeminiError, inspectModelResource, normalizeModelId, sanitizeGeminiReason } from './server/gemini-diagnostics.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: '8mb' }));
app.use(express.static(path.join(__dirname, 'dist')));
const LANGUAGES = { kk: 'Kazakh', ru: 'Russian', en: 'English' };
const CREATOR_REPLIES = { kk: 'Мені Жандос жасаған!', ru: 'Меня создал Жандос!', en: 'I was created by Жандос!' };
const CREATOR_QUESTIONS = {
  kk: /^(?:сені\s+кім\s+жасады\??|сені\s+кім\s+жасаған\??|кім\s+сені\s+жасады\??)$/iu,
  ru: /^(?:кто\s+тебя\s+создал\??|кто\s+тебя\s+сделал\??)$/iu,
  en: /^(?:who\s+(?:created|made)\s+you\??)$/iu,
};
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const API_KEY = (process.env.GEMINI_API_KEY || '').trim().replace(/^['"]|['"]$/g, '');
const CHAT_MODEL = normalizeModelId(process.env.GEMINI_MODEL);
const IMAGE_MODEL = normalizeModelId(process.env.GEMINI_IMAGE_MODEL, 'gemini-2.5-flash-image');

function logGemini(event, details = {}) {
  // Never include API keys, prompts, image bytes, or private user content.
  console.error(JSON.stringify({ component: 'gemini', event, ...details }));
}
function modelUrl(model) { return `${GEMINI_BASE}/models/${encodeURIComponent(model)}`; }
function missingKey(res) {
  if (API_KEY) return false;
  res.status(503).json({ code: 'NOT_CONFIGURED', error: 'AI service is not configured. Set GEMINI_API_KEY in the Render environment and redeploy.' });
  return true;
}
function parseImage(image) {
  if (!image) return null;
  if (typeof image.data !== 'string' || !['image/jpeg', 'image/png', 'image/webp'].includes(image.mimeType)) return { error: 'Attach a JPEG, PNG, or WebP image.' };
  if (image.data.length > 1_300_000) return { error: 'Compressed image is too large. Please choose another photo.' };
  return { inlineData: { mimeType: image.mimeType, data: image.data } };
}
function historyContents(historyValue) {
  return (Array.isArray(historyValue) ? historyValue : []).slice(-24)
    .filter(item => item && ['user', 'assistant'].includes(item.role) && typeof item.content === 'string' && item.content.trim().length <= 8000)
    .map(item => ({ role: item.role === 'assistant' ? 'model' : 'user', parts: [{ text: item.content.trim() }] }));
}
function makeContents(message, history, imagePart) {
  const contents = historyContents(history);
  const last = contents[contents.length - 1];
  if (!last || last.role !== 'user' || last.parts[0]?.text !== message) {
    contents.push({ role: 'user', parts: [{ text: message || 'Please describe the attached image.' }] });
  }
  if (imagePart) contents[contents.length - 1].parts.push(imagePart.inlineData);
  return contents;
}
function creatorQuestion(message, language) { return CREATOR_QUESTIONS[language]?.test(message.trim()) || false; }
function failureResponse(res, upstreamStatus, reason, event) {
  const failure = classifyGeminiError(upstreamStatus, reason);
  logGemini(event, { model: CHAT_MODEL, upstreamStatus, code: failure.code, reason: sanitizeGeminiReason(reason) });
  const errors = {
    INVALID_API_KEY: 'Gemini rejected GEMINI_API_KEY. Check the Render secret for typos or a revoked key.',
    GEMINI_PERMISSION_DENIED: 'Gemini denied access. Check that the Generative Language API is enabled and the key has access to this model.',
    GEMINI_MODEL_UNAVAILABLE: `Gemini model "${CHAT_MODEL}" is not available to this API key. Verify its exact model ID in the Gemini API model list.`,
    GEMINI_QUOTA_EXCEEDED: 'Gemini quota or rate limit exceeded. Check Google AI Studio usage and billing, then retry later.',
    GEMINI_INVALID_REQUEST: 'Gemini rejected the request format (HTTP 400). Check the request payload and model capabilities.',
    GEMINI_UPSTREAM_ERROR: 'Gemini is temporarily unavailable. Try again shortly.',
    GEMINI_REQUEST_FAILED: 'Gemini request failed. Check sanitized Render logs for the upstream status.',
  };
  return res.status(failure.status).json({ code: failure.code, error: errors[failure.code] });
}
async function probeModel(model, signal) {
  const response = await fetch(modelUrl(model), { headers: { 'x-goog-api-key': API_KEY }, signal });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) return { available: false, status: response.status, reason: sanitizeGeminiReason(result?.error?.message) };
  return { ...inspectModelResource(result), status: response.status };
}

// Probe exact configured model using its model metadata. Streaming availability is
// inferred from generateContent; Google does not consistently list a separate stream method.
app.get('/api/diagnostics/gemini', async (_req, res) => {
  if (missingKey(res)) return;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const model = await probeModel(CHAT_MODEL, controller.signal);
    if (!model.available) {
      if (model.reason === 'MODEL_DOES_NOT_SUPPORT_GENERATE_CONTENT') {
        logGemini('model_method_unsupported', { model: CHAT_MODEL, upstreamStatus: model.status, supportedMethods: model.supportedMethods });
        return res.status(503).json({ configured: true, model: CHAT_MODEL, modelAvailable: false, upstreamStatus: model.status, supportedMethods: model.supportedMethods, code: 'GEMINI_METHOD_UNSUPPORTED', error: `Model metadata does not advertise generateContent for "${CHAT_MODEL}".` });
      }
      const failure = classifyGeminiError(model.status, model.reason);
      logGemini('model_probe_failed', { model: CHAT_MODEL, upstreamStatus: model.status, code: failure.code, reason: model.reason });
      return res.status(failure.status).json({ configured: true, model: CHAT_MODEL, modelAvailable: false, upstreamStatus: model.status, code: failure.code, error: failure.code === 'GEMINI_MODEL_UNAVAILABLE' ? `Google returned HTTP ${model.status} for the configured model. Sanitized reason: ${model.reason || 'not provided'}` : failure.code });
    }
    logGemini('model_probe_succeeded', { model: CHAT_MODEL, upstreamStatus: model.status, supportedMethods: model.supportedMethods });
    return res.json({ configured: true, model: CHAT_MODEL, modelAvailable: true, upstreamStatus: model.status, supportedMethods: model.supportedMethods, streamingEndpoint: 'streamGenerateContent' });
  } catch (error) {
    const timeoutError = error?.name === 'AbortError' || error?.name === 'TimeoutError';
    logGemini('model_probe_network_error', { model: CHAT_MODEL, errorName: error?.name || 'Error', timeout: timeoutError });
    return res.status(502).json({ configured: true, model: CHAT_MODEL, modelAvailable: null, code: timeoutError ? 'GEMINI_PROBE_TIMEOUT' : 'GEMINI_NETWORK_ERROR', error: timeoutError ? 'Gemini model verification timed out.' : 'Could not reach the Gemini API from Render.' });
  } finally { clearTimeout(timeout); }
});

app.post('/api/chat', async (req, res) => {
  if (missingKey(res)) return;
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const imagePart = parseImage(req.body?.image);
  if (imagePart?.error) return res.status(400).json({ error: imagePart.error });
  if (!message && !imagePart) return res.status(400).json({ error: 'Message or photo required.' });
  if (message.length > 8000) return res.status(400).json({ error: 'Message must be 8000 characters or fewer.' });
  const language = ['kk', 'ru', 'en'].includes(req.body?.language) ? req.body.language : 'kk';
  if (creatorQuestion(message, language)) return res.json({ reply: CREATOR_REPLIES[language] });
  const contents = makeContents(message, req.body?.history, imagePart);
  const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), 55_000);
  try {
    const upstream = await fetch(`${modelUrl(CHAT_MODEL)}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': API_KEY }, signal: controller.signal, body: JSON.stringify({ system_instruction: { parts: [{ text: `You are DOS AI, a friendly multilingual assistant. Reply naturally in ${LANGUAGES[language]}. Use useful Markdown. Do not mention Жандос unless explicitly asked who created you.` }] }, contents, generationConfig: { temperature: 0.6, maxOutputTokens: 2048 } }) });
    const result = await upstream.json().catch(() => ({}));
    if (!upstream.ok) return failureResponse(res, upstream.status, sanitizedReason(result), 'generate_content_failed');
    const reply = result?.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('').trim();
    if (!reply) { logGemini('empty_response', { model: CHAT_MODEL, upstreamStatus: upstream.status }); return res.status(502).json({ code: 'GEMINI_EMPTY_RESPONSE', error: 'Gemini returned no text response. Verify model generation support.' }); }
    return res.json({ reply });
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    logGemini(timedOut ? 'generate_content_timeout' : 'generate_content_network_error', { model: CHAT_MODEL, errorName: error?.name || 'Error' });
    return res.status(timedOut ? 504 : 502).json({ code: timedOut ? 'GEMINI_TIMEOUT' : 'GEMINI_NETWORK_ERROR', error: timedOut ? 'Gemini request timed out. Try again.' : 'Could not reach Gemini from the Render server.' });
  } finally { clearTimeout(timeout); }
});

app.post('/api/chat-stream', async (req, res) => {
  if (missingKey(res)) return;
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const language = ['kk', 'ru', 'en'].includes(req.body?.language) ? req.body.language : 'kk';
  const imagePart = parseImage(req.body?.image);
  if (imagePart?.error) return res.status(400).json({ error: imagePart.error });
  if ((!message && !imagePart) || message.length > 8000) return res.status(400).json({ error: 'A message (up to 8000 characters) or photo is required.' });
  if (creatorQuestion(message, language)) {
    res.status(200).set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
    res.write(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: CREATOR_REPLIES[language] }] } }] })}\n\n`);
    res.write('data: [DONE]\n\n'); return res.end();
  }
  const contents = makeContents(message, req.body?.history, imagePart);
  const controller = new AbortController();
  const onClose = () => { if (!res.writableEnded) controller.abort(); };
  res.on('close', onClose); const timeout = setTimeout(() => controller.abort(), 55_000);
  try {
    const upstream = await fetch(`${modelUrl(CHAT_MODEL)}:streamGenerateContent?alt=sse`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': API_KEY }, signal: controller.signal, body: JSON.stringify({ system_instruction: { parts: [{ text: `You are DOS AI, a helpful multilingual assistant. Reply in ${LANGUAGES[language]}. Use Markdown where useful. Do not mention Жандос unless explicitly asked who created you.` }] }, contents, generationConfig: { temperature: 0.6, maxOutputTokens: 2048 } }) });
    if (!upstream.ok) {
      const details = await upstream.json().catch(() => ({}));
      const reason = sanitizedReason(details);
      const failure = classifyGeminiError(upstream.status, reason);
      logGemini('stream_generate_content_failed', { model: CHAT_MODEL, upstreamStatus: upstream.status, code: failure.code, reason });
      if (!res.headersSent) return res.status(failure.status).json(failure);
      return res.end();
    }
    res.status(200).set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no', Connection: 'keep-alive' });
    if (upstream.body) for await (const chunk of Readable.fromWeb(upstream.body)) if (!res.write(chunk)) await new Promise(resolve => res.once('drain', resolve));
    return res.end();
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError' || (error?.name === 'AbortError' && !res.destroyed);
    logGemini(timedOut ? 'stream_timeout' : 'stream_network_or_client_abort', { model: CHAT_MODEL, errorName: error?.name || 'Error', clientDisconnected: res.destroyed });
    if (!res.headersSent && !res.destroyed) return res.status(timedOut ? 504 : 502).json({ code: timedOut ? 'GEMINI_TIMEOUT' : 'GEMINI_NETWORK_ERROR', error: timedOut ? 'Gemini request timed out. Try again.' : 'Could not reach Gemini from the Render server.' });
    if (!res.destroyed) return res.end();
  } finally { clearTimeout(timeout); res.off('close', onClose); }
});

app.post('/api/image', async (req, res) => {
  if (missingKey(res)) return;
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
  if (!prompt || prompt.length > 2000) return res.status(400).json({ error: 'Image prompt must be between 1 and 2000 characters.' });
  const imageModel = normalizeModelId(process.env.GEMINI_IMAGE_MODEL, 'gemini-2.5-flash-image');
  const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), 55_000);
  try {
    const upstream = await fetch(`${modelUrl(imageModel)}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': API_KEY }, signal: controller.signal, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'] } }) });
    const result = await readJson(upstream);
    if (!upstream.ok) {
      const reason = sanitizedReason(result); const failure = classifyGeminiError(upstream.status, reason);
      logGemini('image_generate_content_failed', { model: imageModel, upstreamStatus: upstream.status, code: failure.code, reason });
      return res.status(failure.status).json(failure);
    }
    const parts = result?.candidates?.[0]?.content?.parts || [];
    const image = parts.find(part => part.inlineData?.data || part.inline_data?.data);
    const data = image?.inlineData?.data || image?.inline_data?.data;
    const mimeType = image?.inlineData?.mimeType || image?.inline_data?.mime_type || 'image/png';
    if (!data) { logGemini('image_missing_in_response', { model: imageModel, upstreamStatus: upstream.status }); return res.status(502).json({ code: 'GEMINI_IMAGE_MISSING', error: 'Gemini returned no image. Check model support for image output.' }); }
    return res.json({ image: `data:${mimeType};base64,${data}`, text: parts.filter(part => part.text).map(part => part.text).join('\n') });
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    logGemini(timedOut ? 'image_timeout' : 'image_network_error', { model: imageModel, errorName: error?.name || 'Error' });
    return res.status(timedOut ? 504 : 502).json({ code: timedOut ? 'GEMINI_TIMEOUT' : 'GEMINI_NETWORK_ERROR', error: timedOut ? 'Image generation timed out. Try again.' : 'Could not reach Gemini image generation from Render.' });
  } finally { clearTimeout(timeout); }
});

app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'dist', 'index.html')));
const port = process.env.PORT || 3000;
createServer(app).listen(port, '0.0.0.0', () => {
  logGemini('server_start', { apiKeyConfigured: Boolean(API_KEY), model: CHAT_MODEL, imageModel: IMAGE_MODEL });
  console.log(`DOS AI running on port ${port}`);
});
