const MAX_EDGE = 1600;
const MAX_BYTES = 700_000;
const QUALITIES = [0.82, 0.74, 0.66, 0.58];

self.onmessage = async event => {
  const { id, file } = event.data || {};
  if (!id || !(file instanceof Blob)) return;
  let bitmap;
  let canvas;
  try {
    if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas !== 'function') {
      throw new Error('This browser does not support background photo optimization. Update Safari or choose a smaller photo.');
    }
    const sourceBitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, MAX_EDGE / Math.max(sourceBitmap.width, sourceBitmap.height));
    const width = Math.max(1, Math.round(sourceBitmap.width * scale));
    const height = Math.max(1, Math.round(sourceBitmap.height * scale));
    // Ask the browser decoder to downsample before allocating the output surface.
    bitmap = (width !== sourceBitmap.width || height !== sourceBitmap.height)
      ? await createImageBitmap(sourceBitmap, { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' })
      : sourceBitmap;
    if (bitmap !== sourceBitmap) sourceBitmap.close();
    canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Background photo processing is unavailable in this browser.');
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    let output;
    let currentWidth = width;
    let currentHeight = height;
    for (let attempt = 0; attempt < 7; attempt += 1) {
      canvas.width = currentWidth;
      canvas.height = currentHeight;
      context.fillStyle = '#fff';
      context.fillRect(0, 0, currentWidth, currentHeight);
      context.drawImage(bitmap, 0, 0, currentWidth, currentHeight);
      const quality = QUALITIES[Math.min(attempt, QUALITIES.length - 1)];
      output = await canvas.convertToBlob({ type: 'image/jpeg', quality });
      self.postMessage({ id, type: 'progress', percent: Math.min(95, 30 + attempt * 10) });
      if (output.size <= MAX_BYTES) break;
      currentWidth = Math.max(1, Math.round(currentWidth * 0.86));
      currentHeight = Math.max(1, Math.round(currentHeight * 0.86));
    }
    if (!output || output.size > 900_000) throw new Error('Photo could not be reduced enough. Please choose a smaller image.');
    self.postMessage({ id, type: 'complete', blob: output, width: canvas.width, height: canvas.height });
  } catch (error) {
    self.postMessage({ id, type: 'error', message: error instanceof Error ? error.message : 'Could not optimize photo.' });
  } finally {
    bitmap?.close();
    if (canvas) { canvas.width = 1; canvas.height = 1; }
  }
};
