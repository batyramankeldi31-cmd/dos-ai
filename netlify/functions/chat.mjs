export default async (request) => {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return json({ code: 'NOT_CONFIGURED', error: 'AI service is not configured.' }, 503);

  let payload;
  try { payload = await request.json(); } catch { return json({ error: 'Invalid JSON request.' }, 400); }
  const message = typeof payload?.message === 'string' ? payload.message.trim() : '';
  if (!message || message.length > 8000) return json({ error: 'Message must be between 1 and 8000 characters.' }, 400);
  const allowedRoles = new Set(['user', 'assistant']);
  const history = Array.isArray(payload?.history) ? payload.history.slice(-24).filter((item) => item && allowedRoles.has(item.role) && typeof item.content === 'string' && item.content.trim() && item.content.length <= 8000) : [];
  if (!history.length || history[history.length - 1].role !== 'user' || history[history.length - 1].content.trim() !== message) {
    history.push({ role: 'user', content: message });
  }
  const languageLabel = ({ en: 'English', ru: 'Russian', kk: 'Kazakh' })[payload?.language] || 'the same language as the user';
  const systemInstruction = `You are DOS AI, a helpful, thoughtful, accurate assistant. Reply in ${languageLabel}. If the user writes in another language, naturally match the language they use. Be clear and warm. Never claim to have performed actions you cannot perform. If uncertain, say so.`;
  const contents = history.map((item) => ({ role: item.role === 'assistant' ? 'model' : 'user', parts: [{ text: item.content.trim() }] }));
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 55000);
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
      body: JSON.stringify({ system_instruction: { parts: [{ text: systemInstruction }] }, contents, generationConfig: { temperature: 0.7, maxOutputTokens: 2048 } }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const status = response.status === 429 ? 429 : 502;
      console.error('Gemini API request failed:', response.status, result?.error?.message || 'Unknown upstream error');
      return json({ error: response.status === 429 ? 'The AI is busy right now. Please wait a moment and try again.' : 'The AI service could not complete this request.' }, status);
    }
    const reply = result?.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('').trim();
    if (!reply) return json({ error: 'The AI did not return a response. Please try again.' }, 502);
    return json({ reply });
  } catch (error) {
    console.error('Gemini function error:', error?.name === 'AbortError' ? 'Request timed out' : error?.message || 'Unknown error');
    return json({ error: error?.name === 'AbortError' ? 'The request took too long. Please try again.' : 'Could not reach the AI service. Please try again.' }, 502);
  } finally { clearTimeout(timeout); }
};
