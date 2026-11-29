# DOS AI 2.0 upgrade additions

The existing DOS AI app remains the default experience. The **DOS AI 2.0** launcher opens the upgraded mobile-friendly workspace.

## Streaming chat and image generation
The new Netlify Functions `chat-stream` and `image` use the existing server-side `GEMINI_API_KEY`. Optional `GEMINI_IMAGE_MODEL` selects the Imagen model (defaults to `imagen-3.0-generate-002`). The browser never receives the Gemini key. Image generation is subject to Google AI model availability and project quota.

## Accounts and cloud chat history
The account screen uses Supabase Auth (passwords are managed by Supabase Auth, not saved by DOS AI). Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as build environment variables, then run `supabase/schema.sql` in the Supabase SQL editor. The schema enables row-level security so a user can only access their own conversations. The Supabase anon key is a public client key; never put a Supabase service-role key in `VITE_*` variables. Cloud sync is explicit from the Account screen; chats remain on-device unless the user chooses to sync.

## Existing functionality
The original app, API routes, and local history are kept in place. The new experience is a separate overlay so deployments can roll it out without removing existing controls. The original Express server and Netlify deployment remain unchanged.
