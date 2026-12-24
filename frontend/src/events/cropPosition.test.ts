import { cropPosition } from './cropPosition';

const WIDE = 16 / 9;

describe('cropPosition', () => {
  it('centres the detection as far as the picture allows', () => {
    const inTheMiddle = { x1: 0.4, y1: 0.45, x2: 0.6, y2: 0.55 };
    const farLeft = { x1: 0, y1: 0, x2: 0.1, y2: 1 };
    const farRight = { x1: 0.9, y1: 0, x2: 1, y2: 1 };

    expect(cropPosition(inTheMiddle, WIDE, 1)).toBe('50% 50%');
    expect(cropPosition(inTheMiddle, 3 / 4, WIDE)).toBe('50% 50%');
    expect(cropPosition(farLeft, WIDE, 1)).toBe('0% 50%');
    expect(cropPosition(farRight, WIDE, 1)).toBe('100% 50%');
  });

  it('keeps the top of a detection that is taller than the frame', () => {
    const standing = { x1: 0.3, y1: 0.2, x2: 0.5, y2: 1 };

    // Half of the height is visible: from 0.2 to 0.7 of the picture.
    expect(cropPosition(standing, 1, 2)).toBe('50% 40%');
  });
});
