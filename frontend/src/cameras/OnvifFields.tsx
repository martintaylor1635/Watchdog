import SearchIcon from '@mui/icons-material/Search';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useState } from 'react';
import { api } from '../api/client';
import type { FoundDevice, OnvifDevice, OnvifStream } from '../api/types';
import { FormSelect } from '../common/FormSelect';
import { FormTextField } from '../common/FormTextField';
import { useRequest } from '../common/useRequest';
import { TOUCH_TARGET } from '../theme';
import { addressInputProps, type AddressFieldProps } from './addressField';
import {
  onvifAddressProblem,
  onvifUrl,
  onvifUserProblem,
  shortAddress,
  type OnvifLogin,
} from './cameraAddress';

/** Finds an ONVIF device and picks one of its streams. */
export function OnvifFields({ onChange, error }: AddressFieldProps) {
  const [login, setLogin] = useState<OnvifLogin>({
    address: '',
    username: '',
    password: '',
  });
  const [profile, setProfile] = useState<string>();
  const streams = useRequest<{ url: string; device: OnvifDevice }>();
  const [askedUrl, setAskedUrl] = useState<string>();
  const url = onvifUrl(login);
  // The answer of a device that was typed over meanwhile does not count.
  const device = streams.data?.url === url ? streams.data.device : undefined;
  const problem = askedUrl === url ? streams.error : null;

  const change = (changes: Partial<OnvifLogin>) => {
    const changed = { ...login, ...changes };
    setLogin(changed);
    setProfile(undefined);
    onChange(onvifUrl(changed));
  };

  return (
    <>
      <NetworkSearch
        onChoose={(found) => {
          change({ address: shortAddress(found.url) });
        }}
      />
      <FormTextField
        label="Address"
        required
        value={login.address}
        onChange={(address) => {
          change({ address });
        }}
        error={onvifAddressProblem(login.address) ?? error}
        helperText="For example 192.168.1.20, or 192.168.1.20:8000 if ONVIF has its own port."
        slotProps={{ htmlInput: addressInputProps }}
      />
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
        <FormTextField
          label="User name"
          value={login.username}
          onChange={(username) => {
            change({ username });
          }}
          error={onvifUserProblem(login)}
          helperText="Often a separate ONVIF user."
          slotProps={{
            htmlInput: { ...addressInputProps, inputMode: 'text' },
          }}
        />
        <FormTextField
          label="Password"
          type="password"
          value={login.password}
          onChange={(password) => {
            change({ password });
          }}
          helperText="Kept on the server and never shown."
          // Browsers would otherwise fill in the login of Watchdog itself.
          slotProps={{ htmlInput: { autoComplete: 'new-password' } }}
        />
      </Stack>
      <Button
        variant="outlined"
        disabled={!url}
        loading={streams.busy}
        onClick={() => {
          setAskedUrl(url);
          void streams.run(async () => ({
            url,
            device: await api.describeOnvifDevice(url),
          }));
        }}
        sx={{ minHeight: TOUCH_TARGET, alignSelf: 'flex-start' }}
      >
        Connect and list streams
      </Button>
      {problem && <Alert severity="error">{problem}</Alert>}
      {device && (
        <FormSelect
          label="Stream"
          value={profile ?? device.streams[0]?.profile ?? ''}
          options={streamOptions(device.streams)}
          onChange={(chosen) => {
            setProfile(chosen);
            onChange(onvifUrl(login, chosen));
          }}
          helperText={`From ${[device.manufacturer, device.model].filter(Boolean).join(' ') || 'the device'}. Larger pictures show more detail but cost more processing power.`}
        />
      )}
    </>
  );
}

function NetworkSearch({
  onChoose,
}: {
  onChoose: (device: FoundDevice) => void;
}) {
  const search = useRequest<FoundDevice[]>();
  return (
    <div>
      <Button
        variant="outlined"
        startIcon={<SearchIcon />}
        loading={search.busy}
        loadingPosition="start"
        onClick={() => void search.run(api.findOnvifDevices)}
        sx={{ minHeight: TOUCH_TARGET }}
      >
        Search the network
      </Button>
      {search.error && (
        <Alert severity="error" sx={{ mt: 1.5 }}>
          {search.error}
        </Alert>
      )}
      {search.data?.length === 0 && (
        <Alert severity="info" sx={{ mt: 1.5 }}>
          No devices answered. In Docker, searching needs an extra setting; you
          can always enter the address yourself.
        </Alert>
      )}
      {Boolean(search.data?.length) && (
        <>
          <Typography variant="body2" color="textSecondary" sx={{ mt: 1.5 }}>
            Devices choose these names themselves. Check that the address is
            your camera’s, as the device you choose can learn the password.
          </Typography>
          <List
            aria-label="Devices found"
            disablePadding
            sx={{
              mt: 1.5,
              border: 1,
              borderColor: 'divider',
              borderRadius: 1,
              maxHeight: 240,
              overflowY: 'auto',
            }}
          >
            {search.data?.map((device) => (
              <ListItemButton
                key={device.url}
                onClick={() => {
                  onChoose(device);
                }}
              >
                <ListItemText
                  primary={device.name || 'Unnamed device'}
                  secondary={shortAddress(device.url)}
                />
              </ListItemButton>
            ))}
          </List>
        </>
      )}
    </div>
  );
}

/** Numbers the cameras of a recorder, whose streams may share names. */
function streamOptions(streams: readonly OnvifStream[]) {
  const sources = [...new Set(streams.map((stream) => stream.source))];
  return streams.map((stream) => ({
    value: stream.profile,
    label: [
      sources.length > 1 && `Camera ${sources.indexOf(stream.source) + 1}`,
      stream.name,
      stream.width && stream.height && `${stream.width} × ${stream.height}`,
      stream.encoding,
    ]
      .filter(Boolean)
      .join(' · '),
  }));
}
