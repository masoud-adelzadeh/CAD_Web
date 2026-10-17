import {test,expect} from '@playwright/test';

test('Imported entity types are text; SVG serialization preserves data without markup',async({page})=>{
 await page.goto('/');await page.waitForFunction(()=>!!(window as any).cad);
 const result=await page.evaluate(async()=>{
  const g=window as any,payload='<img src=x onerror="window.__injected=1">';g.__injected=0;
  g.handleFileImport(new File([JSON.stringify({entities:[{id:'unsafe',type:payload,layer:g.cad.activeLayerId}]})],payload+'.json'));
  await new Promise(r=>setTimeout(r,100));g.cad.selectedIds.clear();g.cad.selectedIds.add('unsafe');g.updateSelectionUI();
  const badge=document.getElementById('selectedEntityBadge');
  const badgeSafe=badge?.textContent===payload.toUpperCase()&&!badge.querySelector('img')&&g.__injected===0;
  g.cad.entities=[{id:'text',type:'text',x:0,y:0,height:10,layer:g.cad.activeLayerId,text:'</text><script>window.__injected=1</script><text>',color:'red" onload="window.__injected=1'}];
  let doc=new DOMParser().parseFromString(g.exportSVG(false),'image/svg+xml');
  const textSafe=!doc.querySelector('script,[onload],parsererror')&&doc.querySelector('text')?.textContent===g.cad.entities[0].text;
  g.cad.entities=[{id:'line',type:'line',x1:'0" onload="window.__injected=1',y1:0,x2:20,y2:0,layer:g.cad.activeLayerId}];
  doc=new DOMParser().parseFromString(g.exportSVG(false),'image/svg+xml');const coordsSafe=!doc.querySelector('[onload],parsererror');
  const literal='A & B < C > D "quoted" \'single\' Ω';
  g.cad.entities=[{id:'normal',type:'text',x:10,y:20,height:10,text:literal,color:'#22ccff',layer:g.cad.activeLayerId}];
  doc=new DOMParser().parseFromString(g.exportSVG(false),'image/svg+xml');const normal=doc.querySelector('text');
  const preserved=normal?.textContent===literal&&normal.getAttribute('fill')==='#22ccff'&&normal.getAttribute('x')==='10';
  g.cad.entities=[];g.importSVG('<svg xmlns="http://www.w3.org/2000/svg"><line x1="0" y1="0" x2="20" y2="10" stroke="red&quot; onload=&quot;window.__injected=1"/></svg>');
  const importedQuote=g.cad.entities[0].color.includes(String.fromCharCode(34));doc=new DOMParser().parseFromString(g.exportSVG(false),'image/svg+xml');
  return {badgeSafe,textSafe,coordsSafe,preserved,decodedAttributeSafe:importedQuote&&!doc.querySelector('[onload],script,parsererror')};
 });
 expect(result).toEqual({badgeSafe:true,textSafe:true,coordsSafe:true,preserved:true,decodedAttributeSafe:true});
});

test('Groups collapse, search restores state, and small-screen scrolling is independent',async({page})=>{
 await page.goto('/');await page.waitForFunction(()=>!!(window as any).cad);
 const modify=page.locator('[data-tool-group="Modify"]');await modify.locator('summary').click();expect(await modify.evaluate((e:any)=>e.open)).toBe(false);
 await page.locator('#studioToolSearch').fill('fillet');await expect(page.locator('[data-tool="fillet"]')).toBeVisible();
 await page.locator('#studioToolSearch').fill('');expect(await modify.evaluate((e:any)=>e.open)).toBe(false);
 await modify.locator('summary').focus();await page.keyboard.press('Enter');expect(await modify.evaluate((e:any)=>e.open)).toBe(true);
 await page.setViewportSize({width:900,height:650});const body=modify.locator('.studio-tool-group-body');await body.scrollIntoViewIfNeeded();
 expect(await body.evaluate(e=>e.scrollHeight>e.clientHeight)).toBe(true);
 const outer=page.locator('#studioPane_tools .studio-panel-body'),before=await outer.evaluate(e=>e.scrollTop),box=(await body.boundingBox())!;
 await page.mouse.move(box.x+box.width/2,Math.min(box.y+box.height/2,450));await page.mouse.wheel(0,100);await page.waitForTimeout(100);
 expect(await body.evaluate(e=>e.scrollTop)).toBeGreaterThan(0);expect(await outer.evaluate(e=>e.scrollTop)).toBe(before);
 const below=await page.evaluate(()=>document.querySelector('.header-actions')!.getBoundingClientRect().top>=document.querySelector('.header-center')!.getBoundingClientRect().bottom);expect(below).toBe(true);
});

