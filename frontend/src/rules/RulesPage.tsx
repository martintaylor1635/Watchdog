import NotificationsNoneIcon from '@mui/icons-material/NotificationsNone';
import { useState } from 'react';
import { api } from '../api/client';
import type { AlertRule } from '../api/types';
import { AddButton } from '../common/AddButton';
import { ConfirmDeleteDialog } from '../common/ConfirmDialog';
import { EditableList } from '../common/EditableList';
import { EmptyState } from '../common/EmptyState';
import { LoadState } from '../common/LoadState';
import { PageHeader } from '../common/PageHeader';
import { useResource } from '../common/useResource';
import { RuleFormDialog } from './RuleFormDialog';
import { RuleRow } from './RuleRow';

type Dialog =
  { kind: 'form'; rule?: AlertRule } | { kind: 'delete'; rule: AlertRule };

export function RulesPage() {
  const rules = useResource(api.listRules);
  const cameras = useResource(api.listCameras);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const cameraNames = new Map(
    (cameras.data ?? []).map((camera) => [camera.id, camera.name]),
  );

  const close = () => {
    setDialog(null);
  };
  const openNew = () => {
    setDialog({ kind: 'form' });
  };

  return (
    <>
      <PageHeader
        title="Alert rules"
        actions={
          rules.data?.length ? (
            <AddButton verb="New" noun="rule" shortOnPhones onClick={openNew} />
          ) : null
        }
      />
      {!rules.data || !cameras.data ? (
        // Without the cameras, every one a rule names would look removed.
        <LoadState
          error={rules.error ?? cameras.error}
          onRetry={() => {
            rules.reload();
            cameras.reload();
          }}
        />
      ) : rules.data.length === 0 ? (
        <EmptyState
          icon={<NotificationsNoneIcon />}
          title="No alert rules yet"
          description="A rule decides which detections become events and MQTT alerts, for example any person at the front gate or a car with a known plate."
          action={<AddButton verb="New" noun="rule" onClick={openNew} />}
        />
      ) : (
        <EditableList>
          {rules.data.map((rule) => (
            <RuleRow
              key={rule.id}
              rule={rule}
              cameraNames={cameraNames}
              onChanged={rules.reload}
              onEdit={() => {
                setDialog({ kind: 'form', rule });
              }}
              onDelete={() => {
                setDialog({ kind: 'delete', rule });
              }}
            />
          ))}
        </EditableList>
      )}
      {dialog?.kind === 'form' && (
        <RuleFormDialog
          rule={dialog.rule}
          cameras={cameras.data ?? []}
          onSaved={rules.reload}
          onClose={close}
        />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDeleteDialog
          subject={`rule “${dialog.rule.name}”`}
          consequence="It stops raising alerts. Events it raised are kept."
          onConfirm={async () => {
            await api.deleteRule(dialog.rule.id);
            rules.reload();
          }}
          onClose={close}
        />
      )}
    </>
  );
}
