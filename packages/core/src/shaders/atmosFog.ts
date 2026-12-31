/** Directional height / Mie atmosphere fog. Uniforms: uFogCool, uFogWarm, uFogParams, uSunDir. */
export const ATMOS_FOG_GLSL = `
uniform vec3 uFogCool, uFogWarm;
uniform vec4 uFogParams;
uniform vec3 uSunDir;
vec3 applyAtmosFog(vec3 col, vec3 wpos){
  vec3 dv = wpos - cameraPosition;
  float dist = length(dv);
  vec3 vd = dv / max(dist, 1e-4);
  float hgt = exp(-max(wpos.y, 0.0) * uFogParams.y);
  float dens = uFogParams.x * (0.30 + 0.70 * hgt);
  float f = 1.0 - exp(-dist * dens);
  float mie = pow(max(dot(vd, uSunDir), 0.0), uFogParams.w) * uFogParams.z;
  vec3 fc = mix(uFogCool, uFogWarm, clamp(mie + 0.10 * uFogParams.z, 0.0, 1.0));
  return mix(col, fc, clamp(f, 0.0, 0.93));
}
`;
