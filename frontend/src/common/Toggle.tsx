import Box from '@mui/material/Box';
import FormHelperText from '@mui/material/FormHelperText';
import Switch from '@mui/material/Switch';
import Typography from '@mui/material/Typography';
import { useId } from 'react';
import { TOUCH_TARGET } from '../theme';

interface ToggleProps {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  helperText: string;
  error?: string | undefined;
}

/** A switch at the end of a row that can be pressed anywhere. */
export function Toggle({
  label,
  value,
  onChange,
  helperText,
  error,
}: ToggleProps) {
  const labelId = useId();
  const helperId = useId();
  return (
    <Box
      component="label"
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 2,
        minHeight: TOUCH_TARGET,
        cursor: 'pointer',
      }}
    >
      <span>
        <Typography id={labelId} component="span" variant="subtitle2">
          {label}
        </Typography>
        <FormHelperText
          id={helperId}
          component="span"
          error={Boolean(error)}
          sx={{ display: 'block', typography: 'body2' }}
        >
          {error ?? helperText}
        </FormHelperText>
      </span>
      <Switch
        checked={value}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
        slotProps={{
          input: { 'aria-labelledby': labelId, 'aria-describedby': helperId },
        }}
        sx={{ flexShrink: 0, mr: 0 }}
      />
    </Box>
  );
}
