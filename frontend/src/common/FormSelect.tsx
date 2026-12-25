import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import { useId } from 'react';
import { labelAboveField } from './fieldLayout';

interface Option<Value> {
  value: Value;
  label: string;
}

interface FormSelectProps<Value> {
  label: string;
  value: Value;
  options: readonly Option<Value>[];
  onChange: (value: Value) => void;
  helperText: string;
  error?: string | undefined;
  disabled?: boolean;
}

/** A picker for one of a few values, in the style of the text fields. */
export function FormSelect<Value extends string>({
  options,
  onChange,
  helperText,
  error,
  ...fieldProps
}: FormSelectProps<Value>) {
  const id = useId();
  return (
    <TextField
      {...fieldProps}
      id={id}
      select
      fullWidth
      size="small"
      onChange={(event) => {
        // The menu offers nothing but the values of `options`.
        onChange(event.target.value as Value);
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
