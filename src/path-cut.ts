import type {Point} from './types';
import {findEntityIntersections, normalizeAngle} from './geometry';
import {distance, nearestOnEdge, pointAlongEdge, pathEdges, signedSweep, type Vertex} from './polyline-geometry';

const eps=1e-8;
type Edge=ReturnType<typeof pathEdges>[number];

// Parameter i+t means fraction t of edge i. Split arcs by sweep, never by chord.
function parameter(edge:Edge,p:Point) {
  const {a,b,arc,index}=edge;
  if (distance(p,a)<eps) return index;
  if (distance(p,b)<eps) return index+1;
  if (!arc) return index+distance(a,p)/distance(a,b);
  const angle=Math.atan2(p.y-arc.cy,p.x-arc.cx);
  return index+normalizeAngle(Math.sign(arc.sweep)*(angle-arc.startAngle))/Math.abs(arc.sweep);
}
function slice(edges:Edge[],from:number,to:number) {
  const points:Vertex[]=[];
  for (let i=Math.floor(from);i<to;i++) {
    const edge=edges[i%edges.length], a=Math.max(0,from-i), b=Math.min(1,to-i);
    const p:Vertex=pointAlongEdge(edge,a);
    if (edge.arc) p.bulge=Math.tan(edge.arc.sweep*(b-a)/4);
    points.push(p);
    if (i+1>=to) points.push(pointAlongEdge(edge,b));
  }
  return points;
}

export function cutPath(entity:any,pick:Point,cutters:any[]|null,second?:Point) {
  const isArc=entity.type==='arc';
  const closed=!isArc && (entity.type==='rectangle'||entity.closed);
  const edges:Edge[]=isArc ? [{
    index:0,a:{x:entity.cx+entity.r*Math.cos(entity.startAngle),y:entity.cy+entity.r*Math.sin(entity.startAngle)},
    b:{x:entity.cx+entity.r*Math.cos(entity.endAngle),y:entity.cy+entity.r*Math.sin(entity.endAngle)},
    arc:{...entity,sweep:signedSweep(entity)}
  }] : pathEdges(entity);
  const n=edges.length;
  if (!n || edges.some(e=>distance(e.a,e.b)<eps)) return null;
  const locate=(p:Point)=>{
    let best=Infinity, result=0;
    for (const edge of edges) {
      const q=nearestOnEdge(edge,p), d=distance(q,p);
      if (d<best) {best=d;result=parameter(edge,q);}
    }
    return result;
  };
  let lo=locate(pick),hi=lo;
  if (cutters) {
    const cuts:number[]=[];
    for (const edge of edges) {
      const {a,b,arc}=edge;
      const primitive=arc ? {...arc,type:'arc'} : {type:'line',x1:a.x,y1:a.y,x2:b.x,y2:b.y};
      for (const cutter of cutters) {
        if (cutter.id===entity.id) continue;
        for (const q of findEntityIntersections(primitive,cutter)) {
          const t=parameter(edge,q);
          if (t<edge.index-eps || t>edge.index+1+eps) continue;
          if (closed || (t>eps && t<n-eps)) cuts.push(t>n-eps ? 0 : t);
        }
      }
    }
    const sorted=cuts.sort((a,b)=>a-b).filter((t,i,a)=>!i || t-a[i-1]>eps);
    if (sorted.length<(closed?2:1) || sorted.some(t=>Math.abs(t-lo)<eps)) return null;
    const before=sorted.filter(t=>t<lo).at(-1),after=sorted.find(t=>t>lo);
    lo=before ?? (closed?sorted.at(-1)!:0);
    hi=after ?? (closed?sorted[0]:n);
  } else if (second) {
    hi=locate(second);
    if (!closed && hi<lo) [lo,hi]=[hi,lo];
    if (Math.abs(hi-lo)<eps && (closed || lo<eps || hi>n-eps)) return null;
  }
  if (closed && (Math.abs(lo-hi)<eps || Math.abs(Math.abs(lo-hi)-n)<eps)) return null;
  const ranges=closed ? [[hi,lo+(lo<hi?n:0)]] : [[0,lo],[hi,n]];
  const parts=ranges.filter(([a,b])=>b-a>eps).map(([a,b])=>{
    if (isArc) {
      const angle=(t:number)=>entity.startAngle+signedSweep(entity)*t;
      return {...entity,startAngle:angle(a),endAngle:angle(b)};
    }
    return {...entity,type:'polyline',closed:false,points:slice(edges,a,b)};
  });
  return parts.length ? parts : null;
}
