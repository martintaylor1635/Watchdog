import Autocomplete from '@mui/material/Autocomplete';
import TextField from '@mui/material/TextField';
import { TOUCH_TARGET } from '../theme';
import { formFieldStyle } from './formFieldStyle';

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
  /** What no values mean; shown while there are none. */
  placeholder?: string;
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
  placeholder = '',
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
        const values = next.map((item) => item.trim()).filter(Boolean);
        // Autocomplete compares before trimming, so it misses "car" and "car ".
        onChange([...new Set(values)]);
      }}
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          placeholder={value.length ? '' : placeholder}
          error={Boolean(error)}
          helperText={error ?? helperText}
          slotProps={{
            ...params.slotProps,
            // The placeholder is hidden while the label could lie over it.
            inputLabel: { ...params.slotProps.inputLabel, shrink: true },
          }}
        />
      )}
      sx={{
        ...formFieldStyle,
        '& .MuiOutlinedInput-root': { py: 0.5 },
        '& .MuiAutocomplete-tag': { height: 34, maxWidth: '100%' },
        // Large enough to hit with a finger without a larger icon.
        '& .MuiChip-deleteIcon': {
          width: 34,
          height: 34,
          p: '8px',
          m: 0,
          ml: -1,
        },
      }}
      slotProps={{
        listbox: {
          sx: { '& .MuiAutocomplete-option': { minHeight: TOUCH_TARGET } },
        },
      }}
    />
  );
}
