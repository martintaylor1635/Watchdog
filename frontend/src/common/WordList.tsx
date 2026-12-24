import Box from '@mui/material/Box';
import { Fragment, type ReactNode } from 'react';

const MAX_SHOWN = 5;

interface WordListProps {
  items: readonly string[];
  /** The word before the last item. */
  joinedBy: 'and' | 'or';
  renderItem?: (item: string) => ReactNode;
}

/** Items as they are written in a sentence; long lists end in "or 7 more". */
export function WordList({
  items,
  joinedBy,
  renderItem = (item) => item,
}: WordListProps) {
  // "1 more" would take the place of the item it stands for.
  const shown =
    items.length > MAX_SHOWN + 1 ? items.slice(0, MAX_SHOWN) : items;
  const hidden = items.length - shown.length;
  const nodes: ReactNode[] = shown.map(renderItem);
  if (hidden) nodes.push(`${hidden} more`);
  const last = nodes.length - 1;
  return nodes.map((node, index) => (
    <Fragment key={index}>
      {index === last && index > 0 && `${joinedBy} `}
      {index < last - 1 ? <WithComma>{node}</WithComma> : node}
      {index < last && ' '}
    </Fragment>
  ));
}

/** Keeps the comma on the line of its item, even if that is a box. */
function WithComma({ children }: { children: ReactNode }) {
  return (
    <Box component="span" sx={{ display: 'inline-block', maxWidth: '100%' }}>
      {children},
    </Box>
  );
}
