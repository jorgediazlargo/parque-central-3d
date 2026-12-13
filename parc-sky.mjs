// Photographic horizon registered to the axis of the nearest nave.
// Restrict the lower part to the city beyond the railway. Continue
// outside the photograph with a softer, folded azimuth at either end.
export const skyUV=`
vec2 cityUV(vec3 look){
  float a=atan(look.x,-look.z)+.68;
  float altitude=asin(clamp(look.y,-1.,1.));
  float angle=asin(sin(a*1.25))/1.25;
  float u=.5+.382*angle;
  float v=.592+max(0.,altitude)*(.81+.14*abs(angle))+min(0.,altitude)*.636;
  return vec2(u,clamp(v,.475,.999));
}
// Shared horizon grading avoids a luminous seam where the street recedes.
vec3 lateLight(vec3 look){
  float h=max(0.,dot(look,normalize(vec3(.54,.295,-1.))));
  return mix(vec3(1.34,1.21,1.28),vec3(1.94,1.38,1.12),pow(h,5.));
}
`;
