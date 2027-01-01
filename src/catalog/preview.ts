import { pathEdges } from '../polyline-geometry';
import type { PreparedGeometry } from './import';
/** Independent canvas: preview never changes the drawing viewport or layer state. */
export class PreviewService {
  private zoom = 1; private pan = { x: 0, y: 0 }; private data: PreparedGeometry | null = null; private hidden = new Set<string>(); private observer: ResizeObserver;
  constructor(private canvas: HTMLCanvasElement) {
    let drag: any = null;
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      this.zoom = Math.min(100, Math.max(.05, this.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
      this.draw();
    }, { passive: false });
    canvas.onpointerdown = e => {
      drag = { x: e.clientX, y: e.clientY, px: this.pan.x, py: this.pan.y };
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove = e => {
      if (drag) {
        this.pan = { x: drag.px + e.clientX - drag.x, y: drag.py + e.clientY - drag.y };
        this.draw();
      }
    };
    canvas.onpointerup = canvas.onpointercancel = () => {
      drag = null;
    };
    this.observer = new ResizeObserver(() => this.draw());
    this.observer.observe(canvas);
  }
  set(data: PreparedGeometry | null) {
    this.data = data;
    this.hidden.clear();
    this.fit();
  } fit() {
    this.zoom = 1;
    this.pan = { x: 0, y: 0 };
    this.draw();
  } layer(name: string, visible: boolean) {
    visible ? this.hidden.delete(name) : this.hidden.add(name);
    this.draw();
  }
  draw() {
    if (!this.canvas.clientWidth || !this.canvas.clientHeight) return;
    const canvas = this.canvas, w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight), ratio = devicePixelRatio || 1;
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = '#101820';
    ctx.fillRect(0, 0, w, h);
    if (!this.data) return;
    const b = this.data.bounds, s = Math.min((w - 32) / Math.max(1e-5, b.xMax - b.xMin), (h - 32) / Math.max(1e-5, b.yMax - b.yMin)) * this.zoom;
    ctx.translate(w / 2 + this.pan.x, h / 2 + this.pan.y);
    ctx.scale(s, -s);
    ctx.translate(-(b.xMin + b.xMax) / 2, -(b.yMin + b.yMax) / 2);
    ctx.strokeStyle = '#3ad7e9';
    ctx.fillStyle = '#dceaf4';
    ctx.lineWidth = 1.4 / s;
    ctx.save();
    ctx.setLineDash([4 / s, 4 / s]);
    ctx.strokeStyle = '#66798a';
    ctx.strokeRect(b.xMin, b.yMin, b.xMax - b.xMin, b.yMax - b.yMin);
    ctx.restore();
    for (const e of this.data.entities) {
      if (this.hidden.has(e.layer)) continue;
      ctx.beginPath();
      if (e.type === 'line') {
        ctx.moveTo(e.x1, e.y1);
        ctx.lineTo(e.x2, e.y2);
      } else if (e.type === 'rectangle') ctx.rect(e.x, e.y, e.width, e.height); else if (e.type === 'polyline') {
        const edges = pathEdges(e);
        if (edges.length) {
          ctx.moveTo(edges[0].a.x, edges[0].a.y);
          for (const edge of edges) {
            if (edge.arc) {
              const a = edge.arc;
              ctx.arc(a.cx, a.cy, a.r, a.startAngle, a.endAngle, !a.ccw);
            } else ctx.lineTo(edge.b.x, edge.b.y);
          }
          if (e.closed) ctx.closePath();
        }
      } else if (e.type === 'circle' || e.type === 'arc') ctx.arc(e.cx, e.cy, e.r, e.startAngle || 0, e.type === 'circle' ? 2 * Math.PI : e.endAngle, e.type === 'arc' && !e.ccw); else if (e.type === 'ellipse') ctx.ellipse(e.cx, e.cy, e.rx, e.ry, e.rotation || 0, 0, 2 * Math.PI); else if (e.type === 'point') {
        ctx.moveTo(e.x - 2 / s, e.y);
        ctx.lineTo(e.x + 2 / s, e.y);
        ctx.moveTo(e.x, e.y - 2 / s);
        ctx.lineTo(e.x, e.y + 2 / s);
      } else if (e.type === 'text') {
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.rotate((e.rotation || 0) * Math.PI / 180);
        ctx.scale(1, -1);
        ctx.font = `${e.height}px sans-serif`;
        ctx.fillText(e.text, 0, 0);
        ctx.restore();
      }
      ctx.stroke();
    }

  }
}
