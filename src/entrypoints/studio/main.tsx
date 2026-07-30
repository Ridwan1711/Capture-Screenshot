import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/assets/tailwind.css';
import { I18nProvider } from '@/ui/i18n';
import { Studio } from './Studio';

const container = document.getElementById('root');
if (!container) throw new Error('Studio root element is missing');

createRoot(container).render(
  <StrictMode>
    <I18nProvider>
      <Studio />
    </I18nProvider>
  </StrictMode>,
);
