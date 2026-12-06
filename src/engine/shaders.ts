export const terrainVert = /* glsl */ `
uniform sampler2D uHeight;
uniform vec2 uMap;
uniform float uVS;
varying vec2 vUv;
varying vec3 vWorld;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec2 uv = vec2(wp.x / uMap.x + 0.5, wp.z / uMap.y + 0.5);
  float h = max(texture2D(uHeight, uv).r, 0.0);
  wp.y = h * uVS;
  vUv = uv;
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const terrainFrag = /* glsl */ `
precision highp float;
uniform sampler2D uHeight;
uniform sampler2D uCountry;
uniform sampler2D uOverlay;
uniform sampler2D uGeo;
uniform sampler2D uHist;
uniform sampler2D uHistPrev;
uniform float uHistBlend;
uniform sampler2D uHistSel;
uniform float uHistSelMix;
uniform sampler2D uHistHover;
uniform float uHistHoverOn;
uniform sampler2D uNight;
uniform vec2 uTexel;
uniform vec2 uMap;
uniform vec2 uLatY;
uniform vec2 uEdge;
uniform float uVS;
uniform float uStyle;
uniform float uDay;
uniform vec3 uSun;
uniform vec3 uMoon;
uniform float uTime;
uniform float uSel;
uniform float uSelMix;
uniform float uHover;
uniform vec4 uLayers;     // borders, rivers, contours, grid
uniform float uShSteps;
uniform float uShGrow;
uniform float uDetail;
uniform float uCamDist;
uniform float uStep;
uniform float uHMax;
varying vec2 vUv;
varying vec3 vWorld;

float H(vec2 uv){ return texture2D(uHeight, uv).r; }
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p){
  float a = 0.5, s = 0.0;
  for(int i = 0; i < 4; i++){ s += a * noise(p); p *= 2.03; a *= 0.5; }
  return s;
}

vec3 terrainNormal(vec2 uv, float k){
  vec2 e = uTexel * k;
  float hl = max(H(uv - vec2(e.x, 0.0)), 0.0);
  float hr = max(H(uv + vec2(e.x, 0.0)), 0.0);
  float hu = max(H(uv - vec2(0.0, e.y)), 0.0);
  float hd = max(H(uv + vec2(0.0, e.y)), 0.0);
  vec2 d = e * uMap;
  return normalize(vec3((hl - hr) * uVS / (2.0 * d.x), 1.0, (hu - hd) * uVS / (2.0 * d.y)));
}

float softShadow(vec3 p){
  float res = 1.0;
  float t = 0.05;
  for(int i = 0; i < 40; i++){
    if(float(i) >= uShSteps) break;
    vec3 q = p + uSun * t;
    vec2 quv = vec2(q.x / uMap.x + 0.5, q.z / uMap.y + 0.5);
    if(quv.x < 0.0 || quv.x > 1.0 || quv.y < 0.0 || quv.y > 1.0 || q.y > uHMax) break;
    float hq = max(H(quv), 0.0) * uVS;
    res = min(res, 7.0 * (q.y - hq) / t);
    if(res < 0.01) break;
    t += 0.05 + t * uShGrow;
  }
  res = clamp(res, 0.0, 1.0);
  return res * res * (3.0 - 2.0 * res);
}

