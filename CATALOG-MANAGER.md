# Online CAD Catalog Manager — implemented scope

This stage implements the approved **online-first** workflow. Personal libraries,
local-folder indexing, persistent CAD-file caches, desktop packaging, shared
libraries, and 3D workspaces are deferred. Source settings are browser preferences;
they are not a personal geometry library.

## End-user workflow

1. Open **CAD Library** in the header. Its panel uses the existing docking,
   floating, resizing, and layout-preference system.
2. Search the manufacturer directory or select a category such as **Mass Timber**.
   Select a supplier, then **Open supplier catalog**. Browsing opens a separate
   tab, keeping login and commercial downloads on the supplier's website.
3. Download CAD under the supplier's terms. In CAD Library, select its source,
   enter the product name, part number, product-page URL and revision, then choose
   the downloaded DXF, flattened SVG, or native component JSON. This file remains
   temporary; it is not indexed into a personal library.
4. Review the actual 2D canvas preview. Drag to pan, scroll to zoom, fit the bounds,
   and toggle preview layers. Preview/import does not alter the drawing or history.
5. Confirm source geometry units and converted dimensions. Unknown units require
   selection. SVG physical viewport lengths are normalized to millimetres, with
   original units recorded. Select insertion origin, rotation, optional user scale,
   drawing layer, repeat and optional explode. Confirm permitted use and units.
6. Choose **Insert at cursor**, then click an OSNAP point or enter `x,y`. Escape
   cancels or ends repeat insertion. Each placement is undoable. The block and
   product provenance are embedded in native drawing JSON and recovery data;
   previously inserted parts do not depend on the source remaining online.

`unitless` drawing units cannot be converted automatically: set physical drawing
units first. Source units support mm, cm, m, inches and feet. Optional user scaling
is separate from automatic unit conversion. Converted bounds are shown before
rotation. Original source layers are inspectable in preview; insertion assigns
geometry to the chosen drawing layer, leaving existing layer settings untouched.

## Sources, capabilities and commercial access

**Add manufacturer / catalog** supports a name, public HTTPS URL, built-in or
user-defined category, description and source type. Sources can be edited or
removed, survive reload, and reject duplicate URLs. Removing a source does not
remove inserted geometry.

- **Manufacturer website**: catalog browsing and assisted file import only.
  Registration is never proof of a connected API. Availability, formats, sign-in,
  regional suitability, licensing and downloads remain the supplier's responsibility.
- **Public JSON catalog**: connection is unverified until a successful, validated
  request. Loaded metadata is searchable by name, part number, manufacturer,
  material, connection type and description; filters include category, manufacturer,
  format, units and declared width. Results are paginated. Source-provided
  dimensions/specifications remain source claims, distinct from parsed geometry.
  Each supported asset has a download link and on-demand preview/import action.
- **Authenticated external APIs**: **not implemented or labelled connected**.
  No credential fields, vendor API tokens or supplier secrets are stored in the
  frontend. A provider-specific server adapter and credential provisioning need a
  separate approved stage. No manufacturer has been verified against this app's
  public JSON protocol; automated connection tests use clearly identified fixtures.

The directory includes McMaster-Carr, MISUMI, Hilti, TraceParts, 3Dfindit/CADENAS,
3D ContentCentral, MTC Solutions, Rothoblaas, Simpson Strong-Tie, Nordic Structures,
Element5, Stora Enso, BIMobject and CADdetails. These entries are **website links**,
not fabricated product datasets or integrations. Some sites require sign-in, offer
only unsupported formats, or may be unavailable from a given network.

