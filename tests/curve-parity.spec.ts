import {test, expect, Page} from '@playwright/test';
test.beforeEach(async ({page}) => {
  await page.goto('/');
  await page.waitForFunction(()=>!!(window as any).drawingWorkspace);
  await page.evaluate(()=>{
    const g=window as any,c=g.cad;
    g.cancelCurrentTool();
    c.entities=[]; c.blocks={}; c.history=[]; c.selectedIds.clear();
    c.viewport={x:0,y:0,zoom:2};
    Object.assign(c.settings,{osnap:false,snap:false,ortho:false});
  });
});
async function click(page:Page,x:number,y:number) {
  const p = await page.evaluate(([x,y])=>{
    const g=window as any, pt=g.worldToScreen(x,y), r=g.cad.canvas.getBoundingClientRect();
    return [pt.x+r.left,pt.y+r.top];
  },[x,y]);
  await page.mouse.click(p[0],p[1]);
}
test('OSNAP uses the drawn sweep for wraparound arcs and both intersection operands',async({page})=>{
  const result=await page.evaluate(()=>{
    const g=window as any,c=g.cad;
    const a=g.createArc(0,0,50,11*Math.PI/6,Math.PI/6,true);
    c.entities=[a];
    const snap=(mode,x,y)=>{ c.snapOverride=mode;return g.calculateSnap(x,y); };
    const mid=snap('midpoint',50,0), quad=snap('quadrant',50,0), missing=snap('nearest',-50,0);
    c.lastPoint={x:100,y:0};
    const tangent=snap('tangent',25,43.3), perp=snap('perpendicular',50,0);
    c.entities.push(g.createLine(-120,0,120,0));
    const real=snap('intersection',50,0), phantom=snap('intersection',-50,0);
    c.entities[1]=g.createArc(50,10,10,0,Math.PI,true);
    const pair=snap('intersection',50,0);
    const reflected=g.transformEntity(a,'mirror',p=>({x:-p.x,y:p.y}));
    return {mid,quad,missing,tangent,perp,real,phantom,pair,mirror:g.getEntityGrips(reflected).find(p=>p.type==='midpoint')};
  });
  for (const p of [result.mid,result.quad,result.perp,result.real]) expect(p?.x).toBeCloseTo(50);
  expect([result.missing,result.tangent,result.phantom,result.pair]).toEqual([null,null,null,null]);
  expect(result.mirror.x).toBeCloseTo(-50);
});
test('crossing and block picking ignore empty interiors',async({page})=>{
  const r=await page.evaluate(()=>{
    const g=window as any;
    g.cad.blocks={ring:{basePoint:{x:0,y:0},entities:[g.createCircle(0,0,25)]}};
    const block=g.createInsert('ring',0,0,2,30);
    const items=[block,g.createRectangle(-50,-50,100,100),g.createCircle(0,0,50),
      g.createArc(0,0,50,-1,1,true),g.createEllipse(0,0,50,20)];
    return {hit:g.hitTestEntity(block,0,0),edge:g.hitTestEntity(block,50,0),
      box:items.map(e=>[g.entityCrossesBox(e,-2,-2,2,2),g.entityCrossesBox(e,49,-2,51,2)])};
  });
  expect(r.hit).toBe(false);expect(r.edge).toBe(true);
  expect(r.box).toEqual(Array(5).fill([false,true]));
});
test('mouse FILLET then OFFSET maintains tangent arcs, accurate properties and undo',async({page})=>{
  await page.evaluate(()=>{
    const g=window as any;
    g.cad.entities=[g.createRectangle(-50,-50,100,100)];
    g.cad.settings.filletRadius=10;
    g.executeCommand('F');g.executeCommand('P');
  });
  await click(page,0,-50);
  await page.evaluate(()=>{const g=window as any;g.executeCommand('O');g.executeCommand('5');});
  await click(page,0,-50);await click(page,0,-65);
  const r=await page.evaluate(()=>{
    const g=window as any,c=g.cad,e=c.entities[1];
    g.cancelCurrentTool();
    const arcs=g.explodeEntity(e).filter(p=>p.type==='arc');
    g.undo();const count=c.entities.length;g.redo();
    c.selectedIds=new Set([c.entities[1].id]);g.updateSelectionUI();
    return {arcs,count,redo:c.entities.length};
  });
  expect(r.arcs).toHaveLength(4);
  for (const a of r.arcs) expect(a.r).toBeCloseTo(15);
  expect(r.count).toBe(1);expect(r.redo).toBe(2);
  await expect(page.getByText((320+30*Math.PI).toFixed(2),{exact:true})).toBeAttached();
  await expect(page.getByText((12100-(4-Math.PI)*225).toFixed(2),{exact:true})).toBeAttached();
});
test('JOIN preserves a clockwise arc and DIMARC accepts its interior side',async({page})=>{
  await page.evaluate(()=>{
    const g=window as any,c=g.cad;
    c.entities=[g.createLine(-80,50,0,50),g.createArc(0,0,50,Math.PI/2,0,false)];
    c.selectedIds=new Set(c.entities.map(e=>e.id));g.executeCommand('J');g.executeCommand('DAR');
  });
  await click(page,35.35,35.35);await click(page,21,21);
  const r=await page.evaluate(()=>{
    const g=window as any,[poly,dim]=g.cad.entities;
    return {poly,dim,grips:g.getEntityGrips(dim)};
  });
  expect(r.poly.points[1].bulge).toBeCloseTo(-Math.tan(Math.PI/8));
  expect(r.dim).toMatchObject({dimType:'arclength',ccw:false});
  expect(r.dim.offsetDist).toBeCloseTo(-20,0);
  expect(r.grips[1].x).toBeCloseTo(21,0);
});
test('mouse ellipse retains active layer, rotation, hit test, quadrant, DXF and SVG geometry',async({page})=>{
  await page.evaluate(()=>(window as any).executeCommand('EL'));
  await click(page,0,0);await click(page,0,60);await click(page,20,-30);
  const r=await page.evaluate(()=>{
    const g=window as any,c=g.cad,e=c.entities[0];
    c.snapOverride='quadrant';
    const hit=g.hitTestEntity(e,0,60),snap=g.calculateSnap(0,60);
    const rot=g.transformEntity(e,'rotate',p=>({x:p.y,y:-p.x}),{angle:-Math.PI/2});
    const svg=g.exportSVG(false),dxf=g.exportDXF(false);
    c.entities=[];g.importDXF(dxf);const restored=c.entities[0];
    c.entities=[];g.importSVG(svg);
    return {e,layer:c.activeLayerId,hit,snap,rot,restored,svg:c.entities[0]};
  });
  expect(r.e.layer).toBe(r.layer);expect(r.hit).toBe(true);expect(r.snap.y).toBeCloseTo(r.e.cy+60,8);
  expect(r.rot.rotation).toBeCloseTo(0);
  for (const e of [r.e,r.restored,r.svg]) {
    expect(e.rx).toBeCloseTo(60);expect(e.ry).toBeCloseTo(20);expect(e.rotation).toBeCloseTo(Math.PI/2);
  }
});
test('typed CIRCLE diameter, relative ARC and polar ELLIPSE finish once and reject degenerate input',async({page})=>{
  const r=await page.evaluate(()=>{
    const g=window as any,c=g.cad;
    for (const value of ['C','10,5','D','0','40','A','0,0','@10,10','@10,10','@10,-10','EL','20,30','@60<90','15']) g.executeCommand(value);
    return {entities:c.entities,history:c.history.length,tool:c.tool};
  });
  expect(r.history).toBe(3);expect(r.tool).toBe('select');
  expect(r.entities[0]).toMatchObject({cx:10,cy:5,r:20});
  expect(r.entities[1]).toMatchObject({cx:10,cy:0,r:10,ccw:false});
  expect(r.entities[2]).toMatchObject({cx:20,cy:30,rx:60,ry:15});
});
test('temporary endpoint snap works with F3 off and expires after one point',async({page})=>{
  await page.evaluate(()=>{
    const g=window as any;
    g.cad.entities=[g.createLine(-50,0,50,0)];
    g.executeCommand('L');g.executeCommand('END');
  });
  await click(page,-46,2);await click(page,46,2);
  const e=await page.evaluate(()=>(window as any).cad.entities[1]);
  expect(e.x1).toBe(-50);expect(e.y1).toBe(0);expect(e.x2).toBeCloseTo(46,0);
});
test('quarter turns move linear dimension lines and mirrored radial and angular measurements retain geometry',async({page})=>{
  const r=await page.evaluate(()=>{
    const g=window as any, mirror=p=>({x:-p.x,y:p.y});
    const dim=g.createDimension(0,0,40,0,15,'layer_dims','linear','horizontal',null,25);
    const rotated=g.transformEntity(dim,'rotate',p=>({x:-p.y,y:p.x}),{angle:Math.PI/2});
    return {geom:g.getDimensionGeometry(rotated),
      radial:g.transformEntity(g.createRadialDimension(5,7,20,0),'mirror',mirror),
      angular:g.transformEntity(g.createAngularDimension(5,7,20,0,Math.PI/2),'mirror',mirror)};
  });
  expect(r.geom).toMatchObject({orientation:'vertical',measuredLength:40,d1:{x:-25,y:0}});
  expect(r.radial).toMatchObject({cx:-5,cy:7,angle:Math.PI});
  expect(r.angular.startAngle).toBeCloseTo(Math.PI/2);
  expect(r.angular.endAngle).toBeCloseTo(Math.PI);
});
for (const command of ['TR','EX','BR','CHA']) {
  test(command+' mouse edit restores the exact source on undo and redo',async({page})=>{
    const before=await page.evaluate(command=>{
      const g=window as any,c=g.cad;
      const cut=(x:number)=>g.createLine(x,-60,x,60);
      if (command==='TR') c.entities=[cut(-25),cut(25),g.createPolyline([{x:-60,y:40},{x:-60,y:0},{x:60,y:0},{x:60,y:40}],false)];
      if (command==='EX') c.entities=[cut(60),g.createLine(-60,0,20,0)];
      if (command==='BR') c.entities=[g.createLine(-60,0,60,0)];
      if (command==='CHA') {
        c.entities=[g.createRectangle(-50,-50,100,100)];
        c.settings.chamferDist1=10;c.settings.chamferDist2=15;
      }
      c.selectedIds=new Set(c.entities.slice(0,-1).map(e=>e.id));
      g.executeCommand(command);
      return JSON.stringify(c.entities);
    },command);
    if (command==='TR') await click(page,0,0);
    if (command==='EX') await click(page,15,0);
    if (command==='BR') { await click(page,-20,0);await click(page,20,0); }
    if (command==='CHA') { await click(page,20,-50);await click(page,50,-20); }
    const after=await page.evaluate(()=>{
      const g=window as any,c=g.cad;
      g.cancelCurrentTool();
      const changed=JSON.stringify(c.entities),count=c.history.length;
      g.undo();const original=JSON.stringify(c.entities);g.redo();
      return {changed,original,redo:JSON.stringify(c.entities),count};
    });
    expect(after.count).toBe(1);expect(after.original).toBe(before);
    expect(after.changed).not.toBe(before);expect(after.redo).toBe(after.changed);
    const objects=JSON.parse(after.changed);
    if (command==='TR') {
      expect(objects).toHaveLength(4);
      expect(objects[2].points.at(-1).x).toBeCloseTo(-25);
      expect(objects[3].points[0].x).toBeCloseTo(25);
    }
    if (command==='EX') expect(objects[1].x2).toBeCloseTo(60);
    if (command==='BR') expect(objects).toHaveLength(2);
    if (command==='CHA') expect(objects[0].points.slice(1,3)).toEqual([{x:40,y:-50},{x:50,y:-35}]);
  });
}
test('EXTEND reaches distant edges and lengthens arc endpoints without replacing arcs with chords',async({page})=>{
  const r=await page.evaluate(()=>{
    const g=window as any, line=g.createLine(0,0,10,0);
    const far=g.extendEntity(line,[g.createLine(90000,-10,90000,10)],{x:10,y:0});
    const path=g.createPolyline([{x:50,y:0,bulge:Math.tan(Math.PI/8)},{x:0,y:50}],false);
    const extended=g.extendEntity(path,[g.createLine(-60,0,-40,0)],{x:0,y:50});
    return {far,line,extended,path};
  });
  expect(r.far).toBe(true);expect(r.line.x2).toBeCloseTo(90000);
  expect(r.extended).toBe(true);expect(r.path.points[0].bulge).toBeCloseTo(1);
  expect(r.path.points[1].x).toBeCloseTo(-50);
});
test('DIVIDE and MEASURE follow arc distance, closing segments and the picked end',async({page})=>{
  const r=await page.evaluate(()=>{
    const g=window as any;
    const curve=g.createPolyline([{x:-50,y:0,bulge:-1},{x:50,y:0}],false);
    const rect=g.createRectangle(0,0,40,40);
    g.cad.entities=[curve];
    const grip=g.getEntityGrips(curve).find(p=>p.type==='midpoint');
    const divided=g.divideEntity(curve,2);
    const measured=g.measureEntity(curve,Math.PI*50/4,{x:49,y:0});
    const box=g.measureEntity(rect,35);
    const closed=g.divideEntity(rect,4);
    g.applyGripStretch(grip,{x:0,y:60},structuredClone(curve));
    return {grip,divided,measured,box,closed,curve,layer:g.cad.activeLayerId,
      bounded:g.measureEntity(rect,1e-12).length};
  });
  expect(r.grip.y).toBeCloseTo(50);expect(r.curve.points[0].y).toBeCloseTo(10);
  expect(r.divided).toHaveLength(1);expect(r.divided[0].y).toBeCloseTo(50);
  expect(r.measured).toHaveLength(3);expect(r.measured[0].x).toBeCloseTo(50/Math.sqrt(2));
  expect(r.closed).toHaveLength(4);expect(r.bounded).toBe(0);
  expect(r.box.at(-1)).toMatchObject({x:0,y:20,layer:r.layer});
});
test('clockwise arc length and angle display actual measurements in Properties',async({page})=>{
  const values=await page.evaluate(()=>{
    const g=window as any,c=g.cad;
    c.settings.units='mm';c.settings.dimUnit='mm';c.settings.dimPrecision=2;
    return [g.createArcLengthDimension(0,0,50,Math.PI/2,0,false),g.createAngularDimension(0,0,50,0,Math.PI/2)].map(e=>{
      c.entities=[e];c.selectedIds=new Set([e.id]);g.updateSelectionUI();
      return document.getElementById('selectionProps')!.textContent;
    });
  });
  expect(values[0]).toContain('78.54');expect(values[1]).toContain('90.0°');
  expect(values.join(' ')).not.toContain('NaN');
});
