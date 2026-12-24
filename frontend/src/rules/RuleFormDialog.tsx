import InputAdornment from '@mui/material/InputAdornment';
import { api } from '../api/client';
import type { AlertRule, AlertRuleInput, CameraView } from '../api/types';
import { ConfidenceField } from '../common/ConfidenceField';
import { FormDialog } from '../common/FormDialog';
import { FormSection } from '../common/FormSection';
import { FormTextField } from '../common/FormTextField';
import { TagsField } from '../common/TagsField';
import { Toggle } from '../common/Toggle';
import { useForm } from '../common/useForm';
import { useLabelSuggestions } from '../common/useModels';
import { durationText } from './ruleText';

interface RuleFormValues extends Omit<AlertRuleInput, 'cooldown_seconds'> {
  /** Kept as typed so the field can be cleared while editing. */
  cooldown_seconds: string;
}

const newRule: RuleFormValues = {
  name: '',
  enabled: true,
  camera_ids: [],
  labels: [],
  plates: [],
  min_confidence: 0.5,
  cooldown_seconds: '30',
};

function valuesOf(rule: AlertRule): RuleFormValues {
  return {
    name: rule.name,
    enabled: rule.enabled,
    camera_ids: rule.camera_ids,
    labels: rule.labels,
    plates: rule.plates,
    min_confidence: rule.min_confidence,
    cooldown_seconds: String(rule.cooldown_seconds),
  };
}

function save(values: RuleFormValues, rule: AlertRule | undefined) {
  const input: AlertRuleInput = {
    ...values,
    cooldown_seconds: Number(values.cooldown_seconds),
  };
  return rule ? api.updateRule(rule.id, input) : api.createRule(input);
}

interface RuleFormDialogProps {
  /** The rule to edit; a new one is created when absent. */
  rule?: AlertRule | undefined;
  cameras: CameraView[];
  onSaved: () => void;
  onClose: () => void;
}

export function RuleFormDialog({
  rule,
  cameras,
  onSaved,
  onClose,
}: RuleFormDialogProps) {
  const { values, field, message, busy, changed, submit } = useForm({
    initialValues: rule ? valuesOf(rule) : newRule,
    save: (current) => save(current, rule),
    onSaved,
    onClose,
  });
  const labelSuggestions = useLabelSuggestions();
  const cameraNames = new Map(
    cameras.map((camera) => [camera.id, camera.name]),
  );
  const cooldown = Number(values.cooldown_seconds);

  return (
    <FormDialog
      title={rule ? `Edit ${rule.name}` : 'New alert rule'}
      error={message}
      busy={busy}
      changed={changed}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      <FormSection title="Rule">
        <FormTextField
          label="Name"
          required
          // Editing seldom starts with the name, and focus opens the keyboard.
          autoFocus={!rule}
          {...field('name')}
          helperText="Sent with every alert this rule raises."
        />
        <Toggle
          label="Enabled"
          {...field('enabled')}
          helperText="Switch off to stop its alerts and keep the rule."
        />
      </FormSection>
      <FormSection title="When to alert">
        <TagsField
          label="Labels"
          {...field('labels')}
          options={labelSuggestions}
          freeSolo
          placeholder="Any label"
          helperText="What to alert on, such as person or car. Empty matches any label."
        />
        <TagsField
          label="Cameras"
          {...field('camera_ids')}
          options={cameras.map((camera) => camera.id)}
          optionLabel={(id) => cameraNames.get(id) ?? 'Removed camera'}
          freeSolo={false}
          placeholder="Every camera"
          helperText="Empty watches every camera, including ones added later."
        />
        <TagsField
          label="Number plates"
          {...field('plates')}
          options={[]}
          freeSolo
          placeholder="No plate needed"
          helperText="Empty does not require a plate. Otherwise a plate must match one pattern: * stands for any characters, so AB12* matches AB12CDE and * matches any read plate. Case, spaces and hyphens are ignored."
        />
        <ConfidenceField
          label="Minimum confidence"
          {...field('min_confidence')}
          helperText="Detections the model is less sure of do not alert."
        />
      </FormSection>
      <FormSection title="How often">
        <FormTextField
          label="Cooldown in seconds"
          type="number"
          {...field('cooldown_seconds')}
          helperText="After an alert, the same label and plate on the same camera stays quiet this long. Each tracked object alerts once."
          slotProps={{
            htmlInput: { min: 0, max: 86400, inputMode: 'numeric' },
            input: {
              // Long times are hard to read in seconds.
              endAdornment: cooldown >= 60 && (
                <InputAdornment position="end">
                  {durationText(cooldown)}
                </InputAdornment>
              ),
            },
          }}
        />
      </FormSection>
    </FormDialog>
  );
}
