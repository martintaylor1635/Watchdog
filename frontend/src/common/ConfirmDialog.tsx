import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import { useState } from 'react';
import { errorMessage } from '../api/client';

interface ConfirmDeleteDialogProps {
  /** What is deleted, such as `camera "Gate"`. */
  subject: string;
  consequence: string;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}

/** Asks before deleting; stays open and shows the error if deleting fails. */
export function ConfirmDeleteDialog({
  subject,
  consequence,
  onConfirm,
  onClose,
}: ConfirmDeleteDialogProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={onClose} aria-labelledby="confirm-delete-title">
      <DialogTitle id="confirm-delete-title">Delete {subject}?</DialogTitle>
      <DialogContent>
        <DialogContentText>{consequence}</DialogContentText>
        {error && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          color="error"
          variant="contained"
          disabled={busy}
          onClick={() => void confirm()}
        >
          Delete
        </Button>
      </DialogActions>
    </Dialog>
  );
}
