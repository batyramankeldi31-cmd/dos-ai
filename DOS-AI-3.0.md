/* DOS AI 3.0 configuration notes

DOS AI 3.0 retains the current React/Vite client, Express deployment, and Netlify Function adapters. The chat uses the existing server-side `GEMINI_API_KEY`; `GEMINI_MODEL` defaults to `gemini-2.5-flash` and must support multimodal input for image questions. Image generation calls Gemini `generateContent` with image output requested; `GEMINI_IMAGE_MODEL` defaults to `gemini-2.5-flash-image`. Verify model availability and image generation access/quota for the Google AI project before enabling it in production. Keep both keys only in Render/Netlify server environment settings, never Vite variables.

For Supabase sign-up, login, reset and persistent conversation sync, configure build-time `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the public anon key only; never use a service-role key). Run `supabase/schema.sql` in the Supabase SQL editor and ensure email authentication is enabled. Supabase Auth owns password hashing. Accounts may require email confirmation depending on Supabase project settings.

The first-launch flow saves the selected language and onboarding completion locally. Users can choose to continue without an account; login is only needed for cross-device cloud sync. Browser speech recognition/TTS are platform-provided and available voices vary by device; speech recognition typically requires HTTPS and user permission.

Production validation still requires credentials and devices: verify chat/photo analysis with a multimodal Gemini model, image output with an enabled image model, Supabase auth and row-level security, and speech voices on real iOS/Android browsers. These external integrations cannot be certified without configured credentials and hardware.

## Mobile image performance
The existing `MobileImageOptimizer` uses a dedicated module worker and limits uploads to a 1600px maximum edge and approximately 700 KB, with progress announcements in the chat composer. Requests to `/api/chat-stream` time out and preserve the UI. Test real iPhone Safari gallery uploads on device after deployment; device-level validation is not available in the automated repository build.
*/
