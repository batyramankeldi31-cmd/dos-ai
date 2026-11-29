import { useEffect } from 'react';

const MAX_EDGE = 1920;
const MAX_OUTPUT_BYTES = 1_350_000;
const JPEG_QUALITIES = [0.84, 0.76, 0.68, 0.6];

function announce(input: HTMLInputElement, message: string): HTMLElement | null {
  const form = input.closest('.du-composer');
  if (!form) return null;
  let status = form.querySelector<HTMLElement>('.du-image-processing-status');
  if (!status) {
    status = document.createElement('div');
    status.className = 'du-image-processing-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    form.insertBefore(status, form.firstChild);
  }
  status.textContent = message;
  status.hidden = !message;
  return status;
}

async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; cleanup: () => void }> {
  if ('createImageBitmap' in window) {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    return { source: bitmap, width: bitmap.width, height: bitmap.height, cleanup: () => bitmap.close() };
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = 'async';
    image.src = url;
    await image.decode();
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, cleanup: () => URL.revokeObjectURL(url) };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

function encode(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('The browser could not encode this photo.')), 'image/jpeg', quality);
  });
}

async function optimize(file: File): Promise<File> {
  const decoded = await decode(file);
  try {
    const scale = Math.min(1, MAX_EDGE / Math.max(decoded.width, decoded.height));
    let width = Math.max(1, Math.round(decoded.width * scale));
    let height = Math.max(1, Math.round(decoded.height * scale));
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Photo processing is unavailable in this browser.');
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    let blob: Blob | null = null;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      canvas.width = width;
      canvas.height = height;
      context.fillStyle = '#fff';
      context.fillRect(0, 0, width, height);
      context.drawImage(decoded.source, 0, 0, width, height);
      blob = await encode(canvas, JPEG_QUALITIES[Math.min(attempt, JPEG_QUALITIES.length - 1)]);
      if (blob.size <= MAX_OUTPUT_BYTES) break;
      width = Math.max(1, Math.round(width * 0.82));
      height = Math.max(1, Math.round(height * 0.82));
    }
    canvas.width = 1;
    canvas.height = 1;
    if (!blob || blob.size > 2_000_000) throw new Error('Photo remains too large after compression. Choose a smaller image.');
    const name = file.name.replace(/\.[^.]+$/, '') || 'dos-ai-photo';
    return new File([blob], `${name}.jpg`, { type: 'image/jpeg', lastModified: Date.now() });
  } finally {
    decoded.cleanup();
  }
}

export default function MobileImageOptimizer() {
  useEffect(() => {
    let processing = false;
    const onChange = async (event: Event) => {
      const input = event.target;
      if (!(input instanceof HTMLInputElement) || input.type !== 'file' || !input.accept.includes('image')) return;
      if (input.dataset.dosOptimizedEvent === '1') {
        delete input.dataset.dosOptimizedEvent;
        return;
      }
      const sourceFile = input.files?.[0];
      if (!sourceFile) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (processing) return;
      processing = true;
      input.dataset.dosProcessing = '1';
      const status = announce(input, 'Preparing photo for upload…');
      try {
        const file = await optimize(sourceFile);
        const transfer = new DataTransfer();
        transfer.items.add(file);
        input.files = transfer.files;
        input.dataset.dosOptimizedEvent = '1';
        input.dispatchEvent(new Event('change', { bubbles: true }));
        if (status) status.textContent = `Photo ready · ${(file.size / 1024).toFixed(0)} KB`;
        window.setTimeout(() => { if (status?.isConnected) status.remove(); }, 1800);
      } catch (error) {
        if (status) status.textContent = error instanceof Error ? error.message : 'Could not prepare this photo.';
        input.value = '';
        window.setTimeout(() => { if (status?.isConnected) status.remove(); }, 5000);
      } finally {
        delete input.dataset.dosProcessing;
        processing = false;
      }
    };
    const blockDoubleSend = (event: Event) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement) || !form.classList.contains('du-composer')) return;
      if (form.querySelector<HTMLInputElement>('input[type="file"]')?.dataset.dosProcessing === '1') {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    document.addEventListener('change', onChange, true);
    document.addEventListener('submit', blockDoubleSend, true);
    return () => {
      document.removeEventListener('change', onChange, true);
      document.removeEventListener('submit', blockDoubleSend, true);
    };
  }, []);
  return null;
}
