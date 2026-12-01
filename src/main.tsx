import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import UnifiedPortal from './UnifiedPortal';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <UnifiedPortal />
  </StrictMode>
);
