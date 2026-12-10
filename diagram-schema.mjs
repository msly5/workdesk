import {z} from 'zod';
import {KINDS,COLORS,SIDES,PAGE} from './public/diagram.js';

const id=z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const shape=z.object({
  id,kind:z.enum(KINDS),color:z.enum(Object.keys(COLORS)),label:z.string().max(160),
  x:z.number().min(0).max(PAGE.width),y:z.number().min(0).max(PAGE.height),
  w:z.number().min(64).max(PAGE.width),h:z.number().min(40).max(PAGE.height)
}).strict();
const connection=z.object({id,source:id,target:id,from:z.enum(SIDES),to:z.enum(SIDES),label:z.string().max(80)}).strict();
export const diagramSchema=z.object({
  shapes:z.array(shape).max(200),connections:z.array(connection).max(500)
}).strict().refine(graph=>{
  const ids=new Set(graph.shapes.map(s=>s.id)),all=new Set([...ids,...graph.connections.map(e=>e.id)]);
  return all.size===graph.shapes.length+graph.connections.length
    && graph.shapes.every(s=>s.x+s.w<=PAGE.width && s.y+s.h<=PAGE.height)
    && graph.connections.every(e=>ids.has(e.source)&&ids.has(e.target)&&e.source!==e.target);
},'Invalid diagram geometry, IDs or endpoints.');
