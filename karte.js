/* Globe with places for a tablet: WebGL draws the sphere, a second canvas the places. It redraws only when something changes.
   Surfaces: Nyx I is the real colour map from our game data; every other body is a stylised noise texture (no maps there).
   Places, radius, rotation and position of the sun come from daten.js (game data). */
const $ = s => document.querySelector(s), RAD = Math.PI / 180
const ARTEN = { landezone: ['Landezone', '#ffe9ad'], aussenposten: ['Außenposten', '#e8c56d'], ort: ['Ort', '#8fc4ff'], gebiet: ['Gebiet', '#ffe9ad'], extraction: ['Förderanlage', '#e8a14d'], science: ['Forschung', '#8fc4ff'], habitation: ['Siedlung', '#63d69b'],
  securitypost: ['Wachposten', '#ff7a70'], surveyance: ['Vermessung', '#b8a5ff'], moisture: ['Wasserfarm', '#6fd3e6'], agriculture: ['Landwirtschaft', '#9bd663'],
  outlaw_supplycache: ['Versteck', '#a8a29e'], cave: ['Höhle', '#a8a29e'], campsite: ['Lagerplatz', '#63d69b'], construction: ['Baustelle', '#c4a5fd'], logistics: ['Logistik', '#c4a5fd'],
  compound: ['Anlage', '#63d69b'], communications: ['Funkstation', '#8fc4ff'] } // names and colours as in lib/planet.ts (ORT_ARTEN, ORT_GRUPPEN)
const art = a => ARTEN[a] || ['Anlage', '#b7c2d9']
/* stylised colours: low, middle, high ground, pole cap (0..1), bands (gas giants), lights (city) */
const F = {
  nyx1: ['#2f2d2b', '#6b6966', '#a9a196', .1],
  stanton1: ['#4a3a22', '#8b6f3f', '#b79a63', .12], stanton1a: ['#6b4a2c', '#a87b4a', '#d1ab77', 0], stanton1b: ['#5b4a1c', '#a08532', '#cdb765', 0], stanton1c: ['#4d4038', '#857064', '#b29f90', 0], stanton1d: ['#54493c', '#8d7e69', '#bdb09a', 0],
  stanton2: ['#b98a6a', '#e0b894', '#f3dcc2', 0, 1], stanton2a: ['#3f4146', '#73767d', '#a6a9af', 0], stanton2b: ['#6d5432', '#a98a58', '#d4bb8c', 0], stanton2c: ['#7f95ab', '#b9c9d8', '#e8f0f6', .5],
  stanton3: ['#3a2c26', '#6a4d3f', '#8f6f5b', 0, 0, 1], stanton3a: ['#5b6b78', '#8fa3b1', '#cfdce4', .35], stanton3b: ['#4a5a55', '#7c908a', '#afc2bb', .1], stanton4: ['#27557d', '#8fb0c9', '#eef4f8', .55], stanton4a: ['#4f6f87', '#97b2c4', '#e6eff5', .5], stanton4b: ['#3f6075', '#7fa0b1', '#d4e2e9', .45], stanton4c: ['#6f8596', '#adbfcc', '#eef3f6', .6],
  pyro1: ['#2e2723', '#5d4c42', '#8e7768', 0], pyro2: ['#6b3f20', '#a8703f', '#d3a673', 0], pyro3: ['#3e4a33', '#76805a', '#c3c7a5', .35], pyro4: ['#4b3328', '#7f5b48', '#b18c74', 0], pyro5: ['#3d5a3c', '#8aa35a', '#d3c77a', 0, 1], pyro5a: ['#6e5a1d', '#ab9137', '#d8c476', 0], pyro5b: ['#2b2626', '#574b49', '#84746f', 0],
  pyro5c: ['#3d4a58', '#6d7d8d', '#a5b4c0', .1], pyro5d: ['#39463c', '#66786a', '#9cae9f', 0], pyro5f: ['#3a1f1c', '#6f3b33', '#a3695b', 0], pyro6: ['#3a4440', '#6c7a6f', '#a3ad98', .2] }
const norm = s => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '').replace('ariel', 'arial')
const alle = DATEN.koerper, nachName = s => s && !s.includes('{{') ? alle.find(k => norm(k.name) === norm(s)) : null
for (const k of alle) k.orte = k.orte.map(([name, a, b, l]) => ({ name, art: a, b, l, v: [Math.cos(b * RAD) * Math.cos(l * RAD), Math.cos(b * RAD) * Math.sin(l * RAD), Math.sin(b * RAD)] }))

/* the live place comes behind the # : browsers never send that part to a server, and a change needs no reload */
let hier = null, hierOrt = null
function standort() { const q = new URLSearchParams(location.hash.slice(1)), o = q.get('ort'); hier = nachName(q.get('koerper')) || null; hierOrt = hier && o ? hier.orte.find(x => norm(x.name) === norm(o)) || null : null }
standort()
let K = hier || alle[0], wahl = hierOrt, lon = 0, lat = 12 * RAD, zoom = 1, B = 0, dpr = Math.min(devicePixelRatio || 1, 2)

