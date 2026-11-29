import { Readable } from 'node:stream';
import express from 'express';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'dist')));

// Keep the existing non-streaming Gemini endpoint for the legacy interface.
app.post('/api/chat', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return res.status(503).json({ error: 'AI service is not configured.', code: 'NOT_CONFIGURED' });
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const image = req.body?.image;
    if (!message && !image) return res.status(400).json({ error: 'Message or image required.' });
    if (message.length > 8000) return res.status(400).json({ error: 'Message too long.' });
    const language = ['kk', 'ru', 'en'].includes(req.body?.language) ? req.body.language : 'kk';
    const creatorPatterns = { kk: /кім\s+сен|сенің\s+авторың|сені\s+кім\s+жасаған/iu, ru: /кто\s+тебя\s+создал|твой\s+создатель/iu, en: /who\s+(created|made|built)\s+you/iu };
    const creatorReplies = { kk: 'Мені Жандос жасаған!', ru: 'Меня создал Жандос!', en: 'I was created by Жандос!' };
    if (message && creatorPatterns[language].test(message)) return res.json({ reply: creatorReplies[language] });
    const languageNames = { kk: 'Kazakh', ru: 'Russian', en: 'English' };
    const history = Array.isArray(req.body?.history) ? req.body.history.slice(-24).filter(item => item && ['user', 'assistant'].includes(item.role) && typeof item.content === 'string').map(item => ({ role: item.role === 'assistant' ? 'model' : 'user', parts: [{ text: item.content.slice(0, 8000) }] })) : [];
    const last = history[history.length - 1];
    if (!last || last.role !== 'user' || last.parts[0]?.text !== message) history.push({ role: 'user', parts: [{ text: message || 'Осы фотосуретті талдап бер.' }] });
    const lastUser = history[history.length - 1];
    if (image) {
      if (typeof image.data !== 'string' || typeof image.mimeType !== 'string' || !['image/jpeg', 'image/png', 'image/webp'].includes(image.mimeType)) return res.status(400).json({ error: 'Invalid image.' });
      if (image.data.length > 7_000_000) return res.status(413).json({ error: 'Image is too large.' });
      lastUser.parts.push({ inlineData: { mimeType: image.mimeType, data: image.data } });
    }
    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }, body: JSON.stringify({ system_instruction: { parts: [{ text: `You are DOS AI, a friendly and reliable multilingual AI assistant created by Жандос. Reply in ${languageNames[language]}. Be accurate, clear, and useful.` }] }, contents: history, generationConfig: { temperature: 0.5, maxOutputTokens: 2048 } }), signal: AbortSignal.timeout(55000) });
    const data = await response.json();
    if (!response.ok) { console.error('Gemini error:', response.status, data?.error?.message); return res.status(502).json({ error: 'AI service error.' }); }
    const reply = data?.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('').trim();
    if (!reply) return res.status(502).json({ error: 'Empty AI response.' });
    return res.json({ reply });
  } catch (error) { console.error('Chat error:', error.message); return res.status(500).json({ error: 'Server error. Try again.' }); }
});

// Express-compatible streaming route used by the DOS AI 2.0 frontend on Render.
app.post('/api/chat-stream', async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return res.status(503).json({ error: 'AI service is not configured.', code: 'NOT_CONFIGURED' });
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const language = ['kk', 'ru', 'en'].includes(req.body?.language) ? req.body.language : 'kk';
  if (!message || message.length > 8000) return res.status(400).json({ error: 'Message must be between 1 and 8000 characters.' });
  const creators = { kk: [/кім\s+сен|сенің\s+авторың|сені\s+кім\s+жасаған/iu, 'Мені Жандос жасаған!'], ru: [/кто\s+тебя\s+создал|твой\s+создатель/iu, 'Меня создал Жандос!'], en: [/who\s+(created|made|built)\s+you/iu, 'I was created by Жандос!'] };
  if (creators[language][0].test(message)) { res.setHeader('Content-Type', 'text/event-stream; charset=utf-8'); res.write(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: creators[language][1] }] } }] })}\n\n`); return res.end(); }
  const history = Array.isArray(req.body?.history) ? req.body.history.slice(-24).filter(item => item && ['user', 'assistant'].includes(item.role) && typeof item.content === 'string' && item.content.trim()).map(item => ({ role: item.role === 'assistant' ? 'model' : 'user', parts: [{ text: item.content.slice(0, 8000) }] })) : [];
  const last = history[history.length - 1];
  if (!last || last.role !== 'user' || last.parts[0]?.text !== message) history.push({ role: 'user', parts: [{ text: message }] });
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
  const controller = new AbortController();
  const abortOnClose = () => controller.abort();
  res.on('close', abortOnClose);
  try {
    const upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }, signal: controller.signal, body: JSON.stringify({ system_instruction: { parts: [{ text: `You are DOS AI, a helpful multilingual assistant created by Жандос. Reply in ${language === 'kk' ? 'Kazakh' : language === 'ru' ? 'Russian' : 'English'}. Use accurate Markdown when useful.` }] }, contents: history, generationConfig: { temperature: 0.6, maxOutputTokens: 2048 } }) });
    if (!upstream.ok) { const details = await upstream.json().catch(() => ({})); console.error('Gemini stream error:', upstream.status, details?.error?.message); return res.status(upstream.status === 429 ? 429 : 502).json({ error: upstream.status === 429 ? 'The AI is busy. Please try again shortly.' : 'The AI service could not complete this request.' }); }
    res.status(200).set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no', Connection: 'keep-alive' });
    if (upstream.body) for await (const chunk of Readable.fromWeb(upstream.body)) { if (!res.write(chunk)) await new Promise(resolve => res.once('drain', resolve)); }
    return res.end();
  } catch (error) { if (!res.headersSent) return res.status(502).json({ error: error?.name === 'AbortError' ? 'The request took too long.' : 'Could not reach the AI service.' }); return res.end(); }
  finally { res.off('close', abortOnClose); }
});

app.post('/api/image', async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return res.status(503).json({ error: 'Image generation is not configured.', code: 'NOT_CONFIGURED' });
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
  if (!prompt || prompt.length > 2000) return res.status(400).json({ error: 'Prompt must be between 1 and 2000 characters.' });
  const model = process.env.GEMINI_IMAGE_MODEL?.trim() || 'imagen-3.0-generate-002';
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:predict`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }, signal: AbortSignal.timeout(55000), body: JSON.stringify({ instances: [{ prompt }], parameters: { sampleCount: 1 } }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) { console.error('Imagen error:', response.status, result?.error?.message); return res.status(response.status === 429 ? 429 : 502).json({ error: response.status === 429 ? 'Image generation rate limit reached.' : 'The image service could not complete this request.' }); }
    const prediction = result?.predictions?.[0];
    if (!prediction?.bytesBase64Encoded) return res.status(502).json({ error: 'The image service returned no image.' });
    return res.json({ image: `data:${prediction.mimeType || 'image/png'};base64,${prediction.bytesBase64Encoded}` });
  } catch (error) { return res.status(502).json({ error: error?.name === 'AbortError' ? 'Image generation timed out.' : 'Could not reach the image service.' }); }
});

app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'dist', 'index.html')));
const port = process.env.PORT || 3000;
createServer(app).listen(port, '0.0.0.0', () => console.log(`DOS AI running on port ${port}`));
