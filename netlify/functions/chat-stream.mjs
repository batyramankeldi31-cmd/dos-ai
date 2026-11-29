export default async (request) => {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return json({ error: 'AI service is not configured.', code: 'NOT_CONFIGURED' }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Invalid JSON request.' }, 400); }
  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  const language = ['kk', 'ru', 'en'].includes(body?.language) ? body.language : 'kk';
  if (!message || message.length > 8000) return json({ error: 'Message must be between 1 and 8000 characters.' }, 400);
  const creator = {
    kk: [/кім\s+сен|сенің\s+авторың|сені\s+кім\s+жасаған/iu, 'Мені Жандос жасаған!'],
    ru: [/кто\s+тебя\s+создал|твой\s+создатель/iu, 'Меня создал Жандос!'],
    en: [/who\s+(created|made|built)\s+you/iu, 'I was created by Жандос!']
  };
  if (creator[language][0].test(message)) return json({ reply: creator[language][1] });
  const history = Array.isArray(body?.history) ? body.history.slice(-24).filter(x => x && ['user','assistant'].includes(x.role) && typeof x.content === 'string' && x.content.trim()).map(x => ({ role: x.role === 'assistant' ? 'model' : 'user', parts: [{ text: x.content.slice(0, 8000) }] })) : [];
  if (!history.length || history.at(-1).role !== 'user' || history.at(-1).parts[0].text !== message) history.push({ role: 'user', parts: [{ text: message }] });
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 55000);
  try {
    const upstream = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }, signal: controller.signal, body: JSON.stringify({ system_instruction: { parts: [{ text: `You are DOS AI, a helpful multilingual assistant created by Жандос. Reply in ${language === 'kk' ? 'Kazakh' : language === 'ru' ? 'Russian' : 'English'}. Use accurate Markdown when useful.` }] }, contents: history, generationConfig: { temperature: 0.6, maxOutputTokens: 2048 } }) });
    if (!upstream.ok) { const detail = await upstream.json().catch(() => ({})); console.error('Gemini stream error', upstream.status, detail?.error?.message); return json({ error: upstream.status === 429 ? 'The AI is busy. Please try again shortly.' : 'The AI service could not complete this request.' }, upstream.status === 429 ? 429 : 502); }
    return new Response(upstream.body, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' } });
  } catch (error) { return json({ error: error?.name === 'AbortError' ? 'The request took too long.' : 'Could not reach the AI service.' }, 502); }
  finally { clearTimeout(timeout); }
};