/* ── sphere ── */
const gl = $('#gl').getContext('webgl', { antialias: false, alpha: true, premultipliedAlpha: true }), cv = $('#oben'), c = cv.getContext('2d')
let prog, U = {}, nyxTex = {}, nyxAnsicht = 'echt' // Nyx I: one texture per look (ECHT, BIOME, HÖHE), loaded when nyx1.js has arrived
if (gl) {
  const s = (a, q) => { const x = gl.createShader(a); gl.shaderSource(x, q); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(x)); return x }
  prog = gl.createProgram(); gl.attachShader(prog, s(gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'))
  gl.attachShader(prog, s(gl.FRAGMENT_SHADER, `precision highp float;
uniform vec2 g; uniform float r, lo, la, so, saat, pol, gas, stadt, echt; uniform vec3 f1, f2, f3; uniform sampler2D tx;
float h(vec3 p){p=fract(p*.3183099+vec3(.1,.17,.13));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p){float a=.5,s=0.;for(int i=0;i<7;i++){s+=a*n(p);p=p*2.03+vec3(7.1,3.7,5.3);a*=.5;}return s;}
float hoehe(vec3 q){return gas>.5?fb(vec3(q.xy*1.2,q.z*9.)+saat+fb(q*3.+saat)*.9):fb(q*2.6+saat+fb(q*2.+saat*1.7)*1.5);}
void main(){
  vec2 s=(gl_FragCoord.xy-g*.5)/r; float d=dot(s,s), rand=sqrt(d);
  if(d>1.){float gl=exp(-(rand-1.)*14.)*.55;gl_FragColor=vec4(vec3(.35,.6,1.)*gl,gl);return;}
  float z=sqrt(1.-d);
  vec3 v=vec3(s.x,s.y,z); float y=v.y*cos(la)+v.z*sin(la), w=v.z*cos(la)-v.y*sin(la);
  vec3 q=vec3(w*cos(lo)-v.x*sin(lo),w*sin(lo)+v.x*cos(lo),y);
  vec3 col; float bel=0.;
  if(echt>.5){float u=fract(atan(q.y,q.x)/6.2831853+1.);col=texture2D(tx,vec2(u,.5-asin(clamp(q.z,-1.,1.))/3.1415927)).rgb*echt;}
  else{
    float e=.012,a=hoehe(q); vec3 o=normalize(vec3(-q.y,q.x,1e-4)),t=cross(q,o);
    bel=gas>.5?0.:(a-hoehe(normalize(q+(t-o)*e)))*9.;
    float m=smoothstep(.25,.72,a); col=m<.5?mix(f1,f2,m*2.):mix(f2,f3,m*2.-1.);
    col=mix(col,vec3(.9,.94,.97),smoothstep(1.02-pol*.45,1.1-pol*.4,abs(q.z)+(a-.5)*.35)*step(.01,pol));
    col*=1.+clamp(bel,-.45,.45);
  }
  float sonne=q.x*cos(so)+q.y*sin(so), tag=smoothstep(-.16,.22,sonne);
  vec3 nacht=col*vec3(.34,.42,.6);
  if(stadt>.5){float l=smoothstep(.66,.8,n(q*90.))*smoothstep(.4,.6,n(q*9.));nacht+=vec3(1.,.72,.35)*l*.8;}
  col=mix(nacht,col*(.55+.6*max(sonne,0.)+.15),tag);
  col*=.55+.45*z; col+=vec3(.3,.55,1.)*pow(1.-z,3.)*(.25+.5*tag);
  float aa=smoothstep(1.,1.-3./r,rand); gl_FragColor=vec4(col*aa,aa);
}`)); gl.linkProgram(prog); gl.useProgram(prog)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog, 0, 'p'); gl.vertexAttribPointer(gl.getAttribLocation(prog, 'p'), 2, gl.FLOAT, false, 0, 0)
  for (const x of 'g r lo la so saat pol gas stadt echt f1 f2 f3'.split(' ')) U[x] = gl.getUniformLocation(prog, x)
  // the real Nyx I map may arrive later (public page loads nyx1.js async from our test site); until then the stylised one is drawn
  window.nyxBereit = () => {
    // typeof is safe for names that nyx1.js has not declared (yet)
    const quellen = { echt: typeof NYX1 === 'string' && NYX1, biom: typeof NYX1_BIOM === 'string' && NYX1_BIOM, hoehe: typeof NYX1_HOEHE === 'string' && NYX1_HOEHE }
    for (const [k, src] of Object.entries(quellen)) {
      if (typeof src !== 'string' || nyxTex[k]) continue
      const b = new Image(); b.onload = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, b); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); nyxTex[k] = t; rechts(); malen() }; b.src = src
    }
  }
  nyxBereit()
}
const farbe = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255)
/* longitude below the sun, same calculation as lib/tageszeit.ts (clock starts 01.01.2020 UTC; assumption, adjustable there) */
function sonnenLaenge(k) { const std = (Date.now() - Date.UTC(2020, 0, 1)) / 36e5; return Math.atan2(-k.y, -k.x) / RAD - k.start - 360 * (std / k.drehung % 1) }
const mod = w => ((w + 180) % 360 + 360) % 360 - 180

