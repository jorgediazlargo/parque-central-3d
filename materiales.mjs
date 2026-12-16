import {tourMaps} from './recursos-visita.mjs?v=0166a75dd6';
// One set of optical properties for all rooms. Resolve before the bitmap cache,
// so the same oak in a niche and on the kitchen doors shares one upload.
const oak='polyhaven/white_oak_veneer/white_oak_veneer_';
const maps=new Map([
  ['textures/piedra.webp','./assets/4k/piedra.webp?v=7ff720b647'],
  [oak+'diff_1k.webp','./assets/4k/roble.webp?v=703df26db9'],
  [oak+'nor_gl_1k.webp','./assets/4k/roble-nor_gl.webp?v=4dfa5ba174'],
  [oak+'rough_1k.webp','./assets/4k/roble-rough.webp?v=20d348f63c'],
  ['textures/laminate_floor_02_diff_2k.webp','./assets/4k/tarima.webp?v=a128a14c9f'],
  ['textures/laminate_floor_02_nor_gl_1k.jpg','./assets/4k/tarima-nor_gl.webp?v=73a229382e'],
  ['textures/laminate_floor_02_rough_1k.jpg','./assets/4k/tarima-rough.webp?v=0d64e3f62a'],
  ['textures/marble_01_diff_1k.jpg','./assets/4k/marmol.webp?v=518464d10f'],
  ['textures/plaster.webp','./assets/4k/cal.webp?v=274eed5c72'],
  ['textures/plaster_nor.webp','./assets/4k/cal-nor_gl.webp?v=86dd58d558'],
  ['textures/tapiz-pc.webp','./assets/4k/lino.webp?v=5e71282efa'],
  ['textures/tapiz-pc-normal.webp','./assets/4k/lino-nor_gl.webp?v=d0da889873'],
  ['textures/lino.webp','./assets/4k/lino.webp?v=5e71282efa'],
  ['polyhaven/rough_linen/rough_linen_detail_1k.webp','./assets/4k/lino.webp?v=5e71282efa'],
  ['polyhaven/rough_linen/rough_linen_nor_gl_1k.webp','./assets/4k/lino-nor_gl.webp?v=d0da889873'],
  ['polyhaven/curly_teddy_natural/curly_teddy_natural_detail_1k.webp','./assets/4k/bucle.webp?v=ddee648887'],
  ['polyhaven/curly_teddy_natural/curly_teddy_natural_nor_gl_1k.webp','./assets/4k/bucle-nor_gl.webp?v=efe24f98dd'],
  ['polyhaven/poly_wool_herringbone/poly_wool_herringbone_detail_1k.webp','./assets/4k/espiga.webp?v=a853138e98'],
  ['polyhaven/poly_wool_herringbone/poly_wool_herringbone_nor_gl_1k.webp','./assets/4k/espiga-nor_gl.webp?v=c79f60403c']
]);
const params=typeof location==='undefined'?null:new URLSearchParams(location.search);
export const profile=params?.get('texturas')??(!params||matchMedia('(pointer:coarse)').matches?'auto':
  params.has('calidad')||params.has('editar')||params.has('edicion')||
  ['suelo','piedra','junta','isla','tarima','almohadas','mesilla'].includes(params.get('start'))?'4k':'visita');
export const highDetail=profile==='4k'||profile==='visita';
export function surfaceURL(url,full){
  if(!(full??highDetail))return url;
  const original=maps.get(url.split('?')[0].replace(/^\.\/assets\//,''))??url;
  if(full===undefined&&profile==='visita')return tourMaps.get(original)??original;
  return original;
}
