import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './theme/tokens.css';
import './theme/global.css';
import App from './App';

// Set initial theme before React renders to avoid flash
const stored = localStorage.getItem('nodoplex-theme');
const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
document.documentElement.setAttribute(
  'data-theme',
  stored === 'light' || stored === 'dark' ? stored : prefersDark ? 'dark' : 'light',
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
