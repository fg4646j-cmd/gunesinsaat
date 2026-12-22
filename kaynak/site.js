import { sahneKur } from './sahne.js';

const kok = document.documentElement, $ = (s, k = document) => k.querySelector(s), $$ = (s, k = document) => [...k.querySelectorAll(s)];
const sakin = matchMedia('(prefers-reduced-motion: reduce)');
const kis = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

/* ---------- 3B sahne ve kaydırma ---------- */
const tuval = $('#sahne'), hikaye = $('#hizmetler'), iletisim = $('#iletisim'), galeri = $('#isler'), neden = $('#neden');
const adimlar = $$('.adim'), noktalar = $$('.ray button');
let sahne = null, aktif = -1;

function olc() {                       // sayfadaki yer → sahne zamanı
  const y = scrollY, vh = innerHeight, bas = hikaye.offsetTop, uz = hikaye.offsetHeight - vh;
  let T = y < bas ? kis(y / bas) : 1 + 6 * kis((y - bas) / uz);
  const gece = iletisim.getBoundingClientRect().top < vh + 40 ? 1 : 0;
  if (sahne) sahne.st.altY = gece ? kis((iletisim.getBoundingClientRect().bottom - vh) / vh, -1, 1.5) : 0;
  return { T, gece };
}
function adimSec(T) {
  const i = kis(Math.floor(T - 1 + .02), 0, 5);
  noktalar.forEach((n, k) => n.style.setProperty('--d', kis(T - 1 - k).toFixed(3)));
  if (i === aktif) return; aktif = i;
  adimlar.forEach((a, k) => a.classList.toggle('acik', k === i));
  noktalar.forEach((n, k) => n.setAttribute('aria-current', k === i ? 'step' : 'false'));
}
// Yazılar kaydırmaya bağlı: sağdan girer, yerinde okunur, soldan çıkar. --x: 1 sağda, 0 yerinde, -1 solda
let sonYazi = -1;
function yaziKay(T) {
  if (sakin.matches || Math.abs(T - sonYazi) < .0002) return; sonYazi = T;
  adimlar.forEach((a, i) => {
    const p = T - 1 - i, gir = i ? 1 - (1 - kis((p + .1) / .3)) ** 3 : 1, cik = i < 5 ? kis((p - .76) / .22) ** 2 : 0;
    a.style.setProperty('--x', (1 - gir - cik).toFixed(4));
    a.style.setProperty('--o', cik >= 1 ? 0 : kis(gir * 3).toFixed(3));
  });
}
function adimaGit(i) {
  const uz = hikaye.offsetHeight - innerHeight;
  scrollTo({ top: hikaye.offsetTop + uz * (i + .72) / 6, behavior: sakin.matches ? 'auto' : 'smooth' });
}
noktalar.forEach((n, i) => n.addEventListener('click', () => adimaGit(i)));