/* ── projection ── */
const radius = () => B * .455 * zoom
function aufSchirm(v) { const [x, y, z] = v, o = -x * Math.sin(lon) + y * Math.cos(lon), w = x * Math.cos(lon) + y * Math.sin(lon), R = radius(); return { x: B / 2 + o * R, y: B / 2 - (z * Math.cos(lat) - w * Math.sin(lat)) * R, t: z * Math.sin(lat) + w * Math.cos(lat) } }
let sichtbar = [], geplant = 0
const malen = () => { geplant ||= requestAnimationFrame(() => { geplant = 0; zeichnen() }) }
function linie(punkte) { c.beginPath(); let an = false; for (const v of punkte) { const s = aufSchirm(v); if (s.t < 0) { an = false; continue } an ? c.lineTo(s.x, s.y) : c.moveTo(s.x, s.y); an = true } c.stroke() }
const kv = (b, l) => [Math.cos(b * RAD) * Math.cos(l * RAD), Math.cos(b * RAD) * Math.sin(l * RAD), Math.sin(b * RAD)]
function zeichnen() {
  if (!B) return
  if (modus === 'system') return systemZeichnen()
  if (gl) {
    const f = F[K.id] || ['#33405a', '#5f7192', '#9fb0cc', 0]
    gl.viewport(0, 0, $('#gl').width, $('#gl').height); gl.uniform2f(U.g, $('#gl').width, $('#gl').height); gl.uniform1f(U.r, radius() * dpr); gl.uniform1f(U.lo, lon); gl.uniform1f(U.la, lat)
    gl.uniform1f(U.so, sonnenLaenge(K) * RAD); gl.uniform1f(U.saat, alle.indexOf(K) * 3.71 + 1.3); gl.uniform1f(U.pol, f[3]); gl.uniform1f(U.gas, f[4] || 0); gl.uniform1f(U.stadt, f[5] || 0); const nt = K.id === 'nyx1' && nyxTex[nyxAnsicht]; if (nt) gl.bindTexture(gl.TEXTURE_2D, nt); gl.uniform1f(U.echt, nt ? (nyxAnsicht === 'echt' ? 1.55 : 1) : 0)
    for (let i = 0; i < 3; i++) gl.uniform3fv(U['f' + (i + 1)], farbe(f[i])); gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, B, B)
  c.strokeStyle = 'rgba(232,197,109,.17)'; c.lineWidth = 1
  for (let b = -60; b <= 60; b += 30) linie(Array.from({ length: 121 }, (_, i) => kv(b, i * 3))); for (let l = 0; l < 360; l += 30) linie(Array.from({ length: 53 }, (_, i) => kv(-78 + i * 3, l)))
  if (zoom < 1.12) { // gold scale ring, only while the whole globe is visible
    c.strokeStyle = '#c9962a'; for (let i = 0; i < 180; i++) { const a = i * 2 * RAD, r1 = B * .475, r2 = r1 + (i % 15 ? 4 : 10); c.globalAlpha = i % 15 ? .5 : 1; c.beginPath(); c.moveTo(B / 2 + Math.cos(a) * r1, B / 2 + Math.sin(a) * r1); c.lineTo(B / 2 + Math.cos(a) * r2, B / 2 + Math.sin(a) * r2); c.stroke() } c.globalAlpha = 1 }
  const an = anflug(wahl); if (an) { // great-circle line from the quantum place to the target
    const n = 40, [p, q] = [an.von.v, wahl.v], w = Math.acos(Math.max(-1, Math.min(1, p.reduce((s, x, i) => s + x * q[i], 0)))) || 1e-9
    c.setLineDash([6, 5]); c.strokeStyle = '#f6d98a'; c.lineWidth = 2.5; linie(Array.from({ length: n + 1 }, (_, i) => { const t = i / n, f1 = Math.sin((1 - t) * w) / Math.sin(w), f2 = Math.sin(t * w) / Math.sin(w); return p.map((x, j) => x * f1 + q[j] * f2) })); c.setLineDash([]) }
  sichtbar = []; const belegt = [], gross = K.orte.length > 200
  const reihe = [...K.orte].sort((a, b) => (b === wahl) - (a === wahl) || (b === hierOrt) - (a === hierOrt) || rang(a) - rang(b))
  for (const o of reihe) {
    if (gross && zoom < 2 && rang(o) > 1 && o !== wahl && o !== hierOrt && o !== an?.von) continue
    const s = aufSchirm(o.v); if (s.t < .04 || s.x < -10 || s.y < -10 || s.x > B + 10 || s.y > B + 10) continue
    sichtbar.push({ o, ...s }); const r = o === wahl ? 7 : rang(o) < 2 ? 5 : 3.6
    c.globalAlpha = Math.min(1, .35 + s.t * 1.6); c.beginPath(); c.arc(s.x, s.y, r, 0, 7); c.fillStyle = art(o.art)[1]; c.fill(); c.lineWidth = 1.5; c.strokeStyle = '#060c19'; c.stroke()
    if (o === wahl) { c.beginPath(); c.arc(s.x, s.y, 13, 0, 7); c.strokeStyle = '#ffe9ad'; c.lineWidth = 2; c.stroke() }
    if (o === hierOrt) { c.beginPath(); c.arc(s.x, s.y, 18, 0, 7); c.strokeStyle = '#63d69b'; c.lineWidth = 2.5; c.stroke() }
    const text = o === hierOrt ? 'DU · ' + o.name : o.name; c.font = `600 ${o === wahl ? 15 : 12.5}px "Titillium Web", Bahnschrift, sans-serif`
    const w = c.measureText(text).width, k = { x: s.x + w + 30 > B ? s.x - w - (o === hierOrt ? 24 : 12) : s.x + (o === hierOrt ? 24 : o === wahl ? 18 : 11), y: s.y + 4.5, w }
    if (o !== wahl && o !== hierOrt && o !== an?.von && (s.t < .25 || belegt.some(q => k.x < q.x + q.w + 4 && k.x + k.w + 4 > q.x && Math.abs(k.y - q.y) < 15))) { c.globalAlpha = 1; continue }
    belegt.push(k); c.lineWidth = 3.5; c.strokeStyle = 'rgba(6,12,25,.85)'; c.strokeText(text, k.x, k.y); c.fillStyle = o === hierOrt ? '#9ff0c4' : '#f7efd9'; c.fillText(text, k.x, k.y); c.globalAlpha = 1
  }
}
const rang = o => ({ landezone: 0, gebiet: 1 })[o.art] ?? 2
/* approach for places you cannot jump to: quantum to the nearest place with a marker, then fly a course.
   Assumption (not in our data): hidden caches, caves, camps, areas and unnamed things have no quantum marker in the star map. Same course maths as kurs() in lib/planet.ts (0 = north, like the HUD compass). */
