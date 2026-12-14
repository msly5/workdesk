import {PAGE,clamp} from './diagram.js';

// The center is in drawing coordinates; pointer and wheel deltas are CSS pixels.
export class DiagramViewport {
  constructor(page=PAGE) {
    this.page=page;
    this.width=PAGE.width;
    this.height=PAGE.height;
    this.fit();
  }
  fit() {
    this.frame = null;
    this.x=this.page.x+this.page.width/2;
    this.y=this.page.y+this.page.height/2;
    this.fixedScale=null;
  }
  fitShapes(shapes) {
    if (!shapes.length) return this.fit();
    const left = Math.min(...shapes.map(s => s.x)), right = Math.max(...shapes.map(s => s.x+s.w));
    const top = Math.min(...shapes.map(s => s.y)), bottom = Math.max(...shapes.map(s => s.y+s.h));
    this.x = (left+right)/2;
    this.y = (top+bottom)/2;
    this.frame = {width:right-left, height:bottom-top};
    this.resize(this.width,this.height);
  }
  resize(width,height) {
    this.width=width;
    this.height=height;
    if (!this.frame) return;
    const margin = Math.min(36, width/10, height/10);
    this.fixedScale = Math.min(2, (width-2*margin)/this.frame.width, (height-2*margin)/this.frame.height);
  }
  get scale() {
    return this.fixedScale??Math.min(this.width/this.page.width,this.height/this.page.height);
  }
  get viewBox() {
    const w=this.width/this.scale,h=this.height/this.scale;
    return [this.x-w/2,this.y-h/2,w,h];
  }
  panFrom(startX,startY,dx,dy) {
    this.frame=null;
    this.x=startX-dx/this.scale;
    this.y=startY-dy/this.scale;
  }
  zoomAt(scale,offsetX=0,offsetY=0) {
    this.frame=null;
    const oldScale=this.scale;
    this.fixedScale=clamp(scale,Math.min(.1,this.width/this.page.width,this.height/this.page.height),4);
    this.x+=offsetX*(1/oldScale-1/this.scale);
    this.y+=offsetY*(1/oldScale-1/this.scale);
  }
}
