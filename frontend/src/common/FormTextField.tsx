import TextField, { type TextFieldProps } from '@mui/material/TextField';

interface FormTextFieldProps extends Pick<
  TextFieldProps,
  'type' | 'required' | 'autoFocus' | 'slotProps'
> {
  label: string;
  value: string;
  onChange: (value: string) => void;
  helperText: string;
  error?: string | undefined;
}

/** A text input whose hint gives way to the error, if there is one. */
export function FormTextField({
  onChange,
  helperText,
  error,
  ...inputProps
}: FormTextFieldProps) {
  return (
    <TextField
      {...inputProps}
      onChange={(event) => {
        onChange(event.target.value);
      }}
      error={Boolean(error)}
      helperText={error ?? helperText}
    />
  );
}
