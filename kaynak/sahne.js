// Kaydırmayla yenilenen, kesitten görünen üç katlı 3B bina; kamera her adımda başka bir odaya gider. Bütün hareketler tek bir sayının (T) fonksiyonu:
// 0-1 giriş, 1-7 altı iş adımı. Böylece ileri de geri de kaydırınca sahne doğru kalır.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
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

const W = 8, D = 4.6, H = 2.8, BX = .6, P = H + .26;   // bina ölçüleri, ara duvarın yeri, kat yüksekliği
const PEN = { u0: 1.45, u1: 3.15, v0: .8, v1: 2.2 };   // yan duvarlardaki pencere boşluğu

/* ---------- dokular: gerçek yüzey taramaları (Poly Haven, CC0), mermer hariç ---------- */
function tuval(n, m, ciz) {
  const c = document.createElement('canvas'); c.width = n; c.height = m; ciz(c.getContext('2d'), n, m);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const RENK = ['tugla', 'tugla_tek', 'siva', 'boya', 'beton', 'mese', 'eski_karo', 'mermer', 'keten', 'cim', 'tas', 'toprak'];
const VERI = ['tugla_n', 'tugla_a', 'siva_n', 'boya_n', 'beton_n', 'mese_n', 'mese_a', 'keten_n', 'yun_n', 'tas_n', 'toprak_n'];
let DK = {};
async function dokulariYukle(yol) {
  const l = new THREE.TextureLoader();
  await Promise.all([...RENK, ...VERI].map(async ad => {
    const t = await l.loadAsync(`${yol}${ad}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (RENK.includes(ad)) t.colorSpace = THREE.SRGBColorSpace;
    DK[ad] = t;
  }));
  DK.hdr = await new HDRLoader().loadAsync(`${yol}gok.hdr`); DK.hdr.mapping = THREE.EquirectangularReflectionMapping;
}

/* ---------- malzeme yardımcıları ---------- */
const havuz = {};   // aynı görünümlü malzemeler paylaşılır, parçalar birleştirilebilir
const mal = (renk, o = {}) => {
  const yeni = () => new THREE.MeshStandardMaterial({ color: renk, roughness: .75, metalness: 0, ...o });
  return o.map || o.ozel ? (delete o.ozel, yeni()) : havuz[JSON.stringify([renk, o])] ||= yeni();
};
// Dokulu malzeme: ol = dokunun dünyada kapladığı metre; doku koordinatı parçaların gerçek ölçüsünden hesaplanır.
const dmal = (ad, ol, o = {}) => {
  const { renk = '#fff', n = 1, ...k } = o;
  const m = mal(renk, { map: DK[ad], ...(DK[ad + '_n'] && { normalMap: DK[ad + '_n'], normalScale: new THREE.Vector2(n, n) }), ...(DK[ad + '_a'] && { roughnessMap: DK[ad + '_a'], roughness: 1 }), ...k });
  m.userData.ol = ol; return m;
};
function kutuUV(g, ol) {
  const p = g.attributes.position, n = g.attributes.normal, u = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i += 3) {            // üçgen başına tek yön: dikişte kayma olmaz
    const a = [0, 1, 2].map(k => abs(n.getComponent(i, k) + n.getComponent(i + 1, k) + n.getComponent(i + 2, k)));
    const e = a[1] >= a[0] && a[1] >= a[2] ? [0, 2] : a[0] > a[2] ? [2, 1] : [0, 1];
    for (let j = i; j < i + 3; j++) { u[j * 2] = p.getComponent(j, e[0]) / ol; u[j * 2 + 1] = p.getComponent(j, e[1]) / ol; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(u, 2));
}
// Bir grubun içindeki ağları malzemeye göre tek ağda toplar (telefon için az çizim çağrısı).
function birlestir(g) {
  g.updateWorldMatrix(true, true);
  const ters = g.matrixWorld.clone().invert(), k = new Map();
  g.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh) return;
    const a = o.material.uuid + o.castShadow + o.receiveShadow, q = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const n in q.attributes) if (!['position', 'normal', 'uv'].includes(n)) q.deleteAttribute(n);
    q.applyMatrix4(ters.clone().multiply(o.matrixWorld)); if (o.material.userData.ol) kutuUV(q, o.material.userData.ol);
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

// Her parçaya dokunun başka bir yerini gösterir; seramik, parke ve tuğla tekrar etmez.
// derz: [en, boy (parça oranı), renk] kenar çizgisi; boşluk yerine çizilir ki uzaktan titremesin.
function parcaDoku(mat, su, sv, ek = '', derz) {
  if (derz) ek += `{vec2 k=min(vE,1.-vE),w=max(fwidth(vE),1e-5);vec2 q=1.-smoothstep(vec2(${derz[0].toFixed(5)},${derz[1].toFixed(5)}),vec2(${derz[0].toFixed(5)},${derz[1].toFixed(5)})+w*1.2,k);q*=min(vec2(1.),vec2(${(derz[0] * 2).toFixed(5)},${(derz[1] * 2).toFixed(5)})/w+.25);diffuseColor.rgb=mix(diffuseColor.rgb,${derz[2]},max(q.x,q.y));}`;
  mat.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aOff; varying vec2 vE;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        vec2 pu = uv*vec2(${su.toFixed(3)},${sv.toFixed(3)})+aOff; vMapUv = pu; vE = uv;
        #ifdef USE_NORMALMAP
          vNormalMapUv = pu;
        #endif
        #ifdef USE_ROUGHNESSMAP
          vRoughnessMapUv = pu;
        #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vE;').replace('#include <color_fragment>', '#include <color_fragment>\n' + ek);
  };
  mat.anahtar = `p${su}_${sv}_${ek.length}`;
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
      const a = new Float32Array(parcalar.length * 2).map((_, i) => dokulu === true ? rs() : dokulu(i));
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
const SIRA = 3, DM = 1.8;
function yuzey(L, { boya, boyaL = L, sutun = 7, bosluk } = {}) {
  const u = {
    uE: { value: 0 }, uS: { value: 0 }, uB: { value: 0 }, uL: { value: L }, uBL: { value: boyaL }, uC: { value: sutun },
    uRenk: { value: new THREE.Color(boya || '#f3efe7') },
    uBos: { value: bosluk ? new THREE.Vector4(bosluk.u0, bosluk.u1, bosluk.v0, bosluk.v1) : new THREE.Vector4(-9, -9, -9, -9) },
    uKay: { value: rs() * 20 },
  };
  Object.assign(u, { tS: { value: DK.siva }, tB: { value: DK.boya } });
  const m = mal('#fff', { roughness: .88, normalMap: DK.boya_n, normalScale: new THREE.Vector2(.7, .7), ozel: 1 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vW; uniform float uL;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n vW = uv*${DM};`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vW; uniform sampler2D tS,tB; uniform float uE,uS,uB,uL,uBL,uC,uKay; uniform vec3 uRenk; uniform vec4 uBos;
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
      vec3 dS=texture2D(tS,vW/1.7).rgb, dB=texture2D(tB,vW/2.3).rgb;
      vec3 c=dS*vec3(1.55,1.38,1.08)*mix(.35,1.,smoothstep(esik,esik+.022,n));
      c*=mix(1.,.66,smoothstep(.45,.7,fb(vW*vec2(2.4,.5)+4.)));
      if(yeni>.5){
        float kuru=smoothstep(0.,.45,uS-fS);
        c=mix(dS*.62*vec3(1.,.97,.92),dS*.75*vec3(1.5,1.46,1.38)+.13,kuru)*(.94+.1*fb(vW*vec2(.8,14.)));
        float s=floor(vW.x/uBL*uC), y=vW.y/${H.toFixed(2)};
        float fB=(s+(mod(s,2.)<.5?1.-y:y))/uC;
        if(vW.x<uBL&&fB+(ince-.5)*.012<uB*1.03-.015){
          float yas=1.-smoothstep(0.,.3,uB-fB);
          c=uRenk*(dB/.72)*(1.-.25*yas);
        }
      }
      diffuseColor.rgb=c;`);
  };
  const pg = new THREE.PlaneGeometry(L, H), pu = pg.attributes.uv; for (let i = 0; i < pu.count; i++) pu.setXY(i, pu.getX(i) * L / DM, pu.getY(i) * H / DM);
  m.anahtar = 'yuzey'; const mesh = golge(new THREE.Mesh(pg, m), false, true);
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
export async function sahneKur(canvas, { hafif = false, yol = 'img/doku/' } = {}) {
  const R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap;
  R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.02;
  const S = new THREE.Scene(), kam = new THREE.PerspectiveCamera(26, 1, 1, 90);
  await dokulariYukle(yol);
  const pm = new THREE.PMREMGenerator(R); S.environment = pm.fromEquirectangular(DK.hdr).texture; pm.dispose();

  /* gökyüzü + güneş */
  const gok = {
    ust: { value: V() }, alt: { value: V() }, gR: { value: V() }, gP: { value: new THREE.Vector2() },
    gB: { value: .2 }, yil: { value: 0 }, zm: { value: 0 }, en: { value: 1 }, hale: { value: 1 },
  };
  const gokM = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: gok, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,1.,1.);}',
    fragmentShader: `varying vec2 v;uniform vec3 ust,alt,gR;uniform vec2 gP;uniform float gB,yil,en,hale,zm;
      float hh(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
      float gn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);}
      float fb(vec2 p){float a=.5,s=0.;mat2 r=mat2(.8,.6,-.6,.8);for(int i=0;i<5;i++){s+=a*gn(p);p=r*p*2.03+3.1;a*=.5;}return s;}
      float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
      void main(){float yk=smoothstep(.02,.95,v.y);vec3 c=mix(alt,ust,yk);c=mix(c,vec3(1.,.97,.94),(1.-yil)*.34*(1.-abs(2.*yk-1.)));
        vec2 q=vec2(v.x*en,v.y),g=vec2(gP.x*en,gP.y);float d=length(q-g);
        vec2 bp=vec2(q.x*1.5+zm*.004,v.y*3.4);float bl=fb(bp+fb(bp*1.3+5.)*1.1);
        bl=smoothstep(.5,.92,bl)*smoothstep(.12,.55,v.y)*(1.-yil*.85);
        c=mix(c,mix(vec3(1.),gR,.22),bl*.55);
        c=mix(c,mix(gR,vec3(1.),.45),hale*.62*exp(-max(0.,d-gB*.3)*3.4)+hale*.3*exp(-d*11.));
        c=mix(c,mix(gR,vec3(1.,.985,.94),.86),smoothstep(gB*.42,gB*.12,d));
        c+=(gR*.3+.6)*.2*exp(-d*d/(gB*gB)*1.6)*hale;
        vec2 k=q*46.,i=floor(k);float s=h(i);vec2 o=vec2(h(i+3.),h(i+9.))*.6+.2;
        c+=yil*step(.9,s)*smoothstep(.075,.0,length(fract(k)-o))*(.35+.65*h(i+5.))*smoothstep(.25,.6,v.y);
        c+=(h(gl_FragCoord.xy*.71)-.5)/200.;gl_FragColor=vec4(c,1.);}`,
  }));
  gokM.renderOrder = -1000; gokM.frustumCulled = false; S.add(gokM);

  /* ışık */
  const gun = new THREE.DirectionalLight('#fff', 3); gun.castShadow = true;
  gun.shadow.mapSize.setScalar(hafif ? 2048 : 4096); gun.shadow.bias = -.0004; gun.shadow.normalBias = .025; gun.shadow.radius = 3;
  Object.assign(gun.shadow.camera, { left: -10.5, right: 10.5, top: 9.5, bottom: -9.5, near: 2, far: 60 });
  const yarim = new THREE.HemisphereLight('#fff', '#c4a585', 1);
  S.add(gun, gun.target, yarim);

  /* ortak malzemeler */
  const M = {
    alci: dmal('boya', 1.6, { renk: '#fffdf8', roughness: .82, n: .35 }), beton: dmal('beton', 1.7, { roughness: .9 }),
    tugla: dmal('tugla', 1.25, { n: 1.3 }), mese: dmal('mese', 1.1, { n: .7 }), ceviz: dmal('mese', .9, { renk: '#7d7568', n: .7 }),
    beyaz: mal('#f4f4f2', { roughness: .28 }), siyah: mal('#17181b', { roughness: .45 }), krom: mal('#e9edf0', { roughness: .14, metalness: 1 }),
    kirmizi: mal('#a92a17', { roughness: .42 }), sari: mal('#d49a12', { roughness: .5 }), celik: mal('#aeb4b9', { roughness: .3, metalness: 1 }),
    kap: dmal('boya', 1.1, { renk: '#d08f0e', roughness: .5, metalness: .25, n: 1.2 }), cam: new THREE.MeshStandardMaterial({ color: '#dff0f2', transparent: true, opacity: .2, roughness: .03, metalness: .1, depthWrite: false }),
    kumas: dmal('keten', .42, { renk: '#b8933f', roughness: .95, n: 1.5 }), bej: dmal('keten', .42, { renk: '#e4dccd', roughness: .95, n: 1.5 }), petrol: dmal('keten', .3, { renk: '#1d5561', roughness: .95, n: 1.5 }),
    hali: mal('#dcd2c0', { normalMap: DK.yun_n, normalScale: new THREE.Vector2(2, 2), roughness: 1, ozel: 1 }), kiremit: mal('#9c5138', { normalMap: DK.yun_n, normalScale: new THREE.Vector2(2, 2), roughness: 1, ozel: 1 }),
    cim: dmal('cim', 1.6, { renk: '#fff', roughness: 1 }), tas: dmal('tas', 2.6, { roughness: .9, n: 1.1 }), toprak: dmal('toprak', 1.5, { roughness: 1, n: 1.4 }),
    yaprak: mal('#3f6430', { roughness: .6 }), dal: dmal('toprak', .7, { renk: '#a08a76', roughness: 1, n: 1.5 }), derz: dmal('siva', 1.2, { renk: '#c9c7c2', roughness: .95 }),
    lamba: mal('#fff3d6', { emissive: '#ffc46b', emissiveIntensity: 0, roughness: .35, ozel: 1 }),
  };
  M.hali.userData.ol = M.kiremit.userData.ol = .55; M.beton.normalScale.setScalar(.8);

  /* ================= BİNA: üç kat, her katta iki oda ================= */
  const katY = L => L * P, AX = BX - .075, BXR = BX + .075, ZG = 3.0;   // ZG: bahçede malzeme sırası
  const aw = 7, ad = 4.7, ar = .3, AZ = 1.15, ada = new THREE.Shape();
  ada.moveTo(-aw + ar, -ad); ada.lineTo(aw - ar, -ad); ada.quadraticCurveTo(aw, -ad, aw, -ad + ar); ada.lineTo(aw, ad - ar); ada.quadraticCurveTo(aw, ad, aw - ar, ad); ada.lineTo(-aw + ar, ad); ada.quadraticCurveTo(-aw, ad, -aw, ad - ar); ada.lineTo(-aw, -ad + ar); ada.quadraticCurveTo(-aw, -ad, -aw + ar, -ad);
  const adaG = (h, b) => { const g = new THREE.ExtrudeGeometry(ada, { depth: h, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: 8 }); g.rotateX(PI / 2); return g; };
  const cim = golge(new THREE.Mesh(adaG(.05, .03), M.cim)); cim.position.set(0, -.31, AZ);
  const toprak = golge(new THREE.Mesh(adaG(.7, .03), M.toprak)); toprak.position.set(0, -.39, AZ); toprak.scale.set(.996, 1, .996);
  const sabit = grup(cim, toprak, kutu(9, .1, 2.9, M.tas, .012, 0, -.27, 3.85)); S.add(sabit);

  // kaba yapı: döşemeler, tuğla duvarlar
  const pz0 = D / 2 - PEN.u1, pz1 = D / 2 - PEN.u0, dy = PEN.v1 - PEN.v0;
  sabit.add(kutu(W + .5, .3, D + .3, M.beton, .01, 0, -.151, -.1));
  for (let L = 0; L < 3; L++) {
    const y = katY(L);
    sabit.add(kutu(W + .4, H, .2, M.tugla, 0, 0, y + H / 2, -D / 2 - .1), kutu(.15, H, D, M.tugla, 0, BX, y + H / 2, 0), kutu(W + .46, .26, D + .26, M.beton, .008, 0, y + H + .13, -.1));
    [-1, 1].forEach(k => {
      const x = k * (W / 2 + .1);
      if (k > 0 && !L) return sabit.add(kutu(.2, H, D, M.tugla, 0, x, H / 2, 0));
      sabit.add(kutu(.2, PEN.v0, D, M.tugla, 0, x, y + PEN.v0 / 2, 0), kutu(.2, H - PEN.v1, D, M.tugla, 0, x, y + (H + PEN.v1) / 2, 0), kutu(.2, dy, pz0 + D / 2, M.tugla, 0, x, y + PEN.v0 + dy / 2, (pz0 - D / 2) / 2), kutu(.2, dy, D / 2 - pz1, M.tugla, 0, x, y + PEN.v0 + dy / 2, (pz1 + D / 2) / 2));
      const pw = pz1 - pz0, g = new THREE.Group(); g.position.set(x, y + PEN.v0, 0);
      g.add(kutu(.12, .07, pw, M.beyaz, 0, 0, .035), kutu(.12, .07, pw, M.beyaz, 0, 0, dy - .035), kutu(.12, dy, .07, M.beyaz, 0, 0, dy / 2, -pw / 2 + .035), kutu(.12, dy, .07, M.beyaz, 0, 0, dy / 2, pw / 2 - .035), kutu(.09, dy, .07, M.beyaz, 0, 0, dy / 2, 0), kutu(.36, .04, pw + .16, M.beyaz, 0, 0, -.015));
      const c = new THREE.Mesh(new THREE.BoxGeometry(.02, dy, pw), M.cam); c.position.y = dy / 2; g.add(c); S.add(g); birlestir(g);
    });
  }
  // çatı: parapet, baca, güneş enerjisi
  const cy = katY(3);
  sabit.add(kutu(W + .46, .42, .16, M.beton, .006, 0, cy + .21, -D / 2 - .15), kutu(.16, .42, D + .26, M.beton, .006, -W / 2 - .15, cy + .21, -.1), kutu(.16, .42, D + .26, M.beton, .006, W / 2 + .15, cy + .21, -.1), kutu(W + .46, .16, .16, M.beton, .006, 0, cy + .08, D / 2 - .05), kutu(.6, 1.1, .5, M.tugla, 0, -2.6, cy + .55, -1.4), kutu(.74, .09, .64, M.beton, .01, -2.6, cy + 1.12, -1.4));
  const gunes = new THREE.Group(); [-.62, .62].forEach(x => { const p = kutu(1.12, .07, 1.7, mal('#101a2c', { roughness: .12, metalness: .5 }), .01, x, .62, .25); p.rotation.x = .72; const c = kutu(1.18, .06, 1.76, M.celik, .01, x, .59, .24); c.rotation.x = .72; gunes.add(c, p); });
  const depo = boru(.27, .27, 1.9, M.beyaz, 0, 1.32, -.52, 28); depo.rotation.z = PI / 2; gunes.add(depo, kutu(.05, 1.2, .05, M.celik, 0, -.9, .6, -.5), kutu(.05, 1.2, .05, M.celik, 0, .9, .6, -.5)); gunes.position.set(1.9, cy, -.7); S.add(gunes); birlestir(gunes);

  /* yeşillik */
  const yg = new THREE.BufferGeometry(); yg.setAttribute('position', new THREE.Float32BufferAttribute([0, -.5, 0, .26, 0, .06, 0, .02, -.03, 0, -.5, 0, 0, .02, -.03, -.26, 0, .06, 0, .5, .05, 0, .02, -.03, .26, 0, .06, 0, .5, .05, -.26, 0, .06, 0, .02, -.03], 3)); yg.computeVertexNormals();
  const yMal = mal('#fff', { roughness: .55, side: THREE.DoubleSide, ozel: 1 }), cekirdek = mal('#1f3215', { roughness: 1 }), kumeler = [];
  const kume = (x, y, z, r, sy, n, b) => kumeler.push({ x, y, z, r, sy, n: Math.round(n * (hafif ? .4 : 1)), b: b * (hafif ? 1.45 : 1) });
  const TX = -5.75, TZ = -1.7;
  [[0, 3.5, 0, 1.0], [.45, 2.9, .45, .72], [-.6, 3.0, .15, .78], [.1, 4.5, -.1, .82], [.4, 3.9, -.45, .7], [-.45, 4.1, .4, .7], [-.1, 2.6, -.55, .62], [0, 5.2, .1, .55]].forEach(([x, y, z, r]) => kume(TX + x, y, TZ + z, r, .9, 900 * r * r, .15));
  [[-6, 3.2, .42], [-5.6, 3.8, .3], [5.9, -1.6, .5], [6.2, -.9, .34], [5.7, 2.4, .4], [6.1, 3.0, .28], [-6.2, .9, .32]].forEach(([x, z, r]) => kume(x, -.3 + r * .55, z, r, .8, 3600 * r * r, .085));
  const yn = kumeler.reduce((a, k) => a + k.n, 0), yaprak = golge(new THREE.InstancedMesh(yg, yMal, yn)), yc = new THREE.Color(), yo = V(), zek = V(0, 0, 1); let yi = 0;
  kumeler.forEach(k => {
    const c = golge(new THREE.Mesh(new THREE.IcosahedronGeometry(k.r * .6, 2), cekirdek)); c.position.set(k.x, k.y, k.z); c.scale.y = k.sy; sabit.add(c);
    for (let i = 0; i < k.n; i++) {
      const a = ra(0, 6.283), h = ra(-.8, 1), q = Math.sqrt(1 - h * h), d = k.r * ra(.6, 1.12) * (1 + .12 * sin(a * 5 + h * 4)); yo.set(cos(a) * q, h, sin(a) * q);
      const p = V(k.x + yo.x * d, k.y + yo.y * d * k.sy, k.z + yo.z * d); if (p.y < -.29) p.y = -.28;
      yo.x += ra(-.8, .8); yo.y += ra(-.3, .9); yo.z += ra(-.8, .8); yo.normalize();
      const qq = new THREE.Quaternion().setFromUnitVectors(zek, yo).multiply(new THREE.Quaternion().setFromAxisAngle(zek, ra(0, 6.283))), b = k.b * ra(.7, 1.25);
      yaprak.setMatrixAt(yi, new THREE.Matrix4().compose(p, qq, V(b, b, b))); yaprak.setColorAt(yi++, yc.setHSL(ra(.2, .29), ra(.28, .46), ra(.22, .4) * (.6 + .45 * (h + 1) / 2)));
    }
  }); S.add(yaprak);
  sabit.add(boru(.1, .19, 3, M.dal, TX, 1.2, TZ, 12)); [[.35, 2.5, .2, -.55], [-.38, 2.6, .1, .55]].forEach(([x, y, z, r]) => { const d = boru(.04, .08, 1.3, M.dal, TX + x, y, TZ + z, 8); d.rotation.z = r; sabit.add(d); });
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, .15, 1, .35], 3)); cg.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, .15, 0, 1, .15, 0, 1, .15], 3));
  const cn = hafif ? 7000 : 26000, cimen = golge(new THREE.InstancedMesh(cg, mal('#fff', { roughness: .85, side: THREE.DoubleSide, ozel: 1 }), cn), false, true);
  for (let i = 0; i < cn;) {
    const x = ra(-aw + .02, aw - .02), z = ra(AZ - ad + .02, AZ + ad - .02); if (abs(x) < W / 2 + .26 && z < D / 2 + .06 && z > -D / 2 - .26) continue; if (abs(x) < 4.5 && z > 2.3 && z < 5.3) continue;
    const h = ra(.045, .11) * (hafif ? 1.2 : 1); cimen.setMatrixAt(i, new THREE.Matrix4().compose(V(x, -.285, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(ra(-.35, .35), ra(0, 6.28), ra(-.35, .35))), V(hafif ? .022 : .013, h, h)));
    cimen.setColorAt(i++, yc.setHSL(ra(.19, .27), ra(.28, .42), ra(.26, .44)));
  } S.add(cimen);

  /* odaların yüzeyleri: [kat, sağ mı, arka renk, yan renk] */
  const oda = (L, sag, renk, yan = '#e9e2d4') => {
    const y = katY(L), x0 = sag ? BXR : -W / 2, x1 = sag ? W / 2 : AX, en = x1 - x0;
    const arka = yuzey(en, { boya: renk, sutun: Math.round(en * 1.5) }), dis = yuzey(D, { boya: yan, sutun: 6, bosluk: sag && !L ? null : PEN }), ic = yuzey(D, { boya: yan, sutun: 6 });
    arka.position.set(x0, y, -D / 2);
    const [sola, saga] = sag ? [ic, dis] : [dis, ic];
    sola.position.set(x0, y, D / 2); sola.rotation.y = PI / 2; saga.position.set(x1, y, -D / 2); saga.rotation.y = -PI / 2;
    const tv = kutu(en, .012, D, M.alci); tv.position.set(x0 + en / 2, y + H - .006, 0); S.add(arka, sola, saga, tv);
    const u = [arka, sola, saga].map(g => g.u);
    return { tv, arka, sola, saga, x0, x1, y, en, L, sag, ver(e, s, b) { u.forEach(o => { o.uE.value = e; o.uS.value = s * 1.55; o.uB.value = b * 1.4; }); tv.visible = s > .02; tv.scale.z = max(.001, min(1, s * 1.5)); tv.position.z = -D / 2 + D / 2 * tv.scale.z; } };
  };
  const o3L = oda(2, 0, '#c9a98a'), o3R = oda(2, 1, '#8b9a86'), o2L = oda(1, 0, '#8a9d8b'), o2R = oda(1, 1, '#d8c7a6'), o1L = oda(0, 0, '#2d6572'), o1R = oda(0, 1, '#e9e2d4');

  // dış cephe: yan duvarlar finalde sıvanıp boyanır
  const cephe = [0, 1, 2].flatMap(L => [-1, 1].map(k => {
    const g = yuzey(D, { boya: '#e6d6b8', sutun: 5, bosluk: k > 0 && !L ? null : PEN }); g.position.set(k * (W / 2 + .196), katY(L), k * D / 2); g.rotation.y = k * PI / 2; g.u.uE.value = 1; g.visible = false; g.t = (2 - L) * .07; S.add(g); return g;
  }));

  /* 1. KIRIM: üçüncü kattaki eski duvar ve karolar bahçedeki konteynere */
  const e90 = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), PI / 2), e0 = new THREE.Quaternion(), K3 = katY(2);
  const KX = -.9, KZ = 4.05, kont = new THREE.Group(), kw = 3, kd = 1.5, kh = .95, sar = M.kap;
  kont.add(kutu(kw, .08, kd, sar, 0, 0, .1), kutu(kw, kh, .07, sar, 0, 0, .1 + kh / 2, kd / 2), kutu(kw, kh, .07, sar, 0, 0, .1 + kh / 2, -kd / 2), kutu(.07, kh, kd, sar, 0, kw / 2, .1 + kh / 2), kutu(.07, kh, kd, sar, 0, -kw / 2, .1 + kh / 2),
    kutu(kw + .16, .1, .14, sar, .03, 0, .1 + kh, kd / 2), kutu(kw + .16, .1, .14, sar, .03, 0, .1 + kh, -kd / 2)); for (let i = -2; i <= 2; i++) kont.add(kutu(.09, kh, .12, sar, 0, i * .62, .1 + kh / 2, kd / 2 + .03)); S.add(kont);
  const TB = .235, TH = H / 31, OX = -1.7, DZ = .6, DB = D / 2 + DZ;
  const sira = (bas, son, r) => { const c = []; for (let a = bas - (r % 2 ? TB / 2 : 0); a < son - .01; a += TB) { const p = max(a, bas), q = min(a + TB, son); if (q - p > .03) c.push([p, q]); } return c; };
  const eks = () => V(ra(-1, 1), ra(-1, 1), ra(-1, 1)).normalize(), moloz = [];
  for (let r = 30; r >= 0; r--) sira(-D / 2, DZ, r).forEach(([a, b]) => {
    const z = (a + b) / 2, sr = (30 - r) / 31, t0 = .1 + sr * .36 + (1 - (z + D / 2) / DB) * .08 + ra(0, .03);
    moloz.push({ a: V(OX, K3 + r * TH + TH / 2, z), qa: e90, sa: V(b - a - .005, TH - .005, .11), t0, t1: t0 + ra(.2, .27), yay: ra(1.1, 2.2), balistik: 1, eksen: eks(), tur: ra(5, 13), renk: new THREE.Color().setScalar(ra(.72, 1)), tek: 1 });
  });
  for (let i = 0; i < 10; i++) for (let j = 0; j < 6; j++) {
    const x = -3.6 + i * .8, z = -D / 2 + (j + .5) * D / 6; if (rs() < .08 || abs(x - BX) < .3) continue;
    const t0 = .4 + (1 - j / 6) * .14 + (i / 10) * .1 + ra(0, .03);
    moloz.push({ a: V(x, K3 + .012 + ra(0, .004), z), qa: e0, sa: V(.8, .02, D / 6), t0, t1: t0 + ra(.2, .27), yay: ra(1.3, 2.2), balistik: 1, eksen: eks(), tur: ra(4, 9), renk: new THREE.Color().setScalar(ra(1.25, 2.1)) });
  }
  [...moloz].sort((x, y) => x.t1 - y.t1).forEach((o, i, d) => { o.b = V(KX + ra(-1.25, 1.25), -.05 + ra(0, .12) + .85 * i / d.length, KZ + ra(-.5, .5)); o.qb = new THREE.Quaternion().setFromEuler(new THREE.Euler(ra(-.6, .6), ra(-3, 3), ra(-.6, .6))); o.sb = o.sa.clone().multiplyScalar(o.tek ? .92 : .6); });
  const mTug = moloz.filter(o => o.tek), mKar = moloz.filter(o => !o.tek), hucre = mTug.map(() => floor(rs() * 16)), karU = [[.04, .43], [.05, .77], [.34, .43], [.72, .24], [.07, .02], [.33, .02], [.58, .02], [.34, .8]];
  const aTug = new Akis(new THREE.BoxGeometry(1, 1, 1), parcaDoku(mal('#fff', { map: DK.tugla_tek, roughness: .92 }), .234, .22), mTug, i => i % 2 ? floor(hucre[i >> 1] / 4) / 4 + .014 : (hucre[i >> 1] % 4) / 4 + .008);
  const aKar = new Akis(new THREE.BoxGeometry(1, 1, 1), parcaDoku(mal('#fff', { map: DK.eski_karo, roughness: .6 }), .22, .19, '', [.008, .008, 'vec3(.10,.085,.065)']), mKar, i => karU[(i >> 1) * 5 % 8][i % 2]);
  S.add(aTug.mesh, aKar.mesh);
  const eU = { uUst: { value: H }, tS: { value: DK.siva } }, eM = mal('#fff', { roughness: .7, normalMap: DK.boya_n, side: THREE.DoubleSide, ozel: 1 });
  eM.onBeforeCompile = s => {   // eski duvarın yağlı boyası, tuğlalar söküldükçe yukarıdan dökülür
    Object.assign(s.uniforms, eU);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vD;').replace('#include <begin_vertex>', `#include <begin_vertex>\n vD=(modelMatrix*vec4(position,1.)).xyz-vec3(0.,${K3.toFixed(3)},0.);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vD; uniform float uUst; uniform sampler2D tS;')
      .replace('#include <color_fragment>', `vec2 w=vD.zy; float n=texture2D(tS,w*.33).r*.6+texture2D(tS,w*1.3).r*.4;
      if(vD.y>uUst-(n-.24)*1.5*step(uUst,${(H - .001).toFixed(3)})) discard;
      float cat=smoothstep(.165,.185,n+.012*sin(w.x*7.)); vec3 d=texture2D(tS,w/1.4).rgb;
      vec3 b=mix(vec3(.20,.31,.25),vec3(.63,.57,.44),smoothstep(1.28,1.29,vD.y+n*.02))*(.7+d.r*1.7); b*=mix(.75,1.,smoothstep(.0,.5,vD.y));
      diffuseColor.rgb=mix(d*vec3(1.1,1.02,.9),b,cat);`);
  }; eM.anahtar = 'eskiduvar';
  const eDuvar = grup(...[-1, 1].map(k => { const g = new THREE.PlaneGeometry(DB, H); g.translate(0, H / 2, 0); const m = golge(new THREE.Mesh(g, eM), false, true); m.position.set(OX + k * .066, 0, (DZ - D / 2) / 2); m.rotation.y = k * PI / 2; return m; })); eDuvar.position.y = K3;
  const eUc = kutu(.13, H, .012, M.derz, 0, OX, 0, DZ + .006); S.add(eDuvar, eUc);
  const kir = grup(kutu(.62, .3, .28, M.kirmizi, .06, .1, 0, 0), kutu(.26, .34, .24, M.siyah, .05, .46, -.02, 0), kutu(.14, .5, .16, M.siyah, .05, .42, -.34, 0), boru(.1, .13, .3, M.siyah, -.33), boru(.035, .02, .62, M.celik, -.75), kutu(.12, .34, .1, M.siyah, .04, -.18, -.3, 0));
  kir.children[3].rotation.z = PI / 2; kir.children[4].rotation.z = -PI / 2; S.add(kir);
  const tozDoku = tuval(64, 64, g => { const d = g.createRadialGradient(32, 32, 0, 32, 32, 32); d.addColorStop(0, 'rgba(255,255,255,.85)'); d.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = d; g.fillRect(0, 0, 64, 64); });
  const toz = new THREE.Group(); for (let i = 0; i < 46; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tozDoku, color: '#e6d9c6', transparent: true, depthWrite: false, opacity: 0 })); s.o = { x: ra(-.9, .9), z: ra(-2, .8), y: ra(.1, 2.2), t: ra(.05, .7), r: ra(.5, 1.1), dx: ra(-.8, .8) }; toz.add(s); } S.add(toz);

  /* 2. SIVA & BOYA: ikinci kat, sol oda */
  const K2 = katY(1), mala = grup(kutu(.62, .02, .26, M.celik, 0), kutu(.05, .1, .05, M.celik, 0, 0, .06), boru(.035, .04, .34, M.ceviz, 0, .13)); mala.children[2].rotation.z = PI / 2;
  const malaT = grup(mala); mala.rotation.x = PI / 2; mala.scale.setScalar(1.25);
  const ruloB = boru(.09, .09, .55, mal('#8a9d8b', { roughness: .95 })); ruloB.rotation.z = PI / 2;
  const rulo = grup(ruloB, kutu(.03, .03, .22, M.celik, 0, .32, 0, .1), kutu(.34, .03, .03, M.celik, 0, .16, 0, .2), boru(.012, .012, .3, M.celik, 0, -.14, .2), boru(.035, .04, 1.1, M.sari, 0, -.8, .2)); S.add(malaT, rulo);
  const merd = new THREE.Group(), aluM = mal('#b9bec3', { roughness: .36, metalness: .95 });
  [[-1, 1], [1, 1], [-1, -1], [1, -1]].forEach(([a, b]) => { const c = kutu(.05, 1.75, .05, b > 0 ? aluM : M.kirmizi, 0, a * .27, .84, b * .26); c.rotation.x = -b * .3; merd.add(c); });
  for (let i = 1; i < 6; i++) merd.add(kutu(.54, .035, .12, aluM, 0, 0, i * .28, .52 - i * .088)); merd.add(kutu(.6, .05, .26, M.kirmizi, .01, 0, 1.69, 0));
  const kovaY = r => grup(boru(.2, .15, .34, mal('#f7f7f5'), 0, .17), boru(.175, .175, .02, mal(r, { roughness: .4 }), 0, .33)), kova = kovaY('#cbc7bf'), kova2 = kovaY('#8a9d8b');
  merd.rotation.y = .5; S.add(merd, kova, kova2);

  /* 3. ALÇI: kartonpiyer her odada, çıta ve göbek giriş katında */
  const pr = new THREE.Shape(); pr.moveTo(0, 0); pr.lineTo(.03, 0); pr.lineTo(.045, .04); pr.quadraticCurveTo(.06, .13, .15, .145); pr.lineTo(.18, .16); pr.lineTo(.18, .2); pr.lineTo(0, .2); pr.lineTo(0, 0);
  const alciC = M.alci.clone(); alciC.side = THREE.DoubleSide; alciC.userData.ol = 1.6;
  const tersCevir = g => { for (const a of Object.values(g.attributes)) for (let i = 0; i < a.count; i += 3) for (let k = 0; k < a.itemSize; k++) { const t = a.getComponent(i + 1, k); a.setComponent(i + 1, k, a.getComponent(i + 2, k)); a.setComponent(i + 2, k, t); } };   // aynalanan yüzlerin yönünü düzeltir
  const kornis = o => [[o.arka, o.en], [o.sola, D], [o.saga, D]].map(([g, L]) => {     // duvarın yerel ekseninde: x boyunca uzar
    const q = new THREE.ExtrudeGeometry(pr, { depth: L, bevelEnabled: false, curveSegments: 8 }); q.rotateY(PI / 2); q.scale(1, 1, -1); tersCevir(q); const m = golge(new THREE.Mesh(q, alciC)); m.position.y = H - .212; g.add(m); return m;
  });
  const kor1 = kornis(o1L), korD = [o2L, o2R, o3L, o3R].flatMap(kornis), citalar = [];
  const cerceve = (g, u, v, w, h, sr) => [[u, v + h, w, 0], [u + w, v + h, h, 1], [u + w, v, w, 2], [u, v, h, 3]].forEach(([x, y, l, k]) => {
    const m = kutu(l + .05, .05, .035, M.alci); m.geometry.translate(l / 2, 0, 0); const c = grup(m); c.position.set(x, y, .03); c.rotation.z = -k * PI / 2; g.add(c); citalar.push({ c, t: sr + k * .05 });
  });
  const cw = (o1L.en - .25 * 4) / 3; for (let i = 0; i < 3; i++) cerceve(o1L.arka, .25 + i * (cw + .25), .42, cw, 1.88, .28 + i * .08);
  cerceve(o1L.saga, .4, .42, 1.7, 1.88, .44); cerceve(o1L.saga, 2.5, .42, 1.7, 1.88, .5); cerceve(o1L.sola, .22, .42, 1.0, 1.88, .46); cerceve(o1L.sola, 3.38, .42, 1.0, 1.88, .5);
  const GX = (o1L.x0 + o1L.x1) / 2, GZ = .1, lat = p => golge(new THREE.Mesh(new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), 56), alciC));
  const gobek = [lat([[.62, 0], [.66, -.05], [.74, -.07], [.82, -.05], [.88, 0], [.62, 0]]), lat([[.3, 0], [.36, -.07], [.46, -.05], [.52, -.02], [.6, 0], [.3, 0]]), lat([[0, -.12], [.08, -.11], [.16, -.06], [.27, -.04], [.28, 0], [0, 0]])], boncuk = new THREE.Group();
  for (let i = 0; i < 16; i++) { const a = i / 16 * PI * 2, y = golge(new THREE.Mesh(new THREE.SphereGeometry(.06, 10, 8), M.alci)); y.scale.set(1.5, .6, .8); y.position.set(cos(a) * .45, -.055, sin(a) * .45); y.rotation.y = -a; boncuk.add(y); }
  boncuk.add(gobek[1]); gobek[1] = birlestir(boncuk); gobek.forEach(g => { g.position.set(GX, H - .014, GZ); S.add(g); });
  const sarkit = (boy = .5, r = .19) => { const k = golge(new THREE.Mesh(new THREE.SphereGeometry(r, 32, 24), M.lamba), false, false); k.position.y = -boy - r - .06; const g = grup(boru(.01, .01, boy, M.siyah, 0, -boy / 2, 0, 8), k, boru(.05, .075, .09, M.krom, 0, -boy - .04), boru(.07, .07, .03, M.krom, 0, -.015)); S.add(g); return birlestir(g); };
  const sark = sarkit(); sark.position.set(GX, H - .12, GZ);
  const sarkD = [o2L, o2R, o3L, o3R, o1R].map((o, i) => { const s = sarkit(i === 4 ? .18 : .4, .15); s.position.set((o.x0 + o.x1) / 2, o.y + H - .014, 0); return s; });

  /* 4. FAYANS: giriş katı, sağdaki banyo */
  const F = .5, bas = BXR, son = W / 2, fx = (son - bas) / 6, fz = D / 9, qArka = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), PI / 2), qSol = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -PI / 2), qSag = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), PI / 2), fy = [];
  for (let r = 0; r < 5; r++) for (let c = 0; c < 6; c++) fy.push({ b: V(bas + (c + .5) * fx, (r + .5) * F + .03, -D / 2 + .03), qb: qArka, s: .08 + r * .06 + c * .012, sb: V(fx / F, 1, 1), renk: c === 1 || c === 2 ? '#3a3a40' : '#fff' });
  for (const [x, q] of [[bas + .03, qSol], [son - .03, qSag]]) for (let r = 0; r < 5; r++) for (let c = 0; c < 9; c++) fy.push({ b: V(x, (r + .5) * F + .03, -D / 2 + (c + .5) * fz), qb: q, s: .11 + r * .06 + c * .009, sb: V(1, 1, fz / F) });
  for (let r = 0; r < 9; r++) for (let c = 0; c < 6; c++) fy.push({ b: V(bas + (c + .5) * fx, .016, -D / 2 + (r + .5) * fz), qb: e0, s: .44 + r * .02 + c * .01, sb: V(fx / F, 1, fz / F) });
  fy.sort((a, b) => a.s - b.s).forEach((o, i, d) => {
    const kat = floor((d.length - 1 - i) / 4), q = i % 4; Object.assign(o, { a: V(2.0 + (q % 2) * .58, -.12 + kat * .0225, ZG + .45 + (q >> 1) * .58), qa: e0, sa: V(1, 1, 1), t0: o.s, t1: o.s + .17, yay: .5 });
    o.qb = o.qb.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(ra(-.0035, .0035), 0, ra(-.0035, .0035))));   // gerçek döşemedeki milimetrik oynama
  });
  const siyahMermer = 'if(vColor.r<.3){float k=texture2D(map,vMapUv).r;diffuseColor.rgb=mix(vec3(.016,.014,.016),vec3(.62,.55,.47),pow(clamp((.95-k)*1.9,0.,1.),1.3));}';
  const aFay = new Akis(new RoundedBoxGeometry(F, .022, F, 1, .002), parcaDoku(mal('#fff', { map: DK.mermer, roughness: .13, envMapIntensity: 1.15, ozel: 1 }), .36, .36, siyahMermer, [.0055, .0055, 'vec3(.50,.49,.47)']), fy, true); S.add(aFay.mesh);
  const yp = [kutu(son - bas, 2.52, .016, M.derz, 0, (son + bas) / 2, 0, -D / 2 + .014), kutu(.016, 2.52, D, M.derz, 0, bas + .014, 0, 0), kutu(.016, 2.52, D, M.derz, 0, son - .014, 0, 0), kutu(son - bas, .008, D, M.derz, 0, (son + bas) / 2, .004, 0)]; yp.forEach(m => S.add(m));
  const palet = (x, z, w, d) => { const g = new THREE.Group(); for (let i = 0; i < 4; i++) g.add(kutu(w, .03, d / 5, M.mese, 0, 0, .085, -d / 2 + d / 8 + i * d / 4)); for (let i = -1; i <= 1; i++) g.add(kutu(.08, .07, d, M.mese, 0, i * (w / 2 - .05), .035)); g.position.set(x, -.22, z); S.add(g); return g; }, p1 = palet(2.29, ZG + .74, 1.25, 1.25);
  const LX = bas + 2 * fx;
  const lavabo = grup(kutu(1.0, .46, .46, M.ceviz, .012, 0, .54, .25), kutu(1.06, .06, .5, M.beyaz, .025, 0, .81, .26), kutu(.012, .42, .01, M.siyah, 0, 0, .54, .484), boru(.016, .016, .2, M.krom, 0, .93, .12), kutu(.028, .022, .15, M.krom, 0, 0, 1.02, .18)); lavabo.position.set(LX, 0, -D / 2 + .05);
  const ayna = grup(boru(.42, .42, .03, M.siyah, 0, 0, 0, 56), boru(.4, .4, .034, mal('#dfe8ea', { roughness: .07, metalness: .55 }), 0, .002, 0, 56)); ayna.rotation.x = PI / 2; ayna.position.set(LX, 1.62, -D / 2 + .07);
  const klozet = grup(kutu(.52, .2, .36, M.beyaz, .09, .3, .42), kutu(.46, .04, .37, M.beyaz, .018, .31, .55), boru(.12, .15, .32, M.beyaz, .2, .18), kutu(.03, .16, .24, M.krom, .01, .03, 1.05)); klozet.position.set(bas + .04, 0, -.55);
  const dus = grup(kutu(.02, 2.0, 1.3, M.cam, 0, 0, 1.03, .65), kutu(.025, 2.02, .025, M.krom, 0, 0, 1.03, 1.3), boru(.016, .016, 1.35, M.krom, .55, 1.45, .06), kutu(.025, .025, .4, M.krom, 0, .55, 2.12, .25), boru(.17, .17, .025, M.krom, .55, 2.09, .44), boru(.05, .05, .12, M.krom, .55, 1.05, .08)); dus.children[0].castShadow = false; dus.children[5].rotation.x = PI / 2; dus.position.set(son - 1.1, 0, -D / 2 + .04); S.add(lavabo, ayna, klozet, dus);

  /* 5. PARKE: önce ikinci kat sağ oda, finalde diğer odalar */
  const PB = 1.28, PE = D / 24, tahta = (o, f) => { const l = []; for (let r = 0; r < 24; r++) for (let a = o.x0 - (r * .37 % 1) * PB, c = 0; a < o.x1 - .02; a += PB, c++) { const x0 = max(a, o.x0), x1 = min(a + PB, o.x1); if (x1 - x0 < .03) continue; l.push(f({ b: V((x0 + x1) / 2, o.y + .014, -D / 2 + (r + .5) * PE), qb: e0, qa: e0, sb: V(x1 - x0, 1, 1), renk: new THREE.Color('#fff').multiplyScalar(ra(.72, 1)) }, r, c)); } return l; };
  const pk = tahta(o2R, (o, r, c) => { o.s = .08 + r / 24 * .52 + c * .02; return o; }).sort((a, b) => a.s - b.s);
  pk.forEach((o, i, d) => { const k = d.length - 1 - i; Object.assign(o, { a: V(2.3 + ra(-.01, .01), -.12 + floor(k / 5) * .0165, ZG + .4 + (k % 5) * .195), sa: V(PB, 1, 1), t0: o.s, t1: o.s + .18, yay: .5 }); });
  const pk2 = [o1L, o2L, o3L, o3R].flatMap((q, n) => tahta(q, (o, r, c) => Object.assign(o, { a: V(o.b.x + ra(-1, 1), o.b.y + ra(.3, 1.4), 5 + ra(0, 2)), sa: V(.001, .001, .001), t0: .08 + n * .05 + r / 24 * .2 + c * .012, t1: .22 + n * .05 + r / 24 * .2 + c * .012, yay: .3 })));
  const pMal = parcaDoku(mal('#fff', { map: DK.mese, normalMap: DK.mese_n, roughnessMap: DK.mese_a, roughness: .82, ozel: 1 }), 1, .17, '', [.0012, .009, 'diffuseColor.rgb*.32']);
  const aPar = new Akis(new THREE.BoxGeometry(1, .016, PE), pMal, pk, true), aPar2 = new Akis(new THREE.BoxGeometry(1, .016, PE), pMal, pk2, true); S.add(aPar.mesh, aPar2.mesh);
  const p2 = palet(2.3, ZG + .79, 1.5, 1.1);
  const sup = [o1L, o2L, o2R, o3L, o3R].map(o => [[o.arka, o.en], [o.sola, D], [o.saga, D]].map(([g, l]) => { const m = kutu(l, .1, .02, M.beyaz, 0, l / 2, .07, .024); g.add(m); return m; }));

  /* 6. TESLİM: her odanın eşyası */
  const esya = [], koy = (o, g, x, z, t, r = 0) => { g.position.set(x, o.y + .022, z); g.rotation.y = r; g.t = t; g.y0 = o.y + .022; S.add(g); esya.push(g); return g; };
  const ky = (m, w, h, d, x, y, z, r = .08) => kutu(w, h, d, m, r, x, y, z), ayak = (l, h, m = M.siyah) => l.map(([x, z]) => boru(.022, .017, h, m, x, h / 2, z, 8));
  const haliY = (w, d, k = M.kiremit) => grup(kutu(w, .016, d, M.hali, .006, 0, .008), kutu(w - .3, .018, d - .3, k, .006, 0, .009), kutu(w - .42, .02, d - .42, M.hali, .006, 0, .01));
  // giriş katı: salon
  koy(o1L, haliY(2.9, 1.9), GX, -.45, .4);
  const kanepe = grup(ky(M.kumas, 2.2, .28, .9, 0, .27, 0), ky(M.kumas, 2.2, .6, .24, 0, .58, -.36, .1), ky(M.kumas, .24, .5, .9, -1.05, .42, 0, .1), ky(M.kumas, .24, .5, .9, 1.05, .42, 0, .1), ky(M.kumas, .93, .17, .68, -.47, .47, .08, .07), ky(M.kumas, .93, .17, .68, .47, .47, .08, .07), ...ayak([[-.95, -.35], [.95, -.35], [-.95, .35], [.95, .35]], .14, M.ceviz));
  [[-.66, M.bej, .2], [.66, M.petrol, -.25]].forEach(([x, c, r]) => { const y = kutu(.42, .42, .15, c, .07, x, .74, -.12); y.rotation.set(-.25, r, r * .4); kanepe.add(y); }); koy(o1L, kanepe, GX, -1.6, .44);
  koy(o1L, grup(boru(.44, .44, .045, M.ceviz, 0, .38, 0, 40), ...ayak([[.25, .15], [-.25, .15], [0, -.28]], .37), kutu(.3, .03, .22, mal('#1e4f5b'), 0, -.1, .42, .05), boru(.045, .037, .08, M.beyaz, .18, .44, -.05)), GX, -.3, .5);
  const lambader = () => { const s = golge(new THREE.Mesh(new THREE.CylinderGeometry(.15, .25, .3, 32, 1, true), abajur), false); s.position.y = 1.6; return grup(boru(.16, .18, .03, M.siyah, 0, .015), boru(.014, .014, 1.5, M.siyah, 0, .75, 0, 8), s); }, abajur = M.lamba.clone(); abajur.side = THREE.DoubleSide;
  koy(o1L, lambader(), -3.5, -1.8, .54);
  const bM = mal('#33552a', { roughness: .42, side: THREE.DoubleSide, ozel: 1 }), bitki = (n = 24) => { const o = grup(boru(.19, .14, .34, M.beyaz, 0, .17)); for (let i = 0; i < n; i++) {
    const g = new THREE.PlaneGeometry(.17, .85, 4, 10), p = g.attributes.position, e = ra(.35, 1.15); for (let k = 0; k < p.count; k++) { const t = p.getY(k) / .85 + .5, x = p.getX(k) * (.12 + 1.1 * sin(PI * min(1, t * .93 + .04)) ** .8); p.setXYZ(k, x, t * .85 * cos(e * t * .9), t * .85 * sin(e * t) + abs(x) * .35); }
    g.computeVertexNormals(); const y = golge(new THREE.Mesh(g, bM)); y.position.set(ra(-.05, .05), .32, ra(-.05, .05)); y.rotation.y = i * 2.4; y.scale.setScalar(ra(.75, 1.25)); o.add(y); } return o; };
  koy(o1L, bitki(), .05, -1.75, .57); koy(o1L, grup(ky(M.bej, .78, .24, .74, 0, .33, 0), ky(M.bej, .78, .62, .2, 0, .62, -.3, .09), ...ayak([[-.28, -.26], [.28, -.26], [-.28, .26], [.28, .26]], .24, M.ceviz)), -3.2, .35, .6, 1.2);
  // ikinci kat: yatak odası ve çalışma odası
  const yatak = grup(kutu(1.75, .26, 2.05, M.mese, .02, 0, .22, 0), kutu(1.9, .95, .1, M.mese, .03, 0, .55, -1.05), ky(M.bej, 1.68, .24, 1.96, 0, .45, 0, .08), ky(M.petrol, 1.76, .13, 1.2, 0, .56, .42, .05), ky(M.bej, .68, .16, .42, -.42, .64, -.72, .07), ky(M.bej, .68, .16, .42, .42, .64, -.72, .07));
  koy(o2L, haliY(2.7, 1.7, M.petrol), GX, .3, .46); koy(o2L, yatak, GX, -1.05, .5); [-1, 1].forEach(k => koy(o2L, grup(kutu(.46, .42, .4, M.ceviz, .015, 0, .27), ...ayak([[-.17, -.14], [.17, -.14], [-.17, .14], [.17, .14]], .07), boru(.05, .07, .16, M.siyah, 0, .56), golge(new THREE.Mesh(new THREE.CylinderGeometry(.09, .14, .18, 24, 1, true).translate(0, .73, 0), abajur), false)), GX + k * 1.3, -1.9, .56));
  const san = m => grup(kutu(.42, .04, .42, m, .015, 0, .46), kutu(.42, .34, .035, m, .015, 0, .82, -.2), ...[[-.17, -.19, .98], [.17, -.19, .98], [-.17, .17, .46], [.17, .17, .46]].map(([x, z, h]) => boru(.016, .014, h, M.siyah, x, h / 2, z, 8)));
  const raf = grup(kutu(.04, 1.9, .34, M.mese, .004, -.55, .95), kutu(.04, 1.9, .34, M.mese, .004, .55, .95), ...[.06, .5, .95, 1.4, 1.86].map(y => kutu(1.1, .035, .34, M.mese, .004, 0, y))), kr = ['#8d4a34', '#1e4f5b', '#d9cfbb', '#2b2d33', '#b8933f', '#6f8272'];
  [.08, .52, .97, 1.42].forEach((y, n) => { for (let i = 0, x = -.5; x < (n % 2 ? .1 : .42); i++) { const w = ra(.025, .055), h = ra(.2, .32); raf.add(kutu(w, h, .22, mal(kr[floor(rs() * 6)], { roughness: .8 }), .003, x + w / 2, y + h / 2, .02)); x += w + .004; } });
  koy(o2R, grup(kutu(1.5, .04, .66, M.mese, .01, 0, .74), ...ayak([[-.68, -.26], [.68, -.26], [-.68, .26], [.68, .26]], .72), kutu(.62, .38, .02, M.siyah, .008, 0, 1.06, -.18), boru(.03, .03, .12, M.siyah, 0, .82, -.18), kutu(.24, .012, .16, M.siyah, .004, 0, .768, .02)), 1.75, -1.75, .56); koy(o2R, san(M.mese), 1.75, -1.1, .62, 2.9); koy(o2R, raf, 3.25, -2.08, .6); koy(o2R, haliY(1.9, 1.5), 2.3, .5, .52); koy(o2R, bitki(18), 1.05, .2, .66);
  // üçüncü kat: mutfak ve oturma köşesi
  const dolap = mal('#e7e3da', { roughness: .45 }), tez = kutu(3.6, .04, .62, M.siyah, .008, 0, .9, 0), mutfak = grup(kutu(3.56, .78, .56, dolap, .006, 0, .48), kutu(3.5, .1, .5, M.siyah, 0, 0, .05), tez, kutu(2.5, .62, .34, dolap, .006, -.5, 1.86, -.12), kutu(.62, .5, .36, M.krom, .01, 1.15, 1.85, -.11), kutu(.56, .012, .46, mal('#0b0c0e', { roughness: .08 }), .004, 1.15, .926, 0), boru(.012, .012, .3, M.krom, -.7, 1.07, -.16, 10), kutu(.022, .022, .2, M.krom, 0, -.7, 1.22, -.07));
  for (let i = -3; i <= 3; i++) mutfak.add(kutu(.008, .74, .01, M.siyah, 0, i * .508, .48, .282)); for (let i = 0; i < 4; i++) mutfak.add(kutu(.008, .6, .01, M.siyah, 0, -1.13 + i * .42, 1.86, .052)); koy(o3L, mutfak, GX, -1.98, .62);
  koy(o3L, grup(boru(.66, .66, .04, M.beyaz, 0, .75, 0, 48), boru(.05, .05, .72, M.siyah, 0, .37), boru(.3, .32, .03, M.siyah, 0, .015), boru(.08, .06, .2, mal('#8d4a34', { roughness: .8 }), 0, .87)), GX, .55, .7); [.5, 2.6, 4.6].forEach((r, i) => koy(o3L, san(M.mese), GX - sin(r) * .95, .55 - cos(r) * .95, .74 + i * .02, r));
  koy(o3R, haliY(2.2, 1.7), 2.3, -.5, .66); koy(o3R, grup(ky(M.petrol, 1.6, .26, .84, 0, .28, 0), ky(M.petrol, 1.6, .58, .22, 0, .56, -.34, .09), ky(M.petrol, .2, .46, .84, -.74, .42, 0, .08), ky(M.petrol, .2, .46, .84, .74, .42, 0, .08), ky(M.petrol, 1.26, .16, .62, 0, .46, .07, .07), ...ayak([[-.68, -.3], [.68, -.3], [-.68, .3], [.68, .3]], .15, M.ceviz)), 2.35, -1.6, .72); koy(o3R, lambader(), 1.05, -1.8, .77); koy(o3R, bitki(18), 3.42, -.75, .8); koy(o3R, grup(boru(.34, .34, .04, M.mese, 0, .4, 0, 36), ...ayak([[.2, .1], [-.2, .1], [0, -.2]], .4)), 2.35, -.4, .76);

  [sabit, kont, kir, mala, merd, kova, kova2, p1, p2, lavabo, ayna, klozet, dus, ...esya].forEach(birlestir);

  /* köşe gölgesi: ortam ışığını yarı çözünürlükte ölç, malzemelere uygula */
  const ao = new GTAOPass(S, kam, 4, 4); ao.output = GTAOPass.OUTPUT.Denoise;
  ao.updateGtaoMaterial({ radius: .75, distanceExponent: 1.4, thickness: .55, scale: 1.35, samples: hafif ? 8 : 16 }); ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: hafif ? 8 : 12 });
  const aoHedef = new THREE.WebGLRenderTarget(4, 4), aU = { tAO: { value: aoHedef.texture }, uCoz: { value: new THREE.Vector2(1, 1) }, uAO: { value: 1 } }, gorulen = new Set();
  S.traverse(o => {
    const m = o.material; if (!m || !m.isMeshStandardMaterial || gorulen.has(m)) return; gorulen.add(m);
    const ic = m.onBeforeCompile, ank = m.anahtar || ''; m.customProgramCacheKey = () => 'ao' + ank;
    m.onBeforeCompile = (s, r) => {
      if (ank) ic(s, r); Object.assign(s.uniforms, aU);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDn;').replace('#include <project_vertex>', `vec4 dn=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          dn=instanceMatrix*dn;
        #endif
        vDn=(modelMatrix*dn).xyz;
        #include <project_vertex>`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vDn; uniform sampler2D tAO; uniform vec2 uCoz; uniform float uAO;')
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
          float eo=mix(1.,texture2D(tAO,gl_FragCoord.xy/uCoz).r,uAO), oi=step(abs(vDn.x),4.02)*step(-.01,vDn.y)*step(vDn.y,${(3 * P - .2).toFixed(2)})*step(vDn.z,2.31), od=mix(1.,mix(1.5,1.12,smoothstep(2.3,-2.3,vDn.z)),oi); reflectedLight.indirectDiffuse*=od; reflectedLight.indirectSpecular*=mix(1.,od,.6); reflectedLight.indirectDiffuse*=eo*mix(vec3(1.06,1.,.93),vec3(1.),eo); reflectedLight.indirectSpecular*=eo*eo; reflectedLight.directDiffuse*=mix(1.,eo,.3);`);
    };
  });
  const aoDisi = [gokM, toz, cimen, yaprak]; S.traverse(o => { if (o.material === M.cam) aoDisi.push(o); });

  /* gece ışıkları: her odada bir lamba */
  const nk = (o, r, g, u, dy = .95) => { const p = new THREE.PointLight(r, 0, u, 1.6); p.position.set((o.x0 + o.x1) / 2, o.y + H - dy, .15); p.g = g; S.add(p); return p; };
  const gece = [nk(o1L, '#ffb35c', 13, 4.6), nk(o1R, '#ffe2b8', 8, 3.8, .6), nk(o2L, '#ffa64a', 9, 4.4), nk(o2R, '#ffc98a', 8, 4.0), nk(o3L, '#ffd9a6', 11, 4.6), nk(o3R, '#ffab55', 8, 4.0)];

  /* ---------- kamera ve gökyüzü anahtarları ---------- */
  //        T     hedef x,y,z      yarı en, boy   yön   yükseklik
  const KK = [[0, 0, 4.5, 0, 6.2, 5.9, 30, 9], [.8, 0, 4.6, 0, 5.9, 5.6, 24, 9],
    [1.08, -1.7, K3 + 1.35, 0, 2.55, 1.85, 18, 8], [1.34, -1.6, K3 + 1.2, 0, 2.7, 1.95, 13, 8],
    [1.56, -.9, 3.5, 1.5, 4.9, 5.0, 22, 13], [1.8, -.9, 3.3, 1.5, 4.9, 4.9, 26, 13],
    [2.1, -1.75, K2 + 1.38, -.6, 2.35, 1.6, 15, 4], [2.86, -1.75, K2 + 1.38, -.6, 2.3, 1.55, 3, 4],
    [3.12, -1.75, 1.5, -.5, 2.35, 1.6, 12, -4], [3.86, -1.75, 1.55, -.5, 2.25, 1.55, 1, -5],
    [4.12, 2.3, 1.3, -.6, 2.0, 1.6, -10, 9], [4.86, 2.3, 1.3, -.6, 1.95, 1.55, 6, 8],
    [5.12, 2.3, K2 + 1.2, -.5, 2.05, 1.6, 10, 13], [5.86, 2.3, K2 + 1.2, -.5, 2.05, 1.6, -5, 10],
    [6.2, .2, 4.75, 0, 5.8, 5.9, 20, 8], [7, .2, 4.75, 0, 5.7, 5.8, 13, 6]];
  const KG = [.2, 4.6, 0, 6.0, 5.8, 15, 7];
  //        T    üst        alt        güneş      gx  gy  boy   ışık       güç  yükseklik  yön  dolgu
  const RK = [[0, '#7fa9c8', '#f3d9b8', '#ffc05c', .60, .80, .17, '#ffc792', 4.4, 27, 48, .95],
    [1, '#6f9fc6', '#e6e6da', '#ffdc9a', .84, .82, .11, '#ffdfbc', 4.5, 33, 54, 1.0],
    [4, '#4f88ba', '#c9dde9', '#fff0cc', .90, .90, .085, '#fff1de', 4.6, 37, 60, 1.08],
    [6, '#7ba3bf', '#f0dfc2', '#ffd79a', .92, .80, .11, '#ffdeb4', 4.5, 31, 56, 1.0],
    [6.45, '#8ea4bd', '#f5d6b4', '#ffb765', .91, .78, .13, '#ffcb94', 4.5, 27, 54, .92],
    [7, '#8597b3', '#f9c48c', '#ff9c42', .92, .74, .17, '#ffb878', 4.7, 22, 52, .82]];
  const RG = [0, '#070f26', '#1c2c55', '#f1ead6', .94, .88, .05, '#8fa6e8', .7, 42, 40, .09];
  const hx = s => { const n = parseInt(s.slice(1), 16); return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  const ac = k => k.flatMap(v => typeof v === 'string' ? hx(v) : [v]);
  const kk = KK.map(ac), rk = RK.map(ac), rg = ac(RG);
  const an = (K, T) => { let i = 0; while (i < K.length - 2 && T > K[i + 1][0]) i++; const k = yum(ara(T, K[i][0], K[i + 1][0])); return K[i].slice(1).map((v, j) => kar(v, K[i + 1][j + 1], k)); };

  const st = { w: 1, h: 1, dar: false, fare: [0, 0], don: 0, altY: 0, bas: .5 };   // bas: telefonda giriş yazısının bittiği yer; altY: gece modeli iletişim bölümüyle birlikte kayar
  const v3 = V();
  // kutu: modelin ekranda oturacağı alan (merkez x,y ve en,boy; ekran oranı)
  const alan = (T, N) => {
    if (!st.dar) { const g = kar(.735, .70, yum(ara(T, .3, 1))); return [kar(g, .74, N), .53 + st.altY * N, kar(.60, .54, N), .84]; }
    const a = [.5, (st.bas + 1) / 2, 1.02, .99 - st.bas], b = [.5, .335, 1.04, .46], c = [.5, .75 + st.altY, 1.04, .40];
    const k = yum(ara(T, .35, 1)); return a.map((v, i) => kar(kar(v, b[i], k), c[i], N));
  };

  function boyut(w, h, dpr) { st.w = w; st.h = h; st.dar = w / h < .95; R.setPixelRatio(dpr); R.setSize(w, h, false); R.getDrawingBufferSize(aU.uCoz.value); const k = hafif ? .45 : .6, x = aU.uCoz.value.x * k | 0, z = aU.uCoz.value.y * k | 0; ao.setSize(x, z); aoHedef.setSize(x, z); kam.aspect = w / h; }

  const buyu = (o, k) => { o.visible = k > .001; o.scale.setScalar(max(.001, k)); };
  const uzat = (o, k) => { o.visible = k > .001; o.scale.x = max(.001, k); };
  let sayac = 0;
  function ciz(T, N, zaman) {
    /* gökyüzü ve ışık */
    const g = an(rk, T), G = rg.slice(1), r = g.map((v, i) => kar(v, G[i], N));
    gok.ust.value.set(r[0], r[1], r[2]); gok.alt.value.set(r[3], r[4], r[5]); gok.gR.value.set(r[6], r[7], r[8]);
    const gy = st.dar ? kar(r[10] - (T < 1 ? .33 * (1 - T) : 0), .475 - st.altY, N) : r[10];
    gok.gP.value.set(st.dar ? kar(r[9] + (T < 1 ? .2 * (1 - T) : 0), .86, N) : r[9], gy); gok.gB.value = r[11] * (st.dar ? .72 : 1); gok.en.value = st.w / st.h; gok.yil.value = N; gok.hale.value = 1 - .55 * N;
    gun.color.setRGB(r[12], r[13], r[14], THREE.SRGBColorSpace); gun.intensity = r[15];
    const el = r[16] * PI / 180, az = r[17] * PI / 180;
    gun.target.position.set(0, 4, .8); gun.position.set(-cos(el) * cos(az), sin(el), cos(el) * sin(az)).multiplyScalar(26).add(gun.target.position);
    yarim.intensity = r[18] * .8; S.environmentIntensity = r[18] * 1.02;
    yarim.color.setRGB(kar(1, .4, N), kar(.98, .5, N), kar(.94, 1, N));
    gok.zm.value = zaman;
    const t1 = T - 1, t2 = T - 2, t3 = T - 3, t4 = T - 4, t5 = T - 5, t6 = T - 6;

    /* 1 kırım: üçüncü kat */
    const kg = cik(ara(t1, -.2, .08)), kk2 = gc(ara(t1, .86, 1.06)) * 17, gitti = kk2 > 16.9;
    aTug.guncelle(t1, 1, kk2); aKar.guncelle(t1, 1, kk2); aTug.mesh.visible = aKar.mesh.visible = !gitti;
    const eh = H * (1 - ara(t1, .1, .5)); eU.uUst.value = eh; eDuvar.visible = eUc.visible = eh > .05; eDuvar.scale.y = max(.001, eh / H); eUc.scale.y = max(.001, (eh - .12) / H); eUc.position.y = K3 + H * eUc.scale.y / 2;
    kont.visible = kg > 0 && !gitti; kont.position.set(KX + (1 - kg) * 9, -.22 + kk2, KZ);
    const kv = ara(t1, -.1, .06) * (1 - ara(t1, .56, .66)), ki = ara(t1, .08, .54);
    kir.visible = kv > .01; kir.scale.setScalar(max(.001, 0.8 * yay(kv)));
    kir.position.set(OX + .8 + abs(sin(t1 * 190)) * .08 + (1 - kv) * 1.2, K3 + kar(2.3, .4, ki), .15 + sin(ki * 16) * .35); kir.rotation.set(0, .12, .18 + sin(t1 * 150) * .03);
    toz.visible = t1 > 0 && t1 < 1;
    if (toz.visible) toz.children.forEach(s => { const o = s.o, k = ara(t1, o.t, o.t + .22); s.position.set(OX + o.x + o.dx * k, K3 + o.y + k * .4, o.z + k * .7); s.scale.setScalar(o.r * (.5 + 1.9 * k)); s.material.opacity = .4 * sin(k * PI); });

    /* 2 sıva, boya: ikinci kat, sol oda. Öteki odalar kamera başka yerdeyken hazırlanır */
    const e = ara(t1, .1, .85), sA = ara(t2, .06, .4), sS = ara(t2, .1, .46), bA = ara(t2, .5, .86), kS = .55 * ara(t2, .4, .62), kB = .4 * ara(t2, .84, 1);
    o2L.ver(e, 0, 0); [[o2L.arka, sA + kS, bA + kB], [o2L.sola, sS + kS, ara(t2, .48, .82) + kB], [o2L.saga, sS + kS, ara(t2, .52, .86) + kB]].forEach(([y, s, b]) => { y.u.uS.value = s; y.u.uB.value = b; });
    o2L.tv.visible = sS > .02; o2L.tv.scale.z = max(.001, sS); o2L.tv.position.z = D / 2 * (o2L.tv.scale.z - 1);
    o1L.ver(e, ara(t2, .2, .6), ara(t2, .55, .95)); o1R.ver(e, ara(t2, .3, .7), 0); o2R.ver(e, ara(t3, .1, .5), ara(t3, .45, .9));
    o3L.ver(e, ara(t6, 0, .18), ara(t6, .13, .36)); o3R.ver(e, ara(t6, .04, .22), ara(t6, .17, .4));
    const mv = ara(t2, -.02, .08) * (1 - ara(t2, .41, .48)); malaT.visible = mv > .01;
    if (malaT.visible) { const y = malaYeri(o2L.arka, sA, v3); malaT.position.copy(o2L.arka.position).add(v3); malaT.position.z += (1 - mv) * 1.2; malaT.rotation.z = y * -.22; malaT.scale.setScalar(yay(mv)); }
    const rv = ara(t2, .44, .51) * (1 - ara(t2, .88, .94)); rulo.visible = rv > .01;
    if (rulo.visible) { ruloYeri(o2L.arka, bA, v3); rulo.position.copy(o2L.arka.position).add(v3); rulo.position.z += (1 - rv) * 1.2; rulo.scale.setScalar(1.1 * yay(rv)); ruloB.rotation.x = v3.y * 9; }
    // merdiven 2. katta boyada, sonra giriş katında alçıda
    const altta = T > 2.99; merd.position.set(altta ? -3.1 : -.35, altta ? 0 : K2, altta ? .5 : -.5);
    buyu(merd, altta ? yay(ara(t3, .02, .12)) * (1 - gc(ara(t3, .84, .94))) : yay(ara(t2, 0, .12)) * (1 - gc(ara(t2, .9, .98))));
    const kv2 = yay(ara(t2, .02, .14)) * (1 - gc(ara(t2, .9, .98))); kova.position.set(-3.2, K2, .5); kova2.position.set(-2.7, K2, .85); buyu(kova, kv2); buyu(kova2, kv2);

    /* 3 alçı: giriş katı salon */
    kor1.forEach((o, i) => uzat(o, gc(ara(t3, .06 + i * .05, .3 + i * .05))));
    citalar.forEach(({ c, t }) => uzat(c, gc(ara(t3, t, t + .08))));
    gobek.forEach((o, i) => { const k = ara(t3, .4 + i * .1, .6 + i * .1); o.visible = k > 0; const eg = 1.05 * (1 - gc(k)); o.position.y = H - .014 - max((1 - cik(k)) * 1.7, .95 * sin(eg)); o.rotation.set(eg, (1 - cik(k)) * 3, 0); o.scale.setScalar(max(.001, cik(k))); });
    const sk = ara(t3, .7, .85); sark.visible = sk > 0; sark.scale.set(yay(sk) || .001, cik(sk) || .001, yay(sk) || .001);
    korD.forEach((o, i) => uzat(o, gc(i < 6 ? ara(t4, .1 + i * .05, .4 + i * .05) : ara(t6, .2 + i * .015, .36 + i * .015))));

    /* 4 fayans: giriş katı banyo */
    const pg = yay(ara(t4, -.03, .08)); aFay.guncelle(t4, max(0, pg)); buyu(p1, t4 < .98 ? pg * (1 - ara(t4, .78, .9)) : 0);
    yp.forEach((m, i) => { const k = i < 3 ? ara(t4, .1, .5) : ara(t4, .44, .68); m.visible = k > 0; if (i < 3) { m.scale.y = max(.001, k); m.position.y = 1.27 * k; } else { m.scale.z = max(.001, k); m.position.z = D / 2 * (k - 1); } });
    [[lavabo, .66], [ayna, .72], [klozet, .7], [dus, .74]].forEach(([o, a]) => buyu(o, yay(ara(t4, a, a + .12))));

    /* 5 parke: ikinci kat, sağ oda */
    const pg2 = yay(ara(t5, -.04, .06)); aPar.guncelle(t5, max(0, pg2)); buyu(p2, t5 < .98 ? pg2 * (1 - ara(t5, .82, .95)) : 0);
    sup.forEach((d, n) => d.forEach((o, i) => uzat(o, gc(n === 2 ? ara(t5, .66 + i * .03, .79 + i * .03) : ara(t6, .34 + n * .04, .46 + n * .04)))));

    /* 6 teslim: bütün katlar */
    cephe.forEach(g => { g.visible = t6 > 0; g.u.uS.value = ara(t6, .06 + g.t, .34 + g.t) * 1.55; g.u.uB.value = ara(t6, .34 + g.t, .62 + g.t) * 1.4; });
    aPar2.guncelle(t6, t6 > 0 ? 1 : 0);
    sarkD.forEach((s, i) => { const k = i === 4 ? ara(t4, .74, .86) : i === 1 ? ara(t4, .5, .7) : ara(t6, .4 + i * .04, .54 + i * .04); s.visible = k > 0; s.scale.set(yay(k) || .001, cik(k) || .001, yay(k) || .001); });
    esya.forEach(o => { const k = ara(t6, o.t, o.t + .15); o.position.y = o.y0 + (1 - cik(k)) * .7; buyu(o, yay(k)); });
    const ak = max(N, .3 * ara(t6, .85, 1)); gece.forEach(p => { p.intensity = p.g * ak; });
    M.lamba.emissiveIntensity = abajur.emissiveIntensity = 2.2 * ak;

    /* kamera: modeli ekrandaki alana oturt */
    const a = an(kk, T), c = a.map((v, i) => kar(v, KG[i], N)), [ax, ay, aw2, ah] = alan(T, N), tf = Math.tan(kam.fov * PI / 360);
    const uz = max(c[3] / (tf * aw2 * st.w / st.h), c[4] / (tf * ah));
    const yon = (c[5] + st.don + st.fare[0] * 5) * PI / 180, yk = (c[6] - st.fare[1] * 3) * PI / 180;
    kam.position.set(c[0] + uz * cos(yk) * sin(yon), max(.25, c[1] + uz * sin(yk)), c[2] + uz * cos(yk) * cos(yon));
    kam.near = max(.5, uz - 16); kam.far = uz + 40;
    kam.setViewOffset(st.w, st.h, (.5 - ax) * st.w, (.5 - ay) * st.h, st.w, st.h); kam.lookAt(c[0], c[1], c[2]);
    if (hafif) { R.shadowMap.autoUpdate = false; R.shadowMap.needsUpdate = N > .02 && N < 1 || !(sayac++ % 2); }   // telefonda gölge iki karede bir
    if (st.ao !== false) {
      const once = aoDisi.map(o => o.visible), oto = R.shadowMap.autoUpdate, ger = R.shadowMap.needsUpdate; aoDisi.forEach(o => { o.visible = false; });
      R.shadowMap.autoUpdate = false; R.shadowMap.needsUpdate = false; ao.render(R, aoHedef, null); R.setRenderTarget(null);
      aoDisi.forEach((o, i) => { o.visible = once[i]; }); R.shadowMap.autoUpdate = oto; R.shadowMap.needsUpdate = ger;
    }
    aU.uAO.value = st.ao === false ? 0 : 1;
    R.render(S, kam);
  }
  const isit = async () => {
    [...RENK, ...VERI].forEach(a => R.initTexture(DK[a])); R.initTexture(tozDoku);
    try { await Promise.race([R.compileAsync(S, kam), new Promise(r => setTimeout(r, 6000))]); } catch (e) { /* derleme ilk çizimde yapılır */ }
    // her adımı bir kez perde arkasında çiz: parçalar ekran kartına şimdi yüklensin, kaydırırken takılmasın
    for (const t of [1.3, 1.6, 2.3, 2.7, 3.7, 4.4, 5.4, 6.3, 6.95]) { ciz(t, 0, 0); await new Promise(r => setTimeout(r)); }
  };
  return { ciz, boyut, st, R, isit };
}
