/** AgX filmic tone mapping (same matrices as three r160 AgXToneMapping) + linear→sRGB. */
export const AGX_GLSL = `
    vec3 agxDefaultContrastApprox(vec3 x){
      vec3 x2 = x * x, x4 = x2 * x2;
      return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
    }
    vec3 agxFilmic(vec3 color){
      const mat3 LSRGB2REC = mat3(vec3(0.6274, 0.0691, 0.0164), vec3(0.3293, 0.9195, 0.0880), vec3(0.0433, 0.0113, 0.8956));
      const mat3 LREC2SRGB = mat3(vec3(1.6605, -0.1246, -0.0182), vec3(-0.5876, 1.1329, -0.1006), vec3(-0.0728, -0.0083, 1.1187));
      const mat3 AgXIn = mat3(vec3(0.856627153315983, 0.137318972929847, 0.111898212999950), vec3(0.095121240538159, 0.761241990602591, 0.076799418603190), vec3(0.048251606145858, 0.101439036467562, 0.811302368396859));
      const mat3 AgXOut = mat3(vec3(1.127100581814437, -0.141329763498438, -0.141329763498438), vec3(-0.110606643096603, 1.157823702216272, -0.110606643096603), vec3(-0.016493938717835, -0.016493938717834, 1.251936406595041));
      const float MIN_EV = -12.47393, MAX_EV = 4.026069;
      color = LSRGB2REC * max(color, vec3(0.0));
      color = AgXIn * color;
      color = max(color, vec3(1e-10));
      color = clamp(log2(color), MIN_EV, MAX_EV);
      color = (color - MIN_EV) / (MAX_EV - MIN_EV);
      color = agxDefaultContrastApprox(color);
      color = AgXOut * color;
      color = pow(max(vec3(0.0), color), vec3(2.2));
      return clamp(LREC2SRGB * color, 0.0, 1.0);
    }
    vec3 lin2srgb(vec3 c){
      return mix(pow(c, vec3(1.0 / 2.4)) * 1.055 - 0.055, c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308))));
    }
`;
