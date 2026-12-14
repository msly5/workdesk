import test from 'node:test';
import assert from 'node:assert/strict';
import {DiagramViewport} from '../public/diagram-viewport.js';

test('fit drawing centers distant objects and caps the magnification of a small selection',()=>{
  const view=new DiagramViewport({x:-4000,y:-1000,width:24000,height:12000});
  view.width=800; view.height=600;
  const shapes=[{x:-2000,y:0,w:200,h:100},{x:6000,y:600,w:100,h:200}];
  view.fitShapes(shapes);
  assert.equal(view.x,2050);
  assert.equal(view.y,400);
  assert.ok(view.scale*8100<=730);
  view.resize(400,600);
  assert.ok(view.scale*8100<=330);
  const zoom=view.scale;
  view.panFrom(view.x,view.y,80,0);
  view.resize(800,600);
  assert.equal(view.scale,zoom);
  view.fitShapes(shapes.slice(0,1));
  assert.equal(view.scale,2);
  assert.equal(view.x,-1900);
  view.fitShapes([]);
  assert.equal(view.fixedScale,null);
  assert.equal(view.x,8000);
});

test('a drag in screen pixels translates the drawing equally at fit and explicit zoom',()=>{
  for(const zoom of [null,.75,2]){
    const view=new DiagramViewport();
    view.width=600;view.height=500;
    if(zoom)view.zoomAt(zoom);
    const [left,top,width,height]=view.viewBox;
    const {x,y,scale}=view;
    view.panFrom(x,y,55,-31);
    const [nextLeft,nextTop,...size]=view.viewBox;
    assert.ok(Math.abs((left-nextLeft)*scale-55)<1e-9);
    assert.ok(Math.abs((top-nextTop)*scale+31)<1e-9);
    assert.deepEqual(size,[width,height]);
    view.fit();
    assert.deepEqual(view.viewBox,[0,-100,1200,1000]);
  }
});

test('zoom keeps the world point under the pointer fixed after panning, even at the zoom limit',()=>{
  const view=new DiagramViewport();
  view.width=900;view.height=450;
  view.panFrom(view.x,view.y,-80,140);
  const pointer=()=>[view.x+180/view.scale,view.y-100/view.scale];
  const initial=pointer();
  for(const scale of [1.5,99,.01]){
    view.zoomAt(scale,180,-100);
    pointer().forEach((value,i)=>assert.ok(Math.abs(value-initial[i])<1e-9));
  }
});

test('fit centers a resized page even when it extends above and to the left of zero',()=>{
  const view=new DiagramViewport({x:-700,y:-800,width:3000,height:2000});
  view.width=900;view.height=600;
  assert.deepEqual(view.viewBox,[-700,-800,3000,2000]);
  view.zoomAt(2);view.panFrom(view.x,view.y,100,200);view.fit();
  assert.deepEqual(view.viewBox,[-700,-800,3000,2000]);
});
