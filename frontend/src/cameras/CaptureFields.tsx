import Alert from '@mui/material/Alert';
import { api } from '../api/client';
import { FormSelect } from '../common/FormSelect';
import { useResource } from '../common/useResource';
import type { AddressFieldProps } from './addressField';
import {
  captureSettings,
  captureUrl,
  type CaptureSettings,
} from './cameraAddress';

const standards = [
  { value: '', label: 'As the card is set' },
  { value: 'pal', label: 'PAL (Europe and most of the world)' },
  { value: 'ntsc', label: 'NTSC (North America, Japan)' },
];
const inputs = [
  { value: '', label: 'As the card is set' },
  ...Array.from({ length: 8 }, (_, number) => ({
    value: String(number),
    label: String(number),
  })),
];

/** Picks a capture card and the signal on it. */
export function CaptureFields({ value, onChange, error }: AddressFieldProps) {
  const cards = useResource(api.listCaptureDevices);
  const settings = captureSettings(value);
  const change = (changes: Partial<CaptureSettings>) => {
    onChange(captureUrl({ ...settings, ...changes }));
  };

  const options = (cards.data ?? []).map((card) => {
    const { device } = captureSettings(card.url);
    return { value: device, label: `${card.name} (${device})` };
  });
  // A stored card may be unplugged at the moment.
  if (!options.some((option) => option.value === settings.device)) {
    options.unshift({
      value: settings.device,
      label: settings.device || 'Choose a card',
    });
  }

  return (
    <>
      {cards.error && <Alert severity="error">{cards.error}</Alert>}
      {cards.data?.length === 0 && (
        <Alert severity="info">
          Watchdog finds no capture card. Plug it into the machine that runs
          Watchdog; in Docker, also pass it on to the container.
        </Alert>
      )}
      <FormSelect
        label="Capture card"
        value={settings.device}
        options={options}
        onChange={(device) => {
          change({ device });
        }}
        error={error}
        helperText="A card with several cameras is listed once for each."
      />
      <FormSelect
        label="Television standard"
        value={settings.standard}
        options={standards}
        disabled={!settings.device}
        onChange={(standard) => {
          change({ standard });
        }}
        helperText="A wrong one gives a rolling, torn or grey picture."
      />
      <FormSelect
        label="Input"
        value={settings.input}
        options={
          inputs.some((option) => option.value === settings.input)
            ? inputs
            : [...inputs, { value: settings.input, label: settings.input }]
        }
        disabled={!settings.device}
        onChange={(input) => {
          change({ input });
        }}
        helperText="The connector on the card, counted from 0. Composite is usually 0."
      />
    </>
  );
}
