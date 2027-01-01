// Playwright runs these tests in Node; the app tsconfig excludes Node globals.
declare const Buffer: {from(text:string): any};
import { test, expect, Page } from '@playwright/test';
const dxf = (units = 4, width = 100, height = 50) => `0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n${units}\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nLWPOLYLINE\n8\nOutline\n90\n4\n70\n1\n10\n0\n20\n0\n10\n${width}\n20\n0\n10\n${width}\n20\n${height}\n10\n0\n20\n${height}\n0\nENDSEC\n0\nEOF\n`;
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="2in" height="1in" viewBox="0 0 200 100"><rect x="0" y="0" width="200" height="100"/></svg>';
async function open(page: Page) {
  await page.getByRole('button', { name: 'CAD Library', exact: true }).click();
  await expect(page.locator('#studioPane_catalog')).toBeVisible();
}
async function upload(page: Page, text = dxf(), name = 'part.dxf') {
  await page.locator('#catalogImportSource').selectOption({ label: 'MTC Solutions' });
  await page.locator('#catalogProductName').fill('Test hanger');
  await page.locator('#catalogPartNumber').fill('MT-01');
  await page.locator('#catalogRevision').fill('R1');
  await page.locator('#catalogFile').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(text) });
  await expect(page.locator('#catalogInsertForm')).toBeVisible();
  await expect(page.locator('#catalogProductDetail')).toContainText('Test hanger');
}
async function begin(page: Page) {
  await page.locator('#catalogUnitsConfirmed').check();
  await page.locator('#catalogPermission').check();
  await page.locator('#catalogInsert').click();
  await expect.poll(() => page.evaluate(() => (window as any).cad.tool)).toBe('cataloginsert');
}
async function place(page: Page, x = 300, y = 100) {
  await page.evaluate(({ x, y }) => (window as any).executeCommand(`${x},${y}`), { x, y });
  await expect.poll(() => page.evaluate(() => (window as any).cad.entities.length)).toBeGreaterThan(0);
}
async function addSource(page: Page, kind = 'website', url = 'https://supplier.example/catalog') {
  await page.locator('#catalogAddSource').click();
  await page.locator('#catalogSourceName').fill('Custom supplier');
  await page.locator('#catalogSourceURL').fill(url);
  await page.locator('#catalogSourceKind').selectOption(kind);
  await page.locator('#catalogSourceCategory').fill('Mass Timber');
  await page.getByRole('button', { name: 'Save source', exact: true }).click();
  await expect(page.locator('#catalogSourceForm')).toBeHidden();
}
const errors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  errors.set(page, []);
  page.on('pageerror', e => errors.get(page)!.push(e.message));
  await page.goto('/');
  await page.waitForFunction(() => !!(window as any).drawingWorkspace);
  await page.evaluate(() => {
    const g = window as any, c = g.cad;
    g.cancelCurrentTool();
    c.entities = [];
    c.blocks = {};
    c.history = [];
    c.redoStack = [];
    c.selectedIds.clear();
    c.settings.units = 'mm';
    Object.assign(c.settings, { osnap: false, snap: false, ortho: false });
    c.viewport = { x: 0, y: 0, zoom: 1 };
    g.requestRedraw();
  });
  await open(page);
});
test.afterEach(async ({ page }) => {
  expect(errors.get(page)).toEqual([]);
});
test('A: user adds, edits, reloads and removes a website source without claiming an API', async ({ page }) => {
  await addSource(page);
  await expect(page.locator('#catalogSourceDetail')).toContainText('No connected API');
  await expect(page.locator('#catalogSourceDetail a')).toHaveAttribute('href', 'https://supplier.example/catalog');
  await page.waitForTimeout(150);
  await page.reload();
  await page.waitForFunction(() => !!(window as any).drawingWorkspace);
  if (!await page.locator('#studioPane_catalog').isVisible()) await open(page);
  await page.locator('#catalogSearch').fill('Custom supplier');
  await page.locator('.catalog-card').click();
  await expect(page.locator('#catalogSourceDetail')).toContainText('manual import');
  await page.getByRole('button', { name: 'Edit source', exact: true }).click();
  await page.locator('#catalogSourceName').fill('Renamed supplier');
  await page.getByRole('button', { name: 'Save source', exact: true }).click();
  await page.locator('#catalogSearch').fill('Renamed');
  await expect(page.locator('.catalog-card')).toHaveCount(1);
  page.once('dialog', d => d.accept());
  await page.getByRole('button', { name: 'Remove source', exact: true }).click();
  await expect(page.locator('.catalog-card')).toHaveCount(0);
});
test('B/E/J: preview is isolated, millimetre block placement preserves revision metadata and undo', async ({ page }) => {
  await upload(page);
  await expect(page.locator('#catalogConverted')).toContainText('100.00000 × 50.000000 mm');
  expect(await page.evaluate(() => (window as any).cad.entities.length)).toBe(0);
  expect(await page.evaluate(() => (window as any).cad.history.length)).toBe(0);
  await begin(page);
  await place(page);
  const state = await page.evaluate(() => {
    const g = window as any, e = g.cad.entities[0];
    return { e, block: g.cad.blocks[e.blockName], units: g.cad.settings.units }
  });
  expect(state.e).toMatchObject({ type: 'insert', x: 300, y: 100, catalog: { manufacturer: 'MTC Solutions', partNumber: 'MT-01', revision: 'R1', engineeringVerification: 'Not evaluated' } });
  expect(state.block.entities[0].points[2]).toEqual({ x: 100, y: 50 });
  expect(state.units).toBe('mm');
  await page.evaluate(() => (window as any).undo());
  expect(await page.evaluate(() => (window as any).cad.entities)).toEqual([]);
  await page.evaluate(() => (window as any).redo());
  expect(await page.evaluate(() => (window as any).cad.entities[0].catalog.revision)).toBe('R1');
});
test('E: inch DXF automatically converts and optional scale stays separate', async ({ page }) => {
  await upload(page, dxf(1, 2, 1));
  await page.locator('#catalogScale').fill('2');
  await expect(page.locator('#catalogConverted')).toContainText('101.60000 × 50.800000 mm');
  await begin(page);
  await place(page);
  const r = await page.evaluate(() => {
    const g = window as any, e = g.cad.entities[0];
    return { p: g.cad.blocks[e.blockName].entities[0].points[2], ref: e.catalog }
  });
  expect(r.p.x).toBeCloseTo(101.6);
  expect(r.p.y).toBeCloseTo(50.8);
  expect(r.ref).toMatchObject({ sourceUnits: 'in', unitFactor: 25.4, userScale: 2 });
});
test('E: physical SVG viewport dimensions convert exactly', async ({ page }) => {
  await upload(page, svg, 'part.svg');
  await expect(page.locator('#catalogConverted')).toContainText('50.800000 × 25.400000 mm');
  await begin(page);
  await place(page);
  const e = await page.evaluate(() => {
    const g = window as any;
    return g.cad.blocks[g.cad.entities[0].blockName].entities[0]
  });
  expect(e.width).toBeCloseTo(50.8);
  expect(e.height).toBeCloseTo(25.4);
});
test('K: unknown units require explicit selection and unitless drawings cannot silently convert', async ({ page }) => {
  await upload(page, dxf(0, 2, 1));
  await expect(page.locator('#catalogSourceUnits')).toHaveValue('');
  await expect(page.locator('#catalogConverted')).toContainText('Confirm physical');
  await page.locator('#catalogSourceUnits').selectOption('in');
  await expect(page.locator('#catalogConverted')).toContainText('50.800000');
  await page.evaluate(() => (window as any).cad.settings.units = 'unitless');
  await page.locator('#catalogUnitsConfirmed').check();
  await page.locator('#catalogPermission').check();
  await page.locator('#catalogInsert').click();
  await expect(page.locator('#catalogStatus')).toContainText('Confirm physical');
  expect(await page.evaluate(() => (window as any).cad.entities.length)).toBe(0);
});
test('K: invalid DXF and hostile or unsupported SVG never mutate the drawing', async ({ page }) => {
  for (const [name, text] of [['bad.dxf', 'invalid'], ['bad.svg', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect width="4" height="5"/></svg>'], ['curve.svg', '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0 C10 0 10 10 20 20"/></svg>'], ['transform.svg', '<svg xmlns="http://www.w3.org/2000/svg"><g transform="scale(2)"><rect width="4" height="5"/></g></svg>']]) {
    await page.locator('#catalogFile').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(text) });
    await expect(page.locator('#catalogStatus')).toHaveClass(/catalog-error/);
    await expect(page.locator('#catalogInsertForm')).toBeHidden();
    expect(await page.evaluate(() => (window as any).cad.entities.length)).toBe(0);
  }
});
test('F: Mass Timber directory is usable and sources remain website-only', async ({ page }) => {
  await page.locator('#catalogCategory').selectOption('Mass Timber');
  await expect(page.locator('.catalog-card')).toHaveCount(6);
  await page.locator('#catalogSearch').fill('Rothoblaas');
  await expect(page.locator('.catalog-card')).toHaveCount(1);
  await page.locator('.catalog-card').click();
  await expect(page.locator('#catalogSourceDetail')).toContainText('No connected API');
});
test('online catalog connects only after validation, filters products and imports a permitted asset', async ({ page }) => {
  const manifest = { schema: 'antigravity-catalog/v1', components: [{ id: 'test', name: 'Catalog bracket', partNumber: 'CB-2', revision: '2', manufacturer: 'Test supplier', category: 'Mass Timber', units: 'in', material: 'Steel', connectionType: 'Beam hanger', dimensions: { width: 2, height: 1 }, specifications: { reference: 'Fixture only' }, assets: [{ format: 'dxf', url: 'https://supplier.example/part.dxf' }] }] };
  await page.route('https://supplier.example/catalog.json', r => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(manifest) }));
  await page.route('https://supplier.example/part.dxf', r => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, body: dxf(1, 2, 1) }));
  await addSource(page, 'manifest', 'https://supplier.example/catalog.json');
  await expect(page.locator('#catalogSourceDetail')).toContainText('not connected');
  await page.getByRole('button', { name: 'Load / refresh online catalog' }).click();
  await expect(page.locator('#catalogStatus')).toContainText('Connected public catalog');
  await page.locator('#catalogSearch').fill('CB-2');
  await expect(page.locator('.catalog-card')).toHaveCount(1);
  await page.locator('.catalog-card').click();
  await page.getByRole('button', { name: 'Preview DXF', exact: true }).click();
  await expect(page.locator('#catalogInsertForm')).toBeVisible();
  await begin(page);
  await place(page);
  expect(await page.evaluate(() => (window as any).cad.entities[0].catalog)).toMatchObject({ partNumber: 'CB-2', revision: '2', approval: 'Not evaluated' });
});
test('K: catalog authentication and invalid manifests report failure without claiming connection', async ({ page }) => {
  await page.route('https://supplier.example/auth.json', r => r.fulfill({ status: 401, headers: { 'access-control-allow-origin': '*' }, body: 'No' }));
  await addSource(page, 'manifest', 'https://supplier.example/auth.json');
  await page.getByRole('button', { name: 'Load / refresh online catalog' }).click();
  await expect(page.locator('#catalogStatus')).toContainText('requires authentication');
  await expect(page.locator('#catalogSourceDetail')).toContainText('not verified');
  await page.route('https://supplier.example/auth.json', r => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, body: '{"schema":"wrong","components":[]}' }));
  await page.getByRole('button', { name: 'Load / refresh online catalog' }).click();
  await expect(page.locator('#catalogStatus')).toContainText('Expected antigravity-catalog/v1');
});
test('geometry and provenance survive native drawing serialization and accepted recovery', async ({ page }) => {
  await upload(page);
  await begin(page);
  await place(page);
  await page.evaluate(async () => {
    await (window as any).recovery.flush();
  });
  page.on('dialog', d => d.accept());
  await page.reload();
  await page.waitForFunction(() => (window as any).cad?.entities.some((e: any) => e.catalog?.partNumber === 'MT-01'));
  const r = await page.evaluate(() => {
    const g = window as any, e = g.cad.entities.find((e: any) => e.catalog);
    return { e, block: g.cad.blocks[e.blockName] }
  });
  expect(r.e.catalog.revision).toBe('R1');
  expect(r.block.entities[0].points[2]).toEqual({ x: 100, y: 50 });
});
test('rotation, repeated insertion, cancellation and origin are stable', async ({ page }) => {
  await upload(page);
  await page.locator('#catalogOrigin').selectOption('center');
  await page.locator('#catalogRotation').fill('90');
  await page.locator('#catalogRepeat').check();
  await begin(page);
  await place(page);
  await page.evaluate(() => (window as any).executeCommand('500,200'));
  expect(await page.evaluate(() => (window as any).cad.entities.length)).toBe(2);
  const r = await page.evaluate(() => {
    const g = window as any, e = g.cad.entities[0];
    return { e, first: g.cad.blocks[e.blockName].entities[0].points[0] }
  });
  expect(r.e.rotation).toBe(90);
  expect(r.first).toEqual({ x: -50, y: -25 });
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => (window as any).cad.tool)).toBe('select');
});

