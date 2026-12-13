import {valenciaNow} from './soleamiento.mjs?v=1f02e64c4b';
const $=id=>document.getElementById(id);
const date=({year,month,day})=>new Date(Date.UTC(year,month-1,day));
const parts=d=>({year:d.getUTCFullYear(),month:d.getUTCMonth()+1,day:d.getUTCDate()});
const iso=d=>d.toISOString().slice(0,10);
const fullDate=new Intl.DateTimeFormat('es-ES',{dateStyle:'full',timeZone:'UTC'});
const shortDate=new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});

export function initCalendar(state,windows,update){
  const calendar=$('solarCalendar'),toggle=$('calendarToggle'),input=$('seasonDate');
  const grid=$('solarDays'),summary=$('monthSummary'),months=$('solarMonth');
  const allowed=d=>iso(d)>=input.min&&iso(d)<=input.max;
  const monthName=new Intl.DateTimeFormat('es-ES',{month:'long',timeZone:'UTC'});
  const cache=new Map();
  let cursor,worker;
  for(let m=1;m<=12;m++){
    const name=monthName.format(date({year:2026,month:m,day:1}));
    months.add(new Option(name[0].toUpperCase()+name.slice(1),m));
  }

  function sync(){
    const d=date(state);
    input.value=iso(d);
    $('dateText').textContent=shortDate.format(d);
    toggle.setAttribute('aria-label',(calendar.hidden?'Abrir':'Cerrar')+' calendario, '+fullDate.format(d));
    $('prevDay').disabled=input.value===input.min;
    $('nextDay').disabled=input.value===input.max;
  }
  function stop(){
    if(worker){worker.onmessage=worker.onerror=null;worker.terminate()}
    worker=null;
  }
  function close(){
    if(calendar.hidden)return;
    const restore=calendar.contains(document.activeElement);
    stop();
    calendar.hidden=true;
    $('solarDay').hidden=false;
    toggle.setAttribute('aria-expanded','false');
    sync();
    if(restore)toggle.focus({preventScroll:true});
    $('estudioSol').scrollTop=0;
  }
  function select(d){
    if(!allowed(d))return;
    Object.assign(state,parts(d));
    close();
    update();
  }
  function markDays(ranges){
    let count=0;
    ranges.forEach((range,i)=>{
      const b=grid.children[i];
      if(range){b.classList.add('sunDay');count++;}
      b.title=range?'Sol en el suelo del salón de '+range:'Sin sol directo en el suelo del salón';
      b.setAttribute('aria-label',b.getAttribute('aria-label')+', '+b.title);
    });
    summary.classList.toggle('hasSun',count>0);
    summary.textContent=count?(count===1?'1 día':count+' días')+' con sol en el suelo del salón':'Este mes no llega sol directo al suelo del salón';
  }
  function render(d,focusDay=false){
    if(!allowed(d))return;
    cursor=d;
    const {year,month,day}=parts(d),{mode,orientation}=state;
    const count=new Date(Date.UTC(year,month,0)).getUTCDate();
    months.value=month;
    $('solarYear').textContent=year;
    $('prevMonth').disabled=!allowed(date({year,month:month-1,day:1}));
    $('nextMonth').disabled=!allowed(date({year,month:month+1,day:1}));
    const today=iso(date(valenciaNow()));
    grid.replaceChildren();
    for(let i=1;i<=count;i++){
      const current=date({year,month,day:i}),b=document.createElement('button');
      if(i===1)b.style.gridColumnStart=(current.getUTCDay()+6)%7+1;
      b.textContent=i;
      b.tabIndex=i===day?0:-1;
      b.setAttribute('aria-label',fullDate.format(current));
      b.setAttribute('aria-pressed',String(input.value===iso(current)));
      if(today===iso(current))b.setAttribute('aria-current','date');
      b.onclick=()=>select(current);
      grid.append(b);
    }
    if(focusDay)grid.children[day-1].focus();
    stop();
    const key=[year,month,mode,orientation].join('/');
    if(cache.has(key))return markDays(cache.get(key));
    summary.classList.remove('hasSun');
    summary.textContent='Calculando los días con sol…';
    worker=new Worker(new URL('./mes-solar.worker.mjs?v=cc7bbc6f4e',import.meta.url),{type:'module'});
    worker.onmessage=({data})=>{
      if(cache.size>=12)cache.delete(cache.keys().next().value);
      cache.set(key,data);
      markDays(data);
      stop();
    };
    worker.onerror=()=>{summary.textContent='Selecciona un día para consultar sus franjas.';stop()};
    worker.postMessage({year,month,mode,orientation,windows,count});
  }
  function moveMonth(delta,focus=false){
    const {year,month,day}=parts(cursor),last=new Date(Date.UTC(year,month+delta,0)).getUTCDate();
    render(date({year,month:month+delta,day:Math.min(day,last)}),focus);
  }
  $('prevDay').onclick=()=>select(date({...state,day:state.day-1}));
  $('nextDay').onclick=()=>select(date({...state,day:state.day+1}));
  $('prevMonth').onclick=()=>moveMonth(-1);
  $('nextMonth').onclick=()=>moveMonth(1);
  months.onchange=()=>moveMonth(+months.value-parts(cursor).month);
  toggle.onclick=()=>{
    if(!calendar.hidden)return close();
    calendar.hidden=false;
    $('solarDay').hidden=true;
    toggle.setAttribute('aria-expanded','true');
    sync();
    render(date(state),true);
  };
  grid.onkeydown=e=>{
    const jump={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key];
    if(!jump&&!['PageDown','PageUp'].includes(e.key))return;
    e.preventDefault();
    if(!jump)return moveMonth(e.key==='PageDown'?1:-1,true);
    const next=new Date(+cursor+jump*86400000);
    if(next.getUTCMonth()!==cursor.getUTCMonth())return render(next,true);
    e.target.tabIndex=-1;
    cursor=next;
    const b=grid.children[cursor.getUTCDate()-1];
    b.tabIndex=0;
    b.focus();
  };
  input.onchange=()=>{
    if(input.validity.valid&&input.valueAsDate)select(input.valueAsDate);
  };
  input.onblur=()=>{if(!input.validity.valid||!input.value)sync()};
  return {sync,close};
}
