import Typography from '@mui/material/Typography';
import type { User } from '../api/types';
import { EditableListItem } from '../common/EditableListItem';
import {
  roleNames,
  tiedTo,
  userAddress,
  userIdentity,
  userName,
} from './userText';

interface UserRowProps {
  user: User;
  onEdit: () => void;
  onDelete: () => void;
}

export function UserRow({ user, onEdit, onDelete }: UserRowProps) {
  const name = userName(user);
  const address = userAddress(user);
  return (
    <EditableListItem
      name={userIdentity(user)}
      onEdit={onEdit}
      onDelete={onDelete}
      heading={
        <Typography variant="subtitle1" sx={{ overflowWrap: 'anywhere' }}>
          {name}
        </Typography>
      }
    >
      <Typography>{roleNames[user.role]}</Typography>
      {address !== name && (
        <Typography
          variant="body2"
          color="textSecondary"
          sx={{ overflowWrap: 'anywhere' }}
        >
          {address}
        </Typography>
      )}
      {user.email && user.user_id && (
        <Typography
          variant="body2"
          color="textSecondary"
          sx={{ overflowWrap: 'anywhere' }}
        >
          {tiedTo(user.user_id)}
        </Typography>
      )}
      {user.name === null && (
        <Typography variant="body2" color="textSecondary">
          Has not signed in since being added
        </Typography>
      )}
    </EditableListItem>
  );
}
