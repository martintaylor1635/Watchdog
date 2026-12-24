import FormControl from '@mui/material/FormControl';
import FormHelperText from '@mui/material/FormHelperText';
import FormLabel from '@mui/material/FormLabel';
import Slider from '@mui/material/Slider';
import Typography from '@mui/material/Typography';
import { useId } from 'react';
import { confidenceText } from './detectionDisplay';

interface ConfidenceFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  helperText: string;
  error?: string | undefined;
}

export function ConfidenceField({
  label,
  value,
  onChange,
  helperText,
  error,
}: ConfidenceFieldProps) {
  const labelId = useId();
  const helperId = useId();
  return (
    <FormControl error={Boolean(error)}>
      <FormLabel
        id={labelId}
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          typography: 'subtitle2',
          color: 'text.primary',
          '&.Mui-focused': { color: 'text.primary' },
        }}
      >
        {label}
        <Typography component="span" variant="subtitle2">
          {confidenceText(value)}
        </Typography>
      </FormLabel>
      <Slider
        value={value}
        min={0}
        max={1}
        step={0.05}
        getAriaValueText={confidenceText}
        onChange={(_, next) => {
          onChange(next);
        }}
        slotProps={{
          input: {
            'aria-labelledby': labelId,
            'aria-describedby': helperId,
          },
        }}
        // Half a thumb of room, so that it stays within the form at 0 and 100%.
        sx={{ width: 'auto', mx: 1.25 }}
      />
      <FormHelperText id={helperId} sx={{ mx: 0, typography: 'body2' }}>
        {error ?? helperText}
      </FormHelperText>
    </FormControl>
  );
}
