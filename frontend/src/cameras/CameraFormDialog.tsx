import TextField from '@mui/material/TextField';
import { useState } from 'react';
import { api } from '../api/client';
import type { CameraInput, CameraView } from '../api/types';
import { ConfidenceField } from '../common/ConfidenceField';
import { FormDialog } from '../common/FormDialog';
import {
  formErrorsFrom,
  noErrors,
  type FormErrors,
} from '../common/formErrors';
import { TagsField } from '../common/TagsField';
import { Toggle } from '../common/Toggle';
import { useLabelSuggestions, useModels } from '../common/useModels';

const FIELDS = [
  'name',
  'url',
  'enabled',
  'models',
  'labels',
  'confidence',
  'anpr',
  'max_fps',
] as const;

interface CameraFormValues extends Omit<CameraInput, 'max_fps'> {
  /** Kept as typed so the field can be cleared while editing. */
  max_fps: string;
}

const newCamera: CameraFormValues = {
  name: '',
  url: '',
  enabled: true,
  models: ['yolo26n.pt'],
  labels: [],
  confidence: 0.4,
  anpr: false,
  max_fps: '15',
};

function valuesOf(camera: CameraView): CameraFormValues {
  return {
    name: camera.name,
    url: camera.url,
    enabled: camera.enabled,
    models: camera.models,
    labels: camera.labels,
    confidence: camera.confidence,
    anpr: camera.anpr,
    max_fps: String(camera.max_fps),
  };
}

function save(values: CameraFormValues, camera: CameraView | undefined) {
  const input: CameraInput = { ...values, max_fps: Number(values.max_fps) };
  if (!camera) return api.createCamera(input);
  // The API masks the stored password as ***; sending that URL back would
  // be rejected, and leaving `url` out keeps the stored one.
  const { url, ...rest } = input;
  return api.updateCamera(camera.id, url === camera.url ? rest : input);
}

interface CameraFormDialogProps {
  /** The camera to edit; a new one is created when absent. */
  camera?: CameraView | undefined;
  onSaved: (camera: CameraView) => void;
  onClose: () => void;
}

export function CameraFormDialog({
  camera,
  onSaved,
  onClose,
}: CameraFormDialogProps) {
  const [values, setValues] = useState(() =>
    camera ? valuesOf(camera) : newCamera,
  );
  const [errors, setErrors] = useState<FormErrors>(noErrors);
  const [busy, setBusy] = useState(false);
  const models = useModels();
  const labelSuggestions = useLabelSuggestions(values.models);

  const change = <K extends keyof CameraFormValues>(
    field: K,
    value: CameraFormValues[K],
  ) => {
    setValues((current) => ({ ...current, [field]: value }));
  };

  const submit = async () => {
    setBusy(true);
    try {
      onSaved(await save(values, camera));
      onClose();
    } catch (failure) {
      setErrors(formErrorsFrom(failure, FIELDS));
      setBusy(false);
    }
  };

  const fieldError = errors.fields;
  return (
    <FormDialog
      title={camera ? `Edit ${camera.name}` : 'Add camera'}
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
        helperText={fieldError.name ?? 'Shown on the video and in alerts.'}
      />
      <TextField
        label="RTSP URL"
        required
        value={values.url}
        onChange={(event) => {
          change('url', event.target.value);
        }}
        error={Boolean(fieldError.url)}
        helperText={
          fieldError.url ??
          (camera
            ? 'The saved password shows as ***. Leave the URL unchanged to keep it, or enter the whole URL with the password.'
            : 'For example rtsp://user:password@192.168.1.20:554/stream1')
        }
        slotProps={{ htmlInput: { spellCheck: false, autoCapitalize: 'off' } }}
      />
      <TagsField
        label="Models"
        value={values.models}
        onChange={(next) => {
          change('models', next);
        }}
        options={models.data?.map((model) => model.name) ?? []}
        freeSolo={false}
        loading={!models.data && !models.error}
        error={fieldError.models}
        helperText={
          models.error
            ? `Could not load the model list: ${models.error}`
            : models.data
              ? 'Detection models to run on this camera; at least one.'
              : 'Loading models; the first time can take a few seconds.'
        }
      />
      <TagsField
        label="Labels to detect"
        value={values.labels}
        onChange={(next) => {
          change('labels', next);
        }}
        options={labelSuggestions}
        freeSolo
        error={fieldError.labels}
        helperText="Empty keeps every label the models know."
      />
      <ConfidenceField
        label="Minimum confidence"
        value={values.confidence}
        onChange={(next) => {
          change('confidence', next);
        }}
        error={fieldError.confidence}
        helperText="Detections below this are ignored."
      />
      <TextField
        label="Max frames per second"
        type="number"
        value={values.max_fps}
        onChange={(event) => {
          change('max_fps', event.target.value);
        }}
        error={Boolean(fieldError.max_fps)}
        helperText={
          fieldError.max_fps ?? 'Up to 60. Lower values save processing power.'
        }
        slotProps={{ htmlInput: { min: 0.1, max: 60, step: 'any' } }}
      />
      <Toggle
        label="Read number plates (ANPR)"
        checked={values.anpr}
        onChange={(next) => {
          change('anpr', next);
        }}
        error={fieldError.anpr}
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
