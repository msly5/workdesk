import {diagramSVG,PAGE} from './diagram.js';
import {t} from './i18n.js';

// Measure actual SVG geometry including text and curves before rasterising a cropped image.
function prepare(graph,title,crop,dark) {
  const documentSVG=new DOMParser().parseFromString(diagramSVG(graph,title,false,dark),'image/svg+xml');
  const svg=document.importNode(documentSVG.documentElement,true);
  let box=[0,0,PAGE.width,PAGE.height];
  if(crop && graph.shapes.length) {
    const holder=document.createElement('div');
    holder.className='diagram-measure';holder.append(svg);document.body.append(holder);
    try {
      const {x,y,width,height}=svg.querySelector('g').getBBox();
      box=[Math.floor(x)-16,Math.floor(y)-16,Math.ceil(width)+33,Math.ceil(height)+33];
    } finally { holder.remove(); }
  }
  svg.setAttribute('viewBox',box.join(' '));
  svg.setAttribute('width',box[2]);svg.setAttribute('height',box[3]);
  return {width:box[2],height:box[3],source:new XMLSerializer().serializeToString(svg)};
}
export async function rasterize({source,width,height},scale,background) {
  const img=new Image();
  const url=URL.createObjectURL(new Blob([source],{type:'image/svg+xml;charset=utf-8'}));
  try {
    img.src=url;await img.decode();
    const canvas=document.createElement('canvas');
    canvas.width=width*scale;canvas.height=height*scale;
    const context=canvas.getContext('2d');
    if(background){context.fillStyle=background;context.fillRect(0,0,canvas.width,canvas.height);}
    context.drawImage(img,0,0,canvas.width,canvas.height);
    return await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('PNG')),'image/png'));
  } finally {URL.revokeObjectURL(url);}
}
export function pngDialog(graph,title,download) {
  const dialog=document.createElement('dialog');
  dialog.className='diagram-png';
  dialog.setAttribute('aria-label',t('导出 PNG'));
  dialog.innerHTML=`<form><h2>${t('导出 PNG')}</h2>
    <label>${t('导出范围')}<select name="area"><option value="content">${t('图形边界')}</option><option value="page">${t('整页')}</option></select></label>
    <label>${t('分辨率倍率')}<select name="scale"><option>1</option><option selected>2</option><option>3</option></select></label>
    <label><input type="checkbox" name="transparent"> ${t('透明背景')}</label>
    <output></output><p role="alert"></p><footer><button type="button">${t('取消')}</button><button class="primary" type="submit">${t('导出 PNG')}</button></footer></form>`;
  document.body.append(dialog);
  const form=dialog.querySelector('form'),controls=form.elements;
  const dark=document.documentElement.dataset.theme==='dark';
  let image;
  function update(){
    image=prepare(graph,title,controls.area.value==='content',dark);
    form.querySelector('output').textContent=image.width*controls.scale.value+' × '+image.height*controls.scale.value+' px';
  }
  form.onchange=update;
  form.querySelector('[type=button]').onclick=()=>dialog.close();
  form.onsubmit=async event=>{
    event.preventDefault();
    const submit=form.querySelector('[type=submit]');if(submit.disabled)return;
    submit.disabled=true;
    try {
      const background=controls.transparent.checked?null:(dark?'#1c2029':'#ffffff');
      const png=await rasterize(image,Number(controls.scale.value),background);
      if(dialog.open){download(title+'.png',png,'image/png');dialog.close();}
    } catch {form.querySelector('[role=alert]').textContent=t('导出失败，请降低倍率后重试。');}
    finally {submit.disabled=false;}
  };
  dialog.onkeydown=e=>e.stopPropagation();
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  dialog.showModal();update();
}
