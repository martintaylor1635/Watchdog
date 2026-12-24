import { render } from '@testing-library/react';
import type { AlertRule } from '../api/types';
import { RuleSentence } from './RuleSentence';

const cameraNames = new Map([
  ['gate', 'Front gate'],
  ['dock', 'Loading dock'],
]);

function sentenceFor(conditions: Partial<AlertRule>) {
  const rule: AlertRule = {
    id: 'r1',
    name: 'Rule',
    enabled: true,
    camera_ids: [],
    labels: [],
    plates: [],
    min_confidence: 0.5,
    cooldown_seconds: 30,
    ...conditions,
  };
  return render(<RuleSentence rule={rule} cameraNames={cameraNames} />)
    .container;
}

describe('RuleSentence', () => {
  it.each<[Partial<AlertRule>, string]>([
    [{}, 'Alert when anything is seen on any camera'],
    [{ labels: ['person'] }, 'Alert when a person is seen on any camera'],
    [
      { plates: ['*'], camera_ids: ['gate'] },
      'Alert when any number plate is read on Front gate',
    ],
    [
      {
        labels: ['truck', 'bus'],
        plates: ['AB12*'],
        camera_ids: ['dock', 'gate'],
      },
      'Alert when a truck or a bus with the number plate AB12* is seen on Loading dock or Front gate',
    ],
    [
      { camera_ids: ['gate', 'gone', 'lost'] },
      'Alert when anything is seen on Front gate or 2 removed cameras',
    ],
    [
      { plates: ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7'] },
      'Alert when the number plate A1, A2, A3, A4, A5 or 2 more is read on any camera',
    ],
  ])('describes %j', (conditions, sentence) => {
    expect(sentenceFor(conditions)).toHaveTextContent(sentence);
  });
});
