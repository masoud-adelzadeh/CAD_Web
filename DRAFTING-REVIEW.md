# 2D drafting review

Local candidate `v2-6ef91f81eb0a` builds on the online catalog edition. No service configuration, project dependencies or native drawing schema changed. The packaged page is in `deploy/v2/index.html`.

## Try the commands

Enter each item in a row separately. Press Enter after each command or coordinate.

| Workflow | Input | Expected geometry |
| --- | --- | --- |
| Diameter | `C` → `10,5` → `D` → `40` | Center (10, 5), radius 20 |
| Three-point arc | `A` → `0,0` → `@10,10` → `@10,-10` | Clockwise upper semicircle, radius 10 |
| Rotated ellipse | `EL` → `20,30` → `@60<90` → `15` | Vertical first radius 60, horizontal second radius 15 |
| One-point override | With F3 off, enter `L` → `END`, then click near an endpoint | Only the first pick uses endpoint snapping |
| Rounded rectangle | Set FILLET radius 10, use `F` → `P` and pick a 100 × 100 square. Use `O` → `5`, pick an edge and click outside | Four radius 15 corners, perimeter 414.25, area 11906.86 |
| Arc dimension | Use `DAR`, pick a curved polyline segment, click inside or outside | Dimension follows the selected sweep and side |
| Cut an opening | Select two crossing lines, enter `TR`, click the polyline between them | Both remaining pieces keep their other edges. Undo restores the original |

## Scope of the changes

- Snap and selection now use the angular extent of an arc. Crossing a hollow outline requires actual contact. Block picks inspect transformed geometry. Intersection candidates are filtered to the pick aperture.
- JOIN retains circular arcs. TRIM and BREAK split paths by distance along each segment. EXTEND can reach distant boundaries and extend a curved end. CHAMFER accepts adjacent straight edges of a single rectangle or polyline. The modifying commands stage changes before recording undo.
- DIVIDE and MEASURE use circular lengths and include the closing segment. MEASURE starts from the nearer end on open curves. The marker limit is 10,000 per command. Canceling either prompt creates no points.
- Properties reports arc lengths, closed polyline areas, angles and ordinate measurements. Angular, radial and arc-length dimensions transform around their centers. Orthogonal linear dimension rotations preserve the dimension line position.
- Full ellipses use radians internally. The main drawing importer and exporter handle rotated ellipses in DXF and the editor's own SVG rotation syntax. The separate catalog SVG importer retains its stricter rules.

## Remaining limits and priorities

1. Keep native CAD JSON as the master drawing. DXF and SVG exchange still needs external CAD interoperability testing, especially for non-linear dimensions, hatches, nested blocks and partial ellipses. This pass tested editor round trips. No native DWG support was added.
2. Rounded offsets support tangent joins on open chains and convex closed outlines. Non-tangent joins, collapsed radii and concave closed curved outlines are refused. Open paths do not include general self-intersection cleanup. CHAMFER requires straight sides. Splines and some ellipse snap modes use sampled segments.
3. General oblique projected dimensions, persistent dimensional constraints and automatic reassociation of annotations or hatches after a split remain outside this pass. Check annotations on edited boundaries. Large all-boundary trims need further performance testing.
4. Verification covers local 2D workflows. There is no claim of full AutoCAD compatibility, direct comparison against a commercial CAD installation, or certification for engineering use.

## Reproduce locally

From `review-v2`, with dependencies installed, run the following.

```sh
npm run build
python3 package-static.py
npm test -- --maxWorkers=1 --minWorkers=1
node node_modules/@playwright/test/cli.js test --config parity.config.ts
```

The alternate Playwright configuration uses the installed Brave executable with the Chromium sandbox enabled and a temporary loopback server on port 18945. The original Chromium executable failed to start on this host because it requires newer glibc symbols. The baseline ran 102 unit tests successfully and passed 90 of 91 browser tests in Brave. The remaining catalog test previously clicked an ambiguous selector before the product arrived. It now waits for the named product and still checks that revision refresh preserves the original drawing.

The verified pre-review source and packaged page are in `../deployment/before-curve-review.zip`. To revert, compare changed source files against the archive in a separate directory, restore only the reviewed changes and rebuild. No live rollback is needed.

## Final verification

TypeScript, Vite and single-file packaging passed. Vite warned about the size of the bundled JavaScript. The HTML SHA-256 is `6ef91f81eb0a9f323e5949cd9af60cd2b1640b97d268b50ae5b3ed449b928e1a`.

The final build passed 110 unit tests. The browser run passed 105 of 106 checks, including all 91 existing tests. The new grip test had omitted its curve from the drawing collection. After correcting only that fixture, all 15 new browser tests passed on the same HTML, including the unchanged assertion for a 10-unit move. This gives 106 distinct passing browser checks across the two runs. See `../deployment/evidence/curve-review-unit.log`, `curve-review-browser.log` and `curve-review-rerun.log`.
