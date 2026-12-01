import { Readable } from 'node:stream';

/** Forward Gemini's successful SSE response without parsing or changing its chunks. */
export async function pipeGeminiStream(body, response) {
  if (body) {
    for await (const chunk of Readable.fromWeb(body)) {
      if (!response.write(chunk)) {
        await new Promise(resolve => response.once('drain', resolve));
      }
    }
  }
  return response.end();
}
