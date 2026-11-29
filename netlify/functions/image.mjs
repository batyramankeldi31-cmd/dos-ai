export default async (request) => {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return json({ error: 'Image generation is not configured.', code: 'NOT_CONFIGURED' }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Invalid JSON request.' }, 400); }
  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
  if (!prompt || prompt.length > 2000) return json({ error: 'Prompt must be between 1 and 2000 characters.' }, 400);
  const model = process.env.GEMINI_IMAGE_MODEL?.trim() || 'imagen-3.0-generate-002';
  const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), 55000);
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:predict`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }, signal: controller.signal, body: JSON.stringify({ instances: [{ prompt }], parameters: { sampleCount: 1 } }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) { console.error('Imagen error', response.status, result?.error?.message); return json({ error: response.status === 429 ? 'Image generation rate limit reached. Try again shortly.' : 'The image service could not complete this request.' }, response.status === 429 ? 429 : 502); }
    const encoded = result?.predictions?.[0]?.bytesBase64Encoded;
    if (!encoded) return json({ error: 'The image service returned no image.' }, 502);
    return json({ image: `data:${result.predictions[0].mimeType || 'image/png'};base64,${encoded}` });
  } catch (error) { return json({ error: error?.name === 'AbortError' ? 'Image generation timed out.' : 'Could not reach the image service.' }, 502); }
  finally { clearTimeout(timeout); }
};