const OHNE_QT = new Set(['outlaw_supplycache', 'cave', 'campsite', 'game_logic', 'gebiet', 'region'])
// "Liberated …" places (former outlaw sites) are not in the in-game star map either (Tobi 20.12., Liberated Fort Crese)
const anfliegbar = o => !OHNE_QT.has(o.art) && !/^liberated /i.test(o.name)
function kursGrad(a, b) { const f1 = a.b * RAD, f2 = b.b * RAD, dl = (b.l - a.l) * RAD; return Math.round((Math.atan2(Math.sin(dl) * Math.cos(f2), Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl)) / RAD + 360) % 360) }
const bogenKm = (a, b) => Math.acos(Math.max(-1, Math.min(1, a.v.reduce((s, x, i) => s + x * b.v[i], 0)))) * K.radius
// the three nearest starts: if the first one is missing in the game's star map, the next one may be there
let startWahl = false, eigenStart = null // eigenStart = { ziel, von }: a start the player picked because he finds it in the star map
function anflug(o) {
  if (eigenStart && eigenStart.ziel === o) { const v = eigenStart.von; return { von: v, km: bogenKm(v, o), kurs: kursGrad(v, o), weitere: [], eigen: true } }
  if (!o || anfliegbar(o)) return null; const l = K.orte.filter(anfliegbar).map(q => ({ von: q, km: bogenKm(q, o) })).sort((a, b) => a.km - b.km).slice(0, 3).map(x => ({ ...x, kurs: kursGrad(x.von, o) })); return l.length ? { ...l[0], weitere: l.slice(1) } : null }
const kmText = km => km < 10 ? km.toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' km' : Math.round(km).toLocaleString('de-DE') + ' km'

/* ── fingers: one turns, two pinch; a tap picks the nearest place ── */
const finger = new Map(); let weg = 0, abstand = 0
const ku = $('#kugel'), grenz = z => Math.max(.85, Math.min(14, z))
ku.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; ku.setPointerCapture(e.pointerId); finger.set(e.pointerId, [e.clientX, e.clientY]); if (finger.size === 1) weg = 0; else { weg = 99; abstand = spanne() } })
ku.addEventListener('pointermove', e => {
  if (modus === 'system') return systemZiehen(e)
  const a = finger.get(e.pointerId); if (!a) return; const dx = (e.clientX - a[0]) / finger.size, dy = (e.clientY - a[1]) / finger.size; finger.set(e.pointerId, [e.clientX, e.clientY]); weg += Math.abs(dx) + Math.abs(dy)
  lon -= dx / radius() / Math.max(.35, Math.cos(lat)); lat = Math.max(-1.5, Math.min(1.5, lat + dy / radius()))
  if (finger.size === 2) { const n = spanne(); if (abstand) zoom = grenz(zoom * n / abstand); abstand = n }
  malen() })
const ab = e => { if (!finger.delete(e.pointerId)) return; abstand = 0; if (e.type === 'pointerup' && !finger.size && weg < 8) tippen(e) }
ku.addEventListener('pointerup', ab); ku.addEventListener('pointercancel', ab)
ku.addEventListener('wheel', e => { e.preventDefault(); if (modus === 'system') { const r = cv.getBoundingClientRect(); return systemZoom(Math.exp(-e.deltaY * .0015), e.clientX - r.left, e.clientY - r.top) } zoom = grenz(zoom * Math.exp(-e.deltaY * .0015)); malen() }, { passive: false })
function spanne() { const [a, b] = [...finger.values()]; return b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0 }
function tippen(e) { const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; if (modus === 'system') return systemTippen(x, y); const n = sichtbar.map(s => [Math.hypot(s.x - x, s.y - y), s.o]).sort((a, b) => a[0] - b[0])[0]; waehlen(n && n[0] < 26 ? n[1] : null) }
document.querySelectorAll('#zoom button').forEach(b => b.onclick = () => { const z = +b.dataset.z; if (modus === 'system') return z ? systemZoom(z, B / 2, B / 2) : systemZuMir(); if (z) zoom = grenz(zoom * z); else { if (hier && K !== hier) koerper(hier); zoom = 1; if (hierOrt) { waehlen(hierOrt); drehen(hierOrt) } } malen() })
function drehen(o) { const l0 = lon, b0 = lat, dl = mod((o.l * RAD - lon) / RAD) * RAD, db = Math.max(-1.3, Math.min(1.3, o.b * RAD)) - lat, t0 = performance.now(); (function schritt(t) { const f = Math.min(1, (t - t0) / 450), g = f * f * (3 - 2 * f); lon = l0 + dl * g; lat = b0 + db * g; malen(); if (f < 1) requestAnimationFrame(schritt) })(t0) }

