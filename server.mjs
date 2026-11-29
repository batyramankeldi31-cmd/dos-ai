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
  en: /^(?:who\s+(?:created|made)\s+you\??)$/iu
};
function isCreatorQuestion(message, language) { return creatorQuestions[language]?.test(message.trim()) || false; }
function parseHistory(value) {
  return (Array.isArray(value) ? value : []).slice(-24).filter(item => item && ['user', 'assistant'].includes(item.role) && typeof item.content === 'string' && item.content.trim().length <= 8000).map(item => ({ role: item.role === 'assistant' ? 'model' : 'user', parts: [{ text: item.content.trim() }] }));
}
function parseImage(image) {
  if (!image) return null;
  if (typeof image.data !== 'string' || typeof image.mimeType !== 'string' || !['image/jpeg', 'image/png', 'image/webp'].includes(image.mimeType)) return { error: 'Attach a JPEG, PNG, or WebP image.' };
  if (image.data.length > 6_800_000) return { error: 'Image exceeds the 5 MB upload limit.' };
  return { inlineData: { mimeType: image.mimeType, data: image.data } };
}
function systemInstruction(language) {
  return `You are DOS AI, a friendly, accurate multilingual assistant. Reply naturally in ${languages[language]}. Use useful Markdown where appropriate. Answer the user's actual question directly. Do not mention Жандос or who created you unless the user explicitly asks who created you.`;
}
app.post('/api/chat', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return res.status(503).json({ error: 'AI chat is not configured. Add GEMINI_API_KEY to the server environment.', code: 'NOT_CONFIGURED' });
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const imagePart = parseImage(req.body?.image);
    if (imagePart?.error) return res.status(400).json({ error: imagePart.error });
    if (!message && !imagePart) return res.status(400).json({ error: 'Message or photo required.' });
    const language = ['kk', 'ru', 'en'].includes(req.body?.language) ? req.body.language : 'kk';
    if (isCreatorQuestion(message, language)) return res.json({ reply: creatorReplies[language] });
    if (message.length > 8000) return res.status(400).json({ error: 'Message must be 8000 characters or fewer.' });
    const contents = parseHistory(req.body?.history);
    const last = contents[contents.length - 1];
    if (!last || last.role !== 'user' || last.parts[0]?.text !== message) contents.push({ role: 'user', parts: [{ text: message || 'Please describe the attached image.' }] });
    if (imagePart) contents[contents.length - 1].parts.push(imagePart.inlineData);
    const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
    const upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }, signal: AbortSignal.timeout(55000), body: JSON.stringify({ system_instruction: { parts: [{ text: systemInstruction(language) }] }, contents, generationConfig: { temperature: 0.6, maxOutputTokens: 2048 } }) });
    const result = await upstream.json().catch(() => ({}));
    if (!upstream.ok) { console.error('Gemini chat error', upstream.status, result?.error?.message); return res.status(upstream.status === 429 ? 429 : 502).json({ error: upstream.status === 429 ? 'The AI is busy. Please try again shortly.' : 'Gemini could not complete this request. Check the configured model and API access.' }); }
    const reply = result?.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('').trim();
    if (!reply) return res.status(502).json({ error: 'Gemini returned no text response.' });
    return res.json({ reply });
  } catch (error) { console.error('Chat route error:', error?.message); return res.status(502).json({ error: error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'Gemini request timed out. Please try again.' : 'Could not reach Gemini. Check the server connection.' }); }
});

app.post('/api/chat-stream', async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return res.status(503).json({ error: 'AI chat is not configured. Add GEMINI_API_KEY to the server environment.', code: 'NOT_CONFIGURED' });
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
  const contents = parseHistory(req.body?.history);
  const last = contents[contents.length - 1];
  if (!last || last.role !== 'user' || last.parts[0]?.text !== message) contents.push({ role: 'user', parts: [{ text: message || 'Please describe the attached image.' }] });
  if (imagePart) contents[contents.length - 1].parts.push(imagePart.inlineData);
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
  const aborter = new AbortController(); const onClose = () => aborter.abort(); res.on('close', onClose);
  try {
    const upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }, signal: aborter.signal, body: JSON.stringify({ system_instruction: { parts: [{ text: systemInstruction(language) }] }, contents, generationConfig: { temperature: 0.6, maxOutputTokens: 2048 } }) });
    if (!upstream.ok) { const details = await upstream.json().catch(() => ({})); console.error('Gemini streaming error:', upstream.status, details?.error?.message); if (!res.headersSent) return res.status(upstream.status === 429 ? 429 : 502).json({ error: upstream.status === 429 ? 'The AI is busy. Please try again shortly.' : 'Gemini could not complete this request. Verify the configured model and API access.' }); return res.end(); }
    res.status(200).set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no', Connection: 'keep-alive' });
    if (upstream.body) for await (const chunk of Readable.fromWeb(upstream.body)) { if (!res.write(chunk)) await new Promise(resolve => res.once('drain', resolve)); }
    return res.end();
  } catch (error) { if (!res.headersSent) return res.status(502).json({ error: error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'Gemini request timed out.' : 'Could not reach Gemini.' }); return res.end(); }
  finally { res.off('close', onClose); }
});

app.post('/api/image', async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return res.status(503).json({ error: 'Image generation is not configured. Add GEMINI_API_KEY to the server environment.', code: 'NOT_CONFIGURED' });
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
  if (!prompt || prompt.length > 2000) return res.status(400).json({ error: 'Image prompt must be between 1 and 2000 characters.' });
  // Image output is generated through Gemini generateContent with an image-capable model,
  // not the text model's :predict endpoint. Override only with a model your API account supports.
  const model = process.env.GEMINI_IMAGE_MODEL?.trim() || 'gemini-2.5-flash-image';
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }, signal: AbortSignal.timeout(55000), body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'] } }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) { const message = typeof result?.error?.message === 'string' ? result.error.message.slice(0, 300) : 'Unknown Gemini error.'; console.error('Gemini image generation error:', response.status, message); return res.status(response.status === 429 ? 429 : 502).json({ error: response.status === 429 ? 'Image generation quota reached. Try again later.' : `Gemini image generation failed: ${message}` }); }
    const parts = result?.candidates?.[0]?.content?.parts || [];
    const image = parts.find(part => (part.inlineData?.data || part.inline_data?.data));
    const data = image?.inlineData?.data || image?.inline_data?.data;
    const mimeType = image?.inlineData?.mimeType || image?.inline_data?.mime_type || 'image/png';
    if (!data) return res.status(502).json({ error: 'The selected Gemini model returned no image. Check that the model supports image output for your API account.' });
    return res.json({ image: `data:${mimeType};base64,${data}`, text: parts.filter(part => part.text).map(part => part.text).join('\n') });
  } catch (error) { return res.status(502).json({ error: error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'Image generation timed out. Try again.' : 'Could not reach Gemini image generation.' }); }
});
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'dist', 'index.html')));
const port = process.env.PORT || 3000;
createServer(app).listen(port, '0.0.0.0', () => console.log(`DOS AI running on port ${port}`));
