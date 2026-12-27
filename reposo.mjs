// Con la cámara quieta, el visor suelta memoria de la gráfica en dos pasos:
//  ligero  a los 2 s: el último fotograma pasa a una imagen fija sobre el lienzo y se sueltan los
//          destinos del tamaño de la pantalla (escena con MSAA, efectos, espejos) y el propio lienzo
//  hondo   al minuto, o en cuanto la pestaña deja de verse: además, la página del mapa de luz que no
//          se está leyendo y el mapa de sombras del sol
// Solo se duerme con la imagen terminada y sin nada en movimiento: lo decide restView (app.js), que es
// quien deja de dibujar. La media acumulada (post.mjs `history`) no se suelta, así que al despertar la
// imagen sigue por donde iba. Texturas y vértices tampoco: ver «Memoria en reposo» en el README.
import {Vector2} from './assets/three.module.js';
const medida=new Vector2(),plazos={ligero:2000,hondo:60000};
export function crearReposo({canvas,renderer,puede,presenta,pinta,suelta,sueltaMas,recuperaMas}){
  let estado='despierto',capa=null,toque=0,desde=0;
  const veces={ligero:0,hondo:0,despierto:0};let ultimo=0;
  // Lo borrado no vuelve al sistema hasta que la gráfica recibe otra orden.
  const vacia=()=>renderer.getContext().flush();
  function duerme(ahora){
    if(estado!=='despierto'||renderer.getContext().isContextLost())return;
    if(!capa){
      const c=document.createElement('canvas'),x=c.getContext('2d',{alpha:false});
      c.width=canvas.width;c.height=canvas.height;c.setAttribute('aria-hidden','true');
      c.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none';
      // El lienzo se vacía al enseñarse: el mismo fotograma otra vez, y a la copia en la misma tarea.
      presenta();x.drawImage(canvas,0,0);canvas.after(c);capa=c;
    }
    suelta();canvas.width=canvas.height=1;vacia();
    estado='ligero';desde=ahora;veces.ligero++;
  }
  function ahonda(){if(estado==='ligero'&&sueltaMas()){vacia();estado='hondo';veces.hondo++;}}
  // Todo otra vez en su sitio, con la imagen fija aún encima. quita(): ya hay un fotograma debajo.
  function vuelve(){
    if(estado==='despierto'||renderer.getContext().isContextLost())return false;
    if(estado==='hondo')recuperaMas();
    // El tamaño que el visor cree tener: puede haber cambiado la ventana.
    const {x,y}=renderer.getDrawingBufferSize(medida);canvas.width=x;canvas.height=y;estado='despierto';veces.despierto++;return true;
  }
  function quita(){if(capa&&estado==='despierto'){capa.remove();capa.width=capa.height=0;capa=null;}}
  // Un gesto: se despierta ya, antes de que la cámara se mueva, y con el fotograma siguiente de la
  // misma imagen. Todo en la misma tarea, así que la pantalla no llega a ver nada intermedio.
  function toca(){
    if(document.hidden)return;
    toque=performance.now();
    if(vuelve()){pinta();quita();ultimo=performance.now()-toque;}
  }
  for(const t of ['pointerdown','pointermove','touchstart','wheel','keydown','input','change','click','focus','resize','orientationchange'])
    addEventListener(t,toca,{capture:true,passive:true});
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden)toca();
    else if(puede(true)){duerme(performance.now());ahonda();}
  });
  // La gráfica puede perder el contexto con la casa dormida: se queda la última imagen, con el aviso encima.
  return globalThis.__reposo={
    get estado(){return estado;},get capa(){return capa;},get ultimo(){return ultimo;},veces,plazos,
    vuelve,quita,toca,
    // Cada fotograma en que no hay nada que dibujar.
    quieto(ahora){
      if(estado==='despierto'){if(ahora-toque>plazos.ligero&&puede(false))duerme(ahora);}
      else if(estado==='ligero'&&ahora-desde>plazos.hondo)ahonda();
    }
  };
}