/* ── right side ── */
const SYS = { stanton: 'STANTON', pyro: 'PYRO', nyx: 'NYX' }
/* ── search: while the field has text, the list shows hits from all systems instead of the current body ── */
const such = s => norm(s).replace('arial', 'ariel') // norm() turns "ariel" into "arial"; undo it so both spellings match
const suchText = () => such($('#suche input').value)
function treffer() {
  const q = suchText(), hits = []
  for (const k of alle) {
    if (such(k.name).includes(q)) hits.push({ name: k.name, farbe: '#ffe9ad', was: (k.art === 'planet' ? 'Planet' : 'Mond') + ' · ' + SYS[k.system], los: () => { wahl = null; koerper(k); wechseln('kugel') } })
    for (const o of k.orte) if (such(o.name).includes(q)) hits.push({ name: o.name, farbe: art(o.art)[1], was: art(o.art)[0] + ' · ' + k.name, ort: o, los: () => { wahl = o; koerper(k); wechseln('kugel'); drehen(o) } })
  }
  for (const [s, z] of Object.entries(ZIELE)) for (const o of z) if (!alle.some(k => norm(k.name) === norm(o.name)) && such(o.name).includes(q))
    hits.push({ name: o.name, farbe: SART[o.art][1], was: SART[o.art][0] + ' · ' + SYS[s], ort: o, los: () => { K = alle.find(k => k.system === s); wechseln('system'); systemWaehlen(o, true) } })
  // names that start with the text first, then the system you are looking at, then A–Z
  const rang2 = h => (such(h.name).startsWith(q) ? 0 : 2) + (h.was.endsWith(SYS[K.system]) || alle.some(k => k.system === K.system && h.was.endsWith(k.name)) ? 0 : 1)
  hits.sort((a, b) => rang2(a) - rang2(b) || a.name.localeCompare(b.name, 'de', { numeric: true }))
  const zeilen = hits.slice(0, 80).map(h => { const d = document.createElement('div'), i = document.createElement('i'), s = document.createElement('span'), m = document.createElement('em'); i.style.background = h.farbe; s.textContent = h.name; m.textContent = h.was; d.append(i, s, m); d.ort = h.ort; d.onclick = () => { $('#suche input').value = ''; $('#suche').classList.remove('voll'); if (startWahl && h.ort && K.orte.includes(h.ort)) { rechts(); waehlen(h.ort) } else h.los() }; return d })
  $('#liste').replaceChildren(...(zeilen.length ? zeilen : [Object.assign(document.createElement('div'), { textContent: 'Nichts gefunden' })]))
  if (hits.length > 80) $('#liste').append(Object.assign(document.createElement('div'), { textContent: `… und ${hits.length - 80} weitere, bitte genauer suchen` }))
}
function listeSetzen(zeilen) { if (suchText()) treffer(); else $('#liste').replaceChildren(...zeilen) }
$('#suche input').oninput = () => { $('#suche').classList.toggle('voll', !!$('#suche input').value); suchText() ? treffer() : rechts() }
$('#suche button').onclick = () => { $('#suche input').value = ''; $('#suche').classList.remove('voll'); rechts(); $('#suche input').blur() }
function koerper(k) { K = k; if (wahl && !k.orte.includes(wahl)) wahl = null; zoom = 1; const s = wahl || k.orte.find(o => rang(o) === 0); if (s) { lon = s.l * RAD; lat = Math.max(-1, Math.min(1, s.b * RAD)) } rechts() }
function knoepfe(ziel, liste) { ziel.replaceChildren(...liste.map(([text, an, f, k]) => { const b = document.createElement('button'); b.textContent = text; b.className = (an ? 'an ' : '') + (k || ''); b.onclick = f; return b })) }
function rechts() {
  knoepfe($('#system'), Object.entries(SYS).map(([s, n]) => [n, K.system === s, () => { koerper(hier?.system === s ? hier : alle.find(k => k.system === s)); if (modus === 'system') systemAnsicht() }]))
  knoepfe($('#koerper'), alle.filter(k => k.system === K.system).map(k => [k.name, k === K && modus === 'kugel', () => { if (modus === 'system') systemWaehlen(sysZiele().find(z => norm(z.name) === norm(k.name)), true); else koerper(k) }, k.art === 'planet' ? 'p' : '']))
  knoepfe($('#modus'), [['PLANET', modus === 'kugel', () => wechseln('kugel')], ['SYSTEM', modus === 'system', () => wechseln('system')]])
  const ansichten = [['ECHT', 'echt'], ['BIOME', 'biom'], ['HÖHE', 'hoehe']].filter(([, k]) => nyxTex[k])
  knoepfe($('#ansicht'), modus === 'kugel' && K.id === 'nyx1' && ansichten.length > 1 ? ansichten.map(([t, k]) => [t, nyxAnsicht === k, () => { nyxAnsicht = k; rechts(); malen() }]) : [])
  if (modus === 'system') return systemRechts()
  $('#titel b').textContent = K.name; $('#titel span').textContent = `${K.art === 'planet' ? 'Planet' : 'Mond'}\nØ ${Math.round(K.radius * 2).toLocaleString('de-DE')} km\nTag ${K.drehung.toLocaleString('de-DE', { maximumFractionDigits: 1 })} h`
  listeSetzen((K.orte.length ? [...K.orte].sort((a, b) => Math.min(1, rang(a)) - Math.min(1, rang(b)) || a.name.localeCompare(b.name, 'de')).map(o => { const d = document.createElement('div'), i = document.createElement('i'), s = document.createElement('span'), m = document.createElement('em'); i.style.background = art(o.art)[1]; s.textContent = o.name; m.textContent = art(o.art)[0]; d.append(i, s, m); d.ort = o; d.onclick = () => { waehlen(o); drehen(o) }; return d }) : [Object.assign(document.createElement('div'), { textContent: 'Keine Orte in den Spieldaten' })]))
  waehlen(wahl)
}
/* legends for the Nyx I looks; colours as on the portal's planet map */
const LEGENDE = {
  echt: [['Meer', '#1c4a8c']],
  biom: [['Meer', '#25508f'], ['Wald', '#2f6e3f'], ['Wiese', '#7aae56'], ['Trockenwiese', '#a8b660'], ['Buschland', '#ae9f5a'], ['Wüste', '#d9bb70'], ['Hochland', '#98795f'], ['Schnee', '#eef2f6'], ['Kahl', '#b6ac98']],
  hoehe: [['tiefes Meer', '#25559c'], ['Küste', '#8ec3e8'], ['Tiefland', '#4d8a52'], ['2 000 m', '#e2d39a'], ['4 000 m', '#ad7f58'], ['Gipfel', '#ebe8e2']] }
