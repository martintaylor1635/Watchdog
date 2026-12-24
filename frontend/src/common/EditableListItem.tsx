import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlineOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import IconButton from '@mui/material/IconButton';
import ListItem from '@mui/material/ListItem';
import Stack from '@mui/material/Stack';
import type { ReactNode } from 'react';

interface EditableListItemProps {
  /** Names the item in the labels of its buttons. */
  name: string;
  onEdit: () => void;
  onDelete: () => void;
  children: ReactNode;
}

/** A list row with buttons to edit and delete what it shows. */
export function EditableListItem({
  name,
  onEdit,
  onDelete,
  children,
}: EditableListItemProps) {
  return (
    <ListItem
      divider
      secondaryAction={
        <Stack direction="row">
          <IconButton aria-label={`Edit ${name}`} onClick={onEdit}>
            <EditOutlinedIcon />
          </IconButton>
          <IconButton aria-label={`Delete ${name}`} onClick={onDelete}>
            <DeleteOutlineIcon />
          </IconButton>
        </Stack>
      }
      // Keeps the content clear of the two buttons.
      sx={{ pr: 13 }}
    >
      {children}
    </ListItem>
  );
}
