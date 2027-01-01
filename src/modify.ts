import {cad,isEntityEditable,recordState} from './state';
import {breakEntity,trimEntity,extendEntity,chamferEntities,lengthenEntity} from './entities';
import type {Point} from './types';

// Geometry routines mutate their arguments. Stage only the affected objects, so
// failures preserve the redo stack and successful edits have one pre-edit snapshot.
function edit(name:string, targets:any[], operation:(...copies:any[])=>any):boolean {
  const originals=[...new Set(targets)];
  if (originals.some(e=>!isEntityEditable(e)||!cad.entities.includes(e))) return false;
  const copies=new Map(originals.map(e=>[e,structuredClone(e)]));
  const result=operation(...targets.map(e=>copies.get(e)));
  if (!result) return false;
  recordState(name);
  for (const [original,copy] of copies) Object.assign(original,copy);
  if (result.removedId) {
    cad.entities=cad.entities.filter(e=>e.id!==result.removedId);
    cad.selectedIds.delete(result.removedId);
  }
  if (result.added) cad.entities.push(...result.added);
  (window as any).updateSelectionUI?.(false);
  return true;
}

export const applyTrim=(target:any,edges:any[],p:Point)=>
  edit('Trim',[target],e=>trimEntity(e,edges,p));
export const applyExtend=(target:any,edges:any[],p:Point)=>
  edit('Extend',[target],e=>extendEntity(e,edges,p));
export const applyBreak=(target:any,p:Point,q:Point)=>
  edit('Break',[target],e=>breakEntity(e,p,q));
export const applyChamfer=(a:any,p:Point,b:any,q:Point,d1:number,d2:number)=>
  edit('Chamfer',[a,b],(first,second)=>chamferEntities(first,p,second,q,d1,d2));
export const applyLengthen=(target:any,p:Point,mode:'delta'|'percent'|'total',value:number)=>
  edit('Lengthen',[target],e=>lengthenEntity(e,p,mode,value));
