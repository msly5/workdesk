import test from 'node:test';
import assert from 'node:assert/strict';
import {diagramSVG,drawioXML,route,anchor,nearestSide,SIDES} from '../public/diagram.js';
const first={id:'a',kind:'data',color:'blue',x:40,y:80,w:160,h:72,label:'<Input & "review">'};
const last={...first,id:'b',x:400,y:310,kind:'decision',label:'Ready?'};
const graph={shapes:[first,last],connections:[{id:'c',source:'a',target:'b',from:'right',to:'left',label:'Yes & go'}]};

test('connectors meet their chosen boundaries after movement and resizing',()=>{
  for(const shape of [last,{...last,x:0,y:0,w:240,h:160}]) for(const from of SIDES) for(const to of SIDES) {
    const points=route(first,from,shape,to);
    assert.deepEqual(points[0],anchor(first,from));assert.deepEqual(points.at(-1),anchor(shape,to));
    assert.ok(points.every(([x,y],i)=>!i||x===points[i-1][0]||y===points[i-1][1]));
    const [x,y]=points.at(-1);assert.equal(nearestSide(shape,{x,y}),to);
  }
});
test('exports preserve escaped labels and editable relationships without editor handles',()=>{
  const svg=diagramSVG(graph,'Flow <v1>');
  assert.match(svg,/&lt;v1&gt;/);assert.match(svg,/Yes &amp; go/);assert.doesNotMatch(svg,/data-port|diagram-grip|<Input/);
  const xml=drawioXML(graph,'Flow <v1>');
  assert.match(xml,/source="s-a" target="s-b"/);assert.match(xml,/value="&lt;Input &amp; &quot;review&quot;&gt;"/);
  assert.match(xml,/exitX=1;exitY=0.5;entryX=0;entryY=0.5/);
});
