import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import { useId, useState } from 'react';
import { errorMessage } from '../api/client';
import { TOUCH_TARGET } from '../theme';

interface ConfirmDialogProps {
  title: string;
  consequence: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => Promise<void> | void;
  onClose: () => void;
}

/**
 * Asks before something that cannot be undone; stays open and shows the error
 * if it fails. On phones it lies at the bottom, within reach of a thumb.
 */
export function ConfirmDialog({
  title,
  consequence,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleId = useId();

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
    <Dialog
      open
      fullWidth
      maxWidth="xs"
      onClose={onClose}
      aria-labelledby={titleId}
      sx={{
        '& .MuiDialog-container': {
          alignItems: { xs: 'flex-end', sm: 'center' },
        },
      }}
      slotProps={{
        paper: {
          sx: {
            m: { xs: 1.5, sm: 4 },
            mb: {
              xs: 'calc(12px + env(safe-area-inset-bottom))',
              sm: 4,
            },
            width: { xs: 'calc(100% - 24px)' },
          },
        },
      }}
    >
      <DialogTitle id={titleId} sx={{ overflowWrap: 'anywhere', pb: 1 }}>
        {title}
      </DialogTitle>
      <DialogContent>
        <DialogContentText>{consequence}</DialogContentText>
        {error && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
        )}
      </DialogContent>
      <DialogActions
        disableSpacing
        sx={{
          px: 3,
          pb: 3,
          pt: 0,
          gap: 1,
          flexDirection: { xs: 'column-reverse', sm: 'row' },
          '& > button': {
            width: { xs: '100%', sm: 'auto' },
            minHeight: TOUCH_TARGET,
          },
        }}
      >
        <Button variant="outlined" onClick={onClose}>
          {cancelLabel}
        </Button>
        <Button
          color="error"
          variant="contained"
          loading={busy}
          onClick={() => void confirm()}
        >
          {confirmLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

interface ConfirmDeleteDialogProps {
  /** What is deleted, such as `camera "Gate"`. */
  subject: string;
  consequence: string;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}

export function ConfirmDeleteDialog({
  subject,
  ...dialogProps
}: ConfirmDeleteDialogProps) {
  return (
    <ConfirmDialog
      title={`Delete ${subject}?`}
      confirmLabel="Delete"
      cancelLabel="Cancel"
      {...dialogProps}
    />
  );
}
