import { useEffect } from 'react';

type OptimizerMessage = { id: string; type: 'progress' | 'complete' | 'error'; percent?: number; blob?: Blob; width?: number; height?: number; message?: string };
const MAX_SOURCE_BYTES = 24 * 1024 * 1024;
const PROCESS_TIMEOUT_MS = 45_000;
const REQUEST_TIMEOUT_MS = 65_000;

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

function optimizeInWorker(file: File, onProgress: (percent: number) => void): Promise<{ blob: Blob; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./mobile-image-optimizer.worker.mjs', import.meta.url), { type: 'module' });
    const id = crypto.randomUUID();
    const timeout = window.setTimeout(() => { worker.terminate(); reject(new Error('Photo preparation timed out. Please try a smaller photo.')); }, PROCESS_TIMEOUT_MS);
    const finish = () => { window.clearTimeout(timeout); worker.terminate(); };
    worker.onmessage = (event: MessageEvent<OptimizerMessage>) => {
      const result = event.data;
      if (result.id !== id) return;
      if (result.type === 'progress') { onProgress(result.percent || 0); return; }
      finish();
      if (result.type === 'error' || !result.blob) { reject(new Error(result.message || 'Could not prepare this photo.')); return; }
      resolve({ blob: result.blob, width: result.width || 0, height: result.height || 0 });
    };
    worker.onerror = () => { finish(); reject(new Error('Background photo processing failed. Update your browser and retry.')); };
    worker.postMessage({ id, file });
  });
}

function setInputFile(input: HTMLInputElement, file: File): void {
  if (typeof DataTransfer === 'undefined') throw new Error('This browser cannot prepare a photo upload. Update Safari and retry.');
  const transfer = new DataTransfer();
  transfer.items.add(file);
  input.files = transfer.files;
}

export default function MobileImageOptimizer() {
  useEffect(() => {
    let activeInput: HTMLInputElement | null = null;
    const pendingImageUrls = new Set<string>();
    const observer = new MutationObserver(() => {
      const used = new Set(Array.from(document.querySelectorAll<HTMLImageElement>('img')).map(image => image.currentSrc || image.src).filter(src => src.startsWith('blob:')));
      for (const url of pendingImageUrls) {
        if (!used.has(url)) { URL.revokeObjectURL(url); pendingImageUrls.delete(url); }
      }
      for (const image of document.querySelectorAll<HTMLImageElement>('.du-attachment-preview img')) {
        const source = image.currentSrc || image.src;
        if (source.startsWith('blob:')) pendingImageUrls.add(source);
      }
    });
    observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] });

    const onChange = async (event: Event) => {
      const input = event.target;
      if (!(input instanceof HTMLInputElement) || input.type !== 'file' || !input.accept.includes('image')) return;
      if (input.dataset.dosOptimizedEvent === '1') { delete input.dataset.dosOptimizedEvent; return; }
      const sourceFile = input.files?.[0];
      if (!sourceFile) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (activeInput) return;
      if (!['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'].includes(sourceFile.type)) {
        const status = announce(input, 'Choose a JPEG, PNG, WebP, or HEIC photo.');
        input.value = '';
        window.setTimeout(() => status?.remove(), 5000);
        return;
      }
      if (sourceFile.size > MAX_SOURCE_BYTES) {
        const status = announce(input, 'This photo is larger than 24 MB. Choose a smaller image.');
        input.value = '';
        window.setTimeout(() => status?.remove(), 5000);
        return;
      }
      activeInput = input;
      input.dataset.dosProcessing = '1';
      const status = announce(input, 'Preparing photo in the background…');
      try {
        const { blob } = await optimizeInWorker(sourceFile, percent => {
          if (status) status.textContent = `Preparing photo in the background… ${percent}%`;
        });
        const basename = sourceFile.name.replace(/\.[^.]+$/, '') || 'dos-ai-photo';
        const optimized = new File([blob], `${basename}.jpg`, { type: 'image/jpeg', lastModified: Date.now() });
        setInputFile(input, optimized);
        input.dataset.dosOptimizedEvent = '1';
        input.dispatchEvent(new Event('change', { bubbles: true }));
        if (status) status.textContent = `Photo ready · ${(optimized.size / 1024).toFixed(0)} KB`;
        window.setTimeout(() => { if (status?.isConnected) status.remove(); }, 1800);
      } catch (error) {
        if (status) status.textContent = error instanceof Error ? error.message : 'Could not prepare this photo.';
        input.value = '';
        window.setTimeout(() => { if (status?.isConnected) status.remove(); }, 6000);
      } finally {
        delete input.dataset.dosProcessing;
        activeInput = null;
      }
    };
    const preventDoubleSubmit = (event: Event) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement) || !form.classList.contains('du-composer')) return;
      const input = form.querySelector<HTMLInputElement>('input[type="file"]');
      if (input?.dataset.dosProcessing === '1' || input?.dataset.dosImageSending === '1') {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      if (input?.files?.length && input.dataset.dosProcessing !== '1') {
        input.dataset.dosImageSending = '1';
        window.setTimeout(() => { if (input.isConnected) delete input.dataset.dosImageSending; }, REQUEST_TIMEOUT_MS + 5_000);
      }
    };
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = typeof input === 'string' || input instanceof URL ? String(input) : input.url;
      if (!url.includes('/api/chat-stream')) return originalFetch(input, init);
      const uploadInput = document.querySelector<HTMLInputElement>('.du-composer input[type="file"][data-dos-image-sending="1"]');
      const method = init?.method || (input instanceof Request ? input.method : 'GET');
      if (method.toUpperCase() !== 'POST') return originalFetch(input, init);
      const timeoutController = new AbortController();
      const externalSignal = init?.signal || (input instanceof Request ? input.signal : undefined);
      const onAbort = () => timeoutController.abort(externalSignal?.reason);
      if (externalSignal?.aborted) onAbort(); else externalSignal?.addEventListener('abort', onAbort, { once: true });
      const timer = window.setTimeout(() => timeoutController.abort(new DOMException('The chat request timed out.', 'TimeoutError')), REQUEST_TIMEOUT_MS);
      try {
        return await originalFetch(input, { ...init, signal: timeoutController.signal });
      } finally {
        window.clearTimeout(timer);
        externalSignal?.removeEventListener('abort', onAbort);
        if (uploadInput) delete uploadInput.dataset.dosImageSending;
      }
    };
    document.addEventListener('change', onChange, true);
    document.addEventListener('submit', preventDoubleSubmit, true);
    return () => {
      observer.disconnect();
      document.removeEventListener('change', onChange, true);
      document.removeEventListener('submit', preventDoubleSubmit, true);
      window.fetch = originalFetch;
      for (const url of pendingImageUrls) URL.revokeObjectURL(url);
      pendingImageUrls.clear();
    };
  }, []);
  return null;
}