// Style 0 — "Europe's Future / Vision 2027" hypsometric tint:
// soft sage lowlands -> cream -> sand -> orange -> rust -> deep red, cream summits.
vec3 ramp0(float h){
  vec3 c = vec3(0.645, 0.760, 0.615);
  c = mix(c, vec3(0.720, 0.770, 0.600), smoothstep(200.0, 500.0, h));
  c = mix(c, vec3(0.845, 0.790, 0.590), smoothstep(500.0, 900.0, h));
  c = mix(c, vec3(0.850, 0.720, 0.505), smoothstep(900.0, 1200.0, h));
  c = mix(c, vec3(0.760, 0.520, 0.320), smoothstep(1200.0, 1700.0, h));
  c = mix(c, vec3(0.620, 0.320, 0.200), smoothstep(1700.0, 2300.0, h));
  c = mix(c, vec3(0.540, 0.220, 0.150), smoothstep(2300.0, 3100.0, h));
  c = mix(c, vec3(0.900, 0.860, 0.780), smoothstep(3500.0, 4500.0, h));
  return c;
}
// Style 2 — "ReliefViz" shaded relief: sage -> tan -> grey-brown -> dark rock (no snow).
vec3 ramp2(float h){
  vec3 c = vec3(0.560, 0.720, 0.600);
  c = mix(c, vec3(0.640, 0.720, 0.600), smoothstep(120.0, 420.0, h));
  c = mix(c, vec3(0.700, 0.655, 0.545), smoothstep(420.0, 950.0, h));
  c = mix(c, vec3(0.560, 0.515, 0.450), smoothstep(950.0, 1700.0, h));
  c = mix(c, vec3(0.400, 0.370, 0.335), smoothstep(1700.0, 2600.0, h));
  c = mix(c, vec3(0.245, 0.230, 0.215), smoothstep(2600.0, 3600.0, h));
  c = mix(c, vec3(0.160, 0.155, 0.150), smoothstep(3600.0, 4800.0, h));
  return c;
}

