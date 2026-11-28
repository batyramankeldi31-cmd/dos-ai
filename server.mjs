
import express from 'express';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.use(express.json({ limit: '1mb' }));

app.use(express.static(path.join(__dirname, 'dist')));

app.post('/api/chat', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return res.status(503).json({ error: 'AI service is not configured.' });
    }

    const message = typeof req.body?.message === 'string'
      ? req.body.message.trim()
      : '';

    if (!message || message.length > 8000) {
      return res.status(400).json({ error: 'Invalid message.' });
    }

    const language = ['kk', 'ru', 'en'].includes(req.body?.language)
      ? req.body.language
      : 'kk';

    const creatorPatterns = {
      kk: /кім\s+сен|сенің\s+авторың|сені\s+кім\s+жасаған/iu,
      ru: /кто\s+тебя\s+создал|твой\s+создатель/iu,
      en: /who\s+(created|made|built)\s+you/iu,
    };

    const creatorReplies = {
      kk: 'Мені Жандос жасаған!',
      ru: 'Меня создал Жандос!',
      en: 'I was created by Жандос!',
    };

    if (creatorPatterns[language].test(message)) {
      return res.json({ reply: creatorReplies[language] });
    }

    const history = Array.isArray(req.body?.history)
      ? req.body.history
          .slice(-24)
          .filter(item =>
            item &&
            ['user', 'assistant'].includes(item.role) &&
            typeof item.content === 'string'
          )
          .map(item => ({
            role: item.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: item.content.slice(0, 8000) }]
          }))
      : [];

    if (
      !history.length ||
      history[history.length - 1].role !== 'user' ||
      history[history.length - 1].parts[0].text !== message
    ) {
      history.push({ role: 'user', parts: [{ text: message }] });
    }

    const languageNames = {
      kk: 'Kazakh',
      ru: 'Russian',
      en: 'English'
    };

    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify({
          system_instruction: {
            parts: [{
              text: `You are DOS AI. Reply in ${languageNames[language]}. Be helpful and accurate.`
            }]
          },
          contents: history,
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 2048
          }
        }),
        signal: AbortSignal.timeout(55000)
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error('Gemini error:', response.status);
      return res.status(502).json({ error: 'AI service error.' });
    }

    const reply = data?.candidates?.[0]?.content?.parts
      ?.map(part => part.text || '')
      .join('')
      .trim();

    if (!reply) {
      return res.status(502).json({ error: 'Empty AI response.' });
    }

    return res.json({ reply });

  } catch (error) {
    console.error('Chat error:', error.message);
    return res.status(500).json({ error: 'Server error. Try again.' });
  }
});

app.get('*', async (req, res) => {
  res.sendFile(path.join(__dirname, 'dist', 'index.html'));
});

const port = process.env.PORT || 3000;

createServer(app).listen(port, '0.0.0.0', () => {
  console.log(`DOS AI running on port ${port}`);
});