test('V2 autosave and workspace preferences do not overwrite the original page data',async({page})=>{
 await page.goto('/');await page.waitForFunction(()=>!!(window as any).recovery);
 const result=await page.evaluate(async()=>{
  const g=window as any;localStorage.setItem('antigravity-cad-workspace-v2','original-marker');
  const open=(name:string)=>new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>r.result.createObjectStore('drawings');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  const db=await open('antigravity-cad-recovery-v1');await new Promise<void>(resolve=>{const t=db.transaction('drawings','readwrite');t.objectStore('drawings').put({marker:'original'},'current');t.oncomplete=()=>resolve();});db.close();
  g.cad.entities=[g.createLine(0,0,50,10)];await g.recovery.flush();g.studioWorkspace.move('tools','float');await new Promise(r=>setTimeout(r,150));
  const original=await open('antigravity-cad-recovery-v1');const record=await new Promise<any>(resolve=>{const r=original.transaction('drawings').objectStore('drawings').get('current');r.onsuccess=()=>resolve(r.result);});original.close();
  const names=(await indexedDB.databases()).map(d=>d.name);
  return {original:record.marker,workspace:localStorage.getItem('antigravity-cad-workspace-v2'),hasV2:names.includes('antigravity-cad-v2-page-recovery-v1'),v2Workspace:!!localStorage.getItem('antigravity-cad-v2-page-workspace')};
 });
 expect(result).toEqual({original:'original',workspace:'original-marker',hasV2:true,v2Workspace:true});
});

test('Mouse HATCH picks two enclosed quadrants and commits them',async({page})=>{
 await page.goto('/');await page.waitForFunction(()=>!!(window as any).cad);
 await page.evaluate(()=>{const g=window as any;g.cad.entities=[g.createRectangle(0,0,100,100),g.createLine(50,-20,50,120),g.createLine(-20,50,120,50)];g.cad.selectedIds.clear();Object.assign(g.cad.viewport,{x:50,y:50,zoom:2});Object.assign(g.cad.settings,{osnap:false,ortho:false,snap:false});g.requestRedraw();});
 await page.locator('[data-tool="hatch"]').click();
 for(const [x,y] of [[25,25],[75,75]]){
  const r=(await page.locator('#cadCanvas').boundingBox())!,v=await page.evaluate(()=>{const c=(window as any).cad;return {w:c.canvas.width,h:c.canvas.height,...c.viewport};});
  await page.mouse.click(r.x+(v.w/2+(x-v.x)*v.zoom)*r.width/v.w,r.y+(v.h/2-(y-v.y)*v.zoom)*r.height/v.h);
 }
 await page.keyboard.press('Enter');
 const areas=await page.evaluate(()=>{const g=window as any;return g.cad.entities.filter((e:any)=>e.type==='hatch').flatMap((e:any)=>g.getHatchPolygons(e).map((p:any)=>g.polygonArea(p)));});
 expect(areas).toHaveLength(2);for(const area of areas)expect(Math.abs(Math.abs(area)-2500)).toBeLessThan(1e-6);
});


test('HATCH preserves the preselected-boundary Apply workflow',async({page})=>{
 await page.goto('/');await page.waitForFunction(()=>!!(window as any).cad);
 await page.evaluate(()=>{const g=window as any;const r=g.createRectangle(0,0,100,100);g.cad.entities=[r];g.cad.selectedIds.clear();g.cad.selectedIds.add(r.id);g.updateSelectionUI();g.requestRedraw();});
 await page.locator('[data-tool="hatch"]').click();await page.locator('#btnApplyHatch').click();
 expect(await page.evaluate(()=>(window as any).cad.entities.filter((e:any)=>e.type==='hatch').length)).toBe(1);
});


test('Real edits autosave automatically and restore after an accepted recovery prompt',async({page})=>{
 await page.goto('/');await page.waitForFunction(()=>!!(window as any).cadAutosave);
 await page.evaluate(()=>{const g=window as any;g.cad.entities=[];g.recordState('Add drawing');g.cad.entities=[g.createLine(10,20,70,90)];g.requestRedraw();});
 await expect.poll(async()=>page.evaluate(async()=>{const g=window as any;const r=await g.recovery.readRecovery();return r?.drawing?JSON.parse(r.drawing).entities.length:0;})).toBe(1);
 let offered=false;page.on('dialog',async d=>{if(d.type()==='confirm')offered=true;await d.accept();});
 await page.reload();await expect.poll(async()=>page.evaluate(()=>{const g=window as any;return g.cad.entities.length===1&&g.cad.entities[0].x1===10;})).toBe(true);
 expect(offered).toBe(true);
});
