import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/assets/tailwind.css';
import { I18nProvider } from '@/ui/i18n';
import { Options } from './Options';

const container = document.getElementById('root');
if (!container) throw new Error('Options root element is missing');

createRoot(container).render(
  <StrictMode>
    <I18nProvider>
      <Options />
    </I18nProvider>
  </StrictMode>,
);
