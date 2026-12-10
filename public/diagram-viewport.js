import {PAGE,clamp} from './diagram.js';

// The center is in drawing coordinates; pointer and wheel deltas are CSS pixels.
export class DiagramViewport {
  constructor() {
    this.width=PAGE.width;
    this.height=PAGE.height;
    this.fit();
  }
  fit() {
    this.x=PAGE.width/2;
    this.y=PAGE.height/2;
    this.fixedScale=null;
  }
  get scale() {
    return this.fixedScale??Math.min(this.width/PAGE.width,this.height/PAGE.height);
  }
  get viewBox() {
    const w=this.width/this.scale,h=this.height/this.scale;
    return [this.x-w/2,this.y-h/2,w,h];
  }
  panFrom(startX,startY,dx,dy) {
    this.x=startX-dx/this.scale;
    this.y=startY-dy/this.scale;
  }
  zoomAt(scale,offsetX=0,offsetY=0) {
    const oldScale=this.scale;
    this.fixedScale=clamp(scale,0.1,4);
    this.x+=offsetX*(1/oldScale-1/this.scale);
    this.y+=offsetY*(1/oldScale-1/this.scale);
  }
}
