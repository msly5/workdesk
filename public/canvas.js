import {t,formatNumber} from './i18n.js';

const INTERACTIVE = 'button,a,input,textarea,select,[contenteditable]:not([contenteditable="false"]),.edge-group';

// Committed links and the live preview must land on the same side of a card.
export function connectionRoute(source, target, point) {
  const y1 = source.y + 29, y2 = target ? target.y + 29 : point.y;
  const sourceRight = source.x + source.width;
  if (target && target.x < sourceRight + 14 && target.x + target.width > source.x - 14) {
    // Stacked cards need an exterior bend to keep the link clickable.
    const targetRight = target.x + target.width;
    const outer = Math.max(sourceRight, targetRight) + 54;
    const d = `M ${sourceRight} ${y1} C ${outer} ${y1}, ${outer} ${y2}, ${targetRight} ${y2}`;
    return {d, x:(sourceRight + 6 * outer + targetRight) / 8, y:(y1 + y2) / 2, width:72};
  }
  const right = !target || target.x > source.x;
  const x1 = right ? sourceRight : source.x;
  const x2 = target ? target.x + (right ? 0 : target.width) : point.x;
  const curve = Math.max(12, Math.abs(x2 - x1) * .48) * (x2 >= x1 ? 1 : -1);
  const d = `M ${x1} ${y1} C ${x1 + curve} ${y1}, ${x2 - curve} ${y2}, ${x2} ${y2}`;
  return {d, x:(x1 + x2) / 2, y:(y1 + y2) / 2 - 14, width:Math.min(160, Math.abs(x2 - x1) - 6)};
}

