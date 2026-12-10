// Workdesk diagrams use page coordinates. The editor, thumbnail and SVG export share the geometry.
export const PAGE = {x:0,y:0,width:1200,height:800};
export const MAX_PAGE_SIDE=32768;
export const pageOf=graph=>({...PAGE,...graph.page});

export function expandedPage(page,shapes) {
  if(!shapes.length)return page;
  function expand(start,size,low,high){
    const end=start+size;
    if(low>=start && high<=end)return [start,size];
    // Grow in strips so a small drag leaves room for the next step.
    const nextStart=Math.max(-MAX_PAGE_SIDE,Math.ceil(Math.max(end,high))-MAX_PAGE_SIDE,start-256*Math.ceil(Math.max(0,start-low)/256));
    const nextEnd=Math.min(nextStart+MAX_PAGE_SIDE,end+256*Math.ceil(Math.max(0,high-end)/256));
    return [nextStart,nextEnd-nextStart];
  }
  const [x,width]=expand(page.x,page.width,Math.min(...shapes.map(s=>s.x)),Math.max(...shapes.map(s=>s.x+s.w)));
  const [y,height]=expand(page.y,page.height,Math.min(...shapes.map(s=>s.y)),Math.max(...shapes.map(s=>s.y+s.h)));
  if(x===page.x && y===page.y && width===page.width && height===page.height)return page;
  return {x,y,width,height};
}
export const ANNOTATIONS = ['text','note','callout'];
export const labelLimit = kind => ANNOTATIONS.includes(kind)?1024:kind?160:80;
export const KINDS = [...ANNOTATIONS, 'process', 'decision', 'terminal', 'data', 'database', 'ellipse', 'document', 'subprocess', 'preparation', 'manual', 'delay', 'card'];
export const THEMES = ['classic','blueprint','monochrome'];
export const CARD_LOOKS = ['default','outline','accent','soft'];
export const ARROWS = ['none','triangle','open','diamond','circle'];
export const LINES = ['solid','dashed','dotted'];
export const SIDES = ['left', 'right', 'top', 'bottom'];
export const COLORS = {
  violet:['#f0edff','#7663ba','#392d58'], blue:['#e6f1ff','#507baa','#233e5d'],
  green:['#e3f5ec','#53856a','#274c39'], amber:['#fff1d5','#aa8241','#60451e'],
  rose:['#fce7ec','#ae687c','#622f40']
};
export const emptyDiagram = () => ({shapes:[], connections:[]});
const xml = text => String(text).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/[&<>"']/g, char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char]));
export const clamp = (n, min, max) => Math.max(min, Math.min(n,max));
export function anchor(shape, side) {
  const {x,y,w,h}=shape;
  const inset=({data:.08,manual:.07}[shape.kind]??0)*w;
  if(shape.kind==='callout' && side==='bottom')return [x+w*.25,y+h];
  return {left:[x+inset,y+h/2],right:[x+w-inset,y+h/2],top:[x+w/2,y],bottom:[x+w/2,y+h-(shape.kind==='document'?h*.09:0)]}[side];
}
export function nearestSide(shape, point) {
  const dx=(point.x-shape.x-shape.w/2)/shape.w, dy=(point.y-shape.y-shape.h/2)/shape.h;
  return Math.abs(dx)>Math.abs(dy) ? (dx<0?'left':'right') : (dy<0?'top':'bottom');
}
const normal={left:[-1,0],right:[1,0],top:[0,-1],bottom:[0,1]};
export function route(a, from, b, to) {
  const p=anchor(a,from), q=anchor(b,to);
  const offset=(p,s)=>p.map((v,i)=>v+normal[s][i]*16);
  const u=offset(p,from), v=offset(q,to);
  const horizontal=s=>normal[s][0]!==0;
  let turns;
  if (horizontal(from)!==horizontal(to)) turns=[horizontal(from)?[v[0],u[1]]:[u[0],v[1]]];
  else if (horizontal(from)) {
    const mid=from===to?(from==='left'?Math.min:Math.max)(u[0],v[0]):(u[0]+v[0])/2;
    turns=[[mid,u[1]],[mid,v[1]]];
    if (from!==to && (v[0]-u[0])*normal[from][0]<0) {
      const y=Math.min(a.y,b.y)-16;turns=[[u[0],y],[v[0],y]];
    }
  } else {
    const mid=from===to?(from==='top'?Math.min:Math.max)(u[1],v[1]):(u[1]+v[1])/2;
    turns=[[u[0],mid],[v[0],mid]];
    if (from!==to && (v[1]-u[1])*normal[from][1]<0) {
      const x=Math.min(a.x,b.x)-16;turns=[[x,u[1]],[x,v[1]]];
    }
  }
  return [p,u,...turns,v,q];
}
export function shapeOutline(kind,w,h,radius=5) {
  switch(kind) {
    case 'note': {
      const fold=Math.min(16,h/4,w/4);
      return `<path d="M0 0H${w-fold}L${w} ${fold}V${h}H0Z"/><path d="M${w-fold} 0V${fold}H${w}" fill="none"/>`;
    }
    case 'callout': return `<path d="M0 0H${w}V${h*.78}H${w*.43}L${w*.25} ${h}V${h*.78}H0Z"/>`;
    case 'card': return `<path d="M16 0H${w}V${h}H0V16Z"/>`;
    case 'document': return `<path d="M0 0H${w}V${h*.91}C${w*.68} ${h*.62} ${w*.32} ${h*1.20} 0 ${h*.91}Z"/>`;
    case 'subprocess': return `<rect width="${w}" height="${h}" rx="${radius}"/><path d="M10 0V${h}M${w-10} 0V${h}" fill="none"/>`;
    case 'preparation': return `<polygon points="${[[w*.14,0],[w*.86,0],[w,h/2],[w*.86,h],[w*.14,h],[0,h/2]].join(' ')}"/>`;
    case 'manual': return `<polygon points="${[[0,0],[w,0],[w*.86,h],[w*.14,h]].join(' ')}"/>`;
    case 'delay': return `<path d="M0 0H${w*.66}A${w*.34} ${h/2} 0 0 1 ${w*.66} ${h}H0Z"/>`;
    case 'decision':return '<polygon points="'+[[w/2,0],[w,h/2],[w/2,h],[0,h/2]].join(' ')+'"/>';
    case 'data':return '<polygon points="'+[[w*.16,0],[w,0],[w*.84,h],[0,h]].join(' ')+'"/>';
    case 'ellipse':return '<ellipse cx="'+w/2+'" cy="'+h/2+'" rx="'+w/2+'" ry="'+h/2+'"/>';
    case 'database':return '<path d="M0 10C0 -3 '+w+' -3 '+w+' 10V'+(h-10)+'C'+w+' '+(h+3)+' 0 '+(h+3)+' 0 '+(h-10)+'ZM0 10C0 23 '+w+' 23 '+w+' 10"/>';
    default:return '<rect width="'+w+'" height="'+h+'" rx="'+(kind==='terminal'?h/2:radius)+'"/>';
  }
}
const graphemes=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null;
let measureContext;
function wrap(label,width,style) {
  if(typeof document!=='undefined')measureContext??=document.createElement('canvas').getContext('2d');
  if(measureContext)measureContext.font=`${style.italic?'italic':'normal'} ${style.bold?700:400} ${style.size}px system-ui, sans-serif`;
  const measure=text=>measureContext?measureContext.measureText(text).width:
    [...text].reduce((sum,c)=>sum+(c.codePointAt(0)>255?1:0.56)*style.size,0);
  const lines=[];
  for(const paragraph of label.replace(/\r\n?/g,'\n').split('\n')){
    if(measure(paragraph)<=width){lines.push(paragraph);continue;}
    let line='';
    for(const token of paragraph.match(/\s+|[^\s]+/gu)){
      if(measure(line+token)<=width){line+=token;continue;}
      if(line.trim()){lines.push(line.trimEnd());line='';}
      if(!token.trim())continue;
      if(measure(token)<=width){line=token;continue;}
      for(const unit of graphemes?graphemes.segment(token):token){
        const segment=unit.segment??unit;
        if(line && measure(line+segment)>width){lines.push(line);line='';}
        line+=segment;
      }
    }
    if(line || !paragraph.trim())lines.push(line);
  }
  return lines;
}
export function labelLayout(s,style) {
  const annotation=ANNOTATIONS.includes(s.kind);
  const left=annotation?8:(s.w-s.w*(s.kind==='decision'?.55:.8)+8)/2;
  const right=s.kind==='note'?18:left;
  const width=Math.max(12,s.w-left-right), lineHeight=style.size*1.18;
  const body=s.kind==='callout'?.78:1;
  const padding=annotation?6:s.h*(s.kind==='decision'?.225:.11);
  const height=Math.max(0,s.h*body-2*padding);
  const lines=wrap(s.label,width,style);
  const count=Math.min(lines.length,Math.max(1,Math.floor(height/lineHeight)));
  const shown=lines.slice(0,count);
  if(count<lines.length)shown[count-1]=shown[count-1].trimEnd()+'…';
  const extra=Math.max(0,height-count*lineHeight);
  const top=padding+({top:0,middle:extra/2,bottom:extra}[style.valign]);
  const x={left,center:left+width/2,right:left+width}[style.align];
  return {shown,x,top,left,width,lineHeight,truncated:count<lines.length,requiredHeight:Math.ceil((2*padding+lines.length*lineHeight)/body)};
}
const darkColors={
  violet:['#38304b','#b19bd9','#f1e7ff'], blue:['#26394e','#85aed6','#e2efff'],
  green:['#263e34','#8abda2','#e2f7ea'], amber:['#463c29','#ceaa74','#fff1d9'], rose:['#472f39','#cf97a7','#ffe3ed']
};
export function styleFor(item,theme='classic',dark=false) {
  const palette=dark?darkColors:COLORS;
  const mono=dark?['#272b34','#abb4c3','#edf0f5']:['#ffffff','#586270','#212936'];
  const colors=theme==='monochrome'?mono:palette[theme==='blueprint'?'blue':item.color]||palette.blue;
  const stroke=item.kind?colors[1]:(theme==='blueprint'?palette.blue[1]:dark?'#afb9d3':'#677794');
  return {fill:colors[0],stroke,ink:item.kind?colors[2]:stroke,width:2,line:'solid',size:item.kind==='text'?18:item.kind?14:13,
    bold:false,italic:false,underline:false,align:ANNOTATIONS.includes(item.kind)?'left':'center',valign:'middle',
    background:item.kind!=='text',border:item.kind!=='text',radius:5,shadow:false,path:'orthogonal',start:'none',end:'triangle',...item.style};
}
function lineAttributes(style) {
  const dash={solid:'',dashed:'8 5',dotted:'2 4'}[style.line];
  return `stroke="${style.stroke}" stroke-width="${style.width}" stroke-linejoin="round" stroke-linecap="round"${dash?' stroke-dasharray="'+dash+'"':''}`;
}
function renderShape(s,selected,interactive,dark,theme) {
  const style=styleFor(s,theme,dark);
  const {shown,x,top,lineHeight}=labelLayout(s,style);
  const label=shown.map((line,i)=>`<tspan x="${x}" y="${top+(i+.5)*lineHeight+style.size*.34}">${xml(line)}</tspan>`).join('');
  const outline=shapeOutline(s.kind,s.w,s.h,style.radius);
  const frame=style.background||style.border?`<g fill="${style.background?style.fill:'none'}" ${lineAttributes({...style,stroke:style.border?style.stroke:'none'})}>${outline}</g>`:'';
  const hit=interactive&&!style.background?`<rect width="${s.w}" height="${s.h}" fill="transparent" pointer-events="all"/>`:'';
  let handles='';
  if (interactive) {
    for (const side of SIDES) {
      const [cx,cy]=anchor({...s,x:0,y:0},side);
      handles+='<circle class="diagram-port" data-port="'+side+'" cx="'+cx+'" cy="'+cy+'" r="6"/>';
    }
    if (selected) handles+='<rect class="diagram-grip" data-size="true" x="'+(s.w-5)+'" y="'+(s.h-5)+'" width="10" height="10"/>';
  }
  const attrs=interactive?`data-shape="${xml(s.id)}" class="diagram-shape${selected?' is-selected':''}"`:'';
  const shadow=style.shadow&&frame?`<g transform="translate(3 4)" fill="#19243a" opacity=".16">${outline}</g>`:'';
  const selection=selected?`<rect x="-4" y="-4" width="${s.w+8}" height="${s.h+8}" rx="4" stroke="#9974e8" stroke-dasharray="3 4" fill="none" pointer-events="none"/>`:'';
  return `<g ${attrs} transform="translate(${s.x} ${s.y})"><title>${xml(s.label)}</title>${hit}${shadow}${frame}<text xml:space="preserve" text-anchor="${{left:'start',center:'middle',right:'end'}[style.align]}" font-size="${style.size}" font-weight="${style.bold?700:400}" font-style="${style.italic?'italic':'normal'}" text-decoration="${style.underline?'underline':'none'}" fill="${style.ink}" pointer-events="none">${label}</text>${selection}${handles}</g>`;
}
function arrow(kind,tip,previous,style) {
  if(kind==='none')return '';
  const angle=Math.atan2(tip[1]-previous[1],tip[0]-previous[0])*180/Math.PI;
  const symbol={triangle:'<path d="M0 0L-11 -5V5Z"/>',open:'<path d="M-10 -5L0 0L-10 5" fill="none"/>',diamond:'<path d="M0 0L-7 -4L-14 0L-7 4Z"/>',circle:'<circle cx="-4" cy="0" r="4"/>'}[kind];
  return `<g transform="translate(${tip.join(' ')}) rotate(${angle})" fill="${style.stroke}" stroke="${style.stroke}" stroke-width="1.5">${symbol}</g>`;
}
function renderEdge(edge,a,b,style,interactive,selected,dark) {
  const p=anchor(a,edge.from),q=anchor(b,edge.to);
  let points=route(a,edge.from,b,edge.to);
  let mid=points[Math.floor((points.length-1)/2)].map((v,j)=>(v+points[Math.ceil((points.length-1)/2)][j])/2);
  let path='M'+points.join(' L');
  if(style.path==='straight'){points=[p,q];path='M'+p+' L'+q;mid=p.map((v,i)=>(v+q[i])/2);}
  if(style.path==='curved'){
    const d=clamp(Math.hypot(q[0]-p[0],q[1]-p[1])/2,24,130);
    const c=p.map((v,i)=>v+normal[edge.from][i]*d),e=q.map((v,i)=>v+normal[edge.to][i]*d);
    points=[p,c,e,q];path=`M${p} C${c} ${e} ${q}`;mid=p.map((v,i)=>(v+3*c[i]+3*e[i]+q[i])/8);
  }
  const hit=interactive?`<path d="${path}" stroke="transparent" stroke-width="16" fill="none" pointer-events="stroke"/>`:'';
  const highlight=selected?`<path d="${path}" fill="none" stroke="#9974e8" opacity=".35" stroke-width="${style.width+5}"/>`:'';
  const lines=edge.label?wrap(edge.label,240,style):[];
  const label=lines.length?`<text xml:space="preserve" text-anchor="middle" font-size="${style.size}" font-style="${style.italic?'italic':'normal'}" font-weight="${style.bold?700:400}" text-decoration="${style.underline?'underline':'none'}" fill="${style.ink}" stroke="${dark?'#1c2029':'white'}" stroke-width="3" paint-order="stroke">${lines.map((line,i)=>`<tspan x="${mid[0]}" y="${mid[1]-6+(i-lines.length+1)*style.size*1.18}">${xml(line)}</tspan>`).join('')}</text>`:'';
  return `<g ${interactive?'data-connection="'+xml(edge.id)+'"':''}>${highlight}<path d="${path}" fill="none" ${lineAttributes(style)}/>${arrow(style.start,p,points[1],style)}${arrow(style.end,q,points.at(-2),style)}${hit}${label}</g>`;
}
export function diagramMarkup(graph,{selected=null,multiple=new Set(),interactive=false,dark=false}={}) {
  const shapes=new Map(graph.shapes.map(s=>[s.id,s]));
  const edges=graph.connections.map(edge=>{
    const a=shapes.get(edge.source),b=shapes.get(edge.target);
    return a&&b?renderEdge(edge,a,b,styleFor(edge,graph.theme,dark),interactive,interactive&&edge.id===selected,dark):'';
  }).join('');
  return '<g font-family="system-ui, sans-serif">'+edges+graph.shapes.map(s=>renderShape(s,interactive&&(s.id===selected||multiple.has(s.id)),interactive,dark,graph.theme)).join('')+'</g>';
}
function bounds(graph) {
  if (!graph.shapes.length) return pageBox(graph);
  const shapes=graph.shapes;
  const x=Math.min(...shapes.map(s=>s.x))-40,y=Math.min(...shapes.map(s=>s.y))-40;
  return [x,y,Math.max(...shapes.map(s=>s.x+s.w))-x+40,Math.max(...shapes.map(s=>s.y+s.h))-y+40];
}
export function pageBox(graph){
  const {x,y,width,height}=pageOf(graph);
  return [x,y,width,height];
}
export function diagramSVG(graph,title,preview=false,dark=false) {
  const box=preview?bounds(graph):pageBox(graph);
  return '<svg xmlns="http://www.w3.org/2000/svg" role="img" viewBox="'+box.join(' ')+'" width="'+box[2]+'" height="'+box[3]+'"><title>'+xml(title)+'</title>'+diagramMarkup(graph,{dark})+'</svg>';
}

// Templates are ordinary editable objects, with fresh IDs on every insertion.
export function flowTemplate(kind,label,uid) {
  const graph=emptyDiagram();
  function shape(kind,text,x,y,color) {
    const id=uid();
    graph.shapes.push({id,kind,label:label(text),x,y,w:160,h:kind==='decision'?100:76,color});
    return id;
  }
  function edge(source,target,from='right',to='left',text='',style) {
    graph.connections.push({id:uid(),source,target,from,to,label:text?label(text):'',...(style?{style}:{})});
  }
  const start=shape('terminal','开始',70,310,'green');
  const work=shape('process','处理',320,310,'blue');
  edge(start,work);
  if(kind==='linear') {
    const record=shape('document','记录结果',580,310,'violet');
    edge(work,record);edge(record,shape('terminal','结束',870,310,'green'));
  } else {
    const decision=shape('decision','通过？',590,298,'amber');
    const end=shape('terminal','结束',900,310,'green');
    edge(work,decision);edge(decision,end,'right','left','是');
    const revise=shape('process',kind==='loop'?'调整':'其他处理',590,545,'rose');
    edge(decision,revise,'bottom','top','否');
    if(kind==='loop')edge(revise,work,'left','bottom','',{path:'curved',line:'dashed'});
    else edge(revise,end,'right','bottom');
  }
  return graph;
}
