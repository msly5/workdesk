import {MAX_PAGE_SIDE,pageOf} from './diagram.js';
import {t} from './i18n.js';

export function editPageSize(graph,apply){
  const page=pageOf(graph);
  const minWidth=Math.ceil(Math.max(320,...graph.shapes.map(s=>s.x+s.w-page.x)));
  const minHeight=Math.ceil(Math.max(240,...graph.shapes.map(s=>s.y+s.h-page.y)));
  const dialog=document.createElement('dialog');
  dialog.className='diagram-size-dialog diagram-png';
  dialog.setAttribute('aria-label',t('画布尺寸'));
  dialog.innerHTML=`<form><h2>${t('画布尺寸')}</h2>
    <label>${t('宽度（像素）')}<input required name="width" type="number" step="1" min="${minWidth}" max="${MAX_PAGE_SIDE}" value="${page.width}"></label>
    <label>${t('高度（像素）')}<input required name="height" type="number" step="1" min="${minHeight}" max="${MAX_PAGE_SIDE}" value="${page.height}"></label>
    <p>${t('将图形拖出纸张边缘时，画布会自动扩展。')}</p>
    <footer><button type="button">${t('取消')}</button><button type="submit" class="primary">${t('应用尺寸')}</button></footer></form>`;
  const form=dialog.querySelector('form');
  form.addEventListener('submit',e=>{
    e.preventDefault();
    apply(form.elements.width.valueAsNumber,form.elements.height.valueAsNumber);
    dialog.close();
  });
  form.querySelector('[type=button]').onclick=()=>dialog.close();
  dialog.onkeydown=e=>e.stopPropagation();
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  document.body.append(dialog);dialog.showModal();form.elements.width.select();
}
