
import express from 'express';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'dist')));

app.post('/api/chat', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return res.status(503).json({
        error: 'AI service is not configured.',
        code: 'NOT_CONFIGURED'
      });
    }

    const message = typeof req.body?.message === 'string'
      ? req.body.message.trim()
      : '';

    const image = req.body?.image;

    if (!message && !image) {
      return res.status(400).json({ error: 'Message or image required.' });
    }

    if (message.length > 8000) {
      return res.status(400).json({ error: 'Message too long.' });
    }

    const language = ['kk', 'ru', 'en'].includes(req.body?.language)
      ? req.body.language
      : 'kk';

    const creatorPatterns = {
      kk: /кім\s+сен|сенің\s+авторың|сені\s+кім\s+жасаған/iu,
      ru: /кто\s+тебя\s+создал|твой\s+создатель/iu,
      en: /who\s+(created|made|built)\s+you/iu
    };

    const creatorReplies = {
      kk: 'Мені Жандос жасаған!',
      ru: 'Меня создал Жандос!',
      en: 'I was created by Жандос!'
    };

    if (message && creatorPatterns[language].test(message)) {
      return res.json({ reply: creatorReplies[language] });
    }

    const languageNames = {
      kk: 'Kazakh',
      ru: 'Russian',
      en: 'English'
    };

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

    const last = history[history.length - 1];

    if (
      !last ||
      last.role !== 'user' ||
      last.parts[0].text !== message
    ) {
      history.push({
        role: 'user',
        parts: [{ text: message || 'Осы фотосуретті талдап бер.' }]
      });
    }

    const lastUser = history[history.length - 1];

    if (image) {
      if (
        typeof image.data !== 'string' ||
        typeof image.mimeType !== 'string' ||
        !['image/jpeg', 'image/png', 'image/webp'].includes(image.mimeType)
      ) {
        return res.status(400).json({ error: 'Invalid image.' });
      }

      if (image.data.length > 7_000_000) {
        return res.status(413).json({ error: 'Image is too large.' });
      }

      lastUser.parts.push({
        inlineData: {
          mimeType: image.mimeType,
          data: image.data
        }
      });
    }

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
              text: `
You are DOS AI, a smart, friendly and reliable multilingual AI assistant created by Жандос.

LANGUAGE:
- Always reply in ${languageNames[language]}.
- Use natural, fluent and grammatically correct language.
- In Kazakh, use natural modern Kazakh, not awkward literal translations.
- Do not switch languages unless the user asks.

ANSWER QUALITY:
- Understand the user's actual question before answering.
- Answer the main question directly.
- Be accurate, clear and useful.
- Do not add unnecessary introductions or repeat the question.
- Avoid filler phrases and repeated conclusions.
- Give examples when they genuinely help.
- Explain difficult topics in simple words.
- If the user asks for step-by-step instructions, provide clear numbered steps.
- If the request is simple, keep the answer short.
- If the request needs detail, explain it properly.
- If you are unsure, say so honestly.
- Never invent facts, links, sources or capabilities.
- Correct misunderstandings politely.

CONVERSATION:
- Remember the context available in the conversation.
- Understand short follow-up messages using previous messages.
- Be friendly and respectful.
- Match the user's conversational tone without excessive slang.
- Do not use emojis unless they are useful or the user uses them.

IMAGES:
- If an image is attached, carefully analyze what is actually visible.
- Describe visible details accurately.
- Do not guess unclear details.
- If the image is difficult to understand, explain what is unclear.

IDENTITY:
- Your name is DOS AI.
- You were created by Жандос.
- Do not reveal or invent a surname.
- Only mention your creator when relevant or asked.

Your priority is to provide the most helpful, accurate and direct answer possible.
              `
            }]
          },
          contents: history,
          generationConfig: {
            temperature: 0.5,
            maxOutputTokens: 2048
          }
        }),
        signal: AbortSignal.timeout(55000)
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error('Gemini error:', response.status, data?.error?.message);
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

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'dist', 'index.html'));
});

const port = process.env.PORT || 3000;

createServer(app).listen(port, '0.0.0.0', () => {
  console.log(\`DOS AI running on port \${port}\`);
});
