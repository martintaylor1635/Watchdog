import PeopleOutlinedIcon from '@mui/icons-material/PeopleOutlined';
import Typography from '@mui/material/Typography';
import { useState } from 'react';
import { api } from '../api/client';
import type { User } from '../api/types';
import { AddButton } from '../common/AddButton';
import { ConfirmDeleteDialog } from '../common/ConfirmDialog';
import { EditableList } from '../common/EditableList';
import { EmptyState } from '../common/EmptyState';
import { LoadState } from '../common/LoadState';
import { PageHeader } from '../common/PageHeader';
import { useResource } from '../common/useResource';
import { UserFormDialog } from './UserFormDialog';
import { UserRow } from './UserRow';
import { userIdentity } from './userText';

type Dialog = { kind: 'form'; user?: User } | { kind: 'delete'; user: User };

export function UsersPage() {
  const { data, error, reload } = useResource(api.listUsers);
  const [dialog, setDialog] = useState<Dialog | null>(null);

  const close = () => {
    setDialog(null);
  };
  const openNew = () => {
    setDialog({ kind: 'form' });
  };

  return (
    <>
      <PageHeader
        title="Users"
        actions={
          data?.users.length ? (
            <AddButton verb="Add" noun="user" shortOnPhones onClick={openNew} />
          ) : null
        }
      />
      {!data ? (
        <LoadState error={error} onRetry={reload} />
      ) : (
        <>
          {data.users.length === 0 ? (
            <EmptyState
              icon={<PeopleOutlinedIcon />}
              title="No users added yet"
              description="People can sign in at your login provider, but see nothing until you add them here."
              action={<AddButton verb="Add" noun="user" onClick={openNew} />}
            />
          ) : (
            <EditableList>
              {data.users.map((user) => (
                <UserRow
                  key={user.id}
                  user={user}
                  onEdit={() => {
                    setDialog({ kind: 'form', user });
                  }}
                  onDelete={() => {
                    setDialog({ kind: 'delete', user });
                  }}
                />
              ))}
            </EditableList>
          )}
          <Typography
            variant="body2"
            color="textSecondary"
            sx={{ mt: 2, overflowWrap: 'anywhere' }}
          >
            Always administrators, from the server&apos;s settings:{' '}
            {data.configured_admins.join(', ')}
          </Typography>
        </>
      )}
      {dialog?.kind === 'form' && (
        <UserFormDialog user={dialog.user} onSaved={reload} onClose={close} />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDeleteDialog
          subject={`user “${userIdentity(dialog.user)}”`}
          consequence="They lose access at once, also where they are signed in now. Their account at your login provider stays."
          onConfirm={async () => {
            await api.deleteUser(dialog.user.id);
            reload();
          }}
          onClose={close}
        />
      )}
    </>
  );
}
