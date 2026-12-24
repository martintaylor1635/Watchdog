import Autocomplete from '@mui/material/Autocomplete';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import type { CameraView } from '../api/types';
import { useLabelSuggestions } from '../common/useModels';
import type { EventFilter } from './eventFilter';

interface EventFiltersProps {
  filter: EventFilter;
  cameras: CameraView[];
  onChange: (filter: EventFilter) => void;
}

export function EventFilters({ filter, cameras, onChange }: EventFiltersProps) {
  const labels = useLabelSuggestions();
  return (
    <Stack
      direction={{ xs: 'column', sm: 'row' }}
      spacing={1.5}
      sx={{ mb: 2, '& > *': { flex: 1 } }}
    >
      <TextField
        select
        size="small"
        label="Camera"
        value={filter.cameraId}
        onChange={(event) => {
          onChange({ ...filter, cameraId: event.target.value });
        }}
        slotProps={{
          inputLabel: { shrink: true },
          select: { displayEmpty: true },
        }}
      >
        <MenuItem value="">All cameras</MenuItem>
        {cameras.map((camera) => (
          <MenuItem key={camera.id} value={camera.id}>
            {camera.name}
          </MenuItem>
        ))}
      </TextField>
      <Autocomplete
        freeSolo
        autoSelect
        size="small"
        options={labels}
        value={filter.label || null}
        onChange={(_, label) => {
          onChange({ ...filter, label: label?.trim() ?? '' });
        }}
        renderInput={(params) => (
          <TextField
            {...params}
            label="Label"
            placeholder="Any label"
            slotProps={{
              ...params.slotProps,
              inputLabel: { ...params.slotProps.inputLabel, shrink: true },
            }}
          />
        )}
      />
      <TextField
        size="small"
        label="Plate contains"
        placeholder="Any plate"
        value={filter.plate}
        onChange={(event) => {
          onChange({ ...filter, plate: event.target.value });
        }}
        slotProps={{
          inputLabel: { shrink: true },
          htmlInput: { spellCheck: false, autoCapitalize: 'characters' },
        }}
      />
    </Stack>
  );
}