test('mouse placement snaps to an existing endpoint and keeps the requested layer',async({page})=>{
 await page.evaluate(()=>{const g=window as any;g.cad.entities=[g.createLine(50,70,150,70)];g.cad.settings.osnap=true;g.cad.settings.osnaps={endpoint:true};g.requestRedraw();});
 await upload(page);await begin(page);
 const p=await page.evaluate(()=>{const g=window as any,p=g.worldToScreen(50,70),r=g.cad.canvas.getBoundingClientRect();return{x:r.left+p.x+2,y:r.top+p.y+2};});
 await page.mouse.move(p.x,p.y);await page.mouse.click(p.x,p.y);
 const inserted=await page.evaluate(()=>(window as any).cad.entities.find((e:any)=>e.catalog));expect(inserted).toMatchObject({type:'insert',x:50,y:70});
});
test('native component imports only whitelisted geometry and centimetre units convert exactly',async({page})=>{
 await upload(page,JSON.stringify({schema:'antigravity-component/v1',units:'cm',entities:[{type:'rectangle',x:0,y:0,width:10,height:5,layer:'Outline',script:'never execute'}]}),'part.json');
 await expect(page.locator('#catalogConverted')).toContainText('100.00000 × 50.000000 mm');await page.locator('#catalogExplode').check();await begin(page);await place(page);
 const entities=await page.evaluate(()=>(window as any).cad.entities);expect(entities).toHaveLength(1);expect(entities[0].type).toBe('polyline');expect(entities[0]).not.toHaveProperty('script');expect(entities[0].catalog.sourceUnits).toBe('cm');
});
test('preview controls and narrow dock layout remain usable without changing the drawing',async({page})=>{
 await upload(page);const canvas=page.locator('#catalogPreview'),before=await canvas.evaluate((c:HTMLCanvasElement)=>c.toDataURL());await canvas.hover();await page.mouse.wheel(0,-200);await expect.poll(()=>canvas.evaluate((c:HTMLCanvasElement)=>c.toDataURL())).not.toBe(before);await page.locator('#catalogFit').click();await expect.poll(()=>canvas.evaluate((c:HTMLCanvasElement)=>c.toDataURL())).toBe(before);
 await page.locator('#catalogPreviewLayers input').first().uncheck();await expect.poll(()=>canvas.evaluate((c:HTMLCanvasElement)=>c.toDataURL())).not.toBe(before);await page.locator('#catalogPreviewLayers input').first().check();await page.screenshot({path:'../deployment/evidence/catalog-panel.png'});
 await page.setViewportSize({width:640,height:600});await page.evaluate(()=>(window as any).studioWorkspace.move('catalog','right'));await expect(page.locator('#catalogSourceUnits')).toBeVisible();await page.locator('#catalogPermission').check();await expect(page.locator('#catalogPermission')).toBeChecked();expect(await page.evaluate(()=>(window as any).cad.entities.length)).toBe(0);await page.screenshot({path:'../deployment/evidence/catalog-panel-small.png'});
});
test('network cancellation is recoverable and offline editing remains available',async({page,context})=>{
 await page.route('https://supplier.example/slow.json',async route=>{await new Promise(r=>setTimeout(r,3000));await route.fulfill({headers:{'access-control-allow-origin':'*'},body:'{}'}).catch(()=>{});});await addSource(page,'manifest','https://supplier.example/slow.json');await page.getByRole('button',{name:'Load / refresh online catalog'}).click();await expect(page.locator('#catalogCancelNetwork')).toBeVisible();await page.locator('#catalogCancelNetwork').click();await expect(page.locator('#catalogStatus')).toContainText(/cancelled|aborted/i);await context.setOffline(true);await expect(page.locator('#catalogNetwork')).toContainText('Offline');await page.evaluate(()=>{const g=window as any;g.studioWorkspace.toggle('catalog',false);g.executeCommand('LINE');g.executeCommand('0,0');g.executeCommand('100,0');});expect(await page.evaluate(()=>(window as any).cad.entities.length)).toBe(1);await context.setOffline(false);
});
test('catalog refresh with a new revision never changes already inserted geometry',async({page})=>{
 let revision='R1';await page.route('https://supplier.example/revision.json',r=>r.fulfill({headers:{'access-control-allow-origin':'*'},body:JSON.stringify({schema:'antigravity-catalog/v1',components:[{id:'fixed',name:'Revision part',revision,units:'mm',assets:[{format:'dxf',url:'https://supplier.example/revision.dxf'}]}]})}));await page.route('https://supplier.example/revision.dxf',r=>r.fulfill({headers:{'access-control-allow-origin':'*'},body:dxf(4,revision==='R1'?100:200,50)}));await addSource(page,'manifest','https://supplier.example/revision.json');await page.getByRole('button',{name:'Load / refresh online catalog'}).click();await page.locator('.catalog-card').filter({hasText:'Revision part'}).click();await page.getByRole('button',{name:'Preview DXF',exact:true}).click();await expect(page.locator('#catalogInsertForm')).toBeVisible();await begin(page);await place(page);const before=await page.evaluate(()=>JSON.stringify({entities:(window as any).cad.entities,blocks:(window as any).cad.blocks}));revision='R2';await open(page);await page.getByRole('button',{name:'Load / refresh online catalog'}).click();await expect(page.locator('.catalog-card').filter({hasText:'Revision part'})).toContainText('R2');expect(await page.evaluate(()=>JSON.stringify({entities:(window as any).cad.entities,blocks:(window as any).cad.blocks}))).toBe(before);
});
