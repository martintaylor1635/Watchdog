import Typography from '@mui/material/Typography';
import type { AlertRule } from '../api/types';
import { WordList } from '../common/WordList';
import { PlateText } from '../events/PlateText';
import { labelWithArticle } from './ruleText';

interface RuleSentenceProps {
  rule: AlertRule;
  cameraNames: ReadonlyMap<string, string>;
}

/** What a rule does, as one would say it. */
export function RuleSentence({ rule, cameraNames }: RuleSentenceProps) {
  return (
    <Typography
      sx={{ maxWidth: '72ch', overflowWrap: 'anywhere', textWrap: 'pretty' }}
    >
      Alert when <Subject rule={rule} /> on{' '}
      <WatchedCameras rule={rule} cameraNames={cameraNames} />
    </Typography>
  );
}

function Subject({ rule: { labels, plates } }: { rule: AlertRule }) {
  const things = (
    <WordList items={labels} joinedBy="or" renderItem={labelWithArticle} />
  );
  if (!plates.length)
    return labels.length ? <>{things} is seen</> : 'anything is seen';

  // This pattern matches every plate, so the others make no difference.
  const anyPlate = plates.includes('*');
  const patterns = (
    <WordList
      items={plates}
      joinedBy="or"
      renderItem={(plate) => <PlateText plate={plate} />}
    />
  );
  if (!labels.length) {
    return anyPlate ? (
      'any number plate is read'
    ) : (
      <>the number plate {patterns} is read</>
    );
  }
  return anyPlate ? (
    <>{things} with a readable number plate is seen</>
  ) : (
    <>
      {things} with the number plate {patterns} is seen
    </>
  );
}

function WatchedCameras({ rule, cameraNames }: RuleSentenceProps) {
  if (!rule.camera_ids.length) return 'any camera';
  const names = rule.camera_ids.flatMap((id) => cameraNames.get(id) ?? []);
  const removed = rule.camera_ids.length - names.length;
  if (removed) {
    names.push(
      removed === 1 ? 'a removed camera' : `${removed} removed cameras`,
    );
  }
  return <WordList items={names} joinedBy="or" />;
}
