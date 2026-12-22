// Kaydırmayla yenilenen 3B daire. Bütün hareketler tek bir sayının (T) fonksiyonu:
// 0-1 giriş, 1-7 altı iş adımı. Böylece ileri de geri de kaydırınca sahne doğru kalır.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const { PI, sin, cos, min, max, floor, abs } = Math;
const kis = (x, a = 0, b = 1) => min(b, max(a, x));
const ara = (t, a, b) => kis((t - a) / (b - a));
const yum = x => x * x * (3 - 2 * x);
const gc = x => (x < .5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const cik = x => 1 - (1 - x) ** 3;
const yay = x => (x <= 0 ? 0 : x >= 1 ? 1 : 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2);
const kar = (a, b, t) => a + (b - a) * t;
let tohum = 7;
const rs = () => { tohum = (tohum * 16807) % 2147483647; return tohum / 2147483647; };
const ra = (a, b) => a + (b - a) * rs();

const W = 8, D = 6, H = 2.8, BX = 1.4;          // daire ölçüleri, banyo duvarının yeri
const PEN = { u0: 1.8, u1: 4.2, v0: .8, v1: 2.2 }; // penceredeki boşluk (sol duvar)

/* ---------- dokular ---------- */
function tuval(n, m, ciz) {
  const c = document.createElement('canvas'); c.width = n; c.height = m;
  ciz(c.getContext('2d'), n, m);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const mermerDoku = () => tuval(1024, 1024, (g, n) => {
  g.fillStyle = '#f3f4f5'; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 46; i++) {
    let x = ra(-100, n), y = ra(-100, n), a = ra(.5, 1.1);
    g.strokeStyle = `rgba(${i % 5 ? '120,128,140' : '165,140,105'},${ra(.08, .42)})`;
    g.lineWidth = ra(.8, i % 7 ? 3 : 9); g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 26; k++) { a += ra(-.45, .45); a = kis(a, .1, 1.5); x += cos(a) * 34; y += sin(a) * 34; g.lineTo(x, y); }
    g.stroke();
  }
});
const ahsapDoku = () => tuval(1024, 1024, (g, n) => {
  g.fillStyle = '#cfa673'; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 1500; i++) {
    const y = ra(0, n), x = ra(-300, n);
    g.strokeStyle = rs() < .6 ? `rgba(112,72,36,${ra(.04, .2)})` : `rgba(255,232,196,${ra(.04, .16)})`;
    g.lineWidth = ra(.6, 3); g.beginPath(); g.moveTo(x, y);
    g.bezierCurveTo(x + 150, y + ra(-5, 5), x + 300, y + ra(-5, 5), x + ra(300, 700), y + ra(-4, 4)); g.stroke();
  }
});
const parkeTasi = () => tuval(512, 512, (g, n) => {
  g.fillStyle = '#8d8f90'; g.fillRect(0, 0, n, n);
  for (let r = 0; r < 8; r++) for (let c = -1; c < 4; c++) {
    const k = 168 + ra(-14, 14) | 0; g.fillStyle = `rgb(${k},${k},${k - 4})`;
    g.fillRect(c * 128 + (r % 2) * 64 + 3, r * 64 + 3, 122, 58);
  }
});

/* ---------- malzeme yardımcıları ---------- */
const havuz = {};   // aynı görünümlü malzemeler paylaşılır, parçalar birleştirilebilir
const mal = (renk, o = {}) => {
  const yeni = () => new THREE.MeshStandardMaterial({ color: renk, roughness: .75, metalness: 0, ...o });
  return o.map || o.ozel ? (delete o.ozel, yeni()) : havuz[JSON.stringify([renk, o])] ||= yeni();
};
// Bir grubun içindeki ağları malzemeye göre tek ağda toplar (telefon için az çizim çağrısı).
function birlestir(g) {
  g.updateWorldMatrix(true, true);
  const ters = g.matrixWorld.clone().invert(), k = new Map();
  g.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh) return;
    const a = o.material.uuid + o.castShadow + o.receiveShadow, q = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const n in q.attributes) if (!['position', 'normal', 'uv'].includes(n)) q.deleteAttribute(n);
    q.applyMatrix4(ters.clone().multiply(o.matrixWorld));
    k.has(a) ? k.get(a).l.push(q) : k.set(a, { o, l: [q] });
  });
  g.clear();
  k.forEach(({ o, l }) => { const m = golge(new THREE.Mesh(mergeGeometries(l), o.material), o.castShadow, o.receiveShadow); g.add(m); });
  return g;
}
const golge = (m, at = true, al = true) => { m.castShadow = at; m.receiveShadow = al; return m; };
const kutu = (w, h, d, m, r = 0, x = 0, y = 0, z = 0) => {
  const g = r ? new RoundedBoxGeometry(w, h, d, 3, r) : new THREE.BoxGeometry(w, h, d);
  const o = golge(new THREE.Mesh(g, m)); o.position.set(x, y, z); return o;
};
const boru = (r1, r2, h, m, x = 0, y = 0, z = 0, n = 24) => {
  const o = golge(new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, n), m)); o.position.set(x, y, z); return o;
};
const grup = (...c) => { const g = new THREE.Group(); g.add(...c); return g; };

