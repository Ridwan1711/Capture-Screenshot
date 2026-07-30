import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/assets/tailwind.css';
import { I18nProvider } from '@/ui/i18n';
import { Editor } from './Editor';

const container = document.getElementById('root');
if (!container) throw new Error('Editor root element is missing');

createRoot(container).render(
  <StrictMode>
    <I18nProvider>
      <Editor />
    </I18nProvider>
  </StrictMode>,
);
