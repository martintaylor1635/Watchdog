import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useId, useState } from 'react';
import { FormTextField } from '../common/FormTextField';
import { TOUCH_TARGET } from '../theme';
import { addressInputProps, type AddressFieldProps } from './addressField';
import { CaptureFields } from './CaptureFields';
import { connectionKind, type ConnectionKind } from './cameraAddress';
import { OnvifFields } from './OnvifFields';

const kinds: { kind: ConnectionKind; label: string }[] = [
  { kind: 'onvif', label: 'ONVIF' },
  { kind: 'rtsp', label: 'RTSP' },
  { kind: 'capture', label: 'Capture card' },
];

const explanations: Record<ConnectionKind, string> = {
  onvif:
    'For most network cameras, and for recorders and encoders with analogue cameras.',
  rtsp: 'For any device whose stream address you know.',
  capture:
    'For analogue cameras wired to a video capture card or USB adapter in the machine that runs Watchdog.',
};

interface ConnectionFieldsProps extends AddressFieldProps {
  /** Tells that a new camera is reached in another way. */
  onKindChange: (kind: ConnectionKind) => void;
}

/** Asks how to reach a new camera. */
export function ConnectionFields({
  onKindChange,
  ...address
}: ConnectionFieldsProps) {
  const [kind, setKind] = useState<ConnectionKind>('onvif');
  const labelId = useId();

  const choose = (next: ConnectionKind | null) => {
    // Pressing the chosen button again gives null.
    if (!next) return;
    setKind(next);
    address.onChange('');
    onKindChange(next);
  };

  return (
    <>
      <div>
        <Typography id={labelId} variant="subtitle2" sx={{ mb: 0.75 }}>
          Connect through
        </Typography>
        <ToggleButtonGroup
          exclusive
          fullWidth
          value={kind}
          aria-labelledby={labelId}
          onChange={(_, next: ConnectionKind | null) => {
            choose(next);
          }}
        >
          {kinds.map((option) => (
            <ToggleButton
              key={option.kind}
              value={option.kind}
              sx={{ minHeight: TOUCH_TARGET, textTransform: 'none' }}
            >
              {option.label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <Typography variant="body2" color="textSecondary" sx={{ mt: 0.75 }}>
          {explanations[kind]}
        </Typography>
      </div>
      <Stack key={kind} spacing={2.5}>
        {kind === 'onvif' && <OnvifFields {...address} />}
        {kind === 'rtsp' && (
          <UrlField
            {...address}
            label="RTSP URL"
            helperText="For example rtsp://user:password@192.168.1.20:554/stream1"
          />
        )}
        {kind === 'capture' && <CaptureFields {...address} />}
      </Stack>
    </>
  );
}

/** Changes the address of a camera that exists already. */
export function StoredConnectionFields(address: AddressFieldProps) {
  const [kind] = useState(() => connectionKind(address.value));
  if (kind === 'capture') return <CaptureFields {...address} />;
  return (
    <UrlField
      {...address}
      label={kind === 'onvif' ? 'ONVIF address' : 'RTSP URL'}
      helperText="The saved password shows as ***. Leave the address unchanged to keep it, or enter the whole address with the password."
    />
  );
}

function UrlField(
  props: AddressFieldProps & { label: string; helperText: string },
) {
  return (
    <FormTextField
      {...props}
      required
      slotProps={{ htmlInput: addressInputProps }}
    />
  );
}
