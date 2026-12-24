import CloudDoneOutlinedIcon from '@mui/icons-material/CloudDoneOutlined';
import CloudOffOutlinedIcon from '@mui/icons-material/CloudOffOutlined';
import LinkOffIcon from '@mui/icons-material/LinkOff';
import Box from '@mui/material/Box';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { TOUCH_TARGET } from '../theme';
import { useUpdates } from '../updates/UpdatesProvider';

function describe(serverConnected: boolean, mqttConnected: boolean | null) {
  if (!serverConnected) {
    return {
      short: 'Offline',
      long: 'No connection to the Watchdog server; reconnecting.',
      Icon: LinkOffIcon,
      color: 'error.main',
    };
  }
  if (mqttConnected) {
    return {
      short: 'MQTT',
      long: 'Connected to the MQTT broker; alerts are being published.',
      Icon: CloudDoneOutlinedIcon,
      color: 'text.secondary',
    };
  }
  return {
    short: 'MQTT down',
    long: 'Not connected to the MQTT broker; alerts are queued until it is back.',
    Icon: CloudOffOutlinedIcon,
    color: 'warning.main',
  };
}

export function MqttIndicator() {
  const { connected, mqttConnected } = useUpdates();
  const { short, long, Icon, color } = describe(connected, mqttConnected);
  return (
    <Tooltip title={long} placement="right">
      <Box
        role="status"
        aria-label={long}
        tabIndex={0}
        sx={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '3px',
          minWidth: TOUCH_TARGET,
          minHeight: TOUCH_TARGET,
          color,
        }}
      >
        <Icon fontSize="small" />
        <Typography
          variant="caption"
          sx={{
            display: 'none',
            textAlign: 'center',
            '@media (min-width: 900px)': { display: 'block' },
          }}
        >
          {short}
        </Typography>
      </Box>
    </Tooltip>
  );
}
