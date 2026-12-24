import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import Switch from '@mui/material/Switch';

interface ToggleProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string | undefined;
}

export function Toggle({ label, checked, onChange, error }: ToggleProps) {
  return (
    <div>
      <FormControlLabel
        label={label}
        control={
          <Switch
            checked={checked}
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
