import FormControl from '@mui/material/FormControl';
import FormHelperText from '@mui/material/FormHelperText';
import FormLabel from '@mui/material/FormLabel';
import Slider from '@mui/material/Slider';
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
      <FormLabel id={labelId}>
        {label}: {confidenceText(value)}
      </FormLabel>
      <Slider
        value={value}
        min={0}
        max={1}
        step={0.05}
        valueLabelDisplay="auto"
        valueLabelFormat={confidenceText}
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
      />
      <FormHelperText id={helperId}>{error ?? helperText}</FormHelperText>
    </FormControl>
  );
}
