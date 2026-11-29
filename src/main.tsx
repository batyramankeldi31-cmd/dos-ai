import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import DosAIUpgrade from './DosAIUpgrade';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <><App /><DosAIUpgrade /></>
  </React.StrictMode>,
);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then(() => console.log('DOS AI Service Worker ready'))
      .catch((error) => console.error('Service Worker error:', error));
  });
}
