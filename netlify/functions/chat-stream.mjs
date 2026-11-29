export default async (request) => {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const apiKey = (process.env.GEMINI_API_KEY || '').trim().replace(/^['"]|['"]$/g, '');
  const model = (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim().replace(/^['"]|['"]$/g, '');
  if (!apiKey) return json({ error: 'AI chat is not configured. Set GEMINI_API_KEY in the Netlify environment and redeploy.', code: 'NOT_CONFIGURED' }, 503);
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
    if (body.image.data.length > 1_300_000) return json({ error: 'Compressed image is too large. Please choose another photo.' }, 413);
    imagePart = { inlineData: { mimeType: body.image.mimeType, data: body.image.data } };
  }
  const history = Array.isArray(body?.history) ? body.history.slice(-24).filter(item => item && ['user', 'assistant'].includes(item.role) && typeof item.content === 'string' && item.content.trim().length <= 8000).map(item => ({ role: item.role === 'assistant' ? 'model' : 'user', parts: [{ text: item.content.trim() }] })) : [];
  const last = history[history.length - 1];
  if (!last || last.role !== 'user' || last.parts[0]?.text !== message) history.push({ role: 'user', parts: [{ text: message || 'Please describe the attached image.' }] });
  if (imagePart) history[history.length - 1].parts.push(imagePart.inlineData);
  const languageName = { kk: 'Kazakh', ru: 'Russian', en: 'English' }[language];
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
  const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), 55000);
  try {
    const upstream = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }, signal: controller.signal, body: JSON.stringify({ system_instruction: { parts: [{ text: `You are DOS AI, a helpful multilingual assistant. Reply in ${languageName}. Use Markdown when useful. Do not mention your creator unless explicitly asked.` }] }, contents: history, generationConfig: { temperature: 0.6, maxOutputTokens: 2048 } }) });
    if (!upstream.ok) {
      const detail = await upstream.json().catch(() => ({}));
      const reason = typeof detail?.error?.message === 'string' ? detail.error.message.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]').replace(/[\r\n\t]+/g, ' ').slice(0, 320) : '';
      const status = upstream.status === 429 ? 429 : upstream.status === 400 ? 502 : upstream.status === 401 || upstream.status === 403 || upstream.status === 404 ? 503 : 502;
      const code = upstream.status === 429 ? 'GEMINI_QUOTA_EXCEEDED' : upstream.status === 400 ? 'GEMINI_INVALID_REQUEST' : upstream.status === 401 ? 'INVALID_API_KEY' : upstream.status === 403 ? 'GEMINI_PERMISSION_DENIED' : upstream.status === 404 ? 'GEMINI_MODEL_UNAVAILABLE' : 'GEMINI_UPSTREAM_ERROR';
      const friendly = upstream.status === 429 ? 'Gemini quota or rate limit exceeded. Check Google AI Studio usage and billing.' : upstream.status === 401 ? 'Gemini rejected GEMINI_API_KEY. Check the server secret for typos or a revoked key.' : upstream.status === 403 ? 'Gemini denied access. Check API enablement, key restrictions, and model permissions.' : upstream.status === 404 ? `Gemini model "${model}" is not available for this API key.` : upstream.status === 400 ? 'Gemini rejected the request format. Check the model, request payload, and image size.' : 'Gemini is temporarily unavailable.';
      console.error(JSON.stringify({ component: 'gemini', event: 'netlify_stream_failed', model, upstreamStatus: upstream.status, code, reason }));
      return json({ error: friendly, code }, status);
    }
    return new Response(upstream.body, { headers: { ...headers, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' } });
  } catch (error) {
    const timedOut = error?.name === 'AbortError' || error?.name === 'TimeoutError';
    console.error(JSON.stringify({ component: 'gemini', event: timedOut ? 'netlify_stream_timeout' : 'netlify_stream_network_error', model, errorName: error?.name || 'Error' }));
    return json({ error: timedOut ? 'Gemini request timed out.' : 'Could not reach Gemini.', code: timedOut ? 'GEMINI_TIMEOUT' : 'GEMINI_NETWORK_ERROR' }, timedOut ? 504 : 502);
  } finally { clearTimeout(timeout); }
};