const dokunmatik = matchMedia('(pointer: coarse)').matches;
const sahneBaslat = async () => {
  performance.mark('kur0');
  try { sahne = await sahneKur(tuval, { hafif: dokunmatik }); } catch (e) {
    console.warn(e); kok.classList.add('duz'); const f = () => { const { T } = olc(); adimSec(T); yaziKay(T); }; f(); addEventListener('scroll', f, { passive: true }); return;
  }
  performance.mark('kur1');
  let T = olc().T, N = olc().gece, son = 0, kare = 0, dpr = Math.min(devicePixelRatio || 1, dokunmatik ? 1.5 : 2), yavas = 0, giris = sakin.matches ? 1 : 0;
  const fare = [0, 0];
  const boyutla = () => { sahne.st.bas = kis(($('.giris-ic').getBoundingClientRect().bottom + scrollY + 6) / innerHeight, .3, .72); sahne.boyut(tuval.clientWidth, tuval.clientHeight, dpr); };
  boyutla(); new ResizeObserver(boyutla).observe(tuval);
  if (!dokunmatik) addEventListener('pointermove', e => { fare[0] = e.clientX / innerWidth - .5; fare[1] = e.clientY / innerHeight - .5; }, { passive: true });
  tuval.addEventListener('webglcontextlost', () => kok.classList.add('duz'));

  const ortulu = () => {               // tam örten bölümler ekrandayken çizme
    const g = galeri.getBoundingClientRect(), n = neden.getBoundingClientRect();
    return g.top <= 0 && n.bottom >= innerHeight;
  };
  const dongu = z => {
    requestAnimationFrame(dongu);
    const dt = Math.min(.1, (z - son) / 1000 || .016); son = z;
    const h = olc(); adimSec(h.T);
    if (ortulu()) { T = h.T; N = h.gece; yaziKay(T); return; }
    let hedef = h.T;
    if (sakin.matches) hedef = hedef < 1 ? 0 : hedef >= 6 ? 7 : Math.floor(hedef) + .86;
    const fark = Math.abs(hedef - T), oynuyor = fark > .0004 || giris < 1 || Math.abs(h.gece - N) > .002;
    const k = sakin.matches ? 1 : 1 - Math.exp(-dt * 7);
    T += (hedef - T) * k; N += (h.gece - N) * (sakin.matches ? 1 : 1 - Math.exp(-dt * 5)); giris = Math.min(1, giris + dt / 1.6); yaziKay(T);
    if (sakin.matches && !oynuyor && kare > 2 && kare++ % 30) return;
    kare++;
    if (!oynuyor && kare % 2) return;  // boşta yarı hız: pil dostu
    const f = sahne.st.fare, a = 1 - Math.exp(-dt * 4);
    if (!sakin.matches) { sahne.st.don = 16 * (1 - giris) ** 3; f[0] += (fare[0] - f[0]) * a; f[1] += (fare[1] - f[1]) * a; }
    sahne.ciz(T, N, sakin.matches ? 0 : z / 1000);
    if (oynuyor && kare > 30) {        // zorlanan cihazda çözünürlüğü kademeli düşür
      yavas = yavas * .95 + dt * 1000 * .05;
      if (yavas > 26 && sahne.st.ao !== false && dpr <= 1.25) { sahne.st.ao = false; yavas = 16; }
      else if (yavas > 26 && dpr > 1) { dpr = Math.max(1, dpr - .25); yavas = 16; boyutla(); }
    }
  };
    // bütün gölgelendiriciler paralel derlensin; kaydırırken ilk görünmede takılma olmaz
  sahne.isit().then(() => { sahne.ciz(T, N, 0); kok.classList.add('hazir'); son = performance.now(); requestAnimationFrame(dongu); });
  window.__sahne = sahne;
};
yaziKay(olc().T); adimSec(olc().T);
// önce yazılar boyansın, ağır iş sonra başlasın
requestAnimationFrame(() => setTimeout(sahneBaslat, 60));

/* ---------- üst çubuk, telefon menüsü ---------- */
const ust = $('header'), menu = $('#menu'), alt = $('.alt-cubuk');
const cubuk = () => {
  ust.classList.toggle('dolu', scrollY > innerHeight * .5);
  const ic = iletisim.getBoundingClientRect().top < innerHeight * .75;
  alt.classList.toggle('acik', scrollY > innerHeight * .55 && !ic);
};
cubuk(); addEventListener('scroll', cubuk, { passive: true });
$('#menu-ac').addEventListener('click', () => menu.showModal());
menu.addEventListener('click', e => { if (e.target.closest('a,button') || e.target === menu) menu.close(); });

