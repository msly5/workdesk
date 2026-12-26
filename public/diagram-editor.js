import {MAX_PAGE_SIDE,pageOf,expandedPage,KINDS,ANNOTATIONS,labelLimit,labelLayout,COLORS,anchor,route,nearestSide,clamp,diagramMarkup,diagramSVG,shapeOutline,styleFor,flowTemplate} from './diagram.js';
import {DiagramViewport} from './diagram-viewport.js';
import {editPageSize} from './diagram-page-size.js';
import {pngDialog} from './diagram-export.js';
import {formatPanel,themeControl,syncFormat} from './diagram-format.js';
import {t} from './i18n.js';
import {escapeHTML as esc} from './markdown.js';
import {icon} from './icons.js';

const names={text:'文本框',note:'折角便笺',callout:'气泡标注',process:'流程框',decision:'判断框',terminal:'起止符',data:'数据',database:'数据库',ellipse:'椭圆',document:'文档图形',subprocess:'子流程',preparation:'准备',manual:'手动操作',delay:'延迟',card:'卡片图形'};
const colorNames={violet:'紫色',blue:'蓝色',green:'绿色',amber:'琥珀色',rose:'玫瑰色'};
const button=(action,label,glyph)=>'<button type="button" data-action="'+action+'" title="'+esc(t(label))+'" aria-label="'+esc(t(label))+'">'+icon(glyph)+'</button>';
const key=()=>crypto.randomUUID();
const shapeSize=kind=>({text:[220,48],note:[200,100],callout:[200,104],decision:[156,96]})[kind]||[144,72];
const templates=[
  ['linear','顺序流程','M1 5h6v6H1zM17 5h6v6h-6zM7 8h10m-3-3 3 3-3 3'],
  ['branch','条件分支','M1 5h6v6H1zM17 1h6v5h-6zM17 10h6v5h-6zM7 8h5V3.5h5M12 8v4.5h5'],
  ['loop','审核循环','M1 1h6v6H1zM17 1h6v6h-6zM7 4h10M20 7v6H4V8m-3 3 3-3 3 3']
];

