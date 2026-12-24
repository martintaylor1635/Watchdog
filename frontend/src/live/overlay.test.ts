import { boxToCanvas, fitContain, type Rect } from './overlay';

function expectRect(actual: Rect, expected: Rect) {
  for (const key of ['x', 'y', 'width', 'height'] as const) {
    expect(actual[key], key).toBeCloseTo(expected[key]);
  }
}

describe('box geometry on a letterboxed canvas', () => {
  it('offsets and scales boxes into the image between bars above and below', () => {
    const image = fitContain(1920, 1080, 1000, 1000);
    expectRect(image, { x: 0, y: 218.75, width: 1000, height: 562.5 });

    const box = boxToCanvas({ x1: 0.5, y1: 0, x2: 1, y2: 0.5 }, image);

    expectRect(box, { x: 500, y: 218.75, width: 500, height: 281.25 });
  });

  it('offsets and scales boxes into the image between side bars', () => {
    const image = fitContain(1080, 1920, 1600, 900);
    expectRect(image, { x: 546.875, y: 0, width: 506.25, height: 900 });

    const box = boxToCanvas({ x1: 0.2, y1: 0.5, x2: 0.4, y2: 1 }, image);

    expectRect(box, { x: 648.125, y: 450, width: 101.25, height: 450 });
  });
});
