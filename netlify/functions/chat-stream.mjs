const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BASE64_LENGTH = 1_300_000;
const REQUEST_TIMEOUT_MS = 50_000;
const MAX_OUTPUT_TOKENS = 1_200;
const LANGUAGE_NAMES = { kk: 'Kazakh', ru: 'Russian', en: 'English' };
const CREATOR_QUESTIONS = {
  kk: /^(?:сені\s+кім\s+жасады\??|сені\s+кім\s+жасаған\??|кім\s+сені\s+жасады\??)$/iu,
  ru: /^(?:кто\s+тебя\s+создал\??|кто\s+тебя\s+сделал\??)$/iu,
  en: /^(?:who\s+(?:created|made)\s+you\??)$/iu,
};
const CREATOR_REPLIES = {
  kk: 'Мені Жандос жасаған!',
  ru: 'Меня создал Жандос!',
  en: 'I was created by Жандос!',
};
const STREAM_HEADERS = {
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
  'X-Accel-Buffering': 'no',
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function getModelName(value) {
  const model = typeof value === 'string'
    ? value.trim().replace(/^['"]|['"]$/g, '')
    : '';
  return model || 'gemini-2.5-flash';
}

function parseImage(image) {
  if (image == null) return { part: null };
  if (typeof image.data !== 'string' || !ALLOWED_IMAGE_TYPES.has(image.mimeType)) {
    return { error: 'Attach a JPEG, PNG, or WebP image.' };
  }
  // Gemini inlineData.data must be bare base64, not a data URL.
  if (
    image.data.length === 0 ||
    image.data.length > MAX_IMAGE_BASE64_LENGTH ||
    image.data.length % 4 === 1 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(image.data)
  ) {
    return { error: 'The photo payload is invalid or too large. Please choose another photo.' };
  }
  return {
    part: {
      inlineData: {
        mimeType: image.mimeType,
        data: image.data,
      },
    },
  };
}

function makeContents(historyValue, message, imagePart) {
  const contents = (Array.isArray(historyValue) ? historyValue : [])
    .slice(-24)
    .filter(item => item && ['user', 'assistant'].includes(item.role) &&
      typeof item.content === 'string' && item.content.trim() && item.content.length <= 8000)
    .map(item => ({
      role: item.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: item.content.trim() }],
    }));

  const last = contents.at(-1);
  if (!last || last.role !== 'user' || last.parts[0].text !== message) {
    contents.push({
      role: 'user',
      parts: [{ text: message || 'Please describe the attached image.' }],
    });
  }

  // Gemini accepts image inlineData as a part in the final user content.
  if (imagePart) contents.at(-1).parts.push(imagePart);
  return contents;
}

function sanitizedReason(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]')
    .replace(/[\r\n\t]+/g, ' ')
    .slice(0, 320);
}

function createTimeoutEvent() {
  return new TextEncoder().encode(
    `data: ${JSON.stringify({ error: 'Gemini request timed out.', code: 'GEMINI_TIMEOUT' })}\n\n`,
  );
}

