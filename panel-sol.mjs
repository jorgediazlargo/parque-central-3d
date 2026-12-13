import {initCalendar} from './calendario.mjs?v=dbc2ad6230';
import {balconies,obstructions,access,clock,daily,daylight,hours,openings,seasons,sunAt,bearing,valenciaNow} from './soleamiento.mjs?v=1f02e64c4b';
const $=id=>document.getElementById(id);
export function initSolar({state,casa,data,onChange,choose}){
  const windows=openings(casa);
  const panel=$('estudioSol'),menu=$('menu'),buttons=[...panel.querySelectorAll('[data-season]')];
  const days=new Map();
  const calendar=initCalendar(state,windows,update);
  const intervals=$('sunIntervals');
  const compact=matchMedia('(max-width: 850px), (max-height: 880px)');
  intervals.open=!compact.matches;
  compact.addEventListener('change',()=>{intervals.open=!compact.matches});
  const time=$('seasonTime');
  const percent=m=>100*m/time.max+'%';
  let key='';
  const rows=[['salon','Cristal del salón',0],['floor','Suelo del salón',0],['dining','Cristal del comedor',1],['child','Cristal infantil',9],['childFloor','Suelo infantil',9]];
  function show(visible){
    if(!visible){
      calendar.close();
      if(panel.contains(document.activeElement))$('light').focus();
    }
    menu.classList.toggle('studying',visible);panel.hidden=!visible;
    $('light').setAttribute('aria-expanded',String(visible));
    if(visible){
      refresh();
      panel.scrollTop=0;
      if(document.activeElement===$('light'))$('seasonNow').focus({preventScroll:true});
    }
  }
  function refresh(){
    const {year,day,month,minutes,orientation,mode}=state;
    const sun=sunAt(month,minutes,day,orientation,year),{rise,set}=daylight(month,day,year);
    const strips=[],rays=[];
    const trace=(x,z,slope,start,end,step)=>{
      if(end>start){
        const a=x-slope*start,b=x-slope*end,r=step*.55;
        strips.push('M'+(a-r)+' '+(z+start)+'h'+2*r+'L'+(b+r)+' '+(z+end)+'h'+(-2*r)+'Z');
      }
      if(Math.floor(x/.32)!==Math.floor((x+step)/.32))
        rays.push('M'+x+' '+z+'l'+(sun.dir[0]*22)+' '+(sun.dir[2]*22));
    };
    const {salon,infantil,comedor}=access(sun,windows,mode,true,$('rayDetail').open?trace:null);
    if($('rayDetail').open){
      const polygon=(p,color)=>'<polygon fill="'+color+'" points="'+p.join(' ')+'"/>';
      $('rayPlan').innerHTML='<svg viewBox="-1 -28 31 29" role="img" aria-label="Sol en planta">'+
       data.floors.map(f=>polygon(f,'#fff2')).join('')+
       data.colliders.filter(c=>c.layer!=='alternative'&&!c.off).map(c=>polygon(c.poly,/Tabique|Estructura|jamba/.test(c.name)?'#dfd4c3':'#ab93794d')).join('')+
       (mode==='off'?'':balconies.map(b=>polygon(b.points,'#a2b5b8')).join(''))+
       obstructions(mode).map(([p,h])=>polygon(p,h>5?'#b49776':'#82786d')).join('')+
       '<path fill="#ffc158" d="'+strips.join('')+'"/><path stroke-width=".06" stroke="#ffe0a280" fill="none" d="'+rays.join('')+'"/>'+
       '<g fill="white" font-size="1.25" text-anchor="middle"><text x="8" y="-5.5">Salón</text><text x="17" y="-6">Niñas</text>'+
       (mode==='off'?'':'<text x="19.5" y="-20">J</text>')+
       '<g transform="translate(3 -22) rotate('+(-orientation)+')"><path d="M0 -3L-.55 .5L0 0L.55 .5Z"/><text y="-3.6">N</text></g></g></svg>';
    }
    const stamp=[year,month,day,orientation,mode].join('-');
    const changed=stamp!==key;
    if(changed){
      key=stamp;
      // The room geometry is fixed for this panel. Bound the cache while dragging north.
      if(!days.has(key)){
        if(days.size>=32)days.delete(days.keys().next().value);
        days.set(key,{ranges:daily(state,windows),without:daily(state,windows,false)});
      }
      const {ranges,without}=days.get(key);
      calendar.sync();
      for(const [id,m] of [['sunrise',rise],['sunset',set]]){
        $(id).querySelector('b').textContent=clock(m);
        $(id).onclick=()=>{state.minutes=Math.round(m);update()};
      }
      $('seasonBar').style.setProperty('--rise',percent(rise));
      $('seasonBar').style.setProperty('--set',percent(set));
      $('seasonCompass').value=orientation;$('seasonWing').value=mode;
      buttons.forEach(b=>{
        const [m,d]=seasons[b.dataset.season];b.setAttribute('aria-pressed',String(m===month&&d===day));
      });
      $('seasonAngle').textContent='N '+orientation.toFixed(1).replace('.',',')+'° E';
      $('noRoof').textContent=hours(without.salon);
      $('seasonResults').replaceChildren(...rows.map(([id,label,view])=>{
        const row=document.createElement('button');
        row.innerHTML='<span>'+label+'</span><b>'+hours(ranges[id])+'</b>';
        row.title=ranges[id].length?'Ver la primera franja de sol en la estancia':'Ir a la estancia a la hora seleccionada';
        row.onclick=()=>{
          choose(view);
          if(ranges[id].length){const [lo,hi]=ranges[id][0];state.minutes=Math.round((lo+hi)/2);update()}
        };
        return row;
      }));
      $('seasonBar').replaceChildren(...ranges.floor.map(([a,b])=>{
        const i=document.createElement('i');i.style.left=percent(a);i.style.width=percent(b-a);return i;
      }));
    }
    $('minuteBack').disabled=minutes===0;
    $('minuteForward').disabled=minutes===+time.max;
    $('nightLamps').hidden=sun.alt>-7||$('lamps').checked;
    time.value=minutes;time.setAttribute('aria-valuetext',clock(minutes));
    $('seasonClock').textContent=clock(minutes);
    const degrees=v=>v.toFixed(1).replace('.',',')+'°';
    $('seasonPosition').textContent='Altura '+degrees(sun.alt)+'  ·  Azimut '+degrees(sun.az);
    $('seasonStatus').classList.toggle('lit',salon[1]>.01);
    $('seasonStatus').textContent=sun.alt<=0?'Sol bajo el horizonte':!sun.front?'Sol detrás de la fachada':salon[1]>.01?'Sol directo en el suelo del salón':salon[0]>.01?'Sol rasante en el cristal del salón':access(sun,windows,mode,false).salon[0]>.01?'El techo bloquea el sol del salón':'Salón en sombra';
    const current=[...salon,comedor[0],...infantil];
    [...$('seasonResults').children].forEach((el,i)=>{
      const lit=current[i]>.01;
      el.classList.toggle('lit',lit);
      el.setAttribute('aria-label',rows[i][1]+', '+el.lastElementChild.textContent+(lit?', con sol a esta hora':''));
    });
  }
  function update(){calendar.close();refresh();onChange()}
  buttons.forEach(btn=>btn.onclick=()=>{
    [state.month,state.day,state.minutes]=seasons[btn.dataset.season];update();
  });
  $('seasonNow').onclick=()=>{Object.assign(state,valenciaNow());update();panel.scrollTop=0};
  $('nightLamps').onclick=()=>$('lamps').click();
  $('minuteBack').onclick=()=>{state.minutes--;update()};
  $('minuteForward').onclick=()=>{state.minutes++;update()};
  for(const detail of panel.querySelectorAll('details')){
    detail.ontoggle=()=>{
      if(panel.hidden||!detail.open)return;
      if(detail.id==='rayDetail')refresh();
      if(detail.getBoundingClientRect().bottom>panel.getBoundingClientRect().bottom)
        detail.scrollIntoView({block:'nearest'});
    };
  }
  time.oninput=()=>{state.minutes=+time.value;update()};
  $('seasonCompass').oninput=e=>{state.orientation=+e.target.value;update()};
  $('seasonWing').onchange=e=>{state.mode=e.target.value;update()};
  $('seasonReset').onclick=()=>{state.orientation=bearing;state.mode='attic';key='';update()};
  $('light').onclick=()=>show(panel.hidden);
  $('light').disabled=false;
  $('seasonClose').onclick=()=>show(false);
  panel.addEventListener('keydown',e=>{
    e.stopPropagation();
    if(e.key==='Escape'){
      if($('solarCalendar').hidden)show(false);
      else calendar.close();
    }
  });
  return {show,refresh};
}
