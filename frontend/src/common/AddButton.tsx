import AddIcon from '@mui/icons-material/Add';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import { TOUCH_TARGET } from '../theme';

interface AddButtonProps {
  verb: string;
  /** What is added, such as "camera". */
  noun: string;
  /** Shows only the verb on phones, for next to a title that says the rest. */
  shortOnPhones?: boolean;
  onClick: () => void;
}

export function AddButton({
  verb,
  noun,
  shortOnPhones = false,
  onClick,
}: AddButtonProps) {
  return (
    <Button
      variant="contained"
      startIcon={<AddIcon />}
      aria-label={`${verb} ${noun}`}
      onClick={onClick}
      sx={{ whiteSpace: 'pre', flexShrink: 0, minHeight: TOUCH_TARGET }}
    >
      {verb}
      <Box
        component="span"
        sx={{
          display: { xs: shortOnPhones ? 'none' : 'inline', sm: 'inline' },
        }}
      >
        {` ${noun}`}
      </Box>
    </Button>
  );
}
