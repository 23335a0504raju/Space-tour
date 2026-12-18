import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/base.css';
import { App } from './App.tsx';

const root = document.getElementById('root');
if (!root) throw new Error('Journey: #root missing');

// ?scrolllog: record the wheel and every frame for 20 s (src/tools/scrollLog.ts), loaded only then
if (window.location.search.includes('scrolllog'))
  void import('../tools/scrollLog.ts').then((m) => m.startScrollLog());

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
