import * as THREE from 'three';

export const FOG = new THREE.Color('#120b22');

/** Lets instance colours glow, so free desks read as lit and booked ones as dark. */
export function glowByColor(mat: THREE.MeshStandardMaterial, strength: number): THREE.MeshStandardMaterial {
  mat.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
       totalEmissiveRadiance += diffuseColor.rgb * ${strength.toFixed(2)};`
    );
  };
  mat.customProgramCacheKey = () => `glow${strength}`;
  return mat;
}

/** City blocks with lit windows drawn in the shader, so thousands of windows cost no geometry. */
export function cityMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uFog: { value: FOG } },
    vertexShader: /* glsl */ `
      attribute float seed;
      varying vec3 vW; flat varying vec3 vN; flat varying float vS; flat varying float vH; varying float vD;
      void main() {
        vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vW = w.xyz; vN = normal; vS = seed;
        vH = length(instanceMatrix[1].xyz);
        vec4 v = viewMatrix * w; vD = -v.z;
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uFog;
      varying vec3 vW; flat varying vec3 vN; flat varying float vS; flat varying float vH; varying float vD;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        vec3 col;
        if (vN.y > 0.5) {
          col = vec3(0.020, 0.016, 0.036) + 0.012 * h(floor(vW.xz * 0.5));
        } else {
          vec2 uv = vec2(abs(vN.x) > 0.5 ? vW.z : vW.x, vW.y);
          vec2 size = mix(vec2(1.9, 3.3), vec2(3.4, 3.6), step(0.5, fract(vS * 7.3)));
          vec2 c = floor(uv / size), f = fract(uv / size);
          vec2 aa = fwidth(uv / size);
          float m = smoothstep(0.16 - aa.x, 0.16 + aa.x, f.x) * smoothstep(0.16 - aa.x, 0.16 + aa.x, 1.0 - f.x)
                  * smoothstep(0.24 - aa.y, 0.24 + aa.y, f.y) * smoothstep(0.14 - aa.y, 0.14 + aa.y, 1.0 - f.y);
          float r = h(c + vS * 91.0 + vN.xz * 13.0);
          float floorLit = step(0.86, h(vec2(c.y, vS * 37.0)));
          float lit = max(step(0.66, r), floorLit * step(0.25, r)) * (0.35 + 0.65 * h(c.yx + vS));
          vec3 warm = vec3(1.0, 0.62, 0.26), cool = vec3(0.62, 0.74, 1.0), vio = vec3(0.72, 0.42, 1.0);
          float t = h(vec2(vS, 3.0) + floor(r * 5.0));
          vec3 wc = t < 0.62 ? warm : t < 0.88 ? cool : vio;
          float far = clamp(max(aa.x, aa.y) * 1.3, 0.0, 1.0);
          col = vec3(0.022, 0.018, 0.042) + wc * mix(m * lit, 0.13, far) * 0.95;
          col += vec3(0.30, 0.15, 0.05) * exp(-vW.y * 0.30) * 0.8;
          col += vec3(0.05, 0.03, 0.10) * smoothstep(vH * 0.6, vH, vW.y);
        }
        float fog = 1.0 - exp(-pow(vD * 0.0036, 1.7));
        gl_FragColor = vec4(mix(col, uFog * 1.7, fog), 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

export function skyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: `varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec3 d;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9, 78.2, 37.7))) * 43758.5); }
      void main(){
        vec3 n = normalize(d); float y = max(n.y, 0.0);
        vec3 c = mix(vec3(0.115, 0.052, 0.150), vec3(0.010, 0.009, 0.026), smoothstep(0.0, 0.42, y));
        c += vec3(0.20, 0.06, 0.10) * exp(-y * 16.0) * (0.6 + 0.4 * n.x);
        vec3 g = floor(n * 210.0);
        c += step(0.9982, h(g)) * smoothstep(0.12, 0.5, y) * 0.5;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** Facade glass: nearly clear head on, brighter at a glancing angle. */
export function glassMaterial(color = '#a9b6ff', base = 0.05, edge = 0.5): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uC: { value: new THREE.Color(color) }, uB: { value: base }, uE: { value: edge } },
    vertexShader: `varying vec3 n; varying vec3 v; varying float y;
      void main(){ vec4 p = modelViewMatrix * vec4(position,1.0); n = normalMatrix * normal; v = -p.xyz; y = position.y; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `uniform vec3 uC; uniform float uB; uniform float uE; varying vec3 n; varying vec3 v; varying float y;
      void main(){ float f = pow(1.0 - abs(dot(normalize(n), normalize(v))), 3.0);
        gl_FragColor = vec4(uC, uB + f * uE * 0.55);
        #include <colorspace_fragment>
      }`,
  });
}

/** The rooftop lantern: a slow kaleidoscope, the building's answer to a stage screen. */
export function lanternMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 } },
    vertexShader: `varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float t; varying vec2 u;
      void main(){
        vec2 p = (u - 0.5) * vec2(3.0, 1.5);
        float r = length(p), a = atan(p.y, p.x);
        float k = 6.2831 / 10.0; a = abs(mod(a + t * 0.12, k) - k * 0.5);
        vec2 q = r * vec2(cos(a), sin(a));
        float w = sin(q.x * 13.0 - t * 1.4) + cos(q.y * 21.0 + t * 0.9) + sin((q.x + q.y) * 9.0 + t);
        vec3 c = mix(vec3(0.55, 0.05, 0.95), vec3(1.0, 0.12, 0.50), smoothstep(-1.6, 1.0, w));
        c = mix(c, vec3(1.0, 0.72, 0.22), smoothstep(0.7, 2.2, w));
        c += vec3(1.0, 0.9, 0.75) * exp(-r * 8.0) * 0.9;
        gl_FragColor = vec4(c * 1.05, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

export function beamMaterial(color: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { c: { value: new THREE.Color(color) }, o: { value: 1 } },
    vertexShader: `varying float y; varying vec3 n; varying vec3 v;
      void main(){ y = uv.y; vec4 p = modelViewMatrix * vec4(position,1.0); n = normalMatrix * normal; v = -p.xyz; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `uniform vec3 c; uniform float o; varying float y; varying vec3 n; varying vec3 v;
      void main(){ float f = pow(abs(dot(normalize(n), normalize(v))), 2.4);
        gl_FragColor = vec4(c, f * pow(1.0 - y, 1.5) * 0.42 * o); }`,
  });
}

