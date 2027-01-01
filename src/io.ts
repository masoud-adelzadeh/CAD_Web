import {pathEdges,pathVertices} from './polyline-geometry';
import {expandBlockGeometry} from './drafting-geometry';
// --- File I/O: DXF, SVG, CSV, PNG & Autosave ---
import DxfParser from 'dxf-parser';
import { cad, recordState, uid, getLayer } from './state';
import { setWorldToScreenOverride } from './geometry';
import {
  createLine,
  createPolyline,
  createRectangle,
  createCircle,
  createArc,
  createText,
  createInsert,
  createEllipse,
  createSpline,
  createXLine,
  createRay,
  createPoint,
  createDimension,
  createHatch,
  getDimensionGeometry,
  getHatchPolygon,
  generateHatchLines,
  renderEntity,
  getEntityBounds
} from './entities';
import { updateStatusBarUnits, zoomExtents, logConsole } from './ui';

    // DXF encodes a major-axis vector and a ratio <= 1. Native angles are radians.
    function ellipseDXF(e: any, layer: string) {
      const angle = (e.rotation || 0) + (e.ry > e.rx ? Math.PI/2 : 0);
      const major = Math.max(e.rx,e.ry), ratio = Math.min(e.rx,e.ry)/major;
      return `0\nELLIPSE\n8\n${layer}\n10\n${e.cx}\n20\n${e.cy}\n30\n0.0\n11\n${major*Math.cos(angle)}\n21\n${major*Math.sin(angle)}\n31\n0.0\n40\n${ratio}\n41\n0.0\n42\n${Math.PI*2}\n`;
    }

    function readEllipse(ent: any, layer: string) {
      const axis = ent.majorAxisEndPoint;
      if (!ent.center || !axis || !(ent.axisRatio > 0)) return null;
      const r = Math.hypot(axis.x,axis.y);
      return createEllipse(ent.center.x,ent.center.y,r,r*ent.axisRatio,Math.atan2(axis.y,axis.x),layer);
    }

    function exportDXF(triggerDownload: boolean = true): string {
      let insUnits = 0; // default unitless
      if (cad.settings.units === 'in') insUnits = 1;
      else if (cad.settings.units === 'ft') insUnits = 2;
      else if (cad.settings.units === 'mm') insUnits = 4;
      else if (cad.settings.units === 'm') insUnits = 6;
      else if (cad.settings.units === 'unitless') insUnits = 0;

      let dxf = `0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1015\n9\n$INSUNITS\n70\n${insUnits}\n9\n$LTSCALE\n40\n${cad.settings.ltscale || 1.0}\n0\nENDSEC\n`;
      dxf += '0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER\n';
      cad.layers.forEach(l => {
        dxf += `0\nLAYER\n2\n${l.name}\n70\n0\n62\n7\n6\nCONTINUOUS\n`;
      });
      dxf += '0\nENDTAB\n0\nENDSEC\n';

      // BLOCKS Section
      dxf += '0\nSECTION\n2\nBLOCKS\n';
      Object.entries(cad.blocks).forEach(([bName, blk]: [string, any]) => {
        dxf += `0\nBLOCK\n2\n${bName}\n70\n0\n10\n${blk.basePoint.x}\n20\n${blk.basePoint.y}\n30\n0.0\n3\n${bName}\n`;
        blk.entities.forEach((sub: any) => {
          if (sub.type === 'line') {
            dxf += `0\nLINE\n8\n0\n10\n${sub.x1}\n20\n${sub.y1}\n30\n0.0\n11\n${sub.x2}\n21\n${sub.y2}\n31\n0.0\n`;
          } else if (sub.type === 'circle') {
            dxf += `0\nCIRCLE\n8\n0\n10\n${sub.cx}\n20\n${sub.cy}\n30\n0.0\n40\n${sub.r}\n`;
          }else if(sub.type==='polyline'||sub.type==='rectangle'){
            const pts=pathVertices(sub);dxf+=`0\nLWPOLYLINE\n8\n0\n90\n${pts.length}\n70\n${sub.closed||sub.type==='rectangle'?1:0}\n`;
            for(const p of pts)dxf+=`10\n${p.x}\n20\n${p.y}\n42\n${p.bulge||0}\n`;
          } else if (sub.type === 'ellipse') {
            dxf += ellipseDXF(sub,'0');
          }else if(sub.type==='arc'){
            dxf+=`0\nARC\n8\n0\n10\n${sub.cx}\n20\n${sub.cy}\n40\n${sub.r}\n50\n${(sub.ccw===false?sub.endAngle:sub.startAngle)*180/Math.PI}\n51\n${(sub.ccw===false?sub.startAngle:sub.endAngle)*180/Math.PI}\n`;
          }else if(sub.type==='text'){
            dxf+=`0\nTEXT\n8\n0\n10\n${sub.x}\n20\n${sub.y}\n40\n${sub.height}\n1\n${sub.text}\n50\n${sub.rotation||0}\n`;
          }else if(sub.type==='insert'){
            dxf+=`0\nINSERT\n8\n0\n2\n${sub.blockName}\n10\n${sub.x}\n20\n${sub.y}\n41\n${(sub.scale||1)*(sub.mirrored?-1:1)}\n42\n${sub.scale||1}\n50\n${sub.rotation||0}\n`;
          }
        });
        dxf += '0\nENDBLK\n';
      });
      dxf += '0\nENDSEC\n';

      // ENTITIES Section
      dxf += '0\nSECTION\n2\nENTITIES\n';
      cad.entities.forEach(e => {
        const layer = getLayer(e.layer);
        const lName = layer ? layer.name : '0';
        let ltDxf = '';
        if (e.lineType && e.lineType !== 'ByLayer') ltDxf += `6\n${e.lineType.toUpperCase()}\n`;
        if (e.lineTypeScale && e.lineTypeScale !== 1.0) ltDxf += `48\n${e.lineTypeScale}\n`;

        if (e.type === 'line') {
          dxf += `0\nLINE\n8\n${lName}\n${ltDxf}10\n${e.x1}\n20\n${e.y1}\n30\n0.0\n11\n${e.x2}\n21\n${e.y2}\n31\n0.0\n`;
        } else if (e.type === 'point') {
          dxf += `0\nPOINT\n8\n${lName}\n10\n${e.x}\n20\n${e.y}\n30\n0.0\n`;
        } else if (e.type === 'xline') {
          dxf += `0\nXLINE\n8\n${lName}\n10\n${e.x1}\n20\n${e.y1}\n30\n0.0\n11\n${e.x2 - e.x1}\n21\n${e.y2 - e.y1}\n31\n0.0\n`;
        } else if (e.type === 'ray') {
          dxf += `0\nRAY\n8\n${lName}\n10\n${e.x1}\n20\n${e.y1}\n30\n0.0\n11\n${e.x2 - e.x1}\n21\n${e.y2 - e.y1}\n31\n0.0\n`;
        } else if (e.type === 'ellipse') {
          dxf += ellipseDXF(e,lName);
        } else if (e.type === 'spline') {
          const pts = e.points || [];
          dxf += `0\nSPLINE\n8\n${lName}\n70\n8\n71\n3\n74\n${pts.length}\n`;
          pts.forEach((p: any) => {
            dxf += `11\n${p.x}\n21\n${p.y}\n31\n0.0\n`;
          });
        } else if (e.type === 'circle') {
          dxf += `0\nCIRCLE\n8\n${lName}\n${ltDxf}10\n${e.cx}\n20\n${e.cy}\n30\n0.0\n40\n${e.r}\n`;
        } else if (e.type === 'arc') {
          const sDeg = ((e.ccw===false?e.endAngle:e.startAngle) * 180 / Math.PI).toString();
          const eDeg = ((e.ccw===false?e.startAngle:e.endAngle) * 180 / Math.PI).toString();
          dxf += `0\nARC\n8\n${lName}\n${ltDxf}10\n${e.cx}\n20\n${e.cy}\n30\n0.0\n40\n${e.r}\n50\n${sDeg}\n51\n${eDeg}\n`;
        } else if (e.type === 'rectangle') {
          dxf += `0\nLWPOLYLINE\n8\n${lName}\n${ltDxf}90\n4\n70\n1\n`;
          dxf += `10\n${e.x}\n20\n${e.y}\n10\n${e.x + e.width}\n20\n${e.y}\n10\n${e.x + e.width}\n20\n${e.y + e.height}\n10\n${e.x}\n20\n${e.y + e.height}\n`;
        } else if (e.type === 'polyline' && e.points.length > 1) {
          dxf += `0\nLWPOLYLINE\n8\n${lName}\n${ltDxf}90\n${e.points.length}\n70\n${e.closed ? 1 : 0}\n`;
          e.points.forEach(p => {
            dxf += `10\n${p.x}\n20\n${p.y}\n42\n${p.bulge||0}\n`;
          });
        } else if (e.type === 'text') {
          dxf += `0\nTEXT\n8\n${lName}\n10\n${e.x}\n20\n${e.y}\n30\n0.0\n40\n${e.height}\n1\n${e.text}\n50\n${e.rotation || 0}\n`;
        } else if (e.type === 'insert') {
          dxf += `0\nINSERT\n8\n${lName}\n2\n${e.blockName}\n10\n${e.x}\n20\n${e.y}\n30\n0.0\n41\n${(e.scale || 1)*(e.mirrored?-1:1)}\n42\n${e.scale || 1}\n50\n${e.rotation || 0}\n`;
        } else if (e.type === 'dimension') {
          const geom = getDimensionGeometry(e);
          const textStr = geom ? ((geom as any).text || geom.measuredLength.toFixed(2)) : '';
          const textX = geom ? geom.textCenter.x : ((e.x1 || 0) + (e.x2 || 0)) / 2;
          const textY = geom ? geom.textCenter.y : ((e.y1 || 0) + (e.y2 || 0)) / 2;
          dxf += `0\nDIMENSION\n8\n${lName}\n1\n${textStr}\n70\n0\n10\n${geom ? geom.d2.x : (e.x2 || 0)}\n20\n${geom ? geom.d2.y : (e.y2 || 0)}\n30\n0.0\n11\n${textX}\n21\n${textY}\n31\n0.0\n13\n${e.x1 || 0}\n23\n${e.y1 || 0}\n33\n0.0\n14\n${e.x2 || 0}\n24\n${e.y2 || 0}\n34\n0.0\n`;
          if (geom) {
            dxf += `0\nTEXT\n8\n${lName}\n10\n${textX}\n20\n${textY}\n30\n0.0\n40\n11\n1\n${textStr}\n`;
          }
        } else if (e.type === 'hatch') {
          const poly = getHatchPolygon(e);
          if (poly && poly.length >= 3) {
            dxf += `0\nHATCH\n8\n${lName}\n10\n0.0\n20\n0.0\n30\n0.0\n2\n${e.pattern || 'ANSI31'}\n70\n1\n71\n0\n91\n1\n92\n1\n93\n${poly.length}\n73\n1\n`;
            poly.forEach(p => {
              dxf += `10\n${p.x}\n20\n${p.y}\n`;
            });
            dxf += `97\n0\n`;
          }
          const hLines = generateHatchLines(e);
          hLines.forEach(hl => {
            dxf += `0\nLINE\n8\n${lName}\n10\n${hl.x1}\n20\n${hl.y1}\n30\n0.0\n11\n${hl.x2}\n21\n${hl.y2}\n31\n0.0\n`;
          });
        }
      });
      dxf += '0\nENDSEC\n0\nEOF\n';

      if (triggerDownload && typeof document !== 'undefined') {
        const blob = new Blob([dxf], { type: 'application/dxf' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `cad_drawing_${cad.settings.units}.dxf`;
        a.click();
      }
      logConsole(`Exported AutoCAD DXF file ($INSUNITS=${insUnits}).`, 'success');
      return dxf;
    }

    // --- Complete AutoCAD ASCII DXF Importer ---

    function importDXF(dxfText: string): void {
  console.log('[importDXF] ENTER, length:', dxfText.length);
  recordState('Import DXF');
  try {
    const ParserClass = (DxfParser as any).default || DxfParser;
    console.log('[importDXF] ParserClass type:', typeof ParserClass);
    const parser = new ParserClass();
    const dxf = parser.parseSync(dxfText);
    console.log('[importDXF] dxf-parser result entities:', dxf?.entities?.length);
    if (dxf && (dxf.entities || dxf.tables)) {
      if (dxf.header) {
        if (dxf.header['$INSUNITS'] !== undefined) {
          const code = dxf.header['$INSUNITS'];
          if (code === 1) cad.settings.units = 'in';
          else if (code === 2) cad.settings.units = 'ft';
          else if (code === 4) cad.settings.units = 'mm';
          else if (code === 6) cad.settings.units = 'm';
          else if (code === 0) cad.settings.units = 'unitless';
          if (typeof updateStatusBarUnits === 'function') updateStatusBarUnits();
        }
        if (dxf.header['$LTSCALE'] !== undefined) {
          const lts = parseFloat(String(dxf.header['$LTSCALE']));
          if (!isNaN(lts) && lts > 0) cad.settings.ltscale = lts;
        }
      }

      if (dxf.tables && dxf.tables.layer && dxf.tables.layer.layers) {
        Object.values(dxf.tables.layer.layers).forEach((ly: any) => {
          const lName = ly.name || 'Layer';
          if (!cad.layers.find((l: any) => l.name.toLowerCase() === lName.toLowerCase())) {
            cad.layers.push({
              id: 'layer_' + uid(),
              name: lName,
              color: ly.color !== undefined ? ('#' + (ly.color.toString(16).padStart(6, '0'))) : '#ffffff',
              lineWidth: 0.25,
              lineType: 'continuous',
              visible: true,
              frozen: false,
              locked: false
            });
          }
        });
      }

      const getLayerId = (name: string) => {
        const found = cad.layers.find((l: any) => l.name.toLowerCase() === (name || '').toLowerCase());
        return found ? found.id : cad.activeLayerId;
      };

      if(dxf.blocks)for(const [name,raw]of Object.entries(dxf.blocks) as [string,any][]){
        if(['__proto__','constructor','prototype'].includes(name))continue;
        const convert=(e:any):any=>{
          const layer=getLayerId(e.layer);
          if(e.type==='LINE'&&e.vertices?.length>=2)return createLine(e.vertices[0].x,e.vertices[0].y,e.vertices[1].x,e.vertices[1].y,layer);
          if(['LWPOLYLINE','POLYLINE'].includes(e.type)&&e.vertices)return createPolyline(e.vertices.map(p=>({x:p.x,y:p.y,bulge:p.bulge||0})),!!(e.shape||e.closed),layer);
          if(e.type==='CIRCLE')return createCircle(e.center.x,e.center.y,e.radius,layer);
          if(e.type==='ELLIPSE')return readEllipse(e,layer);
          if(e.type==='ARC')return createArc(e.center.x,e.center.y,e.radius,e.startAngle,e.endAngle,true,layer);
          if(e.type==='TEXT')return createText(e.startPoint?.x||0,e.startPoint?.y||0,e.text,e.textHeight,e.rotation||0,layer);
          if(e.type==='INSERT'){const sx=e.xScale??1,sy=e.yScale??Math.abs(sx);return{...createInsert(e.name,e.position.x,e.position.y,Math.abs(sx),(e.rotation||0)+(sy<0?180:0),layer),mirrored:sx*sy<0};}
          return null;
        };
        const entities=(raw.entities||[]).map(convert).filter(Boolean);
        if(entities.length)cad.blocks[name]={name,basePoint:raw.position||{x:0,y:0},entities};
      }
      let count = 0;
      if (Array.isArray(dxf.entities)) {
        dxf.entities.forEach((ent: any) => {
          const layerId = getLayerId(ent.layer);
          if (ent.type === 'LINE' && ent.vertices && ent.vertices.length >= 2) {
            cad.entities.push(createLine(ent.vertices[0].x, ent.vertices[0].y, ent.vertices[1].x, ent.vertices[1].y, layerId));
            count++;
          } else if ((ent.type === 'LWPOLYLINE' || ent.type === 'POLYLINE') && ent.vertices) {
            const pts = ent.vertices.map((v: any) => ({ x: v.x, y: v.y,...(v.bulge?{bulge:v.bulge}:{}) }));
            const closed = !!(ent.shape || ent.closed);
            cad.entities.push(createPolyline(pts, closed, layerId));
            count++;
          } else if (ent.type === 'CIRCLE' && ent.center) {
            cad.entities.push(createCircle(ent.center.x, ent.center.y, ent.radius || 10, layerId));
            count++;
          } else if (ent.type === 'ARC' && ent.center) {
            let sa = ent.startAngle || 0;
            let ea = ent.endAngle || 0;
            if (sa > 2 * Math.PI || ea > 2 * Math.PI) {
              sa = (sa * Math.PI) / 180;
              ea = (ea * Math.PI) / 180;
            }
            cad.entities.push(createArc(ent.center.x, ent.center.y, ent.radius || 10, sa, ea, true, layerId));
            count++;
          } else if ((ent.type === 'TEXT' || ent.type === 'MTEXT') && (ent.startPoint || ent.position)) {
            const pt = ent.startPoint || ent.position;
            cad.entities.push(createText(pt.x, pt.y, ent.text || ent.string || 'Text', ent.textHeight || 12, ent.rotation || 0, layerId));
            count++;
          } else if (ent.type === 'POINT' && (ent.position || (ent.vertices && ent.vertices[0]))) {
            const pt = ent.position || ent.vertices[0];
            cad.entities.push(createPoint(pt.x, pt.y, layerId));
            count++;
          } else if (ent.type === 'ELLIPSE' && ent.center) {
            const ellipse = readEllipse(ent,layerId);
            if (ellipse) { cad.entities.push(ellipse); count++; }
          } else if (ent.type === 'SPLINE') {
            const pts = (ent.fitPoints && ent.fitPoints.length > 0) ? ent.fitPoints : (ent.controlPoints || ent.points || []);
            if (pts.length >= 2) {
              cad.entities.push(createSpline(pts.map((p: any) => ({ x: p.x, y: p.y })), !!ent.closed, layerId));
              count++;
            }
          } else if (ent.type === 'XLINE' && (ent.basePoint || (ent.vertices && ent.vertices[0]))) {
            const bp = ent.basePoint || ent.vertices[0];
            const dir = ent.direction || (ent.vertices && ent.vertices[1] ? { x: ent.vertices[1].x - bp.x, y: ent.vertices[1].y - bp.y } : { x: 1, y: 0 });
            cad.entities.push(createXLine(bp.x, bp.y, bp.x + dir.x, bp.y + dir.y, layerId));
            count++;
          } else if (ent.type === 'RAY' && (ent.basePoint || (ent.vertices && ent.vertices[0]))) {
            const bp = ent.basePoint || ent.vertices[0];
            const dir = ent.direction || (ent.vertices && ent.vertices[1] ? { x: ent.vertices[1].x - bp.x, y: ent.vertices[1].y - bp.y } : { x: 1, y: 0 });
            cad.entities.push(createRay(bp.x, bp.y, bp.x + dir.x, bp.y + dir.y, layerId));
            count++;
          } else if (ent.type === 'DIMENSION') {
            const x1 = ent.definitionPoint?.x || 0;
            const y1 = ent.definitionPoint?.y || 0;
            const x2 = ent.middlePoint?.x || (x1 + 50);
            const y2 = ent.middlePoint?.y || y1;
            cad.entities.push(createDimension(x1, y1, x2, y2, 15, layerId, 'linear'));
            count++;
          } else if (ent.type === 'HATCH') {
            let loopPts: any[] = [];
            if (Array.isArray(ent.boundary)) {
              ent.boundary.forEach((b: any) => {
                if (Array.isArray(b.polyline)) {
                  loopPts = b.polyline.map((p: any) => ({ x: p.x, y: p.y }));
                }
              });
            }
            if (loopPts.length >= 3) {
              cad.entities.push(createHatch(loopPts, ent.patternName || 'ANSI31', 8, 45, layerId));
              count++;
            }
          } else if (ent.type === 'INSERT' && (ent.position || ent.insertionPoint)) {
            const pt = ent.position || ent.insertionPoint;
            const sx=ent.xScale??ent.scale?.x??1,sy=ent.yScale??ent.scale?.y??Math.abs(sx);
            const insert:any=createInsert(ent.name||'BLOCK',pt.x,pt.y,Math.abs(sx), (ent.rotation||0)+(sy<0?180:0),layerId);
            insert.mirrored=sx*sy<0;cad.entities.push(insert);
            count++;
          }
        });
      }

      if (count > 0) {
        if (typeof (window as any).logConsole === 'function') {
          (window as any).logConsole(`DXF: Successfully parsed with dxf-parser (${count} entities loaded).`, 'success');
        }
        if (typeof (window as any).updateLayersUI === 'function') (window as any).updateLayersUI();
        if (typeof zoomExtents === 'function') zoomExtents();
        if (typeof (window as any).requestRedraw === 'function') (window as any).requestRedraw();
        return;
      }
    }
  } catch (err) {
    console.warn('dxf-parser fallback to legacy reader:', err);
  }

  legacyImportDXF(dxfText);
}
    function legacyImportDXF(dxfText: string) {
      recordState('Import DXF');
      const lines = dxfText.split(/\r?\n/);
      let i = 0;
      let currentSection = '';
      let currentTable = '';
      let entitiesCount = 0;
      let layersCount = 0;

      function nextPair() {
        if (i >= lines.length - 1) return null;
        const code = parseInt(lines[i].trim(), 10);
        const val = lines[i + 1].trim();
        i += 2;
        return { code, val };
      }

      const ACI_MAP = {
        1: '#ff0000', 2: '#ffff00', 3: '#00ff00', 4: '#00ffff', 5: '#0000ff',
        6: '#ff00ff', 7: '#ffffff', 8: '#808080', 9: '#c0c0c0'
      };

      console.log('[legacyImportDXF] Total lines to parse:', lines.length);
      let loopCount = 0;
      while (i < lines.length - 1) {
        loopCount++;
        if (loopCount > 50000) {
          console.error('[legacyImportDXF] Infinite loop safeguard triggered at line index', i);
          break;
        }
        const pair = nextPair();
        if (!pair) break;

        if (pair.code === 0 && pair.val === 'SECTION') {
          const sName = nextPair();
          if (sName && sName.code === 2) currentSection = sName.val;
        } else if (pair.code === 0 && pair.val === 'ENDSEC') {
          currentSection = '';
          currentTable = '';
        } else if (currentSection === 'HEADER') {
          if (pair.code === 9 && pair.val === '$INSUNITS') {
            const nextP = nextPair();
            if (nextP && nextP.code === 70) {
              const code = parseInt(nextP.val, 10);
              if (code === 1) cad.settings.units = 'in';
              else if (code === 2) cad.settings.units = 'ft';
              else if (code === 4) cad.settings.units = 'mm';
              else if (code === 6) cad.settings.units = 'm';
              else if (code === 0) cad.settings.units = 'unitless';
              updateStatusBarUnits();
            }
          } else if (pair.code === 9 && pair.val === '$LTSCALE') {
            const nextP = nextPair();
            if (nextP && nextP.code === 40) {
              const val = parseFloat(nextP.val);
              if (!isNaN(val) && val > 0) cad.settings.ltscale = val;
            }
          }
        } else if (currentSection === 'TABLES') {
          if (pair.code === 0 && pair.val === 'TABLE') {
            const tName = nextPair();
            if (tName && tName.code === 2) currentTable = tName.val;
          } else if (currentTable === 'LAYER' && pair.code === 0 && pair.val === 'LAYER') {
            let lName = 'Layer', lColor = '#ffffff';
            while (i < lines.length - 1) {
              const lp = nextPair();
              if (!lp || lp.code === 0) { i -= 2; break; }
              if (lp.code === 2) lName = lp.val;
              if (lp.code === 62) {
                const aci = Math.abs(parseInt(lp.val, 10));
                lColor = ACI_MAP[aci] || '#ffffff';
              }
            }
            if (!cad.layers.find(l => l.name.toLowerCase() === lName.toLowerCase())) {
              cad.layers.push({
                id: 'layer_' + uid(),
                name: lName,
                color: lColor,
                lineWidth: 0.25,
                lineType: 'continuous',
                visible: true,
                frozen: false,
                locked: false
              });
              layersCount++;
            }
          }
        } else if (currentSection === 'ENTITIES') {
          if (pair.code === 0) {
            const entType = pair.val;
            if (entType === 'LINE') {
              let x1 = 0, y1 = 0, x2 = 0, y2 = 0, layer = cad.activeLayerId, col = null, lt = 'ByLayer', lts = 1.0;
              while (i < lines.length - 1) {
                const ep = nextPair();
                if (!ep || ep.code === 0) { i -= 2; break; }
                if (ep.code === 10) x1 = parseFloat(ep.val);
                if (ep.code === 20) y1 = parseFloat(ep.val);
                if (ep.code === 11) x2 = parseFloat(ep.val);
                if (ep.code === 21) y2 = parseFloat(ep.val);
                if (ep.code === 6) lt = ep.val;
                if (ep.code === 48) lts = parseFloat(ep.val);
                if (ep.code === 8) {
                  const foundL = cad.layers.find(l => l.name.toLowerCase() === ep.val.toLowerCase());
                  if (foundL) layer = foundL.id;
                }
                if (ep.code === 62) col = ACI_MAP[Math.abs(parseInt(ep.val))] || null;
              }
              const lEnt = createLine(x1, y1, x2, y2, layer);
              if (col) lEnt.color = col;
              if (lt && lt.toLowerCase() !== 'bylayer') lEnt.lineType = lt.toLowerCase();
              if (lts && !isNaN(lts)) lEnt.lineTypeScale = lts;
              cad.entities.push(lEnt);
              entitiesCount++;
            } else if (entType === 'CIRCLE') {
              let cx = 0, cy = 0, r = 10, layer = cad.activeLayerId, col = null, lt = 'ByLayer', lts = 1.0;
              while (i < lines.length - 1) {
                const ep = nextPair();
                if (!ep || ep.code === 0) { i -= 2; break; }
                if (ep.code === 10) cx = parseFloat(ep.val);
                if (ep.code === 20) cy = parseFloat(ep.val);
                if (ep.code === 40) r = parseFloat(ep.val);
                if (ep.code === 6) lt = ep.val;
                if (ep.code === 48) lts = parseFloat(ep.val);
                if (ep.code === 8) {
                  const foundL = cad.layers.find(l => l.name.toLowerCase() === ep.val.toLowerCase());
                  if (foundL) layer = foundL.id;
                }
                if (ep.code === 62) col = ACI_MAP[Math.abs(parseInt(ep.val))] || null;
              }
              const cEnt = createCircle(cx, cy, r, layer);
              if (col) cEnt.color = col;
              if (lt && lt.toLowerCase() !== 'bylayer') cEnt.lineType = lt.toLowerCase();
              if (lts && !isNaN(lts)) cEnt.lineTypeScale = lts;
              cad.entities.push(cEnt);
              entitiesCount++;
            } else if (entType === 'ARC') {
              let cx = 0, cy = 0, r = 10, startDeg = 0, endDeg = 180, layer = cad.activeLayerId, col = null, lt = 'ByLayer', lts = 1.0;
              while (i < lines.length - 1) {
                const ep = nextPair();
                if (!ep || ep.code === 0) { i -= 2; break; }
                if (ep.code === 10) cx = parseFloat(ep.val);
                if (ep.code === 20) cy = parseFloat(ep.val);
                if (ep.code === 40) r = parseFloat(ep.val);
                if (ep.code === 50) startDeg = parseFloat(ep.val);
                if (ep.code === 51) endDeg = parseFloat(ep.val);
                if (ep.code === 6) lt = ep.val;
                if (ep.code === 48) lts = parseFloat(ep.val);
                if (ep.code === 8) {
                  const foundL = cad.layers.find(l => l.name.toLowerCase() === ep.val.toLowerCase());
                  if (foundL) layer = foundL.id;
                }
                if (ep.code === 62) col = ACI_MAP[Math.abs(parseInt(ep.val))] || null;
              }
              const aEnt = createArc(cx, cy, r, (startDeg * Math.PI) / 180, (endDeg * Math.PI) / 180, false, layer);
              if (col) aEnt.color = col;
              if (lt && lt.toLowerCase() !== 'bylayer') aEnt.lineType = lt.toLowerCase();
              if (lts && !isNaN(lts)) aEnt.lineTypeScale = lts;
              cad.entities.push(aEnt);
              entitiesCount++;
            } else if (entType === 'LWPOLYLINE' || entType === 'POLYLINE') {
              const pts = [];
              let curX = 0, curY = 0, closed = false, layer = cad.activeLayerId, col = null, lt = 'ByLayer', lts = 1.0;
              while (i < lines.length - 1) {
                const ep = nextPair();
                if (!ep || ep.code === 0) { i -= 2; break; }
                if (ep.code === 10) curX = parseFloat(ep.val);
                if (ep.code === 20) {
                  curY = parseFloat(ep.val);
                  pts.push({ x: curX, y: curY });
                }
                if (ep.code === 70) closed = (parseInt(ep.val) & 1) === 1;
                if (ep.code === 6) lt = ep.val;
                if (ep.code === 48) lts = parseFloat(ep.val);
                if (ep.code === 8) {
                  const foundL = cad.layers.find(l => l.name.toLowerCase() === ep.val.toLowerCase());
                  if (foundL) layer = foundL.id;
                }
                if (ep.code === 62) col = ACI_MAP[Math.abs(parseInt(ep.val))] || null;
              }
              if (pts.length > 1) {
                const pl = createPolyline(pts, false, layer);
                pl.closed = closed;
                if (col) pl.color = col;
                if (lt && lt.toLowerCase() !== 'bylayer') pl.lineType = lt.toLowerCase();
                if (lts && !isNaN(lts)) pl.lineTypeScale = lts;
                cad.entities.push(pl);
                entitiesCount++;
              }
            } else if (entType === 'TEXT' || entType === 'MTEXT') {
              let tx = 0, ty = 0, th = 10, str = '', rot = 0, layer = cad.activeLayerId;
              while (i < lines.length - 1) {
                const ep = nextPair();
                if (!ep || ep.code === 0) { i -= 2; break; }
                if (ep.code === 10) tx = parseFloat(ep.val);
                if (ep.code === 20) ty = parseFloat(ep.val);
                if (ep.code === 40) th = parseFloat(ep.val);
                if (ep.code === 1) str = ep.val;
                if (ep.code === 50) rot = parseFloat(ep.val);
                if (ep.code === 8) {
                  const foundL = cad.layers.find(l => l.name.toLowerCase() === ep.val.toLowerCase());
                  if (foundL) layer = foundL.id;
                }
              }
              if (str) {
                cad.entities.push(createText(tx, ty, str, th, rot, layer));
                entitiesCount++;
              }
            } else if (entType === 'INSERT') {
              let bName = '', ix = 0, iy = 0, sc = 1, rot = 0, layer = cad.activeLayerId;
              while (i < lines.length - 1) {
                const ep = nextPair();
                if (!ep || ep.code === 0) { i -= 2; break; }
                if (ep.code === 2) bName = ep.val;
                if (ep.code === 10) ix = parseFloat(ep.val);
                if (ep.code === 20) iy = parseFloat(ep.val);
                if (ep.code === 41) sc = parseFloat(ep.val);
                if (ep.code === 50) rot = parseFloat(ep.val);
                if (ep.code === 8) {
                  const foundL = cad.layers.find(l => l.name.toLowerCase() === ep.val.toLowerCase());
                  if (foundL) layer = foundL.id;
                }
              }
              if (bName) {
                cad.entities.push(createInsert(bName, ix, iy, sc, rot, layer));
                entitiesCount++;
              }
            } else if (entType === 'POINT') {
              let px = 0, py = 0, layer = cad.activeLayerId;
              while (i < lines.length - 1) {
                const ep = nextPair();
                if (!ep || ep.code === 0) { i -= 2; break; }
                if (ep.code === 10) px = parseFloat(ep.val);
                if (ep.code === 20) py = parseFloat(ep.val);
                if (ep.code === 8) {
                  const foundL = cad.layers.find(l => l.name.toLowerCase() === ep.val.toLowerCase());
                  if (foundL) layer = foundL.id;
                }
              }
              cad.entities.push(createPoint(px, py, layer));
              entitiesCount++;
            } else if (entType === 'ELLIPSE') {
              let cx = 0, cy = 0, mx = 10, my = 0, ratio = 0.5, layer = cad.activeLayerId;
              while (i < lines.length - 1) {
                const ep = nextPair();
                if (!ep || ep.code === 0) { i -= 2; break; }
                if (ep.code === 10) cx = parseFloat(ep.val);
                if (ep.code === 20) cy = parseFloat(ep.val);
                if (ep.code === 11) mx = parseFloat(ep.val);
                if (ep.code === 21) my = parseFloat(ep.val);
                if (ep.code === 40) ratio = parseFloat(ep.val);
                if (ep.code === 8) {
                  const foundL = cad.layers.find(l => l.name.toLowerCase() === ep.val.toLowerCase());
                  if (foundL) layer = foundL.id;
                }
              }
              const rx = Math.hypot(mx, my) || 10;
              const ry = rx * ratio;
              const rot = Math.atan2(my, mx);
              cad.entities.push(createEllipse(cx, cy, rx, ry, rot, layer));
              entitiesCount++;
            } else if (entType === 'SPLINE') {
              const pts: any[] = [];
              let curX = 0, layer = cad.activeLayerId;
              while (i < lines.length - 1) {
                const ep = nextPair();
                if (!ep || ep.code === 0) { i -= 2; break; }
                if (ep.code === 11) curX = parseFloat(ep.val);
                if (ep.code === 21) pts.push({ x: curX, y: parseFloat(ep.val) });
                if (ep.code === 8) {
                  const foundL = cad.layers.find(l => l.name.toLowerCase() === ep.val.toLowerCase());
                  if (foundL) layer = foundL.id;
                }
              }
              if (pts.length >= 2) {
                cad.entities.push(createSpline(pts, false, layer));
                entitiesCount++;
              }
            } else if (entType === 'XLINE' || entType === 'RAY') {
              let x1 = 0, y1 = 0, dx = 1, dy = 0, layer = cad.activeLayerId;
              while (i < lines.length - 1) {
                const ep = nextPair();
                if (!ep || ep.code === 0) { i -= 2; break; }
                if (ep.code === 10) x1 = parseFloat(ep.val);
                if (ep.code === 20) y1 = parseFloat(ep.val);
                if (ep.code === 11) dx = parseFloat(ep.val);
                if (ep.code === 21) dy = parseFloat(ep.val);
                if (ep.code === 8) {
                  const foundL = cad.layers.find(l => l.name.toLowerCase() === ep.val.toLowerCase());
                  if (foundL) layer = foundL.id;
                }
              }
              if (entType === 'XLINE') {
                cad.entities.push(createXLine(x1, y1, x1 + dx, y1 + dy, layer));
              } else {
                cad.entities.push(createRay(x1, y1, x1 + dx, y1 + dy, layer));
              }
              entitiesCount++;
            } else if (entType === 'HATCH') {
              const pts: any[] = [];
              let curX = 0, pat = 'ANSI31', layer = cad.activeLayerId;
              while (i < lines.length - 1) {
                const ep = nextPair();
                if (!ep || ep.code === 0) { i -= 2; break; }
                if (ep.code === 2) pat = ep.val;
                if (ep.code === 10) curX = parseFloat(ep.val);
                if (ep.code === 20) pts.push({ x: curX, y: parseFloat(ep.val) });
                if (ep.code === 8) {
                  const foundL = cad.layers.find(l => l.name.toLowerCase() === ep.val.toLowerCase());
                  if (foundL) layer = foundL.id;
                }
              }
              if (pts.length >= 3) {
                cad.entities.push(createHatch(pts, pat, 8, 45, layer));
                entitiesCount++;
              }
            } else if (entType === 'DIMENSION') {
              let x1 = 0, y1 = 0, x2 = 50, y2 = 0, layer = cad.activeLayerId;
              while (i < lines.length - 1) {
                const ep = nextPair();
                if (!ep || ep.code === 0) { i -= 2; break; }
                if (ep.code === 13) x1 = parseFloat(ep.val);
                if (ep.code === 23) y1 = parseFloat(ep.val);
                if (ep.code === 14) x2 = parseFloat(ep.val);
                if (ep.code === 24) y2 = parseFloat(ep.val);
                if (ep.code === 8) {
                  const foundL = cad.layers.find(l => l.name.toLowerCase() === ep.val.toLowerCase());
                  if (foundL) layer = foundL.id;
                }
              }
              cad.entities.push(createDimension(x1, y1, x2, y2, 15, layer, 'linear'));
              entitiesCount++;
            }
          }
        }
      }

      updateLayersUI();
      zoomExtents();
      logConsole(`DXF Import Complete: Loaded ${entitiesCount} entities across ${layersCount} layer(s).`, 'success');
      requestRedraw();
    }



    function importSVG(svgText) {
      recordState('Import SVG');
      const parser = new DOMParser();
      const doc = parser.parseFromString(svgText, 'image/svg+xml');
      const svgEl = doc.querySelector('svg');
      if (!svgEl) {
        logConsole('Invalid SVG file format.', 'error');
        return;
      }

      let count = 0;
      const layer = cad.activeLayerId;

      doc.querySelectorAll('line').forEach(el => {
        const x1 = parseFloat(el.getAttribute('x1')) || 0;
        const y1 = -(parseFloat(el.getAttribute('y1')) || 0);
        const x2 = parseFloat(el.getAttribute('x2')) || 0;
        const y2 = -(parseFloat(el.getAttribute('y2')) || 0);
        const col = el.getAttribute('stroke');
        const line = createLine(x1, y1, x2, y2, layer);
        if (col && col !== 'none') line.color = col;
        cad.entities.push(line);
        count++;
      });

      doc.querySelectorAll('rect').forEach(el => {
        const x = parseFloat(el.getAttribute('x')) || 0;
        const yTop = parseFloat(el.getAttribute('y')) || 0;
        const w = parseFloat(el.getAttribute('width')) || 10;
        const h = parseFloat(el.getAttribute('height')) || 10;
        const y = -(yTop + h);
        const col = el.getAttribute('stroke');
        const rect = createRectangle(x, y, w, h, layer);
        if (col && col !== 'none') rect.color = col;
        cad.entities.push(rect);
        count++;
      });

      doc.querySelectorAll('ellipse').forEach(el => {
        const [cx,cy,rx,ry] = ['cx','cy','rx','ry'].map(k=>Number(el.getAttribute(k)));
        const transform = el.getAttribute('transform')?.trim();
        let angle = 0;
        if (transform) {
          const match = /^rotate\(([^()]+)\)$/.exec(transform);
          const args = match?.[1].trim().split(/[\s,]+/).map(Number);
          if (!args || args.length!==3 || args[1]!==cx || args[2]!==cy) return;
          angle = -args[0]*Math.PI/180;
        }
        if (![cx,cy,rx,ry,angle].every(Number.isFinite) || rx<=0 || ry<=0) return;
        const ellipse = createEllipse(cx,-cy,rx,ry,angle,layer);
        const col = el.getAttribute('stroke');
        if (col && col!=='none') ellipse.color = col;
        cad.entities.push(ellipse);
        count++;
      });

      doc.querySelectorAll('circle').forEach(el => {
        const cx = parseFloat(el.getAttribute('cx')) || 0;
        const cy = -(parseFloat(el.getAttribute('cy')) || 0);
        const r = parseFloat(el.getAttribute('r')) || 5;
        const col = el.getAttribute('stroke');
        const circ = createCircle(cx, cy, r, layer);
        if (col && col !== 'none') circ.color = col;
        cad.entities.push(circ);
        count++;
      });

      doc.querySelectorAll('polyline, polygon').forEach(el => {
        const ptsAttr = el.getAttribute('points') || '';
        const pts = ptsAttr.trim().split(/[\s,]+/).reduce((acc, val, idx, arr) => {
          if (idx % 2 === 0 && arr[idx + 1] !== undefined) {
            acc.push({ x: parseFloat(val), y: -parseFloat(arr[idx + 1]) });
          }
          return acc;
        }, []);
        if (pts.length > 1) {
          const pl = createPolyline(pts, false, layer);
          pl.closed = el.tagName.toLowerCase() === 'polygon';
          const col = el.getAttribute('stroke');
          if (col && col !== 'none') pl.color = col;
          cad.entities.push(pl);
          count++;
        }
      });

      doc.querySelectorAll('path').forEach(el => {
        const d = el.getAttribute('d') || '';
        const commands = d.match(/([a-df-zA-DF-Z][^a-df-zA-DF-Z]*)/g);
        if (!commands) return;
        const pts = [];
        let curX = 0, curY = 0;
        let closed = false, unsupported=false;

        commands.forEach(cmdStr => {
          const type = cmdStr[0];
          const nums = cmdStr.slice(1).trim().split(/[\s,]+/).map(parseFloat).filter(n => !isNaN(n));
          if (type === 'M' || type === 'm') {
            curX = (type === 'm' ? curX : 0) + (nums[0] || 0);
            curY = (type === 'm' ? curY : 0) + (nums[1] || 0);
            pts.push({ x: curX, y: -curY });
          } else if (type === 'L' || type === 'l') {
            for (let k = 0; k < nums.length; k += 2) {
              curX = (type === 'l' ? curX : 0) + nums[k];
              curY = (type === 'l' ? curY : 0) + nums[k + 1];
              pts.push({ x: curX, y: -curY });
            }
          } else if (type === 'H' || type === 'h') {
            curX = (type === 'h' ? curX : 0) + (nums[0] || 0);
            pts.push({ x: curX, y: -curY });
          } else if (type === 'V' || type === 'v') {
            curY = (type === 'v' ? curY : 0) + (nums[0] || 0);
            pts.push({ x: curX, y: -curY });
          } else if(type==='A'||type==='a'){
            for(let k=0;k+6<nums.length;k+=7){
              const rx=Math.abs(nums[k]),ry=Math.abs(nums[k+1]);
              if(Math.abs(rx-ry)>Math.max(rx,ry,1)*1e-8){unsupported=true;continue;}
              const endX=(type==='a'?curX:0)+nums[k+5],endY=(type==='a'?curY:0)+nums[k+6],chord=Math.hypot(endX-curX,endY-curY),r=Math.max(rx,chord/2);
              if(pts.length&&r>0&&chord>1e-12){let sweep=2*Math.asin(Math.min(1,chord/(2*r)));if(nums[k+3])sweep=2*Math.PI-sweep;pts[pts.length-1].bulge=Math.tan((nums[k+4]?-sweep:sweep)/4);}
              curX=endX;curY=endY;pts.push({x:curX,y:-curY});
            }
          } else if (type === 'Z'  || type === 'z') {
            closed = true;
          }
        });

        if (closed&&pts.length>1&&Math.hypot(pts[0].x-pts[pts.length-1].x,pts[0].y-pts[pts.length-1].y)<1e-8)pts.pop();
        if (pts.length > 1&&!unsupported) {
          const pl = createPolyline(pts,closed,layer);
          pl.closed = closed;
          cad.entities.push(pl);
          count++;
        }
      });

      zoomExtents();
      logConsole(`SVG Import: Loaded ${count} vector entity(s).`, 'success');
      requestRedraw();
    }

    // --- CSV Point Cloud & Node Table Importer ---
    function importCSV(text) {
      recordState('Import CSV');
      const lines = text.split(/\r?\n/);
      let count = 0;
      const pts = [];
      lines.forEach(l => {
        const parts = l.split(/[,;\t\s]+/).map(parseFloat).filter(n => !isNaN(n));
        if (parts.length >= 2) {
          const x = parts.length >= 3 && parts[0] % 1 === 0 ? parts[1] : parts[0];
          const y = parts.length >= 3 && parts[0] % 1 === 0 ? parts[2] : parts[1];
          cad.entities.push(createCircle(x, y, 1.5, 'layer_outline'));
          pts.push({ x, y });
          count++;
        }
      });
      if (pts.length > 1) {
        cad.entities.push(createPolyline(pts, false, 'layer_center'));
      }
      zoomExtents();
      logConsole(`CSV Import: Loaded ${count} coordinate points.`, 'success');
      requestRedraw();
    }

    // --- Unified File Import Controller ---
    function handleFileImport(file: any) {
      if (!file) return;
      const ext = file.name.split('.').pop().toLowerCase();
      if (ext === 'dwg') {
        const reader = new FileReader();
        reader.onload = ev => {
          const res = ev.target?.result as ArrayBuffer;
          if (!res) return;
          const bytes = new Uint8Array(res);
          let headerStr = '';
          for (let j = 0; j < Math.min(6, bytes.length); j++) {
            headerStr += String.fromCharCode(bytes[j]);
          }
          const versions: Record<string, string> = {
            'AC1015': 'AutoCAD 2000 / 2000i / 2002',
            'AC1018': 'AutoCAD 2004 / 2005 / 2006',
            'AC1021': 'AutoCAD 2007 / 2008 / 2009',
            'AC1024': 'AutoCAD 2010 / 2011 / 2012',
            'AC1027': 'AutoCAD 2013 / 2014 / 2015 / 2016 / 2017',
            'AC1032': 'AutoCAD 2018 / 2021 / 2024'
          };
          const verName = versions[headerStr] || `AutoCAD binary signature (${headerStr || 'Unknown'})`;
          const infoEl = document.getElementById('dwgDetectInfo');
          if (infoEl) infoEl.textContent = `Detected "${file.name}" with format ${verName}.`;
          const modalDWG = document.getElementById('modalDWGHelp');
          if (modalDWG) modalDWG.style.display = 'flex';
        };
        reader.readAsArrayBuffer(file.slice(0, 32));
      } else if (ext === 'dxf') {
        const reader = new FileReader();
        reader.onload = ev => importDXF(ev.target?.result as string);
        reader.readAsText(file);
      } else if (ext === 'svg') {
        const reader = new FileReader();
        reader.onload = ev => importSVG(ev.target?.result as string);
        reader.readAsText(file);
      } else if (ext === 'csv' || ext === 'txt') {
        const reader = new FileReader();
        reader.onload = ev => importCSV(ev.target?.result as string);
        reader.readAsText(file);
      } else if (ext === 'json' || ext === 'cad') {
        const reader = new FileReader();
        reader.onload = ev => {
          try {
            const data = JSON.parse(ev.target?.result as string);
            if (data.entities) cad.entities = data.entities;
            if (data.layers) cad.layers = data.layers;
            if (data.blocks) cad.blocks = data.blocks;
            if (data.settings) Object.assign(cad.settings, data.settings);
            updateLayersUI();
            updateStatusBarUnits();
            zoomExtents();
            logConsole(`Opened "${file.name}" project successfully.`, 'success');
          } catch (err) {
            logConsole('Error reading CAD JSON project file.', 'error');
          }
        };
        reader.readAsText(file);
      } else {
        logConsole(`Unsupported file format .${ext}. Supported: DXF, DWG, SVG, JSON, CSV.`, 'error');
      }
    }

    // --- SVG Exporter ---
    function exportSVG(triggerDownload: boolean = true): string {
      // Encode every dynamic XML attribute/text value at the shared export boundary.
      const escapeSVG = (value: unknown): string => String(value ?? '').replace(/[&<>"']/g,
        c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
      const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
      expandBlockGeometry(cad.entities,cad.blocks).forEach(e => {
        const b = getEntityBounds(e);
        bounds.minX = Math.min(bounds.minX, b.xMin); bounds.minY = Math.min(bounds.minY, b.yMin);
        bounds.maxX = Math.max(bounds.maxX, b.xMax); bounds.maxY = Math.max(bounds.maxY, b.yMax);
      });
      const pad = 20;
      const w = Math.max(100, bounds.maxX - bounds.minX + pad * 2);
      const h = Math.max(100, bounds.maxY - bounds.minY + pad * 2);
      const minX = bounds.minX - pad, minY = bounds.minY - pad;

      let svg = `<?xml version="1.0" standalone="no"?>\n<svg width="${escapeSVG(w)}mm" height="${escapeSVG(h)}mm" viewBox="${escapeSVG(minX)} ${escapeSVG(minY)} ${escapeSVG(w)} ${escapeSVG(h)}" xmlns="http://www.w3.org/2000/svg" style="background: #121316;">\n`;
      cad.entities.forEach(e => {
        const l = getLayer(e.layer);
        const col = e.color || (l ? l.color : '#ffffff');
        const sw = Math.max(0.5, (e.lineWidth || (l ? l.lineWidth : 0.25)) * 1.5);
        const ltype = (e.lineType && e.lineType !== 'ByLayer') ? e.lineType : (l ? l.lineType : 'continuous');
        const s = ((e.lineTypeScale !== undefined && e.lineTypeScale !== null) ? e.lineTypeScale : 1.0) * (cad.settings.ltscale || 1.0);
        let sda = '';
        if (ltype === 'dashed') sda = ` stroke-dasharray="${escapeSVG((8 * s).toFixed(1))} ${escapeSVG((6 * s).toFixed(1))}"`;
        else if (ltype === 'center') sda = ` stroke-dasharray="${escapeSVG((16 * s).toFixed(1))} ${escapeSVG((4 * s).toFixed(1))} ${escapeSVG((4 * s).toFixed(1))} ${escapeSVG((4 * s).toFixed(1))}"`;
        else if (ltype === 'phantom') sda = ` stroke-dasharray="${escapeSVG((18 * s).toFixed(1))} ${escapeSVG((4 * s).toFixed(1))} ${escapeSVG((4 * s).toFixed(1))} ${escapeSVG((4 * s).toFixed(1))} ${escapeSVG((4 * s).toFixed(1))} ${escapeSVG((4 * s).toFixed(1))}"`;
        else if (ltype === 'dotted') sda = ` stroke-dasharray="${escapeSVG((3 * s).toFixed(1))} ${escapeSVG((4 * s).toFixed(1))}"`;
        else if (ltype === 'dashdot') sda = ` stroke-dasharray="${escapeSVG((12 * s).toFixed(1))} ${escapeSVG((4 * s).toFixed(1))} ${escapeSVG((3 * s).toFixed(1))} ${escapeSVG((4 * s).toFixed(1))}"`;

        if (e.type === 'line') {
          svg += `<line x1="${escapeSVG(e.x1)}" y1="${escapeSVG(-e.y1)}" x2="${escapeSVG(e.x2)}" y2="${escapeSVG(-e.y2)}" stroke="${escapeSVG(col)}" stroke-width="${escapeSVG(sw)}"${sda} />\n`;
        } else if (e.type === 'circle') {
          svg += `<circle cx="${escapeSVG(e.cx)}" cy="${escapeSVG(-e.cy)}" r="${escapeSVG(e.r)}" stroke="${escapeSVG(col)}" stroke-width="${escapeSVG(sw)}" fill="none"${sda} />\n`;
        } else if (e.type === 'ellipse') {
          const rotate = `rotate(${-(e.rotation||0)*180/Math.PI} ${e.cx} ${-e.cy})`;
          svg += `<ellipse cx="${escapeSVG(e.cx)}" cy="${escapeSVG(-e.cy)}" rx="${escapeSVG(e.rx)}" ry="${escapeSVG(e.ry)}" transform="${escapeSVG(rotate)}" stroke="${escapeSVG(col)}" stroke-width="${escapeSVG(sw)}" fill="none"${sda} />\n`;
        } else if(e.type==='arc'){
          const a={x:e.cx+e.r*Math.cos(e.startAngle),y:e.cy+e.r*Math.sin(e.startAngle)},b={x:e.cx+e.r*Math.cos(e.endAngle),y:e.cy+e.r*Math.sin(e.endAngle)};
          const sweep=e.ccw===false?((e.startAngle-e.endAngle)%(2*Math.PI)+2*Math.PI)%(2*Math.PI):((e.endAngle-e.startAngle)%(2*Math.PI)+2*Math.PI)%(2*Math.PI);
          const d=`M ${a.x} ${-a.y} A ${e.r} ${e.r} 0 ${sweep>Math.PI?1:0} ${e.ccw===false?1:0} ${b.x} ${-b.y}`;
          svg+=`<path d="${escapeSVG(d)}" stroke="${escapeSVG(col)}" stroke-width="${escapeSVG(sw)}" fill="none"${sda} />\n`;
        } else if (e.type === 'rectangle') {
          svg += `<rect x="${escapeSVG(e.x)}" y="${escapeSVG(-(e.y + e.height))}" width="${escapeSVG(e.width)}" height="${escapeSVG(e.height)}" stroke="${escapeSVG(col)}" stroke-width="${escapeSVG(sw)}" fill="none"${sda} />\n`;
        } else if (e.type === 'polyline' && e.points.length > 1) {
          let d=`M ${e.points[0].x} ${-e.points[0].y}`;
          for(const edge of pathEdges(e)){if(edge.arc)d+=` A ${edge.arc.r} ${edge.arc.r} 0 ${Math.abs(edge.arc.sweep)>Math.PI?1:0} ${edge.arc.ccw?0:1} ${edge.b.x} ${-edge.b.y}`;else d+=` L ${edge.b.x} ${-edge.b.y}`;}
          if(e.closed)d+=' Z';svg+=`<path d="${escapeSVG(d)}" stroke="${escapeSVG(col)}" stroke-width="${escapeSVG(sw)}" fill="none"${sda} />\n`;
        } else if (e.type === 'text') {
          svg += `<text x="${escapeSVG(e.x)}" y="${escapeSVG(-e.y)}" font-size="${escapeSVG(e.height)}" fill="${escapeSVG(col)}">${escapeSVG(e.text)}</text>\n`;
        } else if (e.type === 'dimension') {
          const geom = getDimensionGeometry(e);
          if (geom) {
            svg += `<line x1="${escapeSVG(geom.d1.x)}" y1="${escapeSVG(-geom.d1.y)}" x2="${escapeSVG(geom.d2.x)}" y2="${escapeSVG(-geom.d2.y)}" stroke="${escapeSVG(col)}" stroke-width="${escapeSVG(sw)}" />\n`;
            svg += `<line x1="${escapeSVG(geom.p1.x)}" y1="${escapeSVG(-geom.p1.y)}" x2="${escapeSVG(geom.d1.x)}" y2="${escapeSVG(-geom.d1.y)}" stroke="${escapeSVG(col)}" stroke-width="${escapeSVG(sw)}" stroke-dasharray="2 2" />\n`;
            svg += `<line x1="${escapeSVG(geom.p2.x)}" y1="${escapeSVG(-geom.p2.y)}" x2="${escapeSVG(geom.d2.x)}" y2="${escapeSVG(-geom.d2.y)}" stroke="${escapeSVG(col)}" stroke-width="${escapeSVG(sw)}" stroke-dasharray="2 2" />\n`;
            const valStr = formatDimensionValue(geom.measuredLength, e);
            svg += `<text x="${escapeSVG(geom.textCenter.x)}" y="${escapeSVG(-geom.textCenter.y - 3)}" font-size="10" fill="${escapeSVG(col)}" text-anchor="middle">${escapeSVG(valStr)}</text>\n`;
          }
        } else if (e.type === 'hatch') {
          const hLines = generateHatchLines(e);
          hLines.forEach(hl => {
            svg += `<line x1="${escapeSVG(hl.x1)}" y1="${escapeSVG(-hl.y1)}" x2="${escapeSVG(hl.x2)}" y2="${escapeSVG(-hl.y2)}" stroke="${escapeSVG(col)}" stroke-width="0.5" />\n`;
          });
        }
      });
      svg += '</svg>';

      if (triggerDownload && typeof document !== 'undefined') {
        const blob = new Blob([svg], { type: 'image/svg+xml' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `cad_drawing_${cad.settings.units}.svg`;
        a.click();
      }
      logConsole('Exported SVG vector drawing.', 'success');
      return svg;
    }


    function openExportPNGModal() {
      const modal = document.getElementById('modalExportPNG');
      if (modal) modal.style.display = 'flex';
    }

    function closeExportPNGModal() {
      const modal = document.getElementById('modalExportPNG');
      if (modal) modal.style.display = 'none';
    }

    function executePNGDownload() {
      const bg = document.getElementById('pngBgSelect').value; // 'white', 'dark', 'transparent'
      const scale = parseFloat(document.getElementById('pngResSelect').value) || 2;
      const crop = document.getElementById('pngCropSelect').value; // 'extents' or 'viewport'
      const invertWhite = document.getElementById('pngInvertWhite').checked;

      // Calculate bounds
      let targetW = cad.canvas.width;
      let targetH = cad.canvas.height;
      let viewX = cad.viewport.x;
      let viewY = cad.viewport.y;
      let zoom = cad.viewport.zoom;

      if (crop === 'extents' && cad.entities.length > 0) {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        cad.entities.forEach(e => {
          const b = getEntityBounds(e);
          minX = Math.min(minX, b.xMin); minY = Math.min(minY, b.yMin);
          maxX = Math.max(maxX, b.xMax); maxY = Math.max(maxY, b.yMax);
        });
        const pad = 35;
        const dw = maxX - minX + pad * 2, dh = maxY - minY + pad * 2;
        targetW = Math.max(800, Math.min(3840, Math.round(dw * 8)));
        targetH = Math.max(600, Math.min(2160, Math.round(dh * 8)));
        zoom = Math.min(targetW / dw, targetH / dh);
        viewX = (minX + maxX) / 2;
        viewY = (minY + maxY) / 2;
      }

      // Create offscreen canvas
      const offscreen = document.createElement('canvas');
      offscreen.width = Math.round(targetW * scale);
      offscreen.height = Math.round(targetH * scale);
      const octx = offscreen.getContext('2d');

      // Enable export flags for white background color mapping
      if (octx) {
        (octx as any)._isExportWhite = (bg === 'white' && invertWhite);
        const dimUnitOpt = (document.getElementById('pngDimUnitSelect') as HTMLSelectElement)?.value || 'as_drawn';
        (octx as any)._dimPrintUnit = (dimUnitOpt !== 'as_drawn' ? dimUnitOpt : null);

        // Fill background
        if (bg === 'white') {
          octx.fillStyle = '#ffffff';
          octx.fillRect(0, 0, offscreen.width, offscreen.height);
        } else if (bg === 'dark') {
          octx.fillStyle = '#121316';
          octx.fillRect(0, 0, offscreen.width, offscreen.height);
        } // transparent: keep alpha 0

        // Scale context
        octx.save();
        octx.scale(scale, scale);

        // Temporary viewport transforms for offscreen canvas
        const ocx = targetW / 2, ocy = targetH / 2;
        setWorldToScreenOverride(function(wx: number, wy: number) {
          return {
            x: ocx + (wx - viewX) * zoom,
            y: ocy - (wy - viewY) * zoom
          };
        });

        // Draw subtle reference border if on white or dark
        if (bg === 'white') {
          octx.lineWidth = 1;
          octx.strokeStyle = '#e2e8f0';
          octx.strokeRect(10, 10, targetW - 20, targetH - 20);
        }

        // Render all entities
        cad.entities.forEach(ent => {
          renderEntity(octx, ent, false);
        });

        // Restore worldToScreen
        setWorldToScreenOverride(null);
        octx.restore();
      }

      // Trigger download
      const filename = `cad_drawing_${bg}_${scale}x.png`;
      const a = document.createElement('a');
      a.download = filename;
      a.href = offscreen.toDataURL('image/png');
      a.click();

      closeExportPNGModal();
      logConsole(`PNG Export: Downloaded print-ready "${filename}" (${offscreen.width}x${offscreen.height} px, ${bg} background).`, 'success');
    }


// Expose on window
if (typeof window !== 'undefined') {
  const g = window as any;
  g.exportDXF = exportDXF;
  g.importDXF = importDXF;
  g.exportSVG = exportSVG;
  g.importSVG = importSVG;
  g.importCSV = importCSV;
  g.handleFileImport = handleFileImport;
  g.exportPNG = executePNGDownload;
  g.openExportPNGModal = openExportPNGModal;
  g.closeExportPNGModal = closeExportPNGModal;
  g.executePNGDownload = executePNGDownload;
}

export {
  exportDXF,
  importDXF,
  exportSVG,
  importSVG,
  importCSV,
  handleFileImport,
  openExportPNGModal,
  closeExportPNGModal,
  executePNGDownload
};
