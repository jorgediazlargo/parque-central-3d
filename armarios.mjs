// G07–09. The export runs the doors all the way to the carcass axes.
// In the two internal corners of G08 their 19 mm thicknesses overlap.
// Take that square out of both moving leaves and use one fixed return
// instead. Keep the module spans, centre joints and pulls where they are.
export const THICKNESS=.019, GAP=.0025;
export const GLAZED=[29,30,33,34,35,36,40,41];
export const CORNERS=[[36,41],[39,40]];
export const setback=id=>CORNERS.some(pair=>pair.includes(id))?THICKNESS:0;
export const glassBack=THICKNESS*.4,glassFront=THICKNESS*.6;
