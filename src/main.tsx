import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { ErrorScreen } from './components/ErrorScreen';
import { tidyFiles } from './db/attachments';
import { seed } from './db/seed';
import { DataProvider } from './state/data';
import './styles.css';

registerSW({ immediate: true });
// Ask the browser not to evict our data when disk space is low.
void navigator.storage?.persist?.();
void seed();
void tidyFiles();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorScreen>
      <DataProvider>
        <App />
      </DataProvider>
    </ErrorScreen>
  </StrictMode>,
);
