import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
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
import { AdminOnly } from './session/AdminOnly';
import { SessionProvider } from './session/SessionProvider';
import { theme } from './theme';
import { UpdatesProvider } from './updates/UpdatesProvider';
import { UsersPage } from './users/UsersPage';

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
                  <Route path="cameras/:id" element={<CameraPage />} />
                  <Route path="events" element={<EventsPage />} />
                  <Route element={<AdminOnly />}>
                    <Route path="rules" element={<RulesPage />} />
                    <Route path="cameras" element={<CamerasPage />} />
                    <Route path="users" element={<UsersPage />} />
                  </Route>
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
