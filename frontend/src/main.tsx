import '@fontsource/roboto/400.css';
import '@fontsource/roboto/500.css';
import '@fontsource/roboto/700.css';
import '@fontsource/roboto-mono/400.css';
import '@fontsource/roboto-mono/700.css';
import CssBaseline from '@mui/material/CssBaseline';
import { ThemeProvider } from '@mui/material/styles';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import { AppShell } from './AppShell';
import { CamerasPage } from './cameras/CamerasPage';
import { NotifierProvider } from './common/Notifier';
import { EventsPage } from './events/EventsPage';
import { CameraPage } from './live/CameraPage';
import { LivePage } from './live/LivePage';
import { RulesPage } from './rules/RulesPage';
import { SessionProvider } from './session/SessionProvider';
import { theme } from './theme';
import { UpdatesProvider } from './updates/UpdatesProvider';

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root element.');

createRoot(root).render(
  <StrictMode>
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <NotifierProvider>
        <SessionProvider>
          <UpdatesProvider>
            <BrowserRouter>
              <Routes>
                <Route element={<AppShell />}>
                  <Route index element={<LivePage />} />
                  <Route path="cameras" element={<CamerasPage />} />
                  <Route path="cameras/:id" element={<CameraPage />} />
                  <Route path="events" element={<EventsPage />} />
                  <Route path="rules" element={<RulesPage />} />
                  <Route path="*" element={<LivePage />} />
                </Route>
              </Routes>
            </BrowserRouter>
          </UpdatesProvider>
        </SessionProvider>
      </NotifierProvider>
    </ThemeProvider>
  </StrictMode>,
);
