// The opposite factory roofs shade alternate windows. The glass, reflected
// sky, light on stone and airborne dust all use the same transmission.
export const windowLight = /* glsl */ `
  float bayTransmission(float z) {
    float bay=floor((z+22.)/6.5);
    if(bay<2.) return .13;
    if(bay==2.) return .31;
    if(bay==4.) return .24;
    if(bay==12.) return .79;
    return mix(.075,1.,mod(bay,2.));
  }
  vec3 skyRadiance(float z,float side) {
    vec3 cool=vec3(.28,.52,.79);
    float sun=side<0. ? bayTransmission(z) : 0.;
    return mix(cool,vec3(2.24,1.72,1.05),sun);
  }
`;
