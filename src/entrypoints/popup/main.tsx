import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/assets/tailwind.css';
import { I18nProvider } from '@/ui/i18n';
import { Popup } from './Popup';

const container = document.getElementById('root');
if (!container) throw new Error('Popup root element is missing');

createRoot(container).render(
  <StrictMode>
    <I18nProvider>
      <Popup />
    </I18nProvider>
  </StrictMode>,
);
