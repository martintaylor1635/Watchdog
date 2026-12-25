import { api } from '../api/client';
import type { CameraInput, CameraView } from '../api/types';
import { ConfidenceField } from '../common/ConfidenceField';
import { FormDialog } from '../common/FormDialog';
import { FormSection } from '../common/FormSection';
import { FormTextField } from '../common/FormTextField';
import { TagsField } from '../common/TagsField';
import { Toggle } from '../common/Toggle';
import { useForm } from '../common/useForm';
import { useLabelSuggestions, useModels } from '../common/useModels';
import { ConnectionFields, StoredConnectionFields } from './ConnectionFields';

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
  analogue: false,
};

function valuesOf(camera: CameraView): CameraFormValues {
  return {
    name: camera.name,
    url: camera.url ?? '',
    enabled: camera.enabled,
    models: camera.models,
    labels: camera.labels,
    confidence: camera.confidence,
    anpr: camera.anpr,
    max_fps: String(camera.max_fps),
    analogue: camera.analogue,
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
  const { values, field, message, busy, changed, submit } = useForm({
    initialValues: camera ? valuesOf(camera) : newCamera,
    save: (current) => save(current, camera),
    onSaved,
    onClose,
  });
  const models = useModels();
  const labelSuggestions = useLabelSuggestions(values.models);

  return (
    <FormDialog
      title={camera ? `Edit ${camera.name}` : 'Add camera'}
      error={message}
      busy={busy}
      changed={changed}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      <FormSection title="Connection">
        <FormTextField
          label="Name"
          required
          // Editing seldom starts with the name, and focus opens the keyboard.
          autoFocus={!camera}
          {...field('name')}
          helperText="Shown on the video and in alerts."
        />
        {camera ? (
          <StoredConnectionFields {...field('url')} />
        ) : (
          <ConnectionFields
            {...field('url')}
            onKindChange={(kind) => {
              // A capture card always delivers analogue video.
              field('analogue').onChange(kind === 'capture');
            }}
          />
        )}
        <Toggle
          label="Analogue picture"
          {...field('analogue')}
          helperText="Removes the comb-like lines around moving objects and restores the 4:3 shape. For cameras on a capture card, recorder or encoder."
        />
        <Toggle
          label="Enabled"
          {...field('enabled')}
          helperText="Switch off to stop the camera and keep its settings."
        />
      </FormSection>
      <FormSection title="Detection">
        <TagsField
          label="Labels to detect"
          {...field('labels')}
          options={labelSuggestions}
          freeSolo
          placeholder="Every label"
          helperText="Such as person or car. Empty keeps every label the models know."
        />
        <ConfidenceField
          label="Minimum confidence"
          {...field('confidence')}
          helperText="Detections below this are ignored."
        />
        <Toggle
          label="Read number plates (ANPR)"
          {...field('anpr')}
          helperText="Finds and reads the plates of vehicles."
        />
        <TagsField
          label="Models"
          {...field('models')}
          options={models.data?.map((model) => model.name) ?? []}
          freeSolo={false}
          loading={!models.data && !models.error}
          helperText={
            models.error
              ? `Could not load the model list: ${models.error}`
              : models.data
                ? 'Detection models to run on this camera; at least one.'
                : 'Loading models; the first time can take a few seconds.'
          }
        />
      </FormSection>
      <FormSection title="Performance">
        <FormTextField
          label="Max frames per second"
          type="number"
          {...field('max_fps')}
          helperText="Up to 60. Lower values save processing power."
          slotProps={{
            htmlInput: {
              min: 0.1,
              max: 60,
              step: 'any',
              inputMode: 'decimal',
            },
          }}
        />
      </FormSection>
    </FormDialog>
  );
}
