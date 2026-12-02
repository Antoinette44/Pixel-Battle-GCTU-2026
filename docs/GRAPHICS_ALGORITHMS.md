# Graphics algorithms

**IMPLEMENTED** - The algorithms below are in [`public/raster.js`](../public/raster.js)
and are reused by the browser and server. They operate on integer pixel coordinates
and a row-major palette-index framebuffer. Canvas APIs are used to display the
resulting image, not to draw the geometric primitives.

| Algorithm | Purpose and implementation | Pixel Battle use | Relevant tests |
|---|---|---|---|
| DDA line | Steps along the larger axis, increments floating-point x/y, then rounds each point. Implemented by `dda()`. | Separate DDA tool, enabled only while a House Challenge is running. | [`dda.test.js`](../tests/dda.test.js), `raster.test.js`, House evaluator/server tests. |
| Bresenham line | Integer decision parameter chooses the next pixel across all octants. Implemented by `bresenham()`. | Line tool, connected pen strokes, polygon outlines, and eraser stroke path. | `raster.test.js`, `board.test.js`, `eraser.test.js`. |
| Midpoint circle | Advances through the first octant using an integer decision value and mirrors points through eight-way symmetry. `circle()` can draw an outline or horizontal spans for a filled disc. | Circle tool; filled option draws a disc. | `raster.test.js`, `house.test.js`. |
| Scan-line polygon fill | Finds edge intersections for each integer y scanline, sorts them and fills alternating spans (even-odd rule); the polygon outline is Bresenham. | Polygon tool; closed polygons are filled and outlined. | `raster.test.js`, `house.test.js`. |
| Queue flood fill | 4-connected queue traversal over pixels matching the seed colour, with an explicit size cap and optional rectangle clip. | Bucket tool; server clips it to the player's team zone when zones are enabled. | `raster.test.js`, `challenge.test.js`, `house.test.js`. |
| Xiaolin Wu line | Calculates subpixel coverage for the two neighbouring pixels at each step. `wuLine()` emits coverage; `Palette.blendIndex()` quantizes the blended RGB result back to a palette index. | Smooth Line tool. Every pixel has its own quantized colour in updates and history. | `raster.test.js`, `board.test.js`, `px-codec.test.js`. |

## Limits and validation

The raster module sets `maxPixels: 700`, `maxFill: 1500`, `maxPoly: 8`,
`maxRadius: 20` and `maxPathPoints: 700`. Input actions are normalized by
`normalise()` before application. Smooth Line uses per-pixel coverage and per-pixel
colour; it does not store partial alpha in the game framebuffer.

The House Challenge evaluator independently inspects active team actions and board
state. It uses geometric tolerances and minimum size/coverage requirements; see
[`lib/house-config.js`](../lib/house-config.js) and
[`lib/house-evaluator.js`](../lib/house-evaluator.js). It awards marks for qualifying
walls, roof, door, windows, sun and algorithm demonstrations. It does not accept a
score submitted by a browser.

All six listed algorithms are verified in the source. The UI's algorithm lab is an
additional browser page; it is not a second authoritative game engine.
