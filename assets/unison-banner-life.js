/*!
 * unison-banner-life.js — «живая картина» для <a class="unison-banner"> при hover.
 * WebGL2, без зависимостей. Картинка не перерисовывается: дым и вода — это UV-искажение
 * ИСХОДНОЙ текстуры (flow-warp по FBM-шуму, бегущему вдоль шлейфов), иллюминаторы —
 * точечная маска, построенная один раз из самого изображения (top-hat + цвет + регион + связные компоненты).
 * При amt = 0 шейдер возвращает пиксель в пиксель исходный кадр (все эффекты умножены на amt).
 *
 * Подключение:  <script src="/assets/unison-banner-life.js" defer></script>
 * Вручную:      UnisonBannerLife.init(el, { debug: true });   // debug — показать маски (R=дым, G=окна, B=вода)
 * Отключить автоинит: <html data-unison-manual>
 *
 * Все координаты — в пикселях эталонного кадра 2576×725 (пропорционально масштабируются на любое разрешение).
 */
(() => {
  'use strict';

  const REF = [2576, 725];

  const DEFAULTS = {
    selector: 'a.unison-banner',
    debug: false,
    ease: { in: 0.35, out: 0.65 },
    // Шлейфы дыма: [верх трубы, конец шлейфа] — откалиброваны под реальный /assets/unison-banner.jpg
    plumes: [
      [[2012, 146], [2295, 86]],
      [[2126, 204], [2335, 134]],
      [[2214, 246], [2350, 186]],
    ],
    smoke: { amp: 38, scale: 5.2, speed: 0.42 },
    water: { ampX: 44, ampY: 14, speed: 0.36 },
    windows: {
      // Полигоны реального расположения иллюминаторов корпуса и огней прогулочной палубы
      regions: [
        [[1600, 426], [2355, 444], [2355, 532], [1605, 576]],
        [[2028, 344], [2345, 390], [2345, 438], [2028, 396]],
      ],
      minLum: 170, minWarm: 40, minContrast: 24, maxArea: 140,
      flickerShare: 0.48,
    },
  };

  const merge = (a, b) => {
    for (const k in b) {
      if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) a[k] = merge({ ...(a[k] || {}) }, b[k]);
      else a[k] = b[k];
    }
    return a;
  };

  // ───────────────────────── GLSL ─────────────────────────
  const VS = `#version 300 es
in vec2 aPos; out vec2 vS;
void main(){ vS = vec2(aPos.x*.5+.5, .5-aPos.y*.5); gl_Position = vec4(aPos,0.,1.); }`;

  const FS = `#version 300 es
precision highp float;
in vec2 vS; out vec4 o;
uniform sampler2D uImg, uWin;
uniform vec4 uArea, uPlume[3];
uniform vec2 uTex, uWater;
uniform float uT, uAmt, uAspect, uSmokeAmp, uSmokeScale, uSmokeSpeed, uWaterSpeed, uFlick;
uniform int uDebug;

float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y);
}
float fbm(vec2 p){
  float a = .5, s = 0.;
  for(int i=0;i<4;i++){ s += a*vn(p); p = p*2.03 + vec2(17.1,9.7); a *= .5; }
  return s/.9375;
}

// Дым: неспешное течение клубов вдоль реальных шлейфов 3 труб
vec2 smoke(vec2 uv, out float m, out float shade){
  m = 0.; shade = 0.; vec2 off = vec2(0.);
  vec2 asp = vec2(uAspect,1.), p = uv*asp;
  for(int i=0;i<3;i++){
    vec2 a = uPlume[i].xy*asp, b = uPlume[i].zw*asp;
    vec2 ba = b-a; float L = length(ba); vec2 d = ba/L;
    float h = clamp(dot(p-a,d)/L, 0., 1.);
    float dist = length(p - a - d*h*L);
    float r = mix(.038,.086,h);
    float mi = (1.-smoothstep(r*.42,r,dist)) * smoothstep(.04,.30,h) * (1.-smoothstep(.74,1.,h));
    vec2 q = p*uSmokeScale - d*uT*uSmokeSpeed;
    vec2 n = vec2(fbm(q), fbm(q+vec2(5.2,1.3))) - .5;
    vec2 v = n*2.1 + d*(.5 + .75*sin(h*8.0 - uT*1.1));
    off += v*mi; m = max(m,mi);
    shade += (n.x*.9 + .25*sin(h*9.0 - uT*1.2))*mi;
  }
  float fr = (1.-smoothstep(.895,.925,uv.x)) * smoothstep(.06,.11,uv.y);
  m *= fr; shade *= fr;
  return off*fr*uSmokeAmp/uTex;
}

// Вода: тяжёлые плавные гребни волн и бурун у форштевня; корпус и золотой угол не тронуты.
vec2 water(vec2 uv, out float m, out float foam){
  float lineY = mix(.836,.772, clamp((uv.x-.614)/.314,0.,1.));
  float hull = smoothstep(.612,.622,uv.x) * (1.-smoothstep(lineY,lineY+.018,uv.y));
  vec2 asp = vec2(uAspect,1.);
  float ornDist = length((uv - vec2(.955,.885))*asp);
  float ornClear = smoothstep(.21,.29,ornDist);
  m = (1.-hull) * smoothstep(.730,.772,uv.y) * (1.-smoothstep(.945,.968,uv.y)) * (1.-smoothstep(.935,.965,uv.x)) * ornClear;
  vec2 p = uv*asp;
  vec2 dB = p - vec2(.606,.80)*asp;
  float bowZone = exp(-dot(dB,dB)/.024);
  float bow = 1. + 1.65*bowZone;
  vec2 q = vec2(p.x*5.2 - uT*uWaterSpeed*2.2, p.y*22. + sin(p.x*7. - uT*.85)*.25);
  vec2 n = vec2(fbm(q), fbm(q+vec2(7.7,3.1))) - .5;
  float surge = sin(p.x*16. - uT*1.3 + p.y*8.)*.5 + .5;
  foam = m * (bowZone * surge * .9 + max(n.y, 0.) * .38);
  return (n*2.1 + vec2(surge*.35 - .17, sin(p.x*11. - uT*1.05)*.18))*uWater/uTex * bow * m;
}

void main(){
  vec2 uv = (vS - uArea.xy)/uArea.zw;
  float ms, msShade, mw, mFoam;
  vec2 off = (smoke(uv,ms,msShade) + water(uv,mw,mFoam)) * uAmt;
  vec4 c = texture(uImg, uv + off);

  // Деликатная светотень в клубах дыма и солнечные блики на волнах / буруне
  c.rgb *= 1. - uAmt * msShade * .24;
  c.rgb += uAmt * mFoam * vec3(1., .90, .72) * .18;

  // Спокойное ламповое мерцание кают (без деления w.g/w.r — фаза читается точно через texelFetch)
  float wi = texture(uWin, uv).r;
  ivec2 winCoord = clamp(ivec2(uv * uTex), ivec2(0), ivec2(uTex) - ivec2(1));
  float ph = texelFetch(uWin, winCoord, 0).g;
  float act = step(.01, ph) * step(1.-uFlick, fract(ph*29.3));
  float s1 = .5 + .5*sin(uT*(1.1 + 1.4*fract(ph*13.7)) + ph*40.);
  float s2 = .5 + .5*sin(uT*(0.45 + 0.65*fract(ph*7.3)) + ph*91.);
  float f = s1 * (.6 + .4*s2);
  float g = mix(1., mix(.52, 1.38, f), act);
  c.rgb *= 1. + uAmt*wi*(g-1.);
  c.rgb += uAmt*wi*max(g-1.,0.)*vec3(1., .78, .42)*.34;

  if(uDebug==1) c.rgb = mix(c.rgb, vec3(ms,wi,mw), .55*max(max(ms,wi),mw));
  o = vec4(c.rgb,1.);
}`;

  // ───────────────────── маска иллюминаторов (CPU, один раз) ─────────────────────
  function buildWindowMask(im, cfg) {
    const W = im.naturalWidth, H = im.naturalHeight;
    const polys = cfg.regions.map(r => r.map(([x, y]) => [x / REF[0] * W, y / REF[1] * H]));
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (const [x, y] of polys.flat()) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    x0 = Math.max(0, Math.floor(x0) - 8); y0 = Math.max(0, Math.floor(y0) - 8);
    x1 = Math.min(W, Math.ceil(x1) + 8); y1 = Math.min(H, Math.ceil(y1) + 8);
    const bw = x1 - x0, bh = y1 - y0;

    let d;
    try {
      const c = document.createElement('canvas'); c.width = bw; c.height = bh;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(im, -x0, -y0);
      d = ctx.getImageData(0, 0, bw, bh).data;
    } catch (e) { console.warn('[unison-banner-life] маска окон недоступна (CORS):', e); return null; }

    const inPoly = (px, py) => polys.some(P => {
      let ins = false;
      for (let i = 0, j = P.length - 1; i < P.length; j = i++)
        if ((P[i][1] > py) !== (P[j][1] > py) && px < (P[j][0] - P[i][0]) * (py - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) ins = !ins;
      return ins;
    });

    const iw = bw + 1, S = new Float64Array(iw * (bh + 1)), L = new Float32Array(bw * bh);
    for (let y = 0; y < bh; y++) {
      let row = 0;
      for (let x = 0; x < bw; x++) {
        const k = (y * bw + x) * 4, l = .299 * d[k] + .587 * d[k + 1] + .114 * d[k + 2];
        L[y * bw + x] = l; row += l;
        S[(y + 1) * iw + x + 1] = S[y * iw + x + 1] + row;
      }
    }
    const R = 7;
    const mean = (x, y) => {
      const a = Math.max(0, x - R), b = Math.min(bw, x + R + 1), c = Math.max(0, y - R), e = Math.min(bh, y + R + 1);
      return (S[e * iw + b] - S[c * iw + b] - S[e * iw + a] + S[c * iw + a]) / ((b - a) * (e - c));
    };

    const B = new Float32Array(bw * bh);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      const i = y * bw + x, k = i * 4, l = L[i];
      if (l < cfg.minLum || d[k] - d[k + 2] < cfg.minWarm) continue;
      if (l - mean(x, y) < cfg.minContrast) continue;
      if (inPoly(x + x0, y + y0)) B[i] = 1;
    }

    const P0 = new Float32Array(bw * bh), seen = new Uint8Array(bw * bh);
    let id = 0;
    for (let s = 0; s < B.length; s++) {
      if (!B[s] || seen[s]) continue;
      const stack = [s], px = []; seen[s] = 1;
      while (stack.length) {
        const i = stack.pop(); px.push(i);
        const x = i % bw, y = (i / bw) | 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= bw || ny >= bh) continue;
          const n = ny * bw + nx; if (B[n] && !seen[n]) { seen[n] = 1; stack.push(n); }
        }
      }
      id++;
      if (px.length > cfg.maxArea) { for (const i of px) B[i] = 0; continue; }
      const ph = 0.05 + 0.9 * (((id * 2654435761) >>> 0) / 4294967296);
      for (const i of px) P0[i] = ph;
    }

    // Мягкая круглая маска яркости (крест + мягкий гаусс) и плоское Voronoi-расширение фазы без смешения краёв
    const dilateCross = (src) => {
      const dst = new Float32Array(src.length);
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
        const i = y * bw + x;
        let v = src[i];
        if (x > 0) v = Math.max(v, src[i - 1]);
        if (x + 1 < bw) v = Math.max(v, src[i + 1]);
        if (y > 0) v = Math.max(v, src[i - bw]);
        if (y + 1 < bh) v = Math.max(v, src[i + bw]);
        dst[i] = v;
      }
      return dst;
    };
    const blurSoft = (src) => {
      const dst = new Float32Array(src.length);
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
        let acc = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = Math.min(bw - 1, Math.max(0, x + dx)), ny = Math.min(bh - 1, Math.max(0, y + dy));
          const wt = (dx === 0 && dy === 0) ? 4 : (dx === 0 || dy === 0) ? 2 : 1;
          acc += src[ny * bw + nx] * wt;
        }
        dst[y * bw + x] = acc / 16;
      }
      return dst;
    };
    const propagatePhase = (src) => {
      const dst = new Float32Array(src);
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
        const i = y * bw + x;
        if (src[i] > 0) continue;
        let ph = 0;
        if (x > 0 && src[i - 1] > 0) ph = src[i - 1];
        else if (x + 1 < bw && src[i + 1] > 0) ph = src[i + 1];
        else if (y > 0 && src[i - bw] > 0) ph = src[i - bw];
        else if (y + 1 < bh && src[i + bw] > 0) ph = src[i + bw];
        if (ph > 0) dst[i] = ph;
      }
      return dst;
    };

    const Bb = blurSoft(blurSoft(dilateCross(dilateCross(B))));
    let Pp = P0;
    for (let pass = 0; pass < 4; pass++) Pp = propagatePhase(Pp);

    const out = new Uint8Array(W * H * 2);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      const i = y * bw + x, o = ((y + y0) * W + x + x0) * 2;
      out[o] = Math.min(255, Bb[i] * 255); out[o + 1] = Math.min(255, Pp[i] * 255);
    }
    return { data: out, W, H };
  }

  // ───────────────────────── основной контроллер ─────────────────────────
  async function init(banner, userCfg) {
    if (banner.__unisonLife) return banner.__unisonLife;
    const cfg = merge(JSON.parse(JSON.stringify(DEFAULTS)), userCfg || {});
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    if (mq.matches) return null;

    const img = banner.querySelector('img');
    if (!img) return null;
    const src = img.currentSrc || img.src;

    const im = new Image(); im.decoding = 'async'; im.src = src;
    try { await im.decode(); } catch (e) { return null; }

    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, premultipliedAlpha: false });
    if (!gl) return null;

    if (getComputedStyle(banner).position === 'static') banner.style.position = 'relative';
    Object.assign(canvas.style, {
      position: 'absolute',
      pointerEvents: 'none',
      opacity: '0',
      zIndex: '1',
      transition: 'opacity .35s ease',
    });
    canvas.setAttribute('aria-hidden', 'true');
    img.after(canvas);

    const sh = (type, code) => {
      const s = gl.createShader(type); gl.shaderSource(s, code); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram();
    try {
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    } catch (e) { console.warn('[unison-banner-life]', e); canvas.remove(); return null; }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const makeTex = (unit, mipmap = true) => {
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmap ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      return t;
    };
    makeTex(0, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
    gl.generateMipmap(gl.TEXTURE_2D);

    makeTex(1, false);
    const mask = buildWindowMask(im, cfg.windows);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (mask) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, mask.W, mask.H, 0, gl.RG, gl.UNSIGNED_BYTE, mask.data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, 1, 1, 0, gl.RG, gl.UNSIGNED_BYTE, new Uint8Array(2));
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);

    const U = n => gl.getUniformLocation(prog, n);
    gl.uniform1i(U('uImg'), 0); gl.uniform1i(U('uWin'), 1);
    gl.uniform2f(U('uTex'), im.naturalWidth, im.naturalHeight);
    gl.uniform1f(U('uAspect'), im.naturalWidth / im.naturalHeight);
    gl.uniform1f(U('uSmokeAmp'), cfg.smoke.amp); gl.uniform1f(U('uSmokeScale'), cfg.smoke.scale);
    gl.uniform1f(U('uSmokeSpeed'), cfg.smoke.speed); gl.uniform1f(U('uWaterSpeed'), cfg.water.speed);
    gl.uniform2f(U('uWater'), cfg.water.ampX, cfg.water.ampY);
    gl.uniform1f(U('uFlick'), cfg.windows.flickerShare);
    gl.uniform1i(U('uDebug'), cfg.debug ? 1 : 0);
    gl.uniform4fv(U('uPlume[0]'), new Float32Array(cfg.plumes.flatMap(([a, b]) => [a[0] / REF[0], a[1] / REF[1], b[0] / REF[0], b[1] / REF[1]])));
    const uArea = U('uArea'), uT = U('uT'), uAmt = U('uAmt');

    // Раскладка в точности как у <img>: object-fit + object-position
    const pos = (tok, free) => {
      if (tok === 'left' || tok === 'top') return 0;
      if (tok === 'right' || tok === 'bottom') return free;
      if (tok === 'center') return free / 2;
      return tok.endsWith('%') ? free * parseFloat(tok) / 100 : parseFloat(tok) || 0;
    };
    function layout() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = img.offsetWidth, h = img.offsetHeight;
      if (!w || !h) return;
      Object.assign(canvas.style, { left: img.offsetLeft + 'px', top: img.offsetTop + 'px', width: w + 'px', height: h + 'px' });
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
      const cs = getComputedStyle(img);
      const s = cs.objectFit === 'contain' ? Math.min(w / im.naturalWidth, h / im.naturalHeight)
        : cs.objectFit === 'fill' ? 0 : Math.max(w / im.naturalWidth, h / im.naturalHeight);
      const dw = s ? im.naturalWidth * s : w, dh = s ? im.naturalHeight * s : h;
      const [tx = '50%', ty = '50%'] = (cs.objectPosition || '50% 50%').split(/\s+/);
      const ox = pos(tx, w - dw), oy = pos(ty, h - dh);
      gl.uniform4f(uArea, ox / w, oy / h, dw / w, dh / h);
    }

    let amt = cfg.debug ? 1 : 0, target = 0, t = 0, last = 0, raf = 0, alive = true;
    function draw() { gl.uniform1f(uT, t); gl.uniform1f(uAmt, cfg.debug ? 1 : amt); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    function frame(now) {
      raf = 0; if (!alive) return;
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      amt += (target - amt) * (1 - Math.exp(-dt / (target ? cfg.ease.in : cfg.ease.out)));
      t += dt;
      if (!target && amt < 0.01) { amt = 0; draw(); if (!cfg.debug) canvas.style.opacity = '0'; return; }
      draw(); raf = requestAnimationFrame(frame);
    }
    function setTarget(v) {
      if (!alive) return; target = v;
      if (v) canvas.style.opacity = '1';
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
    }

    layout();
    const ro = new ResizeObserver(() => { layout(); if (!raf) draw(); });
    ro.observe(img); ro.observe(banner);
    if (cfg.debug) { canvas.style.opacity = '1'; draw(); }

    const on = [['pointerenter', () => setTarget(1)], ['pointerleave', () => setTarget(0)], ['pointercancel', () => setTarget(0)],
      ['focusin', () => setTarget(1)], ['focusout', () => setTarget(0)]];
    on.forEach(([e, f]) => banner.addEventListener(e, f));
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); destroy(); });
    const onMq = () => mq.matches && destroy();
    mq.addEventListener('change', onMq);

    function destroy() {
      alive = false; cancelAnimationFrame(raf); ro.disconnect();
      on.forEach(([e, f]) => banner.removeEventListener(e, f));
      mq.removeEventListener('change', onMq); canvas.remove(); delete banner.__unisonLife;
    }
    return (banner.__unisonLife = { destroy, setTarget });
  }

  const api = { init, defaults: DEFAULTS };
  window.UnisonBannerLife = api;

  if (!document.documentElement.hasAttribute('data-unison-manual')) {
    const go = () => document.querySelectorAll(DEFAULTS.selector).forEach(el => init(el));
    document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', go) : go();
  }
})();
