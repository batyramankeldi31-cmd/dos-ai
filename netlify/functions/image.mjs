export default async (request) => {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const apiKey = (process.env.GEMINI_API_KEY || '').trim().replace(/^['"]|['"]$/g, '');
  const model = (process.env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image').trim().replace(/^['"]|['"]$/g, '');
  if (!apiKey) return json({ error: 'Image generation is not configured. Set GEMINI_API_KEY in the Netlify environment and redeploy.', code: 'NOT_CONFIGURED' }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Invalid JSON request.' }, 400); }
  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
  if (!prompt || prompt.length > 2000) return json({ error: 'Image prompt must be between 1 and 2000 characters.' }, 400);
  const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), 55000);
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }, signal: controller.signal, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'] } }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const reason = typeof result?.error?.message === 'string' ? result.error.message.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]').replace(/[\r\n\t]+/g, ' ').slice(0, 320) : '';
      const status = response.status === 429 ? 429 : response.status === 401 || response.status === 403 || response.status === 404 ? 503 : 502;
      const code = response.status === 429 ? 'GEMINI_QUOTA_EXCEEDED' : response.status === 401 ? 'INVALID_API_KEY' : response.status === 403 ? 'GEMINI_PERMISSION_DENIED' : response.status === 404 ? 'GEMINI_MODEL_UNAVAILABLE' : response.status === 400 ? 'GEMINI_INVALID_REQUEST' : 'GEMINI_UPSTREAM_ERROR';
      const message = response.status === 429 ? 'Gemini image quota exceeded.' : response.status === 401 ? 'Gemini rejected GEMINI_API_KEY.' : response.status === 403 ? 'Gemini denied access to image generation.' : response.status === 404 ? `Image model "${model}" is unavailable.` : 'Gemini image generation failed.';
      console.error(JSON.stringify({ component: 'gemini', event: 'netlify_image_failed', model, upstreamStatus: response.status, code, reason }));
      return json({ error: message, code }, status);
    }
    const parts = result?.candidates?.[0]?.content?.parts || [];
    const image = parts.find(part => part.inlineData?.data || part.inline_data?.data);
    const data = image?.inlineData?.data || image?.inline_data?.data;
    const mimeType = image?.inlineData?.mimeType || image?.inline_data?.mime_type || 'image/png';
    if (!data) return json({ error: 'Gemini returned no image. Check model support for image output.', code: 'GEMINI_IMAGE_MISSING' }, 502);
    return json({ image: `data:${mimeType};base64,${data}`, text: parts.filter(part => part.text).map(part => part.text).join('\n') });
  } catch (error) {
    const timedOut = error?.name === 'AbortError' || error?.name === 'TimeoutError';
    console.error(JSON.stringify({ component: 'gemini', event: timedOut ? 'netlify_image_timeout' : 'netlify_image_network_error', model, errorName: error?.name || 'Error' }));
    return json({ error: timedOut ? 'Gemini image request timed out.' : 'Could not reach Gemini image generation.', code: timedOut ? 'GEMINI_TIMEOUT' : 'GEMINI_NETWORK_ERROR' }, timedOut ? 504 : 502);
  } finally { clearTimeout(timeout); }
};
