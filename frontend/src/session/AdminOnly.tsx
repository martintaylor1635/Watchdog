import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import { Outlet } from 'react-router';
import { EmptyState } from '../common/EmptyState';
import { useIsAdmin } from './SessionProvider';

/** Explains itself to viewers who open the address of a page for others. */
export function AdminOnly() {
  if (useIsAdmin()) return <Outlet />;
  return (
    <EmptyState
      icon={<LockOutlinedIcon />}
      title="For administrators"
      description="You can watch the cameras and look back at events. Ask an administrator to change anything else."
    />
  );
}
