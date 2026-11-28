# DOS AI

DOS AI is a mobile-first, multilingual AI assistant built with React, TypeScript, Vite, and a secure Netlify Function that calls the Google Gemini API. The Gemini credential is only read by the serverless function; it is never bundled into browser code.

## Features

- English, Russian, and Kazakh interface with automatic browser-language detection.
- Conversational context sent to Gemini, with the most recent messages included.
- Multiple chats, local chat history, new-chat and delete-chat controls. Conversations stay in the current browser/device and are not uploaded as an account history.
- Responsive, iPhone-friendly layout, loading states, accessible labels, and clear API/network errors.
- Netlify-ready static build and serverless API function.
- Creator message in each supported language: “Мені Жандос жасаған!”, “Меня создал Жандос!”, “I was created by Жандос!”

## Requirements

- Node.js 20 or newer and npm.
- A Google Gemini API key.

## Run locally

```bash
npm install
cp .env.example .env
```

Add your Gemini key to `.env` as `GEMINI_API_KEY=your_key_here`. Never use a `VITE_` prefix for the secret. Start the Netlify local development server (it proxies the serverless function):

```bash
npx netlify-cli dev
```

Open the local URL printed by Netlify (usually `http://localhost:8888`). Starting Vite alone with `npm run dev` serves the UI, but the chat function requires the Netlify Dev proxy.

To check the production build:

```bash
npm run build
```

The build checks TypeScript and generates static assets into `dist/`.

## Deploy to Netlify

1. Import `batyramankeldi31-cmd/dos-ai` into Netlify, or deploy the repository using the Netlify CLI.
2. Netlify detects `netlify.toml`; the build command is `npm run build`, the publish directory is `dist`, and functions are in `netlify/functions`.
3. In **Site configuration → Environment variables**, add `GEMINI_API_KEY` with your Google AI Studio API key. Optionally add `GEMINI_MODEL` (defaults to `gemini-2.5-flash`). Scope the key to the Functions runtime, and do not commit it to Git.
4. Trigger a deploy. After changing environment variables, redeploy so the function receives the new value.

Netlify Functions use the platform's Node runtime and fetch API. Chat requests are validated, limited to a recent context window, and sent server-to-server to Gemini. The browser only calls `/.netlify/functions/chat`; it never receives the Gemini key.

## Data and privacy

Chat history is stored in this browser's `localStorage`; clearing browser data removes it. Messages sent to the assistant are sent to your Netlify function and Google Gemini to generate replies. Do not send sensitive information unless you are comfortable with that processing. Add authentication, rate limiting, and a privacy notice before offering this public service at scale.

## Troubleshooting

- **AI service is not configured:** set `GEMINI_API_KEY` in your local `.env` or Netlify environment settings and restart/redeploy.
- **Function not found locally:** run `npx netlify-cli dev`, not only the Vite server.
- **Rate limit:** wait and try again; verify your Gemini project quota and billing/API configuration.
- **Unsupported model:** set `GEMINI_MODEL` to a model available to your Google AI project.
