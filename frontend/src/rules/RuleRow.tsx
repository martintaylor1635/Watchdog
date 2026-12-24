import Typography from '@mui/material/Typography';
import { api } from '../api/client';
import type { AlertRule } from '../api/types';
import { confidenceText } from '../common/detectionDisplay';
import { EditableListItem } from '../common/EditableListItem';
import { EnabledSwitch } from '../common/EnabledSwitch';
import { RuleSentence } from './RuleSentence';
import { durationText } from './ruleText';

interface RuleRowProps {
  rule: AlertRule;
  cameraNames: ReadonlyMap<string, string>;
  onChanged: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export function RuleRow({
  rule,
  cameraNames,
  onChanged,
  onEdit,
  onDelete,
}: RuleRowProps) {
  const camerasRemoved =
    rule.camera_ids.length > 0 &&
    !rule.camera_ids.some((id) => cameraNames.has(id));
  return (
    <EditableListItem
      name={rule.name}
      onEdit={onEdit}
      onDelete={onDelete}
      heading={
        <>
          <Typography variant="subtitle1" sx={{ overflowWrap: 'anywhere' }}>
            {rule.name}
          </Typography>
          {!rule.enabled && (
            <Typography variant="body2" color="textSecondary">
              Off, raises no alerts
            </Typography>
          )}
        </>
      }
      enabledSwitch={
        <EnabledSwitch
          name={rule.name}
          enabled={rule.enabled}
          save={(enabled) => api.updateRule(rule.id, { enabled })}
          onSettled={onChanged}
        />
      }
    >
      <RuleSentence rule={rule} cameraNames={cameraNames} />
      <Typography variant="body2" color="textSecondary" sx={{ mt: 0.25 }}>
        At least {confidenceText(rule.min_confidence)} sure,{' '}
        {rule.cooldown_seconds
          ? `at most every ${durationText(rule.cooldown_seconds)}`
          : 'without a pause between alerts'}
      </Typography>
      {camerasRemoved && (
        <Typography variant="body2" sx={{ mt: 0.5, color: 'warning.main' }}>
          This rule cannot alert: its cameras were removed. Edit it to choose
          others.
        </Typography>
      )}
    </EditableListItem>
  );
}
