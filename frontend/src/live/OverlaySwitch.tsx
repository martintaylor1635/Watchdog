import FormControlLabel from '@mui/material/FormControlLabel';
import Switch from '@mui/material/Switch';

interface OverlaySwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function OverlaySwitch({ checked, onChange }: OverlaySwitchProps) {
  return (
    <FormControlLabel
      label="Overlays"
      labelPlacement="start"
      control={
        <Switch
          size="small"
          checked={checked}
          onChange={(event) => {
            onChange(event.target.checked);
          }}
        />
      }
    />
  );
}