export function editDiagram({node,onChange,download}) {
  const dialog=document.createElement('dialog');
  dialog.className='diagram-editor';
  dialog.setAttribute('aria-label',t('绘图编辑器'));
  let graph=structuredClone(node.diagram), selected=null, gesture=null;
  const undo=[],redo=[];
  let copiedStyle=null;
  const multiple=new Set();
  const palette=kinds=>kinds.map(kind=>{
    const glyph=kind==='text'?'<path d="M18 9H42M30 9V29M23 29H37" fill="none" stroke-width="3"/>':shapeOutline(kind,60,36);
    return `<button type="button" draggable="true" data-kind="${kind}"><svg viewBox="-3 -3 66 42" aria-hidden="true"><g fill="currentColor" fill-opacity=".12" stroke="currentColor" stroke-width="2">${glyph}</g></svg><span>${t(names[kind])}</span></button>`;
  }).join('');
  dialog.innerHTML='<header class="diagram-bar">'+icon('diagram')+'<input class="diagram-title" maxlength="300" aria-label="'+t('图名')+'">'+
    '<div class="diagram-history">'+button('undo','撤销','undo')+button('redo','重做','redo')+'</div>'+
    button('focus','专注模式','expand')+
    '<button type="button" data-action="png">'+icon('download')+' '+t('导出 PNG')+'</button>'+
    '<button type="button" data-action="export">'+icon('download')+' '+t('导出 SVG')+'</button>'+'<button data-action="done" class="primary">'+t('关闭绘图')+'</button></header>'+
    '<div class="diagram-layout"><aside class="diagram-library"><div class="diagram-templates"><h2>'+t('流程模板')+'</h2>'+
    templates.map(([key,text,path])=>`<button data-template="${key}"><svg viewBox="0 0 24 16" aria-hidden="true"><path d="${path}"/></svg>${t(text)}</button>`).join('')+'</div><h2>'+t('文字与标注')+'</h2><div class="diagram-palette annotation-tools">'+palette(ANNOTATIONS)+'</div><h2>'+t('图形库')+'</h2><div class="diagram-palette">'+palette(KINDS.filter(kind=>!ANNOTATIONS.includes(kind)))+'</div></aside>' +
    '<div class="diagram-center"><div class="diagram-scroll"><svg class="diagram-page" tabindex="0" aria-label="'+t('绘图画布')+'"><defs><pattern id="diagram-dots" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="8" cy="8" r="1"/></pattern></defs><g class="diagram-paper" pointer-events="none"><rect/><rect fill="url(#diagram-dots)"/></g><g class="diagram-objects"></g><path class="diagram-guide" fill="none" pointer-events="none"/><g class="diagram-ghost" pointer-events="none"/></svg><span class="diagram-readout" aria-hidden="true"></span></div>'+
    '<footer><span>'+t('拖动空白处平移，Shift 拖动框选。')+'</span><div class="diagram-navigation">'+button('marquee','框选图形','marquee')+button('grid','显示网格','grid')+button('locate','适应全部图形','target')+button('fit','适应窗口','fit')+button('zoom-out','缩小','zoomOut')+'<select class="diagram-zoom" aria-label="'+t('缩放')+'"><option value="fit">'+t('适应窗口')+'</option><option>75%</option><option>100%</option><option>150%</option><option>200%</option></select>'+button('zoom-in','放大','zoomIn')+'</div></footer></div>'+
    '<aside class="diagram-properties"><h2>'+t('属性')+'<span data-object-type></span></h2><button type="button" class="diagram-size-button" data-action="page-size"><span>'+t('画布尺寸')+'</span><span data-page-dimensions></span></button>'+themeControl()+
    '<section class="diagram-arrange" hidden><h3>'+t('排列选中图形')+'</h3>'+[
      ['left','左对齐'],['cx','水平居中'],['right','右对齐'],['top','顶对齐'],['cy','垂直居中'],['bottom','底对齐'],
      ['spaceX','水平等间距'],['spaceY','垂直等间距']
    ].map(([value,text])=>'<button data-arrange="'+value+'">'+t(text)+'</button>').join('')+'</section>'+'<p class="diagram-hint">'+icon('diagram')+'<span></span></p>'+
    '<div class="diagram-fields" hidden><label>'+t('文字')+'<textarea rows="3" maxlength="160"></textarea></label><p class="diagram-overflow" role="status" hidden>'+t('文字超出图形，可加宽图形或减小字号。')+'</p>'+
    '<div class="diagram-colors" role="group" aria-label="'+t('填充颜色')+'">'+Object.keys(COLORS).map(name=>'<button data-color="'+name+'" aria-label="'+t(colorNames[name])+'" title="'+t(colorNames[name])+'"></button>').join('')+'</div>'+
    formatPanel()+'<button data-action="delete" class="diagram-delete">'+icon('trash')+t('删除所选')+'</button></div></aside></div>';
  document.body.append(dialog);
  const $=selector=>dialog.querySelector(selector), svg=$('.diagram-page'), objects=$('.diagram-objects');
  const title=$('.diagram-title'),label=$('textarea'),readout=$('.diagram-readout');
  const focusButton=$('[data-action=focus]'), locateButton=$('[data-action=locate]');
  focusButton.setAttribute('aria-pressed','false');
  $('[data-action=grid]').setAttribute('aria-pressed','true');
  title.value=node.title;
  const item=()=>graph.shapes.find(s=>s.id===selected)||graph.connections.find(e=>e.id===selected);
  const snapshot=()=>structuredClone(graph);
  function updateTextFit(){
    const shape=item();
    $('.diagram-overflow').hidden=!shape?.kind || !labelLayout(shape,styleFor(shape,graph.theme)).truncated;
  }
  function syncPaper(keepScale=false) {
    const page=pageOf(graph),old=view.page;
    if(!old || page.x!==old.x || page.y!==old.y || page.width!==old.width || page.height!==old.height){
      if(keepScale && view.fixedScale===null)view.fixedScale=view.scale;
      view.page=page;
      if(view.fixedScale===null)view.fit();
      drawView();syncZoom();
    }
    const dimensions=$('[data-page-dimensions]');
    const size=page.width+' × '+page.height;
    if(dimensions.textContent!==size || svg.dataset.origin!==page.x+','+page.y){
      dimensions.textContent=size;svg.dataset.origin=page.x+','+page.y;
      for(const rect of svg.querySelectorAll('.diagram-paper rect')){
        for(const [key,value] of Object.entries(page))rect.setAttribute(key,value);
      }
    }
  }
  function growAround(shapes,base=pageOf(graph)){
    const next=expandedPage(base,shapes);
    if(next!==base){graph.page=next;syncPaper(true);}
  }
  function draw() {
    syncPaper();
    updateTextFit();
    objects.innerHTML=diagramMarkup(graph,{selected,multiple,interactive:true,dark:document.documentElement.dataset.theme==='dark'});
  }
  function refresh() {
    draw();
    const current=item();
    $('.diagram-templates').hidden=graph.shapes.length>0;
    for(const id of multiple)if(!graph.shapes.some(s=>s.id===id))multiple.delete(id);
    locateButton.disabled = !graph.shapes.length;
    locateButton.title = t(multiple.size ? '适应所选图形' : '适应全部图形') + ' (F)';
    locateButton.setAttribute('aria-label', locateButton.title);
    $('.diagram-arrange').hidden=multiple.size<2;
    for(const b of dialog.querySelectorAll('[data-arrange^=space]'))b.disabled=multiple.size<3;
    $('[data-object-type]').textContent=multiple.size>1?'× '+multiple.size : current?t(current.kind?names[current.kind]:'连接线'):'';
    $('.diagram-hint span').textContent=t(graph.shapes.length?'选择图形或连线以编辑。':'点击或拖入图形，拖动边缘圆点连线。');
    $('.diagram-hint').hidden=!!current;$('.diagram-fields').hidden=!current;
    $('.diagram-colors').hidden=!current?.kind;
    syncFormat(dialog,current,graph,copiedStyle);
    label.value=current?.label||'';label.maxLength=labelLimit(current?.kind);
    updateSwatches(current);
    $('[data-action=undo]').disabled=!undo.length;$('[data-action=redo]').disabled=!redo.length;
  }
  function updateSwatches(current){
    const dark=document.documentElement.dataset.theme==='dark';
    const actual=current?.kind && styleFor(current,graph.theme,dark);
    for(const b of dialog.querySelectorAll('[data-color]')){
      const preset=styleFor({kind:current?.kind,color:b.dataset.color},'classic',dark);
      b.style.backgroundColor=preset.fill;b.style.borderColor=preset.stroke;
      b.setAttribute('aria-pressed',String(Boolean(actual && ['fill','stroke','ink'].every(k=>preset[k]===actual[k]))));
    }
  }
  function commit(before) {
    view.frame=null;
    undo.push(before);if(undo.length>50)undo.shift();redo.length=0;
    onChange(snapshot(),title.value.trim()||t('未命名绘图'));refresh();
  }
  function travel(back) {
    const from=back?undo:redo, to=back?redo:undo;
    if (!from.length) return;
    view.frame=null;
    to.push(snapshot());graph=from.pop();selected=null;multiple.clear();
    onChange(snapshot(),title.value.trim()||t('未命名绘图'));refresh();
  }
  function select(id,extend=false) {
    if(extend && graph.shapes.some(s=>s.id===id)) {
      if(multiple.has(id))multiple.delete(id);else multiple.add(id);
      selected=multiple.has(id)?id:[...multiple].at(-1)||null;
    } else {
      multiple.clear();selected=id;
      if(graph.shapes.some(s=>s.id===id))multiple.add(id);
    }
    refresh();
  }
  function selectedShapes(){return graph.shapes.filter(s=>multiple.has(s.id));}
  function arrange(mode) {
    const shapes=selectedShapes();if(shapes.length<2)return;
    const before=snapshot();
    const horizontal=['left','right','cx','spaceX'].includes(mode);
    const page=pageOf(graph);
    const pos=horizontal?'x':'y',size=horizontal?'w':'h';
    const start=Math.min(...shapes.map(s=>s[pos])),end=Math.max(...shapes.map(s=>s[pos]+s[size]));
    if(mode.startsWith('space')){
      if(shapes.length<3)return;
      const gap=(end-start-shapes.reduce((sum,s)=>sum+s[size],0))/(shapes.length-1);
      let cursor=start;
      for(const shape of shapes.sort((a,b)=>a[pos]-b[pos])){
        shape[pos]=clamp(Math.round(cursor),page[pos],page[pos]+(horizontal?page.width:page.height)-shape[size]);
        cursor+=shape[size]+gap;
      }
    }else{
      for(const shape of shapes)shape[pos]=Math.round(['left','top'].includes(mode)?start:
        ['right','bottom'].includes(mode)?end-shape[size]:(start+end-shape[size])/2);
    }
    commit(before);
  }
  function point(e) {
    const transform=svg.getScreenCTM();
    return new DOMPoint(e.clientX,e.clientY).matrixTransform(transform.inverse());
  }
  function growthBounds(page){
    return {left:Math.max(-MAX_PAGE_SIDE,page.x+page.width-MAX_PAGE_SIDE),
      top:Math.max(-MAX_PAGE_SIDE,page.y+page.height-MAX_PAGE_SIDE),
      right:page.x+MAX_PAGE_SIDE,bottom:page.y+MAX_PAGE_SIDE};
  }
  function fitAnnotation(shape) {
    if(!ANNOTATIONS.includes(shape.kind))return;
    const style=styleFor(shape,graph.theme);
    const page=pageOf(graph);
    shape.h=Math.min(page.y+MAX_PAGE_SIDE-shape.y,Math.max(shape.h,labelLayout(shape,style).requiredHeight));
    growAround([shape],page);
  }

  let inline=null;
  function editOnCanvas(shape,beforeInsert) {
    if(inline || !shape?.kind)return;
    const ns='http://www.w3.org/2000/svg';
    const overlay=document.createElementNS(ns,'foreignObject');
    previousTap=null;
    const before=beforeInsert||snapshot(),original={...shape};
    let published=false;
    const box=document.createElement('textarea'),style=styleFor(shape,graph.theme,document.documentElement.dataset.theme==='dark');
    box.className='diagram-inline-label';
    box.setAttribute('aria-label',t('在画布上编辑文字'));
    box.maxLength=labelLimit(shape.kind);
    box.value=shape.label;box.spellcheck=false;
    Object.assign(box.style,{textAlign:style.align,fontSize:style.size+'px',fontWeight:style.bold?'700':'400',fontStyle:style.italic?'italic':'normal',textDecoration:style.underline?'underline':'none'});
    function position(){
      const draft={...original,label:box.value};fitAnnotation(draft);
      const {top,left,width,lineHeight}=labelLayout(draft,style);
      for(const name of ['x','y','width','height'])overlay.setAttribute(name,({x:draft.x,y:draft.y,width:draft.w,height:draft.h})[name]);
      box.style.lineHeight=lineHeight+'px';
      box.style.padding=Math.max(0,top-1)+'px '+Math.max(0,draft.w-left-width-1)+'px 0 '+Math.max(0,left-1)+'px';
      return draft;
    }
    function finish(cancel=false){
      if(!inline)return;
      inline=null;const value=box.value;
      box.onblur=null;overlay.remove();
      if(cancel || (beforeInsert && !value.trim())){
        graph=before;
        if(beforeInsert){multiple.clear();selected=null;}
        if(published)onChange(snapshot(),title.value.trim()||t('未命名绘图'));
        refresh();
      }else if(beforeInsert || value!==original.label){
        shape.label=value;fitAnnotation(shape);commit(before);
      }else refresh();
    }
    inline={finish};overlay.append(box);svg.append(overlay);position();
    overlay.addEventListener('pointerdown',e=>e.stopPropagation());
    overlay.addEventListener('dblclick',e=>e.stopPropagation());
    box.oninput=()=>{
      const draft=position();
      Object.assign(shape,{label:draft.label,h:draft.h,y:draft.y});
      label.value=draft.label;published=true;updateTextFit();
      onChange(snapshot(),title.value.trim()||t('未命名绘图'));
    };
    box.onkeydown=e=>{
      e.stopPropagation();
      if(e.isComposing||e.keyCode===229)return;
      const modifier=e.ctrlKey||e.metaKey;
      if(e.key==='Escape' || (modifier && (e.key==='Enter'||e.key.toLowerCase()==='s'))){
        e.preventDefault();finish(e.key==='Escape');svg.focus();
      }
    };
    box.onblur=()=>finish();box.focus();box.select();
  }
  function reveal(shape){
    const [x,y,w,h]=view.viewBox;
    if(shape.x+shape.w<x || shape.x>x+w || shape.y+shape.h<y || shape.y>y+h){
      view.x=shape.x+shape.w/2;view.y=shape.y+shape.h/2;drawView();
    }
  }
  function placeShape(kind,pos) {
    const [w,h]=shapeSize(kind);
    const page=pageOf(graph);
    let x,y;
    if(pos){x=pos.x-w/2;y=pos.y-h/2;}
    else {
      const [vx,vy,vw]=view.viewBox;
      const left=clamp(Math.max(page.x,vx)+64,page.x,page.x+page.width-w);
      const top=clamp(Math.max(page.y,vy)+64,page.y,page.y+page.height-h);
      const columns=Math.max(1,Math.floor(Math.min(vw,page.width)/180));
      let slot=0;
      do{
        x=left+(slot%columns)*180;y=top+Math.floor(slot/columns)*124;slot++;
      }while(slot<=graph.shapes.length && graph.shapes.some(s=>Math.abs(s.x-x)<66 && Math.abs(s.y-y)<50));
    }
    const limits=growthBounds(page);
    return {x:clamp(Math.round(x),limits.left,limits.right-w),y:clamp(Math.round(y),limits.top,limits.bottom-h),w,h};
  }
  function insert(kind,pos) {
    if(!KINDS.includes(kind)||graph.shapes.length>=200)return;
    const before=snapshot();
    const shape={id:key(),kind,...placeShape(kind,pos),label:t(names[kind]),color:kind==='note'?'amber':'violet'};
    growAround([shape]);
    graph.shapes.push(shape);multiple.clear();multiple.add(shape.id);selected=shape.id;
    reveal(shape);
    if(ANNOTATIONS.includes(kind)){refresh();editOnCanvas(shape,before);}else commit(before);
  }
  function remove() {
    if(!item())return;
    const before=snapshot();graph.shapes=graph.shapes.filter(s=>!multiple.has(s.id));
    graph.connections=graph.connections.filter(e=>e.id!==selected&&!multiple.has(e.source)&&!multiple.has(e.target));
    multiple.clear();selected=null;commit(before);
  }
  title.oninput=()=>onChange(snapshot(),title.value.trim()||t('未命名绘图'));
  title.onblur=()=>{title.value=title.value.trim()||t('未命名绘图');};
  let editingText=false;
  label.onfocus=()=>{editingText=false;};
  label.oninput=()=>{
    const current=item();
    if (!current || current.label===label.value) return;
    if (!editingText) {
      undo.push(snapshot());
      if (undo.length>50) undo.shift();
      editingText=true;
    }
    redo.length=0;
    current.label=label.value;fitAnnotation(current);
    onChange(snapshot(),title.value.trim()||t('未命名绘图'));
    draw();
    $('[data-action=undo]').disabled=false;
    $('[data-action=redo]').disabled=true;
  };
  const view=new DiagramViewport(pageOf(graph)),zoomSelect=$('.diagram-zoom'),marquee=$('[data-action=marquee]');
  let spaceHeld=false,boxMode=false;
  marquee.setAttribute('aria-pressed','false');
  function drawView() {
    svg.setAttribute('viewBox',view.viewBox.join(' '));
    // Keep handles reachable when fitting a large page without covering nearby shapes.
    const handleScale=String(clamp(1/view.scale,.45,1.85));
    if(svg.style.getPropertyValue('--handle-scale')!==handleScale)svg.style.setProperty('--handle-scale',handleScale);
  }
  function resizeView() {
    const {width,height}=svg.getBoundingClientRect();
    if(!width||!height)return;
    view.resize(width,height);drawView();syncZoom();
  }
  function syncZoom() {
    const custom=zoomSelect.querySelector('[data-custom]');
    if(custom)custom.remove();
    if(view.fixedScale===null){zoomSelect.value='fit';return;}
    const value=Math.round(view.scale*100)+'%';
    if(![...zoomSelect.options].some(o=>o.value===value)){
      const option=new Option(value,value);option.dataset.custom='';zoomSelect.add(option);
    }
    zoomSelect.value=value;
  }
  function fitView() {view.fit();drawView();syncZoom();}
  function locate(all=false) {
    view.fitShapes(!all && multiple.size ? selectedShapes() : graph.shapes);
    drawView();syncZoom();svg.focus({preventScroll:true});
  }
  function toggleFocus() {
    const focused=dialog.classList.toggle('focus-mode');
    focusButton.innerHTML=icon(focused?'shrink':'expand');
    focusButton.title=t(focused?'退出专注模式':'专注模式')+(focused?' (Esc)':'');
    focusButton.setAttribute('aria-label',focusButton.title);
    focusButton.setAttribute('aria-pressed',String(focused));
    resizeView();svg.focus({preventScroll:true});
  }
  function editConnectionLabel() {
    if(dialog.classList.contains('focus-mode'))toggleFocus();
    label.focus();label.select();
  }
  zoomSelect.onchange=()=>{
    if(zoomSelect.value==='fit')fitView();
    else {view.zoomAt(parseInt(zoomSelect.value,10)/100);drawView();syncZoom();}
    svg.focus({preventScroll:true});
  };
  svg.addEventListener('wheel',e=>{
    if(e.target.closest('textarea'))return;
    e.preventDefault();if(gesture)return;
    const unit=e.deltaMode===1?16:e.deltaMode===2?view.height:1;
    let dx=e.deltaX*unit,dy=e.deltaY*unit;
    if(e.ctrlKey||e.metaKey){
      const rect=svg.getBoundingClientRect();
      view.zoomAt(view.scale*Math.exp(-dy*.003),e.clientX-rect.left-view.width/2,e.clientY-rect.top-view.height/2);
      syncZoom();
    }else{
      if(e.shiftKey && !dx){dx=dy;dy=0;}
      view.panFrom(view.x,view.y,-dx,-dy);
    }
    previousTap=null;drawView();
  },{passive:false});
  function setSpace(held){
    spaceHeld=held;svg.classList.toggle('space-pan',held);
  }
  function windowBlur(){
    setSpace(false);
    if(gesture)end({pointerId:gesture.id},true);
  }
  dialog.addEventListener('change',event=>{
    const control=event.target;
    if(control.hasAttribute('data-theme-choice')){
      const before=snapshot();graph.theme=control.value;commit(before);return;
    }
    const field=control.dataset.style,current=item();
    if(!field||!current)return;
    const before=snapshot();
    const value=control.type==='checkbox'?control.checked:
      ['size','width','radius'].includes(field)?Number(control.value):control.value;
    for(const target of multiple.size?selectedShapes():[current]){
      target.style={...target.style,[field]:value};
      if(field==='fill')target.style.background=true;
      if(field==='stroke' && target.kind)target.style.border=true;
      fitAnnotation(target);
    }
    commit(before);
  });
  function duplicateSelection() {
    const originals=selectedShapes();
    if(!originals.length || originals.length+graph.shapes.length>200)return;
    const ids=new Map(originals.map(s=>[s.id,key()]));
    const edges=graph.connections.filter(e=>ids.has(e.source)&&ids.has(e.target));
    if(edges.length+graph.connections.length>500)return;
    const page=pageOf(graph);
    const dx=clamp(20,0,page.x+MAX_PAGE_SIDE-Math.max(...originals.map(s=>s.x+s.w)));
    const dy=clamp(20,0,page.y+MAX_PAGE_SIDE-Math.max(...originals.map(s=>s.y+s.h)));
    multiple.clear();
    for(const original of originals){
      const copy={...structuredClone(original),id:ids.get(original.id),x:original.x+dx,y:original.y+dy};
      graph.shapes.push(copy);multiple.add(copy.id);
    }
    for(const edge of edges)graph.connections.push({...structuredClone(edge),id:key(),source:ids.get(edge.source),target:ids.get(edge.target)});
    growAround(selectedShapes(),page);
    selected=ids.get(selected);
    return true;
  }
  function objectAction(action) {
    const current=item();if(!current)return;
    const before=snapshot(),isShape=Boolean(current.kind),targets=isShape?selectedShapes():[current];
    switch(action){
      case 'copy-style':
        copiedStyle={shape:isShape,style:structuredClone(current.style||{}),color:current.color};
        refresh();return;
      case 'paste-style':
        if(!copiedStyle||copiedStyle.shape!==isShape)return;
        for(const target of targets){target.style=structuredClone(copiedStyle.style);if(isShape)target.color=copiedStyle.color;fitAnnotation(target);}
        break;
      case 'reset-style':
        for(const target of targets){delete target.style;if(isShape)target.color=target.kind==='note'?'amber':'violet';}
        break;
      case 'duplicate':{
        if(isShape){if(!duplicateSelection())return;break;}
        const items=graph.connections;
        if(items.length>=500)return;
        const copy=structuredClone(current);copy.id=key();
        items.push(copy);selected=copy.id;break;
      }
      case 'front':
      case 'back':
        if(!isShape)return;
        graph.shapes=graph.shapes.filter(s=>!multiple.has(s.id));
        if(action==='front')graph.shapes.push(...targets);else graph.shapes.unshift(...targets);
        break;
      default:return;
    }
    commit(before);
  }
  dialog.onclick=e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.dataset.template && !graph.shapes.length){
      const before=snapshot(),template=flowTemplate(b.dataset.template,t,key);
      const page=pageOf(graph);
      for(const shape of template.shapes){shape.x+=page.x;shape.y+=page.y;}
      Object.assign(graph,template);growAround(template.shapes,page);commit(before);
      $('.diagram-library').scrollTo(0,0);
      return;
    }
    if(b.dataset.arrange)return arrange(b.dataset.arrange);
    if(b.dataset.kind)return insert(b.dataset.kind);
    if(b.dataset.color&&item()?.kind){
      const before=snapshot();
      for(const shape of selectedShapes()){
        shape.color=b.dataset.color;
        if(shape.style){delete shape.style.fill;delete shape.style.stroke;delete shape.style.ink;}
        if(graph.theme && graph.theme!=='classic'){
          const palette=styleFor({kind:shape.kind,color:shape.color},'classic',document.documentElement.dataset.theme==='dark');
          shape.style={...shape.style,fill:palette.fill,ink:palette.ink,stroke:palette.stroke};
        }
      }
      commit(before);return;
    }
    switch(b.dataset.action) {
      case 'focus':return toggleFocus();
      case 'locate':return locate(e.shiftKey);
      case 'page-size':return editPageSize(graph,(width,height)=>{
        const page=pageOf(graph);
        if(width===page.width && height===page.height)return;
        const before=snapshot();graph.page={...page,width,height};commit(before);fitView();
      });
      case 'fit':fitView();svg.focus();return;
      case 'grid':
        b.setAttribute('aria-pressed',String(!svg.classList.toggle('hide-grid')));return;
      case 'zoom-in':
      case 'zoom-out':
        view.zoomAt(view.scale*(b.dataset.action==='zoom-in'?1.25:.8));drawView();syncZoom();return;
      case 'marquee':
        boxMode=!boxMode;marquee.setAttribute('aria-pressed',String(boxMode));
        svg.classList.toggle('box-select',boxMode);svg.focus();return;
      case 'undo':return travel(true);
      case 'redo':return travel(false);
      case 'delete':return remove();
      case 'done':dialog.close();break;
      case 'png':return pngDialog(graph,title.value.trim()||t('未命名绘图'),download);
      case 'export':{
        const name=title.value.trim()||t('未命名绘图');
        download(name+'.svg',diagramSVG(graph,name,false,document.documentElement.dataset.theme==='dark'),'image/svg+xml');
        break;
      }
      default:objectAction(b.dataset.action);
    }
  };
  const ghost=$('.diagram-ghost'),guide=$('.diagram-guide');
  const dragType='application/x-workdesk-shape';
  let draggedKind=null;
  function clearDrag(){
    draggedKind=null;ghost.replaceChildren();
  }
  dialog.ondragstart=e=>{
    const kind=e.target.closest('[data-kind]')?.dataset.kind;
    if(!KINDS.includes(kind))return;
    draggedKind=kind;
    e.dataTransfer.setData(dragType,kind);e.dataTransfer.effectAllowed='copy';
  };
  dialog.ondragend=clearDrag;
  svg.ondragover=e=>{
    if(!e.dataTransfer.types.includes(dragType) || graph.shapes.length>=200)return;
    e.preventDefault();e.dataTransfer.dropEffect='copy';
    if(!draggedKind)return;
    const {x,y,w,h}=placeShape(draggedKind,point(e));
    if(!ghost.firstChild)ghost.innerHTML=shapeOutline(draggedKind,w,h);
    ghost.setAttribute('transform',`translate(${x} ${y})`);
  };
  svg.ondragleave=e=>{if(!svg.contains(e.relatedTarget))ghost.replaceChildren();};
  svg.ondrop=e=>{
    e.preventDefault();clearDrag();
    insert(e.dataTransfer.getData(dragType),point(e));
  };
  // SVG objects are redrawn on selection, so native dblclick targets are not stable.
  let previousTap=null;
  function tap(id,e){
    const now=performance.now(),last=previousTap;
    previousTap={id,time:now,x:e.clientX,y:e.clientY};
    if(!last || last.id!==id || now-last.time>500 || Math.hypot(e.clientX-last.x,e.clientY-last.y)>5)return;
    previousTap=null;
    const current=item();
    if(current?.kind)editOnCanvas(current);
    else if(current)editConnectionLabel();
    else insert('text',point(e));
  }
  svg.onpointerdown=e=>{
    if(gesture || (e.button!==0 && e.button!==1))return;
    inline?.finish();
    const el=e.target.closest('[data-shape]'), port=e.target.closest('[data-port]')?.dataset.port;
    const resizing=e.target.hasAttribute('data-size');
    const edge=e.target.closest('[data-connection]');
    svg.focus({preventScroll:true});
    const blank=!el&&!edge,forcePan=e.button===1||spaceHeld;
    if(forcePan || (blank && !boxMode && !e.shiftKey)){
      e.preventDefault();
      gesture={pan:true,id:e.pointerId,startX:view.x,startY:view.y,clientX:e.clientX,clientY:e.clientY,
        blankTap:blank && !forcePan,moved:false};
      svg.classList.add('panning');svg.setPointerCapture(e.pointerId);return;
    }
    if(!el){
      if(edge || !e.shiftKey)select(edge?.dataset.connection||null);
      gesture={box:!edge,edgeId:edge?.dataset.connection,id:e.pointerId,origin:point(e),clientX:e.clientX,clientY:e.clientY};
      svg.setPointerCapture(e.pointerId);
      return;
    }
    e.preventDefault();
    if(e.shiftKey&&!port&&!resizing){select(el.dataset.shape,true);return;}
    if(!multiple.has(el.dataset.shape)||port||resizing) select(el.dataset.shape);
    else {selected=el.dataset.shape;refresh();}
    const shape=item();
    gesture={id:e.pointerId,origin:point(e),clientX:e.clientX,clientY:e.clientY,shape,port,resizing,before:snapshot(),original:{...shape}};
    if(port)objects.before(guide);
    svg.classList.add(port?'linking':resizing?'resizing':'moving');
    svg.setPointerCapture(e.pointerId);
  };
  function move(e) {
    if(!gesture||gesture.id!==e.pointerId)return;
    if(gesture.pan){
      const dx=e.clientX-gesture.clientX,dy=e.clientY-gesture.clientY;
      if(!gesture.moved && Math.hypot(dx,dy)<4)return;
      gesture.moved=true;view.panFrom(gesture.startX,gesture.startY,dx,dy);drawView();return;
    }
    const {origin,shape,port,resizing,original}=gesture,p=point(e);
    if(gesture.edgeId)return;
    if(gesture.box) {
      guide.setAttribute('d',`M${origin.x} ${origin.y}H${p.x}V${p.y}H${origin.x}Z`);return;
    }
    if(port){
      const hit=document.elementFromPoint(e.clientX,e.clientY),el=hit?.closest('[data-shape]');
      const target=el && graph.shapes.find(s=>s.id===el.dataset.shape);
      let points=[anchor(shape,port),[p.x,p.y]];
      gesture.socket?.classList.remove('is-target');
      gesture.socket=null;gesture.connection=null;
      if(target && target!==shape && graph.connections.length<500){
        const to=hit.closest('[data-port]')?.dataset.port||nearestSide(target,p);
        if(!graph.connections.some(edge=>edge.source===shape.id&&edge.target===target.id&&edge.from===port&&edge.to===to)){
          gesture.connection={source:shape.id,target:target.id,from:port,to,label:''};
          gesture.socket=el.querySelector(`[data-port="${to}"]`);
          gesture.socket.classList.add('is-target');
          points=route(shape,port,target,to);
        }
      }
      guide.setAttribute('d','M'+points.join(' L'));return;
    }
    const jitter=Math.hypot(e.clientX-gesture.clientX,e.clientY-gesture.clientY)<4;
    const dx=jitter&&!resizing?0:Math.round(p.x-origin.x),dy=jitter&&!resizing?0:Math.round(p.y-origin.y);
    const page=pageOf(gesture.before),limits=growthBounds(page);
    if(resizing){
      shape.w=clamp(original.w+dx,64,limits.right-shape.x);
      shape.h=clamp(original.h+dy,40,limits.bottom-shape.y);
    }else{
      const initial=gesture.before.shapes.filter(s=>multiple.has(s.id));
      const offsetX=clamp(dx,limits.left-Math.min(...initial.map(s=>s.x)),limits.right-Math.max(...initial.map(s=>s.x+s.w)));
      const offsetY=clamp(dy,limits.top-Math.min(...initial.map(s=>s.y)),limits.bottom-Math.max(...initial.map(s=>s.y+s.h)));
      for(const start of initial){
        const target=graph.shapes.find(s=>s.id===start.id);
        target.x=start.x+offsetX;target.y=start.y+offsetY;
      }
    }
    // Derive the page from the start of this drag, including when the pointer returns inside it.
    if(gesture.before.page)graph.page=gesture.before.page;else delete graph.page;
    growAround(selectedShapes(),page);draw();
    if(!jitter || resizing || readout.textContent)readout.textContent=resizing?`${shape.w} × ${shape.h}`:`X ${shape.x}   Y ${shape.y}`;
  }
  function end(e,cancel=false) {
    if(!gesture||gesture.id!==e.pointerId)return;
    if(!cancel)move(e);
    if(gesture.pan){
      const {moved,blankTap,startX,startY}=gesture;gesture=null;
      svg.classList.remove('panning');
      if(svg.hasPointerCapture(e.pointerId))svg.releasePointerCapture(e.pointerId);
      if(cancel){view.x=startX;view.y=startY;drawView();}
      if(!cancel && !moved && blankTap){select(null);tap(null,e);}else previousTap=null;
      return;
    }
    const {shape,port,before,original,box,origin,clientX,clientY,edgeId,resizing,connection}=gesture;
    gesture.socket?.classList.remove('is-target');
    svg.classList.remove('linking','moving','resizing');
    readout.textContent='';
    const clicked=!cancel&&!port&&!resizing&&Math.hypot(e.clientX-clientX,e.clientY-clientY)<4;
    if(!clicked)previousTap=null;
    gesture=null;
    guide.removeAttribute('d');
    if(port)objects.after(guide);
    if(svg.hasPointerCapture(e.pointerId))svg.releasePointerCapture(e.pointerId);
    if(edgeId){if(clicked)tap(edgeId,e);return;}
    if(box) {
      if(clicked){previousTap=null;return;}
      if(!cancel){
        const p=point(e),left=Math.min(p.x,origin.x),top=Math.min(p.y,origin.y);
        const right=Math.max(p.x,origin.x),bottom=Math.max(p.y,origin.y);
        for(const s of graph.shapes)if(s.x>=left&&s.y>=top&&s.x+s.w<=right&&s.y+s.h<=bottom)multiple.add(s.id);
        selected=[...multiple].at(-1)||null;
      }
      refresh();return;
    }
    if(cancel){graph=before;refresh();return;}
    if(clicked){tap(shape.id,e);return;}
    if(port) {
      if(connection){
        const edge={id:key(),...connection};
        graph.connections.push(edge);multiple.clear();selected=edge.id;commit(before);
      }
    } else if(['x','y','w','h'].some(field=>shape[field]!==original[field])){
      if(shape.w!==original.w || shape.h!==original.h)fitAnnotation(shape);
      commit(before);
    }
  }
  svg.onpointermove=move;svg.onpointerup=e=>end(e);svg.onpointercancel=e=>end(e,true);svg.onlostpointercapture=e=>end(e,true);
  dialog.onkeydown=e=>{
    e.stopPropagation();
    if(e.isComposing||e.keyCode===229)return;
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();document.activeElement.blur();return;}
    if(e.key==='Escape'&&gesture){e.preventDefault();end({pointerId:gesture.id},true);return;}
    if(e.key==='Escape'&&dialog.classList.contains('focus-mode')){e.preventDefault();toggleFocus();return;}
    if(e.target.closest('textarea,input,select')||gesture)return;
    if(e.code==='Space' && e.target===svg && !e.ctrlKey && !e.altKey && !e.metaKey){e.preventDefault();setSpace(true);return;}
    if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key.toLowerCase()==='t'){e.preventDefault();insert('text');return;}
    if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key.toLowerCase()==='f'){e.preventDefault();locate(e.shiftKey);return;}
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='d'&&item()){e.preventDefault();objectAction('duplicate');return;}
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'){
      e.preventDefault();for(const shape of graph.shapes)multiple.add(shape.id);selected=[...multiple].at(-1)||null;refresh();return;
    }
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();travel(!e.shiftKey);}
    if((e.key==='Delete'||e.key==='Backspace')&&item()){e.preventDefault();remove();}
    if(e.key==='Enter'&&e.target===svg&&item()){e.preventDefault();if(item().kind)editOnCanvas(item());else editConnectionLabel();}
  };
  const releaseSpace=e=>{if(e.code==='Space')setSpace(false);};
  window.addEventListener('keyup',releaseSpace);
  window.addEventListener('blur',windowBlur);
  svg.addEventListener('auxclick',e=>{if(e.button===1)e.preventDefault();});
  dialog.addEventListener('cancel',()=>document.activeElement?.blur());
  const themeObserver=new MutationObserver(()=>{draw();syncFormat(dialog,item(),graph,copiedStyle);updateSwatches(item());});
  themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  const observer=new ResizeObserver(resizeView);
  dialog.addEventListener('close',()=>{
    themeObserver.disconnect();observer.disconnect();
    window.removeEventListener('keyup',releaseSpace);window.removeEventListener('blur',windowBlur);dialog.remove();
  },{once:true});
  dialog.showModal();resizeView();observer.observe(svg);refresh();svg.focus();
}
