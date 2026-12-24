import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlineOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import IconButton from '@mui/material/IconButton';
import ListItem from '@mui/material/ListItem';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Typography from '@mui/material/Typography';
import type { AlertRule } from '../api/types';
import { confidenceText } from '../live/overlay';

interface RuleRowProps {
  rule: AlertRule;
  cameraNames: ReadonlyMap<string, string>;
  onToggle: (enabled: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
}

export function RuleRow({
  rule,
  cameraNames,
  onToggle,
  onEdit,
  onDelete,
}: RuleRowProps) {
  const cameras = rule.camera_ids.length
    ? rule.camera_ids
        .map((id) => cameraNames.get(id) ?? 'removed camera')
        .join(', ')
    : 'All cameras';
  const conditions = [
    cameras,
    rule.labels.length ? rule.labels.join(', ') : 'any label',
    rule.plates.length ? `plates ${rule.plates.join(', ')}` : null,
    `≥ ${confidenceText(rule.min_confidence)}`,
    `${rule.cooldown_seconds} s cooldown`,
  ].filter(Boolean);
  return (
    <ListItem
      divider
      secondaryAction={
        <Stack direction="row">
          <IconButton aria-label={`Edit ${rule.name}`} onClick={onEdit}>
            <EditOutlinedIcon />
          </IconButton>
          <IconButton aria-label={`Delete ${rule.name}`} onClick={onDelete}>
            <DeleteOutlineIcon />
          </IconButton>
        </Stack>
      }
      sx={{ pr: 13 }}
    >
      <Switch
        edge="start"
        checked={rule.enabled}
        onChange={(event) => {
          onToggle(event.target.checked);
        }}
        slotProps={{
          input: { 'aria-label': `${rule.name} enabled` },
        }}
        sx={{ mr: 1.5 }}
      />
      <Stack sx={{ minWidth: 0 }}>
        <Typography variant="subtitle1">
          {rule.name}
          {!rule.enabled && (
            <Typography component="span" color="text.secondary">
              {' '}
              (off)
            </Typography>
          )}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {conditions.join(' · ')}
        </Typography>
      </Stack>
    </ListItem>
  );
}
