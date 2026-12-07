/**
 * Scenery: ground/water/shore/canopy tiles, the letterbox tile and props (PRD §6.1, §7, Appendix B.4).
 *
 * How the game should render the map (see scenery-mapdemo.ts for a working example):
 *  - Ground: every cell gets tile-grass (variant picked by a seeded hash), tile-clover on some
 *    meadow cells, tile-forest-floor under the forest border.
 *  - Pond and canopy use a "dual grid": the Wang tiles sit on a grid offset by (-8, -8), 25×15 tiles.
 *    Tile (i, j) covers pixels x 16i-8 … 16i+7, y 16j-8 … 16j+7 and its corners are the map cells
 *    TL (i-1, j-1), TR (i, j-1), BL (i-1, j), BR (i, j). Bits: 1 TL, 2 TR, 4 BL, 8 BR.
 *    The drawn shoreline then follows the cell borders of the water cells.
 *  - tile-shore with mask 15 is identical to tile-water; mask 0 equals tile-grass variant 0.
 *  - tile-canopy goes in the front layer (after frogs); mask 0 is empty, skip it.
 */
import type { GeneratorModule } from '../lib/types.ts';
import { tileGenerators } from './scenery-tiles.ts';
import { propGenerators } from './scenery-props.ts';

export const module: GeneratorModule = {
  generators: { ...tileGenerators, ...propGenerators },
};
