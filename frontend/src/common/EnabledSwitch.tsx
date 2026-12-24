import Switch from '@mui/material/Switch';
import { useState } from 'react';
import { errorMessage } from '../api/client';
import { TOUCH_TARGET } from '../theme';
import { useShowError } from './Notifier';

interface EnabledSwitchProps {
  /** Names what is switched. */
  name: string;
  enabled: boolean;
  save: (enabled: boolean) => Promise<unknown>;
  /** Called once saving succeeded or failed, to load the current state. */
  onSettled: () => void;
}

/** Switches something on or off at once, without opening its form. */
export function EnabledSwitch({
  name,
  enabled,
  save,
  onSettled,
}: EnabledSwitchProps) {
  const showError = useShowError();
  // Moves with the finger; `enabled` follows when the list has loaded again.
  const [shown, setShown] = useState(enabled);
  const [lastEnabled, setLastEnabled] = useState(enabled);
  if (enabled !== lastEnabled) {
    setLastEnabled(enabled);
    setShown(enabled);
  }

  const change = async (next: boolean) => {
    setShown(next);
    try {
      await save(next);
    } catch (failure) {
      setShown(enabled);
      showError(
        `Could not switch “${name}” ${next ? 'on' : 'off'}: ${errorMessage(failure)}`,
      );
    }
    onSettled();
  };

  return (
    <Switch
      checked={shown}
      onChange={(event) => void change(event.target.checked)}
      slotProps={{ input: { 'aria-label': `${name} enabled` } }}
      sx={{
        mx: 0,
        // The switch is lower than a finger; its input is what gets pressed.
        overflow: 'visible',
        '& .MuiSwitch-input': {
          height: TOUCH_TARGET,
          top: `calc((100% - ${TOUCH_TARGET}px) / 2)`,
        },
      }}
    />
  );
}
