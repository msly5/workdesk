// Workdesk diagrams use page coordinates. The editor, thumbnail and exporters share the geometry.
export const PAGE = {width:1200, height:800};
export const KINDS = ['process', 'decision', 'terminal', 'data', 'database', 'ellipse'];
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
  const inset=shape.kind==='data'?w*.08:0;
  return {left:[x+inset,y+h/2],right:[x+w-inset,y+h/2],top:[x+w/2,y],bottom:[x+w/2,y+h]}[side];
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
export function shapeOutline(kind,w,h) {
  switch(kind) {
    case 'decision':return '<polygon points="'+[[w/2,0],[w,h/2],[w/2,h],[0,h/2]].join(' ')+'"/>';
    case 'data':return '<polygon points="'+[[w*.16,0],[w,0],[w*.84,h],[0,h]].join(' ')+'"/>';
    case 'ellipse':return '<ellipse cx="'+w/2+'" cy="'+h/2+'" rx="'+w/2+'" ry="'+h/2+'"/>';
    case 'database':return '<path d="M0 10C0 -3 '+w+' -3 '+w+' 10V'+(h-10)+'C'+w+' '+(h+3)+' 0 '+(h+3)+' 0 '+(h-10)+'ZM0 10C0 23 '+w+' 23 '+w+' 10"/>';
    default:return '<rect width="'+w+'" height="'+h+'" rx="'+(kind==='terminal'?h/2:5)+'"/>';
  }
}
function wrap(label,maxWidth) {
  const lines=[];let line='', width=0;
  for (const c of label) {
    const advance=c.codePointAt(0)>255?14:8;
    if (c==='\n') {lines.push(line);line='';width=0;}
    else if (width+advance>maxWidth && line) {
      const space=line.lastIndexOf(' ');
      if(space>0) {
        lines.push(line.slice(0,space));line=line.slice(space+1);
        width=[...line].reduce((sum,ch)=>sum+(ch.codePointAt(0)>255?14:8),0);
      } else {lines.push(line);line='';width=0;}
    }
    if (c!=='\n') {line+=c;width+=advance;}
  }
  lines.push(line);return lines;
}
const darkColors={
  violet:['#38304b','#b19bd9','#f1e7ff'], blue:['#26394e','#85aed6','#e2efff'],
  green:['#263e34','#8abda2','#e2f7ea'], amber:['#463c29','#ceaa74','#fff1d9'], rose:['#472f39','#cf97a7','#ffe3ed']
};
function renderShape(s,selected,interactive,dark) {
  const [fill,stroke,ink]=(dark?darkColors:COLORS)[s.color];
  const lines=wrap(s.label,Math.max(32,s.w*(s.kind==='decision'?.55:.8)-8));
  const capacity=Math.max(1,Math.floor(s.h*(s.kind==='decision'?.55:.78)/16));
  const shown=lines.slice(0,capacity);
  if (shown.length<lines.length) shown[shown.length-1]=shown.at(-1).slice(0,-1)+'…';
  const label=shown.map((line,i)=>'<tspan x="'+s.w/2+'" y="'+(s.h/2+(i-(shown.length-1)/2)*16+5)+'">'+xml(line)+'</tspan>').join('');
  let handles='';
  if (interactive) {
    for (const side of SIDES) {
      const [cx,cy]=anchor({...s,x:0,y:0},side);
      handles+='<circle class="diagram-port" data-port="'+side+'" cx="'+cx+'" cy="'+cy+'" r="6"/>';
    }
    if (selected) handles+='<rect class="diagram-grip" data-size="true" x="'+(s.w-5)+'" y="'+(s.h-5)+'" width="10" height="10"/>';
  }
  return '<g '+(interactive?'data-shape="'+xml(s.id)+'" class="diagram-shape'+(selected?' is-selected':'')+'" ':'')+'transform="translate('+s.x+' '+s.y+')"><title>'+xml(s.label)+'</title><g fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+(selected?3:2)+'">'+shapeOutline(s.kind,s.w,s.h)+'</g><text text-anchor="middle" font-size="14" fill="'+ink+'" pointer-events="none">'+label+'</text>'+handles+'</g>';
}
export function diagramMarkup(graph,{selected=null,interactive=false,dark=false}={}) {
  const shapes=new Map(graph.shapes.map(s=>[s.id,s]));
  const edges=graph.connections.map(edge=>{
    const a=shapes.get(edge.source), b=shapes.get(edge.target);
    if (!a||!b) return '';
    const points=route(a,edge.from,b,edge.to), last=points.at(-1), offset=normal[edge.to];
    const [x,y]=last, [dx,dy]=offset;
    const arrow=[last,[x+10*dx+4*dy,y+10*dy-4*dx],[x+10*dx-4*dy,y+10*dy+4*dx]];
    const stroke=interactive&&edge.id===selected?'#916af4':dark?'#afb9d3':'#677794';
    const i=Math.floor((points.length-1)/2),mid=points[i].map((v,j)=>(v+points[i+1][j])/2);
    return '<g '+(interactive?'data-connection="'+xml(edge.id)+'"':'')+'><polyline points="'+points.join(' ')+'" fill="none" stroke="'+stroke+'" stroke-width="2" stroke-linejoin="round"/><polygon points="'+arrow.join(' ')+'" fill="'+stroke+'"/>'+(interactive?'<polyline points="'+points.join(' ')+'" stroke="transparent" stroke-width="14" fill="none" pointer-events="stroke"/>':'')+(edge.label?'<text x="'+mid[0]+'" y="'+(mid[1]-6)+'" text-anchor="middle" font-size="13" fill="'+stroke+'" stroke="'+(dark?'#1c2029':'white')+'" stroke-width="4" paint-order="stroke">'+xml(edge.label)+'</text>':'')+'</g>';
  }).join('');
  return '<g font-family="system-ui, sans-serif">'+edges+graph.shapes.map(s=>renderShape(s,interactive&&s.id===selected,interactive,dark)).join('')+'</g>';
}
function bounds(graph) {
  if (!graph.shapes.length) return [0,0,PAGE.width,PAGE.height];
  const shapes=graph.shapes;
  const x=Math.min(...shapes.map(s=>s.x))-40,y=Math.min(...shapes.map(s=>s.y))-40;
  return [x,y,Math.max(...shapes.map(s=>s.x+s.w))-x+40,Math.max(...shapes.map(s=>s.y+s.h))-y+40];
}
export function diagramSVG(graph,title,preview=false,dark=false) {
  const box=preview?bounds(graph):[0,0,PAGE.width,PAGE.height];
  return '<svg xmlns="http://www.w3.org/2000/svg" role="img" viewBox="'+box.join(' ')+'" width="'+box[2]+'" height="'+box[3]+'"><title>'+xml(title)+'</title>'+diagramMarkup(graph,{dark})+'</svg>';
}
const attribute=value=>xml(value).replace(/\n/g,'&#10;').replace(/\r/g,'&#13;');
const drawStyles={process:'rounded=1;arcSize=6',decision:'rhombus',terminal:'rounded=1;arcSize=50',data:'shape=parallelogram;perimeter=parallelogramPerimeter',database:'shape=cylinder3;size=10',ellipse:'ellipse'};
export function drawioXML(graph,title) {
  const shapes=graph.shapes.map(s=>{
    const colors=COLORS[s.color];
    return '<mxCell id="s-'+xml(s.id)+'" value="'+attribute(s.label)+'" style="'+drawStyles[s.kind]+';whiteSpace=wrap;html=0;fillColor='+colors[0]+';strokeColor='+colors[1]+';fontColor='+colors[2]+';" vertex="1" parent="1"><mxGeometry x="'+s.x+'" y="'+s.y+'" width="'+s.w+'" height="'+s.h+'" as="geometry"/></mxCell>';
  }).join('');
  const side={left:[0,.5],right:[1,.5],top:[.5,0],bottom:[.5,1]};
  const edges=graph.connections.map(e=>{
    const [exitX,exitY]=side[e.from],[entryX,entryY]=side[e.to];
    return '<mxCell id="e-'+xml(e.id)+'" value="'+attribute(e.label)+'" edge="1" parent="1" source="s-'+xml(e.source)+'" target="s-'+xml(e.target)+'" style="edgeStyle=orthogonalEdgeStyle;endArrow=block;html=0;exitX='+exitX+';exitY='+exitY+';entryX='+entryX+';entryY='+entryY+';"><mxGeometry relative="1" as="geometry"/></mxCell>';
  }).join('');
  return '<?xml version="1.0" encoding="UTF-8"?><mxfile host="Workdesk"><diagram name="'+xml(title)+'"><mxGraphModel pageWidth="1200" pageHeight="800"><root><mxCell id="0"/><mxCell id="1" parent="0"/>'+shapes+edges+'</root></mxGraphModel></diagram></mxfile>';
}
