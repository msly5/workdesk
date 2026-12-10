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
    this.x=this.page.x+this.page.width/2;
    this.y=this.page.y+this.page.height/2;
    this.fixedScale=null;
  }
  get scale() {
    return this.fixedScale??Math.min(this.width/this.page.width,this.height/this.page.height);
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
    this.fixedScale=clamp(scale,Math.min(.1,this.width/this.page.width,this.height/this.page.height),4);
    this.x+=offsetX*(1/oldScale-1/this.scale);
    this.y+=offsetY*(1/oldScale-1/this.scale);
  }
}
