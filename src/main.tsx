import React from 'react';
import ReactDOM from 'react-dom/client';
import DosAIUpgrade from './DosAIUpgrade';
import './styles.css';

// DOS AI 2.0 is the production application entry point. The legacy App remains
// available in src/App.tsx and is retained for compatibility with its APIs/data.
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <DosAIUpgrade />
  </React.StrictMode>,
);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then(() => console.log('DOS AI Service Worker ready'))
      .catch(error => console.error('Service Worker error:', error));
  });
}
