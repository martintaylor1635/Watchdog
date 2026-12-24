import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import { useId } from 'react';
import { labelAboveField } from './fieldLayout';

interface Option {
  value: string;
  label: string;
}

interface FormSelectProps {
  label: string;
  value: string;
  options: readonly Option[];
  onChange: (value: string) => void;
  helperText: string;
  error?: string | undefined;
  disabled?: boolean;
}

/** A picker for one of a few values, in the style of the text fields. */
export function FormSelect({
  options,
  onChange,
  helperText,
  error,
  ...fieldProps
}: FormSelectProps) {
  const id = useId();
  return (
    <TextField
      {...fieldProps}
      id={id}
      select
      fullWidth
      size="small"
      onChange={(event) => {
        onChange(event.target.value);
      }}
      error={Boolean(error)}
      helperText={error ?? helperText}
      sx={{ ...labelAboveField, '& .MuiInputBase-root': { minHeight: 44 } }}
      slotProps={{ select: { displayEmpty: true } }}
    >
      {options.map((option) => (
        <MenuItem key={option.value} value={option.value}>
          {option.label}
        </MenuItem>
      ))}
    </TextField>
  );
}
