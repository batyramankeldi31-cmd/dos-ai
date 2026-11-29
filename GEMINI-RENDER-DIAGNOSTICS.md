# Diagnosing the Render Gemini API integration

The Express backend reads `GEMINI_API_KEY`, `GEMINI_MODEL`, and `GEMINI_IMAGE_MODEL` from the Render service environment at process start. Set these under Render **Environment**, then redeploy/restart. The API key is trimmed and surrounding accidental quotes are removed; it is never returned by diagnostics or written to logs. `GEMINI_MODEL` defaults to `gemini-2.5-flash`. `GEMINI_IMAGE_MODEL` defaults to `gemini-2.5-flash-image`.

## Safe live probe
After deploying, visit `/api/diagnostics/gemini` on the Render service. It checks the configured model using the Gemini API model resource and reports only whether the key is configured, whether that model is accessible, and its supported generation methods. It never echoes the key or user content. The probe makes no content-generation request. A successful response must include `modelAvailable: true` and both `generateContent` and `streamGenerateContent` for chat. A 503 `INVALID_API_KEY`, `GEMINI_PERMISSION_DENIED`, or `GEMINI_MODEL_UNAVAILABLE` identifies the configuration/access problem.

## Server-side logs and errors
The backend logs structured Gemini event names, configured model, upstream HTTP status, safe Google error reason (clipped and API-key-redacted), and error code. It intentionally never logs prompt text, uploaded photo bytes, or secrets. Chat maps invalid/revoked key, permission, unsupported model, quota/rate limits, malformed request, network failures, and timeout to distinct codes/messages. The live UI receives these actionable messages.

Request contract: REST `v1beta` `models/{model}:streamGenerateContent?alt=sse`, `Content-Type: application/json`, and `x-goog-api-key` server header. Image inputs use `inlineData: { mimeType, data }`; this server accepts compressed JPEG, PNG, or WebP up to the configured request-body limits. The existing text and stream routes use the same configured `GEMINI_MODEL`.

This repository session cannot read the private Render environment or invoke the production service. Thus the exact live cause remains to be confirmed after deploying: check the safe probe, then Render logs for the returned event/code. Never paste the API key into an issue, log, or browser code.