/** Headlights and tail lights that drive along the street grid. */
export function trafficMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { t: { value: 0 }, px: { value: 1 }, span: { value: 420 } },
    vertexShader: `attribute vec4 lane; varying vec3 c; uniform float t; uniform float px; uniform float span;
      void main(){
        float s = mod(position.x + t * lane.z + span, span * 2.0) - span;
        vec3 w = lane.y > 0.5 ? vec3(lane.x, 0.8, s) : vec3(s, 0.8, lane.x);
        vec4 v = viewMatrix * vec4(w, 1.0);
        bool toward = dot(lane.y > 0.5 ? vec3(0.0,0.0,sign(lane.z)) : vec3(sign(lane.z),0.0,0.0), cameraPosition - w) > 0.0;
        c = (toward ? vec3(1.0, 0.92, 0.75) : vec3(1.0, 0.10, 0.08)) * exp(-pow(-v.z * 0.0036, 1.7));
        gl_Position = projectionMatrix * v; gl_PointSize = clamp(px * 520.0 / -v.z, 1.0, 9.0 * px);
      }`,
    fragmentShader: `varying vec3 c; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(c, smoothstep(0.5, 0.1, d)); }`,
  });
}

/** Final pass: motion blur from the centre while the camera flies, then a vignette. */
export const FlightShader = {
  uniforms: { tDiffuse: { value: null }, amount: { value: 0 } },
  vertexShader: `varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float amount; varying vec2 u;
    void main(){
      vec2 d = (u - 0.5) * amount; vec4 c = vec4(0.0);
      if (amount < 0.002) c = texture2D(tDiffuse, u);
      else { for (int i = 0; i < 10; i++) c += texture2D(tDiffuse, u - d * (float(i) / 9.0)); c /= 10.0; }
      float v = smoothstep(1.05, 0.35, length((u - 0.5) * vec2(1.15, 1.0)));
      gl_FragColor = vec4(c.rgb * mix(0.55, 1.0, v), 1.0);
    }`,
};
