import Alert from '@mui/material/Alert';
import Snackbar from '@mui/material/Snackbar';
import {
  createContext,
  use,
  useCallback,
  useState,
  type ReactNode,
} from 'react';

type ShowError = (message: string) => void;

const NotifierContext = createContext<ShowError | null>(null);

/** Errors of actions that have no form of their own, such as a toggle. */
export function NotifierProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null);
  const showError = useCallback((text: string) => {
    setMessage(text);
  }, []);
  const close = () => {
    setMessage(null);
  };
  return (
    <NotifierContext value={showError}>
      {children}
      <Snackbar
        open={message !== null}
        autoHideDuration={8000}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity="error" variant="filled" onClose={close}>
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
