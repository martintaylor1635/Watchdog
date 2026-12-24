import ClearIcon from '@mui/icons-material/Clear';
import SearchIcon from '@mui/icons-material/Search';
import SellOutlinedIcon from '@mui/icons-material/SellOutlined';
import VideocamOutlinedIcon from '@mui/icons-material/VideocamOutlined';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import type { ReactNode } from 'react';
import type { CameraView } from '../api/types';
import { labelText } from '../common/detectionDisplay';
import { useLabelSuggestions } from '../common/useModels';
import { TOUCH_TARGET } from '../theme';
import type { EventFilter } from './eventFilter';

interface EventFiltersProps {
  filter: EventFilter;
  cameras: CameraView[];
  onChange: (filter: EventFilter) => void;
}

/** One row where there is room; on phones the plate search above the pickers. */
export function EventFilters({ filter, cameras, onChange }: EventFiltersProps) {
  return (
    <Box
      sx={{
        display: 'grid',
        gap: 1,
        pb: 0.5,
        gridTemplateColumns: { xs: '1fr 1fr', sm: '1.4fr 1fr 1fr' },
        maxWidth: 820,
        '& > :first-of-type': { gridColumn: { xs: '1 / -1', sm: 'auto' } },
      }}
    >
      <PlateFilter
        plate={filter.plate}
        onChange={(plate) => {
          onChange({ ...filter, plate });
        }}
      />
      <CameraFilter
        cameraId={filter.cameraId}
        cameras={cameras}
        onChange={(cameraId) => {
          onChange({ ...filter, cameraId });
        }}
      />
      <LabelFilter
        label={filter.label}
        onChange={(label) => {
          onChange({ ...filter, label });
        }}
      />
    </Box>
  );
}

function PlateFilter({
  plate,
  onChange,
}: {
  plate: string;
  onChange: (plate: string) => void;
}) {
  return (
    <TextField
      placeholder="Search number plates"
      value={plate}
      onChange={(event) => {
        onChange(event.target.value);
      }}
      sx={fieldStyle(plate !== '')}
      slotProps={{
        htmlInput: {
          'aria-label': 'Plate contains',
          autoCapitalize: 'characters',
          autoComplete: 'off',
          enterKeyHint: 'search',
          spellCheck: false,
        },
        input: {
          startAdornment: <FieldIcon icon={<SearchIcon />} />,
          endAdornment: plate && (
            <ClearButton
              label="Clear plate"
              onClick={() => {
                onChange('');
              }}
            />
          ),
        },
      }}
    />
  );
}

function CameraFilter({
  cameraId,
  cameras,
  onChange,
}: {
  cameraId: string;
  cameras: CameraView[];
  onChange: (cameraId: string) => void;
}) {
  const listed = cameras.some((camera) => camera.id === cameraId);
  return (
    <TextField
      select
      value={cameraId}
      onChange={(event) => {
        onChange(event.target.value);
      }}
      sx={{
        ...fieldStyle(cameraId !== ''),
        // The button that clears the filter takes the arrow's place.
        '& .MuiSelect-icon': { display: cameraId ? 'none' : undefined },
        '& .MuiSelect-select': {
          // Gives the space that is reserved for the arrow to the name.
          mr: cameraId ? -3 : undefined,
          color: cameraId ? undefined : 'text.secondary',
        },
      }}
      slotProps={{
        select: {
          displayEmpty: true,
          SelectDisplayProps: { 'aria-label': 'Camera' },
        },
        input: {
          startAdornment: <FieldIcon icon={<VideocamOutlinedIcon />} />,
          endAdornment: cameraId && (
            <ClearButton
              label="Clear camera"
              onClick={() => {
                onChange('');
              }}
            />
          ),
        },
      }}
    >
      <MenuItem value="">All cameras</MenuItem>
      {cameras.map((camera) => (
        <MenuItem key={camera.id} value={camera.id}>
          {camera.name}
        </MenuItem>
      ))}
      {/* Still loading, or deleted: its events are kept. */}
      {cameraId && !listed && (
        <MenuItem value={cameraId}>Another camera</MenuItem>
      )}
    </TextField>
  );
}

function LabelFilter({
  label,
  onChange,
}: {
  label: string;
  onChange: (label: string) => void;
}) {
  const labels = useLabelSuggestions();
  return (
    <Autocomplete
      freeSolo
      forcePopupIcon
      autoSelect
      options={labels}
      getOptionLabel={labelText}
      value={label || null}
      onChange={(_, chosen) => {
        onChange(chosen ? toLabel(chosen, labels) : '');
      }}
      clearIcon={<ClearIcon fontSize="small" />}
      clearText="Clear label"
      renderInput={(params) => (
        <TextField
          {...params}
          placeholder="All labels"
          sx={{
            ...fieldStyle(label !== ''),
            // As with cameras; and no hovering to find out about it.
            '& .MuiAutocomplete-popupIndicator': {
              display: label ? 'none' : undefined,
            },
            '& .MuiAutocomplete-clearIndicator': {
              visibility: label ? 'visible' : undefined,
              width: TOUCH_TARGET,
              height: TOUCH_TARGET,
            },
            '& .MuiAutocomplete-endAdornment.MuiAutocomplete-endAdornment': {
              right: label ? 0 : undefined,
              top: label ? 0 : undefined,
              transform: label ? 'none' : undefined,
            },
          }}
          slotProps={{
            ...params.slotProps,
            htmlInput: { ...params.slotProps.htmlInput, 'aria-label': 'Label' },
            input: {
              ...params.slotProps.input,
              startAdornment: <FieldIcon icon={<SellOutlinedIcon />} />,
            },
          }}
        />
      )}
    />
  );
}

/** The label people mean when they type its name instead of choosing it. */
function toLabel(typed: string, labels: readonly string[]): string {
  const name = typed.trim();
  return (
    labels.find(
      (label) => labelText(label).toLowerCase() === name.toLowerCase(),
    ) ?? name
  );
}

function FieldIcon({ icon }: { icon: ReactNode }) {
  return (
    <InputAdornment
      position="start"
      sx={{ mr: 0.5, '& svg': { fontSize: 20 } }}
    >
      {icon}
    </InputAdornment>
  );
}

function ClearButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <IconButton aria-label={label} title={label} onClick={onClick}>
      <ClearIcon fontSize="small" />
    </IconButton>
  );
}

/** Fields without a floating label; a filter in use has a strong outline. */
function fieldStyle(active: boolean) {
  return {
    minWidth: 0,
    '& .MuiOutlinedInput-root': {
      height: TOUCH_TARGET,
      pl: 1.25,
      borderRadius: '8px',
      bgcolor: 'background.paper',
    },
    '& .MuiOutlinedInput-root:has(> .MuiIconButton-root)': { pr: 0 },
    '& .MuiOutlinedInput-root .MuiOutlinedInput-input': { pl: 0.5 },
    '& .MuiOutlinedInput-input::placeholder': {
      color: 'text.secondary',
      opacity: 1,
    },
    ...(active && {
      '& .MuiOutlinedInput-notchedOutline': { borderColor: 'primary.main' },
    }),
  };
}