export default async function chatStream(request) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

  const apiKey = (process.env.GEMINI_API_KEY || '').trim().replace(/^['"]|['"]$/g, '');
  if (!apiKey) {
    return json({
      error: 'AI chat is not configured. Set GEMINI_API_KEY in the Netlify environment and redeploy.',
      code: 'NOT_CONFIGURED',
    }, 503);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid JSON request.' }, 400);
  }

  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  const language = ['kk', 'ru', 'en'].includes(body?.language) ? body.language : 'kk';
  const image = parseImage(body?.image);
  if (image.error) return json({ error: image.error }, 400);
  if ((!message && !image.part) || message.length > 8000) {
    return json({ error: 'Message must be 8000 characters or fewer, or attach a photo.' }, 400);
  }

  if (!image.part && CREATOR_QUESTIONS[language].test(message)) {
    const payload = `data: ${JSON.stringify({
      candidates: [{ content: { parts: [{ text: CREATOR_REPLIES[language] }] } }],
    })}\n\ndata: [DONE]\n\n`;
    return new Response(new TextEncoder().encode(payload), { headers: STREAM_HEADERS });
  }

  const model = getModelName(process.env.GEMINI_MODEL);
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
  const contents = makeContents(body?.history, message, image.part);
  const controller = new AbortController();
  const abortFromClient = () => controller.abort(request.signal?.reason);
  if (request.signal?.aborted) abortFromClient();
  else request.signal?.addEventListener('abort', abortFromClient, { once: true });

  const timeout = setTimeout(() => {
    controller.abort(new DOMException('Gemini request timed out.', 'TimeoutError'));
  }, REQUEST_TIMEOUT_MS);

  try {
    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      signal: controller.signal,
      body: JSON.stringify({
        system_instruction: {
          parts: [{
            text: `You are DOS AI, a helpful and accurate assistant. Reply in ${LANGUAGE_NAMES[language]}. Be concise and direct unless the user asks for detail. For images, carefully read visible text, solve shown problems, and identify relevant objects. If something is unclear, say so rather than guessing.`,
          }],
        },
        contents,
        generationConfig: { temperature: 0.6, maxOutputTokens: MAX_OUTPUT_TOKENS },
      }),
    });

    if (!upstream.ok) {
      const details = await upstream.json().catch(() => ({}));
      const reason = sanitizedReason(details?.error?.message);
      const status = upstream.status === 429 ? 429
        : [401, 403, 404].includes(upstream.status) ? 503
          : 502;
      const code = upstream.status === 429 ? 'GEMINI_QUOTA_EXCEEDED'
        : upstream.status === 400 ? 'GEMINI_INVALID_REQUEST'
          : upstream.status === 401 ? 'INVALID_API_KEY'
            : upstream.status === 403 ? 'GEMINI_PERMISSION_DENIED'
              : upstream.status === 404 ? 'GEMINI_MODEL_UNAVAILABLE'
                : 'GEMINI_UPSTREAM_ERROR';
      console.error(JSON.stringify({
        component: 'gemini',
        event: 'netlify_stream_failed',
        model,
        upstreamStatus: upstream.status,
        code,
        reason,
      }));
      return json({
        error: upstream.status === 429
          ? 'Gemini is busy or its rate limit was reached. Please try again shortly.'
          : 'Gemini could not complete this request. Check the server diagnostics and try again.',
        code,
      }, status);
    }

    if (!upstream.body) {
      return json({ error: 'Gemini returned an empty stream.', code: 'GEMINI_EMPTY_RESPONSE' }, 502);
    }

    // Keep timeout and disconnect handling active for the whole upstream stream.
    const reader = upstream.body.getReader();
    const stream = new ReadableStream({
      async pull(target) {
        try {
          const { value, done } = await reader.read();
          if (done) {
            clearTimeout(timeout);
            request.signal?.removeEventListener('abort', abortFromClient);
            target.close();
            return;
          }
          target.enqueue(value);
        } catch (error) {
          clearTimeout(timeout);
          request.signal?.removeEventListener('abort', abortFromClient);
          if (controller.signal.aborted && !request.signal?.aborted) {
            target.enqueue(createTimeoutEvent());
            target.close();
          } else {
            target.error(error);
          }
        }
      },
      async cancel(reason) {
        clearTimeout(timeout);
        request.signal?.removeEventListener('abort', abortFromClient);
        controller.abort(reason);
        await reader.cancel(reason).catch(() => {});
      },
    });
    return new Response(stream, { headers: STREAM_HEADERS });
  } catch (error) {
    clearTimeout(timeout);
    request.signal?.removeEventListener('abort', abortFromClient);
    const timedOut = error?.name === 'TimeoutError' ||
      (error?.name === 'AbortError' && !request.signal?.aborted);
    const code = timedOut ? 'GEMINI_TIMEOUT'
      : request.signal?.aborted ? 'CLIENT_ABORTED'
        : 'GEMINI_NETWORK_ERROR';
    console.error(JSON.stringify({
      component: 'gemini',
      event: timedOut ? 'netlify_stream_timeout' : 'netlify_stream_network_error',
      model,
      code,
      errorName: error?.name || 'Error',
    }));
    return json({
      error: timedOut ? 'Gemini request timed out.' : 'Could not reach Gemini.',
      code,
    }, timedOut ? 504 : 502);
  }
}