/* ---------- fotoğraf şeridi ---------- */
const serit = $('.serit'), kartlar = $$('.kart', serit), turler = $$('.turler button');
let bekle = 0;
function egim() {
  bekle = 0;
  const r = serit.getBoundingClientRect(), o = r.left + r.width / 2; let en = 1e9, sec = 0;
  const olcu = kartlar.map(k => k.offsetLeft + k.offsetWidth / 2 - serit.scrollLeft + r.left);
  kartlar.forEach((k, i) => {
    const d = (olcu[i] - o) / r.width, m = Math.abs(d); if (m < en) { en = m; sec = i; }
    if (!sakin.matches) $('.ic', k).style.transform = `rotateY(${kis(-d * 46, -38, 38).toFixed(2)}deg) translateZ(${(-Math.min(m, 1) * 90).toFixed(1)}px)`;
  });
  const basta = serit.scrollLeft < 8, sonda = serit.scrollLeft > serit.scrollWidth - serit.clientWidth - 8;
  const tur = kartlar[basta ? 0 : sonda ? kartlar.length - 1 : sec].dataset.tur;
  turler.forEach(b => b.setAttribute('aria-pressed', b.dataset.tur === tur));
  $('#geri').disabled = basta; $('#ileri').disabled = sonda;
}
const egimIste = () => { bekle ||= requestAnimationFrame(egim); };
serit.addEventListener('scroll', egimIste, { passive: true }); addEventListener('resize', egimIste); egim();
const kaydir = x => serit.scrollTo({ left: x, behavior: sakin.matches ? 'auto' : 'smooth' });
turler.forEach(b => b.addEventListener('click', () => { const k = kartlar.find(k => k.dataset.tur === b.dataset.tur); kaydir(k.offsetLeft + k.offsetWidth / 2 - serit.clientWidth / 2); }));
const adimBoy = () => kartlar[1].offsetLeft - kartlar[0].offsetLeft;
$('#geri').addEventListener('click', () => kaydir(serit.scrollLeft - adimBoy() * 2));
$('#ileri').addEventListener('click', () => kaydir(serit.scrollLeft + adimBoy() * 2));
// fareyle sürükleme
let tut = null, surukle = false;
serit.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && !e.button) { tut = { x: e.clientX, s: serit.scrollLeft }; surukle = false; } });
addEventListener('pointermove', e => { if (!tut) return; const d = e.clientX - tut.x; if (Math.abs(d) > 5) { surukle = true; serit.classList.add('tut'); } if (surukle) serit.scrollLeft = tut.s - d; });
addEventListener('pointerup', () => { tut = null; serit.classList.remove('tut'); });
serit.addEventListener('dragstart', e => e.preventDefault());

/* büyütme */
const buyuk = $('#buyuk'), bi = $('img', buyuk), by = $('p', buyuk); let sira = 0;
const goster = i => { sira = (i + kartlar.length) % kartlar.length; const g = $('img', kartlar[sira]); bi.src = g.currentSrc || g.src; bi.alt = g.alt; by.textContent = $('.yazi', kartlar[sira]).textContent; };
kartlar.forEach((k, i) => k.addEventListener('click', () => { if (surukle) { surukle = false; return; } goster(i); buyuk.showModal(); }));
$('#onceki').addEventListener('click', () => goster(sira - 1)); $('#sonraki').addEventListener('click', () => goster(sira + 1));
buyuk.addEventListener('click', e => { if (e.target === buyuk || e.target.closest('.kapat')) buyuk.close(); });
buyuk.addEventListener('keydown', e => { if (e.key === 'ArrowRight') goster(sira + 1); if (e.key === 'ArrowLeft') goster(sira - 1); });
let bx = null; buyuk.addEventListener('touchstart', e => { bx = e.touches[0].clientX; }, { passive: true });
buyuk.addEventListener('touchend', e => { const d = e.changedTouches[0].clientX - bx; if (Math.abs(d) > 45) goster(sira + (d < 0 ? 1 : -1)); });

/* ---------- kaydırınca gelenler ---------- */
if (!sakin.matches) {
  kok.classList.add('canli');
  const g = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('geldi'); g.unobserve(e.target); } }), { rootMargin: '0px 0px -12% 0px' });
  $$('.gel').forEach(e => g.observe(e));
  const usta = $('.usta img');
  const ustaKay = () => { const r = neden.getBoundingClientRect(), k = kis((innerHeight - r.top) / (r.height + innerHeight * .1)); usta.style.setProperty('--k', k.toFixed(4)); };
  ustaKay(); addEventListener('scroll', ustaKay, { passive: true });
}
$('#yil').textContent = new Date().getFullYear();
