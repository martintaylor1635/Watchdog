import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlineOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import ListItem from '@mui/material/ListItem';
import ListItemIcon from '@mui/material/ListItemIcon';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useState, type ReactNode } from 'react';
import { TOUCH_TARGET } from '../theme';

interface ItemActionsProps {
  /** Names the item in the labels of its buttons. */
  name: string;
  onEdit: () => void;
  onDelete: () => void;
}

interface EditableListItemProps extends ItemActionsProps {
  heading: ReactNode;
  /** The switch that turns the item on and off. */
  enabledSwitch: ReactNode;
  children: ReactNode;
}

/**
 * A row of a list of things people set up. Wide screens show it as the columns
 * of a table; phones put the details below, over the full width.
 */
export function EditableListItem({
  heading,
  enabledSwitch,
  children,
  ...actions
}: EditableListItemProps) {
  return (
    <ListItem
      divider
      disableGutters
      sx={{
        display: 'grid',
        gridTemplateColumns: {
          xs: 'minmax(0, 1fr) auto',
          sm: 'minmax(0, 2fr) minmax(0, 5fr) auto',
        },
        gridTemplateAreas: {
          xs: '"heading controls" "details details"',
          sm: '"heading details controls"',
        },
        alignItems: 'start',
        columnGap: { xs: 1, sm: 3 },
        rowGap: 0.5,
        px: 'var(--page-gutter)',
        py: { xs: 1.5, sm: 2 },
        '&:last-of-type': { borderBottom: 0 },
      }}
    >
      <Box sx={{ gridArea: 'heading', minWidth: 0 }}>{heading}</Box>
      <Box
        sx={{
          gridArea: 'controls',
          display: 'flex',
          alignItems: 'center',
          gap: { xs: 0.5, sm: 1 },
          // The buttons have room around their icons already.
          mr: -1.25,
          mt: { xs: -0.5, sm: -1 },
          // Lets the details follow a heading of one line closely.
          mb: { xs: -1.5, sm: 0 },
        }}
      >
        {enabledSwitch}
        <ItemActions {...actions} />
      </Box>
      <Box sx={{ gridArea: 'details', minWidth: 0 }}>{children}</Box>
    </ListItem>
  );
}

/** Buttons to edit and delete, or one menu with both where space is short. */
function ItemActions({ name, onEdit, onDelete }: ItemActionsProps) {
  const theme = useTheme();
  const wide = useMediaQuery(theme.breakpoints.up('sm'));
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  if (wide) {
    return (
      <Box sx={{ display: 'flex', color: 'text.secondary' }}>
        <IconButton
          color="inherit"
          aria-label={`Edit ${name}`}
          title="Edit"
          onClick={onEdit}
        >
          <EditOutlinedIcon fontSize="small" />
        </IconButton>
        <IconButton
          color="inherit"
          aria-label={`Delete ${name}`}
          title="Delete"
          onClick={onDelete}
        >
          <DeleteOutlineIcon fontSize="small" />
        </IconButton>
      </Box>
    );
  }
  const choose = (action: () => void) => () => {
    setAnchor(null);
    action();
  };
  return (
    <>
      <IconButton
        aria-label={`Actions for ${name}`}
        aria-haspopup="menu"
        onClick={(event) => {
          setAnchor(event.currentTarget);
        }}
      >
        <MoreVertIcon />
      </IconButton>
      <Menu
        open={anchor !== null}
        anchorEl={anchor}
        onClose={() => {
          setAnchor(null);
        }}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        sx={{
          '& .MuiMenuItem-root': { minHeight: TOUCH_TARGET, minWidth: 160 },
        }}
      >
        <MenuItem onClick={choose(onEdit)}>
          <ListItemIcon>
            <EditOutlinedIcon fontSize="small" />
          </ListItemIcon>
          Edit
        </MenuItem>
        <MenuItem onClick={choose(onDelete)} sx={{ color: 'error.main' }}>
          <ListItemIcon sx={{ color: 'inherit' }}>
            <DeleteOutlineIcon fontSize="small" />
          </ListItemIcon>
          Delete
        </MenuItem>
      </Menu>
    </>
  );
}
