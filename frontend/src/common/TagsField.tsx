import Autocomplete from '@mui/material/Autocomplete';
import TextField from '@mui/material/TextField';

interface TagsFieldProps {
  label: string;
  value: string[];
  onChange: (value: string[]) => void;
  options: string[];
  /** Allow values that are not in `options`. */
  freeSolo: boolean;
  helperText: string;
  error?: string | undefined;
  optionLabel?: (option: string) => string;
  loading?: boolean;
}

/** Several values as chips, picked from suggestions or typed. */
export function TagsField({
  label,
  value,
  onChange,
  options,
  freeSolo,
  helperText,
  error,
  optionLabel = (option) => option,
  loading = false,
}: TagsFieldProps) {
  return (
    <Autocomplete
      multiple
      freeSolo={freeSolo}
      // Typed text becomes a value on blur too, so Save does not lose it.
      autoSelect={freeSolo}
      filterSelectedOptions
      options={options}
      value={value}
      loading={loading}
      getOptionLabel={optionLabel}
      onChange={(_, next) => {
        onChange(next.map((item) => item.trim()).filter(Boolean));
      }}
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          error={Boolean(error)}
          helperText={error ?? helperText}
        />
      )}
    />
  );
}