function legende(l) { const d = document.createElement('div'); d.className = 'legende'; for (const [t, f] of l) { const s = document.createElement('span'), i = document.createElement('i'); i.style.background = f; s.append(i, t); d.append(s) } return d }
function waehlen(o) {
  if (startWahl && wahl && o && o !== wahl && K.orte.includes(o)) { eigenStart = { ziel: wahl, von: o }; startWahl = false; o = wahl }
  else if (startWahl && o !== wahl) startWahl = false
  wahl = o; for (const d of $('#liste').children) { d.className = d.ort && d.ort === o ? 'an' : ''; if (d.className) d.scrollIntoView({ block: 'nearest' }) }
  const z = (t, s = 'p') => Object.assign(document.createElement(s), { textContent: t })
  if (!o) { $('#info').replaceChildren(z('Ort antippen', 'b'), z('Ein Finger dreht, zwei Finger zoomen.')); if (K.id === 'nyx1' && LEGENDE[nyxAnsicht]) $('#info').append(legende(LEGENDE[nyxAnsicht])) }
  else {
    const h = mod(o.l - sonnenLaenge(K)), tag = Math.abs(h) < 90, min = Math.round((tag ? 90 - h : ((-90 - h) % 360 + 360) % 360) / 360 * K.drehung * 60)
    const km = hierOrt && K === hier && o !== hierOrt ? Math.acos(Math.max(-1, Math.min(1, o.v.reduce((s, x, i) => s + x * hierOrt.v[i], 0)))) * K.radius : 0
    $('#info').replaceChildren(z(o.name, 'b'), z(`${art(o.art)[0]} · ${K.name}${km ? ` · ${Math.round(km).toLocaleString('de-DE')} km von dir` : o === hierOrt ? ' · hier bist du' : ''}`),
      z(`${tag ? '☀ Tag' : '☾ Nacht'}, ${tag ? 'Sonnenuntergang' : 'Sonnenaufgang'} in etwa ${min >= 60 ? Math.floor(min / 60) + ' h ' : ''}${min % 60} min`))
    const an = anflug(o); if (an) { const p = z(''), g = t => Object.assign(document.createElement('strong'), { textContent: t }); p.className = 'anflug'; p.append('Anflug: Quantum zu ', g(an.von.name), ', dann ', g(`Kurs ${an.kurs}°`), ' für ', g(kmText(an.km))); $('#info').append(p)
      if (an.weitere.length) $('#info').append(Object.assign(z('Oder: ' + an.weitere.map(x => `${x.von.name}, ${x.kurs}°, ${kmText(x.km)}`).join(' · ')), { className: 'oder' })) }
    if (an) {
      const b = document.createElement('button'); b.textContent = startWahl ? 'START ANTIPPEN …' : an?.eigen ? 'VORSCHLAG ZEIGEN' : 'ANDEREN START WÄHLEN'; if (startWahl) b.className = 'an'
      b.onclick = () => { if (an?.eigen) { eigenStart = null; startWahl = false } else startWahl = !startWahl; waehlen(wahl) }
      $('#info').append(b)
      if (startWahl) $('#info').append(Object.assign(z('Tippe den Ort an, den du in der Sternenkarte findest (Kugel, Liste oder Suche).'), { className: 'oder' }))
    }
  }
  malen()
}
/* ── star map: the same area, 2D from above. Positions (km, star = 0) and rings come from the game data (system_orte, asteroiden_ringe). ── */
const SART = { stern: ['Stern', '#ffd76a', 1], planet: ['Planet', '#ffe9ad', 0], mond: ['Mond', '#b7c2d9', 2], station: ['Station', '#63d69b', 1], sprungpunkt: ['Sprungpunkt', '#b8a5ff', 1], lagrange: ['Lagrange-Punkt', '#8fc4ff', 2], asteroiden: ['Asteroiden', '#e8a14d', 3] }
let modus = 'kugel', sx = 0, sy = 0, sm = 1e-6, sysWahl = null, sysPunkte = [] // sx, sy = centre in km, sm = px per km
const ZIELE = Object.fromEntries(Object.entries(DATEN.systeme).map(([s, d]) => [s, d.ziele.map(([name, art, x, y, gruppe]) => ({ name, art, x, y, gruppe }))]))
const sysZiele = () => ZIELE[K.system] || [], mio = km => km >= 1e6 ? (km / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' Mio. km' : Math.round(km).toLocaleString('de-DE') + ' km'
/* where the player is on this map: the body, or a station / Lagrange point the game names ("ARC-L1 Wide Forest Station") */
function sysHier() {
  const o = norm(new URLSearchParams(location.hash.slice(1)).get('ort')), z = sysZiele()
  return (o && z.find(q => ['station', 'lagrange', 'asteroiden'].includes(q.art) && o.startsWith(norm(q.name)))) || (hier?.system === K.system && z.find(q => norm(q.name) === norm(hier.name))) || null
}
const sysPx = o => [B / 2 + (o.x - sx) * sm, B / 2 - (o.y - sy) * sm], sysGanz = () => B * .46 / Math.max(...sysZiele().map(o => Math.hypot(o.x, o.y)))
const sysGrenze = m => Math.max(sysGanz() * .8, Math.min(6e-3, m))
function wechseln(m) { modus = m; $('#gl').style.visibility = m === 'kugel' ? '' : 'hidden'; if (m === 'system') systemAnsicht(); else { const z = sysWahl && alle.find(k => norm(k.name) === norm(sysWahl.name)); if (z && z !== K) koerper(z); else rechts() } malen() }
function systemAnsicht() { sx = sy = 0; sm = sysGanz(); sysWahl = null; rechts() }
function systemZoom(f, x, y) { const n = sysGrenze(sm * f), kx = sx + (x - B / 2) / sm, ky = sy - (y - B / 2) / sm; sm = n; sx = kx - (x - B / 2) / n; sy = ky + (y - B / 2) / n; malen() }
function systemZiehen(e) {
  const a = finger.get(e.pointerId); if (!a) return; const dx = (e.clientX - a[0]) / finger.size, dy = (e.clientY - a[1]) / finger.size
  finger.set(e.pointerId, [e.clientX, e.clientY]); weg += Math.abs(dx) + Math.abs(dy); sx -= dx / sm; sy += dy / sm
  if (finger.size === 2) { const n = spanne(), r = cv.getBoundingClientRect(), [p, q] = [...finger.values()]; if (abstand) systemZoom(n / abstand, (p[0] + q[0]) / 2 - r.left, (p[1] + q[1]) / 2 - r.top); abstand = n }
  malen()
}
function systemTippen(x, y) { const n = sysPunkte.map(p => [Math.hypot(p.x - x, p.y - y) - (3 - SART[p.o.art][2]) * 3, p.o]).sort((a, b) => a[0] - b[0])[0]; systemWaehlen(n && n[0] < 24 ? n[1] : null) }
function systemFahren(x, y, m) { const a = [sx, sy, Math.log(sm)], z = [x, y, Math.log(sysGrenze(m))], t0 = performance.now(); (function schritt(t) { const f = Math.max(0, Math.min(1, (t - t0) / 500)), g = f * f * (3 - 2 * f); sx = a[0] + (z[0] - a[0]) * g; sy = a[1] + (z[1] - a[1]) * g; sm = Math.exp(a[2] + (z[2] - a[2]) * g); malen(); if (f < 1) requestAnimationFrame(schritt) })(t0) }
function systemZuMir() { const h = sysHier(); if (h) { systemWaehlen(h); systemFahren(h.x, h.y, h.art === 'mond' || h.art === 'planet' ? 1.6e-3 : sysGanz() * 6) } else if (hier && hier.system !== K.system) { koerper(hier); systemAnsicht() } else systemFahren(0, 0, 0) }
function systemZeichnen() {
  c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, B, B); const z = sysZiele(), [ox, oy] = sysPx({ x: 0, y: 0 }), du = sysHier()
  let s = 7; c.fillStyle = '#9fb6dd'; for (let i = 0; i < 110; i++) { s = s * 16807 % 2147483647; const x = s % 1000 / 1000 * B; s = s * 16807 % 2147483647; c.globalAlpha = .12 + s % 5 / 14; c.fillRect(x, s % 997 / 997 * B, 1.3, 1.3) } c.globalAlpha = 1
  for (const [n, i, a] of DATEN.systeme[K.system].ringe) { const r = (i + a) / 2 * sm; if (r > B * 14) continue; c.beginPath(); c.arc(ox, oy, r, 0, 7); c.strokeStyle = 'rgba(232,161,77,.28)'; c.lineWidth = Math.max(3, (a - i) * sm); c.stroke(); c.fillStyle = '#c98f4a'; c.font = '600 11px "Titillium Web", Bahnschrift, sans-serif'; c.textAlign = 'center'; c.fillText(n, ox, oy - r - 7); c.textAlign = 'left' }
  for (const o of z) if (o.art === 'planet') { const r = Math.hypot(o.x, o.y) * sm; if (r < B * 14) { c.beginPath(); c.arc(ox, oy, r, 0, 7); c.strokeStyle = 'rgba(143,196,255,.22)'; c.lineWidth = 1; c.stroke() } }
  if (du && sysWahl && du !== sysWahl) { const [x1, y1] = sysPx(du), [x2, y2] = sysPx(sysWahl); c.setLineDash([7, 6]); c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.strokeStyle = '#63d69b'; c.lineWidth = 2; c.stroke(); c.setLineDash([]) }
  sysPunkte = []; const belegt = [], planeten = z.filter(o => o.art === 'planet')
  const reihe = [...z].sort((a, b) => (b === sysWahl) - (a === sysWahl) || (b === du) - (a === du) || SART[a.art][2] - SART[b.art][2])
  for (const o of reihe) {
    const [x, y] = sysPx(o), wichtig = o === sysWahl || o === du, stufe = SART[o.art][2]; if (x < -20 || y < -20 || x > B + 20 || y > B + 20) continue
    // a moon or a station at a planet appears as soon as it is clearly apart from it
    if (!wichtig && o.art !== 'planet' && o.art !== 'stern' && planeten.some(p => { const d = Math.hypot(p.x - o.x, p.y - o.y); return d < 9e5 && d * sm < 16 })) continue
    if (!wichtig && o.art === 'asteroiden' && sm < sysGanz() * 2.2) continue
    sysPunkte.push({ o, x, y }); const f = o.art === 'planet' || o.art === 'mond' ? (F[alle.find(k => norm(k.name) === norm(o.name))?.id] || [0, SART[o.art][1]])[1] : SART[o.art][1], r = { stern: 11, planet: 8, mond: 5 }[o.art] || 4
    c.beginPath(); if (o.art === 'sprungpunkt') { c.arc(x, y, 6, 0, 7); c.strokeStyle = f; c.lineWidth = 2.5; c.stroke() } else if (['stern', 'planet', 'mond'].includes(o.art)) {
      const g = c.createRadialGradient(x - r * .4, y - r * .4, 1, x, y, r); g.addColorStop(0, '#fff'); g.addColorStop(.35, f); g.addColorStop(1, o.art === 'stern' ? '#e8952d' : '#0d1730'); if (o.art === 'stern') { c.shadowColor = '#ffb93a'; c.shadowBlur = 24 } c.arc(x, y, r, 0, 7); c.fillStyle = g; c.fill(); c.shadowBlur = 0; if (o.art !== 'stern') { c.strokeStyle = 'rgba(255,233,173,.6)'; c.lineWidth = 1; c.stroke() }
    } else { c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y); c.closePath(); c.fillStyle = f; c.fill() }
    if (o === sysWahl) { c.beginPath(); c.arc(x, y, 15, 0, 7); c.strokeStyle = '#ffe9ad'; c.lineWidth = 2; c.stroke() } if (o === du) { c.beginPath(); c.arc(x, y, 20, 0, 7); c.strokeStyle = '#63d69b'; c.lineWidth = 2.5; c.stroke() }
    if (!wichtig && stufe > 1 && sm < sysGanz() * 1.6) continue // names of the small ones only after zooming in
    const text = o === du ? 'DU · ' + o.name : o.name; c.font = `600 ${wichtig || o.art === 'planet' ? 14 : 11.5}px "Titillium Web", Bahnschrift, sans-serif`
    const w = c.measureText(text).width, ab = wichtig ? 25 : r + 6, k = { x: x + ab + w > B - 4 ? x - ab - w : x + ab, y: y + 4.5, w }
    if (!wichtig && belegt.some(q => k.x < q.x + q.w + 5 && k.x + k.w + 5 > q.x && Math.abs(k.y - q.y) < 15)) continue
    belegt.push({ ...k, text, schrift: c.font, farbe: o === du ? '#9ff0c4' : o.art === 'planet' ? '#ffe9ad' : '#d8deeb' })
  }
  for (const k of belegt) { c.font = k.schrift; c.lineWidth = 3.5; c.strokeStyle = 'rgba(6,12,25,.9)'; c.strokeText(k.text, k.x, k.y); c.fillStyle = k.farbe; c.fillText(k.text, k.x, k.y) } // names last, so that nothing covers them
}
function systemRechts() {
  $('#titel b').textContent = SYS[K.system]; $('#titel span').textContent = 'Sternenkarte\nvon oben'
  listeSetzen([...sysZiele()].sort((a, b) => Object.keys(SART).indexOf(a.art) - Object.keys(SART).indexOf(b.art) || a.name.localeCompare(b.name, 'de', { numeric: true })).map(o => { const d = document.createElement('div'), i = document.createElement('i'), s = document.createElement('span'), m = document.createElement('em'); i.style.background = SART[o.art][1]; s.textContent = o.name; m.textContent = SART[o.art][0]; d.append(i, s, m); d.ort = o; d.onclick = () => systemWaehlen(o, true); return d }))
  systemWaehlen(sysWahl)
}
function systemWaehlen(o, hin) {
  sysWahl = o || null; const p = t => Object.assign(document.createElement('p'), { textContent: t }), b = t => Object.assign(document.createElement('b'), { textContent: t })
  for (const d of $('#liste').children) { d.className = d.ort === sysWahl ? 'an' : ''; if (d.className) d.scrollIntoView({ block: 'nearest' }) }
  if (!o) $('#info').replaceChildren(b('Ziel antippen'), p('Ein Finger schiebt, zwei Finger zoomen.'))
  else {
    const du = sysHier(), k = alle.find(q => norm(q.name) === norm(o.name)); $('#info').replaceChildren(b(o.name), p(`${SART[o.art][0]}${o.gruppe ? ' · ' + o.gruppe : ''}${o === du ? ' · hier bist du' : ''}`), p(du && o !== du ? `${mio(Math.hypot(o.x - du.x, o.y - du.y))} von dir (Luftlinie)` : o.art === 'stern' ? 'Mitte des Systems' : `${mio(Math.hypot(o.x, o.y))} vom Stern`))
    if (k) { const t = document.createElement('button'); t.textContent = 'PLANET ANSEHEN'; if (k.art === 'mond') t.textContent = 'MOND ANSEHEN'; t.onclick = () => { koerper(k); wechseln('kugel') }; $('#info').append(t) }
    if (hin) systemFahren(o.x, o.y, o.art === 'mond' ? 1.6e-3 : Math.max(sm, sysGanz() * 2.5))
  }
  malen()
}
function groesse() { const alt = B; B = ku.clientWidth; if (modus === 'system') sm = alt ? sm * B / alt : sysGanz() // keep the section when the size changes
  for (const x of [cv, $('#gl')]) x.width = x.height = Math.round(B * dpr); malen() }
new ResizeObserver(groesse).observe(ku); koerper(K); if (/ansicht=system/.test(location.hash)) wechseln('system') // only at the start, e.g. for a page that shows the star map
addEventListener('hashchange', () => { const alt = hier; standort(); if (hier && hier !== alt) { wahl = hierOrt; koerper(hier) } else { if (modus === 'system') systemWaehlen(sysWahl); malen() } })
document.fonts?.ready.then(malen); setInterval(() => { malen() }, 30000)
