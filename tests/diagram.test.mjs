import test from 'node:test';
import assert from 'node:assert/strict';
import {diagramSchema} from '../diagram-schema.mjs';
import {PAGE,MAX_PAGE_SIDE,expandedPage,pageOf,diagramSVG,diagramMarkup,labelLayout,styleFor,flowTemplate,route,anchor,nearestSide,SIDES} from '../public/diagram.js';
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
test('SVG export preserves escaped labels and connector paths without editor handles',()=>{
  const svg=diagramSVG(graph,'Flow <v1>');
  assert.match(svg,/&lt;v1&gt;/);assert.match(svg,/Yes &amp; go/);assert.doesNotMatch(svg,/data-port|diagram-grip|<Input/);
  assert.match(svg,/<path d="M[^"]+ L/);
});

test('template graphs save with ordinary editable shapes and valid connectors',()=>{
  for(const kind of ['linear','branch','loop']){
    let next=0;
    const template=flowTemplate(kind,text=>'translated '+text,()=>String(++next));
    assert.ok(diagramSchema.safeParse(template).success);
    assert.equal(template.shapes.length,kind==='linear'?4:5);
    assert.equal(template.connections.length,kind==='linear'?3:5);
    assert.ok(template.shapes.every(s=>s.label.startsWith('translated ')));
  }
});

test('styled shapes and connectors survive light and dark SVG export',()=>{
  const styled=structuredClone(graph);
  styled.theme='monochrome';
  styled.shapes[0].style={fill:'#abcdef',size:24,bold:true,align:'left'};
  styled.connections[0].style={path:'curved',line:'dashed',start:'circle',end:'open'};
  for(const dark of [false,true]){
    const svg=diagramSVG(styled,'Styled diagram',false,dark);
    assert.match(svg,/fill="#abcdef"/);
    assert.match(svg,/text-anchor="start" font-size="24" font-weight="700"/);
    assert.match(svg,/<path d="M[^"]+ C[^"]+"[^>]+stroke-dasharray="8 5"/);
    assert.match(svg,/<circle cx="-4"/);
    assert.doesNotMatch(svg,/data-port|diagram-grip/);
  }
});

test('plain text exports only lettering and keeps a selectable surface in the editor',()=>{
  const shape={...first,kind:'text',label:'A & B\n说明',style:{size:24,underline:true,valign:'top'}};
  const model={shapes:[shape],connections:[]};
  const svg=diagramSVG(model,'Annotation');
  assert.match(svg,/A &amp; B<\/tspan>/);
  assert.match(svg,/text-decoration="underline"/);
  assert.doesNotMatch(svg,/<rect|<foreignObject|data-port/);
  assert.match(diagramMarkup(model,{interactive:true}),/<rect[^>]+fill="transparent" pointer-events="all"/);
  shape.style.border=true;
  assert.match(diagramSVG(model,'Annotation'),/<g fill="none" stroke="#[a-f0-9]+"/);
});

test('annotation layout respects line breaks, grapheme clusters, vertical alignment and limits',()=>{
  const family='👩‍👩‍👧‍👦';
  const shape={...first,kind:'callout',w:90,h:210,label:'中\n\n'+family+' WWWWWWWWW'};
  const style={...styleFor(shape),valign:'top'};
  const layout=labelLayout(shape,style);
  assert.deepEqual(layout.shown.slice(0,2),['中','']);
  assert.ok(layout.shown.includes(family));
  assert.ok(labelLayout(shape,{...style,valign:'bottom'}).top>layout.top);
  assert.ok(labelLayout({...shape,h:40},style).truncated);
  const graph={shapes:[{...shape,kind:'note',label:'字'.repeat(400)}],connections:[]};
  assert.ok(diagramSchema.safeParse(graph).success);
  graph.shapes[0].kind='process';
  assert.equal(diagramSchema.safeParse(graph).success,false);
});

test('page growth contains all four edges and legacy drawings retain the original page',()=>{
  assert.deepEqual(pageOf(graph),PAGE);
  const left={...first,x:-210,y:-12},right={...last,x:2100,y:2450};
  const page=expandedPage(PAGE,[left,right]);
  const drawing={...graph,page,shapes:[left,right]};
  assert.ok(diagramSchema.safeParse(drawing).success);
  assert.ok(!diagramSchema.safeParse({...drawing,page:undefined}).success);
  assert.ok(!diagramSchema.safeParse({...drawing,page:{...page,width:MAX_PAGE_SIDE+1}}).success);
  assert.deepEqual(expandedPage(page,[left,right]),page);
  assert.ok(diagramSVG(drawing,'Wide').includes('viewBox="'+[page.x,page.y,page.width,page.height].join(' ')+'"'));
  assert.match(diagramSVG(graph,'Old'),/viewBox="0 0 1200 800"/);
});

test('growth at the page limit uses the remaining room without dropping the opposite edge',()=>{
  const page={x:-800,y:0,width:MAX_PAGE_SIDE-12,height:800};
  const next=expandedPage(page,[{x:-810,y:0,w:80,h:42}]);
  assert.equal(next.width,MAX_PAGE_SIDE);
  assert.equal(next.x+next.width,page.x+page.width);
});
