import React from 'react';
import ReactDOM from 'react-dom/client';
import DosAIUpgrade from './DosAIUpgrade';
import MobileImageOptimizer from './MobileImageOptimizer';
import './styles.css';
import './mobile-image-performance.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <>
      <DosAIUpgrade />
      <MobileImageOptimizer />
    </>
  </React.StrictMode>,
);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then(() => console.log('DOS AI Service Worker ready'))
      .catch(error => console.error('Service Worker error:', error));
  });
}
