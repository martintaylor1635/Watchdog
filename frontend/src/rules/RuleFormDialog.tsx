import TextField from '@mui/material/TextField';
import { useState } from 'react';
import { api } from '../api/client';
import type { AlertRule, AlertRuleInput, CameraView } from '../api/types';
import { ConfidenceField } from '../common/ConfidenceField';
import { FormDialog } from '../common/FormDialog';
import {
  formErrorsFrom,
  noErrors,
  type FormErrors,
} from '../common/formErrors';
import { TagsField } from '../common/TagsField';
import { Toggle } from '../common/Toggle';
import { useLabelSuggestions } from '../common/useModels';

const FIELDS = [
  'name',
  'enabled',
  'camera_ids',
  'labels',
  'plates',
  'min_confidence',
  'cooldown_seconds',
] as const;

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
  const [values, setValues] = useState(() => (rule ? valuesOf(rule) : newRule));
  const [errors, setErrors] = useState<FormErrors>(noErrors);
  const [busy, setBusy] = useState(false);
  const labelSuggestions = useLabelSuggestions();
  const cameraNames = new Map(
    cameras.map((camera) => [camera.id, camera.name]),
  );

  const change = <K extends keyof RuleFormValues>(
    field: K,
    value: RuleFormValues[K],
  ) => {
    setValues((current) => ({ ...current, [field]: value }));
  };

  const submit = async () => {
    setBusy(true);
    const input: AlertRuleInput = {
      ...values,
      cooldown_seconds: Number(values.cooldown_seconds),
    };
    try {
      await (rule ? api.updateRule(rule.id, input) : api.createRule(input));
      onSaved();
      onClose();
    } catch (failure) {
      setErrors(formErrorsFrom(failure, FIELDS));
      setBusy(false);
    }
  };

  const fieldError = errors.fields;
  return (
    <FormDialog
      title={rule ? `Edit ${rule.name}` : 'New alert rule'}
      error={errors.message}
      busy={busy}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      <TextField
        label="Name"
        required
        autoFocus
        value={values.name}
        onChange={(event) => {
          change('name', event.target.value);
        }}
        error={Boolean(fieldError.name)}
        helperText={
          fieldError.name ?? 'Sent with every alert this rule raises.'
        }
      />
      <TagsField
        label="Cameras"
        value={values.camera_ids}
        onChange={(next) => {
          change('camera_ids', next);
        }}
        options={cameras.map((camera) => camera.id)}
        optionLabel={(id) => cameraNames.get(id) ?? id}
        freeSolo={false}
        error={fieldError.camera_ids}
        helperText="Empty watches every camera, including ones added later."
      />
      <TagsField
        label="Labels"
        value={values.labels}
        onChange={(next) => {
          change('labels', next);
        }}
        options={labelSuggestions}
        freeSolo
        error={fieldError.labels}
        helperText="What to alert on, such as person or car. Empty matches any label."
      />
      <TagsField
        label="Number plates"
        value={values.plates}
        onChange={(next) => {
          change('plates', next);
        }}
        options={[]}
        freeSolo
        error={fieldError.plates}
        helperText="Empty does not require a plate. Otherwise a plate must match one pattern: * stands for any characters, so AB12* matches AB12CDE and * matches any read plate. Case, spaces and hyphens are ignored."
      />
      <ConfidenceField
        label="Minimum confidence"
        value={values.min_confidence}
        onChange={(next) => {
          change('min_confidence', next);
        }}
        error={fieldError.min_confidence}
        helperText="Detections the model is less sure of do not alert."
      />
      <TextField
        label="Cooldown in seconds"
        type="number"
        value={values.cooldown_seconds}
        onChange={(event) => {
          change('cooldown_seconds', event.target.value);
        }}
        error={Boolean(fieldError.cooldown_seconds)}
        helperText={
          fieldError.cooldown_seconds ??
          'After an alert, the same label and plate on the same camera stays quiet this long. Each tracked object alerts once.'
        }
        slotProps={{ htmlInput: { min: 0, max: 86400 } }}
      />
      <Toggle
        label="Enabled"
        checked={values.enabled}
        onChange={(next) => {
          change('enabled', next);
        }}
        error={fieldError.enabled}
      />
    </FormDialog>
  );
}
