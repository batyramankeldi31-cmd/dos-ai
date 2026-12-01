/** Forward Gemini's successful SSE response without parsing or changing its chunks. */
export async function pipeGeminiStream(body, response) {
  if (body) {
    const reader = body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!response.write(value)) {
          await new Promise(resolve => response.once('drain', resolve));
        }
      }
    } finally {
      reader.releaseLock();
    }
  }
  return response.end();
}
