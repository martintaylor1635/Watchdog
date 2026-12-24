import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import Switch from '@mui/material/Switch';

interface ToggleProps {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  error?: string | undefined;
}

export function Toggle({ label, value, onChange, error }: ToggleProps) {
  return (
    <div>
      <FormControlLabel
        label={label}
        control={
          <Switch
            checked={value}
            onChange={(event) => {
              onChange(event.target.checked);
            }}
          />
        }
      />
      {error && <FormHelperText error>{error}</FormHelperText>}
    </div>
  );
}
