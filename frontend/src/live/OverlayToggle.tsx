import LayersClearOutlinedIcon from '@mui/icons-material/LayersClearOutlined';
import LayersOutlinedIcon from '@mui/icons-material/LayersOutlined';
import { PictureButton } from '../common/PictureButton';

interface OverlayToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
}

/** Shows or hides what is drawn over the pictures. */
export function OverlayToggle({ checked, onChange }: OverlayToggleProps) {
  return (
    <PictureButton
      label="Detection boxes"
      pressed={checked}
      onClick={() => {
        onChange(!checked);
      }}
    >
      {checked ? <LayersOutlinedIcon /> : <LayersClearOutlinedIcon />}
    </PictureButton>
  );
}
