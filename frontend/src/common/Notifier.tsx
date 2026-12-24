import Alert from '@mui/material/Alert';
import Snackbar from '@mui/material/Snackbar';
import {
  createContext,
  use,
  useCallback,
  useState,
  type ReactNode,
} from 'react';
import { WITH_SIDE_NAV } from '../theme';

type ShowError = (message: string) => void;

const NotifierContext = createContext<ShowError | null>(null);

/** Errors of actions that have no form of their own, such as a toggle. */
export function NotifierProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  // Kept after closing, so that the text stays while the notice fades out.
  const [message, setMessage] = useState('');
  const showError = useCallback((text: string) => {
    setMessage(text);
    setOpen(true);
  }, []);
  const close = () => {
    setOpen(false);
  };
  return (
    <NotifierContext value={showError}>
      {children}
      <Snackbar
        // Gives every message its full time on the screen.
        key={message}
        open={open}
        autoHideDuration={8000}
        onClose={(_, reason) => {
          // The next tap may come before the message has been read.
          if (reason !== 'clickaway') close();
        }}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
        sx={{
          // Below the page header, which stays at the top on phones.
          '&&': { top: 'calc(64px + env(safe-area-inset-top))' },
          [WITH_SIDE_NAV]: {
            '&&': { top: 'calc(16px + env(safe-area-inset-top))' },
          },
        }}
      >
        <Alert
          severity="error"
          onClose={close}
          sx={{
            width: '100%',
            maxWidth: 560,
            alignItems: 'center',
            bgcolor: 'background.paper',
            color: 'text.primary',
            border: 1,
            borderColor: 'divider',
            boxShadow: 6,
            overflowWrap: 'anywhere',
            '& .MuiAlert-action': { p: 0, mr: 0 },
          }}
        >
          {message}
        </Alert>
      </Snackbar>
    </NotifierContext>
  );
}

export function useShowError(): ShowError {
  const showError = use(NotifierContext);
  if (!showError) throw new Error('useShowError needs a NotifierProvider.');
  return showError;
}