void main(){
  vec2 uv = vUv;
  float h = H(uv);
  bool sea = h < 0.0;
  float depth = max(-h, 0.0);
  vec3 ov = texture2D(uOverlay, uv).rgb;
  float lake = smoothstep(0.25, 0.75, ov.b);
  float riv = clamp(pow(ov.g, 0.75) * 1.25, 0.0, 1.0) * uLayers.y;
  float bord = clamp(ov.r * 1.2, 0.0, 1.0) * uLayers.x;
  float id = floor(texture2D(uCountry, uv).r * 255.0 + 0.5);

  // ---- normal ---------------------------------------------------------
  vec3 N = vec3(0.0, 1.0, 0.0);
  if(!sea) N = terrainNormal(uv, uStep);
  float slope = 1.0 - N.y;
  if(uDetail > 0.0 && !sea){
    float fade = clamp(1.0 - uCamDist / 340.0, 0.0, 1.0);
    if(fade > 0.0){
      float amt = uDetail * (uStyle > 1.5 ? 1.7 : (uStyle > 0.5 ? 0.7 : 1.0));
      vec2 q = vWorld.xz * 16.0;
      vec2 dn = vec2(fbm(q) - 0.5, fbm(q * 1.7 + 7.3) - 0.5);
      N.xz += dn * amt * fade * (0.12 + slope * 3.2);
      N = normalize(N);
    }
  }
  N = normalize(mix(N, vec3(0.0, 1.0, 0.0), lake));
  vec3 V = normalize(cameraPosition - vWorld);
  // Matte, flat sea plane for all day styles (matches the printed references).
  if(sea) N = vec3(0.0, 1.0, 0.0);

  // ---- curvature / AO --------------------------------------------------
  float hc = max(h, 0.0);
  vec2 e2 = uTexel * uStep * 4.0;
  float hb = (max(H(uv + vec2(e2.x, 0.0)), 0.0) + max(H(uv - vec2(e2.x, 0.0)), 0.0) + max(H(uv + vec2(0.0, e2.y)), 0.0) + max(H(uv - vec2(0.0, e2.y)), 0.0)) * 0.25;
  float curv = (hb - hc) * uVS / (e2.x * uMap.x);
  float ao = 1.0 - clamp(curv * 0.8, 0.0, 0.55) + clamp(-curv * 0.35, 0.0, 0.22);

  // ---- lighting --------------------------------------------------------
  float dif = max(dot(N, uSun), 0.0);
  vec3 P = vec3(vWorld.x, hc * uVS + 0.012, vWorld.z);
  float sh = 1.0;
  if(uShSteps > 0.5 && dif > 0.001) sh = softShadow(P);
  vec3 sunH = normalize(vec3(uSun.x, 0.0, uSun.z));
  float fill = max(dot(N, -sunH), 0.0);

  float lat = degrees(2.0 * atan(exp(uLatY.x - uv.y * (uLatY.x - uLatY.y))) - 1.5707963);
  float lon = -26.0 + uv.x * 78.0;
  float grain = noise(vWorld.xz * 40.0) * 0.06;

  vec3 dayCol;
  vec3 seaShallow;
  vec3 riverCol;
  vec3 borderCol;
  vec3 contourCol;
  float borderA;
  vec3 nightTint;
  vec3 spec = vec3(0.0);

  if(uStyle < 0.5){
    // ------ Vision 2027 hypsometric tint --------
    vec3 seaBase = vec3(0.655, 0.770, 0.810);
    seaShallow = seaBase;
    vec3 alb;
    if(sea){
      alb = seaBase + exp(-depth / 160.0) * vec3(0.030, 0.045, 0.020);
      float l = 0.74 + 0.28 * sh;
      dayCol = alb * l;
    } else {
      alb = ramp0(h) * (0.94 + grain);
      alb = mix(alb, seaBase, lake);
      float l = 0.42 * ao + 0.72 * dif * sh * (0.88 + 0.12 * ao) + 0.10 * fill;
      dayCol = alb * l * vec3(1.04, 1.0, 0.94) * 1.02;
    }
    riverCol = vec3(0.30, 0.42, 0.50);
    borderCol = vec3(0.34, 0.22, 0.30); borderA = 0.5;
    contourCol = vec3(0.30, 0.18, 0.10);
    nightTint = vec3(0.7, 1.0, 1.1);
  } else if(uStyle < 1.5){
    // ------ vintage geological (paper) --------
    vec3 paper = vec3(0.945, 0.929, 0.886);
    seaShallow = paper;
    if(sea){
      vec3 alb = paper * (0.97 + 0.05 * fbm(uv * 700.0));
      dayCol = alb * (0.80 + 0.22 * sh);
    } else {
      vec2 w = vec2(fbm(uv * 70.0), fbm(uv * 70.0 + 9.0)) - 0.5;
      vec3 g = texture2D(uGeo, uv + w * 0.0025).rgb;
      g *= 0.95 + 0.08 * fbm(uv * 500.0);
      g = mix(g, paper, lake);
      g = mix(g, g * vec3(0.84, 0.80, 0.76), smoothstep(2800.0, 4800.0, h) * 0.5);
      float l = 0.40 * ao + 0.92 * dif * sh + 0.06 * fill;
      dayCol = g * l * 1.04;
    }
    riverCol = vec3(0.16, 0.22, 0.42);
    borderCol = vec3(0.18, 0.14, 0.12); borderA = 0.6;
    contourCol = vec3(0.35, 0.28, 0.20);
    nightTint = vec3(1.0, 0.9, 0.75);
  } else if(uStyle < 2.5){
    // ------ ReliefViz grey / blue shaded relief --------
    vec3 seaBase = vec3(0.300, 0.620, 0.780);
    seaShallow = seaBase;
    if(sea){
      vec3 alb = seaBase + exp(-depth / 200.0) * vec3(0.020, 0.030, 0.020);
      float l = 0.82 + 0.20 * sh;
      dayCol = alb * l;
    } else {
      vec3 alb = ramp2(h) * (0.94 + grain);
      alb = mix(alb, seaBase, lake);
      float l = 0.24 * ao + 1.05 * dif * sh * ao + 0.05 * fill;
      dayCol = alb * l * 1.16;
    }
    riverCol = vec3(0.50, 0.80, 0.97);
    borderCol = vec3(0.96, 0.97, 1.0); borderA = 0.4;
    contourCol = vec3(0.95, 0.97, 1.0);
    nightTint = vec3(0.8, 0.95, 1.2);
  } else {
    // ------ historical evolution atlas (parchment + polity tint) --------
    vec3 seaBase = vec3(0.600, 0.680, 0.720);
    seaShallow = seaBase;
    vec4 ha = texture2D(uHistPrev, uv);
    vec4 hb = texture2D(uHist, uv);
    vec3 pol = mix(ha.rgb, hb.rgb, uHistBlend);
    float cov = mix(ha.a, hb.a, uHistBlend);
    if(sea){
      vec3 alb = seaBase + exp(-depth / 200.0) * vec3(0.020, 0.030, 0.020);
      float l = 0.82 + 0.20 * sh;
      dayCol = alb * l;
    } else {
      vec3 neutral = vec3(0.870, 0.830, 0.730) * (0.94 + grain);
      vec3 alb = mix(neutral, pol * (0.96 + 0.06 * fbm(uv * 400.0)), cov);
      alb = mix(alb, seaBase, lake);
      float l = 0.42 * ao + 0.85 * dif * sh + 0.06 * fill;
      dayCol = alb * l * 1.02;
    }
    // whole-territory selection: gold rim + dim the rest
    float hs = texture2D(uHistSel, uv).r;
    float hsn = texture2D(uHistSel, uv + vec2(uEdge.x, 0.0)).r
              + texture2D(uHistSel, uv - vec2(uEdge.x, 0.0)).r
              + texture2D(uHistSel, uv + vec2(0.0, uEdge.y)).r
              + texture2D(uHistSel, uv - vec2(0.0, uEdge.y)).r;
    float hrim = hs * (1.0 - hsn / 4.0) + (1.0 - hs) * (hsn / 4.0);
    hrim = smoothstep(0.0, 0.5, hrim);
    float hlum = dot(dayCol, vec3(0.30, 0.59, 0.11));
    vec3 hdim = mix(dayCol, vec3(hlum) * vec3(0.90, 0.95, 1.05), 0.55);
    dayCol = mix(dayCol, hdim, uHistSelMix * (1.0 - hs));
    dayCol *= 1.0 + 0.10 * uHistSelMix * hs;
    float hpulse = 0.82 + 0.18 * sin(uTime * 3.0);
    dayCol = mix(dayCol, vec3(1.0, 0.80, 0.32), hrim * uHistSelMix * hpulse);
    // hover: faint whole-territory lift + thin rim (historical polity, not modern)
    float hv = texture2D(uHistHover, uv).r;
    float hvn = texture2D(uHistHover, uv + vec2(uEdge.x, 0.0)).r
              + texture2D(uHistHover, uv - vec2(uEdge.x, 0.0)).r
              + texture2D(uHistHover, uv + vec2(0.0, uEdge.y)).r
              + texture2D(uHistHover, uv - vec2(0.0, uEdge.y)).r;
    float hrim2 = smoothstep(0.0, 0.5, hv * (1.0 - hvn / 4.0) + (1.0 - hv) * (hvn / 4.0));
    dayCol *= 1.0 + 0.07 * hv * uHistHoverOn;
    dayCol = mix(dayCol, vec3(1.0, 0.92, 0.66), hrim2 * uHistHoverOn * 0.55);
    riverCol = vec3(0.25, 0.35, 0.45);
    borderCol = vec3(0.20, 0.16, 0.12); borderA = 0.5;
    contourCol = vec3(0.35, 0.28, 0.20);
    nightTint = vec3(1.0, 0.95, 0.85);
  }

  // contours (day)
  if(uLayers.z > 0.5){
    float ci = sea ? 500.0 : 200.0;
    float x = abs(h) / ci;
    float fw = max(fwidth(x), 1e-4);
    float fl = abs(fract(x + 0.5) - 0.5);
    float line = (1.0 - smoothstep(0.0, fw * 1.3, fl)) * (1.0 - smoothstep(0.3, 0.7, fw));
    float x5 = x / 5.0;
    float fw5 = max(fwidth(x5), 1e-4);
    float line5 = (1.0 - smoothstep(0.0, fw5 * 1.8, abs(fract(x5 + 0.5) - 0.5))) * (1.0 - smoothstep(0.3, 0.7, fw5));
    float a = (line * 0.22 + line5 * 0.38) * (sea ? 0.7 : 1.0);
    dayCol = mix(dayCol, contourCol, a);
  }
  // graticule
  if(uLayers.w > 0.5){
    float gx = abs(fract(lon / 10.0 + 0.5) - 0.5) * 10.0;
    float gy = abs(fract(lat / 5.0 + 0.5) - 0.5) * 5.0;
    float fx = max(fwidth(lon), 1e-5), fy = max(fwidth(lat), 1e-5);
    float g = max(1.0 - smoothstep(0.0, fx * 1.2, gx), 1.0 - smoothstep(0.0, fy * 1.2, gy));
    float ga = uStyle > 0.5 && uStyle < 1.5 ? 0.30 : (uStyle > 2.5 ? 0.25 : 0.22);
    dayCol = mix(dayCol, contourCol, g * ga);
  }

  // ---- night -----------------------------------------------------------
  vec3 nightCol;
  {
    float moon = max(dot(N, uMoon), 0.0);
    vec3 nb = sea ? mix(vec3(0.020, 0.050, 0.100), vec3(0.004, 0.012, 0.035), smoothstep(0.0, 3200.0, depth))
                  : mix(vec3(0.030, 0.050, 0.085), vec3(0.10, 0.12, 0.17), smoothstep(0.0, 3500.0, h));
    nb *= nightTint;
    nightCol = nb * (0.40 + 1.0 * moon) * ao;
    vec3 nt = texture2D(uNight, uv).rgb;
    float lum = max(nt.r, max(nt.g, nt.b));
    vec3 gl = texture2D(uNight, uv, 3.5).rgb;
    float glum = max(gl.r, max(gl.g, gl.b));
    float l = smoothstep(0.10, 0.85, lum);
    float sp = 0.75 + 0.5 * noise(uv * vec2(7000.0, 6800.0));
    vec3 lights = vec3(1.0, 0.70, 0.36) * pow(l, 1.2) * 1.7 * sp + vec3(1.0, 0.92, 0.75) * pow(l, 3.0) * 1.3;
    lights += vec3(1.0, 0.50, 0.18) * smoothstep(0.05, 0.6, glum) * 0.8;
    if(sea) lights *= 0.0;
    nightCol += nt * 0.13 + lights;
    float sp2 = pow(max(dot(reflect(-uMoon, N), V), 0.0), 70.0);
    if(sea) nightCol += vec3(0.55, 0.72, 1.0) * sp2 * 0.35;
  }

  float day = smoothstep(0.0, 1.0, uDay);
  vec3 col = mix(nightCol, dayCol + spec, day);

  // rivers & borders (river weight tuned per style)
  float rivStr = uStyle < 0.5 ? 0.55 : (uStyle < 1.5 ? 0.80 : (uStyle < 2.5 ? 0.0 : 0.35));
  vec3 rc = mix(vec3(0.12, 0.42, 0.62), riverCol, day);
  col = mix(col, rc * (0.75 + 0.25 * max(dif, 0.2) * day + 0.35 * (1.0 - day)), riv * rivStr * 0.92);
  col += vec3(0.05, 0.30, 0.45) * riv * rivStr * (1.0 - day) * 0.7;
  vec3 bc = mix(vec3(0.35, 0.65, 1.0), borderCol, day);
  col = mix(col, bc, bord * mix(0.5, borderA, day));
  col += vec3(0.10, 0.28, 0.60) * bord * (1.0 - day) * 0.6;

  // ---- selection & hover ----------------------------------------------
  if(uSel > 0.5){
    float own = abs(id - uSel) < 0.5 ? 1.0 : 0.0;
    float s = 0.0;
    vec2 o = uEdge;
    s += abs(floor(texture2D(uCountry, uv + vec2(o.x, 0.0)).r * 255.0 + 0.5) - uSel) < 0.5 ? 1.0 : 0.0;
    s += abs(floor(texture2D(uCountry, uv - vec2(o.x, 0.0)).r * 255.0 + 0.5) - uSel) < 0.5 ? 1.0 : 0.0;
    s += abs(floor(texture2D(uCountry, uv + vec2(0.0, o.y)).r * 255.0 + 0.5) - uSel) < 0.5 ? 1.0 : 0.0;
    s += abs(floor(texture2D(uCountry, uv - vec2(0.0, o.y)).r * 255.0 + 0.5) - uSel) < 0.5 ? 1.0 : 0.0;
    float rim = own * (1.0 - s / 4.0) + (1.0 - own) * (s / 4.0);
    rim = smoothstep(0.0, 0.5, rim);
    float lumc = dot(col, vec3(0.30, 0.59, 0.11));
    vec3 dim = mix(col, vec3(lumc) * vec3(0.9, 0.95, 1.05), 0.55) * mix(1.0, 0.62, 1.0 - day * 0.4);
    col = mix(col, dim, uSelMix * (1.0 - own));
    col *= 1.0 + 0.10 * uSelMix * own;
    float pulse = 0.82 + 0.18 * sin(uTime * 3.0);
    col = mix(col, vec3(1.0, 0.80, 0.32), rim * uSelMix * pulse);
    col += vec3(1.0, 0.72, 0.25) * rim * uSelMix * 0.25 * (1.0 - day);
  }
  if(uHover > 0.5 && abs(id - uHover) < 0.5 && abs(id - uSel) > 0.5){
    col = mix(col, vec3(1.0, 0.92, 0.65), 0.16);
    col *= 1.06;
  }

  col += (hash(gl_FragCoord.xy) - 0.5) * 0.012;
  gl_FragColor = vec4(col, 1.0);
}
`;

export const skirtVert = /* glsl */ `
attribute float aV;
uniform sampler2D uHeight;
uniform vec2 uMap;
uniform float uVS;
uniform float uDepth;
varying float vY;
varying float vHm;
void main(){
  vec2 uv = vec2(position.x / uMap.x + 0.5, position.z / uMap.y + 0.5);
  float hm = max(texture2D(uHeight, uv).r, 0.0);
  float y = aV > 0.5 ? -uDepth : hm * uVS;
  vY = y;
  vHm = hm;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x, y, position.z, 1.0);
}
`;

export const skirtFrag = /* glsl */ `
precision highp float;
uniform float uStyle;
uniform float uDay;
varying float vY;
varying float vHm;
void main(){
  float y = vY;
  bool land = vHm > 0.5;
  vec3 col;
  float band = fract(y * 4.0);
  float strata = 0.86 + 0.14 * step(0.5, band);
  float d = clamp(-y / 3.0, 0.0, 1.0);
  if(uStyle < 0.5){
    if(land && y > 0.0) col = mix(vec3(0.70, 0.60, 0.42), vec3(0.50, 0.38, 0.26), fract(y * 3.0) * 0.7);
    else if(land) col = mix(vec3(0.45, 0.35, 0.26), vec3(0.24, 0.18, 0.14), d);
    else col = mix(vec3(0.55, 0.68, 0.72), vec3(0.30, 0.42, 0.47), d);
  } else if(uStyle < 1.5){
    if(land && y > 0.0) col = mix(vec3(0.86, 0.80, 0.66), vec3(0.68, 0.60, 0.48), fract(y * 3.0) * 0.8);
    else if(land) col = mix(vec3(0.64, 0.57, 0.47), vec3(0.42, 0.37, 0.31), d);
    else col = mix(vec3(0.88, 0.86, 0.81), vec3(0.55, 0.53, 0.48), d);
  } else if(uStyle < 2.5){
    if(land && y > 0.0) col = mix(vec3(0.50, 0.48, 0.45), vec3(0.30, 0.29, 0.28), fract(y * 3.0) * 0.8);
    else if(land) col = mix(vec3(0.32, 0.31, 0.30), vec3(0.16, 0.16, 0.16), d);
    else col = mix(vec3(0.28, 0.55, 0.72), vec3(0.10, 0.26, 0.40), d);
  } else {
    if(land && y > 0.0) col = mix(vec3(0.80, 0.74, 0.62), vec3(0.62, 0.55, 0.44), fract(y * 3.0) * 0.8);
    else if(land) col = mix(vec3(0.60, 0.54, 0.44), vec3(0.40, 0.35, 0.29), d);
    else col = mix(vec3(0.60, 0.68, 0.72), vec3(0.35, 0.45, 0.50), d);
  }
  col *= strata * 0.82;
  col *= mix(0.14, 1.0, smoothstep(0.0, 1.0, uDay));
  gl_FragColor = vec4(col, 1.0);
}
`;