/* The Last Light: a night-side Earth you can turn. LastLightGlobe('#el', { caption: '…' })
   It plays one short story (strike, blackout, the last light over the UK, recovery), then turns slowly.
   Dragging it at any moment ends the story. A sphere drawn in one WebGL2 shader from NASA's night-lights map
   (assets/globe/earth.js); without WebGL2 a still picture shows instead. The whole story is a function of
   one clock (story(t)), so it can stop off screen and carry on. */
(function () {
  'use strict';
  var BASE = document.currentScript.src.replace(/js\/globe\.js.*$/, 'globe/');
  var CSS = '.llg{position:relative;width:min(100%,460px);margin:0 auto;touch-action:pan-y;user-select:none;-webkit-user-select:none;cursor:grab}' +
    '.llg.dragging{cursor:grabbing}.llg:focus-visible{outline:2px solid var(--amber,#e2b04a);outline-offset:4px;border-radius:8px}' +
    '.llg-box{position:relative;aspect-ratio:1/1}.llg-box>*{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none}' +
    '.llg-box canvas{opacity:0;transition:opacity .5s}.llg.ready .llg-box canvas{opacity:1}.llg.ready .llg-box img{visibility:hidden}' +
    '.llg-cap{margin:0;text-align:center;font-size:.85rem;color:var(--text-2,#9fb0a5)}';
  var VS = '#version 300 es\nin vec2 p;out vec2 q;void main(){q=p;gl_Position=vec4(p,0.,1.);}';
  var FS = `#version 300 es
precision highp float;
in vec2 q; out vec4 o;
uniform sampler2D map; uniform mat3 rot; uniform vec3 strike, uk;
uniform float px, t, dark, relit, shock, shockA, flash, ember, last;
const float R = .80, PI = 3.14159265;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float lights(vec2 uv, float lod){ return textureLod(map, vec2(uv.x, uv.y * .66667), lod).r; }
void main(){
  vec2 s = q / R; float r = length(s), aa = 1.5 * px / R;
  float disc = 1. - smoothstep(1. - aa, 1. + aa, r);
  /* the sun is just behind the right-hand edge, so the air glows more on that side */
  float side = .35 + .65 * smoothstep(-1., 1., dot(normalize(q + 1e-5), normalize(vec2(.85, .5))));
  float air = exp(-max(r - 1., 0.) * 15.) * side * smoothstep(1.25, 1.05, r);
  vec3 sky = vec3(.22, .52, .95), col = vec3(0.);
  if (r < 1. + aa) {
    vec3 n = vec3(s, sqrt(max(0., 1. - r * r))), w = rot * n;
    vec2 uv = vec2(atan(w.x, w.z) / (2. * PI) + .5, .5 - asin(clamp(w.y, -1., 1.)) / PI);
    float lod = max(0., log2(3072. * px / (2. * PI * R) / sqrt(max(n.z, .05))));
    float land = textureLod(map, vec2(uv.x * .5, clamp(uv.y, .002, .998) * .33333 + .66667), max(0., lod - 1.)).r;
    float isLand = smoothstep(.015, .06, land), up = n.z;
    col = mix(vec3(.010, .028, .062), vec3(.040, .070, .092) + vec3(.11, .14, .16) * land, isLand) * (.45 + .55 * up);
    /* each patch of lights fails a little before or after the front reaches it, and stutters as it goes */
    float jit = hash(floor(uv * vec2(420., 210.))), away = acos(clamp(dot(w, strike), -1., 1.));
    float gap = away - dark + (jit - .5) * .22;
    float on = smoothstep(-.02, .02, gap);
    on = max(on, step(.6, fract(jit * 7. + t * 9.)) * smoothstep(-.16, 0., gap) * .8);
    float back = relit - acos(clamp(dot(w, uk), -1., 1.)) + (jit - .5) * .30;
    on = max(on, smoothstep(0., .10, back) * mix(step(.35, fract(jit * 5. + t * 7.)), 1., smoothstep(.1, .3, back)));
    float l = lights(uv, lod), halo = lights(uv, lod + 2.5) * .9 + lights(uv, lod + 4.) * .8;
    vec3 warm = mix(vec3(1., .58, .22), vec3(1., .92, .74), smoothstep(.15, .9, l));
    col += (warm * l * 1.35 + vec3(1., .55, .2) * halo * .55) * on * smoothstep(0., .35, up);
    /* strike: ring over the ground, glare, then an ember that cools */
    float ring = exp(-pow((away - shock) / .035, 2.)) + .35 * exp(-pow((away - shock + .07) / .09, 2.));
    col += vec3(.80, .90, 1.) * ring * shockA;
    col += vec3(1., .97, .90) * flash * (exp(-away * 5.) * 1.6 + .10);
    col += vec3(1., .36, .08) * ember * exp(-pow(away / .055, 2.));
    /* the last light */
    float du = acos(clamp(dot(w, uk), -1., 1.));
    col += (vec3(1., .95, .80) * exp(-pow(du / .018, 2.)) * 1.4 + vec3(1., .72, .32) * exp(-du * 16.) * .75) * last;
    float rim = pow(1. - up, 3.2);
    col = mix(col, sky * (.35 + .75 * side), rim * .85);
  }
  float a = max(disc, air * .85);
  o = vec4(mix(sky * air * .85, col, disc), a);
}`;
  var RAD = Math.PI / 180, UK = [53.5, -1.8], STRIKE = [33, 42], END = 13.4;
  var vec = function (p) { var a = p[0] * RAD, b = p[1] * RAD; return [Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)]; };
  var clamp = function (v) { return Math.max(0, Math.min(1, v)); };
  var ease = function (v) { v = clamp(v); return v * v * v * (v * (v * 6 - 15) + 10); };
  var part = function (t, a, b) { return clamp((t - a) / (b - a)); };

  /* Everything that happens, at second t. Angles in degrees, distances over the ground in radians. */
  function story(t) {
    var hit = t - 4.5, wake = t - 7.9, front = 3.5 * (1 - Math.exp(-hit * .66));   // the lights go out where the ring passes
    return {
      lat: 14 + 14 * ease(part(t, 0, 3.6)) + 8 * ease(part(t, 6.4, 8.6)),
      lon: 165 - 137 * ease(part(t, -1.2, 3.8)) - 18 * ease(part(t, 6.2, 8.8)),
      missile: part(t, 3.1, 4.5),
      flash: hit < 0 ? 0 : Math.exp(-hit * 3.2),
      shock: hit < 0 ? 0 : front, shockA: hit < 0 ? 0 : .9 * Math.exp(-hit * 1.25),
      ember: hit < 0 ? 0 : 1.5 * Math.exp(-hit * .9),
      dark: hit < 0 ? -1 : front - .06,
      last: wake < 0 ? 0 : (wake < .8 ? [0, .9, .1, .2, 1, .15, .7, .3][Math.floor(wake * 10) % 8] : .92 + .18 * Math.sin((wake - .8) * 3.2)) * (1 - ease(part(t, 11.2, 13))),
      relit: t < 9.6 ? -1 : 3.6 * ease(part(t, 9.2, 13.4))
    };
  }
  var CALM = { missile: 0, flash: 0, shock: 0, shockA: 0, ember: 0, dark: -1, last: 0, relit: -1 };

  window.LastLightGlobe = function (sel, opts) {
    var el = document.querySelector(sel); if (!el) return;
    var still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    el.classList.add('llg');
    el.innerHTML = '<div class="llg-box"><img src="' + BASE + 'still.webp" width="920" height="920" alt="Earth at night, with real city lights on the continents"></div>' +
      (opts && opts.caption ? '<p class="llg-cap">' + opts.caption + '</p>' : '');
    var box = el.firstChild, cv = document.createElement('canvas'), top = document.createElement('canvas');
    var gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) { el.style.cursor = 'default'; return; }
    box.append(cv, top);
    var c2 = top.getContext('2d'), U = {}, S = vec(STRIKE), K = vec(UK), size = 0, dpr = 1;
    /* The warhead: a curve from far out over the southern ocean, falling onto the strike point. */
    var FROM = vec([-34, 88]).map(function (v) { return v * 1.9; }), MID = vec([14, 78]).map(function (v) { return v * 1.75; });
    var path = function (u) { return S.map(function (v, i) { return (1 - u) * (1 - u) * FROM[i] + 2 * u * (1 - u) * MID[i] + u * u * v; }); };

    function setup(img) {
      var sh = function (type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
      var pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { if (!gl.isContextLost()) console.error('globe:', gl.getProgramInfoLog(pr)); return false; }
      gl.useProgram(pr);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      var loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      ['rot', 'strike', 'uk', 'px', 't', 'dark', 'relit', 'shock', 'shockA', 'flash', 'ember', 'last'].forEach(function (n) { U[n] = gl.getUniformLocation(pr, n); });
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform3fv(U.strike, S); gl.uniform3fv(U.uk, K);
      return true;
    }

    var lat = 28, lon = 28, clock = 0, telling = !still, spin = 0, tip = 0, hurry = 0, visible = true, drag = null, raf = 0, was = 0, now = CALM;

    function draw() {
      var a = lat * RAD, b = lon * RAD, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      var X = [cb, 0, -sb], Y = [-sa * sb, ca, -sa * cb], Z = [ca * sb, sa, ca * cb];      // the screen's right, up and towards you, on the Earth
      gl.viewport(0, 0, size, size);
      gl.uniformMatrix3fv(U.rot, false, X.concat(Y, Z));
      gl.uniform1f(U.px, 2 / size); gl.uniform1f(U.t, clock);
      ['dark', 'relit', 'shock', 'shockA', 'flash', 'ember', 'last'].forEach(function (n) { gl.uniform1f(U[n], now[n]); });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      c2.clearRect(0, 0, size, size);
      if (now.missile > 0 && now.missile < 1) {
        var dot = function (p, q) { return p[0] * q[0] + p[1] * q[1] + p[2] * q[2]; };
        var u1 = Math.pow(now.missile, 1.5), prev = null;
        c2.lineCap = 'round'; c2.globalCompositeOperation = 'lighter';
        for (var i = 0; i <= 44; i++) {
          var u = u1 - .42 * (1 - i / 44); if (u < 0) continue;
          var p = path(u), x = dot(p, X), y = dot(p, Y), hid = dot(p, Z) < 0 && x * x + y * y < 1;
          var pt = hid ? null : [size / 2 * (1 + x * .8), size / 2 * (1 - y * .8)];
          if (pt && prev) {
            c2.strokeStyle = 'rgba(214,232,255,' + (Math.pow(i / 44, 2.2) * clamp((1 - Math.max(Math.abs(x), Math.abs(y)) * .8) * 6)).toFixed(3) + ')'; c2.lineWidth = dpr * (.4 + 2 * i / 44);
            c2.beginPath(); c2.moveTo(prev[0], prev[1]); c2.lineTo(pt[0], pt[1]); c2.stroke();
          }
          prev = pt;
        }
        if (prev) {
          c2.globalAlpha = clamp((1 - Math.max(Math.abs(2 * prev[0] / size - 1), Math.abs(2 * prev[1] / size - 1))) * 6);
          var g = c2.createRadialGradient(prev[0], prev[1], 0, prev[0], prev[1], 9 * dpr);
          g.addColorStop(0, '#fff'); g.addColorStop(.25, 'rgba(255,226,170,.8)'); g.addColorStop(1, 'rgba(255,180,90,0)');
          c2.fillStyle = g; c2.beginPath(); c2.arc(prev[0], prev[1], 9 * dpr, 0, 7); c2.fill(); c2.globalAlpha = 1;
        }
      }
    }
    function frame(ms) {
      raf = 0;
      var dt = Math.min(.05, (ms - was) / 1000 || 0); was = ms;
      if (telling) {
        clock += dt; now = story(clock); lat = now.lat; lon = now.lon;
        if (clock >= END) { telling = false; now = CALM; }
      } else {
        clock += dt;
        if (hurry > 0) { hurry = Math.max(0, hurry - dt * 2.5); now = hurry ? Object.assign({}, now, { relit: 3.6 * (1 - hurry), missile: 0, last: 0, flash: 0, shockA: 0, ember: 0 }) : CALM; }
        if (!drag) {
          var rest = still ? 0 : -7, k = 1 - Math.exp(-dt * 1.8);          // degrees a second; the ground moves left to right, as it does from orbit
          spin += (rest - spin) * k; tip -= tip * k * 2;
          lon += spin * dt; lat = Math.max(-75, Math.min(75, lat + tip * dt));
          if (!still) lat += (22 - lat) * dt * .12;
        }
      }
      draw();
      if (visible && (!still || drag || hurry || Math.abs(spin) > .2 || Math.abs(tip) > .2)) go();
    }
    function go() { if (!raf && size) raf = requestAnimationFrame(frame); }
    function wake() { was = performance.now(); go(); }
    function resize() {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      var s = Math.round(box.clientWidth * dpr); if (!s || s === size) return;
      size = cv.width = cv.height = top.width = top.height = s; draw(); go();
    }
    function stopStory() { if (telling) { telling = false; hurry = now.dark > -1 ? 1 : 0; if (!hurry) now = CALM; } }

    el.addEventListener('pointerdown', function (e) {
      if (!size || e.button) return;
      stopStory(); spin = tip = 0; drag = { x: e.clientX, y: e.clientY, t: performance.now() };
      el.setPointerCapture(e.pointerId); el.classList.add('dragging'); wake();
    });
    el.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var t = performance.now(), dt = Math.max(.008, (t - drag.t) / 1000), deg = 57.3 / (box.clientWidth * .4);
      var dx = -(e.clientX - drag.x) * deg, dy = e.pointerType === 'mouse' ? (e.clientY - drag.y) * deg : 0;   // on touch, up and down scrolls the page
      lon += dx; lat = Math.max(-75, Math.min(75, lat + dy));
      spin = spin * .6 + dx / dt * .4; tip = tip * .6 + dy / dt * .4;
      drag = { x: e.clientX, y: e.clientY, t: t };
    });
    var drop = function () { if (!drag) return; if (performance.now() - drag.t > 90) spin = tip = 0; spin = Math.max(-400, Math.min(400, spin)); drag = null; el.classList.remove('dragging'); wake(); };
    el.addEventListener('pointerup', drop); el.addEventListener('pointercancel', drop);
    el.addEventListener('keydown', function (e) {
      var d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!d || !size) return;
      e.preventDefault(); stopStory(); if (still) { lon += d * 12; } else spin = d * 60; wake();
    });

    var s = document.createElement('script'); s.src = BASE + 'earth.js';
    s.onload = function () {
      var img = new Image();
      img.onload = function () {
        if (!setup(img)) { cv.remove(); top.remove(); return; }
        cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); size = 0; el.classList.remove('ready'); });
        cv.addEventListener('webglcontextrestored', function () { if (setup(img)) { resize(); el.classList.add('ready'); } });
        el.tabIndex = 0; el.setAttribute('role', 'group'); el.setAttribute('aria-label', 'Globe of the Earth at night. Left and right arrow keys turn it.');
        if (!still) { now = story(0); lat = now.lat; lon = now.lon; }
        resize(); el.classList.add('ready');
        new ResizeObserver(resize).observe(box);
        new IntersectionObserver(function (es) { visible = es[0].isIntersecting; if (visible) wake(); }).observe(el);
      };
      img.src = window.LL_EARTH;
    };
    document.head.appendChild(s);
    /* for making still.webp and for tests: show second t of the story, or a calm view */
    el._globe = { at: function (t, a, b) { telling = false; still = true; clock = t || 0; now = t == null ? CALM : story(t); lat = a != null ? a : now.lat; lon = b != null ? b : now.lon; draw(); } };
  };
})();
