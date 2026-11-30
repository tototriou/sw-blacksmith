import React from 'react';
import ReactDOM from 'react-dom/client';
import '../../src/index.css';
import Atelier from './Atelier';

// Le thème choisi dans l'app, relu tel quel : l'atelier ne le règle pas.
try {
  const theme = localStorage.getItem('swblacksmith-theme-v1');
  if (theme === 'light' || theme === 'dark') document.documentElement.setAttribute('data-theme', theme);
} catch {
  /* stockage indisponible : le thème du système */
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Atelier />
  </React.StrictMode>
);
