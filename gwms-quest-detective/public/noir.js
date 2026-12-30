// Детективный слой: сюжет по главам, хромовая звезда, фонарик и тайные страницы
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI'];
const STORY = [
  'Канун Нового года. Ночной экспресс должен был привезти одну посылку без обратного адреса. Поезда на месте, а посылки нет. Всё, что помнит дежурный: «09:11».',
  'В купе три чемодана и ни одного пассажира. Кто-то очень спешил. Один из этих чемоданов знает, куда ехать дальше.',
  'Стрелка компаса дрожит и тянет к старому мосту. Следы на снегу обрываются у стены. Отсюда не уходят просто так.',
  'Лампа ещё тёплая. Мастер ушёл минуту назад, а часы остановились на полуслове. Заведи их, и он заговорит.',
  'Три двери, три венка. За одной тебя ждут. За двумя сделают вид, что впервые о тебе слышат.',
  'Склад открыт. Посылка на месте. Странно только одно: кто-то знал, что за ней придёшь именно ты.'
];
// Тайные страницы: [x, y] в пикселях кадра. Видны только в луче фонарика.
const PAGES = [
  { at: [700, 1000], text: 'Если ты это читаешь…' },
  { at: [700, 820], text: '…значит, ты смотришь внимательнее других.' },
  { at: [760, 1150], text: 'Я не терял посылку.' },
  { at: [330, 900], text: 'Я оставлял следы,' },
  { at: [480, 1200], text: 'чтобы ты прошёл этот путь сам.' },
  { at: [760, 1070], text: 'С Новым годом. — Х.' }
];

const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } }
};

// Гранёная хромовая звезда
function chromeStar(cls = '') {
  const rays = [96, 46, 72, 40, 90, 50, 66, 42];
  const pt = (a, r) => `${(100 + Math.sin(a) * r).toFixed(1)},${(100 - Math.cos(a) * r).toFixed(1)}`;
  const faces = rays.map((len, i) => {
    const a = i * Math.PI / 4, tip = pt(a, len);
    return `<polygon points="100,100 ${pt(a - Math.PI / 8, 17)} ${tip}" fill="url(#cl)"/><polygon points="100,100 ${tip} ${pt(a + Math.PI / 8, 17)}" fill="url(#cd)"/>`;
  }).join('');
  const d = document.createElement('div');
  d.className = 'star ' + cls; d.setAttribute('aria-hidden', 'true');
  d.innerHTML = `<svg viewBox="0 0 200 200"><defs><linearGradient id="cl" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff"/><stop offset=".4" stop-color="#cfc4d4"/><stop offset=".6" stop-color="#ff5fb0"/><stop offset="1" stop-color="#fff"/></linearGradient><linearGradient id="cd" x1="1" y1="0" x2="0" y2="1"><stop stop-color="#7a6c80"/><stop offset=".45" stop-color="#2a1a30"/><stop offset=".7" stop-color="#c2207a"/><stop offset="1" stop-color="#efe6f2"/></linearGradient></defs>
    <ellipse cx="100" cy="100" rx="98" ry="30" transform="rotate(-18 100 100)" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width=".7"/><g class="rays">${faces}</g></svg>`;
  return d;
}

// Наклон телефона и движение пальца слегка двигают кадр и звезду
const tilt = (x, y) => { const s = document.documentElement.style; s.setProperty('--tx', Math.max(-1, Math.min(1, x)).toFixed(2)); s.setProperty('--ty', Math.max(-1, Math.min(1, y)).toFixed(2)); };
addEventListener('pointermove', e => tilt(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1), { passive: true });
addEventListener('deviceorientation', e => e.gamma != null && tilt(e.gamma / 25, (e.beta - 45) / 25));

// Страница главы с печатающимся текстом
let typing;
function chapter(i, title, image) {
  clearInterval(typing);
  document.getElementById('chapter')?.remove();
  const box = document.createElement('section');
  box.id = 'chapter'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', title);
  box.innerHTML = `<img src="${image}" alt=""><div class="inner"><p class="case">Дело № 0911</p><h2>Глава ${ROMAN[i]}</h2><h1></h1><p class="story" aria-label="${STORY[i]}"><span></span><i></i></p><button class="primary">Осмотреть место</button></div>`;
  const [first, ...others] = title.split(' ');
  box.querySelector('h1').append(Object.assign(document.createElement('span'), { textContent: first }), Object.assign(document.createElement('em'), { textContent: others.join(' ') }));
  box.querySelector('.inner').prepend(chromeStar('corner'));
  const [done, rest] = box.querySelectorAll('.story span, .story i');
  let n = 0;
  const show = () => { done.textContent = STORY[i].slice(0, n); rest.textContent = STORY[i].slice(n); };
  show();
  typing = setInterval(() => { n += 2; show(); if (n >= STORY[i].length) clearInterval(typing); }, 40);
  box.onclick = () => { clearInterval(typing); n = STORY[i].length; show(); };
  box.querySelector('button').onclick = () => { clearInterval(typing); box.classList.add('out'); setTimeout(() => box.remove(), 450); };
  document.body.append(box);
}

// Фонарик: темнота вокруг пальца, в луче проступают тайные страницы
function torch(view) {
  const on = !view.classList.contains('dark');
  view.classList.toggle('dark', on);
  if (!on) return false;
  const move = e => { const r = view.getBoundingClientRect(); view.style.setProperty('--lx', e.clientX - r.left + 'px'); view.style.setProperty('--ly', e.clientY - r.top + 'px'); };
  view.style.setProperty('--lx', '50%'); view.style.setProperty('--ly', '55%');
  view.onpointerdown = view.onpointermove = move;
  return true;
}
