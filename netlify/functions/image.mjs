export default async (request) => {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return json({ error: 'Image generation is not configured. Add GEMINI_API_KEY to the server environment.', code: 'NOT_CONFIGURED' }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Invalid JSON request.' }, 400); }
  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
  if (!prompt || prompt.length > 2000) return json({ error: 'Image prompt must be between 1 and 2000 characters.' }, 400);
  // Use Gemini's image-capable generateContent model and retrieve inline image data.
  const model = process.env.GEMINI_IMAGE_MODEL?.trim() || 'gemini-2.5-flash-image';
  const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), 55000);
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }, signal: controller.signal, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'] } }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) { const upstream = typeof result?.error?.message === 'string' ? result.error.message.slice(0, 300) : 'Unknown Gemini error.'; console.error('Gemini image error:', response.status, upstream); return json({ error: response.status === 429 ? 'Image generation quota reached. Try again later.' : `Gemini image generation failed: ${upstream}` }, response.status === 429 ? 429 : 502); }
    const parts = result?.candidates?.[0]?.content?.parts || [];
    const image = parts.find(part => part.inlineData?.data || part.inline_data?.data);
    const data = image?.inlineData?.data || image?.inline_data?.data;
    const mimeType = image?.inlineData?.mimeType || image?.inline_data?.mime_type || 'image/png';
    if (!data) return json({ error: 'Gemini returned no image. Check model support for image output.' }, 502);
    return json({ image: `data:${mimeType};base64,${data}`, text: parts.filter(part => part.text).map(part => part.text).join('\n') });
  } catch (error) { return json({ error: error?.name === 'AbortError' ? 'Image generation timed out. Try again.' : 'Could not reach Gemini image generation.' }, 502); }
  finally { clearTimeout(timeout); }
};
