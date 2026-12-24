export interface Size {
  width: number;
  height: number;
}

export interface WallLayout {
  columns: number;
  tileWidth: number;
  /** Whether the tiles are sized to be in view all at once. */
  fits: boolean;
}

const TILE_ASPECT = 16 / 9;
/** Below this, tiles are too small to watch, so the page scrolls instead. */
const MIN_TILE_WIDTH = 280;
/** In full screen seeing everything matters more than the size of each tile. */
const MIN_FULLSCREEN_TILE_WIDTH = 160;
/** Width to aim for once the wall has to scroll anyway. */
const SCROLLING_TILE_WIDTH = 360;
/** How much smaller tiles may be for the sake of fewer, better filled rows. */
const ACCEPTABLE_SHRINK = 0.92;

/**
 * Chooses the columns that show all cameras at once as large as possible, or a
 * comfortable tile size to scroll through when they would become too small.
 */
export function fitWall(
  count: number,
  area: Size,
  gap: number,
  fullscreen: boolean,
): WallLayout {
  const tileWidths = Array.from({ length: count }, (_, index) =>
    fittingTileWidth(count, index + 1, area, gap),
  );
  const largest = Math.max(...tileWidths);
  if (largest < (fullscreen ? MIN_FULLSCREEN_TILE_WIDTH : MIN_TILE_WIDTH)) {
    const columns = Math.floor(
      (area.width + gap) / (SCROLLING_TILE_WIDTH + gap),
    );
    return scrollWall(Math.max(1, columns), area, gap);
  }
  const columns =
    tileWidths.findLastIndex((width) => width >= largest * ACCEPTABLE_SHRINK) +
    1;
  const tileWidth = fittingTileWidth(count, columns, area, gap);
  return { columns, tileWidth, fits: true };
}

/** A fixed number of columns, as wide as the area allows. */
export function scrollWall(
  columns: number,
  area: Size,
  gap: number,
): WallLayout {
  return { columns, tileWidth: columnWidth(columns, area, gap), fits: false };
}

function columnWidth(columns: number, area: Size, gap: number): number {
  return (area.width - gap * (columns - 1)) / columns;
}

/** Whole pixels, so that rounding never makes the page scroll. */
function fittingTileWidth(
  count: number,
  columns: number,
  area: Size,
  gap: number,
): number {
  const rows = Math.ceil(count / columns);
  const rowHeight = (area.height - gap * (rows - 1)) / rows;
  return Math.floor(
    Math.min(columnWidth(columns, area, gap), rowHeight * TILE_ASPECT),
  );
}
