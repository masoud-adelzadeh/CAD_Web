# Antigravity 2D CAD Studio

Antigravity 2D CAD Studio is an open-source, browser-based 2D Computer-Aided Design (CAD) application engineered with TypeScript, HTML5 Canvas, and modern Web APIs. The engine provides an AutoCAD-style drafting interface with command-line input, dynamic HUD, coordinate parsing, object snapping, layout tabs, parametric structural steel catalogs, and standard DXF import/export.

---

## Architecture & Technology Stack

- **Core Runtime**: TypeScript (strict ESM), bundled via [Vite](https://vitejs.dev/).
- **Rendering**: Hardware-accelerated HTML5 2D Canvas supporting dual spaces (Model Space and Paper Space Layouts).
- **Computational Geometry**:
  - [`clipper2-js`](https://github.com/verds/clipper2-js): Polygon clipping, offsetting, boolean unions/intersections, and multi-region boundary staging for hatching.
  - [`@flatten-js/core`](https://github.com/alexbol99/flatten-js): Planar geometric primitives, analytical curve/line intersections, distance metrics, and ray casting.
  - [`dxf-parser`](https://github.com/gdsestimating/dxf-parser): AST parsing of ASCII DXF files into typed CAD entities.
- **Persistence & Storage**:
  - IndexedDB (`cad_autosave_db`): Automatic periodic state backups (every 60s and on drawing changes) with crash-recovery prompts.
  - `localStorage`: Non-critical UI settings and layer preferences safely wrapped with fallback error handling.
- **Testing**:
  - [Vitest](https://vitest.dev/): Automated unit tests verifying geometry routines and AISC steel cross-sectional tolerances.
  - [Playwright](https://playwright.dev/): End-to-end integration tests validating command execution, canvas interactions, and tool workflows.

---

## Installation & Development Setup

### Prerequisites
- Node.js (v18.0.0 or higher recommended)
- npm (v9.0.0 or higher)

### Quick Start
```powershell
# Install project dependencies
npm install

# Start local development server with Vite (Hot Module Replacement)
npm run dev

# Run automated unit tests with Vitest
npm test

# Build production bundle to dist/
npm run build

# Run end-to-end Playwright tests
npx playwright test
```

---

## Core Capabilities & Feature Overview

### 1. Drawing Primitives (Phase 0 & Phase 2)
- **Lines & Polylines**: `LINE` (`L`), `POLYLINE` (`PL`) with closed contours, line types, and segment midpoints.
- **Circles & Arcs**: `CIRCLE` (`C`, center-radius / center-diameter), `ARC` (`A`, 3-point arcs).
- **Rectangles & Polygons**: `RECTANGLE` (`REC`), `POLYGON` (`POL`, inscribed or circumscribed with $N \ge 3$ sides).
- **Curves & Fit Points**: `SPLINE` (`SPL`, Catmull-Rom cubic interpolation with fit points and curvature control), `ELLIPSE` (`EL`, major and minor axis).
- **Infinite Construction Lines**: `XLINE` (`XL`, infinite bidirectional line), `RAY` (semi-infinite unidirectional ray).
- **Point Entities**: `POINT` (`PO`, coordinates with configurable display styles via `PDMODE` and scale via `PDSIZE`).
- **Text & Multileaders**: `TEXT` (`T`, single/multiline with rotation and alignment), `LEADER` (multileader with dogleg shelf and text annotations).

### 2. Modify & Geometric Operations (Phase 1)
- **Trim & Extend**: `TRIM` (`TR`), `EXTEND` (`EX`) using analytical intersections with cutting/boundary edges.
- **Fillet & Chamfer**: `FILLET` (`F`, circular tangent blend with specified radius), `CHAMFER` (`CHA`, symmetric and asymmetric distance chamfers).
- **Transformations**: `MOVE` (`M`), `COPY` (`CO`), `ROTATE` (`RO`), `SCALE` (`SC`), `MIRROR` (`MI`, with live ghost preview and erase source prompt).
- **Array**: `ARRAY` (`AR`, rectangular matrix with configurable row/column counts and spacing).
- **Stretch**: `STRETCH` (`S`, crossing-window vertex selection to displace boundary points while preserving fixed vertices).
- **Break & Join**: `BREAK` (`BR`, split entity at selected points), `JOIN` (`J`, merge collinear lines or contiguous polylines).
- **Lengthen**: `LENGTHEN` (`LEN`, delta, percent, or total length modification).
- **Match Properties**: `MATCHPROP` (`MA`, copy layer, color, linetype, lineweight, and text styles between entities).
- **Align**: `ALIGN` (`AL`, 1-point translation or 2-point translation + rotation).
- **Explode & Erase**: `EXPLODE` (`X`, decompose compound entities, blocks, rectangles, and dimensions into elementary primitives), `ERASE` (`E`).

### 3. Planar Cross-Hatching (DCEL Multi-Region Engine)
- **Hatch Command**: `HATCH` (`H` / `BHATCH`).
- **Planar Arrangement Traversal**: Cycle discovery algorithm identifies closed loops formed by intersecting lines, polylines, circles, and arcs.
- **Additive Staging**: Click multiple disjoint or nested internal regions in a single session; commit all staged areas simultaneously with `Enter` or `Spacebar`.
- **Hatch Grips**: Centroid grip for translation; vertex and edge grips for boundary reshaping.
- **Patterns**: Standard vector hatch patterns (`ANSI31`, `ANSI32`, `SOLID`, `BRICK`, `DOTS`, `ANSI37`, `NET`, `CROSS`) with editable scale, angle, and opacity.

### 4. Precision Snapping & Coordinate Entry (Phase 2)
- **10 Object Snap Modes (OSNAP, `F3`)**:
  - `Endpoint` (`END`), `Midpoint` (`MID`), `Center` (`CEN`), `Geometric Center` (`GCEN`), `Quadrant` (`QUA`), `Intersection` (`INT`), `Perpendicular` (`PER`), `Tangent` (`TAN`), `Nearest` (`NEA`), `Node` (`NOD`).
- **Object Snap Tracking (OTRACK, `F11`)**: Align new points with horizontal and vertical tracking vectors from acquired snap points.
- **Polar Tracking (`F10`)**: Constrain cursor movement to angular increments ($15^\circ, 30^\circ, 45^\circ, 90^\circ$ or custom angle via `POLARANG`).
- **Universal Coordinate Parser**:
  - Absolute Cartesian: `#X,Y` or `X,Y`
  - Relative Cartesian: `@DX,DY`
  - Relative Polar: `@Distance<Angle`
  - Direct Distance Entry: Direction indicated by cursor, magnitude entered via keyboard.

### 5. Dimensioning & Inquiry Tools (Phase 2)
- **Dimensions**:
  - Linear Orthogonal: `DIMLINEAR` (`DLI`, horizontal or vertical).
  - Aligned: `DIMALIGNED` (`DAL`, true Euclidean length).
  - Angular: `DIMANGULAR` (`DAN`, vertex or two-line angle measurement).
  - Arc Length: `DIMARC` (`DAR`, length along circular arc).
  - Radial & Diameter: `DIMRADIUS` (`DRA`), `DIMDIAMETER` (`DDI`).
  - Ordinate: `DIMORDINATE` (`DOR`, X or Y datum coordinate annotations).
  - Chain & Reference: `DIMCONTINUE` (`DCO`), `DIMBASELINE` (`DBA`).
  - Grip System: 5-grip control points for witness origins, dimension lines, and annotation offsets.
- **Inquiry Commands**:
  - `DIST` (`DI`): Reports 2D distance, delta X, delta Y, and angle.
  - `AREA` (`AA`): Measure planar area and perimeter by picking points or selecting objects, with Add/Subtract region modes.
  - `LIST` (`LI`): Dumps detailed entity properties and bounding coordinates to the console.
  - `ID`: Inspects world coordinates at a picked point.
  - `DIVIDE` (`DIV`): Places evenly spaced point markers along an entity.
  - `MEASURE` (`ME`): Places point markers at fixed distance intervals along an entity.

### 6. File Formats & Persistence (Phase 3)
- **AutoCAD DXF**:
  - ASCII DXF export compliant with Release 2000 (`$ACADVER` `AC1015`).
  - Exports native entities: `LINE`, `LWPOLYLINE`, `CIRCLE`, `ARC`, `ELLIPSE`, `POINT`, `TEXT`, `HATCH`, `DIMENSION`, and `INSERT`.
  - Sets standard `$INSUNITS` header (0 = Unitless, 1 = Inches, 2 = Feet, 4 = Millimeters, 6 = Meters).
  - ASCII DXF import using `dxf-parser` with round-trip geometry fidelity.
- **DWG Conversion Assistant**:
  - Inspects binary `.dwg` file headers to determine the Autodesk version (`AC1015`, `AC1018`, `AC1024`, etc.).
  - Explains conversion requirements and guides users to export vector DXF files using external tools (such as the ODA File Converter), acknowledging that binary DWG files cannot be parsed natively in-browser without proprietary libraries.
- **SVG Vector Export/Import**: Formatted with real-world dimensions and bounding viewports.
- **Autosave & Crash Recovery**:
  - Persists snapshots to IndexedDB every 60 seconds and following structural drawing changes.
  - Detects previous unsaved sessions upon page load and presents a recovery dialog.
- **Drawing Units**: Standardized default units in millimeters (`mm`), with user switching between `mm`, `m`, `in`, `ft`, and `unitless`.

### 7. Paper Space & Layout Tabs (Phase 4)
- **Dual Space Workflow**:
  - Bottom tab bar with `Model` space and multiple Paper Space `Layout` tabs (`Layout1`, `Layout2`).
- **Standard Sheet Sizes**:
  - ISO A-Series: `A4` ($210 \times 297\text{ mm}$), `A3` ($297 \times 420\text{ mm}$), `A2` ($420 \times 594\text{ mm}$), `A1` ($594 \times 841\text{ mm}$), `A0` ($841 \times 1189\text{ mm}$).
  - ANSI Formats: `ANSI A` through `ANSI E`.
  - Architectural Formats: `Arch A` through `Arch E`.
  - Portrait and Landscape orientations.
- **Scaled Floating Viewports**:
  - Create rectangular viewports displaying model space content on the sheet.
  - Standard engineering scales: `1:1`, `1:10`, `1:20`, `1:50`, `1:100`, or custom zoom scale.
  - Double-click to activate/deactivate viewport for panning and zooming model content.
  - Viewport boundary grips for resizing display frames on the paper.
- **Title Block & Plotting**:
  - Insert standard architectural/engineering border and title block.
  - Vector plotting to PDF via browser print stylesheet (`@media print`) preserving exact millimeter lineweights.
  - Export to high-resolution PNG or SVG with white-paper color inversion (Color 7 rendered black).

### 8. AISC v16.0 Structural Steel Catalog (Phase 5)
- **Parametric Database**:
  - Wide Flange Beams (`W-Shapes`): From `W4x13` up to heavy structural columns (`W12x50`, `W24x76`, `W27x94`, `W30x108`, `W36x150`).
  - Hollow Structural Sections (`HSS`): Rectangular and square tubing (`HSS3x3` through `HSS12x12`).
  - Steel Pipes: Standard (`STD`), Extra Strong (`XS`), and Double-Extra Strong (`XXS`) from 2" to 12" NPS.
  - Channels (`C-Shapes`): `C4x5.4` through `C15x50`.
  - Angles (`L-Shapes`): Equal and unequal leg angles from `L2x2` to `L8x8`.
  - Structural Tees (`WT-Shapes`): Cut from wide flange sections (`WT4x9` through `WT12x25`).
- **Accuracy Verification**:
  - Nominal geometry parameters sourced from the AISC Steel Construction Manual (16th Edition).
  - Automated unit test suite verifies that parametric outline areas match published AISC nominal cross-sectional areas ($A$) within a 2.0% tolerance (accounting for corner radius and root fillet geometric idealizations).

---

## Command Reference

| Command / Alias | Description | Category |
|---|---|---|
| `L` / `LINE` | Create line segments | Draw |
| `PL` / `PLINE` | Create continuous polyline | Draw |
| `REC` / `RECTANGLE` | Create rectangle | Draw |
| `C` / `CIRCLE` | Create circle (Center-Radius / Diameter) | Draw |
| `A` / `ARC` | Create 3-point circular arc | Draw |
| `EL` / `ELLIPSE` | Create ellipse | Draw |
| `SPL` / `SPLINE` | Create Catmull-Rom spline | Draw |
| `POL` / `POLYGON` | Create regular polygon | Draw |
| `XL` / `XLINE` | Create infinite construction line | Draw |
| `RAY` | Create semi-infinite ray | Draw |
| `PO` / `POINT` | Create point entity | Draw |
| `H` / `HATCH` | Multi-region boundary cross-hatching | Draw |
| `T` / `TEXT` | Insert text annotation | Annotation |
| `LEADER` | Insert multileader callout | Annotation |
| `DLI` / `DIMLIN` | Linear orthogonal dimension | Dimension |
| `DAL` / `DIM` | Aligned linear dimension | Dimension |
| `DAN` / `DIMANG` | Angular dimension | Dimension |
| `DAR` / `DIMARC` | Arc length dimension | Dimension |
| `DRA` / `DIMRAD` | Radial dimension | Dimension |
| `DDI` / `DIMDIA` | Diameter dimension | Dimension |
| `DOR` / `DIMORD` | Ordinate datum dimension | Dimension |
| `DCO` / `DIMCONT` | Continue dimension from last witness line | Dimension |
| `DBA` / `DIMBASE` | Baseline dimension from origin | Dimension |
| `TR` / `TRIM` | Trim entity to cutting edges | Modify |
| `EX` / `EXTEND` | Extend entity to boundary edges | Modify |
| `F` / `FILLET` | Fillet intersection with arc | Modify |
| `CHA` / `CHAMFER` | Chamfer intersection with bevel | Modify |
| `M` / `MOVE` | Translate entities by displacement vector | Modify |
| `CO` / `COPY` | Duplicate entities | Modify |
| `RO` / `ROTATE` | Rotate entities about base point | Modify |
| `SC` / `SCALE` | Scale entities with respect to base point | Modify |
| `MI` / `MIRROR` | Reflect entities across symmetry axis | Modify |
| `S` / `STRETCH` | Stretch vertices within crossing window | Modify |
| `AR` / `ARRAY` | Generate rectangular repetition array | Modify |
| `BR` / `BREAK` | Break entity between two points | Modify |
| `J` / `JOIN` | Join contiguous segments into polyline | Modify |
| `LEN` / `LENGTHEN` | Lengthen or shorten entity | Modify |
| `MA` / `MATCHPROP` | Match properties between objects | Modify |
| `AL` / `ALIGN` | Align objects with source/destination points | Modify |
| `X` / `EXPLODE` | Explode compound blocks, rects, dimensions | Modify |
| `E` / `ERASE` | Delete selected objects | Modify |
| `DI` / `DIST` | Distance and angle inquiry | Inquiry |
| `AA` / `AREA` | Area and perimeter inquiry (Add/Subtract) | Inquiry |
| `LI` / `LIST` | List entity geometry data | Inquiry |
| `ID` | Display coordinate of picked point | Inquiry |
| `DIV` / `DIVIDE` | Place point markers at equal divisions | Inquiry |
| `ME` / `MEASURE` | Place point markers at interval distance | Inquiry |
| `B` / `BLOCK` | Create reusable named block definition | Blocks |
| `I` / `INSERT` | Insert block instance with scale/rotation | Blocks |
| `STL` / `STEEL` | AISC v16.0 Structural Steel Catalog | Engineering |
| `UNITS` | Drawing units and dimension formatting | Settings |
| `OSNAP` / `DS` | Drafting settings & snap configuration | Settings |
| `F3` | Toggle OSNAP master switch | Function Key |
| `F8` | Toggle Ortho mode lock | Function Key |
| `F9` | Toggle Grid snap | Function Key |
| `F10` | Toggle Polar tracking mode | Function Key |
| `F11` | Toggle Object Snap Tracking (OTRACK) | Function Key |
| `Ctrl+0` | Toggle Clean Screen mode | Viewport |
| `Ctrl+1` | Toggle Properties & Layers sidebar | Viewport |
| `Ctrl+P` | Plot drawing to PDF / Printer | Output |
| `Z` / `ZOOM` | Zoom Extents / Window | Viewport |

---

## Verification & Automated Testing

The codebase includes test suites spanning analytical geometry algorithms and structural section properties:

```powershell
# Execute Vitest test suite
$env:Path = "C:\Users\adelzadehm\nodejs;" + $env:Path; npm test
```

Expected output:
```
 ✓ tests/steel.test.ts (63 tests)
 ✓ tests/geometry.test.ts (18 tests)

 Test Files  2 passed (2)
      Tests  81 passed (81)
```

To run browser automation tests verifying UI interactions, layout switching, and command execution:
```powershell
$env:Path = "C:\Users\adelzadehm\nodejs;" + $env:Path; npx playwright test
```

---

## License

This project is licensed under the Apache 2.0 License.


## Online CAD Catalog Manager

The CAD Library panel adds manufacturer registration, catalog browsing, compatible public-catalog search, isolated 2D preview and unit-aware block insertion. See [the implementation and capability report](CATALOG-MANAGER.md) for supported formats, source configuration, the catalog protocol, verification, hosting requirements and deferred features. Personal libraries, local-folder indexing, shared permissions and 3D are deferred.
