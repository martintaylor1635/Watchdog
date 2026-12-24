import { fitWall, scrollWall } from './wallLayout';

const GAP = 8;
/** What the page leaves for the wall in common windows. */
const laptop = { width: 1316, height: 804 };
const wideMonitor = { width: 2436, height: 1344 };
const uprightTablet = { width: 788, height: 1050 };
const sidewaysPhone = { width: 736, height: 318 };

describe('fitWall', () => {
  it.each([
    [1, 1],
    [2, 2],
    [3, 2],
    [4, 2],
    [7, 3],
    [9, 3],
    [16, 4],
  ])('fits %i cameras into a laptop window in %i columns', (count, columns) => {
    const layout = fitWall(count, laptop, GAP, false);

    expect(layout).toMatchObject({ columns, fits: true });
    const rows = Math.ceil(count / columns);
    const height = (layout.tileWidth * 9 * rows) / 16 + GAP * (rows - 1);
    expect(height).toBeLessThanOrEqual(laptop.height);
  });

  it.each([
    ['a wide monitor', 9, wideMonitor, 3],
    ['an upright tablet', 7, uprightTablet, 2],
  ])('uses the shape of %s', (_, count, area, columns) => {
    expect(fitWall(count, area, GAP, false)).toMatchObject({
      columns,
      fits: true,
    });
  });

  it('scrolls through larger tiles when fitting would make them tiny', () => {
    const layout = fitWall(8, sidewaysPhone, GAP, false);

    expect(layout).toEqual({ columns: 2, tileWidth: 364, fits: false });
  });

  it('accepts smaller tiles in full screen to keep every camera in view', () => {
    const layout = fitWall(8, sidewaysPhone, GAP, true);

    expect(layout.fits).toBe(true);
  });
});

it('scrollWall fills the width with the chosen number of columns', () => {
  const phone = { width: 390, height: 700 };

  expect(scrollWall(1, phone, 4).tileWidth).toBe(390);
  expect(scrollWall(2, phone, 4).tileWidth).toBe(193);
});