export class Canvas {
  get interacting() { return !!this.drag || !!this.minimap?.drag; }
  constructor(options) {
    Object.assign(this, options);
    this.el = document.querySelector('#canvas');
    this.world = document.querySelector('#canvas-world');
    this.nodesEl = document.querySelector('#nodes');
    this.paths = document.querySelector('#edge-paths');
    this.drag = null;
    this.el.addEventListener('pointerdown', event => this.pointerDown(event));
    this.el.addEventListener('pointermove', event => this.pointerMove(event));
    this.el.addEventListener('pointerup', event => this.pointerUp(event));
    this.el.addEventListener('pointercancel', event => this.pointerUp(event));
    this.el.addEventListener('lostpointercapture', event => this.pointerUp(event));
    window.addEventListener('blur', () => {
      if (this.drag) this.pointerUp({ pointerId: this.drag.pointerId });
    });
    this.el.addEventListener('click', event => {
      if (this.wasDragged) { event.preventDefault(); event.stopPropagation(); }
    }, true);
    this.el.addEventListener('auxclick', event => {
      // The middle button pans even over a card or link.
      if (event.button === 1) event.preventDefault();
    });
    this.el.addEventListener('wheel', event => this.wheel(event), { passive: false });
    this.el.addEventListener('dblclick', event => {
      const node = event.target.closest('.node');
      if (node && !this.wasDragged && !event.target.closest(INTERACTIVE)) this.onEdit(node.dataset.id);
    });
    new ResizeObserver(() => this.updateTransform()).observe(this.el);
    new ResizeObserver(() => this.renderEdges()).observe(this.nodesEl);
  }
  render() {
    this.interrupt(false);
    this.minimap?.endDrag();
    if (this.drag) this.pointerUp({ pointerId: this.drag.pointerId });
    const task = this.getTask();
    this.nodesEl.innerHTML = task ? task.nodes.map(node => this.renderCard(node)).join('') : '';
    this.selected = this.nodesEl.querySelector('.node.selected')?.dataset.id ?? null;
    this.updateTransform();
    requestAnimationFrame(() => this.renderEdges());
    this.nodesEl.querySelectorAll('img').forEach(img => img.addEventListener('load', () => this.renderEdges(), { once: true }));
  }
  refreshNode(id) {
    const node = this.getTask()?.nodes.find(n => n.id === id);
    const el = this.nodesEl.querySelector('[data-id="' + id + '"]');
    if (!node || !el) return;
    if (this.drag?.node?.id === id) this.pointerUp({ pointerId: this.drag.pointerId });
    const fragment = document.createElement('template'); fragment.innerHTML = this.renderCard(node);
    el.replaceWith(fragment.content.firstElementChild);
    this.select(this.selected);
    requestAnimationFrame(() => this.renderEdges());
  }
  select(id) {
    const changed = this.selected !== id;
    this.selected = id;
    this.nodesEl.querySelectorAll('.node').forEach(el => el.classList.toggle('selected', el.dataset.id === id));
    if (changed) this.renderEdges();
    else this.minimap?.update();
  }
  get displayView() {
    const task = this.getTask();
    return this.motion && this.motion.task === task ? this.motion.view : task?.viewport;
  }
  interrupt(keepPosition = true) {
    const motion = this.motion;
    if (!motion) return;
    cancelAnimationFrame(motion.frame);
    this.motion = null;
    if (keepPosition && motion.task === this.getTask()) {
      motion.task.viewport = motion.view;
      this.onChange(false);
    }
  }
  moveTo(target, {animate = true, save = true} = {}) {
    const task = this.getTask();
    const start = this.displayView;
    this.interrupt(false);
    // Persist the destination once. Intermediate frames are presentation only.
    task.viewport = target;
    if (save) this.onChange(false);
    if (!animate || !window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches ||
        (start.x === target.x && start.y === target.y && start.zoom === target.zoom)) {
      this.updateTransform();
      return;
    }
    const motion = this.motion = {task, view:start};
    const began = performance.now();
    const tick = now => {
      if (this.motion !== motion) return;
      if (this.getTask() !== task) { this.motion = null; return; }
      const elapsed = Math.max(0, (now - began) / 210);
      if (elapsed < 1) {
        const ease = 1 - (1 - elapsed) ** 3;
        motion.view = {
          x:start.x + (target.x - start.x) * ease,
          y:start.y + (target.y - start.y) * ease,
          zoom:start.zoom + (target.zoom - start.zoom) * ease,
        };
        motion.frame = requestAnimationFrame(tick);
      } else this.motion = null;
      this.updateTransform();
    };
    motion.frame = requestAnimationFrame(tick);
  }
  updateTransform() {
    const view = this.displayView;
    if (!view) return;
    this.world.style.transform = 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.zoom + ')';
    this.el.parentElement.style.backgroundPosition = view.x + 'px ' + view.y + 'px';
    this.el.parentElement.style.backgroundSize = 20 * view.zoom + 'px ' + 20 * view.zoom + 'px';
    document.querySelector('#zoom-value').textContent = formatNumber(view.zoom,{style:'percent',maximumFractionDigits:0});
    this.minimap?.update();
  }
  renderEdges() {
    this.minimap?.update();
    const task = this.getTask();
    if (!task) { this.paths.innerHTML = ''; return; }
    const nodes = new Map(task.nodes.map(node => [node.id,node]));
    this.paths.innerHTML = task.edges.map(edge => {
      const a = nodes.get(edge.source), b = nodes.get(edge.target);
      if (!a || !b) return '';
      const {d,x,y,width} = connectionRoute(a,b);
      const related = this.selected === a.id || this.selected === b.id;
      const label = this.escape(edge.label || '');
      const description = label || this.escape(t('点击编辑卡片关联'));
      return `<g class="edge-group${related ? ' related' : ''}" data-edge="${this.escape(edge.id)}" aria-label="${this.escape(t('卡片关联'))}">
        <title>${description}</title><path class="edge-hit" d="${d}"/><path class="edge-path" d="${d}"/>
        ${label && width > 10 ? `<foreignObject x="${x - width / 2}" y="${y - 8}" width="${width}" height="16">
          <div class="edge-label" title="${label}" xmlns="http://www.w3.org/1999/xhtml">${label}</div>
        </foreignObject>` : ''}
      </g>`;
    }).join('') + this.connectionPreview() + this.alignmentGuides();
  }
  alignmentGuides() {
    const drag = this.drag;
    if (!drag?.node || !drag.moved) return '';
    // Read heights once per gesture. Guides are visual only, never snap the pointer.
    drag.heights ??= new Map([...this.nodesEl.querySelectorAll('.node')].map(el => [el.dataset.id,el.offsetHeight || 200]));
    const height = n => drag.heights.get(n.id) || 200;
    const a = drag.node;
    const pad = 12 / drag.task.viewport.zoom;
    let dx = 3 / drag.task.viewport.zoom, dy = dx, vertical = '', horizontal = '';
    for (const b of drag.task.nodes) {
      if (a === b) continue;
      for (const fraction of [0, .5, 1]) {
        const x = b.x + fraction * b.width, y = b.y + fraction * height(b);
        const gapX = Math.abs(a.x + fraction * a.width - x), gapY = Math.abs(a.y + fraction * height(a) - y);
        if (gapX < dx) {
          dx = gapX;
          vertical = `M ${x} ${Math.min(a.y,b.y) - pad} V ${Math.max(a.y + height(a),b.y + height(b)) + pad}`;
        }
        if (gapY < dy) {
          dy = gapY;
          horizontal = `M ${Math.min(a.x,b.x) - pad} ${y} H ${Math.max(a.x + a.width,b.x + b.width) + pad}`;
        }
      }
    }
    return vertical || horizontal ? `<path class="alignment-guide" d="${vertical} ${horizontal}"/>` : '';
  }
  connectionPreview() {
    const drag = this.drag;
    if (drag?.kind !== 'connection' || !drag.moved) return '';
    const source = drag.task.nodes.find(node => node.id === drag.source);
    if (!source) return '';
    const target = drag.task.nodes.find(node => node.id === drag.target);
    return `<path class="edge-preview" d="${connectionRoute(source,target,drag.point).d}"/>`;
  }
  connectionTarget(event, drag) {
    const el = document.elementFromPoint(event.clientX, event.clientY)?.closest('.node');
    const id = el?.dataset.id;
    return el && this.nodesEl.contains(el) && id !== drag.source && drag.task.nodes.some(node => node.id === id) ? id : null;
  }
  cancelConnectionDrag() {
    if (this.drag?.kind === 'connection') this.pointerUp({ pointerId:this.drag.pointerId, type:'pointercancel' });
  }
  pointerDown(event) {
    if (this.interacting || (event.button !== 0 && event.button !== 1)) return;
    const task = this.getTask(); if (!task) return;
    this.interrupt();
    const handle = event.button === 0 ? event.target.closest('[data-connect]') : null;
    if (handle && task.nodes.some(node => node.id === handle.dataset.connect)) {
      event.preventDefault();
      this.onConnectionStart(handle.dataset.connect);
      this.drag = { kind:'connection', task, source:handle.dataset.connect, captureEl:this.el, pointerId:event.pointerId, startX:event.clientX, startY:event.clientY, moved:false, target:null, point:this.point(event.clientX,event.clientY) };
      this.el.setPointerCapture(event.pointerId);
      return;
    }
    if (event.button === 0 && (this.isConnecting() || event.target.closest(INTERACTIVE))) return;
    const nodeEl = event.button === 0 ? event.target.closest('.node') : null;
    const node = nodeEl ? task.nodes.find(n => n.id === nodeEl.dataset.id) : null;
    if (event.button === 0) {
      this.onSelect(node?.id ?? null);
      nodeEl?.focus({ preventScroll: true });
    }
    // Prevent native text/image dragging before it starts. Capture the card itself
    // so an ordinary double click still targets that card and opens its editor.
    event.preventDefault();
    const captureEl = nodeEl || this.el;
    this.drag = { task, captureEl, pointerId:event.pointerId, startX:event.clientX, startY:event.clientY, moved:false, node, nodeEl, x:node ? node.x : task.viewport.x, y:node ? node.y : task.viewport.y };
    captureEl.setPointerCapture(event.pointerId);
  }
  pointerMove(event) {
    if (!this.drag || event.pointerId !== this.drag.pointerId) return;
    const task = this.getTask();
    if (task !== this.drag.task) { this.pointerUp({pointerId:event.pointerId,type:'pointercancel'}); return; }
    event.preventDefault();
    const dx = event.clientX - this.drag.startX, dy = event.clientY - this.drag.startY;
    if (!this.drag.moved && Math.hypot(dx, dy) < 4) return;
    this.drag.moved = true;
    if (this.drag.kind === 'connection') {
      const source = task.nodes.find(node => node.id === this.drag.source);
      if (!source) { this.cancelConnectionDrag(); return; }
      this.drag.point = this.point(event.clientX,event.clientY);
      const target = this.connectionTarget(event,this.drag);
      if (this.drag.target !== target) {
        this.drag.target = target;
        this.nodesEl.querySelectorAll('.node').forEach(el => el.classList.toggle('connection-target',el.dataset.id === target));
      }
      const preview = this.paths.querySelector?.('.edge-preview');
      if (preview) {
        const destination = task.nodes.find(node => node.id === target);
        preview.setAttribute('d', connectionRoute(source,destination,this.drag.point).d);
      } else this.renderEdges();
      return;
    }
    if (this.drag.node) {
      this.drag.nodeEl.classList.add('dragging');
      this.drag.node.x = Math.round(this.drag.x + dx / task.viewport.zoom);
      this.drag.node.y = Math.round(this.drag.y + dy / task.viewport.zoom);
      this.drag.nodeEl.style.left = this.drag.node.x + 'px';
      this.drag.nodeEl.style.top = this.drag.node.y + 'px';
      this.renderEdges();
    } else {
      this.el.classList.add('panning');
      task.viewport.x = this.drag.x + dx; task.viewport.y = this.drag.y + dy;
      this.updateTransform();
    }
  }
  pointerUp(event) {
    if (!this.drag || event.pointerId !== this.drag.pointerId) return;
    if (this.drag.kind === 'connection' && event.type === 'pointerup') {
      this.pointerMove(event);
      if (!this.drag) return;
    }
    const drag = this.drag;
    this.drag = null;
    this.wasDragged = drag.moved;
    drag.nodeEl?.classList.remove('dragging');
    this.el.classList.remove('panning');
    if (drag.captureEl.hasPointerCapture(event.pointerId)) drag.captureEl.releasePointerCapture(event.pointerId);
    if (drag.kind === 'connection') {
      this.nodesEl.querySelectorAll('.connection-target').forEach(el => el.classList.remove('connection-target'));
      if (event.type === 'pointerup' && drag.moved && this.getTask() === drag.task && drag.task.nodes.some(node => node.id === drag.source) && drag.target) this.onConnect(drag.source,drag.target);
      this.onConnectionEnd();
      this.renderEdges();
    } else if (drag.moved) {
      if (drag.node) this.renderEdges();
      this.onChange(Boolean(drag.node));
    }
    setTimeout(() => { this.wasDragged = false; }, 0);
  }
  wheel(event) {
    if (!this.getTask()) return;
    event.preventDefault();
    if (this.interacting) return;
    this.interrupt();
    // Trackpads report pixels; some mice report lines or pages.
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.el.clientHeight : 1;
    let dx = event.deltaX * unit, dy = event.deltaY * unit;
    if (event.ctrlKey || event.metaKey) {
      const rect = this.el.getBoundingClientRect();
      this.zoom(Math.exp(-dy * .003), event.clientX - rect.left, event.clientY - rect.top, false);
    } else {
      if (event.shiftKey && !dx) { dx = dy; dy = 0; }
      const view = this.getTask().viewport;
      view.x -= dx; view.y -= dy;
      this.updateTransform(); this.onChange(false);
    }
  }
  zoom(factor, cx = this.el.clientWidth / 2, cy = this.el.clientHeight / 2, animate = true) {
    if (this.interacting) return;
    const view = this.getTask()?.viewport; if (!view) return;
    const zoom = Math.min(2, Math.max(.2, view.zoom * factor));
    this.moveTo({x:cx - (cx - view.x) * zoom / view.zoom, y:cy - (cy - view.y) * zoom / view.zoom, zoom}, {animate});
  }
  fit(nodes = this.getTask()?.nodes, save = true) {
    this.minimap?.endDrag();
    const task = this.getTask();
    if (!task || this.drag) return;
    let target;
    if (!nodes?.length) target = {x:0,y:0,zoom:1};
    else {
      const heights = new Map([...this.nodesEl.querySelectorAll('.node')].map(el => [el.dataset.id, el.offsetHeight]));
      const left = Math.min(...nodes.map(n => n.x)), top = Math.min(...nodes.map(n => n.y));
      const width = Math.max(...nodes.map(n => n.x + n.width)) - left;
      const height = Math.max(...nodes.map(n => n.y + (heights.get(n.id) || 200))) - top;
      const w = this.el.clientWidth, h = this.el.clientHeight;
      // Both toolbars float over the canvas and may occupy different rows.
      const tools = document.querySelector('#floating-tools'), zoomBar = document.querySelector('.zoom-toolbar');
      const available = Math.max(80, Math.min(tools?.offsetTop ?? h, zoomBar?.offsetTop ?? h) - 66);
      const fitZoom = (widthPx,heightPx) => Math.max(.2, Math.min(1, (widthPx - 40) / Math.max(1, width), heightPx / Math.max(1, height)));
      let areaWidth = w, areaHeight = available;
      // On explicit fit, leave an expanded minimap clear. Choose the larger
      // of the two usable rectangles to avoid needless zooming out.
      const map = this.minimap?.root;
      if (save && map?.offsetWidth && !this.minimap.collapsed) {
        const beside = map.offsetLeft, below = Math.max(80,available - Math.max(0,map.offsetTop + map.offsetHeight - 40));
        if (fitZoom(beside,available) > fitZoom(w,below)) areaWidth = beside;
        else areaHeight = below;
      }
      const zoom = fitZoom(areaWidth,areaHeight);
      target = {x:(areaWidth - width * zoom) / 2 - left * zoom, y:52 + available - areaHeight + (areaHeight - height * zoom) / 2 - top * zoom, zoom};
    }
    this.moveTo(target, {animate:save, save});
  }
  point(clientX, clientY) {
    this.interrupt();
    const rect = this.el.getBoundingClientRect(), view = this.getTask().viewport;
    return { x:Math.round((clientX - rect.left - view.x) / view.zoom), y:Math.round((clientY - rect.top - view.y) / view.zoom) };
  }
  newPosition() {
    this.interrupt();
    const task = this.getTask(), view = task.viewport;
    const heights = new Map([...this.nodesEl.querySelectorAll('.node')].map(el => [el.dataset.id,el.offsetHeight]));
    const left = Math.round((35 - view.x) / view.zoom), top = Math.round((50 - view.y) / view.zoom);
    const columns = Math.max(1, Math.floor((this.el.clientWidth / view.zoom - 55) / 350));
    const overlaps = (x,y) => task.nodes.some(n => x < n.x+n.width+28 && x+310+28 > n.x && y < n.y+(heights.get(n.id)||240)+28 && y+240+28 > n.y);
    for (let row=0;row<50;row++) {
      for(let col=0;col<columns;col++) {
        const x=left+col*350,y=top+row*300;
        if(!overlaps(x,y)) {
          if((y*view.zoom+view.y)>this.el.clientHeight-330) {
            view.y=60-y*view.zoom;
            this.updateTransform();
          }
          return {x,y};
        }
      }
    }
    const y=Math.max(0,...task.nodes.map(n=>n.y+(heights.get(n.id)||240)))+45;
    view.y=60-y*view.zoom;this.updateTransform();
    return {x:left,y};
  }
}