// Her parçaya dokunun başka bir yerini gösterir; seramik ve parke tekrar etmez.
function parcaDoku(mat, su, sv) {
  mat.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aOff;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n vMapUv = uv*vec2(${su.toFixed(3)},${sv.toFixed(3)})+aOff;`);
  };
  return mat;
}

/* ---------- uçan parçalar: yığından yerine ya da yerinden konteynere ---------- */
const _p = V(), _s = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4();
class Akis {
  constructor(geo, mat, parcalar, dokulu) {
    this.n = parcalar; this.son = '';
    this.mesh = golge(new THREE.InstancedMesh(geo, mat, parcalar.length));
    this.mesh.frustumCulled = false;
    const c = new THREE.Color();
    parcalar.forEach((p, i) => { this.mesh.setColorAt(i, c.set(p.renk || '#fff')); });
    if (dokulu) {
      const a = new Float32Array(parcalar.length * 2).map(() => rs());
      geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(a, 2));
    }
  }
  guncelle(t, gir = 1, kalk = 0) {
    t = kis(t, -.01, 1.01); const im = t.toFixed(4) + gir.toFixed(3) + kalk.toFixed(3);
    if (im === this.son) return; this.son = im;
    this.mesh.visible = gir > .001;
    if (!this.mesh.visible) return;
    this.n.forEach((o, i) => {
      const h = ara(t, o.t0, o.t1), k = o.balistik ? h : gc(h);
      _p.lerpVectors(o.a, o.b, k); _p.y += 4 * h * (1 - h) * o.yay + kalk;
      _q.slerpQuaternions(o.qa, o.qb, o.balistik ? h : cik(h));
      if (o.eksen) _q.multiply(_q2.setFromAxisAngle(o.eksen, h * o.tur));
      _s.lerpVectors(o.sa, o.sb, k).multiplyScalar(gir);
      if (o.b === o.a) _p.y += 0;
      this.mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/* ---------- duvar yüzeyi: eski sıva, yeni sıva, boya tek gölgelendiricide ---------- */
const SIRA = 3;
function yuzey(L, { boya, boyaL = L, sutun = 7, bosluk } = {}) {
  const u = {
    uE: { value: 0 }, uS: { value: 0 }, uB: { value: 0 }, uL: { value: L }, uBL: { value: boyaL }, uC: { value: sutun },
    uRenk: { value: new THREE.Color(boya || '#f3efe7') },
    uBos: { value: bosluk ? new THREE.Vector4(bosluk.u0, bosluk.u1, bosluk.v0, bosluk.v1) : new THREE.Vector4(-9, -9, -9, -9) },
    uKay: { value: rs() * 20 },
  };
  const m = mal('#fff', { roughness: .92, ozel: 1 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vW; uniform float uL;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n vW = uv*vec2(uL,${H.toFixed(2)});`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vW; uniform float uE,uS,uB,uL,uBL,uC,uKay; uniform vec3 uRenk; uniform vec4 uBos;
      float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
      float gn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
      float fb(vec2 p){return gn(p)*.55+gn(p*2.1+7.)*.28+gn(p*4.7+3.)*.17;}`)
      .replace('#include <color_fragment>', `
      if(vW.x>uBos.x&&vW.x<uBos.y&&vW.y>uBos.z&&vW.y<uBos.w) discard;
      float n=fb(vW*1.25+uKay), ince=fb(vW*9.);
      float esik=mix(.47,1.05,uE);
      float eski=step(esik,n+.02*ince);
      float r=floor((${H.toFixed(2)}-vW.y)/${H.toFixed(2)}*${SIRA}.*.999), x=vW.x/uL;
      float fS=(r+(mod(r,2.)<.5?x:1.-x))/${SIRA}.;
      float yeni=step(fS+(ince-.5)*.03,uS*1.04-.02);
      if(eski+yeni<.5) discard;
      vec3 c=mix(vec3(.50,.45,.34),vec3(.66,.61,.49),ince)*mix(.55,1.,smoothstep(esik,esik+.05,n));
      c*=mix(1.,.72,smoothstep(.5,.62,fb(vW*vec2(3.,.7)+4.)));
      if(yeni>.5){
        float kuru=smoothstep(0.,.45,uS-fS);
        c=mix(vec3(.30,.28,.255),vec3(.66,.64,.60),kuru)*(.95+.1*ince);
        float s=floor(vW.x/uBL*uC), y=vW.y/${H.toFixed(2)};
        float fB=(s+(mod(s,2.)<.5?1.-y:y))/uC;
        if(vW.x<uBL&&fB+(ince-.5)*.012<uB*1.03-.015){
          float yas=1.-smoothstep(0.,.3,uB-fB);
          c=uRenk*(1.-.22*yas);
        }
      }
      diffuseColor.rgb=c;`);
  };
  const mesh = golge(new THREE.Mesh(new THREE.PlaneGeometry(L, H), m), false, true);
  mesh.position.set(L / 2, H / 2, .012);
  const g = grup(mesh); g.u = u; g.L = L; g.boyaL = boyaL; g.sutun = sutun;
  return g;
}
const malaYeri = (g, p, o) => {
  const k = kis(p, 0, .999) * SIRA, r = floor(k), f = k - r;
  o.set((r % 2 ? 1 - f : f) * g.L, H - (r + .5) * H / SIRA, .06); return r % 2 ? -1 : 1;
};
const ruloYeri = (g, p, o) => {
  const k = kis(p, 0, .999) * g.sutun, c = floor(k), f = k - c;
  o.set((c + .5) * g.boyaL / g.sutun, (c % 2 ? f : 1 - f) * H, .09);
};

/* ================================================================== */
export function sahneKur(canvas, { hafif = false } = {}) {
  const R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap;
  R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.02;
  const S = new THREE.Scene(), kam = new THREE.PerspectiveCamera(26, 1, 1, 90);
  const pm = new THREE.PMREMGenerator(R);
  S.environment = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose();

  /* gökyüzü + güneş */
  const gok = {
    ust: { value: V() }, alt: { value: V() }, gR: { value: V() }, gP: { value: new THREE.Vector2() },
    gB: { value: .2 }, yil: { value: 0 }, en: { value: 1 }, hale: { value: 1 },
  };
  const gokM = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: gok, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,1.,1.);}',
    fragmentShader: `varying vec2 v;uniform vec3 ust,alt,gR;uniform vec2 gP;uniform float gB,yil,en,hale;
      float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
      void main(){float yk=smoothstep(.02,.95,v.y);vec3 c=mix(alt,ust,yk);c=mix(c,vec3(1.,.97,.94),(1.-yil)*.34*(1.-abs(2.*yk-1.)));
        vec2 q=vec2(v.x*en,v.y),g=vec2(gP.x*en,gP.y);float d=length(q-g);
        c=mix(c,mix(gR,vec3(1.),.62),hale*.55*exp(-max(0.,d-gB)*4.2));
        c=mix(c,gR,smoothstep(gB+.0018,gB-.0018,d));
        vec2 k=q*46.,i=floor(k);float s=h(i);vec2 o=vec2(h(i+3.),h(i+9.))*.6+.2;
        c+=yil*step(.9,s)*smoothstep(.075,.0,length(fract(k)-o))*(.35+.65*h(i+5.))*smoothstep(.25,.6,v.y);
        c+=(h(gl_FragCoord.xy*.71)-.5)/200.;gl_FragColor=vec4(c,1.);}`,
  }));
  gokM.renderOrder = -1000; gokM.frustumCulled = false; S.add(gokM);

  /* ışık */
  const gun = new THREE.DirectionalLight('#fff', 3); gun.castShadow = true;
  gun.shadow.mapSize.setScalar(hafif ? 1536 : 2560); gun.shadow.bias = -.0004; gun.shadow.normalBias = .025; gun.shadow.radius = 3;
  Object.assign(gun.shadow.camera, { left: -9, right: 9, top: 8, bottom: -8, near: 2, far: 40 });
  const yarim = new THREE.HemisphereLight('#cfe6ff', '#c9a87c', 1);
  S.add(gun, gun.target, yarim);

  /* ortak malzemeler */
  const M = {
    alci: mal('#fbfaf7', { roughness: .85 }), beton: mal('#a9a8a4', { roughness: .95 }), harc: mal('#9c8f83', { roughness: 1 }),
    beyaz: mal('#ffffff', { roughness: .35 }), siyah: mal('#1b1d22', { roughness: .5 }), krom: mal('#eef2f5', { roughness: .3, metalness: .55 }),
    kirmizi: mal('#e0421f', { roughness: .42 }), sari: mal('#ffbe0b', { roughness: .5 }), celik: mal('#b9bec4', { roughness: .32, metalness: .9 }),
    ahsap: mal('#a9713c', { roughness: .6 }), koyuAhsap: mal('#6d4526', { roughness: .6 }), cam: new THREE.MeshStandardMaterial({ color: '#cfeaf5', transparent: true, opacity: .34, roughness: .05, metalness: .1, depthWrite: false }),
    kumas: mal('#f6b01a', { roughness: .95 }), hali: mal('#efe7da', { roughness: 1 }), yaprak: mal('#4e8b4a', { roughness: .8 }), cim: mal('#86b257', { roughness: 1 }),
    lamba: mal('#fff3d6', { emissive: '#ffc46b', emissiveIntensity: 0, roughness: .5, ozel: 1 }),
  };

  /* zemin, bahçe */
  const ada = new THREE.Shape(), aw = 6.3, ad = 5.6, ar = 1.3;
  ada.moveTo(-aw + ar, -ad); ada.lineTo(aw - ar, -ad); ada.quadraticCurveTo(aw, -ad, aw, -ad + ar); ada.lineTo(aw, ad - ar);
  ada.quadraticCurveTo(aw, ad, aw - ar, ad); ada.lineTo(-aw + ar, ad); ada.quadraticCurveTo(-aw, ad, -aw, ad - ar); ada.lineTo(-aw, -ad + ar); ada.quadraticCurveTo(-aw, -ad, -aw + ar, -ad);
  const adaG = (h, b) => { const g = new THREE.ExtrudeGeometry(ada, { depth: h, bevelSize: b, bevelThickness: b, bevelSegments: 4, curveSegments: 16 }); g.rotateX(PI / 2); return g; };
  const cim = golge(new THREE.Mesh(adaG(.12, .08), M.cim)); cim.position.set(0, -.36, .9);
  const toprak = golge(new THREE.Mesh(adaG(.5, .1), mal('#8a5f3f', { roughness: 1 }))); toprak.position.set(0, -.62, .9); toprak.scale.set(.985, 1, .985);
  const pt = parkeTasi(); pt.repeat.set(3.6, 1.35);
  const avlu = kutu(8.4, .1, 2.7, mal('#fff', { map: pt, roughness: .95 }), 0, 0, -.27, 4.55);
  const doseme = kutu(W + .2, .3, D + .2, M.beton, 0, -.1, -.151, -.1);
  const sabit = grup(cim, toprak, avlu, doseme); S.add(sabit);
  const agac = grup(boru(.09, .14, 1.5, M.koyuAhsap, 0, .5, 0, 10));
  [[0, 1.9, 0, .85], [.5, 1.5, .25, .55], [-.5, 1.6, .1, .6], [.1, 2.5, -.1, .55]].forEach(([x, y, z, r]) => { const y1 = golge(new THREE.Mesh(new THREE.IcosahedronGeometry(r, 3), M.yaprak)); y1.position.set(x, y, z); agac.add(y1); });
  agac.position.set(-5.35, -.3, -2.9); S.add(agac);
  [[-5.4, 2.9, .42], [-5.0, 3.4, .3], [5.2, -2.6, .5], [5.5, -1.9, .34], [5.3, 2.0, .36]].forEach(([x, z, r]) => { const c = golge(new THREE.Mesh(new THREE.IcosahedronGeometry(r, 2), M.yaprak)); c.position.set(x, -.28 + r * .5, z); c.scale.y = .8; sabit.add(c); });

  /* tuğla duvarlar */
  const TB = .4, TH = .2;
  const sira = (bas, son, r, bosluklar = []) => {        // bir sıradaki tuğlalar, boşluklar kesilerek
    const cikti = [];
    for (let a = bas - (r % 2 ? TB / 2 : 0); a < son - .01; a += TB) {
      let pc = [[max(a, bas), min(a + TB, son)]];
      bosluklar.forEach(([b0, b1]) => { pc = pc.flatMap(([p, q]) => [[p, min(q, b0)], [max(p, b1), q]].filter(([m, n]) => n - m > .03)); });
      cikti.push(...pc);
    }
    return cikti;
  };
  const tugla = [], tRenk = () => new THREE.Color().setHSL(ra(.035, .055), ra(.5, .62), ra(.42, .54));
  for (let r = 0; r < 14; r++) {
    const y = r * TH + TH / 2;
    sira(-W / 2 - .2, W / 2, r).forEach(([a, b]) => tugla.push([(a + b) / 2, y, -D / 2 - .1, b - a - .018, TH - .018, .2, 0]));
    const p = y > PEN.v0 && y < PEN.v1 ? [[3 - PEN.u1, 3 - PEN.u0]] : [];
    sira(-D / 2, D / 2, r, p).forEach(([a, b]) => tugla.push([-W / 2 - .1, y, (a + b) / 2, b - a - .018, TH - .018, .2, 1]));
    sira(-D / 2, 0, r).forEach(([a, b]) => tugla.push([BX, y, (a + b) / 2, b - a - .018, TH - .018, .15, 1]));
  }
  const tg = golge(new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mal('#fff', { roughness: .95 }), tugla.length));
  const e90 = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), PI / 2), e0 = new THREE.Quaternion();
  tugla.forEach(([x, y, z, l, h, d, e], i) => { tg.setMatrixAt(i, _m.compose(V(x, y, z), e ? e90 : e0, V(l, h, d))); tg.setColorAt(i, tRenk()); });
  S.add(tg);
  const h2 = (a, b) => 3 - (a + b) / 2;
  sabit.add(kutu(W + .16, H - .02, .15, M.harc, 0, -.1, H / 2 - .01, -D / 2 - .1), kutu(.11, H - .02, 2.97, M.harc, 0, BX, H / 2 - .01, -1.5),
    kutu(.15, PEN.v0, D, M.harc, 0, -W / 2 - .1, PEN.v0 / 2, 0), kutu(.15, H - PEN.v1 - .02, D, M.harc, 0, -W / 2 - .1, (H + PEN.v1) / 2 - .01, 0),
    kutu(.15, H - .02, PEN.u0, M.harc, 0, -W / 2 - .1, H / 2 - .01, h2(0, PEN.u0)), kutu(.15, H - .02, D - PEN.u1, M.harc, 0, -W / 2 - .1, H / 2 - .01, h2(PEN.u1, D)));

  /* pencere */
  const pw = PEN.u1 - PEN.u0, ph = PEN.v1 - PEN.v0, pen = new THREE.Group();
  pen.add(kutu(.14, .07, pw, M.beyaz, 0, 0, .035), kutu(.14, .07, pw, M.beyaz, 0, 0, ph - .035), kutu(.14, ph, .07, M.beyaz, 0, 0, ph / 2, -pw / 2 + .035), kutu(.14, ph, .07, M.beyaz, 0, 0, ph / 2, pw / 2 - .035), kutu(.1, ph, .07, M.beyaz, 0, 0, ph / 2, 0));
  const pcam = new THREE.Mesh(new THREE.BoxGeometry(.02, ph, pw), M.cam); pcam.position.y = ph / 2; pen.add(pcam, kutu(.36, .05, pw + .2, M.beyaz, 0, .06, -.02));
  pen.position.set(-W / 2 - .1, PEN.v0, 3 - (PEN.u0 + PEN.u1) / 2); S.add(pen);

  /* sıva yüzeyleri */
  const dArka = yuzey(W, { boya: '#1f6472', boyaL: W / 2 + BX, sutun: 8 }); dArka.position.set(-W / 2, 0, -D / 2);
  const dSol = yuzey(D, { boya: '#f1ebdf', bosluk: PEN, sutun: 8 }); dSol.position.set(-W / 2, 0, D / 2); dSol.rotation.y = PI / 2;
  const dBan = yuzey(D / 2, { boya: '#f1ebdf', sutun: 4 }); dBan.position.set(BX - .075, 0, -D / 2); dBan.rotation.y = -PI / 2;
  const uc = kutu(.19, H, .03, M.alci, 0, BX, H / 2, .012); uc.geometry.translate(0, 0, 0);
  S.add(dArka, dSol, dBan, uc);

  /* 1. KIRIM: eski bölme duvarı + eski karolar konteynere */
  const KX = 1.5, KZ = 4.65, kont = new THREE.Group();
  const kw = 3, kd = 1.5, kh = .95, sar = mal('#f4a900', { roughness: .55 });
  kont.add(kutu(kw, .08, kd, sar, 0, 0, .1), kutu(kw, kh, .07, sar, 0, 0, .1 + kh / 2, kd / 2), kutu(kw, kh, .07, sar, 0, 0, .1 + kh / 2, -kd / 2), kutu(.07, kh, kd, sar, 0, kw / 2, .1 + kh / 2), kutu(.07, kh, kd, sar, 0, -kw / 2, .1 + kh / 2),
    kutu(kw + .16, .1, .14, sar, .03, 0, .1 + kh, kd / 2), kutu(kw + .16, .1, .14, sar, .03, 0, .1 + kh, -kd / 2));
  for (let i = -2; i <= 2; i++) kont.add(kutu(.09, kh, .12, sar, 0, i * .62, .1 + kh / 2, kd / 2 + .03));
  S.add(kont);
  const kIc = (i, n) => V(KX + ra(-1.25, 1.25), -.05 + ra(0, .12) + .85 * i / n, KZ + ra(-.5, .5));
  const rq = () => new THREE.Quaternion().setFromEuler(new THREE.Euler(ra(-.6, .6), ra(-3, 3), ra(-.6, .6)));
  const moloz = [], OX = -1.1;
  for (let r = 13; r >= 0; r--) sira(-D / 2, .5, r).forEach(([a, b]) => {
    const z = (a + b) / 2, sr = (13 - r) / 14, t0 = .06 + sr * .42 + (1 - (z + 3) / 3.5) * .1 + ra(0, .03);
    moloz.push({ a: V(OX, r * TH + TH / 2, z), qa: e90, sa: V(b - a - .015, TH - .015, .16), t0, t1: t0 + ra(.14, .2), yay: ra(.9, 1.8), balistik: 1, eksen: V(ra(-1, 1), ra(-1, 1), ra(-1, 1)).normalize(), tur: ra(4, 9),
      renk: rs() < .13 ? tRenk() : new THREE.Color(r < 7 ? '#7fa38c' : '#d9cfb6').offsetHSL(0, 0, ra(-.04, .03)) });
  });
  for (let i = 0; i < 10; i++) for (let j = 0; j < 8; j++) {
    const x = -3.6 + i * .8, z = -2.625 + j * .75; if (rs() < .1) continue; if (abs(x - BX) < .3 && z < 0) continue;
    const t0 = .46 + (i / 10) * .16 + (j / 8) * .12 + ra(0, .04), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(ra(-.025, .025), 0, ra(-.025, .025)));
    moloz.push({ a: V(x, .018 + ra(0, .015), z), qa: q, sa: V(.76, .035, .71), t0, t1: t0 + ra(.14, .2), yay: ra(1.2, 2), balistik: 1, eksen: V(ra(-1, 1), ra(-1, 1), ra(-1, 1)).normalize(), tur: ra(4, 8), renk: new THREE.Color((i + j) % 2 ? '#a8896a' : '#c7b38f').offsetHSL(0, 0, ra(-.06, .03)) });
  }
  [...moloz].sort((x, y) => x.t1 - y.t1).forEach((o, i, d) => { o.b = kIc(i, d.length); o.qb = rq(); o.sb = o.sa.clone().multiplyScalar(.62); });
  const aMoloz = new Akis(new THREE.BoxGeometry(1, 1, 1), mal('#fff', { roughness: .95 }), moloz); S.add(aMoloz.mesh);

  // kırıcı: logodaki ustanın omzundaki alet
  const kir = grup(kutu(.62, .3, .28, M.kirmizi, .06, .1, 0, 0), kutu(.26, .34, .24, M.siyah, .05, .46, -.02, 0), kutu(.14, .5, .16, M.siyah, .05, .42, -.34, 0), boru(.1, .13, .3, M.siyah, -.33), boru(.035, .02, .62, M.celik, -.75), kutu(.12, .34, .1, M.siyah, .04, -.18, -.3, 0));
  [kir.children[3], kir.children[4]].forEach(c => { c.rotation.z = PI / 2; }); kir.children[4].rotation.z = -PI / 2; kir.scale.setScalar(1.35); S.add(kir);

  // toz
  const tozN = 46, tozV = Array.from({ length: tozN }, () => ({ x: ra(-.9, .9), z: ra(-3, .6), y: ra(.1, 2.4), t: ra(.05, .75), r: ra(.5, 1.15), dx: ra(-.8, .8) }));
  const tozDoku = tuval(64, 64, g => { const d = g.createRadialGradient(32, 32, 0, 32, 32, 32); d.addColorStop(0, 'rgba(255,255,255,.85)'); d.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = d; g.fillRect(0, 0, 64, 64); });
  const toz = new THREE.Group(); tozV.forEach(o => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tozDoku, color: '#e6d9c6', transparent: true, depthWrite: false, opacity: 0 })); s.o = o; toz.add(s); }); S.add(toz);

  /* 2. SIVA & BOYA aletleri, merdiven, kova */
  const mala = grup(kutu(.62, .02, .26, M.celik, 0), kutu(.05, .1, .05, M.celik, 0, 0, .06), boru(.035, .04, .34, M.ahsap, 0, .13)); mala.children[2].rotation.z = PI / 2;
  const malaT = grup(mala); mala.rotation.x = PI / 2; mala.scale.setScalar(1.5);
  const ruloB = boru(.09, .09, .55, mal('#1f6472', { roughness: .95 })); ruloB.rotation.z = PI / 2;
  const rulo = grup(ruloB, kutu(.03, .03, .22, M.celik, 0, .32, 0, .1), kutu(.34, .03, .03, M.celik, 0, .16, 0, .2), boru(.012, .012, .3, M.celik, 0, -.14, .2), boru(.035, .04, 1.1, M.sari, 0, -.8, .2)); rulo.scale.setScalar(1.15);
  S.add(malaT, rulo);
  const merd = new THREE.Group(), aluM = mal('#c9ced3', { roughness: .4, metalness: .6 });
  [[-1, 1], [1, 1], [-1, -1], [1, -1]].forEach(([a, b]) => { const c = kutu(.05, 1.75, .05, b > 0 ? aluM : M.kirmizi, 0, a * .27, .84, b * .26); c.rotation.x = -b * .3; merd.add(c); });
  for (let i = 1; i < 6; i++) merd.add(kutu(.54, .035, .12, aluM, 0, 0, i * .28, .52 - i * .088)); merd.add(kutu(.6, .05, .26, M.kirmizi, .01, 0, 1.69, 0));
  merd.position.set(-3.1, 0, -1.4); merd.rotation.y = .5;
  const kova = grup(boru(.2, .15, .34, mal('#f7f7f5'), 0, .17), boru(.175, .175, .02, mal('#cbc7bf'), 0, .33)); kova.position.set(-2.2, 0, -.9);
  const kova2 = grup(boru(.2, .15, .34, mal('#f7f7f5'), 0, .17), boru(.175, .175, .02, mal('#1f6472'), 0, .33)); kova2.position.set(-1.7, 0, -1.25);
  S.add(merd, kova, kova2);

  /* 3. ALÇI: kartonpiyer, duvar çıtaları, göbek */
  const pr = new THREE.Shape(); pr.moveTo(0, 0); pr.lineTo(.03, 0); pr.lineTo(.045, .04); pr.quadraticCurveTo(.06, .15, .17, .17); pr.lineTo(.2, .185); pr.lineTo(.2, .23); pr.lineTo(0, .23); pr.lineTo(0, 0);
  const korn = L => { const g = new THREE.ExtrudeGeometry(pr, { depth: L, bevelEnabled: false, curveSegments: 8 }); return golge(new THREE.Mesh(g, M.alci)); };
  const k1 = korn(W / 2 + BX - .075), k2 = korn(D), k3 = korn(D / 2);
  k1.rotation.y = PI / 2; k1.scale.x = 1; const k1g = grup(k1);  // profil x→-z, uzunluk z→+x
  k1.scale.x = -1; k1.material = M.alci.clone(); k1.material.side = THREE.DoubleSide; k1g.position.set(-W / 2, H - .23, -D / 2 + .01);
  const k2g = grup(k2); k2.material = k1.material; k2g.position.set(-W / 2 + .01, H - .23, -D / 2);
  const k3g = grup(k3); k3.scale.x = -1; k3.material = k1.material; k3g.position.set(BX - .085, H - .23, -D / 2);
  S.add(k1g, k2g, k3g);
  const citalar = [];
  const cerceve = (g, u, v, w, h, sr) => {
    [[u, v + h, w, 0], [u + w, v + h, h, 1], [u + w, v, w, 2], [u, v, h, 3]].forEach(([x, y, l, k]) => {
      const m = kutu(l + .05, .05, .035, M.alci); m.geometry.translate(l / 2, 0, 0);
      const c = grup(m); c.position.set(x, y, .03); c.rotation.z = -k * PI / 2; g.add(c); citalar.push({ c, t: sr + k * .06 });
    });
  };
  const cw = 1.46; for (let i = 0; i < 3; i++) cerceve(dArka, .28 + i * (cw + .23), .42, cw, 1.9, .3 + i * .09);
  cerceve(dBan, .35, .42, 2.3, 1.9, .5); cerceve(dSol, .3, .42, 1.2, 1.9, .54); cerceve(dSol, 4.5, .42, 1.2, 1.9, .5);
  const GX = -1.35, GZ = -.35, lat = (p, n = 56) => golge(new THREE.Mesh(new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), n), k1.material));
  const gobek = [lat([[.62, 0], [.66, -.05], [.74, -.07], [.82, -.05], [.88, 0], [.88, .05], [.62, .05], [.62, 0]]), lat([[.3, 0], [.36, -.07], [.46, -.05], [.52, -.02], [.6, 0], [.6, .05], [.3, .05], [.3, 0]]), lat([[0, -.12], [.08, -.11], [.16, -.06], [.27, -.04], [.28, 0], [.28, .05], [0, .05]])];
  const boncuk = new THREE.Group();
  for (let i = 0; i < 16; i++) { const a = i / 16 * PI * 2, y = golge(new THREE.Mesh(new THREE.SphereGeometry(.06, 10, 8), M.alci)); y.scale.set(1.5, .6, .8); y.position.set(cos(a) * .45, -.055, sin(a) * .45); y.rotation.y = -a; boncuk.add(y); }
  boncuk.add(gobek[1]); gobek[1] = birlestir(boncuk);
  gobek.forEach(g => { g.position.set(GX, H, GZ); S.add(g); });
  const sark = grup(boru(.012, .012, .62, M.siyah, 0, -.35, 0, 8), golge(new THREE.Mesh(new THREE.SphereGeometry(.21, 32, 24), M.lamba), false, false), boru(.06, .09, .1, M.krom, 0, -.63)); sark.children[1].position.y = -.86;
  sark.position.set(GX, H, GZ); S.add(sark);

  /* 4. FAYANS */
  const F = .5, bas = BX + .08, flat = e0, qArka = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), PI / 2), qYan = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -PI / 2);
  const fy = [], bir = V(1, 1, 1), fx = (W / 2 - bas) / 5;
  for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) fy.push({ b: V(bas + (c + .5) * fx, (r + .5) * F + .03, -D / 2 + .03), qb: qArka, s: .1 + r * .07 + c * .012, sb: V(fx / F, 1, 1), renk: c === 1 ? '#3a3a40' : '#fff' });
  for (let r = 0; r < 5; r++) for (let c = 0; c < 6; c++) fy.push({ b: V(bas + .01, (r + .5) * F + .03, -D / 2 + .05 + (c + .5) * F * .985), qb: qYan, s: .14 + r * .07 + c * .012 });
  for (let r = 0; r < 6; r++) for (let c = 0; c < 5; c++) fy.push({ b: V(bas + (c + .5) * fx, .016, -D / 2 + (r + .5) * F), qb: flat, s: .5 + r * .025 + c * .012, sb: V(fx / F, 1, 1) });
  fy.sort((a, b) => a.s - b.s).forEach((o, i, d) => {
    const kat = floor((d.length - 1 - i) / 2);
    Object.assign(o, { a: V(2.6 + (i % 2) * .62, -.1 + kat * .034, 4.35), qa: flat, sa: bir, sb: o.sb || bir, t0: o.s, t1: o.s + .17, yay: 1.1 });
  });
  const mer = mermerDoku();
  const aFay = new Akis(new THREE.BoxGeometry(F - .008, .032, F - .008), parcaDoku(mal('#fff', { map: mer, roughness: .16 }), .24, .24), fy, true); S.add(aFay.mesh);
  const palet = (x, z, w, d) => { const g = new THREE.Group(); for (let i = 0; i < 4; i++) g.add(kutu(w, .03, d / 5, M.ahsap, 0, 0, .085, -d / 2 + d / 8 + i * d / 4)); for (let i = -1; i <= 1; i++) g.add(kutu(.08, .07, d, M.ahsap, 0, i * (w / 2 - .05), .035)); g.position.set(x, -.22, z); S.add(g); return g; };
  const p1 = palet(2.91, 4.35, 1.3, .7);
  // vitrifiye
  const lavabo = grup(kutu(.95, .5, .46, mal('#fdfdfd', { roughness: .3 }), .02, 0, .52, .25), kutu(1.02, .07, .5, M.beyaz, .03, 0, .81, .26), kutu(.012, .44, .01, mal('#cfd3d6'), 0, 0, .52, .484), boru(.018, .018, .2, M.krom, 0, .94, .12), kutu(.03, .025, .15, M.krom, 0, 0, 1.03, .18));
  lavabo.position.set(bas + .756, 0, -D / 2 + .05);
  const ayna = grup(kutu(.86, .72, .04, M.krom, .01), new THREE.Mesh(new THREE.PlaneGeometry(.8, .66), mal('#d9ecf5', { roughness: .1, metalness: .15 }))); ayna.children[1].position.z = .024; ayna.position.set(bas + .756, 1.62, -D / 2 + .08);
  const klozet = grup(kutu(.52, .2, .36, M.beyaz, .09, .3, .42), kutu(.46, .05, .37, M.beyaz, .02, .31, .55), boru(.12, .15, .32, M.beyaz, .2, .18), kutu(.03, .16, .24, M.krom, .01, .03, 1.05)); klozet.position.set(bas + .02, 0, -.95);
  const dus = grup(kutu(.03, 2.0, 1.25, M.cam, 0, 0, 1.03, .62), kutu(.035, 2.02, .03, M.krom, 0, 0, 1.03, 1.25), boru(.016, .016, 1.35, M.krom, .55, 1.45, .06), kutu(.025, .025, .4, M.krom, 0, .55, 2.12, .25), boru(.17, .17, .025, M.krom, .55, 2.09, .44), boru(.05, .05, .12, M.krom, .55, 1.05, .08)); dus.position.set(3.0, 0, -D / 2 + .05);
  dus.children[0].castShadow = false; dus.children[5].rotation.x = PI / 2; S.add(lavabo, ayna, klozet, dus);

  /* 5. PARKE */
  const pk = [], PB = 1.5, PE = .25, satir = D / PE;
  for (let r = 0; r < satir; r++) {
    const z = -D / 2 + (r + .5) * PE, son = z < 0 ? BX - .08 : W / 2;
    for (let a = -W / 2 - (r * .37 % 1) * PB, c = 0; a < son - .02; a += PB, c++) {
      const x0 = max(a, -W / 2), x1 = min(a + PB, son); if (x1 - x0 < .03) continue;
      pk.push({ b: V((x0 + x1) / 2, .02, z), qb: flat, sb: V(x1 - x0 - .006, 1, 1), s: .06 + r / satir * .56 + c * .018, renk: new THREE.Color('#fff').offsetHSL(0, 0, -ra(0, .2)) });
    }
  }
  pk.sort((a, b) => a.s - b.s).forEach((o, i, d) => {
    const k = d.length - 1 - i;
    Object.assign(o, { a: V(-2.2 + ra(-.01, .01), -.1 + floor(k / 4) * .042, 4.1 + (k % 4) * .26), qa: flat, sa: V(PB, 1, 1), t0: o.s, t1: o.s + .16, yay: .7 });
  });
  const aPar = new Akis(new THREE.BoxGeometry(1, .04, PE - .005), parcaDoku(mal('#fff', { map: ahsapDoku(), roughness: .48 }), .7, .11), pk, true); S.add(aPar.mesh);
  const p2 = palet(-2.2, 4.49, 1.7, 1.1);
  const sup = [[W / 2 + BX - .08, -W / 2, -D / 2 + .035, 0], [D, -W / 2 + .035, D / 2, PI / 2], [D / 2, BX - .1, -D / 2, -PI / 2]].map(([l, x, z, r]) => { const m = kutu(l, .12, .03, M.beyaz, 0, l / 2, .1); const g = grup(m); g.position.set(x, 0, z); g.rotation.y = r; S.add(g); return g; });

  /* 6. TESLİM: eşyalar */
  const esya = [];
  const koy = (g, x, z, t, r = 0) => { g.position.set(x, .04, z); g.rotation.y = r; g.t = t; S.add(g); esya.push(g); return g; };
  const hali = grup(kutu(3.3, .03, 2.1, M.hali, .01, 0, .015), kutu(3.0, .032, 1.8, mal('#d9775a', { roughness: 1 }), .01, 0, .016), kutu(2.86, .034, 1.66, M.hali, .01, 0, .017)); koy(hali, GX, -.95, .04);
  const ky = (w, h, d, x, y, z, r = .08) => kutu(w, h, d, M.kumas, r, x, y, z);
  const kanepe = grup(ky(2.3, .28, .9, 0, .27, 0), ky(2.3, .62, .24, 0, .58, -.36, .1), ky(.24, .52, .9, -1.1, .42, 0, .1), ky(.24, .52, .9, 1.1, .42, 0, .1), ky(.98, .17, .68, -.5, .47, .08, .07), ky(.98, .17, .68, .5, .47, .08, .07));
  [[-.72, '#fbf7ee', .2], [.72, '#1f6472', -.25]].forEach(([x, c, r]) => { const y = kutu(.44, .44, .15, mal(c, { roughness: 1 }), .07, x, .74, -.12); y.rotation.set(-.25, r, r * .4); kanepe.add(y); });
  [[-1, -.35], [1, -.35], [-1, .35], [1, .35]].forEach(([x, z]) => kanepe.add(boru(.03, .02, .14, M.koyuAhsap, x, .07, z, 10))); koy(kanepe, GX, -2.3, .16);
  const sehpa = grup(boru(.48, .48, .05, M.ahsap, 0, .38, 0, 40), boru(.03, .025, .37, M.siyah, .25, .19, .15, 8), boru(.03, .025, .37, M.siyah, -.25, .19, .15, 8), boru(.03, .025, .37, M.siyah, 0, .19, -.28, 8), kutu(.3, .03, .22, mal('#1f6472'), 0, -.1, .42, .05), boru(.05, .04, .08, M.beyaz, .18, .445, -.05), boru(.05, .04, .08, M.beyaz, .1, .445, .16)); koy(sehpa, GX, -.75, .3);
  const lam = grup(boru(.16, .18, .03, M.siyah, 0, .015), boru(.014, .014, 1.5, M.siyah, 0, .75, 0, 8), golge(new THREE.Mesh(new THREE.CylinderGeometry(.15, .25, .3, 32, 1, true), M.lamba.clone()), false)); lam.children[2].material.side = THREE.DoubleSide; lam.children[2].position.y = 1.6; const abajur = lam.children[2].material; koy(lam, -3.45, -2.5, .36);
  const bitki = grup(boru(.2, .15, .36, M.beyaz, 0, .18)); for (let i = 0; i < 13; i++) { const y = golge(new THREE.Mesh(new THREE.SphereGeometry(.13, 10, 8), M.yaprak)); const a = i * 2.4, e = .25 + (i % 4) * .16; y.scale.set(.45, 2.5, .16); y.position.set(cos(a) * e * .55, .62 + (i % 5) * .13, sin(a) * e * .55); y.rotation.set(sin(a) * e, -a, -cos(a) * e); bitki.add(y); } koy(bitki, .85, -2.5, .42);
  const berjer = grup(kutu(.78, .24, .74, mal('#f3ede2', { roughness: 1 }), .08, 0, .33), kutu(.78, .62, .2, mal('#f3ede2', { roughness: 1 }), .09, 0, .62, -.3), ...[[-.28, -.26], [.28, -.26], [-.28, .26], [.28, .26]].map(([x, z]) => boru(.025, .02, .24, M.koyuAhsap, x, .12, z, 8))); koy(berjer, -3.05, .55, .46, 1.25);
  const pet = grup(kutu(.1, .52, 1.5, M.beyaz, .02, 0, .3)); for (let i = 0; i < 12; i++) pet.add(kutu(.02, .46, .03, mal('#e7eaec'), 0, .055, .3, -.66 + i * .12)); koy(pet, -W / 2 + .12, 0, .5);
  const masa = grup(boru(.72, .72, .05, M.beyaz, 0, .76, 0, 48), boru(.05, .05, .72, M.siyah, 0, .38), boru(.32, .34, .03, M.siyah, 0, .015), boru(.09, .06, .22, mal('#d9775a'), .05, .89)); [0, 1, 2].forEach(i => { const f = golge(new THREE.Mesh(new THREE.SphereGeometry(.07, 10, 8), i % 2 ? M.sari : M.kumas)); f.position.set(.05 + (i - 1) * .1, 1.08 + (i % 2) * .07, 0); masa.add(f, boru(.007, .007, .16, M.yaprak, .05 + (i - 1) * .05, 1.02, 0, 6)); }); koy(masa, 2.55, 1.45, .58);
  const san = r => { const g = grup(kutu(.42, .05, .42, M.ahsap, .02, 0, .46), kutu(.42, .34, .04, M.ahsap, .02, 0, .82, -.2), ...[[-.17, -.19, .98], [.17, -.19, .98], [-.17, .17, .46], [.17, .17, .46]].map(([x, z, h]) => boru(.018, .016, h, M.siyah, x, h / 2, z, 8))); const y = 1.02; return koy(g, 2.55 - sin(r) * y, 1.45 - cos(r) * y, .64 + r * .02, r); }; san(.5); san(2.6); san(4.6);

  [sabit, agac, pen, kont, kir, mala, merd, kova, kova2, sark, p1, p2, lavabo, ayna, klozet, dus, ...esya].forEach(birlestir);

  /* bulutlar */
  const bul = [], bm = mal('#ffffff', { roughness: 1, emissive: '#ffffff', emissiveIntensity: .18 });
  [[-7, 5.8, -13, 1.1], [8.5, 7.2, -15, 1.4], [13, 3.4, -11, .9], [-15, 9, -18, 1.3]].forEach(([x, y, z, s]) => {
    const g = mergeGeometries([[0, 0, 0, 1], [1, -.15, .1, .75], [-1.05, -.2, 0, .7], [.45, .4, -.1, .7], [1.75, -.35, 0, .45], [-1.7, -.38, .1, .4]].map(([a, b, c, r]) => new THREE.SphereGeometry(r, 20, 14).scale(1, .72, .8).translate(a, b, c)));
    const m = new THREE.Mesh(g, bm); m.position.set(x, y, z); m.scale.setScalar(s); m.x0 = x; S.add(m); bul.push(m);
  });

  /* gece ışıkları */
  const nk = (x, y, z, r, u) => { const p = new THREE.PointLight(r, 0, u, 1.6); p.position.set(x, y, z); S.add(p); return p; };
  const n1 = nk(GX, 1.85, GZ + .1, '#ffb35c', 9), n2 = nk(-3.3, 1.6, -2.2, '#ffa64a', 5), n3 = nk(2.9, 2.3, -1.1, '#ffe2b8', 5), n4 = nk(2.5, 2.1, 1.7, '#ffb35c', 5);

  /* ---------- kamera ve gökyüzü anahtarları ---------- */
  //        T     hedef x,y,z      yarı en, boy   yön   yükseklik
  const KK = [[0, -.1, 1.0, .3, 5.5, 3.2, 34, 19], [.9, 0, 1.0, .5, 5.0, 3.1, 24, 22],
    [1.2, 0, 1.0, 1.0, 4.4, 2.9, 26, 24], [1.85, .2, .9, 1.1, 4.5, 2.9, 36, 26],
    [2.2, -1.6, 1.4, -1.2, 3.3, 2.1, 30, 12], [2.85, -1.5, 1.4, -1.2, 3.3, 2.1, 16, 12],
    [3.2, -1.5, 1.7, -1.1, 2.9, 1.8, 8, 0], [3.85, -1.4, 1.75, -1.1, 3.0, 1.8, 22, -5],
    [4.2, 2.5, 1.2, -.9, 2.5, 2.0, 44, 26], [4.85, 2.7, 1.25, -1.3, 2.1, 1.75, 34, 20],
    [5.2, -.4, .3, .9, 4.4, 2.8, 14, 40], [5.85, -.2, .5, .2, 4.4, 2.7, 26, 32],
    [6.2, 0, 1, .2, 4.7, 2.9, 32, 26], [7, 0, 1.0, .2, 4.7, 2.9, 20, 19]];
  const KG = [0, .95, .15, 5.2, 3.1, 30, 20];
  //        T    üst        alt        güneş      gx  gy  boy   ışık       güç  yükseklik  yön  dolgu
  const RK = [[0, '#8cc7ea', '#ffdcae', '#ffc21a', .70, .60, .21, '#ffc892', 2.9, 21, 14, .62],
    [1, '#79bfec', '#e8efe4', '#ffcb2e', .84, .78, .13, '#ffdfb8', 3.1, 32, 20, .68],
    [4, '#58aeea', '#cbe8f9', '#ffdf66', .90, .90, .085, '#fff3e0', 3.2, 47, 32, .74],
    [6, '#82bbdc', '#fde6bb', '#ffc83a', .92, .72, .13, '#ffe0b0', 3.1, 33, 22, .66],
    [6.45, '#c9c3d6', '#ffdcae', '#ffa92c', .89, .66, .17, '#ffcf94', 3.2, 27, 18, .64],
    [7, '#f9b862', '#ffe2a6', '#ff8a1c', .86, .60, .19, '#ffb869', 3.3, 21, 14, .6]];
  const RG = [0, '#0a1533', '#2c3f74', '#f4ecd2', .90, .84, .045, '#93abff', .55, 42, 30, .1];
  const hx = s => { const n = parseInt(s.slice(1), 16); return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  const ac = k => k.flatMap(v => typeof v === 'string' ? hx(v) : [v]);
  const kk = KK.map(ac), rk = RK.map(ac), rg = ac(RG);
  const an = (K, T) => { let i = 0; while (i < K.length - 2 && T > K[i + 1][0]) i++; const k = yum(ara(T, K[i][0], K[i + 1][0])); return K[i].slice(1).map((v, j) => kar(v, K[i + 1][j + 1], k)); };

  const st = { w: 1, h: 1, dar: false, fare: [0, 0], altY: 0 };   // altY: gece modeli iletişim bölümüyle birlikte kayar
  const v3 = V();
  // kutu: modelin ekranda oturacağı alan (merkez x,y ve en,boy; ekran oranı)
  const alan = (T, N) => {
    if (!st.dar) return [kar(.70, .73, N), .53 + st.altY * N, kar(.60, .54, N), .84];
    const a = [.5, .70, 1.04, .52], b = [.5, .335, 1.04, .46], c = [.5, .78 + st.altY, 1.04, .44];
    const k = yum(ara(T, .35, 1)); return a.map((v, i) => kar(kar(v, b[i], k), c[i], N));
  };

  function boyut(w, h, dpr) { st.w = w; st.h = h; st.dar = w / h < .95; R.setPixelRatio(dpr); R.setSize(w, h, false); kam.aspect = w / h; }

  let sayac = 0;
  function ciz(T, N, zaman) {
    /* gökyüzü ve ışık */
    const g = an(rk, T), G = rg.slice(1), r = g.map((v, i) => kar(v, G[i], N));
    gok.ust.value.set(r[0], r[1], r[2]); gok.alt.value.set(r[3], r[4], r[5]); gok.gR.value.set(r[6], r[7], r[8]);
    const gy = st.dar ? kar(r[10] - (T < 1 ? .2 * (1 - T) : 0), .475 - st.altY, N) : r[10];
    gok.gP.value.set(st.dar ? kar(r[9], .86, N) : r[9], gy); gok.gB.value = r[11] * (st.dar ? .72 : 1); gok.en.value = st.w / st.h; gok.yil.value = N; gok.hale.value = 1 - .55 * N;
    gun.color.setRGB(r[12], r[13], r[14], THREE.SRGBColorSpace); gun.intensity = r[15];
    const el = r[16] * PI / 180, az = r[17] * PI / 180;
    gun.position.set(-cos(el) * cos(az), sin(el), cos(el) * sin(az)).multiplyScalar(18); gun.target.position.set(0, 0, .5);
    yarim.intensity = r[18] * 1.25; S.environmentIntensity = r[18] * .62;
    yarim.color.setRGB(kar(.85, .4, N), kar(.93, .5, N), 1);
    bm.emissiveIntensity = .2 * (1 - N); bul.forEach((b, i) => { b.position.x = b.x0 + sin(zaman * .06 + i * 2) * 1.2 - T * .35; b.visible = N < .5 && !(st.dar && T < 1.1); });

    /* 1 kırım */
    const t1 = T - 1, kg = cik(ara(t1, -.25, .02)), kk2 = gc(ara(t1, .92, 1.12)) * 9;
    aMoloz.guncelle(t1, 1, kk2); aMoloz.mesh.visible = kk2 < 8.9;
    kont.visible = kg > 0 && kk2 < 8.9; kont.position.set(KX + (1 - kg) * 7, -.22 + kk2, KZ);
    dArka.u.uE.value = dSol.u.uE.value = dBan.u.uE.value = ara(t1, .1, .85);
    const kv = ara(t1, -.12, .04) * (1 - ara(t1, .6, .72)), ki = ara(t1, .04, .56);
    kir.visible = kv > .01; kir.scale.setScalar(1.35 * yay(kv));
    kir.position.set(OX + 1.05 + abs(sin(t1 * 190)) * .09 + (1 - kv) * 1.5, kar(2.45, .35, ki) + (1 - kv) * .6, .15 + sin(ki * 16) * .35); kir.rotation.set(0, .12, .18 + sin(t1 * 150) * .03);
    toz.visible = t1 > 0 && t1 < 1.1;
    if (toz.visible) toz.children.forEach(s => { const o = s.o, k = ara(t1, o.t, o.t + .22); s.position.set(OX + o.x + o.dx * k, o.y + k * .5, o.z + k * .6); s.scale.setScalar(o.r * (.5 + 1.9 * k)); s.material.opacity = .42 * sin(k * PI); });

    /* 2 sıva, boya */
    const t2 = T - 2, sA = ara(t2, .04, .4), sS = ara(t2, .1, .46), bA = ara(t2, .52, .9);
    const kS = .55 * ara(t2, .4, .62), kB = .4 * ara(t2, .88, 1.05);
    dArka.u.uS.value = sA + kS; dSol.u.uS.value = sS + kS; dBan.u.uS.value = sS + kS;
    dArka.u.uB.value = bA + kB; dSol.u.uB.value = ara(t2, .5, .86) + kB; dBan.u.uB.value = ara(t2, .55, .9) + kB;
    uc.visible = sS > 0; uc.scale.y = max(.001, sS); uc.position.y = H * sS / 2;
    const mv = ara(t2, -.06, .04) * (1 - ara(t2, .41, .48)); malaT.visible = mv > .01;
    if (malaT.visible) { const y = malaYeri(dArka, sA, v3); malaT.position.copy(dArka.position).add(v3); malaT.position.z += (1 - mv) * 1.2; malaT.rotation.z = y * -.22; malaT.scale.setScalar(yay(mv)); }
    const rv = ara(t2, .46, .53) * (1 - ara(t2, .92, .98)); rulo.visible = rv > .01;
    if (rulo.visible) { ruloYeri(dArka, bA, v3); rulo.position.copy(dArka.position).add(v3); rulo.position.z += (1 - rv) * 1.2; rulo.scale.setScalar(1.15 * yay(rv)); ruloB.rotation.x = v3.y * 9; }
    const mg = yay(ara(t2, -.02, .12)) * (1 - gc(ara(T, 3.88, 4.02))), kg2 = yay(ara(t2, .02, .14)) * (1 - gc(ara(T, 2.94, 3.06)));
    merd.visible = mg > .01; merd.scale.setScalar(max(.001, mg)); kova.visible = kova2.visible = kg2 > .01; kova.scale.setScalar(max(.001, kg2)); kova2.scale.setScalar(max(.001, kg2));

    /* 3 alçı */
    const t3 = T - 3;
    [[k1g, 'x', .02, .3], [k2g, 'z', .06, .34], [k3g, 'z', .14, .38]].forEach(([o, e, a, b]) => { const k = gc(ara(t3, a, b)); o.visible = k > .001; o.scale[e] = max(.001, k); });
    citalar.forEach(({ c, t }) => { const k = gc(ara(t3, t, t + .08)); c.visible = k > .001; c.scale.x = max(.001, k); });
    gobek.forEach((o, i) => { const k = ara(t3, .42 + i * .1, .62 + i * .1); o.visible = k > 0; o.position.y = H + (1 - cik(k)) * 2.2; o.rotation.set(-1.15 * (1 - gc(k)), (1 - cik(k)) * 3, 0); o.scale.setScalar(.4 + .6 * cik(k)); });
    const sk = ara(t3, .78, .96); sark.visible = sk > 0; sark.scale.set(yay(sk), cik(sk) || .001, yay(sk));

    /* 4 fayans */
    const t4 = T - 4, pg = yay(ara(t4, -.03, .08)); aFay.guncelle(t4, max(0, pg)); p1.visible = pg > .01 && t4 < .98; p1.scale.setScalar(max(.001, pg * (1 - ara(t4, .82, .95))));
    [[lavabo, .76], [ayna, .82], [klozet, .8], [dus, .86]].forEach(([o, a]) => { const k = ara(t4, a, a + .13); o.visible = k > 0; o.scale.setScalar(max(.001, yay(k))); });

    /* 5 parke */
    const t5 = T - 5, pg2 = yay(ara(t5, -.04, .06)); aPar.guncelle(t5, max(0, pg2)); p2.visible = pg2 > .01 && t5 < .98; p2.scale.setScalar(max(.001, pg2 * (1 - ara(t5, .82, .95))));
    sup.forEach((o, i) => { const k = gc(ara(t5, .76 + i * .04, .92 + i * .03)); o.visible = k > 0; o.scale.x = max(.001, k); });

    /* 6 teslim */
    const t6 = T - 6; esya.forEach(o => { const k = ara(t6, o.t, o.t + .16); o.visible = k > 0; o.position.y = .04 + (1 - cik(k)) * 1.6; o.scale.setScalar(max(.001, yay(k))); });
    const ak = max(N, .35 * ara(t6, .8, 1)); n1.intensity = 17 * ak; n2.intensity = 7 * ak; n3.intensity = 9 * N; n4.intensity = 5 * N;
    M.lamba.emissiveIntensity = abajur.emissiveIntensity = 2.2 * ak;

    /* kamera: modeli ekrandaki alana oturt */
    const a = an(kk, T), c = a.map((v, i) => kar(v, KG[i], N)), [ax, ay, aw2, ah] = alan(T, N), tf = Math.tan(kam.fov * PI / 360);
    const uz = max(c[3] / (tf * aw2 * st.w / st.h), c[4] / (tf * ah));
    const yon = (c[5] + st.fare[0] * 5) * PI / 180, yk = (c[6] - st.fare[1] * 3) * PI / 180;
    kam.position.set(c[0] + uz * cos(yk) * sin(yon), max(.25, c[1] + uz * sin(yk)), c[2] + uz * cos(yk) * cos(yon));
    kam.near = max(.5, uz - 14); kam.far = uz + 40;
    kam.setViewOffset(st.w, st.h, (.5 - ax) * st.w, (.5 - ay) * st.h, st.w, st.h); kam.lookAt(c[0], c[1], c[2]);
    if (hafif) { R.shadowMap.autoUpdate = false; R.shadowMap.needsUpdate = N > .02 && N < 1 || !(sayac++ % 2); }   // telefonda gölge iki karede bir
    R.render(S, kam);
  }
  const isit = async () => {
    [mer, aPar.mesh.material.map, pt, tozDoku].forEach(t => R.initTexture(t));
    try { await Promise.race([R.compileAsync(S, kam), new Promise(r => setTimeout(r, 6000))]); } catch (e) { /* derleme ilk çizimde yapılır */ }
  };
  return { ciz, boyut, st, R, isit };
}
