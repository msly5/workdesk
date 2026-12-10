import {z} from 'zod';
import {KINDS,labelLimit,COLORS,SIDES,MAX_PAGE_SIDE,pageOf,CARD_LOOKS,THEMES,ARROWS,LINES} from './public/diagram.js';

const id=z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const color=z.string().regex(/^#[0-9a-fA-F]{6}$/);
export const cardStyleSchema=z.object({
  look:z.enum(CARD_LOOKS),accent:color
}).strict();
const commonStyle={
  stroke:color.optional(),ink:color.optional(),width:z.number().int().min(1).max(8).optional(),
  line:z.enum(LINES).optional(),size:z.number().int().min(10).max(64).optional(),
  underline:z.boolean().optional(),bold:z.boolean().optional(),italic:z.boolean().optional()
};
const shapeStyle=z.object({...commonStyle,background:z.boolean().optional(),border:z.boolean().optional(),
  valign:z.enum(['top','middle','bottom']).optional(),fill:color.optional(),align:z.enum(['left','center','right']).optional(),
  radius:z.number().int().min(0).max(20).optional(),shadow:z.boolean().optional()}).strict();
const edgeStyle=z.object({...commonStyle,path:z.enum(['orthogonal','straight','curved']).optional(),
  start:z.enum(ARROWS).optional(),end:z.enum(ARROWS).optional()}).strict();
const shape=z.object({
  style:shapeStyle.optional(),
  id,kind:z.enum(KINDS),color:z.enum(Object.keys(COLORS)),label:z.string().max(labelLimit('text')),
  x:z.number().finite(),y:z.number().finite(),
  w:z.number().min(64).max(MAX_PAGE_SIDE),h:z.number().min(40).max(MAX_PAGE_SIDE)
}).strict().refine(s=>s.label.length<=labelLimit(s.kind),'Label is too long for this shape.');
const connection=z.object({style:edgeStyle.optional(),id,source:id,target:id,from:z.enum(SIDES),to:z.enum(SIDES),label:z.string().max(80)}).strict();
const page=z.object({
  x:z.number().int().min(-MAX_PAGE_SIDE).max(MAX_PAGE_SIDE).optional(),
  y:z.number().int().min(-MAX_PAGE_SIDE).max(MAX_PAGE_SIDE).optional(),
  width:z.number().int().min(320).max(MAX_PAGE_SIDE),height:z.number().int().min(240).max(MAX_PAGE_SIDE)
}).strict();
export const diagramSchema=z.object({
  page:page.optional(),
  theme:z.enum(THEMES).optional(),shapes:z.array(shape).max(200),connections:z.array(connection).max(500)
}).strict().refine(graph=>{
  const page=pageOf(graph);
  const ids=new Set(graph.shapes.map(s=>s.id)),all=new Set([...ids,...graph.connections.map(e=>e.id)]);
  return all.size===graph.shapes.length+graph.connections.length
    && graph.shapes.every(s=>s.x>=page.x && s.y>=page.y && s.x+s.w<=page.x+page.width && s.y+s.h<=page.y+page.height)
    && graph.connections.every(e=>ids.has(e.source)&&ids.has(e.target)&&e.source!==e.target);
},'Invalid diagram geometry, IDs or endpoints.');
