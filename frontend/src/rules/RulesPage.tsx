import AddIcon from '@mui/icons-material/Add';
import NotificationsNoneIcon from '@mui/icons-material/NotificationsNone';
import Button from '@mui/material/Button';
import List from '@mui/material/List';
import Paper from '@mui/material/Paper';
import { useState } from 'react';
import { api, errorMessage } from '../api/client';
import type { AlertRule } from '../api/types';
import { ConfirmDeleteDialog } from '../common/ConfirmDialog';
import { EmptyState } from '../common/EmptyState';
import { LoadState } from '../common/LoadState';
import { useShowError } from '../common/Notifier';
import { PageHeader } from '../common/PageHeader';
import { useResource } from '../common/useResource';
import { RuleFormDialog } from './RuleFormDialog';
import { RuleRow } from './RuleRow';

type Dialog =
  { kind: 'form'; rule?: AlertRule } | { kind: 'delete'; rule: AlertRule };

export function RulesPage() {
  const rules = useResource(api.listRules);
  const cameras = useResource(api.listCameras);
  const showError = useShowError();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const cameraNames = new Map(
    (cameras.data ?? []).map((camera) => [camera.id, camera.name]),
  );

  const toggle = async (rule: AlertRule, enabled: boolean) => {
    try {
      await api.updateRule(rule.id, { enabled });
    } catch (failure) {
      showError(`Could not change “${rule.name}”: ${errorMessage(failure)}`);
    }
    rules.reload();
  };
  const close = () => {
    setDialog(null);
  };
  const addButton = (
    <Button
      variant="contained"
      startIcon={<AddIcon />}
      onClick={() => {
        setDialog({ kind: 'form' });
      }}
    >
      New rule
    </Button>
  );

  return (
    <>
      <PageHeader
        title="Alert rules"
        actions={rules.data?.length ? addButton : null}
      />
      {!rules.data ? (
        <LoadState error={rules.error} onRetry={rules.reload} />
      ) : rules.data.length === 0 ? (
        <EmptyState
          icon={<NotificationsNoneIcon />}
          title="No alert rules yet"
          description="A rule decides which detections become events and MQTT alerts, for example any person at night or a car with a known plate."
          action={addButton}
        />
      ) : (
        <Paper variant="outlined">
          <List disablePadding>
            {rules.data.map((rule) => (
              <RuleRow
                key={rule.id}
                rule={rule}
                cameraNames={cameraNames}
                onToggle={(enabled) => void toggle(rule, enabled)}
                onEdit={() => {
                  setDialog({ kind: 'form', rule });
                }}
                onDelete={() => {
                  setDialog({ kind: 'delete', rule });
                }}
              />
            ))}
          </List>
        </Paper>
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