Primary references consulted for directory scope include
[McMaster CAD](https://www.mcmaster.com/cad-models/),
[McMaster API](https://www.mcmaster.com/help/api/),
[MTC APEX resources](https://mtcsolutions.com/products/apex-overview/),
[Simpson BIM/CAD](https://www.strongtie.co.uk/en-UK/bim-cad-library),
[Nordic products](https://www.nordic.ca/en/products),
[Element5](https://elementfive.co/), and
[Stora Enso mass timber](https://www.storaenso.com/en/products/mass-timber-construction).
No commercial geometry or capacities are bundled. Generic timber templates are
not part of this online-catalog stage.

## Public catalog protocol v1

A supplier or approved catalog publisher can host a data-only manifest such as:

```json
{
  "schema": "antigravity-catalog/v1",
  "components": [{
    "id": "publisher-stable-product-id",
    "name": "Publisher product name",
    "manufacturer": "Publisher manufacturer",
    "partNumber": "Publisher part number",
    "category": "Mass Timber",
    "description": "Publisher description",
    "material": "Publisher material designation",
    "connectionType": "Publisher connection type",
    "revision": "Publisher revision",
    "units": "mm",
    "dimensions": {"width": 100, "height": 50},
    "productUrl": "https://catalog.example/product",
    "license": "Publisher-supplied permitted use statement",
    "specifications": {"reference": "Publisher documentation reference"},
    "assets": [{"format": "dxf", "url": "https://catalog.example/product.dxf"}]
  }]
}
```

The example is **schema documentation only**, not a manufacturer product or an
engineering specification. URLs must be absolute public HTTPS URLs. IDs must be
unique within a source; source/component IDs plus revision and content hash are
retained on insertion. Missing/unknown units are not inferred from category,
manufacturer, filename or apparent dimensions.

The manifest and CAD asset hosts must allow browser CORS GET requests, e.g.
`Access-Control-Allow-Origin: https://your-cad-host.example`. JSON need not follow
an invented search URL: it is loaded explicitly, then searched locally as metadata.
Redirected downloads are rejected; register the final public URL or use assisted
import. HTML pages and arbitrary API payloads are not catalogs. STEP/IFC/STL and
other advertised assets can be opened/downloaded on their supplier site, but are
not represented as editable 2D CAD.

HTTP errors, authentication failures, CORS/connection failures, invalid versions,
duplicate IDs, file limits, cancellation and 15-second timeouts produce feedback.
No silent scraping, credential forwarding, plugin execution or drawing uploads
are performed. Downloads are initiated by explicit user actions; startup does not
contact suppliers. Browser requests omit credentials and referrers.

## Import support and limits

The catalog importer is separate from the established drawing importer, which is
unchanged. It reuses the installed `dxf-parser`, existing entity bounds, block
expansion, unit-scaling and translation utilities, rendering, insertion entities,
OSNAP, history, and drawing recovery. It fails the whole component rather than
silently accepting partial/incorrect geometry.

- **DXF**: flat XY LINE, LWPOLYLINE/POLYLINE (including bulges), CIRCLE, ARC,
  POINT, TEXT, full ELLIPSE, and finite acyclic uniformly scaled INSERT definitions.
  Blocks are validated and flattened into a self-contained component, which is
  inserted as a new block. Nonuniform/array inserts, 3D/extrusion planes, MTEXT,
  DIMENSION, HATCH, SPLINE/NURBS and other unsupported entities require conversion
  to supported outlines. Unused unsupported block geometry can also reject a file.
- **SVG**: line, sharp rectangle, circle, ellipse, polyline/polygon, and M/L/H/V/Z
  paths with circular A segments. Physical viewport units and uniform viewBox
  scaling are supported. Curves, transforms, nested viewports, clipping, masks,
  CSS transforms, rounded rectangles, images, references, scripts and unknown
  elements are rejected. There is no raw SVG DOM insertion or external-resource
  loading. Use flattened outlines for complex SVGs.
- **Native component JSON**: `schema: "antigravity-component/v1"`, physical `units`,
  and an `entities` array of the corresponding native 2D primitives. Entity fields
  are rebuilt from a whitelist. Nested blocks, plugins and arbitrary fields are
  not executed or retained. This is a component exchange format, not an entire
  existing CAD drawing JSON or a ZIP library package.
- File limit 8 MiB; manifest limit 4 MiB / 5,000 components; at most eight assets
  per component; 200 sources; 20,000 loaded component metadata records per session;
  10,000 geometry entities, 50,000 polyline vertices, 200 layers and 12 nested DXF
  block levels. Finite coordinate/bounds limits apply. Geometry parsing is bounded
  and on demand, currently on the main thread; worker parsing is future work.

The preview is actual editable 2D geometry, not a 3D solid viewer. File source
geometry and metadata are not cached in IndexedDB or a personal library. Metadata
lists and one active preview are held in session memory. Drawing geometry remains
self-contained. Native JSON/recovery preserve provenance; DXF exchange preserves
supported geometry but does not currently carry the catalog metadata.

## Architecture and revision behavior

- `src/catalog/model.ts`: versioned source/component schemas, source registry,
  session component registry, adapter registry, safe public fetch and unit converter.
- `directory.ts`: configurable initial website directory, with no product claims.
- `import.ts`: versioned CAD adapter registry and isolated parsers/limits.
- `preview.ts`: independent canvas pan/zoom/bounds/layer preview.
- `insertion.ts`: unit-aware block placement through the existing workflow,
  undoable insertion and provenance snapshots.
- `panel.ts`: manufacturer/source wizard, catalog search and assisted import UI.

Provenance stores supplier/product reference, part number, revision, source units,
original SVG physical units when known, conversion factor, optional user scale,
format, representation, material/specifications, timestamp and source content
SHA-256. Both library approval and engineering verification remain **Not evaluated**.
A manifest cannot grant approval. Source refresh never changes drawing entities or
block definitions. Reimporting is explicit; automatic update/replacement,
revision-diff UI and an approval workflow are not claimed.

Future authenticated CatalogAdapters should run against a separately secured
backend. Team/company ownership, authorization, audit, sync conflict resolution,
permissions, persistent revision services and real 3D formats remain future stages.
There are no placeholder operational sharing/approval buttons.

## Hosting and rollback

No new dependencies, services, containers, credentials, public endpoints or live
routing changes are introduced by this development stage. The single-file build
still packages without dynamic chunks. Its existing bundle-size advisory remains.

After explicit deployment approval, v2 hosting uses `connect-src https:` to permit
user-initiated public catalog fetches. The original root retains its prior CSP. The local verification
server uses `connect-src https:`; scripts remain constrained by their exact hash,
script attributes are blocked, and external images/scripts/objects remain blocked.
This enables user-configured public catalogs rather than opening a server proxy.
Deployment updated only v2 HTML, its module hash and `connect-src`; exact public
HTML/CSP and unchanged root HTML/routing were verified. All 16 catalog workflow
tests passed through public HTTPS with isolated storage and provider fixtures.

Before changes, source files were saved in `deployment/catalog-before.zip`, CRC
verified. New catalog modules are isolated; restoring those backed-up files returns
the source integration to the previous build. The previous immutable live HTML/config are retained in a verified application
rollback archive; see `deployment/V2-DEPLOYMENT.md` for the exact rollback. No Git commit or push is included in this
implementation request.

## Verification

Baseline: 97 unit tests and 75 browser regressions passed before development.
The expanded full suite passed 102 unit tests and 91 browser checks during
implementation. Final build verification and evidence are recorded in
`deployment/evidence/catalog-validation.json` and `catalog-*-final.log`.

Catalog-specific browser coverage includes source add/edit/remove/reload,
capability labels, permitted-download-assisted import, actual public-protocol
request handling with intercepted HTTPS fixtures, search/filter, mm/in/cm/SVG
conversion, missing units, invalid/hostile files, authentication errors, cancellation,
canvas pan/zoom/layers, narrow docking, mouse OSNAP, repeated/rotated placement,
explode, native recovery, undo/redo, revision pinning and offline drawing editing.
Public supplier authentication/download integration is not tested or claimed.
