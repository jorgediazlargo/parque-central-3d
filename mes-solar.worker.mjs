import {daily,hours} from './soleamiento.mjs?v=1f02e64c4b';

// Each day traces all the window panes at five-minute intervals. Keep this
// work off the render thread, including when the user skips several months.
self.onmessage=({data:{windows,year,month,mode,orientation,count}})=>{
  const days=[];
  for(let day=1;day<=count;day++){
    const {floor}=daily({year,month,day,mode,orientation},windows);
    days.push(floor.length?hours(floor):'');
  }
  self.postMessage(days);
};
