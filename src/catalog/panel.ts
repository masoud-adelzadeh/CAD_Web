import { cad } from '../state';
import { manufacturerDirectory } from './directory';
import { CATEGORIES, UNIT_MM, LibrarySourceRegistry, ComponentRegistry, CatalogAdapterRegistry, publicManifestAdapter, publicURL, sourceDefinition, cleanText, fetchPublicText, unitFactor, type LibrarySource, type CatalogComponent, type PhysicalUnit } from './model';
import { importAdapters, type PreparedGeometry } from './import';
import { PreviewService } from './preview';
import { BlockInsertionService } from './insertion';
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  return n;
};
const option = (value: string, text = value) => {
  const n = el('option', text);
  n.value = value;
  return n;
};
const link = (text: string, url: string) => {
  const a = el('a', text);
  a.href = publicURL(url);
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.referrerPolicy = 'no-referrer';
  return a;
};
export function createCatalogPanel(): HTMLElement {
  const root = el('div');
  root.className = 'catalog-manager';
  root.innerHTML = `
 <div class="catalog-top"><strong>Online CAD Catalogs</strong><span id="catalogNetwork"></span><button type="button" id="catalogAddSource">+ Add manufacturer / catalog</button></div>
 <p class="catalog-note">Browse supplier catalogs, or connect a public compatible catalog. Download a permitted 2D CAD file, preview it, confirm units, then insert. No drawings are sent to suppliers.</p>
 <form id="catalogSourceForm" hidden class="catalog-form">
 <strong id="catalogSourceHeading">Add source</strong>
 <label>Manufacturer / catalog name<input id="catalogSourceName" required maxlength="100"></label>
 <label>Website or catalog URL<input id="catalogSourceURL" type="url" placeholder="https://manufacturer.example/catalog" required></label>
 <label>Source type<select id="catalogSourceKind"><option value="website">Manufacturer website — browse and import</option><option value="manifest">Public JSON catalog — antigravity-catalog/v1</option></select></label>
 <label>Category<input id="catalogSourceCategory" list="catalogCategories" value="General hardware" maxlength="80"></label>
 <label>Description<textarea id="catalogSourceDescription" maxlength="1000"></textarea></label>
 <p class="catalog-note">A website URL does not enable product search. Public JSON catalogs require CORS access and the documented catalog schema. Authenticated supplier APIs require a separately approved backend adapter; do not enter passwords or API keys.</p>
 <div class="catalog-actions"><button type="submit">Save source</button><button type="button" id="catalogSourceCancel">Cancel</button></div></form>
 <datalist id="catalogCategories"></datalist>
 <div class="catalog-filters"><label>View<select id="catalogView"><option value="sources">Manufacturers</option><option value="components">All Components (loaded catalogs)</option></select></label><label>Category<select id="catalogCategory"><option value="">All categories</option></select></label><label>Search<input id="catalogSearch" type="search" placeholder="Name, part number, material…"></label></div>
 <div id="catalogComponentFilters" hidden class="catalog-filters"><label>Manufacturer<input id="catalogManufacturer" type="search"></label><label>Format<select id="catalogFormat"><option value="">All formats</option><option>dxf</option><option>svg</option><option value="json">Native component</option></select></label><label>Units<select id="catalogUnitFilter"><option value="">All units</option></select></label><label>Min. width (source units)<input id="catalogMinWidth" type="number" min="0" step="any"></label><label>Max. width (source units)<input id="catalogMaxWidth" type="number" min="0" step="any"></label></div>
 <div id="catalogStatus" role="status" aria-live="polite"></div><button type="button" id="catalogCancelNetwork" hidden>Cancel download</button>
 <div class="catalog-columns"><section class="catalog-results" aria-label="Catalog results"><div id="catalogResults"></div><button type="button" id="catalogMore" hidden>Show more</button></section>
 <section class="catalog-detail" aria-label="Component details"><div id="catalogSourceDetail"></div>
 <form id="catalogAssisted" class="catalog-form"><strong>Import downloaded manufacturer CAD</strong><label>Manufacturer source<select id="catalogImportSource"></select></label><label>Product name<input id="catalogProductName" maxlength="150"></label><label>Part number<input id="catalogPartNumber" maxlength="100"></label><label>Product page URL (optional)<input id="catalogProductURL" type="url"></label><label>Revision<input id="catalogRevision" maxlength="100" placeholder="Unspecified"></label><label>Downloaded 2D CAD<input id="catalogFile" type="file" accept=".dxf,.svg,.json"></label><p class="catalog-note">Temporary import for this drawing, not a personal library. Choose DXF, flattened SVG or native component JSON. DWG and 3D formats need conversion.</p></form>
 <div id="catalogProductDetail"></div><canvas id="catalogPreview" aria-label="2D component preview — drag to pan, scroll to zoom" tabindex="0"></canvas><button type="button" id="catalogFit">Fit preview</button><div id="catalogPreviewLayers"></div>
 <form id="catalogInsertForm" class="catalog-form" hidden><strong>Validate and insert</strong><p id="catalogDetectedUnits"></p>
 <label>Source units<select id="catalogSourceUnits"><option value="">Confirm source units…</option></select></label>
 <label>Insertion origin<select id="catalogOrigin"><option value="source">File origin (0, 0)</option><option value="lower">Lower-left bounds</option><option value="center">Bounds centre</option><option value="custom">Custom point</option></select></label>
 <div class="catalog-filters"><label>Origin X<input id="catalogOriginX" type="number" value="0" step="any"></label><label>Origin Y<input id="catalogOriginY" type="number" value="0" step="any"></label></div>
 <label>Optional user scale<input id="catalogScale" type="number" min="0.000001" max="1000000" value="1" step="any" required></label><label>Rotation (degrees)<input id="catalogRotation" type="number" value="0" step="any" required></label><label>Drawing layer<select id="catalogLayer"></select></label>
 <output id="catalogConverted"></output>
 <label class="catalog-check"><input id="catalogUnitsConfirmed" type="checkbox" required>I confirm the source units and converted dimensions.</label>
 <label class="catalog-check"><input id="catalogPermission" type="checkbox" required>I have permission to use this CAD file under the supplier’s terms.</label>
 <label class="catalog-check"><input id="catalogRepeat" type="checkbox">Repeat insertion</label><label class="catalog-check"><input id="catalogExplode" type="checkbox">Explode on insertion</label>
 <button id="catalogInsert" type="submit">Insert at cursor</button><p class="catalog-note">Library and engineering approval: Not evaluated. Inserted geometry is embedded in your drawing and pinned to this imported revision.</p></form>
 </section></div>`;
  const q = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>('#' + id)!;
  const input = (id: string) => q<HTMLInputElement>(id), select = (id: string) => q<HTMLSelectElement>(id);
  const sources = new LibrarySourceRegistry(manufacturerDirectory), components = new ComponentRegistry(), adapters = new CatalogAdapterRegistry();
  adapters.register(publicManifestAdapter);
  const health = new Map<string, string>(), preview = new PreviewService(q<HTMLCanvasElement>('catalogPreview'));
  let selected: CatalogComponent | null = null, prepared: PreparedGeometry | null = null, rawText = '', pageSize = 40, editingId = '', currentSource = '';
  let controller: AbortController | null = null, requestId = 0;
  const status = (message: string, error = false) => {
    q('catalogStatus').textContent = message;
    q('catalogStatus').classList.toggle('catalog-error', error);
  };
  const protect = (fn: () => void | Promise<void>) => () => {
    try {
      Promise.resolve(fn()).catch(e => status(e.message || 'Action failed.', true));
    } catch (e) {
      status((e as Error).message, true);
    }
  };
  const network = () => {
    q('catalogNetwork').textContent = navigator.onLine ? 'Online' : 'Offline — catalog requests unavailable';
  };
  window.addEventListener('online', network);
  window.addEventListener('offline', network);
  network();
  const categories = () => {
    const chosen = select('catalogCategory').value, all = [...new Set([...CATEGORIES, ...sources.sources.map(s => s.category), ...components.all().map(c => c.category)])];
    select('catalogCategory').replaceChildren(option('', 'All categories'), ...all.map(c => option(c)));
    select('catalogCategory').value = chosen;
    q('catalogCategories').replaceChildren(...all.map(c => option(c)));
  };
  for (const id of ['catalogSourceUnits', 'catalogUnitFilter']) select(id).append(...Object.keys(UNIT_MM).map(u => option(u)));
  const updateSources = () => {
    const old = select('catalogImportSource').value;
    select('catalogImportSource').replaceChildren(...sources.sources.map(s => option(s.id, s.name)));
    select('catalogImportSource').value = sources.sources.some(s => s.id === old) ? old : sources.sources[0]?.id || '';
    categories();
  };
  const clearPreview = (clearDetails = true) => {
    prepared = null;
    rawText = '';
    preview.set(null);
    q('catalogInsertForm').hidden = true;
    q('catalogPreviewLayers').replaceChildren();
    if (clearDetails) q('catalogProductDetail').replaceChildren();
  };
  const busy = async<T>(fn: (signal: AbortSignal) => Promise<T>): Promise<T> => {
    controller?.abort();
    controller = new AbortController();
    const own = controller, id = ++requestId, timer = setTimeout(() => own.abort('timeout'), 15000);
    q('catalogCancelNetwork').hidden = false;
    try {
      const result = await fn(own.signal);
      if (id !== requestId) throw Error('Request superseded.');
      return result;
    } finally {
      clearTimeout(timer);
      if (id === requestId) {
        q('catalogCancelNetwork').hidden = true;
        controller = null;
      }
    }
  };
  q('catalogCancelNetwork').onclick = () => {
    controller?.abort();
    status('Download cancelled.');
  };
  function sourceDetail(s: LibrarySource) {
    currentSource = s.id;
    select('catalogImportSource').value = s.id;
    q('catalogSourceDetail').replaceChildren(el('h3', s.name), el('p', s.description), el('p', s.kind === 'website' ? 'Catalog browsing / manual import. No connected API.' : health.get(s.id) || 'Public catalog — not connected or verified yet.'), link('Open supplier catalog ↗', s.url));
    if (s.kind === 'manifest') {
      const load = el('button', 'Load / refresh online catalog');
      load.type = 'button';
      load.onclick = protect(async () => {
        status('Loading catalog…');
        try {
          const items = await busy(signal => adapters.get(s.kind).load(s, signal));
          if (!sources.sources.some(x => x.id === s.id)) return;
          components.replace(s.id, items);
          health.set(s.id, `Connected public catalog · ${items.length} products · verified ${new Date().toLocaleTimeString()}`);
          categories();
          select('catalogView').value = 'components';
          select('catalogCategory').value = '';
          input('catalogSearch').value = '';
          sourceDetail(s);
          render();
          status(health.get(s.id)!);
        } catch (e) {
          health.set(s.id, 'Unavailable — connection not verified');
          sourceDetail(s);
          throw Error((e as Error).name === 'AbortError' ? 'Catalog cancelled or timed out. Retry, or open the catalog website.' : (e as Error).message + ' Browser CORS access and HTTPS connectivity are required.');
        }
      });
      q('catalogSourceDetail').append(load);
    }
    const edit = el('button', 'Edit source'), remove = el('button', 'Remove source');
    edit.type = remove.type = 'button';
    edit.onclick = () => showSourceForm(s);
    remove.onclick = protect(() => {
      if (!window.confirm(`Remove ${s.name} from the directory? Inserted drawing geometry will remain.`)) return;
      sources.remove(s.id);
      components.remove(s.id);
      health.delete(s.id);
      controller?.abort();
      q('catalogSourceDetail').replaceChildren();
      updateSources();
      render();
    });
    q('catalogSourceDetail').append(edit, remove);

  }
  function showSourceForm(source?: LibrarySource) {
    editingId = source?.id || '';
    q('catalogSourceHeading').textContent = source ? 'Edit source' : 'Add source';
    input('catalogSourceName').value = source?.name || '';
    input('catalogSourceURL').value = source?.url || '';
    select('catalogSourceKind').value = source?.kind || 'website';
    input('catalogSourceCategory').value = source?.category || 'General hardware';
    q<HTMLTextAreaElement>('catalogSourceDescription').value = source?.description || '';
    q('catalogSourceForm').hidden = false;
    input('catalogSourceName').focus();
  }
  q('catalogAddSource').onclick = () => showSourceForm();
  q('catalogSourceCancel').onclick = () => {
    q('catalogSourceForm').hidden = true;
  };
  q<HTMLFormElement>('catalogSourceForm').onsubmit = e => {
    e.preventDefault();
    protect(() => {
      const s = sourceDefinition({ version: 1, id: editingId || crypto.randomUUID(), name: input('catalogSourceName').value, url: input('catalogSourceURL').value, kind: select('catalogSourceKind').value, category: input('catalogSourceCategory').value, description: q<HTMLTextAreaElement>('catalogSourceDescription').value });
      sources.save(s);
      controller?.abort();
      requestId++;
      q('catalogCancelNetwork').hidden = true;
      components.remove(s.id);
      health.delete(s.id);
      q('catalogSourceForm').hidden = true;
      updateSources();
      render();
      sourceDetail(s);
      status('Source saved. Website registration does not imply an API connection.');
    })()
  };
  const matches = (name: string, category: string) => (!select('catalogCategory').value || category === select('catalogCategory').value) && name.toLowerCase().includes(input('catalogSearch').value.trim().toLowerCase());
  function render() {
    q('catalogComponentFilters').hidden = select('catalogView').value !== 'components';
    let rows: HTMLElement[] = [];
    if (select('catalogView').value === 'sources') {
      const items = sources.sources.filter(s => matches(s.name + ' ' + s.description, s.category));
      for (const s of items.slice(0, pageSize)) {
        const card = el('button');
        card.type = 'button';
        card.className = 'catalog-card';
        card.append(el('strong', s.name), el('span', s.category), el('small', s.kind === 'website' ? 'Catalog browsing · manual import' : health.get(s.id) || 'Public catalog · not verified'));
        card.onclick = () => sourceDetail(s);
        rows.push(card);
      }
      q('catalogMore').hidden = items.length <= pageSize;
    }
    else {
      const items = components.all().filter(c => matches([c.name, c.partNumber, c.manufacturer, c.description, c.material, c.connectionType].join(' '), c.category) && c.manufacturer.toLowerCase().includes(input('catalogManufacturer').value.toLowerCase()) && (!select('catalogFormat').value || c.assets.some(a => a.format === select('catalogFormat').value)) && (!select('catalogUnitFilter').value || c.units === select('catalogUnitFilter').value) && (!input('catalogMinWidth').value || c.dimensions && c.dimensions.width >= Number(input('catalogMinWidth').value)) && (!input('catalogMaxWidth').value || c.dimensions && c.dimensions.width <= Number(input('catalogMaxWidth').value)));
      for (const c of items.slice(0, pageSize)) {
        const card = el('button');
        card.type = 'button';
        card.className = 'catalog-card';
        card.append(el('strong', c.name), el('span', `${c.manufacturer} · ${c.partNumber || 'No part number'}`), el('small', `${c.assets.map(a => a.format.toUpperCase()).join(', ')} · ${c.units || 'Unknown units'} · rev ${c.revision}`));
        card.onclick = () => showProduct(c);
        rows.push(card);
      }
      q('catalogMore').hidden = items.length <= pageSize;

    }
    q('catalogResults').replaceChildren(...(rows.length ? rows : [el('p', 'No matching entries. Load a compatible online catalog, or browse a manufacturer and import a downloaded 2D file.')]));

  }
  q('catalogMore').onclick = () => {
    pageSize += 40;
    render();
  };
  for (const id of ['catalogView', 'catalogCategory', 'catalogSearch', 'catalogManufacturer', 'catalogFormat', 'catalogUnitFilter', 'catalogMinWidth', 'catalogMaxWidth']) q(id).addEventListener('input', () => {
    pageSize = 40;
    render();
  });
  function showProduct(c: CatalogComponent) {
    controller?.abort();
    requestId++;
    q('catalogCancelNetwork').hidden = true;
    selected = c;
    clearPreview();
    const detail = q('catalogProductDetail');
    detail.append(el('h3', c.name), el('p', `${c.manufacturer} · ${c.partNumber || 'No part number'} · Revision ${c.revision}`), el('p', c.description), el('p', `Catalog dimensions: ${c.dimensions ? c.dimensions.width + ' × ' + c.dimensions.height + ' ' + (c.units || 'unknown units') : 'Unspecified'}`), el('p', `Material: ${c.material || 'Unspecified'} · Connection: ${c.connectionType || 'Unspecified'}`), el('p', `License / use: ${c.license || 'Check manufacturer terms before download and use.'}`), link('Product reference ↗', c.productUrl));
    for (const [k, v] of Object.entries(c.specifications)) detail.append(el('p', `${k}: ${v}`));
    for (const a of c.assets) {
      const download = link(`Download ${a.format.toUpperCase()} ↗`, a.url);
      detail.append(download);
      if (['dxf', 'svg', 'json'].includes(a.format)) {
        const load = el('button', `Preview ${a.format.toUpperCase()}`);
        load.type = 'button';
        load.onclick = protect(async () => {
          status('Downloading component…');
          const captured = c;
          const text = await busy(signal => fetchPublicText(a.url, signal));
          if (selected !== captured) return;
          await prepare(text, a.format, captured);
        });
        detail.append(load);
      } else detail.append(el('small', `${a.format.toUpperCase()} needs conversion to supported 2D CAD.`));
    }
  }
  async function prepare(text: string, format: string, c: CatalogComponent) {
    clearPreview(false);
    const geometry = importAdapters.parse(format, text);
    prepared = geometry;
    selected = c;
    rawText = text;
    preview.set(geometry);
    q('catalogInsertForm').hidden = false;
    select('catalogSourceUnits').value = geometry.units || c.units || '';
    q('catalogDetectedUnits').textContent = `Geometry units: ${geometry.units || 'missing/ambiguous — confirm below'}. ${geometry.normalizedFrom ? 'SVG physical lengths normalized from '+geometry.normalizedFrom+'. ' : ''}Catalog units: ${c.units || 'unspecified'}.${geometry.units && c.units && geometry.units !== c.units && !geometry.normalizedFrom ? ' UNIT CONFLICT: verify the file against manufacturer dimensions.' : ''}`;
    input('catalogUnitsConfirmed').checked = false;
    input('catalogPermission').checked = false;
    input('catalogScale').value = '1';
    input('catalogRotation').value = '0';
    input('catalogOriginX').value = input('catalogOriginY').value = '0';
    select('catalogOrigin').value = 'source';
    select('catalogLayer').replaceChildren(...cad.layers.filter(l => !l.locked && !l.frozen && l.visible).map(l => option(l.id, l.name)));
    select('catalogLayer').value = cad.activeLayerId;
    q('catalogPreviewLayers').replaceChildren(...geometry.layers.map(name => {
      const label = el('label');
      label.className = 'catalog-check';
      const check = el('input');
      check.type = 'checkbox';
      check.checked = true;
      check.onchange = () => preview.layer(name, check.checked);
      label.append(check, document.createTextNode(name));
      return label;
    }));
    converted();
    status(`Ready: ${geometry.entities.length} editable 2D entities. Drag preview to pan; scroll to zoom.`);

  }
  function converted() {
    if (!prepared) return;
    const b = prepared.bounds, source = select('catalogSourceUnits').value as PhysicalUnit, scale = Number(input('catalogScale').value);
    try {
      const f = unitFactor(source, cad.settings.units);
      q('catalogConverted').textContent = `${prepared.units && prepared.units !== source ? 'OVERRIDE: file declares ' + prepared.units + '; you selected ' + source + '. Verify against manufacturer dimensions. ' : ''}Source bounds: ${(b.xMax - b.xMin).toPrecision(8)} × ${(b.yMax - b.yMin).toPrecision(8)} ${source}. Unit factor ${f.toPrecision(10)}; user scale ${scale}. Inserted bounds before rotation: ${((b.xMax - b.xMin) * f * scale).toPrecision(8)} × ${((b.yMax - b.yMin) * f * scale).toPrecision(8)} ${cad.settings.units}.`;
    } catch (e) {
      q('catalogConverted').textContent = (e as Error).message + ' Set the active drawing to mm, m, in or ft if it is unitless.';
    }
  }
  for (const id of ['catalogSourceUnits', 'catalogScale']) q(id).addEventListener('input', () => {
    input('catalogUnitsConfirmed').checked = false;
    converted();
  });
  q('catalogFit').onclick = () => preview.fit();
  input('catalogFile').onchange = protect(async () => {
    const file = input('catalogFile').files?.[0];
    if (!file) return;
    try {
      if (file.size > 8 * 1024 * 1024) throw Error('CAD file exceeds 8 MiB.');
      const source = sources.sources.find(s => s.id === select('catalogImportSource').value);
      if (!source) throw Error('Select a manufacturer source first.');
      const c: CatalogComponent = { id: crypto.randomUUID(), sourceId: source.id, name: cleanText(input('catalogProductName').value, 150) || file.name, manufacturer: source.name, partNumber: cleanText(input('catalogPartNumber').value, 100), category: source.category, description: 'Assisted import from manufacturer download.', material: '', connectionType: '', revision: cleanText(input('catalogRevision').value, 100) || 'Unspecified', units: null, productUrl: input('catalogProductURL').value ? publicURL(input('catalogProductURL').value) : source.url, license: 'Use subject to manufacturer terms.', specifications: {}, assets: [] };
      showProduct(c);
      await prepare(await file.text(), file.name.split('.').pop()!.toLowerCase(), c);
    } finally {
      input('catalogFile').value = '';
    }
  });
  q<HTMLFormElement>('catalogInsertForm').onsubmit = e => {
    e.preventDefault();
    protect(async () => {
      if (!prepared || !selected) throw Error('Preview a component first.');
      if (!input('catalogPermission').checked) throw Error('Confirm permitted use.');
      const b = prepared.bounds, origin = select('catalogOrigin').value, base = origin === 'lower' ? { x: b.xMin, y: b.yMin } : origin === 'center' ? { x: (b.xMin + b.xMax) / 2, y: (b.yMin + b.yMax) / 2 } : origin === 'custom' ? { x: Number(input('catalogOriginX').value), y: Number(input('catalogOriginY').value) } : { x: 0, y: 0 };
      const captured = prepared, product = selected, text = rawText;
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))).map(x => x.toString(16).padStart(2, '0')).join('');
      if (prepared !== captured || selected !== product) throw Error('Component changed; validate it again.');
      const payload = BlockInsertionService.prepare(captured, product, { sourceUnits: select('catalogSourceUnits').value as PhysicalUnit, scale: Number(input('catalogScale').value), rotation: Number(input('catalogRotation').value), base, layer: select('catalogLayer').value, repeat: input('catalogRepeat').checked, explode: input('catalogExplode').checked, unitConfirmed: input('catalogUnitsConfirmed').checked }, hash);
      BlockInsertionService.begin(payload);
      status('Pick the insertion point on the drawing, or enter x,y. Esc cancels.');
      (window as any).studioWorkspace?.toggle?.('catalog', false);
    })()
  };
  updateSources();
  render();
  root.addEventListener('pointerdown', e => e.stopPropagation());
  return root;

}
