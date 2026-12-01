import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './curio/curio.css';
import CurioApp from './curio/App.jsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CurioApp isStandalone />
  </StrictMode>
);
