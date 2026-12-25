import Typography from '@mui/material/Typography';
import { api } from '../api/client';
import type { Role, User } from '../api/types';
import { FormDialog } from '../common/FormDialog';
import { FormSection } from '../common/FormSection';
import { FormSelect } from '../common/FormSelect';
import { FormTextField } from '../common/FormTextField';
import { useForm } from '../common/useForm';
import { roleNames, tiedTo, userIdentity } from './userText';

const identityOptions = [
  { value: 'email', label: 'Email address' },
  { value: 'user_id', label: 'User ID' },
] as const;

const roleOptions = [
  { value: 'viewer', label: roleNames.viewer },
  { value: 'admin', label: roleNames.admin },
] as const;

interface UserFormValues {
  identity: 'email' | 'user_id';
  email: string;
  user_id: string;
  role: Role;
}

const newUser: UserFormValues = {
  identity: 'email',
  email: '',
  user_id: '',
  role: 'viewer',
};

function save({ identity, email, user_id, role }: UserFormValues, user?: User) {
  if (user) return api.updateUser(user.id, { role });
  return api.createUser(
    identity === 'email' ? { email, role } : { user_id, role },
  );
}

interface UserFormDialogProps {
  /** Whose role to change; someone new is added when absent. */
  user?: User | undefined;
  onSaved: () => void;
  onClose: () => void;
}

export function UserFormDialog({
  user,
  onSaved,
  onClose,
}: UserFormDialogProps) {
  const { values, field, message, busy, changed, submit } = useForm({
    initialValues: user ? { ...newUser, role: user.role } : newUser,
    save: (current) => save(current, user),
    onSaved,
    onClose,
  });

  return (
    <FormDialog
      title={user ? `Edit ${userIdentity(user)}` : 'Add user'}
      error={message}
      busy={busy}
      changed={changed}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      {!user && (
        <FormSection title="Person">
          <FormSelect
            label="Add by"
            {...field('identity')}
            options={identityOptions}
            helperText="Use the user ID for programs, or if your login provider does not confirm email addresses."
          />
          {values.identity === 'email' ? (
            <FormTextField
              label="Email address"
              type="email"
              required
              autoFocus
              {...field('email')}
              helperText="The address of their account at your login provider. Watchdog sends no invitation."
            />
          ) : (
            <FormTextField
              label="User ID"
              required
              {...field('user_id')}
              helperText="Watchdog shows people their ID when they sign in without access."
            />
          )}
        </FormSection>
      )}
      <FormSection title="Access">
        <FormSelect
          label="Role"
          {...field('role')}
          options={roleOptions}
          helperText="Viewers watch cameras and look back at events. Administrators also change cameras, rules and users."
        />
        {user?.email && user.user_id && (
          <Typography
            variant="body2"
            color="textSecondary"
            sx={{ overflowWrap: 'anywhere' }}
          >
            {tiedTo(user.user_id)}. If the address now belongs to somebody else,
            delete this user and add them again.
          </Typography>
        )}
      </FormSection>
    </FormDialog>
  );
}
