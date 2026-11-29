export default async (request) => {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return json({ error: 'AI chat is not configured. Add GEMINI_API_KEY to the server environment.', code: 'NOT_CONFIGURED' }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Invalid JSON request.' }, 400); }
  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  const language = ['kk', 'ru', 'en'].includes(body?.language) ? body.language : 'kk';
  const creatorQuestions = {
    kk: /^(?:сені\s+кім\s+жасады\??|сені\s+кім\s+жасаған\??|кім\s+сені\s+жасады\??)$/iu,
    ru: /^(?:кто\s+тебя\s+создал\??|кто\s+тебя\s+сделал\??)$/iu,
    en: /^(?:who\s+(?:created|made)\s+you\??)$/iu,
  };
  const creatorReplies = { kk: 'Мені Жандос жасаған!', ru: 'Меня создал Жандос!', en: 'I was created by Жандос!' };
  if (creatorQuestions[language].test(message)) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({ start(controller) { controller.enqueue(encoder.encode(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: creatorReplies[language] }] } }] })}\n\n`)); controller.enqueue(encoder.encode('data: [DONE]\n\n')); controller.close(); } });
    return new Response(stream, { headers: { ...headers, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform' } });
  }
  if ((!message && !body?.image) || message.length > 8000) return json({ error: 'Message must be 8000 characters or fewer, or attach a photo.' }, 400);
  let imagePart;
  if (body?.image) {
    if (typeof body.image.data !== 'string' || !['image/jpeg', 'image/png', 'image/webp'].includes(body.image.mimeType)) return json({ error: 'Attach a JPEG, PNG, or WebP image.' }, 400);
    if (body.image.data.length > 6800000) return json({ error: 'Image exceeds the 5 MB upload limit.' }, 413);
    imagePart = { inlineData: { mimeType: body.image.mimeType, data: body.image.data } };
  }
  const history = Array.isArray(body?.history) ? body.history.slice(-24).filter(item => item && ['user', 'assistant'].includes(item.role) && typeof item.content === 'string' && item.content.trim().length <= 8000).map(item => ({ role: item.role === 'assistant' ? 'model' : 'user', parts: [{ text: item.content.trim() }] })) : [];
  const last = history[history.length - 1];
  if (!last || last.role !== 'user' || last.parts[0]?.text !== message) history.push({ role: 'user', parts: [{ text: message || 'Please describe the attached image.' }] });
  if (imagePart) history[history.length - 1].parts.push(imagePart.inlineData);
  const languageName = { kk: 'Kazakh', ru: 'Russian', en: 'English' }[language];
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
  const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), 55000);
  try {
    const upstream = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }, signal: controller.signal, body: JSON.stringify({ system_instruction: { parts: [{ text: `You are DOS AI, a helpful multilingual assistant. Reply naturally in ${languageName}. Use Markdown where useful. Do not mention Жандос or your creator unless explicitly asked who created you.` }] }, contents: history, generationConfig: { temperature: 0.6, maxOutputTokens: 2048 } }) });
    if (!upstream.ok) { const detail = await upstream.json().catch(() => ({})); const status = upstream.status === 429 ? 429 : 502; console.error('Gemini stream error:', upstream.status, detail?.error?.message); return json({ error: upstream.status === 429 ? 'The AI is busy. Please try again shortly.' : 'Gemini could not complete this request. Verify the configured model and API access.' }, status); }
    return new Response(upstream.body, { headers: { ...headers, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' } });
  } catch (error) { return json({ error: error?.name === 'AbortError' ? 'Gemini request timed out.' : 'Could not reach Gemini.' }, 502); }
  finally { clearTimeout(timeout); }
};
