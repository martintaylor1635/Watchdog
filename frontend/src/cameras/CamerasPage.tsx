import VideocamOutlinedIcon from '@mui/icons-material/VideocamOutlined';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../api/client';
import type { CameraView } from '../api/types';
import { AddButton } from '../common/AddButton';
import { ConfirmDeleteDialog } from '../common/ConfirmDialog';
import { EditableList } from '../common/EditableList';
import { EmptyState } from '../common/EmptyState';
import { LoadState } from '../common/LoadState';
import { PageHeader } from '../common/PageHeader';
import { useResource } from '../common/useResource';
import { CameraFormDialog } from './CameraFormDialog';
import { CameraRow } from './CameraRow';

/** Query parameter that opens the add form, used by "Add camera" links. */
export const ADD_CAMERA_PARAM = 'add';

type Dialog =
  | { kind: 'form'; camera?: CameraView }
  | { kind: 'delete'; camera: CameraView };

export function CamerasPage() {
  const cameras = useResource(api.listCameras);
  const [searchParams, setSearchParams] = useSearchParams();
  const [dialog, setDialog] = useState<Dialog | null>(() =>
    searchParams.has(ADD_CAMERA_PARAM) ? { kind: 'form' } : null,
  );

  const close = () => {
    setDialog(null);
    if (searchParams.has(ADD_CAMERA_PARAM)) {
      // Replaced, so that going back leaves the page instead of doing nothing.
      setSearchParams({}, { replace: true });
    }
  };
  const openNew = () => {
    setDialog({ kind: 'form' });
  };

  return (
    <>
      <PageHeader
        title="Cameras"
        actions={
          cameras.data?.length ? (
            <AddButton
              verb="Add"
              noun="camera"
              shortOnPhones
              onClick={openNew}
            />
          ) : null
        }
      />
      {!cameras.data ? (
        <LoadState error={cameras.error} onRetry={cameras.reload} />
      ) : cameras.data.length === 0 ? (
        <EmptyState
          icon={<VideocamOutlinedIcon />}
          title="No cameras yet"
          description="Add a camera to start watching and detecting."
          action={<AddButton verb="Add" noun="camera" onClick={openNew} />}
        />
      ) : (
        <EditableList>
          {cameras.data.map((camera) => (
            <CameraRow
              key={camera.id}
              camera={camera}
              onChanged={cameras.reload}
              onEdit={() => {
                setDialog({ kind: 'form', camera });
              }}
              onDelete={() => {
                setDialog({ kind: 'delete', camera });
              }}
            />
          ))}
        </EditableList>
      )}
      {dialog?.kind === 'form' && (
        <CameraFormDialog
          camera={dialog.camera}
          onSaved={cameras.reload}
          onClose={close}
        />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDeleteDialog
          subject={`camera “${dialog.camera.name}”`}
          consequence="Its video stops and alert rules no longer see it. Recorded events are kept."
          onConfirm={async () => {
            await api.deleteCamera(dialog.camera.id);
            cameras.reload();
          }}
          onClose={close}
        />
      )}
    </>
  );
}
