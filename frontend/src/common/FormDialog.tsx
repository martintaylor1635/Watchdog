import CloseIcon from '@mui/icons-material/Close';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { LANDSCAPE_PHONE, TOUCH_TARGET } from '../theme';
import { ConfirmDialog } from './ConfirmDialog';
import { useVisibleArea } from './useVisibleArea';

interface FormDialogProps {
  title: string;
  error: string | null;
  busy: boolean;
  /** Whether closing would lose input, so that it asks first. */
  changed: boolean;
  onSubmit: () => void;
  onClose: () => void;
  children: ReactNode;
}

/** A form in a dialog that fills the screen on phones. */
export function FormDialog({
  title,
  error,
  busy,
  changed,
  onSubmit,
  onClose,
  children,
}: FormDialogProps) {
  const theme = useTheme();
  const upright = useMediaQuery(theme.breakpoints.down('sm'));
  // Too low for a bar at the bottom as well, so Save moves to the top.
  const sideways = useMediaQuery(LANDSCAPE_PHONE);
  const fullScreen = upright || sideways;
  const visibleArea = useVisibleArea();
  const [askingToDiscard, setAskingToDiscard] = useState(false);
  const formRef = useErrorInView(error, busy);
  const titleId = useId();

  const requestClose = () => {
    if (changed) setAskingToDiscard(true);
    else onClose();
  };
  const saveButton = (
    <Button
      type="submit"
      variant="contained"
      loading={busy}
      sx={{ minHeight: TOUCH_TARGET, minWidth: 88, flex: upright ? 1 : 'none' }}
    >
      Save
    </Button>
  );

  return (
    <Dialog
      open
      fullWidth
      maxWidth="sm"
      fullScreen={fullScreen}
      onClose={requestClose}
      aria-labelledby={titleId}
      sx={{
        '& .MuiDialog-container': {
          alignItems: fullScreen ? 'flex-start' : 'center',
        },
      }}
      slotProps={{
        paper: fullScreen
          ? { style: { height: visibleArea.height, top: visibleArea.top } }
          : {},
      }}
    >
      <Box
        ref={formRef}
        component="form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
        sx={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}
      >
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            flexShrink: 0,
            pt: fullScreen ? 'env(safe-area-inset-top)' : 0,
            pl: fullScreen ? 'calc(8px + env(safe-area-inset-left))' : 3,
            pr: 'calc(16px + env(safe-area-inset-right))',
            minHeight: fullScreen
              ? 'calc(56px + env(safe-area-inset-top))'
              : 68,
            borderBottom: 1,
            borderColor: 'divider',
          }}
        >
          {fullScreen && (
            <IconButton aria-label="Cancel" onClick={requestClose}>
              <CloseIcon />
            </IconButton>
          )}
          <Typography
            id={titleId}
            component="h2"
            variant="h1"
            noWrap
            sx={{ flex: 1, fontSize: '1.125rem' }}
          >
            {title}
          </Typography>
          {sideways && saveButton}
        </Box>
        <DialogContent
          sx={{
            pl: { xs: 'calc(16px + env(safe-area-inset-left))', sm: 3 },
            pr: { xs: 'calc(16px + env(safe-area-inset-right))', sm: 3 },
            // Otherwise the padding is taken away under a title.
            '&&': { pt: 2.5 },
            pb: 3,
            overscrollBehavior: 'contain',
          }}
        >
          {error && (
            <Alert severity="error" role="alert" tabIndex={-1} sx={{ mb: 2.5 }}>
              {error}
            </Alert>
          )}
          {children}
        </DialogContent>
        {!sideways && (
          <Box
            sx={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: 1,
              flexShrink: 0,
              px: { xs: 2, sm: 3 },
              py: 1.5,
              pb: fullScreen ? 'calc(12px + env(safe-area-inset-bottom))' : 1.5,
              borderTop: 1,
              borderColor: 'divider',
            }}
          >
            {!fullScreen && (
              <Button
                variant="outlined"
                onClick={requestClose}
                sx={{ minHeight: TOUCH_TARGET }}
              >
                Cancel
              </Button>
            )}
            {saveButton}
          </Box>
        )}
      </Box>
      {askingToDiscard && (
        <ConfirmDialog
          title="Discard your changes?"
          consequence="What you entered has not been saved."
          confirmLabel="Discard"
          cancelLabel="Keep editing"
          onConfirm={onClose}
          onClose={() => {
            setAskingToDiscard(false);
          }}
        />
      )}
    </Dialog>
  );
}

/** After a failed save, moves to the first field to correct or the message. */
function useErrorInView(error: string | null, busy: boolean) {
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (busy || !error) return;
    const form = formRef.current;
    const target =
      form?.querySelector<HTMLElement>('[aria-invalid="true"]') ??
      form?.querySelector<HTMLElement>('[role="alert"]');
    target?.focus();
  }, [error, busy]);
  return formRef;
}
