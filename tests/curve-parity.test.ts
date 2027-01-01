import {expect,it} from 'vitest';
import {offsetFilletedPath,filletWholePath,filletPathCorner,pathEdges,reverseVertices,edgeMidpoint,joinPaths,pathMetrics} from '../src/polyline-geometry';
import {cutPath} from '../src/path-cut';
import {findEntityIntersections,solve3PointArc,lineCircleIntersections} from '../src/geometry';

const box={type:'rectangle',x:0,y:0,width:100,height:80};
it('preserves every tangent center and radius for both outline windings and both sides',()=>{
  const path=filletWholePath(box,10)!;
  for (const points of [path.points,reverseVertices(path.points,true)]) {
    const e={...path,points};
    for (const sign of [-1,1]) {
      const out=offsetFilletedPath(e,4,{x:50,y:-sign*10})!;
      const edges=pathEdges({...e,points:out});
      for (const original of pathEdges(e).filter(x=>x.arc)) {
        const arc=edges[original.index].arc!;
        expect(arc.r).toBeCloseTo(10+sign*4,9);
        expect(arc.cx).toBeCloseTo(original.arc!.cx,9);
        expect(arc.cy).toBeCloseTo(original.arc!.cy,9);
      }
    }
  }
});
it('keeps a single fillet and sharp miters, rejecting collapsed radii without mutation',()=>{
  const path=filletPathCorner(box,0,1,10)!, before=JSON.stringify(path);
  expect(offsetFilletedPath(path,5,{x:50,y:40})![0]).toMatchObject({x:5,y:5});
  expect(offsetFilletedPath(path,10,{x:50,y:40})).toBeNull();
  expect(JSON.stringify(path)).toBe(before);
});
it('offsets an open tangent chain while refusing a discontinuous arc join',()=>{
  const path=filletPathCorner({type:'polyline',points:[{x:0,y:0},{x:50,y:0},{x:50,y:50}]},0,1,10)!;
  const points=offsetFilletedPath(path,5,{x:20,y:-5})!;
  expect(points[0].y).toBeCloseTo(-5);
  expect(points.at(-1)!.x).toBeCloseTo(55);
  expect(pathEdges({points})[1].arc!.r).toBeCloseTo(15);
  path.points[0].y=4;
  expect(offsetFilletedPath(path,5,{x:20,y:-5})).toBeNull();
});
it('joins reversed arcs without substituting chords and locates the true midpoint',()=>{
  const arc={type:'arc',cx:0,cy:0,r:10,startAngle:Math.PI,endAngle:0,ccw:false};
  const path=joinPaths([{type:'line',x1:20,y1:0,x2:10,y2:0},arc])!;
  expect(pathMetrics(path).length).toBeCloseTo(10+10*Math.PI);
  expect(edgeMidpoint(pathEdges(path)[1]).y).toBeCloseTo(10);
});
it('retains small arcs at large coordinates and both contacts on long cutters',()=>{
  const x=1e7,y=-1e7;
  const a=solve3PointArc({x,y},{x:x+0.01,y:y+0.01},{x:x+0.02,y})!;
  expect(a.r).toBeCloseTo(.01,7);
  const hits=lineCircleIntersections(-1e6,0,1e6,0,0,0,.01);
  expect(hits).toHaveLength(2);
  expect(hits[1].x).toBeCloseTo(.01,8);
});

const cutter=(x:number)=>({type:'line',id:'cut'+x,x1:x,y1:-200,x2:x,y2:200});
it('trims between two cutters without moving either adjacent segment',()=>{
  const points=[{x:0,y:20},{x:0,y:0},{x:100,y:0},{x:100,y:20}];
  const pieces=cutPath({type:'polyline',points},{x:50,y:0},[cutter(25),cutter(75)])!;
  expect(pieces.map(p=>p.points)).toEqual([[points[0],points[1],{x:25,y:0}],[{x:75,y:0},points[2],points[3]]]);
});
it('opens closed outlines through the closing edge and refuses a single tangency',()=>{
  const tool={id:'tool',type:'line',x1:-10,y1:40,x2:110,y2:40};
  const [part]=cutPath(box,{x:0,y:70},[tool])!;
  expect(part.points).toEqual([{x:0,y:40},{x:0,y:0},{x:100,y:0},{x:100,y:40}]);
  expect(cutPath(box,{x:0,y:70},[{...tool,x2:20}])).toBeNull();
});
it('keeps true clockwise arcs in trim and break, including curved cutters',()=>{
  const arc={id:'a',type:'arc',cx:0,cy:0,r:50,startAngle:Math.PI,endAngle:0,ccw:false};
  const [left]=cutPath(arc,{x:35,y:35},[cutter(0)])!;
  expect(left.endAngle).toBeCloseTo(Math.PI/2);
  const path={id:'b',type:'polyline',points:[{x:-50,y:0,bulge:-1},{x:50,y:0}]};
  const hits=findEntityIntersections(cutter(0),path);
  expect(hits).toHaveLength(1);expect(hits[0].y).toBeCloseTo(50);
  const parts=cutPath(path,{x:0,y:50},null,{x:0,y:50})!;
  expect(parts).toHaveLength(2);
  for (const part of parts) expect(part.points[0].bulge).toBeCloseTo(-Math.tan(Math.PI/8));
});
