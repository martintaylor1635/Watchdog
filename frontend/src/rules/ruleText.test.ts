import { durationText, labelWithArticle } from './ruleText';

describe('durationText', () => {
  it.each([
    [0, '0 s'],
    [0.5, '0.5 s'],
    [30, '30 s'],
    [90, '1 min 30 s'],
    [90.1, '1 min 30.1 s'],
    [600, '10 min'],
    [5400, '1 h 30 min'],
    [86400, '24 h'],
  ])('writes %d seconds as %s', (seconds, text) => {
    expect(durationText(seconds)).toBe(text);
  });
});

describe('labelWithArticle', () => {
  it.each([
    ['person', 'a person'],
    ['elephant', 'an elephant'],
    ['license_plate', 'a number plate'],
    ['fire_truck', 'a fire truck'],
  ])('writes %s as %s', (label, text) => {
    expect(labelWithArticle(label)).toBe(text);
  });
});
